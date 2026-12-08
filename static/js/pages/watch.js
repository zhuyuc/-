/* js/pages/watch.js — Quiet Terminal v2 | split from app.js [(1685, 1955)] */
function fetchWatch(range = state.watchRange) {
  if (state.watchPromises[range]) return state.watchPromises[range];
  const version = state.watchVersion;
  const p = request(`/api/watch?range=${encodeURIComponent(range)}`)
    .then(data => {
      if (version !== state.watchVersion) return data;
      state.watchCache[range] = data;
      if (range === state.watchRange) { state.watch = data; state.watchAt = Date.now(); }
      return data;
    })
    .finally(() => { if (state.watchPromises[range] === p) delete state.watchPromises[range]; });
  state.watchPromises[range] = p;
  return p;
}

async function loadWatch() {
  const wrap = $('#watch-cards');
  if (!state.watch) wrap.innerHTML = skeletonBoardCards(2, 4);
  state.watchVersion++;
  state.watchPromises = {};
  try {
    await fetchWatch(state.watchRange);
    renderWatch();
  } catch (error) {
    wrap.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  }
}

function showWatch() {
  if (!state.watch) {
    const pending = state.watchPromises[state.watchRange];
    if (pending) {
      const wrap = $('#watch-cards');
      wrap.innerHTML = skeletonBoardCards(2, 4);
      pending.then(() => { if (isActivePage('watch')) renderWatch(); }).catch(() => loadWatch());
    } else {
      loadWatch();
    }
    return;
  }
  renderWatch();
  if (Date.now() - state.watchAt > MENU_CACHE_TTL) {
    fetchWatch(state.watchRange).then(() => { if (isActivePage('watch')) renderWatch(); }).catch(() => {});
  }
}

async function ensureWatchRange(range) {
  if (!state.watchCache[range]) state.watchCache[range] = await request(`/api/watch?range=${encodeURIComponent(range)}`);
  return state.watchCache[range];
}

function mergedWatchItem(baseItem) {
  const range = state.watchCardRange[baseItem.id] || state.watchRange;
  const payload = state.watchCache[range];
  const ranged = payload ? (payload.items || []).find(item => item.id === baseItem.id) : null;
  return Object.assign({}, baseItem, ranged ? { series: ranged.series } : {}, { range });
}

function watchCardHtml(item) {
  const currency = item.currency || 'CNY';
  const last = item.last_price == null ? null : Number(item.last_price);
  const target = item.target_price == null ? null : Number(item.target_price);
  const gap = item.gap_pct == null ? null : Number(item.gap_pct);
  const reached = item.status === 'watching' && item.reached === true;
  const bought = item.status === 'bought';
  const badge = `<span class="board-badge${reached && !bought ? ' held' : ''}">${WATCH_STATUS_LABELS[bought ? 'bought' : reached ? 'reached' : 'watching']}</span>`;
  const metrics = [
    ['最新价', last == null ? '--' : priceMoney(last, currency), ''],
    ['市值', formatMarketCap(item.market_cap, currency), ''],
    ['目标买入价', target == null ? '未设置' : priceMoney(target, currency), ''],
    ['距目标价', gap == null ? '--' : `${gap > 0 ? '高于目标' : gap < 0 ? '低于目标' : '等于目标'}${gap === 0 ? '' : ` ${Math.abs(gap).toFixed(2)}%`}`, ''],
  ];
  const note = item.latest_note;
  return `<article class="board-card watch-card${reached ? ' watch-reached' : ''}" data-wid="${escapeAttr(item.id)}"><div class="board-card-head"><div><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.code)} · ${escapeHtml(item.exchange || '')}</small>${priceBadge(item)}${badge}</div><button class="text-action watch-detail" data-id="${escapeAttr(item.id)}">跟进记录</button></div><div class="board-metrics">${metrics.map(([label, value, klass]) => `<div><span>${label}</span><strong class="${klass}">${value}</strong></div>`).join('')}</div><div class="watch-meta-row"><button type="button" class="text-action muted watch-notes-open" data-id="${escapeAttr(item.id)}">${note ? `跟进 ${number(item.notes_count ?? 0, 0)} 条 · 最近 ${formatDateTime(note.updated_at)}` : '还没有跟进分析'}</button><div class="range-tabs board-card-ranges">${Object.entries(BOARD_RANGE_LABELS).map(([value, label]) => `<button class="board-range${value === (item.range || state.watchRange) ? ' active' : ''}" data-brange="${value}">${label}</button>`).join('')}</div></div><div class="board-chart-wrap"><canvas class="board-chart" role="img" aria-label="${escapeAttr(item.name)} ${escapeAttr(BOARD_RANGE_LABELS[item.range || state.watchRange] || '')}价格与目标价走势折线图" data-wid="${escapeAttr(item.id)}"></canvas><div class="chart-tip hidden"></div>${(item.series || []).length < 2 ? '<div class="chart-empty">暂无价格数据</div>' : ''}</div><div class="watch-actions"><button class="secondary watch-note-add" data-id="${escapeAttr(item.id)}">写跟进</button><button class="secondary watch-edit" data-id="${escapeAttr(item.id)}">编辑目标价</button>${bought ? '' : `<button class="primary watch-buy" data-id="${escapeAttr(item.id)}">买入建仓</button>`}<button class="text-action danger watch-remove" data-id="${escapeAttr(item.id)}">移除</button></div></article>`;
}

