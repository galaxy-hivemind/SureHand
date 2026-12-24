import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { once } from 'node:events';
import en from '../public/text/en.json' with { type: 'json' };

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else delete process.env.DATABASE_URL;
delete process.env.VERCEL;
delete process.env.SESSION_SECRET;
process.env.PGLITE_DIR = 'memory';

const { default: app } = await import('../src/app.js');
const { closeDb, getDb } = await import('../src/db.js');
const { signToken } = await import('../src/auth.js');
const { accounts } = await import('../src/data.js');
const { ROOM_HOURS } = await import('../src/store.js');

let server;
let base;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  await closeDb();
});

const send = (path, { token, body, method = body ? 'POST' : 'GET' } = {}) =>
  fetch(base + path, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
const get = async (path, token) => (await send(path, { token })).json();
const newRoom = async () => (await (await send('/api/rooms', { method: 'POST' })).json()).code;
const login = async (room, id, pin = '1234') => send('/api/login', { body: { room, id, pin } });
const tokenFor = async (room, id) => (await (await login(room, id)).json()).token;

const SUPERVISORS = ['skill_reviewer', 'lesson_reviewer', 'assessor'];
// Each screen's data, and the only roles that may read it.
const SCREENS = {
  '/api/workers/me/profile': ['worker'],
  '/api/jobs': ['contractor', 'customer'],
  '/api/reviews': SUPERVISORS,
  '/api/approvals': ['assessor'],
};

test('15 login cards, each showing its PIN', async () => {
  const cards = await get('/api/accounts');
  assert.equal(cards.length, 15);
  assert.ok(cards.every((c) => c.id && c.name && c.role && c.purpose && c.pin === '1234'));
  assert.ok(cards.every((c) => !('worker' in c)), 'no profile data before login');
});

test('every account logs in, reaches its own screen and is refused the others', async () => {
  const room = await newRoom();
  for (const account of accounts) {
    const response = await login(room, account.id);
    assert.equal(response.status, 200, account.id);
    const { token, person } = await response.json();
    assert.deepEqual(person, { id: account.id, name: account.name, role: account.role });
    assert.equal((await get('/api/room', token)).me.id, account.id);
    for (const [path, roles] of Object.entries(SCREENS)) {
      const expected = roles.includes(account.role) ? 200 : 403;
      assert.equal((await send(path, { token })).status, expected, `${account.id} ${path}`);
    }
  }
});

test('wrong PIN, unknown ID and unknown room are refused', async () => {
  const room = await newRoom();
  assert.equal((await login(room, 'ramesh', '0000')).status, 401);
  assert.equal((await login(room, 'nobody')).status, 401);
  assert.equal((await send('/api/login', { body: { room, id: 'ramesh' } })).status, 401);
  assert.equal((await login('ZZZZZZ', 'ramesh')).status, 404);
  assert.equal((await send('/api/login', { method: 'POST' })).status, 404);
});

test('no token, a forged token or an expired one is refused', async () => {
  const room = await newRoom();
  const token = await tokenFor(room, 'ramesh');
  const [, signature] = token.split('.');
  const forged = `${Buffer.from(JSON.stringify({ id: 'prakash', room, expires: Date.now() + 1e6 })).toString('base64url')}.${signature}`;
  const expired = await signToken({ id: 'ramesh', room }, Date.now() - (ROOM_HOURS + 1) * 3600_000);
  const stranger = await signToken({ id: 'mallory', room });
  for (const bad of [undefined, 'junk', 'a.b.c', `${token}x`, `${token.slice(0, -2)}é`, forged, expired, stranger]) {
    for (const path of ['/api/room', ...Object.keys(SCREENS)]) {
      const response = await fetch(base + path, {
        headers: bad ? { Authorization: `Bearer ${bad}` } : {},
      });
      assert.equal(response.status, 401, `${bad} ${path}`);
    }
  }
  assert.equal((await send('/api/room/reset', { method: 'POST' })).status, 401);
  assert.equal((await send('/api/room/scene', { body: { scene: 2 } })).status, 401);
});

test('two people share one room, and another room is untouched', async () => {
  const [mine, other] = [await newRoom(), await newRoom()];
  const [patil, prakash, elsewhere] = [
    await tokenFor(mine, 'patil'), await tokenFor(mine, 'prakash'), await tokenFor(other, 'patil'),
  ];
  const before = await get('/api/room', prakash);
  assert.equal(before.scene, 1);
  assert.match(before.now, /^2026-09-15T03:3/, '09:00 in India');

  assert.equal((await send('/api/room/scene', { token: patil, body: { scene: 3 } })).status, 200);
  const seen = await get('/api/room', prakash);
  assert.equal(seen.scene, 3);
  assert.equal(seen.me.id, 'prakash');
  assert.match(seen.now, /^2026-11-10T03:3/);
  assert.equal(seen.version, before.version + 1, 'other tabs notice');
  assert.equal((await get('/api/room', elsewhere)).scene, 1);
  assert.equal((await get(`/api/rooms/${mine}`)).scene, 3);

  for (const scene of [0, 4, '2', null]) {
    assert.equal((await send('/api/room/scene', { token: patil, body: { scene } })).status, 400, String(scene));
  }
  const reset = await (await send('/api/room/reset', { token: prakash, method: 'POST' })).json();
  assert.equal(reset.scene, 1);
});

test('each home screen shows the right things', async () => {
  const room = await newRoom();
  const home = async (id, path) => get(path, await tokenFor(room, id));

  const ramesh = await home('ramesh', '/api/workers/me/profile');
  assert.deepEqual(ramesh.trades, [{ name: 'AC', status: 'proven', verifiedJobs: 45, waiting: false }]);
  assert.equal(ramesh.skills.length, 7);
  const suresh = await home('suresh', '/api/workers/me/profile');
  assert.deepEqual(suresh.bookings.map((job) => job.fault), ['Water too hot', 'Not heating', 'Valve keeps leaking']);

  const meena = await home('meena', '/api/reviews');
  assert.equal(meena.kind, 'skillList');
  assert.deepEqual(meena.items.map((i) => i.status), ['approved', 'approved', 'waiting', 'waiting', 'waiting']);
  assert.equal(meena.items[0].decidedBy, 'Meena');
  const joseph = await home('joseph', '/api/reviews');
  assert.deepEqual(joseph.items.map((i) => [i.kind, i.status]), [['lesson', 'waiting'], ['lesson', 'approved']]);
  const prakash = await home('prakash', '/api/reviews');
  assert.ok(prakash.items.every((i) => i.kind === 'checklist'));
  const { requests } = await home('prakash', '/api/approvals');
  assert.deepEqual(requests.map((r) => [r.name, r.trade, r.trainer, r.quizPassed]), [['Sanjay', 'Geyser', 'Imran', true]]);

  const patil = await home('patil', '/api/jobs');
  assert.equal(patil.upcoming.length, 7);
  assert.equal(patil.recent.length, 5);
});

test('the signing key is made once, kept in the database and never sent out', async () => {
  const room = await newRoom();
  const db = await getDb();
  const { rows } = await db.query('select value from app_secrets');
  assert.equal(rows.length, 1);
  const token = await tokenFor(room, 'patil');
  for (const path of [`/api/rooms/${room}`, '/api/room', '/api/jobs', '/api/accounts']) {
    assert.ok(!(await (await send(path, { token })).text()).includes(rows[0].value), path);
  }
});

test('a room saved by an older version asks to start again', async () => {
  const db = await getDb();
  await db.query(`insert into rooms (id, state) values ('PASTVR', '{"syncTest":{}}')`);
  assert.equal((await send('/api/rooms/PASTVR')).status, 410);
  assert.equal((await login('PASTVR', 'ramesh')).status, 410);
});

test('every piece of screen text the pages ask for exists', () => {
  const read = (dir) => fs.readdirSync(new URL(dir, import.meta.url), { recursive: true })
    .filter((name) => /\.(js|html)$/.test(name))
    .map((name) => fs.readFileSync(new URL(`${dir}${name}`, import.meta.url), 'utf8'))
    .join('\n');
  const source = read('../public/');
  const used = [
    ...source.matchAll(/\bt\('([a-z_]+\.[a-z_0-9]+)'/g),
    ...source.matchAll(/data-text="([^"]+)"/g),
    ...source.matchAll(/'((?:menu|login|logout|review|record|work|jobs|post|learn|visit|teach|worker|customer|demo|start|app|toast|confirm)\.[a-z_0-9]+)'/g),
  ].map((match) => match[1]);
  const dynamic = [
    ...[...new Set(accounts.map((a) => a.role))].map((role) => `role.${role}`),
    ...['approved', 'waiting', 'sent_back', 'proven', 'field_trained', 'learning'].map((s) => `status.${s}`),
    ...['limit', 'room_limit', 'unavailable', 'unreadable', 'no_key'].flatMap((r) => [`work.reason.${r}`, `post.reason.${r}`]),
    ...['far', 'busy', 'learning', 'declined'].map((why) => `jobs.why.${why}`),
    ...['before', 'after'].flatMap((k) => [`jobs.photo.${k}`, `jobs.add.${k}`, `jobs.replace.${k}`]),
    ...['complaint', 'mismatch', 'unsafe_site'].map((r) => `jobs.held.${r}`),
    ...['match', 'missing', 'mismatch', 'not_checked'].map((r) => `jobs.check.${r}`),
    ...['paid', 'worker', 'trainer', 'platform', 'yours'].map((r) => `jobs.split.${r}`),
    ...['match', 'demand', 'ease', 'pay'].map((r) => `learn.part.${r}`),
    ...['had', 'practised', 'watched', 'missing'].map((r) => `learn.state.${r}`),
    ...['swap', 'cash'].map((r) => `learn.deal.${r}`),
    ...['requested', 'agreed', 'done', 'declined'].map((r) => `visit.status.${r}`),
    ...['lesson_not_approved', 'quiz_not_passed', 'skills_not_practised', 'checklist_incomplete'].map((r) => `review.missing.${r}`),
    ...['draft', 'posted', 'offered', 'accepted', 'started', 'proof_sent', 'customer_ok', 'completed', 'cancelled', 'held'].map((s) => `jobs.status.${s}`),
    ...['trade', 'area', 'date', 'time', 'labour'].map((f) => `post.${f}`),
    ...['most_proven', 'closest', 'on_time', 'new_close', 'new'].map((r) => `reason.${r}`),
    ...['voice', 'text', 'photo', 'manual'].map((source) => `work.source.${source}`),
    ...['ac', 'geyser', 'washing_machine', 'water_purifier', 'refrigerator'].map((id) => `trade.${id}`),
    ...['offer', 'booked', 'work', 'check', 'paid'].map((step) => `jobs.step.${step}`),
    ...['lesson', 'quiz', 'visits', 'approval'].map((step) => `learn.journey.${step}`),
    ...['reset', 'prepare'].flatMap((q) => [`confirm.${q}_title`, `confirm.${q}_body`]),
  ];
  assert.ok(used.length > 50);
  assert.deepEqual([...used, ...dynamic].filter((key) => !(key in en)), []);
});
