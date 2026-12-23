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
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/ppt.js'), 'utf8'), ctx, { filename: 'ppt.js' });

const { AnyDPlan, AnyDPPT } = ctx;
assert.ok(AnyDPlan && AnyDPPT, 'AnyDPlan and AnyDPPT must load');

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
const pptRes = AnyDPPT.buildPlanDeckPptxBytes(deck, { appVer: '5.5.0' });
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

const pptAligned = AnyDPPT.buildPlanDeckPptxBytes(deck, { appVer: '5.5.0' });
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
const pptEur = AnyDPPT.buildPlanDeckPptxBytes(deck, { appVer: '5.5.0' });
const pptEurXml = Buffer.from(pptEur.bytes).toString('utf8');
assert.ok(pptEurXml.includes('额') && pptEurXml.includes('€10K'), 'PPTX must render EUR metric header and band total');
assert.ok(!pptEurXml.includes('口径由来') && !pptEurXml.includes('仅画布参考') && !pptEurXml.includes('GfK·') && !pptEurXml.includes('已手调'), 'PPTX must exclude canvas-only capsule text');

console.log(`PLAN_PPT_OK slides=${pptRes.slides} images=${pptRes.images} bytes=${pptRes.bytes.length}`);
