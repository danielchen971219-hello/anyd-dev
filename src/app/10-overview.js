/* ===== BEGIN 10-overview.js ===== */
/* AnyD 应用模块 · 10-overview.js — 国家/区域大盘分析故事板、离线交互地图、核心 KPI、诊断矩阵、分析图插入与 PNG/PPT 导出 */

const OV = { market:'ALL', period:null, compare:'yoy', metric:'units', shareMode:'', mapStyle:'political', focus:'', present:false };
const OV_CHARTS = [];
let OV_MAP_CHART = null;
let OV_LAST_DATA = null;
const OV_UNDO = [], OV_REDO = [];

function ovSnap(){
  return {
    market: OV.market,
    period: OV.period ? clone(OV.period) : null,
    compare: OV.compare,
    metric: OV.metric,
    shareMode: ovShareMode(),
    mapStyle: OV.mapStyle,
    focus: OV.focus,
    pins: clone(ovPinsMap()),
    notes: clone(ovNotesMap()),
  };
}
function ovPushUndo(label){
  OV_UNDO.push({snap: ovSnap(), label: String(label || '上一步操作')});
  if(OV_UNDO.length > 20) OV_UNDO.shift();
  OV_REDO.length = 0;
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
}
function ovApplySnap(snap){
  if(!snap) return;
  OV.market = snap.market || 'ALL';
  OV.period = snap.period ? clone(snap.period) : null;
  OV.compare = snap.compare || 'yoy';
  OV.metric = snap.metric || 'units';
  OV.shareMode = snap.shareMode === 'eur' && DS && DS.cols.EUR ? 'eur' : 'units';
  ls.set('overviewShareMode', OV.shareMode);
  OV.mapStyle = snap.mapStyle || 'political';
  OV.focus = snap.focus || '';
  saveOvPins(snap.pins || {});
  saveOvNotes(snap.notes || {});
  renderOverviewTab();
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
}
function ovUndo(){
  const item = OV_UNDO.pop();
  if(!item){ toast('暂无可撤销的操作'); return false; }
  OV_REDO.push({snap: ovSnap(), label: item.label});
  if(OV_REDO.length > 20) OV_REDO.shift();
  ovApplySnap(item.snap);
  toast('已撤销：' + item.label);
  return true;
}
function ovRedo(){
  const item = OV_REDO.pop();
  if(!item){ toast('暂无可重做的操作'); return false; }
  OV_UNDO.push({snap: ovSnap(), label: item.label});
  if(OV_UNDO.length > 20) OV_UNDO.shift();
  ovApplySnap(item.snap);
  toast('已重做：' + item.label);
  return true;
}

const OV_SHARE_MODES = [
  ['units','量份额'],
  ['eur','额份额'],
];

const OV_MAP_STYLES = [
  ['political','政区定位'],
  ['choropleth','热力设色'],
  ['bubble','气泡分布'],
];

const OV_METRICS = [
  ['units','销量','int'],
  ['eur','销售额','eur'],
  ['asp','均价','eur0'],
  ['focusShare','关注份额','pct'],
  ['yoy','销量同比','gr'],
];
const OV_PERIODS = [
  ['ytd','今年'],
  ['mat','近12月'],
  ['lastyear','去年全年'],
  ['all','全部'],
];

function ovShareMode(){
  if(!DS || !DS.cols.EUR) return 'units';
  const cur = OV.shareMode || ls.get('overviewShareMode', 'units');
  return cur === 'eur' ? 'eur' : 'units';
}
function ovSetShareMode(mode){
  const next = (mode === 'eur' && DS && DS.cols.EUR) ? 'eur' : 'units';
  OV.shareMode = next;
  ls.set('overviewShareMode', next);
  if(next === 'eur' && OV.metric === 'units') OV.metric = 'eur';
  else if(next === 'units' && OV.metric === 'eur') OV.metric = 'units';
  return next;
}
function ovMetricMeta(mKey, sm){
  const base = OV_METRICS.find(m => m[0] === mKey) || OV_METRICS[0];
  const byE = (sm || ovShareMode()) === 'eur' && DS && DS.cols.EUR;
  if(base[0] === 'focusShare') return ['focusShare', byE ? '关注额份额' : '关注量份额', 'pct'];
  if(base[0] === 'yoy') return ['yoy', byE ? '销额同比' : '销量同比', 'gr'];
  return base;
}

