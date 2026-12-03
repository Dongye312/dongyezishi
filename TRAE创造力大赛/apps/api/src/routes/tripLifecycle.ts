﻿﻿﻿import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { toTripDto, tripInclude } from '../lib/dto.js';
import { currentUser } from '../lib/session.js';

const IdParamsSchema = z.object({ id: z.string().uuid('行程 ID 不合法') });

/** 仍可退出、取消、出发的行程状态 */
const OPEN_STATUSES = ['RECRUITING', 'LOCKED'] as const;

function ok<T>(data: T): { data: T } {
  return { data };
}

function fail(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.code(status).send({ error: { code, message } });
}

async function findTrip(tripId: string) {
  return prisma.trip.findUnique({
    where: { id: tripId },
    select: { id: true, ownerId: true, status: true, destinationName: true },
  });
}

async function sendTripDto(tripId: string) {
  const trip = await prisma.trip.findUnique({ where: { id: tripId }, include: tripInclude });
  return ok({ trip: trip ? toTripDto(trip) : null });
}

export async function registerTripLifecycleRoutes(app: FastifyInstance): Promise<void> {
  // 已通过成员主动退出同行
  app.post('/trips/:id/leave', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '行程 ID 不合法');

    const trip = await findTrip(params.data.id);
    if (!trip) return fail(reply, 404, 'NOT_FOUND', '行程不存在或不可见');
    if (trip.ownerId === user.id) {
      return fail(reply, 409, 'OWNER_CANNOT_LEAVE', '发起人不能退出同行，请取消行程');
    }
    if (!OPEN_STATUSES.includes(trip.status as (typeof OPEN_STATUSES)[number])) {
      return fail(reply, 409, 'TRIP_CLOSED', '行程已开始或结束，无法退出');
    }

    const membership = await prisma.tripMember.findUnique({
      where: { tripId_userId: { tripId: trip.id, userId: user.id } },
      select: { state: true },
    });
    if (!membership || membership.state !== 'ACTIVE') {
      return fail(reply, 404, 'NOT_FOUND', '你不是该行程的有效成员');
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT "id" FROM "Trip" WHERE "id" = ${trip.id} FOR UPDATE`;
      const fresh = await tx.trip.findUnique({ where: { id: trip.id }, select: { status: true } });
      if (!fresh || !OPEN_STATUSES.includes(fresh.status as (typeof OPEN_STATUSES)[number])) {
        return 'closed' as const;
      }

      await tx.tripMember.update({
        where: { tripId_userId: { tripId: trip.id, userId: user.id } },
        data: { state: 'LEFT', leftAt: new Date() },
      });
      await tx.joinRequest.updateMany({
        where: { tripId: trip.id, applicantId: user.id, status: 'ACCEPTED' },
        data: { status: 'WITHDRAWN', decidedAt: new Date() },
      });
      await tx.trip.update({ where: { id: trip.id }, data: { version: { increment: 1 } } });

      const recipients = (await tx.tripMember.findMany({
        where: { tripId: trip.id, state: 'ACTIVE', userId: { not: user.id } },
        select: { userId: true },
      })).map((member) => member.userId);
      if (recipients.length > 0) {
        await tx.notification.createMany({
          data: recipients.map((userId) => ({
            userId,
            type: 'MEMBER_LEFT',
            tripId: trip.id,
            dedupeKey: `trip:${trip.id}:left:${user.id}`,
            payload: { memberName: user.displayName },
          })),
          skipDuplicates: true,
        });
      }

      return 'ok' as const;
    });

    if (result === 'closed') {
      return fail(reply, 409, 'TRIP_CLOSED', '行程已开始或结束，无法退出');
    }
    return sendTripDto(trip.id);
  });

  // 发起人取消行程
  app.post('/trips/:id/cancel', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '行程 ID 不合法');

    const trip = await findTrip(params.data.id);
    if (!trip) return fail(reply, 404, 'NOT_FOUND', '行程不存在或不可见');
    if (trip.ownerId !== user.id) {
      return fail(reply, 403, 'FORBIDDEN', '只有发起人可以取消行程');
    }
    if (!OPEN_STATUSES.includes(trip.status as (typeof OPEN_STATUSES)[number])) {
      return fail(reply, 409, 'TRIP_NOT_OPEN', '当前状态不能取消行程');
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT "id" FROM "Trip" WHERE "id" = ${trip.id} FOR UPDATE`;
      const fresh = await tx.trip.findUnique({ where: { id: trip.id }, select: { status: true } });
      if (!fresh || !OPEN_STATUSES.includes(fresh.status as (typeof OPEN_STATUSES)[number])) {
        return 'closed' as const;
      }

      const recipients = (await tx.tripMember.findMany({
        where: { tripId: trip.id, state: 'ACTIVE', userId: { not: user.id } },
        select: { userId: true },
      })).map((member) => member.userId);

      await tx.trip.update({
        where: { id: trip.id },
        data: { status: 'CANCELED', version: { increment: 1 } },
      });
      await tx.joinRequest.updateMany({
        where: { tripId: trip.id, status: 'PENDING' },
        data: { status: 'EXPIRED', decidedAt: new Date() },
      });
      await tx.joinRequest.updateMany({
        where: { tripId: trip.id, status: 'ACCEPTED' },
        data: { status: 'CANCELED', decidedAt: new Date() },
      });

      if (recipients.length > 0) {
        await tx.notification.createMany({
          data: recipients.map((userId) => ({
            userId,
            type: 'TRIP_CANCELED',
            tripId: trip.id,
            dedupeKey: `trip:${trip.id}:canceled`,
            payload: { destinationName: trip.destinationName },
          })),
          skipDuplicates: true,
        });
      }
      return 'ok' as const;
    });

    if (result === 'closed') {
      return fail(reply, 409, 'TRIP_NOT_OPEN', '当前状态不能取消行程');
    }
    return sendTripDto(trip.id);
  });

  // 发起人确认出发
  app.post('/trips/:id/start', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '行程 ID 不合法');

    const trip = await findTrip(params.data.id);
    if (!trip) return fail(reply, 404, 'NOT_FOUND', '行程不存在或不可见');
    if (trip.ownerId !== user.id) {
      return fail(reply, 403, 'FORBIDDEN', '只有发起人可以确认出发');
    }
    if (!OPEN_STATUSES.includes(trip.status as (typeof OPEN_STATUSES)[number])) {
      return fail(reply, 409, 'TRIP_NOT_OPEN', '当前状态不能确认出发');
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT "id" FROM "Trip" WHERE "id" = ${trip.id} FOR UPDATE`;
      const fresh = await tx.trip.findUnique({ where: { id: trip.id }, select: { status: true } });
      if (!fresh || !OPEN_STATUSES.includes(fresh.status as (typeof OPEN_STATUSES)[number])) {
        return 'closed' as const;
      }

      const recipients = (await tx.tripMember.findMany({
        where: { tripId: trip.id, state: 'ACTIVE', userId: { not: user.id } },
        select: { userId: true },
      })).map((member) => member.userId);

      await tx.trip.update({
        where: { id: trip.id },
        data: { status: 'IN_PROGRESS', version: { increment: 1 } },
      });
      await tx.joinRequest.updateMany({
        where: { tripId: trip.id, status: 'PENDING' },
        data: { status: 'EXPIRED', decidedAt: new Date() },
      });

      if (recipients.length > 0) {
        await tx.notification.createMany({
          data: recipients.map((userId) => ({
            userId,
            type: 'TRIP_STARTED',
            tripId: trip.id,
            dedupeKey: `trip:${trip.id}:started`,
            payload: { destinationName: trip.destinationName },
          })),
          skipDuplicates: true,
        });
      }
      return 'ok' as const;
    });

    if (result === 'closed') {
      return fail(reply, 409, 'TRIP_NOT_OPEN', '当前状态不能确认出发');
    }
    return sendTripDto(trip.id);
  });

  // 发起人结束行程
  app.post('/trips/:id/complete', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '行程 ID 不合法');

    const trip = await findTrip(params.data.id);
    if (!trip) return fail(reply, 404, 'NOT_FOUND', '行程不存在或不可见');
    if (trip.ownerId !== user.id) {
      return fail(reply, 403, 'FORBIDDEN', '只有发起人可以结束行程');
    }
    if (trip.status !== 'IN_PROGRESS') {
      return fail(reply, 409, 'TRIP_NOT_STARTED', '行程尚未出发，不能结束');
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT "id" FROM "Trip" WHERE "id" = ${trip.id} FOR UPDATE`;
      const fresh = await tx.trip.findUnique({ where: { id: trip.id }, select: { status: true } });
      if (!fresh || fresh.status !== 'IN_PROGRESS') {
        return 'closed' as const;
      }

      const recipients = (await tx.tripMember.findMany({
        where: { tripId: trip.id, state: 'ACTIVE', userId: { not: user.id } },
        select: { userId: true },
      })).map((member) => member.userId);

      await tx.trip.update({
        where: { id: trip.id },
        data: { status: 'COMPLETED', version: { increment: 1 } },
      });
      await tx.joinRequest.updateMany({
        where: { tripId: trip.id, status: 'ACCEPTED' },
        data: { status: 'COMPLETED', decidedAt: new Date() },
      });

      if (recipients.length > 0) {
        await tx.notification.createMany({
          data: recipients.map((userId) => ({
            userId,
            type: 'TRIP_COMPLETED',
            tripId: trip.id,
            dedupeKey: `trip:${trip.id}:completed`,
            payload: { destinationName: trip.destinationName },
          })),
          skipDuplicates: true,
        });
      }
      return 'ok' as const;
    });

    if (result === 'closed') {
      return fail(reply, 409, 'TRIP_NOT_STARTED', '行程尚未出发，不能结束');
    }
    return sendTripDto(trip.id);
  });
}
