import type {
  DemoNotification,
  DemoUser,
  DemoTrip,
  DestinationSuggestion,
  JoinRequest,
  LuggageLevel,
  PickupPoint,
  TripStatus,
} from './types';

const API_PREFIX = '/api/v1';
const TIMEOUT_MS = 8000;

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** 契约响应结构无法满足 UI 所需字段时抛出,用于暴露契约差异 */
export class ContractMismatchError extends Error {
  constructor(
    public readonly resource: string,
    public readonly missing: string[],
  ) {
    super(`${resource} 响应缺少字段:${missing.join('、')}`);
    this.name = 'ContractMismatchError';
  }
}

export type ProbeState = 'ok' | 'auth' | 'missing' | 'error';

export interface EndpointProbe {
  id: string;
  method: 'GET' | 'POST' | 'PATCH';
  path: string;
  label: string;
  business: boolean;
  state: ProbeState;
  httpStatus?: number;
  note?: string;
}

export interface ApiMeta {
  name: string;
  version: string;
  demoMode: boolean;
}

export interface ApiProbeResult {
  phase: 'online' | 'offline';
  meta?: ApiMeta;
  probes: EndpointProbe[];
  datasetReady: boolean;
  checkedAt: string;
}

export function unwrap<T>(body: unknown): T {
  if (body && typeof body === 'object' && 'data' in body) {
    return (body as { data: T }).data;
  }
  return body as T;
}

async function rawRequest(path: string, init: RequestInit = {}): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(path, {
      credentials: 'include',
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
      signal: controller.signal,
    });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (!response.ok) {
      const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
      const nested = record.error;
      const nestedRecord = nested && typeof nested === 'object' ? (nested as Record<string, unknown>) : {};
      const message =
        (typeof nestedRecord.message === 'string' && nestedRecord.message) ||
        (typeof record.message === 'string' && record.message) ||
        `请求失败(${response.status})`;
      const code =
        (typeof nestedRecord.code === 'string' && nestedRecord.code) ||
        `HTTP_${response.status}`;
      throw new ApiError(message, response.status, code, nestedRecord.details);
    }
    return body;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError('请求超时', 0, 'TIMEOUT');
    }
    throw new ApiError('网络不可达', 0, 'NETWORK');
  } finally {
    window.clearTimeout(timer);
  }
}

export function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  return rawRequest(`${API_PREFIX}${path}`, init).then((body) => unwrap<T>(body));
}

export function isRouteMissing(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 404 &&
    (error.code === 'HTTP_404' || /not found/i.test(error.message))
  );
}

async function probeGet(
  path: string,
  label: string,
  id: string,
  options: { business?: boolean; absolute?: boolean } = {},
): Promise<EndpointProbe> {
  const url = options.absolute ? path : `${API_PREFIX}${path}`;
  const base = {
    id,
    method: 'GET' as const,
    path: url,
    label,
    business: options.business ?? true,
  };
  try {
    await rawRequest(url);
    return { ...base, state: 'ok', httpStatus: 200 };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401 || error.status === 403) {
        return { ...base, state: 'auth', httpStatus: error.status, note: '需登录后访问' };
      }
      if (isRouteMissing(error)) {
        return { ...base, state: 'missing', httpStatus: 404, note: '路由未实现' };
      }
      return { ...base, state: 'error', httpStatus: error.status, note: error.message };
    }
    return { ...base, state: 'error', note: '网络不可达' };
  }
}

