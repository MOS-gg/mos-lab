import { levelAt, levelReward, equivalentHours } from './engine.js';

export const CHEST_TYPES = [
  { id: 'normal', name: 'Normal', rarity: 'common' },
  { id: 'rare', name: 'Raro', rarity: 'rare' },
  { id: 'epic', name: 'Épico', rarity: 'epic' },
];
export function rouletteLabel(row) {
  const prizes = [];
  if (row.coins) prizes.push(`${display(row.coins)} moedas`);
  if (row.chest !== 'none') prizes.push(`Baú ${CHEST_TYPES.find(chest => chest.id === row.chest)?.name.toLowerCase() || row.chest}`);
  const reward = prizes.join(' + ') || 'Sem prêmio';
  return row.label?.trim() ? `${row.label.trim()} · ${reward}` : reward;
}
export function newProfile(state) {
  return {
    version: 1, name: 'MOS Tester', xp: 0, coins: state.playground.startingCoins, mmr: 0, liveClaims: 0,
    chests: { normal: state.playground.startingNormalChests, rare: state.playground.startingRareChests, epic: state.playground.startingEpicChests },
    items: Object.fromEntries(state.liveDrops.items.map(item => [item.id, 0])),
    materials: Object.fromEntries(state.craft.map(item => [item.name, 0])),
    history: [], nextEventId: 1, selectedLevel: null,
    actions: { follow: 0, watch: 0, daily: 0, drop: 0, idle: 0 }, generated: { xp: 0, coins: 0, mmr: 0 }, lastReward: null,
    time: { budgetMinutes: 1440, remainingMinutes: 1440, spentMinutes: 0, idleMinutes: 0 },
  };
}
export function migrateProfile(input) {
  const profile = structuredClone(input);
  profile.selectedLevel ??= null;
  profile.actions = { follow: 0, watch: 0, daily: 0, drop: 0, idle: 0, ...profile.actions };
  profile.generated ??= { xp: 0, coins: 0, mmr: 0 };
  profile.lastReward ??= null;
  profile.time ??= { budgetMinutes: 1440, remainingMinutes: 1440, spentMinutes: 0, idleMinutes: 0 };
  return profile;
}
export function profileLevel(state, profile) {
  return state.levels.find(level => level.name === profile.selectedLevel) || levelAt(state, profile.xp);
}
export function weightedPick(rows, random = Math.random) {
  const total = rows.reduce((sum, row) => sum + row.weight, 0);
  if (!Number.isFinite(total) || total <= 0) throw new Error('Nenhum resultado com peso positivo está disponível.');
  let value = random() * total;
  for (const row of rows) { value -= row.weight; if (value < 0) return row; }
  return rows.filter(row => row.weight > 0).at(-1);
}
export function applyProfileAction(input, state, action, random = Math.random) {
  if (!action || !['claim', 'follow', 'daily', 'drop', 'idle', 'set-time', 'reset-time', 'level', 'reset-actions', 'reset-inventory', 'spin', 'open', 'combine', 'reset'].includes(action.type)) throw new Error('Ação de inventário inválida.');
  if (action.type === 'reset') return { profile: newProfile(state), event: { title: 'Perfil de teste resetado', message: 'Saldos, itens, materiais e baús voltaram à configuração inicial.', rarity: 'common' } };
  const profile = migrateProfile(input);
  // Suporta catálogos atualizados sem perder o estoque existente.
  state.liveDrops.items.forEach(item => profile.items[item.id] ??= 0);
  state.craft.forEach(item => profile.materials[item.name] ??= 0);
  let event;
  const spendTime = minutes => {
    if (minutes > profile.time.remainingMinutes + 1e-8) throw new Error(`Tempo insuficiente. Restam ${display(profile.time.remainingMinutes / 60)} horas.`);
    profile.time.spentMinutes += minutes;
    profile.time.remainingMinutes = Math.max(0, profile.time.budgetMinutes - profile.time.spentMinutes);
  };
  if (['set-time', 'reset-time'].includes(action.type)) {
    const hours = action.type === 'reset-time' ? profile.time.budgetMinutes / 60 : Number(action.hours);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 24) throw new Error('Defina um saldo de tempo maior que 0 e de até 24 horas.');
    profile.time = { budgetMinutes: hours * 60, remainingMinutes: hours * 60, spentMinutes: 0, idleMinutes: 0 };
    event = { title: 'Tempo de farm renovado', message: `${display(hours)} horas disponíveis. As faixas de Idle também foram reiniciadas; saldos e inventário preservados.`, rarity: 'common' };
  }
  if (action.type === 'idle') {
    const hours = Number(action.hours), used = profile.time.idleMinutes / 60;
    const maximum = Math.min(8, state.idle.tiers.reduce((sum, tier) => sum + tier.hours, 0));
    if (!Number.isFinite(hours) || hours <= 0 || used + hours > maximum + 1e-8) throw new Error(`Idle: informe horas positivas, respeitando o limite acumulado de ${display(maximum)} horas por ciclo.`);
    spendTime(hours * 60);
    const effective = equivalentHours(state, used + hours) - equivalentHours(state, used);
    const reward = Object.fromEntries(['xp', 'coins', 'mmr'].map(key => [key, state.idle[key] * effective]));
    profile.time.idleMinutes += hours * 60; profile.actions.idle++;
    for (const key of ['xp', 'coins', 'mmr']) { profile[key] += reward[key]; profile.generated[key] += reward[key]; }
    profile.lastReward = { ...reward, type: 'idle' };
    event = { title: 'Idle Farm recebido', message: `${display(hours)} h consumidas · ${display(effective)} h equivalentes · +${display(reward.xp)} XP · +${display(reward.coins)} moedas · +${display(reward.mmr)} MMR. Sem bônus de nível.`, rarity: 'common', ...reward, durationMinutes: hours * 60 };
  }
  if (action.type === 'level') {
    const name = action.kind === 'auto' ? null : action.kind;
    if (name !== null && !state.levels.some(level => level.name === name)) throw new Error('Nível de teste inválido.');
    profile.selectedLevel = name;
    event = { title: 'Nível de teste alterado', message: `${name || 'Automático pelo XP'} · o saldo de XP foi preservado; bônus somente em Seguir e Assistir.`, rarity: 'common' };
  }
  if (action.type === 'reset-actions') {
    profile.actions = { follow: 0, watch: 0, daily: 0, drop: 0, idle: 0 };
    profile.generated = { xp: 0, coins: 0, mmr: 0 }; profile.lastReward = null; profile.mmr = 0;
    event = { title: 'Ações resetadas', message: 'Contadores, ganhos monitorados e MMR zerados. XP, moedas e inventário foram preservados.', rarity: 'common' };
  }
  if (action.type === 'reset-inventory') {
    const initial = newProfile(state);
    profile.chests = initial.chests; profile.items = initial.items; profile.materials = initial.materials;
    event = { title: 'Inventário restaurado', message: 'Itens e materiais zerados; baús voltaram às quantidades iniciais. Saldos e contadores preservados.', rarity: 'common' };
  }
  if (['follow', 'daily', 'drop'].includes(action.type)) {
    const type = action.type, level = profileLevel(state, profile);
    if (type === 'follow' && profile.actions.follow >= 10) throw new Error('Limite de 10 follows atingido. Resete as ações para um novo ciclo de teste.');
    if (type === 'daily' && profile.actions.daily >= 1) throw new Error('Missão diária já resgatada. Resete as ações para um novo ciclo de teste.');
    let reward, day;
    if (type === 'drop') {
      day = Number(action.day ?? action.kind);
      if (!Number.isInteger(day) || day < 1 || day > 7) throw new Error('Escolha o drop de 1 a 7.');
      const drop = state.drops.find(drop => drop.day === day);
      reward = { xp: drop.xp, coins: drop.coins, mmr: drop.mmr };
      for (const [key, chance] of [['normal', drop.normalChest], ['rare', drop.rareChest]]) if (random() < chance) profile.chests[key]++;
    } else {
      const row = state.actions.find(row => row.id === type);
      reward = levelReward(row, level);
    }
    for (const key of ['xp', 'coins', 'mmr']) { profile[key] += reward[key]; profile.generated[key] += reward[key]; }
    profile.actions[type]++; profile.lastReward = { ...reward, type };
    event = { title: type === 'follow' ? 'Follow recompensado' : type === 'daily' ? 'Missão diária recompensada' : `Drop diário · dia ${day}`, message: `+${display(reward.xp)} XP · +${display(reward.coins)} moedas · +${display(reward.mmr)} MMR${type === 'drop' ? ' · baús aplicados conforme chances do dia' : ''}`, rarity: 'common', ...reward };
  }
  if (action.type === 'claim') {
    spendTime(state.settings.minutesPerClaim);
    const level = profileLevel(state, profile), watch = state.actions.find(item => item.id === 'watch');
    const xp = watch.xp * level.xpMultiplier, coins = watch.coins * level.coinMultiplier, mmr = watch.mmr;
    profile.xp += xp; profile.coins += coins; profile.mmr += mmr; profile.liveClaims++;
    profile.actions.watch++;
    profile.generated.xp += xp; profile.generated.coins += coins; profile.generated.mmr += mmr;
    profile.lastReward = { type: 'watch', xp, coins, mmr };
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
    event = { title: `Roleta ${action.kind === 'common' ? 'normal' : 'premium'}`, message: `${rouletteLabel(outcome)} · −${display(cost)} moedas do giro${outcome.coins ? ` · +${display(outcome.coins)} moedas` : ''}${outcome.chest !== 'none' ? ' · Baú adicionado ao inventário' : ''}`, rarity: outcome.chest === 'rare' ? 'rare' : outcome.chest === 'epic' ? 'epic' : 'common', outcome: rouletteLabel(outcome), outcomeIndex: state.roulette[action.kind].indexOf(outcome), chest: outcome.chest, cost, coins: outcome.coins };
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
