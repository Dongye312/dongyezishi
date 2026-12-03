import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { Prisma } from '@prisma/client';
import { CreateTripSchema } from '@sameplace/contracts';
import { prisma } from '../lib/prisma.js';
import { toShanghaiDate, toTripDto, tripInclude } from '../lib/dto.js';
import { currentUser } from '../lib/session.js';

const ACTIVE_TRIP_STATUSES = ['RECRUITING', 'LOCKED', 'IN_PROGRESS'] as const;
const MAX_ADVANCE_DAYS = 7;
const MIN_DURATION_MINUTES = 30;
const MAX_DURATION_MINUTES = 120;
const IDEMPOTENCY_SCOPE = 'trip.create';

function ok<T>(data: T): { data: T } {
  return { data };
}

function fail(
  reply: FastifyReply,
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
) {
  return reply.code(status).send({ error: { code, message, ...(details ? { details } : {}) } });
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

const windowFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatWindow(start: Date, end: Date): string {
  return `${windowFormatter.format(start)}–${windowFormatter.format(end)}`;
}

function idempotencyKeyFrom(headers: Record<string, unknown>): string | null {
  const raw = headers['idempotency-key'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  return value.trim();
}

export async function registerTripRoutes(app: FastifyInstance): Promise<void> {
  app.post('/trips', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');

    const parsed = CreateTripSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? '发布参数不合法');
    }
    const input = parsed.data;

    const start = new Date(input.windowStart);
    const end = new Date(input.windowEnd);
    const latestArrival = input.latestArrival ? new Date(input.latestArrival) : null;
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return fail(reply, 400, 'VALIDATION_ERROR', '出发时间格式不合法');
    }

    const durationMinutes = (end.getTime() - start.getTime()) / 60_000;
    if (durationMinutes < MIN_DURATION_MINUTES || durationMinutes > MAX_DURATION_MINUTES) {
      return fail(reply, 400, 'VALIDATION_ERROR', '出发时间窗长度需在 30–120 分钟之间');
    }
    if (start.getTime() < Date.now() - 15 * 60_000) {
      return fail(reply, 400, 'VALIDATION_ERROR', '出发时间不能早于当前时间');
    }
    if (latestArrival && latestArrival.getTime() <= start.getTime()) {
      return fail(reply, 400, 'VALIDATION_ERROR', '最晚到达时间必须晚于出发时间');
    }

    const localDate = toShanghaiDate(start);
    if (localDate !== input.travelDate) {
      return fail(reply, 400, 'VALIDATION_ERROR', '出发日期与时间窗不一致');
    }
    const today = toShanghaiDate(new Date());
    if (input.travelDate < today || input.travelDate > addDays(today, MAX_ADVANCE_DAYS)) {
      return fail(reply, 400, 'VALIDATION_ERROR', '仅支持发布今天至未来 7 天内的行程');
    }

    let pickupPointId: string | null = null;
    let pickupPointName: string;
    if (input.pickupPointId) {
      const pickupPoint = await prisma.pickupPoint.findFirst({
        where: { id: input.pickupPointId, schoolId: user.schoolId, status: 'ACTIVE' },
        select: { id: true, name: true },
      });
      if (!pickupPoint) {
        return fail(reply, 400, 'VALIDATION_ERROR', '集合点不存在或已停用');
      }
      pickupPointId = pickupPoint.id;
      pickupPointName = pickupPoint.name;
    } else if (input.pickupPointName) {
      pickupPointName = input.pickupPointName;
    } else {
      return fail(reply, 400, 'VALIDATION_ERROR', '请填写集合点');
    }

    if (input.destinationId) {
      const destination = await prisma.destination.findFirst({
        where: { id: input.destinationId, schoolId: user.schoolId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (!destination) {
        return fail(reply, 400, 'VALIDATION_ERROR', '目的地建议不存在或已停用');
      }
    }

    const requestHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const idempotencyKey = idempotencyKeyFrom(request.headers as Record<string, unknown>);
    if (idempotencyKey && (idempotencyKey.length < 8 || idempotencyKey.length > 128)) {
      return fail(reply, 400, 'VALIDATION_ERROR', 'Idempotency-Key 长度需在 8–128 个字符之间');
    }

    if (idempotencyKey) {
      const existing = await prisma.idempotencyRecord.findUnique({
        where: {
          userId_scope_key: { userId: user.id, scope: IDEMPOTENCY_SCOPE, key: idempotencyKey },
        },
      });
      if (existing && existing.expiresAt.getTime() > Date.now()) {
        if (existing.requestHash !== requestHash) {
          return fail(reply, 409, 'IDEMPOTENCY_KEY_REUSED', '相同幂等键提交了不同内容');
        }
        if (existing.resourceId) {
          const trip = await prisma.trip.findUnique({
            where: { id: existing.resourceId },
            include: tripInclude,
          });
          if (trip) return reply.code(200).send(ok({ trip: toTripDto(trip) }));
        }
      }
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        // 固定锁用户行,串行化同一用户的创建与冲突校验
        await tx.$executeRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`;

        const conflict = await tx.trip.findFirst({
          where: {
            OR: [
              { ownerId: user.id },
              { members: { some: { userId: user.id, state: 'ACTIVE' } } },
            ],
            status: { in: [...ACTIVE_TRIP_STATUSES] },
            windowStart: { lt: end },
            windowEnd: { gt: start },
          },
          orderBy: { windowStart: 'asc' },
          select: {
            id: true,
            destinationName: true,
            windowStart: true,
            windowEnd: true,
          },
        });
        if (conflict) {
          return { kind: 'conflict' as const, conflict };
        }

        const trip = await tx.trip.create({
          data: {
            ownerId: user.id,
            schoolId: user.schoolId,
            pickupPointId,
            pickupPointName: pickupPointId ? null : pickupPointName,
            destinationId: input.destinationId ?? null,
            destinationName: input.destinationName,
            destinationDetail: input.destinationDetail ?? null,
            destinationNormalized: normalizeDestination(input.destinationName),
            travelDate: dayStart(input.travelDate),
            windowStart: start,
            windowEnd: end,
            latestArrival,
            capacity: input.capacity,
            acceptedCount: 1,
            luggage: input.luggage,
            fareEstimateCents: input.fareEstimateCents ?? null,
            note: input.note ?? null,
            status: 'RECRUITING',
            version: 1,
            expiresAt: new Date(end.getTime() + 2 * 60 * 60 * 1000),
          },
        });

        await tx.tripMember.create({
          data: {
            tripId: trip.id,
            userId: user.id,
            role: 'OWNER',
            state: 'ACTIVE',
          },
        });

        if (idempotencyKey) {
          await tx.idempotencyRecord.create({
            data: {
              userId: user.id,
              scope: IDEMPOTENCY_SCOPE,
              key: idempotencyKey,
              requestHash,
              responseStatus: 201,
              resourceId: trip.id,
              expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            },
          });
        }

        return { kind: 'created' as const, tripId: trip.id };
      });

      if (result.kind === 'conflict') {
        return fail(
          reply,
          409,
          'SCHEDULE_CONFLICT',
          `你在该时间段已有行程：${result.conflict.destinationName}（${formatWindow(
            result.conflict.windowStart,
            result.conflict.windowEnd,
          )}），请先退出或取消原行程。`,
          {
            conflictTripId: result.conflict.id,
            destinationName: result.conflict.destinationName,
            windowStart: result.conflict.windowStart.toISOString(),
            windowEnd: result.conflict.windowEnd.toISOString(),
          },
        );
      }

      const trip = await prisma.trip.findUnique({
        where: { id: result.tripId },
        include: tripInclude,
      });
      if (!trip) return fail(reply, 500, 'INTERNAL_ERROR', '行程创建后读取失败');
      return reply.code(201).send(ok({ trip: toTripDto(trip) }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        if (idempotencyKey) {
          const existing = await prisma.idempotencyRecord.findUnique({
            where: {
              userId_scope_key: { userId: user.id, scope: IDEMPOTENCY_SCOPE, key: idempotencyKey },
            },
          });
          if (existing?.resourceId) {
            const trip = await prisma.trip.findUnique({
              where: { id: existing.resourceId },
              include: tripInclude,
            });
            if (trip) return reply.code(200).send(ok({ trip: toTripDto(trip) }));
          }
        }
        throw error;
      }
      throw error;
    }
  });
}