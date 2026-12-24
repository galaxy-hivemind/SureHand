// One training visit, as the learner, trainer or customer sees it.
import { button, doing } from './actions.js';
import { el, formatWhen, post, t } from './common.js';
import { card } from './shell.js';

export const visitTitle = (visit) => `${visit.trade}: ${visit.fault}`;
export const visitLine = (visit) => `${formatWhen(visit.when)} · ${visit.area}`;

// Allow or refuse, for the trainer or the customer.
export const consentButtons = (visit, context) => {
  const answer = (allow) => doing(context, () => context.call(`/visits/${visit.id}/consent`, post({ allow })));
  return el('div', { class: 'answer' }, button('visit.allow', answer(true)), button('visit.refuse', answer(false), true));
};

export const visitRequest = (visit, context) =>
  card(t('visit.request', { learner: visit.learner, trainer: visit.trainer }),
    el('p', {}, visitTitle(visit)),
    el('p', { class: 'muted' }, visitLine(visit)),
    el('p', {}, t('visit.ask', { learner: visit.learner })),
    consentButtons(visit, context));