function renderWatch() {
  const data = state.watch;
  if (!data) return;
  syncWatchPills();
  const totals = data.totals || {};
  $('#watch-totals').innerHTML = [
    `<div class="board-total"><span>关注中</span><strong>${number(totals.watching ?? 0, 0)}</strong></div>`,
    `<div class="board-total"><span>已到目标价</span><strong class="${Number(totals.reached ?? 0) > 0 ? 'positive' : ''}">${number(totals.reached ?? 0, 0)}</strong></div>`,
    `<div class="board-total"><span>已建仓</span><strong>${number(totals.bought ?? 0, 0)}</strong></div>`,
  ].join('');
  const all = data.items || [];
  const items = all.filter(item => state.watchMarket === 'all' || (state.watchMarket === 'hk' ? item.market === 'HK' : item.market === 'A')).filter(item => state.watchStatus === 'all' || item.status === state.watchStatus).map(mergedWatchItem);
  const emptyText = all.length ? '没有符合当前筛选的股票。' : state.watchStatus === 'bought' ? '还没有已建仓的股票，从关注列表买入建仓后会自动归档到这里。' : state.watchStatus === 'watching' ? '当前没有关注中的股票。' : '还没有关注的股票，点「添加关注」开始跟踪。';
  $('#watch-cards').innerHTML = items.length ? items.map(watchCardHtml).join('') : `<div class="empty-state">${emptyText}</div>`;
  $$('#watch-cards .board-chart').forEach(canvas => {
    const item = items.find(card => String(card.id) === canvas.dataset.wid);
    if (!item) return;
    const chartCard = { security_id: `watch-${item.id}`, currency: item.currency, series: item.series || [], marks: [], cost_line: item.target_price == null ? null : Number(item.target_price), cost_label: '目标价' };
    drawBoardChart(canvas, chartCard);
    canvas.addEventListener('mousemove', event => boardChartHover(canvas, chartCard, event));
    canvas.addEventListener('mouseleave', () => { const geom = state.boardGeom[chartCard.security_id]; if (geom) { geom.hover = null; geom.hoverMarks = null; } canvas.parentElement.querySelector('.chart-tip').classList.add('hidden'); drawBoardChart(canvas, chartCard); });
  });
  $$('#watch-cards .board-card-ranges .board-range').forEach(button => button.addEventListener('click', async () => {
    const cardEl = button.closest('.board-card');
    const id = Number(cardEl.dataset.wid);
    const range = button.dataset.brange;
    if ((state.watchCardRange[id] || state.watchRange) === range) return;
    state.watchCardRange[id] = range;
    try { await ensureWatchRange(range); renderWatch(); } catch (error) { toast(error.message, true); }
  }));
  $$('#watch-cards .watch-detail').forEach(button => button.addEventListener('click', () => openWatchDetail(items.find(item => String(item.id) === button.dataset.id))));
  $$('#watch-cards .watch-notes-open').forEach(button => button.addEventListener('click', () => openWatchDetail(items.find(item => String(item.id) === button.dataset.id))));
  $$('#watch-cards .watch-note-add').forEach(button => button.addEventListener('click', () => { state.watchDetail = items.find(item => String(item.id) === button.dataset.id); openWatchNoteModal('create'); }));
  $$('#watch-cards .watch-edit').forEach(button => button.addEventListener('click', () => openWatchModal('edit', items.find(item => String(item.id) === button.dataset.id))));
  $$('#watch-cards .watch-buy').forEach(button => button.addEventListener('click', () => { const item = items.find(card => String(card.id) === button.dataset.id); gotoTradeWithSecurity({ tradeId: item.security_id, name: item.name, code: item.code, currency: item.currency, exchange: item.exchange, market: item.market }); }));
  $$('#watch-cards .watch-remove').forEach(button => button.addEventListener('click', () => removeWatch(button.dataset.id)));
}

