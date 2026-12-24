// A job from offer to payment, and every way it can be stopped.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './helpers.js';

let app;
let store;
before(async () => {
  app = await startApp();
  store = await import('../src/store.js');
});
after(() => app.close());
beforeEach(async () => {
  await app.reset();
  app.ai.answer = () => ({ result: 'match', reasons: ['Same geyser.'] });
});

const card = (extra = {}) => ({
  trade: 'geyser', fault: 'geyser_not_heating', area: 'wakad', date: '2026-09-15', time: '14:00', labourRupees: 1000, notes: '', ...extra,
});
const photo = (kind, text = `${kind} photo`, type = 'image/jpeg') => {
  const data = new FormData();
  data.append('kind', kind);
  data.append('photo', new Blob([Buffer.from(text)], { type }), 'p.jpg');
  return data;
};
// Moves the room's clock forward.
const later = (code, minutes) =>
  store.changeRoom(code, (state) => ({ ...state, clock: { ...state.clock, since: state.clock.since - minutes * 60_000 } }));

async function posted(extra) {
  const patil = await app.as('patil');
  const { id } = (await patil.post('/jobs', card(extra))).body;
  const join = (name) => app.as(name, patil.code);
  const job = async () => (await patil.get('/jobs')).body.active.find((j) => j.id === id);
  const status = (person, to, extraBody) => person.post(`/jobs/${id}/status`, { to, ...extraBody });
  return { patil, id, join, job, status, code: patil.code };
}

const mine = async (worker, id) => (await worker.get('/workers/me/profile')).body.jobs.find((j) => j.id === id);

async function proofSent(extra) {
  const run = await posted(extra);
  const { patil, id, join, status } = run;
  const suresh = await join('suresh');
  await patil.post(`/jobs/${id}/offers`, { workerId: 'suresh' });
  await suresh.post(`/offers/${id}/respond`, { accept: true });
  await suresh.post(`/jobs/${id}/media`, photo('before'));
  await status(suresh, 'started');
  await suresh.post(`/jobs/${id}/media`, photo('after'));
  await status(suresh, 'proof_sent');
  return { ...run, suresh, kulkarni: await join('kulkarni') };
}

test('Suresh completes Patil\'s job and the split is ₹1,100 / ₹950 / ₹150', async () => {
  const { patil, id, join, job, status } = await posted();
  const suresh = await join('suresh');
  const kulkarni = await join('kulkarni');
  assert.equal((await patil.post(`/jobs/${id}/offers`, { workerId: 'suresh' })).status, 201);
  const offer = (await suresh.get('/workers/me/profile')).body.offers[0];
  assert.deepEqual([offer.id, offer.actions], [id, ['accept', 'decline']]);
  assert.ok(offer.offerSecondsLeft > 890 && offer.offerSecondsLeft <= 900, 'fifteen minutes to answer');
  assert.equal((await suresh.post(`/offers/${id}/respond`, { accept: true })).status, 200);
  assert.equal((await job()).held, 110_000);

  assert.equal((await status(suresh, 'started')).status, 409, 'no before photo yet');
  assert.equal((await suresh.post(`/jobs/${id}/media`, photo('before'))).status, 201);
  assert.equal((await status(suresh, 'started')).status, 200);
  assert.equal((await status(suresh, 'proof_sent')).status, 409, 'no after photo yet');
  assert.equal(app.ai.calls.length, 0, 'a refused request spends nothing');
  await suresh.post(`/jobs/${id}/media`, photo('after'));
  assert.equal((await status(suresh, 'proof_sent')).status, 200);
  assert.equal(app.ai.calls.length, 1);
  assert.deepEqual((await job()).photoCheck, { result: 'match', reasons: ['Same geyser.'], from: 'live' });

  const asked = (await kulkarni.get('/jobs')).body.active[0];
  assert.deepEqual(asked.actions, ['confirm', 'complain']);
  assert.equal(asked.held, null, 'the customer is not shown money');
  assert.equal((await status(patil, 'completed')).status, 409, 'the customer comes first');
  assert.equal((await status(kulkarni, 'customer_ok', { working: true })).status, 200);
  assert.equal((await status(patil, 'completed')).status, 200);

  const done = await job();
  assert.deepEqual(done.split, { contractorPays: 110_000, worker: 95_000, trainer: 0, platform: 15_000, trainerId: null });
  assert.equal((await mine(suresh, id)).split.worker, 95_000);
  const profile = (await suresh.get('/workers/me/profile')).body;
  assert.deepEqual([profile.onTime, profile.acceptedJobs], [55, 61]);
  assert.equal(profile.trades[0].verifiedJobs, 52, 'proof counts only after 7 days');
  assert.equal((await job()).status, 'completed');
  await later(patil.code, 8 * 24 * 60);
  assert.equal((await suresh.get('/workers/me/profile')).body.trades[0].verifiedJobs, 53);
});

