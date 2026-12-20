/* src/npd.js */
/* AnyD 多维数据分析工作台 · 新品布局（EU EPREL 雷达 · 主动盯盘预警 · 辅助新品定义）纯逻辑引擎
 * 零 DOM 依赖，可在浏览器与 JSC 环境下独立单测。
 */
(function(root){
'use strict';

const EPREL_BASE_URL = 'https://eprel.ec.europa.eu/screen/product/refrigeratingappliances2019/';
const EEC_ORDER = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
const EEC_SCORE = { A: 100, B: 88, C: 76, D: 62, E: 48, F: 34, G: 20 };

const DEFAULT_RULES = {
  ourGroup: 'Haier',
  highEffClasses: ['A', 'B'],
  quietMaxDb: 35,
  burstThreshold: 3,
  recentDays: 210,
  enabled: {
    high_eff_raid: true,
    spec_breakthrough: true,
    burst_wave: true,
    defense_gap: true,
    newly_landed: true,
    web_first_seen: true,
  },
};

const SOURCE_LABELS = {
  eprel: 'EPREL 官方',
  brand_site: '品牌官网',
  retail: '零售电商',
  custom: '自定义网站',
};

/* 预置关注竞品站点模板（品牌欧洲官网 + 主流零售电商 + EPREL） */
const WATCH_SITE_PRESETS = [
  { id: 'preset_bosch_de', name: 'Bosch 德国官网 · 冰箱目录', url: 'https://www.bosch-home.com/de/produkte/kuehlen-gefrieren/kuehl-gefrierkombinationen', siteType: 'brand_site', groupHint: 'BSH', brandHint: 'BOSCH' },
  { id: 'preset_siemens_de', name: 'Siemens 德国官网 · 冰箱目录', url: 'https://www.siemens-home.bsh-group.com/de/produkte/kuehlen-gefrieren/kuehl-gefrierkombinationen', siteType: 'brand_site', groupHint: 'BSH', brandHint: 'SIEMENS' },
  { id: 'preset_samsung_uk', name: 'Samsung 英国官网 · 冰箱目录', url: 'https://www.samsung.com/uk/refrigerators/all-refrigerators/', siteType: 'brand_site', groupHint: 'SS', brandHint: 'SAMSUNG' },
  { id: 'preset_lg_de', name: 'LG 德国官网 · 冰箱目录', url: 'https://www.lg.com/de/kuehlschraenke/', siteType: 'brand_site', groupHint: 'LG', brandHint: 'LG' },
  { id: 'preset_hisense_uk', name: 'Hisense 英国官网 · 冰箱目录', url: 'https://uk.hisense.com/products/cooling/fridge-freezers', siteType: 'brand_site', groupHint: 'HX', brandHint: 'HISENSE' },
  { id: 'preset_beko_uk', name: 'Beko 英国官网 · 冰箱目录', url: 'https://www.beko.co.uk/appliances/refrigeration/fridge-freezers', siteType: 'brand_site', groupHint: 'Beko', brandHint: 'BEKO' },
  { id: 'preset_liebherr_de', name: 'Liebherr 德国官网 · 冰箱目录', url: 'https://home.liebherr.com/de/deu/produkte/hausgeraete/kuehl-gefrierkombinationen/kuehl-gefrierkombinationen.html', siteType: 'brand_site', groupHint: 'Liebherr', brandHint: 'LIEBHERR' },
  { id: 'preset_aeg_de', name: 'AEG 德国官网 · 冰箱目录', url: 'https://www.aeg.de/kitchen/cooling/fridge-freezers/', siteType: 'brand_site', groupHint: 'Electrolux', brandHint: 'AEG' },
  { id: 'preset_midea_de', name: 'Midea 德国官网 · 冰箱目录', url: 'https://www.midea.com/de/kuehlen-gefrieren', siteType: 'brand_site', groupHint: 'Midea', brandHint: 'MIDEA' },
  { id: 'preset_mediamarkt_de', name: 'MediaMarkt 德国 · 冰箱新品榜', url: 'https://www.mediamarkt.de/de/category/k%C3%BChl-gefrierkombinationen-272.html', siteType: 'retail', groupHint: '', brandHint: '' },
  { id: 'preset_currys_uk', name: 'Currys 英国 · 冰箱列表', url: 'https://www.currys.co.uk/appliances/refrigeration/fridge-freezers', siteType: 'retail', groupHint: '', brandHint: '' },
  { id: 'preset_boulanger_fr', name: 'Boulanger 法国 · 冰箱列表', url: 'https://www.boulanger.com/c/refrigerateur-combine', siteType: 'retail', groupHint: '', brandHint: '' },
  { id: 'preset_unieuro_it', name: 'Unieuro 意大利 · 冰箱列表', url: 'https://www.unieuro.it/online/Frigoriferi/Frigoriferi-combinati', siteType: 'retail', groupHint: '', brandHint: '' },
  { id: 'preset_coolblue_nl', name: 'Coolblue 荷兰 · 冰箱列表', url: 'https://www.coolblue.nl/en/fridge-freezers', siteType: 'retail', groupHint: '', brandHint: '' },
];

/* 常见欧盟 EPREL 备案主体法人名 -> 9 大集团兜底关键词（实时与 RULESET.groups 互补） */
const SUPPLIER_HINTS = [
  ['Haier', ['HAIER', 'CANDY', 'HOOVER', 'ROSIERES', 'ROSIÈRES', 'BAUMATIC', 'ZEROWATT', 'FISHER & PAYKEL', 'FISHER&PAYKEL', 'IBERNA']],
  ['HX', ['HISENSE', 'GORENJE', 'ASKO', 'FRIDGEMASTER', 'KELON']],
  ['BSH', ['BSH', 'BOSCH', 'SIEMENS', 'NEFF', 'GAGGENAU', 'BALAY', 'CONSTRUCTA', 'JUNKER', 'PITSOS', 'PROFILO']],
  ['SS', ['SAMSUNG']],
  ['LG', ['LG ELECTRONICS', 'LG']],
  ['Beko', ['BEKO', 'ARCELIK', 'ARÇELIK', 'WHIRLPOOL', 'HOTPOINT', 'INDESIT', 'BAUKNECHT', 'GRUNDIG', 'BLOMBERG', 'PRIVILEG', 'IGNIS', 'ARCTIC', 'ALTUS', 'HITACHI']],
  ['Midea', ['MIDEA', 'COMFEE', 'TEKA', 'KÜPPERSBUSCH', 'KUPPERSBUSCH', 'MASTER KITCHEN']],
  ['Electrolux', ['ELECTROLUX', 'AEG', 'ZANUSSI', 'FRIGIDAIRE', 'FAURE', 'PROGRESS', 'LEONARD', 'ARTHUR MARTIN']],
  ['Liebherr', ['LIEBHERR']],
];

function cleanStr(v){
  return String(v == null ? '' : v).trim();
}

function normBrandKey(s){
  return cleanStr(s).replace(/\s+/g, ' ').toUpperCase();
}

function normModelKey(s){
  if(root.AnyDLineup && typeof root.AnyDLineup.normModelKey === 'function'){
    return root.AnyDLineup.normModelKey(s);
  }
  return cleanStr(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/* 去除末尾常见颜色/渠道/地区后缀（1–3 位），用于识别同系列变体 */
function stripVariantSuffix(model){
  const raw = cleanStr(model).toUpperCase();
  if(!raw) return '';
  let s = raw
    .replace(/[\s/._-]+(EU|UK|DE|FR|IT|ES|PL|NL|BE|CH|AT|SE|NO|DK|FI|CZ|HU|RO|GR|PT|IE|EN|W|B|S|X|N|I|G|K|BL|WH|SL|IX|IN|SS|BK|SI|0[1-9]|1[0-9])$/i, '')
    .replace(/[^A-Z0-9]/g, '');
  if(s.length >= 8){
    // 常见后缀：末尾单字母色码（如 KGN39VXAT vs KGN39VXAW）或 2 位数字渠道码
    const m = s.match(/^([A-Z]{2,}[0-9]{2,}[A-Z0-9]*?)(?:[A-Z]|[0-9]{2})$/);
    if(m && m[1].length >= 6) return m[1];
  }
  return s.length >= 5 ? s : normModelKey(model);
}

function numVal(v){
  if(v == null || v === '') return NaN;
  if(typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const s = String(v).replace(/,/g, '.').match(/-?\d+(?:\.\d+)?/);
  return s ? Number(s[0]) : NaN;
}

function normDimMm(v){
  const n = numVal(v);
  if(!Number.isFinite(n) || n <= 0) return null;
  // 欧洲冰箱高/宽/深按 mm 范围 350..2400；若是 cm（35..240）则自动转 mm
  return n < 260 ? Math.round(n * 10) : Math.round(n);
}

function normEec(v){
  const s = cleanStr(v).toUpperCase().replace(/[^A-G+]/g, '');
  if(!s) return '';
  // 2021 新标 A-G；旧标 A+++/A++/A+ 做保守映射提示
  if(s === 'A+++' || s === 'A++') return 'C';
  if(s === 'A+') return 'E';
  const ch = s.charAt(0);
  return EEC_ORDER.includes(ch) ? ch : '';
}

function boolVal(v){
  if(v === true || v === 1) return true;
  if(v === false || v === 0 || v == null || v === '') return false;
  return /^(true|yes|y|1|是)$/i.test(String(v).trim());
}

function normDate(v){
  if(v == null || v === '') return '';
  if(typeof v === 'number' && v >= 2015 && v <= 2035) return `${Math.round(v)}-01-01`;
  const s = cleanStr(v);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?/);
  if(m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3] || '01').padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if(m){
    const p1 = +m[1], p2 = +m[2];
    const day = p2 > 12 && p1 <= 12 ? p2 : p1;
    const mon = p2 > 12 && p1 <= 12 ? p1 : p2;
    return `${m[3]}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  m = s.match(/\b(20\d{2})\b/);
  if(m) return `${m[1]}-01-01`;
  return '';
}

function yearOfDate(d){
  if(!d) return null;
  const y = Number(String(d).slice(0, 4));
  return Number.isFinite(y) && y >= 1990 && y <= 2099 ? y : null;
}

function dateToYm(d){
  const s = normDate(d);
  if(!s) return 0;
  const y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)) || 1;
  return y * 100 + m;
}

function ymDiffMonths(fromYm, toYm){
  if(!fromYm || !toYm) return null;
  const fy = Math.floor(fromYm / 100), fm = fromYm % 100;
  const ty = Math.floor(toYm / 100), tm = toYm % 100;
  return (ty - fy) * 12 + (tm - fm);
}

function normFb(designType, raw){
  const s = (cleanStr(designType) + ' ' + cleanStr(raw)).toUpperCase();
  if(/BUILT[\s_-]*IN|INTEGRAT|UNDER[\s_-]*COUNTER|\bBI\b|EINBAU|ENCASTR/i.test(s)) return 'BI';
  if(/FREE[\s_-]*STAND|\bFS\b|FREISTEH|POSE LIBRE/i.test(s)) return 'FS';
  return 'FS';
}

/* 读取口径中的集团列表并构建品牌映射 */
function buildGroupMapper(ruleset){
  const G = (typeof root.rsGroups === 'function' ? root.rsGroups(ruleset) : null)
    || (ruleset && ruleset.groups && Array.isArray(ruleset.groups.list) ? ruleset.groups : null)
    || (typeof root.DEFAULT_GROUPS !== 'undefined' ? root.DEFAULT_GROUPS : null)
    || { other: 'other', list: SUPPLIER_HINTS.map(([name, brands]) => ({ name, brands })) };
  const other = cleanStr(G.other) || 'other';
  const exact = new Map();
  const groupNames = [];
  for(const g of (G.list || [])){
    const nm = cleanStr(g.name);
    if(!nm) continue;
    if(!groupNames.includes(nm)) groupNames.push(nm);
    exact.set(normBrandKey(nm), nm);
    for(const b of (g.brands || [])){
      const bk = normBrandKey(b);
      if(bk && !exact.has(bk)) exact.set(bk, nm);
    }
  }
  const mapBrand = (brand, supplier) => {
    const bk = normBrandKey(brand);
    if(bk && exact.has(bk)) return exact.get(bk);
    const sk = normBrandKey(supplier);
    if(sk && exact.has(sk)) return exact.get(sk);
    const combined = `${bk} ${sk}`;
    // 短词（如 LG）必须整词匹配，避免误把 BELGIUM / BULGARIA 归为 LG
    const matchHint = (text, hint) => {
      if(!hint) return false;
      if(hint.length <= 2) return new RegExp(`(?:^|[^A-Z0-9])${hint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^A-Z0-9])`).test(text);
      return text.includes(hint);
    };
    // 优先匹配 ruleset 中定义的品牌子串
    for(const g of (G.list || [])){
      const nm = cleanStr(g.name);
      for(const b of (g.brands || [])){
        const token = normBrandKey(b);
        if(token.length >= 2 && matchHint(combined, token)) return nm;
      }
    }
    // 兜底欧盟公司法人名
    for(const [nm, hints] of SUPPLIER_HINTS){
      if(!groupNames.includes(nm)) continue;
      if(hints.some(h => matchHint(combined, h))) return nm;
    }
    return other;
  };
  return { groupNames, other, mapBrand };
}

/* ============================== CSV / JSON / XLSX 解析与字段归一 ============================== */

function parseCsvRows(text){
  const raw = String(text || '').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter(l => l.trim().length > 0);
  if(lines.length < 2) return [];
  const headLine = lines[0];
  const sep = (headLine.split(';').length > headLine.split(',').length) ? ';'
    : (headLine.split('\t').length > headLine.split(',').length ? '\t' : ',');
  const parseLine = line => {
    const out = [];
    let cur = '', inQ = false;
    for(let i = 0; i < line.length; i++){
      const ch = line[i];
      if(inQ){
        if(ch === '"' && line[i + 1] === '"'){ cur += '"'; i++; }
        else if(ch === '"'){ inQ = false; }
        else cur += ch;
      }else{
        if(ch === '"') inQ = true;
        else if(ch === sep){ out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = parseLine(lines[0]);
  const rows = [];
  for(let i = 1; i < lines.length; i++){
    const vals = parseLine(lines[i]);
    if(vals.every(v => !v)) continue;
    const obj = {};
    for(let j = 0; j < headers.length; j++){
      const k = headers[j];
      if(k) obj[k] = vals[j] == null ? '' : vals[j];
    }
    rows.push(obj);
  }
  return rows;
}

function pickField(obj, keys){
  if(!obj || typeof obj !== 'object') return undefined;
  for(const k of keys){
    if(obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  }
  // 不区分大小写与标点兜底
  const normMap = obj.__normKeys || (() => {
    const m = {};
    for(const [k, v] of Object.entries(obj)){
      if(v === undefined || v === null || v === '') continue;
      m[k.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '')] = v;
    }
    return m;
  })();
  for(const k of keys){
    const nk = k.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
    if(normMap[nk] !== undefined) return normMap[nk];
  }
  return undefined;
}

function summarizeCompartments(raw){
  if(!Array.isArray(raw) || !raw.length) return { volFresh: NaN, volFrozen: NaN, hasFreezer: null, types: [] };
  let volFresh = 0, volFrozen = 0, sawFresh = false, sawFrozen = false;
  const types = [];
  for(const c of raw){
    const t = cleanStr(c.compartmentType || c.type || '').toUpperCase();
    const v = numVal(c.volume);
    if(t) types.push(t);
    if(!Number.isFinite(v)) continue;
    if(/FOUR_STAR|THREE_STAR|TWO_STAR|ONE_STAR|FREEZ|ZERO_STAR/.test(t)){
      volFrozen += v; sawFrozen = true;
    }else{
      volFresh += v; sawFresh = true;
    }
  }
  return {
    volFresh: sawFresh ? Math.round(volFresh) : NaN,
    volFrozen: sawFrozen ? Math.round(volFrozen) : NaN,
    hasFreezer: sawFrozen ? volFrozen > 0 : (sawFresh ? false : null),
    types,
  };
}

function normHeaderKey(k){
  return String(k || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
}

const EPREL_FIELD_ALIASES = {
  model: ['modelIdentifier', 'model_identifier', 'Model identifier', 'Model Identifier', 'model', 'MODEL', 'modelName', '型号', '产品型号'],
  brand: ['Brand or trademark', 'trademark', 'brand', 'BRAND', 'supplierOrTrademark', 'Supplier or trademark', 'Supplier name', 'supplierName', '品牌', '商标'],
  supplier: ['Supplier name', 'supplierName', 'supplierOrTrademark', 'manufacturer', 'supplier', '备案主体'],
  eprelId: ['Registration identifier', 'eprelRegistrationNumber', 'registrationNumber', 'eprelId', 'EPREL Registration Number', 'EPREL编号', 'id'],
  eec: ['Energy Efficiency Class', 'energyClass', 'energyEfficiencyClass', 'eec', 'EEC', '能效', '能效等级'],
  kwh: ['Annual energy consumption', 'Annual energy consumption (kWh/annum)', 'energyConsAnnual', 'annualEnergyConsumption', 'kwh', 'kwhYear', 'Annual Energy Consumption', '年耗电量'],
  heightMm: ['Dimensions (Height) (mm)', 'dimensionHeight', 'height', 'heightMm', 'HEIGHT', 'Height (mm)', '高度'],
  widthMm: ['Dimensions (Width) (mm)', 'dimensionWidth', 'width', 'widthMm', 'WIDTH', 'Width (mm)', '宽度'],
  depthMm: ['Dimensions (Depth) (mm)', 'dimensionDepth', 'depth', 'depthMm', 'DEPTH', 'Depth (mm)', '深度'],
  vol: ['Total volume (dm³ or l)', 'totalVolume', 'volume', 'netVolume', 'VOL', 'Total Volume', '总容积', '容积'],
  volFrozen: ['Sum of the volumes of the frozen compartment(s) (Litres)', 'volumeFrozen', 'frozenVolume', 'freezerVolume', '冷冻容积'],
  volFresh: ['Sum of the volumes of the chill compartment(s) and the unfrozen compartment(s) (Litres)', 'volumeUnfrozen', 'freshVolume', 'fridgeVolume', '冷藏容积'],
  noise: ['Airborne acoustical noise emissions (dB(A) re 1 pW)', 'noise', 'airborneAcousticalNoiseEmission', 'noiseDb', 'Noise (dB)', '噪音'],
  noiseClass: ['Airborne acoustical noise emission class', 'noiseClass', 'airborneAcousticalNoiseEmissionClass', '噪音等级'],
  designType: ['Design type', 'designType', 'installationType', 'fb', 'FB', '安装方式'],
  category: ['category', 'productGroup', 'applianceType', 'Other refrigerating appliance'],
  doors: ['doors', 'doorCount', 'DOORS', '门数'],
  freezPos: ['freezPos', 'freezerPosition', 'FREEZPOS', '冷冻室位置'],
  marketDate: ['Date of first placing on the market', 'placementOnMarketDate', 'onMarketStartDate', 'onMarketStartYear', 'marketDate', 'date', '上市日期', '备案日期'],
  endDate: ['Date of end of placement on the market', 'endDate', 'endOfPlacementDate'],
  isWine: ['Wine storage dedicated appliance', 'isWine', 'wineStorage'],
  isLowNoise: ['Low-noise (such as minibars)', 'isLowNoise', 'lowNoise'],
  gtin: ['GTIN identifier', 'gtin', 'ean'],
  commercialName: ['Commercial name', 'commercialName'],
  manualSeg: ['manualSeg', 'seg', 'SEG', '分类'],
  manualPrice: ['targetAsp', 'estAsp', 'asp', 'price', '预估价'],
  eprelUrl: ['eprelUrl', 'url', 'link'],
};

function parseCsvLineWithSep(line, sep){
  const out = [];
  let cur = '', inQ = false;
  for(let i = 0; i < line.length; i++){
    const ch = line[i];
    if(inQ){
      if(ch === '"' && line[i + 1] === '"'){ cur += '"'; i++; }
      else if(ch === '"'){ inQ = false; }
      else cur += ch;
    }else{
      if(ch === '"') inQ = true;
      else if(ch === sep){ out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function buildNormalizedEprelRecord(f, rawMeta, mapper){
  const model = cleanStr(f.model);
  if(!model) return null;
  const brand = cleanStr(f.brand) || cleanStr(f.supplier) || 'Unknown';
  const supplier = cleanStr(f.supplier) || brand;
  const eprelId = cleanStr(f.eprelId);
  const eec = normEec(f.eec);
  const kwh = numVal(f.kwh);
  const heightMm = normDimMm(f.heightMm);
  const widthMm = normDimMm(f.widthMm);
  const depthMm = normDimMm(f.depthMm);
  const comp = f.comp || summarizeCompartments(rawMeta && rawMeta.compartments);
  let volFrozen = numVal(f.volFrozen);
  let volFresh = numVal(f.volFresh);
  if(!Number.isFinite(volFrozen)) volFrozen = comp.volFrozen;
  if(!Number.isFinite(volFresh)) volFresh = comp.volFresh;
  let vol = numVal(f.vol);
  if(!Number.isFinite(vol) && (Number.isFinite(volFresh) || Number.isFinite(volFrozen))){
    vol = (Number.isFinite(volFresh) ? volFresh : 0) + (Number.isFinite(volFrozen) ? volFrozen : 0);
  }
  const noise = numVal(f.noise);
  const noiseClass = cleanStr(f.noiseClass).toUpperCase().slice(0, 1);
  const designType = cleanStr(f.designType);
  const fb = normFb(designType, f.category);
  const doors = numVal(f.doors);
  const freezPos = cleanStr(f.freezPos).toUpperCase();
  const marketDate = normDate(f.marketDate);
  const endDate = normDate(f.endDate);
  const marketYear = yearOfDate(marketDate);
  const isWine = boolVal(f.isWine);
  const isLowNoise = boolVal(f.isLowNoise);
  const gtin = cleanStr(f.gtin);
  const commercialName = cleanStr(f.commercialName);
  const group = mapper ? mapper.mapBrand(brand, supplier) : 'other';
  const manualSeg = cleanStr(f.manualSeg);
  const manualPrice = numVal(f.manualPrice);
  const eprelUrl = eprelId && /^\d+$/.test(eprelId)
    ? EPREL_BASE_URL + eprelId
    : (cleanStr(f.eprelUrl) || (eprelId ? EPREL_BASE_URL + encodeURIComponent(eprelId) : ''));
  const m = rawMeta || {};

  return {
    id: eprelId ? `eprel_${eprelId}` : `eprel_${normBrandKey(brand)}_${normModelKey(model)}`,
    eprelId: eprelId || '',
    eprelUrl,
    model,
    modelKey: normModelKey(model),
    stemKey: stripVariantSuffix(model),
    brand,
    supplier,
    group,
    fb,
    eec,
    kwh: Number.isFinite(kwh) ? Math.round(kwh) : null,
    vol: Number.isFinite(vol) ? Math.round(vol) : null,
    volFresh: Number.isFinite(volFresh) ? Math.round(volFresh) : null,
    volFrozen: Number.isFinite(volFrozen) ? Math.round(volFrozen) : null,
    noise: Number.isFinite(noise) ? Math.round(noise) : null,
    noiseClass: /^[A-D]$/.test(noiseClass) ? noiseClass : '',
    heightMm,
    widthMm,
    depthMm,
    heightCm: heightMm ? Math.round(heightMm / 10 * 10) / 10 : null,
    widthCm: widthMm ? Math.round(widthMm / 10 * 10) / 10 : null,
    depthCm: depthMm ? Math.round(depthMm / 10 * 10) / 10 : null,
    doors: Number.isFinite(doors) ? Math.round(doors) : null,
    freezPos,
    designType: designType || (fb === 'BI' ? 'BUILT_IN' : 'FREE_STANDING'),
    marketDate,
    marketYear,
    marketYm: dateToYm(marketDate),
    endDate: endDate || '',
    isWine,
    isLowNoise,
    gtin,
    commercialName,
    manualSeg: manualSeg || '',
    estAsp: Number.isFinite(manualPrice) ? Math.round(manualPrice) : null,
    source: cleanStr(m.source) || 'import',
    sourceType: cleanStr(m.sourceType) || 'eprel',
    sources: Array.isArray(m.sources) && m.sources.length ? [...new Set(m.sources)] : [cleanStr(m.sourceType) || 'eprel'],
    sourceSiteId: cleanStr(m.sourceSiteId) || '',
    sourceSiteName: cleanStr(m.sourceSiteName) || '',
    sourceUrl: cleanStr(m.sourceUrl) || '',
    specSummary: cleanStr(m.specSummary) || '',
    extractConfidence: cleanStr(m.extractConfidence) || '高',
  };
}

function normalizeEprelRecord(raw, mapper){
  if(!raw || typeof raw !== 'object') return null;
  const f = {};
  for(const [k, aliases] of Object.entries(EPREL_FIELD_ALIASES)){
    f[k] = pickField(raw, aliases);
  }
  // 兼容官方双年耗电列：若第一列为空则已在 pickField 中顺序回退
  return buildNormalizedEprelRecord(f, raw, mapper);
}

/* 针对欧盟 EPREL 官方大 CSV（如 57,548 行 × 196 列）的列索引直读快路径：indexOf('\n') 原地扫描避免 57k 行数组分配 */
function prepareEprelCsvScan(raw, sep){
  const len = raw.length;
  let pos = 0, headLine = '', bodyStart = 0;
  while(pos < len){
    let nl = raw.indexOf('\n', pos);
    if(nl < 0) nl = len;
    let end = (nl > pos && raw.charCodeAt(nl - 1) === 13) ? nl - 1 : nl;
    const line = raw.slice(pos, end);
    pos = nl < len ? nl + 1 : len;
    if(line && line.trim()){ headLine = line; bodyStart = pos; break; }
  }
  if(!headLine) return null;
  const effSep = sep || ((headLine.split(';').length > headLine.split(',').length) ? ';'
    : (headLine.split('\t').length > headLine.split(',').length ? '\t' : ','));
  const headers = parseCsvLineWithSep(headLine, effSep);
  const headerIndexMap = new Map();
  headers.forEach((h, idx) => {
    const nk = normHeaderKey(h);
    if(!nk) return;
    const arr = headerIndexMap.get(nk);
    if(arr) arr.push(idx);
    else headerIndexMap.set(nk, [idx]);
  });
  const fieldCols = {};
  for(const [field, aliases] of Object.entries(EPREL_FIELD_ALIASES)){
    const idxs = [];
    for(const a of aliases){
      const hit = headerIndexMap.get(normHeaderKey(a));
      if(hit) for(const ci of hit) if(!idxs.includes(ci)) idxs.push(ci);
    }
    fieldCols[field] = idxs;
  }
  const compCols = [];
  for(let n = 1; n <= 6; n++){
    const tArr = headerIndexMap.get(normHeaderKey(`Compartments ${n} - Compartment type`))
      || headerIndexMap.get(normHeaderKey(`Compartments ${n} - type`));
    const vArr = headerIndexMap.get(normHeaderKey(`Compartments ${n} - Compartment Volume (dm³ or l)`));
    if(tArr && vArr) compCols.push([tArr[0], vArr[0]]);
  }
  return { bodyStart, sep: effSep, fieldCols, compCols };
}

function processEprelCsvLine(line, ctx, f, rawMeta, mapper, dedup){
  const { sep, fieldCols, compCols } = ctx;
  const vals = parseCsvLineWithSep(line, sep);
  const pickVal = cols => {
    for(let k = 0; k < cols.length; k++){
      const v = vals[cols[k]];
      if(v !== undefined && v !== '') return v;
    }
    return undefined;
  };
  const model = pickVal(fieldCols.model);
  if(!model) return false;
  f.model = model;
  f.brand = pickVal(fieldCols.brand);
  f.supplier = pickVal(fieldCols.supplier);
  f.eprelId = pickVal(fieldCols.eprelId);
  f.eec = pickVal(fieldCols.eec);
  f.kwh = pickVal(fieldCols.kwh);
  f.heightMm = pickVal(fieldCols.heightMm);
  f.widthMm = pickVal(fieldCols.widthMm);
  f.depthMm = pickVal(fieldCols.depthMm);
  f.vol = pickVal(fieldCols.vol);
  f.volFrozen = pickVal(fieldCols.volFrozen);
  f.volFresh = pickVal(fieldCols.volFresh);
  f.noise = pickVal(fieldCols.noise);
  f.noiseClass = pickVal(fieldCols.noiseClass);
  f.designType = pickVal(fieldCols.designType);
  f.category = pickVal(fieldCols.category);
  f.doors = pickVal(fieldCols.doors);
  f.freezPos = pickVal(fieldCols.freezPos);
  f.marketDate = pickVal(fieldCols.marketDate);
  f.endDate = pickVal(fieldCols.endDate);
  f.isWine = pickVal(fieldCols.isWine);
  f.isLowNoise = pickVal(fieldCols.isLowNoise);
  f.gtin = pickVal(fieldCols.gtin);
  f.commercialName = pickVal(fieldCols.commercialName);
  f.manualSeg = pickVal(fieldCols.manualSeg);
  f.manualPrice = pickVal(fieldCols.manualPrice);
  f.eprelUrl = pickVal(fieldCols.eprelUrl);
  if(f.volFresh === undefined && f.volFrozen === undefined && compCols.length){
    const comps = [];
    for(let c = 0; c < compCols.length; c++){
      const ct = vals[compCols[c][0]], cv = vals[compCols[c][1]];
      if(ct || cv) comps.push({ compartmentType: ct, volume: cv });
    }
    f.comp = summarizeCompartments(comps);
  }else{
    f.comp = { volFresh: NaN, volFrozen: NaN, hasFreezer: null, types: [] };
  }
  const rec = buildNormalizedEprelRecord(f, rawMeta, mapper);
  if(!rec) return false;
  const key = rec.eprelId ? `id:${rec.eprelId}` : `mk:${normBrandKey(rec.brand)}:${rec.modelKey}`;
  dedup.set(key, rec);
  return true;
}

function parseEprelCsvFast(text, mapper, opt){
  const raw = String(text || '').replace(/^\uFEFF/, '');
  const ctx = prepareEprelCsvScan(raw);
  if(!ctx) return { records: [], skipped: 0, totalRaw: 0 };
  const dedup = new Map();
  let skipped = 0, totalRaw = 0;
  const f = {};
  const srcOverride = opt && opt.source ? opt.source : '';
  const rawMeta = srcOverride ? { source: srcOverride } : null;
  const len = raw.length;
  let pos = ctx.bodyStart;
  while(pos < len){
    let nl = raw.indexOf('\n', pos);
    if(nl < 0) nl = len;
    const end = (nl > pos && raw.charCodeAt(nl - 1) === 13) ? nl - 1 : nl;
    const line = raw.slice(pos, end);
    pos = nl < len ? nl + 1 : len;
    if(!line || !line.trim()) continue;
    totalRaw++;
    if(!processEprelCsvLine(line, ctx, f, rawMeta, mapper, dedup)) skipped++;
  }
  return { records: [...dedup.values()], skipped, totalRaw };
}

async function parseEprelCsvFastAsync(text, opt, onProgress){
  const o = opt || {};
  const mapper = o.mapper || buildGroupMapper(o.ruleset);
  const raw = String(text || '').replace(/^\uFEFF/, '');
  const ctx = prepareEprelCsvScan(raw);
  if(!ctx) return { records: [], skipped: 0, totalRaw: 0 };
  const dedup = new Map();
  let skipped = 0, totalRaw = 0;
  const f = {};
  const srcOverride = o.source || '';
  const rawMeta = srcOverride ? { source: srcOverride } : null;
  const len = raw.length;
  let pos = ctx.bodyStart;
  let sliceT0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const nowMs = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  while(pos < len){
    let nl = raw.indexOf('\n', pos);
    if(nl < 0) nl = len;
    const end = (nl > pos && raw.charCodeAt(nl - 1) === 13) ? nl - 1 : nl;
    const line = raw.slice(pos, end);
    pos = nl < len ? nl + 1 : len;
    if(!line || !line.trim()) continue;
    totalRaw++;
    if(!processEprelCsvLine(line, ctx, f, rawMeta, mapper, dedup)) skipped++;
    if((totalRaw & 511) === 0 && nowMs() - sliceT0 > 16){
      if(onProgress) onProgress(pos, len, totalRaw);
      await new Promise(r => setTimeout(r, 0));
      sliceT0 = nowMs();
    }
  }
  if(onProgress) onProgress(len, len, totalRaw);
  return { records: [...dedup.values()], skipped, totalRaw };
}

function summarizeEprelCandidates(records){
  const list = Array.isArray(records) ? records : [];
  const byYear = new Map();
  let nineGroupCount = 0, otherCount = 0, wineCount = 0, lowNoiseCount = 0, noDateCount = 0;
  for(const r of list){
    const isNine = r.group && r.group !== 'other';
    if(isNine) nineGroupCount++; else otherCount++;
    if(r.isWine) wineCount++;
    if(r.isLowNoise) lowNoiseCount++;
    const y = r.marketYear || yearOfDate(r.marketDate);
    if(!y){ noDateCount++; continue; }
    let b = byYear.get(y);
    if(!b){ b = { year: y, count: 0, nineGroupCount: 0, nonWineNineCount: 0 }; byYear.set(y, b); }
    b.count++;
    if(isNine){
      b.nineGroupCount++;
      if(!r.isWine) b.nonWineNineCount++;
    }
  }
  const years = [...byYear.values()].sort((a, b) => b.year - a.year);
  return { total: list.length, nineGroupCount, otherCount, wineCount, lowNoiseCount, noDateCount, years };
}

function parseEprelPayload(input, opt){
  opt = opt || {};
  const mapper = buildGroupMapper(opt.ruleset);
  let rows = [];
  if(Array.isArray(input)){
    rows = input;
  }else if(typeof input === 'string'){
    const t = input.trim();
    if(!t) return { records: [], skipped: 0, format: 'empty', totalRaw: 0 };
    if(t.startsWith('{') || t.startsWith('[')){
      const parsed = JSON.parse(t);
      if(Array.isArray(parsed)) rows = parsed;
      else if(parsed && Array.isArray(parsed.hits)) rows = parsed.hits;
      else if(parsed && Array.isArray(parsed.content)) rows = parsed.content;
      else if(parsed && Array.isArray(parsed.products)) rows = parsed.products;
      else if(parsed && Array.isArray(parsed.records)) rows = parsed.records;
      else if(parsed && typeof parsed === 'object') rows = [parsed];
    }else{
      return parseEprelCsvFast(t, mapper, opt);
    }
  }else if(input && typeof input === 'object'){
    if(Array.isArray(input.hits)) rows = input.hits;
    else if(Array.isArray(input.content)) rows = input.content;
    else if(Array.isArray(input.products)) rows = input.products;
    else if(Array.isArray(input.records)) rows = input.records;
    else rows = [input];
  }

  const dedup = new Map();
  let skipped = 0;
  for(const raw of rows){
    const rec = normalizeEprelRecord(raw, mapper);
    if(!rec){ skipped++; continue; }
    if(opt.source) rec.source = opt.source;
    const key = rec.eprelId ? `id:${rec.eprelId}` : `mk:${normBrandKey(rec.brand)}:${rec.modelKey}`;
    dedup.set(key, rec);
  }
  return { records: [...dedup.values()], skipped, totalRaw: rows.length };
}

/* 跨源合并新导入/新抓取记录到已有池（按 EPREL 编号或「集团+型号指纹」自动互补参数与零售价） */
function mergeEprelRecords(existing, incoming, ruleset, ignoredModels){
  const mapper = buildGroupMapper(ruleset);
  const ignoredSet = new Set((ignoredModels || []).map(x => normModelKey(x)).filter(Boolean));
  const list = [];
  const byEprel = new Map();
  const byModel = new Map();

  const indexOfRec = r => {
    if(r.eprelId && byEprel.has(r.eprelId)) return byEprel.get(r.eprelId);
    const mk = `${r.group}|${normModelKey(r.model)}`;
    if(byModel.has(mk)) return byModel.get(mk);
    const anyMk = `*|${normModelKey(r.model)}`;
    if(byModel.has(anyMk)) return byModel.get(anyMk);
    return -1;
  };
  const registerIdx = (r, idx) => {
    if(r.eprelId) byEprel.set(r.eprelId, idx);
    const mk = normModelKey(r.model);
    if(mk){
      byModel.set(`${r.group}|${mk}`, idx);
      if(!byModel.has(`*|${mk}`)) byModel.set(`*|${mk}`, idx);
    }
  };
  const mergeOne = (prev, rec) => {
    const prevSources = Array.isArray(prev.sources) && prev.sources.length ? prev.sources : [prev.sourceType || 'eprel'];
    const recSources = Array.isArray(rec.sources) && rec.sources.length ? rec.sources : [rec.sourceType || 'eprel'];
    const mergedSources = [...new Set([...prevSources, ...recSources])];
    return Object.assign({}, prev, {
      eprelId: rec.eprelId || prev.eprelId || '',
      eprelUrl: rec.eprelUrl || prev.eprelUrl || '',
      brand: (prev.brand && prev.brand !== 'Unknown') ? prev.brand : (rec.brand || prev.brand),
      supplier: (prev.supplier && prev.supplier !== 'Unknown') ? prev.supplier : (rec.supplier || prev.supplier),
      group: prev.group && prev.group !== 'other' ? prev.group : (rec.group || prev.group),
      fb: rec.eprelId ? (rec.fb || prev.fb) : (prev.fb || rec.fb),
      eec: rec.eec || prev.eec || '',
      kwh: rec.kwh ?? prev.kwh ?? null,
      vol: rec.vol ?? prev.vol ?? null,
      volFresh: rec.volFresh ?? prev.volFresh ?? null,
      volFrozen: rec.volFrozen ?? prev.volFrozen ?? null,
      noise: rec.noise ?? prev.noise ?? null,
      noiseClass: rec.noiseClass || prev.noiseClass || '',
      heightMm: rec.heightMm ?? prev.heightMm ?? null,
      widthMm: rec.widthMm ?? prev.widthMm ?? null,
      depthMm: rec.depthMm ?? prev.depthMm ?? null,
      heightCm: rec.heightCm ?? prev.heightCm ?? null,
      widthCm: rec.widthCm ?? prev.widthCm ?? null,
      depthCm: rec.depthCm ?? prev.depthCm ?? null,
      marketDate: rec.marketDate || prev.marketDate,
      marketYear: rec.marketYear || prev.marketYear || yearOfDate(rec.marketDate || prev.marketDate),
      marketYm: rec.marketYm || prev.marketYm,
      endDate: rec.endDate || prev.endDate || '',
      isWine: !!(rec.isWine || prev.isWine),
      isLowNoise: !!(rec.isLowNoise || prev.isLowNoise),
      gtin: rec.gtin || prev.gtin || '',
      commercialName: rec.commercialName || prev.commercialName || '',
      manualSeg: prev.manualSeg || rec.manualSeg || '',
      starred: !!(prev.starred || rec.starred),
      estAsp: rec.estAsp ?? prev.estAsp ?? null,
      sourceType: prev.sourceType === 'eprel' ? 'eprel' : (rec.sourceType || prev.sourceType || 'eprel'),
      sources: mergedSources,
      sourceSiteId: rec.sourceSiteId || prev.sourceSiteId || '',
      sourceSiteName: rec.sourceSiteName || prev.sourceSiteName || '',
      sourceUrl: rec.sourceUrl || prev.sourceUrl || '',
      specSummary: rec.specSummary || prev.specSummary || '',
      extractConfidence: prev.eprelId || rec.eprelId ? '高' : (rec.extractConfidence || prev.extractConfidence || '中'),
      source: rec.source || prev.source,
    });
  };

  for(const r of (existing || [])){
    if(!r || !r.model) continue;
    const mk = normModelKey(r.model);
    if(ignoredSet.has(mk)) continue;
    const copy = Object.assign({}, r, {
      group: mapper.mapBrand(r.brand, r.supplier),
      sources: Array.isArray(r.sources) && r.sources.length ? [...new Set(r.sources)] : [r.sourceType || 'eprel'],
    });
    const idx = indexOfRec(copy);
    if(idx >= 0){ list[idx] = mergeOne(list[idx], copy); registerIdx(list[idx], idx); }
    else { const ni = list.length; list.push(copy); registerIdx(copy, ni); }
  }

  let added = 0, updated = 0, skippedIgnored = 0;
  for(const raw of (incoming || [])){
    const rec = raw.modelKey ? Object.assign({}, raw, { group: mapper.mapBrand(raw.brand, raw.supplier) }) : normalizeEprelRecord(raw, mapper);
    if(!rec) continue;
    if(ignoredSet.has(rec.modelKey)){ skippedIgnored++; continue; }
    const idx = indexOfRec(rec);
    if(idx >= 0){
      list[idx] = mergeOne(list[idx], rec);
      registerIdx(list[idx], idx);
      updated++;
    }else{
      const ni = list.length;
      list.push(rec);
      registerIdx(rec, ni);
      added++;
    }
  }
  return { records: list, added, updated, skippedIgnored };
}

/* ============================== 关注竞品网站 HTML / 文本三层型号摘取器 ============================== */

const ACCESSORY_NOISE_RE = /\b(filter|water\s*filter|gasket|hinge|shelf|drawer\s*front|lamp|bulb|thermostat|hose|spare\s*part|ersatzteil|zubeh[öo]r|accessoire|ricambio|kit\s+de|cleaning|cleaner|spray)\b/i;
const MODEL_STOP_RE = /^(HTTP|HTTPS|HTML|UTF8|UTF16|SHA256|WEBP|JPEG|PNG|SVG|CSS|JSON|UUID|ITEM|PAGE|MENU|ICON|HERO|CARD|GRID|FLEX|FONT|RGBA|HSL|EURO|YEAR|MONTH|PRICE|SALE|FREE|NEW20\d{2}|20\d{2}[A-Z0-9]{0,2}|V\d+\.\d+|A\d{2,3}X\d{2,3}|ISO\d+|IEC\d+|EN\d{4,}|GDPR|COOKIE|ERROR\d+)$/i;

function decodeHtmlEntities(s){
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&euro;/gi, '€');
}

function stripTags(html){
  return decodeHtmlEntities(String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' '))
    .trim();
}

function inferBrandFromContext(text, siteMeta, mapper){
  const combined = `${text || ''} ${siteMeta?.brandHint || ''} ${siteMeta?.name || ''} ${siteMeta?.url || ''}`.toUpperCase();
  for(const [grp, hints] of SUPPLIER_HINTS){
    for(const h of hints){
      if(h.length >= 3 && combined.includes(h)){
        return { brand: h, group: mapper.mapBrand(h, h) };
      }
    }
  }
  if(siteMeta?.brandHint) return { brand: siteMeta.brandHint, group: mapper.mapBrand(siteMeta.brandHint, siteMeta.groupHint || '') };
  if(siteMeta?.groupHint) return { brand: siteMeta.groupHint, group: siteMeta.groupHint };
  return { brand: 'Unknown', group: 'other' };
}

function extractInlineSpecs(text){
  const s = String(text || '');
  const out = {};
  const mPrice = s.match(/(?:€|EUR|£)\s*([1-9]\d{2,3}(?:[.,]\d{2})?)|([1-9]\d{2,3}(?:[.,]\d{2})?)\s*(?:€|EUR)/i);
  if(mPrice){
    const v = Number((mPrice[1] || mPrice[2]).replace(',', '.'));
    if(v >= 120 && v <= 9500) out.estAsp = Math.round(v);
  }
  const mVol = s.match(/\b([1-8]\d{2})\s*(?:L|Litre|Liter|Litros|Litres)\b/i);
  if(mVol) out.vol = Number(mVol[1]);
  const mKwh = s.match(/\b([6-9]\d|[1-5]\d{2})\s*kWh\b/i);
  if(mKwh) out.kwh = Number(mKwh[1]);
  const mNoise = s.match(/\b([2-4]\d)\s*dB(?:\(A\))?\b/i);
  if(mNoise) out.noise = Number(mNoise[1]);
  const mEec = s.match(/(?:Energy(?:\s+class|\s+rating)?|Energieeffizienzklasse|Classe\s+[ée]nerg[ée]tique|能效)\s*[:：]?\s*([A-G])\b/i);
  if(mEec) out.eec = mEec[1].toUpperCase();
  const mDim = s.match(/\b(1\d{2}|2[0-2]\d)\s*[x×]\s*([5-9]\d|10\d|11\d)\s*[x×]\s*([5-8]\d)\s*cm\b/i);
  if(mDim){
    out.heightMm = Math.round(Number(mDim[1]) * 10);
    out.widthMm = Math.round(Number(mDim[2]) * 10);
    out.depthMm = Math.round(Number(mDim[3]) * 10);
  }
  if(/built[\s_-]*in|integrated|einbau|encastrable|incasso/i.test(s)) out.fb = 'BI';
  return out;
}

function isPlausibleApplianceModel(token){
  const t = cleanStr(token).toUpperCase();
  if(t.length < 6 || t.length > 22) return false;
  if(MODEL_STOP_RE.test(t)) return false;
  if(!/[A-Z]/.test(t) || !/[0-9]/.test(t)) return false;
  if(/^[0-9]+$/.test(t) || /^[A-F0-9]{12,}$/.test(t)) return false; // 纯数字或 hex 哈希
  if(/^\d{4}[-/]\d{2}/.test(t)) return false; // 日期
  // 常见冰箱型号通常以 1-5 位字母开头后接数字，或含 2+ 位数字且字母数 >= 2
  const letters = (t.match(/[A-Z]/g) || []).length;
  const digits = (t.match(/[0-9]/g) || []).length;
  if(letters < 2 || digits < 2) return false;
  return /^[A-Z][A-Z0-9][A-Z0-9\-/.]{4,20}$/.test(t);
}

function resolveAbsUrl(href, baseUrl){
  const h = cleanStr(href);
  if(!h) return baseUrl || '';
  if(/^https?:\/\//i.test(h)) return h;
  try{
    if(baseUrl){
      const m = String(baseUrl).match(/^(https?:\/\/[^/]+)/i);
      if(m && h.startsWith('/')) return m[1] + h;
    }
  }catch{}
  return baseUrl || '';
}

function extractModelsFromHtml(htmlOrText, siteMeta, ruleset){
  siteMeta = siteMeta || {};
  const mapper = buildGroupMapper(ruleset);
  const raw = String(htmlOrText || '');
  if(!raw.trim()) return { records: [], method: 'empty', filteredNoise: 0 };

  const sourceType = siteMeta.siteType || 'custom';
  const baseUrl = cleanStr(siteMeta.url);
  const siteName = cleanStr(siteMeta.name) || baseUrl || '关注网站';
  const today = new Date().toISOString().slice(0, 10);
  const found = new Map();
  let filteredNoise = 0;

  const pushCand = (cand, confidence, methodTag) => {
    const model = cleanStr(cand.model).replace(/^["'\s]+|["'\s,.;:]+$/g, '');
    if(!isPlausibleApplianceModel(model)) return;
    const contextText = `${cand.name || ''} ${cand.desc || ''}`;
    if(ACCESSORY_NOISE_RE.test(contextText)){ filteredNoise++; return; }
    const mk = normModelKey(model);
    if(!mk) return;
    const inferred = inferBrandFromContext(`${cand.brand || ''} ${contextText}`, siteMeta, mapper);
    const brand = (cand.brand && cand.brand !== 'Unknown') ? cand.brand : inferred.brand;
    const group = mapper.mapBrand(brand, siteMeta.groupHint || inferred.group);
    const specs = extractInlineSpecs(contextText);
    const price = Number.isFinite(+cand.estAsp) && +cand.estAsp >= 120 ? Math.round(+cand.estAsp) : (specs.estAsp || null);

    const rec = normalizeEprelRecord({
      model,
      brand,
      supplier: brand,
      eec: cand.eec || specs.eec || '',
      kwh: cand.kwh ?? specs.kwh ?? null,
      vol: cand.vol ?? specs.vol ?? null,
      noise: cand.noise ?? specs.noise ?? null,
      heightMm: cand.heightMm ?? specs.heightMm ?? null,
      widthMm: cand.widthMm ?? specs.widthMm ?? null,
      depthMm: cand.depthMm ?? specs.depthMm ?? null,
      designType: (cand.fb || specs.fb) === 'BI' ? 'BUILT_IN' : 'FREE_STANDING',
      estAsp: price,
      marketDate: today,
      source: `web:${siteName}`,
      sourceType,
      sources: [sourceType],
      sourceSiteId: siteMeta.id || '',
      sourceSiteName: siteName,
      sourceUrl: resolveAbsUrl(cand.url, baseUrl),
      specSummary: cleanStr(cand.name || cand.desc).slice(0, 120),
      extractConfidence: confidence,
    }, mapper);
    if(!rec) return;
    rec.group = group !== 'other' ? group : (siteMeta.groupHint || 'other');
    rec._method = methodTag;
    const prev = found.get(mk);
    const rank = { '高': 3, '中': 2, '低': 1 };
    if(!prev || (rank[confidence] || 0) > (rank[prev.extractConfidence] || 0) || (!prev.estAsp && rec.estAsp)){
      found.set(mk, prev ? Object.assign({}, prev, rec, { estAsp: rec.estAsp ?? prev.estAsp }) : rec);
    }
  };

  // 第 1 层：JSON-LD（schema.org Product / ItemList / @graph）
  const ldRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  let ldCount = 0;
  const walkLd = node => {
    if(!node || typeof node !== 'object') return;
    if(Array.isArray(node)){ node.forEach(walkLd); return; }
    const tp = Array.isArray(node['@type']) ? node['@type'].join(' ') : String(node['@type'] || '');
    if(/Product/i.test(tp)){
      const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers;
      const price = offer ? numVal(offer.price ?? offer.lowPrice) : NaN;
      const brand = typeof node.brand === 'object' ? (node.brand.name || '') : (node.brand || '');
      const modelCandidates = [node.mpn, node.model, node.sku].filter(Boolean);
      let model = modelCandidates.find(isPlausibleApplianceModel) || '';
      if(!model && node.name){
        const toks = String(node.name).match(/[A-Z][A-Z0-9\-/.]{5,20}/gi) || [];
        model = toks.find(isPlausibleApplianceModel) || '';
      }
      if(model){
        ldCount++;
        pushCand({ model, brand, name: node.name || '', desc: node.description || '', estAsp: price, url: node.url || (offer && offer.url) || '' }, '高', 'json-ld');
      }
    }
    if(Array.isArray(node['@graph'])) walkLd(node['@graph']);
    if(Array.isArray(node.itemListElement)) node.itemListElement.forEach(el => walkLd(el && el.item ? el.item : el));
    if(node.mainEntity) walkLd(node.mainEntity);
  };
  while((m = ldRe.exec(raw)) !== null){
    try{ walkLd(JSON.parse(m[1].trim())); }catch{}
  }

  // 第 1.5 层：agent-browser 无障碍快照树（`agent-browser snapshot -c` 输出，含 [ref=eN] / @eN）
  let snapCount = 0;
  if(/\[ref=e\d+\]|@e\d+\b/i.test(raw)){
    const lines = raw.split(/\r?\n/);
    const snapModelRe = /\b([A-Z]{2,5}\d{2,4}[A-Z0-9]{1,8}(?:\/[A-Z0-9]{2,3}|-[A-Z0-9]{2,6})?|[A-Z]\d[A-Z]{2,5}\d{2,4}[A-Z0-9]{1,6})\b/g;
    for(let i = 0; i < lines.length; i++){
      const line = lines[i];
      if(!line || !/(link|heading|listitem|article|StaticText|text:|@e\d+|\[ref=e\d+\])/i.test(line)) continue;
      snapModelRe.lastIndex = 0;
      let sm;
      while((sm = snapModelRe.exec(line)) !== null){
        const tok = sm[1];
        if(!isPlausibleApplianceModel(tok)) continue;
        // 合并当前行与相邻 3 行无障碍节点（同一商品卡通常紧邻价格/能效/容积）
        const win = lines.slice(Math.max(0, i - 1), Math.min(lines.length, i + 4)).join(' ').replace(/\[ref=e\d+\]|@e\d+/gi, ' ');
        const mUrl = win.match(/https?:\/\/[^\s"'<>]+/i);
        snapCount++;
        pushCand({ model: tok, name: line.replace(/\[ref=e\d+\]|@e\d+/gi, '').trim(), desc: win, url: mUrl ? mUrl[0] : '' }, '高', 'agent-browser-snapshot');
      }
    }
  }

  // 第 2 层：结构化属性 & 内嵌商品 JSON（data-sku / data-model / "mpn" / "modelIdentifier"）
  let attrCount = 0;
  const attrRe = /(?:data-(?:sku|model|mpn|product-code|product-sku|model-code)|"(?:modelIdentifier|mpn|modelNumber|modelCode|sku)")\s*[=:]\s*["']([A-Z0-9][A-Z0-9\-/. ]{4,22})["']/gi;
  while((m = attrRe.exec(raw)) !== null){
    const token = cleanStr(m[1]);
    if(!isPlausibleApplianceModel(token)) continue;
    const ctx = stripTags(raw.slice(Math.max(0, m.index - 220), Math.min(raw.length, m.index + 320)));
    attrCount++;
    pushCand({ model: token, desc: ctx }, '中', 'attr');
  }

  // 第 3 层：自定义正则或正文上下文冰箱型号摘取（对纯文本复制/无 JSON-LD 站点兜底）
  const plain = stripTags(raw);
  let textCount = 0;
  if(siteMeta.modelRegex){
    try{
      const customRe = new RegExp(siteMeta.modelRegex, 'g');
      while((m = customRe.exec(plain)) !== null){
        const tok = cleanStr(m[1] || m[0]);
        const ctx = plain.slice(Math.max(0, m.index - 80), Math.min(plain.length, m.index + 160));
        textCount++;
        pushCand({ model: tok, desc: ctx }, '高', 'custom-regex');
      }
    }catch{}
  }
  if(found.size < 2){
    // 典型欧标大家电型号模式（至少 2 字母 + 2 数字，含前缀家族特征，如 KGN39AIAT / RB38C7B6AS9/EF / HDPW5620ANPD / GBV7280AEV / B5RCNA406HXB1 / RQ760N4BFF）
    const modelRe = /\b([A-Z]{2,5}\d{2,4}[A-Z0-9]{1,8}(?:\/[A-Z0-9]{2,3}|-[A-Z0-9]{2,6})?|[A-Z]\d[A-Z]{2,5}\d{2,4}[A-Z0-9]{1,6})\b/g;
    while((m = modelRe.exec(plain)) !== null){
      const tok = m[1];
      if(!isPlausibleApplianceModel(tok)) continue;
      const ctx = plain.slice(Math.max(0, m.index - 90), Math.min(plain.length, m.index + 150));
      const hasContextCue = /(€|EUR|£|\bL\b|kWh|dB|fridge|freezer|k[üu]hl|r[ée]frig|frigorif|koelkast|combi|no\s*frost|bosch|siemens|samsung|lg\b|haier|hisense|gorenje|beko|whirlpool|liebherr|aeg|electrolux|midea)/i.test(ctx);
      if(!hasContextCue && !siteMeta.brandHint && !siteMeta.groupHint) continue;
      textCount++;
      pushCand({ model: tok, desc: ctx }, hasContextCue ? '中' : '低', 'text-pattern');
      if(found.size >= 80) break;
    }
  }

  const records = [...found.values()].map(r => { delete r._method; return r; });
  const method = ldCount > 0 ? 'json-ld' : snapCount > 0 ? 'agent-browser-snapshot' : attrCount > 0 ? 'structured-attr' : textCount > 0 ? 'text-pattern' : 'none';
  return { records, method, filteredNoise };
}

/* 生成「智小能 × agent-browser 技能」一键联动抓站提示词 */
function buildAgentBrowserPrompt(sites, opt){
  opt = opt || {};
  const list = (sites || []).filter(s => s && s.url);
  const lines = [
    '请加载 `agent-browser` 技能，逐一访问以下关注的欧盟竞品冰箱目录页，抓取页面中呈现的型号、品牌、标价(€)与核心能效/容积/噪音参数，并调用 AnyD 的 `ingestWebModels` 指令回传（AnyD 会自动剔除 GfK 数据库中已存在的型号，只将新品入池并跨源合并）：',
    '',
    ...list.map((s, i) => `${i + 1}. 【${s.name}】（类型：${s.siteType || 'custom'}${s.groupHint ? '，集团提示：' + s.groupHint : ''}）\n   URL: ${s.url}`),
    '',
    '抓取规范：',
    '- 每个站点用独立会话执行：`agent-browser --session anyd-npd open <URL>` -> `agent-browser --session anyd-npd wait --load networkidle` -> `agent-browser --session anyd-npd snapshot -c`（必要时滚动加载一屏或 `eval` 读取页面 JSON-LD）；结束后务必 `agent-browser --session anyd-npd close`。',
    '- 如遇人机验证（CAPTCHA / Cloudflare 挑战）或登录门控，立即跳过该站并在总结中如实汇报，绝不绕过。',
    '- 将每个站点提取到的商品数组或 `snapshot -c` 原文写入 AnyD 联动命令 `{"action":"ingestWebModels","siteName":"<站点名>","siteUrl":"<URL>","siteType":"brand_site|retail","models":[{model,brand,estAsp,eec,vol,noise,kwh,url}]}`（也可直接传 `"text": "<snapshot原文>"`）。',
  ];
  return lines.join('\n');
}

/* ============================== 品类自动推断 ============================== */

function inferSegment(rec, ruleset){
  if(rec.manualSeg){
    return { seg: rec.manualSeg, segg: guessSegGroup(rec.manualSeg, ruleset), confidence: '高', reason: '人工确认' };
  }
  if(rec.isWine){
    return { seg: 'Wine', segg: 'Wine', confidence: '高', reason: 'EPREL 标注为纯酒柜' };
  }
  const fb = rec.fb === 'BI' ? 'BI' : 'FS';
  const w = rec.widthCm || 60;
  const h = rec.heightCm || 185;
  const vol = rec.vol || 0;
  const vFrz = rec.volFrozen;
  const vFresh = rec.volFresh;
  const modelU = cleanStr(rec.model).toUpperCase();
  const doors = rec.doors || (/SBS|RS[0-9]|GS[JV]|KAD|KAN|HSB|HSR|SXS|SIDE/i.test(modelU) ? 2 : (/FD|MD|HTF|HCR|HFW|RF[0-9]|GM[XQ]|GQ|RQ|RM|MULTI|4D|QUAD/i.test(modelU) ? 4 : 2));

  // 1. 先判断 BI（嵌入式）
  if(fb === 'BI'){
    if(Number.isFinite(vFrz) && vFrz === 0){
      return { seg: '1D BI', segg: '1D', confidence: '高', reason: '嵌入式无冷冻室' };
    }
    if(Number.isFinite(vFresh) && vFresh === 0 && Number.isFinite(vFrz) && vFrz > 0){
      return { seg: '1D BI', segg: '1D', confidence: '中', reason: '嵌入式单门冷冻' };
    }
    if(w >= 65){
      return { seg: '2D BM BI', segg: 'BM', confidence: '中', reason: `嵌入式宽 ${w}cm` };
    }
    return { seg: '2D BM BI', segg: 'BM', confidence: Number.isFinite(vFrz) ? '高' : '中', reason: `嵌入式宽 ${w}cm · 高 ${h}cm` };
  }

  // 2. 独立式 FS：单门 / 桌面
  if(Number.isFinite(vFrz) && vFrz <= 18 && Number.isFinite(vFresh) && vFresh >= 80){
    return { seg: h < 100 ? 'TT' : '1D', segg: '1D', confidence: '高', reason: `独立式冷藏为主（高 ${h}cm）` };
  }
  if(h > 0 && h < 105 && vol > 0 && vol <= 150){
    return { seg: 'TT', segg: '1D', confidence: '高', reason: `高度 ${h}cm ≤ 105cm` };
  }

  // 3. 独立式宽体（SBS / 多门 MD）
  if(/SBS|SIDE|SXS|RS\d{2}|GS[JVX]|HSR|HSB|KAD|KAN/i.test(modelU) && w >= 80){
    return { seg: 'SBS', segg: 'SBS', confidence: '高', reason: `型号特征 + 宽 ${w}cm` };
  }
  if(w >= 94){
    return { seg: 'MD 100', segg: '多门', confidence: '中', reason: `宽 ${w}cm ≥ 94cm` };
  }
  if(w >= 87){
    // 87-94cm 区分 SBS 与 MD 90
    if(doors >= 3 || /MD|FD|QUAD|MULTI|HTF|HCR|RF|GM|RQ|RM|GNE/i.test(modelU) || (vol && vol >= 560 && !/RS|GS|HSR/i.test(modelU))){
      return { seg: 'MD 90', segg: '多门', confidence: '中', reason: `宽 ${w}cm 多门/十字结构` };
    }
    return { seg: 'SBS', segg: 'SBS', confidence: '中', reason: `宽 ${w}cm 对开结构` };
  }
  if(w >= 77){
    if(doors >= 3 || /MD|FD|HTF|HCR|HFW|RF|MULTI|RQ|RM/i.test(modelU)){
      return { seg: 'MD 83', segg: '多门', confidence: '高', reason: `宽 ${w}cm 多门结构` };
    }
    return { seg: 'Combi80', segg: 'BM', confidence: '中', reason: `宽 ${w}cm 大两门下冷` };
  }
  if(w >= 64){
    if(doors >= 3 || /MD|FD|HTF|HFW|3D|4D|A3FE|C3FE/i.test(modelU)){
      return { seg: 'MD 70', segg: '多门', confidence: '高', reason: `宽 ${w}cm 多门结构` };
    }
    return { seg: 'Combi70', segg: 'BM', confidence: '高', reason: `宽 ${w}cm 两门下冷` };
  }

  // 4. 60cm 独立式主流：TM vs Combi60
  if(rec.freezPos === 'TOP' || /TM|RT\d{2}|GTB|KDV|KDN|RDNT/i.test(modelU)){
    return { seg: 'TM', segg: 'TM', confidence: '高', reason: '独立式上冷冻特征' };
  }
  if(w >= 54){
    return { seg: 'Combi60', segg: 'BM', confidence: '高', reason: `独立式宽 ${w}cm · 高 ${h}cm` };
  }
  return { seg: '1D', segg: '1D', confidence: '低', reason: `窄体宽 ${w}cm` };
}

function guessSegGroup(seg, ruleset){
  const rules = (ruleset && ruleset.rules) || (typeof root.BUILTIN_RULESET !== 'undefined' && root.BUILTIN_RULESET.rules) || [];
  const hit = rules.find(r => r.label === seg);
  if(hit && hit.group) return hit.group;
  if(/WINE/i.test(seg)) return 'Wine';
  if(/MD/i.test(seg)) return '多门';
  if(/SBS/i.test(seg)) return 'SBS';
  if(/TM/i.test(seg)) return 'TM';
  if(/1D|TT/i.test(seg)) return '1D';
  return 'BM';
}

/* ============================== 三级 GfK 型号对撞 & 前置周期 ============================== */

function getCol(ds, ...keys){
  if(!ds) return null;
  for(const k of keys){
    if(ds.dcols && ds.dcols[k]) return ds.dcols[k];
    if(ds.cols && ds.cols[k]) return ds.cols[k];
  }
  return null;
}

function buildGfkModelIndex(ds, ruleset){
  const exactMap = new Map();
  const stemMap = new Map();
  const segStats = new Map(); // key = seg -> { models, kwhs, vols, noises, asps, widthBands }
  if(!ds || !ds.n || !ds.cols || !ds.cols.MODEL) {
    return { exactMap, stemMap, segStats, maxYm: 0, minYm: 0 };
  }
  const C = ds.cols;
  const M = C.MODEL, B = C.BRAND, G = getCol(ds, 'GROUPF', 'GROUP'), U = C.UNITS, E = C.EUR, A = C.ASP;
  const S = getCol(ds, 'SEG', 'CAT1'), SG = getCol(ds, 'SEGG', 'CAT2'), MKT = C.COUNTRY, FB = C.FB, EEC = C.EEC, VOL = C.VOL, W = C.WIDTH;
  const ymArr = ds.ym;
  let maxYm = 0, minYm = 999999;

  const mCodes=M.codes, mLabels=M.labels, mLen=mLabels.length;
  const modelKeys=new Array(mLen), modelStems=new Array(mLen);
  for(let j=0;j<mLen;j++){
    const l=mLabels[j];
    if(!l||l==='(空)'){ modelKeys[j]=''; modelStems[j]=''; }
    else{ modelKeys[j]=normModelKey(l); modelStems[j]=stripVariantSuffix(l); }
  }
  const bCodes=B?B.codes:null, bLabels=B?B.labels:null;
  const gCodes=G?G.codes:null, gLabels=G?G.labels:null;
  const sCodes=S?S.codes:null, sLabels=S?S.labels:null;
  const sgCodes=SG?SG.codes:null, sgLabels=SG?SG.labels:null;
  const fbCodes=FB?FB.codes:null, fbLabels=FB?FB.labels:null;
  const eecCodes=EEC?EEC.codes:null, eecLabels=EEC?EEC.labels:null;
  const volVals=VOL&&VOL.kind==='num'?VOL.vals:null;
  const wVals=W&&W.kind==='num'?W.vals:null;
  const uVals=U?U.vals:null, eVals=E?E.vals:null, aVals=A?A.vals:null;
  const mktCodes=MKT?MKT.codes:null, mktLabels=MKT?MKT.labels:null;
  const n=ds.n;

  for(let i = 0; i < n; i++){
    const mc = mCodes[i];
    const mk = modelKeys[mc];
    if(!mk) continue;
    const ym = ymArr ? ymArr[i] : 0;
    if(ym > maxYm) maxYm = ym;
    if(ym > 0 && ym < minYm) minYm = ym;
    const u = uVals && Number.isFinite(uVals[i]) ? uVals[i] : 0;
    const e = eVals && Number.isFinite(eVals[i]) ? eVals[i] : 0;
    const aspRow = aVals && Number.isFinite(aVals[i]) ? aVals[i] : (u > 0 && e > 0 ? e / u : NaN);

    let entry = exactMap.get(mk);
    if(!entry){
      entry = {
        model: mLabels[mc],
        modelKey: mk,
        stemKey: modelStems[mc],
        brand: bCodes ? bLabels[bCodes[i]] : '',
        group: gCodes ? gLabels[gCodes[i]] : '',
        seg: sCodes ? sLabels[sCodes[i]] : '',
        segg: sgCodes ? sgLabels[sgCodes[i]] : '',
        fb: fbCodes ? fbLabels[fbCodes[i]] : '',
        eec: eecCodes ? eecLabels[eecCodes[i]] : '',
        vol: volVals && Number.isFinite(volVals[i]) ? volVals[i] : NaN,
        width: wVals && Number.isFinite(wVals[i]) ? wVals[i] : NaN,
        firstYm: ym || 999999,
        lastYm: ym || 0,
        u: 0,
        e: 0,
        aspSum: 0,
        aspN: 0,
        countries: new Set(),
      };
      exactMap.set(mk, entry);
    }
    if(u > 0){
      entry.u += u;
      if(ym > 0 && ym < entry.firstYm) entry.firstYm = ym;
      if(ym > entry.lastYm) entry.lastYm = ym;
    }
    if(e > 0) entry.e += e;
    if(Number.isFinite(aspRow) && aspRow > 0){ entry.aspSum += aspRow; entry.aspN++; }
    if(mktCodes){
      const cn = mktLabels[mktCodes[i]];
      if(cn && cn !== '(空)') entry.countries.add(cn);
    }
  }

  for(const entry of exactMap.values()){
    if(entry.firstYm === 999999) entry.firstYm = entry.lastYm || 0;
    entry.asp = entry.u > 0 && entry.e > 0 ? Math.round(entry.e / entry.u) : (entry.aspN ? Math.round(entry.aspSum / entry.aspN) : null);
    entry.countriesArr = [...entry.countries];
    entry.brandKey = normBrandKey(entry.brand);
    const sk = entry.stemKey;
    if(sk && sk.length >= 5){
      const list = stemMap.get(sk) || [];
      list.push(entry);
      stemMap.set(sk, list);
    }
    const seg = entry.seg || 'other';
    let st = segStats.get(seg);
    if(!st){ st = { models: [], asps: [], vols: [] }; segStats.set(seg, st); }
    st.models.push(entry);
    if(entry.asp) st.asps.push(entry.asp);
    if(Number.isFinite(entry.vol)) st.vols.push(entry.vol);
  }
  for(const list of stemMap.values()){
    list.sort((a, b) => (b.u || 0) - (a.u || 0));
  }
  return { exactMap, stemMap, segStats, maxYm, minYm: minYm === 999999 ? 0 : minYm };
}

function median(arr){
  const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
  if(!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function percentile(arr, p){
  const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
  if(!a.length) return null;
  const idx = Math.max(0, Math.min(a.length - 1, Math.round((a.length - 1) * p)));
  return a[idx];
}

function diffEprelAgainstGfk(records, ds, ruleset, prevStatuses){
  const mapper = buildGroupMapper(ruleset);
  const idx = buildGfkModelIndex(ds, ruleset);
  const prev = prevStatuses || {};
  const leadByGroup = new Map();
  const nextStatuses = {};

  const src = records || [];
  const enriched = new Array(src.length);
  const brandKeyCache = new Map();
  const cachedBrandKey = b => {
    const k = b || '';
    let v = brandKeyCache.get(k);
    if(v === undefined){ v = normBrandKey(k); brandKeyCache.set(k, v); }
    return v;
  };
  for(let i = 0; i < src.length; i++){
    const raw = src[i];
    const group = mapper.mapBrand(raw.brand, raw.supplier);
    const modelKey = raw.modelKey || normModelKey(raw.model);
    const stemKey = raw.stemKey || stripVariantSuffix(raw.model);

    const exact = idx.exactMap.get(modelKey);
    let status = 'unlaunched';
    let match = null;
    let leadMonths = null;

    if(exact){
      status = 'landed';
      match = exact;
      if(raw.marketYm && exact.firstYm){
        const diff = ymDiffMonths(raw.marketYm, exact.firstYm);
        if(diff != null && diff >= -6 && diff <= 36) leadMonths = diff;
      }
    }else{
      // 仅在同集团或同品牌内找系列变体，避免跨品牌误撞
      const sList = idx.stemMap.get(stemKey);
      if(sList){
        const bKey = cachedBrandKey(raw.brand);
        for(let j = 0; j < sList.length; j++){
          const e = sList[j];
          if((e.brandKey || cachedBrandKey(e.brand)) === bKey || (e.group && e.group === group)){
            status = 'variant';
            match = e;
            break;
          }
        }
      }
    }

    const segInfo = exact && exact.seg && exact.seg !== '(空)' && !raw.manualSeg
      ? { seg: exact.seg, segg: exact.segg || guessSegGroup(exact.seg, ruleset), confidence: '高', reason: '来自 GfK 在售归类' }
      : inferSegment(raw, ruleset);

    const prevStatus = prev[raw.id];
    const newlyLanded = status === 'landed' && (prevStatus === 'unlaunched' || prevStatus === 'variant');
    nextStatuses[raw.id] = status;

    if(status === 'landed' && leadMonths != null){
      let arr = leadByGroup.get(group);
      if(!arr){ arr = []; leadByGroup.set(group, arr); }
      arr.push(leadMonths);
    }

    enriched[i] = Object.assign({}, raw, {
      group,
      modelKey,
      stemKey,
      status,
      newlyLanded,
      seg: segInfo.seg,
      segg: segInfo.segg,
      segConfidence: segInfo.confidence,
      segReason: segInfo.reason,
      leadMonths,
      gfkMatch: match ? {
        model: match.model,
        brand: match.brand,
        firstYm: match.firstYm,
        lastYm: match.lastYm,
        u: Math.round(match.u || 0),
        asp: match.asp,
        countries: match.countriesArr || [],
      } : null,
    });
  }

  const leadStats = {};
  const allLeads = [];
  for(const [g, arr] of leadByGroup.entries()){
    allLeads.push(...arr);
    leadStats[g] = {
      group: g,
      count: arr.length,
      median: Math.round((median(arr) || 0) * 10) / 10,
      avg: Math.round((arr.reduce((s, x) => s + x, 0) / arr.length) * 10) / 10,
      min: Math.min(...arr),
      max: Math.max(...arr),
    };
  }
  const overallLead = allLeads.length
    ? { count: allLeads.length, median: Math.round((median(allLeads) || 0) * 10) / 10, avg: Math.round((allLeads.reduce((s, x) => s + x, 0) / allLeads.length) * 10) / 10 }
    : { count: 0, median: null, avg: null };

  return {
    records: enriched,
    nextStatuses,
    leadStats,
    overallLead,
    gfkIndex: idx,
    groups: mapper.groupNames,
  };
}

/* ============================== 同平台系列族聚类 ============================== */

function clusterPlatforms(enrichedRecords){
  const map = new Map();
  for(const r of (enrichedRecords || [])){
    const wBucket = r.widthCm ? Math.round(r.widthCm / 2) * 2 : 0;
    const hBucket = r.heightCm ? Math.round(r.heightCm / 5) * 5 : 0;
    const vBucket = r.vol ? Math.round(r.vol / 6) * 6 : 0;
    const kBucket = r.kwh ? Math.round(r.kwh / 6) * 6 : 0;
    const nBucket = r.noise ? Math.round(r.noise) : 0;
    // 若硬件参数齐全，用硬件指纹聚类；否则退回 stemKey
    const key = (wBucket && vBucket)
      ? `${r.group}|${r.fb}|${r.seg}|${wBucket}|${hBucket}|${vBucket}|${kBucket}|${nBucket}`
      : `${r.group}|${r.fb}|${r.stemKey}`;
    let fam = map.get(key);
    if(!fam){
      fam = {
        platformId: 'pf_' + key.replace(/[^a-zA-Z0-9_|]/g, '_'),
        group: r.group,
        brand: r.brand,
        fb: r.fb,
        seg: r.seg,
        segg: r.segg,
        eec: r.eec,
        kwh: r.kwh,
        noise: r.noise,
        vol: r.vol,
        widthMm: r.widthMm,
        heightMm: r.heightMm,
        depthMm: r.depthMm,
        widthCm: r.widthCm,
        heightCm: r.heightCm,
        members: [],
        brands: new Set(),
        latestDate: r.marketDate || '',
        unlaunchedCount: 0,
        variantCount: 0,
        landedCount: 0,
      };
      map.set(key, fam);
    }
    fam.members.push(r);
    fam.brands.add(r.brand);
    if(r.marketDate > fam.latestDate) fam.latestDate = r.marketDate;
    if(r.status === 'unlaunched') fam.unlaunchedCount++;
    else if(r.status === 'variant') fam.variantCount++;
    else fam.landedCount++;
    // 取能效最高的代表值
    if(r.eec && (!fam.eec || EEC_ORDER.indexOf(r.eec) < EEC_ORDER.indexOf(fam.eec))) fam.eec = r.eec;
  }

  const out = [];
  for(const fam of map.values()){
    fam.members.sort((a, b) => (b.marketDate || '').localeCompare(a.marketDate || '') || a.model.localeCompare(b.model));
    fam.rep = fam.members[0];
    fam.count = fam.members.length;
    fam.brandsArr = [...fam.brands];
    fam.status = fam.unlaunchedCount > 0 ? 'unlaunched' : (fam.variantCount > 0 ? 'variant' : 'landed');
    fam.hasUnlaunched = fam.unlaunchedCount > 0;
    out.push(fam);
  }
  out.sort((a, b) => (b.hasUnlaunched - a.hasUnlaunched) || (b.latestDate || '').localeCompare(a.latestDate || '') || b.count - a.count);
  return out;
}

/* ============================== 5 类主动盯盘预警引擎 ============================== */

function widthBandOf(wCm){
  if(!Number.isFinite(wCm) || wCm <= 0) return '60cm';
  if(wCm < 57) return '≤55cm';
  if(wCm <= 63) return '60cm';
  if(wCm <= 75) return '70cm';
  if(wCm <= 86) return '83cm';
  return '90cm+';
}

function evaluateAlerts(diffResult, platforms, ds, ruleset, ruleCfg, opt){
  const cfg = Object.assign({}, DEFAULT_RULES, ruleCfg || {}, {
    enabled: Object.assign({}, DEFAULT_RULES.enabled, (ruleCfg && ruleCfg.enabled) || {}),
  });
  const our = cfg.ourGroup || 'Haier';
  const records = diffResult.records || [];
  const alerts = [];
  const hasExplicitYears = !!(opt && Array.isArray(opt.activeYears) && opt.activeYears.length);
  const nowMs = Date.now();
  const recentCutoffMs = nowMs - (cfg.recentDays || 210) * 86400000;

  const isRecent = d => {
    if(hasExplicitYears) return true;
    if(!d) return true;
    const t = Date.parse(d);
    return !Number.isFinite(t) || t >= recentCutoffMs;
  };

  const unlaunchedPlatforms = platforms.filter(p => p.hasUnlaunched);

  // 规则 1：high_eff_raid —— 竞品高能效（A/B 级）或超静音未上盘新品突袭
  if(cfg.enabled.high_eff_raid){
    const highEffSet = new Set(cfg.highEffClasses || ['A', 'B']);
    const grouped = new Map();
    for(const p of unlaunchedPlatforms){
      if(p.group === our || p.group === 'other') continue;
      const isHighEff = p.eec && highEffSet.has(p.eec);
      const isQuiet = Number.isFinite(p.noise) && p.noise <= (cfg.quietMaxDb || 35);
      if(!isHighEff && !isQuiet) continue;
      const gk = `${p.group}|${p.seg}`;
      const bucket = grouped.get(gk) || { group: p.group, seg: p.seg, fb: p.fb, platforms: [], bestEec: '', minNoise: 99, latestDate: '' };
      bucket.platforms.push(p);
      if(p.eec && (!bucket.bestEec || EEC_ORDER.indexOf(p.eec) < EEC_ORDER.indexOf(bucket.bestEec))) bucket.bestEec = p.eec;
      if(Number.isFinite(p.noise) && p.noise < bucket.minNoise) bucket.minNoise = p.noise;
      if(p.latestDate > bucket.latestDate) bucket.latestDate = p.latestDate;
      grouped.set(gk, bucket);
    }
    for(const b of grouped.values()){
      const models = b.platforms.map(p => p.rep.model);
      const tags = [];
      if(b.bestEec && highEffSet.has(b.bestEec)) tags.push(`${b.bestEec} 级能效`);
      if(b.minNoise <= (cfg.quietMaxDb || 35)) tags.push(`${b.minNoise} dB 超静音`);
      alerts.push({
        id: `al_eff_${b.group}_${b.seg}`,
        rule: 'high_eff_raid',
        ruleLabel: '高能效 / 超静音突袭',
        severity: b.bestEec === 'A' || b.platforms.length >= 2 ? 'high' : 'medium',
        title: `${b.group} 在 ${b.seg} 备案 ${b.platforms.length} 个${tags.join(' + ')}未上盘平台`,
        detail: `代表型号：${models.slice(0, 3).join('、')}${models.length > 3 ? ` 等 ${models.length} 平台` : ''}；建议检查我方同品类高能效卡位。`,
        group: b.group,
        seg: b.seg,
        fb: b.fb,
        models,
        eprelIds: b.platforms.map(p => p.rep.eprelId).filter(Boolean),
        date: b.latestDate,
        actionLabel: '去对冲定义新品',
      });
    }
  }

  // 规则 2：spec_breakthrough —— 同宽度段容积 P90 或能耗 P10 标杆突破
  if(cfg.enabled.spec_breakthrough){
    const byBand = new Map();
    for(const r of records){
      const wb = `${r.fb}|${widthBandOf(r.widthCm)}`;
      const st = byBand.get(wb) || { vols: [], kwhs: [] };
      if(Number.isFinite(r.vol)) st.vols.push(r.vol);
      if(Number.isFinite(r.kwh)) st.kwhs.push(r.kwh);
      byBand.set(wb, st);
    }
    for(const st of byBand.values()){
      st.p90Vol = st.vols.length >= 4 ? percentile(st.vols, 0.9) : null;
      st.p10Kwh = st.vols.length >= 4 ? percentile(st.kwhs, 0.1) : null;
    }
    const hits = new Map();
    for(const p of unlaunchedPlatforms){
      if(p.group === our || p.group === 'other') continue;
      const wb = `${p.fb}|${widthBandOf(p.widthCm)}`;
      const st = byBand.get(wb);
      if(!st || st.vols.length < 4) continue;
      const p90Vol = st.p90Vol;
      const p10Kwh = st.p10Kwh;
      const volBreak = Number.isFinite(p.vol) && p90Vol != null && p.vol >= p90Vol && p.vol >= 350;
      const kwhBreak = Number.isFinite(p.kwh) && p10Kwh != null && p.kwh <= p10Kwh && p.kwh > 0;
      if(!volBreak && !kwhBreak) continue;
      const hk = `${p.group}|${wb}`;
      if(!hits.has(hk)){
        const reasons = [];
        if(volBreak) reasons.push(`容积 ${p.vol}L（≥同类 P90 ${p90Vol}L）`);
        if(kwhBreak) reasons.push(`年耗电 ${p.kwh} kWh（≤同类 P10 ${p10Kwh} kWh）`);
        hits.set(hk, {
          id: `al_spec_${p.group}_${p.fb}_${widthBandOf(p.widthCm)}`,
          rule: 'spec_breakthrough',
          ruleLabel: '参数标杆突破',
          severity: (volBreak && kwhBreak) ? 'high' : 'medium',
          title: `${p.group} ${p.rep.model} 刷新 ${p.fb} ${widthBandOf(p.widthCm)} 硬件标杆`,
          detail: `${reasons.join('，')}；归类 ${p.seg}，可一键设为对标标杆。`,
          group: p.group,
          seg: p.seg,
          fb: p.fb,
          models: [p.rep.model],
          eprelIds: p.rep.eprelId ? [p.rep.eprelId] : [],
          date: p.latestDate,
          actionLabel: '设为对标标杆',
        });
      }
    }
    alerts.push(...hits.values());
  }

  // 规则 3：burst_wave —— 单集团单品类近期密集备案 >= threshold 个平台（换代潮信号）
  if(cfg.enabled.burst_wave){
    const byGS = new Map();
    for(const p of unlaunchedPlatforms){
      if(p.group === 'other' || !isRecent(p.latestDate)) continue;
      const k = `${p.group}|${p.seg}`;
      const list = byGS.get(k) || [];
      list.push(p);
      byGS.set(k, list);
    }
    for(const [k, list] of byGS.entries()){
      if(list.length < (cfg.burstThreshold || 3)) continue;
      const [group, seg] = k.split('|');
      const totalSkus = list.reduce((s, p) => s + p.unlaunchedCount, 0);
      alerts.push({
        id: `al_burst_${group}_${seg}`,
        rule: 'burst_wave',
        ruleLabel: '密集换代潮信号',
        severity: group === our ? 'info' : 'high',
        title: `${group} 在 ${seg} 密集备案 ${list.length} 个未上盘新平台（${totalSkus} 型号）`,
        detail: `疑似新一轮换代集中上市窗口；平台涵盖能效 ${[...new Set(list.map(p => p.eec).filter(Boolean))].sort().join('/') || '未知'}。`,
        group,
        seg,
        fb: list[0].fb,
        models: list.map(p => p.rep.model),
        eprelIds: list.map(p => p.rep.eprelId).filter(Boolean),
        date: list[0].latestDate,
        actionLabel: '查看该组新品',
      });
    }
  }

  // 规则 4：defense_gap —— 竞品已备案高价值格（品类 × 高能效），我方 GfK 在售与 EPREL 备案双空白
  if(cfg.enabled.defense_gap){
    const ourGfkCells = new Set();
    if(diffResult.gfkIndex && diffResult.gfkIndex.exactMap){
      for(const e of diffResult.gfkIndex.exactMap.values()){
        if(e.group === our && e.u > 0){
          const ee = normEec(e.eec);
          if(ee) ourGfkCells.add(`${e.seg}|${ee}`);
        }
      }
    }
    const ourEprelCells = new Set();
    for(const r of records){
      if(r.group === our && r.eec) ourEprelCells.add(`${r.seg}|${r.eec}`);
    }
    const rivalCells = new Map();
    for(const p of unlaunchedPlatforms){
      if(p.group === our || p.group === 'other' || !p.eec) continue;
      if(!['A', 'B', 'C'].includes(p.eec)) continue;
      const ck = `${p.seg}|${p.eec}`;
      if(ourGfkCells.has(ck) || ourEprelCells.has(ck)) continue;
      const cur = rivalCells.get(ck) || { seg: p.seg, eec: p.eec, fb: p.fb, groups: new Set(), models: [], latestDate: '' };
      cur.groups.add(p.group);
      cur.models.push(p.rep.model);
      if(p.latestDate > cur.latestDate) cur.latestDate = p.latestDate;
      rivalCells.set(ck, cur);
    }
    for(const cell of rivalCells.values()){
      const grpList = [...cell.groups];
      alerts.push({
        id: `al_gap_${cell.seg}_${cell.eec}`,
        rule: 'defense_gap',
        ruleLabel: '我方防御空白',
        severity: cell.eec === 'A' || grpList.length >= 2 ? 'high' : 'medium',
        title: `我方（${our}）在「${cell.seg} × ${cell.eec}级」暂无在售与备案，${grpList.join(' / ')} 已抢先卡位`,
        detail: `竞品已备案 ${cell.models.length} 个未上盘平台（${cell.models.slice(0, 3).join('、')}），建议评估快速补位立项。`,
        group: grpList[0],
        seg: cell.seg,
        fb: cell.fb,
        eec: cell.eec,
        models: cell.models,
        eprelIds: [],
        date: cell.latestDate,
        actionLabel: '一键定义补位款',
      });
    }
  }

  // 规则 5：newly_landed —— 此前未上盘的 EPREL 型号在新导入的 GfK 月度数据中首次登陆
  if(cfg.enabled.newly_landed){
    const landed = records.filter(r => r.newlyLanded);
    for(const r of landed){
      alerts.push({
        id: `al_landed_${r.id}`,
        rule: 'newly_landed',
        ruleLabel: '已正式登陆市场',
        severity: 'info',
        title: `🚀 ${r.group} ${r.model} 已正式登陆 GfK 零售监测（${r.seg}）`,
        detail: `首月销量出现于 ${r.gfkMatch?.firstYm || '最新月'}，累计 ${r.gfkMatch?.u || 0} 台${r.gfkMatch?.asp ? `，均价 €${r.gfkMatch.asp}` : ''}${r.leadMonths != null ? `，备案→上盘提前期 ${r.leadMonths} 个月` : ''}。`,
        group: r.group,
        seg: r.seg,
        fb: r.fb,
        models: [r.model],
        eprelIds: r.eprelId ? [r.eprelId] : [],
        date: r.marketDate,
        actionLabel: '查看已登陆型号',
      });
    }
  }

  // 规则 6：web_first_seen —— 关注竞品官网/零售电商摘取到数据库无相同型号的新品
  if(cfg.enabled.web_first_seen !== false){
    const webOnly = records.filter(r =>
      r.status === 'unlaunched' && r.group !== our &&
      ((Array.isArray(r.sources) && r.sources.some(s => s === 'brand_site' || s === 'retail' || s === 'custom')) ||
       r.sourceType === 'brand_site' || r.sourceType === 'retail' || r.sourceType === 'custom')
    );
    const bySiteGrp = new Map();
    for(const r of webOnly){
      const k = `${r.sourceSiteName || r.sourceType || '网站'}|${r.group}`;
      const bucket = bySiteGrp.get(k) || { siteName: r.sourceSiteName || '关注网站', group: r.group, seg: r.seg, fb: r.fb, items: [], latestDate: '' };
      bucket.items.push(r);
      if(r.marketDate > bucket.latestDate) bucket.latestDate = r.marketDate;
      bySiteGrp.set(k, bucket);
    }
    for(const b of bySiteGrp.values()){
      const priced = b.items.filter(x => x.estAsp);
      const models = b.items.map(x => x.model);
      alerts.push({
        id: `al_web_${normModelKey(b.siteName)}_${b.group}`,
        rule: 'web_first_seen',
        ruleLabel: '官网/电商首发上新',
        severity: b.items.length >= 2 || priced.length > 0 ? 'high' : 'medium',
        title: `🌐 ${b.siteName} 发现 ${b.group} ${b.items.length} 款库中无相同型号新品`,
        detail: `代表型号：${models.slice(0, 3).join('、')}${priced.length ? `（零售标价 €${priced[0].estAsp} 起）` : ''}；GfK 数据库尚未录得，建议优先研判卡位。`,
        group: b.group,
        seg: b.seg,
        fb: b.fb,
        models,
        eprelIds: b.items.map(x => x.eprelId).filter(Boolean),
        sourceUrl: b.items[0].sourceUrl || '',
        date: b.latestDate,
        actionLabel: '查看网站新品',
      });
    }
  }

  const sevRank = { high: 0, medium: 1, info: 2 };
  alerts.sort((a, b) => (sevRank[a.severity] - sevRank[b.severity]) || (b.date || '').localeCompare(a.date || '') || a.id.localeCompare(b.id));
  return alerts;
}

/* ============================== 机会白点矩阵 & 三档目标规格 & 竞争力雷达 ============================== */

function buildOpportunityMatrix(ds, ruleset, diffResult, platforms, opt){
  opt = opt || {};
  const our = opt.ourGroup || 'Haier';
  const market = opt.market && opt.market !== 'ALL' ? opt.market : null;
  const cells = new Map();
  const S = getCol(ds, 'SEG', 'CAT1');
  const U = getCol(ds, 'UNITS');
  if(!ds || !ds.n || !S || !U){
    return { rows: [], segs: [], bands: [], formula: '' };
  }
  const G = getCol(ds, 'GROUPF', 'GROUP'), PB = getCol(ds, 'PB', 'PRICEBAND', 'PBAND'), E = getCol(ds, 'EUR'), MKT = getCol(ds, 'COUNTRY');
  const ymArr = ds.ym;
  let maxYm = 0;
  for(let i = 0; i < ds.n; i++) if(ymArr[i] > maxYm) maxYm = ymArr[i];
  const latestYear = Math.floor(maxYm / 100);
  const prevYear = latestYear - 1;

  // 统计各 (seg, priceBand) 格的体量、增速、我方份额、头号竞品份额
  for(let i = 0; i < ds.n; i++){
    if(market && MKT && MKT.labels[MKT.codes[i]] !== market) continue;
    const seg = S.labels[S.codes[i]];
    if(!seg || seg === '(空)') continue;
    const band = PB ? PB.labels[PB.codes[i]] : '全价位';
    if(!band || band === '(空)') continue;
    const u = Number.isFinite(U.vals[i]) ? U.vals[i] : 0;
    const eur = E && Number.isFinite(E.vals[i]) ? E.vals[i] : 0;
    const grp = G ? G.labels[G.codes[i]] : 'other';
    const yr = Math.floor(ymArr[i] / 100);

    const k = `${seg}|${band}`;
    let c = cells.get(k);
    if(!c){
      c = { seg, band, u: 0, eur: 0, uCur: 0, uPrev: 0, ourU: 0, byGrp: new Map() };
      cells.set(k, c);
    }
    c.u += u; c.eur += eur;
    if(yr === latestYear) c.uCur += u;
    else if(yr === prevYear) c.uPrev += u;
    if(grp === our) c.ourU += u;
    c.byGrp.set(grp, (c.byGrp.get(grp) || 0) + u);
  }

  // 叠加 EPREL 竞品未上盘平台密度（按 seg 统计）
  const eprelSegMap = new Map();
  for(const p of (platforms || [])){
    if(!p.hasUnlaunched) continue;
    const st = eprelSegMap.get(p.seg) || { rivalPlatforms: 0, ourPlatforms: 0, highEffRival: 0 };
    if(p.group === our) st.ourPlatforms++;
    else if(p.group !== 'other'){
      st.rivalPlatforms++;
      if(p.eec === 'A' || p.eec === 'B') st.highEffRival++;
    }
    eprelSegMap.set(p.seg, st);
  }

  const allCells = [...cells.values()].filter(c => c.u > 0);
  const maxU = Math.max(1, ...allCells.map(c => c.u));
  const maxEprel = Math.max(1, ...[...eprelSegMap.values()].map(x => x.rivalPlatforms));

  const rows = allCells.map(c => {
    const ourShare = c.u > 0 ? c.ourU / c.u : 0;
    let leaderGroup = '', leaderU = 0;
    for(const [g, val] of c.byGrp.entries()){
      if(g !== our && g !== 'other' && val > leaderU){ leaderU = val; leaderGroup = g; }
    }
    const leaderShare = c.u > 0 ? leaderU / c.u : 0;
    const yoy = c.uPrev > 0 ? (c.uCur - c.uPrev) / c.uPrev : 0;
    const ep = eprelSegMap.get(c.seg) || { rivalPlatforms: 0, ourPlatforms: 0, highEffRival: 0 };

    // 透明可解释 0-100 机会评分：规模 30% + 增速 20% + 我方份额缺口 30% + 竞品 EPREL 布局压力 20%
    const scaleScore = Math.round(Math.min(1, Math.log1p(c.u) / Math.log1p(maxU)) * 100);
    const growthScore = Math.round(Math.max(0, Math.min(100, 50 + yoy * 120)));
    const gapScore = Math.round(Math.max(0, Math.min(100, (1 - Math.min(1, ourShare / 0.30)) * 100)));
    const threatScore = Math.round(Math.min(1, ep.rivalPlatforms / maxEprel) * 100);
    const score = Math.round(scaleScore * 0.30 + growthScore * 0.20 + gapScore * 0.30 + threatScore * 0.20);

    return {
      id: `${c.seg}|${c.band}`,
      seg: c.seg,
      band: c.band,
      u: Math.round(c.u),
      eur: Math.round(c.eur),
      asp: c.u > 0 && c.eur > 0 ? Math.round(c.eur / c.u) : null,
      yoy: Math.round(yoy * 1000) / 10,
      ourShare: Math.round(ourShare * 1000) / 10,
      leaderGroup: leaderGroup || '—',
      leaderShare: Math.round(leaderShare * 1000) / 10,
      rivalPlatforms: ep.rivalPlatforms,
      highEffRival: ep.highEffRival,
      ourPlatforms: ep.ourPlatforms,
      score,
      breakdown: { scaleScore, growthScore, gapScore, threatScore },
    };
  });

  rows.sort((a, b) => b.score - a.score || b.u - a.u);

  // 取体量最高的 Top 8 品类 & Top 8 价位带用于热力矩阵展示
  const segTot = new Map(), bandTot = new Map();
  for(const r of rows){
    segTot.set(r.seg, (segTot.get(r.seg) || 0) + r.u);
    bandTot.set(r.band, (bandTot.get(r.band) || 0) + r.u);
  }
  const segs = [...segTot.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0]);
  const bandOrder = (typeof root.rsBands === 'function' ? root.rsBands(ruleset).labels : null) || [];
  const bands = [...bandTot.entries()]
    .sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0])
    .sort((a, b) => {
      const ia = bandOrder.indexOf(a), ib = bandOrder.indexOf(b);
      if(ia >= 0 && ib >= 0) return ia - ib;
      return a.localeCompare(b);
    });

  return {
    rows,
    segs,
    bands,
    formula: '机会分 = 细分规模(30%) + 同比增速(20%) + 我方份额缺口(30%) + 竞品EPREL待上新压力(20%)',
  };
}

function bandMidAsp(band){
  const s = cleanStr(band);
  const m = s.match(/(\d+)\s*[-–~]\s*(\d+)/);
  if(m) return Math.round((Number(m[1]) + Number(m[2])) / 2);
  const hi = s.match(/[>≥]\s*(\d+)/);
  if(hi) return Math.round(Number(hi[1]) * 1.15);
  const lo = s.match(/[<≤]\s*(\d+)/);
  if(lo) return Math.round(Number(lo[1]) * 0.85);
  return 699;
}

/* 生成「守底线 / 主力对标 / 引领标杆」三档建议参数 */
function composeSpecTargets(ds, ruleset, diffResult, target){
  target = target || {};
  const seg = target.seg || 'Combi60';
  const band = target.band || '600-700';
  const fb = target.fb || (/BI/i.test(seg) ? 'BI' : 'FS');

  // 收集同类 GfK Top 20% 机型 & EPREL 竞品前沿机型
  const gfkList = ((diffResult.gfkIndex && diffResult.gfkIndex.segStats.get(seg)?.models) || [])
    .slice().sort((a, b) => (b.u || 0) - (a.u || 0));
  const topGfk = gfkList.slice(0, Math.max(5, Math.ceil(gfkList.length * 0.2)));
  const eprelList = (diffResult.records || []).filter(r => r.seg === seg);
  const eprelUnlaunched = eprelList.filter(r => r.status === 'unlaunched');
  const pool = eprelUnlaunched.length >= 3 ? eprelUnlaunched : (eprelList.length ? eprelList : []);

  const vols = [...topGfk.map(x => x.vol), ...pool.map(x => x.vol)].filter(v => Number.isFinite(v) && v > 50);
  const kwhs = pool.map(x => x.kwh).filter(v => Number.isFinite(v) && v > 40);
  const noises = pool.map(x => x.noise).filter(v => Number.isFinite(v) && v > 20);
  const widths = pool.map(x => x.widthMm).filter(v => Number.isFinite(v) && v > 300);
  const heights = pool.map(x => x.heightMm).filter(v => Number.isFinite(v) && v > 500);
  const depths = pool.map(x => x.depthMm).filter(v => Number.isFinite(v) && v > 300);
  const asps = topGfk.map(x => x.asp).filter(v => Number.isFinite(v) && v > 80);

  const segAspMed = median(asps) || bandMidAsp(band);
  const baseAsp = band && band !== '全价位' ? bandMidAsp(band) : segAspMed;
  const baseVol = Math.round(percentile(vols, 0.5) || (fb === 'BI' ? 270 : /SBS|MD 90|MD 100/.test(seg) ? 560 : /MD 83|Combi80/.test(seg) ? 490 : /70/.test(seg) ? 430 : 365));
  const p75Vol = Math.round(percentile(vols, 0.75) || Math.round(baseVol * 1.07));
  const p92Vol = Math.round(percentile(vols, 0.92) || Math.round(baseVol * 1.15));
  const baseKwh = Math.round(percentile(kwhs, 0.55) || (fb === 'BI' ? 195 : baseVol > 480 ? 290 : 170));
  const p30Kwh = Math.round(percentile(kwhs, 0.30) || Math.round(baseKwh * 0.80));
  const p10Kwh = Math.round(percentile(kwhs, 0.10) || Math.round(baseKwh * 0.65));
  const baseNoise = Math.round(percentile(noises, 0.55) || 37);
  const p30Noise = Math.round(percentile(noises, 0.30) || Math.max(33, baseNoise - 2));
  const p10Noise = Math.round(percentile(noises, 0.10) || Math.max(31, baseNoise - 4));
  const wMm = Math.round(median(widths) || (fb === 'BI' ? 540 : /90|100|SBS/.test(seg) ? 908 : /83|80/.test(seg) ? 830 : /70/.test(seg) ? 700 : 595));
  const hMm = Math.round(median(heights) || (fb === 'BI' ? 1775 : /90|100|SBS/.test(seg) ? 1790 : /83/.test(seg) ? 1900 : 2000));
  const dMm = Math.round(median(depths) || (fb === 'BI' ? 545 : 665));

  const eecOrderFound = pool.map(x => x.eec).filter(Boolean).sort((a, b) => EEC_ORDER.indexOf(a) - EEC_ORDER.indexOf(b));
  const bestEec = eecOrderFound[0] || 'A';
  const midEec = eecOrderFound[Math.floor(eecOrderFound.length * 0.35)] || (bestEec === 'A' ? 'B' : 'C');
  const floorEec = eecOrderFound[Math.floor(eecOrderFound.length * 0.7)] || 'D';

  return {
    seg,
    fb,
    band,
    segAspMed: Math.round(segAspMed),
    sampleCount: { gfk: topGfk.length, eprel: pool.length },
    tiers: {
      floor: {
        key: 'floor', label: '守底线', desc: '对标 GfK 热销中位，控制 BOM 成本快速上量',
        eec: floorEec, kwh: baseKwh, noise: baseNoise, vol: baseVol,
        widthMm: wMm, heightMm: hMm, depthMm: dMm,
        targetAsp: Math.round(baseAsp * 0.92),
        priceIndex: Math.round((baseAsp * 0.92 / Math.max(1, segAspMed)) * 100),
      },
      mainstream: {
        key: 'mainstream', label: '主力对标', desc: '压过 GfK Top20% 与竞品 EPREL 备案中位，主力走量',
        eec: midEec, kwh: p30Kwh, noise: p30Noise, vol: p75Vol,
        widthMm: wMm, heightMm: hMm, depthMm: dMm,
        targetAsp: Math.round(baseAsp),
        priceIndex: Math.round((baseAsp / Math.max(1, segAspMed)) * 100),
      },
      flagship: {
        key: 'flagship', label: '引领标杆', desc: '对标欧盟 EPREL 前沿 P90 旗舰，抢占心智与溢价',
        eec: bestEec, kwh: p10Kwh, noise: p10Noise, vol: p92Vol,
        widthMm: wMm, heightMm: hMm, depthMm: dMm,
        targetAsp: Math.round(baseAsp * 1.15),
        priceIndex: Math.round((baseAsp * 1.15 / Math.max(1, segAspMed)) * 100),
      },
    },
  };
}

/* 实时评估新品草案 5 维竞争力 + 对撞竞品 */
function scoreConcept(concept, ds, ruleset, diffResult){
  const c = concept || {};
  const seg = c.seg || 'Combi60';
  const eprelSeg = (diffResult.records || []).filter(r => r.seg === seg);
  const gfkSeg = ((diffResult.gfkIndex && diffResult.gfkIndex.segStats.get(seg)?.models) || [])
    .slice().sort((a, b) => (b.u || 0) - (a.u || 0));

  const vols = eprelSeg.map(x => x.vol).filter(Number.isFinite);
  const kwhs = eprelSeg.map(x => x.kwh).filter(Number.isFinite);
  const noises = eprelSeg.map(x => x.noise).filter(Number.isFinite);
  const asps = gfkSeg.map(x => x.asp).filter(Number.isFinite);

  const medVol = median(vols) || 365;
  const medKwh = median(kwhs) || 175;
  const medNoise = median(noises) || 36;
  const medAsp = median(asps) || 699;

  // 1. 能效领先度（EEC + 年耗电）
  const eecBase = EEC_SCORE[normEec(c.eec)] || 60;
  const kwhBonus = Number.isFinite(+c.kwh) && medKwh > 0 ? Math.max(-15, Math.min(18, ((medKwh - +c.kwh) / medKwh) * 45)) : 0;
  const effScore = Math.round(Math.max(15, Math.min(100, eecBase * 0.85 + 15 + kwhBonus)));

  // 2. 静音优势
  const noiseScore = Number.isFinite(+c.noise)
    ? Math.round(Math.max(20, Math.min(100, 72 + (medNoise - +c.noise) * 7.5)))
    : 65;

  // 3. 容积效率（相对同类容积 + 占地效率）
  const volScore = Number.isFinite(+c.vol)
    ? Math.round(Math.max(20, Math.min(100, 70 + ((+c.vol - medVol) / Math.max(80, medVol)) * 110)))
    : 65;

  // 4. 尺寸适配（符合欧洲标准厨柜模数 540/595/700/830/908mm + 纵深 ≤ 680mm）
  const w = +c.widthMm || 595, d = +c.depthMm || 665;
  const stdWidths = c.fb === 'BI' ? [540, 560, 690] : [550, 595, 600, 700, 830, 908, 910];
  const minDiffW = Math.min(...stdWidths.map(sw => Math.abs(w - sw)));
  const dimScore = Math.round(Math.max(40, Math.min(100, 96 - minDiffW * 1.1 - Math.max(0, d - 680) * 0.28)));

  // 5. 价格卡位（性价比与品类均价匹配度）
  const asp = +c.targetAsp || medAsp;
  const pi = asp / Math.max(1, medAsp);
  // 综合性能溢价支撑度：若能效/静音高，允许更高 PI
  const specPower = (effScore + noiseScore + volScore) / 3;
  const fairPi = 0.85 + (specPower / 100) * 0.45;
  const priceScore = Math.round(Math.max(25, Math.min(100, 88 - Math.abs(pi - fairPi) * 65)));

  const total = Math.round(effScore * 0.28 + noiseScore * 0.20 + volScore * 0.20 + dimScore * 0.14 + priceScore * 0.18);

  // 直接对撞的 GfK 畅销款（同品类 + 价格 ±22%）
  const gfkRivals = gfkSeg
    .filter(m => !m.asp || Math.abs(m.asp - asp) / Math.max(1, asp) <= 0.28)
    .slice(0, 5)
    .map(m => ({ model: m.model, brand: m.brand, group: m.group, u: Math.round(m.u || 0), asp: m.asp, eec: m.eec || '' }));

  // 直接对撞的 EPREL 未上盘竞品（同品类 + 宽度 ±60mm）
  const eprelRivals = eprelSeg
    .filter(r => r.status !== 'landed' && r.group !== (c.ourGroup || 'Haier'))
    .map(r => {
      const wGap = (r.widthMm && w) ? Math.abs(r.widthMm - w) : 20;
      const vGap = (r.vol && +c.vol) ? Math.abs(r.vol - +c.vol) : 30;
      return { r, dist: wGap * 1.5 + vGap };
    })
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 5)
    .map(x => ({
      model: x.r.model, brand: x.r.brand, group: x.r.group,
      eec: x.r.eec, kwh: x.r.kwh, noise: x.r.noise, vol: x.r.vol,
      dims: x.r.widthMm && x.r.heightMm ? `${x.r.heightMm}×${x.r.widthMm}×${x.r.depthMm || '—'}` : '—',
      status: x.r.status, eprelId: x.r.eprelId,
    }));

  const verdict = total >= 84
    ? '极具引领竞争力：核心指标全面压制欧盟在备竞品，具备高端溢价与份额突破潜力。'
    : total >= 70
      ? '主流强对标方案：规格与价位卡位均衡，建议补强 1 项差异化长板（A 级能效或 ≤34dB 超静音）。'
      : '防御跟进型方案：参数偏保守，直面欧盟竞品高能效换代潮存在掉队风险，建议上调能效或容积目标。';

  return {
    total,
    priceIndex: Math.round(pi * 100),
    medAsp: Math.round(medAsp),
    dims: [
      { key: 'eff', label: '能效领先', score: effScore },
      { key: 'noise', label: '静音优势', score: noiseScore },
      { key: 'vol', label: '容积效率', score: volScore },
      { key: 'dim', label: '尺寸适配', score: dimScore },
      { key: 'price', label: '价格卡位', score: priceScore },
    ],
    verdict,
    gfkRivals,
    eprelRivals,
  };
}

/* ============================== 内置示例 EPREL 备案包（约 60 条，开箱即用） ============================== */

function sampleEprelRecords(ds, ruleset){
  const idx = buildGfkModelIndex(ds, ruleset);
  const gfkModels = [...idx.exactMap.values()].sort((a, b) => (b.u || 0) - (a.u || 0));
  const out = [];
  let seq = 2180401;

  // 1. 取 12 条真实存在于当前数据集的型号 -> 构成「已登陆」对照机（用于真实计算各集团前置周期）
  const pickedGroups = new Map();
  for(const m of gfkModels){
    if(out.length >= 12) break;
    const cnt = pickedGroups.get(m.group) || 0;
    if(cnt >= 2) continue;
    pickedGroups.set(m.group, cnt + 1);
    const lead = 2 + (out.length % 5);
    const fym = m.firstYm || 202506;
    const fy = Math.floor(fym / 100), fm = fym % 100;
    const totalM = fy * 12 + (fm - 1) - lead;
    const by = Math.floor(totalM / 12), bm = (totalM % 12) + 1;
    const fb = /BI/i.test(m.fb) || /BI/i.test(m.seg) ? 'BI' : 'FS';
    const wMm = Number.isFinite(m.width) && m.width > 0 ? (m.width < 200 ? Math.round(m.width * 10) : Math.round(m.width)) : (fb === 'BI' ? 540 : 595);
    const vol = Number.isFinite(m.vol) && m.vol > 40 ? Math.round(m.vol) : (fb === 'BI' ? 268 : 365);
    out.push({
      eprelRegistrationNumber: String(seq++),
      modelIdentifier: m.model,
      supplierOrTrademark: m.brand || m.group,
      energyClass: normEec(m.eec) || ['C', 'D', 'B', 'C'][out.length % 4],
      energyConsAnnual: 145 + (out.length % 5) * 24,
      totalVolume: vol,
      volumeUnfrozen: Math.round(vol * 0.72),
      volumeFrozen: Math.round(vol * 0.28),
      noise: 35 + (out.length % 4),
      noiseClass: (35 + (out.length % 4)) <= 35 ? 'B' : 'C',
      dimensionHeight: fb === 'BI' ? 1775 : 2000,
      dimensionWidth: wMm,
      dimensionDepth: fb === 'BI' ? 545 : 665,
      designType: fb === 'BI' ? 'BUILT_IN' : 'FREE_STANDING',
      placementOnMarketDate: `${by}-${String(bm).padStart(2, '0')}-12`,
      source: 'demo',
    });
  }

  // 2. 生成 10 条「既有系列变体」（与现有畅销型号同主干、不同色码后缀）
  for(let i = 0; i < Math.min(10, gfkModels.length); i++){
    const m = gfkModels[i];
    const base = m.model.replace(/[A-Z0-9]$/, '');
    const variantModel = (base.length >= 6 ? base : m.model) + (i % 2 ? 'X' : 'W');
    if(idx.exactMap.has(normModelKey(variantModel))) continue;
    const fb = /BI/i.test(m.fb) || /BI/i.test(m.seg) ? 'BI' : 'FS';
    out.push({
      eprelRegistrationNumber: String(seq++),
      modelIdentifier: variantModel,
      supplierOrTrademark: m.brand || m.group,
      energyClass: ['B', 'C', 'D'][i % 3],
      energyConsAnnual: 132 + (i % 4) * 22,
      totalVolume: Number.isFinite(m.vol) && m.vol > 50 ? Math.round(m.vol) : 372,
      volumeUnfrozen: 266,
      volumeFrozen: 106,
      noise: 34 + (i % 4),
      noiseClass: 'B',
      dimensionHeight: fb === 'BI' ? 1775 : 2010,
      dimensionWidth: fb === 'BI' ? 540 : 595,
      dimensionDepth: fb === 'BI' ? 545 : 660,
      designType: fb === 'BI' ? 'BUILT_IN' : 'FREE_STANDING',
      placementOnMarketDate: `2026-0${(i % 8) + 1}-18`,
      source: 'demo',
    });
  }

  // 3. 38 条高度逼真的欧盟未上盘新品（涵盖 9 大集团 + 多个同平台衍生壳 + 触发全部预警规则）
  const unlaunchedSpecs = [
    // BSH：Combi60 A级超静音密集换代潮（3 平台 + 同平台变体）
    ['BOSCH', 'KGN39AIAT', 'A', 104, 388, 285, 103, 33, 2030, 600, 665, 'FREE_STANDING', '2026-10-14'],
    ['BOSCH', 'KGN39AIBT', 'A', 104, 388, 285, 103, 33, 2030, 600, 665, 'FREE_STANDING', '2026-10-14'],
    ['SIEMENS', 'KG39NAIAT', 'A', 104, 388, 285, 103, 33, 2030, 600, 665, 'FREE_STANDING', '2026-10-18'],
    ['BOSCH', 'KGN39VXAT', 'A', 112, 396, 290, 106, 34, 2030, 600, 665, 'FREE_STANDING', '2026-11-02'],
    ['SIEMENS', 'KG39NVXBT', 'B', 129, 382, 278, 104, 35, 2030, 600, 665, 'FREE_STANDING', '2026-11-05'],
    ['BOSCH', 'KGN49AIAT', 'A', 118, 448, 320, 128, 34, 2030, 700, 667, 'FREE_STANDING', '2026-11-08'],
    ['BOSCH', 'KGN49AIBT', 'A', 118, 448, 320, 128, 34, 2030, 700, 667, 'FREE_STANDING', '2026-11-08'],
    ['SIEMENS', 'KI86NADD1', 'C', 138, 276, 200, 76, 33, 1772, 558, 548, 'BUILT_IN', '2026-10-25'],
    ['NEFF', 'KI7863DD0', 'C', 138, 276, 200, 76, 33, 1772, 558, 548, 'BUILT_IN', '2026-10-28'],
    // Samsung：Combi60 超大容量 SpaceMax + MD 90
    ['SAMSUNG', 'RB38C7B6AS9/EF', 'A', 108, 412, 298, 114, 35, 2030, 595, 658, 'FREE_STANDING', '2026-10-20'],
    ['SAMSUNG', 'RB38C7B6AB1/EF', 'A', 108, 412, 298, 114, 35, 2030, 595, 658, 'FREE_STANDING', '2026-10-20'],
    ['SAMSUNG', 'RB38C7B5BB1/EF', 'B', 134, 398, 284, 114, 35, 2030, 595, 658, 'FREE_STANDING', '2026-10-29'],
    ['SAMSUNG', 'RB34C7B5AS9/EF', 'A', 102, 362, 248, 114, 35, 1853, 595, 658, 'FREE_STANDING', '2026-11-04'],
    ['SAMSUNG', 'RF65DG9H0EB1EF', 'D', 298, 636, 386, 250, 36, 1830, 912, 723, 'FREE_STANDING', '2026-11-11'],
    ['SAMSUNG', 'RS68CG885DS9EF', 'C', 228, 634, 409, 225, 35, 1780, 912, 716, 'FREE_STANDING', '2026-11-14'],
    ['SAMSUNG', 'BRB26715CWW/EF', 'C', 148, 272, 198, 74, 34, 1775, 540, 550, 'BUILT_IN', '2026-10-12'],
    // LG：A 级超静音 Combi60 + MD 83/90 十字门
    ['LG', 'GBV7280AEV', 'A', 110, 392, 282, 110, 33, 2030, 595, 675, 'FREE_STANDING', '2026-10-15'],
    ['LG', 'GBV7280AMB', 'A', 110, 392, 282, 110, 33, 2030, 595, 675, 'FREE_STANDING', '2026-10-15'],
    ['LG', 'GBV5240BPY', 'B', 136, 387, 277, 110, 34, 2030, 595, 675, 'FREE_STANDING', '2026-11-01'],
    ['LG', 'GMG960EVJE', 'D', 286, 638, 364, 274, 38, 1792, 914, 729, 'FREE_STANDING', '2026-10-22'],
    ['LG', 'GMV960MBDE', 'C', 242, 622, 360, 262, 37, 1792, 914, 729, 'FREE_STANDING', '2026-11-18'],
    // HX (Hisense / Gorenje)：MD 83 / Combi70 性价比高能效突袭
    ['HISENSE', 'RQ760N4BFF', 'C', 224, 588, 368, 220, 36, 1785, 914, 725, 'FREE_STANDING', '2026-10-19'],
    ['HISENSE', 'RB440N4AFA', 'A', 109, 368, 262, 106, 35, 2004, 595, 590, 'FREE_STANDING', '2026-11-03'],
    ['GORENJE', 'NRK620AABXL4', 'A', 109, 368, 262, 106, 35, 2004, 595, 590, 'FREE_STANDING', '2026-11-06'],
    ['HISENSE', 'RM469N4ACE', 'B', 168, 466, 312, 154, 36, 1900, 794, 700, 'FREE_STANDING', '2026-11-16'],
    ['HISENSE', 'RB470N4BFC', 'B', 142, 416, 294, 122, 36, 2000, 700, 665, 'FREE_STANDING', '2026-11-19'],
    // Beko / Whirlpool：BI 嵌入式高能效 + Combi60
    ['BEKO', 'B5RCNA406HXB1', 'A', 114, 375, 269, 106, 34, 2035, 595, 663, 'FREE_STANDING', '2026-10-26'],
    ['GRUNDIG', 'GKPN66930FXD', 'B', 132, 375, 269, 106, 35, 2035, 595, 663, 'FREE_STANDING', '2026-10-30'],
    ['WHIRLPOOL', 'WHC18T594P', 'B', 124, 270, 195, 75, 32, 1770, 540, 545, 'BUILT_IN', '2026-11-10'],
    ['HOTPOINT', 'HBC18T594P', 'B', 124, 270, 195, 75, 32, 1770, 540, 545, 'BUILT_IN', '2026-11-10'],
    // Liebherr：高端超静音 A 级标杆
    ['LIEBHERR', 'CBNsda 575i', 'A', 98, 366, 263, 103, 32, 2015, 597, 675, 'FREE_STANDING', '2026-10-11'],
    ['LIEBHERR', 'CBNbsa 575i', 'A', 98, 366, 263, 103, 32, 2015, 597, 675, 'FREE_STANDING', '2026-10-11'],
    ['LIEBHERR', 'ICBNdi 5183', 'B', 119, 264, 194, 70, 32, 1770, 559, 546, 'BUILT_IN', '2026-11-09'],
    // Electrolux / AEG：BI 嵌入式 + Combi60
    ['AEG', 'NSC7G181ES', 'C', 142, 268, 196, 72, 34, 1772, 546, 549, 'BUILT_IN', '2026-10-16'],
    ['ELECTROLUX', 'LNT7ME36X3', 'B', 135, 378, 274, 104, 35, 2010, 595, 650, 'FREE_STANDING', '2026-11-12'],
    // Midea：MD 83 超薄平嵌
    ['MIDEA', 'MDRF632FIE28', 'C', 198, 492, 330, 162, 37, 1898, 833, 648, 'FREE_STANDING', '2026-11-07'],
    // Haier（我方已备案未上盘 2 款，留出 Combi70 A 级与 BI B 级作为可演练的防御空白！）
    ['Haier', 'HDPW5620ANPD', 'A', 109, 409, 289, 120, 35, 2050, 595, 667, 'FREE_STANDING', '2026-11-15'],
    ['Haier', 'HTF-540DGG7', 'C', 214, 528, 348, 180, 36, 1905, 830, 675, 'FREE_STANDING', '2026-11-20'],
  ];

  for(const [brand, model, eec, kwh, vol, vf, vfrz, noise, h, w, d, dt, date] of unlaunchedSpecs){
    out.push({
      eprelRegistrationNumber: String(seq++),
      modelIdentifier: model,
      supplierOrTrademark: brand,
      energyClass: eec,
      energyConsAnnual: kwh,
      totalVolume: vol,
      volumeUnfrozen: vf,
      volumeFrozen: vfrz,
      noise,
      noiseClass: noise <= 35 ? 'B' : 'C',
      dimensionHeight: h,
      dimensionWidth: w,
      dimensionDepth: d,
      designType: dt,
      placementOnMarketDate: date,
      source: 'demo',
    });
  }

  return parseEprelPayload(out, { ruleset, source: 'demo' }).records;
}

function defaultNpdState(){
  return {
    version: 2,
    records: [],
    rules: JSON.parse(JSON.stringify(DEFAULT_RULES)),
    alertStates: {},     // { [alertId]: 'read' | 'dismissed' | 'starred' }
    prevStatuses: {},    // { [recId]: 'unlaunched' | 'variant' | 'landed' }
    concepts: [],        // 保存的新品立项草案
    watchSites: [
      Object.assign({ enabled: true, lastCheckedAt: null, lastStatus: 'idle', lastSummary: '', lastError: '', modelRegex: '' }, WATCH_SITE_PRESETS[0]),
      Object.assign({ enabled: true, lastCheckedAt: null, lastStatus: 'idle', lastSummary: '', lastError: '', modelRegex: '' }, WATCH_SITE_PRESETS[2]),
      Object.assign({ enabled: true, lastCheckedAt: null, lastStatus: 'idle', lastSummary: '', lastError: '', modelRegex: '' }, WATCH_SITE_PRESETS[9]),
    ],
    ignoredModels: [],   // 用户手工剔除的误抓噪声型号指纹
    crawlEngine: 'auto', // 'auto' (优先 agent-browser -> 内置双模) | 'agent-browser' | 'builtin'
    lastSyncAt: null,
    syncSource: '',
    selectedGroups: ['Haier', 'HX', 'BSH', 'SS', 'LG', 'Beko', 'Midea', 'Electrolux', 'Liebherr'],
    autoSync24h: true,
    desktopNotify: true,
  };
}

const api = {
  EPREL_BASE_URL,
  EEC_ORDER,
  DEFAULT_RULES,
  SOURCE_LABELS,
  WATCH_SITE_PRESETS,
  normModelKey,
  stripVariantSuffix,
  buildGroupMapper,
  parseCsvRows,
  normalizeEprelRecord,
  parseEprelPayload,
  parseEprelCsvFastAsync,
  summarizeEprelCandidates,
  mergeEprelRecords,
  extractModelsFromHtml,
  buildAgentBrowserPrompt,
  inferSegment,
  buildGfkModelIndex,
  diffEprelAgainstGfk,
  clusterPlatforms,
  evaluateAlerts,
  buildOpportunityMatrix,
  composeSpecTargets,
  scoreConcept,
  sampleEprelRecords,
  defaultNpdState,
};

if(typeof module !== 'undefined' && module.exports) module.exports = api;
else root.AnyDNpd = api;
})(globalThis);
