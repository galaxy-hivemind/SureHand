// Every number in the plan's decision rules, run against the sample data.
import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../public/text/en.json' with { type: 'json' };
import * as data from '../src/data.js';
import { gap, matchScore } from '../src/domain/match.js';
import { rankOptions } from '../src/domain/option-score.js';
import { planVisits, pickVisit } from '../src/domain/pick-visit.js';
import { canWorkSolo, passesFilter, rankParts, rankScore, topWorkers } from '../src/domain/rank-workers.js';
import { monthInIndia, quietAhead } from '../src/domain/season.js';
import { LEARNER_JOBS, splitPayment } from '../src/domain/money.js';
import { isVerified, moveJob } from '../src/domain/job-states.js';
import {
  canStartLearning, canTakeQuiz, decideLearner, decideReview, missingForApproval, passedQuiz,
} from '../src/domain/reviews.js';
import { round2, RuleError } from '../src/domain/rule.js';

const { areas, faults, jobs, workers, trades, lessons, checklists, scenes } = data;
const trade = (id) => trades.find((t) => t.id === id);
const worker = (id) => workers.find((w) => w.id === id);

const NOTE_SKILLS = ['power_isolation', 'multimeter_testing', 'wiring_earthing'];
const before = worker('ramesh');
const ramesh = { ...before, skills: [...before.skills, ...NOTE_SKILLS] };
const GEYSER_GAP = ['heating_element', 'thermostat_cutout', 'relief_valve'];

const prakash = { role: 'assessor', id: 'prakash' };
const allTicked = (list) => list.items.map((item) => item.id);
// A learner who has passed the quiz and practised every gap.
const ready = (w, tradeId, practised) => ({
  ...w,
  trades: { ...w.trades, [tradeId]: { status: 'learning', verifiedJobs: 0, practised, quizPassed: true, trainer: 'suresh' } },
});
const approve = (w, extra = {}) =>
  decideLearner({
    worker: w, trade: 'geyser', tradeSkills: trade('geyser').skills, action: 'approve', by: prakash,
    now: scenes[1].at, trainerIds: ['suresh'], lesson: { status: lessons.geyser.review },
    checklist: { status: checklists.geyser.review, items: checklists.geyser.items },
    ticked: allTicked(checklists.geyser), ...extra,
  });
const approvedRamesh = approve(ready(ramesh, 'geyser', GEYSER_GAP));
const withWorker = (w) => workers.map((other) => (other.id === w.id ? w : other));

const request = (fault, extra = {}) => ({
  id: 'new', trade: 'geyser', fault, area: 'wakad', when: '2026-11-10T11:00:00+05:30', ...extra,
});
const top = (job, list = workers, booked = jobs) => topWorkers(job, list, { jobs: booked, areas, faults });
const sentence = ({ key, ...values }) =>
  en[`reason.${key}`].replace(/\{(\w+)\}/g, (_, name) => values[name]);

test('7.1 match and gap', () => {
  assert.equal(matchScore(before.skills, trade('ac').skills), 0.7);
  assert.equal(matchScore(before.skills, trade('geyser').skills), 0.4);
  assert.equal(matchScore(ramesh.skills, trade('ac').skills), 1);
  assert.equal(matchScore(ramesh.skills, trade('geyser').skills), 0.7);
  assert.equal(matchScore(worker('suresh').skills, trade('ac').skills), 0.7);
  assert.deepEqual(gap(ramesh.skills, trade('geyser').skills), GEYSER_GAP);
});

test('7.2 which trade to learn next', () => {
  const options = rankOptions({ confirmed: ramesh.skills, held: ['ac'], trades });
  assert.deepEqual(
    options.map((o) => [o.trade, o.match, o.demand, o.ease, o.pay, o.score, o.locked]),
    [
      ['geyser', 0.7, 0.8, 0.8, 0.6, 0.74, false],
      ['washing_machine', 0.6, 1, 0.4, 0.7, 0.69, true],
      ['refrigerator', 0.7, 0.4, 0.7, 0.6, 0.6, true],
      ['water_purifier', 0.5, 0.6, 0.6, 0.6, 0.56, true],
    ],
  );
  const suresh = rankOptions({ confirmed: worker('suresh').skills, held: ['geyser'], trades });
  assert.equal(suresh[0].trade, 'ac', 'Suresh learns AC in return');
});

