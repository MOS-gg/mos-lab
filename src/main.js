import { rouletteLabel } from './profile-engine.js';
import './style.css';
import { SCENARIOS, METRICS, PERIODS, compute, absentDays, routineAbsentDays, clearExtraAbsences, levelAt, levelsFor, firstDay, rewardBreakdown, levelReward, dailyReward, ticketReturn, equivalentHours, quantities, simulate, questThresholds, weightedCoins, validateState } from './engine.js';
import { renderChart, bindChart, renderLevelLegend } from './chart.js';
import { sameShape } from './schema.js';
import { renderProfile } from './playground.js';
import { dataClient, browserOnly } from './data-client.js';
import { createBackup } from './backup.js';

const app = document.querySelector('#app');
const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const fmt = value => nf.format(value);
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${({ grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>', sliders: '<path d="M4 7h6m4 0h6M4 17h10m4 0h2"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>', chart: '<path d="M3 3v18h18M6 15l5-5 4 3 5-8"/>', save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2Z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/>', download: '<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>', upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 17v4h16v-4"/>', chevron: '<path d="m9 5 7 7-7 7"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', bolt: '<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>', check: '<path d="m5 12 4 4L19 6"/>', refresh: '<path d="M20 7v5h-5M4 17v-5h5M5.7 7a7 7 0 0 1 11.5-2L20 8M4 16l2.8 3A7 7 0 0 0 18.3 17"/>', book: '<path d="M4 3h13a3 3 0 0 1 3 3v15H7a3 3 0 0 1-3-3V3Zm0 14a3 3 0 0 1 3-3h13"/>', coin: '<circle cx="12" cy="12" r="9"/><path d="M15 8h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9m3-10v12"/>', trophy: '<path d="M8 3h8v7a4 4 0 0 1-8 0V3Zm0 2H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4m-4 2v7m-4 0h8"/>' })[name] || ''}</svg>`;
let state, defaults, results, profile, profileBusy = null;
let revision = 0, savedRevision = 0, saveTimer, saving = false, saveError = '', activeTab = 'panel';
const view = { metric: 'xp', visible: { panel: true, noIdle: true, withIdle: true }, levelGuides: {}, showAbsences: true, showLevels: true, period: 120, actual: true, diaryScenario: 'panel', diaryFilter: 'all', profileDropDay: 1, profileIdleHours: 1, open: new Set() };

const number = (path, value, { min = 0, max, step = 'any', nullable = false, percent = false, label = path, placeholder = '', compact = false } = {}) => `<input type="number" class="${compact ? 'compact ' : ''}editable" data-path="${path}" ${nullable ? 'data-nullable="true"' : ''} ${percent ? 'data-percent="true"' : ''} value="${value === null ? '' : percent ? Math.round(value * 10000) / 100 : value}" min="${min}" ${max !== undefined ? `max="${max}"` : ''} step="${step}" aria-label="${escape(label)}" placeholder="${escape(placeholder)}"/>`;
const select = (path, value, options, label = path) => `<select data-path="${path}" aria-label="${escape(label)}">${options.map(option => { const [v, text] = Array.isArray(option) ? option : [option, option]; return `<option value="${escape(v)}" ${String(value) === String(v) ? 'selected' : ''}>${escape(text)}</option>`; }).join('')}</select>`;
const check = (path, value, label) => `<label class="switch-label"><input type="checkbox" data-path="${path}" ${value ? 'checked' : ''}/><span class="switch"></span>${escape(label)}</label>`;
const field = (label, control, hint = '') => `<label class="field"><span>${label}</span>${control}${hint ? `<small>${hint}</small>` : ''}</label>`;
const metricClass = label => [ /xp/i.test(label) ? 'metric-xp' : /moedas/i.test(label) ? 'metric-coins' : /mmr/i.test(label) ? 'metric-mmr' : '', /comum/i.test(label) ? 'group-common' : /rara|raro/i.test(label) ? 'group-rare' : /lend/i.test(label) ? 'group-legendary' : '' ].join(' ');
const table = (headers, rows, cls = '') => `<div class="table-scroll"><table class="${cls}"><thead><tr>${headers.map(h => `<th scope="col" class="${metricClass(h)}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map((cell, i) => i === 0 ? `<th scope="row">${cell}</th>` : `<td class="${metricClass(headers[i])}">${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const section = (id, title, subtitle, body, badge = '', initial = false) => `<details class="section" data-section="${id}" ${view.open.has(id) || initial && !view.open.has('closed:' + id) ? 'open' : ''}><summary><span class="section-icon">${icon('chevron', 18)}</span><span><strong>${title}</strong><small>${subtitle}</small></span>${badge ? `<span class="badge">${badge}</span>` : ''}</summary><div class="section-body">${body}</div></details>`;
const scenarioLabel = scenario => `<span class="scenario-label"><i style="background:${scenario.color}"></i>${scenario.name}</span>`;
function editableTable(path, rows, columns) {
  return table(columns.map(col => col[1]), rows.map((row, index) => columns.map(([key, label, options = {}]) => {
    if (options.remove) return `<button class="button subtle" data-remove-roulette="${path.split('.').at(-1)}" data-index="${index}" ${rows.length <= 1 || row.chest !== 'none' && rows.filter(item => item.chest !== 'none').length <= 1 ? 'disabled title="Mantenha pelo menos uma opção de baú"' : ''}>Remover</button>`;
    if (options.readonly && path.startsWith('roulette.') && key === 'name') return escape(rouletteLabel(row));
    if (options.readonly) return ['rarity', 'name'].includes(key) ? rarityLabel(row[key]) : escape(row[key]);
    if (options.choices) return select(`${path}.${index}.${key}`, row[key], options.choices, label);
    if (options.text) return `<input class="editable text-input" data-path="${path}.${index}.${key}" data-text="true" value="${escape(row[key])}" aria-label="${escape(label + ' · ' + (row.name || index + 1))}"/>`;
    return number(`${path}.${index}.${key}`, row[key], { label: `${label} · ${row.name || index + 1}`, compact: true, nullable: row[key] === null || options.nullable, ...options });
  })));
}
function getPath(path) { return path.split('.').reduce((value, key) => value[key], state); }
function setPath(path, value) { const keys = path.split('.'); const last = keys.pop(); keys.reduce((value, key) => value[key], state)[last] = value; }
function rowSet(id) { return results[id][view.actual ? 'actual' : 'ideal']; }
function rarityLabel(value) {
  const rarity = ({ Comum: 'common', Normal: 'common', Raro: 'rare', Épico: 'epic', Lendário: 'legendary' })[value];
  return rarity ? `<span class="rarity-badge rarity-${rarity}">${escape(value)}</span>` : escape(value);
}
function changed() {
  revision++;
  clearTimeout(saveTimer);
  saveError = '';
  results = compute(state);
  renderContent(true);
  updateSaveStatus();
  saveTimer = setTimeout(save, 650);
}
function updateSaveStatus() {
  const status = document.querySelector('#save-status');
  if (!status) return;
  status.classList.toggle('error', !!saveError);
  status.title = saveError || (browserOnly ? 'Dados salvos apenas neste navegador. Exporte o JSON para levar a outro dispositivo.' : 'Configuração gravada em data/state.json');
  status.innerHTML = `${icon(saveError ? 'refresh' : savedRevision === revision ? 'check' : 'save', 15)}<span>${saveError || (saving ? 'Salvando…' : savedRevision === revision ? browserOnly ? 'Salvo no navegador' : 'Salvo em JSON' : 'Alterações pendentes')}</span>`;
  const button = document.querySelector('#save');
  if (button) button.disabled = saving;
}
async function save() {
  clearTimeout(saveTimer);
  if (saving) return;
  if (savedRevision === revision) return;
  saving = true;
  updateSaveStatus();
  const currentRevision = revision;
  const snapshot = structuredClone(state);
  try {
    await dataClient.saveState(snapshot);
    savedRevision = currentRevision;
    saveError = '';
  } catch (error) { saveError = error.message; }
  finally {
    saving = false;
    updateSaveStatus();
    if (!saveError && revision !== savedRevision) saveTimer = setTimeout(save, 150);
  }
}
function shell() {
  app.innerHTML = `<header class="topbar"><a class="brand" href="#" aria-label="MOS.gg início">MOS<span>.gg</span><span class="brand-divider"></span><span class="brand-product">ECONOMIA & PROGRESSÃO</span></a><div class="top-actions"><span id="save-status" role="status" aria-live="polite"></span><button class="icon-button" id="export" title="Exportar configuração JSON" aria-label="Exportar JSON">${icon('download')}</button><button class="icon-button" id="import" title="Importar configuração JSON" aria-label="Importar JSON">${icon('upload')}</button><button class="button primary small" id="save">${icon('save', 16)} Salvar</button></div></header>
    <main><div class="page-heading"><div><div class="eyebrow">LABORATÓRIO MOS</div><h1>Temporada em perspectiva<span>.</span></h1><p>Uma mudança na rotina. Toda a temporada recalculada.</p></div><div class="season-badge">${icon('clock', 19)}<span>1 temporada<strong>120 dias <em>/ 4 meses</em></strong></span></div></div>
    <nav class="tabs" aria-label="Guias"><button data-tab="panel" class="active">${icon('grid', 18)} Simulador</button><button data-tab="rules">${icon('sliders', 18)} Regras & economia <span class="tab-count">15 blocos</span></button><button data-tab="profile">${icon('trophy', 18)} Perfil de teste</button><span class="tabs-note">Baseado na sua planilha Excel</span></nav>
    ${browserOnly ? '<div class="storage-banner"><strong>Modo estático · GitHub Pages</strong><span>Salvo neste navegador. Para levar regras e inventário a outro dispositivo, exporte e importe o JSON.</span></div>' : ''}<div id="notice" role="status" aria-live="polite"></div><div id="content"></div>
    <footer><span>MOS.gg <b>/</b> Laboratório de temporada</span><span>${browserOnly ? 'Salvamento neste navegador · backup JSON completo' : 'Valores reativos · arquivo JSON local · sem banco de dados'}</span></footer></main>
    <div id="toasts" class="toasts" role="status" aria-live="polite"></div><input id="import-file" type="file" accept=".json,application/json" hidden/><dialog id="reset-dialog"><h2>Restaurar a planilha?</h2><p>Isso substitui a configuração atual pelos valores originais importados. Exporte seu JSON antes se quiser guardar as alterações.</p><div class="dialog-actions"><button class="button" id="cancel-reset">Cancelar</button><button class="button primary" id="confirm-reset">Restaurar valores</button></div></dialog>`;
  document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
    activeTab = button.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === activeTab));
    renderContent();
  }));
  document.querySelector('#save').addEventListener('click', save);
  document.querySelector('#export').title = 'Exportar backup JSON com regras e inventário';
  document.querySelector('#export').addEventListener('click', () => {
    if (profileBusy) { toast('Aguarde a ação', 'O inventário ainda está sendo atualizado. Exporte assim que a ação terminar.'); return; }
    download('mos-lab-backup.json', JSON.stringify(createBackup(state, profile), null, 2), 'application/json');
  });
  document.querySelector('#import').addEventListener('click', () => document.querySelector('#import-file').click());
  document.querySelector('#import-file').addEventListener('change', importFile);
  document.querySelector('#cancel-reset').addEventListener('click', () => document.querySelector('#reset-dialog').close());
  document.querySelector('#confirm-reset').addEventListener('click', () => { state = structuredClone(defaults); document.querySelector('#reset-dialog').close(); changed(); notice('Valores originais da planilha restaurados.'); });
  document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); document.querySelector('[data-tab="panel"]').click(); });
  updateSaveStatus();
}
function renderContent(preserveFocus = false) {
  const focused = preserveFocus ? document.activeElement?.dataset.path : null;
  const scroll = window.scrollY;
  // O evento toggle é assíncrono: leia o DOM antes de substituí-lo para não
  // perder uma seção que acabou de ser aberta durante uma edição rápida.
  document.querySelectorAll('[data-section]').forEach(details => {
    const id = details.dataset.section;
    if (details.open) { view.open.add(id); view.open.delete('closed:' + id); }
    else { view.open.delete(id); view.open.add('closed:' + id); }
  });
  document.querySelector('#content').innerHTML = activeTab === 'panel' ? renderPanel() : activeTab === 'rules' ? renderRules() : renderProfile(state, profile, profileBusy, browserOnly, view.profileDropDay, view.profileIdleHours);
  bindContent();
  if (focused) {
    const replacement = [...document.querySelectorAll('[data-path]')].find(input => input.dataset.path === focused);
    replacement?.focus({ preventScroll: true });
    window.scrollTo(0, scroll);
  }
}
function renderPanel() {
  const cards = SCENARIOS.map(s => {
    const row = rowSet(s.id)[120], gap = results[s.id].ideal[120].xp - results[s.id].actual[120].xp;
    return `<article class="result-card" style="--scenario:${s.color}"><div class="card-label">${scenarioLabel(s)}<span class="badge rank">${escape(row.level)}</span></div><div class="big-number metric-xp">${fmt(row.xp)} <span>XP</span></div><div class="card-values"><span class="metric-coins">${icon('coin', 15)} ${fmt(row.coins)} <small>moedas</small></span><span class="metric-mmr">${icon('trophy', 15)} ${fmt(row.mmr)} <small>MMR</small></span></div><div class="card-foot"><span>${row.activeDays} dias ativos</span><span>${view.actual ? `−${fmt(gap)} XP vs. ideal` : s.description}</span></div></article>`;
  }).join('');
  return `<div class="summary-heading"><span>RESULTADO DA TEMPORADA / DIA 120</span><label class="inline-check"><input type="checkbox" data-view="actual" ${view.actual ? 'checked' : ''}/> Aplicar faltas nas tabelas</label></div><div class="result-grid">${cards}</div>
  <div class="routine-test-grid"><section class="panel routine"><div class="panel-heading"><div><h2>Sua rotina</h2><p>Quantidades por dia ativo</p></div><span class="live-badge">Reativo</span></div>${renderRoutine()}</section><section class="panel daily-panel"><div class="panel-heading"><div><h2>Dia de teste & composição dos ganhos</h2><p>Recompensas no nível escolhido em Sua rotina.</p></div></div><div class="daily-body">${renderDaily()}</div></section></div>
  <section class="panel chart-panel large-chart"><div class="panel-heading"><div><h2>Curvas da temporada</h2><p>As guias usam os valores de Regras. Clique nas legendas para mostrar ou esconder.</p></div><select id="chart-metric" aria-label="Métrica do gráfico">${Object.entries(METRICS).map(([key, name]) => `<option value="${key}" ${view.metric === key ? 'selected' : ''}>${name}</option>`).join('')}</select></div><div class="chart-controls"><div class="series-toggles">${SCENARIOS.map(s => `<button class="series-toggle ${view.visible[s.id] ? 'selected' : ''}" data-series="${s.id}" aria-pressed="${view.visible[s.id]}" style="--scenario:${s.color}">${scenarioLabel(s)}</button>`).join('')}</div><div class="chart-options"><label><input type="checkbox" data-view="showAbsences" ${view.showAbsences ? 'checked' : ''}/> Com faltas</label><label><input type="checkbox" data-view="showLevels" ${view.showLevels ? 'checked' : ''}/> Guias de níveis</label></div></div>${['xp', 'levelIndex'].includes(view.metric) ? renderLevelLegend(state, view) : ''}${renderChart(state, results, view)}<div class="chart-caption"><span><i class="line-key"></i> Sem faltas <i class="line-key dashed"></i> Com faltas · níveis: guias tracejadas</span><span>Passe sobre o gráfico para explorar</span></div></section>
  ${section('milestones', '<span aria-hidden="true">🏆</span> Níveis & metas da temporada', 'Primeiro dia em cada nível e distância até a meta.', renderMilestones(), '', true)}
  <section class="panel periods-panel"><div class="panel-heading"><div><h2>Ganhos por período</h2><p>Cada grupo reúne as três rotinas, com ganhos líquidos desde o primeiro dia.</p></div></div><div class="period-groups">${PERIODS.map((p, index) => `<article class="period-group period-${index}"><h3>${p.name}<small>${p.day} dia${p.day > 1 ? 's' : ''}</small></h3>${table(['Rotina', 'XP líquido', 'Moedas', 'MMR', 'Nível'], SCENARIOS.map(s => { const rows = rowSet(s.id), row = rows[p.day]; return [scenarioLabel(s), fmt(row.xp - rows[0].xp), fmt(row.coins), fmt(row.mmr), escape(row.level)]; }))}</article>`).join('')}</div></section>
  ${section('absences', '<span aria-hidden="true">📅</span> Faltas & calendário', 'Sua rotina define a base; os demais campos são ajustes extras.', renderAbsences(), `${absentDays(state).size} faltas`, true)}
  ${section('tickets-result', '<span aria-hidden="true">🎟️</span> Tickets & poder de compra', 'Alternativas de compra por período e rotina.', renderTickets())}
  ${section('tasks-result', '<span aria-hidden="true">📋</span> Taskboard normal / VIP & quests', 'Cenários extras e etapas da temporada.', renderTasks())}
  ${section('loot-result', '<span aria-hidden="true">🎁</span> Drops, baús & roletas', 'Médias teóricas; sorteios reais no Perfil de teste.', renderLoot())}
  ${section('craft-result', '<span aria-hidden="true">⚗️</span> Materiais & receitas de poções', 'Estoque esperado de materiais nos baús do Painel.', renderCraft())}
  ${section('diary', '<span aria-hidden="true">📖</span> Diário da temporada', 'Todos os 120 dias, com opções de rotina e situação.', renderDiary(), '120 dias')}
  <div class="method-note"><p>Um mês = 30 dias. Bônus usam o nível no início de cada dia. Faltas suspendem ganhos e descontam ${fmt(state.absence.penalty * 100)}% do XP da véspera. Perfil de teste e projeções têm saldos independentes.</p></div>`;
}