async function removeWatch(id) {
  if (!await confirmDialog('移除后不再跟踪该股票，跟进记录一并隐藏。确认移除？', '移除关注')) return;
  try { await request(`/api/watch/${id}`, { method: 'DELETE' }); toast('已移除关注'); await loadWatch(); } catch (error) { toast(error.message, true); }
}

function searchWatchSecurities(query) {
  return searchSecuritiesInto({ listSel: '#watch-security-results', market: () => 'all', heldOnly: () => false, onPick: selectWatchSecurity }, query);
}

function selectWatchSecurity(security) {
  state.watchSecurity = security;
  renderSecurityChip('#watch-selected-security', security, clearWatchSecurity);
  $('#watch-search-block').classList.add('hidden');
  $('#watch-security-search').value = '';
  hideSecurityList('#watch-security-results');
  $('#watch-currency').textContent = currencyLabel(securityCurrency(security));
  syncWatchTargetHint();
  syncWatchSaveState();
}

function clearWatchSecurity() {
  state.watchSecurity = null;
  const chip = $('#watch-selected-security');
  chip.classList.add('hidden');
  chip.innerHTML = '';
  $('#watch-search-block').classList.remove('hidden');
  $('#watch-security-search').value = '';
  hideSecurityList('#watch-security-results');
  $('#watch-currency').textContent = '人民币';
  syncWatchTargetHint();
  syncWatchSaveState();
}

function syncWatchSaveState() {
  const save = $('#watch-save');
  if (save) save.disabled = !state.watchSecurity?.security_id;
}

function syncWatchTargetHint() {
  const el = $('#watch-target-hint');
  if (!el) return;
  const target = Number($('#watch-target').value || 0);
  if (!(target > 0)) { el.textContent = '留空则只跟踪、不设目标'; return; }
  const latest = state.watchSecurity?.last_price == null ? null : Number(state.watchSecurity.last_price);
  if (!(latest > 0)) { el.textContent = '已设目标价，暂无可比最新价'; return; }
  const gap = (latest - target) / target * 100;
  const currency = state.watchSecurity?.currency || 'CNY';
  el.textContent = `当前 ${priceMoney(latest, currency)} · ${gap > 0 ? '高于' : gap < 0 ? '低于' : '等于'}目标${gap === 0 ? '' : ` ${Math.abs(gap).toFixed(2)}%`}`;
}

function openWatchModal(mode, item = null) {
  state.watchMode = mode;
  state.watchEditId = item ? item.id : null;
  state.watchSecurity = item ? { security_id: item.security_id, id: item.security_id, name: item.name, code: item.code, exchange: item.exchange, currency: item.currency, market: item.market, last_price: item.last_price } : null;
  $('#watch-modal-title').textContent = mode === 'edit' ? '编辑关注' : '添加关注';
  $('#watch-step-security').classList.remove('hidden');
  $('#watch-search-block').classList.toggle('hidden', mode === 'edit' || !!state.watchSecurity);
  $('#watch-step-note').classList.toggle('hidden', mode === 'edit');
  const chip = $('#watch-selected-security');
  if (state.watchSecurity) {
    chip.classList.remove('hidden');
    chip.innerHTML = `${securityChipMeta(state.watchSecurity)}${mode === 'edit' ? '' : '<button type="button" class="text-action" id="watch-clear-security">更换</button>'}`;
    if (mode !== 'edit') $('#watch-clear-security').addEventListener('click', clearWatchSecurity);
  } else {
    chip.classList.add('hidden');
    chip.innerHTML = '';
  }
  $('#watch-target').value = item && item.target_price != null ? Number(item.target_price) : '';
  $('#watch-currency').textContent = currencyLabel(state.watchSecurity?.currency || 'CNY');
  $('#watch-editor').innerHTML = '';
  $('#watch-note-body').classList.add('hidden');
  $('#watch-note-toggle').textContent = '＋ 展开';
  $('#watch-security-search').value = '';
  $('#watch-security-results').classList.add('hidden');
  $('#watch-security-results').innerHTML = '';
  syncWatchTargetHint();
  syncWatchSaveState();
  openModal('#watch-modal');
  if (mode !== 'edit' && !state.watchSecurity) $('#watch-security-search').focus();
}

