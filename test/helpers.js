// Shared by the API tests. Importing this starts nothing.
import { once } from 'node:events';

// Starts the app on a spare port, with a stand-in for Google. Nothing is sent out.
export async function startApp() {
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  else delete process.env.DATABASE_URL;
  delete process.env.VERCEL;
  delete process.env.AI_MODE;
  process.env.PGLITE_DIR = 'memory';
  process.env.GEMINI_API_KEY = 'test-key';

  const ai = { calls: [], answer: () => ({}) }; // answer(model, body) -> the reply object
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input.url ?? input);
    if (!url.startsWith('https://generativelanguage.googleapis.com/')) return realFetch(input, init);
    const body = JSON.parse(await new Request(input, init).text());
    ai.calls.push(body);
    const reply = ai.answer(body.model, body);
    if (reply instanceof Response) return reply;
    return new Response(
      JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(reply) }] }] }),
      { headers: { 'content-type': 'application/json' } },
    );
  };

  const { default: app } = await import('../src/app.js');
  const { closeDb, getDb } = await import('../src/db.js');
  const { savedReplies } = await import('../src/ai/client.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  async function newRoom() {
    return (await (await fetch(`${base}/api/rooms`, { method: 'POST' })).json()).code;
  }

  // A signed-in person. as('patil', room) joins an existing room.
  async function as(id, room) {
    const code = room ?? (await newRoom());
    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room: code, id, pin: '1234' }),
    });
    const { token } = await login.json();
    const send = async (method, path, body) => {
      const form = body instanceof FormData;
      const response = await fetch(`${base}/api${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body && !form && { 'Content-Type': 'application/json' }) },
        body: body && !form ? JSON.stringify(body) : body,
      });
      return { status: response.status, body: await response.json() };
    };
    return {
      code,
      get: (path) => send('GET', path),
      post: (path, body) => send('POST', path, body),
      patch: (path, body) => send('PATCH', path, body),
    };
  }

  async function reset() {
    ai.calls.length = 0;
    savedReplies.length = 0;
    await (await getDb()).query('delete from ai_usage');
  }

  const close = async () => {
    server.close();
    await closeDb();
  };
  return { as, newRoom, ai, savedReplies, reset, close, base };
}

export const form = (fields) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};