function renderRoutine() {
  const controls = state.actions.map(action => {
    const path = `panel.counts.${action.id}`;
    const control = ['raid', 'daily'].includes(action.id) ? select(path, state.panel.counts[action.id], [[1, 'Sim'], [0, 'Não']], action.name) : number(path, state.panel.counts[action.id], { max: action.id === 'follow' ? 10 : undefined, step: 'any', label: action.name });
    return `<div class="routine-row"><label for="routine-${action.id}">${escape(action.name)}${action.id === 'watch' ? '<small>resgates de live</small>' : action.id === 'follow' ? '<small>até 10 por dia</small>' : ''}</label><div>${control.replace('<input ', `<input id="routine-${action.id}" `).replace('<select ', `<select id="routine-${action.id}" `)}</div></div>`;
  });
  controls.splice(2, 0, `<div class="routine-row"><label for="idle-hours">Idle Farm<small>horas por dia</small></label><div>${number('panel.idleHours', state.panel.idleHours, { max: state.idle.tiers.reduce((sum, t) => sum + t.hours, 0), label: 'Horas de Idle Farm' }).replace('<input ', '<input id="idle-hours" ')}</div></div>`);
  controls.unshift(`<div class="routine-row"><label for="routine-absence">Dias de falta<small>por mês · base do calendário</small></label><div>${number('panel.absenceDays', state.panel.absenceDays, { max: 30, step: 1, label: 'Dias de falta por mês' }).replace('<input ', '<input id="routine-absence" ')}</div></div>`);
  const levelControls = `<div class="routine-level-fields">${field('Nível de referência', select('panel.referenceLevel', state.panel.referenceLevel, state.levels.map(l => l.name), 'Nível de referência'))}${field('Início da temporada', select('panel.startMode', state.panel.startMode, [['zero', 'Do zero'], ['reference', 'No nível escolhido']], 'XP inicial do Painel'))}</div>`;
  const hours = state.panel.counts.watch * state.settings.minutesPerClaim / 60 + state.panel.idleHours;
  return `${levelControls}<div class="routine-fields">${controls.join('')}</div><div class="routine-divider"></div><div class="two-fields">${field('Drop escolhido', select('panel.dropDay', state.panel.dropDay, state.drops.map(d => [d.day, 'Dia ' + d.day]), 'Drop escolhido'))}${field('Poção diária', select('panel.potion', state.panel.potion, state.potions.map(p => p.name), 'Poção diária'))}</div><div class="routine-check">${check('panel.dropEnabled', state.panel.dropEnabled, 'Receber drop diário')}</div><div class="time-total ${hours > state.settings.hoursPerDay ? 'over' : ''}">${icon('clock', 17)}<span>Live + Idle <strong>${fmt(hours)} h <small>/ ${fmt(state.settings.hoursPerDay)} h</small></strong></span></div>${hours > state.settings.hoursPerDay ? '<p class="warning">A rotina ultrapassa o limite de horas por dia.</p>' : ''}<p class="footnote">O Painel repete o drop escolhido. Sem Idle e Com Idle usam as quantidades das Regras, sem drop e sem poção.</p>`;
}
function renderAbsences() {
 const days = absentDays(state), base = routineAbsentDays(state);
 return `<div class="absence-base"><strong>Base de Sua rotina: ${state.panel.absenceDays} falta(s) por mês</strong><span>Limpar faltas mantém essa base e remove ajustes mensais e dias extras.</span></div><div class="form-grid absence-fields">${field('Distribuição', select('absence.mode', state.absence.mode, [['end', 'No fim do mês'], ['start', 'No início do mês'], ['spread', 'Dias distribuídos'], ['weekends', 'Sábados e domingos'], ['manual', 'Manual + base da rotina']], 'Distribuição das faltas'))}${field('Perda de XP por falta (%)', number('absence.penalty', state.absence.penalty, { percent: true, max: 100 }))}${state.absence.perMonth.map((n, i) => field(`Mês ${i + 1} · ajuste opcional`, number(`absence.perMonth.${i}`, n, { max: 30, step: 1, nullable: true, label: `Faltas no mês ${i + 1}`, placeholder: `${state.panel.absenceDays} · Sua rotina` }), `Base: ${state.panel.absenceDays} · aplicado: ${[...days].filter(d => Math.floor((d - 1) / 30) === i).length}`)).join('')}</div><div class="calendar-heading"><p>Clique para marcar faltas extras. No modo manual, os dias da rotina ficam protegidos no fim do mês.</p><button class="button small" id="clear-absences">Limpar faltas</button></div><div class="calendar-grid">${Array.from({ length: 4 }, (_, month) => `<div class="month"><div class="month-title"><strong>Mês ${month + 1}</strong><span>${[...days].filter(d => Math.floor((d - 1) / 30) === month).length} faltas</span></div><div class="days">${Array.from({ length: 30 }, (_, i) => { const day = month * 30 + i + 1; return `<button class="day ${days.has(day) ? 'absent' : ''} ${base.has(day) && days.has(day) ? 'routine-absence' : ''}" data-day="${day}" aria-pressed="${days.has(day)}" aria-label="Dia ${day}: ${days.has(day) ? 'falta' : 'ativo'}">${day}</button>`; }).join('')}</div></div>`).join('')}</div><p class="footnote">Campos vazios herdam Sua rotina. No modo fins de semana, dia 1 é segunda e a quantidade mensal é substituída pelo calendário. No modo manual, os dias extras somam à base da rotina.</p>`;
}

