import { el, formatDate, showError, t } from './common.js';
import { card, startShell } from './shell.js';

const item = (entry) =>
  card(entry.title,
    el('p', {}, el('span', { class: `status ${entry.status}` }, t(`status.${entry.status}`))),
    entry.decidedBy && entry.status === 'approved' &&
      el('p', { class: 'muted' }, t('review.approved_by', { name: entry.decidedBy })),
    el('details', {},
      el('summary', {}, t('review.items', { count: entry.lines.length })),
      el('ul', {}, entry.lines.map((line) => el('li', {}, line)))));

const later = () => el('p', { class: 'muted' }, t('review.later'));
const list = (data) => [later(), el('div', { class: 'cards' }, data.items.map(item))];

const request = (r) =>
  card(t('review.request', { name: r.name, trade: r.trade }),
    el('p', {}, t(r.quizPassed ? 'review.quiz_passed' : 'review.quiz_not_passed')),
    el('p', {}, t('review.practised', { trainer: r.trainer, skills: r.practised.join(', ') })),
    el('p', { class: 'muted' }, t('review.asked', { date: formatDate(r.requestedAt) })));

const approvals = ({ requests, items }) => [
  later(),
  el('h2', {}, t('review.requests')),
  el('div', { class: 'cards' }, requests.length ? requests.map(request) : card(null, el('p', {}, t('review.no_requests')))),
  el('h2', {}, t('review.checklists')),
  el('div', { class: 'cards' }, items.map(item)),
];

const SECTIONS = {
  skill_reviewer: { id: 'lists', label: 'menu.skill_lists', load: (call) => call('/reviews'), render: list },
  lesson_reviewer: { id: 'lessons', label: 'menu.lessons', load: (call) => call('/reviews'), render: list },
  assessor: {
    id: 'approvals',
    label: 'menu.approvals',
    load: async (call) => ({ ...(await call('/approvals')), ...(await call('/reviews')) }),
    render: approvals,
  },
};

startShell('supervisor', (me) => [SECTIONS[me.role]]).catch(showError);
