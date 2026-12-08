/* js/pages/trade.js — Quiet Terminal v2 | split from app.js [(579, 774), (1120, 1330), (1956, 1987), (2660, 2675)] */
function searchSecurities(query) {
  return searchSecuritiesInto({ listSel: '#security-results', market: () => state.market, heldOnly: () => state.side === 'sell', onPick: selectSecurity }, query);
}

function heldQuantity(securityId) {
  const holding = (state.holdings || []).find(item => (item.security_id ?? item.id) === securityId);
  return holding ? Number(holding.quantity ?? 0) : 0;
}

function syncSellQtyLimit() {
  const input = $('#trade-quantity');
  const held = state.side === 'sell' && state.selectedSecurity ? heldQuantity(state.selectedSecurity.security_id ?? state.selectedSecurity.id) : 0;
  if (state.side === 'sell' && held > 0) input.setAttribute('max', String(held)); else input.removeAttribute('max');
}

function setTradeSide(side) {
  state.side = side;
  $('#trade-side').value = side;
  $$('#trade-form .direction').forEach(item => {
    item.classList.remove('active', 'buy', 'sell');
    if (item.dataset.side === side) item.classList.add('active', side);
  });
  syncSellQtyLimit();
  renderFeePreview();
}

function syncSellAvailability() {
  const sellButton = $('#trade-form .direction[data-side="sell"]');
  if (!sellButton) return;
  const security = state.selectedSecurity;
  const held = security ? heldQuantity(security.security_id ?? security.id) : 0;
  const disabled = Boolean(security) && held <= 0;
  sellButton.disabled = disabled;
  sellButton.setAttribute('aria-disabled', disabled ? 'true' : 'false');
  sellButton.title = disabled ? '该股票当前没有持仓，不能卖出' : '';
  if (disabled && state.side === 'sell') setTradeSide('buy');
}

function selectSecurity(security) {
  const securityId = security.id ?? security.security_id ?? '';
  if (state.side === 'sell' && heldQuantity(securityId) <= 0) { toast('该股票当前没有持仓，不能卖出', true); return; }
  state.selectedSecurity = security;
  $('#security-id').value = security.id ?? security.security_id ?? '';
  $('#trade-currency').textContent = currencyLabel(renderSecurityChip('#selected-security', security, clearSecurity));
  $('#security-search').classList.add('hidden');
  $('#security-search').value = '';
  const held = heldQuantity(securityId);
  const chipMeta = $('#selected-security small');
  if (chipMeta && held > 0) chipMeta.textContent = `${chipMeta.textContent} · 可卖 ${number(held, 4)} 股`;
  hideSecurityList('#security-results');
  syncSellQtyLimit();
  syncSellAvailability();
  renderFeePreview();
}
function clearSecurity() {
  state.selectedSecurity = null;
  $('#security-id').value = '';
  $('#selected-security').classList.add('hidden');
  $('#selected-security').innerHTML = '';
  $('#trade-currency').textContent = '人民币';
  $('#security-search').classList.remove('hidden');
  $('#security-search').value = '';
  hideSecurityList('#security-results');
  $('#trade-quantity').removeAttribute('max');
  $('#trade-held-hint').textContent = '股';
  syncSellAvailability();
  renderFeePreview();
}
function gotoTradeWithSecurity(dataset) {
  navigate('trade');
  selectSecurity({ security_id: dataset.tradeId, id: dataset.tradeId, name: dataset.name, code: dataset.code, exchange: dataset.exchange, currency: dataset.currency, market: dataset.market });
}

const comboControllers = new Map();

function securityCurrency(security) { return security.currency || ((security.market || '').toUpperCase() === 'HK' ? 'HKD' : 'CNY'); }

function securityChipMeta(security) {
  const raw = security.last_price;
  const price = raw == null || raw === '' ? null : Number(raw);
  const currency = securityCurrency(security);
  return `<div><strong>${escapeHtml(security.name || security.security_name || security.symbol || '')}</strong><small>${escapeHtml(security.code || security.symbol_code || security.ticker || '')} · ${escapeHtml(exchangeLabel(security.exchange))}${price ? ` · 最新 ${priceMoney(price, currency)}` : ''}</small></div>`;
}