function renderMilestones() {
 return table(['Nível', 'Meta de XP', ...SCENARIOS.map(s => scenarioLabel(s)), 'Falta no Painel'], state.levels.map((level, index) => {
 const threshold = level[state.settings.curve], manual = threshold === null || index === 8 && !state.settings.secretAutomatic;
 return [escape(level.name), threshold === null ? 'Seleção manual' : fmt(threshold), ...SCENARIOS.map(s => { const day = manual ? null : firstDay(rowSet(s.id), threshold); return manual ? '<span class="milestone-status neutral">Seleção manual</span>' : day === null ? '<span class="milestone-status missed">Fora da temporada</span>' : `<span class="milestone-status reached">Dia ${day}</span>`; }), manual ? '—' : fmt(Math.max(0, threshold - rowSet('panel')[120].xp))];
 }));
}

function renderDaily() {
  const level = state.levels.find(l => l.name === state.panel.referenceLevel) || levelAt(state, 0);
  const drop = state.panel.dropEnabled ? state.drops.find(d => d.day === state.panel.dropDay) : { xp: 0, coins: 0, mmr: 0 };
  const rows = rewardBreakdown(state, 'panel').map(row => [escape(row.name), fmt(row.quantity), fmt(levelReward(row, level).xp), fmt(levelReward(row, level).coins), fmt(row.mmr)]);
  rows.push(['Drop diário (fixo)', state.panel.dropEnabled ? 'Sim' : 'Não', fmt(drop.xp), fmt(drop.coins), fmt(drop.mmr)]);
  rows.push(['MMR base do nível', state.settings.baseMmr ? 'Sim' : 'Não', '0', '0', fmt(state.settings.baseMmr ? level.baseMmr : 0)]);
  const total = rewardBreakdown(state, 'panel').reduce((sum, row) => ({ xp: sum.xp + row.xp, coins: sum.coins + row.coins, mmr: sum.mmr + row.mmr }), { xp: 0, coins: 0, mmr: 0 });
  const boosted = dailyReward(state, 'panel', level);
  rows.push(['Total no nível de referência', 'Por dia ativo', `<strong>${fmt(boosted.xp + drop.xp)}</strong>`, `<strong>${fmt(boosted.coins + drop.coins)}</strong>`, `<strong>${fmt(total.mmr + drop.mmr + (state.settings.baseMmr ? level.baseMmr : 0))}</strong>`]);
  rows.push(['Antes do bônus de nível', 'Com poção e drop', fmt(total.xp + drop.xp), fmt(total.coins + drop.coins), fmt(total.mmr + drop.mmr)]);
  return `<div class="daily-reference"><span class="badge">${escape(level.name)}</span><span class="metric-xp">${fmt(level.xpMultiplier)}× XP</span><span class="metric-coins">${fmt(level.coinMultiplier)}× moedas</span><span class="metric-mmr">${fmt(level.baseMmr)} MMR base</span></div><div class="form-grid">${field('XP fixo por dia (opcional)', number('panel.fixedXp', state.panel.fixedXp, { nullable: true, placeholder: 'Usar ações', label: 'XP fixo por dia' }))}</div>${table(['Origem', 'Quantidade', 'XP no nível', 'Moedas no nível', 'MMR'], rows)}<p class="footnote">O nível de referência serve para este teste. As curvas usam o nível real de cada dia. XP fixo substitui apenas o ganho básico diário de XP do Painel; Taskboard e quests automáticos, quando ligados, continuam adicionais.</p><div class="coin-calculator"><h3>Calculadora de moedas no nível escolhido</h3><div class="coin-calculator-grid">${field('Moedas de Seguir / Assistir antes do bônus', number('panel.coinTestBase', state.panel.coinTestBase, { label: 'Moedas antes do multiplicador' }))}<div class="coin-multiplier">× ${fmt(level.coinMultiplier)}</div><div class="coin-result metric-coins"><span>Depois do multiplicador</span><strong>${fmt(state.panel.coinTestBase * level.coinMultiplier)} moedas</strong></div></div><p class="footnote">Apenas Seguir e Assistir recebem o multiplicador. Missão, Raid, EAD, Idle e drop usam moedas fixas. Cálculo auxiliar independente.</p></div>`;
}

