import { addWork } from './add-work.js';
import { applianceArt, tradeClass } from './art.js';
import { el, rupees, showError, t } from './common.js';
import { icon } from './icons.js';
import { jobCard } from './job-card.js';
import { jobList } from './jobs.js';
import { nextSkill } from './next-skill.js';
import { card, showNews, startShell } from './shell.js';
import { teach } from './teach.js';
import { avatar, heading, meter, stat, statusChip } from './ui.js';

function identity(me, person) {
  const onTime = me.acceptedJobs ? Math.round((me.onTime / me.acceptedJobs) * 100) : 0;
  return el('section', { class: 'card hero-card' },
    el('div', { class: 'identity' }, avatar(person.name),
      el('div', {}, el('h2', {}, person.name), el('p', { class: 'muted' }, `${me.about} · ${me.area}`))),
    el('ul', { class: 'trades' }, me.trades.map((trade) =>
      el('li', { class: tradeClass(trade.name) },
        el('span', { class: 'tile-icon' }, applianceArt(trade.name)),
        el('div', { class: 'grow' }, el('strong', {}, trade.name),
          el('span', { class: 'muted' },
            trade.waiting ? t('worker.waiting') : t('worker.verified_jobs', { count: trade.verifiedJobs }))),
        statusChip(trade.status, t(`status.${trade.status}`), trade.status === 'learning' ? 'lesson' : 'approve')))),
    el('div', { class: 'stats' },
      stat('clock', `${onTime}%`, t('worker.on_time', { onTime: me.onTime, accepted: me.acceptedJobs })),
      stat('rupee', rupees(me.usualRate * 100), t('worker.rate')),
      stat('star', me.credits, t('worker.credits_label'))));
}

function profile(me, context) {
  showNews('offers', me.offers.length);
  const mine = (title, iconName, list) => list.length > 0 && [
    heading(iconName, t(title)),
    el('div', { class: 'cards' }, list.map((job) => jobCard(job, context))),
  ];
  return [
    mine('jobs.offers', 'bell', me.offers),
    mine('jobs.active', 'jobs', me.jobs),
    el('div', { class: 'cards' },
      identity(me, context.room.me),
      card(t('worker.match'),
        el('p', { class: 'muted' }, t('worker.match_help')),
        el('ul', { class: 'meters' }, me.match.map((m) =>
          el('li', { class: tradeClass(m.name) }, el('span', { class: 'tile-icon' }, applianceArt(m.name)), el('span', {}, m.name), el('b', {}, `${m.percent}%`), meter(m.percent, m.name))))),
      card(t('worker.skills'),
        el('ul', { class: 'chips' }, me.skills.map((skill) => el('li', {}, icon('check'), skill))),
        me.proofs.length > 0 && el('details', {},
          el('summary', {}, t('worker.proofs')),
          el('ul', { class: 'rows' }, me.proofs.map((p) =>
            el('li', {},
              el('strong', {}, p.skill),
              el('div', { class: 'muted' }, p.proof ? `“${p.proof}” · ` : '', t(`work.source.${p.source}`),
                p.recorded ? ` · ${t('work.recorded')}` : '')))))),
      card(t('worker.bookings'), jobList(me.bookings))),
  ];
}

startShell('worker', () => [
  { id: 'profile', label: 'menu.profile', icon: 'profile', load: (call) => call('/workers/me/profile'), render: profile },
  addWork,
  nextSkill,
  teach,
]).catch(showError);
