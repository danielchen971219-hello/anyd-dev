import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..', '..');

const AnyDVersion = require(path.join(ROOT, 'src/core/versioning.js'));
const AnyDNpd = require(path.join(ROOT, 'src/core/npd.js'));
const XLSX = require(path.join(ROOT, 'src/vendor/xlsx.full.min.js'));

function makeSandbox() {
  const ctx = {
    console,
    crypto: globalThis.crypto,
    TextEncoder,
    TextDecoder,
    Blob,
    Response,
    CompressionStream: globalThis.CompressionStream,
    DecompressionStream: globalThis.DecompressionStream,
    performance: globalThis.performance,
    setTimeout,
    clearTimeout,
    MessageChannel: globalThis.MessageChannel,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    Int16Array,
    Int32Array,
    Float32Array,
    Float64Array,
    DataView,
    ArrayBuffer,
    Map,
    Set,
    Math,
    Date,
    Number,
    String,
    Object,
    Array,
    JSON,
    Intl,
    Error,
    Promise,
    AnyDVersion,
    AnyDNpd,
    XLSX,
    document: { hidden: true, scripts: [], getElementById: () => null },
    window: {},
  };
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['binning.js', 'engine.js', 'classify.js', 'sample.js', 'browser-runtime.js']) {
    const code = fs.readFileSync(path.join(ROOT, 'src/core', f), 'utf8');
    vm.runInContext(code, ctx, { filename: f });
  }
  // Extract encodeDataset / decodePackedDataset / decodeRaw / readTypedSheet from app files
  const app05 = fs.readFileSync(path.join(ROOT, 'src/app/05-data-export.js'), 'utf8');
  const app09 = fs.readFileSync(path.join(ROOT, 'src/app/09-workspace-boot.js'), 'utf8');
  const encMatch = app05.match(/function encodeDataset\(ds\)\{[\s\S]*?\n\}/);
  const decMatch = app09.match(/function decodePackedDataset\(meta,bytes\)\{[\s\S]*?\n\}/);
  const rawMatch = app09.match(/function decodeRaw\(ds,meta,view\)\{[^\n]*\}/);
  const rtsMatch = app09.match(/function readTypedSheet\(ws\)\{[\s\S]*?\n\}/);
  assert.ok(encMatch && decMatch && rawMatch && rtsMatch, 'failed to extract codec helpers');
  vm.runInContext([encMatch[0], decMatch[0], rawMatch[0], rtsMatch[0]].join('\n'), ctx);
  return ctx;
}

const sb = makeSandbox();

// 1. AnyDVersion.digest parity with sync sha256 on 2MB binary payload
{
  const big = new Uint8Array(2 * 1024 * 1024);
  for (let i = 0; i < big.length; i += 97) big[i] = (i * 31) & 255;
  const t0 = performance.now();
  const hSync = AnyDVersion.sha256(big);
  const tSync = performance.now() - t0;
  const t1 = performance.now();
  const hAsync = await AnyDVersion.digest(big);
  const tAsync = performance.now() - t1;
  assert.equal(hAsync, hSync, 'digest must match sync sha256 bit-exactly');
  assert.equal(await AnyDVersion.digest('anyd-test-字符串'), AnyDVersion.sha256('anyd-test-字符串'));
  console.log(`[1] SHA-256 2MB: sync=${tSync.toFixed(1)}ms, async digest=${tAsync.toFixed(2)}ms (${(tSync / Math.max(0.1, tAsync)).toFixed(1)}x faster)`);
}

// 2. AnyDRaw.push / get / state edge-case parity
{
  const ok = vm.runInContext(`(() => {
    const c = { kind: 'num', vals: [] };
    const samples = [12, 0, null, undefined, NaN, '', '0', false, 'false', { error: '#DIV/0!' }, { error: '#N/A' }, 12, null, { error: '#DIV/0!' }];
    for (const v of samples) {
      AnyDRaw.push(c, v);
      c.vals.push(typeof v === 'number' ? v : NaN);
    }
    const got = samples.map((_, i) => AnyDRaw.get(c, i));
    const states = samples.map((_, i) => AnyDRaw.state(c, i));
    return { got, states, labelsLen: c.raw.labels.length };
  })()`, sb);
  assert.deepEqual(JSON.parse(JSON.stringify(ok.got)), [12, 0, null, null, null, '', '0', false, 'false', { error: '#DIV/0!' }, { error: '#N/A' }, 12, null, { error: '#DIV/0!' }]);
  assert.equal(ok.states[0], '数值');
  assert.equal(ok.states[1], '数值 0');
  assert.equal(ok.states[2], '空白');
  assert.equal(ok.states[5], '空字符串');
  assert.equal(ok.states[6], '数字文本');
  assert.equal(ok.states[7], '逻辑值');
  assert.equal(ok.states[9], 'Excel 错误');
  // Duplicate null/undefined/NaN/error share dict slots
  assert.equal(ok.labelsLen, 7);
  console.log('[2] AnyDRaw edge cases OK (labels deduplicated to 7)');
}

