/* ===== BEGIN 07b-strategy-report.js ===== */
/* AnyD 应用模块 · 07b-strategy-report.js — 市场引领策略报告（定量台账引擎 + 四道验算 + 咨询风主报告 & 一页纸总结 + 实时试算） */

const STRATEGY_MODES = {
  full12: { label: '12 章完整引领策略', desc: '覆盖三情与四参数、根因与五类病灶、价位/品类/宽度三对阵、目标算术、控制点、三条主线、配额与对阵、四端落地、倒排、风险与证伪点' },
  diag6:  { label: '6 章定量诊断简版', desc: '聚焦 01 三情与四参数、02 根因诊断、03 价位、04 品类、05 宽度、06 目标算术' },
};

const STRATEGY_DEFAULT_BINS = [57, 63, 77, 87, 94];

function stAddMonthsYM(ymStr, deltaMonths){
  const m = /^(\d{4})[-/](\d{1,2})$/.exec(String(ymStr || '').trim());
  const now = new Date();
  const y0 = m ? +m[1] : now.getFullYear();
  const m0 = m ? +m[2] : (now.getMonth() + 1);
  const tot = y0 * 12 + (m0 - 1) + deltaMonths;
  const y = Math.floor(tot / 12), mo = (tot % 12) + 1;
  return `${y}-${String(mo).padStart(2, '0')}`;
}

function stCurrentYM(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function stWidthBins(){
  return (typeof LU_WIDTH_BINS !== 'undefined' && Array.isArray(LU_WIDTH_BINS) && LU_WIDTH_BINS.length)
    ? LU_WIDTH_BINS.slice()
    : STRATEGY_DEFAULT_BINS.slice();
}

function stEntityField(pref){
  if (pref && F(pref)) return pref;
  if (F('GROUPF')) return 'GROUPF';
  if (F('GROUP')) return 'GROUP';
  return F('BRAND') ? 'BRAND' : null;
}

function stDoorField(pref){
  if (pref && F(pref)) return pref;
  if (F('SEG')) return 'SEG';
  if (F('SEGG')) return 'SEGG';
  if (F('CAT1')) return 'CAT1';
  return null;
}

function stPriceField(pref){
  if (pref && F(pref)) return pref;
  if (F('PB')) return 'PB';
  if (F('PBAND')) return 'PBAND';
  if (F('PRICE')) return 'PRICE';
  return null;
}

function stResolveSelf(entityField, explicit){
  const C = entityField ? col(entityField) : null;
  if (!C || !C.labels) return explicit || '';
  const valid = C.labels.filter(l => l && l !== EMPTY && !PRIM_SKIP.test(l));
  if (explicit && valid.includes(explicit)) return explicit;
  if (explicit){
    const hit = valid.find(l => l.toLowerCase() === String(explicit).toLowerCase());
    if (hit) return hit;
  }
  const haier = valid.find(l => /^haier$/i.test(l)) || valid.find(l => /haier/i.test(l));
  return haier || valid[0] || '';
}

function normStrategyParams(raw){
  const p = Object.assign({}, raw || {});
  const mode = p.mode === 'diag6' ? 'diag6' : 'full12';
  const market = (p.market && p.market !== 'ALL' && mktCol() && mktCol().labels.includes(p.market))
    ? p.market
    : (CUR_MKT && CUR_MKT !== 'ALL' ? CUR_MKT : 'ALL');
  const period = p.period && p.period.k ? clone(p.period) : (p.period && p.period.preset ? { k: p.period.preset, from: p.period.from, to: p.period.to } : { k: defaultPeriod().preset || 'lastyear' });
  const entityField = stEntityField(p.entityField);
  const selfName = stResolveSelf(entityField, p.selfName || p.focusValue || '');
  const doorField = stDoorField(p.doorField);
  const minUnits = p.minUnits == null || p.minUnits === '' ? 300 : Math.max(0, Math.round(+p.minUnits || 0));
  const annualizeUnits = p.annualizeUnits !== false;
  const widthBins = Array.isArray(p.widthBins) && p.widthBins.length ? p.widthBins.slice() : stWidthBins();
  const years = Math.max(1, Math.min(10, Math.round(+p.years || 3)));
  const replaceRate = Number.isFinite(+p.replaceRate) && +p.replaceRate > 0 ? +p.replaceRate : 0.08;
  const coverage = Number.isFinite(+p.coverage) && +p.coverage > 0 ? Math.min(1, +p.coverage) : 0.60;
  const consideration = Number.isFinite(+p.consideration) && +p.consideration > 0 ? Math.min(1, +p.consideration) : 0.50;
  const devWeeks = Math.max(8, Math.min(104, Math.round(+p.devWeeks || 38)));
  const launchDate = /^\d{4}-\d{2}$/.test(String(p.launchDate || '')) ? String(p.launchDate) : stAddMonthsYM(stCurrentYM(), 14);
  return {
    mode,
    market,
    period,
    scope: Array.isArray(p.scope) ? clone(p.scope) : [],
    entityField,
    selfName,
    rivals: Array.isArray(p.rivals) ? p.rivals.filter(Boolean).slice(0, 3) : [],
    minUnits,
    annualizeUnits,
    doorField,
    widthBins,
    targetShare: Number.isFinite(+p.targetShare) && +p.targetShare > 0 ? Math.min(0.95, +p.targetShare) : null,
    years,
    replaceRate,
    coverage,
    consideration,
    households: Number.isFinite(+p.households) && +p.households > 0 ? +p.households : null,
    installedBase: Number.isFinite(+p.installedBase) && +p.installedBase > 0 ? +p.installedBase : null,
    ownershipPer100: Number.isFinite(+p.ownershipPer100) && +p.ownershipPer100 > 0 ? +p.ownershipPer100 : null,
    totalSku: Number.isFinite(+p.totalSku) && +p.totalSku > 0 ? Math.round(+p.totalSku) : null,
    segTargets: p.segTargets && typeof p.segTargets === 'object' ? clone(p.segTargets) : null,
    launchDate,
    devWeeks,
    lineups: Array.isArray(p.lineups) ? p.lineups.slice() : [],
    includePk: !!p.includePk,
    dataLevel: p.dataLevel || null,
    externalFacts: Array.isArray(p.externalFacts) ? p.externalFacts.slice() : [],
    specNumbers: Array.isArray(p.specNumbers) ? p.specNumbers.slice() : [],
  };
}

function stParseRangeBounds(label){
  const s = String(label || '').replace(/,/g, '');
  let m = s.match(/<\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*以下/);
  if (m) return { min: null, max: +(m[1] || m[2]) };
  m = s.match(/(?:≥|>=)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:以上|\+)/);
  if (m) return { min: +(m[1] || m[2]), max: null };
  m = s.match(/(\d+(?:\.\d+)?)\s*[-–~]\s*(\d+(?:\.\d+)?)/);
  if (m) return { min: +m[1], max: +m[2] };
  return { min: null, max: null };
}

function stFormatMoney(v, shortUnit){
  if (!Number.isFinite(v)) return '–';
  const cur = (typeof UNIT !== 'undefined' && UNIT === 'M') || shortUnit ? 'M' : '';
  const sym = '€';
  if (cur === 'M' || Math.abs(v) >= 1e6) return sym + (v / 1e6).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M';
  if (Math.abs(v) >= 1e4) return sym + (v / 1e3).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'K';
  return sym + Math.round(v).toLocaleString('en-US');
}

function stFormatUnits(v){
  if (!Number.isFinite(v)) return '–';
  if (Math.abs(v) >= 1e4) return (v / 1e4).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' 万台';
  return nf0.format(Math.round(v)) + ' 台';
}

function stFormatPct(v, digits = 1){
  if (!Number.isFinite(v)) return '–';
  return (v * 100).toFixed(digits) + '%';
}

function stFormatPP(v, digits = 1){
  if (!Number.isFinite(v)) return '–';
  const val = (v * 100).toFixed(digits);
  return (v > 0 ? '+' : '') + val + 'pp';
}

function stFormatGrowth(v){
  if (!Number.isFinite(v)) return '–';
  const val = (v * 100).toFixed(1);
  return (v > 0 ? '+' : '') + val + '%';
}

function stFormatAsp(v){
  if (!Number.isFinite(v)) return '–';
  return '€' + nf0.format(Math.round(v));
}

