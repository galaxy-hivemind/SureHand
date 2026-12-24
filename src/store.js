// Demo rooms: one JSON document per room, saved with a version number.
import crypto from 'node:crypto';
import { getDb } from './db.js';
import { STATE_SHAPE, initialState } from './room-state.js';

export const ROOM_HOURS = 48;
export const MAX_ROOMS = 200;
export const MAX_MEDIA_PER_ROOM = 20;

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0 or 1
const CODE = /^[A-HJ-NP-Z2-9]{6}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIVE = `created_at > now() - make_interval(hours => ${ROOM_HOURS})`;
const NO_ROOM = `No demo room with that code. Rooms are deleted after ${ROOM_HOURS} hours.`;

export class HttpError extends Error {
  expose = true;
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function normalizeCode(raw) {
  const code = String(raw ?? '').trim().toUpperCase();
  if (!CODE.test(code)) throw new HttpError(404, NO_ROOM);
  return code;
}

const newCode = () =>
  Array.from({ length: 6 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

async function findRoom(db, code) {
  const { rows } = await db.query(`select state, version from rooms where id = $1 and ${LIVE}`, [code]);
  if (!rows[0]) throw new HttpError(404, NO_ROOM);
  if (rows[0].state.shape !== STATE_SHAPE) {
    throw new HttpError(410, 'This demo room is from an older version. Start a new demo.');
  }
  return rows[0];
}

export async function deleteExpiredRooms() {
  const db = await getDb();
  const { changed } = await db.query(`delete from rooms where not (${LIVE})`);
  return changed;
}

export async function createRoom() {
  const db = await getDb();
  await deleteExpiredRooms();
  // Keep the free database small. The newest rooms win, so a new demo can always start.
  await db.query(
    'delete from rooms where id in (select id from rooms order by created_at desc offset $1)',
    [MAX_ROOMS - 1],
  );
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    const { changed } = await db.query(
      'insert into rooms (id, state) values ($1, $2) on conflict (id) do nothing',
      [code, JSON.stringify(initialState())],
    );
    if (changed === 1) return readRoom(code);
  }
  throw new HttpError(503, 'Could not create a room. Try again.');
}

export async function readRoom(rawCode) {
  const code = normalizeCode(rawCode);
  const db = await getDb();
  const room = await findRoom(db, code);
  const { rows: media } = await db.query(
    'select id, kind, mime, octet_length(bytes) as size from media where room_id = $1 order by created_at',
    [code],
  );
  return { code, version: room.version, state: room.state, media };
}

export async function roomVersion(rawCode) {
  const code = normalizeCode(rawCode);
  const { version } = await findRoom(await getDb(), code);
  return version;
}

// `change` gets a copy of the state and returns the new one. If another device
// saved in the meantime, it runs again on the newer state.
export async function changeRoom(rawCode, change) {
  const code = normalizeCode(rawCode);
  const db = await getDb();
  for (let attempt = 0; attempt < 10; attempt++) {
    const room = await findRoom(db, code);
    const next = change(structuredClone(room.state));
    const { changed } = await db.query(
      'update rooms set state = $1, version = version + 1 where id = $2 and version = $3',
      [JSON.stringify(next), code, room.version],
    );
    if (changed === 1) return readRoom(code);
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 20 * (attempt + 1)));
  }
  throw new HttpError(409, 'The room is busy. Try again.');
}

export async function resetRoom(rawCode) {
  const code = normalizeCode(rawCode);
  const db = await getDb();
  await db.query('delete from media where room_id = $1', [code]);
  // The room's count of live AI reads survives a reset.
  return changeRoom(code, (old) => ({ ...initialState(), ai: old.ai }));
}

export async function saveMedia(rawCode, { kind, mime, bytes }) {
  const room = await readRoom(rawCode);
  if (room.media.length >= MAX_MEDIA_PER_ROOM) {
    throw new HttpError(409, `This room already has ${MAX_MEDIA_PER_ROOM} photos and recordings. Reset the room to clear them.`);
  }
  const db = await getDb();
  const id = crypto.randomUUID();
  await db.query(
    'insert into media (id, room_id, kind, mime, bytes, sha256) values ($1, $2, $3, $4, $5, $6)',
    [id, room.code, kind, mime, bytes, crypto.createHash('sha256').update(bytes).digest('hex')],
  );
  await changeRoom(room.code, (state) => state); // new version, so other devices reload
  return id;
}

export async function readMedia(rawCode, id) {
  const code = normalizeCode(rawCode);
  const db = await getDb();
  await findRoom(db, code);
  const { rows } = UUID.test(id)
    ? await db.query('select mime, bytes from media where id = $1 and room_id = $2', [id, code])
    : { rows: [] };
  if (!rows[0]) throw new HttpError(404, 'No such recording in this room.');
  return { mime: rows[0].mime, bytes: Buffer.from(rows[0].bytes) };
}
