import { migrateState, sameShape } from './schema.js';
import { validateState } from './engine.js';
import { migrateProfile } from './profile-engine.js';

export function validateProfile(profile) {
  const number = n => Number.isFinite(n) && n >= 0 && n <= 1e12;
  const counts = object => object && !Array.isArray(object) && typeof object === 'object' && Object.values(object).every(n => number(n) && Number.isInteger(n));
  if (!profile || profile.version !== 1 || typeof profile.name !== 'string' || profile.name.length > 100 ||
      !['xp', 'coins', 'mmr'].every(key => number(profile[key])) || !Number.isInteger(profile.liveClaims) || !number(profile.liveClaims) ||
      !counts(profile.chests) || !['normal', 'rare', 'epic'].every(key => Object.hasOwn(profile.chests, key)) ||
      !counts(profile.items) || !counts(profile.materials) || !Array.isArray(profile.history) || profile.history.length > 80 ||
      !Number.isInteger(profile.nextEventId) || profile.nextEventId < 1) return false;
  if (profile.selectedLevel !== undefined && profile.selectedLevel !== null && typeof profile.selectedLevel !== 'string') return false;
  if (profile.actions && (!counts(profile.actions) || !['follow', 'watch', 'daily', 'drop'].every(key => Object.hasOwn(profile.actions, key)))) return false;
  if (profile.generated && !['xp', 'coins', 'mmr'].every(key => number(profile.generated[key]))) return false;
  if (profile.lastReward && (!['follow', 'watch', 'daily', 'drop', 'idle'].includes(profile.lastReward.type) || !['xp', 'coins', 'mmr'].every(key => number(profile.lastReward[key])))) return false;
  if (profile.time && (!['budgetMinutes', 'remainingMinutes', 'spentMinutes', 'idleMinutes'].every(key => number(profile.time[key])) || profile.time.budgetMinutes > 1440 || profile.time.remainingMinutes > profile.time.budgetMinutes || Math.abs(profile.time.remainingMinutes + profile.time.spentMinutes - profile.time.budgetMinutes) > .00001 || profile.time.idleMinutes > profile.time.spentMinutes + .00001)) return false;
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
  return { state, profile: full ? migrateProfile(input.profile) : null };
}
export function createBackup(state, profile) {
  return { format: 'mos-lab-backup', version: 1, exportedAt: new Date().toISOString(), state: structuredClone(state), profile: structuredClone(profile) };
}
