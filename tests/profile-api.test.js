import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, sep, basename } from 'node:path';

test('API persiste ações simultâneas em fila, rejeita ações inválidas e mantém backups', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mos-profile-api-'));
  const state = JSON.parse(await readFile(new URL('../data/defaults.json', import.meta.url), 'utf8'));
  state.liveDrops.chance = 1;
  state.liveDrops.rarities.forEach(r => r.weight = r.id === 'common' ? 1 : 0);
  state.liveDrops.items.forEach(item => item.weight = item.rarity !== 'common' || item.id === 'coffee' ? 1 : 0);
  state.chests.chance = 1;
  await writeFile(join(directory, 'state.json'), JSON.stringify(state));
  process.env.MOS_DATA_DIR = directory;
  const { handleApi } = await import('../api.mjs');
  const server = createServer((req, res) => handleApi(req, res, () => res.writeHead(404).end()));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const action = body => fetch(base + '/api/profile/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const original = await (await fetch(base + '/api/profile')).json();
    const responses = await Promise.all(Array.from({ length: 8 }, () => action({ type: 'claim' })));
    assert.ok(responses.every(response => response.status === 200));
    const current = await (await fetch(base + '/api/profile')).json();
    assert.equal(current.liveClaims, 8);
    assert.equal(current.items.coffee, 8);
    assert.equal(current.xp, 160);
    assert.equal(current.coins, original.coins + 800);
    assert.equal(current.chests.normal, original.chests.normal + 2);
    assert.equal(new Set(current.history.map(event => event.id)).size, 8);
    const disk = JSON.parse(await readFile(join(directory, 'profile.json'), 'utf8'));
    assert.deepEqual(disk, current);
    const backup = JSON.parse(await readFile(join(directory, 'profile.backup.json'), 'utf8'));
    assert.equal(backup.liveClaims, 7);
    assert.equal((await action({ type: 'open', kind: 'unknown' })).status, 400);
    assert.deepEqual(await (await fetch(base + '/api/profile')).json(), current);
    const badConfig = await fetch(base + '/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"version":1}' });
    assert.equal(badConfig.status, 400);
    assert.equal((await (await action({ type: 'reset' })).json()).profile.liveClaims, 0);
    const exportedBackup = { format: 'mos-lab-backup', version: 1, state, profile: structuredClone(current) };
    const restored = await fetch(base + '/api/backup', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(exportedBackup) });
    assert.equal(restored.status, 200);
    assert.equal((await (await fetch(base + '/api/profile')).json()).liveClaims, 8);
    exportedBackup.profile.coins = -1;
    assert.equal((await fetch(base + '/api/backup', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(exportedBackup) })).status, 400);
    assert.equal((await (await fetch(base + '/api/profile')).json()).liveClaims, 8);
    exportedBackup.profile.coins = current.coins;
    // Restore e resgates podem chegar juntos sem criar dependência circular na fila.
    const batch = await Promise.all([
      fetch(base + '/api/profile/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"type":"claim"}', signal: AbortSignal.timeout(3000) }),
      fetch(base + '/api/backup', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(exportedBackup), signal: AbortSignal.timeout(3000) }),
    ]);
    assert.ok(batch.every(response => response.status === 200));
  } finally {
    await new Promise(resolve => server.close(resolve));
    // Limpeza restrita ao diretório temporário criado por este teste.
    const target = resolve(directory), parent = resolve(tmpdir()) + sep;
    assert.ok(target.startsWith(parent) && basename(target).startsWith('mos-profile-api-'));
    await rm(target, { recursive: true, force: true });
  }
});