// 3. sampleDataset + buildDatasetAsync 50,000 rows × 47 cols benchmark + lazy quality
{
  const res = await vm.runInContext(`(async () => {
    RULESET = BUILTIN_RULESET;
    const t0 = performance.now();
    const r1 = genSampleRows(20261009, '西班牙', 1.32e6);
    const r2 = genSampleRows(20261010, '意大利', 1.55e6);
    const baseRows = r1.concat(r2.slice(1));
    const header = r1[0];
    // Expand to ~50k rows across 4 markets by cloning with new country names
    const bigRows = [header];
    const mkts = ['西班牙', '意大利', '法国', '德国', '英国'];
    let mi = 0;
    while (bigRows.length - 1 < 50000) {
      const m = mkts[mi++ % mkts.length];
      for (let i = 1; i < baseRows.length && bigRows.length - 1 < 50000; i++) {
        const nr = baseRows[i].slice();
        nr[0] = m;
        bigRows.push(nr);
      }
    }
    const genMs = performance.now() - t0;

    const tb0 = performance.now();
    const dsSync = buildDataset([{ name: '50k', rows: bigRows }], null, { type: 'file', files: ['50k'] });
    const buildSyncMs = performance.now() - tb0;

    const ta0 = performance.now();
    let ticks = 0;
    const dsAsync = await buildDatasetAsync([{ name: '50k', rows: bigRows }], null, { type: 'file', files: ['50k'] }, null, () => { ticks++; });
    const buildAsyncMs = performance.now() - ta0;

    assertEq = (a, b, msg) => { if (a !== b) throw new Error(msg + ': ' + a + ' !== ' + b); };
    assertEq(dsSync.n, dsAsync.n, 'row count mismatch');
    assertEq(dsSync.cols.UNITS.vals[100], dsAsync.cols.UNITS.vals[100], 'UNITS mismatch');

    const tp0 = performance.now();
    prepare(dsSync);
    const descBefore = Object.getOwnPropertyDescriptor(dsSync, 'quality');
    const prepMs = performance.now() - tp0;

    const tq0 = performance.now();
    const q = dsSync.quality;
    const qualMs = performance.now() - tq0;
    const descAfter = Object.getOwnPropertyDescriptor(dsSync, 'quality');

    const te0 = performance.now();
    const packed = encodeDataset(dsSync);
    const encMs = performance.now() - te0;

    const td0 = performance.now();
    const decoded = decodePackedDataset(packed.meta, packed.bytes);
    const decMs = performance.now() - td0;

    // Test unaligned byteOffset slice as well
    const pad = new Uint8Array(packed.bytes.byteLength + 3);
    pad.set(packed.bytes, 3);
    const decodedUnaligned = decodePackedDataset(packed.meta, pad.subarray(3));

    const tr0 = performance.now();
    const cls = legacyClassifyRows(dsSync, BUILTIN_RULESET);
    const clsMs = performance.now() - tr0;

    const tdg0 = performance.now();
    const dgLight = diagnoseRules(dsSync, BUILTIN_RULESET, { light: true });
    const dgLightMs = performance.now() - tdg0;

    const tdg1 = performance.now();
    const dgFull = diagnoseRules(dsSync, BUILTIN_RULESET);
    const dgFullMs = performance.now() - tdg1;

    // Sample dataset quick check
    const sds = sampleDataset();
    prepare(sds);

    return {
      n: dsSync.n, genMs, buildSyncMs, buildAsyncMs, ticks, prepMs, qualMs, encMs, decMs, clsMs, dgLightMs, dgFullMs,
      lazyBefore: typeof descBefore.get === 'function',
      memoAfter: 'value' in descAfter,
      negRows: q.neg.rows,
      hasConflict: !!q.conflict,
      conflictRows: q.conflict ? q.conflict.rows : 0,
      hasYearLabels: Array.isArray(q.yearLabels),
      decodedN: decoded.n,
      decodedUnalignedN: decodedUnaligned.n,
      clsDiffOk: cls.codes.length === dsSync.n,
      lightParity: dgLight.covered.models === dgFull.covered.models && dgLight.covered.units === dgFull.covered.units && dgLight.gaps.length === 0 && dgLight.boundaries.length === 0,
      sampleN: sds.n,
    };
  })()`, sb);

  assert.equal(res.lazyBefore, true, 'quality should be lazy getter after prepare');
  assert.equal(res.memoAfter, true, 'quality should memoize to value property after read');
  assert.equal(res.decodedN, res.n);
  assert.equal(res.decodedUnalignedN, res.n);
  assert.equal(res.lightParity, true, 'diagnoseRules({light:true}) must match covered counts');
  assert.ok(res.buildSyncMs < 1500, `buildDataset 50k too slow: ${res.buildSyncMs}ms`);
  assert.ok(res.encMs < 500, `encodeDataset 50k too slow: ${res.encMs}ms`);
  assert.ok(res.decMs < 500, `decodePackedDataset 50k too slow: ${res.decMs}ms`);
  assert.ok(res.sampleN > 10000);
  console.log(`[3] 50k×47 rows: buildSync=${res.buildSyncMs.toFixed(0)}ms, buildAsync=${res.buildAsyncMs.toFixed(0)}ms (${res.ticks} ticks), prepare(lazy)=${res.prepMs.toFixed(0)}ms, quality=${res.qualMs.toFixed(0)}ms, encode=${res.encMs.toFixed(0)}ms, decode=${res.decMs.toFixed(0)}ms, classify=${res.clsMs.toFixed(0)}ms, diagLight=${res.dgLightMs.toFixed(0)}ms vs full=${res.dgFullMs.toFixed(0)}ms`);
}

// 4. Encode / decode round-trip bit-exactness (i32n NaN, f32, f64, cat, raw)
{
  const ok = vm.runInContext(`(() => {
    const ds = {
      n: 4,
      ym: new Int32Array([202501, 202502, 202503, 202504]),
      source: { type: 'test' },
      report: { files: [], skipped: [] },
      cols: {
        CAT: { kind: 'cat', header: 'C', labels: ['A', 'B'], codes: new Int32Array([0, 1, 0, 1]) },
        INTN: { kind: 'num', header: 'I', vals: new Float64Array([10, NaN, -5, 0]), raw: { labels: [null, '0'], codes: new Int32Array([-1, 0, -1, 1]) } },
        F32: { kind: 'num', header: 'F3', vals: new Float64Array([Math.fround(1.5), NaN, Math.fround(2.25), 0]) },
        F64: { kind: 'num', header: 'F6', vals: new Float64Array([1.123456789012345, 2.987654321098765, NaN, -3.141592653589793]) },
      },
    };
    const packed = encodeDataset(ds);
    const out = decodePackedDataset(packed.meta, packed.bytes);
    const sameNaN = (a, b) => (a === b) || (a !== a && b !== b);
    for (let i = 0; i < 4; i++) {
      if (out.ym[i] !== ds.ym[i]) return 'ym mismatch';
      if (out.cols.CAT.codes[i] !== ds.cols.CAT.codes[i]) return 'cat mismatch';
      if (!sameNaN(out.cols.INTN.vals[i], ds.cols.INTN.vals[i])) return 'i32n mismatch';
      if (out.cols.INTN.raw.codes[i] !== ds.cols.INTN.raw.codes[i]) return 'raw mismatch';
      if (!sameNaN(out.cols.F32.vals[i], ds.cols.F32.vals[i])) return 'f32 mismatch';
      if (!sameNaN(out.cols.F64.vals[i], ds.cols.F64.vals[i])) return 'f64 mismatch';
    }
    return 'ok';
  })()`, sb);
  assert.equal(ok, 'ok');
  console.log('[4] TypedArray encode/decode round-trip exact OK');
}

