/**
 * 同站走共享契约包
 * 前后端共享的枚举、错误码、Zod schema
 */
import { z } from 'zod';

// ========== 错误码 ==========

export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  TRIP_FULL: 'TRIP_FULL',
  SCHEDULE_CONFLICT: 'SCHEDULE_CONFLICT',
  VERSION_CONFLICT: 'VERSION_CONFLICT',
  IDEMPOTENCY_KEY_REUSED: 'IDEMPOTENCY_KEY_REUSED',
  TRIP_EXPIRED: 'TRIP_EXPIRED',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  RATE_LIMITED: 'RATE_LIMITED',
  TRANSACTION_RETRY_EXHAUSTED: 'TRANSACTION_RETRY_EXHAUSTED',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

// ========== 枚举 ==========

export const TripStatus = {
  RECRUITING: 'RECRUITING',
  LOCKED: 'LOCKED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  CANCELED: 'CANCELED',
  EXPIRED: 'EXPIRED',
} as const;
export type TripStatus = (typeof TripStatus)[keyof typeof TripStatus];

export const JoinRequestStatus = {
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  DECLINED: 'DECLINED',
  CANCELED: 'CANCELED',
  EXPIRED: 'EXPIRED',
  WITHDRAWN: 'WITHDRAWN',
  REMOVED: 'REMOVED',
  COMPLETED: 'COMPLETED',
} as const;
export type JoinRequestStatus = (typeof JoinRequestStatus)[keyof typeof JoinRequestStatus];

export const LuggageLevel = {
  NONE: 'NONE',
  NORMAL: 'NORMAL',
  LARGE: 'LARGE',
} as const;
export type LuggageLevel = (typeof LuggageLevel)[keyof typeof LuggageLevel];

export const RideState = {
  NOT_BOOKED: 'NOT_BOOKED',
  BOOKED: 'BOOKED',
  ARRIVED: 'ARRIVED',
  DEPARTED: 'DEPARTED',
} as const;
export type RideState = (typeof RideState)[keyof typeof RideState];

export const UserRole = {
  USER: 'USER',
  ADMIN: 'ADMIN',
  OPERATOR: 'OPERATOR',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const MemberRole = {
  OWNER: 'OWNER',
  MEMBER: 'MEMBER',
} as const;
export type MemberRole = (typeof MemberRole)[keyof typeof MemberRole];

// ========== 手机号规范化 ==========

const PHONE_REGEX_CN = /^1[3-9]\d{9}$/;
export const normalizePhone = (raw: string): string | null => {
  const digits = raw.replace(/\D/g, '');
  if (PHONE_REGEX_CN.test(digits)) return `+86${digits}`;
  if (digits.startsWith('86') && PHONE_REGEX_CN.test(digits.slice(2))) return `+${digits}`;
  return null;
};

// ========== 基础 Zod Schema ==========

export const PhoneSchema = z.string().min(11).max(15).describe('手机号,服务端再规范化为 E.164');

export const DestinationNameSchema = z.string().trim().min(2, '目的地至少 2 个字符').max(40, '目的地最多 40 个字符');
export const DestinationDetailSchema = z.string().trim().max(60, '具体位置最多 60 个字符').optional();

export const TripNoteSchema = z.string().trim().max(200, '备注最多 200 个字符').optional();
export const LuggageSchema = z.nativeEnum(LuggageLevel);
export const CapacitySchema = z.number().int().min(2).max(4);

export const JoinRequestMessageSchema = z.string().trim().max(80, '申请留言最多 80 个字符').optional();
export const ChatMessageSchema = z.string().trim().min(1, '消息不能为空').max(500, '消息最多 500 个字符');

export const SchoolNameSchema = z.string().trim().min(2, '请填写学校名称').max(40, '学校名称最多 40 个字符');
export const CampusNameSchema = z.string().trim().min(2, '请填写校区名称').max(40, '校区名称最多 40 个字符');

// ========== 统一响应 Schema ==========

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string().optional(),
    details: z.record(z.unknown()).optional(),
  }),
});

export const ApiResponseSchema = z.object({
  data: z.unknown(),
});

// ========== 创建行程请求 ==========

export const CreateTripSchema = z.object({
  pickupPointId: z.string().uuid(),
  destinationId: z.string().uuid().nullable().optional(),
  destinationName: DestinationNameSchema,
  destinationDetail: DestinationDetailSchema,
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式 YYYY-MM-DD'),
  windowStart: z.string().datetime(),
  windowEnd: z.string().datetime(),
  latestArrival: z.string().datetime().optional(),
  capacity: CapacitySchema,
  luggage: LuggageSchema.default('NORMAL'),
  fareEstimateCents: z.number().int().positive().optional(),
  note: TripNoteSchema,
});

// ========== 账号密码 ==========

export const PasswordSchema = z
  .string()
  .min(8, '密码至少 8 位')
  .max(64, '密码最多 64 位');

