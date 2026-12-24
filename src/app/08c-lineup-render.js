/* ===== BEGIN 08c-lineup-render.js ===== */
/* AnyD 应用模块 · 08c-lineup-render.js — 撤销、矩阵建模与渲染、参数 PK、全屏演示与活口径卡 */
function luPushUndo(label){
  LU_UNDO.push({lineups:clone(LINEUPS), activeId:LINEUP_ACTIVE, label:String(label||'上一步操作')});
  if(LU_UNDO.length>20) LU_UNDO.shift();
  LU_REDO.length=0;
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
}
function luUndo(){
  const snap=LU_UNDO.pop();
  if(!snap){ toast('暂无可撤销的操作'); return false; }
  LU_REDO.push({lineups:clone(LINEUPS), activeId:LINEUP_ACTIVE, label:snap.label});
  if(LU_REDO.length>20) LU_REDO.shift();
  LINEUPS=snap.lineups;
  LINEUP_ACTIVE=snap.activeId;
  LINEUP_SEL.clear();
  LINEUP_PK_ORDER=[];
  LINEUP_PK_HIDDEN.clear();
  LINEUP_STALE_BANNER=null;
  saveLineups();
  renderLineupTab();
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
  toast('已撤销：'+snap.label);
  return true;
}
function luRedo(){
  const snap=LU_REDO.pop();
  if(!snap){ toast('暂无可重做的操作'); return false; }
  LU_UNDO.push({lineups:clone(LINEUPS), activeId:LINEUP_ACTIVE, label:snap.label});
  if(LU_UNDO.length>20) LU_UNDO.shift();
  LINEUPS=snap.lineups;
  LINEUP_ACTIVE=snap.activeId;
  LINEUP_SEL.clear();
  LINEUP_PK_ORDER=[];
  LINEUP_PK_HIDDEN.clear();
  LINEUP_STALE_BANNER=null;
  saveLineups();
  renderLineupTab();
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
  toast('已重做：'+snap.label);
  return true;
}
function luToastUndo(msg){
  toast(msg,{action:{label:'撤销',fn:luUndo},ms:5500});
}

/* 轻量内嵌输入浮层（替代浏览器原生 prompt，保持沉浸体验） */
function openLineupPromptPop(anchor,opts){
  opts=opts||{};
  const target=(anchor&&anchor.nodeType)?anchor:($('#luPresetBtn')||$('#lineupView'));
  const p=openPop(target,'lu-inline-pop');
  p.innerHTML='';
  const inp=h('input',{
    class:'inp sm',
    value:opts.value||'',
    placeholder:opts.placeholder||'',
    style:'width:100%',
  });
  const commit=()=>{
    const val=inp.value.trim();
    if(!val&&!opts.allowEmpty){ toast('请输入名称'); try{ inp.focus(); }catch{} return; }
    closePop();
    if(opts.onSubmit) opts.onSubmit(val);
  };
  inp.onkeydown=e=>{
    if(e.key==='Enter'){ e.preventDefault(); commit(); }
    else if(e.key==='Escape'){ e.preventDefault(); closePop(); }
  };
  p.append(
    h('div',{class:'pop-h lu-pp-hd'},h('span',null,opts.title||'编辑名称')),
    h('div',{class:'pop-b lu-inline-pop-b'},
      inp,
      opts.hint?h('div',{class:'lu-inline-pop-hint'},opts.hint):null),
    h('div',{class:'pop-f lu-inline-pop-acts'},
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'btn sm ghost',onclick:closePop},'取消'),
      h('button',{type:'button',class:'btn sm primary',onclick:commit},opts.confirmLabel||'确定')));
  placePop(p,target);
  setTimeout(()=>{ try{ inp.focus(); inp.select(); }catch{} },20);
}

function normPriceConfig(raw, fallbackLadder){
  if(raw&&typeof raw==='object'){
    if(raw.mode==='custom'){
      const edges=AnyDLineup.parsePriceEdges(raw.edges);
      if(edges.length) return {mode:'custom', edges};
    }
    if(raw.mode==='step'){
      const step=Math.max(10,Math.min(5000,Number(raw.step)||100));
      const min=raw.min!=null&&raw.min!==''&&Number.isFinite(+raw.min)&&+raw.min>0?+raw.min:null;
      const max=raw.max!=null&&raw.max!==''&&Number.isFinite(+raw.max)&&+raw.max>0?+raw.max:null;
      return {mode:'step', step, min, max};
    }
    if(raw.mode==='ruleset') return {mode:'ruleset'};
    if(raw.mode==='standard'||raw.mode==='entry') return {mode:raw.mode};
  }
  if(fallbackLadder==='ruleset') return {mode:'ruleset'};
  if(fallbackLadder==='entry') return {mode:'entry'};
  if(fallbackLadder==='standard') return {mode:'standard'};
  return {mode:'step', step:100, min:null, max:null};
}
function luPriceSpec(lu){ return normPriceConfig(lu&&lu.priceConfig, lu&&lu.ladder); }

const LU_EMPTY_MODES=[['hide','隐空行','隐藏全部空价位行，排布最紧凑'],['trim','裁首尾','推荐：裁掉首尾空价位行，保留中间空白机会带'],['all','全保留','保留全部价位行，方便跨页逐行对齐']];

/* 三档实体滑块开关：一个白色滑块在 3 档之间丝滑滑动，既支持直接点选，也支持按住左右拖动切换 */
function luMakeTriSlider(options,curVal,onChange,ariaLabel,cls){
  let idx=Math.max(0,options.findIndex(o=>o[0]===curVal));
  const thumb=h('span',{class:'lu-tri-thumb','aria-hidden':'true'});
  const root=h('div',{
    class:'lu-tri'+(cls?' '+cls:''),
    role:'radiogroup',
    'aria-label':ariaLabel||'三档切换',
    style:`--tri-idx:${idx}`,
  },thumb);
  const btns=options.map(([val,label,tip],i)=>{
    const b=h('button',{
      type:'button',
      class:'lu-tri-opt'+(i===idx?' on':''),
      role:'radio',
      'aria-checked':String(i===idx),
      'data-val':val,
      'data-tip':tip||null,
      onclick:e=>{
        if(root._dragMoved){ root._dragMoved=false; return; }
        hideTip();
        if(val!==curVal) onChange(val);
      },
      onkeydown:e=>{
        if(e.key==='ArrowLeft'&&idx>0){ e.preventDefault(); hideTip(); onChange(options[idx-1][0]); }
        else if(e.key==='ArrowRight'&&idx<options.length-1){ e.preventDefault(); hideTip(); onChange(options[idx+1][0]); }
      },
    },label);
    return b;
  });
  root.append(...btns);

  // 按住滑块或轨道左右拖动切换档位（用 window 监听而非提前 setPointerCapture，确保普通单击 100% 触发按钮）
  let dragging=false, startX=0, liveIdx=idx;
  const setVisual=v=>{
    if(root.style&&root.style.setProperty) root.style.setProperty('--tri-idx',String(v));
    const snap=Math.max(0,Math.min(options.length-1,Math.round(v)));
    btns.forEach((b,i)=>b.classList.toggle('on',i===snap));
  };
  const onMove=e=>{
    if(!dragging) return;
    const dx=e.clientX-startX;
    if(!root._dragMoved&&Math.abs(dx)<5) return;
    if(!root._dragMoved){
      root._dragMoved=true;
      root.classList.add('dragging');
      hideTip();
    }
    const rect=root.getBoundingClientRect();
    const slotW=Math.max(1,(rect.width-4)/options.length);
    const rel=(e.clientX-rect.left-2)/slotW-0.5;
    liveIdx=Math.max(0,Math.min(options.length-1,rel));
    setVisual(liveIdx);
  };
  const onUp=()=>{
    if(!dragging) return;
    dragging=false;
    root.classList.remove('dragging');
    window.removeEventListener('pointermove',onMove);
    window.removeEventListener('pointerup',onUp);
    window.removeEventListener('pointercancel',onUp);
    if(root._dragMoved){
      const snap=Math.max(0,Math.min(options.length-1,Math.round(liveIdx)));
      idx=snap;
      setVisual(snap);
      const nextVal=options[snap][0];
      if(nextVal!==curVal) onChange(nextVal);
      setTimeout(()=>{ root._dragMoved=false; },0);
    }
  };
  root.onpointerdown=e=>{
    if(e.button!==0) return;
    dragging=true;
    root._dragMoved=false;
    startX=e.clientX;
    liveIdx=idx;
    window.addEventListener('pointermove',onMove);
    window.addEventListener('pointerup',onUp);
    window.addEventListener('pointercancel',onUp);
  };
  return root;
}
function luCardPrefs(){ return AnyDLineup.normCardPrefs(ls.get('lineupCardPrefs',null)); }
function saveLuCardPrefs(next){ ls.set('lineupCardPrefs',AnyDLineup.normCardPrefs(next)); }
function luEmptyRowsMode(lu){
  if(lu&&['trim','hide','all'].includes(lu.emptyRowsMode)) return lu.emptyRowsMode;
  if(lu&&lu.hideEmptyRows===false) return 'all';
  return luCardPrefs().emptyRowsMode||'trim';
}
function setLuEmptyRowsMode(lu,mode){
  const m=['trim','hide','all'].includes(mode)?mode:'trim';
  lu.emptyRowsMode=m;
  lu.hideEmptyRows=m!=='all';
  const p=luCardPrefs(); p.emptyRowsMode=m; saveLuCardPrefs(p);
  saveLineups();
}
function luPhotoBoxStyle(spec,trueScale){
  const s=spec&&spec.lines?spec:AnyDLineup.buildWireframeSpec(spec);
  const vw=52, vh=98, pad=2;
  const box=AnyDLineup.computeWireframeBox(s,pad,pad,vw-pad*2,vh-pad*2-1,!!trueScale);
  const left=(box.fx/vw*100).toFixed(2);
  const top=(box.fy/vh*100).toFixed(2);
  const width=(box.fw/vw*100).toFixed(2);
  const height=(box.fh/vh*100).toFixed(2);
  return `left:${left}%;top:${top}%;width:${width}%;height:${height}%;object-position:center ${trueScale?'bottom':'center'}`;
}
function luWireframeSvgHtml(spec,scale,trueScale){
  const s=spec&&spec.lines?spec:AnyDLineup.buildWireframeSpec(spec);
  const isBi=!!(s.builtIn||s.dashed);
  const sc=Number(scale)||0.54;
  if(trueScale){
    // 真实物理等比缩放（统一标尺 980×2050 mm，固定画布同底对齐，高矮宽窄一目了然）
    const vw=52, vh=98, pad=2;
    const box=AnyDLineup.computeWireframeBox(s,pad,pad,vw-pad*2,vh-pad*2-1,true);
    const {ox,oy,ow,oh,topH,fx,fy,fw,fh,floorY}=box;
    const x=u=>(fx+u*fw).toFixed(1), y=v=>(fy+v*fh).toFixed(1);
    const sw=Math.max(1.2,Math.min(1.85,fw*0.068));
    const lnHtml=(s.lines||[]).map(l=>`<line x1="${x(l.x1)}" y1="${y(l.y1)}" x2="${x(l.x2)}" y2="${y(l.y2)}" stroke="currentColor" stroke-width="${(sw*(l.w||1)*0.92).toFixed(2)}" stroke-linecap="round"/>`).join('');
    const rcHtml=(s.rects||[]).map(r=>`<rect x="${x(r.x)}" y="${y(r.y)}" width="${(r.w*fw).toFixed(1)}" height="${(r.h*fh).toFixed(1)}" rx="1" fill="var(--lu-wf-sub,#f8fafc)" stroke="currentColor" stroke-width="1"${r.dashed?' stroke-dasharray="2.2 1.6"':''}/>`).join('');
    const cabHtml=isBi
      ? `<rect x="${ox.toFixed(1)}" y="${oy.toFixed(1)}" width="${ow.toFixed(1)}" height="${oh.toFixed(1)}" rx="2.6" fill="var(--lu-wf-cab,#e2e8f0)" stroke="var(--lu-wf-cab-bd,#94a3b8)" stroke-width="1.2"/>`+
        `<rect x="${(ox+0.8).toFixed(1)}" y="${(oy+0.8).toFixed(1)}" width="${Math.max(4,ow-1.6).toFixed(1)}" height="${Math.max(3,topH).toFixed(1)}" rx="1.2" fill="var(--lu-wf-cab-top,#cbd5e1)"/>`
      : '';
    const floorHtml=`<line x1="${pad}" y1="${floorY.toFixed(1)}" x2="${vw-pad}" y2="${floorY.toFixed(1)}" stroke="var(--lu-wf-floor,#cbd5e1)" stroke-width="1.1" stroke-linecap="round"/>`;
    return `<svg class="lu-wf-svg is-scaled${isBi?' is-bi':''}" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMax meet" width="${Math.round(vw*sc)}" height="${Math.round(vh*sc)}" aria-hidden="true">`+
      floorHtml+cabHtml+
      `<rect x="${fx.toFixed(1)}" y="${fy.toFixed(1)}" width="${fw.toFixed(1)}" height="${fh.toFixed(1)}" rx="1.8" fill="var(--lu-wf-fill,#fff)" stroke="currentColor" stroke-width="${sw.toFixed(2)}"/>`+
      lnHtml+rcHtml+`</svg>`;
  }
  const H=84, W=Math.max(28,Math.round(H*(s.aspect||0.42))), pad=1.5;
  if(isBi){
    // 方案 A：外围浅灰橱柜套框 + 顶部柜板 + 内部完整实线冰箱
    const cPadX=5.5, cTop=9, cBot=4.5;
    const ow=W+cPadX*2, oh=H+cTop+cBot;
    const vw=ow+pad*2, vh=oh+pad*2;
    const fx=pad+cPadX, fy=pad+cTop;
    const x=u=>(fx+u*W).toFixed(1), y=v=>(fy+v*H).toFixed(1);
    const lnHtml=(s.lines||[]).map(l=>`<line x1="${x(l.x1)}" y1="${y(l.y1)}" x2="${x(l.x2)}" y2="${y(l.y2)}" stroke="currentColor" stroke-width="${((l.w||1)*1.75).toFixed(2)}" stroke-linecap="round"/>`).join('');
    const rcHtml=(s.rects||[]).map(r=>`<rect x="${x(r.x)}" y="${y(r.y)}" width="${(r.w*W).toFixed(1)}" height="${(r.h*H).toFixed(1)}" rx="1.2" fill="var(--lu-wf-sub,#f8fafc)" stroke="currentColor" stroke-width="1.2"${r.dashed?' stroke-dasharray="2.4 1.8"':''}/>`).join('');
    return `<svg class="lu-wf-svg is-bi" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" width="${Math.round(vw*sc)}" height="${Math.round(vh*sc)}" aria-hidden="true">`+
      `<rect x="${pad}" y="${pad}" width="${ow}" height="${oh}" rx="3" fill="var(--lu-wf-cab,#e2e8f0)" stroke="var(--lu-wf-cab-bd,#94a3b8)" stroke-width="1.3"/>`+
      `<rect x="${pad+1}" y="${pad+1}" width="${ow-2}" height="6.5" rx="1.5" fill="var(--lu-wf-cab-top,#cbd5e1)"/>`+
      `<rect x="${fx}" y="${fy}" width="${W}" height="${H}" rx="1.8" fill="var(--lu-wf-fill,#fff)" stroke="currentColor" stroke-width="2"/>`+
      lnHtml+rcHtml+`</svg>`;
  }
  const vw=W+pad*2, vh=H+pad*2;
  const x=u=>(pad+u*W).toFixed(1), y=v=>(pad+v*H).toFixed(1);
  const lnHtml=(s.lines||[]).map(l=>`<line x1="${x(l.x1)}" y1="${y(l.y1)}" x2="${x(l.x2)}" y2="${y(l.y2)}" stroke="currentColor" stroke-width="${((l.w||1)*1.75).toFixed(2)}" stroke-linecap="round"/>`).join('');
  const rcHtml=(s.rects||[]).map(r=>`<rect x="${x(r.x)}" y="${y(r.y)}" width="${(r.w*W).toFixed(1)}" height="${(r.h*H).toFixed(1)}" rx="1.2" fill="var(--lu-wf-sub,#f8fafc)" stroke="currentColor" stroke-width="1.2"${r.dashed?' stroke-dasharray="2.4 1.8"':''}/>`).join('');
  return `<svg class="lu-wf-svg" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" width="${Math.round(vw*sc)}" height="${Math.round(vh*sc)}" aria-hidden="true">`+
    `<rect x="${pad}" y="${pad}" width="${W}" height="${H}" rx="2.2" fill="var(--lu-wf-fill,#fff)" stroke="currentColor" stroke-width="2"/>`+
    lnHtml+rcHtml+`</svg>`;
}

