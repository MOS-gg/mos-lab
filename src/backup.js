import { migrateState, sameShape } from './schema.js';
import { validateState } from './engine.js';

export function validateProfile(profile) {
  const number = n => Number.isFinite(n) && n >= 0 && n <= 1e12;
  const counts = object => object && !Array.isArray(object) && typeof object === 'object' && Object.values(object).every(n => number(n) && Number.isInteger(n));
  if (!profile || profile.version !== 1 || typeof profile.name !== 'string' || profile.name.length > 100 ||
      !['xp', 'coins', 'mmr'].every(key => number(profile[key])) || !Number.isInteger(profile.liveClaims) || !number(profile.liveClaims) ||
      !counts(profile.chests) || !['normal', 'rare', 'epic'].every(key => Object.hasOwn(profile.chests, key)) ||
      !counts(profile.items) || !counts(profile.materials) || !Array.isArray(profile.history) || profile.history.length > 80 ||
      !Number.isInteger(profile.nextEventId) || profile.nextEventId < 1) return false;
  return profile.history.every(event => event && Number.isInteger(event.id) && event.id > 0 && event.id < profile.nextEventId &&
    typeof event.title === 'string' && typeof event.message === 'string' && Number.isFinite(Date.parse(event.at)) &&
    ['common', 'rare', 'epic', 'legendary'].includes(event.rarity));
}
export function parseBackup(input, defaults) {
  const full = input?.format === 'mos-lab-backup';
  if (full && input.version !== 1) throw new Error('Versão de backup incompatível.');
  let state;
  try { state = migrateState(full ? input.state : input); } catch { throw new Error('JSON incompleto ou incompatível.'); }
  if (!sameShape(state, defaults)) throw new Error('Estrutura incompatível. Use um JSON exportado pela aplicação.');
  const errors = validateState(state);
  if (errors.length) throw new Error(errors[0]);
  if (full && !validateProfile(input.profile)) throw new Error('O inventário do backup está inválido.');
  return { state, profile: full ? structuredClone(input.profile) : null };
}
export function createBackup(state, profile) {
  return { format: 'mos-lab-backup', version: 1, exportedAt: new Date().toISOString(), state: structuredClone(state), profile: structuredClone(profile) };
}