function renderTickets() {
 const t = state.tickets;
 const prices = [t.followPrice, Math.max(1, Math.round(t.followPrice * (1-t.vipDiscount))), t.livePrice, Math.max(1, Math.round(t.livePrice * (1-t.vipDiscount)))];
 const names = ['Follow', 'Follow VIP', 'Live', 'Live VIP'];
 const headers = ['Período / rotina', 'Farm (h)', 'Moedas', ...names.flatMap((name, i) => [`${name} · ${fmt(prices[i])}`, `${name} · retorno / farm`])];
 const rows = PERIODS.flatMap(p => SCENARIOS.map(s => {
  const row = rowSet(s.id)[p.day], q = quantities(state, s.id);
  const farm = row.activeDays * (q.watch * state.settings.minutesPerClaim / 60 + (s.id === 'panel' ? state.panel.idleHours : s.id === 'withIdle' ? state.idle.hours : 0));
  return [`${p.name} · ${scenarioLabel(s)}`, fmt(farm), fmt(row.coins), ...prices.flatMap((price, i) => {
    const r = ticketReturn(row.coins, price, i < 2 ? t.followMinutes : state.settings.minutesPerClaim, farm);
    return [fmt(r.quantity), `<span class="ticket-ratio"><strong>${fmt(r.hours)} h</strong><small>${r.ratio === null ? 'Sem tempo de farm' : `${fmt(r.ratio * 100)}% do farm · ${fmt(r.unitsPerHour)} un/h`}</small></span>`];
  })];
 }));
 return table(headers, rows) + `<div class="ratio-example"><strong>Como ler o retorno</strong><p>10 h de farm e moedas para 12 tickets de live de 15 min = 3 h de tickets, ou 30% do tempo farmado. Os valores usam tickets inteiros, arredondados para baixo.</p></div><p class="footnote">Farm = horas de live + Idle dos dias ativos. Live vale ${fmt(state.settings.minutesPerClaim)} min por ticket. Follow usa ${fmt(t.followMinutes)} min por unidade, uma referência de tempo editável em Regras. Cada alternativa gasta o saldo inteiro; não some as quatro opções. O retorno não inclui novas recompensas dos tickets.</p>`;
}

