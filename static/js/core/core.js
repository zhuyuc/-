/* js/core/core.js — Quiet Terminal v2 | split from app.js [(1, 386)] */
const state = {
  user: null,
  holdings: [],
  trades: [],
  expandedFees: new Set(),
  auditPage: 1,
  auditMenu: '',
  auditQuery: '',
  auditMenuSignature: '',
  reviewScope: 'all',
  selectedSecurity: null,
  market: 'all',
  side: 'buy',
  feeRules: { a: [], hk: [] },
  feeDisplay: { a: [], hk: [] },
  feeWaiverLimits: { a: 0, hk: 0 },
  feeUsage: {},
  feeUsagePromises: {},
  range: '3m',
  board: null,
  boardRange: '6m',
  boardCache: {},
  boardCardRange: {},
  boardGeom: {},
  boardAt: 0,
  boardVersion: 0,
  boardPromises: {},
  watch: null,
  watchMarket: 'all',
  watchStatus: 'all',
  watchRange: '6m',
  watchCache: {},
  watchCardRange: {},
  watchDetail: null,
  watchSecurity: null,
  watchMode: 'create',
  watchEditId: null,
  watchNoteMode: 'create',
  watchNoteId: null,
  watchNoteCurrent: null,
  watchNotes: [],
  watchAt: 0,
  watchVersion: 0,
  watchPromises: {},
  tradesPage: { limit: 200, offset: 0, total: 0 },
  historyTrades: [],
  historyTotal: 0,
  historyPage: 0,
  historyPageSize: 12,
  historySide: '',
  notesPage: { limit: 20, offset: 0, total: 0 },
  chartSecurity: null,
  chartPrices: [],
  hover: null,
  reviews: [],
  reviewsLoaded: false,
  reviewsAt: 0,
  reviewsVersion: 0,
  reviewsPromise: null,
  menuPrefetched: false,
  reviewSecurity: null,
  reviewPeriod: '',
  reviewEditId: null,
  reviewMode: 'create',
  tplanSecurity: null,
  tplanDirection: 'buy_first',
  tplanLastBody: null,
  tplanEditId: null,
  tplans: [],
  tplanStatus: 'all',
  tplanSearch: '',
  tfeedbackId: null,
  planCandidates: [],
  planLinkPick: 0,
  cash: { CNY: 0, HKD: 0 },
  cashTab: 'CNY',
  cashInitialized: false,
  cashEntries: [],
  stalePriceIds: new Set(),
  tradeFeeTotal: 0
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const HOLDINGS_SKELETON = '<div class="skeleton-view skeleton-holdings" aria-hidden="true">' + Array.from({ length: 4 }, () => '<div class="skeleton-holding"><span class="skeleton-line"></span><span class="skeleton-line w70"></span><span class="skeleton-line w55"></span><span class="skeleton-line w55"></span><span class="skeleton-line w70"></span><span class="skeleton-line w50"></span></div>').join('') + '</div>';

const MENU_CACHE_TTL = 30000;

function isActivePage(page) { return !!document.querySelector(`#page-${page}.active-page`); }

function invalidateBoard() {
  state.boardVersion++;
  state.board = null;
  state.boardAt = 0;
  state.boardCache = {};
  state.boardPromises = {};
  state.boardCardRange = {};
}

function invalidateWatch() {
  state.watchVersion++;
  state.watch = null;
  state.watchAt = 0;
  state.watchCache = {};
  state.watchPromises = {};
  state.watchCardRange = {};
}

function invalidateReviews() {
  state.reviewsVersion++;
  state.reviewsAt = 0;
  state.reviewsPromise = null;
}

function resetMenuCaches() {
  invalidateBoard();
  invalidateWatch();
  invalidateReviews();
  state.reviews = [];
  state.reviewsLoaded = false;
  state.menuPrefetched = false;
}

function reloadActiveMenus() {
  if (isActivePage('board')) loadBoard();
  if (isActivePage('watch')) loadWatch();
}

function prefetchMenus() {
  if (!document.documentElement.classList.contains('authed')) return;
  if (!state.board) fetchBoard(state.boardRange).catch(() => {});
  if (!state.watch) fetchWatch(state.watchRange).catch(() => {});
}

function beijingParts(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getTime() + 8 * 3600 * 1000);
}

