import { chromium } from 'playwright-core';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const url = process.env.APP_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const original = await (await fetch(url + '/api/state')).json();
const originalProfile = await (await fetch(url + '/api/profile')).json();
const dataDir = process.env.MOS_DATA_DIR || fileURLToPath(new URL('../data/', import.meta.url));
async function waitSaved() {
  await page.waitForFunction(() => document.querySelector('#save-status')?.textContent.includes('Salvo em JSON'));
}
try {
  await page.goto(url);
  await page.getByRole('heading', { name: 'Temporada em perspectiva.' }).waitFor();
  assert.equal(await page.locator('.result-card').count(), 3);
  assert.equal(await page.locator('#season-chart path[stroke-dasharray]').count(), 3);
  const before = await page.locator('.big-number').first().textContent();
  await page.locator('[data-path="panel.counts.watch"]').fill('25');
  await waitSaved();
  assert.notEqual(await page.locator('.big-number').first().textContent(), before);
  const file = JSON.parse(await readFile(resolve(dataDir, 'state.json'), 'utf8'));
  assert.equal(file.panel.counts.watch, 25);
  await page.reload();
  await page.getByRole('heading', { name: 'Temporada em perspectiva.' }).waitFor();
  assert.equal(await page.locator('[data-path="panel.counts.watch"]').inputValue(), '25');
  await page.locator('[data-day="1"]').click();
  await waitSaved();
  assert.equal(await page.locator('[data-day="1"]').getAttribute('aria-pressed'), 'true');
  assert.equal((await (await fetch(url + '/api/state')).json()).absence.mode, 'manual');
  await page.locator('[data-path="panel.absenceDays"]').fill('3');
  await page.locator('#clear-absences').click();
  await waitSaved();
  assert.equal(await page.locator('.day.absent').count(), 12);
  assert.equal(await page.locator('[data-day="1"]').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('.routine [data-path="panel.referenceLevel"]').count(), 1);
  await page.locator('[data-path="panel.referenceLevel"]').selectOption('Prata');
  await page.locator('[data-path="panel.coinTestBase"]').fill('2000');
  assert.ok((await page.locator('.coin-result').textContent()).includes('2.400'));
  await page.locator('[data-level-guide="1"]').click();
  assert.equal(await page.locator('[data-guide-index="1"]').count(), 0);
  await page.locator('[data-level-guide="1"]').click();
  assert.equal(await page.locator('[data-guide-index="1"]').count(), 1);
  for (const metric of ['coins', 'mmr', 'levelIndex', 'xp']) {
    await page.locator('#chart-metric').selectOption(metric);
    await page.locator('#chart-hit').hover();
    await page.locator('#chart-tooltip:not([hidden])').waitFor();
  }
  await page.locator('[data-series="noIdle"]').click();
  assert.equal(await page.locator('#season-chart path[stroke-dasharray]').count(), 2);
  await page.locator('[data-series="noIdle"]').click();
  await page.locator('[data-view="showAbsences"]').uncheck();
  assert.equal(await page.locator('#season-chart path[stroke-dasharray]').count(), 0);
  await page.locator('[data-view="showAbsences"]').check();
  assert.equal(await page.locator('.period-group').count(), 4);
  assert.equal(await page.locator('.period-group tbody tr').count(), 12);
  assert.ok(await page.locator('.milestone-status.reached').count() > 0);
  assert.ok(await page.locator('.milestone-status.missed').count() > 0);
  await page.getByRole('button', { name: /Regras & economia/ }).click();
  assert.equal(await page.locator('details').count(), 14);
  for (const section of await page.locator('details').all()) {
    if (!await section.evaluate(node => node.open)) await section.locator('summary').click();
  }
  await page.locator('[data-path="actions.1.coins"]').fill('110');
  await waitSaved();
  await page.locator('[data-path="tickets.vipDiscount"]').fill('35');
  await waitSaved();
  assert.equal((await (await fetch(url + '/api/state')).json()).tickets.vipDiscount, .35);
  await page.getByRole('button', { name: 'Simulador', exact: true }).click();
  await page.locator('[data-section="tasks-result"] summary').click();
  await page.locator('[data-path="panel.autoTasks"]').selectOption('normal');
  await page.getByText('Pagar etapas automaticamente', { exact: true }).click();
  await waitSaved();
  for (const section of await page.locator('details').all()) {
    if (!await section.evaluate(node => node.open)) await section.locator('summary').click();
  }
  await page.locator('#diary-scenario').selectOption('withIdle');
  assert.equal(await page.locator('.full-diary tbody tr').count(), 120);
  await page.locator('#diary-filter').selectOption('absent');
  assert.equal(await page.locator('.full-diary tbody tr').count(), 12);
  await page.locator('#diary-filter').selectOption('all');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export-csv').click();
  assert.equal((await downloadPromise).suggestedFilename(), 'mos-diario-withIdle.csv');
  const badResponse = await fetch(url + '/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"version":1}' });
  assert.equal(badResponse.status, 400);
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const dimensions = await page.evaluate(() => ({ body: document.documentElement.scrollWidth, viewport: innerWidth }));
    assert.ok(dimensions.body <= dimensions.viewport, `Overflow at ${width}: ${JSON.stringify(dimensions)}`);
    await page.screenshot({ path: `test-results/panel-${width}.png`, fullPage: false });
  }
  await waitSaved();
  const deterministic = await (await fetch(url + '/api/state')).json();
  deterministic.liveDrops.chance = 1;
  deterministic.liveDrops.rarities.forEach(r => r.weight = r.id === 'common' ? 100 : 0);
  deterministic.liveDrops.items.forEach(item => item.weight = item.rarity !== 'common' || item.id === 'coffee' ? 1 : 0);
  for (const kind of ['common', 'premium']) deterministic.roulette[kind].forEach((row, i, rows) => row.weight = i === rows.length - 1 ? 1 : 0);
  deterministic.playground.commonSpinCost = 0; deterministic.playground.premiumSpinCost = 0;
  assert.equal((await fetch(url + '/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(deterministic) })).status, 200);
  await page.reload();
  await page.getByRole('button', { name: 'Perfil de teste', exact: true }).click();
  async function action(type, kind) {
    const selector = `[data-profile-action="${type}"]${kind ? `[data-kind="${kind}"]` : ''}`;
    await page.locator(selector).click();
    await page.locator('[data-profile-action="claim"]:not([disabled])').waitFor();
  }
  await action('reset');
  await action('claim');
  let persisted = JSON.parse(await readFile(resolve(dataDir, 'profile.json'), 'utf8'));
  assert.equal(persisted.liveClaims, 1); assert.equal(persisted.items.coffee, 1);
  await action('spin', 'common');
  await action('spin', 'premium');
  persisted = await (await fetch(url + '/api/profile')).json();
  assert.equal(persisted.chests.normal, deterministic.playground.startingNormalChests + 1);
  assert.equal(persisted.chests.rare, deterministic.playground.startingRareChests + 1);
  for (const kind of ['normal', 'rare', 'epic']) await action('open', kind);
  await action('combine', 'normal'); await action('combine', 'rare');
  persisted = JSON.parse(await readFile(resolve(dataDir, 'profile.json'), 'utf8'));
  assert.equal(Object.values(persisted.materials).reduce((sum, n) => sum + n, 0), 3);
  assert.equal(persisted.history.length, 8);
  assert.ok(await page.locator('.toast').count() > 0);
  await page.reload(); await page.getByRole('button', { name: 'Perfil de teste', exact: true }).click();
  assert.equal(await page.locator('[data-item-id="coffee"]').textContent(), '×1');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: `test-results/profile-${width}.png`, fullPage: false });
  }
  assert.deepEqual(errors, []);
  console.log('Interface validada: rotina/faltas, calculadora, guias de nível, 4 grupos, diário de 120 dias, regras, inventário, resgates, duas roletas, três baús, combinações, toasts, persistência e layouts 1440/768/390.');
} finally {
  const response = await fetch(url + '/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(original) });
  assert.equal(response.status, 200, 'Restaurar dados originais após o teste');
  await browser.close();
  await writeFile(resolve(dataDir, 'profile.json'), JSON.stringify(originalProfile, null, 2) + '\n');
}
