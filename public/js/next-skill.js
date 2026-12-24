// "My next skill": the warning, the choice of trade, then learning it.
import { busy, button, doing } from './actions.js';
import { applianceArt, stamp, tradeClass } from './art.js';
import { el, post, t } from './common.js';
import { applianceName, icon } from './icons.js';
import { card, showNews } from './shell.js';
import {
  celebrate, chip, dateTile, listenButton, note, ring, statusChip, steps, toast,
} from './ui.js';
import { visitLine } from './visits.js';

// The same weights the server scores with, to draw each part's share.
const WEIGHTS = { match: 0.4, demand: 0.3, ease: 0.2, pay: 0.1 };
const PARTS = Object.keys(WEIGHTS);
const SKILL_ICONS = { had: 'check', practised: 'check', watched: 'eye', missing: 'circle' };

const monthName = (month, style = 'long') => new Date(2026, month, 15).toLocaleString('en-IN', { month: style });

const partText = (option, name) =>
  `${t(`learn.part.${name}`)} ${name === 'match' ? `${Math.round(option.match * 100)}%` : option[name]}`
  + (option.estimates.includes(name) ? ` (${t('learn.estimate')})` : '');
const partsText = (option) => PARTS.map((name) => partText(option, name)).join(' · ');

// Jobs in each month of last year, with the quiet months picked out.
function seasonChart({ trade, months, from, to }, now) {
  const top = Math.max(...months, 1);
  const quiet = (m) => from !== undefined && (m - from + 12) % 12 <= (to - from + 12) % 12;
  const say = (m) => t('learn.month_jobs', { month: monthName(m), count: months[m] });
  const readout = el('p', { class: 'readout', 'aria-live': 'polite' }, say(now));
  const pick = (m) => () => { readout.textContent = say(m); };
  return el('figure', { class: 'season' },
    el('figcaption', {}, t('learn.chart_title', { trade })),
    el('ol', { class: 'months' }, months.map((count, m) => el('li', {},
      el('button', {
        type: 'button', class: `month${quiet(m) ? ' quiet' : ''}${m === now ? ' now' : ''}`,
        'aria-label': say(m), onclick: pick(m), onfocus: pick(m), onpointerenter: pick(m),
      },
      el('i', { style: `--h:${count / top}` }),
      el('span', { 'aria-hidden': 'true' }, monthName(m, 'narrow')))))),
    readout,
    el('ul', { class: 'legend' },
      el('li', {}, el('i', { class: 'quiet' }), t('learn.chart_quiet')),
      el('li', {}, el('i', { class: 'busy-month' }), t('learn.chart_other'))));
}

function warning(w, data) {
  const season = data.seasons?.find((s) => s.trade === w.trade);
  return el('section', { class: 'card' },
    note('warn', applianceName(w.trade),
      t('learn.warning', { trade: w.trade, from: monthName(w.from), to: monthName(w.to) })),
    season && seasonChart(season, data.month));
}

const scoreBar = (option) =>
  el('div', { class: 'score-bar', role: 'img', 'aria-label': partsText(option) },
    PARTS.map((name, i) => el('i', {
      class: `s${i + 1}`, style: `width:${option[name] * WEIGHTS[name] * 100}%`, title: partText(option, name),
    })));

function dealPicker() {
  const inputs = ['swap', 'cash'].map((value, i) =>
    el('input', { type: 'radio', name: 'deal', value, checked: i === 0 }));
  return {
    node: el('fieldset', {}, el('legend', {}, t('learn.repay')),
      el('div', { class: 'tiles two' }, inputs.map((input, i) =>
        el('label', { class: 'tile' }, input,
          el('span', {}, icon(i === 0 ? 'refresh' : 'rupee'), t(`learn.deal.${input.value}`)))))),
    get value() { return inputs.find((input) => input.checked)?.value ?? 'swap'; },
  };
}

