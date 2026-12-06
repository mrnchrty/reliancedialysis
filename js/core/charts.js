// Dependency-free inline SVG charts. All values come from live Supabase RPCs.
import { esc, emptyState } from './dom.js';

export const PALETTE = ['#0a4fa0', '#d62828', '#2477d6', '#b7791f', '#16875a', '#6366f1', '#64748b'];

function niceMax(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

export function lineChart({ labels = [], series = [], height = 230, emptyMessage = 'No values were recorded for this period.' }) {
  if (!labels.length || !series.length || series.every((s) => !s.values?.length)) return emptyState('No chart data', emptyMessage);
  const width = 720;
  const pad = { left: 46, right: 18, top: 18, bottom: 38 };
  const chartW = width - pad.left - pad.right;
  const chartH = height - pad.top - pad.bottom;
  const allValues = series.flatMap((s) => s.values.map(Number)).filter(Number.isFinite);
  const max = niceMax(Math.max(...allValues, 0));
  const pointsFor = (values) => values.map((v, i) => {
    const x = pad.left + (labels.length === 1 ? chartW / 2 : (i / (labels.length - 1)) * chartW);
    const y = pad.top + chartH - (Number(v || 0) / max) * chartH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const grid = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const y = pad.top + chartH - ratio * chartH;
    return `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#E3EAF3" stroke-width="1"/><text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" class="chart-label">${Math.round(ratio * max)}</text>`;
  }).join('');
  const xLabels = labels.map((label, i) => {
    const x = pad.left + (labels.length === 1 ? chartW / 2 : (i / (labels.length - 1)) * chartW);
    return `<text x="${x}" y="${height - 10}" text-anchor="middle" class="chart-label">${esc(String(label).slice(0, 10))}</text>`;
  }).join('');
  const lines = series.map((s, index) => {
    const color = s.color || PALETTE[index % PALETTE.length];
    const points = pointsFor(s.values);
    const markers = points.split(' ').filter(Boolean).map((point) => {
      const [x, y] = point.split(',');
      return `<circle cx="${x}" cy="${y}" r="3.5" fill="${color}"/>`;
    }).join('');
    return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>${markers}`;
  }).join('');
  const legend = `<div class="chart-legend">${series.map((s, i) => `<span><i style="background:${s.color || PALETTE[i % PALETTE.length]}"></i>${esc(s.name)}</span>`).join('')}</div>`;
  return `<div class="chart"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Line chart">${grid}${lines}${xLabels}</svg>${legend}</div>`;
}

export function barChart({ labels = [], values = [], color = PALETTE[0], height = 230, showValues = false, valueSuffix = '', emptyMessage = 'No values were recorded for this period.' }) {
  if (!labels.length || !values.length) return emptyState('No chart data', emptyMessage);
  const width = 720;
  const pad = { left: 46, right: 18, top: 18, bottom: 44 };
  const chartW = width - pad.left - pad.right;
  const chartH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(...values.map(Number), 0));
  const barWidth = Math.min(42, (chartW / values.length) * 0.6);
  const grid = [0, 0.5, 1].map((ratio) => {
    const y = pad.top + chartH - ratio * chartH;
    return `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#E3EAF3"/><text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" class="chart-label">${Math.round(ratio * max)}</text>`;
  }).join('');
  const bars = values.map((value, i) => {
    const x = pad.left + (i + 0.5) * (chartW / values.length) - barWidth / 2;
    const h = (Number(value || 0) / max) * chartH;
    const y = pad.top + chartH - h;
    return `<rect x="${x}" y="${y}" width="${barWidth}" height="${Math.max(h, 0)}" rx="3" fill="${color}"><title>${esc(labels[i])}: ${esc(value)}</title></rect>${showValues ? `<text x="${x + barWidth / 2}" y="${Math.max(y - 5, 12)}" text-anchor="middle" class="chart-label">${esc(value)}${esc(valueSuffix)}</text>` : ''}<text x="${x + barWidth / 2}" y="${height - 14}" text-anchor="middle" class="chart-label">${esc(String(labels[i]).slice(0, 10))}</text>`;
  }).join('');
  return `<div class="chart"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Bar chart">${grid}${bars}</svg></div>`;
}

export function horizontalBars({ items = [], emptyMessage = 'No values were recorded for this period.' }) {
  if (!items.length) return emptyState('No chart data', emptyMessage);
  const max = niceMax(Math.max(...items.map((i) => Number(i.value || 0)), 0));
  return `<div class="hbar-chart">${items.map((item, index) => {
    const pct = Math.round((Number(item.value || 0) / max) * 100);
    return `<div class="hbar-row"><span class="hbar-label" title="${esc(item.label)}">${esc(item.label)}</span><div class="hbar-track"><div class="hbar-fill" style="width:${pct}%;background:${item.color || PALETTE[index % PALETTE.length]}"></div></div><strong>${esc(item.value ?? 0)}</strong></div>`;
  }).join('')}</div>`;
}

export function donutChart({ items = [], emptyMessage = 'No values were recorded for this period.' }) {
  const filtered = items.filter((i) => Number(i.value || 0) > 0);
  if (!filtered.length) return emptyState('No chart data', emptyMessage);
  const total = filtered.reduce((sum, i) => sum + Number(i.value || 0), 0);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const circles = filtered.map((item, index) => {
    const fraction = Number(item.value || 0) / total;
    const length = fraction * circumference;
    const circle = `<circle cx="80" cy="80" r="${radius}" fill="none" stroke="${item.color || PALETTE[index % PALETTE.length]}" stroke-width="24" stroke-dasharray="${length.toFixed(2)} ${(circumference - length).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 80 80)"><title>${esc(item.label)}: ${esc(item.value)}</title></circle>`;
    offset += length;
    return circle;
  }).join('');
  return `<div class="donut-wrap"><svg viewBox="0 0 160 160" class="donut" role="img" aria-label="Status distribution"><circle cx="80" cy="80" r="${radius}" fill="none" stroke="#EDF2F7" stroke-width="24"/>${circles}<text x="80" y="77" text-anchor="middle" class="donut-total">${esc(total)}</text><text x="80" y="96" text-anchor="middle" class="chart-label">records</text></svg>
    <ul class="donut-legend">${filtered.map((item, index) => `<li><i style="background:${item.color || PALETTE[index % PALETTE.length]}"></i><span>${esc(item.label)}</span><strong>${esc(item.value)}</strong></li>`).join('')}</ul></div>`;
}

export function chartCard({ title, subtitle = '', body, footnote = '', className = '' }) {
  return `<section class="card chart-card ${esc(className)}"><div class="card-header"><div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div></div>${body}${footnote ? `<p class="chart-footnote">${esc(footnote)}</p>` : ''}</section>`;
}

// Grouped bars for comparable, non-negative counts sharing a category axis.
export function groupedBarChart({ labels = [], series = [] }) {
  if (!labels.length || !series.length) return '';
  const width = 720, height = 250, left = 50, top = 24, bottom = 42;
  const graphW = width - left - 14, graphH = height - top - bottom;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values.map(Number)).filter(Number.isFinite)));
  const groupW = graphW / labels.length, barW = Math.min(32, groupW * .72 / series.length);
  const grid = [0, .25, .5, .75, 1].map((r) => {
    const y = top + graphH * (1-r);
    return `<line x1="${left}" y1="${y}" x2="${width-14}" y2="${y}" stroke="#e3eaf3"/><text x="${left-8}" y="${y+4}" text-anchor="end" class="chart-label">${Math.round(max*r)}</text>`;
  }).join('');
  const bars = labels.map((label, i) => {
    const center = left + (i + .5) * groupW;
    return series.map((s, j) => {
      const n = Math.max(0, Number(s.values[i]) || 0), h = n/max*graphH;
      const x = center + (j - series.length / 2) * barW, y = top + graphH-h;
      return `<rect x="${x}" y="${y}" width="${Math.max(barW-2, 1)}" height="${h}" rx="3" fill="${esc(s.color || PALETTE[j % PALETTE.length])}"><title>${esc(label)} · ${esc(s.name)}: ${esc(n)}</title></rect><text x="${x + barW / 2}" y="${Math.max(y - 4, 11)}" text-anchor="middle" class="chart-label">${esc(n)}</text>`;
    }).join('') + `<text x="${center}" y="${height-12}" text-anchor="middle" class="chart-label">${esc(String(label).slice(0, 10))}</text>`;
  }).join('');
  return `<div class="chart"><div class="chart-legend">${series.map((s, i) => `<span><i style="background:${esc(s.color || PALETTE[i % PALETTE.length])}"></i>${esc(s.name)}</span>`).join('')}</div><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Grouped bar chart">${grid}${bars}</svg></div>`;
}