test('7.3 next training visit: B, then C', () => {
  const ask = { trade: 'geyser', gap: GEYSER_GAP, learnerId: 'ramesh' };
  for (const now of [scenes[0].at, scenes[1].at]) {
    const plan = planVisits(ask, { jobs, workers, faults, now });
    assert.deepEqual(plan.visits.map((v) => [v.job.fault, v.job.workerId]), [
      ['geyser_not_heating', 'suresh'],
      ['geyser_valve_leak', 'suresh'],
    ]);
    assert.deepEqual(plan.visits.map((v) => v.covers.length), [2, 1], 'gap goes 3, 1, 0');
    assert.deepEqual(plan.uncovered, []);
  }
});

test('7.3 tied visits go to the earliest date; no helpful job gives nothing', () => {
  const booked = (id, when) => ({
    id, when, trade: 'geyser', fault: 'geyser_too_hot', status: 'accepted', workerId: 'suresh',
  });
  const two = [booked('later', '2026-10-09T10:00:00+05:30'), booked('sooner', '2026-10-06T10:00:00+05:30')];
  const context = { jobs: two, workers, faults, now: scenes[1].at };
  assert.equal(pickVisit({ trade: 'geyser', gap: GEYSER_GAP }, context).job.id, 'sooner');
  assert.equal(pickVisit({ trade: 'geyser', gap: ['relief_valve'] }, context), null);
  assert.equal(pickVisit({ trade: 'geyser', gap: GEYSER_GAP }, { ...context, workers: [] }), null);
  assert.equal(pickVisit({ trade: 'geyser', gap: GEYSER_GAP, learnerId: 'suresh' }, context), null);
});

test('7.4 the four ranks', () => {
  const ranks = Object.fromEntries(
    [['suresh', 4], ['imran', 1], ['vijay', 3], ['ramesh', 1]].map(([id, km]) => {
      const w = id === 'ramesh' ? approvedRamesh : worker(id);
      return [id, round2(rankScore(rankParts(w, 'geyser', km)))];
    }),
  );
  assert.deepEqual(ranks, { suresh: 0.84, imran: 0.8, vijay: 0.73, ramesh: 0.69 });
});

test('7.4 a simple job gives the third place to a newly trained worker', () => {
  const shown = top(request('geyser_not_heating'), withWorker(approvedRamesh));
  assert.deepEqual(shown.map((r) => [r.id, r.score, r.km, r.badge]), [
    ['suresh', 0.84, 4, null],
    ['imran', 0.8, 1, null],
    ['ramesh', 0.69, 1, 'new'],
  ]);
  assert.deepEqual(shown.map((r) => sentence(r.reason)), [
    'Most proven geyser jobs',
    'Closest experienced worker',
    'Newly field-trained, close by',
  ]);
});

test('7.4 a harder or unknown job does not', () => {
  for (const fault of ['geyser_too_hot', null]) {
    const shown = top(request(fault), withWorker(approvedRamesh));
    assert.deepEqual(shown.map((r) => r.id), ['suresh', 'imran', 'vijay']);
    assert.equal(sentence(shown[2].reason), 'On time for 34 of 40 jobs');
  }
});

test('7.4 before approval the same three appear on every demo date', () => {
  for (const scene of scenes) {
    const when = scene.at.replace('T09:00', 'T11:00');
    const shown = top(request('geyser_not_heating', { when }));
    assert.deepEqual(shown.map((r) => r.id), ['suresh', 'imran', 'vijay'], when);
  }
});

