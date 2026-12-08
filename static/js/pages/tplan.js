/* js/pages/tplan.js — Quiet Terminal v2 | split from app.js [(1988, 2539)] */
const TDIR_LABELS = { buy_first: '先买后卖', sell_first: '先卖后买' };

function searchTplanSecurities(query) {
  return searchSecuritiesInto({ listSel: '#tplan-security-results', market: () => 'all', heldOnly: () => true, onPick: selectTplanSecurity }, query);
}

function pickTplanHolding(item) {
  selectTplanSecurity({ security_id: item.security_id, name: item.name, code: item.code, exchange: item.exchange, currency: item.currency, market: item.market });
  $('#tplan-quantity').value = item.quantity;
  $('#tplan-known-price').value = item.average_cost;
  updateTplanAmount();
}

function selectTplanSecurity(security) {
  if (heldQuantity(security.security_id ?? security.id) <= 0) { toast('该股票当前没有持仓，不能做T', true); return; }
  state.tplanSecurity = security;
  $('#tplan-currency').textContent = currencyLabel(renderSecurityChip('#tplan-selected-security', security, clearTplanSecurity));
  $('#tplan-security-search').classList.add('hidden');
  $('#tplan-security-search').value = '';
  const holding = (state.holdings || []).find(item => String(item.security_id ?? item.id) === String(security.security_id ?? security.id));
  const meta = $('#tplan-selected-security small');
  if (meta && holding) meta.textContent = `${meta.textContent} · 持仓 ${number(Number(holding.quantity), 4)} 股 · 成本 ${money(Number(holding.average_cost), securityCurrency(security))}`;
  hideSecurityList('#tplan-security-results');
  syncTplanTargetUI();
  updateTplanAmount();
  markTplanStale();
}

function clearTplanSecurity() {
  state.tplanSecurity = null;
  const el = $('#tplan-selected-security');
  el.classList.add('hidden');
  el.innerHTML = '';
  $('#tplan-security-search').classList.remove('hidden');
  $('#tplan-security-search').value = '';
  $('#tplan-security-results').classList.add('hidden');
  $('#tplan-security-results').innerHTML = '';
  $('#tplan-currency').textContent = '人民币';
  syncTplanTargetUI();
  updateTplanAmount();
  markTplanStale();
}

let tplanCalcToken = 0;

function tplanCurrency() { return state.tplanSecurity?.currency || 'CNY'; }

function tplanResultEmpty(message = '填写左侧参数后点「计算目标交易」') {
  return `<div class="tplan-rhead"><h3>测算结果</h3><span class="tplan-badge">待计算</span></div><div class="tplan-empty">${escapeHtml(message)}</div>`;
}

function updateTplanAmount() {
  const el = $('#tplan-amount');
  if (!el) return;
  const qty = Number($('#tplan-quantity')?.value || 0);
  const price = Number($('#tplan-known-price')?.value || 0);
  const amount = state.tplanEditKnownGross != null ? state.tplanEditKnownGross : qty * price;
  el.innerHTML = qty > 0 && amount > 0 ? `成交金额 <strong>${money(roundHalfUp3(amount), tplanCurrency())}</strong>（不含费用）` : '成交金额 --（不含费用）';
}

function markTplanStale() {
  tplanCalcToken += 1;
  const save = $('#tplan-save');
  if (!save || save.disabled) return;
  state.tplanLastBody = null;
  save.disabled = true;
  const result = $('#tplan-result');
  result.classList.add('stale');
  if (!$('#tplan-stale')) result.insertAdjacentHTML('afterbegin', '<div id="tplan-stale" class="tplan-stale">参数已修改，请重新计算</div>');
}

function resetTplanLocks() {
  $('#tplan-quantity').disabled = false;
  $('#tplan-known-price').disabled = false;
  $('#tplan-target-type').disabled = false;
  $('#tplan-target-value').disabled = false;
  $$('#tplan-target-modes button').forEach(button => { button.disabled = false; });
}

function openTplanModal(prefill) {
  state.tplanEditId = null;
  state.tplanEditKnownGross = null;
  state.tplanDirection = prefill?.direction || 'buy_first';
  state.tplanLastBody = null;
  resetTplanLocks();
  $('#tplan-modal .modal-body').classList.remove('editing');
  $('#tplan-modal-title').textContent = '做T测算';
  $('#tplan-edit-context').classList.add('hidden');
  $$('#tplan-directions button').forEach(button => { button.classList.toggle('active', button.dataset.tdir === state.tplanDirection); button.classList.toggle('buy', button.dataset.tdir === 'buy_first'); button.classList.toggle('sell', button.dataset.tdir === 'sell_first'); });
  clearTplanSecurity();
  $('#tplan-quantity').value = '';
  $('#tplan-known-price').value = '';
  $('#tplan-target-type').value = 'percent';
  $('#tplan-target-value').value = '';
  syncTplanTargetUI();
  updateTplanAmount();
  $('#tplan-result').classList.remove('stale');
  $('#tplan-result').innerHTML = tplanResultEmpty();
  if (prefill?.holding) {
    const item = prefill.holding;
    selectTplanSecurity({ security_id: item.security_id, name: item.name, code: item.code, exchange: item.exchange, currency: item.currency, market: item.market });
    $('#tplan-quantity').value = item.quantity;
    $('#tplan-known-price').value = item.average_cost;
    updateTplanAmount();
  }
  openModal('#tplan-modal');
}

function closeTplanModal() { closeModal('#tplan-modal'); }

