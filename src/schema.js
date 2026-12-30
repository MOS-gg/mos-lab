// Adições compatíveis com os JSONs já criados na primeira versão.
export function migrateState(input) {
  const state = structuredClone(input);
  if (!Object.hasOwn(state.panel, 'absenceDays')) {
    const old = state.absence.perMonth;
    state.panel.absenceDays = old.every(n => n === old[0]) ? old[0] : 0;
    if (old.every(n => n === old[0])) state.absence.perMonth = [null, null, null, null];
  }
  state.panel.coinTestBase ??= 1000;
  state.tickets.followMinutes ??= 1;
  const ordinaryChest = state.roulette.common.find(row => row.name === 'Baú raro');
  if (ordinaryChest) ordinaryChest.name = 'Baú normal';
  state.roulette.common.forEach(row => { row.chest ??= row.name === 'Baú normal' ? 'normal' : 'none'; });
  state.roulette.premium.forEach(row => { row.chest ??= row.name === 'Baú raro' ? 'rare' : 'none'; });
  if (state.chests.rarities[2].name === 'Lendário') state.chests.rarities[2].name = 'Épico';
  state.liveDrops ??= {
    chance: .2,
    rarities: [
      { id: 'common', name: 'Comum', weight: 70 },
      { id: 'rare', name: 'Raro', weight: 22 },
      { id: 'epic', name: 'Épico', weight: 7 },
      { id: 'legendary', name: 'Lendário', weight: 1 },
    ],
    items: [
      { id: 'coffee', name: 'Café', rarity: 'common', kind: 'emoji', symbol: '☕', weight: 1 },
      { id: 'burger', name: 'Hambúrguer', rarity: 'common', kind: 'emoji', symbol: '🍔', weight: 1 },
      { id: 'red-heart', name: 'Coração vermelho3', rarity: 'common', kind: 'emoji', symbol: '❤️', weight: 1 },
      { id: 'green-heart', name: 'Coração verde', rarity: 'rare', kind: 'emoji', symbol: '💚', weight: 1 },
      { id: 'purple-heart', name: 'Coração roxo', rarity: 'rare', kind: 'emoji', symbol: '💜', weight: 1 },
      { id: 'medkit', name: 'Medkit', rarity: 'rare', kind: 'emoji', symbol: '🩹', weight: 1 },
      { id: 'energy', name: 'Energia', rarity: 'epic', kind: 'emoji', symbol: '⚡', weight: 1 },
      { id: 'water', name: 'Água', rarity: 'epic', kind: 'emoji', symbol: '💧', weight: 1 },
      { id: 'diadora-white', name: 'Hi-Playmaker Diadora White', rarity: 'legendary', kind: 'item', symbol: '👟', weight: 1 },
      { id: 'diadora-mos', name: 'Hi-Playmaker feat. MOS', rarity: 'legendary', kind: 'item', symbol: '👟', weight: 1 },
      { id: 'diadora-common', name: 'Hi-Playmaker Comum', rarity: 'legendary', kind: 'item', symbol: '👟', weight: 1 },
      { id: 'diadora-black', name: 'Hi-Playmaker Black', rarity: 'legendary', kind: 'item', symbol: '👟', weight: 1 },
      { id: 'granblue', name: 'Granblue Fantasy Versus: Rising', rarity: 'legendary', kind: 'item', symbol: '🎮', weight: 1 },
    ],
  };
  const legacyRoulette = [...state.roulette.common, ...state.roulette.premium].every(row => !Object.hasOwn(row, 'label'));
  state.playground ??= { startingCoins: 50000, startingNormalChests: 4, startingRareChests: 2, startingEpicChests: 1, commonSpinCost: 0, premiumSpinCost: 2000 };
  if (legacyRoulette) { state.playground.commonSpinCost = 0; state.playground.premiumSpinCost = 2000; }
  for (const kind of ['common', 'premium']) state.roulette[kind].forEach(row => { row.label ??= ''; });
  const catalogue = {
    coffee: ['Café', 250], burger: ['Hambúrguer', 250], 'red-heart': ['Coração Vermelho', 250],
    'green-heart': ['Coração Verde', 500], 'purple-heart': ['Coração Roxo', 500], medkit: ['Cura', 500],
    energy: ['Energia', 1000], water: ['Água', 1000],
    'diadora-white': ['Hi-Playmaker Diadora white', 2500], 'diadora-mos': ['Hi-Playmaker Diadora feat. MOS', 2500],
    'diadora-common': ['Hi-Playmaker Diadora', 2500], 'diadora-black': ['Hi-Playmaker Diadora black&white', 2500],
    granblue: ['Granblue Fantasy Versus: Rising', 2500],
  };
  for (const item of state.liveDrops.items) {
    const entry = catalogue[item.id];
    if (!Object.hasOwn(item, 'price')) {
      item.price = entry?.[1] ?? 250;
      if (entry) item.name = entry[0];
    }
    item.stock ??= 999;
    delete item.seller;
  }
  const materialPrices = [100, 150, 200, 250, 600, 750, 900, 1000, 2000, 3000, 3500, 4000];
  state.craft.forEach((item, index) => { item.price ??= materialPrices[index] ?? 500; });
  return state;
}

export function sameShape(value, template, path = '') {
  if (template === null) return value === null || typeof value === 'number' && Number.isFinite(value);
  if (typeof template !== 'object') return typeof value === typeof template;
  if (!value || typeof value !== 'object' || Array.isArray(value) !== Array.isArray(template)) return false;
  if (Array.isArray(template)) {
    if (/\.roulette\.(common|premium)$/.test(path)) return value.length >= 1 && value.length <= 100 && value.every((row, i) => sameShape(row, template[0], `${path}.${i}`));
    if (path.endsWith('manualDays')) return value.every(n => typeof n === 'number');
    return value.length === template.length && template.every((item, i) => sameShape(value[i], item, `${path}.${i}`));
  }
  return Object.keys(template).every(key => Object.hasOwn(value, key) && sameShape(value[key], template[key], `${path}.${key}`)) && Object.keys(value).every(key => Object.hasOwn(template, key));
}