test('7.4 the filter removes the far and the booked', () => {
  const job = request('geyser_not_heating');
  assert.equal(passesFilter(worker('deepak'), job, { jobs, areas }), false, '14 km away');
  assert.equal(passesFilter(worker('ganesh'), job, { jobs, areas }), false, 'booked');
  const free = jobs.filter((j) => j.workerId !== 'ganesh');
  assert.ok(top(job, workers, free).some((r) => r.id === 'ganesh'), 'Ganesh would make the top 3 if free');
  assert.deepEqual(top(job, []), []);
  assert.deepEqual(top({ ...job, area: 'hadapsar' }, [worker('suresh')]), []);
});

test('7.4 approving Sanjay does not push Ramesh out', () => {
  const sanjay = approve(worker('sanjay'), { trainerIds: ['imran'] });
  const list = withWorker(approvedRamesh).map((w) => (w.id === 'sanjay' ? sanjay : w));
  const job = request('geyser_not_heating');
  assert.deepEqual(top(job, list).map((r) => r.id), ['suresh', 'imran', 'ramesh']);
  const km = 5;
  assert.ok(rankScore(rankParts(sanjay, job.trade, km)) < rankScore(rankParts(approvedRamesh, job.trade, 1)));
});

test('7.5 quiet-season warning', () => {
  const warned = (season, history) =>
    [...Array(12).keys()].filter((month) =>
      quietAhead({ season, month, history, climate: data.climate.averageC }),
    );
  assert.deepEqual(warned('warm', data.history.ramesh.ac), [8, 9], 'September and October');
  assert.deepEqual(warned('cold', data.history.suresh.geyser), [0, 1], 'January and February');
  assert.deepEqual(warned(null, data.history.ramesh.ac), []);
  assert.deepEqual(warned('warm', undefined), []);
  assert.equal(monthInIndia(scenes[0].at), 8);
  assert.equal(monthInIndia('2026-08-31T20:00:00Z'), 8, 'already September in India');
});

test('7.5 the sample job counts add up to the jobs in the rank table', () => {
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  assert.equal(sum(data.history.ramesh.ac), before.trades.ac.verifiedJobs);
  assert.equal(sum(data.history.suresh.geyser), worker('suresh').trades.geyser.verifiedJobs);
});

test('7.6 money split', () => {
  const rupees = (split) => Object.values(split).map((paise) => paise / 100);
  assert.deepEqual(rupees(splitPayment(100_000)), [1100, 950, 0, 150]);
  assert.deepEqual(rupees(splitPayment(100_000, { deal: 'swap', jobNumber: 1 })), [1100, 1000, 0, 100]);
  assert.deepEqual(rupees(splitPayment(100_000, { deal: 'cash', jobNumber: 1 })), [1100, 900, 100, 100]);
});

test('7.6 the learner terms end after job 10, and shares always add up', () => {
  const learner = (jobNumber) => ({ deal: 'cash', jobNumber });
  assert.equal(splitPayment(100_000, learner(LEARNER_JOBS)).trainer, 10_000);
  assert.deepEqual(splitPayment(100_000, learner(LEARNER_JOBS + 1)), splitPayment(100_000));
  for (const paise of [1, 5, 99, 12_345, 99_999, 100_001]) {
    for (const terms of [null, learner(1), { deal: 'swap', jobNumber: 1 }]) {
      const s = splitPayment(paise, terms);
      assert.equal(s.worker + s.trainer + s.platform, s.contractorPays);
      assert.ok(Object.values(s).every(Number.isInteger));
    }
  }
  assert.throws(() => splitPayment(0));
  assert.throws(() => splitPayment(100.5));
  assert.throws(() => splitPayment(100, { deal: 'free', jobNumber: 1 }));
});

const patil = { role: 'contractor', id: 'patil' };
const kulkarni = { role: 'customer', id: 'kulkarni' };
const suresh = { role: 'worker', id: 'suresh' };
const clock = { role: 'clock' };
const at = (time) => `2026-11-10T${time}:00+05:30`;
const draft = {
  ...request('geyser_not_heating', { when: at('14:00') }),
  status: 'draft', contractorId: 'patil', customerId: 'kulkarni', workerId: null,
};
const move = (job, to, by, time, extra = {}) =>
  moveJob(job, to, { by, now: at(time), jobs, areas, ...extra });
