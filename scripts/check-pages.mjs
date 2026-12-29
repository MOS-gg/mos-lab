import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Servidor somente de arquivos: simula Pages em /mos-lab/, sem montar a API.
const root = fileURLToPath(new URL('../dist-pages/', import.meta.url));
const defaults = JSON.parse(await readFile(new URL('../data/defaults.json', import.meta.url), 'utf8'));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (!path.startsWith('/mos-lab/')) { res.writeHead(404).end(); return; }
  const relative = decodeURIComponent(path.slice('/mos-lab/'.length)) || 'index.html';
  const file = resolve(root, relative);
  if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) { res.writeHead(403).end(); return; }
  try { res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream'); res.end(await readFile(file)); }
  catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/mos-lab/`;
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const first = await browser.newContext({ viewport: { width: 1440, height: 1050 } });
  const page = await first.newPage();
  const errors = [], apiRequests = [];
  const observe = page => {
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (new URL(request.url()).pathname.includes('/api/')) apiRequests.push(request.url()); });
  };
  observe(page);
  await page.goto(url);
  await page.getByRole('heading', { name: 'Temporada em perspectiva.' }).waitFor();
  assert.ok((await page.locator('.storage-banner').textContent()).includes('Modo estático'));
  assert.equal(await page.locator('.large-chart').evaluate(node => node.nextElementSibling.dataset.section), 'milestones');
  assert.equal(await page.locator('[data-section="milestones"]').evaluate(node => node.nextElementSibling.classList.contains('periods-panel')), true);
  assert.equal(await page.locator('.periods-panel').evaluate(node => node.nextElementSibling.dataset.section), 'absences');
  await page.locator('[data-path="panel.counts.watch"]').fill('25');
  await page.waitForFunction(() => document.querySelector('#save-status').textContent.includes('Salvo no navegador'));
  await page.getByRole('button', { name: 'Perfil de teste', exact: true }).click();
  async function action(type, kind) {
    await page.locator(`[data-profile-action="${type}"]${kind ? `[data-kind="${kind}"]` : ''}`).click();
    await page.locator('[data-profile-action="claim"]:not([disabled])').waitFor();
  }
  await action('claim');
  await action('spin', 'common');
  await action('spin', 'premium');
  await action('open', 'normal'); await action('open', 'rare'); await action('open', 'epic');
  await action('combine', 'normal'); await action('combine', 'rare');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('mos-lab:/mos-lab/:v1')));
  assert.equal(stored.state.panel.counts.watch, 25);
  assert.equal(stored.profile.liveClaims, 1);
  assert.equal(stored.profile.history.length, 8);
  assert.equal(Object.values(stored.profile.materials).reduce((sum, n) => sum + n, 0), 3);
  await page.locator('#profile-level').selectOption('Ouro');
  await page.locator('[data-profile-action="claim"]:not([disabled])').waitFor();
  await page.locator('#profile-time-hours').fill('10'); await action('set-time');
  await page.locator('#profile-idle-hours').fill('4'); await action('idle');
  assert.equal(await page.locator('[data-time-remaining]').getAttribute('data-time-remaining'), '360');
  const beforeFollow = await page.evaluate(() => JSON.parse(localStorage.getItem('mos-lab:/mos-lab/:v1')).profile.generated.coins);
  await action('follow');
  const afterFollow = await page.evaluate(() => JSON.parse(localStorage.getItem('mos-lab:/mos-lab/:v1')).profile.generated.coins);
  assert.ok(Math.abs(afterFollow-beforeFollow-25.2)<.00001);
  await action('daily');
  await page.locator('#profile-drop-day').selectOption('7'); await action('drop');
  assert.ok((await page.locator('[data-counter="drop"]').textContent()).includes('1'));
  assert.equal(await page.locator('[data-time-remaining]').getAttribute('data-time-remaining'), '360');
  assert.equal(await page.locator('[data-profile-action="daily"]').isDisabled(), true);
  for (let i = 1; i < 10; i++) await action('follow');
  assert.equal(await page.locator('[data-profile-action="follow"]').isDisabled(), true);
  await action('reset-actions');
  assert.equal(await page.locator('[data-profile-action="follow"]').isEnabled(), true);
  assert.equal(await page.locator('[data-profile-action="daily"]').isEnabled(), true);
  assert.ok((await page.locator('[data-generated="mmr"]').textContent()).includes('+0'));
  await action('reset-inventory');
  assert.equal(await page.locator('.compact-inventory .inventory-item').count(),25);
  assert.ok((await page.locator('.compact-inventory').first().textContent()).includes('250 moedas'));
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:1050});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:`test-results/profile-update-${width}.png`,fullPage:true});
  }
  await page.setViewportSize({width:1440,height:1050});
  await page.reload();
  await page.locator('[data-path="panel.counts.watch"]').waitFor();
  assert.equal(await page.locator('[data-path="panel.counts.watch"]').inputValue(), '25');
  await page.locator('[data-tab="rules"]').click();
  await page.locator('[data-section="rule-roulette"] > summary').click();
  const rouletteRules=page.locator('[data-section="rule-roulette"]');
  assert.equal(await rouletteRules.locator('[data-path="playground.commonSpinCost"]').inputValue(),'0');
  assert.equal(await rouletteRules.locator('[data-path="playground.premiumSpinCost"]').inputValue(),'2000');
  await rouletteRules.locator('[data-path="playground.premiumSpinCost"]').fill('2500');
  await rouletteRules.locator('[data-add-roulette="premium"]').click();
  const newIndex=defaults.roulette.premium.length;
  await rouletteRules.locator(`[data-path="roulette.premium.${newIndex}.label"]`).fill('Prêmio novo');
  await rouletteRules.locator(`[data-path="roulette.premium.${newIndex}.coins"]`).fill('123');
  assert.equal(await rouletteRules.locator(`[data-remove-roulette="common"][data-index="${defaults.roulette.common.length-1}"]`).isDisabled(),true);
  await rouletteRules.locator('[data-remove-roulette="common"][data-index="0"]').click();
  await page.waitForFunction(() => document.querySelector('#save-status').textContent.includes('Salvo no navegador'));
  const edited = await page.evaluate(() => JSON.parse(localStorage.getItem('mos-lab:/mos-lab/:v1')).state);
  assert.equal(edited.roulette.premium.length,newIndex+1);
  assert.equal(edited.roulette.common.length,defaults.roulette.common.length-1);
  assert.equal(edited.roulette.premium.at(-1).label,'Prêmio novo');
  assert.equal(edited.roulette.premium.at(-1).coins,123);
  await page.locator('[data-tab="panel"]').click();
  assert.ok((await page.locator('main').textContent()).includes('Prêmio novo · 123 moedas'), (await page.locator('main').textContent()).slice(-9000));
  await page.reload();
  await page.locator('[data-path="panel.counts.watch"]').waitFor();
  const downloadEvent = page.waitForEvent('download');
  await page.locator('#export').click();
  const download = await downloadEvent;
  assert.equal(download.suggestedFilename(), 'mos-lab-backup.json');
  const chunks = []; for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const backupBuffer = Buffer.concat(chunks), backup = JSON.parse(backupBuffer.toString('utf8'));
  assert.equal(backup.profile.liveClaims, 1);

  // Outro contexto começa sem dados: a importação leva o teste a outro navegador.
  const second = await browser.newContext(); const other = await second.newPage(); observe(other);
  await other.goto(url);
  assert.equal(await other.locator('[data-path="panel.counts.watch"]').inputValue(), String(defaults.panel.counts.watch));
  await other.locator('#import-file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backupBuffer });
  await other.locator('.notice').waitFor();
  assert.ok((await other.locator('.notice').textContent()).includes('Regras e inventário importados e salvos.'));
  assert.equal(await other.locator('[data-path="panel.counts.watch"]').inputValue(), '25');
  const transferred = await other.evaluate(() => JSON.parse(localStorage.getItem('mos-lab:/mos-lab/:v1')));
  assert.deepEqual(transferred.profile, backup.profile);
  await other.locator('#import-file').setInputFiles({ name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(defaults)) });
  await other.waitForFunction(() => document.querySelector('.notice')?.textContent.includes('Configuração importada e salva. Inventário atual preservado.'));
  assert.equal((await other.evaluate(() => JSON.parse(localStorage.getItem('mos-lab:/mos-lab/:v1')))).profile.liveClaims, 1);
  await other.locator('#import-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"version":1}') });
  await other.locator('.notice.error').waitFor();
  assert.equal((await other.evaluate(() => JSON.parse(localStorage.getItem('mos-lab:/mos-lab/:v1')))).profile.liveClaims, 1);

  // Recuperação explícita sem apagar um armazenamento corrompido silenciosamente.
  await other.evaluate(() => localStorage.setItem('mos-lab:/mos-lab/:v1', '{broken'));
  await other.reload();
  await other.locator('#recover-backup').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backupBuffer });
  await other.getByRole('heading', { name: 'Temporada em perspectiva.' }).waitFor();
  assert.equal(await other.locator('[data-path="panel.counts.watch"]').inputValue(), '25');
  for (const width of [1440, 390]) {
    await other.setViewportSize({ width, height: 1050 });
    assert.ok(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await other.screenshot({ path: `test-results/pages-${width}.png`, fullPage: false });
  }
  assert.deepEqual(apiRequests, [], 'A versão estática não pode chamar a API local.');
  assert.deepEqual(errors, []);
  console.log('GitHub Pages validado sem API: subpasta /mos-lab/, edição, reload, inventário, roletas, baús, combinações, backup entre navegadores, JSON antigo, recuperação e mobile.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
