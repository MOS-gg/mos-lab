import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createBrowserStore } from '../src/browser-store.js';
import { createBackup, parseBackup, validateProfile } from '../src/backup.js';
import { newProfile } from '../src/profile-engine.js';

const defaults = JSON.parse(await readFile(new URL('../data/defaults.json', import.meta.url), 'utf8'));
function setup() {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const factory = key => createBrowserStore({ defaults, storage, key });
  return { storage, values, factory, store: factory('test-app') };
}
test('modo estático salva JSON completo e recupera em uma nova instância', async () => {
  const { store, factory, values } = setup();
  const initial = await store.load(); initial.state.panel.counts.watch = 12;
  await store.saveState(initial.state); await store.action({ type: 'claim' });
  const loaded = await factory('test-app').load();
  assert.equal(loaded.state.panel.counts.watch, 12);
  assert.equal(loaded.profile.liveClaims, 1);
  assert.equal(JSON.parse(values.get('test-app')).format, 'mos-lab-backup');
});
test('ações simultâneas no navegador preservam todos os resgates', async () => {
  const { store } = setup(); await store.load();
  await Promise.all(Array.from({ length: 8 }, () => store.action({ type: 'claim' })));
  assert.equal((await store.load()).profile.liveClaims, 8);
});
test('backup completo transporta configuração e inventário; JSON antigo preserva perfil', async () => {
  const { store } = setup(); const second = setup();
  await store.load(); await store.action({ type: 'claim' });
  const snapshot = await store.load(); snapshot.state.panel.absenceDays = 4;
  const backup = createBackup(snapshot.state, snapshot.profile);
  const imported = await second.store.restore(backup);
  assert.equal(imported.state.panel.absenceDays, 4); assert.equal(imported.profile.liveClaims, 1);
  const old = structuredClone(defaults); old.panel.absenceDays = 1;
  const legacy = await second.store.restore(old);
  assert.equal(legacy.state.panel.absenceDays, 1); assert.equal(legacy.profile.liveClaims, 1);
});
test('backup inválido e falha de gravação não alteram dados anteriores', async () => {
  const { store, storage, values } = setup(); const initial = await store.load();
  const before = values.get('test-app'); const invalid = createBackup(initial.state, initial.profile);
  invalid.profile.chests.normal = -2;
  await assert.rejects(store.restore(invalid), /inventário/);
  assert.equal(values.get('test-app'), before);
  storage.setItem = () => { throw new Error('Quota exceeded'); };
  await assert.rejects(store.action({ type: 'claim' }), /salvar no navegador/);
  assert.equal(values.get('test-app'), before);
});
test('dados corrompidos são preservados e podem ser recuperados por backup completo', async () => {
  const { store, values } = setup(); values.set('test-app', '{broken');
  await assert.rejects(store.load(), /inválidos/); assert.equal(values.get('test-app'), '{broken');
  await store.restore(createBackup(defaults, newProfile(defaults)));
  assert.equal((await store.load()).profile.liveClaims, 0);
});
test('armazenamento de outros caminhos permanece independente', async () => {
  const { store, factory } = setup(); await store.action({ type: 'claim' });
  assert.equal((await factory('other-repo').load()).profile.liveClaims, 0);
  assert.equal((await store.load()).profile.liveClaims, 1);
});
test('validação rejeita inventários e formatos de backup incompatíveis', () => {
  const profile = newProfile(defaults); profile.history = [null];
  assert.equal(validateProfile(profile), false);
  const backup = createBackup(defaults, newProfile(defaults)); backup.version = 99;
  assert.throws(() => parseBackup(backup, defaults), /Versão/);
});