const offered = () =>
  move(move(draft, 'posted', patil, '09:00', { cardChecked: true }), 'offered', patil, '09:10', { worker: worker('suresh') });
const accepted = () => move(offered(), 'accepted', suresh, '09:14', { worker: worker('suresh') });
const proofSent = () => {
  const started = move({ ...accepted(), photos: { before: 'p1' } }, 'started', suresh, '14:00');
  return move({ ...started, photos: { before: 'p1', after: 'p2' } }, 'proof_sent', suresh, '15:00');
};
const confirmed = () => move(proofSent(), 'customer_ok', kulkarni, '15:05', { working: true });
const refused = (action) => assert.throws(action, RuleError);

test('7.7 a job goes from draft to completed, and keeps its history', () => {
  const done = move(confirmed(), 'completed', patil, '15:10');
  assert.equal(done.status, 'completed');
  assert.equal(done.completedAt, at('15:10'));
  assert.deepEqual(done.history.map((h) => h.to), [
    'posted', 'offered', 'accepted', 'started', 'proof_sent', 'customer_ok', 'completed',
  ]);
  assert.equal(draft.status, 'draft', 'the original is not changed');
});

test('7.7 wrong person, wrong order or missing condition is refused', () => {
  refused(() => move(draft, 'posted', patil, '09:00'));
  refused(() => move(draft, 'posted', suresh, '09:00', { cardChecked: true }));
  refused(() => move(draft, 'completed', patil, '09:00'));
  refused(() => move(offered(), 'accepted', { role: 'worker', id: 'imran' }, '09:11', { worker: worker('imran') }));
  refused(() => move(accepted(), 'started', suresh, '14:00'));
  refused(() => move({ ...accepted(), photos: { before: 'p1' } }, 'proof_sent', suresh, '14:00'));
  refused(() => move(proofSent(), 'customer_ok', kulkarni, '15:05', { working: false }));
  refused(() => move(proofSent(), 'customer_ok', patil, '15:05', { working: true }));
});

test('7.7 an offer lasts 15 minutes', () => {
  refused(() => move(offered(), 'posted', clock, '09:24'));
  refused(() => move(offered(), 'accepted', suresh, '09:25', { worker: worker('suresh') }));
  assert.equal(move(offered(), 'posted', clock, '09:25').workerId, null);
  assert.equal(move(offered(), 'posted', suresh, '09:11').workerId, null, 'declined');
});

test('7.7 the clock completes after 24 hours, unless there is a problem', () => {
  refused(() => move(confirmed(), 'completed', clock, '23:00'));
  const nextDay = { by: clock, now: '2026-11-11T15:05:00+05:30' };
  assert.equal(moveJob(confirmed(), 'completed', nextDay).status, 'completed');
  for (const problem of [{ complaint: true }, { photoCheck: 'mismatch' }]) {
    refused(() => moveJob({ ...confirmed(), ...problem }, 'completed', nextDay));
    refused(() => move({ ...confirmed(), ...problem }, 'completed', patil, '15:10'));
  }
});

test('7.7 hold is final; cancel is only before the work starts', () => {
  const held = move(proofSent(), 'held', kulkarni, '15:05', { reason: 'complaint' });
  refused(() => move(held, 'completed', patil, '15:10'));
  refused(() => move(held, 'cancelled', patil, '15:10'));
  refused(() => move(accepted(), 'held', { role: 'worker', id: 'imran' }, '09:20', { reason: 'complaint' }));
  refused(() => move(accepted(), 'held', patil, '09:20', { reason: 'bored' }));
  assert.equal(move(accepted(), 'cancelled', patil, '09:20').status, 'cancelled');
  refused(() => move(proofSent(), 'cancelled', patil, '15:10'));
});

test('7.7 a job is full proof only after 7 days', () => {
  const done = move(confirmed(), 'completed', patil, '15:10');
  assert.equal(isVerified(done, '2026-11-17T15:09:00+05:30'), false);
  assert.equal(isVerified(done, '2026-11-17T15:10:00+05:30'), true);
});