// The trades in score order. With a context the person can start one of them.
function options(data, context) {
  const deal = context && dealPicker();
  return [
    el('p', { class: 'muted' }, t('learn.formula')),
    el('ul', { class: 'legend' }, PARTS.map((name, i) =>
      el('li', {}, el('i', { class: `s${i + 1}` }), t(`learn.part.${name}`)))),
    deal?.node,
    el('ol', { class: 'options' }, data.options.map((option, index) =>
      el('li', { class: tradeClass(option.trade) },
        el('div', { class: 'option-head' },
          el('span', { class: 'tile-icon' }, applianceArt(option.trade)),
          el('strong', { class: 'grow' }, option.name),
          el('b', { class: 'score-value' }, option.score.toFixed(2))),
        scoreBar(option),
        el('p', { class: 'muted small' }, partsText(option)),
        option.locked
          ? el('p', { class: 'muted locked' }, icon('lock'), t('learn.locked'))
          : context && button('learn.start',
            doing(context,
              () => context.call('/workers/me/learning', post({ trade: option.trade, deal: deal.value })),
              t('toast.learning_started', { trade: option.name })),
            index > 0 ? 'secondary block' : 'block', 'arrow', { trade: option.name })))),
  ];
}

function quiz(learning, context) {
  const result = el('p', { class: 'note warn', role: 'alert', hidden: true });
  const submit = el('button', { type: 'button', class: 'block' }, icon('check'), t('learn.check'));
  const fields = learning.lesson.quiz.map((q) =>
    el('fieldset', {},
      el('legend', {}, q.question),
      q.options.map((text, index) =>
        el('label', { class: 'check' }, el('input', { type: 'radio', name: q.id, value: index }), el('span', {}, text)))));
  submit.addEventListener('click', async () => {
    const answers = Object.fromEntries(fields.map((f) => f.querySelector('input:checked')).filter(Boolean)
      .map((input) => [input.name, Number(input.value)]));
    busy(submit, true);
    try {
      const outcome = await context.call(`/lessons/${learning.trade}/quiz`, post({ answers }));
      if (outcome.passed) {
        celebrate(t('stamp.passed'));
        toast(t('learn.passed'));
        return await context.refresh();
      }
      result.textContent = t('learn.failed', outcome);
      result.hidden = false;
    } catch (error) {
      toast(error.message, 'bad');
    }
    busy(submit, false);
  });
  return el('details', { class: 'quiz' }, el('summary', {}, t('learn.quiz')), fields, result, submit);
}

function lesson(learning, context) {
  const { lesson: found } = learning;
  if (!found) return card(t('learn.lesson'), el('p', {}, t('learn.no_lesson')));
  if (found.status !== 'approved') {
    return card(t('learn.lesson'),
      note('neutral', 'lock', t('learn.lesson_waiting')),
      found.note && note('warn', 'alert', t('learn.sent_back', { text: found.note })));
  }
  return card(found.title,
    note('warn', 'alert', found.warning),
    listenButton(found.warning),
    el('p', { class: 'muted' }, t('review.approved_by', { name: found.approvedBy })),
    found.sections.map((section) =>
      el('details', {}, el('summary', {}, section.title),
        el('ul', {}, section.points.map((point) => el('li', {}, point))),
        listenButton([section.title, ...section.points].join('. ')))),
    learning.quizPassed ? el('p', {}, chip(t('learn.passed'), 'good', 'check')) : quiz(learning, context));
}

function visits(learning, context) {
  return card(t('learn.visits'),
    el('p', { class: 'muted' }, t('learn.visits_help')),
    el('ul', { class: 'job-list' },
      learning.visits.map((visit) =>
        el('li', {}, dateTile(visit.when),
          el('div', { class: 'grow' },
            el('strong', {}, visit.fault),
            el('span', { class: 'muted' }, `${visitLine(visit)} · ${t('visit.with', { name: visit.trainer })}`),
            el('ul', { class: 'chips' }, visit.covers.map((s) =>
              el('li', {}, visit.marks ? `${s.name}: ${t(`learn.state.${visit.marks[s.id]}`)}` : s.name))),
            visit.waitingFor.length > 0 && el('span', {}, t('visit.waiting', { names: visit.waitingFor.join(', ') })),
            statusChip(visit.status, t(`visit.status.${visit.status}`))))),
      learning.suggestions.map((next) =>
        el('li', {}, dateTile(next.when),
          el('div', { class: 'grow' },
            el('strong', {}, next.fault),
            el('span', { class: 'muted' }, `${visitLine(next)} · ${t('visit.with', { name: next.trainer })}`),
            el('span', { class: 'muted' }, t('learn.covers', { skills: next.covers.join(', ') })),
            button('learn.ask_join',
              doing(context, () => context.call('/visits', post({ jobId: next.jobId })), t('toast.join_asked')),
              'secondary', 'add'))))),
    learning.uncovered.length > 0 &&
      el('p', { class: 'muted' }, t('learn.uncovered', { skills: learning.uncovered.join(', ') })));
}

