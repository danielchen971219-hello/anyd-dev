import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const ctx = {
  console, Math, Date, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Map, Set,
  Uint8Array, Uint16Array, Uint32Array, Int32Array, Float64Array, DataView, ArrayBuffer, Blob, TextEncoder, TextDecoder,
  parseInt, parseFloat, isNaN, isFinite, btoa: s => Buffer.from(s, 'binary').toString('base64'),
  atob: s => Buffer.from(s, 'base64').toString('binary'),
};
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/plan.js'), 'utf8'), ctx, { filename: 'plan.js' });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/npd.js'), 'utf8'), ctx, { filename: 'npd.js' });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/lineup.js'), 'utf8'), ctx, { filename: 'lineup.js' });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/ppt.js'), 'utf8'), ctx, { filename: 'ppt.js' });

const { AnyDPlan, AnyDNpd, AnyDLineup, AnyDPPT } = ctx;
assert.ok(AnyDPlan && AnyDNpd && AnyDLineup && AnyDPPT, 'AnyDPlan, AnyDNpd, AnyDLineup and AnyDPPT must load');

// 构造双年份测试 GfK 数据集
const N = 120;
const ym = new Int32Array(N);
const mktCodes = new Int32Array(N), segCodes = new Int32Array(N), grpCodes = new Int32Array(N);
const brdCodes = new Int32Array(N), mdlCodes = new Int32Array(N), eecCodes = new Int32Array(N);
const uVals = new Float64Array(N), eVals = new Float64Array(N), aVals = new Float64Array(N), vVals = new Float64Array(N);
const models = ['Hfr3718dnmd', 'Htr5720enmg', 'Htw7720bnmm', 'RB445N4BIC', 'RF632N4AFC1', 'RB53DG706AB1'];
const groups = ['Haier', 'HX', 'SS'];
const prices = [699, 1049, 1349, 869, 890, 1468];
for (let i = 0; i < N; i++) {
  const m = i % models.length;
  ym[i] = i < 60 ? 202506 : 202606;
  mktCodes[i] = i % 2;
  segCodes[i] = 0;
  grpCodes[i] = m < 3 ? 0 : (m < 5 ? 1 : 2);
  brdCodes[i] = grpCodes[i];
  mdlCodes[i] = m;
  eecCodes[i] = m === 5 ? 0 : 2;
  uVals[i] = 500 + (i % 5) * 120;
  aVals[i] = prices[m];
  eVals[i] = uVals[i] * aVals[i];
  vVals[i] = m === 5 ? 538 : (m === 0 ? 402 : 485);
}
const ds = {
  n: N, ym,
  cols: {
    COUNTRY: { kind: 'cat', labels: ['德国', '法国'], codes: mktCodes },
    BRAND: { kind: 'cat', labels: ['Haier', 'Hisense', 'Samsung'], codes: brdCodes },
    MODEL: { kind: 'cat', labels: models, codes: mdlCodes },
    EEC: { kind: 'cat', labels: ['A', 'B', 'C'], codes: eecCodes },
    VOL: { kind: 'num', vals: vVals },
    UNITS: { kind: 'num', vals: uVals },
    EUR: { kind: 'num', vals: eVals },
    ASP: { kind: 'num', vals: aVals },
  },
  dcols: {
    SEG: { kind: 'cat', labels: ['BM70'], codes: segCodes },
    GROUPF: { kind: 'cat', labels: groups, codes: grpCodes },
  },
};

// 1. 份额矩阵计算与默认双页规划书
const deck = AnyDPlan.defaultPlanState(ds, null, { concepts: [{ name: 'HFR9720CHMBK2', targetAsp: 1499, target: { vol: 500, eec: 'A', noise: 35 }, targetLaunch: '27.3.29' }] });
assert.equal(deck.slides.length, 2);
assert.equal(deck.slides[0].template, 'roadmap');
assert.equal(deck.slides[1].template, 'profit');
const shareEl = deck.slides[0].elements.find(e => e.type === 'share_table');
assert.ok(shareEl && shareEl.data.matrix.rows.length === 5);
const sumStruct = shareEl.data.matrix.rows.reduce((s, r) => s + r.structPct, 0);
assert.ok(Math.abs(sumStruct - 100) < 0.6, `structure shares should sum ~100, got ${sumStruct}`);

