import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

function pepper(): string {
  return process.env.PHONE_HASH_PEPPER ?? 'dev-phone-pepper-change-me';
}

function encryptionKey(): Buffer {
  const secret =
    process.env.PHONE_ENCRYPTION_KEY ??
    process.env.PHONE_ENC_KEY ??
    'dev-phone-encryption-key-change-me';
  return createHash('sha256').update(secret).digest();
}

/** 手机号唯一查询哈希:HMAC-SHA256(phone, pepper) */
export function hashPhone(phoneE164: string): string {
  return createHmac('sha256', pepper()).update(phoneE164).digest('hex');
}

/** 会话令牌只存 SHA-256 哈希 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

const SCRYPT_KEY_LENGTH = 64;

/** 密码使用 scrypt + 随机盐保存,格式:scrypt$salt$hash */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, SCRYPT_KEY_LENGTH);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const [scheme, saltHex, hashHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  try {
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    if (salt.length === 0 || expected.length === 0) return false;
    const derived = scryptSync(password, salt, expected.length);
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** 手机号 AES-256-GCM 加密,格式:iv.tag.ciphertext.keyVersion */
export function encryptPhone(phoneE164: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(phoneE164, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString('base64url'), tag.toString('base64url'), encrypted.toString('base64url'), '1'].join(
    '.',
  );
}

/** 解密手机号,仅用于生成昵称等展示用途 */
export function decryptPhone(payload: string): string | null {
  const [ivPart, tagPart, dataPart] = payload.split('.');
  if (!ivPart || !tagPart || !dataPart) return null;
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      encryptionKey(),
      Buffer.from(ivPart, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function safeEqualHex(left: string, right: string): boolean {
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}