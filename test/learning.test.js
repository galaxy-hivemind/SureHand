// Learning a second trade, from the warning to asking for approval.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import lesson from '../data/lessons/geyser.json' with { type: 'json' };
import { startApp } from './helpers.js';

let app;
before(async () => { app = await startApp(); });
after(() => app.close());
beforeEach(() => app.reset());

const NOTE_SKILLS = ['power_isolation', 'multimeter_testing', 'wiring_earthing'];
const RIGHT = Object.fromEntries(lesson.quiz.map((q) => [q.id, q.answer]));

async function ramesh({ learning = true } = {}) {
  const me = await app.as('ramesh');
  await me.patch('/workers/me/skills', { add: NOTE_SKILLS }); // what the voice note adds
  if (learning) assert.equal((await me.post('/workers/me/learning', { trade: 'geyser', deal: 'swap' })).status, 201);
  const join = (name) => app.as(name, me.code);
  const view = async () => (await me.get('/workers/me/next-skill')).body;
  return { me, join, view, code: me.code };
}

test('Ramesh is warned in September and offered geyser first, at 0.74', async () => {
  const { me, view } = await ramesh({ learning: false });
  const first = await view();
  assert.deepEqual(first.warnings, [{ trade: 'AC', from: 10, to: 0 }]);
  assert.deepEqual([first.month, first.seasons], [8, [{ trade: 'AC', months: [1, 3, 6, 8, 8, 6, 4, 3, 3, 2, 1, 0], from: 10, to: 0 }]]);
  assert.deepEqual(first.options.map((o) => [o.trade, o.score, o.locked]), [
    ['geyser', 0.74, false], ['washing_machine', 0.69, true], ['refrigerator', 0.6, true], ['water_purifier', 0.56, true],
  ]);
  await me.post('/room/scene', { scene: 3 });
  assert.deepEqual((await view()).warnings, [], 'no warning in November');
});

test('visit B comes before C, and the gap goes 3, 1, 0', async () => {
  const { me, join, view } = await ramesh();
  const [suresh, kulkarni] = await Promise.all([join('suresh'), join('kulkarni')]);

  const first = await view();
  assert.deepEqual([first.options[0].trade, first.options[0].score], ['geyser', 0.74], 'still listed while learning');
  let learning = first.learning;
  assert.equal(learning.gapCount, 3);
  assert.deepEqual(learning.suggestions.map((s) => [s.jobId, s.trainer, s.covers.length]),
    [['job_052', 'Suresh', 2], ['job_053', 'Suresh', 1]]);
  for (const { jobId } of learning.suggestions) assert.equal((await me.post('/visits', { jobId })).status, 201);
  learning = (await view()).learning;
  assert.deepEqual(learning.suggestions, []);
  assert.deepEqual(learning.visits.map((v) => [v.status, v.waitingFor]),
    [['requested', ['Suresh', 'Kulkarni']], ['requested', ['Suresh', 'Kulkarni']]]);

  const [b, c] = learning.visits;
  const early = { marks: Object.fromEntries(b.covers.map((s) => [s.id, 'practised'])) };
  assert.equal((await suresh.post(`/visits/${b.id}/complete`, early)).status, 409, 'not agreed yet');
  assert.equal((await kulkarni.get('/jobs')).body.visits.length, 2);
  for (const visit of [b, c]) {
    assert.equal((await suresh.post(`/visits/${visit.id}/consent`, { allow: true })).status, 200);
    assert.equal((await kulkarni.post(`/visits/${visit.id}/consent`, { allow: true })).status, 200);
  }
  assert.equal((await suresh.post(`/visits/${b.id}/complete`, { marks: {} })).status, 409, 'every skill is marked');
  assert.equal((await suresh.post(`/visits/${b.id}/complete`, early)).status, 200);
  assert.equal((await view()).learning.gapCount, 1);
  assert.equal((await me.post('/workers/me/approval')).status, 409, 'one skill left');
  await suresh.post(`/visits/${c.id}/complete`, { marks: { relief_valve: 'practised' } });
  learning = (await view()).learning;
  assert.deepEqual([learning.gapCount, learning.match], [0, 100]);

  const teaching = (await suresh.get('/workers/me/teaching')).body;
  assert.equal(teaching.credits, 2);
  const store = await import('../src/store.js');
  const { ledger } = (await store.readRoom(me.code)).state;
  assert.deepEqual(ledger.map((e) => e.learner), [15_000, 15_000]);

  assert.equal((await me.post('/workers/me/approval')).status, 409, 'quiz first');
  assert.equal((await me.post('/lessons/geyser/quiz', { answers: RIGHT })).body.passed, true);
  assert.equal((await view()).learning.canAsk, true);
  assert.equal((await me.post('/workers/me/approval')).status, 200);
  assert.equal((await view()).learning.waiting, true);
  const profile = (await me.get('/workers/me/profile')).body;
  assert.equal(profile.trades.find((t) => t.name === 'Geyser').status, 'learning', 'only the assessor changes this');
});

