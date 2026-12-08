/* js/pages/review.js — Quiet Terminal v2 | split from app.js [(775, 1119)] */
const PERIOD_LABELS = { short: '短期 · 1月左右', medium: '中期 · 3月左右', long: '长期 · 2年左右', forever: '终身' };

function searchReviewSecurities(query) {
  return searchSecuritiesInto({ listSel: '#review-security-results', market: () => 'all', heldOnly: () => false, onPick: selectReviewSecurity }, query);
}

function selectReviewSecurity(security) {
  state.reviewSecurity = security;
  // 周期按企业同步（保存时更新该企业全部复盘），故取最新复盘的周期作为默认值
  const latest = reviewScopeGroups().find(item => item.security_id === security.security_id);
  state.reviewPeriod = latest ? latest.holding_period : '';
  $$('#review-periods button').forEach(button => button.classList.toggle('active', button.dataset.period === state.reviewPeriod));
  renderSecurityChip('#review-selected-security', security, clearReviewSecurity);
  $('#review-search-block').classList.add('hidden');
  $('#review-security-search').value = '';
  hideSecurityList('#review-security-results');
}

function clearReviewSecurity() {
  state.reviewSecurity = null;
  const el = $('#review-selected-security');
  el.classList.add('hidden');
  el.innerHTML = '';
  $('#review-search-block').classList.remove('hidden');
  $('#review-security-search').value = '';
  hideSecurityList('#review-security-results');
}

function fetchReviews({ force = false } = {}) {
  if (!force && state.reviewsPromise) return state.reviewsPromise;
  const version = force ? ++state.reviewsVersion : state.reviewsVersion;
  const p = request('/api/reviews')
    .then(data => {
      if (version !== state.reviewsVersion) return data;
      state.reviews = asArray(data, ['reviews', 'items']);
      state.reviewsLoaded = true;
      state.reviewsAt = Date.now();
      return data;
    })
    .finally(() => { if (state.reviewsPromise === p) state.reviewsPromise = null; });
  state.reviewsPromise = p;
  return p;
}

async function loadReviews({ background = false } = {}) {
  if (!background) {
    setRefreshing('#review-container', true);
    setRefreshing('#review-scope-menu', true);
  }
  try {
    await fetchReviews({ force: !background });
    renderReviewScopeMenu();
    renderReviews();
  } catch (error) {
    if (!background) {
      toast(error.message, true);
      $('#review-container').innerHTML = `<div class="empty-state">暂时无法加载复盘。${escapeHtml(error.message)}</div>`;
      $('#review-scope-menu').innerHTML = '';
    }
  } finally {
    if (!background) {
      setRefreshing('#review-container', false);
      setRefreshing('#review-scope-menu', false);
    }
  }
}

function showReview() {
  if (!state.reviewsLoaded) { loadReviews(); return; }
  renderReviewScopeMenu();
  renderReviews();
  if (Date.now() - state.reviewsAt > MENU_CACHE_TTL) loadReviews({ background: true });
}

