import { SCENARIOS, METRICS, levelsFor } from './engine.js';

export const LEVEL_COLORS = ['#bba089', '#e0a16c', '#a9c6da', '#f4d16e', '#7bd7c9', '#73aeff', '#cf98fb', '#f786a8', '#f1a65b'];
const fmt = n => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, notation: Math.abs(n) >= 1000 ? 'compact' : 'standard' }).format(n);
const escapeText = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LEFT = 76, RIGHT = 28, WIDTH = 1200, HEIGHT = 420, TOP = 22, BOTTOM = 45;
export function renderLevelLegend(state, view) {
  return `<div class="level-legend" aria-label="Legenda de níveis">${levelsFor(state).map(level => `<button data-level-guide="${level.index}" aria-pressed="${view.levelGuides[level.index] !== false}" class="level-legend-button ${view.levelGuides[level.index] === false ? 'hidden-guide' : ''}" style="--level-color:${LEVEL_COLORS[level.index]}"><span class="level-guide-key"></span><span>${escapeText(level.name)}<strong>${new Intl.NumberFormat('pt-BR').format(level.threshold)} XP</strong></span></button>`).join('')}</div>`;
}
export function renderChart(state, results, view) {
  const series = SCENARIOS.filter(s => view.visible[s.id]), metric = view.metric;
  const guides = levelsFor(state).filter(level => view.levelGuides[level.index] !== false);
  const all = series.flatMap(s => ['ideal', ...(view.showAbsences ? ['actual'] : [])].flatMap(type => results[s.id][type].map(row => row[metric])));
  let max = Math.max(1, ...all, ...(metric === 'xp' && view.showLevels ? guides.map(level => level.threshold) : [])) * 1.07;
  if (metric === 'levelIndex') max = Math.max(1, levelsFor(state).at(-1).index);
  const x = day => LEFT + day / 120 * (WIDTH - LEFT - RIGHT);
  const y = value => HEIGHT - BOTTOM - value / max * (HEIGHT - TOP - BOTTOM);
  let svg = `<svg id="season-chart" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Curvas de ${METRICS[metric]} nos 120 dias; níveis com guias horizontais coloridas e legenda acima.">`;
  const ticks = metric === 'levelIndex' ? levelsFor(state).map(l => l.index) : Array.from({ length: 5 }, (_, i) => max / 4 * i);
  for (const value of ticks) svg += `<line class="chart-grid" x1="${LEFT}" x2="${WIDTH - RIGHT}" y1="${y(value)}" y2="${y(value)}"/><text class="chart-label" text-anchor="end" x="${LEFT - 14}" y="${y(value) + 4}">${metric === 'levelIndex' ? value + 1 : fmt(value)}</text>`;
  if (view.showLevels && ['xp', 'levelIndex'].includes(metric)) for (const level of guides) {
    const value = metric === 'xp' ? level.threshold : level.index;
    svg += `<line class="chart-threshold" data-guide-index="${level.index}" x1="${LEFT}" x2="${WIDTH - RIGHT}" y1="${y(value)}" y2="${y(value)}" style="stroke:${LEVEL_COLORS[level.index]}" stroke-dasharray="6 6" opacity=".52"/>`;
  }
  for (const day of [0, 15, 30, 45, 60, 75, 90, 105, 120]) {
    svg += `<text class="chart-label" text-anchor="middle" x="${x(day)}" y="${HEIGHT - 12}">${day === 0 ? 'Dia 0' : day}</text>`;
    if (day > 0 && day < 120 && day % 30 === 0) svg += `<line class="chart-grid vertical" x1="${x(day)}" x2="${x(day)}" y1="${TOP}" y2="${HEIGHT - BOTTOM}"/>`;
  }
  const path = rows => rows.map((row, i) => `${i ? (metric === 'levelIndex' ? `H${x(row.day)}V` : 'L') : 'M'}${metric === 'levelIndex' && i ? y(row[metric]) : `${x(row.day)},${y(row[metric])}`}`).join(' ');
  for (const scenario of series) {
    const d = path(results[scenario.id].ideal);
    if (metric !== 'levelIndex') svg += `<path d="${d} L${x(120)},${HEIGHT - BOTTOM} L${x(0)},${HEIGHT - BOTTOM}Z" fill="${scenario.color}" opacity="0.025"/>`;
    svg += `<path d="${d}" fill="none" stroke="${scenario.color}" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`;
    if (view.showAbsences) svg += `<path d="${path(results[scenario.id].actual)}" fill="none" stroke="${scenario.color}" stroke-width="2" stroke-dasharray="5 5" opacity="0.85" vector-effect="non-scaling-stroke"/>`;
  }
  svg += `<line id="chart-cursor" y1="${TOP}" y2="${HEIGHT - BOTTOM}" stroke="#ffffff60" stroke-dasharray="4 4" visibility="hidden"/><rect id="chart-hit" x="${LEFT}" y="${TOP}" width="${WIDTH - LEFT - RIGHT}" height="${HEIGHT - TOP - BOTTOM}" fill="transparent"/></svg>`;
  return `<div class="chart-wrap">${svg}<div class="chart-tooltip" id="chart-tooltip" hidden></div></div>`;
}
export function bindChart(results, view) {
  const svg = document.querySelector('#season-chart'), hit = document.querySelector('#chart-hit');
  if (!svg || !hit) return;
  const tooltip = document.querySelector('#chart-tooltip'), cursor = document.querySelector('#chart-cursor');
  hit.addEventListener('pointermove', event => {
    const box = svg.getBoundingClientRect(), svgX = (event.clientX - box.left) / box.width * WIDTH;
    const day = Math.max(0, Math.min(120, Math.round((svgX - LEFT) / (WIDTH - LEFT - RIGHT) * 120)));
    const x = LEFT + day / 120 * (WIDTH - LEFT - RIGHT);
    cursor.setAttribute('x1', x); cursor.setAttribute('x2', x); cursor.setAttribute('visibility', 'visible');
    const number = value => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value);
    tooltip.innerHTML = `<strong>Dia ${day}</strong><div class="tooltip-head"><span>Rotina</span><span>Sem faltas</span>${view.showAbsences ? '<span>Com faltas</span>' : ''}</div>` + SCENARIOS.filter(s => view.visible[s.id]).map(s => {
      const ideal = results[s.id].ideal[day], actual = results[s.id].actual[day];
      const value = row => escapeText(view.metric === 'levelIndex' ? row.level : number(row[view.metric]));
      return `<div class="tooltip-row"><span style="color:${s.color}">${s.name}</span><span>${value(ideal)}</span>${view.showAbsences ? `<span>${value(actual)}</span>` : ''}</div>`;
    }).join('');
    tooltip.hidden = false; tooltip.style.left = `${Math.min(67, Math.max(1, (event.clientX - box.left) / box.width * 100 - 18))}%`; tooltip.style.top = '14px';
  });
  hit.addEventListener('pointerleave', () => { tooltip.hidden = true; cursor.setAttribute('visibility', 'hidden'); });
}
