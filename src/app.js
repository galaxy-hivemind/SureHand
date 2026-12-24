// The Express app. Vercel finds and runs this file; scripts/dev.js runs it locally.
import express from 'express';
import { fileURLToPath } from 'node:url';
import rooms from './routes/rooms.js';
import system from './routes/system.js';
import auth from './routes/auth.js';
import evidence from './routes/evidence.js';
import jobs from './routes/jobs.js';
import reviews from './routes/reviews.js';
import room from './routes/room.js';
import training from './routes/training.js';
import workers from './routes/workers.js';
import { MAX_UPLOAD_BYTES } from './uploads.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true); // so req.protocol is https behind Vercel
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
  next();
});

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store'); // answers differ by room and person
  next();
});
app.use('/api', express.json({ limit: '32kb' }), rooms, auth, room, workers, evidence, jobs, training, reviews, system);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Locally Express serves public/. On Vercel the CDN does, and ignores this line.
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
// In case the CDN does not map "/" to the home page by itself.
app.get('/', (req, res) => res.redirect(302, `/index.html${req.originalUrl.slice(req.path.length)}`));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: `That file is too big. Keep it under ${MAX_UPLOAD_BYTES / 1e6} MB.` });
  }
  if (err.name === 'MulterError') {
    return res.status(400).json({ error: 'That upload was not understood. Check the number of files.' });
  }
  const status = err.status ?? 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.expose ? err.message : 'Something went wrong.' });
});

export default app;