// 2. 盈利能力表公式重算 & Excel TSV 粘贴解析（含合并平台空行继承）
const tsv = [
  '平台\t型号\t产地\t销量\t收入\t材料成本\t材料毛利率\t制造费率\t全流程利润率\t环节费率\t环节目标\t零售价\t单台成本\t实际NSV\t目标NSV\t目标成本\t目标毛利\t目标利润率',
  '700*688*1775\tHfr3718dnmd\t合肥\t2730\t101\t52\t49.1%\t6.1%\t-15.9%\t65%\t48%\t699\t1398\t371\t339\t1258\t55%\t1%',
  '\tHfr3718dnmm\t合肥\t642\t28\t12\t57.2%\t5.8%\t-12.5%\t69.7%\t48%\t699\t1370\t433\t339\t1233\t55%\t1%',
].join('\n');
const parsed = AnyDPlan.parsePastedProfitTsv(tsv);
assert.equal(parsed.rows.length, 2);
assert.equal(parsed.rows[1].platform, '700*688*1775', 'merged blank platform cell must inherit previous platform');
assert.ok(parsed.rows[0].fullProfitPct < 0, 'negative profit rate must compute correctly');
assert.equal(parsed.rows[0].targetCost, Math.round(339 * (1 - 0.55)));

// 3. 100% 原生可编辑多页 16:9 PPTX 导出校验（含红虚线框、橙色序号球、嵌入 PNG）
const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
deck.slides[0].elements.push(AnyDPlan.createElement('badge', { x: 1012, y: 150, w: 120, h: 28 }, { num: '1', label: '核心机会' }));
deck.slides[0].elements.push(AnyDPlan.createElement('image', { x: 1020, y: 580, w: 60, h: 60 }, { src: tinyPng, caption: 'test' }));
const pptRes = AnyDPPT.buildPlanDeckPptxBytes(deck, { appVer: '5.6.0' });
assert.equal(pptRes.slides, 2);
assert.ok(pptRes.images >= 1, 'embedded PNG image must be packaged');
assert.equal(pptRes.bytes[0], 0x50);
assert.equal(pptRes.bytes[1], 0x4b);
const ascii = Buffer.from(pptRes.bytes).toString('utf8');
assert.ok(ascii.includes('ppt/slides/slide1.xml'), 'slide1.xml entry missing');
assert.ok(ascii.includes('ppt/slides/slide2.xml'), 'slide2.xml entry missing');
assert.ok(ascii.includes('homePlate'), 'Haier angled banner homePlate geometry missing');
assert.ok(ascii.includes('dashDot'), 'red dashed callout box missing');
assert.ok(ascii.includes('ellipse'), 'orange numbered circle badge missing');
assert.ok(ascii.includes('FCE4D6'), 'profitability peach highlight fill missing');

// 4. 实时 GfK + 新品草案型号搜索（供产品卡即点即换）
const hits = AnyDPlan.searchCatalogModels(ds, { concepts: [{ name: 'HFR9720CHMBK2', seg: 'BM70', targetAsp: 1499, target: { vol: 500, eec: 'A' } }] }, 'hfr', { limit: 10 });
assert.ok(hits.length >= 2, `expected >=2 search hits for 'hfr', got ${hits.length}`);
assert.ok(hits.some(x => x.source === '新品草案' && x.model === 'HFR9720CHMBK2'), 'concept model must be searchable');

// 5. 可调年累份额（periodMode / priceEdges / rivalGroups）+ 六栏价位段严格对齐 + 智小能全链路写回
const customScope = { market: 'ALL', seg: 'BM70', year: 2026, periodMode: 'ytd', priceEdges: [700, 1000, 1300], ourGroup: 'Haier', rivalGroups: ['HX', 'SS'] };
const mxYtd = AnyDPlan.computeShareMatrix(ds, null, customScope);
assert.equal(mxYtd.rows.length, 4, '3 breakpoints must produce 4 price bands');
assert.deepEqual(Array.from(mxYtd.groups), ['Haier', 'HX', 'SS']);
assert.ok(/年累份额/.test(mxYtd.periodLabel));
const mxMat = AnyDPlan.computeShareMatrix(ds, null, Object.assign({}, customScope, { periodMode: 'mat' }));
assert.equal(mxMat.periodMode, 'mat');

