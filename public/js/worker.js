import { addWork } from './add-work.js';
import { el, rupees, showError, t } from './common.js';
import { jobCard } from './job-card.js';
import { jobList } from './jobs.js';
import { nextSkill } from './next-skill.js';
import { card, showNews, startShell } from './shell.js';
import { teach } from './teach.js';

function profile(me, context) {
  showNews('offers', me.offers.length);
  const mine = (title, list) => list.length > 0 && [
    el('h2', {}, t(title)),
    el('div', { class: 'cards' }, list.map((job) => jobCard(job, context))),
  ];
  return [
    mine('jobs.offers', me.offers),
    mine('jobs.active', me.jobs),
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
      card(t('worker.match'),
        el('dl', { class: 'facts' }, me.match.flatMap((m) => [el('dt', {}, m.name), el('dd', {}, `${m.percent}%`)]))),
      card(t('worker.skills'),
        el('ul', { class: 'chips' }, me.skills.map((skill) => el('li', {}, skill))),
        me.proofs.length > 0 && el('details', {},
          el('summary', {}, t('worker.proofs')),
          el('ul', { class: 'rows' }, me.proofs.map((p) =>
            el('li', {},
              el('strong', {}, p.skill),
              el('div', { class: 'muted' }, p.proof ? `“${p.proof}” · ` : '', t(`work.source.${p.source}`),
                p.recorded ? ` · ${t('work.recorded')}` : '')))))),
      card(t('worker.record'),
        el('p', {}, t('worker.on_time', { onTime: me.onTime, accepted: me.acceptedJobs })),
        el('p', {}, t('worker.credits', { count: me.credits }))),
      card(t('worker.bookings'), jobList(me.bookings))),
  ];
}

startShell('worker', () => [
  { id: 'profile', label: 'menu.profile', load: (call) => call('/workers/me/profile'), render: profile },
  addWork,
  nextSkill,
  teach,
]).catch(showError);
