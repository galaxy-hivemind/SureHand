import { el, showError, t } from './common.js';
import { icon } from './icons.js';
import { jobCard } from './job-card.js';
import { jobList } from './jobs.js';
import { postJob } from './post-job.js';
import { card, startShell } from './shell.js';
import { empty } from './ui.js';

const jobs = (data, context) => [
  el('div', { class: 'cards' },
    data.active.length
      ? data.active.map((job) => jobCard(job, context))
      : empty('jobs', t('jobs.none_active'),
        el('a', { class: 'button', href: '#post' }, icon('post'), t('menu.post_job')))),
  el('div', { class: 'cards' },
    card(t('jobs.upcoming'), jobList(data.upcoming)),
    card(t('jobs.recent'), jobList(data.recent))),
];

startShell('contractor', () => [
  { id: 'jobs', label: 'menu.jobs', icon: 'jobs', load: (call) => call('/jobs'), render: jobs },
  postJob,
]).catch(showError);