function renderSecurityChip(chipSel, security, onClear) {
  const chip = $(chipSel);
  chip.classList.remove('hidden');
  chip.innerHTML = `${securityChipMeta(security)}<button type="button" class="text-action" data-clear-security>更换</button>`;
  $('[data-clear-security]', chip).addEventListener('click', () => { onClear(); openComboByChip(chipSel); });
  return securityCurrency(security);
}

function hideSecurityList(listSel) { const list = $(listSel); list.classList.add('hidden'); list.innerHTML = ''; }

async function searchSecuritiesInto(cfg, query) {
  const keyword = (query || '').trim();
  const list = $(cfg.listSel);
  if (!keyword) { hideSecurityList(cfg.listSel); return; }
  comboControllers.get(cfg.listSel)?.abort();
  const controller = new AbortController();
  comboControllers.set(cfg.listSel, controller);
  const { signal } = controller;
  list.classList.remove('hidden');
  list.innerHTML = '<div class="muted center">搜索中…</div>';
  try {
    const market = cfg.market();
    let data = await request(`/api/securities?q=${encodeURIComponent(keyword)}&market=${encodeURIComponent(market)}`, { signal });
    let rows = asArray(data, ['securities', 'items', 'results']);
    if (!rows.length) data = await request('/api/securities/refresh', { method: 'POST', body: { q: keyword, market }, signal });
    if (signal.aborted) return;
    rows = asArray(data, ['securities', 'items', 'results']);
    const visible = cfg.heldOnly() ? rows.filter(security => heldQuantity(security.security_id ?? security.id) > 0) : rows;
    list.innerHTML = visible.length ? visible.map(securityRowHtml).join('') : `<div class="muted center">${rows.length ? '当前持仓中没有匹配的股票' : '没有匹配的股票'}</div>`;
    bindSecurityResults(list, cfg.onPick);
  } catch (error) {
    if (signal.aborted || error.name === 'AbortError') return;
    list.innerHTML = `<div class="muted center">${escapeHtml(error.message)}</div>`;
  }
}

function securityRowHtml(security) {
  const currency = security.currency || (security.market === 'hk' ? 'HKD' : 'CNY');
  const price = security.last_price == null || security.last_price === '' ? null : Number(security.last_price);
  return `<button class="security-result" data-security='${escapeAttr(JSON.stringify(security))}'><span><strong>${escapeHtml(security.name || security.security_name || security.symbol)}</strong><small>${escapeHtml(security.code || security.symbol_code || security.ticker || '')}</small></span><em>${escapeHtml(exchangeLabel(security.exchange))} · ${escapeHtml(currencyLabel(currency))}${price ? ` · 最新 ${money(price, currency)}` : ''}</em></button>`;
}

function bindSecurityResults(list, onPick) { $$('.security-result[data-security]', list).forEach(button => button.addEventListener('click', () => onPick(JSON.parse(button.dataset.security)))); }

const comboOpeners = new Map();

function securityHoldingRowHtml(item) {
  return `<button class="security-result" data-holding="${escapeAttr(JSON.stringify(item))}"><span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.code)}</small></span><em>持仓 ${number(Number(item.quantity), 4)}</em></button>`;
}

async function renderSecurityDropdown(list, heldOnly) {
  list.classList.remove('hidden');
  const holdings = state.holdings || [];
  let known = [];
  if (!heldOnly) {
    try {
      const data = await request('/api/trades');
      const seen = new Set();
      known = asArray(data, ['trades', 'items']).filter(trade => {
        const id = trade.security_id;
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      }).map(trade => ({ security_id: trade.security_id, name: trade.name, code: trade.code, exchange: trade.exchange, currency: trade.currency, market: trade.market }));
    } catch { known = []; }
  }
  const heldIds = new Set(holdings.map(item => item.security_id ?? item.id));
  const html = holdings.map(securityHoldingRowHtml).join('') + known.filter(item => !heldIds.has(item.security_id ?? item.id)).map(securityRowHtml).join('');
  list.innerHTML = html || '<div class="muted center">没有可选股票，输入代码或名称搜索</div>';
}