// 5. Project.init() + loadData() cache hit & parallel settings()
{
  const files = new Map();
  let gzReads = 0;
  let concurrentAssets = 0, maxConcurrentAssets = 0;
  const fakeFs = {
    async list() { return ['a.txt', 'b.txt']; },
    async json(rel) { return files.has(rel) ? JSON.parse(new TextDecoder().decode(files.get(rel))) : null; },
    async bytes(rel) { if (rel.endsWith('.gz')) gzReads++; if (!files.has(rel)) throw Object.assign(new Error('ENOENT'), { name: 'NotFoundError' }); return files.get(rel); },
    async text(rel) {
      if (rel.includes('html-assets')) {
        concurrentAssets++;
        maxConcurrentAssets = Math.max(maxConcurrentAssets, concurrentAssets);
        await new Promise(r => setTimeout(r, 20));
        concurrentAssets--;
      }
      return new TextDecoder().decode(files.get(rel));
    },
    async write(rel, v) {
      const b = v instanceof Uint8Array ? v : new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v));
      files.set(rel, b);
    },
  };
  const proj = new sb.AnyDBrowserRuntime.Project(fakeFs);
  await proj.init();
  await proj.persistInitial();
  const payloadBytes = new Uint8Array(4096);
  for (let i = 0; i < payloadBytes.length; i++) payloadBytes[i] = i & 255;
  await proj.commit({
    settings: {
      lib: { items: ['data:image/png;base64,' + 'A'.repeat(9000), 'data:image/png;base64,' + 'B'.repeat(9000)] },
      rulesets: [],
      rulesets_unused: 0,
    },
    data: { meta: { n: 10, cols: {} }, bytes: payloadBytes },
  });
  const proj2 = new sb.AnyDBrowserRuntime.Project(fakeFs);
  await proj2.init();
  assert.equal(gzReads, 1, 'init() should read .gz once');
  const loaded = await proj2.loadData();
  assert.equal(gzReads, 1, 'loadData() after init() must hit _dataCache (no second disk read)');
  assert.equal(loaded.bytes.byteLength, payloadBytes.byteLength);
  const st = await proj2.settings();
  assert.equal(st.lib.items.length, 2);
  assert.ok(maxConcurrentAssets >= 2, `settings() should read assets concurrently, got max=${maxConcurrentAssets}`);
  console.log(`[5] Project cache hit (gzReads=${gzReads}) & parallel settings (maxConcurrent=${maxConcurrentAssets}) OK`);
}

// 6. readTypedSheet dense (0.18.5) vs sparse parity
{
  const aoa = [['国家', '销量', '备注'], ['西班牙', 120, 'OK'], ['意大利', 85, null], ['法国', '', { t: 'e', v: 0x07, w: '#DIV/0!' }]];
  const wsSparse = XLSX.utils.aoa_to_sheet(aoa);
  wsSparse['C4'] = { t: 'e', v: 0x07, w: '#DIV/0!' };
  const buf = XLSX.write({ SheetNames: ['S1'], Sheets: { S1: wsSparse } }, { type: 'buffer', bookType: 'xlsx' });
  const wbDense = XLSX.read(buf, { type: 'buffer', dense: true, cellStyles: false, cellHTML: false, cellNF: false });
  const wbSparse = XLSX.read(buf, { type: 'buffer', dense: false });
  assert.ok(Array.isArray(wbDense.Sheets.S1), 'SheetJS 0.18.5 dense mode returns Array');
  sb._wsDense = wbDense.Sheets.S1;
  sb._wsSparse = wbSparse.Sheets.S1;
  const cmp = vm.runInContext('({ d: readTypedSheet(_wsDense), s: readTypedSheet(_wsSparse) })', sb);
  assert.deepEqual(JSON.parse(JSON.stringify(cmp.d)), JSON.parse(JSON.stringify(cmp.s)), 'dense readTypedSheet must match sparse output exactly');
  console.log('[6] readTypedSheet dense vs sparse exact parity OK');
}

// 7. parseEprelCsvFastAsync parity + evaluateAlerts benchmark on 10,000+ records
{
  const realCsvPath = '/Users/chenyunhao/Downloads/refrigeratingappliances2019_EN.csv';
  if (fs.existsSync(realCsvPath)) {
    const csvText = fs.readFileSync(realCsvPath, 'utf8');
    const t0 = performance.now();
    const syncRes = AnyDNpd.parseEprelPayload(csvText, { source: 'sync:test' });
    const syncMs = performance.now() - t0;
    const t1 = performance.now();
    let progCalls = 0;
    const asyncRes = await AnyDNpd.parseEprelCsvFastAsync(csvText, { source: 'sync:test' }, () => { progCalls++; });
    const asyncMs = performance.now() - t1;
    assert.equal(asyncRes.records.length, syncRes.records.length);
    assert.equal(asyncRes.skipped, syncRes.skipped);
    assert.equal(asyncRes.records[0].eprelId, syncRes.records[0].eprelId);
    assert.ok(progCalls >= 2, 'async parser should emit progress');

    const nine = asyncRes.records.filter(r => r.group !== 'other' && !r.isWine);
    const diff = AnyDNpd.diffEprelAgainstGfk(nine, { n: 0, cols: {} }, null, {});
    const pfs = AnyDNpd.clusterPlatforms(diff.records);
    const ta = performance.now();
    const alerts = AnyDNpd.evaluateAlerts(diff, pfs, { n: 0, cols: {} }, null, {}, {});
    const alertMs = performance.now() - ta;
    assert.ok(alertMs < 500, `evaluateAlerts on ${nine.length} records should be fast, got ${alertMs.toFixed(1)}ms`);
    console.log(`[7] Real EPREL (${syncRes.records.length} rows): sync=${syncMs.toFixed(0)}ms, async=${asyncMs.toFixed(0)}ms (${progCalls} progress ticks); evaluateAlerts(${nine.length} recs / ${pfs.length} platforms)=${alertMs.toFixed(1)}ms (${alerts.length} alerts)`);

    // 7b. Full 57k EPREL vs 50k GfK DS end-to-end diff/cluster/alerts benchmark
    const modelLabels = Array.from({ length: 4000 }, (_, i) => 'MOD-' + i);
    const gfk50k = {
      n: 50000,
      ym: new Int32Array(50000).fill(202601),
      cols: {
        MODEL: { kind: 'cat', labels: modelLabels, codes: Int32Array.from({ length: 50000 }, (_, i) => i % 4000) },
        BRAND: { kind: 'cat', labels: ['HAIER', 'BOSCH', 'LG', 'SAMSUNG', 'BEKO'], codes: Int32Array.from({ length: 50000 }, (_, i) => i % 5) },
        COUNTRY: { kind: 'cat', labels: ['西班牙', '意大利', '法国', '德国'], codes: Int32Array.from({ length: 50000 }, (_, i) => i % 4) },
        UNITS: { kind: 'num', vals: new Float64Array(50000).fill(10) },
        EUR: { kind: 'num', vals: new Float64Array(50000).fill(7000) },
      },
      dcols: {
        SEG: { kind: 'cat', labels: ['Combi60', 'MD 90', 'SBS'], codes: Int32Array.from({ length: 50000 }, (_, i) => i % 3) },
        SEGG: { kind: 'cat', labels: ['BM', '多门', 'SBS'], codes: Int32Array.from({ length: 50000 }, (_, i) => i % 3) },
        GROUPF: { kind: 'cat', labels: ['Haier', 'BSH', 'LG', 'SS', 'Beko'], codes: Int32Array.from({ length: 50000 }, (_, i) => i % 5) },
      },
    };
    const td50 = performance.now();
    const diffFull = AnyDNpd.diffEprelAgainstGfk(asyncRes.records, gfk50k, null, {});
    const diffFullMs = performance.now() - td50;
    const tc50 = performance.now();
    const pfsFull = AnyDNpd.clusterPlatforms(diffFull.records);
    const clustFullMs = performance.now() - tc50;
    const ta50 = performance.now();
    const alFull = AnyDNpd.evaluateAlerts(diffFull, pfsFull, gfk50k, null, {}, {});
    const alFullMs = performance.now() - ta50;
    assert.ok(diffFullMs < 1500, `57k EPREL vs 50k GfK diff too slow: ${diffFullMs.toFixed(0)}ms`);
    console.log(`[7b] Full 57k EPREL vs 50k GfK: diff=${diffFullMs.toFixed(0)}ms, cluster=${clustFullMs.toFixed(0)}ms, alerts=${alFullMs.toFixed(0)}ms (${alFull.length} alerts)`);
  } else {
    console.log('[7] Skipped real EPREL CSV (file not present)');
  }
}