function formatDateTime(value) {
  if (!value) return '-';
  const date = beijingParts(value);
  if (!date) return String(value).slice(0, 10);
  const pad = n => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

function formatDate(value) {
  const text = formatDateTime(value);
  return text.length > 10 ? text.slice(0, 10) : text;
}

function reviewCard(item) {
  const period = PERIOD_LABELS[item.holding_period] || item.holding_period || '-';
  const excerpt = item.content_text || '';
  return `<article class="review-card"><div class="review-head"><div><strong>${escapeHtml(item.name || '-')}</strong><small>${escapeHtml(item.code || '')} · ${escapeHtml(item.exchange ? exchangeLabel(item.exchange) : '')}</small></div><span class="period-tag${item.holding_period === 'forever' ? ' forever' : ''}"><em>持仓周期</em>${escapeHtml(period)}</span></div><p class="review-excerpt review-open" data-id="${escapeAttr(item.id)}" role="button" tabindex="0" title="点击查看全文">${escapeHtml(excerpt)}</p><div class="review-foot"><small>更新于 ${formatDateTime(item.updated_at)}</small><div class="review-actions"><button class="text-action review-view" data-id="${escapeAttr(item.id)}">查看</button><button class="text-action review-edit" data-id="${escapeAttr(item.id)}">编辑</button><button class="text-action danger review-delete" data-id="${escapeAttr(item.id)}">删除</button></div></div></article>`;
}

function reviewScopeGroups() {
  const latest = new Map();
  for (const item of state.reviews) {
    const existing = latest.get(item.security_id);
    if (!existing || (item.updated_at || '') > (existing.updated_at || '')) latest.set(item.security_id, item);
  }
  return [...latest.values()].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
}

function renderReviewScopeMenu() {
  const groups = reviewScopeGroups();
  const ids = groups.map(item => item.security_id);
  if (state.reviewScope !== 'all' && !ids.includes(state.reviewScope)) state.reviewScope = 'all';
  const menu = $('#review-scope-menu');
  if (!menu) return;
  const countOf = id => state.reviews.filter(item => item.security_id === id).length;
  const rows = [`<button type="button" class="scope-item${state.reviewScope === 'all' ? ' active' : ''}" data-scope="all"><span>全部</span><small>${state.reviews.length}</small></button>`].concat(
    groups.map(item => `<button type="button" class="scope-item${state.reviewScope === item.security_id ? ' active' : ''}" data-scope="${escapeAttr(item.security_id)}"><span>${escapeHtml(item.name || '-')}</span><small>${countOf(item.security_id)}</small></button>`)
  ).join('');
  menu.innerHTML = rows;
  $$('#review-scope-menu .scope-item').forEach(button => button.addEventListener('click', () => { state.reviewScope = button.dataset.scope; renderReviews(); }));
}

function renderReviews() {
  renderReviewScopeMenu();
  const keyword = ($('#review-filter')?.value || '').trim().toLowerCase();
  const period = $('#review-period')?.value || '';
  const scope = state.reviewScope;
  const rows = state.reviews.filter(item => {
    const text = `${item.name || ''} ${item.code || ''} ${item.content_text || ''}`.toLowerCase();
    return (!keyword || text.includes(keyword)) && (!period || item.holding_period === period) && (scope === 'all' || item.security_id === scope);
  });
  const scoped = scope !== 'all';
  $('#review-container').innerHTML = rows.length ? rows.map(reviewCard).join('') : `<div class="empty-state">${keyword || period || scoped ? '没有匹配的复盘' : '还没有复盘记录，点「新增复盘」写下第一份。'}</div>`;
  const find = id => state.reviews.find(item => String(item.id) === String(id));
  $$('.review-view').forEach(button => button.addEventListener('click', () => openReviewModal('view', find(button.dataset.id))));
  $$('.review-open').forEach(el => {
    // 正在划选文字时不触发打开，保留复制能力
    el.addEventListener('click', () => { if (window.getSelection() && !window.getSelection().isCollapsed) return; openReviewModal('view', find(el.dataset.id)); });
    el.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); openReviewModal('view', find(el.dataset.id)); } });
  });
  $$('.review-edit').forEach(button => button.addEventListener('click', () => openReviewModal('edit', find(button.dataset.id))));
  $$('.review-delete').forEach(button => button.addEventListener('click', () => deleteReview(button.dataset.id)));
}

