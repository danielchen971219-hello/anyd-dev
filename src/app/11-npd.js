/* ===== BEGIN 11-npd.js ===== */
/* src/app/11-npd.js — 新品布局（EU EPREL 雷达 · 主动盯盘预警 · 辅助新品定义） */

let NPD = typeof AnyDNpd !== 'undefined' ? AnyDNpd.defaultNpdState() : { version:1, records:[], rules:{}, alertStates:{}, prevStatuses:{}, concepts:[], selectedGroups:[], autoSync24h:true, desktopNotify:true };
let NPD_CACHE = null;
const NPD_CHARTS = [];
const NPD_UNDO = [], NPD_REDO = [];
const NPD_UI = {
  subtab: 'radar',          // 'radar' | 'catalog' | 'definer' | 'sites'
  years: [],                // [] = 全部年份；非空为数字年份数组（如 [2026] 或 [2025, 2026]），全局联动雷达/新品池/辅助定义
  frontierY: 'kwh',         // 'kwh' | 'noise'
  frontierBand: 'ALL',      // 'ALL' | '60cm' | '70cm' | '83cm' | '90cm+'
  frontierScope: 'unlaunched', // 'unlaunched' | 'all'
  pulseGran: 'month',       // 'month' | 'quarter'
  pulseBy: 'group',         // 'group' | 'eec'
  alertFilter: 'all',       // 'all' | 'high' | 'medium' | 'info' | 'starred'
  alertLimit: 60,
  catGroup: 'ALL',
  catBrand: 'ALL',
  catStatus: 'unlaunched',  // 'unlaunched' | 'variant' | 'landed' | 'ALL'
  catSource: 'ALL',         // 'ALL' | 'eprel' | 'brand_site' | 'retail' | 'custom' | 'cross'
  catEec: 'ALL',
  catFb: 'ALL',
  catSeg: 'ALL',
  catQ: '',
  catLimit: 200,
  catSort: { k: '', dir: -1 },
  lastImportBrief: null,
  viewMode: 'platform',     // 'platform' | 'model'
  expandedPlatforms: new Set(),
  defMarket: 'ALL',
  defSeg: '',
  defBand: '',
  defTier: 'mainstream',
  draft: null,
  editingConceptId: null,
  syncing: false,
  syncText: '',
  syncPct: 0,
  syncAbortCtrl: null,
  syncStartedAt: 0,
  autoSyncChecked: false,
  siteFormOpen: false,
  editingSiteId: null,
  abStatus: null,
};

const NPD_IDB_THRESHOLD = 300;
const EPREL_WATCHDOG_MS = 5 * 60 * 1000;
const getEprelWatchdogMs = () => (typeof window !== 'undefined' && Number.isFinite(window.__ANYD_EPREL_TIMEOUT_MS__) && window.__ANYD_EPREL_TIMEOUT_MS__ > 0) ? window.__ANYD_EPREL_TIMEOUT_MS__ : EPREL_WATCHDOG_MS;
let NPD_LOAD_SEQ = 0, NPD_IDB_WRITE_SEQ = 0, NPD_IDB_TIMER = 0;
const npdIdbKey = () => 'npd-records-' + (typeof NS !== 'undefined' && NS ? NS : (typeof EMB !== 'undefined' && EMB ? EMB.id : 'default'));

function npdRecordYear(r){
  if(!r) return null;
  if(Number.isFinite(r.marketYear) && r.marketYear >= 1990) return r.marketYear;
  if(r.marketDate){
    const y = Number(String(r.marketDate).slice(0, 4));
    if(Number.isFinite(y) && y >= 1990 && y <= 2099) return y;
  }
  return null;
}

function npdComputeYearStats(records){
  const map = new Map();
  let noDate = 0;
  for(const r of (records || [])){
    const y = npdRecordYear(r);
    if(!y){ noDate++; continue; }
    map.set(y, (map.get(y) || 0) + 1);
  }
  const list = [...map.entries()].map(([year, count]) => ({ year, count })).sort((a, b) => b.year - a.year);
  return { list, noDate };
}

function npdYearFilteredRecords(){
  if(!NPD_UI.years || !NPD_UI.years.length) return NPD.records;
  const set = new Set(NPD_UI.years);
  return NPD.records.filter(r => {
    const y = npdRecordYear(r);
    return y ? set.has(y) : set.has(0);
  });
}

function loadNpd(){
  const seq = ++NPD_LOAD_SEQ;
  const saved = ls.get('npd', null);
  const def = AnyDNpd.defaultNpdState();
  if(saved && typeof saved === 'object'){
    NPD = Object.assign(def, saved, {
      rules: Object.assign({}, def.rules, saved.rules || {}, {
        enabled: Object.assign({}, def.rules.enabled, (saved.rules && saved.rules.enabled) || {}),
      }),
      records: Array.isArray(saved.records) ? saved.records : [],
      alertStates: saved.alertStates && typeof saved.alertStates === 'object' ? saved.alertStates : {},
      prevStatuses: saved.prevStatuses && typeof saved.prevStatuses === 'object' ? saved.prevStatuses : {},
      concepts: Array.isArray(saved.concepts) ? saved.concepts : [],
      watchSites: Array.isArray(saved.watchSites) ? saved.watchSites : def.watchSites,
      ignoredModels: Array.isArray(saved.ignoredModels) ? saved.ignoredModels : [],
      crawlEngine: ['auto', 'agent-browser', 'builtin'].includes(saved.crawlEngine) ? saved.crawlEngine : 'auto',
      selectedGroups: Array.isArray(saved.selectedGroups) && saved.selectedGroups.length ? saved.selectedGroups : def.selectedGroups,
    });
    if(saved.recordsInIdb && !NPD.records.length && typeof idb !== 'undefined' && idb.get){
      idb.get(npdIdbKey()).then(stored => {
        if(seq !== NPD_LOAD_SEQ) return;
        const recs = Array.isArray(stored) ? stored : (stored && Array.isArray(stored.records) ? stored.records : null);
        if(recs && recs.length){
          NPD.records = recs;
          if(stored && !Array.isArray(stored) && stored.prevStatuses && typeof stored.prevStatuses === 'object'){
            NPD.prevStatuses = stored.prevStatuses;
          }
          NPD_CACHE = null;
          if(typeof DS !== 'undefined' && DS){
            scheduleNpdCacheCompute();
          }
        }
      }).catch(() => {});
    }
  }else{
    NPD = def;
  }
  NPD_CACHE = null;
}

function npdPersistState(){
  const big = Array.isArray(NPD.records) && NPD.records.length > NPD_IDB_THRESHOLD && typeof idb !== 'undefined' && idb.set;
  if(big){
    // 大规模 EPREL 库连同 prevStatuses 快照一并剔出项目 JSON，避免 48MB 同步序列化卡死
    return Object.assign({}, clone(Object.assign({}, NPD, { records: [], prevStatuses: {} })), {
      records: [],
      prevStatuses: {},
      recordsInIdb: true,
      recordsCount: NPD.records.length,
    });
  }
  const clean = clone(NPD);
  delete clean.recordsInIdb;
  delete clean.recordsCount;
  return clean;
}

function saveNpd(opts){
  NPD_LOAD_SEQ++;
  const big = Array.isArray(NPD.records) && NPD.records.length > NPD_IDB_THRESHOLD && typeof idb !== 'undefined' && idb.set;
  if(big){
    // 大规模 EPREL 库走延迟合并 IndexedDB 持久化，避免 57k 对象 structuredClone 阻塞主线程与 UI 解锁
    const writeSeq = ++NPD_IDB_WRITE_SEQ;
    const key = npdIdbKey();
    const recs = NPD.records;
    const prev = NPD.prevStatuses || {};
    clearTimeout(NPD_IDB_TIMER);
    const flushIdb = () => {
      NPD_IDB_TIMER = 0;
      if(writeSeq !== NPD_IDB_WRITE_SEQ) return;
      idb.set(key, { records: recs, prevStatuses: prev }).catch(() => {});
    };
    if(opts && opts.immediate) flushIdb();
    else NPD_IDB_TIMER = setTimeout(flushIdb, 60);
    ls.set('npd', npdPersistState());
  }else{
    clearTimeout(NPD_IDB_TIMER);
    NPD_IDB_TIMER = 0;
    NPD_IDB_WRITE_SEQ++;
    ls.set('npd', npdPersistState());
    if(typeof idb !== 'undefined' && idb.del) idb.del(npdIdbKey()).catch(() => {});
  }
  if(typeof webDirty === 'function') webDirty();
}

function npdSnapshot(){
  return {
    concepts: clone(NPD.concepts),
    rules: clone(NPD.rules),
    alertStates: clone(NPD.alertStates),
    records: Array.isArray(NPD.records) ? NPD.records.slice() : [],
    watchSites: clone(NPD.watchSites),
    ignoredModels: clone(NPD.ignoredModels),
  };
}

function npdPushUndo(label){
  NPD_UNDO.push({ label: label || '新品布局修改', snap: npdSnapshot() });
  if(NPD_UNDO.length > 15) NPD_UNDO.shift();
  NPD_REDO.length = 0;
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
}

function npdUndo(){
  const u = NPD_UNDO.pop(); if(!u) return;
  NPD_REDO.push({ label: u.label, snap: npdSnapshot() });
  Object.assign(NPD, {
    concepts: clone(u.snap.concepts),
    rules: clone(u.snap.rules),
    alertStates: clone(u.snap.alertStates),
    records: u.snap.records.slice(),
    watchSites: clone(u.snap.watchSites),
    ignoredModels: clone(u.snap.ignoredModels),
  });
  saveNpd(); NPD_CACHE = null;
  renderNpdTab();
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
  toast('已撤销：' + u.label);
}

function npdRedo(){
  const r = NPD_REDO.pop(); if(!r) return;
  NPD_UNDO.push({ label: r.label, snap: npdSnapshot() });
  Object.assign(NPD, {
    concepts: clone(r.snap.concepts),
    rules: clone(r.snap.rules),
    alertStates: clone(r.snap.alertStates),
    records: r.snap.records.slice(),
    watchSites: clone(r.snap.watchSites),
    ignoredModels: clone(r.snap.ignoredModels),
  });
  saveNpd(); NPD_CACHE = null;
  renderNpdTab();
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
  toast('已重做：' + r.label);
}

if(typeof registerHistAdapter === 'function'){
  registerHistAdapter('npd', () => {
    const u = NPD_UNDO.length > 0, r = NPD_REDO.length > 0;
    return {
      canUndo: u, canRedo: r,
      undoTip: u ? `撤销：${NPD_UNDO[NPD_UNDO.length - 1].label} (⌘/Ctrl+Z)` : '新品页暂无可撤销操作 (⌘/Ctrl+Z)',
      redoTip: r ? `重做：${NPD_REDO[NPD_REDO.length - 1].label} (⌘/Ctrl+Shift+Z)` : '新品页暂无可重做操作 (⌘/Ctrl+Shift+Z)',
      undo: npdUndo, redo: npdRedo,
    };
  });
}

function ensureDemoEprelIfEmpty(){
  if(!DS || typeof AnyDNpd === 'undefined') return;
  if(!NPD.records.length && DS.source && DS.source.type === 'sample'){
    NPD.records = AnyDNpd.sampleEprelRecords(DS, RULESET);
    NPD.syncSource = '内置欧盟 EPREL 演示库（60 款）';
    NPD.lastSyncAt = new Date().toISOString();
  }
}

function computeNpdCache(opts){
  opts = opts || {};
  if(typeof AnyDNpd === 'undefined' || !DS) return null;
  ensureDemoEprelIfEmpty();
  const yearStats = npdComputeYearStats(NPD.records);
  const availYears = new Set(yearStats.list.map(x => x.year));
  if(yearStats.noDate > 0) availYears.add(0);
  if(NPD_UI.years && NPD_UI.years.length){
    NPD_UI.years = NPD_UI.years.filter(y => availYears.has(y));
  }
  const scopedRecords = npdYearFilteredRecords();
  const diff = AnyDNpd.diffEprelAgainstGfk(scopedRecords, DS, RULESET, NPD.prevStatuses);
  const platforms = AnyDNpd.clusterPlatforms(diff.records);
  const alerts = AnyDNpd.evaluateAlerts(diff, platforms, DS, RULESET, NPD.rules, { activeYears: NPD_UI.years });
  const matrix = AnyDNpd.buildOpportunityMatrix(DS, RULESET, diff, platforms, {
    ourGroup: NPD.rules.ourGroup || 'Haier',
    market: NPD_UI.defMarket,
  });

  // 仅在未按年份收窄时更新全库对撞快照，避免切年份抹掉其他年份的「已登陆」基线
  const isFullScope = !NPD_UI.years || !NPD_UI.years.length;
  const hadPrev = Object.keys(NPD.prevStatuses || {}).length > 0;
  const newlyLanded = diff.records.filter(r => r.newlyLanded);
  if(isFullScope && opts.commitStatuses && Object.keys(diff.nextStatuses).length){
    NPD.prevStatuses = diff.nextStatuses;
  }else if(isFullScope && !hadPrev && Object.keys(diff.nextStatuses).length){
    NPD.prevStatuses = diff.nextStatuses;
  }

  const activeAlerts = alerts.filter(a => NPD.alertStates[a.id] !== 'dismissed');
  const unreadHigh = activeAlerts.filter(a => !NPD.alertStates[a.id] && a.severity === 'high').length;
  const unreadAll = activeAlerts.filter(a => !NPD.alertStates[a.id]).length;

  NPD_CACHE = { diff, platforms, alerts, activeAlerts, matrix, unreadHigh, unreadAll, newlyLanded, yearStats, totalAllRecords: NPD.records.length };
  updateNpdBadge();

  if(opts.notifyDesktop && NPD.desktopNotify && window.__ANYD_DESKTOP__?.notify){
    if(newlyLanded.length){
      window.__ANYD_DESKTOP__.notify(
        'AnyD 新品雷达 · 竞品已登陆市场',
        `${newlyLanded.slice(0, 2).map(r => `${r.group} ${r.model}`).join('、')} 等 ${newlyLanded.length} 款 EPREL 备案型号已在最新 GfK 数据中产生销量。`
      );
    }else if(unreadHigh > 0 && opts.fromSync){
      window.__ANYD_DESKTOP__.notify(
        `AnyD 新品雷达 · 发现 ${unreadHigh} 条高危预警`,
        activeAlerts.find(a => !NPD.alertStates[a.id] && a.severity === 'high')?.title || '点击查看欧盟 EPREL 未上盘新品动态'
      );
    }
  }
  return NPD_CACHE;
}

async function computeNpdCacheAsync(opts){
  opts = opts || {};
  const signal = opts.signal;
  const check = () => { if(signal && signal.aborted) throw signal.reason || Object.assign(new Error('操作已取消'), { code: 'OP_CANCELLED' }); };
  check();
  if(typeof AnyDNpd === 'undefined' || !DS) return null;
  const hasOverride = Array.isArray(opts.recordsOverride);
  if(!hasOverride) ensureDemoEprelIfEmpty();
  const baseRecords = hasOverride ? opts.recordsOverride : NPD.records;
  const basePrev = opts.prevStatusesOverride || NPD.prevStatuses;
  const yearStats = npdComputeYearStats(baseRecords);
  const activeYears = hasOverride ? [] : (NPD_UI.years || []).filter(y => {
    if(y === 0) return yearStats.noDate > 0;
    return yearStats.list.some(x => x.year === y);
  });
  const scopedRecords = (!hasOverride && activeYears.length)
    ? baseRecords.filter(r => { const y = npdRecordYear(r); return y ? activeYears.includes(y) : activeYears.includes(0); })
    : baseRecords;

  const prog = opts.onProgress;
  if(prog) prog('正在匹配 GfK 在售库…', 10);
  const diff = typeof AnyDNpd.diffEprelAgainstGfkAsync === 'function'
    ? await AnyDNpd.diffEprelAgainstGfkAsync(scopedRecords, DS, RULESET, basePrev, { signal }, (d, t) => {
        if(prog) prog(`匹配 GfK 在售库（${nf0.format(d)} / ${nf0.format(t)}）…`, 10 + Math.round((d / Math.max(1, t)) * 45));
      })
    : AnyDNpd.diffEprelAgainstGfk(scopedRecords, DS, RULESET, basePrev);
  check();

  if(prog) prog('正在聚类同平台系列族…', 60);
  const platforms = typeof AnyDNpd.clusterPlatformsAsync === 'function'
    ? await AnyDNpd.clusterPlatformsAsync(diff.records, { signal }, (d, t) => {
        if(prog) prog(`聚类同平台系列族（${nf0.format(d)} / ${nf0.format(t)}）…`, 60 + Math.round((d / Math.max(1, t)) * 20));
      })
    : AnyDNpd.clusterPlatforms(diff.records);
  check();

  if(prog) prog('正在计算主动盯盘预警…', 82);
  const alerts = typeof AnyDNpd.evaluateAlertsAsync === 'function'
    ? await AnyDNpd.evaluateAlertsAsync(diff, platforms, DS, RULESET, NPD.rules, { activeYears, signal })
    : AnyDNpd.evaluateAlerts(diff, platforms, DS, RULESET, NPD.rules, { activeYears });
  check();

  if(prog) prog('正在更新机会白点矩阵…', 92);
  await new Promise(rs => setTimeout(rs, 0));
  check();
  const matrix = AnyDNpd.buildOpportunityMatrix(DS, RULESET, diff, platforms, {
    ourGroup: NPD.rules.ourGroup || 'Haier',
    market: NPD_UI.defMarket,
  });

  const isFullScope = !activeYears.length;
  const hadPrev = Object.keys(basePrev || {}).length > 0;
  const shouldCommitStatuses = isFullScope && Object.keys(diff.nextStatuses).length > 0 && (!!opts.commitStatuses || !hadPrev);
  const newlyLanded = diff.records.filter(r => r.newlyLanded);
  const activeAlerts = alerts.filter(a => NPD.alertStates[a.id] !== 'dismissed');
  const unreadHigh = activeAlerts.filter(a => !NPD.alertStates[a.id] && a.severity === 'high').length;
  const unreadAll = activeAlerts.filter(a => !NPD.alertStates[a.id]).length;
  const cache = { diff, platforms, alerts, activeAlerts, matrix, unreadHigh, unreadAll, newlyLanded, yearStats, totalAllRecords: baseRecords.length };

  if(!hasOverride){
    if(shouldCommitStatuses) NPD.prevStatuses = diff.nextStatuses;
    NPD_CACHE = cache;
    updateNpdBadge();
    return cache;
  }
  return { cache, nextStatuses: shouldCommitStatuses ? diff.nextStatuses : basePrev, shouldCommitStatuses };
}

function openEprelAbortModal(err, fileNames){
  const box = $('#modalBody'), shell = $('#modal .modal-box');
  if(!box || !shell){ toast((err && err.message) || 'EPREL 导入已自动退出，原有数据未变动', { ms: 6000 }); return; }
  closePop();
  disposeCharts(box);
  shell.classList.remove('cmdk-box', 'card-sheet', 'lu-cal-sheet', 'lu-photo-sheet', 'xl');
  const secs = Math.max(0, Math.round(((err && err.elapsedMs) || 0) / 1000));
  const durTxt = secs < 60 ? `${secs} 秒` : `${Math.floor(secs / 60)} 分 ${secs % 60} 秒`;
  const stageTxt = (err && err.stageName) || '当前处理阶段';
  const detailTxt = (err && err.detail) || '';
  box.innerHTML = '';
  box.append(
    h('div', { style: 'padding-right:28px' },
      h('h2', { style: 'margin:0 0 6px;color:var(--down)' }, 'EPREL 导入超时，已自动退出'),
      h('p', { class: 'note', style: 'margin:0 0 12px;line-height:1.6' },
        `文件「${fileNames || 'EPREL 文件'}」在「${stageTxt}」阶段累计耗时 ${durTxt}（超过 5 分钟保护阈值），系统已自动终止后台任务与后续步骤。`)),
    h('div', { style: 'padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--surface-2);font-size:var(--fs-sm);line-height:1.65;margin-bottom:12px' },
      h('b', { style: 'color:var(--up)' }, '✓ 原有数据已完整保留'),
      h('div', { class: 'note', style: 'margin-top:4px' }, '本次未写入任何半成品记录，当前新品池、预警与撤销记录均保持导入前状态。'),
      detailTxt ? h('div', { class: 'note', style: 'margin-top:4px' }, `中断位置：${detailTxt}`) : null),
    h('div', { style: 'font-size:var(--fs-xs);color:var(--ink-2);line-height:1.75;margin-bottom:14px' },
      h('b', { style: 'color:var(--ink)' }, '建议排查方式：'),
      h('ul', { style: 'margin:6px 0 0;padding-left:18px' },
        h('li', null, '若导入的是全量 .xlsx 大文件，推荐从欧盟 EPREL 官网直接导出 .csv 文件（解析快数倍、内存占用更低）。'),
        h('li', null, '在预筛弹窗中选择「仅 9 大集团」并收窄至「近 3 年」或「近 1 年」，可显著缩短匹配与渲染耗时。'),
        h('li', null, '也可分批按年份/品牌导出多个小文件导入，系统会自动按 EPREL 编号去重合并。'))),
    h('div', { style: 'display:flex;justify-content:flex-end;gap:8px' },
      h('button', { type: 'button', class: 'btn primary', onclick: closeModal }, '知道了')));
  showModalBox();
}

function updateNpdBadge(){
  const b = $('#npdBadge'); if(!b) return;
  if(!NPD_CACHE){ b.textContent = ''; return; }
  const cnt = NPD_CACHE.unreadHigh || NPD_CACHE.unreadAll;
  b.textContent = cnt > 0 ? (cnt > 99 ? '99+' : String(cnt)) : '';
  b.classList.toggle('is-ok', !NPD_CACHE.unreadHigh && cnt > 0);
}

let NPD_IDLE_TIMER = 0;
function scheduleNpdCacheCompute(opts){
  opts = opts || {};
  if(typeof AnyDNpd === 'undefined' || !DS) return;
  if(typeof curActiveTab === 'function' && curActiveTab() === 'npd'){
    computeNpdCache(opts);
    renderNpdTab();
    return;
  }
  if(NPD_IDLE_TIMER){
    if(typeof cancelIdleCallback === 'function') try{ cancelIdleCallback(NPD_IDLE_TIMER); }catch{}
    clearTimeout(NPD_IDLE_TIMER);
    NPD_IDLE_TIMER = 0;
  }
  const run = () => {
    NPD_IDLE_TIMER = 0;
    if(!DS || NPD_CACHE) return;
    try{ computeNpdCache(opts); }catch{}
  };
  if(typeof requestIdleCallback === 'function') NPD_IDLE_TIMER = requestIdleCallback(run, { timeout: 2500 });
  else NPD_IDLE_TIMER = setTimeout(run, 1000);
}

function refreshNpdOnDataChange(){
  NPD_CACHE = null;
  if(typeof AnyDNpd === 'undefined' || !DS) return;
  scheduleNpdCacheCompute({ commitStatuses: true, notifyDesktop: true });
}

function resizeNpdCharts(){
  NPD_CHARTS.forEach(c => { try{ if(c && !c.isDisposed?.()) c.resize(); }catch{} });
}

const NPD_CHART_REFS = { group: null, lead: null, frontier: null, pulse: null, radar: null };
function disposeNpdCharts(){
  while(NPD_CHARTS.length){
    const c = NPD_CHARTS.pop();
    try{ if(c && !c.isDisposed?.()) c.dispose(); }catch{}
  }
  NPD_CHART_REFS.group = null;
  NPD_CHART_REFS.lead = null;
  NPD_CHART_REFS.frontier = null;
  NPD_CHART_REFS.pulse = null;
  NPD_CHART_REFS.radar = null;
}

/* 桌面端 24h 自动静默巡检（仅当配置了 EPREL API Key 且开关打开时触发） */
async function maybeAutoSyncEprel(){
  if(NPD_UI.autoSyncChecked || !NPD.autoSync24h || !window.__ANYD_DESKTOP__?.eprelHasKey) return;
  NPD_UI.autoSyncChecked = true;
  try{
    const hasKey = await window.__ANYD_DESKTOP__.eprelHasKey();
    if(!hasKey) return;
    const last = NPD.lastSyncAt ? Date.parse(NPD.lastSyncAt) : 0;
    if(Number.isFinite(last) && Date.now() - last < 24 * 3600 * 1000) return;
    await syncEprelFromDesktop({ silent: true });
  }catch{}
}

/* ============================== 数据导入与桌面端 API 同步 ============================== */