function bindSecurityDropdown(list, onHolding, onSecurity) {
  list.querySelectorAll('[data-holding]').forEach(button => button.addEventListener('click', () => onHolding(JSON.parse(button.dataset.holding))));
  bindSecurityResults(list, onSecurity);
}

function bindSecurityCombo(cfg) {
  const input = $(cfg.inputSel), list = $(cfg.listSel);
  const open = () => { renderSecurityDropdown(list, cfg.heldOnly()).then(() => bindSecurityDropdown(list, cfg.onHolding, cfg.onSecurity)); };
  comboOpeners.set(cfg.chipSel, open);
  const maybeOpen = () => { if (!cfg.getState() && !input.value.trim()) open(); };
  input.addEventListener('focus', maybeOpen);
  input.addEventListener('click', maybeOpen);
  input.addEventListener('input', () => { window.clearTimeout(open.timer); const value = input.value.trim(); open.timer = window.setTimeout(() => { if (!value) open(); else cfg.search(value); }, 220); });
  input.addEventListener('keydown', event => { if (event.key === 'Escape' && !list.classList.contains('hidden')) { event.stopPropagation(); list.classList.add('hidden'); } });
}

function openComboByChip(chipSel) { const open = comboOpeners.get(chipSel); if (open) open(); }

let historyDropdownRequestId = 0;

function pickHistoryFilter(item) {
  $('#history-filter').value = item.name || '';
  $('#history-results').classList.add('hidden');
  state.historyPage = 0;
  renderTrades();
}

function openHistoryDropdown(keyword) {
  const requestId = ++historyDropdownRequestId;
  const list = $('#history-results');
  renderSecurityDropdown(list, false).then(() => {
    if (requestId !== historyDropdownRequestId) return;
    bindSecurityDropdown(list, pickHistoryFilter, pickHistoryFilter);
    const q = (keyword || '').trim().toLowerCase();
    if (!q) return;
    let visible = 0;
    list.querySelectorAll('.security-result').forEach(row => { const match = row.textContent.toLowerCase().includes(q); row.classList.toggle('hidden', !match); if (match) visible++; });
    if (!visible) list.innerHTML = '<div class="muted center">没有匹配的股票</div>';
  });
}