function closeWatchModal() { closeModal('#watch-modal'); }

async function saveWatch() {
  const targetRaw = $('#watch-target').value;
  const targetError = targetRaw.trim() === '' ? '' : positiveError(targetRaw, '目标股价');
  if (!applyValidation([[ $('#watch-target'), targetError]])) return;
  if (!state.watchSecurity?.security_id) { toast('请先选择股票', true); $('#watch-security-search').focus(); return; }
  const body = { security_id: state.watchSecurity.security_id, target_price: targetRaw.trim() === '' ? null : Number(targetRaw) };
  if (state.watchMode === 'create') body.content_html = $('#watch-editor').innerHTML;
  try {
    if (state.watchMode === 'edit') await request(`/api/watch/${state.watchEditId}`, { method: 'PUT', body });
    else await request('/api/watch', { method: 'POST', body });
    toast(state.watchMode === 'edit' ? '关注已更新' : '已添加关注');
    closeWatchModal();
    await loadWatch();
  } catch (error) { toast(error.message, true); }
}

async function openWatchDetail(item) {
  if (!item) return;
  state.watchDetail = item;
  $('#watch-detail-title').textContent = `跟进记录 · ${item.name}`;
  $('#watch-detail-meta').innerHTML = `${escapeHtml(item.code)} · ${escapeHtml(exchangeLabel(item.exchange))} · 最新 ${item.last_price == null ? '--' : money(Number(item.last_price), item.currency)}${priceBadge(item)} · 目标 ${item.target_price == null ? '未设置' : money(Number(item.target_price), item.currency)}`;
  $('#watch-notes').innerHTML = '<div class="muted">加载中…</div>';
  openModal('#watch-detail-modal');
  try {
    await loadWatchNotes(false);
  } catch (error) {
    $('#watch-notes').innerHTML = `<div class="muted">${escapeHtml(error.message)}</div>`;
  }
}

async function loadWatchNotes(append = false) {
  const item = state.watchDetail;
  if (!item) return;
  if (!append) { state.watchNotes = []; state.notesPage.offset = 0; }
  const data = await request(`/api/watch/${item.id}/notes?limit=${state.notesPage.limit}&offset=${state.notesPage.offset}`);
  state.watchNotes = state.watchNotes.concat(asArray(data, ['notes', 'items']));
  state.notesPage.total = Number(data.total ?? state.watchNotes.length);
  state.notesPage.offset = state.watchNotes.length;
  renderWatchNotes(state.watchNotes);
}

function closeWatchDetail() { closeModal('#watch-detail-modal'); }

