// A list of jobs, used by several screens.
import { el, formatWhen, rupees, t } from './common.js';

export const jobList = (jobs) =>
  jobs.length
    ? el('ul', { class: 'rows' }, jobs.map((job) =>
        el('li', {},
          el('strong', {}, `${job.trade}: ${job.fault}`),
          el('div', { class: 'muted' }, `${formatWhen(job.when)} · ${job.area} · ${rupees(job.labourPaise)}`),
          job.worker && el('div', { class: 'muted' }, t('jobs.worker', { name: job.worker })))))
    : el('p', {}, t('jobs.none'));
