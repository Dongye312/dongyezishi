import type { User } from '@prisma/client';
import { z } from 'zod';
import { decryptPhone } from './crypto.js';

export const DeleteAccountSchema = z.object({
  password: z.string().min(8, '请输入至少 8 位登录密码').max(64, '密码过长'),
});

export const EXPORT_FORMAT_VERSION = 1;
export const DELETED_DISPLAY_NAME = '已注销用户';

/** 导出文档中的数据集,由路由层从数据库读取后传入 */
export interface ExportDataset {
  ownedTrips: unknown[];
  joinedTrips: unknown[];
  joinRequests: unknown[];
  messagesSent: unknown[];
  notifications: unknown[];
}

type ExportAccountSource = Pick<
  User,
  'id' | 'displayName' | 'schoolName' | 'campusName' | 'phoneCiphertext' | 'createdAt'
>;

/** 组装导出文档;仅包含用户本人数据,不包含密码哈希与会话令牌 */
export function buildExportDocument(
  user: ExportAccountSource,
  dataset: ExportDataset,
  now: Date = new Date(),
) {
  return {
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    account: {
      id: user.id,
      displayName: user.displayName,
      schoolName: user.schoolName,
      campusName: user.campusName,
      phone: user.phoneCiphertext ? decryptPhone(user.phoneCiphertext) : null,
      createdAt: user.createdAt,
    },
    ...dataset,
  };
}

/** 下载文件名固定为 ASCII,避免响应头编码问题 */
export function exportFileName(now: Date = new Date()): string {
  return `sameplace-export-${now.toISOString().slice(0, 10)}.json`;
}

/** 到期时间等于当前时刻即视为过期;没有到期时间视为不过期 */
export function isExportExpired(expiresAt: Date | null, now: Date = new Date()): boolean {
  return expiresAt ? expiresAt.getTime() <= now.getTime() : false;
}

/** 删除账号时写入的匿名化资料,确保手机号与密码凭证全部清空 */
export function anonymizedProfile() {
  return {
    displayName: DELETED_DISPLAY_NAME,
    avatarUrl: null,
    phoneCiphertext: null,
    phoneHash: null,
    phoneKeyVersion: null,
    passwordHash: null,
    schoolName: null,
    campusName: null,
    status: 'DELETED' as const,
  };
}