// Who gets what. All amounts are whole paise. Every payment is simulated.
export const LEARNER_JOBS = 10;
export const VISIT_PAY_PAISE = 15_000; // to an independent learner, from SureHand
export const CREDITS_PER_VISIT = 1; // to the trainer

// learner is null for a normal job, or { deal: 'swap' | 'cash', jobNumber }.
export function splitPayment(labourPaise, learner = null) {
  if (!Number.isInteger(labourPaise) || labourPaise <= 0) {
    throw new Error('Labour must be a positive whole number of paise');
  }
  if (learner && !['swap', 'cash'].includes(learner.deal)) throw new Error('Unknown learner deal');
  const percent = (p) => Math.round((labourPaise * p) / 100);
  const reduced = Boolean(learner) && learner.jobNumber <= LEARNER_JOBS;

  const contractorPays = labourPaise + percent(10);
  const trainer = reduced && learner.deal === 'cash' ? percent(10) : 0;
  const worker = labourPaise - trainer - (reduced ? 0 : percent(5));
  // SureHand gets what is left, so the shares always add up.
  return { contractorPays, worker, trainer, platform: contractorPays - worker - trainer };
}
