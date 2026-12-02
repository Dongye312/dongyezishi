import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  PasswordLoginSchema,
  RegisterAccountSchema,
  normalizePhone,
} from '@sameplace/contracts';
import { prisma } from '../lib/prisma.js';
import {
  encryptPhone,
  generateSessionToken,
  hashPassword,
  hashPhone,
  hashToken,
  verifyPassword,
} from '../lib/crypto.js';

const SESSION_COOKIE_PROD = '__Host-sameplace_session';
const SESSION_COOKIE_DEV = 'sameplace_session';
const SESSION_DAYS = 30;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;

const DemoSessionSchema = z.object({
  identity: z.enum(['organizer', 'traveler', 'admin']),
});

const DEMO_USER_IDS = {
  organizer: '44444444-4444-4444-8444-444444444401',
  traveler: '44444444-4444-4444-8444-444444444402',
  admin: '44444444-4444-4444-8444-444444444404',
} as const;

interface LoginFailure {
  count: number;
  resetAt: number;
}

const loginFailures = new Map<string, LoginFailure>();

function ok<T>(data: T): { data: T } {
  return { data };
}

function fail(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.code(status).send({ error: { code, message } });
}

function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

function cookieName(): string {
  return isProduction() ? SESSION_COOKIE_PROD : SESSION_COOKIE_DEV;
}

function setSessionCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(cookieName(), token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction(),
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE_PROD, { path: '/' });
  reply.clearCookie(SESSION_COOKIE_DEV, { path: '/' });
}

function readSessionToken(request: FastifyRequest): string | undefined {
  return request.cookies[SESSION_COOKIE_PROD] ?? request.cookies[SESSION_COOKIE_DEV];
}

function toMe(user: {
  id: string;
  displayName: string;
  role: string;
  schoolId: string;
  schoolName: string | null;
  campusName: string | null;
}) {
  return {
    id: user.id,
    displayName: user.displayName,
    role: user.role,
    schoolId: user.schoolId,
    schoolName: user.schoolName,
    campusName: user.campusName,
  };
}

async function createSession(userId: string, request: FastifyRequest): Promise<string> {
  const token = generateSessionToken();
  await prisma.authSession.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
      lastSeenAt: new Date(),
      deviceSummary: (request.headers['user-agent'] ?? '').slice(0, 120) || null,
    },
  });
  return token;
}

function loginLockRemaining(phoneHash: string): number {
  const failure = loginFailures.get(phoneHash);
  if (!failure) return 0;
  if (failure.resetAt <= Date.now()) {
    loginFailures.delete(phoneHash);
    return 0;
  }
  return failure.count >= LOGIN_MAX_FAILURES ? failure.resetAt - Date.now() : 0;
}

function recordLoginFailure(phoneHash: string): void {
  const now = Date.now();
  const failure = loginFailures.get(phoneHash);
  if (!failure || failure.resetAt <= now) {
    loginFailures.set(phoneHash, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return;
  }
  failure.count += 1;
}

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  app.post('/auth/register', async (request, reply) => {
    const parsed = RegisterAccountSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? '注册信息不合法');
    }

    const phone = normalizePhone(parsed.data.phone);
    if (!phone) return fail(reply, 400, 'VALIDATION_ERROR', '请输入正确的手机号');

    const phoneHash = hashPhone(phone);
    const existing = await prisma.user.findUnique({ where: { phoneHash }, select: { id: true } });
    if (existing) {
      return fail(reply, 409, 'PHONE_TAKEN', '该手机号已注册,请直接登录');
    }

    const school = await prisma.school.findFirst({
      where: { status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!school) return fail(reply, 503, 'UNAVAILABLE', '校园尚未完成配置');

    let user;
    try {
      user = await prisma.user.create({
        data: {
          schoolId: school.id,
          phoneHash,
          phoneCiphertext: encryptPhone(phone),
          phoneKeyVersion: 1,
          passwordHash: hashPassword(parsed.data.password),
          displayName: parsed.data.displayName ?? `同学${phone.slice(-4)}`,
          schoolName: parsed.data.schoolName,
          campusName: parsed.data.campusName,
          role: 'USER',
          status: 'ACTIVE',
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return fail(reply, 409, 'PHONE_TAKEN', '该手机号已注册,请直接登录');
      }
      throw error;
    }

    const token = await createSession(user.id, request);
    setSessionCookie(reply, token);
    return reply.code(201).send(ok({ user: toMe(user), isNewUser: true }));
  });

  app.post('/auth/login', async (request, reply) => {
    const parsed = PasswordLoginSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? '登录信息不合法');
    }

    const phone = normalizePhone(parsed.data.phone);
    if (!phone) return fail(reply, 400, 'VALIDATION_ERROR', '请输入正确的手机号');
    const phoneHash = hashPhone(phone);

    const lockedFor = loginLockRemaining(phoneHash);
    if (lockedFor > 0) {
      reply.header('Retry-After', String(Math.ceil(lockedFor / 1000)));
      return fail(reply, 429, 'RATE_LIMITED', '密码错误次数过多,请稍后再试');
    }

    const user = await prisma.user.findUnique({ where: { phoneHash } });
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      recordLoginFailure(phoneHash);
      return fail(reply, 401, 'UNAUTHENTICATED', '手机号或密码不正确');
    }
    if (user.status !== 'ACTIVE') {
      return fail(reply, 403, 'FORBIDDEN', '账号已被暂停,请联系校园管理员');
    }

    loginFailures.delete(phoneHash);
    const token = await createSession(user.id, request);
    setSessionCookie(reply, token);
    return ok({ user: toMe(user) });
  });

  app.post('/auth/logout', async (request, reply) => {
    const token = readSessionToken(request);
    if (token) {
      await prisma.authSession.updateMany({
        where: { tokenHash: hashToken(token), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    clearSessionCookie(reply);
    return ok({ ok: true });
  });

  app.post('/demo/session', async (request, reply) => {
    const demoEnabled = process.env.DEMO_MODE === 'true' || process.env.NODE_ENV !== 'production';
    if (!demoEnabled) {
      return fail(reply, 404, 'NOT_FOUND', '演示会话未启用');
    }
    const parsed = DemoSessionSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(reply, 400, 'VALIDATION_ERROR', '演示身份不合法');
    }

    const user = await prisma.user.findUnique({ where: { id: DEMO_USER_IDS[parsed.data.identity] } });
    if (!user) {
      return fail(reply, 404, 'NOT_FOUND', '演示账号不存在,请先运行 pnpm prisma:seed');
    }
    if (user.status !== 'ACTIVE') {
      return fail(reply, 403, 'FORBIDDEN', '演示账号不可用');
    }

    const token = await createSession(user.id, request);
    setSessionCookie(reply, token);
    return ok({ user: toMe(user) });
  });
}