function renderTasks() {
  const normal = simulate(state, 'panel', view.actual, { tasks: 'normal', quests: true });
  const vip = simulate(state, 'panel', view.actual, { tasks: 'vip', quests: true });
  const base = simulate(state, 'panel', view.actual, { tasks: 'off', quests: false });
  const active = rowSet('panel')[120].activeDays;
  const challenger = state.levels[7][state.settings.curve];
  const suggested = Math.floor(normal[90].xp * .95 / 1000) * 1000;
  const comparison = `<h3>Meta do jogador normal em 90 dias</h3><div class="two-fields"><div class="callout"><span>Meta atual de ${escape(state.levels[7].name)}</span><strong>${fmt(challenger)} <small>XP</small></strong><p class="footnote">Saldo normal no dia 90: ${fmt(normal[90].xp)} XP.</p></div><div class="callout"><span>Meta sugerida · 5% abaixo do saldo normal</span><strong>${fmt(suggested)} <small>XP</small></strong><p class="footnote">Folga de ${fmt(normal[90].xp - suggested)} XP. Sugestão arredondada em milhares; não altera a curva automaticamente.</p></div></div><h3>XP recebido somente em tarefas por mês</h3>${table(['Perfil', 'Mês 1', 'Mês 2', 'Mês 3', 'Mês 4', 'Total'], [['Normal', normal], ['VIP', vip]].map(([name, rows]) => [name, ...[30, 60, 90, 120].map(day => fmt(rows[day].taskXp - rows[day - 30].taskXp)), fmt(rows[120].taskXp)]))}`;
  return `<div class="form-grid">${field('Adicionar Taskboard ao Painel', select('panel.autoTasks', state.panel.autoTasks, [['off', 'Desligado · usar média por ação'], ['normal', 'Normal automático'], ['vip', 'VIP · média do sorteio']], 'Taskboard automático'))}<div class="field"><span>Quests no Painel</span>${check('panel.autoQuests', state.panel.autoQuests, 'Pagar etapas automaticamente')}</div><div class="field"><span>Perfil</span>${check('panel.profile', state.panel.profile, 'Perfil completo')}</div>${field('Compras de emojis / dia', number('panel.emojiBuys', state.panel.emojiBuys))}${field('Doações de emojis / dia', number('panel.emojiDonations', state.panel.emojiDonations))}${field('Canais distintos / dia', number('panel.distinctDonations', state.panel.distinctDonations))}</div>${table(['Cenário', 'XP no dia 90', 'XP no dia 120', 'XP tarefas', 'XP quests', 'XP descontado', 'Nível final'], [['Só Painel', base], ['Normal + quests', normal], ['VIP + quests', vip]].map(([name, rows]) => [name, fmt(rows[90].xp), fmt(rows[120].xp), fmt(rows[120].taskXp), fmt(rows[120].questXp), fmt(rows[120].lostXp), escape(rows[120].level)]))}<p class="footnote">Normal recebe as tarefas comuns; vagas extras repetem a de menor XP. VIP usa a média de um sorteio sem reposição entre versões normais e exclusivas. Só tarefas com meta cumprida pagam. Esse bloco é uma projeção; as opções acima decidem o que entra nas três curvas. Tarefas e quests automáticas somam prêmios fixos, sem multiplicador de nível.</p>${state.panel.autoTasks !== 'off' && state.panel.counts.task > 0 || state.panel.autoQuests && state.panel.counts.quest > 0 ? '<p class="warning">A média manual de Taskboard/quests e os prêmios automáticos estão ligados juntos: ambos somam. Zere a média manual se quiser usar só o automático.</p>' : ''}<h3>Etapas das quests</h3>${table(['Quest', 'Atividade', 'Meta acumulada', 'Progresso em 120 dias', 'Primeiro dia', 'XP pago', 'Moedas pagas'], questThresholds(state).map(q => {
    const rate = q.activity === 'Follows' ? state.panel.counts.follow : q.activity === 'Live (h)' ? state.panel.counts.watch * state.settings.minutesPerClaim / 60 : q.activity === 'Raids' ? state.panel.counts.raid : Number(state.panel.profile);
    const progress = q.activity === 'Perfil' ? Number(state.panel.profile && active > 0) : rate * active;
    const day = rowSet('panel').find(row => (q.activity === 'Perfil' ? Number(state.panel.profile && row.activeDays > 0) : row.activeDays * rate) >= q.threshold)?.day;
    const done = progress >= q.threshold;
    return [escape(q.name), escape(q.activity), fmt(q.threshold), fmt(progress), day === undefined ? 'Fora' : `Dia ${day}`, fmt(done ? q.xp : 0), fmt(done ? q.coins : 0)];
  }))}${comparison}`;
}
function lootFor(scenario, day = 120) {
  const row = rowSet(scenario)[day], counts = quantities(state, scenario);
  const live = Math.floor(counts.watch / state.chests.claimsPerAttempt) * state.chests.chance;
  const drop = scenario === 'panel' && state.panel.dropEnabled ? state.drops.find(d => d.day === state.panel.dropDay) : null;
  return { live, normal: (live + (drop?.normalChest || 0)) * row.activeDays, rare: (drop?.rareChest || 0) * row.activeDays, activeDays: row.activeDays };
}
function renderLoot() {
  return `<h3>Baús de live e do drop selecionado</h3>${table(['Rotina', 'Resgates / dia', 'Tentativas / dia', 'Baús live / dia', 'Semana · normal', 'Mês · normal', '120 dias · normal', '120 dias · raro'], SCENARIOS.map(s => { const l = lootFor(s.id), q = quantities(state, s.id); return [scenarioLabel(s), fmt(q.watch), fmt(Math.floor(q.watch / state.chests.claimsPerAttempt)), fmt(l.live), fmt(lootFor(s.id, 7).normal), fmt(lootFor(s.id, 30).normal), fmt(l.normal), fmt(l.rare)]; }))}<div class="two-fields"><div class="callout"><span>Roleta comum · média por giro</span><strong>${fmt(weightedCoins(state.roulette.common))} <small>moedas</small></strong></div><div class="callout"><span>Roleta premium · média por giro</span><strong>${fmt(weightedCoins(state.roulette.premium))} <small>moedas</small></strong></div></div><div class="two-fields">${['common', 'premium'].map(type => { const rows = state.roulette[type], total = rows.reduce((sum, row) => sum + row.weight, 0); return `<div><h3>Roleta ${type === 'common' ? 'comum' : 'premium'}</h3>${table(['Prêmio', 'Chance', 'Moedas'], rows.map(row => [escape(rouletteLabel(row)), `${fmt(total ? row.weight / total * 100 : 0)}%`, fmt(row.coins)]))}</div>`; }).join('')}</div><p class="footnote">Médias teóricas, sem sorteio real. Baús e roletas não somam pontos, moedas ou materiais nas curvas. Os materiais abaixo estimam a abertura dos baús, sem fusão automática. Idle não avança tentativas de baú.</p>`;
}
function renderCraft() {
  const loot = lootFor('panel');
  const rarityCount = rarity => state.craft.filter(item => item.rarity === rarity).length;
  const probability = (material, chest) => {
    const r = state.chests.rarities[chest];
    const key = { Comum: 'common', Raro: 'rare', Lendário: 'legendary' }[material.rarity];
    return r[key] / rarityCount(material.rarity);
  };
  const inventory = state.craft.map(item => probability(item, 0) * loot.normal + probability(item, 1) * loot.rare);
  return `<p class="section-intro">Painel · ${fmt(loot.normal)} baús normais + ${fmt(loot.rare)} raros.</p>${table(['Material', 'Raridade', 'Chance · normal', 'Chance · raro', 'Chance · épico', 'Estoque esperado'], state.craft.map((item, i) => [escape(item.name), rarityLabel(item.rarity), ...[0, 1, 2].map(chest => `${fmt(probability(item, chest) * 100)}%`), fmt(inventory[i])]))}<p class="footnote">Estoque teórico, sem fusão automática. Estoque de aberturas reais no Perfil de teste. Receitas continuam em Regras.</p>`;
}
function renderDiary() {
 const rows = rowSet(view.diaryScenario).filter(row => row.day > 0 && (view.diaryFilter === 'all' || view.diaryFilter === 'active' && row.active || view.diaryFilter === 'absent' && !row.active));
 return `<div class="diary-toolbar"><select id="diary-scenario" aria-label="Rotina do diário">${SCENARIOS.map(s => `<option value="${s.id}" ${s.id === view.diaryScenario ? 'selected' : ''}>${s.name}</option>`).join('')}</select><select id="diary-filter" aria-label="Situação no diário">${[['all', 'Todos os 120 dias'], ['active', 'Somente dias ativos'], ['absent', 'Somente faltas']].map(([id, name]) => `<option value="${id}" ${view.diaryFilter === id ? 'selected' : ''}>${name}</option>`).join('')}</select><span class="badge">${rows.length} dias exibidos</span><button class="button small" id="export-csv">${icon('download', 16)} Exportar 120 dias</button></div><div class="full-diary">${table(['Dia', 'Situação', 'XP ganho', 'XP descontado', 'XP final', 'Moedas do dia', 'Moedas totais', 'MMR do dia', 'MMR total', 'Nível'], rows.map(row => [row.day, row.active ? 'Ativo' : '<span class="absence-text">Falta</span>', fmt(row.dailyXp), fmt(row.dailyLoss), fmt(row.xp), fmt(row.dailyCoins), fmt(row.coins), fmt(row.dailyMmr), fmt(row.mmr), escape(row.level)]))}</div>`;
}