/* ---------- 持久化：按国家/区域保存已插入分析图与汇报备注 ---------- */
function ovPinsMap(){
  const raw = ls.get('overviewPins', {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}
function saveOvPins(map){
  ls.set('overviewPins', map || {});
  if(typeof markTabsDirty==='function') markTabsDirty(['overview']);
}
function ovNotesMap(){
  const raw = ls.get('overviewNotes', {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}
function saveOvNotes(map){
  ls.set('overviewNotes', map || {});
  if(typeof markTabsDirty==='function') markTabsDirty(['overview']);
}
function ovMarketList(){
  const C = mktCol();
  return C ? C.labels.filter(l => l !== EMPTY).slice().sort(natCmp) : [];
}
function ovEffectiveMarket(){
  const mkts = ovMarketList();
  if(!mkts.length) return 'ALL';
  if(OV.market && OV.market !== 'ALL' && mkts.includes(OV.market)) return OV.market;
  return 'ALL';
}
function ovEffectivePeriod(){
  if(OV.period && OV.period.k) return OV.period;
  return (STATE && STATE.period) ? clone(STATE.period) : {k:'lastyear'};
}
function ovFocusField(){
  if(F('GROUPF')) return 'GROUPF';
  if(F('GROUP')) return 'GROUP';
  if(F('BRAND')) return 'BRAND';
  return null;
}
function ovFocusCandidates(fk){
  if(!fk || !col(fk)) return [];
  const C = col(fk);
  return C.labels.filter(l => l && l !== EMPTY && l !== OTHER && !PRIM_SKIP.test(String(l).trim())).slice().sort(natCmp);
}
function ovResolveFocus(fk, rankAll){
  if(!fk) return '';
  const cands = ovFocusCandidates(fk);
  if(!cands.length) return '';
  const match = want => {
    if(!want) return '';
    const w = String(want).trim().toLowerCase();
    return cands.find(x => String(x).trim().toLowerCase() === w) || '';
  };
  return match(OV.focus) || match(STATE && STATE.hl) || match('Haier') || (rankAll && rankAll[0] ? rankAll[0].l : cands[0]);
}

function withOvMarket(mkt, fn){
  const want = mkt || 'ALL', prev = CUR_MKT, changed = want !== prev;
  if(changed){ CUR_MKT = want; RANKS.clear(); }
  try{ return fn(); }
  finally{ if(changed){ CUR_MKT = prev; RANKS.clear(); } }
}

/* ---------- 大盘计算引擎：多国地图指标 + 单国/区域 6 KPI + 结构洞察 + 4 诊断图 ---------- */
function ovCalcMarketSnapshot(mkt, per, lo, hi, off, hasPrev, fk, focusVal, shareMode){
  return withOvMarket(mkt, () => {
    const byE = shareMode === 'eur' && !!DS.cols.EUR;
    const m = byE ? 'eur' : 'units';
    const baseCfg = Object.assign(clone(DEFAULT), {measure: m, period: per, compare: 'none', filters: []});
    const cur = kpiCalc(baseCfg, lo, hi, 0);
    const prev = hasPrev ? kpiCalc(baseCfg, lo - off, hi - off, off) : null;
    const gr = (a, b) => prev && b > 0 ? a / b - 1 : NaN;
    const primCur = fk ? primacyStats(baseCfg, fk, 0, false) : null;
    const primPrev = fk && hasPrev ? primacyStats(baseCfg, fk, off, false) : null;
    const primAlt = fk && DS.cols.EUR ? primacyStats(Object.assign({}, baseCfg, {measure: byE ? 'units' : 'eur'}), fk, 0, false) : null;
    const pNow = primCur && primCur.map.get('*');
    const pOld = primPrev && primPrev.map.get('*');
    const pAlt = primAlt && primAlt.map.get('*');
    const fv = focusVal || (pNow && pNow.first ? pNow.first.l : '');
    const findShare = (pObj, tot) => {
      if(!pObj || !fv || !(tot > 0)) return {share: NaN, rank: 0, val: 0};
      const idx = (pObj.all || []).findIndex(x => String(x.l).toLowerCase() === String(fv).toLowerCase());
      if(idx < 0) return {share: 0, rank: 0, val: 0};
      return {share: pObj.all[idx].v / tot, rank: idx + 1, val: pObj.all[idx].v};
    };
    const totCur = byE ? cur.e : cur.u;
    const totPrev = prev ? (byE ? prev.e : prev.u) : 0;
    const totAlt = byE ? cur.u : cur.e;
    const fNow = findShare(pNow, totCur);
    const fOld = prev ? findShare(pOld, totPrev) : {share: NaN, rank: 0, val: 0};
    const fAlt = pAlt ? findShare(pAlt, totAlt) : {share: NaN, rank: 0, val: 0};
    const upm = cur.models > 0 ? cur.u / cur.models : NaN;
    const prevUpm = prev && prev.models > 0 ? prev.u / prev.models : NaN;
    const yoy = gr(cur.u, prev && prev.u);
    const eYoy = gr(cur.e, prev && prev.e);
    return {
      market: mkt,
      shareMode: m,
      u: cur.u, units: cur.u, e: cur.e, eur: cur.e, asp: cur.asp, models: cur.models, brands: cur.brands, upm,
      yoy,
      eYoy,
      activeYoy: byE ? eYoy : yoy,
      aspYoy: gr(cur.asp, prev && prev.asp),
      modelsYoy: gr(cur.models, prev && prev.models),
      upmYoy: gr(upm, prevUpm),
      focusVal: fv,
      focusShare: fNow.share,
      focusRank: fNow.rank,
      focusShareChg: Number.isFinite(fNow.share) && Number.isFinite(fOld.share) ? fNow.share - fOld.share : NaN,
      focusShareU: byE ? fAlt.share : fNow.share,
      focusShareE: DS.cols.EUR ? (byE ? fNow.share : fAlt.share) : NaN,
      altFocusShare: DS.cols.EUR ? fAlt.share : NaN,
      altFocusRank: DS.cols.EUR ? fAlt.rank : 0,
      altFocusLabel: DS.cols.EUR ? (byE ? '量份额' : '额份额') : '',
      prim: pNow || null,
      primPrev: pOld || null,
      topGroup: pNow && pNow.first ? pNow.first.l : '',
      topGroupShare: pNow && pNow.first ? pNow.first.share : NaN,
    };
  });
}

function ovComputeStructure(mkt, per, shareMode){
  return withOvMarket(mkt, () => {
    const m = (shareMode === 'eur' && DS.cols.EUR) ? 'eur' : 'units';
    const chips = [];
    const topDim = (key, label) => {
      if(!F(key)) return null;
      try{
        const r = compute(normCfg({measure: m, show:'pct_total', x:key, s:null, compare:'none', period:per, topX:10, sort:'value', filters:[]}));
        const list = r.sel.x.labels.map((l, i) => ({l, v: r.cur.vx[i], raw: r.cur.rawx[i]})).filter(d => d.l !== OTHER && d.l !== EMPTY && Number.isFinite(d.v) && d.v > 0);
        if(!list.length) return null;
        list.sort((a, b) => b.v - a.v);
        return {label, top: list[0], list};
      }catch(e){ return null; }
    };
    const segg = topDim(F('SEGG') ? 'SEGG' : 'SEG', '主销大类');
    if(segg) chips.push({k:'主销大类', v:`${segg.top.l} (${fmt(segg.top.v,'pct',true)})`, dim: F('SEGG') ? 'SEGG' : 'SEG'});
    const fb = topDim('FB', '安装结构');
    if(fb){
      const fsItem = fb.list.find(d => /^FS/i.test(d.l)), biItem = fb.list.find(d => /^BI/i.test(d.l));
      if(fsItem && biItem) chips.push({k:'独立 / 嵌入', v:`FS ${fmt(fsItem.v,'pct',true)} · BI ${fmt(biItem.v,'pct',true)}`, dim:'FB'});
      else chips.push({k:'安装结构', v:`${fb.top.l} (${fmt(fb.top.v,'pct',true)})`, dim:'FB'});
    }
    const pbKey = F('PB') ? 'PB' : (F('PBAND') ? 'PBAND' : null);
    const pb = pbKey ? topDim(pbKey, '主销价位') : null;
    if(pb) chips.push({k:'主销价位段', v:`${pb.top.l} (${fmt(pb.top.v,'pct',true)})`, dim: pbKey});
    const eec = topDim('EEC', '能效结构');
    if(eec){
      const hiEec = eec.list.filter(d => /^[ABC](\b|\+| |$)/i.test(String(d.l).trim())).reduce((s, d) => s + d.v, 0);
      if(hiEec > 0) chips.push({k:'高能效 (A–C)', v: fmt(hiEec, 'pct', true), dim:'EEC'});
      else chips.push({k:'主销能效', v:`${eec.top.l} (${fmt(eec.top.v,'pct',true)})`, dim:'EEC'});
    }
    return {chips, segg, fb, pb, eec};
  });
}

function ovBuildBullets(snap, struct, countries, targetMkt, cmpLabel, shareMode){
  const out = [];
  const byE = shareMode === 'eur' && !!DS.cols.EUR;
  const mLbl = byE ? '额' : '量';
  const name = targetMkt === 'ALL' ? (countries.length > 1 ? `全部 ${countries.length} 个市场` : (countries[0]?.market || '当前市场')) : targetMkt;
  // 1. 大盘规模与均价走势
  const scaleParts = [`销量 ${fmt(snap.u, 'int', true)} 台` + (Number.isFinite(snap.yoy) ? `（${cmpLabel} ${fmt(snap.yoy, 'gr')}）` : '')];
  if(DS.cols.EUR && Number.isFinite(snap.e)) scaleParts.push(`销售额 ${fmt(snap.e, 'eur', true)}` + (Number.isFinite(snap.eYoy) ? `（${fmt(snap.eYoy, 'gr')}）` : ''));
  if(DS.cols.EUR && Number.isFinite(snap.asp)) scaleParts.push(`均价 ${fmt(snap.asp, 'eur0')}` + (Number.isFinite(snap.aspYoy) ? `（${fmt(snap.aspYoy, 'gr')}）` : ''));
  const valOf = c => byE ? (c.e || 0) : (c.u || 0);
  if(targetMkt === 'ALL' && countries.length > 1){
    const ranked = countries.slice().sort((a, b) => valOf(b) - valOf(a));
    const tot = valOf(snap);
    const share0 = tot > 0 ? valOf(ranked[0]) / tot : NaN;
    out.push(`${name}整体${scaleParts.join('，')}；第一大市场为 ${ranked[0].market}（占总${mLbl} ${fmt(share0, 'pct', true)}）。`);
  }else if(targetMkt !== 'ALL' && countries.length > 1){
    const tot = countries.reduce((s, c) => s + valOf(c), 0);
    const share = tot > 0 ? valOf(snap) / tot : NaN;
    const rankM = countries.slice().sort((a, b) => valOf(b) - valOf(a)).findIndex(c => c.market === targetMkt) + 1;
    out.push(`${name}${scaleParts.join('，')}；占整体区域${byE ? '销额' : '销量'} ${fmt(share, 'pct', true)}（规模排第 ${rankM}/${countries.length}）。`);
  }else{
    out.push(`${name}${scaleParts.join('，')}。`);
  }
  // 2. 竞争格局与关注品牌表现
  if(snap.prim && snap.prim.first){
    const p1 = snap.prim.first, p2 = snap.prim.second;
    let line = `竞争格局（${byE ? '销额' : '销量'}口径）：${p1.l} 居首位（${mLbl}份额 ${fmt(p1.share, 'pct')}）`;
    if(p2 && Number.isFinite(snap.prim.ratio)) line += `，领先第二名 ${p2.l}（${fmt(p2.share, 'pct')}）${fmt(snap.prim.ratio, 'x1')} 倍`;
    if(snap.focusVal && Number.isFinite(snap.focusShare)){
      const chgTxt = Number.isFinite(snap.focusShareChg) ? `，${cmpLabel} ${fmt(snap.focusShareChg, 'pp')}` : '';
      if(String(snap.focusVal).toLowerCase() === String(p1.l).toLowerCase()) line += `；关注对象 ${snap.focusVal} 稳居第 1（${chgTxt ? chgTxt.slice(1) : mLbl + '份额 ' + fmt(snap.focusShare, 'pct')}）`;
      else line += `；关注对象 ${snap.focusVal} 排第 ${snap.focusRank || '–'}，${mLbl}份额 ${fmt(snap.focusShare, 'pct')}${chgTxt}`;
    }
    out.push(line + '。');
  }
  // 3. 品类与价格结构特征
  if(struct && struct.chips.length){
    out.push(`结构特征（按${byE ? '销售额' : '销量'}）：` + struct.chips.map(c => `${c.k} ${c.v}`).join('；') + '。');
  }
  return out;
}

function ovStandardCharts(per, hasPrev, fk, focusVal, shareMode){
  const byE = shareMode === 'eur' && !!DS.cols.EUR;
  const m = byE ? 'eur' : 'units', mLbl = byE ? '额' : '量';
  const list = [];
  list.push({
    id: 'std_trend', title: DS.cols.EUR ? (byE ? '月度大盘走势（销售额 + 均价）' : '月度大盘走势（销量 + 均价）') : '月度销量走势',
    cfg: normCfg({measure: m, show:'value', x:'T_M', s:null, chart:'bar', compare:'none', extras: DS.cols.EUR ? ['asp'] : [], topX:0, sort:'auto', period: per, hl:''}),
  });
  if(fk){
    list.push({
      id: 'std_comp', title: `头部${fieldName(fk)}竞争格局（${mLbl}份额${hasPrev ? ' + 同比变化' : ''}）`,
      cfg: normCfg({measure: m, show:'pct_total', x: fk, s:null, chart:'barh', compare:'none', extras: hasPrev ? ['sharechg'] : (DS.cols.EUR ? ['asp'] : []), topX:8, sort:'value', period: per, hl: focusVal}),
    });
  }
  if(F('SEGG') && F('FB')){
    list.push({
      id: 'std_cat', title: `分类大类 × 独立 / 嵌入式结构（按${mLbl}）`,
      cfg: normCfg({measure: m, show:'pct_total', x:'SEGG', s:'FB', chart:'stackh', compare:'none', extras:[], topX:10, topS:4, sort:'auto', period: per, hl:''}),
    });
  }else if(F('SEG')){
    list.push({
      id: 'std_cat', title: `分类结构占比（按${mLbl}）`,
      cfg: normCfg({measure: m, show:'pct_total', x:'SEG', s:null, chart:'barh', compare:'none', extras: hasPrev ? ['sharechg'] : [], topX:10, sort:'value', period: per, hl:''}),
    });
  }
  const pbKey = F('PB') ? 'PB' : (F('PBAND') ? 'PBAND' : (F('ASP') ? 'ASP' : (F('PRICE') ? 'PRICE' : null)));
  if(pbKey){
    list.push({
      id: 'std_price', title: `${fieldName(pbKey)}分布（按${mLbl}）${hasPrev ? '与同比变化' : ''}`,
      cfg: normCfg({measure: m, show:'pct_total', x: pbKey, s:null, chart:'bar', compare:'none', extras: hasPrev ? ['sharechg'] : [], topX:12, sort:'auto', period: per, hl:''}),
    });
  }
  return list;
}

function computeOverviewData(){
  if(!DS) return null;
  const markets = ovMarketList();
  const targetMkt = ovEffectiveMarket();
  OV.market = targetMkt;
  const shareMode = ovShareMode();
  OV.shareMode = shareMode;
  const per = ovEffectivePeriod();
  const [lo, hi] = resolvePeriod(per);
  const off = OV.compare === 'mom' ? (hi - lo + 1) : 12;
  const hasPrev = lo - off >= 0;
  const cmpLabel = OV.compare === 'mom' ? '环比' : '同比';
  const fk = ovFocusField();
  // 先算整体排名以决定默认 focus
  const baseAll = withOvMarket('ALL', () => fk ? primacyStats(Object.assign(clone(DEFAULT), {measure: shareMode, period: per, filters: []}), fk, 0, false) : null);
  const rankAll = baseAll && baseAll.map.get('*') ? baseAll.map.get('*').all : [];
  const focusVal = ovResolveFocus(fk, rankAll);
  OV.focus = focusVal;

  const countries = markets.map(m => {
    const snap = ovCalcMarketSnapshot(m, per, lo, hi, off, hasPrev, fk, focusVal, shareMode);
    const geo = typeof AnyDGeo !== 'undefined' ? AnyDGeo.resolveCountry(m) : null;
    return Object.assign(snap, {geo});
  });
  const activeSnap = targetMkt === 'ALL'
    ? ovCalcMarketSnapshot('ALL', per, lo, hi, off, hasPrev, fk, focusVal, shareMode)
    : (countries.find(c => c.market === targetMkt) || ovCalcMarketSnapshot(targetMkt, per, lo, hi, off, hasPrev, fk, focusVal, shareMode));
  const struct = ovComputeStructure(targetMkt, per, shareMode);
  const bullets = ovBuildBullets(activeSnap, struct, countries, targetMkt, cmpLabel, shareMode);
  const stdCharts = ovStandardCharts(per, hasPrev, fk, focusVal, shareMode);
  const pins = (ovPinsMap()[targetMkt] || []).slice();
  const note = ovNotesMap()[targetMkt] || '';
  const data = {
    markets, targetMkt, shareMode, per, lo, hi, periodLabel: periodText(lo, hi), off, hasPrev, cmpLabel,
    fk, focusVal, focusList: ovFocusCandidates(fk),
    countries, snap: activeSnap, struct, bullets, stdCharts, pins, note,
  };
  OV_LAST_DATA = data;
  return data;
}

/* ---------- 从分析页或常用分析库插入到大盘 ---------- */
function detectPinTarget(){
  if(CUR_MKT && CUR_MKT !== 'ALL') return CUR_MKT;
  const f = (STATE && STATE.filters || []).find(x => x.key === 'COUNTRY' && x.type === 'values' && !x.exclude && x.values && x.values.length === 1);
  if(f) return String(f.values[0]);
  return 'ALL';
}
function pinChartToOverview(targetMkt, name, cfg, opt){
  opt = opt || {};
  const mkt = targetMkt || 'ALL';
  if(!opt.skipUndo) ovPushUndo('插入分析图「' + String(name || '自定义分析图').trim() + '」');
  const map = clone(ovPinsMap());
  if(!Array.isArray(map[mkt])) map[mkt] = [];
  const id = 'ovp_' + uid();
  const cleanCfg = normCfg(clone(cfg || STATE));
  map[mkt].push({
    id,
    name: String(name || '自定义分析图').trim(),
    cfg: cleanCfg,
    market: opt.sourceMarket || mkt,
    wide: !!opt.wide,
    pinnedAt: new Date().toISOString(),
  });
  saveOvPins(map);
  const mktLbl = mkt === 'ALL' ? '全部区域' : mkt;
  if(!opt.silent) toast(`已插入到「大盘 · ${mktLbl}」`);
  if(!$('#overviewView')?.hidden) renderOverviewTab();
  return {id, market: mkt, count: map[mkt].length};
}
function pinCurrentToOverview(anchor){
  if(!DS || !STATE){ toast('请先加载数据'); return; }
  const defTitle = lastRes ? titleOf(lastRes) : '当前分析图';
  const autoTarget = detectPinTarget();
  const mkts = ovMarketList();
  // 如果当前在「全部市场」且有多个国家，且传入了按钮锚点 → 弹轻菜单选插到全部区域或某个国家
  if(autoTarget === 'ALL' && mkts.length > 1 && anchor){
    const items = [
      {label: '🌍 全部区域（区域总览页）', hint: '插入到全部区域大盘', fn: () => pinChartToOverview('ALL', defTitle, STATE, {sourceMarket: CUR_MKT})},
      ...mkts.map(m => ({label: `📍 ${m}`, hint: `插入到「${m}」大盘`, fn: () => pinChartToOverview(m, defTitle, STATE, {sourceMarket: m})})),
    ];
    menu(anchor, '插入到大盘哪个国家 / 区域？', items);
    return;
  }
  pinChartToOverview(autoTarget, defTitle, STATE, {sourceMarket: autoTarget});
}
function ovRemovePin(targetMkt, pinId){
  const map = clone(ovPinsMap());
  if(!Array.isArray(map[targetMkt]) || !map[targetMkt].some(x => x.id === pinId)) return;
  ovPushUndo('移除已插入图表');
  map[targetMkt] = map[targetMkt].filter(x => x.id !== pinId);
  saveOvPins(map);
  renderOverviewTab();
}
function ovTogglePinWide(targetMkt, pinId){
  const map = clone(ovPinsMap());
  const item = (map[targetMkt] || []).find(x => x.id === pinId);
  if(!item) return;
  ovPushUndo('切换图表宽度');
  item.wide = !item.wide;
  saveOvPins(map);
  renderOverviewTab();
}
function ovMovePin(targetMkt, pinId, dir){
  const map = clone(ovPinsMap());
  const arr = map[targetMkt];
  if(!Array.isArray(arr)) return;
  const i = arr.findIndex(x => x.id === pinId), j = i + dir;
  if(i < 0 || j < 0 || j >= arr.length) return;
  ovPushUndo('调整图表顺序');
  [arr[i], arr[j]] = [arr[j], arr[i]];
  saveOvPins(map);
  renderOverviewTab();
}

/* 弹窗：从当前分析页或常用分析库挑选图表插入本国大盘 */
function openOverviewPinModal(targetMkt){
  const mktLbl = targetMkt === 'ALL' ? '全部区域' : targetMkt;
  const modal = $('#modal'), box = $('#modalBody');
  const inner = $('.modal-box', modal);
  if(inner) inner.classList.remove('xl', 'card-sheet');
  box.innerHTML = '';
  const curName = lastRes ? titleOf(lastRes) : '当前分析页视图';
  const curInp = h('input', {class:'inp', value: curName, placeholder:'卡片标题'});
  const curCard = h('div', {class:'ov-pin-pick-cur'},
    h('div', {class:'ov-pin-pick-h'}, h('b', null, '插入当前「分析」页图表'), h('span', {class:'note'}, `将按「${mktLbl}」口径呈现`)),
    h('div', {class:'ov-pin-pick-row'}, curInp,
      h('button', {class:'btn sm primary', onclick: () => {
        pinChartToOverview(targetMkt, curInp.value.trim() || curName, STATE, {sourceMarket: targetMkt});
        closeModal();
      }}, uiIcEl('pin',13), '立即插入')));

  const libWrap = h('div', {class:'ov-pin-pick-lib'});
  const items = (LIB && LIB.items) ? LIB.items : [];
  if(items.length){
    libWrap.append(h('div', {class:'ov-pin-pick-h', style:'margin-top:14px'}, h('b', null, `从常用分析库选择（${items.length} 条）`)));
    const list = h('div', {class:'ov-pin-pick-list'});
    items.forEach(it => {
      list.append(h('div', {class:'ov-pin-pick-item'},
        h('div', {class:'ov-pin-pick-tx'}, h('b', null, it.name), h('span', {class:'note'}, `${fieldName(it.cfg?.x) || '合计'}${it.cfg?.s ? ' × ' + fieldName(it.cfg.s) : ''}`)),
        h('button', {class:'btn sm', onclick: () => {
          pinChartToOverview(targetMkt, it.name, it.cfg, {sourceMarket: targetMkt});
          closeModal();
        }}, '＋ 插入')));
    });
    libWrap.append(list);
  }else{
    libWrap.append(h('p', {class:'note', style:'margin-top:12px'}, '常用分析库暂时为空；你也可以在「分析」页调整好任意图表后，直接点图表栏右侧的「📌 插入大盘」。'));
  }

  box.append(h('h2', null, `插入分析图到「${mktLbl}」大盘`), curCard, libWrap);
  modal.hidden = false;
}

/* ---------- 地图 ECharts Option 构建（页面交互 + 浅色导出共用） ---------- */
function ovLightTokens(){
  return {
    surface:'#ffffff', ink:'#1d1d1f', ink2:'#424245', muted:'#6e6e73', grid:'#ebe9e4', axis:'#d2d2d7', border:'#e5e5ea',
    s:['#015aaa','#d96b27','#0f766e','#7c3aed','#c2410c','#2563eb','#be123c','#475569'],
    other:'#94a3b8', hlmute:'#d4d8df', seqLo:'#dbeafe', seqHi:'#015aaa',
    neg:'#c9362b', mid:'#f4f3ef', pos:'#15803d', font:'-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif',
  };
}

function buildOverviewMapOption(data, T, forExport){
  const geo = typeof AnyDGeo !== 'undefined' ? AnyDGeo : null;
  if(!geo) return null;
  const style = ['political','choropleth','bubble'].includes(OV.mapStyle) ? OV.mapStyle : 'political';
  const metricMeta = ovMetricMeta(OV.metric, data.shareMode);
  const [mKey, mLabel, mFmt] = metricMeta;
  const rawNames = data.countries.map(c => c.market);
  const scope = geo.autoScope(rawNames);
  const mapName = geo.ensureEchartsMap(typeof echarts !== 'undefined' ? echarts : null, scope);
  const vp = geo.computeViewport(scope, rawNames, data.targetMkt === 'ALL' ? null : data.targetMkt);
  const nameMap = geo.nameMapOf(scope, rawNames);
  const isDelta = mKey === 'yoy';
  const pinsAll = ovPinsMap();

  const mapped = data.countries.filter(c => c.geo).map(c => {
    const val = mKey === 'yoy' ? c.activeYoy : c[mKey];
    const pinCnt = (pinsAll[c.market] || []).length;
    return {c, val: Number.isFinite(val) ? val : null, pinCnt, mapLabel: nameMap[c.geo.code] || c.market};
  });
  const validVals = mapped.map(d => d.val).filter(Number.isFinite);
  let mn = validVals.length ? Math.min(...validVals) : 0;
  let mx = validVals.length ? Math.max(...validVals) : 1;
  const absMax = Math.max(Math.abs(mn), Math.abs(mx)) || 0.1;
  const lo = isDelta ? -absMax : (mn === mx ? 0 : Math.min(0, mn));
  const hi = isDelta ? absMax : (mx > lo ? mx : lo + 1);

  const isDark = !forExport && T.surface && /^#(0|1|2)/i.test(T.surface);
  const activeCodes = mapped.map(d => d.c.geo.code);
  const focusItem = data.targetMkt !== 'ALL' ? mapped.find(d => d.c.market === data.targetMkt) : null;
  const focusCode = focusItem ? focusItem.c.geo.code : null;
  const oceanBg = isDark ? '#111827' : '#f4f7fb';
  const neutralArea = isDark ? '#1e2633' : '#edf2f7';
  const neutralBorder = isDark ? '#334155' : '#cbd5e1';
  const polBorder = isDark ? 'rgba(15,23,42,0.78)' : 'rgba(255,255,255,0.88)';

  const pillBg = isDark ? 'rgba(15,23,42,0.86)' : 'rgba(255,255,255,0.92)';
  const pillBorder = isSel => isSel ? '#dc2626' : (isDark ? 'rgba(148,163,184,0.35)' : 'rgba(15,23,42,0.16)');

  const mapData = mapped.map(d => {
    const isSel = !!focusItem && d.c.market === focusItem.c.market;
    const tNorm = d.val == null ? 0 : (isDelta ? Math.abs(d.val) / absMax : (d.val - lo) / ((hi - lo) || 1));
    const brightText = tNorm > 0.56;
    const valStr = d.val == null ? '—' : fmt(d.val, mFmt, true);
    const pinTag = d.pinCnt ? ` 📌${d.pinCnt}` : '';
    const morandiFill = isDark ? d.c.geo.darkColor : d.c.geo.color;

    if(style === 'political'){
      return {
        name: d.mapLabel,
        value: d.val,
        _market: d.c.market,
        _row: d.c,
        _pinCnt: d.pinCnt,
        itemStyle: {
          areaColor: morandiFill,
          opacity: focusCode && !isSel ? 0.72 : 1,
          borderColor: isSel ? (isDark ? '#f8fafc' : '#1e293b') : polBorder,
          borderWidth: isSel ? 2.0 : 0.9,
          shadowBlur: isSel ? 14 : 0,
          shadowColor: isSel ? (isDark ? 'rgba(248,250,252,0.3)' : 'rgba(15,23,42,0.32)') : 'transparent',
        },
        label: {
          show: true,
          backgroundColor: pillBg,
          borderColor: pillBorder(isSel),
          borderWidth: isSel ? 1.2 : 0.75,
          borderRadius: 6,
          padding: [3, 6],
          shadowBlur: 6,
          shadowColor: isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.12)',
          formatter: `{n|${d.c.market}${pinTag}}\n{v|${valStr}}`,
          rich: {
            n: {color: T.ink, fontWeight: isSel ? 700 : 600, fontSize: isSel ? 11 : 10, lineHeight: 14, align: 'center'},
            v: {color: isSel ? '#dc2626' : T.s[0], fontWeight: 700, fontSize: isSel ? 11 : 10, lineHeight: 13, align: 'center'},
          },
        },
      };
    }

    if(style === 'bubble'){
      return {
        name: d.mapLabel,
        value: d.val,
        _market: d.c.market,
        _row: d.c,
        _pinCnt: d.pinCnt,
        itemStyle: {
          areaColor: morandiFill,
          opacity: focusCode && !isSel ? 0.55 : 0.82,
          borderColor: isSel ? (isDark ? '#f8fafc' : '#1e293b') : polBorder,
          borderWidth: isSel ? 1.8 : 0.75,
        },
        label: {show: false},
      };
    }

    // choropleth 热力设色
    return {
      name: d.mapLabel,
      value: d.val,
      _market: d.c.market,
      _row: d.c,
      _pinCnt: d.pinCnt,
      itemStyle: isSel
        ? {borderColor: '#dc2626', borderWidth: 2.2, shadowBlur: 14, shadowColor: isDark ? 'rgba(248,113,113,.35)' : 'rgba(220,38,38,.28)'}
        : (focusCode ? {opacity: 0.52} : undefined),
      label: {
        show: true,
        color: brightText ? '#ffffff' : T.ink,
        textShadowColor: brightText ? 'rgba(0,0,0,.42)' : 'transparent',
        textShadowBlur: brightText ? 3 : 0,
        formatter: `{n|${d.c.market}${pinTag}}\n{v|${valStr}}`,
        rich: {
          n: {fontWeight: isSel ? 700 : 600, fontSize: isSel ? 12 : 10, lineHeight: 15},
          v: {fontWeight: 600, fontSize: isSel ? 11 : 10, lineHeight: 14},
        },
      },
    };
  });

  const bubbleData = style === 'bubble' ? mapped.filter(d => d.val != null).map(d => {
    const isSel = !!focusItem && d.c.market === focusItem.c.market;
    const mag = Math.abs(d.val);
    const sz = Math.max(18, Math.min(58, Math.round(16 + Math.sqrt(mag / absMax) * 40)));
    const colr = isDelta ? (d.val >= 0 ? T.pos : T.neg) : (isSel ? '#dc2626' : (T.s[0] || '#015aaa'));
    const valStr = fmt(d.val, mFmt, true);
    const pinTag = d.pinCnt ? ` 📌${d.pinCnt}` : '';
    return {
      name: d.c.market,
      value: [d.c.geo.center[0], d.c.geo.center[1], d.val],
      symbolSize: sz,
      _market: d.c.market,
      _row: d.c,
      _pinCnt: d.pinCnt,
      itemStyle: {
        color: colr,
        opacity: focusCode && !isSel ? 0.58 : 0.84,
        borderColor: '#ffffff',
        borderWidth: isSel ? 2.4 : 1.6,
        shadowBlur: 10,
        shadowColor: 'rgba(15,23,42,0.24)',
      },
      label: {
        show: true,
        position: sz >= 42 ? 'inside' : 'top',
        distance: 5,
        backgroundColor: sz >= 42 ? 'transparent' : pillBg,
        borderColor: sz >= 42 ? 'transparent' : pillBorder(isSel),
        borderWidth: sz >= 42 ? 0 : 0.7,
        borderRadius: 5,
        padding: sz >= 42 ? 0 : [2, 5],
        formatter: `{n|${d.c.market}${pinTag}}\n{v|${valStr}}`,
        rich: {
          n: {color: sz >= 42 ? '#ffffff' : T.ink, fontWeight: 700, fontSize: 10, lineHeight: 13, align: 'center', textShadowColor: sz >= 42 ? 'rgba(0,0,0,0.4)' : 'transparent', textShadowBlur: sz >= 42 ? 2 : 0},
          v: {color: sz >= 42 ? '#ffffff' : colr, fontWeight: 600, fontSize: 10, lineHeight: 13, align: 'center', textShadowColor: sz >= 42 ? 'rgba(0,0,0,0.4)' : 'transparent', textShadowBlur: sz >= 42 ? 2 : 0},
        },
      },
    };
  }) : [];

  // 单国聚焦红旗标志（完全复刻参考图的红色定位旗标）
  const flagData = focusItem ? [{
    name: focusItem.c.market,
    value: [focusItem.c.geo.center[0], focusItem.c.geo.center[1]],
    _market: focusItem.c.market,
    _row: focusItem.c,
    _pinCnt: focusItem.pinCnt,
  }] : [];

  const pinMarkers = mapped.filter(d => d.pinCnt > 0 && (!focusItem || d.c.market !== focusItem.c.market) && style !== 'bubble').map(d => ({
    name: d.c.market,
    value: [d.c.geo.center[0] + (scope === 'europe' ? 1.4 : 3.2), d.c.geo.center[1] + (scope === 'europe' ? 1.2 : 2.8), d.pinCnt],
    _market: d.c.market,
    _pinCnt: d.pinCnt,
  }));

  const ttBase = {
    confine: true, backgroundColor: T.surface, borderColor: T.border, borderWidth: 1, padding: [9, 12],
    textStyle: {color: T.ink, fontSize: 12, fontFamily: T.font},
    extraCssText: 'box-shadow:0 8px 24px rgba(0,0,0,.16);border-radius:10px;',
  };
  const ttRow = (lbl, val) => `<div class="tt-r"><span>${esc(lbl)}</span><b style="margin-left:auto">${esc(val)}</b></div>`;

  const option = {
    backgroundColor: oceanBg,
    animationDuration: forExport ? 0 : 280,
    animationDurationUpdate: forExport ? 0 : 260,
    textStyle: {fontFamily: T.font, color: T.ink2, fontSize: 11},
    tooltip: Object.assign({
      trigger: 'item',
      formatter: p => {
        const d = p.data;
        if(!d || !d._row){
          return `<div class="tt-h">${esc(p.name)}</div><div class="tt-r"><span>当前数据暂无该国家记录</span></div>`;
        }
        const r = d._row;
        const byE = data.shareMode === 'eur' && !!DS.cols.EUR, mLbl = byE ? '额' : '量';
        const altHint = r.altFocusLabel && Number.isFinite(r.altFocusShare) ? ` · ${r.altFocusLabel} ${fmt(r.altFocusShare, 'pct')}` : '';
        const rows = [
          ttRow('销量', `${fmt(r.u, 'int', true)} 台${Number.isFinite(r.yoy) ? ' (' + fmt(r.yoy, 'gr') + ')' : ''}`),
          ...(DS.cols.EUR ? [
            ttRow('销售额', `${fmt(r.e, 'eur', true)}${Number.isFinite(r.eYoy) ? ' (' + fmt(r.eYoy, 'gr') + ')' : ''}`),
            ttRow('均价', fmt(r.asp, 'eur0')),
          ] : []),
          ...(r.focusVal && Number.isFinite(r.focusShare) ? [ttRow(`${r.focusVal} ${mLbl}份额`, `${fmt(r.focusShare, 'pct')}${r.focusRank ? ' (#' + r.focusRank + ')' : ''}${altHint}`)] : []),
          ...(r.topGroup ? [ttRow(`市场第 1 (${mLbl})`, `${r.topGroup} (${fmt(r.topGroupShare, 'pct', true)})`)] : []),
          ...(d._pinCnt ? [ttRow('已插入分析图', `${d._pinCnt} 张`)] : []),
        ];
        const hint = data.targetMkt === r.market ? '再次点击返回区域总览' : '点击进入本国大盘解读';
        return `<div class="tt-h">${esc(r.market)}</div>${rows.join('')}<div class="tt-foot">${hint}</div>`;
      },
    }, ttBase),
    geo: {
      map: mapName,
      roam: !forExport,
      center: vp.center,
      zoom: vp.zoom,
      aspectScale: scope === 'europe' ? 0.72 : 0.75,
      nameMap,
      top: 12, bottom: style === 'choropleth' ? 40 : 14, left: 12, right: 12,
      itemStyle: {
        areaColor: style === 'choropleth' ? neutralArea : (isDark ? '#253142' : '#dfe6ee'),
        borderColor: style === 'choropleth' ? neutralBorder : polBorder,
        borderWidth: 0.75,
        shadowColor: isDark ? 'rgba(0,0,0,0.42)' : 'rgba(15,23,42,0.13)',
        shadowBlur: style === 'choropleth' ? 4 : 10,
        shadowOffsetY: style === 'choropleth' ? 1 : 3,
      },
      emphasis: {
        label: {show: true, color: T.ink, fontWeight: 700},
        itemStyle: {areaColor: style === 'choropleth' ? (T.s[1] || '#d96b27') : undefined, borderColor: T.ink, borderWidth: 1.5, opacity: 1},
      },
      label: {show: false},
      regions: style === 'choropleth' ? [] : geo.politicalRegions(scope, isDark, activeCodes, focusCode, nameMap),
    },
    series: [
      {
        type: 'map',
        geoIndex: 0,
        name: mLabel,
        data: mapData,
      },
      ...(bubbleData.length ? [{
        type: 'scatter',
        coordinateSystem: 'geo',
        z: 7,
        name: mLabel + '气泡',
        data: bubbleData,
      }] : []),
      ...(flagData.length ? [{
        type: 'scatter',
        coordinateSystem: 'geo',
        z: 10,
        name: '当前聚焦国家',
        symbol: geo.FLAG_SVG_PATH || 'pin',
        symbolSize: [28, 34],
        symbolOffset: [9, -16],
        itemStyle: {
          color: '#dc2626',
          borderColor: '#7f1d1d',
          borderWidth: 0.9,
          shadowBlur: 8,
          shadowColor: 'rgba(15,23,42,0.38)',
        },
        emphasis: {scale: 1.15},
        data: flagData,
      }] : []),
      ...(pinMarkers.length ? [{
        type: 'scatter',
        coordinateSystem: 'geo',
        z: 8,
        symbol: 'pin',
        symbolSize: 22,
        itemStyle: {color: T.s[1] || '#d96b27', borderColor: '#ffffff', borderWidth: 1.3, shadowBlur: 6, shadowColor: 'rgba(0,0,0,.22)'},
        label: {show: true, formatter: p => String(p.value[2]), color: '#ffffff', fontSize: 9, fontWeight: 700, offset: [0, -2]},
        tooltip: {formatter: p => `<div class="tt-h">${esc(p.name)}</div><div class="tt-r"><span>已插入自定义分析图</span><b style="margin-left:auto">${p.value[2]} 张</b></div>`},
        data: pinMarkers,
      }] : []),
    ],
  };

  if(style === 'choropleth'){
    option.visualMap = {
      seriesIndex: 0,
      min: lo, max: hi, calculable: false, orient: 'horizontal', left: 16, bottom: 8,
      itemWidth: 10, itemHeight: 140,
      textStyle: {color: T.muted, fontSize: 10},
      formatter: axisFmt(mFmt),
      inRange: {color: isDelta ? [T.neg, T.mid, T.pos] : [T.seqLo, T.seqHi]},
    };
  }
  return option;
}

/* ---------- 清理 & 缩放管理 ---------- */
function disposeOverviewCharts(){
  if(OV_MAP_CHART){ try{ OV_MAP_CHART.dispose(); }catch(e){} OV_MAP_CHART = null; }
  while(OV_CHARTS.length){ const c = OV_CHARTS.pop(); try{ c.dispose(); }catch(e){} }
}
function resizeOverviewCharts(){
  if(OV_MAP_CHART && !OV_MAP_CHART.isDisposed()) OV_MAP_CHART.resize();
  OV_CHARTS.forEach(c => { if(c && !c.isDisposed()) c.resize(); });
}

/* ---------- 全屏演示模式 ---------- */
function setOverviewPresent(on){
  OV.present = !!on;
  document.body.classList.toggle('ov-present', OV.present);
  const el = $('#overviewView');
  if(el) el.classList.toggle('present', OV.present);
  setTimeout(resizeOverviewCharts, 80);
}
window.addEventListener('keydown', e => {
  if(e.key === 'Escape' && OV.present) setOverviewPresent(false);
});

/* ---------- 跳转到分析页深钻 / 对阵页 ---------- */
function ovJumpToExplore(mkt, cfg){
  if(typeof navigateWithContext === 'function') return navigateWithContext('explore', { market: mkt, cfg });
  if(mkt) { CUR_MKT = mkt; ls.set('market', CUR_MKT); RANKS.clear(); }
  if(cfg) STATE = normCfg(clone(cfg));
  ACTIVE_ITEM = null;
  dropStaleFilters();
  setTab('explore');
  render();
}
function ovJumpToLineup(mkt, per){
  if(typeof navigateWithContext === 'function') return navigateWithContext('lineup', { market: mkt, period: per });
  const lu = typeof activeLineup === 'function' ? activeLineup() : null;
  if(lu && mkt){ lu.market = mkt; if(per) lu.period = clone(per); if(typeof saveLineups === 'function') saveLineups(); }
  setTab('lineup');
}

/* ---------- 渲染单张小图卡（4 诊断图 & 已插入分析图共用） ---------- */
function ovRenderMiniCard(opts){
  const {title, subtitle, cfg, mkt, T, wide, isPin, pinId, targetMkt, idx, total} = opts;
  const card = h('article', {class:'card ov-card' + (wide ? ' wide' : '') + (isPin ? ' is-pin' : '')});
  const acts = h('div', {class:'ov-card-acts'});
  if(isPin){
    if(idx > 0) acts.append(h('button', {class:'btn sm ghost', title:'前移', onclick: () => ovMovePin(targetMkt, pinId, -1)}, '←'));
    if(idx < total - 1) acts.append(h('button', {class:'btn sm ghost', title:'后移', onclick: () => ovMovePin(targetMkt, pinId, 1)}, '→'));
    acts.append(h('button', {class:'btn sm ghost', title: wide ? '切换为半宽' : '切换为通栏大卡', onclick: () => ovTogglePinWide(targetMkt, pinId)}, wide ? '半宽' : '通栏'));
  }
  acts.append(h('button', {class:'btn sm ghost', title:'带当前国家和口径跳转到「分析」页继续深钻', onclick: () => ovJumpToExplore(mkt, cfg)}, '↗ 深钻'));
  if(isPin){
    acts.append(h('button', {class:'btn sm ghost ov-del', title:'从本国大盘移除', onclick: () => ovRemovePin(targetMkt, pinId)}, '×'));
  }
  const head = h('div', {class:'ov-card-h'},
    h('div', {class:'ov-card-tl'}, h('h3', null, title), subtitle ? h('p', {class:'note'}, subtitle) : null),
    acts);
  const body = h('div', {class:'ov-card-body'});
  card.append(head, body);

  requestAnimationFrame(() => {
    if(!card.isConnected) return;
    try{
      const res = withOvMarket(mkt, () => enrich(compute(normCfg(cfg))));
      const spec = chartSpec(res, T, true);
      if(spec.type === 'hero'){
        const k = res.show === 'value' ? res.M.fmt : 'pct';
        body.append(h('div', {class:'ov-mini-hero'}, h('b', null, fmt(res.cur.vt, k)), h('span', null, res.M.label)));
        return;
      }
      if(spec.type === 'table'){
        const tb = tableOf(res);
        const rows = tb.rows.slice(0, 6);
        body.append(h('div', {class:'ov-mini-tbl-wrap'},
          h('table', {class:'ov-mini-tbl'},
            h('thead', null, h('tr', null, ...tb.head.slice(0, 4).map(x => h('th', null, x)))),
            h('tbody', null, ...rows.map(r => h('tr', null, ...r.slice(0, 4).map(cl => h('td', null, cl.t !== undefined ? cl.t : fmt(cl.n, cl.k, true)))))))));
        return;
      }
      if(!window.echarts){ body.textContent = '图表库未加载'; return; }
      const ch = h('div', {class:'ov-chart'});
      body.append(ch);
      const ec = echarts.init(ch, null, {renderer:'canvas'});
      OV_CHARTS.push(ec);
      spec.option.animationDuration = 220;
      ec.setOption(spec.option, true);
    }catch(e){
      body.append(h('div', {class:'note', style:'padding:16px'}, '该视图在当前口径下暂无数据：' + (e.message || e)));
    }
  });
  return card;
}

/* ---------- 离屏浅色高分抓图（确保深色主题下导出 PNG / PPT 依然白底清晰） ---------- */
function ovCaptureLightChartPng(option, width, height){
  if(!window.echarts || !option) return null;
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-99999px;top:0;width:${width}px;height:${height}px;background:#ffffff;pointer-events:none;z-index:-1`;
  document.body.appendChild(host);
  let ec = null;
  try{
    ec = echarts.init(host, null, {renderer:'canvas', width, height});
    const opt = Object.assign({}, option, {animation: false});
    ec.setOption(opt, true);
    return ec.getDataURL({type:'png', pixelRatio:2, backgroundColor:'#ffffff'});
  }catch(e){
    console.warn('大盘抓图失败', e);
    return null;
  }finally{
    if(ec){ try{ ec.dispose(); }catch(e){} }
    host.remove();
  }
}

/* ---------- 导出 2x 高清概览 PNG ---------- */
function ovWrapText(ctx, text, maxW){
  const lines = [];
  let cur = '';
  for(const ch of String(text || '')){
    if(ch === '\n'){ lines.push(cur); cur = ''; continue; }
    if(ctx.measureText(cur + ch).width > maxW && cur){ lines.push(cur); cur = ch; }
    else cur += ch;
  }
  if(cur) lines.push(cur);
  return lines;
}

async function buildOverviewPngArtifact(){
  const data = OV_LAST_DATA || computeOverviewData();
  if(!data) return null;
  const targetTitle = data.targetMkt === 'ALL' ? '区域大盘总览' : `${data.targetMkt} 国家大盘`;
  const fullTitle = `${targetTitle}（${data.periodLabel}）`;
  const LT = ovLightTokens();
  const mapOpt = buildOverviewMapOption(data, LT, true);
  const mapUrl = mapOpt ? ovCaptureLightChartPng(mapOpt, 760, 560) : null;

  const W = 1600, H = 900;
  const canvas = document.createElement('canvas');
  canvas.width = W * 2; canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const ff = '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif';
  const rrect = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  // 背景 & 顶部色条
  ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#015aaa'; ctx.fillRect(0, 0, W, 6);

  // 标题区
  ctx.fillStyle = '#0f172a'; ctx.font = `700 28px ${ff}`;
  ctx.fillText(fullTitle, 44, 54);
  const mMeta = ovMetricMeta(OV.metric, data.shareMode);
  const smLabel = data.shareMode === 'eur' ? '销售额份额' : '销售量份额';
  ctx.fillStyle = '#64748b'; ctx.font = `500 14px ${ff}`;
  ctx.fillText(`份额口径：${smLabel}  ·  地图着色：${mMeta[1]}  ·  关注对象：${data.focusVal || '全部'}  ·  对比：${data.cmpLabel}`, 44, 80);

  // 左：地图容器
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2;
  rrect(44, 102, 740, 738, 14); ctx.fill(); ctx.stroke();
  if(mapUrl){
    await new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const pad = 16, boxW = 740 - pad * 2, boxH = 738 - pad * 2;
        const sc = Math.min(boxW / img.width, boxH / img.height);
        const dw = img.width * sc, dh = img.height * sc;
        ctx.drawImage(img, 44 + (740 - dw) / 2, 102 + (738 - dh) / 2, dw, dh);
        resolve();
      };
      img.onerror = resolve;
      img.src = mapUrl;
    });
  }

  // 右上：核心结论与备注
  const rx = 812, rw = 744;
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#e2e8f0';
  rrect(rx, 102, rw, 300, 14); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#015aaa'; ctx.font = `700 15px ${ff}`;
  ctx.fillText('核心解读摘要', rx + 24, 134);
  let ty = 164;
  ctx.fillStyle = '#1e293b'; ctx.font = `500 14px ${ff}`;
  data.bullets.forEach(b => {
    const ls2 = ovWrapText(ctx, '• ' + b, rw - 48);
    ls2.slice(0, 2).forEach(ln => { ctx.fillText(ln, rx + 24, ty); ty += 22; });
    ty += 4;
  });
  if(data.note && data.note.trim()){
    ty += 6;
    ctx.fillStyle = '#0f766e'; ctx.font = `600 13px ${ff}`;
    ctx.fillText('汇报备注：', rx + 24, ty); ty += 20;
    ctx.fillStyle = '#334155'; ctx.font = `400 13px ${ff}`;
    ovWrapText(ctx, data.note.trim(), rw - 48).slice(0, 3).forEach(ln => { ctx.fillText(ln, rx + 24, ty); ty += 19; });
  }

  // 右下：6 个核心 KPI 卡片 (2×3)
  const kpis = ovKpiTilesData(data);
  const kw = (rw - 24) / 3, kh = 152;
  kpis.forEach((k, i) => {
    const colI = i % 3, rowI = Math.floor(i / 3);
    const kx = rx + colI * (kw + 12), ky = 422 + rowI * (kh + 14);
    ctx.fillStyle = k.focus ? '#eff6ff' : '#ffffff';
    ctx.strokeStyle = k.focus ? '#93c5fd' : '#e2e8f0';
    rrect(kx, ky, kw, kh, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#64748b'; ctx.font = `600 13px ${ff}`;
    ctx.fillText(k.label, kx + 18, ky + 32);
    ctx.fillStyle = '#0f172a'; ctx.font = `700 26px ${ff}`;
    ctx.fillText(k.val, kx + 18, ky + 78);
    ctx.fillStyle = k.dir === 'up' ? '#15803d' : k.dir === 'down' ? '#dc2626' : '#64748b';
    ctx.font = `600 13px ${ff}`;
    ctx.fillText(k.sub || '—', kx + 18, ky + 114);
    if(k.extra){
      ctx.fillStyle = '#64748b'; ctx.font = `400 12px ${ff}`;
      ctx.fillText(k.extra, kx + 18, ky + 136);
    }
  });

  // 底部结构标签条
  if(data.struct && data.struct.chips.length){
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#e2e8f0';
    rrect(rx, 756, rw, 84, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#475569'; ctx.font = `600 12px ${ff}`;
    ctx.fillText('品类与价位结构亮点', rx + 20, 782);
    ctx.fillStyle = '#0f172a'; ctx.font = `500 13px ${ff}`;
    const line = data.struct.chips.map(c => `${c.k}：${c.v}`).join('   |   ');
    ctx.fillText(ovWrapText(ctx, line, rw - 40)[0] || '', rx + 20, 814);
  }

  // 页脚
  ctx.fillStyle = '#94a3b8'; ctx.font = `500 12px ${ff}`;
  ctx.fillText(`AnyD for GfK v${AnyDVersion.app} · 离线大盘分析故事板`, 44, 874);

  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  return blob ? { name: `${safeName(fullTitle)}.png`, blob } : null;
}

async function exportOverviewPng(copyOnly){
  const art = await buildOverviewPngArtifact();
  if(!art){ toast('暂无可导出的大盘数据'); return null; }
  if(copyOnly){
    try{
      if(navigator.clipboard && typeof ClipboardItem !== 'undefined'){
        await navigator.clipboard.write([new ClipboardItem({'image/png': art.blob})]);
        toast('已复制大盘高清图到剪贴板，可直接粘贴到企微 / PPT');
        return true;
      }
    }catch(e){}
    toast('当前浏览器不支持写剪贴板，已自动保存为高清 PNG');
  }
  return exportOut('chart', art.name, art.blob, '大盘分析');
}

/* ---------- 导出 16:9 原生 PPTX（第 1 页地图+结论+KPI，后续页 2×2 诊断图与已插入分析图） ---------- */
async function buildOverviewPptxArtifact(onStage){
  if(!window.AnyDPPT || !AnyDPPT.buildOverviewPptxBlob) return null;
  const data = OV_LAST_DATA || computeOverviewData();
  if(!data) return null;
  const targetTitle = data.targetMkt === 'ALL' ? '区域大盘总览' : `${data.targetMkt} 国家大盘`;
  const fullTitle = `${targetTitle}（${data.periodLabel}）`;
  const LT = ovLightTokens();
  const mapOpt = buildOverviewMapOption(data, LT, true);
  const mapPng = mapOpt ? ovCaptureLightChartPng(mapOpt, 900, 660) : null;
  if(onStage) onStage(1, '正在采集诊断图表与已插入分析图…');
  const chartImgs = [];
  const allCards = [
    ...data.stdCharts.map(sc => ({title: sc.title, subtitle: `${targetTitle} · ${data.periodLabel}`, cfg: sc.cfg, mkt: data.targetMkt})),
    ...data.pins.map(p => ({title: p.name, subtitle: '已插入自定义分析', cfg: p.cfg, mkt: p.market || data.targetMkt})),
  ];
  for(const item of allCards){
    try{
      const res = withOvMarket(item.mkt, () => enrich(compute(normCfg(item.cfg))));
      const sp = chartSpec(res, LT, true);
      if(sp && sp.option){
        const url = ovCaptureLightChartPng(sp.option, 820, 440);
        if(url) chartImgs.push({title: item.title, subtitle: item.subtitle, dataUrl: url});
      }
    }catch(e){ console.warn('PPT 采集图失败', item.title, e); }
  }
  if(onStage) onStage(2, '正在组装 16:9 原生 PPTX…');
  const mMeta = ovMetricMeta(OV.metric, data.shareMode);
  const smLabel = data.shareMode === 'eur' ? '销售额份额' : '销售量份额';
  const payload = {
    title: fullTitle,
    subtitle: `${data.periodLabel}  ·  份额口径：${smLabel}  ·  地图指标：${mMeta[1]}  ·  关注对象：${data.focusVal || '全部'}`,
    market: targetTitle,
    period: data.periodLabel,
    mapPng,
    bullets: data.bullets,
    note: data.note,
    kpis: ovKpiTilesData(data),
    chips: (data.struct && data.struct.chips) || [],
    charts: chartImgs,
    appVer: AnyDVersion.app,
  };
  const res = AnyDPPT.buildOverviewPptxBlob(payload);
  return { name: `${safeName(fullTitle)}.pptx`, blob: res.blob };
}
async function exportOverviewPptx(){
  if(!window.AnyDPPT || !AnyDPPT.buildOverviewPptxBlob){ toast('PPT 导出模块未加载'); return null; }
  return withOperation('导出大盘 PPT', ['渲染高清地图', '采集诊断与插入图表', '生成 16:9 PPTX', '保存文件'], async () => {
    const art = await buildOverviewPptxArtifact((i, m) => operationStage(i, m));
    if(!art){ toast('暂无可导出的大盘数据'); return null; }
    operationStage(3, '正在保存 PPTX 文件…');
    return exportOut('report', art.name, art.blob, '大盘分析');
  });
}

/* ---------- 6 个核心 KPI 卡片数据 ---------- */
function ovKpiTilesData(data){
  const s = data.snap, lbl = data.cmpLabel;
  const byE = data.shareMode === 'eur' && !!DS.cols.EUR, mLbl = byE ? '额' : '量';
  const dirOf = v => !Number.isFinite(v) ? 'flat' : (v > 0.00005 ? 'up' : v < -0.00005 ? 'down' : 'flat');
  const focusExtras = [];
  if(s.focusRank) focusExtras.push(`行业排名第 ${s.focusRank}`);
  if(s.altFocusLabel && Number.isFinite(s.altFocusShare)) focusExtras.push(`${s.altFocusLabel} ${fmt(s.altFocusShare, 'pct')}`);
  const tiles = [
    {
      label: '大盘销量',
      val: fmt(s.u, 'int', true) + ' 台',
      sub: Number.isFinite(s.yoy) ? `${lbl} ${fmt(s.yoy, 'gr')}` : `${lbl} —`,
      dir: dirOf(s.yoy),
      extra: data.targetMkt === 'ALL' && data.markets.length > 1 ? `覆盖 ${data.markets.length} 个国家` : '',
    },
    {
      label: '大盘销售额',
      val: DS.cols.EUR ? fmt(s.e, 'eur', true) : '—',
      sub: DS.cols.EUR && Number.isFinite(s.eYoy) ? `${lbl} ${fmt(s.eYoy, 'gr')}` : `${lbl} —`,
      dir: dirOf(s.eYoy),
      extra: '',
    },
    {
      label: '市场均价 (ASP)',
      val: DS.cols.EUR ? fmt(s.asp, 'eur0') : '—',
      sub: DS.cols.EUR && Number.isFinite(s.aspYoy) ? `${lbl} ${fmt(s.aspYoy, 'gr')}` : `${lbl} —`,
      dir: dirOf(s.aspYoy),
      extra: '销售额 ÷ 销量',
    },
    {
      label: s.focusVal ? `${s.focusVal} ${mLbl}份额` : `关注${mLbl}份额`,
      val: Number.isFinite(s.focusShare) ? fmt(s.focusShare, 'pct') : '—',
      sub: Number.isFinite(s.focusShareChg) ? `${lbl} ${fmt(s.focusShareChg, 'pp')}` : `${lbl} —`,
      dir: dirOf(s.focusShareChg),
      extra: focusExtras.join(' · '),
      focus: true,
    },
    {
      label: `竞争首位度（按${mLbl}）`,
      val: s.prim && Number.isFinite(s.prim.ratio) ? fmt(s.prim.ratio, 'x1') + ' 倍' : '—',
      sub: s.prim && s.prim.first ? (s.prim.second ? `${s.prim.first.l} > ${s.prim.second.l}` : s.prim.first.l) : '—',
      dir: 'flat',
      extra: s.primPrev && Number.isFinite(s.primPrev.ratio) ? `同期 ${fmt(s.primPrev.ratio, 'x1')} 倍` : '',
    },
    {
      label: '在售型号 & 单产',
      val: DS.cols.MODEL ? `${fmt(s.models, 'int')} 款` : `${fmt(s.brands, 'int')} 品牌`,
      sub: DS.cols.MODEL && Number.isFinite(s.upm) ? `单产 ${fmt(s.upm, 'int', true)} 台/款` : '',
      dir: dirOf(s.upmYoy),
      extra: DS.cols.MODEL && Number.isFinite(s.modelsYoy) ? `型号数${lbl} ${fmt(s.modelsYoy, 'gr')}` : '',
    },
  ];
  return tiles;
}

/* ---------- 区域总览：各国核心指标一览对比表（可排序、点行直达单国大盘） ---------- */
let OV_TBL_SORT = {k: 'u', dir: -1};
async function exportOverviewCountriesExcel(data){
  if(!data || !data.countries || !data.countries.length){ toast('暂无可导出的国别数据'); return null; }
  if(typeof ensureXLSX === 'function') await ensureXLSX();
  const byE = data.shareMode === 'eur' && !!DS.cols.EUR, mLbl = byE ? '额' : '量';
  const headers = ['国家/市场', '销量(台)', `销量${data.cmpLabel}`, '销售额(€)', `销额${data.cmpLabel}`, '均价(€)', `${data.focusVal || '关注对象'}${mLbl}份额`, `${data.focusVal || '关注对象'}排名`, `市场第1(${mLbl})`, `第1份额`, `首位度(${mLbl})`];
  const rows = [headers, ...data.countries.map(c => [
    c.market,
    Math.round(c.u || 0),
    Number.isFinite(c.yoy) ? +(c.yoy * 100).toFixed(2) + '%' : '',
    Number.isFinite(c.e) ? Math.round(c.e) : '',
    Number.isFinite(c.eYoy) ? +(c.eYoy * 100).toFixed(2) + '%' : '',
    Number.isFinite(c.asp) ? Math.round(c.asp) : '',
    Number.isFinite(c.focusShare) ? +(c.focusShare * 100).toFixed(2) + '%' : '',
    c.focusRank || '',
    c.topGroup || '',
    Number.isFinite(c.topGroupShare) ? +(c.topGroupShare * 100).toFixed(2) + '%' : '',
    c.prim && Number.isFinite(c.prim.ratio) ? +c.prim.ratio.toFixed(2) : '',
  ])];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), '各国核心指标对比');
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return exportOut('xlsx', `区域各国核心指标对比_${safeName(data.periodLabel)}.xlsx`, new Blob([buf], { type: XLSX_TYPE }), '大盘分析');
}

