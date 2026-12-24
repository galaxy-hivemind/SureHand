// A job's title, and a short list of jobs, used by several screens.
import { el, formatWhen, rupees, t } from './common.js';

export const jobTitle = (job) => `${job.trade}: ${job.fault ?? t('jobs.unknown_fault')}`;
export const jobLine = (job) => `${formatWhen(job.when)} · ${job.area} · ${rupees(job.labourPaise)}`;

export const jobList = (jobs) =>
  jobs.length
    ? el('ul', { class: 'rows' }, jobs.map((job) =>
        el('li', {},
          el('strong', {}, jobTitle(job)),
          el('div', { class: 'muted' }, jobLine(job)),
          job.worker && el('div', { class: 'muted' }, t('jobs.worker', { name: job.worker.name })))))
    : el('p', {}, t('jobs.none'));
