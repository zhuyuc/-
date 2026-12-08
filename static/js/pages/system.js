/* js/pages/system.js — Quiet Terminal v2 | split from app.js [(387, 511), (1331, 1354), (2572, 2659)] */
function applyCash(data) {
  state.cash = {};
  asArray(data, ['accounts']).forEach(item => { state.cash[item.currency] = Number(item.balance); });
  state.cashInitialized = !!data?.initialized;
  state.cashEntries = asArray(data, ['entries']);
  state.cashOpening = data?.opening || {};
  state.cashStartedAt = data?.started_at || null;
  renderCashCard();
  renderCashEntries();
  if ($('#trade-held-hint')) renderFeePreview();
  if (!$('#cash-modal').classList.contains('hidden')) syncCashModalUI();
}

async function loadCash() {
  try { applyCash(await request('/api/cash')); } catch { /* 资金卡保持旧值 */ }
}

function renderCashCard() {
  [['CNY', 'cny'], ['HKD', 'hkd']].forEach(([currency, key]) => {
    const el = $(`#hero-${key}-cash`);
    if (!el) return;
    const value = Number(state.cash?.[currency] || 0);
    el.textContent = state.cashInitialized ? money(value, currency) : '--';
    el.className = state.cashInitialized && value < 0 ? 'cash-negative' : '';
  });
}

function renderCashEntries() {
  const el = $('#cash-history-list');
  if (!el) return;
  const entries = state.cashEntries || [];
  const currencyOf = entry => entry.currency === 'HKD' ? 'HKD' : 'CNY';
  const countOf = currency => entries.filter(entry => currencyOf(entry) === currency).length + (Number(state.cashOpening?.[currency] || 0) !== 0 ? 1 : 0);
  const tab = state.cashTab === 'HKD' ? 'HKD' : 'CNY';
  $('#cash-history-title').textContent = `${currencyLabel(tab)}资金流水`;
  $('#cash-history-sub').textContent = `${currencyLabel(tab)}账户 · 入金、出金、月费、校准与期初结转`;
  const head = '<div class="cash-row head"><small>时间</small><span>类型</span><span>备注</span><span>金额</span><span>操作</span></div>';
  const rows = [];
  const opening = Number(state.cashOpening?.[tab] || 0);
  if (opening !== 0) rows.push(`<div class="cash-row opening"><small>${state.cashStartedAt ? formatDate(state.cashStartedAt) : '-'}</small><span class="cash-kind">期初结转</span><span class="cash-note">起算日前已有持仓</span><strong class="cash-amt">${money(opening, tab)}</strong><span class="cash-action"></span></div>`);
  entries.filter(entry => currencyOf(entry) === tab).forEach(entry => {
    const deposit = entry.kind === 'deposit';
    const kindLabel = { deposit: '入金', withdraw: '出金', adjustment: '余额校准', monthly_fee: '月费' }[entry.kind] || entry.kind;
    rows.push(`<div class="cash-row"><small>${escapeHtml(formatDateTime(entry.created_at))}</small><span class="cash-kind${deposit ? ' dep' : ''}">${kindLabel}</span><span class="cash-note">${entry.note ? escapeHtml(entry.note) : '—'}</span><strong class="cash-amt">${deposit ? '+' : '-'}${absMoney(Number(entry.amount), tab)}</strong><span class="cash-action"><button class="text-action danger cash-delete" type="button" data-id="${escapeAttr(entry.id)}">删除</button></span></div>`);
  });
  el.innerHTML = rows.length ? head + rows.join('') : `<div class="cash-history-empty">还没有${tab === 'HKD' ? '港币' : '人民币'}资金记录，点「记一笔」开始。</div>`;
  $$('.cash-delete').forEach(button => button.addEventListener('click', () => deleteCashEntry(button.dataset.id)));
}

function cashModalValues() {
  return { currency: $('#cash-currency').value === 'HKD' ? 'HKD' : 'CNY', kind: $('#cash-kind').value === 'withdraw' ? 'withdraw' : 'deposit' };
}