function renderWatchNotes(notes) {
  state.watchNotes = notes;
  $('#watch-notes').innerHTML = notes.length ? notes.map(note => `<article class="watch-note"><div class="watch-note-head"><small>更新于 ${formatDateTime(note.updated_at)}</small><div class="review-actions"><button class="text-action watch-note-view" data-id="${escapeAttr(note.id)}">查看</button><button class="text-action watch-note-edit" data-id="${escapeAttr(note.id)}">编辑</button><button class="text-action danger watch-note-delete" data-id="${escapeAttr(note.id)}">删除</button></div></div><p class="review-excerpt">${escapeHtml(note.content_text || '')}</p></article>`).join('') : '<div class="empty-state">还没有跟进记录，点「写跟进」写下第一条。</div>';
  $$('#watch-notes .watch-note-view').forEach(button => button.addEventListener('click', () => openWatchNoteModal('view', state.watchNotes.find(note => String(note.id) === button.dataset.id))));
  $$('#watch-notes .watch-note-edit').forEach(button => button.addEventListener('click', () => openWatchNoteModal('edit', state.watchNotes.find(note => String(note.id) === button.dataset.id))));
  if (state.watchNotes.length < state.notesPage.total) {
    $('#watch-notes').insertAdjacentHTML('beforeend', `<div class="list-footer"><button type="button" class="secondary" id="watch-notes-more">加载更多（已加载 ${state.watchNotes.length} / ${state.notesPage.total} 条）</button></div>`);
    $('#watch-notes-more').addEventListener('click', () => { loadWatchNotes(true).catch(error => toast(error.message, true)); });
  } else if (state.watchNotes.length) {
    $('#watch-notes').insertAdjacentHTML('beforeend', `<div class="list-footer muted center">共 ${state.notesPage.total} 条</div>`);
  }
  $$('#watch-notes .watch-note-delete').forEach(button => button.addEventListener('click', async () => {
    if (!await confirmDialog('删除后不可恢复，确认删除这条跟进？', '删除跟进')) return;
    try { await request(`/api/watch/${state.watchDetail.id}/notes/${button.dataset.id}`, { method: 'DELETE' }); toast('跟进已删除'); openWatchDetail(state.watchDetail); loadWatch(); } catch (error) { toast(error.message, true); }
  }));
}

function openWatchNoteModal(mode, note = null) {
  state.watchNoteMode = mode;
  state.watchNoteId = note ? note.id : null;
  state.watchNoteCurrent = note;
  const item = state.watchDetail;
  const viewing = mode === 'view';
  $('#watch-note-title').textContent = viewing ? '查看跟进' : mode === 'edit' ? '编辑跟进' : '写跟进';
  const latest = item.last_price == null ? null : Number(item.last_price);
  const gap = item.gap_pct == null ? null : Number(item.gap_pct);
  const meta = [exchangeLabel(item.exchange), latest ? `最新 ${priceMoney(latest, item.currency)}` : null, gap != null && latest ? `${gap > 0 ? '高于' : gap < 0 ? '低于' : '等于'}目标${gap === 0 ? '' : ` ${Math.abs(gap).toFixed(2)}%`}` : null].filter(Boolean).join(' · ');
  $('#watch-note-locked').innerHTML = `<div><strong>${escapeHtml(item.name)} ${escapeHtml(item.code)}</strong><small>${escapeHtml(meta)}</small></div><span class="watch-note-target">${item.target_price == null ? '未设目标价' : `目标 ${money(Number(item.target_price), item.currency)}`}</span>`;
  const editor = $('#watchnote-editor');
  editor.contentEditable = viewing ? 'false' : 'true';
  editor.classList.toggle('readonly', viewing);
  $('#watchnote-toolbar').classList.toggle('hidden', viewing);
  $('#watch-note-save').classList.toggle('hidden', viewing);
  $('#watch-note-edit').classList.toggle('hidden', !viewing);
  $('#watch-note-cancel').textContent = viewing ? '关闭' : '取消';
  editor.innerHTML = note ? note.content_html : '';
  syncWatchNoteSaveState();
  openModal('#watch-note-modal');
  if (!viewing) editor.focus();
}

function syncWatchNoteSaveState() {
  const editor = $('#watchnote-editor');
  const save = $('#watch-note-save');
  if (!editor || !save) return;
  save.disabled = !(editor.innerText || '').trim();
}

function closeWatchNoteModal() { closeModal('#watch-note-modal'); }

async function saveWatchNote() {
  const editor = $('#watchnote-editor');
  if (!editorError(editor, '跟进内容')) return;
  const item = state.watchDetail;
  try {
    if (state.watchNoteMode === 'edit') await request(`/api/watch/${item.id}/notes/${state.watchNoteId}`, { method: 'PUT', body: { content_html: editor.innerHTML } });
    else await request(`/api/watch/${item.id}/notes`, { method: 'POST', body: { content_html: editor.innerHTML } });
    toast(state.watchNoteMode === 'edit' ? '跟进已更新' : '跟进已保存');
    closeWatchNoteModal();
    openWatchDetail(item);
    loadWatch();
  } catch (error) { toast(error.message, true); }
}

