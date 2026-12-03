import { describe, expect, it } from 'vitest';
import { encryptPhone } from '../src/lib/crypto.js';
import {
  anonymizedProfile,
  buildExportDocument,
  DeleteAccountSchema,
  DELETED_DISPLAY_NAME,
  EXPORT_FORMAT_VERSION,
  exportFileName,
  isExportExpired,
} from '../src/lib/account.js';

const baseUser = {
  id: 'user-1',
  displayName: '张三',
  
  schoolName: '测试大学',
  campusName: '主校区',
  phoneCiphertext: null as string | null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
};

const emptyDataset = {
  ownedTrips: [] as unknown[],
  joinedTrips: [] as unknown[],
  joinRequests: [] as unknown[],
  messagesSent: [] as unknown[],
  notifications: [] as unknown[],
};

describe('导出文档组装', () => {
  it('写入格式版本、导出时间与账号基础信息', () => {
    const now = new Date('2026-12-03T08:00:00.000Z');
    const document = buildExportDocument(baseUser, emptyDataset, now);

    expect(document.formatVersion).toBe(EXPORT_FORMAT_VERSION);
    expect(document.exportedAt).toBe('2026-12-03T08:00:00.000Z');
    expect(document.account.id).toBe('user-1');
    expect(document.account.displayName).toBe('张三');
    expect(document.account.schoolName).toBe('测试大学');
    expect(document.account.createdAt).toEqual(baseUser.createdAt);
  });

  it('没有手机号密文时导出 phone 为 null', () => {
    const document = buildExportDocument(baseUser, emptyDataset);
    expect(document.account.phone).toBeNull();
  });

  it('有手机号密文时导出解密后的手机号', () => {
    const phone = '+8613800000000';
    const document = buildExportDocument(
      { ...baseUser, phoneCiphertext: encryptPhone(phone) },
      emptyDataset,
    );
    expect(document.account.phone).toBe(phone);
  });

  it('不导出密码哈希、手机号密文等凭证字段', () => {
    const document = buildExportDocument(
      { ...baseUser, phoneCiphertext: encryptPhone('+8613800000001') },
      emptyDataset,
    );
    expect('passwordHash' in document.account).toBe(false);
    expect('phoneCiphertext' in document.account).toBe(false);
    expect('phoneHash' in document.account).toBe(false);
  });

  it('完整保留各数据集且不改变引用顺序', () => {
    const dataset = {
      ownedTrips: [{ id: 'trip-1' }],
      joinedTrips: [{ tripId: 'trip-2' }],
      joinRequests: [{ id: 'request-1' }],
      messagesSent: [{ id: 'message-1' }],
      notifications: [{ id: 'notification-1' }],
    };
    const document = buildExportDocument(baseUser, dataset);

    expect(document.ownedTrips).toEqual(dataset.ownedTrips);
    expect(document.joinedTrips).toEqual(dataset.joinedTrips);
    expect(document.joinRequests).toEqual(dataset.joinRequests);
    expect(document.messagesSent).toEqual(dataset.messagesSent);
    expect(document.notifications).toEqual(dataset.notifications);
  });
});

describe('导出文件生命周期', () => {
  it('文件名使用 UTC 日期且为 ASCII', () => {
    expect(exportFileName(new Date('2026-12-03T23:30:00.000Z'))).toBe(
      'sameplace-export-2026-12-03.json',
    );
  });

  it('没有到期时间视为未过期', () => {
    expect(isExportExpired(null, new Date('2026-12-03T00:00:00.000Z'))).toBe(false);
  });

  it('到期时间等于当前时刻视为已过期', () => {
    const now = new Date('2026-12-03T00:00:00.000Z');
    expect(isExportExpired(new Date(now), now)).toBe(true);
  });

  it('到期时间在当前时刻之前视为已过期', () => {
    const now = new Date('2026-12-03T00:00:00.000Z');
    expect(isExportExpired(new Date('2026-12-02T23:59:59.000Z'), now)).toBe(true);
  });

  it('到期时间晚于当前时刻视为未过期', () => {
    const now = new Date('2026-12-03T00:00:00.000Z');
    expect(isExportExpired(new Date('2026-12-03T00:00:01.000Z'), now)).toBe(false);
  });
});

describe('删除账号匿名化资料', () => {
  it('清空手机号密文、密码哈希与学校资料', () => {
    const profile = anonymizedProfile();
    expect(profile.phoneCiphertext).toBeNull();
    expect(profile.phoneHash).toBeNull();
    expect(profile.phoneKeyVersion).toBeNull();
    expect(profile.passwordHash).toBeNull();
    expect(profile.avatarUrl).toBeNull();
    expect(profile.schoolName).toBeNull();
    expect(profile.campusName).toBeNull();
  });

  it('状态置为 DELETED 且昵称固定为已注销用户', () => {
    const profile = anonymizedProfile();
    expect(profile.status).toBe('DELETED');
    expect(profile.displayName).toBe(DELETED_DISPLAY_NAME);
  });
});

describe('删除账号密码校验', () => {
  it('拒绝少于 8 位的密码', () => {
    const parsed = DeleteAccountSchema.safeParse({ password: '1234567' });
    expect(parsed.success).toBe(false);
  });

  it('接受 8 到 64 位的密码', () => {
    expect(DeleteAccountSchema.safeParse({ password: '12345678' }).success).toBe(true);
    expect(DeleteAccountSchema.safeParse({ password: 'a'.repeat(64) }).success).toBe(true);
  });

  it('拒绝超过 64 位的密码', () => {
    const parsed = DeleteAccountSchema.safeParse({ password: 'a'.repeat(65) });
    expect(parsed.success).toBe(false);
  });

  it('拒绝缺少密码字段的请求', () => {
    expect(DeleteAccountSchema.safeParse({}).success).toBe(false);
  });
});