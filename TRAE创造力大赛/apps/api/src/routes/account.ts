import path from 'node:path';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { User } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { currentUser } from '../lib/session.js';
import { verifyPassword } from '../lib/crypto.js';
import {
  anonymizedProfile,
  buildExportDocument,
  DeleteAccountSchema,
  exportFileName,
  isExportExpired,
} from '../lib/account.js';

const ExportParamsSchema = z.object({ id: z.string().uuid('导出任务 ID 不合法') });

const EXPORT_TTL_MS = 24 * 60 * 60 * 1000;
const OPEN_TRIP_STATUSES = ['RECRUITING', 'LOCKED', 'IN_PROGRESS'] as const;

function ok<T>(data: T): { data: T } {
  return { data };
}

function fail(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.code(status).send({ error: { code, message } });
}

/** 导出文件目录,可通过 EXPORT_DIR 覆盖;默认放在 API 工作目录的 storage/exports */
function exportDir(): string {
  return process.env.EXPORT_DIR ?? path.resolve(process.cwd(), 'storage/exports');
}

function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie('__Host-sameplace_session', { path: '/' });
  reply.clearCookie('sameplace_session', { path: '/' });
}

/** 汇总当前用户可见的个人数据;不包含密码、会话令牌等敏感凭证 */
async function buildExport(user: User) {
  const [ownedTrips, memberships, joinRequests, messages, notifications] =
    await Promise.all([
      prisma.trip.findMany({
        where: { ownerId: user.id },
        select: {
          id: true,
          destinationName: true,
          destinationDetail: true,
          travelDate: true,
          windowStart: true,
          windowEnd: true,
          latestArrival: true,
          capacity: true,
          acceptedCount: true,
          luggage: true,
          fareEstimateCents: true,
          note: true,
          status: true,
          createdAt: true,
          members: {
            select: {
              role: true,
              state: true,
              joinedAt: true,
              leftAt: true,
              user: { select: { displayName: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      prisma.tripMember.findMany({
        where: { userId: user.id },
        select: {
          role: true,
          state: true,
          joinedAt: true,
          leftAt: true,
          trip: {
            select: {
              id: true,
              destinationName: true,
              status: true,
              travelDate: true,
              windowStart: true,
              windowEnd: true,
            },
          },
        },
        orderBy: { joinedAt: 'desc' },
        take: 200,
      }),
      prisma.joinRequest.findMany({
        where: { OR: [{ applicantId: user.id }, { trip: { ownerId: user.id } }] },
        select: {
          id: true,
          tripId: true,
          message: true,
          status: true,
          createdAt: true,
          decidedAt: true,
          applicant: { select: { displayName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
      prisma.message.findMany({
        where: { senderId: user.id },
        select: {
          id: true,
          content: true,
          createdAt: true,
          conversation: { select: { tripId: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 2000,
      }),
      prisma.notification.findMany({
        where: { userId: user.id },
        select: { id: true, type: true, tripId: true, readAt: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
    ]);

  return buildExportDocument(user, {
    ownedTrips,
    joinedTrips: memberships,
    joinRequests,
    messagesSent: messages,
    notifications,
  });
}

export async function registerAccountRoutes(app: FastifyInstance): Promise<void> {
  // 生成数据导出文件,24 小时内可下载一次或多次
  app.post('/me/export', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');

    const job = await prisma.exportJob.create({
      data: { userId: user.id, status: 'PROCESSING' },
    });

    try {
      const payload = await buildExport(user);
      const directory = exportDir();
      await mkdir(directory, { recursive: true });
      const fileKey = `${job.id}.json`;
      await writeFile(path.join(directory, fileKey), JSON.stringify(payload, null, 2), 'utf8');

      const expiresAt = new Date(Date.now() + EXPORT_TTL_MS);
      const completed = await prisma.exportJob.update({
        where: { id: job.id },
        data: {
          status: 'COMPLETED',
          fileKey,
          expiresAt,
          completedAt: new Date(),
        },
      });

      return reply.code(201).send(
        ok({
          exportJob: {
            id: completed.id,
            status: completed.status,
            expiresAt: expiresAt.toISOString(),
          },
        }),
      );
    } catch (error) {
      await prisma.exportJob
        .update({ where: { id: job.id }, data: { status: 'FAILED' } })
        .catch(() => undefined);
      request.log.error({ err: error }, '数据导出失败');
      return fail(reply, 500, 'EXPORT_FAILED', '数据导出暂时失败,请稍后重试');
    }
  });

  // 下载导出文件,只能访问自己的任务
  app.get('/me/export/:id', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');
    const params = ExportParamsSchema.safeParse(request.params);
    if (!params.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', params.error.issues[0]?.message ?? '导出任务 ID 不合法');
    }

    const job = await prisma.exportJob.findFirst({
      where: { id: params.data.id, userId: user.id },
      select: { id: true, status: true, fileKey: true, expiresAt: true },
    });
    if (!job) return fail(reply, 404, 'NOT_FOUND', '导出任务不存在');

    if (job.status !== 'COMPLETED' || !job.fileKey) {
      return reply.code(202).send(ok({ exportJob: { id: job.id, status: job.status } }));
    }

    if (isExportExpired(job.expiresAt)) {
      await prisma.exportJob.delete({ where: { id: job.id } }).catch(() => undefined);
      await rm(path.join(exportDir(), path.basename(job.fileKey)), { force: true }).catch(() => undefined);
      return fail(reply, 410, 'EXPORT_EXPIRED', '导出文件已过期,请重新导出');
    }

    let content: string;
    try {
      content = await readFile(path.join(exportDir(), path.basename(job.fileKey)), 'utf8');
    } catch {
      return fail(reply, 410, 'EXPORT_EXPIRED', '导出文件已失效,请重新导出');
    }

    return reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${exportFileName()}"`)
      .send(content);
  });

  // 删除账号:校验密码后取消进行中行程、解除成员关系、撤销会话并匿名化资料
  app.delete('/me', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return fail(reply, 401, 'UNAUTHENTICATED', '请先登录');

    const parsed = DeleteAccountSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? '请输入登录密码');
    }
    if (!verifyPassword(parsed.data.password, user.passwordHash)) {
      return fail(reply, 401, 'INVALID_PASSWORD', '密码不正确,账号未删除');
    }

    const now = new Date();
    const exportFiles: string[] = [];

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`;

      const ownedOpenTrips = await tx.trip.findMany({
        where: { ownerId: user.id, status: { in: [...OPEN_TRIP_STATUSES] } },
        select: {
          id: true,
          destinationName: true,
          members: {
            where: { state: 'ACTIVE', userId: { not: user.id } },
            select: { userId: true },
          },
        },
      });

      for (const trip of ownedOpenTrips) {
        await tx.trip.update({
          where: { id: trip.id },
          data: { status: 'CANCELED', version: { increment: 1 } },
        });
        await tx.joinRequest.updateMany({
          where: { tripId: trip.id, status: 'PENDING' },
          data: { status: 'EXPIRED', decidedAt: now },
        });
        await tx.joinRequest.updateMany({
          where: { tripId: trip.id, status: 'ACCEPTED' },
          data: { status: 'CANCELED', decidedAt: now },
        });
        await tx.conversation.updateMany({
          where: { tripId: trip.id },
          data: { closedAt: now },
        });
        if (trip.members.length > 0) {
          await tx.notification.createMany({
            data: trip.members.map((member) => ({
              userId: member.userId,
              type: 'TRIP_CANCELED',
              tripId: trip.id,
              dedupeKey: `trip:${trip.id}:canceled`,
              payload: { destinationName: trip.destinationName },
            })),
            skipDuplicates: true,
          });
        }
      }

      const memberships = await tx.tripMember.findMany({
        where: {
          userId: user.id,
          state: 'ACTIVE',
          trip: { ownerId: { not: user.id } },
        },
        select: { tripId: true },
      });

      for (const membership of memberships) {
        const recipients = await tx.tripMember.findMany({
          where: { tripId: membership.tripId, state: 'ACTIVE', userId: { not: user.id } },
          select: { userId: true },
        });
        if (recipients.length > 0) {
          await tx.notification.createMany({
            data: recipients.map((member) => ({
              userId: member.userId,
              type: 'MEMBER_LEFT',
              tripId: membership.tripId,
              dedupeKey: `trip:${membership.tripId}:left:${user.id}`,
              payload: { memberName: user.displayName },
            })),
            skipDuplicates: true,
          });
        }
      }

      await tx.tripMember.updateMany({
        where: { userId: user.id, state: 'ACTIVE' },
        data: { state: 'LEFT', leftAt: now },
      });
      await tx.joinRequest.updateMany({
        where: { applicantId: user.id, status: 'PENDING' },
        data: { status: 'CANCELED', decidedAt: now },
      });
      await tx.joinRequest.updateMany({
        where: { applicantId: user.id, status: 'ACCEPTED' },
        data: { status: 'WITHDRAWN', decidedAt: now },
      });

      const jobs = await tx.exportJob.findMany({
        where: { userId: user.id },
        select: { fileKey: true },
      });
      for (const job of jobs) {
        if (job.fileKey) exportFiles.push(job.fileKey);
      }
      await tx.exportJob.deleteMany({ where: { userId: user.id } });
      await tx.notification.deleteMany({ where: { userId: user.id } });
      await tx.productEvent.updateMany({ where: { userId: user.id }, data: { userId: null } });
      await tx.authSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.user.update({
        where: { id: user.id },
        data: anonymizedProfile(),
      });
    });

    for (const fileKey of exportFiles) {
      await rm(path.join(exportDir(), path.basename(fileKey)), { force: true }).catch(() => undefined);
    }

    clearSessionCookie(reply);
    return ok({ deleted: true });
  });
}