function mergeEprelIndexSummaries(sources){
  const yearMasks = new Map();
  const noDateMasks = new Uint32Array(8);
  let total = 0, nineGroupCount = 0, otherCount = 0, wineCount = 0, lowNoiseCount = 0, noDateCount = 0;
  for(const s of sources){
    const sm = s.summary;
    total += sm.total;
    nineGroupCount += sm.nineGroupCount;
    otherCount += sm.otherCount;
    wineCount += sm.wineCount;
    lowNoiseCount += sm.lowNoiseCount;
    noDateCount += sm.noDateCount;
    if(s.yearMasks){
      for(const [yr, m] of s.yearMasks.entries()){
        let dst = yearMasks.get(yr);
        if(!dst){ dst = new Uint32Array(8); yearMasks.set(yr, dst); }
        for(let i = 0; i < 8; i++) dst[i] += m[i];
      }
      if(s.noDateMasks) for(let i = 0; i < 8; i++) noDateMasks[i] += s.noDateMasks[i];
    }else if(Array.isArray(s.records)){
      for(const r of s.records){
        const fl = (r.group && r.group !== 'other' ? 1 : 0) | (r.isWine ? 2 : 0) | (r.isLowNoise ? 4 : 0);
        const yr = npdRecordYear(r);
        if(!yr){ noDateMasks[fl]++; continue; }
        let dst = yearMasks.get(yr);
        if(!dst){ dst = new Uint32Array(8); yearMasks.set(yr, dst); }
        dst[fl]++;
      }
    }
  }
  const years = [];
  for(const [yr, m] of yearMasks.entries()){
    const count = m[0] + m[1] + m[2] + m[3] + m[4] + m[5] + m[6] + m[7];
    if(count <= 0) continue;
    years.push({
      year: yr,
      count,
      nineGroupCount: m[1] + m[3] + m[5] + m[7],
      nonWineNineCount: m[1] + m[5],
    });
  }
  years.sort((a, b) => b.year - a.year);
  return {
    summary: { total, nineGroupCount, otherCount, wineCount, lowNoiseCount, noDateCount, years },
    yearMasks,
    noDateMasks,
  };
}

function openEprelImportPreviewModal(sourceOrRecords, fileNames){
  return new Promise(resolve => {
    const isBundle = sourceOrRecords && !Array.isArray(sourceOrRecords) && sourceOrRecords.kind === 'eprel-bundle';
    const records = isBundle ? null : sourceOrRecords;
    const box = $('#modalBody'), shell = $('#modal .modal-box');
    if(!box || !shell){
      resolve(isBundle ? { filter: null, replaceExisting: false, pickedCount: sourceOrRecords.summary.total } : { records, replaceExisting: false });
      return;
    }
    closePop();
    disposeCharts(box);
    shell.classList.remove('cmdk-box', 'card-sheet', 'lu-cal-sheet', 'lu-photo-sheet');
    shell.classList.add('xl');

    const sum = isBundle ? sourceOrRecords.summary : AnyDNpd.summarizeEprelCandidates(records);
    const recentYears = sum.years.filter(x => x.year >= 2020);
    const olderYears = sum.years.filter(x => x.year < 2020);
    const maxYear = sum.years.length ? sum.years[0].year : new Date().getFullYear();
    const defaultMinYear = maxYear - 2;

    const st = {
      onlyNine: sum.nineGroupCount > 0,
      excludeWine: sum.wineCount > 0,
      excludeLowNoise: false,
      replaceExisting: !NPD.records.length || NPD.records.every(r => r.source === 'demo'),
      selectedYears: new Set(sum.years.filter(x => x.year >= defaultMinYear).map(x => x.year)),
      includeOlder: false,
      includeNoDate: sum.years.length === 0,
    };
    if(!st.selectedYears.size && sum.years.length){
      sum.years.forEach(x => st.selectedYears.add(x.year));
      st.includeOlder = olderYears.length > 0;
    }

    const filterSelected = () => records.filter(r => {
      if(st.onlyNine && (!r.group || r.group === 'other')) return false;
      if(st.excludeWine && r.isWine) return false;
      if(st.excludeLowNoise && r.isLowNoise) return false;
      if(sum.years.length > 0){
        const y = npdRecordYear(r);
        if(!y) return st.includeNoDate;
        if(y < 2020) return st.includeOlder;
        return st.selectedYears.has(y);
      }
      return true;
    });

    const getPickedCount = () => isBundle ? sourceOrRecords.countSelected(st) : filterSelected().length;

    const closeWith = val => {
      const x = $('.modal-x');
      if(x) x.onclick = closeModal;
      closeModal();
      resolve(val);
    };

    const draw = () => {
      const pickedCount = getPickedCount();
      box.innerHTML = '';

      const yrBtn = (label, count, active, onClick) => h('button', {
        type: 'button', class: 'npd-imp-yr' + (active ? ' on' : ''),
        onclick: () => { onClick(); draw(); },
      }, label, h('span', { class: 'note' }, `(${nf0.format(count)})`));

      const allRecentSelected = recentYears.every(x => st.selectedYears.has(x.year));
      const allYearsSelected = allRecentSelected && (olderYears.length === 0 || st.includeOlder) && (sum.noDateCount === 0 || st.includeNoDate);
      const isRecent3 = sum.years.length > 0
        && recentYears.every(x => (x.year >= defaultMinYear) === st.selectedYears.has(x.year))
        && !st.includeOlder && !st.includeNoDate;
      const isLatest1 = st.selectedYears.size === 1 && st.selectedYears.has(maxYear) && !st.includeOlder && !st.includeNoDate;

      const countForYear = yObj => st.onlyNine ? (st.excludeWine ? yObj.nonWineNineCount : yObj.nineGroupCount) : yObj.count;
      const olderCount = olderYears.reduce((a, x) => a + countForYear(x), 0);

      box.append(
        h('div', { style: 'padding-right:28px;margin-bottom:10px' },
          h('h2', { style: 'margin:0;font-size:var(--fs-lg)' }, '导入前预筛 · EU EPREL 备案文件'),
          h('p', { class: 'note', style: 'margin:4px 0 0' }, `已解析 ${fileNames}，自动识别官方字段（型号 / 品牌 / EPREL 编号 / 首次上市日 / 容积 / 能耗 / 噪音 / 尺寸）。`)),
        h('div', { class: 'npd-imp-summary' },
          h('div', { class: 'npd-imp-stat' }, h('span', null, '文件总记录'), h('b', null, nf0.format(sum.total))),
          h('div', { class: 'npd-imp-stat' }, h('span', null, '9 大集团匹配'), h('b', null, nf0.format(sum.nineGroupCount))),
          h('div', { class: 'npd-imp-stat' }, h('span', null, '纯酒柜 (Wine)'), h('b', null, nf0.format(sum.wineCount))),
          h('div', { class: 'npd-imp-stat' }, h('span', null, '覆盖上市年份'), h('b', null, sum.years.length ? `${sum.years[sum.years.length - 1].year}–${sum.years[0].year}` : '无日期'))),
        h('section', { class: 'npd-cfg-sec' },
          h('h3', null, '1. 品牌与品类范围'),
          h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
            h('button', {
              type: 'button', class: 'npd-pill' + (st.onlyNine ? ' on' : ''), disabled: sum.nineGroupCount === 0,
              onclick: () => { st.onlyNine = true; draw(); },
            }, `仅 9 大集团 (${nf0.format(sum.nineGroupCount)})`),
            h('button', {
              type: 'button', class: 'npd-pill' + (!st.onlyNine ? ' on' : ''),
              onclick: () => { st.onlyNine = false; draw(); },
            }, `全部品牌 (${nf0.format(sum.total)})`)),
          h('div', { class: 'npd-chk-grid', style: 'margin-top:4px' },
            sum.wineCount > 0 ? h('label', null,
              h('input', { type: 'checkbox', checked: st.excludeWine, onchange: e => { st.excludeWine = e.target.checked; draw(); } }),
              `排除纯酒柜 Wine（${nf0.format(sum.wineCount)} 款）`) : null,
            sum.lowNoiseCount > 0 ? h('label', null,
              h('input', { type: 'checkbox', checked: st.excludeLowNoise, onchange: e => { st.excludeLowNoise = e.target.checked; draw(); } }),
              `排除低噪迷你吧（${nf0.format(sum.lowNoiseCount)} 款）`) : null,
            h('label', null,
              h('input', { type: 'checkbox', checked: st.replaceExisting, onchange: e => { st.replaceExisting = e.target.checked; draw(); } }),
              '替换库内已有 EPREL 记录（不勾选则增量合并）'))),
        sum.years.length ? h('section', { class: 'npd-cfg-sec', style: 'margin-bottom:0' },
          h('h3', null, '2. 首次上市年份（Date of first placing on the market）',
            h('span', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
              h('button', {
                type: 'button', class: 'npd-pill' + (isRecent3 ? ' on' : ''),
                onclick: () => {
                  st.selectedYears = new Set(recentYears.filter(x => x.year >= defaultMinYear).map(x => x.year));
                  st.includeOlder = false; st.includeNoDate = false; draw();
                },
              }, `近 3 年 (${defaultMinYear}–${maxYear})`),
              h('button', {
                type: 'button', class: 'npd-pill' + (isLatest1 ? ' on' : ''),
                onclick: () => {
                  st.selectedYears = new Set([maxYear]);
                  st.includeOlder = false; st.includeNoDate = false; draw();
                },
              }, `仅 ${maxYear} 年`),
              h('button', {
                type: 'button', class: 'npd-pill' + (allYearsSelected ? ' on' : ''),
                onclick: () => {
                  st.selectedYears = new Set(recentYears.map(x => x.year));
                  st.includeOlder = olderYears.length > 0;
                  st.includeNoDate = sum.noDateCount > 0;
                  draw();
                },
              }, '全部年份'))),
          h('div', { class: 'npd-imp-years' },
            ...recentYears.map(yObj => yrBtn(
              `${yObj.year} 年`,
              countForYear(yObj),
              st.selectedYears.has(yObj.year),
              () => { if(st.selectedYears.has(yObj.year)) st.selectedYears.delete(yObj.year); else st.selectedYears.add(yObj.year); }
            )),
            olderYears.length ? yrBtn('2019 及更早', olderCount, st.includeOlder, () => { st.includeOlder = !st.includeOlder; }) : null,
            sum.noDateCount > 0 ? yrBtn('无上市日期', sum.noDateCount, st.includeNoDate, () => { st.includeNoDate = !st.includeNoDate; }) : null)) : null,
        h('div', { class: 'npd-imp-foot' },
          h('div', { class: 'npd-imp-count' },
            '预计入库 ', h('b', null, nf0.format(pickedCount)), ' 款',
            pickedCount > 15000 ? h('span', { class: 'note', style: 'margin-left:8px' }, '（数据量较大，将自动使用 IndexedDB 持久化）') : null),
          h('div', { style: 'display:flex;gap:8px' },
            h('button', { type: 'button', class: 'btn', onclick: () => closeWith(null) }, '取消'),
            h('button', {
              type: 'button', class: 'btn primary', disabled: !pickedCount,
              onclick: () => closeWith(isBundle
                ? {
                    filter: {
                      onlyNine: st.onlyNine,
                      excludeWine: st.excludeWine,
                      excludeLowNoise: st.excludeLowNoise,
                      selectedYears: new Set(st.selectedYears),
                      includeOlder: st.includeOlder,
                      includeNoDate: st.includeNoDate,
                    },
                    replaceExisting: st.replaceExisting,
                    pickedCount,
                  }
                : { records: filterSelected(), replaceExisting: st.replaceExisting }),
            }, `确认导入 (${nf0.format(pickedCount)} 款)`))));
    };

    const x = $('.modal-x');
    if(x) x.onclick = () => closeWith(null);
    draw();
    showModalBox();
  });
}

function firstNonWsCharCode(text){
  const len = text.length;
  let i = (len > 0 && text.charCodeAt(0) === 0xFEFF) ? 1 : 0;
  while(i < len && text.charCodeAt(i) <= 32) i++;
  return i < len ? text.charCodeAt(i) : -1;
}

async function importEprelFiles(files, opt){
  opt = opt || {};
  const list = [...(files || [])].filter(Boolean);
  if(!list.length) return { added: 0, updated: 0, total: NPD.records.length };
  const fileNames = list.map(f => f.name).join('、');
  const watchdogMs = getEprelWatchdogMs();
  const run = async ctx => {
    const signal = ctx && ctx.signal;
    const checkAborted = () => {
      if(ctx && typeof ctx.checkAborted === 'function') ctx.checkAborted();
      else if(signal && signal.aborted) throw signal.reason || Object.assign(new Error('操作已取消'), { code: 'OP_CANCELLED' });
    };
    const sources = [];
    for(const [fi, f] of list.entries()){
      checkAborted();
      const name = String(f.name || '').toLowerCase();
      if(!opt.silent && typeof operationStage === 'function') operationStage(0, `读取并建立 ${f.name} 索引…`, { completed: fi, total: list.length, unit: '个文件' });
      await tick();
      checkAborted();
      if(name.endsWith('.xlsx') || name.endsWith('.xls')){
        const progCb = d => {
          if(!opt.silent && typeof showLoading === 'function'){
            showLoading(d.text || `解析 ${f.name}…`, { completed: d.completed || 0, total: d.total || 100, unit: '%' });
          }
        };
        let parsedRes = null;
        if(typeof parseTableFileAsync === 'function'){
          parsedRes = await parseTableFileAsync(f, { forEprel: true, signal, timeoutMs: watchdogMs }, progCb);
        }
        checkAborted();
        if(parsedRes && parsedRes.kind === 'xlsx-col' && parsedRes.sheets && parsedRes.sheets[0] && typeof AnyDNpd.indexEprelColSheet === 'function'){
          if(!opt.silent && typeof operationStage === 'function') operationStage(1, `快速索引 ${f.name}…`);
          const idx = typeof AnyDNpd.indexEprelColSheetAsync === 'function'
            ? await AnyDNpd.indexEprelColSheetAsync(parsedRes.sheets[0], parsedRes.sst, { ruleset: RULESET, source: 'file:' + f.name, signal }, (done, total, rowsCount) => {
                if(!opt.silent && typeof showLoading === 'function'){
                  showLoading(`索引 ${f.name}（已扫描 ${nf0.format(rowsCount)} 行）…`, { completed: Math.round((done / Math.max(1, total)) * 100), total: 100, unit: '%' });
                }
              })
            : AnyDNpd.indexEprelColSheet(parsedRes.sheets[0], parsedRes.sst, { ruleset: RULESET, source: 'file:' + f.name });
          if(idx.count) sources.push(idx);
        }else{
          let rows;
          if(parsedRes) rows = parsedRes.rows || [];
          else{
            if(f.size > 12 * 1024 * 1024){
              throw new Error(`该 XLSX 文件较大（${(f.size / 1048576).toFixed(1)} MB），为防止界面假死已中止；建议导出 CSV 后导入`);
            }
            if(typeof ensureXLSX === 'function') await ensureXLSX();
            const buf = await f.arrayBuffer();
            checkAborted();
            const wb = XLSX.read(buf, { type: 'array', dense: true, cellStyles: false, cellHTML: false, cellNF: false });
            const sheet = wb.Sheets[wb.SheetNames[0]];
            rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
          }
          if(!opt.silent && typeof operationStage === 'function') operationStage(1, `规范化 ${f.name}…`);
          await tick();
          checkAborted();
          const parsed = AnyDNpd.parseEprelPayload(rows, { ruleset: RULESET, source: 'file:' + f.name });
          if(parsed.records.length) sources.push({ kind: 'records', records: parsed.records, summary: AnyDNpd.summarizeEprelCandidates(parsed.records) });
        }
      }else{
        const text = await f.text();
        checkAborted();
        const ch0 = firstNonWsCharCode(text);
        if(ch0 < 0) continue;
        // 123 = '{', 91 = '['：避免对 45MB CSV 执行整串 text.trim() 拷贝
        if(ch0 === 123 || ch0 === 91){
          if(!opt.silent && typeof operationStage === 'function') operationStage(1, `解析 JSON ${f.name}…`);
          await tick();
          checkAborted();
          const parsed = AnyDNpd.parseEprelPayload(text, { ruleset: RULESET, source: 'file:' + f.name });
          if(parsed.records.length) sources.push({ kind: 'records', records: parsed.records, summary: AnyDNpd.summarizeEprelCandidates(parsed.records) });
        }else if(typeof AnyDNpd.indexEprelCsvAsync === 'function'){
          if(!opt.silent && typeof operationStage === 'function') operationStage(1, `快速扫描 ${f.name}…`);
          const idx = await AnyDNpd.indexEprelCsvAsync(text, { ruleset: RULESET, source: 'file:' + f.name, signal }, (done, total, rowsCount) => {
            if(!opt.silent && typeof showLoading === 'function'){
              showLoading(`扫描 ${f.name}（已索引 ${nf0.format(rowsCount)} 行）…`, { completed: Math.round((done / Math.max(1, total)) * 100), total: 100, unit: '%' });
            }
          });
          if(idx.count) sources.push(idx);
        }else{
          const parsed = AnyDNpd.parseEprelPayload(text, { ruleset: RULESET, source: 'file:' + f.name });
          if(parsed.records.length) sources.push({ kind: 'records', records: parsed.records, summary: AnyDNpd.summarizeEprelCandidates(parsed.records) });
        }
      }
    }
    checkAborted();
    const agg = mergeEprelIndexSummaries(sources);
    const sum = agg.summary;
    if(!sum.total) throw new Error('未能从文件中解析出 EPREL 型号记录（请确认为官网导出的 CSV / JSON / XLSX，含 Model identifier / 型号列）');

    let replaceExisting = NPD.records.every(r => r.source === 'demo');
    let filter = null;
    const needPreview = !opt.silent && !opt.skipPreview && (sum.total > 150 || sum.years.length > 1 || sum.otherCount > 0 || sum.wineCount > 0);
    if(needPreview){
      const bundle = {
        kind: 'eprel-bundle',
        summary: sum,
        countSelected: st => AnyDNpd.countIndexedEprel(agg, st),
      };
      const choice = typeof pauseOperation === 'function'
        ? await pauseOperation(() => openEprelImportPreviewModal(bundle, fileNames))
        : await openEprelImportPreviewModal(bundle, fileNames);
      if(!choice) return { added: 0, updated: 0, total: NPD.records.length, cancelled: true };
      filter = choice.filter || null;
      replaceExisting = !!choice.replaceExisting;
    }

    checkAborted();
    if(!opt.silent && typeof operationStage === 'function') operationStage(2, '仅物化并合并所选备案记录…');
    await tick();
    checkAborted();
    const totalIncoming = [];
    for(const s of sources){
      checkAborted();
      if(s.kind === 'csv-index'){
        const recs = typeof AnyDNpd.materializeEprelCsvAsync === 'function'
          ? await AnyDNpd.materializeEprelCsvAsync(s, filter, { ruleset: RULESET, signal }, (done, total, outCnt) => {
              if(!opt.silent && typeof showLoading === 'function'){
                showLoading(`提取所选字段（已生成 ${nf0.format(outCnt)} 款）…`, { completed: Math.round((done / Math.max(1, total)) * 100), total: 100, unit: '%' });
              }
            })
          : AnyDNpd.materializeEprelCsv(s, filter, { ruleset: RULESET });
        for(let i = 0; i < recs.length; i++) totalIncoming.push(recs[i]);
      }else if(s.kind === 'col-index'){
        const recs = typeof AnyDNpd.materializeEprelColSheetAsync === 'function'
          ? await AnyDNpd.materializeEprelColSheetAsync(s, filter, { ruleset: RULESET, signal }, (done, total, outCnt) => {
              if(!opt.silent && typeof showLoading === 'function'){
                showLoading(`提取所选字段（已生成 ${nf0.format(outCnt)} 款）…`, { completed: Math.round((done / Math.max(1, total)) * 100), total: 100, unit: '%' });
              }
            })
          : AnyDNpd.materializeEprelColSheet(s, filter, { ruleset: RULESET });
        for(let i = 0; i < recs.length; i++) totalIncoming.push(recs[i]);
      }else if(Array.isArray(s.records)){
        if(!filter){
          for(let i = 0; i < s.records.length; i++) totalIncoming.push(s.records[i]);
        }else{
          const hasYears = sum.years.length > 0;
          const selYears = filter.selectedYears instanceof Set ? filter.selectedYears : new Set(filter.selectedYears || []);
          for(let i = 0; i < s.records.length; i++){
            const r = s.records[i];
            if(filter.onlyNine && (!r.group || r.group === 'other')) continue;
            if(filter.excludeWine && r.isWine) continue;
            if(filter.excludeLowNoise && r.isLowNoise) continue;
            if(hasYears){
              const y = npdRecordYear(r);
              if(!y){ if(!filter.includeNoDate) continue; }
              else if(y < 2020){ if(!filter.includeOlder) continue; }
              else if(!selYears.has(y)) continue;
            }
            totalIncoming.push(r);
          }
        }
      }
    }

    checkAborted();
    const base = replaceExisting ? [] : NPD.records;
    const mergeOpt = { deduped: sources.length === 1, preMapped: true, signal };
    const merged = typeof AnyDNpd.mergeEprelRecordsAsync === 'function'
      ? await AnyDNpd.mergeEprelRecordsAsync(base, totalIncoming, RULESET, NPD.ignoredModels, mergeOpt, (d, t) => {
          if(!opt.silent && typeof showLoading === 'function'){
            showLoading(`去重合并备案记录（${nf0.format(d)} / ${nf0.format(t)}）…`, { completed: Math.round((d / Math.max(1, t)) * 100), total: 100, unit: '%' });
          }
        })
      : AnyDNpd.mergeEprelRecords(base, totalIncoming, RULESET, NPD.ignoredModels, mergeOpt);
    checkAborted();

    if(!opt.silent && typeof operationStage === 'function') operationStage(3, '匹配 GfK 在售库与刷新雷达…', { completed: 5, total: 100, unit: '%' });
    await tick();
    checkAborted();
    // 在独立副本上完成全部匹配、聚类与预警计算；仅在 100% 成功后原子提交，确保超时/取消零污染
    const staging = await computeNpdCacheAsync({
      recordsOverride: merged.records,
      prevStatusesOverride: replaceExisting ? {} : NPD.prevStatuses,
      commitStatuses: true,
      notifyDesktop: false,
      fromSync: true,
      signal,
      onProgress: (txt, pct) => {
        if(!opt.silent && typeof showLoading === 'function'){
          showLoading(txt, { completed: pct, total: 100, unit: '%' });
        }
      },
    });
    checkAborted();

    npdPushUndo('导入 EPREL 备案数据');
    NPD.records = merged.records;
    NPD.prevStatuses = staging ? staging.nextStatuses : (replaceExisting ? {} : NPD.prevStatuses);
    NPD.lastSyncAt = new Date().toISOString();
    NPD.syncSource = `本地导入（${fileNames}）`;
    NPD_UI.years = [];
    NPD_UI.catLimit = 200;
    NPD_UI.alertLimit = 60;
    const cache = staging ? staging.cache : null;
    NPD_CACHE = cache;
    updateNpdBadge();
    saveNpd();

    if(cache && NPD.desktopNotify && window.__ANYD_DESKTOP__?.notify){
      if(cache.newlyLanded.length){
        window.__ANYD_DESKTOP__.notify(
          'AnyD 新品雷达 · 竞品已登陆市场',
          `${cache.newlyLanded.slice(0, 2).map(r => `${r.group} ${r.model}`).join('、')} 等 ${cache.newlyLanded.length} 款 EPREL 备案型号已在最新 GfK 数据中产生销量。`
        );
      }else if(cache.unreadHigh > 0){
        window.__ANYD_DESKTOP__.notify(
          `AnyD 新品雷达 · 发现 ${cache.unreadHigh} 条高危预警`,
          cache.activeAlerts.find(a => !NPD.alertStates[a.id] && a.severity === 'high')?.title || '点击查看欧盟 EPREL 未上盘新品动态'
        );
      }
    }

    if(!opt.silent){
      const unl = cache ? cache.diff.records.filter(r => r.status === 'unlaunched').length : 0;
      const lnd = cache ? cache.diff.records.filter(r => r.status === 'landed').length : 0;
      const vrn = cache ? cache.diff.records.filter(r => r.status === 'variant').length : 0;
      const unlPfs = cache ? cache.platforms.filter(p => p.hasUnlaunched) : [];
      const ourG = NPD.rules.ourGroup || 'Haier';
      const highEffRival = unlPfs.filter(p => p.group !== ourG && p.group !== 'other' && (p.eec === 'A' || p.eec === 'B')).length;
      const grpCnt = new Map();
      for(const p of unlPfs){ if(p.group && p.group !== 'other') grpCnt.set(p.group, (grpCnt.get(p.group) || 0) + 1); }
      const topG = [...grpCnt.entries()].sort((a, b) => b[1] - a[1])[0] || null;
      const highAl = cache ? cache.activeAlerts.filter(a => a.severity === 'high').length : 0;
      NPD_UI.lastImportBrief = {
        files: fileNames,
        added: merged.added,
        updated: merged.updated,
        total: merged.records.length,
        unlaunched: unl,
        landed: lnd,
        variant: vrn,
        highEffRival,
        topGroup: topG ? topG[0] : '',
        topGroupCount: topG ? topG[1] : 0,
        highAlerts: highAl,
      };
      toast(`EPREL 导入完成：新增 ${nf0.format(merged.added)} 款，更新 ${nf0.format(merged.updated)} 款（库内 ${nf0.format(merged.records.length)} 款 · 未上盘 ${nf0.format(unl)} · 已在售 ${nf0.format(lnd)}）`);
      if(typeof curActiveTab === 'function' && curActiveTab() === 'npd'){
        requestAnimationFrame(() => renderNpdTab());
      }
    }
    return { added: merged.added, updated: merged.updated, total: merged.records.length };
  };
  try{
    return (!opt.silent && typeof withOperation === 'function')
      ? await withOperation('导入 EPREL 新品数据', ['读取文件', '快速索引备案', '预筛与提取', '匹配 GfK 在售库'], run, {
          timeoutMs: watchdogMs,
          cancellable: true,
          cancelLabel: '取消导入',
          onAbort: () => { if(typeof disposeImportWorker === 'function') disposeImportWorker(); },
        })
      : await run(null);
  }catch(err){
    if(err && err.code === 'OP_TIMEOUT'){
      openEprelAbortModal(err, fileNames);
      return { added: 0, updated: 0, total: NPD.records.length, timedOut: true, aborted: true };
    }
    if(err && err.code === 'OP_CANCELLED'){
      if(!opt.silent) toast('已取消 EPREL 导入，原有数据未变动');
      return { added: 0, updated: 0, total: NPD.records.length, cancelled: true, aborted: true };
    }
    throw err;
  }
}