function syncCashModalUI() {
  if (!$('#cash-modal')) return;
  const { currency, kind } = cashModalValues();
  const amount = Number($('#cash-amount')?.value || 0);
  const available = Number(state.cash?.[currency] || 0);
  $$('#cash-kind-tabs button').forEach(button => button.classList.toggle('active', button.dataset.cashKind === kind));
  $('#cash-currency-label').textContent = currencyLabel(currency);
  const previewLabel = $('#cash-preview-label');
  const previewValue = $('#cash-preview-value');
  const preview = $('#cash-preview');
  previewLabel.textContent = kind === 'deposit' ? '入金后可用' : '出金后可用';
  const bad = kind === 'withdraw' && amount > available;
  const showAfter = state.cashInitialized || kind === 'deposit';
  previewValue.textContent = amount > 0 && showAfter ? `${money(kind === 'deposit' ? available + amount : available - amount, currency)}${bad ? ' · 可用金额不足' : ''}` : '--';
  preview.classList.toggle('bad', amount > 0 && bad);
  $('#cash-save').disabled = !(amount > 0 && (kind === 'deposit' || (state.cashInitialized && amount <= available)));
}

function openCashModal(currency) {
  const target = currency === 'HKD' ? 'HKD' : 'CNY';
  $('#cash-currency').value = target;
  $('#cash-modal-title').textContent = `${currencyLabel(target)} · 入金 / 出金`;
  $('#cash-kind').value = 'deposit';
  $('#cash-amount').value = '';
  $('#cash-note').value = '';
  syncCashModalUI();
  openModal('#cash-modal');
  loadCash().then(syncCashModalUI);
}

function closeCashModal() { closeModal('#cash-modal'); }

function openCashHistory(currency) {
  state.cashTab = currency === 'HKD' ? 'HKD' : 'CNY';
  renderCashEntries();
  openModal('#cash-history-modal');
  loadCash();
}

function closeCashHistory() { closeModal('#cash-history-modal'); }

async function saveCashEntry() {
  const { currency, kind } = cashModalValues();
  const amount = Number($('#cash-amount').value);
  if (!applyValidation([[$('#cash-amount'), positiveError($('#cash-amount').value, '金额')]])) return;
  const available = Number(state.cash?.[currency] || 0);
  if (kind === 'withdraw' && amount > available) {
    applyValidation([[$('#cash-amount'), `出金金额不能超过可用 ${money(available, currency)}`]]);
    return;
  }
  try {
    await request('/api/cash/entries', { method: 'POST', body: { currency, kind, amount, note: $('#cash-note').value.trim() } });
    toast(kind === 'deposit' ? '入金已记录' : '出金已记录');
    $('#cash-amount').value = '';
    $('#cash-note').value = '';
    await loadCash();
    syncCashModalUI();
    if (state.selectedSecurity) renderFeePreview();
  } catch (error) { toast(error.message, true); }
}

async function deleteCashEntry(id) {
  if (!await confirmDialog('删除后不可恢复，确认删除这条资金记录？', '删除资金记录')) return;
  try {
    await request(`/api/cash/entries/${encodeURIComponent(id)}`, { method: 'DELETE' });
    toast('资金记录已删除');
    await loadCash();
    if (state.selectedSecurity) renderFeePreview();
  } catch (error) { toast(error.message, true); }
}

