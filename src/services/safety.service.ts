import type {
  ActivityType,
  EmergencyContact,
  EmergencyContactRelationship,
  SafetySession,
  SafetySessionStatus,
} from '@prisma/client';
import {
  buildSosPushBody,
  buildWhatsAppEmergencyMessage,
  buildWhatsAppUrl,
  buildWorkoutCompletedSms,
  buildWorkoutStartedSms,
  MAX_EMERGENCY_CONTACTS,
} from '../constants/safety';
import { phoneLookupVariants } from '../lib/phone';
import { prisma } from '../lib/prisma';
import type {
  CreateEmergencyContactInput,
  CreateSafetySessionInput,
  SosInput,
  UpdateEmergencyContactInput,
} from '../schemas/safety.schema';
import { sendPushToUser } from './push.service';
import { sendSmsToMany, type SafetySmsVariables } from './sms.service';

const SERVER_SMS_ENABLED = process.env.SAFETY_SMS_ENABLED === 'true';

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return phone.startsWith('+') ? phone : `+${digits}`;
}

function formatContact(contact: EmergencyContact) {
  return {
    id: contact.id,
    name: contact.name,
    relationship: contact.relationship,
    phoneNumber: contact.phoneNumber,
    createdAt: contact.createdAt.toISOString(),
  };
}

function formatSession(session: SafetySession, guardianIds: string[]) {
  return {
    id: session.id,
    workoutId: session.workoutId,
    liveSharingEnabled: session.liveSharingEnabled,
    checkinInterval: session.checkinInterval,
    guardianIds,
    startedAt: session.startedAt.toISOString(),
  };
}

function historyStatus(session: SafetySession): 'safe' | 'emergency' | 'cancelled' {
  if (session.status === 'emergency' || session.sosTriggered) return 'emergency';
  if (session.status === 'cancelled') return 'cancelled';
  return 'safe';
}

async function getUserDisplayName(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { displayName: true, name: true },
  });
  return user?.displayName?.trim() || user?.name?.trim() || 'MoveSave user';
}

async function loadSessionForUser(userId: string, sessionId: string) {
  const session = await prisma.safetySession.findFirst({
    where: { id: sessionId, userId },
    include: {
      guardians: { include: { contact: true } },
    },
  });
  if (!session) throw new Error('Safety session not found');
  return session;
}

async function notifyGuardianMoveSaveUsers(
  phoneNumbers: string[],
  title: string,
  body: string,
  data?: Record<string, string>
) {
  const notified = new Set<string>();
  for (const phone of phoneNumbers) {
    const variants = phoneLookupVariants(phone);
    const users = await prisma.user.findMany({
      where: { phone: { in: variants } },
      select: { id: true },
    });
    for (const user of users) {
      if (notified.has(user.id)) continue;
      notified.add(user.id);
      await sendPushToUser({ userId: user.id, title, body, data }).catch(() => {});
    }
  }
}

async function dispatchToGuardians(options: {
  userId: string;
  sessionId?: string;
  messageType: string;
  guardians: { phoneNumber: string }[];
  smsMessage: string;
  smsVariables?: SafetySmsVariables;
  pushTitle: string;
  pushBody: string;
  pushData?: Record<string, string>;
  sendSms?: boolean;
}) {
  const phones = options.guardians.map((g) => g.phoneNumber);

  if (options.sendSms && SERVER_SMS_ENABLED) {
    const sms = await sendSmsToMany(phones, options.smsMessage, options.smsVariables);
    for (let i = 0; i < phones.length; i++) {
      const result = sms.results[i];
      if (!result) continue;
      console.log(
        `[SafetySMS] ${options.messageType} → ${phones[i].slice(0, 4)}**** ok=${result.ok}`,
        result.ok ? '' : result.reason
      );
    }
  }

  await notifyGuardianMoveSaveUsers(phones, options.pushTitle, options.pushBody, options.pushData);
}

type SosGuardianContact = {
  id: string;
  name: string;
  phoneNumber: string;
  relationship: string;
  whatsappUrl: string;
};

