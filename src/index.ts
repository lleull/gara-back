import 'dotenv/config';
import express from 'express';
import cors from 'cors';

import { attachIdentity } from './middleware/auth.js';
import { usersRouter } from './routes/users.js';
import { tripsRouter } from './routes/trips.js';

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(attachIdentity);

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'gara-backend' });
});

app.use('/api/users', usersRouter);
app.use('/api/trips', tripsRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Internal server error' });
});

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => {
  console.log(`gara-backend listening on http://localhost:${port}`);
});
