import { el, showError, t } from './common.js';
import { jobList } from './jobs.js';
import { card, soon, startShell } from './shell.js';

const jobs = (data) => [
  el('div', { class: 'cards' },
    card(t('jobs.upcoming'), jobList(data.upcoming)),
    card(t('jobs.recent'), jobList(data.recent))),
];

startShell('contractor', () => [
  { id: 'jobs', label: 'menu.jobs', load: (call) => call('/jobs'), render: jobs },
  { id: 'post', label: 'menu.post_job', render: soon },
]).catch(showError);