export const RegisterAccountSchema = z.object({
  phone: PhoneSchema,
  password: PasswordSchema,
  displayName: z.string().trim().min(2, '昵称至少 2 个字符').max(20, '昵称最多 20 个字符').optional(),
  schoolName: SchoolNameSchema,
  campusName: CampusNameSchema,
});

export const PasswordLoginSchema = z.object({
  phone: PhoneSchema,
  password: z.string().min(1, '请输入密码').max(64, '密码最多 64 位'),
});

// ========== 时间重叠工具 ==========

/** 两个时间窗是否至少重叠 15 分钟 */
export function windowsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
  minOverlapMinutes = 15,
): boolean {
  const overlapMs = Math.min(aEnd.getTime(), bEnd.getTime()) - Math.max(aStart.getTime(), bStart.getTime());
  return overlapMs >= minOverlapMinutes * 60 * 1000;
}

/** 两个时间窗是否有任何重叠(用于同时段冲突检测) */
export function windowsCollide(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();
}

// ========== 响应 DTO ==========

export const TripMemberDtoSchema = z.object({
  userId: z.string(),
  name: z.string(),
  role: z.nativeEnum(MemberRole),
  joinedAt: z.string().datetime(),
});

export const TripDtoSchema = z.object({
  id: z.string().uuid(),
  ownerId: z.string(),
  ownerName: z.string(),
  pickupPointId: z.string().nullable(),
  pickupPointName: z.string(),
  destinationId: z.string().nullable(),
  destinationName: z.string(),
  destinationDetail: z.string().nullable(),
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  windowStart: z.string().datetime(),
  windowEnd: z.string().datetime(),
  latestArrival: z.string().datetime().nullable(),
  capacity: z.number().int().min(2).max(4),
  acceptedCount: z.number().int().min(1),
  luggage: z.nativeEnum(LuggageLevel),
  fareEstimateCents: z.number().int().nullable(),
  note: z.string().nullable(),
  status: z.nativeEnum(TripStatus),
  version: z.number().int(),
  createdAt: z.string().datetime(),
  members: z.array(TripMemberDtoSchema),
});
export type TripDto = z.infer<typeof TripDtoSchema>;

export const MeetingMemberSchema = z.object({
  userId: z.string(),
  name: z.string(),
  role: z.enum(['OWNER', 'MEMBER']),
});

export const RideStatusDtoSchema = z.object({
  state: z.nativeEnum(RideState),
  etaAt: z.string().datetime().nullable(),
  updatedAt: z.string().datetime(),
});

export const MeetingCardDtoSchema = z.object({
  tripId: z.string().uuid(),
  status: z.nativeEnum(TripStatus),
  pickupPointName: z.string(),
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  windowStart: z.string().datetime(),
  windowEnd: z.string().datetime(),
  latestArrival: z.string().datetime().nullable(),
  members: z.array(MeetingMemberSchema),
  rideStatus: RideStatusDtoSchema.nullable(),
});
export type MeetingCardDto = z.infer<typeof MeetingCardDtoSchema>;

export const UpdateRideStatusSchema = z.object({
  state: z.nativeEnum(RideState),
  etaAt: z.string().datetime({ offset: true }).nullable().optional(),
});

export const JoinRequestDtoSchema = z.object({
  id: z.string().uuid(),
  tripId: z.string().uuid(),
  applicantId: z.string(),
  applicantName: z.string(),
  message: z.string().nullable(),
  status: z.nativeEnum(JoinRequestStatus),
  createdAt: z.string().datetime(),
  decidedAt: z.string().datetime().nullable(),
});
export type JoinRequestDto = z.infer<typeof JoinRequestDtoSchema>;

export const MessageDtoSchema = z.object({
  id: z.string().uuid(),
  tripId: z.string().uuid(),
  senderId: z.string(),
  senderName: z.string(),
  content: z.string(),
  createdAt: z.string().datetime(),
});
export type MessageDto = z.infer<typeof MessageDtoSchema>;

export const NotificationDtoSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  tripId: z.string().uuid().nullable(),
  title: z.string(),
  body: z.string(),
  readAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});
export type NotificationDto = z.infer<typeof NotificationDtoSchema>;

export const PickupPointDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  sortOrder: z.number().int(),
});
export type PickupPointDto = z.infer<typeof PickupPointDtoSchema>;

export const DestinationDtoSchema = z.object({
  id: z.string().uuid(),
  canonicalName: z.string(),
  cityCode: z.string().nullable(),
  type: z.string(),
  aliases: z.array(z.string()),
});
export type DestinationDto = z.infer<typeof DestinationDtoSchema>;

export const MeDtoSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  role: z.nativeEnum(UserRole),
  schoolId: z.string(),
  schoolName: z.string().nullable(),
  campusName: z.string().nullable(),
});
export type MeDto = z.infer<typeof MeDtoSchema>;