function beijingToday() {
  const date = beijingParts(Date.now());
  const pad = n => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

const today = beijingToday();

function unwrap(payload) {
  if (payload && Object.prototype.hasOwnProperty.call(payload, 'data')) return payload.data;
  return payload;
}

async function request(path, options = {}) {
  const { authRedirect = true, ...rest } = options;
  const config = { credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(rest.headers || {}) }, ...rest };
  if (config.body && typeof config.body !== 'string') config.body = JSON.stringify(config.body);
  let response;
  try { response = await fetch(path, config); }
  catch { throw new Error('无法连接服务，请确认服务已启动'); }
  if (response.status === 401 && authRedirect) {
    window.location.reload();
    return new Promise(() => {});
  }
  let payload = null;
  try { payload = await response.json(); } catch { payload = null; }
  if (!response.ok) throw new Error(payload?.detail || payload?.message || payload?.error || `请求失败（${response.status}）`);
  return unwrap(payload);
}

function toast(message, danger = false) {
  const node = $('#toast');
  node.textContent = message;
  node.style.background = danger ? 'var(--red)' : 'var(--toast)';
  node.classList.add('show');
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => node.classList.remove('show'), 2800);
}

const modalReturnFocus = [];

let modalZTop = 30;

function openModal(selector) {
  const el = $(selector);
  if (!el || !el.classList.contains('hidden')) return el;
  el.style.zIndex = String(++modalZTop);
  modalReturnFocus.push(document.activeElement);
  el.classList.remove('hidden');
  if (!el.contains(document.activeElement)) { const first = focusablesIn(el)[0]; if (first) first.focus(); }
  return el;
}

function closeModal(selector) {
  const el = $(selector);
  if (!el || el.classList.contains('hidden')) return false;
  el.classList.add('hidden');
  if (!$$('.modal').some(node => !node.classList.contains('hidden'))) modalZTop = 30;
  const trigger = modalReturnFocus.pop();
  if (trigger && trigger.isConnected) trigger.focus();
  return true;
}

function focusablesIn(root) {
  return $$('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[contenteditable="true"],[tabindex]:not([tabindex="-1"])', root)
    .filter(el => el === document.activeElement || el.offsetWidth > 0 || el.offsetHeight > 0);
}

function bindModalFocusTrap() {
  document.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const open = $$('.modal').filter(modal => !modal.classList.contains('hidden'));
    if (!open.length) return;
    const modal = open[open.length - 1];
    const items = focusablesIn(modal);
    if (!items.length) { event.preventDefault(); return; }
    const active = document.activeElement;
    if (!modal.contains(active)) { event.preventDefault(); items[0].focus(); return; }
    if (event.shiftKey && active === items[0]) { event.preventDefault(); items[items.length - 1].focus(); }
    else if (!event.shiftKey && active === items[items.length - 1]) { event.preventDefault(); items[0].focus(); }
  });
}

function setFieldError(el, message) {
  if (!el) return;
  const holder = el.closest('label') || el.closest('.field-wrap') || el.parentElement;
  const slot = holder ? holder.querySelector(':scope > .field-error') : null;
  if (message) {
    let node = slot;
    if (!node && holder) {
      node = document.createElement('span');
      node.className = 'field-error';
      node.setAttribute('role', 'alert');
      holder.appendChild(node);
    }
    if (node) node.textContent = message;
    el.classList.add('invalid');
    el.setAttribute('aria-invalid', 'true');
  } else {
    if (slot) slot.remove();
    el.classList.remove('invalid');
    el.removeAttribute('aria-invalid');
  }
}

function applyValidation(checks) {
  let firstBad = null;
  checks.forEach(([el, message]) => { setFieldError(el, message || ''); if (message && !firstBad) firstBad = el; });
  if (firstBad) firstBad.focus();
  return !firstBad;
}