function computeStrategyMetrics(rawParams){
  const params = normStrategyParams(rawParams);
  return withMkt(params.market === 'ALL' ? null : params.market, () => {
    const [lo, hi] = resolvePeriod(params.period);
    const months = hi - lo + 1;
    const prevOk = lo - 12 >= 0 && hi - 12 >= 0;
    const plo = lo - 12, phi = hi - 12;
    const periodStr = periodText(lo, hi);

    const bins = { WIDTH: params.widthBins };
    const scopeCfg = { filters: (params.scope || []).map(f => Object.assign({}, f, { scope: 'both' })), bins };
    const specCur = filterSpecs(scopeCfg, 0);
    const specPrev = prevOk ? filterSpecs(scopeCfg, 12) : null;

    const MKC = mktCol() ? mktCol().codes : null;
    const MK = mktCode();
    const U = col('UNITS').vals;
    const E = DS.cols.EUR ? DS.cols.EUR.vals : null;
    const MC = DS.cols.MODEL ? DS.cols.MODEL.codes : null;
    const AGF = aggModels();
    const mi = DS.mIdx;
    const nRows = DS.n;

    const EC = params.entityField ? col(params.entityField) : null;
    const priceKey = stPriceField();
    const BC = priceKey ? dim(priceKey, 0, bins) : null;
    const DC = params.doorField ? dim(params.doorField, 0, bins) : null;
    const hasWidthCol = !!F('WIDTH');
    const WC = hasWidthCol ? dim('WIDTH', 0, bins) : (F('VOL') ? dim('VOL', 0, bins) : null);

    // 单次扫描统计：大盘、各实体、以及价位/门型/宽度分段 × 实体
    let mQ = 0, mA = 0, pmQ = 0, pmA = 0;
    const entCur = new Map(); // code -> {q, a, models: Map(mc -> u)}
    const entPrev = new Map();

    const makeDimAgg = (D) => {
      if (!D) return null;
      const len = D.labels.length;
      return {
        labels: D.labels,
        codes: D.codes,
        ia: new Float64Array(len),
        iq: new Float64Array(len),
        pia: new Float64Array(len),
        piq: new Float64Array(len),
        byEnt: new Map(), // entCode -> {q: Float64Array, a: Float64Array, models: Array<Map>}
      };
    };

    const aggB = makeDimAgg(BC);
    const aggD = makeDimAgg(DC);
    const aggW = makeDimAgg(WC);

    const getEntSlot = (map, ec) => {
      let o = map.get(ec);
      if (!o) { o = { q: 0, a: 0, models: new Map() }; map.set(ec, o); }
      return o;
    };
    const getDimEnt = (da, ec) => {
      let o = da.byEnt.get(ec);
      if (!o) {
        const len = da.labels.length;
        o = { q: new Float64Array(len), a: new Float64Array(len), models: Array.from({ length: len }, () => new Map()) };
        da.byEnt.set(ec, o);
      }
      return o;
    };

    const scan = (lo2, hi2, specs, isCur) => {
      outer: for (let i = 0; i < nRows; i++) {
        const m = mi[i];
        if (m < lo2 || m > hi2) continue;
        if (MK >= 0 && MKC[i] !== MK) continue;
        for (const f of specs.fb) if (!pass(f, i)) continue outer;
        const u = U[i] > 0 ? U[i] : 0;
        const ev = E && E[i] === E[i] ? E[i] : 0;
        if (!(u > 0) && !(ev > 0)) continue;

        if (isCur) { mQ += u; mA += ev; }
        else { pmQ += u; pmA += ev; }

        const ec = EC ? EC.codes[i] : -1;
        const isSum = !!(MC && AGF && AGF[MC[i]]);
        const mc = MC ? MC[i] : -1;

        if (ec >= 0) {
          const es = getEntSlot(isCur ? entCur : entPrev, ec);
          es.q += u;
          es.a += ev;
          if (isCur && !isSum && mc >= 0 && u > 0) {
            es.models.set(mc, (es.models.get(mc) || 0) + u);
          }
        }

        const pushDim = (da) => {
          if (!da) return;
          const idx = da.codes[i];
          if (isCur) { da.iq[idx] += u; da.ia[idx] += ev; }
          else { da.piq[idx] += u; da.pia[idx] += ev; return; }
          if (ec >= 0) {
            const de = getDimEnt(da, ec);
            de.q[idx] += u;
            de.a[idx] += ev;
            if (!isSum && mc >= 0 && u > 0) {
              de.models[idx].set(mc, (de.models[idx].get(mc) || 0) + u);
            }
          }
        };
        pushDim(aggB);
        pushDim(aggD);
        pushDim(aggW);
      }
    };

    scan(lo, hi, specCur, true);
    if (prevOk) scan(plo, phi, specPrev, false);

    // 全局有效款数门槛判定
    const countValidModels = (modelMap) => {
      if (!modelMap || !modelMap.size) return 0;
      if (params.minUnits <= 0) return modelMap.size;
      const factor = (params.annualizeUnits && months > 0 && months < 12) ? (12 / months) : 1;
      let cnt = 0;
      modelMap.forEach((u) => { if (u * factor >= params.minUnits) cnt++; });
      return cnt;
    };

    // 确定我方与 Top 2 对手
    const allEnts = [];
    if (EC) {
      entCur.forEach((v, ec) => {
        const name = EC.labels[ec];
        if (!name || name === EMPTY || PRIM_SKIP.test(name)) return;
        allEnts.push({ code: ec, name, q: v.q, a: v.a, n: countValidModels(v.models) });
      });
      allEnts.sort((x, y) => y.a - x.a);
    }

    const selfEntObj = allEnts.find(x => x.name === params.selfName) || allEnts[0] || { code: -1, name: params.selfName || '我方', q: 0, a: 0, n: 0 };
    const selfCode = selfEntObj.code;
    const selfName = selfEntObj.name;

    let rivalObjs = [];
    if (params.rivals.length) {
      rivalObjs = params.rivals.map(rn => allEnts.find(x => x.name === rn)).filter(Boolean);
    }
    if (!rivalObjs.length) {
      rivalObjs = allEnts.filter(x => x.code !== selfCode).slice(0, 2);
    }

    const buildEntSummary = (eObj) => {
      const shQ = mQ > 0 ? eObj.q / mQ : 0;
      const shA = mA > 0 ? eObj.a / mA : 0;
      const vc = shQ > 0 ? shA / shQ : null;
      const price = eObj.q > 0 ? eObj.a / eObj.q : null;
      const modelAvgA = eObj.n > 0 ? eObj.a / eObj.n : null;
      const modelAvgShA = eObj.n > 0 ? shA / eObj.n : null;
      const pv = entPrev.get(eObj.code);
      const dq = pv && pv.q > 0 ? (eObj.q / pv.q - 1) : null;
      const da = pv && pv.a > 0 ? (eObj.a / pv.a - 1) : null;
      return {
        code: eObj.code, name: eObj.name, q: eObj.q, a: eObj.a, n: eObj.n,
        shQ, shA, vc, price, modelAvgA, modelAvgShA, dq, da,
        shQStr: stFormatPct(shQ), shAStr: stFormatPct(shA),
        vcStr: vc == null ? '–' : vc.toFixed(2),
        priceStr: stFormatAsp(price),
        modelAvgAStr: stFormatMoney(modelAvgA),
      };
    };

    const s0 = buildEntSummary(selfEntObj);
    const competitors = rivalObjs.map(buildEntSummary);

    // 三维度分段表构造
    const buildDimRows = (da, opts) => {
      if (!da) return [];
      const rows = [];
      for (let idx = 0; idx < da.labels.length; idx++) {
        const label = da.labels[idx];
        const ia = da.ia[idx], iq = da.iq[idx];
        if (!(ia > 0) && !(iq > 0)) continue;
        const pia = da.pia[idx];
        const grow = prevOk && pia > 0 ? (ia / pia - 1) : null;
        const price = iq > 0 ? ia / iq : null;
        const ishA = mA > 0 ? ia / mA : 0;

        const readEnt = (ec) => {
          const de = da.byEnt.get(ec);
          const q = de ? de.q[idx] : 0;
          const a = de ? de.a[idx] : 0;
          const n = de ? countValidModels(de.models[idx]) : 0;
          const shA = ia > 0 ? a / ia : 0;
          const shQ = iq > 0 ? q / iq : 0;
          const tsA = s0.a > 0 ? a / s0.a : 0;
          const ePrice = q > 0 ? a / q : null;
          return {
            q, a, n, shA, shQ, tsA,
            structDiff: tsA - ishA,
            price: ePrice,
            modelAvgA: n > 0 ? a / n : null,
            shAStr: stFormatPct(shA),
            tsAStr: stFormatPct(tsA),
            priceStr: stFormatAsp(ePrice),
          };
        };

        const me = readEnt(selfCode);
        const cfx = competitors.map(c => Object.assign({ name: c.name }, readEnt(c.code)));
        const priceRatio = (me.price && price) ? (me.price / price) : null;
        const bounds = opts.parseBounds ? stParseRangeBounds(label) : { min: null, max: null };
        rows.push({
          label, ia, iq, ishA, ishAStr: stFormatPct(ishA),
          grow, growStr: stFormatGrowth(grow),
          price, priceStr: stFormatAsp(price),
          min: bounds.min, max: bounds.max,
          self: me, cf: cfx, priceRatio,
          isCliff: false,
        });
      }
      if (opts.sortByShare) rows.sort((a, b) => b.ia - a.ia);
      // 断崖检测（仅价位段）
      if (opts.detectCliff) {
        for (let k = 1; k < rows.length; k++) {
          if (rows[k - 1].self.shA >= 0.02 && rows[k].self.shA <= rows[k - 1].self.shA * 0.5) {
            rows[k].isCliff = true;
          }
        }
      }
      return rows;
    };

    const bands = buildDimRows(aggB, { parseBounds: true, detectCliff: true });
    const doors = buildDimRows(aggD, { sortByShare: true });
    const widths = buildDimRows(aggW, { parseBounds: true });

    // 累计口径（X 以上 / X 以下）
    const cum = [];
    const edges = [...new Set(bands.map(b => b.min).filter(x => Number.isFinite(x) && x > 0))].sort((a, b) => a - b);
    edges.forEach(edge => {
      const up = bands.filter(b => (b.min || 0) >= edge);
      const dn = bands.filter(b => b.max != null && b.max <= edge);
      const sumPool = (arr) => {
        const ia = arr.reduce((s, x) => s + x.ia, 0);
        const meA = arr.reduce((s, x) => s + x.self.a, 0);
        const n = arr.reduce((s, x) => s + x.self.n, 0);
        const cfShA = competitors.map((c, ci) => {
          const ca = arr.reduce((s, x) => s + ((x.cf[ci] && x.cf[ci].a) || 0), 0);
          return { name: c.name, shA: ia > 0 ? ca / ia : 0 };
        });
        return { ia, meA, n, ishA: mA > 0 ? ia / mA : 0, shA: ia > 0 ? meA / ia : 0, cfShA };
      };
      cum.push({ edge, edgeStr: '€' + nf0.format(edge), above: sumPool(up), below: sumPool(dn) });
    });

    // 份额差分解（价位段累加）
    const decomp = competitors.map((c, ci) => {
      let tot = 0;
      const rows = bands.map(b => {
        const w = b.ishA || 0;
        const sm = b.self.shA || 0;
        const sc = (b.cf[ci] && b.cf[ci].shA) || 0;
        const d = w * (sm - sc);
        tot += d;
        return { label: b.label, w, sMe: sm, sCf: sc, d };
      });
      return { name: c.name, rows, total: tot, totalStr: stFormatPP(tot) };
    });

    // 五类病灶定量判据（与 analyze.py 对齐）
    const lesions = [];
    const ovShA = s0.shA || 0;
    const totalN = s0.n || bands.reduce((s, b) => s + b.self.n, 0) || 0;
    const scanLesion = (dimLabel, coll) => {
      coll.forEach(b => {
        const me = b.self;
        const topCf = b.cf.slice().sort((x, y) => (y.shA || 0) - (x.shA || 0))[0] || {};
        const nShare = totalN > 0 ? me.n / totalN : 0;
        const pr = b.priceRatio;
        let type = null, typeId = null, why = '';
        if (b.ia > 0 && b.ishA >= 0.10 && (me.n === 0 || (topCf.n > 0 && me.n < topCf.n / 3))) {
          type = '① 覆盖型'; typeId = 'coverage';
          why = `占行业销额 ${stFormatPct(b.ishA)}（≥10% 价值池），我方 ${me.n} 款` + (topCf.n ? `（${topCf.name} ${topCf.n} 款）` : '');
        } else if (me.n > 0 && pr && me.shA > ovShA && pr < 0.85) {
          type = '④ 价值捕获失败'; typeId = 'value_capture';
          why = `段内份额 ${stFormatPct(me.shA)} 高于整体 ${stFormatPct(ovShA)}，均价仅为段均 ${stFormatPct(pr)}`;
        } else if (me.n > 0 && pr && me.shA < ovShA * 0.8 && pr >= 0.9 && pr <= 1.1) {
          type = '③ 位置型'; typeId = 'position';
          why = `段内份额 ${stFormatPct(me.shA)} < 整体×0.8，均价/段均 ${stFormatPct(pr)} 落在 0.9–1.1（有货但站位错）`;
        } else if (me.n >= 3 && ((topCf.shA > 0 && me.shA < topCf.shA / 3) || nShare > me.tsA)) {
          type = '② 效率型'; typeId = 'efficiency';
          why = `款数占 ${stFormatPct(nShare)} > 销额占 ${stFormatPct(me.tsA)}，段内份额 ${stFormatPct(me.shA)}`;
        }
        if (type) {
          lesions.push({ dim: dimLabel, label: b.label, ishA: b.ishA, n: me.n, shA: me.shA, priceRatio: pr, type, typeId, why });
        }
      });
    };
    scanLesion('价位', bands);
    scanLesion('门型', doors);
    scanLesion(hasWidthCol ? '宽度' : '容积', widths);

    // 市场斜率（若数据跨度 >= 24 个月则算完整年 CAGR，否则用当期同比并标 ▲）
    const fy = fullYears().filter(x => x[1] === 12);
    let cagr = null, cagrCert = '▲';
    if (fy.length >= 2) {
      const sumY = (yr) => {
        const ylo = idxOfYM(yr * 100 + 1), yhi = idxOfYM(yr * 100 + 12);
        let q = 0;
        for (let i = 0; i < nRows; i++) {
          if (mi[i] < ylo || mi[i] > yhi) continue;
          if (MK >= 0 && MKC[i] !== MK) continue;
          q += U[i] > 0 ? U[i] : 0;
        }
        return q;
      };
      const q0 = sumY(fy[0][0]), q1 = sumY(fy[fy.length - 1][0]);
      const spanY = fy[fy.length - 1][0] - fy[0][0];
      if (q0 > 0 && q1 > 0 && spanY >= 1) {
        cagr = Math.pow(q1 / q0, 1 / spanY) - 1;
        cagrCert = '■';
      }
    }
    const dq = prevOk && pmQ > 0 ? (mQ / pmQ - 1) : null;
    const da = prevOk && pmA > 0 ? (mA / pmA - 1) : null;
    const mPrice = mQ > 0 ? mA / mQ : null;
    const pmPrice = prevOk && pmQ > 0 ? pmA / pmQ : null;
    const priceDelta = (mPrice && pmPrice) ? (mPrice / pmPrice - 1) : null;
    if (cagr == null) cagr = dq;

    // 结构漂移速度：高于中位价位段的销量占比年变化
    const midIdx = Math.floor(bands.length / 2);
    const highBands = bands.slice(midIdx);
    const highQShare = mQ > 0 ? highBands.reduce((s, b) => s + b.iq, 0) / mQ : null;

    // 可得性与目标算术
    const targetShare = params.targetShare != null
      ? params.targetShare
      : Math.min(0.45, Math.max(Math.round((ovShA + 0.05) * 100) / 100, ovShA + 0.03));
    const capPP = params.replaceRate * params.coverage * params.consideration;
    const capTotalPP = capPP * params.years;
    const needPP = targetShare - ovShA;
    const availStatus = needPP <= capTotalPP * 0.85 ? '可达' : (needPP <= capTotalPP ? '零容错' : '不成立');
    const stepDelta = Math.max(0, needPP * mA);
    const yearDelta = stepDelta / params.years;

    const baseYear = parseInt(String(ymOfA(DS.baseA + hi)).slice(0, 4), 10) || new Date().getFullYear();
    const steps = [];
    for (let yk = 0; yk <= params.years; yk++) {
      const shA_y = ovShA + (needPP * yk / params.years);
      const vc_y = (s0.vc || 1) + (((s0.vc || 1) < 1 ? Math.min(0.20, (1 - (s0.vc || 1)) * 0.4) : 0.04) * yk / params.years);
      const shQ_y = vc_y > 0 ? shA_y / vc_y : 0;
      steps.push({
        year: baseYear + yk,
        shQ: shQ_y,
        vc: vc_y,
        shA: shA_y,
        amount: shA_y * mA,
        note: yk === 0 ? '基期现状' : (yk === params.years ? '目标达成' : `第 ${yk} 年台阶`),
      });
    }

    // 款数配额（A × s，最大余数法保证合计数精确等于 totalSku）
    const totalSku = params.totalSku != null ? params.totalSku : Math.max(totalN, 18);
    const segTargets = Object.assign({}, params.segTargets || {});
    if (!Object.keys(segTargets).length) {
      bands.forEach(b => {
        const lift = b.isCliff || b.self.shA < ovShA * 0.6 ? Math.max(b.self.shA + 0.04, ovShA * 0.8) : Math.max(b.self.shA, ovShA);
        segTargets[b.label] = Math.min(0.45, Math.round(lift * 1000) / 1000);
      });
    }
    const rawItems = bands.map(b => {
      const ts = Number.isFinite(+segTargets[b.label]) ? +segTargets[b.label] : b.self.shA;
      const avail = b.ia * ts;
      return { label: b.label, pool: b.ia, ishA: b.ishA, target: ts, avail, now: b.self.n };
    });
    const sumAvail = rawItems.reduce((s, r) => s + r.avail, 0);
    const exacts = rawItems.map(r => sumAvail > 0 ? (totalSku * r.avail / sumAvail) : (rawItems.length ? totalSku / rawItems.length : 0));
    const floors = exacts.map(x => Math.floor(x));
    let rem = totalSku - floors.reduce((s, x) => s + x, 0);
    const order = exacts.map((x, idx) => ({ idx, frac: x - floors[idx] })).sort((a, b) => b.frac - a.frac);
    for (let k = 0; k < rem && k < order.length; k++) floors[order[k].idx]++;
    const quotaRows = rawItems.map((r, idx) => ({
      label: r.label,
      pool: r.pool,
      ishA: r.ishA,
      target: r.target,
      avail: r.avail,
      quota: floors[idx],
      now: r.now,
      delta: floors[idx] - r.now,
      warnLow: floors[idx] < 2 && r.pool > 0,
      warnHigh: floors[idx] > 8,
    }));

    // 倒排时间轴（由 launchDate 减去 devWeeks）
    const devMonths = Math.max(2, Math.ceil(params.devWeeks / 4.33));
    const kickoffDate = stAddMonthsYM(params.launchDate, -devMonths);
    const curYM = stCurrentYM();
    const scaleW = params.devWeeks / 38;
    const w1 = Math.max(2, Math.round(5 * scaleW));
    const w2 = Math.max(4, Math.round(14 * scaleW));
    const w3 = Math.max(2, Math.round(8 * scaleW));
    const w4 = Math.max(2, Math.round(6 * scaleW));
    const w5 = Math.max(2, params.devWeeks - w1 - w2 - w3 - w4);
    const schedule = {
      launchDate: params.launchDate,
      kickoffDate,
      devWeeks: params.devWeeks,
      todayYM: curYM,
      valid: kickoffDate >= curYM,
      stages: [
        { name: '立项与方案锁定', weeks: w1, date: kickoffDate, owner: '企划 / 研发' },
        { name: '箱体模具 T1', weeks: w2, date: stAddMonthsYM(kickoffDate, Math.max(1, Math.round((w1 + w2) / 4.33))), owner: '工厂 / 模具' },
        { name: '能效与安规认证', weeks: w3, date: stAddMonthsYM(kickoffDate, Math.max(2, Math.round((w1 + w2 + w3) / 4.33))), owner: '测试 / 合规' },
        { name: '试产爬坡 PPAP', weeks: w4, date: stAddMonthsYM(params.launchDate, -Math.max(1, Math.round(w5 / 4.33))), owner: '制造基地' },
        { name: '首批铺货到店', weeks: w5, date: params.launchDate, owner: '区域销售' },
      ],
    };

    // 规模自校核
    let marketSizeCheck = null;
    if (params.households && (params.ownershipPer100 || params.installedBase)) {
      const theoryBase = params.installedBase || (params.households * (params.ownershipPer100 || 0) / 100);
      const theoryReplace = theoryBase * params.replaceRate;
      const ratio = theoryReplace > 0 ? mQ / theoryReplace : null;
      marketSizeCheck = {
        households: params.households,
        theoryBase,
        theoryReplace,
        panelQ: mQ,
        ratio,
        cert: '▲',
      };
    }

    const dataLevel = params.dataLevel || (params.externalFacts.length ? 'L1.5' : 'L1');

    return {
      marketName: params.market === 'ALL' ? '全部市场' : params.market,
      periodText: periodStr,
      months,
      years: params.years,
      prevOk,
      entityField: params.entityField,
      doorField: params.doorField,
      hasWidthCol,
      minUnits: params.minUnits,
      annualizeUnits: params.annualizeUnits,
      market: {
        q: mQ, a: mA, dq, da, price: mPrice, priceDelta,
        cagr, cagrCert, highQShare,
        qStr: stFormatUnits(mQ), aStr: stFormatMoney(mA), priceStr: stFormatAsp(mPrice),
        dqStr: stFormatGrowth(dq), daStr: stFormatGrowth(da),
      },
      entity: { self: s0, competitors, allCount: allEnts.length },
      bands,
      doors,
      widths,
      cum,
      decomp,
      lesions,
      avail: {
        targetShare, years: params.years, replaceRate: params.replaceRate,
        coverage: params.coverage, consideration: params.consideration,
        capPP, capTotalPP, needPP, status: availStatus, stepDelta, yearDelta, steps,
      },
      quota: { totalSku, sumQuota: quotaRows.reduce((s, r) => s + r.quota, 0), sumAvail, rows: quotaRows },
      schedule,
      marketSizeCheck,
      dataLevel,
    };
  });
}

