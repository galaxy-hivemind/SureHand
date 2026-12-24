// What each supervisor sees and decides. Every approval is a person's.
import express from 'express';
import { SUPERVISORS, requireRole } from '../auth.js';
import { roomNow } from '../clock.js';
import { accounts, checklists, faults, lessons, skills, trades, workers } from '../data.js';
import { REVIEWER, decideLearner, decideReview, missingForApproval } from '../domain/reviews.js';
import { checklistFor, lessonFor, personName } from '../learning.js';
import { roomFaults, roomWorker } from '../room-data.js';
import { HttpError, changeRoom, readRoom } from '../store.js';
import { faultName, skillName, tradeName } from '../views.js';

const router = express.Router();
const MAX_TEXT = 400;
const MAX_LINES = 20;

const comments = (saved) => (saved.comments ?? []).map((c) => ({ by: personName(c.by), text: c.text }));

const entry = (kind, trade, saved, title, extra) => ({
  id: `${kind}-${trade}`,
  kind,
  trade,
  title,
  status: saved.status,
  decidedBy: personName(saved.decidedBy),
  comments: comments(saved),
  ...extra,
});

// Each kind of review, and how to show its items.
const ITEMS = {
  skillList: (state) =>
    Object.entries(state.skillLists).map(([trade, list]) =>
      entry('skillList', trade, list, tradeName(trade), {
        lines: list.skills.map(skillName),
        skills: list.skills,
        allSkills: skills.map(({ id, name }) => ({ id, name })),
        faults: roomFaults(state).filter((f) => f.trade === trade).map(({ id, name, simple }) => ({ id, name, simple })),
      })),
  lesson: (state) =>
    Object.keys(state.lessons).map((trade) => {
      const lesson = lessonFor(state, trade);
      return entry('lesson', trade, state.lessons[trade], lesson.title, {
        warning: lesson.warning,
        passMark: lesson.passMark,
        sections: lesson.sections,
        quiz: lesson.quiz.map(({ question, options, answer }) => ({ question, options, answer })),
      });
    }),
  checklist: (state) =>
    Object.keys(state.checklists).map((trade) =>
      entry('checklist', trade, state.checklists[trade], tradeName(trade), {
        lines: checklistFor(state, trade).items.map((i) => i.text),
      })),
};

const kindOf = (role) => Object.keys(REVIEWER).find((k) => REVIEWER[k] === role);

// A supervisor sees only their own kind.
router.get('/reviews', requireRole(...SUPERVISORS), async (req, res) => {
  const { state } = await readRoom(req.roomCode);
  const kind = kindOf(req.person.role);
  res.json({ kind, items: ITEMS[kind](state) });
});

// Edited lines: trimmed, not empty, and not endless.
function textLines(value) {
  if (!Array.isArray(value)) throw new HttpError(400, 'Send one point per line.');
  const lines = value.map((v) => String(v).trim()).filter(Boolean);
  if (!lines.length || lines.length > MAX_LINES || lines.some((l) => l.length > MAX_TEXT)) {
    throw new HttpError(400, `Keep between 1 and ${MAX_LINES} lines, each under ${MAX_TEXT} letters.`);
  }
  return lines;
}

// A reviewer's own edits, applied before approval.
const EDITS = {
  skillList(state, trade, changes) {
    const wanted = new Set(Array.isArray(changes.skills) ? changes.skills : []);
    const chosen = skills.filter((s) => wanted.has(s.id)).map((s) => s.id);
    if (!chosen.length || chosen.length !== wanted.size) throw new HttpError(400, 'Keep at least one known skill.');
    const list = state.skillLists[trade];
    // Keep the old order, with anything added at the end.
    list.skills = [...list.skills.filter((s) => wanted.has(s)), ...chosen.filter((s) => !list.skills.includes(s))];
    for (const [id, simple] of Object.entries(changes.simple ?? {})) {
      if (!faults.some((f) => f.id === id && f.trade === trade) || typeof simple !== 'boolean') {
        throw new HttpError(400, 'Unknown job type.');
      }
      state.simple = { ...state.simple, [id]: simple };
    }
  },
  lesson(state, trade, changes) {
    state.lessons[trade].sections = lessonFor(state, trade).sections.map((section) => {
      const edited = changes.sections?.find?.((s) => s.skill === section.skill);
      return edited ? { ...section, points: textLines(edited.points) } : section;
    });
  },
  checklist(state, trade, changes) {
    state.checklists[trade].items = textLines(changes.items).map((text, i) => ({ id: `item${i + 1}`, text }));
  },
};