function openTplanEdit(plan) {
  if (!plan || plan.status !== 'open') return;
  resetTplanLocks();
  const currency = plan.currency || 'CNY';
  const links = plan.links || [];
  const knownLink = links.find(item => item.leg === 'known');
  const targetLink = links.find(item => item.leg === 'target');
  const linkedLeg = knownLink || targetLink;
  const qty = knownLink ? Number(knownLink.quantity) : Number(plan.quantity);
  const knownUnit = knownLink
    ? Number(knownLink.unit_price ?? (Number(knownLink.gross_amount) / Number(knownLink.quantity)))
    : (qty ? Number(plan.known_gross) / qty : 0);
  state.tplanEditId = plan.id;
  state.tplanEditKnownGross = knownLink ? Number(knownLink.gross_amount) : null;
  state.tplanDirection = plan.direction;
  state.tplanLastBody = null;
  state.tplanSecurity = { security_id: plan.security_id, name: plan.name, code: plan.code, exchange: plan.exchange, currency: plan.currency, market: plan.market };
  $('#tplan-modal .modal-body').classList.add('editing');
  $('#tplan-modal-title').textContent = '修改做T测算';
  const linkSummary = link => `${link.trade_date || ''} ${link.side === 'sell' ? '卖出' : '买入'} ${number(Number(link.quantity), 4)} 股 @ ${priceMoney(Number(link.unit_price), currency)}`;
  const notes = [];
  if (knownLink) notes.push(`已知交易已关联成交：${linkSummary(knownLink)}，已计入持仓；数量和成交价锁定。`);
  if (targetLink) notes.push(`目标腿已关联成交：${linkSummary(targetLink)}；目标价锁定。`);
  const lockNote = linkedLeg
    ? `<div class="tplan-lock-note"><span>${escapeHtml(notes.join(' '))}</span>${links.length === 1 ? `<button type="button" class="text-action compact tplan-unlink-link" data-leg="${linkedLeg.leg}">解除关联并重新测算</button>` : ''}</div>`
    : '';
  const ctx = $('#tplan-edit-context');
  ctx.innerHTML = `<strong>${escapeHtml(plan.name || '-')}</strong><span>${escapeHtml(plan.code || '')} · ${escapeHtml(TDIR_LABELS[plan.direction] || plan.direction)}</span><small>股票与方向不可修改</small>${lockNote}`;
  ctx.classList.remove('hidden');
  if (knownLink || targetLink) $('#tplan-quantity').disabled = true;
  if (knownLink) $('#tplan-known-price').disabled = true;
  if (targetLink) {
    $('#tplan-target-type').disabled = true;
    $('#tplan-target-value').disabled = true;
    $$('#tplan-target-modes button').forEach(button => { button.disabled = true; });
  }
  const unlink = ctx.querySelector('.tplan-unlink-link');
  if (unlink) {
    unlink.addEventListener('click', async () => {
      const leg = unlink.dataset.leg;
      const label = leg === 'known' ? '已知交易' : '目标腿';
      if (!await confirmDialog(`解除后该成交仍保留在交易记录和持仓中，计划不再与它绑定；之后修改数量会按当前持仓重新校验。确认解除${label}的关联？`, '解除关联')) return;
      try {
        const data = await request(`/api/t-plans/${encodeURIComponent(plan.id)}/link?leg=${encodeURIComponent(leg)}`, { method: 'DELETE' });
        toast('已解除关联');
        loadTplans();
        if (data?.plan) openTplanEdit(data.plan);
        else closeTplanModal();
      } catch (error) { toast(error.message, true); }
    });
  }
  $('#tplan-quantity').value = qty;
  $('#tplan-known-price').value = qty ? tplanPriceValue(knownUnit, currency) : '';
  $('#tplan-target-type').value = plan.target_type === 'amount' ? 'amount' : 'percent';
  $('#tplan-target-value').value = Number(plan.target_value);
  $('#tplan-currency').textContent = currencyLabel(currency);
  syncTplanTargetUI();
  updateTplanAmount();
  $('#tplan-result').classList.remove('stale');
  $('#tplan-result').innerHTML = tplanResultEmpty('修改参数后点「计算目标交易」');
  openModal('#tplan-modal');
}

function percentError(value) {
  const text = String(value ?? '').trim();
  if (!text) return '请填写比率';
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed <= -100) return '比率必须大于 -100%';
  return '';
}

function tplanOtherLabel() { return state.tplanDirection === 'buy_first' ? '卖出价' : '回补价'; }

function syncTplanTargetUI() {
  const other = tplanOtherLabel();
  const type = $('#tplan-target-type').value;
  $('#tplan-target-title').textContent = other;
  $$('#tplan-target-modes button').forEach(button => button.classList.toggle('active', button.dataset.tt === type));
  const suffix = $('#tplan-target-suffix');
  if (type === 'percent') {
    $('#tplan-target-label').textContent = '比率 %';
    $('#tplan-target-value').placeholder = '例如 15';
    if (suffix) suffix.textContent = '%';
    $('#tplan-target-hint').textContent = state.tplanDirection === 'buy_first'
      ? '卖出价 = 已知买价 × (1 + 比率%)，比率即想赚的价差点数；实际按最小价位取整后计算。'
      : '回补价 = 已知卖价 × (1 − 比率%)，比率即想赚的价差点数；实际按最小价位取整后计算。';
  } else {
    $('#tplan-target-label').textContent = `${other}（每股）`;
    $('#tplan-target-value').placeholder = '例如 24.95';
    if (suffix) suffix.textContent = currencyLabel(tplanCurrency());
    $('#tplan-target-hint').textContent = `按你输入的${other}计算费用、净收益与成本变化。`;
  }
}

