import express from 'express';
import { requireRole } from '../auth.js';
import { roomNow } from '../clock.js';
import { jobs, workers } from '../data.js';
import { readRoom } from '../store.js';
import { byDate, jobView } from '../views.js';

const router = express.Router();

// The contractor's or customer's own jobs: what is coming, and the latest done.
router.get('/jobs', requireRole('contractor', 'customer'), async (req, res) => {
  const { state } = await readRoom(req.roomCode);
  const now = Date.parse(roomNow(state));
  const field = req.person.role === 'contractor' ? 'contractorId' : 'customerId';
  const mine = jobs.filter((job) => job[field] === req.person.id).sort(byDate);
  const view = (job) => ({ ...jobView(job), worker: workers.find((w) => w.id === job.workerId)?.name ?? null });
  res.json({
    upcoming: mine.filter((job) => job.status === 'accepted' && Date.parse(job.when) >= now).map(view),
    recent: mine.filter((job) => job.status === 'completed').slice(-5).reverse().map(view),
  });
});

export default router;
