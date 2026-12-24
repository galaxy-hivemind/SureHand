// Moves a job in the room, with what follows from the move: the reliability
// record when work starts, the split when it completes, and the clock's moves.
import { roomNow } from './clock.js';
import { areas } from './data.js';
import { CONFIRM_HOURS, OFFER_MINUTES, moveJob } from './domain/job-states.js';
import { splitPayment } from './domain/money.js';
import { roomWorker } from './room-data.js';
import { HttpError, changeRoom, readRoom } from './store.js';

const ON_TIME_MINUTES = 15;

export function findJob(state, id) {
  const job = state.jobs.find((j) => j.id === id && j.live);
  if (!job) throw new HttpError(404, 'No such job.');
  return job;
}

// A newly field-trained worker's first jobs are split differently. Every
// payment is simulated.
function pay(state, job, now) {
  const entry = state.workers[job.workerId].trades[job.trade];
  let learner = null;
  if (entry?.status === 'field_trained') {
    const earlier = state.jobs.filter(
      (j) => j.live && j.id !== job.id && j.workerId === job.workerId && j.trade === job.trade && j.status === 'completed',
    ).length;
    learner = { deal: entry.deal ?? 'swap', jobNumber: earlier + 1 };
  }
  const split = splitPayment(job.labourPaise, learner);
  state.ledger.push({ type: 'job', jobId: job.id, ...split, at: now });
  return { ...job, split: { ...split, trainerId: split.trainer ? entry.trainer : null } };
}

// Changes `state`. The domain rules decide whether the move is allowed.
export function advance(state, id, to, { workerId, ...context }) {
  const current = findJob(state, id);
  const now = context.now ?? roomNow(state);
  const who = workerId ?? current.workerId;
  let job = moveJob(current, to, {
    ...context,
    now,
    jobs: state.jobs,
    areas,
    worker: who ? roomWorker(state, who, now) : null,
  });
  if (to === 'started') {
    const record = state.workers[job.workerId];
    record.acceptedJobs += 1;
    if (Date.parse(now) <= Date.parse(job.when) + ON_TIME_MINUTES * 60_000) record.onTime += 1;
  }
  if (to === 'completed') job = pay(state, job, now);
  state.jobs[state.jobs.indexOf(current)] = job;
  return job;
}

// Offers run out and confirmed jobs complete by themselves. With no background
// timers, this is checked whenever someone looks.
function due(state, now) {
  const since = (from) => Date.parse(now) - Date.parse(from);
  return state.jobs.flatMap((job) => {
    if (!job.live) return [];
    if (job.status === 'offered' && since(job.offeredAt) >= OFFER_MINUTES * 60_000) return [[job.id, 'posted']];
    const unchallenged = !job.complaint && job.photoCheck !== 'mismatch';
    if (job.status === 'customer_ok' && unchallenged && since(job.customerOkAt) >= CONFIRM_HOURS * 3600_000) {
      return [[job.id, 'completed']];
    }
    return [];
  });
}

export async function settledRoom(code) {
  const room = await readRoom(code);
  if (!due(room.state, roomNow(room.state)).length) return room;
  return changeRoom(code, (state) => {
    for (const [id, to] of due(state, roomNow(state))) advance(state, id, to, { by: { role: 'clock' } });
    return state;
  });
}