const s0 = deck.slides[0];
AnyDPlan.syncRoadmapSlideToScope(s0, ds, null, { concepts: [] }, customScope, { applyLocalDraft: true });
const shEl = s0.elements.find(e => e.type === 'share_table');
const rivEl = s0.elements.find(e => e.type === 'product_lane' && e.data.role === 'rival');
const ourEl = s0.elements.find(e => e.type === 'product_lane' && e.data.role === 'our');
const concEl = s0.elements.find(e => e.type === 'conclusion');
const futEl = s0.elements.find(e => e.type === 'future_lane');
assert.equal(shEl.data.matrix.rows.length, 4);
assert.equal(rivEl.data.lanes.length, 2, 'rival lanes must match selected rivalGroups');
assert.equal(rivEl.data.lanes[0].byBand.length, 4);
assert.equal(ourEl.data.lanes[0].byBand.length, 4);
assert.equal(concEl.data.rows.length, 4, 'conclusions must align 1:1 with price bands');
assert.equal(futEl.data.byBand.length, 4, 'future lineup must align 1:1 with price bands');

const fp = AnyDPlan.buildPlanFactPack({ scope: customScope }, ds, null, { records: [] });
const promptTxt = AnyDPlan.buildPlanZhixiaonengPrompt(fp, { mode: 'full' });
assert.ok(promptTxt.includes('applyPlanInsights') && promptTxt.includes('700-1000'));
const aiReply = '分析完成：\n```json\n' + JSON.stringify({
  persona: [{ title: '高端改善', sub: '德国改善家庭', body: '① A级能效\n② 零嵌', bandSpan: 2 }, { title: '务实家庭', sub: '大众换新', body: '① 大容量\n② 性价比', bandSpan: 2 }],
  conclusions: [{ bandLabel: '1300+', text: '缺A级旗舰', tone: 'high' }, { bandLabel: '1000-1300', text: '容积偏小', tone: 'warn' }],
  targetBar: '市场目标：27年BM70收入↑12%，份额提升3pp',
  target27: '份额+3pp\n毛利+2pp',
  futureLineup: [{ bandLabel: '1300+', model: 'HFR-AI-FLAG', price: '1499€', specs: '520L · A级', hrDate: '27.Q2' }],
  issues: '① 需补1300+ A级平台',
}) + '\n```';
const updatedParts = AnyDPlan.applyPlanInsightsPayload(s0, aiReply, {});
assert.equal(updatedParts.length, 6, `expected all 6 modules updated, got ${updatedParts.join(',')}`);
assert.equal(concEl.data.rows[0].text, '缺A级旗舰');
assert.equal(futEl.data.byBand[0][0].model, 'HFR-AI-FLAG');
assert.equal(s0.targetBar, '市场目标：27年BM70收入↑12%，份额提升3pp');

const pptAligned = AnyDPPT.buildPlanDeckPptxBytes(deck, { appVer: '5.6.0' });
assert.ok(Buffer.from(pptAligned.bytes).toString('utf8').includes('PlanConcBand_'), 'PPTX must contain band-aligned conclusion cells');