export type SosActivationResult = {
  sosTriggered: true;
  sessionId: string;
  whatsappMessage: string;
  locationUrl: string | null;
  guardians: SosGuardianContact[];
};

function buildSosActivationResult(
  sessionId: string,
  guardians: EmergencyContact[],
  latitude?: number,
  longitude?: number
): SosActivationResult {
  const locationUrl =
    latitude != null && longitude != null
      ? `https://maps.google.com/?q=${latitude},${longitude}`
      : null;
  const whatsappMessage = buildWhatsAppEmergencyMessage(latitude, longitude);

  return {
    sosTriggered: true,
    sessionId,
    whatsappMessage,
    locationUrl,
    guardians: guardians.map((g) => ({
      id: g.id,
      name: g.name,
      phoneNumber: g.phoneNumber,
      relationship: g.relationship,
      whatsappUrl: buildWhatsAppUrl(g.phoneNumber, whatsappMessage),
    })),
  };
}

export async function listEmergencyContacts(userId: string) {
  const contacts = await prisma.emergencyContact.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  });
  return { contacts: contacts.map(formatContact) };
}

export async function createEmergencyContact(userId: string, input: CreateEmergencyContactInput) {
  const count = await prisma.emergencyContact.count({ where: { userId } });
  if (count >= MAX_EMERGENCY_CONTACTS) {
    throw new Error('Maximum 5 emergency contacts allowed');
  }

  const created = await prisma.emergencyContact.create({
    data: {
      userId,
      name: input.name.trim(),
      relationship: input.relationship as EmergencyContactRelationship,
      phoneNumber: normalizePhone(input.phoneNumber),
    },
  });
  return formatContact(created);
}

export async function updateEmergencyContact(
  userId: string,
  contactId: string,
  input: UpdateEmergencyContactInput
) {
  const existing = await prisma.emergencyContact.findFirst({
    where: { id: contactId, userId },
  });
  if (!existing) throw new Error('Contact not found');

  const updated = await prisma.emergencyContact.update({
    where: { id: contactId },
    data: {
      name: input.name.trim(),
      relationship: input.relationship as EmergencyContactRelationship,
      phoneNumber: normalizePhone(input.phoneNumber),
    },
  });
  return formatContact(updated);
}

export async function deleteEmergencyContact(userId: string, contactId: string) {
  const existing = await prisma.emergencyContact.findFirst({
    where: { id: contactId, userId },
  });
  if (!existing) throw new Error('Contact not found');
  await prisma.emergencyContact.delete({ where: { id: contactId } });
}

export async function createSafetySession(userId: string, input: CreateSafetySessionInput) {
  const existing = await prisma.safetySession.findUnique({
    where: { userId_workoutId: { userId, workoutId: input.workoutId } },
    include: { guardians: true },
  });
  if (existing) {
    return formatSession(
      existing,
      existing.guardians.map((g) => g.contactId)
    );
  }

  if (input.guardianIds.length) {
    const owned = await prisma.emergencyContact.count({
      where: { userId, id: { in: input.guardianIds } },
    });
    if (owned !== input.guardianIds.length) {
      throw new Error('Guardian contact not found');
    }
  }

  const session = await prisma.safetySession.create({
    data: {
      userId,
      workoutId: input.workoutId,
      workoutType: input.workoutType as ActivityType,
      liveSharingEnabled: input.liveSharingEnabled,
      checkinInterval: input.checkinInterval,
      guardians: {
        create: input.guardianIds.map((contactId) => ({ contactId })),
      },
    },
    include: { guardians: true },
  });

  if (input.liveSharingEnabled && session.guardians.length) {
    const userName = await getUserDisplayName(userId);
    const guardians = await prisma.emergencyContact.findMany({
      where: { id: { in: session.guardians.map((g) => g.contactId) } },
    });
    await dispatchToGuardians({
      userId,
      sessionId: session.id,
      messageType: 'workout_started',
      guardians,
      smsMessage: buildWorkoutStartedSms(userName),
      smsVariables: { userName },
      pushTitle: 'Workout Started',
      pushBody: `${userName} started a workout with MoveSave Safety enabled.`,
      pushData: { type: 'safety_workout_started', sessionId: session.id },
    });
  }

  return formatSession(
    session,
    session.guardians.map((g) => g.contactId)
  );
}

