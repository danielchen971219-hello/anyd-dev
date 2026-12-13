/* src/lineup.js */
/* AnyD 多维数据分析工作台 · 产品阵容与竞品对阵核心引擎（纯逻辑，零 DOM 依赖，可独立单测）
   复刻 Beko/HX 经典 16:9 价格矩阵形态：
   - 纵轴：价位段（高价在上、低价在下；支持标准 11 档、入门加密 10 档、沿用口径价位段）
   - 横轴：自由式/嵌入式×大类（双层表头阵容图）、细分类、集团对阵、品牌对阵
   - 支持一键每格初选 Top 1/2、手动选型、手动合并同平台系列（自动重算加权均价与后缀缩写）、列覆盖率与「量额双首」徽章 */
(function(root){
'use strict';

const YES = v => /^(YES|Y|SI|SÍ|1|TRUE)$/i.test(String(v == null ? '' : v).trim());
const NO  = v => /^(NO|N|0|FALSE)$/i.test(String(v == null ? '' : v).trim());

/* 价位段预设：从高到低排列，区间语义 lo < asp <= hi（null 表示无界） */
const PRICE_LADDERS = {
  standard: {
    id: 'standard',
    name: '标准阵容（11 档）',
    bands: [
      {id: 'gt1500',   label: '>€1,500',      lo: 1500, hi: null},
      {id: '1000_1500',label: '€1,000–1,500', lo: 1000, hi: 1500},
      {id: '800_1000', label: '€800–1,000',   lo: 800,  hi: 1000},
      {id: '700_800',  label: '€700–800',     lo: 700,  hi: 800},
      {id: '650_700',  label: '€650–700',     lo: 650,  hi: 700},
      {id: '500_650',  label: '€500–650',     lo: 500,  hi: 650},
      {id: '450_500',  label: '€450–500',     lo: 450,  hi: 500},
      {id: '400_450',  label: '€400–450',     lo: 400,  hi: 450},
      {id: '350_400',  label: '€350–400',     lo: 350,  hi: 400},
      {id: '250_350',  label: '€250–350',     lo: 250,  hi: 350},
      {id: 'le250',    label: '≤€250',        lo: null, hi: 250},
    ],
  },
  entry: {
    id: 'entry',
    name: '直冷 / 入门加密（10 档）',
    bands: [
      {id: 'gt850',   label: '>€850',    lo: 850,  hi: null},
      {id: '650_850', label: '€650–850', lo: 650,  hi: 850},
      {id: '500_650', label: '€500–650', lo: 500,  hi: 650},
      {id: '400_500', label: '€400–500', lo: 400,  hi: 500},
      {id: '350_400', label: '€350–400', lo: 350,  hi: 400},
      {id: '300_350', label: '€300–350', lo: 300,  hi: 350},
      {id: '250_300', label: '€250–300', lo: 250,  hi: 300},
      {id: '200_250', label: '€200–250', lo: 200,  hi: 250},
      {id: '150_200', label: '€150–200', lo: 150,  hi: 200},
      {id: 'le150',   label: '≤€150',    lo: null, hi: 150},
    ],
  },
};

const fmtEurInt = n => Math.round(n).toLocaleString('en-US');

function parsePriceEdges(input){
  const arr = Array.isArray(input) ? input : String(input || '').split(/[,，;\s/|、]+/);
  const nums = [];
  for(const raw of arr){
    if(raw == null || String(raw).trim() === '') continue;
    const n = Number(String(raw).replace(/[€$£¥,\s]/g, ''));
    if(Number.isFinite(n) && n > 0) nums.push(Math.round(n * 100) / 100);
  }
  return [...new Set(nums)].sort((a, b) => a - b).slice(0, 40);
}

function bandsFromEdges(edges){
  const clean = parsePriceEdges(edges);
  if(!clean.length) return PRICE_LADDERS.standard.bands;
  const asc = [];
  for(let i = 0; i <= clean.length; i++){
    const lo = i === 0 ? null : clean[i - 1];
    const hi = i === clean.length ? null : clean[i];
    const label = lo == null ? `≤€${fmtEurInt(hi)}` : hi == null ? `>€${fmtEurInt(lo)}` : `€${fmtEurInt(lo)}–${fmtEurInt(hi)}`;
    asc.push({id: `ed_${i}`, label, lo, hi});
  }
  return asc.reverse(); // 高价在上、低价在下
}

function edgesFromBands(bands){
  const s = new Set();
  for(const b of (bands || [])){
    if(b.lo != null && Number.isFinite(+b.lo)) s.add(+b.lo);
    if(b.hi != null && Number.isFinite(+b.hi)) s.add(+b.hi);
  }
  return [...s].sort((a, b) => a - b);
}

function bandsFromStep(spec, rows){
  const step = Math.max(10, Math.min(5000, Number(spec && spec.step) || 100));
  const userMin = spec && spec.min != null && spec.min !== '' && Number.isFinite(+spec.min) && +spec.min > 0 ? +spec.min : null;
  const userMax = spec && spec.max != null && spec.max !== '' && Number.isFinite(+spec.max) && +spec.max > 0 ? +spec.max : null;
  const asps = (rows || []).map(r => Number(r && r.asp)).filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b);

  let eLo = userMin;
  let eHi = userMax;
  if(eLo == null){
    if(asps.length){
      const p05 = asps[Math.floor(asps.length * 0.05)];
      eLo = Math.max(step, Math.ceil(p05 / step) * step);
    }else{
      eLo = Math.max(step, 200);
    }
  }
  if(eHi == null){
    if(asps.length){
      const maxA = asps[asps.length - 1];
      const p95 = asps[Math.min(asps.length - 1, Math.floor(asps.length * 0.95))];
      let hi = Math.floor(maxA / step) * step;
      if(hi <= eLo) hi = eLo + step;
      if((hi - eLo) / step > 14) hi = Math.max(eLo + step, Math.ceil(p95 / step) * step);
      if((hi - eLo) / step > 16) hi = eLo + 16 * step;
      eHi = hi;
    }else{
      eHi = eLo + step * 8;
    }
  }
  if(eHi < eLo){ const t = eLo; eLo = eHi; eHi = t; }
  const edges = [];
  const maxCount = userMax != null ? 32 : 18;
  for(let v = eLo; v <= eHi + 1e-6 && edges.length < maxCount; v = Math.round((v + step) * 100) / 100){
    edges.push(v);
  }
  if(!edges.length) edges.push(eLo);
  return bandsFromEdges(edges);
}

function bandsFromRuleset(priceBands){
  if(!priceBands || !Array.isArray(priceBands.edges) || !priceBands.edges.length) return PRICE_LADDERS.standard.bands;
  const edges = priceBands.edges.map(Number);
  const labels = (priceBands.labels || []).map(String);
  const asc = [];
  for(let i = 0; i <= edges.length; i++){
    const lo = i === 0 ? null : edges[i - 1];
    const hi = i === edges.length ? null : edges[i];
    const label = labels[i] || (lo == null ? `≤€${fmtEurInt(hi)}` : hi == null ? `>€${fmtEurInt(lo)}` : `€${fmtEurInt(lo)}–${fmtEurInt(hi)}`);
    asc.push({id: `rs_${i}`, label, lo, hi});
  }
  return asc.reverse(); // 高价在上、低价在下
}

function getPriceBands(ladderSpec, rulesetBands, rowsForAuto){
  if(ladderSpec && typeof ladderSpec === 'object'){
    if(ladderSpec.mode === 'custom'){
      const edges = parsePriceEdges(ladderSpec.edges);
      return edges.length ? bandsFromEdges(edges) : bandsFromStep({step: 100}, rowsForAuto);
    }
    if(ladderSpec.mode === 'step') return bandsFromStep(ladderSpec, rowsForAuto);
    if(ladderSpec.mode === 'ruleset') return bandsFromRuleset(rulesetBands);
    if(ladderSpec.mode && PRICE_LADDERS[ladderSpec.mode]) return PRICE_LADDERS[ladderSpec.mode].bands;
  }
  if(ladderSpec === 'ruleset') return bandsFromRuleset(rulesetBands);
  if(ladderSpec === 'step') return bandsFromStep({step: 100}, rowsForAuto);
  return (PRICE_LADDERS[ladderSpec] || PRICE_LADDERS.standard).bands;
}

function matchPriceBand(asp, bands){
  if(!Number.isFinite(asp)) return -1;
  for(let i = 0; i < bands.length; i++){
    const b = bands[i];
    const okLo = b.lo == null ? true : asp > b.lo;
    const okHi = b.hi == null ? true : asp <= b.hi;
    if(okLo && okHi) return i;
  }
  return bands.length - 1;
}

/* 同平台系列名自动缩写：代表型号在前，其余成员去掉与代表型号相同的公共前缀（≥4 字符），如 CFG4582W / S / B */
function abbrevSeriesName(names){
  const list = [...new Set((names || []).map(x => String(x || '').trim()).filter(Boolean))];
  if(list.length <= 1) return list[0] || '';
  const rep = list[0];
  const suffixes = [];
  for(let i = 1; i < list.length; i++){
    const cur = list[i];
    let k = 0;
    const lim = Math.min(rep.length, cur.length);
    while(k < lim && rep[k].toUpperCase() === cur[k].toUpperCase()) k++;
    if(k >= 4 && k < cur.length){
      const tail = cur.slice(k).replace(/^[\s\-_]+/, '');
      suffixes.push(tail || cur);
    }else{
      suffixes.push(cur);
    }
  }
  return [rep, ...suffixes].join(' / ');
}

/* 宽×深×高格式化（GfK 原始多为 cm，按 ×10 转为常见 mm；已是 mm 则保留） */
function toMmVal(v){
  const n = Number(v);
  if(!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n < 300 ? n * 10 : n);
}
function formatDimsMm(attr){
  const w = toMmVal(attr.WIDTH ?? attr.width);
  const d = toMmVal(attr.DEPTH ?? attr.depth);
  const h = toMmVal(attr.HEIGHT ?? attr.height);
  if(w && d && h) return `${w}×${d}×${h} mm`;
  if(w && h) return `${w}×—×${h} mm`;
  if(w) return `宽 ${w} mm`;
  return '';
}
function formatDimsCompact(attr){
  const w = toMmVal(attr.WIDTH ?? attr.width);
  const d = toMmVal(attr.DEPTH ?? attr.depth);
  const h = toMmVal(attr.HEIGHT ?? attr.height);
  if(w && d && h) return `${w}*${d}*${h}`;
  if(w && h) return `${w}*—*${h}`;
  if(w) return `W:${w}`;
  return '';
}

const LAUNCH_MONTHS = {
  JAN:1, FEB:2, MAR:3, APR:4, MAY:5, JUN:6, JUL:7, AUG:8, SEP:9, OCT:10, NOV:11, DEC:12,
  ENE:1, ABR:4, AGO:8, DIC:12, GEN:1, MAG:5, GIU:6, LUG:7, SET:9, OTT:10, JANV:1, FEV:2, AVR:4, MAI:5, JUIN:6, JUIL:7, AOU:8,
};
/* 解析 GfK 上市时间（FIRST / LAUNCHY，也兼容直接传字符串）为紧凑写法，如 2026.7 */
function formatLaunchYm(input){
  const cands = (input && typeof input === 'object')
    ? [input.FIRST, input.LAUNCHY, input.launch]
    : [input];
  for(const c of cands){
    const raw = String(c == null ? '' : c).trim();
    if(!raw || /^(N\.?A\.?|UNKNOWN|NOT APPLICABLE|\(空\))$/i.test(raw)) continue;
    const up = raw.toUpperCase();
    let m;
    if((m = up.match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})(?!\d)/))){
      const y = +m[1], mo = +m[2];
      if(y > 1990 && y < 2100 && mo >= 1 && mo <= 12) return `${y}.${mo}`;
    }
    if((m = up.match(/^(\d{4})(\d{2})(?:\d{2})?$/))){
      const y = +m[1], mo = +m[2];
      if(y > 1990 && y < 2100 && mo >= 1 && mo <= 12) return `${y}.${mo}`;
    }
    if((m = up.match(/^(\d{1,2})\s*[-/.]\s*(\d{4})$/))){
      const mo = +m[1], y = +m[2];
      if(y > 1990 && y < 2100 && mo >= 1 && mo <= 12) return `${y}.${mo}`;
    }
    const ym = up.match(/(19|20)\d{2}/);
    if(ym){
      const y = +ym[0];
      let mo = 0;
      for(const [k, v] of Object.entries(LAUNCH_MONTHS)){
        if(new RegExp(`(^|[^A-Z])${k}`, 'i').test(up)){ mo = v; break; }
      }
      return mo ? `${y}.${mo}` : String(y);
    }
  }
  return '';
}

function parseLaunchYearMonth(input){
  const s = typeof input === 'string' ? input.trim() : formatLaunchYm(input);
  if(!s) return null;
  const m = s.match(/^(\d{4})(?:\.(\d{1,2}))?$/);
  if(!m) return null;
  const y = +m[1];
  const mo = m[2] != null ? +m[2] : null;
  if(y <= 1990 || y >= 2100) return null;
  if(mo != null && (mo < 1 || mo > 12)) return null;
  return {y, m: mo};
}

