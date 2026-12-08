/* js/pages/board.js — Quiet Terminal v2 | split from app.js [(1461, 1567)] */
function fetchBoard(range = state.boardRange) {
  if (state.boardPromises[range]) return state.boardPromises[range];
  const version = state.boardVersion;
  const p = request(`/api/board?range=${encodeURIComponent(range)}`)
    .then(data => {
      if (version !== state.boardVersion) return data;
      state.boardCache[range] = data;
      if (range === state.boardRange) { state.board = data; state.boardAt = Date.now(); }
      return data;
    })
    .finally(() => { if (state.boardPromises[range] === p) delete state.boardPromises[range]; });
  state.boardPromises[range] = p;
  return p;
}

async function loadBoard() {
  const wrap = $('#board-cards');
  if (!state.board) wrap.innerHTML = skeletonBoardCards(2, 3);
  state.boardVersion++;
  state.boardPromises = {};
  try {
    await fetchBoard(state.boardRange);
    renderBoard();
  } catch (error) {
    wrap.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  }
}

function showBoard() {
  if (!state.board) {
    const pending = state.boardPromises[state.boardRange];
    if (pending) {
      const wrap = $('#board-cards');
      wrap.innerHTML = skeletonBoardCards(2, 3);
      pending.then(() => { if (isActivePage('board')) renderBoard(); }).catch(() => loadBoard());
    } else {
      loadBoard();
    }
    return;
  }
  renderBoard();
  if (Date.now() - state.boardAt > MENU_CACHE_TTL) {
    fetchBoard(state.boardRange).then(() => { if (isActivePage('board')) renderBoard(); }).catch(() => {});
  }
}

async function ensureBoardRange(range) {
  if (!state.boardCache[range]) state.boardCache[range] = await request(`/api/board?range=${encodeURIComponent(range)}`);
  return state.boardCache[range];
}

function mergedBoardCard(baseCard) {
  const range = state.boardCardRange[baseCard.security_id] || state.boardRange;
  const payload = state.boardCache[range];
  const ranged = payload ? (payload.cards || []).find(item => item.security_id === baseCard.security_id) : null;
  return Object.assign({}, baseCard, ranged ? { series: ranged.series, marks: ranged.marks, range_change: ranged.range_change } : {}, { range });
}

function renderBoard() {
  const data = state.board;
  if (!data) return;
  const totals = data.totals || {};
  $('#board-totals').innerHTML = Object.entries(totals).map(([currency, bucket]) => {
    const floating = Number(bucket.unrealized ?? 0);
    return `<div class="board-sum-card"><div class="board-sum-cur">${currencyLabel(currency)} <em>${escapeHtml(currency)}</em></div><div class="board-sum-grid">` + [
      `<div class="board-sum-cell"><span>累计投入</span><strong>${money(bucket.invested ?? 0, currency)}</strong></div>`,
      `<div class="board-sum-cell"><span>浮动盈亏</span><strong class="${pnlClass(floating)}">${signedMoney(floating, currency)}</strong></div>`,
      `<div class="board-sum-cell"><span>总费用</span><strong>${money(bucket.fees ?? 0, currency)}</strong></div>`,
    ].join('') + '</div></div>';
  }).join('');
  const cards = data.cards || [];
  const emptyBoard = '<div class="empty-state">还没有成交记录，记录第一笔交易后这里会显示每只股票的盈亏与趋势。<button class="primary empty-trade" type="button">记录第一笔交易</button></div>';
  $('#board-cards').innerHTML = cards.length ? cards.map(base => boardCardHtml(mergedBoardCard(base))).join('') : emptyBoard;
  const emptyTrade = $('#board-cards .empty-trade');
  if (emptyTrade) emptyTrade.addEventListener('click', () => navigate('trade'));
  state.boardGeom = {};
  $$('#board-cards .board-card').forEach(article => {
    const card = cards.find(item => item.security_id === article.dataset.sid);
    if (card) bindBoardCard(article, mergedBoardCard(card));
  });
}

function bindBoardCard(article, card) {
  const canvas = article.querySelector('.board-chart');
  if (!canvas) return;
  drawBoardChart(canvas, card);
  canvas.addEventListener('mousemove', event => boardChartHover(canvas, card, event));
  canvas.addEventListener('mouseleave', () => { const geom = state.boardGeom[card.security_id]; if (geom) { geom.hover = null; geom.hoverMarks = null; } canvas.parentElement.querySelector('.chart-tip').classList.add('hidden'); drawBoardChart(canvas, card); });
  article.querySelectorAll('.board-card-ranges .board-range').forEach(button => button.addEventListener('click', async () => {
    const range = button.dataset.brange;
    if (state.boardCardRange[card.security_id] === range) return;
    state.boardCardRange[card.security_id] = range;
    try {
      await ensureBoardRange(range);
      const merged = mergedBoardCard(card);
      const temp = document.createElement('div');
      temp.innerHTML = boardCardHtml(merged);
      const next = temp.firstElementChild;
      article.replaceWith(next);
      bindBoardCard(next, merged);
    } catch (error) { toast(error.message, true); }
  }));
}