export async function recordSafetyCheckIn(userId: string, sessionId: string, status: 'safe') {
  const session = await loadSessionForUser(userId, sessionId);
  if (session.status !== 'active') return;

  await prisma.$transaction([
    prisma.safetyCheckIn.create({
      data: { sessionId, status },
    }),
    prisma.safetySession.update({
      where: { id: sessionId },
      data: { checkinsPassed: { increment: 1 } },
    }),
  ]);
}

export async function triggerSos(
  userId: string,
  sessionId: string,
  input: SosInput
): Promise<SosActivationResult> {
  const session = await loadSessionForUser(userId, sessionId);
  const guardians = session.guardians.map((g) => g.contact);
  if (!guardians.length) {
    throw new Error('No guardians configured for SOS');
  }

  const lat = input.latitude;
  const lng = input.longitude;

  if (session.sosTriggered) {
    return buildSosActivationResult(sessionId, guardians, lat, lng);
  }

  await dispatchToGuardians({
    userId,
    sessionId,
    messageType: 'sos',
    guardians,
    smsMessage: '',
    pushTitle: 'Emergency Alert',
    pushBody: buildSosPushBody(),
    pushData: { type: 'safety_sos', sessionId },
    sendSms: false,
  });

  await prisma.safetySession.update({
    where: { id: sessionId },
    data: {
      sosTriggered: true,
      status: 'emergency' satisfies SafetySessionStatus,
    },
  });

  return buildSosActivationResult(sessionId, guardians, lat, lng);
}

export async function cancelSos(userId: string, sessionId: string) {
  const session = await loadSessionForUser(userId, sessionId);
  if (!session.sosTriggered && session.status !== 'emergency') {
    throw new Error('SOS is not active');
  }

  const userName = await getUserDisplayName(userId);
  const guardians = session.guardians.map((g) => g.contact);
  await dispatchToGuardians({
    userId,
    sessionId,
    messageType: 'sos_cancelled',
    guardians,
    smsMessage: `${userName} cancelled the emergency SOS and is safe.`,
    pushTitle: 'SOS Cancelled',
    pushBody: `${userName} cancelled SOS and is safe.`,
    pushData: { type: 'safety_sos_cancelled', sessionId },
  });

  await prisma.safetySession.update({
    where: { id: sessionId },
    data: { status: 'cancelled', endedAt: session.endedAt ?? new Date() },
  });
}

export async function completeSafetySession(userId: string, sessionId: string) {
  const session = await loadSessionForUser(userId, sessionId);
  if (session.endedAt) return;

  const finalStatus: SafetySessionStatus =
    session.sosTriggered || session.status === 'emergency'
      ? 'emergency'
      : session.status === 'cancelled'
        ? 'cancelled'
        : 'safe';

  await prisma.safetySession.update({
    where: { id: sessionId },
    data: {
      status: finalStatus,
      endedAt: new Date(),
    },
  });

  if (session.liveSharingEnabled && session.guardians.length && finalStatus === 'safe') {
    const userName = await getUserDisplayName(userId);
    const guardians = session.guardians.map((g) => g.contact);
    await dispatchToGuardians({
      userId,
      sessionId,
      messageType: 'workout_completed',
      guardians,
      smsMessage: buildWorkoutCompletedSms(userName),
      pushTitle: 'Workout Completed',
      pushBody: buildWorkoutCompletedSms(userName),
      pushData: { type: 'safety_workout_completed', sessionId },
    });
  }
}

export async function getSafetyHistory(userId: string) {
  const sessions = await prisma.safetySession.findMany({
    where: { userId, endedAt: { not: null } },
    orderBy: { startedAt: 'desc' },
    take: 100,
  });

  return {
    items: sessions.map((s) => ({
      id: s.id,
      workoutType: s.workoutType,
      startedAt: s.startedAt.toISOString(),
      liveSharingEnabled: s.liveSharingEnabled,
      checkInsPassed: s.checkinsPassed,
      sosTriggered: s.sosTriggered,
      status: historyStatus(s),
    })),
  };
}
