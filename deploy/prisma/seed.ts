import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('demo123', 10);

  const demoUser = await prisma.user.upsert({
    where: { email: 'demo@moveandsave.app' },
    update: { passwordHash, userId: 'demo', hasBike: true },
    create: {
      userId: 'demo',
      email: 'demo@moveandsave.app',
      passwordHash,
      name: 'Demo User',
      displayName: 'Demo User',
      hasBike: true,
      heightCm: 170,
    },
  });
  console.log('Seed demo user:', demoUser.id, demoUser.email);

  const testHash = await bcrypt.hash('test123', 10);
  const testUser = await prisma.user.upsert({
    where: { email: 'testboth@example.com' },
    update: { passwordHash: testHash, userId: 'testboth', hasBike: true, hasCar: true },
    create: {
      userId: 'testboth',
      email: 'testboth@example.com',
      passwordHash: testHash,
      name: 'Test Both User',
      displayName: 'Test Both',
      hasBike: true,
      hasCar: true,
    },
  });
  console.log('Seed test user (bike+car):', testUser.id, testUser.email);

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  const challenges = [
    {
      title: 'Run 50 km this month',
      description: 'Cover 50 kilometers by running or jogging',
      targetValue: 50,
      unit: 'km',
      type: 'distance' as const,
      periodStart: startOfMonth,
      periodEnd: endOfMonth,
    },
    {
      title: 'Save $20',
      description: 'Save $20 by walking or cycling instead of driving',
      targetValue: 20,
      unit: '$',
      type: 'moneySaved' as const,
      periodStart: startOfMonth,
      periodEnd: endOfMonth,
    },
    {
      title: '100K steps',
      description: 'Walk 100,000 steps this month',
      targetValue: 100000,
      unit: 'steps',
      type: 'steps' as const,
      periodStart: startOfMonth,
      periodEnd: endOfMonth,
    },
  ];

  for (const c of challenges) {
    const existing = await prisma.challenge.findFirst({
      where: { title: c.title, periodStart: startOfMonth },
    });
    if (!existing) {
      await prisma.challenge.create({
        data: {
          title: c.title,
          description: c.description,
          targetValue: c.targetValue,
          unit: c.unit,
          type: c.type,
          periodStart: c.periodStart,
          periodEnd: c.periodEnd,
        },
      });
    }
  }

  console.log('Seed challenges created');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