function renderFeeRules() {
  const markets = [{ key: 'a', title: 'A 股', subtitle: '上交所 · 深交所 · 北交所 · CNY' }, { key: 'hk', title: '港股', subtitle: '港交所 · HKD' }];
  $('#fee-rules-container').innerHTML = markets.map(market => `<article class="fee-market-card${market.key === 'hk' ? ' fee-market-card--waiver' : ''}"><div class="fee-market-head"><div><h3>${market.title}</h3><small>${market.subtitle}</small></div><div class="fee-market-side">${market.key === 'hk' ? '<label class="fee-waiver-limit"><span>每月免收交易额</span><span class="field-wrap"><input id="fee-waiver-limit-hk" class="fee-input" type="number" min="0" step="any" value="' + escapeAttr(plainNumber(state.feeWaiverLimits?.hk || 0)) + '"><span class="field-currency">HKD</span></span></label>' : ''}<small>生效日期由服务器管理</small></div></div>${market.key === 'hk' ? '<p class="fee-waiver-usage" id="fee-waiver-usage-hk">本月已用 -- · 剩余 --</p>' : ''}${market.key === 'hk' ? '<p class="fee-waiver-note">勾选「额度内免收」的费用，跨线那一笔整笔免收，下一笔起按原方式计费；每月 1 日 00:00 重置；填 0 表示不限制。</p>' : ''}<div class="table-scroll"><table class="fee-table"><thead><tr><th>费用项目</th><th>方向</th><th>收费方式</th><th>费率 / 金额</th><th>最低收费</th><th>最高收费</th><th>取整</th>${market.key === 'hk' ? '<th>额度内免收</th>' : ''}</tr></thead><tbody>${(state.feeDisplay[market.key] || []).map((entry, index) => { const rule = entry.rep || {}; const isRate = ['rate', 'ratio', 'ratio_min', 'ratio_min_max'].includes(rule.calc_type) || rule.type === 'rate' || rule.type === 'ratio'; const dir = entry.both ? '双向' : entry.sides[0] === 'sell' ? '卖出' : '买入'; return `<tr data-market="${market.key}" data-index="${index}"><td data-label="费用项目">${escapeHtml(entry.name)}</td><td data-label="方向">${dir}</td><td data-label="收费方式"><select class="fee-select fee-type"><option value="zero" ${rule.calc_type === 'zero' || rule.type === 'none' ? 'selected' : ''}>0 / 不收取</option><option value="fixed" ${rule.calc_type === 'fixed' || rule.type === 'fixed' ? 'selected' : ''}>固定金额</option><option value="rate" ${isRate ? 'selected' : ''}>按比例</option><option value="included" ${rule.included || rule.type === 'included' ? 'selected' : ''}>已包含</option></select></td><td data-label="费率 / 金额"><input class="fee-input fee-value" type="number" step="any" min="0" value="${escapeAttr(plainNumber(isRate ? rule.rate ?? 0 : rule.fixed_amount ?? rule.amount ?? rule.value ?? 0))}"></td><td data-label="最低收费"><input class="fee-input fee-min" type="number" step="any" min="0" value="${escapeAttr(plainNumber(rule.min_fee ?? rule.minimum ?? 0))}"></td><td data-label="最高收费"><input class="fee-input fee-max" type="number" step="any" min="0" value="${escapeAttr(plainNumber(rule.max_fee ?? rule.maximum ?? 0))}"></td><td data-label="取整"><select class="fee-select fee-round"><option value="cent">按分</option><option value="integer_up" ${rule.rounding === 'integer_up' || rule.rounding === 'ceil' ? 'selected' : ''}>向上取整</option><option value="floor" ${rule.rounding === 'floor' ? 'selected' : ''}>向下取整</option><option value="ceil_unit" ${rule.rounding === 'ceil_unit' || rule.rounding === 'ceil_dollar' ? 'selected' : ''}>向上取整到元</option></select></td>${market.key === 'hk' ? '<td data-label="额度内免收"><label class="fee-waive"><input class="fee-waived" type="checkbox" ' + (rule.waived ? 'checked' : '') + '><span>额度内免收</span></label></td>' : ''}</tr>`; }).join('') || '<tr><td colspan="' + (market.key === 'hk' ? 8 : 7) + '" class="muted center">暂无规则</td></tr>'}</tbody></table></div></article>`).join('');
}

