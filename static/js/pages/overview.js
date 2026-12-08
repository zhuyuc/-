/* js/pages/overview.js — Quiet Terminal v2 | split from app.js [(512, 578)] */
function renderOverview(portfolio) {
  const summary = portfolio?.summary || portfolio || {};
  const holdings = state.holdings;
  const total = Number(summary.total_value ?? holdings.reduce((sum, item) => sum + Number(item.market_value || item.value || 0), 0));
  const realizedMap = portfolio?.realized || {};
  const realized = Object.values(realizedMap).reduce((sum, value) => sum + Number(value || 0), 0);
  const unrealized = Number(summary.unrealized_pnl ?? holdings.reduce((sum, item) => sum + Number(item.unrealized_pnl || item.floating_pnl || 0), 0));
  const byCurrency = {};
  holdings.forEach(item => { const currency = item.currency || (item.market === 'hk' ? 'HKD' : 'CNY'); byCurrency[currency] = (byCurrency[currency] || 0) + Number(item.market_value ?? item.value ?? 0); });
  const pnlByCurrency = {};
  holdings.forEach(item => { const currency = item.currency || (item.market === 'hk' ? 'HKD' : 'CNY'); const entry = pnlByCurrency[currency] ||= { realized: 0, unrealized: 0 }; entry.unrealized += Number(item.unrealized_pnl ?? item.floating_pnl ?? 0); });
  Object.entries(realizedMap).forEach(([currency, value]) => { (pnlByCurrency[currency] ||= { realized: 0, unrealized: 0 }).realized = Number(value || 0); });
  const pnlEntries = Object.entries(pnlByCurrency);
  const setPnl = (el, key, totalValue) => { if (pnlEntries.length > 1) { el.className = 'multi'; el.innerHTML = pnlEntries.map(([currency, entry]) => `<span class="${pnlClass(entry[key])}">${signedMoney(entry[key], currency)}</span>`).join(''); } else { el.className = pnlClass(totalValue); el.textContent = signedMoney(totalValue, pnlEntries[0]?.[0] || 'CNY'); } };
  setPnl($('#realized-pnl'), 'realized', realized);
  setPnl($('#unrealized-pnl'), 'unrealized', unrealized);
  ['CNY', 'HKD'].forEach(currency => {
    const key = currency === 'CNY' ? 'cny' : 'hkd';
    const value = Number(byCurrency[currency] || 0);
    const pnl = Number(pnlByCurrency[currency]?.unrealized || 0);
    const cash = Number(state.cash?.[currency] || 0);
    const totalEl = $(`#hero-${key}-total`);
    if (totalEl) totalEl.textContent = state.cashInitialized ? money(value + cash, currency) : '--';
    const valueEl = $(`#hero-${key}-value`);
    if (valueEl) valueEl.textContent = money(value, currency);
    const pnlEl = $(`#hero-${key}-pnl`);
    if (pnlEl) { pnlEl.textContent = signedMoney(pnl, currency); pnlEl.className = pnlClass(pnl); }
    const cashEl = $(`#hero-${key}-cash`);
    if (cashEl) { cashEl.textContent = state.cashInitialized ? money(cash, currency) : '--'; cashEl.className = state.cashInitialized && cash < 0 ? 'cash-negative' : ''; }
  });
  $('#realized-note').textContent = realized !== 0 || state.trades.some(trade => trade.side === 'sell') ? '已扣除交易费用' : '暂无卖出记录，减仓成交后结算';
  $('#holding-count').textContent = number(holdings.length, 0);
  const groups = { CNY: [], HKD: [] };
  holdings.forEach(item => { const currency = item.currency || (item.market === 'hk' ? 'HKD' : 'CNY'); (groups[currency] ||= []).push(item); });
  const html = Object.entries(groups).filter(([, items]) => items.length).map(([currency, items]) => {
    const value = items.reduce((sum, item) => sum + Number(item.market_value ?? item.value ?? 0), 0);
    return `<div class="currency-group"><div class="currency-head"><strong>${currency === 'CNY' ? '人民币持仓' : '港币持仓'}</strong><span>持仓金额 ${money(value, currency)}</span></div><div class="table-scroll"><table class="holding-table"><thead><tr><th>股票</th><th>数量</th><th>持仓成本</th><th>最后价格</th><th>持仓金额</th><th>浮动盈亏</th><th>已实现盈亏</th><th>累计收益率</th><th>操作</th></tr></thead><tbody>${items.map(item => holdingRow(item, currency)).join('')}</tbody></table></div></div>`;
  }).join('');
  $('#holdings-container').innerHTML = html || '<div class="empty-state">还没有持仓，记录第一笔交易后会显示在这里。<button class="primary empty-trade" type="button">记录第一笔交易</button></div>';
  const emptyTrade = $('#holdings-container .empty-trade');
  if (emptyTrade) emptyTrade.addEventListener('click', () => navigate('trade'));
  syncHoldingSelection();
  $$('.holding-link').forEach(button => button.addEventListener('click', () => selectChartSecurity(button.dataset.id, button.dataset.name, button.dataset.code, button.dataset.currency)));
  $$('.row-tplan').forEach(button => button.addEventListener('click', () => openTplanModal({ direction: 'buy_first', holding: { security_id: button.dataset.tid, name: button.dataset.name, code: button.dataset.code, exchange: button.dataset.exchange, currency: button.dataset.currency, quantity: button.dataset.qty, average_cost: button.dataset.cost } })));
  $$('.row-trade').forEach(button => button.addEventListener('click', () => gotoTradeWithSecurity(button.dataset)));
  const held = holdings.map(item => ({ id: item.security_id ?? item.id, name: item.name || item.security_name || item.symbol || '-', code: item.code || item.symbol_code || item.ticker || '-', currency: item.currency || (item.market === 'hk' ? 'HKD' : 'CNY'), value: Number(item.market_value ?? item.value ?? 0) }));
  if (!held.length) { state.chartSecurity = null; state.chartPrices = []; $('#chart-title').textContent = ''; $('#chart-cost').textContent = ''; $('#chart-latest').textContent = ''; drawChart(); return; }
  const active = state.chartSecurity && held.find(item => item.id === state.chartSecurity.id);
  if (!active) { const pick = held.reduce((a, b) => (b.value > a.value ? b : a)); selectChartSecurity(pick.id, pick.name, pick.code, pick.currency); }
  if (active) {
    const holding = holdings.find(item => String(item.security_id ?? item.id) === String(state.chartSecurity.id));
    syncChartHoldingMeta(holding, holding?.currency || state.chartSecurity.currency);
    if (isActivePage('overview')) drawChart();
  }
  if (isActivePage('board')) showBoard();
}

