import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { MOTIVATIONAL_MESSAGES } from '../constants/motivational-messages';

const ONESIGNAL_APP_ID = process.env.ONESIGNAL_APP_ID;
const ONESIGNAL_REST_API_KEY = process.env.ONESIGNAL_REST_API_KEY;
const MAX_PLAYER_IDS_PER_USER = 5;

/** Register a OneSignal player/subscription ID for push notifications. */
export async function registerPlayerId(userId: string, playerId: string): Promise<void> {
  if (!playerId?.trim()) {
    throw new Error('playerId is required');
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { pushPlayerIds: true },
  });
  if (!user) {
    throw new Error('User not found');
  }
  const ids = [...new Set([...user.pushPlayerIds, playerId.trim()])].slice(
    0,
    MAX_PLAYER_IDS_PER_USER
  );
  await prisma.user.update({
    where: { id: userId },
    data: { pushPlayerIds: ids },
  });
}

/** Unregister a player ID (e.g. on logout). */
export async function unregisterPlayerId(userId: string, playerId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { pushPlayerIds: true },
  });
  if (!user) return;
  const ids = user.pushPlayerIds.filter((id) => id !== playerId.trim());
  await prisma.user.update({
    where: { id: userId },
    data: { pushPlayerIds: ids },
  });
}

export interface SendNotificationOptions {
  userId: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

async function saveNotificationRecord(options: {
  userId: string;
  title: string;
  body: string;
  delivered: boolean;
  type?: string;
}) {
  await prisma.notification.create({
    data: {
      userId: options.userId,
      title: options.title,
      body: options.body,
      delivered: options.delivered,
      type: options.type,
    },
  });
}

async function sendPushToSubscriptionIds(options: {
  subscriptionIds: string[];
  title: string;
  body: string;
  data?: Record<string, string>;
}): Promise<boolean> {
  if (!ONESIGNAL_APP_ID || !ONESIGNAL_REST_API_KEY) {
    console.warn('OneSignal not configured: ONESIGNAL_APP_ID and ONESIGNAL_REST_API_KEY required');
    return false;
  }
  if (!options.subscriptionIds.length) return false;
  const payload = {
    app_id: ONESIGNAL_APP_ID,
    include_subscription_ids: options.subscriptionIds,
    headings: { en: options.title },
    contents: { en: options.body },
    ...(options.data && { data: options.data }),
  };
  const res = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Key ${ONESIGNAL_REST_API_KEY}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error('OneSignal API error:', res.status, text);
    return false;
  }
  const json = (await res.json()) as { id?: string };
  return !!json.id;
}

/** Send a push notification to a user via OneSignal. */
export async function sendPushToUser(options: SendNotificationOptions): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: options.userId },
    select: { pushPlayerIds: true },
  });
  const delivered = await sendPushToSubscriptionIds({
    subscriptionIds: user?.pushPlayerIds ?? [],
    title: options.title,
    body: options.body,
    data: options.data,
  });
  await saveNotificationRecord({
    userId: options.userId,
    title: options.title,
    body: options.body,
    delivered,
    type: options.data?.type,
  });
  return delivered;
}

/** Pick a motivational message based on date and slot for variety (deterministic per day/slot). */
function pickMotivationalMessage(dateSlot: string): string {
  let hash = 0;
  for (let i = 0; i < dateSlot.length; i++) {
    hash = (hash << 5) - hash + dateSlot.charCodeAt(i);
    hash = hash & hash;
  }
  const idx = Math.abs(hash) % MOTIVATIONAL_MESSAGES.length;
  return MOTIVATIONAL_MESSAGES[idx];
}

/** Send daily motivational push to all users with registered devices. */
export async function sendDailyMotivationToAll(): Promise<{ sent: boolean; count: number }> {
  if (!ONESIGNAL_APP_ID || !ONESIGNAL_REST_API_KEY) {
    console.warn('OneSignal not configured, skipping daily motivation');
    return { sent: false, count: 0 };
  }
  const users = await prisma.user.findMany({
    where: { pushPlayerIds: { isEmpty: false } },
    select: { pushPlayerIds: true },
  });
  const allIds = users.flatMap((u) => u.pushPlayerIds).filter(Boolean);
  if (allIds.length === 0) {
    return { sent: false, count: 0 };
  }
  const now = new Date();
  const dateSlot = `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}-${now.getUTCHours()}`;
  const message = pickMotivationalMessage(dateSlot);
  const body = {
    app_id: ONESIGNAL_APP_ID,
    include_subscription_ids: allIds,
    headings: { en: 'Time to move! 🏃' },
    contents: { en: message },
  };
  const res = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Key ${ONESIGNAL_REST_API_KEY}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error('OneSignal daily motivation error:', res.status, text);
    return { sent: false, count: 0 };
  }
  const json = (await res.json()) as { id?: string };
  return { sent: !!json.id, count: allIds.length };
}

