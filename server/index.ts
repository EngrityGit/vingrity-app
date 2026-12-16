import dotenv from 'dotenv';
import 'express-async-errors';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { initDatabase, db, isTransient } from './db/index';
import { camelize } from './lib/camel';
import { getSecret } from './lib/secret';
import { getCompany } from './lib/settings';
import { authRouter } from './routes/auth';
import { usersRouter } from './routes/users';
import { invitationsRouter } from './routes/invitations';
import { clientsRouter, jobsRouter } from './routes/clients-jobs';
import { reportsRouter } from './routes/reports';
import { timesheetsRouter } from './routes/timesheets';
import { prefillRouter } from './routes/prefill';
import { equipmentRouter, credentialsRouter, filesRouter } from './routes/compliance';
import { aiRouter } from './routes/ai';
import { libraryRouter } from './routes/library';
import { settingsRouter, notificationsRouter, dashboardRouter } from './routes/misc';
import { startReminderScheduler } from './services/reminders';

dotenv.config();

getSecret(); // fail fast in production if JWT_SECRET is missing

const app = express();
const PORT = process.env.PORT || 4000;
const isProd = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.set('trust proxy', 1);

const origins = (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:5173').split(',').map(s => s.trim());
app.use(cors({ origin: isProd && !process.env.CORS_ORIGINS ? false : origins, credentials: true }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (isProd) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  next();
});

app.use(express.json({ limit: '15mb' })); // large enough for embedded signature images
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Report photos (non-sensitive, referenced by unguessable file names). Certificates live in _private and are NOT served here.
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads');
app.use('/uploads', (req, res, next) => (req.path.startsWith('/_private') ? res.status(404).end() : next()), express.static(UPLOADS_DIR, { dotfiles: 'deny', index: false }));

// API responses use camelCase
app.use('/api', (_req, res, next) => {
  const json = res.json.bind(res);
  res.json = (body: any) => json(camelize(body));
  next();
});

app.get('/api/public/company', async (_req, res) => res.json(await getCompany()));
app.get('/api/health', async (_req, res) => {
  try { await db.get('SELECT 1'); res.json({ status: 'ok', database: 'connected' }); }
  catch { res.status(503).json({ status: 'degraded', database: 'unreachable' }); }
});

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/invitations', invitationsRouter);
app.use('/api/clients', clientsRouter);
app.use('/api/jobs', jobsRouter);
app.use('/api/reports/prefill', prefillRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/timesheets', timesheetsRouter);
app.use('/api/equipment', equipmentRouter);
app.use('/api/credentials', credentialsRouter);
app.use('/api/files', filesRouter);
app.use('/api/ai', aiRouter);
app.use('/api/library', libraryRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built client in production
const clientDist = path.join(process.cwd(), 'dist', 'client');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { setHeaders: (res, file) => { if (/(sw\.js|index\.html|manifest\.webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache'); } }));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // Bad ids / dates sent by a client are a 400, not a server fault
  if (['22P02', '22007', '22008', '22003'].includes(err.code)) return res.status(400).json({ error: 'That request contains an invalid value' });
  if (err.code === '23505') return res.status(409).json({ error: 'That already exists' });
  if (err.code === '23503') return res.status(409).json({ error: 'That is linked to other records and cannot be changed this way' });
  const transient = isTransient(err);
  if (!transient || process.env.NODE_ENV !== 'production') console.error(err);
  const status = transient ? 503 : (err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500));
  const message = transient ? 'The database is waking up. Please try again in a moment.'
    : status === 500 && isProd ? 'Something went wrong on the server'
    : (err.code === 'LIMIT_FILE_SIZE' ? 'That file is too large' : err.message) || 'Server error';
  res.status(status).json({ error: message });
});

async function start() {
  await initDatabase();
  startReminderScheduler();
  app.listen(PORT, () => console.log(`Vingrity NDT server running on http://localhost:${PORT}`));
}
start().catch(err => { console.error(err); process.exit(1); });