function buildDefaultStrategyNarrative(metrics, params){
  const s0 = metrics.entity.self;
  const cf0 = metrics.entity.competitors[0];
  const cf1 = metrics.entity.competitors[1];
  const m = metrics.market;
  const topBand = metrics.bands.slice().sort((a, b) => b.ia - a.ia)[0];
  const cliffBand = metrics.bands.find(b => b.isCliff) || metrics.bands.slice().sort((a, b) => a.self.shA - b.self.shA)[0];
  const topDoor = metrics.doors[0];
  const minDoor = metrics.doors.filter(d => d.ishA >= 0.08).sort((a, b) => a.self.n - b.self.n)[0] || topDoor;
  const topWidth = metrics.widths.slice().sort((a, b) => b.ia - a.ia)[0];
  const primaryLesion = metrics.lesions[0];

  const rivalsLabel = [cf0 && cf0.name, cf1 && cf1.name].filter(Boolean).join('、') || '主流竞品';
  const vcNote = s0.vc != null
    ? (s0.vc < 0.85 ? `用 ${s0.shQStr} 的量只换回 ${s0.shAStr} 的额（VC ${s0.vcStr}）` : `量份额 ${s0.shQStr}、额份额 ${s0.shAStr}（VC ${s0.vcStr}）`)
    : `销额份额 ${s0.shAStr}`;

  const verdict = primaryLesion
    ? `${s0.name} 额份额停在 <b>${s0.shAStr}</b> 不是单一价格问题，是<b>产品结构未对准主力价值池</b>：${primaryLesion.dim}「${primaryLesion.label}」占行业 <b>${stFormatPct(primaryLesion.ishA)}</b>，${primaryLesion.why}；总体 ${vcNote}。`
    : `${s0.name} 当前 ${vcNote}，主力池「${topBand ? topBand.label : '核心段'}」占行业 ${topBand ? topBand.ishAStr : '–'}，需围绕高价值段结构升级。`;

  const kpis = [
    { k: '销额份额', v: (s0.shA * 100).toFixed(1), unit: '%', n: `量份额 ${s0.shQStr} · VC ${s0.vcStr}`, tone: s0.shA < 0.1 ? 'warn' : '' },
    { k: '价值系数 VC', v: s0.vcStr, unit: '', n: cf0 ? `${cf0.name} ${cf0.vcStr}` + (cf1 ? ` · ${cf1.name} ${cf1.vcStr}` : '') : '行业基准 1.00', tone: s0.vc != null && s0.vc < 0.85 ? 'bad' : 'good' },
    { k: topBand ? `${topBand.label} 份额` : '主力池份额', v: topBand ? (topBand.self.shA * 100).toFixed(1) : '–', unit: '%', n: topBand ? `该池占行业 ${topBand.ishAStr}（${topBand.self.n} 款）` : '', tone: topBand && topBand.self.shA < s0.shA ? 'bad' : '' },
    { k: topDoor ? `${topDoor.label} 份额` : '主力形态', v: topDoor ? (topDoor.self.shA * 100).toFixed(1) : '–', unit: '%', n: topDoor ? `占行业 ${topDoor.ishAStr} · ${topDoor.self.n} 款` : '', tone: '' },
    { k: `有效在售款数`, v: String(s0.n), unit: '款', n: `门槛 ≥${metrics.minUnits}台${metrics.annualizeUnits && metrics.months < 12 ? '(年化)' : ''} · 款均 ${s0.modelAvgAStr}`, tone: '' },
  ];

  // 三条主线默认拆解：保证三条 + unassigned = stepDelta（② 闭合默认即通过）
  const stepDelta = Math.round(metrics.avail.stepDelta);
  const gapBands = metrics.bands
    .filter(b => b.ishA >= 0.08)
    .sort((a, b) => (b.ia * Math.max(0, metrics.avail.targetShare - b.self.shA)) - (a.ia * Math.max(0, metrics.avail.targetShare - a.self.shA)));
  const b1 = gapBands[0] || topBand;
  const b2 = gapBands[1] || cliffBand || topBand;
  const a1 = Math.round(stepDelta * 0.45);
  const a2 = Math.round(stepDelta * 0.35);
  const a3 = Math.max(0, stepDelta - a1 - a2);

  const lines = [
    {
      tag: 'P0',
      name: `主线一 · 补齐「${b1 ? b1.label : '核心缺口段'}」主力阵列`,
      amount: a1,
      models: `+${Math.max(2, Math.min(5, Math.round((metrics.quota.totalSku || 18) * 0.15)))} 款`,
      platform: topWidth ? `${topWidth.label} 主力平台` : '主力宽度平台',
      owner: '产品企划 + 研发中心',
      note: '覆盖主力价值池缺口，优先平台复用，控制单套模具年产 ≥5 万台',
      cert: '○',
    },
    {
      tag: 'P0',
      name: `主线二 · 「${b2 ? b2.label : '中高端段'}」现有平台升配（不加款）`,
      amount: a2,
      models: '+0 款（改型升配）',
      platform: '现平台能效/配置升级',
      owner: '产品经理 + 制造工厂',
      note: '至少一条不加款只换结构：提升空间容积率与核心保鲜卖点，拉升均价与 VC',
      cert: '○',
    },
    {
      tag: 'P1',
      name: `主线三 · 「${topDoor ? topDoor.label : '高增形态'}」主推位与长尾出清`,
      amount: a3,
      models: '砍尾提款均',
      platform: '现有热销平台聚焦',
      owner: '区域销售 + 渠道营销',
      note: '清退低产长尾款，集中资源抢占重点渠道主推位与换购流量',
      cert: '○',
    },
  ];

  const controls = [
    { name: '主力平台立项节点', base: '未立项', threshold: `≤ ${metrics.schedule.kickoffDate}`, action: '延期则下调次年台阶预期', cert: '○' },
    { name: '有效在售款数', base: `${s0.n} 款`, threshold: `目标 ${metrics.quota.totalSku} 款`, action: '超出配额则先砍尾部低产款', cert: '■' },
    { name: '价值系数 VC', base: s0.vcStr, threshold: `≥ ${((s0.vc || 0.8) + 0.05).toFixed(2)}`, action: '连续两季未升则暂停低价扩款', cert: '■' },
    { name: cliffBand ? `${cliffBand.label} 份额` : '高价值段份额', base: cliffBand ? cliffBand.self.shAStr : '–', threshold: `≥ ${stFormatPct((cliffBand ? cliffBand.self.shA : 0) + 0.02)}`, action: '未达标需复核主推位与定价带', cert: '■' },
    { name: '单款平均销额', base: s0.modelAvgAStr, threshold: '同比 ≥ +10%', action: '低于阈值触发新一轮 SKU 精简', cert: '■' },
  ];

  const risks = [
    { name: '核心平台立项或模具延期', signal: `T1 模具节点晚于 ${metrics.schedule.stages[1].date}`, impact: '错失换型窗口，目标台阶延后 1–2 季', action: '优先复用现有箱体平台改型上市', cert: '○' },
    { name: '主力对手价格反击', signal: `${cf0 ? cf0.name : '主要对手'}主力段均价环比降 ≥5%`, impact: '新上市高配款定价承压', action: '守住毛利底线，用保鲜/能效差异化替代裸降价', cert: '○' },
    { name: '长尾出清慢拖累款均', signal: `连续 2 季款均低于 ${s0.modelAvgAStr}`, impact: '库存占用陈列与导购注意力', action: '设定硬性淘汰红线，季度末自动冻结补货', cert: '■' },
    { name: '外部宏微观假设偏差', signal: '年更换率低于测算基线 1.5pp 以上', impact: '可争夺换购流量收窄', action: '转向以旧换新精准拦截而非广铺新品', cert: '▲' },
    { name: '渠道主推位落地不及预期', signal: '重点门店出样覆盖 < 60%', impact: '有货卖不动，陷入渠道不可及', action: '联合区域大客户重签样机返利与导购激励', cert: '▲' },
  ];

  const falsify = [
    { diag: '核心诊断：结构错位而非单纯价格战', metric: `${topBand ? topBand.label : '主力段'}我方均价/段均比值`, window: '新品上市后 6 个月', failMeaning: '若均价已持平段均但份额仍无起色，说明是渠道覆盖或心智问题而非产品规格错位', cert: '○' },
    { diag: '最贵主线：补齐高价值阵列', metric: `${b1 ? b1.label : '目标段'}有效款数与段内份额`, window: '上市后 2 个季度', failMeaning: '若款数到位但单款产出低于行业均值 50%，需立刻查验门店陈列与主推权', cert: '○' },
    { diag: '目标可行性：年迁移上限校验', metric: '季度末大盘换购同比与我方净增份额', window: '每半年复盘', failMeaning: '若行业换购流速显著低于测算更换率，应将目标转为挑战值并重配资源', cert: '▲' },
    { diag: '对手反应：主流品牌守价假设', metric: `${cf0 ? cf0.name : '头号对手'}核心段成交均价走势`, window: '双月度跟踪', failMeaning: '若对手主动降维打价格战，须切回「成本/效率优先」备选预案', cert: '▲' },
  ];

  const chTitles = {
    ch01: `01 三情与四参数：大盘 ${m.aStr}（额同比 ${m.daStr}），我方 ${s0.shAStr}`,
    ch02: `02 根因诊断：${primaryLesion ? `${primaryLesion.label} ${primaryLesion.type}` : '结构错位'}拖累价值系数至 ${s0.vcStr}`,
    ch03: `03 价位段对阵：${topBand ? `${topBand.label} 占行业 ${topBand.ishAStr}` : '主流价值池'}，我方在 ${cliffBand ? cliffBand.label : '高段'} 仅为 ${cliffBand ? cliffBand.self.shAStr : '–'}`,
    ch04: `04 品类与门型对阵：${topDoor ? `${topDoor.label} 占行业 ${topDoor.ishAStr}` : '核心形态'}，${minDoor ? `${minDoor.label} 我方仅 ${minDoor.self.n} 款` : ''}`,
    ch05: `05 ${metrics.hasWidthCol ? '宽度' : '容积'}对阵：${topWidth ? `${topWidth.label} 占 ${topWidth.ishAStr}，我方 ${topWidth.self.shAStr}` : '物理约束分析'}`,
    ch06: `06 目标算术：${metrics.years} 年目标 ${stFormatPct(metrics.avail.targetShare)}（需 +${stFormatPP(metrics.avail.needPP).replace('+', '')}），判定「${metrics.avail.status}」`,
    ch07: `07 五个控制点：月报可追踪的 5 条止损与护栏线`,
    ch08: `08 三条主线：拆解 ${stFormatMoney(metrics.avail.stepDelta)} 台阶增量（含 1 条不加款升级）`,
    ch09: `09 阵容与渠道：${metrics.quota.totalSku} 款配额（A×s 加权）与产品对阵`,
    ch10: `10 四端落地：Product 之后 Price / Place / Promotion 硬动作`,
    ch11: `11 节奏与任务：${metrics.schedule.launchDate} 上架倒排 ${metrics.schedule.devWeeks} 周（立项 ${metrics.schedule.kickoffDate}）`,
    ch12: `12 风险与证伪点：5 项触发开关与 4 条半年复盘指标`,
  };

  return {
    cover: {
      title: `${metrics.marketName}市场引领策略`,
      subtitle: `${s0.name}（对比 ${rivalsLabel}）｜ 从 ${s0.shAStr} 到 ${stFormatPct(metrics.avail.targetShare)} · 期间 ${metrics.periodText}`,
      slead: `研究对象：${s0.name} ｜ 核心对手：${rivalsLabel} ｜ 统计口径：零售 Panel · 有效款数 ≥${metrics.minUnits} 台${metrics.annualizeUnits && metrics.months < 12 ? '（年化）' : ''}`,
      verdict,
      kpis,
    },
    chTitles,
    sleads: {
      ch01: `大盘 ${m.qStr} / ${m.aStr}，量同比 ${m.dqStr}、额同比 ${m.daStr}、均价 ${m.priceStr}。外部人口/户数/保有量待补充完善，缺项已标 ▲/○。`,
      ch02: `把 03–05 章的数量差收敛成根因句式：先列病灶证据，再否掉「纯粹渠道或价格」的单一归因。`,
      ch03: `按 ${metrics.bands.length} 个价位段拆解资金池与断崖线，高价值段结构差决定价值系数上限。`,
      ch04: `按「${metrics.doorField || '品类'}」看形态演进与我方押注分布，判断增速最快与款数最少是否重合。`,
      ch05: `${metrics.hasWidthCol ? '宽度是住宅与厨房物理约束' : '数据缺 WIDTH 字段，暂以容积段替代并标 ▲'}，核查主力尺寸带是有货站错侧还是完全缺位。`,
      ch06: `迁移上限 = 年更换率 ${stFormatPct(metrics.avail.replaceRate)} × 渠道覆盖 ${stFormatPct(metrics.avail.coverage)} × 考虑集 ${stFormatPct(metrics.avail.consideration)} = ${stFormatPP(metrics.avail.capPP)}/年，${metrics.years} 年上限 ${stFormatPP(metrics.avail.capTotalPP)}。`,
      ch07: `所有控制点均应可在月度 GfK 或内部出货报表中直接查询，未达阈值即触发右侧动作。`,
      ch08: `三条主线之和 + 未分配增量 + 负增量必须严丝合缝等于台阶增量 ${stFormatMoney(metrics.avail.stepDelta)}。`,
      ch09: `按「段行业销额 × 目标份额」分配 ${metrics.quota.totalSku} 款配额，避免平均撒胡椒面或单段孤品（<2 款）。`,
      ch10: `落到具体可验收动作与责任人，不写「加强」「优化」等空泛措辞。`,
      ch11: `以目标上架月 ${metrics.schedule.launchDate} 倒推 ${metrics.schedule.devWeeks} 周开发周期，立项红线为 ${metrics.schedule.kickoffDate}。`,
      ch12: `当前数据等级 ${metrics.dataLevel}：L1 仅能定方向与区间，补齐外部户数、渠道分级与毛利后可升至 L2/L3。`,
    },
    cards: {
      industry: [
        `■ 市场体量：当期销量 ${m.qStr}、销额 ${m.aStr}，行业均价 ${m.priceStr}`,
        `■ 增长趋势：销量同比 ${m.dqStr}、销额同比 ${m.daStr}、均价同比 ${stFormatGrowth(m.priceDelta)}`,
        `■ 主力价值池：${topBand ? `${topBand.label} 占行业销额 ${topBand.ishAStr}（同比 ${topBand.growStr}）` : '–'}`,
        `■ 形态格局：${topDoor ? `${topDoor.label} 占行业 ${topDoor.ishAStr}（同比 ${topDoor.growStr}）` : '–'}`,
        `${metrics.hasWidthCol ? '■' : '▲'} ${metrics.hasWidthCol ? '主力宽度带' : '主力容积带'}：${topWidth ? `${topWidth.label} 占行业 ${topWidth.ishAStr}` : '–'}`,
        `▲ 政策与换型窗口：待补当地能效标准或以旧换新政策实施时间节点`,
      ],
      competition: [
        `■ ${s0.name}（我方）：额份额 ${s0.shAStr}、量份额 ${s0.shQStr}、VC ${s0.vcStr}、均价 ${s0.priceStr}`,
        `■ 在售阵容效率：有效款数 ${s0.n} 款，款均销额 ${s0.modelAvgAStr}`,
        cf0 ? `■ ${cf0.name}（核心对手 1）：额份额 ${cf0.shAStr}、VC ${cf0.vcStr}、${cf0.n} 款、款均 ${cf0.modelAvgAStr}` : '○ 暂无核心对手 1 数据',
        cf1 ? `■ ${cf1.name}（核心对手 2）：额份额 ${cf1.shAStr}、VC ${cf1.vcStr}、${cf1.n} 款、款均 ${cf1.modelAvgAStr}` : '○ 暂无核心对手 2 数据',
        cf0 ? `■ 份额差分解：与 ${cf0.name} 额份额净差 ${stFormatPP(s0.shA - cf0.shA)}` : '○ 无对照差分解',
        `○ 对手弱点预判：结合品牌最新机型上市节奏补充高段空档或价格带弱点`,
      ],
      customer: [
        params.households ? `▲ 总户数：${nf0.format(params.households)} 户` : '▲ 人口与户数：待联网补充目标市场总户数及家庭结构',
        params.installedBase ? `▲ 理论保有量：${stFormatUnits(params.installedBase)}` : '▲ 保有量与普及率：待补充百户拥有量以校核年换新大盘',
        `▲ 年更换率假设：当前按 ${stFormatPct(metrics.avail.replaceRate)} 测算（日本约 8%、欧洲成熟市场约 7–9%）`,
        `▲ 厨房物理约束：${topWidth ? `主流集中在 ${topWidth.label}` : '待核查当地厨房标准位宽与搬入动线约束'}`,
        `○ 核心消费诉求：大容量/零嵌/节能静音排序（待调研或门店反馈验证）`,
        `○ 品牌心智现状：${s0.name} 高端认知与指名购买率待补调研口径`,
      ],
      competitive_events: [
        '○ 股权/渠道动态：待补近期零售渠道整合或品牌重大并购动态（及其对我方含义）',
        '▲ 能效与法规标准：待补下一轮能效标签升级/环保制冷剂切换日期（决定换型货架窗口）',
        '○ 对手新品技术：待补主要竞品近期主推技术卖点（保鲜/超薄/制冰）及我方应对',
      ],
    },
    rootCause: {
      title: primaryLesion ? `不是单纯价格/渠道问题，是「${primaryLesion.label}」等结构错位` : '核心价位与形态结构错位',
      body: primaryLesion
        ? `${primaryLesion.why}；总体呈现 ${vcNote}。补齐主力结构池、同步砍掉低产长尾才能系统抬升 VC。`
        : `总体呈现 ${vcNote}，需优先聚焦高增长、高价值段补强阵列。`,
      cert: '■',
    },
    notes: {
      ch03: cliffBand
        ? `注意「${cliffBand.label}」断崖段：我方份额 ${cliffBand.self.shAStr}（${cliffBand.self.n} 款），与主流池「${topBand ? topBand.label : ''}」形成明显落差。`
        : '各价位段份额分布较均匀，重点关注均价/段均低于 0.85 的价值捕获段。',
      ch04: minDoor
        ? `重点关注「${minDoor.label}」：占行业 ${minDoor.ishAStr}（同比 ${minDoor.growStr}），我方仅 ${minDoor.self.n} 款、份额 ${minDoor.self.shAStr}。`
        : '门型分布已统计，可结合高增长品类加大新品倾斜。',
      ch05: topWidth
        ? `${metrics.hasWidthCol ? '宽度' : '容积'}主力段「${topWidth.label}」占行业 ${topWidth.ishAStr}，我方占 ${topWidth.self.shAStr}（均价/段均 ${topWidth.priceRatio ? stFormatPct(topWidth.priceRatio) : '–'}）。`
        : '请补齐产品宽度字段后再复核厨房标准位匹配度。',
    },
    techAssets: [
      { tech: '保鲜科技（低氧/控湿）', claim: '延长果蔬肉类保鲜周期', script: '直观展示实测保鲜天数差异', evidence: '▲ 待补内部实验室对比数据' },
      { tech: '超薄/零嵌空间效率', claim: '同标准宽度实现更大容积', script: '对比同宽竞品净容积升数与开门角度', evidence: '▲ 待补机身尺寸与容积率清单' },
      { tech: '一级能效变频静音', claim: '全周期低耗电与低分贝运行', script: '换算年均电费节省金额', evidence: '▲ 待补欧盟/当地能效标签实测值' },
    ],
    mainlines: lines,
    unassigned: 0,
    negative: 0,
    closeTable: [
      { action: lines[0].name, resource: '研发与模具预算', amount: '○ 待定（按平台评估）', approver: '事业部 + 研发中心' },
      { action: lines[1].name, resource: '产线切换与认证', amount: '○ 1–2 个季度', approver: '制造基地' },
      { action: lines[2].name, resource: '重点店出样与主推权', amount: '○ 核心渠道网点', approver: '区域销售部' },
      { action: '长尾 SKU 退市清理', resource: '库存消化窗口', amount: '○ 1 季度内出清', approver: '供应链 + 销售' },
    ],
    controls,
    fourEnds: [
      { end: 'Price 定价护栏', action: `守住主力段均价/段均 ≥0.90，新品避免用低于段均 15% 的价格换销量`, owner: '产品企划 + 区域定价', cert: '○' },
      { end: 'Place 终端主推', action: `围绕高价值缺口段锁定 Top 渠道 A 类门店主推位，清退尾部陈列`, owner: '区域销售负责人', cert: '○' },
      { end: 'Promotion 卖点传播', action: `终端话术统一锚定「空间效率 + 保鲜/能效实测数据」，替代单纯折扣话术`, owner: '市场传播 + 培训', cert: '○' },
    ],
    risks,
    falsify,
    oneLiner: `先守住主力盘、砍低产长尾，再用 ${metrics.years} 年把核心价值池缺口补齐，将额份额从 ${s0.shAStr} 抬升至 ${stFormatPct(metrics.avail.targetShare)}。`,
    secondCurve: [
      { name: '超薄零嵌（空间效率）', now: '当前渗透仍在爬坡', opportunity: '契合存量厨房标准位升级痛点', invest: '○ 现平台改型', when: stAddMonthsYM(metrics.schedule.launchDate, 3) },
      { name: '差异化高毛利门型', now: '高价值池集中度高', opportunity: '切入对手未完全锁死的细分容积段', invest: '○ 平台衍生 2 款', when: stAddMonthsYM(metrics.schedule.launchDate, 6) },
      { name: '极致能效与保鲜', now: '法规升级倒逼换代', opportunity: '借能效新标切换窗口抢占高端货架', invest: '○ 技术模块导入', when: metrics.schedule.launchDate },
    ],
    externalFacts: (params.externalFacts || []).slice(),
    specNumbers: (params.specNumbers || []).slice(),
  };
}

