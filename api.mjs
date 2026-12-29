import { readFile, writeFile, rename, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { validateState } from './src/engine.js';
import { migrateState, sameShape } from './src/schema.js';
import { newProfile, applyProfileAction, migrateProfile } from './src/profile-engine.js';
import { parseBackup } from './src/backup.js';

const dataDirectory = process.env.MOS_DATA_DIR || fileURLToPath(new URL('./data/', import.meta.url));
export const DATA_PATH = resolve(dataDirectory, 'state.json');
const defaults = migrateState(JSON.parse(await readFile(new URL('./data/defaults.json', import.meta.url), 'utf8')));
export const PROFILE_PATH = resolve(dataDirectory, 'profile.json');
let writeQueue = Promise.resolve();
let profileQueue = Promise.resolve();

// Impede JSONs malformados de substituir o arquivo que já funciona.
export function validateShape(value, template = defaults, path = 'config') {
  return sameShape(value, template, path);
}
async function atomicWrite(path, value) {
  try { await copyFile(path, path.replace('.json', '.backup.json')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await writeFile(path + '.tmp', JSON.stringify(value, null, 2) + '\n', 'utf8');
  await rename(path + '.tmp', path);
}
async function readProfile(state) {
  try { return migrateProfile(JSON.parse(await readFile(PROFILE_PATH, 'utf8'))); }
  catch (error) { if (error.code !== 'ENOENT') throw error; const profile = newProfile(state); await atomicWrite(PROFILE_PATH, profile); return profile; }
}

export async function handleApi(req, res, next) {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (!['/api/state', '/api/defaults', '/api/profile', '/api/profile/actions', '/api/backup'].includes(pathname)) return next();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const respond = (status, value) => { res.statusCode = status; res.end(JSON.stringify(value)); };
  try {
    if (req.method === 'GET' && ['/api/state', '/api/defaults', '/api/profile'].includes(pathname)) {
      await writeQueue;
      if (pathname === '/api/profile') {
        const operation = profileQueue.then(async () => readProfile(migrateState(JSON.parse(await readFile(DATA_PATH, 'utf8')))));
        profileQueue = operation.catch(() => {});
        return respond(200, await operation);
      }
      return respond(200, pathname === '/api/defaults' ? defaults : migrateState(JSON.parse(await readFile(DATA_PATH, 'utf8'))));
    }
    if (!(req.method === 'PUT' && ['/api/state', '/api/backup'].includes(pathname)) && !(req.method === 'POST' && pathname === '/api/profile/actions')) return respond(405, { error: 'Método não permitido.' });
    if (!req.headers['content-type']?.includes('application/json')) return respond(415, { error: 'Envie application/json.' });
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return respond(403, { error: 'Origem não permitida.' });
    const chunks = []; let size = 0;
    for await (const chunk of req) {
      size += chunk.length; chunks.push(chunk);
      if (size > 512_000) return respond(413, { error: 'Arquivo excede 512 KB.' });
    }
    let state;
    try { state = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return respond(400, { error: 'JSON inválido.' }); }
    if (pathname === '/api/backup') {
      let parsed;
      try { parsed = parseBackup(state, defaults); } catch (error) { return respond(400, { error: error.message }); }
      const previous = Promise.all([writeQueue, profileQueue]);
      const operation = previous.then(async () => {
        const beforeState = migrateState(JSON.parse(await readFile(DATA_PATH, 'utf8')));
        const beforeProfile = await readProfile(beforeState);
        const restored = { state: parsed.state, profile: parsed.profile || beforeProfile };
        try {
          await atomicWrite(DATA_PATH, restored.state);
          await atomicWrite(PROFILE_PATH, restored.profile);
        } catch (error) {
          await atomicWrite(DATA_PATH, beforeState);
          await atomicWrite(PROFILE_PATH, beforeProfile);
          throw error;
        }
        return restored;
      });
      writeQueue = profileQueue = operation.catch(() => {});
      return respond(200, await operation);
    }
    if (pathname === '/api/profile/actions') {
      const action = state;
      const pendingWrites = writeQueue;
      const operation = profileQueue.then(async () => {
        await pendingWrites;
        const rules = migrateState(JSON.parse(await readFile(DATA_PATH, 'utf8')));
        const current = await readProfile(rules);
        let result;
        try { result = applyProfileAction(current, rules, action); }
        catch (error) { return { error: error.message }; }
        await atomicWrite(PROFILE_PATH, result.profile);
        return result;
      });
      profileQueue = operation.catch(() => {});
      const result = await operation;
      return respond(result.error ? 400 : 200, result);
    }
    try { state = migrateState(state); } catch { return respond(400, { error: 'Estrutura JSON incompleta.' }); }
    if (!validateShape(state)) return respond(400, { error: 'Estrutura JSON incompatível. Exporte um arquivo da aplicação para usar como modelo.' });
    const errors = validateState(state);
    if (errors.length) return respond(400, { error: errors.join(' ') });
    const operation = writeQueue.then(() => atomicWrite(DATA_PATH, state));
    writeQueue = operation.catch(() => {});
    await operation;
    return respond(200, { saved: true, savedAt: new Date().toISOString() });
  } catch (error) {
    console.error('Erro na persistência:', error.message);
    return respond(500, { error: 'Não foi possível ler ou gravar o JSON. Confira o terminal e as permissões da pasta data.' });
  }
}
