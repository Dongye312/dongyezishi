/**
 * 本地演示数据库:IndexedDB 持久化
 *
 * 仅在未连接后端 API 的前端演示模式下使用。
 * 账号、行程、申请、群聊与叫车进度都保存在当前浏览器,
 * 不会上传到任何服务器;换设备或清除站点数据后会丢失。
 */
import { normalizePhone } from '@sameplace/contracts';
import type { RideState } from '@sameplace/contracts';
import type { DemoState } from './store';
import type { ChatMessage, DemoUser } from './types';

const DB_NAME = 'sameplace-local';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

const STATE_KEY = 'state';
const ACCOUNTS_KEY = 'accounts';
const MESSAGES_KEY = 'messages';
const RIDES_KEY = 'rides';

const PASSWORD_ITERATIONS = 120_000;
const SEED_PASSWORD = '12345678';

export interface LocalAccount {
  id: string;
  phone: string;
  displayName: string;
  schoolName: string;
  campusName: string;
  salt: string;
  hash: string;
  createdAt: string;
}

export interface StoredRideStatus {
  state: RideState;
  updatedAt: string;
}

export type StoredMessages = Record<string, ChatMessage[]>;
export type StoredRides = Record<string, StoredRideStatus>;

export interface LocalRegisterInput {
  phone: string;
  password: string;
  schoolName: string;
  campusName: string;
  displayName?: string;
}

export interface LocalAuthResult {
  ok: boolean;
  user?: DemoUser;
  error?: string;
}

const SEED_ACCOUNTS = [
  { id: 'u_me', phone: '+8613800138000', displayName: '陈默' },
  { id: 'u_shen', phone: '+8613900139000', displayName: '沈一' },
] as const;

let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('当前浏览器不支持 IndexedDB'));
  }
  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB 打开失败'));
    });
  }
  return databasePromise;
}

async function readKey<T>(key: string): Promise<T | null> {
  const db = await openDatabase();
  return new Promise<T | null>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error('读取本地数据失败'));
  });
}

async function writeKey(key: string, value: unknown): Promise<void> {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('写入本地数据失败'));
  });
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(Math.floor(hex.length / 2)));
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

/** 非安全上下文没有 WebCrypto 时的降级摘要,只用于本地演示 */
function fallbackDigest(saltHex: string, password: string): string {
  const raw = `${saltHex}:${password}`;
  let hash = 2166136261;
  for (let index = 0; index < raw.length; index += 1) {
    hash ^= raw.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a$${(hash >>> 0).toString(16)}`;
}

async function digestPassword(
  password: string,
  saltHex?: string,
): Promise<{ salt: string; hash: string }> {
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  if (!crypto.subtle) {
    return { salt: toHex(salt), hash: fallbackDigest(toHex(salt), password) };
  }
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PASSWORD_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return { salt: toHex(salt), hash: toHex(new Uint8Array(bits)) };
}

function toDemoUser(account: LocalAccount): DemoUser {
  return {
    id: account.id,
    name: account.displayName,
    phone: account.phone,
    schoolName: account.schoolName,
    campusName: account.campusName,
  };
}

async function readAccounts(): Promise<LocalAccount[]> {
  return (await readKey<LocalAccount[]>(ACCOUNTS_KEY)) ?? [];
}

/** 首次进入时补齐两个可直接登录的演示账号(密码 12345678) */
export async function ensureSeedAccounts(): Promise<void> {
  const accounts = await readAccounts();
  const missing = SEED_ACCOUNTS.filter(
    (seed) => !accounts.some((account) => account.phone === seed.phone),
  );
  if (missing.length === 0) return;

  const created: LocalAccount[] = [];
  for (const seed of missing) {
    const { salt, hash } = await digestPassword(SEED_PASSWORD);
    created.push({
      id: seed.id,
      phone: seed.phone,
      displayName: seed.displayName,
      schoolName: '江州大学(试点)',
      campusName: '主校区',
      salt,
      hash,
      createdAt: new Date().toISOString(),
    });
  }
  await writeKey(ACCOUNTS_KEY, [...accounts, ...created]);
}

export async function registerLocalAccount(input: LocalRegisterInput): Promise<LocalAuthResult> {
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: '请输入正确的 11 位手机号。' };

  const accounts = await readAccounts();
  if (accounts.some((account) => account.phone === phone)) {
    return { ok: false, error: '该手机号已注册，请直接登录。' };
  }
  if (input.password.length < 8) {
    return { ok: false, error: '密码至少 8 位。' };
  }

  const { salt, hash } = await digestPassword(input.password);
  const account: LocalAccount = {
    id: `u_local_${crypto.randomUUID()}`,
    phone,
    displayName: input.displayName?.trim() || `同学${phone.slice(-4)}`,
    schoolName: input.schoolName.trim(),
    campusName: input.campusName.trim(),
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };
  await writeKey(ACCOUNTS_KEY, [...accounts, account]);
  return { ok: true, user: toDemoUser(account) };
}

export async function loginLocalAccount(
  phoneRaw: string,
  password: string,
): Promise<LocalAuthResult> {
  const phone = normalizePhone(phoneRaw);
  if (!phone) return { ok: false, error: '请输入正确的 11 位手机号。' };

  const account = (await readAccounts()).find((item) => item.phone === phone);
  if (!account) {
    return { ok: false, error: '该手机号尚未注册，请先注册新账号。' };
  }

  const matched = account.hash.startsWith('fnv1a$')
    ? account.hash === fallbackDigest(account.salt, password)
    : (await digestPassword(password, account.salt)).hash === account.hash;
  if (!matched) {
    return { ok: false, error: '手机号或密码不正确。' };
  }
  return { ok: true, user: toDemoUser(account) };
}

export async function readLocalState(): Promise<DemoState | null> {
  try {
    return await readKey<DemoState>(STATE_KEY);
  } catch {
    return null;
  }
}

export async function saveLocalState(state: DemoState): Promise<void> {
  await writeKey(STATE_KEY, state);
}

export async function readLocalMessages(tripId: string): Promise<ChatMessage[]> {
  try {
    const all = (await readKey<StoredMessages>(MESSAGES_KEY)) ?? {};
    return all[tripId] ?? [];
  } catch {
    return [];
  }
}

export async function appendLocalMessage(tripId: string, message: ChatMessage): Promise<void> {
  const all = (await readKey<StoredMessages>(MESSAGES_KEY)) ?? {};
  const list = all[tripId] ?? [];
  await writeKey(MESSAGES_KEY, { ...all, [tripId]: [...list, message] });
}

export async function readLocalRideStatus(tripId: string): Promise<StoredRideStatus | null> {
  try {
    const all = (await readKey<StoredRides>(RIDES_KEY)) ?? {};
    return all[tripId] ?? null;
  } catch {
    return null;
  }
}

export async function writeLocalRideStatus(
  tripId: string,
  status: StoredRideStatus,
): Promise<void> {
  const all = (await readKey<StoredRides>(RIDES_KEY)) ?? {};
  await writeKey(RIDES_KEY, { ...all, [tripId]: status });
}

/** 重置演示数据:清空行程、申请、群聊与叫车进度,保留已注册账号 */
export async function clearLocalBusinessData(): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    store.delete(STATE_KEY);
    store.delete(MESSAGES_KEY);
    store.delete(RIDES_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('清空本地数据失败'));
  });
}