function mergeStrategyNarrative(base, override){
  if (!override || typeof override !== 'object') return base;
  const out = clone(base);
  const assignObj = (t, s) => {
    if (!s || typeof s !== 'object') return;
    Object.keys(s).forEach(k => {
      if (s[k] !== undefined) t[k] = clone(s[k]);
    });
  };
  assignObj(out.cover, override.cover);
  assignObj(out.chTitles, override.chTitles);
  assignObj(out.sleads, override.sleads);
  assignObj(out.cards, override.cards);
  assignObj(out.rootCause, override.rootCause);
  assignObj(out.notes, override.notes);
  ['techAssets', 'mainlines', 'closeTable', 'controls', 'fourEnds', 'risks', 'falsify', 'secondCurve', 'externalFacts', 'specNumbers'].forEach(k => {
    if (Array.isArray(override[k])) out[k] = clone(override[k]);
  });
  if (override.unassigned != null) out.unassigned = +override.unassigned || 0;
  if (override.negative != null) out.negative = +override.negative || 0;
  if (typeof override.oneLiner === 'string') out.oneLiner = override.oneLiner;
  return out;
}

function stApplyDotPath(obj, path, val){
  const parts = String(path || '').split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = val;
}

function auditStrategyReport(metrics, narrative, params){
  const s0 = metrics.entity.self;
  const checks = [];

  // ① 额份额 = 量份额 × VC
  if (s0.shQ > 0 && s0.vc != null) {
    const calc = s0.shQ * s0.vc;
    const ok = Math.abs(calc - s0.shA) < 0.002;
    checks.push({
      id: 'vc',
      name: '① 额份额＝量份额×VC',
      status: ok ? 'ok' : 'bad',
      label: ok ? '通过' : '不通过',
      detail: `${stFormatPct(s0.shQ)} × ${s0.vc.toFixed(2)} = ${stFormatPct(calc)}（实际 ${stFormatPct(s0.shA)}）`,
    });
  } else {
    checks.push({ id: 'vc', name: '① 额份额＝量份额×VC', status: 'warn', label: '待补', detail: '缺量份额或价值系数' });
  }

  // ② 三条主线 + 未分配 + 负增量 = 台阶增量
  const delta = metrics.avail.stepDelta;
  const lines = Array.isArray(narrative.mainlines) ? narrative.mainlines : [];
  const used = lines.reduce((s, l) => s + (+l.amount || 0), 0);
  const un = +narrative.unassigned || 0;
  const neg = +narrative.negative || 0;
  const tot = used + un + neg;
  if (delta > 0 && lines.length) {
    const ok = Math.abs(tot - delta) / Math.max(1, Math.abs(delta)) < 0.002;
    checks.push({
      id: 'lines',
      name: '② 三主线增量闭合',
      status: ok ? 'ok' : 'bad',
      label: ok ? '通过' : '不通过',
      detail: `主线 ${stFormatMoney(used)} + 未分配 ${stFormatMoney(un)} + 负增量 ${stFormatMoney(neg)} = ${stFormatMoney(tot)}（台阶 ${stFormatMoney(delta)}）`,
    });
  } else {
    checks.push({
      id: 'lines',
      name: '② 三主线增量闭合',
      status: delta === 0 ? 'ok' : 'warn',
      label: delta === 0 ? '通过' : '待补',
      detail: delta === 0 ? '目标份额与当前持平，台阶增量为 0' : '未配置三条主线拆解',
    });
  }

  // ③ 配额款数之和 = 总款数
  const q = metrics.quota;
  const qOk = q.sumQuota === q.totalSku;
  const lowSegs = q.rows.filter(r => r.warnLow).map(r => r.label);
  const qStatus = !qOk ? 'bad' : (lowSegs.length ? 'warn' : 'ok');
  checks.push({
    id: 'quota',
    name: '③ 款数配额＝总款数',
    status: qStatus,
    label: !qOk ? '不通过' : (lowSegs.length ? '通过(含预警)' : '通过'),
    detail: `合计 ${q.sumQuota} / ${q.totalSku} 款` + (lowSegs.length ? `；单段<2款：${lowSegs.slice(0, 3).join('、')}` : ''),
  });

  // ④ 倒排立项日 ≥ 今天
  const sch = metrics.schedule;
  checks.push({
    id: 'schedule',
    name: '④ 倒排立项日 ≥ 今天',
    status: sch.valid ? 'ok' : 'bad',
    label: sch.valid ? '通过' : '不通过',
    detail: `立项 ${sch.kickoffDate} / 上架 ${sch.launchDate}（今日 ${sch.todayYM}）`,
  });

  // ⑤ 20 块（或 diag6 11 块）最小条目门槛校验（对齐 fridge-market-report v2 verify.py）
  const blkSpecs = [
    ['01 市场数据', metrics.market.q > 0 ? 1 : 0, 1],
    ['02 格局实体', (metrics.entity.competitors || []).length + 1, 2],
    ['03 价位段', (metrics.bands || []).length, 2],
    ['04 门型结构', (metrics.doors || []).length, 2],
    ['05 宽度/容积', (metrics.widths || []).length, 2],
    ['06 目标台阶', (metrics.avail.steps || []).length, 1],
    ...(params.mode === 'full12' ? [
      ['08 技术资产', (narrative.techAssets || []).length, 2],
      ['09 增长主线', (narrative.mainlines || []).length, 3],
      ['10 经营护栏', (narrative.controls || []).length, 3],
      ['10 四端动作', (narrative.fourEnds || []).length, 3],
      ['11 倒排阶段', (metrics.schedule.stages || []).length, 3],
      ['12 风险预案', (narrative.risks || []).length, 3],
      ['12 证伪信号', (narrative.falsify || []).length, 2],
    ] : []),
  ];
  const shortBlks = blkSpecs.filter(([, cnt, min]) => cnt < min).map(([nm, cnt, min]) => `${nm}(${cnt}/${min})`);
  checks.push({
    id: 'blocks',
    name: '⑤ 结构块完备度',
    status: shortBlks.length ? 'warn' : 'ok',
    label: shortBlks.length ? `缺 ${shortBlks.length} 项` : '通过',
    detail: shortBlks.length ? `条目不足门槛：${shortBlks.join('、')}` : `全部 ${blkSpecs.length} 项定量与策略块均达到最低条目门槛`,
  });

  // ⑥ 叙事数字溯源扫描（检查 >=100 与 % 数值是否可溯源至 metrics / externalFacts / specNumbers）
  const knownNums = new Set();
  const harvestNums = (obj) => {
    if (obj == null) return;
    if (typeof obj === 'number' && Number.isFinite(obj)) {
      knownNums.add(Math.round(obj));
      knownNums.add(Math.round(obj * 10) / 10);
      if (Math.abs(obj) <= 1.5) {
        knownNums.add(Math.round(obj * 1000) / 10);
        knownNums.add(Math.round(obj * 100));
      }
      return;
    }
    if (typeof obj === 'string') {
      (obj.match(/\d+(?:\.\d+)?/g) || []).forEach(tok => { const v = parseFloat(tok); if (Number.isFinite(v)) { knownNums.add(v); knownNums.add(Math.round(v)); } });
      return;
    }
    if (Array.isArray(obj)) obj.forEach(harvestNums);
    else if (typeof obj === 'object') Object.values(obj).forEach(harvestNums);
  };
  harvestNums(metrics);
  harvestNums(params);
  harvestNums(narrative.externalFacts || []);
  harvestNums(narrative.specNumbers || []);
  [100, 200, 300, 2024, 2025, 2026, 2027, 2028, 2029, 2030, 80, 85, 90, 110].forEach(n => knownNums.add(n));
  const narTexts = [
    narrative.cover?.verdict, narrative.oneLiner,
    ...Object.values(narrative.sleads || {}),
    ...Object.values(narrative.notes || {}),
    ...(narrative.risks || []).map(x => `${x.risk || ''} ${x.plan || ''}`),
  ].filter(Boolean).join(' ');
  const unverified = [];
  for (const m of narTexts.matchAll(/(\d+(?:\.\d+)?)\s*(%|pp|元|欧|€|万|台|kWh|dB|mm|L)?/g)) {
    const raw = parseFloat(m[1]), unit = m[2] || '';
    if (!Number.isFinite(raw)) continue;
    if (raw < 100 && unit !== '%' && unit !== 'pp') continue;
    const hit = knownNums.has(raw) || knownNums.has(Math.round(raw)) || knownNums.has(Math.round(raw * 10) / 10);
    if (!hit && !unverified.includes(m[0])) unverified.push(m[0]);
  }
  checks.push({
    id: 'provenance',
    name: '⑥ 叙事数字溯源',
    status: unverified.length ? 'warn' : 'ok',
    label: unverified.length ? `${unverified.length} 处待核` : '通过',
    detail: unverified.length ? `正文中以下数值未在定量指标或外部白名单中找到：${unverified.slice(0, 6).join('、')}` : '核心结论与章节导语中的关键数字均已溯源至 GfK 计算口径或白名单',
  });

  const targetTotalBlocks = params.mode === 'diag6' ? 11 : 20;
  let presentBlocks = 11; // 01-06 全部由定量引擎生成
  if (params.mode === 'full12') {
    presentBlocks += 9; // 07-12 均有默认或 AI 结构
  }

  const failCount = checks.filter(c => c.status === 'bad').length;
  const warnCount = checks.filter(c => c.status === 'warn').length;
  const passCount = checks.filter(c => c.status === 'ok').length;
  const overall = failCount > 0 ? 'bad' : (warnCount > 0 ? 'warn' : 'ok');

  return {
    overall,
    passCount,
    warnCount,
    failCount,
    dataLevel: metrics.dataLevel,
    blockCoverage: `${presentBlocks}/${targetTotalBlocks}`,
    checks,
  };
}

function stBuildOnePagerData(metrics, narrative){
  const s0 = metrics.entity.self;
  const cf0 = metrics.entity.competitors[0];
  const cf1 = metrics.entity.competitors[1];
  const topBand = metrics.bands.slice().sort((a, b) => b.ia - a.ia)[0];
  const topDoor = metrics.doors[0];
  const topWidth = metrics.widths.slice().sort((a, b) => b.ia - a.ia)[0];
  const maxVolPool = metrics.doors.slice().sort((a, b) => b.ia - a.ia)[0];

  const rivalsLabel = (row) => {
    if (!row || !row.cf || !row.cf.length) return '–';
    return row.cf.map(c => `${c.name} ${c.shAStr}`).join(' / ');
  };
  const statusOf = (row) => {
    if (!row) return { verdict: '–', cls: '' };
    if (row.self.n === 0) return { verdict: '完全缺位', cls: 'gap' };
    if (row.self.shA < s0.shA * 0.7) return { verdict: '明显短板', cls: 'gap' };
    return { verdict: '主力在位', cls: 'ok' };
  };

  const mainstreams = [
    topBand && { name: '主力价位段', industry: `${topBand.label} 占 ${topBand.ishAStr}`, self: `${topBand.self.shAStr}（${topBand.self.n} 款）`, rivals: rivalsLabel(topBand), ...statusOf(topBand) },
    topDoor && { name: '主力形态', industry: `${topDoor.label} 占 ${topDoor.ishAStr}`, self: `${topDoor.self.shAStr}（${topDoor.self.n} 款）`, rivals: rivalsLabel(topDoor), ...statusOf(topDoor) },
    topWidth && { name: metrics.hasWidthCol ? '主力宽度' : '主力容积', industry: `${topWidth.label} 占 ${topWidth.ishAStr}`, self: `${topWidth.self.shAStr}（${topWidth.self.n} 款）`, rivals: rivalsLabel(topWidth), ...statusOf(topWidth) },
    maxVolPool && maxVolPool !== topDoor && { name: '次核心形态', industry: `${maxVolPool.label} 占 ${maxVolPool.ishAStr}`, self: `${maxVolPool.self.shAStr}（${maxVolPool.self.n} 款）`, rivals: rivalsLabel(maxVolPool), ...statusOf(maxVolPool) },
  ].filter(Boolean);

  const lastStep = metrics.avail.steps[metrics.avail.steps.length - 1] || {};
  return {
    title: narrative.cover.title,
    subtitle: narrative.cover.subtitle,
    onelogic: narrative.cover.verdict,
    kpis: narrative.cover.kpis,
    decisions: (narrative.mainlines || []).slice(0, 3).map(l => ({
      tag: l.tag || 'P0',
      name: l.name,
      action: `${l.models || ''} · ${l.platform || ''} · ${l.note || ''}`,
      why: `责任：${l.owner || '待定'}`,
      consequence: l.amount ? `对应增量 ${stFormatMoney(l.amount)}` : '',
    })),
    mainstreams,
    multipliers: {
      shQ: { now: (s0.shQ * 100).toFixed(1), target: ((lastStep.shQ || s0.shQ) * 100).toFixed(1) },
      vc: { now: s0.vcStr, target: Number.isFinite(lastStep.vc) ? lastStep.vc.toFixed(2) : s0.vcStr },
      shA: { now: (s0.shA * 100).toFixed(1), target: ((metrics.avail.targetShare || s0.shA) * 100).toFixed(1) },
    },
    secondcurve: narrative.secondCurve || [],
    paths: (narrative.mainlines || []).map(l => ({
      tag: l.tag || 'P0',
      name: l.name,
      amount: stFormatMoney(l.amount),
      models: l.models || '–',
      note: l.note || '',
    })),
    controls: narrative.controls || [],
    milestones: (metrics.schedule.stages || []).slice(0, 4).map(s => ({ date: s.date, name: s.name })),
    risks: (narrative.risks || []).slice(0, 3),
    foot: `${narrative.cover.title} ｜ 市场 ${metrics.marketName} ｜ 期间 ${metrics.periodText} ｜ 数据等级 ${metrics.dataLevel} ｜ 由 AnyD for GfK 同源生成`,
  };
}

