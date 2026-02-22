import express from 'express';
import cors from 'cors';
import activitiesRoutes from './routes/activities.routes';
import authRoutes from './routes/auth.routes';
import communityRoutes from './routes/community.routes';
import pushRoutes from './routes/push.routes';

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

export default app;