test('a declined offer goes back, and that worker is not offered it again', async () => {
  const { patil, id, join, job } = await posted();
  const imran = await join('imran');
  await patil.post(`/jobs/${id}/offers`, { workerId: 'imran' });
  await imran.post(`/offers/${id}/respond`, { accept: false });
  const open = await job();
  assert.deepEqual([open.status, open.declined], ['posted', ['Imran']]);
  assert.ok(!open.candidates.some((c) => c.id === 'imran'));
  assert.equal(open.leftOut.find((p) => p.name === 'Imran').why, 'declined');
  assert.equal((await patil.post(`/jobs/${id}/offers`, { workerId: 'imran' })).status, 409);
});

test('an offer runs out after 15 minutes', async () => {
  const { patil, id, join, job, code } = await posted();
  const imran = await join('imran');
  await patil.post(`/jobs/${id}/offers`, { workerId: 'imran' });
  await later(code, 16);
  assert.equal((await job()).status, 'posted');
  assert.equal((await imran.post(`/offers/${id}/respond`, { accept: true })).status, 409);
});

test('a confirmed job completes by itself after 24 hours', async () => {
  const { kulkarni, job, status, code } = await proofSent();
  await status(kulkarni, 'customer_ok', { working: true });
  await later(code, 23 * 60);
  assert.equal((await job()).status, 'customer_ok');
  await later(code, 2 * 60);
  const done = await job();
  assert.equal(done.status, 'completed');
  assert.equal(done.split.worker, 95_000);
});

test('a complaint holds the job and no money moves', async () => {
  const { patil, kulkarni, job, status, code } = await proofSent();
  assert.equal((await status(kulkarni, 'held')).status, 400, 'a reason is needed');
  assert.equal((await status(kulkarni, 'held', { reason: 'complaint' })).status, 200);
  assert.equal((await status(patil, 'completed')).status, 409);
  await later(code, 48 * 60);
  const held = await job();
  assert.deepEqual([held.status, held.split, held.heldReason], ['held', null, 'complaint']);
  assert.deepEqual((await store.readRoom(code)).state.ledger, []);
});

test('photos that do not match block release until retaken', async () => {
  app.ai.answer = () => ({ result: 'mismatch', reasons: ['Different rooms.'] });
  const { patil, suresh, kulkarni, id, job, status, code } = await proofSent();
  await status(kulkarni, 'customer_ok', { working: true });
  assert.ok(!(await job()).actions.includes('approve'));
  assert.equal((await status(patil, 'completed')).status, 409);
  await later(code, 48 * 60);
  assert.equal((await job()).status, 'customer_ok', 'the clock does not release it either');
  assert.equal((await suresh.post(`/jobs/${id}/media`, photo('after', 'x'))).status, 409, 'too late to retake');
});

test('a retaken photo is checked again', async () => {
  app.ai.answer = () => ({ result: 'missing', reasons: ['Too dark.'] });
  const { suresh, id, job } = await proofSent();
  assert.equal((await job()).photoCheck.result, 'missing');
  app.ai.answer = () => ({ result: 'match', reasons: [] });
  assert.equal((await suresh.post(`/jobs/${id}/media`, photo('after', 'clearer photo'))).status, 201);
  assert.equal((await job()).photoCheck.result, 'match');
});

