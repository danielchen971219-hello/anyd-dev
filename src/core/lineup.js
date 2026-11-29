/* src/lineup.js */
/* AnyD 多维分析工作台 · 产品阵容与竞品对阵核心引擎（纯逻辑，零 DOM 依赖，可独立单测）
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
  wfTrueScale: false,
  brandMode: 'auto',
  fields: ['model', 'eecVol', 'dims', 'asp', 'units', 'launch'],
  showYoy: false,
  emptyRowsMode: 'trim',
  focusHighlight: true,
  showOppGaps: false,
  pptMaxPerCell: 3,
  pptWeightedCols: true,
  pptAutoRowPaginate: true,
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
  return {
    wireframe: r.wireframe !== false,
    wfTrueScale: !!r.wfTrueScale,
    brandMode: ['auto', 'show', 'hide'].includes(r.brandMode) ? r.brandMode : 'auto',
    fields: fields.length ? fields : DEFAULT_CARD_PREFS.fields.slice(),
    showYoy: !!r.showYoy,
    emptyRowsMode: ['trim', 'hide', 'all'].includes(r.emptyRowsMode) ? r.emptyRowsMode : 'trim',
    focusHighlight: r.focusHighlight !== false,
    showOppGaps: !!r.showOppGaps,
    pptMaxPerCell: Math.max(1, Math.min(4, Number(r.pptMaxPerCell) || 3)),
    pptWeightedCols: r.pptWeightedCols !== false,
    pptAutoRowPaginate: r.pptAutoRowPaginate !== false,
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

/* 横轴列键与两层分组规则 */
const SEGG_ORDER = ['BM', 'TM', '单门', '多门', 'SBS', 'other'];
const SEGG_DISPLAY = {BM: 'BM 下冷冻', TM: 'TM 上冷冻', '单门': 'SD 单门', '多门': 'MD 多门', SBS: 'SBS 对开门', other: '其他'};
const FB_ORDER = ['FS', 'BI', ''];
const FB_DISPLAY = {FS: '自由式', BI: '嵌入式', '': '其他'};

function colMetaOf(row, axisMode){
  if(axisMode === 'group'){
    const g = String(row.group || 'other');
    return {key: g, label: g, superGroup: ''};
  }
  if(axisMode === 'brand'){
    const b = String(row.brand || 'other');
    return {key: b, label: b, superGroup: ''};
  }
  if(axisMode === 'seg'){
    const s = String(row.seg || 'other');
    return {key: s, label: s, superGroup: String(row.segg || '')};
  }
  // 默认 fb_segg：自由式 / 嵌入式 × 大类（与 Beko 集团产品阵容完全一致）
  const fbRaw = String(row.fb || '').toUpperCase();
  const fb = fbRaw === 'BI' ? 'BI' : fbRaw === 'FS' ? 'FS' : '';
  const segg = String(row.segg || 'other');
  const superGroup = FB_DISPLAY[fb] || '其他';
  const label = SEGG_DISPLAY[segg] || segg;
  return {key: `${fb || 'OT'}|${segg}`, label, superGroup, fb, segg};
}

function sortColumns(cols, axisMode, focusValue){
  if(axisMode === 'fb_segg'){
    const fbRank = fb => { const i = FB_ORDER.indexOf(fb); return i < 0 ? 99 : i; };
    const sgRank = sg => { const i = SEGG_ORDER.indexOf(sg); return i < 0 ? 99 : i; };
    return cols.sort((a, b) => (fbRank(a.fb) - fbRank(b.fb)) || (sgRank(a.segg) - sgRank(b.segg)) || (b.totalU - a.totalU));
  }
  if(axisMode === 'seg'){
    const sgRank = sg => { const i = SEGG_ORDER.indexOf(sg); return i < 0 ? 99 : i; };
    return cols.sort((a, b) => (sgRank(a.superGroup) - sgRank(b.superGroup)) || (b.totalU - a.totalU));
  }
  // group / brand：关注对象置顶第一列，其余按大盘销量降序
  const fv = String(focusValue || '').toLowerCase();
  return cols.sort((a, b) => {
    const af = fv && a.key.toLowerCase() === fv ? 0 : 1;
    const bf = fv && b.key.toLowerCase() === fv ? 0 : 1;
    if(af !== bf) return af - bf;
    return b.totalU - a.totalU;
  });
}

