// Helpers shared by every page.
export async function api(path, options) {
  const response = await fetch(`/api${path}`, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(data.error || `Request failed (${response.status}).`), { status: response.status });
  }
  return data;
}

export const $ = (selector) => document.querySelector(selector);

export const roomFromUrl = () =>
  new URLSearchParams(location.search).get('room')?.trim().toUpperCase() || null;

export const deviceName = () => (matchMedia('(max-width: 899px)').matches ? 'Phone' : 'Laptop');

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
      if (error.status === 404) stopped = true;
    }
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(tick, 3000);
  }
  document.addEventListener('visibilitychange', tick);
  tick();
}
