// Jobs, from a note to the payment split.
import crypto from 'node:crypto';
import express from 'express';
import samples from '../../data/samples/notes.json' with { type: 'json' };
import { comparePhotos } from '../ai/compare-photos.js';
import { hash } from '../ai/parts.js';
import { readJob } from '../ai/read-job.js';
import { takeLiveRead } from '../ai/room-reads.js';
import { requireRole } from '../auth.js';
import { roomNow } from '../clock.js';
import { areas, faults, trades } from '../data.js';
import { moveJob } from '../domain/job-states.js';
import { advance, findJob, settledRoom } from '../job-moves.js';
import { visitView } from '../learning.js';
import { actionsFor, jobFor } from '../job-view.js';
import { HttpError, changeRoom, readMedia, readRoom, saveMedia } from '../store.js';
import { PHOTO_TYPES, checkedFile, memoryUpload, noteAndAudio } from '../uploads.js';
import { byDate, faultName, tradeName } from '../views.js';

const CUSTOMER = 'kulkarni'; // the demo's one customer
const MAX_LIVE_JOBS = 20;
const DAY = 24 * 3600_000;
const INDIA = 5.5 * 3600_000;

const router = express.Router();
const contractor = requireRole('contractor');
const upload = memoryUpload({ files: 1, fields: 1 }).single('audio');

const indiaDate = (now, days = 0) => new Date(Date.parse(now) + INDIA + days * DAY).toISOString().slice(0, 10);

const check = (ok, message) => {
  if (!ok) throw new HttpError(400, message);
};

// The card as the contractor sent it, after checking it.
function jobFields(body = {}) {
  const { trade, fault, area, date, time, labourRupees, notes = '' } = body;
  check(trades.some((t) => t.id === trade), 'Choose the appliance.');
  check(!fault || faults.some((f) => f.id === fault && f.trade === trade), 'That fault does not match the appliance.');
  check(areas.areas.some((a) => a.id === area), 'Choose the area.');
  const when = `${date}T${time}:00+05:30`;
  check(/^\d{4}-\d{2}-\d{2}$/.test(date) && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) && !Number.isNaN(Date.parse(when)),
    'Choose the date and time.');
  check(Number.isInteger(labourRupees) && labourRupees >= 100 && labourRupees <= 100_000,
    'Enter the labour price in rupees, from 100 to 100,000.');
  check(typeof notes === 'string' && notes.length <= 500, 'Keep the notes under 500 characters.');
  return { trade, fault: fault || null, area, when, labourPaise: labourRupees * 100, notes: notes.trim() };
}

router.get('/jobs', requireRole('contractor', 'customer'), async (req, res) => {
  const { code, state } = await settledRoom(req.roomCode);
  const now = roomNow(state);
  const contractorView = req.person.role === 'contractor';
  const mine = state.jobs
    .filter((job) => job[contractorView ? 'contractorId' : 'customerId'] === req.person.id)
    .sort(byDate);
  const view = (job) => jobFor(job, req.person, state, now, code);
  // A customer hears of a job only once a worker has accepted it.
  const hidden = contractorView ? ['cancelled'] : ['cancelled', 'posted', 'offered'];
  // Learners asking to come along, for the customer to allow or refuse.
  const visits = state.visits.filter((v) => v.status === 'requested' && v.consent.customer === null
    && mine.some((j) => j.id === v.jobId));
  res.json({
    visits: contractorView ? [] : visits.map((v) => visitView(state, v)),
    active: mine
      .filter((j) => j.live && !hidden.includes(j.status))
      .sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed'))
      .map(view),
    upcoming: mine
      .filter((j) => !j.live && j.status === 'accepted' && Date.parse(j.when) >= Date.parse(now))
      .map(view),
    recent: mine
      .filter((j) => !j.live && j.status === 'completed')
      .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt))
      .slice(0, 5)
      .map(view),
  });
});

// What the job card form needs.
router.get('/jobs/new', contractor, async (req, res) => {
  const { state } = await readRoom(req.roomCode);
  res.json({
    trades: trades.map(({ id, name }) => ({ id, name })),
    faults: faults.map(({ id, trade, name }) => ({ id, trade, name })),
    areas: areas.areas,
    today: indiaDate(roomNow(state)),
    samples: samples.filter((s) => s.kind === 'job' && s.contractor === req.person.id)
      .map(({ id, text }) => ({ id, text })),
  });
});

// Reads a voice or typed note into a card. Nothing is saved.
router.post('/jobs/read', contractor, upload, async (req, res) => {
  const { note, audio } = noteAndAudio(req, req.file);
  if (!note && !audio) throw new HttpError(400, 'Record or type the job first.');
  const { state } = await readRoom(req.roomCode);
  const now = roomNow(state);
  const result = await readJob({ note, audio }, now, () => takeLiveRead(req.roomCode));
  if (!result.data) return res.json({ manual: true, reason: result.reason });

  const { daysFromToday, ...card } = result.card;
  res.json({
    card: { ...card, date: daysFromToday === null ? null : indiaDate(now, daysFromToday) },
    from: result.from,
    model: result.model,
    transcript: result.transcript,
    language: result.language,
  });
});