async function syncEprelFromDesktop(opt){
  opt = opt || {};
  if(!window.__ANYD_DESKTOP__?.eprelFetch){
    throw new Error('直接拉取欧盟 EPREL API 需使用本地 AnyD 桌面版（浏览器版请从 EPREL 官网导出 CSV/JSON 后拖拽导入）');
  }
  if(NPD_UI.syncing) return;
  const startMs = Date.now();
  const watchdogMs = getEprelWatchdogMs();
  if(!opt.nested){
    NPD_UI.syncing = true;
    NPD_UI.syncStartedAt = startMs;
    NPD_UI.syncAbortCtrl = typeof AbortController === 'function' ? new AbortController() : { signal: { aborted: false }, abort(){ this.signal.aborted = true; } };
  }
  const signal = opt.signal || NPD_UI.syncAbortCtrl?.signal;
  const checkSyncAbort = stageName => {
    if(signal && signal.aborted){
      throw signal.reason || Object.assign(new Error(`已取消「${stageName}」`), { code: 'OP_CANCELLED', stageName, elapsedMs: Date.now() - startMs });
    }
    if(Date.now() - startMs >= watchdogMs){
      throw Object.assign(new Error(`在「${stageName}」阶段耗时超过 5 分钟，已自动退出后续步骤`), { code: 'OP_TIMEOUT', stageName, elapsedMs: Date.now() - startMs });
    }
  };
  NPD_UI.syncPct = 8;
  NPD_UI.syncText = '准备连接欧盟 EPREL 官方接口…';
  if(!opt.silent && curActiveTab() === 'npd') renderNpdTab();

  try{
    const G = typeof rsGroups === 'function' ? rsGroups(RULESET) : { list: [] };
    const sel = new Set(NPD.selectedGroups && NPD.selectedGroups.length ? NPD.selectedGroups : G.list.map(g => g.name));
    const brands = [];
    for(const g of G.list){
      if(!sel.has(g.name)) continue;
      // 每个集团取前 3 个核心品牌作为 EPREL 查询词，平衡覆盖率与接口限流
      (g.brands || [g.name]).slice(0, 3).forEach(b => {
        const clean = String(b).replace(/\s*Group\s*/i, '').trim();
        if(clean && !brands.includes(clean)) brands.push(clean);
      });
    }
    const fetched = [];
    for(let i = 0; i < brands.length; i++){
      checkSyncAbort('EPREL API 同步');
      const brand = brands[i];
      NPD_UI.syncPct = Math.round(10 + ((i + 1) / Math.max(1, brands.length)) * 82);
      NPD_UI.syncText = `正在同步 EPREL：${brand}（${i + 1}/${brands.length}）…`;
      const progEl = $('#npdSyncProg');
      if(progEl) progEl.textContent = NPD_UI.syncText;
      const barEl = $('#npdSyncBar');
      if(barEl) barEl.style.width = NPD_UI.syncPct + '%';

      const res = await window.__ANYD_DESKTOP__.eprelFetch({ supplierOrTrademark: brand, limit: 50, page: 1 });
      checkSyncAbort('EPREL API 同步');
      const parsed = AnyDNpd.parseEprelPayload(res, { ruleset: RULESET, source: 'eprel-api' });
      fetched.push(...parsed.records);
    }
    checkSyncAbort('合并与匹配 GfK');
    const base = NPD.records.every(r => r.source === 'demo') ? [] : NPD.records;
    const merged = typeof AnyDNpd.mergeEprelRecordsAsync === 'function'
      ? await AnyDNpd.mergeEprelRecordsAsync(base, fetched, RULESET, NPD.ignoredModels, { signal })
      : AnyDNpd.mergeEprelRecords(base, fetched, RULESET, NPD.ignoredModels);
    const staging = await computeNpdCacheAsync({ recordsOverride: merged.records, commitStatuses: true, fromSync: true, signal });
    checkSyncAbort('合并与匹配 GfK');
    NPD.records = merged.records;
    if(staging) NPD.prevStatuses = staging.nextStatuses;
    NPD.lastSyncAt = new Date().toISOString();
    NPD.syncSource = `EPREL 官方 API 增量同步（${brands.length} 品牌）`;
    NPD_CACHE = staging ? staging.cache : null;
    updateNpdBadge();
    saveNpd();
    if(!opt.silent) toast(`EPREL 同步完成：新增 ${merged.added} 款，更新 ${merged.updated} 款`);
    return merged;
  }catch(err){
    if(opt.nested) throw err;
    if(err && err.code === 'OP_TIMEOUT'){ openEprelAbortModal(err, 'EPREL 官方 API 同步'); return { aborted: true, timedOut: true }; }
    if(err && err.code === 'OP_CANCELLED'){ if(!opt.silent) toast('已取消 EPREL API 同步，原有数据未变动'); return { aborted: true, cancelled: true }; }
    throw err;
  }finally{
    if(!opt.nested){
      NPD_UI.syncing = false;
      NPD_UI.syncPct = 0;
      NPD_UI.syncText = '';
      NPD_UI.syncAbortCtrl = null;
      if(curActiveTab() === 'npd') renderNpdTab();
    }
  }
}

/* ============================== 关注竞品网站抓取、粘贴摘取与全量「刷新」 ============================== */

function setNpdProgress(pct, text){
  NPD_UI.syncPct = pct;
  NPD_UI.syncText = text;
  const progEl = $('#npdSyncProg');
  if(progEl) progEl.textContent = text;
  const barEl = $('#npdSyncBar');
  if(barEl) barEl.style.width = pct + '%';
}

/* 从任意 HTML / 文本或模型数组摘取并自动过滤 GfK 数据库已有型号，未上盘款跨源入池 */
function ingestSiteContent(site, htmlOrModels, opt){
  opt = opt || {};
  const nowIso = new Date().toISOString();
  let extracted = [];
  let method = 'direct';
  if(Array.isArray(htmlOrModels)){
    extracted = AnyDNpd.parseEprelPayload(htmlOrModels, { ruleset: RULESET, source: 'web:' + (site.name || '关注网站') }).records.map(r => Object.assign(r, {
      sourceType: site.siteType || 'custom',
      sources: [site.siteType || 'custom'],
      sourceSiteId: site.id || '',
      sourceSiteName: site.name || '',
      sourceUrl: r.sourceUrl || site.url || '',
    }));
  }else{
    const ext = AnyDNpd.extractModelsFromHtml(String(htmlOrModels || ''), site, RULESET);
    extracted = ext.records;
    method = ext.method;
  }

  // 与当前 GfK 数据库实时对撞，统计「库中无相同型号（unlaunched）」与「已在库（landed/variant）」
  const check = AnyDNpd.diffEprelAgainstGfk(extracted, DS, RULESET, {});
  const novel = check.records.filter(r => r.status === 'unlaunched');
  const inDbCount = check.records.length - novel.length;

  let added = 0, updated = 0;
  if(novel.length){
    if(!opt.skipUndo) npdPushUndo(`摘取关注网站：${site.name}`);
    const merged = AnyDNpd.mergeEprelRecords(NPD.records, novel, RULESET, NPD.ignoredModels);
    NPD.records = merged.records;
    added = merged.added;
    updated = merged.updated;
  }

  site.lastCheckedAt = nowIso;
  site.lastStatus = extracted.length ? 'ok' : 'empty';
  site.lastError = '';
  site.lastSummary = extracted.length
    ? `抓获 ${extracted.length} 款 · 库中无同款 ${novel.length} 款（新入池 ${added} / 跨源补全 ${updated}）· 已在库 ${inDbCount} 款`
    : '未识别到符合冰箱型号特征的条目（可尝试勾选/粘贴完整产品列表区域或填写高级型号正则）';
  NPD.lastSyncAt = nowIso;
  NPD.syncSource = `关注网站 · ${site.name}`;
  saveNpd();
  NPD_CACHE = null;
  computeNpdCache({ commitStatuses: true, notifyDesktop: !opt.silent, fromSync: true });
  return { total: extracted.length, novel: novel.length, inDb: inDbCount, added, updated, method, novelModels: novel.map(r => r.model) };
}

function probeAgentBrowserStatus(force){
  if(!window.__ANYD_DESKTOP__?.agentBrowserStatus) return Promise.resolve({ available: false, version: '', installCmd: 'npm install -g agent-browser && agent-browser install' });
  if(!force && NPD_UI.abStatus) return Promise.resolve(NPD_UI.abStatus);
  return window.__ANYD_DESKTOP__.agentBrowserStatus(!!force).then(st => {
    NPD_UI.abStatus = st;
    if(curActiveTab() === 'npd' && NPD_UI.subtab === 'sites') renderNpdTab();
    return st;
  }).catch(() => ({ available: false, version: '', installCmd: 'npm install -g agent-browser && agent-browser install' }));
}

function copyAgentBrowserPrompt(targetSites){
  const list = (targetSites || (NPD.watchSites || []).filter(s => s.enabled !== false && s.url));
  if(!list.length){ toast('请先启用至少 1 个关注网站'); return; }
  const txt = AnyDNpd.buildAgentBrowserPrompt(list);
  if(navigator.clipboard?.writeText){
    navigator.clipboard.writeText(txt).then(() => toast(`已复制「智小能 × agent-browser」抓取指令（覆盖 ${list.length} 个关注站点），直接粘贴给智小能即可自动抓取并写回新品池`)).catch(() => toast('复制失败，请检查剪贴板权限'));
  }
}

async function crawlWatchSite(site, opt){
  opt = opt || {};
  if(!window.__ANYD_DESKTOP__?.fetchSiteHtml && !window.__ANYD_DESKTOP__?.agentBrowserFetch){
    openPasteSiteModal(site);
    return { mode: 'paste' };
  }
  const nowIso = new Date().toISOString();
  const engine = opt.engine || NPD.crawlEngine || 'auto';
  try{
    let res = null;
    const abSt = engine !== 'builtin' ? await probeAgentBrowserStatus(false) : { available: false };
    const wantAb = (engine === 'agent-browser') || (engine === 'auto' && abSt.available);

    if(wantAb && window.__ANYD_DESKTOP__?.agentBrowserFetch){
      try{
        res = await window.__ANYD_DESKTOP__.agentBrowserFetch(site.url);
      }catch(abErr){
        if(engine === 'agent-browser') throw abErr;
        res = null; // auto 模式下回退内置双模
      }
    }
    if(!res){
      res = await window.__ANYD_DESKTOP__.fetchSiteHtml(site.url, { allowRender: true });
    }

    if(res.blocked){
      site.lastCheckedAt = nowIso;
      site.lastStatus = 'blocked';
      site.lastError = res.reason || '遇到人机验证或访问限制，请改用「粘贴源码/快照摘取」';
      site.lastSummary = '';
      saveNpd();
      if(!opt.silent) toast(`「${site.name}」${site.lastError}`);
      return { blocked: true, reason: site.lastError };
    }

    // agent-browser 返回双份 DOM HTML + 紧凑无障碍快照，合并交给三层摘取器提取
    const combinedPayload = res.snapshot
      ? `${res.html || ''}\n<!-- AGENT_BROWSER_SNAPSHOT -->\n${res.snapshot}`
      : (res.html || '');
    const stat = ingestSiteContent(site, combinedPayload, { silent: opt.silent, skipUndo: opt.skipUndo });
    const modeTag = res.mode === 'agent-browser' ? 'agent-browser' : (res.mode === 'render' ? 'SPA渲染' : 'HTTP');
    site.lastSummary = `[${modeTag}] ` + site.lastSummary;
    saveNpd();
    if(!opt.silent){
      toast(`「${site.name}」[${modeTag}] 刷新完成：库中无同款 ${stat.novel} 款（新入池 ${stat.added}，跨源补全 ${stat.updated}）`);
    }
    return stat;
  }catch(e){
    site.lastCheckedAt = nowIso;
    site.lastStatus = 'error';
    site.lastError = e?.message || '抓取失败';
    site.lastSummary = '';
    saveNpd();
    if(!opt.silent) toast(`「${site.name}」抓取失败：${site.lastError}`);
    return { error: site.lastError };
  }
}

/* 顶部「刷新」主按钮：一键顺序巡检已启用关注网站 + EPREL 同步（若已配 Key）+ 全量 GfK 重对撞；支持仅重试失败站点 */
async function refreshAllNpdSources(opt){
  opt=opt||{};
  if(NPD_UI.syncing) return;
  const isDesk = !!window.__ANYD_DESKTOP__?.fetchSiteHtml;
  const allEnabled = (NPD.watchSites || []).filter(s => s.enabled && s.url);
  const enabledSites = opt.onlyFailed && Array.isArray(NPD_UI.lastFailedSiteIds) && NPD_UI.lastFailedSiteIds.length
    ? allEnabled.filter(s => NPD_UI.lastFailedSiteIds.includes(s.id))
    : allEnabled;

  if(!isDesk){
    NPD_CACHE = null;
    const cache = computeNpdCache({ commitStatuses: true });
    renderNpdTab();
    const unlaunchedCnt = cache ? cache.diff.records.filter(r => r.status === 'unlaunched').length : 0;
    toast(`已重新与 GfK 数据库对撞：未上盘新品 ${unlaunchedCnt} 款，活跃预警 ${cache ? cache.activeAlerts.length : 0} 条（自动联网抓站请用桌面版，浏览器版可在「关注网站」一键粘贴源码）`, {
      action: enabledSites.length ? { label: '去关注网站', fn: () => { NPD_UI.subtab = 'sites'; renderNpdTab(); } } : undefined,
    });
    return;
  }

  const startMs = Date.now();
  const watchdogMs = getEprelWatchdogMs();
  const abortCtrl = typeof AbortController === 'function' ? new AbortController() : { signal: { aborted: false }, abort(){ this.signal.aborted = true; } };
  const checkRefreshAbort = stageName => {
    if(abortCtrl.signal.aborted){
      throw abortCtrl.signal.reason || Object.assign(new Error(`已取消「${stageName}」`), { code: 'OP_CANCELLED', stageName, elapsedMs: Date.now() - startMs });
    }
    if(Date.now() - startMs >= watchdogMs){
      throw Object.assign(new Error(`在「${stageName}」阶段耗时超过 5 分钟，已自动退出后续步骤`), { code: 'OP_TIMEOUT', stageName, elapsedMs: Date.now() - startMs });
    }
  };
  NPD_UI.syncing = true;
  NPD_UI.syncStartedAt = startMs;
  NPD_UI.syncAbortCtrl = abortCtrl;
  NPD_UI.syncPct = 5;
  NPD_UI.syncText = opt.onlyFailed ? `正在重试 ${enabledSites.length} 个失败站点…` : '启动全量巡检（关注网站 + EPREL + GfK 对撞）…';
  renderNpdTab();

  let totalAdded = 0, totalUpdated = 0, blockedCnt = 0, siteOk = 0;
  const failedIds = [];
  try{
    const hasEprelKey = !opt.onlyFailed && window.__ANYD_DESKTOP__.eprelHasKey ? await window.__ANYD_DESKTOP__.eprelHasKey().catch(() => false) : false;
    const totalSteps = enabledSites.length + (hasEprelKey ? 1 : 0) + 1;
    let step = 0;

    if(enabledSites.length) npdPushUndo(opt.onlyFailed ? '重试失败关注网站' : '全量刷新关注网站');
    for(const site of enabledSites){
      checkRefreshAbort('巡检关注网站');
      step++;
      setNpdProgress(Math.round((step / totalSteps) * 85), `正在巡检关注站点 (${step}/${enabledSites.length})：${site.name}…`);
      const r = await crawlWatchSite(site, { silent: true, skipUndo: true });
      checkRefreshAbort('巡检关注网站');
      if(r.blocked){ blockedCnt++; failedIds.push(site.id); }
      else if(r.error){ failedIds.push(site.id); }
      else{ siteOk++; totalAdded += (r.added || 0); totalUpdated += (r.updated || 0); }
    }
    NPD_UI.lastFailedSiteIds = failedIds;

    if(hasEprelKey){
      checkSyncLoop: {
        checkRefreshAbort('EPREL 官方 API 同步');
        step++;
        setNpdProgress(Math.round((step / totalSteps) * 90), '正在同步欧盟 EPREL 官方 API…');
        try{
          const er = await syncEprelFromDesktop({ silent: true, nested: true, signal: abortCtrl.signal });
          if(er){ totalAdded += (er.added || 0); totalUpdated += (er.updated || 0); }
        }catch(e){
          if(e && (e.code === 'OP_TIMEOUT' || e.code === 'OP_CANCELLED')) throw e;
          break checkSyncLoop;
        }
      }
    }

    checkRefreshAbort('匹配 GfK 在售库');
    setNpdProgress(98, '正在与当前 GfK 数据库重新三级对撞并更新预警…');
    const staging = await computeNpdCacheAsync({ commitStatuses: true, notifyDesktop: true, fromSync: true, signal: abortCtrl.signal });
    checkRefreshAbort('匹配 GfK 在售库');
    const cache = staging && staging.cache ? staging.cache : staging;
    if(staging && staging.cache){ NPD.prevStatuses = staging.nextStatuses; NPD_CACHE = staging.cache; updateNpdBadge(); }
    NPD.lastSyncAt = new Date().toISOString();
    NPD.syncSource = `${opt.onlyFailed ? '失败重试' : '全量刷新'}（${siteOk}/${enabledSites.length} 站点${hasEprelKey ? ' + EPREL' : ''}）`;
    saveNpd();
    toast(`刷新完成：新入池 ${totalAdded} 款，跨源补全 ${totalUpdated} 款${failedIds.length ? `（${failedIds.length} 站失败/受限）` : ''}，活跃预警 ${cache ? cache.activeAlerts.length : 0} 条`,
      failedIds.length ? { ms: 7000, action: { label: `重试 ${failedIds.length} 个失败站`, fn: () => refreshAllNpdSources({ onlyFailed: true }) } } : undefined);
  }catch(err){
    if(err && err.code === 'OP_TIMEOUT'){ openEprelAbortModal(err, '全量巡检刷新'); }
    else if(err && err.code === 'OP_CANCELLED'){ toast('已取消巡检刷新，后续步骤已停止'); }
    else throw err;
  }finally{
    NPD_UI.syncing = false;
    NPD_UI.syncPct = 0;
    NPD_UI.syncText = '';
    NPD_UI.syncAbortCtrl = null;
    if(curActiveTab() === 'npd') renderNpdTab();
  }
}

function ignoreNpdModel(model){
  const mk = AnyDNpd.normModelKey(model);
  if(!mk) return;
  npdPushUndo(`剔除误抓型号 ${model}`);
  if(!Array.isArray(NPD.ignoredModels)) NPD.ignoredModels = [];
  if(!NPD.ignoredModels.includes(mk)) NPD.ignoredModels.push(mk);
  NPD.records = (NPD.records || []).filter(r => AnyDNpd.normModelKey(r.model) !== mk);
  saveNpd();
  NPD_CACHE = null;
  renderNpdTab();
  toast(`已剔除「${model}」并在后续刷新中自动忽略（可用 ⌘/Ctrl+Z 撤销）`);
}

function openPasteSiteModal(site){
  const box = $('#modalBody'), shell = $('#modal .modal-box');
  if(!box || !shell) return;
  closePop();
  disposeCharts(box);
  shell.classList.remove('cmdk-box', 'card-sheet', 'lu-cal-sheet', 'lu-photo-sheet');
  shell.classList.add('xl');
  box.innerHTML = '';

  const ta = h('textarea', {
    rows: 11,
    placeholder: '支持以下 3 种内容直接粘贴：\n1) agent-browser snapshot -c 的紧凑无障碍树输出（含 [ref=e12] / @e12）\n2) 浏览器「查看网页源代码」复制的 HTML（自动解析 JSON-LD / 商品属性）\n3) 页面 Ctrl/⌘+A 全选复制的文字列表\n系统会自动剔除 GfK 数据库中已存在的型号，仅将新品入池并跨源合并！',
    style: 'width:100%;padding:10px;border-radius:var(--r-md);border:1px solid var(--border-2);background:var(--surface-2);color:var(--ink);font-family:var(--font-mono);font-size:12px;resize:vertical',
  });
  const previewEl = h('div', { class: 'note', style: 'min-height:20px' }, '');

  box.append(
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;padding-right:28px' },
      h('div', null,
        h('h2', { style: 'margin:0;font-size:var(--fs-lg)' }, `粘贴源码 / agent-browser 快照摘取：${site.name}`),
        h('p', { class: 'note', style: 'margin:3px 0 0' }, '兼容 HTML、页面文本及 agent-browser snapshot -c 无障碍树，离线即刻对撞 GfK 数据库')),
      site.url ? h('a', { href: site.url, target: '_blank', rel: 'noopener noreferrer', class: 'btn sm' }, '外链打开该网站 ↗') : null),
    ta,
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;flex-wrap:wrap' },
      previewEl,
      h('div', { style: 'display:flex;gap:8px' },
        h('button', {
          type: 'button', class: 'btn sm',
          onclick: () => {
            const ext = AnyDNpd.extractModelsFromHtml(ta.value, site, RULESET);
            const diff = AnyDNpd.diffEprelAgainstGfk(ext.records, DS, RULESET, {});
            const nov = diff.records.filter(r => r.status === 'unlaunched');
            previewEl.textContent = `预检（${ext.method}）：识别 ${ext.records.length} 款，其中库中无同款 ${nov.length} 款（${nov.slice(0, 5).map(r => r.model).join('、') || '无'}）`;
          },
        }, '预检识别效果'),
        h('button', {
          type: 'button', class: 'btn sm primary',
          onclick: () => {
            if(!ta.value.trim()){ toast('请先粘贴网页 HTML 或文本内容'); return; }
            const stat = ingestSiteContent(site, ta.value);
            closeModal();
            renderNpdTab();
            toast(`已从「${site.name}」摘取 ${stat.total} 款，库中无同款 ${stat.novel} 款（新入池 ${stat.added} / 跨源补全 ${stat.updated}）`);
          },
        }, '自动摘取未上盘新品并入池'))));
  showModalBox();
}

/* ============================== 送入对阵预演（EPREL 虚拟卡，不污染真实 GfK 销量） ============================== */

function pushVirtualToLineup(payload){
  if(typeof LINEUPS === 'undefined' || !LINEUPS.length){
    if(typeof loadLineups === 'function') loadLineups();
  }
  let target = LINEUPS.find(l => l.id === LINEUP_ACTIVE) || LINEUPS[0];
  if(!target){
    target = { id: 'lu_' + uid(), name: '新品卡位模拟对阵', items: [], axisMode: 'fb_segg', ladder: 'standard', createdAt: new Date().toISOString() };
    LINEUPS.push(target);
    LINEUP_ACTIVE = target.id;
  }
  const key = payload.model;
  if(target.items.some(it => (it.members || []).includes(key) || (it.virtual && it.virtual.model === key))){
    toast(`「${key}」已在对阵阵容「${target.name}」中`);
    setTab('lineup');
    return;
  }
  target.items.push({
    id: 'it_' + uid(),
    members: [key],
    name: payload.name || key,
    virtual: {
      model: key,
      brand: payload.brand || payload.group || 'EPREL',
      group: payload.group || 'other',
      seg: payload.seg || 'Combi60',
      segg: payload.segg || 'BM',
      fb: payload.fb || 'FS',
      asp: payload.asp || 699,
      vol: payload.vol || null,
      eec: payload.eec || '',
      width: payload.widthMm || null,
      height: payload.heightMm || null,
      depth: payload.depthMm || null,
      noise: payload.noise || null,
      kwh: payload.kwh || null,
      eprelId: payload.eprelId || '',
      badge: payload.badge || 'EPREL 未上盘',
    },
  });
  if(typeof saveLineups === 'function') saveLineups();
  if(typeof markTabsDirty === 'function') markTabsDirty(['lineup']);
  toast(`已将「${key}」以虚拟卡形式加入对阵「${target.name}」（不计入真实销量）`, {
    action: { label: '去对阵查看', fn: () => setTab('lineup') },
  });
}

/* ============================== 辅助新品定义状态初始化 ============================== */