// 8. gfkRawTable fast path on 10,000 rows
{
  const rawRes = vm.runInContext(`(() => {
    const rows = [['RETAIL AUDIT COOLING FR SEPTEMBER 2026']];
    rows.push(['NO.', 'BRAND', 'MODEL', 'CONSTR.2', 'SALES UNITS', 'SALES EUR']);
    for (let i = 1; i <= 10000; i++) {
      rows.push([i, i % 2 ? 'HAIER' : 'BOSCH', 'M-' + i, i % 3 ? 'FREESTANDING' : 'BUILT IN', 10 + (i % 20), 6000 + i]);
    }
    rows.push(['TOTAL', '', '', '', 200000, 120000000]);
    const t0 = performance.now();
    const g = gfkRawTable(rows, 'GfK-FR-202609.xlsx');
    const ms = performance.now() - t0;
    return { ms, n: g.rows.length, dropped: g.dropped, hdr: g.rows[0], r1: g.rows[1] };
  })()`, sb);
  assert.equal(rawRes.n, 10001);
  assert.equal(rawRes.dropped, 1);
  assert.equal(rawRes.hdr[0], '国家');
  assert.equal(rawRes.hdr[1], 'month');
  assert.equal(rawRes.hdr.at(-2), 'F/B');
  assert.equal(rawRes.hdr.at(-1), 'ASP');
  assert.equal(rawRes.r1[0], '法国');
  assert.equal(rawRes.r1[1], 202609);
  assert.equal(rawRes.r1.at(-2), 'FS');
  assert.ok(rawRes.ms < 100, `gfkRawTable 10k too slow: ${rawRes.ms.toFixed(1)}ms`);
  console.log(`[8] gfkRawTable 10k rows: ${rawRes.ms.toFixed(1)}ms (dropped=${rawRes.dropped} total row) OK`);
}