async function calcTplan() {
  const quantity = Number($('#tplan-quantity').value);
  const knownPrice = Number($('#tplan-known-price').value);
  const targetValue = Number($('#tplan-target-value').value);
  if (!applyValidation([
    [$('#tplan-quantity'), positiveError($('#tplan-quantity').value, '数量')],
    [$('#tplan-known-price'), positiveError($('#tplan-known-price').value, '成交单价')],
    [$('#tplan-target-value'), $('#tplan-target-type').value === 'percent' ? percentError($('#tplan-target-value').value) : positiveError($('#tplan-target-value').value, `${tplanOtherLabel()}（每股）`)],
  ])) return;
  if (!state.tplanSecurity?.security_id) { toast('请先选择股票', true); $('#tplan-security-search').focus(); return; }
  const knownGross = state.tplanEditKnownGross != null ? roundHalfUp3(state.tplanEditKnownGross) : roundHalfUp3(quantity * knownPrice);
  const body = { security_id: state.tplanSecurity.security_id, direction: state.tplanDirection, quantity, known_gross: knownGross, target_type: $('#tplan-target-type').value, target_value: targetValue, ...(state.tplanEditId ? { plan_id: state.tplanEditId } : {}) };
  const button = $('#tplan-calc');
  const token = ++tplanCalcToken;
  button.disabled = true;
  button.textContent = '计算中…';
  try {
    const data = await request('/api/t-plans/solve', { method: 'POST', body: { ...body, preview: true } });
    if (token !== tplanCalcToken) return;
    state.tplanLastBody = body;
    renderTplanResult(data.plan);
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = '计算目标交易';
  }
}

function renderTplanResult(p) {
  const currency = tplanCurrency();
  const otherLabel = p.direction === 'buy_first' ? '卖出' : '回补';
  const otherPriceLabel = p.direction === 'buy_first' ? '卖出价' : '回补价';
  const costMoney = value => {
    const n = Number(value);
    return `${n < 0 ? '<span class="cost-sign">−</span>' : ''}${absMoney(roundHalfUp3(Math.abs(n)), currency)}`;
  };
  const feeLines = (lines, title) => `<div class="fee-detail"><h4>${title}</h4>${lines.map(l => `<div class="fee-line"><span>${escapeHtml(l.name)}</span><span>${money(Number(l.amount), currency)}</span></div>`).join('') || '<div class="fee-line"><span>无</span><span>0</span></div>'}</div>`;
  const spread = p.direction === 'buy_first' ? Number(p.solved_gross) - Number(p.known_gross) : Number(p.known_gross) - Number(p.solved_gross);
  const costBlock = p.cost_after && p.cost_after.unit_after != null
    ? `<div class="tplan-costcompare"><div class="tplan-cell"><span>当前每股成本</span><strong class="cost-value">${p.cost_after.unit_before == null ? '--' : costMoney(p.cost_after.unit_before)}</strong></div><span class="cost-arrow" aria-hidden="true">→</span><div class="tplan-cell"><span>完成做T后</span><strong class="cost-value">${costMoney(p.cost_after.unit_after)}</strong></div></div>`
    : '';
  const result = $('#tplan-result');
  result.classList.remove('stale');
  result.innerHTML = `<div class="tplan-rhead"><h3>测算结果</h3><span class="tplan-badge ${p.direction === 'buy_first' ? 'buy' : 'sell'}">${TDIR_LABELS[p.direction] || ''}</span></div><div class="tplan-rprice"><span>${otherPriceLabel}（每股）</span><strong>${priceMoney(Number(p.solved_unit_price), currency)}</strong><small>${otherLabel}成交金额 ${money(Number(p.solved_gross), currency)} · 已叠加全部费用</small></div><div class="tplan-rgrid"><div><span>净收益</span><strong class="${pnlClass(Number(p.target_amount))}">${signedMoney(Number(p.target_amount), currency)}</strong></div><div><span>净收益率</span><strong class="${pnlClass(Number(p.target_amount))}">${Number(p.base) ? signedPct(Number(p.target_amount) / Number(p.base) * 100) : '--'}</strong></div><div><span>已知交易费用</span><strong>${money(Number(p.known_fees), currency)}</strong></div><div><span>${otherLabel}交易费用</span><strong>${money(Number(p.solved_fees), currency)}</strong></div><div><span>总交易费用</span><strong>${money(Number(p.known_fees) + Number(p.solved_fees), currency)}</strong></div><div><span>往返费用率</span><strong>${(Number(p.round_trip_fee_rate) * 100).toFixed(2)}%</strong></div></div><p class="tplan-bridge">卖出价差 ${money(spread, currency)} = 净收益 ${money(Number(p.target_amount), currency)} + 往返费用 ${money(Number(p.known_fees) + Number(p.solved_fees), currency)}</p>${costBlock}<details class="tplan-fee-details"><summary>费用明细</summary>${feeLines(p.known_lines, `${p.direction === 'buy_first' ? '买入' : '卖出'}交易费用`)}${feeLines(p.other_lines, `${otherLabel}交易费用`)}</details><button class="primary tplan-save" id="tplan-save" type="button">${state.tplanEditId ? '保存修改' : '记录做T测算'}</button>`;
  $('#tplan-save').addEventListener('click', saveTplan);
}

async function saveTplan() {
  if (!state.tplanLastBody) return;
  try {
    if (state.tplanEditId) {
      const data = await request(`/api/t-plans/${encodeURIComponent(state.tplanEditId)}/edit`, { method: 'POST', body: state.tplanLastBody });
      toast(data?.unlinked ? '已保存修改，已知交易参数变化，关联的成交已解除' : '做T测算已修改');
    } else {
      await request('/api/t-plans/solve', { method: 'POST', body: state.tplanLastBody });
      toast('做T测算已记录');
    }
    closeTplanModal();
    if (!$('#tplans-modal').classList.contains('hidden')) loadTplans();
  } catch (error) { toast(error.message, true); }
}

async function loadTplans() {
  try {
    const data = await request('/api/t-plans');
    state.tplans = asArray(data, ['plans', 'items']);
    renderTplans();
  } catch (error) {
    toast(error.message, true);
    $('#tplan-list').innerHTML = `<div class="empty-state">暂时无法加载做T记录。${escapeHtml(error.message)}</div>`;
  }
}