test('7.8 a learner cannot be offered or accept a solo job', () => {
  const learner = ready(ramesh, 'geyser', GEYSER_GAP);
  assert.equal(canWorkSolo(learner, 'geyser'), false);
  assert.ok(!top(request('geyser_not_heating'), withWorker(learner)).some((r) => r.id === 'ramesh'));
  const posted = move(draft, 'posted', patil, '09:00', { cardChecked: true });
  refused(() => move(posted, 'offered', patil, '09:10', { worker: learner }));
  const forced = { ...posted, status: 'offered', workerId: 'ramesh', offeredAt: at('09:10') };
  refused(() => move(forced, 'accepted', { role: 'worker', id: 'ramesh' }, '09:12', { worker: learner }));
});

test('7.8 only the assessor approves, never their own learner', () => {
  const learner = ready(ramesh, 'geyser', GEYSER_GAP);
  assert.equal(approvedRamesh.trades.geyser.status, 'field_trained');
  assert.equal(learner.trades.geyser.status, 'learning', 'the original is not changed');
  refused(() => approve(learner, { by: { role: 'lesson_reviewer', id: 'joseph' } }));
  refused(() => approve(learner, { by: { role: 'worker', id: 'ramesh' } }));
  refused(() => approve(learner, { trainerIds: ['prakash'] }));
  refused(() => approve(approvedRamesh));
});

test('7.8 approval needs the lesson, the quiz, every gap and the whole checklist', () => {
  const check = (w, extra = {}) =>
    missingForApproval({
      worker: w, trade: 'geyser', tradeSkills: trade('geyser').skills, lesson: { status: 'approved' },
      checklist: { status: 'approved', items: checklists.geyser.items }, ticked: allTicked(checklists.geyser), ...extra,
    });
  const good = ready(ramesh, 'geyser', GEYSER_GAP);
  const noQuiz = { ...good, trades: { ...good.trades, geyser: { ...good.trades.geyser, quizPassed: false } } };
  assert.deepEqual(check(good), []);
  assert.deepEqual(check(noQuiz), ['quiz_not_passed']);
  assert.deepEqual(check(ready(ramesh, 'geyser', ['heating_element'])), ['skills_not_practised']);
  assert.deepEqual(check(good, { lesson: { status: 'waiting' } }), ['lesson_not_approved']);
  assert.deepEqual(check(good, { ticked: allTicked(checklists.geyser).slice(1) }), ['checklist_incomplete']);
  refused(() => approve(noQuiz));
  const notReady = approve(good, { action: 'not_ready', note: 'Practise testing the element' });
  assert.equal(notReady.trades.geyser.status, 'learning');
  refused(() => approve(good, { action: 'not_ready' }));
});

test('reviews: the right supervisor approves or sends back, and it unlocks things', () => {
  const meena = { role: 'skill_reviewer', id: 'meena' };
  const decide = (extra) =>
    decideReview({ status: 'waiting' }, { kind: 'skillList', action: 'approve', by: meena, now: scenes[0].at, ...extra });
  assert.equal(canStartLearning({ status: 'waiting' }), false);
  assert.equal(canStartLearning(decide({})), true);
  assert.equal(canTakeQuiz({ status: lessons.ac.review }), false);
  const back = decide({ action: 'send_back', comment: 'Add a skill' });
  assert.equal(back.status, 'sent_back');
  assert.equal(back.comments[0].text, 'Add a skill');
  refused(() => decide({ action: 'send_back', comment: '  ' }));
  refused(() => decide({ kind: 'lesson' }));
  refused(() => decide({ by: { role: 'worker', id: 'ramesh' } }));
  refused(() => decide({ action: 'toString' }));
});

test('quiz pass mark', () => {
  const answers = Object.fromEntries(lessons.geyser.quiz.map((q) => [q.id, q.answer]));
  assert.equal(passedQuiz(lessons.geyser, answers), true);
  assert.equal(passedQuiz(lessons.geyser, { ...answers, g1: -1 }), true, '4 of 5');
  assert.equal(passedQuiz(lessons.geyser, { ...answers, g1: -1, g2: -1 }), false);
});
