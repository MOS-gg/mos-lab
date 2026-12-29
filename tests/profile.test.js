import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyProfileAction, newProfile, weightedPick } from '../src/profile-engine.js';
import { absentDays, clearExtraAbsences, validateState } from '../src/engine.js';
import { migrateState, sameShape } from '../src/schema.js';

const defaults = JSON.parse(await readFile(new URL('../data/defaults.json', import.meta.url), 'utf8'));
const fresh = () => structuredClone(defaults);
test('limpar faltas remove extras e preserva a base de Sua rotina', () => {
  const state = fresh(); state.panel.absenceDays = 3;
  state.absence.mode = 'manual'; state.absence.manualDays = [1, 2];
  assert.equal(absentDays(state).size, 14);
  clearExtraAbsences(state);
  assert.equal(absentDays(state).size, 12);
  assert.equal(state.panel.absenceDays, 3);
  assert.deepEqual(state.absence.perMonth, [null, null, null, null]);
  assert.equal(absentDays(state).has(1), false);
});
test('JSON da primeira versão é migrado preservando ajustes', () => {
  const state = fresh(); delete state.panel.absenceDays;
  delete state.panel.coinTestBase; delete state.liveDrops; delete state.playground;
  state.absence.perMonth = [4, 4, 4, 4];
  state.roulette.common.at(-1).name = 'Baú raro';
  delete state.roulette.common.at(-1).chest;
  const migrated = migrateState(state);
  assert.equal(migrated.panel.absenceDays, 4);
  assert.equal(migrated.roulette.common.at(-1).chest, 'normal');
  assert.equal(sameShape(migrated, defaults), true);
  assert.deepEqual(validateState(migrated), []);
});
test('sorteio ignora pesos zero e respeita os intervalos', () => {
  const rows = [{ name: 'off', weight: 0 }, { name: 'a', weight: 1 }, { name: 'b', weight: 3 }];
  assert.equal(weightedPick(rows, () => 0).name, 'a');
  assert.equal(weightedPick(rows, () => .24).name, 'a');
  assert.equal(weightedPick(rows, () => .25).name, 'b');
  assert.throws(() => weightedPick([{ weight: 0 }]));
});
test('resgate paga XP/moedas/MMR, sorteia emoji e baú por intervalo', () => {
  const state = fresh(); state.liveDrops.chance = 1; state.chests.chance = 1;
  const profile = newProfile(state); profile.liveClaims = state.chests.claimsPerAttempt - 1;
  const result = applyProfileAction(profile, state, { type: 'claim' }, () => 0);
  assert.equal(result.profile.xp, 20);
  assert.equal(result.profile.coins, profile.coins + 100);
  assert.equal(result.profile.mmr, 15);
  assert.equal(result.profile.items.coffee, 1);
  assert.equal(result.profile.chests.normal, profile.chests.normal + 1);
  assert.equal(profile.items.coffee, 0, 'não altera o objeto anterior');
});
test('resgate usa multiplicador do nível antes do ganho sem aplicar MMR diário', () => {
  const state = fresh(), profile = newProfile(state); profile.xp = 45000;
  const { profile: next } = applyProfileAction(profile, state, { type: 'claim' }, () => .999);
  assert.equal(next.coins - profile.coins, 140);
  assert.equal(next.mmr - profile.mmr, 15);
});
test('roleta normal dá baú normal, premium dá raro, descontando o custo', () => {
  const state = fresh(), profile = newProfile(state);
  for (const [kind, chest] of [['common', 'normal'], ['premium', 'rare']]) {
    const result = applyProfileAction(profile, state, { type: 'spin', kind }, () => .999999);
    assert.equal(result.profile.chests[chest], profile.chests[chest] + 1);
    assert.equal(result.profile.coins, profile.coins - state.playground[kind === 'common' ? 'commonSpinCost' : 'premiumSpinCost']);
    assert.equal(result.event.chest, chest);
  }
});
test('roleta sem saldo ou sem prêmios não modifica o perfil', () => {
  const state = fresh(), profile = newProfile(state); profile.coins = 0;
  const original = structuredClone(profile);
  assert.throws(() => applyProfileAction(profile, state, { type: 'spin', kind: 'premium' }), /insuficientes/);
  state.playground.commonSpinCost = 0; state.roulette.common.forEach(row => row.weight = 0);
  assert.throws(() => applyProfileAction(profile, state, { type: 'spin', kind: 'common' }), /peso positivo/);
  assert.deepEqual(profile, original);
});
test('abrir cada tipo de baú consome uma unidade e entrega um material', () => {
  const state = fresh();
  for (const kind of ['normal', 'rare', 'epic']) {
    const profile = newProfile(state);
    const result = applyProfileAction(profile, state, { type: 'open', kind }, () => 0);
    assert.equal(result.profile.chests[kind], profile.chests[kind] - 1);
    assert.equal(Object.values(result.profile.materials).reduce((sum, n) => sum + n, 0), 1);
    assert.equal(result.profile.materials['Frasco de água pura'], 1);
    profile.chests[kind] = 0;
    assert.throws(() => applyProfileAction(profile, state, { type: 'open', kind }), /não tem/);
  }
});
test('combinar normal/raro consome a receita e produz a categoria seguinte', () => {
  const state = fresh(), profile = newProfile(state);
  const normal = applyProfileAction(profile, state, { type: 'combine', kind: 'normal' }).profile;
  assert.equal(normal.chests.normal, profile.chests.normal - state.chests.normalToRare);
  assert.equal(normal.chests.rare, profile.chests.rare + 1);
  const rare = applyProfileAction(normal, state, { type: 'combine', kind: 'rare' }).profile;
  assert.equal(rare.chests.epic, normal.chests.epic + 1);
  assert.throws(() => applyProfileAction(rare, state, { type: 'combine', kind: 'epic' }));
});
test('reset reinicia estoque, histórico e saldos com as regras atuais', () => {
  const state = fresh(); let profile = newProfile(state);
  profile = applyProfileAction(profile, state, { type: 'claim' }, () => 0).profile;
  state.playground.startingCoins = 300;
  const result = applyProfileAction(profile, state, { type: 'reset' });
  assert.deepEqual(result.profile, newProfile(state));
  assert.equal(result.profile.coins, 300);
});