// 9. npdPersistState strips records & prevStatuses above threshold (< 20KB)
{
  const app11 = fs.readFileSync(path.join(ROOT, 'src/app/11-npd.js'), 'utf8');
  const fnMatch = app11.match(/function npdPersistState\(\)\{[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'npdPersistState must exist');
  const bigRecs = Array.from({ length: 1000 }, (_, i) => ({ id: 'ep_' + i, model: 'MODEL-' + i, brand: 'Haier', desc: 'x'.repeat(200) }));
  const bigPrev = {};
  for (let i = 0; i < 1000; i++) bigPrev['ep_' + i] = 'unlaunched';
  const npdCtx = {
    NPD_IDB_THRESHOLD: 300,
    NPD: { version: 1, records: bigRecs, prevStatuses: bigPrev, rules: { ourGroup: 'Haier' }, concepts: [] },
    idb: { set: async () => {}, del: async () => {} },
    clone: v => JSON.parse(JSON.stringify(v)),
    Object, Array,
  };
  vm.createContext(npdCtx);
  vm.runInContext(fnMatch[0], npdCtx);
  const persisted = npdCtx.npdPersistState();
  const sz = JSON.stringify(persisted).length;
  assert.equal(persisted.records.length, 0);
  assert.equal(Object.keys(persisted.prevStatuses).length, 0);
  assert.equal(persisted.recordsInIdb, true);
  assert.equal(persisted.recordsCount, 1000);
  assert.ok(sz < 2000, `persisted NPD meta should be tiny, got ${sz} bytes`);
  console.log(`[9] npdPersistState stripped 1000 records + prevStatuses -> ${sz} bytes OK`);
}

// 10. Strict Web Worker execution of bundled single-file SheetJS on 15k×16 XLSX
{
  const distHtml = path.join(ROOT, 'dist/anyd-gfk-html/scripts/anyd_app.html');
  if (fs.existsSync(distHtml)) {
    const html = fs.readFileSync(distHtml, 'utf8');
    const xm = html.match(/<script type="text\/plain" id="anyd-vendor-xlsx">([\s\S]*?)<\/script>/);
    assert.ok(xm, 'inline xlsx must exist in dist html');
    const app05 = fs.readFileSync(path.join(ROOT, 'src/app/05-data-export.js'), 'utf8');
    const s0 = app05.indexOf('function buildImportWorkerSource'), s1 = app05.indexOf('function disposeImportWorker');
    const bCtx = {}; vm.createContext(bCtx); vm.runInContext(app05.slice(s0, s1), bCtx);
    const workerSrc = bCtx.buildImportWorkerSource(xm[1], '');
    let posted = null;
    const wCtx = {
      console, TextDecoder, TextEncoder, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float64Array, ArrayBuffer, DataView,
      Map, Set, Date, Math, RegExp, Error, Object, Array, String, Number, Boolean, JSON, parseInt, parseFloat, isNaN, isFinite,
      postMessage(d) { posted = d; },
    };
    wCtx.self = wCtx; wCtx.globalThis = wCtx;
    vm.createContext(wCtx);
    const tw0 = performance.now();
    vm.runInContext(workerSrc, wCtx, { filename: 'import-worker.js' });
    const bootMs = performance.now() - tw0;
    const hdr = ['国家', 'month', 'Group', 'BRAND', 'MODEL', 'CONSTR.2', 'F/B', 'NO. OF DOORS', 'FREEZ. POSITION', 'HEIGHT IN CM', 'WIDTH IN CM', 'NET LTRS. TOTAL', '21EN.EFF.CLASS', 'SALES UNITS', 'SALES EUR', 'PRICE EUR/UN.'];
    const aoa = [hdr];
    for (let i = 0; i < 15000; i++) aoa.push(['西班牙', 202601 + (i % 6), 'Haier', 'HAIER', 'HTF-' + (i % 1500), 'FREESTANDING', 'FS', '2', 'FREEZER BOTTOM', 185, 60, 340, 'B', 12 + (i % 50), 9600 + (i % 1000), 800]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Sheet1');
    const xBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const ab = xBuf.buffer.slice(xBuf.byteOffset, xBuf.byteOffset + xBuf.byteLength);
    const tp0 = performance.now();
    wCtx.onmessage({ data: { id: 1, kind: 'xlsx', buf: ab, fileName: '15k.xlsx' } });
    const parseMs = performance.now() - tp0;
    assert.equal(posted && posted.ok, true, 'strict Worker must parse XLSX without error');
    assert.equal(posted.result.sheets[0].rows.length, 15001);
    console.log(`[10] Strict Web Worker 15k×16 XLSX (${(xBuf.length / 1024).toFixed(0)}KB): boot=${bootMs.toFixed(0)}ms, parse=${parseMs.toFixed(0)}ms OK`);
  }
}

// 11. EPREL 100x Import Parity & Speedup (CSV two-phase index, object array key-cache, OOXML col-sheet, cached GfK index/matrix)
{
  // 11a. RFC 4180 multiline quoted cell + escaped quotes parity
  const quotedCsv = [
    '"Supplier name","Brand or trademark","Model identifier","Registration identifier","Date of first placing on the market","Wine storage dedicated appliance","Low-noise (such as minibars)","Design type","Dimensions (Height) (mm)","Dimensions (Width) (mm)","Dimensions (Depth) (mm)","Total volume (dm³ or l)","Energy Efficiency Class","Annual energy consumption (kWh/annum)"',
    '"Haier ""Europe""\nTrading","Haier","HDPW5620ANPD","990001","15/6/2026","false","false","Free-standing","2050","595","667","409","A","109"',
    '"BOSCH GmbH","BOSCH","KGN39""X""","990002","1/11/2025","false","false","Free-standing","2030","600","665","363","B","129"',
  ].join('\n');
  const qIdx = AnyDNpd.indexEprelCsv(quotedCsv, { source: 'q:test' });
  const qMat = AnyDNpd.materializeEprelCsv(qIdx, null);
  assert.equal(qMat.length, 2, 'RFC 4180 multiline quoted CSV must parse 2 rows');
  assert.equal(qMat[0].supplier, 'Haier "Europe"\nTrading');
  assert.equal(qMat[0].group, 'Haier');
  assert.equal(qMat[0].marketDate, '2026-06-15');
  assert.equal(qMat[1].model, 'KGN39"X"');
  assert.equal(qMat[1].group, 'BSH');
  assert.equal(qMat[1].marketDate, '2025-11-01');

  // 11b. Real 45.3MB / 57,548-row EPREL CSV exact parity & speedups
  const realCsvPath = '/Users/chenyunhao/Downloads/refrigeratingappliances2019_EN.csv';
  if (fs.existsSync(realCsvPath)) {
    const csvText = fs.readFileSync(realCsvPath, 'utf8');
    const ti0 = performance.now();
    const indexed = AnyDNpd.indexEprelCsv(csvText, { source: 'real:idx' });
    const indexMs = performance.now() - ti0;

    const tp0 = performance.now();
    const fullParsed = AnyDNpd.parseEprelPayload(csvText, { source: 'real:idx' });
    const fullParseMs = performance.now() - tp0;
    const refSummary = AnyDNpd.summarizeEprelCandidates(fullParsed.records);

    assert.equal(indexed.summary.total, refSummary.total, 'indexed total mismatch');
    assert.equal(indexed.summary.nineGroupCount, refSummary.nineGroupCount, 'indexed nineGroupCount mismatch');
    assert.equal(indexed.summary.otherCount, refSummary.otherCount, 'indexed otherCount mismatch');
    assert.equal(indexed.summary.wineCount, refSummary.wineCount, 'indexed wineCount mismatch');
    assert.equal(indexed.summary.lowNoiseCount, refSummary.lowNoiseCount, 'indexed lowNoiseCount mismatch');
    assert.equal(indexed.summary.noDateCount, refSummary.noDateCount, 'indexed noDateCount mismatch');
    assert.deepEqual(indexed.summary.years, refSummary.years, 'indexed years breakdown mismatch');

    const maxYear = refSummary.years[0].year;
    const defFilter = {
      onlyNine: true,
      excludeWine: true,
      excludeLowNoise: false,
      selectedYears: new Set([maxYear, maxYear - 1, maxYear - 2]),
      includeOlder: false,
      includeNoDate: false,
    };
    const tc0 = performance.now();
    const fastCount = AnyDNpd.countIndexedEprel(indexed, defFilter);
    const countMs = performance.now() - tc0;
    const expectedDef = fullParsed.records.filter(r =>
      r.group !== 'other' && !r.isWine && r.marketYear && defFilter.selectedYears.has(r.marketYear)
    );
    assert.equal(fastCount, expectedDef.length, 'countIndexedEprel default filter mismatch');

    const tm0 = performance.now();
    const defRecs = AnyDNpd.materializeEprelCsv(indexed, defFilter);
    const matDefMs = performance.now() - tm0;
    assert.equal(defRecs.length, expectedDef.length, 'materialized default length mismatch');

    const allRecs = AnyDNpd.materializeEprelCsv(indexed, null);
    assert.equal(allRecs.length, fullParsed.records.length, 'materialized full length mismatch');
    const fields = ['id', 'eprelId', 'model', 'brand', 'group', 'fb', 'eec', 'kwh', 'vol', 'volFresh', 'volFrozen', 'noise', 'heightMm', 'widthMm', 'depthMm', 'marketDate', 'marketYear', 'marketYm', 'isWine', 'isLowNoise'];
    for (let i = 0; i < allRecs.length; i += 17) {
      const a = allRecs[i], b = fullParsed.records[i];
      for (const k of fields) assert.equal(a[k], b[k], `row ${i} field ${k} mismatch`);
    }

    const tmg0 = performance.now();
    const mergedFast = AnyDNpd.mergeEprelRecords([], defRecs, null, [], { deduped: true, preMapped: true });
    const mergeFastMs = performance.now() - tmg0;
    assert.equal(mergedFast.records.length, defRecs.length);

    const td0 = performance.now();
    const diffDef = AnyDNpd.diffEprelAgainstGfk(mergedFast.records, { n: 0, cols: {} }, null, {});
    const pfDef = AnyDNpd.clusterPlatforms(diffDef.records);
    const alDef = AnyDNpd.evaluateAlerts(diffDef, pfDef, { n: 0, cols: {} }, null, {}, {});
    const dcaMs = performance.now() - td0;

    // Timing budgets on real 45.3MB CSV
    assert.ok(indexMs < 200, `indexEprelCsv too slow: ${indexMs.toFixed(1)}ms`);
    assert.ok(matDefMs < 150, `materializeEprelCsv default too slow: ${matDefMs.toFixed(1)}ms`);
    assert.ok(mergeFastMs < 5, `mergeEprelRecords fast path too slow: ${mergeFastMs.toFixed(2)}ms`);
    assert.ok(dcaMs < 200, `diff+cluster+alerts on default selection too slow: ${dcaMs.toFixed(1)}ms`);
    console.log(`[11a] Real EPREL 45.3MB (${refSummary.total} rows): index=${indexMs.toFixed(1)}ms, count=${countMs.toFixed(3)}ms, matDefault(${defRecs.length})=${matDefMs.toFixed(1)}ms, mergeFast=${mergeFastMs.toFixed(2)}ms, dca=${dcaMs.toFixed(1)}ms (${alDef.length} alerts), fullParse=${fullParseMs.toFixed(1)}ms`);

    // 11c. 5,000-row × 196-col object array (JSON / SheetJS fallback) speed check
    const nl0 = csvText.indexOf('\n');
    const parseLineSimple = line => {
      const out = []; let cur = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQ) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') inQ = false; else cur += ch; }
        else { if (ch === '"') inQ = true; else if (ch === ',') { out.push(cur.trim()); cur = ''; } else cur += ch; }
      }
      out.push(cur.trim()); return out;
    };
    const hdrs = parseLineSimple(csvText.slice(0, nl0));
    const objs5k = [];
    let p = nl0 + 1;
    for (let i = 0; i < 5000 && p < csvText.length; i++) {
      let nl = csvText.indexOf('\n', p); if (nl < 0) nl = csvText.length;
      const vals = parseLineSimple(csvText.slice(p, nl > p && csvText.charCodeAt(nl - 1) === 13 ? nl - 1 : nl));
      p = nl + 1;
      const o = {};
      for (let j = 0; j < hdrs.length; j++) o[hdrs[j]] = vals[j] || '';
      objs5k.push(o);
    }
    const tobj0 = performance.now();
    const objParsed = AnyDNpd.parseEprelPayload(objs5k, { source: 'obj5k' });
    const objMs = performance.now() - tobj0;
    assert.equal(objParsed.records.length, 5000);
    assert.ok(objMs < 200, `5k 196-col object array parse too slow: ${objMs.toFixed(1)}ms`);
    console.log(`[11b] 5k×196-col EPREL object array (JSON/XLSX fallback): ${objMs.toFixed(1)}ms OK`);
  }

  // 11d. Streaming Native OOXML Worker (firstSheetOnly) + indexEprelColSheet parity vs SheetJS
  {
    const app05 = fs.readFileSync(path.join(ROOT, 'src/app/05-data-export.js'), 'utf8');
    const s0 = app05.indexOf('function buildImportWorkerSource'), s1 = app05.indexOf('function disposeImportWorker');
    const bCtx = {}; vm.createContext(bCtx); vm.runInContext(app05.slice(s0, s1), bCtx);
    const workerSrc = bCtx.buildImportWorkerSource('', '');
    let posted = null;
    const wCtx = {
      console, TextDecoder, TextEncoder, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float64Array, ArrayBuffer, DataView,
      Blob, DecompressionStream,
      Map, Set, Date, Math, RegExp, Error, Object, Array, String, Number, Boolean, JSON, parseInt, parseFloat, isNaN, isFinite,
      postMessage(d) { posted = d; },
    };
    wCtx.self = wCtx; wCtx.globalThis = wCtx;
    vm.createContext(wCtx);
    vm.runInContext(workerSrc, wCtx, { filename: 'ooxml-eprel-worker.js' });

    const hdr = ['Supplier name', 'Brand or trademark', 'Model identifier', 'Registration identifier', 'Date of first placing on the market', 'Wine storage dedicated appliance', 'Low-noise (such as minibars)', 'Design type', 'Dimensions (Height) (mm)', 'Dimensions (Width) (mm)', 'Dimensions (Depth) (mm)', 'Total volume (dm³ or l)', 'Energy Efficiency Class', 'Airborne acoustical noise emissions (dB(A) re 1 pW)', 'Annual energy consumption (kWh/annum)', 'Sum of the volumes of the frozen compartment(s) (Litres)', 'Sum of the volumes of the chill compartment(s) and the unfrozen compartment(s) (Litres)', 'Extra1', 'Extra2', 'Extra3', 'Extra4', 'Extra5', 'Extra6', 'Extra7', 'Extra8'];
    const aoa = [hdr];
    for (let i = 0; i < 2000; i++) {
      const grp = i % 4 === 0 ? 'Haier' : i % 4 === 1 ? 'BOSCH' : i % 4 === 2 ? 'SAMSUNG' : 'LocalBrand';
      // Mix string EU dates and numeric Excel serial dates (45658 = 2025-01-01, 46023 = 2026-01-01)
      const dt = i % 3 === 0 ? 46023 + (i % 60) : `${1 + (i % 28)}/${1 + (i % 12)}/${2024 + (i % 3)}`;
      aoa.push([grp + ' Europe', grp, `M${i}X`, `${700000 + i}`, dt, i % 10 === 0 ? 'true' : 'false', 'false', i % 5 === 0 ? 'Built-in' : 'Free-standing', 2000, 600, 660, 360, ['A', 'B', 'C', 'D'][i % 4], 34 + (i % 6), 110 + (i % 80), 100, 260, 'x', 'y', 'z', 1, 2, 3, 4, 5]);
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'EPREL');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['ShouldBeSkipped'], [1]]), 'Notes');
    const xBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const ab = xBuf.buffer.slice(xBuf.byteOffset, xBuf.byteOffset + xBuf.byteLength);

    const tx0 = performance.now();
    await wCtx.onmessage({ data: { id: 1, kind: 'xlsx-fast', firstSheetOnly: true, buf: ab, fileName: 'eprel2k.xlsx' } });
    assert.equal(posted && posted.ok && posted.result.kind === 'xlsx-col', true);
    assert.equal(posted.result.sheets.length, 1, 'firstSheetOnly must only parse sheet 0');
    const colIdx = AnyDNpd.indexEprelColSheet(posted.result.sheets[0], posted.result.sst, { source: 'xlsx:test' });
    const colRecs = AnyDNpd.materializeEprelColSheet(colIdx, null);
    const colMs = performance.now() - tx0;

    // Compare against SheetJS sheet_to_json + parseEprelPayload
    const wbRef = XLSX.read(xBuf, { type: 'buffer', dense: true });
    const refRows = XLSX.utils.sheet_to_json(wbRef.Sheets[wbRef.SheetNames[0]], { defval: '' });
    const refRecs = AnyDNpd.parseEprelPayload(refRows, { source: 'xlsx:test' }).records;
    assert.equal(colRecs.length, refRecs.length);
    for (let i = 0; i < colRecs.length; i += 7) {
      assert.equal(colRecs[i].eprelId, refRecs[i].eprelId);
      assert.equal(colRecs[i].model, refRecs[i].model);
      assert.equal(colRecs[i].group, refRecs[i].group);
      assert.equal(colRecs[i].marketDate, refRecs[i].marketDate);
      assert.equal(colRecs[i].isWine, refRecs[i].isWine);
      assert.equal(colRecs[i].fb, refRecs[i].fb);
      assert.equal(colRecs[i].kwh, refRecs[i].kwh);
      assert.equal(colRecs[i].vol, refRecs[i].vol);
    }
    console.log(`[11c] OOXML firstSheetOnly + indexEprelColSheet 2k×25 XLSX: ${colMs.toFixed(1)}ms exact parity OK`);
  }

  // 11e. Cached buildGfkModelIndex & buildOpportunityMatrix (<5ms on 2nd call)
  {
    const N = 20000;
    const ds = {
      n: N,
      ym: new Int32Array(N).fill(202601),
      cols: {
        MODEL: { kind: 'cat', labels: Array.from({ length: 2000 }, (_, i) => 'MOD-' + i), codes: Int32Array.from({ length: N }, (_, i) => i % 2000) },
        BRAND: { kind: 'cat', labels: ['HAIER', 'BOSCH'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
        COUNTRY: { kind: 'cat', labels: ['德国', '法国'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
        UNITS: { kind: 'num', vals: new Float64Array(N).fill(5) },
        EUR: { kind: 'num', vals: new Float64Array(N).fill(3500) },
      },
      dcols: {
        SEG: { kind: 'cat', labels: ['Combi60', 'MD 90'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
        SEGG: { kind: 'cat', labels: ['BM', '多门'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
        GROUPF: { kind: 'cat', labels: ['Haier', 'BSH'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
        PB: { kind: 'cat', labels: ['600-700', '700-800'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
      },
    };
    const idx1 = AnyDNpd.buildGfkModelIndex(ds, null);
    const tci = performance.now();
    const idx2 = AnyDNpd.buildGfkModelIndex(ds, null);
    const cacheIdxMs = performance.now() - tci;
    assert.equal(idx1, idx2, 'buildGfkModelIndex should return cached WeakMap entry');
    const mx1 = AnyDNpd.buildOpportunityMatrix(ds, null, { gfkIndex: idx1 }, [], { ourGroup: 'Haier' });
    const tcm = performance.now();
    const mx2 = AnyDNpd.buildOpportunityMatrix(ds, null, { gfkIndex: idx1 }, [], { ourGroup: 'Haier' });
    const cacheMxMs = performance.now() - tcm;
    assert.equal(mx2.rows.length, mx1.rows.length);
    assert.ok(cacheIdxMs < 5 && cacheMxMs < 5, `cached GfK index/matrix too slow: ${cacheIdxMs.toFixed(2)}ms / ${cacheMxMs.toFixed(2)}ms`);
    console.log(`[11d] WeakMap cache hit: buildGfkModelIndex=${cacheIdxMs.toFixed(3)}ms, buildOpportunityMatrix=${cacheMxMs.toFixed(3)}ms OK`);
  }

  // 11f. Async abortable EPREL pipeline parity + mid-run AbortSignal cancellation
  {
    const N = 4000;
    const ds = {
      n: N,
      ym: new Int32Array(N).fill(202601),
      cols: {
        MODEL: { kind: 'cat', labels: Array.from({ length: 500 }, (_, i) => 'MOD-' + i), codes: Int32Array.from({ length: N }, (_, i) => i % 500) },
        BRAND: { kind: 'cat', labels: ['HAIER', 'BOSCH'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
        COUNTRY: { kind: 'cat', labels: ['德国', '法国'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
        UNITS: { kind: 'num', vals: new Float64Array(N).fill(10) },
        EUR: { kind: 'num', vals: new Float64Array(N).fill(7000) },
      },
      dcols: {
        SEG: { kind: 'cat', labels: ['Combi60', 'MD 90'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
        SEGG: { kind: 'cat', labels: ['BM', '多门'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
        GROUPF: { kind: 'cat', labels: ['Haier', 'BSH'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
        PB: { kind: 'cat', labels: ['600-700', '700-800'], codes: Int32Array.from({ length: N }, (_, i) => i % 2) },
      },
    };
    const recs = [];
    const prev = {};
    for (let i = 0; i < 400; i++) {
      recs.push({
        id: 'ep_' + i, eprelId: String(900000 + i),
        model: i < 120 ? ('MOD-' + i) : ('NEW-' + i),
        modelKey: (i < 120 ? ('MOD-' + i) : ('NEW-' + i)).toUpperCase().replace(/[^A-Z0-9]/g, ''),
        brand: i % 2 === 0 ? 'HAIER' : 'BOSCH',
        group: i % 2 === 0 ? 'Haier' : 'BSH',
        fb: 'FS', eec: ['A', 'B', 'C'][i % 3], vol: 360 + (i % 80), kwh: 120 + (i % 60),
        noise: 34 + (i % 5), widthCm: 60, heightCm: 200, widthMm: 595, heightMm: 2000, depthMm: 660,
        marketDate: '2026-01-15', marketYear: 2026, marketYm: 202601, sources: ['eprel'], sourceType: 'eprel',
      });
      if (i < 80) prev['ep_' + i] = 'unlaunched'; // triggers 80 newly_landed -> capped at 50 + 1 summary
    }
    const dSync = AnyDNpd.diffEprelAgainstGfk(recs, ds, null, prev);
    const dAsync = await AnyDNpd.diffEprelAgainstGfkAsync(recs, ds, null, prev);
    assert.equal(dAsync.records.length, dSync.records.length);
    assert.equal(dAsync.overallLead.count, dSync.overallLead.count);
    for (let i = 0; i < dSync.records.length; i += 11) {
      assert.equal(dAsync.records[i].status, dSync.records[i].status);
      assert.equal(dAsync.records[i].seg, dSync.records[i].seg);
      assert.equal(dAsync.records[i].newlyLanded, dSync.records[i].newlyLanded);
    }
    const pSync = AnyDNpd.clusterPlatforms(dSync.records);
    const pAsync = await AnyDNpd.clusterPlatformsAsync(dAsync.records);
    assert.equal(pAsync.length, pSync.length);
    assert.equal(pAsync[0].platformId, pSync[0].platformId);

    const aSync = AnyDNpd.evaluateAlerts(dSync, pSync, ds, null, null, {});
    const aAsync = await AnyDNpd.evaluateAlertsAsync(dAsync, pAsync, ds, null, null, {});
    assert.equal(aAsync.length, aSync.length);
    const landedAlerts = aAsync.filter(a => a.rule === 'newly_landed' || a.rule === 'newly_landed_summary' || a.id.startsWith('al_landed_'));
    assert.equal(landedAlerts.length, 51, 'newly_landed > 60 must cap to 50 individual + 1 summary');

    const mSync = AnyDNpd.mergeEprelRecords(recs.slice(0, 100), recs.slice(50, 200), null, [], { preMapped: true });
    const mAsync = await AnyDNpd.mergeEprelRecordsAsync(recs.slice(0, 100), recs.slice(50, 200), null, [], { preMapped: true });
    assert.equal(mAsync.records.length, mSync.records.length);
    assert.equal(mAsync.added, mSync.added);
    assert.equal(mAsync.updated, mSync.updated);

    const ctrl = new AbortController();
    const timeoutErr = Object.assign(new Error('timeout'), { code: 'OP_TIMEOUT' });
    ctrl.abort(timeoutErr);
    await assert.rejects(() => AnyDNpd.diffEprelAgainstGfkAsync(recs, ds, null, prev, { signal: ctrl.signal }), err => err && err.code === 'OP_TIMEOUT');
    await assert.rejects(() => AnyDNpd.mergeEprelRecordsAsync(recs, recs, null, [], { signal: ctrl.signal }), err => err && err.code === 'OP_TIMEOUT');
    console.log('[11f] Async pipeline parity + newly_landed cap(51) + AbortSignal OK');
  }

  // 11g. OOXML eprelColFilter prunes irrelevant columns in wide (>=40 col) EPREL XLSX
  {
    const app05 = fs.readFileSync(path.join(ROOT, 'src/app/05-data-export.js'), 'utf8');
    const s0 = app05.indexOf('function buildImportWorkerSource'), s1 = app05.indexOf('function disposeImportWorker');
    const bCtx = {}; vm.createContext(bCtx); vm.runInContext(app05.slice(s0, s1), bCtx);
    const workerSrc = bCtx.buildImportWorkerSource('', '');
    let posted = null;
    const wCtx = {
      console, TextDecoder, TextEncoder, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float64Array, ArrayBuffer, DataView,
      Blob, DecompressionStream,
      Map, Set, Date, Math, RegExp, Error, Object, Array, String, Number, Boolean, JSON, parseInt, parseFloat, isNaN, isFinite,
      postMessage(d) { posted = d; },
    };
    wCtx.self = wCtx; wCtx.globalThis = wCtx;
    vm.createContext(wCtx);
    vm.runInContext(workerSrc, wCtx, { filename: 'ooxml-eprel-wide-worker.js' });

    const baseHdr = ['Supplier name', 'Brand or trademark', 'Model identifier', 'Registration identifier', 'Date of first placing on the market', 'Energy Efficiency Class', 'Total volume (dm³ or l)', 'Annual energy consumption (kWh/annum)', 'Airborne acoustical noise emissions (dB(A) re 1 pW)', 'Dimensions (Height) (mm)', 'Dimensions (Width) (mm)', 'Dimensions (Depth) (mm)', 'Design type'];
    const fillerHdr = Array.from({ length: 50 }, (_, i) => `UnusedField_${i}`);
    const hdr = baseHdr.concat(fillerHdr);
    const aoa = [hdr];
    for (let i = 0; i < 60; i++) {
      aoa.push(['Haier Europe', 'Haier', `WMOD-${i}`, `${880000 + i}`, '2026-02-01', 'A', 380, 115, 34, 2000, 595, 660, 'Free-standing', ...fillerHdr.map(() => 'SKIP_' + i)]);
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'EPREL');
    const xBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const ab = xBuf.buffer.slice(xBuf.byteOffset, xBuf.byteOffset + xBuf.byteLength);
    await wCtx.onmessage({ data: { id: 2, kind: 'xlsx-fast', firstSheetOnly: true, eprelColFilter: true, buf: ab, fileName: 'wide.xlsx' } });
    assert.equal(posted && posted.ok && posted.result.kind === 'xlsx-col', true);
    const sh = posted.result.sheets[0];
    assert.equal(sh.nCols, hdr.length, 'nCols must remain full header length for 1:1 alignment');
    const keptCols = sh.cols.filter(Boolean).length;
    const prunedCols = sh.cols.filter(c => c === null).length;
    assert.ok(prunedCols >= 45 && keptCols <= 18, `expected wide unused cols pruned, got kept=${keptCols}, pruned=${prunedCols}`);
    const idx = await AnyDNpd.indexEprelColSheetAsync(sh, posted.result.sst, { source: 'xlsx:wide' });
    const recs = await AnyDNpd.materializeEprelColSheetAsync(idx, null, {});
    assert.equal(recs.length, 60);
    assert.equal(recs[0].model, 'WMOD-0');
    assert.equal(recs[0].vol, 380);
    assert.equal(recs[0].kwh, 115);
    console.log(`[11g] OOXML eprelColFilter wide(63 cols -> kept=${keptCols}, pruned=${prunedCols}) OK`);
  }

  // 11h. Real 45.3MB EPREL CSV full async end-to-end pipeline
  if (fs.existsSync(realCsvPath)) {
    const csvText = fs.readFileSync(realCsvPath, 'utf8');
    const t0 = performance.now();
    const idx = await AnyDNpd.indexEprelCsvAsync(csvText, { source: 'real:async' });
    const t1 = performance.now();
    const mat = await AnyDNpd.materializeEprelCsvAsync(idx, null, {});
    const t2 = performance.now();
    const merged = await AnyDNpd.mergeEprelRecordsAsync([], mat, null, [], { deduped: true, preMapped: true });
    const t3 = performance.now();
    const fakeDs = {
      n: 20000, ym: new Int32Array(20000).fill(202601),
      cols: {
        MODEL: { kind: 'cat', labels: Array.from({ length: 1000 }, (_, i) => 'MOD-' + i), codes: Int32Array.from({ length: 20000 }, (_, i) => i % 1000) },
        BRAND: { kind: 'cat', labels: ['HAIER', 'BOSCH'], codes: Int32Array.from({ length: 20000 }, (_, i) => i % 2) },
        COUNTRY: { kind: 'cat', labels: ['德国', '法国'], codes: Int32Array.from({ length: 20000 }, (_, i) => i % 2) },
        UNITS: { kind: 'num', vals: new Float64Array(20000).fill(5) },
        EUR: { kind: 'num', vals: new Float64Array(20000).fill(3500) },
      },
      dcols: {
        SEG: { kind: 'cat', labels: ['Combi60', 'MD 90'], codes: Int32Array.from({ length: 20000 }, (_, i) => i % 2) },
        SEGG: { kind: 'cat', labels: ['BM', '多门'], codes: Int32Array.from({ length: 20000 }, (_, i) => i % 2) },
        GROUPF: { kind: 'cat', labels: ['Haier', 'BSH'], codes: Int32Array.from({ length: 20000 }, (_, i) => i % 2) },
        PB: { kind: 'cat', labels: ['600-700', '700-800'], codes: Int32Array.from({ length: 20000 }, (_, i) => i % 2) },
      },
    };
    const diff = await AnyDNpd.diffEprelAgainstGfkAsync(merged.records, fakeDs, null, {});
    const t4 = performance.now();
    const pfs = await AnyDNpd.clusterPlatformsAsync(diff.records);
    const t5 = performance.now();
    const als = await AnyDNpd.evaluateAlertsAsync(diff, pfs, fakeDs, null, null, {});
    const t6 = performance.now();
    console.log(`[11h] Real 45.3MB EPREL full ASYNC (all ${merged.records.length} rows): index=${(t1-t0).toFixed(1)}ms, mat=${(t2-t1).toFixed(1)}ms, merge=${(t3-t2).toFixed(1)}ms, diff=${(t4-t3).toFixed(1)}ms, cluster=${(t5-t4).toFixed(1)}ms, alerts=${(t6-t5).toFixed(1)}ms, total=${(t6-t0).toFixed(1)}ms (${als.length} alerts)`);
    assert.ok(t6 - t0 < 5000, `full async EPREL pipeline too slow: ${(t6-t0).toFixed(1)}ms`);
  }
}

console.log('ALL PERF & PARITY CHECKS PASSED');