// The contractor has checked the card: post it.
router.post('/jobs', contractor, async (req, res) => {
  const fields = jobFields(req.body);
  const id = `job_${crypto.randomUUID().slice(0, 8)}`;
  await changeRoom(req.roomCode, (state) => {
    const now = roomNow(state);
    check(Date.parse(fields.when) > Date.parse(now) - 15 * 60_000, 'That time has already passed on the demo date.');
    check(Date.parse(fields.when) < Date.parse(now) + 60 * DAY, 'Choose a date within 60 days.');
    if (state.jobs.filter((j) => j.live).length >= MAX_LIVE_JOBS) {
      throw new HttpError(409, 'This room has its limit of new jobs. Reset the room.');
    }
    const draft = {
      id, ...fields,
      contractorId: req.person.id, customerId: CUSTOMER, workerId: null,
      status: 'draft', live: true, photos: {}, declined: [],
    };
    state.jobs.push(moveJob(draft, 'posted', { by: req.person, now, cardChecked: true }));
    return state;
  });
  res.status(201).json({ id });
});

// ---- offers, photos and status ----

const worker = requireRole('worker');
const anyParty = requireRole('contractor', 'worker', 'customer');
const photoUpload = memoryUpload({ files: 1, fields: 1 }).single('photo');

router.post('/jobs/:id/offers', contractor, async (req, res) => {
  const { workerId } = req.body ?? {};
  await settledRoom(req.roomCode);
  await changeRoom(req.roomCode, (state) => {
    const job = findJob(state, req.params.id);
    if (job.declined.includes(workerId)) throw new HttpError(409, 'That worker declined this job.');
    if (!state.workers[workerId]) throw new HttpError(400, 'Choose a worker.');
    advance(state, job.id, 'offered', { by: req.person, workerId });
    return state;
  });
  res.status(201).json({ ok: true });
});

router.post('/offers/:id/respond', worker, async (req, res) => {
  const accept = req.body?.accept;
  if (typeof accept !== 'boolean') throw new HttpError(400, 'Say yes or no.');
  await settledRoom(req.roomCode);
  await changeRoom(req.roomCode, (state) => {
    const job = findJob(state, req.params.id);
    if (accept) advance(state, job.id, 'accepted', { by: req.person });
    else advance(state, job.id, 'posted', { by: req.person }).declined.push(req.person.id);
    return state;
  });
  res.json({ ok: true });
});

const describe = (job) => `${tradeName(job.trade)}, ${job.fault ? faultName(job.fault) : 'fault not stated'}`;

// Our own check first: the same file twice, or one already used on another job.
function copiedPhoto(state, job) {
  const { before, after } = job.photos;
  if (before.sha === after.sha) return 'The before and after photos are the same file.';
  const others = state.jobs.filter((j) => j.live && j.id !== job.id)
    .flatMap((j) => Object.values(j.photos).map((p) => p.sha));
  return [before.sha, after.sha].some((sha) => others.includes(sha))
    ? 'This photo was already used on another job.' : null;
}

async function checkPhotos(code, job) {
  const { state } = await readRoom(code);
  const copied = copiedPhoto(state, job);
  if (copied) return { result: 'mismatch', from: 'rule', reasons: [copied] };
  const [before, after] = await Promise.all([job.photos.before, job.photos.after].map((p) => readMedia(code, p.id)));
  return comparePhotos(before, after, describe(job), () => takeLiveRead(code));
}

const withCheck = (job, check) =>
  Object.assign(job, { photoCheck: check.result, photoReasons: check.reasons, photoFrom: check.from });

router.post('/jobs/:id/media', worker, photoUpload, async (req, res) => {
  const kind = req.body?.kind;
  if (!['before', 'after'].includes(kind) || !req.file) throw new HttpError(400, 'Send a before or after photo.');
  const photo = checkedFile(req.file, PHOTO_TYPES, 'Photos must be JPEG, PNG or WebP.');
  const allowed = (job) => {
    if (!actionsFor(job, req.person).includes(`${kind}_photo`)) {
      throw new HttpError(409, `The ${kind} photo cannot be added now.`);
    }
    return job;
  };
  const { code, state } = await readRoom(req.roomCode);
  allowed(findJob(state, req.params.id));

  const id = await saveMedia(code, { kind: 'photo', ...photo });
  const saved = await changeRoom(code, (next) => {
    const job = allowed(findJob(next, req.params.id));
    job.photos = { ...job.photos, [kind]: { id, sha: hash(photo.bytes) } };
    return next;
  });

  // A retaken photo after proof was sent is checked again.
  const job = findJob(saved.state, req.params.id);
  if (job.status === 'proof_sent') {
    const check = await checkPhotos(code, job);
    await changeRoom(code, (next) => {
      withCheck(findJob(next, job.id), check);
      return next;
    });
  }
  res.status(201).json({ ok: true });
});

const HOLD = { contractor: ['complaint', 'mismatch'], worker: ['unsafe_site'], customer: ['complaint'] };
const BY_ROLE = {
  contractor: ['completed', 'cancelled', 'held'],
  worker: ['started', 'proof_sent', 'held'],
  customer: ['customer_ok', 'held'],
};

router.post('/jobs/:id/status', anyParty, async (req, res) => {
  const { to, reason, working } = req.body ?? {};
  const { role } = req.person;
  if (!BY_ROLE[role].includes(to)) throw new HttpError(403, 'Your account cannot do this.');
  if (to === 'held' && !HOLD[role].includes(reason)) throw new HttpError(400, 'Say why the job should be held.');
  const { code, state } = await settledRoom(req.roomCode);

  let check = null;
  if (to === 'proof_sent') {
    const job = findJob(state, req.params.id);
    // Refuse first, so a refused request never spends an AI read.
    moveJob(job, to, { by: req.person, now: roomNow(state) });
    check = await checkPhotos(code, job);
  }
  await changeRoom(code, (next) => {
    const job = advance(next, req.params.id, to, { by: req.person, reason, working });
    if (check) withCheck(job, check);
    return next;
  });
  res.json({ ok: true });
});

export default router;
