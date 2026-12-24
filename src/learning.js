// What a learner has, needs and can do next.
import crypto from 'node:crypto';
import { accounts, checklists, faults, lessons } from './data.js';
import { gap, matchScore } from './domain/match.js';
import { planVisits } from './domain/pick-visit.js';
import { roomFaults, roomWorkers } from './room-data.js';
import { areaName, faultName, skillName, tradeName } from './views.js';

export const personName = (id) => accounts.find((a) => a.id === id)?.name ?? null;

// [trade, entry] of the trade this worker is learning, if any.
export const learningOf = (worker) => Object.entries(worker.trades).find(([, t]) => t.status === 'learning') ?? null;

// A lesson with whatever a reviewer has changed in this room.
export const lessonFor = (state, trade) => (lessons[trade] ? { ...lessons[trade], ...state.lessons[trade] } : null);

export const checklistFor = (state, trade) => ({ ...checklists[trade], ...state.checklists[trade] });

// Confirmed skills plus what a trainer marked "practised".
export const skillsSoFar = (worker, trade) => [...new Set([...worker.skills, ...(worker.trades[trade]?.practised ?? [])])];

// Booked jobs a learner could join, to cover what is still missing.
export function visitPlan(state, learnerId, trade, missing, now) {
  const asked = state.visits.filter((v) => v.learnerId === learnerId && v.trade === trade);
  const coming = asked.filter((v) => ['requested', 'agreed'].includes(v.status)).flatMap((v) => v.covers);
  return planVisits(
    { trade, learnerId, gap: missing.filter((s) => !coming.includes(s)) },
    {
      jobs: state.jobs.filter((j) => !asked.some((v) => v.jobId === j.id)),
      workers: roomWorkers(state, now),
      faults: roomFaults(state),
      now,
    },
  );
}

// A request to join one booked job, waiting for the trainer and the customer.
export const newVisit = ({ job, covers }, learnerId, trade, now) => ({
  id: `visit_${crypto.randomUUID().slice(0, 8)}`,
  jobId: job.id,
  trade,
  learnerId,
  trainerId: job.workerId,
  covers,
  consent: { learner: true, trainer: null, customer: null },
  status: 'requested',
  marks: null,
  requestedAt: now,
});

export function visitView(state, visit) {
  const job = state.jobs.find((j) => j.id === visit.jobId);
  return {
    id: visit.id,
    status: visit.status,
    learner: personName(visit.learnerId),
    trainer: personName(visit.trainerId),
    trade: tradeName(visit.trade),
    fault: faultName(job.fault),
    area: areaName(job.area),
    when: job.when,
    covers: visit.covers.map((id) => ({ id, name: skillName(id) })),
    waitingFor: visit.status === 'requested'
      ? [visit.consent.trainer === null && personName(visit.trainerId), visit.consent.customer === null && personName(job.customerId)].filter(Boolean)
      : [],
    marks: visit.marks,
  };
}

// Skills still to learn come first on screen.
const STATE_ORDER = ['missing', 'watched', 'practised', 'had'];

// The lesson as the learner sees it: nothing until a reviewer approves it, and
// never the quiz answers.
function lessonView(state, trade) {
  const lesson = lessonFor(state, trade);
  if (!lesson) return null;
  const approved = lesson.status === 'approved';
  return {
    title: lesson.title,
    warning: lesson.warning,
    status: lesson.status,
    approvedBy: approved ? personName(lesson.decidedBy) : null,
    note: lesson.status === 'sent_back' ? lesson.comments?.at(-1)?.text ?? null : null,
    sections: approved ? lesson.sections.map(({ title, points }) => ({ title, points })) : null,
    quiz: approved ? lesson.quiz.map(({ id, question, options }) => ({ id, question, options })) : null,
  };
}

export function learningView(state, worker, trade, now) {
  const entry = worker.trades[trade];
  const list = state.skillLists[trade].skills;
  const have = skillsSoFar(worker, trade);
  const missing = gap(have, list);
  const visits = state.visits.filter((v) => v.learnerId === worker.id && v.trade === trade && v.status !== 'declined');
  const watched = visits.flatMap((v) => Object.entries(v.marks ?? {}).filter(([, m]) => m === 'watched').map(([s]) => s));
  const plan = visitPlan(state, worker.id, trade, missing, now);
  const names = roomWorkers(state, now);
  return {
    trade,
    name: tradeName(trade),
    deal: entry.deal ?? 'swap',
    match: Math.round(matchScore(have, list) * 100),
    gapCount: missing.length,
    skills: list.map((id) => ({
      name: skillName(id),
      state: worker.skills.includes(id) ? 'had'
        : entry.practised?.includes(id) ? 'practised'
          : watched.includes(id) ? 'watched' : 'missing',
    })).sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state)),
    lesson: lessonView(state, trade),
    quizPassed: Boolean(entry.quizPassed),
    visits: visits.map((v) => visitView(state, v)),
    suggestions: plan.visits.map(({ job, covers }) => ({
      jobId: job.id,
      trainer: names.find((w) => w.id === job.workerId).name,
      fault: faultName(job.fault),
      area: areaName(job.area),
      when: job.when,
      covers: covers.map(skillName),
    })),
    uncovered: plan.uncovered.map(skillName),
    canAsk: missing.length === 0 && Boolean(entry.quizPassed) && !entry.approvalRequested,
    waiting: Boolean(entry.approvalRequested),
    assessorNote: entry.assessorNote ?? null,
  };
}