function positiveError(value, label) {
  const text = String(value ?? '').trim();
  if (!text) return `请填写${label}`;
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed <= 0) return `${label}必须大于 0`;
  return '';
}

function formatMarketCap(value, currency) {
  if (value == null || value === '') return '--';
  const yi = Number(value);
  if (!Number.isFinite(yi) || yi <= 0) return '--';
  const prefix = currency === 'HKD' ? 'HK$' : '¥';
  return yi >= 10000 ? `${prefix}${(yi / 10000).toFixed(2)}万亿` : `${prefix}${yi.toFixed(2)}亿`;
}

function editorError(editor, label) {
  const empty = !(editor.textContent || '').trim();
  setFieldError(editor, empty ? `${label}不能为空` : '');
  if (empty) editor.focus();
  return !empty;
}

function setRefreshing(selector, on) {
  const el = $(selector);
  if (!el) return;
  const skeleton = !!el.querySelector('.skeleton-view') || !!el.closest('.is-loading');
  el.classList.toggle('refreshing', on && !skeleton);
  if (on) el.setAttribute('aria-busy', 'true');
  else el.removeAttribute('aria-busy');
}

function setDashboardSkeleton(on) {
  const page = $('#page-overview');
  if (!page) return;
  page.classList.toggle('is-loading', !!on);
  if (on) {
    page.setAttribute('aria-busy', 'true');
    ['#hero-cny-total', '#hero-hkd-total', '#hero-cny-value', '#hero-hkd-value', '#hero-cny-pnl', '#hero-hkd-pnl', '#hero-cny-cash', '#hero-hkd-cash', '#realized-pnl', '#unrealized-pnl', '#holding-count'].forEach(selector => {
      const el = $(selector);
      if (el) el.textContent = '--';
    });
  } else {
    page.removeAttribute('aria-busy');
  }
}

function skeletonBoardCards(count = 2, metricCount = 3) {
  const metrics = Array.from({ length: metricCount }, () => '<div><span class="skeleton-line w50"></span><span class="skeleton-line w70"></span></div>').join('');
  return Array.from({ length: count }, () => `<article class="skeleton-view skeleton-board-card" aria-hidden="true"><div class="skeleton-board-head"><div><span class="skeleton-line w45"></span><span class="skeleton-line w28"></span></div><span class="skeleton-line w20"></span></div><div class="skeleton-board-metrics${metricCount === 4 ? ' four' : ''}">${metrics}</div><div class="skeleton-chart"></div></article>`).join('');
}

function roundHalfUp3(value) { const n = Math.abs(Number(value)); if (n < 1e-6) return 0; const mag = Number(`${n}e3`); return Number(`${Math.round(mag)}e-3`); }

function money(value, currency = 'CNY') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '--';
  const n = Number(value); const abs = roundHalfUp3(n);
  return `${n < 0 && abs > 0 ? '-' : ''}${absMoney(abs, currency)}`;
}

function absMoney(abs, currency = 'CNY') {
  return `${currency === 'HKD' ? 'HK$' : '¥'}${abs.toLocaleString('zh-CN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`;
}