function renderTplans() {
  const list = state.tplans || [];
  const open = list.filter(p => p.status === 'open');
  const closed = list.filter(p => p.status === 'closed');
  const executed = closed.filter(p => Number(p.executed) === 1);
  const hit = executed.filter(p => Number(p.actual_net) >= Number(p.plan_net));
  const pct = (a, b) => (b ? `${Math.round(a / b * 100)}%` : '--');
  const sums = { CNY: { actual: 0, plan: 0 }, HKD: { actual: 0, plan: 0 } };
  executed.forEach(p => { const currency = p.currency === 'HKD' ? 'HKD' : 'CNY'; sums[currency].actual += Number(p.actual_net || 0); sums[currency].plan += Number(p.plan_net || 0); });
  const curCell = currency => {
    const deltaText = signedMoney(sums[currency].actual - sums[currency].plan, currency);
    return `<div class="tplan-cur"><span>${currency === 'HKD' ? '港币' : '人民币'} <em>${currency}</em></span><strong class="${pnlClass(sums[currency].actual)}">${signedMoney(sums[currency].actual, currency)}</strong><small>GAP值：<span class="${pnlClass(sums[currency].actual - sums[currency].plan)}">${deltaText}</span></small></div>`;
  };
  $('#tplan-stats').innerHTML = `<div class="tplan-stat"><span>计划总数</span><strong>${list.length}</strong></div><div class="tplan-stat"><span>待回填</span><strong>${open.length}</strong></div><div class="tplan-stat"><span>已回填</span><strong>${closed.length}</strong></div><div class="tplan-stat"><span>执行率</span><strong>${pct(executed.length, list.length)}</strong></div><div class="tplan-stat"><span>达标率</span><strong>${pct(hit.length, executed.length)}</strong></div>${curCell('CNY')}${curCell('HKD')}`;
  const counts = { all: list.length, open: open.length, closed: closed.length };
  const labels = { all: '全部', open: '待回填', closed: '已回填' };
  $$('#tplan-status-tabs button').forEach(button => {
    const status = button.dataset.tstatus;
    button.classList.toggle('active', status === state.tplanStatus);
    button.textContent = `${labels[status]} ${counts[status] ?? 0}`;
  });
  const keyword = (state.tplanSearch || '').toLowerCase();
  const rows = list.filter(plan => {
    if (state.tplanStatus === 'open' && plan.status !== 'open') return false;
    if (state.tplanStatus === 'closed' && plan.status !== 'closed') return false;
    if (keyword) {
      const text = `${plan.name || ''} ${plan.code || ''}`.toLowerCase();
      if (!text.includes(keyword)) return false;
    }
    return true;
  });
  const filtered = !!keyword || state.tplanStatus !== 'all';
  $('#tplan-list').innerHTML = rows.length ? rows.map(planCard).join('') : `<div class="empty-state">${filtered ? '没有符合筛选的做T记录。' : '还没有做T记录，测算后点「记录做T测算」留档。'}</div>`;
  $$('#tplan-list .tplan-rec').forEach(card => {
    const plan = rows.find(item => String(item.id) === card.dataset.id);
    if (!plan) return;
    card.addEventListener('click', event => { if (event.target.closest('button')) return; openTplanView(plan); });
  });
  $$('.plan-view').forEach(button => button.addEventListener('click', () => openTplanView(state.tplans.find(p => String(p.id) === String(button.dataset.id)))));
  $$('.plan-edit').forEach(button => button.addEventListener('click', () => openTplanEdit(state.tplans.find(p => String(p.id) === String(button.dataset.id)))));
  $$('.plan-feedback').forEach(button => button.addEventListener('click', () => openFeedback(state.tplans.find(p => String(p.id) === String(button.dataset.id)))));
  $$('.plan-delete').forEach(button => button.addEventListener('click', () => deleteTplan(button.dataset.id)));
}

