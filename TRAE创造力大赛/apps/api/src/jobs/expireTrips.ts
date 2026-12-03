import { prisma } from '../lib/prisma.js';

const ADVISORY_LOCK_KEY = 823001;
const BATCH_SIZE = 500;
const INTERVAL_MS = 30_000;

const EXPIRABLE_STATUSES = ['RECRUITING', 'LOCKED', 'IN_PROGRESS'] as const;

let timer: NodeJS.Timeout | undefined;
let running = false;

/**
 * 到达出发时间窗开始时,将仍在招募的行程置为 LOCKED,并让待处理申请过期。
 * 与过期任务共用 advisory lock,保证多实例下只有一个进程执行。
 */
export async function lockStartedTrips(now = new Date()): Promise<number> {
  const lock = await prisma.$queryRaw<Array<{ locked: boolean }>>`
    SELECT pg_try_advisory_lock(${ADVISORY_LOCK_KEY}) AS locked
  `;
  if (!lock[0]?.locked) return 0;

  try {
    const candidates = await prisma.trip.findMany({
      where: {
        status: 'RECRUITING',
        windowStart: { lte: now },
      },
      select: {
        id: true,
        joinRequests: {
          where: { status: 'PENDING' },
          select: { id: true, applicantId: true },
        },
      },
      take: BATCH_SIZE,
    });

    let lockedCount = 0;
    for (const trip of candidates) {
      const changed = await prisma.$transaction(async (tx) => {
        const updated = await tx.trip.updateMany({
          where: { id: trip.id, status: 'RECRUITING' },
          data: { status: 'LOCKED', version: { increment: 1 } },
        });
        if (updated.count === 0) return 0;

        await tx.joinRequest.updateMany({
          where: { tripId: trip.id, status: 'PENDING' },
          data: { status: 'EXPIRED', decidedAt: new Date() },
        });

        if (trip.joinRequests.length > 0) {
          await tx.notification.createMany({
            data: trip.joinRequests.map((request) => ({
              userId: request.applicantId,
              type: 'REQUEST_EXPIRED',
              tripId: trip.id,
              dedupeKey: `request:${request.id}:expired`,
              payload: { requestId: request.id },
            })),
            skipDuplicates: true,
          });
        }
        return 1;
      });
      lockedCount += changed;
    }
    return lockedCount;
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(${ADVISORY_LOCK_KEY})`;
  }
}

/**
 * 将超过时间窗结束 2 小时的行程置为 EXPIRED。
 * 使用 advisory lock 保证多实例下只有一个进程执行;任务本身幂等。
 */
export async function expireOverdueTrips(now = new Date()): Promise<number> {
  const lock = await prisma.$queryRaw<Array<{ locked: boolean }>>`
    SELECT pg_try_advisory_lock(${ADVISORY_LOCK_KEY}) AS locked
  `;
  if (!lock[0]?.locked) return 0;

  try {
    const candidates = await prisma.trip.findMany({
      where: {
        status: { in: [...EXPIRABLE_STATUSES] },
        expiresAt: { lte: now },
      },
      select: {
        id: true,
        destinationName: true,
        members: { where: { state: 'ACTIVE' }, select: { userId: true } },
      },
      take: BATCH_SIZE,
    });

    let expiredCount = 0;
    for (const trip of candidates) {
      const changed = await prisma.$transaction(async (tx) => {
        const updated = await tx.trip.updateMany({
          where: { id: trip.id, status: { in: [...EXPIRABLE_STATUSES] } },
          data: { status: 'EXPIRED', version: { increment: 1 } },
        });
        if (updated.count === 0) return 0;

        await tx.joinRequest.updateMany({
          where: { tripId: trip.id, status: { in: ['PENDING', 'ACCEPTED'] } },
          data: { status: 'EXPIRED', decidedAt: new Date() },
        });

        if (trip.members.length > 0) {
          await tx.notification.createMany({
            data: trip.members.map((member) => ({
              userId: member.userId,
              type: 'TRIP_EXPIRED',
              tripId: trip.id,
              dedupeKey: `trip:${trip.id}:expired`,
              payload: { destinationName: trip.destinationName },
            })),
            skipDuplicates: true,
          });
        }
        return 1;
      });
      expiredCount += changed;
    }
    return expiredCount;
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(${ADVISORY_LOCK_KEY})`;
  }
}

export function startTripExpiryJob(): void {
  if (timer) return;
  const tick = () => {
    if (running) return;
    running = true;
    void (async () => {
      await lockStartedTrips();
      await expireOverdueTrips();
    })()
      .catch((error) => {
        console.error('行程过期任务失败', error instanceof Error ? error.message : error);
      })
      .finally(() => {
        running = false;
      });
  };
  timer = setInterval(tick, INTERVAL_MS);
  timer.unref?.();
  tick();
}

export function stopTripExpiryJob(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = undefined;
}