const LU_FILTER_KEYS=[
  ['fb','自由/嵌入','FB'],
  ['segg','分类大类','SEGG'],
  ['seg','细分类','SEG'],
  ['group','集团','GROUPF'],
  ['brand','品牌','BRAND'],
];
const LU_SPEC_FILTER_KEYS=[
  ['eec','能效等级','EEC'],
  ['width','宽度','WIDTH'],
  ['height','高度段','HEIGHT'],
  ['vol','总容积段','VOL'],
  ['nofrost','无霜','NOFROST'],
  ['mount','安装方式','MOUNT'],
  ['launchy','上市年份','LAUNCHY'],
];
const LU_ALL_FILTER_KEYS=[...LU_FILTER_KEYS, ...LU_SPEC_FILTER_KEYS];
const LU_BASIC_FILTER_KEYS=new Set(LU_FILTER_KEYS.map(x=>x[0]));
const LU_PINNED_FIELD_SET=new Set(['FB','SEGG','SEG','GROUPF','GROUP','BRAND','EEC','WIDTH','HEIGHT','VOL','NOFROST','MOUNT','LAUNCHY']);
const LU_EXTRA_SKIP_SET=new Set(['COUNTRY','MONTH','MODEL','CAT1','CAT2','UNITS','UNITSPCT','EUR','EURPCT','T_Y','T_H','T_Q','T_M','T_MOY']);
const LU_WIDTH_BINS=[57,63,77,87,94];
function luWidthBandLabel(v){
  const m={'<57':'<57 (55级)','57–63':'57–63 (60级)','63–77':'63–77 (70级)','77–87':'77–87 (83级)','87–94':'87–94 (90级)','≥94':'≥94 (100级)'};
  return m[v]||v;
}
function normLineupFilters(raw){
  const out={fb:[], segg:[], seg:[], group:[], brand:[], eec:[], width:[], height:[], vol:[], nofrost:[], mount:[], launchy:[], ranges:{}, extra:{}};
  if(!raw||typeof raw!=='object') return out;
  for(const [k] of LU_ALL_FILTER_KEYS){
    if(Array.isArray(raw[k])) out[k]=[...new Set(raw[k].map(v=>String(v||'').trim()).filter(Boolean))];
  }
  if(raw.ranges&&typeof raw.ranges==='object'){
    for(const [fk,rv] of Object.entries(raw.ranges)){
      if(!rv||typeof rv!=='object') continue;
      const K=String(fk||'').trim().toUpperCase();
      if(!K||LU_EXTRA_SKIP_SET.has(K)) continue;
      let min=(rv.min!=null&&rv.min!==''&&Number.isFinite(+rv.min))?+rv.min:null;
      let max=(rv.max!=null&&rv.max!==''&&Number.isFinite(+rv.max))?+rv.max:null;
      if(min==null&&max==null) continue;
      if(min!=null&&max!=null&&min>max){ const t=min; min=max; max=t; }
      out.ranges[K]={min,max};
    }
  }
  if(raw.extra&&typeof raw.extra==='object'){
    for(const [fk,arr] of Object.entries(raw.extra)){
      if(!Array.isArray(arr)) continue;
      const K=String(fk||'').trim().toUpperCase();
      if(!K||LU_PINNED_FIELD_SET.has(K)||LU_EXTRA_SKIP_SET.has(K)) continue;
      const clean=[...new Set(arr.map(v=>String(v||'').trim()).filter(Boolean))];
      if(clean.length) out.extra[K]=clean;
    }
  }
  // 同一字段的精确区间与离散分段胶囊互斥
  for(const [k,,fk] of LU_ALL_FILTER_KEYS){
    if(out.ranges[fk]) out[k]=[];
  }
  for(const K of Object.keys(out.extra)){
    if(out.ranges[K]) delete out.extra[K];
  }
  return out;
}
function luFormatRange(fk,r){
  if(!r) return '';
  const fd=typeof F==='function'?F(fk):null;
  const rawUnit=(typeof UNITS_OF!=='undefined'&&UNITS_OF[fk])||'';
  const isPct=!!(fd&&fd.pct);
  const unit=isPct?'%':rawUnit;
  const fmtV=v=>{
    const num=isPct?+(v*100).toPrecision(6):v;
    return unit==='€'?`€${num}`:`${num}`;
  };
  const tail=unit&&unit!=='€'?` ${unit}`:'';
  if(r.min!=null&&r.max!=null) return `${fmtV(r.min)}–${fmtV(r.max)}${tail}`;
  if(r.min!=null) return `≥${fmtV(r.min)}${tail}`;
  if(r.max!=null) return `≤${fmtV(r.max)}${tail}`;
  return '';
}
function luActiveFilterEntries(lu){
  const f=normLineupFilters(lu&&lu.filters);
  const out=[];
  const seenRange=new Set();
  for(const [k,lbl,fk] of LU_ALL_FILTER_KEYS){
    const r=f.ranges[fk];
    if(r&&(r.min!=null||r.max!=null)){
      seenRange.add(fk);
      out.push({tab:'spec',kind:'range',key:k,fieldKey:fk,label:lbl,text:luFormatRange(fk,r),count:1,clear:nf=>{ delete nf.ranges[fk]; }});
    }else if(f[k]&&f[k].length){
      const vals=f[k];
      out.push({
        tab:LU_BASIC_FILTER_KEYS.has(k)?'basic':'spec',
        kind:'pinned',key:k,fieldKey:fk,label:lbl,
        text:vals.slice(0,3).join(' / ')+(vals.length>3?` +${vals.length-3}`:''),
        count:vals.length,
        clear:nf=>{ nf[k]=[]; },
      });
    }
  }
  for(const [fk,vals] of Object.entries(f.extra)){
    if(!vals||!vals.length) continue;
    const fd=typeof F==='function'?F(fk):null;
    const lbl=(fd&&(fd.sl||fd.l))||fk;
    out.push({
      tab:'spec',kind:'extra',key:fk,fieldKey:fk,label:lbl,
      text:vals.slice(0,3).join(' / ')+(vals.length>3?` +${vals.length-3}`:''),
      count:vals.length,
      clear:nf=>{ if(nf.extra) delete nf.extra[fk]; },
    });
  }
  for(const [fk,r] of Object.entries(f.ranges)){
    if(seenRange.has(fk)||!r||(r.min==null&&r.max==null)) continue;
    const fd=typeof F==='function'?F(fk):null;
    const lbl=(fd&&(fd.sl||fd.l))||fk;
    out.push({tab:'spec',kind:'range',key:fk,fieldKey:fk,label:lbl,text:luFormatRange(fk,r),count:1,clear:nf=>{ if(nf.ranges) delete nf.ranges[fk]; }});
  }
  return out;
}
function luFilterCount(lu){
  return luActiveFilterEntries(lu).reduce((s,e)=>s+e.count,0);
}
function luFilterTabCounts(lu){
  let basic=0, spec=0;
  for(const e of luActiveFilterEntries(lu)){
    if(e.tab==='basic') basic+=e.count;
    else spec+=e.count;
  }
  return {basic,spec};
}
function luColAxis(lu){
  const a=lu&&(lu.colAxis||lu.axisMode);
  return AnyDLineup.LINEUP_AXES.some(x=>x.id===a)?a:'fb_segg';
}
function luRowAxis(lu){
  const colA=luColAxis(lu);
  let r=lu&&lu.rowAxis;
  if(!AnyDLineup.LINEUP_AXES.some(x=>x.id===r)) r='price';
  if(r===colA) r=colA==='price'?'group':'price';
  return r;
}
function luSubColAxis(lu){
  const colA=luColAxis(lu), rowA=luRowAxis(lu);
  const s=lu&&lu.subColAxis;
  if(!s||!AnyDLineup.LINEUP_AXES.some(x=>x.id===s)) return '';
  if(s===colA||s===rowA) return '';
  return s;
}
function luColOrderKey(lu){
  const colA=luColAxis(lu), subA=luSubColAxis(lu);
  return subA?`${colA}__${subA}`:colA;
}
function luAxisFiltered(lu,axis){
  const f=normLineupFilters(lu&&lu.filters);
  if(axis==='fb') return f.fb.length>0;
  if(axis==='fb_segg') return f.fb.length>0||f.segg.length>0;
  if(axis==='segg') return f.segg.length>0;
  if(axis==='seg') return f.seg.length>0;
  if(axis==='group') return f.group.length>0;
  if(axis==='brand') return f.brand.length>0;
  if(axis==='eec') return f.eec.length>0;
  return false;
}
function normAxisPicks(raw){
  const out={};
  if(!raw||typeof raw!=='object') return out;
  const valid=new Set(AnyDLineup.LINEUP_AXES.map(a=>a.id));
  for(const [k,v] of Object.entries(raw)){
    if(!valid.has(k)||!Array.isArray(v)) continue;
    const clean=[...new Set(v.map(s=>String(s||'').trim()).filter(Boolean))];
    if(clean.length) out[k]=clean;
  }
  return out;
}
function normSeedRule(raw){
  const r=(raw&&typeof raw==='object')?raw:{};
  return {
    perCell:Math.max(1,Math.min(4,Number(r.perCell)||1)),
    rankBy:['units','eur','both'].includes(r.rankBy)?r.rankBy:'both',
  };
}
function luAxisPicksFor(lu,axis){
  if(!lu||!lu.axisPicks||!axis) return [];
  const arr=lu.axisPicks[axis];
  return Array.isArray(arr)?arr:[];
}
function luPickDenomMode(lu){ return lu&&lu.pickDenomMode==='picked'?'picked':'market'; }
function luSeedRule(lu){ return normSeedRule(lu&&lu.seedRule); }
function luHasManualEdits(lu){
  return !!(lu&&Array.isArray(lu.items)&&lu.items.some(it=>(it.members&&it.members.length>1)||String(it.name||'').trim()));
}
function luRankByLabel(rk){ return rk==='units'?'按销量':rk==='eur'?'按销售额':'量额综合'; }
function luBandInfo(lu){
  if(lu&&lu.bandInfo) return AnyDLineup.normBandInfo(lu.bandInfo);
  const saved=ls.get('lineupBandInfo',null);
  return AnyDLineup.normBandInfo(saved);
}
function setLuBandInfo(lu,next){
  const clean=AnyDLineup.normBandInfo(next);
  lu.bandInfo=clean;
  ls.set('lineupBandInfo',clean);
  saveLineups();
  return clean;
}
function luEffectiveFocus(lu){ return String((lu&&lu.focus)||'').trim(); }
function luEngineFilters(lu){
  const f=normLineupFilters(lu&&lu.filters);
  const out=[];
  const seen=new Set();
  for(const [k,,fk] of LU_ALL_FILTER_KEYS){
    const key=fk==='GROUPF'?(F('GROUPF')?'GROUPF':(F('GROUP')?'GROUP':null)):(F(fk)?fk:null);
    if(!key) continue;
    seen.add(key);
    const r=f.ranges[fk];
    if(r&&(r.min!=null||r.max!=null)&&F(key).kind==='num'){
      out.push({key, type:'range', min:r.min, max:r.max, scope:'both'});
    }else if(f[k]&&f[k].length){
      out.push({key, type:'values', values:f[k].slice(), exclude:false, scope:'both'});
    }
  }
  for(const [fk,vals] of Object.entries(f.extra)){
    if(seen.has(fk)||!F(fk)||!vals.length||f.ranges[fk]) continue;
    out.push({key:fk, type:'values', values:vals.slice(), exclude:false, scope:'both'});
  }
  for(const [fk,r] of Object.entries(f.ranges)){
    if(seen.has(fk)||!r||(r.min==null&&r.max==null)) continue;
    const fd=F(fk);
    if(fd&&fd.kind==='num') out.push({key:fk, type:'range', min:r.min, max:r.max, scope:'both'});
  }
  return out;
}

function makeDefaultLineup(name){
  const em=luCardPrefs().emptyRowsMode||'trim';
  const defPer=(DS&&DS.span>=12)?{k:'lastyear'}:{k:'all'};
  return {
    id:'lu_'+uid(), name:name||'默认对阵阵容', title:'',
    axisMode:'fb_segg', colAxis:'fb_segg', subColAxis:'', rowAxis:'price',
    ladder:'step', priceConfig:{mode:'step', step:100, min:null, max:null},
    market:'ALL', period:defPer, focus:'', filters:normLineupFilters(null),
    axisPicks:{}, seedRule:{perCell:1, rankBy:'both'}, pickDenomMode:'market',
    bandInfo:luBandInfo(null), colOrder:{},
    hideEmptyRows:em!=='all', emptyRowsMode:em, items:[], updatedAt:new Date().toISOString(),
  };
}
function activeLineup(){
  if(!LINEUPS.length) LINEUPS=[makeDefaultLineup()];
  let cur=LINEUPS.find(x=>x.id===LINEUP_ACTIVE);
  if(!cur){ cur=LINEUPS[0]; LINEUP_ACTIVE=cur.id; }
  return cur;
}
function loadLineups(){
  const raw=ls.get('lineups',[]);
  const defPer=(DS&&DS.span>=12)?{k:'lastyear'}:{k:'all'};
  LINEUPS=Array.isArray(raw)&&raw.length?raw.filter(x=>x&&typeof x==='object'&&Array.isArray(x.items)).map(x=>{
    const pc=normPriceConfig(x.priceConfig, x.ladder);
    const colOrder={};
    if(x.colOrder&&typeof x.colOrder==='object'){
      for(const [k,v] of Object.entries(x.colOrder)) if(Array.isArray(v)&&v.length) colOrder[k]=v.map(String);
    }
    const validAxes=new Set(AnyDLineup.LINEUP_AXES.map(a=>a.id));
    const colA=validAxes.has(x.colAxis)?x.colAxis:(validAxes.has(x.axisMode)?x.axisMode:'fb_segg');
    let rowA=validAxes.has(x.rowAxis)?x.rowAxis:'price';
    if(rowA===colA) rowA=colA==='price'?'group':'price';
    let subA=validAxes.has(x.subColAxis)?x.subColAxis:'';
    if(subA===colA||subA===rowA) subA='';
    return {
      id:x.id||'lu_'+uid(), name:String(x.name||'未命名对阵'), title:String(x.title||''),
      axisMode:colA, colAxis:colA, subColAxis:subA, rowAxis:rowA,
      ladder:pc.mode,
      priceConfig:pc,
      market:typeof x.market==='string'&&x.market?x.market:'ALL',
      period:x.period&&typeof x.period==='object'&&x.period.k?clone(x.period):clone(defPer),
      focus:typeof x.focus==='string'?x.focus.trim():'',
      filters:normLineupFilters(x.filters),
      axisPicks:normAxisPicks(x.axisPicks),
      seedRule:normSeedRule(x.seedRule),
      pickDenomMode:x.pickDenomMode==='picked'?'picked':'market',
      bandInfo:x.bandInfo?AnyDLineup.normBandInfo(x.bandInfo):null,
      colOrder,
      hideEmptyRows:x.hideEmptyRows!==false,
      emptyRowsMode:['trim','hide','all'].includes(x.emptyRowsMode)?x.emptyRowsMode:undefined,
      items:x.items.filter(it=>it&&(Array.isArray(it.members)&&it.members.length||it.model)).map(it=>{
        const out={ id:it.id||'it_'+uid(), members:[...new Set((it.members||[it.model]).map(String).filter(Boolean))], name:String(it.name||'') };
        if(it.virtual&&typeof it.virtual==='object') out.virtual=clone(it.virtual);
        if(it.image&&typeof it.image==='string') out.image=it.image;
        return out;
      }),
      updatedAt:x.updatedAt||new Date().toISOString(),
    };
  }):[];
  const savedAct=ls.get('lineupActive','');
  LINEUP_ACTIVE=LINEUPS.some(x=>x.id===savedAct)?savedAct:(LINEUPS[0]?.id||'');
  LINEUP_SEL.clear();
  LINEUP_LENSES.clear();
  LINEUP_SPOTLIGHT='';
  LINEUP_PK_ORDER=[];
  LINEUP_PK_HIDDEN.clear();
  updateLineupCount();
}
function saveLineups(){
  const cur=activeLineup(); cur.updatedAt=new Date().toISOString();
  ls.set('lineups',LINEUPS); ls.set('lineupActive',LINEUP_ACTIVE);
  updateLineupCount();
  if(typeof markTabsDirty==='function') markTabsDirty(['lineup']);
}
function updateLineupCount(){
  const el=$('#lineupCount'); if(!el) return;
  el.textContent='';
}
function lineupsContaining(model){
  if(!model) return [];
  return LINEUPS.filter(lu=>lu.items.some(it=>it.members.includes(model)));
}
function isInLineup(model){
  return lineupsContaining(model).length>0;
}
function toggleModelInLineup(luId,model,silent){
  if(!model) return false;
  if(!LINEUPS.length) LINEUPS=[makeDefaultLineup()];
  const target=LINEUPS.find(x=>x.id===luId)||activeLineup();
  const idx=target.items.findIndex(it=>it.members.includes(model));
  let added=false;
  if(idx>=0){
    const it=target.items[idx];
    it.members=it.members.filter(m=>m!==model);
    if(!it.members.length){ target.items.splice(idx,1); if(target.id===LINEUP_ACTIVE) LINEUP_SEL.delete(it.id); }
  }else{
    target.items.push({id:'it_'+uid(), members:[model], name:''});
    added=true;
  }
  target.updatedAt=new Date().toISOString();
  saveLineups();
  if(!silent) toast(added?`已加入「${target.name}」`:`已从「${target.name}」移出 ${model}`);
  if(!$('#lineupView')?.hidden&&target.id===LINEUP_ACTIVE) renderLineupTab();
  return added;
}
function toggleLineupModel(model,silent){
  return toggleModelInLineup(activeLineup().id, model, silent);
}
function addModelsToLineup(models,luId){
  if(!LINEUPS.length) LINEUPS=[makeDefaultLineup()];
  const target=(luId&&LINEUPS.find(x=>x.id===luId))||activeLineup();
  const existing=new Set(target.items.flatMap(it=>it.members));
  let added=0;
  for(const m of models){
    if(m&&!existing.has(m)){ target.items.push({id:'it_'+uid(), members:[m], name:''}); existing.add(m); added++; }
  }
  if(added){ target.updatedAt=new Date().toISOString(); saveLineups(); if(!$('#lineupView')?.hidden&&target.id===LINEUP_ACTIVE) renderLineupTab(); }
  return {added, target};
}
/* 加入对阵选择器：仅 1 个阵容直接一键切换；多个阵容时弹出目标阵容选择菜单 */
function openLineupAssignMenu(anchor,models,onDone){
  const isBatch=Array.isArray(models);
  const list=isBatch?models.filter(Boolean):[models].filter(Boolean);
  if(!list.length){ toast('暂无可加入型号'); return; }
  if(!LINEUPS.length) LINEUPS=[makeDefaultLineup()];
  if(LINEUPS.length<=1){
    const cur=LINEUPS[0];
    if(isBatch){
      const {added}=addModelsToLineup(list,cur.id);
      toast(added?`已将 ${added} 款型号加入「${cur.name}」`:`所选型号均已在「${cur.name}」中`);
    }else{
      toggleModelInLineup(cur.id,list[0],false);
    }
    if(onDone) onDone();
    return;
  }
  const p=openPop(anchor);
  const drawMenu=()=>{
    p.innerHTML='';
    p.append(h('div',{class:'pop-h'},isBatch?`加入 ${list.length} 款型号到对阵`:`将 ${list[0]} 加入到对阵`));
    const body=h('div',{class:'pop-b lu-assign-list'});
    LINEUPS.forEach(lu=>{
      const has=!isBatch&&lu.items.some(it=>it.members.includes(list[0]));
      const row=h('button',{type:'button',class:'item lu-assign-item'+(has?' on':''),onclick:()=>{
        if(isBatch){
          const {added}=addModelsToLineup(list,lu.id);
          closePop();
          toast(added?`已将 ${added} 款加入「${lu.name}」`:`所选型号均已在「${lu.name}」中`);
          if(onDone) onDone();
        }else{
          toggleModelInLineup(lu.id,list[0],false);
          drawMenu();
          if(onDone) onDone();
        }
      }},
        h('span',{class:'lu-as-chk'},isBatch?'＋':(has?'✓':'')),
        h('span',{class:'lu-as-name'},lu.name),
        h('span',{class:'lu-as-cnt'},`${lu.items.length} 系列`));
      body.append(row);
    });
    const foot=h('div',{class:'pop-f lu-assign-foot'},
      h('button',{type:'button',class:'btn sm',onclick:()=>{
        closePop();
        setTimeout(()=>openLineupPromptPop(anchor,{
          title:'新建对阵阵容并加入',
          value:`新对阵 ${LINEUPS.length+1}`,
          placeholder:'输入阵容名称',
          confirmLabel:'创建并加入',
          onSubmit:n=>{
            luPushUndo('新建对阵阵容');
            const nl=makeDefaultLineup(n);
            LINEUPS.push(nl);
            const {added}=addModelsToLineup(list,nl.id);
            LINEUP_ACTIVE=nl.id;
            saveLineups();
            luToastUndo(`已新建「${nl.name}」并加入 ${added} 款型号`);
            if(onDone) onDone();
          },
        }),0);
      }},'＋ 新建对阵并加入'));
    p.append(body,foot);
    placePop(p,anchor);
  };
  drawMenu();
}

/* ---------- 数据提取（对阵页与分析页完全解耦：独立市场、日期、细分类别筛选与关注对象） ---------- */
function luEffectiveMarket(lu){
  const m=lu&&typeof lu.market==='string'&&lu.market?lu.market:'ALL';
  const C=mktCol();
  if(!C||m==='ALL') return 'ALL';
  return C.labels.includes(m)?m:'ALL';
}
function luEffectivePeriod(lu){
  if(lu&&lu.period&&lu.period.k) return lu.period;
  return (DS&&DS.span>=12)?{k:'lastyear'}:{k:'all'};
}
function luIsIndependent(){ return true; }
function luMarketText(lu){
  const m=luEffectiveMarket(lu), C=mktCol();
  if(!C) return '全市场';
  if(m==='ALL') return C.labels.length===1?C.labels[0]:'全部市场';
  return C.labels.includes(m)?m:'全部市场';
}
function luPeriodText(lu){ return periodText(...resolvePeriod(luEffectivePeriod(lu))); }
function withLineupScope(lu,fn,opt){
  opt=opt||{};
  const wantMkt=luEffectiveMarket(lu), prevMkt=CUR_MKT, changed=wantMkt!==prevMkt;
  if(changed){ CUR_MKT=wantMkt; RANKS.clear(); }
  try{
    const cfg=Object.assign(clone(DEFAULT),{
      period:luEffectivePeriod(lu),
      measure:'units',
      bins:Object.assign({},DEFAULT.bins||{},{WIDTH:LU_WIDTH_BINS}),
      filters:opt.ignoreFilters?[]:luEngineFilters(lu),
    });
    return fn(cfg);
  }finally{
    if(changed){ CUR_MKT=prevMkt; RANKS.clear(); }
  }
}

function luInfoCached(model,lu){
  const mkt=luEffectiveMarket(lu);
  const sig=`${DATA_CONTENT_HASH}|${mkt}|${RULE_HASH_CACHE}`;
  if(LU_INFO_CACHE.sig!==sig){ LU_INFO_CACHE.sig=sig; LU_INFO_CACHE.map.clear(); }
  if(!LU_INFO_CACHE.map.has(model)){
    const inf=withLineupScope(lu,()=>modelInfo(model),{ignoreFilters:true});
    LU_INFO_CACHE.map.set(model, inf);
  }
  return LU_INFO_CACHE.map.get(model);
}

function luBuildCurrentMatrix(lu){
  return withLineupScope(lu,cfg=>{
    const mr=modelRank(cfg,[]);
    if(!mr) return {mr:null, matrix:null, hiddenCount:0, hiddenModels:[]};
    const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
    const focusVal=luEffectiveFocus(lu);
    const pc=luPriceSpec(lu);
    const bi=luBandInfo(lu);
    const matrix=AnyDLineup.buildMatrix(lu.items, mr.rows, {
      axisMode:colA,
      colAxis:colA,
      subColAxis:subA,
      rowAxis:rowA,
      pickColKeys:luAxisPicksFor(lu,colA),
      pickSubKeys:subA?luAxisPicksFor(lu,subA):[],
      pickRowKeys:luAxisPicksFor(lu,rowA),
      pickDenomMode:luPickDenomMode(lu),
      bandInfo:bi,
      ladder:pc.mode,
      priceConfig:pc,
      rulesetBands:RULESET&&RULESET.priceBands,
      hideEmptyRows:lu.hideEmptyRows,
      emptyRowsMode:luEmptyRowsMode(lu),
      focusValue:focusVal,
      colOrder:lu.colOrder&&lu.colOrder[luColOrderKey(lu)],
      enrichFn:m=>{ const inf=luInfoCached(m,lu); return inf?inf.attr:{}; },
      photoFn:(m,b)=>luGetModelPhoto(m,b),
    });
    const shownModels=new Set(matrix.cards.flatMap(c=>c.members));
    const totalSavedModels=new Set(lu.items.flatMap(it=>it.members));
    const hiddenModels=[];
    totalSavedModels.forEach(m=>{ if(!shownModels.has(m)) hiddenModels.push(m); });
    return {mr, matrix, hiddenCount:hiddenModels.length, hiddenModels};
  });
}

function luScopeText(lu){
  lu=lu||activeLineup();
  const parts=[luMarketText(lu), luPeriodText(lu)];
  for(const e of luActiveFilterEntries(lu)){
    parts.push(`${e.label}=${e.text}`);
  }
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  let hasPick=false;
  for(const ax of [colA, subA, rowA].filter(Boolean)){
    const pks=luAxisPicksFor(lu,ax);
    if(pks.length){
      hasPick=true;
      parts.push(`对阵${AnyDLineup.axisLabelOf(ax)}=${pks.slice(0,3).join('/')}${pks.length>3?`+${pks.length-3}`:''}`);
    }
  }
  if(hasPick&&luPickDenomMode(lu)==='picked') parts.push('分母:所选合计');
  const foc=luEffectiveFocus(lu);
  if(foc) parts.push(`关注:${foc}`);
  return parts.filter(Boolean).join(' · ');
}
function luDefaultTitle(lu){
  lu=lu||activeLineup();
  const f=normLineupFilters(lu.filters);
  const foc=luEffectiveFocus(lu);
  const segTag=f.seg.length?f.seg.slice(0,2).join('/'):(f.segg.length?f.segg.slice(0,2).join('/'):(f.fb.length?f.fb.join('/'):''));
  const who=foc||(f.group.length?f.group.slice(0,2).join('·'):(f.brand.length?f.brand.slice(0,2).join('·'):luMarketText(lu)));
  return `${who}${segTag?' '+segTag:''} 产品阵容对阵（${luPeriodText(lu)}）`;
}

