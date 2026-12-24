// "Teach": learners asking to come along, and marking what they did.
import { doing } from './actions.js';
import { el, post, t } from './common.js';
import { icon } from './icons.js';
import { avatar, empty, note, stat, statusChip } from './ui.js';
import { consentButtons, visitLine, visitTitle } from './visits.js';

// Picks not yet sent, by visit. Kept here so that a redraw (another visit
// finished, or a new request arriving) does not wipe them.
const picked = new Map();

// Watched or practised, for each skill. Only "practised" closes the gap.
function marking(visit, context) {
  const marks = picked.get(visit.id) ?? {};
  picked.set(visit.id, marks);
  const unfinished = () => visit.covers.some((s) => !marks[s.id]);
  const done = el('button', { type: 'button', class: 'block', disabled: unfinished() }, icon('check'), t('teach.finish'));
  const send = async () => {
    await context.call(`/visits/${visit.id}/complete`, post({ marks }));
    picked.delete(visit.id);
  };
  done.addEventListener('click', doing(context, send, t('toast.visit_done')));
  return [
    el('p', { class: 'muted' }, t('teach.mark_help')),
    visit.covers.map((skill) => {
      const choices = ['watched', 'practised'].map((mark) =>
        el('button', {
          type: 'button', 'aria-pressed': String(marks[skill.id] === mark),
          onclick: (event) => {
            marks[skill.id] = mark;
            for (const b of choices) b.setAttribute('aria-pressed', String(b === event.currentTarget));
            done.disabled = unfinished();
          },
        }, icon(mark === 'watched' ? 'eye' : 'check'), t(`learn.state.${mark}`)));
      return el('div', { class: 'mark-row' }, el('strong', {}, skill.name),
        el('div', { class: 'toggle', role: 'group', 'aria-label': skill.name }, choices));
    }),
    done,
  ];
}

const visitCard = (visit, context) =>
  el('section', { class: 'card' },
    el('div', { class: 'identity' }, avatar(visit.learner),
      el('div', { class: 'grow' },
        el('h2', {}, t('teach.learner', { name: visit.learner })),
        el('p', { class: 'muted' }, visitTitle(visit))),
      statusChip(visit.status, t(`visit.status.${visit.status}`))),
    el('p', { class: 'muted' }, visitLine(visit)),
    visit.answerNeeded && [el('p', {}, t('teach.ask', { name: visit.learner })), consentButtons(visit, context)],
    !visit.answerNeeded && visit.waitingFor.length > 0 &&
      note('neutral', 'clock', t('visit.waiting', { names: visit.waitingFor.join(', ') })),
    visit.status === 'agreed' && marking(visit, context),
    visit.marks && el('ul', { class: 'chips' }, visit.covers.map((s) =>
      el('li', {}, `${s.name}: ${t(`learn.state.${visit.marks[s.id]}`)}`))));

const render = (data, context) => [
  el('section', { class: 'card stats one' }, stat('star', data.credits, t('worker.credits_label'))),
  data.visits.length
    ? el('div', { class: 'cards' }, data.visits.map((v) => visitCard(v, context)))
    : empty('teach', t('teach.none')),
];

export const teach = {
  id: 'teach',
  label: 'menu.teach',
  icon: 'teach',
  load: (call) => call('/workers/me/teaching'),
  render,
};