// 6. 量份额 / 额份额切换 + 口径由来元数据（导出 PPTX 严禁包含胶囊文案）
const dsMetric = {
  n: 2,
  ym: new Int32Array([202608, 202608]),
  dcols: {
    COUNTRY: { labels: ['DE'], codes: new Int32Array([0, 0]) },
    SEG: { labels: ['BM70'], codes: new Int32Array([0, 0]) },
    GROUPF: { labels: ['Haier', 'BSH'], codes: new Int32Array([0, 1]) },
    UNITS: { vals: new Float64Array([10, 5]) },
    EUR: { vals: new Float64Array([5000, 10000]) },
    ASP: { vals: new Float64Array([500, 2000]) },
  },
};
const scopeBase = { market: 'DE', seg: 'BM70', year: 2026, periodMode: 'ytd', priceEdges: [1000], ourGroup: 'Haier', rivalGroups: ['BSH'] };
const mxUnits = AnyDPlan.computeShareMatrix(dsMetric, null, Object.assign({}, scopeBase, { shareMetric: 'units' }));
const mxEur = AnyDPlan.computeShareMatrix(dsMetric, null, Object.assign({}, scopeBase, { shareMetric: 'eur' }));
assert.equal(mxUnits.metric, 'units');
assert.equal(mxEur.metric, 'eur');
assert.ok(mxUnits.periodLabel.includes('量') && mxEur.periodLabel.includes('额'));
assert.equal(mxUnits.groupTotals[0].sharePct, 66.7);
assert.equal(mxUnits.groupTotals[1].sharePct, 33.3);
assert.equal(mxEur.groupTotals[0].sharePct, 33.3);
assert.equal(mxEur.groupTotals[1].sharePct, 66.7);
assert.ok(mxUnits.rows[1].bandTotalText.endsWith('K'), `expected units bandTotalText ending with K, got ${mxUnits.rows[1].bandTotalText}`);
assert.ok(mxEur.rows[0].bandTotalText.startsWith('€'), `expected eur bandTotalText starting with €, got ${mxEur.rows[0].bandTotalText}`);
assert.equal(mxEur.origin.source, 'GfK 实销');
assert.equal(mxEur.origin.curRange, '2026.01–08');
assert.ok(mxEur.origin.totalText.includes('总额'));

shEl.data.header = mxEur.periodLabel;
shEl.data.matrix = mxEur;
const pptEur = AnyDPPT.buildPlanDeckPptxBytes(deck, { appVer: '5.6.0' });
const pptEurXml = Buffer.from(pptEur.bytes).toString('utf8');
assert.ok(pptEurXml.includes('额') && pptEurXml.includes('€10K'), 'PPTX must render EUR metric header and band total');
assert.ok(!pptEurXml.includes('口径由来') && !pptEurXml.includes('仅画布参考') && !pptEurXml.includes('GfK·') && !pptEurXml.includes('已手调'), 'PPTX must exclude canvas-only capsule text');

// 7. 品牌维度（entityAxis: 'brand'）+ 超过 3 个对手不受硬上限截断 + 缓存型号索引多源检索
const brandNames = ['Haier', 'Candy', 'Bosch', 'Siemens', 'Samsung', 'Hisense', 'LG'];
const groupNames = ['Haier', 'Haier', 'BSH', 'BSH', 'SS', 'HX', 'LG'];
const bN = brandNames.length * 4;
const bYm = new Int32Array(bN), bMkt = new Int32Array(bN), bSeg = new Int32Array(bN);
const bGrp = new Int32Array(bN), bBrd = new Int32Array(bN), bMdl = new Int32Array(bN), bEec = new Int32Array(bN);
const bU = new Float64Array(bN), bE = new Float64Array(bN), bA = new Float64Array(bN), bV = new Float64Array(bN);
const bModels = [];
for (let i = 0; i < bN; i++) {
  const bi = i % brandNames.length;
  const tier = Math.floor(i / brandNames.length);
  bYm[i] = 202606;
  bMkt[i] = 0;
  bSeg[i] = 0;
  bBrd[i] = bi;
  bGrp[i] = groupNames.indexOf(groupNames[bi]);
  const mdlName = `${brandNames[bi].toUpperCase()}-M${tier + 1}`;
  bModels.push(mdlName);
  bMdl[i] = i;
  bEec[i] = tier % 3;
  bU[i] = 300 + bi * 50 + tier * 20;
  bA[i] = 650 + tier * 280; // 650, 930, 1210, 1490
  bE[i] = bU[i] * bA[i];
  bV[i] = 380 + tier * 40;
}
const dsBrands = {
  n: bN, ym: bYm,
  cols: {
    COUNTRY: { kind: 'cat', labels: ['德国'], codes: bMkt },
    BRAND: { kind: 'cat', labels: brandNames, codes: bBrd },
    MODEL: { kind: 'cat', labels: bModels, codes: bMdl },
    EEC: { kind: 'cat', labels: ['A', 'B', 'C'], codes: bEec },
    VOL: { kind: 'num', vals: bV },
    UNITS: { kind: 'num', vals: bU },
    EUR: { kind: 'num', vals: bE },
    ASP: { kind: 'num', vals: bA },
  },
  dcols: {
    SEG: { kind: 'cat', labels: ['BM70'], codes: bSeg },
    GROUPF: { kind: 'cat', labels: ['Haier', 'BSH', 'SS', 'HX', 'LG'], codes: bGrp },
  },
};
const allBrands = AnyDPlan.detectAllBrands(dsBrands, { market: '德国', seg: 'BM70' });
assert.equal(allBrands.length, 7, 'must detect all 7 brands');
const brandScope = {
  market: '德国', seg: 'BM70', year: 2026, periodMode: 'ytd', entityAxis: 'brand',
  priceEdges: [800, 1000, 1300],
  ourGroup: 'Haier',
  rivalGroups: ['Candy', 'Bosch', 'Siemens', 'Samsung', 'Hisense'],
};
const resolvedBrand = AnyDPlan.resolveScopeGroups(brandScope);
assert.equal(resolvedBrand.entityAxis, 'brand');
assert.equal(resolvedBrand.rivalGroups.length, 5, 'must not cap rivalGroups at 3');
const mxBrand = AnyDPlan.computeShareMatrix(dsBrands, null, brandScope);
assert.equal(mxBrand.entityAxis, 'brand');
assert.equal(mxBrand.groups.length, 6);
assert.equal(mxBrand.origin.entityAxisLabel, '品牌');
const luBrand = AnyDPlan.extractLineupCardsForPlan(dsBrands, null, brandScope);
assert.equal(luBrand.rivalLanes.length, 5, 'must extract all 5 rival brand lanes');
assert.equal(luBrand.rivalLanes[0].entity, 'Candy');
assert.ok(luBrand.rivalLanes[1].byBand.flat().every(c => c.brand === 'Bosch'), 'Bosch lane must contain only Bosch models');

