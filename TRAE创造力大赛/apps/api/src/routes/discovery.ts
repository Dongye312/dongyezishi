import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { windowsOverlap } from '@sameplace/contracts';
import { prisma } from '../lib/prisma.js';
import {
  shouldRedactMembers,
  toJoinRequestDto,
  toShanghaiDate,
  toTripDto,
  tripInclude,
} from '../lib/dto.js';
import { currentUser } from '../lib/session.js';

const TripQuerySchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    destination: z.string().trim().max(40).optional(),
    pickupPointId: z.string().uuid().optional(),
    windowStart: z.string().datetime().optional(),
    windowEnd: z.string().datetime().optional(),
  })
  .refine((value) => Boolean(value.windowStart) === Boolean(value.windowEnd), {
    message: 'windowStart 与 windowEnd 需要同时提供',
  });

const IdParamsSchema = z.object({ id: z.string().uuid('行程 ID 不合法') });

function ok<T>(data: T): { data: T } {
  return { data };
}

function fail(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.code(status).send({ error: { code, message } });
}

function dayStart(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00+08:00`);
}

function addDays(isoDate: string, days: number): string {
  return toShanghaiDate(new Date(dayStart(isoDate).getTime() + days * 86_400_000));
}

function normalizeDestination(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\s\u3000]+/g, ' ')
    .replace(/[，。、·,.;；:：!！?？'"“”‘’()（）[\]【】-]/g, '')
    .trim();
}

async function activeSchoolId(): Promise<string | null> {
  const school = await prisma.school.findFirst({
    where: { status: 'ACTIVE' },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return school?.id ?? null;
}

export async function registerDiscoveryRoutes(app: FastifyInstance): Promise<void> {
  app.get('/trips', async (request, reply) => {
    const parsed = TripQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? '查询参数不合法');
    }

    const schoolId = await activeSchoolId();
    if (!schoolId) return ok({ trips: [] });

    const today = parsed.data.date ?? toShanghaiDate(new Date());
    const where: Prisma.TripWhereInput = {
      schoolId,
      status: 'RECRUITING',
      travelDate: parsed.data.date
        ? { gte: dayStart(parsed.data.date), lt: dayStart(addDays(parsed.data.date, 1)) }
        : { gte: dayStart(today), lt: dayStart(addDays(today, 8)) },
    };
    if (parsed.data.pickupPointId) where.pickupPointId = parsed.data.pickupPointId;
    if (parsed.data.destination) {
      const normalized = normalizeDestination(parsed.data.destination);
      if (normalized) where.destinationNormalized = { contains: normalized };
    }

    const trips = await prisma.trip.findMany({
      where,
      include: tripInclude,
      orderBy: [{ windowStart: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });

    let result = trips.filter((trip) => trip.members.length < trip.capacity);

    if (parsed.data.windowStart && parsed.data.windowEnd) {
      const inputStart = new Date(parsed.data.windowStart);
      const inputEnd = new Date(parsed.data.windowEnd);
      const overlap = (trip: (typeof trips)[number]) =>
        Math.min(trip.windowEnd.getTime(), inputEnd.getTime()) -
        Math.max(trip.windowStart.getTime(), inputStart.getTime());
      result = result
        .filter((trip) => windowsOverlap(trip.windowStart, trip.windowEnd, inputStart, inputEnd))
        .sort((a, b) => overlap(b) - overlap(a) || a.windowStart.getTime() - b.windowStart.getTime());
    }

    return ok({ trips: result.slice(0, 50).map((trip) => toTripDto(trip)) });
  });

  app.get('/trips/:id', async (request, reply) => {
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', params.error.issues[0]?.message ?? '行程 ID 不合法');
    }

    const user = await currentUser(request);
    if (!user) {
      return fail(reply, 401, 'UNAUTHENTICATED', '登录后可查看同行详情');
    }

    const trip = await prisma.trip.findUnique({
      where: { id: params.data.id },
      include: tripInclude,
    });
    if (!trip || trip.schoolId !== user.schoolId) {
      return fail(reply, 404, 'NOT_FOUND', '行程不存在');
    }
    if (!['RECRUITING', 'LOCKED', 'IN_PROGRESS'].includes(trip.status)) {
      return fail(reply, 404, 'NOT_FOUND', '该行程已结束或不可查看');
    }

    return ok({ trip: toTripDto(trip, { redactMembers: shouldRedactMembers(trip, user.id) }) });
  });

  app.get('/destinations', async () => {
    const schoolId = await activeSchoolId();
    if (!schoolId) return ok({ destinations: [] });

    const destinations = await prisma.destination.findMany({
      where: { schoolId, status: 'ACTIVE' },
      include: { aliases: { select: { normalizedAlias: true } } },
      orderBy: { canonicalName: 'asc' },
      take: 100,
    });

    return ok({
      destinations: destinations.map((destination) => ({
        id: destination.id,
        canonicalName: destination.canonicalName,
        cityCode: destination.cityCode,
        type: destination.type,
        aliases: destination.aliases.map((alias) => alias.normalizedAlias),
      })),
    });
  });

  app.get('/pickup-points', async () => {
    const schoolId = await activeSchoolId();
    if (!schoolId) return ok({ pickupPoints: [] });

    const pickupPoints = await prisma.pickupPoint.findMany({
      where: { schoolId, status: 'ACTIVE' },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return ok({
      pickupPoints: pickupPoints.map((point) => ({
        id: point.id,
        name: point.name,
        description: point.description,
        sortOrder: point.sortOrder,
      })),
    });
  });

  app.get('/me', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    return ok({
      id: user.id,
      displayName: user.displayName,
      schoolId: user.schoolId,
      schoolName: user.schoolName,
      campusName: user.campusName,
    });
  });

  app.get('/me/trips', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');

    const trips = await prisma.trip.findMany({
      where: { ownerId: user.id },
      include: tripInclude,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return ok({ trips: trips.map((trip) => toTripDto(trip)) });
  });

  app.get('/me/requests', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');

    const requests = await prisma.joinRequest.findMany({
      where: {
        OR: [{ applicantId: user.id }, { trip: { ownerId: user.id } }],
      },
      include: { applicant: { select: { displayName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return ok({
      requests: requests.map((item) => toJoinRequestDto(item, item.applicant.displayName)),
    });
  });
}