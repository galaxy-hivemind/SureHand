// What a new or reset room holds: the parts of the sample data that can change.
import { startScene } from './clock.js';
import { checklists, jobs, lessons, trades, workers } from './data.js';

// Raise this when the shape changes. Older rooms are then asked to start again.
export const STATE_SHAPE = 2;

const reviewed = (status, reviewer) => ({
  status,
  ...(status === 'approved' && { decidedBy: reviewer }),
  comments: [],
});

const byTrade = (map, reviewer) =>
  Object.fromEntries(Object.entries(map).map(([trade, item]) => [trade, reviewed(item.review, reviewer)]));

export const initialState = () =>
  structuredClone({
    shape: STATE_SHAPE,
    clock: startScene(1),
    workers: Object.fromEntries(
      workers.map(({ id, skills, trades: held, acceptedJobs, onTime, credits }) => [
        id,
        { skills, trades: held, acceptedJobs, onTime, credits },
      ]),
    ),
    skillLists: Object.fromEntries(
      trades.map((trade) => [trade.id, { ...reviewed(trade.listReview, 'meena'), skills: trade.skills }]),
    ),
    lessons: byTrade(lessons, 'joseph'),
    checklists: byTrade(checklists, 'prakash'),
    jobs,
    visits: [], // training visits
    ledger: [], // simulated payments
  });