function renderFeePreview() {
  const security = state.selectedSecurity;
  const side = state.side;
  const sideBadge = $('#preview-side');
  if (sideBadge) { sideBadge.textContent = side === 'buy' ? '买入' : '卖出'; sideBadge.className = `preview-badge ${side}`; }
  const stockBox = $('#preview-stock');
  const funds = $('#fee-preview');
  const payEl = $('#preview-pay');
  const afterEl = $('#preview-after');
  const costEl = $('#preview-cost');
  const hint = $('#trade-held-hint');
  if (hint) {
    if (side === 'sell' && security) hint.textContent = `可卖 ${number(heldQuantity(security.security_id ?? security.id), 4)} 股`;
    else if (side === 'buy' && security) {
      const cashCurrency = security.currency || ((security.market || '').toUpperCase() === 'HK' ? 'HKD' : 'CNY');
      hint.textContent = `可用 ${money(Number(state.cash?.[cashCurrency] || 0), cashCurrency)}`;
    } else hint.textContent = '股';
  }
  if (!security) {
    state.tradeFeeTotal = 0;
    if (stockBox) stockBox.innerHTML = '<strong class="muted">尚未选择股票</strong><small>选择后显示成交金额与费用</small>';
    if (funds) funds.innerHTML = '<div class="fee-line"><span>成交金额</span><span>--</span></div><div class="fee-line total"><span>费用合计</span><span>--</span></div>';
    if (payEl) payEl.textContent = '--';
    if (afterEl) { afterEl.textContent = '--'; afterEl.className = ''; }
    if (costEl) costEl.textContent = '--';
    return;
  }
  const price = Number($('#trade-price')?.value || 0);
  const qty = Number($('#trade-quantity')?.value || 0);
  const amount = price > 0 && qty > 0 ? Math.round(price * qty * 100) / 100 : 0;
  const market = security.market === 'hk' || security.market === 'HK' || security.currency === 'HKD' ? 'hk' : 'a';
  const currency = security.currency || (market === 'hk' ? 'HKD' : 'CNY');
  const qtyText = qty > 0 ? `${number(qty, 4)} 股` : null;
  const priceText = price > 0 ? `@ ${priceMoney(price, currency)}` : null;
  const meta = [security.exchange ? exchangeLabel(security.exchange) : null, qtyText && priceText ? `${qtyText} ${priceText}` : (qtyText || priceText)].filter(Boolean).join(' · ');
  if (stockBox) stockBox.innerHTML = `<strong>${escapeHtml(security.name || security.security_name || '')} ${escapeHtml(security.code || '')}</strong><small>${escapeHtml(meta || '待填写数量与单价')}</small>`;
  if (!amount) {
    state.tradeFeeTotal = 0;
    if (funds) funds.innerHTML = '<div class="fee-line"><span>成交金额</span><span>--</span></div><div class="fee-line total"><span>费用合计</span><span>--</span></div>';
    if (payEl) payEl.textContent = '--';
    if (afterEl) { afterEl.textContent = '--'; afterEl.className = ''; }
    if (costEl) costEl.textContent = '--';
    return;
  }
  const feeMarket = market === 'hk' ? 'HK' : ({ SSE: 'SH', SZSE: 'SZ', BSE: 'BSE' }[security.exchange] || security.fee_market);
  const loadedRules = state.feeRules[market] || [];
  const wantMarket = feeMarket && loadedRules.some(rule => rule.market === feeMarket) ? feeMarket : (market === 'a' ? 'SH' : feeMarket);
  const rules = loadedRules.filter(rule => rule.enabled !== 0 && (!wantMarket || rule.market === wantMarket) && (!rule.side || rule.side === side));
  const group = market === 'hk' ? 'HK' : 'A';
  const tradeDate = $('#trade-date')?.value || '';
  if (tradeDate) ensureFeeUsage(group, tradeDate);
  const usage = state.feeUsage[group];
  const waiverLimit = Number(state.feeWaiverLimits?.[market] ?? usage?.limit ?? 0);
  const monthlyUsed = usage && usage.date === tradeDate ? Number(usage.used) : 0;
  const withinQuota = waiverLimit <= 0 || monthlyUsed < waiverLimit;
  let total = 0;
  const lines = rules.map(rule => {
    let fee = 0; let note = '';
    const quotaApplies = !rule.included && !['zero', 'none', 'included'].includes(rule.calc_type || rule.type);
    if (rule.waived) {
      if (withinQuota) {
        fee = 0;
        if (quotaApplies && waiverLimit > 0 && monthlyUsed + amount > waiverLimit) note = '跨线交易免收';
      } else {
        fee = calculateRuleFee(rule, amount);
        if (quotaApplies && fee > 0) note = '超出月额度';
      }
    } else {
      fee = calculateRuleFee(rule, amount);
    }
    total += fee;
    return { name: rule.name || rule.fee_name || '费用', fee, note };
  });
  state.tradeFeeTotal = total;
  if (funds) funds.innerHTML = `<div class="fee-line amount"><span>成交金额</span><span>${money(amount, currency)}</span></div>${lines.map(line => `<div class="fee-line"><span>${escapeHtml(line.name)}${line.note ? ` <small class="fee-note">${line.note}</small>` : ''}</span><span>${money(line.fee, currency)}</span></div>`).join('')}<div class="fee-line total"><span>费用合计</span><span>${money(total, currency)}</span></div>`;
  if (payEl) payEl.textContent = side === 'buy' ? `-${absMoney(amount + total, currency)}` : `+${absMoney(amount - total, currency)}`;
  const available = Number(state.cash?.[currency] || 0);
  const afterCash = side === 'buy' ? available - (amount + total) : available + (amount - total);
  const insufficient = side === 'buy' && afterCash < 0;
  if (afterEl) { afterEl.textContent = `${money(afterCash, currency)}${insufficient ? ' · 可用金额不足' : ''}`; afterEl.className = insufficient ? 'cash-negative' : ''; }
  const holding = (state.holdings || []).find(item => String(item.security_id ?? item.id) === String(security.security_id ?? security.id));
  const heldQty = Number(holding?.quantity || 0);
  const heldCost = Number(holding?.average_cost || 0);
  let afterCost = null;
  if (side === 'buy') {
    const nextQty = heldQty + qty;
    if (nextQty > 0) afterCost = (heldQty * heldCost + amount + total) / nextQty;
  } else {
    const nextQty = heldQty - qty;
    if (nextQty > 0) {
      if (state.costMethod === 'fifo') {
        let left = qty; let allocated = 0;
        for (const lot of holding?.lots || []) {
          const lotQty = Number(lot.quantity || 0);
          const take = Math.min(left, lotQty);
          if (take > 0) { allocated += take * (Number(lot.cost || 0) / lotQty); left -= take; }
          if (left <= 0) break;
        }
        afterCost = left > 0 ? null : (Number(holding?.remaining_cost || 0) - allocated) / nextQty;
      } else if (state.costMethod === 'diluted') {
        afterCost = (heldQty * heldCost - (amount - total)) / nextQty;
      } else {
        afterCost = heldCost;
      }
    }
  }
  if (costEl) {
    const beforeText = holding && heldQty > 0 ? money(heldCost, currency) : '无持仓';
    const afterText = afterCost == null ? (side === 'sell' && heldQty > 0 && qty === heldQty ? '已清仓' : '--') : money(afterCost, currency);
    costEl.textContent = `${beforeText} → ${afterText}`;
  }
}