const SPOTLIGHT_LENSES = [
  {
    id: 'new12m',
    label: '近12月新品',
    hex: '2563EB',
    tip: '近 12 个月上市，或同期无销量的当期新品',
    test(card, ctx){
      if(!card) return false;
      if(card.isNew) return true;
      const ym = parseLaunchYearMonth(card.launchYm || card.attr || card);
      if(!ym) return false;
      const ref = Number(ctx && ctx.refYm);
      if(!Number.isFinite(ref) || ref < 199001) return false;
      const refY = Math.floor(ref / 100), refM = ref % 100;
      if(ym.m == null) return ym.y >= refY || (refM <= 6 && ym.y >= refY - 1);
      const diff = (refY - ym.y) * 12 + (refM - ym.m);
      return diff >= 0 && diff <= 12;
    },
  },
  {
    id: 'eecHigh',
    label: '高能效 A–C',
    hex: '15803D',
    tip: '能效等级为 A / B / C（含旧标 A+ 及以上）',
    test(card){
      const eec = String((card && card.eec) || '').trim();
      return /^(A\+*|B|C)$/i.test(eec);
    },
  },
  {
    id: 'growing',
    label: '同比正增长',
    hex: '0F766E',
    group: 'yoy',
    tip: '销量同比增幅 > +0.5%',
    test(card){
      return !!(card && Number.isFinite(card.gr) && card.gr > 0.005);
    },
  },
  {
    id: 'declining',
    label: '同比下滑',
    hex: 'DC2626',
    group: 'yoy',
    tip: '销量同比跌幅超过 -5%',
    test(card){
      return !!(card && Number.isFinite(card.gr) && card.gr < -0.05);
    },
  },
  {
    id: 'leader',
    label: '主销领跑',
    hex: 'D97706',
    tip: '每列内量额双首 / 销量第1 / 销额第1',
    test(card){
      return !!(card && card.badge);
    },
  },
  {
    id: 'largeVol',
    label: '大容积 ≥400L',
    hex: '6D28D9',
    tip: '总容积达到 400L 及以上',
    test(card){
      return !!(card && Number.isFinite(card.vol) && card.vol >= 400);
    },
  },
];
const SPOTLIGHT_LENS_MAP = new Map(SPOTLIGHT_LENSES.map(l => [l.id, l]));

function matchSpotlightLenses(card, activeIds, ctx){
  if(!activeIds) return true;
  const ids = activeIds instanceof Set ? [...activeIds] : (Array.isArray(activeIds) ? activeIds : []);
  if(!ids.length) return true;
  for(const id of ids){
    const def = SPOTLIGHT_LENS_MAP.get(id);
    if(def && !def.test(card, ctx)) return false;
  }
  return true;
}

function summarizeSpotlightLenses(cards, ctx){
  const list = Array.isArray(cards) ? cards : [];
  return SPOTLIGHT_LENSES.map(def => {
    let count = 0;
    for(const c of list){ if(def.test(c, ctx)) count++; }
    return {id: def.id, label: def.label, hex: def.hex, group: def.group || '', tip: def.tip, count};
  });
}