/* ---------- 系列操作：合并 / 拖拽合系列 / 拆分 / 改名 / 隐藏排查 / 格子直选 / 自动初选 ---------- */
function luMergeSelected(){
  const lu=activeLineup();
  const selIds=[...LINEUP_SEL];
  if(selIds.length<2){ toast('请先勾选至少 2 张要合并为同一系列的卡片'); return; }
  const picked=lu.items.filter(it=>LINEUP_SEL.has(it.id));
  if(picked.length<2) return;
  luPushUndo(`合并 ${picked.length} 张卡片`);
  const members=[...new Set(picked.flatMap(it=>it.members))];
  const firstIdx=lu.items.findIndex(it=>LINEUP_SEL.has(it.id));
  const keep=lu.items.filter(it=>!LINEUP_SEL.has(it.id));
  const merged={id:'it_'+uid(), members, name:''};
  keep.splice(firstIdx,0,merged);
  lu.items=keep;
  LINEUP_SEL.clear();
  saveLineups();
  luToastUndo(`已合并 ${members.length} 款型号为系列：${AnyDLineup.abbrevSeriesName(members)}`);
  renderLineupTab();
}
function luMergePair(fromId,toId){
  if(!fromId||!toId||fromId===toId) return false;
  const lu=activeLineup();
  const fromIdx=lu.items.findIndex(it=>it.id===fromId);
  const toIdx=lu.items.findIndex(it=>it.id===toId);
  if(fromIdx<0||toIdx<0) return false;
  luPushUndo('拖拽合并系列');
  const target=lu.items[toIdx], source=lu.items[fromIdx];
  const members=[...new Set([...target.members, ...source.members])];
  const merged={id:'it_'+uid(), members, name:target.name||''};
  const next=lu.items.filter(it=>it.id!==fromId&&it.id!==toId);
  const insertAt=fromIdx<toIdx?toIdx-1:toIdx;
  next.splice(Math.max(0,insertAt),0,merged);
  lu.items=next;
  LINEUP_SEL.delete(fromId);
  LINEUP_SEL.delete(toId);
  LINEUP_PK_HIDDEN.delete(fromId);
  LINEUP_PK_HIDDEN.delete(toId);
  saveLineups();
  luToastUndo(`已合并 ${members.length} 款型号为系列：${AnyDLineup.abbrevSeriesName(members)}`);
  renderLineupTab();
  return true;
}
function luUnmergeItem(id){
  const lu=activeLineup();
  const idx=lu.items.findIndex(it=>it.id===id);
  if(idx<0||lu.items[idx].members.length<=1) return;
  luPushUndo('拆分合并系列');
  const members=lu.items[idx].members.slice();
  const split=members.map(m=>({id:'it_'+uid(), members:[m], name:''}));
  lu.items.splice(idx,1,...split);
  LINEUP_SEL.delete(id);
  LINEUP_PK_HIDDEN.delete(id);
  saveLineups();
  luToastUndo(`已拆分为 ${members.length} 张独立型号卡`);
  renderLineupTab();
}
function luRenameItem(card,anchor){
  const lu=activeLineup();
  const it=lu.items.find(x=>x.id===card.id); if(!it) return;
  openLineupPromptPop(anchor,{
    title:'自定义系列显示名称',
    value:it.name||card.displayName,
    placeholder:card.displayName,
    hint:'留空并确定则恢复自动按同平台后缀缩写',
    confirmLabel:'保存',
    allowEmpty:true,
    onSubmit:val=>{
      const clean=val.trim();
      if(clean===(it.name||'')) return;
      luPushUndo('修改系列名称');
      it.name=clean;
      saveLineups();
      renderLineupTab();
      luToastUndo(clean?`已改名为「${clean}」`:'已恢复自动系列简称');
    },
  });
}
function luRemoveSelected(){
  const lu=activeLineup();
  const n=LINEUP_SEL.size; if(!n) return;
  luPushUndo(`移除 ${n} 个系列`);
  lu.items=lu.items.filter(it=>!LINEUP_SEL.has(it.id));
  LINEUP_SEL.clear();
  saveLineups();
  luToastUndo(`已移除 ${n} 个系列`);
  renderLineupTab();
}
function luRemoveItem(id){
  const lu=activeLineup();
  const hit=lu.items.find(it=>it.id===id); if(!hit) return;
  luPushUndo(`移出 ${hit.name||AnyDLineup.abbrevSeriesName(hit.members)}`);
  lu.items=lu.items.filter(it=>it.id!==id);
  LINEUP_SEL.delete(id);
  LINEUP_PK_HIDDEN.delete(id);
  saveLineups();
  renderLineupTab();
  luToastUndo(`已移出 ${hit.name||AnyDLineup.abbrevSeriesName(hit.members)}`);
}
function luRemoveHiddenModels(lu,hiddenModels){
  lu=lu||activeLineup();
  const drop=new Set(hiddenModels||[]);
  if(!drop.size) return 0;
  luPushUndo(`清理 ${drop.size} 款不在当前范围的型号`);
  let removed=0;
  const next=[];
  lu.items.forEach(it=>{
    const kept=it.members.filter(m=>{ if(drop.has(m)){ removed++; return false; } return true; });
    if(kept.length) next.push(Object.assign({},it,{members:kept}));
  });
  lu.items=next;
  saveLineups();
  renderLineupTab();
  luToastUndo(`已清理 ${removed} 款不在当前范围的型号`);
  return removed;
}
function openLineupHiddenPop(anchor,lu,hiddenModels){
  const p=openPop(anchor,'wide lu-hidden-pop');
  p.innerHTML='';
  const list=hiddenModels||[];
  p.append(
    h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,`${list.length} 款不在当前统计范围`),
      h('span',{class:'lu-exp-meta'},luMarketText(lu))),
    h('div',{class:'pop-b lu-sp-body'},
      h('div',{class:'lu-inline-pop-hint'},'这些型号已保存在本阵容中，但在当前市场、日期或分析页筛选条件下暂无销量记录，因此暂时隐藏。'),
      h('div',{class:'lu-hidden-list'},...list.slice(0,30).map(m=>h('span',{class:'lu-hidden-tag'},m)),
        list.length>30?h('span',{class:'lu-hidden-tag more'},`+${list.length-30} 款`):null)),
    h('div',{class:'pop-f lu-inline-pop-acts'},
      h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ closePop(); const sb=$('#luScopeBtn'); if(sb) openLineupScopePop(sb,lu); }},'调整市场/日期'),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'btn sm danger-ghost',onclick:()=>{ closePop(); luRemoveHiddenModels(lu,list); }},`清理这 ${list.length} 款`)));
  placePop(p,anchor);
}
function openLineupCellPicker(anchor,lu,mr,col,row,bands){
  if(!mr||!col||!row) return;
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const isRowObj=!!(row&&typeof row==='object'&&row.band&&row.rowKey!=null);
  const bandObj=isRowObj?row.band:row;
  const rowLbl=luBandLabel(bandObj);
  const colFullLbl=col.superGroup?`${col.superGroup} › ${col.label}`:col.label;
  const p=openPop(anchor,'wide lu-cell-pick');
  const draw=()=>{
    p.innerHTML='';
    const inSet=new Set(lu.items.flatMap(it=>it.members));
    const cands=mr.rows.filter(r=>{
      const cm=AnyDLineup.compositeColMetaOf(r,colA,subA,bands);
      if(cm.key!==col.key) return false;
      if(isRowObj){
        const rm=AnyDLineup.axisMetaOf(r,rowA,bands);
        return rm.key===row.rowKey;
      }
      return AnyDLineup.matchPriceBand(r.asp,[bandObj])===0;
    }).sort((a,b)=>(b.u||0)-(a.u||0));
    const top=cands.slice(0,20);
    p.append(
      h('div',{class:'pop-h lu-pp-hd'},
        h('span',null,`${colFullLbl} · ${rowLbl}`),
        h('span',{class:'lu-exp-meta'},`${cands.length} 款可选`)));
    const body=h('div',{class:'pop-b lu-cell-pick-list'});
    if(!top.length){
      body.append(h('div',{class:'lu-inline-pop-hint'},'该横纵交叉格在当前筛选范围内暂无有销量的型号，可放宽分类筛选或打开全量选型库查看。'));
    }else{
      top.forEach(r=>{
        const has=inSet.has(r.model);
        const btn=h('button',{
          type:'button',
          class:'lu-cell-pick-item'+(has?' on':''),
          onclick:()=>{
            if(has){ toast(`「${r.model}」已在当前阵容中`); return; }
            luPushUndo(`补入 ${r.model}`);
            lu.items.push({id:'it_'+uid(), members:[r.model], name:''});
            saveLineups();
            closePop();
            renderLineupTab();
            luToastUndo(`已将 ${r.brand?r.brand+' ':''}${r.model} 补入 ${colFullLbl} · ${rowLbl}`);
          },
        },
          h('span',{class:'lu-cpk-main'},
            h('b',null,r.model),
            h('small',null,`${r.brand||'—'} · ${fmt(r.asp,'eur0')}`)),
          h('span',{class:'lu-cpk-stat'},
            h('em',null,`${AnyDLineup.formatUnitsShort(r.u)} 台`),
            h('i',{class:'lu-cpk-act'},has?'已在':'＋ 补入')));
        body.append(btn);
      });
    }
    p.append(body,
      h('div',{class:'pop-f lu-inline-pop-acts'},
        h('span',{class:'lu-inline-pop-hint'},'按当前范围销量排序，点一下即落位'),
        h('span',{class:'sp'}),
        h('button',{type:'button',class:'link',onclick:()=>{ closePop(); openLineupPicker(); }},'打开全量选型库 →')));
    placePop(p,anchor);
  };
  draw();
}
function luAutoSeed(perCell,rankBy,opt){
  opt=opt||{};
  const lu=activeLineup();
  const mr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
  if(!mr||!mr.rows.length){
    if(opt.preserveOnEmpty){
      LINEUP_STALE_BANNER=null;
      saveLineups();
      renderLineupTab();
      toast(opt.emptyText||'当前筛选范围没有可用型号');
      return;
    }
    toast('当前筛选范围没有可用型号');
    return;
  }
  const rule=luSeedRule(lu);
  const pcNum=Math.max(1,Math.min(4,Number(perCell!=null?perCell:rule.perCell)||1));
  const rk=['units','eur','both'].includes(rankBy)?rankBy:rule.rankBy;
  if(!opt.keepRule) lu.seedRule=normSeedRule({perCell:pcNum,rankBy:rk});
  const pc=luPriceSpec(lu);
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu), foc=luEffectiveFocus(lu);
  const hasFilter=luFilterCount(lu)>0;
  const hasSuperFilter=luAxisFiltered(lu,colA), hasSubFilter=subA?luAxisFiltered(lu,subA):false;
  const pickColKeys=luAxisPicksFor(lu,colA), pickSubKeys=subA?luAxisPicksFor(lu,subA):[], pickRowKeys=luAxisPicksFor(lu,rowA);
  if(opt.fillOnly&&lu.items.length){
    const {matrix}=luBuildCurrentMatrix(lu);
    const excludeCells=new Set();
    const includeCols=new Set();
    const includeSuperCols=new Set();
    const includeRows=new Set();
    if(matrix&&matrix.cols){
      matrix.cols.forEach(c=>{ if(c.superKey) includeSuperCols.add(c.superKey); });
    }
    if(matrix&&matrix.cards){
      matrix.cards.forEach(c=>{
        excludeCells.add(`${c.colKey}@@${c.rowKey}`);
        includeCols.add(c.colKey);
        includeRows.add(c.rowKey);
      });
    }
    const excludeModels=new Set(lu.items.flatMap(it=>it.members));
    const picked=AnyDLineup.autoPickTopPerCell(mr.rows,{
      axisMode:colA, colAxis:colA, subColAxis:subA, rowAxis:rowA, ladder:pc.mode, priceConfig:pc, rulesetBands:RULESET&&RULESET.priceBands,
      bands:matrix&&matrix.bands, includeCols, includeSuperCols, includeRows, excludeCells, excludeModels,
      pickColKeys, pickSubKeys, pickRowKeys,
      hasFilter, hasSuperFilter, hasSubFilter,
      perCell:pcNum, rankBy:rk, focusValue:foc,
    });
    LINEUP_STALE_BANNER=null;
    if(!picked.length){
      if(opt.skipUndo){
        saveLineups(); renderLineupTab();
        luToastUndo(opt.toastText||'已更新定向对阵设置（保留原有阵容）');
      }else{
        toast('当前矩阵已无更多可补齐的空缺格');
      }
      return;
    }
    if(!opt.skipUndo) luPushUndo(`补齐 ${picked.length} 个空缺格`);
    picked.forEach(p=>lu.items.push({id:'it_'+uid(), members:p.members, name:''}));
    saveLineups();
    renderLineupTab();
    luToastUndo(opt.toastText||`已保留原有阵容并补齐 ${picked.length} 个空缺格`);
    return;
  }
  if(!opt.skipUndo){
    if(lu.items.length) luPushUndo('自动选品替换');
    else luPushUndo('一键生成阵容');
  }
  const picked=AnyDLineup.autoPickTopPerCell(mr.rows,{
    axisMode:colA, colAxis:colA, subColAxis:subA, rowAxis:rowA, ladder:pc.mode, priceConfig:pc, rulesetBands:RULESET&&RULESET.priceBands,
    pickColKeys, pickSubKeys, pickRowKeys,
    hasFilter, hasSuperFilter, hasSubFilter,
    perCell:pcNum, rankBy:rk, focusValue:foc,
  });
  LINEUP_STALE_BANNER=null;
  if(opt.preserveOnEmpty&&!picked.length){
    saveLineups();
    renderLineupTab();
    if(!opt.silent) luToastUndo(opt.emptyText||`${opt.toastText||'已更新维度'}（当前限定下暂无可自动选入的型号）`);
    return;
  }
  lu.items=picked.map(p=>({id:'it_'+uid(), members:p.members, name:''}));
  LINEUP_SEL.clear();
  LINEUP_LENSES.clear();
  LINEUP_SPOTLIGHT='';
  LINEUP_PK_ORDER=[];
  LINEUP_PK_HIDDEN.clear();
  saveLineups();
  renderLineupTab();
  if(!opt.silent){
    luToastUndo(opt.toastText||(subA
      ?`已按三维（${AnyDLineup.axisLabelOf(colA)}×${AnyDLineup.axisLabelOf(subA)}×${AnyDLineup.axisLabelOf(rowA)}）生成 ${lu.items.length} 个型号（每格 Top ${pcNum} · ${luRankByLabel(rk)}）`
      :`已按当前规则生成 ${lu.items.length} 个主力型号（每格 Top ${pcNum} · ${luRankByLabel(rk)}）`));
  }
}

/* 顶端「刷新」按钮：按当前市场、期间、筛选分类与限选重新拉卡排布全部实际列（支持单步撤销） */
function luRefreshByFilters(lu){
  lu=lu||activeLineup();
  const rule=luSeedRule(lu);
  LINEUP_STALE_BANNER=null;
  luPushUndo('按当前筛选刷新对阵');
  luAutoSeed(rule.perCell,rule.rankBy,{
    skipUndo:true,
    keepRule:true,
    preserveOnEmpty:true,
    toastText:`已按当前筛选刷新对阵（每格 Top ${rule.perCell} · ${luRankByLabel(rule.rankBy)}）`,
    emptyText:'当前筛选范围没有可展示的型号',
  });
  if((typeof WEB!=='undefined'&&WEB&&WEB.fs)||PHOTO_FS){
    luSyncPhotosFromFolder({silent:true}).then(r=>{
      if(r&&r.added&&!$('#lineupView')?.hidden) renderLineupTab();
    }).catch(()=>{});
  }
}

/* 维度或细分类切换后的智能刷新：无手工合并/改名则自动按现行规则重生成；有手工编辑则保护原卡片并弹出轻横幅 */
function luAfterDimensionChange(lu,reason,opt){
  opt=opt||{};
  LINEUP_SEL.clear();
  LINEUP_PK_ORDER=[];
  LINEUP_PK_HIDDEN.clear();
  const rule=luSeedRule(lu);
  if(!lu.items.length){
    if(opt.seedWhenEmpty){
      luAutoSeed(rule.perCell,rule.rankBy,{skipUndo:true,keepRule:true,preserveOnEmpty:true,toastText:`${reason}，已自动生成每格 Top ${rule.perCell}`});
    }else{
      LINEUP_STALE_BANNER=null;
      saveLineups();
      renderLineupTab();
      luToastUndo(reason);
    }
    return;
  }
  if(!luHasManualEdits(lu)){
    luAutoSeed(rule.perCell,rule.rankBy,{
      skipUndo:true,
      keepRule:true,
      preserveOnEmpty:true,
      toastText:`${reason}，已自动刷新为每格 Top ${rule.perCell}`,
      emptyText:`${reason}（当前范围暂无匹配型号）`,
    });
    return;
  }
  LINEUP_STALE_BANNER={luId:lu.id, reason:String(reason||'维度或分类已切换')};
  saveLineups();
  renderLineupTab();
  luToastUndo(`${reason}（检测到手工合并/改名，已保留原卡片）`);
}