function ensureDraft(cache){
  const rows = (cache && cache.matrix && cache.matrix.rows) || [];
  if(!NPD_UI.defSeg && rows.length){
    NPD_UI.defSeg = rows[0].seg;
    NPD_UI.defBand = rows[0].band;
  }else if(!NPD_UI.defSeg){
    NPD_UI.defSeg = 'Combi60';
    NPD_UI.defBand = '600-700';
  }
  if(!NPD_UI.draft){
    const spec = AnyDNpd.composeSpecTargets(DS, RULESET, cache.diff, {
      seg: NPD_UI.defSeg, band: NPD_UI.defBand,
    });
    const t = spec.tiers[NPD_UI.defTier] || spec.tiers.mainstream;
    NPD_UI.draft = {
      name: `${NPD.rules.ourGroup || 'Haier'} ${spec.seg} ${t.eec}级新品草案`,
      seg: spec.seg,
      fb: spec.fb,
      band: spec.band,
      market: NPD_UI.defMarket,
      ourGroup: NPD.rules.ourGroup || 'Haier',
      brand: NPD.rules.ourGroup || 'Haier',
      eec: t.eec,
      kwh: t.kwh,
      noise: t.noise,
      vol: t.vol,
      widthMm: t.widthMm,
      heightMm: t.heightMm,
      depthMm: t.depthMm,
      targetAsp: t.targetAsp,
      benchmarkModel: '',
      notes: '',
    };
  }
  return NPD_UI.draft;
}

function jumpToDefinerFor(opts){
  const cache = NPD_CACHE || computeNpdCache();
  NPD_UI.subtab = 'definer';
  if(opts.seg) NPD_UI.defSeg = opts.seg;
  if(opts.band) NPD_UI.defBand = opts.band;
  const spec = AnyDNpd.composeSpecTargets(DS, RULESET, cache.diff, {
    seg: NPD_UI.defSeg, band: NPD_UI.defBand, fb: opts.fb,
  });
  const t = spec.tiers[opts.tier || 'flagship'] || spec.tiers.mainstream;
  NPD_UI.defTier = opts.tier || 'flagship';
  NPD_UI.editingConceptId = null;
  NPD_UI.draft = {
    name: opts.benchmark ? `对标 ${opts.benchmark.group} ${opts.benchmark.model} 补位新品` : `${NPD.rules.ourGroup || 'Haier'} ${spec.seg} ${opts.eec || t.eec}级规划新品`,
    seg: spec.seg,
    fb: opts.fb || spec.fb,
    band: spec.band,
    market: NPD_UI.defMarket,
    ourGroup: NPD.rules.ourGroup || 'Haier',
    brand: NPD.rules.ourGroup || 'Haier',
    eec: opts.eec || (opts.benchmark && opts.benchmark.eec) || t.eec,
    kwh: (opts.benchmark && opts.benchmark.kwh) ? Math.max(85, opts.benchmark.kwh - 5) : t.kwh,
    noise: (opts.benchmark && opts.benchmark.noise) ? Math.max(30, opts.benchmark.noise - 1) : t.noise,
    vol: (opts.benchmark && opts.benchmark.vol) ? opts.benchmark.vol + 8 : t.vol,
    widthMm: (opts.benchmark && opts.benchmark.widthMm) || t.widthMm,
    heightMm: (opts.benchmark && opts.benchmark.heightMm) || t.heightMm,
    depthMm: (opts.benchmark && opts.benchmark.depthMm) || t.depthMm,
    targetAsp: t.targetAsp,
    benchmarkModel: opts.benchmark ? `${opts.benchmark.group} ${opts.benchmark.model}` : '',
    notes: opts.notes || (opts.benchmark ? `针对 ${opts.benchmark.group} EPREL 备案未上盘款 ${opts.benchmark.model}（${opts.benchmark.eec || '—'}级/${opts.benchmark.vol || '—'}L/${opts.benchmark.noise || '—'}dB）发起快速对标卡位。` : ''),
  };
  renderNpdTab();
}

/* ============================== 导出能力（Excel / CSV / PPTX / 智小能摘要） ============================== */

async function exportNpdCatalog(format, rows){
  const headers = ['状态', '集团', '品牌', '型号', '推断分类', '置信度', '安装方式', '能效', '年耗电(kWh)', '容积(L)', '噪音(dB)', '高×宽×深(mm)', '备案/上市日', 'EPREL编号', 'GfK对撞参考'];
  const mat = [headers, ...rows.map(r => [
    r.status === 'unlaunched' ? '未上盘新品' : r.status === 'variant' ? '系列变体' : '已登陆在售',
    r.group, r.brand, r.model, r.seg, r.segConfidence || '', r.fb, r.eec || '',
    r.kwh ?? '', r.vol ?? '', r.noise ?? '',
    r.heightMm && r.widthMm ? `${r.heightMm}×${r.widthMm}×${r.depthMm || ''}` : '',
    r.marketDate || '', r.eprelId || '',
    r.gfkMatch ? `${r.gfkMatch.model} (${r.gfkMatch.u}台/€${r.gfkMatch.asp || '—'})` : '',
  ])];
  const stamp = new Date().toISOString().slice(0, 10);
  if(format === 'csv'){
    const blob = new Blob(['\uFEFF' + csvOf(mat)], { type: 'text/csv;charset=utf-8' });
    await exportOut('csv', `AnyD_EPREL未上盘新品台账_${stamp}.csv`, blob, '新品布局');
  }else{
    if(typeof ensureXLSX === 'function') await ensureXLSX();
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(mat);
    ws['!cols'] = headers.map((_, i) => ({ wch: i === 3 || i === 14 ? 22 : i === 11 ? 16 : 12 }));
    XLSX.utils.book_append_sheet(wb, ws, 'EPREL未上盘台账');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    await exportOut('xlsx', `AnyD_EPREL未上盘新品台账_${stamp}.xlsx`, new Blob([buf], { type: XLSX_TYPE }), '新品布局');
  }
}

async function exportNpdConceptPptx(concept, cache){
  if(!window.AnyDPPT || typeof AnyDPPT.buildNpdConceptPptxBlob !== 'function'){
    toast('当前版本缺少 PPTX 导出引擎'); return;
  }
  const spec = AnyDNpd.composeSpecTargets(DS, RULESET, cache.diff, { seg: concept.seg, band: concept.band, fb: concept.fb });
  const evalRes = AnyDNpd.scoreConcept(concept, DS, RULESET, cache.diff);
  const mCell = (cache.matrix.rows || []).find(r => r.seg === concept.seg && r.band === concept.band) || null;
  const out = AnyDPPT.buildNpdConceptPptxBlob(concept, {
    spec, evalRes, mCell,
    appVer: AnyDVersion.app,
    dataPeriod: DS ? `${ymText(ymOfA(DS.baseA))} – ${ymText(ymOfA(DS.baseA + DS.span - 1))}` : '',
    syncSource: NPD.syncSource || 'EPREL 备案库',
  });
  await exportOut('pptx', `${safeName(concept.name || '新品立项草案')}_立项卡.pptx`, out.blob, '新品布局');
}

async function exportNpdPortfolioPptx(){
  if(!window.AnyDPPT || typeof AnyDPPT.buildNpdPortfolioPptxBlob !== 'function'){
    toast('当前版本缺少新品组合立项 PPT 引擎'); return null;
  }
  const cache = NPD_CACHE || computeNpdCache();
  if(!cache){ toast('暂无新品数据'); return null; }
  const dataPeriod = DS ? `${ymText(ymOfA(DS.baseA))} – ${ymText(ymOfA(DS.baseA + DS.span - 1))}` : '';
  const concepts = (NPD.concepts || []).map(concept => {
    const spec = AnyDNpd.composeSpecTargets(DS, RULESET, cache.diff, { seg: concept.seg, band: concept.band, fb: concept.fb });
    const evalRes = AnyDNpd.scoreConcept(concept, DS, RULESET, cache.diff);
    const mCell = (cache.matrix.rows || []).find(r => r.seg === concept.seg && r.band === concept.band) || null;
    return { concept, ctx: { spec, evalRes, mCell, appVer: AnyDVersion.app, dataPeriod, syncSource: NPD.syncSource || 'EU EPREL × GfK' } };
  });
  const topCells = (cache.matrix.rows || []).slice().sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 6);
  const out = AnyDPPT.buildNpdPortfolioPptxBlob({
    title: '欧洲新品布局雷达与立项组合汇报',
    dataPeriod,
    syncSource: NPD.syncSource || 'EU EPREL × GfK',
    unlaunchedCount: (cache.diff.records || []).filter(r => r.status === 'unlaunched').length,
    alerts: cache.activeAlerts || [],
    topCells,
    concepts,
    appVer: AnyDVersion.app,
  });
  return exportOut('pptx', `AnyD_新品布局立项组合_${new Date().toISOString().slice(0, 10)}.pptx`, out.blob, '新品布局');
}

function copyConceptBriefForAi(concept, cache){
  const evalRes = AnyDNpd.scoreConcept(concept, DS, RULESET, cache.diff);
  const txt = [
    `【AnyD 新品布局 · 立项草案摘要】`,
    `方案名称：${concept.name}`,
    `目标定位：${concept.market === 'ALL' ? '欧洲全市场' : concept.market} · ${concept.seg} (${concept.fb}) · 价位带 ${concept.band || '主流'} · 目标均价 €${concept.targetAsp} (PI ${evalRes.priceIndex})`,
    `核心规格：能效 ${concept.eec} 级 / 年耗电 ${concept.kwh} kWh / 噪音 ${concept.noise} dB / 容积 ${concept.vol} L / 尺寸 ${concept.heightMm}×${concept.widthMm}×${concept.depthMm} mm`,
    `竞争力评分：${evalRes.total}/100（${evalRes.dims.map(d => `${d.label} ${d.score}`).join(' · ')}）`,
    `结论：${evalRes.verdict}`,
    `直接对撞 EPREL 未上盘竞品：${evalRes.eprelRivals.map(r => `${r.group} ${r.model}(${r.eec}级/${r.vol}L/${r.noise}dB)`).join('；') || '暂无'}`,
    `直接对撞 GfK 畅销款：${evalRes.gfkRivals.map(r => `${r.group} ${r.model}(€${r.asp}/${nf0.format(r.u)}台)`).join('；') || '暂无'}`,
    concept.notes ? `企划备注：${concept.notes}` : '',
    `请基于以上欧盟 EPREL 竞品情报与 GfK 零售定位，输出完整的差异化卖点、BOM 优先级与上市节奏建议。`,
  ].filter(Boolean).join('\n');
  if(navigator.clipboard?.writeText){
    navigator.clipboard.writeText(txt).then(() => toast('已复制新品企划上下文，可直接粘贴给智小能深化')).catch(() => toast('复制失败，请手动选中'));
  }
}

/* ============================== 数据接入与预警规则弹窗 ============================== */

function openNpdConfigModal(){
  const box = $('#modalBody'), shell = $('#modal .modal-box');
  if(!box || !shell) return;
  closePop();
  disposeCharts(box);
  shell.classList.remove('cmdk-box', 'card-sheet', 'lu-cal-sheet', 'lu-photo-sheet');
  shell.classList.add('xl');

  const isDesk = !!window.__ANYD_DESKTOP__?.isDesktop;
  const G = typeof rsGroups === 'function' ? rsGroups(RULESET) : { list: [] };
  const grpNames = G.list.map(g => g.name);

  box.innerHTML = '';
  const head = h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;padding-right:28px' },
    h('div', null,
      h('h2', { style: 'margin:0;font-size:var(--fs-lg)' }, 'EU EPREL 数据接入与主动盯盘规则'),
      h('p', { class: 'note', style: 'margin:3px 0 0' }, '支持欧盟官网导出 CSV/JSON/XLSX 免密钥导入，或桌面端配置免费 Public API Key 直连增量同步')),
    h('a', {
      href: 'https://eprel.ec.europa.eu/screen/product/refrigeratingappliances2019',
      target: '_blank', rel: 'noopener noreferrer', class: 'btn sm',
    }, '打开 EPREL 官网检索页 ↗'));
  box.append(head);

  // 1. 官网导出文件拖拽导入（零 API Key）
  const fileInp = h('input', { type: 'file', multiple: true, accept: '.csv,.json,.xlsx,.xls,.txt', hidden: true });
  fileInp.onchange = async () => {
    if(!fileInp.files?.length) return;
    try{
      const res = await importEprelFiles(fileInp.files);
      if(res && !res.cancelled && !$('#modal').hidden) closeModal();
    }catch(e){ toast('导入失败：' + e.message); }
  };
  const dz = h('div', {
    class: 'npd-dropzone',
    onclick: () => fileInp.click(),
    ondragover: e => { e.preventDefault(); dz.classList.add('over'); },
    ondragleave: () => dz.classList.remove('over'),
    ondrop: async e => {
      e.preventDefault(); dz.classList.remove('over');
      if(e.dataTransfer?.files?.length){
        try{
          const res = await importEprelFiles(e.dataTransfer.files);
          if(res && !res.cancelled && !$('#modal').hidden) closeModal();
        }catch(err){ toast('导入失败：' + err.message); }
      }
    },
  },
    h('div', { style: 'font-weight:650;color:var(--ink);margin-bottom:4px' }, '拖拽或点击导入 EPREL 官网导出文件（CSV / JSON / XLSX · 免 API Key）'),
    h('div', { class: 'note' }, '在欧盟 EPREL 冰箱页筛选品牌后点击 Download selected models，即可直接拖入自动去重并与 GfK 对撞'));

  const secImport = h('section', { class: 'npd-cfg-sec' },
    h('h3', null, '通道 A · 官网导出文件导入（全平台可用）',
      h('span', { style: 'display:flex;gap:6px' },
        h('button', {
          type: 'button', class: 'btn sm',
          onclick: () => {
            npdPushUndo('载入 60 款演示备案包');
            NPD.records = AnyDNpd.sampleEprelRecords(DS, RULESET);
            NPD.syncSource = '内置欧盟 EPREL 演示库（60 款）';
            NPD.lastSyncAt = new Date().toISOString();
            saveNpd(); NPD_CACHE = null; closeModal(); renderNpdTab();
            toast('已载入 60 款欧盟 EPREL 演示备案数据');
          },
        }, '载入演示备案包'),
        h('button', {
          type: 'button', class: 'btn sm',
          onclick: () => {
            if(!confirm('清空当前已导入的 EPREL 备案记录？（立项草案和规则会保留）')) return;
            npdPushUndo('清空 EPREL 备案库');
            NPD.records = []; NPD.prevStatuses = {}; NPD.syncSource = ''; NPD.lastSyncAt = null;
            saveNpd(); NPD_CACHE = null; closeModal(); renderNpdTab();
            toast('已清空 EPREL 备案库');
          },
        }, '清空备案库'))),
    fileInp, dz);
  box.append(secImport);

  // 2. 桌面端官方 Public API 增量直连
  const keyBadge = h('span', { class: 'npd-tag' }, isDesk ? '检测密钥状态…' : '需使用本地桌面端');
  const keyInp = h('input', { type: 'password', placeholder: '粘贴欧盟 EPREL x-api-key（仅保存在本机私密目录，不写入工作文件夹）', style: 'flex:1;padding:6px 10px;border-radius:var(--r-sm);border:1px solid var(--border-2);background:var(--surface);color:var(--ink);font-family:var(--font-mono);font-size:12px' });
  const btnSaveKey = h('button', {
    type: 'button', class: 'btn sm primary', disabled: !isDesk,
    onclick: async () => {
      const k = keyInp.value.trim();
      if(!k){ toast('请输入有效的 EPREL x-api-key'); return; }
      try{
        await window.__ANYD_DESKTOP__.eprelSaveKey(k);
        keyInp.value = '';
        keyBadge.textContent = '已配置本机密钥 ✓';
        toast('EPREL API Key 已安全保存到本机私密目录');
      }catch(e){ toast('保存密钥失败：' + e.message); }
    },
  }, '保存密钥');
  const btnClearKey = h('button', {
    type: 'button', class: 'btn sm', disabled: !isDesk,
    onclick: async () => {
      try{
        await window.__ANYD_DESKTOP__.eprelClearKey();
        keyBadge.textContent = '未配置密钥';
        toast('已清除本机 EPREL API Key');
      }catch(e){ toast('清除失败：' + e.message); }
    },
  }, '清除');
  const btnSyncNow = h('button', {
    type: 'button', class: 'btn sm primary', disabled: !isDesk,
    onclick: async () => {
      try{
        await syncEprelFromDesktop();
        closeModal();
      }catch(e){ toast('同步失败：' + e.message); }
    },
  }, '立即增量同步所选集团');

  const grpChecks = h('div', { class: 'npd-chk-grid' }, ...grpNames.map(g => {
    const cb = h('input', {
      type: 'checkbox', checked: NPD.selectedGroups.includes(g),
      onchange: () => {
        if(cb.checked){ if(!NPD.selectedGroups.includes(g)) NPD.selectedGroups.push(g); }
        else NPD.selectedGroups = NPD.selectedGroups.filter(x => x !== g);
        saveNpd();
      },
    });
    return h('label', null, cb, g);
  }));

  const autoCb = h('input', { type: 'checkbox', checked: !!NPD.autoSync24h, onchange: () => { NPD.autoSync24h = autoCb.checked; saveNpd(); } });
  const notifCb = h('input', { type: 'checkbox', checked: !!NPD.desktopNotify, onchange: () => { NPD.desktopNotify = notifCb.checked; saveNpd(); } });

  const secApi = h('section', { class: 'npd-cfg-sec' },
    h('h3', null, h('span', null, '通道 B · 欧盟 EPREL Public API 直连同步（桌面端免 CORS） ', keyBadge),
      h('a', { href: 'https://eprel.ec.europa.eu/screen/common/apis', target: '_blank', rel: 'noopener noreferrer', class: 'btn sm ghost' }, '免费申请 API Key ↗')),
    h('div', { style: 'display:flex;gap:8px;align-items:center' }, keyInp, btnSaveKey, btnClearKey),
    h('div', { class: 'note' }, '勾选参与盯盘拉取的重点集团（同步跟随口径「集团对照」）：'),
    grpChecks,
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:4px' },
      h('div', { class: 'npd-chk-grid' },
        h('label', null, autoCb, '桌面端启动距上次超 24h 自动静默巡检'),
        h('label', null, notifCb, '发现新高危预警 / 已登陆新品时弹系统通知')),
      btnSyncNow),
    NPD_UI.syncing ? h('div', null,
      h('div', { id: 'npdSyncProg', class: 'note', style: 'margin-bottom:4px' }, NPD_UI.syncText),
      h('div', { class: 'npd-progress' }, h('i', { id: 'npdSyncBar', style: `width:${NPD_UI.syncPct}%` }))) : null);
  box.append(secApi);

  if(isDesk && window.__ANYD_DESKTOP__.eprelHasKey){
    window.__ANYD_DESKTOP__.eprelHasKey().then(has => {
      keyBadge.textContent = has ? '已配置本机密钥 ✓' : '未配置密钥';
    }).catch(() => { keyBadge.textContent = '状态未知'; });
  }

  // 3. 5 类主动盯盘规则阈值配置
  const rOurSel = h('select', {
    onchange: () => { NPD.rules.ourGroup = rOurSel.value; saveNpd(); NPD_CACHE = null; },
  }, ...grpNames.map(g => h('option', { value: g, selected: (NPD.rules.ourGroup || 'Haier') === g }, g)));
  const rQuietInp = h('input', {
    type: 'number', min: 28, max: 44, value: NPD.rules.quietMaxDb || 35,
    style: 'width:76px;padding:4px 8px;border-radius:6px;border:1px solid var(--border-2);background:var(--surface);font-family:var(--font-mono)',
    onchange: () => { NPD.rules.quietMaxDb = Math.max(28, Math.min(44, Number(rQuietInp.value) || 35)); saveNpd(); NPD_CACHE = null; },
  });
  const rBurstInp = h('input', {
    type: 'number', min: 2, max: 10, value: NPD.rules.burstThreshold || 3,
    style: 'width:76px;padding:4px 8px;border-radius:6px;border:1px solid var(--border-2);background:var(--surface);font-family:var(--font-mono)',
    onchange: () => { NPD.rules.burstThreshold = Math.max(2, Math.min(10, Number(rBurstInp.value) || 3)); saveNpd(); NPD_CACHE = null; },
  });

  const ruleNames = [
    ['high_eff_raid', '高能效（A/B级）或超静音突袭'],
    ['spec_breakthrough', '同宽段容积 P90 / 能耗 P10 标杆突破'],
    ['burst_wave', '单集团单品类密集换代潮'],
    ['defense_gap', '我方防御空白（在售+备案双缺口）'],
    ['newly_landed', '盯盘型号在 GfK 首次登陆转化'],
    ['web_first_seen', '竞品官网/电商首发上新（库中无同款）'],
  ];
  const ruleChks = h('div', { class: 'npd-chk-grid' }, ...ruleNames.map(([k, label]) => {
    const cb = h('input', {
      type: 'checkbox', checked: NPD.rules.enabled[k] !== false,
      onchange: () => { NPD.rules.enabled[k] = cb.checked; saveNpd(); NPD_CACHE = null; },
    });
    return h('label', null, cb, label);
  }));

  const secRules = h('section', { class: 'npd-cfg-sec', style: 'margin-bottom:0' },
    h('h3', null, '主动盯盘规则引擎设置',
      h('button', {
        type: 'button', class: 'btn sm',
        onclick: () => {
          NPD.rules = JSON.parse(JSON.stringify(AnyDNpd.DEFAULT_RULES));
          NPD.alertStates = {};
          saveNpd(); NPD_CACHE = null; closeModal(); renderNpdTab();
          toast('已恢复默认盯盘规则与全部预警状态');
        },
      }, '恢复默认规则')),
    h('div', { style: 'display:flex;align-items:center;gap:16px;flex-wrap:wrap;font-size:var(--fs-xs)' },
      h('label', { style: 'display:inline-flex;align-items:center;gap:6px' }, '我方参照集团：', rOurSel),
      h('label', { style: 'display:inline-flex;align-items:center;gap:6px' }, '超静音触发线 (≤ dB)：', rQuietInp),
      h('label', { style: 'display:inline-flex;align-items:center;gap:6px' }, '换代潮平台阈值 (≥ 个)：', rBurstInp)),
    ruleChks,
    h('div', { style: 'display:flex;justify-content:flex-end;margin-top:4px' },
      h('button', { type: 'button', class: 'btn sm primary', onclick: () => { closeModal(); renderNpdTab(); } }, '应用并刷新雷达')));
  box.append(secRules);

  showModalBox();
}

/* ============================== 子页签 1：盯盘雷达 & 预警流 ============================== */

