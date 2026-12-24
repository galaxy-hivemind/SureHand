import express from 'express';
import crypto from 'node:crypto';
import { dataSummary } from '../data.js';
import { databaseKind, getDb } from '../db.js';
import { HttpError, deleteExpiredRooms } from '../store.js';

const router = express.Router();

const MODELS = ['gemini-helium', 'gemini-3.5-flash-lite'];
let checked; // the last answer, so visitors cannot make us ask Google on every load

// Asks Google to describe each model. This tests the key without using any
// of the daily free calls, which are only spent on generating content.
async function geminiModels(key) {
  if (checked && checked.key === key && Date.now() < checked.until) return checked.models;
  const models = Object.fromEntries(await Promise.all(MODELS.map(async (model) => {
    try {
      const { status } = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}`, {
        headers: { 'x-goog-api-key': key },
        signal: AbortSignal.timeout(8000),
      });
      if (status === 200) return [model, 'available'];
      if (status === 404) return [model, 'not found'];
      if ([400, 401, 403].includes(status)) return [model, 'key rejected'];
    } catch {
      // no answer: reported below
    }
    return [model, 'could not check'];
  })));
  if (!Object.values(models).includes('could not check')) {
    checked = { key, models, until: Date.now() + 10 * 60 * 1000 };
  }
  return models;
}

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
  const key = process.env.GEMINI_API_KEY;
  res.status(ok ? 200 : 503).json({
    ok,
    database: databaseKind(),
    geminiKey: Boolean(key),
    geminiModels: key ? await geminiModels(key) : null,
    cronSecret: Boolean(process.env.CRON_SECRET),
    sampleData: dataSummary(),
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