const MAPS = { skillList: 'skillLists', lesson: 'lessons', checklist: 'checklists' };

router.post('/reviews/:id', requireRole(...SUPERVISORS), async (req, res) => {
  const [kind, trade] = req.params.id.split('-');
  const { action, changes } = req.body ?? {};
  const comment = String(req.body?.comment ?? '').slice(0, MAX_TEXT);
  await changeRoom(req.roomCode, (state) => {
    if (!Object.hasOwn(MAPS, kind) || !Object.hasOwn(state[MAPS[kind]], trade)) {
      throw new HttpError(404, 'Nothing to review there.');
    }
    if (kindOf(req.person.role) !== kind) throw new HttpError(403, 'Your account cannot review this.');
    if (changes && action === 'approve') EDITS[kind](state, trade, changes);
    state[MAPS[kind]][trade] = decideReview(state[MAPS[kind]][trade], {
      kind, action, comment, by: req.person, now: roomNow(state),
    });
    return state;
  });
  res.json({ ok: true });
});

// Everything the assessor needs to judge one learner.
function evidence(state, id, trade) {
  const worker = roomWorker(state, id);
  const learning = worker.trades[trade];
  const checklist = checklistFor(state, trade);
  const facts = {
    worker,
    trade,
    tradeSkills: state.skillLists[trade].skills,
    lesson: lessonFor(state, trade),
    checklist,
  };
  return {
    id: `${id}-${trade}`,
    name: workers.find((w) => w.id === id).name,
    trade: tradeName(trade),
    requestedAt: learning.approvalRequested,
    quizPassed: Boolean(learning.quizPassed),
    practised: (learning.practised ?? []).map(skillName),
    trainer: personName(learning.trainer),
    visits: state.visits
      .filter((v) => v.learnerId === id && v.trade === trade && v.status === 'done')
      .map((v) => {
        const job = state.jobs.find((j) => j.id === v.jobId);
        return {
          fault: faultName(job.fault),
          when: job.when,
          trainer: personName(v.trainerId),
          marks: v.covers.map((s) => ({ name: skillName(s), mark: v.marks[s] })),
        };
      }),
    checklist: checklist.items,
    // What stands in the way apart from the ticks the assessor is about to give.
    missing: missingForApproval({ ...facts, ticked: checklist.items.map((i) => i.id) }),
  };
}

const learners = (state, wanted) => Object.entries(state.workers).flatMap(([id, worker]) =>
  Object.entries(worker.trades).filter(([, t]) => wanted(t)).map(([trade, t]) => ({ id, trade, entry: t })));

router.get('/approvals', requireRole('assessor'), async (req, res) => {
  const { state } = await readRoom(req.roomCode);
  res.json({
    requests: learners(state, (t) => t.status === 'learning' && t.approvalRequested)
      .map(({ id, trade }) => evidence(state, id, trade)),
    approved: learners(state, (t) => t.approvedBy).map(({ id, trade, entry: t }) => ({
      name: workers.find((w) => w.id === id).name,
      trade: tradeName(trade),
      by: accounts.find((a) => a.id === t.approvedBy)?.name,
    })),
  });
});

router.post('/approvals/:id', requireRole('assessor'), async (req, res) => {
  const [id, trade] = req.params.id.split('-');
  const { action, ticked } = req.body ?? {};
  const note = String(req.body?.note ?? '').slice(0, MAX_TEXT);
  await changeRoom(req.roomCode, (state) => {
    const stored = state.workers[id]?.trades[trade];
    if (!stored || !trades.some((t) => t.id === trade)) throw new HttpError(404, 'No such learner.');
    if (!stored.approvalRequested) throw new HttpError(409, 'This worker is not waiting for approval.');
    const worker = roomWorker(state, id);
    const trainerIds = [
      stored.trainer,
      ...state.visits.filter((v) => v.learnerId === id && v.trade === trade).map((v) => v.trainerId),
    ];
    const next = decideLearner({
      by: req.person,
      action,
      note,
      now: roomNow(state),
      trainerIds,
      worker,
      trade,
      tradeSkills: state.skillLists[trade].skills,
      lesson: lessonFor(state, trade),
      checklist: checklistFor(state, trade),
      ticked: Array.isArray(ticked) ? ticked : [],
    }).trades[trade];
    state.workers[id].trades[trade] = { ...next, verifiedJobs: stored.verifiedJobs };
    // Skills the assessor has seen are now confirmed skills.
    if (action === 'approve') {
      state.workers[id].skills = [...new Set([...state.workers[id].skills, ...(stored.practised ?? [])])];
    }
    return state;
  });
  res.json({ ok: true });
});

export default router;
