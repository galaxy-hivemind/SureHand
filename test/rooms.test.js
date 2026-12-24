import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

// TEST_DATABASE_URL runs the same tests through `pg`. Use a throwaway database.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else delete process.env.DATABASE_URL;
delete process.env.VERCEL;
process.env.PGLITE_DIR = 'memory';
process.env.CRON_SECRET = 'test-cron-secret';
process.env.GEMINI_API_KEY = 'test-key-that-must-not-leak';

// Tests never call Google: this stands in for it and records what was asked.
const realFetch = globalThis.fetch;
let googleStatus = 200;
const googleCalls = [];
globalThis.fetch = (url, options) => {
  if (!String(url).startsWith('https://generativelanguage.googleapis.com/')) return realFetch(url, options);
  googleCalls.push(String(url));
  return Promise.resolve(new Response('{}', { status: googleStatus }));
};

const { default: app } = await import('../src/app.js');
const { closeDb, databaseKind, getDb } = await import('../src/db.js');
const store = await import('../src/store.js');
const { MAX_MEDIA_PER_ROOM, MAX_ROOMS } = store;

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

const call = (path, options) => fetch(base + path, { redirect: 'manual', ...options });
const post = (path, body) => call(path, {
  method: 'POST',
  ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
});
const newRoom = async () => (await post('/api/rooms')).json();
const readRoom = async (code) => (await call(`/api/rooms/${code}`)).json();
const upload = (code, bytes, type = 'audio/webm;codecs=opus') => {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), 'note');
  return call(`/api/rooms/${code}/media`, { method: 'POST', body: form });
};
const sound = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));

test('a new room has a 6-letter code and fresh state', async () => {
  const response = await post('/api/rooms');
  assert.equal(response.status, 201);
  const room = await response.json();
  assert.match(room.code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(room.scene, 1);
  assert.deepEqual(room.media, []);
  assert.equal(room.state, undefined, 'the rest of the room needs a login');
  const { state } = await store.readRoom(room.code);
  assert.equal(state.clock.scene, 1);
  assert.equal(Object.keys(state.workers).length, 10);
  assert.equal((await readRoom(room.code.toLowerCase())).code, room.code);
});

test('unknown and malformed room codes are refused', async () => {
  for (const code of ['ZZZZZZ', 'abc', "A'--"]) {
    assert.equal((await call(`/api/rooms/${encodeURIComponent(code)}`)).status, 404, code);
  }
  assert.equal((await call('/api/rooms/ZZZZZZ/version')).status, 404);
  assert.equal((await call('/api/nothing')).status, 404);
});

const addOne = (state) => ({ ...state, counter: (state.counter ?? 0) + 1 });

test('changes made at the same moment are all kept', async () => {
  const { code } = await newRoom();
  await Promise.all(Array.from({ length: 8 }, () => store.changeRoom(code, addOne)));
  const room = await store.readRoom(code);
  assert.equal(room.state.counter, 8);
  assert.equal(room.version, 9);
});

test('a recording comes back byte for byte, and bumps the version', async () => {
  const { code, version } = await newRoom();
  const saved = await upload(code, sound);
  assert.equal(saved.status, 201);
  const { id } = await saved.json();
  const room = await readRoom(code);
  assert.equal(room.version, version + 1);
  assert.deepEqual(room.media, [{ id, kind: 'voice', mime: 'audio/webm', size: sound.length }]);
  const file = await call(`/api/rooms/${code}/media/${id}`);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'audio/webm');
  assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), sound);
});