function parseBulkModelPaste(text, rows){
  const rawTokens=String(text||'').split(/[\r\n,;\t，；]+/).map(s=>s.trim()).filter(Boolean);
  const uniq=[...new Set(rawTokens)];
  const byNorm=new Map();
  (rows||[]).forEach(r=>{
    const m=String(r.model||'');
    byNorm.set(m.toLowerCase(),m);
    const compact=m.toLowerCase().replace(/[\s\-_/]+/g,'');
    if(!byNorm.has(compact)) byNorm.set(compact,m);
  });
  const matched=[], missed=[];
  uniq.forEach(tok=>{
    const low=tok.toLowerCase(), compact=low.replace(/[\s\-_/]+/g,'');
    const hit=byNorm.get(low)||byNorm.get(compact)||((rows||[]).find(r=>String(r.model||'').toLowerCase().includes(low))||{}).model;
    if(hit){ if(!matched.includes(hit)) matched.push(hit); }
    else missed.push(tok);
  });
  return {total:uniq.length, matched, missed};
}
function openLineupPicker(){
  const lu=activeLineup();
  const mr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
  if(!mr||!mr.rows.length){ toast('当前筛选范围没有可选型号'); return; }
  const box=$('#modalBody'); disposeCharts(box); $('#modal .modal-box').classList.add('xl'); box.innerHTML='';
  const q=h('input',{class:'inp',placeholder:'搜索型号 / 品牌 / 集团 / 分类（空格分隔多个词）',style:'flex:1;min-width:220px'});
  const cnt=h('span',{class:'cnt'});
  const list=h('div',{class:'table-wrap',style:'max-height:52vh;margin-top:8px'});
  const pasteWrap=h('div',{style:'display:none;margin-top:8px;padding:10px;border:1px solid var(--bd);border-radius:10px;background:var(--bg2,rgba(148,163,184,.06))'});
  const pasteTa=h('textarea',{rows:4,placeholder:'从 Excel 复制一列型号粘贴到这里（支持换行、逗号、制表符分隔）…',style:'width:100%;padding:8px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--ink);font-family:var(--font-mono,monospace);font-size:12px'});
  const pasteMsg=h('div',{class:'note',style:'margin:6px 0 0'},'支持精确匹配与去空格模糊匹配');
  pasteWrap.append(
    pasteTa,
    h('div',{style:'display:flex;align-items:center;gap:8px;margin-top:6px'},
      h('button',{type:'button',class:'btn sm primary',onclick:()=>{
        const r=parseBulkModelPaste(pasteTa.value,mr.rows);
        if(!r.total){ pasteMsg.textContent='请先粘贴至少一个型号'; return; }
        const {added}=r.matched.length?addModelsToLineup(r.matched,lu.id):{added:0};
        pasteMsg.textContent=`识别 ${r.total} 项：命中 ${r.matched.length} 款（新入阵 ${added} 款）`+(r.missed.length?`；未命中 ${r.missed.length} 项：${r.missed.slice(0,8).join('、')}${r.missed.length>8?' 等':''}`:'');
        if(added) toast(`已批量入阵 ${added} 款型号`);
        draw();
      }},'识别并批量加入对阵'),
      h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ pasteTa.value=''; pasteMsg.textContent='已清空'; }},'清空'),
      pasteMsg));
  const pasteToggle=h('button',{type:'button',class:'btn sm',onclick:()=>{
    const open=pasteWrap.style.display==='none';
    pasteWrap.style.display=open?'block':'none';
    pasteToggle.classList.toggle('on',open);
    if(open) setTimeout(()=>pasteTa.focus(),20);
  }},'📋 批量粘贴型号');
  let curRows=[];
  const draw=()=>{
    const inSet=new Set(lu.items.flatMap(it=>it.members));
    const toks=q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    curRows=toks.length?mr.rows.filter(r=>{ const hay=`${r.model} ${r.brand} ${r.group} ${r.seg} ${r.segg||''} ${r.fb||''} ${r.eec||''} ${r.launch||''} ${r.width||''}`.toLowerCase(); return toks.every(t=>hay.includes(t)); }):mr.rows;
    cnt.textContent=`匹配 ${nf0.format(curRows.length)} 款 · 已在阵容 ${inSet.size} 款`;
    const top=curRows.slice(0,150);
    const tbl=h('table',{class:'tbl'});
    tbl.innerHTML=`<thead><tr><th style="width:36px">选</th><th>#</th><th class="l">型号</th><th class="l">品牌</th><th class="l">分类</th><th>F/B</th><th>均价</th><th>销量</th><th>销售额</th></tr></thead>`;
    const tb=h('tbody');
    top.forEach(r=>{
      const on=inSet.has(r.model);
      const cb=h('input',{type:'checkbox',checked:on});
      const tr=h('tr',{class:on?'sel':''},
        h('td',null,cb),
        h('td',null,String(r.rankU)),
        h('td',{class:'l'},h('b',null,r.model)),
        h('td',{class:'l'},r.brand||'—'),
        h('td',{class:'l'},r.seg||'—'),
        h('td',null,r.fb||'—'),
        h('td',null,fmt(r.asp,'eur0')),
        h('td',null,fmt(r.u,'int')),
        h('td',null,fmt(r.e,'eur')));
      const flip=()=>{ toggleLineupModel(r.model,true); draw(); };
      cb.onchange=flip;
      tr.onclick=e=>{ if(e.target!==cb) flip(); };
      tb.append(tr);
    });
    tbl.append(tb);
    list.innerHTML=''; list.append(tbl);
  };
  q.oninput=debounce(draw,90);
  const bar=h('div',{class:'mtool'},q,
    pasteToggle,
    h('button',{class:'btn sm',onclick:()=>{ const {added}=addModelsToLineup(curRows.slice(0,12).map(r=>r.model),lu.id); toast(added?`已批量加入前 ${added} 款型号`:'前 12 款均已在阵容中'); draw(); }},'＋ 加入当前前 12'),
    cnt);
  box.append(h('h2',null,'挑选型号加入对阵'),h('p',{class:'note'},`当前范围：${luScopeText(lu)}`),bar,pasteWrap,list,
    h('div',{style:'display:flex;justify-content:flex-end;margin-top:10px'},h('button',{class:'btn primary',onclick:()=>closeModal()},'完成')));
  MODAL_ON_CLOSE=()=>{ if(!$('#lineupView')?.hidden) renderLineupTab(); };
  draw();
  $('#modal').hidden=false;
  setTimeout(()=>q.focus(),30);
}
/* ---------- 点击卡片弹出实时型号详情（820px 紧凑两栏档案卡，无双层白框，支持合并系列切换成员） ---------- */
function openLineupCardModal(card,mr,lu){
  lu=lu||activeLineup();
  const box=$('#modalBody'), shell=$('#modal .modal-box');
  disposeCharts(box);
  shell.classList.remove('xl','lu-cal-sheet','lu-photo-sheet');
  shell.classList.add('card-sheet');
  box.innerHTML='';
  const rowMap=new Map((mr?.rows||[]).map(r=>[r.model,r]));
  const st={fam:'u',inModal:true,wide:true,period:luEffectivePeriod(lu),cardChart:null,cardRO:null};
  const cardHost=h('div',{class:'mcard lu-modal-card mc-wide'});
  const photoBar=h('div',{class:'lu-card-photo-bar'});
  let activeModel=card.repModel;

  const drawPhotoBar=()=>{
    photoBar.innerHTML='';
    const row=rowMap.get(activeModel);
    const brand=(row&&row.brand)||card.brand||'';
    const curImg=luGetModelPhoto(activeModel);
    const vCnt=luGetModelPhotoCount(activeModel);
    const fInp=h('input',{type:'file',accept:'image/*',hidden:true});
    const setBlob=async b=>{
      if(!b) return;
      const comp=await luCompressImageBlob(b,{maxSide:480,trimWhite:LU_PHOTO_TRIM_WHITE});
      await luSetModelPhoto(activeModel,brand,comp,{source:'cardModal'});
      toast(`已为「${activeModel}」更新实物图`);
      showMember(activeModel);
      if(!$('#lineupView')?.hidden) renderLineupTab();
    };
    fInp.onchange=()=>{ if(fInp.files&&fInp.files[0]) setBlob(fInp.files[0]); fInp.value=''; };
    photoBar.append(...[
      fInp,
      h('span',{class:'lu-cpb-none'+(curImg?' ok':'')},curImg?(vCnt>1?'已配关门/开门':'已配实物图'):'线框图'),
      h('span',{class:'lu-cpb-hint'},`型号 ${activeModel} · 点图查看关门/开门图，或 ⌘/Ctrl+V 贴图`),
      h('span',{class:'sp'}),
      curImg?h('button',{type:'button',class:'btn sm',onclick:()=>openModelPhotoLightbox({model:activeModel,brand,fallbackUrl:curImg,onChanged:()=>showMember(activeModel)})},'🔍 大图 / 关门·开门'):null,
      h('a',{class:'btn sm ghost',href:luSearchPhotoUrl(brand,activeModel),target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗'),
      h('button',{type:'button',class:'btn sm',onclick:()=>fInp.click()},curImg?'替换封面图':'上传实物图'),
      curImg?h('button',{type:'button',class:'btn sm danger-ghost',onclick:async()=>{
        await luDeleteModelPhoto(activeModel);
        toast(`已清除「${activeModel}」实物图`);
        showMember(activeModel);
        if(!$('#lineupView')?.hidden) renderLineupTab();
      }},'清除'):null,
    ].filter(Boolean));
  };

  const onModalPaste=async e=>{
    if($('#modal').hidden||LB_STATE.open) return;
    const items=e.clipboardData&&e.clipboardData.items;
    if(!items) return;
    for(const it of items){
      if(it.type&&it.type.startsWith('image/')){
        const f=it.getAsFile&&it.getAsFile();
        if(f){
          e.preventDefault();
          const row=rowMap.get(activeModel);
          const comp=await luCompressImageBlob(f,{maxSide:480,trimWhite:LU_PHOTO_TRIM_WHITE});
          await luSetModelPhoto(activeModel,(row&&row.brand)||card.brand||'',comp,{source:'paste'});
          toast(`已为「${activeModel}」粘贴产品实物图`);
          showMember(activeModel);
          if(!$('#lineupView')?.hidden) renderLineupTab();
          return;
        }
      }
    }
  };
  if(typeof document!=='undefined'&&document.addEventListener) document.addEventListener('paste',onModalPaste);
  MODAL_ON_CLOSE=()=>{
    if(typeof document!=='undefined'&&document.removeEventListener) document.removeEventListener('paste',onModalPaste);
  };

  const showMember=m=>{
    activeModel=m;
    drawPhotoBar();
    const row=rowMap.get(m);
    if(!row){ cardHost.innerHTML='<p class="note">该型号在当前筛选范围暂无数据</p>'; return; }
    withLineupScope(lu,()=>renderModelCard(cardHost,row,st));
  };
  if(card.members.length>1){
    const bar=h('div',{class:'lu-mem-bar'},h('span',{class:'note'},`合并系列（${card.members.length} 款成员 · 总销量 ${fmt(card.u,'int')} 台 · 加权均价 ${fmt(card.asp,'eur0')}）：`));
    card.members.forEach((m,i)=>{
      const b=h('button',{class:'chipb'+(i===0?' on':''),onclick:e=>{ $$('.chipb',bar).forEach(x=>x.classList.remove('on')); e.currentTarget.classList.add('on'); showMember(m); }},m);
      bar.append(b);
    });
    box.append(bar);
  }
  box.append(photoBar,cardHost);
  showMember(card.repModel);
  $('#modal').hidden=false;
}
function renderLineupMatrix(host,lu,mr,matrix,hiddenCount,hiddenModels){
  hiddenModels=hiddenModels||[];
  if(!lu.items.length){
    // 用矩阵骨架示意图代替冗长说明文字，一眼看懂二维价格对阵形态
    const skel=h('div',{class:'lu-skel','aria-hidden':'true'},
      h('div',{class:'lu-skel-hd'},h('span',null,'EUR'),h('span',null,'BM 下冷冻'),h('span',null,'TM 上冷冻'),h('span',null,'MD 多门')),
      ...[
        ['€800+',[1,0,1]],
        ['€500–800',[2,1,1]],
        ['€350–500',[2,2,0]],
      ].map(([b,cols])=>h('div',{class:'lu-skel-row'},
        h('em',null,b),
        ...cols.map(cnt=>h('div',{class:'lu-skel-cell'},
          ...Array.from({length:cnt},(_,k)=>h('i',{class:'lu-skel-card c'+((k+b.length)%3)})))))));
    host.append(h('div',{class:'lu-empty'},
      skel,
      h('h3',null,'构建二维产品对阵'),
      h('div',{class:'lu-empty-acts'},
        h('button',{class:'btn primary',onclick:()=>luAutoSeed(1,'both')},'✨ 一键生成阵容（每格 Top 1）'),
        h('button',{class:'btn',onclick:()=>luAutoSeed(2,'both')},'每格 Top 2'),
        h('button',{class:'btn',onclick:openLineupPicker},'＋ 手动选型'))));
    return;
  }
  if(!matrix.cards.length){
    const rule=luSeedRule(lu);
    host.append(h('div',{class:'lu-empty compact'},
      h('h3',null,'当前范围暂无命中型号'),
      hiddenModels.length?h('p',{class:'note'},`阵容中已有 ${hiddenModels.length} 款型号在当前市场/日期/分类下无销量记录`):null,
      h('div',{class:'lu-empty-acts'},
        h('button',{class:'btn primary',onclick:()=>luAutoSeed(rule.perCell,rule.rankBy)},`✨ 按新范围重生成（Top ${rule.perCell}）`),
        h('button',{class:'btn',onclick:e=>{ const sb=$('#luScopeBtn'); if(sb) openLineupScopePop(sb,lu); else setTab('explore'); }},'调整市场/日期'),
        hiddenModels.length?h('button',{class:'btn',onclick:e=>openLineupHiddenPop(e.currentTarget,lu,hiddenModels)},`查看 ${hiddenModels.length} 款隐藏型号`):null,
        h('button',{class:'btn',onclick:openLineupPicker},'＋ 重新选型'))));
    return;
  }

  // 统计当前矩阵中的品牌分布与多维透视镜，支持正交叠加高亮
  const brandCnt=new Map();
  matrix.cards.forEach(c=>{ const b=c.brand||'其他'; brandCnt.set(b,(brandCnt.get(b)||0)+1); });
  const brands=[...brandCnt.entries()].sort((a,b)=>b[1]-a[1]);
  if(LINEUP_SPOTLIGHT&&!brandCnt.has(LINEUP_SPOTLIGHT)) LINEUP_SPOTLIGHT='';

  const [, hiIdx]=resolvePeriod(luEffectivePeriod(lu));
  const refYm=(DS&&Number.isFinite(DS.baseA)&&Number.isFinite(hiIdx))?ymOfA(DS.baseA+hiIdx):null;
  const lensCtx={refYm};
  const lensSummary=AnyDLineup.summarizeSpotlightLenses(matrix.cards,lensCtx);
  const visibleLenses=lensSummary.filter(l=>l.count>0||LINEUP_LENSES.has(l.id));
  const hasSpotFilter=!!(LINEUP_SPOTLIGHT||LINEUP_LENSES.size);
  const cardSpotMatch=card=>(!LINEUP_SPOTLIGHT||(card.brand||'其他')===LINEUP_SPOTLIGHT)&&AnyDLineup.matchSpotlightLenses(card,LINEUP_LENSES,lensCtx);
  const hitCount=hasSpotFilter?matrix.cards.reduce((s,c)=>s+(cardSpotMatch(c)?1:0),0):matrix.cards.length;

  const defTitle=luDefaultTitle(lu);
  const title=lu.title.trim()||defTitle;
  const board=h('section',{class:'lu-board'});

  // 就地可编辑看板主标题（消除顶栏重复标题输入框，带明确悬浮与编辑图标提示）
  const titleInp=h('input',{
    class:'lu-board-title-inp',
    value:lu.title,
    placeholder:defTitle,
    title:'点击直接编辑演示标题（回车保存，留空自动按市场与期间生成）',
    'aria-label':'演示标题',
  });
  const commitTitle=()=>{
    const next=titleInp.value.trim();
    if(next===(lu.title||'')) return;
    luPushUndo('修改对阵标题');
    lu.title=next;
    saveLineups();
    const presEl=$('.lu-pres-title');
    if(presEl) presEl.textContent=next||defTitle;
  };
  titleInp.onchange=commitTitle;
  titleInp.onkeydown=e=>{
    if(e.key==='Enter'){ e.preventDefault(); titleInp.blur(); }
    else if(e.key==='Escape'){ titleInp.value=lu.title||''; titleInp.blur(); }
  };
  const titleWrap=h('div',{class:'lu-board-title-wrap'},
    titleInp,
    h('span',{class:'lu-title-ic','aria-hidden':'true'},'✎'));

  const hiddenChip=hiddenCount?h('button',{
    type:'button',
    class:'lu-hidden-chip',
    title:'查看不在当前统计范围的型号清单，支持一键清理',
    onclick:e=>openLineupHiddenPop(e.currentTarget,lu,hiddenModels),
  },`⚠ ${hiddenCount} 款不在当前范围 ▾`):null;

  const spotActiveTxt=LINEUP_SPOTLIGHT
    ?`${LINEUP_SPOTLIGHT}${LINEUP_LENSES.size?` +${LINEUP_LENSES.size}`:''}`
    :(LINEUP_LENSES.size?`透视 (${LINEUP_LENSES.size})`:'聚焦透视');
  const spotTrigger=(brands.length>=2||visibleLenses.length)?h('div',{class:'lu-board-spot-acts'},
    hasSpotFilter?h('span',{class:'lu-lens-hit'+(hitCount===0?' zero':'')},`命中 ${hitCount}/${matrix.cards.length}`):null,
    h('button',{
      id:'luSpotBtn',
      type:'button',
      class:'btn sm ghost lu-spot-trigger'+(hasSpotFilter?' on':''),
      title:'按品牌高亮或叠加多维透视镜（新品、高能效、爆款等）',
      onclick:e=>openLineupSpotlightPop(e.currentTarget,lu,brands,visibleLenses,lensSummary,matrix.cards.length),
    },`✦ ${spotActiveTxt} ▾`),
    hasSpotFilter?h('button',{type:'button',class:'link lu-spot-reset',onclick:()=>{ LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_LENS_OPEN=false; renderLineupTab(); }},'重置'):null):null;

  const metaTxt=matrix.subColAxis
    ?`${matrix.superGroups.length} 组 · ${matrix.cols.length} 列 · ${matrix.seriesCount} 系列 · ${matrix.memberCount} 款`
    :`${matrix.cols.length} 列 · ${matrix.seriesCount} 系列 · ${matrix.memberCount} 款`;

  let colCapHint=null;
  const colA0=luColAxis(lu), subA0=luSubColAxis(lu);
  if(luFilterCount(lu)===0&&!luAxisPicksFor(lu,colA0).length&&!(subA0&&luAxisPicksFor(lu,subA0).length)&&matrix.cols.length>=20&&mr&&mr.rows&&mr.rows.length){
    const allColKeys=new Set();
    for(const r of mr.rows) allColKeys.add(AnyDLineup.compositeColMetaOf(r,colA0,subA0,matrix.bands).key);
    if(allColKeys.size>30&&matrix.cols.length<allColKeys.size){
      colCapHint=h('span',{class:'lu-board-stat',title:'未设筛选与限选且总列超 30 列时默认按销量保底展示前 24 列防卡顿'},`（共 ${allColKeys.size} 列，已展示前 ${matrix.cols.length} 列，可用筛选/限选展开）`);
    }
  }

  board.append(h('div',{class:'lu-board-hd'},
    h('div',{class:'lu-board-tl'},
      titleWrap,
      h('span',{class:'lu-board-stat'},metaTxt),
      colCapHint,
      hiddenChip),
    spotTrigger));

  if(LINEUP_STALE_BANNER&&LINEUP_STALE_BANNER.luId===lu.id){
    const rule=luSeedRule(lu);
    board.append(h('div',{class:'lu-stale-bar',role:'status'},
      h('span',{class:'lu-stale-msg'},`⚠ ${LINEUP_STALE_BANNER.reason} — 检测到本阵容含手工合并或重命名，已保留原卡片`),
      h('div',{class:'lu-stale-acts'},
        h('button',{type:'button',class:'btn sm primary',onclick:()=>{ LINEUP_STALE_BANNER=null; luAutoSeed(rule.perCell,rule.rankBy); }},`按新维度重生成（Top ${rule.perCell}）`),
        h('button',{type:'button',class:'btn sm',onclick:()=>{ LINEUP_STALE_BANNER=null; luAutoSeed(rule.perCell,rule.rankBy,{fillOnly:true}); }},'仅补齐空缺'),
        h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ LINEUP_STALE_BANNER=null; renderLineupTab(); }},'保持现状'))));
  }

  const prefs=luCardPrefs();
  const vm=prefs.visualMode||(prefs.wireframe?'photo_wf':'none');
  const allowPhoto=vm==='photo_wf'||vm==='photo';
  const allowWf=vm==='photo_wf'||vm==='wf';
  const hasAnyVisual=allowWf||(allowPhoto&&matrix.cards.some(c=>c.image));
  const showBrand=AnyDLineup.cardShowBrand(prefs,{multiBrand:matrix.multiBrand});
  const extraFields=Math.max(0,prefs.fields.length-6);
  const lgBump=(hasAnyVisual&&prefs.photoSize==='lg')?18:0;
  const cardW=(hasAnyVisual
    ? (prefs.showYoy?272:(extraFields>0?256:238))
    : (prefs.showYoy?224:(extraFields>0?204:188)))+lgBump;
  const wfScale=extraFields>=3?0.64:extraFields>=1?0.58:0.54;
  const bandInfo=luBandInfo(lu);
  const tbl=h('table',{class:'lu-table',style:`--lu-cols:${matrix.cols.length};--lu-card-w:${cardW}px`});
  const thead=h('thead');
  const yHeadLbl=matrix.rowAxisLabel||'价格档';
  const yHeadSub=AnyDLineup.bandInfoSubtitle(bandInfo,matrix.rowAxis);
  const priceHead=rows=>h('th',{
    class:'lu-yhead clickable',
    rowspan:rows,
    scope:'col',
    title:`点击自由更换「${yHeadLbl}」展示的信息内容或价格分档`,
    onclick:e=>openLineupLayoutPop(e.currentTarget,lu,mr,matrix,'row'),
  },
    h('span',{class:'lu-yhead-t'},yHeadLbl,h('i',{class:'lu-yhead-ic','aria-hidden':'true'},'⚙')),
    h('small',null,yHeadSub));
  const isPickedDenom=!!(matrix.pickDenomMode==='picked'&&matrix.hasAxisPicks);
  const shareTag=isPickedDenom?'占选':'占盘';
  if(matrix.superGroups.length){
    const tr0=h('tr',{class:'lu-tr-super'},priceHead('2'));
    matrix.superGroups.forEach((g,gi)=>{
      const cls=g.label==='自由式'?'lu-sg-fs':g.label==='嵌入式'?'lu-sg-bi':(matrix.subColAxis?`lu-sg-${(g.toneIdx!=null?g.toneIdx:gi)%4}`:'lu-sg-ot');
      const gsep=gi>0&&matrix.subColAxis?' lu-gsep':'';
      const sgPctBtn=(matrix.subColAxis&&g.shareU>0.004)?h('button',{
        type:'button',
        class:'lu-sg-pct lu-sg-pct-btn',
        title:`${g.label||'其他'} 一级分组${shareTag} ${(g.shareU*100).toFixed(1)}%（${nf0.format(Math.round(g.totalU||0))} ÷ ${nf0.format(Math.round(matrix.totalScopeU||0))} 台）\n点击查看计算口径 →`,
        onclick:e=>{ e.stopPropagation(); openLineupCaliberModal(lu,matrix,{type:'super',superKey:g.superKey||g.label}); },
      },`· 占 ${(g.shareU*100).toFixed(0)}%`):null;
      tr0.append(h('th',{class:'lu-sg '+cls+gsep,colspan:String(g.span)},
        g.label||'其他',
        sgPctBtn));
    });
    thead.append(tr0);
  }
  const tr1=h('tr',{class:'lu-tr-col'});
  if(!matrix.superGroups.length) tr1.append(priceHead());
  let dragColKey='';
  const clearColDrop=()=>{
    if(!tr1.querySelectorAll) return;
    tr1.querySelectorAll('.lu-colhd').forEach(el=>el.classList.remove('dragging','drop-left','drop-right'));
  };
  const colKeys=matrix.cols.map(c=>c.key);
  const compactColStat=matrix.cols.length>=6||!!matrix.subColAxis;
  matrix.cols.forEach(c=>{
    const covPct=Math.max(0,Math.min(100,(c.coverageU||0)*100));
    const sharePct=Math.max(0,Math.min(100,(c.shareU||0)*100));
    const colStatText=AnyDLineup.formatColStatLabel(c,matrix,{mode:'web',compact:compactColStat});
    const colCalTip=[
      `${c.label}（${matrix.subColAxis?`${matrix.colAxisLabel} › ${matrix.subColAxisLabel}`:matrix.colAxisLabel}）`,
      `总销量：${nf0.format(Math.round(c.totalU||0))} 台（当前范围共 ${c.modelCount||0} 款）`,
      `${shareTag}份额：${sharePct.toFixed(1)}%（占当前分母 ${nf0.format(Math.round(matrix.totalScopeU||0))} 台）`,
      `展出覆盖：${covPct.toFixed(1)}%（本列已摆 ${c.cards.length} 张卡合计 ${nf0.format(Math.round(c.shownU||0))} 台 ÷ 该列总销量）`,
      '点击查看完整计算口径 →',
    ].join('\n');
    const openColCal=e=>{ e.stopPropagation(); openLineupCaliberModal(lu,matrix,{type:'col',colKey:c.key}); };
    const th=h('th',{
      class:'lu-colhd draggable'+(c.groupStart&&matrix.subColAxis?' lu-gsep':''),
      scope:'col',
      draggable:'true',
      'data-col-key':c.key,
      title:'按住列标题拖动可交换列位置；点击下方数据查看计算口径',
    },
      h('div',{class:'lu-col-name'},
        h('span',{class:'lu-col-grip','aria-hidden':'true'},'⋮⋮'),
        h('span',null,c.label)),
      h('button',{
        type:'button',
        class:'lu-col-stat lu-cal-link',
        draggable:'false',
        title:colCalTip,
        onmousedown:e=>e.stopPropagation(),
        onclick:openColCal,
      },colStatText),
      h('div',{
        class:'lu-col-bar lu-cal-bar',
        title:`展出覆盖率 ${covPct.toFixed(1)}%（已摆卡片销量 ÷ 该列总销量），点击查看计算口径`,
        onmousedown:e=>e.stopPropagation(),
        onclick:openColCal,
      },h('i',{style:`width:${covPct.toFixed(1)}%`})));
    th.ondragstart=e=>{
      dragColKey=c.key;
      th.classList.add('dragging');
      if(e.dataTransfer){ e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain',c.key); }catch{} }
    };
    th.ondragend=()=>{ dragColKey=''; clearColDrop(); };
    th.ondragover=e=>{
      if(!dragColKey||dragColKey===c.key) return;
      e.preventDefault();
      if(e.dataTransfer) e.dataTransfer.dropEffect='move';
      const rect=th.getBoundingClientRect();
      const side=e.clientX<rect.left+rect.width/2?'left':'right';
      th.classList.toggle('drop-left',side==='left');
      th.classList.toggle('drop-right',side==='right');
    };
    th.ondragleave=()=>{ th.classList.remove('drop-left','drop-right'); };
    th.ondrop=e=>{
      e.preventDefault();
      const from=dragColKey||(e.dataTransfer&&e.dataTransfer.getData('text/plain'))||'';
      if(!from||from===c.key){ clearColDrop(); return; }
      const rect=th.getBoundingClientRect();
      const side=e.clientX<rect.left+rect.width/2?'left':'right';
      clearColDrop();
      dragColKey='';
      lu.colOrder=lu.colOrder||{};
      lu.colOrder[luColOrderKey(lu)]=luReorderPkIds(colKeys,from,c.key,side);
      saveLineups();
      renderLineupTab();
    };
    tr1.append(th);
  });
  thead.append(tr1);
  tbl.append(thead);

  const tbody=h('tbody');
  let dragCardId='';
  const clearCardDrop=()=>{
    if(!tbody.querySelectorAll) return;
    tbody.querySelectorAll('.lu-card').forEach(el=>el.classList.remove('card-dragging','drop-merge'));
  };
  const normalizedBandLabel=text=>text.replace(/[€\s,]/g,'').replace(/–/g,'-');
  matrix.rows.forEach(row=>{
    const tr=h('tr',row.isEmpty?{class:'lu-row-empty'}:null);
    const range=luBandLabel(row.band);
    const customLabel=row.band.lo!=null||row.band.hi!=null
      ?(normalizedBandLabel(row.band.label)!==normalizedBandLabel(range)?row.band.label:null)
      :null;
    const rh=AnyDLineup.buildRowHeaderLines(row,matrix,bandInfo);
    const tipParts=[`${yHeadLbl} ${range}`];
    if(matrix.totalScopeU>0&&row.bandMktU!=null){
      tipParts.push(`销量：${nf0.format(Math.round(row.bandMktU))} 台（占全盘 ${((row.bandShareU||0)*100).toFixed(1)}%）`);
    }
    if(DS.cols.EUR&&matrix.totalScopeE>0&&row.bandMktE>0){
      tipParts.push(`销售额：${AnyDLineup.formatEurShort(row.bandMktE)}（占全盘 ${((row.bandShareE||0)*100).toFixed(1)}%）`);
    }
    if(matrix.focusLabel&&row.bandMktU>0&&row.bandFocusShareU!=null){
      tipParts.push(`${matrix.focusLabel}：量份额 ${(row.bandFocusShareU*100).toFixed(1)}%`+(row.bandFocusShareE!=null?` · 额份额 ${(row.bandFocusShareE*100).toFixed(1)}%`:''));
    }
    if(Number.isFinite(row.bandAsp)&&row.bandAsp>0) tipParts.push(`均价：€${Math.round(row.bandAsp)} · 在售 ${row.bandModels||0} 款`);
    tipParts.push('点击行头指标查看完整计算口径 →');
    const bandTip=tipParts.join('\n');
    let wtNode=null;
    if(rh.lines.length||rh.showBar){
      const relPct=(rh.barRel||0)*100;
      const focPct=(rh.barFocusRatio||0)*100;
      const openRowCal=e=>{ e.stopPropagation(); openLineupCaliberModal(lu,matrix,{type:'row',rowKey:row.rowKey}); };
      wtNode=h('div',{
        class:'lu-band-wt lu-cal-link',
        role:'button',
        tabindex:'0',
        title:bandTip,
        onclick:openRowCal,
        onkeydown:e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); openRowCal(e); } },
      },
        ...rh.lines.map(ln=>h('div',{class:`lu-band-line tone-${ln.tone||'muted'}`+(ln.bold?' b':'')},ln.text)),
        rh.showBar?h('div',{class:'lu-band-bar'},
          relPct>0?h('span',{class:'lu-band-bar-m'+(rh.isKey?' key':''),style:`width:${Math.max(3,relPct).toFixed(1)}%`},
            matrix.focusLabel&&focPct>0?h('i',{class:'lu-band-bar-f',style:`width:${Math.max(4,Math.min(100,focPct)).toFixed(1)}%`}):null):null):null);
    }
    tr.append(h('th',{class:'lu-band',scope:'row',title:bandTip||null},range,customLabel?h('small',null,customLabel):null,wtNode));
    row.cells.forEach((cell,ci)=>{
      const colObj=matrix.cols[ci];
      const oppOn=prefs.showOppGaps&&!cell.cards.length&&cell.mktU>0;
      const td=h('td',{class:'lu-cell'+(oppOn?' opp':'')+(!cell.cards.length?' is-empty':'')+(colObj&&colObj.groupStart&&matrix.subColAxis?' lu-gsep':'')});
      if(cell.cards.length){
        const wrap=h('div',{class:'lu-cell-cards'+(cell.cards.length>=2?' multi':'')});
        cell.cards.forEach(card=>{
          const clr=luBrandColor(card.brand);
          const sel=LINEUP_SEL.has(card.id);
          const isFocus=!!(prefs.focusHighlight&&matrix.multiBrand&&card.isFocus);
          const spotMatch=cardSpotMatch(card);
          const cb=h('input',{type:'checkbox',class:'lu-cb',checked:sel,title:'勾选多选合并系列或定向 PK','aria-label':`选择 ${card.displayName}`});
          cb.onclick=e=>{ e.stopPropagation(); if(cb.checked) LINEUP_SEL.add(card.id); else LINEUP_SEL.delete(card.id); if(!luPatchSelectionDom()) renderLineupTab(); };

          const acts=h('span',{class:'lu-cacts'},
            h('button',{type:'button',class:'lu-cbtn',title:'设置或粘贴产品实物图（支持 ⌘/Ctrl+V）',onclick:e=>{ e.stopPropagation(); openLineupCardPhotoPop(e.currentTarget,card,lu); }},'📷'),
            h('button',{type:'button',class:'lu-cbtn',title:'重命名',onclick:e=>{ e.stopPropagation(); luRenameItem(card,e.currentTarget); }},'✎'),
            card.members.length>1?h('button',{type:'button',class:'lu-cbtn',title:'拆分单机',onclick:e=>{ e.stopPropagation(); luUnmergeItem(card.id); }},'⤢'):null,
            h('button',{type:'button',class:'lu-cbtn del',title:'移出（可撤销）',onclick:e=>{ e.stopPropagation(); luRemoveItem(card.id); }},'×'));

          const lines=AnyDLineup.buildCardLines(card,prefs);
          const isBi=String(card.fb||'').toUpperCase()==='BI'||!!(card.wireframe&&card.wireframe.builtIn);
          const wfSpec=card.wireframe||AnyDLineup.buildWireframeSpec(card);
          const wfNode=(allowPhoto&&card.image)
            ?h('button',{
              type:'button',
              class:'lu-wf-wrap img'+(prefs.photoSize==='lg'?' lg':'')+(prefs.wfTrueScale?' is-scaled':''),
              title:'点击查看大图及切换关门图/开门图（右上角 📷 可快捷换图）',
              onclick:e=>{ e.stopPropagation(); openModelPhotoLightbox({model:card.repModel,brand:card.brand||'',fallbackUrl:card.image}); },
            },h('img',{src:card.image,alt:card.displayName,decoding:'async',loading:'lazy',style:luPhotoBoxStyle(wfSpec,!!prefs.wfTrueScale)}))
            :(allowWf?h('div',{class:'lu-wf-wrap'+(prefs.photoSize==='lg'?' lg':'')+(prefs.wfTrueScale?' is-scaled':''),html:luWireframeSvgHtml(wfSpec,wfScale,!!prefs.wfTrueScale)}):null);
          const infoNodes=lines.map(ln=>{
            if(ln.id==='model'){
              return h('button',{type:'button',class:'lu-model',onclick:e=>{e.stopPropagation();openLineupCardModal(card,mr,lu);}},ln.text);
            }
            return h('div',{class:`lu-line tone-${ln.tone}`+(ln.bold?' b':'')+(ln.small?' sm':'')},
              ln.text,
              ln.delta?h('span',{class:'lu-dlt '+(ln.deltaDir||'flat')},` (${ln.delta})`):null);
          });

          const el=h('article',{
            class:'lu-card'+(sel?' on':'')+(card.badge&&!card.isVirtual?' leader':'')+(card.isVirtual?' is-virtual':'')+(isFocus?' is-focus':'')+(spotMatch?(hasSpotFilter?' spot-hit':''):' dim')+(showBrand||isBi?'':' no-brand'),
            draggable:'true',
            'data-card-id':card.id,
            style:`--lu-brand:${clr}`,
            title:`${card.brand} ${card.displayName}${card.members.length>1?'\n成员：'+card.members.join(', '):''}\n提示：点击看详情，拖到另一张卡上可直接合并为系列`,
          },
            h('div',{class:'lu-card-top'+(showBrand||isBi?'':' compact')},
              showBrand?h('span',{class:'lu-brand'},h('i',{class:'lu-sdot','aria-hidden':'true'}),card.brand||'—'):null,
              isBi?h('span',{class:'lu-bi-pill',title:'嵌入式（Built-in）'},'BI'):null,
              h('span',{class:'lu-card-tools'},acts,cb)),
            h('div',{class:'lu-card-body'},
              wfNode,
              h('div',{class:'lu-card-info'},...infoNodes)),
            card.badge?h('span',{class:card.isVirtual?'lu-badge-eprel':('lu-badge'+(card.badge==='量额双首'?' dual':''))},card.badge):null);

          el.ondragstart=e=>{
            if(e.target&&/^(INPUT|BUTTON)$/i.test(e.target.tagName)){ e.preventDefault(); return; }
            dragCardId=card.id;
            el.classList.add('card-dragging');
            if(e.dataTransfer){
              e.dataTransfer.effectAllowed='move';
              try{ e.dataTransfer.setData('text/x-lu-card',card.id); e.dataTransfer.setData('text/plain',card.id); }catch{}
            }
          };
          el.ondragend=()=>{ dragCardId=''; clearCardDrop(); };
          el.ondragover=e=>{
            if(!dragCardId||dragCardId===card.id) return;
            e.preventDefault();
            if(e.dataTransfer) e.dataTransfer.dropEffect='move';
            el.classList.add('drop-merge');
          };
          el.ondragleave=e=>{
            if(!el.contains(e.relatedTarget)) el.classList.remove('drop-merge');
          };
          el.ondrop=e=>{
            const from=dragCardId||(e.dataTransfer&&e.dataTransfer.getData('text/x-lu-card'))||'';
            if(!from||from===card.id) return;
            e.preventDefault();
            e.stopPropagation();
            clearCardDrop();
            dragCardId='';
            luMergePair(from,card.id);
          };

          el.onclick=()=>openLineupCardModal(card,mr,lu);
          wrap.append(el);
        });
        td.append(wrap);
      }else if(oppOn){
        const trendBtn=typeof navigateWithContext==='function'?h('span',{
          role:'button',tabindex:'0',class:'lu-opp-trend',
          title:'带当前国家、价位带和品类跳转到「分析」页查看历史走势',
          onclick:e=>{
            e.stopPropagation();
            const segVal=colObj&&(colObj.axis==='SEG'||luColAxis(lu)==='SEG')?colObj.label:null;
            const pRange=row&&row.band&&(row.band.lo!=null||row.band.hi!=null)?[row.band.lo,row.band.hi]:null;
            navigateWithContext('explore',{market:lu.market,period:lu.period,seg:segVal,priceRange:pRange,x:'T_M'});
          },
        },'趋势 ↗'):null;
        td.append(h('button',{
          type:'button',
          class:'lu-opp-gap clickable',
          title:`当前范围该交叉格全市场销量 ${nf0.format(Math.round(cell.mktU))} 台，点击挑选型号补入`,
          onclick:e=>openLineupCellPicker(e.currentTarget,lu,mr,colObj,row,matrix.bands),
        },
          h('b',null,'机会带'),
          h('span',null,`大盘 ${AnyDLineup.formatUnitsShort(cell.mktU)}`),
          h('em',{class:'lu-opp-add'},'＋ 补入'),
          trendBtn));
      }else if(colObj){
        const colTip=colObj.superGroup?`${colObj.superGroup} › ${colObj.label}`:colObj.label;
        td.append(h('button',{
          type:'button',
          class:'lu-cell-add',
          title:`向「${colTip} · ${range}」补入型号`,
          onclick:e=>openLineupCellPicker(e.currentTarget,lu,mr,colObj,row,matrix.bands),
        },'＋ 补入'));
      }
      tr.append(td);
    });
    tbody.append(tr);
  });
  tbl.append(tbody);

  const scrollWrap=h('div',{class:'lu-scroll'},tbl);
  const stepCols=dir=>{
    const maxX=Math.max(0,(scrollWrap.scrollWidth||0)-(scrollWrap.clientWidth||0));
    const step=Math.max(cardW+22,Math.round((scrollWrap.clientWidth||600)*0.45));
    const target=Math.max(0,Math.min(maxX,(scrollWrap.scrollLeft||0)+dir*step));
    if(typeof scrollWrap.scrollTo==='function'){
      try{ scrollWrap.scrollTo({left:target,behavior:'smooth'}); }catch{ scrollWrap.scrollLeft=target; syncXBar(); }
    }else{
      scrollWrap.scrollLeft=target;
      syncXBar();
    }
    LINEUP_MX_SCROLL_X=target;
  };
  const navPrev=h('button',{type:'button',class:'lu-xnav prev',title:'向左翻列（也可按住 Shift + 滚轮横移）','aria-label':'向左翻列',hidden:true,onclick:()=>stepCols(-1)},'‹');
  const navNext=h('button',{type:'button',class:'lu-xnav next',title:'向右翻列（也可按住 Shift + 滚轮横移）','aria-label':'向右翻列',hidden:true,onclick:()=>stepCols(1)},'›');
  const navRail=h('div',{class:'lu-xnav-rail'},navPrev,navNext);

  const xSpacer=h('div',{class:'lu-xbar-spacer'});
  const xTrack=h('div',{class:'lu-xbar-track','aria-label':'对阵矩阵横向滚动条'},xSpacer);
  const xPosLbl=h('span',{class:'lu-xbar-pos'},'0%');
  const xPrevBtn=h('button',{type:'button',class:'lu-xbar-btn',title:'向左翻列','aria-label':'向左翻列',onclick:()=>stepCols(-1)},'‹');
  const xNextBtn=h('button',{type:'button',class:'lu-xbar-btn',title:'向右翻列','aria-label':'向右翻列',onclick:()=>stepCols(1)},'›');
  const xBar=h('div',{id:'luStickyXBar',class:'lu-xbar',hidden:true},xPrevBtn,xTrack,xNextBtn,xPosLbl);

  let syncLock='', syncLockRaf=0, lastSpacerW=-1;
  const lockSync=dir=>{
    syncLock=dir;
    if(syncLockRaf&&typeof cancelAnimationFrame==='function') cancelAnimationFrame(syncLockRaf);
    if(typeof requestAnimationFrame==='function'){
      syncLockRaf=requestAnimationFrame(()=>{ syncLock=''; syncLockRaf=0; });
    }else{
      syncLock='';
    }
  };
  const syncXBar=opt=>{
    const fromTrack=!!(opt&&opt.fromTrack);
    const sw=scrollWrap.scrollWidth||0;
    const cw=scrollWrap.clientWidth||0;
    const maxX=Math.max(0,sw-cw);
    const overflow=maxX>4;
    xBar.hidden=!overflow;
    if(!overflow){
      navPrev.hidden=true;
      navNext.hidden=true;
      return;
    }
    const trackCw=xTrack.clientWidth||0;
    const spacerW=trackCw>0?Math.round(trackCw+maxX):Math.round(sw);
    if(spacerW!==lastSpacerW){
      lastSpacerW=spacerW;
      xSpacer.style.width=spacerW+'px';
    }
    const curX=Math.max(0,Math.min(maxX,scrollWrap.scrollLeft||0));
    if(!fromTrack){
      const trackMaxX=Math.max(0,(xTrack.scrollWidth||0)-trackCw);
      const targetTrackX=(trackMaxX>0&&maxX>0)?Math.round((curX/maxX)*trackMaxX):curX;
      if(Math.abs((xTrack.scrollLeft||0)-targetTrackX)>1){
        lockSync('wrap');
        xTrack.scrollLeft=targetTrackX;
      }
    }
    const atStart=curX<=2;
    const atEnd=curX>=maxX-2;
    navPrev.hidden=atStart;
    navNext.hidden=atEnd;
    xPrevBtn.disabled=atStart;
    xNextBtn.disabled=atEnd;
    xPosLbl.textContent=`${maxX>0?Math.round(curX/maxX*100):0}%`;
  };
  LINEUP_MX_SYNC_XBAR=syncXBar;
  scrollWrap.onscroll=()=>{
    LINEUP_MX_SCROLL_X=scrollWrap.scrollLeft||0;
    if(syncLock==='track'){
      syncXBar({fromTrack:true});
      return;
    }
    syncXBar();
  };
  xTrack.onscroll=()=>{
    if(syncLock==='wrap') return;
    const sw=scrollWrap.scrollWidth||0;
    const cw=scrollWrap.clientWidth||0;
    const maxX=Math.max(0,sw-cw);
    const trackCw=xTrack.clientWidth||0;
    const trackMaxX=Math.max(0,(xTrack.scrollWidth||0)-trackCw);
    const rawTrackX=xTrack.scrollLeft||0;
    const targetWrapX=(trackMaxX>0&&maxX>0)?Math.round((rawTrackX/trackMaxX)*maxX):Math.max(0,Math.min(maxX,rawTrackX));
    lockSync('track');
    scrollWrap.scrollLeft=targetWrapX;
    LINEUP_MX_SCROLL_X=scrollWrap.scrollLeft||0;
    syncXBar({fromTrack:true});
  };
  const onHorizontalWheel=e=>{
    if((scrollWrap.scrollWidth||0)<=(scrollWrap.clientWidth||0)+4) return;
    const forceShift=e.shiftKey&&!e.ctrlKey&&!e.metaKey;
    const onBar=e.currentTarget===xBar;
    if(!forceShift&&!onBar) return;
    const d=Math.abs(e.deltaY||0)>=Math.abs(e.deltaX||0)?(e.deltaY||0):(e.deltaX||0);
    if(!d) return;
    e.preventDefault();
    const maxX=Math.max(0,(scrollWrap.scrollWidth||0)-(scrollWrap.clientWidth||0));
    scrollWrap.scrollLeft=Math.max(0,Math.min(maxX,(scrollWrap.scrollLeft||0)+d));
    LINEUP_MX_SCROLL_X=scrollWrap.scrollLeft||0;
    syncXBar();
  };
  if(typeof scrollWrap.addEventListener==='function') scrollWrap.addEventListener('wheel',onHorizontalWheel,{passive:false});
  if(typeof xBar.addEventListener==='function') xBar.addEventListener('wheel',onHorizontalWheel,{passive:false});
  board.append(navRail,scrollWrap,xBar);
  host.append(board);
  if(typeof ResizeObserver!=='undefined'){
    LINEUP_MX_RO=new ResizeObserver(()=>{
      if(LINEUP_MX_RO_RAF) return;
      if(typeof requestAnimationFrame==='function'){
        LINEUP_MX_RO_RAF=requestAnimationFrame(()=>{ LINEUP_MX_RO_RAF=0; syncXBar(); });
      }else{
        syncXBar();
      }
    });
    LINEUP_MX_RO.observe(scrollWrap);
    LINEUP_MX_RO.observe(tbl);
  }
  requestAnimationFrame(()=>{
    if(LINEUP_MX_SCROLL_X) scrollWrap.scrollLeft=LINEUP_MX_SCROLL_X;
    syncXBar();
    if(typeof APP_ZOOM!=='undefined'&&APP_ZOOM.mode==='auto'&&typeof applyAppZoom==='function'){
      applyAppZoom(APP_ZOOM,{skipSave:true,announce:false});
    }
  });

  LINEUP_LAST_CTX={host,board,lu,matrix,lensCtx,brands,visibleLenses,lensSummary};
  luRenderSelDock(host);
}
let LINEUP_LAST_CTX=null;
function luRenderSelDock(host){
  if(!host) return;
  const old=$('.lu-dock',host);
  if(old) old.remove();
  if(!LINEUP_SEL.size) return;
  const n=LINEUP_SEL.size;
  host.append(h('div',{class:'lu-dock',role:'toolbar','aria-label':'已选卡片操作'},
    h('span',{class:'lu-dock-cnt'},`已选 ${n}`),
    h('button',{class:'btn sm'+(n>=2?' primary':''),disabled:n<2,onclick:luMergeSelected},'🔗 合并系列'),
    h('button',{class:'btn sm',disabled:n<2,onclick:()=>{ LINEUP_VIEW='pk'; renderLineupTab(); }},'⚖ 仅 PK 所选'),
    h('button',{class:'btn sm danger-ghost',onclick:luRemoveSelected},'移除'),
    h('button',{class:'lu-dock-x',title:'取消勾选',onclick:()=>{ LINEUP_SEL.clear(); if(!luPatchSelectionDom()) renderLineupTab(); }},'×')));
}
/* 高频交互就地局部更新：卡片勾选与品牌/透视镜聚光灯无需重建整张矩阵 DOM */
function luPatchSelectionDom(){
  const ctx=LINEUP_LAST_CTX;
  if(!ctx||!ctx.host||!ctx.board||!ctx.board.isConnected) return false;
  $$('.lu-card[data-card-id]',ctx.board).forEach(el=>{
    const id=el.dataset.cardId;
    const on=LINEUP_SEL.has(id);
    el.classList.toggle('on',on);
    const cb=$('.lu-cb',el);
    if(cb) cb.checked=on;
  });
  luRenderSelDock(ctx.host);
  return true;
}
function luPatchSpotlightDom(){
  const ctx=LINEUP_LAST_CTX;
  if(!ctx||!ctx.board||!ctx.board.isConnected||!ctx.matrix) return false;
  const hasSpot=!!(LINEUP_SPOTLIGHT||LINEUP_LENSES.size);
  const byId=new Map((ctx.matrix.cards||[]).map(c=>[c.id,c]));
  let hitCount=0;
  $$('.lu-card[data-card-id]',ctx.board).forEach(el=>{
    const card=byId.get(el.dataset.cardId);
    if(!card) return;
    const match=(!LINEUP_SPOTLIGHT||(card.brand||'其他')===LINEUP_SPOTLIGHT)&&AnyDLineup.matchSpotlightLenses(card,LINEUP_LENSES,ctx.lensCtx);
    if(match) hitCount++;
    el.classList.toggle('spot-hit',hasSpot&&match);
    el.classList.toggle('dim',!match);
  });
  const spotBox=$('.lu-board-spot-acts',ctx.board);
  if(spotBox){
    const spotActiveTxt=LINEUP_SPOTLIGHT
      ?`${LINEUP_SPOTLIGHT}${LINEUP_LENSES.size?` +${LINEUP_LENSES.size}`:''}`
      :(LINEUP_LENSES.size?`透视 ${LINEUP_LENSES.size} 项`:'聚焦 / 透视');
    const btn=$('#luSpotBtn',spotBox);
    if(btn){ btn.classList.toggle('on',hasSpot); btn.textContent=`✦ ${spotActiveTxt} ▾`; }
    let hitEl=$('.lu-lens-hit',spotBox);
    if(hasSpot){
      if(!hitEl){ hitEl=h('span',{class:'lu-lens-hit'}); spotBox.prepend(hitEl); }
      hitEl.className='lu-lens-hit'+(hitCount===0?' zero':'');
      hitEl.textContent=`命中 ${hitCount}/${ctx.matrix.cards.length}`;
    }else if(hitEl){ hitEl.remove(); }
    let rst=$('.lu-spot-reset',spotBox);
    if(hasSpot&&!rst){
      spotBox.append(h('button',{type:'button',class:'link lu-spot-reset',onclick:()=>{ LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_LENS_OPEN=false; if(!luPatchSpotlightDom()) renderLineupTab(); }},'重置'));
    }else if(!hasSpot&&rst){ rst.remove(); }
  }
  return true;
}