/** 探测现有 API:仅调用只读端点,不产生副作用 */
export async function probeApi(): Promise<ApiProbeResult> {
  const checkedAt = new Date().toISOString();
  if (typeof window === 'undefined' || window.location.protocol === 'file:') {
    return {
      phase: 'offline',
      probes: [
        {
          id: 'transport',
          method: 'GET',
          path: API_PREFIX,
          label: 'API 连接',
          business: false,
          state: 'error',
          note: 'file:// 离线打开',
        },
      ],
      datasetReady: false,
      checkedAt,
    };
  }

  const [metaProbe, healthProbe, trips, destinations, me, myTrips, myRequests, notifications] =
    await Promise.all([
      probeGet('/', 'API 元信息', 'meta', { business: false }),
      probeGet('/healthz', '进程健康检查', 'health', { business: false, absolute: true }),
      probeGet('/trips', '大厅行程列表', 'trips'),
      probeGet('/destinations', '目的地建议', 'destinations'),
      probeGet('/me', '当前账号', 'me'),
      probeGet('/me/trips', '我创建的行程', 'my-trips'),
      probeGet('/me/requests', '我提交的申请', 'my-requests'),
      probeGet('/me/notifications', '通知列表', 'notifications'),
    ]);

  const probes = [metaProbe, healthProbe, trips, destinations, me, myTrips, myRequests, notifications];
  const phase = metaProbe.state === 'ok' ? 'online' : 'offline';
  const metaBody = metaProbe.state === 'ok' ? await apiRequest<ApiMeta>('/').catch(() => undefined) : undefined;
  const personalReady =
    (myTrips.state === 'ok' || myTrips.state === 'auth') &&
    (myRequests.state === 'ok' || myRequests.state === 'auth');
  const datasetReady =
    phase === 'online' &&
    trips.state === 'ok' &&
    destinations.state === 'ok' &&
    (me.state === 'ok' || me.state === 'auth') &&
    personalReady;

  return {
    phase,
    meta: metaBody && typeof metaBody === 'object' ? metaBody : undefined,
    probes,
    datasetReady,
    checkedAt,
  };
}

// ===== 契约响应适配 =====

export interface ServerDataset {
  user: DemoUser | null;
  trips: DemoTrip[];
  requests: JoinRequest[];
  notifications: DemoNotification[];
  pickupPoints: PickupPoint[];
  destinations: DestinationSuggestion[];
}

function listOf(value: unknown, keys: string[]): unknown[] {
  const data = unwrap<unknown>(value);
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    for (const key of keys) {
      const candidate = (data as Record<string, unknown>)[key];
      if (Array.isArray(candidate)) return candidate;
    }
  }
  return [];
}