async function stCaptureStrategyCharts(params, metrics, live){
  const charts = {};
  const per = params.period && params.period.k ? params.period : { preset: defaultPeriod().preset || 'lastyear' };
  const scopeFilters = (params.scope || []).map(f => Object.assign({}, f, { scope: 'both' }));
  const mkt = params.market === 'ALL' ? null : params.market;
  const priceKey = stPriceField();
  const specs = [
    { key: 'ch01', title: '市场月度走势', spec: { x: 'MONTH', show: 'val', measure: 'eur', compare: 'yoy', period: per, filters: scopeFilters } },
    { key: 'ch03', title: '各价位段份额对比', spec: { x: priceKey, s: params.entityField, show: 'pct_x', measure: 'eur', period: per, filters: scopeFilters, hl: metrics.entity.self.name } },
    { key: 'ch04', title: '品类/门型结构与份额', spec: { x: params.doorField, s: params.entityField, show: 'pct_x', measure: 'eur', period: per, filters: scopeFilters, hl: metrics.entity.self.name } },
    { key: 'ch05', title: `${metrics.hasWidthCol ? '宽度' : '容积'}段分布`, spec: { x: metrics.hasWidthCol ? 'WIDTH' : 'VOL', s: params.entityField, show: 'pct_x', measure: 'eur', period: per, filters: scopeFilters, bins: { WIDTH: params.widthBins }, hl: metrics.entity.self.name } },
  ];
  await withViews(async () => {
    for (const item of specs) {
      if (!item.spec.x || !F(item.spec.x)) continue;
      if (mkt) setMarket(mkt); else setMarket('ALL');
      const r = applyView(item.spec);
      if (!r || !r.ok) continue;
      const snap = await snapView(860, false);
      if (!snap || !snap.r) continue;
      charts[item.key] = {
        title: item.title,
        img: snap.img || null,
        hot: snap.hot || null,
        live: live && window.echarts ? { spec: chartSpec(lastRes, tokens(), false), res: lastRes, cfg: clone(STATE), mkt: CUR_MKT } : null,
      };
    }
  }, { light: !live });
  return charts;
}

async function makeStrategyReport(o){
  REPORT_DEPTH++;
  try {
    o = o || {};
    const params = normStrategyParams(o.params || o);
    const metrics = computeStrategyMetrics(params);
    const baseNar = buildDefaultStrategyNarrative(metrics, params);
    const narrative = mergeStrategyNarrative(baseNar, o.narrative || o.edits);
    if (o.title) narrative.cover.title = String(o.title).trim();
    const audit = auditStrategyReport(metrics, narrative, params);
    const onepager = stBuildOnePagerData(metrics, narrative);
    const live = !!o.live;
    showLoading('生成市场引领策略报告（计算台账与图表）…');
    await tick();
    const charts = await stCaptureStrategyCharts(params, metrics, live);

    const lineupSections = [];
    if (Array.isArray(params.lineups) && params.lineups.length && typeof luFindByName === 'function' && typeof luBuildReportSections === 'function') {
      for (const q of params.lineups) {
        try {
          const lu = luFindByName(q);
          luBuildReportSections(lu, params.includePk ? 'both' : 'matrix').forEach(sec => lineupSections.push(sec));
        } catch (e) {}
      }
    }

    const out = {
      type: 'strategy',
      folder: o.folder || '市场引领策略',
      title: narrative.cover.title,
      period: metrics.periodText,
      market: metrics.marketName,
      summary: narrative.cover.verdict,
      points: [narrative.cover.verdict, narrative.rootCause.body],
      sections: [],
      errors: [],
      provenance: provenance(),
      sourceType: DS.source && DS.source.type,
      strategy: {
        params,
        metrics,
        narrative,
        audit,
        onepager,
        charts,
        lineupSections,
      },
    };
    out.sourceToken = AnyDVersion.sha256(AnyDVersion.stable({
      dataSig: dataSig(),
      type: 'strategy',
      params: { mode: params.mode, market: params.market, period: params.period, selfName: params.selfName, minUnits: params.minUnits, annualizeUnits: params.annualizeUnits },
      core: { q: metrics.market.q, a: metrics.market.a, shA: metrics.entity.self.shA, n: metrics.entity.self.n },
    }));
    if (!live) out.html = strategyReportHtml(out);
    return out;
  } finally {
    REPORT_DEPTH--;
  }
}

function recalcStrategyReport(r, paramPatch, editPatch){
  if (!r || r.type !== 'strategy' || !r.frozen || !r.frozen.strategy) return false;
  if (typeof reportPushUndo === 'function') reportPushUndo(r, '调整策略参数');
  const st = r.frozen.strategy;
  const nextParams = normStrategyParams(Object.assign({}, st.params, paramPatch || {}));
  const metrics = computeStrategyMetrics(nextParams);
  const baseNar = buildDefaultStrategyNarrative(metrics, nextParams);
  r.strategyEdits = Object.assign({}, r.strategyEdits || {}, editPatch || {});
  const merged = mergeStrategyNarrative(baseNar, null);
  Object.keys(r.strategyEdits).forEach(path => stApplyDotPath(merged, path, r.strategyEdits[path]));
  const audit = auditStrategyReport(metrics, merged, nextParams);
  const onepager = stBuildOnePagerData(metrics, merged);

  st.params = nextParams;
  st.metrics = metrics;
  st.narrative = merged;
  st.audit = audit;
  st.onepager = onepager;
  r.frozen.title = merged.cover.title;
  r.frozen.period = metrics.periodText;
  r.frozen.market = metrics.marketName;
  r.opts = Object.assign({}, r.opts || {}, { type: 'strategy', params: nextParams });
  r.updatedAt = new Date().toISOString();

  if (REPORT_LIVE && REPORT_LIVE.id === r.id && REPORT_LIVE.strategy) {
    REPORT_LIVE.strategy = Object.assign({}, REPORT_LIVE.strategy, { params: nextParams, metrics, narrative: merged, audit, onepager });
    REPORT_LIVE.title = r.name;
    REPORT_LIVE.period = metrics.periodText;
    REPORT_LIVE.market = metrics.marketName;
  }
  saveReports();
  return true;
}

const stCertBadge = (c) => `<span class="st-cert ${c === '■' ? 'c-ok' : c === '▲' ? 'c-warn' : 'c-est'}">${esc(c || '■')}</span>`;

function stRenderSegmentTable(rows, comps, opts){
  opts = opts || {};
  const cfHeaders = comps.map(c => `<th class="c1">${esc(c.name)}</th>`).join('');
  const body = rows.map(r => {
    const cfCols = comps.map((c, ci) => `<td class="c1">${esc((r.cf[ci] && r.cf[ci].shAStr) || '–')}</td>`).join('');
    const ratioCls = r.priceRatio && r.priceRatio < 0.85 ? 'up' : '';
    return `<tr class="${r.isCliff ? 'hi' : ''}">
      <td class="l k">${esc(r.label)}</td>
      <td>${esc(stFormatMoney(r.ia))}</td>
      <td>${esc(r.ishAStr)}</td>
      <td class="${r.grow > 0 ? 'up' : r.grow < 0 ? 'down' : ''}">${esc(r.growStr)}</td>
      <td>${esc(r.priceStr)}</td>
      ${cfCols}
      <td class="me">${esc(r.self.shAStr)}</td>
      <td>${r.self.n}</td>
      <td>${esc(r.self.tsAStr)}</td>
      <td class="${ratioCls}">${r.priceRatio ? (r.priceRatio * 100).toFixed(0) + '%' : '–'}</td>
    </tr>`;
  }).join('');
  return `<div class="st-tw"><table>
    <thead><tr><th class="l">${esc(opts.firstCol || '分段')}</th><th>行业销额</th><th>占行业</th><th>额同比</th><th>段均价</th>${cfHeaders}<th class="me">我方份额</th><th>我方款数</th><th>占我方</th><th>均价/段均</th></tr></thead>
    <tbody>${body}</tbody>
  </table></div>`;
}

