// The frame around every signed-in screen: top bar, tabs, demo controls.
import {
  $, api, el, folderOf, formatDate, homeUrl, loadText, post, roomFromUrl, session, showError, t, watchRoom,
} from './common.js';
import { icon } from './icons.js';
import {
  avatar, celebrate, chip, confirmSheet, empty, hush, note, skeleton, swap, toast,
} from './ui.js';

export const card = (title, ...children) =>
  el('section', { class: 'card' }, title && el('h2', {}, title), ...children);

// When something new arrives that sits at the top of a screen, bring it into
// view. Give a word to have it stamped too.
const counts = {};
export function showNews(key, count, word) {
  if (count > counts[key]) {
    requestAnimationFrame(() => window.scrollTo(0, 0));
    if (word) celebrate(word);
  }
  counts[key] = count;
}

function demoControls({ room, call, apply }) {
  const scenes = el('div', { class: 'timeline' }, room.scenes.map((scene) => {
    const on = scene.id === room.scene;
    return el('button', {
      type: 'button', class: 'scene', 'aria-pressed': String(on),
      'aria-label': t('demo.scene', { id: scene.id, date: formatDate(scene.at) }),
      onclick: () => call('/room/scene', post({ scene: scene.id })).then(apply).catch((e) => toast(e.message, 'bad')),
    }, el('i', {}, on ? icon('check') : String(scene.id)), el('span', {}, formatDate(scene.at)));
  }));

  // These wipe the room, so a sheet asks first.
  const wipes = (label, path, question, done, iconName) => el('button', {
    type: 'button', class: 'secondary',
    onclick: async (event) => {
      const control = event.currentTarget;
      const agreed = await confirmSheet({
        title: t(`confirm.${question}_title`), body: t(`confirm.${question}_body`),
        yes: t(label), no: t('confirm.back'), danger: true,
      });
      if (!agreed) return;
      control.disabled = true;
      try {
        await apply(await call(path, post()));
        toast(t(done));
      } catch (error) {
        toast(error.message, 'bad');
      }
      control.disabled = false;
    },
  }, icon(iconName), t(label));

  return [
    el('div', { class: 'cards' },
      card(t('demo.date'), el('p', { class: 'muted' }, t('demo.date_help')), scenes),
      card(t('demo.room'),
        el('p', { class: 'code' }, room.code),
        el('img', { class: 'qr', src: `/api/rooms/${room.code}/qr.svg`, alt: t('start.qr_alt'), width: 180, height: 180 }),
        el('a', {
          class: 'button secondary', href: `/index.html?room=${room.code}`, target: '_blank', rel: 'noopener',
        }, icon('profile'), t('demo.other'))),
      card(t('demo.walkthrough'),
        el('p', { class: 'muted' }, t('demo.walkthrough_help')),
        el('div', { class: 'stack' },
          wipes('demo.prepare', '/room/prepare', 'prepare', 'demo.prepared', 'next'),
          wipes('demo.reset', '/room/reset', 'reset', 'demo.was_reset', 'refresh')))),
  ];
}