async function saveSettings() {
  try {
    for (const market of ['a', 'hk']) {
      const rows = [];
      const display = state.feeDisplay[market] || [];
      $$(`tr[data-market="${market}"]`).forEach(row => { const entry = display[Number(row.dataset.index)] || { name: '', sides: ['buy'], configs: {} }; const type = $('.fee-type', row).value; const value = Math.max(0, Number($('.fee-value', row).value || 0)); const minimum = Math.max(0, Number($('.fee-min', row).value || 0)); const maximum = Math.max(0, Number($('.fee-max', row).value || 0)); $('.fee-value', row).value = value; $('.fee-min', row).value = minimum; $('.fee-max', row).value = maximum; const rounding = $('.fee-round', row).value; const waived = !!$('.fee-waived', row)?.checked; const rateCalc = minimum > 0 && maximum > 0 ? 'ratio_min_max' : minimum > 0 ? 'ratio_min' : maximum > 0 ? 'ratio_max' : 'ratio'; for (const side of entry.sides) { const old = entry.configs[side] || entry.rep || {}; rows.push({ ...old, calc_type: type === 'rate' ? rateCalc : type, rate: type === 'rate' ? plainNumber(value) : 0, fixed_amount: type === 'fixed' ? plainNumber(value) : 0, min_fee: plainNumber(minimum), max_fee: plainNumber(maximum), rounding, included: type === 'included', waived, side, name: entry.name }); } });
      if (!rows.length) continue;
      const waiverLimit = market === 'hk' ? Math.max(0, Number($('#fee-waiver-limit-hk')?.value || 0)) : null;
      const body = { market: market === 'a' ? 'A' : 'HK', rules: rows };
      if (waiverLimit != null) body.waiver_limit = waiverLimit;
      await request('/api/fees', { method: 'PUT', body });
      state.feeRules[market] = rows;
      state.feeDisplay[market] = mergeFeeSides(rows);
      if (waiverLimit != null) state.feeWaiverLimits.hk = waiverLimit;
    }
    await request('/api/settings', { method: 'PUT', body: { cost_method: $('#cost-method').value } });
    invalidateBoard();
    toast('设置已保存');
    renderFeeRules();
    renderFeePreview();
    await loadDashboard();
    renderFeePreview();
    loadFeeWaiverUsage();
  } catch (error) { toast(error.message, true); }
}

function syncFeeWaiverUsage() {
  const el = $('#fee-waiver-usage-hk');
  if (!el) return;
  const input = $('#fee-waiver-limit-hk');
  const limit = Math.max(0, Number(input?.value || state.feeWaiverLimits?.hk || 0));
  const date = beijingToday();
  const usage = state.feeUsage?.HK;
  const used = usage && usage.date === date ? Number(usage.used) : null;
  if (used == null) { el.textContent = '本月已用 -- · 剩余 -- · 本年交易 -- 次'; return; }
  const remaining = limit > 0 ? Math.max(limit - used, 0) : null;
  const yearText = Number(usage.yearRequired || 0) > 0 ? ` · 本年港股交易 ${Number(usage.yearTrades || 0)} / ${Number(usage.yearRequired)} 次` : '';
  el.textContent = `本月（${date.slice(0, 7)}）已用 ${money(used, 'HKD')}${remaining == null ? ' · 不限额度' : ` · 剩余 ${money(remaining, 'HKD')}`}${yearText}`;
}

async function loadFeeWaiverUsage() {
  const el = $('#fee-waiver-usage-hk');
  if (!el) return;
  el.textContent = '本月已用 -- · 剩余 -- · 本年交易 -- 次';
  try {
    const date = beijingToday();
    const data = await request(`/api/fees/usage?market=HK&date=${encodeURIComponent(date)}`);
    state.feeUsage.HK = {
      date, limit: Number(data.limit || 0), used: Number(data.used || 0),
      yearTrades: Number(data.year_trades || 0), yearRequired: Number(data.year_required || 0),
    };
    state.feeWaiverLimits.hk = Number(data.limit || 0);
    syncFeeWaiverUsage();
  } catch { /* 保持占位，下一次打开设置时重试 */ }
}

function openSettings() { openModal('#settings-modal'); renderFeeRules(); loadFeeWaiverUsage(); }

const AUDIT_PAGE_SIZE = 20;
const AUDIT_WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function auditMenuChips(menus) {
  const total = menus.reduce((sum, item) => sum + Number(item.count || 0), 0);
  const list = [{ menu: '', menu_label: '全部', count: total }, ...menus];
  return list.map(item => `<button class="audit-chip${item.menu === state.auditMenu ? ' active' : ''}" type="button" data-menu="${escapeAttr(item.menu)}">${escapeHtml(item.menu_label)} <i>${Number(item.count || 0)}</i></button>`).join('');
}