function shanghaiParts(iso: string): { date: string; time: string } | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const pick = (parts: Intl.DateTimeFormatPart[], type: string) =>
    parts.find((part) => part.type === type)?.value ?? '';
  const y = pick(dateParts, 'year');
  const m = pick(dateParts, 'month');
  const d = pick(dateParts, 'day');
  const hh = pick(timeParts, 'hour');
  const mm = pick(timeParts, 'minute');
  if (!y || !m || !d || !hh || !mm) return null;
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}` };
}

const TRIP_STATUSES: TripStatus[] = [
  'RECRUITING',
  'LOCKED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELED',
  'EXPIRED',
];

function mapTrip(raw: unknown): DemoTrip {
  const value = (raw ?? {}) as Record<string, unknown>;
  const owner = (value.owner ?? {}) as Record<string, unknown>;
  const pickup = (value.pickupPoint ?? {}) as Record<string, unknown>;
  const missing: string[] = [];
  const id = typeof value.id === 'string' ? value.id : '';
  const destinationName = typeof value.destinationName === 'string' ? value.destinationName : '';
  const windowStart = typeof value.windowStart === 'string' ? value.windowStart : '';
  const windowEnd = typeof value.windowEnd === 'string' ? value.windowEnd : '';
  const ownerId = typeof value.ownerId === 'string' ? value.ownerId : '';
  const ownerName =
    (typeof value.ownerName === 'string' && value.ownerName) ||
    (typeof owner.displayName === 'string' && owner.displayName) ||
    (typeof owner.name === 'string' && owner.name) ||
    '';
  const pickupPointName =
    (typeof value.pickupPointName === 'string' && value.pickupPointName) ||
    (typeof pickup.name === 'string' && pickup.name) ||
    '';
  // 自定义集合点没有目录 ID,用名称生成稳定的本地筛选键
  const pickupPointId =
    typeof value.pickupPointId === 'string' && value.pickupPointId
      ? value.pickupPointId
      : pickupPointName
        ? `custom:${pickupPointName}`
        : '';
  const members = Array.isArray(value.members)
    ? value.members
    : Array.isArray(value.tripMembers)
      ? value.tripMembers
      : null;

  if (!id) missing.push('id');
  if (!destinationName) missing.push('destinationName');
  if (!windowStart) missing.push('windowStart');
  if (!windowEnd) missing.push('windowEnd');
  if (!ownerId) missing.push('ownerId');
  if (!ownerName) missing.push('ownerName');
  if (!pickupPointName) missing.push('pickupPointName');
  if (typeof value.capacity !== 'number') missing.push('capacity');
  if (!members) missing.push('members');
  if (typeof value.status !== 'string' || !TRIP_STATUSES.includes(value.status as TripStatus)) {
    missing.push('status');
  }
  if (missing.length > 0) throw new ContractMismatchError('行程', missing);

  const start = shanghaiParts(windowStart);
  const end = shanghaiParts(windowEnd);
  if (!start || !end) throw new ContractMismatchError('行程', ['windowStart/windowEnd 时间格式']);
  const latestRaw = typeof value.latestArrival === 'string' ? shanghaiParts(value.latestArrival) : null;

  return {
    id,
    ownerId,
    ownerName,
    pickupPointId,
    pickupPointName,
    destinationName,
    destinationDetail: typeof value.destinationDetail === 'string' ? value.destinationDetail : undefined,
    date: start.date,
    startTime: start.time,
    endTime: end.time,
    latestArrival: latestRaw?.time,
    capacity: value.capacity as number,
    luggage: (typeof value.luggage === 'string' ? value.luggage : 'NORMAL') as LuggageLevel,
    fareCents: typeof value.fareEstimateCents === 'number' ? value.fareEstimateCents : undefined,
    note: typeof value.note === 'string' ? value.note : undefined,
    status: value.status as TripStatus,
    members: (members as unknown[]).map((item) => {
      const member = (item ?? {}) as Record<string, unknown>;
      const user = (member.user ?? {}) as Record<string, unknown>;
      return {
        userId: typeof member.userId === 'string' ? member.userId : String(user.id ?? ''),
        name:
          (typeof member.name === 'string' && member.name) ||
          (typeof user.displayName === 'string' && user.displayName) ||
          (typeof user.name === 'string' && user.name) ||
          '同行者',
        role: member.role === 'OWNER' ? ('OWNER' as const) : ('MEMBER' as const),
        joinedAt: typeof member.joinedAt === 'string' ? member.joinedAt : new Date().toISOString(),
      };
    }),
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString(),
  };
}

function mapRequest(raw: unknown): JoinRequest {
  const value = (raw ?? {}) as Record<string, unknown>;
  const applicant = (value.applicant ?? {}) as Record<string, unknown>;
  const missing: string[] = [];
  const id = typeof value.id === 'string' ? value.id : '';
  const tripId = typeof value.tripId === 'string' ? value.tripId : '';
  const applicantId = typeof value.applicantId === 'string' ? value.applicantId : '';
  const applicantName =
    (typeof value.applicantName === 'string' && value.applicantName) ||
    (typeof applicant.displayName === 'string' && applicant.displayName) ||
    (typeof applicant.name === 'string' && applicant.name) ||
    '';
  if (!id) missing.push('id');
  if (!tripId) missing.push('tripId');
  if (!applicantId) missing.push('applicantId');
  if (!applicantName) missing.push('applicantName');
  if (typeof value.status !== 'string') missing.push('status');
  if (missing.length > 0) throw new ContractMismatchError('申请', missing);

  return {
    id,
    tripId,
    applicantId,
    applicantName,
    message: typeof value.message === 'string' ? value.message : undefined,
    status: value.status as JoinRequest['status'],
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString(),
    decidedAt: typeof value.decidedAt === 'string' ? value.decidedAt : undefined,
  };
}

function mapNotification(raw: unknown): DemoNotification {
  const value = (raw ?? {}) as Record<string, unknown>;
  const id = String(value.id ?? '');
  if (!id) throw new ContractMismatchError('通知', ['id']);
  return {
    id,
    type: String(value.type ?? 'UNKNOWN'),
    tripId: typeof value.tripId === 'string' ? value.tripId : undefined,
    title: String(value.title ?? '同行动态'),
    body: String(value.body ?? ''),
    readAt: typeof value.readAt === 'string' ? value.readAt : undefined,
    createdAt:
      typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString(),
  };
}

export async function fetchServerDataset(): Promise<ServerDataset> {
  const meBody = await rawRequest(`${API_PREFIX}/me`).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  });

  const [tripsBody, destinationsBody, myTripsBody, myRequestsBody, notificationsBody] =
    await Promise.all([
      rawRequest(`${API_PREFIX}/trips`),
      rawRequest(`${API_PREFIX}/destinations`),
      meBody ? rawRequest(`${API_PREFIX}/me/trips`) : Promise.resolve(null),
      meBody ? rawRequest(`${API_PREFIX}/me/requests`) : Promise.resolve(null),
      meBody ? rawRequest(`${API_PREFIX}/me/notifications`) : Promise.resolve(null),
    ]);

  const userValue = meBody ? unwrap<Record<string, unknown>>(meBody) : null;
  const user: DemoUser | null = userValue
    ? {
        id: String(userValue.id ?? ''),
        name: String(userValue.displayName ?? userValue.name ?? '校园用户'),
        phone: '',
        
      }
    : null;

  const tripMap = new Map<string, DemoTrip>();
  for (const raw of [...listOf(tripsBody, ['trips', 'items']), ...listOf(myTripsBody, ['trips', 'items'])]) {
    const trip = mapTrip(raw);
    tripMap.set(trip.id, trip);
  }
  const trips = Array.from(tripMap.values());

  const requests: JoinRequest[] = listOf(myRequestsBody, ['requests', 'items']).map(mapRequest);
  const notifications: DemoNotification[] = listOf(notificationsBody, [
    'notifications',
    'items',
  ]).map(mapNotification);

  const destinations = listOf(destinationsBody, ['destinations', 'items']).map((raw) => {
    const value = (raw ?? {}) as Record<string, unknown>;
    return {
      name: String(value.canonicalName ?? value.name ?? ''),
      area: String(value.cityCode ?? value.area ?? '校园周边'),
      included: value.type ? value.type !== 'CUSTOM' : value.included !== false,
      aliases: Array.isArray(value.aliases)
        ? value.aliases.map((alias) =>
            typeof alias === 'string'
              ? alias
              : String((alias as Record<string, unknown>).normalizedAlias ?? ''),
          )
        : [],
    } satisfies DestinationSuggestion;
  }).filter((item) => item.name);

  const pickupMap = new Map<string, PickupPoint>();
  for (const trip of trips) {
    if (trip.pickupPointId && !pickupMap.has(trip.pickupPointId)) {
      pickupMap.set(trip.pickupPointId, {
        id: trip.pickupPointId,
        name: trip.pickupPointName,
        description: '来自行程响应;契约未提供集合点目录接口',
      });
    }
  }
  const pickupPoints = Array.from(pickupMap.values());
  if (pickupPoints.length === 0) {
    throw new ContractMismatchError('集合点', ['pickupPoints(缺少 /pickup-points 契约端点)']);
  }

  return { user, trips, requests, notifications, pickupPoints, destinations };
}

// ===== 写接口 =====

export async function postJson<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  return rawRequest(`${API_PREFIX}${path}`, {
    method: 'POST',
    body: JSON.stringify(body ?? {}),
    headers,
  }).then((payload) => unwrap<T>(payload));
}

export async function patchJson<T>(path: string, body: unknown): Promise<T> {
  return rawRequest(`${API_PREFIX}${path}`, {
    method: 'PATCH',
    body: JSON.stringify(body ?? {}),
  }).then((payload) => unwrap<T>(payload));
}

export async function deleteJson<T>(path: string, body: unknown): Promise<T> {
  return rawRequest(`${API_PREFIX}${path}`, {
    method: 'DELETE',
    body: JSON.stringify(body ?? {}),
  }).then((payload) => unwrap<T>(payload));
}

/** 下载导出文件;202 表示任务仍在生成,按错误处理 */
export async function downloadExport(id: string): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(`${API_PREFIX}/me/export/${id}`, { credentials: 'include' });
  if (!response.ok || response.status === 202) {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const nested = record.error;
    const nestedRecord = nested && typeof nested === 'object' ? (nested as Record<string, unknown>) : {};
    const message =
      (typeof nestedRecord.message === 'string' && nestedRecord.message) ||
      (response.status === 202 ? '导出文件还在生成中,请稍后重试' : `下载失败(${response.status})`);
    const code =
      (typeof nestedRecord.code === 'string' && nestedRecord.code) || `HTTP_${response.status}`;
    throw new ApiError(message, response.status, code);
  }

  const disposition = response.headers.get('content-disposition') ?? '';
  const match = /filename="?([^";]+)"?/.exec(disposition);
  return {
    blob: await response.blob(),
    filename: match?.[1] ?? `sameplace-export-${id}.json`,
  };
}

/** 供 store 复用同一套契约响应适配 */
export { mapTrip as adaptTrip };