function renderNpdRadarPane(rootEl, cache){
  const diff = cache.diff;
  const unlaunchedCount = diff.records.filter(r => r.status === 'unlaunched').length;
  const variantCount = diff.records.filter(r => r.status === 'variant').length;
  const landedCount = diff.records.filter(r => r.status === 'landed').length;
  const unlaunchedPlatforms = cache.platforms.filter(p => p.hasUnlaunched);
  const highEffPlatforms = unlaunchedPlatforms.filter(p => p.eec === 'A' || p.eec === 'B').length;
  const leadMed = diff.overallLead.median != null ? `${diff.overallLead.median} 月` : '—';

  const yearTagText = NPD_UI.years && NPD_UI.years.length
    ? NPD_UI.years.slice().sort((a, b) => b - a).map(y => y ? `${y}` : '无日期').join('+') + ' 年'
    : '全库年份';

  // 顶部 5 格精密 KPI（预警数字节点保留引用以便原地更新，不销毁图表）
  const kpiAlertTag = h('span', { class: 'npd-tag' }, `高危 ${cache.activeAlerts.filter(a => a.severity === 'high').length}`);
  const kpiUnreadVal = h('div', { class: 'npd-kpi-v' }, nf0.format(cache.unreadAll));
  const kpiActiveBold = h('b', null, String(cache.activeAlerts.length));
  const kpis = h('div', { class: 'npd-kpis' },
    h('div', { class: 'npd-kpi is-accent', onclick: () => { NPD_UI.subtab = 'catalog'; NPD_UI.catStatus = 'ALL'; renderNpdTab(); } },
      h('div', { class: 'npd-kpi-l' }, 'EPREL 备案总量', h('span', { class: 'npd-tag' }, yearTagText)),
      h('div', { class: 'npd-kpi-v' }, nf0.format(diff.records.length)),
      h('div', { class: 'npd-kpi-s' }, '系列变体 ', h('b', null, String(variantCount)), ' · 已在售 ', h('b', null, String(landedCount)))),
    h('div', { class: 'npd-kpi is-accent', onclick: () => { NPD_UI.subtab = 'catalog'; NPD_UI.catStatus = 'unlaunched'; renderNpdTab(); } },
      h('div', { class: 'npd-kpi-l' }, '库中未出现新品', h('span', { class: 'npd-tag' }, '未上盘')),
      h('div', { class: 'npd-kpi-v' }, nf0.format(unlaunchedCount)),
      h('div', { class: 'npd-kpi-s' }, '占全部备案 ', h('b', null, diff.records.length ? Math.round(unlaunchedCount / diff.records.length * 100) + '%' : '0%'))),
    h('div', { class: 'npd-kpi', onclick: () => { NPD_UI.subtab = 'catalog'; NPD_UI.viewMode = 'platform'; NPD_UI.catStatus = 'unlaunched'; renderNpdTab(); } },
      h('div', { class: 'npd-kpi-l' }, '聚类全新平台族', h('span', { class: 'npd-tag' }, '去重衍生')),
      h('div', { class: 'npd-kpi-v' }, nf0.format(unlaunchedPlatforms.length)),
      h('div', { class: 'npd-kpi-s' }, '其中 A/B 级高能效 ', h('b', null, String(highEffPlatforms)), ' 平台')),
    h('div', { class: 'npd-kpi is-warn' },
      h('div', { class: 'npd-kpi-l' }, '主动盯盘预警', kpiAlertTag),
      kpiUnreadVal,
      h('div', { class: 'npd-kpi-s' }, '待确认未读 / 总活跃 ', kpiActiveBold)),
    h('div', { class: 'npd-kpi is-up' },
      h('div', { class: 'npd-kpi-l' }, '备案 → 上盘前置期', h('span', { class: 'npd-tag' }, '中位数')),
      h('div', { class: 'npd-kpi-v' }, leadMed),
      h('div', { class: 'npd-kpi-s' }, '基于 ', h('b', null, String(diff.overallLead.count)), ' 款已登陆机型实测')));
  rootEl.append(kpis);

  // 主体左右布局：左侧主动盯盘预警流（全原地局部更新，零闪烁），右侧 2 张 ECharts 图
  const filterPills = h('div', { class: 'npd-alert-filters' });
  const alertList = h('div', { class: 'npd-alerts' });

  const syncAlertMetrics = () => {
    cache.activeAlerts = cache.alerts.filter(a => NPD.alertStates[a.id] !== 'dismissed');
    cache.unreadHigh = cache.activeAlerts.filter(a => !NPD.alertStates[a.id] && a.severity === 'high').length;
    cache.unreadAll = cache.activeAlerts.filter(a => !NPD.alertStates[a.id]).length;
    kpiAlertTag.textContent = `高危 ${cache.activeAlerts.filter(a => a.severity === 'high').length}`;
    kpiUnreadVal.textContent = nf0.format(cache.unreadAll);
    kpiActiveBold.textContent = String(cache.activeAlerts.length);
    updateNpdBadge();
    const tbCnt = $('#npdView .npd-subtab.on .npd-subtab-cnt');
    if(tbCnt) tbCnt.textContent = String(cache.unreadAll || cache.activeAlerts.length);
  };

  const redrawAlerts = () => {
    const keepScroll = alertList.scrollTop || 0;
    const filteredAlerts = cache.activeAlerts.filter(a => {
      if(NPD_UI.alertFilter === 'starred') return NPD.alertStates[a.id] === 'starred';
      if(NPD_UI.alertFilter !== 'all') return a.severity === NPD_UI.alertFilter;
      return true;
    });
    filterPills.replaceChildren(
      ...[
        ['all', `全部 (${cache.activeAlerts.length})`],
        ['high', `高危 (${cache.activeAlerts.filter(a => a.severity === 'high').length})`],
        ['medium', `中危 (${cache.activeAlerts.filter(a => a.severity === 'medium').length})`],
        ['info', `提示 (${cache.activeAlerts.filter(a => a.severity === 'info').length})`],
        ['starred', `★ 星标 (${cache.activeAlerts.filter(a => NPD.alertStates[a.id] === 'starred').length})`],
      ].map(([k, lb]) => h('button', {
        type: 'button', class: 'npd-pill' + (NPD_UI.alertFilter === k ? ' on' : ''),
        onclick: () => { NPD_UI.alertFilter = k; redrawAlerts(); },
      }, lb)));

    alertList.innerHTML = '';
    if(!filteredAlerts.length){
      alertList.append(h('div', { class: 'note', style: 'padding:28px;text-align:center' }, '当前筛选下无待处理预警。可点击右上角「接入 / 规则」调整盯盘阈值或导入最新 EPREL 数据。'));
      return;
    }
    const maxShow = Math.max(60, NPD_UI.alertLimit || 60);
    const shownAlerts = filteredAlerts.slice(0, maxShow);
    shownAlerts.forEach(a => {
      const st = NPD.alertStates[a.id] || '';
      const sevTxt = a.severity === 'high' ? '高危' : a.severity === 'medium' ? '中危' : '提示';
      const firstModel = a.models && a.models[0];
      const card = h('article', { class: `npd-alert sev-${a.severity}` + (st === 'read' ? ' is-read' : '') },
        h('div', { class: 'npd-alert-top' },
          h('div', { class: 'npd-alert-tags' },
            h('span', { class: 'npd-sev ' + a.severity }, sevTxt),
            h('span', { class: 'npd-tag' }, a.ruleLabel),
            a.group ? h('span', { class: 'npd-tag' }, a.group) : null,
            a.seg ? h('span', { class: 'npd-tag' }, a.seg) : null),
          h('span', { class: 'npd-alert-date' }, a.date || '')),
        h('div', { class: 'npd-alert-title' }, a.title),
        h('div', { class: 'npd-alert-detail' }, a.detail),
        h('div', { class: 'npd-alert-foot' },
          h('div', { class: 'npd-alert-acts' },
            h('button', {
              type: 'button', class: 'btn sm primary',
              onclick: () => {
                NPD.alertStates[a.id] = st === 'starred' ? 'starred' : 'read';
                saveNpd(); syncAlertMetrics();
                if(a.rule === 'burst_wave' || a.rule === 'newly_landed' || a.rule === 'web_first_seen'){
                  NPD_UI.subtab = 'catalog';
                  NPD_UI.catGroup = a.group || 'ALL';
                  NPD_UI.catSeg = a.rule === 'web_first_seen' ? 'ALL' : (a.seg || 'ALL');
                  NPD_UI.catStatus = a.rule === 'newly_landed' ? 'landed' : 'unlaunched';
                  if(a.rule === 'web_first_seen') NPD_UI.catSource = 'ALL';
                  renderNpdTab();
                }else{
                  const bench = firstModel ? cache.diff.records.find(r => r.model === firstModel) : null;
                  jumpToDefinerFor({ seg: a.seg, fb: a.fb, eec: a.eec, benchmark: bench, tier: 'flagship' });
                }
              },
            }, a.actionLabel || '去应对'),
            (firstModel && typeof openModelDrawer === 'function') ? h('button', {
              type: 'button', class: 'btn sm ghost',
              title: `查看代表型号 ${firstModel} 全息详情`,
              onclick: () => {
                const ep = cache.diff.records.find(r => r.model === firstModel);
                openModelDrawer(firstModel, { eprelRec: ep });
              },
            }, '全息') : null,
            (a.seg || a.band) ? h('button', {
              type: 'button', class: 'btn sm ghost',
              title: '跳转到分析页查看该细分/价位带走势',
              onclick: () => { if(typeof navigateWithContext === 'function') navigateWithContext('explore', { seg: a.seg, priceBand: a.band, x: 'T_M' }); },
            }, '分析趋势 ↗') : null,
            h('button', {
              type: 'button', class: 'btn sm ghost',
              title: '跳转到产品对阵页对照在售阵容',
              onclick: () => { if(typeof navigateWithContext === 'function') navigateWithContext('lineup', { market: NPD_UI.defMarket !== 'ALL' ? NPD_UI.defMarket : undefined }); },
            }, '对阵对照 ↗'),
            h('button', {
              type: 'button', class: 'btn sm ghost',
              onclick: () => {
                NPD.alertStates[a.id] = st === 'starred' ? 'read' : 'starred';
                saveNpd(); syncAlertMetrics(); redrawAlerts();
              },
            }, st === 'starred' ? '★ 已星标' : '☆ 星标'),
            st !== 'read' ? h('button', {
              type: 'button', class: 'btn sm ghost',
              onclick: () => { NPD.alertStates[a.id] = 'read'; saveNpd(); syncAlertMetrics(); redrawAlerts(); },
            }, '标已读') : null,
            h('button', {
              type: 'button', class: 'btn sm ghost',
              onclick: () => {
                npdPushUndo('忽略预警');
                NPD.alertStates[a.id] = 'dismissed';
                saveNpd(); syncAlertMetrics(); redrawAlerts();
              },
            }, '忽略'))));
      alertList.append(card);
    });
    if(filteredAlerts.length > shownAlerts.length){
      const remain = filteredAlerts.length - shownAlerts.length;
      alertList.append(h('button', {
        type: 'button', class: 'btn sm', style: 'margin:8px auto 4px;display:block',
        onclick: () => { NPD_UI.alertLimit = maxShow + 60; redrawAlerts(); },
      }, `加载更多预警（剩余 ${nf0.format(remain)} 条）`));
    }
    alertList.scrollTop = keepScroll;
  };
  redrawAlerts();

  const leftPanel = h('section', { class: 'npd-panel' },
    h('div', { class: 'npd-panel-h' },
      h('h2', null, '主动盯盘预警流', h('span', { class: 'npd-tag' }, `参照：${NPD.rules.ourGroup || 'Haier'}`)),
      h('button', {
        type: 'button', class: 'btn sm ghost',
        onclick: () => {
          cache.activeAlerts.forEach(a => { if(!NPD.alertStates[a.id]) NPD.alertStates[a.id] = 'read'; });
          saveNpd(); syncAlertMetrics(); redrawAlerts(); toast('已全部标为已读');
        },
      }, '全部已读')),
    filterPills,
    alertList);

  const chGroupBox = h('div', { class: 'npd-chart-box' });
  const chLeadBox = h('div', { class: 'npd-chart-box' });
  const rightCol = h('div', { class: 'npd-charts-col' },
    h('section', { class: 'npd-panel' },
      h('div', { class: 'npd-panel-h' },
        h('h3', null, '主要集团未上盘新平台 × 能效结构'),
        h('span', { class: 'note' }, '按硬件平台去重，点击柱子直钻新品池')),
      chGroupBox),
    h('section', { class: 'npd-panel' },
      h('div', { class: 'npd-panel-h' },
        h('h3', null, '各集团「EPREL 备案 → GfK 上盘」前置周期'),
        h('span', { class: 'note' }, '单位：月（用于预判未上盘新品落地窗口）')),
      chLeadBox));

  rootEl.append(h('div', { class: 'npd-radar-grid' }, leftPanel, rightCol));

  // 下方全宽双栏高级可视化：帕累托前沿散点图 + EPREL 备案脉冲趋势（切换维度原地 setOption 平滑过渡）
  const chFrontierBox = h('div', { class: 'npd-adv-chart' });
  const chPulseBox = h('div', { class: 'npd-adv-chart' });
  const frontierTitleEl = h('h3', null, `容积 × ${NPD_UI.frontierY === 'noise' ? '噪音 dB' : '年耗电 kWh'} 帕累托前沿`, h('span', { class: 'npd-tag' }, '硬件标杆'));
  const pulseTitleEl = h('h3', null, `EPREL 备案脉冲趋势（${NPD_UI.pulseGran === 'quarter' ? '按季' : '按月'}）`, h('span', { class: 'npd-tag' }, yearTagText));
  const segBtn = (label, active, onClick) => h('button', { type: 'button', class: 'npd-pill' + (active ? ' on' : ''), onclick: onClick }, label);

  const btnFrKwh = segBtn('耗电 kWh', NPD_UI.frontierY === 'kwh', () => { NPD_UI.frontierY = 'kwh'; updateFrontierInPlace(); });
  const btnFrNoise = segBtn('噪音 dB', NPD_UI.frontierY === 'noise', () => { NPD_UI.frontierY = 'noise'; updateFrontierInPlace(); });
  const btnFrScope = segBtn(NPD_UI.frontierScope === 'unlaunched' ? '仅未上盘' : '全量备案', true, () => {
    NPD_UI.frontierScope = NPD_UI.frontierScope === 'unlaunched' ? 'all' : 'unlaunched';
    updateFrontierInPlace();
  });
  const frontierBandSel = h('select', {
    'aria-label': '宽度段筛选',
    onchange: e => { NPD_UI.frontierBand = e.target.value; updateFrontierInPlace(); },
  }, ...[['ALL', '全宽度段'], ['≤55cm', '≤55cm'], ['60cm', '60cm'], ['70cm', '70cm'], ['83cm', '83cm'], ['90cm+', '90cm+']].map(([v, lb]) => h('option', { value: v, selected: NPD_UI.frontierBand === v }, lb)));

  const updateFrontierInPlace = () => {
    btnFrKwh.classList.toggle('on', NPD_UI.frontierY === 'kwh');
    btnFrNoise.classList.toggle('on', NPD_UI.frontierY === 'noise');
    btnFrScope.textContent = NPD_UI.frontierScope === 'unlaunched' ? '仅未上盘' : '全量备案';
    frontierTitleEl.replaceChildren(`容积 × ${NPD_UI.frontierY === 'noise' ? '噪音 dB' : '年耗电 kWh'} 帕累托前沿`, h('span', { class: 'npd-tag' }, '硬件标杆'));
    renderNpdParetoFrontierChart(chFrontierBox, NPD_UI.frontierScope === 'all' ? cache.platforms : unlaunchedPlatforms, NPD.rules.ourGroup || 'Haier', NPD_CHART_REFS.frontier);
  };

  const frontierPanel = h('section', { class: 'npd-panel' },
    h('div', { class: 'npd-panel-h' },
      h('div', null,
        frontierTitleEl,
        h('p', { class: 'npd-panel-sub' }, '越靠右下角越强（大容量 + 低能耗/低噪音），虚线连出行业帕累托最优前沿；点击散点直接对标定义')),
      h('div', { class: 'npd-adv-ctrls' }, btnFrKwh, btnFrNoise, frontierBandSel, btnFrScope)),
    chFrontierBox);

  const btnPuMonth = segBtn('按月', NPD_UI.pulseGran === 'month', () => { NPD_UI.pulseGran = 'month'; updatePulseInPlace(); });
  const btnPuQuarter = segBtn('按季', NPD_UI.pulseGran === 'quarter', () => { NPD_UI.pulseGran = 'quarter'; updatePulseInPlace(); });
  const btnPuGroup = segBtn('按集团', NPD_UI.pulseBy === 'group', () => { NPD_UI.pulseBy = 'group'; updatePulseInPlace(); });
  const btnPuEec = segBtn('按能效', NPD_UI.pulseBy === 'eec', () => { NPD_UI.pulseBy = 'eec'; updatePulseInPlace(); });

  const updatePulseInPlace = () => {
    btnPuMonth.classList.toggle('on', NPD_UI.pulseGran === 'month');
    btnPuQuarter.classList.toggle('on', NPD_UI.pulseGran === 'quarter');
    btnPuGroup.classList.toggle('on', NPD_UI.pulseBy === 'group');
    btnPuEec.classList.toggle('on', NPD_UI.pulseBy === 'eec');
    pulseTitleEl.replaceChildren(`EPREL 备案脉冲趋势（${NPD_UI.pulseGran === 'quarter' ? '按季' : '按月'}）`, h('span', { class: 'npd-tag' }, yearTagText));
    renderNpdPulseChart(chPulseBox, diff.records, NPD_CHART_REFS.pulse);
  };

  const pulsePanel = h('section', { class: 'npd-panel' },
    h('div', { class: 'npd-panel-h' },
      h('div', null,
        pulseTitleEl,
        h('p', { class: 'npd-panel-sub' }, '识别竞品集中备案波峰与高能效渗透节奏，点击柱段可直钻对应新品池')),
      h('div', { class: 'npd-adv-ctrls' }, btnPuMonth, btnPuQuarter, btnPuGroup, btnPuEec)),
    chPulseBox);

  rootEl.append(h('div', { class: 'npd-adv-grid' }, frontierPanel, pulsePanel));

  // 渲染 4 张 ECharts 图
  requestAnimationFrame(() => {
    renderGroupEecChart(chGroupBox, unlaunchedPlatforms);
    renderLeadTimeChart(chLeadBox, diff.leadStats);
    renderNpdParetoFrontierChart(chFrontierBox, NPD_UI.frontierScope === 'all' ? cache.platforms : unlaunchedPlatforms, NPD.rules.ourGroup || 'Haier');
    renderNpdPulseChart(chPulseBox, diff.records);
  });
}

function npdWidthBand(wCm){
  if(!Number.isFinite(wCm) || wCm <= 0) return '60cm';
  if(wCm < 57) return '≤55cm';
  if(wCm <= 63) return '60cm';
  if(wCm <= 75) return '70cm';
  if(wCm <= 86) return '83cm';
  return '90cm+';
}

function renderNpdParetoFrontierChart(el, platforms, ourGroup, existingChart){
  if(!el || typeof echarts === 'undefined') return;
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  const yField = NPD_UI.frontierY === 'noise' ? 'noise' : 'kwh';
  const yUnit = yField === 'noise' ? 'dB' : 'kWh';
  const band = NPD_UI.frontierBand || 'ALL';

  const valid = (platforms || []).filter(p => {
    if(!Number.isFinite(p.vol) || p.vol <= 0 || !Number.isFinite(p[yField]) || p[yField] <= 0) return false;
    if(band !== 'ALL' && npdWidthBand(p.widthCm) !== band) return false;
    return true;
  });

  const reuse = existingChart && !existingChart.isDisposed?.();
  const ch = reuse ? existingChart : echarts.init(el);
  if(!reuse){ NPD_CHARTS.push(ch); NPD_CHART_REFS.frontier = ch; }
  if(!valid.length){
    ch.setOption({ title: { text: '当前宽度段/年份暂无完整容积与参数样本', left: 'center', top: 'middle', textStyle: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 12, fontWeight: 500 } } }, true);
    return;
  }

  // 计算帕累托最优前沿（容积尽可能大、能耗/噪音尽可能低）
  const sortedDesc = valid.slice().sort((a, b) => (b.vol - a.vol) || (a[yField] - b[yField]));
  const frontier = [];
  let bestY = Infinity;
  for(const p of sortedDesc){
    if(p[yField] < bestY){
      bestY = p[yField];
      frontier.push(p);
    }
  }
  frontier.sort((a, b) => a.vol - b.vol);
  const frontierIds = new Set(frontier.map(p => p.platformId));

  // 大库时控制渲染点数上限（保留全部前沿点 + 我方集团 + 其余均匀采样至 450 点），保证丝滑交互
  let pts = valid;
  if(valid.length > 450){
    const keep = [], rest = [];
    for(const p of valid){
      if(frontierIds.has(p.platformId) || p.group === ourGroup) keep.push(p);
      else rest.push(p);
    }
    const step = Math.max(1, Math.ceil(rest.length / Math.max(1, 450 - keep.length)));
    for(let i = 0; i < rest.length; i += step) keep.push(rest[i]);
    pts = keep;
  }

  const palette = ['#0150ff', '#e3642f', '#0d9488', '#d99100', '#d86996', '#0b7a35', '#5242b3', '#d63e3e', '#0099c2'];
  const grpCntMap = new Map();
  for(let i = 0; i < pts.length; i++){
    const g = pts[i].group || 'other';
    grpCntMap.set(g, (grpCntMap.get(g) || 0) + 1);
  }
  const groups = [...grpCntMap.keys()].sort((a, b) => (b === ourGroup) - (a === ourGroup) || (grpCntMap.get(b) - grpCntMap.get(a)));
  const topGroups = groups.slice(0, 8);
  const grpColor = g => {
    if(g === ourGroup) return dark ? '#38d9f5' : '#0150ff';
    const idx = topGroups.indexOf(g);
    return idx >= 0 ? palette[(idx + 1) % palette.length] : (dark ? '#5d6980' : '#94a3b8');
  };

  const series = topGroups.map(g => {
    const isOur = g === ourGroup;
    const items = pts.filter(p => (p.group || 'other') === g).map(p => ({
      value: [p.vol, p[yField]],
      _p: p,
      symbolSize: isOur ? Math.min(20, 11 + p.count * 1.2) : (frontierIds.has(p.platformId) ? 12 : Math.min(16, 7 + p.count)),
    }));
    return {
      name: isOur ? `${g}（我方）` : g,
      type: 'scatter',
      symbol: isOur ? 'diamond' : 'circle',
      z: isOur ? 8 : 4,
      itemStyle: {
        color: grpColor(g),
        opacity: isOur ? 0.96 : 0.78,
        borderColor: isOur ? (dark ? '#ffffff' : '#0b1526') : (dark ? '#0f1522' : '#ffffff'),
        borderWidth: isOur ? 1.8 : 1,
      },
      emphasis: { scale: 1.35 },
      data: items,
    };
  });

  if(frontier.length >= 2){
    series.push({
      name: '帕累托前沿',
      type: 'line',
      z: 6,
      smooth: false,
      symbol: 'emptyCircle',
      symbolSize: 7,
      lineStyle: { color: dark ? '#34d399' : '#0a7a3e', width: 2, type: 'dashed' },
      itemStyle: { color: dark ? '#34d399' : '#0a7a3e' },
      data: frontier.map(p => ({ value: [p.vol, p[yField]], _p: p })),
    });
  }

  ch.setOption({
    animationDuration: 240,
    tooltip: {
      trigger: 'item',
      confine: true,
      formatter: params => {
        const p = params.data && params.data._p;
        if(!p) return '';
        const rep = p.rep || {};
        const isF = frontierIds.has(p.platformId);
        return [
          `<b>${esc(p.group)} · ${esc(rep.model || '')}</b>${isF ? ' <span style="color:#0a7a3e;font-weight:700">★ 前沿标杆</span>' : ''}`,
          `品类：${esc(p.seg || '—')} (${esc(p.fb || 'FS')}) · 能效 ${esc(p.eec || '—')}`,
          `容积：<b>${p.vol} L</b> · 耗电：<b>${p.kwh ?? '—'} kWh</b> · 噪音：<b>${p.noise ?? '—'} dB</b>`,
          `尺寸：${p.heightMm || '—'}×${p.widthMm || '—'}×${p.depthMm || '—'} mm · 同平台 ${p.count} 款`,
          `<span style="color:#60728a">点击直接送入「辅助新品定义」对标</span>`,
        ].join('<br/>');
      },
    },
    legend: { type: 'plain', top: 0, left: 6, right: 6, itemGap: 10, itemWidth: 14, itemHeight: 10, textStyle: { color: dark ? '#b4c2d8' : '#33455e', fontSize: 11 } },
    grid: { left: 16, right: 20, top: 74, bottom: 38, containLabel: true },
    xAxis: {
      type: 'value', name: '总容积 (L)', nameLocation: 'middle', nameGap: 24, scale: true,
      nameTextStyle: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 11 },
      axisLabel: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 11 },
      splitLine: { lineStyle: { color: dark ? '#1f2a3f' : '#e1e9f3', type: 'dashed' } },
    },
    yAxis: {
      type: 'value', name: yUnit, nameGap: 12, scale: true,
      nameTextStyle: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 11, align: 'left' },
      axisLabel: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 11 },
      splitLine: { lineStyle: { color: dark ? '#1f2a3f' : '#e1e9f3', type: 'dashed' } },
    },
    series,
  }, true);

  if(!reuse){
    ch.on('click', params => {
      const p = params.data && params.data._p;
      if(!p || !p.rep) return;
      jumpToDefinerFor({ seg: p.seg, fb: p.fb, eec: p.eec, benchmark: p.rep, tier: 'flagship' });
    });
  }
}