function formatUnitsShort(u){
  const n = Number(u);
  if(!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if(a >= 1e6) return `${+(n / 1e6).toFixed(2)}M`;
  if(a >= 1e3) return `${a >= 1e5 ? Math.round(n / 1e3) : +(n / 1e3).toFixed(2)}K`;
  return Math.round(n).toLocaleString('en-US');
}
function formatEurShort(e){
  const n = Number(e);
  if(!Number.isFinite(n)) return '';
  const a = Math.abs(n);
  if(a >= 1e6) return `€${+(n / 1e6).toFixed(2)}M`;
  if(a >= 1e3) return `€${a >= 1e5 ? Math.round(n / 1e3) : +(n / 1e3).toFixed(1)}K`;
  return `€${Math.round(n).toLocaleString('en-US')}`;
}

/* 确定性冰箱线框图几何描述（归一化 [0..1, 0..1]，供 Web SVG 与 PPTX 原生矢量共用，保证所见即所得） */
function buildWireframeSpec(card){
  const attr = (card && card.attr) || card || {};
  const segg = String((card && card.segg) || attr.SEGG || '').toUpperCase();
  const seg = String((card && card.seg) || attr.SEG || '').toUpperCase();
  const fb = String((card && card.fb) || attr.FB || '').toUpperCase();
  const fpos = String(attr.FREEZPOS || '').toUpperCase();
  const doors = parseInt(String(attr.DOORS || '').match(/\d+/)?.[0] || '0', 10) || 0;
  const drawers = parseInt(String(attr.DRAWERS || '').match(/\d+/)?.[0] || '0', 10) || 0;
  const wMm = toMmVal(attr.WIDTH ?? (card && card.width));
  const hMm = toMmVal(attr.HEIGHT ?? (card && card.height));
  const hasWater = YES(attr.WATER) || YES(attr.ICE);
  const hasDid = YES(attr.DID);
  const builtIn = fb === 'BI';
  const dashed = false; // v4.13.0：嵌入式改为「橱柜套框 + 实线冰箱 + 右上角 BI 微标」，不再使用易误解的虚线外框

  let kind = 'bm';
  if(segg === 'SBS' || /SBS|SIDE\s*BY\s*SIDE/.test(seg) || /LEFT|RIGHT|SIDE/.test(fpos)){
    kind = 'sbs';
  }else if(segg === '多门' || /MULTI|FRENCH|4D|MD|CROSS|T-?DOOR|CUBE/.test(seg) || doors >= 4 || (doors === 3 && drawers >= 1) || (doors === 3 && /3D/.test(seg))){
    if((doors >= 4 && drawers === 0 && /4D|CROSS|T-?DOOR|CUBE/.test(seg)) || (doors >= 4 && drawers === 0 && !/FRENCH/.test(seg) && wMm && wMm >= 780)){
      kind = 'cross4';
    }else if(doors === 3 && (!wMm || wMm < 720) && !/FRENCH/.test(seg)){
      kind = '3d_bm';
    }else{
      kind = 'french';
    }
  }else if(segg === 'TM' || /\bTM\b|TOP/.test(seg) || /TOP/.test(fpos)){
    kind = 'tm';
  }else if(segg === '单门' || /1D|SINGLE|TABLE|UNDER|LARDER|WINE/.test(seg) || doors === 1 || /NO\s*FREEZ/.test(fpos)){
    kind = '1d';
  }

  const defAspect = {sbs: 0.50, cross4: 0.50, french: 0.50, '3d_bm': 0.38, tm: 0.38, bm: 0.36, '1d': (hMm && hMm <= 1050 ? 0.62 : 0.40)}[kind] || 0.40;
  const rawAspect = (wMm && hMm) ? wMm / hMm : defAspect;
  const aspect = Math.max(0.34, Math.min(0.68, rawAspect));

  const vFrig = Number(attr.VOLFRIG);
  const vFrz = Number(attr.VOLFRZ);
  const frigRatio = (Number.isFinite(vFrig) && vFrig > 0 && Number.isFinite(vFrz) && vFrz > 0)
    ? vFrig / (vFrig + vFrz)
    : null;
  const clampR = (v, lo, hi) => +Math.max(lo, Math.min(hi, v)).toFixed(3);

  const lines = [];
  const rects = [];
  if(kind === 'sbs'){
    const sx = frigRatio != null ? clampR(1 - frigRatio, 0.32, 0.48) : 0.44;
    lines.push({x1: sx, y1: 0, x2: sx, y2: 1, w: 1});
    if(hasWater) rects.push({x: +(sx * 0.24).toFixed(3), y: 0.22, w: +(sx * 0.52).toFixed(3), h: 0.24});
    if(hasDid) rects.push({x: +(sx + (1 - sx) * 0.14).toFixed(3), y: 0.06, w: +((1 - sx) * 0.72).toFixed(3), h: 0.46, dashed: true});
  }else if(kind === 'cross4'){
    const sy = frigRatio != null ? clampR(frigRatio, 0.45, 0.70) : 0.58;
    lines.push({x1: 0, y1: sy, x2: 1, y2: sy, w: 1});
    lines.push({x1: 0.50, y1: 0, x2: 0.50, y2: 1, w: 1});
    if(hasWater) rects.push({x: 0.13, y: +(sy * 0.44).toFixed(3), w: 0.24, h: +(sy * 0.34).toFixed(3)});
    if(hasDid) rects.push({x: 0.57, y: 0.06, w: 0.36, h: +(sy * 0.76).toFixed(3), dashed: true});
  }else if(kind === 'french'){
    const sy = frigRatio != null ? clampR(frigRatio, 0.45, 0.72) : 0.58;
    lines.push({x1: 0, y1: sy, x2: 1, y2: sy, w: 1});
    lines.push({x1: 0.50, y1: 0, x2: 0.50, y2: sy, w: 1});
    const dCnt = drawers === 1 ? 1 : (drawers >= 3 ? 3 : 2);
    for(let di = 1; di < dCnt; di++){
      const dy = +(sy + ((1 - sy) * di) / dCnt).toFixed(3);
      lines.push({x1: 0, y1: dy, x2: 1, y2: dy, w: dCnt >= 3 ? 0.85 : 0.9});
    }
    if(hasWater) rects.push({x: 0.13, y: +(sy * 0.44).toFixed(3), w: 0.24, h: +(sy * 0.34).toFixed(3)});
    if(hasDid) rects.push({x: 0.57, y: 0.06, w: 0.36, h: +(sy * 0.76).toFixed(3), dashed: true});
  }else if(kind === '3d_bm'){
    const sy = frigRatio != null ? clampR(frigRatio, 0.45, 0.70) : 0.56;
    const dy = +(sy + (1 - sy) / 2).toFixed(3);
    lines.push({x1: 0, y1: sy, x2: 1, y2: sy, w: 1});
    lines.push({x1: 0, y1: dy, x2: 1, y2: dy, w: 0.9});
    if(hasWater) rects.push({x: 0.30, y: +(sy * 0.40).toFixed(3), w: 0.40, h: +(sy * 0.30).toFixed(3)});
  }else if(kind === 'tm'){
    const sy = frigRatio != null ? clampR(1 - frigRatio, 0.22, 0.46) : 0.30;
    lines.push({x1: 0, y1: sy, x2: 1, y2: sy, w: 1});
    if(hasWater) rects.push({x: 0.30, y: +(sy + (1 - sy) * 0.18).toFixed(3), w: 0.40, h: 0.17});
  }else if(kind === '1d'){
    if(!/NO\s*FREEZ/.test(fpos) && hMm && hMm <= 1250){
      rects.push({x: 0.12, y: 0.10, w: 0.76, h: 0.22, dashed: true});
    }else{
      lines.push({x1: 0.17, y1: 0.20, x2: 0.17, y2: 0.44, w: 0.85});
    }
  }else{
    // bm 下冷冻（默认主力机型，冷藏/冷冻容积比实时驱动门缝高度）
    const sy = frigRatio != null ? clampR(frigRatio, 0.42, 0.78) : 0.60;
    lines.push({x1: 0, y1: sy, x2: 1, y2: sy, w: 1});
    if(drawers >= 2){
      const dCnt = Math.min(3, drawers);
      for(let di = 1; di < dCnt; di++){
        const dy = +(sy + ((1 - sy) * di) / dCnt).toFixed(3);
        lines.push({x1: 0, y1: dy, x2: 1, y2: dy, w: 0.75});
      }
    }
    if(hasWater) rects.push({x: 0.30, y: +(sy * 0.40).toFixed(3), w: 0.40, h: +(sy * 0.28).toFixed(3)});
  }

  return {kind, aspect, builtIn, dashed, lines, rects, frigRatio, wMm: wMm || null, hMm: hMm || null};
}

/* 统一线框图外框与冰箱本体几何求解（供 Web SVG / HTML 报告 / PNG Canvas / PPTX 原生矢量共用）
   trueScale=false：等高撑满卡槽（保持真实宽/高比）；
   trueScale=true：按统一物理标尺（980×2050 mm）等比缩放且底对齐，一眼看出高矮宽窄差 */
const WF_DEFAULT_MM = {
  sbs: [910, 1790],
  cross4: [905, 1825],
  french: [905, 1825],
  '3d_bm': [600, 1900],
  bm: [595, 1850],
  tm: [600, 1700],
  '1d': [580, 1450],
};
const WF_REF_W_MM = 980;
const WF_REF_H_MM = 2050;

function computeWireframeBox(spec, bx, by, bw, bh, trueScale){
  const isBi = !!(spec && (spec.builtIn || spec.dashed));
  const aspect = Math.max(0.34, Math.min(0.68, Number(spec && spec.aspect) || 0.42));
  if(!trueScale){
    const outerAspect = isBi ? Math.min(0.74, aspect * 1.18) : aspect;
    let ow = bw, oh = bw / outerAspect;
    if(oh > bh){ oh = bh; ow = bh * outerAspect; }
    const ox = bx + (bw - ow) / 2;
    const oy = by + (bh - oh) / 2;
    if(!isBi) return {isBi: false, ox, oy, ow, oh, topH: 0, fx: ox, fy: oy, fw: ow, fh: oh, floorY: oy + oh};
    const topH = oh * 0.085;
    const padX = ow * 0.13;
    const padBot = oh * 0.055;
    const fx = ox + padX;
    const fy = oy + topH + oh * 0.03;
    const fw = Math.max(ow * 0.45, ow - padX * 2);
    const fh = Math.max(oh * 0.55, oh - (fy - oy) - padBot);
    return {isBi: true, ox, oy, ow, oh, topH, fx, fy, fw, fh, floorY: oy + oh};
  }

  const def = WF_DEFAULT_MM[(spec && spec.kind) || 'bm'] || [595, 1850];
  const rawW = (spec && spec.wMm > 0) ? spec.wMm : (isBi && spec.kind === 'bm' ? 540 : def[0]);
  const rawH = (spec && spec.hMm > 0) ? spec.hMm : (isBi && spec.kind === 'bm' ? 1775 : def[1]);
  const effW = Math.max(420, Math.min(WF_REF_W_MM, rawW));
  const effH = Math.max(620, Math.min(WF_REF_H_MM, rawH));

  const scale = Math.min(bw / (WF_REF_W_MM * 1.04), bh / (WF_REF_H_MM * 1.04));
  const fw = Math.min(bw * (isBi ? 0.84 : 0.98), effW * scale);
  const fh = Math.min(bh * (isBi ? 0.90 : 0.98), effH * scale);
  const floorY = by + bh;

  if(!isBi){
    const fx = bx + (bw - fw) / 2;
    const fy = floorY - fh;
    return {isBi: false, ox: fx, oy: fy, ow: fw, oh: fh, topH: 0, fx, fy, fw, fh, floorY};
  }
  const ow = Math.min(bw, fw * 1.16);
  const oh = Math.min(bh, fh * 1.07);
  const ox = bx + (bw - ow) / 2;
  const oy = floorY - oh;
  const topH = Math.max(oh * 0.06, (oh - fh) * 0.56);
  const padBot = Math.max(0, (oh - fh) * 0.22);
  const fx = ox + (ow - fw) / 2;
  const fy = Math.min(floorY - padBot - fh, oy + topH + Math.max(0, (oh - fh - topH - padBot) * 0.5));
  return {isBi: true, ox, oy, ow, oh, topH, fx, fy, fw, fh, floorY};
}

/* 卡片语义色与可配置字段（Web 与 PPT 共用单一真相，默认即 Daniel 企划 6 项标准卡） */
const CARD_TONES = {
  ink: '1D1D1F',
  green: '15803D',
  blue: '2563EB',
  orange: 'D97706',
  teal: '0F766E',
  violet: '6D28D9',
  indigo: '4F46E5',
  slate: '334155',
  muted: '6B7280',
};
const CARD_FIELDS = [
  {id: 'model',    label: '型号',       sample: 'HFR79F18DNMB', tone: 'ink',    bold: true,  required: true},
  {id: 'eecVol',   label: '能效 / 容积', sample: 'C/700L',       tone: 'green',  bold: true},
  {id: 'dims',     label: '尺寸 W*D*H', sample: '905*738*1825', tone: 'slate',  bold: false, small: true},
  {id: 'asp',      label: '价格 ASP',   sample: 'ASP:1499€',    tone: 'blue',   bold: true},
  {id: 'units',    label: '销量 Units', sample: 'Units: 9.46K', tone: 'orange', bold: true,  yoy: true},
  {id: 'launch',   label: '上市时间',   sample: '2026.7',       tone: 'slate',  bold: false},
  {id: 'eur',      label: '销售额',     sample: 'Sales: €14.2M',tone: 'teal',   bold: true,  yoy: true},
  {id: 'share',    label: '销量份额',   sample: '量份额: 4.2%', tone: 'violet', bold: true,  yoy: true},
  {id: 'eshare',   label: '销额份额',   sample: '额份额: 5.1%', tone: 'indigo', bold: true,  yoy: true},
  {id: 'pidx',     label: '型号 PI',    sample: 'PI: 112',      tone: 'slate',  bold: false},
  {id: 'features', label: '核心配置',   sample: '无霜/变频',     tone: 'muted',  bold: false, small: true},
];
const CARD_FIELD_MAX = CARD_FIELDS.length;
const CARD_FIELD_MAP = new Map(CARD_FIELDS.map(f => [f.id, f]));
const CARD_PRESETS = {
  standard: {
    id: 'standard', label: '企划标准卡',
    desc: '线框图 + 6 项核心指标（能效容积/尺寸/ASP/销量/上市）',
    prefs: {wireframe: true, brandMode: 'auto', showYoy: false, fields: ['model', 'eecVol', 'dims', 'asp', 'units', 'launch'], pptMaxPerCell: 3},
  },
  compete: {
    id: 'compete', label: '量额竞品卡',
    desc: '多品牌量额份额对标（ASP/销量/销额/量额份额 + 同比）',
    prefs: {wireframe: true, brandMode: 'show', showYoy: true, fields: ['model', 'asp', 'units', 'eur', 'share', 'eshare'], pptMaxPerCell: 3},
  },
  dense: {
    id: 'dense', label: '极简高密卡',
    desc: '关闭线框图，仅留 4 项主指标，适合 8 列高密度单页展示',
    prefs: {wireframe: false, brandMode: 'auto', showYoy: false, fields: ['model', 'eecVol', 'asp', 'units'], pptMaxPerCell: 4},
  },
};
const DEFAULT_CARD_PREFS = {
  wireframe: true,
  visualMode: 'photo_wf',
  photoSize: 'md',
  wfTrueScale: false,
  brandMode: 'auto',
  fields: ['model', 'eecVol', 'dims', 'asp', 'units', 'launch'],
  showYoy: false,
  emptyRowsMode: 'trim',
  focusHighlight: true,
  showOppGaps: false,
  pptMaxPerCell: 3,
  pptWeightedCols: true,
  pptFitMode: 'canvas',
  pptAutoRowPaginate: false,
};

function normCardPrefs(raw){
  const presetObj = typeof raw === 'string' && CARD_PRESETS[raw] ? CARD_PRESETS[raw].prefs : null;
  const r = presetObj || (raw && typeof raw === 'object' ? (raw.preset && CARD_PRESETS[raw.preset] ? Object.assign({}, CARD_PRESETS[raw.preset].prefs, raw) : raw) : {});
  const want = Array.isArray(r.fields) ? r.fields.filter(k => CARD_FIELD_MAP.has(k)) : DEFAULT_CARD_PREFS.fields.slice();
  // 保留用户自定义字段顺序（型号固定首行，其余全部可自由勾选与调序）
  const rest = [];
  for(const k of want){
    if(k !== 'model' && !rest.includes(k)) rest.push(k);
  }
  const fields = ['model', ...rest].slice(0, CARD_FIELD_MAX);
  const pptFitMode = ['canvas', 'single', 'multi'].includes(r.pptFitMode) ? r.pptFitMode : 'canvas';
  const hasExplicitVm = ['photo_wf', 'photo', 'wf', 'none'].includes(r.visualMode);
  const visualMode = hasExplicitVm ? r.visualMode : (r.wireframe === false ? 'none' : 'photo_wf');
  const wireframe = hasExplicitVm ? (visualMode === 'photo_wf' || visualMode === 'wf') : (r.wireframe !== false);
  const photoSize = r.photoSize === 'lg' ? 'lg' : 'md';
  return {
    wireframe,
    visualMode,
    photoSize,
    wfTrueScale: !!r.wfTrueScale,
    brandMode: ['auto', 'show', 'hide'].includes(r.brandMode) ? r.brandMode : 'auto',
    fields: fields.length ? fields : DEFAULT_CARD_PREFS.fields.slice(),
    showYoy: !!r.showYoy,
    emptyRowsMode: ['trim', 'hide', 'all'].includes(r.emptyRowsMode) ? r.emptyRowsMode : 'trim',
    focusHighlight: r.focusHighlight !== false,
    showOppGaps: !!r.showOppGaps,
    pptMaxPerCell: Math.max(1, Math.min(4, Number(r.pptMaxPerCell) || 3)),
    pptWeightedCols: r.pptWeightedCols !== false,
    pptFitMode,
    pptAutoRowPaginate: pptFitMode === 'multi',
  };
}

function cardShowBrand(prefs, ctx){
  const p = normCardPrefs(prefs);
  if(p.brandMode === 'show') return true;
  if(p.brandMode === 'hide') return false;
  return !!(ctx && ctx.multiBrand);
}

function fmtYoyPct(v, isNew){
  if(isNew) return {delta: '新', deltaDir: 'new'};
  if(!Number.isFinite(v)) return null;
  const pct = v * 100;
  const s = `${pct >= 0 ? '+' : ''}${Math.abs(pct) >= 100 ? Math.round(pct) : pct.toFixed(1)}%`;
  return {delta: s, deltaDir: pct > 0.05 ? 'up' : pct < -0.05 ? 'down' : 'flat'};
}
function fmtYoyPp(v){
  if(!Number.isFinite(v)) return null;
  const pp = v * 100;
  const s = `${pp >= 0 ? '+' : ''}${pp.toFixed(1)}pp`;
  return {delta: s, deltaDir: pp > 0.05 ? 'up' : pp < -0.05 ? 'down' : 'flat'};
}

function buildCardLines(card, prefs){
  const p = normCardPrefs(prefs);
  const out = [];
  for(const id of p.fields){
    const def = CARD_FIELD_MAP.get(id);
    if(!def) continue;
    let text = '';
    let yoy = null;
    if(id === 'model') text = String(card.displayName || card.repModel || '').trim();
    else if(id === 'eecVol'){
      const parts = [];
      if(card.eec) parts.push(card.eec);
      if(card.vol) parts.push(`${card.vol}L`);
      text = parts.join('/');
    }else if(id === 'dims'){
      text = card.dimsCompact || formatDimsCompact(card.attr || card);
    }else if(id === 'asp'){
      text = Number.isFinite(card.asp) ? `ASP:${Math.round(card.asp)}€` : '';
    }else if(id === 'units'){
      text = Number.isFinite(card.u) ? `Units: ${formatUnitsShort(card.u)}` : '';
      if(p.showYoy) yoy = fmtYoyPct(card.gr, card.isNew);
    }else if(id === 'launch'){
      text = card.launchYm != null ? card.launchYm : formatLaunchYm(card.attr || card);
    }else if(id === 'eur'){
      text = Number.isFinite(card.e) ? `Sales: ${formatEurShort(card.e)}` : '';
      if(p.showYoy) yoy = fmtYoyPct(card.egr, card.isNew);
    }else if(id === 'share'){
      text = Number.isFinite(card.share) ? `量份额: ${(card.share * 100).toFixed(1)}%` : '';
      if(p.showYoy) yoy = fmtYoyPp(card.shareChg);
    }else if(id === 'eshare'){
      text = Number.isFinite(card.eshare) ? `额份额: ${(card.eshare * 100).toFixed(1)}%` : '';
      if(p.showYoy) yoy = fmtYoyPp(card.eshareChg);
    }else if(id === 'pidx'){
      text = Number.isFinite(card.pidx) ? `PI: ${Math.round(card.pidx)}` : '';
    }else if(id === 'features'){
      text = (card.features || []).slice(0, 3).join('/');
    }
    if(text) out.push({
      id, text,
      delta: yoy ? yoy.delta : '',
      deltaDir: yoy ? yoy.deltaDir : '',
      tone: def.tone,
      hex: CARD_TONES[def.tone] || CARD_TONES.ink,
      bold: !!def.bold,
      small: !!def.small,
    });
  }
  return out;
}

/* 紧凑版面指标短写（窄槽同行合并时去冗前缀，不丢数字与语义色） */
function shortMetricText(ln){
  if(!ln || !ln.text) return '';
  const s = String(ln.text);
  if(ln.id === 'asp') return s.replace(/^ASP:\s*/i, '€').replace(/€$/, '');
  if(ln.id === 'units') return s.replace(/^Units:\s*/i, '');
  if(ln.id === 'eur') return s.replace(/^Sales:\s*/i, '');
  if(ln.id === 'share') return s.replace(/^量份额:\s*/, '量');
  if(ln.id === 'eshare') return s.replace(/^额份额:\s*/, '额');
  if(ln.id === 'pidx') return s.replace(/^PI:\s*/i, 'PI');
  return s;
}

/* 自适应行高/列宽下的卡片指标同行合并器（PPTX 与 PNG 共用单一真相，保证高密度单页依然清晰可读） */
function compactCardLines(lines, opt){
  const list = Array.isArray(lines) ? lines : [];
  if(!list.length) return [];
  opt = opt || {};
  const maxLines = Math.max(1, Number(opt.maxLines) || list.length);
  const useShort = !!opt.short || (opt.slotW != null && opt.slotW < 1.05);
  const fmtPart = (ln, forceShort) => (forceShort && ln.id !== 'model')
    ? Object.assign({}, ln, {text: shortMetricText(ln)})
    : ln;

  if(!opt.compact || list.length <= maxLines){
    return list.map(ln => ({parts: [fmtPart(ln, useShort)], isModel: ln.id === 'model'}));
  }

  const modelIdx = list.findIndex(ln => ln.id === 'model');
  const modelLn = modelIdx >= 0 ? list[modelIdx] : null;
  const rest = list.filter((_, i) => i !== modelIdx).map((ln, idx) => ({ln: fmtPart(ln, true), idx}));
  const used = new Array(rest.length).fill(false);
  const items = [];
  let curRows = (modelLn ? 1 : 0) + rest.length;

  const PAIRS = [
    ['asp', 'units'],
    ['eecVol', 'launch'],
    ['eecVol', 'dims'],
    ['eur', 'share'],
    ['share', 'eshare'],
    ['asp', 'eur'],
    ['dims', 'launch'],
  ];
  for(const [aId, bId] of PAIRS){
    if(curRows <= maxLines) break;
    const ia = rest.findIndex((x, i) => !used[i] && x.ln.id === aId);
    const ib = rest.findIndex((x, i) => !used[i] && x.ln.id === bId);
    if(ia >= 0 && ib >= 0 && ia !== ib){
      used[ia] = true;
      used[ib] = true;
      items.push({parts: [rest[ia].ln, rest[ib].ln], order: Math.min(ia, ib), isModel: false});
      curRows--;
    }
  }

  // 若仍超出行数预算，贪心两两合并剩余短字段（核心配置留到最后）
  if(curRows > maxLines){
    const rem = [];
    for(let i = 0; i < rest.length; i++){
      if(!used[i]) rem.push(i);
    }
    rem.sort((a, b) => (rest[a].ln.id === 'features' ? 1 : 0) - (rest[b].ln.id === 'features' ? 1 : 0) || a - b);
    for(let k = 0; k + 1 < rem.length && curRows > maxLines; k += 2){
      const ia = rem[k], ib = rem[k + 1];
      used[ia] = true;
      used[ib] = true;
      items.push({parts: [rest[ia].ln, rest[ib].ln], order: Math.min(ia, ib), isModel: false});
      curRows--;
    }
  }

  for(let i = 0; i < rest.length; i++){
    if(!used[i]) items.push({parts: [rest[i].ln], order: i, isModel: false});
  }
  items.sort((a, b) => a.order - b.order);

  const allRows = modelLn ? [{parts: [modelLn], order: -1, isModel: true}, ...items] : items;
  if(allRows.length <= maxLines){
    return allRows.map(({parts, isModel}) => ({parts, isModel}));
  }

  const PRIO = {model: 100, asp: 90, units: 88, eecVol: 82, eur: 78, share: 74, eshare: 72, dims: 60, launch: 55, pidx: 50, features: 40};
  const limit = Math.max(2, maxLines);
  const scored = allRows.map(r => Object.assign({}, r, {
    prio: r.parts.reduce((mx, p) => Math.max(mx, PRIO[p.id] || 45), 0),
  }));
  const kept = scored.slice().sort((a, b) => b.prio - a.prio || a.order - b.order).slice(0, limit);
  kept.sort((a, b) => a.order - b.order);
  return kept.map(({parts, isModel}) => ({parts, isModel}));
}

/* 3 档空行过滤：trim（裁首尾空行，保留中间机会空档）/ hide（隐全部空行）/ all（保留全部） */
function filterMatrixRows(rows, mode, colStart, colEnd){
  const list = Array.isArray(rows) ? rows : [];
  if(!list.length || mode === 'all') return list.slice();
  const hasCards = r => {
    const cells = Array.isArray(r.cells) ? r.cells : [];
    const s = colStart == null ? 0 : colStart;
    const e = colEnd == null ? cells.length : Math.min(cells.length, colEnd);
    for(let i = s; i < e; i++){
      if(cells[i] && Array.isArray(cells[i].cards) && cells[i].cards.length > 0) return true;
    }
    return false;
  };
  if(mode === 'trim'){
    let first = -1, last = -1;
    for(let i = 0; i < list.length; i++){
      if(hasCards(list[i])){ if(first < 0) first = i; last = i; }
    }
    return first < 0 ? [] : list.slice(first, last + 1);
  }
  return list.filter(hasCards);
}

/* 从 GfK 标准属性提炼 1–4 个高频核心卖点标签（复刻 Beko/HX 卡片写法） */
function formatFeatureTags(attr){
  const tags = [];
  if(attr.NOFROST != null){
    if(YES(attr.NOFROST)) tags.push('无霜');
    else if(NO(attr.NOFROST)) tags.push('直冷');
  }
  if(/NO\s*FREEZ/i.test(String(attr.FREEZPOS || ''))) tags.push('无冷冻室');
  if(YES(attr.ZERO)) tags.push('0°C');
  if(YES(attr.INVERTER)) tags.push('变频');
  if(YES(attr.ICE)) tags.push('制冰');
  if(YES(attr.WATER)) tags.push('饮水');
  if(YES(attr.DISPLAY)) tags.push('显示');
  if(YES(attr.SMART)) tags.push('智能');
  if(YES(attr.DID)) tags.push('门中门');
  if(/SLID/i.test(String(attr.MOUNT || ''))) tags.push('滑轨');
  else if(/FIX/i.test(String(attr.MOUNT || ''))) tags.push('固定门');
  return tags.slice(0, 4);
}

/* 横纵轴分类目录与统一分组规则 */
const LINEUP_AXES = [
  {id: 'price', label: '价格档', short: '价格档'},
  {id: 'fb_segg', label: '自由/嵌入×大类', short: 'F/B×大类'},
  {id: 'fb', label: '自由/嵌入', short: '自由/嵌入'},
  {id: 'segg', label: '分类大类', short: '分类大类'},
  {id: 'seg', label: '细分类', short: '细分类'},
  {id: 'group', label: '集团', short: '集团'},
  {id: 'brand', label: '品牌', short: '品牌'},
  {id: 'eec', label: '能效等级', short: '能效'},
];
const LINEUP_AXIS_IDS = new Set(LINEUP_AXES.map(a => a.id));
const LINEUP_3D_PRESETS = [
  {id: 'segg_group_price', label: '大类 × 集团 × 价格档', desc: '同品类同价位，竞品集团正面并排 PK', colAxis: 'segg', subColAxis: 'group', rowAxis: 'price'},
  {id: 'fb_group_price', label: '自由/嵌入 × 集团 × 价格档', desc: 'FS / BI 两大阵营下各集团全价位攻防', colAxis: 'fb', subColAxis: 'group', rowAxis: 'price'},
  {id: 'group_segg_price', label: '集团 × 大类 × 价格档', desc: '按集团视角检视各自全品类价格布局', colAxis: 'group', subColAxis: 'segg', rowAxis: 'price'},
  {id: 'fb_seg_price', label: '自由/嵌入 × 细分类 × 价格档', desc: '按安装形态展开所有细分类价位矩阵', colAxis: 'fb', subColAxis: 'seg', rowAxis: 'price'},
];
function axisLabelOf(axis){
  const hit = LINEUP_AXES.find(a => a.id === axis);
  return hit ? hit.label : '价格档';
}

/* 可配置的行头 / 价格档信息内容（Web、PNG、PPTX 同步） */
const BAND_INFO_FIELDS = [
  {id: 'mktShareU', label: '大盘量占比', short: '量占比', sample: '18.4%'},
  {id: 'mktU', label: '大盘销量', short: '销量', sample: '12.3k'},
  {id: 'mktShareE', label: '大盘额占比', short: '额占比', sample: '21.6%'},
  {id: 'mktE', label: '大盘销售额', short: '销额', sample: '€6.8M'},
  {id: 'focusShareU', label: '我方量份额', short: '我方量', sample: '14.2%'},
  {id: 'focusShareE', label: '我方额份额', short: '我方额', sample: '16.8%'},
  {id: 'yoyU', label: '销量同比', short: '量同比', sample: '+8.4%'},
  {id: 'yoyE', label: '销额同比', short: '额同比', sample: '+11.2%'},
  {id: 'asp', label: '该档均价', short: '均价', sample: '€548'},
  {id: 'models', label: '在售款数', short: '款数', sample: '42款'},
  {id: 'shownCov', label: '展出覆盖率', short: '覆盖率', sample: '64%'},
];
const BAND_INFO_FIELD_MAP = new Map(BAND_INFO_FIELDS.map(f => [f.id, f]));
const BAND_INFO_PRESETS = {
  vol: {label: '销量大盘', fields: ['mktShareU', 'mktU', 'focusShareU'], showBar: true},
  eur: {label: '销额大盘', fields: ['mktShareE', 'mktE', 'focusShareE'], showBar: true},
  yoy: {label: '量额与同比', fields: ['mktShareU', 'mktShareE', 'yoyU'], showBar: true},
  sku: {label: '均价与款数', fields: ['mktShareU', 'asp', 'models'], showBar: true},
  minimal: {label: '极简仅档位', fields: [], showBar: false},
};
const DEFAULT_BAND_INFO = {fields: ['mktShareU', 'mktU', 'focusShareU'], showBar: true};
function normBandInfo(raw){
  if(typeof raw === 'string' && BAND_INFO_PRESETS[raw]){
    const p = BAND_INFO_PRESETS[raw];
    return {fields: p.fields.slice(), showBar: !!p.showBar};
  }
  if(!raw || typeof raw !== 'object') return {fields: DEFAULT_BAND_INFO.fields.slice(), showBar: true};
  const preset = raw.preset && BAND_INFO_PRESETS[raw.preset] ? BAND_INFO_PRESETS[raw.preset] : null;
  const srcFields = Array.isArray(raw.fields) ? raw.fields : (preset ? preset.fields : DEFAULT_BAND_INFO.fields);
  const fields = [];
  for(const id of srcFields){
    if(BAND_INFO_FIELD_MAP.has(id) && !fields.includes(id)) fields.push(id);
    if(fields.length >= 4) break;
  }
  const showBar = raw.showBar !== undefined ? !!raw.showBar : (preset ? !!preset.showBar : true);
  return {fields, showBar};
}
function bandInfoSubtitle(bandInfo, rowAxis){
  const bi = normBandInfo(bandInfo);
  if(!bi.fields.length) return rowAxis === 'price' ? '均价区间' : '分类名称';
  return bi.fields.slice(0, 3).map(id => (BAND_INFO_FIELD_MAP.get(id) || {}).short || id).join(' · ');
}
function buildRowHeaderLines(row, ctx, bandInfo){
  const bi = normBandInfo(bandInfo || (ctx && ctx.bandInfo));
  const fields = bi.fields;
  const focusLabel = (ctx && ctx.focusLabel) || '';
  const totU = (ctx && ctx.totalScopeU) || 0;
  const totE = (ctx && ctx.totalScopeE) || 0;
  const hasEurSel = fields.some(f => f === 'mktShareE' || f === 'mktE' || f === 'focusShareE');
  const hasVolSel = fields.some(f => f === 'mktShareU' || f === 'mktU' || f === 'focusShareU');
  const useEurBar = hasEurSel && !hasVolSel && totE > 0;
  const bShareU = row.bandShareU || 0;
  const bShareE = row.bandShareE || 0;
  const isKey = useEurBar ? (bShareE * 100 >= 15) : (bShareU * 100 >= 15);
  const lines = [];
  const fmtSignedPct = v => {
    const p = v * 100;
    return `${p >= 0 ? '+' : ''}${Math.abs(p) >= 100 ? Math.round(p) : p.toFixed(1)}%`;
  };
  for(let i = 0; i < fields.length; i++){
    const f = fields[i];
    const next = fields[i + 1];
    // 相邻的「占比 + 绝对量」自动合为一行，既省纵向空间又保持原有视觉习惯
    if(f === 'mktShareU' && next === 'mktU'){
      i++;
      const txt = row.bandMktU > 0 ? `大盘 ${(bShareU * 100).toFixed(1)}% · ${formatUnitsShort(row.bandMktU)}` : '大盘 0';
      lines.push({id: 'mktShareU+mktU', text: txt, bold: isKey, tone: isKey ? 'key' : 'muted', colorHex: isKey ? '015AAA' : '64748B'});
      continue;
    }
    if(f === 'mktShareE' && next === 'mktE'){
      i++;
      const txt = row.bandMktE > 0 ? `大盘 ${(bShareE * 100).toFixed(1)}% · ${formatEurShort(row.bandMktE)}` : '大盘 €0';
      lines.push({id: 'mktShareE+mktE', text: txt, bold: isKey, tone: isKey ? 'key' : 'muted', colorHex: isKey ? '015AAA' : '64748B'});
      continue;
    }
    if(f === 'mktShareU'){
      const k = bShareU * 100 >= 15;
      lines.push({id: f, text: row.bandMktU > 0 ? `量占比 ${(bShareU * 100).toFixed(1)}%` : '量占比 0%', bold: k, tone: k ? 'key' : 'muted', colorHex: k ? '015AAA' : '64748B'});
    }else if(f === 'mktU'){
      lines.push({id: f, text: row.bandMktU > 0 ? `销量 ${formatUnitsShort(row.bandMktU)}` : '销量 0', bold: false, tone: 'muted', colorHex: '64748B'});
    }else if(f === 'mktShareE'){
      const k = bShareE * 100 >= 15;
      lines.push({id: f, text: row.bandMktE > 0 ? `额占比 ${(bShareE * 100).toFixed(1)}%` : '额占比 0%', bold: k, tone: k ? 'key' : 'muted', colorHex: k ? '015AAA' : '64748B'});
    }else if(f === 'mktE'){
      lines.push({id: f, text: row.bandMktE > 0 ? `销额 ${formatEurShort(row.bandMktE)}` : '销额 €0', bold: false, tone: 'muted', colorHex: '64748B'});
    }else if(f === 'focusShareU'){
      if(focusLabel && row.bandMktU > 0 && row.bandFocusShareU != null){
        const z = row.bandFocusU === 0 && bShareU >= 0.08;
        lines.push({id: f, text: `${focusLabel} ${(row.bandFocusShareU * 100).toFixed(1)}%`, bold: z, tone: z ? 'warn' : 'focus', colorHex: z ? 'B45309' : '475569'});
      }
    }else if(f === 'focusShareE'){
      if(focusLabel && row.bandMktE > 0 && row.bandFocusShareE != null){
        const z = row.bandFocusE === 0 && bShareE >= 0.08;
        lines.push({id: f, text: `${focusLabel}额 ${(row.bandFocusShareE * 100).toFixed(1)}%`, bold: z, tone: z ? 'warn' : 'focus', colorHex: z ? 'B45309' : '475569'});
      }
    }else if(f === 'yoyU'){
      if(Number.isFinite(row.bandYoyU)){
        const dir = row.bandYoyU > 0.0005 ? 'up' : row.bandYoyU < -0.0005 ? 'down' : 'muted';
        lines.push({id: f, text: `量同比 ${fmtSignedPct(row.bandYoyU)}`, bold: false, tone: dir, colorHex: dir === 'up' ? '15803D' : dir === 'down' ? 'DC2626' : '64748B'});
      }
    }else if(f === 'yoyE'){
      if(Number.isFinite(row.bandYoyE)){
        const dir = row.bandYoyE > 0.0005 ? 'up' : row.bandYoyE < -0.0005 ? 'down' : 'muted';
        lines.push({id: f, text: `额同比 ${fmtSignedPct(row.bandYoyE)}`, bold: false, tone: dir, colorHex: dir === 'up' ? '15803D' : dir === 'down' ? 'DC2626' : '64748B'});
      }
    }else if(f === 'asp'){
      if(Number.isFinite(row.bandAsp) && row.bandAsp > 0){
        lines.push({id: f, text: `均价 €${fmtEurInt(row.bandAsp)}`, bold: false, tone: 'focus', colorHex: '475569'});
      }
    }else if(f === 'models'){
      if(Number.isFinite(row.bandModels)){
        lines.push({id: f, text: `在售 ${row.bandModels} 款`, bold: false, tone: 'muted', colorHex: '64748B'});
      }
    }else if(f === 'shownCov'){
      const cov = useEurBar ? row.bandCovE : row.bandCovU;
      if(Number.isFinite(cov) && (useEurBar ? row.bandMktE : row.bandMktU) > 0){
        lines.push({id: f, text: `覆盖 ${Math.min(100, cov * 100).toFixed(0)}%`, bold: false, tone: 'focus', colorHex: '475569'});
      }
    }
  }
  const maxS = useEurBar ? ((ctx && ctx.maxBandShareE) || 0) : ((ctx && ctx.maxBandShareU) || 0);
  const curS = useEurBar ? bShareE : bShareU;
  const barRel = maxS > 0 ? Math.max(0, Math.min(1, curS / maxS)) : 0;
  const barFocusRatio = focusLabel ? Math.max(0, Math.min(1, useEurBar ? (row.bandFocusShareE || 0) : (row.bandFocusShareU || 0))) : 0;
  const showBar = !!bi.showBar && (useEurBar ? (totE > 0 && maxS > 0) : (totU > 0 && maxS > 0));
  return {lines, showBar, barRel, barFocusRatio, isKey, barMeasure: useEurBar ? 'eur' : 'units'};
}

const SEGG_ORDER = ['BM', 'TM', '单门', '多门', 'SBS', 'other'];
const SEGG_DISPLAY = {BM: 'BM 下冷冻', TM: 'TM 上冷冻', '单门': 'SD 单门', '多门': 'MD 多门', SBS: 'SBS 对开门', other: '其他'};
const FB_ORDER = ['FS', 'BI', ''];
const FB_DISPLAY = {FS: '自由式', BI: '嵌入式', '': '其他'};
const EEC_ORDER = ['A+++', 'A++', 'A+', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'other'];

function axisMetaOf(row, axis, bands){
  if(axis === 'price'){
    const list = Array.isArray(bands) && bands.length ? bands : PRICE_LADDERS.standard.bands;
    let bi = matchPriceBand(row.asp, list);
    if(bi < 0) bi = list.length - 1;
    const b = list[bi] || {label: '其他'};
    return {key: 'p_' + bi, label: b.label, superGroup: '', bandIdx: bi, band: b};
  }
  if(axis === 'group'){
    const g = String(row.group || 'other');
    return {key: g, label: g, superGroup: ''};
  }
  if(axis === 'brand'){
    const b = String(row.brand || 'other');
    return {key: b, label: b, superGroup: ''};
  }
  if(axis === 'fb'){
    const fbRaw = String(row.fb || '').toUpperCase();
    const fb = fbRaw === 'BI' ? 'BI' : fbRaw === 'FS' ? 'FS' : '';
    const label = fb === 'FS' ? '自由式 (FS)' : fb === 'BI' ? '嵌入式 (BI)' : '其他';
    return {key: fb || 'OT', label, superGroup: '', fb};
  }
  if(axis === 'segg'){
    const segg = String(row.segg || 'other');
    return {key: segg, label: SEGG_DISPLAY[segg] || segg, superGroup: '', segg};
  }
  if(axis === 'seg'){
    const s = String(row.seg || 'other');
    return {key: s, label: s, superGroup: String(row.segg || '')};
  }
  if(axis === 'eec'){
    const raw = String(row.eec || (row.attr && row.attr.EEC) || '').trim();
    const clean = (!raw || /^(N\.?A\.?|UNKNOWN|\(空\))$/i.test(raw)) ? 'other' : raw;
    return {key: clean, label: clean === 'other' ? '未知能效' : `${clean} 级`, superGroup: '', eec: clean};
  }
  // 默认 fb_segg：自由式 / 嵌入式 × 大类
  const fbRaw = String(row.fb || '').toUpperCase();
  const fb = fbRaw === 'BI' ? 'BI' : fbRaw === 'FS' ? 'FS' : '';
  const segg = String(row.segg || 'other');
  const superGroup = FB_DISPLAY[fb] || '其他';
  const label = SEGG_DISPLAY[segg] || segg;
  return {key: `${fb || 'OT'}|${segg}`, label, superGroup, fb, segg};
}
function colMetaOf(row, axisMode, bands){ return axisMetaOf(row, axisMode, bands); }

/* 三维复合列元信息：无 subColAxis 时退化为 2D 单列，开启后自动生成 一级列分组 × 二级子列 */
function compositeColMetaOf(row, colAxis, subColAxis, bands){
  const c1 = axisMetaOf(row, colAxis, bands);
  if(!subColAxis || subColAxis === colAxis || !LINEUP_AXIS_IDS.has(subColAxis)) return c1;
  const c2 = axisMetaOf(row, subColAxis, bands);
  const sgLabel = colAxis === 'fb_segg' && c1.superGroup ? `${c1.superGroup} · ${c1.label}` : c1.label;
  return {
    key: `${c1.key}::${c2.key}`,
    label: c2.label,
    superKey: c1.key,
    superGroup: sgLabel,
    superMeta: c1,
    subMeta: c2,
  };
}

function sortAxisItems(items, axis, focusValue){
  if(axis === 'price'){
    return items.sort((a, b) => (a.bandIdx ?? 999) - (b.bandIdx ?? 999));
  }
  if(axis === 'fb_segg'){
    const fbRank = fb => { const i = FB_ORDER.indexOf(fb); return i < 0 ? 99 : i; };
    const sgRank = sg => { const i = SEGG_ORDER.indexOf(sg); return i < 0 ? 99 : i; };
    return items.sort((a, b) => (fbRank(a.fb) - fbRank(b.fb)) || (sgRank(a.segg) - sgRank(b.segg)) || ((b.totalU || 0) - (a.totalU || 0)));
  }
  if(axis === 'fb'){
    const fbRank = fb => { const i = FB_ORDER.indexOf(fb); return i < 0 ? 99 : i; };
    return items.sort((a, b) => (fbRank(a.fb) - fbRank(b.fb)) || ((b.totalU || 0) - (a.totalU || 0)));
  }
  if(axis === 'segg'){
    const sgRank = sg => { const i = SEGG_ORDER.indexOf(sg); return i < 0 ? 99 : i; };
    return items.sort((a, b) => (sgRank(a.segg) - sgRank(b.segg)) || ((b.totalU || 0) - (a.totalU || 0)));
  }
  if(axis === 'seg'){
    const sgRank = sg => { const i = SEGG_ORDER.indexOf(sg); return i < 0 ? 99 : i; };
    return items.sort((a, b) => (sgRank(a.superGroup) - sgRank(b.superGroup)) || ((b.totalU || 0) - (a.totalU || 0)));
  }
  if(axis === 'eec'){
    const er = e => { const i = EEC_ORDER.indexOf(String(e || '').toUpperCase()); return i < 0 ? 99 : i; };
    return items.sort((a, b) => (er(a.eec || a.key) - er(b.eec || b.key)) || ((b.totalU || 0) - (a.totalU || 0)));
  }
  // group / brand：关注对象置顶第一项，其余按大盘销量降序
  const fv = String(focusValue || '').toLowerCase();
  return items.sort((a, b) => {
    const af = fv && String(a.key).toLowerCase() === fv ? 0 : 1;
    const bf = fv && String(b.key).toLowerCase() === fv ? 0 : 1;
    if(af !== bf) return af - bf;
    return (b.totalU || 0) - (a.totalU || 0);
  });
}
function sortColumns(cols, axisMode, focusValue){ return sortAxisItems(cols, axisMode, focusValue); }

/* 合并同一系列的多款成员型号（计算总销量/总销额/加权均价，保留主销代表机规格） */
/* 产品实物图文件名清洗与三级型号自动匹配（精确 -> 含完整型号码 -> 唯一前缀） */
function normModelKey(s){
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
const PHOTO_VIEW_PRESETS = [
  { id: 'closed', label: '关门图' },
  { id: 'open',   label: '开门图' },
];
function detectPhotoView(filename){
  const stem = String(filename || '').replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').trim();
  if(!stem) return { viewId: 'closed', viewLabel: '关门图' };
  if(/(?:^|[\s._\-\(\[])(?:open|inside|interior)(?:$|[\s._\-\)\]])/i.test(stem) || /(?:开门|内部|内饰)/.test(stem)){
    return { viewId: 'open', viewLabel: '开门图' };
  }
  return { viewId: 'closed', viewLabel: '关门图' };
}
function stripPhotoFilename(filename){
  let s = String(filename || '').replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').trim();
  const suffixRe = /(?:[\s._-]*(?:front|main|hero|packshot|product|open|closed|inside|interior|side|angle|profile|detail|panel|display|drawer|view|img|image|photo|pic|white|bg|hd|hr|lr|thumb|orig|original|正视图|正面图|正面|主图|白底图|白底|实物图|产品图|关门|开门|内部|内饰|侧面|斜角|细节|面板|抽屉|\(\d+\)|\[\d+\]|_\d{1,2}|-\d{1,2}))+$/i;
  let prev = '';
  while(s && s !== prev){
    prev = s;
    s = s.replace(suffixRe, '').trim();
  }
  return s;
}
function matchPhotoFilename(filename, candidates){
  if(!filename || !Array.isArray(candidates) || !candidates.length) return null;
  const rawStem = String(filename || '').replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').trim();
  const cleanStem = stripPhotoFilename(filename);
  const baseKey = normModelKey(cleanStem);
  const rawKey = normModelKey(rawStem);
  if(baseKey.length < 3 && rawKey.length < 3) return null;
  const view = detectPhotoView(filename);
  const wrap = (model, brand, confidence) => ({ model, brand, confidence, viewId: view.viewId, viewLabel: view.viewLabel });

  const list = [];
  const seen = new Set();
  for(const item of candidates){
    const model = typeof item === 'string' ? item : (item && item.model);
    if(!model) continue;
    const key = normModelKey(model);
    if(key.length < 3 || seen.has(key)) continue;
    seen.add(key);
    const brand = typeof item === 'object' && item && item.brand ? String(item.brand) : '';
    list.push({model: String(model), brand, key, brandKey: normModelKey(brand)});
  }
  if(!list.length) return null;

  // Tier 1: 精确匹配（含去掉品牌前缀后的精确匹配）
  for(const c of list){
    if(baseKey === c.key || rawKey === c.key) return wrap(c.model, c.brand, 'exact');
    if(c.brandKey && c.brandKey.length >= 2){
      if(baseKey.startsWith(c.brandKey) && baseKey.slice(c.brandKey.length) === c.key){
        return wrap(c.model, c.brand, 'exact');
      }
      if(rawKey.startsWith(c.brandKey) && rawKey.slice(c.brandKey.length) === c.key){
        return wrap(c.model, c.brand, 'exact');
      }
    }
  }

  // Tier 2: 文件名包含完整型号码（型号长度 >= 6，优先品牌一致且型号更长者）
  const containsHits = [];
  for(const c of list){
    if(c.key.length < 6) continue;
    if((baseKey && baseKey.includes(c.key)) || (rawKey && rawKey.includes(c.key))){
      const brandHit = !!(c.brandKey && c.brandKey.length >= 2 && (rawKey.includes(c.brandKey) || baseKey.includes(c.brandKey)));
      containsHits.push({c, brandHit});
    }
  }
  if(containsHits.length){
    containsHits.sort((a, b) => (b.brandHit - a.brandHit) || (b.c.key.length - a.c.key.length));
    const best = containsHits[0].c;
    return wrap(best.model, best.brand, 'contains');
  }

  // Tier 3: 唯一前缀匹配（允许末尾差 <= 3 位颜色/后缀码）
  if(baseKey.length >= 6){
    const prefixHits = list.filter(c => c.key.length >= 6 && Math.abs(c.key.length - baseKey.length) <= 3 && (c.key.startsWith(baseKey) || baseKey.startsWith(c.key)));
    if(prefixHits.length === 1){
      const best = prefixHits[0];
      return wrap(best.model, best.brand, 'prefix');
    }
  }
  return null;
}

function buildSeriesCard(item, rowMap, enrichFn, photoFn){
  const memberNames = (item.members && item.members.length ? item.members : [item.model]).filter(Boolean);
  const found = memberNames.map(m => rowMap.get(m)).filter(Boolean);
  if(!found.length){
    if(item.virtual && typeof item.virtual === 'object'){
      const v = item.virtual;
      const seg = v.seg || 'Combi60', segg = v.segg || 'BM', fb = v.fb || 'FS';
      const attr = {
        BRAND: v.brand || v.group || 'EPREL', GROUPF: v.group || 'other', SEG: seg, SEGG: segg, FB: fb,
        WIDTH: v.width ? (v.width > 200 ? v.width / 10 : v.width) : null,
        HEIGHT: v.height ? (v.height > 300 ? v.height / 10 : v.height) : null,
        DEPTH: v.depth ? (v.depth > 200 ? v.depth / 10 : v.depth) : null,
        VOL: v.vol || null, EEC: v.eec || '',
      };
      return {
        id: item.id || ('lu_virt_' + (v.model || 'eprel')),
        repModel: v.model || item.name || 'EPREL',
        members: [v.model || item.name || 'EPREL'],
        displayName: item.name || v.model || 'EPREL',
        customName: item.name || '',
        brand: attr.BRAND,
        group: attr.GROUPF,
        seg, segg, fb,
        u: 0, e: NaN, asp: Number.isFinite(+v.asp) && +v.asp > 0 ? +v.asp : 699,
        share: 0, eshare: NaN, gr: NaN, egr: NaN, isNew: true, shareChg: NaN, eshareChg: NaN, pidx: NaN,
        rankU: null, rankE: null,
        vol: Number.isFinite(+v.vol) ? Math.round(+v.vol) : null,
        eec: v.eec || '',
        dims: formatDimsMm(attr),
        dimsCompact: formatDimsCompact(attr),
        launchYm: '未上盘',
        wireframe: buildWireframeSpec({seg, segg, fb, attr}),
        features: [v.noise ? `${v.noise}dB` : '', v.kwh ? `${v.kwh}kWh` : ''].filter(Boolean),
        attr,
        image: item.image || null,
        badge: v.badge || 'EPREL 未上盘',
        isVirtual: true,
      };
    }
    return null;
  }
  found.sort((a, b) => (b.u || 0) - (a.u || 0));
  const rep = found[0];
  const u = found.reduce((s, r) => s + (r.u || 0), 0);
  const e = found.every(r => Number.isFinite(r.e)) ? found.reduce((s, r) => s + r.e, 0) : NaN;
  const asp = u > 0 && Number.isFinite(e) ? e / u : rep.asp;
  const share = found.reduce((s, r) => s + (Number.isFinite(r.share) ? r.share : 0), 0);
  const eshare = found.every(r => Number.isFinite(r.eshare)) ? found.reduce((s, r) => s + r.eshare, 0) : NaN;
  const hasPu = found.every(r => Number.isFinite(r.pu));
  const hasPe = found.every(r => Number.isFinite(r.pe));
  const pu = hasPu ? found.reduce((s, r) => s + r.pu, 0) : NaN;
  const pe = hasPe ? found.reduce((s, r) => s + r.pe, 0) : NaN;
  const gr = hasPu ? (pu > 0 ? u / pu - 1 : NaN) : rep.gr;
  const egr = hasPe && Number.isFinite(e) ? (pe > 0 ? e / pe - 1 : NaN) : rep.egr;
  const isNew = hasPu ? (pu === 0 && u > 0) : !!rep.isNew;
  const shareChg = found.every(r => Number.isFinite(r.shareChg)) ? found.reduce((s, r) => s + r.shareChg, 0) : rep.shareChg;
  const eshareChg = found.every(r => Number.isFinite(r.eshareChg)) ? found.reduce((s, r) => s + r.eshareChg, 0) : rep.eshareChg;
  const extraAttr = enrichFn ? (enrichFn(rep.model) || {}) : {};
  const attr = Object.assign({
    BRAND: rep.brand, GROUPF: rep.group, SEG: rep.seg, SEGG: rep.segg, FB: rep.fb,
    WIDTH: rep.width, HEIGHT: rep.height, DEPTH: rep.depth, VOL: rep.vol, EEC: rep.eec, LAUNCHY: rep.launch,
  }, extraAttr);
  const orderedMembers = found.map(r => r.model);
  const seg = attr.SEG || rep.seg || '';
  const segg = attr.SEGG || rep.segg || 'other';
  const fb = attr.FB || rep.fb || '';
  return {
    id: item.id || ('lu_' + orderedMembers.join('|')),
    repModel: rep.model,
    members: orderedMembers,
    displayName: item.name || abbrevSeriesName(orderedMembers),
    customName: item.name || '',
    brand: attr.BRAND || rep.brand || '',
    group: attr.GROUPF || rep.group || '',
    seg,
    segg,
    fb,
    u, e, asp, share, eshare,
    gr, egr, isNew, shareChg, eshareChg, pidx: rep.pidx,
    rankU: rep.rankU, rankE: rep.rankE,
    vol: Number.isFinite(+attr.VOL) ? Math.round(+attr.VOL) : null,
    eec: attr.EEC && !/^(N\.A\.|UNKNOWN|\(空\))$/i.test(String(attr.EEC)) ? String(attr.EEC).trim() : '',
    dims: formatDimsMm(attr),
    dimsCompact: formatDimsCompact(attr),
    launchYm: formatLaunchYm(attr),
    wireframe: buildWireframeSpec({seg, segg, fb, attr}),
    features: formatFeatureTags(attr),
    attr,
    image: (() => {
      if(item.image) return item.image;
      if(typeof photoFn === 'function'){
        const b = attr.BRAND || rep.brand || '';
        for(const m of orderedMembers){
          const hit = photoFn(m, b);
          if(hit) return hit;
        }
      }
      return null;
    })(),
    badge: '',
  };
}

/* 轴级定向限选工具：解析选定键、跨价格档标签稳定匹配、枚举任意轴候选值与体量 */
function toPickSet(list){
  if(list instanceof Set) return list.size ? new Set([...list].map(String).filter(Boolean)) : null;
  if(!Array.isArray(list) || !list.length) return null;
  const s = new Set(list.map(v => String(v || '').trim()).filter(Boolean));
  return s.size ? s : null;
}
function matchAxisPick(meta, pickSet, axis){
  if(!pickSet || !pickSet.size) return true;
  if(!meta) return false;
  if(axis === 'price') return pickSet.has(meta.label) || pickSet.has(meta.key);
  return pickSet.has(meta.key) || pickSet.has(meta.label);
}
function listAxisValues(allRows, axis, opt){
  opt = opt || {};
  const ax = LINEUP_AXIS_IDS.has(axis) ? axis : 'fb_segg';
  const rows = Array.isArray(allRows) ? allRows : [];
  const bands = Array.isArray(opt.bands) && opt.bands.length
    ? opt.bands
    : getPriceBands(opt.priceConfig || opt.ladder || 'standard', opt.rulesetBands, rows);
  if(ax === 'price'){
    const list = bands.map((b, bi) => ({key: b.label, label: b.label, bandIdx: bi, superGroup: '', totalU: 0, totalE: 0, count: 0}));
    for(const r of rows){
      const bi = matchPriceBand(r.asp, bands);
      const hit = list[bi >= 0 ? bi : list.length - 1];
      if(hit){
        hit.totalU += r.u || 0;
        if(Number.isFinite(r.e)) hit.totalE += r.e;
        hit.count++;
      }
    }
    return list;
  }
  const map = new Map();
  for(const r of rows){
    const m = axisMetaOf(r, ax, bands);
    let item = map.get(m.key);
    if(!item){ item = {...m, totalU: 0, totalE: 0, count: 0}; map.set(m.key, item); }
    item.totalU += r.u || 0;
    if(Number.isFinite(r.e)) item.totalE += r.e;
    item.count++;
  }
  const vals = [...map.values()];
  if(ax === 'fb_segg' || ax === 'fb' || ax === 'segg' || ax === 'eec'){
    return sortAxisItems(vals, ax, opt.focusValue);
  }
  return vals.sort((a, b) => (b.totalU || 0) - (a.totalU || 0));
}

/* 一键每格自动初选 Top K（支持 2D 任意横纵轴、3D 嵌套复合列均衡配额、全轴定向限选与 Top 1–4） */
function autoPickTopPerCell(allRows, opt){
  opt = opt || {};
  const colAxis = LINEUP_AXIS_IDS.has(opt.colAxis || opt.axisMode) ? (opt.colAxis || opt.axisMode) : 'fb_segg';
  let rowAxis = LINEUP_AXIS_IDS.has(opt.rowAxis) ? opt.rowAxis : 'price';
  if(rowAxis === colAxis) rowAxis = colAxis === 'price' ? 'group' : 'price';
  let subColAxis = LINEUP_AXIS_IDS.has(opt.subColAxis) ? opt.subColAxis : '';
  if(subColAxis === colAxis || subColAxis === rowAxis) subColAxis = '';
  const bands = Array.isArray(opt.bands) && opt.bands.length ? opt.bands : getPriceBands(opt.priceConfig || opt.ladder || 'standard', opt.rulesetBands, allRows);
  const perCell = Math.max(1, Math.min(4, Number(opt.perCell) || 1));
  const rankBy = opt.rankBy || 'both'; // 'units' | 'eur' | 'both'
  const explicitMaxCols = (opt.maxCols != null && Number.isFinite(Number(opt.maxCols))) ? Math.max(1, Number(opt.maxCols)) : null;
  const maxRows = Number(opt.maxRows) || (rowAxis === 'price' ? 30 : 12);
  const pickColSet = toPickSet(opt.pickColKeys);
  const pickSubSet = subColAxis ? toPickSet(opt.pickSubKeys) : null;
  const pickRowSet = toPickSet(opt.pickRowKeys);
  const hasFilter = !!(opt.hasFilter || opt.hasSuperFilter || opt.hasSubFilter);
  const hasPick = !!(pickColSet || pickSubSet || pickRowSet);
  const uncappedCols = !!(opt.unlimitedCols || hasFilter || hasPick);

  // 统计横/纵轴各大盘体量
  const colTotals = new Map();
  const rowTotals = new Map();
  const superTotals = new Map();
  const subBySuper = new Map();
  for(const r of allRows){
    const cm = compositeColMetaOf(r, colAxis, subColAxis, bands);
    let c = colTotals.get(cm.key);
    if(!c){ c = {...cm, totalU: 0, totalE: 0}; colTotals.set(cm.key, c); }
    c.totalU += r.u || 0;
    if(Number.isFinite(r.e)) c.totalE += r.e;

    if(subColAxis){
      const sk = cm.superKey;
      let st = superTotals.get(sk);
      if(!st){ st = {...cm.superMeta, totalU: 0, totalE: 0}; superTotals.set(sk, st); }
      st.totalU += r.u || 0;
      if(Number.isFinite(r.e)) st.totalE += r.e;
      let sm = subBySuper.get(sk);
      if(!sm){ sm = new Map(); subBySuper.set(sk, sm); }
      let sb = sm.get(cm.subMeta.key);
      if(!sb){ sb = {...cm.subMeta, fullKey: cm.key, totalU: 0, totalE: 0}; sm.set(cm.subMeta.key, sb); }
      sb.totalU += r.u || 0;
      if(Number.isFinite(r.e)) sb.totalE += r.e;
    }

    const rm = axisMetaOf(r, rowAxis, bands);
    let rw = rowTotals.get(rm.key);
    if(!rw){ rw = {...rm, totalU: 0, totalE: 0}; rowTotals.set(rm.key, rw); }
    rw.totalU += r.u || 0;
    if(Number.isFinite(r.e)) rw.totalE += r.e;
  }

  let keepCols;
  if(subColAxis){
    // 3D 按实际筛选与限选列全量排布填卡；仅无筛选无限选且总列超 30 列时均衡保底取 ≤24 列防卡顿
    const expSuper = (opt.maxSuperCols != null && Number.isFinite(Number(opt.maxSuperCols))) ? Math.max(1, Number(opt.maxSuperCols)) : null;
    const expSub = (opt.maxSubCols != null && Number.isFinite(Number(opt.maxSubCols))) ? Math.max(1, Number(opt.maxSubCols)) : null;
    let maxSuper = Infinity, maxSub = Infinity;
    if(expSuper != null || expSub != null){
      maxSuper = expSuper != null ? expSuper : Infinity;
      maxSub = expSub != null ? expSub : Infinity;
    }else if(!uncappedCols && colTotals.size > 30){
      maxSuper = Math.min(superTotals.size, 6);
      maxSub = Math.max(1, Math.floor(24 / Math.max(1, maxSuper)));
    }
    const keepSupers = pickColSet
      ? new Set([...superTotals.values()].filter(s => matchAxisPick(s, pickColSet, colAxis)).map(s => s.key))
      : new Set(sortAxisItems([...superTotals.values()], colAxis, opt.focusValue).slice(0, maxSuper).map(s => s.key));
    if(opt.includeSuperCols && !pickColSet) opt.includeSuperCols.forEach(k => keepSupers.add(k));
    keepCols = new Set();
    for(const sk of keepSupers){
      const sm = subBySuper.get(sk);
      if(!sm) continue;
      const topSubs = pickSubSet
        ? [...sm.values()].filter(s => matchAxisPick(s, pickSubSet, subColAxis))
        : sortAxisItems([...sm.values()], subColAxis, opt.focusValue).slice(0, maxSub);
      topSubs.forEach(s => keepCols.add(s.fullKey));
    }
  }else{
    const effMaxCols = explicitMaxCols != null
      ? explicitMaxCols
      : ((uncappedCols || colTotals.size <= 30) ? Infinity : 24);
    keepCols = pickColSet
      ? new Set([...colTotals.values()].filter(c => matchAxisPick(c, pickColSet, colAxis)).map(c => c.key))
      : new Set(sortAxisItems([...colTotals.values()], colAxis, opt.focusValue).slice(0, effMaxCols).map(c => c.key));
  }
  if(opt.includeCols && !pickColSet && !pickSubSet) opt.includeCols.forEach(k => keepCols.add(k));
  const keepRows = pickRowSet
    ? new Set([...rowTotals.values()].filter(r => matchAxisPick(r, pickRowSet, rowAxis)).map(r => r.key))
    : new Set(sortAxisItems([...rowTotals.values()], rowAxis, opt.focusValue).slice(0, maxRows).map(r => r.key));
  if(opt.includeRows && !pickRowSet) opt.includeRows.forEach(k => keepRows.add(k));

  const excludeCells = opt.excludeCells instanceof Set ? opt.excludeCells : null;
  const excludeModels = opt.excludeModels instanceof Set ? opt.excludeModels : null;
  const buckets = new Map();
  for(const r of allRows){
    if(excludeModels && excludeModels.has(r.model)) continue;
    const cm = compositeColMetaOf(r, colAxis, subColAxis, bands);
    if(!keepCols.has(cm.key)) continue;
    const rm = axisMetaOf(r, rowAxis, bands);
    if(!keepRows.has(rm.key)) continue;
    const bk = `${cm.key}@@${rm.key}`;
    if(excludeCells && (excludeCells.has(bk) || (rowAxis === 'price' && excludeCells.has(`${cm.key}@@${rm.bandIdx}`)))) continue;
    let arr = buckets.get(bk);
    if(!arr){ arr = []; buckets.set(bk, arr); }
    arr.push(r);
  }

  const picked = [];
  const seen = new Set();
  for(const arr of buckets.values()){
    const byU = arr.slice().sort((a, b) => (b.u || 0) - (a.u || 0));
    const byE = arr.slice().sort((a, b) => (b.e || 0) - (a.e || 0));
    const cands = [];
    if(rankBy === 'eur'){
      cands.push(...byE.slice(0, perCell));
    }else if(rankBy === 'units'){
      cands.push(...byU.slice(0, perCell));
    }else{
      for(let i = 0; i < perCell && i < byU.length; i++){
        if(!cands.includes(byU[i])) cands.push(byU[i]);
        if(cands.length < perCell && byE[i] && !cands.includes(byE[i])) cands.push(byE[i]);
      }
    }
    for(const r of cands.slice(0, perCell)){
      if(!seen.has(r.model)){
        seen.add(r.model);
        picked.push({id: 'lu_' + r.model, members: [r.model]});
      }
    }
  }
  return picked;
}

/* 构建完整的对阵矩阵数据模型（支持 2D 任意横纵轴、3D 嵌套复合列与可配置行头指标，供 Web/PNG/PPTX/Excel 共用） */
function buildMatrix(items, allScopeRows, opt){
  opt = opt || {};
  const colAxis = LINEUP_AXIS_IDS.has(opt.colAxis || opt.axisMode) ? (opt.colAxis || opt.axisMode) : 'fb_segg';
  let rowAxis = LINEUP_AXIS_IDS.has(opt.rowAxis) ? opt.rowAxis : 'price';
  if(rowAxis === colAxis) rowAxis = colAxis === 'price' ? 'group' : 'price';
  let subColAxis = LINEUP_AXIS_IDS.has(opt.subColAxis) ? opt.subColAxis : '';
  if(subColAxis === colAxis || subColAxis === rowAxis) subColAxis = '';
  const bandInfo = normBandInfo(opt.bandInfo);
  const pickColSet = toPickSet(opt.pickColKeys);
  const pickSubSet = subColAxis ? toPickSet(opt.pickSubKeys) : null;
  const pickRowSet = toPickSet(opt.pickRowKeys);
  const pickDenomMode = opt.pickDenomMode === 'picked' ? 'picked' : 'market';
  const hasAnyPicks = !!(pickColSet || pickSubSet || pickRowSet);
  const hasPricePick = !!((colAxis === 'price' && pickColSet) || (subColAxis === 'price' && pickSubSet) || (rowAxis === 'price' && pickRowSet));
  const rowMap = new Map(allScopeRows.map(r => [r.model, r]));
  const pickedRowsForBands = (items || []).flatMap(it => (it.members || [it.model]).map(m => rowMap.get(m)).filter(Boolean));
  const bands = getPriceBands(opt.priceConfig || opt.ladder || 'standard', opt.rulesetBands, (!hasPricePick && pickedRowsForBands.length) ? pickedRowsForBands : allScopeRows);
  const emptyRowsMode = ['trim', 'hide', 'all'].includes(opt.emptyRowsMode)
    ? opt.emptyRowsMode
    : (opt.hideEmptyRows === false ? 'all' : 'hide');

  const rowMatchesPicks = r => {
    if(pickColSet && !matchAxisPick(axisMetaOf(r, colAxis, bands), pickColSet, colAxis)) return false;
    if(pickSubSet && !matchAxisPick(axisMetaOf(r, subColAxis, bands), pickSubSet, subColAxis)) return false;
    if(pickRowSet && !matchAxisPick(axisMetaOf(r, rowAxis, bands), pickRowSet, rowAxis)) return false;
    return true;
  };
  const statsRows = (pickDenomMode === 'picked' && hasAnyPicks) ? allScopeRows.filter(rowMatchesPicks) : allScopeRows;

  // 1. 统计各列/各行及一级分组大盘分母（默认 market 保留全范围大盘；picked 仅算所选对象合计）
  const colMap = new Map();
  const superMktMap = new Map();
  const rowAxisMap = new Map();
  const cellMkt = new Map();
  for(const r of statsRows){
    const cm = compositeColMetaOf(r, colAxis, subColAxis, bands);
    let c = colMap.get(cm.key);
    if(!c){ c = {...cm, totalU: 0, totalE: 0, shownU: 0, shownE: 0, modelCount: 0, cards: []}; colMap.set(cm.key, c); }
    c.totalU += r.u || 0;
    if(Number.isFinite(r.e)) c.totalE += r.e;
    c.modelCount++;
    if(cm.superGroup){
      const sgKey = cm.superKey || cm.superGroup;
      superMktMap.set(sgKey, (superMktMap.get(sgKey) || 0) + (r.u || 0));
    }

    const rm = axisMetaOf(r, rowAxis, bands);
    let rw = rowAxisMap.get(rm.key);
    if(!rw){ rw = {...rm, totalU: 0, totalE: 0}; rowAxisMap.set(rm.key, rw); }
    rw.totalU += r.u || 0;
    if(Number.isFinite(r.e)) rw.totalE += r.e;

    const ck = `${cm.key}@@${rm.key}`;
    let cmk = cellMkt.get(ck);
    if(!cmk){ cmk = {u: 0, e: 0}; cellMkt.set(ck, cmk); }
    cmk.u += r.u || 0;
    if(Number.isFinite(r.e)) cmk.e += r.e;
  }

  // 2. 将选中的型号/系列解析为最新数据卡片，归入对应横轴列与纵轴行（若轴有限选则只保留命中对象）
  const cards = [];
  const usedCols = new Set();
  const usedRows = new Set();
  for(const item of (items || [])){
    const card = buildSeriesCard(item, rowMap, opt.enrichFn, opt.photoFn);
    if(!card) continue;
    const cm = compositeColMetaOf(card, colAxis, subColAxis, bands);
    const rm = axisMetaOf(card, rowAxis, bands);
    if(pickColSet && !matchAxisPick(subColAxis ? cm.superMeta : cm, pickColSet, colAxis)) continue;
    if(pickSubSet && !matchAxisPick(cm.subMeta, pickSubSet, subColAxis)) continue;
    if(pickRowSet && !matchAxisPick(rm, pickRowSet, rowAxis)) continue;
    card.colKey = cm.key;
    card.rowKey = rm.key;
    card.bandIdx = rowAxis === 'price' ? rm.bandIdx : -1;
    let c = colMap.get(cm.key);
    if(!c){ c = {...cm, totalU: card.u, totalE: card.e || 0, shownU: 0, shownE: 0, modelCount: card.members.length, cards: []}; colMap.set(cm.key, c); }
    c.shownU += card.u || 0;
    if(Number.isFinite(card.e)) c.shownE += card.e;
    c.cards.push(card);
    usedCols.add(cm.key);
    if(!rowAxisMap.has(rm.key)) rowAxisMap.set(rm.key, {...rm, totalU: card.u, totalE: card.e || 0});
    usedRows.add(rm.key);
    cards.push(card);
  }

  // 3. 计算关注对象与每列内「量额双首 / 销量第1 / 销额第1」徽章与覆盖率
  const multiBrand = new Set(cards.map(c => String(c.brand || '').trim().toUpperCase()).filter(Boolean)).size > 1;
  const focusRaw = String(opt.focusValue || '').trim();
  const hasHaier = cards.some(c => /haier/i.test(c.brand || '') || /haier/i.test(c.group || ''));
  const focusLabel = focusRaw || (multiBrand && hasHaier ? 'Haier' : '');
  const fvLower = focusLabel.toLowerCase();
  const matchFocus = r => {
    if(!fvLower) return false;
    const b = String(r.brand || '').toLowerCase();
    const g = String(r.group || '').toLowerCase();
    return b === fvLower || g === fvLower || (fvLower === 'haier' && (/haier/i.test(b) || /haier/i.test(g)));
  };
  if(fvLower){
    for(const card of cards) card.isFocus = matchFocus(card);
  }

  let activeCols;
  const usedSupers = subColAxis ? new Set([...colMap.values()].filter(c => usedCols.has(c.key)).map(c => c.superKey)) : null;
  const rawActiveCols = (pickColSet || pickSubSet)
    ? [...colMap.values()].filter(c => {
        const okCol = !pickColSet || matchAxisPick(subColAxis ? c.superMeta : c, pickColSet, colAxis);
        const okSub = !pickSubSet || matchAxisPick(c.subMeta, pickSubSet, subColAxis);
        if(!okCol || !okSub) return false;
        if(!subColAxis) return true;
        if(pickColSet && pickSubSet) return true;
        if(pickColSet && !pickSubSet) return !usedCols.size || usedCols.has(c.key);
        return !usedSupers.size || usedSupers.has(c.superKey);
      })
    : [...colMap.values()].filter(c => usedCols.has(c.key));
  if(subColAxis){
    // 3D 分层排序：先按一级分组（colAxis）排序，再在每个一级组内按二级子列（subColAxis，关注对象置顶）排序
    const bySuper = new Map();
    for(const c of rawActiveCols){
      const sk = c.superKey || c.superGroup || '';
      let g = bySuper.get(sk);
      if(!g){ g = {...c.superMeta, totalU: superMktMap.get(sk) || 0, cols: []}; bySuper.set(sk, g); }
      g.cols.push(c);
    }
    const orderedSupers = sortAxisItems([...bySuper.values()], colAxis, focusLabel);
    activeCols = [];
    for(const g of orderedSupers){
      const subSorted = sortAxisItems(g.cols.map(c => ({...c.subMeta, _col: c, totalU: c.totalU})), subColAxis, focusLabel);
      subSorted.forEach(s => activeCols.push(s._col));
    }
  }else{
    activeCols = sortAxisItems(rawActiveCols, colAxis, focusLabel);
  }
  if(Array.isArray(opt.colOrder) && opt.colOrder.length){
    const idxMap = new Map(opt.colOrder.map((k, i) => [k, i]));
    const baseIdx = new Map(activeCols.map((c, i) => [c.key, i]));
    activeCols = activeCols.slice().sort((a, b) => {
      const ia = idxMap.has(a.key) ? idxMap.get(a.key) : 10000 + baseIdx.get(a.key);
      const ib = idxMap.has(b.key) ? idxMap.get(b.key) : 10000 + baseIdx.get(b.key);
      return ia - ib;
    });
  }
  for(const c of activeCols){
    c.coverageU = c.totalU > 0 ? Math.min(1, c.shownU / c.totalU) : 0;
    c.coverageE = c.totalE > 0 ? Math.min(1, c.shownE / c.totalE) : 0;
    if(c.cards.length){
      const topU = c.cards.slice().sort((a, b) => (b.u || 0) - (a.u || 0))[0];
      const topE = c.cards.slice().sort((a, b) => (b.e || 0) - (a.e || 0))[0];
      if(topU && topE && topU === topE && topU.u > 0){
        topU.badge = '量额双首';
      }else{
        if(topU && topU.u > 0) topU.badge = '销量第1';
        if(topE && Number.isFinite(topE.e) && topE.e > 0) topE.badge = '销额第1';
      }
    }
  }

  // 4. 组装双层表头分组（2D fb_segg/seg 或 3D 一级列 × 二级子列），标注分组起点分隔线与柔色序号
  const superGroups = [];
  activeCols.forEach((c, ci) => {
    const sg = c.superGroup || '';
    const sgKey = c.superKey || sg;
    const last = superGroups[superGroups.length - 1];
    if(last && last.label === sg){
      last.span++;
      c.groupStart = false;
      c.sgTone = last.toneIdx;
    }else{
      const toneIdx = superGroups.length % 4;
      superGroups.push({label: sg, superKey: sgKey, span: 1, totalU: superMktMap.get(sgKey) || 0, shareU: 0, toneIdx});
      c.groupStart = ci > 0 && !!sg;
      c.sgTone = toneIdx;
    }
  });
  const hasSuperGroups = superGroups.some(g => g.label);

  // 5. 组装纵轴行列表（价格档或任意分类轴）并计算全套大盘量/额/同比/均价/款数/覆盖率指标
  let rowDefs;
  if(rowAxis === 'price'){
    rowDefs = bands
      .map((b, bi) => ({rowKey: 'p_' + bi, bandIdx: bi, band: b}))
      .filter(rd => !pickRowSet || matchAxisPick({key: rd.rowKey, label: rd.band.label}, pickRowSet, 'price'));
  }else{
    const allRowVals = [...rowAxisMap.values()];
    const pool = pickRowSet
      ? sortAxisItems(allRowVals.filter(rw => matchAxisPick(rw, pickRowSet, rowAxis)), rowAxis, focusLabel)
      : (emptyRowsMode === 'all'
          ? sortAxisItems(allRowVals, rowAxis, focusLabel).slice(0, 24)
          : sortAxisItems(allRowVals.filter(rw => usedRows.has(rw.key)), rowAxis, focusLabel));
    rowDefs = pool.map((rw, ri) => ({
      rowKey: rw.key,
      bandIdx: ri,
      band: {key: rw.key, label: rw.label, superGroup: rw.superGroup || '', lo: null, hi: null},
    }));
  }
  const rowIdxByKey = new Map(rowDefs.map((rd, i) => [rd.rowKey, i]));
  for(const card of cards){
    if(rowIdxByKey.has(card.rowKey)) card.bandIdx = rowIdxByKey.get(card.rowKey);
  }

  let totalScopeU = 0, totalScopeE = 0;
  const rowTotalsMap = new Map();
  rowDefs.forEach(rd => rowTotalsMap.set(rd.rowKey, {u: 0, e: 0, pu: 0, pe: 0, hasPu: false, hasPe: false, focusU: 0, focusE: 0, models: 0}));
  for(const r of statsRows){
    const ru = Number.isFinite(r.u) ? r.u : 0;
    const re = Number.isFinite(r.e) ? r.e : 0;
    totalScopeU += ru;
    totalScopeE += re;
    const rm = axisMetaOf(r, rowAxis, bands);
    const bt = rowTotalsMap.get(rm.key);
    if(bt){
      bt.u += ru;
      bt.e += re;
      bt.models++;
      if(Number.isFinite(r.pu)){ bt.pu += r.pu; bt.hasPu = true; }
      if(Number.isFinite(r.pe)){ bt.pe += r.pe; bt.hasPe = true; }
      if(fvLower && matchFocus(r)){ bt.focusU += ru; bt.focusE += re; }
    }
  }

  const allRows = rowDefs.map(rd => {
    let shownU = 0, shownE = 0;
    const cells = activeCols.map(c => {
      const list = c.cards.filter(card => card.rowKey === rd.rowKey).sort((a, b2) => (b2.u || 0) - (a.u || 0));
      list.forEach(card => { shownU += card.u || 0; if(Number.isFinite(card.e)) shownE += card.e; });
      const cmk = cellMkt.get(`${c.key}@@${rd.rowKey}`);
      return {colKey: c.key, rowKey: rd.rowKey, cards: list, mktU: cmk ? cmk.u : 0, mktE: cmk ? cmk.e : 0};
    });
    const hasAny = cells.some(cell => cell.cards.length > 0);
    const bt = rowTotalsMap.get(rd.rowKey) || {u: 0, e: 0, pu: 0, pe: 0, hasPu: false, hasPe: false, focusU: 0, focusE: 0, models: 0};
    const bandMktU = bt.u, bandMktE = bt.e;
    const bandShareU = totalScopeU > 0 ? bandMktU / totalScopeU : 0;
    const bandShareE = totalScopeE > 0 ? bandMktE / totalScopeE : 0;
    const bandFocusU = bt.focusU, bandFocusE = bt.focusE;
    const bandFocusShareU = (focusLabel && bandMktU > 0) ? (bandFocusU / bandMktU) : null;
    const bandFocusShareE = (focusLabel && bandMktE > 0) ? (bandFocusE / bandMktE) : null;
    const bandYoyU = bt.hasPu && bt.pu > 0 ? (bandMktU / bt.pu - 1) : NaN;
    const bandYoyE = bt.hasPe && bt.pe > 0 ? (bandMktE / bt.pe - 1) : NaN;
    const bandAsp = bandMktU > 0 && bandMktE > 0 ? (bandMktE / bandMktU) : NaN;
    const bandCovU = bandMktU > 0 ? Math.min(1, shownU / bandMktU) : 0;
    const bandCovE = bandMktE > 0 ? Math.min(1, shownE / bandMktE) : 0;
    return {
      rowKey: rd.rowKey, band: rd.band, bandIdx: rd.bandIdx, cells, isEmpty: !hasAny,
      bandMktU, bandMktE, bandShareU, bandShareE,
      bandFocusU, bandFocusE, bandFocusShareU, bandFocusShareE,
      bandYoyU, bandYoyE, bandAsp, bandModels: bt.models,
      bandShownU: shownU, bandShownE: shownE, bandCovU, bandCovE,
    };
  });
  const maxBandShareU = allRows.reduce((mx, r) => Math.max(mx, r.bandShareU || 0), 0);
  const maxBandShareE = allRows.reduce((mx, r) => Math.max(mx, r.bandShareE || 0), 0);
  const rows = pickRowSet
    ? (emptyRowsMode === 'hide' ? allRows.filter(r => !r.isEmpty) : allRows)
    : (rowAxis === 'price' ? filterMatrixRows(allRows, emptyRowsMode) : (emptyRowsMode === 'all' ? allRows : allRows.filter(r => !r.isEmpty)));
  activeCols.forEach(c => {
    c.shareU = totalScopeU > 0 ? c.totalU / totalScopeU : 0;
    c.shareE = totalScopeE > 0 ? c.totalE / totalScopeE : 0;
  });
  if(totalScopeU > 0){
    superGroups.forEach(g => { g.shareU = g.totalU > 0 ? g.totalU / totalScopeU : 0; });
  }

  const totalMembers = cards.reduce((s, c) => s + c.members.length, 0);
  return {
    axisMode: colAxis,
    colAxis,
    subColAxis: subColAxis || '',
    rowAxis,
    colAxisLabel: axisLabelOf(colAxis),
    subColAxisLabel: subColAxis ? axisLabelOf(subColAxis) : '',
    rowAxisLabel: axisLabelOf(rowAxis),
    bandInfo,
    ladderId: (opt.priceConfig && opt.priceConfig.mode) || (typeof opt.ladder === 'string' ? opt.ladder : 'standard'),
    emptyRowsMode,
    pickDenomMode,
    hasAxisPicks: hasAnyPicks,
    multiBrand,
    focusLabel,
    totalScopeU,
    totalScopeE,
    totalScopeModels: statsRows.length,
    maxBandShareU,
    maxBandShareE,
    bands,
    cols: activeCols,
    superGroups: hasSuperGroups ? superGroups : [],
    rows,
    cards,
    seriesCount: cards.length,
    memberCount: totalMembers,
  };
}

/* 构建横向参数 PK 数据结构（供 Web 参数 PK 视图、报告内嵌 PK 节、原生 PPTX PK 页共用） */
function buildPkTable(matrix, opt){
  opt = opt || {};
  const allCards = (matrix && matrix.cards) || [];
  const selSet = opt.selectedIds && opt.selectedIds.length ? new Set(opt.selectedIds) : null;
  const maxCards = Math.max(2, Math.min(8, Number(opt.maxCards) || 6));
  let cards = selSet && selSet.size >= 2
    ? allCards.filter(c => selSet.has(c.id))
    : allCards.slice().sort((a, b) => (b.u || 0) - (a.u || 0)).slice(0, maxCards);
  if(cards.length < 2) return null;

  let refCard = cards.find(c => c.id === opt.refId);
  if(!refCard) refCard = cards.find(c => /haier/i.test(c.brand || '') || /haier/i.test(c.group || '')) || cards[0];
  if(Array.isArray(opt.orderIds) && opt.orderIds.length){
    const idxMap = new Map(opt.orderIds.map((id, i) => [id, i]));
    cards = cards.slice().sort((a, b) => (idxMap.has(a.id) ? idxMap.get(a.id) : 999) - (idxMap.has(b.id) ? idxMap.get(b.id) : 999)).slice(0, maxCards);
  }else{
    cards = [refCard, ...cards.filter(c => c.id !== refCard.id)].slice(0, maxCards);
  }

  const fmtInt = v => Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : '—';
  const fmtPct = v => Number.isFinite(v) ? (v * 100).toFixed(1) + '%' : '—';
  const fmtGr  = c => c.isNew ? '新品' : Number.isFinite(c.gr) ? `${c.gr >= 0 ? '+' : ''}${(c.gr * 100).toFixed(1)}%` : '—';
  const fmtEur = v => !Number.isFinite(v) ? '—' : Math.abs(v) >= 1e6 ? `€${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e4 ? `€${(v / 1e4).toFixed(1)}万` : `€${Math.round(v).toLocaleString('en-US')}`;
  const deltaAsp = c => {
    if(c === refCard || !Number.isFinite(c.asp) || !Number.isFinite(refCard.asp) || refCard.asp <= 0) return '';
    const d = Math.round(c.asp - refCard.asp), p = Math.round((c.asp / refCard.asp - 1) * 100);
    return ` (${d >= 0 ? '+€' : '-€'}${Math.abs(d)} / ${p >= 0 ? '+' : ''}${p}%)`;
  };
  const ppl = c => (c.vol && Number.isFinite(c.asp)) ? `€${(c.asp / c.vol).toFixed(2)}/L` : '—';
  const attrVal = (c, k, suf) => {
    const v = c.attr && c.attr[k];
    if(v == null || v === '' || /^(N\.?A\.?|UNKNOWN|NOT APPLICABLE)$/i.test(String(v).trim())) return '—';
    return suf ? `${Math.round(+v) || v}${suf}` : String(v).trim();
  };
  const featVal = (c, k) => {
    const v = c.attr && c.attr[k];
    if(v == null) return '—';
    return YES(v) ? '✓ 有' : '–';
  };

  const specGroups = [
    ['市场表现', [
      ['加权均价', c => (Number.isFinite(c.asp) ? `€${Math.round(c.asp)}` : '—') + deltaAsp(c), true],
      ['销量', c => `${fmtInt(c.u)} 台`],
      ['销量份额', c => fmtPct(c.share)],
      ['销量同比', fmtGr],
      ['销售额', c => fmtEur(c.e)],
      ['型号 PI', c => Number.isFinite(c.pidx) ? String(Math.round(c.pidx)) : '—'],
      ['每升单价', ppl],
    ]],
    ['规格参数', [
      ['集团 / 品牌', c => `${c.group || '—'} / ${c.brand || '—'}`],
      ['分类 / F·B', c => `${c.seg || '—'} · ${c.fb || '—'}`],
      ['尺寸（宽×深×高）', c => c.dims || '—'],
      ['总容积', c => c.vol ? `${c.vol} L` : '—'],
      ['冷藏 / 冷冻容积', c => `${attrVal(c, 'VOLFRIG', 'L')} / ${attrVal(c, 'VOLFRZ', 'L')}`],
      ['能效等级', c => c.eec || '—'],
      ['年耗电 / 噪音', c => `${attrVal(c, 'KWH', ' kWh')} · ${attrVal(c, 'NOISEDB', ' dB')}`],
      ['结构 / 门数', c => [attrVal(c, 'DOORS', '门'), attrVal(c, 'FREEZPOS'), attrVal(c, 'MOUNT')].filter(x => x !== '—').join(' · ') || '—'],
      ['外观颜色', c => [attrVal(c, 'FRONT'), attrVal(c, 'COLOR')].filter(x => x !== '—').join(' · ') || '—'],
      ['上市时间', c => attrVal(c, 'FIRST')],
    ]],
    ['核心配置', [
      ['无霜', c => featVal(c, 'NOFROST')],
      ['变频', c => featVal(c, 'INVERTER')],
      ['0°C 保鲜', c => featVal(c, 'ZERO')],
      ['制冰', c => featVal(c, 'ICE')],
      ['饮水', c => featVal(c, 'WATER')],
      ['显示屏', c => featVal(c, 'DISPLAY')],
      ['智能互联', c => featVal(c, 'SMART')],
      ['门中门', c => featVal(c, 'DID')],
    ]],
  ];

  const rows = [];
  for(const [group, defs] of specGroups){
    for(const [label, fn, alwaysShow] of defs){
      const vals = cards.map(fn);
      if(vals.every(v => v === '—' || v === '— / —' || v === '— · —')) continue;
      const norm = vals.map(v => String(v).replace(/\s*\([^)]*\)$/, ''));
      const diff = new Set(norm).size > 1;
      if(opt.diffOnly && !diff && !alwaysShow) continue;
      rows.push({group, label, vals, diff});
    }
  }

  return {
    refId: refCard.id,
    cards: cards.map(c => ({id: c.id, brand: c.brand, group: c.group, displayName: c.displayName, members: c.members, asp: c.asp, u: c.u})),
    rows,
  };
}

/* 统一列头指标文案（消除把覆盖率误读为份额的歧义；Web / PNG / PPTX 共用） */
function formatColStatLabel(col, matrix, opt){
  opt = opt || {};
  const isPickedDenom = !!(matrix && matrix.pickDenomMode === 'picked' && matrix.hasAxisPicks);
  const shareTag = isPickedDenom ? '占选' : '占盘';
  const shareShort = isPickedDenom ? '选' : '份';
  const totalU = Number(col && col.totalU) || 0;
  const sharePct = Math.max(0, Math.min(100, ((col && col.shareU) || 0) * 100));
  const covPct = Math.max(0, Math.min(100, ((col && col.coverageU) || 0) * 100));
  if(opt.mode === 'export'){
    const cw = Number(opt.colWidthIn) || 1.4;
    const uStr = formatUnitsShort(totalU);
    if(cw >= 1.32) return `${uStr} · ${shareTag}${sharePct.toFixed(0)}% · 覆${covPct.toFixed(0)}%`;
    if(cw >= 0.98) return `${uStr}·${shareShort}${Math.round(sharePct)}%·覆${Math.round(covPct)}%`;
    return `${uStr}·覆${Math.round(covPct)}%`;
  }
  if(opt.compact){
    return `${formatUnitsShort(totalU)} · ${shareShort}${sharePct.toFixed(0)}% · 覆${covPct.toFixed(0)}%`;
  }
  return `${Math.round(totalU).toLocaleString('en-US')} 台 · ${shareTag} ${sharePct.toFixed(1)}% · 覆盖 ${covPct.toFixed(1)}%`;
}

const api = {
  PRICE_LADDERS,
  LINEUP_AXES,
  LINEUP_3D_PRESETS,
  BAND_INFO_FIELDS,
  BAND_INFO_PRESETS,
  DEFAULT_BAND_INFO,
  normBandInfo,
  bandInfoSubtitle,
  buildRowHeaderLines,
  axisLabelOf,
  axisMetaOf,
  compositeColMetaOf,
  listAxisValues,
  sortAxisItems,
  CARD_TONES,
  CARD_FIELD_MAX,
  CARD_FIELDS,
  CARD_PRESETS,
  DEFAULT_CARD_PREFS,
  normCardPrefs,
  cardShowBrand,
  buildCardLines,
  compactCardLines,
  buildWireframeSpec,
  computeWireframeBox,
  filterMatrixRows,
  parsePriceEdges,
  edgesFromBands,
  bandsFromEdges,
  bandsFromStep,
  getPriceBands,
  matchPriceBand,
  colMetaOf,
  abbrevSeriesName,
  formatDimsMm,
  formatDimsCompact,
  formatLaunchYm,
  parseLaunchYearMonth,
  SPOTLIGHT_LENSES,
  matchSpotlightLenses,
  summarizeSpotlightLenses,
  formatUnitsShort,
  formatEurShort,
  formatColStatLabel,
  formatFeatureTags,
  normModelKey,
  PHOTO_VIEW_PRESETS,
  detectPhotoView,
  stripPhotoFilename,
  matchPhotoFilename,
  autoPickTopPerCell,
  buildMatrix,
  buildPkTable,
};
if(typeof module !== 'undefined' && module.exports) module.exports = api;
else root.AnyDLineup = api;
})(globalThis);
