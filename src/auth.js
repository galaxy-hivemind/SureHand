// Demo logins. The PINs are public, so this protects nothing real; it is here
// so the server, not the page, decides what each role may do.
import crypto from 'node:crypto';
import { accounts } from './data.js';
import { getDb } from './db.js';
import { HttpError, ROOM_HOURS } from './store.js';

export const SUPERVISORS = ['skill_reviewer', 'lesson_reviewer', 'assessor'];
export const publicPerson = ({ id, name, role }) => ({ id, name, role });

let stored;
// SESSION_SECRET if set. Otherwise one random key, made once and kept in the
// database, so every server instance signs the same way with nothing to set up.
async function signingKey() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  stored ??= (async () => {
    const db = await getDb();
    await db.query(
      "insert into app_secrets (name, value) values ('session', $1) on conflict (name) do nothing",
      [crypto.randomBytes(32).toString('hex')],
    );
    const { rows } = await db.query("select value from app_secrets where name = 'session'");
    return rows[0].value;
  })().catch((err) => {
    stored = undefined;
    throw err;
  });
  return stored;
}

const mac = (text, key) => Buffer.from(crypto.createHmac('sha256', key).update(text).digest('base64url'));

// A token says who, in which room, until when. The role is never taken from it.
export async function signToken({ id, room }, realNow = Date.now()) {
  const body = { id, room, expires: realNow + ROOM_HOURS * 3600_000 };
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
  return `${payload}.${mac(payload, await signingKey())}`;
}

export async function readToken(token, realNow = Date.now()) {
  const [payload, signature, extra] = String(token ?? '').split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = mac(payload, await signingKey());
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  const body = JSON.parse(Buffer.from(payload, 'base64url').toString());
  return body.expires > realNow ? body : null;
}

// Middleware: a valid token, and one of these roles (any role if none given).
export function requireRole(...roles) {
  return async (req, res, next) => {
    const token = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
    const session = token ? await readToken(token) : null;
    const account = session && accounts.find((a) => a.id === session.id);
    if (!account) throw new HttpError(401, 'Please log in again.');
    if (roles.length && !roles.includes(account.role)) throw new HttpError(403, 'Your account cannot do this.');
    req.person = publicPerson(account);
    req.roomCode = session.room;
    next();
  };
}
