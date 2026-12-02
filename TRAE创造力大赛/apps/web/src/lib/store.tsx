import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { CreateTripSchema, windowsCollide } from '@sameplace/contracts';
import type { MeetingCardDto, RideState } from '@sameplace/contracts';
import {
  adaptTrip,
  apiRequest,
  ApiError,
  ContractMismatchError,
  fetchServerDataset,
  isRouteMissing,
  patchJson,
  postJson,
  probeApi,
} from './api';
import type { ApiProbeResult } from './api';
import { buildGaps, STATIC_CONTRACT_GAPS } from './contract';
import type { ApiSnapshot, ContractGap } from './contract';
import { DEMO_ADMIN, DEMO_TRAVELER, DEMO_USER } from './demoData';
import { dateTime } from './format';
import type {
  ChatMessage,
  DemoNotification,
  DemoUser,
  DemoTrip,
  DestinationSuggestion,
  JoinRequest,
  NewTripInput,
  PickupPoint,
} from './types';

interface DemoState {
  user: DemoUser | null;
  trips: DemoTrip[];
  requests: JoinRequest[];
  /** 已读的消息(申请通知)标识 */
  notifications: DemoNotification[];
  pickupPoints: PickupPoint[];
  destinations: DestinationSuggestion[];
}

export type ApplyError = 'LOGIN' | 'FULL' | 'CONFLICT' | 'ALREADY' | 'NOT_FOUND' | 'ERROR';
export type DecideError = 'FULL' | 'NOT_FOUND' | 'FORBIDDEN' | 'ERROR';

export interface ApplyResult {
  ok: boolean;
  error?: ApplyError;
  conflictTrip?: DemoTrip;
}

export interface DecideResult {
  ok: boolean;
  error?: DecideError;
}

export interface AuthResult {
  ok: boolean;
  error?: string;
}

export interface TripActionResult {
  ok: boolean;
  error?: string;
}

interface DemoContextValue extends DemoState {
  api: ApiSnapshot;
  refreshApiStatus: () => Promise<void>;
  loginWithPassword: (phone: string, password: string) => Promise<AuthResult>;
  registerAccount: (
    phone: string,
    password: string,
    schoolName: string,
    campusName: string,
    displayName?: string,
  ) => Promise<AuthResult>;
  loginAs: (identity: 'organizer' | 'traveler' | 'admin') => Promise<void>;
  logout: () => Promise<void>;
  createTrip: (input: NewTripInput) => Promise<DemoTrip | null>;
  apply: (tripId: string, message: string) => Promise<ApplyResult>;
  leaveTrip: (tripId: string) => Promise<TripActionResult>;
  cancelTrip: (tripId: string) => Promise<TripActionResult>;
  startTrip: (tripId: string) => Promise<TripActionResult>;
  completeTrip: (tripId: string) => Promise<TripActionResult>;
  loadMeetingCard: (tripId: string) => Promise<MeetingCardDto | null>;
  updateRideStatus: (tripId: string, state: RideState) => Promise<TripActionResult>;
  withdraw: (requestId: string) => Promise<void>;
  decide: (requestId: string, decision: 'ACCEPTED' | 'DECLINED') => Promise<DecideResult>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  resetDemo: () => void;
  loadMessages: (tripId: string) => Promise<ChatMessage[] | null>;
  sendMessage: (tripId: string, content: string) => Promise<ChatMessage | null>;
}

const STORAGE_KEY = 'sameplace.state.v4';

/** 空状态:不再注入任何演示行程、申请或目录,页面只展示服务端真实数据 */
function freshState(): DemoState {
  return {
    user: null,
    trips: [],
    requests: [],
    notifications: [],
    pickupPoints: [],
    destinations: [],
  };
}

function loadState(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DemoState>;
      if (parsed && Array.isArray(parsed.trips) && Array.isArray(parsed.requests)) {
        return {
          user: parsed.user ?? null,
          trips: parsed.trips,
          requests: parsed.requests,
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          pickupPoints: Array.isArray(parsed.pickupPoints) ? parsed.pickupPoints : [],
          destinations: Array.isArray(parsed.destinations) ? parsed.destinations : [],
        };
      }
    }
  } catch {
    // 本地数据损坏时回退到空状态
  }
  return freshState();
}

