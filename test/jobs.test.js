// Posting a job and seeing who can take it.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import samples from '../data/samples/notes.json' with { type: 'json' };
import { form, startApp } from './helpers.js';

let app;
before(async () => { app = await startApp(); });
after(() => app.close());
beforeEach(() => app.reset());

const [NO_PRICE] = samples.filter((s) => s.kind === 'job').map((s) => s.text);
const reply = (extra = {}) => ({
  trade: 'geyser', fault: null, area: 'wakad', daysFromToday: 0, time: '11:00', labourRupees: null,
  notes: '', transcript: NO_PRICE, language: 'English', ...extra,
});

const card = (extra = {}) => ({
  trade: 'geyser', fault: null, area: 'wakad', date: '2026-09-15', time: '14:00', labourRupees: 1000, notes: '', ...extra,
});

test('the plan sentence fills the card, asks for the price and shows Suresh, Imran and Vijay', async () => {
  const patil = await app.as('patil');
  app.ai.answer = () => reply();
  const read = await patil.post('/jobs/read', form({ note: NO_PRICE }));
  assert.equal(read.status, 200);
  assert.deepEqual(read.body.card, {
    trade: 'geyser', fault: null, area: 'wakad', time: '11:00', labourRupees: null, notes: '', date: '2026-09-15',
  });
  assert.match(app.ai.calls[0].input[0].text, /It is now Tuesday,? 15 September 2026.*09:00/);
  assert.equal((await patil.get('/jobs')).body.active.length, 0, 'reading saves nothing');

  const { labourRupees, ...rest } = read.body.card;
  assert.equal((await patil.post('/jobs', { ...rest, labourRupees })).status, 400, 'no price yet');
  assert.equal((await patil.post('/jobs', { ...rest, labourRupees: 1000 })).status, 201);

  const [job] = (await patil.get('/jobs')).body.active;
  assert.equal(job.status, 'posted');
  assert.deepEqual(job.candidates.map((c) => c.name), ['Suresh', 'Imran', 'Vijay']);
  assert.deepEqual(job.candidates.map((c) => c.score), [0.84, 0.8, 0.73]);
  assert.equal(job.candidates[0].reason.key, 'most_proven');
  assert.equal(job.candidates[0].reason.trade, 'Geyser');
  const why = Object.fromEntries(job.leftOut.map((p) => [p.name, p.why]));
  assert.deepEqual(why, { Sanjay: 'learning', Deepak: 'far', Ganesh: 'busy' });
});

test('the card is checked by our code, not trusted from the AI', async () => {
  const patil = await app.as('patil');
  app.ai.answer = () => reply({
    trade: null, fault: 'geyser_not_heating', time: 'eleven', daysFromToday: 400, labourRupees: 7, notes: 'x'.repeat(900),
  });
  const { card: found } = (await patil.post('/jobs/read', form({ note: 'geyser cold' }))).body;
  assert.equal(found.trade, 'geyser', 'taken from the fault');
  assert.equal(found.time, null);
  assert.equal(found.date, null);
  assert.equal(found.labourRupees, null);
  assert.equal(found.notes.length, 500);

  app.ai.answer = () => reply({ trade: 'ac', fault: 'geyser_not_heating', time: '9:30', daysFromToday: 1 });
  const other = (await patil.post('/jobs/read', form({ note: 'ac job' }))).body.card;
  assert.deepEqual([other.fault, other.time, other.date], [null, '09:30', '2026-09-16']);
});

test('a note that cannot be read leaves the form to the person', async () => {
  const patil = await app.as('patil');
  app.ai.answer = () => new Response('{"error":{"code":"service_unavailable"}}', { status: 503 });
  assert.deepEqual((await patil.post('/jobs/read', form({ note: NO_PRICE }))).body,
    { manual: true, reason: 'unavailable' });
  assert.equal((await patil.post('/jobs/read', form({ note: '  ' }))).status, 400);
});

test('a bad card is refused', async () => {
  const patil = await app.as('patil');
  for (const bad of [
    { trade: 'roof' }, { fault: 'ac_noise' }, { area: 'mumbai' }, { date: '15/09' }, { time: '25:00' },
    { date: '2026-09-14' }, { date: '2027-01-01' }, { labourRupees: 99 }, { labourRupees: '1000' },
    { notes: 'x'.repeat(501) },
  ]) {
    assert.equal((await patil.post('/jobs', card(bad))).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal((await patil.post('/jobs', card())).status, 201);
});

test('only the contractor posts and reads jobs', async () => {
  for (const id of ['ramesh', 'kulkarni', 'prakash']) {
    const person = await app.as(id);
    assert.equal((await person.post('/jobs', card())).status, 403, id);
    assert.equal((await person.post('/jobs/read', form({ note: 'x' }))).status, 403, id);
    assert.equal((await person.get('/jobs/new')).status, 403, id);
  }
  assert.equal(app.ai.calls.length, 0);
});