const CURRENCY = process.env.CURRENCY_SYMBOL ?? '₹';

export type WorkoutPushKind = 'start' | 'progress' | 'complete';

/**
 * Reserves a one-time send slot for this user + workout session + kind.
 * @returns true if the caller should send the push; false if this kind was already sent for the session.
 */
export async function acquireWorkoutPushSlot(
  userId: string,
  sessionId: string,
  kind: WorkoutPushKind
): Promise<boolean> {
  const now = new Date();
  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.workoutPushSession.findUnique({
        where: { userId_sessionId: { userId, sessionId } },
      });

      if (!existing) {
        await tx.workoutPushSession.create({
          data: {
            userId,
            sessionId,
            ...(kind === 'start'
              ? { startSentAt: now }
              : kind === 'progress'
                ? { progressSentAt: now }
                : { completeSentAt: now }),
          },
        });
        return true;
      }

      if (kind === 'start' && existing.startSentAt) return false;
      if (kind === 'progress' && existing.progressSentAt) return false;
      if (kind === 'complete' && existing.completeSentAt) return false;

      await tx.workoutPushSession.update({
        where: { userId_sessionId: { userId, sessionId } },
        data:
          kind === 'start'
            ? { startSentAt: now }
            : kind === 'progress'
              ? { progressSentAt: now }
              : { completeSentAt: now },
      });
      return true;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}

export interface NotifyActivityResult {
  delivered: boolean;
  skipped?: boolean;
}

/** Notify user when they start an exercise (deduped per workout session). */
export async function notifyActivityStart(
  userId: string,
  sessionId: string
): Promise<NotifyActivityResult> {
  const shouldSend = await acquireWorkoutPushSlot(userId, sessionId, 'start');
  if (!shouldSend) {
    return { delivered: false, skipped: true };
  }
  const delivered = await sendPushToUser({
    userId,
    title: "Let's go! 💪",
    body: "You've got this! Time to move.",
    data: { type: 'activity_start', sessionId },
  });
  return { delivered };
}

