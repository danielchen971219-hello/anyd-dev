/* src/ppt.js */
/* AnyD 多维数据分析工作台 · 离线原生 PowerPoint (.pptx) 导出引擎（零外部依赖）
   按《AnyD PPT 导出设计说明 v1》的务实首版边界实现：
   - 16:9 宽屏（13.333 × 7.5 in），海尔/AnyD 蓝白视觉体系（#004C93 → #3D8AD0 渐变、#015AAA 标题蓝、#E9F1FB 浅蓝卡片）
   - 标题、期间/市场/口径、KPI 卡片、AI 解读、数据要点、型号榜/数据表全部为原生可编辑 PPT 对象
   - 图表采用高保真 PNG，自动读取 PNG 真实宽高并等比适配，不变形
   - 型号榜 / 明细表按每页 8 行自动续页并重复表头；统一供报告页手动导出与智小能文件联动调用 */
(function(root){
'use strict';

const IN = 914400; // 1 inch = 914,400 EMU
const SLIDE_W = 12192000; // 13.3333 in
const SLIDE_H = 6858000;  // 7.5 in
const SLIDE_W_IN = 13.3333;
const SLIDE_H_IN = 7.5;
const MAX_SLIDE_IN = 56;  // PowerPoint 物理硬上限 56×56 in (51,206,400 EMU)
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

const PALETTE = {
  titleBlue: '015AAA',
  gradDark: '004C93',
  gradMid: '3D8AD0',
  softBlue: 'E9F1FB',
  altRow: 'F4F8FD',
  border: 'D0E1F3',
  line: 'E2E8F0',
  tableInk: '163A5D',
  ink: '1D1D1F',
  ink2: '4A4945',
  muted: '6B7280',
  white: 'FFFFFF',
  up: '0B7A35',
  down: 'D03B3B',
  warn: '9A6200',
  warnBg: 'FEF7E6',
};

const FONT = 'Microsoft YaHei';

const enc = new TextEncoder();

function xmlEsc(s){
  return String(s == null ? '' : s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function inEmu(inches){ return Math.round(inches * IN); }

/* ============================== 纯 JS ZIP 打包器（STORE，支持 UTF-8 文件名） ============================== */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for(let n = 0; n < 256; n++){
    let c = n;
    for(let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes){
  let c = 0xFFFFFFFF;
  for(let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function buildZipBytes(entries){
  const parts = [], central = [];
  let offset = 0;
  for(const item of entries){
    const name = enc.encode(item.name);
    const data = typeof item.data === 'string' ? enc.encode(item.data) : item.data;
    const crc = crc32(data);
    const len = data.length;

    const lh = new Uint8Array(30 + name.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034B50, true);
    lhv.setUint16(4, 20, true);      // version needed
    lhv.setUint16(6, 0x0800, true);  // UTF-8 filename flag
    lhv.setUint16(8, 0, true);       // STORE
    lhv.setUint16(10, 0, true);
    lhv.setUint16(12, 0x21, true);   // valid DOS date
    lhv.setUint32(14, crc, true);
    lhv.setUint32(18, len, true);
    lhv.setUint32(22, len, true);
    lhv.setUint16(26, name.length, true);
    lhv.setUint16(28, 0, true);
    lh.set(name, 30);
    parts.push(lh, data);

    const cd = new Uint8Array(46 + name.length);
    const cdv = new DataView(cd.buffer);
    cdv.setUint32(0, 0x02014B50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, 0, true);
    cdv.setUint16(12, 0, true);
    cdv.setUint16(14, 0x21, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, len, true);
    cdv.setUint32(24, len, true);
    cdv.setUint16(28, name.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);
    cd.set(name, 46);
    central.push(cd);

    offset += lh.length + len;
  }

  let cdSize = 0;
  for(const c of central) cdSize += c.length;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054B50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for(const p of parts){ out.set(p, pos); pos += p.length; }
  for(const c of central){ out.set(c, pos); pos += c.length; }
  out.set(eocd, pos);
  return out;
}

/* ============================== 图片解析（PNG DataURL → Uint8Array + 真实像素宽高） ============================== */
function decodeDataUrl(url){
  if(typeof url !== 'string') return null;
  const m = /^data:image\/(png|jpeg|jpg);base64,(.+)$/i.exec(url.trim());
  if(!m) return null;
  const ext = m[1].toLowerCase() === 'png' ? 'png' : 'jpeg';
  const b64 = m[2];
  let bytes;
  if(typeof Buffer !== 'undefined'){
    bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  }else{
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  }
  let w = 900, h = 500;
  if(ext === 'png' && bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50){
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const pw = dv.getUint32(16, false), ph = dv.getUint32(20, false);
    if(pw > 0 && ph > 0){ w = pw; h = ph; }
  }else if(ext === 'jpeg' && bytes.length >= 4 && bytes[0] === 0xFF && bytes[1] === 0xD8){
    // 解析 JPEG SOF0/SOF2 帧头以获取真实像素宽高，避免竖版产品图变形
    let i = 2;
    while(i + 9 < bytes.length){
      if(bytes[i] !== 0xFF){ i++; continue; }
      const marker = bytes[i + 1];
      if(marker === 0xD9 || marker === 0xDA) break;
      const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
      if(segLen < 2) break;
      if((marker >= 0xC0 && marker <= 0xC3) || (marker >= 0xC5 && marker <= 0xC7) || (marker >= 0xC9 && marker <= 0xCB)){
        const ph = (bytes[i + 5] << 8) | bytes[i + 6];
        const pw = (bytes[i + 7] << 8) | bytes[i + 8];
        if(pw > 0 && ph > 0){ w = pw; h = ph; }
        break;
      }
      i += 2 + segLen;
    }
  }
  return {ext, bytes, w, h};
}

function fitContain(boxX, boxY, boxW, boxH, imgW, imgH, valign){
  const rBox = boxW / boxH, rImg = (imgW || 16) / (imgH || 9);
  let w = boxW, h = boxH;
  if(rImg > rBox){
    h = Math.round(boxW / rImg);
  }else{
    w = Math.round(boxH * rImg);
  }
  const y = valign === 'b'
    ? Math.round(boxY + (boxH - h))
    : Math.round(boxY + (boxH - h) / 2);
  return {
    x: Math.round(boxX + (boxW - w) / 2),
    y,
    w: Math.max(1, w),
    h: Math.max(1, h),
  };
}

/* ============================== DrawingML 形状与排版原语 ============================== */
function fontXml(name){
  const f = xmlEsc(name || FONT);
  return `<a:latin typeface="${f}"/><a:ea typeface="${f}"/><a:cs typeface="${f}"/>`;
}

function fillXml(fill){
  if(!fill) return '<a:noFill/>';
  if(fill.grad){
    return `<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="${fill.grad[0]}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${fill.grad[1]}"/></a:gs></a:gsLst><a:lin ang="${fill.ang ?? 0}" scaled="1"/></a:gradFill>`;
  }
  return `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>`;
}

function lineXml(stroke, widthPt, dash){
  if(!stroke) return '<a:ln><a:noFill/></a:ln>';
  const w = Math.round((widthPt || 0.75) * 12700);
  const d = dash ? `<a:prstDash val="${dash}"/>` : '';
  return `<a:ln w="${w}"><a:solidFill><a:srgbClr val="${stroke}"/></a:solidFill>${d}</a:ln>`;
}

function paragraphXml(p){
  const algn = p.align || 'l';
  const spcBef = p.spaceBefore ? `<a:spcBef><a:spcPts val="${Math.round(p.spaceBefore * 100)}"/></a:spcBef>` : '';
  const spcAft = p.spaceAfter ? `<a:spcAft><a:spcPts val="${Math.round(p.spaceAfter * 100)}"/></a:spcAft>` : '';
  const lnSpc = p.lineHeight ? `<a:lnSpc><a:spcPct val="${Math.round(p.lineHeight * 100000)}"/></a:lnSpc>` : '';
  const bullet = p.bullet ? `<a:buFont typeface="${FONT}"/><a:buChar char="${xmlEsc(p.bullet)}"/>` : '<a:buNone/>';
  const marL = p.bullet ? ' marL="200000" indent="-160000"' : '';
  const runs = (p.runs || [{text: p.text || '', size: p.size, bold: p.bold, color: p.color, font: p.font}]).map(r => {
    const sz = Math.round((r.size || p.size || 12) * 100);
    const b = (r.bold ?? p.bold) ? ' b="1"' : '';
    const clr = r.color || p.color || PALETTE.ink;
    return `<a:r><a:rPr lang="zh-CN" altLang="en-US" sz="${sz}"${b} dirty="0"><a:solidFill><a:srgbClr val="${clr}"/></a:solidFill>${fontXml(r.font || p.font || FONT)}</a:rPr><a:t>${xmlEsc(r.text)}</a:t></a:r>`;
  }).join('');
  return `<a:p><a:pPr algn="${algn}"${marL}>${lnSpc}${spcBef}${spcAft}${bullet}</a:pPr>${runs}<a:endParaRPr lang="zh-CN" sz="${Math.round((p.size || 12) * 100)}"/></a:p>`;
}

function rectShape(id, name, o){
  const geom = o.prst
    ? (o.prst === 'homePlate'
      ? `<a:prstGeom prst="homePlate"><a:avLst><a:gd name="adj" fmla="val ${o.adj ?? 14000}"/></a:avLst></a:prstGeom>`
      : `<a:prstGeom prst="${xmlEsc(o.prst)}"><a:avLst/></a:prstGeom>`)
    : (o.round ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${o.adj ?? 4000}"/></a:avLst></a:prstGeom>` : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>');
  const padL = inEmu(o.padX ?? 0.12), padT = inEmu(o.padY ?? 0.08);
  const anchor = o.valign || 't';
  const paras = (o.paragraphs || []).map(paragraphXml).join('') || '<a:p><a:endParaRPr lang="zh-CN"/></a:p>';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${xmlEsc(name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${o.x}" y="${o.y}"/><a:ext cx="${o.w}" cy="${o.h}"/></a:xfrm>${geom}${fillXml(o.fill)}${lineXml(o.stroke, o.strokeW, o.strokeDash)}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="${padL}" tIns="${padT}" rIns="${padL}" bIns="${padT}" anchor="${anchor}"/><a:lstStyle/>${paras}</p:txBody></p:sp>`;
}

function lineShape(id, name, o){
  const x1 = Math.round(o.x1 || 0), y1 = Math.round(o.y1 || 0);
  const x2 = Math.round(o.x2 || 0), y2 = Math.round(o.y2 || 0);
  const x = Math.min(x1, x2), y = Math.min(y1, y2);
  const w = Math.max(1270, Math.abs(x2 - x1)), h = Math.max(1270, Math.abs(y2 - y1));
  const flipH = x2 < x1 ? ' flipH="1"' : '';
  const flipV = y2 < y1 ? ' flipV="1"' : '';
  const lw = Math.round((o.strokeW || 1.5) * 12700);
  const clr = o.stroke || 'C00000';
  const dash = o.strokeDash ? `<a:prstDash val="${o.strokeDash}"/>` : '';
  const tail = o.arrowEnd ? '<a:tailEnd type="triangle" w="med" len="med"/>' : '';
  return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="${xmlEsc(name)}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm${flipH}${flipV}><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${lw}"><a:solidFill><a:srgbClr val="${clr}"/></a:solidFill>${dash}${tail}</a:ln></p:spPr></p:cxnSp>`;
}

function picShape(id, name, rId, o){
  return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${xmlEsc(name)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${o.x}" y="${o.y}"/><a:ext cx="${o.w}" cy="${o.h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${lineXml(o.stroke, o.strokeW)}</p:spPr></p:pic>`;
}

function cellBorderXml(side, color, w){
  return `<a:${side} w="${w || 6350}" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:${side}>`;
}

function tableShape(id, name, o){
  const rows = o.rows || [];
  if(!rows.length) return '';
  const nCols = rows[0].length;
  const colWidths = o.colWidths && o.colWidths.length === nCols
    ? o.colWidths
    : Array.from({length: nCols}, () => Math.floor(o.w / nCols));
  // 修正最后列宽，确保与表格总宽完全一致
  const sumExceptLast = colWidths.slice(0, -1).reduce((a, b) => a + b, 0);
  colWidths[nCols - 1] = Math.max(100000, o.w - sumExceptLast);

  const grid = colWidths.map(cw => `<a:gridCol w="${cw}"/>`).join('');
  const headerH = inEmu(o.headerH ?? 0.36);
  const bodyH = inEmu(o.rowH ?? 0.42);
  const fontSize = o.fontSize ?? (nCols >= 9 ? 9.5 : 10.5);

  const trXml = rows.map((row, ri) => {
    const isHead = ri === 0;
    const rh = isHead ? headerH : bodyH;
    const tcXml = row.map((val, ci) => {
      const txt = String(val == null ? '—' : val);
      const isLeft = o.leftCols ? o.leftCols.has(ci) : (ci === 0);
      const isCenter = o.centerCols ? o.centerCols.has(ci) : false;
      const align = isCenter ? 'ctr' : (isLeft ? 'l' : 'r');
      const customColor = o.cellColors && o.cellColors[ri] && o.cellColors[ri][ci];
      let color = customColor || (isHead ? (o.headColor || PALETTE.gradDark) : PALETTE.tableInk);
      if(!customColor && !isHead && (/^[+]/.test(txt) && /(%|pp)$/.test(txt) || txt === '✓ 有')) color = PALETTE.up;
      else if(!customColor && !isHead && /^[-−]/.test(txt) && /(%|pp)$/.test(txt)) color = PALETTE.down;
      else if(!customColor && !isHead && txt === '–') color = PALETTE.muted;
      const isGrpRow = !isHead && ci === 0 && /^【.+】$/.test(txt);
      if(!customColor && isGrpRow) color = PALETTE.titleBlue;
      const cellLines = txt.split('\n');
      const paras = cellLines.map((ln, li) => paragraphXml({
        text: ln,
        size: isHead ? Math.max(6.5, fontSize - 0.3) : fontSize,
        bold: isHead || (o.boldFirstCol !== false && ci === 0) || txt === '✓ 有' || isGrpRow,
        color: (!customColor && !isHead && li > 0 && /^▲/.test(ln)) ? '008037' : ((!customColor && !isHead && li > 0 && /^▼/.test(ln)) ? 'C93333' : color),
        align,
      })).join('');
      const bClr = o.borderColor || PALETTE.border;
      const botBdr = isHead ? cellBorderXml('lnB', o.headBorder || PALETTE.gradDark, o.headBorderW || 19050) : cellBorderXml('lnB', bClr, o.borderW || 6350);
      const colFillHex = (!isHead && o.colFills) ? (Array.isArray(o.colFills) ? o.colFills[ci] : o.colFills[ci]) : null;
      const cellFillHex = (o.cellFills && o.cellFills[ri] && o.cellFills[ri][ci]) || (isHead ? o.headFill : colFillHex) || ((!isHead && o.zebraFill && ri % 2 === 0) ? o.zebraFill : null);
      const fillNode = cellFillHex ? `<a:solidFill><a:srgbClr val="${String(cellFillHex).replace(/^#/,'').toUpperCase()}"/></a:solidFill>` : '<a:noFill/>';
      const padH = o.cellPadX != null ? o.cellPadX : 54000;
      const padV = o.cellPadY != null ? o.cellPadY : 36000;
      return `<a:tc><a:txBody><a:bodyPr wrap="square" lIns="${padH}" tIns="${padV}" rIns="${padH}" bIns="${padV}" anchor="ctr"/><a:lstStyle/>${paras}</a:txBody><a:tcPr anchor="ctr">${cellBorderXml('lnL', bClr, o.borderW || 6350)}${cellBorderXml('lnR', bClr, o.borderW || 6350)}${cellBorderXml('lnT', bClr, o.borderW || 6350)}${botBdr}${fillNode}</a:tcPr></a:tc>`;
    }).join('');
    return `<a:tr h="${rh}">${tcXml}</a:tr>`;
  }).join('');

  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="${xmlEsc(name)}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${o.x}" y="${o.y}"/><a:ext cx="${o.w}" cy="${o.h}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${grid}</a:tblGrid>${trXml}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

/* ============================== 文本整理辅助 ============================== */
function cleanMarkdownLines(md){
  return String(md || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => l.replace(/^\s*[-•·*]\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1'));
}

function truncateText(s, maxLen){
  const t = String(s == null ? '' : s).trim();
  return t.length > maxLen ? t.slice(0, maxLen - 1) + '…' : t;
}

/* 视觉宽度截断（中文/全角按 1.75 计宽，英文/数字按 1 计宽），防止对阵卡片混排折行溢出 */
function truncateVisual(s, maxUnits){
  const t = String(s == null ? '' : s).trim();
  let used = 0, out = '';
  for(const ch of t){
    const w = ch.charCodeAt(0) > 0x2E80 ? 1.75 : 1;
    if(used + w > maxUnits) return out.replace(/[\s/·-]+$/, '') + '…';
    used += w;
    out += ch;
  }
  return t;
}

function fmtCell(v){
  if(v == null || v === '') return '—';
  if(typeof v === 'number'){
    if(!Number.isFinite(v)) return '—';
    return Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : String(Math.round(v * 100) / 100);
  }
  return String(v);
}

function modelRowsFromSection(ms){
  if(!ms || !ms.length) return null;
  const f = ms[0] || {};
  const has = k => Object.prototype.hasOwnProperty.call(f, k);
  const byEur = f['排名依据'] === '销售额';
  if(!has('销售额') && !byEur){
    return [
      ['#', '型号', '品牌', '分类', '销量', '份额%', '同比%', '均价€'],
      ...ms.map(m => [m['排名'], m['型号'], m['品牌'], m['分类'], m['销量'], m['份额'], m['销量同比'], m['均价']].map(fmtCell)),
    ];
  }
  const cols = [
    ['#', '排名'],
    ['型号', '型号'],
    ['品牌', '品牌'],
    ['销量', '销量'],
    ['量份额%', '份额'],
    ['量同比%', '销量同比'],
    ['销售额€', '销售额'],
    ['额份额%', '销额份额'],
    ['额同比%', '销额同比'],
    ['均价€', '均价'],
    ['型号PI', '型号 PI'],
  ].filter(([, k]) => has(k) || (k === '型号 PI' && has('型号价格指数')));
  return [
    cols.map(c => c[0]),
    ...ms.map(m => cols.map(([, k]) => fmtCell(k === '型号 PI' && !(k in m) ? m['型号价格指数'] : m[k]))),
  ];
}

function calcTableColWidths(rows, totalW){
  const n = rows[0].length;
  const weights = rows[0].map((hd, ci) => {
    const h = String(hd || '');
    if(h === '#' || h === '排名') return 0.55;
    if(/型号/.test(h) && !/PI/.test(h)) return 2.2;
    if(/品牌|分类|集团|名称|维度/.test(h) || ci === 0) return 1.5;
    if(/近 \d+ 个月/.test(h)) return 2.1;
    return 1.0;
  });
  const sum = weights.reduce((a, b) => a + b, 0) || n;
  return weights.map(w => Math.floor((w / sum) * totalW));
}

function buildSectionOutline(sections){
  let chap = '', ci = 0, n = 0;
  return (sections || []).map(s => {
    if(s.chapter && s.chapter !== chap){ chap = s.chapter; ci++; n = 0; }
    n++;
    return {
      no: ci ? `${ci}.${n}` : String(n),
      chapter: s.chapter || '',
    };
  });
}

/* ============================== 页面构造器 ============================== */
function makeSlideBuilder(mediaList){
  let nextId = 2;
  const shapes = [];
  const rels = [];
  const attachHelpers = target => ({
    addRect(name, o){ target.push(rectShape(nextId++, name, o)); },
    addLine(name, o){ target.push(lineShape(nextId++, name, o)); },
    addTable(name, o){ const xml = tableShape(nextId++, name, o); if(xml) target.push(xml); },
    addImage(name, dataUrl, box){
      const img = decodeDataUrl(dataUrl);
      if(!img) return false;
      let entry = null;
      if(box && box.dedup){
        const cache = mediaList._cache || (mediaList._cache = new Map());
        entry = cache.get(dataUrl) || null;
        if(!entry){
          const idx = mediaList.length + 1;
          const fname = `image${idx}.${img.ext}`;
          mediaList.push({name: `ppt/media/${fname}`, ext: img.ext, bytes: img.bytes});
          entry = {fname, w: img.w, h: img.h};
          cache.set(dataUrl, entry);
        }
      }else{
        const idx = mediaList.length + 1;
        const fname = `image${idx}.${img.ext}`;
        mediaList.push({name: `ppt/media/${fname}`, ext: img.ext, bytes: img.bytes});
        entry = {fname, w: img.w, h: img.h};
      }
      const targetPath = `../media/${entry.fname}`;
      let rel = (box && box.dedup) ? rels.find(r => r.target === targetPath) : null;
      if(!rel){
        rel = {id: `rId${rels.length + 2}`, type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', target: targetPath}; // rId1 固定给 slideLayout1
        rels.push(rel);
      }
      const fitted = fitContain(box.x, box.y, box.w, box.h, entry.w, entry.h, box.valign);
      target.push(picShape(nextId++, name, rel.id, {...fitted, stroke: box.stroke, strokeW: box.strokeW}));
      return true;
    },
    addGroup(name, box, fn){
      const gid = nextId++;
      const kids = [];
      fn(attachHelpers(kids));
      if(!kids.length) return;
      target.push(`<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${gid}" name="${xmlEsc(name)}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.w}" cy="${box.h}"/><a:chOff x="${box.x}" y="${box.y}"/><a:chExt cx="${box.w}" cy="${box.h}"/></a:xfrm></p:grpSpPr>${kids.join('')}</p:grpSp>`);
    },
  });
  return {
    ...attachHelpers(shapes),
    render(){
      const sldXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
      const relItems = [
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>`,
        ...rels.map(r => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`),
      ].join('');
      const relXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relItems}</Relationships>`;
      return {sldXml, relXml};
    },
  };
}

function addChrome(sb, opt){
  const slideWIn = (opt && opt.slideWIn > 0) ? opt.slideWIn : SLIDE_W_IN;
  const slideHIn = (opt && opt.slideHIn > 0) ? opt.slideHIn : SLIDE_H_IN;
  const contentW = Math.abs(slideWIn - SLIDE_W_IN) < 0.01 ? 12.63 : Math.max(8.0, +(slideWIn - 0.70).toFixed(4));
  const footLineY = +(slideHIn - 0.45).toFixed(4);
  const footTxtY = +(slideHIn - 0.42).toFixed(4);
  const footRW = 2.78;
  const footRX = +(0.35 + contentW - footRW).toFixed(4);
  const footLW = Math.max(4.0, +(contentW - footRW - 0.05).toFixed(4));
  // 顶部透明底标题条 + 细分隔线，方便用户直接拖入企业模板重布局
  sb.addRect('HeaderBar', {
    x: inEmu(0.35), y: inEmu(0.20), w: inEmu(contentW), h: inEmu(0.52),
    fill: null, stroke: null, padX: 0.04, padY: 0.04, valign: 'ctr',
    paragraphs: [{
      text: truncateText(opt.title, 60),
      size: 18, bold: true, color: PALETTE.gradDark,
    }],
  });
  sb.addRect('HeaderRule', {
    x: inEmu(0.35), y: inEmu(0.75), w: inEmu(contentW), h: inEmu(0.022),
    fill: PALETTE.gradDark,
  });
  // 副标题（期间 · 市场 · 章节，透明底）
  if(opt.subtitle){
    sb.addRect('Subtitle', {
      x: inEmu(0.35), y: inEmu(0.82), w: inEmu(contentW), h: inEmu(0.34),
      fill: null, stroke: null, padX: 0.04, padY: 0.04, valign: 'ctr',
      paragraphs: [{
        text: truncateText(opt.subtitle, 110),
        size: 10.5, color: PALETTE.muted,
      }],
    });
  }
  // 底部页脚分隔线与页脚文字
  sb.addRect('FooterLine', {
    x: inEmu(0.35), y: inEmu(footLineY), w: inEmu(contentW), h: inEmu(0.015),
    fill: PALETTE.border,
  });
  sb.addRect('FooterLeft', {
    x: inEmu(0.35), y: inEmu(footTxtY), w: inEmu(footLW), h: inEmu(0.32),
    padX: 0.04, padY: 0.02, valign: 'ctr',
    paragraphs: [{
      text: truncateText(opt.footerLeft || '', 115),
      size: 9, color: PALETTE.muted,
    }],
  });
  sb.addRect('FooterRight', {
    x: inEmu(footRX), y: inEmu(footTxtY), w: inEmu(footRW), h: inEmu(0.32),
    padX: 0.04, padY: 0.02, valign: 'ctr',
    paragraphs: [{
      text: opt.footerRight || '',
      size: 9, color: PALETTE.muted, align: 'r',
    }],
  });
}

function addKpiRow(sb, kpis, yIn, hIn){
  const list = (kpis || []).slice(0, 5);
  if(!list.length) return;
  const gap = 0.18;
  const totalW = 12.63;
  const cardW = (totalW - gap * (list.length - 1)) / list.length;
  list.forEach((k, i) => {
    const chg = String(k.change || '').replace(/[▲▼■]\s*/, '');
    const chgClr = /▲/.test(k.change || '') ? PALETTE.up : /▼/.test(k.change || '') ? PALETTE.down : PALETTE.muted;
    sb.addRect(`KpiCard_${i}`, {
      x: inEmu(0.35 + i * (cardW + gap)),
      y: inEmu(yIn),
      w: inEmu(cardW),
      h: inEmu(hIn),
      fill: null,
      stroke: PALETTE.border,
      strokeW: 0.75,
      round: true,
      adj: 6000,
      padX: 0.14,
      padY: 0.1,
      valign: 'ctr',
      paragraphs: [
        {text: truncateText(k.name || '', 24), size: 10.5, color: PALETTE.muted, spaceAfter: 3},
        {text: truncateText(k.value || '—', 22), size: 22, bold: true, color: PALETTE.titleBlue, spaceAfter: 3},
        ...(chg ? [{text: truncateText(chg, 30), size: 10.5, bold: true, color: chgClr}] : []),
      ],
    });
  });
}

function buildInsightParagraphs(text, facts, maxFacts){
  const paras = [];
  const commentLines = cleanMarkdownLines(text);
  const longText = commentLines.reduce((s, l) => s + l.length, 0) > 260;
  const bodySize = longText ? 9.8 : 11;
  if(commentLines.length){
    paras.push({text: '核心解读', size: 12.5, bold: true, color: PALETTE.titleBlue, spaceAfter: 4});
    commentLines.slice(0, 10).forEach(line => {
      paras.push({text: truncateText(line, 220), size: bodySize, color: PALETTE.ink, bullet: '▪', lineHeight: 1.22, spaceAfter: 3.5});
    });
  }
  const factList = (facts || []).slice(0, maxFacts ?? (commentLines.length ? 5 : 8));
  if(factList.length){
    paras.push({
      text: '数据要点',
      size: 12,
      bold: true,
      color: PALETTE.tableInk,
      spaceBefore: commentLines.length ? 7 : 0,
      spaceAfter: 3.5,
    });
    factList.forEach(f => {
      const warn = /^注意/.test(String(f || ''));
      paras.push({
        text: truncateText(f, 150),
        size: longText ? 9.5 : 10.5,
        color: warn ? PALETTE.warn : PALETTE.ink2,
        bullet: '•',
        lineHeight: 1.2,
        spaceAfter: 3,
      });
    });
  }
  if(!paras.length){
    paras.push({text: '（本节暂无解读与要点，可在工作台报告页补充后重新导出）', size: 10.5, color: PALETTE.muted});
  }
  return paras;
}

/* ============================== 报告 → 幻灯片编排 ============================== */
function buildSlides(rp, appVer){
  const mediaList = [];
  const rawSlides = [];
  const now = new Date(rp.provenance?.generatedAt || Date.now());
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const ruleset = rp.provenance?.ruleset || '默认口径';
  const dataHash = String(rp.provenance?.dataHash || '旧版').slice(0, 10);
  const srcLabel = rp.sourceType === 'sample' ? '示例数据（虚构）' : 'GfK 零售监测数据';

  // ---------- 1. 封面 / 总览页 ----------
  rawSlides.push((pageNo, totalPages) => {
    const sb = makeSlideBuilder(mediaList);
    // 顶部透明底标题区 + 主题强调线
    sb.addRect('CoverBanner', {
      x: inEmu(0.35), y: inEmu(0.22), w: inEmu(12.63), h: inEmu(1.74),
      fill: null, stroke: null,
      padX: 0.12, padY: 0.14, valign: 'ctr',
      paragraphs: [
        {text: 'AnyD for GfK · 市场分析报告', size: 12, bold: true, color: PALETTE.titleBlue, spaceAfter: 6},
        {text: truncateText(rp.title || 'GfK 多维分析报告', 44), size: 28, bold: true, color: PALETTE.ink, spaceAfter: 8},
        {text: `期间：${rp.period || '—'}   |   市场：${rp.market || '全部'}   |   口径：${ruleset}   |   生成：${dateStr}`, size: 11, color: PALETTE.muted},
      ],
    });
    sb.addRect('CoverRule', {
      x: inEmu(0.35), y: inEmu(2.02), w: inEmu(12.63), h: inEmu(0.032),
      fill: PALETTE.gradDark,
    });

    let curY = 2.3;
    if(rp.kpis && rp.kpis.length){
      addKpiRow(sb, rp.kpis, curY, 1.32);
      curY += 1.56;
    }

    const summaryLines = cleanMarkdownLines(rp.summary);
    const pointLines = (rp.points || []).slice(0, 7);
    const sumH = Math.max(1.8, 6.82 - curY);
    const sumParas = [];
    if(summaryLines.length){
      const longSum = summaryLines.reduce((s, l) => s + l.length, 0) > 300;
      sumParas.push({text: '核心结论', size: 14, bold: true, color: PALETTE.titleBlue, spaceAfter: 5});
      summaryLines.slice(0, 12).forEach(l => {
        sumParas.push({text: truncateText(l, 220), size: longSum ? 10.8 : 12.2, color: PALETTE.ink, bullet: '▪', lineHeight: 1.25, spaceAfter: 4.5});
      });
    }else if(pointLines.length){
      sumParas.push({text: '数据要点汇总（工作台按数据自动整理）', size: 14, bold: true, color: PALETTE.titleBlue, spaceAfter: 6});
      pointLines.forEach(p => {
        sumParas.push({text: truncateText(p, 120), size: 11.5, color: PALETTE.ink2, bullet: '•', lineHeight: 1.28, spaceAfter: 5});
      });
    }else{
      sumParas.push({text: '报告概览', size: 14, bold: true, color: PALETTE.titleBlue, spaceAfter: 6});
      sumParas.push({text: `本报告共包含 ${(rp.sections || []).length} 个分析章节，数据口径与数字均来自 AnyD 确定性计算快照。`, size: 12, color: PALETTE.ink2});
    }

    sb.addRect('CoverSummary', {
      x: inEmu(0.35), y: inEmu(curY), w: inEmu(12.63), h: inEmu(sumH),
      fill: null, stroke: PALETTE.border, strokeW: 0.75,
      round: true, adj: 3000, padX: 0.24, padY: 0.18, valign: 't',
      paragraphs: sumParas,
    });

    sb.addRect('CoverFooterLeft', {
      x: inEmu(0.35), y: inEmu(7.06), w: inEmu(9.8), h: inEmu(0.32),
      padX: 0.04, padY: 0.02, valign: 'ctr',
      paragraphs: [{text: `数据来源：${srcLabel} · 数据版本 ${dataHash} · 内部使用`, size: 9, color: PALETTE.muted}],
    });
    sb.addRect('CoverFooterRight', {
      x: inEmu(10.2), y: inEmu(7.06), w: inEmu(2.78), h: inEmu(0.32),
      padX: 0.04, padY: 0.02, valign: 'ctr',
      paragraphs: [{text: `AnyD v${appVer} · ${pageNo} / ${totalPages}`, size: 9, color: PALETTE.muted, align: 'r'}],
    });
    return sb.render();
  });

  // ---------- 1.5 执行摘要四象限页（4.18 三层自动总结） ----------
  const as = rp.autoSummary;
  if(as && Array.isArray(as.execCards) && as.execCards.length){
    rawSlides.push((pageNo, totalPages) => {
      const sb = makeSlideBuilder(mediaList);
      addChrome(sb, {
        title: '执行摘要 · 核心全景结论',
        subtitle: `${rp.period || '—'}  ·  ${rp.market || '全部'}  ·  ${ruleset}`,
        footerLeft: `数据来源：${srcLabel} · 自动归纳摘要`,
        footerRight: `AnyD v${appVer} · ${pageNo} / ${totalPages}`,
      });
      const cards = as.execCards.slice(0, 4);
      const accents = [PALETTE.titleBlue, PALETTE.gradMid, PALETTE.up, PALETTE.warn];
      cards.forEach((c, ci) => {
        const col = ci % 2, row = Math.floor(ci / 2);
        const cx = col === 0 ? 0.35 : 6.77;
        const cy = row === 0 ? 1.32 : 4.14;
        const cw = 6.21, ch = 2.66;
        sb.addRect('ExecCardBg' + ci, {
          x: inEmu(cx), y: inEmu(cy), w: inEmu(cw), h: inEmu(ch),
          fill: null, stroke: PALETTE.border, strokeW: 0.75, round: true, adj: 2500,
        });
        sb.addRect('ExecCardTop' + ci, {
          x: inEmu(cx), y: inEmu(cy), w: inEmu(cw), h: inEmu(0.06),
          fill: accents[ci % accents.length],
        });
        const paras = [
          {text: `${c.title || ''}${c.tag ? '   ·   ' + c.tag : ''}`, size: 13.5, bold: true, color: PALETTE.titleBlue, spaceAfter: 6},
        ];
        (c.lines || []).slice(0, 4).forEach(line => {
          paras.push({text: truncateText(line, 110), size: 10.5, color: PALETTE.ink2, bullet: '•', lineHeight: 1.24, spaceAfter: 4});
        });
        sb.addRect('ExecCardTx' + ci, {
          x: inEmu(cx + 0.14), y: inEmu(cy + 0.12), w: inEmu(cw - 0.28), h: inEmu(ch - 0.2),
          padX: 0.08, padY: 0.06, valign: 't',
          paragraphs: paras,
        });
      });
      return sb.render();
    });
  }

  // ---------- 2. 逐章节生成幻灯片 ----------
  const outline = buildSectionOutline(rp.sections || []);
  let lastChapter = '';
  (rp.sections || []).forEach((s, idx) => {
    const meta = outline[idx] || {no: String(idx + 1), chapter: ''};
    const isNewChapter = !!(meta.chapter && meta.chapter !== lastChapter);
    if(meta.chapter) lastChapter = meta.chapter;
    const chapNote = isNewChapter && as && as.chapterNotes ? as.chapterNotes[meta.chapter] : '';
    const baseTitle = `${meta.no} ${s.title || '分析章节'}`;
    const subParts = [meta.chapter, s.period, s.market, s.viewTitle && s.viewTitle !== s.title ? s.viewTitle : ''].filter(Boolean);
    const subtitle = subParts.join('  ·  ');
    const footerLeft = `口径：${s.scope || '默认口径'}`;

    // 情况 0：报告内嵌「二维对阵图」或「参数 PK 表」章节 → 16:9 原生渲染
    if(s.lineupMatrix){
      buildLineupSlideRenderers(mediaList, s.lineupMatrix, {
        title: baseTitle, period: s.period, market: s.market, scope: s.scope, insight: s.text,
        cardPrefs: s.cardPrefs, emptyRowsMode: s.emptyRowsMode, fitMode: 'single',
      }, appVer).forEach(fn => rawSlides.push(fn));
      return;
    }
    if(s.pkTable){
      buildPkSlideRenderers(mediaList, s.pkTable, {
        title: baseTitle, period: s.period, market: s.market, scope: s.scope, insight: s.text,
      }, appVer).forEach(fn => rawSlides.push(fn));
      return;
    }

    // 情况 A：型号榜或纯表格主视图 → 原生 PowerPoint 表格，按每页 8 行自动分页
    const tableMatrix = s.models ? modelRowsFromSection(s.models) : (s.tableMain && s.table && s.table.length >= 2 ? s.table : null);
    if(tableMatrix && tableMatrix.length >= 2){
      const header = tableMatrix[0].slice(0, 11).map(fmtCell);
      const bodyRows = tableMatrix.slice(1).map(r => r.slice(0, header.length).map(fmtCell));
      const pageSize = 8;
      const chunks = [];
      for(let i = 0; i < bodyRows.length; i += pageSize) chunks.push(bodyRows.slice(i, i + pageSize));
      if(!chunks.length) chunks.push([]);

      chunks.forEach((chunk, ci) => {
        rawSlides.push((pageNo, totalPages) => {
          const sb = makeSlideBuilder(mediaList);
          const pageTitle = chunks.length > 1 ? `${baseTitle}（${ci + 1}/${chunks.length}）` : baseTitle;
          addChrome(sb, {title: pageTitle, subtitle, footerLeft, footerRight: `AnyD v${appVer} · ${pageNo} / ${totalPages}`});

          let topY = 1.32;
          // 第一页顶部放紧凑解读条（如有解读或首条数据要点）
          if(ci === 0 && (s.text || (s.facts && s.facts.length))){
            const briefLines = cleanMarkdownLines(s.text);
            const stripParas = briefLines.length
              ? [{text: '解读：' + truncateText(briefLines.join('；'), 140), size: 11, bold: true, color: PALETTE.titleBlue}]
              : [{text: '要点：' + truncateText(s.facts[0], 140), size: 11, color: PALETTE.ink2}];
            sb.addRect('TableInsight', {
              x: inEmu(0.35), y: inEmu(topY), w: inEmu(12.63), h: inEmu(0.58),
              fill: null, stroke: PALETTE.border, strokeW: 0.5,
              round: true, adj: 8000, padX: 0.14, padY: 0.06, valign: 'ctr',
              paragraphs: stripParas,
            });
            topY += 0.72;
          }

          const pageRows = [header, ...chunk];
          const tblW = inEmu(12.63);
          const rowHIn = Math.min(0.52, Math.max(0.36, (6.82 - topY - 0.42) / Math.max(1, chunk.length)));
          const tblH = inEmu(0.4 + chunk.length * rowHIn);
          const leftCols = new Set([0]);
          header.forEach((h, hi) => { if(/型号|品牌|分类|集团|市场/.test(h)) leftCols.add(hi); });
          sb.addTable('DataTable', {
            x: inEmu(0.35), y: inEmu(topY), w: tblW, h: tblH,
            rows: pageRows,
            colWidths: calcTableColWidths(pageRows, tblW),
            headerH: 0.4,
            rowH: rowHIn,
            fontSize: header.length >= 9 ? 9.5 : 10.5,
            leftCols,
          });
          return sb.render();
        });
      });
      return;
    }

    // 情况 B：带图表 PNG 的标准分析页（左 2/3 图表 + 右 1/3 原生可编辑解读与要点）
    rawSlides.push((pageNo, totalPages) => {
      const sb = makeSlideBuilder(mediaList);
      addChrome(sb, {title: baseTitle, subtitle, footerLeft, footerRight: `AnyD v${appVer} · ${pageNo} / ${totalPages}`});

      const contentTop = 1.32;
      const contentH = 5.56;
      const hasImg = !!decodeDataUrl(s.img);

      if(hasImg){
        // 左侧图表透明底容器
        sb.addRect('ChartFrame', {
          x: inEmu(0.35), y: inEmu(contentTop), w: inEmu(8.25), h: inEmu(contentH),
          fill: null, stroke: PALETTE.border, strokeW: 0.75, round: true, adj: 2000,
        });
        sb.addImage('ChartImage', s.img, {
          x: inEmu(0.47), y: inEmu(contentTop + 0.12), w: inEmu(8.01), h: inEmu(contentH - 0.24),
        });
        // 右侧解读 + 要点透明底卡片
        const panelText = [chapNote ? `本章要点：${truncateText(chapNote, 130)}` : '', s.text || ''].filter(Boolean).join('\n');
        sb.addRect('InsightPanel', {
          x: inEmu(8.82), y: inEmu(contentTop), w: inEmu(4.16), h: inEmu(contentH),
          fill: null, stroke: PALETTE.border, strokeW: 0.75, round: true, adj: 3000,
          padX: 0.18, padY: 0.16, valign: 't',
          paragraphs: buildInsightParagraphs(panelText, s.facts),
        });
      }else{
        // 无图表（如 KPI 卡片章节）
        let y = contentTop;
        if(s.kpis && s.kpis.length){
          addKpiRow(sb, s.kpis, y, 1.35);
          y += 1.58;
        }
        const fullText = [chapNote ? `本章要点：${truncateText(chapNote, 150)}` : '', s.text || ''].filter(Boolean).join('\n');
        sb.addRect('FullInsightPanel', {
          x: inEmu(0.35), y: inEmu(y), w: inEmu(12.63), h: inEmu(Math.max(1.5, 6.88 - y)),
          fill: null, stroke: PALETTE.border, strokeW: 0.75, round: true, adj: 3000,
          padX: 0.22, padY: 0.18, valign: 't',
          paragraphs: buildInsightParagraphs(fullText, s.facts, 10),
        });
      }
      return sb.render();
    });
  });

  // ---------- 3. 总结页：机会点、风险预警与行动建议（4.18） ----------
  const cl = as && as.closing;
  if(cl && ((cl.opportunities && cl.opportunities.length) || (cl.risks && cl.risks.length) || (cl.actions && cl.actions.length))){
    rawSlides.push((pageNo, totalPages) => {
      const sb = makeSlideBuilder(mediaList);
      addChrome(sb, {
        title: '总结：机会点、风险预警与行动建议',
        subtitle: `${rp.period || '—'}  ·  ${rp.market || '全部'}  ·  全报告关键结论收口`,
        footerLeft: `数据来源：${srcLabel} · 自动归纳结论（行动建议为数据规律推导）`,
        footerRight: `AnyD v${appVer} · ${pageNo} / ${totalPages}`,
      });
      const cols = [
        {title: '增长机会', items: cl.opportunities || [], accent: PALETTE.up, fill: 'F2FAF5'},
        {title: '风险预警', items: cl.risks || [], accent: PALETTE.warn, fill: PALETTE.warnBg},
        {title: '行动建议', items: cl.actions || [], accent: PALETTE.titleBlue, fill: PALETTE.softBlue},
      ];
      cols.forEach((col, ci) => {
        const cx = 0.35 + ci * 4.30;
        const cy = 1.34, cw = 4.03, ch = 5.18;
        sb.addRect('CloseColBg' + ci, {
          x: inEmu(cx), y: inEmu(cy), w: inEmu(cw), h: inEmu(ch),
          fill: null, stroke: PALETTE.border, strokeW: 0.75, round: true, adj: 2500,
        });
        sb.addRect('CloseColTop' + ci, {
          x: inEmu(cx), y: inEmu(cy), w: inEmu(cw), h: inEmu(0.07),
          fill: col.accent,
        });
        const paras = [{text: col.title, size: 14, bold: true, color: col.accent, spaceAfter: 8}];
        const list = col.items.length ? col.items.slice(0, 5) : ['暂无显著项'];
        list.forEach(item => {
          paras.push({text: truncateText(item, 115), size: 10.5, color: PALETTE.ink, bullet: '▪', lineHeight: 1.26, spaceAfter: 6});
        });
        sb.addRect('CloseColTx' + ci, {
          x: inEmu(cx + 0.12), y: inEmu(cy + 0.14), w: inEmu(cw - 0.24), h: inEmu(ch - 0.24),
          padX: 0.08, padY: 0.06, valign: 't',
          paragraphs: paras,
        });
      });
      if(cl.note){
        sb.addRect('CloseNote', {
          x: inEmu(0.35), y: inEmu(6.60), w: inEmu(12.63), h: inEmu(0.30),
          padX: 0.04, padY: 0.02, valign: 'ctr',
          paragraphs: [{text: truncateText(cl.note, 160), size: 9.5, color: PALETTE.muted}],
        });
      }
      return sb.render();
    });
  }

  const totalPages = rawSlides.length;
  const slides = rawSlides.map((fn, i) => fn(i + 1, totalPages));
  return {slides, mediaList};
}

/* ============================== OOXML 包组装 ============================== */
const THEME_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="AnyD Blue"><a:themeElements><a:clrScheme name="AnyD"><a:dk1><a:srgbClr val="1D1D1F"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="163A5D"/></a:dk2><a:lt2><a:srgbClr val="E9F1FB"/></a:lt2><a:accent1><a:srgbClr val="015AAA"/></a:accent1><a:accent2><a:srgbClr val="3D8AD0"/></a:accent2><a:accent3><a:srgbClr val="0B7A35"/></a:accent3><a:accent4><a:srgbClr val="D03B3B"/></a:accent4><a:accent5><a:srgbClr val="9A6200"/></a:accent5><a:accent6><a:srgbClr val="6B7280"/></a:accent6><a:hlink><a:srgbClr val="015AAA"/></a:hlink><a:folHlink><a:srgbClr val="3D8AD0"/></a:folHlink></a:clrScheme><a:fontScheme name="AnyD"><a:majorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Microsoft YaHei"/></a:majorFont><a:minorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Microsoft YaHei"/></a:minorFont></a:fontScheme><a:fmtScheme name="AnyD"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;

const SLIDE_MASTER_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="2400" b="1"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr algn="l"><a:defRPr sz="1400"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="zh-CN"/></a:defPPr></p:otherStyle></p:txStyles></p:sldMaster>`;

const SLIDE_MASTER_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`;

const SLIDE_LAYOUT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

const SLIDE_LAYOUT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`;

const PRES_PROPS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentationPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>`;

const VIEW_PROPS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:viewPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" lastView="sldView"><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:slideViewPr><p:cSldViewPr snapToGrid="0" snapToObjects="1"><p:cViewPr varScale="1"><p:scale><a:sx n="100" d="100"/><a:sy n="100" d="100"/></p:scale><p:origin x="0" y="0"/></p:cViewPr></p:cSldViewPr></p:slideViewPr></p:viewPr>`;

const TABLE_STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`;

function packagePptxSlides(slides, mediaList, title, appVer, opt){
  const created = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const maxEmu = inEmu(MAX_SLIDE_IN);
  const sldW = (opt && opt.slideW > 0) ? Math.min(maxEmu, Math.round(opt.slideW)) : SLIDE_W;
  const sldH = (opt && opt.slideH > 0) ? Math.min(maxEmu, Math.round(opt.slideH)) : SLIDE_H;
  const isStd16x9 = Math.abs(sldW - SLIDE_W) <= 1000 && Math.abs(sldH - SLIDE_H) <= 1000;
  const sldSzType = isStd16x9 ? 'screen16x9' : 'custom';
  const presFmt = isStd16x9 ? 'On-screen Show (16:9)' : 'Custom';
  const hasPng = mediaList.some(m => m.ext === 'png');
  const hasJpeg = mediaList.some(m => m.ext === 'jpeg');
  const slideOverrides = slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('');
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ''}${hasJpeg ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ''}<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/><Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/><Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>${slideOverrides}</Types>`;

  const sldIdLst = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${6 + i}"/>`).join('');
  const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${sldIdLst}</p:sldIdLst><p:sldSz cx="${sldW}" cy="${sldH}" type="${sldSzType}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;

  const presRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>${slides.map((_, i) => `<Relationship Id="rId${6 + i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join('')}</Relationships>`;

  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEsc(title)}</dc:title><dc:creator>AnyD for GfK v${xmlEsc(appVer)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${created}</dcterms:modified></cp:coreProperties>`;

  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>AnyD for GfK v${xmlEsc(appVer)}</Application><Slides>${slides.length}</Slides><PresentationFormat>${presFmt}</PresentationFormat></Properties>`;

  const entries = [
    {name: '[Content_Types].xml', data: contentTypes},
    {name: '_rels/.rels', data: ROOT_RELS},
    {name: 'docProps/core.xml', data: coreXml},
    {name: 'docProps/app.xml', data: appXml},
    {name: 'ppt/presentation.xml', data: presentationXml},
    {name: 'ppt/_rels/presentation.xml.rels', data: presRels},
    {name: 'ppt/theme/theme1.xml', data: THEME_XML},
    {name: 'ppt/slideMasters/slideMaster1.xml', data: SLIDE_MASTER_XML},
    {name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: SLIDE_MASTER_RELS},
    {name: 'ppt/slideLayouts/slideLayout1.xml', data: SLIDE_LAYOUT_XML},
    {name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: SLIDE_LAYOUT_RELS},
    {name: 'ppt/presProps.xml', data: PRES_PROPS_XML},
    {name: 'ppt/viewProps.xml', data: VIEW_PROPS_XML},
    {name: 'ppt/tableStyles.xml', data: TABLE_STYLES_XML},
  ];
  slides.forEach((s, i) => {
    entries.push({name: `ppt/slides/slide${i + 1}.xml`, data: s.sldXml});
    entries.push({name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: s.relXml});
  });
  mediaList.forEach(m => entries.push({name: m.name, data: m.bytes}));

  return {bytes: buildZipBytes(entries), slides: slides.length, images: mediaList.length, slideWIn: +(sldW / IN).toFixed(3), slideHIn: +(sldH / IN).toFixed(3)};
}

function buildReportPptxBytes(rp, opt){
  const appVer = (opt && opt.version) || (root.AnyDVersion && root.AnyDVersion.app) || '4.6.0';
  const {slides, mediaList} = buildSlides(rp || {}, appVer);
  const title = (rp && rp.title) || 'AnyD GfK 分析报告';
  return packagePptxSlides(slides, mediaList, title, appVer);
}

function buildReportPptxBlob(rp, opt){
  const res = buildReportPptxBytes(rp, opt);
  return {blob: new Blob([res.bytes], {type: PPTX_MIME}), slides: res.slides, images: res.images};
}

/* ============================== 产品阵容二维对阵图 → 原生 16:9 PPTX ============================== */
const BRAND_COLORS = {
  haier: '015AAA', candy: '0284C7', hoover: '0369A1',
  beko: '0072CE', blomberg: '1D4ED8', grundig: '334155', indesit: '2563EB', hotpoint: 'C2410C', whirlpool: 'D97706',
  hisense: '00897B', gorenje: '0F766E', fridgemaster: '0D9488',
  bosch: 'B91C1C', siemens: '0F4C81', neff: '7C3AED', bsh: 'B91C1C',
  lg: 'A50034', samsung: '1428A0', liebherr: '92400E', miele: '991B1B',
  electrolux: '1E3A8A', aeg: '374151', zanussi: 'CA8A04',
};
const FALLBACK_COLORS = ['015AAA', '0F766E', 'B45309', '6D28D9', 'BE123C', '1D4ED8', '334155'];

function brandHex(brand){
  const k = String(brand || '').trim().toLowerCase();
  if(BRAND_COLORS[k]) return BRAND_COLORS[k];
  let h = 0;
  for(let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0;
  return FALLBACK_COLORS[h % FALLBACK_COLORS.length];
}

function fmtCompactUnits(u){
  const n = Number(u);
  if(!Number.isFinite(n)) return '—';
  return `${Math.round(n).toLocaleString('en-US')}台`;
}

function fmtCompactEur(e){
  const n = Number(e);
  if(!Number.isFinite(n)) return '';
  if(Math.abs(n) >= 1e6) return `€${(n / 1e6).toFixed(2)}M`;
  if(Math.abs(n) >= 1e4) return `€${(n / 1e4).toFixed(1)}万`;
  return `€${Math.round(n).toLocaleString('en-US')}`;
}

function getLineupMod(){
  if(root.AnyDLineup) return root.AnyDLineup;
  if(typeof require === 'function'){
    try{ return require('./lineup.js'); }catch(e){ return null; }
  }
  return null;
}

/* 计算文本视觉宽度（加粗大写计 0.74，普通大写 0.66，半角 0.56，全角 1.02）与单行自适应字号 */
function visualTextWidth(s, bold){
  let w = 0;
  for(const ch of String(s || '')){
    const code = ch.charCodeAt(0);
    if(code > 255) w += 1.02;
    else if(/[MW]/.test(ch)) w += bold ? 0.88 : 0.80;
    else if(/[A-Z@#%&]/.test(ch)) w += bold ? 0.74 : 0.66;
    else if(/[ilI.,:*/]/.test(ch)) w += 0.36;
    else w += bold ? 0.58 : 0.54;
  }
  return w;
}
function fitSingleLineSize(text, widthIn, maxPt, minPt, bold){
  const vw = Math.max(1, visualTextWidth(text, bold));
  const availPt = Math.max(12, (widthIn - 0.03) * 72);
  const ideal = availPt / vw;
  return Math.max(minPt, Math.min(maxPt, +ideal.toFixed(2)));
}

/* 原生 OOXML 矢量冰箱线框图（与 Web SVG 共用 buildWireframeSpec & computeWireframeBox，支持按真实尺寸等比缩放与底对齐） */
function drawWireframePpt(sb, pfx, spec, bx, by, bw, bh, trueScale){
  if(!spec || bw < 0.04 || bh < 0.08) return;
  const LU = getLineupMod();
  const box = (LU && LU.computeWireframeBox)
    ? LU.computeWireframeBox(spec, bx, by, bw, bh, !!trueScale)
    : (() => {
        const aspect = Math.max(0.34, Math.min(0.68, Number(spec.aspect) || 0.42));
        const isBi = !!(spec.builtIn || spec.dashed);
        const outerAspect = isBi ? Math.min(0.74, aspect * 1.18) : aspect;
        let ow = bw, oh = bw / outerAspect;
        if(oh > bh){ oh = bh; ow = bh * outerAspect; }
        const ox = bx + (bw - ow) / 2, oy = by + (bh - oh) / 2;
        return {isBi, ox, oy, ow, oh, topH: oh * 0.085, fx: ox, fy: oy, fw: ow, fh: oh, floorY: oy + oh};
      })();
  const {isBi, ox, oy, ow, oh, topH, fx, fy, fw, fh} = box;
  const ink = '1E293B';
  const slim = ow < 0.24;

  if(isBi){
    // 方案 A：透明底橱柜外框 + 顶部橱柜线，把实线冰箱「嵌」在柜内
    sb.addRect(`${pfx}_Cab`, {
      x: inEmu(ox), y: inEmu(oy), w: inEmu(ow), h: inEmu(oh),
      fill: null, stroke: '94A3B8', strokeW: slim ? 0.45 : 0.65,
      round: true, adj: 3000,
    });
    const tH = Math.max(0.022, topH || oh * 0.085);
    sb.addRect(`${pfx}_CabTop`, {
      x: inEmu(ox + 0.005), y: inEmu(oy + 0.005), w: inEmu(Math.max(0.035, ow - 0.010)), h: inEmu(tH),
      fill: null, stroke: 'CBD5E1', strokeW: 0.45, round: true, adj: 2000,
    });
  }

  // 冰箱本体：清晰实线外框、内部全透明
  sb.addRect(`${pfx}_O`, {
    x: inEmu(fx), y: inEmu(fy), w: inEmu(fw), h: inEmu(fh),
    fill: null, stroke: ink, strokeW: slim ? 0.65 : 0.9,
    round: true, adj: 2200,
  });

  // 门缝与抽屉分隔线（极细纯色矩形，兼容 PowerPoint / WPS / Keynote 无连接线方向异常）
  (spec.lines || []).forEach((l, li) => {
    const x1 = fx + l.x1 * fw, y1 = fy + l.y1 * fh;
    const x2 = fx + l.x2 * fw, y2 = fy + l.y2 * fh;
    const th = (slim ? 0.0072 : 0.010) * (l.w || 1);
    const isHoriz = Math.abs(y2 - y1) <= Math.abs(x2 - x1);
    if(isHoriz){
      sb.addRect(`${pfx}_L${li}`, {
        x: inEmu(Math.min(x1, x2)), y: inEmu(y1 - th / 2),
        w: inEmu(Math.max(0.015, Math.abs(x2 - x1))), h: inEmu(th),
        fill: ink,
      });
    }else{
      sb.addRect(`${pfx}_L${li}`, {
        x: inEmu(x1 - th / 2), y: inEmu(Math.min(y1, y2)),
        w: inEmu(th), h: inEmu(Math.max(0.015, Math.abs(y2 - y1))),
        fill: ink,
      });
    }
  });

  // 面板细节（外取水 / 制冰器小方框、门中门虚线框）
  (spec.rects || []).forEach((r, ri) => {
    sb.addRect(`${pfx}_R${ri}`, {
      x: inEmu(fx + r.x * fw), y: inEmu(fy + r.y * fh),
      w: inEmu(Math.max(0.022, r.w * fw)), h: inEmu(Math.max(0.022, r.h * fh)),
      fill: null, stroke: '475569', strokeW: slim ? 0.45 : 0.55,
      strokeDash: r.dashed ? 'sysDot' : null,
    });
  });
}

/* 4 档自适应版面规格（normal -> compact -> dense -> ultra），优先保证 16:9 单页完整清晰 */
const LINEUP_DENSITY_TIERS = ['normal', 'compact', 'dense', 'ultra'];
function getLineupChromeSpec(density, hasSuper){
  const spec = density === 'ultra'
    ? {leftX: 0.12, totalW: 13.09, yColW: 0.68, titleY: 0.05, titleH: 0.28, titleFs: 11.8, topRuleY: 0.35, gridTop: 0.39, superH: hasSuper ? 0.17 : 0, colHeadH: 0.31, bodyBottom: 7.28, footY: 7.30, pad: 0.014, gapX: 0.014, gapY: 0.012}
    : density === 'dense'
      ? {leftX: 0.14, totalW: 13.05, yColW: 0.78, titleY: 0.06, titleH: 0.32, titleFs: 12.8, topRuleY: 0.41, gridTop: 0.45, superH: hasSuper ? 0.19 : 0, colHeadH: 0.36, bodyBottom: 7.24, footY: 7.26, pad: 0.018, gapX: 0.018, gapY: 0.016}
      : density === 'compact'
        ? {leftX: 0.18, totalW: 12.97, yColW: 0.88, titleY: 0.08, titleH: 0.38, titleFs: 14.0, topRuleY: 0.49, gridTop: 0.54, superH: hasSuper ? 0.21 : 0, colHeadH: 0.42, bodyBottom: 7.18, footY: 7.21, pad: 0.024, gapX: 0.024, gapY: 0.022}
        : {leftX: 0.24, totalW: 12.85, yColW: 0.98, titleY: 0.11, titleH: 0.46, titleFs: 15.5, topRuleY: 0.60, gridTop: 0.66, superH: hasSuper ? 0.24 : 0, colHeadH: 0.48, bodyBottom: 7.10, footY: 7.14, pad: 0.032, gapX: 0.032, gapY: 0.028};
  spec.gridW = +(spec.totalW - spec.yColW).toFixed(4);
  spec.bodyTop = +(spec.gridTop + spec.superH + spec.colHeadH).toFixed(4);
  spec.bodyH = +(spec.bodyBottom - spec.bodyTop).toFixed(4);
  return spec;
}

/* 弹性行高分配：空行自动收窄保留价位连续性，把垂直空间留给有卡行，并保证总和严格等于 bodyH */
function computeWeightedRowHeights(pageRows, startIdx, colCount, bodyH, bodyTop, prefs, density){
  const n = pageRows.length;
  if(!n) return {rowHs: [], rowYs: [], minPopRowH: bodyH, avgRowH: bodyH, weighted: false};
  if(n === 1) return {rowHs: [bodyH], rowYs: [bodyTop], minPopRowH: bodyH, avgRowH: bodyH, weighted: false};
  const showOpp = !!(prefs && prefs.showOppGaps);
  const meta = pageRows.map(r => {
    let maxCards = 0, hasOpp = false;
    for(let ci = 0; ci < colCount; ci++){
      const cell = r.cells && r.cells[startIdx + ci];
      const cnt = cell && cell.cards ? cell.cards.length : 0;
      if(cnt > maxCards) maxCards = cnt;
      if(showOpp && !cnt && cell && cell.mktU > 0) hasOpp = true;
    }
    return {maxCards, hasOpp};
  });
  const popCount = meta.filter(m => m.maxCards > 0).length;
  const avgH = bodyH / n;
  let rowHs;
  let weighted = false;
  if(popCount === 0){
    rowHs = Array.from({length: n}, () => avgH);
  }else{
    const rawEmptyHs = meta.map(m => {
      if(m.maxCards > 0) return 0;
      const hi = m.hasOpp ? 0.42 : 0.32;
      const lo = m.hasOpp ? 0.25 : 0.20;
      const factor = m.hasOpp ? 0.72 : 0.56;
      return Math.max(lo, Math.min(hi, avgH * factor));
    });
    let emptySum = rawEmptyHs.reduce((a, b) => a + b, 0);
    if(emptySum > bodyH * 0.48 && emptySum > 0){
      const sc = (bodyH * 0.48) / emptySum;
      for(let i = 0; i < n; i++) rawEmptyHs[i] *= sc;
      emptySum = bodyH * 0.48;
    }
    const remH = Math.max(0.24, bodyH - emptySum);
    const popWs = meta.map(m => {
      if(m.maxCards <= 0) return 0;
      if(density === 'ultra') return m.maxCards >= 2 ? 1.10 : 1.0;
      return m.maxCards >= 3 ? 1.24 : m.maxCards === 2 ? 1.12 : 1.0;
    });
    const popWSum = popWs.reduce((a, b) => a + b, 0) || popCount;
    rowHs = meta.map((m, i) => m.maxCards > 0 ? (popWs[i] / popWSum) * remH : rawEmptyHs[i]);
    weighted = (popCount < n) || popWs.some((w, i) => meta[i].maxCards > 0 && Math.abs(w - 1.0) > 0.01);
  }
  // 修正浮点尾差，保证总高严格贴合 bodyH
  const sumH = rowHs.reduce((a, b) => a + b, 0);
  if(rowHs.length) rowHs[rowHs.length - 1] += (bodyH - sumH);
  const rowYs = [];
  let accY = bodyTop;
  let minPopRowH = Infinity;
  for(let i = 0; i < n; i++){
    rowYs.push(accY);
    accY += rowHs[i];
    if(meta[i].maxCards > 0 && rowHs[i] < minPopRowH) minPopRowH = rowHs[i];
  }
  if(!Number.isFinite(minPopRowH)) minPopRowH = avgH;
  return {rowHs, rowYs, minPopRowH, avgRowH: avgH, weighted};
}

/* 按每列最大并行卡数加权分配列宽（随版面密度自适应保底宽，避免窄列挤爆或宽列留白浪费） */
function computeWeightedColWidths(pageCols, startIdx, pageRows, gridW, maxSlots, weighted, density){
  const n = pageCols.length;
  if(!n) return [];
  if(!weighted || n === 1) return Array.from({length: n}, () => gridW / n);
  const raw = pageCols.map((_, ci) => {
    let peak = 1;
    for(const r of pageRows){
      const cell = r.cells && r.cells[startIdx + ci];
      const cnt = cell && cell.cards ? cell.cards.length : 0;
      if(cnt > peak) peak = cnt;
    }
    const capped = Math.min(maxSlots, peak);
    return Math.pow(capped, 0.58);
  });
  const floorCap = density === 'ultra' ? 0.68 : density === 'dense' ? 0.85 : density === 'compact' ? 1.05 : 1.28;
  const minW = Math.min(floorCap, (gridW / n) * 0.78);
  const rawSum = raw.reduce((a, b) => a + b, 0) || n;
  let ws = raw.map(w => Math.max(minW, (w / rawSum) * gridW));
  const sum = ws.reduce((a, b) => a + b, 0) || gridW;
  ws = ws.map(w => (w / sum) * gridW);
  return ws;
}

/* 按行列规模自动选择最宽松且能单页放下的版面密度档位 */
function pickLineupDensity(nCols, nPop, nEmpty, hasSuper, fitMode, showOppGaps){
  const colMinTier = nCols <= 6 ? 0 : nCols <= 9 ? 1 : nCols <= 12 ? 2 : 3;
  if(fitMode === 'multi') return LINEUP_DENSITY_TIERS[Math.min(1, colMinTier)];
  const budgets = [
    [0.76, showOppGaps ? 0.34 : 0.28], // normal
    [0.56, showOppGaps ? 0.30 : 0.24], // compact
    [0.42, showOppGaps ? 0.28 : 0.22], // dense
    [0.24, showOppGaps ? 0.20 : 0.16], // ultra (支持压至 3pt)
  ];
  for(let t = colMinTier; t < LINEUP_DENSITY_TIERS.length; t++){
    const ch = getLineupChromeSpec(LINEUP_DENSITY_TIERS[t], hasSuper);
    const needH = nPop * budgets[t][0] + nEmpty * budgets[t][1];
    if(needH <= ch.bodyH) return LINEUP_DENSITY_TIERS[t];
  }
  return 'ultra';
}

/* 对阵 PPT 统一自适应布局规划器（默认单页优先；同时供体检、16:9 预览、PNG 与原生 PPTX 共用） */
function planLineupSlides(matrix, opt){
  const LU = getLineupMod();
  const cols = (matrix && matrix.cols) || [];
  const rows = (matrix && matrix.rows) || [];
  const prefs = LU ? LU.normCardPrefs(opt && opt.cardPrefs) : {
    wireframe: true, visualMode: 'photo_wf', photoSize: 'md', brandMode: 'auto', fields: ['model', 'eecVol', 'dims', 'asp', 'units', 'launch'],
    emptyRowsMode: 'trim', focusHighlight: true, showOppGaps: false,
    pptMaxPerCell: 3, pptWeightedCols: true, pptFitMode: 'canvas', pptAutoRowPaginate: false,
  };
  const fitMode = (opt && ['canvas', 'single', 'multi'].includes(opt.fitMode))
    ? opt.fitMode
    : ((opt && opt.maxColsPerSlide != null && Number.isFinite(Number(opt.maxColsPerSlide)))
      ? 'single'
      : (prefs.pptFitMode || (prefs.pptAutoRowPaginate ? 'multi' : 'canvas')));
  const emptyRowsMode = (opt && ['trim', 'hide', 'all'].includes(opt.emptyRowsMode))
    ? opt.emptyRowsMode
    : ((matrix && ['trim', 'hide', 'all'].includes(matrix.emptyRowsMode)) ? matrix.emptyRowsMode : prefs.emptyRowsMode);
  const multiBrand = matrix && matrix.multiBrand != null
    ? !!matrix.multiBrand
    : (new Set(((matrix && matrix.cards) || []).map(c => String(c.brand || '').trim().toUpperCase()).filter(Boolean)).size > 1);
  const showBrand = LU ? LU.cardShowBrand(prefs, {multiBrand}) : multiBrand;

  if(!cols.length || !rows.length){
    return {
      prefs, fitMode, density: 'normal', adaptedToSingle: false, adaptiveNotes: [],
      slideWIn: SLIDE_W_IN, slideHIn: SLIDE_H_IN, canvasScale: 1,
      emptyRowsMode, multiBrand, showBrand,
      totalPages: 1, colPageCount: 0, totalCards: 0, compactedCards: 0,
      overflowCells: 0, overflowCards: 0, hiddenWfCards: 0, twoRowCells: 0,
      pages: [],
    };
  }

  // 0. 大画布单页模式（canvas）：按卡片舒适基准尺寸自由扩展幻灯片至 PowerPoint 56×56 in 硬上限；若仍超出则整页严格等比缩小，永不拆页
  if(fitMode === 'canvas'){
    const pageCols = cols.slice();
    const pageRowsAll = LU ? LU.filterMatrixRows(rows, emptyRowsMode, 0, pageCols.length) : rows.slice();
    const pageRows = pageRowsAll.length ? pageRowsAll : rows.slice(0, 1);
    const sgs = [];
    const sgMetaByLabel = new Map(((matrix && matrix.superGroups) || []).map(g => [g.label, g]));
    for(const c of pageCols){
      const sg = c.superGroup || '';
      const last = sgs[sgs.length - 1];
      if(last && last.label === sg) last.span++;
      else{
        const src = sgMetaByLabel.get(sg);
        sgs.push({label: sg, span: 1, shareU: src ? (src.shareU || 0) : 0, toneIdx: c.sgTone != null ? c.sgTone : (sgs.length % 4)});
      }
    }
    const hasSuper = sgs.some(g => g.label);
    const vm = prefs.visualMode || (prefs.wireframe ? 'photo_wf' : 'none');
    const allowWf = vm === 'photo_wf' || vm === 'wf';
    const hasVisual = vm !== 'none';
    const estRawLines = prefs.fields.length + (showBrand ? 1 : 0);
    const baseCardW = hasVisual ? (prefs.photoSize === 'lg' ? 2.12 : 1.94) : 1.58;
    const baseCardH = Math.max(0.88, +(0.24 + estRawLines * 0.145).toFixed(3));
    const maxPerCell = Math.max(1, prefs.pptMaxPerCell || 3);

    const natLeftX = 0.28, natRightPad = 0.28, natYColW = 1.12;
    const natTitleY = 0.12, natTitleH = 0.46, natTitleFs = 15.5, natTopRuleY = 0.62, natGridTop = 0.68;
    const natSuperH = hasSuper ? 0.28 : 0, natColHeadH = 0.52;
    const natPad = 0.045, natGapX = 0.045, natGapY = 0.04;
    const natFootGap = 0.06, natFootH = 0.28, natBottomPad = 0.08;

    const colPeaks = pageCols.map((_, ci) => {
      let peak = 1;
      for(const r of pageRows){
        const cnt = r.cells && r.cells[ci] && r.cells[ci].cards ? r.cells[ci].cards.length : 0;
        if(cnt > peak) peak = cnt;
      }
      return Math.min(maxPerCell, peak);
    });
    const globalPeak = Math.max(1, ...colPeaks);
    const colSlotCaps = colPeaks.map(p => prefs.pptWeightedCols ? p : globalPeak);
    const rawColWs = colSlotCaps.map(cap => +(cap * baseCardW + Math.max(0, cap - 1) * natGapX + natPad * 2).toFixed(4));

    const rowMeta = pageRows.map(row => {
      let maxSubRows = 0, hasOpp = false;
      for(let ci = 0; ci < pageCols.length; ci++){
        const cell = row.cells && row.cells[ci];
        const cnt = cell && cell.cards ? cell.cards.length : 0;
        if(cnt > 0){
          const sr = Math.ceil(cnt / colSlotCaps[ci]);
          if(sr > maxSubRows) maxSubRows = sr;
        }else if(prefs.showOppGaps && cell && cell.mktU > 0){
          hasOpp = true;
        }
      }
      return {maxSubRows, hasOpp};
    });
    const rawRowHs = rowMeta.map(m => m.maxSubRows > 0
      ? +(m.maxSubRows * baseCardH + Math.max(0, m.maxSubRows - 1) * natGapY + natPad * 2).toFixed(4)
      : (m.hasOpp ? 0.46 : 0.34));

    const natGridW = rawColWs.reduce((a, b) => a + b, 0);
    const natBodyH = rawRowHs.reduce((a, b) => a + b, 0);
    const natBodyTop = natGridTop + natSuperH + natColHeadH;
    const needW = natLeftX + natYColW + natGridW + natRightPad;
    const needH = natBodyTop + natBodyH + natFootGap + natFootH + natBottomPad;
    const canvasScale = (needW > MAX_SLIDE_IN || needH > MAX_SLIDE_IN)
      ? Math.min(MAX_SLIDE_IN / needW, MAX_SLIDE_IN / needH)
      : 1;
    const sc = canvasScale;
    const slideWIn = +Math.max(SLIDE_W_IN, Math.min(MAX_SLIDE_IN, needW * sc)).toFixed(3);
    const slideHIn = +Math.max(SLIDE_H_IN, Math.min(MAX_SLIDE_IN, needH * sc)).toFixed(3);

    const leftX = +(natLeftX * sc).toFixed(4);
    const rightPad = +(natRightPad * sc).toFixed(4);
    const yColW = +(natYColW * sc).toFixed(4);
    const titleY = +(natTitleY * sc).toFixed(4);
    const titleH = +(natTitleH * sc).toFixed(4);
    const titleFs = Math.max(4.5, +(natTitleFs * sc).toFixed(2));
    const topRuleY = +(natTopRuleY * sc).toFixed(4);
    const gridTop = +(natGridTop * sc).toFixed(4);
    const superH = +(natSuperH * sc).toFixed(4);
    const colHeadH = +(natColHeadH * sc).toFixed(4);
    const bodyTop = +(gridTop + superH + colHeadH).toFixed(4);
    const pad = +(natPad * sc).toFixed(4);
    const gapX = +(natGapX * sc).toFixed(4);
    const gapY = +(natGapY * sc).toFixed(4);
    const footGap = +(natFootGap * sc).toFixed(4);
    const footH = +(natFootH * sc).toFixed(4);
    const bottomPad = +(natBottomPad * sc).toFixed(4);
    const totalW = +(slideWIn - leftX - rightPad).toFixed(4);
    const gridW = +(totalW - yColW).toFixed(4);
    const bodyBottom = +(slideHIn - footGap - footH - bottomPad).toFixed(4);
    const footY = +(bodyBottom + footGap).toFixed(4);
    const bodyH = Math.max(0.24, +(bodyBottom - bodyTop).toFixed(4));

    const scaledGridW = natGridW * sc || 1;
    const colExpand = gridW / scaledGridW;
    const colWs = rawColWs.map(w => +(w * sc * colExpand).toFixed(4));
    const sumColW = colWs.reduce((a, b) => a + b, 0);
    if(colWs.length) colWs[colWs.length - 1] = +(colWs[colWs.length - 1] + (gridW - sumColW)).toFixed(4);
    const colXs = [];
    let accX = leftX + yColW;
    for(let ci = 0; ci < pageCols.length; ci++){ colXs.push(accX); accX += colWs[ci]; }

    const rowHs = rawRowHs.map(h => +(h * sc).toFixed(4));
    const extraH = bodyH - rowHs.reduce((a, b) => a + b, 0);
    if(Math.abs(extraH) > 0.0005 && rowHs.length){
      const popIdxs = rowMeta.map((m, i) => m.maxSubRows > 0 ? i : -1).filter(i => i >= 0);
      const targets = (extraH > 0 && popIdxs.length) ? popIdxs : rowHs.map((_, i) => i);
      const baseSum = targets.reduce((s, i) => s + rowHs[i], 0) || targets.length;
      for(const i of targets){
        rowHs[i] = Math.max(0.08, +(rowHs[i] + extraH * (rowHs[i] / baseSum)).toFixed(4));
      }
    }
    const sumRowH = rowHs.reduce((a, b) => a + b, 0);
    if(rowHs.length) rowHs[rowHs.length - 1] = Math.max(0.08, +(rowHs[rowHs.length - 1] + (bodyH - sumRowH)).toFixed(4));
    const rowYs = [];
    let accY = bodyTop, minPopRowH = Infinity;
    for(let ri = 0; ri < pageRows.length; ri++){
      rowYs.push(accY);
      accY += rowHs[ri];
      if(rowMeta[ri].maxSubRows > 0 && rowHs[ri] < minPopRowH) minPopRowH = rowHs[ri];
    }
    const avgRowH = bodyH / Math.max(1, pageRows.length);
    if(!Number.isFinite(minPopRowH)) minPopRowH = avgRowH;

    let totalCards = 0, twoRowCells = 0;
    let minRawSlotW = Infinity, minRawSlotH = Infinity;
    const rawCellPlans = pageRows.map((row, ri) => pageCols.map((c, ci) => {
      const cw = colWs[ci], rh = rowHs[ri];
      const cell = row.cells[ci];
      const cellCards = (cell && cell.cards) || [];
      totalCards += cellCards.length;
      if(!cellCards.length){
        return {empty: true, cards: [], visible: [], folded: [], colsInCell: 1, rowsInCell: 1, rawSlotW: Math.max(0.06, cw - pad * 2), rawSlotH: Math.max(0.06, rh - pad * 2), mktU: (cell && cell.mktU) || 0};
      }
      const colsInCell = Math.max(1, Math.min(colSlotCaps[ci], cellCards.length));
      const rowsInCell = Math.max(1, Math.ceil(cellCards.length / colsInCell));
      if(rowsInCell >= 2) twoRowCells++;
      const rawSlotW = Math.max(0.04, (cw - pad * 2 - gapX * (colsInCell - 1)) / colsInCell);
      const rawSlotH = Math.max(0.04, (rh - pad * 2 - gapY * (rowsInCell - 1)) / rowsInCell);
      if(rawSlotW < minRawSlotW) minRawSlotW = rawSlotW;
      if(rawSlotH < minRawSlotH) minRawSlotH = rawSlotH;
      return {empty: false, cards: cellCards, visible: cellCards.slice(), folded: [], colsInCell, rowsInCell, rawSlotW, rawSlotH, mktU: (cell && cell.mktU) || 0};
    }));

    const targetCardW = +(baseCardW * sc).toFixed(4);
    const targetCardH = +(baseCardH * sc).toFixed(4);
    const lockedCardW = Number.isFinite(minRawSlotW) ? +Math.max(0.04, Math.min(minRawSlotW, targetCardW)).toFixed(4) : targetCardW;
    const lockedCardH = Number.isFinite(minRawSlotH) ? +Math.max(0.04, Math.min(minRawSlotH, targetCardH)).toFixed(4) : targetCardH;
    const cellPlans = rawCellPlans.map(rowCps => rowCps.map(rcp => rcp.empty
      ? {cards: [], visible: [], folded: [], colsInCell: 1, rowsInCell: 1, slotW: rcp.rawSlotW, slotH: rcp.rawSlotH, cardW: lockedCardW, cardH: lockedCardH, canWf: false, compactMode: false, maxCardLines: estRawLines, mktU: rcp.mktU}
      : {cards: rcp.cards, visible: rcp.visible, folded: [], colsInCell: rcp.colsInCell, rowsInCell: rcp.rowsInCell, slotW: lockedCardW, slotH: lockedCardH, cardW: lockedCardW, cardH: lockedCardH, canWf: !!allowWf, compactMode: false, maxCardLines: estRawLines, mktU: rcp.mktU}
    ));

    const pg = {
      pageNo: 1, totalPages: 1, colStart: 0, cols: pageCols, rows: pageRows, vSplit: false, density: 'normal',
      slideWIn, slideHIn, canvasScale,
      lockedCardW, lockedCardH,
      sgs, hasSuper, superH, colHeadH, gridTop, bodyTop, bodyBottom,
      rowH: avgRowH, minPopRowH, rowHs, rowYs,
      leftX, totalW, yColW, gridW, colWs, colXs,
      titleY, titleH, titleFs, topRuleY, footY, pad, gapX, gapY,
      cellPlans, overflowCards: 0, hiddenWfCards: 0,
    };
    const adaptiveNotes = [`大画布 ${slideWIn.toFixed(1)}×${slideHIn.toFixed(1)} in`];
    if(canvasScale < 0.995) adaptiveNotes.push(`超限等比缩放 ${Math.round(canvasScale * 100)}%`);
    const bandInfo = LU && LU.normBandInfo ? LU.normBandInfo((opt && opt.bandInfo) || (matrix && matrix.bandInfo)) : null;
    return {
      prefs, fitMode: 'canvas', density: 'normal',
      slideWIn, slideHIn, canvasScale,
      adaptedToSingle: slideWIn > SLIDE_W_IN + 0.05 || slideHIn > SLIDE_H_IN + 0.05 || canvasScale < 0.995,
      adaptiveNotes,
      emptyRowsMode, multiBrand, showBrand,
      bandInfo,
      colAxis: (matrix && matrix.colAxis) || (matrix && matrix.axisMode) || 'fb_segg',
      subColAxis: (matrix && matrix.subColAxis) || '',
      rowAxis: (matrix && matrix.rowAxis) || 'price',
      colAxisLabel: (matrix && matrix.colAxisLabel) || '分类',
      subColAxisLabel: (matrix && matrix.subColAxisLabel) || '',
      rowAxisLabel: (matrix && matrix.rowAxisLabel) || '价格档',
      totalScopeU: (matrix && matrix.totalScopeU) || 0,
      totalScopeE: (matrix && matrix.totalScopeE) || 0,
      maxBandShareU: (matrix && matrix.maxBandShareU) || 0,
      maxBandShareE: (matrix && matrix.maxBandShareE) || 0,
      focusLabel: (matrix && matrix.focusLabel) || '',
      totalPages: 1, colPageCount: 1, totalCards, compactedCards: 0,
      overflowCells: 0, overflowCards: 0, hiddenWfCards: 0, twoRowCells,
      pages: [pg],
    };
  }

  // 1. 横向列容量：单页模式优先把 ≤18 列完整收入一页；超 18 列或宽松分页模式按一级分组边界整组拆页
  const explicitMaxCols = (opt && opt.maxColsPerSlide != null && Number.isFinite(Number(opt.maxColsPerSlide)))
    ? Math.max(4, Math.min(18, Number(opt.maxColsPerSlide)))
    : null;
  const SINGLE_MAX_COLS = 18;
  let maxPerPage;
  if(explicitMaxCols != null) maxPerPage = explicitMaxCols;
  else if(fitMode === 'multi') maxPerPage = 8;
  else if(cols.length <= SINGLE_MAX_COLS) maxPerPage = Math.max(8, cols.length);
  else maxPerPage = (matrix && matrix.subColAxis) ? 12 : 14;

  const hasGroupedCols = cols.length > maxPerPage && cols.some(c => c.superGroup);
  const colPages = [];
  if(hasGroupedCols){
    const blocks = [];
    cols.forEach((c, idx) => {
      const sg = c.superGroup || '';
      const last = blocks[blocks.length - 1];
      if(last && last.sg === sg) last.cols.push(c);
      else blocks.push({sg, start: idx, cols: [c]});
    });
    let curStart = 0, curSlice = [];
    const flush = () => { if(curSlice.length){ colPages.push({start: curStart, slice: curSlice}); curSlice = []; } };
    for(const blk of blocks){
      if(blk.cols.length > maxPerPage){
        flush();
        const subN = Math.ceil(blk.cols.length / maxPerPage);
        const step = Math.ceil(blk.cols.length / subN);
        for(let k = 0; k < blk.cols.length; k += step){
          colPages.push({start: blk.start + k, slice: blk.cols.slice(k, k + step)});
        }
      }else if(curSlice.length + blk.cols.length > maxPerPage){
        flush();
        curStart = blk.start;
        curSlice = blk.cols.slice();
      }else{
        if(!curSlice.length) curStart = blk.start;
        curSlice.push(...blk.cols);
      }
    }
    flush();
  }else{
    const cnt = Math.ceil(cols.length / maxPerPage);
    const step = Math.ceil(cols.length / cnt);
    for(let i = 0; i < cols.length; i += step){
      colPages.push({start: i, slice: cols.slice(i, i + step)});
    }
  }
  const colPageCount = colPages.length;

  // 2. 纵向行分配：单页模式先做 4 档版面 + 弹性行高自适应，仅在超出最低可读高度地板时才均衡拆页
  const slideSpecs = [];
  for(const pg of colPages){
    const pageCols = pg.slice;
    const hasSuper = pageCols.some(c => c.superGroup);
    const pageRows = LU
      ? LU.filterMatrixRows(rows, emptyRowsMode, pg.start, pg.start + pageCols.length)
      : rows.slice();
    const effRows = pageRows.length ? pageRows : rows.slice(0, 1);

    const countPop = rList => {
      let pop = 0;
      for(const r of rList){
        let has = false;
        for(let ci = 0; ci < pageCols.length; ci++){
          const cell = r.cells && r.cells[pg.start + ci];
          if(cell && cell.cards && cell.cards.length){ has = true; break; }
        }
        if(has) pop++;
      }
      return pop;
    };
    const popCount = countPop(effRows);
    const emptyCount = effRows.length - popCount;

    if(fitMode === 'multi'){
      const density = pickLineupDensity(pageCols.length, popCount, emptyCount, hasSuper, 'multi', prefs.showOppGaps);
      const ch = getLineupChromeSpec(density, hasSuper);
      const estLines = prefs.fields.length + (showBrand ? 1 : 0);
      const minRowH = Math.max(0.60, 0.16 + estLines * 0.106);
      const maxRowsPerSlide = Math.max(3, Math.floor(ch.bodyH / minRowH));
      if(effRows.length > maxRowsPerSlide){
        const vPages = Math.ceil(effRows.length / maxRowsPerSlide);
        const vStep = Math.ceil(effRows.length / vPages);
        for(let r0 = 0; r0 < effRows.length; r0 += vStep){
          const rChunk = effRows.slice(r0, r0 + vStep);
          if(rChunk.length) slideSpecs.push({pg, rChunk, vSplit: true, density});
        }
      }else{
        slideSpecs.push({pg, rChunk: effRows, vSplit: false, density});
      }
    }else{
      const ultraCh = getLineupChromeSpec('ultra', hasSuper);
      const ultraMinH = popCount * 0.24 + emptyCount * (prefs.showOppGaps ? 0.20 : 0.16);
      if(ultraMinH > ultraCh.bodyH && effRows.length > 6){
        const vPages = Math.max(2, Math.ceil(ultraMinH / ultraCh.bodyH));
        const vStep = Math.ceil(effRows.length / vPages);
        for(let r0 = 0; r0 < effRows.length; r0 += vStep){
          const rChunk = effRows.slice(r0, r0 + vStep);
          if(!rChunk.length) continue;
          const cp = countPop(rChunk);
          const d = pickLineupDensity(pageCols.length, cp, rChunk.length - cp, hasSuper, 'single', prefs.showOppGaps);
          slideSpecs.push({pg, rChunk, vSplit: true, density: d});
        }
      }else{
        const density = pickLineupDensity(pageCols.length, popCount, emptyCount, hasSuper, 'single', prefs.showOppGaps);
        slideSpecs.push({pg, rChunk: effRows, vSplit: false, density});
      }
    }
  }

  let overflowCells = 0, overflowCards = 0, hiddenWfCards = 0, twoRowCells = 0, totalCards = 0, compactedCards = 0;
  let usedWeightedRows = false;
  let maxTierIdx = 0;

  const pages = slideSpecs.map((sp, si) => {
    const pageCols = sp.pg.slice;
    const pageRows = sp.rChunk;
    const density = sp.density || 'normal';
    const tierIdx = LINEUP_DENSITY_TIERS.indexOf(density);
    if(tierIdx > maxTierIdx) maxTierIdx = tierIdx;

    const sgs = [];
    const sgMetaByLabel = new Map(((matrix && matrix.superGroups) || []).map(g => [g.label, g]));
    for(const c of pageCols){
      const sg = c.superGroup || '';
      const last = sgs[sgs.length - 1];
      if(last && last.label === sg) last.span++;
      else{
        const src = sgMetaByLabel.get(sg);
        sgs.push({label: sg, span: 1, shareU: src ? (src.shareU || 0) : 0, toneIdx: c.sgTone != null ? c.sgTone : (sgs.length % 4)});
      }
    }
    const hasSuper = sgs.some(g => g.label);
    const ch = getLineupChromeSpec(density, hasSuper);
    const {leftX, totalW, yColW, gridW, titleY, titleH, titleFs, topRuleY, gridTop, superH, colHeadH, bodyTop, bodyBottom, bodyH, footY, pad, gapX, gapY} = ch;
    const {rowHs, rowYs, minPopRowH, avgRowH, weighted: rowsWeighted} = computeWeightedRowHeights(pageRows, sp.pg.start, pageCols.length, bodyH, bodyTop, prefs, density);
    if(rowsWeighted) usedWeightedRows = true;
    const colWs = computeWeightedColWidths(pageCols, sp.pg.start, pageRows, gridW, prefs.pptMaxPerCell, prefs.pptWeightedCols, density);
    const colXs = [];
    let accX = leftX + yColW;
    for(let ci = 0; ci < pageCols.length; ci++){ colXs.push(accX); accX += colWs[ci]; }

    let pageOverflowCards = 0;
    let pageHiddenWf = 0;
    const estRawLines = prefs.fields.length + (showBrand ? 1 : 0);
    // Pass 1：先算每格的展开子网格与原始可用槽位，提取全页最小槽宽/槽高作为锁定卡片基准尺寸
    let minRawSlotW = Infinity, minRawSlotH = Infinity;
    const rawCellPlans = pageRows.map((row, ri) => pageCols.map((c, ci) => {
      const cw = colWs[ci];
      const rh = rowHs[ri];
      const cell = row.cells[sp.pg.start + ci];
      const cellCards = (cell && cell.cards) || [];
      totalCards += cellCards.length;
      if(!cellCards.length){
        return {empty: true, cards: [], visible: [], folded: [], colsInCell: 1, rowsInCell: 1, rawSlotW: Math.max(0.24, cw - pad * 2), rawSlotH: Math.max(0.18, rh - pad * 2), mktU: (cell && cell.mktU) || 0};
      }
      const widthCap = density === 'ultra'
        ? (cw < 1.10 ? 1 : cw < 1.75 ? 2 : 3)
        : (cw < 1.22 ? 1 : cw < 1.90 ? 2 : cw < 2.90 ? 3 : 4);
      const colsInCell = Math.max(1, Math.min(prefs.pptMaxPerCell || 3, widthCap));
      const twoRowMinH = density === 'normal' ? 1.16 : 0.96;
      const rowsInCell = (cellCards.length > colsInCell && rh >= twoRowMinH) ? 2 : 1;
      if(rowsInCell === 2) twoRowCells++;
      const capacity = colsInCell * rowsInCell;
      const hasOverflow = cellCards.length > capacity;
      const visible = hasOverflow ? cellCards.slice(0, capacity - 1) : cellCards.slice(0, capacity);
      const folded = hasOverflow ? cellCards.slice(capacity - 1) : [];
      const totalSlots = visible.length + (hasOverflow ? 1 : 0);
      const actualCols = Math.min(colsInCell, totalSlots);
      const actualRows = Math.ceil(totalSlots / Math.max(1, actualCols));
      const rawSlotW = Math.max(0.24, (cw - pad * 2 - gapX * (actualCols - 1)) / Math.max(1, actualCols));
      const rawSlotH = Math.max(0.22, (rh - pad * 2 - gapY * (actualRows - 1)) / Math.max(1, actualRows));
      if(rawSlotW < minRawSlotW) minRawSlotW = rawSlotW;
      if(rawSlotH < minRawSlotH) minRawSlotH = rawSlotH;

      if(folded.length){
        overflowCells++;
        overflowCards += folded.length;
        pageOverflowCards += folded.length;
      }
      return {empty: false, cards: cellCards, visible, folded, colsInCell: actualCols, rowsInCell: actualRows, rawSlotW, rawSlotH, mktU: (cell && cell.mktU) || 0};
    }));

    // Pass 2：单页内锁定所有产品卡片统一宽高，避免某格产品多、其他格产品少导致卡片大小拉伸不一致
    const lockedCardW = Number.isFinite(minRawSlotW) ? Math.max(0.24, +minRawSlotW.toFixed(4)) : 1.0;
    const rawAvailPt = Number.isFinite(minRawSlotH) ? Math.max(10, (minRawSlotH - 0.02) * 72) : 60;
    const lockedCompact = (rawAvailPt / Math.max(1, estRawLines)) < 6.4 || lockedCardW < 0.96;
    const baseMaxCardH = lockedCompact
      ? Math.max(0.56, 0.14 + estRawLines * 0.165)
      : Math.max(1.18, 0.30 + estRawLines * 0.195);
    const lockedCardH = Number.isFinite(minRawSlotH) ? Math.max(0.22, +Math.min(minRawSlotH, baseMaxCardH).toFixed(4)) : 0.6;

    const vm = prefs.visualMode || (prefs.wireframe ? 'photo_wf' : 'none');
    const allowPhoto = vm === 'photo_wf' || vm === 'photo';
    const allowWf = vm === 'photo_wf' || vm === 'wf';
    // 只要用户开启了线框图或实物图，任何密度/锁卡尺寸下都按比例保留图示，不再自动隐藏
    const lockedCanWf = !!allowWf;
    const lockedAvailPt = Math.max(10, (lockedCardH - 0.02) * 72);
    const lockedMaxLines = lockedCompact
      ? Math.max(2, Math.min(estRawLines, Math.floor(lockedAvailPt / 3.9)))
      : estRawLines;

    const cellPlans = rawCellPlans.map(rowCps => rowCps.map(rcp => {
      if(rcp.empty){
        return {cards: [], visible: [], folded: [], colsInCell: 1, rowsInCell: 1, slotW: rcp.rawSlotW, slotH: rcp.rawSlotH, cardW: lockedCardW, cardH: lockedCardH, canWf: false, compactMode: false, maxCardLines: estRawLines, mktU: rcp.mktU};
      }
      if(allowWf || allowPhoto){
        for(const card of rcp.visible){
          const hasPhoto = allowPhoto && !!decodeDataUrl(card.image);
          if(!hasPhoto && allowWf && !lockedCanWf){ hiddenWfCards++; pageHiddenWf++; }
        }
      }
      if(lockedCompact && estRawLines > lockedMaxLines) compactedCards += rcp.visible.length;
      return {
        cards: rcp.cards, visible: rcp.visible, folded: rcp.folded,
        colsInCell: rcp.colsInCell, rowsInCell: rcp.rowsInCell,
        slotW: lockedCardW, slotH: lockedCardH, cardW: lockedCardW, cardH: lockedCardH,
        canWf: lockedCanWf, compactMode: lockedCompact, maxCardLines: lockedMaxLines,
        mktU: rcp.mktU,
      };
    }));

    return {
      pageNo: si + 1,
      totalPages: slideSpecs.length,
      colStart: sp.pg.start,
      cols: pageCols,
      rows: pageRows,
      vSplit: sp.vSplit,
      density,
      slideWIn: SLIDE_W_IN, slideHIn: SLIDE_H_IN, canvasScale: 1,
      lockedCardW, lockedCardH,
      sgs, hasSuper, superH, colHeadH, gridTop, bodyTop, bodyBottom,
      rowH: avgRowH, minPopRowH, rowHs, rowYs,
      leftX, totalW, yColW, gridW, colWs, colXs,
      titleY, titleH, titleFs, topRuleY, footY, pad, gapX, gapY,
      cellPlans,
      overflowCards: pageOverflowCards,
      hiddenWfCards: pageHiddenWf,
    };
  });

  const maxDensity = LINEUP_DENSITY_TIERS[maxTierIdx] || 'normal';
  const adaptiveNotes = [];
  if(maxDensity === 'compact') adaptiveNotes.push('紧凑版面');
  else if(maxDensity === 'dense') adaptiveNotes.push('高密版面');
  else if(maxDensity === 'ultra') adaptiveNotes.push('超密单页');
  if(usedWeightedRows) adaptiveNotes.push('弹性行高');
  if(compactedCards > 0) adaptiveNotes.push('指标同行');
  if(hiddenWfCards > 0) adaptiveNotes.push('窄槽省线框');

  const bandInfo = LU && LU.normBandInfo ? LU.normBandInfo((opt && opt.bandInfo) || (matrix && matrix.bandInfo)) : null;
  return {
    prefs, fitMode, density: maxDensity,
    slideWIn: SLIDE_W_IN, slideHIn: SLIDE_H_IN, canvasScale: 1,
    adaptedToSingle: fitMode === 'single' && pages.length === 1 && (cols.length > 8 || rows.length > 6 || maxTierIdx > 0),
    adaptiveNotes,
    emptyRowsMode, multiBrand, showBrand,
    bandInfo,
    colAxis: (matrix && matrix.colAxis) || (matrix && matrix.axisMode) || 'fb_segg',
    subColAxis: (matrix && matrix.subColAxis) || '',
    rowAxis: (matrix && matrix.rowAxis) || 'price',
    colAxisLabel: (matrix && matrix.colAxisLabel) || '分类',
    subColAxisLabel: (matrix && matrix.subColAxisLabel) || '',
    rowAxisLabel: (matrix && matrix.rowAxisLabel) || '价格档',
    totalScopeU: (matrix && matrix.totalScopeU) || 0,
    totalScopeE: (matrix && matrix.totalScopeE) || 0,
    maxBandShareU: (matrix && matrix.maxBandShareU) || 0,
    maxBandShareE: (matrix && matrix.maxBandShareE) || 0,
    focusLabel: (matrix && matrix.focusLabel) || '',
    totalPages: pages.length, colPageCount, totalCards, compactedCards,
    overflowCells, overflowCards, hiddenWfCards, twoRowCells,
    pages,
  };
}

function buildLineupSlideRenderers(mediaList, matrix, opt, appVer){
  const LU = getLineupMod();
  const cols = (matrix && matrix.cols) || [];
  const rows = (matrix && matrix.rows) || [];
  const titleBase = (opt && opt.title) || '产品阵容与竞品对阵';
  const metaRightTop = [opt && opt.period, opt && opt.market].filter(Boolean).join(' · ') || 'GfK 零售监测';
  const metaRightSub = `${cols.length} 列 · ${(matrix && matrix.seriesCount) || 0} 个系列（含 ${(matrix && matrix.memberCount) || 0} 款型号）`;
  const insightLine = cleanMarkdownLines(opt && opt.insight).join('；');
  const scopeNote = insightLine
    ? `解读：${truncateVisual(insightLine, 92)}  |  口径：${(opt && opt.scope) || '当前筛选范围'}`
    : `口径：${(opt && opt.scope) || '当前筛选范围'} · 系列以斜杠缩写同平台后缀，销量/销额为成员合计，均价为加权均价`;

  const plan = (opt && opt._plan) || planLineupSlides(matrix, opt);
  if(!plan.pages.length){
    return [(pageNo, totalPages) => {
      const sb = makeSlideBuilder(mediaList);
      addChrome(sb, {title: titleBase, subtitle: metaRightTop, footerLeft: scopeNote, footerRight: `AnyD v${appVer} · ${pageNo} / ${totalPages}`});
      sb.addRect('EmptyMsg', {
        x: inEmu(1.5), y: inEmu(2.8), w: inEmu(10.33), h: inEmu(1.6),
        fill: null, stroke: PALETTE.border, strokeW: 0.75, round: true, adj: 4000, valign: 'ctr',
        paragraphs: [{text: '当前对阵阵容暂无型号，请先在工作台「对阵」页添加或一键初选型号后再导出。', size: 14, color: PALETTE.tableInk, align: 'ctr'}],
      });
      return sb.render();
    }];
  }

  const {prefs, showBrand, multiBrand} = plan;

  return plan.pages.map((pg, si) => (pageNo, totalPages) => {
    const sb = makeSlideBuilder(mediaList);
    const {cols: pageCols, rows: pageRows, sgs, hasSuper, superH, colHeadH, gridTop, bodyTop, bodyBottom, leftX, yColW, colWs, colXs, cellPlans} = pg;
    const sc = pg.canvasScale != null && pg.canvasScale > 0 ? pg.canvasScale : 1;
    const slideHIn = pg.slideHIn || SLIDE_H_IN;
    const minCardFs = sc < 1 ? Math.max(1.5, +(3.0 * sc).toFixed(2)) : 3.0;
    const totalW = pg.totalW || 12.85;
    const titleY = pg.titleY != null ? pg.titleY : 0.11;
    const titleH = pg.titleH != null ? pg.titleH : 0.46;
    const titleFs = pg.titleFs || 15.5;
    const topRuleY = pg.topRuleY != null ? pg.topRuleY : 0.60;
    const footY = pg.footY != null ? pg.footY : 7.14;
    const pad = pg.pad != null ? pg.pad : 0.032;
    const gapX = pg.gapX != null ? pg.gapX : 0.032;
    const gapY = pg.gapY != null ? pg.gapY : 0.028;
    const density = pg.density || 'normal';
    const rowHs = pg.rowHs && pg.rowHs.length === pageRows.length ? pg.rowHs : pageRows.map(() => pg.rowH);
    const rowYs = pg.rowYs && pg.rowYs.length === pageRows.length ? pg.rowYs : pageRows.map((_, i) => bodyTop + i * pg.rowH);
    const pageTitle = plan.pages.length > 1 ? `${titleBase}（${si + 1}/${plan.pages.length}）` : titleBase;
    const bandRangeNote = pg.vSplit && pageRows.length > 1
      ? `${pageRows[0].band.label} ～ ${pageRows[pageRows.length - 1].band.label} · `
      : '';
    const rightSub = bandRangeNote + metaRightSub;

    // 顶部标题区（随版面密度与等比画布缩放自适应）
    const titleW = Math.min(totalW * 0.64, Math.max(8.4 * sc, totalW * 0.58));
    const metaX = leftX + titleW + 0.08 * sc;
    const metaW = Math.max(1.6 * sc, leftX + totalW - metaX);
    const metaTopFs = Math.max(2.5, +((density === 'ultra' ? 7.2 : density === 'dense' ? 7.8 : 8.5) * sc).toFixed(2));
    const metaSubFs = Math.max(2.2, +((density === 'ultra' ? 6.4 : density === 'dense' ? 6.9 : 7.5) * sc).toFixed(2));
    sb.addRect('LuTitle', {
      x: inEmu(leftX), y: inEmu(titleY), w: inEmu(titleW), h: inEmu(titleH),
      padX: 0.02 * sc, padY: 0.01 * sc, valign: 'ctr',
      paragraphs: [{text: truncateVisual(pageTitle, 58), size: titleFs, bold: true, color: PALETTE.ink}],
    });
    sb.addRect('LuMeta', {
      x: inEmu(metaX), y: inEmu(Math.max(0.02 * sc, titleY - 0.01 * sc)), w: inEmu(metaW), h: inEmu(titleH + 0.02 * sc),
      padX: 0.02 * sc, padY: 0.005 * sc, valign: 'ctr',
      paragraphs: [
        {text: truncateVisual(metaRightTop, 46), size: metaTopFs, bold: true, color: PALETTE.tableInk, align: 'r', spaceAfter: density === 'ultra' ? 0 : 1},
        {text: truncateVisual(rightSub, 56), size: metaSubFs, color: PALETTE.muted, align: 'r'},
      ],
    });
    sb.addRect('LuTopRule', {
      x: inEmu(leftX), y: inEmu(topRuleY), w: inEmu(totalW), h: inEmu(Math.max(0.008, 0.018 * sc)),
      fill: PALETTE.gradDark,
    });

    // 左上角纵轴标题格
    const effYColW = yColW / sc;
    const effHeadH = (superH + colHeadH) / sc;
    const cornerTitle = plan.rowAxisLabel || '价格档';
    const cornerSub = LU && LU.bandInfoSubtitle ? LU.bandInfoSubtitle(plan.bandInfo, plan.rowAxis) : '均价 · 大盘权重';
    const cornerPars = [{text: truncateVisual(cornerTitle, effYColW < 0.78 ? 8 : 10), size: Math.max(2.2, +((effYColW < 0.78 ? 6.8 : 8.0) * sc).toFixed(2)), bold: true, color: PALETTE.ink, align: 'ctr'}];
    if(effHeadH >= 0.42){
      cornerPars.push({text: truncateVisual(cornerSub, effYColW < 0.78 ? 10 : 14), size: Math.max(1.8, +((effYColW < 0.78 ? 5.2 : 6.2) * sc).toFixed(2)), color: PALETTE.muted, align: 'ctr'});
    }
    sb.addRect('LuCorner', {
      x: inEmu(leftX), y: inEmu(gridTop), w: inEmu(yColW), h: inEmu(superH + colHeadH),
      fill: null, stroke: 'CBD5E1', strokeW: Math.max(0.25, 0.5 * sc), padX: 0.02 * sc, padY: 0.01 * sc, valign: 'ctr',
      paragraphs: cornerPars,
    });

    // 双层一级分组条（FS/BI 沿用蓝紫；3D 多分组采用柔和四色交替 + 分组体量占比 + 组边界分隔线）
    const SG_PALETTE = [
      ['E9F1FB', '015AAA'],
      ['E6F4F1', '0F766E'],
      ['EFEBF9', '4F4698'],
      ['FEF3C7', 'B45309'],
    ];
    if(hasSuper){
      let cursor = 0;
      const sgFs = Math.max(2.2, +((density === 'ultra' ? 7.2 : density === 'dense' ? 7.8 : 8.6) * sc).toFixed(2));
      sgs.forEach((g, gi) => {
        let spanW = 0;
        for(let k = 0; k < g.span; k++) spanW += colWs[cursor + k] || 0;
        const gx = colXs[cursor];
        let bg, fg;
        if(g.label === '自由式'){ bg = 'E9F1FB'; fg = '015AAA'; }
        else if(g.label === '嵌入式'){ bg = 'EFEBF9'; fg = '4F4698'; }
        else if(plan.subColAxis){ [bg, fg] = SG_PALETTE[(g.toneIdx != null ? g.toneIdx : gi) % SG_PALETTE.length]; }
        else { bg = 'F1F5F9'; fg = '334155'; }
        const sgText = (plan.subColAxis && g.shareU > 0.004 && (spanW / sc) >= 1.45)
          ? `${g.label || '其他'} · ${(g.shareU * 100).toFixed(0)}%`
          : (g.label || '其他');
        sb.addRect(`LuSuper_${gi}`, {
          x: inEmu(gx), y: inEmu(gridTop),
          w: inEmu(spanW), h: inEmu(superH),
          fill: null, stroke: 'CBD5E1', strokeW: Math.max(0.25, 0.5 * sc), padX: 0.03 * sc, padY: 0.005 * sc, valign: 'ctr',
          paragraphs: [{text: truncateVisual(sgText, Math.max(6, Math.floor((spanW / sc) * 9))), size: sgFs, bold: true, color: fg, align: 'ctr'}],
        });
        if(gi > 0 && plan.subColAxis){
          sb.addRect(`LuGroupDiv_${gi}`, {
            x: inEmu(gx - 0.009 * sc), y: inEmu(gridTop),
            w: inEmu(Math.max(0.008, 0.018 * sc)), h: inEmu(bodyBottom - gridTop),
            fill: '94A3B8',
          });
        }
        cursor += g.span;
      });
    }

    // 列标题（明确标清占盘/占选份额与展出覆盖率，窄列自动简写，防止歧义和换行溢出）
    const effColHeadH = colHeadH / sc;
    pageCols.forEach((c, ci) => {
      const cx = colXs[ci], cw = colWs[ci];
      const effCw = cw / sc;
      const covPct = Math.max(0, Math.min(100, (c.coverageU || 0) * 100));
      const sharePct = Math.max(0, Math.min(100, (c.shareU || 0) * 100));
      const isPickedDenom = !!(matrix && matrix.pickDenomMode === 'picked' && matrix.hasAxisPicks);
      const slimCol = effCw < 1.05;
      const shareTag = isPickedDenom ? '占选' : '占盘';
      const shareShort = isPickedDenom ? '选' : '份';
      const covTxt = (LU && LU.formatColStatLabel)
        ? LU.formatColStatLabel(c, matrix, {mode: 'export', colWidthIn: effCw})
        : (effCw >= 1.32
            ? `${fmtCompactUnits(c.totalU)} · ${shareTag}${sharePct.toFixed(0)}% · 覆${covPct.toFixed(0)}%`
            : (effCw >= 0.98
                ? `${fmtCompactUnits(c.totalU)}·${shareShort}${Math.round(sharePct)}%·覆${Math.round(covPct)}%`
                : `${fmtCompactUnits(c.totalU)}·覆${Math.round(covPct)}%`));
      const lblFs = Math.max(2.2, +((effCw < 0.85 ? 6.6 : effCw < 1.10 ? 7.2 : effCw < 1.45 ? 8.0 : 8.8) * sc).toFixed(2));
      const statFs = Math.max(1.8, +((effCw < 0.85 ? 5.1 : effCw < 1.10 ? 5.6 : effCw < 1.45 ? 6.2 : 6.8) * sc).toFixed(2));
      const maxLblCh = Math.max(6, Math.floor((cw - 0.06 * sc) * 72 / (lblFs * 0.65)));
      sb.addRect(`LuCol_${ci}`, {
        x: inEmu(cx), y: inEmu(gridTop + superH), w: inEmu(cw), h: inEmu(colHeadH),
        fill: null, stroke: 'CBD5E1', strokeW: Math.max(0.25, 0.5 * sc), padX: 0.025 * sc, padY: 0.015 * sc, valign: 't',
        paragraphs: [
          {text: truncateVisual(c.label, maxLblCh), size: lblFs, bold: true, color: PALETTE.ink, align: 'ctr', spaceAfter: slimCol ? 0 : 1},
          {text: truncateVisual(covTxt, Math.max(8, Math.floor((cw - 0.04 * sc) * 72 / (statFs * 0.56)))), size: statFs, color: PALETTE.muted, align: 'ctr'},
        ],
      });
      const barPad = Math.min(0.14 * sc, cw * 0.11);
      const barW = Math.max(0.08 * sc, cw - barPad * 2);
      const barH = Math.max(0.01, (effColHeadH < 0.36 ? 0.024 : 0.032) * sc);
      const barY = gridTop + superH + colHeadH - (effColHeadH < 0.36 ? 0.052 : 0.075) * sc;
      sb.addRect(`LuBarBg_${ci}`, {
        x: inEmu(cx + barPad), y: inEmu(barY), w: inEmu(barW), h: inEmu(barH),
        fill: 'E2E8F0', round: true, adj: 50000,
      });
      if(covPct > 0.5){
        sb.addRect(`LuBarFg_${ci}`, {
          x: inEmu(cx + barPad), y: inEmu(barY), w: inEmu(Math.max(0.015, barW * covPct / 100)), h: inEmu(barH),
          fill: PALETTE.titleBlue, round: true, adj: 50000,
        });
      }
    });

    // 价位行与原生组合语义色卡片（使用弹性行高 rowHs / rowYs）
    pageRows.forEach((row, ri) => {
      const ry = rowYs[ri];
      const rhCur = rowHs[ri];
      const effRh = rhCur / sc;

      const rh = LU && LU.buildRowHeaderLines ? LU.buildRowHeaderLines(row, plan, plan.bandInfo) : null;
      const maxInfoLines = effRh >= 0.72 ? 3 : effRh >= 0.52 ? 2 : effRh >= 0.36 ? 1 : 0;
      const rhLines = rh ? rh.lines.slice(0, maxInfoLines) : [];
      const hasBandInfo = rhLines.length > 0 || !!(rh && rh.showBar && effRh >= 0.40);
      const bandLblFs = Math.max(1.8, +((effRh < 0.28 ? 4.4 : effRh < 0.34 ? 5.2 : effRh < 0.52 ? 6.2 : effYColW < 0.80 ? 6.8 : 7.6) * sc).toFixed(2));
      const bandSubFs = Math.max(1.6, +((effRh < 0.36 ? 3.6 : effRh < 0.46 ? 4.4 : effRh < 0.58 ? 5.2 : 6.0) * sc).toFixed(2));
      const bandMaxCh = Math.max(8, Math.floor((yColW - 0.04 * sc) * 72 / (bandLblFs * 0.56)));
      const bandPars = [{
        text: truncateVisual(row.band.label, bandMaxCh),
        size: bandLblFs,
        bold: true,
        color: row.isEmpty ? PALETTE.muted : PALETTE.ink,
        align: 'ctr',
        spaceAfter: rhLines.length && effRh >= 0.46 ? 1 : 0,
      }];
      rhLines.forEach(ln => {
        bandPars.push({
          text: truncateVisual(ln.text, Math.max(8, Math.floor((yColW - 0.04 * sc) * 72 / (bandSubFs * 0.54)))),
          size: bandSubFs,
          bold: !!ln.bold,
          color: ln.colorHex || PALETTE.muted,
          align: 'ctr',
        });
      });
      sb.addRect(`LuBand_${ri}`, {
        x: inEmu(leftX), y: inEmu(ry), w: inEmu(yColW), h: inEmu(rhCur),
        fill: null, stroke: 'CBD5E1', strokeW: Math.max(0.25, 0.5 * sc), padX: 0.02 * sc, padY: 0.01 * sc, valign: hasBandInfo ? 't' : 'ctr',
        paragraphs: bandPars,
      });
      if(rh && rh.showBar && effRh >= 0.40){
        const bPad = Math.min(0.06 * sc, yColW * 0.08);
        const bW = Math.max(0.08 * sc, yColW - bPad * 2);
        const bH = Math.max(0.01, (effRh < 0.48 ? 0.024 : 0.032) * sc);
        const bY = ry + rhCur - (effRh < 0.48 ? 0.05 : 0.072) * sc;
        const rel = rh.barRel || 0;
        sb.addRect(`LuBandBarBg_${ri}`, {
          x: inEmu(leftX + bPad), y: inEmu(bY), w: inEmu(bW), h: inEmu(bH),
          fill: 'E2E8F0', round: true, adj: 50000,
        });
        if(rel > 0.01){
          const mW = Math.max(0.015, bW * rel);
          sb.addRect(`LuBandBarM_${ri}`, {
            x: inEmu(leftX + bPad), y: inEmu(bY), w: inEmu(mW), h: inEmu(bH),
            fill: rh.isKey ? '60A5FA' : '93C5FD', round: true, adj: 50000,
          });
          if(plan.focusLabel && rh.barFocusRatio > 0.01){
            const fW = Math.max(0.01, mW * Math.max(0, Math.min(1, rh.barFocusRatio)));
            sb.addRect(`LuBandBarF_${ri}`, {
              x: inEmu(leftX + bPad), y: inEmu(bY), w: inEmu(fW), h: inEmu(bH),
              fill: PALETTE.titleBlue, round: true, adj: 50000,
            });
          }
        }
      }

      pageCols.forEach((c, ci) => {
        const cx = colXs[ci], cw = colWs[ci];
        const cp = cellPlans[ri][ci];
        const oppOn = prefs.showOppGaps && !cp.cards.length && cp.mktU > 0;
        sb.addRect(`LuCell_${ri}_${ci}`, {
          x: inEmu(cx), y: inEmu(ry), w: inEmu(cw), h: inEmu(rhCur),
          fill: null, stroke: oppOn ? 'F59E0B' : PALETTE.line, strokeW: Math.max(0.2, (oppOn ? 0.6 : 0.4) * sc),
          strokeDash: oppOn ? 'sysDot' : null,
          padX: 0.02 * sc, padY: 0.01 * sc, valign: 'ctr',
          paragraphs: oppOn ? (effRh < 0.34 ? [
            {text: `机会 ${LU ? LU.formatUnitsShort(cp.mktU) : fmtCompactUnits(cp.mktU)}`, size: Math.max(1.8, +(5.6 * sc).toFixed(2)), bold: true, color: 'B45309', align: 'ctr'},
          ] : [
            {text: '机会带', size: Math.max(2.0, +(6.4 * sc).toFixed(2)), bold: true, color: 'B45309', align: 'ctr'},
            {text: `大盘 ${LU ? LU.formatUnitsShort(cp.mktU) : fmtCompactUnits(cp.mktU)}`, size: Math.max(1.8, +(5.8 * sc).toFixed(2)), color: '92400E', align: 'ctr'},
          ]) : undefined,
        });
        if(!cp.cards.length) return;

        // 使用本页锁定的统一卡片尺寸 (slotW × slotH)，并在单元格内居中排布，防止产品少的卡片被拉伸
        const {visible, folded, colsInCell, rowsInCell, slotW, slotH} = cp;
        const cardH = slotH;
        const effSlotW = slotW / sc, effCardH = cardH / sc;
        const blockW = colsInCell * slotW + Math.max(0, colsInCell - 1) * gapX;
        const blockH = rowsInCell * cardH + Math.max(0, rowsInCell - 1) * gapY;
        const startX = cx + pad + Math.max(0, (cw - pad * 2 - blockW) / 2);
        const startY = ry + pad + Math.max(0, (rhCur - pad * 2 - blockH) / 2);

        visible.forEach((card, ki) => {
          const gridC = ki % colsInCell;
          const gridR = Math.floor(ki / colsInCell);
          const sx = startX + gridC * (slotW + gapX);
          const sy = startY + gridR * (cardH + gapY);
          const rawLines = LU ? LU.buildCardLines(card, prefs) : [{id: 'model', text: card.displayName, hex: PALETTE.ink, bold: true}];
          const badgeShort = card.badge === '量额双首' ? '★双首' : card.badge === '销量第1' ? '★量#1' : card.badge === '销额第1' ? '★额#1' : '';
          const badgeFull = card.badge === '量额双首' ? '★量额双首' : card.badge === '销量第1' ? '★量#1' : card.badge === '销额第1' ? '★额#1' : '';
          const badgeTxt = effSlotW < 1.05 ? badgeShort : badgeFull;
          const isBuiltIn = String(card.fb || '').toUpperCase() === 'BI' || !!(card.wireframe && card.wireframe.builtIn);
          const hasTopMeta = showBrand || !!badgeTxt;
          const maxBodyRows = Math.max(2, (cp.maxCardLines || rawLines.length + (hasTopMeta ? 1 : 0)) - (hasTopMeta ? 1 : 0));
          const visualRows = LU && LU.compactCardLines
            ? LU.compactCardLines(rawLines, {compact: !!cp.compactMode, maxLines: maxBodyRows, slotW: effSlotW})
            : rawLines.map(ln => ({parts: [ln], isModel: ln.id === 'model'}));
          const totalLines = visualRows.length + (hasTopMeta ? 1 : 0);

          const bClr = brandHex(card.brand);
          const isFocusCard = !!(prefs.focusHighlight && multiBrand && card.isFocus);
          const vm = prefs.visualMode || (prefs.wireframe ? 'photo_wf' : 'none');
          const allowPhoto = vm === 'photo_wf' || vm === 'photo';
          const allowWf = vm === 'photo_wf' || vm === 'wf';
          const hasPhoto = allowPhoto && !!decodeDataUrl(card.image);
          const hasWf = !hasPhoto && allowWf;
          const visualW = hasPhoto
            ? Math.min((prefs.photoSize === 'lg' ? 0.68 : 0.58) * sc, Math.min(slotW * 0.38, Math.max(0.04 * sc, slotW * (prefs.photoSize === 'lg' ? 0.34 : 0.29))))
            : (hasWf ? Math.min(0.54 * sc, Math.min(slotW * 0.34, Math.max(0.04 * sc, slotW * 0.27))) : 0);
          const cornerAdj = Math.max(1500, Math.min(6000, Math.round((0.045 * sc / Math.max(0.08, Math.min(slotW, cardH))) * 100000)));

          // 原生 OOXML 组合对象 (<p:grpSp>)：极简透明卡片，仅保留图片/线框与文本框
          sb.addGroup(`LuCardGrp_${ri}_${ci}_${ki}`, {
            x: inEmu(sx), y: inEmu(sy), w: inEmu(slotW), h: inEmu(cardH),
          }, g => {
            const imgOffX = 0.006 * sc;
            if(hasPhoto){
              const wfSpec = card.wireframe || (LU ? LU.buildWireframeSpec(card) : null);
              const slotBx = sx + imgOffX, slotBy = sy + 0.008 * sc;
              const slotBw = Math.max(0.02, visualW - 0.014 * sc), slotBh = Math.max(0.03, cardH - 0.016 * sc);
              const wfBox = (LU && LU.computeWireframeBox && wfSpec)
                ? LU.computeWireframeBox(wfSpec, slotBx, slotBy, slotBw, slotBh, !!prefs.wfTrueScale)
                : {fx: slotBx, fy: slotBy, fw: slotBw, fh: slotBh, floorY: slotBy + slotBh};
              g.addImage(`LuImg_${ri}_${ci}_${ki}`, card.image, {
                x: inEmu(wfBox.fx), y: inEmu(wfBox.fy), w: inEmu(Math.max(0.02, wfBox.fw)), h: inEmu(Math.max(0.02, wfBox.fh)),
                valign: prefs.wfTrueScale ? 'b' : 'ctr',
                dedup: true,
              });
            }else if(hasWf){
              const wfSpec = card.wireframe || (LU ? LU.buildWireframeSpec(card) : null);
              drawWireframePpt(g, `LuWf_${ri}_${ci}_${ki}`, wfSpec, sx + imgOffX, sy + 0.008 * sc, Math.max(0.02, visualW - 0.014 * sc), Math.max(0.03, cardH - 0.016 * sc), !!prefs.wfTrueScale);
            }

            const tx = sx + imgOffX + 0.006 * sc + visualW;
            const tw = Math.max(0.06, slotW - (imgOffX + 0.014 * sc) - visualW);

            const availPt = Math.max(6, (cardH - 0.02 * sc) * 72);
            const pitchPt = availPt / Math.max(1, totalLines);
            const maxBodyByW = (effSlotW >= 1.55 ? 9.2 : effSlotW >= 1.05 ? 7.8 : effSlotW >= 0.82 ? 6.6 : 5.8) * sc;
            const bodyFs = Math.max(minCardFs, Math.min(maxBodyByW, +(pitchPt / 1.16).toFixed(2)));
            const smallFs = Math.max(minCardFs, +(bodyFs * 0.89).toFixed(2));
            const maxModelFs = Math.max(minCardFs + 0.2, Math.min(maxBodyByW + 0.8 * sc, +(bodyFs * 1.08).toFixed(2)));

            const paras = [];
            if(hasTopMeta){
              const topW = tw;
              const topFs = Math.max(minCardFs, +(bodyFs * 0.85).toFixed(2));
              const maxTopVis = Math.max(6, Math.floor((topW - 0.012 * sc) * 72 / (topFs * 0.64)));
              const runs = [];
              if(showBrand) runs.push({text: truncateVisual(card.brand || '', Math.max(5, maxTopVis - (badgeTxt ? 6 : 0))), size: topFs, bold: true, color: bClr});
              if(badgeTxt) runs.push({text: (showBrand ? ' ' : '') + badgeTxt, size: topFs, bold: true, color: PALETTE.warn});
              paras.push({lineHeight: 1.05, runs});
            }

            const dltHex = dir => dir === 'up' ? '15803D' : dir === 'down' ? 'DC2626' : dir === 'new' ? '2563EB' : PALETTE.muted;
            for(const vRow of visualRows){
              if(vRow.parts.length === 1){
                const ln = vRow.parts[0];
                if(ln.id === 'model'){
                  const mW = tw;
                  const mFs = fitSingleLineSize(ln.text, mW, maxModelFs, minCardFs, true);
                  const maxVis = Math.max(8, Math.floor((mW - 0.012 * sc) * 72 / (mFs * 0.62)));
                  paras.push({
                    text: truncateVisual(ln.text, maxVis),
                    size: mFs, bold: true, color: ln.hex || PALETTE.ink, lineHeight: 1.08,
                  });
                }else if(ln.delta){
                  const fs = ln.small ? smallFs : bodyFs;
                  const fullTxt = `${ln.text} (${ln.delta})`;
                  const fitFs = fitSingleLineSize(fullTxt, tw, fs, minCardFs, !!ln.bold);
                  const dFs = Math.max(minCardFs, +(fitFs * 0.88).toFixed(2));
                  paras.push({
                    lineHeight: 1.06,
                    runs: [
                      {text: ln.text, size: fitFs, bold: !!ln.bold, color: ln.hex || PALETTE.ink2},
                      {text: ` (${ln.delta})`, size: dFs, bold: true, color: dltHex(ln.deltaDir)},
                    ],
                  });
                }else{
                  const fs = ln.small ? smallFs : bodyFs;
                  const fitFs = fitSingleLineSize(ln.text, tw, fs, minCardFs, !!ln.bold);
                  const maxVis = Math.max(10, Math.floor((tw - 0.012 * sc) * 72 / (fitFs * 0.54)));
                  paras.push({
                    text: truncateVisual(ln.text, maxVis),
                    size: fitFs, bold: !!ln.bold, color: ln.hex || PALETTE.ink2, lineHeight: 1.06,
                  });
                }
              }else{
                // 同行合并双指标：独立语义色 run + 自动适配字号，保证单页高密不丢信息
                const fullJoined = vRow.parts.map(p => p.text + (p.delta ? ` (${p.delta})` : '')).join(' · ');
                const baseFs = vRow.parts.some(p => p.small) ? smallFs : bodyFs;
                const fitFs = fitSingleLineSize(fullJoined, tw, baseFs, minCardFs, false);
                const dFs = Math.max(minCardFs, +(fitFs * 0.88).toFixed(2));
                const runs = [];
                vRow.parts.forEach((p, pi) => {
                  if(pi > 0) runs.push({text: ' · ', size: fitFs, bold: false, color: PALETTE.muted});
                  runs.push({text: p.text, size: fitFs, bold: !!p.bold, color: p.hex || PALETTE.ink2});
                  if(p.delta) runs.push({text: `(${p.delta})`, size: dFs, bold: true, color: dltHex(p.deltaDir)});
                });
                paras.push({lineHeight: 1.05, runs});
              }
            }

            g.addRect(`LuTxt_${ri}_${ci}_${ki}`, {
              x: inEmu(tx), y: inEmu(sy + 0.008 * sc), w: inEmu(tw), h: inEmu(Math.max(0.04, cardH - 0.016 * sc)),
              padX: 0.005 * sc, padY: 0.005 * sc, valign: 'ctr', paragraphs: paras,
            });
          });
        });

        if(folded.length){
          const fIdx = visible.length;
          const gridC = fIdx % colsInCell;
          const gridR = Math.floor(fIdx / colsInCell);
          const ox = startX + gridC * (slotW + gapX);
          const oy = startY + gridR * (cardH + gapY);
          const maxBriefs = effCardH >= 0.66 ? 3 : effCardH >= 0.44 ? 2 : effCardH >= 0.28 ? 1 : 0;
          const maxVis = Math.max(8, Math.floor((slotW - 0.04 * sc) * 72 / minCardFs));
          const moreParas = [
            {text: `+${folded.length} 系列`, size: Math.max(minCardFs, +((effCardH < 0.28 ? 3.8 : effCardH < 0.34 ? 4.8 : 6.4) * sc).toFixed(2)), bold: true, color: PALETTE.titleBlue, align: 'ctr', spaceAfter: maxBriefs ? 1 : 0},
            ...folded.slice(0, maxBriefs).map(fc => ({
              text: truncateVisual(`${fc.displayName}${Number.isFinite(fc.asp) ? ' €' + Math.round(fc.asp) : ''}`, maxVis),
              size: Math.max(minCardFs, +((effCardH < 0.34 ? 3.2 : 4.4) * sc).toFixed(2)), color: PALETTE.tableInk, align: 'ctr', lineHeight: 1.05,
            })),
          ];
          sb.addRect(`LuMore_${ri}_${ci}`, {
            x: inEmu(ox), y: inEmu(oy), w: inEmu(slotW), h: inEmu(cardH),
            fill: null, stroke: '93C5FD', strokeW: Math.max(0.25, 0.5 * sc), strokeDash: 'sysDot', round: true, adj: 6000,
            padX: 0.015 * sc, padY: 0.008 * sc, valign: 'ctr',
            paragraphs: moreParas,
          });
        }
      });
    });

    // 底部说明条
    const footFs = Math.max(2.2, +((density === 'ultra' ? 6.4 : density === 'dense' ? 6.9 : 7.5) * sc).toFixed(2));
    const footH = Math.max(0.10, slideHIn - 0.04 * sc - footY);
    const footRW = Math.min(totalW * 0.35, 2.25 * sc);
    const footLW = Math.max(2.0 * sc, totalW - footRW - 0.12 * sc);
    sb.addRect('LuFootL', {
      x: inEmu(leftX), y: inEmu(footY), w: inEmu(footLW), h: inEmu(footH),
      padX: 0.02 * sc, padY: 0.005 * sc, valign: 'ctr',
      paragraphs: [{text: truncateVisual(scopeNote, 136), size: footFs, color: PALETTE.muted}],
    });
    sb.addRect('LuFootR', {
      x: inEmu(leftX + totalW - footRW), y: inEmu(footY), w: inEmu(footRW), h: inEmu(footH),
      padX: 0.02 * sc, padY: 0.005 * sc, valign: 'ctr',
      paragraphs: [{text: `AnyD v${appVer} · ${pageNo} / ${totalPages}`, size: footFs, color: PALETTE.muted, align: 'r'}],
    });

    return sb.render();
  });
}

/* ============================== 参数 PK 表 → 原生 PPTX（适配标准 16:9 与大画布） ============================== */
function buildPkSlideRenderers(mediaList, pk, opt, appVer){
  if(!pk || !Array.isArray(pk.cards) || pk.cards.length < 2 || !Array.isArray(pk.rows) || !pk.rows.length) return [];
  const slideWIn = (opt && opt.slideWIn > 0) ? opt.slideWIn : SLIDE_W_IN;
  const slideHIn = (opt && opt.slideHIn > 0) ? opt.slideHIn : SLIDE_H_IN;
  const contentW = Math.abs(slideWIn - SLIDE_W_IN) < 0.01 ? 12.63 : Math.max(8.0, +(slideWIn - 0.70).toFixed(4));
  const titleBase = (opt && opt.title) || '核心型号参数 PK';
  const ref = pk.cards[0];
  const subBase = [opt && opt.period, opt && opt.market, `基准机：${ref.brand} ${ref.displayName} · 共对比 ${pk.cards.length} 个系列`].filter(Boolean).join('  ·  ');
  const footerLeft = `口径：${(opt && opt.scope) || '当前筛选范围'}`;

  const header = ['对比维度', ...pk.cards.map((c, i) => truncateVisual(`${c.brand} ${c.displayName}${i === 0 ? ' (基准)' : ''}`, 24))];
  const flatRows = [];
  let lastGrp = '';
  for(const r of pk.rows){
    if(r.group && r.group !== lastGrp){
      lastGrp = r.group;
      flatRows.push([`【${r.group}】`, ...pk.cards.map(() => '')]);
    }
    flatRows.push([r.label, ...(r.vals || []).slice(0, pk.cards.length).map(v => truncateVisual(String(v == null ? '—' : v), 26))]);
  }

  const pageSize = Math.max(12, Math.floor((slideHIn - 2.3) / 0.44));
  const chunks = [];
  for(let i = 0; i < flatRows.length; i += pageSize) chunks.push(flatRows.slice(i, i + pageSize));

  return chunks.map((chunk, ci) => (pageNo, totalPages) => {
    const sb = makeSlideBuilder(mediaList);
    const pageTitle = chunks.length > 1 ? `${titleBase}（${ci + 1}/${chunks.length}）` : titleBase;
    addChrome(sb, {title: pageTitle, subtitle: subBase, footerLeft, footerRight: `AnyD v${appVer} · ${pageNo} / ${totalPages}`, slideWIn, slideHIn});

    let topY = 1.30;
    if(ci === 0 && opt && opt.insight){
      const brief = cleanMarkdownLines(opt.insight).join('；');
      if(brief){
        sb.addRect('PkInsight', {
          x: inEmu(0.35), y: inEmu(topY), w: inEmu(contentW), h: inEmu(0.50),
          fill: null, stroke: PALETTE.border, strokeW: 0.5,
          round: true, adj: 8000, padX: 0.14, padY: 0.05, valign: 'ctr',
          paragraphs: [{text: '解读：' + truncateVisual(brief, 130), size: 10.5, bold: true, color: PALETTE.titleBlue}],
        });
        topY += 0.62;
      }
    }

    const pageRows = [header, ...chunk];
    const tblW = inEmu(contentW);
    const firstW = inEmu(Math.min(2.6, Math.max(1.75, contentW * 0.15)));
    const eachW = Math.floor((tblW - firstW) / pk.cards.length);
    const colWidths = [firstW, ...pk.cards.map(() => eachW)];
    const rowHIn = Math.min(0.60, Math.max(0.32, (slideHIn - 0.62 - topY - 0.42) / Math.max(1, chunk.length)));
    const tblH = inEmu(0.40 + chunk.length * rowHIn);
    const leftCols = new Set(Array.from({length: header.length}, (_, i) => i));

    sb.addTable('PkTable', {
      x: inEmu(0.35), y: inEmu(topY), w: tblW, h: tblH,
      rows: pageRows, colWidths, headerH: 0.40, rowH: rowHIn,
      fontSize: pk.cards.length >= 6 ? 8.8 : 9.6, leftCols,
    });
    return sb.render();
  });
}

function buildLineupPptxBytes(matrix, opt){
  const appVer = (opt && opt.version) || (root.AnyDVersion && root.AnyDVersion.app) || '4.7.0';
  const mediaList = [];
  const plan = planLineupSlides(matrix || {}, opt || {});
  const slideWIn = plan.slideWIn || SLIDE_W_IN;
  const slideHIn = plan.slideHIn || SLIDE_H_IN;
  const rawSlides = buildLineupSlideRenderers(mediaList, matrix || {}, Object.assign({}, opt || {}, {_plan: plan}), appVer);
  if(opt && opt.pkTable){
    buildPkSlideRenderers(mediaList, opt.pkTable, {
      title: `${(opt && opt.title) || '产品阵容'} · 核心型号参数 PK`,
      period: opt.period, market: opt.market, scope: opt.scope,
      slideWIn, slideHIn,
    }, appVer).forEach(fn => rawSlides.push(fn));
  }
  const totalPages = rawSlides.length;
  const slides = rawSlides.map((fn, i) => fn(i + 1, totalPages));
  const title = (opt && opt.title) || '产品阵容与竞品对阵';
  const pkg = packagePptxSlides(slides, mediaList, title, appVer, {slideW: inEmu(slideWIn), slideH: inEmu(slideHIn)});
  pkg.canvasScale = plan.canvasScale != null ? plan.canvasScale : 1;
  return pkg;
}

function buildLineupPptxBlob(matrix, opt){
  const res = buildLineupPptxBytes(matrix, opt);
  return {blob: new Blob([res.bytes], {type: PPTX_MIME}), slides: res.slides, images: res.images, slideWIn: res.slideWIn, slideHIn: res.slideHIn, canvasScale: res.canvasScale};
}

/* ============================== 大盘分析故事板 → 原生 16:9 PPTX ============================== */
function buildOverviewPptxBytes(ov, opt){
  ov = ov || {};
  const appVer = ov.appVer || (opt && opt.version) || (root.AnyDVersion && root.AnyDVersion.app) || '4.18.0';
  const mediaList = [];
  const rawSlides = [];
  const titleBase = ov.title || '国家 / 区域大盘分析';
  const subBase = ov.subtitle || [ov.market, ov.period].filter(Boolean).join('  ·  ');
  const footerLeft = `AnyD 离线大盘分析 · ${ov.market || '全部区域'}${ov.period ? ' · ' + ov.period : ''}`;

  // Slide 1：左国家地图 + 右核心解读、备注、6 KPI 与结构亮点
  rawSlides.push((pageNo, totalPages) => {
    const sb = makeSlideBuilder(mediaList);
    addChrome(sb, {title: titleBase, subtitle: subBase, footerLeft, footerRight: `AnyD v${appVer} · ${pageNo} / ${totalPages}`});

    // 左：地图画布框（透明底）
    sb.addRect('OvMapFrame', {
      x: inEmu(0.35), y: inEmu(1.26), w: inEmu(6.18), h: inEmu(5.68),
      fill: null, stroke: PALETTE.border, strokeW: 0.75, round: true, adj: 3000,
    });
    if(ov.mapPng){
      sb.addImage('OvMapImg', ov.mapPng, {
        x: inEmu(0.45), y: inEmu(1.36), w: inEmu(5.98), h: inEmu(5.48),
      });
    }else{
      sb.addRect('OvMapEmpty', {
        x: inEmu(0.55), y: inEmu(3.60), w: inEmu(5.78), h: inEmu(0.80),
        valign: 'ctr', paragraphs: [{text: '（地图图像未生成）', size: 12, color: PALETTE.muted, align: 'ctr'}],
      });
    }

    // 右上：核心解读摘要 + 汇报备注
    const rx = 6.72, rw = 6.26;
    const narrParas = [{text: '核心解读摘要', size: 11, bold: true, color: PALETTE.titleBlue, spaceAfter: 4}];
    (ov.bullets || []).slice(0, 3).forEach(b => {
      narrParas.push({text: truncateVisual(b, 92), size: 9.6, color: PALETTE.ink, bullet: '•', lineHeight: 1.18, spaceAfter: 3});
    });
    if(ov.note && String(ov.note).trim()){
      narrParas.push({text: '汇报备注：' + truncateVisual(String(ov.note).trim().replace(/\s+/g, ' '), 84), size: 9.0, bold: true, color: '0F766E', spaceBefore: 3, lineHeight: 1.15});
    }
    sb.addRect('OvStoryBox', {
      x: inEmu(rx), y: inEmu(1.26), w: inEmu(rw), h: inEmu(2.42),
      fill: null, stroke: PALETTE.border, strokeW: 0.6, round: true, adj: 3500,
      padX: 0.14, padY: 0.10, valign: 't',
      paragraphs: narrParas,
    });

    // 右中：6 个核心 KPI 卡片 (2×3)
    const kpis = (ov.kpis || []).slice(0, 6);
    const gapX = 0.12, gapY = 0.12;
    const kw = (rw - gapX * 2) / 3, kh = 1.16;
    kpis.forEach((k, i) => {
      const colI = i % 3, rowI = Math.floor(i / 3);
      const kx = rx + colI * (kw + gapX), ky = 3.80 + rowI * (kh + gapY);
      const subClr = k.dir === 'up' ? PALETTE.up : k.dir === 'down' ? PALETTE.down : PALETTE.muted;
      const paras = [
        {text: truncateVisual(k.label || '', 22), size: 8.8, color: PALETTE.muted, spaceAfter: 2},
        {text: truncateVisual(k.val || '—', 20), size: 15.5, bold: true, color: PALETTE.ink, spaceAfter: 2},
        {text: truncateVisual(k.sub || '—', 26), size: 8.8, bold: true, color: subClr},
      ];
      if(k.extra) paras.push({text: truncateVisual(k.extra, 28), size: 8.0, color: PALETTE.muted, spaceBefore: 1});
      sb.addRect(`OvKpi_${i}`, {
        x: inEmu(kx), y: inEmu(ky), w: inEmu(kw), h: inEmu(kh),
        fill: null,
        stroke: k.focus ? PALETTE.titleBlue : PALETTE.border,
        strokeW: k.focus ? 1.0 : 0.6, round: true, adj: 4500,
        padX: 0.10, padY: 0.08, valign: 'ctr',
        paragraphs: paras,
      });
    });

    // 右下：品类与价位结构亮点条
    const chips = (ov.chips || []).map(c => `${c.k}：${c.v}`).join('   |   ');
    if(chips){
      sb.addRect('OvChips', {
        x: inEmu(rx), y: inEmu(6.26), w: inEmu(rw), h: inEmu(0.68),
        fill: null, stroke: PALETTE.border, strokeW: 0.6, round: true, adj: 4000,
        padX: 0.12, padY: 0.06, valign: 'ctr',
        paragraphs: [
          {text: '品类与价位结构亮点', size: 8.5, bold: true, color: PALETTE.muted, spaceAfter: 2},
          {text: truncateVisual(chips, 96), size: 9.2, bold: true, color: PALETTE.ink},
        ],
      });
    }
    return sb.render();
  });

  // Slide 2+：诊断图 + 已插入分析图（每页 2×2，若本页 ≤2 张则单排大图）
  const charts = (ov.charts || []).filter(c => c && c.dataUrl);
  const chunks = [];
  for(let i = 0; i < charts.length; i += 4) chunks.push(charts.slice(i, i + 4));
  chunks.forEach((chunk, ci) => {
    rawSlides.push((pageNo, totalPages) => {
      const sb = makeSlideBuilder(mediaList);
      const pgTitle = `${titleBase} · 诊断与专项分析${chunks.length > 1 ? ` (${ci + 1}/${chunks.length})` : ''}`;
      addChrome(sb, {title: pgTitle, subtitle: subBase, footerLeft, footerRight: `AnyD v${appVer} · ${pageNo} / ${totalPages}`});
      const twoRows = chunk.length > 2;
      const cols = chunk.length === 1 ? 1 : 2;
      const gapX = 0.22, gapY = 0.18;
      const cw = cols === 1 ? 12.63 : (12.63 - gapX) / 2;
      const ch = twoRows ? (5.68 - gapY) / 2 : 5.68;
      chunk.forEach((item, idx) => {
        const colI = idx % cols, rowI = Math.floor(idx / cols);
        const cx = 0.35 + colI * (cw + gapX), cy = 1.26 + rowI * (ch + gapY);
        sb.addRect(`OvCard_${idx}`, {
          x: inEmu(cx), y: inEmu(cy), w: inEmu(cw), h: inEmu(ch),
          fill: null, stroke: PALETTE.border, strokeW: 0.65, round: true, adj: 3000,
        });
        sb.addRect(`OvCardTitle_${idx}`, {
          x: inEmu(cx + 0.10), y: inEmu(cy + 0.06), w: inEmu(cw - 0.20), h: inEmu(0.32),
          padX: 0.04, padY: 0.02, valign: 'ctr',
          paragraphs: [{text: truncateVisual(item.title || '分析图表', cols === 1 ? 80 : 44), size: 10.5, bold: true, color: PALETTE.titleBlue}],
        });
        sb.addImage(`OvChartImg_${idx}`, item.dataUrl, {
          x: inEmu(cx + 0.10), y: inEmu(cy + 0.40), w: inEmu(cw - 0.20), h: inEmu(ch - 0.48),
        });
      });
      return sb.render();
    });
  });

  const totalPages = rawSlides.length;
  const slides = rawSlides.map((fn, i) => fn(i + 1, totalPages));
  return packagePptxSlides(slides, mediaList, titleBase, appVer);
}

function buildOverviewPptxBlob(ov, opt){
  const res = buildOverviewPptxBytes(ov, opt);
  return {blob: new Blob([res.bytes], {type: PPTX_MIME}), slides: res.slides, images: res.images};
}

/* ============================== 市场引领策略报告 → 原生 16:9 PPTX ============================== */
function buildStrategyPptxBytes(rp, opt){
  const st = rp && rp.strategy;
  if(!st) return buildReportPptxBytes(rp, opt);
  const appVer = (opt && opt.version) || (root.AnyDVersion && root.AnyDVersion.app) || '4.26.0';
  const {metrics: m, narrative: nar, audit, charts, lineupSections} = st;
  const s0 = m.entity.self, comps = m.entity.competitors;
  const isFull = st.params.mode !== 'diag6';
  const mediaList = [];
  const rawSlides = [];
  const stripHtml = s => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const fmtMoney = v => !Number.isFinite(v) ? '–' : (Math.abs(v) >= 1e6 ? '€' + (v / 1e6).toFixed(1) + 'M' : '€' + Math.round(v).toLocaleString('en-US'));
  const fmtPct = v => !Number.isFinite(v) ? '–' : (v * 100).toFixed(1) + '%';
  const footerBase = `${nar.cover.title} · ${m.marketName} · ${m.periodText} · 数据等级 ${m.dataLevel}`;

  const pushSlide = (chapter, title, bodyFn) => {
    rawSlides.push((pageNo, totalPages) => {
      const sb = makeSlideBuilder(mediaList);
      addChrome(sb, {
        title,
        subtitle: `${m.marketName} · ${m.periodText} · ${chapter}`,
        footerLeft: footerBase,
        footerRight: `AnyD 策略报告  |  ${pageNo} / ${totalPages}`,
        appVer,
      });
      bodyFn(sb);
      return sb.render();
    });
  };

  // Slide 1：深海蓝咨询风封面
  rawSlides.push((pageNo, totalPages) => {
    const sb = makeSlideBuilder(mediaList);
    sb.addRect('StCoverBg', {x: inEmu(0), y: inEmu(0), w: inEmu(13.333), h: inEmu(4.10), fill: '0E1F38', stroke: null});
    sb.addRect('StCoverTag', {
      x: inEmu(0.60), y: inEmu(0.45), w: inEmu(2.40), h: inEmu(0.32),
      fill: '16456E', stroke: null, round: true, adj: 5000, valign: 'ctr', align: 'ctr',
      paragraphs: [{text: 'AnyD 市场引领策略', size: 10.5, bold: true, color: '93C5FD', align: 'ctr'}],
    });
    sb.addRect('StCoverTitle', {
      x: inEmu(0.60), y: inEmu(0.92), w: inEmu(12.10), h: inEmu(0.85),
      padX: 0, padY: 0, valign: 'ctr',
      paragraphs: [
        {text: truncateText(nar.cover.title, 45), size: 28, bold: true, color: 'FFFFFF', spaceAfter: 6},
        {text: truncateText(nar.cover.subtitle, 85), size: 13, color: 'CBD5E1'},
      ],
    });
    sb.addRect('StCoverVerdict', {
      x: inEmu(0.60), y: inEmu(2.05), w: inEmu(12.10), h: inEmu(1.65),
      fill: '163459', stroke: '2563EB', strokeW: 1.0, round: true, adj: 2500, padX: 0.22, padY: 0.14, valign: 'ctr',
      paragraphs: [
        {text: '核心判断', size: 10.5, bold: true, color: 'FCD34D', spaceAfter: 6},
        {text: truncateVisual(stripHtml(nar.cover.verdict), 180), size: 13.5, bold: true, color: 'F8FAFC'},
      ],
    });
    addKpiRow(sb, nar.cover.kpis.map(k => ({name: k.k, value: k.v + (k.unit || ''), change: k.n})), {
      x: 0.60, y: 4.38, w: 12.10, h: 1.95, gap: 0.16,
    });
    sb.addRect('StCoverFoot', {
      x: inEmu(0.60), y: inEmu(6.95), w: inEmu(12.10), h: inEmu(0.32),
      paragraphs: [{text: `${footerBase} · 四道验算 ${audit.passCount}/4 通过  |  ${pageNo} / ${totalPages}`, size: 9, color: '64748B'}],
    });
    return sb.render();
  });

  // Slide 2：一页纸高管总结
  pushSlide('一页纸总结', '一页纸高管总结：主线决策与主流位置', sb => {
    const op = st.onepager;
    const rows = [
      ['主流维度', '行业位置', '我方表现', '竞品对手', '判定'],
      ...op.mainstreams.map(x => [x.name, x.industry, x.self, x.rivals, x.verdict]),
    ];
    sb.addTable('StOpMain', {
      x: inEmu(0.40), y: inEmu(1.32), w: inEmu(12.53), h: inEmu(2.35),
      colWidths: calcTableColWidths(rows, 12.53), rows,
    });
    sb.addRect('StOpEq', {
      x: inEmu(0.40), y: inEmu(3.85), w: inEmu(12.53), h: inEmu(0.75),
      fill: 'EFF6FF', stroke: 'BFDBFE', strokeW: 0.8, round: true, adj: 2500, valign: 'ctr', align: 'ctr',
      paragraphs: [{text: `份额算法：量份额 ${op.multipliers.shQ.now}% → ${op.multipliers.shQ.target}%  ×  价值系数 ${op.multipliers.vc.now} → ${op.multipliers.vc.target}  =  额份额 ${op.multipliers.shA.now}% → ${op.multipliers.shA.target}%`, size: 13, bold: true, color: '16456E', align: 'ctr'}],
    });
    op.decisions.slice(0, 3).forEach((d, idx) => {
      const x = 0.40 + idx * 4.24;
      sb.addRect(`StOpDec_${idx}`, {
        x: inEmu(x), y: inEmu(4.80), w: inEmu(4.06), h: inEmu(2.05),
        fill: 'FFFFFF', stroke: 'CBD5E1', strokeW: 0.8, round: true, adj: 2500, padX: 0.14, padY: 0.12, valign: 'top',
        paragraphs: [
          {text: `[${d.tag}] ${truncateText(d.name, 26)}`, size: 11.5, bold: true, color: '16456E', spaceAfter: 6},
          {text: truncateVisual(d.action, 78), size: 10, color: '334155', spaceAfter: 6},
          {text: truncateVisual(`${d.why} · ${d.consequence}`, 54), size: 9.5, bold: true, color: 'B4641E'},
        ],
      });
    });
  });

  // Slide 3 (Ch 01)：三情与四参数
  pushSlide('01 三情与四参数', nar.chTitles.ch01, sb => {
    const cards = [
      {title: '行业与大盘', lines: nar.cards.industry},
      {title: '对手与格局', lines: nar.cards.competition},
      {title: '用户与规模校核', lines: nar.cards.customer},
    ];
    cards.forEach((c, idx) => {
      sb.addRect(`StC1_${idx}`, {
        x: inEmu(0.40 + idx * 4.24), y: inEmu(1.32), w: inEmu(4.06), h: inEmu(3.60),
        fill: 'F8FAFC', stroke: 'E2E8F0', strokeW: 0.75, round: true, adj: 2500, padX: 0.14, padY: 0.12, valign: 'top',
        paragraphs: [
          {text: c.title, size: 12, bold: true, color: '16456E', spaceAfter: 6},
          ...c.lines.slice(0, 6).map(l => ({text: '• ' + truncateVisual(l, 56), size: 9.5, color: '334155', spaceAfter: 4})),
        ],
      });
    });
    const fpRows = [
      ['四参数', '数值', '确定性', '说明'],
      ['市场斜率 CAGR', fmtPct(m.market.cagr), m.market.cagrCert, m.market.cagrCert === '■' ? '完整年销量计算' : '不足两年用同比代理'],
      ['高价值段销量占比', fmtPct(m.market.highQShare), '■', '高半区价位段销量占比'],
      ['年更换率', fmtPct(m.avail.replaceRate), m.marketSizeCheck ? '▲' : '○', '目标迁移测算基线'],
      ['价值系数 VC', s0.vcStr, '■', `额份额 ${s0.shAStr} ÷ 量份额 ${s0.shQStr}`],
    ];
    sb.addTable('StFP', {x: inEmu(0.40), y: inEmu(5.08), w: inEmu(12.53), h: inEmu(1.85), colWidths: calcTableColWidths(fpRows, 12.53), rows: fpRows});
  });

  // Slide 4 (Ch 02)：根因诊断
  pushSlide('02 根因诊断', nar.chTitles.ch02, sb => {
    const lRows = [
      ['维度', '分段', '行业占比', '我方款数', '段内份额', '病灶定性与证据'],
      ...(m.lesions.length ? m.lesions.slice(0, 7).map(l => [l.dim, l.label, fmtPct(l.ishA), l.n, fmtPct(l.shA), `${l.type}：${truncateVisual(l.why, 52)}`]) : [['–', '无显著病灶', '–', '–', '–', '当前口径未触发定量病灶']]),
    ];
    sb.addTable('StLesion', {x: inEmu(0.40), y: inEmu(1.32), w: inEmu(12.53), h: inEmu(3.95), colWidths: calcTableColWidths(lRows, 12.53), rows: lRows});
    sb.addRect('StRoot', {
      x: inEmu(0.40), y: inEmu(5.45), w: inEmu(12.53), h: inEmu(1.42),
      fill: 'EFF6FF', stroke: '16456E', strokeW: 1.0, round: true, adj: 2500, padX: 0.18, padY: 0.12, valign: 'ctr',
      paragraphs: [
        {text: 'ROOT CAUSE · ' + nar.rootCause.title, size: 12.5, bold: true, color: '16456E', spaceAfter: 4},
        {text: truncateVisual(nar.rootCause.body, 140), size: 10.5, color: '0F172A'},
      ],
    });
  });

  // Slide 5-7 (Ch 03-05)：价位 / 门型 / 宽度对阵
  const pushDimSlide = (chapter, title, rows, firstCol, chartKey, note) => {
    pushSlide(chapter, title, sb => {
      const c = charts && charts[chartKey];
      const hasImg = !!(c && c.img);
      const tW = hasImg ? 7.35 : 12.53;
      const tblRows = [
        [firstCol, '行业销额', '占比', '同比', ...comps.map(x => x.name), '我方', '款数'],
        ...rows.slice(0, 10).map(r => [
          r.label, fmtMoney(r.ia), r.ishAStr, r.growStr,
          ...comps.map((_, ci) => (r.cf[ci] && r.cf[ci].shAStr) || '–'),
          r.self.shAStr, r.self.n,
        ]),
      ];
      sb.addTable(`StTbl_${chartKey}`, {x: inEmu(0.40), y: inEmu(1.32), w: inEmu(tW), h: inEmu(4.65), colWidths: calcTableColWidths(tblRows, tW), rows: tblRows});
      if(hasImg) sb.addImage(`StImg_${chartKey}`, c.img, {x: inEmu(7.92), y: inEmu(1.32), w: inEmu(5.01), h: inEmu(4.65), stroke: 'E2E8F0', strokeW: 0.6});
      sb.addRect(`StNote_${chartKey}`, {
        x: inEmu(0.40), y: inEmu(6.12), w: inEmu(12.53), h: inEmu(0.76),
        fill: 'F8FAFC', stroke: 'CBD5E1', strokeW: 0.7, round: true, adj: 2500, padX: 0.14, padY: 0.08, valign: 'ctr',
        paragraphs: [{text: 'So-What：' + truncateVisual(note, 130), size: 10.5, bold: true, color: '0F172A'}],
      });
    });
  };
  pushDimSlide('03 价位段对阵', nar.chTitles.ch03, m.bands, '价位段', 'ch03', nar.notes.ch03);
  pushDimSlide('04 品类门型对阵', nar.chTitles.ch04, m.doors, m.doorField || '门型', 'ch04', nar.notes.ch04);
  pushDimSlide('05 宽度对阵', nar.chTitles.ch05, m.widths, m.hasWidthCol ? '宽度段' : '容积段', 'ch05', nar.notes.ch05);

  // Slide 8 (Ch 06)：目标算术
  pushSlide('06 目标算术', nar.chTitles.ch06, sb => {
    sb.addRect('StAvailTop', {
      x: inEmu(0.40), y: inEmu(1.32), w: inEmu(12.53), h: inEmu(0.92),
      fill: 'EFF6FF', stroke: 'BFDBFE', strokeW: 0.8, round: true, adj: 2500, valign: 'ctr', align: 'ctr',
      paragraphs: [{text: `迁移上限 = 更换率 ${fmtPct(m.avail.replaceRate)} × 覆盖 ${fmtPct(m.avail.coverage)} × 考虑集 ${fmtPct(m.avail.consideration)} = ${(m.avail.capPP * 100).toFixed(1)}pp/年 ｜ ${m.years}年上限 ${(m.avail.capTotalPP * 100).toFixed(1)}pp vs 所需 ${(m.avail.needPP * 100).toFixed(1)}pp → 【${m.avail.status}】`, size: 12, bold: true, color: '16456E', align: 'ctr'}],
    });
    const stRows = [
      ['年度', '量份额', '价值系数 VC', '额份额', '对应销额', '说明'],
      ...m.avail.steps.map(x => [x.year, fmtPct(x.shQ), x.vc.toFixed(2), fmtPct(x.shA), fmtMoney(x.amount), x.note]),
    ];
    sb.addTable('StSteps', {x: inEmu(0.40), y: inEmu(2.42), w: inEmu(12.53), h: inEmu(4.35), colWidths: calcTableColWidths(stRows, 12.53), rows: stRows});
  });

  if(isFull){
    // Slide 9 (Ch 07-08)：控制点 + 三条主线
    pushSlide('07–08 控制点与三条主线', `${nar.chTitles.ch08}`, sb => {
      const mlRows = [
        ['主线', '增量目标', '款数', '平台', '责任部门'],
        ...nar.mainlines.map(l => [l.name, fmtMoney(l.amount), l.models, l.platform, l.owner]),
      ];
      sb.addTable('StML', {x: inEmu(0.40), y: inEmu(1.32), w: inEmu(12.53), h: inEmu(2.45), colWidths: calcTableColWidths(mlRows, 12.53), rows: mlRows});
      const ctRows = [
        ['控制点', '基线', '阈值', '触发后改什么'],
        ...nar.controls.slice(0, 5).map(c => [c.name, c.base, c.threshold, c.action]),
      ];
      sb.addTable('StCT', {x: inEmu(0.40), y: inEmu(3.98), w: inEmu(12.53), h: inEmu(2.85), colWidths: calcTableColWidths(ctRows, 12.53), rows: ctRows});
    });

    // Slide 10 (Ch 09)：款数配额 + 对阵附录
    pushSlide('09 阵容与渠道配额', nar.chTitles.ch09, sb => {
      const qRows = [
        ['价位段', '行业销额', '目标份额', '现款数', 'A×s 配额', '净增减'],
        ...m.quota.rows.map(r => [r.label, fmtMoney(r.pool), fmtPct(r.target), r.now, r.quota, r.delta > 0 ? '+' + r.delta : r.delta]),
        ['合计', fmtMoney(m.market.a), '–', s0.n, `${m.quota.sumQuota}/${m.quota.totalSku}`, m.quota.sumQuota - s0.n],
      ];
      sb.addTable('StQuota', {x: inEmu(0.40), y: inEmu(1.32), w: inEmu(12.53), h: inEmu(5.45), colWidths: calcTableColWidths(qRows, 12.53), rows: qRows});
    });

    (lineupSections || []).forEach(sec => {
      if(sec.lineupMatrix){
        const rds = buildLineupSlideRenderers(sec.lineupMatrix, sec.cardPrefs, {
          title: sec.title, subtitle: `${sec.period || m.periodText} · ${sec.market || m.marketName}`, appVer,
        });
        rds.forEach(fn => rawSlides.push((pageNo, totalPages) => fn(mediaList, pageNo, totalPages).render()));
      }else if(sec.pkTable){
        const rds = buildPkSlideRenderers(sec.pkTable, {
          title: sec.title, subtitle: `${sec.period || m.periodText} · ${sec.market || m.marketName}`, appVer,
        });
        rds.forEach(fn => rawSlides.push((pageNo, totalPages) => fn(mediaList, pageNo, totalPages).render()));
      }
    });

    // Slide 11 (Ch 10-11)：四端落地与倒排
    pushSlide('10–11 四端落地与倒排', nar.chTitles.ch11, sb => {
      nar.fourEnds.slice(0, 3).forEach((fe, idx) => {
        sb.addRect(`StFE_${idx}`, {
          x: inEmu(0.40 + idx * 4.24), y: inEmu(1.32), w: inEmu(4.06), h: inEmu(2.25),
          fill: 'F8FAFC', stroke: 'CBD5E1', strokeW: 0.75, round: true, adj: 2500, padX: 0.14, padY: 0.12, valign: 'top',
          paragraphs: [
            {text: fe.end, size: 12, bold: true, color: '16456E', spaceAfter: 6},
            {text: truncateVisual(fe.action, 76), size: 10, color: '334155', spaceAfter: 6},
            {text: '责任：' + fe.owner, size: 9.5, bold: true, color: '64748B'},
          ],
        });
      });
      const tlRows = [
        ['关键路径环节', '周期（周）', '目标节点', '责任部门'],
        ...m.schedule.stages.map(s => [s.name, `${s.weeks}w`, s.date, s.owner]),
      ];
      sb.addTable('StTL', {x: inEmu(0.40), y: inEmu(3.82), w: inEmu(12.53), h: inEmu(2.98), colWidths: calcTableColWidths(tlRows, 12.53), rows: tlRows});
    });

    // Slide 12 (Ch 12)：风险、证伪点与四道验算
    pushSlide('12 风险与证伪点', nar.chTitles.ch12, sb => {
      const rRows = [
        ['风险项', '触发信号', '应对预案'],
        ...nar.risks.slice(0, 5).map(rk => [rk.name, rk.signal, rk.action]),
      ];
      sb.addTable('StRisk', {x: inEmu(0.40), y: inEmu(1.32), w: inEmu(12.53), h: inEmu(2.75), colWidths: calcTableColWidths(rRows, 12.53), rows: rRows});
      const fRows = [
        ['证伪点', '观察指标', '时间窗', '没动说明什么'],
        ...nar.falsify.slice(0, 4).map(f => [f.diag, f.metric, f.window, f.failMeaning]),
      ];
      sb.addTable('StFalsify', {x: inEmu(0.40), y: inEmu(4.25), w: inEmu(12.53), h: inEmu(2.55), colWidths: calcTableColWidths(fRows, 12.53), rows: fRows});
    });
  }

  const totalPages = rawSlides.length;
  const slides = rawSlides.map((fn, i) => fn(i + 1, totalPages));
  return packagePptxSlides(slides, mediaList, nar.cover.title || '市场引领策略', appVer);
}

function buildStrategyPptxBlob(rp, opt){
  const res = buildStrategyPptxBytes(rp, opt);
  return {blob: new Blob([res.bytes], {type: PPTX_MIME}), slides: res.slides, images: res.images};
}

/* ============================== 新品布局立项卡 → 原生 16:9 PPTX ============================== */
function buildNpdConceptSlideXml(mediaList, concept, ctx, pageNo, totalPages){
  const appVer = (ctx && ctx.appVer) || '5.3.0';
  const title = (concept && concept.name) ? `新品立项企划卡 · ${concept.name}` : '新品立项企划卡';
  const sub = `${concept.market === 'ALL' ? '欧洲全市场' : (concept.market || '欧洲')}  ·  ${concept.seg || '—'} (${concept.fb || 'FS'})  ·  价位带 ${concept.band || '主流'}  ·  ${(ctx && ctx.dataPeriod) || ''}`;
  const sb = makeSlideBuilder(mediaList);
  addChrome(sb, { title, subtitle: sub, footerLeft: `AnyD 新品布局 · ${(ctx && ctx.syncSource) || 'EU EPREL × GfK'}`, footerRight: `AnyD v${appVer} · ${pageNo} / ${totalPages}` });

  const evalRes = (ctx && ctx.evalRes) || { total: 0, verdict: '', dims: [], eprelRivals: [], gfkRivals: [] };
  const spec = (ctx && ctx.spec) || { tiers: {} };
  const mCell = (ctx && ctx.mCell) || null;
  const kpis = [
    { label: '综合竞争力评分', val: `${evalRes.total} / 100`, sub: `价格指数 PI ${evalRes.priceIndex || 100}（品类均价 €${evalRes.medAsp || '—'}）` },
    { label: '目标能效 / 耗电', val: `${concept.eec || '—'} 级`, sub: `${concept.kwh || '—'} kWh/年 · 噪音 ${concept.noise || '—'} dB` },
    { label: '容积与外型尺寸', val: `${concept.vol || '—'} L`, sub: `${concept.heightMm || '—'}×${concept.widthMm || '—'}×${concept.depthMm || '—'} mm` },
    { label: '细分机会白点分', val: mCell ? `${mCell.score} / 100` : '定向企划', sub: mCell ? `我方份额 ${mCell.ourShare}% · EPREL 竞品待上 ${mCell.rivalPlatforms} 平台` : (concept.benchmarkModel ? `对标：${concept.benchmarkModel}` : '基于 EPREL 标杆生成') },
  ];
  kpis.forEach((k, i) => {
    sb.addRect(`NpdKpi_${i}`, {
      x: inEmu(0.38 + i * 3.18), y: inEmu(1.24), w: inEmu(3.04), h: inEmu(1.06),
      fill: i === 0 ? PALETTE.softBlue : 'FFFFFF', stroke: PALETTE.border, strokeW: 0.75, round: true, adj: 2500, padX: 0.12, padY: 0.08, valign: 'ctr',
      paragraphs: [
        { text: k.label, size: 9, color: PALETTE.muted, spaceAfter: 2 },
        { text: k.val, size: 15.5, bold: true, color: i === 0 ? PALETTE.titleBlue : PALETTE.ink, spaceAfter: 2 },
        { text: truncateVisual(k.sub, 34), size: 8.5, color: PALETTE.ink2 },
      ],
    });
  });

  const tF = spec.tiers?.floor || {}, tM = spec.tiers?.mainstream || {}, tH = spec.tiers?.flagship || {};
  const specRows = [
    ['方案档位', '能效', '年耗电', '噪音', '容积', '目标均价'],
    ['守底线（GfK 中位）', tF.eec || '—', tF.kwh ? `${tF.kwh}kWh` : '—', tF.noise ? `${tF.noise}dB` : '—', tF.vol ? `${tF.vol}L` : '—', tF.targetAsp ? `€${tF.targetAsp}` : '—'],
    ['主力对标（Top20%）', tM.eec || '—', tM.kwh ? `${tM.kwh}kWh` : '—', tM.noise ? `${tM.noise}dB` : '—', tM.vol ? `${tM.vol}L` : '—', tM.targetAsp ? `€${tM.targetAsp}` : '—'],
    ['引领标杆（EPREL P90）', tH.eec || '—', tH.kwh ? `${tH.kwh}kWh` : '—', tH.noise ? `${tH.noise}dB` : '—', tH.vol ? `${tH.vol}L` : '—', tH.targetAsp ? `€${tH.targetAsp}` : '—'],
    ['★ 本次立项定义', concept.eec || '—', concept.kwh ? `${concept.kwh}kWh` : '—', concept.noise ? `${concept.noise}dB` : '—', concept.vol ? `${concept.vol}L` : '—', concept.targetAsp ? `€${concept.targetAsp}` : '—'],
  ];
  sb.addTable('NpdSpecTbl', { x: inEmu(0.38), y: inEmu(2.44), w: inEmu(6.35), h: inEmu(2.22), colWidths: [2.05, 0.72, 0.92, 0.84, 0.86, 0.96], rows: specRows });

  const rivalRows = [
    ['EPREL 未上盘竞品', '集团', '能效', '容积/噪音', '尺寸(mm)'],
    ...(evalRes.eprelRivals && evalRes.eprelRivals.length
      ? evalRes.eprelRivals.slice(0, 4).map(r => [truncateVisual(r.model, 18), r.group || '—', r.eec || '—', `${r.vol || '—'}L / ${r.noise || '—'}dB`, r.dims || '—'])
      : [['暂无同品类未上盘竞品', '—', '—', '—', '—']]),
  ];
  sb.addTable('NpdRivalTbl', { x: inEmu(6.92), y: inEmu(2.44), w: inEmu(6.03), h: inEmu(2.22), colWidths: [1.85, 0.88, 0.62, 1.28, 1.40], rows: rivalRows });

  const dimTxt = (evalRes.dims || []).map(d => `${d.label} ${d.score}分`).join('   ｜   ');
  sb.addRect('NpdVerdict', {
    x: inEmu(0.38), y: inEmu(4.84), w: inEmu(12.57), h: inEmu(1.96),
    fill: 'F8FAFC', stroke: PALETTE.border, strokeW: 0.75, round: true, adj: 2500, padX: 0.16, padY: 0.12, valign: 't',
    paragraphs: [
      { text: '五维竞争力拆解与企划结论', size: 11, bold: true, color: PALETTE.titleBlue, spaceAfter: 5 },
      { text: dimTxt || '—', size: 10, bold: true, color: PALETTE.ink, spaceAfter: 6 },
      { text: '综合判断：' + truncateVisual(evalRes.verdict || '', 120), size: 10, color: PALETTE.ink, spaceAfter: 5 },
      { text: '企划备注：' + truncateVisual(concept.notes || '无额外备注（建议结合 EPREL 竞品前置周期 2–6 个月倒排量产与渠道铺货节奏）', 130), size: 9.5, color: PALETTE.ink2 },
    ],
  });
  return sb.render();
}

function buildNpdConceptPptxBytes(concept, ctx){
  const appVer = (ctx && ctx.appVer) || '5.3.0';
  const title = (concept && concept.name) ? `新品立项企划卡 · ${concept.name}` : '新品立项企划卡';
  const mediaList = [];
  return packagePptxSlides([buildNpdConceptSlideXml(mediaList, concept, ctx, 1, 1)], mediaList, title, appVer);
}

function buildNpdConceptPptxBlob(concept, ctx){
  const res = buildNpdConceptPptxBytes(concept, ctx);
  return { blob: new Blob([res.bytes], { type: PPTX_MIME }), slides: res.slides, images: res.images };
}

/* ============================== 5.3.0：看板卡片墙 → 原生 16:9 PPTX（每页 2×2 或 1×1 宽图） ============================== */
function buildBoardPptxBytes(bd){
  const appVer = (bd && bd.appVer) || '5.3.0';
  const titleBase = (bd && bd.title) || 'AnyD 主题看板';
  const subBase = (bd && bd.subtitle) || '';
  const cards = (bd && bd.cards) || [];
  const mediaList = [];
  const pages = [];
  let cur = [];
  cards.forEach(c => {
    if(c.wide){
      if(cur.length){ pages.push(cur); cur = []; }
      pages.push([c]);
    }else{
      cur.push(c);
      if(cur.length >= 4){ pages.push(cur); cur = []; }
    }
  });
  if(cur.length) pages.push(cur);
  if(!pages.length) pages.push([]);

  const totalPages = pages.length;
  const slides = pages.map((chunk, pi) => {
    const sb = makeSlideBuilder(mediaList);
    const pgTitle = totalPages > 1 ? `${titleBase}（${pi + 1}/${totalPages}）` : titleBase;
    addChrome(sb, { title: pgTitle, subtitle: subBase, footerLeft: `AnyD 主题看板 · ${titleBase}`, footerRight: `AnyD v${appVer} · ${pi + 1} / ${totalPages}` });
    if(!chunk.length){
      sb.addRect('BdEmpty', {
        x: inEmu(0.4), y: inEmu(1.5), w: inEmu(12.53), h: inEmu(4.8),
        fill: 'F8FAFC', stroke: PALETTE.border, strokeW: 0.75, round: true, adj: 2500, valign: 'ctr', align: 'ctr',
        paragraphs: [{ text: '当前主题看板暂无卡片', size: 14, color: PALETTE.muted }],
      });
      return sb.render();
    }
    const cols = chunk.length === 1 ? 1 : 2;
    const twoRows = chunk.length > 2;
    const gapX = 0.22, gapY = 0.18;
    const cw = cols === 1 ? 12.63 : (12.63 - gapX) / 2;
    const ch = twoRows ? (5.68 - gapY) / 2 : 5.68;
    chunk.forEach((item, idx) => {
      const colI = idx % cols, rowI = Math.floor(idx / cols);
      const cx = 0.35 + colI * (cw + gapX), cy = 1.26 + rowI * (ch + gapY);
      sb.addRect(`BdCard_${idx}`, {
        x: inEmu(cx), y: inEmu(cy), w: inEmu(cw), h: inEmu(ch),
        fill: 'FFFFFF', stroke: PALETTE.border, strokeW: 0.65, round: true, adj: 2800,
      });
      sb.addRect(`BdTitle_${idx}`, {
        x: inEmu(cx + 0.10), y: inEmu(cy + 0.06), w: inEmu(cw - 0.20), h: inEmu(0.44),
        padX: 0.04, padY: 0.02, valign: 'ctr',
        paragraphs: [
          { text: truncateVisual(item.title || '分析卡片', cols === 1 ? 76 : 40), size: 10.5, bold: true, color: PALETTE.titleBlue, spaceAfter: 1 },
          { text: truncateVisual(item.subtitle || '', cols === 1 ? 92 : 48), size: 8, color: PALETTE.muted },
        ],
      });
      if(item.dataUrl){
        sb.addImage(`BdImg_${idx}`, item.dataUrl, {
          x: inEmu(cx + 0.10), y: inEmu(cy + 0.52), w: inEmu(cw - 0.20), h: inEmu(ch - 0.62),
        });
      }else if(Array.isArray(item.rows) && item.rows.length){
        const maxR = twoRows ? 7 : 12;
        const tRows = item.rows.slice(0, maxR).map(r => r.slice(0, 6).map(v => truncateVisual(String(v ?? ''), 18)));
        const nc = Math.max(1, (tRows[0] || []).length);
        const colW = (cw - 0.24) / nc;
        sb.addTable(`BdTbl_${idx}`, {
          x: inEmu(cx + 0.12), y: inEmu(cy + 0.54), w: inEmu(cw - 0.24), h: inEmu(ch - 0.64),
          colWidths: Array(nc).fill(colW), rows: tRows,
        });
      }else{
        sb.addRect(`BdTxt_${idx}`, {
          x: inEmu(cx + 0.12), y: inEmu(cy + 0.56), w: inEmu(cw - 0.24), h: inEmu(ch - 0.66),
          padX: 0.06, padY: 0.06, valign: 't',
          paragraphs: (item.facts && item.facts.length ? item.facts.slice(0, 5) : ['（该卡片无图表内容）']).map(f => ({
            text: '• ' + truncateVisual(f, cols === 1 ? 96 : 52), size: 9.2, color: PALETTE.ink, spaceAfter: 4,
          })),
        });
      }
    });
    return sb.render();
  });
  return packagePptxSlides(slides, mediaList, titleBase, appVer);
}
function buildBoardPptxBlob(bd){
  const res = buildBoardPptxBytes(bd);
  return { blob: new Blob([res.bytes], { type: PPTX_MIME }), slides: res.slides, images: res.images };
}

/* ============================== 5.3.0：新品布局组合立项包 → 多页 16:9 PPTX ============================== */
function buildNpdPortfolioPptxBytes(portfolio){
  const appVer = (portfolio && portfolio.appVer) || '5.3.0';
  const titleBase = (portfolio && portfolio.title) || 'AnyD 欧洲新品布局与立项汇报包';
  const concepts = (portfolio && portfolio.concepts) || [];
  const alerts = (portfolio && portfolio.alerts) || [];
  const topCells = (portfolio && portfolio.topCells) || [];
  const totalPages = 1 + concepts.length;
  const mediaList = [];
  const slides = [];

  // Slide 1：新品雷达预警与细分白点机会总览
  const sb = makeSlideBuilder(mediaList);
  addChrome(sb, {
    title: titleBase,
    subtitle: `${(portfolio && portfolio.dataPeriod) || ''}  ·  未上盘新品 ${(portfolio && portfolio.unlaunchedCount) || 0} 款  ·  已立案方案 ${concepts.length} 项`,
    footerLeft: `AnyD 新品布局 · ${(portfolio && portfolio.syncSource) || 'EU EPREL × GfK'}`,
    footerRight: `AnyD v${appVer} · 1 / ${totalPages}`,
  });
  const aRows = [
    ['级别', '预警规则', '摘要与建议动作'],
    ...(alerts.length ? alerts.slice(0, 6).map(a => [a.level === 'high' ? '高危' : a.level === 'mid' ? '关注' : '动态', truncateVisual(a.title || a.type, 22), truncateVisual(a.summary || a.desc || '', 56)]) : [['正常', '暂无高危预警', '当前周期未发现突袭新品或高危防线缺口']]),
  ];
  sb.addTable('NpdAlertTbl', { x: inEmu(0.38), y: inEmu(1.30), w: inEmu(12.57), h: inEmu(2.45), colWidths: [0.95, 3.05, 8.57], rows: aRows });

  const cRows = [
    ['细分品类', '价位带', '机会分', '我方份额', 'EPREL 待上竞品平台', '建议方向'],
    ...(topCells.length ? topCells.slice(0, 6).map(c => [truncateVisual(c.seg, 18), truncateVisual(c.band, 14), String(c.score), `${c.ourShare}%`, `${c.rivalPlatforms} 平台`, c.ourShare < 8 ? '空白卡位' : '高能效防御']) : [['暂无机会矩阵数据', '—', '—', '—', '—', '—']]),
  ];
  sb.addTable('NpdOppTbl', { x: inEmu(0.38), y: inEmu(4.02), w: inEmu(12.57), h: inEmu(2.65), colWidths: [2.4, 1.8, 1.0, 1.3, 2.2, 3.87], rows: cRows });
  slides.push(sb.render());

  concepts.forEach((item, idx) => {
    slides.push(buildNpdConceptSlideXml(mediaList, item.concept, item.ctx, idx + 2, totalPages));
  });
  return packagePptxSlides(slides, mediaList, titleBase, appVer);
}
function buildNpdPortfolioPptxBlob(portfolio){
  const res = buildNpdPortfolioPptxBytes(portfolio);
  return { blob: new Blob([res.bytes], { type: PPTX_MIME }), slides: res.slides, images: res.images };
}

/* ============================== 5.4.1：规划页多页 16:9 原生可编辑 PPTX ============================== */
const planHex = (c, fb) => {
  const s = String(c || fb || 'FFFFFF').trim().replace(/^#/, '').toUpperCase();
  return /^[0-9A-F]{6}$/.test(s) ? s : (String(fb || 'FFFFFF').replace(/^#/, '').toUpperCase());
};
const planClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
const planPxX = px => Math.round((Math.max(0, Math.min(1280, Number(px) || 0)) / 1280) * SLIDE_W);
const planPxY = px => Math.round((Math.max(0, Math.min(720, Number(px) || 0)) / 720) * SLIDE_H);
const planPxW = px => Math.max(12000, Math.round((Math.max(0, Math.min(1280, Number(px) || 0)) / 1280) * SLIDE_W));
const planPxH = px => Math.max(12000, Math.round((Math.max(0, Math.min(720, Number(px) || 0)) / 720) * SLIDE_H));

function addPlanHeaderBar(sb, x, y, w, text, bgHex){
  if(!text) return 0;
  const hh = 24;
  sb.addRect('PlanColHd', {
    x: planPxX(x), y: planPxY(y), w: planPxW(w), h: planPxH(hh),
    fill: planHex(bgHex, '1E4E79'), padX: 0.03, padY: 0.01, valign: 'ctr',
    paragraphs: [{ text: String(text), size: 9.5, bold: true, color: 'FFFFFF', align: 'ctr' }],
  });
  return hh;
}

function buildPlanDeckPptxBytes(deck, opt){
  const o = opt || {};
  const appVer = o.appVer || (deck && deck.appVer) || '5.4.0';
  const slidesSrc = (deck && Array.isArray(deck.slides) && deck.slides.length) ? deck.slides : [];
  const brandColor = planHex(deck && deck.brandColor, '0057A8');
  const brandText = (deck && deck.brandText) || 'Haier';
  const brandLogo = (deck && deck.brandLogo) || '';
  const deckTitle = (slidesSrc[0] && slidesSrc[0].title) || 'AnyD 规划汇报';
  const mediaList = [];
  const slides = [];

  for(let si = 0; si < slidesSrc.length; si++){
    const sl = slidesSrc[si];
    const sb = makeSlideBuilder(mediaList);
    // 白底
    sb.addRect('PlanBg', { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H, fill: 'FFFFFF', padX: 0, padY: 0 });
    // 海尔蓝斜切顶栏 + 市场目标横条
    if(sl.showChrome !== false){
      sb.addRect('PlanBanner', {
        x: 0, y: 0, w: planPxW(1068), h: planPxH(62), prst: 'homePlate', adj: 14500,
        fill: brandColor, padX: 0.28, padY: 0.05, valign: 'ctr',
        paragraphs: [{ text: String(sl.title || ''), size: 22, bold: true, color: 'FFFFFF', align: 'l' }],
      });
      if(brandLogo && /^data:image\//.test(brandLogo)){
        sb.addImage('PlanLogo', brandLogo, { x: planPxX(1110), y: planPxY(10), w: planPxW(154), h: planPxH(42), dedup: true });
      }else{
        sb.addRect('PlanBrandTxt', {
          x: planPxX(1108), y: planPxY(8), w: planPxW(158), h: planPxH(46),
          fill: null, padX: 0.02, padY: 0.01, valign: 'ctr',
          paragraphs: [{ text: brandText, size: 24, bold: true, color: brandColor, align: 'r' }],
        });
      }
      if(sl.targetBar){
        sb.addRect('PlanTargetBar', {
          x: planPxX(10), y: planPxY(66), w: planPxW(1260), h: planPxH(30),
          fill: 'FFFFFF', stroke: '475569', strokeW: 1.0, padX: 0.14, padY: 0.02, valign: 'ctr',
          paragraphs: [{ text: `□ ${sl.targetBar}`, size: 11.5, bold: true, color: '0F172A', align: 'l' }],
        });
      }
    }

    const els = Array.isArray(sl.elements) ? sl.elements : [];
    for(let ei = 0; ei < els.length; ei++){
      const el = els[ei];
      if(!el) continue;
      const d = el.data || {};
      const x = planClamp(el.x, 0, 1268), y = planClamp(el.y, 0, 708);
      const w = planClamp(el.w, 16, 1280 - x), h = planClamp(el.h, 14, 720 - y);

      if(el.type === 'arrow'){
        sb.addLine(`PlanArrow_${ei}`, {
          x1: planPxX(d.x1 != null ? d.x1 : x), y1: planPxY(d.y1 != null ? d.y1 : y),
          x2: planPxX(d.x2 != null ? d.x2 : x + w), y2: planPxY(d.y2 != null ? d.y2 : y + h),
          stroke: planHex(d.color, 'C00000'), strokeW: d.strokeW || 1.6,
          strokeDash: d.dash || '', arrowEnd: !!d.arrowEnd,
        });
        continue;
      }

      if(el.type === 'callout_box'){
        const bg = (d.bg && d.bg !== 'transparent') ? planHex(d.bg, 'FFFFFF') : null;
        const pos = d.labelPos === 'top-left' ? 't' : 'ctr';
        const aln = d.labelPos === 'top-left' ? 'l' : 'ctr';
        sb.addRect(`PlanCallout_${ei}`, {
          x: planPxX(x), y: planPxY(y), w: planPxW(w), h: planPxH(h),
          fill: bg, stroke: planHex(d.border, 'C00000'), strokeW: d.strokeW || 1.6, strokeDash: d.dash || 'dashDot',
          padX: 0.05, padY: 0.04, valign: pos,
          paragraphs: d.label ? [{ text: String(d.label), size: d.fontSize || 11, bold: true, color: planHex(d.color, 'C00000'), align: aln }] : [],
        });
        continue;
      }

      if(el.type === 'badge'){
        const sz = 20;
        sb.addRect(`PlanBadgeDot_${ei}`, {
          x: planPxX(x), y: planPxY(y), w: planPxW(sz), h: planPxH(sz), prst: 'ellipse',
          fill: planHex(d.color, 'ED7D31'), padX: 0, padY: 0, valign: 'ctr',
          paragraphs: [{ text: String(d.num || '1'), size: 10, bold: true, color: 'FFFFFF', align: 'ctr' }],
        });
        if(d.label && w > sz + 8){
          sb.addRect(`PlanBadgeTxt_${ei}`, {
            x: planPxX(x + sz + 4), y: planPxY(y - 2), w: planPxW(w - sz - 4), h: planPxH(Math.max(sz + 4, h)),
            fill: null, padX: 0.02, padY: 0, valign: 't',
            paragraphs: String(d.label).split('\n').map(ln => ({ text: ln, size: d.fontSize || 9.5, bold: true, color: planHex(d.textColor, '0057A8'), align: 'l' })),
          });
        }
        continue;
      }

      if(el.type === 'image'){
        if(d.src && /^data:image\//.test(d.src)){
          sb.addImage(`PlanImg_${ei}`, d.src, { x: planPxX(x), y: planPxY(y), w: planPxW(w), h: planPxH(h), stroke: planHex(d.border, 'CBD5E1'), strokeW: 0.5, dedup: true });
        }else{
          sb.addRect(`PlanImgPh_${ei}`, {
            x: planPxX(x), y: planPxY(y), w: planPxW(w), h: planPxH(h),
            fill: 'F8FAFC', stroke: 'CBD5E1', strokeW: 0.75, strokeDash: 'dash', valign: 'ctr',
            paragraphs: [{ text: d.caption || '图片占位', size: 9, color: '64748B', align: 'ctr' }],
          });
        }
        continue;
      }

      if(el.type === 'persona'){
        const hh = addPlanHeaderBar(sb, x, y, w, d.header || '用户', d.headerColor);
        const blocks = Array.isArray(d.blocks) && d.blocks.length ? d.blocks : [];
        let cy = y + hh + 2;
        const availH = Math.max(40, h - hh - 2);
        const totalSpan = blocks.reduce((s, b) => s + (Number(b.bandSpan) || 0), 0);
        blocks.forEach((blk, bi) => {
          const frac = totalSpan > 0 ? (Number(blk.bandSpan) || 1) / totalSpan : (blk.ratio || (1 / blocks.length));
          const bh = Math.round(availH * frac) - 2;
          const barW = 24;
          sb.addRect(`PlanPerLbl_${ei}_${bi}`, {
            x: planPxX(x), y: planPxY(cy), w: planPxW(barW), h: planPxH(bh),
            fill: 'F0F6FC', stroke: '94A3B8', strokeW: 0.6, padX: 0.01, padY: 0.02, valign: 'ctr',
            paragraphs: String(blk.title || '').split('').map(ch => ({ text: ch, size: 9.5, bold: true, color: '0057A8', align: 'ctr' })),
          });
          const paras = [];
          if(blk.sub) paras.push({ text: blk.sub, size: 7.5, bold: true, color: '0057A8', spaceAfter: 2 });
          String(blk.body || '').split('\n').forEach(ln => {
            if(ln.trim()) paras.push({ text: ln, size: 7, color: '1E293B', lineHeight: 1.15 });
          });
          sb.addRect(`PlanPerBody_${ei}_${bi}`, {
            x: planPxX(x + barW + 2), y: planPxY(cy), w: planPxW(w - barW - 2), h: planPxH(bh),
            fill: 'FFFFFF', stroke: 'CBD5E1', strokeW: 0.6, padX: 0.04, padY: 0.04, valign: 't',
            paragraphs: paras,
          });
          cy += bh + 4;
        });
        continue;
      }

      if(el.type === 'share_table'){
        const hh = addPlanHeaderBar(sb, x, y, w, d.header || '份额', d.headerColor);
        const mx = d.matrix || { groups: [], groupTotals: [], rows: [] };
        const grps = mx.groups || [];
        const tRows = [['价位', '结构', ...grps.map((g, gi) => `${g}\n${(mx.groupTotals && mx.groupTotals[gi] ? mx.groupTotals[gi].sharePct : 0)}%`)]];
        (mx.rows || []).forEach(r => {
          const sPp = r.structPp ? `\n${r.structPp > 0 ? '▲' : '▼'}${Math.abs(r.structPp)}%` : '';
          const cells = (r.cells || []).map(c => `${c.sharePct}%${c.pp ? `\n${c.pp > 0 ? '▲' : '▼'}${Math.abs(c.pp)}%` : ''}`);
          tRows.push([`${r.label}\n${r.bandTotalText || `${r.volK}K`}`, `${r.structPct}%${sPp}`, ...cells]);
        });
        const colW = [Math.round(planPxW(w) * 0.24)];
        const remW = planPxW(w) - colW[0];
        const eq = Math.floor(remW / (1 + grps.length));
        for(let c = 0; c < 1 + grps.length; c++) colW.push(eq);
        const bodyH = Math.max(0.45, ((h - hh - 4) / 96 - 0.44) / Math.max(1, tRows.length - 1));
        sb.addTable(`PlanShareTbl_${ei}`, {
          x: planPxX(x), y: planPxY(y + hh + 2), w: planPxW(w), h: planPxH(h - hh - 2),
          colWidths: colW, rows: tRows, fontSize: 7.2, headerH: 0.42, rowH: bodyH,
          centerCols: new Set(Array.from({ length: tRows[0].length }, (_, k) => k)),
          headFill: 'E2E8F0', headColor: '0F172A', headBorder: '64748B', headBorderW: 9525,
          colFills: { 2: 'FBE5D6' }, borderColor: 'CBD5E1', cellPadX: 20000, cellPadY: 16000,
        });
        continue;
      }

      if(el.type === 'product_lane'){
        const hh = addPlanHeaderBar(sb, x, y, w, d.header || '产品', d.headerColor);
        const lanes = Array.isArray(d.lanes) && d.lanes.length ? d.lanes : [];
        const bands = Array.isArray(d.bands) && d.bands.length ? d.bands : [{ idx: 0, label: '' }];
        const nLanes = Math.max(1, lanes.length);
        const rawWeights = lanes.map(ln => (ln && Number(ln.widthRatio) > 0) ? Number(ln.widthRatio) : 1);
        const weightSum = rawWeights.reduce((s, v) => s + v, 0) || nLanes;
        const laneWs = lanes.length ? rawWeights.map(v => (v / weightSum) * w) : [w];
        const laneXs = [];
        let accX = x;
        for(let li = 0; li < laneWs.length; li++){ laneXs.push(accX); accX += laneWs[li]; }

        const bodyY = y + hh + 2;
        const bodyH = Math.max(40, h - hh - 2);
        const hasAnyLabel = lanes.some(ln => ln && ln.label);
        const topOff = hasAnyLabel ? 22 : 0;
        const availBandH = (bodyH - topOff) / Math.max(1, bands.length);

        // 画档位参考淡横线（扣除 22px 泳道列头偏移，与份额表/结论/27阵容像素级对齐）
        for(let bi = 1; bi < bands.length; bi++){
          const gy = bodyY + topOff + bi * availBandH;
          sb.addLine(`PlanLaneGrid_${ei}_${bi}`, {
            x1: planPxX(x), y1: planPxY(gy), x2: planPxX(x + w), y2: planPxY(gy),
            stroke: 'CBD5E1', strokeW: 0.6, strokeDash: 'dash',
          });
        }
        // 画泳道间竖向虚线分隔
        for(let li = 1; li < lanes.length; li++){
          sb.addLine(`PlanLaneSep_${ei}_${li}`, {
            x1: planPxX(laneXs[li]), y1: planPxY(bodyY), x2: planPxX(laneXs[li]), y2: planPxY(bodyY + bodyH),
            stroke: 'CBD5E1', strokeW: 0.5, strokeDash: 'dash',
          });
        }
        lanes.forEach((ln, li) => {
          const lx = laneXs[li];
          const lw = laneWs[li];
          const compact = lw < 92;
          const lblSize = lw < 72 ? 7.2 : (compact ? 7.8 : 8.5);
          if(topOff > 0){
            sb.addRect(`PlanLaneLbl_${ei}_${li}`, {
              x: planPxX(lx), y: planPxY(bodyY), w: planPxW(lw), h: planPxH(topOff),
              fill: 'F8FAFC', stroke: 'CBD5E1', strokeW: 0.45, padX: 0.02, padY: 0, valign: 'ctr',
              paragraphs: [{ text: ln.label || ln.entity || ln.group || '', size: lblSize, bold: true, color: '0057A8', align: 'ctr' }],
            });
          }
          (ln.byBand || []).forEach((cards, bi) => {
            if(!Array.isArray(cards) || !cards.length) return;
            const slotH = availBandH / cards.length;
            const fontBase = lw < 72 ? 5.2 : (compact ? 5.7 : 6.4);
            const subFont = Math.max(4.8, fontBase - 0.5);
            cards.forEach((c, ci) => {
              const cy = bodyY + topOff + bi * availBandH + ci * slotH + 2;
              const ch = Math.max(20, slotH - 4);
              const imgW = lw < 62 ? 0 : Math.min(28, Math.max(16, Math.round(lw * 0.24)));
              if(imgW > 0){
                if(c.image && /^data:image\//.test(c.image)){
                  sb.addImage(`PlanCardImg_${ei}_${li}_${bi}_${ci}`, c.image, { x: planPxX(lx + 2), y: planPxY(cy), w: planPxW(imgW), h: planPxH(ch - 2), dedup: true });
                }else{
                  sb.addRect(`PlanCardWf_${ei}_${li}_${bi}_${ci}`, {
                    x: planPxX(lx + 3), y: planPxY(cy + 2), w: planPxW(imgW - 2), h: planPxH(Math.max(12, ch - 6)),
                    fill: 'E2E8F0', stroke: '94A3B8', strokeW: 0.4, padX: 0, padY: 0,
                  });
                }
              }
              const txtParas = [
                { text: c.model || '', size: fontBase, bold: true, color: '0F172A' },
                ...(c.vol || c.eec ? [{ text: `${c.eec ? c.eec + '/' : ''}${c.vol ? c.vol + 'L' : ''}`, size: subFont, color: '047857', bold: true }] : []),
                ...(c.asp ? [{ text: `ASP:${c.asp}€`, size: subFont, color: '0057A8', bold: true }] : []),
                ...(c.unitsText ? [{ text: `Units:${c.unitsText}`, size: Math.max(4.6, subFont - 0.2), color: 'C2410C' }] : []),
              ];
              const txtX = imgW > 0 ? lx + imgW + 4 : lx + 3;
              const txtW = Math.max(18, lw - (imgW > 0 ? imgW + 6 : 6));
              sb.addRect(`PlanCardTxt_${ei}_${li}_${bi}_${ci}`, {
                x: planPxX(txtX), y: planPxY(cy), w: planPxW(txtW), h: planPxH(ch),
                fill: null, padX: 0.01, padY: 0, valign: 'ctr', paragraphs: txtParas,
              });
            });
          });
        });
        continue;
      }

      if(el.type === 'conclusion' && Array.isArray(d.rows) && d.rows.length){
        const hh = addPlanHeaderBar(sb, x, y, w, d.header || '对标结论', d.headerColor);
        const subH = 22;
        const bodyY = y + hh + 2 + subH;
        const bandH = (h - hh - 2 - subH) / Math.max(1, d.rows.length);
        sb.addRect(`PlanConcSub_${ei}`, {
          x: planPxX(x), y: planPxY(y + hh + 2), w: planPxW(w), h: planPxH(subH),
          fill: 'F8FAFC', stroke: 'CBD5E1', strokeW: 0.5, padX: 0, padY: 0, valign: 'ctr',
          paragraphs: [{ text: d.subHeader || '分档差距', size: 7.5, bold: true, color: '475569', align: 'ctr' }],
        });
        const toneClr = { high: 'C00000', warn: 'B45309', ok: '0A7A3E', muted: '64748B' };
        d.rows.forEach((row, bi) => {
          sb.addRect(`PlanConcBand_${ei}_${bi}`, {
            x: planPxX(x), y: planPxY(bodyY + bi * bandH), w: planPxW(w), h: planPxH(bandH),
            fill: 'FFFFFF', stroke: 'CBD5E1', strokeW: 0.5, strokeDash: 'dash',
            padX: 0.03, padY: 0.02, valign: 'ctr',
            paragraphs: String(row.text || '').split('\n').map(ln => ({
              text: ln || ' ', size: d.fontSize || 7.2, bold: row.tone === 'high' || row.tone === 'ok',
              color: toneClr[row.tone] || planHex(d.color, 'C00000'), align: 'ctr', lineHeight: 1.15,
            })),
          });
        });
        continue;
      }

      if(el.type === 'future_lane'){
        const hh = addPlanHeaderBar(sb, x, y, w, d.header || '27 年阵容', d.headerColor);
        if(Array.isArray(d.byBand) && d.byBand.length){
          const subH = 22;
          const bodyY = y + hh + 2 + subH;
          const bandH = (h - hh - 2 - subH) / Math.max(1, d.byBand.length);
          sb.addRect(`PlanFutSub_${ei}`, {
            x: planPxX(x), y: planPxY(y + hh + 2), w: planPxW(w), h: planPxH(subH),
            fill: 'F8FAFC', stroke: 'CBD5E1', strokeW: 0.5, padX: 0, padY: 0, valign: 'ctr',
            paragraphs: [{ text: d.subHeader || '分档规划', size: 7.5, bold: true, color: '0057A8', align: 'ctr' }],
          });
          d.byBand.forEach((bandCards, bi) => {
            const by = bodyY + bi * bandH;
            if(bi > 0){
              sb.addLine(`PlanFutGrid_${ei}_${bi}`, {
                x1: planPxX(x), y1: planPxY(by), x2: planPxX(x + w), y2: planPxY(by),
                stroke: 'CBD5E1', strokeW: 0.6, strokeDash: 'dash',
              });
            }
            const list = Array.isArray(bandCards) ? bandCards : [];
            const slotH = list.length ? (bandH - 4) / list.length : bandH;
            list.forEach((c, ci) => {
              const cy = by + 2 + ci * slotH;
              const ch = Math.max(22, slotH - 3);
              const imgW = 28;
              if(c.image && /^data:image\//.test(c.image)){
                sb.addImage(`PlanFutImg_${ei}_${bi}_${ci}`, c.image, { x: planPxX(x + 4), y: planPxY(cy + 2), w: planPxW(imgW), h: planPxH(Math.max(16, ch - 4)), dedup: true });
              }else{
                sb.addRect(`PlanFutWf_${ei}_${bi}_${ci}`, {
                  x: planPxX(x + 4), y: planPxY(cy + 2), w: planPxW(imgW - 2), h: planPxH(Math.max(16, ch - 4)),
                  fill: 'DBEAFE', stroke: '64748B', strokeW: 0.4, padX: 0, padY: 0,
                });
              }
              const paras = [
                { text: `${c.model || ''} ${c.price || ''}`.trim(), size: 6.8, bold: true, color: '0F172A' },
                ...(c.specs ? [{ text: String(c.specs).replace(/\n/g, ' '), size: 5.8, color: '334155' }] : []),
                ...(c.hrDate ? [{ text: `HR：${c.hrDate}`, size: 5.8, bold: true, color: '15803D' }] : []),
              ];
              sb.addRect(`PlanFutTxt_${ei}_${bi}_${ci}`, {
                x: planPxX(x + imgW + 6), y: planPxY(cy), w: planPxW(Math.max(30, w - imgW - 10)), h: planPxH(ch),
                fill: null, padX: 0.01, padY: 0, valign: 'ctr', paragraphs: paras,
              });
            });
          });
          continue;
        }
        const cards = Array.isArray(d.cards) ? d.cards : [];
        const bodyY = y + hh + 6;
        const slotH = cards.length ? (h - hh - 12) / cards.length : 80;
        cards.forEach((c, ci) => {
          const cy = bodyY + ci * slotH + 4;
          const ch = Math.max(40, slotH - 10);
          const imgW = 36;
          if(c.image && /^data:image\//.test(c.image)){
            sb.addImage(`PlanFutImg_${ei}_${ci}`, c.image, { x: planPxX(x + 4), y: planPxY(cy + 14), w: planPxW(imgW), h: planPxH(Math.max(26, ch - 18)), dedup: true });
          }else{
            sb.addRect(`PlanFutWf_${ei}_${ci}`, {
              x: planPxX(x + 6), y: planPxY(cy + 18), w: planPxW(imgW - 4), h: planPxH(Math.max(24, ch - 22)),
              fill: 'CBD5E1', stroke: '64748B', strokeW: 0.5, padX: 0, padY: 0,
            });
          }
          const paras = [
            { text: `${c.model || ''}  ${c.price || ''}`.trim(), size: 7, bold: true, color: '0F172A' },
            ...String(c.specs || '').split('\n').map(ln => ({ text: ln, size: 6.2, color: '334155' })),
            ...(c.hrDate ? [{ text: `HR：${c.hrDate}`, size: 6.2, bold: true, color: '15803D' }] : []),
          ];
          sb.addRect(`PlanFutTxt_${ei}_${ci}`, {
            x: planPxX(x + imgW + 8), y: planPxY(cy + 10), w: planPxW(Math.max(30, w - imgW - 12)), h: planPxH(ch - 10),
            fill: null, padX: 0.02, padY: 0, valign: 't', paragraphs: paras,
          });
        });
        continue;
      }

      if(el.type === 'profit_table'){
        const colsMeta = (typeof root !== 'undefined' && root.AnyDPlan && root.AnyDPlan.PROFIT_COLS) ? root.AnyDPlan.PROFIT_COLS : [];
        const headRow = colsMeta.length
          ? colsMeta.map(c => c.label)
          : ['平台', '型号', '产地', '销量', '收入(万欧)', '材料成本', '材料毛利率', '制造费率', '全流程利润率', '环节费率', '环节目标', '零售价', '单台成本', '实际NSV', '目标NSV', '目标成本', '目标毛利', '目标利润率'];
        const rows = Array.isArray(d.rows) ? d.rows : [];
        const tRows = [headRow];
        let prevPlat = '';
        rows.forEach(r => {
          const plat = r.platform === prevPlat ? '' : (r.platform || '');
          if(r.platform) prevPlat = r.platform;
          tRows.push([
            plat, r.model || '', r.origin || '', String(r.units ?? ''),
            String(r.revWan ?? ''), String(r.matCostWan ?? ''), `${r.matMarginPct ?? ''}%`,
            `${r.mfgRate ?? ''}%`, `${r.fullProfitPct ?? ''}%`, `${r.channelRate ?? ''}%`,
            `${r.channelRateTarget ?? ''}%`, String(r.retailPrice ?? ''), String(r.unitCost ?? ''),
            String(r.actualNsv ?? ''), String(r.targetNsv ?? ''), String(r.targetCost ?? ''),
            `${r.targetMargin ?? ''}%`, `${r.targetProfitRate ?? ''}%`,
          ]);
        });
        const totalW = planPxW(w);
        const colW = colsMeta.length ? colsMeta.map(c => Math.round((c.w / colsMeta.reduce((s, x) => s + x.w, 0)) * totalW)) : null;
        const bodyH = Math.max(0.24, Math.min(0.42, ((h / 96) - 0.36) / Math.max(1, tRows.length - 1)));
        const colFills = { 5: 'FCE4D6', 7: 'FCE4D6', 8: 'FCE4D6', 11: 'FCE4D6' };
        sb.addTable(`PlanProfitTbl_${ei}`, {
          x: planPxX(x), y: planPxY(y), w: totalW, h: planPxH(h),
          colWidths: colW, rows: tRows, fontSize: 6.8, headerH: 0.34, rowH: bodyH,
          leftCols: new Set([0, 1]), centerCols: new Set([2]),
          headFill: 'FCE4D6', headColor: '0F172A', headBorder: '334155', headBorderW: 9525,
          colFills, borderColor: '94A3B8', borderW: 6350, cellPadX: 16000, cellPadY: 12000,
        });
        continue;
      }

      // 通用文本/对标结论/问题需求框
      const hh = addPlanHeaderBar(sb, x, y, w, d.header || '', d.headerColor);
      const bodyTop = y + hh + (hh ? 2 : 0);
      const bodyH = Math.max(14, h - hh - (hh ? 2 : 0));
      const paras = [];
      if(el.type === 'issue_box' && d.jumpLabel){
        paras.push({ text: `↗ ${d.jumpLabel}`, size: 8.5, bold: true, color: '0057A8', spaceAfter: 6 });
      }
      String(d.text || '').split('\n').forEach(ln => {
        paras.push({ text: ln || ' ', size: d.fontSize || 10, bold: !!d.bold, color: planHex(d.color, '0F172A'), align: d.align || 'l', lineHeight: 1.25 });
      });
      sb.addRect(`PlanBox_${ei}`, {
        x: planPxX(x), y: planPxY(bodyTop), w: planPxW(w), h: planPxH(bodyH),
        fill: (d.bg && d.bg !== 'transparent') ? planHex(d.bg, 'FFFFFF') : null,
        stroke: (d.border && d.border !== 'transparent') ? planHex(d.border, 'CBD5E1') : null,
        strokeW: d.strokeW || 0.75, strokeDash: d.dash || '',
        padX: 0.06, padY: 0.05, valign: 't', paragraphs: paras,
      });
    }

    slides.push(sb.render());
  }
  return packagePptxSlides(slides, mediaList, deckTitle, appVer);
}

function buildPlanDeckPptxBlob(deck, opt){
  const res = buildPlanDeckPptxBytes(deck, opt);
  return { blob: new Blob([res.bytes], { type: PPTX_MIME }), slides: res.slides, images: res.images };
}

const api = {PPTX_MIME, planLineupSlides, buildReportPptxBytes, buildReportPptxBlob, buildStrategyPptxBytes, buildStrategyPptxBlob, buildLineupPptxBytes, buildLineupPptxBlob, buildOverviewPptxBytes, buildOverviewPptxBlob, buildNpdConceptPptxBytes, buildNpdConceptPptxBlob, buildBoardPptxBytes, buildBoardPptxBlob, buildNpdPortfolioPptxBytes, buildNpdPortfolioPptxBlob, buildPlanDeckPptxBytes, buildPlanDeckPptxBlob};
if(typeof module !== 'undefined' && module.exports) module.exports = api;
else root.AnyDPPT = api;
})(globalThis);