function openReviewModal(mode, review = null, quick = null) {
  state.reviewMode = quick ? 'create' : mode;
  state.reviewEditId = review ? review.id : null;
  const viewing = mode === 'view';
  $('#review-modal-title').textContent = viewing ? '查看复盘' : mode === 'edit' ? '编辑复盘' : quick ? `写复盘 · ${quick.name || '-'}` : '新增复盘';
  const editor = $('#review-editor');
  editor.contentEditable = viewing ? 'false' : 'true';
  editor.classList.toggle('readonly', viewing);
  $('#review-toolbar').classList.toggle('hidden', viewing);
  $('#review-save').classList.toggle('hidden', viewing);
  $('#review-edit').classList.toggle('hidden', !viewing);
  $('#review-cancel').textContent = viewing ? '关闭' : '取消';
  $('#review-periods').classList.toggle('locked', viewing);
  $('#review-modal .modal-body').classList.toggle('viewing', viewing);
  $('#review-modal .modal-body').classList.toggle('quick', !!quick);
  $('#review-modal .modal-body').classList.toggle('editing', mode === 'edit');
  $('#review-steps').classList.toggle('hidden', !!quick);
  $('#review-step-1').classList.toggle('hidden', !!quick);
  $('#review-search-block').classList.toggle('hidden', !!quick || mode === 'edit');
  const lockedBar = $('#review-locked-bar');
  if (quick) {
    lockedBar.classList.remove('hidden');
    lockedBar.innerHTML = `<div><strong>${escapeHtml(quick.name || '-')}</strong><small>${escapeHtml(quick.code || '')} · ${escapeHtml(exchangeLabel(quick.exchange))}</small></div><span class="period-tag${quick.period === 'forever' ? ' forever' : ''}"><em>持仓周期</em>${escapeHtml(PERIOD_LABELS[quick.period] || quick.period || '-')}</span>`;
  } else {
    lockedBar.classList.add('hidden');
    lockedBar.innerHTML = '';
  }
  if (viewing && review) {
    $('#review-view-name').textContent = review.name || '-';
    $('#review-view-meta').textContent = `${review.code || ''} · ${exchangeLabel(review.exchange)} · 更新于 ${formatDateTime(review.updated_at)}`;
    const tag = $('#review-view-period');
    tag.className = `period-tag${review.holding_period === 'forever' ? ' forever' : ''}`;
    tag.innerHTML = `<em>持仓周期</em>${escapeHtml(PERIOD_LABELS[review.holding_period] || review.holding_period || '-')}`;
    $('#review-view-content').innerHTML = review.content_html || '';
  }
  if (quick) {
    state.reviewSecurity = { security_id: quick.security_id, name: quick.name, code: quick.code, exchange: quick.exchange, currency: quick.currency };
    state.reviewPeriod = quick.period;
    editor.innerHTML = '';
  } else if (review) {
    state.reviewSecurity = { security_id: review.security_id, name: review.name, code: review.code, exchange: review.exchange, currency: review.currency };
    const el = $('#review-selected-security');
    el.classList.remove('hidden');
    el.innerHTML = `<div><strong>${escapeHtml(review.name || '-')}</strong><small>${escapeHtml(review.code || '')} · ${escapeHtml(exchangeLabel(review.exchange))}</small></div>${mode === 'create' ? '<button type="button" class="text-action" id="review-clear-security">更换</button>' : ''}`;
    if (mode === 'create') $('#review-clear-security').addEventListener('click', clearReviewSecurity);
    state.reviewPeriod = review.holding_period;
    editor.innerHTML = review.content_html || '';
  } else {
    clearReviewSecurity();
    state.reviewPeriod = '';
    editor.innerHTML = '';
  }
  $$('#review-periods button').forEach(button => button.classList.toggle('active', button.dataset.period === state.reviewPeriod));
  openModal('#review-modal');
  if (!viewing) (quick || mode === 'edit' ? editor : $('#review-security-search')).focus();
}

function closeReviewModal() { closeModal('#review-modal'); }

let confirmResolver = null;

function confirmDialog(message, title = '确认操作') {
  $('#confirm-modal-title').textContent = title;
  $('#confirm-message').textContent = message;
  openModal('#confirm-modal');
  $('#confirm-ok').focus();
  return new Promise(resolve => { confirmResolver = resolve; });
}

function closeConfirm(result) {
  closeModal('#confirm-modal');
  if (confirmResolver) { const resolve = confirmResolver; confirmResolver = null; resolve(result); }
}

async function saveReview() {
  if (!state.reviewSecurity?.security_id) { toast('请先选择企业', true); return; }
  if (!state.reviewPeriod) { toast('请选择持仓周期', true); return; }
  const editor = $('#review-editor');
  if (!editorError(editor, '复盘内容')) return;
  const body = { security_id: state.reviewSecurity.security_id, holding_period: state.reviewPeriod, content_html: editor.innerHTML };
  try {
    if (state.reviewMode === 'edit' && state.reviewEditId) await request(`/api/reviews/${state.reviewEditId}`, { method: 'PUT', body });
    else await request('/api/reviews', { method: 'POST', body });
    toast(state.reviewMode === 'edit' ? '复盘已更新' : '复盘已保存');
    closeReviewModal();
    await loadReviews();
  } catch (error) { toast(error.message, true); }
}

async function deleteReview(id) {
  if (!await confirmDialog('删除后不可恢复，确认删除这份复盘？', '删除复盘')) return;
  try {
    await request(`/api/reviews/${id}`, { method: 'DELETE' });
    toast('复盘已删除');
    await loadReviews();
  } catch (error) { toast(error.message, true); }
}

function bindRteToolbar(toolbarSelector, editorSelector) {
  $$(`${toolbarSelector} button`).forEach(button => {
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => {
      const cmd = button.dataset.cmd;
      $(editorSelector).focus();
      if (cmd === 'quote' || cmd === 'h3') {
        const tag = cmd === 'quote' ? 'blockquote' : 'h3';
        const current = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
        document.execCommand('formatBlock', false, current === tag ? 'p' : tag);
      } else {
        document.execCommand(cmd, false, null);
      }
    });
  });
}

function bindReviewToolbar() {
  bindRteToolbar('#review-toolbar', '#review-editor');
  bindRteToolbar('#watch-toolbar', '#watch-editor');
  bindRteToolbar('#watchnote-toolbar', '#watchnote-editor');
  bindReviewEditorKeys();
}

const LIST_MAX_DEPTH = 5;