function renderRules() {
  const cols = [['name', 'Ação', { readonly: true }], ['xp', 'XP'], ['coins', 'Moedas'], ['mmr', 'MMR'], ['quantity', 'Qtd. padrão']];
  const levelCols = [['name', 'Nível', { readonly: true }], ['old', 'XP antigo', { nullable: true }], ['season', 'XP 4 meses', { nullable: true }], ['adjustable', 'XP ajustável', { nullable: true }], ['baseMmr', 'MMR base'], ['coinMultiplier', 'Moedas ×'], ['xpMultiplier', 'XP ×']];
  const idle = `<div class="form-grid">${[['xp', 'XP / h'], ['coins', 'Moedas / h'], ['mmr', 'MMR / h'], ['hours', 'Horas padrão']].map(([key, label]) => field(label, number('idle.' + key, state.idle[key], { label }))).join('')}</div>${editableTable('idle.tiers', state.idle.tiers, [['name', 'Faixa', { readonly: true }], ['hours', 'Duração (h)'], ['rate', 'Rendimento (%)', { percent: true }]])}<div class="goal-note">${fmt(state.idle.hours)} horas padrão = <strong>${fmt(equivalentHours(state, state.idle.hours))} horas equivalentes</strong><span>Painel: ${fmt(equivalentHours(state, state.panel.idleHours))} h equivalentes</span></div>`;
  const global = `<div class="form-grid">${field('Curva ativa', select('settings.curve', state.settings.curve, [['old', 'Antigo'], ['season', '4 meses'], ['adjustable', 'Ajustável']], 'Curva de XP'))}${field('Minutos por resgate', number('settings.minutesPerClaim', state.settings.minutesPerClaim, { min: 0.01 }))}${field('Horas por dia', number('settings.hoursPerDay', state.settings.hoursPerDay, { min: 0.01 }))}<div class="field"><span>MMR diário</span>${check('settings.baseMmr', state.settings.baseMmr, 'Somar MMR base do nível')}</div><div class="field"><span>Nível secreto</span>${check('settings.secretAutomatic', state.settings.secretAutomatic, 'Desbloqueio automático')}</div></div><p class="footnote">A temporada tem 120 dias, divididos em 4 meses de 30. O nível secreto exige seleção manual quando o desbloqueio automático está desligado. Para ativá-lo, preencha seu XP na curva escolhida.</p>`;
  const taskCols = [['name', 'Tarefa', { readonly: true }], ['target', 'Meta'], ['normalMmr', 'MMR normal', { nullable: true }], ['normalCoins', 'Moedas normal', { nullable: true }], ['normalXp', 'XP normal', { nullable: true }], ['vipMmr', 'MMR VIP', { nullable: true }], ['vipCoins', 'Moedas VIP', { nullable: true }], ['vipXp', 'XP VIP', { nullable: true }]];
  const tasks = `<div class="form-grid">${field('XP para liberar o quadro', number('settings.taskAccessXp', state.settings.taskAccessXp))}${field('Tarefas por dia', number('settings.tasksPerDay', state.settings.tasksPerDay, { step: 1 }))}</div>${editableTable('taskboard', state.taskboard, taskCols)}<p class="footnote">Vazio = versão indisponível. XP inicial estimado na planilha. O normal pode repetir a menor tarefa; o VIP sorteia entre as versões disponíveis. Ative os prêmios no bloco Taskboard do Simulador.</p>`;
  const roulette = `<div class="two-fields">${['common', 'premium'].map(type => `<div><h3>${type === 'common' ? 'Comum' : 'Premium'} · média de ${fmt(weightedCoins(state.roulette[type]))} moedas / giro</h3>${field('Custo por giro · moedas', number('playground.' + (type === 'common' ? 'commonSpinCost' : 'premiumSpinCost'), state.playground[type === 'common' ? 'commonSpinCost' : 'premiumSpinCost'], { min: 0, step: 1, label: 'Custo da roleta ' + type }))}${editableTable('roulette.' + type, state.roulette[type], [['label', 'Rótulo (opcional)', { text: true }], ['name', 'Prêmio atual', { readonly: true }], ['weight', 'Peso'], ['coins', 'Moedas'], ['chest', 'Baú entregue', { choices: [['none', 'Nenhum'], ['normal', 'Normal'], ['rare', 'Raro'], ['epic', 'Épico']] }], ['remove', 'Opção', { remove: true }]])}<button class="button" data-add-roulette="${type}" ${state.roulette[type].length >= 100 ? 'disabled' : ''}>Adicionar faixa de moedas</button></div>`).join('')}</div><p class="footnote">Comum: grátis por padrão, um resgate diário no produto e ilimitado aqui para testar rates. Premium: 2.000 moedas por padrão. Ambos os custos são editáveis. Chance = peso ÷ soma dos pesos; peso zero desliga a opção. O rótulo é opcional e aparece junto do prêmio real, sempre atualizado pelos campos Moedas e Baú. Cada giro sorteia uma opção. Mantenha pelo menos uma opção fixa de baú em cada roleta; adicione ou remova as faixas de moedas livremente.</p>`;
  const chest = `<div class="form-grid">${field('Resgates por tentativa', number('chests.claimsPerAttempt', state.chests.claimsPerAttempt, { min: 1, step: 1 }))}${field('Chance de baú (%)', number('chests.chance', state.chests.chance, { percent: true, max: 100 }))}${field('Normais para 1 raro', number('chests.normalToRare', state.chests.normalToRare, { min: 1, step: 1 }))}${field('Raros para 1 épico', number('chests.rareToLegendary', state.chests.rareToLegendary, { min: 1, step: 1 }))}</div>${editableTable('chests.rarities', state.chests.rarities, [['name', 'Baú', { readonly: true }], ['common', 'Comum (%)', { percent: true, max: 100 }], ['rare', 'Raro (%)', { percent: true, max: 100 }], ['legendary', 'Lendário (%)', { percent: true, max: 100 }]])}<div class="goal-note">1 épico = <strong>${fmt(state.chests.normalToRare * state.chests.rareToLegendary)} baús normais</strong><span>Fusão consome os baús de origem; não é aplicada automaticamente ao estoque.</span></div>${state.chests.rarities.some(r => Math.abs(r.common + r.rare + r.legendary - 1) > 0.00001) ? '<p class="warning">As chances de cada baú devem somar 100%. Ajuste as taxas antes de usar as estimativas de materiais.</p>' : ''}<p class="footnote">Combinar é uma receita garantida: consome N baús da categoria anterior e entrega 1 da seguinte. Exemplo com 2 e 2: 2 normais → 1 raro; 2 raros → 1 épico; portanto 4 normais → 1 épico. Esses números não são chances. As porcentagens da tabela definem o material ao abrir, não o sucesso da combinação.</p>`;
  const craftColumns = [['name', 'Material', { readonly: true }], ['rarity', 'Raridade', { readonly: true }], ...['coins', 'xp', 'mmr'].flatMap((metric, index) => ['Common', 'Rare', 'Legendary'].map((rarity, r) => [metric + rarity, `${['Avareza', 'Opulência', 'Prestígio'][index]} ${['comum', 'rara', 'lend.'][r]}`]))];
  return `<div class="rules-heading"><div><h2>As regras do jogo.</h2><p>Mesma estrutura da planilha. Abra uma categoria e ajuste os valores.</p></div><button class="button small" id="reset">${icon('refresh', 16)} Restaurar planilha</button></div><div class="rules-note">${icon('bolt', 18)} Os campos lilás são editáveis. Alterações recalculam o simulador e são salvas ${browserOnly ? 'neste navegador' : 'no JSON'} automaticamente.</div>
    ${section('rule-global', '<span aria-hidden="true">🌍</span> Temporada & parâmetros gerais', 'Curva de XP, tempo de resgate e MMR diário.', global, '120 dias', true)}
    ${section('rule-actions', '<span aria-hidden="true">⚡</span> Recompensas por ação', 'Valores unitários e quantidades da rotina hipotética.', editableTable('actions', state.actions, cols) + '<p class="footnote">A coluna Qtd. padrão define as rotinas Sem Idle e Com Idle. As quantidades do Painel são independentes. Taskboard e Quest são médias por ação; as recompensas automáticas são opcionais no Simulador.</p>', '7 ações', true)}
    ${section('rule-levels', '<span aria-hidden="true">📈</span> Níveis & curvas de XP', 'Metas acumuladas e multiplicadores de cada nível.', editableTable('levels', state.levels, levelCols), '9 níveis', true)}
    ${section('rule-idle', '<span aria-hidden="true">💤</span> Idle Farm & faixas de rendimento', 'Ganhos por hora com redução progressiva de rendimento.', idle, '3 faixas')}
    ${section('rule-taskboard', '<span aria-hidden="true">📋</span> Taskboard normal & VIP', 'Metas, recompensas, acesso e tarefas diárias.', tasks, '18 tarefas')}
    ${section('rule-quests', '<span aria-hidden="true">🎯</span> Quests da temporada', 'Metas e recompensas de cada etapa.', editableTable('quests', state.quests, [['name', 'Quest', { readonly: true }], ['activity', 'Atividade', { readonly: true }], ['target', 'Meta da etapa'], ['xp', 'XP'], ['coins', 'Moedas']]) + '<p class="footnote">Follows usam metas totais; lives e raids somam as metas de cada etapa. Cada etapa paga uma vez por temporada e só avança em dias ativos.</p>', '16 etapas')}
    ${section('rule-drops', '<span aria-hidden="true">🎁</span> Drop diário', 'Recompensa fixa de cada dia do ciclo e probabilidades de baú.', editableTable('drops', state.drops, [['day', 'Dia', { readonly: true }], ['xp', 'XP'], ['coins', 'Moedas'], ['mmr', 'MMR'], ['normalChest', 'Baú normal (%)', { percent: true, max: 100 }], ['rareChest', 'Baú raro (%)', { percent: true, max: 100 }]]) + '<p class="footnote">O ciclo não avança sozinho: o Painel repete o dia selecionado. Pontos são fixos, sem multiplicador de nível. Os baús são estimativas separadas.</p>', '7 dias')}
    ${section('rule-potions', '<span aria-hidden="true">🧪</span> Poções & limite de usos', 'Bônus aplicados primeiro em follows e depois em resgates de live.', editableTable('potions', state.potions, [['name', 'Poção', { readonly: true }], ['xp', 'Bônus XP (%)', { percent: true }], ['coins', 'Bônus moedas (%)', { percent: true }], ['mmr', 'Bônus MMR (%)', { percent: true }], ['uses', 'Usos por dia']]), '12 efeitos')}
    ${section('rule-roulette', '<span aria-hidden="true">🎰</span> Roletas comum & premium', 'Pesos relativos e moedas de cada resultado.', roulette, `${state.roulette.common.length + state.roulette.premium.length} resultados`)}
    ${section('rule-tickets', '<span aria-hidden="true">🎟️</span> Tickets & desconto VIP', 'Preços de Follow e Live para comparar o poder de compra.', `<div class="form-grid">${field('Ticket Follow · moedas', number('tickets.followPrice', state.tickets.followPrice, { min: 1 }))}${field('Ticket Live · moedas', number('tickets.livePrice', state.tickets.livePrice, { min: 1 }))}${field('Desconto VIP (%)', number('tickets.vipDiscount', state.tickets.vipDiscount, { percent: true, max: 100 }))}${field('Minutos por Follow (referência)', number('tickets.followMinutes', state.tickets.followMinutes, { min: .01, label: 'Minutos de referência por ticket Follow' }))}</div><p class="footnote">Preço VIP arredondado para moeda inteira, mínimo de 1 moeda. VIP também inclui Área VIP e emblemas de 100 / 125 MMR, que não entram no MMR diário. Plano mensal ou anual; sem bônus geral de XP.</p>`)}
    ${section('rule-chests', '<span aria-hidden="true">🧰</span> Baús, raridades & fusão', 'Chances propostas, tentativas e conversões entre baús.', chest, '3 raridades')}
    ${section('rule-craft', '<span aria-hidden="true">⚒️</span> Receitas de craft & materiais', 'Ingredientes por família e raridade de poção.', editableTable('craft', state.craft, craftColumns) + '<p class="footnote">Avareza: moedas. Opulência: XP. Prestígio: MMR. Zero dispensa o ingrediente. Poções 2× não têm receita.</p>', '12 materiais')}
    ${section('rule-emoji-prices', '<span aria-hidden="true">🛍️</span> Loja · emojis, itens & materiais', 'Preços editáveis para começar a balancear os gastos de moedas.', `<h3>Emojis & itens</h3>${editableTable('liveDrops.items', state.liveDrops.items, [['name', 'Emoji / item', { readonly: true }], ['price', 'Preço · moedas'], ['stock', 'Estoque', { step: 1 }]])}<h3>Materiais de craft</h3>${editableTable('craft', state.craft, [['name', 'Material', { readonly: true }], ['rarity', 'Raridade', { readonly: true }], ['price', 'Preço unitário · moedas']])}<h3>Custo de referência das receitas</h3>${table(['Família', 'Comum · moedas', 'Rara · moedas', 'Lendária · moedas'], [['coins','Avareza'],['xp','Opulência'],['mmr','Prestígio']].map(([key, name]) => [name, ...['Common','Rare','Legendary'].map(rarity => fmt(state.craft.reduce((sum, item) => sum + item.price * item[key + rarity], 0)))]))}<p class="footnote">Preços iniciais sugeridos, não um equilíbrio validado. Os custos das receitas consideram comprar todos os ingredientes pelos preços da loja; materiais de baús reduzem o gasto necessário. O catálogo é uma referência e não realiza compras ou desconta moedas automaticamente.</p>`, `${state.liveDrops.items.length + state.craft.length} produtos`)}
    ${renderProfileRules()}`;
}
function renderProfileRules() {
  const drops = `<div class="form-grid">${field('Chance de emoji/item por resgate (%)', number('liveDrops.chance', state.liveDrops.chance, { percent: true, max: 100, label: 'Chance de drop de emoji por resgate' }))}</div>${editableTable('liveDrops.rarities', state.liveDrops.rarities, [['name', 'Raridade', { readonly: true }], ['weight', 'Peso da raridade']])}<h3>Itens de cada raridade</h3>${editableTable('liveDrops.items', state.liveDrops.items, [['name', 'Emoji / item', { readonly: true }], ['rarity', 'Raridade', { choices: [['common', 'Comum'], ['rare', 'Raro'], ['epic', 'Épico'], ['legendary', 'Lendário']] }], ['weight', 'Peso dentro da raridade']])}<p class="footnote">O sorteio tem três etapas: chance por resgate × peso da raridade / soma dos pesos × peso do item / soma dos pesos daquela raridade. Exemplo: 20% de drop, pesos 70/22/7/1 e três comuns com pesos 1/1/1 dão 20% × 70% × 1/3 = 4,67% de chance de cada comum por resgate. Peso não é porcentagem fixa: o total normaliza. Pode repetir itens. A chance de baú de live é independente e vem de Baús & fusão. Os valores iniciais de drop são parâmetros de teste, editáveis.</p>`;
  const playground = `<div class="form-grid">${[['startingCoins', 'Moedas iniciais'], ['startingNormalChests', 'Baús normais iniciais'], ['startingRareChests', 'Baús raros iniciais'], ['startingEpicChests', 'Baús épicos iniciais'], ['commonSpinCost', 'Custo da roleta normal'], ['premiumSpinCost', 'Custo da roleta premium']].map(([key, label]) => field(label, number('playground.' + key, state.playground[key], { label, step: 1 }))).join('')}</div><p class="footnote">Saldos iniciais e custos são valores fictícios para testes. Mudar o saldo inicial só tem efeito ao resetar o perfil; alterar custos e drops tem efeito na próxima ação. Resgatar live paga uma ação Assistir, com multiplicadores do nível do perfil. Roletas descontam o custo e entregam um prêmio, sem bônus de nível. Abrir um baú entrega um material de craft segundo sua raridade.</p>`;
  return section('rule-live-drops', '<span aria-hidden="true">📺</span> Drop de emojis & itens por resgate', 'Chance por live, raridades e catálogo de itens.', drops, '13 itens') + section('rule-playground', '<span aria-hidden="true">👤</span> Perfil de teste & custos das roletas', 'Saldos iniciais, baús e custo por giro.', playground);
}
function bindContent() {
  document.querySelectorAll('[data-path]').forEach(input => {
    // Números completos atualizam em cada tecla; campos vazios temporários só são validados ao sair.
    input.addEventListener(input.type === 'number' || input.dataset.text ? 'input' : 'change', () => {
      if (input.type === 'number' && input.value === '' && !input.dataset.nullable) return;
      let value = input.type === 'checkbox' ? input.checked : input.type === 'number' ? input.value === '' ? null : input.valueAsNumber : input.dataset.text ? input.value : input.value;
      if (input.dataset.path === 'panel.dropDay' || input.dataset.path.startsWith('panel.counts.') && input.tagName === 'SELECT') value = Number(value);
      if (input.dataset.percent && value !== null) value /= 100;
      if (input.type === 'number' && !input.validity.valid) { input.setAttribute('aria-invalid', 'true'); return; }
      const prev = structuredClone(state);
      setPath(input.dataset.path, value);
      let errors;
      try { errors = validateState(state); } catch { errors = ['Estrutura inválida. Confira os campos editados.']; }
      if (errors.length) { state = prev; input.setAttribute('aria-invalid', 'true'); notice(errors[0], true); return; }
      document.querySelector('#notice').innerHTML = '';
      input.removeAttribute('aria-invalid');
      changed();
    });
    if (input.type === 'number') input.addEventListener('blur', () => {
      if (input.isConnected && (input.getAttribute('aria-invalid') === 'true' || input.value === '' && !input.dataset.nullable)) {
        const value = getPath(input.dataset.path);
        input.value = value === null ? '' : input.dataset.percent ? value * 100 : value;
        input.removeAttribute('aria-invalid');
      }
    });
  });
  document.querySelectorAll('[data-section]').forEach(details => details.addEventListener('toggle', () => {
    if (!details.isConnected) return;
    if (details.open) { view.open.add(details.dataset.section); view.open.delete('closed:' + details.dataset.section); }
    else { view.open.delete(details.dataset.section); view.open.add('closed:' + details.dataset.section); }
  }));
  document.querySelectorAll('[data-add-roulette]').forEach(button => button.addEventListener('click', () => {
    const rows = state.roulette[button.dataset.addRoulette];
    if (rows.length >= 100) return;
    rows.push({ name: 'Novo prêmio', label: '', weight: 1, coins: 0, chest: 'none' }); changed();
  }));
  document.querySelectorAll('[data-remove-roulette]').forEach(button => button.addEventListener('click', () => {
    const rows = state.roulette[button.dataset.removeRoulette];
    const index = Number(button.dataset.index);
    if (rows.length <= 1 || rows[index].chest !== 'none' && rows.filter(row => row.chest !== 'none').length <= 1) return;
    rows.splice(index, 1); changed();
  }));
  document.querySelectorAll('[data-view]').forEach(input => input.addEventListener('change', () => { view[input.dataset.view] = input.checked; renderContent(); }));
  document.querySelectorAll('[data-series]').forEach(button => button.addEventListener('click', () => { view.visible[button.dataset.series] = !view.visible[button.dataset.series]; renderContent(); }));
  document.querySelectorAll('[data-period]').forEach(button => button.addEventListener('click', () => { view.period = Number(button.dataset.period); renderContent(); }));
  document.querySelectorAll('[data-level-guide]').forEach(button => button.addEventListener('click', () => { const index = button.dataset.levelGuide; view.levelGuides[index] = view.levelGuides[index] === false; renderContent(); }));
  document.querySelector('#chart-metric')?.addEventListener('change', event => { view.metric = event.target.value; renderContent(); });
  document.querySelector('#diary-scenario')?.addEventListener('change', event => { view.diaryScenario = event.target.value; renderContent(); });
  document.querySelector('#diary-filter')?.addEventListener('change', event => { view.diaryFilter = event.target.value; renderContent(); });
  document.querySelectorAll('[data-day]').forEach(button => button.addEventListener('click', () => {
    const base = routineAbsentDays(state), days = absentDays(state), day = Number(button.dataset.day);
    if (base.has(day)) { toast('Falta da rotina', 'Este dia vem de Sua rotina. Altere o campo Dias de falta por mês para removê-lo.', 'common'); return; }
    days.has(day) ? days.delete(day) : days.add(day);
    state.absence.mode = 'manual'; state.absence.manualDays = [...days].filter(day => !base.has(day)).sort((a, b) => a - b); changed();
  }));
  document.querySelector('#clear-absences')?.addEventListener('click', () => { clearExtraAbsences(state); changed(); toast('Faltas extras limpas', `${state.panel.absenceDays} falta(s) por mês de Sua rotina foram mantidas.`, 'common'); });
  document.querySelectorAll('[data-profile-action]').forEach(button => button.addEventListener('click', () => performProfileAction({ type: button.dataset.profileAction, kind: button.dataset.profileAction === 'drop' ? String(view.profileDropDay) : button.dataset.kind, hours: button.dataset.profileAction === 'idle' ? view.profileIdleHours : button.dataset.profileAction === 'set-time' ? Number(document.querySelector('#profile-time-hours').value) : undefined })));
  document.querySelector('#profile-level')?.addEventListener('change', event => performProfileAction({ type: 'level', kind: event.target.value }));
  document.querySelector('#profile-drop-day')?.addEventListener('change', event => { view.profileDropDay = Number(event.target.value); });
  document.querySelector('#profile-idle-hours')?.addEventListener('input', event => { view.profileIdleHours = Number(event.target.value); const button = document.querySelector('[data-profile-action="idle"]'); if (button) button.disabled = !event.target.validity.valid || view.profileIdleHours <= 0 || view.profileIdleHours > Number(event.target.max); });
  document.querySelector('#reset')?.addEventListener('click', () => document.querySelector('#reset-dialog').showModal());
  document.querySelector('#export-csv')?.addEventListener('click', () => {
    const headers = ['Dia', 'Ativo', 'XP ganho', 'XP perdido', 'XP final', 'Moedas dia', 'Moedas total', 'MMR dia', 'MMR total', 'Nível'];
    const rows = rowSet(view.diaryScenario).slice(1).map(row => [row.day, row.active ? 'Sim' : 'Não', row.dailyXp, row.dailyLoss, row.xp, row.dailyCoins, row.coins, row.dailyMmr, row.mmr, row.level]);
    const csv = [headers, ...rows].map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(';')).join('\r\n');
    download(`mos-diario-${view.diaryScenario}.csv`, '\uFEFF' + csv, 'text/csv;charset=utf-8');
  });
  if (activeTab === 'panel') bindChart(results, view);
}
function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function notice(message, error = false) {
  document.querySelector('#notice').innerHTML = `<div class="notice ${error ? 'error' : ''}">${escape(message)}<button aria-label="Fechar aviso">×</button></div>`;
  document.querySelector('#notice button')?.addEventListener('click', () => document.querySelector('#notice').innerHTML = '');
}
async function importFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 512_000) throw new Error('Use um JSON de até 512 KB.');
    if (profileBusy) throw new Error('Aguarde a ação de inventário terminar antes de importar.');
    const input = JSON.parse(await file.text());
    clearTimeout(saveTimer);
    while (saving) await new Promise(resolve => setTimeout(resolve, 50));
    clearTimeout(saveTimer);
    const restored = await dataClient.restore(input);
    state = restored.state; profile = restored.profile;
    revision++; savedRevision = revision; saveError = '';
    results = compute(state); renderContent(); updateSaveStatus();
    notice(input.format === 'mos-lab-backup' ? 'Regras e inventário importados e salvos.' : 'Configuração importada e salva. Inventário atual preservado.');
  } catch (error) { notice('Não foi possível importar: ' + error.message, true); }
  event.target.value = '';
}
function toast(title, message, rarity = 'common') {
  const node = document.createElement('div');
  node.className = `toast rarity-${rarity}`;
  node.innerHTML = `<div><strong>${escape(title)}</strong><p>${escape(message)}</p></div><button aria-label="Fechar resultado">×</button>`;
  node.querySelector('button').addEventListener('click', () => node.remove());
  document.querySelector('#toasts').prepend(node);
  while (document.querySelector('#toasts').children.length > 4) document.querySelector('#toasts').lastElementChild.remove();
  setTimeout(() => node.remove(), 7500);
}
async function performProfileAction(action) {
  if (profileBusy) return;
  profileBusy = action; renderContent();
  try {
    // As ações sempre usam a última regra efetivamente persistida.
    while (saving) await new Promise(resolve => setTimeout(resolve, 50));
    if (revision !== savedRevision) await save();
    if (saveError || revision !== savedRevision) throw new Error('Salve as regras antes de testar o inventário. ' + saveError);
    const [result] = await Promise.all([
      dataClient.action(action),
      ...(action.type === 'spin' ? [new Promise(resolve => setTimeout(resolve, 950))] : []),
    ]);
    profile = result.profile;
    toast(result.event.title, result.event.message + (browserOnly ? ' · Salvo neste navegador.' : ' · Salvo no JSON.'), result.event.rarity);
  } catch (error) { toast('Ação não concluída', error.message, 'error'); }
  finally { profileBusy = null; renderContent(); }
}
window.addEventListener('beforeunload', event => {
  if (revision !== savedRevision) { event.preventDefault(); event.returnValue = ''; }
});
async function load() {
  app.innerHTML = '<div class="loading"><span class="loading-logo">MOS<span>.gg</span></span><p>Preparando seu laboratório…</p></div>';
  try {
    ({ state, defaults, profile } = await dataClient.load());
    if (!sameShape(state, defaults)) throw new Error(browserOnly ? 'Os dados deste navegador estão incompletos. Importe um backup.' : 'O arquivo data/state.json está incompleto. Confira o backup ou restaure usando data/defaults.json.');
    const errors = validateState(state);
    if (errors.length) throw new Error(errors[0]);
    results = compute(state); shell(); renderContent();
  } catch (error) {
    app.innerHTML = `<div class="loading"><h1>Não foi possível abrir o simulador.</h1><p>${escape(error.message)}</p>${browserOnly ? '<p>Os dados existentes foram preservados. Você pode importar um backup JSON completo para recuperá-los.</p><label class="button">Recuperar backup JSON<input id="recover-backup" type="file" accept=".json,application/json" hidden/></label><p id="recovery-error" role="alert"></p>' : '<p>Execute <code>npm run dev</code> ou <code>npm run build</code> e <code>npm start</code> na pasta do projeto.</p>'}<button class="button primary" id="retry">Tentar novamente</button></div>`;
    document.querySelector('#retry').addEventListener('click', load);
    document.querySelector('#recover-backup')?.addEventListener('change', async event => {
      try {
        const file = event.target.files[0]; if (!file) return;
        if (file.size > 512_000) throw new Error('Use um backup de até 512 KB.');
        const backup = JSON.parse(await file.text());
        if (backup.format !== 'mos-lab-backup') throw new Error('A recuperação precisa de um backup completo, com regras e inventário.');
        await dataClient.restore(backup); await load();
      } catch (error) { document.querySelector('#recovery-error').textContent = error.message; }
    });
  }
}
load();