// `sections(me)` returns [{ id, label, icon, load?(call), render(data, context) }].
export async function startShell(folder, sections) {
  await loadText();
  const code = roomFromUrl();
  const leave = () => location.replace(code ? `/index.html?room=${code}` : '/index.html');
  const token = code && session.get(code)?.token;
  if (!token) return leave();
  // "Back" and "forward" can restore this screen from memory. If the tab has since
  // logged out or changed person, start again rather than show it.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && session.get(code)?.token !== token) location.reload();
  });

  const call = async (path, options = {}) => {
    try {
      return await api(path, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } });
    } catch (error) {
      // Logged out, or the room is gone: back to the start page.
      if ([401, 404, 410].includes(error.status)) { session.clear(code); leave(); }
      throw error;
    }
  };

  const view = $('#view');
  view.replaceChildren(skeleton());
  let room = await call('/room');
  if (folderOf(room.me.role) !== folder) return location.replace(homeUrl(room.me.role, code));
  const tabs = [...sections(room.me),
    { id: 'demo', label: 'menu.demo', icon: 'demo', render: (_, context) => demoControls(context) }];
  const current = () => tabs.find((tab) => tab.id === location.hash.slice(1)) ?? tabs[0];

  async function logOut() {
    const agreed = await confirmSheet({
      title: t('logout.title', { name: room.me.name }), body: t('logout.body'),
      yes: t('app.logout'), no: t('logout.stay'),
    });
    if (!agreed) return;
    session.clear(code);
    sessionStorage.setItem('surehand:notice', 'logout.done');
    location.replace(`/index.html?room=${code}`);
  }

  $('#bar').replaceChildren(
    avatar(room.me.name),
    el('div', { class: 'who' }, el('strong', {}, room.me.name), el('span', {}, t(`role.${room.me.role}`))),
    el('button', { type: 'button', class: 'secondary small', onclick: logOut }, icon('logout'), el('span', {}, t('app.logout'))));

  const menu = $('#menu');
  menu.setAttribute('aria-label', t('menu.label'));
  menu.replaceChildren(
    ...tabs.map((tab) => el('a', { href: `#${tab.id}`, 'data-id': tab.id },
      el('span', { class: 'pill' }, icon(tab.icon)), el('span', {}, t(tab.label)))));

  const offline = note('warn offline', 'offline', t('app.offline_banner'));
  offline.setAttribute('role', 'status');
  offline.hidden = navigator.onLine;
  window.addEventListener('offline', () => { offline.hidden = false; });
  window.addEventListener('online', () => { offline.hidden = true; });
  const facts = el('div', { class: 'context' });
  view.before(offline, facts);

  const title = (tab) => el('h1', {}, t(tab.label));
  // A background update redraws the screen only if what it shows has changed,
  // so a recording or half-made choice is not wiped by someone else's action.
  let drawn;
  let shown;
  async function draw(force) {
    const tab = current();
    const entering = tab.id !== shown;
    for (const link of menu.querySelectorAll('a')) {
      if (link.dataset.id === tab.id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    // On a slow network, show grey shapes instead of leaving the last screen up.
    let slow;
    if (entering) {
      hush();
      slow = setTimeout(() => {
        shown = undefined;
        view.classList.remove('enter');
        view.replaceChildren(title(tab), skeleton());
        window.scrollTo(0, 0);
      }, 350);
    }
    let data;
    try {
      data = tab.load ? await tab.load(call) : null;
    } catch (error) {
      if (entering && tab === current()) {
        shown = undefined;
        view.replaceChildren(title(tab), empty('offline', error.message,
          el('button', { type: 'button', onclick: () => draw(true).catch(showError) }, icon('refresh'), t('app.retry'))));
      }
      throw error;
    } finally {
      clearTimeout(slow);
    }
    if (tab !== current()) return; // the person moved on while it loaded
    facts.replaceChildren(
      chip(formatDate(room.now), 'neutral', 'calendar'),
      chip(t('app.room', { code: room.code }), 'neutral', 'home'),
      chip(t('app.sample_short'), 'warn'));
    // The seconds left on an offer always differ, so they do not count as news.
    const key = JSON.stringify([tab.id, room.scene, data], (name, value) => (name === 'offerSecondsLeft' ? undefined : value));
    if (!force && key === drawn) return;
    drawn = key;
    const apply = async (next) => { room = next; showError(null); await draw(true); };
    const refresh = async () => { room = await call('/room'); await draw(true); };
    const parts = tab.render(data, { room, call, apply, refresh }).flat(Infinity).filter(Boolean);
    const paint = () => {
      view.classList.toggle('enter', entering);
      view.replaceChildren(title(tab), ...parts);
      if (entering) window.scrollTo(0, 0);
    };
    shown = tab.id;
    document.title = `${t(tab.label)} · ${t('app.name')}`;
    if (entering) await swap(paint);
    else paint();
  }

  window.addEventListener('hashchange', () => draw(true).catch(showError));
  await draw(true);
  watchRoom(code, room.version, async () => { room = await call('/room'); await draw(); });
}
