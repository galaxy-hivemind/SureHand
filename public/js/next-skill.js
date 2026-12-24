// "My next skill": the warning, the choice of trade, then learning it.
import { button, doing } from './actions.js';
import { el, post, showError, t } from './common.js';
import { card, showNews } from './shell.js';
import { visitLine, visitTitle } from './visits.js';

const monthName = (month) => new Date(2026, month, 1).toLocaleString('en-IN', { month: 'long' });

const warning = (w) => el('p', { class: 'warn' },
  t('learn.warning', { trade: w.trade, from: monthName(w.from), to: monthName(w.to) }));

const parts = (option) => ['match', 'demand', 'ease', 'pay'].map((name) =>
  `${t(`learn.part.${name}`)} ${name === 'match' ? `${Math.round(option.match * 100)}%` : option[name]}`
  + (option.estimates.includes(name) ? ` (${t('learn.estimate')})` : '')).join(' · ');

function options(data, context) {
  const deal = el('select', {},
    el('option', { value: 'swap' }, t('learn.deal.swap')),
    el('option', { value: 'cash' }, t('learn.deal.cash')));
  return card(t('learn.choose'),
    el('p', { class: 'muted' }, t('learn.formula')),
    context && el('label', {}, t('learn.repay'), deal),
    el('ol', { class: 'rows' }, data.options.map((option, index) =>
      el('li', {},
        el('strong', {}, option.name), ' ', el('span', { class: 'status' }, option.score.toFixed(2)),
        el('div', { class: 'muted' }, parts(option)),
        option.locked
          ? el('div', { class: 'muted' }, t('learn.locked'))
          : context && button('learn.start',
            doing(context, () => context.call('/workers/me/learning', post({ trade: option.trade, deal: deal.value }))),
            index > 0, { trade: option.name })))));
}

const skillList = (learning) =>
  el('ul', { class: 'rows' }, learning.skills.map((skill) =>
    el('li', {},
      el('span', { class: `status skill-${skill.state}` }, t(`learn.state.${skill.state}`)), ' ', skill.name)));

function quiz(learning, context) {
  const result = el('p', { class: 'warn', role: 'alert', hidden: true });
  const submit = el('button', { type: 'button' }, t('learn.check'));
  const fields = learning.lesson.quiz.map((q) =>
    el('fieldset', {},
      el('legend', {}, q.question),
      q.options.map((text, index) =>
        el('label', { class: 'check' }, el('input', { type: 'radio', name: q.id, value: index }), el('span', {}, text)))));
  submit.addEventListener('click', async () => {
    const answers = Object.fromEntries(fields.map((f) => f.querySelector('input:checked')).filter(Boolean)
      .map((input) => [input.name, Number(input.value)]));
    submit.disabled = true;
    try {
      const outcome = await context.call(`/lessons/${learning.trade}/quiz`, post({ answers }));
      showError(null);
      if (outcome.passed) return await context.refresh();
      result.textContent = t('learn.failed', outcome);
      result.hidden = false;
    } catch (error) {
      showError(error);
    }
    submit.disabled = false;
  });
  return el('details', {}, el('summary', {}, t('learn.quiz')), fields, result, submit);
}

function lesson(learning, context) {
  const { lesson: found } = learning;
  if (!found) return card(t('learn.lesson'), el('p', {}, t('learn.no_lesson')));
  if (found.status !== 'approved') {
    return card(t('learn.lesson'),
      el('p', {}, t('learn.lesson_waiting')),
      found.note && el('p', { class: 'warn' }, t('learn.sent_back', { text: found.note })));
  }
  return card(found.title,
    el('p', { class: 'warn' }, found.warning),
    el('p', { class: 'muted' }, t('review.approved_by', { name: found.approvedBy })),
    found.sections.map((section) =>
      el('details', {}, el('summary', {}, section.title),
        el('ul', {}, section.points.map((point) => el('li', {}, point))))),
    learning.quizPassed ? el('p', {}, el('span', { class: 'status approved' }, t('learn.passed'))) : quiz(learning, context));
}

function visits(learning, context) {
  return card(t('learn.visits'),
    el('p', { class: 'muted' }, t('learn.visits_help')),
    el('ul', { class: 'rows' },
      learning.visits.map((visit) =>
        el('li', {},
          el('strong', {}, visitTitle(visit)), ' ',
          el('span', { class: `status visit-${visit.status}` }, t(`visit.status.${visit.status}`)),
          el('div', { class: 'muted' }, `${visitLine(visit)} · ${t('visit.with', { name: visit.trainer })}`),
          el('div', { class: 'muted' }, visit.covers.map((s) =>
            (visit.marks ? `${s.name}: ${t(`learn.state.${visit.marks[s.id]}`)}` : s.name)).join(', ')),
          visit.waitingFor.length > 0 && el('div', {}, t('visit.waiting', { names: visit.waitingFor.join(', ') })))),
      learning.suggestions.map((next) =>
        el('li', {},
          el('strong', {}, `${next.fault} · ${next.trainer}`),
          el('div', { class: 'muted' }, visitLine(next)),
          el('div', { class: 'muted' }, t('learn.covers', { skills: next.covers.join(', ') })),
          button('learn.ask_join', doing(context, () => context.call('/visits', post({ jobId: next.jobId }))), true)))),
    learning.uncovered.length > 0 && el('p', {}, t('learn.uncovered', { skills: learning.uncovered.join(', ') })));
}

function approval(learning, context) {
  return card(t('learn.approval'),
    learning.assessorNote && el('p', { class: 'warn' }, t('learn.assessor_note', { note: learning.assessorNote })),
    learning.waiting
      ? el('p', {}, t('worker.waiting'))
      : learning.canAsk
        ? button('learn.ask_approval', doing(context, () => context.call('/workers/me/approval', post({}))))
        : el('p', {}, t('learn.approval_needs')));
}

function render(data, context) {
  const { learning } = data;
  showNews('approved', data.approved.length);
  const warnings = [
    data.approved.map((a) => el('p', { class: 'good' }, t('learn.approved', { trade: a.trade, name: a.by }))),
    data.warnings.map(warning),
  ];
  if (!learning) return [warnings, el('div', { class: 'cards' }, options(data, context))];
  const chosen = data.options.find((option) => option.trade === learning.trade);
  return [
    warnings,
    el('div', { class: 'cards' },
      card(t('learn.learning', { trade: learning.name }),
        el('p', {}, t('learn.progress', { match: learning.match, count: learning.gapCount })),
        chosen && el('p', { class: 'muted' }, `${t('learn.score', { score: chosen.score.toFixed(2) })} · ${parts(chosen)}`),
        el('p', { class: 'muted' }, t(`learn.deal.${learning.deal}`)),
        skillList(learning)),
      lesson(learning, context),
      visits(learning, context),
      approval(learning, context)),
    el('details', {}, el('summary', {}, t('learn.compare')), options(data, null)),
  ];
}

export const nextSkill = {
  id: 'next-skill',
  label: 'menu.next_skill',
  load: (call) => call('/workers/me/next-skill'),
  render,
};