/* ---------- 视图 2：参数 PK 表（可拖拽列换位 + 全展开吸顶表头）+ 下方多机月度走势 ---------- */
function disposeLineupPkChart(){
  if(LINEUP_PK_RO){ try{ LINEUP_PK_RO.disconnect(); }catch{} LINEUP_PK_RO=null; }
  if(LINEUP_PK_CHART){ try{ LINEUP_PK_CHART.dispose(); }catch{} LINEUP_PK_CHART=null; }
}
function luReorderPkIds(ids,fromId,toId,side){
  const list=ids.slice();
  const fi=list.indexOf(fromId);
  if(fi<0||fromId===toId) return list;
  list.splice(fi,1);
  let ti=list.indexOf(toId);
  if(ti<0){ list.push(fromId); return list; }
  if(side==='right') ti++;
  list.splice(ti,0,fromId);
  return list;
}
function renderLineupPK(host,lu,mr,matrix){
  disposeLineupPkChart();
  const selCards=LINEUP_SEL.size>=2?matrix.cards.filter(c=>LINEUP_SEL.has(c.id)):[];
  let rawCards=selCards.length>=2?selCards:matrix.cards.slice().sort((a,b)=>(b.u||0)-(a.u||0)).slice(0,8);
  let cards=LINEUP_PK_HIDDEN.size?rawCards.filter(c=>!LINEUP_PK_HIDDEN.has(c.id)):rawCards.slice();
  if(cards.length<2&&rawCards.length>=2){
    LINEUP_PK_HIDDEN.clear();
    cards=rawCards.slice();
  }
  if(cards.length<2){
    host.append(h('div',{class:'lu-empty compact'},
      h('h3',null,'至少选入 2 个系列即可参数 PK'),
      h('div',{class:'lu-empty-acts'},
        h('button',{class:'btn primary',onclick:()=>{ LINEUP_VIEW='matrix'; renderLineupTab(); }},'返回矩阵'),
        h('button',{class:'btn',onclick:openLineupPicker},'＋ 选型'))));
    return;
  }
  if(!cards.some(c=>c.id===LINEUP_PK_REF)){
    const haier=cards.find(c=>/haier/i.test(c.brand)||/haier/i.test(c.group));
    LINEUP_PK_REF=(haier||cards[0]).id;
  }
  const refCard=cards.find(c=>c.id===LINEUP_PK_REF)||cards[0];
  const cardById=new Map(cards.map(c=>[c.id,c]));
  const keptOrder=LINEUP_PK_ORDER.filter(id=>cardById.has(id));
  if(keptOrder.length){
    const rest=cards.map(c=>c.id).filter(id=>!keptOrder.includes(id));
    LINEUP_PK_ORDER=[...keptOrder, ...rest];
    cards=LINEUP_PK_ORDER.map(id=>cardById.get(id)).filter(Boolean);
  }else{
    cards=[refCard, ...cards.filter(c=>c.id!==refCard.id)];
    LINEUP_PK_ORDER=cards.map(c=>c.id);
  }

  const pkWrap=h('section',{class:'lu-pk'});

  const YES=v=>/^(YES|Y|SI|SÍ|1|TRUE)$/i.test(String(v==null?'':v).trim());
  const ppl=c=>(c.vol&&Number.isFinite(c.asp))?`€${(c.asp/c.vol).toFixed(2)}/L`:'—';
  const attrVal=(c,k,suf)=>{ const v=c.attr?.[k]; if(v==null||v===''||/^(N\.?A\.?|UNKNOWN|NOT APPLICABLE)$/i.test(String(v))) return '—'; return suf?`${Math.round(+v)||v}${suf}`:String(v); };
  const featVal=(c,k)=>{ const v=c.attr?.[k]; if(v==null) return '—'; return YES(v)?'✓':'–'; };

  const groups=[
    ['市场表现',[
      ['加权均价', c=>{
        const main=Number.isFinite(c.asp)?fmt(c.asp,'eur0'):'—';
        if(c===refCard||!Number.isFinite(c.asp)||!Number.isFinite(refCard.asp)||refCard.asp<=0) return {t:main};
        const d=Math.round(c.asp-refCard.asp), p=Math.round((c.asp/refCard.asp-1)*100);
        return {t:main, delta:`${d>=0?'+€':'-€'}${Math.abs(d)} · ${p>=0?'+':''}${p}%`, cls:d>0?'hi':d<0?'lo':''};
      }, true],
      ['销量', c=>({t:fmt(c.u,'int')+' 台', num:c.u})],
      ['销量份额', c=>({t:fmt(c.share,'pct')})],
      ['销量同比', c=>({t:c.isNew?'新':fmt(c.gr,'gr'), cls:Number.isFinite(c.gr)?(c.gr>0?'lo':c.gr<0?'hi':''):''})],
      ['销售额', c=>({t:Number.isFinite(c.e)?fmt(c.e,'eur'):'—'})],
      ['型号 PI', c=>({t:Number.isFinite(c.pidx)?String(Math.round(c.pidx)):'—'})],
      ['每升单价', c=>({t:ppl(c)})],
    ]],
    ['规格参数',[
      ['集团 / 品牌', c=>({t:`${c.group||'—'} / ${c.brand||'—'}`})],
      ['分类 / F·B', c=>({t:`${c.seg||'—'} · ${c.fb||'—'}`})],
      ['宽 × 深 × 高', c=>({t:c.dims||'—'})],
      ['总容积', c=>({t:c.vol?`${c.vol} L`:'—', num:c.vol||0})],
      ['冷藏 / 冷冻', c=>({t:`${attrVal(c,'VOLFRIG','L')} / ${attrVal(c,'VOLFRZ','L')}`})],
      ['能效等级', c=>({t:c.eec||'—'})],
      ['耗电 / 噪音', c=>({t:`${attrVal(c,'KWH',' kWh')} · ${attrVal(c,'NOISEDB',' dB')}`})],
      ['结构 / 门数', c=>({t:[attrVal(c,'DOORS','门'), attrVal(c,'FREEZPOS'), attrVal(c,'MOUNT')].filter(x=>x!=='—').join(' · ')||'—'})],
      ['外观', c=>({t:[attrVal(c,'FRONT'), attrVal(c,'COLOR')].filter(x=>x!=='—').join(' · ')||'—'})],
      ['上市', c=>({t:attrVal(c,'FIRST')})],
    ]],
    ['核心配置',[
      ['无霜', c=>({t:featVal(c,'NOFROST'), feat:1})],
      ['变频', c=>({t:featVal(c,'INVERTER'), feat:1})],
      ['0°C 保鲜', c=>({t:featVal(c,'ZERO'), feat:1})],
      ['制冰', c=>({t:featVal(c,'ICE'), feat:1})],
      ['饮水', c=>({t:featVal(c,'WATER'), feat:1})],
      ['显示屏', c=>({t:featVal(c,'DISPLAY'), feat:1})],
      ['智能互联', c=>({t:featVal(c,'SMART'), feat:1})],
      ['门中门', c=>({t:featVal(c,'DID'), feat:1})],
    ]],
  ];

  // 共用 colgroup 确保吸顶表头与展开表体列宽像素级对齐
  const mkColGroup=()=>h('colgroup',null,
    h('col',{class:'lu-pk-cg-k'}),
    ...cards.map(()=>h('col',{class:'lu-pk-cg-p'})));
  const tblStyle=`--pk-cols:${cards.length}`;

  let dragPkId='';
  const clearDropMarks=rowEl=>{
    if(!rowEl||!rowEl.querySelectorAll) return;
    rowEl.querySelectorAll('.lu-pk-col').forEach(el=>el.classList.remove('dragging','drop-left','drop-right'));
  };

  const headTbl=h('table',{class:'lu-pk-tbl lu-pk-head-tbl',style:tblStyle},mkColGroup());
  const thRow=h('tr',null,h('th',{class:'lu-pk-k'},h('span',{class:'lu-pk-k-lbl'},'对比项')));
  cards.forEach(c=>{
    const isRef=c===refCard;
    const clr=luBrandColor(c.brand);
    const refCtrl=isRef
      ?h('span',{class:'lu-ref-tag'},'基准')
      :h('button',{type:'button',class:'lu-set-ref',title:'设为价差对比基准机',onclick:e=>{ e.stopPropagation(); LINEUP_PK_REF=c.id; renderLineupTab(); }},'设为基准');
    const rmBtn=cards.length>2?h('button',{
      type:'button',
      class:'lu-pk-rm',
      title:'仅移出本次 PK（不从阵容删除）',
      onclick:e=>{
        e.stopPropagation();
        LINEUP_PK_HIDDEN.add(c.id);
        renderLineupTab();
        toast(`已移出本次 PK：${c.displayName}`,{action:{label:'恢复',fn:()=>{ LINEUP_PK_HIDDEN.delete(c.id); renderLineupTab(); }},ms:4500});
      },
    },'×'):null;
    const th=h('th',{
      class:'lu-pk-col draggable'+(isRef?' ref':''),
      draggable:'true',
      'data-pk-id':c.id,
      style:`--lu-brand:${clr}`,
      title:'按住拖动可调整列顺序，放到想对比的型号旁边',
    },
      h('div',{class:'lu-pk-hd-top'},
        h('span',{class:'lu-pk-hd-l'},h('span',{class:'lu-pk-grip','aria-hidden':'true'},'⋮⋮'),h('span',{class:'lu-brand'},c.brand)),
        h('span',{class:'lu-pk-hd-r'},refCtrl,rmBtn)),
      (c.image&&luCardPrefs().visualMode!=='wf'&&luCardPrefs().visualMode!=='none')
        ?h('button',{type:'button',class:'lu-pk-photo',title:'点击查看大图及切换关门图/开门图',onclick:e=>{ e.stopPropagation(); openModelPhotoLightbox({model:c.repModel,brand:c.brand||'',fallbackUrl:c.image}); }},h('img',{src:c.image,alt:c.displayName}))
        :null,
      h('button',{type:'button',class:'lu-pk-hd-name lu-pk-hd-name-btn',title:'点击查看型号完整档案',onclick:e=>{ e.stopPropagation(); openLineupCardModal(c,mr,lu); }},c.displayName),
      c.members.length>1?h('div',{class:'lu-pk-hd-sub'},`${c.members.length} 款合并`):null);
    th.ondragstart=e=>{
      dragPkId=c.id;
      th.classList.add('dragging');
      if(e.dataTransfer){ e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain',c.id); }catch{} }
    };
    th.ondragend=()=>{ dragPkId=''; clearDropMarks(thRow); };
    th.ondragover=e=>{
      if(!dragPkId||dragPkId===c.id) return;
      e.preventDefault();
      if(e.dataTransfer) e.dataTransfer.dropEffect='move';
      const rect=th.getBoundingClientRect();
      const side=e.clientX<rect.left+rect.width/2?'left':'right';
      th.classList.toggle('drop-left',side==='left');
      th.classList.toggle('drop-right',side==='right');
    };
    th.ondragleave=()=>{ th.classList.remove('drop-left','drop-right'); };
    th.ondrop=e=>{
      e.preventDefault();
      const from=dragPkId||(e.dataTransfer&&e.dataTransfer.getData('text/plain'))||'';
      if(!from||from===c.id){ clearDropMarks(thRow); return; }
      const rect=th.getBoundingClientRect();
      const side=e.clientX<rect.left+rect.width/2?'left':'right';
      clearDropMarks(thRow);
      dragPkId='';
      LINEUP_PK_ORDER=luReorderPkIds(LINEUP_PK_ORDER,from,c.id,side);
      renderLineupTab();
    };
    thRow.append(th);
  });
  headTbl.append(h('thead',null,thRow));

  const bodyTbl=h('table',{class:'lu-pk-tbl lu-pk-body-tbl',style:tblStyle},mkColGroup());
  const tb=h('tbody');
  groups.forEach(([gName,rows])=>{
    const kept=[];
    rows.forEach(([label,fn,alwaysShow])=>{
      const cells=cards.map(fn);
      if(cells.every(x=>x.t==='—'||x.t==='— / —'||x.t==='— · —')) return;
      const diff=new Set(cells.map(x=>x.t)).size>1;
      if(LINEUP_PK_DIFF&&!diff&&!alwaysShow) return;
      const maxNum=Math.max(0,...cells.map(x=>Number.isFinite(x.num)?x.num:0));
      kept.push({label,cells,diff,maxNum});
    });
    if(!kept.length) return;
    tb.append(h('tr',{class:'lu-pk-grp'},h('td',{colspan:String(cards.length+1)},gName)));
    kept.forEach(({label,cells,diff,maxNum})=>{
      const tr=h('tr',{class:diff?'lu-pk-diff':''},h('th',{class:'lu-pk-k'},label));
      cells.forEach((cell,i)=>{
        const isRef=cards[i]===refCard;
        const td=h('td',{class:(isRef?'ref ':'')+(cell.feat?(cell.t==='✓'?'yes':'no'):'')});
        if(cell.feat){
          td.append(cell.t==='✓'?h('span',{class:'lu-fdot on'},'● 有'):h('span',{class:'lu-fdot'},'○'));
        }else{
          td.append(h('span',{class:'lu-pk-val'+(cell.cls?' '+cell.cls:'')},cell.t));
          if(cell.delta) td.append(h('em',{class:'lu-pk-dlt '+(cell.cls||'')},cell.delta));
          if(maxNum>0&&cell.num>0){
            td.append(h('div',{class:'lu-pk-bar-mini'},h('i',{style:`width:${Math.max(6,Math.round(cell.num/maxNum*100))}%`})));
          }
        }
        tr.append(td);
      });
      tb.append(tr);
    });
  });
  bodyTbl.append(tb);

  const headStick=h('div',{class:'lu-pk-head-stick'},headTbl);
  const bodyScroll=h('div',{class:'lu-pk-body-scroll'},bodyTbl);
  let syncingX=false;
  bodyScroll.onscroll=()=>{
    LINEUP_PK_SCROLL_X=bodyScroll.scrollLeft||0;
    if(syncingX) return; syncingX=true; headStick.scrollLeft=LINEUP_PK_SCROLL_X; syncingX=false;
  };
  headStick.onscroll=()=>{
    LINEUP_PK_SCROLL_X=headStick.scrollLeft||0;
    if(syncingX) return; syncingX=true; bodyScroll.scrollLeft=LINEUP_PK_SCROLL_X; syncingX=false;
  };
  if(typeof bodyScroll.addEventListener==='function'){
    bodyScroll.addEventListener('wheel',e=>{
      if(e.shiftKey&&!e.ctrlKey&&!e.metaKey&&(bodyScroll.scrollWidth||0)>(bodyScroll.clientWidth||0)+4){
        const d=Math.abs(e.deltaY||0)>=Math.abs(e.deltaX||0)?(e.deltaY||0):(e.deltaX||0);
        if(d){
          e.preventDefault();
          bodyScroll.scrollLeft=(bodyScroll.scrollLeft||0)+d;
          LINEUP_PK_SCROLL_X=bodyScroll.scrollLeft||0;
          headStick.scrollLeft=LINEUP_PK_SCROLL_X;
        }
      }
    },{passive:false});
  }
  const pkBox=h('div',{class:'lu-pk-box'},headStick,bodyScroll);
  const topEl=$('header.top');
  if(pkBox.style&&pkBox.style.setProperty&&topEl&&topEl.offsetHeight) pkBox.style.setProperty('--pk-top',topEl.offsetHeight+'px');
  pkWrap.append(pkBox);
  if(LINEUP_PK_SCROLL_X){
    requestAnimationFrame(()=>{ headStick.scrollLeft=LINEUP_PK_SCROLL_X; bodyScroll.scrollLeft=LINEUP_PK_SCROLL_X; });
  }

  // 多机月度走势叠图（置于对比表下方，与型号详情卡一致）
  const chBox=h('div',{class:'lu-pk-chart'});
  const mSw=h('div',{class:'lu-seg sm'},
    h('button',{class:'btn sm'+(LINEUP_PK_METRIC==='u'?' on':''),onclick:()=>{ LINEUP_PK_METRIC='u'; renderLineupTab(); }},'销量'),
    h('button',{class:'btn sm'+(LINEUP_PK_METRIC==='asp'?' on':''),onclick:()=>{ LINEUP_PK_METRIC='asp'; renderLineupTab(); }},'均价'));
  pkWrap.append(h('div',{class:'lu-pk-chart-wrap'},
    h('div',{class:'lu-pk-chart-hd'},h('span',null,'月度走势对比'),mSw),
    chBox));
  host.append(pkWrap);

  if(window.echarts&&DS&&DS.span>0){
    const T=tokens(), [lo,hi]=resolvePeriod(luEffectivePeriod(lu));
    const from=Math.max(0, Math.min(lo, hi-11));
    const idxs=[]; for(let m=from;m<=hi;m++) idxs.push(m);
    const series=cards.map(c=>{
      const mu=new Float64Array(DS.span), me=new Float64Array(DS.span);
      c.members.forEach(m=>{ const inf=luInfoCached(m,lu); if(!inf) return; for(let i=0;i<DS.span;i++){ mu[i]+=inf.mu[i]; me[i]+=inf.me[i]; } });
      return {
        name:`${c.brand} ${c.displayName}`, type:'line', smooth:0.2, symbol:'circle', symbolSize:5,
        lineStyle:{width:c===refCard?2.8:1.8, color:luBrandColor(c.brand)}, itemStyle:{color:luBrandColor(c.brand)},
        data:idxs.map(m=>LINEUP_PK_METRIC==='asp'?(mu[m]>0?Math.round(me[m]/mu[m]):null):Math.round(mu[m])),
      };
    });
    const ec=echarts.init(chBox,null,{renderer:'canvas'}); LINEUP_PK_CHART=ec;
    ec.setOption({
      animation:false,
      tooltip:{trigger:'axis',confine:true,backgroundColor:T.surface,borderColor:T.border,textStyle:{color:T.ink,fontSize:12}},
      legend:{type:'scroll',top:0,textStyle:{color:T.ink2,fontSize:11}},
      grid:{left:12,right:16,top:34,bottom:6,containLabel:true},
      xAxis:{type:'category',data:idxs.map(m=>ymText(ymOfA(DS.baseA+m))),axisLabel:{color:T.muted,fontSize:10},axisLine:{lineStyle:{color:T.axis}}},
      yAxis:{type:'value',axisLabel:{color:T.muted,fontSize:10,formatter:v=>LINEUP_PK_METRIC==='asp'?`€${v}`:compact(v)},splitLine:{lineStyle:{color:T.grid}}},
      series,
    });
    if(typeof ResizeObserver!=='undefined'){
      LINEUP_PK_RO=new ResizeObserver(()=>{ if(LINEUP_PK_CHART&&!LINEUP_PK_CHART.isDisposed()) LINEUP_PK_CHART.resize(); });
      LINEUP_PK_RO.observe(chBox);
    }
  }
}

/* ---------- 全屏演示开关与视口贴合锁 ---------- */
function syncLineupViewportLock(){
  const lv=$('#lineupView');
  const root=document.documentElement, body=document.body;
  const activeTab=typeof curActiveTab==='function'?curActiveTab():'';
  const lock=!!(activeTab==='lineup'&&lv&&!lv.hidden&&LINEUP_VIEW!=='pk'&&lv.querySelector&&lv.querySelector('.lu-board'));
  if(lv&&lv.classList) lv.classList.toggle('lu-fit-viewport',lock);
  if(root&&root.classList) root.classList.toggle('lu-fit-lock',lock);
  if(body&&body.classList) body.classList.toggle('lu-fit-lock',lock);
  if(root&&root.style){
    const z=typeof APP_ZOOM!=='undefined'&&Number.isFinite(APP_ZOOM.applied)&&APP_ZOOM.applied>0?APP_ZOOM.applied:1;
    if(lock&&Math.abs(z-1)>0.001) root.style.setProperty('--lu-lock-h',`calc(100dvh / ${z})`);
    else root.style.removeProperty('--lu-lock-h');
  }
  if(lock&&typeof syncLineupXBar==='function'&&typeof requestAnimationFrame==='function'){
    requestAnimationFrame(()=>{ if(typeof syncLineupXBar==='function') syncLineupXBar(); });
  }
}
function setLineupPresent(on){
  LINEUP_PRESENT=!!on;
  document.body.classList.toggle('lu-present',LINEUP_PRESENT);
  const el=$('#lineupView'); if(el) el.classList.toggle('present',LINEUP_PRESENT);
  syncLineupViewportLock();
  if(LINEUP_PRESENT&&LINEUP_PK_CHART&&!LINEUP_PK_CHART.isDisposed()) setTimeout(()=>LINEUP_PK_CHART.resize(),60);
}
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&LINEUP_PRESENT){ setLineupPresent(false); return; }
});
/* ---------- 活口径卡：实时带入当前对阵画板真实数字的指标计算口径面板 ---------- */
function buildLineupCaliberModel(lu,matrix,focusTarget){
  const m=matrix||{cols:[],rows:[],cards:[],superGroups:[],totalScopeU:0,totalScopeE:0,totalScopeModels:0};
  const isPicked=!!(m.pickDenomMode==='picked'&&m.hasAxisPicks);
  const denomLbl=isPicked?'仅所选合计（限选对象合计 = 100%）':'真实大盘（当前市场 + 日期 + 细分类筛选全范围 = 100%）';
  const shareTag=isPicked?'占选':'占盘';
  const scopeU=Number(m.totalScopeU)||0;
  const scopeE=Number(m.totalScopeE)||0;
  const scopeAsp=scopeU>0&&scopeE>0?(scopeE/scopeU):NaN;
  const fmtU=v=>`${nf0.format(Math.round(Number(v)||0))} 台`;
  const fmtP=v=>`${((Number(v)||0)*100).toFixed(1)}%`;
  const fmtE=v=>AnyDLineup.formatEurShort(Number(v)||0);

  let focus=null;
  if(focusTarget&&focusTarget.type==='col'){
    const col=(m.cols||[]).find(c=>c.key===focusTarget.colKey);
    if(col){
      const remainU=Math.max(0,Math.round((col.totalU||0)-(col.shownU||0)));
      const axisDesc=m.subColAxis?`${m.colAxisLabel} › ${m.subColAxisLabel}`:(m.colAxisLabel||'横轴');
      focus={
        kind:'col',
        badge:`当前选中列 · ${axisDesc}`,
        title:`「${col.label}」数字实时算式`,
        lines:[
          {name:'列总销量', val:fmtU(col.totalU), expr:`该列在当前统计范围内全部 ${col.modelCount||0} 款型号销量之和（含未摆上画板的型号）`},
          {name:`${shareTag}份额`, val:fmtP(col.shareU), expr:`${nf0.format(Math.round(col.totalU||0))} ÷ ${nf0.format(Math.round(scopeU))} 台${isPicked?'（所选合计）':'（当前范围总盘）'}`},
          {name:'展出覆盖率（进度条）', val:fmtP(col.coverageU), expr:`已摆 ${col.cards.length} 张卡合计 ${nf0.format(Math.round(col.shownU||0))} 台 ÷ 该列总销量 ${nf0.format(Math.round(col.totalU||0))} 台（非大盘份额，衡量当前卡片代表性）`},
          ...(Number.isFinite(col.totalE)&&col.totalE>0&&scopeE>0?[{name:`${shareTag}额份额`, val:fmtP(col.shareE), expr:`${fmtE(col.totalE)} ÷ ${fmtE(scopeE)}`}]:[]),
        ],
        note:remainU>0?`提示：该列尚有 ${nf0.format(remainU)} 台销量未选入卡片（多为长尾型号或未入选价位段），所以展出覆盖率小于 100%。`:'当前摆出的卡片已覆盖该列全部统计销量。',
      };
    }
  }else if(focusTarget&&focusTarget.type==='super'){
    const sg=(m.superGroups||[]).find(g=>(g.superKey||g.label)===focusTarget.superKey);
    if(sg){
      focus={
        kind:'super',
        badge:`三维一级主组 · ${m.colAxisLabel||'列1'}`,
        title:`「${sg.label||'其他'}」主组占比实时算式`,
        lines:[
          {name:`一级分组${shareTag}`, val:fmtP(sg.shareU), expr:`${nf0.format(Math.round(sg.totalU||0))} ÷ ${nf0.format(Math.round(scopeU))} 台（含该主组下全部二级子列）`},
          {name:'下辖展示子列', val:`${sg.span} 列`, expr:`横向跨 ${sg.span} 个「${m.subColAxisLabel||'列2'}」子列`},
        ],
        note:'三维一级主组头部的百分比为「主组大盘销量占比」，与下方单个子列的「展出覆盖率」含义不同。',
      };
    }
  }else if(focusTarget&&focusTarget.type==='row'){
    const row=(m.rows||[]).find(r=>r.rowKey===focusTarget.rowKey);
    if(row){
      const lines=[
        {name:`${m.rowAxisLabel||'行'}大盘销量与占比`, val:`${fmtU(row.bandMktU)}（${fmtP(row.bandShareU)}）`, expr:`${nf0.format(Math.round(row.bandMktU||0))} ÷ ${nf0.format(Math.round(scopeU))} 台`},
      ];
      if(scopeE>0&&row.bandMktE>0){
        lines.push({name:'档内销额与额占比', val:`${fmtE(row.bandMktE)}（${fmtP(row.bandShareE)}）`, expr:`${fmtE(row.bandMktE)} ÷ ${fmtE(scopeE)}`});
      }
      if(Number.isFinite(row.bandAsp)&&row.bandAsp>0){
        lines.push({name:'档内加权均价', val:`€${Math.round(row.bandAsp)}`, expr:`档内总销额 ${fmtE(row.bandMktE)} ÷ 档内总销量 ${fmtU(row.bandMktU)}`});
      }
      if(m.focusLabel&&row.bandFocusShareU!=null){
        lines.push({name:`${m.focusLabel} 该档量份额`, val:fmtP(row.bandFocusShareU), expr:`${m.focusLabel} 档内 ${nf0.format(Math.round(row.bandFocusU||0))} ÷ 档内总盘 ${nf0.format(Math.round(row.bandMktU||0))} 台`});
      }
      lines.push({name:'在售款数 / 行覆盖率', val:`${row.bandModels||0} 款 · 覆盖 ${fmtP(row.bandCovU)}`, expr:`本行已摆卡片合计 ${nf0.format(Math.round(row.bandShownU||0))} ÷ 档内总销量 ${nf0.format(Math.round(row.bandMktU||0))} 台`});
      if(Number.isFinite(row.bandYoyU)){
        lines.push({name:'档位销量同比', val:`${row.bandYoyU>=0?'+':''}${(row.bandYoyU*100).toFixed(1)}%`, expr:'(本期档内销量 ÷ 同期档内销量) - 1'});
      }
      focus={
        kind:'row',
        badge:`当前选中行 · ${m.rowAxisLabel||'价格档'}`,
        title:`「${row.band&&row.band.label||''}」行头指标实时算式`,
        lines,
        note:'点击左上角「价格档/行头 ⚙」可自由切换最多 4 项行头展示指标，Web / PNG / PPT 同步生效。',
      };
    }
  }

  const egCol=(m.cols&&m.cols[0])||null;
  const egSg=(m.superGroups&&m.superGroups[0])||null;
  const egRow=(m.rows||[]).find(r=>!r.isEmpty)||(m.rows&&m.rows[0])||null;
  const egCard=(m.cards||[]).slice().sort((a,b)=>(b.u||0)-(a.u||0))[0]||null;
  let egOpp=null;
  for(const r of (m.rows||[])){
    for(const cell of (r.cells||[])){
      if(!cell.cards.length&&cell.mktU>0){ egOpp={row:r.band.label, col:((m.cols||[]).find(c=>c.key===cell.colKey)||{}).label||'', u:cell.mktU}; break; }
    }
    if(egOpp) break;
  }

  const sections=[
    {
      id:'col',
      title:'① 列头与三维主组头指标',
      active:focus&&(focus.kind==='col'||focus.kind==='super'),
      rows:[
        {name:'列总销量（台）', formula:'当前统计范围（市场 + 日期 + 细分类筛选）内，归属该列的全部型号销量之和（含未摆卡片型号）', eg:egCol?`${egCol.label}：${fmtU(egCol.totalU)}（共 ${egCol.modelCount||0} 款）`:'—'},
        {name:`${shareTag}份额（占盘 / 占选）`, formula:`列总销量 ÷ 当前分母总销量（${isPicked?'仅算限选对象合计':'全范围真实大盘'}）`, eg:egCol?`${egCol.label}：${fmtP(egCol.shareU)} = ${nf0.format(Math.round(egCol.totalU||0))} ÷ ${nf0.format(Math.round(scopeU))}`:'—'},
        {name:'展出覆盖率 & 进度条', formula:'本列已摆出的所有产品卡销量之和 ÷ 该列总销量（衡量当前选品代表性，不是大盘份额）', eg:egCol?`${egCol.label}：${fmtP(egCol.coverageU)} = 已摆 ${egCol.cards.length} 张卡 ${nf0.format(Math.round(egCol.shownU||0))} ÷ ${nf0.format(Math.round(egCol.totalU||0))}`:'—'},
        {name:'三维一级主组占比（列1）', formula:'该一级主组在当前分母范围内的总销量 ÷ 当前分母总销量', eg:(m.subColAxis&&egSg)?`${egSg.label||'其他'}：${fmtP(egSg.shareU)} = ${nf0.format(Math.round(egSg.totalU||0))} ÷ ${nf0.format(Math.round(scopeU))}`:'开启「＋ 第3维」后显示'},
      ],
    },
    {
      id:'row',
      title:`② 左侧行头（${m.rowAxisLabel||'价格档'}）指标`,
      active:focus&&focus.kind==='row',
      rows:[
        {name:'大盘量/额占比', formula:'该行（档位）全部型号销量/销额 ÷ 当前分母总销量/总销额', eg:egRow?`${egRow.band.label}：量 ${fmtP(egRow.bandShareU)}（${fmtU(egRow.bandMktU)}）`:'—'},
        {name:'我方份额（关注对象）', formula:'关注品牌/集团在该行内的销量 ÷ 该行大盘总销量', eg:(egRow&&m.focusLabel&&egRow.bandFocusShareU!=null)?`${egRow.band.label} · ${m.focusLabel}：${fmtP(egRow.bandFocusShareU)}`:'在「筛选分类」设定关注对象后显示'},
        {name:'档内均价 / 在售款数', formula:'档内总销额 ÷ 档内总销量；统计当前范围内该行有销量的型号数量', eg:(egRow&&Number.isFinite(egRow.bandAsp))?`${egRow.band.label}：€${Math.round(egRow.bandAsp)} · ${egRow.bandModels||0} 款`:'—'},
        {name:'量/额同比与行覆盖率', formula:'同比 = (本期 ÷ 同期) - 1；行覆盖率 = 本行已摆卡片销量之和 ÷ 该行大盘销量', eg:egRow?`${egRow.band.label}：行覆盖 ${fmtP(egRow.bandCovU)}`:'—'},
        {name:'双色横向占比条', formula:'浅色外条 = 本行占比 ÷ 最大行占比（突出主力档）；深色内条 = 我方在该行的份额占比', eg:egRow?`相对最大行体量直观缩放`:'—'},
      ],
    },
    {
      id:'card',
      title:'③ 单张产品卡片指标',
      active:false,
      rows:[
        {name:'均价（ASP）', formula:'单型号取当期均价；多型号合并系列按加权均价 = Σ成员销额 ÷ Σ成员销量', eg:egCard?`${egCard.brand} ${egCard.displayName}：€${Math.round(egCard.asp||0)}${egCard.members.length>1?`（${egCard.members.length} 款加权）`:''}`:'—'},
        {name:'销量（Units）/ 销额（Sales）', formula:'单型号为当期销量/销额；合并系列为所有成员型号当期销量/销额之和', eg:egCard?`${egCard.displayName}：${fmtU(egCard.u)}${Number.isFinite(egCard.e)?' · '+fmtE(egCard.e):''}`:'—'},
        {name:'量份额 / 额份额', formula:'型号（或合并系列）销量/销额 ÷ 当前独立市场+日期+细分类筛选全范围的总盘', eg:(egCard&&Number.isFinite(egCard.share))?`${egCard.displayName}：量份额 ${fmtP(egCard.share)}${Number.isFinite(egCard.eshare)?' · 额份额 '+fmtP(egCard.eshare):''}`:'—'},
        {name:'价格指数（PI）', formula:'代表型号均价 ÷ 当前统计范围市场均价 × 100（100 即市场均价线，>100 高于均价）', eg:(egCard&&Number.isFinite(egCard.pidx))?`${egCard.displayName}：PI ${Math.round(egCard.pidx)}${Number.isFinite(scopeAsp)?`（市场均价约 €${Math.round(scopeAsp)}）`:''}`:'—'},
        {name:'同比（YoY）/ 份额变动 / 新品', formula:'销量或销额同比 = (本期 ÷ 同期) - 1；份额变动单位为百分点（pp）；同期为 0 且本期 > 0 标为「新品」', eg:egCard?(egCard.isNew?`${egCard.displayName}：新品`:(Number.isFinite(egCard.gr)?`${egCard.displayName}：量同比 ${egCard.gr>=0?'+':''}${(egCard.gr*100).toFixed(1)}%`:'无同期基数时留空')):'—'},
      ],
    },
    {
      id:'badge',
      title:'④ 冠军徽章与机会带',
      active:false,
      rows:[
        {name:'量额双首 / 销量第1 / 销额第1', formula:'仅在「当前这一列已摆出的卡片」内部比较销量与销额第一名（非全市场排名）', eg:egCard&&egCard.badge?`${egCard.displayName}：${egCard.badge}`:'按各列内已展卡片自动标注'},
        {name:'机会带（空格内大盘提示）', formula:'该交叉格在当前统计范围内存在真实市场销量，但当前阵容在该格尚未摆放任何卡片', eg:egOpp?`例如「${egOpp.col} × ${egOpp.row}」：大盘 ${AnyDLineup.formatUnitsShort(egOpp.u)} 台`:'当前未出现空白机会带'},
      ],
    },
  ];

  const scopeSummary=[
    {k:'统计范围', v:`${luMarketText(lu)} · ${luPeriodText(lu)}`, sub:luScopeText(lu)},
    {k:'份额分母口径', v:isPicked?'仅所选合计':'真实大盘', sub:denomLbl},
    {k:'分母总盘体量', v:`${fmtU(scopeU)}${scopeE>0?' / '+fmtE(scopeE):''}`, sub:`共 ${nf0.format(m.totalScopeModels||0)} 款${Number.isFinite(scopeAsp)?` · 范围均价 €${Math.round(scopeAsp)}`:''}`},
    {k:'当前画板展出', v:`${(m.cols||[]).length} 列 · ${m.seriesCount||0} 张卡`, sub:`合计包含 ${m.memberCount||0} 款型号`},
  ];

  return {scopeSummary, focus, sections, denomLbl, shareTag};
}