// 缓存型号索引命中校验 & 按品牌/来源/价位段过滤
const idx1 = AnyDPlan.buildPlanModelIndex(dsBrands, brandScope);
const idx2 = AnyDPlan.buildPlanModelIndex(dsBrands, brandScope);
assert.strictEqual(idx1, idx2, 'buildPlanModelIndex must return cached index for identical scope');
const boschHits = AnyDPlan.searchCatalogModels(dsBrands, null, '', { scope: brandScope, source: 'gfk', brand: 'Bosch', band: { min: 1000, max: 1300 } });
assert.equal(boschHits.length, 1);
assert.equal(boschHits[0].model, 'BOSCH-M3');

// 8. 扁平 NPD.concepts（11-npd.js 实际存储格式）与嵌套 target.* 向后兼容 + byBand 导出补图
const mixedNpd = {
  concepts: [
    { id: 'c1', name: 'Haier-Flat-A520', brand: 'Candy', ourGroup: 'Haier', seg: 'MD 70', vol: 520, eec: 'A', noise: 34, notes: '零嵌双循环变温', targetAsp: 1499, targetLaunch: '27.Q2' },
    { id: 'c2', name: 'Haier-Legacy-B450', seg: 'Combi60', targetAsp: 950, target: { vol: 450, eec: 'B', noise: 36 }, sellingPoints: '长效保鲜' },
  ],
  records: [
    { model: 'BOSCH-EPREL-99', brand: 'Bosch', group: 'BSH', seg: 'BM70', eec: 'A', vol: 510, noise: 33, estAsp: 1399, status: 'unlaunched', marketDate: '2026-08-01' },
  ],
};
const futFlat = AnyDPlan.extractNpdFutureCards(mixedNpd, brandScope);
assert.equal(futFlat.length, 2);
assert.ok(futFlat[0].specs.includes('520L') && futFlat[0].specs.includes('NEL:A') && futFlat[0].specs.includes('34dB') && futFlat[0].specs.includes('零嵌双循环'), `flat concept specs lost: ${futFlat[0].specs}`);
assert.ok(futFlat[1].specs.includes('450L') && futFlat[1].specs.includes('NEL:B'), `legacy concept specs lost: ${futFlat[1].specs}`);
const conceptHits = AnyDPlan.searchCatalogModels(dsBrands, mixedNpd, 'flat', { source: 'concept', brand: 'Candy' });
assert.equal(conceptHits.length, 1);
assert.equal(conceptHits[0].vol, 520);
assert.equal(conceptHits[0].eec, 'A');
const eprelHits = AnyDPlan.searchCatalogModels(dsBrands, mixedNpd, '', { source: 'eprel', brand: 'Bosch', onlyUnlaunched: true });
assert.equal(eprelHits.length, 1);
assert.equal(eprelHits[0].model, 'BOSCH-EPREL-99');
assert.equal(AnyDNpd.guessSegGroup('MD 70', null), '多门');
assert.equal(AnyDNpd.guessSegGroup('SBS', null), 'SBS');
assert.equal(AnyDNpd.guessSegGroup('Wine', null), 'Wine');

