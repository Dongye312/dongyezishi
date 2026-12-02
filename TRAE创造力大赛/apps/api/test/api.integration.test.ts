import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const PICKUP_POINT_ID = '22222222-2222-4222-8222-222222222222';
const PASSWORD = 'test12345';

let app: FastifyInstance;
const cookies: Record<'owner' | 'b' | 'c', string> = { owner: '', b: '', c: '' };

function auth(cookie: string): Record<string, string> {
  return { cookie: `sameplace_session=${cookie}` };
}

function cookieOf(response: { cookies: Array<{ name: string; value: string }> }): string {
  return response.cookies.find((item) => item.name === 'sameplace_session')?.value ?? '';
}

async function register(displayName: string, phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      phone,
      password: PASSWORD,
      displayName,
      schoolName: '测试大学',
      campusName: '主校区',
    },
  });
  return { status: response.statusCode, cookie: cookieOf(response), body: response.json() };
}

/** 生成未来某个整点出发的时间窗(Asia/Shanghai 日期) */
function futureWindow(offsetHours: number, durationMinutes = 45) {
  const start = new Date(Date.now() + offsetHours * 3_600_000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  const travelDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(start);
  return { travelDate, windowStart: start.toISOString(), windowEnd: end.toISOString() };
}

async function createTrip(cookie: string, offsetHours: number, capacity = 2, idempotencyKey?: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/trips',
    headers: {
      ...auth(cookie),
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
    },
    payload: {
      pickupPointId: PICKUP_POINT_ID,
      destinationName: '江州机场',
      destinationDetail: 'T2 出发层',
      ...futureWindow(offsetHours),
      capacity,
      luggage: 'NORMAL',
      note: '集成测试行程',
    },
  });
  return { status: response.statusCode, body: response.json() };
}

async function apply(cookie: string, tripId: string) {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/trips/${tripId}/requests`,
    headers: auth(cookie),
    payload: {},
  });
  const body = response.json() as { data?: { id?: string; request?: { id?: string } } };
  return {
    status: response.statusCode,
    requestId: body.data?.id ?? body.data?.request?.id ?? '',
    body,
  };
}

function accept(cookie: string, requestId: string) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/join-requests/${requestId}/accept`,
    headers: auth(cookie),
    payload: {},
  });
}

function tripIdOf(body: Record<string, unknown>): string {
  const data = body.data as Record<string, unknown> | undefined;
  const trip = data?.trip as Record<string, unknown> | undefined;
  return (trip?.id as string) ?? (data?.id as string) ?? '';
}

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  // 清空测试 schema 中的业务数据(按外键依赖顺序)
  await prisma.notification.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.rideStatus.deleteMany();
  await prisma.joinRequest.deleteMany();
  await prisma.tripMember.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.authSession.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('认证与会话', () => {
  it('未登录访问 /me 返回 401', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/me' });
    expect(response.statusCode).toBe(401);
  });

  it('注册三个账号并签发会话', async () => {
    const owner = await register('发起人甲', '13800000001');
    const b = await register('同行者乙', '13800000002');
    const c = await register('同行者丙', '13800000003');

    expect([200, 201]).toContain(owner.status);
    expect([200, 201]).toContain(b.status);
    expect([200, 201]).toContain(c.status);
    expect(owner.cookie).not.toBe('');
    cookies.owner = owner.cookie;
    cookies.b = b.cookie;
    cookies.c = c.cookie;
  });

  it('重复注册同一手机号返回 409', async () => {
    const duplicate = await register('重复账号', '13800000001');
    expect(duplicate.status).toBe(409);
  });
});

