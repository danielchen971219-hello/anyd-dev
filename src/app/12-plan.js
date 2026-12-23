/* ===== BEGIN 12-plan.js ===== */
/* AnyD 应用模块 · 12-plan.js — Apple Keynote 风格 16:9 规划页（单行毛玻璃栏 · 零弹窗原地直编 · 悬浮快捷条 · 产品卡即点即换） */

let PLAN = null;
const PLAN_UNDO = [], PLAN_REDO = [];
const PLAN_UI = {
  selectedId: null,
  tool: 'select',        // 'select' | 'text_box' | 'callout_box' | 'badge' | 'arrow' | 'share_table' | 'product_lane' | 'profit_table' | 'image'
  zoom: 'fit',           // 'fit' | number (0.4..1.5)
  appliedScale: 0.78,
  snapGrid: true,
  slidesOpen: true,
  inspectorOpen: false,  // 默认收起，把 80%+ 屏幕留给 16:9 画布
  spaceReady: false,
};
const PLAN_PHOTO_MAP = new Map();
let PLAN_POP_EL = null;
let PLAN_STAGE_RO = null;
let PLAN_CTX_BAR = null;

const PL_IC = {
  rail: '<rect x="2" y="2.5" width="12" height="11" rx="1.6"/><path d="M5.6 2.5v11"/>',
  cursor: '<path d="M4 2.5l8.5 5.4-3.7 1.1-1.9 3.6z"/>',
  text: '<path d="M3.5 4V2.8h9V4M8 2.8v10.4M6 13.2h4"/>',
  annot: '<rect x="2.5" y="3.5" width="11" height="9" rx="1.8" stroke-dasharray="2.4 1.8"/>',
  data: '<rect x="2.5" y="3" width="11" height="10" rx="1.4"/><path d="M2.5 6.5h11M6.5 6.5V13"/>',
  media: '<rect x="2.2" y="3" width="11.6" height="10" rx="1.5"/><circle cx="5.7" cy="6.4" r="1.1"/><path d="M3 11.4l3.2-3 2.3 2.1 2-1.8 2.5 2.7"/>',
  format: '<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/><circle cx="5.5" cy="4.5" r="1.3" fill="var(--surface)"/><circle cx="10.2" cy="8" r="1.3" fill="var(--surface)"/><circle cx="6.6" cy="11.5" r="1.3" fill="var(--surface)"/>',
};
const plSvg = (k, sz = 14) => h('span', {
  class: 'ui-ic-wrap', style: 'display:inline-flex;align-items:center;justify-content:center;flex:none',
  html: `<svg viewBox="0 0 16 16" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PL_IC[k] || ''}</svg>`,
});

const PLAN_TOOL_LABELS = {
  text_box: '文本框', callout_box: '红虚线批注框', badge: '橙色序号标', arrow: '指示线',
  share_table: '份额同比表', product_lane: '产品泳道', profit_table: '盈利能力表', image: '图片',
};

function planActiveSlide(){
  if(!PLAN || !Array.isArray(PLAN.slides) || !PLAN.slides.length) return null;
  return PLAN.slides.find(s => s.id === PLAN.activeSlideId) || PLAN.slides[0];
}

function planSelectedEl(){
  const sl = planActiveSlide();
  if(!sl || !PLAN_UI.selectedId) return null;
  return (sl.elements || []).find(e => e.id === PLAN_UI.selectedId) || null;
}

function planPersistState(){
  if(!PLAN) return null;
  const copy = JSON.parse(JSON.stringify(PLAN));
  delete copy._seededEmpty;
  (copy.slides || []).forEach(sl => {
    (sl.elements || []).forEach(el => {
      if(el.type === 'product_lane' && el.data && Array.isArray(el.data.lanes)){
        el.data.lanes.forEach(ln => (ln.byBand || []).forEach(b => (b || []).forEach(c => { if(c.image && c.image.startsWith('blob:')) c.image = ''; })));
      }
      if(el.type === 'future_lane' && el.data && Array.isArray(el.data.cards)){
        el.data.cards.forEach(c => { if(c.image && c.image.startsWith('blob:')) c.image = ''; });
      }
    });
  });
  return copy;
}

function savePlanDeck(){
  const p = planPersistState();
  if(p) ls.set('plan', p);
  updatePlanCount();
  if(typeof webDirty === 'function') webDirty();
}

function updatePlanCount(){
  const el = $('#planCount');
  if(!el) return;
  const n = PLAN && Array.isArray(PLAN.slides) ? PLAN.slides.length : 0;
  el.textContent = n > 0 ? String(n) : '';
}

function loadPlanDeck(){
  if(typeof AnyDPlan === 'undefined') return;
  const saved = ls.get('plan', null);
  if(saved && typeof saved === 'object' && Array.isArray(saved.slides) && saved.slides.length){
    PLAN = saved;
    if(!PLAN.scope) PLAN.scope = AnyDPlan.pickScopeDefaults(typeof DS !== 'undefined' ? DS : null);
    if(!PLAN.activeSlideId || !PLAN.slides.some(s => s.id === PLAN.activeSlideId)) PLAN.activeSlideId = PLAN.slides[0].id;
  }else{
    const ds = typeof DS !== 'undefined' ? DS : null;
    PLAN = AnyDPlan.defaultPlanState(ds, typeof RULESET !== 'undefined' ? RULESET : null, typeof NPD !== 'undefined' ? NPD : null);
    if(!ds || !ds.n) PLAN._seededEmpty = true;
  }
  updatePlanCount();
}

function ensurePlanLoaded(){
  if(typeof AnyDPlan === 'undefined') return;
  const ds = typeof DS !== 'undefined' ? DS : null;
  if(PLAN && PLAN._seededEmpty && ds && ds.n){
    PLAN = AnyDPlan.defaultPlanState(ds, typeof RULESET !== 'undefined' ? RULESET : null, typeof NPD !== 'undefined' ? NPD : null);
    updatePlanCount();
    return;
  }
  if(PLAN && Array.isArray(PLAN.slides) && PLAN.slides.length) return;
  loadPlanDeck();
}

function planPushUndo(label){
  if(!PLAN) return;
  PLAN_UNDO.push({ label: label || '规划页修改', snap: JSON.stringify(planPersistState()) });
  if(PLAN_UNDO.length > 30) PLAN_UNDO.shift();
  PLAN_REDO.length = 0;
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
}

function planUndo(){
  const u = PLAN_UNDO.pop(); if(!u) return;
  PLAN_REDO.push({ label: u.label, snap: JSON.stringify(planPersistState()) });
  PLAN = JSON.parse(u.snap);
  if(!PLAN.slides.some(s => s.id === PLAN.activeSlideId)) PLAN.activeSlideId = PLAN.slides[0]?.id || '';
  if(!planSelectedEl()) PLAN_UI.selectedId = null;
  savePlanDeck(); renderPlanTab();
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
  toast('已撤销：' + u.label);
}

function planRedo(){
  const r = PLAN_REDO.pop(); if(!r) return;
  PLAN_UNDO.push({ label: r.label, snap: JSON.stringify(planPersistState()) });
  PLAN = JSON.parse(r.snap);
  if(!PLAN.slides.some(s => s.id === PLAN.activeSlideId)) PLAN.activeSlideId = PLAN.slides[0]?.id || '';
  if(!planSelectedEl()) PLAN_UI.selectedId = null;
  savePlanDeck(); renderPlanTab();
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
  toast('已重做：' + r.label);
}

if(typeof registerHistAdapter === 'function'){
  registerHistAdapter('plan', () => {
    const u = PLAN_UNDO.length > 0, r = PLAN_REDO.length > 0;
    return {
      canUndo: u, canRedo: r,
      undoTip: u ? `撤销：${PLAN_UNDO[PLAN_UNDO.length - 1].label} (⌘/Ctrl+Z)` : '规划页暂无可撤销操作 (⌘/Ctrl+Z)',
      redoTip: r ? `重做：${PLAN_REDO[PLAN_REDO.length - 1].label} (⌘/Ctrl+Shift+Z)` : '规划页暂无可重做操作 (⌘/Ctrl+Shift+Z)',
      undo: planUndo, redo: planRedo,
    };
  });
}

/* ============================== 毛玻璃浮层管理 ============================== */
function closePlanPop(){
  if(PLAN_POP_EL){ PLAN_POP_EL.remove(); PLAN_POP_EL = null; }
}

function openPlanPop(anchorEl, contentNodes, extraCls){
  closePlanPop();
  const pop = h('div', { class: 'pl-pop' + (extraCls ? ' ' + extraCls : ''), role: 'menu' }, ...(Array.isArray(contentNodes) ? contentNodes : [contentNodes]));
  document.body.append(pop);
  const r = anchorEl && anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : { left: 200, bottom: 120, right: 200, top: 100 };
  const pr = pop.getBoundingClientRect();
  let left = r.left;
  let top = r.bottom + 6;
  if(left + pr.width > window.innerWidth - 10) left = Math.max(10, window.innerWidth - pr.width - 10);
  if(top + pr.height > window.innerHeight - 10) top = Math.max(10, r.top - pr.height - 6);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
  PLAN_POP_EL = pop;
  setTimeout(() => {
    const onDocDown = ev => {
      if(!PLAN_POP_EL) { document.removeEventListener('pointerdown', onDocDown, true); return; }
      if(PLAN_POP_EL.contains(ev.target)) return;
      if(anchorEl && anchorEl.contains && anchorEl.contains(ev.target)) return;
      closePlanPop();
      document.removeEventListener('pointerdown', onDocDown, true);
    };
    document.addEventListener('pointerdown', onDocDown, true);
  }, 0);
  return pop;
}

/* ============================== 原地直接编辑（彻底告别 window.prompt） ============================== */
function startInlineEdit(targetEl, initialText, opts, onCommit){
  if(!targetEl || targetEl.dataset.editing === '1') return;
  const o = opts || {};
  targetEl.dataset.editing = '1';
  targetEl.classList.add('pl-editing');
  targetEl.setAttribute('contenteditable', 'true');
  targetEl.setAttribute('spellcheck', 'false');
  targetEl.textContent = String(initialText ?? '');
  targetEl.focus();
  // 自动全选文字方便一键改写
  try{
    const range = document.createRange();
    range.selectNodeContents(targetEl);
    const sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(range);
  }catch{}

  let finished = false;
  const finish = commit => {
    if(finished) return;
    finished = true;
    const raw = targetEl.innerText != null ? targetEl.innerText : (targetEl.textContent || '');
    const cleaned = o.multiline ? raw.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trimEnd() : raw.replace(/\s*\n\s*/g, ' ').trim();
    targetEl.removeAttribute('contenteditable');
    targetEl.classList.remove('pl-editing');
    delete targetEl.dataset.editing;
    targetEl.removeEventListener('blur', onBlur);
    targetEl.removeEventListener('keydown', onKey);
    if(commit && cleaned !== String(initialText ?? '')){
      onCommit(cleaned);
    }else if(!commit){
      targetEl.textContent = String(initialText ?? '');
    }
  };
  const onBlur = () => finish(true);
  const onKey = ev => {
    ev.stopPropagation();
    if(ev.key === 'Escape'){ ev.preventDefault(); finish(false); }
    else if(ev.key === 'Enter' && (!o.multiline || ev.metaKey || ev.ctrlKey)){
      ev.preventDefault(); finish(true);
    }
  };
  targetEl.addEventListener('blur', onBlur);
  targetEl.addEventListener('keydown', onKey);
}

/* ============================== 图库实拍图解析 ============================== */
async function planHydrateCanvasPhotos(root){
  if(typeof luGetPhotoViewUrl !== 'function' || !root) return;
  const imgs = root.querySelectorAll('[data-plan-model]');
  for(const slot of imgs){
    const model = slot.dataset.planModel;
    if(!model) continue;
    let url = PLAN_PHOTO_MAP.get(model);
    if(url === undefined){
      url = await luGetPhotoViewUrl(model).catch(() => null) || '';
      PLAN_PHOTO_MAP.set(model, url);
    }
    if(url && slot.isConnected && !slot.querySelector('img')){
      slot.innerHTML = '';
      slot.append(h('img', { src: url, alt: model }));
    }
  }
}

async function planResolvePhotoDataUrl(model){
  if(!model || typeof luGetPhotoViewBlobOrUrl !== 'function') return '';
  try{
    const raw = await luGetPhotoViewBlobOrUrl(model);
    if(!raw) return '';
    if(typeof raw === 'string' && raw.startsWith('data:image/')) return raw;
    if(typeof luBlobToBytesExt === 'function' && typeof luBytesToDataUrl === 'function'){
      const be = await luBlobToBytesExt(raw);
      if(be) return luBytesToDataUrl(be.bytes, be.ext);
    }
  }catch{}
  return '';
}

async function buildHydratedDeckForExport(){
  const copy = JSON.parse(JSON.stringify(PLAN));
  delete copy._seededEmpty;
  for(const sl of (copy.slides || [])){
    for(const el of (sl.elements || [])){
      if(el.type === 'product_lane' && el.data && Array.isArray(el.data.lanes)){
        for(const ln of el.data.lanes){
          for(const b of (ln.byBand || [])){
            for(const c of (b || [])){
              if(!c.image || !c.image.startsWith('data:image/')){
                const du = await planResolvePhotoDataUrl(c.model);
                if(du) c.image = du;
              }
            }
          }
        }
      }
      if(el.type === 'future_lane' && el.data && Array.isArray(el.data.cards)){
        for(const c of el.data.cards){
          if(!c.image || !c.image.startsWith('data:image/')){
            const du = await planResolvePhotoDataUrl(c.model);
            if(du) c.image = du;
          }
        }
      }
    }
  }
  return copy;
}

/* ============================== 导出：原生可编辑 16:9 PPTX & 2× PNG ============================== */
async function exportPlanPptx(){
  ensurePlanLoaded();
  if(!window.AnyDPPT || !AnyDPPT.buildPlanDeckPptxBlob){ toast('PPTX 导出模块未加载'); return null; }
  toast('正在生成 16:9 原生可编辑 PPTX…', { ms: 2000 });
  const deck = await buildHydratedDeckForExport();
  const title = (deck.slides[0] && deck.slides[0].title) || 'AnyD_规划汇报';
  const res = AnyDPPT.buildPlanDeckPptxBlob(deck, { appVer: typeof AnyDVersion !== 'undefined' ? AnyDVersion.app : '5.5.0' });
  const outName = `${safeName(title)}_规划汇报.pptx`;
  const ret = await exportOut('pptx', outName, res.blob, '规划汇报');
  toast(`已导出 ${res.slides} 页原生可编辑 16:9 PPTX（含 ${res.images || 0} 张实拍图）`);
  return ret;
}

