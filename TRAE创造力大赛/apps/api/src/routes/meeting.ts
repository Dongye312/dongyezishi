import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { UpdateRideStatusSchema } from '@sameplace/contracts';
import { prisma } from '../lib/prisma.js';
import { toShanghaiDate } from '../lib/dto.js';
import { currentUser } from '../lib/session.js';

const IdParamsSchema = z.object({ id: z.string().uuid('行程 ID 不合法') });

function ok<T>(data: T): { data: T } {
  return { data };
}

function fail(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.code(status).send({ error: { code, message } });
}

export async function registerMeetingRoutes(app: FastifyInstance): Promise<void> {
  // 集合卡:仅发起人与有效成员可见,不含同行码、车牌、定位等敏感信息
  app.get('/trips/:id/meeting-card', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '行程 ID 不合法');

    const trip = await prisma.trip.findUnique({
      where: { id: params.data.id },
      select: {
        id: true,
        ownerId: true,
        status: true,
        travelDate: true,
        windowStart: true,
        windowEnd: true,
        latestArrival: true,
        pickupPointName: true,
        pickupPoint: { select: { name: true } },
        members: {
          where: { state: 'ACTIVE' },
          orderBy: { joinedAt: 'asc' },
          select: { userId: true, role: true, user: { select: { displayName: true } } },
        },
        rideStatus: { select: { state: true, etaAt: true, updatedAt: true } },
      },
    });
    if (!trip) return fail(reply, 404, 'NOT_FOUND', '行程不存在或不可见');

    const isMember = trip.ownerId === user.id || trip.members.some((member) => member.userId === user.id);
    if (!isMember) return fail(reply, 404, 'NOT_FOUND', '行程不存在或不可见');

    return ok({
      tripId: trip.id,
      status: trip.status,
      pickupPointName: trip.pickupPointName ?? trip.pickupPoint?.name ?? '集合点待确认',
      travelDate: toShanghaiDate(trip.travelDate),
      windowStart: trip.windowStart.toISOString(),
      windowEnd: trip.windowEnd.toISOString(),
      latestArrival: trip.latestArrival?.toISOString() ?? null,
      members: trip.members.map((member) => ({
        userId: member.userId,
        name: member.user.displayName,
        role: member.role,
      })),
      rideStatus: trip.rideStatus
        ? {
            state: trip.rideStatus.state,
            etaAt: trip.rideStatus.etaAt?.toISOString() ?? null,
            updatedAt: trip.rideStatus.updatedAt.toISOString(),
          }
        : null,
    });
  });

  // 发起人手动同步叫车进度,不连接任何第三方叫车服务
  app.patch('/trips/:id/ride-status', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '行程 ID 不合法');

    const parsed = UpdateRideStatusSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? '叫车状态不合法');
    }

    const trip = await prisma.trip.findUnique({
      where: { id: params.data.id },
      select: { id: true, ownerId: true, status: true },
    });
    if (!trip) return fail(reply, 404, 'NOT_FOUND', '行程不存在或不可见');
    if (trip.ownerId !== user.id) {
      return fail(reply, 403, 'FORBIDDEN', '只有发起人可以更新叫车进度');
    }
    if (trip.status !== 'IN_PROGRESS') {
      return fail(reply, 409, 'TRIP_NOT_STARTED', '行程出发后才能更新叫车进度');
    }

    const etaAt =
      parsed.data.etaAt === undefined
        ? undefined
        : parsed.data.etaAt
          ? new Date(parsed.data.etaAt)
          : null;

    const saved = await prisma.rideStatus.upsert({
      where: { tripId: trip.id },
      create: { tripId: trip.id, state: parsed.data.state, etaAt: etaAt ?? null },
      update: {
        state: parsed.data.state,
        ...(etaAt !== undefined ? { etaAt } : {}),
        updatedAt: new Date(),
      },
      select: { state: true, etaAt: true, updatedAt: true },
    });

    return ok({
      state: saved.state,
      etaAt: saved.etaAt?.toISOString() ?? null,
      updatedAt: saved.updatedAt.toISOString(),
    });
  });
}