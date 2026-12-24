// A job as one person sees it on screen.
import { areas, faults } from './data.js';
import { RADIUS_KM, canWorkSolo, distanceKm, isFree, topWorkers } from './domain/rank-workers.js';
import { roomWorkers } from './room-data.js';
import { areaName, jobView, skillName, tradeName } from './views.js';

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
  const candidates = topWorkers(job, willing, { jobs: state.jobs, areas, faults }).map((entry) => {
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

export function jobFor(job, person, state, now) {
  const worker = state.jobs && job.workerId ? roomWorkers(state, now).find((w) => w.id === job.workerId) : null;
  return {
    ...jobView(job),
    notes: job.notes ?? '',
    live: Boolean(job.live),
    worker: worker && { id: worker.id, name: worker.name },
    ...(job.status === 'posted' && person.role === 'contractor' && choices(job, state, now)),
  };
}
