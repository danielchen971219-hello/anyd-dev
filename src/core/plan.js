/* src/plan.js */
/* AnyD 多维数据分析工作台 · 16:9 规划页（标准母版 · 自由拉框 · 份额/阵容/盈利分析联动）纯逻辑引擎
 * 零 DOM 依赖，可在浏览器与 Node 环境下独立单测。
 */
(function(root){
'use strict';

const SLIDE_W = 1280;
const SLIDE_H = 720;
const DEFAULT_PRICE_EDGES = [800, 1000, 1200, 1400];
const DEFAULT_BRAND_COLOR = '#0057A8';

const PROFIT_COLS = [
  { key: 'platform', label: '平台 / 尺寸', w: 94, align: 'l', editable: true, kind: 'text' },
  { key: 'model', label: '型号', w: 92, align: 'l', editable: true, kind: 'text' },
  { key: 'origin', label: '产地', w: 48, align: 'c', editable: true, kind: 'text' },
  { key: 'units', label: '销量/台', w: 58, align: 'r', editable: true, kind: 'int' },
  { key: 'revWan', label: '收入(万欧)', w: 66, align: 'r', editable: true, kind: 'num1', calc: true },
  { key: 'matCostWan', label: '材料成本(万欧)', w: 72, align: 'r', editable: true, kind: 'num1', peach: true },
  { key: 'matMarginPct', label: '材料毛利率', w: 66, align: 'r', editable: true, kind: 'pct1' },
  { key: 'mfgRate', label: '制造费率', w: 58, align: 'r', editable: true, kind: 'pct1', peach: true },
  { key: 'fullProfitPct', label: '全流程利润率', w: 70, align: 'r', editable: false, kind: 'pct1', peach: true, calc: true },
  { key: 'channelRate', label: '环节费率', w: 58, align: 'r', editable: true, kind: 'pct1' },
  { key: 'channelRateTarget', label: '环节费率目标', w: 68, align: 'r', editable: true, kind: 'pct1' },
  { key: 'retailPrice', label: '零售价', w: 54, align: 'r', editable: true, kind: 'int', peach: true },
  { key: 'unitCost', label: '单台成本', w: 58, align: 'r', editable: true, kind: 'int' },
  { key: 'actualNsv', label: '实际NSV', w: 58, align: 'r', editable: true, kind: 'int' },
  { key: 'targetNsv', label: '目标NSV', w: 60, align: 'r', editable: true, kind: 'int' },
  { key: 'targetCost', label: '目标成本', w: 60, align: 'r', editable: false, kind: 'int', calc: true },
  { key: 'targetMargin', label: '目标毛利', w: 56, align: 'r', editable: true, kind: 'pct0' },
  { key: 'targetProfitRate', label: '目标利润率', w: 62, align: 'r', editable: true, kind: 'pct0' },
];

let PLAN_SEQ = 0;
const puid = p => `${p || 'el'}_${Date.now().toString(36)}_${(++PLAN_SEQ).toString(36)}`;
const clampNum = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fb; };
const numOrNull = v => {
  if(v == null || v === '') return null;
  const s = String(v).replace(/[%€$,\s]/g, '');
  if(!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

function cloneDeep(x){
  try{ return structuredClone(x); }catch{}
  return JSON.parse(JSON.stringify(x));
}

function getCol(ds, ...keys){
  if(!ds) return null;
  for(const k of keys){
    if(ds.dcols && ds.dcols[k]) return ds.dcols[k];
    if(ds.cols && ds.cols[k]) return ds.cols[k];
  }
  return null;
}

function buildBandsFromEdges(edges){
  const sorted = [...new Set((Array.isArray(edges) && edges.length ? edges : DEFAULT_PRICE_EDGES)
    .map(Number).filter(n => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
  if(!sorted.length) return [{ idx: 0, label: '全价位', min: 0, max: Infinity, tickTop: '' }];
  const bands = [];
  // 从高价段到低价段排列，对齐参考图 Slide 1（≥1400 在顶，<800 在底）
  for(let i = sorted.length; i >= 0; i--){
    const lo = i === 0 ? 0 : sorted[i - 1];
    const hi = i === sorted.length ? Infinity : sorted[i];
    const label = hi === Infinity ? `${lo}+` : (lo === 0 ? `<${hi}` : `${lo}-${hi}`);
    bands.push({ idx: bands.length, label, min: lo, max: hi, tickTop: hi === Infinity ? '' : String(hi) });
  }
  return bands;
}

function bandIndexOfPrice(price, bands){
  const p = Number(price);
  if(!Number.isFinite(p) || p <= 0) return bands.length - 1;
  for(let i = 0; i < bands.length; i++){
    if(p >= bands[i].min && p < bands[i].max) return i;
  }
  return bands.length - 1;
}

function detectDatasetYears(ds){
  if(!ds || !ds.ym || !ds.ym.length) return [];
  const ys = new Set();
  for(let i = 0; i < ds.ym.length; i++){
    const y = Math.floor(ds.ym[i] / 100);
    if(y >= 2000 && y <= 2099) ys.add(y);
  }
  return [...ys].sort((a, b) => b - a);
}

function detectDatasetMarkets(ds){
  const MKT = getCol(ds, 'COUNTRY');
  if(!MKT || !MKT.labels) return [];
  return MKT.labels.filter(l => l && l !== '(空)');
}

function detectDatasetSegs(ds){
  const S = getCol(ds, 'SEG', 'CAT1');
  if(!S || !S.labels) return [];
  return S.labels.filter(l => l && l !== '(空)');
}

function getEntityCol(ds, axis){
  if(axis === 'brand') return getCol(ds, 'BRAND', 'GROUPF', 'GROUP');
  return getCol(ds, 'GROUPF', 'GROUP', 'BRAND');
}

function detectAllEntities(ds, scope, axis){
  const ax = axis === 'brand' || (scope && scope.entityAxis === 'brand') ? 'brand' : 'group';
  const E = getEntityCol(ds, ax), U = getCol(ds, 'UNITS'), MKT = getCol(ds, 'COUNTRY'), S = getCol(ds, 'SEG', 'CAT1');
  if(!ds || !ds.n || !E || !U) return ax === 'brand' ? ['Haier', 'Hisense', 'Samsung', 'Bosch', 'Beko', 'LG'] : ['Haier', 'HX', 'SS', 'BSH', 'Beko', 'LG'];
  const mkt = scope && scope.market && scope.market !== 'ALL' ? scope.market : '';
  const seg = scope && scope.seg && scope.seg !== 'ALL' ? scope.seg : '';
  const byE = new Map();
  for(let i = 0; i < ds.n; i++){
    if(mkt && MKT && MKT.labels[MKT.codes[i]] !== mkt) continue;
    if(seg && S && S.labels[S.codes[i]] !== seg) continue;
    const g = E.labels[E.codes[i]];
    if(!g || g === '(空)' || g === 'other') continue;
    const u = Number.isFinite(U.vals[i]) ? U.vals[i] : 0;
    byE.set(g, (byE.get(g) || 0) + u);
  }
  const ranked = [...byE.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  return ranked.length ? ranked : (ax === 'brand' ? ['Haier', 'Hisense', 'Samsung'] : ['Haier', 'HX', 'SS']);
}

function detectAllGroups(ds, scope){
  return detectAllEntities(ds, scope, 'group');
}

function detectAllBrands(ds, scope){
  return detectAllEntities(ds, scope, 'brand');
}

function detectTopEntities(ds, scope, maxCount, axis){
  const ax = axis === 'brand' || (scope && scope.entityAxis === 'brand') ? 'brand' : 'group';
  const ranked = detectAllEntities(ds, scope, ax);
  const limit = maxCount || 3;
  const out = [];
  if(ranked.includes('Haier')) out.push('Haier');
  for(const g of ranked){
    if(out.length >= limit) break;
    if(!out.includes(g)) out.push(g);
  }
  return out.length ? out : (ax === 'brand' ? ['Haier', 'Hisense', 'Samsung'] : ['Haier', 'HX', 'SS']);
}

function detectTopGroups(ds, scope, maxCount){
  return detectTopEntities(ds, scope, maxCount, 'group');
}

function pickScopeDefaults(ds){
  const years = detectDatasetYears(ds);
  const segs = detectDatasetSegs(ds);
  const markets = detectDatasetMarkets(ds);
  const prefSeg = segs.find(s => /BM|Combi|70/i.test(s)) || segs[0] || 'ALL';
  const scope = {
    market: markets.length === 1 ? markets[0] : 'ALL',
    seg: prefSeg,
    year: years[0] || new Date().getFullYear(),
    periodMode: 'ytd',
    shareMetric: 'units',
    entityAxis: 'group',
    priceEdges: DEFAULT_PRICE_EDGES.slice(),
    ourGroup: 'Haier',
    rivalGroups: [],
    groups: ['Haier', 'HX', 'SS'],
  };
  const top = detectTopEntities(ds, scope, 3, 'group');
  if(!top.includes(scope.ourGroup) && top[0]) scope.ourGroup = top[0];
  scope.rivalGroups = top.filter(g => g !== scope.ourGroup).slice(0, 2);
  scope.groups = [scope.ourGroup, ...scope.rivalGroups];
  return scope;
}

function fmtEurShort(v){
  const n = Number(v) || 0;
  if(n >= 1e6) return '€' + (n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.0$/, '') + 'M';
  if(n >= 1e3) return '€' + (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return '€' + Math.round(n);
}

function resolvePeriodWindows(ds, sc){
  const years = detectDatasetYears(ds);
  const curYear = years.includes(Number(sc.year)) ? Number(sc.year) : (years[0] || new Date().getFullYear());
  const mode = ['ytd', 'full', 'mat'].includes(sc.periodMode) ? sc.periodMode : 'ytd';
  const yrShort = String(curYear).slice(2);
  const fmtYmDot = ym => ym ? `${Math.floor(ym / 100)}.${String(ym % 100).padStart(2, '0')}` : '';
  const mShort = sc && sc.shareMetric === 'eur' ? '额' : '量';
  if(!ds || !ds.ym || !ds.ym.length){
    return {
      curYear, prevYear: curYear - 1, mode,
      curRangeText: String(curYear), prevRangeText: String(curYear - 1),
      shortPeriodText: mode === 'mat' ? 'MAT' : (mode === 'full' ? `${yrShort}全年` : `${yrShort} YTD`),
      periodLabel: mode === 'mat' ? `MAT 份额·${mShort}` : (mode === 'full' ? `${yrShort} 全年份额·${mShort}` : `${yrShort} 年累份额·${mShort}`),
      inCur: () => false, inPrev: () => false,
    };
  }
  const ymArr = ds.ym;
  if(mode === 'mat'){
    let maxYm = 0;
    for(let i = 0; i < ymArr.length; i++) if(ymArr[i] > maxYm) maxYm = ymArr[i];
    const ymBack = (ym, n) => { let y = Math.floor(ym / 100), m = ym % 100 - n; while(m <= 0){ m += 12; y--; } return y * 100 + m; };
    const cLo = ymBack(maxYm, 11), pHi = ymBack(maxYm, 12), pLo = ymBack(maxYm, 23);
    const endShort = `${String(Math.floor(maxYm / 100)).slice(2)}.${String(maxYm % 100).padStart(2, '0')}`;
    return {
      curYear, prevYear: curYear - 1, mode, maxYm,
      curRangeText: `${fmtYmDot(cLo)}–${fmtYmDot(maxYm)}`,
      prevRangeText: `${fmtYmDot(pLo)}–${fmtYmDot(pHi)}`,
      shortPeriodText: `MAT至${endShort}`,
      periodLabel: `MAT 份额·${mShort}`,
      inCur: ym => ym >= cLo && ym <= maxYm, inPrev: ym => ym >= pLo && ym <= pHi,
    };
  }
  if(mode === 'ytd'){
    let maxM = 0;
    for(let i = 0; i < ymArr.length; i++){
      if(Math.floor(ymArr[i] / 100) === curYear){
        const m = ymArr[i] % 100;
        if(m > maxM) maxM = m;
      }
    }
    if(maxM <= 0) maxM = 12;
    const cHi = curYear * 100 + maxM, cLo = curYear * 100 + 1;
    const pHi = (curYear - 1) * 100 + maxM, pLo = (curYear - 1) * 100 + 1;
    const mm = String(maxM).padStart(2, '0');
    return {
      curYear, prevYear: curYear - 1, mode, maxM,
      curRangeText: `${curYear}.01–${mm}`,
      prevRangeText: `${curYear - 1}.01–${mm}`,
      shortPeriodText: maxM < 12 ? `YTD 1-${maxM}月` : `${yrShort}全年`,
      periodLabel: maxM < 12 ? `${yrShort} 年累份额·${mShort} (1-${maxM}月)` : `${yrShort} 年累份额·${mShort}`,
      inCur: ym => ym >= cLo && ym <= cHi, inPrev: ym => ym >= pLo && ym <= pHi,
    };
  }
  return {
    curYear, prevYear: curYear - 1, mode: 'full',
    curRangeText: `${curYear}.01–12`,
    prevRangeText: `${curYear - 1}.01–12`,
    shortPeriodText: `${yrShort}全年`,
    periodLabel: `${yrShort} 全年份额·${mShort}`,
    inCur: ym => Math.floor(ym / 100) === curYear, inPrev: ym => Math.floor(ym / 100) === curYear - 1,
  };
}

function resolveScopeGroups(sc){
  const entityAxis = (sc && sc.entityAxis === 'brand') ? 'brand' : 'group';
  const our = (sc && sc.ourGroup) || 'Haier';
  const rawRivals = (sc && Array.isArray(sc.rivalGroups))
    ? sc.rivalGroups
    : (sc && Array.isArray(sc.groups) ? sc.groups : []);
  const seen = new Set([our]);
  const rivals = [];
  for(const g of rawRivals){
    const s = String(g || '').trim();
    if(!s || seen.has(s)) continue;
    seen.add(s);
    rivals.push(s);
  }
  return { entityAxis, ourGroup: our, rivalGroups: rivals, groups: [our, ...rivals] };
}

/* ============================== GfK 价位段份额 × 同比矩阵 ============================== */
function computeShareMatrix(ds, ruleset, scope){
  const sc = Object.assign({ market: 'ALL', seg: 'ALL', periodMode: 'ytd', shareMetric: 'units', entityAxis: 'group', priceEdges: DEFAULT_PRICE_EDGES, ourGroup: 'Haier', groups: ['Haier', 'HX', 'SS'] }, scope || {});
  const metric = sc.shareMetric === 'eur' ? 'eur' : 'units';
  const metricLabel = metric === 'eur' ? '额份额' : '量份额';
  const bands = buildBandsFromEdges(sc.priceEdges);
  const { entityAxis, groups } = resolveScopeGroups(sc);
  const entityAxisLabel = entityAxis === 'brand' ? '品牌' : '集团';
  const win = resolvePeriodWindows(ds, Object.assign({}, sc, { shareMetric: metric }));
  const mkt = sc.market && sc.market !== 'ALL' ? sc.market : '';
  const seg = sc.seg && sc.seg !== 'ALL' ? sc.seg : '';
  const priceEdges = (Array.isArray(sc.priceEdges) && sc.priceEdges.length ? sc.priceEdges : DEFAULT_PRICE_EDGES).slice();
  const makeOrigin = (totU, totE, rowCount) => ({
    source: 'GfK 实销',
    metric,
    metricLabel,
    entityAxis,
    entityAxisLabel,
    market: mkt || '全部市场',
    seg: seg || '全品类',
    periodMode: win.mode,
    shortPeriod: win.shortPeriodText,
    curRange: win.curRangeText,
    prevRange: win.prevRangeText,
    bandCount: bands.length,
    priceEdges,
    groups: groups.slice(),
    totalUnits: Math.round(totU),
    totalEur: Math.round(totE),
    totalText: metric === 'eur' ? `总额 ${fmtEurShort(totE)}` : `总量 ${fmtUnitsShort(totU)} 台`,
    rowCount,
  });
  const emptyRows = bands.map(b => ({
    label: b.label, tickTop: b.tickTop, volK: 0, valEur: 0, bandTotalText: metric === 'eur' ? '€0' : '0K', structPct: 0, structPp: 0,
    cells: groups.map(g => ({ group: g, sharePct: 0, pp: 0 })),
  }));
  if(!ds || !ds.n){
    return {
      year: win.curYear, prevYear: win.prevYear, periodMode: win.mode, periodLabel: win.periodLabel,
      metric, metricLabel, entityAxis, entityAxisLabel, bands, groups, groupTotals: groups.map(g => ({ group: g, sharePct: 0 })),
      totalUnits: 0, totalEur: 0, rows: emptyRows, origin: makeOrigin(0, 0, 0), manualEdited: false,
    };
  }
  const MKT = getCol(ds, 'COUNTRY'), S = getCol(ds, 'SEG', 'CAT1'), G = getEntityCol(ds, entityAxis);
  const U = getCol(ds, 'UNITS'), E = getCol(ds, 'EUR'), A = getCol(ds, 'ASP');
  const ymArr = ds.ym;

  const nB = bands.length;
  const curBandTot = new Float64Array(nB), prevBandTot = new Float64Array(nB);
  const curBandUnits = new Float64Array(nB);
  const curBandGrp = groups.map(() => new Float64Array(nB));
  const prevBandGrp = groups.map(() => new Float64Array(nB));
  const curGrpTot = new Float64Array(groups.length);
  let curAllTot = 0, prevAllTot = 0, curAllUnits = 0, curAllEur = 0, curRowCount = 0;
  const gIdx = new Map(groups.map((g, i) => [g, i]));

  for(let i = 0; i < ds.n; i++){
    if(mkt && MKT && MKT.labels[MKT.codes[i]] !== mkt) continue;
    if(seg && S && S.labels[S.codes[i]] !== seg) continue;
    const ym = ymArr ? ymArr[i] : win.curYear * 100 + 1;
    const isC = win.inCur(ym);
    const isP = !isC && win.inPrev(ym);
    if(!isC && !isP) continue;
    const u = U && Number.isFinite(U.vals[i]) ? U.vals[i] : 0;
    const e = E && Number.isFinite(E.vals[i]) ? E.vals[i] : 0;
    const asp = A && Number.isFinite(A.vals[i]) && A.vals[i] > 0 ? A.vals[i] : (e > 0 && u > 0 ? e / u : 0);
    const eurVal = e > 0 ? e : (u > 0 && asp > 0 ? u * asp : 0);
    const measure = metric === 'eur' ? eurVal : u;
    if(measure <= 0) continue;
    const bi = bandIndexOfPrice(asp, bands);
    const grp = G ? G.labels[G.codes[i]] : '';
    const gi = gIdx.has(grp) ? gIdx.get(grp) : -1;
    if(isC){
      curAllTot += measure;
      curBandTot[bi] += measure;
      if(u > 0){ curAllUnits += u; curBandUnits[bi] += u; }
      if(eurVal > 0) curAllEur += eurVal;
      curRowCount++;
      if(gi >= 0){ curBandGrp[gi][bi] += measure; curGrpTot[gi] += measure; }
    }else{
      prevAllTot += measure;
      prevBandTot[bi] += measure;
      if(gi >= 0) prevBandGrp[gi][bi] += measure;
    }
  }

  const r1 = v => Math.round(v * 10) / 10;
  const rows = bands.map((b, bi) => {
    const cTot = curBandTot[bi], pTot = prevBandTot[bi];
    const structCur = curAllTot > 0 ? (cTot / curAllTot) * 100 : 0;
    const structPrev = prevAllTot > 0 ? (pTot / prevAllTot) * 100 : structCur;
    const cells = groups.map((g, gi) => {
      const sCur = cTot > 0 ? (curBandGrp[gi][bi] / cTot) * 100 : 0;
      const sPrev = pTot > 0 ? (prevBandGrp[gi][bi] / pTot) * 100 : sCur;
      return { group: g, sharePct: r1(sCur), pp: prevAllTot > 0 ? r1(sCur - sPrev) : 0 };
    });
    const volK = r1(curBandUnits[bi] / 1000);
    return {
      label: b.label,
      tickTop: b.tickTop,
      volK,
      valEur: Math.round(metric === 'eur' ? cTot : 0),
      bandTotalText: metric === 'eur' ? fmtEurShort(cTot) : `${volK}K`,
      structPct: r1(structCur),
      structPp: prevAllTot > 0 ? r1(structCur - structPrev) : 0,
      cells,
    };
  });

  const groupTotals = groups.map((g, gi) => ({
    group: g,
    sharePct: curAllTot > 0 ? r1((curGrpTot[gi] / curAllTot) * 100) : 0,
  }));

  return {
    year: win.curYear,
    prevYear: win.prevYear,
    periodMode: win.mode,
    periodLabel: win.periodLabel,
    metric,
    metricLabel,
    entityAxis,
    entityAxisLabel,
    bands,
    groups,
    groupTotals,
    totalUnits: Math.round(curAllUnits),
    totalEur: Math.round(curAllEur),
    rows,
    origin: makeOrigin(curAllUnits, curAllEur, curRowCount),
    manualEdited: false,
  };
}

/* ============================== GfK 对手 & 我方卡片抽取 ============================== */
function fmtYm(ym){
  if(!ym || ym >= 999999) return '';
  const y = Math.floor(ym / 100), m = ym % 100;
  return `${y}.${m}`;
}
function fmtUnitsShort(u){
  const n = Number(u) || 0;
  if(n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 1 : 2).replace(/\.0$/, '') + 'K';
  return String(Math.round(n));
}

function extractLineupCardsForPlan(ds, ruleset, scope, opt){
  const o = opt || {};
  const sc = Object.assign({ market: 'ALL', seg: 'ALL', periodMode: 'ytd', entityAxis: 'group', priceEdges: DEFAULT_PRICE_EDGES, ourGroup: 'Haier', groups: ['Haier', 'HX', 'SS'] }, scope || {});
  const bands = buildBandsFromEdges(sc.priceEdges);
  const { entityAxis, ourGroup, rivalGroups } = resolveScopeGroups(sc);
  const rivals = rivalGroups.length ? rivalGroups : (Array.isArray(sc.rivalGroups) && sc.rivalGroups.length === 0 && sc._allowZeroRivals ? [] : (entityAxis === 'brand' ? ['Hisense', 'Samsung'] : ['HX', 'SS']));
  const perBandRival = o.perBandRival || 2;
  const perBandOur = o.perBandOur || 3;

  const emptyLane = g => ({ group: g, entity: g, entityAxis, label: `${g}`, widthRatio: 1, byBand: bands.map(() => []) });
  if(!ds || !ds.n){
    return { bands, entityAxis, rivalLanes: rivals.map(emptyLane), ourByBand: bands.map(() => []), emptyOurBands: bands.map((_, i) => i) };
  }

  const win = resolvePeriodWindows(ds, sc);
  const MKT = getCol(ds, 'COUNTRY'), S = getCol(ds, 'SEG', 'CAT1'), G = getCol(ds, 'GROUPF', 'GROUP');
  const ENT = getEntityCol(ds, entityAxis);
  const B = getCol(ds, 'BRAND'), M = getCol(ds, 'MODEL'), EEC = getCol(ds, 'EEC');
  const VOL = getCol(ds, 'VOL'), W = getCol(ds, 'WIDTH'), D = getCol(ds, 'DEPTH'), H = getCol(ds, 'HEIGHT');
  const U = getCol(ds, 'UNITS'), E = getCol(ds, 'EUR'), A = getCol(ds, 'ASP');
  const ymArr = ds.ym;
  const mkt = sc.market && sc.market !== 'ALL' ? sc.market : '';
  const seg = sc.seg && sc.seg !== 'ALL' ? sc.seg : '';
  const targetEntities = new Set([ourGroup, ...rivals]);
  const agg = new Map();

  for(let i = 0; i < ds.n; i++){
    if(mkt && MKT && MKT.labels[MKT.codes[i]] !== mkt) continue;
    if(seg && S && S.labels[S.codes[i]] !== seg) continue;
    if(ymArr && !win.inCur(ymArr[i])) continue;
    const ent = ENT ? ENT.labels[ENT.codes[i]] : '';
    if(!targetEntities.has(ent)) continue;
    const model = M ? M.labels[M.codes[i]] : '';
    if(!model || model === '(空)') continue;
    const u = U && Number.isFinite(U.vals[i]) ? U.vals[i] : 0;
    const e = E && Number.isFinite(E.vals[i]) ? E.vals[i] : 0;
    const a = A && Number.isFinite(A.vals[i]) && A.vals[i] > 0 ? A.vals[i] : (u > 0 && e > 0 ? e / u : 0);
    const key = `${ent}\0${model}`;
    let cur = agg.get(key);
    if(!cur){
      cur = {
        entity: ent,
        group: G ? G.labels[G.codes[i]] : ent,
        model,
        brand: B ? B.labels[B.codes[i]] : ent,
        eec: EEC ? EEC.labels[EEC.codes[i]] : '',
        vol: VOL && VOL.kind === 'num' && Number.isFinite(VOL.vals[i]) ? Math.round(VOL.vals[i]) : null,
        w: W && W.kind === 'num' && Number.isFinite(W.vals[i]) ? Math.round(W.vals[i]) : null,
        d: D && D.kind === 'num' && Number.isFinite(D.vals[i]) ? Math.round(D.vals[i]) : null,
        h: H && H.kind === 'num' && Number.isFinite(H.vals[i]) ? Math.round(H.vals[i]) : null,
        u: 0, e: 0, aspSum: 0, aspN: 0, firstYm: ymArr ? ymArr[i] : 0,
      };
      agg.set(key, cur);
    }
    if(u > 0) cur.u += u;
    if(e > 0) cur.e += e;
    if(a > 0){ cur.aspSum += a; cur.aspN++; }
    if(ymArr && ymArr[i] > 0 && (cur.firstYm === 0 || ymArr[i] < cur.firstYm)) cur.firstYm = ymArr[i];
  }

  const bucket = new Map();
  for(const g of [ourGroup, ...rivals]) bucket.set(g, bands.map(() => []));
  for(const it of agg.values()){
    if(it.u <= 0) continue;
    const asp = Math.round(it.e > 0 && it.u > 0 ? it.e / it.u : (it.aspN ? it.aspSum / it.aspN : 0));
    const bi = bandIndexOfPrice(asp, bands);
    const dims = (it.w && it.h) ? `${it.w}*${it.d || '?'}*${it.h}` : '';
    bucket.get(it.entity)[bi].push({
      id: puid('card'),
      model: it.model,
      brand: it.brand || it.entity,
      group: it.group || it.entity,
      eec: it.eec && it.eec !== '(空)' ? it.eec : '',
      vol: it.vol,
      dims,
      asp,
      units: Math.round(it.u),
      unitsText: fmtUnitsShort(it.u),
      launchYm: fmtYm(it.firstYm),
      bandIdx: bi,
      note: '',
      tag: '',
      image: '',
    });
  }

  const sortTop = (list, lim) => list.sort((a, b) => b.units - a.units).slice(0, lim);
  const rivalLanes = rivals.map(g => ({
    group: g,
    entity: g,
    entityAxis,
    label: `${g}`,
    widthRatio: 1,
    byBand: bucket.get(g).map(l => sortTop(l, perBandRival)),
  }));
  const ourByBand = bucket.get(ourGroup).map(l => sortTop(l, perBandOur));
  const emptyOurBands = [];
  ourByBand.forEach((l, bi) => { if(!l.length) emptyOurBands.push(bi); });
  return { bands, entityAxis, rivalLanes, ourByBand, emptyOurBands };
}

function normalizeNpdConcept(c, fallbackSeg){
  if(!c || typeof c !== 'object') return null;
  const t = (c.target && typeof c.target === 'object') ? c.target : {};
  const vol = c.vol != null && c.vol !== '' ? Number(c.vol) : (t.vol != null && t.vol !== '' ? Number(t.vol) : null);
  const eec = String(c.eec || t.eec || '').trim();
  const noise = c.noise != null && c.noise !== '' ? Number(c.noise) : (t.noise != null && t.noise !== '' ? Number(t.noise) : null);
  const kwh = c.kwh != null && c.kwh !== '' ? Number(c.kwh) : (t.kwh != null && t.kwh !== '' ? Number(t.kwh) : null);
  const targetAsp = Number(c.targetAsp ?? c.asp ?? t.asp ?? 0) || 0;
  const notes = String(c.notes || c.sellingPoints || t.notes || '').trim();
  const brand = String(c.brand || c.ourGroup || c.group || 'Haier').trim();
  const group = String(c.ourGroup || c.group || brand || 'Haier').trim();
  const seg = String(c.seg || fallbackSeg || '').trim();
  const targetLaunch = String(c.targetLaunch || '27.Q2').trim();
  const w = Number(c.widthMm || t.widthMm || 0) || null;
  const d = Number(c.depthMm || t.depthMm || 0) || null;
  const h = Number(c.heightMm || t.heightMm || 0) || null;
  const dims = (w && h) ? `${w}*${d || '?'}*${h}` : '';
  const specBits = [];
  if(Number.isFinite(vol) && vol > 0) specBits.push(`${Math.round(vol)}L`);
  if(eec) specBits.push(`NEL:${eec}`);
  if(Number.isFinite(noise) && noise > 0) specBits.push(`${Math.round(noise)}dB`);
  const specLine = specBits.join(' · ');
  const specs = specLine && notes ? `${specLine}\n${notes.slice(0, 60)}` : (specLine || notes || '高能效 / 零嵌 / 静音升级');
  return {
    name: String(c.name || '').trim(),
    brand,
    group,
    seg,
    fb: String(c.fb || 'FS'),
    vol: Number.isFinite(vol) && vol > 0 ? Math.round(vol) : null,
    eec,
    noise: Number.isFinite(noise) && noise > 0 ? Math.round(noise) : null,
    kwh: Number.isFinite(kwh) && kwh > 0 ? Math.round(kwh) : null,
    dims,
    targetAsp: Math.round(targetAsp),
    targetLaunch,
    notes,
    specs,
  };
}

function extractNpdFutureCards(npdState, scope){
  const sc = scope || {};
  const out = [];
  const concepts = (npdState && Array.isArray(npdState.concepts)) ? npdState.concepts : [];
  for(let i = 0; i < Math.min(8, concepts.length); i++){
    const nc = normalizeNpdConcept(concepts[i], sc.seg);
    if(!nc) continue;
    out.push({
      id: puid('fc'),
      model: nc.name || `新平台 ${i + 1}`,
      brand: nc.brand,
      group: nc.group,
      price: nc.targetAsp ? `${nc.targetAsp}€` : '待定',
      specs: nc.specs,
      hrDate: nc.targetLaunch || '27.Q2',
      bandIdx: i < 2 ? 0 : (i < 4 ? 1 : 2),
      badgeNo: i === 0 ? '1' : '',
      tag: nc.seg || sc.seg || '',
      image: '',
    });
  }
  if(!out.length){
    out.push(
      { id: puid('fc'), model: '旗舰高能效新平台 A', price: '1499€', specs: '500L+ · NEL: A · 35dB\n金属背板 · HCS+ 变温 · 智感灯', hrDate: '27.3.29', bandIdx: 0, badgeNo: '1', tag: '大容积节能保鲜引领', image: '' },
      { id: puid('fc'), model: '主力升级两门平台 B', price: '1049€', specs: '500L+ · NEL: C\n顶部面光源 · 杀菌净味 · 变温', hrDate: '27.1.30', bandIdx: 1, badgeNo: '3', tag: '补充两门抢增量', image: '' },
      { id: puid('fc'), model: '入门低门高性价比 C', price: '699€', specs: '402L+ · NEL: D/E\n玻璃/金属可选 · 双循环风冷', hrDate: '26.12.10', bandIdx: 2, badgeNo: '2', tag: '入门级多门低封', image: '' }
    );
  }
  return out;
}

/* ============================== 盈利能力分析表公式引擎 ============================== */
function recalcProfitRow(raw){
  const r = Object.assign({
    id: puid('pr'), platform: '', model: '', origin: '合肥', units: 0, revWan: 0,
    matCostWan: 0, matMarginPct: 50, mfgRate: 6.1, fullProfitPct: 0,
    channelRate: 56, channelRateTarget: 48, retailPrice: 0, unitCost: 0,
    actualNsv: 0, targetNsv: 0, targetCost: 0, targetMargin: 58, targetProfitRate: 3,
  }, raw || {});
  const units = Math.max(0, Number(r.units) || 0);
  const retail = Math.max(0, Number(r.retailPrice) || 0);
  let actualNsv = Number(r.actualNsv);
  if(!(actualNsv > 0) && retail > 0) actualNsv = Math.round(retail * 0.54);
  if(!(actualNsv > 0)) actualNsv = 0;
  let revWan = Number(r.revWan);
  if(!(revWan > 0) && units > 0 && actualNsv > 0) revWan = +(units * actualNsv / 10000).toFixed(1);
  if(!(revWan > 0)) revWan = 0;

  let matCostWan = Number(r.matCostWan);
  let matMarginPct = Number(r.matMarginPct);
  if(revWan > 0 && matCostWan > 0 && raw && raw._editedKey !== 'matMarginPct'){
    matMarginPct = +((1 - matCostWan / revWan) * 100).toFixed(2);
  }else if(revWan > 0 && Number.isFinite(matMarginPct)){
    matCostWan = +(revWan * (1 - matMarginPct / 100)).toFixed(1);
  }
  const mfgRate = Number.isFinite(Number(r.mfgRate)) ? Number(r.mfgRate) : 6.0;
  const chRate = Number.isFinite(Number(r.channelRate)) ? Number(r.channelRate) : 55.0;
  const chTarget = Number.isFinite(Number(r.channelRateTarget)) ? Number(r.channelRateTarget) : 48.0;
  const fullProfitPct = +(matMarginPct - mfgRate - chRate).toFixed(2);
  const targetNsv = Number(r.targetNsv) > 0 ? Number(r.targetNsv) : (retail > 0 ? Math.round(retail * (1 - chTarget / 100)) : Math.round(actualNsv));
  const targetMargin = Number.isFinite(Number(r.targetMargin)) ? Number(r.targetMargin) : 58;
  const targetCost = targetNsv > 0 ? Math.round(targetNsv * (1 - targetMargin / 100)) : Math.round(Number(r.unitCost) || 0);
  const unitCost = Number(r.unitCost) > 0 ? Math.round(Number(r.unitCost)) : (units > 0 && revWan > 0 ? Math.round((revWan * 10000) / units) : 0);

  return {
    id: r.id,
    platform: String(r.platform || ''),
    model: String(r.model || ''),
    origin: String(r.origin || ''),
    units: Math.round(units),
    revWan: +(revWan || 0).toFixed(1),
    matCostWan: +(matCostWan || 0).toFixed(1),
    matMarginPct: +(matMarginPct || 0).toFixed(2),
    mfgRate: +mfgRate.toFixed(2),
    fullProfitPct,
    channelRate: +chRate.toFixed(2),
    channelRateTarget: +chTarget.toFixed(2),
    retailPrice: Math.round(retail),
    unitCost,
    actualNsv: Math.round(actualNsv),
    targetNsv: +(targetNsv || 0).toFixed(1),
    targetCost: Math.round(targetCost || 0),
    targetMargin: +targetMargin.toFixed(0),
    targetProfitRate: Number.isFinite(Number(r.targetProfitRate)) ? Math.round(Number(r.targetProfitRate)) : 3,
  };
}

function recalcProfitTable(rows){
  const list = (rows || []).map(recalcProfitRow);
  let totalUnits = 0, totalRev = 0, totalMatCost = 0, profitWeighted = 0;
  for(const r of list){
    totalUnits += r.units;
    totalRev += r.revWan;
    totalMatCost += r.matCostWan;
    profitWeighted += r.fullProfitPct * (r.revWan || 1);
  }
  const revWeightDen = list.reduce((s, r) => s + (r.revWan || 1), 0) || 1;
  const weightedMatMargin = totalRev > 0 ? +((1 - totalMatCost / totalRev) * 100).toFixed(1) : 0;
  const weightedFullProfit = +(profitWeighted / revWeightDen).toFixed(1);
  const summaryText = `现状：销量 ${fmtUnitsShort(totalUnits)} 台，收入 ${Math.round(totalRev)} 万欧，全流程利润率 ${weightedFullProfit}%，材料毛利 ${weightedMatMargin}%；目标：全流程实现盈利，低端 1%，中端 3%，高端 5%`;
  return { rows: list, totalUnits, totalRevWan: +totalRev.toFixed(1), weightedMatMargin, weightedFullProfit, summaryText };
}

function extractProfitRowsFromGfk(ds, ruleset, scope){
  const sc = Object.assign({ market: 'ALL', seg: 'ALL', ourGroup: 'Haier' }, scope || {});
  const lineup = extractLineupCardsForPlan(ds, ruleset, sc, { perBandOur: 6 });
  const raw = [];
  for(const bandList of lineup.ourByBand){
    for(const c of bandList){
      const retail = c.asp || 899;
      const units = Math.max(1, c.units || 0);
      const platform = `${c.dims || '700*675*2006'}\n${c.vol ? c.vol + 'L' : '主力平台'}`;
      const chRate = retail < 750 ? 63 : (retail < 1050 ? 57 : 52);
      const mMargin = retail < 750 ? 51 : (retail < 1050 ? 56 : 59);
      const tMargin = retail < 750 ? 55 : (retail < 1050 ? 59 : 60);
      const tProf = retail < 750 ? 1 : (retail < 1050 ? 3 : 5);
      const actualNsv = Math.round(retail * (1 - chRate / 100) * 1.15);
      const revWan = +(units * actualNsv / 10000).toFixed(1);
      const matCostWan = +(revWan * (1 - mMargin / 100)).toFixed(1);
      raw.push({
        id: puid('pr'), platform, model: c.model, origin: '合肥', units, revWan, matCostWan,
        matMarginPct: mMargin, mfgRate: retail < 750 ? 6.5 : 5.8, channelRate: chRate, channelRateTarget: 48,
        retailPrice: retail, actualNsv, targetMargin: tMargin, targetProfitRate: tProf,
      });
    }
  }
  if(!raw.length){
    raw.push(
      { platform: '700*688*1775\n402L 四门', model: 'Hfr3718dnmd', origin: '合肥', units: 2730, revWan: 101, matCostWan: 52, matMarginPct: 49.1, mfgRate: 6.1, channelRate: 65, channelRateTarget: 48, retailPrice: 699, unitCost: 1398, actualNsv: 371, targetNsv: 339, targetMargin: 55, targetProfitRate: 1 },
      { platform: '700*675*1900\n446L 四门/三门', model: 'Hfr5719enpt', origin: '合肥', units: 2416, revWan: 115, matCostWan: 47, matMarginPct: 59.3, mfgRate: 5.8, channelRate: 51.6, channelRateTarget: 48, retailPrice: 749, unitCost: 1427, actualNsv: 474, targetNsv: 365, targetMargin: 59, targetProfitRate: 3 },
      { platform: '700*675*2006\n485L 三门', model: 'Htr5720enmg', origin: '合肥', units: 3337, revWan: 156, matCostWan: 65, matMarginPct: 58.2, mfgRate: 6.9, channelRate: 63.3, channelRateTarget: 48, retailPrice: 1049, unitCost: 1443, actualNsv: 466, targetNsv: 522, targetMargin: 59, targetProfitRate: 5 },
      { platform: '700*675*2006\n485L 三门', model: 'Htw7720bnmm', origin: '合肥', units: 427, revWan: 31, matCostWan: 13, matMarginPct: 58.1, mfgRate: 4.4, channelRate: 54.3, channelRateTarget: 48, retailPrice: 1349, unitCost: 2268, actualNsv: 732, targetNsv: 679, targetMargin: 60, targetProfitRate: 5 }
    );
  }
  return recalcProfitTable(raw);
}

function parsePastedProfitTsv(text){
  const lines = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.trim().length > 0);
  if(!lines.length) return recalcProfitTable([]);
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const grid = lines.map(l => l.split(sep).map(c => c.trim()));
  const firstJoin = grid[0].join(' ');
  const startIdx = /型号|销量|产地|收入|毛利|零售价|model|units/i.test(firstJoin) ? 1 : 0;
  let lastPlatform = '';
  const rows = [];
  for(let i = startIdx; i < grid.length; i++){
    const c = grid[i];
    if(c.length < 3) continue;
    // 兼容用户从 Excel 直接复制含「平台+型号」或仅含「型号+产地」两种表头
    const hasPlatformCol = c.length >= 16;
    const off = hasPlatformCol ? 1 : 0;
    const platform = hasPlatformCol ? (c[0] || lastPlatform) : lastPlatform;
    if(platform) lastPlatform = platform;
    const model = c[off] || '';
    if(!model) continue;
    rows.push({
      id: puid('pr'),
      platform,
      model,
      origin: c[off + 1] || '',
      units: numOrNull(c[off + 2]) ?? 0,
      revWan: numOrNull(c[off + 3]) ?? 0,
      matCostWan: numOrNull(c[off + 4]) ?? 0,
      matMarginPct: numOrNull(c[off + 5]) ?? 50,
      mfgRate: numOrNull(c[off + 6]) ?? 6,
      channelRate: numOrNull(c[off + 8]) ?? 55,
      channelRateTarget: numOrNull(c[off + 9]) ?? 48,
      retailPrice: numOrNull(c[off + 10]) ?? 0,
      unitCost: numOrNull(c[off + 11]) ?? 0,
      actualNsv: numOrNull(c[off + 12]) ?? 0,
      targetNsv: numOrNull(c[off + 13]) ?? 0,
      targetMargin: numOrNull(c[off + 15]) ?? 58,
      targetProfitRate: numOrNull(c[off + 16]) ?? 3,
      _editedKey: numOrNull(c[off + 4]) != null ? 'matCostWan' : 'matMarginPct',
    });
  }
  return recalcProfitTable(rows);
}

function extractNpdFutureCardsByBand(npdState, bands, scope){
  const list = Array.isArray(bands) && bands.length ? bands : buildBandsFromEdges(DEFAULT_PRICE_EDGES);
  const byBand = list.map(() => []);
  const flat = extractNpdFutureCards(npdState, scope);
  flat.forEach((c, idx) => {
    const priceNum = Number(String(c.price || '').replace(/[^\d.]/g, '')) || 0;
    const bi = priceNum > 0 ? bandIndexOfPrice(priceNum, list) : Math.min(list.length - 1, idx % list.length);
    byBand[bi].push(Object.assign({}, c, { bandIdx: bi }));
  });
  return byBand;
}

/* ============================== 本地初判 + 智小能全链路规划（用户→对标→27目标→27阵容→问题需求） ============================== */
const EEC_RANK_PL = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7 };
function generateLocalPlanDraft(share, lineup, npdState, scope){
  const sc = scope || {};
  const bands = (share && share.bands) || buildBandsFromEdges(sc.priceEdges);
  const rows = (share && share.rows) || [];
  const ourGroup = sc.ourGroup || 'Haier';
  const ourTot = share && share.groupTotals ? (share.groupTotals.find(x => x.group === ourGroup)?.sharePct ?? 0) : 0;
  const conclusions = [];
  const futureByBand = bands.map(() => []);
  const weakBands = [];
  const gapNotes = [];

  for(let bi = 0; bi < bands.length; bi++){
    const b = bands[bi];
    const sr = rows[bi] || { cells: [], structPct: 0 };
    const ourCell = (sr.cells && sr.cells[0]) || { sharePct: 0, pp: 0 };
    const rivalCells = (sr.cells || []).slice(1);
    const leader = rivalCells.slice().sort((a, x) => x.sharePct - a.sharePct)[0] || null;
    const ourCards = (lineup && lineup.ourByBand && lineup.ourByBand[bi]) || [];
    const rivalCards = (lineup && lineup.rivalLanes || []).flatMap(l => (l.byBand && l.byBand[bi]) || []);
    const bestRivalEec = rivalCards.map(c => EEC_RANK_PL[c.eec] || 9).sort((a, x) => a - x)[0] || 9;
    const bestOurEec = ourCards.map(c => EEC_RANK_PL[c.eec] || 9).sort((a, x) => a - x)[0] || 9;
    const bestRivalVol = Math.max(0, ...rivalCards.map(c => Number(c.vol) || 0));
    const bestOurVol = Math.max(0, ...ourCards.map(c => Number(c.vol) || 0));

    if(!ourCards.length && rivalCards.length){
      conclusions.push({ bandLabel: b.label, text: `空白缺位\n(${leader ? leader.group + ' ' + leader.sharePct + '%' : '竞品占优'})`, tone: 'high' });
      weakBands.push(b.label);
      const midPrice = b.max === Infinity ? b.min + 100 : Math.round((b.min + b.max) / 2);
      futureByBand[bi].push({ id: puid('fc'), model: `补位 ${b.label} 标杆`, price: `${midPrice}€`, specs: `${bestRivalVol ? bestRivalVol + 'L+ · ' : ''}NEL:${bestRivalEec <= 2 ? 'A' : 'B'} 静音`, hrDate: '27.Q2', bandIdx: bi, image: '' });
      gapNotes.push(`${b.label}段产品空白`);
    }else if(leader && leader.sharePct - ourCell.sharePct >= 8){
      const reasons = [];
      if(bestRivalEec < bestOurEec) reasons.push('能效偏弱');
      if(bestRivalVol > bestOurVol + 20) reasons.push('容积偏小');
      if(!reasons.length) reasons.push(`落后${(leader.sharePct - ourCell.sharePct).toFixed(0)}pp`);
      conclusions.push({ bandLabel: b.label, text: `${reasons.join('\n')}\nVS ${leader.group}`, tone: 'warn' });
      weakBands.push(b.label);
      const midPrice = b.max === Infinity ? b.min + 100 : Math.round((b.min + b.max) / 2);
      futureByBand[bi].push({ id: puid('fc'), model: `升级 ${b.label} 主力`, price: `${midPrice}€`, specs: `对标${leader.group} · 降本升能效`, hrDate: '27.Q3', bandIdx: bi, image: '' });
    }else if(ourCards.length){
      conclusions.push({ bandLabel: b.label, text: `份额 ${ourCell.sharePct}%\n${ourCell.pp >= 0 ? '守势升级' : '止跌稳价'}`, tone: ourCell.pp >= 0 ? 'ok' : 'warn' });
    }else{
      conclusions.push({ bandLabel: b.label, text: '非核心档', tone: 'muted' });
    }
  }

  // 把现有新品草案也并入对应价位段
  const existingConcepts = extractNpdFutureCards(npdState, sc);
  if(npdState && Array.isArray(npdState.concepts) && npdState.concepts.length){
    existingConcepts.forEach(c => {
      const pNum = Number(String(c.price || '').replace(/[^\d.]/g, '')) || 0;
      const bi = pNum > 0 ? bandIndexOfPrice(pNum, bands) : 0;
      if(byBandCount(futureByBand[bi]) < 2) futureByBand[bi].unshift(Object.assign({}, c, { bandIdx: bi }));
    });
  }

  const nextYr = String((share ? share.year : new Date().getFullYear()) + 1).slice(2);
  const tgtShare = +(ourTot + (weakBands.length >= 2 ? 2.5 : 1.5)).toFixed(1);
  const target27 = `整体：\n份额：${ourTot}%→${tgtShare}%\n收入：↑10%+\n毛利率：\n+2~4pp\n重点：${weakBands.slice(0, 2).join('/') || '结构升级'}`;
  const issues = `① 关键缺口：\n${gapNotes.length ? gapNotes.slice(0, 2).join('\n') : '高能效 A/B 级补强'}\n② 降本需求：\n材料成本降 5%\n制造费降 5%\n环节费率控 48%`;
  return { conclusions, target27, futureByBand, issues, tgtShare };
}
const byBandCount = arr => Array.isArray(arr) ? arr.length : 0;

function defaultPersonaBlocks(bands, region){
  const n = Math.max(1, (bands && bands.length) || 5);
  const topSpan = Math.max(1, Math.ceil(n * 0.4));
  const botSpan = Math.max(1, n - topSpan);
  const reg = region && region !== 'ALL' ? region : '欧洲';
  return [
    { title: '品质升级人群', sub: `${reg}中产家庭 / 改善型业主`, body: '购买关键因素：\n① 偏好本土与韩系高端\n② 精细分储与长效保鲜\n③ 高能效与超静音（A/B 级）\n④ 厨房美学与进阶体验', bandSpan: topSpan, ratio: topSpan / n, source: 'local' },
    { title: '大家庭务实人群', sub: `${reg}多人口 / 集中采购家庭`, body: '购买关键因素：\n① 实用大容量\n② 高性价比与促销敏感\n③ C/D/E 级关注长期电费', bandSpan: botSpan, ratio: botSpan / n, source: 'local' },
  ];
}

function buildPlanFactPack(plan, ds, ruleset, npdState){
  const sc = (plan && plan.scope) || pickScopeDefaults(ds);
  const share = computeShareMatrix(ds, ruleset, sc);
  const lineup = extractLineupCardsForPlan(ds, ruleset, sc);
  const { entityAxis, ourGroup, rivalGroups } = resolveScopeGroups(sc);
  const eprelTop = (npdState && Array.isArray(npdState.records) ? npdState.records : [])
    .filter(r => r && ((entityAxis === 'brand' ? r.brand : r.group) === ourGroup || rivalGroups.includes(entityAxis === 'brand' ? r.brand : r.group)))
    .slice(0, 24)
    .map(r => ({ group: r.group, brand: r.brand, model: r.model, eec: r.eec, vol: r.vol, noise: r.noise, marketDate: r.marketDate }));
  return {
    market: sc.market && sc.market !== 'ALL' ? sc.market : '欧洲',
    seg: sc.seg && sc.seg !== 'ALL' ? sc.seg : '冰箱全品类',
    year: share.year,
    periodMode: share.periodMode,
    periodLabel: share.periodLabel,
    shareMetric: share.metric,
    shareMetricLabel: share.metricLabel,
    entityAxis,
    entityAxisLabel: entityAxis === 'brand' ? '品牌' : '集团',
    ourGroup,
    rivalGroups,
    priceBands: share.bands.map((b, bi) => ({
      bandIdx: bi,
      label: b.label,
      structPct: share.rows[bi]?.structPct ?? 0,
      volK: share.rows[bi]?.volK ?? 0,
      bandTotalText: share.rows[bi]?.bandTotalText || `${share.rows[bi]?.volK ?? 0}K`,
      shares: (share.rows[bi]?.cells || []).map(c => ({ group: c.group, sharePct: c.sharePct, pp: c.pp })),
      ourModels: (lineup.ourByBand[bi] || []).map(c => ({ model: c.model, eec: c.eec, vol: c.vol, asp: c.asp, units: c.units })),
      rivalModels: lineup.rivalLanes.map(ln => ({
        group: ln.group,
        models: (ln.byBand[bi] || []).map(c => ({ model: c.model, eec: c.eec, vol: c.vol, asp: c.asp, units: c.units })),
      })),
    })),
    eprelPreview: eprelTop,
  };
}

function buildPlanZhixiaonengPrompt(factPack, opts){
  const mode = (opts && opts.mode) || 'full'; // 'full' | 'persona' | 'strategy'
  const bandsTxt = (factPack.priceBands || []).map(b => b.label).join(' | ');
  const tasks = [];
  if(mode === 'full' || mode === 'persona'){
    tasks.push('1. 用户洞察（persona）：请结合目标国家/地区与各价位段，细分 2 类目标用户人群及其购买关键因素（含 bandSpan 对应价位段数量，之和等于 ' + factPack.priceBands.length + '）。');
  }
  if(mode === 'full' || mode === 'strategy'){
    tasks.push('2. 对标结论（conclusions）：请联网检索对比所选对手（' + factPack.rivalGroups.join('、') + '）与 ' + factPack.ourGroup + ' 在售及新品的真实参数/卖点/保鲜/能效/噪音/外观，严格按「' + bandsTxt + '」共 ' + factPack.priceBands.length + ' 个价位段分别输出简短犀利的对标结论（tone: high/warn/ok）。');
    tasks.push('3. 27年目标（target27 & targetBar）：基于份额差距与对标结论给出 27 年份额、收入增长与毛利率目标。');
    tasks.push('4. 27年阵容（futureLineup）：按同样的 ' + factPack.priceBands.length + ' 个价位段给出建议布局的产品平台（型号/方向、目标价、核心参数卖点、建议上市节点）。');
    tasks.push('5. 问题与需求（issues）：提炼降本、降费率、平台补位等当前核心问题与需求。');
  }
  const schema = `{
  "action": "applyPlanInsights",
  "persona": [{"title":"品质升级人群","sub":"国家/地区细分人群","body":"购买关键因素：\\n① ...\\n② ...","bandSpan":2}],
  "conclusions": [${(factPack.priceBands || []).map(b => `{"bandLabel":"${b.label}","text":"核心差距或策略","tone":"high"}`).join(',')}],
  "targetBar": "市场目标：...",
  "target27": "整体：\\n份额：...\\n收入：...\\n毛利率：...",
  "futureLineup": [{"bandLabel":"${(factPack.priceBands[0] || {}).label || ''}","model":"建议新平台","price":"1499€","specs":"500L+ · NEL:A · 35dB","hrDate":"27.Q2"}],
  "issues": "①新平台需求：\\n..."
}`;
  return [
    `【AnyD 规划页 · 智小能联网综合规划指令】`,
    `范围：${factPack.market} · ${factPack.seg} · ${factPack.periodLabel}（${factPack.shareMetricLabel || '量份额'}） · 我方 ${factPack.ourGroup} vs 对手 ${factPack.rivalGroups.join(' / ')}`,
    `价位段（从高到低共 ${factPack.priceBands.length} 档）：${bandsTxt}`,
    ``,
    `请执行以下分析（如需工作台实时数据，可调用 getPlanContext；分析完成后直接通过 applyPlanInsights 写回规划画布，或在回复中给出下方 JSON）：`,
    ...tasks,
    ``,
    `返回 JSON 格式：`,
    '```json',
    schema,
    '```',
    ``,
    `当前 GfK 事实摘要：`,
    JSON.stringify(factPack.priceBands.map(b => ({ band: b.label, total: b.bandTotalText, struct: b.structPct + '%', shares: b.shares, our: b.ourModels, rivals: b.rivalModels }))),
  ].join('\n');
}

function parseInsightsInput(input){
  if(input && typeof input === 'object') return input;
  const s = String(input || '').trim();
  if(!s) return null;
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const cand = fenced ? fenced[1].trim() : s;
  try{ return JSON.parse(cand); }catch{}
  const i0 = cand.indexOf('{'), i1 = cand.lastIndexOf('}');
  if(i0 >= 0 && i1 > i0){
    try{ return JSON.parse(cand.slice(i0, i1 + 1)); }catch{}
  }
  return null;
}

function applyPlanInsightsPayload(slide, payload, opt){
  const data = parseInsightsInput(payload);
  if(!data || typeof data !== 'object') throw new Error('未能解析规划结论 JSON');
  if(!slide || !Array.isArray(slide.elements)) throw new Error('目标规划页无效');
  const updated = [];
  const shareEl = slide.elements.find(e => e.type === 'share_table');
  const bands = (shareEl && shareEl.data && shareEl.data.matrix && shareEl.data.matrix.bands) || buildBandsFromEdges(DEFAULT_PRICE_EDGES);

  if(Array.isArray(data.persona) && data.persona.length){
    const pEl = slide.elements.find(e => e.type === 'persona');
    if(pEl){
      const totSpan = data.persona.reduce((s, x) => s + (Number(x.bandSpan) || 1), 0) || 1;
      pEl.data.blocks = data.persona.map(x => ({
        title: String(x.title || '目标人群'),
        sub: String(x.sub || ''),
        body: String(x.body || (Array.isArray(x.factors) ? '购买关键因素：\n' + x.factors.map((f, fi) => `①②③④⑤⑥`[fi] + ' ' + f).join('\n') : '')),
        bandSpan: Number(x.bandSpan) || 1,
        ratio: (Number(x.bandSpan) || 1) / totSpan,
        source: 'zhixiaoneng',
      }));
      pEl.data.source = 'zhixiaoneng';
      updated.push('用户洞察');
    }
  }

  if(Array.isArray(data.conclusions) && data.conclusions.length){
    const cEl = slide.elements.find(e => e.type === 'conclusion');
    if(cEl){
      cEl.data.bands = bands;
      cEl.data.rows = bands.map((b, bi) => {
        const hit = data.conclusions.find(r => r && r.bandLabel === b.label) || data.conclusions[bi];
        return {
          bandLabel: b.label,
          text: hit ? String(hit.text || hit.conclusion || '') : '',
          tone: (hit && ['high', 'warn', 'ok', 'muted'].includes(hit.tone)) ? hit.tone : 'warn',
        };
      });
      cEl.data.source = 'zhixiaoneng';
      updated.push('对标结论');
    }
  }

  if(data.targetBar && String(data.targetBar).trim()){
    slide.targetBar = String(data.targetBar).trim();
    updated.push('市场目标横条');
  }

  if(data.target27 && String(data.target27).trim()){
    const tEl = slide.elements.find(e => e.type === 'text_box' && /目标/.test((e.data && e.data.header) || ''));
    if(tEl){ tEl.data.text = String(data.target27).trim(); tEl.data.source = 'zhixiaoneng'; updated.push('27年目标'); }
  }

  if(Array.isArray(data.futureLineup) && data.futureLineup.length){
    const fEl = slide.elements.find(e => e.type === 'future_lane');
    if(fEl){
      const byBand = bands.map(() => []);
      data.futureLineup.forEach((item, idx) => {
        let bi = -1;
        if(Number.isInteger(item.bandIdx) && item.bandIdx >= 0 && item.bandIdx < bands.length) bi = item.bandIdx;
        else if(item.bandLabel) bi = bands.findIndex(b => b.label === item.bandLabel);
        if(bi < 0){
          const pNum = Number(String(item.price || '').replace(/[^\d.]/g, '')) || 0;
          bi = pNum > 0 ? bandIndexOfPrice(pNum, bands) : Math.min(bands.length - 1, idx % bands.length);
        }
        byBand[bi].push({
          id: puid('fc'),
          model: String(item.model || `建议新品 ${idx + 1}`),
          price: String(item.price || ''),
          specs: String(item.specs || ''),
          hrDate: String(item.hrDate || '27.Q2'),
          bandIdx: bi,
          image: '',
        });
      });
      fEl.data.bands = bands;
      fEl.data.byBand = byBand;
      fEl.data.source = 'zhixiaoneng';
      updated.push('27年阵容');
    }
  }

  if(data.issues && String(data.issues).trim()){
    const iEl = slide.elements.find(e => e.type === 'issue_box');
    if(iEl){ iEl.data.text = String(data.issues).trim(); iEl.data.source = 'zhixiaoneng'; updated.push('问题和需求'); }
  }
  return updated;
}

/* ============================== 自动空档提示同步与清理（绝不遮挡加品 + 按钮） ============================== */
function reconcileAutoGapCallouts(slide){
  if(!slide || !Array.isArray(slide.elements)) return slide;
  // 清理旧的自动空档框
  slide.elements = slide.elements.filter(el => !(el && el.type === 'callout_box' && el.data && el.data.autoGap));
  const ourEl = slide.elements.find(e => e.type === 'product_lane' && e.data && e.data.role === 'our');
  if(!ourEl || !ourEl.data) return slide;
  const bands = Array.isArray(ourEl.data.bands) ? ourEl.data.bands : [];
  const ln = Array.isArray(ourEl.data.lanes) ? ourEl.data.lanes[0] : null;
  if(!bands.length || !ln || !Array.isArray(ln.byBand)) return slide;

  // 仅在顶部连续空档（高端 1-2 档）放置提示框，留出右侧 30px 绝不遮挡「+」按钮
  const topEmpty = [];
  for(let bi = 0; bi < Math.min(2, bands.length); bi++){
    const list = ln.byBand[bi];
    if(!Array.isArray(list) || !list.length) topEmpty.push(bi);
    else break;
  }
  if(!topEmpty.length) return slide;

  const topOffset = 24 + 22; // 24px col header + 22px lane label
  const bodyH = Math.max(40, ourEl.h - topOffset);
  const bandH = bodyH / bands.length;
  const firstBi = topEmpty[0];
  const spanCount = topEmpty.length;
  const cx = Math.round(ourEl.x + 6);
  const cy = Math.round(ourEl.y + topOffset + firstBi * bandH + 6);
  const cw = Math.max(60, Math.round(ourEl.w - 30));
  const ch = Math.max(36, Math.round(spanCount * bandH - 12));

  slide.elements.push(createElement('callout_box', { x: cx, y: cy, w: cw, h: ch }, {
    label: '无产品',
    labelPos: 'center',
    border: '#C00000',
    strokeW: 1.8,
    dash: 'dashDot',
    color: '#C00000',
    fontSize: 12,
    autoGap: true,
    gapBands: topEmpty.slice(),
  }));
  return slide;
}

function syncRoadmapSlideToScope(slide, ds, ruleset, npdState, scope, opt){
  if(!slide || !Array.isArray(slide.elements)) return slide;
  const o = opt || {};
  const sc = scope || pickScopeDefaults(ds);
  const { entityAxis, ourGroup, rivalGroups } = resolveScopeGroups(sc);
  sc.entityAxis = entityAxis;
  sc.groups = [ourGroup, ...rivalGroups];
  const share = computeShareMatrix(ds, ruleset, sc);
  const lineup = extractLineupCardsForPlan(ds, ruleset, sc);
  const draft = o.applyLocalDraft ? generateLocalPlanDraft(share, lineup, npdState, sc) : null;
  const bands = share.bands;
  const segTitle = sc.seg && sc.seg !== 'ALL' ? sc.seg : '冰箱全品类';
  const mktTitle = sc.market && sc.market !== 'ALL' ? sc.market : '欧洲';
  const nextYrShort = String(share.year + 1).slice(2);

  slide.title = `${segTitle} 目标和规划 - ${mktTitle}`;
  slide.elements.forEach(el => {
    if(el.type === 'share_table'){
      el.data.header = share.periodLabel;
      el.data.matrix = share;
    }else if(el.type === 'product_lane' && el.data.role === 'rival'){
      el.data.header = entityAxis === 'brand' ? '竞品品牌' : '对手';
      el.data.entityAxis = entityAxis;
      el.data.lanes = lineup.rivalLanes;
      el.data.bands = bands;
    }else if(el.type === 'product_lane' && el.data.role === 'our'){
      el.data.header = `${ourGroup} 现状`;
      el.data.entityAxis = entityAxis;
      el.data.lanes = [{ group: ourGroup, entity: ourGroup, entityAxis, label: `${ourGroup} 机型`, widthRatio: 1, byBand: lineup.ourByBand }];
      el.data.bands = bands;
    }else if(el.type === 'conclusion'){
      el.data.bands = bands;
      if(draft) el.data.rows = draft.conclusions;
      else{
        const old = Array.isArray(el.data.rows) ? el.data.rows : [];
        const localFallback = generateLocalPlanDraft(share, lineup, npdState, sc).conclusions;
        el.data.rows = bands.map((b, bi) => old.find(x => x.bandLabel === b.label) || localFallback[bi]);
      }
    }else if(el.type === 'future_lane'){
      el.data.header = `${nextYrShort} 年阵容`;
      el.data.bands = bands;
      if(draft) el.data.byBand = draft.futureByBand;
      else{
        const oldFlat = Array.isArray(el.data.byBand) ? el.data.byBand.flat() : (Array.isArray(el.data.cards) ? el.data.cards : []);
        const nextByBand = bands.map(() => []);
        oldFlat.forEach(c => {
          const pNum = Number(String(c.price || '').replace(/[^\d.]/g, '')) || 0;
          const bi = pNum > 0 ? bandIndexOfPrice(pNum, bands) : Math.min(bands.length - 1, Number(c.bandIdx) || 0);
          nextByBand[bi].push(Object.assign({}, c, { bandIdx: bi }));
        });
        el.data.byBand = nextByBand;
      }
    }else if(el.type === 'persona' && (!el.data.blocks || !el.data.blocks.length || o.applyLocalDraft)){
      el.data.blocks = defaultPersonaBlocks(bands, mktTitle);
    }else if(el.type === 'text_box' && /目标/.test((el.data && el.data.header) || '') && draft){
      el.data.header = `${nextYrShort} 年目标`;
      el.data.text = draft.target27;
    }else if(el.type === 'issue_box' && draft){
      el.data.text = draft.issues;
    }
  });
  reconcileAutoGapCallouts(slide);
  return slide;
}

/* ============================== 一键从已有「对阵」导入为规划底图 ============================== */
function extractPriceEdgesFromLineupMatrix(matrix, fallbackEdges){
  const fallback = (Array.isArray(fallbackEdges) && fallbackEdges.length ? fallbackEdges : DEFAULT_PRICE_EDGES).slice();
  if(!matrix) return fallback;
  const bandLo = b => (b && b.lo != null ? Number(b.lo) : (b && b.min != null ? Number(b.min) : NaN));
  const bandHi = b => (b && b.hi != null ? Number(b.hi) : (b && b.max != null ? Number(b.max) : NaN));
  const rows = Array.isArray(matrix.rows) ? matrix.rows : [];
  const priceRows = rows.filter(r => r && r.band && (Number.isFinite(bandLo(r.band)) || Number.isFinite(bandHi(r.band))));
  const srcBands = priceRows.length ? priceRows.map(r => r.band) : (Array.isArray(matrix.bands) ? matrix.bands : []);
  if(!srcBands.length) return fallback;
  const edgeSet = new Set();
  srcBands.forEach(b => {
    const lo = bandLo(b), hi = bandHi(b);
    if(Number.isFinite(lo) && lo > 0) edgeSet.add(Math.round(lo));
    if(Number.isFinite(hi) && hi > 0 && hi < 1e8) edgeSet.add(Math.round(hi));
  });
  const edges = [...edgeSet].sort((a, b) => a - b);
  return edges.length ? edges : fallback;
}

function importLineupToPlanSlide(slide, lineup, matrix, ds, ruleset, npdState, scope, opt){
  const o = opt || {};
  const sc = scope || pickScopeDefaults(ds);
  const cards = (matrix && Array.isArray(matrix.cards)) ? matrix.cards : [];
  const colA = (lineup && (lineup.colAxis || lineup.axisMode)) || (matrix && matrix.colAxis) || '';
  const subA = (lineup && lineup.subColAxis) || (matrix && matrix.subColAxis) || '';
  const entityAxis = (o.entityAxis === 'brand' || o.entityAxis === 'group')
    ? o.entityAxis
    : ((colA === 'brand' || subA === 'brand') ? 'brand' : ((colA === 'group' || subA === 'group') ? 'group' : (sc.entityAxis || 'group')));

  const entityOfCard = c => {
    const v = entityAxis === 'brand' ? (c.brand || c.group) : (c.group || c.brand);
    return String(v || '').trim();
  };

  // 从对阵提取市场、品类、价位段与品牌/集团列顺序
  if(lineup && lineup.market) sc.market = lineup.market;
  const luSegFilter = lineup && lineup.filters && Array.isArray(lineup.filters.seg) ? lineup.filters.seg : [];
  if(luSegFilter.length === 1) sc.seg = luSegFilter[0];
  else if(cards.length){
    const segCnt = new Map();
    cards.forEach(c => { if(c.seg) segCnt.set(c.seg, (segCnt.get(c.seg) || 0) + (c.u || 1)); });
    const topSeg = [...segCnt.entries()].sort((a, b) => b[1] - a[1])[0];
    if(topSeg && topSeg[0] && (!sc.seg || sc.seg === 'ALL')) sc.seg = topSeg[0];
  }

  const priceEdges = extractPriceEdgesFromLineupMatrix(matrix, sc.priceEdges);
  sc.priceEdges = priceEdges;
  sc.entityAxis = entityAxis;
  const bands = buildBandsFromEdges(priceEdges);

  // 收集对阵中出现的实体（优先按对阵列序，再按销量降序）
  const entUnits = new Map();
  const colOrderMap = new Map();
  const orderedEnts = [];
  const pushEnt = (e, fromCol) => {
    if(!e) return;
    if(fromCol && !colOrderMap.has(e)) colOrderMap.set(e, colOrderMap.size);
    if(!orderedEnts.includes(e)) orderedEnts.push(e);
  };
  if(matrix && Array.isArray(matrix.cols) && (colA === entityAxis || subA === entityAxis)){
    matrix.cols.forEach(col => {
      let k = '';
      if(colA === entityAxis){
        // 3D 对阵（如 group × segg）时 col.label 是子列维度，实体在一级 superMeta / superKey 中
        k = subA
          ? ((col.superMeta && (col.superMeta.label || col.superMeta.key)) || col.superKey || col.superGroup || '')
          : (col.label || col.key || '');
      }else{
        k = (col.subMeta && (col.subMeta.label || col.subMeta.key)) || col.subLabel || col.label || col.key || '';
      }
      if(k) pushEnt(String(k).trim(), true);
    });
  }
  cards.forEach(c => {
    const e = entityOfCard(c);
    if(!e) return;
    entUnits.set(e, (entUnits.get(e) || 0) + (Number(c.u) || 1));
    pushEnt(e, false);
  });
  orderedEnts.sort((a, b) => {
    const ia = colOrderMap.has(a) ? colOrderMap.get(a) : 1e9;
    const ib = colOrderMap.has(b) ? colOrderMap.get(b) : 1e9;
    if(ia !== ib) return ia - ib;
    return (entUnits.get(b) || 0) - (entUnits.get(a) || 0);
  });

  // 选定我方与对手（不设 3 个硬上限）
  const focus = (lineup && lineup.focus && String(lineup.focus).trim()) || '';
  let ourEntity = sc.ourGroup || 'Haier';
  if(focus && orderedEnts.includes(focus)) ourEntity = focus;
  else if(orderedEnts.includes(ourEntity)) { /* keep */ }
  else {
    const haierHit = orderedEnts.find(e => /haier/i.test(e));
    if(haierHit) ourEntity = haierHit;
    else if(orderedEnts[0]) ourEntity = orderedEnts[0];
  }
  const rivalEntities = orderedEnts.filter(e => e !== ourEntity);
  sc.ourGroup = ourEntity;
  sc.rivalGroups = rivalEntities.slice();
  sc.groups = [ourEntity, ...rivalEntities];

  const perBandRival = o.perBandRival || 2;
  const perBandOur = o.perBandOur || 3;

  const toPlanCard = (c, bi) => {
    const asp = Number.isFinite(Number(c.asp)) ? Math.round(Number(c.asp)) : 0;
    const u = Number.isFinite(Number(c.u)) ? Math.round(Number(c.u)) : 0;
    const vBadge = c.badge || c.virtualBadge || '';
    const imgSrc = (typeof c.image === 'string' && c.image.startsWith('data:image/'))
      ? c.image
      : ((typeof c.photo === 'string' && c.photo.startsWith('data:image/')) ? c.photo : '');
    const launchStr = c.launchYm && c.launchYm !== '未上盘'
      ? String(c.launchYm)
      : ((c.attr && (c.attr.FIRST || c.attr.LAUNCHY)) ? String(c.attr.FIRST || c.attr.LAUNCHY) : '');
    return {
      id: puid('card'),
      model: c.displayName || (Array.isArray(c.members) && c.members[0]) || c.model || '',
      brand: c.brand || entityOfCard(c),
      group: c.group || entityOfCard(c),
      eec: c.eec || '',
      vol: c.vol != null && Number.isFinite(Number(c.vol)) ? Math.round(Number(c.vol)) : null,
      dims: c.dims || '',
      asp,
      units: u,
      unitsText: c.isVirtual ? (vBadge || '新品/虚拟') : (u > 0 ? fmtUnitsShort(u) : ''),
      launchYm: launchStr,
      bandIdx: bi,
      note: '',
      tag: c.isVirtual ? (vBadge || '虚拟卡') : '',
      isVirtual: !!c.isVirtual,
      image: imgSrc,
    };
  };

  // 按实体 × 价位段归档（保留虚拟卡 + 按销量精选每格 Top N）
  const bucket = new Map();
  for(const e of [ourEntity, ...rivalEntities]) bucket.set(e, bands.map(() => []));
  for(const c of cards){
    const e = entityOfCard(c);
    if(!e || !bucket.has(e)) continue;
    const bi = bandIndexOfPrice(c.asp, bands);
    bucket.get(e)[bi].push(toPlanCard(c, bi));
  }
  const selectBest = (list, lim) => {
    const sorted = list.slice().sort((a, b) => {
      if(!!a.isVirtual !== !!b.isVirtual) return a.isVirtual ? -1 : 1;
      return (b.units || 0) - (a.units || 0);
    });
    return sorted.slice(0, lim);
  };

  const rivalLanes = rivalEntities.map(e => ({
    group: e,
    entity: e,
    entityAxis,
    label: e,
    widthRatio: 1,
    byBand: bucket.get(e).map(l => selectBest(l, perBandRival)),
  }));
  const ourByBand = bucket.get(ourEntity).map(l => selectBest(l, perBandOur));

  const share = computeShareMatrix(ds, ruleset, sc);
  const lineupSnap = { bands, entityAxis, rivalLanes, ourByBand, emptyOurBands: ourByBand.map((l, bi) => l.length ? -1 : bi).filter(i => i >= 0) };
  const draft = generateLocalPlanDraft(share, lineupSnap, npdState, sc);
  const mktTitle = sc.market && sc.market !== 'ALL' ? sc.market : '欧洲';
  const nextYrShort = String(share.year + 1).slice(2);
  const luName = (lineup && lineup.name) || '对阵底图';

  const targetSlide = slide || createRoadmapSlide(ds, ruleset, npdState, sc, {
    id: o.id,
    name: o.name || `${luName} · 规划地图`,
    title: `${luName} 新品规划地图 - ${mktTitle}`,
    profitSlideId: o.profitSlideId || '',
  });
  targetSlide.name = o.preserveName ? targetSlide.name : `${luName} · 规划地图`;
  targetSlide.title = `${luName} 新品规划地图 - ${mktTitle}`;
  targetSlide.linkedLineup = {
    id: lineup ? lineup.id : '',
    name: luName,
    entityAxis,
    cardCount: cards.length,
    syncedAt: new Date().toISOString(),
  };

  targetSlide.elements.forEach(el => {
    if(el.type === 'share_table'){
      el.data.header = share.periodLabel;
      el.data.matrix = share;
    }else if(el.type === 'product_lane' && el.data.role === 'rival'){
      el.data.header = entityAxis === 'brand' ? '竞品品牌' : '对手';
      el.data.entityAxis = entityAxis;
      el.data.lanes = rivalLanes.length ? rivalLanes : [{ group: '竞品', entity: '竞品', entityAxis, label: '待添竞品', widthRatio: 1, byBand: bands.map(() => []) }];
      el.data.bands = bands;
    }else if(el.type === 'product_lane' && el.data.role === 'our'){
      el.data.header = `${ourEntity} 现状`;
      el.data.entityAxis = entityAxis;
      el.data.lanes = [{ group: ourEntity, entity: ourEntity, entityAxis, label: `${ourEntity} 机型`, widthRatio: 1, byBand: ourByBand }];
      el.data.bands = bands;
    }else if(el.type === 'conclusion'){
      el.data.bands = bands;
      el.data.rows = draft.conclusions;
    }else if(el.type === 'future_lane'){
      el.data.header = `${nextYrShort} 年阵容`;
      el.data.bands = bands;
      if(!Array.isArray(el.data.byBand) || el.data.byBand.length !== bands.length){
        el.data.byBand = draft.futureByBand;
      }
    }else if(el.type === 'persona' && (!el.data.blocks || !el.data.blocks.length)){
      el.data.blocks = defaultPersonaBlocks(bands, mktTitle);
    }
  });
  reconcileAutoGapCallouts(targetSlide);
  return { slide: targetSlide, scope: sc, importedCards: cards.length, entityAxis, rivalCount: rivalEntities.length };
}
function createElement(type, box, data){
  const b = {
    x: Math.round(clampNum(box?.x, 0, SLIDE_W - 24, 120)),
    y: Math.round(clampNum(box?.y, 0, SLIDE_H - 24, 140)),
    w: Math.round(clampNum(box?.w, 24, SLIDE_W, 200)),
    h: Math.round(clampNum(box?.h, 20, SLIDE_H, 100)),
  };
  const defaults = {
    text_box: { header: '', headerColor: '#0057A8', text: '双击编辑文本内容', bg: '#FFFFFF', border: '#CBD5E1', dash: '', color: '#0F172A', fontSize: 11, bold: false, align: 'l', radius: 0 },
    callout_box: { label: '无产品', labelPos: 'center', border: '#C00000', strokeW: 1.8, dash: 'dashDot', bg: 'transparent', color: '#C00000', fontSize: 12 },
    badge: { num: '1', label: '核心机会点', color: '#ED7D31', textColor: '#0057A8', fontSize: 11 },
    arrow: { x1: b.x, y1: b.y, x2: b.x + b.w, y2: b.y + b.h, color: '#C00000', strokeW: 1.8, dash: '', arrowEnd: false },
    conclusion: { header: '对标结论', headerColor: '#1E4E79', text: '无高能效引领产品\n\n能效等级差\n容积小配置差\n\n缺经济型两门', bg: '#FFFFFF', border: '#CBD5E1', color: '#C00000', fontSize: 10, align: 'l' },
    issue_box: { header: '问题和需求', headerColor: '#1E4E79', jumpLabel: '盈利能力', jumpSlideId: '', text: '①新平台需求：\n成本降低 5%\n降低环节费率\n制造费降低 5%', bg: '#EDF3E4', border: '#B8CFA1', color: '#0F172A', fontSize: 10 },
    persona: {
      header: '用户', headerColor: '#1E4E79',
      blocks: [
        { title: '品质升级人群', sub: '中产家庭 / 改善型住房业主', body: '追求品质生活、厨房美学与长效保鲜。\n购买关键因素：\n① 品牌偏好欧洲本土与韩系高端\n② 精细分储与保鲜（大容积/变温室）\n③ 高能效与静音（A/B 级门槛）\n④ 外观与进阶体验（拉丝/制冰）', ratio: 0.5 },
        { title: '大家庭务实人群', sub: '多人口家庭 / 集中采购家庭', body: '核心痛点是 60cm 冰箱容积不够用。\n购买关键因素：\n① 实用大容量\n② 价格与性价比（促销敏感）\n③ 能效以 C/D/E 级为主，关注电费成本', ratio: 0.5 },
      ],
    },
    share_table: { header: '26 年累份额', headerColor: '#1E4E79', matrix: computeShareMatrix(null, null, null) },
    product_lane: { header: 'Haier 现状', headerColor: '#1E4E79', subLabels: [], lanes: [], bands: buildBandsFromEdges(DEFAULT_PRICE_EDGES) },
    future_lane: { header: '27 年阵容', headerColor: '#1E4E79', cards: [] },
    profit_table: { header: '盈利能力分析', cols: PROFIT_COLS.map(c => c.key), rows: [], summaryText: '' },
    image: { src: '', caption: '', fit: 'contain', border: '#CBD5E1' },
  };
  return {
    id: puid(type.slice(0, 3)),
    type,
    x: b.x, y: b.y, w: b.w, h: b.h,
    data: Object.assign(cloneDeep(defaults[type] || defaults.text_box), data ? cloneDeep(data) : {}),
  };
}

function createRoadmapSlide(ds, ruleset, npdState, scope, opt){
  const o = opt || {};
  const sc = scope || pickScopeDefaults(ds);
  const { entityAxis, ourGroup, rivalGroups } = resolveScopeGroups(sc);
  sc.entityAxis = entityAxis;
  sc.groups = [ourGroup, ...rivalGroups];
  const share = computeShareMatrix(ds, ruleset, sc);
  const lineup = extractLineupCardsForPlan(ds, ruleset, sc);
  const draft = generateLocalPlanDraft(share, lineup, npdState, sc);
  const bands = share.bands;
  const segTitle = sc.seg && sc.seg !== 'ALL' ? sc.seg : '冰箱全品类';
  const mktTitle = sc.market && sc.market !== 'ALL' ? sc.market : '欧洲';
  const nextYrShort = String(share.year + 1).slice(2);
  const ourTot = share.groupTotals.find(x => x.group === ourGroup)?.sharePct ?? 0;

  const elements = [
    createElement('persona', { x: 10, y: 104, w: 142, h: 604 }, { header: '用户', headerColor: '#1E4E79', blocks: defaultPersonaBlocks(bands, mktTitle), source: 'local' }),
    createElement('share_table', { x: 156, y: 104, w: 186, h: 604 }, { header: share.periodLabel, headerColor: '#1E4E79', matrix: share }),
    createElement('product_lane', { x: 346, y: 104, w: 300, h: 604 }, {
      header: entityAxis === 'brand' ? '竞品品牌' : '对手', headerColor: '#1E4E79',
      entityAxis,
      lanes: lineup.rivalLanes,
      bands,
      role: 'rival',
    }),
    createElement('product_lane', { x: 650, y: 104, w: 192, h: 604 }, {
      header: `${ourGroup} 现状`, headerColor: '#1E4E79',
      entityAxis,
      lanes: [{ group: ourGroup, entity: ourGroup, entityAxis, label: `${ourGroup} 机型`, widthRatio: 1, byBand: lineup.ourByBand }],
      bands,
      role: 'our',
    }),
    createElement('conclusion', { x: 846, y: 104, w: 74, h: 604 }, {
      header: '对标结论', headerColor: '#1E4E79',
      subHeader: '分档差距',
      bands,
      rows: draft.conclusions,
      source: 'local',
      bg: '#FFFFFF', border: '#CBD5E1', color: '#C00000', fontSize: 9.2,
    }),
    createElement('text_box', { x: 924, y: 104, w: 78, h: 604 }, {
      header: `${nextYrShort} 年目标`, headerColor: '#1E4E79',
      text: draft.target27,
      source: 'local',
      bg: '#FFFFFF', border: '#CBD5E1', color: '#0F172A', fontSize: 9.8, bold: false, align: 'l',
    }),
    createElement('future_lane', { x: 1006, y: 104, w: 184, h: 604 }, {
      header: `${nextYrShort} 年阵容`, headerColor: '#1E4E79',
      subHeader: '分档规划',
      bands,
      byBand: draft.futureByBand,
      source: 'local',
    }),
    createElement('issue_box', { x: 1194, y: 104, w: 76, h: 604 }, {
      header: '问题和需求', headerColor: '#1E4E79',
      jumpLabel: '盈利能力', jumpSlideId: o.profitSlideId || '',
      text: draft.issues,
      source: 'local',
      bg: '#EDF3E4', border: '#B8CFA1', color: '#0F172A', fontSize: 9.2,
    }),
  ];

  const slide = {
    id: o.id || puid('sl'),
    name: o.name || `${segTitle} 目标与规划`,
    template: 'roadmap',
    title: o.title || `${segTitle} 目标和规划 - ${mktTitle}`,
    targetBar: o.targetBar || `市场目标：${nextYrShort} 年 ${segTitle} 收入 ↑10%+，份额 ${ourTot}%→${draft.tgtShare}%，利润率 3%；29 年 30% 份额`,
    showChrome: true,
    elements,
  };
  reconcileAutoGapCallouts(slide);
  return slide;
}

function createProfitSlide(ds, ruleset, scope, opt){
  const o = opt || {};
  const sc = scope || pickScopeDefaults(ds);
  const segTitle = sc.seg && sc.seg !== 'ALL' ? sc.seg : '主力产品';
  const prof = extractProfitRowsFromGfk(ds, ruleset, sc);
  return {
    id: o.id || puid('sl'),
    name: o.name || `${segTitle} 盈利能力`,
    template: 'profit',
    title: o.title || `${segTitle} 盈利能力分析`,
    targetBar: prof.summaryText,
    showChrome: true,
    elements: [
      createElement('profit_table', { x: 10, y: 104, w: 1260, h: 604 }, {
        header: '盈利能力分析',
        cols: PROFIT_COLS.map(c => c.key),
        rows: prof.rows,
        summaryText: prof.summaryText,
      }),
    ],
  };
}

/* ============================== 轻量型号索引缓存 + 毫秒级多源检索引擎 ============================== */
const MODEL_INDEX_CACHE = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

function buildPlanModelIndex(ds, scope){
  if(!ds || !ds.n || !getCol(ds, 'MODEL')){
    return { key: 'empty', items: [], byGroup: new Map(), byBrand: new Map(), groups: [], brands: [] };
  }
  const sc = scope || {};
  const mkt = sc.market && sc.market !== 'ALL' ? sc.market : '';
  const seg = sc.seg && sc.seg !== 'ALL' ? sc.seg : '';
  const yr = sc.year ? Number(sc.year) : 0;
  const pm = sc.periodMode || '';
  const key = `${ds.n}|${mkt}|${seg}|${yr}|${pm}`;

  let dsCache = MODEL_INDEX_CACHE ? MODEL_INDEX_CACHE.get(ds) : null;
  if(dsCache && dsCache.has(key)) return dsCache.get(key);

  const M = getCol(ds, 'MODEL'), B = getCol(ds, 'BRAND'), G = getCol(ds, 'GROUPF', 'GROUP');
  const MKT = getCol(ds, 'COUNTRY'), S = getCol(ds, 'SEG', 'CAT1');
  const EEC = getCol(ds, 'EEC'), VOL = getCol(ds, 'VOL'), U = getCol(ds, 'UNITS'), E = getCol(ds, 'EUR'), A = getCol(ds, 'ASP');
  const W = getCol(ds, 'WIDTH'), D = getCol(ds, 'DEPTH'), H = getCol(ds, 'HEIGHT');
  const win = (yr || pm) ? resolvePeriodWindows(ds, sc) : null;
  const ymArr = ds.ym;
  const mLabels = M.labels, mCodes = M.codes;
  const agg = new Map();

  for(let i = 0; i < ds.n; i++){
    if(mkt && MKT && MKT.labels[MKT.codes[i]] !== mkt) continue;
    if(seg && S && S.labels[S.codes[i]] !== seg) continue;
    if(win && ymArr && !win.inCur(ymArr[i])) continue;
    const model = mLabels[mCodes[i]];
    if(!model || model === '(空)') continue;
    let cur = agg.get(model);
    if(!cur){
      const brand = B ? (B.labels[B.codes[i]] === '(空)' ? '' : B.labels[B.codes[i]]) : '';
      const group = G ? (G.labels[G.codes[i]] === '(空)' ? '' : G.labels[G.codes[i]]) : '';
      cur = {
        model,
        brand: brand || group,
        group: group || brand,
        seg: S ? (S.labels[S.codes[i]] === '(空)' ? '' : S.labels[S.codes[i]]) : '',
        eec: EEC ? (EEC.labels[EEC.codes[i]] === '(空)' ? '' : EEC.labels[EEC.codes[i]]) : '',
        vol: VOL && VOL.kind === 'num' && Number.isFinite(VOL.vals[i]) ? Math.round(VOL.vals[i]) : null,
        w: W && W.kind === 'num' && Number.isFinite(W.vals[i]) ? Math.round(W.vals[i]) : null,
        d: D && D.kind === 'num' && Number.isFinite(D.vals[i]) ? Math.round(D.vals[i]) : null,
        h: H && H.kind === 'num' && Number.isFinite(H.vals[i]) ? Math.round(H.vals[i]) : null,
        u: 0, e: 0, aspSum: 0, aspN: 0, firstYm: ymArr ? ymArr[i] : 0,
      };
      agg.set(model, cur);
    }
    const u = U && Number.isFinite(U.vals[i]) ? U.vals[i] : 0;
    const e = E && Number.isFinite(E.vals[i]) ? E.vals[i] : 0;
    const a = A && Number.isFinite(A.vals[i]) && A.vals[i] > 0 ? A.vals[i] : (u > 0 && e > 0 ? e / u : 0);
    if(u > 0) cur.u += u;
    if(e > 0) cur.e += e;
    if(a > 0){ cur.aspSum += a; cur.aspN++; }
    if(ymArr && ymArr[i] > 0 && (cur.firstYm === 0 || ymArr[i] < cur.firstYm)) cur.firstYm = ymArr[i];
  }

  const items = [];
  for(const it of agg.values()){
    const asp = Math.round(it.u > 0 && it.e > 0 ? it.e / it.u : (it.aspN ? it.aspSum / it.aspN : 0));
    items.push({
      source: 'GfK',
      sourceKey: 'gfk',
      model: it.model,
      brand: it.brand || it.group,
      group: it.group || it.brand,
      seg: it.seg,
      eec: it.eec,
      vol: it.vol,
      dims: (it.w && it.h) ? `${it.w}*${it.d || '?'}*${it.h}` : '',
      asp,
      units: Math.round(it.u),
      unitsText: fmtUnitsShort(it.u),
      launchYm: fmtYm(it.firstYm),
      _q: `${it.model} ${it.brand} ${it.group} ${it.seg}`.toLowerCase(),
      _brandLc: String(it.brand || '').toLowerCase(),
      _groupLc: String(it.group || '').toLowerCase(),
    });
  }
  items.sort((a, b) => b.units - a.units);

  const byGroup = new Map();
  const byBrand = new Map();
  const grpVol = new Map();
  const brdVol = new Map();
  for(const it of items){
    if(it.group){
      let arr = byGroup.get(it.group);
      if(!arr){ arr = []; byGroup.set(it.group, arr); }
      arr.push(it);
      grpVol.set(it.group, (grpVol.get(it.group) || 0) + (it.units || 0));
    }
    if(it.brand){
      let arr = byBrand.get(it.brand);
      if(!arr){ arr = []; byBrand.set(it.brand, arr); }
      arr.push(it);
      brdVol.set(it.brand, (brdVol.get(it.brand) || 0) + (it.units || 0));
    }
  }
  const groups = [...grpVol.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const brands = [...brdVol.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const modelSet = new Set(items.map(it => it.model.toUpperCase()));

  const idx = { key, items, byGroup, byBrand, groups, brands, modelSet };
  if(MODEL_INDEX_CACHE){
    if(!dsCache){ dsCache = new Map(); MODEL_INDEX_CACHE.set(ds, dsCache); }
    if(dsCache.size >= 8) dsCache.delete(dsCache.keys().next().value);
    dsCache.set(key, idx);
  }
  return idx;
}

function searchCatalogModels(ds, npdState, query, opt){
  const o = opt || {};
  const q = String(query || '').trim().toLowerCase();
  const limit = o.limit || 24;
  const sourceFilter = o.source || 'all'; // 'all' | 'gfk' | 'eprel' | 'concept'
  const wantGroup = o.group && o.group !== 'ALL' ? String(o.group) : '';
  const wantBrand = o.brand && o.brand !== 'ALL' ? String(o.brand) : '';
  const wantGroupLc = wantGroup.toLowerCase();
  const wantBrandLc = wantBrand.toLowerCase();
  const band = o.band && (Number.isFinite(o.band.min) || Number.isFinite(o.band.max)) ? o.band : null;
  const matchBand = asp => {
    if(!band) return true;
    const p = Number(asp) || 0;
    if(p <= 0) return false;
    const lo = Number.isFinite(band.min) ? band.min : 0;
    const hi = Number.isFinite(band.max) ? band.max : Infinity;
    return p >= lo && p < hi;
  };

  const out = [];
  const seen = new Set();

  if((sourceFilter === 'all' || sourceFilter === 'gfk') && ds && ds.n){
    const idx = buildPlanModelIndex(ds, o.scope || null);
    let pool = idx.items;
    if(wantBrand && idx.byBrand.has(wantBrand)) pool = idx.byBrand.get(wantBrand);
    else if(wantGroup && idx.byGroup.has(wantGroup)) pool = idx.byGroup.get(wantGroup);

    for(let i = 0; i < pool.length && out.length < limit; i++){
      const it = pool[i];
      if(wantBrandLc && it._brandLc !== wantBrandLc) continue;
      if(wantGroupLc && it._groupLc !== wantGroupLc) continue;
      if(!matchBand(it.asp)) continue;
      if(q && !it._q.includes(q)) continue;
      const key = it.model.toUpperCase();
      if(seen.has(key)) continue;
      seen.add(key);
      out.push({
        source: it.source,
        sourceKey: it.sourceKey,
        model: it.model,
        brand: it.brand,
        group: it.group,
        seg: it.seg,
        eec: it.eec,
        vol: it.vol,
        dims: it.dims,
        asp: it.asp,
        units: it.units,
        unitsText: it.unitsText,
        launchYm: it.launchYm,
      });
    }
  }

  if((sourceFilter === 'all' || sourceFilter === 'concept') && npdState && Array.isArray(npdState.concepts)){
    const cap = sourceFilter === 'concept' ? limit : limit + 8;
    for(const raw of npdState.concepts){
      if(out.length >= cap) break;
      const nc = normalizeNpdConcept(raw);
      if(!nc || !nc.name) continue;
      if(wantBrandLc && nc.brand.toLowerCase() !== wantBrandLc) continue;
      if(wantGroupLc && nc.group.toLowerCase() !== wantGroupLc) continue;
      if(band && nc.targetAsp > 0 && !matchBand(nc.targetAsp)) continue;
      if(q && !`${nc.name} ${nc.brand} ${nc.group} ${nc.seg} ${nc.notes}`.toLowerCase().includes(q)) continue;
      const key = nc.name.toUpperCase();
      if(seen.has(key)) continue;
      seen.add(key);
      out.push({
        source: '新品草案',
        sourceKey: 'concept',
        model: nc.name,
        brand: nc.brand,
        group: nc.group,
        seg: nc.seg,
        eec: nc.eec,
        vol: nc.vol,
        noise: nc.noise,
        dims: nc.dims,
        asp: nc.targetAsp,
        units: 0,
        unitsText: '',
        launchYm: nc.targetLaunch,
        specs: nc.specs,
        notes: nc.notes,
      });
    }
  }

  if((sourceFilter === 'all' || sourceFilter === 'eprel') && npdState && Array.isArray(npdState.records)){
    const cap = sourceFilter === 'eprel' ? limit : (out.length < limit ? limit + 10 : out.length);
    const gfkModelSet = (o.onlyUnlaunched && ds && ds.n) ? buildPlanModelIndex(ds, null).modelSet : null;
    for(const r of npdState.records){
      if(out.length >= cap) break;
      if(!r || !r.model) continue;
      const modelUp = String(r.model).toUpperCase();
      if(o.onlyUnlaunched){
        if(r.status){ if(r.status === 'landed') continue; }
        else if(gfkModelSet && gfkModelSet.has(modelUp)) continue;
      }
      const rb = String(r.brand || r.group || '');
      const rg = String(r.group || r.brand || '');
      if(wantBrandLc && rb.toLowerCase() !== wantBrandLc) continue;
      if(wantGroupLc && rg.toLowerCase() !== wantGroupLc) continue;
      const asp = Number(r.estAsp) || 0;
      if(band && asp > 0 && !matchBand(asp)) continue;
      if(q && !`${r.model} ${rb} ${rg} ${r.seg || ''}`.toLowerCase().includes(q)) continue;
      if(seen.has(modelUp)) continue;
      seen.add(modelUp);
      out.push({
        source: 'EPREL',
        sourceKey: 'eprel',
        model: r.model,
        brand: rb,
        group: rg,
        seg: r.seg || '',
        eec: r.eec || '',
        vol: r.vol || null,
        noise: r.noise || null,
        dims: (r.widthMm && r.heightMm) ? `${r.widthMm}*${r.depthMm || '?'}*${r.heightMm}` : '',
        asp,
        units: 0,
        unitsText: '',
        launchYm: r.marketDate ? String(r.marketDate).slice(2, 10).replace(/-/g, '.') : '',
        specs: `${r.vol ? r.vol + 'L' : ''}${r.eec ? ' · NEL:' + r.eec : ''}${r.noise ? ' · ' + r.noise + 'dB' : ''}`.replace(/^ · /, ''),
      });
    }
  }
  return out.slice(0, limit);
}

function createBlankSlide(opt){
  const o = opt || {};
  return {
    id: o.id || puid('sl'),
    name: o.name || '空白规划页',
    template: 'blank',
    title: o.title || '自定义规划页（可拉框添加内容）',
    targetBar: o.targetBar || '点击上方工具栏按钮，在画布上拖拉绘制文本框、虚线批注框、份额表或产品泳道',
    showChrome: o.showChrome !== false,
    elements: [],
  };
}

function defaultPlanState(ds, ruleset, npdState){
  const scope = pickScopeDefaults(ds);
  const profitId = puid('sl');
  const s1 = createRoadmapSlide(ds, ruleset, npdState, scope, { profitSlideId: profitId });
  const s2 = createProfitSlide(ds, ruleset, scope, { id: profitId });
  return {
    version: 1,
    scope,
    brandText: 'Haier',
    brandColor: DEFAULT_BRAND_COLOR,
    brandLogo: '',
    activeSlideId: s1.id,
    slides: [s1, s2],
  };
}

const api = {
  SLIDE_W,
  SLIDE_H,
  DEFAULT_PRICE_EDGES,
  DEFAULT_BRAND_COLOR,
  PROFIT_COLS,
  puid,
  buildBandsFromEdges,
  bandIndexOfPrice,
  detectDatasetYears,
  detectDatasetMarkets,
  detectDatasetSegs,
  detectAllEntities,
  detectAllGroups,
  detectAllBrands,
  detectTopEntities,
  detectTopGroups,
  pickScopeDefaults,
  resolveScopeGroups,
  fmtEurShort,
  fmtUnitsShort,
  computeShareMatrix,
  extractLineupCardsForPlan,
  normalizeNpdConcept,
  extractNpdFutureCards,
  extractNpdFutureCardsByBand,
  generateLocalPlanDraft,
  defaultPersonaBlocks,
  buildPlanFactPack,
  buildPlanZhixiaonengPrompt,
  parseInsightsInput,
  applyPlanInsightsPayload,
  reconcileAutoGapCallouts,
  syncRoadmapSlideToScope,
  importLineupToPlanSlide,
  recalcProfitRow,
  recalcProfitTable,
  extractProfitRowsFromGfk,
  buildPlanModelIndex,
  searchCatalogModels,
  parsePastedProfitTsv,
  createElement,
  createRoadmapSlide,
  createProfitSlide,
  createBlankSlide,
  defaultPlanState,
};

if(typeof module !== 'undefined' && module.exports) module.exports = api;
else root.AnyDPlan = api;
})(globalThis);
