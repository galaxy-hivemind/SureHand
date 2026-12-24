// A job's title, and a short list of jobs, used by several screens.
import { el, india, rupees, t } from './common.js';
import { dateTile } from './ui.js';

export const jobTitle = (job) => `${job.trade}: ${job.fault ?? t('jobs.unknown_fault')}`;

const clockTime = india({ hour: 'numeric', minute: '2-digit' });

export const jobList = (jobs) =>
  jobs.length
    ? el('ul', { class: 'job-list' }, jobs.map((job) =>
        el('li', {}, dateTile(job.when),
          el('div', { class: 'grow' },
            el('strong', {}, jobTitle(job)),
            el('span', { class: 'muted' },
              `${clockTime.format(new Date(job.when))} · ${job.area} · ${rupees(job.labourPaise)}`),
            job.worker && el('span', { class: 'muted' }, t('jobs.worker', { name: job.worker.name }))))))
    : el('p', { class: 'muted' }, t('jobs.none'));
