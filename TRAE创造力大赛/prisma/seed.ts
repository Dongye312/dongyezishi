import path from 'node:path';
import { PrismaClient } from '@prisma/client';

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

function normalize(input: string): string {
  return input.toLowerCase().replace(/[\s\u3000]+/g, ' ').trim();
}

async function main(): Promise<void> {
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

  console.log('Seed 完成:', {
    school: SCHOOL_ID,
    pickupPoints: pickupPoints.length,
    destinations: destinations.length,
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