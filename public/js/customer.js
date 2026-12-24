import { el, showError, t } from './common.js';
import { jobList } from './jobs.js';
import { card, startShell } from './shell.js';

const confirm = (data) => [
  el('div', { class: 'cards' },
    card(null, el('p', {}, t('customer.nothing'))),
    card(t('customer.visits'), jobList(data.upcoming))),
];

startShell('customer', () => [
  { id: 'confirm', label: 'menu.confirm', load: (call) => call('/jobs'), render: confirm },
]).catch(showError);
