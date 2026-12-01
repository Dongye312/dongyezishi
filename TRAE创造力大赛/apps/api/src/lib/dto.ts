import type { Prisma } from '@prisma/client';
import type { JoinRequestDto, TripDto } from '@sameplace/contracts';

export const tripInclude = {
  owner: { select: { id: true, displayName: true } },
  pickupPoint: { select: { id: true, name: true } },
  members: {
    where: { state: 'ACTIVE' },
    include: { user: { select: { id: true, displayName: true } } },
    orderBy: { joinedAt: 'asc' },
  },
} satisfies Prisma.TripInclude;

export type TripWithRelations = Prisma.TripGetPayload<{ include: typeof tripInclude }>;

const shanghaiDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function toShanghaiDate(date: Date): string {
  return shanghaiDateFormatter.format(date);
}

export function toTripDto(trip: TripWithRelations): TripDto {
  return {
    id: trip.id,
    ownerId: trip.ownerId,
    ownerName: trip.owner.displayName,
    pickupPointId: trip.pickupPointId,
    pickupPointName: trip.pickupPoint?.name ?? '校园集合点',
    destinationId: trip.destinationId,
    destinationName: trip.destinationName,
    destinationDetail: trip.destinationDetail,
    travelDate: toShanghaiDate(trip.windowStart),
    windowStart: trip.windowStart.toISOString(),
    windowEnd: trip.windowEnd.toISOString(),
    latestArrival: trip.latestArrival?.toISOString() ?? null,
    capacity: trip.capacity,
    acceptedCount: trip.acceptedCount,
    luggage: trip.luggage,
    fareEstimateCents: trip.fareEstimateCents,
    note: trip.note,
    status: trip.status,
    version: trip.version,
    createdAt: trip.createdAt.toISOString(),
    members: trip.members.map((member) => ({
      userId: member.userId,
      name: member.user.displayName,
      role: member.role,
      joinedAt: member.joinedAt.toISOString(),
    })),
  };
}

export function toJoinRequestDto(
  request: {
    id: string;
    tripId: string;
    applicantId: string;
    message: string | null;
    status: JoinRequestDto['status'];
    createdAt: Date;
    decidedAt: Date | null;
  },
  applicantName: string,
): JoinRequestDto {
  return {
    id: request.id,
    tripId: request.tripId,
    applicantId: request.applicantId,
    applicantName,
    message: request.message,
    status: request.status,
    createdAt: request.createdAt.toISOString(),
    decidedAt: request.decidedAt?.toISOString() ?? null,
  };
}