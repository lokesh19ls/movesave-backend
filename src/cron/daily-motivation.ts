import cron from 'node-cron';
import {
  sendDailyMotivationToAll,
  sendDailySavingsSummary,
  sendScheduledWorkoutReminders,
} from '../services/push.service';

const CRON_TIMEZONE = process.env.CRON_TIMEZONE ?? 'Asia/Kolkata';

/** Schedule daily motivational pushes at 6am and 9am. */
export function scheduleDailyMotivation(): void {
  const runJob = async () => {
    try {
      const { sent, count } = await sendDailyMotivationToAll();
      if (sent) {
        console.log(`[Daily motivation] Sent to ${count} device(s)`);
      }
    } catch (err) {
      console.error('[Daily motivation] Error:', err);
    }
  };

  cron.schedule('0 6 * * *', runJob, { timezone: CRON_TIMEZONE });
  cron.schedule('0 9 * * *', runJob, { timezone: CRON_TIMEZONE });
  console.log(`[Cron] Daily motivation scheduled at 6:00 and 9:00 (${CRON_TIMEZONE})`);
}

/** Schedule end-of-day savings summary at 9pm. */
export function scheduleDailySavingsSummary(): void {
  cron.schedule(
    '0 21 * * *',
    async () => {
      try {
        const { sent } = await sendDailySavingsSummary();
        if (sent > 0) {
          console.log(`[Daily savings] Sent summary to ${sent} user(s)`);
        }
      } catch (err) {
        console.error('[Daily savings] Error:', err);
      }
    },
    { timezone: CRON_TIMEZONE }
  );
  console.log(`[Cron] Daily savings summary scheduled at 21:00 (${CRON_TIMEZONE})`);
}

/** Schedule user-configured workout reminders every minute. */
export function scheduleWorkoutReminders(): void {
  cron.schedule(
    '* * * * *',
    async () => {
      try {
        const { sent, checked } = await sendScheduledWorkoutReminders();
        if (sent > 0) {
          console.log(`[Workout reminders] Sent ${sent}/${checked} reminder(s)`);
        }
      } catch (err) {
        console.error('[Workout reminders] Error:', err);
      }
    },
    { timezone: CRON_TIMEZONE }
  );
  console.log(`[Cron] Workout reminders scheduled every minute (${CRON_TIMEZONE})`);
}

