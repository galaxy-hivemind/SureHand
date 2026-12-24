import { el, showError, t } from './common.js';
import { jobCard } from './job-card.js';
import { jobList } from './jobs.js';
import { card, startShell } from './shell.js';
import { empty } from './ui.js';
import { visitRequest } from './visits.js';

const confirm = (data, context) => [
  el('div', { class: 'cards' },
    data.visits.map((visit) => visitRequest(visit, context)),
    data.active.length || data.visits.length
      ? data.active.map((job) => jobCard(job, context))
      : empty('confirm', t('customer.nothing')),
    card(t('customer.visits'), jobList(data.upcoming))),
];

startShell('customer', () => [
  { id: 'confirm', label: 'menu.confirm', icon: 'confirm', load: (call) => call('/jobs'), render: confirm },
]).catch(showError);