function ovCountrySparklines(hi, shareMode){
  const out = new Map();
  const MC = mktCol();
  if(!DS || !MC || !Number.isFinite(hi)) return out;
  const mLo = Math.max(0, hi - 11), len = hi - mLo + 1;
  if(len < 2) return out;
  const byE = shareMode === 'eur' && !!DS.cols.EUR;
  const V = byE ? DS.cols.EUR.vals : col('UNITS').vals;
  const mi = DS.mIdx, MKC = MC.codes, labels = MC.labels, n = DS.n;
  const buckets = Array.from({length: labels.length}, () => new Float64Array(len));
  for(let i = 0; i < n; i++){
    const m = mi[i];
    if(m < mLo || m > hi) continue;
    const v = V[i];
    if(!(v === v)) continue;
    buckets[MKC[i]][m - mLo] += v;
  }
  for(let c = 0; c < labels.length; c++){
    const lb = labels[c];
    if(!lb || lb === EMPTY) continue;
    out.set(lb, Array.from(buckets[c]));
  }
  return out;
}

function ovRenderGroupQuadrantCard(data, T){
  if(!data || !data.fk || !data.snap || !data.snap.prim || !Array.isArray(data.snap.prim.all)) return null;
  const byE = data.shareMode === 'eur' && !!DS.cols.EUR;
  const mShort = byE ? '额' : '量';
  const mUnit = byE ? 'eur' : 'int';
  const totCur = byE ? data.snap.e : data.snap.u;
  const fkName = fieldName(data.fk);
  const curList = data.snap.prim.all.filter(x => x && x.l && x.l !== OTHER && x.l !== EMPTY && !PRIM_SKIP.test(String(x.l).trim()) && x.v > 0);
  const prevList = (data.snap.primPrev && Array.isArray(data.snap.primPrev.all)) ? data.snap.primPrev.all : [];
  const prevMap = new Map(prevList.map(x => [String(x.l).toLowerCase(), x.v]));
  const focusLower = String(data.focusVal || '').trim().toLowerCase();

  const picked = curList.slice(0, 12);
  if(focusLower && !picked.some(x => String(x.l).trim().toLowerCase() === focusLower)){
    const fItem = curList.find(x => String(x.l).trim().toLowerCase() === focusLower);
    if(fItem) picked.push(fItem);
  }
  const pts = picked.map(x => {
    const share = totCur > 0 ? x.v / totCur : 0;
    const pv = prevMap.get(String(x.l).toLowerCase()) || 0;
    const yoy = (data.hasPrev && pv > 0) ? (x.v / pv - 1) : NaN;
    return {name: x.l, v: x.v, prevV: pv, share, yoy, isFocus: !!focusLower && String(x.l).trim().toLowerCase() === focusLower};
  }).filter(p => Number.isFinite(p.share) && Number.isFinite(p.yoy));

  const card = h('article', {class:'card ov-card wide'});
  const mktLbl = data.targetMkt === 'ALL' ? '全部区域' : data.targetMkt;
  const leg = h('div', {class:'ov-quad-leg'},
    h('span', {class:'ov-quad-dot', style:`--qd-c:${T.pos}`}, '领跑扩张'),
    h('span', {class:'ov-quad-dot', style:`--qd-c:${T.s[2] || '#0ea5e9'}`}, '高增黑马'),
    h('span', {class:'ov-quad-dot', style:`--qd-c:${T.s[3] || '#d97706'}`}, '成熟守势'),
    h('span', {class:'ov-quad-dot', style:`--qd-c:${T.neg}`}, '承压收缩'));
  const head = h('div', {class:'ov-card-h'},
    h('div', {class:'ov-card-tl'},
      h('h3', null, `${fkName}竞争格局四象限（${mShort}份额 × ${data.cmpLabel}增速）`),
      h('p', {class:'note'}, `${mktLbl} · ${data.periodLabel} · 气泡面积 = ${byE ? '销售额' : '销量'} · 点击任意气泡下钻至分析页月度走势`)),
    h('div', {class:'ov-card-acts'}, leg));
  const body = h('div', {class:'ov-card-body'});
  card.append(head, body);

  if(!data.hasPrev || pts.length < 2){
    body.append(h('div', {class:'ov-quad-empty'}, '当前所选期间缺少同期对比数据，切换至含完整同比的期间（如「今年」或「近 12 月」）即可查看竞争四象限气泡图。'));
    return card;
  }

  const xMid = pts.reduce((s, p) => s + p.share, 0) / pts.length;
  const yMid = Number.isFinite(data.snap.activeYoy) ? data.snap.activeYoy : 0;
  const maxV = Math.max(...pts.map(p => p.v), 1);
  const quadOf = p => {
    if(p.share >= xMid && p.yoy >= yMid) return {name:'领跑扩张', color: T.pos};
    if(p.share < xMid && p.yoy >= yMid) return {name:'高增黑马', color: T.s[2] || '#0ea5e9'};
    if(p.share >= xMid && p.yoy < yMid) return {name:'成熟守势', color: T.s[3] || '#d97706'};
    return {name:'承压收缩', color: T.neg};
  };

  // 防极端小品牌增速拉爆 Y 轴，同时保留原始数值用于 Tooltip
  const yVals = pts.map(p => p.yoy);
  const yMinRaw = Math.min(...yVals, yMid), yMaxRaw = Math.max(...yVals, yMid);
  const ySpan = Math.max(0.12, yMaxRaw - yMinRaw);
  const yMin = Math.floor((yMinRaw - ySpan * 0.18) * 20) / 20;
  const yMax = Math.ceil((yMaxRaw + ySpan * 0.22) * 20) / 20;
  const xMaxRaw = Math.max(...pts.map(p => p.share), xMid);
  const xMax = Math.min(1, Math.ceil((xMaxRaw * 1.18) * 20) / 20);

  const seriesData = pts.map(p => {
    const q = quadOf(p);
    const sz = Math.round(14 + Math.sqrt(p.v / maxV) * 32);
    return {
      name: p.name,
      value: [p.share, p.yoy, p.v],
      symbolSize: sz,
      _quad: q.name,
      _focus: p.isFocus,
      _prevV: p.prevV,
      itemStyle: {
        color: p.isFocus ? T.s[0] : q.color,
        opacity: p.isFocus ? 0.96 : 0.74,
        borderColor: p.isFocus ? T.surface : q.color,
        borderWidth: p.isFocus ? 2.5 : 1,
        shadowBlur: p.isFocus ? 12 : 4,
        shadowColor: p.isFocus ? 'rgba(1,80,255,0.34)' : 'rgba(15,23,42,0.12)',
      },
      label: {
        show: true,
        position: 'top',
        distance: 4,
        formatter: p.isFocus ? `${p.name} ★` : p.name,
        color: p.isFocus ? T.s[0] : T.ink2,
        fontWeight: p.isFocus ? 700 : 500,
        fontSize: p.isFocus ? 12 : 11,
      },
    };
  });

  const ch = h('div', {class:'ov-quad-chart'});
  body.append(ch);

  requestAnimationFrame(() => {
    if(!ch.isConnected || !window.echarts) return;
    const ec = echarts.init(ch, null, {renderer:'canvas'});
    OV_CHARTS.push(ec);
    const ttBase = {
      confine: true, backgroundColor: T.surface, borderColor: T.border, borderWidth: 1, padding: [9, 12],
      textStyle: {color: T.ink, fontSize: 12, fontFamily: T.font},
      extraCssText: 'box-shadow:0 8px 24px rgba(0,0,0,.16);border-radius:10px;',
    };
    const ttRow = (lbl, val) => `<div class="tt-r"><span>${esc(lbl)}</span><b style="margin-left:auto">${esc(val)}</b></div>`;
    const cornerStyle = {font: `600 11px ${T.font}`, fill: T.muted, opacity: 0.72};
    ec.setOption({
      animationDuration: 260,
      textStyle: {fontFamily: T.font, color: T.ink2, fontSize: 11},
      grid: {left: 58, right: 34, top: 34, bottom: 42},
      tooltip: Object.assign({
        trigger: 'item',
        formatter: p => {
          const d = p && p.data;
          if(!d || !Array.isArray(d.value)) return '';
          return `<div class="tt-h">${esc(d.name)}${d._focus ? ' ★' : ''} <span style="font-weight:500;color:${T.muted}">· ${esc(d._quad)}</span></div>`
            + ttRow(`${mShort}份额`, fmt(d.value[0], 'pct'))
            + ttRow(`${data.cmpLabel}增速`, fmt(d.value[1], 'gr'))
            + ttRow(byE ? '本期销售额' : '本期销量', fmt(d.value[2], mUnit, true))
            + `<div class="tt-foot">点击气泡下钻至「分析」页查看月度份额走势</div>`;
        },
      }, ttBase),
      xAxis: {
        type: 'value',
        name: `${mShort}份额`,
        nameLocation: 'middle',
        nameGap: 26,
        nameTextStyle: {color: T.muted, fontSize: 11},
        min: 0,
        max: xMax,
        axisLabel: {color: T.muted, formatter: v => fmt(v, 'pct', true)},
        splitLine: {lineStyle: {color: T.grid, type: 'dashed'}},
        axisLine: {lineStyle: {color: T.border}},
      },
      yAxis: {
        type: 'value',
        name: `${data.cmpLabel}增速`,
        nameTextStyle: {color: T.muted, fontSize: 11, padding: [0, 0, 0, 8]},
        min: yMin,
        max: yMax,
        axisLabel: {color: T.muted, formatter: v => fmt(v, 'gr')},
        splitLine: {lineStyle: {color: T.grid, type: 'dashed'}},
        axisLine: {show: false},
      },
      graphic: [
        {type:'text', silent:true, right: 42, top: 40, style: Object.assign({text:'领跑扩张'}, cornerStyle)},
        {type:'text', silent:true, left: 66, top: 40, style: Object.assign({text:'高增黑马'}, cornerStyle)},
        {type:'text', silent:true, right: 42, bottom: 50, style: Object.assign({text:'成熟守势'}, cornerStyle)},
        {type:'text', silent:true, left: 66, bottom: 50, style: Object.assign({text:'承压收缩'}, cornerStyle)},
      ],
      series: [{
        type: 'scatter',
        data: seriesData,
        labelLayout: {moveOverlap: 'shiftY'},
        emphasis: {scale: 1.14, focus: 'self'},
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: {color: T.muted, type: 'dashed', width: 1.2, opacity: 0.7},
          label: {color: T.muted, fontSize: 10, backgroundColor: T.surface, padding: [2, 5], borderRadius: 3},
          data: [
            {xAxis: xMid, label: {formatter: `均值 ${fmt(xMid, 'pct', true)}`, position: 'insideEndTop'}},
            {yAxis: yMid, label: {formatter: `大盘${data.cmpLabel} ${fmt(yMid, 'gr')}`, position: 'insideEndTop'}},
          ],
        },
      }],
    }, true);
    ec.on('click', p => {
      const grp = p && p.data && p.data.name;
      if(!grp) return;
      ovJumpToExplore(data.targetMkt, {
        measure: data.shareMode,
        show: 'pct_total',
        x: 'T_M',
        s: null,
        chart: 'line',
        period: data.per,
        compare: 'yoy',
        filters: [{id: uid(), key: data.fk, type: 'values', values: [grp], exclude: false, scope: 'num'}],
      });
    });
  });
  return card;
}

