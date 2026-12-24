// A job as one person sees it on screen.
import { areas } from './data.js';
import { OFFER_MINUTES } from './domain/job-states.js';
import { RADIUS_KM, canWorkSolo, distanceKm, isFree, topWorkers } from './domain/rank-workers.js';
import { roomFaults, roomWorkers } from './room-data.js';
import { areaName, jobView, skillName, tradeName } from './views.js';

const OPEN = ['posted', 'offered', 'accepted', 'started', 'proof_sent', 'customer_ok'];

// What this person may do with the job now. The rules check again when they do.
export function actionsFor(job, { id, role }) {
  const is = (...statuses) => statuses.includes(job.status);
  const photos = job.photos ?? {};
  let actions = {};
  if (role === 'contractor' && job.contractorId === id) {
    actions = {
      approve: is('customer_ok') && job.photoCheck !== 'mismatch',
      hold: is(...OPEN),
      cancel: is('posted', 'offered', 'accepted'),
    };
  } else if (role === 'worker' && job.workerId === id) {
    actions = {
      accept: is('offered'),
      decline: is('offered'),
      before_photo: is('accepted'),
      start: is('accepted') && Boolean(photos.before),
      after_photo: is('started', 'proof_sent'),
      send_proof: is('started') && Boolean(photos.after),
      unsafe: is('accepted', 'started'),
    };
  } else if (role === 'customer' && job.customerId === id) {
    actions = { confirm: is('proof_sent'), complain: is('proof_sent') };
  }
  return Object.keys(actions).filter((name) => actions[name]);
}

const whyNot = (worker, job, jobs) => {
  if (job.declined?.includes(worker.id)) return { why: 'declined' };
  if (!canWorkSolo(worker, job.trade)) return { why: 'learning' };
  const km = distanceKm(areas, worker.area, job.area);
  if (km > RADIUS_KM) return { why: 'far', km };
  if (!isFree(worker.id, job.when, jobs, job.id)) return { why: 'busy' };
  return null;
};

// The three to show, why, and who in this trade was left out and why.
export function choices(job, state, now) {
  const people = roomWorkers(state, now).filter((w) => w.trades[job.trade]);
  const willing = people.filter((w) => !job.declined?.includes(w.id));
  const candidates = topWorkers(job, willing, { jobs: state.jobs, areas, faults: roomFaults(state) }).map((entry) => {
    const worker = willing.find((w) => w.id === entry.id);
    const trade = worker.trades[job.trade];
    return {
      ...entry,
      reason: { ...entry.reason, trade: entry.reason.trade && tradeName(entry.reason.trade) },
      name: worker.name,
      about: worker.about,
      area: areaName(worker.area),
      usualRate: worker.usualRate,
      onTime: worker.onTime,
      accepted: worker.acceptedJobs,
      verifiedJobs: trade.verifiedJobs,
      status: trade.status,
      skills: worker.skills.map(skillName),
    };
  });
  const leftOut = people.flatMap((w) => {
    const reason = whyNot(w, job, state.jobs);
    return reason ? [{ name: w.name, ...reason }] : [];
  });
  return { candidates, leftOut };
}

export function jobFor(job, person, state, now, code) {
  const names = roomWorkers(state, now);
  const nameOf = (id) => names.find((w) => w.id === id)?.name;
  const url = (photo) => photo && `/api/rooms/${code}/media/${photo.id}`;
  const view = {
    ...jobView(job),
    notes: job.notes ?? '',
    live: Boolean(job.live),
    worker: job.workerId ? { id: job.workerId, name: nameOf(job.workerId) } : null,
  };
  if (!job.live) return view;
  return {
    ...view,
    actions: actionsFor(job, person),
    declined: (job.declined ?? []).map(nameOf),
    photos: { before: url(job.photos.before) ?? null, after: url(job.photos.after) ?? null },
    photoCheck: job.photoCheck ? { result: job.photoCheck, reasons: job.photoReasons, from: job.photoFrom } : null,
    heldReason: job.heldReason ?? null,
    // Counted here, because the demo's date is not the phone's.
    ...(job.status === 'offered' && {
      offerSecondsLeft: Math.max(0, OFFER_MINUTES * 60 - Math.floor((Date.parse(now) - Date.parse(job.offeredAt)) / 1000)),
    }),
    // Money is for the contractor and the worker, not the customer.
    held: person.role !== 'customer' && ['accepted', 'started', 'proof_sent', 'customer_ok'].includes(job.status)
      ? Math.round(job.labourPaise * 1.1) : null,
    split: person.role === 'customer' ? null : job.split ?? null,
    ...(job.status === 'posted' && person.role === 'contractor' && choices(job, state, now)),
  };
}
