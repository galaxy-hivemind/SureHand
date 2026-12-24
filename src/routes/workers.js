import express from 'express';
import { requireRole } from '../auth.js';
import { roomNow } from '../clock.js';
import { trades } from '../data.js';
import { matchScore } from '../domain/match.js';
import { settledRoom } from '../job-moves.js';
import { jobFor } from '../job-view.js';
import { roomWorker } from '../room-data.js';
import { areaName, byDate, jobView, skillName, tradeName } from '../views.js';

const router = express.Router();

router.get('/workers/me/profile', requireRole('worker'), async (req, res) => {
  const { code, state } = await settledRoom(req.roomCode);
  const { id } = req.person;
  const current = roomWorker(state, id);
  const at = roomNow(state);
  const now = Date.parse(at);
  const mine = state.jobs
    .filter((job) => job.live && job.workerId === id && job.status !== 'cancelled')
    .sort(byDate)
    .map((job) => jobFor(job, req.person, state, at, code));
  res.json({
    about: current.about,
    area: areaName(current.area),
    usualRate: current.usualRate,
    skills: current.skills.map(skillName),
    proofs: (current.proofs ?? []).map((p) => ({ ...p, skill: skillName(p.skill) })),
    match: trades.map((trade) => ({
      name: trade.name,
      percent: Math.round(matchScore(current.skills, state.skillLists[trade.id].skills) * 100),
    })),
    trades: Object.entries(current.trades).map(([trade, entry]) => ({
      name: tradeName(trade),
      status: entry.status,
      verifiedJobs: entry.verifiedJobs,
      waiting: Boolean(entry.approvalRequested),
    })),
    onTime: current.onTime,
    acceptedJobs: current.acceptedJobs,
    credits: current.credits,
    offers: mine.filter((job) => job.status === 'offered'),
    jobs: mine.filter((job) => job.status !== 'offered'),
    bookings: state.jobs
      .filter((job) => !job.live && job.workerId === id && job.status === 'accepted' && Date.parse(job.when) >= now)
      .sort(byDate)
      .map(jobView),
  });
});

export default router;
