import publishedDefaults from 'virtual:mos-defaults';
import { createBrowserStore } from './browser-store.js';

export const browserOnly = import.meta.env.MODE === 'pages';
const basePath = new URL(import.meta.env.BASE_URL, location.href).pathname;
const local = browserOnly ? createBrowserStore({ defaults: publishedDefaults, storage: {
  getItem: key => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value),
}, key: `mos-lab:${basePath}:v1`, locks: navigator.locks }) : null;
async function request(path, options) {
  const response = await fetch(path, options);
  let body;
  try { body = await response.json(); } catch { throw new Error('O servidor local não respondeu como esperado. Reinicie npm run dev.'); }
  if (!response.ok) throw new Error(body.error || 'Não foi possível concluir a operação.');
  return body;
}
const json = (method, data) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
export const dataClient = {
  async load() {
    if (local) return local.load();
    const [state, defaults, profile] = await Promise.all(['/api/state', '/api/defaults', '/api/profile'].map(path => request(path)));
    return { state, defaults, profile };
  },
  saveState: state => local ? local.saveState(state) : request('/api/state', json('PUT', state)),
  action: action => local ? local.action(action) : request('/api/profile/actions', json('POST', action)),
  restore: backup => local ? local.restore(backup) : request('/api/backup', json('PUT', backup)),
};
