/* js/components/charts.js — Quiet Terminal v2 | split from app.js [(1355, 1460), (1568, 1684)] */
function rangeCutoff(range) {
  const now = new Date(); const pad = n => String(n).padStart(2, '0'); const local = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (range === 'month') return local(new Date(now.getFullYear(), now.getMonth(), 1));
  const months = { '3m': 3, '6m': 6, '1y': 12 }[range];
  if (!months) return null;
  const head = new Date(now.getFullYear(), now.getMonth() - months, 1);
  const lastDay = new Date(head.getFullYear(), head.getMonth() + 1, 0).getDate();
  return local(new Date(head.getFullYear(), head.getMonth(), Math.min(now.getDate(), lastDay)));
}

function syncChartHoldingMeta(holding, currency) {
  $('#chart-cost').textContent = holding ? `成本 ${money(Number(holding.average_cost), currency)}` : '';
  $('#chart-latest').innerHTML = holding ? `最新 ${priceMoney(Number(holding.last_price), currency)}${priceBadge(holding)}` : '';
}

async function selectChartSecurity(id, name, code, currency) {
  state.chartSecurity = { id, name, code, currency };
  $('#chart-tip').classList.add('hidden');
  $('#chart-title').textContent = `${name} ${code}`;
  const holding = (state.holdings || []).find(item => String(item.security_id ?? item.id) === String(id));
  syncChartHoldingMeta(holding, currency);
  syncHoldingSelection();
  try {
    const data = await request(`/api/prices?security_id=${encodeURIComponent(id)}&range=${encodeURIComponent(state.range)}`);
    const cutoff = rangeCutoff(state.range);
    state.chartPrices = asArray(data, ['prices', 'items', 'data']).filter(point => !cutoff || (point.price_date || '') >= cutoff);
    drawChart();
  } catch (error) { state.chartPrices = []; drawChart(); toast(error.message, true); }
}

function monotoneTangents(xs, ys) {
  const n = ys.length;
  const slopes = [];
  for (let i = 0; i < n - 1; i++) slopes[i] = (ys[i + 1] - ys[i]) / ((xs[i + 1] - xs[i]) || 1);
  const tangents = new Array(n);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];
  for (let i = 1; i < n - 1; i++) tangents[i] = slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (slopes[i] === 0) { tangents[i] = 0; tangents[i + 1] = 0; continue; }
    const a = tangents[i] / slopes[i]; const b = tangents[i + 1] / slopes[i];
    const radius = a * a + b * b;
    if (radius > 9) { const scale = 3 / Math.sqrt(radius); tangents[i] = scale * a * slopes[i]; tangents[i + 1] = scale * b * slopes[i]; }
  }
  return tangents;
}

function traceMonotone(ctx, pts) {
  const xs = pts.map(point => point[0]); const ys = pts.map(point => point[1]);
  const tangents = monotoneTangents(xs, ys);
  ctx.beginPath();
  ctx.moveTo(xs[0], ys[0]);
  for (let i = 0; i < pts.length - 1; i++) {
    const step = xs[i + 1] - xs[i];
    ctx.bezierCurveTo(xs[i] + step / 3, ys[i] + tangents[i] * step / 3, xs[i + 1] - step / 3, ys[i + 1] - tangents[i + 1] * step / 3, xs[i + 1], ys[i + 1]);
  }
}

function updateChartLabel() {
  const canvas = $('#price-chart');
  if (!canvas) return;
  const range = BOARD_RANGE_LABELS[state.range] || '';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', state.chartSecurity ? `${state.chartSecurity.name} ${range}收盘价走势折线图` : '暂无持仓走势折线图');
}

function overviewChartCard() {
  const security = state.chartSecurity;
  const currency = security?.currency || 'CNY';
  const series = (state.chartPrices || [])
    .map(point => ({ d: String(point.price_date || ''), p: Number(point.price ?? point.close) }))
    .filter(point => Number.isFinite(point.p));
  const holding = (state.holdings || []).find(item => String(item.security_id ?? item.id) === String(security?.id));
  const cost = Number(holding?.average_cost);
  const cutoff = rangeCutoff(state.range);
  const marks = (state.trades || [])
    .filter(trade => String(trade.security_id) === String(security?.id))
    .filter(trade => !cutoff || String(trade.trade_date || '') >= cutoff)
    .map(trade => ({
      date: trade.trade_date,
      side: trade.side,
      unit_price: trade.unit_price ?? (Number(trade.quantity) ? Number(trade.gross_amount) / Number(trade.quantity) : null),
      quantity: trade.quantity,
      fee: trade.fee_total,
    }))
    .filter(mark => mark.date && Number.isFinite(Number(mark.unit_price)));
  return { security_id: `overview-${security?.id ?? 'none'}`, currency, series, marks, cost_line: Number.isFinite(cost) ? cost : null, cost_label: '成本' };
}

