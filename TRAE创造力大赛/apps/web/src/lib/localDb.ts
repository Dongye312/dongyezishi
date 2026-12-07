/**
 * 本地数据库:IndexedDB 持久化
 *
 * 仅在未连接后端 API 的本地模式下使用。
 * 账号、行程、申请、群聊与叫车进度都保存在当前浏览器,
 * 不会上传到任何服务器;换设备或清除站点数据后会丢失。
 */
import { normalizePhone } from '@sameplace/contracts';
import type { RideState } from '@sameplace/contracts';
import type { AppState } from './store';
import type { ChatMessage, UserProfile } from './types';

const DB_NAME = 'sameplace-local';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

const STATE_KEY = 'state';
const ACCOUNTS_KEY = 'accounts';
const MESSAGES_KEY = 'messages';
const RIDES_KEY = 'rides';
const CLEAR_MARKER = 'sameplace.local.wipe.v2';

const PASSWORD_ITERATIONS = 120_000;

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
  user?: UserProfile;
  error?: string;
}

let databasePromise: Promise<IDBDatabase> | null = null;
let cleanupPromise: Promise<void> | null = null;

/** 清理所有以 sameplace. 开头的 localStorage 键(旧版状态与草稿) */
function clearLegacyStorage(): void {
  try {
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index);
      if (key && key.startsWith('sameplace.')) localStorage.removeItem(key);
    }
  } catch {
    // 隐私模式下忽略
  }
}

/** 一次性清除所有已注册账号与本地业务数据 */
async function performLocalDataCleanup(): Promise<void> {
  if (typeof localStorage === 'undefined') return;
  try {
    if (localStorage.getItem(CLEAR_MARKER) === 'done') return;
  } catch {
    return;
  }

  clearLegacyStorage();

  if (typeof indexedDB !== 'undefined') {
    if (databasePromise) {
      await databasePromise.then((db) => db.close()).catch(() => undefined);
      databasePromise = null;
    }
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase(DB_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
      request.onblocked = () => resolve();
    });
  }

  try {
    localStorage.setItem(CLEAR_MARKER, 'done');
  } catch {
    // 隐私模式下忽略
  }
}

function ensureLocalDataCleanup(): Promise<void> {
  if (!cleanupPromise) cleanupPromise = performLocalDataCleanup();
  return cleanupPromise;
}

async function openDatabase(): Promise<IDBDatabase> {
  await ensureLocalDataCleanup();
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

/** 非安全上下文没有 WebCrypto 时的降级摘要,仅用于本地校验 */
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

function toUserProfile(account: LocalAccount): UserProfile {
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
  return { ok: true, user: toUserProfile(account) };
}

async function passwordMatches(account: LocalAccount, password: string): Promise<boolean> {
  if (account.hash.startsWith('fnv1a$')) {
    return account.hash === fallbackDigest(account.salt, password);
  }
  return (await digestPassword(password, account.salt)).hash === account.hash;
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

  if (!(await passwordMatches(account, password))) {
    return { ok: false, error: '手机号或密码不正确。' };
  }
  return { ok: true, user: toUserProfile(account) };
}

export async function deleteLocalAccount(
  phoneRaw: string,
  password: string,
): Promise<LocalAuthResult> {
  const phone = normalizePhone(phoneRaw);
  if (!phone) return { ok: false, error: '无法识别当前账号。' };

  const accounts = await readAccounts();
  const account = accounts.find((item) => item.phone === phone);
  if (!account) return { ok: false, error: '账号不存在。' };
  if (!(await passwordMatches(account, password))) {
    return { ok: false, error: '登录密码不正确。' };
  }

  await writeKey(
    ACCOUNTS_KEY,
    accounts.filter((item) => item.phone !== phone),
  );
  await clearLocalBusinessData();
  return { ok: true };
}

export async function readLocalState(): Promise<AppState | null> {
  try {
    return await readKey<AppState>(STATE_KEY);
  } catch {
    return null;
  }
}

export async function saveLocalState(state: AppState): Promise<void> {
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

/** 删除单条行程关联的群聊与叫车进度 */
export async function removeLocalTripData(tripId: string): Promise<void> {
  const messages = (await readKey<StoredMessages>(MESSAGES_KEY)) ?? {};
  if (messages[tripId]) {
    await writeKey(
      MESSAGES_KEY,
      Object.fromEntries(Object.entries(messages).filter(([key]) => key !== tripId)),
    );
  }
  const rides = (await readKey<StoredRides>(RIDES_KEY)) ?? {};
  if (rides[tripId]) {
    await writeKey(
      RIDES_KEY,
      Object.fromEntries(Object.entries(rides).filter(([key]) => key !== tripId)),
    );
  }
}

/** 清空本地业务数据:行程、申请、群聊与叫车进度,保留已注册账号 */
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