async function deleteTplan(id) {
  if (!await confirmDialog('删除后不可恢复，确认删除这条做T记录？', '删除做T记录')) return;
  try { await request(`/api/t-plans/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('做T记录已删除'); loadTplans(); } catch (error) { toast(error.message, true); }
}

function planBadge(p) {
  const links = p.links || [];
  if (p.status === 'open') return links.length ? '<span class="badge open">进行中</span>' : '<span class="badge open">待回填</span>';
  if (Number(p.executed) !== 1) return '<span class="badge">未执行</span>';
  const isHit = Number(p.actual_net) >= Number(p.plan_net);
  return `<span class="badge ${isHit ? 'hit' : 'miss'}">${isHit ? '达标' : '未达标'}</span>`;
}

function planCard(p) {
  const currency = p.currency || 'CNY';
  const buyFirst = p.direction === 'buy_first';
  const executed = Number(p.executed) === 1;
  const qty = Number(p.quantity);
  const knownUnit = qty ? Number(p.known_gross) / qty : 0;
  const net = Number(p.target_amount);
  const base = Number(p.base);
  const knownLabel = buyFirst ? '已知买价' : '已知卖价';
  const otherLabel = buyFirst ? '卖出价' : '回补价';
  const amountLabel = buyFirst ? '卖出成交金额' : '回补成交金额';
  const cost = p.live_unit_cost == null ? null : Number(p.live_unit_cost);
  const costAfter = p.live_cost_after == null ? null : Number(p.live_cost_after);
  const actual = p.status === 'closed' && executed;
  const priceLine = `<div class="tplan-rec-line"><span>${knownLabel}</span><strong>${priceMoney(knownUnit, currency)}</strong><span class="arrow">→</span><span>${otherLabel}</span><strong>${priceMoney(Number(p.solved_unit_price), currency)}</strong><span class="sep">·</span><span>${amountLabel}</span><strong>${money(Number(p.solved_gross), currency)}</strong>${actual ? `<span class="sep">·</span><span>实际成交价</span><strong>${priceMoney(Number(p.actual_unit_price), currency)}</strong>` : ''}</div>`;
  const metricLine = actual
    ? `<div class="tplan-rec-line"><span>实际净收益</span><strong class="${pnlClass(Number(p.actual_net))}">${signedMoney(Number(p.actual_net), currency)}</strong><span class="sep">/</span><span>目标</span><strong class="${pnlClass(Number(p.plan_net))}">${money(Number(p.plan_net), currency)}</strong><span class="sep">·</span><span>净收益率</span><strong class="${pnlClass(Number(p.actual_net))}">${base ? signedPct(Number(p.actual_net) / base * 100) : '--'}</strong><span class="sep">·</span><span>往返费用率</span><strong>${(Number(p.round_trip_fee_rate) * 100).toFixed(2)}%</strong>${cost != null ? `<span class="sep">·</span><span>当前每股成本</span><strong>${money(cost, currency)}</strong>` : ''}</div>`
    : `<div class="tplan-rec-line"><span>净收益</span><strong class="${pnlClass(net)}">${signedMoney(net, currency)}</strong><span class="sub ${pnlClass(net)}">${base ? signedPct(net / base * 100) : '--'}</span><span class="sep">·</span><span>往返费用率</span><strong>${(Number(p.round_trip_fee_rate) * 100).toFixed(2)}%</strong>${cost != null ? `<span class="sep">·</span><span>成本</span><strong>${money(cost, currency)}</strong>${costAfter != null ? `<span class="arrow">→</span><strong>${money(costAfter, currency)}</strong>` : ''}` : ''}</div>`;
  return `<article class="tplan-rec" data-id="${escapeAttr(p.id)}"><div class="tplan-rec-head"><div><span class="tplan-rec-name">${escapeHtml(p.name || '-')}</span><span class="tplan-rec-meta">${escapeHtml(p.code || '')} · ${escapeHtml(TDIR_LABELS[p.direction] || p.direction)} · 数量 ${number(qty, 4)}</span></div>${planBadge(p)}</div>${priceLine}${metricLine}<div class="tplan-rec-foot"><small>创建于 ${formatDateTime(p.created_at)}</small><div class="review-actions"><button class="text-action plan-view" data-id="${escapeAttr(p.id)}" type="button">查看</button>${p.status === 'open' ? `<button class="text-action plan-edit" data-id="${escapeAttr(p.id)}" type="button">编辑</button><button class="text-action plan-feedback" data-id="${escapeAttr(p.id)}" type="button">回填执行</button>` : ''}<button class="text-action danger plan-delete" data-id="${escapeAttr(p.id)}" type="button">删除</button></div></div></article>`;
}

function openTplansModal() { state.tplanStatus = 'all'; state.tplanSearch = ''; $('#tplan-search').value = ''; openModal('#tplans-modal'); loadTplans(); }
function closeTplansModal() { closeModal('#tplans-modal'); }

function openTplanView(plan) {
  if (!plan) return;
  const currency = plan.currency || 'CNY';
  const qty = Number(plan.quantity);
  const knownUnit = qty ? Number(plan.known_gross) / qty : 0;
  const buyFirst = plan.direction === 'buy_first';
  const knownSide = buyFirst ? '买入' : '卖出';
  const otherSide = buyFirst ? '卖出' : '回补';
  const net = Number(plan.target_amount);
  const base = Number(plan.base);
  const targetUnit = Number(plan.solved_unit_price);
  const effectivePct = knownUnit ? (buyFirst ? (targetUnit / knownUnit - 1) : (1 - targetUnit / knownUnit)) * 100 : null;
  const effectiveText = effectivePct == null ? '--' : `${effectivePct >= 0 ? '+' : ''}${effectivePct.toFixed(2)}%`;
  const executed = Number(plan.executed) === 1;
  const links = plan.links || [];
  const totalFees = Number(plan.known_fees) + Number(plan.solved_fees);
  const spread = buyFirst ? Number(plan.solved_gross) - Number(plan.known_gross) : Number(plan.known_gross) - Number(plan.solved_gross);
  const feeLines = lines => (lines && lines.length)
    ? lines.map(line => `<div class="tplan-fee-line"><span>${escapeHtml(line.name)}<small>${Number(line.amount) === 0 ? '未收取' : escapeHtml(line.formula || '')}</small></span><span>${money(Number(line.amount), currency)}</span></div>`).join('')
    : '<div class="tplan-fee-line"><span>无费用</span><span>--</span></div>';
  const legRow = (side, unit, quantity, gross, fees, key, lines) => `<tr><td><span class="tplan-side">${side}</span></td><td>${priceMoney(unit, currency)}</td><td>${number(quantity, 4)}</td><td>${money(gross, currency)}</td><td>${money(fees, currency)}<button class="text-action compact tplan-fee-toggle" type="button" data-fee="${key}">明细</button></td></tr><tr class="tplan-fee-row hidden" data-fee-row="${key}"><td colspan="5"><div class="tplan-fee-lines">${feeLines(lines)}</div></td></tr>`;
  const legsTable = `<table class="tplan-legs"><thead><tr><th>方向</th><th>单价</th><th>数量</th><th>成交金额</th><th>费用</th></tr></thead><tbody>${legRow(knownSide, knownUnit, qty, Number(plan.known_gross), Number(plan.known_fees), 'known', plan.known_fee_lines)}${legRow(otherSide, targetUnit, qty, Number(plan.solved_gross), Number(plan.solved_fees), 'target', plan.solved_fee_lines)}</tbody><tfoot><tr><td colspan="4">合计费用</td><td>${money(totalFees, currency)}</td></tr></tfoot></table>`;
  const costHtml = (() => {
    if (plan.status === 'closed' && plan.executed_cost_before != null && plan.executed_cost_after != null) {
      return `<div class="tplan-costcompare"><div class="tplan-cell"><span>执行前每股成本</span><strong class="cost-value">${money(Number(plan.executed_cost_before), currency)}</strong></div><span class="cost-arrow" aria-hidden="true">→</span><div class="tplan-cell"><span>执行后每股成本</span><strong class="cost-value">${money(Number(plan.executed_cost_after), currency)}</strong></div></div>`;
    }
    if (plan.live_unit_cost != null && plan.live_cost_after != null) {
      return `<div class="tplan-costcompare"><div class="tplan-cell"><span>当前每股成本</span><strong class="cost-value">${money(Number(plan.live_unit_cost), currency)}</strong></div><span class="cost-arrow" aria-hidden="true">→</span><div class="tplan-cell"><span>完成做T后每股成本</span><strong class="cost-value">${money(Number(plan.live_cost_after), currency)}</strong></div></div>`;
    }
    if (plan.live_unit_cost != null) return `<p class="tplan-bridge">当前每股成本 ${money(Number(plan.live_unit_cost), currency)}</p>`;
    return '';
  })();
  const compareHtml = (plan.status === 'closed' && executed) ? (() => {
    const plannedPrice = targetUnit;
    const actualPrice = Number(plan.actual_unit_price);
    const priceDelta = actualPrice - plannedPrice;
    const pricePct = plannedPrice ? priceDelta / plannedPrice * 100 : 0;
    const priceDeltaText = `${priceDelta >= 0 ? '+' : '-'}${priceMoney(Math.abs(priceDelta), currency)}（${pricePct >= 0 ? '+' : ''}${pricePct.toFixed(2)}%）`;
    const plannedTargetFee = Number(plan.solved_fees);
    const actualTargetFee = Number(plan.actual_fees ?? 0);
    const plannedKnownFee = Number(plan.known_fees);
    const knownLink = links.find(item => item.leg === 'known');
    const actualKnownFee = knownLink ? Number(knownLink.fee_total ?? 0) : plannedKnownFee;
    const plannedTotalFee = plannedKnownFee + plannedTargetFee;
    const actualTotalFee = actualKnownFee + actualTargetFee;
    const row = (label, planned, actual, delta, cls = '') => `<tr><td>${label}</td><td>${planned}</td><td>${actual}</td><td class="${cls}">${delta}</td></tr>`;
    return `<section class="tplan-view-section"><h3>计划 vs 实际</h3><div class="tplan-table-scroll"><table class="tplan-legs"><thead><tr><th>项目</th><th>计划</th><th>实际</th><th>差额</th></tr></thead><tbody>${row('成交价', priceMoney(plannedPrice, currency), priceMoney(actualPrice, currency), priceDeltaText)}${row(`${knownSide}费用`, money(plannedKnownFee, currency), money(actualKnownFee, currency), signedMoney(actualKnownFee - plannedKnownFee, currency))}${row(`${otherSide}费用`, money(plannedTargetFee, currency), money(actualTargetFee, currency), signedMoney(actualTargetFee - plannedTargetFee, currency))}${row('合计费用', money(plannedTotalFee, currency), money(actualTotalFee, currency), signedMoney(actualTotalFee - plannedTotalFee, currency))}${row('净收益', money(Number(plan.plan_net), currency), money(Number(plan.actual_net), currency), signedMoney(Number(plan.actual_net) - Number(plan.plan_net), currency), pnlClass(Number(plan.actual_net) - Number(plan.plan_net)))}</tbody></table></div></section>`;
  })() : '';
  const linkChip = leg => {
    const link = links.find(item => item.leg === leg);
    const side = leg === 'known' ? knownSide : (buyFirst ? '卖出' : '买入');
    return `<div class="tplan-link-chip"><span>${side}${link ? ` · ${escapeHtml(link.trade_date || '-')}` : ''}</span><strong>${link ? `${number(Number(link.quantity), 4)} 股 @ ${priceMoney(Number(link.unit_price), currency)}` : '未关联成交'}</strong></div>`;
  };
  $('#tplan-view-meta').textContent = `${plan.name || '-'} ${plan.code || ''} · ${TDIR_LABELS[plan.direction] || plan.direction} · 数量 ${number(qty, 4)}`;
  $('#tplan-view-body').innerHTML = `<div class="tplan-view-top"><small class="muted">创建于 ${formatDateTime(plan.created_at)}${plan.closed_at ? ` · 完成于 ${formatDateTime(plan.closed_at)}` : ''}</small>${planBadge(plan)}</div><div class="tplan-kpis"><div class="tplan-grid"><div class="tplan-cell"><span>净收益</span><strong class="tplan-kpi-main ${pnlClass(net)}">${money(net, currency)}</strong></div><div class="tplan-cell"><span>净收益率</span><strong class="${pnlClass(net)}">${base ? signedPct(net / base * 100) : '--'}</strong></div><div class="tplan-cell"><span>目标价差</span><strong>${effectiveText}</strong></div><div class="tplan-cell"><span>往返费用率</span><strong>${(Number(plan.round_trip_fee_rate) * 100).toFixed(2)}%</strong></div></div></div><p class="tplan-bridge">目标价差 ${effectiveText} · 价差 ${money(spread, currency)} = 净收益 ${money(net, currency)} + 往返费用 ${money(totalFees, currency)}</p>${costHtml}<section class="tplan-view-section"><h3>两笔交易<em>费用已计入，点「明细」展开</em></h3><div class="tplan-table-scroll">${legsTable}</div></section>${compareHtml}<section class="tplan-view-section"><h3>关联成交</h3><div class="tplan-link-chips">${linkChip('known')}${linkChip('target')}</div></section>`;
  $$('#tplan-view-body .tplan-fee-toggle').forEach(button => button.addEventListener('click', () => {
    const row = $(`#tplan-view-body [data-fee-row="${button.dataset.fee}"]`);
    const isHidden = row.classList.contains('hidden');
    row.classList.toggle('hidden', !isHidden);
    button.textContent = isHidden ? '收起' : '明细';
  }));
  openModal('#tplan-view-modal');
}
function closeTplanView() { closeModal('#tplan-view-modal'); }

