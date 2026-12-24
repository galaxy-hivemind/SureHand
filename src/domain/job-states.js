// How a job may move, who may move it, and when.
import { canWorkSolo, passesFilter } from './rank-workers.js';
import { need } from './rule.js';

export const OFFER_MINUTES = 15;
export const CONFIRM_HOURS = 24;
export const VERIFY_DAYS = 7;
export const HOLD_REASONS = ['complaint', 'mismatch', 'unsafe_site'];

const BEFORE_START = ['draft', 'posted', 'offered', 'accepted'];
const ACTIVE = ['posted', 'offered', 'accepted', 'started', 'proof_sent', 'customer_ok'];

const since = (from, now) => Date.parse(now) - Date.parse(from);
const isContractor = (job, by) => by.role === 'contractor' && by.id === job.contractorId;
const isWorker = (job, by) => by.role === 'worker' && by.id === job.workerId;
const isCustomer = (job, by) => by.role === 'customer' && by.id === job.customerId;

// Each rule checks the move and returns the fields that change with it.
const MOVES = {
  'draft>posted': (job, { by, cardChecked }) => {
    need(isContractor(job, by), 'Only the contractor can post this job');
    need(cardChecked, 'Check the job card before posting');
    return {};
  },
  'posted>offered': (job, { by, now, worker, jobs, areas }) => {
    need(isContractor(job, by), 'Only the contractor can choose a worker');
    need(worker && passesFilter(worker, job, { jobs, areas }), 'This worker cannot take the job');
    return { workerId: worker.id, offeredAt: now };
  },
  'offered>posted': (job, { by, now }) => {
    const declined = isWorker(job, by);
    const expired = by.role === 'clock' && since(job.offeredAt, now) >= OFFER_MINUTES * 60_000;
    need(declined || expired, 'The offer is still open');
    return { workerId: null, offeredAt: null };
  },
  'offered>accepted': (job, { by, now, worker }) => {
    need(isWorker(job, by), 'This offer is for someone else');
    need(since(job.offeredAt, now) < OFFER_MINUTES * 60_000, 'The offer has expired');
    need(worker?.id === by.id && canWorkSolo(worker, job.trade), 'You are not approved for this trade');
    return {};
  },
  'accepted>started': (job, { by }) => {
    need(isWorker(job, by), 'Only the worker can start the job');
    need(job.photos?.before, 'Add the before photo first');
    return {};
  },
  'started>proof_sent': (job, { by }) => {
    need(isWorker(job, by), 'Only the worker can send proof');
    need(job.photos?.after, 'Add the after photo first');
    return {};
  },
  'proof_sent>customer_ok': (job, { by, now, working }) => {
    need(isCustomer(job, by), 'Only the customer can confirm the work');
    need(working === true, 'The customer has not said it is working');
    return { customerOkAt: now };
  },
  'customer_ok>completed': (job, { by, now }) => {
    const waited = by.role === 'clock' && since(job.customerOkAt, now) >= CONFIRM_HOURS * 3600_000;
    need(isContractor(job, by) || waited, 'Waiting for the contractor');
    need(!job.complaint && job.photoCheck !== 'mismatch', 'This job has a problem to sort out first');
    return { completedAt: now };
  },
};

// Returns the job in its new state, or throws RuleError. `by` is { role, id };
// the room's clock is { role: 'clock' }.
export function moveJob(job, to, context) {
  const { by, now } = context;
  let changes;
  if (to === 'held') {
    need(ACTIVE.includes(job.status), 'This job cannot be put on hold');
    need(isContractor(job, by) || isWorker(job, by) || isCustomer(job, by), 'You are not part of this job');
    need(HOLD_REASONS.includes(context.reason), 'Say why the job should be held');
    changes = { heldReason: context.reason };
  } else if (to === 'cancelled') {
    need(BEFORE_START.includes(job.status), 'Work has started, so the job cannot be cancelled');
    need(isContractor(job, by), 'Only the contractor can cancel');
    changes = {};
  } else {
    const move = MOVES[`${job.status}>${to}`];
    need(move, `A job that is ${job.status} cannot become ${to}`);
    changes = move(job, context);
  }
  const history = [...(job.history ?? []), { to, by: by.id ?? by.role, at: now }];
  return { ...job, ...changes, status: to, history };
}

// A completed job counts as proof after 7 days; until then it shows "check pending".
export const isVerified = (job, now) =>
  job.status === 'completed' && since(job.completedAt, now) >= VERIFY_DAYS * 24 * 3600_000;
