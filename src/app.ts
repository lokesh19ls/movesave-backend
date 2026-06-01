import express from 'express';
import cors from 'cors';
import activitiesRoutes from './routes/activities.routes';
import authRoutes from './routes/auth.routes';
import communityRoutes from './routes/community.routes';
import pushRoutes from './routes/push.routes';
import wearableRoutes from './routes/wearable.routes';
import aiRoutes from './routes/ai.routes';

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/auth', authRoutes);
app.use('/activities', activitiesRoutes);
app.use('/community', communityRoutes);
app.use('/push', pushRoutes);
app.use('/wearables', wearableRoutes);
app.use('/ai', aiRoutes);

export default app;
