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

/** Send a push notification to a user via OneSignal. */
export async function sendPushToUser(options: SendNotificationOptions): Promise<boolean> {
  if (!ONESIGNAL_APP_ID || !ONESIGNAL_REST_API_KEY) {
    console.warn('OneSignal not configured: ONESIGNAL_APP_ID and ONESIGNAL_REST_API_KEY required');
    return false;
  }
  const user = await prisma.user.findUnique({
    where: { id: options.userId },
    select: { pushPlayerIds: true },
  });
  if (!user?.pushPlayerIds?.length) {
    return false;
  }
  const body = {
    app_id: ONESIGNAL_APP_ID,
    include_subscription_ids: user.pushPlayerIds,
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
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error('OneSignal API error:', res.status, text);
    return false;
  }
  const json = (await res.json()) as { id?: string };
  return !!json.id;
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

/** Notify user when they start an exercise. */
export async function notifyActivityStart(userId: string): Promise<boolean> {
  return sendPushToUser({
    userId,
    title: "Let's go! 💪",
    body: "You've got this! Time to move.",
    data: { type: 'activity_start' },
  });
}

/** Notify user when they background the app during exercise (progress so far). */
export async function notifyActivityProgress(
  userId: string,
  opts: { distanceKm: number; durationMin: number; type?: string }
): Promise<boolean> {
  const dist = opts.distanceKm.toFixed(1);
  const mins = opts.durationMin;
  const timeStr = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins} min`;
  return sendPushToUser({
    userId,
    title: `${dist} km in ${timeStr}! 🏃`,
    body: "Great progress! Tap to continue your workout.",
    data: {
      type: 'activity_progress',
      distanceKm: opts.distanceKm.toString(),
      durationMin: opts.durationMin.toString(),
    },
  });
}

/** Notify user when they complete an exercise with money saved. */
export async function notifyActivityComplete(
  userId: string,
  opts: { moneySaved: number; distanceKm: number; type?: string }
): Promise<boolean> {
  const amount = opts.moneySaved.toFixed(2);
  return sendPushToUser({
    userId,
    title: 'Workout complete! 🎉',
    body: `You saved ${CURRENCY}${amount} today. Amazing work!`,
    data: {
      type: 'activity_complete',
      moneySaved: opts.moneySaved.toString(),
      distanceKm: opts.distanceKm.toString(),
    },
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
    const body = {
      app_id: ONESIGNAL_APP_ID,
      include_subscription_ids: user.pushPlayerIds,
      headings: { en: 'Daily summary 🌟' },
      contents: { en: `Today you saved ${CURRENCY}${amount}! Keep it up!` },
    };
    const res = await fetch('https://api.onesignal.com/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Key ${ONESIGNAL_REST_API_KEY}`,
      },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const json = (await res.json()) as { id?: string };
      if (json.id) sent++;
    }
  }
  return { sent };
}