test('byte ranges work, which Safari needs for audio', async () => {
  const { code } = await newRoom();
  const { id } = await (await upload(code, sound, 'audio/mp4')).json();
  const url = `/api/rooms/${code}/media/${id}`;
  const part = await call(url, { headers: { Range: 'bytes=0-1' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 0-1/${sound.length}`);
  assert.deepEqual(Buffer.from(await part.arrayBuffer()), sound.subarray(0, 2));
  const tail = await call(url, { headers: { Range: 'bytes=4990-' } });
  assert.deepEqual(Buffer.from(await tail.arrayBuffer()), sound.subarray(4990));
  assert.equal((await call(url, { headers: { Range: 'bytes=9000-' } })).status, 416);
});

test('one room cannot read another room\'s recording', async () => {
  const [mine, other] = [await newRoom(), await newRoom()];
  const { id } = await (await upload(mine.code, sound)).json();
  assert.equal((await call(`/api/rooms/${other.code}/media/${id}`)).status, 404);
  assert.equal((await call(`/api/rooms/${mine.code}/media/not-an-id`)).status, 404);
});

test('only small audio files are accepted', async () => {
  const { code } = await newRoom();
  assert.equal((await upload(code, '<script>1</script>', 'text/html')).status, 415);
  assert.equal((await upload(code, sound, 'image/svg+xml')).status, 415);
  assert.equal((await upload(code, Buffer.alloc(2_000_001), 'audio/mp4')).status, 413);
  assert.equal((await post(`/api/rooms/${code}/media`)).status, 400);
  assert.deepEqual((await readRoom(code)).media, []);
});

test('a room holds a limited number of recordings', async () => {
  const { code } = await newRoom();
  for (let i = 0; i < MAX_MEDIA_PER_ROOM; i++) assert.equal((await upload(code, 'x')).status, 201);
  assert.equal((await upload(code, 'x')).status, 409);
});

test('reset clears one room and leaves others alone', async () => {
  const [mine, other] = [await newRoom(), await newRoom()];
  for (const { code } of [mine, other]) {
    await store.changeRoom(code, addOne);
    await upload(code, sound);
  }
  const reset = await store.resetRoom(mine.code);
  assert.equal(reset.state.counter, undefined);
  assert.deepEqual(reset.media, []);
  const untouched = await store.readRoom(other.code);
  assert.equal(untouched.state.counter, 1);
  assert.equal(untouched.media.length, 1);
});

test('the clean-up needs the secret and removes only old rooms', async () => {
  const [old, fresh] = [await newRoom(), await newRoom()];
  await upload(old.code, sound);
  const db = await getDb();
  await db.query("update rooms set created_at = now() - interval '49 hours' where id = $1", [old.code]);
  assert.equal((await call(`/api/rooms/${old.code}`)).status, 404, 'expired rooms are hidden at once');
  assert.equal((await call('/api/cron/cleanup')).status, 401);
  assert.equal((await call('/api/cron/cleanup', { headers: { authorization: 'Bearer wrong' } })).status, 401);
  const cleaned = await call('/api/cron/cleanup', { headers: { authorization: 'Bearer test-cron-secret' } });
  assert.ok((await cleaned.json()).deleted >= 1);
  const { rows } = await db.query('select count(*)::int as n from media where room_id = $1', [old.code]);
  assert.equal(rows[0].n, 0, 'its recordings go with it');
  assert.equal((await call(`/api/rooms/${fresh.code}`)).status, 200);
});

test('the number of rooms is capped, and the newest always work', async () => {
  const db = await getDb();
  await db.query(
    `insert into rooms (id, state, created_at)
     select 'FILL' || n, '{}', now() - interval '1 hour' from generate_series(1, $1::int) as n`,
    [MAX_ROOMS],
  );
  const room = await newRoom();
  const { rows } = await db.query('select count(*)::int as n from rooms');
  assert.equal(rows[0].n, MAX_ROOMS);
  assert.equal((await call(`/api/rooms/${room.code}`)).status, 200);
});

test('health says what is set up without showing any secret', async () => {
  const response = await call('/api/health');
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.ok(!text.includes('test-key-that-must-not-leak') && !text.includes('test-cron-secret'));
  const health = JSON.parse(text);
  assert.equal(health.ok, true);
  assert.equal(health.geminiKey, true);
  assert.deepEqual(health.sampleData, { trades: 5, skills: 25, workers: 10, jobs: 60 });
  assert.deepEqual(health.geminiModels, {
    'gemini-helium': 'available',
    'gemini-3.5-flash-lite': 'available',
  });
  assert.ok(googleCalls.every((url) => !url.includes('test-key')), 'the key is never put in a URL');
});

test('health reports a rejected key, and remembers a good answer', async () => {
  const before = googleCalls.length;
  await call('/api/health');
  assert.equal(googleCalls.length, before, 'Google is not asked again for a while');
  process.env.GEMINI_API_KEY = 'another-test-key';
  googleStatus = 400;
  const health = await (await call('/api/health')).json();
  assert.equal(health.geminiModels['gemini-helium'], 'key rejected');
});

test('the QR code and the pages are served', async () => {
  const { code } = await newRoom();
  const qr = await call(`/api/rooms/${code}/qr.svg`);
  assert.match(qr.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(await qr.text(), /<svg/);
  const pages = ['/', '/guide.html', '/recorder.html', '/health.html', '/js/home.js', '/js/shell.js', '/css/app.css', '/text/en.json',
    ...['worker', 'contractor', 'supervisor', 'customer'].map((role) => `/${role}/index.html`)];
  for (const path of pages) assert.equal((await call(path)).status, 200, path);
});

test('on Vercel a missing database is an error, not a silent local file', () => {
  assert.equal(databaseKind({ VERCEL: '1' }), 'missing');
  assert.equal(databaseKind({ VERCEL: '1', DATABASE_URL: 'postgres://x' }), 'postgres');
  assert.equal(databaseKind({}), 'pglite');
});
