import app from './app';
import {
  scheduleDailyMotivation,
  scheduleDailySavingsSummary,
  scheduleWorkoutReminders,
} from './cron/daily-motivation';

const PORT = process.env.PORT ?? 3000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  scheduleDailyMotivation();
  scheduleDailySavingsSummary();
  scheduleWorkoutReminders();
});
