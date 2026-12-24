import express from 'express';
import { requireRole } from '../auth.js';
import { roomNow } from '../clock.js';
import { trades } from '../data.js';
import { matchScore } from '../domain/match.js';
import { roomWorker } from '../room-data.js';
import { readRoom } from '../store.js';
import { areaName, byDate, jobView, skillName, tradeName } from '../views.js';

const router = express.Router();

router.get('/workers/me/profile', requireRole('worker'), async (req, res) => {
  const { state } = await readRoom(req.roomCode);
  const { id } = req.person;
  const current = roomWorker(state, id);
  const now = Date.parse(roomNow(state));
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
    bookings: state.jobs
      .filter((job) => job.workerId === id && job.status === 'accepted' && Date.parse(job.when) >= now)
      .sort(byDate)
      .map(jobView),
  });
});

export default router;
