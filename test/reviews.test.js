// The three supervisors' decisions and what each one unlocks.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import lesson from '../data/lessons/geyser.json' with { type: 'json' };
import { startApp } from './helpers.js';

let app;
before(async () => { app = await startApp(); });
after(() => app.close());
beforeEach(async () => {
  await app.reset();
  app.ai.answer = () => ({ result: 'match', reasons: [] });
});

const NOTE_SKILLS = ['power_isolation', 'multimeter_testing', 'wiring_earthing'];
const RIGHT = Object.fromEntries(lesson.quiz.map((q) => [q.id, q.answer]));
const decide = (who, id, action, extra) => who.post(`/reviews/${id}`, { action, ...extra });
const items = async (who) => Object.fromEntries((await who.get('/reviews')).body.items.map((i) => [i.id, i]));
const nextSkill = async (who) => (await who.get('/workers/me/next-skill')).body;

test('Meena approving a list unlocks the trade for Ramesh', async () => {
  const meena = await app.as('meena');
  const ramesh = await app.as('ramesh', meena.code);
  const start = () => ramesh.post('/workers/me/learning', { trade: 'washing_machine', deal: 'cash' });
  assert.equal((await start()).status, 409);
  assert.equal((await decide(meena, 'skillList-washing_machine', 'approve')).status, 200);
  const item = (await items(meena))['skillList-washing_machine'];
  assert.deepEqual([item.status, item.decidedBy], ['approved', 'Meena']);
  assert.equal((await nextSkill(ramesh)).options.find((o) => o.trade === 'washing_machine').locked, false);
  assert.equal((await start()).status, 201);
});

test('sending back needs a comment, and locks what it covers', async () => {
  const joseph = await app.as('joseph');
  const ramesh = await app.as('ramesh', joseph.code);
  await ramesh.post('/workers/me/learning', { trade: 'geyser', deal: 'swap' });
  assert.equal((await decide(joseph, 'lesson-geyser', 'send_back')).status, 409);
  assert.equal((await decide(joseph, 'lesson-geyser', 'send_back', { comment: 'Say more about draining.' })).status, 200);
  const { learning } = await nextSkill(ramesh);
  assert.deepEqual([learning.lesson.status, learning.lesson.note, learning.lesson.sections],
    ['sent_back', 'Say more about draining.', null]);
  assert.equal((await ramesh.post('/lessons/geyser/quiz', { answers: RIGHT })).status, 409);
  assert.deepEqual((await items(joseph))['lesson-geyser'].comments, [{ by: 'Joseph', text: 'Say more about draining.' }]);
});

test('each supervisor can approve and send back only their own kind', async () => {
  const meena = await app.as('meena');
  const [joseph, prakash, ramesh, patil] = await Promise.all(
    ['joseph', 'prakash', 'ramesh', 'patil'].map((id) => app.as(id, meena.code)));
  for (const [who, id] of [[meena, 'skillList-refrigerator'], [joseph, 'lesson-ac'], [prakash, 'checklist-ac']]) {
    assert.equal((await decide(who, id, 'send_back', { comment: 'Please check.' })).status, 200, id);
    assert.equal((await items(who))[id].status, 'sent_back');
    assert.equal((await decide(who, id, 'approve')).status, 200, id);
    assert.equal((await items(who))[id].status, 'approved');
  }
  assert.equal((await decide(meena, 'lesson-ac', 'send_back', { comment: 'x' })).status, 403);
  assert.equal((await decide(joseph, 'checklist-ac', 'approve')).status, 403);
  assert.equal((await decide(ramesh, 'skillList-ac', 'approve')).status, 403);
  assert.equal((await decide(patil, 'skillList-ac', 'approve')).status, 403);
  assert.equal((await decide(meena, 'skillList-nothing', 'approve')).status, 404);
  assert.equal((await decide(meena, 'constructor-ac', 'approve')).status, 404);
});

