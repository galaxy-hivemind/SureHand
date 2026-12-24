// The three supervisors: approve, edit or send back, and approve learners.
import { button, doing } from './actions.js';
import { el, formatDate, formatWhen, post, showError, t } from './common.js';
import { card, startShell } from './shell.js';

const area = (value, rows) => el('textarea', { rows }, value);
const lines = (box) => box.value.split('\n');
const tick = (text, checked, value) => {
  const box = el('input', { type: 'checkbox', checked, value });
  return { box, node: el('label', { class: 'check' }, box, el('span', {}, text)) };
};

// What the item says now.
const PREVIEW = {
  skillList: (item) => el('ul', {}, item.lines.map((line) => el('li', {}, line))),
  checklist: (item) => el('ul', {}, item.lines.map((line) => el('li', {}, line))),
  lesson: (item) => [
    el('p', { class: 'warn' }, item.warning),
    item.sections.map((s) => [el('h3', {}, s.title), el('ul', {}, s.points.map((p) => el('li', {}, p)))]),
    el('h3', {}, t('review.quiz', { passMark: item.passMark, total: item.quiz.length })),
    el('ol', {}, item.quiz.map((q) =>
      el('li', {}, q.question,
        el('ul', {}, q.options.map((option, i) =>
          el('li', {}, i === q.answer ? el('strong', {}, `${option} — ${t('review.correct')}`) : option)))))),
  ],
};

// The reviewer's own edits. Each returns the form and how to read it back.
const EDITOR = {
  skillList(item) {
    const skills = item.allSkills.map((s) => tick(s.name, item.skills.includes(s.id), s.id));
    const simple = item.faults.map((f) => tick(f.name, f.simple, f.id));
    return {
      fields: [
        el('h3', {}, t('review.skills_in_list')), skills.map((s) => s.node),
        el('h3', {}, t('review.simple_jobs')), el('p', { class: 'muted' }, t('review.simple_help')), simple.map((s) => s.node),
      ],
      read: () => ({
        skills: skills.filter((s) => s.box.checked).map((s) => s.box.value),
        simple: Object.fromEntries(simple.map((s) => [s.box.value, s.box.checked])),
      }),
    };
  },
  lesson(item) {
    const boxes = item.sections.map((s) => ({ section: s, box: area(s.points.join('\n'), 8) }));
    return {
      fields: [el('p', { class: 'muted' }, t('review.one_per_line')),
        boxes.map(({ section, box }) => el('label', {}, section.title, box))],
      read: () => ({ sections: boxes.map(({ section, box }) => ({ skill: section.skill, points: lines(box) })) }),
    };
  },
  checklist(item) {
    const box = area(item.lines.join('\n'), 10);
    return {
      fields: [el('label', {}, t('review.one_per_line'), box)],
      read: () => ({ items: lines(box) }),
    };
  },
};

function reviewCard(item, context) {
  const comment = area('', 2);
  const decide = (action, changes) => doing(context, () =>
    context.call(`/reviews/${item.id}`, post({ action, comment: comment.value, changes: changes?.() })));
  const editor = EDITOR[item.kind](item);
  return card(item.title,
    el('p', {}, el('span', { class: `status ${item.status}` }, t(`status.${item.status}`))),
    item.decidedBy && item.status === 'approved' &&
      el('p', { class: 'muted' }, t('review.approved_by', { name: item.decidedBy })),
    item.comments.length > 0 && el('ul', {}, item.comments.map((c) => el('li', {}, t('review.said', { name: c.by, text: c.text })))),
    el('details', {}, el('summary', {}, t('review.read')), PREVIEW[item.kind](item)),
    el('details', {}, el('summary', {}, t('review.edit')), editor.fields, button('review.save', decide('approve', editor.read))),
    el('label', {}, t('review.comment'), comment),
    el('div', { class: 'answer' },
      item.status !== 'approved' && button('review.approve', decide('approve')),
      button('review.send_back', decide('send_back'), true)));
}

const list = (data, context) => [el('div', { class: 'cards' }, data.items.map((item) => reviewCard(item, context)))];

function learnerCard(r, context) {
  const ticks = r.checklist.map((i) => tick(i.text, false, i.id));
  const note = area('', 2);
  const send = (action) => doing(context, () => context.call(`/approvals/${r.id}`,
    post({ action, note: note.value, ticked: ticks.filter((x) => x.box.checked).map((x) => x.box.value) })));
  const approve = button('review.approve_learner', send('approve'));
  approve.disabled = true;
  for (const { box } of ticks) {
    box.addEventListener('change', () => {
      approve.disabled = r.missing.length > 0 || !ticks.every((x) => x.box.checked);
    });
  }
  return card(t('review.request', { name: r.name, trade: r.trade }),
    el('p', { class: 'muted' }, t('review.asked', { date: formatDate(r.requestedAt) })),
    el('p', {}, t(r.quizPassed ? 'review.quiz_passed' : 'review.quiz_not_passed')),
    el('p', {}, t('review.practised', { trainer: r.trainer, skills: r.practised.join(', ') })),
    r.visits.length > 0 && el('ul', {}, r.visits.map((v) =>
      el('li', {}, t('review.visit', { fault: v.fault, date: formatWhen(v.when), trainer: v.trainer }),
        el('div', { class: 'muted' }, v.marks.map((m) => `${m.name}: ${t(`learn.state.${m.mark}`)}`).join(', '))))),
    r.missing.map((key) => el('p', { class: 'warn' }, t(`review.missing.${key}`))),
    el('h3', {}, t('review.tick')),
    ticks.map((x) => x.node),
    el('label', {}, t('review.note'), note),
    approve,
    button('review.not_ready', send('not_ready'), true));
}

const approvals = (data, context) => [
  el('h2', {}, t('review.requests')),
  el('div', { class: 'cards' }, data.requests.length
    ? data.requests.map((r) => learnerCard(r, context))
    : card(null, el('p', {}, t('review.no_requests')))),
  data.approved.length > 0 && el('ul', {}, data.approved.map((a) => el('li', {}, t('review.approved_learner', a)))),
  el('h2', {}, t('review.checklists')),
  el('div', { class: 'cards' }, data.items.map((item) => reviewCard(item, context))),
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
