import type { FastifyInstance, FastifyReply } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { JoinRequestMessageSchema } from '@sameplace/contracts';
import { prisma } from '../lib/prisma.js';
import { toJoinRequestDto, toTripDto, tripInclude } from '../lib/dto.js';
import { currentUser } from '../lib/session.js';

const ACTIVE_TRIP_STATUSES = ['RECRUITING', 'LOCKED', 'IN_PROGRESS'] as const;

const IdParamsSchema = z.object({ id: z.string().uuid('ID 不合法') });
const ApplyBodySchema = z.object({
  message: JoinRequestMessageSchema,
});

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

function formatWindow(start: Date, end: Date): string {
  return `${start.toISOString()} – ${end.toISOString()}`;
}

export async function registerRequestRoutes(app: FastifyInstance): Promise<void> {
  // 提交同行申请
  app.post('/trips/:id/requests', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');

    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '行程 ID 不合法');
    const parsed = ApplyBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? '申请内容不合法');
    }

    const trip = await prisma.trip.findUnique({
      where: { id: params.data.id },
      select: {
        id: true,
        ownerId: true,
        schoolId: true,
        status: true,
        capacity: true,
        acceptedCount: true,
        windowStart: true,
        windowEnd: true,
        destinationName: true,
      },
    });
    if (!trip || trip.schoolId !== user.schoolId) {
      return fail(reply, 404, 'NOT_FOUND', '行程不存在或不可见');
    }
    if (trip.ownerId === user.id) {
      return fail(reply, 409, 'ALREADY_REQUESTED', '不能申请自己发起的行程');
    }
    if (trip.status !== 'RECRUITING') {
      return fail(reply, 409, 'TRIP_NOT_OPEN', '该行程已停止招募');
    }
    if (trip.windowStart.getTime() <= Date.now()) {
      return fail(reply, 409, 'TRIP_EXPIRED', '出发时间窗已开始,不能再申请');
    }
    if (trip.acceptedCount >= trip.capacity) {
      return fail(reply, 409, 'TRIP_FULL', '该行程已满员');
    }

    const existing = await prisma.joinRequest.findFirst({
      where: {
        tripId: trip.id,
        applicantId: user.id,
        status: { in: ['PENDING', 'ACCEPTED'] },
      },
      select: { id: true, status: true },
    });
    if (existing) {
      return fail(reply, 409, 'ALREADY_REQUESTED', '你已经提交过这条行程的申请');
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        // 固定锁用户行,与发布行程/其它申请串行化时间冲突校验
        await tx.$executeRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`;

        const conflict = await tx.trip.findFirst({
          where: {
            id: { not: trip.id },
            OR: [
              { ownerId: user.id },
              { members: { some: { userId: user.id, state: 'ACTIVE' } } },
            ],
            status: { in: [...ACTIVE_TRIP_STATUSES] },
            windowStart: { lt: trip.windowEnd },
            windowEnd: { gt: trip.windowStart },
          },
          orderBy: { windowStart: 'asc' },
          select: {
            id: true,
            destinationName: true,
            windowStart: true,
            windowEnd: true,
          },
        });
        if (conflict) return { kind: 'conflict' as const, conflict };

        const created = await tx.joinRequest.create({
          data: {
            tripId: trip.id,
            applicantId: user.id,
            message: parsed.data.message?.trim() || null,
          },
        });

        await tx.notification.upsert({
          where: { userId_dedupeKey: { userId: trip.ownerId, dedupeKey: `request:${created.id}` } },
          create: {
            userId: trip.ownerId,
            type: 'REQUEST_RECEIVED',
            tripId: trip.id,
            dedupeKey: `request:${created.id}`,
            payload: {
              requestId: created.id,
              applicantName: user.displayName,
              destinationName: trip.destinationName,
            },
          },
          update: {},
        });

        return { kind: 'created' as const, request: created };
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

      return reply.code(201).send(ok({ request: toJoinRequestDto(result.request, user.displayName) }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return fail(reply, 409, 'ALREADY_REQUESTED', '你已经提交过这条行程的申请');
      }
      throw error;
    }
  });

  // 申请人撤回
  app.post('/join-requests/:id/withdraw', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '申请 ID 不合法');

    const joinRequest = await prisma.joinRequest.findUnique({
      where: { id: params.data.id },
      include: { trip: { select: { ownerId: true, destinationName: true } } },
    });
    if (!joinRequest || joinRequest.applicantId !== user.id) {
      return fail(reply, 404, 'NOT_FOUND', '申请不存在');
    }
    if (joinRequest.status !== 'PENDING') {
      return fail(reply, 409, 'REQUEST_NOT_PENDING', '该申请已处理,不能撤回');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.joinRequest.update({
        where: { id: joinRequest.id },
        data: { status: 'WITHDRAWN', decidedAt: new Date() },
      });
      await tx.notification.upsert({
        where: {
          userId_dedupeKey: {
            userId: joinRequest.trip.ownerId,
            dedupeKey: `request:${joinRequest.id}:withdrawn`,
          },
        },
        create: {
          userId: joinRequest.trip.ownerId,
          type: 'REQUEST_WITHDRAWN',
          tripId: joinRequest.tripId,
          dedupeKey: `request:${joinRequest.id}:withdrawn`,
          payload: {
            requestId: joinRequest.id,
            applicantName: user.displayName,
            destinationName: joinRequest.trip.destinationName,
          },
        },
        update: {},
      });
      return result;
    });

    return ok({ request: toJoinRequestDto(updated, user.displayName) });
  });

  // 发起人接受申请
  app.post('/join-requests/:id/accept', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '申请 ID 不合法');

    const initial = await prisma.joinRequest.findUnique({
      where: { id: params.data.id },
      include: {
        applicant: { select: { id: true, displayName: true } },
        trip: { select: { id: true, ownerId: true, status: true, windowStart: true } },
      },
    });
    if (!initial) return fail(reply, 404, 'NOT_FOUND', '申请不存在');
    if (initial.trip.ownerId !== user.id) {
      return fail(reply, 403, 'FORBIDDEN', '只有发起人可以审批申请');
    }

    if (initial.status === 'ACCEPTED') {
      const trip = await prisma.trip.findUnique({ where: { id: initial.tripId }, include: tripInclude });
      return ok({
        request: toJoinRequestDto(initial, initial.applicant.displayName),
        trip: trip ? toTripDto(trip) : null,
      });
    }
    if (initial.status !== 'PENDING') {
      return fail(reply, 409, 'REQUEST_NOT_PENDING', '该申请已处理,不能再次接受');
    }
    if (initial.trip.windowStart.getTime() <= Date.now()) {
      return fail(reply, 409, 'TRIP_EXPIRED', '出发时间窗已开始,申请已过期');
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        // 固定顺序:先申请人,再行程
        await tx.$executeRaw`SELECT "id" FROM "User" WHERE "id" = ${initial.applicantId} FOR UPDATE`;
        await tx.$executeRaw`SELECT "id" FROM "Trip" WHERE "id" = ${initial.tripId} FOR UPDATE`;

        const freshRequest = await tx.joinRequest.findUnique({ where: { id: initial.id } });
        if (!freshRequest) return { kind: 'missing' as const };
        if (freshRequest.status === 'ACCEPTED') return { kind: 'already' as const };
        if (freshRequest.status !== 'PENDING') return { kind: 'notPending' as const };

        const freshTrip = await tx.trip.findUnique({
          where: { id: initial.tripId },
          select: { id: true, status: true, capacity: true, acceptedCount: true },
        });
        if (!freshTrip) return { kind: 'missing' as const };
        if (freshTrip.status !== 'RECRUITING') return { kind: 'closed' as const };
        if (freshTrip.acceptedCount >= freshTrip.capacity) return { kind: 'full' as const };

        // 成员可能因退出保留旧记录,使用 upsert 而非 create,避免唯一约束导致审批回滚
        await tx.tripMember.upsert({
          where: { tripId_userId: { tripId: freshTrip.id, userId: initial.applicantId } },
          create: {
            tripId: freshTrip.id,
            userId: initial.applicantId,
            role: 'MEMBER',
            state: 'ACTIVE',
          },
          update: { role: 'MEMBER', state: 'ACTIVE', joinedAt: new Date(), leftAt: null },
        });

        const updatedRequest = await tx.joinRequest.update({
          where: { id: freshRequest.id },
          data: { status: 'ACCEPTED', decidedAt: new Date() },
        });
        await tx.trip.update({ where: { id: freshTrip.id }, data: { version: { increment: 1 } } });
        await tx.conversation.upsert({
          where: { tripId: freshTrip.id },
          create: { tripId: freshTrip.id },
          update: {},
        });
        // 通知只是审批的副产品,历史残留的同 dedupeKey 记录不应回滚整个事务
        await tx.notification.upsert({
          where: {
            userId_dedupeKey: {
              userId: initial.applicantId,
              dedupeKey: `request:${freshRequest.id}:accepted`,
            },
          },
          create: {
            userId: initial.applicantId,
            type: 'REQUEST_ACCEPTED',
            tripId: freshTrip.id,
            dedupeKey: `request:${freshRequest.id}:accepted`,
            payload: { requestId: freshRequest.id },
          },
          update: {},
        });

        return { kind: 'accepted' as const, request: updatedRequest };
      });

      if (result.kind === 'missing') return fail(reply, 404, 'NOT_FOUND', '申请不存在');
      if (result.kind === 'notPending') {
        return fail(reply, 409, 'REQUEST_NOT_PENDING', '该申请已处理,不能再次接受');
      }
      if (result.kind === 'closed') return fail(reply, 409, 'TRIP_NOT_OPEN', '该行程已停止招募');
      if (result.kind === 'full') return fail(reply, 409, 'TRIP_FULL', '该行程已满员');

      const trip = await prisma.trip.findUnique({
        where: { id: initial.tripId },
        include: tripInclude,
      });
      return ok({
        request: result.request
          ? toJoinRequestDto(result.request, initial.applicant.displayName)
          : null,
        trip: trip ? toTripDto(trip) : null,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // 并发下同一申请人已成为成员:按幂等成功处理
        const updated = await prisma.joinRequest.findUnique({ where: { id: initial.id } });
        const trip = await prisma.trip.findUnique({
          where: { id: initial.tripId },
          include: tripInclude,
        });
        return ok({
          request: updated ? toJoinRequestDto(updated, initial.applicant.displayName) : null,
          trip: trip ? toTripDto(trip) : null,
        });
      }
      throw error;
    }
  });

  // 发起人拒绝申请
  app.post('/join-requests/:id/decline', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '申请 ID 不合法');

    const joinRequest = await prisma.joinRequest.findUnique({
      where: { id: params.data.id },
      include: {
        applicant: { select: { displayName: true } },
        trip: { select: { ownerId: true } },
      },
    });
    if (!joinRequest) return fail(reply, 404, 'NOT_FOUND', '申请不存在');
    if (joinRequest.trip.ownerId !== user.id) {
      return fail(reply, 403, 'FORBIDDEN', '只有发起人可以审批申请');
    }
    if (joinRequest.status === 'DECLINED') {
      return ok({ request: toJoinRequestDto(joinRequest, joinRequest.applicant.displayName) });
    }
    if (joinRequest.status !== 'PENDING') {
      return fail(reply, 409, 'REQUEST_NOT_PENDING', '该申请已处理,不能拒绝');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.joinRequest.update({
        where: { id: joinRequest.id },
        data: { status: 'DECLINED', decidedAt: new Date() },
      });
      await tx.notification.upsert({
        where: {
          userId_dedupeKey: {
            userId: joinRequest.applicantId,
            dedupeKey: `request:${joinRequest.id}:declined`,
          },
        },
        create: {
          userId: joinRequest.applicantId,
          type: 'REQUEST_DECLINED',
          tripId: joinRequest.tripId,
          dedupeKey: `request:${joinRequest.id}:declined`,
          payload: { requestId: joinRequest.id },
        },
        update: {},
      });
      return result;
    });

    return ok({ request: toJoinRequestDto(updated, joinRequest.applicant.displayName) });
  });
}