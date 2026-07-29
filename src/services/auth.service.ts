import bcrypt from 'bcrypt';
import { prisma } from '../lib/prisma';
import { phoneLookupVariants } from '../lib/phone';
import { signToken } from '../lib/jwt';
import { awardDailyLoginXp } from './xp.service';
import type { RegisterInput, LoginInput } from '../schemas/auth.schema';

const SALT_ROUNDS = 10;

export async function register(input: RegisterInput) {
  const existingByUserId = await prisma.user.findUnique({ where: { userId: input.userId } });
  if (existingByUserId) {
    throw new Error('userId is not available');
  }
  const existingByEmail = await prisma.user.findUnique({ where: { email: input.email } });
  if (existingByEmail) {
    throw new Error('Email already registered');
  }
  const existingByPhone = await prisma.user.findUnique({ where: { phone: input.phone } });
  if (existingByPhone) {
    throw new Error('Phone already registered');
  }
  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  const displayName = input.name ?? input.userId;
  const hasBike = input.hasBike ?? (input.vehicleType === 'bike');
  const hasCar = input.hasCar ?? (input.vehicleType === 'car');
  const user = await prisma.user.create({
    data: {
      userId: input.userId,
      email: input.email.toLowerCase(),
      phone: input.phone,
      passwordHash,
      name: input.name,
      displayName,
      hasBike: hasBike ?? undefined,
      hasCar: hasCar ?? undefined,
    },
    select: {
      id: true,
      userId: true,
      email: true,
      phone: true,
      name: true,
      displayName: true,
      hasBike: true,
      hasCar: true,
      avatarUpdatedAt: true,
    },
  });
  const token = signToken({ userId: user.id, email: user.email });
  return {
    token,
    user: {
      id: user.id,
      userId: user.userId,
      email: user.email,
      phone: user.phone,
      name: user.name,
      displayName: user.displayName,
      hasBike: user.hasBike,
      hasCar: user.hasCar,
      avatarUpdatedAt: user.avatarUpdatedAt,
    },
  };
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      userId: true,
      email: true,
      phone: true,
      name: true,
      displayName: true,
      hasBike: true,
      hasCar: true,
      passwordHash: true,
      avatarUpdatedAt: true,
      avatarData: true,
    },
  });
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new Error('Invalid email or password');
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });
  awardDailyLoginXp(user.id).catch(() => {});
  const token = signToken({ userId: user.id, email: user.email });
  return {
    token,
    user: {
      id: user.id,
      userId: user.userId,
      email: user.email,
      phone: user.phone,
      name: user.name,
      displayName: user.displayName,
      hasBike: user.hasBike,
      hasCar: user.hasCar,
      avatarUpdatedAt: user.avatarData ? user.avatarUpdatedAt : null,
    },
  };
}

export async function getUserByPhone(phone: string) {
  const variants = phoneLookupVariants(phone);
  return prisma.user.findFirst({
    where: { phone: { in: variants } },
    select: { id: true, phone: true },
  });
}

export async function resetPasswordByPhone(phone: string, newPassword: string) {
  const existing = await getUserByPhone(phone);
  if (!existing) {
    throw new Error('User not found');
  }
  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await prisma.user.update({
    where: { id: existing.id },
    data: { passwordHash },
  });
}