async function exportPlanSlidePng(){
  ensurePlanLoaded();
  const sl = planActiveSlide();
  if(!sl) return;
  const W = 1280, H = 720, S = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * S; canvas.height = H * S;
  const ctx = canvas.getContext('2d');
  if(!ctx) return;
  ctx.scale(S, S);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  const brandColor = PLAN.brandColor || '#0057A8';
  const ff = '"PingFang SC","Microsoft YaHei",system-ui,sans-serif';
  if(sl.showChrome !== false){
    ctx.fillStyle = brandColor;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1004, 0); ctx.lineTo(1068, 31); ctx.lineTo(1004, 62); ctx.lineTo(0, 62); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `700 28px ${ff}`; ctx.textBaseline = 'middle';
    ctx.fillText(String(sl.title || ''), 22, 31, 960);
    ctx.fillStyle = brandColor; ctx.font = `800 32px Arial,sans-serif`; ctx.textAlign = 'right';
    ctx.fillText(PLAN.brandText || 'Haier', 1260, 31); ctx.textAlign = 'left';
    if(sl.targetBar){
      ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.2; ctx.strokeRect(10, 66, 1260, 30);
      ctx.fillStyle = '#0f172a'; ctx.font = `700 13.5px ${ff}`;
      ctx.fillText(`□ ${sl.targetBar}`, 22, 81, 1236);
    }
  }
  for(const el of (sl.elements || [])){
    const d = el.data || {};
    ctx.save();
    if(el.type === 'callout_box'){
      ctx.strokeStyle = d.border || '#C00000'; ctx.lineWidth = d.strokeW || 1.8;
      ctx.setLineDash([8, 4, 2, 4]); ctx.strokeRect(el.x, el.y, el.w, el.h); ctx.setLineDash([]);
      if(d.label){
        ctx.fillStyle = d.color || '#C00000'; ctx.font = `700 ${d.fontSize || 12}px ${ff}`;
        ctx.textAlign = d.labelPos === 'top-left' ? 'left' : 'center';
        ctx.fillText(d.label, d.labelPos === 'top-left' ? el.x + 6 : el.x + el.w / 2, d.labelPos === 'top-left' ? el.y + 14 : el.y + el.h / 2);
      }
    }else if(el.type === 'badge'){
      ctx.fillStyle = d.color || '#ED7D31';
      ctx.beginPath(); ctx.arc(el.x + 10, el.y + 10, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 11px ${ff}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(d.num || '1'), el.x + 10, el.y + 10);
      if(d.label){
        ctx.fillStyle = d.textColor || '#0057A8'; ctx.font = `700 ${d.fontSize || 10}px ${ff}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        String(d.label).split('\n').forEach((ln, li) => ctx.fillText(ln, el.x + 25, el.y + li * 13));
      }
    }else if(el.type === 'arrow'){
      ctx.strokeStyle = d.color || '#C00000'; ctx.lineWidth = d.strokeW || 1.6;
      ctx.beginPath(); ctx.moveTo(d.x1 ?? el.x, d.y1 ?? el.y); ctx.lineTo(d.x2 ?? el.x + el.w, d.y2 ?? el.y + el.h); ctx.stroke();
    }else{
      if(d.bg && d.bg !== 'transparent'){ ctx.fillStyle = d.bg; ctx.fillRect(el.x, el.y, el.w, el.h); }
      ctx.strokeStyle = d.border || '#cbd5e1'; ctx.lineWidth = 0.8; ctx.strokeRect(el.x, el.y, el.w, el.h);
      let ty = el.y;
      if(d.header){
        ctx.fillStyle = d.headerColor || '#1E4E79'; ctx.fillRect(el.x, el.y, el.w, 24);
        ctx.fillStyle = '#fff'; ctx.font = `700 12px ${ff}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(d.header, el.x + el.w / 2, el.y + 12, el.w - 6);
        ty += 26;
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = d.color || '#0f172a';
      ctx.font = `500 ${d.fontSize || 10}px ${ff}`;
      if(d.text) String(d.text).split('\n').slice(0, 30).forEach((ln, li) => ctx.fillText(ln, el.x + 5, ty + 6 + li * 13, el.w - 10));
    }
    ctx.restore();
  }
  canvas.toBlob(async blob => {
    if(!blob) return;
    await exportOut('png', `${safeName(sl.title || '规划页')}.png`, blob, '规划汇报');
    toast('已导出当前页高清 2× PNG');
  }, 'image/png');
}

/* ============================== 数据刷新 / Excel 粘贴 / 多页管理 ============================== */
function planRefreshActiveSlideFromData(opt){
  ensurePlanLoaded();
  const sl = planActiveSlide();
  if(!sl) return;
  planPushUndo('按当前 GfK 数据同步全栏');
  const sc = PLAN.scope;
  const ds = typeof DS !== 'undefined' ? DS : null;
  const rs = typeof RULESET !== 'undefined' ? RULESET : null;
  const npd = typeof NPD !== 'undefined' ? NPD : null;
  if(sl.template === 'roadmap' && typeof AnyDPlan.syncRoadmapSlideToScope === 'function'){
    AnyDPlan.syncRoadmapSlideToScope(sl, ds, rs, npd, sc, opt || {});
  }else if(sl.template === 'profit'){
    const prof = AnyDPlan.extractProfitRowsFromGfk(ds, rs, sc);
    const tbl = sl.elements.find(e => e.type === 'profit_table');
    if(tbl){ tbl.data.rows = prof.rows; tbl.data.summaryText = prof.summaryText; sl.targetBar = prof.summaryText; }
  }
  savePlanDeck(); renderPlanTab();
  toast(opt && opt.applyLocalDraft ? '已生成本地 GfK+EPREL 初判并全栏对齐' : '已按当前口径同步刷新全栏与价位段');
}

/* 份额口径切换：量份额 (Units) / 额份额 (EUR) */
function planSwitchShareMetric(el, nextMetric){
  ensurePlanLoaded();
  const sc = PLAN.scope || (PLAN.scope = AnyDPlan.pickScopeDefaults(typeof DS !== 'undefined' ? DS : null));
  const metric = nextMetric === 'eur' ? 'eur' : 'units';
  const sl = planActiveSlide();
  const targets = sl && Array.isArray(sl.elements) ? sl.elements.filter(x => x.type === 'share_table') : (el ? [el] : []);
  const curEl = el || targets[0];
  if(sc.shareMetric === metric && curEl && curEl.data && curEl.data.matrix && curEl.data.matrix.metric === metric && !curEl.data.matrix.manualEdited) return;
  const hadManual = targets.some(x => x.data && x.data.matrix && x.data.matrix.manualEdited);
  planPushUndo(metric === 'eur' ? '切换为额份额' : '切换为量份额');
  sc.shareMetric = metric;
  const mx = AnyDPlan.computeShareMatrix(typeof DS !== 'undefined' ? DS : null, typeof RULESET !== 'undefined' ? RULESET : null, sc);
  targets.forEach(t => {
    t.data = t.data || {};
    t.data.matrix = mx;
    t.data.header = mx.periodLabel;
  });
  savePlanDeck(); renderPlanTab();
  toast(`已切换为${mx.metricLabel}${hadManual ? '（已按 GfK 重算，⌘Z 可撤销）' : ''}`);
}

/* 份额口径由来气泡（仅编辑画布可见，导出 PPT / PNG 时不导出） */
function openPlanShareOriginPopover(anchorEl, el){
  ensurePlanLoaded();
  const sc = PLAN.scope || {};
  const mx = (el && el.data && el.data.matrix) || {};
  const org = mx.origin || {};
  const metric = mx.metric || sc.shareMetric || 'units';
  const isManual = !!mx.manualEdited;
  const edges = (org.priceEdges || sc.priceEdges || AnyDPlan.DEFAULT_PRICE_EDGES).join(' / ');
  const rangeTxt = org.curRange ? `${org.curRange} vs ${org.prevRange || ''}` : `${mx.year || ''} vs ${mx.prevYear || ''}`;
  const kv = (k, v) => h('div', { class: 'pl-origin-kv' }, h('span', null, k), h('b', null, v));

  openPlanPop(anchorEl, [
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700' },
      '份额口径由来',
      h('button', { type: 'button', class: 'btn sm ghost', onclick: closePlanPop }, '×')),
    h('div', { class: 'pl-origin-status' + (isManual ? ' is-manual' : '') },
      h('span', { class: 'pl-origin-dot' + (isManual ? ' is-manual' : '') }),
      isManual ? 'GfK 实销 + 手动微调' : (org.source || 'GfK 实销（实时计算）')),
    kv('统计口径', metric === 'eur' ? '额份额（EUR 销额）' : '量份额（Units 销量）'),
    kv('市场 / 品类', `${org.market || (sc.market && sc.market !== 'ALL' ? sc.market : '全部市场')} · ${org.seg || (sc.seg && sc.seg !== 'ALL' ? sc.seg : '全品类')}`),
    kv('同比周期', `${rangeTxt} (${org.shortPeriod || mx.periodMode || 'YTD'})`),
    kv('价位分档', `${(mx.rows || []).length} 档（${edges} €）`),
    kv('对标集团', (mx.groups || []).join(' vs ') || '—'),
    kv('本期基数', `${org.totalText || (metric === 'eur' ? '总额 €0' : `总量 ${mx.totalUnits || 0} 台`)}${org.rowCount ? ` · ${org.rowCount} 条` : ''}`),
    h('div', { class: 'pl-acts-row', style: 'margin-top:2px' },
      h('button', { type: 'button', class: 'btn sm primary', style: 'flex:1', onclick: () => { closePlanPop(); openPlanScopeSharePopover(anchorEl); } }, '⚙ 调整口径/对手'),
      isManual ? h('button', {
        type: 'button', class: 'btn sm',
        onclick: () => {
          planPushUndo('恢复 GfK 份额');
          const fresh = AnyDPlan.computeShareMatrix(typeof DS !== 'undefined' ? DS : null, typeof RULESET !== 'undefined' ? RULESET : null, PLAN.scope);
          el.data.matrix = fresh; el.data.header = fresh.periodLabel;
          savePlanDeck(); closePlanPop(); renderPlanTab(); toast('已恢复 GfK 自动计算');
        },
      }, '↻ 恢复 GfK') : null),
    h('div', { class: 'pl-origin-note' }, '仅画布参考，导出 PPT / PNG 时不导出'),
  ], 'pl-pop-origin');
}