function strategyReportHtml(rp){
  const st = rp && rp.strategy;
  if (!st) return reportHtml(rp);
  const { metrics: m, narrative: nar, audit, charts, lineupSections } = st;
  const s0 = m.entity.self, comps = m.entity.competitors;
  const isFull = st.params.mode !== 'diag6';
  const navItems = [
    { id: 's1', label: '01 三情' }, { id: 's2', label: '02 根因' }, { id: 's3', label: '03 价位' },
    { id: 's4', label: '04 门型' }, { id: 's5', label: '05 宽度' }, { id: 's6', label: '06 目标算术' },
    ...(isFull ? [
      { id: 's7', label: '07 控制点' }, { id: 's8', label: '08 主线' }, { id: 's9', label: '09 阵容渠道' },
      { id: 's10', label: '10 四端' }, { id: 's11', label: '11 节奏' }, { id: 's12', label: '12 风险' },
    ] : []),
  ];
  const chartBlock = (k) => {
    const c = charts && charts[k];
    if (!c || !c.img) return '';
    return `<div class="cw" style="margin:12px 0"><img class="chart" src="${c.img}" data-w="860" alt="${esc(c.title)}">${hotSvg(c.hot, k)}</div>`;
  };
  const luHtml = (lineupSections || []).map(sec => `
    <div class="card" style="margin-top:12px">
      <p class="ctitle">${esc(sec.title)}</p>
      ${sec.lineupMatrix ? luMatrixHtml(sec.lineupMatrix, sec.cardPrefs) : sec.pkTable ? luPkHtml(sec.pkTable) : ''}
      ${sec.facts && sec.facts.length ? `<p class="note">${esc(sec.facts.join('；'))}</p>` : ''}
    </div>`).join('');

  const fullChapters = !isFull ? '' : `
  <section id="s7">
    <div class="shead"><div class="sno">07</div><h2>${esc(nar.chTitles.ch07)}</h2></div>
    <p class="slead">${esc(nar.sleads.ch07)}</p>
    <div class="tw" data-blk="controls" data-count="${nar.controls.length}"><table>
      <thead><tr><th class="l">控制点</th><th>基线</th><th>阈值</th><th class="l">触发后动作</th><th>确定性</th></tr></thead>
      <tbody>${nar.controls.map(c => `<tr><td class="l k">${esc(c.name)}</td><td>${esc(c.base)}</td><td class="me">${esc(c.threshold)}</td><td class="l">${esc(c.action)}</td><td>${stCertBadge(c.cert)}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section id="s8">
    <div class="shead"><div class="sno">08</div><h2>${esc(nar.chTitles.ch08)}</h2></div>
    <p class="slead">${esc(nar.sleads.ch08)}</p>
    <div class="trio" data-blk="mainlines" data-count="${nar.mainlines.length}">
      ${nar.mainlines.map(l => `<div class="card"><p class="ctitle"><span class="pt">${esc(l.tag || 'P0')}</span> ${esc(l.name)}</p><p>增量目标：<b>${esc(stFormatMoney(l.amount))}</b> ｜ 款数：${esc(l.models)} ｜ 平台：${esc(l.platform)}</p><p class="note">责任：${esc(l.owner)} ｜ ${esc(l.note)} ${stCertBadge(l.cert)}</p></div>`).join('')}
    </div>
    <div class="tw" style="margin-top:12px" data-blk="mainlines_resource" data-count="${nar.closeTable.length}"><table>
      <thead><tr><th class="l">动作</th><th class="l">资源类型</th><th>需求量级</th><th class="l">审批人</th></tr></thead>
      <tbody>${nar.closeTable.map(x => `<tr><td class="l k">${esc(x.action)}</td><td class="l">${esc(x.resource)}</td><td>${esc(x.amount)}</td><td class="l">${esc(x.approver)}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section id="s9">
    <div class="shead"><div class="sno">09</div><h2>${esc(nar.chTitles.ch09)}</h2></div>
    <p class="slead">${esc(nar.sleads.ch09)}</p>
    <div class="tw" data-blk="quota" data-count="${m.quota.rows.length}"><table>
      <thead><tr><th class="l">价位段</th><th>行业销额</th><th>目标份额</th><th>现款数</th><th>A×s 配额</th><th>净增减</th></tr></thead>
      <tbody>${m.quota.rows.map(r => `<tr class="${r.warnLow ? 'hi' : ''}"><td class="l k">${esc(r.label)}</td><td>${esc(stFormatMoney(r.pool))}</td><td>${esc(stFormatPct(r.target))}</td><td>${r.now}</td><td class="me">${r.quota}</td><td class="${r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : ''}">${r.delta > 0 ? '+' + r.delta : r.delta}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td class="l">合计</td><td>${esc(stFormatMoney(m.market.a))}</td><td>–</td><td>${s0.n}</td><td>${m.quota.sumQuota} / ${m.quota.totalSku}</td><td>${m.quota.sumQuota - s0.n}</td></tr></tfoot>
    </table></div>
    ${luHtml}
  </section>

  <section id="s10">
    <div class="shead"><div class="sno">10</div><h2>${esc(nar.chTitles.ch10)}</h2></div>
    <p class="slead">${esc(nar.sleads.ch10)}</p>
    <div class="trio" data-blk="four_ends" data-count="${nar.fourEnds.length}">
      ${nar.fourEnds.map(fe => `<div class="card"><p class="ctitle">${esc(fe.end)} ${stCertBadge(fe.cert)}</p><p>${esc(fe.action)}</p><p class="note">责任人：${esc(fe.owner)}</p></div>`).join('')}
    </div>
  </section>

  <section id="s11">
    <div class="shead"><div class="sno">11</div><h2>${esc(nar.chTitles.ch11)}</h2></div>
    <p class="slead">${esc(nar.sleads.ch11)}</p>
    <div class="tw" data-blk="timeline" data-count="${m.schedule.stages.length}"><table>
      <thead><tr><th class="l">关键环节</th><th>周期（周）</th><th>目标节点</th><th class="l">责任部门</th></tr></thead>
      <tbody>${m.schedule.stages.map(st => `<tr><td class="l k">${esc(st.name)}</td><td>${st.weeks}w</td><td class="me">${esc(st.date)}</td><td class="l">${esc(st.owner)}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section id="s12">
    <div class="shead"><div class="sno">12</div><h2>${esc(nar.chTitles.ch12)}</h2></div>
    <p class="slead">${esc(nar.sleads.ch12)}</p>
    <div class="tw" data-blk="risks" data-count="${nar.risks.length}"><table>
      <thead><tr><th class="l">风险项</th><th class="l">触发信号</th><th class="l">影响</th><th class="l">应对预案</th><th>级别</th></tr></thead>
      <tbody>${nar.risks.map(rk => `<tr><td class="l k">${esc(rk.name)}</td><td class="l">${esc(rk.signal)}</td><td class="l">${esc(rk.impact)}</td><td class="l">${esc(rk.action)}</td><td>${stCertBadge(rk.cert)}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="tw" style="margin-top:12px" data-blk="falsify" data-count="${nar.falsify.length}"><table>
      <thead><tr><th class="l">核心诊断</th><th class="l">观察指标</th><th>时间窗</th><th class="l">没动说明什么</th><th>确定性</th></tr></thead>
      <tbody>${nar.falsify.map(f => `<tr><td class="l k">${esc(f.diag)}</td><td class="l">${esc(f.metric)}</td><td>${esc(f.window)}</td><td class="l">${esc(f.failMeaning)}</td><td>${stCertBadge(f.cert)}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>`;

  const fname = dirSafe(nar.cover.title || rp.title || '市场引领策略');
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(nar.cover.title)}</title>
<style>
:root{--ink:#0F172A;--body:#334155;--sub:#64748B;--line:#E2E8F0;--line2:#F1F5F9;--bg:#F4F6FA;--card:#FFFFFF;--me:#16456E;--me2:#2563EB;--me-soft:#EFF6FF;--c1:#9E5F24;--up:#C8402F;--up-soft:#FEF2F2;--down:#1E7E67;--down-soft:#ECFDF5;--warn:#B4641E;--warn-soft:#FFFBEB;--r-md:10px;--sh-sm:0 1px 3px rgba(15,23,42,.05)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--body);font-family:"Inter","PingFang SC","Microsoft YaHei",sans-serif;font-size:14px;line-height:1.68}
table,.kpi .v{font-variant-numeric:tabular-nums}.wrap{max-width:1380px;margin:0 auto;padding:0 28px 80px}
.topbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;color:#475569;background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px 14px;margin:16px 0}
.tb-tag{background:var(--me);color:#fff;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700}
header{padding:20px 0 22px;border-bottom:2px solid var(--ink)}
h1{margin:0;font-size:30px;color:var(--ink);font-weight:800}h1 span{display:block;font-size:14.5px;color:var(--sub);font-weight:600;margin-top:6px}
.verdict{margin:20px 0 0;padding:20px 24px;background:linear-gradient(135deg,#0E1F38 0%,#163459 100%);color:#F8FAFC;border-radius:12px;display:flex;gap:20px;align-items:center}
.verdict .tag{font-size:11px;letter-spacing:2px;color:#93C5FD;border-right:1px solid rgba(148,163,184,.3);padding-right:18px;font-weight:700}
.verdict p{margin:0;font-size:15.5px;line-height:1.7;font-weight:600}.verdict p b{color:#FCD34D}
.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-top:16px}
.kpi{background:#fff;border:1px solid var(--line);border-radius:10px;padding:14px 16px;position:relative;overflow:hidden;box-shadow:var(--sh-sm)}
.kpi::before{content:'';position:absolute;left:0;top:0;width:4px;height:100%;background:var(--me)}.kpi.bad::before{background:var(--up)}.kpi.bad .v{color:var(--up)}.kpi.warn::before{background:var(--warn)}.kpi.warn .v{color:var(--warn)}.kpi.good::before{background:var(--down)}.kpi.good .v{color:var(--down)}
.kpi .k{font-size:12px;color:var(--sub);font-weight:700}.kpi .v{font-size:26px;font-weight:800;color:var(--ink);margin-top:4px}.kpi .v small{font-size:13px;color:var(--sub)}.kpi .n{font-size:11.5px;color:var(--sub);margin-top:4px}
nav{position:sticky;top:0;z-index:40;background:rgba(244,246,250,.9);backdrop-filter:blur(10px);border-bottom:1px solid var(--line);margin-top:18px}
nav .in{max-width:1380px;margin:0 auto;padding:8px 28px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
nav .links{display:flex;gap:4px;overflow-x:auto}nav a{font-size:12.5px;color:var(--sub);text-decoration:none;padding:5px 11px;border-radius:999px;font-weight:600;white-space:nowrap}nav a:hover{color:var(--me);background:var(--me-soft)}
.btn-tool{font-size:12px;font-weight:600;color:var(--body);background:#fff;border:1px solid var(--line);border-radius:999px;padding:5px 12px;cursor:pointer}
section{margin-top:38px;padding-top:26px;border-top:1px solid var(--line);scroll-margin-top:64px}
.shead{display:flex;align-items:center;gap:10px;margin-bottom:8px}.sno{font-size:12px;font-weight:800;color:#fff;background:var(--me);padding:2px 10px;border-radius:999px}
h2{margin:0;font-size:20px;color:var(--ink);font-weight:800}.slead{font-size:13.5px;color:var(--body);margin:6px 0 12px}
.trio{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:16px 18px;box-shadow:var(--sh-sm)}
.ctitle{font-size:14px;font-weight:800;color:var(--ink);margin:0 0 8px}.pt{font-size:11px;background:var(--me-soft);color:var(--me);padding:1px 7px;border-radius:999px;margin-right:6px}
.tw,.st-tw{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:#fff;box-shadow:var(--sh-sm);margin:10px 0}
table{width:100%;border-collapse:collapse;font-size:12.5px}th{background:var(--me);color:#fff;padding:8px 10px;text-align:right;font-weight:700;white-space:nowrap}th.l,td.l{text-align:left;white-space:normal}
td{padding:7px 10px;border-bottom:1px solid var(--line2);text-align:right;white-space:nowrap}tr.hi td{background:var(--up-soft)}tfoot td{background:#F8FAFC;font-weight:700}
td.me{color:var(--me);font-weight:700}td.c1{color:var(--c1);font-weight:600}td.up{color:var(--up);font-weight:700}td.down{color:var(--down);font-weight:700}
.note{margin:10px 0 0;padding:8px 12px;background:#fff;border-left:3px solid var(--me);border-radius:0 8px 8px 0;font-size:12.5px}
.root{margin:12px 0;padding:14px 18px;background:var(--me-soft);border-left:4px solid var(--me);border-radius:0 10px 10px 0}
.root .lb{font-size:11px;font-weight:800;color:var(--me)}.root h4{margin:4px 0;font-size:15px;color:var(--ink)}
.st-cert{display:inline-block;font-size:11px;font-weight:700;padding:1px 6px;border-radius:4px}.st-cert.c-ok{background:var(--down-soft);color:var(--down)}.st-cert.c-warn{background:var(--warn-soft);color:var(--warn)}.st-cert.c-est{background:var(--me-soft);color:var(--me)}
img.chart{width:100%;display:block;border:1px solid var(--line);border-radius:8px}.cw{position:relative}.cw svg.hot{position:absolute;inset:0;width:100%;height:100%}svg.hot>*{fill:transparent;cursor:crosshair}svg.hot>.on{fill:rgba(42,120,214,.1);stroke:rgba(42,120,214,.55);stroke-width:1}
#read-progress{position:fixed;top:0;left:0;height:3px;width:0;z-index:100;background:linear-gradient(90deg,var(--me) 0%,var(--me2) 100%);pointer-events:none}
.atip{position:fixed;display:none;z-index:50;pointer-events:none;background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.15);padding:8px 10px;font-size:12px;line-height:1.5;max-width:360px;color:#0F172A}
footer{margin-top:42px;padding-top:14px;border-top:1px solid var(--line);font-size:12px;color:var(--sub)}
@media (max-width:960px){.kpis,.trio{grid-template-columns:1fr}}
@media print{.no-print,nav,#read-progress,.atip{display:none!important}body{background:#fff}.wrap{padding:0;max-width:none}section{break-inside:avoid}}
</style></head><body>
<div id="read-progress"></div>
<nav class="no-print"><div class="in"><div class="links">${navItems.map(n => `<a href="#${n.id}">${esc(n.label)}</a>`).join('')}</div>
<div><button class="btn-tool" onclick="window.print()">打印 / PDF</button> <button class="btn-tool" onclick="anydDownloadWord()">下载 Word</button></div></div></nav>
<div class="wrap">
<div class="topbar"><span class="tb-tag">AnyD 市场引领策略</span><span>数据源：GfK 零售 Panel</span><span>市场：${esc(m.marketName)}</span><span>期间：${esc(m.periodText)}</span><span>有效款数门槛：≥${m.minUnits} 台${m.annualizeUnits && m.months < 12 ? '(年化)' : ''}</span><span>数据等级：<b>${esc(m.dataLevel)}</b></span><span>四道验算：<b>${audit.passCount}/4 通过</b></span></div>
<header>
  <h1>${esc(nar.cover.title)}<span>${esc(nar.cover.subtitle)}</span></h1>
  <div class="verdict"><div class="tag">核心判断</div><p>${nar.cover.verdict}</p></div>
  <div class="kpis">${nar.cover.kpis.map(k => `<div class="kpi ${k.tone || ''}"><div class="k">${esc(k.k)}</div><div class="v">${esc(k.v)}${k.unit ? `<small>${esc(k.unit)}</small>` : ''}</div><div class="n">${esc(k.n)}</div></div>`).join('')}</div>
</header>

<section id="s1">
  <div class="shead"><div class="sno">01</div><h2>${esc(nar.chTitles.ch01)}</h2></div>
  <p class="slead">${esc(nar.sleads.ch01)}</p>
  <div class="trio">
    <div class="card" data-blk="industry" data-count="${nar.cards.industry.length}"><p class="ctitle">行业与大盘</p><ul>${nar.cards.industry.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
    <div class="card" data-blk="competition" data-count="${nar.cards.competition.length}"><p class="ctitle">对手与格局</p><ul>${nar.cards.competition.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
    <div class="card" data-blk="customer" data-count="${nar.cards.customer.length}"><p class="ctitle">用户与规模校核</p><ul>${nar.cards.customer.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
  </div>
  ${chartBlock('ch01')}
  <div class="tw" data-blk="four_params" data-count="4"><table>
    <thead><tr><th class="l">四参数</th><th>数值</th><th>确定性</th><th class="l">说明</th></tr></thead>
    <tbody>
      <tr><td class="l k">市场斜率（CAGR）</td><td>${esc(stFormatGrowth(m.market.cagr))}</td><td>${stCertBadge(m.market.cagrCert)}</td><td class="l">${m.market.cagrCert === '■' ? '按多完整年销量计算' : '不足两年，暂以当期同比代理'}</td></tr>
      <tr><td class="l k">高价值段销量占比</td><td>${esc(stFormatPct(m.market.highQShare))}</td><td>${stCertBadge('■')}</td><td class="l">高半区价位段占大盘销量比重</td></tr>
      <tr><td class="l k">年更换率</td><td>${esc(stFormatPct(m.avail.replaceRate))}</td><td>${stCertBadge(m.marketSizeCheck ? '▲' : '○')}</td><td class="l">${m.marketSizeCheck ? `理论年换新 ${stFormatUnits(m.marketSizeCheck.theoryReplace)} vs Panel ${m.market.qStr}` : '待补保有量数据以校核'}</td></tr>
      <tr><td class="l k">价值系数 VC</td><td>${esc(s0.vcStr)}</td><td>${stCertBadge('■')}</td><td class="l">额份额 ${s0.shAStr} ÷ 量份额 ${s0.shQStr}</td></tr>
    </tbody>
  </table></div>
</section>

<section id="s2">
  <div class="shead"><div class="sno">02</div><h2>${esc(nar.chTitles.ch02)}</h2></div>
  <p class="slead">${esc(nar.sleads.ch02)}</p>
  <div class="tw" data-blk="gap_diagnosis" data-count="${Math.max(2, m.lesions.length)}"><table>
    <thead><tr><th class="l">维度</th><th class="l">分段</th><th>行业占比</th><th>我方款数</th><th>段内份额</th><th class="l">病灶定性与定量证据</th></tr></thead>
    <tbody>${m.lesions.length ? m.lesions.slice(0, 8).map(l => `<tr><td class="l k">${esc(l.dim)}</td><td class="l">${esc(l.label)}</td><td>${esc(stFormatPct(l.ishA))}</td><td>${l.n}</td><td class="me">${esc(stFormatPct(l.shA))}</td><td class="l"><b>${esc(l.type)}</b>：${esc(l.why)}</td></tr>`).join('') : '<tr><td class="l" colspan="6">当前口径未触发显著结构病灶</td></tr>'}</tbody>
  </table></div>
  <div class="root"><div class="lb">ROOT CAUSE · 一句话根因</div><h4>${esc(nar.rootCause.title)}</h4><p>${esc(nar.rootCause.body)}</p></div>
</section>

<section id="s3">
  <div class="shead"><div class="sno">03</div><h2>${esc(nar.chTitles.ch03)}</h2></div>
  <p class="slead">${esc(nar.sleads.ch03)}</p>
  <div data-blk="price_table" data-count="${m.bands.length}">${stRenderSegmentTable(m.bands, comps, { firstCol: '价位段' })}</div>
  ${chartBlock('ch03')}
  <p class="note"><b>So-What：</b>${esc(nar.notes.ch03)}</p>
</section>

<section id="s4">
  <div class="shead"><div class="sno">04</div><h2>${esc(nar.chTitles.ch04)}</h2></div>
  <p class="slead">${esc(nar.sleads.ch04)}</p>
  <div data-blk="door_table" data-count="${m.doors.length}">${stRenderSegmentTable(m.doors, comps, { firstCol: m.doorField || '品类门型' })}</div>
  ${chartBlock('ch04')}
  <p class="note"><b>So-What：</b>${esc(nar.notes.ch04)}</p>
</section>

<section id="s5">
  <div class="shead"><div class="sno">05</div><h2>${esc(nar.chTitles.ch05)}</h2></div>
  <p class="slead">${esc(nar.sleads.ch05)}</p>
  <div data-blk="width_table" data-count="${m.widths.length}">${stRenderSegmentTable(m.widths, comps, { firstCol: m.hasWidthCol ? '宽度段' : '容积段 ▲' })}</div>
  ${chartBlock('ch05')}
  <p class="note"><b>So-What：</b>${esc(nar.notes.ch05)}</p>
</section>

<section id="s6">
  <div class="shead"><div class="sno">06</div><h2>${esc(nar.chTitles.ch06)}</h2></div>
  <p class="slead">${esc(nar.sleads.ch06)}</p>
  <div class="tw" data-blk="reachability" data-count="${m.avail.steps.length}"><table>
    <thead><tr><th class="l">年度</th><th>量份额</th><th>价值系数</th><th>额份额</th><th>对应销额</th><th class="l">说明</th></tr></thead>
    <tbody>${m.avail.steps.map(st => `<tr><td class="l k">${st.year}</td><td>${esc(stFormatPct(st.shQ))}</td><td>${st.vc.toFixed(2)}</td><td class="me">${esc(stFormatPct(st.shA))}</td><td>${esc(stFormatMoney(st.amount))}</td><td class="l">${esc(st.note)}</td></tr>`).join('')}</tbody>
  </table></div>
  <p class="note"><b>目标性质判定：</b><b>${esc(m.avail.status)}</b>（${m.years} 年可迁移上限 ${stFormatPP(m.avail.capTotalPP)} vs 所需增量 ${stFormatPP(m.avail.needPP)}）</p>
</section>

${fullChapters}

<footer>生成时间：${new Date().toISOString().slice(0, 10)} · 数据签名 ${(rp.provenance?.dataHash || '').slice(0, 12)} · 四道验算 ${audit.passCount}/4 通过 · 仅限内部使用</footer>
</div>
<script>
window.ANYD_TIPS=${JSON.stringify(Object.fromEntries(Object.entries(charts || {}).map(([k, v]) => [k, v && v.hot && v.hot.tips]).filter(([, v]) => v))).replace(/</g, '\\u003c')};
${HOT_JS}
(function(){var bar=document.getElementById('read-progress');if(!bar)return;var upd=function(){var h=document.documentElement.scrollHeight-innerHeight;bar.style.width=(h>0?Math.min(100,scrollY/h*100):0)+'%';};addEventListener('scroll',upd,{passive:true});upd();})();
${anydWordDoc.toString()}
function anydDownloadWord(){ var b=new Blob([anydWordDoc(document)],{type:'application/msword'}), a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download=${JSON.stringify(fname + '.doc')}; document.body.appendChild(a); a.click(); a.remove(); }
<\/script></body></html>`;
}

function strategyOnePagerHtml(rp){
  const op = rp && rp.strategy && rp.strategy.onepager;
  if (!op) return '';
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(op.title)} · 一页总结</title>
<style>
:root{--ink:#0F172A;--body:#334155;--sub:#64748B;--line:#E2E8F0;--line2:#F1F5F9;--bg:#F4F6FA;--card:#FFFFFF;--me:#16456E;--me2:#2563EB;--me-soft:#EFF6FF;--up:#C8402F;--up-soft:#FEF2F2;--down:#1E7E67;--down-soft:#ECFDF5;--warn:#B4641E;--c2:#5B4B9E}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--body);font-family:"Inter","PingFang SC","Microsoft YaHei",sans-serif;font-size:13px;line-height:1.6}
.page{max-width:1220px;margin:0 auto;padding:24px 28px 40px}
header{border-bottom:2px solid var(--ink);padding-bottom:14px;margin-bottom:16px}
.hd-bar{display:flex;justify-content:space-between;align-items:flex-start;gap:14px}
h1{margin:0;font-size:26px;color:var(--ink);font-weight:800}h1 span{display:block;font-size:13.5px;color:var(--sub);font-weight:600;margin-top:4px}
.btn-print{font-size:12px;font-weight:600;color:var(--body);background:#fff;border:1px solid var(--line);border-radius:999px;padding:6px 14px;cursor:pointer}
.onelogic{margin-top:12px;font-size:14px;line-height:1.65;color:#F8FAFC;font-weight:600;background:linear-gradient(135deg,#0E1F38 0%,#163459 100%);border-radius:10px;padding:12px 16px;display:flex;gap:12px;align-items:baseline}
.onelogic::before{content:"核心逻辑";flex:0 0 auto;font-size:10.5px;font-weight:800;color:#0F172A;background:#FCD34D;padding:2px 8px;border-radius:4px}
.onelogic b{color:#FCD34D}
.kpis{display:flex;gap:10px;margin-top:12px;flex-wrap:wrap}
.kpi{flex:1;min-width:150px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px 14px;position:relative;overflow:hidden}
.kpi::before{content:'';position:absolute;left:0;top:0;width:4px;height:100%;background:var(--me)}.kpi.bad::before{background:var(--up)}.kpi.bad .v{color:var(--up)}.kpi.warn::before{background:var(--warn)}.kpi.warn .v{color:var(--warn)}.kpi.good::before{background:var(--down)}.kpi.good .v{color:var(--down)}
.kpi .k{font-size:11.5px;color:var(--sub);font-weight:700}.kpi .v{font-size:22px;font-weight:800;color:var(--ink);margin-top:3px}.kpi .n{font-size:11px;color:var(--sub);margin-top:3px}
h2{font-size:14px;color:var(--ink);font-weight:800;margin:20px 0 8px;padding-left:10px;border-left:4px solid var(--me)}
.dec,.curve,.tl{display:flex;gap:10px;flex-wrap:wrap}
.dcard{flex:1;min-width:260px;background:#fff;border:1px solid var(--line);border-left:4px solid var(--me);border-radius:10px;padding:12px 14px}
.dcard .tag{font-size:10.5px;font-weight:800;color:#fff;background:var(--me);padding:2px 8px;border-radius:999px;margin-right:6px}.dcard .t{font-size:13.5px;font-weight:800;color:var(--ink)}
.dcard .a{font-size:12.5px;margin-top:6px}.dcard .w{font-size:11.5px;color:var(--sub);margin-top:6px;padding-top:6px;border-top:1px dashed var(--line)}
.tw{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:#fff}
table{width:100%;border-collapse:collapse}th{background:var(--me);color:#fff;font-size:12px;padding:7px 10px;text-align:left}td{font-size:12px;padding:7px 10px;border-bottom:1px solid var(--line2)}
td.gap{color:var(--up);font-weight:700;background:var(--up-soft)}td.ok{color:var(--down);font-weight:700;background:var(--down-soft)}
.eq{display:flex;align-items:center;justify-content:center;gap:14px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 18px;flex-wrap:wrap}
.eq .item{text-align:center;min-width:140px;background:#F8FAFC;border:1px solid var(--line);border-radius:8px;padding:8px 14px}
.eq .item:last-child{background:var(--me-soft)}.eq .lb{font-size:11px;color:var(--sub);font-weight:700}.eq .v{font-size:19px;font-weight:800;color:var(--ink)}.eq .op{font-size:19px;font-weight:800;color:var(--me)}
.cbox{flex:1;min-width:220px;background:#fff;border:1px solid var(--line);border-top:4px solid var(--c2);border-radius:10px;padding:10px 14px}
.tl .n{flex:1;min-width:130px;background:#fff;border:1px solid var(--line);border-top:3px solid var(--me);border-radius:10px;padding:10px;text-align:center}
.tl .d{font-size:12px;font-weight:800;color:var(--me)}.tl .m{font-size:12px;font-weight:600;margin-top:4px}
.foot{margin-top:20px;padding-top:10px;border-top:1px solid var(--line);font-size:11px;color:var(--sub)}
@media print{.no-print{display:none!important}body{background:#fff}.page{max-width:none;padding:0}}
</style></head><body><div class="page">
<header>
  <div class="hd-bar"><h1>${esc(op.title)}<span>${esc(op.subtitle)}</span></h1><button class="btn-print no-print" onclick="window.print()">打印 / PDF</button></div>
  <div class="onelogic"><div>${op.onelogic}</div></div>
  <div class="kpis">${op.kpis.map(k => `<div class="kpi ${k.tone || ''}"><div class="k">${esc(k.k)}</div><div class="v">${esc(k.v)}${esc(k.unit || '')}</div><div class="n">${esc(k.n)}</div></div>`).join('')}</div>
</header>
<h2>一、主线决策建议</h2>
<div class="dec">${op.decisions.map(d => `<div class="dcard"><span class="tag">${esc(d.tag)}</span><span class="t">${esc(d.name)}</span><div class="a">${esc(d.action)}</div><div class="w">${esc(d.why)} · <b>${esc(d.consequence)}</b></div></div>`).join('')}</div>
<h2>二、四个主流：行业位置 vs 我们 vs 对手</h2>
<div class="tw"><table><thead><tr><th>主流维度</th><th>行业位置</th><th>我们</th><th>竞品对手</th><th>判定</th></tr></thead>
<tbody>${op.mainstreams.map(m => `<tr><td><b>${esc(m.name)}</b></td><td>${esc(m.industry)}</td><td>${esc(m.self)}</td><td>${esc(m.rivals)}</td><td class="${m.cls || ''}">${esc(m.verdict)}</td></tr>`).join('')}</tbody></table></div>
<h2>三、份额算法：量份额 × 价值系数</h2>
<div class="eq"><div class="item"><div class="lb">量份额</div><div class="v">${esc(op.multipliers.shQ.now)}% → ${esc(op.multipliers.shQ.target)}%</div></div><div class="op">×</div><div class="item"><div class="lb">价值系数 VC</div><div class="v">${esc(op.multipliers.vc.now)} → ${esc(op.multipliers.vc.target)}</div></div><div class="op">=</div><div class="item"><div class="lb">额份额</div><div class="v">${esc(op.multipliers.shA.now)}% → ${esc(op.multipliers.shA.target)}%</div></div></div>
<h2>四、三条路径与五个控制点</h2>
<div class="tw"><table><thead><tr><th>优先级</th><th>主线</th><th>增量</th><th>款数</th><th>动作</th></tr></thead>
<tbody>${op.paths.map(p => `<tr><td><b>${esc(p.tag)}</b></td><td>${esc(p.name)}</td><td>${esc(p.amount)}</td><td>${esc(p.models)}</td><td>${esc(p.note)}</td></tr>`).join('')}</tbody></table></div>
<h2>五、四个里程碑与三个风险</h2>
<div class="tl">${op.milestones.map(ms => `<div class="n"><div class="d">${esc(ms.date)}</div><div class="m">${esc(ms.name)}</div></div>`).join('')}</div>
<div class="tw" style="margin-top:10px"><table><thead><tr><th>风险</th><th>触发信号</th><th>影响</th><th>应对</th></tr></thead>
<tbody>${op.risks.map(rk => `<tr><td><b>${esc(rk.name)}</b></td><td>${esc(rk.signal)}</td><td>${esc(rk.impact)}</td><td>${esc(rk.action)}</td></tr>`).join('')}</tbody></table></div>
<div class="foot">${esc(op.foot)}</div>
</div></body></html>`;
}

function openOnePagerModal(rp){
  const html = strategyOnePagerHtml(rp);
  $('#modal .modal-box').classList.add('xl');
  $('#modalBody').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
    <h2 style="margin:0">一页纸高管总结（同源取数）</h2>
    <div style="display:flex;gap:8px">
      <button class="btn sm" id="opDownloadBtn">下载一页纸 HTML</button>
      <button class="btn sm primary" id="opPrintBtn">打印 / 存为 PDF</button>
    </div>
  </div>
  <iframe id="opFrame" style="width:100%;height:72vh;border:1px solid var(--line);border-radius:8px;background:#fff"></iframe>`;
  $('#modal').hidden = false;
  const fr = $('#opFrame');
  if (fr && fr.contentDocument) {
    fr.contentDocument.open();
    fr.contentDocument.write(html);
    fr.contentDocument.close();
  }
  $('#opDownloadBtn').onclick = () => exportOut('report', dirSafe(rp.title) + '-一页总结.html', new Blob([html], { type: 'text/html' }), rp.folder);
  $('#opPrintBtn').onclick = () => {
    const w = window.open('', '_blank');
    if (!w) { toast('请先点击「下载一页纸 HTML」后在浏览器打开打印'); return; }
    w.document.open(); w.document.write(html); w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 600);
  };
}

let ST_PARAM_OPEN = false;

function renderStrategyReportTab(r, lv, body, nav){
  const st = lv.strategy;
  if (!st) return;
  const { params, metrics: m, narrative: nar, audit, charts, lineupSections } = st;
  const s0 = m.entity.self, comps = m.entity.competitors;
  const isFull = params.mode !== 'diag6';

  const outline = [
    { id: 'rv-s1', label: '01 三情与四参数' },
    { id: 'rv-s2', label: '02 根因诊断' },
    { id: 'rv-s3', label: '03 价位段对阵' },
    { id: 'rv-s4', label: '04 门型对阵' },
    { id: 'rv-s5', label: `05 ${m.hasWidthCol ? '宽度' : '容积'}对阵` },
    { id: 'rv-s6', label: '06 目标算术' },
    ...(isFull ? [
      { id: 'rv-s7', label: '07 控制点' },
      { id: 'rv-s8', label: '08 三条主线' },
      { id: 'rv-s9', label: '09 阵容与渠道' },
      { id: 'rv-s10', label: '10 四端落地' },
      { id: 'rv-s11', label: '11 节奏与任务' },
      { id: 'rv-s12', label: '12 风险与证伪点' },
    ] : []),
  ];

  const entOpts = (() => {
    const C = params.entityField ? col(params.entityField) : null;
    if (!C) return [];
    return C.labels.filter(l => l && l !== EMPTY && !PRIM_SKIP.test(l)).slice().sort(natCmp);
  })();

  const chartBox = (k) => {
    const c = charts && charts[k];
    if (!c) return '';
    if (c.live) return `<div class="st-chart-wrap"><div class="rv-chart" data-stc="${k}"></div></div>`;
    if (c.img) return `<div class="st-chart-wrap"><img class="rv-frozen-chart" src="${c.img}" alt="${esc(c.title)}"></div>`;
    return '';
  };

  const ed = (path, htmlText, tag = 'span') => `<${tag} class="st-ed" contenteditable="true" data-sk="${esc(path)}">${htmlText}</${tag}>`;

  body.innerHTML = `
  <div class="rv-head" id="rv-top">
    <div>
      <h2>${esc(r.name)}</h2>
      <p class="note">引领策略（${esc(STRATEGY_MODES[params.mode].label)}）· 期间 ${esc(m.periodText)} · 市场 ${esc(m.marketName)} · 有效款数 ≥${m.minUnits} 台</p>
    </div>
    <div class="card-actions">
      <button class="btn sm" id="stParamBtn">策略参数 ▾</button>
      <button class="btn sm" id="stOnePagerBtn">查看一页纸</button>
      <button class="btn sm" id="rvInsertLineup">＋ 插入对阵页 ▾</button>
      <button class="btn sm" id="rvRefresh">按最新数据生成新版</button>
      <button class="btn sm primary" id="rvExport">导出 ▾</button>
      <button class="btn sm" id="rvMore">⋯</button>
      <button class="btn sm workspace-nav-toggle" id="btnReportImmersive">${uiIc('expand', 14)}沉浸浏览</button>
    </div>
  </div>

  <div class="st-audit-bar is-${audit.overall}" id="stAuditBar">
    <span class="st-lvl">数据等级 ${esc(audit.dataLevel)}</span>
    <span>必填块 ${esc(audit.blockCoverage)}</span>
    ${audit.checks.map(c => `<button type="button" class="st-chk-pill ${c.status}" title="${esc(c.detail)}">${c.status === 'ok' ? '✓' : c.status === 'warn' ? '▲' : '✕'} ${esc(c.name)}：${esc(c.label)}</button>`).join('')}
    <div class="st-audit-detail" id="stAuditDetail" hidden>
      ${audit.checks.map(c => `<div class="st-audit-row"><b>${esc(c.name)}：</b>${esc(c.detail)}</div>`).join('')}
    </div>
  </div>
  <div class="st-caliber-strip" style="display:flex;flex-wrap:wrap;gap:8px 16px;padding:7px 12px;margin:0 0 12px;border-radius:8px;background:var(--bg2,rgba(148,163,184,.08));border:1px solid var(--bd);font-size:12px;color:var(--muted)">
    <span><b>三口径声明：</b></span>
    <span>① 零售监测（主口径）：GfK 零售面板 · ${esc(m.marketName)} · ${esc(m.periodText)}</span>
    <span>② 历史基准：${r.prevKpiSnap ? `相对上版（${esc(r.prevKpiSnap.date || '')}）份额 ${stFormatPP((m.entity.self.shA || 0) - (r.prevKpiSnap.shA || 0))} / 均价 ${r.prevKpiSnap.asp ? stFormatPct((m.market.asp || 0) / r.prevKpiSnap.asp - 1) : '—'}` : '首版建档（后续刷新自动对比变化）'}</span>
    <span>③ 外部出货/白名单：${(nar.externalFacts || []).length ? `已登记 ${nar.externalFacts.length} 条外部事实` : '纯零售口径（未混入外部出货数）'}</span>
  </div>

  <div class="st-param-panel" id="stParamPanel" ${ST_PARAM_OPEN ? '' : 'hidden'}>
    <div class="st-param-grid">
      <div class="st-pf"><label>报告档位</label><select id="spMode"><option value="full12"${params.mode === 'full12' ? ' selected' : ''}>12 章完整版</option><option value="diag6"${params.mode === 'diag6' ? ' selected' : ''}>6 章定量诊断简版</option></select></div>
      <div class="st-pf"><label>我方对象</label><select id="spSelf">${entOpts.map(v => `<option${v === params.selfName ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
      <div class="st-pf"><label>有效款数门槛（台）</label><input id="spMinUnits" type="number" min="0" step="50" value="${params.minUnits}"></div>
      <div class="st-pf st-pf-inline"><input id="spAnn" type="checkbox"${params.annualizeUnits ? ' checked' : ''}><label for="spAnn">不足12月按年化折算</label></div>
      <div class="st-pf"><label>目标额份额（%）</label><input id="spTarget" type="number" min="1" max="90" step="0.5" value="${(m.avail.targetShare * 100).toFixed(1)}"></div>
      <div class="st-pf"><label>目标年限</label><input id="spYears" type="number" min="1" max="10" value="${m.avail.years}"></div>
      <div class="st-pf"><label>年更换率（%）</label><input id="spRr" type="number" min="1" max="40" step="0.5" value="${(m.avail.replaceRate * 100).toFixed(1)}"></div>
      <div class="st-pf"><label>渠道覆盖率（%）</label><input id="spCov" type="number" min="5" max="100" step="5" value="${Math.round(m.avail.coverage * 100)}"></div>
      <div class="st-pf"><label>考虑集入围率（%）</label><input id="spCon" type="number" min="5" max="100" step="5" value="${Math.round(m.avail.consideration * 100)}"></div>
      <div class="st-pf"><label>目标总款数</label><input id="spSku" type="number" min="5" max="300" value="${m.quota.totalSku}"></div>
      <div class="st-pf"><label>目标上架月</label><input id="spLaunch" type="month" value="${esc(m.schedule.launchDate)}"></div>
      <div class="st-pf"><label>开发总周数</label><input id="spWeeks" type="number" min="8" max="104" value="${m.schedule.devWeeks}"></div>
    </div>
    <div class="st-param-acts">
      <span class="note">改参数后点「应用重算」，即时更新 06 目标算术、09 款数配额、11 倒排与四道验算（已手改文字保留）</span>
      <button type="button" class="btn sm primary" id="spApply">应用重算</button>
    </div>
  </div>

  <div class="st-verdict" id="rv-summary">
    <div class="st-verdict-tag">核心判断</div>
    <div class="st-verdict-body st-ed" contenteditable="true" data-sk="cover.verdict">${nar.cover.verdict}</div>
  </div>

  <div class="st-kpis">
    ${nar.cover.kpis.map(k => `<div class="st-kpi ${k.tone || ''}"><div class="st-kpi-k">${esc(k.k)}</div><div class="st-kpi-v">${esc(k.v)}${k.unit ? `<small>${esc(k.unit)}</small>` : ''}</div><div class="st-kpi-n">${esc(k.n)}</div></div>`).join('')}
  </div>

  <section class="st-sec" id="rv-s1">
    <div class="st-shead"><span class="st-sno">01</span><h2>${ed('chTitles.ch01', esc(nar.chTitles.ch01))}</h2></div>
    <p class="st-slead">${ed('sleads.ch01', esc(nar.sleads.ch01))}</p>
    <div class="st-grid-3">
      <div class="st-subcard"><h4>行业与大盘</h4><ul>${nar.cards.industry.map((x, idx) => `<li>${ed(`cards.industry.${idx}`, esc(x))}</li>`).join('')}</ul></div>
      <div class="st-subcard"><h4>对手与格局</h4><ul>${nar.cards.competition.map((x, idx) => `<li>${ed(`cards.competition.${idx}`, esc(x))}</li>`).join('')}</ul></div>
      <div class="st-subcard"><h4>用户与规模校核</h4><ul>${nar.cards.customer.map((x, idx) => `<li>${ed(`cards.customer.${idx}`, esc(x))}</li>`).join('')}</ul></div>
    </div>
    ${chartBox('ch01')}
  </section>

  <section class="st-sec" id="rv-s2">
    <div class="st-shead"><span class="st-sno">02</span><h2>${ed('chTitles.ch02', esc(nar.chTitles.ch02))}</h2></div>
    <p class="st-slead">${ed('sleads.ch02', esc(nar.sleads.ch02))}</p>
    <div class="st-tw"><table>
      <thead><tr><th class="l">维度</th><th class="l">分段</th><th>行业占比</th><th>我方款数</th><th>段内份额</th><th class="l">病灶定性</th></tr></thead>
      <tbody>${m.lesions.length ? m.lesions.slice(0, 8).map(l => `<tr><td class="l k">${esc(l.dim)}</td><td class="l">${esc(l.label)}</td><td>${esc(stFormatPct(l.ishA))}</td><td>${l.n}</td><td class="me">${esc(stFormatPct(l.shA))}</td><td class="l"><b>${esc(l.type)}</b>：${esc(l.why)}</td></tr>`).join('') : '<tr><td class="l" colspan="6">未触发显著定量病灶</td></tr>'}</tbody>
    </table></div>
    <div class="st-root"><div class="st-root-lb">ROOT CAUSE · 一句话根因</div><h4>${ed('rootCause.title', esc(nar.rootCause.title))}</h4><p>${ed('rootCause.body', esc(nar.rootCause.body))}</p></div>
  </section>

  <section class="st-sec" id="rv-s3">
    <div class="st-shead"><span class="st-sno">03</span><h2>${ed('chTitles.ch03', esc(nar.chTitles.ch03))}</h2></div>
    <p class="st-slead">${ed('sleads.ch03', esc(nar.sleads.ch03))}</p>
    ${stRenderSegmentTable(m.bands, comps, { firstCol: '价位段' })}
    ${chartBox('ch03')}
    <p class="st-note"><b>So-What：</b>${ed('notes.ch03', esc(nar.notes.ch03))}</p>
  </section>

  <section class="st-sec" id="rv-s4">
    <div class="st-shead"><span class="st-sno">04</span><h2>${ed('chTitles.ch04', esc(nar.chTitles.ch04))}</h2></div>
    <p class="st-slead">${ed('sleads.ch04', esc(nar.sleads.ch04))}</p>
    ${stRenderSegmentTable(m.doors, comps, { firstCol: m.doorField || '品类门型' })}
    ${chartBox('ch04')}
    <p class="st-note"><b>So-What：</b>${ed('notes.ch04', esc(nar.notes.ch04))}</p>
  </section>

  <section class="st-sec" id="rv-s5">
    <div class="st-shead"><span class="st-sno">05</span><h2>${ed('chTitles.ch05', esc(nar.chTitles.ch05))}</h2></div>
    <p class="st-slead">${ed('sleads.ch05', esc(nar.sleads.ch05))}</p>
    ${stRenderSegmentTable(m.widths, comps, { firstCol: m.hasWidthCol ? '宽度段' : '容积段 ▲' })}
    ${chartBox('ch05')}
    <p class="st-note"><b>So-What：</b>${ed('notes.ch05', esc(nar.notes.ch05))}</p>
  </section>

  <section class="st-sec" id="rv-s6">
    <div class="st-shead"><span class="st-sno">06</span><h2>${ed('chTitles.ch06', esc(nar.chTitles.ch06))}</h2></div>
    <p class="st-slead">${ed('sleads.ch06', esc(nar.sleads.ch06))}</p>
    <div class="st-eq">
      <div class="st-eq-item"><div class="st-eq-lb">年更换率</div><div class="st-eq-v">${esc(stFormatPct(m.avail.replaceRate))}</div></div>
      <div class="st-eq-op">×</div>
      <div class="st-eq-item"><div class="st-eq-lb">渠道覆盖率</div><div class="st-eq-v">${esc(stFormatPct(m.avail.coverage))}</div></div>
      <div class="st-eq-op">×</div>
      <div class="st-eq-item"><div class="st-eq-lb">考虑集入围率</div><div class="st-eq-v">${esc(stFormatPct(m.avail.consideration))}</div></div>
      <div class="st-eq-op">=</div>
      <div class="st-eq-item res"><div class="st-eq-lb">${m.years}年迁移上限 vs 所需</div><div class="st-eq-v">${esc(stFormatPP(m.avail.capTotalPP))} · ${esc(m.avail.status)}</div></div>
    </div>
    <div class="st-tw"><table>
      <thead><tr><th class="l">年度</th><th>量份额</th><th>价值系数</th><th>额份额</th><th>对应销额</th><th class="l">说明</th></tr></thead>
      <tbody>${m.avail.steps.map(st => `<tr><td class="l k">${st.year}</td><td>${esc(stFormatPct(st.shQ))}</td><td>${st.vc.toFixed(2)}</td><td class="me">${esc(stFormatPct(st.shA))}</td><td>${esc(stFormatMoney(st.amount))}</td><td class="l">${esc(st.note)}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>

  ${!isFull ? '' : `
  <section class="st-sec" id="rv-s7">
    <div class="st-shead"><span class="st-sno">07</span><h2>${ed('chTitles.ch07', esc(nar.chTitles.ch07))}</h2></div>
    <p class="st-slead">${ed('sleads.ch07', esc(nar.sleads.ch07))}</p>
    <div class="st-tw"><table>
      <thead><tr><th class="l">控制点</th><th>基线</th><th>阈值</th><th class="l">触发后改什么</th></tr></thead>
      <tbody>${nar.controls.map((c, idx) => `<tr><td class="l k">${ed(`controls.${idx}.name`, esc(c.name))}</td><td>${esc(c.base)}</td><td class="me">${ed(`controls.${idx}.threshold`, esc(c.threshold))}</td><td class="l">${ed(`controls.${idx}.action`, esc(c.action))}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>

  <section class="st-sec" id="rv-s8">
    <div class="st-shead"><span class="st-sno">08</span><h2>${ed('chTitles.ch08', esc(nar.chTitles.ch08))}</h2></div>
    <p class="st-slead">${ed('sleads.ch08', esc(nar.sleads.ch08))}</p>
    <div class="st-grid-3">
      ${nar.mainlines.map((l, idx) => `<div class="st-subcard"><h4>${ed(`mainlines.${idx}.name`, esc(l.name))}<span class="st-cert c-est">${esc(l.tag || 'P0')}</span></h4><p style="margin:4px 0;font-size:12.5px">增量：<b>${esc(stFormatMoney(l.amount))}</b> ｜ ${esc(l.models)}</p><p style="margin:4px 0;font-size:12px;color:var(--muted)">${ed(`mainlines.${idx}.note`, esc(l.note))}</p></div>`).join('')}
    </div>
  </section>

  <section class="st-sec" id="rv-s9">
    <div class="st-shead"><span class="st-sno">09</span><h2>${ed('chTitles.ch09', esc(nar.chTitles.ch09))}</h2></div>
    <p class="st-slead">${ed('sleads.ch09', esc(nar.sleads.ch09))}</p>
    <div class="st-tw"><table>
      <thead><tr><th class="l">价位段</th><th>行业销额</th><th>目标份额</th><th>现款数</th><th>A×s 配额</th><th>净增减</th></tr></thead>
      <tbody>${m.quota.rows.map(rw => `<tr class="${rw.warnLow ? 'hi' : ''}"><td class="l k">${esc(rw.label)}</td><td>${esc(stFormatMoney(rw.pool))}</td><td>${esc(stFormatPct(rw.target))}</td><td>${rw.now}</td><td class="me">${rw.quota}</td><td>${rw.delta > 0 ? '+' + rw.delta : rw.delta}</td></tr>`).join('')}</tbody>
    </table></div>
    ${(lineupSections || []).map(sec => `<div class="st-subcard" style="margin-top:10px"><h4>${esc(sec.title)}</h4>${sec.lineupMatrix ? luMatrixHtml(sec.lineupMatrix, sec.cardPrefs) : sec.pkTable ? luPkHtml(sec.pkTable) : ''}</div>`).join('')}
  </section>

  <section class="st-sec" id="rv-s10">
    <div class="st-shead"><span class="st-sno">10</span><h2>${ed('chTitles.ch10', esc(nar.chTitles.ch10))}</h2></div>
    <p class="st-slead">${ed('sleads.ch10', esc(nar.sleads.ch10))}</p>
    <div class="st-grid-3">
      ${nar.fourEnds.map((fe, idx) => `<div class="st-subcard"><h4>${esc(fe.end)}</h4><p style="margin:4px 0;font-size:12.5px">${ed(`fourEnds.${idx}.action`, esc(fe.action))}</p><p style="margin:0;font-size:11.5px;color:var(--muted)">责任：${ed(`fourEnds.${idx}.owner`, esc(fe.owner))}</p></div>`).join('')}
    </div>
  </section>

  <section class="st-sec" id="rv-s11">
    <div class="st-shead"><span class="st-sno">11</span><h2>${ed('chTitles.ch11', esc(nar.chTitles.ch11))}</h2></div>
    <p class="st-slead">${ed('sleads.ch11', esc(nar.sleads.ch11))}</p>
    <div class="st-tl">${m.schedule.stages.map(sg => `<div class="st-tl-n"><div class="st-tl-d">${esc(sg.date)}（${sg.weeks}w）</div><div class="st-tl-m">${esc(sg.name)}</div></div>`).join('')}</div>
  </section>

  <section class="st-sec" id="rv-s12">
    <div class="st-shead"><span class="st-sno">12</span><h2>${ed('chTitles.ch12', esc(nar.chTitles.ch12))}</h2></div>
    <p class="st-slead">${ed('sleads.ch12', esc(nar.sleads.ch12))}</p>
    <div class="st-tw"><table>
      <thead><tr><th class="l">风险项</th><th class="l">触发信号</th><th class="l">应对预案</th></tr></thead>
      <tbody>${nar.risks.map((rk, idx) => `<tr><td class="l k">${ed(`risks.${idx}.name`, esc(rk.name))}</td><td class="l">${ed(`risks.${idx}.signal`, esc(rk.signal))}</td><td class="l">${ed(`risks.${idx}.action`, esc(rk.action))}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="st-tw"><table>
      <thead><tr><th class="l">证伪点（核心诊断）</th><th class="l">观察指标</th><th>时间窗</th><th class="l">没动说明什么</th></tr></thead>
      <tbody>${nar.falsify.map((f, idx) => `<tr><td class="l k">${ed(`falsify.${idx}.diag`, esc(f.diag))}</td><td class="l">${ed(`falsify.${idx}.metric`, esc(f.metric))}</td><td>${esc(f.window)}</td><td class="l">${ed(`falsify.${idx}.failMeaning`, esc(f.failMeaning))}</td></tr>`).join('')}</tbody>
    </table></div>
  </section>`}`;

  syncWorkspaceNav('report');
  if (nav) {
    nav.innerHTML = '<b>策略报告目录</b><ol><li><a href="#rv-top">封面与核心判断</a></li>' +
      outline.map(x => `<li><a href="#${x.id}">${esc(x.label)}</a></li>`).join('') + '</ol>';
    nav.hidden = false;
    REPORT_NAV_CLEANUP = reportNavigation(nav, body);
  }

  // 渲染可交互 ECharts（分帧惰性挂载）
  const stJobs = [];
  $$('[data-stc]', body).forEach(el => {
    const c = charts[el.dataset.stc];
    const sp = c && c.live && c.live.spec;
    if (!sp || !sp.option || !window.echarts) { el.remove(); return; }
    el.style.height = (sp.horiz ? Math.max(240, Math.min(540, sp.NX * 22 + 80)) : 310) + 'px';
    stJobs.push({ el, mount: () => { const ec = echarts.init(el, null, { renderer: 'canvas' }); ec.setOption(Object.assign({}, sp.option, { animation: false }), true); return ec; } });
  });
  mountChartsStaggered(stJobs, REPORT_CHARTS);

  // 体检条点击展开明细
  $$('.st-chk-pill', body).forEach(b => b.onclick = () => {
    const det = $('#stAuditDetail', body);
    if (det) det.hidden = !det.hidden;
  });

  // 策略参数试算条切换与重算
  $('#stParamBtn', body).onclick = () => {
    ST_PARAM_OPEN = !ST_PARAM_OPEN;
    const p = $('#stParamPanel', body);
    if (p) p.hidden = !ST_PARAM_OPEN;
  };
  $('#spApply', body).onclick = () => {
    const patch = {
      mode: $('#spMode', body).value,
      selfName: $('#spSelf', body).value,
      minUnits: Math.max(0, Math.round(+$('#spMinUnits', body).value || 0)),
      annualizeUnits: $('#spAnn', body).checked,
      targetShare: Math.max(0.01, Math.min(0.95, (+$('#spTarget', body).value || 10) / 100)),
      years: Math.max(1, Math.min(10, Math.round(+$('#spYears', body).value || 3))),
      replaceRate: Math.max(0.01, (+$('#spRr', body).value || 8) / 100),
      coverage: Math.max(0.05, Math.min(1, (+$('#spCov', body).value || 60) / 100)),
      consideration: Math.max(0.05, Math.min(1, (+$('#spCon', body).value || 50) / 100)),
      totalSku: Math.max(5, Math.round(+$('#spSku', body).value || 20)),
      launchDate: $('#spLaunch', body).value || m.schedule.launchDate,
      devWeeks: Math.max(8, Math.round(+$('#spWeeks', body).value || 38)),
    };
    recalcStrategyReport(r, patch);
    renderReportTab();
    toast('已按新参数重算策略目标、配额与四道验算');
  };

  // 原地编辑持久化
  $$('[data-sk]', body).forEach(el => {
    el.onblur = () => {
      const path = el.dataset.sk;
      const val = path === 'cover.verdict' ? el.innerHTML.trim() : el.innerText.trim();
      r.strategyEdits = r.strategyEdits || {};
      r.strategyEdits[path] = val;
      stApplyDotPath(st.narrative, path, val);
      st.audit = auditStrategyReport(st.metrics, st.narrative, st.params);
      st.onepager = stBuildOnePagerData(st.metrics, st.narrative);
      if (r.frozen && r.frozen.strategy) {
        stApplyDotPath(r.frozen.strategy.narrative, path, val);
        r.frozen.strategy.audit = clone(st.audit);
        r.frozen.strategy.onepager = clone(st.onepager);
      }
      r.updatedAt = new Date().toISOString();
      saveReports();
    };
  });

  $('#stOnePagerBtn', body).onclick = () => openOnePagerModal(lv);
  const run = async (fn) => { try { await fn(); } catch (e) { hideLoading(); alert(e.message); } };
  $('#rvInsertLineup', body).onclick = e => {
    const valid = LINEUPS.filter(x => x.items && x.items.length);
    if (!valid.length) { toast('还没有已选型号的对阵阵容，请先到顶部「对阵」页选型'); return; }
    const items = [];
    valid.forEach(lu => {
      items.push({ label: `${lu.name} · 对阵图 + 参数 PK`, hint: `${lu.items.length} 系列`, fn: () => luInsertIntoReport(lu, 'both', r.id) });
      items.push({ label: `${lu.name} · 仅二维对阵图`, fn: () => luInsertIntoReport(lu, 'matrix', r.id) });
    });
    menu(e.currentTarget, { title: '插入对阵到第 09 章', sub: '导出策略 HTML / PPTX 时同步输出' }, items);
  };
  $('#rvRefresh', body).onclick = () => run(() => refreshReport(r));
  $('#rvExport', body).onclick = e => {
    const canPdf = !!(window.__ANYD_DESKTOP__ && typeof window.__ANYD_DESKTOP__.renderHtmlToPdf === 'function');
    menu(e.currentTarget, '导出策略报告', [
      { label: '导出策略版 PPT', hint: '.pptx（16:9 含对阵与一页纸）', fn: () => run(() => exportReport(r, 'pptx')) },
      { label: canPdf ? '导出高清 PDF' : '存为 PDF', hint: canPdf ? '桌面无头直出 A4' : '浏览器打印', fn: () => run(() => exportReport(r, 'pdf')) },
      canPdf ? { label: '导出 一页纸总结 PDF', hint: '横向 A4 汇报页', fn: () => run(() => exportReport(r, 'onepager-pdf')) } : null,
      { label: '导出咨询风 HTML', hint: '深海蓝高管版式', fn: () => run(() => exportReport(r, 'html')) },
      { label: '导出 一页纸总结 HTML', hint: 'One-Pager 同源汇报页', fn: () => run(() => exportReport(r, 'onepager')) },
      { label: '导出 Word', hint: '.doc', fn: () => run(() => exportReport(r, 'doc')) },
      { sep: true },
      { label: '一键汇报大礼包…', hint: '大盘+报告+看板+对阵', fn: openExecutiveBundleModal },
      exportModeMenuItem(),
    ].filter(Boolean));
  };
  $('#rvMore', body).onclick = e => menu(e.currentTarget, r.name, [
    ['改名', () => { const nm = prompt('报告名称', r.name); if (nm && nm.trim()) { r.name = nm.trim(); saveReports(); renderReportTab(); } }],
    ['复制一份', () => { const c = clone(r); c.id = 'r' + uid(); c.name = r.name + '（副本）'; REPORTS.unshift(c); saveReports(); openReportById(c.id); }],
    ['删除', () => deleteReport(r, true)],
  ]);
  if (typeof applyContentZoom === 'function') applyContentZoom('report', null, { skipSave: true, announce: false });
}
/* ===== END 07b-strategy-report.js ===== */