function openPlanLinkModal(candidates) {
  state.planCandidates = candidates || [];
  state.planLinkPick = 0;
  $('#plan-link-summary').textContent = '这笔成交匹配到做T计划，关联后仍需在「回填执行」确认实际成交。';
  renderPlanLinkList();
  openModal('#plan-link-modal');
}

function renderPlanLinkList() {
  $('#plan-link-list').innerHTML = state.planCandidates.map((item, index) => {
    const legSide = item.leg === 'known'
      ? (item.direction === 'buy_first' ? '买入' : '卖出')
      : (item.direction === 'buy_first' ? '卖出' : '买入');
    return `<button type="button" class="plan-link-option${index === state.planLinkPick ? ' active' : ''}" data-index="${index}"><span class="plan-link-name">${escapeHtml(item.name || '')} ${escapeHtml(item.code || '')}</span><span class="plan-link-meta">${escapeHtml(TDIR_LABELS[item.direction] || item.direction)} · 数量 ${number(Number(item.quantity), 4)} · ${legSide} 计划价 ${money(Number(item.plan_unit_price), item.currency || 'CNY')}</span></button>`;
  }).join('');
  $$('#plan-link-list .plan-link-option').forEach(button => button.addEventListener('click', () => {
    state.planLinkPick = Number(button.dataset.index);
    renderPlanLinkList();
  }));
}