function ovRenderCountryTable(data){
  if(!data || data.targetMkt !== 'ALL' || !data.countries || data.countries.length < 2) return null;
  const byE = data.shareMode === 'eur' && !!DS.cols.EUR, mLbl = byE ? '额' : '量';
  const sparks = ovCountrySparklines(data.hi, data.shareMode);
  const spkLen = Math.min(12, data.hi + 1);
  const maxFocusShare = Math.max(...data.countries.map(c => Number.isFinite(c.focusShare) ? c.focusShare : 0), 0.01);
  const yoyCol = {k:'yoy', l:(byE ? '销额' : '销量') + data.cmpLabel, val: c => c.activeYoy, render: c => Number.isFinite(c.activeYoy) ? fmt(c.activeYoy, 'gr') : '—', cls: c => c.activeYoy > 0 ? 'up' : c.activeYoy < 0 ? 'down' : ''};
  const cols = [
    {k:'market', l:'国家 / 市场', align:'l', text:true, val: c => c.market, render: c => c.market},
    {k:'u', l:'销量', val: c => c.u, render: c => fmt(c.u, 'int', true)},
  ];
  if(data.hasPrev && !byE) cols.push(yoyCol);
  if(DS.cols.EUR){
    cols.push({k:'e', l:'销售额', val: c => c.e, render: c => fmt(c.e, 'eur', true)});
    if(data.hasPrev && byE) cols.push(yoyCol);
    cols.push({k:'asp', l:'均价', val: c => c.asp, render: c => fmt(c.asp, 'eur0')});
  }
  if(sparks.size){
    cols.push({
      k:'spark', l:`近 ${spkLen} 月走势`, nosort:true,
      val: () => 0,
      render: c => {
        const arr = sparks.get(c.market);
        const svg = arr && arr.length >= 2 ? sparkSvg(arr, 68, 18) : '';
        return svg ? h('span', {class:'ov-spk', title:`${c.market} 近 ${arr.length} 个月${byE ? '销售额' : '销量'}走势`, html: svg}) : '—';
      },
    });
  }
  if(data.focusVal){
    cols.push({
      k:'focusShare', l:`${data.focusVal}${mLbl}份额`,
      val: c => c.focusShare,
      render: c => {
        if(!Number.isFinite(c.focusShare)) return '—';
        const w = Math.max(2, Math.min(100, Math.round((c.focusShare / maxFocusShare) * 100)));
        const txt = fmt(c.focusShare, 'pct') + (c.focusRank ? ` (#${c.focusRank})` : '');
        return h('span', {class:'ov-sbar-cell'},
          h('span', {class:'ov-sbar', 'aria-hidden':'true'}, h('i', {style:`width:${w}%`})),
          h('span', null, txt));
      },
    });
    if(data.hasPrev){
      cols.push({k:'focusShareChg', l:`${data.focusVal}${mLbl}${data.cmpLabel}`, val: c => c.focusShareChg, render: c => Number.isFinite(c.focusShareChg) ? fmt(c.focusShareChg, 'pp') : '—', cls: c => c.focusShareChg > 0 ? 'up' : c.focusShareChg < 0 ? 'down' : ''});
    }
  }
  cols.push({k:'topGroup', l:`市场第 1 (${mLbl})`, align:'l', val: c => c.topGroupShare, render: c => c.topGroup ? `${c.topGroup} (${fmt(c.topGroupShare, 'pct', true)})` : '—'});
  cols.push({k:'primRatio', l:`首位度 (${mLbl})`, val: c => c.prim && Number.isFinite(c.prim.ratio) ? c.prim.ratio : NaN, render: c => c.prim && Number.isFinite(c.prim.ratio) ? fmt(c.prim.ratio, 'x1') + 'x' : '—'});

  if(!cols.some(x => x.k === OV_TBL_SORT.k && !x.nosort)) OV_TBL_SORT = {k:'u', dir:-1};
  const card = h('section', {class:'card ov-ctbl-card'});
  const head = h('div', {class:'ov-ctbl-h'},
    h('h3', null, DS.cols.EUR ? `各国核心指标一览对比（${data.countries.length} 国 · ${mLbl}份额口径）` : `各国核心指标一览对比（${data.countries.length} 国）`),
    h('span', {class:'note'}, '点击表头可升降序排列 · 点击任意国家行切入单国红旗大盘'),
    h('button', {type:'button', class:'btn sm', style:'margin-left:auto', title:'导出各国核心指标对比明细 (.xlsx)', onclick: () => exportOverviewCountriesExcel(data)}, '导出 Excel'));
  const wrap = h('div', {class:'ov-ctbl-wrap'});
  const draw = () => {
    wrap.innerHTML = '';
    const sc = cols.find(x => x.k === OV_TBL_SORT.k && !x.nosort) || cols[1];
    const rows = data.countries.slice().sort((a, b) => {
      const va = sc.val(a), vb = sc.val(b);
      if(sc.text) return OV_TBL_SORT.dir * natCmp(String(va || ''), String(vb || ''));
      const fa = Number.isFinite(va), fb = Number.isFinite(vb);
      if(!fa && !fb) return 0;
      if(!fa) return 1;
      if(!fb) return -1;
      return OV_TBL_SORT.dir * (va - vb);
    });
    const thead = h('thead', null, h('tr', null, ...cols.map(col => {
      const active = !col.nosort && col.k === OV_TBL_SORT.k;
      const arrow = active ? (OV_TBL_SORT.dir < 0 ? ' ↓' : ' ↑') : '';
      return h('th', {
        class: [col.align === 'l' ? 'l' : '', active ? 'on' : '', col.nosort ? 'nosort' : ''].filter(Boolean).join(' ') || null,
        title: col.nosort ? `展示近 ${spkLen} 个月趋势微折线` : `按「${col.l}」排序`,
        onclick: col.nosort ? null : () => {
          if(OV_TBL_SORT.k === col.k) OV_TBL_SORT.dir *= -1;
          else OV_TBL_SORT = {k: col.k, dir: col.text ? 1 : -1};
          draw();
        },
      }, col.l + arrow);
    })));
    const tbody = h('tbody', null, ...rows.map(c => h('tr', {
      title: `点击进入「${c.market}」单国大盘`,
      onclick: () => { if(OV.market !== c.market){ ovPushUndo(`切换到 ${c.market}`); OV.market = c.market; renderOverviewTab(); } },
    }, ...cols.map(col => {
      const extraCls = col.cls ? col.cls(c) : '';
      return h('td', {class: [col.align === 'l' ? 'l' : '', extraCls].filter(Boolean).join(' ') || null},
        col.k === 'market' ? h('span', {class:'ov-ctbl-mkt'}, h('b', null, col.render(c)), h('span', {class:'ov-ctbl-go'}, '→')) : col.render(c));
    }))));
    wrap.append(h('table', {class:'ov-ctbl'}, thead, tbody));
  };
  draw();
  card.append(head, wrap);
  return card;
}