/** Notify user when they background the app during exercise (progress so far); deduped per session. */
export async function notifyActivityProgress(
  userId: string,
  sessionId: string,
  opts: { distanceKm: number; durationMin: number; type?: string }
): Promise<NotifyActivityResult> {
  const shouldSend = await acquireWorkoutPushSlot(userId, sessionId, 'progress');
  if (!shouldSend) {
    return { delivered: false, skipped: true };
  }
  const dist = opts.distanceKm.toFixed(1);
  const mins = opts.durationMin;
  const timeStr = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins} min`;
  const delivered = await sendPushToUser({
    userId,
    title: `${dist} km in ${timeStr}! 🏃`,
    body: "Great progress! Tap to continue your workout.",
    data: {
      type: 'activity_progress',
      sessionId,
      distanceKm: opts.distanceKm.toString(),
      durationMin: opts.durationMin.toString(),
    },
  });
  return { delivered };
}

/**
 * Notify user when they complete an exercise with money saved.
 * Completion push is deduped per `workoutSessionId` (must match start/progress/track for the same workout).
 */
export async function notifyActivityComplete(
  userId: string,
  opts: { moneySaved: number; distanceKm: number; type?: string },
  workoutSessionId: string
): Promise<NotifyActivityResult> {
  const shouldSend = await acquireWorkoutPushSlot(userId, workoutSessionId, 'complete');
  if (!shouldSend) {
    return { delivered: false, skipped: true };
  }
  const amount = opts.moneySaved.toFixed(2);
  const delivered = await sendPushToUser({
    userId,
    title: 'Workout complete! 🎉',
    body: `You saved ${CURRENCY}${amount} today. Amazing work!`,
    data: {
      type: 'activity_complete',
      workoutSessionId,
      moneySaved: opts.moneySaved.toString(),
      distanceKm: opts.distanceKm.toString(),
    },
  });
  return { delivered };
}

/** Notify user when they complete a challenge. */
export async function notifyChallengeComplete(
  userId: string,
  challengeTitle: string
): Promise<boolean> {
  return sendPushToUser({
    userId,
    title: 'Challenge completed! 🎉',
    body: `${challengeTitle} – Awesome! New challenges await.`,
    data: { type: 'challenge_complete' },
  });
}

/** Send end-of-day savings summary to each user. */
export async function sendDailySavingsSummary(): Promise<{ sent: number }> {
  if (!ONESIGNAL_APP_ID || !ONESIGNAL_REST_API_KEY) {
    return { sent: 0 };
  }
  const users = await prisma.user.findMany({
    where: { pushPlayerIds: { isEmpty: false } },
    select: { id: true, pushPlayerIds: true },
  });
  const tz = process.env.CRON_TIMEZONE ?? 'Asia/Kolkata';
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-CA', { timeZone: tz });
  const offset = tz === 'Asia/Kolkata' ? '+05:30' : tz === 'UTC' ? 'Z' : '+00:00';
  const startOfDay = new Date(`${dateStr}T00:00:00${offset}`);
  const endOfDay = new Date(`${dateStr}T23:59:59.999${offset}`);

  let sent = 0;
  for (const user of users) {
    const todayActivities = await prisma.activity.findMany({
      where: {
        userId: user.id,
        createdAt: { gte: startOfDay, lte: endOfDay },
      },
      select: { moneySaved: true },
    });
    const total = todayActivities.reduce((sum, a) => sum + a.moneySaved, 0);
    if (total <= 0 || !user.pushPlayerIds.length) continue;

    const amount = total.toFixed(2);
    const ok = await sendPushToUser({
      userId: user.id,
      title: 'Daily summary 🌟',
      body: `Today you saved ${CURRENCY}${amount}! Keep it up!`,
      data: { type: 'daily_summary' },
    });
    if (ok) sent++;
  }
  return { sent };
}

export interface WorkoutReminderSettings {
  enabled: boolean;
  time: string | null;
}

export async function setWorkoutReminder(
  userId: string,
  settings: WorkoutReminderSettings
): Promise<WorkoutReminderSettings> {
  if (settings.enabled && !settings.time) {
    throw new Error('Reminder time required when enabled');
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, workoutReminderEnabled: true, workoutReminderTime: true },
  });
  if (!user) throw new Error('User not found');

  const isTimeChanged =
    settings.enabled &&
    (user.workoutReminderEnabled !== true || user.workoutReminderTime !== settings.time);

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      workoutReminderEnabled: settings.enabled,
      workoutReminderTime: settings.enabled ? settings.time : null,
      // Reset sent marker when disabling or when user changes reminder time.
      workoutReminderLastSentDate: !settings.enabled || isTimeChanged ? null : undefined,
    },
    select: {
      workoutReminderEnabled: true,
      workoutReminderTime: true,
    },
  });
  return {
    enabled: updated.workoutReminderEnabled,
    time: updated.workoutReminderTime,
  };
}

export async function getWorkoutReminder(userId: string): Promise<WorkoutReminderSettings> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { workoutReminderEnabled: true, workoutReminderTime: true },
  });
  if (!user) throw new Error('User not found');
  return {
    enabled: user.workoutReminderEnabled,
    time: user.workoutReminderTime,
  };
}

function getDateAndTimeInTimezone(now: Date, timezone: string): { date: string; time: string } {
  const date = now.toLocaleDateString('en-CA', { timeZone: timezone });
  const time = now.toLocaleTimeString('en-GB', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  });
  return { date, time };
}

export async function sendScheduledWorkoutReminders(): Promise<{ sent: number; checked: number }> {
  if (!ONESIGNAL_APP_ID || !ONESIGNAL_REST_API_KEY) {
    return { sent: 0, checked: 0 };
  }

  const timezone = process.env.CRON_TIMEZONE ?? 'Asia/Kolkata';
  const now = new Date();
  const { date, time } = getDateAndTimeInTimezone(now, timezone);

  const users = await prisma.user.findMany({
    where: {
      workoutReminderEnabled: true,
      workoutReminderTime: time,
      pushPlayerIds: { isEmpty: false },
      OR: [{ workoutReminderLastSentDate: null }, { workoutReminderLastSentDate: { not: date } }],
    },
    select: { id: true, pushPlayerIds: true },
  });

  let sent = 0;
  for (const user of users) {
    const ok = await sendPushToUser({
      userId: user.id,
      title: 'Workout reminder ⏰',
      body: 'Time for your workout. Let us move!',
      data: { type: 'workout_reminder' },
    });
    if (ok) {
      sent += 1;
      await prisma.user.update({
        where: { id: user.id },
        data: { workoutReminderLastSentDate: date },
      });
    }
  }

  return { sent, checked: users.length };
}

export async function getNotificationsForUser(userId: string, limit = 50, offset = 0) {
  return prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(limit, 100),
    skip: Math.max(offset, 0),
  });
}
