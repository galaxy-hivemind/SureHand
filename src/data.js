// The fixed sample data. Whatever changes during a demo is copied into the room.
import accounts from '../data/accounts.json' with { type: 'json' };
import areas from '../data/areas.json' with { type: 'json' };
import acChecklist from '../data/checklists/ac.json' with { type: 'json' };
import geyserChecklist from '../data/checklists/geyser.json' with { type: 'json' };
import faults from '../data/faults.json' with { type: 'json' };
import jobs from '../data/jobs.json' with { type: 'json' };
import acLesson from '../data/lessons/ac.json' with { type: 'json' };
import geyserLesson from '../data/lessons/geyser.json' with { type: 'json' };
import history from '../data/monthly-history.json' with { type: 'json' };
import climate from '../data/pune-climate.json' with { type: 'json' };
import scenes from '../data/scenes.json' with { type: 'json' };
import skills from '../data/skills.json' with { type: 'json' };
import trades from '../data/trades.json' with { type: 'json' };

export const workers = accounts
  .filter((account) => account.role === 'worker')
  .map(({ id, name, worker }) => ({ id, name, ...worker }));

export const lessons = { ac: acLesson, geyser: geyserLesson };
export const checklists = { ac: acChecklist, geyser: geyserChecklist };
export { accounts, areas, climate, faults, history, jobs, scenes, skills, trades };

export const dataSummary = () => ({
  trades: trades.length,
  skills: skills.length,
  workers: workers.length,
  jobs: jobs.length,
});
