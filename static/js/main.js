/* js/main.js — Quiet Terminal v2 | split from app.js [(2540, 2571), (2676, 2866)] */
const ROUTE_PAGES = { '/': 'overview', '/overview': 'overview', '/board': 'board', '/watch': 'watch', '/trade': 'trade', '/review': 'review' };
function routePage() { return ROUTE_PAGES[location.pathname] || 'overview'; }
function syncRoute(page) {
  const url = `/${page}`;
  if (location.pathname !== url) history.replaceState(null, '', url);
  if (location.search) history.replaceState(null, '', url);
}

function reportClientError(source, error) {
  try {
    const payload = JSON.stringify({
      source,
      message: String(error?.message || error || ''),
      stack: String(error?.stack || ''),
      url: location.href,
      ua: navigator.userAgent,
    });
    fetch('/api/client-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
  } catch { /* ignore */ }
}
window.addEventListener('error', event => reportClientError('window', event.error || event.message));
window.addEventListener('unhandledrejection', event => reportClientError('promise', event.reason));

function navigate(page) {
  $$('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.page === page));
  $$('.page').forEach(section => section.classList.toggle('active-page', section.id === `page-${page}`));
  const titles = { overview: '持仓总览', board: '盈亏看板', watch: '建仓跟踪', trade: '记录交易', review: '复盘总结' };
  const subs = {
    overview: '人民币与港币账户 · 数据本地保存',
    board: '按股票查看浮动盈亏、买卖点与区间',
    watch: '目标价、跟进记录与建仓',
    trade: '买入 / 卖出 · 费用自动计算',
    review: '按企业整理复盘与持仓周期'
  };
  $('#page-title').textContent = titles[page] || '持仓总览';
  const sub = $('#page-sub');
  if (sub) sub.textContent = subs[page] || '';
  syncRoute(page);
  $('.top-actions').classList.toggle('hidden', page === 'trade' || page === 'review');
  $('#review-tools-bar').classList.toggle('hidden', page !== 'review');
  $('#trade-tools-bar').classList.toggle('hidden', page !== 'trade');
  if (page === 'overview') drawChart();
  if (page === 'review') showReview();
  if (page === 'board') showBoard();
  if (page === 'watch') showWatch();
}


async function doAuth(path, form, isRegister = false) {
  const data = Object.fromEntries(new FormData(form));
  const checks = [
    [form.querySelector('[name="username"]'), (data.username || '').trim() ? '' : '请填写用户名'],
    [form.querySelector('[name="password"]'), (data.password || '').length >= 6 ? '' : '密码至少 6 位'],
  ];
  if (isRegister) checks.push([form.querySelector('[name="confirm"]'), data.confirm === data.password ? '' : '两次输入的密码不一致']);
  if (!applyValidation(checks)) return;
  try {
    const user = await request(path, { method: 'POST', body: { username: data.username, password: data.password }, authRedirect: false });
    showApp(user?.account || user?.user || user); navigate(routePage()); toast(isRegister ? '账号创建成功' : '登录成功');
  } catch (error) { toast(error.message, true); }
}

function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
function escapeAttr(value) { return escapeHtml(value); }

document.addEventListener('DOMContentLoaded', async () => {
  if (location.search) history.replaceState(null, '', location.pathname || '/');
  $('#trade-date').value = today;
  const authForms = { login: $('#login-form'), register: $('#register-form'), reset: $('#reset-form') };
  const setAuthMode = mode => {
    Object.entries(authForms).forEach(([key, form]) => {
      form.classList.toggle('hidden', key !== mode);
      form.querySelectorAll('.field-error').forEach(node => node.remove());
      form.querySelectorAll('.invalid').forEach(node => node.classList.remove('invalid'));
    });
    $('#auth-aux-default').classList.toggle('hidden', mode !== 'login');
    $('#auth-aux-back').classList.toggle('hidden', mode === 'login');
    const first = authForms[mode]?.querySelector('input');
    if (first) first.focus();
  };
  $$('#auth-view [data-auth-mode]').forEach(button => button.addEventListener('click', () => setAuthMode(button.dataset.authMode)));
  $('#reset-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const checks = [
      [form.querySelector('[name="username"]'), (data.username || '').trim() ? '' : '请填写用户名'],
      [form.querySelector('[name="password"]'), (data.password || '').length >= 6 ? '' : '密码至少 6 位'],
      [form.querySelector('[name="confirm"]'), data.confirm === data.password ? '' : '两次输入的密码不一致'],
    ];
    if (!applyValidation(checks)) return;
    request('/api/password/reset', { method: 'POST', body: { username: data.username, password: data.password }, authRedirect: false })
      .then(() => { toast('密码已重置，请用新密码登录'); form.reset(); setAuthMode('login'); const input = $('#login-form [name="username"]'); if (input) input.value = data.username || ''; })
      .catch(error => toast(error.message, true));
  });
  $('#login-form').addEventListener('submit', event => { event.preventDefault(); doAuth('/api/login', event.currentTarget); });
  $$('#auth-view .password-toggle').forEach(button => button.addEventListener('click', () => {
    const input = button.closest('.field-wrap').querySelector('input');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.classList.toggle('visible', show);
    button.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
    button.setAttribute('aria-pressed', show ? 'true' : 'false');
  }));
  $('#register-form').addEventListener('submit', event => { event.preventDefault(); doAuth('/api/register', event.currentTarget, true); });
  $('#logout-btn').addEventListener('click', async () => { try { await request('/api/logout', { method: 'POST' }); } catch {} state.user = null; showAuth(); });
  $('#settings-btn').addEventListener('click', openSettings);
  $('#settings-close').addEventListener('click', closeSettings);
  $('#audit-btn').addEventListener('click', openAuditLog);
  $('#audit-close').addEventListener('click', closeAuditLog);
  $('#audit-prev').addEventListener('click', () => loadAuditLogs(state.auditPage - 1));
  $('#audit-next').addEventListener('click', () => loadAuditLogs(state.auditPage + 1));
  $('#audit-search').addEventListener('input', event => {
    state.auditQuery = event.target.value.trim();
    window.clearTimeout(loadAuditLogs.timer);
    loadAuditLogs.timer = window.setTimeout(() => loadAuditLogs(1), 240);
  });
  $('#audit-menus').addEventListener('click', event => {
    const chip = event.target.closest('.audit-chip');
    if (!chip) return;
    state.auditMenu = chip.dataset.menu || '';
    $$('#audit-menus .audit-chip').forEach(item => item.classList.toggle('active', (item.dataset.menu || '') === state.auditMenu));
    loadAuditLogs(1);
  });
  $('#open-history-btn').addEventListener('click', openHistory);
  $('#history-close').addEventListener('click', closeHistory);
  $('#open-review-btn').addEventListener('click', () => {
    if (state.reviewScope !== 'all') {
      const latest = reviewScopeGroups().find(item => item.security_id === state.reviewScope);
      if (latest) { openReviewModal('create', null, { security_id: latest.security_id, name: latest.name, code: latest.code, exchange: latest.exchange, currency: latest.currency, period: latest.holding_period }); return; }
    }
    openReviewModal('create');
  });
  $('#review-close').addEventListener('click', closeReviewModal);
  $('#review-cancel').addEventListener('click', closeReviewModal);
  $('#review-save').addEventListener('click', saveReview);
  $('#review-edit').addEventListener('click', () => { const current = state.reviews.find(item => String(item.id) === String(state.reviewEditId)); if (current) openReviewModal('edit', current); });
  $('#review-filter').addEventListener('input', renderReviews);
  $('#review-period').addEventListener('change', renderReviews);
  bindSecurityCombo({ inputSel: '#review-security-search', listSel: '#review-security-results', chipSel: '#review-selected-security', getState: () => state.reviewSecurity, search: searchReviewSecurities, heldOnly: () => false, onHolding: selectReviewSecurity, onSecurity: selectReviewSecurity });
  $$('#review-periods button').forEach(button => button.addEventListener('click', () => { if ($('#review-periods').classList.contains('locked')) return; state.reviewPeriod = button.dataset.period; $$('#review-periods button').forEach(item => item.classList.toggle('active', item === button)); }));
  bindReviewToolbar();
  $('#open-tplan-btn').addEventListener('click', () => openTplanModal());
  $('#open-tplans-btn').addEventListener('click', openTplansModal);
  $('#quick-trade-btn').addEventListener('click', () => navigate('trade'));
  $('#tplan-close').addEventListener('click', closeTplanModal);
  $('#tplans-close').addEventListener('click', closeTplansModal);
  $('#tplan-view-close').addEventListener('click', closeTplanView);
  $('#tplan-view-done').addEventListener('click', closeTplanView);
  $('#tfeedback-close').addEventListener('click', closeFeedbackModal);
  $('#tfeedback-cancel').addEventListener('click', closeFeedbackModal);
  syncTplanTargetUI();
  $('#tplan-target-type').addEventListener('change', () => { syncTplanTargetUI(); markTplanStale(); });
  $$('#tplan-target-modes button').forEach(button => button.addEventListener('click', () => { $('#tplan-target-type').value = button.dataset.tt; syncTplanTargetUI(); markTplanStale(); }));
  $$('#tplan-directions button').forEach(button => button.addEventListener('click', () => { state.tplanDirection = button.dataset.tdir; syncTplanTargetUI(); $$('#tplan-directions button').forEach(item => { item.classList.toggle('active', item === button); item.classList.toggle('buy', item.dataset.tdir === 'buy_first'); item.classList.toggle('sell', item.dataset.tdir === 'sell_first'); }); markTplanStale(); }));
  $('#tplan-quantity').addEventListener('input', () => { updateTplanAmount(); markTplanStale(); });
  $('#tplan-known-price').addEventListener('input', () => { updateTplanAmount(); markTplanStale(); });
  $('#tplan-target-value').addEventListener('input', markTplanStale);
  bindSecurityCombo({ inputSel: '#tplan-security-search', listSel: '#tplan-security-results', chipSel: '#tplan-selected-security', getState: () => state.tplanSecurity, search: searchTplanSecurities, heldOnly: () => true, onHolding: pickTplanHolding, onSecurity: selectTplanSecurity });
  $('#tplan-calc').addEventListener('click', calcTplan);
  $('#tplan-search').addEventListener('input', event => { state.tplanSearch = event.target.value.trim(); renderTplans(); });
  $$('#tplan-status-tabs button').forEach(button => button.addEventListener('click', () => { state.tplanStatus = button.dataset.tstatus; renderTplans(); }));
  $$('.cash-manage').forEach(button => button.addEventListener('click', () => openCashModal(button.dataset.currency)));
  $$('#cash-kind-tabs button').forEach(button => button.addEventListener('click', () => { $('#cash-kind').value = button.dataset.cashKind; syncCashModalUI(); }));
  $('#cash-amount').addEventListener('input', syncCashModalUI);
  $('#cash-history-add').addEventListener('click', () => { const tab = state.cashTab; closeCashHistory(); openCashModal(tab); });
  $$('.cash-history').forEach(button => button.addEventListener('click', () => openCashHistory(button.dataset.currency)));
  $('#cash-history-close').addEventListener('click', closeCashHistory);
  $('#cash-history-done').addEventListener('click', closeCashHistory);
  $('#cash-close').addEventListener('click', closeCashModal);
  $('#cash-cancel').addEventListener('click', closeCashModal);
  $('#cash-save').addEventListener('click', saveCashEntry);
  $('#fee-rules-container').addEventListener('input', event => { if (event.target?.id === 'fee-waiver-limit-hk') syncFeeWaiverUsage(); });
  $('#plan-link-close').addEventListener('click', closePlanLinkModal);
  $('#plan-link-skip').addEventListener('click', closePlanLinkModal);
  $('#plan-link-confirm').addEventListener('click', confirmPlanLink);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { if (confirmResolver) closeConfirm(false); closeFeedbackModal(); closeTplanModal(); closeTplanView(); closeTplansModal(); closeSettings(); closeHistory(); closeReviewModal(); closeWatchNoteModal(); closeWatchDetail(); closeWatchModal(); closeCashModal(); closeCashHistory(); closePlanLinkModal(); } });
  bindModalFocusTrap();
  $('#confirm-ok').addEventListener('click', () => closeConfirm(true));
  $('#confirm-cancel').addEventListener('click', () => closeConfirm(false));
  $('#confirm-close').addEventListener('click', () => closeConfirm(false));
  $$('.nav-item').forEach(item => item.addEventListener('click', () => navigate(item.dataset.page)));
  $$('[data-go]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.go)));
  bindSecurityCombo({ inputSel: '#security-search', listSel: '#security-results', chipSel: '#selected-security', getState: () => state.selectedSecurity, search: searchSecurities, heldOnly: () => state.side === 'sell', onHolding: selectSecurity, onSecurity: selectSecurity });
  document.addEventListener('mousedown', event => { if (event.target.closest('.security-results') || event.target.closest('.selected-security') || event.target.classList.contains('combo-input')) return; $$('.security-results').forEach(item => item.classList.add('hidden')); });
  $$('#trade-form .direction').forEach(button => button.addEventListener('click', () => { if (button.disabled) return; setTradeSide(button.dataset.side); if ($('#security-search').value.trim()) searchSecurities($('#security-search').value); else if (!$('#security-results').classList.contains('hidden')) openComboByChip('#selected-security'); }));
  $('#trade-price').addEventListener('input', renderFeePreview); $('#trade-quantity').addEventListener('input', renderFeePreview);
  $('#trade-date').addEventListener('change', () => { state.feeUsage = {}; state.feeUsagePromises = {}; renderFeePreview(); }); $('#trade-form').addEventListener('submit', submitTrade); $('#history-filter').addEventListener('input', event => { state.historyPage = 0; renderTrades(); const value = event.target.value.trim(); window.clearTimeout(openHistoryDropdown.timer); openHistoryDropdown.timer = window.setTimeout(() => openHistoryDropdown(value), 220); });
  $('#history-filter').addEventListener('focus', () => { if (!$('#history-filter').value.trim()) openHistoryDropdown(''); });
  $('#history-filter').addEventListener('click', () => { if (!$('#history-filter').value.trim()) openHistoryDropdown(''); });
  $('#history-filter').addEventListener('keydown', event => { if (event.key === 'Escape' && !$('#history-results').classList.contains('hidden')) { event.stopPropagation(); $('#history-results').classList.add('hidden'); } }); $$('#history-side-tabs button').forEach(button => button.addEventListener('click', () => { state.historySide = button.dataset.hside || ''; state.historyPage = 0; $$('#history-side-tabs button').forEach(item => item.classList.toggle('active', item === button)); renderTrades(); })); $('#history-prev').addEventListener('click', () => { state.historyPage = Math.max(0, state.historyPage - 1); renderTrades(); }); $('#history-next').addEventListener('click', () => { state.historyPage += 1; renderTrades(); }); $('#save-settings').addEventListener('click', saveSettings);
  syncRangeTabs();
  $$('.range').forEach(button => button.addEventListener('click', async () => { state.range = button.dataset.range; syncRangeTabs(); if (state.chartSecurity) await selectChartSecurity(state.chartSecurity.id, state.chartSecurity.name, state.chartSecurity.code, state.chartSecurity.currency); }));
  $$('#watch-markets .market-pill').forEach(button => button.addEventListener('click', () => { state.watchMarket = button.dataset.wmarket; renderWatch(); }));
  $$('#watch-status .market-pill').forEach(button => button.addEventListener('click', () => { state.watchStatus = button.dataset.wstatus; renderWatch(); }));
  $('#open-watch-btn').addEventListener('click', () => openWatchModal('create'));
  $('#watch-close').addEventListener('click', closeWatchModal);
  $('#watch-cancel').addEventListener('click', closeWatchModal);
  $('#watch-save').addEventListener('click', saveWatch);
  $('#watch-target').addEventListener('input', syncWatchTargetHint);
  $('#watch-note-toggle').addEventListener('click', () => { const body = $('#watch-note-body'); const closed = body.classList.toggle('hidden'); $('#watch-note-toggle').textContent = closed ? '＋ 展开' : '收起'; if (!closed) $('#watch-editor').focus(); });
  $('#watch-security-search').addEventListener('input', event => { window.clearTimeout(searchWatchSecurities.timer); searchWatchSecurities.timer = window.setTimeout(() => searchWatchSecurities(event.target.value), 220); });
  $('#watch-detail-close').addEventListener('click', closeWatchDetail);
  $('#watch-detail-cancel').addEventListener('click', closeWatchDetail);
  $('#watch-note-add').addEventListener('click', () => openWatchNoteModal('create'));
  $('#watch-note-close').addEventListener('click', closeWatchNoteModal);
  $('#watch-note-cancel').addEventListener('click', closeWatchNoteModal);
  $('#watch-note-save').addEventListener('click', saveWatchNote);
  $('#watchnote-editor').addEventListener('input', syncWatchNoteSaveState);
  $('#watch-note-edit').addEventListener('click', () => openWatchNoteModal('edit', state.watchNoteCurrent));
  const chartCanvas = $('#price-chart'); const chartTip = $('#chart-tip');
  chartCanvas.addEventListener('mousemove', event => {
    if (!state.chartSecurity) return;
    boardChartHover(chartCanvas, overviewChartCard(), event, overviewChartOptions());
  });
  chartCanvas.addEventListener('mouseleave', () => {
    const geom = state.boardGeom[`overview-${state.chartSecurity?.id ?? 'none'}`];
    if (geom) { geom.hover = null; geom.hoverMarks = null; }
    chartTip.classList.add('hidden');
    drawChart();
  });
  $('#refresh-btn').addEventListener('click', async () => {
    const button = $('#refresh-btn');
    button.disabled = true;
    markSyncState('正在更新…', false);
    try { await syncPrices(); } catch { /* syncPrices 已给出失败提示 */ }
    invalidateBoard();
    invalidateWatch();
    invalidateReviews();
    await loadDashboard();
    if (state.chartSecurity) await selectChartSecurity(state.chartSecurity.id, state.chartSecurity.name, state.chartSecurity.code, state.chartSecurity.currency);
    if (isActivePage('board')) await loadBoard();
    if (isActivePage('watch')) await loadWatch();
    if (isActivePage('review')) { renderReviewScopeMenu(); renderReviews(); }
    button.disabled = false;
  });
  window.addEventListener('resize', () => { syncMobileNavHeight(); drawChart(); renderBoardCharts(); });
  window.addEventListener('load', syncMobileNavHeight);
  document.fonts.ready.then(() => { drawChart(); renderBoardCharts(); if (isActivePage('watch')) renderWatch(); });
  window.addEventListener('popstate', () => { if (!document.querySelector('#app-view').classList.contains('hidden')) navigate(routePage()); });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => drawChart());
  const bootApp = user => {
    try {
      showApp(user);
      navigate(routePage());
    } catch (error) {
      window.__bootError = String(error?.stack || error);
      reportClientError('boot', error);
      $('#auth-view')?.classList.add('hidden');
      $('#app-view')?.classList.remove('hidden');
      toast('页面初始化异常，请刷新重试', true);
    }
  };
  const authHint = window.__AUTH_HINT__;
  if (authHint) {
    bootApp(authHint.account || authHint.user || authHint);
    return;
  }
  let bootUser = null;
  try {
    bootUser = await request('/api/me', { authRedirect: false });
  } catch (error) {
    reportClientError('me', error);
    if (location.search) history.replaceState(null, '', location.pathname);
    showAuth();
    return;
  }
  bootApp(bootUser?.account || bootUser?.user || bootUser);
});
