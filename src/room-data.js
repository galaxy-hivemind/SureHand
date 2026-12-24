// The room as the rules see it: fixed facts joined with what has changed.
import { roomNow } from './clock.js';
import { faults, workers } from './data.js';
import { isVerified } from './domain/job-states.js';

// Jobs done in this demo count as proof 7 days after completion. The sample
// history is already counted in each worker's starting numbers.
export function roomWorkers(state, now = roomNow(state)) {
  return workers.map((fixed) => {
    const current = state.workers[fixed.id];
    const trades = Object.fromEntries(
      Object.entries(current.trades).map(([trade, entry]) => {
        const proven = state.jobs.filter(
          (j) => j.live && j.workerId === fixed.id && j.trade === trade && isVerified(j, now),
        ).length;
        return [trade, { ...entry, verifiedJobs: entry.verifiedJobs + proven }];
      }),
    );
    return { ...fixed, ...current, trades };
  });
}

export const roomWorker = (state, id, now) => roomWorkers(state, now).find((w) => w.id === id);

// Job types, with any the skill reviewer has marked simple or not in this room.
export const roomFaults = (state) =>
  faults.map((f) => ({ ...f, simple: state.simple?.[f.id] ?? f.simple }));