/* 统一「市场 / 品类 / 周期 / 价位段 / 对手品牌」可调整联动中枢 */
function openPlanScopeSharePopover(anchorEl){
  ensurePlanLoaded();
  const sc = PLAN.scope || (PLAN.scope = AnyDPlan.pickScopeDefaults(typeof DS !== 'undefined' ? DS : null));
  const ds = typeof DS !== 'undefined' ? DS : null;
  const markets = AnyDPlan.detectDatasetMarkets(ds);
  const segs = AnyDPlan.detectDatasetSegs(ds);
  const years = AnyDPlan.detectDatasetYears(ds);
  const allGroups = AnyDPlan.detectAllGroups(ds, sc);
  const ourGroup = sc.ourGroup || 'Haier';
  const curRivals = new Set(AnyDPlan.resolveScopeGroups(sc).rivalGroups);
  let curMetric = sc.shareMetric === 'eur' ? 'eur' : 'units';

  const mSel = h('select', {}, h('option', { value: 'ALL', selected: !sc.market || sc.market === 'ALL' }, '全部市场'), ...markets.map(m => h('option', { value: m, selected: sc.market === m }, m)));
  const sSel = h('select', {}, h('option', { value: 'ALL', selected: !sc.seg || sc.seg === 'ALL' }, '全品类'), ...segs.map(s => h('option', { value: s, selected: sc.seg === s }, s)));
  const ySel = h('select', {}, ...(years.length ? years : [new Date().getFullYear()]).map(y => h('option', { value: y, selected: Number(sc.year) === y }, `${y}年`)));
  const pSel = h('select', {},
    h('option', { value: 'ytd', selected: !sc.periodMode || sc.periodMode === 'ytd' }, '年累 YTD'),
    h('option', { value: 'full', selected: sc.periodMode === 'full' }, '全年 Full'),
    h('option', { value: 'mat', selected: sc.periodMode === 'mat' }, '近 12 月 MAT'));
  const edgesInp = h('input', { value: (sc.priceEdges || AnyDPlan.DEFAULT_PRICE_EDGES).join(', '), placeholder: '如 800, 1000, 1200, 1400' });

  const metricBox = h('div', { class: 'pl-chip-row' });
  const drawMetricChips = () => {
    metricBox.innerHTML = '';
    [['units', '量份额 (Units)'], ['eur', '额份额 (EUR)']].forEach(([k, lb]) => {
      metricBox.append(h('button', {
        type: 'button', class: 'pl-chip' + (curMetric === k ? ' on' : ''),
        onclick: () => { curMetric = k; drawMetricChips(); },
      }, lb));
    });
  };
  drawMetricChips();

  const rivalBox = h('div', { class: 'pl-chip-row' });
  const drawRivalChips = () => {
    rivalBox.innerHTML = '';
    const cands = allGroups.filter(g => g !== ourGroup);
    if(!cands.length){ rivalBox.append(h('span', { class: 'note' }, '当前数据暂无其他集团')); return; }
    cands.forEach(g => {
      const on = curRivals.has(g);
      rivalBox.append(h('button', {
        type: 'button', class: 'pl-chip' + (on ? ' on' : ''),
        onclick: () => {
          if(curRivals.has(g)){ if(curRivals.size > 1) curRivals.delete(g); else toast('至少保留 1 个对手品牌'); }
          else if(curRivals.size < 3) curRivals.add(g);
          else toast('最多同时对标 3 个对手集团');
          drawRivalChips();
        },
      }, g));
    });
  };
  drawRivalChips();

  const presetBtn = (lb, arr) => h('button', { type: 'button', class: 'pl-chip', onclick: () => { edgesInp.value = arr.join(', '); } }, lb);

  openPlanPop(anchorEl, [
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700' },
      '调整年累份额 · 价位段 · 对手',
      h('button', { type: 'button', class: 'btn sm ghost', onclick: closePlanPop }, '×')),
    h('div', { class: 'pl-grid2' },
      h('label', { class: 'pl-fld' }, '国家 / 市场', mSel),
      h('label', { class: 'pl-fld' }, '细分品类', sSel)),
    h('div', { class: 'pl-grid2' },
      h('label', { class: 'pl-fld' }, '基准年份', ySel),
      h('label', { class: 'pl-fld' }, '统计周期', pSel)),
    h('div', { class: 'pl-fld' }, '份额口径', metricBox),
    h('div', { class: 'pl-fld' }, `对手品牌（可多选 1–3 个，格数自动同步）`, rivalBox),
    h('label', { class: 'pl-fld' }, '价位段切分点（€，逗号分隔）', edgesInp),
    h('div', { class: 'pl-chip-row' },
      presetBtn('5档 800-1400', [800, 1000, 1200, 1400]),
      presetBtn('4档 700-1300', [700, 1000, 1300]),
      presetBtn('大众 500-1200', [500, 700, 900, 1200])),
    h('div', { style: 'display:flex;gap:6px;margin-top:4px' },
      h('button', {
        type: 'button', class: 'btn sm primary', style: 'flex:1',
        onclick: () => {
          const parsedEdges = [...new Set(edgesInp.value.split(/[,，\s/]+/).map(Number).filter(n => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
          sc.market = mSel.value;
          sc.seg = sSel.value;
          sc.year = Number(ySel.value) || sc.year;
          sc.periodMode = pSel.value;
          sc.shareMetric = curMetric;
          if(parsedEdges.length) sc.priceEdges = parsedEdges;
          sc.rivalGroups = [...curRivals];
          sc.groups = [ourGroup, ...sc.rivalGroups];
          closePlanPop();
          planRefreshActiveSlideFromData({ applyLocalDraft: false });
        },
      }, '应用并同步全栏对齐'))
  ], 'pl-pop-scope');
}

/* 智小能全链路规划指令派发（工作空间直连写盘 + 自动复制指令） */
async function triggerPlanZhixiaoneng(mode){
  ensurePlanLoaded(); closePlanPop();
  const ds = typeof DS !== 'undefined' ? DS : null;
  const rs = typeof RULESET !== 'undefined' ? RULESET : null;
  const npd = typeof NPD !== 'undefined' ? NPD : null;
  const factPack = AnyDPlan.buildPlanFactPack(PLAN, ds, rs, npd);
  const promptText = AnyDPlan.buildPlanZhixiaonengPrompt(factPack, { mode: mode || 'full' });
  let copied = false, written = false;
  if(navigator.clipboard && navigator.clipboard.writeText){
    try{ await navigator.clipboard.writeText(promptText); copied = true; }catch{}
  }
  if(typeof WEB !== 'undefined' && WEB && WEB.fs && typeof WEB.fs.write === 'function'){
    try{
      await WEB.fs.write('AnyD联动/plan-request.json', JSON.stringify({
        type: 'anyd-plan-request',
        mode: mode || 'full',
        createdAt: new Date().toISOString(),
        factPack,
        prompt: promptText,
      }, null, 2));
      written = true;
    }catch{}
  }
  const label = mode === 'persona' ? '用户洞察' : (mode === 'strategy' ? '对标+目标+阵容+问题需求' : '全链路规划');
  if(written && copied) toast(`已写入工作区 AnyD联动/plan-request.json 并复制「${label}」指令，粘贴给智小能即可联网分析并自动写回画布`, { ms: 6000 });
  else if(copied) toast(`已复制「${label}」指令！粘贴给智小能联网分析后，把返回的 JSON 贴回「粘贴智小能结论」即可`, { ms: 6000 });
  else openPlanPasteInsightsModal(promptText);
}

function openPlanPasteInsightsModal(previewPrompt){
  const box = $('#modalBody'), shell = $('#modal .modal-box');
  if(!box || !shell) return;
  closePop(); closePlanPop(); disposeCharts(box);
  shell.classList.remove('cmdk-box', 'card-sheet', 'lu-cal-sheet', 'lu-photo-sheet');
  shell.classList.add('xl');
  const ta = h('textarea', {
    class: 'inp', style: 'width:100%;height:240px;font-family:var(--font-mono);font-size:12px;line-height:1.45',
    placeholder: '粘贴智小能返回的规划 JSON（支持直接粘贴整段含 ```json ... ``` 的回复）…',
  });
  box.innerHTML = '';
  box.append(
    h('h2', null, '粘贴智小能规划结论并回填画布'),
    h('p', { class: 'note', style: 'margin:0 0 10px' }, '支持同时或单独更新：用户洞察、分档对标结论、市场目标横条、27年目标、分档27年阵容与问题需求。'),
    ta,
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px' },
      previewPrompt ? h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { navigator.clipboard?.writeText(previewPrompt).catch(() => {}); toast('已复制请求指令'); } }, '复制请求指令') : h('span'),
      h('div', { style: 'display:flex;gap:8px' },
        h('button', { type: 'button', class: 'btn', onclick: closeModal }, '取消'),
        h('button', {
          type: 'button', class: 'btn primary',
          onclick: () => {
            const sl = planActiveSlide();
            if(!sl) return;
            try{
              planPushUndo('应用智小能规划结论');
              const updated = AnyDPlan.applyPlanInsightsPayload(sl, ta.value, { ds: DS, ruleset: RULESET, npd: NPD });
              if(!updated.length){ toast('未识别到可回填的规划字段'); return; }
              savePlanDeck(); closeModal(); renderPlanTab();
              toast(`已由智小能回填：${updated.join('、')}`);
            }catch(err){ toast('解析失败：' + err.message); }
          },
        }, '解析并回填到画布'))));
  showModalBox();
  setTimeout(() => ta.focus(), 40);
}

function openPlanZhixiaonengPopover(anchorEl, defaultMode){
  const connected = !!(typeof WEB !== 'undefined' && WEB);
  openPlanPop(anchorEl, [
    h('div', { style: 'padding:4px 8px;font-size:11px;color:var(--muted);display:flex;align-items:center;gap:6px' },
      h('span', { class: 'pl-ai-dot' + (connected ? ' on' : '') }),
      connected ? '已连接工作文件夹 · 智小能可自动写回画布' : '未连接工作文件夹 · 支持复制指令与粘贴回填'),
    h('div', { class: 'pl-pop-sep' }),
    h('button', { type: 'button', class: 'pl-pop-item', onclick: () => triggerPlanZhixiaoneng('full') }, '✦ 全链路联网规划', h('small', null, '用户→对标→27目标→阵容')),
    h('button', { type: 'button', class: 'pl-pop-item', onclick: () => triggerPlanZhixiaoneng('persona') }, '✦ 仅生成「用户洞察」', h('small', null, '国家/价位/因素')),
    h('button', { type: 'button', class: 'pl-pop-item', onclick: () => triggerPlanZhixiaoneng('strategy') }, '✦ 生成对标+目标+阵容+问题', h('small', null, '联网参数对比')),
    h('div', { class: 'pl-pop-sep' }),
    h('button', { type: 'button', class: 'pl-pop-item', onclick: () => { closePlanPop(); planRefreshActiveSlideFromData({ applyLocalDraft: true }); } }, '⚡ 本地 GfK+EPREL 自动初判', h('small', null, '秒级离线')),
    h('button', { type: 'button', class: 'pl-pop-item', onclick: () => { closePlanPop(); openPlanPasteInsightsModal(); } }, '📋 粘贴智小能结论 JSON', h('small', null, '手动回填')),
  ], defaultMode ? '' : '');
}

function openProfitPasteModal(el){
  const box = $('#modalBody'), shell = $('#modal .modal-box');
  if(!box || !shell) return;
  closePop(); closePlanPop(); disposeCharts(box);
  shell.classList.remove('cmdk-box', 'card-sheet', 'lu-cal-sheet', 'lu-photo-sheet');
  shell.classList.add('xl');
  const ta = h('textarea', {
    class: 'inp', style: 'width:100%;height:220px;font-family:var(--font-mono);font-size:12px;line-height:1.45',
    placeholder: '在 Excel 框选盈利能力明细行（可含表头）→ Ctrl/⌘+C → 粘贴到这里…',
  });
  const modeSel = h('select', { class: 'inp' },
    h('option', { value: 'replace' }, '覆盖当前表全部行'),
    h('option', { value: 'append' }, '追加到当前表末尾'));
  box.innerHTML = '';
  box.append(
    h('h2', null, '从 Excel 粘贴盈利能力分析表'),
    h('p', { class: 'note', style: 'margin:0 0 10px' }, '自动识别制表符与逗号，兼容合并单元格的空平台继承，并自动重算衍生公式。'),
    ta,
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px' },
      h('label', { style: 'display:flex;align-items:center;gap:8px;font-size:var(--fs-sm)' }, '导入方式', modeSel),
      h('div', { style: 'display:flex;gap:8px' },
        h('button', { type: 'button', class: 'btn', onclick: closeModal }, '取消'),
        h('button', {
          type: 'button', class: 'btn primary',
          onclick: () => {
            const parsed = AnyDPlan.parsePastedProfitTsv(ta.value);
            if(!parsed.rows.length){ toast('未识别到有效明细行'); return; }
            planPushUndo('从 Excel 粘贴盈利能力表');
            el.data.rows = modeSel.value === 'append' ? (el.data.rows || []).concat(parsed.rows) : parsed.rows;
            const rc = AnyDPlan.recalcProfitTable(el.data.rows);
            el.data.rows = rc.rows; el.data.summaryText = rc.summaryText;
            const sl = planActiveSlide();
            if(sl && sl.template === 'profit') sl.targetBar = rc.summaryText;
            savePlanDeck(); closeModal(); renderPlanTab();
            toast(`已导入 ${parsed.rows.length} 行盈利明细并完成公式重算`);
          },
        }, '解析并填入表格'))));
  showModalBox();
  setTimeout(() => ta.focus(), 40);
}

function planAddSlide(kind){
  ensurePlanLoaded(); closePlanPop();
  planPushUndo('新增幻灯片');
  const ds = typeof DS !== 'undefined' ? DS : null;
  const rs = typeof RULESET !== 'undefined' ? RULESET : null;
  const npd = typeof NPD !== 'undefined' ? NPD : null;
  let sl;
  if(kind === 'roadmap') sl = AnyDPlan.createRoadmapSlide(ds, rs, npd, PLAN.scope, { profitSlideId: (PLAN.slides.find(x => x.template === 'profit') || {}).id || '' });
  else if(kind === 'profit') sl = AnyDPlan.createProfitSlide(ds, rs, PLAN.scope);
  else sl = AnyDPlan.createBlankSlide();
  PLAN.slides.push(sl); PLAN.activeSlideId = sl.id; PLAN_UI.selectedId = null;
  savePlanDeck(); renderPlanTab();
}

function planDeleteSlide(slideId){
  if(!PLAN || PLAN.slides.length <= 1){ toast('至少需保留 1 页幻灯片'); return; }
  planPushUndo('删除幻灯片');
  const idx = PLAN.slides.findIndex(s => s.id === slideId);
  if(idx < 0) return;
  PLAN.slides.splice(idx, 1);
  if(PLAN.activeSlideId === slideId) PLAN.activeSlideId = PLAN.slides[Math.max(0, idx - 1)].id;
  PLAN_UI.selectedId = null; savePlanDeck(); renderPlanTab();
}

function planMoveSlide(slideId, delta){
  const i = PLAN.slides.findIndex(s => s.id === slideId), j = i + delta;
  if(i < 0 || j < 0 || j >= PLAN.slides.length) return;
  planPushUndo('调整页面顺序');
  const [it] = PLAN.slides.splice(i, 1);
  PLAN.slides.splice(j, 0, it);
  savePlanDeck(); renderPlanTab();
}

function planDuplicateSlide(slideId){
  const src = PLAN && PLAN.slides.find(s => s.id === slideId); if(!src) return;
  planPushUndo('复制幻灯片');
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = AnyDPlan.puid('sl'); copy.name = `${src.name} (副本)`;
  (copy.elements || []).forEach(el => { el.id = AnyDPlan.puid(el.type.slice(0, 3)); });
  PLAN.slides.splice(PLAN.slides.indexOf(src) + 1, 0, copy);
  PLAN.activeSlideId = copy.id; savePlanDeck(); renderPlanTab();
}

function planDuplicateSelectedEl(){
  const sl = planActiveSlide(), el = planSelectedEl();
  if(!sl || !el) return;
  planPushUndo('复制框体');
  const c = JSON.parse(JSON.stringify(el));
  c.id = AnyDPlan.puid(el.type.slice(0, 3));
  c.x = Math.min(AnyDPlan.SLIDE_W - c.w, c.x + 18);
  c.y = Math.min(AnyDPlan.SLIDE_H - c.h, c.y + 18);
  sl.elements.push(c); PLAN_UI.selectedId = c.id;
  savePlanDeck(); renderPlanTab();
}

/* ============================== 产品卡即点即换检索浮层（对手 / Haier / 27 年阵容） ============================== */
function openPlanCardPopover(anchorEl, opts){
  const { el, mode, card, listRef, index } = opts;
  const isFuture = mode === 'future';
  const searchInp = h('input', { type: 'search', class: 'inp', placeholder: '搜索 GfK / 新品库型号或品牌一键替换…' });
  const resultsBox = h('div', { class: 'pl-pop-results' });
  const fModel = h('input', { class: 'inp', value: card.model || '' });
  const fLine1 = h('input', { class: 'inp', value: isFuture ? (card.price || '') : (card.asp ? String(card.asp) : '') });
  const fLine2 = h('input', { class: 'inp', value: isFuture ? (card.specs || '') : `${card.eec || ''}${card.vol ? '/' + card.vol + 'L' : ''}` });
  const fDate = h('input', { class: 'inp', value: isFuture ? (card.hrDate || '') : (card.unitsText || '') });

  const drawResults = q => {
    const hits = AnyDPlan.searchCatalogModels(typeof DS !== 'undefined' ? DS : null, typeof NPD !== 'undefined' ? NPD : null, q, { limit: 16 });
    resultsBox.innerHTML = '';
    if(!hits.length){ resultsBox.append(h('div', { class: 'note', style: 'padding:8px;text-align:center' }, '无匹配型号')); return; }
    hits.forEach(it => {
      resultsBox.append(h('button', {
        type: 'button', class: 'pl-res-row',
        onclick: () => {
          planPushUndo('替换产品卡片');
          if(isFuture){
            Object.assign(card, {
              model: it.model, price: it.asp ? `${it.asp}€` : (card.price || '待定'),
              specs: it.specs || `${it.vol ? it.vol + 'L' : ''}${it.eec ? ' · NEL:' + it.eec : ''}`.replace(/^ · /, ''),
              hrDate: it.launchYm || card.hrDate || '27.Q2', image: '',
            });
          }else{
            Object.assign(card, {
              model: it.model, brand: it.brand, group: it.group, eec: it.eec, vol: it.vol,
              dims: it.dims, asp: it.asp, units: it.units, unitsText: it.unitsText, launchYm: it.launchYm, image: '',
            });
          }
          PLAN_PHOTO_MAP.delete(it.model);
          savePlanDeck(); closePlanPop(); renderPlanTab();
          toast(`已替换为 ${it.model}`);
        },
      },
        h('span', { class: 'pl-res-tag' }, it.source),
        h('b', null, it.model),
        h('span', { class: 'pl-res-meta' }, `${it.brand || ''}${it.asp ? ' · ' + it.asp + '€' : ''}`)));
    });
  };
  searchInp.oninput = () => drawResults(searchInp.value);
  drawResults('');

  const applyManual = () => {
    planPushUndo('编辑产品卡片');
    card.model = fModel.value.trim() || card.model;
    if(isFuture){
      card.price = fLine1.value.trim();
      card.specs = fLine2.value.trim();
      card.hrDate = fDate.value.trim();
    }else{
      card.asp = Number(fLine1.value.replace(/[€,\s]/g, '')) || 0;
      const parts = fLine2.value.split('/');
      if(parts.length >= 2){ card.eec = parts[0].trim(); card.vol = Number(parts[1].replace(/[Ll\s]/g, '')) || card.vol; }
      else if(fLine2.value.trim()) card.vol = Number(fLine2.value.replace(/[Ll\s]/g, '')) || card.vol;
      card.unitsText = fDate.value.trim();
    }
    savePlanDeck(); closePlanPop(); renderPlanTab();
  };

  openPlanPop(anchorEl, [
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700' },
      isFuture ? '编辑 / 替换未来新品卡' : '编辑 / 替换产品卡',
      h('button', { type: 'button', class: 'btn sm ghost', onclick: closePlanPop }, '×')),
    searchInp,
    resultsBox,
    h('div', { class: 'pl-pop-sep' }),
    h('div', { class: 'pl-grid2' },
      h('label', { class: 'pl-fld' }, '型号', fModel),
      h('label', { class: 'pl-fld' }, isFuture ? '目标价' : 'ASP (€)', fLine1)),
    h('div', { class: 'pl-grid2' },
      h('label', { class: 'pl-fld' }, isFuture ? '核心卖点' : '能效/容积', fLine2),
      h('label', { class: 'pl-fld' }, isFuture ? 'HR 上市日' : '销量文本', fDate)),
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px' },
      h('button', {
        type: 'button', class: 'btn sm danger-ghost',
        onclick: () => {
          if(Array.isArray(listRef) && index >= 0){
            planPushUndo('删除产品卡片');
            listRef.splice(index, 1);
            savePlanDeck(); closePlanPop(); renderPlanTab();
          }
        },
      }, '删除卡片'),
      h('div', { style: 'display:flex;gap:5px' },
        h('button', { type: 'button', class: 'btn sm', onclick: closePlanPop }, '取消'),
        h('button', { type: 'button', class: 'btn sm primary', onclick: applyManual }, '应用')))
  ], 'pl-pop-card');
  setTimeout(() => searchInp.focus(), 30);
}