async function loadAuditLogs(page = 1) {
  const box = $('#audit-log-list');
  if (!box) return;
  const hasRows = box.dataset.loaded === '1';
  if (hasRows) {
    box.classList.add('audit-loading');
    $('#audit-prev').disabled = true;
    $('#audit-next').disabled = true;
  } else {
    box.innerHTML = '<div class="muted" style="padding:18px">加载中…</div>';
  }
  try {
    const current = Math.max(1, page);
    const params = new URLSearchParams({ limit: String(AUDIT_PAGE_SIZE), offset: String((current - 1) * AUDIT_PAGE_SIZE) });
    if (state.auditMenu) params.set('menu', state.auditMenu);
    if (state.auditQuery) params.set('q', state.auditQuery);
    const data = await request(`/api/audit-logs?${params}`);
    const logs = asArray(data, ['logs', 'items']);
    const menus = asArray(data, ['menus']);
    const total = Math.max(0, Number(data?.total) || 0);
    const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
    state.auditPage = Math.min(current, pages);
    const signature = JSON.stringify([state.auditMenu, menus]);
    if (signature !== state.auditMenuSignature) {
      state.auditMenuSignature = signature;
      $('#audit-menus').innerHTML = auditMenuChips(menus);
    }
    if (!logs.length) {
      const filtered = Boolean(state.auditQuery || state.auditMenu);
      box.innerHTML = `<div class="empty-state">${filtered ? '没有符合条件的操作记录。' : '还没有操作记录。'}</div>`;
    } else {
      const groups = [];
      logs.forEach(item => {
        const [date, time] = formatDateTime(item.created_at).split(' ');
        let group = groups.find(entry => entry.date === date);
        if (!group) { group = { date, items: [] }; groups.push(group); }
        group.items.push({ ...item, time });
      });
      box.innerHTML = groups.map(group => {
        const weekday = AUDIT_WEEKDAYS[new Date(`${group.date}T00:00:00`).getDay()] || '';
        return `<div class="audit-day"><b>${escapeHtml(group.date)} ${weekday}</b><span>${group.items.length} 条</span></div>` + group.items.map(item => {
          const unknown = item.menu === 'other';
          const actionLabel = item.action_label || item.action;
          const desc = item.summary ? `<b>${escapeHtml(actionLabel)}</b> · ${escapeHtml(item.summary)}` : `<b>${escapeHtml(actionLabel)}</b>`;
          return `<div class="audit-simple-row"><span class="audit-time">${escapeHtml(item.time || '')}</span><span><span class="audit-menu-tag${unknown ? ' unknown' : ''}">${escapeHtml(item.menu_label || '其他')}</span></span><span class="audit-desc">${desc}</span></div>`;
        }).join('');
      }).join('');
    }
    $('#audit-page-info').textContent = `第 ${state.auditPage} / ${pages} 页 · 共 ${total} 条`;
    $('#audit-prev').disabled = state.auditPage <= 1;
    $('#audit-next').disabled = state.auditPage >= pages || total === 0;
    box.dataset.loaded = '1';
    box.classList.remove('audit-loading');
    const scroller = $('#audit-modal .audit-scroll');
    if (scroller) scroller.scrollTop = 0;
  } catch (error) {
    box.classList.remove('audit-loading');
    $('#audit-prev').disabled = state.auditPage <= 1;
    $('#audit-next').disabled = false;
    box.innerHTML = `<div class="muted" style="padding:18px">${escapeHtml(error.message)}</div>`;
  }
}
function closeSettings() { closeModal('#settings-modal'); }
function openAuditLog() {
  state.auditMenu = '';
  state.auditQuery = '';
  state.auditPage = 1;
  state.auditMenuSignature = '';
  const box = $('#audit-log-list');
  if (box) { delete box.dataset.loaded; box.classList.remove('audit-loading'); }
  $('#audit-search').value = '';
  const actor = ($('#account-name')?.textContent || '').trim() || '-';
  $('#audit-actor').textContent = `操作人：${actor}`;
  openModal('#audit-modal');
  loadAuditLogs(1);
}
function closeAuditLog() { closeModal('#audit-modal'); }