// 9. 一键从已有「对阵」导入规划底图（含虚拟卡、品牌列、每格精选）+ 自动空档清理（不遮挡 + 按钮）
const mockLineup = {
  id: 'lu_demo_1',
  name: '德国多品牌对阵',
  colAxis: 'brand',
  market: '德国',
  focus: 'Haier',
  filters: { seg: ['BM70'] },
};
const mockMatrix = {
  colAxis: 'brand',
  rowAxis: 'price',
  cols: [
    { key: 'Haier', label: 'Haier' },
    { key: 'Bosch', label: 'Bosch' },
    { key: 'Samsung', label: 'Samsung' },
    { key: 'Hisense', label: 'Hisense' },
    { key: 'LG', label: 'LG' },
  ],
  bands: [
    { min: 0, max: 700, label: '<700' },
    { min: 700, max: 1100, label: '700-1100' },
    { min: 1100, max: Infinity, label: '1100+' },
  ],
  cards: [
    // Haier 仅在 700-1100 有机，1100+ 故意留空以触发自动空档框
    { id: 'c_h1', displayName: 'HAIER-M2', brand: 'Haier', group: 'Haier', seg: 'BM70', asp: 930, u: 500, eec: 'B', vol: 420 },
    // Bosch 在 1100+ 放 4 款（验证大对阵默认每格精选 perBandRival=2，且虚拟卡优先保留）
    { id: 'c_b1', displayName: 'BOSCH-V1', brand: 'Bosch', group: 'BSH', seg: 'BM70', asp: 1399, u: 0, eec: 'A', vol: 510, isVirtual: true, virtualBadge: 'EPREL 未上盘' },
    { id: 'c_b2', displayName: 'BOSCH-M4', brand: 'Bosch', group: 'BSH', seg: 'BM70', asp: 1490, u: 450, eec: 'A', vol: 500 },
    { id: 'c_b3', displayName: 'BOSCH-M3', brand: 'Bosch', group: 'BSH', seg: 'BM70', asp: 1210, u: 410, eec: 'B', vol: 460 },
    { id: 'c_s1', displayName: 'SAMSUNG-M4', brand: 'Samsung', group: 'SS', seg: 'BM70', asp: 1490, u: 600, eec: 'A', vol: 500 },
    { id: 'c_x1', displayName: 'HISENSE-M3', brand: 'Hisense', group: 'HX', seg: 'BM70', asp: 1210, u: 550, eec: 'B', vol: 460 },
    { id: 'c_l1', displayName: 'LG-M3', brand: 'LG', group: 'LG', seg: 'BM70', asp: 1210, u: 520, eec: 'B', vol: 460 },
  ],
};
const imported = AnyDPlan.importLineupToPlanSlide(null, mockLineup, mockMatrix, dsBrands, null, mixedNpd, AnyDPlan.pickScopeDefaults(dsBrands));
assert.equal(imported.entityAxis, 'brand');
assert.equal(imported.rivalCount, 4, 'must import all 4 rival brands from lineup');
assert.equal(imported.slide.linkedLineup.id, 'lu_demo_1');
const impRiv = imported.slide.elements.find(e => e.type === 'product_lane' && e.data.role === 'rival');
const impOur = imported.slide.elements.find(e => e.type === 'product_lane' && e.data.role === 'our');
assert.equal(impRiv.data.lanes.length, 4);
assert.equal(impRiv.data.lanes[0].byBand[0].length, 2, 'large cell must be trimmed to perBandRival=2');
assert.equal(impRiv.data.lanes[0].byBand[0][0].model, 'BOSCH-V1', 'virtual card must be preserved with priority');
// 自动空档框存在且留出右侧不遮挡 + 按钮，补齐产品后自动清除
const gapBox = imported.slide.elements.find(e => e.type === 'callout_box' && e.data && e.data.autoGap);
assert.ok(gapBox, 'empty high-tier band must generate autoGap callout');
assert.ok(gapBox.x + gapBox.w <= impOur.x + impOur.w - 20, 'autoGap callout must leave right margin for + button');
// 加一个手动批注框确认不会被自动清理误删
imported.slide.elements.push(AnyDPlan.createElement('callout_box', { x: 400, y: 200, w: 120, h: 60 }, { label: '手动批注' }));
impOur.data.lanes[0].byBand[0].push({ id: 'fill_1', model: 'HAIER-FLAG-1', asp: 1499, eec: 'A', vol: 520 });
AnyDPlan.reconcileAutoGapCallouts(imported.slide);
assert.ok(!imported.slide.elements.some(e => e.type === 'callout_box' && e.data && e.data.autoGap), 'autoGap callout must auto-clear once band is filled');
assert.ok(imported.slide.elements.some(e => e.type === 'callout_box' && e.data && e.data.label === '手动批注'), 'manual callout must remain untouched');

