// Turns IDs into the names people read, for the screens.
import { areas, faults, skills, trades } from './data.js';

const nameIn = (list) => (id) => list.find((item) => item.id === id)?.name ?? id;

export const areaName = nameIn(areas.areas);
export const skillName = nameIn(skills);
export const tradeName = nameIn(trades);
export const faultName = nameIn(faults);

export const jobView = (job) => ({
  id: job.id,
  trade: tradeName(job.trade),
  fault: job.fault ? faultName(job.fault) : null,
  area: areaName(job.area),
  when: job.when,
  labourPaise: job.labourPaise,
  status: job.status,
});

export const byDate = (a, b) => Date.parse(a.when) - Date.parse(b.when);