function currentListItem() {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return null;
  let node = selection.getRangeAt(0).startContainer;
  if (node.nodeType === 3) node = node.parentElement;
  return node && node.closest ? node.closest('li') : null;
}

function listDepthOf(li) {
  let depth = 0;
  let parent = li ? li.parentElement : null;
  while (parent && !parent.classList.contains('rte-editor')) {
    if (parent.tagName === 'UL' || parent.tagName === 'OL') depth += 1;
    parent = parent.parentElement;
  }
  return depth;
}

function moveCaretToOwnTextEnd(el) {
  const own = [...el.childNodes].filter(node => !(node.nodeType === 1 && (node.tagName === 'UL' || node.tagName === 'OL')));
  const textNodes = own.filter(node => node.nodeType === 3 && node.textContent.length);
  const range = document.createRange();
  if (textNodes.length) {
    const last = textNodes[textNodes.length - 1];
    range.setStart(last, last.textContent.length);
  } else {
    range.setStart(el, 0);
  }
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function subtreeMaxDepth(li) {
  let max = listDepthOf(li);
  li.querySelectorAll('li').forEach(child => { max = Math.max(max, listDepthOf(child)); });
  return max;
}

function indentListItem(li) {
  if (subtreeMaxDepth(li) >= LIST_MAX_DEPTH) {
    const now = Date.now();
    if (now - (indentListItem.lastTip || 0) > 1500) { indentListItem.lastTip = now; toast(`列表最多支持 ${LIST_MAX_DEPTH} 层`); }
    return;
  }
  const prev = li.previousElementSibling;
  if (!prev || prev.tagName !== 'LI') return;
  let sub = [...prev.children].find(el => el.tagName === 'UL' || el.tagName === 'OL');
  if (!sub) { sub = document.createElement(li.parentElement.tagName); prev.appendChild(sub); }
  sub.appendChild(li);
  moveCaretToOwnTextEnd(li);
}

function outdentListItem(li) {
  const list = li.parentElement;
  const grandLi = list && list.parentElement ? list.parentElement.closest('li') : null;
  if (!grandLi) {
    const paragraph = document.createElement('p');
    while (li.firstChild) paragraph.appendChild(li.firstChild);
    li.replaceWith(paragraph);
    moveCaretToOwnTextEnd(paragraph);
    return;
  }
  grandLi.after(li);
  if (list && !list.children.length) list.remove();
  moveCaretToOwnTextEnd(li);
}

function pruneEmptyLists(event) {
  const editor = event && event.currentTarget ? event.currentTarget : $('#review-editor');
  const selection = window.getSelection();
  const caretNode = selection && selection.rangeCount ? selection.getRangeAt(0).startContainer : null;
  const caretEl = caretNode ? (caretNode.nodeType === 3 ? caretNode.parentElement : caretNode) : null;
  for (const list of [...editor.querySelectorAll('ul,ol')].reverse()) {
    if (caretEl && list.contains(caretEl)) continue;
    const hasContent = [...list.querySelectorAll('li')].some(li => (li.textContent || '').trim() || [...li.children].some(child => child.tagName === 'UL' || child.tagName === 'OL'));
    if (!hasContent) list.remove();
  }
  for (const li of [...editor.querySelectorAll('li')].reverse()) {
    if (caretEl && li.contains(caretEl)) continue;
    const hasChildList = [...li.children].some(child => child.tagName === 'UL' || child.tagName === 'OL');
    if (!(li.textContent || '').trim() && !hasChildList) li.remove();
  }
}

function bindReviewEditorKeys() {
  ['#review-editor', '#watch-editor', '#watchnote-editor'].forEach(selector => bindRteKeys(selector));
}

function bindRteKeys(editorSelector) {
  const editor = $(editorSelector);
  editor.addEventListener('input', pruneEmptyLists);
  editor.addEventListener('keydown', event => {
    if ((event.key === 'Backspace' || event.key === 'Delete') && window.getSelection()?.isCollapsed) {
      const li = currentListItem();
      if (li && !(li.textContent || '').trim() && !li.querySelector('ul,ol')) {
        event.preventDefault();
        outdentListItem(li);
        pruneEmptyLists(event);
        return;
      }
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      const li = currentListItem();
      if (!li) return;
      if (event.shiftKey) { if (listDepthOf(li) > 1) outdentListItem(li); }
      else indentListItem(li);
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      const li = currentListItem();
      if (!li) return;
      const empty = !(li.textContent || '').trim() && !li.querySelector('ul,ol');
      if (!empty) return;
      event.preventDefault();
      outdentListItem(li);
    }
  });
}

