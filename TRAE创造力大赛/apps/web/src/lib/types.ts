/** 前端演示数据模型:与后端契约保持一致,静态案例全部为虚构 */

export type LuggageLevel = 'NONE' | 'NORMAL' | 'LARGE';
export type TripStatus = 'RECRUITING' | 'LOCKED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELED' | 'EXPIRED';
export type RequestStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN';

export interface DemoUser {
  id: string;
  name: string;
  phone: string;
  schoolName?: string;
  campusName?: string;
  
}

export interface TripMember {
  userId: string;
  name: string;
  role: 'OWNER' | 'MEMBER';
  joinedAt: string;
}

export interface DemoTrip {
  id: string;
  ownerId: string;
  ownerName: string;
  pickupPointId: string;
  pickupPointName: string;
  destinationName: string;
  destinationDetail?: string;
  date: string;
  startTime: string;
  endTime: string;
  latestArrival?: string;
  capacity: number;
  luggage: LuggageLevel;
  fareCents?: number;
  note?: string;
  status: TripStatus;
  members: TripMember[];
  createdAt: string;
}

export interface JoinRequest {
  id: string;
  tripId: string;
  applicantId: string;
  applicantName: string;
  message?: string;
  status: RequestStatus;
  createdAt: string;
  decidedAt?: string;
}

export interface PickupPoint {
  id: string;
  name: string;
  description: string;
}

export interface DestinationSuggestion {
  name: string;
  area: string;
  included: boolean;
  aliases: string[];
}

export interface NewTripInput {
  pickupPointId?: string;
  pickupPointName: string;
  destinationName: string;
  destinationDetail?: string;
  date: string;
  startTime: string;
  endTime: string;
  latestArrival?: string;
  capacity: number;
  luggage: LuggageLevel;
  fareCents?: number;
  note?: string;
}

export interface DemoNotification {
  id: string;
  type: string;
  tripId?: string;
  title: string;
  body: string;
  readAt?: string;
  createdAt: string;
}

/** 行程群消息(演示模式由本地生成,服务端模式来自契约接口) */
export interface ChatMessage {
  id: string;
  senderId?: string;
  senderName?: string;
  content: string;
  createdAt?: string;
  mine?: boolean;
}