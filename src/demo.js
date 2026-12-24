// Where the walkthrough starts: Ramesh is part-way through learning geyser work.
import { roomNow } from './clock.js';
import { newVisit, visitPlan } from './learning.js';

// What the sample voice note adds, live in the walkthrough. The training visits
// are booked to cover only what is left after it.
const NOTE_SKILLS = ['power_isolation', 'multimeter_testing', 'wiring_earthing'];

export function prepareDemo(state) {
  const ramesh = state.workers.ramesh;
  ramesh.trades.geyser = { status: 'learning', verifiedJobs: 0, practised: [], deal: 'swap', quizPassed: true };

  const now = roomNow(state);
  const known = [...ramesh.skills, ...NOTE_SKILLS];
  const missing = state.skillLists.geyser.skills.filter((s) => !known.includes(s));
  for (const plan of visitPlan(state, 'ramesh', 'geyser', missing, now).visits) {
    state.visits.push({
      ...newVisit(plan, 'ramesh', 'geyser', now),
      consent: { learner: true, trainer: true, customer: true },
      status: 'agreed',
    });
  }
  return state;
}
