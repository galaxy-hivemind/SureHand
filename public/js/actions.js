// Buttons that send one request and then redraw the screen.
import { el, showError, t } from './common.js';
import { icon } from './icons.js';
import { confirmSheet, toast } from './ui.js';

// Shows a spinner in the control and keeps it off while its request runs.
export function busy(control, on) {
  control.disabled = on;
  if (on) control.setAttribute('aria-busy', 'true');
  else control.removeAttribute('aria-busy');
}

export function doing(context, request, done) {
  return async (event) => {
    const control = event.currentTarget;
    busy(control, true);
    try {
      await request();
      showError(null);
      await context.refresh();
      if (done) toast(done);
    } catch (error) {
      toast(error.message, 'bad');
    }
    busy(control, false); // in case nothing on screen changed
  };
}

export const button = (label, onclick, kind = '', iconName, values) =>
  el('button', { type: 'button', class: kind, onclick }, iconName && icon(iconName), t(label, values));

// For steps that cannot be undone: a sheet says what will happen and asks.
export function careful({ label, title, body, yes, no = 'confirm.back', iconName, danger = true }, onclick, kind = 'quiet-danger') {
  return button(label, async (event) => {
    const control = event.currentTarget; // gone from the event after the wait
    const agreed = await confirmSheet({ title: t(title), body: t(body), yes: t(yes), no: t(no), danger });
    if (agreed) await onclick({ currentTarget: control });
  }, kind, iconName);
}