test('the same file twice, or one used on another job, is caught by our own check', async () => {
  const { patil, suresh, join, id, job, status } = await proofSent();
  assert.equal((await job()).photoCheck.result, 'match');
  const second = (await patil.post('/jobs', card({ time: '18:00' }))).body.id;
  await patil.post(`/jobs/${second}/offers`, { workerId: 'suresh' });
  await suresh.post(`/offers/${second}/respond`, { accept: true });
  const calls = app.ai.calls.length;
  await suresh.post(`/jobs/${second}/media`, photo('before'));
  await suresh.post(`/jobs/${second}/status`, { to: 'started' });
  await suresh.post(`/jobs/${second}/media`, photo('after', 'new after photo'));
  await suresh.post(`/jobs/${second}/status`, { to: 'proof_sent' });
  const found = (await patil.get('/jobs')).body.active.find((j) => j.id === second).photoCheck;
  assert.deepEqual([found.result, found.from], ['mismatch', 'rule']);
  assert.match(found.reasons[0], /another job/);
  assert.equal(app.ai.calls.length, calls, 'no AI read was needed');
});

test('if the photo check cannot run, people still decide', async () => {
  app.ai.answer = () => new Response('{"error":{"code":"service_unavailable"}}', { status: 503 });
  const { patil, kulkarni, job, status } = await proofSent();
  assert.equal((await job()).photoCheck.result, 'not_checked');
  await status(kulkarni, 'customer_ok', { working: true });
  assert.equal((await status(patil, 'completed')).status, 200);
});

test('each person can only do their own part', async () => {
  const { patil, id, join, status } = await posted();
  const [suresh, imran, sanjay, kulkarni, prakash] = await Promise.all(
    ['suresh', 'imran', 'sanjay', 'kulkarni', 'prakash'].map(join));
  assert.equal((await patil.post(`/jobs/${id}/offers`, { workerId: 'sanjay' })).status, 409, 'a learner never works alone');
  assert.equal((await patil.post(`/jobs/${id}/offers`, { workerId: 'deepak' })).status, 409, 'too far');
  assert.equal((await patil.post(`/jobs/${id}/offers`, { workerId: 'patil' })).status, 400);
  assert.equal((await patil.post('/jobs/job_001/offers', { workerId: 'suresh' })).status, 404, 'history is fixed');
  assert.equal((await suresh.post(`/jobs/${id}/offers`, { workerId: 'suresh' })).status, 403);
  await patil.post(`/jobs/${id}/offers`, { workerId: 'suresh' });
  assert.equal((await imran.post(`/offers/${id}/respond`, { accept: true })).status, 409);
  assert.equal((await sanjay.post(`/offers/${id}/respond`, { accept: true })).status, 409);
  assert.equal((await kulkarni.post(`/offers/${id}/respond`, { accept: true })).status, 403);
  await suresh.post(`/offers/${id}/respond`, { accept: true });
  assert.equal((await imran.post(`/jobs/${id}/media`, photo('before'))).status, 409);
  assert.equal((await suresh.post(`/jobs/${id}/media`, photo('after'))).status, 409, 'not started');
  assert.equal((await suresh.post(`/jobs/${id}/media`, photo('before', 'x', 'text/html'))).status, 415);
  assert.equal((await status(imran, 'started')).status, 409);
  assert.equal((await status(patil, 'started')).status, 403);
  assert.equal((await status(kulkarni, 'completed')).status, 403);
  assert.equal((await status(suresh, 'customer_ok', { working: true })).status, 403);
  assert.equal((await prakash.post(`/jobs/${id}/status`, { to: 'held', reason: 'complaint' })).status, 403);
  assert.equal((await status(suresh, 'held', { reason: 'complaint' })).status, 400, 'not a worker\'s reason');
});