// 10. PPTX 泳道自定义列宽 widthRatio + topOff=22 价位虚线对齐 + future_lane.byBand 实拍图嵌入
impRiv.data.lanes[0].widthRatio = 2;
impRiv.data.lanes[1].widthRatio = 1;
const impFut = imported.slide.elements.find(e => e.type === 'future_lane');
impFut.data.byBand[0] = [{ id: 'fc_img_1', model: 'Haier-Flat-A520', price: '1499€', specs: '520L · NEL:A', hrDate: '27.Q2', image: tinyPng }];
const pptMulti = AnyDPPT.buildPlanDeckPptxBytes({ brandText: 'Haier', brandColor: '#0057A8', slides: [imported.slide] }, { appVer: '5.6.0' });
assert.ok(pptMulti.images >= 1, 'future_lane.byBand PNG image must be packaged into PPTX');
const pptMultiXml = Buffer.from(pptMulti.bytes).toString('utf8');
assert.ok(pptMultiXml.includes('PlanFutImg_'), 'future_lane byBand image shape must be emitted');
assert.ok(pptMultiXml.includes('PlanLaneSep_'), 'multi-lane vertical separator must be emitted');
// 校验 product_lane 水平虚线 y 与 future_lane 水平虚线 y 一致（都扣除了 22px 子表头）
const laneGridMatch = pptMultiXml.match(/name="PlanLaneGrid_\d+_1"[\s\S]*?<a:off x="\d+" y="(\d+)"/);
const futGridMatch = pptMultiXml.match(/name="PlanFutGrid_\d+_1"[\s\S]*?<a:off x="\d+" y="(\d+)"/);
assert.ok(laneGridMatch && futGridMatch, 'both product_lane and future_lane band grid lines must exist');
assert.equal(laneGridMatch[1], futGridMatch[1], `product_lane band line Y (${laneGridMatch[1]}) must equal future_lane band line Y (${futGridMatch[1]})`);

