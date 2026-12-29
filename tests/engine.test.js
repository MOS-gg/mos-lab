import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { simulate, compute, absentDays, equivalentHours, validateState, levelAt, questThresholds, weightedCoins } from '../src/engine.js';
import { validateShape } from '../api.mjs';

const defaults = JSON.parse(await readFile(new URL('../data/defaults.json', import.meta.url), 'utf8'));
const reference = JSON.parse(await readFile(new URL('./excel-reference.json', import.meta.url), 'utf8'));
const fresh = () => structuredClone(defaults);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.00001, `${actual} != ${expected}`);

test('configuração original é válida', () => {
  assert.deepEqual(validateState(defaults), []);
  assert.equal(validateShape(defaults), true);
});
for (const scenario of ['panel', 'noIdle', 'withIdle']) {
  test(`${scenario}: XP e MMR preservam a referência do Excel; moedas do primeiro dia permanecem iguais`, () => {
    const rows = simulate(defaults, scenario);
    for (const [day, expected] of Object.entries(reference[scenario])) {
      for (const metric of ['xp', 'mmr']) near(rows[Number(day)][metric], expected[metric]);
    }
    near(rows[1].coins, reference[scenario]['1'].coins);
  });
}
test('curvas ideais preservam todos os ganhos e não aplicam faltas', () => {
  const results = compute(defaults);
  for (const scenario of ['panel', 'noIdle', 'withIdle']) {
    assert.equal(results[scenario].ideal[120].activeDays, 120);
    assert.equal(results[scenario].actual[120].activeDays, 112);
    assert.ok(results[scenario].ideal[120].xp > results[scenario].actual[120].xp);
  }
});
test('faltas consecutivas descontam o saldo da véspera sem remover moedas ou MMR', () => {
  const state = fresh(); state.absence.mode = 'manual'; state.absence.manualDays = [2, 3];
  const rows = simulate(state, 'panel');
  near(rows[2].xp, rows[1].xp * .98);
  near(rows[3].xp, rows[1].xp * .98 * .98);
  assert.equal(rows[3].coins, rows[1].coins);
  assert.equal(rows[3].mmr, rows[1].mmr);
  assert.equal(rows[3].dailyXp, 0);
});
test('faixas de idle aplicam rendimento marginal', () => {
  for (const [hours, expected] of [[0, 0], [3, 3], [4, 4], [5, 4.5], [6, 5], [8, 5.5]]) near(equivalentHours(defaults, hours), expected);
});
test('calendários usam quantidades por mês, finais de semana e dias manuais', () => {
  const state = fresh();
  assert.deepEqual([...absentDays(state)], [29, 30, 59, 60, 89, 90, 119, 120]);
  state.absence.mode = 'start'; assert.ok(absentDays(state).has(1));
  state.absence.mode = 'spread'; assert.ok(absentDays(state).has(15));
  state.absence.mode = 'weekends'; assert.equal(absentDays(state).size, 34);
  assert.ok(absentDays(state).has(6)); assert.equal(absentDays(state).has(8), false);
});
test('bônus usa o nível no início do dia; XP fixo aceita zero', () => {
  const state = fresh(); state.panel.fixedXp = 0;
  assert.equal(simulate(state, 'panel', false)[120].xp, 0);
  state.panel.fixedXp = null;
  state.panel.startMode = 'reference';
  assert.equal(simulate(state, 'panel')[0].xp, 45000);
  assert.equal(levelAt(state, 4999).name, 'Madeira');
  assert.equal(levelAt(state, 5000).name, 'Bronze');
});
test('mudar a rotina do Painel não altera os dois cenários hipotéticos', () => {
  const state = fresh(), before = compute(state);
  state.panel.counts.watch = 5;
  const after = compute(state);
  assert.ok(after.panel.actual[120].xp < before.panel.actual[120].xp);
  assert.deepEqual(after.noIdle, before.noIdle);
  assert.deepEqual(after.withIdle, before.withIdle);
});
test('taskboard e quests opcionais pagam apenas em dias ativos e quests uma única vez', () => {
  const state = fresh(); state.absence.mode = 'manual'; state.absence.manualDays = [1];
  const rows = simulate(state, 'panel', true, { tasks: 'normal', quests: true });
  assert.equal(rows[1].taskXp, 0);
  assert.equal(rows[1].questXp, 0);
  assert.equal(rows[120].questXp, 3300);
  assert.ok(rows[120].taskXp > 0);
  const thresholds = questThresholds(state);
  assert.equal(thresholds[6].threshold, 4);
  assert.equal(thresholds[2].threshold, 500);
});
test('validação impede curvas inválidas, quantidades incompatíveis e JSON parcial', () => {
  const state = fresh(); state.levels[2].adjustable = 1000;
  assert.ok(validateState(state).some(error => error.includes('Curva')));
  assert.equal(validateShape({ version: 1 }), false);
  state.absence.perMonth[0] = 31;
  assert.ok(validateState(state).some(error => error.includes('faltas')));
});
test('roletas calculam médias ponderadas sem falhar com pesos zerados', () => {
  near(weightedCoins(defaults.roulette.common), 137.25490196078434);
  near(weightedCoins(defaults.roulette.premium), 18095.23809523809);
  assert.equal(weightedCoins([{ weight: 0, coins: 100 }]), 0);
});
