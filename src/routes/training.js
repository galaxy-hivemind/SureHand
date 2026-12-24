// Learning a second trade: what to learn, the lesson and quiz, and visits.
import express from 'express';
import { requireRole } from '../auth.js';
import { roomNow } from '../clock.js';
import { climate, history, trades } from '../data.js';
import { CREDITS_PER_VISIT, VISIT_PAY_PAISE } from '../domain/money.js';
import { rankOptions } from '../domain/option-score.js';
import { canStartLearning, canTakeQuiz, passedQuiz } from '../domain/reviews.js';
import { need } from '../domain/rule.js';
import { monthInIndia, quietAhead } from '../domain/season.js';
import { learningOf, learningView, lessonFor, newVisit, personName, skillsSoFar, visitPlan, visitView } from '../learning.js';
import { roomWorker } from '../room-data.js';
import { HttpError, changeRoom, readRoom } from '../store.js';
import { tradeName } from '../views.js';

const router = express.Router();
const worker = requireRole('worker');

// The trade being learned must be the one asked about.
function learner(state, id, trade) {
  const found = learningOf(state.workers[id]);
  need(found && (!trade || found[0] === trade), 'You are not learning that trade');
  return found;
}

router.get('/workers/me/next-skill', worker, async (req, res) => {
  const { state } = await readRoom(req.roomCode);
  const now = roomNow(state);
  const me = roomWorker(state, req.person.id, now);
  const month = monthInIndia(now);
  const warnings = Object.keys(me.trades).flatMap((id) => {
    const trade = trades.find((t) => t.id === id);
    const warn = quietAhead({ season: trade.season, month, climate: climate.averageC, history: history[me.id]?.[id] });
    return warn ? [{ trade: trade.name, from: (month + 2) % 12, to: (month + 4) % 12 }] : [];
  });
  // Last year's jobs by month for each warned trade, so the screen can draw them.
  const seasons = Object.keys(me.trades).flatMap((id) => {
    const warned = warnings.find((w) => w.trade === tradeName(id));
    return warned ? [{ trade: warned.trade, months: history[me.id][id], from: warned.from, to: warned.to }] : [];
  });
  const options = rankOptions({
    confirmed: me.skills,
    // The trade being learned stays listed, so its score is still on screen.
    held: Object.keys(me.trades).filter((id) => me.trades[id].status !== 'learning'),
    trades: trades.map((t) => ({ ...t, skills: state.skillLists[t.id].skills, listReview: state.skillLists[t.id].status })),
  }).map((option) => ({ ...option, name: tradeName(option.trade) }));
  const current = learningOf(me);
  const approved = Object.entries(me.trades).filter(([, t]) => t.approvedBy)
    .map(([id, t]) => ({ trade: tradeName(id), by: personName(t.approvedBy) }));
  res.json({
    warnings, seasons, month, options, approved, learning: current && learningView(state, me, current[0], now),
  });
});

router.post('/workers/me/learning', worker, async (req, res) => {
  const { trade, deal } = req.body ?? {};
  if (!trades.some((t) => t.id === trade)) throw new HttpError(400, 'Choose a trade.');
  if (!['swap', 'cash'].includes(deal)) throw new HttpError(400, 'Choose how to repay your trainer.');
  await changeRoom(req.roomCode, (state) => {
    const mine = state.workers[req.person.id];
    need(!mine.trades[trade], 'You already have that trade');
    need(!learningOf(mine), 'Finish the trade you are learning first');
    need(canStartLearning(state.skillLists[trade]), 'The skill list for this trade is not approved yet');
    mine.trades[trade] = { status: 'learning', verifiedJobs: 0, practised: [], deal };
    return state;
  });
  res.status(201).json({ ok: true });
});

router.post('/lessons/:trade/quiz', worker, async (req, res) => {
  const { trade } = req.params;
  const { answers } = req.body ?? {};
  if (!answers || typeof answers !== 'object') throw new HttpError(400, 'Answer the questions.');
  let result;
  await changeRoom(req.roomCode, (state) => {
    const [, entry] = learner(state, req.person.id, trade);
    const lesson = lessonFor(state, trade);
    need(lesson && canTakeQuiz(lesson), 'The quiz opens when the lesson is approved');
    const right = lesson.quiz.filter((q) => answers[q.id] === q.answer).length;
    result = { passed: passedQuiz(lesson, answers), right, total: lesson.quiz.length, passMark: lesson.passMark };
    if (result.passed) entry.quizPassed = true;
    return state;
  });
  res.json(result);
});