/* ============================== 苹果风选中悬浮迷你快捷条（零闪烁原地更新） ============================== */
function updatePlanCtxBar(){
  const wrap = $('#plCanvasWrap');
  if(!wrap) return;
  if(PLAN_CTX_BAR){ PLAN_CTX_BAR.remove(); PLAN_CTX_BAR = null; }
  const el = planSelectedEl(), sl = planActiveSlide();
  if(!el || !sl || PLAN_UI.tool !== 'select') return;
  const d = el.data || (el.data = {});
  const bar = h('div', { class: 'pl-ctxbar', onpointerdown: ev => ev.stopPropagation() });

  // 语境化快捷操作
  if(['text_box', 'conclusion', 'issue_box'].includes(el.type)){
    ['#0F172A', '#0057A8', '#C00000', '#0A7A3E'].forEach(c =>
      bar.append(h('button', { type: 'button', class: 'pl-swatch', title: '切换文字色', style: `background:${c}`, onclick: () => { planPushUndo('改文字色'); d.color = c; savePlanDeck(); renderPlanTab(); } })));
    bar.append(h('span', { class: 'pl-ctx-sep' }),
      h('button', { type: 'button', title: '缩小字号', onclick: () => { planPushUndo('缩小字号'); d.fontSize = Math.max(7, (d.fontSize || 10) - 1); savePlanDeck(); renderPlanTab(); } }, 'A−'),
      h('button', { type: 'button', title: '放大字号', onclick: () => { planPushUndo('放大字号'); d.fontSize = Math.min(36, (d.fontSize || 10) + 1); savePlanDeck(); renderPlanTab(); } }, 'A+'));
  }else if(el.type === 'callout_box'){
    ['#C00000', '#0057A8', '#ED7D31', '#0A7A3E'].forEach(c =>
      bar.append(h('button', { type: 'button', class: 'pl-swatch', title: '切换框色', style: `background:${c}`, onclick: () => { planPushUndo('改框色'); d.border = c; d.color = c; savePlanDeck(); renderPlanTab(); } })));
    bar.append(h('span', { class: 'pl-ctx-sep' }),
      h('button', { type: 'button', title: '切换虚线/实线', onclick: () => { planPushUndo('切换线型'); d.dash = d.dash ? '' : 'dashDot'; savePlanDeck(); renderPlanTab(); } }, d.dash ? '实线' : '虚线'));
  }else if(el.type === 'badge'){
    ['#ED7D31', '#0057A8', '#C00000', '#0A7A3E'].forEach(c =>
      bar.append(h('button', { type: 'button', class: 'pl-swatch', title: '切换圆球色', style: `background:${c}`, onclick: () => { planPushUndo('改圆球色'); d.color = c; savePlanDeck(); renderPlanTab(); } })));
  }else if(el.type === 'share_table'){
    const curM = (d.matrix && d.matrix.metric) || (PLAN.scope && PLAN.scope.shareMetric) || 'units';
    bar.append(
      h('button', { type: 'button', class: curM !== 'eur' ? 'on' : '', title: '切换为量份额（Units）', onclick: () => planSwitchShareMetric(el, 'units') }, '量'),
      h('button', { type: 'button', class: curM === 'eur' ? 'on' : '', title: '切换为额份额（EUR）', onclick: () => planSwitchShareMetric(el, 'eur') }, '额'),
      h('span', { class: 'pl-ctx-sep' }),
      h('button', { type: 'button', onclick: ev => openPlanScopeSharePopover(ev.currentTarget) }, '⚙ 调整份额/对手'),
      h('button', { type: 'button', onclick: () => { planPushUndo('恢复 GfK 份额'); d.matrix = AnyDPlan.computeShareMatrix(DS, RULESET, PLAN.scope); d.header = d.matrix.periodLabel; savePlanDeck(); renderPlanTab(); toast('已恢复 GfK 自动计算'); } }, '↻ 恢复 GfK'));
  }else if(el.type === 'persona'){
    bar.append(h('button', { type: 'button', onclick: () => triggerPlanZhixiaoneng('persona') }, '✦ 智小能洞察'));
  }else if(el.type === 'conclusion'){
    bar.append(
      h('button', { type: 'button', onclick: () => triggerPlanZhixiaoneng('strategy') }, '✦ 智小能对标'),
      h('button', { type: 'button', onclick: () => planRefreshActiveSlideFromData({ applyLocalDraft: true }) }, '⚡ 本地初判'));
  }else if(el.type === 'issue_box'){
    bar.append(h('button', { type: 'button', onclick: () => triggerPlanZhixiaoneng('strategy') }, '✦ 智小能提炼'));
  }else if(el.type === 'profit_table'){
    bar.append(
      h('button', { type: 'button', onclick: () => openProfitPasteModal(el) }, 'Excel 粘贴'),
      h('button', { type: 'button', onclick: () => { planPushUndo('带出 GfK 骨架'); const p = AnyDPlan.extractProfitRowsFromGfk(DS, RULESET, PLAN.scope); d.rows = p.rows; d.summaryText = p.summaryText; sl.targetBar = p.summaryText; savePlanDeck(); renderPlanTab(); } }, '↻ GfK 骨架'));
  }else if(el.type === 'future_lane'){
    bar.append(
      h('button', { type: 'button', onclick: () => triggerPlanZhixiaoneng('strategy') }, '✦ 智小能阵容'),
      h('button', { type: 'button', onclick: () => {
        planPushUndo('新增未来新品卡');
        const nc = { id: AnyDPlan.puid('fc'), model: '新规划型号', price: '1199€', specs: '500L+ · NEL: A', hrDate: '27.Q2', image: '' };
        if(Array.isArray(d.byBand) && d.byBand.length) d.byBand[0].push(nc);
        else { d.cards = d.cards || []; d.cards.push(nc); }
        savePlanDeck(); renderPlanTab();
      } }, '＋ 加新品卡'));
  }else if(el.type === 'product_lane'){
    bar.append(
      h('button', { type: 'button', onclick: ev => openPlanScopeSharePopover(ev.currentTarget) }, '⚙ 选对手/价位'),
      h('button', { type: 'button', onclick: () => {
        planPushUndo('刷新泳道');
        const lu = AnyDPlan.extractLineupCardsForPlan(DS, RULESET, PLAN.scope);
        d.lanes = d.role === 'our' ? [{ group: PLAN.scope.ourGroup || 'Haier', label: `${PLAN.scope.ourGroup || 'Haier'} 机型`, byBand: lu.ourByBand }] : lu.rivalLanes;
        d.bands = lu.bands; savePlanDeck(); renderPlanTab(); toast('已从 GfK 更新本泳道');
      } }, '↻ 刷新泳道'));
  }

  bar.append(
    h('span', { class: 'pl-ctx-sep' }),
    h('button', { type: 'button', title: '置顶', onclick: () => { const i = sl.elements.indexOf(el); if(i < sl.elements.length - 1){ planPushUndo('置顶'); sl.elements.splice(i, 1); sl.elements.push(el); savePlanDeck(); renderPlanTab(); } } }, '↑'),
    h('button', { type: 'button', title: '复制 (⌘D)', onclick: planDuplicateSelectedEl }, '⧉'),
    h('button', { type: 'button', title: '打开右侧格式面板', onclick: () => { PLAN_UI.inspectorOpen = true; renderPlanTab(); } }, '格式'),
    h('button', { type: 'button', class: 'del', title: '删除 (Delete)', onclick: () => { planPushUndo('删除框体'); sl.elements = sl.elements.filter(x => x.id !== el.id); PLAN_UI.selectedId = null; savePlanDeck(); patchPlanSelectionDom(); } }, '×'));

  wrap.append(bar);
  const s = PLAN_UI.appliedScale || 0.78;
  const cx = (el.x + el.w / 2) * s;
  const topPx = el.y * s;
  const bw = bar.offsetWidth || 220;
  const left = Math.max(4, Math.min((AnyDPlan.SLIDE_W * s) - bw - 4, cx - bw / 2));
  const top = topPx > 46 ? topPx - 40 : (el.y + el.h) * s + 8;
  bar.style.left = `${Math.round(left)}px`;
  bar.style.top = `${Math.round(top)}px`;
  PLAN_CTX_BAR = bar;
}

function patchPlanSelectionDom(){
  const canvas = $('#plCanvas');
  if(!canvas) return;
  canvas.querySelectorAll('.pl-el').forEach(node => {
    const on = node.dataset.elId === PLAN_UI.selectedId;
    node.classList.toggle('is-sel', on);
    node.querySelectorAll('.pl-handle').forEach(hd => hd.remove());
    if(on){
      ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(hd => node.append(h('i', { class: 'pl-handle', 'data-h': hd })));
    }
  });
  updatePlanCtxBar();
  if(PLAN_UI.inspectorOpen) renderPlanInspectorOnly();
}

/* ============================== 画布交互（拖拽 / 8手柄缩放 / 磁吸 / 拖拉建框 / 缩放平移） ============================== */
function planComputeCanvasScale(stageEl){
  if(PLAN_UI.zoom !== 'fit' && Number.isFinite(Number(PLAN_UI.zoom))){
    return Math.max(0.38, Math.min(1.5, Number(PLAN_UI.zoom)));
  }
  const availW = Math.max(420, ((stageEl && stageEl.clientWidth) || 1000) - 44);
  const availH = Math.max(280, ((stageEl && stageEl.clientHeight) || 640) - 70);
  return Math.max(0.38, Math.min(1.25, Math.min(availW / AnyDPlan.SLIDE_W, availH / AnyDPlan.SLIDE_H)));
}

