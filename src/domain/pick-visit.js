// Which booked job a learner should join next.

// The open job, held by a proven worker, that covers the most missing skills.
// Ties go to the earliest date.
export function pickVisit({ trade, gap, learnerId }, { jobs, workers, faults, now }) {
  const options = jobs
    .filter(
      (job) =>
        job.trade === trade &&
        job.status === 'accepted' &&
        job.workerId !== learnerId &&
        Date.parse(job.when) >= Date.parse(now) &&
        workers.find((w) => w.id === job.workerId)?.trades[trade]?.status === 'proven',
    )
    .map((job) => ({
      job,
      covers: (faults.find((f) => f.id === job.fault)?.skills ?? []).filter((s) => gap.includes(s)),
    }))
    .filter((option) => option.covers.length > 0)
    .sort(
      (a, b) =>
        b.covers.length - a.covers.length || Date.parse(a.job.when) - Date.parse(b.job.when),
    );
  return options[0] ?? null;
}

// Keeps picking until the gap is covered or no open job helps.
export function planVisits(request, context) {
  const visits = [];
  let uncovered = [...request.gap];
  let next;
  while ((next = pickVisit({ ...request, gap: uncovered }, context))) {
    visits.push(next);
    uncovered = uncovered.filter((skill) => !next.covers.includes(skill));
  }
  return { visits, uncovered };
}
