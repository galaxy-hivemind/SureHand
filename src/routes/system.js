import express from 'express';
import crypto from 'node:crypto';
import { databaseKind, getDb } from '../db.js';
import { HttpError, deleteExpiredRooms } from '../store.js';

const router = express.Router();

// Says whether things are set up. It never returns a key or a connection string.
router.get('/health', async (req, res) => {
  let ok = false;
  try {
    const db = await getDb();
    await db.query('select 1');
    ok = true;
  } catch (err) {
    console.error('health check: database not reachable:', err.message);
  }
  res.status(ok ? 200 : 503).json({
    ok,
    database: databaseKind(),
    geminiKey: Boolean(process.env.GEMINI_API_KEY),
    cronSecret: Boolean(process.env.CRON_SECRET),
    region: process.env.VERCEL_REGION ?? 'local',
    commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
  });
});

const matches = (a, b) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Vercel calls this once a day and sends CRON_SECRET as a bearer token.
router.get('/cron/cleanup', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !matches(req.get('authorization') ?? '', `Bearer ${secret}`)) {
    throw new HttpError(401, 'Not allowed.');
  }
  res.json({ deleted: await deleteExpiredRooms() });
});

export default router;
