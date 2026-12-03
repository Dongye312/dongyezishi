import { describe, expect, it } from 'vitest';
import { shouldRedactMembers, toTripDto } from '../src/lib/dto.js';
import type { TripWithRelations } from '../src/lib/dto.js';

function makeTrip(): TripWithRelations {
  const now = new Date('2026-12-03T00:00:00.000Z');
  return {
    id: 'trip-1',
    ownerId: 'user-owner',
    schoolId: 'school-1',
    pickupPointId: 'pickup-1',
    pickupPointName: null,
    destinationId: null,
    destinationName: '江州机场',
    destinationDetail: 'T2 航站楼',
    windowStart: new Date('2026-12-04T03:00:00.000Z'),
    windowEnd: new Date('2026-12-04T03:45:00.000Z'),
    latestArrival: new Date('2026-12-04T05:00:00.000Z'),
    capacity: 3,
    acceptedCount: 2,
    luggage: 'MEDIUM',
    fareEstimateCents: null,
    note: '轻装出行',
    status: 'RECRUITING',
    version: 1,
    createdAt: now,
    updatedAt: now,
    owner: { id: 'user-owner', displayName: '陈默' },
    pickupPoint: { id: 'pickup-1', name: '北门' },
    members: [
      {
        id: 'member-1',
        tripId: 'trip-1',
        userId: 'user-owner',
        role: 'OWNER',
        state: 'ACTIVE',
        joinedAt: now,
        leftAt: null,
        user: { id: 'user-owner', displayName: '陈默' },
      },
      {
        id: 'member-2',
        tripId: 'trip-1',
        userId: 'user-2',
        role: 'MEMBER',
        state: 'ACTIVE',
        joinedAt: now,
        leftAt: null,
        user: { id: 'user-2', displayName: '沈一' },
      },
    ],
  } as unknown as TripWithRelations;
}

describe('toTripDto 成员字段分级', () => {
  it('发起人或成员视图保留成员账号标识', () => {
    const dto = toTripDto(makeTrip());
    expect(dto.members.map((member) => member.userId)).toEqual(['user-owner', 'user-2']);
  });

  it('访客视图清空账号标识但保留昵称与角色', () => {
    const dto = toTripDto(makeTrip(), { redactMembers: true });
    expect(dto.members.every((member) => member.userId === '')).toBe(true);
    expect(dto.members.map((member) => member.name)).toEqual(['陈默', '沈一']);
    expect(dto.members.map((member) => member.role)).toEqual(['OWNER', 'MEMBER']);
  });

  it('脱敏不影响行程公开字段', () => {
    const full = toTripDto(makeTrip());
    const redacted = toTripDto(makeTrip(), { redactMembers: true });
    expect(redacted.destinationName).toBe(full.destinationName);
    expect(redacted.pickupPointName).toBe(full.pickupPointName);
    expect(redacted.windowStart).toBe(full.windowStart);
    expect(redacted.capacity).toBe(full.capacity);
    expect(redacted.note).toBe(full.note);
    expect(redacted.status).toBe(full.status);
  });

  it('自定义集合点名称优先于关联集合点目录', () => {
    const trip = { ...makeTrip(), pickupPointName: '东门便利店门口' };
    expect(toTripDto(trip).pickupPointName).toBe('东门便利店门口');
  });

  it('没有有效成员时返回空数组', () => {
    const trip = makeTrip();
    const dto = toTripDto({ ...trip, members: [] }, { redactMembers: true });
    expect(dto.members).toEqual([]);
  });
});

describe('shouldRedactMembers 身份判定', () => {
  const trip = { ownerId: 'user-owner', members: [{ userId: 'user-2' }] };

  it('发起人不脱敏', () => {
    expect(shouldRedactMembers(trip, 'user-owner')).toBe(false);
  });

  it('有效成员不脱敏', () => {
    expect(shouldRedactMembers(trip, 'user-2')).toBe(false);
  });

  it('其他同校用户需要脱敏', () => {
    expect(shouldRedactMembers(trip, 'user-3')).toBe(true);
  });
});