// 11. 真实 AnyDLineup.buildMatrix -> importLineupToPlanSlide 全链路校验（lo/hi 价位段、虚拟卡 badge/image、3D 复合列、EPREL 未上盘无 status 过滤）
const realAllRows = [
  { model: 'HAIER-M2', brand: 'Haier', group: 'Haier', seg: 'BM70', segg: 'BM', fb: 'FS', u: 500, e: 465000, asp: 930, vol: 420, eec: 'B' },
  { model: 'BOSCH-M4', brand: 'Bosch', group: 'BSH', seg: 'BM70', segg: 'BM', fb: 'FS', u: 450, e: 670500, asp: 1490, vol: 500, eec: 'A' },
  { model: 'SAMSUNG-M4', brand: 'Samsung', group: 'SS', seg: 'BM70', segg: 'MD', fb: 'FS', u: 600, e: 894000, asp: 1490, vol: 520, eec: 'A' },
];
const realItems = [
  { id: 'i1', members: ['HAIER-M2'], name: 'HAIER-M2' },
  { id: 'i2', members: ['BOSCH-M4'], name: 'BOSCH-M4', image: tinyPng },
  { id: 'i3', members: ['SAMSUNG-M4'], name: 'SAMSUNG-M4' },
  {
    id: 'i4', members: ['BOSCH-EPREL-V1'], name: 'BOSCH-EPREL-V1', image: tinyPng,
    virtual: { model: 'BOSCH-EPREL-V1', brand: 'Bosch', group: 'BSH', seg: 'BM70', segg: 'BM', fb: 'FS', asp: 1350, vol: 515, eec: 'A', badge: 'EPREL 未上盘' },
  },
];
const realBrandMatrix = AnyDLineup.buildMatrix(realItems, realAllRows, {
  colAxis: 'brand', rowAxis: 'price', priceConfig: { mode: 'custom', edges: [700, 1200] }, emptyRowsMode: 'all', focusValue: 'Haier',
});
const realImpBrand = AnyDPlan.importLineupToPlanSlide(null, { id: 'lu_real_1', name: '真实品牌对阵', colAxis: 'brand', market: '德国', focus: 'Haier', filters: { seg: ['BM70'] } }, realBrandMatrix, dsBrands, null, mixedNpd, AnyDPlan.pickScopeDefaults(dsBrands));
assert.deepEqual(Array.from(realImpBrand.scope.priceEdges), [700, 1200], 'must inherit real AnyDLineup lo/hi price edges instead of falling back to defaults');
const realRiv = realImpBrand.slide.elements.find(e => e.type === 'product_lane' && e.data.role === 'rival');
const boschLane = realRiv.data.lanes.find(l => l.entity === 'Bosch');
assert.ok(boschLane, 'Bosch rival lane must exist');
const virtCard = boschLane.byBand.flat().find(c => c.model === 'BOSCH-EPREL-V1');
assert.ok(virtCard && virtCard.isVirtual, 'real virtual card must be imported');
assert.equal(virtCard.unitsText, 'EPREL 未上盘', 'must preserve real AnyDLineup card.badge');
assert.equal(virtCard.tag, 'EPREL 未上盘', 'must preserve real AnyDLineup virtual badge in tag');
assert.equal(virtCard.image, tinyPng, 'must preserve real AnyDLineup card.image dataUrl');

// 3D 对阵（group × segg）导入必须提取真实集团名，绝不误把 segg 大类名当成泳道
const real3dMatrix = AnyDLineup.buildMatrix(realItems, realAllRows, {
  colAxis: 'group', subColAxis: 'segg', rowAxis: 'price', priceConfig: { mode: 'custom', edges: [800, 1300] }, emptyRowsMode: 'all', focusValue: 'Haier',
});
const realImp3d = AnyDPlan.importLineupToPlanSlide(null, { id: 'lu_real_3d', name: '3D集团对阵', colAxis: 'group', subColAxis: 'segg', market: '德国', focus: 'Haier' }, real3dMatrix, dsBrands, null, mixedNpd, AnyDPlan.pickScopeDefaults(dsBrands));
assert.equal(realImp3d.entityAxis, 'group');
assert.deepEqual(Array.from(realImp3d.scope.rivalGroups).sort(), ['BSH', 'SS'], `3D group×segg import must extract real groups, got ${JSON.stringify(realImp3d.scope.rivalGroups)}`);

// 原始 NPD.records 无 status 字段时，onlyUnlaunched 仍需自动过滤已在 GfK 在售的型号
const rawNpdNoStatus = {
  records: [
    { model: 'BOSCH-M3', brand: 'Bosch', group: 'BSH', eec: 'A', vol: 460 }, // 已在 dsBrands 在售
    { model: 'BOSCH-NEW-2027', brand: 'Bosch', group: 'BSH', eec: 'A', vol: 530 }, // 未上盘
  ],
};
const unlaunchedOnly = AnyDPlan.searchCatalogModels(dsBrands, rawNpdNoStatus, '', { source: 'eprel', brand: 'Bosch', onlyUnlaunched: true });
assert.equal(unlaunchedOnly.length, 1, 'raw EPREL without status must exclude GfK landed models when onlyUnlaunched=true');
assert.equal(unlaunchedOnly[0].model, 'BOSCH-NEW-2027');

console.log(`PLAN_PPT_OK slides=${pptRes.slides} images=${pptRes.images} bytes=${pptRes.bytes.length}`);
