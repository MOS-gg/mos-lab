import { newProfile, applyProfileAction } from './profile-engine.js';
import { parseBackup, createBackup } from './backup.js';

export function createBrowserStore({ defaults, storage, key, locks }) {
  let queue = Promise.resolve();
  const exclusive = work => {
    const operation = queue.then(() => locks ? locks.request(key, work) : work());
    queue = operation.catch(() => {});
    return operation;
  };
  const read = () => {
    let raw;
    try { raw = storage.getItem(key); } catch { throw new Error('O navegador bloqueou o armazenamento. Permita os dados deste site para salvar os testes.'); }
    if (!raw) return { state: structuredClone(defaults), profile: newProfile(defaults) };
    try { const parsed = parseBackup(JSON.parse(raw), defaults); if (!parsed.profile) throw new Error(); return parsed; }
    catch { throw new Error('Os dados salvos neste navegador estão inválidos. Importe um backup JSON para recuperar seus testes.'); }
  };
  const write = snapshot => {
    try { storage.setItem(key, JSON.stringify(createBackup(snapshot.state, snapshot.profile))); }
    catch { throw new Error('Não foi possível salvar no navegador. Confira o espaço disponível e a permissão de armazenamento.'); }
  };
  return {
    load: () => exclusive(() => { const snapshot = read(); write(snapshot); return { ...snapshot, defaults: structuredClone(defaults) }; }),
    saveState: state => exclusive(() => {
      const parsed = parseBackup(state, defaults), current = read();
      write({ state: parsed.state, profile: current.profile });
    }),
    action: action => exclusive(() => {
      const current = read();
      const result = applyProfileAction(current.profile, current.state, action);
      write({ state: current.state, profile: result.profile });
      return result;
    }),
    restore: input => exclusive(() => {
      const parsed = parseBackup(input, defaults);
      // Um backup completo também recupera um armazenamento anterior corrompido.
      const profile = parsed.profile || read().profile;
      write({ state: parsed.state, profile });
      return { state: parsed.state, profile };
    }),
  };
}
