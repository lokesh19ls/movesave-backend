import app from './app';
import { ensureDefaultAdmin } from './services/admin-auth.service';
import {
  scheduleDailyMotivation,
  scheduleDailySavingsSummary,
  scheduleWorkoutReminders,
} from './cron/daily-motivation';

const PORT = process.env.PORT ?? 3000;

ensureDefaultAdmin()
  .then(() => {
    console.log('Admin account ready');
  })
  .catch((err) => {
    console.error('Failed to ensure default admin:', err);
  });

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  scheduleDailyMotivation();
  scheduleDailySavingsSummary();
  scheduleWorkoutReminders();
});
