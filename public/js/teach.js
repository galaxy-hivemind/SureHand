// "Teach": learners asking to come along, and marking what they did.
import { doing } from './actions.js';
import { el, post, t } from './common.js';
import { card } from './shell.js';
import { consentButtons, visitLine, visitTitle } from './visits.js';

// Watched or practised, for each skill. Only "practised" closes the gap.
function marking(visit, context) {
  const marks = {};
  const done = el('button', { type: 'button', disabled: true }, t('teach.finish'));
  done.addEventListener('click', doing(context, () => context.call(`/visits/${visit.id}/complete`, post({ marks }))));
  return [
    el('p', { class: 'muted' }, t('teach.mark_help')),
    visit.covers.map((skill) => {
      const choices = ['watched', 'practised'].map((mark) =>
        el('button', {
          type: 'button', class: 'secondary', 'aria-pressed': 'false',
          onclick: () => {
            marks[skill.id] = mark;
            for (const b of choices) {
              const on = b === choices[mark === 'watched' ? 0 : 1];
              b.setAttribute('aria-pressed', String(on));
              b.classList.toggle('secondary', !on);
            }
            done.disabled = visit.covers.some((s) => !marks[s.id]);
          },
        }, t(`learn.state.${mark}`)));
      return el('div', {}, el('strong', {}, skill.name), el('div', { class: 'answer' }, choices));
    }),
    done,
  ];
}

const visitCard = (visit, context) =>
  card(t('teach.learner', { name: visit.learner }),
    el('p', {}, el('span', { class: `status visit-${visit.status}` }, t(`visit.status.${visit.status}`))),
    el('p', {}, visitTitle(visit)),
    el('p', { class: 'muted' }, visitLine(visit)),
    visit.answerNeeded && [el('p', {}, t('teach.ask', { name: visit.learner })), consentButtons(visit, context)],
    !visit.answerNeeded && visit.waitingFor.length > 0 && el('p', {}, t('visit.waiting', { names: visit.waitingFor.join(', ') })),
    visit.status === 'agreed' && marking(visit, context),
    visit.marks && el('ul', {}, visit.covers.map((s) => el('li', {}, `${s.name}: ${t(`learn.state.${visit.marks[s.id]}`)}`))));

const render = (data, context) => [
  card(null, el('p', {}, t('worker.credits', { count: data.credits }))),
  el('div', { class: 'cards' },
    data.visits.length ? data.visits.map((v) => visitCard(v, context)) : card(null, el('p', {}, t('teach.none')))),
];

export const teach = {
  id: 'teach',
  label: 'menu.teach',
  load: (call) => call('/workers/me/teaching'),
  render,
};