function renderNpdPulseChart(el, records, existingChart){
  if(!el || typeof echarts === 'undefined') return;
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  const gran = NPD_UI.pulseGran === 'quarter' ? 'quarter' : 'month';
  const byEec = NPD_UI.pulseBy === 'eec';
  const srcList = records || [];
  const rowKeys = new Array(srcList.length);
  const keySet = new Set();
  const gCounts = byEec ? null : new Map();
  let datedCount = 0;

  for(let i = 0; i < srcList.length; i++){
    const r = srcList[i];
    const d = r.marketDate || '';
    if(d.length < 7 || d.charCodeAt(4) !== 45){ rowKeys[i] = ''; continue; }
    const y = d.slice(0, 4);
    const m = (d.charCodeAt(5) - 48) * 10 + (d.charCodeAt(6) - 48);
    if(!(m >= 1 && m <= 12)){ rowKeys[i] = ''; continue; }
    const bk = gran === 'quarter' ? `${y}-Q${Math.ceil(m / 3)}` : `${y}-${m < 10 ? '0' + m : m}`;
    rowKeys[i] = bk;
    keySet.add(bk);
    datedCount++;
    if(!byEec){
      const g = r.group && r.group !== 'other' ? r.group : '其他';
      gCounts.set(g, (gCounts.get(g) || 0) + 1);
    }
  }

  const reuse = existingChart && !existingChart.isDisposed?.();
  const ch = reuse ? existingChart : echarts.init(el);
  if(!reuse){ NPD_CHARTS.push(ch); NPD_CHART_REFS.pulse = ch; }
  if(!datedCount){
    ch.setOption({ title: { text: '当前筛选下暂无含上市日期的备案记录', left: 'center', top: 'middle', textStyle: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 12, fontWeight: 500 } } }, true);
    return;
  }

  let keys = [...keySet].sort();
  // 月度超过 36 个月时默认保留最近 36 个月，保持视觉清晰
  if(gran === 'month' && keys.length > 36) keys = keys.slice(-36);
  const keyIdx = new Map();
  for(let i = 0; i < keys.length; i++) keyIdx.set(keys[i], i);

  let seriesDefs = [];
  const seriesIdxByKey = new Map();
  if(byEec){
    seriesDefs = [
      { key: 'A', name: 'A 级', color: '#0b8a42' },
      { key: 'B', name: 'B 级', color: '#3da335' },
      { key: 'C', name: 'C 级', color: '#0150ff' },
      { key: 'D+', name: 'D 级及以下', color: dark ? '#5d6980' : '#94a3b8' },
    ];
    seriesIdxByKey.set('A', 0); seriesIdxByKey.set('B', 1); seriesIdxByKey.set('C', 2);
  }else{
    const topG = [...gCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0]);
    const palette = ['#0150ff', '#e3642f', '#0d9488', '#d99100', '#5242b3', '#d86996', '#94a3b8'];
    seriesDefs = topG.map((g, i) => {
      seriesIdxByKey.set(g, i);
      return { key: g, name: g, color: palette[i % palette.length] };
    });
    if(gCounts.size > topG.length){
      seriesDefs.push({ key: '__rest__', name: '其余集团', color: dark ? '#5d6980' : '#cbd5e1' });
    }
  }

  const sCount = seriesDefs.length;
  const fallbackSi = byEec ? 3 : (gCounts.size > seriesIdxByKey.size ? sCount - 1 : -1);
  const buckets = Array.from({ length: sCount }, () => new Array(keys.length).fill(0));
  const totals = new Array(keys.length).fill(0);
  // 单遍 O(N) 累加所有系列，避免 S × N 重复扫描
  for(let i = 0; i < srcList.length; i++){
    const bk = rowKeys[i];
    if(!bk) continue;
    const ki = keyIdx.get(bk);
    if(ki === undefined) continue;
    const r = srcList[i];
    const sk = byEec ? r.eec : (r.group && r.group !== 'other' ? r.group : '其他');
    let si = seriesIdxByKey.get(sk);
    if(si === undefined) si = fallbackSi;
    if(si >= 0){ buckets[si][ki]++; totals[ki]++; }
  }
  const barSeries = seriesDefs.map((sd, si) => ({
    name: sd.name,
    type: 'bar',
    stack: 'pulse',
    barMaxWidth: 22,
    itemStyle: { color: sd.color },
    data: buckets[si],
  }));

  barSeries.push({
    name: '合计趋势',
    type: 'line',
    smooth: 0.25,
    symbol: 'circle',
    symbolSize: 5,
    z: 8,
    lineStyle: { color: dark ? '#38d9f5' : '#0b1526', width: 2 },
    itemStyle: { color: dark ? '#38d9f5' : '#0b1526' },
    markPoint: totals.length >= 3 ? {
      symbolSize: 32,
      symbolOffset: [0, -2],
      label: { fontSize: 10, color: '#fff' },
      itemStyle: { color: dark ? '#f87171' : '#c93333' },
      data: [{ type: 'max', name: '波峰' }],
    } : undefined,
    data: totals,
  });

  ch.setOption({
    animationDuration: 240,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true },
    legend: { type: 'scroll', top: 2, left: 6, right: 6, itemGap: 10, pageButtonGap: 6, pageIconSize: 11, textStyle: { color: dark ? '#b4c2d8' : '#33455e', fontSize: 11 } },
    grid: { left: 14, right: 18, top: 64, bottom: 28, containLabel: true },
    xAxis: {
      type: 'category', data: keys,
      axisLabel: { color: dark ? '#b4c2d8' : '#33455e', fontSize: 10.5 },
      axisLine: { lineStyle: { color: dark ? '#32415c' : '#c4d2e4' } },
    },
    yAxis: {
      type: 'value', minInterval: 1, name: '款数', nameGap: 12,
      max: v => (v.max > 0 ? Math.ceil(v.max * 1.18) : undefined),
      nameTextStyle: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 11, align: 'left' },
      axisLabel: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 11 },
      splitLine: { lineStyle: { color: dark ? '#1f2a3f' : '#e1e9f3', type: 'dashed' } },
    },
    series: barSeries,
  }, true);

  if(!reuse){
    ch.on('click', params => {
      if(!params || params.seriesType !== 'bar') return;
      const sn = params.seriesName;
      NPD_UI.subtab = 'catalog';
      NPD_UI.catStatus = 'ALL';
      if(NPD_UI.pulseBy === 'eec' && ['A 级', 'B 级', 'C 级'].includes(sn)){
        NPD_UI.catEec = sn.charAt(0);
      }else if(NPD_UI.pulseBy !== 'eec' && sn && sn !== '其余集团' && sn !== '其他'){
        NPD_UI.catGroup = sn;
      }
      renderNpdTab();
    });
  }
}

function renderGroupEecChart(el, platforms){
  if(!el || typeof echarts === 'undefined') return;
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  // 单遍 O(P) 统计集团总量与 4 档能效分布，避免 sort/map 中重复 filter
  const gTotals = new Map();
  const gBuckets = new Map();
  for(let i = 0; i < platforms.length; i++){
    const p = platforms[i];
    const g = p.group;
    if(!g || g === 'other') continue;
    gTotals.set(g, (gTotals.get(g) || 0) + 1);
    let b = gBuckets.get(g);
    if(!b){ b = [0, 0, 0, 0]; gBuckets.set(g, b); }
    const e = p.eec;
    b[e === 'A' ? 0 : e === 'B' ? 1 : e === 'C' ? 2 : 3]++;
  }
  const groups = [...gTotals.keys()].sort((a, b) => gTotals.get(b) - gTotals.get(a));
  const eecDefs = [
    { name: 'A 级', color: '#0b8a42' },
    { name: 'B 级', color: '#3da335' },
    { name: 'C 级', color: '#0150ff' },
    { name: 'D 级及以下', color: '#94a3b8' },
  ];
  const ch = echarts.init(el);
  NPD_CHARTS.push(ch);
  ch.setOption({
    animationDuration: 220,
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { type: 'scroll', top: 2, left: 6, right: 6, itemGap: 10, textStyle: { color: dark ? '#b4c2d8' : '#33455e', fontSize: 11 } },
    grid: { left: 12, right: 14, top: 42, bottom: 22, containLabel: true },
    xAxis: {
      type: 'category', data: groups.length ? groups : ['暂无未上盘平台'],
      axisLabel: { color: dark ? '#b4c2d8' : '#33455e', fontSize: 10.5, interval: 0, rotate: groups.length > 7 ? 24 : 0 },
      axisLine: { lineStyle: { color: dark ? '#32415c' : '#c4d2e4' } },
    },
    yAxis: {
      type: 'value', minInterval: 1,
      axisLabel: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 11 },
      splitLine: { lineStyle: { color: dark ? '#1f2a3f' : '#e1e9f3' } },
    },
    series: eecDefs.map((b, bi) => ({
      name: b.name, type: 'bar', stack: 'tot', barMaxWidth: 28,
      itemStyle: { color: b.color, borderRadius: [2, 2, 0, 0] },
      data: groups.map(g => gBuckets.get(g)[bi]),
    })),
  });
  ch.on('click', params => {
    if(!params?.name || !groups.includes(params.name)) return;
    NPD_UI.subtab = 'catalog';
    NPD_UI.catGroup = params.name;
    NPD_UI.catStatus = 'unlaunched';
    renderNpdTab();
  });
}

function renderLeadTimeChart(el, leadStats){
  if(!el || typeof echarts === 'undefined') return;
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  const list = Object.values(leadStats || {}).filter(x => x.count > 0).sort((a, b) => a.median - b.median);
  const ch = echarts.init(el);
  NPD_CHARTS.push(ch);
  ch.setOption({
    animationDuration: 220,
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: params => {
        const p = params[0]; if(!p) return '';
        const item = list[p.dataIndex]; if(!item) return '';
        return `<b>${item.group}</b><br/>中位提前期：${item.median} 个月<br/>均值：${item.avg} 个月（区间 ${item.min}–${item.max} 月 · 样本 ${item.count} 款）`;
      },
    },
    grid: { left: 14, right: 16, top: 38, bottom: 22, containLabel: true },
    xAxis: {
      type: 'category', data: list.length ? list.map(x => x.group) : ['暂无已登陆对照'],
      axisLabel: { color: dark ? '#b4c2d8' : '#33455e', fontSize: 10.5, interval: 0, rotate: list.length > 7 ? 24 : 0 },
      axisLine: { lineStyle: { color: dark ? '#32415c' : '#c4d2e4' } },
    },
    yAxis: {
      type: 'value', name: '月', nameGap: 12,
      max: v => (v.max > 0 ? Math.ceil(v.max * 1.2 * 2) / 2 : undefined),
      nameTextStyle: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 11, align: 'left' },
      axisLabel: { color: dark ? '#7f8fa8' : '#60728a', fontSize: 11 },
      splitLine: { lineStyle: { color: dark ? '#1f2a3f' : '#e1e9f3' } },
    },
    series: [{
      type: 'bar', barMaxWidth: 28,
      itemStyle: { color: dark ? '#38d9f5' : '#0099c2', borderRadius: [5, 5, 0, 0] },
      label: { show: true, position: 'top', color: dark ? '#edf3fc' : '#0b1526', fontSize: 11, formatter: p => `${p.value}m` },
      data: list.map(x => x.median),
    }],
  });
}

/* ============================== 子页签 2：未上盘新品池（虚拟滚动 · 局部筛选排序 · 平台族/单型号双视图） ============================== */

function renderNpdCatalogPane(rootEl, cache){
  const allRecs = cache.diff.records || [];
  const groups = ['ALL', ...cache.diff.groups.filter(g => allRecs.some(r => r.group === g))];
  const segs = ['ALL', ...new Set(allRecs.map(r => r.seg).filter(Boolean))];
  if(!NPD_UI.catSort) NPD_UI.catSort = { k: '', dir: -1 };

  const stLabel = s => s === 'unlaunched' ? '未上盘' : s === 'variant' ? '系列变体' : '已登陆';
  const srcBadges = r => {
    const srcs = Array.isArray(r.sources) && r.sources.length ? r.sources : [r.sourceType || 'eprel'];
    return srcs.map(s => h('span', { class: 'npd-src ' + s }, (AnyDNpd.SOURCE_LABELS && AnyDNpd.SOURCE_LABELS[s]) || s));
  };

  let curFilteredRecs = [];
  let curFilteredPlatforms = [];
  let flatRows = [];
  let lastWinKey = '';
  let scrollRaf = 0;
  const VROW_H = 50, VOVER = 12;

  const panelTag = h('span', { class: 'npd-tag' }, '');
  const btnModePf = h('button', { type: 'button', class: 'npd-subtab', onclick: () => { NPD_UI.viewMode = 'platform'; redrawCatalog(true); } }, '平台族');
  const btnModeMod = h('button', { type: 'button', class: 'npd-subtab', onclick: () => { NPD_UI.viewMode = 'model'; redrawCatalog(true); } }, '明细型号');

  const brandSel = h('select', { onchange: e => { NPD_UI.catBrand = e.target.value; redrawCatalog(true); } });
  const syncBrandOpts = () => {
    const src = NPD_UI.catGroup === 'ALL' ? allRecs : allRecs.filter(r => r.group === NPD_UI.catGroup);
    const brands = ['ALL', ...new Set(src.map(r => r.brand).filter(Boolean))].sort((a, b) => a === 'ALL' ? -1 : (b === 'ALL' ? 1 : a.localeCompare(b)));
    if(!brands.includes(NPD_UI.catBrand)) NPD_UI.catBrand = 'ALL';
    brandSel.innerHTML = '';
    brands.forEach(b => brandSel.append(h('option', { value: b, selected: NPD_UI.catBrand === b }, b === 'ALL' ? '全部品牌' : b)));
  };
  syncBrandOpts();

  const grpBtns = groups.map(g => {
    const btn = h('button', {
      type: 'button', class: 'npd-pill' + (NPD_UI.catGroup === g ? ' on' : ''),
      onclick: () => { NPD_UI.catGroup = g; syncBrandOpts(); redrawCatalog(true); },
    }, g === 'ALL' ? '全集团' : g);
    btn.dataset.g = g;
    return btn;
  });

  const qInp = h('input', {
    type: 'search', value: NPD_UI.catQ, placeholder: '搜索型号 / 品牌 / EPREL 编号…',
    oninput: typeof debounce === 'function'
      ? debounce(e => { NPD_UI.catQ = e.target.value; redrawCatalog(true); }, 120)
      : e => { NPD_UI.catQ = e.target.value; redrawCatalog(true); },
  });

  const mkSel = (val, opts, onChange) => h('select', { onchange: e => { onChange(e.target.value); redrawCatalog(true); } },
    ...opts.map(([v, lb]) => h('option', { value: v, selected: val === v }, lb)));

  const filterBar = h('div', { class: 'npd-filter-bar' },
    h('div', { class: 'npd-grp-pills' }, ...grpBtns),
    brandSel,
    mkSel(NPD_UI.catStatus, [['unlaunched', '仅看未上盘'], ['variant', '系列变体'], ['landed', '已登陆在售'], ['ALL', '全部状态']], v => NPD_UI.catStatus = v),
    mkSel(NPD_UI.catSource, [['ALL', '全部来源'], ['eprel', 'EPREL 官方'], ['brand_site', '品牌官网'], ['retail', '零售电商'], ['custom', '自定义网站'], ['cross', '⚡ 跨源命中']], v => NPD_UI.catSource = v),
    mkSel(NPD_UI.catSeg, segs.map(s => [s, s === 'ALL' ? '全部品类' : s]), v => NPD_UI.catSeg = v),
    mkSel(NPD_UI.catEec, [['ALL', '全能效'], ...AnyDNpd.EEC_ORDER.map(e => [e, `${e} 级`])], v => NPD_UI.catEec = v),
    mkSel(NPD_UI.catFb, [['ALL', 'FS + BI'], ['FS', '独立式 FS'], ['BI', '嵌入式 BI']], v => NPD_UI.catFb = v),
    qInp,
    h('div', { class: 'npd-subtabs' }, btnModePf, btnModeMod),
    h('button', { type: 'button', class: 'btn sm', onclick: () => exportNpdCatalog('xlsx', curFilteredRecs) }, '导出 Excel'),
    h('button', { type: 'button', class: 'btn sm ghost', onclick: () => exportNpdCatalog('csv', curFilteredRecs) }, 'CSV'));

  const sortArrow = k => NPD_UI.catSort.k === k ? (NPD_UI.catSort.dir > 0 ? '▲' : '▼') : '';
  const mkSortTh = (k, label, cls) => {
    const ar = h('span', { class: 'ar' }, sortArrow(k));
    const th = h('th', {
      class: (cls ? cls + ' ' : '') + 'sortable',
      title: `点击按「${label}」排序`,
      onclick: () => {
        if(NPD_UI.catSort.k === k) NPD_UI.catSort.dir = -NPD_UI.catSort.dir;
        else NPD_UI.catSort = { k, dir: k === 'model' ? 1 : -1 };
        redrawCatalog(true);
      },
    }, label, ar);
    th._sortKey = k;
    th._arEl = ar;
    return th;
  };
  const thModel = mkSortTh('model', NPD_UI.viewMode === 'platform' ? '集团 / 平台代表型号' : '集团 / 型号');
  const thKwh = mkSortTh('kwh', '耗电 kWh', 'num');
  const thVol = mkSortTh('vol', '容积 L', 'num');
  const thNoise = mkSortTh('noise', '噪音 dB', 'num');
  const thDate = mkSortTh('date', '备案日');
  const sortThs = [thModel, thKwh, thVol, thNoise, thDate];

  const thead = h('thead', null, h('tr', null,
    thModel,
    h('th', null, '状态'),
    h('th', null, '推断品类'),
    h('th', null, '安装'),
    h('th', null, '能效'),
    thKwh,
    thVol,
    thNoise,
    h('th', null, '高×宽×深 mm'),
    thDate,
    h('th', null, '联动操作')));
  const tbody = h('tbody');
  const tbl = h('table', { class: 'npd-tbl' }, thead, tbody);
  const tblWrap = h('div', { class: 'npd-tbl-wrap' }, tbl);

  const openHolo = r => {
    if(typeof openModelDrawer === 'function') openModelDrawer(r.model, { eprelRec: r });
  };

  const renderRecRow = (r, isSub) => {
    const dimStr = r.heightMm && r.widthMm ? `${r.heightMm}×${r.widthMm}×${r.depthMm || '—'}` : '—';
    const extUrl = r.eprelUrl || r.sourceUrl || '';
    return h('tr', { class: isSub ? 'npd-subrow' : '' },
      h('td', null,
        h('div', { style: 'display:flex;align-items:center;gap:5px;flex-wrap:wrap' },
          isSub ? h('span', { class: 'note' }, '↳') : null,
          h('button', { type: 'button', class: 'npd-model-link mono', title: '点击打开全息详情抽屉', onclick: () => openHolo(r) }, r.model),
          h('span', { class: 'npd-tag' }, `${r.group} · ${r.brand}`),
          ...srcBadges(r),
          r.estAsp ? h('span', { class: 'npd-price-tag', title: '官网/电商零售标价' }, `€${r.estAsp}`) : null,
          r.extractConfidence === '低' ? h('span', { class: 'npd-tag', title: '正文正则摘取（低置信度），可点右侧「剔除」过滤噪声' }, '待核') : null),
        r.sourceSiteName ? h('div', { class: 'note', style: 'margin-top:2px' }, `来源站点：${r.sourceSiteName}${r.specSummary ? ' · ' + r.specSummary.slice(0, 48) : ''}`) : null,
        r.gfkMatch ? h('div', { class: 'note', style: 'margin-top:2px' },
          r.status === 'landed'
            ? `GfK 已在售：首月 ${r.gfkMatch.firstYm} · ${nf0.format(r.gfkMatch.u)} 台${r.gfkMatch.asp ? ` · €${r.gfkMatch.asp}` : ''}${r.leadMonths != null ? ` · 提前 ${r.leadMonths} 月` : ''}`
            : `疑似同系列：${r.gfkMatch.model} (${nf0.format(r.gfkMatch.u)} 台)`) : null),
      h('td', null, h('span', { class: 'npd-st ' + r.status }, stLabel(r.status))),
      h('td', null, h('span', { title: `${r.segReason || ''}（置信度：${r.segConfidence || '中'}）` }, r.seg || '—')),
      h('td', null, h('span', { class: 'npd-tag' }, r.fb)),
      h('td', null, r.eec ? h('span', { class: 'npd-eec ' + r.eec }, r.eec) : '—'),
      h('td', { class: 'num' }, r.kwh != null ? String(r.kwh) : '—'),
      h('td', { class: 'num' }, r.vol != null ? String(r.vol) : '—'),
      h('td', { class: 'num' }, r.noise != null ? String(r.noise) : '—'),
      h('td', { class: 'mono' }, dimStr),
      h('td', { class: 'mono' }, r.marketDate || '—'),
      h('td', null,
        h('div', { style: 'display:flex;gap:4px;flex-wrap:wrap' },
          h('button', { type: 'button', class: 'btn sm', onclick: () => jumpToDefinerFor({ seg: r.seg, fb: r.fb, benchmark: r, tier: 'flagship' }) }, '对标定义'),
          h('button', {
            type: 'button', class: 'btn sm ghost',
            onclick: () => pushVirtualToLineup({
              model: r.model, brand: r.brand, group: r.group, seg: r.seg, segg: r.segg, fb: r.fb,
              asp: r.estAsp || (r.gfkMatch && r.gfkMatch.asp) || 699, vol: r.vol, eec: r.eec,
              widthMm: r.widthMm, heightMm: r.heightMm, depthMm: r.depthMm, noise: r.noise, kwh: r.kwh,
              eprelId: r.eprelId, badge: r.status === 'unlaunched' ? (r.eprelId ? 'EPREL 未上盘' : '官网未上盘') : 'EPREL 变体',
            }),
          }, '入对阵'),
          typeof pushModelToPlanMap === 'function' ? h('button', {
            type: 'button', class: 'btn sm ghost',
            onclick: () => pushModelToPlanMap({
              target: 'lane',
              model: r.model, brand: r.brand || r.group, group: r.group || r.brand,
              eec: r.eec || '', vol: r.vol || null, noise: r.noise || null,
              dims: (r.widthMm && r.heightMm) ? `${r.widthMm}*${r.depthMm || '?'}*${r.heightMm}` : '',
              asp: r.estAsp || (r.gfkMatch && r.gfkMatch.asp) || 0,
              launchYm: r.marketDate ? String(r.marketDate).slice(2, 10).replace(/-/g, '.') : '',
              tag: 'EPREL',
            }),
          }, '入规划') : null,
          extUrl ? h('a', { href: extUrl, target: '_blank', rel: 'noopener noreferrer', class: 'btn sm ghost', title: r.eprelUrl ? '前往欧盟 EPREL 页面' : '前往来源竞品网页' }, '↗') : null,
          h('button', { type: 'button', class: 'btn sm ghost', title: '剔除误抓噪声（后续刷新自动忽略）', onclick: () => ignoreNpdModel(r.model) }, '×'))));
  };

  const renderPlatformRow = p => {
    const rep = p.rep;
    const expanded = NPD_UI.expandedPlatforms.has(p.platformId);
    const dimStr = p.heightMm && p.widthMm ? `${p.heightMm}×${p.widthMm}×${p.depthMm || '—'}` : '—';
    return h('tr', null,
      h('td', null,
        h('div', { style: 'display:flex;align-items:center;gap:6px;flex-wrap:wrap' },
          p.count > 1 ? h('button', {
            type: 'button', class: 'btn sm ghost', style: 'padding:1px 6px;font-family:var(--font-mono)',
            onclick: () => { if(expanded) NPD_UI.expandedPlatforms.delete(p.platformId); else NPD_UI.expandedPlatforms.add(p.platformId); redrawCatalog(false); },
          }, expanded ? `▾ ${p.count}款` : `▸ ${p.count}款`) : null,
          h('button', { type: 'button', class: 'npd-model-link mono', title: '点击打开全息详情抽屉', onclick: () => openHolo(rep) }, rep.model),
          h('span', { class: 'npd-tag' }, `${p.group} · ${p.brandsArr.join('/')}`),
          ...srcBadges(rep),
          rep.estAsp ? h('span', { class: 'npd-price-tag' }, `€${rep.estAsp}`) : null)),
      h('td', null, h('span', { class: 'npd-st ' + p.status }, stLabel(p.status))),
      h('td', null, p.seg || '—'),
      h('td', null, h('span', { class: 'npd-tag' }, p.fb)),
      h('td', null, p.eec ? h('span', { class: 'npd-eec ' + p.eec }, p.eec) : '—'),
      h('td', { class: 'num' }, p.kwh != null ? String(p.kwh) : '—'),
      h('td', { class: 'num' }, p.vol != null ? String(p.vol) : '—'),
      h('td', { class: 'num' }, p.noise != null ? String(p.noise) : '—'),
      h('td', { class: 'mono' }, dimStr),
      h('td', { class: 'mono' }, p.latestDate || '—'),
      h('td', null,
        h('div', { style: 'display:flex;gap:4px;flex-wrap:wrap' },
          h('button', { type: 'button', class: 'btn sm', onclick: () => jumpToDefinerFor({ seg: p.seg, fb: p.fb, benchmark: rep, tier: 'flagship' }) }, '对标定义'),
          h('button', {
            type: 'button', class: 'btn sm ghost',
            onclick: () => pushVirtualToLineup({
              model: rep.model, brand: rep.brand, group: p.group, seg: p.seg, segg: p.segg, fb: p.fb,
              asp: rep.estAsp || (rep.gfkMatch && rep.gfkMatch.asp) || 699, vol: p.vol, eec: p.eec,
              widthMm: p.widthMm, heightMm: p.heightMm, depthMm: p.depthMm, noise: p.noise, kwh: p.kwh,
              eprelId: rep.eprelId, badge: 'EPREL 未上盘',
            }),
          }, '入对阵'),
          typeof pushModelToPlanMap === 'function' ? h('button', {
            type: 'button', class: 'btn sm ghost',
            onclick: () => pushModelToPlanMap({
              target: 'lane',
              model: rep.model, brand: rep.brand || p.group, group: p.group || rep.brand,
              eec: p.eec || '', vol: p.vol || null, noise: p.noise || null,
              dims: (p.widthMm && p.heightMm) ? `${p.widthMm}*${p.depthMm || '?'}*${p.heightMm}` : '',
              asp: rep.estAsp || (rep.gfkMatch && rep.gfkMatch.asp) || 0,
              launchYm: p.latestDate ? String(p.latestDate).slice(2, 10).replace(/-/g, '.') : '',
              tag: 'EPREL',
            }),
          }, '入规划') : null,
          rep.eprelUrl ? h('a', { href: rep.eprelUrl, target: '_blank', rel: 'noopener noreferrer', class: 'btn sm ghost', title: '前往欧盟 EPREL 电子能效页' }, '↗') : null)));
  };

  const renderWindow = force => {
    const n = flatRows.length;
    if(!n){
      tbody.replaceChildren(h('tr', null, h('td', { colspan: 11, style: 'text-align:center;padding:28px;color:var(--muted)' },
        NPD_UI.viewMode === 'platform' ? '当前筛选条件下暂无平台族' : '当前筛选条件下暂无型号记录')));
      lastWinKey = 'empty';
      return;
    }
    const vpH = tblWrap.clientHeight || 560;
    const stTop = tblWrap.scrollTop || 0;
    const sIdx = Math.max(0, Math.floor(stTop / VROW_H) - VOVER);
    const eIdx = Math.min(n, Math.ceil((stTop + vpH) / VROW_H) + VOVER);
    const wk = `${sIdx}:${eIdx}:${n}:${NPD_UI.viewMode}`;
    if(!force && wk === lastWinKey) return;
    lastWinKey = wk;
    const frag = document.createDocumentFragment();
    const topH = sIdx * VROW_H, botH = Math.max(0, (n - eIdx) * VROW_H);
    if(topH > 0){
      const td = document.createElement('td'); td.colSpan = 11; td.style.height = topH + 'px';
      const tr = document.createElement('tr'); tr.className = 'npd-vspacer'; tr.appendChild(td); frag.appendChild(tr);
    }
    for(let i = sIdx; i < eIdx; i++){
      const item = flatRows[i];
      frag.appendChild(item.kind === 'platform' ? renderPlatformRow(item.p) : renderRecRow(item.r, !!item.isSub));
    }
    if(botH > 0){
      const td = document.createElement('td'); td.colSpan = 11; td.style.height = botH + 'px';
      const tr = document.createElement('tr'); tr.className = 'npd-vspacer'; tr.appendChild(td); frag.appendChild(tr);
    }
    tbody.replaceChildren(frag);
  };

  tblWrap.onscroll = () => {
    if(scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; renderWindow(false); });
  };

  const sortNum = (va, vb, dir) => {
    const na = va != null && Number.isFinite(+va), nb = vb != null && Number.isFinite(+vb);
    if(!na && !nb) return 0;
    if(!na) return 1;
    if(!nb) return -1;
    return (+va - +vb) * dir;
  };
  const sortStr = (sa, sb, dir) => (sa > sb ? 1 : sa < sb ? -1 : 0) * dir;

  const redrawCatalog = resetScroll => {
    const q = NPD_UI.catQ.trim().toLowerCase();
    const matchRec = r => {
      if(NPD_UI.catGroup !== 'ALL' && r.group !== NPD_UI.catGroup) return false;
      if(NPD_UI.catBrand !== 'ALL' && r.brand !== NPD_UI.catBrand) return false;
      if(NPD_UI.catStatus !== 'ALL' && r.status !== NPD_UI.catStatus) return false;
      if(NPD_UI.catSource !== 'ALL'){
        const srcs = Array.isArray(r.sources) && r.sources.length ? r.sources : [r.sourceType || 'eprel'];
        if(NPD_UI.catSource === 'cross'){ if(srcs.length < 2) return false; }
        else if(!srcs.includes(NPD_UI.catSource)) return false;
      }
      if(NPD_UI.catEec !== 'ALL' && r.eec !== NPD_UI.catEec) return false;
      if(NPD_UI.catFb !== 'ALL' && r.fb !== NPD_UI.catFb) return false;
      if(NPD_UI.catSeg !== 'ALL' && r.seg !== NPD_UI.catSeg) return false;
      if(q && !`${r.model} ${r.brand} ${r.group} ${r.seg} ${r.eprelId} ${r.sourceSiteName || ''}`.toLowerCase().includes(q)) return false;
      return true;
    };
    curFilteredRecs = allRecs.filter(matchRec);
    curFilteredPlatforms = cache.platforms.filter(p => p.members.some(matchRec));

    const sk = NPD_UI.catSort.k, sdir = NPD_UI.catSort.dir;
    if(sk){
      curFilteredRecs.sort((a, b) => {
        if(sk === 'model') return sortStr(a.model || '', b.model || '', sdir);
        if(sk === 'date') return sortStr(a.marketDate || '', b.marketDate || '', sdir);
        return sortNum(a[sk], b[sk], sdir);
      });
      curFilteredPlatforms = curFilteredPlatforms.slice().sort((a, b) => {
        if(sk === 'model') return sortStr(a.rep?.model || '', b.rep?.model || '', sdir);
        if(sk === 'date') return sortStr(a.latestDate || '', b.latestDate || '', sdir);
        return sortNum(a[sk], b[sk], sdir);
      });
    }

    flatRows = [];
    if(NPD_UI.viewMode === 'platform'){
      for(let i = 0; i < curFilteredPlatforms.length; i++){
        const p = curFilteredPlatforms[i];
        flatRows.push({ kind: 'platform', p });
        if(p.count > 1 && NPD_UI.expandedPlatforms.has(p.platformId)){
          for(let j = 0; j < p.members.length; j++) flatRows.push({ kind: 'rec', r: p.members[j], isSub: true });
        }
      }
    }else{
      for(let i = 0; i < curFilteredRecs.length; i++) flatRows.push({ kind: 'rec', r: curFilteredRecs[i], isSub: false });
    }

    grpBtns.forEach(b => b.classList.toggle('on', b.dataset.g === NPD_UI.catGroup));
    btnModePf.classList.toggle('on', NPD_UI.viewMode === 'platform');
    btnModePf.textContent = `平台族 (${nf0.format(curFilteredPlatforms.length)})`;
    btnModeMod.classList.toggle('on', NPD_UI.viewMode === 'model');
    btnModeMod.textContent = `明细型号 (${nf0.format(curFilteredRecs.length)})`;
    panelTag.textContent = `匹配 ${nf0.format(curFilteredRecs.length)} 款 / ${nf0.format(curFilteredPlatforms.length)} 平台`;
    thModel.firstChild.textContent = NPD_UI.viewMode === 'platform' ? '集团 / 平台代表型号' : '集团 / 型号';
    sortThs.forEach(th => { th._arEl.textContent = sortArrow(th._sortKey); });
    if(resetScroll) tblWrap.scrollTop = 0;
    renderWindow(true);
    if(typeof syncTableScrollCue === 'function') syncTableScrollCue(tblWrap, null, 11);
  };

  rootEl.append(h('section', { class: 'npd-panel' },
    h('div', { class: 'npd-panel-h' },
      h('h2', null, '欧盟 EPREL 未上盘新品池', panelTag),
      h('span', { class: 'note' }, '虚拟滚动直滑全库 · 点击型号看全息档案 · 点击表头排序')),
    filterBar,
    tblWrap));
  redrawCatalog(true);
}