function overviewChartOptions() {
  const wrap = $('#price-chart').parentElement;
  const style = getComputedStyle(wrap);
  return { height: Math.max(160, Math.round(wrap.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom))) };
}

function drawChart() {
  updateChartLabel();
  const canvas = $('#price-chart');
  const empty = $('#chart-empty');
  const card = overviewChartCard();
  if (card.series.length < 2) {
    state.boardGeom[card.security_id] = null;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    empty.textContent = state.chartSecurity ? (card.series.length ? '该区间价格点不足' : '该区间暂无价格数据') : '当前没有持仓';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  drawBoardChart(canvas, card, overviewChartOptions());
}

function drawBoardChart(canvas, card, options = {}) {
  const wrap = canvas.parentElement;
  const rect = wrap.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(280, Math.round(canvas.getBoundingClientRect().width || (rect.width - 16)));
  const height = options.height || 150;
  const costLabel = options.costLabel || card.cost_label || '成本';
  canvas.width = width * ratio; canvas.height = height * ratio;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const rawSeries = (card.series || []).filter(point => Number.isFinite(Number(point.p)));
  const marks = (card.marks || []).filter(mark => Number.isFinite(Number(mark.unit_price)));
  if (rawSeries.length < 2) { state.boardGeom[card.security_id] = null; return; }
  const maxPoints = Math.max(80, Math.floor((width - 60) / 2));
  let series = rawSeries;
  if (rawSeries.length > maxPoints) {
    const step = (rawSeries.length - 1) / (maxPoints - 1);
    series = [];
    for (let i = 0; i < maxPoints - 1; i++) series.push(rawSeries[Math.round(i * step)]);
    series.push(rawSeries[rawSeries.length - 1]);
  }
  const rootStyle = getComputedStyle(document.documentElement);
  const token = name => rootStyle.getPropertyValue(name).trim();
  const prices = series.map(point => Number(point.p));
  const cost = card.cost_line == null ? null : Number(card.cost_line);
  const min = Math.min(...prices); const max = Math.max(...prices);
  const pad = Math.max((max - min) * 0.08, max * 0.001, 0.01);
  const low = min - pad; const high = max + pad;
  const costVisible = cost != null && Number.isFinite(cost);
  const costPinned = !costVisible ? null : cost < low ? 'bottom' : cost > high ? 'top' : null;
  const top = 22; const right = 12; const bottom = 26;
  const plotBottom = height - bottom;
  ctx.font = `400 11px ${token('--font-sans')}`;
  const ticks = [0, 1, 2].map(i => money(high - (high - low) * i / 2, card.currency));
  const left = Math.max(40, Math.ceil(Math.max(...ticks.map(label => ctx.measureText(label).width))) + 12);
  const x = index => left + (width - left - right) * (index / (series.length - 1));
  const y = value => top + (plotBottom - top) * (1 - (value - low) / (high - low));
  const xByDate = dateValue => {
    let index = series.findIndex(point => point.d >= dateValue);
    if (index < 0) index = series.length - 1;
    return x(index);
  };
  const geom = state.boardGeom[card.security_id] || (state.boardGeom[card.security_id] = {});
  geom.series = series; geom.marks = marks; geom.currency = card.currency; geom.width = width; geom.height = height; geom.left = left; geom.right = right;
  geom.low = low; geom.high = high; geom.cost = cost; geom.costPinned = costPinned;
  geom.points = prices.map((value, index) => [x(index), y(value)]);
  geom.markPoints = marks.map(mark => {
    const rawY = y(Number(mark.unit_price));
    const pinned = rawY < top ? 'top' : rawY > plotBottom ? 'bottom' : null;
    return { mark, px: xByDate(mark.date), py: pinned === 'top' ? top + 9 : pinned === 'bottom' ? plotBottom - 9 : rawY, pinned };
  });
  ctx.strokeStyle = token('--line'); ctx.lineWidth = 1; ctx.fillStyle = token('--muted-2'); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.setLineDash([2, 4]);
  for (let i = 0; i < 3; i++) { const yy = top + (plotBottom - top) * i / 2; ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(width - right, yy); ctx.stroke(); ctx.fillText(ticks[i], left - 6, yy); }
  ctx.setLineDash([]);
  const lineColor = token('--teal');
  traceMonotone(ctx, geom.points);
  ctx.lineTo(x(series.length - 1), plotBottom); ctx.lineTo(x(0), plotBottom); ctx.closePath();
  ctx.globalAlpha = 0.12; ctx.fillStyle = lineColor; ctx.fill(); ctx.globalAlpha = 1;
  if (costVisible && !costPinned) {
    ctx.save(); ctx.strokeStyle = token('--muted-2'); ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(left, y(cost)); ctx.lineTo(width - right, y(cost)); ctx.stroke(); ctx.restore();
  }
  traceMonotone(ctx, geom.points); ctx.strokeStyle = lineColor; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `400 10px ${token('--font-sans')}`;
  geom.markPoints.forEach(({ mark, px, py }) => {
    const color = mark.side === 'buy' ? token('--up') : token('--down');
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
    ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.fillText(mark.side === 'buy' ? 'B' : 'S', px, py + 0.5);
  });
  ctx.font = `400 11px ${token('--font-sans')}`;
  if (costVisible) {
    const arrow = costPinned === 'top' ? ' ↑' : costPinned === 'bottom' ? ' ↓' : '';
    const costText = `${money(cost, card.currency)} ${costLabel}${arrow}`;
    const costY = costPinned === 'top' ? top + 8 : costPinned === 'bottom' ? plotBottom - 8 : Math.min(Math.max(y(cost) - 9, top + 8), plotBottom - 8);
    ctx.fillStyle = token('--panel'); ctx.fillRect(left + 3, costY - 8, ctx.measureText(costText).width + 10, 16);
    ctx.fillStyle = token('--muted-2'); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(costText, left + 8, costY);
  }
  ctx.fillStyle = token('--muted-2'); ctx.textBaseline = 'top';
  const labelIndexes = [...new Set([0, Math.floor((series.length - 1) / 2), series.length - 1])];
  labelIndexes.forEach((index, slot) => {
    const label = String(series[index].d || '').slice(5);
    if (!label) return;
    ctx.textAlign = slot === 0 ? 'left' : (slot === labelIndexes.length - 1 ? 'right' : 'center');
    ctx.fillText(label, x(index), plotBottom + 6);
  });
  if (geom.hover != null && geom.points[geom.hover]) {
    const [hx, hy] = geom.points[geom.hover];
    ctx.save(); ctx.strokeStyle = token('--border-strong'); ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hx, top); ctx.lineTo(hx, height - bottom); ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.arc(hx, hy, 3.5, 0, Math.PI * 2); ctx.fillStyle = lineColor; ctx.fill();
  }
  (geom.hoverMarks || []).forEach(index => {
    const point = geom.markPoints[index];
    if (point) { ctx.beginPath(); ctx.arc(point.px, point.py, 11, 0, Math.PI * 2); ctx.strokeStyle = token('--ink'); ctx.lineWidth = 1.5; ctx.stroke(); }
  });
}