function holdingRow(item, currency) {
  const id = item.security_id ?? item.id;
  const name = item.name || item.security_name || item.symbol || '-';
  const code = item.code || item.symbol_code || item.ticker || '-';
  const qty = item.quantity ?? item.remaining_quantity ?? 0;
  const cost = item.cost ?? item.cost_price ?? item.average_cost ?? 0;
  const price = item.last_price ?? item.price ?? null;
  const value = item.market_value ?? item.value ?? Number(qty) * Number(price || 0);
  const pnl = item.unrealized_pnl ?? item.floating_pnl ?? (Number(value) - Number(qty) * Number(cost));
  const costTotal = Number(qty) * Number(cost);
  const invested = Number(item.invested_cost ?? costTotal);
  const totalPnl = Number(item.total_pnl ?? 0);
  const realized = Number(item.realized_pnl ?? 0);
  const pct = invested > 0 ? (totalPnl / invested) * 100 : 0;
  const pctText = invested > 0 ? `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%` : '--';
  const selected = state.chartSecurity && String(state.chartSecurity.id) === String(id);
  return `<tr data-sid="${escapeAttr(id)}"${selected ? ' class="sel"' : ''}><td><button class="holding-link" data-id="${escapeAttr(id)}" data-name="${escapeAttr(name)}" data-code="${escapeAttr(code)}" data-currency="${currency}"><span class="stock-name">${escapeHtml(name)}</span><span class="stock-code">${escapeHtml(code)} · ${escapeHtml(item.exchange ? exchangeLabel(item.exchange) : (currency === 'HKD' ? '港交所' : 'A 股'))}</span></button></td><td>${number(qty, 4)}</td><td>${money(cost, currency)}</td><td>${priceMoney(price, currency)}${priceBadge(item)}</td><td>${money(value, currency)}</td><td class="${pnlClass(pnl)}">${signedMoney(pnl, currency)}</td><td class="${pnlClass(realized)}">${signedMoney(realized, currency)}</td><td class="${invested > 0 ? pnlClass(totalPnl) : 'muted'}">${pctText}</td><td><div class="holding-ops"><button class="text-action row-trade" data-trade-id="${escapeAttr(id)}" data-name="${escapeAttr(name)}" data-code="${escapeAttr(code)}" data-currency="${currency}" data-exchange="${escapeAttr(item.exchange || '')}" data-market="${escapeAttr(item.market || '')}">买卖</button><button class="text-action row-tplan" data-tid="${escapeAttr(id)}" data-qty="${escapeAttr(qty)}" data-cost="${escapeAttr(cost)}" data-name="${escapeAttr(name)}" data-code="${escapeAttr(code)}" data-currency="${currency}" data-exchange="${escapeAttr(item.exchange || '')}">做T</button></div></td></tr>`;
}

function syncHoldingSelection() {
  const id = state.chartSecurity?.id;
  $$('#holdings-container tr[data-sid]').forEach(row => row.classList.toggle('sel', String(row.dataset.sid) === String(id)));
}