/* ============================== 子页签 3：辅助新品定义（白点矩阵 + 三档规格 + 竞争力雷达 + 立项草案库） ============================== */

function renderNpdDefinerPane(rootEl, cache){
  const draft = ensureDraft(cache);
  const spec = AnyDNpd.composeSpecTargets(DS, RULESET, cache.diff, {
    seg: draft.seg, band: draft.band, fb: draft.fb,
  });
  const evalRes = AnyDNpd.scoreConcept(draft, DS, RULESET, cache.diff);

  // 市场下拉
  const markets = ['ALL', ...(mktCol() ? mktCol().labels.filter(x => x !== EMPTY) : [])];
  const mktSel = h('select', {
    style: 'padding:4px 8px;border-radius:6px;border:1px solid var(--border-2);background:var(--surface-2);font-size:var(--fs-xs)',
    onchange: e => {
      NPD_UI.defMarket = e.target.value;
      draft.market = NPD_UI.defMarket;
      NPD_CACHE = null;
      renderNpdTab();
    },
  }, ...markets.map(m => h('option', { value: m, selected: NPD_UI.defMarket === m }, m === 'ALL' ? '全部市场' : m)));

  // 左：机会白点热力矩阵
  const mx = cache.matrix;
  const cellMap = new Map((mx.rows || []).map(r => [`${r.seg}|${r.band}`, r]));
  const mxTable = h('table', { class: 'npd-matrix' },
    h('thead', null, h('tr', null,
      h('th', null, '品类 \\ 价位带'),
      ...mx.bands.map(b => h('th', null, b)))),
    h('tbody', null, ...mx.segs.map(seg => h('tr', null,
      h('th', null, seg),
      ...mx.bands.map(band => {
        const c = cellMap.get(`${seg}|${band}`);
        if(!c) return h('td', { style: 'text-align:center;color:var(--muted);opacity:.35' }, '—');
        const active = draft.seg === seg && draft.band === band;
        const alpha = Math.max(0.08, Math.min(0.46, (c.score - 25) / 155));
        const bg = c.score >= 70
          ? `color-mix(in srgb,var(--accent) ${Math.round(alpha * 100)}%,var(--surface))`
          : `color-mix(in srgb,var(--cyan) ${Math.round(alpha * 70)}%,var(--surface))`;
        return h('td', null, h('div', {
          class: 'npd-mcell' + (active ? ' on' : ''),
          style: `background:${bg}`,
          title: `${seg} · ${band}\n机会分：${c.score}/100（规模 ${c.breakdown.scaleScore} · 增速 ${c.breakdown.growthScore} · 我方缺口 ${c.breakdown.gapScore} · 竞品EPREL压力 ${c.breakdown.threatScore}）\nGfK 销量：${nf0.format(c.u)} 台 · YoY ${c.yoy >= 0 ? '+' : ''}${c.yoy}% · 我方份额 ${c.ourShare}% · 头号竞品 ${c.leaderGroup} (${c.leaderShare}%)\nEPREL 竞品待上新：${c.rivalPlatforms} 平台（A/B级 ${c.highEffRival}）`,
          onclick: () => {
            NPD_UI.defSeg = seg; NPD_UI.defBand = band;
            const nextSpec = AnyDNpd.composeSpecTargets(DS, RULESET, cache.diff, { seg, band });
            const t = nextSpec.tiers[NPD_UI.defTier] || nextSpec.tiers.mainstream;
            Object.assign(draft, {
              name: `${NPD.rules.ourGroup || 'Haier'} ${seg} ${band} ${t.eec}级新品`,
              seg, fb: nextSpec.fb, band,
              eec: t.eec, kwh: t.kwh, noise: t.noise, vol: t.vol,
              widthMm: t.widthMm, heightMm: t.heightMm, depthMm: t.depthMm, targetAsp: t.targetAsp,
            });
            renderNpdTab();
          },
        },
          h('div', { class: 'npd-mcell-sc' }, String(c.score)),
          h('div', { class: 'npd-mcell-sub' }, `我${c.ourShare}%`),
          c.rivalPlatforms > 0 ? h('span', { class: 'npd-mcell-ep', title: `竞品待上新 ${c.rivalPlatforms} 平台` }, `⚡${c.rivalPlatforms}`) : null));
      })))));

  const topOpps = (mx.rows || []).slice(0, 4);
  const leftMatrix = h('section', { class: 'npd-panel' },
    h('div', { class: 'npd-panel-h' },
      h('h2', null, '机会白点矩阵', h('span', { class: 'npd-tag', title: mx.formula }, '0–100 透明公式')),
      h('div', { style: 'display:flex;align-items:center;gap:6px' }, h('span', { class: 'note' }, '市场：'), mktSel)),
    h('p', { class: 'npd-panel-sub' }, mx.formula + '。点击任意格子自动生成三档目标规格。'),
    mx.segs.length ? h('div', { class: 'npd-matrix-wrap' }, mxTable) : h('div', { class: 'note', style: 'padding:20px;text-align:center' }, '当前数据缺少分类或价位带字段'),
    topOpps.length ? h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;padding-top:4px' },
      h('span', { class: 'note', style: 'align-self:center' }, '优先推荐：'),
      ...topOpps.map(o => h('button', {
        type: 'button', class: 'npd-pill' + (draft.seg === o.seg && draft.band === o.band ? ' on' : ''),
        onclick: () => {
          NPD_UI.defSeg = o.seg; NPD_UI.defBand = o.band;
          const ns = AnyDNpd.composeSpecTargets(DS, RULESET, cache.diff, { seg: o.seg, band: o.band });
          const t = ns.tiers.mainstream;
          Object.assign(draft, { name: `${NPD.rules.ourGroup || 'Haier'} ${o.seg} ${o.band} 机会新品`, seg: o.seg, fb: ns.fb, band: o.band, eec: t.eec, kwh: t.kwh, noise: t.noise, vol: t.vol, widthMm: t.widthMm, heightMm: t.heightMm, depthMm: t.depthMm, targetAsp: t.targetAsp });
          renderNpdTab();
        },
      }, `${o.seg} · ${o.band} (${o.score}分)`))) : null);

  // 右：三档目标规格 + 参数精调 + 实时 5 维竞争力雷达 + 对撞竞品
  const tierCards = h('div', { class: 'npd-tiers' }, ...['floor', 'mainstream', 'flagship'].map(tk => {
    const t = spec.tiers[tk];
    return h('button', {
      type: 'button', class: 'npd-tier' + (NPD_UI.defTier === tk ? ' on' : ''),
      onclick: () => {
        NPD_UI.defTier = tk;
        Object.assign(draft, {
          eec: t.eec, kwh: t.kwh, noise: t.noise, vol: t.vol,
          widthMm: t.widthMm, heightMm: t.heightMm, depthMm: t.depthMm, targetAsp: t.targetAsp,
        });
        renderNpdTab();
      },
    },
      h('div', { class: 'npd-tier-hd' }, h('b', null, t.label), h('span', { class: 'npd-eec ' + t.eec }, t.eec)),
      h('div', { class: 'npd-tier-meta' }, `${t.vol}L · ${t.kwh}kWh · ${t.noise}dB · €${t.targetAsp}`),
      h('div', { class: 'npd-tier-desc' }, t.desc));
  }));

  const mkInp = (label, key, type, extra) => {
    const opts = Object.assign({
      type: type || 'number',
      value: draft[key] ?? '',
      onchange: e => {
        draft[key] = type === 'text' ? e.target.value : (Number(e.target.value) || 0);
        renderNpdTab();
      },
    }, extra || {});
    if(type === 'text') opts['data-text'] = '1';
    return h('div', { class: 'npd-field' + (extra?.cls ? ' ' + extra.cls : '') },
      h('label', null, label),
      h('input', opts));
  };

  const eecSel = h('div', { class: 'npd-field' },
    h('label', null, '目标能效'),
    h('select', { onchange: e => { draft.eec = e.target.value; renderNpdTab(); } },
      ...AnyDNpd.EEC_ORDER.map(e => h('option', { value: e, selected: draft.eec === e }, `${e} 级`))));

  const fbSel = h('div', { class: 'npd-field' },
    h('label', null, '安装方式'),
    h('select', { onchange: e => { draft.fb = e.target.value; renderNpdTab(); } },
      h('option', { value: 'FS', selected: draft.fb !== 'BI' }, '独立式 FS'),
      h('option', { value: 'BI', selected: draft.fb === 'BI' }, '嵌入式 BI')));

  const pinnedBrands = [draft.brand || draft.ourGroup || 'Haier', draft.ourGroup || 'Haier'].filter(Boolean);
  const brandExtra = new Set();
  if(typeof DS !== 'undefined' && DS && DS.cols && DS.cols.BRAND && Array.isArray(DS.cols.BRAND.labels)){
    DS.cols.BRAND.labels.forEach(b => { if(b && b !== EMPTY && b !== 'other') brandExtra.add(b); });
  }
  (NPD.records || []).forEach(r => { if(r && r.brand) brandExtra.add(r.brand); });
  pinnedBrands.forEach(b => brandExtra.delete(b));
  const brandList = [...new Set(pinnedBrands), ...[...brandExtra].sort((a, b) => a.localeCompare(b))];
  const brandSel = h('div', { class: 'npd-field' },
    h('label', null, '归属品牌'),
    h('select', { onchange: e => { draft.brand = e.target.value; renderNpdTab(); } },
      ...brandList.map(b => h('option', { value: b, selected: (draft.brand || draft.ourGroup || 'Haier') === b }, b))));

  const noteField = h('div', { class: 'npd-field span4' },
    h('label', null, '企划差异化卖点 / BOM 备注'),
    h('textarea', {
      rows: 2, placeholder: '例如：变温抽屉 + 双循环风冷 + 超薄发泡层提升容积效率…',
      oninput: e => { draft.notes = e.target.value; },
      onchange: e => { draft.notes = e.target.value; },
    }, draft.notes || ''));

  const formGrid = h('div', { class: 'npd-form-grid' },
    mkInp('立项草案名称', 'name', 'text', { cls: 'span2' }),
    brandSel,
    mkInp('目标分类', 'seg', 'text'),
    fbSel,
    eecSel,
    mkInp('年耗电 (kWh)', 'kwh', 'number', { min: 50, max: 600 }),
    mkInp('噪音 (dB)', 'noise', 'number', { min: 25, max: 48 }),
    mkInp('总容积 (L)', 'vol', 'number', { min: 60, max: 850 }),
    mkInp('高 (mm)', 'heightMm', 'number', { min: 500, max: 2300 }),
    mkInp('宽 (mm)', 'widthMm', 'number', { min: 400, max: 1200 }),
    mkInp('深 (mm)', 'depthMm', 'number', { min: 450, max: 950 }),
    mkInp('目标零售均价 (€)', 'targetAsp', 'number', { min: 150, max: 5000 }),
    noteField);

  const inferDraftSegg = seg => (typeof AnyDNpd !== 'undefined' && typeof AnyDNpd.guessSegGroup === 'function')
    ? AnyDNpd.guessSegGroup(seg, typeof RULESET !== 'undefined' ? RULESET : null)
    : 'BM';

  const radarBox = h('div', { class: 'npd-radar-box' });
  const scoreCard = h('div', { class: 'npd-score-box' },
    h('div', { class: 'npd-score-num' },
      h('b', null, String(evalRes.total)),
      h('span', null, `/ 100 综合竞争力 · PI ${evalRes.priceIndex}（品类均价 €${evalRes.medAsp}）`)),
    h('div', { class: 'npd-verdict' }, evalRes.verdict),
    h('div', { style: 'display:flex;flex-wrap:wrap;gap:5px' },
      ...evalRes.dims.map(d => h('span', { class: 'npd-tag' }, `${d.label} ${d.score}`))),
    h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-top:4px' },
      h('button', {
        type: 'button', class: 'btn sm primary',
        onclick: () => {
          npdPushUndo('保存新品立项草案');
          const rec = Object.assign({}, clone(draft), {
            id: NPD_UI.editingConceptId || ('npd_' + uid()),
            brand: draft.brand || draft.ourGroup || 'Haier',
            score: evalRes.total,
            updatedAt: new Date().toISOString(),
          });
          const i = NPD.concepts.findIndex(x => x.id === rec.id);
          if(i >= 0) NPD.concepts[i] = rec; else NPD.concepts.unshift(rec);
          NPD_UI.editingConceptId = rec.id;
          saveNpd(); renderNpdTab();
          toast(`已保存新品立项草案「${rec.name}」`);
        },
      }, NPD_UI.editingConceptId ? '更新立项草案' : '保存立项草案'),
      h('button', { type: 'button', class: 'btn sm', onclick: () => exportNpdConceptPptx(draft, cache) }, '导出立项 PPTX'),
      h('button', { type: 'button', class: 'btn sm ghost', onclick: () => copyConceptBriefForAi(draft, cache) }, '复制给智小能'),
      h('button', {
        type: 'button', class: 'btn sm ghost',
        onclick: () => pushVirtualToLineup({
          model: draft.name || '新品草案', brand: draft.brand || draft.ourGroup || 'Haier', group: draft.ourGroup || 'Haier',
          seg: draft.seg, segg: inferDraftSegg(draft.seg), fb: draft.fb, asp: draft.targetAsp, vol: draft.vol, eec: draft.eec,
          widthMm: draft.widthMm, heightMm: draft.heightMm, depthMm: draft.depthMm, noise: draft.noise, kwh: draft.kwh,
          badge: '我方新品草案',
        }),
      }, '送入对阵预演'),
      typeof pushModelToPlanMap === 'function' ? h('button', {
        type: 'button', class: 'btn sm ghost',
        onclick: () => pushModelToPlanMap({
          target: 'future',
          model: draft.name || '新品草案',
          brand: draft.brand || draft.ourGroup || 'Haier',
          group: draft.ourGroup || 'Haier',
          asp: draft.targetAsp || 0,
          vol: draft.vol || null,
          eec: draft.eec || '',
          noise: draft.noise || null,
          notes: draft.notes || '',
          seg: draft.seg || '',
          launchYm: draft.targetLaunch || '27.Q2',
        }),
      }, '加入规划地图') : null));

  const rivalsBlock = h('div', { class: 'npd-rivals' },
    h('div', { class: 'npd-rival-list' },
      h('div', { class: 'note', style: 'font-weight:650' }, `直接对撞 EPREL 未上盘竞品（${evalRes.eprelRivals.length}）`),
      ...(evalRes.eprelRivals.length ? evalRes.eprelRivals.map(r => h('div', { class: 'npd-rival-row' },
        h('span', null, h('b', { class: 'mono' }, r.model), ' ', h('span', { class: 'note' }, r.group)),
        h('span', { class: 'mono' }, `${r.eec || '—'} · ${r.vol || '—'}L · ${r.noise || '—'}dB`))) : [h('div', { class: 'note' }, '同品类暂无未上盘竞品')])),
    h('div', { class: 'npd-rival-list' },
      h('div', { class: 'note', style: 'font-weight:650' }, `直接对撞 GfK 畅销在售（${evalRes.gfkRivals.length}）`),
      ...(evalRes.gfkRivals.length ? evalRes.gfkRivals.map(r => h('div', { class: 'npd-rival-row' },
        h('span', null, h('b', { class: 'mono' }, r.model), ' ', h('span', { class: 'note' }, r.group)),
        h('span', { class: 'mono' }, `€${r.asp || '—'} · ${nf0.format(r.u)}台`))) : [h('div', { class: 'note' }, '同价位带暂无 GfK 对撞款')])));

  const rightDefiner = h('section', { class: 'npd-panel' },
    h('div', { class: 'npd-panel-h' },
      h('h2', null, '辅助定义新品规格器', h('span', { class: 'npd-tag' }, `${draft.seg} · ${draft.band || '全价位'}`)),
      h('span', { class: 'note' }, `联合 GfK Top${spec.sampleCount.gfk} × EPREL 前沿 ${spec.sampleCount.eprel} 款`)),
    tierCards,
    formGrid,
    h('div', { class: 'npd-eval-split' }, radarBox, scoreCard),
    rivalsBlock);

  rootEl.append(h('div', { class: 'npd-def-grid' }, leftMatrix, rightDefiner));

  // 底部：已保存的立项草案库
  const draftPanel = h('section', { class: 'npd-panel' },
    h('div', { class: 'npd-panel-h' },
      h('h3', null, `已保存的新品立项草案库 (${NPD.concepts.length})`),
      h('span', { class: 'note' }, '随工作文件夹自动持久化，支持一键回载、导出单页或组合 PPTX'),
      h('button', {
        type: 'button', class: 'btn sm primary',
        title: '将雷达预警 + 机会矩阵 + 全部已保存立项草案一次导出为多页 16:9 汇报 PPT',
        onclick: () => exportNpdPortfolioPptx(),
      }, '导出组合立项 PPT')),
    NPD.concepts.length
      ? h('div', { class: 'npd-drafts' }, ...NPD.concepts.map(c => h('article', { class: 'npd-draft' },
          h('div', { class: 'npd-draft-hd' },
            h('b', null, c.name),
            c.brand ? h('span', { class: 'npd-tag', style: 'margin-left:auto;margin-right:4px' }, c.brand) : null,
            h('span', { class: 'npd-draft-score' }, `${c.score ?? '—'}分`)),
          h('div', { class: 'mono', style: 'font-size:11.5px;color:var(--ink-2)' }, `${c.seg} (${c.fb}) · ${c.eec}级 · ${c.vol}L · ${c.kwh}kWh · ${c.noise}dB · €${c.targetAsp}`),
          h('div', { class: 'note' }, `${c.heightMm}×${c.widthMm}×${c.depthMm} mm${c.benchmarkModel ? ' · 对标 ' + c.benchmarkModel : ''}`),
          h('div', { style: 'display:flex;gap:5px;flex-wrap:wrap;margin-top:2px' },
            h('button', {
              type: 'button', class: 'btn sm',
              onclick: () => {
                NPD_UI.editingConceptId = c.id;
                NPD_UI.draft = clone(c);
                NPD_UI.defSeg = c.seg; NPD_UI.defBand = c.band || '';
                renderNpdTab();
              },
            }, '载入编辑'),
            h('button', { type: 'button', class: 'btn sm ghost', onclick: () => exportNpdConceptPptx(c, cache) }, 'PPTX'),
            typeof pushModelToPlanMap === 'function' ? h('button', {
              type: 'button', class: 'btn sm ghost',
              onclick: () => pushModelToPlanMap({
                target: 'future',
                model: c.name || '新品草案',
                brand: c.brand || c.ourGroup || 'Haier',
                group: c.ourGroup || 'Haier',
                asp: c.targetAsp || 0,
                vol: c.vol ?? c.target?.vol ?? null,
                eec: c.eec || c.target?.eec || '',
                noise: c.noise ?? c.target?.noise ?? null,
                notes: c.notes || c.sellingPoints || '',
                seg: c.seg || '',
                launchYm: c.targetLaunch || '27.Q2',
              }),
            }, '入规划') : null,
            h('button', {
              type: 'button', class: 'btn sm ghost',
              onclick: () => {
                npdPushUndo('删除新品草案');
                NPD.concepts = NPD.concepts.filter(x => x.id !== c.id);
                if(NPD_UI.editingConceptId === c.id) NPD_UI.editingConceptId = null;
                saveNpd(); renderNpdTab();
              },
            }, '删除')))))
      : h('div', { class: 'note', style: 'padding:12px 0' }, '暂未保存立项草案。点击上方「保存立项草案」可沉淀多套方案并行评审。'));
  rootEl.append(draftPanel);

  requestAnimationFrame(() => renderConceptRadarChart(radarBox, evalRes));
}