describe('发布行程', () => {
  let tripId = '';

  it('创建行程成功', async () => {
    const created = await createTrip(cookies.owner, 24, 2, 'idem-integration-1');
    expect(created.status).toBe(201);
    tripId = tripIdOf(created.body);
    expect(tripId).not.toBe('');
  });

  it('相同幂等键重试返回同一行程', async () => {
    const retried = await createTrip(cookies.owner, 24, 2, 'idem-integration-1');
    expect([200, 201]).toContain(retried.status);
    expect(tripIdOf(retried.body)).toBe(tripId);
  });

  it('同一发起人时间重叠的行程被拒绝', async () => {
    const conflict = await createTrip(cookies.owner, 24, 2);
    expect(conflict.status).toBe(409);
  });

  it('非成员无法读取集合卡', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/trips/${tripId}/meeting-card`,
      headers: auth(cookies.b),
    });
    expect(response.statusCode).toBe(404);
  });

  it('未登录无法读取集合卡', async () => {
    const response = await app.inject({ method: 'GET', url: `/api/v1/trips/${tripId}/meeting-card` });
    expect(response.statusCode).toBe(401);
  });

  it('审批与成员生命周期', async () => {
    const bApply = await apply(cookies.b, tripId);
    const cApply = await apply(cookies.c, tripId);
    expect(bApply.status).toBe(201);
    expect(cApply.status).toBe(201);
    expect(bApply.requestId).not.toBe('');
    expect(cApply.requestId).not.toBe('');

    // 非发起人不能审批
    const forbidden = await accept(cookies.b, cApply.requestId);
    expect(forbidden.statusCode).toBe(403);

    // 发起人接受乙
    const accepted = await accept(cookies.owner, bApply.requestId);
    expect([200, 201]).toContain(accepted.statusCode);

    // 重复接受同一申请保持幂等
    const again = await accept(cookies.owner, bApply.requestId);
    expect([200, 201]).toContain(again.statusCode);

    // 成员可读取集合卡
    const card = await app.inject({
      method: 'GET',
      url: `/api/v1/trips/${tripId}/meeting-card`,
      headers: auth(cookies.b),
    });
    expect(card.statusCode).toBe(200);
    const cardBody = card.json() as { data: { members: Array<{ name: string }>; rideStatus: unknown } };
    expect(cardBody.data.members.length).toBe(2);
    expect(cardBody.data.rideStatus).toBeNull();

    // 满员后拒绝另一份申请
    const overflow = await accept(cookies.owner, cApply.requestId);
    expect(overflow.statusCode).toBe(409);
  });

  it('状态机:未出发不能结束,出发后可以结束', async () => {
    const earlyComplete = await app.inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/complete`,
      headers: auth(cookies.owner),
      payload: {},
    });
    expect(earlyComplete.statusCode).toBe(409);

    const started = await app.inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/start`,
      headers: auth(cookies.owner),
      payload: {},
    });
    expect([200, 201]).toContain(started.statusCode);

    // 叫车进度:发起人可更新,成员不可
    const rideByOwner = await app.inject({
      method: 'PATCH',
      url: `/api/v1/trips/${tripId}/ride-status`,
      headers: auth(cookies.owner),
      payload: { state: 'BOOKED' },
    });
    expect(rideByOwner.statusCode).toBe(200);

    const rideByMember = await app.inject({
      method: 'PATCH',
      url: `/api/v1/trips/${tripId}/ride-status`,
      headers: auth(cookies.b),
      payload: { state: 'ARRIVED' },
    });
    expect(rideByMember.statusCode).toBe(403);

    const completed = await app.inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/complete`,
      headers: auth(cookies.owner),
      payload: {},
    });
    expect([200, 201]).toContain(completed.statusCode);
  });

  it('行程结束后群聊只读', async () => {
    const message = await app.inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/messages`,
      headers: auth(cookies.b),
      payload: { content: '结束后不应该还能发言' },
    });
    expect(message.statusCode).toBe(409);
  });
});

describe('并发争抢最后余位', () => {
  it('两个接受请求同时到达,只有一个成功', async () => {
    const created = await createTrip(cookies.owner, 48, 2);
    expect(created.status).toBe(201);
    const tripId = tripIdOf(created.body);

    const bApply = await apply(cookies.b, tripId);
    const cApply = await apply(cookies.c, tripId);
    expect(bApply.status).toBe(201);
    expect(cApply.status).toBe(201);

    const [first, second] = await Promise.all([
      accept(cookies.owner, bApply.requestId),
      accept(cookies.owner, cApply.requestId),
    ]);

    const statuses = [first.statusCode, second.statusCode].sort((left, right) => left - right);
    expect(statuses).toEqual([200, 409]);

    // 数据库中有效成员数不会超过容量
    const members = await prisma.tripMember.count({
      where: { tripId, state: 'ACTIVE' },
    });
    expect(members).toBeLessThanOrEqual(2);
  });
});

describe('历史通知残留不影响审批', () => {
  it('已存在同 dedupeKey 通知时仍能接受申请', async () => {
    const created = await createTrip(cookies.owner, 72, 2);
    expect(created.status).toBe(201);
    const tripId = tripIdOf(created.body);

    const applied = await apply(cookies.b, tripId);
    expect(applied.status).toBe(201);

    const requestRow = await prisma.joinRequest.findUnique({
      where: { id: applied.requestId },
      select: { applicantId: true },
    });
    expect(requestRow).not.toBeNull();

    // 模拟 seed 或历史操作遗留的接受通知
    await prisma.notification.create({
      data: {
        userId: requestRow!.applicantId,
        type: 'REQUEST_ACCEPTED',
        tripId,
        dedupeKey: `request:${applied.requestId}:accepted`,
      },
    });

    const accepted = await accept(cookies.owner, applied.requestId);
    expect([200, 201]).toContain(accepted.statusCode);

    const member = await prisma.tripMember.findUnique({
      where: { tripId_userId: { tripId, userId: requestRow!.applicantId } },
      select: { state: true },
    });
    expect(member?.state).toBe('ACTIVE');
  });
});