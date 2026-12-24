import { el, showError, t } from './common.js';
import { jobCard } from './job-card.js';
import { jobList } from './jobs.js';
import { card, startShell } from './shell.js';

const confirm = (data, context) => [
  el('div', { class: 'cards' },
    data.active.length
      ? data.active.map((job) => jobCard(job, context))
      : card(null, el('p', {}, t('customer.nothing'))),
    card(t('customer.visits'), jobList(data.upcoming))),
];

startShell('customer', () => [
  { id: 'confirm', label: 'menu.confirm', load: (call) => call('/jobs'), render: confirm },
]).catch(showError);
