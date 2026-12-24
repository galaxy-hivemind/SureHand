// Who can take a job, and which three the contractor sees.
import { round2 } from './rule.js';

export const RADIUS_KM = 10;
export const JOB_HOURS = 2;
export const NEW_WORKER_JOBS = 10;
export const FULL_PROOF_JOBS = 50;
export const WEIGHTS = { proof: 0.4, reliability: 0.3, nearness: 0.2, price: 0.1 };

const BUSY = ['offered', 'accepted', 'started', 'proof_sent', 'customer_ok'];
const clamp = (x) => Math.min(1, Math.max(0, x));

export function distanceKm(areas, a, b) {
  if (a === b) return areas.sameAreaKm;
  const row = areas.km.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (!row) throw new Error(`No distance between ${a} and ${b}`);
  return row[2];
}

// The safety rule: a learner never works alone. Used when ranking, offering and accepting.
export const canWorkSolo = (worker, trade) =>
  ['field_trained', 'proven'].includes(worker.trades[trade]?.status);

export const isNewlyTrained = (worker, trade) =>
  worker.trades[trade]?.status === 'field_trained' &&
  worker.trades[trade].verifiedJobs < NEW_WORKER_JOBS;

export function isFree(workerId, when, jobs, ignoreJobId) {
  const start = Date.parse(when);
  return !jobs.some(
    (job) =>
      job.workerId === workerId &&
      job.id !== ignoreJobId &&
      BUSY.includes(job.status) &&
      Math.abs(Date.parse(job.when) - start) < JOB_HOURS * 3600_000,
  );
}

export const passesFilter = (worker, job, { jobs, areas }) =>
  canWorkSolo(worker, job.trade) &&
  distanceKm(areas, worker.area, job.area) <= RADIUS_KM &&
  isFree(worker.id, job.when, jobs, job.id);

export function rankParts(worker, trade, km) {
  const { status, verifiedJobs } = worker.trades[trade];
  return {
    proof:
      status === 'proven'
        ? 0.5 + (0.5 * Math.min(verifiedJobs, FULL_PROOF_JOBS)) / FULL_PROOF_JOBS
        : 0.4,
    reliability: worker.acceptedJobs ? worker.onTime / worker.acceptedJobs : 0,
    nearness: clamp(1 - km / RADIUS_KM),
    price: clamp((1500 - worker.usualRate) / 1000),
  };
}

export const rankScore = (parts) =>
  Object.entries(WEIGHTS).reduce((sum, [name, weight]) => sum + weight * parts[name], 0);

// The reason is a key and its values; the sentence lives in public/text/en.json.
function reasonFor(entry, shown, trade) {
  if (entry.badge === 'new') return { key: entry.km <= 3 ? 'new_close' : 'new' };
  const experienced = shown.filter((other) => other.badge !== 'new');
  if (experienced.every((other) => other.parts.proof <= entry.parts.proof)) {
    return { key: 'most_proven', trade };
  }
  if (experienced.every((other) => other.km >= entry.km)) return { key: 'closest' };
  return { key: 'on_time', onTime: entry.worker.onTime, accepted: entry.worker.acceptedJobs };
}

// A job with no known fault is not treated as simple.
export function topWorkers(job, workers, { jobs, areas, faults }) {
  const ranked = workers
    .filter((worker) => passesFilter(worker, job, { jobs, areas }))
    .map((worker) => {
      const km = distanceKm(areas, worker.area, job.area);
      const parts = rankParts(worker, job.trade, km);
      const badge = isNewlyTrained(worker, job.trade) ? 'new' : null;
      return { worker, km, parts, badge, total: rankScore(parts) };
    })
    .sort((a, b) => b.total - a.total || a.worker.id.localeCompare(b.worker.id));

  const shown = ranked.slice(0, 3);
  // Fair chance: on a simple job, a newly trained worker gets the third place.
  const simple = faults.find((fault) => fault.id === job.fault)?.simple === true;
  if (simple && !shown.some((entry) => entry.badge === 'new')) {
    const newcomer = ranked.slice(3).find((entry) => entry.badge === 'new');
    if (newcomer) shown[2] = newcomer;
  }

  return shown.map((entry) => ({
    id: entry.worker.id,
    score: round2(entry.total),
    km: entry.km,
    badge: entry.badge,
    reason: reasonFor(entry, shown, job.trade),
  }));
}