/* ---------- 主渲染函数：大盘故事板 ---------- */
function renderOverviewTab(){
  if(typeof TAB_DIRTY!=='undefined'){ TAB_DIRTY.overview=false; TAB_RENDERED.overview=true; }
  const root = $('#overviewView');
  if(!root) return;
  disposeOverviewCharts();
  root.innerHTML = '';
  if(!DS){
    root.append(h('div', {class:'card ov-empty'}, h('p', null, '请先导入数据以查看国家与区域大盘分析。')));
    return;
  }

  const data = computeOverviewData();
  const T = tokens();
  const targetTitle = data.targetMkt === 'ALL' ? (data.markets.length > 1 ? `区域大盘总览（${data.markets.length} 国）` : (data.markets[0] || '大盘总览')) : `${data.targetMkt} · 国家大盘`;

  const smLabel = data.shareMode === 'eur' ? '额份额口径' : '量份额口径';

  // 全屏演示顶栏（仅在 body.ov-present 时显示）
  const presBar = h('div', {class:'ov-pres-bar'},
    h('div', {class:'ov-pres-tl'}, h('b', null, targetTitle), h('span', null, `${data.periodLabel}${DS.cols.EUR ? ' · ' + smLabel : ''} · 关注 ${data.focusVal || '全部'}`)),
    h('div', {class:'ov-pres-acts'},
      h('button', {class:'btn sm', onclick: () => exportOverviewPng()}, uiIcEl('image',14), '导出 PNG'),
      h('button', {class:'btn sm primary', onclick: () => exportOverviewPptx()}, uiIcEl('slides',14), '导出 PPT'),
      h('button', {class:'btn sm', onclick: () => setOverviewPresent(false)}, '退出全屏 (Esc)')));

  // 顶部工具栏：国家胶囊 + 份额口径 + 期间 + 地图指标 + 关注对象 + 插入/演示/导出
  const mktPills = h('div', {class:'ov-mkt-pills', role:'group', 'aria-label':'选择国家或区域'});
  const pinsAll = ovPinsMap();
  const addPill = (val, label) => {
    const cnt = (pinsAll[val] || []).length;
    mktPills.append(h('button', {
      type:'button',
      class:'ov-pill' + (data.targetMkt === val ? ' on' : ''),
      onclick: () => { if(OV.market !== val){ ovPushUndo(`切换到 ${val === 'ALL' ? '全部区域' : val}`); OV.market = val; if(typeof isCtxSyncOn === 'function' && isCtxSyncOn() && typeof broadcastContextToAll === 'function'){ broadcastContextToAll({market: val, period: OV.period}); return; } renderOverviewTab(); } },
    }, label, cnt ? h('em', {class:'ov-pill-cnt'}, String(cnt)) : null));
  };
  addPill('ALL', '全部区域');
  data.markets.forEach(m => addPill(m, m));

  const shareSeg = DS.cols.EUR ? h('div', {class:'ov-map-seg', role:'group', 'aria-label':'大盘份额口径', title:'切换全页份额、结构占比与诊断图的计算口径（销售量 / 销售额）'},
    ...OV_SHARE_MODES.map(([k, lb]) => h('button', {
      type:'button',
      class:'ov-seg-btn' + (data.shareMode === k ? ' on' : ''),
      onclick: () => { if(data.shareMode !== k){ ovPushUndo(`切换为${k === 'eur' ? '额份额' : '量份额'}`); ovSetShareMode(k); renderOverviewTab(); } },
    }, lb))) : null;

  const perSel = h('select', {class:'inp sm', title:'大盘统计期间', onchange: e => { ovPushUndo('切换统计期间'); OV.period = {k: e.target.value}; if(typeof isCtxSyncOn === 'function' && isCtxSyncOn() && typeof broadcastContextToAll === 'function'){ broadcastContextToAll({market: OV.market, period: OV.period}); return; } renderOverviewTab(); }});
  const curPerK = data.per.k;
  OV_PERIODS.forEach(([v, l]) => perSel.append(h('option', {value: v, selected: curPerK === v}, l)));
  if(!OV_PERIODS.some(([v]) => v === curPerK)){
    perSel.append(h('option', {value: curPerK, selected: true}, data.periodLabel));
  }

  const metSel = h('select', {class:'inp sm', title:'地图着色指标', onchange: e => { ovPushUndo('切换地图指标'); OV.metric = e.target.value; renderOverviewTab(); }});
  OV_METRICS.forEach(([v]) => {
    if((v === 'eur' || v === 'asp') && !DS.cols.EUR) return;
    if(v === 'yoy' && !data.hasPrev) return;
    metSel.append(h('option', {value: v, selected: OV.metric === v}, '地图：' + ovMetricMeta(v, data.shareMode)[1]));
  });

  const focusSel = data.focusList.length ? h('select', {class:'inp sm', title:'关注集团 / 品牌', onchange: e => { ovPushUndo('切换关注对象'); OV.focus = e.target.value; renderOverviewTab(); }}) : null;
  if(focusSel){
    data.focusList.slice(0, 60).forEach(g => focusSel.append(h('option', {value: g, selected: g === data.focusVal}, '关注：' + g)));
  }

  const toolbar = h('div', {class:'ov-toolbar'},
    h('div', {class:'ov-tb-row'},
      mktPills,
      h('span', {class:'sp'}),
      shareSeg,
      perSel,
      metSel,
      focusSel,
      h('button', {class:'btn sm', title:'从当前分析页或常用分析库挑选图表插入本国大盘', onclick: () => openOverviewPinModal(data.targetMkt)}, uiIcEl('pin',13), '插入分析图'),
      h('button', {class:'btn sm', title:'进入全屏汇报模式 (Esc 退出)', onclick: () => setOverviewPresent(true)}, uiIcEl('present',14), '演示'),
      h('button', {class:'btn sm', title:'复制高清 2x 概览图到剪贴板，直接粘贴企微 / PPT', onclick: () => exportOverviewPng(true)}, uiIcEl('copy',14), '复制图'),
      h('button', {class:'btn sm', title:'导出高清 2x 概览图 (.png)', onclick: () => exportOverviewPng(false)}, uiIcEl('image',14), 'PNG'),
      h('button', {class:'btn sm primary', title:'导出 16:9 原生 PPTX（地图页 + 诊断与已插入图表页）', onclick: () => exportOverviewPptx()}, uiIcEl('slides',14), 'PPT')));

  // Hero 双栏：左 交互国家地图 + 右 国家故事卡
  const mapCard = h('section', {class:'card ov-map-card'});
  const mMeta = ovMetricMeta(OV.metric, data.shareMode);
  const mapStyleSeg = h('div', {class:'ov-map-seg', role:'group', 'aria-label':'地图表现形式'},
    ...OV_MAP_STYLES.map(([k, lb]) => h('button', {
      type:'button',
      class:'ov-seg-btn' + (OV.mapStyle === k ? ' on' : ''),
      onclick: () => { if(OV.mapStyle !== k){ ovPushUndo('切换地图样式'); OV.mapStyle = k; renderOverviewTab(); } },
    }, lb)));
  const mapHead = h('div', {class:'ov-map-head'},
    h('div', null,
      h('h2', null, data.targetMkt === 'ALL' ? '区域市场地理分布' : `${data.targetMkt} · 国家定位`),
      h('p', {class:'note'}, data.targetMkt === 'ALL'
        ? `指标「${mMeta[1]}」 · 点击地图上任意数据国家进入单国大盘解读 · 支持滚轮缩放与拖拽`
        : `已插旗定位 ${data.targetMkt} · 保留周边地理语境 · 点击其他高亮国家可快速切换`)),
    h('div', {class:'ov-map-ctrls'},
      mapStyleSeg,
      data.targetMkt !== 'ALL'
        ? h('button', {class:'btn sm', onclick: () => { ovPushUndo('返回区域总览'); OV.market = 'ALL'; renderOverviewTab(); }}, '← 区域总览')
        : null));
  const mapBox = h('div', {class:'ov-map-box'});
  mapCard.append(mapHead, mapBox);

  // 未匹配到地理轮廓时的兜底提示
  const unmapped = data.countries.filter(c => !c.geo);
  if(unmapped.length){
    mapCard.append(h('div', {class:'ov-map-warn'}, `提示：${unmapped.map(c => c.market).join('、')} 未匹配到内置国家轮廓，但下方指标与图表均已正常统计。`));
  }

  // 右侧故事卡：标题 + 自动结论 + 可编辑汇报备注 + 6 KPI + 结构标签 + 快捷跳转
  const storyCard = h('section', {class:'card ov-story-card'});
  const storyTop = h('div', {class:'ov-story-head'},
    h('div', null,
      h('h2', null, targetTitle),
      h('div', {class:'ov-story-sub'}, `${data.periodLabel} · ${data.cmpLabel}视角${DS.cols.EUR ? ' · ' + smLabel : ''}`)),
    h('div', {class:'ov-story-links'},
      h('button', {class:'btn sm ghost', title:'带当前国家和份额口径跳转到分析页', onclick: () => ovJumpToExplore(data.targetMkt, STATE ? Object.assign(clone(STATE), {measure: data.shareMode}) : {measure: data.shareMode})}, '去分析页 ↗'),
      DS.cols.MODEL ? h('button', {class:'btn sm ghost', title:'带当前国家跳转到产品对阵页', onclick: () => ovJumpToLineup(data.targetMkt, data.per)}, '去对阵页 ↗') : null,
      h('button', {class:'btn sm ghost', title:'带当前国家一键新建引领策略报告', onclick: () => { if(data.targetMkt !== 'ALL') setMarket(data.targetMkt); else setMarket('ALL'); setTab('report'); if(typeof openReport === 'function') openReport({type:'strategy', market: data.targetMkt}); }}, '策略报告 ↗'),
      h('button', {class:'btn sm ghost', title:'带当前国家查看新品布局机会矩阵', onclick: () => { if(typeof navigateWithContext === 'function') navigateWithContext('npd', {market: data.targetMkt, subtab: 'radar'}); }}, '新品机会 ↗')));

  const bulletList = h('ul', {class:'ov-bullets'}, ...data.bullets.map(t => h('li', null, t)));

  let noteSaveT = null, notePushed = false;
  const commitNote = val => {
    const cur = ovNotesMap()[data.targetMkt] || '';
    if(val === cur) return;
    if(!notePushed){ ovPushUndo('编辑汇报备注'); notePushed = true; }
    const nm = clone(ovNotesMap());
    nm[data.targetMkt] = val;
    saveOvNotes(nm);
    if(OV_LAST_DATA && OV_LAST_DATA.targetMkt === data.targetMkt) OV_LAST_DATA.note = val;
  };
  const noteArea = h('textarea', {
    class:'ov-note-inp',
    rows: 2,
    placeholder: `填写「${data.targetMkt === 'ALL' ? '全部区域' : data.targetMkt}」的补充汇报备注或核心判断（自动保存，导出 PNG / PPT 时一并带上）…`,
    onfocus: () => { notePushed = false; },
    oninput: e => {
      const val = e.target.value;
      clearTimeout(noteSaveT);
      noteSaveT = setTimeout(() => commitNote(val), 280);
    },
    onblur: e => {
      clearTimeout(noteSaveT);
      commitNote(e.target.value);
      notePushed = false;
    },
  });
  noteArea.value = data.note || '';

  const kpiTiles = ovKpiTilesData(data);
  const kpiGrid = h('div', {class:'ov-kpis'},
    ...kpiTiles.map(k => h('div', {class:'ov-kpi' + (k.focus ? ' focus' : '')},
      h('div', {class:'ov-kpi-l'}, k.label),
      h('div', {class:'ov-kpi-v'}, k.val),
      h('div', {class:'ov-kpi-d ' + k.dir}, k.sub || '—'),
      k.extra ? h('div', {class:'ov-kpi-x'}, k.extra) : null)));

  const chipsBar = data.struct.chips.length
    ? h('div', {class:'ov-chips'},
        ...data.struct.chips.map(c => h('button', {
          type:'button',
          class:'ov-chip',
          title: `点击在分析页按「${c.k}」下钻查看`,
          onclick: () => ovJumpToExplore(data.targetMkt, {measure: data.shareMode, show:'pct_total', x: c.dim, s:null, period: data.per, compare:'none', extras: data.hasPrev ? ['sharechg'] : []}),
        }, h('span', null, c.k), h('b', null, c.v))))
    : null;

  storyCard.append(storyTop, bulletList, noteArea, kpiGrid, chipsBar);

  const hero = h('div', {class:'ov-hero'}, mapCard, storyCard);

  // 区域总览模式（多国）：各国核心指标一览对比表，可点击排序，点击任意国家行切入单国大盘
  const countryTbl = ovRenderCountryTable(data);

  // 中部：集团战略四象限气泡图 + 4 张标准大盘诊断小图
  const stdHead = h('div', {class:'ov-sec-h'},
    h('h3', null, `${data.targetMkt === 'ALL' ? '区域' : data.targetMkt}核心诊断看板`),
    h('span', {class:'note'}, '按所选国家/区域与期间实时计算 · 点气泡或右上角「↗ 深钻」可在分析页继续拆解'));
  const stdGrid = h('div', {class:'ov-grid'});
  const quadCard = ovRenderGroupQuadrantCard(data, T);
  if(quadCard) stdGrid.append(quadCard);
  data.stdCharts.forEach(sc => {
    stdGrid.append(ovRenderMiniCard({
      title: sc.title,
      subtitle: `${data.targetMkt === 'ALL' ? '全部区域' : data.targetMkt} · ${data.periodLabel}`,
      cfg: sc.cfg,
      mkt: data.targetMkt,
      T,
      wide: false,
      isPin: false,
      targetMkt: data.targetMkt,
    }));
  });

  // 底部：已插入本国大盘的自定义分析图
  const pinSecHead = h('div', {class:'ov-sec-h'},
    h('h3', null, `已插入「${data.targetMkt === 'ALL' ? '全部区域' : data.targetMkt}」的专项分析（${data.pins.length}）`),
    h('span', {class:'sp'}),
    h('button', {class:'btn sm', onclick: () => openOverviewPinModal(data.targetMkt)}, '＋ 插入分析图'));

  const pinGrid = h('div', {class:'ov-grid ov-pin-grid'});
  if(data.pins.length){
    data.pins.forEach((p, idx) => {
      pinGrid.append(ovRenderMiniCard({
        title: p.name,
        subtitle: `专项分析 · ${p.market && p.market !== 'ALL' ? p.market : '全部区域'}`,
        cfg: p.cfg,
        mkt: p.market || data.targetMkt,
        T,
        wide: !!p.wide,
        isPin: true,
        pinId: p.id,
        targetMkt: data.targetMkt,
        idx,
        total: data.pins.length,
      }));
    });
  }else{
    pinGrid.append(h('div', {class:'ov-pin-empty'},
      h('p', null, `还没有插入专项分析图到「${data.targetMkt === 'ALL' ? '全部区域' : data.targetMkt}」大盘。`),
      h('p', {class:'note'}, '你可以在「分析」页做好任意多维图表后，点右上角「📌 插入大盘」一键置入，或点击下方按钮直接从常用分析库挑选。'),
      h('button', {class:'btn sm primary', onclick: () => openOverviewPinModal(data.targetMkt)}, '＋ 插入第一张专项分析图')));
  }

  const ovStage = h('div', {class:'ov-stage'}, ...[hero, countryTbl, stdHead, stdGrid, pinSecHead, pinGrid].filter(Boolean));
  root.append(...[presBar, toolbar, ovStage].filter(Boolean));
  if(typeof applyContentZoom === 'function') applyContentZoom('overview', null, {skipSave:true, announce:false});

  // 初始化交互地图 ECharts
  requestAnimationFrame(() => {
    if(!mapBox.isConnected) return;
    if(!window.echarts){ mapBox.textContent = '图表库未加载'; return; }
    const opt = buildOverviewMapOption(data, T, false);
    if(!opt){ mapBox.textContent = '地图引擎未加载'; return; }
    const ec = echarts.init(mapBox, null, {renderer:'canvas'});
    OV_MAP_CHART = ec;
    ec.setOption(opt, true);
    ec.on('click', p => {
      const m = p && p.data && p.data._market;
      if(!m) return;
      const next = OV.market === m ? 'ALL' : m;
      ovPushUndo(`切换到 ${next === 'ALL' ? '全部区域' : next}`);
      OV.market = next;
      renderOverviewTab();
    });
  });
}

