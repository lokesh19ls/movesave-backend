import express from 'express';
import cors from 'cors';
import activitiesRoutes from './routes/activities.routes';
import authRoutes from './routes/auth.routes';
import communityRoutes from './routes/community.routes';
import pushRoutes from './routes/push.routes';
import wearableRoutes from './routes/wearable.routes';
import aiRoutes from './routes/ai.routes';
import usersRoutes from './routes/users.routes';
import adminRoutes from './routes/admin.routes';
import xpRoutes from './routes/xp.routes';
import chestRoutes from './routes/chest.routes';
import safetyRoutes from './routes/safety.routes';
import moveAiRoutes from './routes/moveai.routes';

const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/auth', authRoutes);
app.use('/users', usersRoutes);
app.use('/activities', activitiesRoutes);
app.use('/community', communityRoutes);
app.use('/push', pushRoutes);
app.use('/wearables', wearableRoutes);
app.use('/ai', aiRoutes);
app.use('/admin', adminRoutes);
app.use('/xp', xpRoutes);
app.use('/chests', chestRoutes);
app.use('/safety', safetyRoutes);
app.use('/moveai', moveAiRoutes);

export default app;
