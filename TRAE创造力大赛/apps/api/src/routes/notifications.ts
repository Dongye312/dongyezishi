import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { currentUser } from '../lib/session.js';

const IdParamsSchema = z.object({ id: z.string().uuid('通知 ID 不合法') });

function ok<T>(data: T): { data: T } {
  return { data };
}

function fail(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.code(status).send({ error: { code, message } });
}

function describeNotification(
  type: string,
  payload: Record<string, unknown>,
  destinationName: string,
): { title: string; body: string } {
  const applicantName = String(payload.applicantName ?? '一位同学');
  const senderName = String(payload.senderName ?? '同行者');
  const memberName = String(payload.memberName ?? '一位同行者');
  switch (type) {
    case 'REQUEST_RECEIVED':
      return {
        title: `${applicantName} 申请加入你的同行`,
        body: destinationName ? `${destinationName} · 等待你审批` : '等待你审批',
      };
    case 'REQUEST_ACCEPTED':
      return {
        title: '申请已通过，可以进入行程群',
        body: destinationName ? `${destinationName} · 点击进入行程群` : '点击进入行程群',
      };
    case 'REQUEST_DECLINED':
      return {
        title: '申请未通过',
        body: destinationName ? `${destinationName} · 可以查看其他同行计划` : '可以查看其他同行计划',
      };
    case 'REQUEST_EXPIRED':
      return {
        title: '申请已过期',
        body: destinationName ? `${destinationName} · 出发时间已到` : '出发时间已到',
      };
    case 'REQUEST_WITHDRAWN':
      return {
        title: '同行者撤回了申请',
        body: destinationName ? `${applicantName} · ${destinationName}` : applicantName,
      };
    case 'MESSAGE':
      return {
        title: `${senderName} 在行程群发言`,
        body: String(payload.preview ?? ''),
      };
    case 'MEMBER_LEFT':
      return {
        title: `${memberName} 退出了同行`,
        body: destinationName ? `${destinationName} · 余位已释放` : '余位已释放',
      };
    case 'TRIP_CANCELED':
      return {
        title: '发起人取消了这次同行',
        body: destinationName ? `${destinationName} · 可以查看其他同行计划` : '可以查看其他同行计划',
      };
    case 'TRIP_STARTED':
      return {
        title: '同行已出发',
        body: destinationName ? `${destinationName} · 群聊继续可用` : '群聊继续可用',
      };
    case 'TRIP_COMPLETED':
      return {
        title: '同行已完成',
        body: destinationName ? `${destinationName} · 感谢一路同行` : '感谢一路同行',
      };
    case 'TRIP_EXPIRED':
      return {
        title: '同行已过期',
        body: destinationName ? `${destinationName} · 发起人未确认出发` : '发起人未确认出发',
      };
    default:
      return {
        title: '同行动态',
        body: destinationName,
      };
  }
}

export async function registerNotificationRoutes(app: FastifyInstance): Promise<void> {
  app.get('/me/notifications', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');

    const notifications = await prisma.notification.findMany({
      where: { userId: user.id },
      include: { trip: { select: { destinationName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const unreadCount = await prisma.notification.count({
      where: { userId: user.id, readAt: null },
    });

    return ok({
      unreadCount,
      notifications: notifications.map((notification) => {
        const payload =
          notification.payload && typeof notification.payload === 'object'
            ? (notification.payload as Record<string, unknown>)
            : {};
        const description = describeNotification(
          notification.type,
          payload,
          notification.trip?.destinationName ?? '',
        );
        return {
          id: notification.id,
          type: notification.type,
          tripId: notification.tripId,
          title: description.title,
          body: description.body,
          readAt: notification.readAt?.toISOString() ?? null,
          createdAt: notification.createdAt.toISOString(),
        };
      }),
    });
  });

  app.post('/notifications/:id/read', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '通知 ID 不合法');

    const updated = await prisma.notification.updateMany({
      where: { id: params.data.id, userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return ok({ updated: updated.count });
  });

  app.post('/me/notifications/read-all', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');

    const updated = await prisma.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return ok({ updated: updated.count });
  });
}