import bcrypt from 'bcrypt';
import { prisma } from '../lib/prisma';
import { signAdminToken } from '../lib/admin-jwt';
import type { AdminChangePasswordInput, AdminLoginInput } from '../schemas/admin.schema';

const SALT_ROUNDS = 10;

export async function adminLogin(input: AdminLoginInput) {
  const admin = await prisma.admin.findUnique({
    where: { email: input.email.toLowerCase() },
  });
  if (!admin || !admin.isActive || !(await bcrypt.compare(input.password, admin.passwordHash))) {
    throw new Error('Invalid email or password');
  }
  const accessToken = signAdminToken({
    adminId: admin.id,
    email: admin.email,
    role: admin.role,
  });
  return {
    accessToken,
    token: accessToken,
    user: {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
    },
  };
}

export async function getAdminProfile(adminId: string) {
  const admin = await prisma.admin.findUnique({
    where: { id: adminId },
    select: { id: true, email: true, name: true, role: true, createdAt: true },
  });
  if (!admin) throw new Error('Admin not found');
  return admin;
}

export async function changeAdminPassword(adminId: string, input: AdminChangePasswordInput) {
  const admin = await prisma.admin.findUnique({ where: { id: adminId } });
  if (!admin) throw new Error('Admin not found');
  if (!(await bcrypt.compare(input.currentPassword, admin.passwordHash))) {
    throw new Error('Current password is incorrect');
  }
  const passwordHash = await bcrypt.hash(input.newPassword, SALT_ROUNDS);
  await prisma.admin.update({
    where: { id: adminId },
    data: { passwordHash },
  });
}

export async function listAdmins() {
  return prisma.admin.findMany({
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'asc' },
  });
}

export async function ensureDefaultAdmin() {
  const email = (process.env.ADMIN_EMAIL ?? 'admin@moveandsave.app').toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? 'admin123';
  const existing = await prisma.admin.findUnique({ where: { email } });
  if (existing) return existing;
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  return prisma.admin.create({
    data: {
      email,
      passwordHash,
      name: 'Super Admin',
      role: 'superadmin',
    },
  });
}
