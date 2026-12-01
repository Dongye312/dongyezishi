import { createHash } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { User } from '@prisma/client';
import { prisma } from './prisma.js';

const COOKIE_NAMES = ['__Host-sameplace_session', 'sameplace_session'] as const;

/** 读取服务端不透明会话;未登录、已撤销或过期时返回 null */
export async function currentUser(request: FastifyRequest): Promise<User | null> {
  let token: string | undefined;
  for (const name of COOKIE_NAMES) {
    const value = request.cookies[name];
    if (value) {
      token = value;
      break;
    }
  }
  if (!token) return null;

  const tokenHash = createHash('sha256').update(token).digest('hex');
  const session = await prisma.authSession.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (!session) return null;
  if (session.revokedAt) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  if (session.user.status !== 'ACTIVE') return null;
  return session.user;
}