// Filled pie for mutually exclusive outcomes. Zero-count categories stay in the legend.
export function pieChart({ items = [] }) {
  const valid = items.filter((item) => Number.isFinite(Number(item.value)) && Number(item.value) >= 0);
  const total = valid.reduce((sum, item) => sum + Number(item.value), 0);
  if (!total) return '';
  const radius = 35, circumference = 2 * Math.PI * radius;
  let offset = 0;
  const slices = valid.map((item, index) => {
    const length = Number(item.value) / total * circumference;
    const slice = `<circle cx="80" cy="80" r="${radius}" fill="none" stroke="${esc(item.color || PALETTE[index % PALETTE.length])}" stroke-width="70" stroke-dasharray="${length.toFixed(3)} ${(circumference - length).toFixed(3)}" stroke-dashoffset="${(-offset).toFixed(3)}" transform="rotate(-90 80 80)"><title>${esc(item.label)}: ${esc(item.value)}</title></circle>`;
    offset += length;
    return slice;
  }).join('');
  return `<div class="donut-wrap"><svg viewBox="0 0 160 160" class="donut" role="img" aria-label="Appointment outcome distribution">${slices}</svg><ul class="donut-legend">${valid.map((item, i) => `<li><i style="background:${esc(item.color || PALETTE[i % PALETTE.length])}"></i><span>${esc(item.label)}</span><strong>${esc(item.value)} (${esc(Math.round(Number(item.value) / total * 1000) / 10)}%)</strong></li>`).join('')}</ul></div>`;
}
