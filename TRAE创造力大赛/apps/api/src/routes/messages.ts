import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { ChatMessageSchema } from '@sameplace/contracts';
import { prisma } from '../lib/prisma.js';
import { currentUser } from '../lib/session.js';

const IdParamsSchema = z.object({ id: z.string().uuid('行程 ID 不合法') });
const SendMessageSchema = z.object({ content: ChatMessageSchema });
const EXTERNAL_LINK_PATTERN = /(https?:\/\/|www\.|t\.me\/)/i;
const MESSAGES_PER_HOUR = 60;
const HISTORY_LIMIT = 200;

function ok<T>(data: T): { data: T } {
  return { data };
}

function fail(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.code(status).send({ error: { code, message } });
}

async function loadMemberTrip(tripId: string, userId: string) {
  return prisma.trip.findFirst({
    where: {
      id: tripId,
      OR: [{ ownerId: userId }, { members: { some: { userId, state: 'ACTIVE' } } }],
    },
    select: {
      id: true,
      ownerId: true,
      status: true,
      destinationName: true,
      members: { where: { state: 'ACTIVE' }, select: { userId: true } },
    },
  });
}

function messageDto(
  message: {
    id: string;
    conversationId: string;
    senderId: string;
    content: string;
    createdAt: Date;
  },
  tripId: string,
  senderName: string,
) {
  return {
    id: message.id,
    tripId,
    senderId: message.senderId,
    senderName,
    content: message.content,
    createdAt: message.createdAt.toISOString(),
  };
}

export async function registerMessageRoutes(app: FastifyInstance): Promise<void> {
  app.get('/trips/:id/messages', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');

    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '行程 ID 不合法');

    const trip = await loadMemberTrip(params.data.id, user.id);
    if (!trip) return fail(reply, 404, 'NOT_FOUND', '行程不存在或你不是有效成员');

    const conversation = await prisma.conversation.upsert({
      where: { tripId: trip.id },
      create: { tripId: trip.id },
      update: {},
    });

    const messages = await prisma.message.findMany({
      where: { conversationId: conversation.id, deletedAt: null },
      include: { sender: { select: { displayName: true } } },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
    });

    return ok({
      messages: messages
        .reverse()
        .map((message) => messageDto(message, trip.id, message.sender.displayName)),
    });
  });

  app.post('/trips/:id/messages', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');

    const params = IdParamsSchema.safeParse(request.params);
    if (!params.success) return fail(reply, 400, 'VALIDATION_ERROR', '行程 ID 不合法');
    const parsed = SendMessageSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? '消息内容不合法');
    }

    const trip = await loadMemberTrip(params.data.id, user.id);
    if (!trip) return fail(reply, 404, 'NOT_FOUND', '行程不存在或你不是有效成员');
    if (['COMPLETED', 'CANCELED', 'EXPIRED'].includes(trip.status)) {
      return fail(reply, 409, 'TRIP_CLOSED', '行程已结束,群聊只读');
    }

    const content = parsed.data.content.trim();
    if (EXTERNAL_LINK_PATTERN.test(content)) {
      return fail(reply, 400, 'VALIDATION_ERROR', '消息不能包含外链,请使用站内沟通');
    }

    const conversation = await prisma.conversation.upsert({
      where: { tripId: trip.id },
      create: { tripId: trip.id },
      update: {},
    });

    const recentCount = await prisma.message.count({
      where: {
        conversationId: conversation.id,
        senderId: user.id,
        createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
      },
    });
    if (recentCount >= MESSAGES_PER_HOUR) {
      return fail(reply, 429, 'RATE_LIMITED', '发送过于频繁,请稍后再试');
    }

    const message = await prisma.message.create({
      data: { conversationId: conversation.id, senderId: user.id, content },
    });

    const recipients = new Set<string>([trip.ownerId, ...trip.members.map((member) => member.userId)]);
    recipients.delete(user.id);
    if (recipients.size > 0) {
      await prisma.notification.createMany({
        data: Array.from(recipients).map((userId) => ({
          userId,
          type: 'MESSAGE',
          tripId: trip.id,
          dedupeKey: `message:${message.id}`,
          payload: {
            messageId: message.id,
            senderName: user.displayName,
            preview: content.slice(0, 60),
          },
        })),
        skipDuplicates: true,
      });
    }

    return reply.code(201).send(
      ok({ message: messageDto(message, trip.id, user.displayName) }),
    );
  });
}