// Ask to join a booked job. The trainer and the customer must both agree.
router.post('/visits', worker, async (req, res) => {
  const { jobId } = req.body ?? {};
  await changeRoom(req.roomCode, (state) => {
    const { id } = req.person;
    const [trade] = learner(state, id);
    const now = roomNow(state);
    const have = skillsSoFar(state.workers[id], trade);
    const missing = state.skillLists[trade].skills.filter((s) => !have.includes(s));
    const only = { ...state, jobs: state.jobs.filter((j) => j.id === jobId) };
    const [visit] = visitPlan(only, id, trade, missing, now).visits;
    need(visit, 'You cannot join that job');
    state.visits.push(newVisit(visit, id, trade, now));
    return state;
  });
  res.status(201).json({ ok: true });
});

function findVisit(state, id) {
  const visit = state.visits.find((v) => v.id === id);
  if (!visit) throw new HttpError(404, 'No such visit.');
  return visit;
}

router.post('/visits/:id/consent', requireRole('worker', 'customer'), async (req, res) => {
  const allow = req.body?.allow;
  if (typeof allow !== 'boolean') throw new HttpError(400, 'Say yes or no.');
  await changeRoom(req.roomCode, (state) => {
    const visit = findVisit(state, req.params.id);
    const job = state.jobs.find((j) => j.id === visit.jobId);
    const { id, role } = req.person;
    const side = role === 'customer' && job.customerId === id ? 'customer'
      : role === 'worker' && visit.trainerId === id ? 'trainer' : null;
    if (!side) throw new HttpError(403, 'This visit is not yours to decide.');
    need(visit.status === 'requested' && visit.consent[side] === null, 'You have already answered');
    visit.consent[side] = allow;
    if (!allow) visit.status = 'declined';
    else if (Object.values(visit.consent).every(Boolean)) visit.status = 'agreed';
    return state;
  });
  res.json({ ok: true });
});

// The trainer says, for each skill, whether the learner watched or practised it.
router.post('/visits/:id/complete', worker, async (req, res) => {
  const marks = req.body?.marks ?? {};
  await changeRoom(req.roomCode, (state) => {
    const visit = findVisit(state, req.params.id);
    if (visit.trainerId !== req.person.id) throw new HttpError(403, 'Only the trainer can do this.');
    need(visit.status === 'agreed', 'Both the trainer and the customer must agree first');
    need(visit.covers.every((s) => ['watched', 'practised'].includes(marks[s])), 'Mark every skill');
    visit.status = 'done';
    visit.marks = Object.fromEntries(visit.covers.map((s) => [s, marks[s]]));
    const entry = state.workers[visit.learnerId].trades[visit.trade];
    const practised = visit.covers.filter((s) => marks[s] === 'practised');
    entry.practised = [...new Set([...(entry.practised ?? []), ...practised])];
    entry.trainer = visit.trainerId;
    state.workers[visit.trainerId].credits += CREDITS_PER_VISIT;
    state.ledger.push({ type: 'visit', visitId: visit.id, learnerId: visit.learnerId, learner: VISIT_PAY_PAISE, at: roomNow(state) });
    return state;
  });
  res.json({ ok: true });
});

router.get('/workers/me/teaching', worker, async (req, res) => {
  const { state } = await readRoom(req.roomCode);
  const { id } = req.person;
  res.json({
    credits: state.workers[id].credits,
    visits: state.visits
      .filter((v) => v.trainerId === id && v.status !== 'declined')
      .map((v) => ({ ...visitView(state, v), answerNeeded: v.status === 'requested' && v.consent.trainer === null })),
  });
});

router.post('/workers/me/approval', worker, async (req, res) => {
  await changeRoom(req.roomCode, (state) => {
    const [trade, entry] = learner(state, req.person.id);
    const have = skillsSoFar(state.workers[req.person.id], trade);
    need(state.skillLists[trade].skills.every((s) => have.includes(s)), 'Practise every skill first');
    need(entry.quizPassed, 'Pass the quiz first');
    need(!entry.approvalRequested, 'You have already asked');
    entry.approvalRequested = roomNow(state);
    delete entry.assessorNote;
    return state;
  });
  res.json({ ok: true });
});

export default router;