function ensureFeeUsage(group, date) {
  if (!date) return;
  const keyName = group === 'HK' ? 'hk' : 'a';
  if (!(Number(state.feeWaiverLimits?.[keyName] || 0) > 0)) return;
  if (state.feeUsage[group]?.date === date) return;
  const key = `${group}:${date}`;
  if (state.feeUsagePromises[key]) return;
  state.feeUsagePromises[key] = request(`/api/fees/usage?market=${encodeURIComponent(group)}&date=${encodeURIComponent(date)}`)
    .then(data => {
      state.feeUsage[group] = {
        date, limit: Number(data.limit || 0), used: Number(data.used || 0),
        yearTrades: Number(data.year_trades || 0), yearRequired: Number(data.year_required || 0),
      };
      state.feeWaiverLimits[keyName] = Number(data.limit || 0);
      if (state.selectedSecurity) renderFeePreview();
    })
    .catch(() => {})
    .finally(() => { delete state.feeUsagePromises[key]; });
}

function calculateRuleFee(rule, amount) {
  const type = rule.calc_type || rule.type || (Number(rule.rate) ? 'ratio' : 'fixed');
  if (rule.included || type === 'included' || type === 'zero' || type === 'none') return 0;
  let fee;
  if (type === 'fixed') {
    fee = Number(rule.fixed_amount ?? rule.amount ?? rule.value ?? 0);
  } else {
    fee = amount * Number(rule.rate ?? rule.value ?? 0);
    const minimum = Number(rule.min_fee ?? 0);
    const maximum = Number(rule.max_fee ?? 0);
    if ((type === 'ratio_min' || type === 'ratio_min_max') && minimum > fee) fee = minimum;
    if ((type === 'ratio_max' || type === 'ratio_min_max') && maximum > 0 && fee > maximum) fee = maximum;
    fee = roundFeeClient(fee, rule.rounding);
  }
  return Math.max(0, fee);
}

function roundFeeClient(fee, rounding) {
  if (rounding === 'none' || rounding === 'raw') return fee;
  if (rounding === 'ceil_unit' || rounding === 'ceil_dollar') return Math.ceil(fee);
  if (rounding === 'floor' || rounding === 'floor_cent') return Math.floor(fee * 100) / 100;
  if (rounding === 'ceil' || rounding === 'ceil_cent' || rounding === 'integer_up') return Math.ceil(fee * 100) / 100;
  return Math.round(fee * 100) / 100;
}

