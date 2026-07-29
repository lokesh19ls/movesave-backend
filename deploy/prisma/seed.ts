import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('demo123', 10);

  const demoUser = await prisma.user.upsert({
    where: { email: 'demo@moveandsave.app' },
    update: { passwordHash, userId: 'demo', hasBike: true, phone: '+919900000001' },
    create: {
      userId: 'demo',
      email: 'demo@moveandsave.app',
      phone: '+919900000001',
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
    update: {
      passwordHash: testHash,
      userId: 'testboth',
      hasBike: true,
      hasCar: true,
      phone: '+919900000002',
    },
    create: {
      userId: 'testboth',
      email: 'testboth@example.com',
      phone: '+919900000002',
      passwordHash: testHash,
      name: 'Test Both User',
      displayName: 'Test Both',
      hasBike: true,
      hasCar: true,
    },
  });
  console.log('Seed test user (bike+car):', testUser.id, testUser.email);

  const testUser1 = await prisma.user.upsert({
    where: { email: 'test1@example.com' },
    update: { passwordHash: testHash, userId: 'test1', phone: '+919900000003' },
    create: {
      userId: 'test1',
      email: 'test1@example.com',
      phone: '+919900000003',
      passwordHash: testHash,
      name: 'Test User One',
      displayName: 'Test1',
    },
  });
  console.log('Seed test user:', testUser1.id, testUser1.email);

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
      title: 'Run 100 km this month',
      description: 'Double the distance – run 100 km',
      targetValue: 100,
      unit: 'km',
      type: 'distance' as const,
      periodStart: startOfMonth,
      periodEnd: endOfMonth,
    },
    {
      title: 'Run 200 km this month',
      description: 'Ultimate distance challenge for serious runners',
      targetValue: 200,
      unit: 'km',
      type: 'distance' as const,
      periodStart: startOfMonth,
      periodEnd: endOfMonth,
    },
    {
      title: 'Cycle 100 km this month',
      description: 'Pedal 100 km on your bike',
      targetValue: 100,
      unit: 'km',
      type: 'distance' as const,
      periodStart: startOfMonth,
      periodEnd: endOfMonth,
    },
    {
      title: 'Walk 30 km this month',
      description: 'Hit 30 km by walking',
      targetValue: 30,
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
      title: 'Save $50',
      description: 'Save $50 this month – every trip counts',
      targetValue: 50,
      unit: '$',
      type: 'moneySaved' as const,
      periodStart: startOfMonth,
      periodEnd: endOfMonth,
    },
    {
      title: 'Save $100',
      description: 'Go big – save $100 by going car-free',
      targetValue: 100,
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
    {
      title: '150K steps',
      description: 'Step it up – 150,000 steps',
      targetValue: 150000,
      unit: 'steps',
      type: 'steps' as const,
      periodStart: startOfMonth,
      periodEnd: endOfMonth,
    },
    {
      title: '200K steps',
      description: 'Mega step challenge – 200,000 steps',
      targetValue: 200000,
      unit: 'steps',
      type: 'steps' as const,
      periodStart: startOfMonth,
      periodEnd: endOfMonth,
    },
    {
      title: '50 km any activity',
      description: 'Cover 50 km by running, walking, or cycling',
      targetValue: 50,
      unit: 'km',
      type: 'distance' as const,
      periodStart: startOfMonth,
      periodEnd: endOfMonth,
    },
    {
      title: 'Hike 20 km',
      description: 'Complete 20 km of hiking this month',
      targetValue: 20,
      unit: 'km',
      type: 'distance' as const,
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

  const adminHash = await bcrypt.hash(process.env.ADMIN_PASSWORD ?? 'admin123', 10);
  const adminEmail = (process.env.ADMIN_EMAIL ?? 'admin@moveandsave.app').toLowerCase();
  await prisma.admin.upsert({
    where: { email: adminEmail },
    update: { passwordHash: adminHash, name: 'Super Admin', role: 'superadmin' },
    create: {
      email: adminEmail,
      passwordHash: adminHash,
      name: 'Super Admin',
      role: 'superadmin',
    },
  });
  console.log('Seed admin:', adminEmail);

  const feedbackCount = await prisma.feedback.count();
  if (feedbackCount === 0) {
    await prisma.feedback.createMany({
      data: [
        {
          userId: demoUser.id,
          rating: 5,
          message: 'Great app for tracking walks and savings!',
          isResolved: false,
        },
        {
          userId: testUser.id,
          rating: 4,
          message: 'Would love more challenge types.',
          isResolved: true,
        },
      ],
    });
    console.log('Seed feedback created');
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
