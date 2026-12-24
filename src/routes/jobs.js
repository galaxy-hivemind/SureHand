// Jobs: read a note into a card, post it, and see who can take it.
import crypto from 'node:crypto';
import express from 'express';
import samples from '../../data/samples/notes.json' with { type: 'json' };
import { readJob } from '../ai/read-job.js';
import { takeLiveRead } from '../ai/room-reads.js';
import { requireRole } from '../auth.js';
import { roomNow } from '../clock.js';
import { areas, faults, trades } from '../data.js';
import { moveJob } from '../domain/job-states.js';
import { jobFor } from '../job-view.js';
import { HttpError, changeRoom, readRoom } from '../store.js';
import { memoryUpload, noteAndAudio } from '../uploads.js';
import { byDate } from '../views.js';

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
  const { state } = await readRoom(req.roomCode);
  const now = roomNow(state);
  const field = req.person.role === 'contractor' ? 'contractorId' : 'customerId';
  const mine = state.jobs.filter((job) => job[field] === req.person.id).sort(byDate);
  const view = (job) => jobFor(job, req.person, state, now);
  res.json({
    active: mine.filter((j) => j.live && !['completed', 'cancelled'].includes(j.status)).map(view),
    upcoming: mine
      .filter((j) => !j.live && j.status === 'accepted' && Date.parse(j.when) >= Date.parse(now))
      .map(view),
    recent: mine
      .filter((j) => j.status === 'completed')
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

export default router;
