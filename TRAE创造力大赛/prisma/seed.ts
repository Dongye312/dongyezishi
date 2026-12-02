import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { encryptPhone, hashPassword, hashPhone } from '../apps/api/src/lib/crypto.js';

// 从仓库根目录加载 .env
for (const candidate of ['.env', '../../.env']) {
  try {
    process.loadEnvFile(path.resolve(process.cwd(), candidate));
    break;
  } catch {
    // 不存在时忽略
  }
}

const prisma = new PrismaClient();

const SCHOOL_ID = '11111111-1111-4111-8111-111111111111';

const PICKUP = {
  east: '22222222-2222-4222-8222-222222222201',
  north: '22222222-2222-4222-8222-222222222202',
  west: '22222222-2222-4222-8222-222222222203',
  south: '22222222-2222-4222-8222-222222222204',
} as const;

const DEST = {
  eastStation: '33333333-3333-4333-8333-333333333301',
  airport: '33333333-3333-4333-8333-333333333302',
  hospital: '33333333-3333-4333-8333-333333333303',
  mall: '33333333-3333-4333-8333-333333333304',
} as const;

const USER = {
  chen: '44444444-4444-4444-8444-444444444401',
  shen: '44444444-4444-4444-8444-444444444402',
  zhou: '44444444-4444-4444-8444-444444444403',
  admin: '44444444-4444-4444-8444-444444444404',
} as const;

const TRIP = {
  eastStation: '55555555-5555-4555-8555-555555555501',
  airport: '55555555-5555-4555-8555-555555555502',
  hospital: '55555555-5555-4555-8555-555555555503',
  westStation: '55555555-5555-4555-8555-555555555504',
  mallToday: '55555555-5555-4555-8555-555555555505',
} as const;

const REQUEST = {
  r1: '66666666-6666-4666-8666-666666666601',
  r2: '66666666-6666-4666-8666-666666666602',
  r3: '66666666-6666-4666-8666-666666666603',
  r4: '66666666-6666-4666-8666-666666666604',
} as const;

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function shanghaiToday(): string {
  return dateFormatter.format(new Date());
}

function addDays(isoDate: string, days: number): string {
  const start = new Date(`${isoDate}T00:00:00+08:00`);
  return dateFormatter.format(new Date(start.getTime() + days * 86_400_000));
}