function boardChartHover(canvas, card, event, options = {}) {
  const geom = state.boardGeom[card.security_id];
  if (!geom || !geom.points || geom.points.length < 2) return;
  const rect = canvas.getBoundingClientRect();
  const mx = event.clientX - rect.left;
  const plot = Math.max(geom.width - geom.left - geom.right, 1);
  const seriesIndex = Math.min(geom.series.length - 1, Math.max(0, Math.round((mx - geom.left) / plot * (geom.series.length - 1))));
  const anchorX = geom.points[seriesIndex][0]; const anchorY = geom.points[seriesIndex][1];
  // 同一 x 位置可能同时有收盘点与多笔买卖标记，悬浮时全部列出
  const markIndexes = geom.markPoints.map((point, index) => (Math.abs(point.px - anchorX) < 0.5 ? index : -1)).filter(index => index >= 0);
  const changed = geom.hover !== seriesIndex || (geom.hoverMarks || []).join() !== markIndexes.join();
  geom.hover = seriesIndex;
  geom.hoverMarks = markIndexes;
  const tip = canvas.parentElement.querySelector('.chart-tip');
  const offX = canvas.offsetLeft; const offY = canvas.offsetTop;
  const point = geom.series[seriesIndex];
  const lines = [`${point.d}　收盘 ${money(Number(point.p), geom.currency)}`];
  markIndexes.forEach(index => {
    const { mark } = geom.markPoints[index];
    const datePrefix = mark.date && mark.date !== point.d ? `${mark.date}　` : '';
    lines.push(`${datePrefix}${mark.side === 'buy' ? '买入' : '卖出'} ${number(mark.quantity, 4)} 股 @ ${priceMoney(Number(mark.unit_price), geom.currency)} · 费用 ${money(Number(mark.fee ?? 0), geom.currency)}`);
  });
  tip.innerHTML = lines.map(line => `<div>${escapeHtml(line)}</div>`).join('');
  tip.classList.remove('hidden');
  tip.classList.remove('below');
  tip.style.top = `${anchorY + offY}px`;
  const wrapWidth = canvas.parentElement.clientWidth;
  const tipWidth = tip.offsetWidth;
  const half = tipWidth / 2; const margin = 8;
  const minCenter = half + margin;
  const maxCenter = Math.max(minCenter, wrapWidth - half - margin);
  tip.style.left = `${Math.min(Math.max(anchorX + offX, minCenter), maxCenter)}px`;
  const wrapTop = canvas.parentElement.getBoundingClientRect().top;
  if (tip.getBoundingClientRect().top < wrapTop + 4) tip.classList.add('below');
  if (changed) drawBoardChart(canvas, card, options);
}