test('removing a skill changes every match, and edits are checked', async () => {
  const meena = await app.as('meena');
  const ramesh = await app.as('ramesh', meena.code);
  const geyser = async () => Math.round((await nextSkill(ramesh)).options.find((o) => o.trade === 'geyser').match * 100);
  assert.equal(await geyser(), 40);
  const { skills } = (await items(meena))['skillList-geyser'];
  const without = skills.filter((s) => s !== 'relief_valve');
  assert.equal((await decide(meena, 'skillList-geyser', 'approve', { changes: { skills: without } })).status, 200);
  assert.equal(await geyser(), 44);
  for (const changes of [{ skills: [] }, { skills: ['made_up'] }, { skills, simple: { ac_noise: true } }]) {
    assert.equal((await decide(meena, 'skillList-geyser', 'approve', { changes })).status, 400);
  }
  assert.equal(await geyser(), 44, 'a refused edit changes nothing');
});

test('Joseph and Prakash can edit the lines, and learners see them', async () => {
  const joseph = await app.as('joseph');
  const [prakash, ramesh] = await Promise.all(['prakash', 'ramesh'].map((id) => app.as(id, joseph.code)));
  await ramesh.post('/workers/me/learning', { trade: 'geyser', deal: 'swap' });
  const sections = [{ skill: 'relief_valve', points: ['Never plug the valve.', '  '] }];
  assert.equal((await decide(joseph, 'lesson-geyser', 'approve', { changes: { sections } })).status, 200);
  const seen = (await nextSkill(ramesh)).learning.lesson.sections;
  assert.deepEqual(seen[2].points, ['Never plug the valve.']);
  assert.equal(seen[0].points.length, 5, 'other sections are kept');
  assert.equal((await decide(prakash, 'checklist-geyser', 'approve', { changes: { items: ['One.', 'Two.'] } })).status, 200);
  assert.deepEqual((await items(prakash))['checklist-geyser'].lines, ['One.', 'Two.']);
  assert.equal((await decide(prakash, 'checklist-geyser', 'approve', { changes: { items: [] } })).status, 400);
});

test('a job marked not simple no longer gives a newcomer the third place', async () => {
  const prakash = await app.as('prakash');
  const [meena, patil] = await Promise.all(['meena', 'patil'].map((id) => app.as(id, prakash.code)));
  const sanjay = (await prakash.get('/approvals')).body.requests[0];
  const ticked = sanjay.checklist.map((i) => i.id);
  assert.equal((await prakash.post(`/approvals/${sanjay.id}`, { action: 'approve', ticked })).status, 200);
  await patil.post('/jobs', { trade: 'geyser', fault: 'geyser_not_heating', area: 'wakad', date: '2026-09-15', time: '14:00', labourRupees: 1000, notes: '' });
  const third = async () => (await patil.get('/jobs')).body.active[0].candidates[2].name;
  assert.equal(await third(), 'Sanjay');
  const { skills } = (await items(meena))['skillList-geyser'];
  await decide(meena, 'skillList-geyser', 'approve', { changes: { skills, simple: { geyser_not_heating: false } } });
  assert.equal(await third(), 'Ganesh');
});

// Ramesh up to the point of asking for approval.
async function readyRamesh() {
  const me = await app.as('ramesh');
  const [suresh, kulkarni, prakash, patil] = await Promise.all(
    ['suresh', 'kulkarni', 'prakash', 'patil'].map((id) => app.as(id, me.code)));
  await me.patch('/workers/me/skills', { add: NOTE_SKILLS });
  await me.post('/workers/me/learning', { trade: 'geyser', deal: 'swap' });
  await me.post('/visits', { jobId: 'job_052' });
  await me.post('/visits', { jobId: 'job_053' });
  for (const visit of (await nextSkill(me)).learning.visits) {
    await suresh.post(`/visits/${visit.id}/consent`, { allow: true });
    await kulkarni.post(`/visits/${visit.id}/consent`, { allow: true });
    const marks = Object.fromEntries(visit.covers.map((s) => [s.id, 'practised']));
    await suresh.post(`/visits/${visit.id}/complete`, { marks });
  }
  await me.post('/lessons/geyser/quiz', { answers: RIGHT });
  assert.equal((await me.post('/workers/me/approval')).status, 200);
  const request = async () => (await prakash.get('/approvals')).body.requests.find((r) => r.name === 'Ramesh');
  return { me, suresh, kulkarni, prakash, patil, request };
}