function at(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+08:00`);
}

function normalize(input: string): string {
  return input.toLowerCase().replace(/[\s\u3000]+/g, ' ').trim();
}

async function main(): Promise<void> {
  const today = shanghaiToday();
  const d1 = addDays(today, 1);
  const d2 = addDays(today, 2);
  const d3 = addDays(today, 3);

  await prisma.school.upsert({
    where: { id: SCHOOL_ID },
    update: { name: '江州大学(试点)', status: 'ACTIVE' },
    create: {
      id: SCHOOL_ID,
      name: '江州大学(试点)',
      campusSecurityContact: '校园保卫处:使用学校官方公布电话',
      status: 'ACTIVE',
    },
  });

  const pickupPoints = [
    { id: PICKUP.east, name: '东门', description: '东门便利店门口', sortOrder: 1 },
    { id: PICKUP.north, name: '北门', description: '北门公交站旁', sortOrder: 2 },
    { id: PICKUP.west, name: '西门', description: '西门保安亭外侧', sortOrder: 3 },
    { id: PICKUP.south, name: '南门', description: '南门快递驿站', sortOrder: 4 },
  ];
  for (const point of pickupPoints) {
    await prisma.pickupPoint.upsert({
      where: { id: point.id },
      update: { name: point.name, description: point.description, sortOrder: point.sortOrder, status: 'ACTIVE' },
      create: { ...point, schoolId: SCHOOL_ID, status: 'ACTIVE' },
    });
  }

  const destinations = [
    {
      id: DEST.eastStation,
      name: '江州东站',
      type: 'TRANSPORT' as const,
      city: '江州',
      aliases: ['东站', '高铁站', '江州东'],
    },
    {
      id: DEST.airport,
      name: '江州机场',
      type: 'TRANSPORT' as const,
      city: '江州',
      aliases: ['机场', '航站楼'],
    },
    {
      id: DEST.hospital,
      name: '市人民医院',
      type: 'MEDICAL' as const,
      city: '江州',
      aliases: ['人民医院', '第一医院'],
    },
    {
      id: DEST.mall,
      name: '万象城',
      type: 'COMMERCIAL' as const,
      city: '江州',
      aliases: ['万象', '商场'],
    },
  ];
  for (const destination of destinations) {
    await prisma.destination.upsert({
      where: { id: destination.id },
      update: {
        canonicalName: destination.name,
        cityCode: destination.city,
        type: destination.type,
        status: 'ACTIVE',
      },
      create: {
        id: destination.id,
        schoolId: SCHOOL_ID,
        canonicalName: destination.name,
        cityCode: destination.city,
        type: destination.type,
        status: 'ACTIVE',
      },
    });
    for (const alias of destination.aliases) {
      await prisma.destinationAlias.upsert({
        where: { schoolId_normalizedAlias: { schoolId: SCHOOL_ID, normalizedAlias: normalize(alias) } },
        update: { destinationId: destination.id },
        create: {
          schoolId: SCHOOL_ID,
          destinationId: destination.id,
          normalizedAlias: normalize(alias),
        },
      });
    }
  }

  const users = [
    { id: USER.chen, name: '陈默', role: 'USER' as const, phone: '+8613800138000' },
    { id: USER.shen, name: '沈一', role: 'USER' as const, phone: '+8613900139000' },
    { id: USER.zhou, name: '周舟', role: 'USER' as const, phone: '+8613600136000' },
    { id: USER.admin, name: '校园管理员', role: 'ADMIN' as const, phone: '+8613700137000' },
  ];
  for (const user of users) {
    await prisma.user.upsert({
      where: { id: user.id },
      update: {
        displayName: user.name,
        role: user.role,
        schoolId: SCHOOL_ID,
        schoolName: '江州大学(试点)',
        campusName: '主校区',
        status: 'ACTIVE',
        phoneHash: hashPhone(user.phone),
        phoneCiphertext: encryptPhone(user.phone),
        phoneKeyVersion: 1,
        passwordHash: hashPassword('12345678'),
      },
      create: {
        id: user.id,
        schoolId: SCHOOL_ID,
        displayName: user.name,
        role: user.role,
        schoolName: '江州大学(试点)',
        campusName: '主校区',
        status: 'ACTIVE',
        phoneHash: hashPhone(user.phone),
        phoneCiphertext: encryptPhone(user.phone),
        phoneKeyVersion: 1,
        passwordHash: hashPassword('12345678'),
      },
    });
  }

  const trips = [
    {
      id: TRIP.eastStation,
      ownerId: USER.chen,
      pickupPointId: PICKUP.east,
      destinationId: DEST.eastStation,
      destinationName: '江州东站',
      destinationDetail: '东广场进站口',
      date: d1,
      start: '11:00',
      end: '11:45',
      latest: '14:20',
      capacity: 3,
      luggage: 'NORMAL' as const,
      fare: 4800,
      note: '高铁 14:20，提前到站取票。',
      members: [USER.chen, USER.shen],
    },
    {
      id: TRIP.airport,
      ownerId: USER.zhou,
      pickupPointId: PICKUP.north,
      destinationId: DEST.airport,
      destinationName: '江州机场',
      destinationDetail: 'T2 航站楼',
      date: d1,
      start: '15:30',
      end: '16:15',
      latest: '19:05',
      capacity: 3,
      luggage: 'LARGE' as const,
      fare: 9600,
      note: '航班 19:05，行李比较多。',
      members: [USER.zhou, USER.shen],
    },
    {
      id: TRIP.hospital,
      ownerId: USER.shen,
      pickupPointId: PICKUP.west,
      destinationId: DEST.hospital,
      destinationName: '市人民医院',
      destinationDetail: '门诊楼正门',
      date: d2,
      start: '08:00',
      end: '09:00',
      latest: '09:30',
      capacity: 2,
      luggage: 'NONE' as const,
      fare: 2600,
      note: '早高峰，尽量 8 点前出发。',
      members: [USER.shen],
    },
    {
      id: TRIP.westStation,
      ownerId: USER.chen,
      pickupPointId: PICKUP.west,
      destinationId: null,
      destinationName: '江州西站',
      destinationDetail: '西广场落客区',
      date: d3,
      start: '18:00',
      end: '18:50',
      latest: '21:10',
      capacity: 4,
      luggage: 'NORMAL' as const,
      fare: null,
      note: '目的地为手动输入，未收录到建议地点。',
      members: [USER.chen, USER.zhou, USER.shen],
    },
    {
      id: TRIP.mallToday,
      ownerId: USER.zhou,
      pickupPointId: PICKUP.south,
      destinationId: DEST.mall,
      destinationName: '万象城',
      destinationDetail: '南门入口',
      date: today,
      start: '22:30',
      end: '23:15',
      latest: '23:30',
      capacity: 2,
      luggage: 'NONE' as const,
      fare: 2200,
      note: '今晚去万象城，走南门。',
      members: [USER.zhou],
    },
  ];

  for (const trip of trips) {
    const windowStart = at(trip.date, trip.start);
    const windowEnd = at(trip.date, trip.end);
    const fields = {
      ownerId: trip.ownerId,
      schoolId: SCHOOL_ID,
      pickupPointId: trip.pickupPointId,
      destinationId: trip.destinationId,
      destinationName: trip.destinationName,
      destinationDetail: trip.destinationDetail,
      destinationNormalized: normalize(trip.destinationName),
      travelDate: new Date(`${trip.date}T00:00:00+08:00`),
      windowStart,
      windowEnd,
      latestArrival: at(trip.date, trip.latest),
      capacity: trip.capacity,
      acceptedCount: trip.members.length,
      luggage: trip.luggage,
      fareEstimateCents: trip.fare,
      note: trip.note,
      status: 'RECRUITING' as const,
      version: 1,
      expiresAt: new Date(windowEnd.getTime() + 2 * 60 * 60 * 1000),
    };
    await prisma.trip.upsert({
      where: { id: trip.id },
      update: fields,
      create: { id: trip.id, ...fields },
    });

    for (const userId of trip.members) {
      await prisma.tripMember.upsert({
        where: { tripId_userId: { tripId: trip.id, userId } },
        update: { role: userId === trip.ownerId ? 'OWNER' : 'MEMBER', state: 'ACTIVE', leftAt: null },
        create: {
          tripId: trip.id,
          userId,
          role: userId === trip.ownerId ? 'OWNER' : 'MEMBER',
          state: 'ACTIVE',
        },
      });
    }
    await prisma.tripMember.deleteMany({
      where: { tripId: trip.id, userId: { notIn: [...trip.members] } },
    });

    const activeCount = await prisma.tripMember.count({
      where: { tripId: trip.id, state: 'ACTIVE' },
    });
    await prisma.trip.update({
      where: { id: trip.id },
      data: { acceptedCount: Math.max(1, activeCount) },
    });
  }

  const requests = [
    { id: REQUEST.r1, tripId: TRIP.eastStation, applicantId: USER.shen, message: '同去东站，10:55 到东门。', status: 'PENDING' as const },
    { id: REQUEST.r2, tripId: TRIP.eastStation, applicantId: USER.zhou, message: '带一个 24 寸箱子，可以吗？', status: 'PENDING' as const },
    { id: REQUEST.r3, tripId: TRIP.airport, applicantId: USER.chen, message: 'T2 航班，时间合适。', status: 'PENDING' as const },
    { id: REQUEST.r4, tripId: TRIP.hospital, applicantId: USER.zhou, message: '临时不需要了。', status: 'WITHDRAWN' as const },
  ];
  for (const request of requests) {
    await prisma.joinRequest.upsert({
      where: { id: request.id },
      update: { message: request.message, status: request.status },
      create: request,
    });
  }

  console.log('Seed 完成:', {
    school: SCHOOL_ID,
    trips: trips.length,
    users: users.length,
    requests: requests.length,
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });