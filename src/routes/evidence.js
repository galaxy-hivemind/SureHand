// "Add work": read a worker's evidence, then save only what the worker confirms.
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import samples from '../../data/samples/notes.json' with { type: 'json' };
import { readSkills } from '../ai/read-skills.js';
import { ROOM_LIVE_READS } from '../ai/settings.js';
import { requireRole } from '../auth.js';
import { roomNow } from '../clock.js';
import { skills, trades } from '../data.js';
import { matchScore } from '../domain/match.js';
import { HttpError, changeRoom, readRoom } from '../store.js';
import { skillName } from '../views.js';
import { AUDIO_TYPES, MAX_UPLOAD_BYTES } from './rooms.js';

const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_TOTAL_BYTES = 4_000_000; // Vercel refuses requests over 4.5 MB
const MAX_NOTE = 1000;

// Kept in memory and dropped after reading: recordings and photos are not stored.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 4, fields: 1, fieldSize: 8000 },
}).fields([{ name: 'audio', maxCount: 1 }, { name: 'photos', maxCount: 3 }]);

const router = express.Router();
const worker = requireRole('worker');

const file = ({ mimetype, buffer }, allowed, message) => {
  const mime = mimetype.split(';')[0].trim().toLowerCase();
  if (!allowed.has(mime)) throw new HttpError(415, message);
  return { mime, bytes: buffer };
};

function readEvidence(req) {
  const note = String(req.body?.note ?? '').trim();
  const audio = req.files?.audio?.[0] && file(req.files.audio[0], AUDIO_TYPES, 'That is not an audio file we can read.');
  const photos = (req.files?.photos ?? []).map((p) => file(p, PHOTO_TYPES, 'Photos must be JPEG, PNG or WebP.'));
  if (!note && !audio && photos.length === 0) throw new HttpError(400, 'Record, type or photograph some work first.');
  if (note.length > MAX_NOTE) throw new HttpError(400, `Keep the note under ${MAX_NOTE} characters.`);
  const total = [audio, ...photos].reduce((sum, f) => sum + (f?.bytes.length ?? 0), 0);
  if (total > MAX_TOTAL_BYTES) throw new HttpError(413, 'Those files are too big together. Send fewer photos.');
  return { note, audio, photos };
}

// Takes one of this room's live reads. Reset does not give them back.
async function takeLiveRead(code) {
  const used = new Error('room limit');
  try {
    await changeRoom(code, (state) => {
      const reads = state.ai?.liveReads ?? 0;
      if (reads >= ROOM_LIVE_READS) throw used;
      return { ...state, ai: { liveReads: reads + 1 } };
    });
    return true;
  } catch (err) {
    if (err === used) return false;
    throw err;
  }
}

const view = (state, id) => {
  const { skills: held, draft = null } = state.workers[id];
  return {
    draft: draft && {
      ...draft,
      suggestions: draft.suggestions.map((s) => ({ ...s, name: skillName(s.skill), already: held.includes(s.skill) })),
    },
    missing: skills.filter((s) => !held.includes(s.id)).map(({ id: skill, name }) => ({ skill, name })),
    sample: samples.find((s) => s.worker === id)?.text ?? null,
  };
};

router.get('/workers/me/evidence', worker, async (req, res) => {
  const { state } = await readRoom(req.roomCode);
  res.json(view(state, req.person.id));
});

router.post('/workers/me/evidence', worker, upload, async (req, res) => {
  const evidence = readEvidence(req);
  const result = await readSkills(evidence, () => takeLiveRead(req.roomCode));
  if (!result.data) return res.json({ manual: true, reason: result.reason });

  const { id } = req.person;
  const room = await changeRoom(req.roomCode, (state) => {
    state.workers[id].draft = {
      id: crypto.randomUUID(),
      from: result.from,
      model: result.model,
      language: result.data.language,
      transcript: result.data.transcript,
      suggestions: result.data.skills,
    };
    return state;
  });
  res.json(view(room.state, id));
});

// { add: [skill ids], draft: id }. Only what the worker ticked is saved. With a
// draft, the rest of its suggestions are dropped; without one, this is "by hand".
router.patch('/workers/me/skills', worker, async (req, res) => {
  const { add, draft: draftId } = req.body ?? {};
  const known = new Set(skills.map((s) => s.id));
  if (!Array.isArray(add) || !add.every((s) => known.has(s))) throw new HttpError(400, 'Choose skills from the list.');

  const { id } = req.person;
  let changes;
  await changeRoom(req.roomCode, (state) => {
    const mine = state.workers[id];
    const draft = draftId ? mine.draft : null;
    if (draftId && draft?.id !== draftId) throw new HttpError(409, 'That result was already saved or replaced.');

    const before = mine.skills;
    const added = [...new Set(add)].filter((s) => !before.includes(s));
    mine.skills = [...before, ...added];
    mine.proofs = [
      ...(mine.proofs ?? []),
      ...added.map((skill) => {
        const seen = draft?.suggestions.find((s) => s.skill === skill);
        return {
          skill,
          source: seen?.source ?? 'manual',
          proof: seen?.proof ?? null,
          recorded: Boolean(seen) && draft.from === 'recorded',
          at: roomNow(state),
        };
      }),
    ];
    if (draft) delete mine.draft;

    // How the confirmed skills moved each trade's match.
    changes = trades
      .map((trade) => {
        const list = state.skillLists[trade.id].skills;
        return { name: trade.name, before: matchScore(before, list), after: matchScore(mine.skills, list) };
      })
      .filter((change) => change.before !== change.after);
    return state;
  });
  res.json({ changes });
});

export default router;
