// Buttons that send one request and then redraw the screen.
import { el, showError, t } from './common.js';

// The control stays off while the request runs.
export function doing(context, request) {
  return async (event) => {
    const control = event.currentTarget;
    control.disabled = true;
    try {
      await request();
      showError(null);
      await context.refresh();
      control.disabled = false; // in case nothing on screen changed
    } catch (error) {
      showError(error);
      control.disabled = false;
    }
  };
}

export const button = (label, onclick, secondary = false, values) =>
  el('button', { type: 'button', class: secondary ? 'secondary' : '', onclick }, t(label, values));

// Two taps, for steps that cannot be undone.
export function careful(label, onclick) {
  let armed = false;
  const node = button(label, (event) => {
    if (armed) return onclick(event);
    armed = true;
    node.textContent = t('jobs.tap_again');
    setTimeout(() => { armed = false; node.textContent = t(label); }, 4000);
  }, true);
  return node;
}
