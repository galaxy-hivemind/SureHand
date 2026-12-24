// The frame around every signed-in screen: top bar, menu, demo controls.
import {
  $, api, el, folderOf, formatDate, homeUrl, loadText, post, roomFromUrl, session, showError, t, watchRoom,
} from './common.js';

export const card = (title, ...children) => el('div', { class: 'card' }, title && el('h2', {}, title), ...children);

// When something new arrives that sits at the top of a screen, bring it into view.
const counts = {};
export function showNews(key, count) {
  if (count > counts[key]) requestAnimationFrame(() => window.scrollTo(0, 0));
  counts[key] = count;
}

// Kept outside the screen, which is redrawn after the room changes.
let prepared = false;

function demoControls({ room, call, apply }) {
  const scenes = room.scenes.map((scene) =>
    el('button', {
      class: scene.id === room.scene ? '' : 'secondary',
      'aria-pressed': String(scene.id === room.scene),
      onclick: () => {
        prepared = false;
        call('/room/scene', post({ scene: scene.id })).then(apply).catch(showError);
      },
    }, t('demo.scene', { id: scene.id, date: formatDate(scene.at) })));

  // Two taps, so a stray touch cannot wipe the room mid-demo.
  const wipes = (label, path) => {
    let armed;
    const node = el('button', {
      class: 'secondary',
      onclick: () => {
        if (!armed) {
          node.textContent = t('demo.reset_again');
          armed = setTimeout(() => { armed = undefined; node.textContent = t(label); }, 4000);
          return;
        }
        clearTimeout(armed);
        armed = undefined;
        node.textContent = t(label);
        node.disabled = true;
        call(path, post())
          .then(async (next) => {
            prepared = path === '/room/prepare';
            await apply(next);
            // The message is at the end of the screen, below the button.
            if (prepared) window.scrollTo(0, document.documentElement.scrollHeight);
          })
          .catch(showError)
          .finally(() => { node.disabled = false; });
      },
    }, t(label));
    return node;
  };

  return [
    el('div', { class: 'cards' },
      card(t('demo.date'), el('p', { class: 'muted' }, t('demo.date_help')), el('div', { class: 'grid' }, scenes)),
      card(t('demo.room'),
        el('p', { class: 'code' }, room.code),
        el('img', { class: 'qr', src: `/api/rooms/${room.code}/qr.svg`, alt: t('start.qr_alt') }),
        el('p', {}, el('a', { href: `/index.html?room=${room.code}`, target: '_blank', rel: 'noopener' }, t('demo.other'))),
        el('div', { class: 'grid' },
          wipes('demo.reset', '/room/reset'),
          el('button', {
            class: 'secondary',
            onclick: () => { session.clear(room.code); location.assign(`/index.html?room=${room.code}`); },
          }, t('demo.logout')))),
      card(t('demo.walkthrough'),
        el('p', { class: 'muted' }, t('demo.walkthrough_help')),
        wipes('demo.prepare', '/room/prepare'),
        prepared && el('p', { role: 'status', class: 'good' }, t('demo.prepared')))),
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

  $('#view').replaceChildren(el('p', { class: 'muted', role: 'status' }, t('app.loading')));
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
  let shown;
  const loading = () => el('p', { class: 'muted', role: 'status' }, t('app.loading'));
  async function draw(force) {
    const tab = current();
    // On a slow network, say so instead of leaving the last screen up.
    if (tab.id !== shown) {
      $('#view').replaceChildren(el('h1', {}, t(tab.label)), loading());
      window.scrollTo(0, 0);
    }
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
    shown = tab.id;
    const apply = async (next) => { room = next; showError(null); await draw(true); };
    const refresh = async () => { room = await call('/room'); await draw(true); };
    const parts = tab.render(data, { room, call, apply, refresh }).flat(Infinity).filter(Boolean);
    $('#view').replaceChildren(el('h1', {}, t(tab.label)), ...parts);
    document.title = `${t(tab.label)} · ${t('app.name')}`;
  }

  window.addEventListener('hashchange', () => draw(true).catch(showError));
  await draw(true);
  watchRoom(code, room.version, async () => { room = await call('/room'); await draw(); });
}