/** 找到与给定时间窗冲突的我已加入的行程 */
export function findConflictTrip(
  trips: DemoTrip[],
  userId: string,
  date: string,
  startTime: string,
  endTime: string,
  excludeTripId?: string,
): DemoTrip | undefined {
  return trips.find((trip) => {
    if (trip.id === excludeTripId) return false;
    if (!trip.members.some((member) => member.userId === userId)) return false;
    if (!['RECRUITING', 'LOCKED', 'IN_PROGRESS'].includes(trip.status)) return false;
    if (trip.date !== date) return false;
    return windowsCollide(
      dateTime(trip.date, trip.startTime),
      dateTime(trip.date, trip.endTime),
      dateTime(date, startTime),
      dateTime(date, endTime),
    );
  });
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return '请求没有完成,请稍后重试';
}

function readConflict(details: unknown): DemoTrip | undefined {
  if (details && typeof details === 'object' && 'conflictTrip' in details) {
    try {
      return adaptTrip((details as { conflictTrip: unknown }).conflictTrip);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function mapChatMessage(raw: unknown): ChatMessage {
  const value = (raw ?? {}) as Record<string, unknown>;
  const sender = (value.sender ?? {}) as Record<string, unknown>;
  return {
    id: String(value.id ?? ''),
    senderId: typeof value.senderId === 'string' ? value.senderId : undefined,
    senderName:
      (typeof value.senderName === 'string' && value.senderName) ||
      (typeof sender.displayName === 'string' && sender.displayName) ||
      '同行者',
    content: String(value.content ?? ''),
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : undefined,
  };
}

const DemoContext = createContext<DemoContextValue | null>(null);

const INITIAL_API: ApiSnapshot = {
  phase: 'checking',
  probes: [],
  gaps: STATIC_CONTRACT_GAPS,
  datasetReady: false,
};

export function DemoProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(loadState);
  const [api, setApi] = useState<ApiSnapshot>(INITIAL_API);
  const [auth, setAuth] = useState<{ transport: 'api' | 'demo' }>({
    transport: 'demo',
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // 隐私模式下写入失败不影响使用
    }
  }, [state]);

  const addGap = useCallback((gap: ContractGap) => {
    setApi((current) =>
      current.gaps.some((item) => item.id === gap.id)
        ? current
        : { ...current, gaps: [gap, ...current.gaps] },
    );
  }, []);

  const syncFromServer = useCallback(async () => {
    const dataset = await fetchServerDataset();
    setState((current) => ({
      ...current,
      user: dataset.user ?? current.user,
      trips: dataset.trips,
      requests: dataset.requests,
      notifications: dataset.notifications,
      pickupPoints: dataset.pickupPoints.length > 0 ? dataset.pickupPoints : current.pickupPoints,
      destinations: dataset.destinations.length > 0 ? dataset.destinations : current.destinations,
    }));
  }, []);

  // 登录后每 5 秒同步一次通知与行程状态,保证站内消息近实时
  useEffect(() => {
    if (!state.user || !api.datasetReady) return;
    const timer = window.setInterval(() => {
      void syncFromServer();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [state.user?.id, api.datasetReady, syncFromServer]);

  const refreshApiStatus = useCallback(async () => {
    const result = await probeApi().catch(
      (): ApiProbeResult => ({
        phase: 'offline',
        probes: [],
        datasetReady: false,
        checkedAt: new Date().toISOString(),
      }),
    );

    const authAvailable = result.probes.some(
      (probe) => probe.id === 'me' && (probe.state === 'ok' || probe.state === 'auth'),
    );
    setAuth({ transport: authAvailable ? 'api' : 'demo' });
    setApi({
      phase: result.phase,
      meta: result.meta,
      probes: result.probes,
      gaps: buildGaps(result.probes, result.phase),
      datasetReady: result.datasetReady,
      checkedAt: result.checkedAt,
    });

    if (!result.datasetReady) return;
    try {
      await syncFromServer();
    } catch (error) {
      const gap: ContractGap =
        error instanceof ContractMismatchError
          ? {
              id: 'runtime-shape',
              title: `${error.resource}响应结构不符合 UI`,
              detail: `缺少字段:${error.missing.join('、')}`,
              severity: 'blocking',
              evidence: '运行时校验',
            }
          : {
              id: 'runtime-load',
              title: '服务端数据加载失败',
              detail: errorMessage(error),
              severity: 'blocking',
            };
      setApi((current) => ({ ...current, datasetReady: false, gaps: [gap, ...current.gaps] }));
    }
  }, [syncFromServer]);

  useEffect(() => {
    void refreshApiStatus();
  }, [refreshApiStatus]);

  // 服务端不可达时持续重连,避免页面一直停留在「未连接」状态
  useEffect(() => {
    if (api.phase !== 'offline') return;
    const timer = window.setInterval(() => {
      void refreshApiStatus();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [api.phase, refreshApiStatus]);

  const syncUser = useCallback(async () => {
    const data = await apiRequest<Record<string, unknown>>('/me');
    setState((current) => ({
      ...current,
      user: {
        id: String(data.id ?? ''),
        name: String(data.displayName ?? data.name ?? '校园用户'),
        phone: '',
        schoolName: typeof data.schoolName === 'string' ? data.schoolName : undefined,
        campusName: typeof data.campusName === 'string' ? data.campusName : undefined,
        isAdmin: data.role === 'ADMIN' || data.role === 'OPERATOR',
      },
    }));
  }, []);

  const loginWithPassword = useCallback(
    async (phone: string, password: string): Promise<AuthResult> => {
      if (auth.transport === 'demo') {
        setState((current) => ({ ...current, user: { ...DEMO_USER, phone } }));
        return { ok: true };
      }
      try {
        await postJson('/auth/login', { phone, password });
        await syncFromServer().catch(() => undefined);
        await syncUser();
        return { ok: true };
      } catch (error) {
        if (isRouteMissing(error)) {
          addGap({
            id: 'auth-login-missing',
            title: 'POST /auth/login 未实现',
            detail: '账号密码登录接口缺失,无法建立真实会话。',
            severity: 'blocking',
            evidence: 'HTTP 404',
          });
        }
        return { ok: false, error: errorMessage(error) };
      }
    },
    [auth.transport, addGap, syncFromServer, syncUser],
  );

  const registerAccount = useCallback(
    async (
      phone: string,
      password: string,
      schoolName: string,
      campusName: string,
      displayName?: string,
    ): Promise<AuthResult> => {
      if (auth.transport === 'demo') {
        return { ok: false, error: '当前未连接服务端，无法注册账号。' };
      }
      try {
        await postJson('/auth/register', {
          phone,
          password,
          schoolName,
          campusName,
          ...(displayName ? { displayName } : {}),
        });
        await syncFromServer().catch(() => undefined);
        await syncUser();
        return { ok: true };
      } catch (error) {
        if (isRouteMissing(error)) {
          addGap({
            id: 'auth-register-missing',
            title: 'POST /auth/register 未实现',
            detail: '注册接口缺失,无法创建账号。',
            severity: 'blocking',
            evidence: 'HTTP 404',
          });
        }
        return { ok: false, error: errorMessage(error) };
      }
    },
    [auth.transport, addGap, syncFromServer, syncUser],
  );

  const loginAs = useCallback(
    async (identity: 'organizer' | 'traveler' | 'admin'): Promise<void> => {
      if (auth.transport === 'api') {
        try {
          await postJson('/demo/session', { identity });
          await syncFromServer().catch(() => undefined);
          await syncUser();
          return;
        } catch (error) {
          addGap({
            id: 'demo-session-failed',
            title: 'POST /demo/session 不可用',
            detail: `${errorMessage(error)}${api.phase === 'online' ? '' : ';已使用本地演示身份。'}`,
            severity: 'degraded',
          });
          if (api.phase === 'online') return;
        }
      }
      setState((current) => ({
        ...current,
        user:
          identity === 'traveler'
            ? { ...DEMO_TRAVELER }
            : identity === 'admin'
              ? { ...DEMO_ADMIN }
              : { ...DEMO_USER },
      }));
    },
    [auth.transport, addGap, api.phase, syncFromServer, syncUser],
  );

  const logout = useCallback(async (): Promise<void> => {
    if (auth.transport === 'api') {
      await postJson('/auth/logout', {}).catch(() => undefined);
    }
    setState((current) => ({ ...current, user: null }));
  }, [auth.transport]);

  const createTrip = useCallback(
    async (input: NewTripInput): Promise<DemoTrip | null> => {
      if (api.datasetReady && state.user) {
        const toIso = (time: string) => new Date(`${input.date}T${time}:00+08:00`).toISOString();
        const payload = CreateTripSchema.parse({
          pickupPointId: input.pickupPointId,
          destinationName: input.destinationName,
          destinationDetail: input.destinationDetail,
          travelDate: input.date,
          windowStart: toIso(input.startTime),
          windowEnd: toIso(input.endTime),
          latestArrival: input.latestArrival ? toIso(input.latestArrival) : undefined,
          capacity: input.capacity,
          luggage: input.luggage,
          fareEstimateCents: input.fareCents,
          note: input.note,
        });
        try {
          const data = await postJson<{ trip?: unknown }>('/trips', payload);
          const trip = adaptTrip(data?.trip ?? data);
          setState((current) => ({
            ...current,
            trips: [trip, ...current.trips.filter((item) => item.id !== trip.id)],
          }));
          return trip;
        } catch (error) {
          addGap({
            id: 'trip-create-failed',
            title: '创建行程接口调用失败',
            detail: errorMessage(error),
            severity: 'blocking',
          });
          throw error;
        }
      }

      if (!state.user) return null;
      const pickup = state.pickupPoints.find((point) => point.id === input.pickupPointId);
      const trip: DemoTrip = {
        id: `t_${crypto.randomUUID()}`,
        ownerId: state.user.id,
        ownerName: state.user.name,
        pickupPointId: input.pickupPointId,
        pickupPointName: pickup?.name ?? '校园集合点',
        destinationName: input.destinationName,
        destinationDetail: input.destinationDetail,
        date: input.date,
        startTime: input.startTime,
        endTime: input.endTime,
        latestArrival: input.latestArrival,
        capacity: input.capacity,
        luggage: input.luggage,
        fareCents: input.fareCents,
        note: input.note,
        status: 'RECRUITING',
        members: [
          {
            userId: state.user.id,
            name: state.user.name,
            role: 'OWNER',
            joinedAt: new Date().toISOString(),
          },
        ],
        createdAt: new Date().toISOString(),
      };
      setState((current) => ({ ...current, trips: [trip, ...current.trips] }));
      return trip;
    },
    [api.datasetReady, state.user, state.pickupPoints, addGap],
  );

  const apply = useCallback(
    async (tripId: string, message: string): Promise<ApplyResult> => {
      if (!state.user) return { ok: false, error: 'LOGIN' };

      if (api.datasetReady) {
        try {
          await postJson(`/trips/${tripId}/requests`, { message: message.trim() || undefined });
          await syncFromServer();
          return { ok: true };
        } catch (error) {
          if (error instanceof ApiError) {
            if (error.code === 'TRIP_FULL') return { ok: false, error: 'FULL' };
            if (error.code === 'SCHEDULE_CONFLICT') {
              return { ok: false, error: 'CONFLICT', conflictTrip: readConflict(error.details) };
            }
            if (error.status === 409) return { ok: false, error: 'ALREADY' };
          }
          addGap({
            id: 'trip-apply-failed',
            title: '提交申请接口调用失败',
            detail: errorMessage(error),
            severity: 'blocking',
          });
          return { ok: false, error: 'ERROR' };
        }
      }

      const userId = state.user.id;
      const trip = state.trips.find((item) => item.id === tripId);
      if (!trip) return { ok: false, error: 'NOT_FOUND' };
      if (trip.ownerId === userId) return { ok: false, error: 'ALREADY' };
      if (trip.members.some((member) => member.userId === userId)) {
        return { ok: false, error: 'ALREADY' };
      }
      if (
        state.requests.some(
          (request) =>
            request.tripId === tripId &&
            request.applicantId === userId &&
            (request.status === 'PENDING' || request.status === 'ACCEPTED'),
        )
      ) {
        return { ok: false, error: 'ALREADY' };
      }
      if (trip.members.length >= trip.capacity) return { ok: false, error: 'FULL' };

      const conflict = findConflictTrip(
        state.trips,
        userId,
        trip.date,
        trip.startTime,
        trip.endTime,
        tripId,
      );
      if (conflict) return { ok: false, error: 'CONFLICT', conflictTrip: conflict };

      const request: JoinRequest = {
        id: `r_${crypto.randomUUID()}`,
        tripId,
        applicantId: userId,
        applicantName: state.user.name,
        message: message.trim() || undefined,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
      };
      setState((current) => ({ ...current, requests: [request, ...current.requests] }));
      return { ok: true };
    },
    [api.datasetReady, state.user, state.trips, state.requests, addGap, syncFromServer],
  );

  // 行程生命周期动作:成员退出、发起人取消/出发/完成
  const lifecycleAction = useCallback(
    async (
      tripId: string,
      action: 'leave' | 'cancel' | 'start' | 'complete',
    ): Promise<TripActionResult> => {
      if (!api.datasetReady) {
        return { ok: false, error: '当前未连接服务端，无法操作行程。' };
      }
      try {
        await postJson(`/trips/${tripId}/${action}`, {});
        await syncFromServer();
        return { ok: true };
      } catch (error) {
        return { ok: false, error: errorMessage(error) };
      }
    },
    [api.datasetReady, syncFromServer],
  );

  const leaveTrip = useCallback(
    (tripId: string) => lifecycleAction(tripId, 'leave'),
    [lifecycleAction],
  );
  const cancelTrip = useCallback(
    (tripId: string) => lifecycleAction(tripId, 'cancel'),
    [lifecycleAction],
  );
  const startTrip = useCallback(
    (tripId: string) => lifecycleAction(tripId, 'start'),
    [lifecycleAction],
  );
  const completeTrip = useCallback(
    (tripId: string) => lifecycleAction(tripId, 'complete'),
    [lifecycleAction],
  );

  const loadMeetingCard = useCallback(
    async (tripId: string): Promise<MeetingCardDto | null> => {
      if (!api.datasetReady) return null;
      try {
        return await apiRequest<MeetingCardDto>(`/trips/${tripId}/meeting-card`);
      } catch {
        return null;
      }
    },
    [api.datasetReady],
  );

  const updateRideStatus = useCallback(
    async (tripId: string, state: RideState): Promise<TripActionResult> => {
      if (!api.datasetReady) {
        return { ok: false, error: '当前未连接服务端，无法更新叫车进度。' };
      }
      try {
        await patchJson(`/trips/${tripId}/ride-status`, { state });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: errorMessage(error) };
      }
    },
    [api.datasetReady],
  );

  const withdraw = useCallback(
    async (requestId: string): Promise<void> => {
      if (api.datasetReady) {
        try {
          await postJson(`/join-requests/${requestId}/withdraw`, {});
          await syncFromServer();
          return;
        } catch (error) {
          addGap({
            id: 'request-withdraw-failed',
            title: '撤回申请接口调用失败',
            detail: errorMessage(error),
            severity: 'degraded',
          });
          return;
        }
      }
      setState((current) => ({
        ...current,
        requests: current.requests.map((request) =>
          request.id === requestId
            ? { ...request, status: 'WITHDRAWN', decidedAt: new Date().toISOString() }
            : request,
        ),
      }));
    },
    [api.datasetReady, addGap, syncFromServer],
  );

  const decide = useCallback(
    async (requestId: string, decision: 'ACCEPTED' | 'DECLINED'): Promise<DecideResult> => {
      if (api.datasetReady) {
        const action = decision === 'ACCEPTED' ? 'accept' : 'decline';
        try {
          await postJson(
            `/join-requests/${requestId}/${action}`,
            {},
            { 'Idempotency-Key': crypto.randomUUID() },
          );
          await syncFromServer();
          return { ok: true };
        } catch (error) {
          if (error instanceof ApiError) {
            if (error.code === 'TRIP_FULL') return { ok: false, error: 'FULL' };
            if (error.code === 'FORBIDDEN') return { ok: false, error: 'FORBIDDEN' };
          }
          addGap({
            id: 'request-decide-failed',
            title: '审批申请接口调用失败',
            detail: errorMessage(error),
            severity: 'blocking',
          });
          return { ok: false, error: 'ERROR' };
        }
      }

      const request = state.requests.find((item) => item.id === requestId);
      if (!request) return { ok: false, error: 'NOT_FOUND' };
      const trip = state.trips.find((item) => item.id === request.tripId);
      if (!trip) return { ok: false, error: 'NOT_FOUND' };
      if (!state.user || trip.ownerId !== state.user.id) return { ok: false, error: 'FORBIDDEN' };

      if (decision === 'DECLINED') {
        setState((current) => ({
          ...current,
          requests: current.requests.map((item) =>
            item.id === requestId
              ? { ...item, status: 'DECLINED', decidedAt: new Date().toISOString() }
              : item,
          ),
        }));
        return { ok: true };
      }

      if (trip.members.length >= trip.capacity) return { ok: false, error: 'FULL' };

      setState((current) => {
        const requestList = current.requests.map((item) =>
          item.id === requestId
            ? { ...item, status: 'ACCEPTED' as const, decidedAt: new Date().toISOString() }
            : item,
        );
        const tripList = current.trips.map((item) => {
          if (item.id !== request.tripId) return item;
          const already = item.members.some((member) => member.userId === request.applicantId);
          const members = already
            ? item.members
            : [
                ...item.members,
                {
                  userId: request.applicantId,
                  name: request.applicantName,
                  role: 'MEMBER' as const,
                  joinedAt: new Date().toISOString(),
                },
              ];
          return {
            ...item,
            members,
            status: members.length >= item.capacity ? ('LOCKED' as const) : item.status,
          };
        });
        return { ...current, requests: requestList, trips: tripList };
      });
      return { ok: true };
    },
    [api.datasetReady, state.requests, state.trips, state.user, addGap, syncFromServer],
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      const now = new Date().toISOString();
      setState((current) => ({
        ...current,
        notifications: current.notifications.map((item) =>
          item.id === id && !item.readAt ? { ...item, readAt: now } : item,
        ),
      }));
      if (!api.datasetReady) return;
      try {
        await postJson(`/notifications/${id}/read`, {});
      } catch {
        addGap({
          id: 'notification-read',
          title: '通知已读状态未同步',
          detail: '本地已标记为已读,但服务端更新失败,刷新后可能重新显示为未读。',
          severity: 'degraded',
        });
      }
    },
    [api.datasetReady, addGap],
  );

  const markAllNotificationsRead = useCallback(async () => {
    const now = new Date().toISOString();
    setState((current) => ({
      ...current,
      notifications: current.notifications.map((item) =>
        item.readAt ? item : { ...item, readAt: now },
      ),
    }));
    if (!api.datasetReady) return;
    try {
      await postJson('/me/notifications/read-all', {});
    } catch {
      addGap({
        id: 'notification-read-all',
        title: '通知已读状态未同步',
        detail: '本地已全部标记为已读,但服务端更新失败。',
        severity: 'degraded',
      });
    }
  }, [api.datasetReady, addGap]);

  const resetDemo = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setState(freshState());
  }, []);

  const loadMessages = useCallback(
    async (tripId: string): Promise<ChatMessage[] | null> => {
      if (!api.datasetReady) return null;
      try {
        const data = await apiRequest<{ messages?: unknown[] }>(`/trips/${tripId}/messages`);
        const list = Array.isArray(data) ? data : Array.isArray(data?.messages) ? data.messages : [];
        return list.map(mapChatMessage).filter((message) => message.id && message.content);
      } catch (error) {
        addGap({
          id: 'messages-load-failed',
          title: 'GET /trips/{id}/messages 调用失败',
          detail: errorMessage(error),
          severity: 'degraded',
        });
        return [];
      }
    },
    [api.datasetReady, addGap],
  );

  const sendMessage = useCallback(
    async (tripId: string, content: string): Promise<ChatMessage | null> => {
      if (!api.datasetReady) return null;
      try {
        const data = await postJson<{ message?: unknown }>(`/trips/${tripId}/messages`, { content });
        const message = mapChatMessage(data?.message ?? data);
        return message.id ? message : null;
      } catch (error) {
        addGap({
          id: 'messages-send-failed',
          title: 'POST /trips/{id}/messages 调用失败',
          detail: errorMessage(error),
          severity: 'degraded',
        });
        return null;
      }
    },
    [api.datasetReady, addGap],
  );

  return (
    <DemoContext.Provider
      value={{
        ...state,
        api,
        refreshApiStatus,
        loginWithPassword,
        registerAccount,
        loginAs,
        logout,
        createTrip,
        apply,
        withdraw,
        decide,
        leaveTrip,
        cancelTrip,
        startTrip,
        completeTrip,
        loadMeetingCard,
        updateRideStatus,
        markNotificationRead,
        markAllNotificationsRead,
        resetDemo,
        loadMessages,
        sendMessage,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo 必须在 DemoProvider 内使用');
  return ctx;
}