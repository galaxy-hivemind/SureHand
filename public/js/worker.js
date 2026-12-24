import { el, rupees, showError, t } from './common.js';
import { jobList } from './jobs.js';
import { card, soon, startShell } from './shell.js';

function profile(me) {
  return [
    el('div', { class: 'cards' },
      card(t('worker.about'),
        el('p', {}, `${me.about} · ${me.area}`),
        el('p', { class: 'muted' }, `${t('worker.rate')}: ${rupees(me.usualRate * 100)}`)),
      card(t('worker.trades'),
        el('ul', { class: 'rows' }, me.trades.map((trade) =>
          el('li', {},
            el('strong', {}, trade.name), ' ',
            el('span', { class: `status ${trade.status}` }, t(`status.${trade.status}`)),
            el('div', { class: 'muted' },
              trade.waiting ? t('worker.waiting') : t('worker.verified_jobs', { count: trade.verifiedJobs })))))),
      card(t('worker.skills'), el('ul', { class: 'chips' }, me.skills.map((skill) => el('li', {}, skill)))),
      card(t('worker.record'),
        el('p', {}, t('worker.on_time', { onTime: me.onTime, accepted: me.acceptedJobs })),
        el('p', {}, t('worker.credits', { count: me.credits }))),
      card(t('worker.bookings'), jobList(me.bookings))),
  ];
}

startShell('worker', () => [
  { id: 'profile', label: 'menu.profile', load: (call) => call('/workers/me/profile'), render: profile },
  { id: 'add-work', label: 'menu.add_work', render: soon },
  { id: 'next-skill', label: 'menu.next_skill', render: soon },
  { id: 'teach', label: 'menu.teach', render: soon },
]).catch(showError);
