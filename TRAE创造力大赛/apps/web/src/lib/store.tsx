import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { CreateTripSchema, windowsCollide } from '@sameplace/contracts';
import type { MeetingCardDto, RideState } from '@sameplace/contracts';
import {
  adaptTrip,
  apiRequest,
  ApiError,
  ContractMismatchError,
  deleteJson,
  downloadExport,
  fetchServerDataset,
  isRouteMissing,
  patchJson,
  postJson,
  probeApi,
} from './api';
import type { ApiProbeResult } from './api';
import { buildGaps, STATIC_CONTRACT_GAPS } from './contract';
import type { ApiSnapshot, ContractGap } from './contract';
import { dateTime } from './format';
import {
  appendLocalMessage,
  clearLocalBusinessData,
  deleteLocalAccount,
  loginLocalAccount,
  readLocalMessages,
  readLocalRideStatus,
  readLocalState,
  registerLocalAccount,
  removeLocalTripData,
  saveLocalState,
  writeLocalRideStatus,
} from './localDb';
import type {
  ChatMessage,
  AppNotification,
  UserProfile,
  TripRecord,
  DestinationSuggestion,
  JoinRequest,
  NewTripInput,
  PickupPoint,
} from './types';

export interface AppState {
  user: UserProfile | null;
  trips: TripRecord[];
  requests: JoinRequest[];
  /** 已读的消息(申请通知)标识 */
  notifications: AppNotification[];
  pickupPoints: PickupPoint[];
  destinations: DestinationSuggestion[];
}

export type ApplyError = 'LOGIN' | 'FULL' | 'CONFLICT' | 'ALREADY' | 'NOT_FOUND' | 'ERROR';
export type DecideError = 'FULL' | 'NOT_FOUND' | 'FORBIDDEN' | 'ERROR';

export interface ApplyResult {
  ok: boolean;
  error?: ApplyError;
  conflictTrip?: TripRecord;
}

export interface DecideResult {
  ok: boolean;
  error?: DecideError;
  message?: string;
}

export interface AuthResult {
  ok: boolean;
  error?: string;
}

export interface TripActionResult {
  ok: boolean;
  error?: string;
}

export interface ExportResult {
  ok: boolean;
  error?: string;
  filename?: string;
}

interface AppContextValue extends AppState {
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
  logout: () => Promise<void>;
  exportData: () => Promise<ExportResult>;
  deleteAccount: (password: string) => Promise<AuthResult>;
  createTrip: (input: NewTripInput) => Promise<TripRecord | null>;
  apply: (tripId: string, message: string) => Promise<ApplyResult>;
  leaveTrip: (tripId: string) => Promise<TripActionResult>;
  cancelTrip: (tripId: string) => Promise<TripActionResult>;
  startTrip: (tripId: string) => Promise<TripActionResult>;
  completeTrip: (tripId: string) => Promise<TripActionResult>;
  loadMeetingCard: (tripId: string) => Promise<MeetingCardDto | null>;
  updateRideStatus: (tripId: string, state: RideState) => Promise<TripActionResult>;
  deleteTripRecord: (tripId: string) => Promise<TripActionResult>;
  withdraw: (requestId: string) => Promise<void>;
  decide: (requestId: string, decision: 'ACCEPTED' | 'DECLINED') => Promise<DecideResult>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  resetLocalData: () => void;
  loadMessages: (tripId: string) => Promise<ChatMessage[] | null>;
  sendMessage: (tripId: string, content: string) => Promise<ChatMessage | null>;
}

const LEGACY_STORAGE_KEY = 'sameplace.state.v4';

/** 空状态:不注入任何预置行程、申请或目录,页面只展示真实数据 */
function freshState(): AppState {
  return {
    user: null,
    trips: [],
    requests: [],
    notifications: [],
    pickupPoints: [],
    destinations: [],
  };
}

/** 迁移旧版 localStorage 数据,迁移后删除旧键 */
function readLegacyState(): AppState | null {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (parsed && Array.isArray(parsed.trips) && Array.isArray(parsed.requests)) {
      return {
        ...freshState(),
        user: parsed.user ?? null,
        trips: parsed.trips,
        requests: parsed.requests,
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        pickupPoints: Array.isArray(parsed.pickupPoints) ? parsed.pickupPoints : [],
        destinations: Array.isArray(parsed.destinations) ? parsed.destinations : [],
      };
    }
  } catch {
    // 本地数据损坏时忽略
  }
  return null;
}

