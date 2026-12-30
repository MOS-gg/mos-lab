export const SCENARIOS = [
  { id: 'panel', name: 'Painel', color: '#b39aff', description: 'Sua rotina personalizada' },
  { id: 'noIdle', name: 'Sem Idle', color: '#67d9c5', description: 'Rotina hipotética das regras' },
  { id: 'withIdle', name: 'Com Idle', color: '#f6bf70', description: 'Rotina hipotética + Idle Farm' },
];
export const DAYS = 120;
export const METRICS = { xp: 'XP acumulado', coins: 'Moedas', mmr: 'MMR somado', levelIndex: 'Nível' };
export const PERIODS = [{ day: 1, name: 'Dia' }, { day: 7, name: 'Semana' }, { day: 30, name: 'Mês' }, { day: 120, name: '4 meses' }];
export const emptyReward = () => ({ xp: 0, coins: 0, mmr: 0 });
export function levelsFor(state) {
  return state.levels.map((level, index) => ({ ...level, index, threshold: level[state.settings.curve] }))
    .filter((level, index) => Number.isFinite(level.threshold) && (index < 8 || state.settings.secretAutomatic));
}
export function levelAt(state, xp) {
  return levelsFor(state).filter(level => level.threshold <= xp).at(-1) || levelsFor(state)[0];
}
export function equivalentHours(state, hours) {
  let remaining = hours;
  return state.idle.tiers.reduce((sum, tier) => {
    const used = Math.min(remaining, tier.hours);
    remaining -= used;
    return sum + used * tier.rate;
  }, 0);
}
export function absentDays(state) {
  const { mode, perMonth, manualDays } = state.absence;
  const base = state.panel.absenceDays ?? 0;
  const result = new Set();
  for (let day = 1; day <= DAYS; day++) {
    const local = (day - 1) % 30 + 1;
    const count = mode === 'manual' ? base : (perMonth[Math.floor((day - 1) / 30)] ?? base);
    if ((mode === 'weekends' && (day - 1) % 7 >= 5) ||
        ((mode === 'end' || mode === 'manual') && local > 30 - count) ||
        (mode === 'start' && local <= count) ||
        (mode === 'spread' && Math.floor(local * count / 30) > Math.floor((local - 1) * count / 30))) result.add(day);
  }
  if (mode === 'manual') manualDays.forEach(day => result.add(day));
  return result;
}
export function routineAbsentDays(state) {
  return absentDays({ ...state, absence: { ...state.absence, mode: 'end', perMonth: [null, null, null, null], manualDays: [] } });
}
export function clearExtraAbsences(state) {
  state.absence.mode = 'end';
  state.absence.perMonth = [null, null, null, null];
  state.absence.manualDays = [];
}
export function quantities(state, scenario) {
  return scenario === 'panel' ? state.panel.counts : Object.fromEntries(state.actions.map(action => [action.id, action.quantity]));
}
export function rewardBreakdown(state, scenario) {
  const counts = quantities(state, scenario);
  const rows = state.actions.map(action => ({ id: action.id, name: action.name, quantity: counts[action.id], ...Object.fromEntries(['xp', 'coins', 'mmr'].map(metric => [metric, action[metric] * counts[action.id]])) }));
  const hours = scenario === 'panel' ? state.panel.idleHours : scenario === 'withIdle' ? state.idle.hours : 0;
  const equivalent = equivalentHours(state, hours);
  rows.push({ name: 'Idle Farm', quantity: hours, ...Object.fromEntries(['xp', 'coins', 'mmr'].map(metric => [metric, state.idle[metric] * equivalent])) });
  if (scenario === 'panel') {
    const potion = state.potions.find(p => p.name === state.panel.potion) || state.potions[0];
    const followUses = Math.min(counts.follow, potion.uses);
    const watchUses = Math.min(counts.watch, Math.max(0, potion.uses - followUses));
    const follow = state.actions.find(action => action.id === 'follow');
    const watch = state.actions.find(action => action.id === 'watch');
    rows.push({ id: 'potion', name: 'Poção · ' + potion.name, quantity: followUses + watchUses, ...Object.fromEntries(['xp', 'coins', 'mmr'].map(metric => [metric, (follow[metric] * followUses + watch[metric] * watchUses) * potion[metric]])) });
  }
  return rows;
}
export function baseReward(state, scenario) {
  return rewardBreakdown(state, scenario).reduce((sum, row) => {
    for (const metric of ['xp', 'coins', 'mmr']) sum[metric] += row[metric];
    return sum;
  }, emptyReward());
}
export function levelReward(row, level) {
  const eligible = ['follow', 'watch', 'potion'].includes(row.id);
  return { xp: row.xp * (eligible ? level.xpMultiplier : 1), coins: row.coins * (eligible ? level.coinMultiplier : 1), mmr: row.mmr };
}
export function dailyReward(state, scenario, level) {
  return rewardBreakdown(state, scenario).reduce((total, row) => {
    const reward = levelReward(row, level);
    for (const key of ['xp', 'coins', 'mmr']) total[key] += reward[key];
    return total;
  }, emptyReward());
}
export function ticketReturn(coins, price, minutes, farmHours) {
  const quantity = Math.floor(coins / price), hours = quantity * minutes / 60;
  return { quantity, hours, ratio: farmHours > 0 ? hours / farmHours : null, unitsPerHour: farmHours > 0 ? quantity / farmHours : null };
}
export function taskExpectation(state, counts, profile = 'normal') {
  const activity = {
    'Live • resgates': counts.watch,
    'Comprar emojis': state.panel.emojiBuys,
    'Doar emojis': state.panel.emojiDonations,
    'Doações distintas': Math.min(state.panel.distinctDonations, state.panel.emojiDonations),
    'Follows': counts.follow,
  };
  // Normal: um prêmio por tarefa comum e repetições da menor recompensa.
  // VIP: média de um sorteio sem reposição entre versões normais e VIP.
  const pool = state.taskboard.flatMap(task => ['normal', ...(profile === 'vip' ? ['vip'] : [])]
    .filter(type => task[type + 'Xp'] !== null)
    .map(type => ({ task, xp: task[type + 'Xp'], coins: task[type + 'Coins'], mmr: task[type + 'Mmr'] })));
  const slots = state.settings.tasksPerDay;
  const result = emptyReward();
  const factor = profile === 'vip' ? Math.min(1, slots / Math.max(1, pool.length)) : 1;
  const selected = profile === 'normal' ? pool.slice(0, slots) : pool;
  for (const row of selected) if ((activity[row.task.name] || 0) >= row.task.target) {
    for (const metric of ['xp', 'coins', 'mmr']) result[metric] += row[metric] * factor;
  }
  if (profile === 'normal' && slots > pool.length && pool.length) {
    const smallest = pool.reduce((a, b) => a.xp <= b.xp ? a : b);
    if ((activity[smallest.task.name] || 0) >= smallest.task.target) {
      for (const metric of ['xp', 'coins', 'mmr']) result[metric] += smallest[metric] * (slots - pool.length);
    }
  }
  return result;
}
export function questThresholds(state) {
  const cumulative = {};
  return state.quests.map(quest => {
    cumulative[quest.activity] = quest.activity === 'Follows' ? quest.target : (cumulative[quest.activity] || 0) + quest.target;
    return { ...quest, threshold: cumulative[quest.activity] };
  });
}
export function simulate(state, scenario, withAbsences = true, options = {}) {
  const counts = quantities(state, scenario);
  const breakdown = rewardBreakdown(state, scenario);
  const drop = scenario === 'panel' && state.panel.dropEnabled ? state.drops.find(d => d.day === state.panel.dropDay) : emptyReward();
  const initial = scenario === 'panel' && state.panel.startMode === 'reference' ? (levelsFor(state).find(l => l.name === state.panel.referenceLevel)?.threshold || 0) : 0;
  const absence = withAbsences ? absentDays(state) : new Set();
  const rows = [{ day: 0, xp: initial, coins: 0, mmr: 0, gainedXp: 0, lostXp: 0, activeDays: 0, levelIndex: levelAt(state, initial).index, level: levelAt(state, initial).name, dailyXp: 0, dailyCoins: 0, dailyMmr: 0, dailyLoss: 0, active: true, taskXp: 0, questXp: 0 }];
  const progress = { Follows: 0, 'Live (h)': 0, Raids: 0, Perfil: 0 };
  const quests = questThresholds(state);
  const completed = new Set();
  const tasks = options.tasks ?? (scenario === 'panel' ? state.panel.autoTasks : 'off');
  const useQuests = options.quests ?? (scenario === 'panel' && state.panel.autoQuests);
  for (let day = 1; day <= DAYS; day++) {
    const prev = rows.at(-1), level = levelAt(state, prev.xp), active = !absence.has(day);
    const reward = emptyReward(), taskReward = emptyReward(), questReward = emptyReward();
    if (active) {
      const base = breakdown.reduce((total, row) => { const r = levelReward(row, level); for (const key of ['xp', 'coins', 'mmr']) total[key] += r[key]; return total; }, emptyReward());
      reward.xp = scenario === 'panel' && state.panel.fixedXp !== null ? state.panel.fixedXp : base.xp + (drop?.xp || 0);
      reward.coins = base.coins + (drop?.coins || 0);
      reward.mmr = base.mmr + (drop?.mmr || 0) + (state.settings.baseMmr ? level.baseMmr : 0);
      if (tasks !== 'off' && prev.xp >= state.settings.taskAccessXp) Object.assign(taskReward, taskExpectation(state, counts, tasks));
      progress.Follows += counts.follow;
      progress['Live (h)'] += counts.watch * state.settings.minutesPerClaim / 60;
      progress.Raids += counts.raid;
      progress.Perfil = state.panel.profile ? 1 : 0;
      if (useQuests) quests.forEach((quest, index) => {
        if (!completed.has(index) && progress[quest.activity] >= quest.threshold) {
          completed.add(index);
          questReward.xp += quest.xp;
          questReward.coins += quest.coins;
        }
      });
      for (const metric of ['xp', 'coins', 'mmr']) reward[metric] += taskReward[metric] + questReward[metric];
    }
    const loss = active ? 0 : prev.xp * state.absence.penalty;
    const xp = Math.max(0, prev.xp + reward.xp - loss), finalLevel = levelAt(state, xp);
    rows.push({ day, active, xp, coins: prev.coins + reward.coins, mmr: prev.mmr + reward.mmr,
      gainedXp: prev.gainedXp + reward.xp, lostXp: prev.lostXp + loss,
      dailyXp: reward.xp, dailyCoins: reward.coins, dailyMmr: reward.mmr, dailyLoss: loss,
      activeDays: prev.activeDays + Number(active), levelIndex: finalLevel.index, level: finalLevel.name,
      taskXp: prev.taskXp + taskReward.xp, questXp: prev.questXp + questReward.xp });
  }
  return rows;
}
export function compute(state) {
  return Object.fromEntries(SCENARIOS.map(scenario => [scenario.id, { ideal: simulate(state, scenario.id, false), actual: simulate(state, scenario.id, true) }]));
}
export function firstDay(rows, xp) {
  return rows.find(row => row.xp >= xp)?.day ?? null;
}
export function weightedCoins(rows) {
  const total = rows.reduce((sum, row) => sum + row.weight, 0);
  return total ? rows.reduce((sum, row) => sum + row.weight * row.coins, 0) / total : 0;
}
export function validateState(state) {
  const errors = [];
  if (!state || state.version !== 1) return ['Formato JSON incompatível (version deve ser 1).'];
  const required = ['panel', 'absence', 'settings', 'actions', 'levels', 'idle', 'drops', 'potions', 'taskboard', 'quests', 'tickets', 'chests', 'roulette', 'craft'];
  if (required.some(key => !state[key])) return ['JSON incompleto: faltam seções da configuração.'];
  const arrays = { actions: 7, levels: 9, drops: 7, potions: 12, taskboard: 18, quests: 16, craft: 12 };
  if (Object.entries(arrays).some(([key, count]) => !Array.isArray(state[key]) || state[key].length !== count)) return ['Estrutura das tabelas incompatível com a planilha.'];
  function walk(value, path = '') {
    if (typeof value === 'number' && (!Number.isFinite(value) || value < 0 || value > 1e12)) errors.push(`${path}: use um número entre 0 e 1 trilhão.`);
    if (value && typeof value === 'object') Object.entries(value).forEach(([key, child]) => walk(child, path ? `${path}.${key}` : key));
  }
  walk(state);
  if (errors.length) return errors;
  // Comparação com o formato inicial acontece também no servidor; aqui validamos regras de negócio.
  if (!['old', 'season', 'adjustable'].includes(state.settings.curve)) errors.push('Selecione uma curva de XP válida.');
  if (!['end', 'start', 'spread', 'weekends', 'manual'].includes(state.absence.mode)) errors.push('Modo de faltas inválido.');
  if (!Array.isArray(state.absence.perMonth) || state.absence.perMonth.length !== 4 || state.absence.perMonth.some(n => n !== null && (!Number.isInteger(n) || n > 30))) errors.push('Use de 0 a 30 faltas inteiras por mês, ou vazio para herdar Sua rotina.');
  if (state.panel.absenceDays !== undefined && (!Number.isInteger(state.panel.absenceDays) || state.panel.absenceDays < 0 || state.panel.absenceDays > 30)) errors.push('Sua rotina: use de 0 a 30 dias de falta por mês.');
  if (!Array.isArray(state.absence.manualDays) || state.absence.manualDays.some(n => !Number.isInteger(n) || n < 1 || n > 120)) errors.push('Os dias de falta devem estar entre 1 e 120.');
  if (state.absence.penalty > 1) errors.push('A perda por falta deve estar entre 0% e 100%.');
  if (!['follow', 'watch', 'raid', 'daily', 'ead', 'task', 'quest'].every((id, index) => state.actions[index]?.id === id && Number.isFinite(state.panel.counts?.[id]))) errors.push('As ações e suas quantidades são obrigatórias.');
  if (!state.levels.some(l => l.name === state.panel.referenceLevel)) errors.push('O nível de referência precisa existir.');
  if (!['off', 'normal', 'vip'].includes(state.panel.autoTasks)) errors.push('Perfil do Taskboard inválido.');
  if (!['zero', 'reference'].includes(state.panel.startMode)) errors.push('Ponto de início inválido.');
  if (state.panel.startMode === 'reference' && !levelsFor(state).some(l => l.name === state.panel.referenceLevel)) errors.push('O nível inicial precisa ter uma meta de XP e estar habilitado na curva ativa.');
  if (!state.potions.some(p => p.name === state.panel.potion)) errors.push('A poção selecionada precisa existir.');
  if (!Number.isInteger(state.panel.dropDay) || state.panel.dropDay < 1 || state.panel.dropDay > 7) errors.push('O drop deve ser um dia de 1 a 7.');
  if (state.chests.claimsPerAttempt <= 0 || state.tickets.followPrice <= 0 || state.tickets.livePrice <= 0) errors.push('Preços e resgates por baú precisam ser maiores que zero.');
  if (!Number.isInteger(state.chests.claimsPerAttempt)) errors.push('Os resgates por tentativa de baú precisam ser inteiros.');
  if (state.tickets.vipDiscount > 1 || state.chests.chance > 1) errors.push('Descontos e chances devem estar entre 0% e 100%.');
  if (state.tickets.followMinutes !== undefined && (!Number.isFinite(state.tickets.followMinutes) || state.tickets.followMinutes <= 0)) errors.push('A duração de referência do Follow precisa ser maior que zero.');
  if (state.settings.minutesPerClaim <= 0 || state.settings.hoursPerDay <= 0) errors.push('Intervalo de resgate e horas por dia precisam ser positivos.');
  if (!Array.isArray(state.idle.tiers) || state.idle.tiers.length !== 3) errors.push('Informe as três faixas de Idle.');
  const maxIdle = state.idle.tiers?.reduce((sum, tier) => sum + tier.hours, 0) || 0;
  if (state.panel.idleHours > maxIdle || state.idle.hours > maxIdle) errors.push(`Idle: as faixas comportam até ${maxIdle} horas.`);
  if (state.panel.counts.follow > 10 || !Number.isInteger(state.panel.counts.follow)) errors.push('Seguir: use de 0 a 10 ações inteiras no painel.');
  if (state.liveDrops) {
    if (state.liveDrops.chance > 1) errors.push('A chance de drop por resgate deve ficar entre 0% e 100%.');
    if (!state.liveDrops.rarities.some(r => r.weight > 0)) errors.push('Defina um peso positivo para ao menos uma raridade de drop.');
    for (const rarity of state.liveDrops.rarities) if (rarity.weight > 0 && !state.liveDrops.items.some(item => item.rarity === rarity.id && item.weight > 0)) errors.push(`Defina um item disponível para a raridade ${rarity.name}.`);
    const ids = state.liveDrops.items.map(item => item.id);
    if (new Set(ids).size !== ids.length || ids.some(id => !/^[a-z0-9-]+$/.test(id))) errors.push('Os IDs de itens precisam ser únicos e usar letras, números e hífen.');
    for (const item of state.liveDrops.items) {
      if (!state.liveDrops.rarities.some(r => r.id === item.rarity)) errors.push('Raridade de item inválida.');
      if (item.price !== undefined && (!Number.isFinite(item.price) || item.price < 0 || !Number.isInteger(item.stock) || item.stock < 0)) errors.push('Confira preço e estoque inteiro do catálogo.');
    }
    for (const item of state.craft) if (item.price !== undefined && (!Number.isFinite(item.price) || item.price < 0)) errors.push('Use um preço válido para os materiais de craft.');
    for (const key of ['startingNormalChests', 'startingRareChests', 'startingEpicChests']) if (!Number.isInteger(state.playground[key])) errors.push('As quantidades iniciais de baús devem ser inteiras.');
    for (const type of ['common', 'premium']) {
      const rows = state.roulette[type];
      if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) { errors.push('Cada roleta precisa ter de 1 a 100 opções.'); continue; }
      if (!rows.some(row => ['normal', 'rare', 'epic'].includes(row.chest))) errors.push('Mantenha pelo menos uma opção de baú em cada roleta.');
      for (const row of rows) if (typeof row.name !== 'string' || typeof row.label !== 'string' || !Number.isFinite(row.weight) || !Number.isFinite(row.coins)) errors.push('Confira rótulo, peso e moedas de cada opção da roleta.');
    }
    for (const type of ['common', 'premium']) for (const row of (state.roulette[type] || [])) if (!['none', 'normal', 'rare', 'epic'].includes(row.chest)) errors.push('Tipo de baú da roleta inválido.');
    if (state.chests.normalToRare < 1 || !Number.isInteger(state.chests.normalToRare) || state.chests.rareToLegendary < 1 || !Number.isInteger(state.chests.rareToLegendary)) errors.push('As quantidades para combinar baús devem ser inteiras e maiores que zero.');
    if (state.chests.rarities.some(row => row.common + row.rare + row.legendary <= 0)) errors.push('Cada baú precisa de pelo menos uma raridade de material com chance positiva.');
  }
  for (const curve of ['old', 'season', 'adjustable']) {
    let last = -1;
    state.levels.forEach((level, index) => {
      const xp = level[curve];
      if ((index < 8 || state.settings.secretAutomatic && curve === state.settings.curve) && (!Number.isFinite(xp) || xp <= last || index === 0 && xp !== 0)) errors.push(`Curva ${curve}: as metas devem crescer a partir de zero (${level.name}).`);
      if (Number.isFinite(xp)) last = xp;
    });
  }
  return [...new Set(errors)];
}
