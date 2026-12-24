// What waits for each supervisor. Approving and sending back come in step 8.
import express from 'express';
import { SUPERVISORS, requireRole } from '../auth.js';
import { accounts, checklists, lessons, workers } from '../data.js';
import { REVIEWER } from '../domain/reviews.js';
import { readRoom } from '../store.js';
import { skillName, tradeName } from '../views.js';

const router = express.Router();
const person = (id) => accounts.find((a) => a.id === id)?.name ?? null;

const entry = (kind, trade, saved, title, lines) => ({
  kind,
  trade,
  title,
  status: saved.status,
  decidedBy: person(saved.decidedBy),
  lines,
});

// Each kind of review, and how to show its items.
const ITEMS = {
  skillList: (state) =>
    Object.entries(state.skillLists).map(([trade, list]) =>
      entry('skillList', trade, list, tradeName(trade), list.skills.map(skillName))),
  lesson: (state) =>
    Object.entries(state.lessons).map(([trade, saved]) =>
      entry('lesson', trade, saved, lessons[trade].title, lessons[trade].sections.map((s) => s.title))),
  checklist: (state) =>
    Object.entries(state.checklists).map(([trade, saved]) =>
      entry('checklist', trade, saved, tradeName(trade), checklists[trade].items.map((i) => i.text))),
};

// A supervisor sees only their own kind.
router.get('/reviews', requireRole(...SUPERVISORS), async (req, res) => {
  const { state } = await readRoom(req.roomCode);
  const kind = Object.keys(REVIEWER).find((k) => REVIEWER[k] === req.person.role);
  res.json({ kind, items: ITEMS[kind](state) });
});

router.get('/approvals', requireRole('assessor'), async (req, res) => {
  const { state } = await readRoom(req.roomCode);
  const requests = Object.entries(state.workers).flatMap(([id, worker]) =>
    Object.entries(worker.trades)
      .filter(([, t]) => t.status === 'learning' && t.approvalRequested)
      .map(([trade, t]) => ({
        name: workers.find((w) => w.id === id).name,
        trade: tradeName(trade),
        requestedAt: t.approvalRequested,
        quizPassed: Boolean(t.quizPassed),
        practised: (t.practised ?? []).map(skillName),
        trainer: person(t.trainer),
      })));
  res.json({ requests });
});

export default router;
