// Helpers shared by every page.
export async function api(path, options) {
  let response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch {
    throw new Error(t('app.offline'));
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(data.error || `Request failed (${response.status}).`), { status: response.status });
  }
  return data;
}

export const post = (body, headers) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body ?? {}),
});

export const $ = (selector) => document.querySelector(selector);

// Builds an element. Text is always added as text, never as HTML.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (value !== undefined && value !== false) node.setAttribute(name, value === true ? '' : value);
  }
  // Lists may be nested to any depth.
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

// Screen text lives in /text/en.json, so other languages can be added later.
let words = {};
export async function loadText() {
  words = await (await fetch('/text/en.json')).json();
}
export const t = (key, values = {}) =>
  (words[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
export function applyText() {
  for (const node of document.querySelectorAll('[data-text]')) node.textContent = t(node.dataset.text);
}

export const india = (options) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...options });
export const formatDate = (iso) => india({ day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
export const formatWhen = (iso) =>
  india({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
export const rupees = (paise) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(paise / 100);

export const roomFromUrl = () =>
  new URLSearchParams(location.search).get('room')?.trim().toUpperCase() || null;

// sessionStorage is per tab, so two tabs can hold two different people.
export const session = {
  get: (room) => JSON.parse(sessionStorage.getItem(`surehand:${room}`) ?? 'null'),
  set: (room, value) => sessionStorage.setItem(`surehand:${room}`, JSON.stringify(value)),
  clear: (room) => sessionStorage.removeItem(`surehand:${room}`),
};

const FOLDERS = {
  worker: 'worker',
  contractor: 'contractor',
  customer: 'customer',
  skill_reviewer: 'supervisor',
  lesson_reviewer: 'supervisor',
  assessor: 'supervisor',
};
export const homeUrl = (role, room) => `/${FOLDERS[role]}/index.html?room=${room}`;
export const folderOf = (role) => FOLDERS[role];

export function showError(error) {
  const box = $('#error');
  box.textContent = error ? error.message : '';
  box.hidden = !error;
}

// Ask for the room's version every 3 seconds while the tab is visible,
// and call onChange when another device has saved something.
export function watchRoom(code, knownVersion, onChange) {
  let version = knownVersion;
  let timer;
  let stopped = false;
  async function tick() {
    clearTimeout(timer);
    if (stopped || document.hidden) return;
    try {
      const latest = (await api(`/rooms/${code}/version`)).version;
      if (latest !== version) {
        await onChange();
        version = latest;
      }
      showError(null);
    } catch (error) {
      showError(error);
      if (error.status === 404 || error.status === 410) stopped = true;
    }
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(tick, 3000);
  }
  document.addEventListener('visibilitychange', tick);
  tick();
}