test('watching does not close a gap', async () => {
  const { me, join, view } = await ramesh();
  const [suresh, kulkarni] = await Promise.all([join('suresh'), join('kulkarni')]);
  await me.post('/visits', { jobId: 'job_053' });
  const [visit] = (await view()).learning.visits;
  await suresh.post(`/visits/${visit.id}/consent`, { allow: true });
  await kulkarni.post(`/visits/${visit.id}/consent`, { allow: true });
  await suresh.post(`/visits/${visit.id}/complete`, { marks: { relief_valve: 'watched' } });
  const { learning } = await view();
  assert.equal(learning.gapCount, 3);
  assert.equal(learning.skills.find((s) => s.name.includes('relief valve')).state, 'watched');
  assert.deepEqual(learning.uncovered.length, 1, 'no other booked job covers the valve');
});

test('a refusal by either side ends the visit', async () => {
  const { me, join, view } = await ramesh();
  const [suresh, kulkarni] = await Promise.all([join('suresh'), join('kulkarni')]);
  await me.post('/visits', { jobId: 'job_052' });
  const [visit] = (await view()).learning.visits;
  await kulkarni.post(`/visits/${visit.id}/consent`, { allow: false });
  assert.equal((await suresh.post(`/visits/${visit.id}/consent`, { allow: true })).status, 409);
  const { learning } = await view();
  assert.deepEqual(learning.visits, []);
  assert.ok(!learning.suggestions.some((s) => s.jobId === 'job_052'), 'not suggested again');
});

test('the quiz never sends its answers, and a wrong set does not pass', async () => {
  const { me, view } = await ramesh();
  const { learning } = await view();
  assert.ok(learning.lesson.quiz.every((q) => !('answer' in q)));
  assert.equal(learning.lesson.approvedBy, 'Joseph');
  const wrong = Object.fromEntries(lesson.quiz.map((q) => [q.id, (q.answer + 1) % 3]));
  const { body } = await me.post('/lessons/geyser/quiz', { answers: wrong });
  assert.deepEqual([body.passed, body.right], [false, 0]);
  assert.equal((await view()).learning.quizPassed, false);
});

test('an unapproved lesson shows nothing and its quiz stays shut', async () => {
  const suresh = await app.as('suresh');
  await suresh.post('/workers/me/learning', { trade: 'ac', deal: 'swap' });
  const { learning } = (await suresh.get('/workers/me/next-skill')).body;
  assert.deepEqual([learning.lesson.status, learning.lesson.sections, learning.lesson.quiz], ['waiting', null, null]);
  assert.equal((await suresh.post('/lessons/ac/quiz', { answers: {} })).status, 409);
});

test('only what is allowed can be started or joined', async () => {
  const { me, join } = await ramesh({ learning: false });
  assert.equal((await me.post('/workers/me/learning', { trade: 'washing_machine', deal: 'swap' })).status, 409, 'list not approved');
  assert.equal((await me.post('/workers/me/learning', { trade: 'ac', deal: 'swap' })).status, 409, 'already held');
  assert.equal((await me.post('/workers/me/learning', { trade: 'geyser', deal: 'free' })).status, 400);
  assert.equal((await me.post('/visits', { jobId: 'job_052' })).status, 409, 'not learning yet');
  await me.post('/workers/me/learning', { trade: 'geyser', deal: 'cash' });
  for (const jobId of ['job_054', 'job_001', 'nothing']) {
    assert.equal((await me.post('/visits', { jobId })).status, 409, jobId);
  }
  await me.post('/visits', { jobId: 'job_052' });
  const [visit] = (await me.get('/workers/me/next-skill')).body.learning.visits;
  const imran = await join('imran');
  assert.equal((await imran.post(`/visits/${visit.id}/consent`, { allow: true })).status, 403);
  assert.equal((await me.post(`/visits/${visit.id}/consent`, { allow: true })).status, 403);
  assert.equal((await me.post(`/visits/${visit.id}/complete`, { marks: {} })).status, 403);
  const patil = await join('patil');
  assert.equal((await patil.post('/visits', { jobId: 'job_052' })).status, 403);
});