function priceMoney(value, currency = 'CNY') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '--';
  const digits = currency === 'HKD' ? 3 : 2;
  const n = Number(value);
  return `${n < 0 ? '-' : ''}${currency === 'HKD' ? 'HK$' : '¥'}${Math.abs(n).toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

function priceBadge(item) {
  if (!item) return '';
  const securityId = item.security_id ?? item.id;
  const stale = item.price_stale === true || (securityId != null && state.stalePriceIds.has(String(securityId)));
  if (stale) {
    const date = item.price_date ? String(item.price_date).slice(5) : '';
    const title = item.price_date ? `行情日期 ${item.price_date}，未更新到最新交易日` : '行情未更新，沿用最近一次价格';
    return `<span class="price-flag" title="${escapeAttr(title)}">旧价${date ? ` ${escapeHtml(date)}` : ''}</span>`;
  }
  if (item.price_status === 'seed') return '<span class="price-flag" title="参考价，无行情日期">参考价</span>';
  return '';
}

function tplanPriceValue(value, currency = 'CNY') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '';
  return Number(value).toFixed(currency === 'HKD' ? 3 : 2);
}

function number(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '--';
  return Number(value).toLocaleString('zh-CN', { maximumFractionDigits: digits });
}

function plainNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value ?? 0);
  if (n === 0) return '0';
  return n.toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
}

function pnlClass(value) { const n = Number(value); return n > 0 ? 'positive' : n < 0 ? 'negative' : 'muted'; }
function signedMoney(value, currency = 'CNY') { const n = Number(value); const abs = roundHalfUp3(n); const sign = n < 0 && abs > 0 ? '-' : n > 0 && abs > 0 ? '+' : ''; return `${sign}${absMoney(abs, currency)}`; }
function asArray(value, keys = []) {
  if (Array.isArray(value)) return value;
  for (const key of keys) if (Array.isArray(value?.[key])) return value[key];
  return [];
}

// 移动端只吸顶菜单条：吸顶时把品牌/账号行推到视口上方，复盘二级菜单再按菜单条高度下移。
function syncMobileNavHeight() {
  const sidebar = document.querySelector('.sidebar');
  if (!sidebar) return;
  const nav = sidebar.querySelector('.main-nav');
  const mobile = window.matchMedia('(max-width: 620px)').matches;
  const sidebarRect = sidebar.getBoundingClientRect();
  const offset = mobile && nav ? Math.max(0, Math.round(nav.getBoundingClientRect().top - sidebarRect.top)) : 0;
  const visible = mobile ? Math.max(0, Math.ceil(sidebarRect.height - offset)) : 0;
  document.documentElement.style.setProperty('--mobile-nav-offset', `${offset}px`);
  document.documentElement.style.setProperty('--mobile-nav-height', `${visible}px`);
}

function showAuth() {
  document.documentElement.classList.remove('authed');
  resetMenuCaches();
  $('#boot-view')?.classList.add('hidden');
  $('#auth-view').classList.remove('hidden');
  $('#app-view').classList.add('hidden');
}

function showApp(user) {
  document.documentElement.classList.add('authed');
  $('#boot-view')?.classList.add('hidden');
  const previousId = state.user?.id;
  state.user = user || {};
  if (previousId != null && String(previousId) !== String(state.user.id)) resetMenuCaches();
  $('#auth-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');
  const name = state.user.username || state.user.name || '本地账号';
  $('#account-name').textContent = name;
  $('#account-avatar').textContent = name.slice(0, 1).toUpperCase();
  syncMobileNavHeight();
  state.stalePriceIds = new Set();
  setDashboardSkeleton(true);
  const holdings = $('#holdings-container');
  if (holdings) holdings.innerHTML = HOLDINGS_SKELETON;
  const firstLoad = loadDashboard();
  syncPrices({ quiet: true }).then(async result => {
    try { await firstLoad; } catch { /* 首屏失败已提示 */ }
    if (result?.updated > 0 || (result?.stale || []).length) {
      invalidateBoard();
      invalidateWatch();
      reloadActiveMenus();
      loadDashboard({ priceOnly: true, silent: true });
      setTimeout(prefetchMenus, 200);
    }
  }, () => {});
}

function syncStamp() { return new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }); }

function markSyncState(text, degraded) {
  const el = $('#last-sync');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('sync-degraded', !!degraded);
}

async function syncPrices(options = {}) {
  const quiet = !!options.quiet;
  let result;
  try {
    result = await request('/api/prices/sync', { method: 'POST' });
  } catch (error) {
    markSyncState(`行情更新失败 ${syncStamp()}`, true);
    if (!quiet) toast(`行情更新失败：${error.message}`, true);
    throw error;
  }
  const staleIds = Array.isArray(result?.stale) ? result.stale : [];
  state.stalePriceIds = new Set(staleIds.map(String));
  const stale = staleIds.length;
  const skipped = result?.skipped_markets || [];
  if (result?.degraded) {
    markSyncState(`${syncStamp()} 行情不完整，${stale} 只沿用旧价`, true);
    if (!quiet) toast(`行情获取不完整，${stale} 只股票仍显示最近一次保存的价格`, true);
  } else {
    markSyncState(`${result.updated > 0 ? '已更新' : '已检查'} ${syncStamp()}`, false);
  }
  if (skipped.length && !result?.degraded && !quiet) toast(`${skipped.map(m => m === 'hk' ? '港股' : 'A股').join('、')}当前时段暂无交易，沿用最近交易价`);
  return result;
}

function settle(promise) {
  return promise.then(value => ({ value }), error => ({ error }));
}

async function loadDashboard(options = {}) {
  const silent = !!options.silent;
  const priceOnly = !!options.priceOnly;
  if (!silent) {
    setRefreshing('#holdings-container', true);
    setRefreshing('.summary-grid', true);
  }
  const mainTask = settle(priceOnly
    ? request('/api/portfolio')
    : Promise.all([request('/api/portfolio'), request(tradesUrl(0)), request('/api/cash')]));
  const feesTask = priceOnly ? null : settle(Promise.all(['A', 'HK'].map(market => request(`/api/fees?market=${market}`))));
  const reviewTask = priceOnly ? null : settle(fetchReviews());
  try {
    const main = await mainTask;
    if (main.error) throw main.error;
    if (priceOnly) {
      const portfolio = main.value;
      state.holdings = asArray(portfolio, ['holdings', 'positions', 'items']);
      syncSellAvailability();
      renderOverview(portfolio);
      state.costMethod = portfolio?.cost_method || state.costMethod || 'moving_average';
      if (portfolio?.cost_method) $('#cost-method').value = portfolio.cost_method;
      return;
    }
    const [portfolio, trades, cash] = main.value;
    state.holdings = asArray(portfolio, ['holdings', 'positions', 'items']);
    syncSellAvailability();
    state.trades = asArray(trades, ['trades', 'items']);
    state.tradesPage.total = Number(trades.total ?? state.trades.length);
    state.tradesPage.offset = state.trades.length;
    applyCash(cash);
    renderOverview(portfolio);
    if (!state.menuPrefetched) {
      state.menuPrefetched = true;
      setTimeout(prefetchMenus, 400);
    }
    state.costMethod = portfolio?.cost_method || state.costMethod || 'moving_average';
    if (portfolio?.cost_method) $('#cost-method').value = portfolio.cost_method;
  } catch (error) {
    if (!silent) {
      toast(error.message, true);
      $('#holdings-container').innerHTML = `<div class="empty-state">暂时无法加载持仓数据。${escapeHtml(error.message)}<button class="secondary empty-retry" type="button">重试</button></div>`;
      $('#holdings-container .empty-retry')?.addEventListener('click', () => loadDashboard());
    }
  } finally {
    setDashboardSkeleton(false);
    if (!silent) {
      setRefreshing('#holdings-container', false);
      setRefreshing('.summary-grid', false);
    }
  }
  if (priceOnly) return;
  const fees = await feesTask;
  if (!fees.error) {
    try {
      const [a, hk] = fees.value;
      state.feeRules.a = asArray(a, ['rules', 'items']).map(rule => ({ ...rule, market: rule.market || 'SH' }));
      state.feeRules.hk = asArray(hk, ['rules', 'items']).map(rule => ({ ...rule, market: rule.market || 'HK' }));
      state.feeWaiverLimits = { a: Number(a.waiver_limit || 0), hk: Number(hk.waiver_limit || 0) };
      state.feeDisplay.a = mergeFeeSides(state.feeRules.a);
      state.feeDisplay.hk = mergeFeeSides(state.feeRules.hk);
      renderFeeRules();
      renderFeePreview();
    } catch (error) { renderFeeRules(); renderFeePreview(); }
  } else {
    renderFeeRules();
    renderFeePreview();
  }
  const reviews = await reviewTask;
  if (!reviews.error) renderReviewScopeMenu();
}

