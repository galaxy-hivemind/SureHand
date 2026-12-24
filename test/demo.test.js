// The whole walkthrough, three times, on the saved AI replies only.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import samples from '../data/samples/notes.json' with { type: 'json' };
import { startApp } from './helpers.js';

let app;
before(async () => {
  app = await startApp();
  process.env.AI_MODE = 'replay';
});
after(() => app.close());

const sample = (id) => samples.find((s) => s.id === id).text;
const picture = (name) => new Blob([fs.readFileSync(new URL(`../public/samples/${name}.jpg`, import.meta.url))], { type: 'image/jpeg' });
const form = (fields) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value, ...(value instanceof Blob ? ['photo.jpg'] : []));
  return data;
};
const ok = async (request) => {
  const { status, body } = await request;
  assert.ok(status < 300, `${status} ${JSON.stringify(body)}`);
  return body;
};

async function walkthrough() {
  const ramesh = await app.as('ramesh');
  const [suresh, prakash, patil, kulkarni] = await Promise.all(
    ['suresh', 'prakash', 'patil', 'kulkarni'].map((id) => app.as(id, ramesh.code)));
  await ok(ramesh.post('/room/prepare'));
  const geyserMatch = async () => (await ok(ramesh.get('/workers/me/profile'))).match.find((m) => m.name === 'Geyser').percent;
  const next = () => ok(ramesh.get('/workers/me/next-skill'));

  // 1. The AC note adds three skills with proof: geyser match 40% to 70%.
  assert.equal(await geyserMatch(), 40);
  const read = await ok(ramesh.post('/workers/me/evidence', form({ note: sample('ramesh-ac') })));
  assert.equal(read.draft.from, 'recorded');
  const fresh = read.draft.suggestions.filter((s) => !s.already);
  assert.equal(fresh.length, 3);
  await ok(ramesh.patch('/workers/me/skills', { draft: read.draft.id, add: fresh.map((s) => s.skill) }));
  assert.equal(await geyserMatch(), 70);

  // 2. Winter warning, geyser 0.74, three gaps, the two-skill visit first.
  const before = await next();
  assert.equal(before.warnings[0].trade, 'AC');
  assert.equal(before.options[0].score, 0.74);
  assert.equal(before.learning.gapCount, 3);
  assert.deepEqual(before.learning.visits.map((v) => [v.status, v.covers.length]), [['agreed', 2], ['agreed', 1]]);

  // 3. Suresh marks both visits practised: gap 3, 1, 0 and two credits.
  await ok(suresh.post('/room/scene', { scene: 2 }));
  const gaps = [before.learning.gapCount];
  for (const visit of before.learning.visits) {
    const marks = Object.fromEntries(visit.covers.map((s) => [s.id, 'practised']));
    await ok(suresh.post(`/visits/${visit.id}/complete`, { marks }));
    gaps.push((await next()).learning.gapCount);
  }
  assert.deepEqual(gaps, [3, 1, 0]);
  assert.equal((await ok(suresh.get('/workers/me/teaching'))).credits, 2);

  // 4. Ramesh asks; Prakash ticks the checklist and approves.
  await ok(ramesh.post('/workers/me/approval'));
  const request = (await ok(prakash.get('/approvals'))).requests.find((r) => r.name === 'Ramesh');
  await ok(prakash.post(`/approvals/${request.id}`, { action: 'approve', ticked: request.checklist.map((i) => i.id) }));
  const profile = await ok(ramesh.get('/workers/me/profile'));
  assert.equal(profile.trades.find((t) => t.name === 'Geyser').status, 'field_trained');

  // 5. Patil's spoken job: Suresh, Imran and Ramesh with a "new" badge.
  await ok(patil.post('/room/scene', { scene: 3 }));
  const spoken = await ok(patil.post('/jobs/read', form({ note: sample('job-full') })));
  assert.equal(spoken.from, 'recorded');
  assert.equal(spoken.card.labourRupees, 1000);
  const { id } = await ok(patil.post('/jobs', spoken.card));
  const job = async () => (await ok(patil.get('/jobs'))).active.find((j) => j.id === id);
  assert.deepEqual((await job()).candidates.map((c) => [c.name, c.badge]), [['Suresh', null], ['Imran', null], ['Ramesh', 'new']]);

  // 6. Ramesh does the job; the customer and contractor confirm.
  await ok(patil.post(`/jobs/${id}/offers`, { workerId: 'ramesh' }));
  await ok(ramesh.post(`/offers/${id}/respond`, { accept: true }));
  await ok(ramesh.post(`/jobs/${id}/media`, form({ kind: 'before', photo: picture('geyser-before') })));
  await ok(ramesh.post(`/jobs/${id}/status`, { to: 'started' }));
  await ok(ramesh.post(`/jobs/${id}/media`, form({ kind: 'after', photo: picture('geyser-after') })));
  await ok(ramesh.post(`/jobs/${id}/status`, { to: 'proof_sent' }));
  assert.deepEqual([(await job()).photoCheck.result, (await job()).photoCheck.from], ['match', 'recorded']);
  await ok(kulkarni.post(`/jobs/${id}/status`, { to: 'customer_ok', working: true }));
  await ok(patil.post(`/jobs/${id}/status`, { to: 'completed' }));
  const { split } = await job();
  assert.deepEqual([split.contractorPays, split.worker, split.platform], [110_000, 100_000, 10_000]);
}

for (const run of [1, 2, 3]) {
  test(`the walkthrough runs from start to finish (run ${run})`, async () => {
    await walkthrough();
    assert.equal(app.ai.calls.length, 0, 'nothing is sent to Google');
  });
}

test('preparing twice gives the same starting point', async () => {
  const ramesh = await app.as('ramesh');
  await ok(ramesh.post('/room/prepare'));
  await ok(ramesh.post('/room/prepare'));
  const { learning } = await ok(ramesh.get('/workers/me/next-skill'));
  assert.deepEqual(learning.visits.map((v) => v.status), ['agreed', 'agreed']);
  assert.equal(learning.quizPassed, true);
});