function buildLineupCaliberText(lu,matrix,focusTarget){
  const cal=buildLineupCaliberModel(lu,matrix,focusTarget);
  const out=[
    `【AnyD 产品对阵 · 数字计算口径说明】`,
    `阵容：${lu.title.trim()||lu.name||luDefaultTitle(lu)}`,
    ...cal.scopeSummary.map(x=>`- ${x.k}：${x.v}（${x.sub}）`),
  ];
  if(cal.focus){
    out.push('', `【当前聚焦】${cal.focus.title}`);
    cal.focus.lines.forEach(l=>out.push(`- ${l.name}：${l.val}  |  ${l.expr}`));
    if(cal.focus.note) out.push(`  注：${cal.focus.note}`);
  }
  cal.sections.forEach(sec=>{
    out.push('', sec.title);
    sec.rows.forEach(r=>out.push(`- ${r.name}：${r.formula}（当前例：${r.eg}）`));
  });
  return out.join('\n');
}

function openLineupCaliberModal(lu,matrix,focusTarget){
  lu=lu||activeLineup();
  const box=$('#modalBody'), shell=$('#modal .modal-box');
  if(!box||!shell) return;
  disposeCharts(box);
  shell.classList.remove('xl','card-sheet');
  shell.classList.add('lu-cal-sheet');
  box.innerHTML='';

  const cal=buildLineupCaliberModel(lu,matrix,focusTarget);
  const copyText=()=>{
    const txt=buildLineupCaliberText(lu,matrix,focusTarget);
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(txt).then(()=>toast('已复制全部计算口径与当前真实算式')).catch(()=>toast('复制失败，请手动选中复制'));
    }else{
      toast('当前环境不支持自动剪贴板写入');
    }
  };

  box.append(
    h('div',{class:'lu-cal-hd'},
      h('div',{class:'lu-cal-ht'},
        h('h2',null,'对阵页面数字计算口径'),
        h('p',{class:'note'},`${luMarketText(lu)} · ${luPeriodText(lu)} · 所有指标均实时联动当前画板数据`)),
      h('div',{class:'lu-cal-hacts'},
        h('button',{type:'button',class:'btn sm',onclick:copyText},'📋 复制口径说明'),
        h('button',{type:'button',class:'btn sm primary',onclick:()=>closeModal()},'知道了'))),
    h('div',{class:'lu-cal-scope'},
      ...cal.scopeSummary.map(s=>h('div',{class:'lu-cal-sc-item'},
        h('span',{class:'lu-cal-sc-k'},s.k),
        h('b',{class:'lu-cal-sc-v'},s.v),
        h('small',{class:'lu-cal-sc-sub'},s.sub)))));

  if(cal.focus){
    box.append(h('section',{class:'lu-cal-focus'},
      h('div',{class:'lu-cal-fhd'},
        h('span',{class:'lu-cal-fbadge'},cal.focus.badge),
        h('h3',null,cal.focus.title)),
      h('div',{class:'lu-cal-flist'},
        ...cal.focus.lines.map(ln=>h('div',{class:'lu-cal-frow'},
          h('span',{class:'lu-cal-fn'},ln.name),
          h('b',{class:'lu-cal-fv'},ln.val),
          h('span',{class:'lu-cal-fe'},ln.expr)))),
      cal.focus.note?h('div',{class:'lu-cal-fnote'},cal.focus.note):null));
  }

  cal.sections.forEach(sec=>{
    const tbl=h('table',{class:'lu-cal-tbl'},
      h('thead',null,h('tr',null,h('th',null,'显示指标'),h('th',null,'计算口径与公式'),h('th',null,'当前画板真实示例'))),
      h('tbody',null,...sec.rows.map(r=>h('tr',null,
        h('td',{class:'lu-cal-td-n'},r.name),
        h('td',{class:'lu-cal-td-f'},r.formula),
        h('td',{class:'lu-cal-td-e'},r.eg)))));
    box.append(h('section',{class:'lu-cal-sec'+(sec.active?' active':'')},
      h('h3',null,sec.title),
      h('div',{class:'lu-cal-tbl-wrap'},tbl)));
  });

  MODAL_ON_CLOSE=()=>{
    const s=$('#modal .modal-box');
    if(s) s.classList.remove('lu-cal-sheet');
  };
  $('#modal').hidden=false;
}