function renderBoardCharts() {
  const cards = state.board?.cards || [];
  $$('#board-cards .board-chart').forEach(canvas => {
    const base = cards.find(item => item.security_id === canvas.dataset.sid);
    if (base) drawBoardChart(canvas, mergedBoardCard(base));
  });
}

function signedPct(value) { const n = Number(value); return `${n > 0 ? '+' : ''}${n.toFixed(2)}%`; }

const BOARD_RANGE_LABELS = { month: '本月', '3m': '3 个月', '6m': '半年', '1y': '1 年', all: '全部' };
const EXCHANGE_LABELS = { SSE: '沪市', SZSE: '深市', BSE: '北交所', HKEX: '港交所' };
function exchangeLabel(value) { return EXCHANGE_LABELS[value] || value || ''; }
const CURRENCY_LABELS = { CNY: '人民币', HKD: '港币' };
function currencyLabel(value) { return CURRENCY_LABELS[value] || value || ''; }
const WATCH_STATUS_LABELS = { watching: '关注中', bought: '已建仓', reached: '已到目标价' };
const COST_METHOD_LABELS = { moving_average: '移动加权平均', fifo: '先进先出（FIFO）', diluted: '摊薄成本' };

function boardCardHtml(card) {
  const currency = card.currency || 'CNY';
  const floating = Number(card.unrealized ?? 0);
  const invested = Number(card.invested ?? 0);
  const ratio = invested > 0 ? floating / invested * 100 : null;
  const cardRange = card.range || state.boardRange;
  const rangeLabel = BOARD_RANGE_LABELS[cardRange] || '区间';
  const metrics = [
    ['累计投入', money(Number(card.invested ?? 0), currency), ''],
    ['已实现盈亏', signedMoney(Number(card.realized ?? 0), currency), pnlClass(Number(card.realized ?? 0))],
    [`${rangeLabel}涨跌`, card.range_change == null ? '--' : signedPct(Number(card.range_change)), card.range_change == null ? '' : pnlClass(Number(card.range_change))],
  ];
  const moreMetrics = [
    ['总市值', formatMarketCap(card.market_cap, currency), ''],
    ['累计费用', money(Number(card.fees ?? 0), currency), ''],
  ];
  const ranges = Object.entries(BOARD_RANGE_LABELS).map(([value, label]) => `<button class="board-range${value === cardRange ? ' active' : ''}" data-brange="${value}">${label}</button>`).join('');
  return `<article class="board-card" data-sid="${escapeAttr(card.security_id)}"><div class="board-card-head"><div class="board-card-id"><div class="board-name-row"><strong class="board-name">${escapeHtml(card.name)}</strong><span class="board-badge ${card.status}">${card.status === 'held' ? '持仓' : '已清仓'}</span></div><small class="board-code">${escapeHtml(card.code)}${card.exchange ? ` · ${escapeHtml(exchangeLabel(card.exchange))}` : ''}${priceBadge(card)}</small></div><div class="board-card-pnl ${pnlClass(floating)}"><strong>${signedMoney(floating, currency)}</strong>${ratio == null ? '' : `<small>${signedPct(ratio)}</small>`}</div></div><div class="board-metrics">${metrics.map(([label, value, klass]) => `<div><span>${label}</span><strong class="${klass}">${value}</strong></div>`).join('')}</div><details class="board-more"><summary>更多指标</summary><div class="board-more-grid">${moreMetrics.map(([label, value, klass]) => `<div><span>${label}</span><strong class="${klass}">${value}</strong></div>`).join('')}</div></details><div class="board-chart-head"><div class="range-tabs board-card-ranges">${ranges}</div></div><div class="board-chart-wrap"><canvas class="board-chart" role="img" aria-label="${escapeAttr(card.name)} ${escapeAttr(BOARD_RANGE_LABELS[card.range || state.boardRange] || '')}盈亏走势折线图，含买卖标记" data-sid="${escapeAttr(card.security_id)}"></canvas><div class="chart-tip hidden"></div>${(card.series || []).length < 2 ? '<div class="chart-empty">区间内无价格数据</div>' : ''}</div></article>`;
}