function renderConceptRadarChart(el, evalRes){
  if(!el || typeof echarts === 'undefined') return;
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  const ch = echarts.init(el);
  NPD_CHARTS.push(ch);
  ch.setOption({
    animationDuration: 200,
    tooltip: { trigger: 'item' },
    radar: {
      center: ['50%', '52%'],
      radius: '62%',
      axisNameGap: 10,
      indicator: evalRes.dims.map(d => ({ name: d.label, max: 100 })),
      axisName: { color: dark ? '#b4c2d8' : '#33455e', fontSize: 11, fontWeight: 600 },
      splitArea: { areaStyle: { color: dark ? ['rgba(75,150,255,.04)', 'rgba(75,150,255,.09)'] : ['rgba(1,80,255,.02)', 'rgba(1,80,255,.05)'] } },
      splitLine: { lineStyle: { color: dark ? '#1f2a3f' : '#d8e3f0' } },
      axisLine: { lineStyle: { color: dark ? '#2a3954' : '#cbd5e1' } },
    },
    series: [{
      type: 'radar',
      data: [{
        value: evalRes.dims.map(d => d.score),
        name: '新品草案竞争力',
        symbol: 'circle', symbolSize: 6,
        lineStyle: { color: dark ? '#4b96ff' : '#0150ff', width: 2 },
        itemStyle: { color: dark ? '#38d9f5' : '#0099c2' },
        areaStyle: { color: dark ? 'rgba(75,150,255,.26)' : 'rgba(1,80,255,.18)' },
      }],
    }],
  });
}

/* ============================== 子页签 4：关注竞品网站监控通道 ============================== */

function renderNpdSitesPane(rootEl, cache){
  const sites = Array.isArray(NPD.watchSites) ? NPD.watchSites : (NPD.watchSites = []);
  const isDesk = !!window.__ANYD_DESKTOP__?.fetchSiteHtml;
  const G = typeof rsGroups === 'function' ? rsGroups(RULESET) : { list: [] };
  const grpNames = ['', ...G.list.map(g => g.name)];
  if(isDesk && !NPD_UI.abStatus) probeAgentBrowserStatus(false);
  const ab = NPD_UI.abStatus || { available: false, version: '', installCmd: 'npm install -g agent-browser && agent-browser install' };

  // agent-browser 技能抓取引擎状态与切换条
  const engSel = h('select', {
    style: 'height:28px;padding:0 8px;border-radius:var(--r-sm);border:1px solid var(--border-2);background:var(--surface);color:var(--ink);font-size:var(--fs-xs)',
    onchange: e => { NPD.crawlEngine = e.target.value; saveNpd(); toast('抓取引擎已切换为：' + e.target.options[e.target.selectedIndex].text); },
  },
    h('option', { value: 'auto', selected: (NPD.crawlEngine || 'auto') === 'auto' }, '引擎：自动优先 agent-browser → 内置双模'),
    h('option', { value: 'agent-browser', selected: NPD.crawlEngine === 'agent-browser' }, '引擎：强制 agent-browser CLI 技能'),
    h('option', { value: 'builtin', selected: NPD.crawlEngine === 'builtin' }, '引擎：内置双模（HTTP + 隐藏窗口）'));

  const abStatusPill = isDesk
    ? (ab.available
        ? h('span', { class: 'npd-st landed', title: ab.binPath || '' }, `🤖 agent-browser 就绪 (${ab.version})`)
        : h('span', { class: 'npd-st variant', title: '未在 PATH 中检测到 agent-browser，自动回退内置双模' }, '🤖 agent-browser 未安装（已回退内置双模）'))
    : h('span', { class: 'npd-st unlaunched' }, '🤖 agent-browser 技能协同就绪（智小能 / 快照粘贴）');

  const abBar = h('div', { class: 'npd-ab-bar' },
    h('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' },
      abStatusPill,
      isDesk ? engSel : null),
    h('div', { style: 'display:flex;align-items:center;gap:6px;flex-wrap:wrap' },
      h('button', {
        type: 'button', class: 'btn sm primary',
        title: '复制完整抓站提示词给智小能，由智小能加载 agent-browser 技能逐站打开、翻页、抓新品并写回 AnyD',
        onclick: () => copyAgentBrowserPrompt(),
      }, '🤖 复制智小能 × agent-browser 抓站指令'),
      isDesk && !ab.available ? h('button', {
        type: 'button', class: 'btn sm',
        onclick: () => {
          if(navigator.clipboard?.writeText) navigator.clipboard.writeText(ab.installCmd).then(() => toast('已复制安装命令：' + ab.installCmd));
        },
      }, '复制 CLI 安装命令') : null,
      isDesk ? h('button', {
        type: 'button', class: 'btn sm ghost',
        onclick: () => { NPD_UI.abStatus = null; probeAgentBrowserStatus(true).then(s => toast(s.available ? `检测到 agent-browser (${s.version})` : '仍未检测到 agent-browser，请先全局安装')); },
      }, '重检 CLI') : null));

  const editing = NPD_UI.editingSiteId ? sites.find(s => s.id === NPD_UI.editingSiteId) : null;
  const fName = h('input', { type: 'text', 'data-text': '1', placeholder: '例如：Bosch 德国官网冰箱 / MediaMarkt 新品榜', value: editing ? editing.name : '' });
  const fUrl = h('input', { type: 'url', placeholder: 'https://www.bosch-home.com/...', value: editing ? editing.url : '' });
  const fType = h('select', null,
    h('option', { value: 'brand_site', selected: !editing || editing.siteType === 'brand_site' }, '品牌官网'),
    h('option', { value: 'retail', selected: editing && editing.siteType === 'retail' }, '零售电商'),
    h('option', { value: 'custom', selected: editing && editing.siteType === 'custom' }, '自定义网站'));
  const fGroup = h('select', null, ...grpNames.map(g => h('option', { value: g, selected: editing ? (editing.groupHint || '') === g : false }, g || '自动识别集团')));
  const fRegex = h('input', { type: 'text', placeholder: '可选高级型号正则，如 \\b(KGN\\d{2}[A-Z0-9]{4,6})\\b（留空用智能三层摘取）', value: editing ? (editing.modelRegex || '') : '' });

  const saveSite = () => {
    const name = fName.value.trim();
    const url = fUrl.value.trim();
    if(!url || !/^https?:\/\//i.test(url)){ toast('请输入以 http:// 或 https:// 开头的有效网址'); return; }
    npdPushUndo(editing ? '修改关注网站' : '添加关注网站');
    if(editing){
      Object.assign(editing, { name: name || url, url, siteType: fType.value, groupHint: fGroup.value, modelRegex: fRegex.value.trim() });
    }else{
      sites.unshift({
        id: 'ws_' + uid(),
        name: name || url.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0],
        url,
        siteType: fType.value,
        groupHint: fGroup.value,
        brandHint: '',
        modelRegex: fRegex.value.trim(),
        enabled: true,
        lastCheckedAt: null,
        lastStatus: 'idle',
        lastSummary: '',
        lastError: '',
      });
    }
    NPD_UI.siteFormOpen = false;
    NPD_UI.editingSiteId = null;
    saveNpd();
    renderNpdTab();
    toast(editing ? '已更新关注网站配置' : '已添加关注网站，点击「刷新」或「立即抓取」即可摘取库中无同款新品');
  };

  const formPanel = NPD_UI.siteFormOpen ? h('div', { class: 'npd-site-form' },
    h('div', { class: 'npd-form-grid' },
      h('div', { class: 'npd-field span2' }, h('label', null, '站点名称'), fName),
      h('div', { class: 'npd-field' }, h('label', null, '站点类型'), fType),
      h('div', { class: 'npd-field' }, h('label', null, '默认归属集团'), fGroup),
      h('div', { class: 'npd-field span4' }, h('label', null, '产品目录 / 列表页网址 (URL)'), fUrl),
      h('div', { class: 'npd-field span4' }, h('label', null, '高级选项 · 自定义型号正则（可选，默认使用 JSON-LD + 结构化属性 + 冰箱型号智能摘取）'), fRegex)),
    h('div', { style: 'display:flex;justify-content:flex-end;gap:8px;margin-top:8px' },
      h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { NPD_UI.siteFormOpen = false; NPD_UI.editingSiteId = null; renderNpdTab(); } }, '取消'),
      h('button', { type: 'button', class: 'btn sm primary', onclick: saveSite }, editing ? '保存修改' : '确认添加'))) : null;

  // 一键预置模板条（9 大集团欧洲官网 + 5 大零售电商）
  const addedUrls = new Set(sites.map(s => s.url));
  const presetStrip = h('div', { class: 'npd-presets' },
    h('span', { class: 'note', style: 'font-weight:650' }, '一键添加预置竞品通道：'),
    ...(AnyDNpd.WATCH_SITE_PRESETS || []).map(p => {
      const exists = addedUrls.has(p.url);
      return h('button', {
        type: 'button',
        class: 'npd-pill' + (exists ? ' on' : ''),
        title: p.url,
        onclick: () => {
          if(exists){ toast(`「${p.name}」已在关注列表中`); return; }
          npdPushUndo(`添加预置站点：${p.name}`);
          sites.push(Object.assign({ enabled: true, lastCheckedAt: null, lastStatus: 'idle', lastSummary: '', lastError: '', modelRegex: '' }, p));
          saveNpd(); renderNpdTab();
          toast(`已添加关注通道「${p.name}」`);
        },
      }, (exists ? '✓ ' : '＋ ') + p.name.replace(/ · .*$/, ''));
    }));

  const statusBadge = s => {
    if(s.lastStatus === 'ok') return h('span', { class: 'npd-st landed' }, '已巡检');
    if(s.lastStatus === 'blocked') return h('span', { class: 'npd-st variant' }, '遇验证门控');
    if(s.lastStatus === 'error') return h('span', { class: 'npd-sev high' }, '抓取失败');
    if(s.lastStatus === 'empty') return h('span', { class: 'npd-tag' }, '未识别到新品');
    return h('span', { class: 'npd-tag' }, '待首次抓取');
  };

  const siteGrid = h('div', { class: 'npd-sites-grid' }, ...(sites.length ? sites.map(s => {
    const typeLabel = (AnyDNpd.SOURCE_LABELS && AnyDNpd.SOURCE_LABELS[s.siteType]) || '自定义网站';
    const cb = h('input', {
      type: 'checkbox', checked: s.enabled !== false,
      onchange: () => { s.enabled = cb.checked; saveNpd(); renderNpdTab(); },
    });
    return h('article', { class: 'npd-site-card' + (s.enabled === false ? ' is-off' : '') },
      h('div', { class: 'npd-site-hd' },
        h('label', { style: 'display:flex;align-items:center;gap:7px;cursor:pointer;min-width:0' },
          cb,
          h('b', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, s.name)),
        statusBadge(s)),
      h('div', { style: 'display:flex;align-items:center;gap:5px;flex-wrap:wrap' },
        h('span', { class: 'npd-src ' + (s.siteType || 'custom') }, typeLabel),
        s.groupHint ? h('span', { class: 'npd-tag' }, s.groupHint) : null,
        h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', class: 'npd-site-url', title: s.url }, s.url.replace(/^https?:\/\//i, ''))),
      h('div', { class: 'npd-site-stat' },
        s.lastError ? h('span', { style: 'color:var(--tone-warn-ink)' }, s.lastError) : (s.lastSummary || '尚未抓取；点击下方「立即抓取」或「粘贴源码摘取」，自动剔除 GfK 数据库已有型号')),
      h('div', { class: 'npd-site-foot' },
        h('span', { class: 'npd-alert-date' }, s.lastCheckedAt ? '上次：' + String(s.lastCheckedAt).slice(0, 16).replace('T', ' ') : '未巡检'),
        h('div', { style: 'display:flex;gap:5px;flex-wrap:wrap' },
          isDesk ? h('button', {
            type: 'button', class: 'btn sm primary', disabled: NPD_UI.syncing,
            onclick: async () => {
              NPD_UI.syncing = true; setNpdProgress(30, `正在抓取「${s.name}」…`); renderNpdTab();
              try{ await crawlWatchSite(s); } finally { NPD_UI.syncing = false; NPD_UI.syncPct = 0; NPD_UI.syncText = ''; renderNpdTab(); }
            },
          }, '立即抓取') : null,
          h('button', { type: 'button', class: isDesk ? 'btn sm' : 'btn sm primary', onclick: () => openPasteSiteModal(s) }, '粘贴源码/快照'),
          h('button', { type: 'button', class: 'btn sm ghost', title: '复制单站 agent-browser 技能抓取指令给智小能', onclick: () => copyAgentBrowserPrompt([s]) }, '🤖 技能指令'),
          h('button', {
            type: 'button', class: 'btn sm ghost',
            onclick: () => { NPD_UI.editingSiteId = s.id; NPD_UI.siteFormOpen = true; renderNpdTab(); },
          }, '编辑'),
          h('button', {
            type: 'button', class: 'btn sm ghost',
            onclick: () => {
              npdPushUndo(`删除关注网站：${s.name}`);
              NPD.watchSites = sites.filter(x => x.id !== s.id);
              saveNpd(); renderNpdTab();
            },
          }, '删除'))));
  }) : [h('div', { class: 'note', style: 'padding:20px' }, '尚未添加关注竞品网站，可点击上方预置模板或「＋ 添加自定义网站」。')]));

  rootEl.append(h('section', { class: 'npd-panel' },
    h('div', { class: 'npd-panel-h' },
      h('div', null,
        h('h2', null, '关注竞品网站通道', h('span', { class: 'npd-tag' }, `已启用 ${sites.filter(s => s.enabled !== false).length} / ${sites.length}`)),
        h('p', { class: 'npd-panel-sub', style: 'margin-top:3px' },
          isDesk
            ? '桌面端支持双模合规抓取（HTTP+JSON-LD 优先，SPA 自动隐藏窗口渲染，遇验证码温和暂停）；自动剔除 GfK 数据库中已存在的型号，未上盘新品自动入池并触发预警。'
            : '当前为浏览器离线版（受浏览器跨域限制无法直连外部网站）：可使用各站点的「粘贴源码摘取」零门槛自动对撞，或在本地 AnyD 桌面版 / 智小能中一键自动巡检。')),
      h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
        h('button', {
          type: 'button', class: 'btn sm primary',
          onclick: () => { NPD_UI.editingSiteId = null; NPD_UI.siteFormOpen = !NPD_UI.siteFormOpen; renderNpdTab(); },
        }, NPD_UI.siteFormOpen ? '收起表单' : '＋ 添加自定义网站'),
        (NPD.ignoredModels && NPD.ignoredModels.length) ? h('button', {
          type: 'button', class: 'btn sm ghost',
          onclick: () => { npdPushUndo('清空误抓忽略列表'); NPD.ignoredModels = []; saveNpd(); toast('已清空误抓忽略名单'); renderNpdTab(); },
        }, `已忽略噪声 (${NPD.ignoredModels.length})`) : null)),
    abBar,
    formPanel,
    presetStrip,
    siteGrid));
}

/* ============================== 主入口：renderNpdTab() ============================== */

function renderNpdTab(){
  const host = $('#npdView');
  if(!host) return;
  disposeNpdCharts();
  host.innerHTML = '';

  const cache = NPD_CACHE || computeNpdCache();
  if(!cache){
    host.append(h('div', { class: 'card', style: 'padding:32px;text-align:center' }, '请先载入 GfK 数据集以启动欧盟 EPREL 新品对撞雷达。'));
    return;
  }

  const unlaunchedCnt = cache.diff.records.filter(r => r.status === 'unlaunched').length;
  const enabledSitesCnt = (NPD.watchSites || []).filter(s => s.enabled !== false).length;
  const syncMeta = NPD.lastSyncAt
    ? `${NPD.syncSource || 'EPREL'} · ${String(NPD.lastSyncAt).slice(0, 16).replace('T', ' ')}`
    : '未同步 EPREL / 竞品站数据';

  const refreshIc = h('span', { class: 'npd-spin-ic' + (NPD_UI.syncing ? ' spinning' : ''), 'aria-hidden': 'true' }, '↻');

  const toolbar = h('div', { class: 'npd-toolbar' },
    h('div', { class: 'npd-tb-l' },
      h('div', { class: 'npd-subtabs', role: 'tablist' },
        h('button', {
          type: 'button', class: 'npd-subtab' + (NPD_UI.subtab === 'radar' ? ' on' : ''),
          onclick: () => { NPD_UI.subtab = 'radar'; renderNpdTab(); },
        }, '盯盘雷达', h('span', { class: 'npd-subtab-cnt' }, String(cache.unreadAll || cache.activeAlerts.length))),
        h('button', {
          type: 'button', class: 'npd-subtab' + (NPD_UI.subtab === 'catalog' ? ' on' : ''),
          onclick: () => { NPD_UI.subtab = 'catalog'; renderNpdTab(); },
        }, '未上盘新品池', h('span', { class: 'npd-subtab-cnt' }, String(unlaunchedCnt))),
        h('button', {
          type: 'button', class: 'npd-subtab' + (NPD_UI.subtab === 'definer' ? ' on' : ''),
          onclick: () => { NPD_UI.subtab = 'definer'; renderNpdTab(); },
        }, '辅助新品定义', h('span', { class: 'npd-subtab-cnt' }, String(NPD.concepts.length))),
        h('button', {
          type: 'button', class: 'npd-subtab' + (NPD_UI.subtab === 'sites' ? ' on' : ''),
          onclick: () => { NPD_UI.subtab = 'sites'; renderNpdTab(); },
        }, '关注网站', h('span', { class: 'npd-subtab-cnt' }, String(enabledSitesCnt)))),
      h('span', { class: 'npd-sync-meta' }, syncMeta)),
    h('div', { class: 'npd-tb-r' },
      h('button', {
        id: 'btnNpdRefresh', type: 'button', class: 'btn sm primary', disabled: NPD_UI.syncing,
        title: '一键巡检全部已启用关注网站 + 同步 EPREL（已配 Key 时）+ 与当前 GfK 数据库重新对撞',
        onclick: () => refreshAllNpdSources().catch(e => toast('刷新失败：' + e.message)),
      }, refreshIc, NPD_UI.syncing ? ' 巡检中…' : ' 刷新'),
      h('button', { type: 'button', class: 'btn sm', onclick: openNpdConfigModal }, '导入 EPREL / 规则')));

  const progBanner = NPD_UI.syncing ? h('div', { class: 'npd-panel', style: 'padding:10px 14px;gap:6px' },
    h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:10px' },
      h('div', { id: 'npdSyncProg', class: 'note' }, NPD_UI.syncText || '正在巡检…'),
      h('button', {
        type: 'button', class: 'btn sm ghost',
        onclick: () => {
          if(NPD_UI.syncAbortCtrl) NPD_UI.syncAbortCtrl.abort(Object.assign(new Error('已手动取消'), { code: 'OP_CANCELLED', stageName: '巡检同步' }));
        },
      }, '取消')),
    h('div', { class: 'npd-progress' }, h('i', { id: 'npdSyncBar', style: `width:${NPD_UI.syncPct}%` }))) : null;

  // 全局上市年份筛选条（联动盯盘雷达 / 未上盘新品池 / 辅助新品定义）
  const ys = cache.yearStats || { list: [], noDate: 0 };
  const yearBar = (ys.list.length > 0 || ys.noDate > 0) ? (() => {
    const activeSet = new Set(NPD_UI.years || []);
    const isAll = activeSet.size === 0;
    const toggleYear = y => {
      if(activeSet.has(y)) activeSet.delete(y);
      else activeSet.add(y);
      NPD_UI.years = [...activeSet].sort((a, b) => b - a);
      NPD_UI.catLimit = 200;
      NPD_CACHE = null;
      renderNpdTab();
    };
    const pills = [
      h('button', {
        type: 'button', class: 'npd-year-pill' + (isAll ? ' on' : ''),
        onclick: () => { if(!isAll){ NPD_UI.years = []; NPD_UI.catLimit = 200; NPD_CACHE = null; renderNpdTab(); } },
      }, '全部年份', h('em', null, nf0.format(cache.totalAllRecords || NPD.records.length))),
      ...ys.list.map(it => h('button', {
        type: 'button',
        class: 'npd-year-pill' + (activeSet.has(it.year) ? ' on' : ''),
        title: `点击按 ${it.year} 年筛选（支持多选）`,
        onclick: () => toggleYear(it.year),
      }, String(it.year), h('em', null, nf0.format(it.count)))),
      ys.noDate > 0 ? h('button', {
        type: 'button',
        class: 'npd-year-pill' + (activeSet.has(0) ? ' on' : ''),
        onclick: () => toggleYear(0),
      }, '无日期', h('em', null, nf0.format(ys.noDate))) : null,
    ];
    const meta = !isAll ? h('span', { class: 'npd-year-meta' },
      `当前视图：${nf0.format(cache.diff.records.length)} / ${nf0.format(cache.totalAllRecords || NPD.records.length)} 款`,
      h('button', {
        type: 'button', class: 'link',
        onclick: () => { NPD_UI.years = []; NPD_UI.catLimit = 200; NPD_CACHE = null; renderNpdTab(); },
      }, '重置年份')) : h('span', { class: 'npd-year-meta' }, '支持单选或多选上市年份，全局联动雷达 / 新品池 / 辅助定义');
    return h('div', { class: 'npd-year-bar', role: 'group', 'aria-label': '按上市年份筛选' },
      h('span', { class: 'npd-year-lbl' }, '上市年份'),
      ...pills,
      meta);
  })() : null;

  const importBriefBanner = NPD_UI.lastImportBrief ? (() => {
    const b = NPD_UI.lastImportBrief;
    return h('div', { class: 'imp-brief', style: 'margin-bottom:0' },
      h('div', { class: 'imp-brief-hd' },
        h('span', null, `⚡ EPREL 本期导入增量快报（${b.files}）`),
        h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { NPD_UI.lastImportBrief = null; renderNpdTab(); } }, '× 关闭')),
      h('div', { class: 'imp-brief-grid' },
        h('div', { class: 'imp-brief-stat' }, h('span', null, '新增 / 更新'), h('b', { class: 'up' }, `+${nf0.format(b.added)} / ${nf0.format(b.updated)}`)),
        h('div', { class: 'imp-brief-stat' }, h('span', null, '库内未上盘新品'), h('b', null, `${nf0.format(b.unlaunched)} 款`)),
        h('div', { class: 'imp-brief-stat' }, h('span', null, 'A/B 级高能效竞品平台'), h('b', null, `${nf0.format(b.highEffRival)} 个`)),
        b.topGroup ? h('div', { class: 'imp-brief-stat' }, h('span', null, '未上盘最密集集团'), h('b', null, `${b.topGroup} (${b.topGroupCount})`)) : null,
        h('div', { class: 'imp-brief-stat' }, h('span', null, '高危主动预警'), h('b', { class: b.highAlerts ? 'down' : '' }, `${b.highAlerts} 条`))),
      h('div', { class: 'imp-brief-acts' },
        h('button', { type: 'button', class: 'btn sm primary', onclick: () => { NPD_UI.subtab = 'catalog'; NPD_UI.catStatus = 'unlaunched'; NPD_UI.catGroup = 'ALL'; NPD_UI.catEec = 'ALL'; renderNpdTab(); } }, '看未上盘新品'),
        b.highEffRival > 0 ? h('button', { type: 'button', class: 'btn sm', onclick: () => { NPD_UI.subtab = 'catalog'; NPD_UI.catStatus = 'unlaunched'; NPD_UI.catEec = 'A'; NPD_UI.catGroup = 'ALL'; renderNpdTab(); } }, '看 A 级竞品') : null,
        b.topGroup ? h('button', { type: 'button', class: 'btn sm', onclick: () => { NPD_UI.subtab = 'catalog'; NPD_UI.catStatus = 'unlaunched'; NPD_UI.catGroup = b.topGroup; NPD_UI.catEec = 'ALL'; renderNpdTab(); } }, `看 ${b.topGroup} 新品`) : null,
        b.highAlerts > 0 ? h('button', { type: 'button', class: 'btn sm', onclick: () => { NPD_UI.subtab = 'radar'; NPD_UI.alertFilter = 'high'; renderNpdTab(); } }, '看高危预警') : null));
  })() : null;

  const stage = h('div', { class: 'npd-stage' }, toolbar, yearBar, progBanner, importBriefBanner);
  if(NPD_UI.subtab === 'radar') renderNpdRadarPane(stage, cache);
  else if(NPD_UI.subtab === 'catalog') renderNpdCatalogPane(stage, cache);
  else if(NPD_UI.subtab === 'sites') renderNpdSitesPane(stage, cache);
  else renderNpdDefinerPane(stage, cache);

  host.append(stage);

  if(typeof TAB_DIRTY !== 'undefined'){
    TAB_DIRTY.npd = false;
    TAB_RENDERED.npd = true;
  }
  maybeAutoSyncEprel();
}
/* ===== END 11-npd.js ===== */