function closePlanLinkModal() { closeModal('#plan-link-modal'); }

async function confirmPlanLink() {
  const item = state.planCandidates[state.planLinkPick];
  if (!item) { closePlanLinkModal(); return; }
  try {
    await request(`/api/t-plans/${item.plan_id}/link`, { method: 'POST', body: { trade_id: item.trade_id } });
    toast('已关联做T计划');
    closePlanLinkModal();
    loadTplans();
  } catch (error) { toast(error.message, true); }
}

function renderTfeedbackLinks(plan) {
  const currency = plan.currency || 'CNY';
  const qty = Number(plan.quantity);
  $('#tfeedback-known-side').textContent = plan.direction === 'buy_first' ? '买入' : '卖出';
  $('#tfeedback-target-side').textContent = plan.direction === 'buy_first' ? '卖出' : '买入';
  $('#tfeedback-known-leg-price').textContent = priceMoney(qty ? Number(plan.known_gross) / qty : 0, currency);
  $('#tfeedback-target-leg-price').textContent = priceMoney(Number(plan.solved_unit_price), currency);
  renderTfeedbackLegActions(plan, 'known');
  renderTfeedbackLegActions(plan, 'target');
}

async function renderTfeedbackLegActions(plan, leg) {
  const box = $(`#tfeedback-${leg}-actions`);
  const status = $(`#tfeedback-${leg}-status`);
  if (!box) return;
  const currency = plan.currency || 'CNY';
  const link = (plan.links || []).find(item => item.leg === leg);
  if (status) { status.textContent = link ? '已关联' : '未关联'; status.className = `tfeedback-leg-status${link ? '' : ' wait'}`; }
  if (link) {
    const unlinkBtn = plan.status === 'open' ? '<button class="text-action danger tfeedback-unlink" type="button">解除</button>' : '';
    box.innerHTML = `<div class="tfeedback-linked"><span>${escapeHtml((link.trade_date || '').slice(5, 10))} · ${link.side === 'buy' ? '买入' : '卖出'} ${number(Number(link.quantity), 4)} 股 @ ${priceMoney(Number(link.unit_price), currency)}</span>${unlinkBtn}</div>`;
    const unlink = box.querySelector('.tfeedback-unlink');
    if (unlink) unlink.addEventListener('click', () => unlinkTplanLeg(plan, leg));
    return;
  }
  if (plan.status !== 'open') { box.innerHTML = '<span class="tfeedback-loading muted">未关联成交</span>'; return; }
  box.innerHTML = '<span class="tfeedback-loading muted">读取成交记录…</span>';
  try {
    const data = await request(`/api/t-plans/${plan.id}/candidates?leg=${leg}`);
    const trades = asArray(data, ['trades']);
    const options = trades.map(trade => `<option value="trade:${trade.id}">${escapeHtml((trade.trade_date || '').slice(5, 10))} ${trade.side === 'buy' ? '买入' : '卖出'} ${number(Number(trade.quantity), 4)} @ ${priceMoney(Number(trade.unit_price), currency)}</option>`);
    box.innerHTML = `<div class="tfeedback-leg-controls"><select class="tfeedback-link-select"><option value="">选择可关联成交…</option>${options.join('')}</select><button class="tfeedback-link-go" type="button" disabled>关联</button></div>`;
    const select = box.querySelector('select');
    const go = box.querySelector('.tfeedback-link-go');
    select.addEventListener('change', () => { go.disabled = !select.value; });
    go.addEventListener('click', () => { if (select.value) linkTplanTrade(plan, select.value); });
  } catch (error) {
    box.innerHTML = `<div class="tfeedback-leg-error"><span class="muted">可关联成交读取失败：${escapeHtml(error.message)}</span></div>`;
  }
}