function approval(learning, context) {
  return card(t('learn.approval'),
    learning.assessorNote && note('warn', 'info', t('learn.assessor_note', { note: learning.assessorNote })),
    learning.waiting
      ? note('info', 'clock', t('worker.waiting'))
      : learning.canAsk
        ? button('learn.ask_approval',
          doing(context, () => context.call('/workers/me/approval', post({})), t('toast.approval_asked')),
          'block', 'approve')
        : el('p', { class: 'muted' }, t('learn.approval_needs')));
}

// Where the learner has got to: the four things that lead to approval.
function journey(learning) {
  // Nothing records that a lesson was read, so only a passed quiz ticks it off.
  const current = !learning.quizPassed ? 0 : learning.gapCount > 0 ? 2 : 3;
  return steps(['lesson', 'quiz', 'visits', 'approval'].map((step) => t(`learn.journey.${step}`)), current);
}

function progress(learning, chosen) {
  const held = learning.skills.filter((s) => s.state === 'had' || s.state === 'practised').length;
  return el('section', { class: `card trade-band ${tradeClass(learning.trade)}` },
    el('div', { class: 'learning-head' },
      el('span', { class: 'tile-icon big' }, applianceArt(learning.trade, true)),
      el('h2', { class: 'grow' }, t('learn.learning', { trade: learning.name }))),
    el('div', { class: 'progress-row' },
      ring(held, learning.skills.length, t('learn.ring_label', { held, total: learning.skills.length })),
      el('p', {}, t('learn.progress', { match: learning.match, count: learning.gapCount }))),
    journey(learning),
    el('ul', { class: 'skills' }, learning.skills.map((skill) =>
      el('li', { class: skill.state },
        el('span', { class: 'state' }, icon(SKILL_ICONS[skill.state])),
        el('span', { class: 'grow' }, skill.name),
        el('small', {}, t(`learn.state.${skill.state}`))))),
    el('p', { class: 'muted small' }, t(`learn.deal.${learning.deal}`)),
    chosen && el('p', { class: 'muted small' },
      `${t('learn.score', { score: chosen.score.toFixed(2) })} · ${partsText(chosen)}`));
}

function render(data, context) {
  const { learning } = data;
  showNews('approved', data.approved.length, t('stamp.approved'));
  showNews('learning', data.learning ? 1 : 0); // a newly started path is read from its top
  const banners = [
    data.approved.map((a) => el('div', { class: 'award' },
      stamp(t('stamp.approved'), 'green'),
      el('p', {}, t('learn.approved', { trade: a.trade, name: a.by })))),
    data.warnings.map((w) => warning(w, data)),
  ];
  if (!learning) {
    return [banners, el('div', { class: 'cards' }, card(t('learn.choose'), options(data, context)))];
  }
  const chosen = data.options.find((option) => option.trade === learning.trade);
  return [
    banners,
    el('div', { class: 'cards' },
      progress(learning, chosen),
      lesson(learning, context),
      visits(learning, context),
      approval(learning, context)),
    el('section', { class: 'card' },
      el('details', {}, el('summary', {}, t('learn.compare')), options(data, null))),
  ];
}

export const nextSkill = {
  id: 'next-skill',
  label: 'menu.next_skill',
  icon: 'next',
  load: (call) => call('/workers/me/next-skill'),
  render,
};