/* ---------- 主入口：渲染「对阵」工作区 ---------- */
function renderLineupTab(){
  const root=$('#lineupView'); if(!root) return;
  disposeLineupPkChart();
  disposeLineupMatrixObservers();
  if(!MODEL_PHOTOS_LOADED) loadModelPhotos().catch(()=>{});
  root.innerHTML='';
  if(!DS||!DS.cols||!DS.cols.MODEL){
    root.append(h('div',{class:'lu-empty compact'},h('h3',null,'当前数据缺少型号列')));
    if(typeof TAB_DIRTY!=='undefined'){ TAB_DIRTY.lineup=false; TAB_RENDERED.lineup=true; }
    return;
  }
  try{
  const lu=activeLineup();
  const {mr, matrix:rawMatrix, hiddenCount, hiddenModels}=luBuildCurrentMatrix(lu);
  const matrix=rawMatrix||{cols:[],bands:[],rows:[],cards:[],multiBrand:false,is3d:false,rowAxis:luRowAxis(lu),colAxis:luColAxis(lu),subColAxis:luSubColAxis(lu),totalU:0,totalE:0};

  // 全屏演示悬浮条
  root.append(h('div',{class:'lu-pres-bar'},
    h('span',{class:'lu-pres-title'},lu.title.trim()||luDefaultTitle(lu)),
    h('span',{class:'sp'}),
    h('button',{class:'btn sm',onclick:()=>exportLineupPptx(lu,matrix,false)},'导出 PPT'),
    h('button',{class:'btn sm primary',onclick:()=>setLineupPresent(false)},'退出全屏')));

  // 主控制栏（精简两层：行1 阵容+范围+视图+演示导出；行2 按当前视图呈现矩阵或 PK 专属操作）
  const presetSel=h('select',{class:'inp sm lu-preset-sel',title:'切换阵容',onchange:e=>{ LINEUP_ACTIVE=e.target.value; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_LENS_OPEN=false; LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear(); LINEUP_STALE_BANNER=null; saveLineups(); renderLineupTab(); }});
  LINEUPS.forEach(x=>presetSel.append(h('option',{value:x.id,selected:x.id===lu.id},x.name)));

  const colOrdKey=luColOrderKey(lu);
  const hasCustomCols=!!(lu.colOrder&&lu.colOrder[colOrdKey]&&lu.colOrder[colOrdKey].length);
  const presetBtn=h('button',{id:'luPresetBtn',class:'btn sm icon-txt',title:'阵容管理',onclick:e=>{
    const anchor=e.currentTarget;
    menu(anchor,{title:lu.name},[
      {label:'＋ 新建阵容',fn:()=>setTimeout(()=>openLineupPromptPop(anchor,{
        title:'新建阵容', value:'新对阵阵容', placeholder:'输入新阵容名称', confirmLabel:'创建',
        onSubmit:n=>{
          luPushUndo('新建阵容');
          const nl=makeDefaultLineup(n);
          LINEUPS.push(nl); LINEUP_ACTIVE=nl.id;
          LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_LENS_OPEN=false; LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear();
          saveLineups(); renderLineupTab();
          luToastUndo(`已新建阵容「${nl.name}」`);
        },
      }),0)},
      {label:'重命名阵容',fn:()=>setTimeout(()=>openLineupPromptPop(anchor,{
        title:'重命名阵容', value:lu.name, placeholder:'输入阵容名称', confirmLabel:'保存',
        onSubmit:n=>{
          if(n===lu.name) return;
          luPushUndo('重命名阵容');
          lu.name=n; saveLineups(); renderLineupTab();
          luToastUndo(`已重命名为「${n}」`);
        },
      }),0)},
      {label:'复制阵容',fn:()=>{
        luPushUndo('复制阵容');
        const cp=clone(lu); cp.id='lu_'+uid(); cp.name=lu.name+'（副本）';
        LINEUPS.push(cp); LINEUP_ACTIVE=cp.id; LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear();
        saveLineups(); renderLineupTab();
        luToastUndo(`已复制为「${cp.name}」`);
      }},
      ...(hasCustomCols?[{label:'↺ 恢复默认列序',fn:()=>{ luPushUndo('恢复默认列序'); delete lu.colOrder[colOrdKey]; saveLineups(); renderLineupTab(); luToastUndo('已恢复默认列序'); }}]:[]),
      '-',
      {label:'删除阵容',danger:true,fn:()=>{
        luPushUndo(`删除阵容「${lu.name}」`);
        if(LINEUPS.length<=1){
          lu.items=[]; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear();
          saveLineups(); renderLineupTab();
          luToastUndo('已清空当前阵容');
          return;
        }
        const delName=lu.name;
        LINEUPS=LINEUPS.filter(x=>x.id!==lu.id); LINEUP_ACTIVE=LINEUPS[0].id;
        LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear();
        saveLineups(); renderLineupTab();
        luToastUndo(`已删除阵容「${delName}」`);
      }},
    ]);
  }},'⋯');

  // 自由横纵轴 + 渐进式第 3 维选择器（2D: 横 [＋第3维] ⇄ 纵；3D: 列1 › 列2 [×] ⇄ 纵）
  const availAxes=AnyDLineup.LINEUP_AXES.filter(a=>a.id!=='eec'||F('EEC'));
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const colSel=h('select',{class:'inp sm lu-axis-sel',title:subA?'选择一级列分组维度（列1）':'选择横轴（列）分类维度',onchange:e=>{
    const v=e.target.value;
    if(v===colA) return;
    const lbl=AnyDLineup.axisLabelOf(v);
    luPushUndo(`切换${subA?'列1':'横轴'}为${lbl}`);
    if(v===rowA){ lu.rowAxis=colA; }
    else if(subA&&v===subA){ lu.subColAxis=colA; }
    lu.colAxis=v; lu.axisMode=v;
    luAfterDimensionChange(lu,`${subA?'列1':'横轴'}已切换为「${lbl}」`);
  }});
  const rowSel=h('select',{class:'inp sm lu-axis-sel',title:'选择纵轴（行）分类维度',onchange:e=>{
    const v=e.target.value;
    if(v===rowA) return;
    const lbl=AnyDLineup.axisLabelOf(v);
    luPushUndo(`切换纵轴为${lbl}`);
    if(v===colA){ lu.colAxis=rowA; lu.axisMode=rowA; }
    else if(subA&&v===subA){ lu.subColAxis=rowA; }
    lu.rowAxis=v;
    luAfterDimensionChange(lu,`纵轴已切换为「${lbl}」`);
  }});
  availAxes.forEach(a=>{
    colSel.append(h('option',{value:a.id,selected:a.id===colA},`${subA?'列1':'横'}：${a.label}`));
    rowSel.append(h('option',{value:a.id,selected:a.id===rowA},`纵：${a.label}`));
  });
  const colPicks=luAxisPicksFor(lu,colA), subPicks=subA?luAxisPicksFor(lu,subA):[], rowPicks=luAxisPicksFor(lu,rowA);
  const mkPickBtn=(id,role,picks,axLbl)=>h('button',{
    id, type:'button',
    class:'btn sm ghost lu-axis-pick'+(picks.length?' on':''),
    title:picks.length
      ?`已限定${axLbl}（${picks.join(' / ')}）· 点击修改对阵对象或每格 Top N`
      :`点选具体要对阵的${axLbl}及每格头几名`,
    onclick:e=>openLineupAxisPickPop(e.currentTarget,lu,role),
  },picks.length?`${picks.length}项`:'限选');
  const pickColBtn=mkPickBtn('luPickColBtn','col',colPicks,AnyDLineup.axisLabelOf(colA));
  const pickRowBtn=mkPickBtn('luPickRowBtn','row',rowPicks,AnyDLineup.axisLabelOf(rowA));
  let subNodes;
  if(subA){
    const subSel=h('select',{id:'luSubColSel',class:'inp sm lu-axis-sel',title:'选择二级子列维度（列2）',onchange:e=>{
      const v=e.target.value;
      if(v===subA) return;
      const lbl=AnyDLineup.axisLabelOf(v);
      luPushUndo(`切换列2为${lbl}`);
      if(v===colA){ lu.colAxis=subA; lu.axisMode=subA; }
      else if(v===rowA){ lu.rowAxis=subA; }
      lu.subColAxis=v;
      luAfterDimensionChange(lu,`列2已切换为「${lbl}」`);
    }});
    availAxes.forEach(a=>subSel.append(h('option',{value:a.id,selected:a.id===subA},`列2：${a.label}`)));
    const pickSubBtn=mkPickBtn('luPickSubBtn','subCol',subPicks,AnyDLineup.axisLabelOf(subA));
    const sepBtn=h('button',{type:'button',class:'lu-axis-sep',title:'切换推荐三维组合',onclick:e=>openLineup3dPop(e.currentTarget,lu)},'›');
    const clr3dBtn=h('button',{id:'lu3dClrBtn',type:'button',class:'btn sm ghost lu-3d-clr',title:'收起第3维，返回二维矩阵',onclick:()=>{
      luPushUndo('收起第3维');
      lu.subColAxis='';
      luAfterDimensionChange(lu,'已恢复二维对阵视图');
    }},'×');
    subNodes=[sepBtn,subSel,pickSubBtn,clr3dBtn];
  }else{
    subNodes=[h('button',{
      id:'lu3dAddBtn',type:'button',class:'btn sm ghost lu-3d-add',
      title:'叠加第 3 维嵌套子列，开启三维对比（列1 × 列2 × 纵轴）',
      onclick:e=>openLineup3dPop(e.currentTarget,lu),
    },'＋ 第3维')];
  }
  const swapAxisBtn=h('button',{
    type:'button',
    class:'btn sm ghost lu-axis-swap',
    title:subA?'一键互换列1与纵轴':'一键互换横轴与纵轴',
    onclick:()=>{
      luPushUndo('互换横纵轴');
      lu.colAxis=rowA; lu.axisMode=rowA; lu.rowAxis=colA;
      luAfterDimensionChange(lu,'横纵轴已互换');
    },
  },'⇄');
  const axisPair=h('div',{class:'lu-axis-pair'+(subA?' is-3d':''),role:'group','aria-label':subA?'三维对阵轴设置':'横纵轴分类'},colSel,pickColBtn,...subNodes,swapAxisBtn,rowSel,pickRowBtn);

  const hasPriceAxis=colA==='price'||subA==='price'||rowA==='price';
  const curPrefs=luCardPrefs();
  const pcSpec=luPriceSpec(lu);
  const priceShort=pcSpec.mode==='step'?`每€${LU_PRICE_NUMBER.format(pcSpec.step)}`:`${(matrix&&matrix.bands&&matrix.bands.length)||11}档`;
  const layoutBtn=h('button',{
    id:'luLayoutBtn',
    type:'button',
    class:'btn sm lu-layout-btn',
    title:'统一调整卡片字段与图示、行头指标及价格分档（Web / PNG / PPT 实时同步）',
    onclick:e=>openLineupLayoutPop(e.currentTarget,lu,mr,matrix,'card'),
  },hasPriceAxis?`样式与分档 · ${priceShort} ▾`:`样式与行头 · ${curPrefs.fields.length}项 ▾`);
  const pStats=luPhotoStats(matrix);
  const photoLibBtn=h('button',{
    id:'luPhotoLibBtn',
    type:'button',
    class:'btn sm lu-photo-btn'+(pStats.boardMatched?' has-photos':''),
    title:`管理全局型号实物图库（本画板已配 ${pStats.boardMatched}/${pStats.boardTotal}，本机共 ${pStats.totalLib} 款；支持全库按品牌补齐与连续贴图流水线）`,
    onclick:()=>openLineupPhotoModal(lu,matrix),
  },pStats.boardMatched?`📷 实物图 ${pStats.boardMatched}/${pStats.boardTotal}`:'📷 实物图');

  const hasItems=lu.items.length>0;
  const seedBtn=h('button',{id:'luPickModelsBtn',class:'btn sm',onclick:e=>menu(e.currentTarget,{title:hasItems?'选品与生成（可撤销）':'挑选型号或自动生成'},[
    {label:'🔍 手动挑选型号加入…',fn:openLineupPicker},
    '-',
    ...(hasItems?[
      {note:'补齐空缺格（保留现有已选与合并）'},
      {label:'✨ 补齐空缺格（每格 Top 1）',fn:()=>luAutoSeed(1,'both',{fillOnly:true})},
      {label:'✨ 补齐空缺格（每格 Top 2）',fn:()=>luAutoSeed(2,'both',{fillOnly:true})},
      '-',
      {note:'重新生成（替换整个阵容）'},
      {label:'替换：每格 Top 1（量额代表）',fn:()=>luAutoSeed(1,'both')},
      {label:'替换：每格 Top 2（主力 + 补充）',fn:()=>luAutoSeed(2,'both')},
      {label:'替换：每格 Top 3（完整梯队）',fn:()=>luAutoSeed(3,'both')},
      {label:'替换：每格 Top 4（深度覆盖）',fn:()=>luAutoSeed(4,'both')},
      {label:'替换：每格按销量 Top 2',fn:()=>luAutoSeed(2,'units')},
      {label:'替换：每格按销额 Top 2',fn:()=>luAutoSeed(2,'eur')},
      '-',
      {label:'清空阵容',danger:true,fn:()=>{ luPushUndo('清空阵容'); lu.items=[]; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear(); saveLineups(); renderLineupTab(); luToastUndo('已清空当前阵容'); }},
    ]:[
      {label:'✨ 自动初选：每格 Top 1（量额代表）',fn:()=>luAutoSeed(1,'both')},
      {label:'✨ 自动初选：每格 Top 2（主力 + 补充）',fn:()=>luAutoSeed(2,'both')},
      {label:'✨ 自动初选：每格 Top 3（完整梯队）',fn:()=>luAutoSeed(3,'both')},
      {label:'✨ 自动初选：每格按销量 Top 2',fn:()=>luAutoSeed(2,'units')},
      {label:'✨ 自动初选：每格按销额 Top 2',fn:()=>luAutoSeed(2,'eur')},
    ]),
  ])},'＋ 选品 ▾');

  const expBtn=h('button',{id:'luExportBtn',type:'button',class:'btn sm primary',disabled:!matrix.cards.length,title:'PPT 实时分页体检、16:9 预览、防乱版设置与一键导出 PPT / PNG / Excel',onclick:e=>openLineupExportPop(e.currentTarget,lu)},'导出 ▾');

  const viewSw=h('div',{class:'lu-seg'},
    h('button',{type:'button',class:'btn sm'+(LINEUP_VIEW==='matrix'?' on':''),onclick:()=>{ LINEUP_VIEW='matrix'; renderLineupTab(); }},'▦ 矩阵'),
    h('button',{type:'button',class:'btn sm'+(LINEUP_VIEW==='pk'?' on':''),onclick:()=>{ LINEUP_VIEW='pk'; renderLineupTab(); }},'⚖ 参数 PK'));

  const mktPerText=`${luMarketText(lu)} · ${luPeriodText(lu)}`;
  const scopeBtn=h('button',{
    id:'luScopeBtn', type:'button',
    class:'lu-scope-chip independent',
    title:'本对阵独立市场与日期（与分析页解耦，互不影响）',
    onclick:e=>openLineupScopePop(e.currentTarget,lu),
  },'📍 '+(mktPerText.slice(0,28)+(mktPerText.length>28?'…':''))+' ▾');

  const fCnt=luFilterCount(lu);
  const focVal=luEffectiveFocus(lu);
  const filterBtn=h('button',{
    id:'luFilterBtn', type:'button',
    class:'btn sm lu-filter-btn'+(fCnt||focVal?' on':''),
    title:'在本对阵内独立筛选品类、品牌、能效、尺寸、无霜、上市年份及更多字段',
    onclick:e=>openLineupFilterPop(e.currentTarget,lu),
  },fCnt?`筛选 (${fCnt}) ▾`:(focVal?`筛选 · 关注 ${focVal} ▾`:'筛选 ▾'));

  // 行 2：根据当前视图（矩阵 vs 参数 PK）自适应呈现上下文操作
  const subRow=LINEUP_VIEW==='pk'
    ? h('div',{class:'lu-row lu-row-sub'},
        h('button',{type:'button',class:'btn sm lu-pill-tog'+(LINEUP_PK_DIFF?' on':''),onclick:()=>{ LINEUP_PK_DIFF=!LINEUP_PK_DIFF; renderLineupTab(); }},'仅看差异'),
        LINEUP_SEL.size>=2?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ LINEUP_SEL.clear(); LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear(); renderLineupTab(); }},`已限定 ${LINEUP_SEL.size} 款 ×`):null,
        LINEUP_PK_HIDDEN.size?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ LINEUP_PK_HIDDEN.clear(); renderLineupTab(); }},`已移出 ${LINEUP_PK_HIDDEN.size} 列 · 恢复全部`):null,
        h('span',{class:'lu-pk-bar-info'},'拖拽列头可并排换位 · 点型号名看完整档案'),
        h('span',{class:'sp'}),
        h('button',{type:'button',class:'btn sm',onclick:openLineupPicker},'＋ 添加对比机'))
    : h('div',{class:'lu-row lu-row-sub'},
        axisPair,
        h('span',{class:'sp'}),
        layoutBtn,
        photoLibBtn,
        seedBtn);

  // 活跃分类筛选与定向对阵胶囊条（仅在设置了筛选/限选/关注时出现，零闲置占位）
  const activeChips=[];
  for(const e of luActiveFilterEntries(lu)){
    activeChips.push(h('span',{class:'lu-fchip'+(e.tab==='spec'?' spec':'')},
      h('em',null,e.label),
      h('b',null,e.text),
      h('button',{type:'button',title:`清除${e.label}筛选`,onclick:()=>{
        luPushUndo(`清除${e.label}筛选`);
        const nf=normLineupFilters(lu.filters);
        e.clear(nf);
        lu.filters=normLineupFilters(nf);
        luAfterDimensionChange(lu,`已清除${e.label}筛选`);
      }},'×')));
  }
  const activePickAxes=[
    ['col',colA,colPicks,pickColBtn],
    ...(subA?[['subCol',subA,subPicks,null]]:[]),
    ['row',rowA,rowPicks,pickRowBtn],
  ].filter(([,,pks])=>pks.length>0);
  activePickAxes.forEach(([role,axId,pks,btnRef])=>{
    const axLbl=AnyDLineup.axisLabelOf(axId);
    activeChips.push(h('span',{class:'lu-fchip pick'},
      h('em',null,`对阵${axLbl}`),
      h('button',{type:'button',class:'lu-fchip-edit',title:`修改${axLbl}定向对象与 Top N`,onclick:e=>openLineupAxisPickPop(btnRef||e.currentTarget,lu,role)},
        pks.slice(0,3).join(' / ')+(pks.length>3?` +${pks.length-3}`:'')),
      h('button',{type:'button',title:`取消${axLbl}限选`,onclick:()=>{
        luPushUndo(`取消${axLbl}限选`);
        lu.axisPicks=normAxisPicks(lu.axisPicks);
        delete lu.axisPicks[axId];
        luAfterDimensionChange(lu,`已恢复${axLbl}不限`);
      }},'×')));
  });
  if(activePickAxes.length){
    const sr=luSeedRule(lu);
    activeChips.push(h('span',{class:'lu-fchip pick-rule'},
      h('em',null,'规则'),
      h('b',null,`每格 Top ${sr.perCell} · ${luRankByLabel(sr.rankBy)}`)));
    if(luPickDenomMode(lu)==='picked'){
      activeChips.push(h('span',{class:'lu-fchip pick-rule'},
        h('em',null,'分母'),
        h('b',null,'所选合计'),
        h('button',{type:'button',title:'恢复为真实大盘分母',onclick:()=>{
          luPushUndo('恢复真实大盘分母');
          lu.pickDenomMode='market';
          saveLineups(); renderLineupTab();
          luToastUndo('已恢复保留真实大盘分母');
        }},'×')));
    }
  }
  if(focVal){
    activeChips.push(h('span',{class:'lu-fchip focus'},
      h('em',null,'关注'),
      h('b',null,focVal),
      h('button',{type:'button',title:'恢复自动识别关注对象',onclick:()=>{
        luPushUndo('清除关注对象');
        lu.focus=''; saveLineups(); renderLineupTab();
        luToastUndo('已恢复自动识别关注对象');
      }},'×')));
  }
  const filterBar=activeChips.length?h('div',{class:'lu-fbar'},
    ...activeChips,
    h('button',{type:'button',class:'link lu-fbar-clr',onclick:()=>{
      luPushUndo('清空全部筛选与限选');
      lu.filters=normLineupFilters(null); lu.focus=''; lu.axisPicks={}; lu.pickDenomMode='market';
      luAfterDimensionChange(lu,'已清空对阵筛选与轴限选');
    }},'清空全部')):null;

  const needsRefresh=!!((LINEUP_STALE_BANNER&&LINEUP_STALE_BANNER.luId===lu.id)||hiddenCount>0);
  const refreshBtn=h('button',{
    id:'luRefreshBtn',
    type:'button',
    class:'btn sm lu-refresh-btn'+(needsRefresh?' is-dirty':''),
    title:'根据当前市场、期间、筛选分类与限选刷新对阵卡片（可单步撤销）',
    onclick:()=>luRefreshByFilters(lu),
  },'🔄 刷新');
  const searchBtn=h('button',{
    id:'luSearchBtn',
    type:'button',
    class:'btn sm lu-search-btn',
    title:'快速搜索任意型号并一键加入当前对阵（支持全市场查找）',
    onclick:e=>openLineupSearchPop(e.currentTarget,lu),
  },'🔍 搜型号');
  const scopeGroup=h('div',{class:'lu-scope-grp'},scopeBtn,filterBtn);
  const toolbar=h('div',{class:'lu-toolbar'},
    h('div',{class:'lu-row'},
      presetSel, presetBtn, scopeGroup, refreshBtn, searchBtn, h('span',{class:'sp'}), viewSw,
      h('button',{class:'btn sm ghost',title:'全屏演示（Esc 退出）',disabled:!matrix.cards.length,onclick:()=>setLineupPresent(true)},uiIcEl('present',14),'演示'),
      expBtn),
    subRow,
    filterBar);

  const stage=h('div',{class:'lu-stage'});
  root.append(toolbar, stage);

  if(LINEUP_VIEW==='pk') renderLineupPK(stage,lu,mr,matrix);
  else renderLineupMatrix(stage,lu,mr,matrix,hiddenCount,hiddenModels);

  root.append(h('button',{
    id:'luCaliberFab',
    type:'button',
    class:'lu-cal-fab',
    title:'查看本对阵页面所有显示数字的计算口径与当前真实算式（也可直接点击列头或行头数字）',
    onclick:()=>openLineupCaliberModal(lu,matrix,null),
  },h('i',{class:'lu-cal-fab-ic','aria-hidden':'true'},'?'),h('span',null,'口径')));
  if(typeof applyContentZoom==='function') applyContentZoom('lineup',null,{skipSave:true,announce:false});
  syncLineupViewportLock();
  if(typeof TAB_DIRTY!=='undefined'){ TAB_DIRTY.lineup=false; TAB_RENDERED.lineup=true; }
  }catch(err){
    console.error('renderLineupTab failed',err);
    syncLineupViewportLock();
    if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY.lineup=true;
    root.replaceChildren(h('div',{class:'lu-empty compact'},
      h('h3',null,'对阵视图加载遇到异常'),
      h('p',{class:'note'},err&&err.message?String(err.message):'请点击下方按钮重试加载'),
      h('div',{class:'lu-empty-acts'},
        h('button',{type:'button',class:'btn primary',onclick:()=>renderLineupTab()},'重新加载对阵'))));
  }
}
/* ===== END 08c-lineup-render.js ===== */