async function linkTplanTrade(plan, value) {
  const tradeId = Number(String(value || '').replace('trade:', ''));
  if (!tradeId) return;
  try {
    const data = await request(`/api/t-plans/${plan.id}/link`, { method: 'POST', body: { trade_id: tradeId } });
    await handleLinkedPlan(data.plan);
  } catch (error) { toast(error.message, true); }
}

async function unlinkTplanLeg(plan, leg) {
  if (!await confirmDialog('解除后这笔成交不再计入计划，计划会退回进行中，成交记录保留。确认解除？', '解除关联')) return;
  try {
    const data = await request(`/api/t-plans/${plan.id}/link?leg=${encodeURIComponent(leg)}`, { method: 'DELETE' });
    await handleLinkedPlan(data.plan);
  } catch (error) { toast(error.message, true); }
}

async function handleLinkedPlan(plan) {
  await loadTplans();
  if (!plan) return;
  if (plan.status === 'closed') toast('两笔成交已关联，计划已完成');
  openFeedback(plan);
}

function openFeedback(plan) {
  if (!plan) return;
  state.tfeedbackId = plan.id;
  state.tfeedbackPlan = plan;
  const currency = plan.currency || 'CNY';
  const otherLabel = plan.direction === 'buy_first' ? '卖出' : '回补';
  const qty = Number(plan.quantity);
  const net = Number(plan.plan_net);
  $('#tfeedback-summary').textContent = `${plan.name} ${plan.code}`;
  $('#tfeedback-summary-meta').textContent = TDIR_LABELS[plan.direction] || '';
  $('#tfeedback-known-label').textContent = plan.direction === 'buy_first' ? '已知买价' : '已知卖价';
  $('#tfeedback-predict-price-label').textContent = `${otherLabel}价`;
  const links = plan.links || [];
  const knownLink = links.find(link => link.leg === 'known');
  const targetLink = links.find(link => link.leg === 'target');
  state.tfeedbackKnown = knownLink
    ? { gross: Number(knownLink.gross_amount), fees: Number(knownLink.fee_total) }
    : { gross: Number(plan.known_gross), fees: Number(plan.known_fees) };
  $('#tfeedback-known-price').textContent = priceMoney(qty ? state.tfeedbackKnown.gross / qty : 0, currency);
  $('#tfeedback-qty').textContent = number(qty, 4);
  $('#tfeedback-predict-price').textContent = priceMoney(Number(plan.solved_unit_price), currency);
  $('#tfeedback-target').textContent = signedMoney(net, currency);
  $('#tfeedback-target').className = pnlClass(net);
  state.tfeedbackTarget = targetLink ? Number(targetLink.unit_price) : null;
  state.tfeedbackTargetTrade = targetLink ? { gross: Number(targetLink.gross_amount), fees: Number(targetLink.fee_total) } : null;
  state.tfeedbackReady = Boolean(knownLink && targetLink);
  renderTfeedbackLinks(plan);
  updateFeedbackCalc();
  openModal('#tfeedback-modal');
}

function updateFeedbackCalc() {
  const plan = state.tfeedbackPlan;
  if (!plan) return;
  const currency = plan.currency || 'CNY';
  const price = state.tfeedbackTarget;
  const qty = Number(plan.quantity);
  const base = Number(plan.base);
  const hint = $('#tfeedback-link-hint');
  const badge = $('#tfeedback-badge');
  const set = (selector, text, className) => {
    const el = $(selector);
    if (!el) return;
    el.textContent = text;
    if (className !== undefined) el.className = className;
  };
  if (hint) hint.classList.toggle('hidden', Boolean(state.tfeedbackReady));
  if (badge) {
    badge.textContent = state.tfeedbackReady ? (Number(plan.actual_net ?? 0) >= Number(plan.plan_net) ? '达标' : '未达标') : '待回填';
    badge.className = `tfeedback-badge${state.tfeedbackReady ? '' : ' wait'}`;
  }
  if (!(price > 0) || !(qty > 0) || !state.tfeedbackReady) {
    set('#tfeedback-actual-net', '--', '');
    set('#tfeedback-net-rate', '--', '');
    set('#tfeedback-delta', '--', '');
    set('#tfeedback-price-delta', '--', '');
    set('#tfeedback-actual-gross', '--', '');
    set('#tfeedback-fee-rate', '--', '');
    return;
  }
  const gross = roundHalfUp3(state.tfeedbackTargetTrade.gross);
  const fees = state.tfeedbackTargetTrade.fees;
  const knownGross = state.tfeedbackKnown ? state.tfeedbackKnown.gross : Number(plan.known_gross);
  const knownFees = state.tfeedbackKnown ? state.tfeedbackKnown.fees : Number(plan.known_fees);
  const net = plan.direction === 'buy_first' ? (gross - fees) - (knownGross + knownFees) : (knownGross - knownFees) - (gross + fees);
  const rawDelta = net - Number(plan.plan_net);
  const delta = (rawDelta < 0 ? -1 : 1) * roundHalfUp3(rawDelta);
  const solvedUnit = Number(plan.solved_unit_price);
  const priceDeltaPct = solvedUnit ? (price - solvedUnit) / solvedUnit * 100 : 0;
  set('#tfeedback-actual-gross', money(gross, currency), '');
  set('#tfeedback-actual-net', signedMoney(net, currency), pnlClass(net));
  set('#tfeedback-net-rate', base ? signedPct(net / base * 100) : '--', pnlClass(net));
  set('#tfeedback-delta', signedMoney(delta, currency), pnlClass(delta));
  set('#tfeedback-price-delta', price ? `${price >= solvedUnit ? '高于' : '低于'} ${Math.abs(priceDeltaPct).toFixed(2)}%` : '--', '');
  set('#tfeedback-fee-rate', base ? `${((knownFees + fees) / base * 100).toFixed(2)}%` : '--', '');
}

function closeFeedbackModal() { closeModal('#tfeedback-modal'); }