/* ---------- 智小能联动指令：showOverview / pinToOverview ---------- */
ACTIONS.showOverview = c => {
  c = c || {};
  if(c.market != null){
    const mkts = ovMarketList();
    if(c.market === 'ALL' || c.market === '全部' || c.market === '全部区域' || c.market === '全部市场') OV.market = 'ALL';
    else if(mkts.includes(String(c.market))) OV.market = String(c.market);
    else throw new Error(`大盘中找不到市场「${c.market}」，可选：${mkts.join('、') || '无'}`);
  }
  if(c.period){
    if(typeof c.period === 'string') OV.period = {k: c.period};
    else if(c.period.preset) OV.period = {k: c.period.preset};
    else if(c.period.from){ const a = parseYM(c.period.from), b = parseYM(c.period.to || c.period.from); if(a && b) OV.period = {k:'custom', from: Math.min(a, b), to: Math.max(a, b)}; }
  }
  if(c.shareMode != null){
    const raw = String(c.shareMode).trim().toLowerCase();
    if(['eur','revenue','value','amount','销售额','销额','额','额份额','销售额份额'].includes(raw)) ovSetShareMode('eur');
    else if(['units','unit','volume','qty','销量','销售量','量','量份额','销售量份额'].includes(raw)) ovSetShareMode('units');
    else throw new Error(`无效的份额口径「${c.shareMode}」，可选：units（量份额）/ eur（额份额）`);
  }
  if(c.metric && OV_METRICS.some(m => m[0] === c.metric)) OV.metric = c.metric;
  if(c.mapStyle && OV_MAP_STYLES.some(m => m[0] === c.mapStyle)) OV.mapStyle = c.mapStyle;
  if(c.compare === 'mom' || c.compare === 'yoy') OV.compare = c.compare;
  if(c.focus != null) OV.focus = String(c.focus);
  if(typeof c.note === 'string'){
    const nm = clone(ovNotesMap());
    nm[ovEffectiveMarket()] = c.note;
    saveOvNotes(nm);
  }
  const data = computeOverviewData();
  if(c.show !== false) setTab('overview');
  return {
    market: data.targetMkt,
    period: data.periodLabel,
    focus: data.focusVal,
    shareMode: data.shareMode,
    metric: OV.metric,
    kpis: ovKpiTilesData(data),
    bullets: data.bullets,
    countries: data.countries.map(x => ({
      market: x.market,
      units: Math.round(x.u || 0),
      eur: Number.isFinite(x.e) ? Math.round(x.e) : null,
      asp: Number.isFinite(x.asp) ? Math.round(x.asp) : null,
      yoy: Number.isFinite(x.yoy) ? +(x.yoy * 100).toFixed(1) : null,
      eYoy: Number.isFinite(x.eYoy) ? +(x.eYoy * 100).toFixed(1) : null,
      focusShare: Number.isFinite(x.focusShare) ? +(x.focusShare * 100).toFixed(1) : null,
      focusShareU: Number.isFinite(x.focusShareU) ? +(x.focusShareU * 100).toFixed(1) : null,
      focusShareE: Number.isFinite(x.focusShareE) ? +(x.focusShareE * 100).toFixed(1) : null,
    })),
    pinsCount: data.pins.length,
  };
};

ACTIONS.pinToOverview = c => {
  c = c || {};
  let cfg = STATE;
  let sourceMkt = CUR_MKT;
  if(c.spec){
    const errs = [];
    cfg = viewToState(c.spec, errs);
    if(errs.length) throw new Error(errs.join('；'));
    if(c.spec.market) sourceMkt = c.spec.market;
  }
  const target = c.market || detectPinTarget();
  const title = c.name || (lastRes && !c.spec ? titleOf(lastRes) : '专项分析图');
  const res = pinChartToOverview(target, title, cfg, {sourceMarket: c.market || sourceMkt, wide: !!c.wide, silent: true});
  if(c.show) { OV.market = target; setTab('overview'); }
  return {ok: true, pinId: res.id, market: res.market, totalPins: res.count};
};
/* ===== END 10-overview.js ===== */
