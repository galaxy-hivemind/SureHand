// The three supervisors: approve, edit or send back, and approve learners.
import { button, doing } from './actions.js';
import { applianceArt, stamp, tradeClass } from './art.js';
import { el, formatDate, formatWhen, post, showError, t } from './common.js';
import { icon } from './icons.js';
import { startShell } from './shell.js';
import { avatar, celebrate, chip, empty, heading, meter, note, statusChip } from './ui.js';

const area = (value, rows, label) => el('textarea', { rows, 'aria-label': label }, value);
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
    note('warn', 'alert', item.warning),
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
        boxes.map(({ section, box }) => el('label', { class: 'field' }, section.title, box))],
      read: () => ({ sections: boxes.map(({ section, box }) => ({ skill: section.skill, points: lines(box) })) }),
    };
  },
  checklist(item) {
    const box = area(item.lines.join('\n'), 10);
    return {
      fields: [el('label', { class: 'field' }, t('review.one_per_line'), box)],
      read: () => ({ items: lines(box) }),
    };
  },
};

function reviewCard(item, context) {
  const comment = area('', 2, t('review.comment'));
  const decide = (action, changes) => doing(context, async () => {
    await context.call(`/reviews/${item.id}`, post({ action, comment: comment.value, changes: changes?.() }));
    if (action === 'approve') celebrate(t('stamp.approved'));
  }, t(action === 'approve' ? 'toast.approved' : 'toast.sent_back'));
  const editor = EDITOR[item.kind](item);
  return el('section', { class: 'card' },
    el('div', { class: 'card-head' }, el('h2', {}, item.title), statusChip(item.status, t(`status.${item.status}`))),
    item.decidedBy && item.status === 'approved' && el('div', { class: 'stamped' },
      el('p', { class: 'muted' }, t('review.approved_by', { name: item.decidedBy })),
      stamp(t('stamp.approved'), 'green')),
    item.comments.length > 0 && el('ul', { class: 'comments' }, item.comments.map((c) =>
      el('li', {}, avatar(c.by), el('span', {}, t('review.said', { name: c.by, text: c.text }))))),
    el('details', {}, el('summary', {}, t('review.read')), PREVIEW[item.kind](item)),
    el('details', {}, el('summary', {}, t('review.edit')), editor.fields,
      button('review.save', decide('approve', editor.read), 'block', 'check')),
    el('label', { class: 'field' }, t('review.comment'), comment),
    el('div', { class: 'pair' },
      item.status !== 'approved' && button('review.approve', decide('approve'), '', 'check'),
      button('review.send_back', decide('send_back'), 'secondary', 'refresh')));
}

const list = (data, context) => [el('div', { class: 'cards' }, data.items.map((item) => reviewCard(item, context)))];

function learnerCard(r, context) {
  const ticks = r.checklist.map((i) => tick(i.text, false, i.id));
  const remark = area('', 2, t('review.note'));
  const send = (action) => doing(context, async () => {
    await context.call(`/approvals/${r.id}`,
      post({ action, note: remark.value, ticked: ticks.filter((x) => x.box.checked).map((x) => x.box.value) }));
    if (action === 'approve') celebrate(t('stamp.approved'));
  }, t(action === 'approve' ? 'toast.learner_approved' : 'toast.not_ready'));
  const approve = button('review.approve_learner', send('approve'), 'block', 'approve');
  approve.disabled = true;
  const counted = el('p', { class: 'muted small' }, t('review.ticked', { done: 0, total: ticks.length }));
  const bar = meter(0, t('review.tick'));
  for (const { box } of ticks) {
    box.addEventListener('change', () => {
      const done = ticks.filter((x) => x.box.checked).length;
      counted.textContent = t('review.ticked', { done, total: ticks.length });
      bar.firstChild.style.width = `${(done / ticks.length) * 100}%`;
      bar.setAttribute('aria-valuenow', Math.round((done / ticks.length) * 100));
      approve.disabled = r.missing.length > 0 || done < ticks.length;
    });
  }
  return el('section', { class: 'card' },
    el('div', { class: 'identity' }, avatar(r.name),
      el('h2', { class: 'grow' }, t('review.request', { name: r.name, trade: r.trade })),
      el('span', { class: `tile-icon ${tradeClass(r.trade)}` }, applianceArt(r.trade))),
    el('p', { class: 'muted' }, t('review.asked', { date: formatDate(r.requestedAt) })),
    el('p', {}, chip(t(r.quizPassed ? 'review.quiz_passed' : 'review.quiz_not_passed'),
      r.quizPassed ? 'good' : 'warn', r.quizPassed ? 'check' : 'clock')),
    el('p', {}, t('review.practised', { trainer: r.trainer, skills: r.practised.join(', ') })),
    r.visits.length > 0 && el('ul', { class: 'rows' }, r.visits.map((v) =>
      el('li', {}, t('review.visit', { fault: v.fault, date: formatWhen(v.when), trainer: v.trainer }),
        el('div', { class: 'muted' }, v.marks.map((m) => `${m.name}: ${t(`learn.state.${m.mark}`)}`).join(', '))))),
    r.missing.map((key) => note('warn', 'alert', t(`review.missing.${key}`))),
    el('h3', {}, t('review.tick')),
    ticks.map((x) => x.node),
    bar, counted,
    el('label', { class: 'field' }, t('review.note'), remark),
    approve,
    button('review.not_ready', send('not_ready'), 'secondary block'));
}

const approvals = (data, context) => [
  heading('approve', t('review.requests')),
  data.requests.length
    ? el('div', { class: 'cards' }, data.requests.map((r) => learnerCard(r, context)))
    : empty('medal', t('review.no_requests')),
  data.approved.length > 0 && el('ul', { class: 'chips' }, data.approved.map((a) =>
    el('li', {}, icon('medal'), t('review.approved_learner', a)))),
  heading('lists', t('review.checklists')),
  el('div', { class: 'cards' }, data.items.map((item) => reviewCard(item, context))),
];

const SECTIONS = {
  skill_reviewer: { id: 'lists', label: 'menu.skill_lists', icon: 'lists', load: (call) => call('/reviews'), render: list },
  lesson_reviewer: { id: 'lessons', label: 'menu.lessons', icon: 'lesson', load: (call) => call('/reviews'), render: list },
  assessor: {
    id: 'approvals',
    label: 'menu.approvals',
    icon: 'approve',
    load: async (call) => ({ ...(await call('/approvals')), ...(await call('/reviews')) }),
    render: approvals,
  },
};

startShell('supervisor', (me) => [SECTIONS[me.role]]).catch(showError);