test('Ramesh joins Patil\'s top 3 only after Prakash approves, then earns as a learner', async () => {
  const { me, suresh, kulkarni, prakash, patil, request } = await readyRamesh();
  const { id } = (await patil.post('/jobs', { trade: 'geyser', fault: 'geyser_not_heating', area: 'wakad', date: '2026-09-15', time: '14:00', labourRupees: 1000, notes: '' })).body;
  const job = async () => (await patil.get('/jobs')).body.active.find((j) => j.id === id);
  const top = async () => (await job()).candidates.map((c) => c.name);
  assert.ok(!(await top()).includes('Ramesh'));
  assert.equal((await patil.post(`/jobs/${id}/offers`, { workerId: 'ramesh' })).status, 409);

  const asked = await request();
  assert.deepEqual([asked.quizPassed, asked.trainer, asked.visits.length, asked.missing], [true, 'Suresh', 2, []]);
  const ticked = asked.checklist.map((i) => i.id);
  const approve = (ticks, who = prakash) => who.post(`/approvals/${asked.id}`, { action: 'approve', ticked: ticks });
  assert.equal((await approve(ticked.slice(1))).status, 409, 'every item is ticked');
  assert.equal((await approve(ticked, suresh)).status, 403, 'the trainer cannot approve');
  assert.equal((await approve(ticked, me)).status, 403);
  assert.ok(!(await top()).includes('Ramesh'));
  assert.equal((await approve(ticked)).status, 200);
  assert.equal((await approve(ticked)).status, 409, 'only once');

  const ranked = (await job()).candidates;
  assert.deepEqual(ranked.map((c) => [c.name, c.badge]), [['Suresh', null], ['Imran', null], ['Ramesh', 'new']]);
  const profile = (await me.get('/workers/me/profile')).body;
  const geyser = profile.trades.find((t) => t.name === 'Geyser');
  assert.deepEqual([geyser.status, geyser.waiting], ['field_trained', false]);
  assert.equal(profile.match.find((m) => m.name === 'Geyser').percent, 100);
  assert.deepEqual((await nextSkill(me)).approved, [{ trade: 'Geyser', by: 'Prakash' }]);

  await patil.post(`/jobs/${id}/offers`, { workerId: 'ramesh' });
  await me.post(`/offers/${id}/respond`, { accept: true });
  for (const [kind, to] of [['before', 'started'], ['after', 'proof_sent']]) {
    const form = new FormData();
    form.append('kind', kind);
    form.append('photo', new Blob([Buffer.from(kind)], { type: 'image/jpeg' }), 'p.jpg');
    await me.post(`/jobs/${id}/media`, form);
    assert.equal((await me.post(`/jobs/${id}/status`, { to })).status, 200);
  }
  await kulkarni.post(`/jobs/${id}/status`, { to: 'customer_ok', working: true });
  await patil.post(`/jobs/${id}/status`, { to: 'completed' });
  const { split } = await job();
  assert.deepEqual([split.contractorPays, split.worker, split.trainer, split.platform], [110_000, 100_000, 0, 10_000]);
});

test('"not ready" needs a note, which the learner sees', async () => {
  const { me, prakash, request } = await readyRamesh();
  const { id } = await request();
  assert.equal((await prakash.post(`/approvals/${id}`, { action: 'not_ready' })).status, 409);
  assert.equal((await prakash.post(`/approvals/${id}`, { action: 'not_ready', note: 'Practise draining the tank.' })).status, 200);
  assert.equal(await request(), undefined);
  const { learning } = await nextSkill(me);
  assert.deepEqual([learning.waiting, learning.canAsk, learning.assessorNote], [false, true, 'Practise draining the tank.']);
  await me.post('/workers/me/approval');
  assert.equal((await nextSkill(me)).learning.assessorNote, null);
});

test('no one is approved while the checklist is not', async () => {
  const prakash = await app.as('prakash');
  await decide(prakash, 'checklist-geyser', 'send_back', { comment: 'Redo.' });
  const [sanjay] = (await prakash.get('/approvals')).body.requests;
  assert.deepEqual(sanjay.missing, ['checklist_incomplete']);
  const ticked = sanjay.checklist.map((i) => i.id);
  assert.equal((await prakash.post(`/approvals/${sanjay.id}`, { action: 'approve', ticked })).status, 409);
});
