// What supervisors decide, and what their decisions unlock. No AI code may
// call these: every approval is a person's.
import { gap } from './match.js';
import { need } from './rule.js';

export const REVIEWER = { skillList: 'skill_reviewer', lesson: 'lesson_reviewer', checklist: 'assessor' };
const DECISIONS = { approve: 'approved', send_back: 'sent_back' };

export function decideReview(item, { kind, action, by, comment, now }) {
  need(by.role === REVIEWER[kind], 'Your account cannot review this');
  need(Object.hasOwn(DECISIONS, action), 'Choose approve or send back');
  const text = comment?.trim();
  need(action !== 'send_back' || text, 'Say what needs to change');
  const comments = item.comments ?? [];
  return {
    ...item,
    status: DECISIONS[action],
    decidedBy: by.id,
    decidedAt: now,
    comments: text ? [...comments, { by: by.id, at: now, text }] : comments,
  };
}

export const canStartLearning = (skillList) => skillList.status === 'approved';
export const canTakeQuiz = (lesson) => lesson.status === 'approved';

export const passedQuiz = (lesson, answers) =>
  lesson.quiz.filter((q) => answers[q.id] === q.answer).length >= lesson.passMark;

// What still stands between a learner and "field-trained". Empty means none.
export function missingForApproval({ worker, trade, tradeSkills, lesson, checklist, ticked }) {
  const entry = worker.trades[trade];
  const have = [...worker.skills, ...(entry?.practised ?? [])];
  const missing = [];
  if (lesson.status !== 'approved') missing.push('lesson_not_approved');
  if (!entry?.quizPassed) missing.push('quiz_not_passed');
  if (gap(have, tradeSkills).length > 0) missing.push('skills_not_practised');
  if (checklist.status !== 'approved' || !checklist.items.every((i) => ticked.includes(i.id))) {
    missing.push('checklist_incomplete');
  }
  return missing;
}

// The only code that sets "field_trained". Returns the updated worker.
export function decideLearner({ by, action, note, now, trainerIds, ...facts }) {
  const { worker, trade } = facts;
  const entry = worker.trades[trade];
  need(by.role === 'assessor', 'Only the assessor can decide this');
  need(entry?.status === 'learning', 'This worker is not waiting for approval');
  need(by.id !== worker.id && !trainerIds.includes(by.id), 'The assessor must not be the trainer');
  need(action === 'approve' || action === 'not_ready', 'Choose approve or not ready');

  let next;
  if (action === 'approve') {
    const missing = missingForApproval(facts);
    need(missing.length === 0, `Not ready yet: ${missing.join(', ').replaceAll('_', ' ')}`);
    next = { ...entry, status: 'field_trained', approvalRequested: null, approvedBy: by.id, approvedAt: now };
  } else {
    need(note?.trim(), 'Say what the learner should work on');
    next = { ...entry, approvalRequested: null, assessorNote: note.trim() };
  }
  return { ...worker, trades: { ...worker.trades, [trade]: next } };
}
