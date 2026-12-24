// The frame around every signed-in screen: top bar, menu, demo controls.
import {
  $, api, el, folderOf, formatDate, homeUrl, loadText, post, roomFromUrl, session, showError, t, watchRoom,
} from './common.js';

export const card = (title, ...children) => el('div', { class: 'card' }, title && el('h2', {}, title), ...children);
export const soon = () => [card(null, el('p', {}, t('app.soon')))];

function demoControls({ room, call, apply }) {
  const scenes = room.scenes.map((scene) =>
    el('button', {
      class: scene.id === room.scene ? '' : 'secondary',
      'aria-pressed': String(scene.id === room.scene),
      onclick: () => call('/room/scene', post({ scene: scene.id })).then(apply).catch(showError),
    }, t('demo.scene', { id: scene.id, date: formatDate(scene.at) })));

  // Two taps, so a stray touch cannot wipe the room mid-demo.
  let armed;
  const reset = el('button', {
    class: 'secondary',
    onclick: () => {
      if (!armed) {
        reset.textContent = t('demo.reset_again');
        armed = setTimeout(() => { armed = undefined; reset.textContent = t('demo.reset'); }, 4000);
        return;
      }
      clearTimeout(armed);
      armed = undefined;
      call('/room/reset', post()).then(apply).catch(showError);
    },
  }, t('demo.reset'));

  return [
    el('div', { class: 'cards' },
      card(t('demo.date'), el('p', { class: 'muted' }, t('demo.date_help')), el('div', { class: 'grid' }, scenes)),
      card(t('demo.room'),
        el('p', { class: 'code' }, room.code),
        el('img', { class: 'qr', src: `/api/rooms/${room.code}/qr.svg`, alt: t('start.qr_alt') }),
        el('p', {}, el('a', { href: `/index.html?room=${room.code}`, target: '_blank', rel: 'noopener' }, t('demo.other'))),
        el('div', { class: 'grid' },
          reset,
          el('button', {
            class: 'secondary',
            onclick: () => { session.clear(room.code); location.assign(`/index.html?room=${room.code}`); },
          }, t('demo.logout'))))),
  ];
}

// `sections(me)` returns [{ id, label, load?(call), render(data, context) }].
export async function startShell(folder, sections) {
  await loadText();
  const code = roomFromUrl();
  const leave = () => location.replace(code ? `/index.html?room=${code}` : '/index.html');
  const token = code && session.get(code)?.token;
  if (!token) return leave();

  const call = async (path, options = {}) => {
    try {
      return await api(path, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } });
    } catch (error) {
      // Logged out, or the room is gone: back to the start page.
      if ([401, 404, 410].includes(error.status)) { session.clear(code); leave(); }
      throw error;
    }
  };

  let room = await call('/room');
  if (folderOf(room.me.role) !== folder) return location.replace(homeUrl(room.me.role, code));
  const tabs = [...sections(room.me), { id: 'demo', label: 'menu.demo', render: (_, context) => demoControls(context) }];
  const current = () => tabs.find((tab) => tab.id === location.hash.slice(1)) ?? tabs[0];

  const menu = $('#menu');
  menu.setAttribute('aria-label', t('menu.label'));
  menu.replaceChildren(...tabs.map((tab) => el('a', { href: `#${tab.id}`, 'data-id': tab.id }, t(tab.label))));

  // A background update redraws the screen only if what it shows has changed,
  // so a recording or half-made choice is not wiped by someone else's action.
  let drawn;
  async function draw(force) {
    const tab = current();
    const data = tab.load ? await tab.load(call) : null;
    if (tab !== current()) return; // the person moved on while it loaded
    $('#bar').replaceChildren(
      el('strong', {}, room.me.name),
      el('span', {}, t(`role.${room.me.role}`)),
      el('span', {}, t('app.room', { code: room.code })),
      el('span', {}, formatDate(room.now)),
      el('span', { class: 'tag' }, t('app.sample_short')),
    );
    for (const link of menu.children) {
      if (link.dataset.id === tab.id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const key = JSON.stringify([tab.id, room.scene, data]);
    if (!force && key === drawn) return;
    drawn = key;
    const apply = async (next) => { room = next; showError(null); await draw(true); };
    const refresh = async () => { room = await call('/room'); await draw(true); };
    const parts = tab.render(data, { room, call, apply, refresh }).flat().filter(Boolean);
    $('#view').replaceChildren(el('h1', {}, t(tab.label)), ...parts);
    document.title = `${t(tab.label)} · ${t('app.name')}`;
  }

  window.addEventListener('hashchange', () => draw(true).catch(showError));
  await draw(true);
  watchRoom(code, room.version, async () => { room = await call('/room'); await draw(); });
}
