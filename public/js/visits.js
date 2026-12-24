// One training visit, as the learner, trainer or customer sees it.
import { button, doing } from './actions.js';
import { el, formatWhen, post, t } from './common.js';
import { avatar } from './ui.js';

export const visitTitle = (visit) => `${visit.trade}: ${visit.fault}`;
export const visitLine = (visit) => `${formatWhen(visit.when)} · ${visit.area}`;

// Allow or refuse, for the trainer or the customer.
export const consentButtons = (visit, context) => {
  const answer = (allow) => doing(context,
    () => context.call(`/visits/${visit.id}/consent`, post({ allow })),
    t(allow ? 'toast.allowed' : 'toast.refused'));
  return el('div', { class: 'pair' },
    button('visit.allow', answer(true), '', 'check'), button('visit.refuse', answer(false), 'secondary', 'x'));
};

export const visitRequest = (visit, context) =>
  el('section', { class: 'card highlight' },
    el('div', { class: 'identity' }, avatar(visit.learner),
      el('h2', {}, t('visit.request', { learner: visit.learner, trainer: visit.trainer }))),
    el('p', {}, visitTitle(visit)),
    el('p', { class: 'muted' }, visitLine(visit)),
    el('p', {}, t('visit.ask', { learner: visit.learner })),
    consentButtons(visit, context));