function feeLineDetail(line) {
  if (line.status === 'included') return '已包含在佣金中';
  const legacy = /^(ratio|fixed|zero|included)\(/.exec(line.formula || '');
  if (legacy) {
    if (legacy[1] === 'zero' || line.calc_type === 'zero') return '未收取';
    return `按保存时费率计算 · 基数 ${number(Number(line.base_amount ?? 0), 3)}`;
  }
  if (line.status === 'not_charged' || line.calc_type === 'zero') return '未收取';
  return line.formula || '';
}

function feeSnapshotHtml(trade, currency) {
  const lines = trade.fee_details || [];
  if (!lines.length) return '<div class="muted">这笔交易保存时没有费用明细</div>';
  const rows = lines.map(line => {
    const amount = Number(line.amount ?? 0);
    const detail = amount === 0 ? '未收取' : feeLineDetail(line);
    return `<div class="fee-line"><span>${escapeHtml(line.name)}<small>${escapeHtml(detail)}</small></span><span>${money(amount, currency)}</span></div>`;
  }).join('');
  const total = lines.reduce((sum, line) => sum + Number(line.amount ?? 0), 0);
  return `${rows}<div class="fee-line total"><span>合计</span><span>${money(total, currency)}</span></div>`;
}

function syncRangeTabs() { $$('.range').forEach(button => button.classList.toggle('active', button.dataset.range === state.range)); }

function syncWatchPills() {
  $$('#watch-markets .market-pill').forEach(button => button.classList.toggle('active', button.dataset.wmarket === state.watchMarket));
  $$('#watch-status .market-pill').forEach(button => button.classList.toggle('active', button.dataset.wstatus === state.watchStatus));
}

function tradesUrl(offset, limit = state.tradesPage.limit) { return `/api/trades?limit=${limit}&offset=${offset}`; }

async function loadHistory() {
  const data = await request('/api/trades?limit=500&offset=0');
  state.historyTrades = asArray(data, ['trades', 'items']);
  state.historyTotal = Number(data.total ?? state.historyTrades.length);
  renderTrades();
}

function historyNetText(trade, currency) {
  const amount = Number(trade.gross_amount ?? trade.amount ?? 0);
  const fee = Number(trade.total_fee ?? trade.fee_total ?? trade.fee ?? 0);
  return trade.side === 'sell' ? `+${absMoney(amount - fee, currency)}` : `-${absMoney(amount + fee, currency)}`;
}

function renderTrades() {
  const filter = ($('#history-filter')?.value || '').trim().toLowerCase();
  const side = state.historySide || '';
  const all = state.historyTrades || [];
  const rows = all.filter(trade => {
    const text = `${trade.name || trade.security_name || ''} ${trade.code || trade.symbol_code || ''}`.toLowerCase();
    return (!filter || text.includes(filter)) && (!side || trade.side === side);
  });
  const size = state.historyPageSize;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  state.historyPage = Math.min(Math.max(state.historyPage, 0), pages - 1);
  const pageRows = rows.slice(state.historyPage * size, state.historyPage * size + size);
  const filtered = !!(filter || side);
  const emptyText = filtered ? '没有符合当前筛选的成交。' : '还没有交易记录，先在记录交易页录入第一笔。';
  $('#trades-body').innerHTML = pageRows.length ? pageRows.map(trade => {
    const currency = trade.currency || (trade.market === 'hk' ? 'HKD' : 'CNY');
    const amount = Number(trade.gross_amount ?? trade.amount ?? 0);
    const fee = Number(trade.total_fee ?? trade.fee_total ?? trade.fee ?? 0);
    const unit = trade.unit_price ? Number(trade.unit_price) : (Number(trade.quantity) ? amount / Number(trade.quantity) : 0);
    const details = trade.fee_details || [];
    const expanded = state.expandedFees.has(String(trade.id));
    const toggle = details.length ? `<button type="button" class="text-action compact history-fee-toggle" data-fee-id="${escapeAttr(trade.id)}" aria-expanded="${expanded}">${expanded ? '收起' : '明细'}</button>` : '';
    const exchange = trade.exchange ? ` · ${escapeHtml(exchangeLabel(trade.exchange))}` : '';
    const recorded = trade.created_at ? formatDateTime(trade.created_at) : (trade.trade_date || trade.date || '-');
    const tradeDate = trade.trade_date || trade.date || '';
    const dateCell = `${escapeHtml(recorded)}${tradeDate && tradeDate !== recorded.slice(0, 10) ? `<small class="history-date-sub">成交日 ${escapeHtml(tradeDate)}</small>` : ''}`;
    const row = `<tr class="history-row"><td>${dateCell}</td><td class="history-stock"><strong>${escapeHtml(trade.name || trade.security_name || '-')}</strong><small>${escapeHtml(trade.code || trade.symbol_code || '')}${exchange}</small></td><td><span class="history-side ${trade.side === 'sell' ? 'sell' : 'buy'}">${trade.side === 'sell' ? '卖出' : '买入'}</span></td><td>${number(trade.quantity, 4)}</td><td>${priceMoney(unit, currency)}</td><td>${money(amount, currency)}</td><td>${money(fee, currency)}${toggle}</td><td>${historyNetText(trade, currency)}</td><td>${formatMarketCap(trade.market_cap, currency)}</td><td><button class="text-action danger history-void" type="button" data-id="${escapeAttr(trade.id)}" aria-label="作废这笔交易">作废</button></td></tr>`;
    if (!expanded) return row;
    const total = details.reduce((sum, line) => sum + Number(line.amount ?? 0), 0);
    const cells = details.map(line => {
      const feeAmount = Number(line.amount ?? 0);
      const detail = feeAmount === 0 ? '未收取' : feeLineDetail(line);
      return `<div class="history-fee-cell"><span>${escapeHtml(line.name)}</span><small>${escapeHtml(detail)}</small><strong>${money(feeAmount, currency)}</strong></div>`;
    }).join('');
    return row + `<tr class="history-fee-row"><td colspan="10"><div class="history-fee-box"><div class="history-fee-grid">${cells}<div class="history-fee-cell total"><span>合计</span><small>${details.length} 项费用</small><strong>${money(total, currency)}</strong></div></div></div></td></tr>`;
  }).join('') : `<tr><td colspan="10" class="history-empty">${emptyText}</td></tr>`;
  $('#history-count').textContent = filtered ? `筛选出 ${rows.length} 笔 / 共 ${all.length} 笔` : `共 ${all.length} 笔成交`;
  $('#history-page-info').textContent = pageRows.length ? `第 ${state.historyPage + 1} / ${pages} 页` : '';
  $('#history-prev').disabled = state.historyPage <= 0 || !pageRows.length;
  $('#history-next').disabled = state.historyPage >= pages - 1 || !pageRows.length;
  $$('#trades-body .history-void').forEach(button => button.addEventListener('click', () => deleteTrade(button.dataset.id)));
  $$('#trades-body .history-fee-toggle').forEach(button => button.addEventListener('click', () => {
    const id = String(button.dataset.feeId);
    if (state.expandedFees.has(id)) state.expandedFees.delete(id); else state.expandedFees.add(id);
    renderTrades();
  }));
}

function feeConfigKey(rule) {
  const isRate = ['rate', 'ratio', 'ratio_min', 'ratio_min_max'].includes(rule.calc_type) || rule.type === 'rate' || rule.type === 'ratio';
  return JSON.stringify([rule.calc_type, rule.type, isRate ? rule.rate : (rule.fixed_amount ?? rule.amount), rule.min_fee ?? rule.minimum, rule.max_fee ?? rule.maximum, rule.rounding, !!rule.included, !!rule.waived]);
}

function mergeFeeSides(rows) {
  const byName = new Map();
  for (const rule of rows) {
    const name = rule.name || rule.fee_name || '未命名费用';
    if (!byName.has(name)) byName.set(name, { name, configs: {} });
    byName.get(name).configs[rule.side === 'sell' ? 'sell' : 'buy'] = rule;
  }
  const out = [];
  for (const entry of byName.values()) {
    const { buy, sell } = entry.configs;
    if (buy && sell && feeConfigKey(buy) === feeConfigKey(sell)) out.push({ name: entry.name, sides: ['buy', 'sell'], both: true, rep: buy, configs: { buy, sell } });
    else { if (buy) out.push({ name: entry.name, sides: ['buy'], both: false, rep: buy, configs: { buy } }); if (sell) out.push({ name: entry.name, sides: ['sell'], both: false, rep: sell, configs: { sell } }); }
  }
  return out;
}

async function submitTrade(event) {
  event.preventDefault();
  const formEl = event.currentTarget;
  const form = new FormData(formEl);
  const quantityRaw = form.get('quantity'); const priceRaw = form.get('unit_price');
  const price = Number(priceRaw); const quantity = Number(quantityRaw);
  const body = { security_id: form.get('security_id'), side: form.get('side'), quantity, unit_price: price, gross_amount: roundHalfUp3(price * quantity), trade_date: form.get('trade_date') };
  const held = state.selectedSecurity ? heldQuantity(state.selectedSecurity.security_id ?? state.selectedSecurity.id) : 0;
  const quantityError = positiveError(quantityRaw, '成交数量') || (body.side === 'sell' && quantity > held ? `卖出数量不能超过可卖 ${number(held, 4)}` : '');
  if (!applyValidation([
    [$('#trade-quantity'), quantityError],
    [$('#trade-price'), positiveError(priceRaw, '成交单价')],
    [$('#trade-date'), form.get('trade_date') ? '' : '请选择成交日期'],
  ])) return;
  if (!state.selectedSecurity || !body.security_id) { toast('请先选择股票', true); $('#security-search').focus(); return; }
  if (body.side === 'sell' && held <= 0) { toast('该股票当前没有持仓，不能卖出', true); return; }
  if (body.side === 'buy') {
    const currency = state.selectedSecurity.currency === 'HKD' ? 'HKD' : 'CNY';
    if (body.gross_amount + Number(state.tradeFeeTotal || 0) > Number(state.cash?.[currency] || 0)) { toast('可用金额不足，请先入金', true); return; }
  }
  try {
    const result = await request('/api/trades', { method: 'POST', body });
    toast('交易已保存');
    state.feeUsage = {}; state.feeUsagePromises = {};
    formEl.reset(); $('#trade-date').value = today; $('#trade-side').value = 'buy'; state.side = 'buy'; $$('.direction').forEach(button => button.classList.toggle('active', button.dataset.side === 'buy')); clearSecurity();
    invalidateBoard();
    invalidateWatch();
    await loadDashboard();
    navigate('overview');
    if (result?.plan_candidates?.length) openPlanLinkModal(result.plan_candidates);
  } catch (error) { toast(error.message, true); }
}

async function deleteTrade(id) { if (!await confirmDialog('作废后这笔交易不再计入持仓与盈亏，原始记录保留。确认作废？', '作废交易')) return; try { await request(`/api/trades/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('交易已作废'); state.feeUsage = {}; state.feeUsagePromises = {}; invalidateBoard(); invalidateWatch(); await loadDashboard(); if (!$('#history-modal').classList.contains('hidden')) await loadHistory(); } catch (error) { toast(error.message, true); } }

async function openHistory() {
  state.historyPage = 0;
  state.historySide = '';
  state.expandedFees = new Set();
  $('#history-filter').value = '';
  $('#history-results').classList.add('hidden');
  $$('#history-side-tabs button').forEach(button => button.classList.toggle('active', button.dataset.hside === ''));
  $('#trades-body').innerHTML = '<tr><td colspan="10" class="history-empty">正在加载交易…</td></tr>';
  $('#history-count').textContent = '正在加载…';
  $('#history-page-info').textContent = '';
  $('#history-prev').disabled = true;
  $('#history-next').disabled = true;
  openModal('#history-modal');
  try { await loadHistory(); } catch (error) { toast(error.message, true); $('#trades-body').innerHTML = `<tr><td colspan="10" class="history-empty">${escapeHtml(error.message)}</td></tr>`; $('#history-count').textContent = '加载失败'; }
}
function closeHistory() { closeModal('#history-modal'); }