/** 找到与给定时间窗冲突的我已加入的行程 */
export function findConflictTrip(
  trips: TripRecord[],
  userId: string,
  date: string,
  startTime: string,
  endTime: string,
  excludeTripId?: string,
): TripRecord | undefined {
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

function readConflict(details: unknown): TripRecord | undefined {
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

const AppContext = createContext<AppContextValue | null>(null);

const INITIAL_API: ApiSnapshot = {
  phase: 'checking',
  probes: [],
  gaps: STATIC_CONTRACT_GAPS,
  datasetReady: false,
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(freshState);
  const [hydrated, setHydrated] = useState(false);
  const [api, setApi] = useState<ApiSnapshot>(INITIAL_API);
  const [auth, setAuth] = useState<{ transport: 'api' | 'local' }>({
    transport: 'local',
  });

  // 从 IndexedDB 恢复本地数据;首次访问时迁移旧版 localStorage 数据
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const saved = await readLocalState();
        if (saved) {
          if (!cancelled) setState(saved);
        } else {
          const legacy = readLegacyState();
          if (legacy) {
            if (!cancelled) setState(legacy);
            await saveLocalState(legacy);
          }
        }
      } catch {
        // IndexedDB 不可用时保持内存模式,不影响本次会话使用
      }
      if (!cancelled) setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void saveLocalState(state).catch(() => undefined);
  }, [state, hydrated]);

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
    setAuth({ transport: authAvailable ? 'api' : 'local' });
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
      },
    }));
  }, []);

  const loginWithPassword = useCallback(
    async (phone: string, password: string): Promise<AuthResult> => {
      if (auth.transport === 'local') {
        try {
          const result = await loginLocalAccount(phone, password);
          const nextUser = result.user;
          if (!result.ok || !nextUser) {
            return { ok: false, error: result.error ?? '登录失败。' };
          }
          setState((current) => ({ ...current, user: nextUser }));
          return { ok: true };
        } catch {
          return { ok: false, error: '本地登录失败，请检查浏览器是否允许本地存储。' };
        }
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
      if (auth.transport === 'local') {
        try {
          const result = await registerLocalAccount({
            phone,
            password,
            schoolName,
            campusName,
            ...(displayName ? { displayName } : {}),
          });
          const nextUser = result.user;
          if (!result.ok || !nextUser) {
            return { ok: false, error: result.error ?? '注册失败。' };
          }
          setState((current) => ({ ...current, user: nextUser }));
          return { ok: true };
        } catch {
          return { ok: false, error: '本地注册失败，请检查浏览器是否允许本地存储。' };
        }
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

  const logout = useCallback(async (): Promise<void> => {
    if (auth.transport === 'api') {
      await postJson('/auth/logout', {}).catch(() => undefined);
    }
    setState((current) => ({ ...current, user: null }));
  }, [auth.transport]);

  const exportData = useCallback(async (): Promise<ExportResult> => {
    if (!api.datasetReady) {
      return { ok: false, error: '当前未连接服务端，无法导出个人数据。' };
    }
    try {
      const job = await postJson<{ exportJob?: { id?: string } }>('/me/export', {});
      const id = job.exportJob?.id;
      if (!id) throw new Error('导出任务未返回编号');
      const { blob, filename } = await downloadExport(id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      return { ok: true, filename };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  }, [api.datasetReady]);

  const deleteAccount = useCallback(
    async (password: string): Promise<AuthResult> => {
      if (!api.datasetReady) {
        const currentUser = state.user;
        if (!currentUser) return { ok: false, error: '请先登录。' };
        try {
          const result = await deleteLocalAccount(currentUser.phone, password);
          if (!result.ok) {
            return { ok: false, error: result.error ?? '删除失败，请稍后重试' };
          }
          setState(freshState());
          return { ok: true };
        } catch {
          return { ok: false, error: '删除失败，请检查浏览器本地存储。' };
        }
      }
      try {
        await deleteJson('/me', { password });
        setState(freshState());
        return { ok: true };
      } catch (error) {
        return { ok: false, error: errorMessage(error) };
      }
    },
    [api.datasetReady, state.user],
  );

  const createTrip = useCallback(
    async (input: NewTripInput): Promise<TripRecord | null> => {
      if (api.datasetReady && state.user) {
        const toIso = (time: string) => new Date(`${input.date}T${time}:00+08:00`).toISOString();
        const payload = CreateTripSchema.parse({
          pickupPointId: input.pickupPointId,
          pickupPointName: input.pickupPointName,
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
      const trip: TripRecord = {
        id: `t_${crypto.randomUUID()}`,
        ownerId: state.user.id,
        ownerName: state.user.name,
        pickupPointId: input.pickupPointId ?? `custom:${input.pickupPointName}`,
        pickupPointName: input.pickupPointName,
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
    [api.datasetReady, state.user, addGap],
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
        const currentUser = state.user;
        if (!currentUser) return { ok: false, error: '请先登录。' };
        const trip = state.trips.find((item) => item.id === tripId);
        if (!trip) return { ok: false, error: '该行程不存在或已结束。' };

        const isOwner = trip.ownerId === currentUser.id;
        const isMember = trip.members.some((member) => member.userId === currentUser.id);

        if (action === 'leave') {
          if (!isMember) return { ok: false, error: '你不在该行程中。' };
          if (isOwner) return { ok: false, error: '发起人不能退出，只能取消行程。' };
          setState((current) => ({
            ...current,
            trips: current.trips.map((item) =>
              item.id === tripId
                ? {
                    ...item,
                    members: item.members.filter((member) => member.userId !== currentUser.id),
                    status: item.status === 'LOCKED' ? 'RECRUITING' : item.status,
                  }
                : item,
            ),
            requests: current.requests.map((request) =>
              request.tripId === tripId &&
              request.applicantId === currentUser.id &&
              (request.status === 'PENDING' || request.status === 'ACCEPTED')
                ? { ...request, status: 'WITHDRAWN', decidedAt: new Date().toISOString() }
                : request,
            ),
          }));
          return { ok: true };
        }

        if (!isOwner) return { ok: false, error: '只有发起人可以执行这个操作。' };

        const nextStatus =
          action === 'cancel' ? 'CANCELED' : action === 'start' ? 'IN_PROGRESS' : 'COMPLETED';
        setState((current) => ({
          ...current,
          trips: current.trips.map((item) =>
            item.id === tripId ? { ...item, status: nextStatus } : item,
          ),
          requests: current.requests.map((request) =>
            request.tripId === tripId &&
            (request.status === 'PENDING' || request.status === 'ACCEPTED')
              ? {
                  ...request,
                  status: action === 'cancel' ? 'WITHDRAWN' : request.status,
                  ...(action === 'cancel' ? { decidedAt: new Date().toISOString() } : {}),
                }
              : request,
          ),
        }));
        return { ok: true };
      }

      try {
        await postJson(`/trips/${tripId}/${action}`, {});
        await syncFromServer();
        return { ok: true };
      } catch (error) {
        return { ok: false, error: errorMessage(error) };
      }
    },
    [api.datasetReady, syncFromServer, state.user, state.trips],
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
      if (!api.datasetReady) {
        const currentUser = state.user;
        if (!currentUser) return null;
        const trip = state.trips.find((item) => item.id === tripId);
        if (!trip) return null;
        if (!trip.members.some((member) => member.userId === currentUser.id)) return null;

        const rideStatus = await readLocalRideStatus(tripId);
        const toIso = (time: string) => new Date(`${trip.date}T${time}:00+08:00`).toISOString();
        return {
          tripId: trip.id,
          status: trip.status,
          pickupPointName: trip.pickupPointName,
          travelDate: trip.date,
          windowStart: toIso(trip.startTime),
          windowEnd: toIso(trip.endTime),
          latestArrival: trip.latestArrival ? toIso(trip.latestArrival) : null,
          members: trip.members.map((member) => ({
            userId: member.userId,
            name: member.name,
            role: member.role,
          })),
          rideStatus: rideStatus
            ? { state: rideStatus.state, etaAt: null, updatedAt: rideStatus.updatedAt }
            : null,
        };
      }
      try {
        return await apiRequest<MeetingCardDto>(`/trips/${tripId}/meeting-card`);
      } catch {
        return null;
      }
    },
    [api.datasetReady, state.user, state.trips],
  );

  const updateRideStatus = useCallback(
    async (tripId: string, rideState: RideState): Promise<TripActionResult> => {
      if (!api.datasetReady) {
        const currentUser = state.user;
        if (!currentUser) return { ok: false, error: '请先登录。' };
        const trip = state.trips.find((item) => item.id === tripId);
        if (!trip) return { ok: false, error: '该行程不存在或已结束。' };
        if (trip.ownerId !== currentUser.id) {
          return { ok: false, error: '只有发起人可以更新叫车进度。' };
        }
        try {
          await writeLocalRideStatus(tripId, {
            state: rideState,
            updatedAt: new Date().toISOString(),
          });
        } catch {
          return { ok: false, error: '叫车进度保存失败，请检查浏览器本地存储。' };
        }
        return { ok: true };
      }
      try {
        await patchJson(`/trips/${tripId}/ride-status`, { state: rideState });
        return { ok: true };
      } catch (error) {
        return { ok: false, error: errorMessage(error) };
      }
    },
    [api.datasetReady, state.user, state.trips],
  );

  // 删除已完成/已取消/已过期的行程记录:发起人删除整条记录,参与者只移除自己的关联
  const deleteTripRecord = useCallback(
    async (tripId: string): Promise<TripActionResult> => {
      if (!api.datasetReady) {
        const currentUser = state.user;
        if (!currentUser) return { ok: false, error: '请先登录。' };
        const trip = state.trips.find((item) => item.id === tripId);
        if (!trip) return { ok: false, error: '该行程记录不存在。' };
        if (!['COMPLETED', 'CANCELED', 'EXPIRED'].includes(trip.status)) {
          return { ok: false, error: '只有已完成、已取消或已过期的行程可以删除。' };
        }
        const isOwner = trip.ownerId === currentUser.id;
        const isMember = trip.members.some((member) => member.userId === currentUser.id);
        if (!isOwner && !isMember) return { ok: false, error: '你不在该行程中。' };

        if (isOwner) {
          setState((current) => ({
            ...current,
            trips: current.trips.filter((item) => item.id !== tripId),
            requests: current.requests.filter((request) => request.tripId !== tripId),
            notifications: current.notifications.filter(
              (notification) => notification.tripId !== tripId,
            ),
          }));
          try {
            await removeLocalTripData(tripId);
          } catch {
            // 群聊与叫车进度清理失败不影响记录删除
          }
        } else {
          setState((current) => ({
            ...current,
            trips: current.trips.map((item) =>
              item.id === tripId
                ? {
                    ...item,
                    members: item.members.filter((member) => member.userId !== currentUser.id),
                  }
                : item,
            ),
            requests: current.requests.filter(
              (request) =>
                !(request.tripId === tripId && request.applicantId === currentUser.id),
            ),
            notifications: current.notifications.filter(
              (notification) => notification.tripId !== tripId,
            ),
          }));
        }
        return { ok: true };
      }

      return { ok: false, error: '服务端暂不支持删除行程记录。' };
    },
    [api.datasetReady, state.user, state.trips],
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
      const action = decision === 'ACCEPTED' ? 'accept' : 'decline';
      let offlineError: unknown;

      // 先尝试真实服务端,避免页面刚加载、探测尚未完成时误走本地分支
      try {
        await postJson(
          `/join-requests/${requestId}/${action}`,
          {},
          { 'Idempotency-Key': crypto.randomUUID() },
        );
        // 审批已成功,后续同步失败不能反过来把操作报告为失败
        try {
          await syncFromServer();
        } catch (error) {
          addGap({
            id: 'request-decide-sync',
            title: '审批成功但数据刷新失败',
            detail: errorMessage(error),
            severity: 'degraded',
          });
        }
        return { ok: true };
      } catch (error) {
        if (error instanceof ApiError) {
          if (error.code === 'TRIP_FULL') return { ok: false, error: 'FULL' };
          if (error.code === 'FORBIDDEN') return { ok: false, error: 'FORBIDDEN' };
          // 仅当服务端不可达或接口未实现时,才退回本地数据
          if (error.status === 0 || isRouteMissing(error)) {
            offlineError = error;
          } else {
            return { ok: false, error: 'ERROR', message: error.message };
          }
        } else {
          offlineError = error;
        }
      }

      const request = state.requests.find((item) => item.id === requestId);
      if (!request) {
        return {
          ok: false,
          error: 'NOT_FOUND',
          message: offlineError ? errorMessage(offlineError) : undefined,
        };
      }
      const trip = state.trips.find((item) => item.id === request.tripId);
      if (!trip) {
        return {
          ok: false,
          error: 'NOT_FOUND',
          message: offlineError ? errorMessage(offlineError) : undefined,
        };
      }
      if (!state.user || trip.ownerId !== state.user.id) {
        return {
          ok: false,
          error: 'FORBIDDEN',
          message: offlineError ? errorMessage(offlineError) : undefined,
        };
      }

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
    [state.requests, state.trips, state.user, addGap, syncFromServer],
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

  const resetLocalData = useCallback(() => {
    void clearLocalBusinessData().catch(() => undefined);
    setState(freshState());
  }, []);

  const loadMessages = useCallback(
    async (tripId: string): Promise<ChatMessage[] | null> => {
      if (!api.datasetReady) {
        return readLocalMessages(tripId);
      }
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
      if (!api.datasetReady) {
        const currentUser = state.user;
        if (!currentUser) return null;
        const trip = state.trips.find((item) => item.id === tripId);
        if (!trip || !trip.members.some((member) => member.userId === currentUser.id)) {
          return null;
        }
        const message: ChatMessage = {
          id: `m_${crypto.randomUUID()}`,
          senderId: currentUser.id,
          senderName: currentUser.name,
          content,
          createdAt: new Date().toISOString(),
        };
        try {
          await appendLocalMessage(tripId, message);
        } catch {
          return null;
        }
        return message;
      }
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
    [api.datasetReady, addGap, state.user, state.trips],
  );

  return (
    <AppContext.Provider
      value={{
        ...state,
        api,
        refreshApiStatus,
        loginWithPassword,
        registerAccount,
        logout,
        exportData,
        deleteAccount,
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
        deleteTripRecord,
        markNotificationRead,
        markAllNotificationsRead,
        resetLocalData,
        loadMessages,
        sendMessage,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用');
  return ctx;
}