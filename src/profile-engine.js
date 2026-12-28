import { levelAt } from './engine.js';

export const CHEST_TYPES = [
  { id: 'normal', name: 'Normal', rarity: 'common' },
  { id: 'rare', name: 'Raro', rarity: 'rare' },
  { id: 'epic', name: 'Épico', rarity: 'epic' },
];
export function newProfile(state) {
  return {
    version: 1, name: 'MOS Tester', xp: 0, coins: state.playground.startingCoins, mmr: 0, liveClaims: 0,
    chests: { normal: state.playground.startingNormalChests, rare: state.playground.startingRareChests, epic: state.playground.startingEpicChests },
    items: Object.fromEntries(state.liveDrops.items.map(item => [item.id, 0])),
    materials: Object.fromEntries(state.craft.map(item => [item.name, 0])),
    history: [], nextEventId: 1,
  };
}
export function weightedPick(rows, random = Math.random) {
  const total = rows.reduce((sum, row) => sum + row.weight, 0);
  if (!Number.isFinite(total) || total <= 0) throw new Error('Nenhum resultado com peso positivo está disponível.');
  let value = random() * total;
  for (const row of rows) { value -= row.weight; if (value < 0) return row; }
  return rows.filter(row => row.weight > 0).at(-1);
}
export function applyProfileAction(input, state, action, random = Math.random) {
  if (!action || !['claim', 'spin', 'open', 'combine', 'reset'].includes(action.type)) throw new Error('Ação de inventário inválida.');
  if (action.type === 'reset') return { profile: newProfile(state), event: { title: 'Perfil de teste resetado', message: 'Saldos, itens, materiais e baús voltaram à configuração inicial.', rarity: 'common' } };
  const profile = structuredClone(input);
  // Suporta catálogos atualizados sem perder o estoque existente.
  state.liveDrops.items.forEach(item => profile.items[item.id] ??= 0);
  state.craft.forEach(item => profile.materials[item.name] ??= 0);
  let event;
  if (action.type === 'claim') {
    const level = levelAt(state, profile.xp), watch = state.actions.find(item => item.id === 'watch');
    const xp = watch.xp * level.xpMultiplier, coins = watch.coins * level.coinMultiplier, mmr = watch.mmr;
    profile.xp += xp; profile.coins += coins; profile.mmr += mmr; profile.liveClaims++;
    const drops = [];
    let rarity = 'common';
    if (profile.liveClaims % state.chests.claimsPerAttempt === 0 && random() < state.chests.chance) { profile.chests.normal++; drops.push('1 baú normal'); }
    if (random() < state.liveDrops.chance) {
      const selectedRarity = weightedPick(state.liveDrops.rarities, random);
      const item = weightedPick(state.liveDrops.items.filter(item => item.rarity === selectedRarity.id), random);
      profile.items[item.id]++; drops.push(item.name); rarity = item.rarity;
    }
    event = { title: 'Live resgatada', message: `+${display(xp)} XP · +${display(coins)} moedas · +${display(mmr)} MMR${drops.length ? ' · ' + drops.join(' + ') : ' · Sem drop extra neste resgate'}`, rarity, xp, coins, mmr, drops };
  }
  if (action.type === 'spin') {
    if (!['common', 'premium'].includes(action.kind)) throw new Error('Roleta inválida.');
    const cost = state.playground[action.kind === 'common' ? 'commonSpinCost' : 'premiumSpinCost'];
    if (profile.coins < cost) throw new Error('Moedas insuficientes para girar essa roleta.');
    const outcome = weightedPick(state.roulette[action.kind], random);
    profile.coins = profile.coins - cost + outcome.coins;
    if (outcome.chest !== 'none') profile.chests[outcome.chest]++;
    event = { title: `Roleta ${action.kind === 'common' ? 'normal' : 'premium'}`, message: `${outcome.name} · −${display(cost)} moedas do giro${outcome.coins ? ` · +${display(outcome.coins)} moedas` : ''}${outcome.chest !== 'none' ? ' · Baú adicionado ao inventário' : ''}`, rarity: outcome.chest === 'rare' ? 'rare' : outcome.chest === 'epic' ? 'epic' : 'common', outcome: outcome.name, chest: outcome.chest, cost, coins: outcome.coins };
  }
  if (action.type === 'open') {
    const chestIndex = CHEST_TYPES.findIndex(chest => chest.id === action.kind);
    if (chestIndex < 0) throw new Error('Baú inválido.');
    if (profile.chests[action.kind] < 1) throw new Error('Você não tem esse baú no inventário.');
    const rates = state.chests.rarities[chestIndex];
    if (Math.abs(rates.common + rates.rare + rates.legendary - 1) > .00001) throw new Error('Ajuste as chances do baú em Regras: as raridades precisam somar 100%.');
    const rarity = weightedPick([{ name: 'Comum', weight: rates.common }, { name: 'Raro', weight: rates.rare }, { name: 'Lendário', weight: rates.legendary }], random);
    const material = weightedPick(state.craft.filter(item => item.rarity === rarity.name).map(item => ({ ...item, weight: 1 })), random);
    profile.chests[action.kind]--; profile.materials[material.name]++;
    event = { title: `Baú ${CHEST_TYPES[chestIndex].name.toLowerCase()} aberto`, message: `+1 ${material.name} · material ${rarity.name.toLowerCase()}`, rarity: { Comum: 'common', Raro: 'rare', Lendário: 'legendary' }[rarity.name], material: material.name };
  }
  if (action.type === 'combine') {
    if (!['normal', 'rare'].includes(action.kind)) throw new Error('O baú épico já é o maior disponível.');
    const needed = action.kind === 'normal' ? state.chests.normalToRare : state.chests.rareToLegendary;
    const target = action.kind === 'normal' ? 'rare' : 'epic';
    if (profile.chests[action.kind] < needed) throw new Error(`São necessários ${needed} baús para combinar.`);
    profile.chests[action.kind] -= needed; profile.chests[target]++;
    event = { title: 'Baús combinados', message: `${needed} baús ${action.kind === 'normal' ? 'normais' : 'raros'} consumidos · +1 baú ${target === 'rare' ? 'raro' : 'épico'}`, rarity: target };
  }
  event = { ...event, id: profile.nextEventId++, at: new Date().toISOString() };
  profile.history.unshift(event); profile.history = profile.history.slice(0, 80);
  return { profile, event };
}
function display(value) { return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value); }