function planAttachCanvasInteractions(canvasEl, stageEl, applyScale){
  const snap = v => PLAN_UI.snapGrid ? Math.round(v / 4) * 4 : Math.round(v);
  const getScale = () => {
    const r = canvasEl.getBoundingClientRect();
    return r.width > 0 ? r.width / AnyDPlan.SLIDE_W : (PLAN_UI.appliedScale || 0.78);
  };
  const clientToLogical = (cx, cy) => {
    const r = canvasEl.getBoundingClientRect(), s = getScale();
    return { x: Math.max(0, Math.min(AnyDPlan.SLIDE_W, (cx - r.left) / s)), y: Math.max(0, Math.min(AnyDPlan.SLIDE_H, (cy - r.top) / s)) };
  };
  const clearGuides = () => canvasEl.querySelectorAll('.pl-guide-x,.pl-guide-y').forEach(n => n.remove());
  const showGuide = (axis, pos) => {
    const g = document.createElement('div');
    g.className = axis === 'x' ? 'pl-guide-x' : 'pl-guide-y';
    g.style[axis === 'x' ? 'top' : 'left'] = `${pos}px`;
    canvasEl.append(g);
  };

  // ⌘/Ctrl + 滚轮平滑缩放画布
  stageEl.addEventListener('wheel', ev => {
    if(!(ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    const cur = PLAN_UI.appliedScale || 0.78;
    const delta = ev.deltaY < 0 ? 0.06 : -0.06;
    PLAN_UI.zoom = Math.max(0.4, Math.min(1.5, Math.round((cur + delta) * 100) / 100));
    applyScale();
    updatePlanCtxBar();
  }, { passive: false });

  // 按住空格或中键拖动画布平移
  stageEl.addEventListener('pointerdown', ev => {
    if(!(PLAN_UI.spaceReady || ev.button === 1)) return;
    ev.preventDefault(); ev.stopPropagation();
    stageEl.classList.add('is-panning');
    const sx = ev.clientX, sy = ev.clientY, sl0 = stageEl.scrollLeft, st0 = stageEl.scrollTop;
    const onMove = mv => { stageEl.scrollLeft = sl0 - (mv.clientX - sx); stageEl.scrollTop = st0 - (mv.clientY - sy); };
    const onUp = () => { stageEl.classList.remove('is-panning'); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, true);

  canvasEl.addEventListener('pointerdown', ev => {
    if(ev.button !== 0 || PLAN_UI.spaceReady) return;
    if(ev.target.closest('[contenteditable="true"],input,textarea,select,.pl-jump-chip,.pl-band-add,.pl-share-origin-pill')) return;
    const sl = planActiveSlide();
    if(!sl) return;

    // 1. 拉框创建模式
    if(PLAN_UI.tool !== 'select'){
      ev.preventDefault();
      const start = clientToLogical(ev.clientX, ev.clientY);
      const marquee = document.createElement('div');
      marquee.className = 'pl-marquee';
      canvasEl.append(marquee);
      let bx = start.x, by = start.y, bw = 0, bh = 0;
      const onMove = mv => {
        const cur = clientToLogical(mv.clientX, mv.clientY);
        bx = Math.min(start.x, cur.x); by = Math.min(start.y, cur.y);
        bw = Math.abs(cur.x - start.x); bh = Math.abs(cur.y - start.y);
        marquee.style.cssText = `left:${bx}px;top:${by}px;width:${bw}px;height:${bh}px`;
        marquee.textContent = `${Math.round(bw)}×${Math.round(bh)}`;
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        marquee.remove();
        const t = PLAN_UI.tool;
        const defSize = t === 'badge' ? [140, 32] : (t === 'profit_table' ? [1200, 420] : (t === 'share_table' ? [200, 360] : (t === 'product_lane' ? [240, 420] : [180, 96])));
        const box = bw >= 16 && bh >= 12 ? { x: snap(bx), y: snap(by), w: snap(bw), h: snap(bh) } : { x: snap(bx), y: snap(by), w: defSize[0], h: defSize[1] };
        const extra = t === 'share_table'
          ? { matrix: AnyDPlan.computeShareMatrix(DS, RULESET, PLAN.scope) }
          : (t === 'profit_table' ? { rows: AnyDPlan.extractProfitRowsFromGfk(DS, RULESET, PLAN.scope).rows } : (t === 'arrow' ? { x1: bx, y1: by, x2: bx + box.w, y2: by + box.h, arrowEnd: true } : {}));
        planPushUndo(`新增${PLAN_TOOL_LABELS[t] || t}`);
        const newEl = AnyDPlan.createElement(t, box, extra);
        sl.elements.push(newEl);
        PLAN_UI.selectedId = newEl.id;
        PLAN_UI.tool = 'select';
        savePlanDeck(); renderPlanTab();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // 2. 缩放手柄
    const handle = ev.target.closest('.pl-handle[data-h]');
    if(handle){
      const el = planSelectedEl();
      const dom = canvasEl.querySelector(`.pl-el[data-el-id="${el && el.id}"]`);
      if(!el || !dom) return;
      ev.preventDefault(); ev.stopPropagation();
      const mode = handle.dataset.h, sx = ev.clientX, sy = ev.clientY;
      const orig = { x: el.x, y: el.y, w: el.w, h: el.h };
      let changed = false;
      const onMove = mv => {
        const sc = getScale(), dx = (mv.clientX - sx) / sc, dy = (mv.clientY - sy) / sc;
        let nx = orig.x, ny = orig.y, nw = orig.w, nh = orig.h;
        if(mode.includes('e')) nw = Math.max(24, orig.w + dx);
        if(mode.includes('s')) nh = Math.max(18, orig.h + dy);
        if(mode.includes('w')){ nw = Math.max(24, orig.w - dx); nx = orig.x + (orig.w - nw); }
        if(mode.includes('n')){ nh = Math.max(18, orig.h - dy); ny = orig.y + (orig.h - nh); }
        el.x = Math.max(0, snap(nx)); el.y = Math.max(0, snap(ny));
        el.w = Math.min(AnyDPlan.SLIDE_W - el.x, snap(nw));
        el.h = Math.min(AnyDPlan.SLIDE_H - el.y, snap(nh));
        dom.style.left = el.x + 'px'; dom.style.top = el.y + 'px';
        dom.style.width = el.w + 'px'; dom.style.height = el.h + 'px';
        updatePlanCtxBar();
        changed = true;
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if(changed){
          const cur = { x: el.x, y: el.y, w: el.w, h: el.h };
          Object.assign(el, orig);
          planPushUndo('调整框体尺寸');
          Object.assign(el, cur);
          if(el.type === 'arrow'){ el.data.x1 = el.x; el.data.y1 = el.y; el.data.x2 = el.x + el.w; el.data.y2 = el.y + el.h; }
          savePlanDeck();
          if(PLAN_UI.inspectorOpen) renderPlanInspectorOnly();
          updatePlanCtxBar();
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // 3. 零闪烁选中 + 拖拽移动（单击卡片不拖拽时，放开后自动打开卡片快速替换浮层）
    const elDom = ev.target.closest('.pl-el[data-el-id]');
    if(!elDom){
      if(PLAN_UI.selectedId){ PLAN_UI.selectedId = null; patchPlanSelectionDom(); }
      return;
    }
    const id = elDom.dataset.elId;
    const el = sl.elements.find(e => e.id === id);
    if(!el) return;
    if(PLAN_UI.selectedId !== id){
      PLAN_UI.selectedId = id;
      patchPlanSelectionDom();
    }
    const sx = ev.clientX, sy = ev.clientY, orig = { x: el.x, y: el.y };
    const others = sl.elements.filter(o => o.id !== id);
    let moved = false;
    const onMove = mv => {
      const sc = getScale(), dx = (mv.clientX - sx) / sc, dy = (mv.clientY - sy) / sc;
      if(!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      clearGuides();
      let nx = Math.max(0, Math.min(AnyDPlan.SLIDE_W - el.w, snap(orig.x + dx)));
      let ny = Math.max(0, Math.min(AnyDPlan.SLIDE_H - el.h, snap(orig.y + dy)));
      for(const ot of others){
        if(Math.abs(nx - ot.x) <= 5){ nx = ot.x; showGuide('y', ot.x); }
        else if(Math.abs((nx + el.w) - (ot.x + ot.w)) <= 5){ nx = ot.x + ot.w - el.w; showGuide('y', ot.x + ot.w); }
        if(Math.abs(ny - ot.y) <= 5){ ny = ot.y; showGuide('x', ot.y); }
        else if(Math.abs((ny + el.h) - (ot.y + ot.h)) <= 5){ ny = ot.y + ot.h - el.h; showGuide('x', ot.y + ot.h); }
      }
      el.x = Math.round(nx); el.y = Math.round(ny);
      elDom.style.left = el.x + 'px'; elDom.style.top = el.y + 'px';
      updatePlanCtxBar();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      clearGuides();
      if(moved){
        const cur = { x: el.x, y: el.y };
        el.x = orig.x; el.y = orig.y;
        planPushUndo('移动框体');
        el.x = cur.x; el.y = cur.y;
        if(el.type === 'arrow'){
          const ddx = cur.x - orig.x, ddy = cur.y - orig.y;
          el.data.x1 = (el.data.x1 ?? orig.x) + ddx; el.data.y1 = (el.data.y1 ?? orig.y) + ddy;
          el.data.x2 = (el.data.x2 ?? (orig.x + el.w)) + ddx; el.data.y2 = (el.data.y2 ?? (orig.y + el.h)) + ddy;
        }
        savePlanDeck();
        if(PLAN_UI.inspectorOpen) renderPlanInspectorOnly();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });
}

/* ============================== 元素渲染（全部双击原地编辑，零 prompt） ============================== */
function renderPlanElementNode(el, sl){
  const d = el.data || {};
  const isSel = PLAN_UI.selectedId === el.id;
  const wrap = h('div', {
    class: `pl-el type-${el.type}` + (isSel ? ' is-sel' : ''),
    'data-el-id': el.id,
    style: `left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px;`,
  });

  if(el.type === 'arrow'){
    const x1 = (d.x1 ?? el.x) - el.x, y1 = (d.y1 ?? el.y) - el.y;
    const x2 = (d.x2 ?? el.x + el.w) - el.x, y2 = (d.y2 ?? el.y + el.h) - el.y;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%');
    svg.setAttribute('viewBox', `0 0 ${Math.max(1, el.w)} ${Math.max(1, el.h)}`);
    svg.style.overflow = 'visible';
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(x1)); line.setAttribute('y1', String(y1));
    line.setAttribute('x2', String(x2)); line.setAttribute('y2', String(y2));
    line.setAttribute('stroke', d.color || '#C00000'); line.setAttribute('stroke-width', String(d.strokeW || 1.8));
    if(d.dash) line.setAttribute('stroke-dasharray', '6 4');
    svg.append(line); wrap.append(svg);
  }else if(el.type === 'callout_box'){
    const dashCss = d.dash === 'dashDot' ? 'dashed' : (d.dash ? 'dashed' : 'solid');
    const lblNode = h('span', null, d.label || '');
    const inner = h('div', {
      class: `pl-callout ${d.labelPos === 'top-left' ? 'pos-tl' : 'pos-center'}`,
      style: `border:${d.strokeW || 1.8}px ${dashCss} ${d.border || '#C00000'};background:${d.bg || 'transparent'};color:${d.color || '#C00000'};font-size:${d.fontSize || 12}px`,
      title: '双击直接编辑批注文字',
      ondblclick: ev => {
        ev.stopPropagation();
        startInlineEdit(lblNode, d.label || '', { multiline: false }, nv => {
          planPushUndo('编辑批注文字'); d.label = nv; savePlanDeck();
        });
      },
    }, lblNode);
    wrap.append(inner);
  }else if(el.type === 'badge'){
    const txtNode = h('div', {
      class: 'pl-badge-txt',
      style: `color:${d.textColor || '#0057A8'};font-size:${d.fontSize || 10}px`,
      title: '双击直接编辑说明',
      ondblclick: ev => {
        ev.stopPropagation();
        startInlineEdit(txtNode, d.label || '', { multiline: true }, nv => {
          planPushUndo('编辑序号说明'); d.label = nv; savePlanDeck();
        });
      },
    }, d.label || '');
    wrap.append(h('div', { class: 'pl-badge' },
      h('div', { class: 'pl-badge-dot', style: `background:${d.color || '#ED7D31'}` }, String(d.num || '1')),
      d.label != null ? txtNode : null));
  }else if(el.type === 'image'){
    wrap.append(h('div', {
      style: `width:100%;height:100%;border:1px solid ${d.border || '#cbd5e1'};background:#f8fafc;display:flex;align-items:center;justify-content:center;overflow:hidden`,
    }, d.src
      ? h('img', { src: d.src, alt: d.caption || '', style: `width:100%;height:100%;object-fit:${d.fit || 'contain'}` })
      : h('span', { style: 'font-size:10px;color:#64748b' }, d.caption || '点击「格式」上传图片或插入图表')));
  }else if(el.type === 'persona'){
    if(d.header) wrap.append(h('div', { class: 'pl-col-hd', style: `background:${d.headerColor || '#1E4E79'}` }, d.header));
    const pWrap = h('div', { class: 'pl-persona-wrap' });
    (d.blocks || []).forEach(blk => {
      const barEl = h('div', {
        class: 'pl-persona-bar', title: '双击直接编辑人群名',
        ondblclick: ev => {
          ev.stopPropagation();
          startInlineEdit(barEl, blk.title || '', { multiline: false }, nv => { planPushUndo('编辑人群名'); blk.title = nv; savePlanDeck(); });
        },
      }, blk.title || '');
      const bodyEl = h('div', {
        class: 'pl-persona-txt', title: '双击直接编辑人群特征',
        ondblclick: ev => {
          ev.stopPropagation();
          startInlineEdit(bodyEl, `${blk.sub ? blk.sub + '\n' : ''}${blk.body || ''}`, { multiline: true }, nv => {
            planPushUndo('编辑人群特征');
            const lines = nv.split('\n');
            blk.sub = lines[0] || ''; blk.body = lines.slice(1).join('\n');
            savePlanDeck(); renderPlanTab();
          });
        },
      }, blk.sub ? h('b', null, blk.sub) : null, blk.body || '');
      pWrap.append(h('div', { class: 'pl-persona-blk', style: `flex:${blk.ratio || 1}` }, barEl, bodyEl));
    });
    wrap.append(pWrap);
  }else if(el.type === 'share_table'){
    if(d.header) wrap.append(h('div', { class: 'pl-col-hd', style: `background:${d.headerColor || '#1E4E79'}` }, d.header));
    const mx = d.matrix || { groups: [], groupTotals: [], rows: [] };
    const grps = mx.groups || [];
    const editShareCell = (r, key, rawVal, ev, tdEl, fmtSuffix) => {
      ev.stopPropagation();
      startInlineEdit(tdEl, String(rawVal ?? 0), { multiline: false }, nv => {
        const num = Number(String(nv).replace(/[▲▼%pp\s]/g, ''));
        if(!Number.isFinite(num)) return;
        planPushUndo('手动微调份额');
        r[key] = Math.round(num * 10) / 10;
        mx.manualEdited = true;
        savePlanDeck(); renderPlanTab();
      });
    };
    wrap.append(h('div', { class: 'pl-el-body' },
      h('table', { class: 'pl-share-tbl' },
        h('thead', null, h('tr', null,
          h('th', { style: 'width:24%' }, '价位'),
          h('th', null, '结构'),
          ...grps.map((g, gi) => h('th', null, g, h('div', { style: 'font-weight:600;color:#475569' }, `${(mx.groupTotals && mx.groupTotals[gi] ? mx.groupTotals[gi].sharePct : 0)}%`))))),
        h('tbody', null, ...(mx.rows || []).map(r => h('tr', null,
          h('td', { class: 'band' }, r.label, h('div', { style: 'font-weight:500;color:#64748b' }, r.bandTotalText || `${r.volK}K`)),
          (() => {
            const td = h('td', { class: 'editable', title: '双击微调结构占比', ondblclick: ev => editShareCell(r, 'structPct', r.structPct, ev, td, '%') },
              `${r.structPct}%`, r.structPp ? h('span', { class: r.structPp > 0 ? 'pp-up' : 'pp-dn' }, `${r.structPp > 0 ? '▲' : '▼'}${Math.abs(r.structPp)}%`) : h('span', { class: 'pp-flat' }, '–'));
            return td;
          })(),
          ...(r.cells || []).map((c, ci) => {
            const td = h('td', { class: (ci === 0 ? 'hl ' : '') + 'editable', title: '双击手动微调份额', ondblclick: ev => editShareCell(c, 'sharePct', c.sharePct, ev, td, '%') },
              `${c.sharePct}%`,
              c.pp ? h('span', { class: c.pp > 0 ? 'pp-up' : 'pp-dn' }, `${c.pp > 0 ? '▲' : '▼'}${Math.abs(c.pp)}%`) : h('span', { class: 'pp-flat' }, '–'));
            return td;
          })))))));
    // 编辑器专属底部悬浮胶囊：量/额快捷切换 + 口径由来（导出 PPT/PNG 时自动排除）
    const curMetric = mx.metric || (PLAN.scope && PLAN.scope.shareMetric) || 'units';
    const shortP = (mx.origin && mx.origin.shortPeriod) || (mx.periodMode === 'mat' ? 'MAT' : (mx.periodMode === 'full' ? '全年' : 'YTD'));
    const isManual = !!mx.manualEdited;
    wrap.append(h('div', {
      class: 'pl-share-origin-pill',
      'data-no-export': 'true',
      onpointerdown: ev => ev.stopPropagation(),
      ondblclick: ev => ev.stopPropagation(),
    },
      h('div', { class: 'pl-metric-seg', role: 'group', 'aria-label': '份额口径切换' },
        h('button', { type: 'button', class: curMetric !== 'eur' ? 'on' : '', title: '切换为量份额（Units）', onclick: ev => { ev.stopPropagation(); planSwitchShareMetric(el, 'units'); } }, '量'),
        h('button', { type: 'button', class: curMetric === 'eur' ? 'on' : '', title: '切换为额份额（EUR）', onclick: ev => { ev.stopPropagation(); planSwitchShareMetric(el, 'eur'); } }, '额')),
      h('button', {
        type: 'button', class: 'pl-origin-btn',
        title: '点击查看份额口径由来（仅画布显示，导出 PPT / PNG 时不导出）',
        onclick: ev => { ev.stopPropagation(); openPlanShareOriginPopover(ev.currentTarget, el); },
      },
        h('i', { class: 'pl-origin-dot' + (isManual ? ' is-manual' : '') }),
        isManual ? `已手调·${shortP}` : `GfK·${shortP}`)));
  }else if(el.type === 'conclusion' && Array.isArray(d.rows) && d.rows.length){
    if(d.header) wrap.append(h('div', { class: 'pl-col-hd', style: `background:${d.headerColor || '#1E4E79'}` }, d.header));
    wrap.append(h('div', { class: 'pl-conc-sub' }, d.subHeader || '分档差距'));
    wrap.append(h('div', { class: 'pl-conc-bands' },
      ...d.rows.map(row => {
        const cell = h('div', {
          class: `pl-conc-band tone-${row.tone || 'warn'}`,
          title: `${row.bandLabel} 对标结论（双击直接编辑）`,
          ondblclick: ev => {
            ev.stopPropagation();
            startInlineEdit(cell, row.text || '', { multiline: true }, nv => {
              planPushUndo('编辑分档对标结论'); row.text = nv; d.source = 'manual'; savePlanDeck();
            });
          },
        }, row.text || '');
        return cell;
      })));
    if(d.source === 'zhixiaoneng') wrap.append(h('span', { class: 'pl-src-tag' }, '智小能'));
  }else if(el.type === 'product_lane'){
    if(d.header) wrap.append(h('div', { class: 'pl-col-hd', style: `background:${d.headerColor || '#1E4E79'}` }, d.header));
    const lanes = Array.isArray(d.lanes) ? d.lanes : [];
    const bands = Array.isArray(d.bands) ? d.bands : [{ idx: 0, label: '' }];
    wrap.append(h('div', { class: 'pl-lanes' },
      ...lanes.map(ln => h('div', { class: 'pl-lane' },
        ln.label ? h('div', { class: 'pl-lane-lbl' }, ln.label) : null,
        h('div', { class: 'pl-lane-bands' },
          ...bands.map((_, bi) => {
            if(!Array.isArray(ln.byBand[bi])) ln.byBand[bi] = [];
            const cards = ln.byBand[bi];
            return h('div', { class: 'pl-lane-band' },
              h('button', {
                type: 'button', class: 'pl-band-add', title: '向此价位段添加型号卡片',
                onclick: ev => {
                  ev.stopPropagation();
                  const nc = { id: AnyDPlan.puid('card'), model: '新型号', brand: ln.group || '', group: ln.group || '', eec: 'A', vol: 400, asp: 999, unitsText: '', bandIdx: bi, image: '' };
                  cards.push(nc);
                  openPlanCardPopover(ev.currentTarget, { el, mode: 'product', card: nc, listRef: cards, index: cards.length - 1 });
                },
              }, '+'),
              ...cards.map((c, ci) => h('div', {
                class: 'pl-pcard', title: '点击编辑 / 从 GfK 替换型号',
                onclick: ev => {
                  ev.stopPropagation();
                  openPlanCardPopover(ev.currentTarget, { el, mode: 'product', card: c, listRef: cards, index: ci });
                },
              },
                h('div', { class: 'pl-pcard-img', 'data-plan-model': c.model || '' }, c.image ? h('img', { src: c.image, alt: c.model }) : null),
                h('div', { class: 'pl-pcard-info' },
                  h('div', { class: 'm' }, c.model || ''),
                  (c.eec || c.vol) ? h('div', { class: 'sp' }, `${c.eec ? c.eec + '/' : ''}${c.vol ? c.vol + 'L' : ''}`) : null,
                  c.asp ? h('div', { class: 'pr' }, `ASP:${c.asp}€`) : null,
                  c.unitsText ? h('div', { class: 'un' }, `Units:${c.unitsText}`) : null))));
          }))))));
  }else if(el.type === 'future_lane'){
    if(d.header) wrap.append(h('div', { class: 'pl-col-hd', style: `background:${d.headerColor || '#1E4E79'}` }, d.header));
    if(Array.isArray(d.byBand) && d.byBand.length){
      wrap.append(h('div', { class: 'pl-fut-sub' }, d.subHeader || '分档规划'));
      wrap.append(h('div', { class: 'pl-future-bands' },
        ...d.byBand.map((bandCards, bi) => {
          if(!Array.isArray(bandCards)) bandCards = d.byBand[bi] = [];
          return h('div', { class: 'pl-future-band' },
            h('button', {
              type: 'button', class: 'pl-band-add', title: '向此价位段添加 27 年规划新品',
              onclick: ev => {
                ev.stopPropagation();
                const nc = { id: AnyDPlan.puid('fc'), model: '新规划型号', price: '1199€', specs: '500L+ · NEL: A', hrDate: '27.Q2', bandIdx: bi, image: '' };
                bandCards.push(nc);
                openPlanCardPopover(ev.currentTarget, { el, mode: 'future', card: nc, listRef: bandCards, index: bandCards.length - 1 });
              },
            }, '+'),
            ...bandCards.map((c, ci) => h('div', {
              class: 'pl-fcard', title: '点击编辑 / 从新品库替换型号',
              onclick: ev => {
                ev.stopPropagation();
                openPlanCardPopover(ev.currentTarget, { el, mode: 'future', card: c, listRef: bandCards, index: ci });
              },
            },
              h('div', { class: 'pl-fcard-img', 'data-plan-model': c.model || '' }, c.image ? h('img', { src: c.image, alt: c.model }) : 'NEW'),
              h('div', { class: 'pl-fcard-info' },
                h('div', { class: 'm' }, `${c.model || ''} ${c.price || ''}`.trim()),
                h('div', { style: 'white-space:pre-line' }, c.specs || ''),
                c.hrDate ? h('div', { class: 'hr' }, `HR：${c.hrDate}`) : null))));
        })));
      if(d.source === 'zhixiaoneng') wrap.append(h('span', { class: 'pl-src-tag' }, '智小能'));
    }else{
      if(!Array.isArray(d.cards)) d.cards = [];
      wrap.append(h('div', { class: 'pl-future-wrap' },
        ...d.cards.map((c, ci) => h('div', {
          class: 'pl-fcard', title: '点击编辑 / 从新品库替换型号',
          onclick: ev => {
            ev.stopPropagation();
            openPlanCardPopover(ev.currentTarget, { el, mode: 'future', card: c, listRef: d.cards, index: ci });
          },
        },
          h('div', { class: 'pl-fcard-img', 'data-plan-model': c.model || '' }, c.image ? h('img', { src: c.image, alt: c.model }) : 'NEW'),
          h('div', { class: 'pl-fcard-info' },
            h('div', { class: 'm' }, `${c.model || ''} ${c.price || ''}`.trim()),
            h('div', { style: 'white-space:pre-line' }, c.specs || ''),
            c.hrDate ? h('div', { class: 'hr' }, `HR：${c.hrDate}`) : null)))));
    }
  }else if(el.type === 'profit_table'){
    const cols = AnyDPlan.PROFIT_COLS, totalW = cols.reduce((s, c) => s + c.w, 0);
    const rows = Array.isArray(d.rows) ? d.rows : [];
    let prevPlat = '';
    const tbody = h('tbody', null, ...rows.map(r => {
      const showPlat = r.platform && r.platform !== prevPlat;
      if(r.platform) prevPlat = r.platform;
      return h('tr', null, ...cols.map(c => {
        const raw = c.key === 'platform' ? (showPlat ? r.platform : '') : r[c.key];
        const fmtVal = raw == null ? '' : (/pct/.test(c.kind) ? `${raw}%` : String(raw));
        const cls = [c.peach ? 'peach' : '', c.calc ? 'calc' : '', c.key === 'platform' ? 'plat' : '', c.key === 'fullProfitPct' ? (Number(raw) < 0 ? 'neg' : (Number(raw) > 0 ? 'pos' : '')) : '', c.editable ? 'editable' : ''].filter(Boolean).join(' ');
        const td = h('td', {
          class: cls, style: `text-align:${c.align === 'c' ? 'center' : (c.align === 'r' ? 'right' : 'left')}`,
          title: c.editable ? '双击编辑，回车重算公式' : '公式自动计算列',
          ondblclick: c.editable ? ev => {
            ev.stopPropagation();
            const inp = h('input', { type: 'text', class: 'pl-inline-inp', value: String(r[c.key] ?? '') });
            const commit = () => {
              const nv = inp.value.trim();
              if(String(r[c.key] ?? '') === nv){ renderPlanTab(); return; }
              planPushUndo(`编辑 ${c.label}`);
              r[c.key] = (c.kind === 'text') ? nv : (Number(nv.replace(/[%€,]/g, '')) || 0);
              r._editedKey = c.key;
              const rc = AnyDPlan.recalcProfitTable(d.rows);
              d.rows = rc.rows; d.summaryText = rc.summaryText;
              if(sl && sl.template === 'profit') sl.targetBar = rc.summaryText;
              savePlanDeck(); renderPlanTab();
            };
            inp.onblur = commit;
            inp.onkeydown = ke => { if(ke.key === 'Enter'){ ke.preventDefault(); inp.blur(); } else if(ke.key === 'Escape') renderPlanTab(); };
            td.innerHTML = ''; td.append(inp); inp.focus(); inp.select();
          } : null,
        }, fmtVal);
        return td;
      }));
    }));
    wrap.append(h('div', { class: 'pl-profit-wrap' },
      h('table', { class: 'pl-profit-tbl' },
        h('colgroup', null, ...cols.map(c => h('col', { style: `width:${(c.w / totalW * 100).toFixed(2)}%` }))),
        h('thead', null, h('tr', null, ...cols.map(c => h('th', null, c.label)))),
        tbody)));
  }else{
    if(d.header) wrap.append(h('div', { class: 'pl-col-hd', style: `background:${d.headerColor || '#1E4E79'}` }, d.header));
    const bodyBox = h('div', {
      class: 'pl-el-body',
      style: `background:${d.bg || '#FFFFFF'};border:1px solid ${d.border || '#cbd5e1'};border-top:${d.header ? '0' : '1px solid ' + (d.border || '#cbd5e1')}`,
    });
    if(el.type === 'issue_box' && d.jumpLabel){
      bodyBox.append(h('button', {
        type: 'button', class: 'pl-jump-chip', title: '跳转到盈利能力分析页',
        onclick: ev => {
          ev.stopPropagation();
          const target = (d.jumpSlideId && PLAN.slides.find(s => s.id === d.jumpSlideId)) || PLAN.slides.find(s => s.template === 'profit');
          if(target){ PLAN.activeSlideId = target.id; PLAN_UI.selectedId = null; renderPlanTab(); }
        },
      }, '↗ ', d.jumpLabel));
    }
    const textNode = h('div', {
      class: 'pl-text-body',
      style: `color:${d.color || '#0f172a'};font-size:${d.fontSize || 10}px;font-weight:${d.bold ? 700 : 400};text-align:${d.align === 'c' ? 'center' : (d.align === 'r' ? 'right' : 'left')}`,
      title: '双击原地编辑文字（⌘/Ctrl+Enter 保存）',
      ondblclick: ev => {
        ev.stopPropagation();
        startInlineEdit(textNode, d.text || '', { multiline: true }, nv => {
          planPushUndo('编辑文字'); d.text = nv; savePlanDeck();
        });
      },
    }, d.text || '');
    bodyBox.append(textNode);
    wrap.append(bodyBox);
  }

  if(isSel){
    ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(hd => wrap.append(h('i', { class: 'pl-handle', 'data-h': hd })));
  }
  return wrap;
}

/* ============================== 按需滑出的右侧「格式」检查器（已修复 textarea 回填） ============================== */
function renderPlanInspectorOnly(){
  const host = $('#plInsp');
  if(!host) return;
  host.hidden = !PLAN_UI.inspectorOpen;
  if(!PLAN_UI.inspectorOpen) return;
  host.innerHTML = '';
  const sl = planActiveSlide();
  const el = planSelectedEl();
  if(!sl) return;

  host.append(h('div', { class: 'pl-insp-hd' },
    h('b', null, el ? '格式 · 选中对象' : '格式 · 当前页面'),
    h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { PLAN_UI.inspectorOpen = false; renderPlanTab(); } }, '×')));

  if(!el){
    const logoInp = h('input', {
      type: 'file', accept: 'image/png,image/jpeg,image/svg+xml,image/webp', hidden: true,
      onchange: () => {
        const f = logoInp.files && logoInp.files[0]; if(!f) return;
        const fr = new FileReader();
        fr.onload = () => { planPushUndo('上传自定义 Logo'); PLAN.brandLogo = String(fr.result || ''); savePlanDeck(); renderPlanTab(); };
        fr.readAsDataURL(f);
      },
    });
    host.append(
      h('section', { class: 'pl-insp-sec' },
        h('h3', null, '页面母版'),
        h('label', { class: 'pl-fld' }, '缩略图名称', h('input', { value: sl.name || '', onchange: e => { planPushUndo('改页名'); sl.name = e.target.value; savePlanDeck(); renderPlanTab(); } })),
        h('label', { class: 'pl-fld' }, '蓝条主标题', h('input', { value: sl.title || '', onchange: e => { planPushUndo('改主标题'); sl.title = e.target.value; savePlanDeck(); renderPlanTab(); } })),
        h('label', { class: 'pl-fld' }, '目标横条文案', h('textarea', { onchange: e => { planPushUndo('改目标横条'); sl.targetBar = e.target.value; savePlanDeck(); renderPlanTab(); } }, sl.targetBar || '')),
        h('label', { style: 'display:flex;align-items:center;gap:6px;font-size:12px' },
          h('input', { type: 'checkbox', checked: sl.showChrome !== false, onchange: e => { planPushUndo('切换顶栏'); sl.showChrome = e.target.checked; savePlanDeck(); renderPlanTab(); } }),
          '显示斜切顶栏与目标横条')),
      h('section', { class: 'pl-insp-sec' },
        h('h3', null, '全局品牌角标'),
        h('div', { class: 'pl-grid2' },
          h('label', { class: 'pl-fld' }, '品牌文字', h('input', { value: PLAN.brandText || 'Haier', onchange: e => { planPushUndo('改品牌文字'); PLAN.brandText = e.target.value; savePlanDeck(); renderPlanTab(); } })),
          h('label', { class: 'pl-fld' }, '主题色', h('input', { type: 'color', value: PLAN.brandColor || '#0057A8', onchange: e => { planPushUndo('改品牌色'); PLAN.brandColor = e.target.value; savePlanDeck(); renderPlanTab(); } }))),
        h('div', { class: 'pl-acts-row' },
          logoInp,
          h('button', { type: 'button', class: 'btn sm', onclick: () => logoInp.click() }, '上传 Logo'),
          PLAN.brandLogo ? h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { planPushUndo('恢复文字'); PLAN.brandLogo = ''; savePlanDeck(); renderPlanTab(); } }, '恢复文字') : null)));
    return;
  }

  const d = el.data || (el.data = {});
  const updatePos = (k, val) => { planPushUndo('调整坐标'); el[k] = Math.max(k === 'w' || k === 'h' ? 16 : 0, Math.round(Number(val) || 0)); savePlanDeck(); renderPlanTab(); };
  host.append(
    h('section', { class: 'pl-insp-sec' },
      h('h3', null, '位置与尺寸', h('span', { class: 'note' }, el.type)),
      h('div', { class: 'pl-grid4' },
        h('label', { class: 'pl-fld' }, 'X', h('input', { type: 'number', value: el.x, onchange: e => updatePos('x', e.target.value) })),
        h('label', { class: 'pl-fld' }, 'Y', h('input', { type: 'number', value: el.y, onchange: e => updatePos('y', e.target.value) })),
        h('label', { class: 'pl-fld' }, 'W', h('input', { type: 'number', value: el.w, onchange: e => updatePos('w', e.target.value) })),
        h('label', { class: 'pl-fld' }, 'H', h('input', { type: 'number', value: el.h, onchange: e => updatePos('h', e.target.value) }))),
      h('div', { class: 'pl-acts-row' },
        h('button', { type: 'button', class: 'btn sm', onclick: () => { const i = sl.elements.indexOf(el); if(i < sl.elements.length - 1){ planPushUndo('置顶'); sl.elements.splice(i, 1); sl.elements.push(el); savePlanDeck(); renderPlanTab(); } } }, '置顶'),
        h('button', { type: 'button', class: 'btn sm', onclick: () => { const i = sl.elements.indexOf(el); if(i > 0){ planPushUndo('置底'); sl.elements.splice(i, 1); sl.elements.unshift(el); savePlanDeck(); renderPlanTab(); } } }, '置底'),
        h('button', { type: 'button', class: 'btn sm', onclick: planDuplicateSelectedEl }, '复制'),
        h('button', { type: 'button', class: 'btn sm danger-ghost', onclick: () => { planPushUndo('删除'); sl.elements = sl.elements.filter(x => x.id !== el.id); PLAN_UI.selectedId = null; savePlanDeck(); renderPlanTab(); } }, '删除'))));

  const sec = h('section', { class: 'pl-insp-sec' }, h('h3', null, '样式与数据'));
  if(['text_box', 'conclusion', 'issue_box', 'persona', 'share_table', 'product_lane', 'future_lane'].includes(el.type)){
    sec.append(h('label', { class: 'pl-fld' }, '列头标题', h('input', { value: d.header || '', onchange: e => { planPushUndo('改列头'); d.header = e.target.value; savePlanDeck(); renderPlanTab(); } })));
  }
  if(['text_box', 'conclusion', 'issue_box'].includes(el.type)){
    sec.append(
      h('label', { class: 'pl-fld' }, '正文', h('textarea', { onchange: e => { planPushUndo('改文字'); d.text = e.target.value; savePlanDeck(); renderPlanTab(); } }, d.text || '')),
      h('div', { class: 'pl-grid2' },
        h('label', { class: 'pl-fld' }, '字号', h('input', { type: 'number', min: 7, max: 36, value: d.fontSize || 10, onchange: e => { planPushUndo('改字号'); d.fontSize = Number(e.target.value) || 10; savePlanDeck(); renderPlanTab(); } })),
        h('label', { class: 'pl-fld' }, '文字色', h('input', { type: 'color', value: d.color || '#0f172a', onchange: e => { planPushUndo('改文字色'); d.color = e.target.value; savePlanDeck(); renderPlanTab(); } }))),
      h('div', { class: 'pl-grid2' },
        h('label', { class: 'pl-fld' }, '底色', h('input', { type: 'color', value: (d.bg && d.bg !== 'transparent') ? d.bg : '#ffffff', onchange: e => { planPushUndo('改底色'); d.bg = e.target.value; savePlanDeck(); renderPlanTab(); } })),
        h('label', { class: 'pl-fld' }, '边框色', h('input', { type: 'color', value: (d.border && d.border !== 'transparent') ? d.border : '#cbd5e1', onchange: e => { planPushUndo('改边框色'); d.border = e.target.value; savePlanDeck(); renderPlanTab(); } }))));
  }else if(el.type === 'callout_box'){
    sec.append(
      h('label', { class: 'pl-fld' }, '批注文字', h('input', { value: d.label || '', onchange: e => { planPushUndo('改批注'); d.label = e.target.value; savePlanDeck(); renderPlanTab(); } })),
      h('div', { class: 'pl-grid2' },
        h('label', { class: 'pl-fld' }, '位置', h('select', { onchange: e => { planPushUndo('改位置'); d.labelPos = e.target.value; savePlanDeck(); renderPlanTab(); } },
          h('option', { value: 'center', selected: d.labelPos !== 'top-left' }, '居中'),
          h('option', { value: 'top-left', selected: d.labelPos === 'top-left' }, '左上'))),
        h('label', { class: 'pl-fld' }, '框线色', h('input', { type: 'color', value: d.border || '#C00000', onchange: e => { planPushUndo('改框色'); d.border = e.target.value; d.color = e.target.value; savePlanDeck(); renderPlanTab(); } }))));
  }else if(el.type === 'badge'){
    sec.append(
      h('div', { class: 'pl-grid2' },
        h('label', { class: 'pl-fld' }, '序号', h('input', { value: d.num || '1', onchange: e => { planPushUndo('改序号'); d.num = e.target.value; savePlanDeck(); renderPlanTab(); } })),
        h('label', { class: 'pl-fld' }, '圆球色', h('input', { type: 'color', value: d.color || '#ED7D31', onchange: e => { planPushUndo('改圆球色'); d.color = e.target.value; savePlanDeck(); renderPlanTab(); } }))),
      h('label', { class: 'pl-fld' }, '说明文字', h('textarea', { onchange: e => { planPushUndo('改说明'); d.label = e.target.value; savePlanDeck(); renderPlanTab(); } }, d.label || '')));
  }else if(el.type === 'profit_table'){
    const fileInp = h('input', {
      type: 'file', accept: '.csv,.txt,.xlsx,.xls', hidden: true,
      onchange: async () => {
        const f = fileInp.files && fileInp.files[0]; if(!f) return;
        try{
          let text = '';
          if(/\.xlsx?$/i.test(f.name) && typeof ensureXLSX === 'function'){
            await ensureXLSX();
            const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
            text = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]);
          }else text = await f.text();
          const parsed = AnyDPlan.parsePastedProfitTsv(text);
          if(!parsed.rows.length){ toast('未识别到有效行'); return; }
          planPushUndo('导入盈利能力表'); d.rows = parsed.rows; d.summaryText = parsed.summaryText; sl.targetBar = parsed.summaryText;
          savePlanDeck(); renderPlanTab(); toast(`已导入 ${parsed.rows.length} 行`);
        }catch(err){ toast('导入失败：' + err.message); }
      },
    });
    sec.append(
      fileInp,
      h('button', { type: 'button', class: 'btn sm primary', onclick: () => openProfitPasteModal(el) }, '从 Excel 粘贴整表'),
      h('button', { type: 'button', class: 'btn sm', onclick: () => {
        planPushUndo('从 GfK 带出骨架'); const p = AnyDPlan.extractProfitRowsFromGfk(DS, RULESET, PLAN.scope);
        d.rows = p.rows; d.summaryText = p.summaryText; sl.targetBar = p.summaryText; savePlanDeck(); renderPlanTab();
      } }, '从 GfK 带出在售机型骨架'),
      h('button', { type: 'button', class: 'btn sm', onclick: () => fileInp.click() }, '导入 CSV / XLSX'),
      h('div', { class: 'pl-acts-row' },
        h('button', { type: 'button', class: 'btn sm', onclick: () => { planPushUndo('新增行'); d.rows = d.rows || []; d.rows.push(AnyDPlan.recalcProfitRow({ platform: '新平台', model: 'NEW-MODEL', origin: '合肥', units: 1000, retailPrice: 999 })); savePlanDeck(); renderPlanTab(); } }, '＋ 新增行'),
        h('button', { type: 'button', class: 'btn sm danger-ghost', onclick: () => { if(!d.rows || !d.rows.length) return; planPushUndo('删末行'); d.rows.pop(); const rc = AnyDPlan.recalcProfitTable(d.rows); d.rows = rc.rows; d.summaryText = rc.summaryText; sl.targetBar = rc.summaryText; savePlanDeck(); renderPlanTab(); } }, '删末行')));
  }else if(el.type === 'image'){
    const imgInp = h('input', {
      type: 'file', accept: 'image/*', hidden: true,
      onchange: () => {
        const f = imgInp.files && imgInp.files[0]; if(!f) return;
        const fr = new FileReader();
        fr.onload = () => { planPushUndo('上传图片'); d.src = String(fr.result || ''); savePlanDeck(); renderPlanTab(); };
        fr.readAsDataURL(f);
      },
    });
    sec.append(
      imgInp,
      h('button', { type: 'button', class: 'btn sm primary', onclick: () => imgInp.click() }, '上传本地图片'),
      h('button', { type: 'button', class: 'btn sm', onclick: () => {
        if(typeof chart !== 'undefined' && chart && chart.getDataURL){
          planPushUndo('插入分析页图表'); d.src = chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#fff' });
          savePlanDeck(); renderPlanTab(); toast('已插入当前分析页图表');
        }else toast('请先在「分析」页生成图表');
      } }, '插入分析页当前图表'));
  }else if(el.type === 'share_table'){
    const curM = (d.matrix && d.matrix.metric) || (PLAN.scope && PLAN.scope.shareMetric) || 'units';
    sec.append(
      h('div', { class: 'pl-acts-row' },
        h('button', { type: 'button', class: 'btn sm' + (curM !== 'eur' ? ' primary' : ''), style: 'flex:1', onclick: () => planSwitchShareMetric(el, 'units') }, '量份额 (Units)'),
        h('button', { type: 'button', class: 'btn sm' + (curM === 'eur' ? ' primary' : ''), style: 'flex:1', onclick: () => planSwitchShareMetric(el, 'eur') }, '额份额 (EUR)')),
      h('button', { type: 'button', class: 'btn sm', onclick: () => { planPushUndo('重算份额'); d.matrix = AnyDPlan.computeShareMatrix(DS, RULESET, PLAN.scope); d.header = d.matrix.periodLabel; savePlanDeck(); renderPlanTab(); } }, '↻ 从 GfK 重算份额同比'));
  }else if(el.type === 'product_lane'){
    sec.append(h('button', { type: 'button', class: 'btn sm primary', onclick: () => {
      planPushUndo('刷新泳道'); const lu = AnyDPlan.extractLineupCardsForPlan(DS, RULESET, PLAN.scope);
      d.lanes = d.role === 'our' ? [{ group: PLAN.scope.ourGroup || 'Haier', label: '', byBand: lu.ourByBand }] : lu.rivalLanes;
      d.bands = lu.bands; savePlanDeck(); renderPlanTab();
    } }, '↻ 从 GfK 刷新泳道'));
  }else if(el.type === 'future_lane'){
    sec.append(h('button', { type: 'button', class: 'btn sm primary', onclick: () => {
      planPushUndo('同步新品库'); d.cards = AnyDPlan.extractNpdFutureCards(typeof NPD !== 'undefined' ? NPD : null, PLAN.scope); savePlanDeck(); renderPlanTab();
    } }, '↻ 从新品布局同步草案'));
  }
  host.append(sec);
}

function syncPlanViewportLock(){
  const pv = $('#planView');
  const lock = !!(typeof curActiveTab === 'function' && curActiveTab() === 'plan' && pv && !pv.hidden);
  document.documentElement?.classList?.toggle('pl-fit-lock', lock);
  document.body?.classList?.toggle('pl-fit-lock', lock);
}

/* ============================== 主入口：renderPlanTab() ============================== */
function renderPlanTab(){
  closePlanPop();
  const host = $('#planView');
  if(!host || typeof AnyDPlan === 'undefined') return;
  ensurePlanLoaded();
  const sl = planActiveSlide();
  const slIdx = Math.max(0, PLAN.slides.findIndex(s => s.id === (sl && sl.id)));
  const sc = PLAN.scope || (PLAN.scope = AnyDPlan.pickScopeDefaults(typeof DS !== 'undefined' ? DS : null));
  host.innerHTML = '';

  const armTool = t => { closePlanPop(); PLAN_UI.tool = (PLAN_UI.tool === t && t !== 'select') ? 'select' : t; renderPlanTab(); };
  const scopeLabel = `${sc.market && sc.market !== 'ALL' ? sc.market : '全部市场'} · ${sc.seg && sc.seg !== 'ALL' ? sc.seg : '全品类'} · ${sc.year || ''}年`;

  // 单行 44px Apple 毛玻璃顶栏
  const scopeBtn = h('button', {
    type: 'button', class: 'pl-scope-pill', title: '调整市场、品类、周期、价位段与对手品牌（全栏联动对齐）',
    onclick: ev => openPlanScopeSharePopover(ev.currentTarget),
  }, h('span', null, scopeLabel), h('i', { class: 'pl-chev' }, '▾'));

  const aiConnected = !!(typeof WEB !== 'undefined' && WEB);
  const aiBtn = h('button', {
    type: 'button', class: 'pl-ai-btn', title: '智小能全链路规划（用户 → 对标 → 27目标 → 27阵容 → 问题需求）',
    onclick: ev => openPlanZhixiaonengPopover(ev.currentTarget),
  }, h('span', { class: 'pl-ai-dot' + (aiConnected ? ' on' : '') }), '✦ 智小能');

  const annotBtn = h('button', {
    type: 'button', class: 'pl-tool-btn' + (['callout_box', 'badge', 'arrow'].includes(PLAN_UI.tool) ? ' armed' : ''),
    onclick: ev => openPlanPop(ev.currentTarget, [
      h('button', { type: 'button', class: 'pl-pop-item', onclick: () => armTool('callout_box') }, '红虚线批注框', h('small', null, '无产品 / 外采')),
      h('button', { type: 'button', class: 'pl-pop-item', onclick: () => armTool('badge') }, '橙色序号标', h('small', null, '①②③')),
      h('button', { type: 'button', class: 'pl-pop-item', onclick: () => armTool('arrow') }, '指示线 / 箭头', h('small', null, '斜线连线')),
    ]),
  }, plSvg('annot'), '标注', h('i', { class: 'pl-chev' }, '▾'));

  const dataBtn = h('button', {
    type: 'button', class: 'pl-tool-btn' + (['share_table', 'product_lane', 'profit_table'].includes(PLAN_UI.tool) ? ' armed' : ''),
    onclick: ev => openPlanPop(ev.currentTarget, [
      h('button', { type: 'button', class: 'pl-pop-item', onclick: () => armTool('share_table') }, '份额同比矩阵', h('small', null, 'GfK 实时')),
      h('button', { type: 'button', class: 'pl-pop-item', onclick: () => armTool('product_lane') }, '产品对阵泳道', h('small', null, '含实拍图')),
      h('button', { type: 'button', class: 'pl-pop-item', onclick: () => armTool('profit_table') }, '盈利能力分析表', h('small', null, '18 列公式')),
    ]),
  }, plSvg('data'), '数据', h('i', { class: 'pl-chev' }, '▾'));

  const mediaBtn = h('button', {
    type: 'button', class: 'pl-tool-btn' + (PLAN_UI.tool === 'image' ? ' armed' : ''),
    onclick: ev => openPlanPop(ev.currentTarget, [
      h('button', { type: 'button', class: 'pl-pop-item', onclick: () => armTool('image') }, '图片占位框', h('small', null, '可传本地图')),
      h('button', { type: 'button', class: 'pl-pop-item', onclick: () => {
        closePlanPop();
        if(typeof chart !== 'undefined' && chart && chart.getDataURL){
          planPushUndo('插入分析页图表');
          const el = AnyDPlan.createElement('image', { x: 420, y: 180, w: 440, h: 280 }, { src: chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#fff' }), caption: '分析图表' });
          sl.elements.push(el); PLAN_UI.selectedId = el.id; savePlanDeck(); renderPlanTab(); toast('已插入当前分析页图表');
        }else toast('请先在「分析」页生成图表');
      } }, '插入分析页当前图表', h('small', null, '2× 快照')),
    ]),
  }, plSvg('media'), '媒体', h('i', { class: 'pl-chev' }, '▾'));

  const topbar = h('header', { class: 'pl-topbar' },
    h('div', { class: 'pl-tb-l' },
      h('button', { type: 'button', class: 'pl-icon-btn' + (PLAN_UI.slidesOpen ? ' on' : ''), title: '显示/隐藏缩略图栏', onclick: () => { PLAN_UI.slidesOpen = !PLAN_UI.slidesOpen; renderPlanTab(); } }, plSvg('rail', 15)),
      scopeBtn),
    h('div', { class: 'pl-tb-c' },
      h('button', { type: 'button', class: 'pl-tool-btn' + (PLAN_UI.tool === 'select' ? ' on' : ''), title: '选择与移动 (Esc)', onclick: () => armTool('select') }, plSvg('cursor'), '选择'),
      h('button', { type: 'button', class: 'pl-tool-btn' + (PLAN_UI.tool === 'text_box' ? ' armed' : ''), title: '拖拉绘制文本框', onclick: () => armTool('text_box') }, plSvg('text'), '文本'),
      annotBtn, dataBtn, mediaBtn),
    h('div', { class: 'pl-tb-r' },
      aiBtn,
      h('button', { type: 'button', class: 'pl-icon-btn' + (PLAN_UI.inspectorOpen ? ' on' : ''), title: '展开/收起格式检查器', style: 'width:auto;padding:0 10px;gap:5px;font-size:12px', onclick: () => { PLAN_UI.inspectorOpen = !PLAN_UI.inspectorOpen; renderPlanTab(); } }, plSvg('format', 14), '格式'),
      h('div', { class: 'pl-exp-grp' },
        h('button', { type: 'button', class: 'pl-exp-btn', title: '导出全部页面为原生可编辑 16:9 .pptx', onclick: exportPlanPptx }, '导出 PPT'),
        h('button', {
          type: 'button', class: 'pl-exp-btn caret', 'aria-label': '更多导出格式',
          onclick: ev => openPlanPop(ev.currentTarget, [
            h('button', { type: 'button', class: 'pl-pop-item', onclick: () => { closePlanPop(); exportPlanPptx(); } }, '导出原生可编辑 .pptx', h('small', null, `${PLAN.slides.length} 页`)),
            h('button', { type: 'button', class: 'pl-pop-item', onclick: () => { closePlanPop(); exportPlanSlidePng(); } }, '导出当前页高清 PNG', h('small', null, '2×')),
          ]),
        }, '▾'))));

  // 左侧精简缩略图栏
  const leftRail = h('aside', { class: 'pl-slides', hidden: !PLAN_UI.slidesOpen },
    h('div', { class: 'pl-slides-list' },
      ...PLAN.slides.map((s, idx) => h('div', {
        class: 'pl-thumb' + (sl && s.id === sl.id ? ' on' : ''),
        onclick: () => { PLAN.activeSlideId = s.id; PLAN_UI.selectedId = null; renderPlanTab(); },
      },
        h('div', { class: 'pl-thumb-row' },
          h('span', { class: 'pl-thumb-num' }, String(idx + 1)),
          h('div', { class: 'pl-thumb-shot' },
            s.showChrome !== false ? h('div', { class: 'pl-thumb-bar', style: `background:${PLAN.brandColor || '#0057A8'}` }, s.title || '') : null,
            s.showChrome !== false ? h('div', { class: 'pl-thumb-target' }) : null,
            h('div', { class: `pl-thumb-body ${s.template || 'blank'}` }, s.template === 'roadmap' ? Array.from({ length: 8 }, () => h('i')) : null))),
        h('div', { class: 'pl-thumb-name' }, s.name || `页面 ${idx + 1}`),
        h('div', { class: 'pl-thumb-acts', onclick: ev => ev.stopPropagation() },
          h('button', { type: 'button', title: '上移', disabled: idx === 0, onclick: () => planMoveSlide(s.id, -1) }, '↑'),
          h('button', { type: 'button', title: '下移', disabled: idx === PLAN.slides.length - 1, onclick: () => planMoveSlide(s.id, 1) }, '↓'),
          h('button', { type: 'button', title: '复制', onclick: () => planDuplicateSlide(s.id) }, '⧉'),
          h('button', { type: 'button', class: 'del', title: '删除', onclick: () => planDeleteSlide(s.id) }, '×'))))),
    h('div', { class: 'pl-slides-ft' },
      h('button', {
        type: 'button', class: 'pl-add-slide-btn',
        onclick: ev => openPlanPop(ev.currentTarget, [
          h('button', { type: 'button', class: 'pl-pop-item', onclick: () => planAddSlide('roadmap') }, '目标与规划页', h('small', null, '8 栏母版')),
          h('button', { type: 'button', class: 'pl-pop-item', onclick: () => planAddSlide('profit') }, '盈利能力分析页', h('small', null, '18 列 P&L')),
          h('button', { type: 'button', class: 'pl-pop-item', onclick: () => planAddSlide('blank') }, '空白 16:9 画布', h('small', null, '自由拉框')),
        ]),
      }, '＋ 添加页面')));

  // 中央 16:9 画布（双击顶栏标题与目标横条同样原地直编）
  const canvasEl = h('div', { id: 'plCanvas', class: 'pl-canvas' + (PLAN_UI.tool !== 'select' ? ' is-drawing' : '') });
  if(sl){
    if(sl.showChrome !== false){
      const titleEl = h('div', {
        class: 'pl-banner-title', title: '双击直接编辑主标题',
        ondblclick: ev => {
          ev.stopPropagation();
          startInlineEdit(titleEl, sl.title || '', { multiline: false }, nv => {
            planPushUndo('修改主标题'); sl.title = nv; savePlanDeck();
          });
        },
      }, sl.title || '');
      const targetTxtEl = h('div', {
        class: 'pl-target-txt', title: '双击直接编辑目标横条',
        ondblclick: ev => {
          ev.stopPropagation();
          startInlineEdit(targetTxtEl, sl.targetBar || '', { multiline: false }, nv => {
            planPushUndo('修改目标横条'); sl.targetBar = nv; savePlanDeck();
          });
        },
      }, sl.targetBar || '');
      canvasEl.append(
        h('div', { class: 'pl-banner', style: `background:${PLAN.brandColor || '#0057A8'}` }, titleEl),
        h('div', { class: 'pl-brand-mark' },
          PLAN.brandLogo ? h('img', { src: PLAN.brandLogo, alt: PLAN.brandText || 'Brand' }) : h('b', { style: `color:${PLAN.brandColor || '#0057A8'}` }, PLAN.brandText || 'Haier')),
        h('div', { class: 'pl-target-bar' }, targetTxtEl));
    }
    (sl.elements || []).forEach(el => canvasEl.append(renderPlanElementNode(el, sl)));
  }

  const canvasWrap = h('div', { id: 'plCanvasWrap', class: 'pl-canvas-wrap' }, canvasEl);
  const drawHud = PLAN_UI.tool !== 'select' ? h('div', { class: 'pl-draw-hud' },
    `在画布上拖拉绘制「${PLAN_TOOL_LABELS[PLAN_UI.tool] || PLAN_UI.tool}」，或单击直接放置`,
    h('button', { type: 'button', onclick: () => armTool('select') }, 'Esc 退出')) : null;

  const zoomLbl = h('span', { class: 'pl-zoom-lbl' }, '80%');
  const stage = h('div', { class: 'pl-stage' }, drawHud, canvasWrap);

  const applyScale = () => {
    const s = planComputeCanvasScale(stage);
    PLAN_UI.appliedScale = s;
    canvasEl.style.transform = `scale(${s})`;
    canvasWrap.style.width = `${Math.round(AnyDPlan.SLIDE_W * s)}px`;
    canvasWrap.style.height = `${Math.round(AnyDPlan.SLIDE_H * s)}px`;
    zoomLbl.textContent = `${Math.round(s * 100)}%`;
  };

  const zoomDock = h('div', { class: 'pl-zoom-dock', role: 'toolbar', 'aria-label': '画布缩放与翻页' },
    h('button', { type: 'button', title: '缩小', onclick: () => { PLAN_UI.zoom = Math.max(0.4, Math.round(((PLAN_UI.appliedScale || 0.78) - 0.1) * 100) / 100); applyScale(); updatePlanCtxBar(); } }, '−'),
    zoomLbl,
    h('button', { type: 'button', title: '放大', onclick: () => { PLAN_UI.zoom = Math.min(1.5, Math.round(((PLAN_UI.appliedScale || 0.78) + 0.1) * 100) / 100); applyScale(); updatePlanCtxBar(); } }, '＋'),
    h('button', { type: 'button', title: '适应窗口', onclick: () => { PLAN_UI.zoom = 'fit'; applyScale(); updatePlanCtxBar(); } }, '适应'),
    h('span', { class: 'pl-dock-sep' }),
    h('button', { type: 'button', title: '上一页', disabled: slIdx <= 0, onclick: () => { PLAN.activeSlideId = PLAN.slides[slIdx - 1].id; PLAN_UI.selectedId = null; renderPlanTab(); } }, '‹'),
    h('span', { class: 'pl-page-lbl' }, `${slIdx + 1} / ${PLAN.slides.length}`),
    h('button', { type: 'button', title: '下一页', disabled: slIdx >= PLAN.slides.length - 1, onclick: () => { PLAN.activeSlideId = PLAN.slides[slIdx + 1].id; PLAN_UI.selectedId = null; renderPlanTab(); } }, '›'));

  const insp = h('aside', { id: 'plInsp', class: 'pl-insp', hidden: !PLAN_UI.inspectorOpen });
  const ws = h('div', { class: 'pl-workspace' }, leftRail, stage, zoomDock, insp);
  host.append(topbar, ws);

  renderPlanInspectorOnly();
  planAttachCanvasInteractions(canvasEl, stage, applyScale);

  if(PLAN_STAGE_RO){ try{ PLAN_STAGE_RO.disconnect(); }catch{} PLAN_STAGE_RO = null; }
  if(typeof ResizeObserver !== 'undefined'){
    PLAN_STAGE_RO = new ResizeObserver(() => {
      if(PLAN_UI.zoom === 'fit'){ applyScale(); updatePlanCtxBar(); }
    });
    PLAN_STAGE_RO.observe(stage);
  }

  applyScale();
  requestAnimationFrame(() => { applyScale(); updatePlanCtxBar(); planHydrateCanvasPhotos(canvasEl); });
  if(typeof TAB_DIRTY !== 'undefined'){ TAB_DIRTY.plan = false; TAB_RENDERED.plan = true; }
  syncPlanViewportLock();
  updatePlanCount();
}

// 全局快捷键：Space 平移、⌘/Ctrl+D 复制、Delete 删除、方向键微调、Esc 退出模式
window.addEventListener('keydown', e => {
  if(typeof curActiveTab !== 'function' || curActiveTab() !== 'plan') return;
  const tg = e.target;
  if(tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable)) return;
  if($('#modal') && !$('#modal').hidden) return;
  if(e.code === 'Space' && !e.repeat){
    PLAN_UI.spaceReady = true;
    const st = $('#planView .pl-stage'); if(st) st.classList.add('space-ready');
    return;
  }
  if((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd'){
    e.preventDefault(); planDuplicateSelectedEl(); return;
  }
  if(e.key === 'Escape'){
    if(PLAN_POP_EL){ closePlanPop(); return; }
    if(PLAN_UI.tool !== 'select'){ PLAN_UI.tool = 'select'; renderPlanTab(); return; }
    if(PLAN_UI.selectedId){ PLAN_UI.selectedId = null; patchPlanSelectionDom(); return; }
  }
  const el = planSelectedEl(), sl = planActiveSlide();
  if(!el || !sl) return;
  if(e.key === 'Delete' || e.key === 'Backspace'){
    e.preventDefault(); planPushUndo('删除框体');
    sl.elements = sl.elements.filter(x => x.id !== el.id);
    PLAN_UI.selectedId = null; savePlanDeck(); patchPlanSelectionDom();
  }else if(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)){
    e.preventDefault();
    const step = e.shiftKey ? 10 : 2;
    if(e.key === 'ArrowLeft') el.x = Math.max(0, el.x - step);
    if(e.key === 'ArrowRight') el.x = Math.min(AnyDPlan.SLIDE_W - el.w, el.x + step);
    if(e.key === 'ArrowUp') el.y = Math.max(0, el.y - step);
    if(e.key === 'ArrowDown') el.y = Math.min(AnyDPlan.SLIDE_H - el.h, el.y + step);
    const dom = $(`#plCanvas .pl-el[data-el-id="${el.id}"]`);
    if(dom){ dom.style.left = el.x + 'px'; dom.style.top = el.y + 'px'; }
    updatePlanCtxBar();
    savePlanDeck();
  }
});
window.addEventListener('keyup', e => {
  if(e.code === 'Space'){
    PLAN_UI.spaceReady = false;
    const st = $('#planView .pl-stage'); if(st) st.classList.remove('space-ready', 'is-panning');
  }
});

/* ===== END 12-plan.js ===== */
