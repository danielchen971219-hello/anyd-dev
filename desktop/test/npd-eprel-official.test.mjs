import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const AnyDNpd = require(path.join(ROOT, 'src/core/npd.js'));

// 1. 全量核心脚本 + 拼装后的应用脚本语法校验
const APP_ORDER = [
  '_prologue.js',
  '01-core.js', '02-config-chart.js', '03-table-filter.js', '04-board-rules.js',
  '05-data-export.js', '06-bridge-actions.js', '07-report-topic.js', '07b-strategy-report.js',
  '08a-photo-store.js', '08b-photo-ui.js', '08c-lineup-render.js', '08d-lineup-popovers.js',
  '08e-lineup-export-bridge.js', '10-overview.js', '11-npd.js', '09-workspace-boot.js',
  '_epilogue.js',
];
const appBundle = APP_ORDER.map(f => fs.readFileSync(path.join(ROOT, 'src/app', f), 'utf8')).join('\n');
new vm.Script(appBundle, { filename: 'app.bundle.js' });
for (const coreFile of fs.readdirSync(path.join(ROOT, 'src/core')).filter(f => f.endsWith('.js'))) {
  new vm.Script(fs.readFileSync(path.join(ROOT, 'src/core', coreFile), 'utf8'), { filename: coreFile });
}

// 2. 官方 EPREL 196 列格式样例自测（双年耗电列、D/M/YYYY 上市日期、酒柜标识、BELGIUM 不误判 LG）
const sampleCsv = [
  '"Supplier name","Supplier type","Brand or trademark","Model identifier","Registration identifier","Date of first placing on the market","Wine storage dedicated appliance","Low-noise (such as minibars)","Design type","Dimensions (Height) (mm)","Dimensions (Width) (mm)","Dimensions (Depth) (mm)","Total volume (dm³ or l)","Energy Efficiency Class","Airborne acoustical noise emissions (dB(A) re 1 pW)","Airborne acoustical noise emission class","Annual energy consumption","Annual energy consumption (kWh/annum)","Sum of the volumes of the frozen compartment(s) (Litres)","Sum of the volumes of the chill compartment(s) and the unfrozen compartment(s) (Litres)"',
  '"LG Electronics Deutschland GmbH","SUPPLIER","LG Electronics","GBBS716CEV","2580715","20/1/2026","false","false","Free-standing","1860","597","674","333","C","34","B","","169","113","220"',
  '"Cooler Belgium NV","SUPPLIER","Cooler Belgium","CB-200X","900001","14/9/2024","false","false","Free-standing","1800","600","620","310","D","38","C","210","","90","220"',
  '"Haier Europe","SUPPLIER","Haier","HWS77GDAU1","900002","5/3/2025","true","false","Free-standing","1270","497","585","230","G","37","C","152","","0","230"',
  '"BSH Hausgeräte GmbH","SUPPLIER","BOSCH","KGN39VXAT","900003","12/6/2024","false","false","Free-standing","2030","600","665","363","B","35","B","129","","103","260"',
  '"BSH Hausgeräte GmbH","SUPPLIER","BOSCH","KGN39VXAW","900004","18/6/2024","false","false","Free-standing","2030","600","665","363","B","35","B","129","","103","260"',
  '"BSH Hausgeräte GmbH","SUPPLIER","SIEMENS","KG39NXXA","900005","20/6/2024","false","false","Free-standing","2030","600","665","363","A","33","B","109","","103","260"',
  '"BSH Hausgeräte GmbH","SUPPLIER","SIEMENS","KG49NXXB","900006","22/6/2024","false","false","Free-standing","2030","700","665","440","A","34","B","118","","129","311"',
  '"BSH Hausgeräte GmbH","SUPPLIER","BOSCH","KGN49AICT","900007","25/6/2024","false","false","Free-standing","2030","700","665","440","B","35","B","142","","129","311"',
].join('\n');

const parsed = AnyDNpd.parseEprelPayload(sampleCsv, { source: 'test:csv' });
assert.equal(parsed.records.length, 8);

const lgRec = parsed.records.find(r => r.model === 'GBBS716CEV');
assert.equal(lgRec.eprelId, '2580715');
assert.equal(lgRec.group, 'LG');
assert.equal(lgRec.brand, 'LG Electronics');
assert.equal(lgRec.marketDate, '2026-01-20');
assert.equal(lgRec.marketYear, 2026);
assert.equal(lgRec.kwh, 169);
assert.equal(lgRec.vol, 333);
assert.equal(lgRec.volFresh, 220);
assert.equal(lgRec.volFrozen, 113);
assert.equal(lgRec.noise, 34);
assert.equal(lgRec.heightMm, 1860);
assert.equal(lgRec.widthMm, 597);

const beRec = parsed.records.find(r => r.model === 'CB-200X');
assert.equal(beRec.group, 'other', 'BELGIUM must not falsely map to LG');

const wineRec = parsed.records.find(r => r.model === 'HWS77GDAU1');
assert.equal(wineRec.isWine, true);
assert.equal(AnyDNpd.inferSegment(wineRec).seg, 'Wine');

// 3. 历史年份筛选下 burst_wave 预警不被 recentDays 误杀
const y2024 = parsed.records.filter(r => r.marketYear === 2024);
const diff2024 = AnyDNpd.diffEprelAgainstGfk(y2024, { n: 0, cols: {} }, null, {});
const pf2024 = AnyDNpd.clusterPlatforms(diff2024.records);
const alerts2024 = AnyDNpd.evaluateAlerts(diff2024, pf2024, { n: 0, cols: {} }, null, { burstThreshold: 2 }, { activeYears: [2024] });
assert.ok(alerts2024.some(a => a.rule === 'burst_wave' && a.group === 'BSH'), '2024 year-filtered burst_wave alert should fire');

// 4. 若本机存在用户真实官方 CSV，顺带跑全量回归（57,548 行）
const realCsvPath = '/Users/chenyunhao/Downloads/refrigeratingappliances2019_EN.csv';
if (fs.existsSync(realCsvPath)) {
  const t0 = Date.now();
  const realParsed = AnyDNpd.parseEprelPayload(fs.readFileSync(realCsvPath, 'utf8'), { source: 'real:eprel' });
  const dt = Date.now() - t0;
  assert.ok(realParsed.records.length >= 50000, 'should parse all 57k rows');
  assert.ok(dt < 5000, `parse should stay fast (<5s), got ${dt}ms`);
  const summary = AnyDNpd.summarizeEprelCandidates(realParsed.records);
  assert.ok(summary.nineGroupCount > 10000, 'should match >10k 9-group models');
  assert.ok(summary.years.some(y => y.year === 2026), 'should parse 2026 marketYear');
  console.log(`Real EPREL CSV OK: ${realParsed.records.length} rows in ${dt}ms (9-group=${summary.nineGroupCount}, wine=${summary.wineCount})`);
}

console.log('ALL NPD OFFICIAL EPREL & BUNDLE SYNTAX CHECKS PASSED');