/* 合并同一系列的多款成员型号（计算总销量/总销额/加权均价，保留主销代表机规格） */
function buildSeriesCard(item, rowMap, enrichFn){
  const memberNames = (item.members && item.members.length ? item.members : [item.model]).filter(Boolean);
  const found = memberNames.map(m => rowMap.get(m)).filter(Boolean);
  if(!found.length) return null;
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
    image: item.image || null,
    badge: '',
  };
}

/* 一键每格自动初选 Top K（按当前筛选范围内所有型号，不重复选入） */
function autoPickTopPerCell(allRows, opt){
  opt = opt || {};
  const axisMode = opt.axisMode || 'fb_segg';
  const bands = getPriceBands(opt.priceConfig || opt.ladder || 'standard', opt.rulesetBands, allRows);
  const perCell = Math.max(1, Math.min(3, Number(opt.perCell) || 1));
  const rankBy = opt.rankBy || 'both'; // 'units' | 'eur' | 'both'
  const maxCols = Number(opt.maxCols) || (axisMode === 'fb_segg' ? 10 : 8);

  // 先统计每列大盘总量，限制最多列数避免画布过宽
  const colTotals = new Map();
  for(const r of allRows){
    const cm = colMetaOf(r, axisMode);
    let c = colTotals.get(cm.key);
    if(!c){ c = {...cm, totalU: 0, totalE: 0}; colTotals.set(cm.key, c); }
    c.totalU += r.u || 0;
    if(Number.isFinite(r.e)) c.totalE += r.e;
  }
  const keepCols = new Set(sortColumns([...colTotals.values()], axisMode, opt.focusValue).slice(0, maxCols).map(c => c.key));

  const buckets = new Map();
  for(const r of allRows){
    const cm = colMetaOf(r, axisMode);
    if(!keepCols.has(cm.key)) continue;
    const bi = matchPriceBand(r.asp, bands);
    if(bi < 0) continue;
    const bk = `${cm.key}@@${bi}`;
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
      // 量额双榜：先取量榜前 perCell，再补额榜第 1（总数不超过 perCell）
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

/* 构建完整的二维对阵矩阵数据模型（同时供 Web 画布渲染、参数 PK 表、Excel 和原生 PPTX 导出消费） */
function buildMatrix(items, allScopeRows, opt){
  opt = opt || {};
  const axisMode = opt.axisMode || 'fb_segg';
  const rowMap = new Map(allScopeRows.map(r => [r.model, r]));
  const pickedRowsForBands = (items || []).flatMap(it => (it.members || [it.model]).map(m => rowMap.get(m)).filter(Boolean));
  const bands = getPriceBands(opt.priceConfig || opt.ladder || 'standard', opt.rulesetBands, pickedRowsForBands.length ? pickedRowsForBands : allScopeRows);
  const emptyRowsMode = ['trim', 'hide', 'all'].includes(opt.emptyRowsMode)
    ? opt.emptyRowsMode
    : (opt.hideEmptyRows === false ? 'all' : 'hide');

  // 1. 统计当前范围各列真实大盘（分母）及每个 (列, 价位档) 的全市场大盘量额（用于空白格机会带提示）
  const colMap = new Map();
  const cellMkt = new Map();
  for(const r of allScopeRows){
    const cm = colMetaOf(r, axisMode);
    let c = colMap.get(cm.key);
    if(!c){ c = {...cm, totalU: 0, totalE: 0, shownU: 0, shownE: 0, cards: []}; colMap.set(cm.key, c); }
    c.totalU += r.u || 0;
    if(Number.isFinite(r.e)) c.totalE += r.e;
    const bi = matchPriceBand(r.asp, bands);
    if(bi >= 0){
      const ck = `${cm.key}@@${bi}`;
      let cmk = cellMkt.get(ck);
      if(!cmk){ cmk = {u: 0, e: 0}; cellMkt.set(ck, cmk); }
      cmk.u += r.u || 0;
      if(Number.isFinite(r.e)) cmk.e += r.e;
    }
  }

  // 2. 将选中的型号/系列解析为最新数据卡片，归入对应列与价位行
  const cards = [];
  const usedCols = new Set();
  for(const item of (items || [])){
    const card = buildSeriesCard(item, rowMap, opt.enrichFn);
    if(!card) continue;
    const cm = colMetaOf(card, axisMode);
    card.colKey = cm.key;
    card.bandIdx = matchPriceBand(card.asp, bands);
    if(card.bandIdx < 0) card.bandIdx = bands.length - 1;
    let c = colMap.get(cm.key);
    if(!c){ c = {...cm, totalU: card.u, totalE: card.e || 0, shownU: 0, shownE: 0, cards: []}; colMap.set(cm.key, c); }
    c.shownU += card.u || 0;
    if(Number.isFinite(card.e)) c.shownE += card.e;
    c.cards.push(card);
    usedCols.add(cm.key);
    cards.push(card);
  }

  // 3. 计算每列内「量额双首 / 销量第1 / 销额第1」徽章与覆盖率（并支持用户拖拽后的自定义列序）
  let activeCols = sortColumns([...colMap.values()].filter(c => usedCols.has(c.key)), axisMode, opt.focusValue);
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

  // 4. 组装双层表头分组（如 自由式[5列] | 嵌入式[3列]）
  const superGroups = [];
  for(const c of activeCols){
    const sg = c.superGroup || '';
    const last = superGroups[superGroups.length - 1];
    if(last && last.label === sg) last.span++;
    else superGroups.push({label: sg, span: 1});
  }
  const hasSuperGroups = superGroups.some(g => g.label);

  // 5. 组装纵轴价位行与单元格，计算多品牌关注站位（我方高亮）与机会带大盘量额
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
    for(const card of cards){
      card.isFocus = matchFocus(card);
    }
  }

  let totalScopeU = 0, totalScopeE = 0;
  const bandTotals = bands.map(() => ({u: 0, e: 0, focusU: 0}));
  for(const r of allScopeRows){
    const ru = Number.isFinite(r.u) ? r.u : 0;
    const re = Number.isFinite(r.e) ? r.e : 0;
    totalScopeU += ru;
    totalScopeE += re;
    const bi = matchPriceBand(r.asp, bands);
    if(bi >= 0){
      bandTotals[bi].u += ru;
      bandTotals[bi].e += re;
      if(fvLower && matchFocus(r)) bandTotals[bi].focusU += ru;
    }
  }

  const allRows = bands.map((b, bi) => {
    const cells = activeCols.map(c => {
      const list = c.cards.filter(card => card.bandIdx === bi).sort((a, b2) => (b2.u || 0) - (a.u || 0));
      const cmk = cellMkt.get(`${c.key}@@${bi}`);
      return {colKey: c.key, cards: list, mktU: cmk ? cmk.u : 0, mktE: cmk ? cmk.e : 0};
    });
    const hasAny = cells.some(cell => cell.cards.length > 0);
    const bt = bandTotals[bi];
    const bandMktU = bt ? bt.u : 0;
    const bandMktE = bt ? bt.e : 0;
    const bandShareU = totalScopeU > 0 ? bandMktU / totalScopeU : 0;
    const bandFocusU = bt ? bt.focusU : 0;
    const bandFocusShareU = (focusLabel && bandMktU > 0) ? (bandFocusU / bandMktU) : null;
    return {band: b, bandIdx: bi, cells, isEmpty: !hasAny, bandMktU, bandMktE, bandShareU, bandFocusU, bandFocusShareU};
  });
  const maxBandShareU = allRows.reduce((mx, r) => Math.max(mx, r.bandShareU || 0), 0);
  const rows = filterMatrixRows(allRows, emptyRowsMode);

  const totalMembers = cards.reduce((s, c) => s + c.members.length, 0);
  return {
    axisMode,
    ladderId: (opt.priceConfig && opt.priceConfig.mode) || (typeof opt.ladder === 'string' ? opt.ladder : 'standard'),
    emptyRowsMode,
    multiBrand,
    focusLabel,
    totalScopeU,
    totalScopeE,
    maxBandShareU,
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

const api = {
  PRICE_LADDERS,
  CARD_TONES,
  CARD_FIELD_MAX,
  CARD_FIELDS,
  CARD_PRESETS,
  DEFAULT_CARD_PREFS,
  normCardPrefs,
  cardShowBrand,
  buildCardLines,
  buildWireframeSpec,
  computeWireframeBox,
  filterMatrixRows,
  parsePriceEdges,
  edgesFromBands,
  bandsFromEdges,
  bandsFromStep,
  getPriceBands,
  matchPriceBand,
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
  formatFeatureTags,
  autoPickTopPerCell,
  buildMatrix,
  buildPkTable,
};
if(typeof module !== 'undefined' && module.exports) module.exports = api;
else root.AnyDLineup = api;
})(globalThis);
