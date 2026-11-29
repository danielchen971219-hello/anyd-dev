/* ===== BEGIN 08-lineup.js ===== */
/* AnyD 应用模块 · 08-lineup.js — 产品阵容二维对阵图、同平台合系列、参数 PK 与全屏演示 */

const LU_BRAND_COLORS = {
  haier:'#015AAA', candy:'#0284C7', hoover:'#0369A1',
  beko:'#0072CE', blomberg:'#1D4ED8', grundig:'#334155', indesit:'#2563EB', hotpoint:'#C2410C', whirlpool:'#D97706',
  hisense:'#00897B', gorenje:'#0F766E', fridgemaster:'#0D9488',
  bosch:'#B91C1C', siemens:'#0F4C81', neff:'#7C3AED', bsh:'#B91C1C',
  lg:'#A50034', samsung:'#1428A0', liebherr:'#92400E', miele:'#991B1B',
  electrolux:'#1E3A8A', aeg:'#374151', zanussi:'#CA8A04',
};
const LU_FALLBACK_COLORS = ['#015AAA','#0F766E','#B45309','#6D28D9','#BE123C','#1D4ED8','#334155'];
function luBrandColor(brand){
  const k=String(brand||'').trim().toLowerCase();
  if(LU_BRAND_COLORS[k]) return LU_BRAND_COLORS[k];
  let h0=0; for(let i=0;i<k.length;i++) h0=(h0*31+k.charCodeAt(i))>>>0;
  return LU_FALLBACK_COLORS[h0%LU_FALLBACK_COLORS.length];
}

let LINEUPS=[], LINEUP_ACTIVE='', LINEUP_VIEW='matrix', LINEUP_PRESENT=false;
let LINEUP_PK_REF='', LINEUP_PK_DIFF=false, LINEUP_PK_METRIC='u', LINEUP_SPOTLIGHT='';
const LINEUP_LENSES=new Set();
let LINEUP_PK_ORDER=[], LINEUP_PK_SCROLL_X=0, LINEUP_MX_SCROLL_X=0;
let LINEUP_PK_CHART=null, LINEUP_PK_RO=null;
const LINEUP_SEL=new Set();
const LU_INFO_CACHE={sig:'',map:new Map()};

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
function luWireframeSvgHtml(spec,scale,trueScale){
  const s=spec&&spec.lines?spec:AnyDLineup.buildWireframeSpec(spec);
  const isBi=!!(s.builtIn||s.dashed);
  const sc=Number(scale)||0.54;
  if(trueScale){
    // 真实物理等比缩放（统一标尺 980×2050 mm，固定画布同底对齐，高矮宽窄一目了然）
    const vw=52, vh=98, pad=4;
    const box=AnyDLineup.computeWireframeBox(s,pad,pad,vw-pad*2,vh-pad*2-2,true);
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
    return `<svg class="lu-wf-svg is-scaled${isBi?' is-bi':''}" viewBox="0 0 ${vw} ${vh}" width="${Math.round(vw*sc)}" height="${Math.round(vh*sc)}" aria-hidden="true">`+
      floorHtml+cabHtml+
      `<rect x="${fx.toFixed(1)}" y="${fy.toFixed(1)}" width="${fw.toFixed(1)}" height="${fh.toFixed(1)}" rx="1.8" fill="var(--lu-wf-fill,#fff)" stroke="currentColor" stroke-width="${sw.toFixed(2)}"/>`+
      lnHtml+rcHtml+`</svg>`;
  }
  const H=84, W=Math.max(28,Math.round(H*(s.aspect||0.42))), pad=4;
  if(isBi){
    // 方案 A：外围浅灰橱柜套框 + 顶部柜板 + 内部完整实线冰箱
    const cPadX=6, cTop=10, cBot=5;
    const ow=W+cPadX*2, oh=H+cTop+cBot;
    const vw=ow+pad*2, vh=oh+pad*2;
    const fx=pad+cPadX, fy=pad+cTop;
    const x=u=>(fx+u*W).toFixed(1), y=v=>(fy+v*H).toFixed(1);
    const lnHtml=(s.lines||[]).map(l=>`<line x1="${x(l.x1)}" y1="${y(l.y1)}" x2="${x(l.x2)}" y2="${y(l.y2)}" stroke="currentColor" stroke-width="${((l.w||1)*1.75).toFixed(2)}" stroke-linecap="round"/>`).join('');
    const rcHtml=(s.rects||[]).map(r=>`<rect x="${x(r.x)}" y="${y(r.y)}" width="${(r.w*W).toFixed(1)}" height="${(r.h*H).toFixed(1)}" rx="1.2" fill="var(--lu-wf-sub,#f8fafc)" stroke="currentColor" stroke-width="1.2"${r.dashed?' stroke-dasharray="2.4 1.8"':''}/>`).join('');
    return `<svg class="lu-wf-svg is-bi" viewBox="0 0 ${vw} ${vh}" width="${Math.round(vw*sc)}" height="${Math.round(vh*sc)}" aria-hidden="true">`+
      `<rect x="${pad}" y="${pad}" width="${ow}" height="${oh}" rx="3" fill="var(--lu-wf-cab,#e2e8f0)" stroke="var(--lu-wf-cab-bd,#94a3b8)" stroke-width="1.3"/>`+
      `<rect x="${pad+1}" y="${pad+1}" width="${ow-2}" height="7" rx="1.5" fill="var(--lu-wf-cab-top,#cbd5e1)"/>`+
      `<rect x="${fx}" y="${fy}" width="${W}" height="${H}" rx="1.8" fill="var(--lu-wf-fill,#fff)" stroke="currentColor" stroke-width="2"/>`+
      lnHtml+rcHtml+`</svg>`;
  }
  const vw=W+pad*2, vh=H+pad*2;
  const x=u=>(pad+u*W).toFixed(1), y=v=>(pad+v*H).toFixed(1);
  const lnHtml=(s.lines||[]).map(l=>`<line x1="${x(l.x1)}" y1="${y(l.y1)}" x2="${x(l.x2)}" y2="${y(l.y2)}" stroke="currentColor" stroke-width="${((l.w||1)*1.75).toFixed(2)}" stroke-linecap="round"/>`).join('');
  const rcHtml=(s.rects||[]).map(r=>`<rect x="${x(r.x)}" y="${y(r.y)}" width="${(r.w*W).toFixed(1)}" height="${(r.h*H).toFixed(1)}" rx="1.2" fill="var(--lu-wf-sub,#f8fafc)" stroke="currentColor" stroke-width="1.2"${r.dashed?' stroke-dasharray="2.4 1.8"':''}/>`).join('');
  return `<svg class="lu-wf-svg" viewBox="0 0 ${vw} ${vh}" width="${Math.round(vw*sc)}" height="${Math.round(vh*sc)}" aria-hidden="true">`+
    `<rect x="${pad}" y="${pad}" width="${W}" height="${H}" rx="2.2" fill="var(--lu-wf-fill,#fff)" stroke="currentColor" stroke-width="2"/>`+
    lnHtml+rcHtml+`</svg>`;
}

function makeDefaultLineup(name){
  const em=luCardPrefs().emptyRowsMode||'trim';
  return {
    id:'lu_'+uid(), name:name||'默认对阵阵容', title:'', axisMode:'fb_segg',
    ladder:'step', priceConfig:{mode:'step', step:100, min:null, max:null},
    market:null, period:null, colOrder:{},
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
  LINEUPS=Array.isArray(raw)&&raw.length?raw.filter(x=>x&&typeof x==='object'&&Array.isArray(x.items)).map(x=>{
    const pc=normPriceConfig(x.priceConfig, x.ladder);
    const colOrder={};
    if(x.colOrder&&typeof x.colOrder==='object'){
      for(const [k,v] of Object.entries(x.colOrder)) if(Array.isArray(v)&&v.length) colOrder[k]=v.map(String);
    }
    return {
      id:x.id||'lu_'+uid(), name:String(x.name||'未命名对阵'), title:String(x.title||''),
      axisMode:['fb_segg','seg','group','brand'].includes(x.axisMode)?x.axisMode:'fb_segg',
      ladder:pc.mode,
      priceConfig:pc,
      market:typeof x.market==='string'&&x.market?x.market:null,
      period:x.period&&typeof x.period==='object'&&x.period.k?clone(x.period):null,
      colOrder,
      hideEmptyRows:x.hideEmptyRows!==false,
      emptyRowsMode:['trim','hide','all'].includes(x.emptyRowsMode)?x.emptyRowsMode:undefined,
      items:x.items.filter(it=>it&&(Array.isArray(it.members)&&it.members.length||it.model)).map(it=>({
        id:it.id||'it_'+uid(), members:[...new Set((it.members||[it.model]).map(String).filter(Boolean))], name:String(it.name||''),
      })),
      updatedAt:x.updatedAt||new Date().toISOString(),
    };
  }):[];
  const savedAct=ls.get('lineupActive','');
  LINEUP_ACTIVE=LINEUPS.some(x=>x.id===savedAct)?savedAct:(LINEUPS[0]?.id||'');
  LINEUP_SEL.clear();
  LINEUP_LENSES.clear();
  LINEUP_SPOTLIGHT='';
  LINEUP_PK_ORDER=[];
  updateLineupCount();
}
function saveLineups(){
  const cur=activeLineup(); cur.updatedAt=new Date().toISOString();
  ls.set('lineups',LINEUPS); ls.set('lineupActive',LINEUP_ACTIVE);
  updateLineupCount();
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
        const n=prompt('新建对阵阵容名称：',`新对阵 ${LINEUPS.length+1}`);
        if(!n||!n.trim()) return;
        const nl=makeDefaultLineup(n.trim());
        LINEUPS.push(nl);
        const {added}=addModelsToLineup(list,nl.id);
        LINEUP_ACTIVE=nl.id;
        saveLineups();
        closePop();
        toast(`已新建「${nl.name}」并加入 ${added} 款型号`);
        if(onDone) onDone();
      }},'＋ 新建对阵并加入'));
    p.append(body,foot);
    placePop(p,anchor);
  };
  drawMenu();
}

/* ---------- 数据提取（支持对阵独立市场/日期，与分析页解耦） ---------- */
function luEffectiveMarket(lu){ return lu&&lu.market!=null?lu.market:CUR_MKT; }
function luEffectivePeriod(lu){ return lu&&lu.period?lu.period:STATE.period; }
function luIsIndependent(lu){ return !!(lu&&(lu.market!=null||lu.period!=null)); }
function luMarketText(lu){
  const m=luEffectiveMarket(lu), C=mktCol();
  if(!C) return '全市场';
  if(m==='ALL') return C.labels.length===1?C.labels[0]:'全部市场';
  return C.labels.includes(m)?m:'全部市场';
}
function luPeriodText(lu){ return periodText(...resolvePeriod(luEffectivePeriod(lu))); }
function withLineupScope(lu,fn){
  const wantMkt=luEffectiveMarket(lu), prevMkt=CUR_MKT, changed=wantMkt!==prevMkt;
  if(changed){ CUR_MKT=wantMkt; RANKS.clear(); }
  try{
    return fn(Object.assign({},STATE,{period:luEffectivePeriod(lu),measure:'units'}));
  }finally{
    if(changed){ CUR_MKT=prevMkt; RANKS.clear(); }
  }
}

function luInfoCached(model,lu){
  const mkt=luEffectiveMarket(lu);
  const sig=`${DATA_CONTENT_HASH}|${mkt}|${RULE_HASH_CACHE}`;
  if(LU_INFO_CACHE.sig!==sig){ LU_INFO_CACHE.sig=sig; LU_INFO_CACHE.map.clear(); }
  if(!LU_INFO_CACHE.map.has(model)){
    const inf=withLineupScope(lu,()=>modelInfo(model));
    LU_INFO_CACHE.map.set(model, inf);
  }
  return LU_INFO_CACHE.map.get(model);
}

function luBuildCurrentMatrix(lu){
  return withLineupScope(lu,cfg=>{
    const mr=modelRank(cfg,[]);
    if(!mr) return {mr:null, matrix:null, hiddenCount:0};
    const focusVal=STATE.hl||'';
    const pc=luPriceSpec(lu);
    const matrix=AnyDLineup.buildMatrix(lu.items, mr.rows, {
      axisMode:lu.axisMode,
      ladder:pc.mode,
      priceConfig:pc,
      rulesetBands:RULESET&&RULESET.priceBands,
      hideEmptyRows:lu.hideEmptyRows,
      emptyRowsMode:luEmptyRowsMode(lu),
      focusValue:focusVal,
      colOrder:lu.colOrder&&lu.colOrder[lu.axisMode],
      enrichFn:m=>{ const inf=luInfoCached(m,lu); return inf?inf.attr:{}; },
    });
    const shownModels=new Set(matrix.cards.flatMap(c=>c.members));
    const totalSavedModels=new Set(lu.items.flatMap(it=>it.members));
    let hiddenCount=0; totalSavedModels.forEach(m=>{ if(!shownModels.has(m)) hiddenCount++; });
    return {mr, matrix, hiddenCount};
  });
}

function luScopeText(lu){
  lu=lu||activeLineup();
  const parts=[luMarketText(lu), luPeriodText(lu)];
  const den=activeOf('both').map(f=>`${fieldName(f.key)}${f.exclude?'≠':'='}${f.type==='range'?`${f.min??''}~${f.max??''}`:f.values.slice(0,2).join('/')}`);
  const num=activeOf('num').map(f=>`关注:${fieldName(f.key)}=${f.values.slice(0,2).join('/')}`);
  return [...parts, ...den, ...num].filter(Boolean).join(' · ');
}
function luDefaultTitle(lu){
  lu=lu||activeLineup();
  const num=activeOf('num');
  const who=num.length?num.map(f=>f.values.slice(0,2).join('/')).join('·'):luMarketText(lu);
  return `${who} 产品阵容对阵（${luPeriodText(lu)}）`;
}

/* ---------- 系列操作：合并 / 拆分 / 改名 / 自动初选 / 添型号弹窗 ---------- */
function luMergeSelected(){
  const lu=activeLineup();
  const selIds=[...LINEUP_SEL];
  if(selIds.length<2){ toast('请先勾选至少 2 张要合并为同一系列的卡片'); return; }
  const picked=lu.items.filter(it=>LINEUP_SEL.has(it.id));
  if(picked.length<2) return;
  const members=[...new Set(picked.flatMap(it=>it.members))];
  const firstIdx=lu.items.findIndex(it=>LINEUP_SEL.has(it.id));
  const keep=lu.items.filter(it=>!LINEUP_SEL.has(it.id));
  const merged={id:'it_'+uid(), members, name:''};
  keep.splice(firstIdx,0,merged);
  lu.items=keep;
  LINEUP_SEL.clear();
  saveLineups();
  toast(`已合并 ${members.length} 款型号为系列：${AnyDLineup.abbrevSeriesName(members)}`);
  renderLineupTab();
}
function luUnmergeItem(id){
  const lu=activeLineup();
  const idx=lu.items.findIndex(it=>it.id===id);
  if(idx<0||lu.items[idx].members.length<=1) return;
  const members=lu.items[idx].members.slice();
  const split=members.map(m=>({id:'it_'+uid(), members:[m], name:''}));
  lu.items.splice(idx,1,...split);
  LINEUP_SEL.delete(id);
  saveLineups();
  toast(`已拆分为 ${members.length} 张独立型号卡`);
  renderLineupTab();
}
function luRenameItem(card){
  const lu=activeLineup();
  const it=lu.items.find(x=>x.id===card.id); if(!it) return;
  const next=prompt('自定义系列显示名称（留空则自动按同平台后缀缩写）：', it.name||card.displayName);
  if(next===null) return;
  it.name=next.trim();
  saveLineups();
  renderLineupTab();
}
function luRemoveSelected(){
  const lu=activeLineup();
  const n=LINEUP_SEL.size; if(!n) return;
  lu.items=lu.items.filter(it=>!LINEUP_SEL.has(it.id));
  LINEUP_SEL.clear();
  saveLineups();
  toast(`已移除 ${n} 个系列`);
  renderLineupTab();
}
function luRemoveItem(id){
  const lu=activeLineup();
  lu.items=lu.items.filter(it=>it.id!==id);
  LINEUP_SEL.delete(id);
  saveLineups();
  renderLineupTab();
}
function luAutoSeed(perCell,rankBy){
  const lu=activeLineup();
  const mr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
  if(!mr||!mr.rows.length){ toast('当前筛选范围没有可用型号'); return; }
  const pc=luPriceSpec(lu);
  const picked=AnyDLineup.autoPickTopPerCell(mr.rows,{
    axisMode:lu.axisMode, ladder:pc.mode, priceConfig:pc, rulesetBands:RULESET&&RULESET.priceBands,
    perCell, rankBy, focusValue:STATE.hl||'',
  });
  lu.items=picked.map(p=>({id:'it_'+uid(), members:p.members, name:''}));
  LINEUP_SEL.clear();
  LINEUP_LENSES.clear();
  LINEUP_SPOTLIGHT='';
  LINEUP_PK_ORDER=[];
  saveLineups();
  toast(`已按当前范围初选 ${lu.items.length} 个主力型号（每格 Top ${perCell}）`);
  renderLineupTab();
}

function openLineupPicker(){
  const lu=activeLineup();
  const mr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
  if(!mr||!mr.rows.length){ toast('当前筛选范围没有可选型号'); return; }
  const box=$('#modalBody'); disposeCharts(box); $('#modal .modal-box').classList.add('xl'); box.innerHTML='';
  const q=h('input',{class:'inp',placeholder:'搜索型号 / 品牌 / 集团 / 分类（空格分隔多个词）',style:'flex:1;min-width:220px'});
  const cnt=h('span',{class:'cnt'});
  const list=h('div',{class:'table-wrap',style:'max-height:58vh;margin-top:8px'});
  let curRows=[];
  const draw=()=>{
    const inSet=new Set(lu.items.flatMap(it=>it.members));
    const toks=q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    curRows=toks.length?mr.rows.filter(r=>{ const hay=`${r.model} ${r.brand} ${r.group} ${r.seg} ${r.segg||''} ${r.fb||''}`.toLowerCase(); return toks.every(t=>hay.includes(t)); }):mr.rows;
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
  q.oninput=draw;
  const bar=h('div',{class:'mtool'},q,
    h('button',{class:'btn sm',onclick:()=>{ const {added}=addModelsToLineup(curRows.slice(0,12).map(r=>r.model),lu.id); toast(added?`已批量加入前 ${added} 款型号`:'前 12 款均已在阵容中'); draw(); }},'＋ 加入当前前 12'),
    cnt);
  box.append(h('h2',null,'挑选型号加入对阵'),h('p',{class:'note'},`当前范围：${luScopeText(lu)}`),bar,list,
    h('div',{style:'display:flex;justify-content:flex-end;margin-top:10px'},h('button',{class:'btn primary',onclick:()=>{ closeModal(); renderLineupTab(); }},'完成')));
  draw();
  $('#modal').hidden=false;
  setTimeout(()=>q.focus(),30);
}

/* ---------- 点击卡片弹出实时型号详情（820px 紧凑两栏档案卡，无双层白框，支持合并系列切换成员） ---------- */
function openLineupCardModal(card,mr,lu){
  lu=lu||activeLineup();
  const box=$('#modalBody'), shell=$('#modal .modal-box');
  disposeCharts(box);
  shell.classList.remove('xl');
  shell.classList.add('card-sheet');
  box.innerHTML='';
  const rowMap=new Map((mr?.rows||[]).map(r=>[r.model,r]));
  const st={fam:'u',inModal:true,wide:true,period:luEffectivePeriod(lu),cardChart:null,cardRO:null};
  const cardHost=h('div',{class:'mcard lu-modal-card mc-wide'});
  const showMember=m=>{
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
  box.append(cardHost);
  showMember(card.repModel);
  $('#modal').hidden=false;
}

/* ---------- 导出 PPTX / 高清 PNG / 剪贴板 / Excel ---------- */
async function exportLineupPptx(lu,matrix,includePk,overridePrefs,overrideEm){
  if(!window.AnyDPPT||!AnyDPPT.buildLineupPptxBlob){ toast('PPTX 导出模块未加载'); return null; }
  const title=lu.title.trim()||luDefaultTitle(lu);
  const pkTable=includePk?AnyDLineup.buildPkTable(matrix,{selectedIds:[...LINEUP_SEL],refId:LINEUP_PK_REF,orderIds:LINEUP_PK_ORDER,diffOnly:LINEUP_PK_DIFF,maxCards:6}):null;
  const prefs=overridePrefs?AnyDLineup.normCardPrefs(overridePrefs):luCardPrefs();
  const em=overrideEm&&['trim','hide','all'].includes(overrideEm)?overrideEm:luEmptyRowsMode(lu);
  const res=AnyDPPT.buildLineupPptxBlob(matrix,{
    title, period:luPeriodText(lu), market:luMarketText(lu), scope:luScopeText(lu), version:AnyDVersion.app, pkTable,
    cardPrefs:prefs, emptyRowsMode:em,
  });
  return exportOut('report',`${title}.pptx`,res.blob,'产品对阵');
}

/* 零依赖 2x Canvas 渲染高清对阵图（与 PPT 分页规划与 Web 语义色完全一致，适合直接发群讨论） */
function renderLineupPngBlob(lu,matrix,overridePrefs,overrideEm){
  if(!window.AnyDPPT||!AnyDPPT.planLineupSlides) return Promise.resolve(null);
  const titleBase=lu.title.trim()||luDefaultTitle(lu);
  const prefs=overridePrefs?AnyDLineup.normCardPrefs(overridePrefs):luCardPrefs();
  const em=overrideEm&&['trim','hide','all'].includes(overrideEm)?overrideEm:luEmptyRowsMode(lu);
  const plan=AnyDPPT.planLineupSlides(matrix,{title:titleBase,cardPrefs:prefs,emptyRowsMode:em});
  if(!plan.pages.length) return Promise.resolve(null);

  const scale=2;
  const pxPerIn=100; // 13.333in -> 1333px (2x = 2666px 高清)
  const slideW=Math.round(13.333*pxPerIn);
  const slideH=Math.round(7.5*pxPerIn);
  const gapSlides=24;
  const totalH=plan.pages.length*slideH+(plan.pages.length-1)*gapSlides;

  const canvas=document.createElement('canvas');
  canvas.width=slideW*scale;
  canvas.height=totalH*scale;
  const ctx=canvas.getContext('2d');
  if(!ctx) return Promise.resolve(null);
  ctx.scale(scale,scale);
  ctx.fillStyle='#e2e8f0';
  ctx.fillRect(0,0,slideW,totalH);

  const ff='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  const rrect=(x,y,w,h,r)=>{
    const rad=Math.min(r,w/2,h/2);
    ctx.beginPath();
    ctx.moveTo(x+rad,y);ctx.arcTo(x+w,y,x+w,y+h,rad);ctx.arcTo(x+w,y+h,x,y+h,rad);ctx.arcTo(x,y+h,x,y,rad);ctx.arcTo(x,y,x+w,y,rad);ctx.closePath();
  };
  const clipText=(txt,maxW,font)=>{
    ctx.font=font;
    const s=String(txt||'');
    if(ctx.measureText(s).width<=maxW) return s;
    let lo=0,hi=s.length;
    while(lo<hi){ const mid=(lo+hi+1)>>1; if(ctx.measureText(s.slice(0,mid)+'…').width<=maxW) lo=mid; else hi=mid-1; }
    return s.slice(0,Math.max(1,lo))+'…';
  };
  const drawWf=(spec,bx,by,bw,bh,trueScale)=>{
    if(!spec||bw<9||bh<18) return;
    const {isBi,ox,oy,ow,oh,topH,fx,fy,fw,fh,floorY}=AnyDLineup.computeWireframeBox(spec,bx,by,bw,bh,!!trueScale);
    const slim=ow<24;
    ctx.save();
    if(trueScale){
      const flW=Math.min(bw,Math.max(ow+4,bw*0.86));
      const flX=bx+(bw-flW)/2;
      ctx.beginPath();
      ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=1;
      ctx.moveTo(flX,floorY); ctx.lineTo(flX+flW,floorY); ctx.stroke();
    }
    if(isBi){
      ctx.fillStyle='#e2e8f0'; ctx.strokeStyle='#94a3b8'; ctx.lineWidth=slim?0.8:1.1;
      rrect(ox,oy,ow,oh,3); ctx.fill(); ctx.stroke();
      const tH=Math.max(2.5,topH||oh*0.085);
      ctx.fillStyle='#cbd5e1'; rrect(ox+0.8,oy+0.8,Math.max(4,ow-1.6),tH,1.5); ctx.fill();
    }
    ctx.fillStyle='#ffffff';
    ctx.strokeStyle='#1e293b';
    ctx.lineWidth=slim?1.1:1.5;
    rrect(fx,fy,fw,fh,2.2); ctx.fill(); ctx.stroke();
    (spec.lines||[]).forEach(l=>{
      ctx.beginPath();
      ctx.lineWidth=(slim?1.0:1.4)*(l.w||1);
      ctx.moveTo(fx+l.x1*fw,fy+l.y1*fh);
      ctx.lineTo(fx+l.x2*fw,fy+l.y2*fh);
      ctx.stroke();
    });
    (spec.rects||[]).forEach(r=>{
      ctx.save();
      ctx.fillStyle='#f8fafc';
      ctx.strokeStyle='#475569';
      ctx.lineWidth=slim?0.7:0.9;
      if(r.dashed) ctx.setLineDash([2,2]);
      ctx.fillRect(fx+r.x*fw,fy+r.y*fh,Math.max(2.2,r.w*fw),Math.max(2.2,r.h*fh));
      ctx.strokeRect(fx+r.x*fw,fy+r.y*fh,Math.max(2.2,r.w*fw),Math.max(2.2,r.h*fh));
      ctx.restore();
    });
    ctx.restore();
  };

  const metaTop=[luPeriodText(lu),luMarketText(lu)].filter(Boolean).join(' · ')||'GfK 零售监测';
  const metaSub=`${matrix.cols.length} 列 · ${matrix.seriesCount} 个系列（含 ${matrix.memberCount} 款型号）`;
  const scopeNote=`口径：${luScopeText(lu)}`;

  plan.pages.forEach((pg,si)=>{
    const oy=si*(slideH+gapSlides);
    const px=v=>v*pxPerIn;
    const py=v=>oy+v*pxPerIn;
    ctx.fillStyle='#ffffff';
    ctx.fillRect(0,oy,slideW,slideH);

    // 标题栏
    const pageTitle=plan.pages.length>1?`${titleBase}（${si+1}/${plan.pages.length}）`:titleBase;
    ctx.fillStyle='#1d1d1f';
    ctx.font=`700 20px ${ff}`;
    ctx.textAlign='left'; ctx.textBaseline='middle';
    ctx.fillText(clipText(pageTitle,px(8.3),ctx.font),px(0.24),py(0.34));
    ctx.textAlign='right';
    ctx.fillStyle='#334155'; ctx.font=`600 11.5px ${ff}`;
    ctx.fillText(metaTop,px(13.09),py(0.25));
    ctx.fillStyle='#64748b'; ctx.font=`500 10px ${ff}`;
    ctx.fillText(metaSub,px(13.09),py(0.43));
    ctx.fillStyle='#015aaa';
    ctx.fillRect(px(0.24),py(0.60),px(12.85),2);

    // 左上角
    ctx.fillStyle='#f1f5f9'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=0.8;
    ctx.fillRect(px(pg.leftX),py(pg.gridTop),px(pg.yColW),px(pg.superH+pg.colHeadH));
    ctx.strokeRect(px(pg.leftX),py(pg.gridTop),px(pg.yColW),px(pg.superH+pg.colHeadH));
    ctx.textAlign='center'; ctx.fillStyle='#1d1d1f'; ctx.font=`700 11px ${ff}`;
    ctx.fillText('价格档',px(pg.leftX+pg.yColW/2),py(pg.gridTop+(pg.superH+pg.colHeadH)/2-0.08));
    ctx.fillStyle='#64748b'; ctx.font=`500 9.5px ${ff}`;
    ctx.fillText('均价 · 大盘权重',px(pg.leftX+pg.yColW/2),py(pg.gridTop+(pg.superH+pg.colHeadH)/2+0.09));

    // 双层一级表头
    if(pg.hasSuper){
      let cur=0;
      pg.sgs.forEach(g=>{
        let sw=0; for(let k=0;k<g.span;k++) sw+=pg.colWs[cur+k]||0;
        const gx=pg.colXs[cur];
        ctx.fillStyle=g.label==='自由式'?'#e9f1fb':g.label==='嵌入式'?'#efebf9':'#f1f5f9';
        ctx.fillRect(px(gx),py(pg.gridTop),px(sw),px(pg.superH));
        ctx.strokeRect(px(gx),py(pg.gridTop),px(sw),px(pg.superH));
        ctx.fillStyle=g.label==='自由式'?'#015aaa':g.label==='嵌入式'?'#4f4698':'#334155';
        ctx.font=`700 11.5px ${ff}`; ctx.textAlign='center';
        ctx.fillText(g.label||'其他',px(gx+sw/2),py(pg.gridTop+pg.superH/2));
        cur+=g.span;
      });
    }

    // 列标题 + 覆盖率进度条
    pg.cols.forEach((c,ci)=>{
      const cx=pg.colXs[ci], cw=pg.colWs[ci], cy=pg.gridTop+pg.superH;
      const cov=Math.max(0,Math.min(100,(c.coverageU||0)*100));
      ctx.fillStyle='#f8fafc'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=0.8;
      ctx.fillRect(px(cx),py(cy),px(cw),px(pg.colHeadH));
      ctx.strokeRect(px(cx),py(cy),px(cw),px(pg.colHeadH));
      ctx.textAlign='center'; ctx.fillStyle='#1d1d1f'; ctx.font=`700 11.5px ${ff}`;
      ctx.fillText(clipText(c.label,px(cw-0.1),ctx.font),px(cx+cw/2),py(cy+0.15));
      ctx.fillStyle='#64748b'; ctx.font=`500 9.5px ${ff}`;
      ctx.fillText(`${AnyDLineup.formatUnitsShort(c.totalU)} · ${cov.toFixed(1)}%`,px(cx+cw/2),py(cy+0.30));
      const bp=Math.min(0.16,cw*0.12), bw=Math.max(0.24,cw-bp*2);
      ctx.fillStyle='#e2e8f0'; rrect(px(cx+bp),py(cy+pg.colHeadH-0.08),px(bw),3.5,2); ctx.fill();
      if(cov>0.5){ ctx.fillStyle='#015aaa'; rrect(px(cx+bp),py(cy+pg.colHeadH-0.08),px(Math.max(0.04,bw*cov/100)),3.5,2); ctx.fill(); }
    });

    // 行与卡片
    const pad=0.032, gapX=0.032, gapY=0.028;
    pg.rows.forEach((row,ri)=>{
      const ry=pg.bodyTop+ri*pg.rowH;
      ctx.fillStyle='#f8fafc'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=0.7;
      ctx.fillRect(px(pg.leftX),py(ry),px(pg.yColW),px(pg.rowH));
      ctx.strokeRect(px(pg.leftX),py(ry),px(pg.yColW),px(pg.rowH));
      const hasWt=plan.totalScopeU>0&&row.bandMktU!=null&&pg.rowH>=0.44;
      const bPct=(row.bandShareU||0)*100;
      const isKey=bPct>=15;
      const showFoc=hasWt&&pg.rowH>=0.64&&plan.focusLabel&&row.bandMktU>0&&row.bandFocusShareU!=null;
      ctx.textAlign='center'; ctx.textBaseline='middle';
      if(hasWt){
        const cxY=px(pg.leftX+pg.yColW/2);
        const topOff=showFoc?0.16:0.19;
        ctx.fillStyle=row.isEmpty?'#94a3b8':'#1d1d1f'; ctx.font=`700 ${pg.rowH<0.56?9.5:10.5}px ${ff}`;
        ctx.fillText(clipText(row.band.label,px(pg.yColW-0.08),ctx.font),cxY,py(ry+topOff));
        ctx.fillStyle=isKey?'#015aaa':'#64748b'; ctx.font=`${isKey?'700':'500'} ${pg.rowH<0.56?8.2:8.8}px ${ff}`;
        ctx.fillText(row.bandMktU>0?`大盘 ${bPct.toFixed(1)}%`:'大盘 0%',cxY,py(ry+topOff+0.15));
        if(showFoc){
          const isZeroKey=row.bandFocusU===0&&(row.bandShareU||0)>=0.08;
          ctx.fillStyle=isZeroKey?'#b45309':'#475569'; ctx.font=`${isZeroKey?'700':'500'} 8.2px ${ff}`;
          ctx.fillText(clipText(`${plan.focusLabel} ${(row.bandFocusShareU*100).toFixed(0)}%`,px(pg.yColW-0.08),ctx.font),cxY,py(ry+topOff+0.29));
        }
        if(plan.maxBandShareU>0&&pg.rowH>=0.48){
          const bp=0.07, bw=Math.max(0.20,pg.yColW-bp*2), by=ry+pg.rowH-0.08;
          const rel=Math.max(0,Math.min(1,(row.bandShareU||0)/plan.maxBandShareU));
          ctx.fillStyle='#e2e8f0'; rrect(px(pg.leftX+bp),py(by),px(bw),3.5,2); ctx.fill();
          if(rel>0.01){
            const mw=Math.max(0.035,bw*rel);
            ctx.fillStyle=isKey?'#60a5fa':'#93c5fd'; rrect(px(pg.leftX+bp),py(by),px(mw),3.5,2); ctx.fill();
            if(plan.focusLabel&&row.bandFocusShareU>0.01){
              const fw=Math.max(0.025,mw*Math.max(0,Math.min(1,row.bandFocusShareU)));
              ctx.fillStyle='#015aaa'; rrect(px(pg.leftX+bp),py(by),px(fw),3.5,2); ctx.fill();
            }
          }
        }
      }else{
        ctx.fillStyle=row.isEmpty?'#94a3b8':'#1d1d1f'; ctx.font=`700 10.5px ${ff}`;
        ctx.fillText(row.band.label,px(pg.leftX+pg.yColW/2),py(ry+pg.rowH/2));
      }

      pg.cols.forEach((c,ci)=>{
        const cx=pg.colXs[ci], cw=pg.colWs[ci];
        const cp=pg.cellPlans[ri][ci];
        const oppOn=prefs.showOppGaps&&!cp.cards.length&&cp.mktU>0;
        ctx.fillStyle=oppOn?'#fffbeb':(ri%2===1?'#f8fafc':'#ffffff');
        ctx.strokeStyle='#e2e8f0'; ctx.lineWidth=0.6;
        ctx.fillRect(px(cx),py(ry),px(cw),px(pg.rowH));
        ctx.strokeRect(px(cx),py(ry),px(cw),px(pg.rowH));
        if(oppOn){
          ctx.textAlign='center'; ctx.fillStyle='#b45309'; ctx.font=`700 9.5px ${ff}`;
          ctx.fillText('机会带',px(cx+cw/2),py(ry+pg.rowH/2-0.07));
          ctx.fillStyle='#92400e'; ctx.font=`500 9px ${ff}`;
          ctx.fillText(`大盘 ${AnyDLineup.formatUnitsShort(cp.mktU)}`,px(cx+cw/2),py(ry+pg.rowH/2+0.08));
          return;
        }
        if(!cp.cards.length) return;
        const {visible,folded,colsInCell,slotW,slotH}=cp;
        visible.forEach((card,ki)=>{
          const gc=ki%colsInCell, gr=Math.floor(ki/colsInCell);
          const sx=cx+pad+gc*(slotW+gapX), sy=ry+pad+gr*(slotH+gapY);
          const isFocus=!!(prefs.focusHighlight&&plan.multiBrand&&card.isFocus);
          const bClr=luBrandColor(card.brand);
          ctx.fillStyle=isFocus?'#f0f7ff':(card.badge?'#fafbfd':'#ffffff');
          ctx.strokeStyle=(isFocus||card.badge)?bClr:'#94a3b8';
          ctx.lineWidth=isFocus?1.5:(card.badge?1.3:0.9);
          rrect(px(sx),py(sy),px(slotW),px(slotH),5); ctx.fill(); ctx.stroke();

          const hasWf=!!cp.canWf;
          const visualW=hasWf?Math.min(0.46,Math.max(0.155,slotW*0.24)):0;
          if(hasWf) drawWf(card.wireframe||AnyDLineup.buildWireframeSpec(card),px(sx+0.032),py(sy+0.045),px(visualW-0.028),px(slotH-0.09),!!prefs.wfTrueScale);

          const isBi=String(card.fb||'').toUpperCase()==='BI'||!!(card.wireframe&&card.wireframe.builtIn);
          if(isBi&&slotW>=0.68&&slotH>=0.44){
            const bw2=20, bh2=13;
            ctx.fillStyle='#efebf9'; ctx.strokeStyle='#d8cff2'; ctx.lineWidth=0.7;
            rrect(px(sx+slotW)-bw2-4,py(sy)+4,bw2,bh2,3.5); ctx.fill(); ctx.stroke();
            ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillStyle='#4f4698'; ctx.font=`700 7.5px ${ff}`;
            ctx.fillText('BI',px(sx+slotW)-bw2/2-4,py(sy)+4+bh2/2);
          }

          const tx=px(sx+0.035+visualW), tw=Math.max(32,px(slotW-0.055-visualW));
          const lines=AnyDLineup.buildCardLines(card,prefs);
          const badgeShort=card.badge==='量额双首'?'★量额双首':card.badge==='销量第1'?'★量#1':card.badge==='销额第1'?'★额#1':'';
          const hasTop=plan.showBrand||!!badgeShort;
          const dltClr=d=>d==='up'?'#15803d':d==='down'?'#dc2626':d==='new'?'#2563eb':'#64748b';
          const allItems=[
            ...(hasTop?[{text:`${plan.showBrand?(card.brand||''):''}${badgeShort?(plan.showBrand?' ':'')+badgeShort:''}`,color:bClr,bold:true,small:true}]:[]),
            ...lines.map(ln=>({text:ln.text,delta:ln.delta||'',deltaDir:ln.deltaDir||'',color:'#'+(ln.hex||'1d1d1f'),bold:!!ln.bold,small:!!ln.small,isModel:ln.id==='model'})),
          ];
          const availPx=Math.max(22,px(slotH-0.06));
          const pitch=availPx/Math.max(1,allItems.length);
          const baseFs=Math.max(5.8,Math.min(10.5,pitch*0.76));
          const startY=py(sy+slotH/2)-((allItems.length-1)*pitch)/2;
          ctx.textAlign='left'; ctx.textBaseline='middle';
          allItems.forEach((it,li)=>{
            const fs=it.isModel?Math.min(11.2,baseFs*1.08):(it.small?Math.max(5.6,baseFs*0.88):baseFs);
            const yPos=startY+li*pitch;
            ctx.font=`${it.bold?'700':'500'} ${fs.toFixed(1)}px ${ff}`;
            if(it.delta){
              const dStr=` (${it.delta})`;
              const mainW=ctx.measureText(it.text).width;
              ctx.fillStyle=it.color;
              ctx.fillText(clipText(it.text,Math.max(24,tw-26),ctx.font),tx,yPos);
              ctx.font=`700 ${Math.max(5.4,fs*0.88).toFixed(1)}px ${ff}`;
              ctx.fillStyle=dltClr(it.deltaDir);
              ctx.fillText(dStr,tx+Math.min(mainW,Math.max(24,tw-26)),yPos);
            }else{
              ctx.fillStyle=it.color;
              ctx.fillText(clipText(it.text,tw,ctx.font),tx,yPos);
            }
          });
        });

        if(folded.length){
          const fi=visible.length, gc=fi%colsInCell, gr=Math.floor(fi/colsInCell);
          const ox=cx+pad+gc*(slotW+gapX), oy2=ry+pad+gr*(slotH+gapY);
          ctx.fillStyle='#eff6ff'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=0.8;
          rrect(px(ox),py(oy2),px(slotW),px(slotH),5); ctx.fill(); ctx.stroke();
          ctx.textAlign='center'; ctx.fillStyle='#015aaa'; ctx.font=`700 9.5px ${ff}`;
          ctx.fillText(`+${folded.length} 个系列`,px(ox+slotW/2),py(oy2+slotH/2-0.08));
          ctx.fillStyle='#475569'; ctx.font=`500 7.5px ${ff}`;
          const f0=folded[0];
          if(f0) ctx.fillText(clipText(`${f0.displayName} €${Math.round(f0.asp||0)}`,px(slotW-0.08),ctx.font),px(ox+slotW/2),py(oy2+slotH/2+0.09));
        }
      });
    });

    // 页脚
    ctx.textAlign='left'; ctx.fillStyle='#64748b'; ctx.font=`500 9.5px ${ff}`;
    ctx.fillText(clipText(scopeNote,px(10.2),ctx.font),px(0.24),py(7.28));
    ctx.textAlign='right';
    ctx.fillText(`AnyD v${AnyDVersion.app} · ${pg.pageNo} / ${pg.totalPages}`,px(13.09),py(7.28));
  });

  return new Promise(resolve=>{
    if(canvas.toBlob) canvas.toBlob(b=>resolve(b),'image/png');
    else resolve(null);
  });
}

async function exportLineupPng(lu,matrix,copyOnly){
  const title=lu.title.trim()||luDefaultTitle(lu);
  let preHandle=null;
  if(!copyOnly&&!isAutoExport()&&exportAskSaveOn()&&typeof window.showSaveFilePicker==='function'){
    const fh=await pickSaveHandle(`${title}.png`);
    if(fh&&fh.cancelled){ toast('已取消保存'); return null; }
    if(fh&&typeof fh.createWritable==='function') preHandle=fh;
  }
  const blob=await renderLineupPngBlob(lu,matrix);
  if(!blob){ toast('当前没有可导出的对阵画布'); return null; }
  if(copyOnly){
    try{
      if(navigator.clipboard&&typeof ClipboardItem!=='undefined'){
        await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
        toast('已复制高清对阵图到剪贴板，可直接粘贴到企微 / PPT');
        return true;
      }
    }catch(e){}
    toast('当前浏览器不支持直接写剪贴板，已自动保存为高清 PNG');
  }
  return exportOut('chart',`${title}.png`,blob,'产品对阵',{handle:preHandle});
}

/* 16:9 PPT 分页缩略预览弹窗（复用 AnyDPPT.planLineupSlides，导出前零惊喜核对） */
function openLineupPptPreviewModal(lu,matrix){
  if(!window.AnyDPPT||!AnyDPPT.planLineupSlides){ toast('PPT 分页规划模块未加载'); return; }
  const titleBase=lu.title.trim()||luDefaultTitle(lu);
  const prefs=luCardPrefs();
  const em=luEmptyRowsMode(lu);
  const plan=AnyDPPT.planLineupSlides(matrix,{title:titleBase,cardPrefs:prefs,emptyRowsMode:em});

  const modal=$('#modal');
  const box=$('#modalBody');
  const inner=$('.modal-box',modal);
  if(inner){ inner.classList.remove('compact'); inner.classList.add('xl'); }
  box.innerHTML='';

  const statTone=(plan.overflowCards>0||plan.hiddenWfCards>0)?'warn':'ok';
  const statText=`共 ${plan.totalPages} 页 16:9 PPT · ${plan.totalCards} 张卡`
    +(plan.twoRowCells?` · ${plan.twoRowCells} 格自动双行排布`:'')
    +(plan.overflowCards?` · ⚠ ${plan.overflowCards} 张折入 +N 摘要`:' · 0 折叠')
    +(plan.hiddenWfCards?` · ⚠ ${plan.hiddenWfCards} 张窄槽自动收起线框图`:(prefs.wireframe?' · 线框图全保留':''));

  const head=h('div',{class:'lu-pv-hd'},
    h('div',{class:'lu-pv-hl'},
      h('h3',null,`PPT 16:9 分页预览 · ${titleBase}`),
      h('div',{class:'lu-pv-stat '+statTone},statText)),
    h('div',{class:'lu-pv-acts'},
      h('button',{type:'button',class:'btn sm',onclick:()=>exportLineupPng(lu,matrix,false)},'导出高清图 (.png)'),
      h('button',{type:'button',class:'btn sm primary',onclick:()=>exportLineupPptx(lu,matrix,false)},'⬇ 导出此版 PPT')));

  const grid=h('div',{class:'lu-pv-grid'});
  if(!plan.pages.length){
    grid.append(h('div',{class:'empty'},'当前阵容暂无可预览的卡片'));
  }else{
    plan.pages.forEach(pg=>{
      const yPct=(pg.yColW/12.85*100).toFixed(2);
      const colPcts=pg.colWs.map(w=>(w/12.85*100).toFixed(2));
      const slideCanvas=h('div',{class:'lu-pv-canvas'});
      slideCanvas.append(h('div',{class:'lu-pv-stitle'},
        h('b',null,plan.pages.length>1?`${titleBase}（${pg.pageNo}/${pg.totalPages}）`:titleBase),
        h('span',null,`${pg.cols.length} 列 × ${pg.rows.length} 档`)));

      const tbl=h('div',{class:'lu-pv-tbl'});
      if(pg.hasSuper){
        const sgRow=h('div',{class:'lu-pv-row sg'},h('div',{class:'lu-pv-y',style:`width:${yPct}%`},''));
        let cur=0;
        pg.sgs.forEach(g=>{
          let w=0; for(let k=0;k<g.span;k++) w+=pg.colWs[cur+k]||0;
          sgRow.append(h('div',{class:'lu-pv-sg '+(g.label==='自由式'?'fs':g.label==='嵌入式'?'bi':'ot'),style:`width:${(w/12.85*100).toFixed(2)}%`},g.label||'其他'));
          cur+=g.span;
        });
        tbl.append(sgRow);
      }
      const chRow=h('div',{class:'lu-pv-row ch'},h('div',{class:'lu-pv-y',style:`width:${yPct}%`},'EUR'));
      pg.cols.forEach((c,ci)=>chRow.append(h('div',{class:'lu-pv-ch',style:`width:${colPcts[ci]}%`},c.label)));
      tbl.append(chRow);

      const body=h('div',{class:'lu-pv-body'});
      pg.rows.forEach((row,ri)=>{
        const rEl=h('div',{class:'lu-pv-row body'},h('div',{class:'lu-pv-y',style:`width:${yPct}%`},row.band.label));
        pg.cols.forEach((c,ci)=>{
          const cp=pg.cellPlans[ri][ci];
          const oppOn=prefs.showOppGaps&&!cp.cards.length&&cp.mktU>0;
          const cellEl=h('div',{class:'lu-pv-cell'+(oppOn?' opp':''),style:`width:${colPcts[ci]}%;grid-template-columns:repeat(${cp.colsInCell},minmax(0,1fr))`});
          if(oppOn){
            cellEl.append(h('span',{class:'lu-pv-opp'},`机会 ${AnyDLineup.formatUnitsShort(cp.mktU)}`));
          }else{
            cp.visible.forEach(card=>{
              const isFocus=!!(prefs.focusHighlight&&plan.multiBrand&&card.isFocus);
              cellEl.append(h('div',{class:'lu-pv-card'+(isFocus?' focus':''),title:`${card.brand} ${card.displayName}`},
                cp.canWf?h('i',{class:'lu-pv-wf'}):null,
                h('span',null,card.displayName)));
            });
            if(cp.folded.length){
              cellEl.append(h('div',{class:'lu-pv-more',title:cp.folded.map(x=>x.displayName).join(', ')},`+${cp.folded.length}`));
            }
          }
          rEl.append(cellEl);
        });
        body.append(rEl);
      });
      tbl.append(body);
      slideCanvas.append(tbl);

      const pageNote=`第 ${pg.pageNo}/${pg.totalPages} 页 · ${pg.rows[0].band.label}～${pg.rows[pg.rows.length-1].band.label}`
        +(pg.overflowCards?` · ⚠ 折叠 ${pg.overflowCards} 张`:'')
        +(pg.hiddenWfCards?` · ${pg.hiddenWfCards} 张窄槽无图`:'');
      grid.append(h('div',{class:'lu-pv-item'},slideCanvas,h('div',{class:'lu-pv-cap'+(pg.overflowCards||pg.hiddenWfCards?' warn':'')},pageNote)));
    });
  }

  box.append(head,grid);
  modal.hidden=false;
}
async function exportLineupExcel(lu,matrix){
  await ensureXLSX();
  const title=lu.title.trim()||luDefaultTitle(lu);
  const rows=[['列分组','列名称','价位段','品牌','集团','系列名称','成员型号数','成员明细','徽章','均价€','销量','销售额€','容积L','能效','尺寸(mm)','上市时间','核心配置']];
  matrix.rows.forEach(r=>{
    r.cells.forEach((cell,ci)=>{
      const col=matrix.cols[ci];
      cell.cards.forEach(c=>{
        rows.push([col.superGroup||'', col.label, r.band.label, c.brand, c.group, c.displayName, c.members.length, c.members.join(' / '), c.badge||'',
          Number.isFinite(c.asp)?Math.round(c.asp):'', Math.round(c.u||0), Number.isFinite(c.e)?Math.round(c.e):'', c.vol||'', c.eec||'', c.dims||'', c.launchYm||'', (c.features||[]).join('/')]);
      });
    });
  });
  const wb=XLSX.utils.book_new();
  const ws=XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb,ws,'产品阵容对阵');
  const buf=XLSX.write(wb,{bookType:'xlsx',type:'array'});
  return exportOut('table',`${title}.xlsx`,new Blob([buf],{type:XLSX_TYPE}),'产品对阵');
}

/* ---------- 报告嵌入渲染器（HTML / Word / 报告页复用，与 Web / PPT 所见即所得） ---------- */
function luMatrixHtml(matrix,cardPrefs){
  if(!matrix||!matrix.cols||!matrix.cols.length) return '<p class="note">（暂无对阵数据）</p>';
  const prefs=AnyDLineup.normCardPrefs(cardPrefs||luCardPrefs());
  const showBrand=AnyDLineup.cardShowBrand(prefs,{multiBrand:matrix.multiBrand});
  const hasSuper=matrix.superGroups&&matrix.superGroups.length>0;
  const sgRow=hasSuper?`<tr><th rowspan="2" style="background:#f1f5f9;text-align:center;min-width:74px">价格档 EUR</th>${matrix.superGroups.map(g=>`<th colspan="${g.span}" style="background:${g.label==='自由式'?'#e9f1fb':g.label==='嵌入式'?'#efebf9':'#f1f5f9'};color:${g.label==='自由式'?'#015aaa':g.label==='嵌入式'?'#4f4698':'#334155'};text-align:center">${esc(g.label||'其他')}</th>`).join('')}</tr>`:'';
  const colRow=`<tr>${hasSuper?'':'<th style="background:#f1f5f9;text-align:center">价格档 EUR</th>'}${matrix.cols.map(c=>`<th style="background:#f8fafc;color:#1d1d1f;text-align:center"><div>${esc(c.label)}</div><div style="font-size:10px;font-weight:400;color:#64748b">${nf0.format(Math.round(c.totalU))}台 · 占${(c.coverageU*100).toFixed(1)}%</div></th>`).join('')}</tr>`;
  const bodyRows=matrix.rows.map(r=>`<tr><th style="background:#f8fafc;text-align:center;white-space:nowrap">${esc(r.band.label)}</th>${r.cells.map(cell=>{
    if(!cell.cards.length){
      if(prefs.showOppGaps&&cell.mktU>0) return `<td style="background:#fffbeb;text-align:center;vertical-align:middle;padding:4px"><div style="font-size:10px;font-weight:700;color:#b45309">机会带</div><div style="font-size:9.5px;color:#92400e">大盘 ${esc(AnyDLineup.formatUnitsShort(cell.mktU))}</div></td>`;
      return '<td></td>';
    }
    const items=cell.cards.map(c=>{
      const clr=luBrandColor(c.brand);
      const isFocus=!!(prefs.focusHighlight&&matrix.multiBrand&&c.isFocus);
      const lines=AnyDLineup.buildCardLines(c,prefs);
      const isBi=String(c.fb||'').toUpperCase()==='BI'||!!(c.wireframe&&c.wireframe.builtIn);
      const wfHtml=prefs.wireframe?`<div style="flex:none;color:#1e293b;display:flex;align-items:${prefs.wfTrueScale?'flex-end':'center'}">${luWireframeSvgHtml(c.wireframe||AnyDLineup.buildWireframeSpec(c),0.54,!!prefs.wfTrueScale)}</div>`:'';
      const dltClr=d=>d==='up'?'#15803d':d==='down'?'#dc2626':d==='new'?'#2563eb':'#64748b';
      const linesHtml=lines.map(ln=>`<div style="font-size:${ln.id==='model'?'11.5px':ln.small?'9.5px':'10.5px'};font-weight:${ln.bold?'700':'500'};color:#${ln.hex};line-height:1.28">${esc(ln.text)}${ln.delta?` <span style="font-size:9.5px;font-weight:700;color:${dltClr(ln.deltaDir)}">(${esc(ln.delta)})</span>`:''}</div>`).join('');
      return `<div style="border:1px solid ${isFocus?clr:'#cbd5e1'};border-radius:7px;padding:5px 7px;margin:2px 0;background:${isFocus?'#f0f7ff':'#fff'};text-align:left">
        ${showBrand||c.badge||isBi?`<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:9.5px;font-weight:700;color:${clr};margin-bottom:2px"><span>${showBrand?esc(c.brand):''}${c.badge?`${showBrand?' ':''}<span style="color:#9a6200">★${esc(c.badge)}</span>`:''}</span>${isBi?'<span style="font-size:8.5px;padding:1px 4px;border-radius:3px;background:#efebf9;color:#4f4698;border:1px solid #d8cff2">BI</span>':''}</div>`:''}
        <div style="display:flex;gap:6px;align-items:center">${wfHtml}<div style="min-width:0;flex:1">${linesHtml}</div></div>
      </div>`;
    }).join('');
    return `<td style="vertical-align:top;padding:3px">${items}</td>`;
  }).join('')}</tr>`).join('');
  return `<div class="report-table"><table class="data lu-rep-tbl"><thead>${sgRow}${colRow}</thead><tbody>${bodyRows}</tbody></table></div>`;
}
function luPkHtml(pk){
  if(!pk||!pk.cards||pk.cards.length<2) return '<p class="note">（至少需要 2 个系列才能生成参数 PK 表）</p>';
  const head=`<tr><th style="text-align:left">对比维度</th>${pk.cards.map((c,i)=>`<th style="text-align:left;border-top:3px solid ${luBrandColor(c.brand)}">${esc(c.brand)} ${esc(c.displayName)}${i===0?'（基准）':''}</th>`).join('')}</tr>`;
  let lastGrp='';
  const rows=[];
  pk.rows.forEach(r=>{
    if(r.group&&r.group!==lastGrp){ lastGrp=r.group; rows.push(`<tr><td colspan="${pk.cards.length+1}" style="background:#f1f5f9;font-weight:700;color:#015aaa;text-align:left">${esc(r.group)}</td></tr>`); }
    rows.push(`<tr${r.diff?' style="background:#fffdf5"':''}><th style="text-align:left;font-weight:600">${esc(r.label)}</th>${r.vals.map((v,i)=>`<td style="text-align:left;${i===0?'font-weight:600;background:#f4f8fd;':''}${v==='✓ 有'?'color:#0b7a35;font-weight:600;':v==='–'?'color:#8a8882;':''}">${esc(v)}</td>`).join('')}</tr>`);
  });
  return `<div class="report-table"><table class="data lu-rep-pk"><thead>${head}</thead><tbody>${rows.join('')}</tbody></table></div>`;
}
function luBuildReportSections(lu,mode){
  const {matrix}=luBuildCurrentMatrix(lu);
  if(!matrix||!matrix.cards.length) throw new Error(`对阵阵容「${lu.name}」在当前筛选范围下没有命中型号`);
  const title=lu.title.trim()||lu.name||luDefaultTitle(lu);
  const period=luPeriodText(lu), market=luMarketText(lu), scope=luScopeText(lu);
  const topCol=matrix.cols.slice().sort((a,b)=>(b.totalU||0)-(a.totalU||0))[0];
  const topCard=matrix.cards.slice().sort((a,b)=>(b.u||0)-(a.u||0))[0];
  const facts=[
    `本阵容共覆盖 ${matrix.cols.length} 列、${matrix.seriesCount} 个系列（含 ${matrix.memberCount} 款型号）`,
    ...(topCol?[`最大体量列为「${topCol.label}」（${nf0.format(Math.round(topCol.totalU))} 台，展出覆盖 ${(topCol.coverageU*100).toFixed(1)}%）`]:[]),
    ...(topCard?[`主销代表系列为 ${topCard.brand} ${topCard.displayName}（均价 €${Math.round(topCard.asp||0)}，销量 ${nf0.format(Math.round(topCard.u||0))} 台）`]:[]),
  ];
  const out=[];
  if(mode==='matrix'||mode==='both'){
    out.push({
      title:`${title} · 二维对阵图`, chapter:'产品阵容与对阵', kind:'lineupMatrix', lineupId:lu.id,
      period, market, scope, facts, text:'', lineupMatrix:clone(matrix),
      cardPrefs:luCardPrefs(), emptyRowsMode:luEmptyRowsMode(lu),
    });
  }
  if(mode==='pk'||mode==='both'){
    const pk=AnyDLineup.buildPkTable(matrix,{selectedIds:[...LINEUP_SEL],refId:LINEUP_PK_REF,diffOnly:false,maxCards:6});
    if(pk){
      out.push({
        title:`${title} · 核心型号参数 PK`, chapter:'产品阵容与对阵', kind:'lineupPk', lineupId:lu.id,
        period, market, scope,
        facts:[`以 ${pk.cards[0].brand} ${pk.cards[0].displayName} 为基准，横向对比 ${pk.cards.length} 个主力系列的均价、销量、尺寸容积与核心配置`],
        text:'', pkTable:clone(pk),
      });
    }
  }
  return out;
}
function luInsertIntoReport(lu,mode,reportId){
  const r=REPORTS.find(x=>x.id===reportId)||REPORTS[0];
  if(!r){ toast('请先在顶部「报告」页生成一份报告'); return; }
  if(!r.frozen){ toast('该历史报告不支持插入，请先按最新数据生成新版'); return; }
  let secs; try{ secs=luBuildReportSections(lu,mode); }catch(e){ toast(e.message); return; }
  r.frozen.sections=r.frozen.sections||[];
  r.snap=r.snap||[];
  secs.forEach(s=>{
    r.frozen.sections.push(s);
    r.snap.push({title:s.title,chapter:s.chapter,kind:s.kind,lineupId:s.lineupId,lineupMatrix:s.lineupMatrix,pkTable:s.pkTable,cardPrefs:s.cardPrefs,emptyRowsMode:s.emptyRowsMode,period:s.period,market:s.market,scope:s.scope,facts:s.facts});
  });
  r.updatedAt=new Date().toISOString();
  saveReports();
  if(REPORT_LIVE&&REPORT_LIVE.id===r.id) REPORT_LIVE=null;
  toast(`已插入 ${secs.length} 节到报告《${r.name}》，导出 PPT / HTML / Word 时将一并输出`);
  if(curTab()==='report') openReportById(r.id);
}

/* ---------- 视图 1：二维对阵图 ---------- */
const LU_PRICE_NUMBER=new Intl.NumberFormat('en-US',{maximumFractionDigits:20});
function luBandLabel({lo,hi}){
  if(lo==null) return `≤ €${LU_PRICE_NUMBER.format(hi)}`;
  if(hi==null) return `> €${LU_PRICE_NUMBER.format(lo)}`;
  return `€${LU_PRICE_NUMBER.format(lo)}–${LU_PRICE_NUMBER.format(hi)}`;
}

function luPriceBtnLabel(lu,matrix){
  const pc=luPriceSpec(lu);
  const total=(matrix&&matrix.bands&&matrix.bands.length)||0;
  if(pc.mode==='step') return `价位 · 每€${LU_PRICE_NUMBER.format(pc.step)} ▾`;
  if(pc.mode==='custom') return `价位 · 自定义 ${total} 档 ▾`;
  if(pc.mode==='ruleset') return `价位 · 口径 ${total} 档 ▾`;
  return `价位 · ${total||11} 档 ▾`;
}

/* 自由价格分档弹出浮层：不占页面纵向空间，按步长或任意分界点自由切分 */
function openLineupPricePop(anchor,lu,mr,matrix){
  const p=openPop(anchor,'wide');
  const pc=luPriceSpec(lu);
  let tab=pc.mode==='custom'?'custom':'step';
  let curStep=pc.mode==='step'?pc.step:100;
  let curMin=pc.mode==='step'&&pc.min!=null?String(pc.min):'';
  let curMax=pc.mode==='step'&&pc.max!=null?String(pc.max):'';
  let curEdges=pc.mode==='custom'?pc.edges.slice():AnyDLineup.edgesFromBands(matrix&&matrix.bands||AnyDLineup.getPriceBands(pc,RULESET?.priceBands,mr?.rows));

  const applyCfg=(nextCfg,keepOpen)=>{
    lu.priceConfig=normPriceConfig(nextCfg);
    lu.ladder=lu.priceConfig.mode;
    saveLineups();
    renderLineupTab();
    if(keepOpen){
      const nextAnchor=$('#luPriceBtn')||anchor;
      placePop(p,nextAnchor);
    }
  };

  const draw=()=>{
    p.innerHTML='';
    const seg=h('div',{class:'lu-seg lu-pp-seg'},
      h('button',{type:'button',class:'btn sm'+(tab==='step'?' on':''),onclick:()=>{ tab='step'; draw(); }},'按步长等分'),
      h('button',{type:'button',class:'btn sm'+(tab==='custom'?' on':''),onclick:()=>{ tab='custom'; draw(); }},'自由分界点'));
    p.append(h('div',{class:'pop-h lu-pp-hd'},h('span',null,'价格分档'),seg));

    const body=h('div',{class:'pop-b lu-pp-body'});
    const sampleRows=mr?mr.rows:[];

    if(tab==='step'){
      const curPc=luPriceSpec(lu);
      const quickSteps=[50,100,150,200,250,300];
      const chips=h('div',{class:'lu-pp-chips'},
        ...quickSteps.map(s=>h('button',{type:'button',class:'chipb'+(curPc.mode==='step'&&curPc.step===s?' on':''),onclick:()=>{
          curStep=s;
          applyCfg({mode:'step',step:s,min:curMin===''?null:+curMin,max:curMax===''?null:+curMax},true);
          draw();
        }},`€${s}`)));
      const inpStep=h('input',{class:'inp sm',type:'number',min:'10',max:'5000',step:'10',value:String(curStep),placeholder:'100'});
      const inpMin=h('input',{class:'inp sm',type:'number',min:'0',step:'10',value:curMin,placeholder:'自动'});
      const inpMax=h('input',{class:'inp sm',type:'number',min:'0',step:'10',value:curMax,placeholder:'自动'});
      const doStep=()=>{
        const s=Math.max(10,Math.min(5000,Number(inpStep.value)||100));
        curStep=s; curMin=inpMin.value.trim(); curMax=inpMax.value.trim();
        const cfg={mode:'step',step:s,min:curMin===''?null:+curMin,max:curMax===''?null:+curMax};
        applyCfg(cfg,true);
        curEdges=AnyDLineup.edgesFromBands(AnyDLineup.getPriceBands(cfg,RULESET?.priceBands,sampleRows));
        draw();
      };
      [inpStep,inpMin,inpMax].forEach(el=>{ el.onkeydown=e=>{ if(e.key==='Enter') doStep(); }; });
      const previewBands=AnyDLineup.getPriceBands({mode:'step',step:curStep,min:curMin===''?null:+curMin,max:curMax===''?null:+curMax},RULESET?.priceBands,sampleRows);

      body.append(
        chips,
        h('div',{class:'lu-pp-grid'},
          h('label',null,h('span',null,'每档跨度 (€)'),inpStep),
          h('label',null,h('span',null,'最低分界 ≤'),inpMin),
          h('label',null,h('span',null,'最高分界 >'),inpMax),
          h('button',{type:'button',class:'btn sm primary',onclick:doStep},'应用')),
        h('div',{class:'lu-pp-prev'},
          h('div',{class:'lu-pp-prev-hd'},
            h('span',null,`将生成 ${previewBands.length} 档`),
            h('button',{type:'button',class:'link',onclick:()=>{ curEdges=AnyDLineup.edgesFromBands(previewBands); tab='custom'; draw(); }},'转自由分界微调 →')),
          h('div',{class:'lu-pp-tags'},...previewBands.map(b=>h('span',null,luBandLabel(b))))));
    }else{
      const batchInp=h('input',{class:'inp sm',value:curEdges.join(', '),placeholder:'输入分界价，逗号或空格分隔，如 250, 400, 600, 800, 1200'});
      const applyEdges=list=>{
        const clean=AnyDLineup.parsePriceEdges(list);
        if(!clean.length){ toast('请至少输入 1 个大于 0 的价格分界值'); return; }
        curEdges=clean;
        applyCfg({mode:'custom',edges:clean},true);
        draw();
      };
      batchInp.onkeydown=e=>{ if(e.key==='Enter') applyEdges(batchInp.value); };

      const addOne=h('input',{class:'inp sm lu-pp-add-inp',type:'number',min:'1',step:'10',placeholder:'+ 添加分界 (€)'});
      const doAdd=()=>{ const v=+addOne.value; if(!Number.isFinite(v)||v<=0) return; addOne.value=''; applyEdges([...curEdges,v]); };
      addOne.onkeydown=e=>{ if(e.key==='Enter') doAdd(); };

      const edgeChips=h('div',{class:'lu-pp-edge-chips'},
        ...curEdges.map(v=>h('span',{class:'lu-pp-edge'},`€${LU_PRICE_NUMBER.format(v)}`,
          h('button',{type:'button',title:'删除该分界点',onclick:()=>{ const rest=curEdges.filter(x=>x!==v); if(rest.length) applyEdges(rest); else toast('至少保留 1 个分界点'); }},'×'))),
        addOne,
        h('button',{type:'button',class:'btn sm',onclick:doAdd},'加'));

      const previewBands=AnyDLineup.bandsFromEdges(curEdges);
      body.append(
        h('div',{class:'lu-pp-batch'},batchInp,h('button',{type:'button',class:'btn sm primary',onclick:()=>applyEdges(batchInp.value)},'应用')),
        edgeChips,
        h('div',{class:'lu-pp-prev'},
          h('div',{class:'lu-pp-prev-hd'},h('span',null,`共 ${previewBands.length} 档（高 → 低）`)),
          h('div',{class:'lu-pp-tags'},...previewBands.map(b=>h('span',null,luBandLabel(b))))));
    }

    const hasRulesetBands=!!(RULESET&&RULESET.priceBands&&Array.isArray(RULESET.priceBands.edges)&&RULESET.priceBands.edges.length);
    const curEm=luEmptyRowsMode(lu);
    const emSeg=luMakeTriSlider(LU_EMPTY_MODES,curEm,m=>{
      setLuEmptyRowsMode(lu,m); renderLineupTab(); draw();
      const na=$('#luPriceBtn')||anchor; if(na&&na.nodeType) POP_ANCHOR=na; placePop(p,na);
    },'空价位行处理','sm');
    const foot=h('div',{class:'pop-f lu-pp-foot'},
      emSeg,
      h('span',{class:'sp'}),
      hasRulesetBands?h('button',{type:'button',class:'link',onclick:()=>{
        const rsEdges=RULESET.priceBands.edges.map(Number).filter(n=>Number.isFinite(n)&&n>0);
        curEdges=rsEdges; tab='custom';
        applyCfg({mode:'ruleset'},true);
        draw();
      }},'沿用口径价位'):null,
      h('button',{type:'button',class:'link',onclick:()=>{
        curStep=100; curMin=''; curMax=''; tab='step';
        applyCfg({mode:'step',step:100,min:null,max:null},true);
        draw();
      }},'自动 €100'));

    p.append(body,foot);
    const liveA=$('#luPriceBtn')||anchor;
    if(liveA&&liveA.nodeType) POP_ANCHOR=liveA;
    placePop(p,liveA);
  };
  draw();
}

/* 可视化拖拽卡片工作台（左：元件与未选字段池；右：所见即所得实时模拟卡，支持拖入/拖出/上下排序/一键点选） */
function luCardBtnLabel(prefs){
  const p=prefs||luCardPrefs();
  const wfLbl=p.wireframe?(p.wfTrueScale?'等比图':'含图'):'无图';
  return `卡片 · ${p.fields.length}项${wfLbl}${p.showYoy?'·同比':''} ▾`;
}
function luBuildPreviewSampleCard(lu){
  const fallback={
    id:'sample_card', repModel:'HFR79F18DNMB', displayName:'HFR79F18DNMB', members:['HFR79F18DNMB'],
    brand:'HAIER', group:'Haier', fb:'FS', segg:'MULTI DOOR', seg:'French Door', isFocus:true,
    eec:'C', vol:700, dimsCompact:'905*738*1825', asp:1499, u:9460, e:14180540,
    share:0.042, eshare:0.051, gr:0.184, egr:0.221, shareChg:0.006, eshareChg:0.008, isNew:false,
    launchYm:'2026.7', pidx:112, features:['无霜','0°C','变频'], badge:'量额双首',
    wireframe:AnyDLineup.buildWireframeSpec({segg:'MULTI DOOR',seg:'French Door',fb:'FS',attr:{DOORS:3,DRAWERS:2,WATER:'YES',WIDTH:90.5,HEIGHT:182.5,VOLFRIG:440,VOLFRZ:260}}),
  };
  try{
    const {matrix}=luBuildCurrentMatrix(lu);
    if(matrix&&matrix.cards&&matrix.cards.length){
      const picked=matrix.cards.find(c=>c.isFocus&&c.eec&&c.vol&&c.dimsCompact&&Number.isFinite(c.gr))
        ||matrix.cards.find(c=>c.isFocus&&c.eec&&c.vol)
        ||matrix.cards[0];
      if(picked){
        // 补齐真实卡缺失的展示字段（仅用于模拟预览时能看清每一项效果）
        return Object.assign({},fallback,picked,{
          eec:picked.eec||'C',
          vol:picked.vol||387,
          dimsCompact:picked.dimsCompact||'595*658*2030',
          launchYm:picked.launchYm||'2026.7',
          pidx:Number.isFinite(picked.pidx)?picked.pidx:112,
          features:(picked.features&&picked.features.length)?picked.features:['无霜','变频'],
          gr:Number.isFinite(picked.gr)?picked.gr:0.124,
          egr:Number.isFinite(picked.egr)?picked.egr:0.158,
          shareChg:Number.isFinite(picked.shareChg)?picked.shareChg:0.006,
          eshareChg:Number.isFinite(picked.eshareChg)?picked.eshareChg:0.008,
          wireframe:picked.wireframe||AnyDLineup.buildWireframeSpec(picked),
        });
      }
    }
  }catch{}
  return fallback;
}
function openLineupCardPrefsPop(anchor,lu){
  const p=openPop(anchor,'wide lu-cs-pop');
  const sampleCard=luBuildPreviewSampleCard(lu);
  let dragKind='', dragId='';
  const apply=(patch)=>{
    hideTip();
    const next=AnyDLineup.normCardPrefs(Object.assign({},luCardPrefs(),patch));
    saveLuCardPrefs(next);
    renderLineupTab();
    draw();
    const cur=$('#luCardPrefsBtn')||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };
  const draw=()=>{
    p.innerHTML='';
    const prefs=luCardPrefs();
    const allIds=AnyDLineup.CARD_FIELDS.map(f=>f.id);
    const fMap=new Map(AnyDLineup.CARD_FIELDS.map(f=>[f.id,f]));
    const allOn=prefs.fields.length>=allIds.length;
    const unselected=AnyDLineup.CARD_FIELDS.filter(f=>!prefs.fields.includes(f.id));
    const showBrand=prefs.brandMode!=='hide';
    const isBi=String(sampleCard.fb||'').toUpperCase()==='BI'||!!(sampleCard.wireframe&&sampleCard.wireframe.builtIn);

    const insertFieldAt=(fid,targetId,after)=>{
      if(!fid||fid==='model'||!fMap.has(fid)) return;
      const arr=prefs.fields.filter(x=>x!==fid);
      if(!targetId){ arr.push(fid); apply({fields:arr}); return; }
      let idx=arr.indexOf(targetId);
      if(idx<0){ arr.push(fid); apply({fields:arr}); return; }
      let pos=after?idx+1:idx;
      if(pos<1) pos=1; // 型号固定在首行
      arr.splice(pos,0,fid);
      apply({fields:arr});
    };
    const removeField=fid=>{
      if(!fid||fid==='model') return;
      apply({fields:prefs.fields.filter(x=>x!==fid)});
    };

    // 顶栏
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',{class:'lu-cs-title'},'卡片',h('em',{class:'lu-cs-cnt'},`${prefs.fields.length}/${allIds.length}`)),
      h('div',{class:'lu-cs-hacts'},
        h('button',{type:'button',class:'link',onclick:()=>apply({fields:allOn?AnyDLineup.DEFAULT_CARD_PREFS.fields:allIds})},allOn?'标准 6 项':'全选'),
        h('button',{type:'button',class:'link',onclick:()=>apply(AnyDLineup.DEFAULT_CARD_PREFS)},'恢复默认'))));

    const body=h('div',{class:'pop-b lu-cs-body'});

    // ========== 左栏：元件与未选字段池（支持拖入右侧模拟卡，也接受从右侧拖回移除） ==========
    const pool=h('div',{class:'lu-cs-pool'});
    pool.ondragover=e=>{
      if(dragKind==='active-field'||dragKind==='active-wf'){
        e.preventDefault();
        pool.classList.add('drop-rm');
      }
    };
    pool.ondragleave=e=>{ if(!pool.contains(e.relatedTarget)) pool.classList.remove('drop-rm'); };
    pool.ondrop=e=>{
      e.preventDefault();
      pool.classList.remove('drop-rm');
      const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
      const id=dragId||e.dataTransfer?.getData('text/plain')||'';
      dragKind=''; dragId='';
      if(k==='active-field') removeField(id);
      else if(k==='active-wf') apply({wireframe:false});
    };

    // 1. 线框图元件（用 div[role=button] 而非 button，确保 Chrome/Edge/Safari 原生 HTML5 拖拽 100% 顺畅）
    const wfChip=h('div',{
      role:'button',
      tabindex:'0',
      class:'lu-cs-chip wf'+(prefs.wireframe?' placed':''),
      draggable:'true',
      onclick:()=>apply({wireframe:!prefs.wireframe}),
      onkeydown:e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); apply({wireframe:!prefs.wireframe}); } },
    },
      h('span',{class:'lu-cs-grip','aria-hidden':'true'},'⋮⋮'),
      h('span',{class:'lu-cs-wf-ic','aria-hidden':'true'},'▭'),
      h('span',{class:'lu-cs-clab'},'冰箱线框'),
      h('em',{class:'lu-cs-st'},prefs.wireframe?'已在卡中':'＋ 拖入'));
    wfChip.ondragstart=e=>{
      dragKind='pool-wf'; dragId='wireframe';
      e.dataTransfer.setData('text/plain','wireframe');
      e.dataTransfer.setData('text/x-anyd-kind','pool-wf');
      e.dataTransfer.effectAllowed='copyMove';
      wfChip.classList.add('dragging');
      stageCard.classList.add('expect-wf');
    };
    wfChip.ondragend=()=>{ dragKind=''; dragId=''; wfChip.classList.remove('dragging'); stageCard.classList.remove('expect-wf'); };

    const scaleChip=h('button',{
      type:'button',
      class:'lu-exp-chip lu-cs-mini'+(prefs.wireframe&&prefs.wfTrueScale?' on':'')+(prefs.wireframe?'':' sub-dim'),
      'aria-pressed':String(!!(prefs.wireframe&&prefs.wfTrueScale)),
      'data-tip':'按真实宽×高统一标尺缩放并底对齐，直观看出高矮宽窄差',
      onclick:()=>apply({wireframe:true,wfTrueScale:!prefs.wfTrueScale}),
    },h('i',{class:'lu-tog-st'}),'按真实尺寸');

    // 2. 未选字段池（拖拽到右侧卡片精确插行，或单击加入）
    const fieldPoolWrap=h('div',{class:'lu-cs-flist'});
    if(unselected.length){
      unselected.forEach(f=>{
        const hex=AnyDLineup.CARD_TONES[f.tone]||'1D1D1F';
        const chip=h('div',{
          role:'button',
          tabindex:'0',
          class:'lu-cs-chip',
          draggable:'true',
          'data-field-id':f.id,
          onclick:()=>insertFieldAt(f.id,null,true),
          onkeydown:e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); insertFieldAt(f.id,null,true); } },
        },
          h('span',{class:'lu-cs-grip','aria-hidden':'true'},'⋮⋮'),
          h('i',{class:'lu-cp-dot',style:`background:#${hex}`}),
          h('span',{class:'lu-cs-clab'},f.label),
          h('em',{class:'lu-cs-cex'},f.sample));
        chip.ondragstart=e=>{
          dragKind='pool-field'; dragId=f.id;
          e.dataTransfer.setData('text/plain',f.id);
          e.dataTransfer.setData('text/x-anyd-kind','pool-field');
          e.dataTransfer.effectAllowed='copyMove';
          chip.classList.add('dragging');
          linesWrap.classList.add('expect-drop');
        };
        chip.ondragend=()=>{ dragKind=''; dragId=''; chip.classList.remove('dragging'); linesWrap.classList.remove('expect-drop'); };
        fieldPoolWrap.append(chip);
      });
    }else{
      fieldPoolWrap.append(h('div',{class:'lu-cs-empty'},'全部 11 项已在卡片中，拖回此处可移出'));
    }

    // 3. 左下紧凑效果开关（仅对非直觉的「机会带」保留悬停说明，其余点选立见预览）
    const mkMini=(on,label,patchFn,tip)=>h('button',{
      type:'button',
      class:'lu-exp-chip lu-cs-mini'+(on?' on':''),
      'aria-pressed':String(!!on),
      'data-tip':tip||null,
      onclick:()=>apply(patchFn(!on)),
    },h('i',{class:'lu-tog-st'}),label);
    const extrasRow=h('div',{class:'lu-cs-extras'},
      mkMini(prefs.showYoy,'同比变化',v=>({showYoy:v})),
      mkMini(prefs.focusHighlight!==false,'我方高亮',v=>({focusHighlight:v})),
      mkMini(prefs.showOppGaps,'机会带',v=>({showOppGaps:v}),'无卡但市场有销量的空白价位格标注大盘体量'));

    pool.append(
      h('div',{class:'lu-cs-sec'},
        h('div',{class:'lu-cs-sec-h'},'线框图'),
        h('div',{class:'lu-cs-wf-ctl'},wfChip,scaleChip)),
      h('div',{class:'lu-cs-sec grow'},
        h('div',{class:'lu-cs-sec-h'},'待选字段',h('span',{class:'lu-cs-hint'},unselected.length?`${unselected.length} · 拖入右侧`:'已全选')),
        fieldPoolWrap),
      extrasRow);

    // ========== 右栏：所见即所得实时模拟卡片（直接拖拽排序 / 拖入插行 / 拖出移除） ==========
    const clr=luBrandColor(sampleCard.brand);
    const cardLines=AnyDLineup.buildCardLines(sampleCard,prefs);

    // 左侧线框槽（有图可拖出/点×；无图可拖入/点+）
    let wfSlot;
    if(prefs.wireframe){
      const wfSvg=luWireframeSvgHtml(sampleCard.wireframe||AnyDLineup.buildWireframeSpec(sampleCard),0.72,!!prefs.wfTrueScale);
      wfSlot=h('div',{
        class:'lu-cs-wf-slot on'+(prefs.wfTrueScale?' is-scaled':''),
        draggable:'true',
      },
        h('div',{class:'lu-wf-wrap'+(prefs.wfTrueScale?' is-scaled':''),html:wfSvg}),
        h('button',{type:'button',class:'lu-cs-rm','aria-label':'关闭线框',onclick:e=>{e.stopPropagation();apply({wireframe:false});}},'×'));
      wfSlot.ondragstart=e=>{
        dragKind='active-wf'; dragId='wireframe';
        e.dataTransfer.setData('text/plain','wireframe');
        e.dataTransfer.setData('text/x-anyd-kind','active-wf');
        e.dataTransfer.effectAllowed='move';
        wfSlot.classList.add('dragging');
      };
      wfSlot.ondragend=()=>{ dragKind=''; dragId=''; wfSlot.classList.remove('dragging'); pool.classList.remove('drop-rm'); };
    }else{
      wfSlot=h('button',{
        type:'button',
        class:'lu-cs-wf-slot empty',
        onclick:()=>apply({wireframe:true}),
      },h('span',null,'＋'),h('em',null,'线框'));
    }
    wfSlot.ondragover=e=>{
      if(dragKind==='pool-wf'){ e.preventDefault(); wfSlot.classList.add('drop-in'); }
    };
    wfSlot.ondragleave=()=>wfSlot.classList.remove('drop-in');
    wfSlot.ondrop=e=>{
      e.preventDefault(); wfSlot.classList.remove('drop-in');
      const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
      dragKind=''; dragId='';
      if(k==='pool-wf') apply({wireframe:true});
    };

    // 右侧字段行堆栈（每行真实语义色 + 拖拽上下重排 + 拖出移除）
    const linesWrap=h('div',{class:'lu-cs-lines'});
    const clearDropMarks=()=>linesWrap.querySelectorAll('.drop-top,.drop-bot').forEach(el=>el.classList.remove('drop-top','drop-bot'));
    linesWrap.ondragover=e=>{
      if(dragKind==='pool-field'||dragKind==='active-field') e.preventDefault();
    };
    linesWrap.ondrop=e=>{
      if(e.target!==linesWrap) return;
      e.preventDefault(); clearDropMarks();
      const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
      const id=dragId||e.dataTransfer?.getData('text/plain')||'';
      dragKind=''; dragId='';
      if(k==='pool-field'||k==='active-field') insertFieldAt(id,null,true);
    };

    cardLines.forEach(ln=>{
      const def=fMap.get(ln.id);
      const locked=!!(def&&def.required);
      const rowEl=h('div',{
        class:`lu-cs-line tone-${ln.tone}`+(ln.bold?' b':'')+(ln.small?' sm':'')+(locked?' lock':''),
        draggable:locked?null:'true',
        'data-field-id':ln.id,
      },
        h('span',{class:'lu-cs-lgrip','aria-hidden':'true'},locked?'':'⋮⋮'),
        h('span',{class:'lu-cs-ltxt'},
          ln.text,
          ln.delta?h('span',{class:'lu-dlt '+(ln.deltaDir||'flat')},` (${ln.delta})`):null),
        locked?null:h('button',{type:'button',class:'lu-cs-rm','aria-label':'移出字段',onclick:e=>{e.stopPropagation();removeField(ln.id);}},'×'));

      if(!locked){
        rowEl.ondragstart=e=>{
          dragKind='active-field'; dragId=ln.id;
          e.dataTransfer.setData('text/plain',ln.id);
          e.dataTransfer.setData('text/x-anyd-kind','active-field');
          e.dataTransfer.effectAllowed='move';
          rowEl.classList.add('dragging');
        };
        rowEl.ondragend=()=>{ dragKind=''; dragId=''; rowEl.classList.remove('dragging'); clearDropMarks(); pool.classList.remove('drop-rm'); };
      }
      rowEl.ondragover=e=>{
        if(dragKind!=='pool-field'&&dragKind!=='active-field') return;
        if(dragId===ln.id) return;
        e.preventDefault();
        clearDropMarks();
        const rect=rowEl.getBoundingClientRect();
        const after=locked?true:(e.clientY>rect.top+rect.height/2);
        rowEl.classList.add(after?'drop-bot':'drop-top');
      };
      rowEl.ondragleave=()=>rowEl.classList.remove('drop-top','drop-bot');
      rowEl.ondrop=e=>{
        e.preventDefault(); e.stopPropagation();
        const rect=rowEl.getBoundingClientRect();
        const after=locked?true:(e.clientY>rect.top+rect.height/2);
        clearDropMarks();
        const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
        const id=dragId||e.dataTransfer?.getData('text/plain')||'';
        dragKind=''; dragId='';
        if((k==='pool-field'||k==='active-field')&&id!==ln.id) insertFieldAt(id,ln.id,after);
      };
      linesWrap.append(rowEl);
    });

    const stageCard=h('div',{
      class:'lu-cs-card'+(prefs.focusHighlight!==false?' is-focus':''),
      style:`--lu-brand:${clr}`,
    },
      h('div',{class:'lu-card-top'+(showBrand||isBi?'':' compact')},
        showBrand?h('span',{class:'lu-brand'},h('i',{class:'lu-sdot','aria-hidden':'true'}),sampleCard.brand||'HAIER'):null,
        isBi?h('span',{class:'lu-bi-pill'},'BI'):null,
        h('span',{class:'lu-cs-live-tag'},'⋮⋮ 拖拽排序')),
      h('div',{class:'lu-cs-cbody'},wfSlot,linesWrap),
      sampleCard.badge?h('span',{class:'lu-badge'+(sampleCard.badge==='量额双首'?' dual':'')},sampleCard.badge):null);

    // 卡片下方：品牌行三档滑块
    const brandTri=luMakeTriSlider([
      ['auto','自动'],
      ['show','显示'],
      ['hide','隐藏'],
    ],prefs.brandMode,v=>apply({brandMode:v}),'品牌行显示','sm');

    const stage=h('div',{class:'lu-cs-stage'},
      h('div',{class:'lu-cs-canvas'},stageCard),
      h('div',{class:'lu-cs-bar'},
        h('span',{class:'lu-cp-rl'},'品牌'),
        brandTri));

    body.append(h('div',{class:'lu-cs-grid'},pool,stage));
    p.append(body);
    const liveA=$('#luCardPrefsBtn')||anchor;
    if(liveA&&liveA.nodeType) POP_ANCHOR=liveA;
    placePop(p,liveA);
  };
  draw();
}

/* 右上角蓝色「导出 ▾」统一导出与排版面板（体检 + 预览 + 导出 + 紧凑排版选项，零冗余文字） */
function openLineupExportPop(anchor,lu){
  const p=openPop(anchor,'wide lu-exp-pop');
  const apply=(patch)=>{
    const next=AnyDLineup.normCardPrefs(Object.assign({},luCardPrefs(),patch));
    saveLuCardPrefs(next);
    renderLineupTab();
    draw();
    const cur=$('#luExportBtn')||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };
  const draw=()=>{
    p.innerHTML='';
    const prefs=luCardPrefs();
    const curEm=luEmptyRowsMode(lu);
    const {matrix}=luBuildCurrentMatrix(lu);
    const plan=window.AnyDPPT&&AnyDPPT.planLineupSlides&&matrix.cards.length
      ? AnyDPPT.planLineupSlides(matrix,{title:lu.title.trim()||luDefaultTitle(lu),cardPrefs:prefs,emptyRowsMode:curEm})
      : null;

    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'导出'),
      h('span',{class:'lu-exp-meta'},`${matrix.cols.length} 列 · ${matrix.seriesCount} 系列`)));

    const body=h('div',{class:'pop-b lu-cp-body'});

    // 1. 实时 PPT 体检 + 16:9 预览
    if(plan){
      const warn=plan.overflowCards>0||plan.hiddenWfCards>0;
      const summary=`PPT ${plan.totalPages} 页 · `
        +(plan.overflowCards?`⚠ ${plan.overflowCards} 折叠`:'0 折叠')
        +(plan.hiddenWfCards?` · ⚠ ${plan.hiddenWfCards} 无图`:(prefs.wireframe?' · 含线框':' · 无图'));
      body.append(h('div',{class:'lu-cp-pf'+(warn?' warn':' ok')},
        h('span',{class:'lu-cp-pf-txt'},summary),
        h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); openLineupPptPreviewModal(lu,matrix); }},'👁 16:9 预览')));
    }

    // 2. 主导出动作区
    const actGrid=h('div',{class:'lu-exp-acts'},
      h('button',{type:'button',class:'btn sm primary',onclick:()=>{ closePop(); exportLineupPptx(lu,matrix,false); }},uiIcEl('slides',14),'PPT 对阵图'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupPptx(lu,matrix,true); }},uiIcEl('slides',14),'PPT 对阵 + PK'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupPng(lu,matrix,false); }},uiIcEl('image',14),'高清 PNG'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupPng(lu,matrix,true); }},uiIcEl('copy',14),'复制图片'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupExcel(lu,matrix); }},uiIcEl('grid',14),'Excel'));
    if(REPORTS.length){
      const curRp=REPORTS.find(r=>r.id===REPORT_SEL)||REPORTS[0];
      actGrid.append(h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); luInsertIntoReport(lu,'both',curRp.id); }},
        `＋ 插入《${curRp.name.slice(0,9)}${curRp.name.length>9?'…':''}》`));
    }
    body.append(actGrid);

    // 3. 紧凑排版与保存选项（使用内置 data-tip 即时悬停浮窗，界面保持零噪音）
    const maxTip='PPT / PNG 单个价位格最多展开几张卡\n超出部分折叠为「+N 个系列」';
    const maxSeg=h('div',{class:'lu-seg lu-pp-seg','data-tip':maxTip},
      ...[2,3,4].map(n=>h('button',{
        type:'button',class:'btn sm'+(prefs.pptMaxPerCell===n?' on':''),
        onclick:()=>{ hideTip(); apply({pptMaxPerCell:n}); },
      },`${n} 张`)));
    const mkChip=(on,label,fn,tip)=>h('button',{
      type:'button',
      class:'lu-exp-chip'+(on?' on':''),
      'aria-pressed':String(!!on),
      'data-tip':tip||null,
      onclick:()=>{ hideTip(); fn(); },
    },h('i',{class:'lu-tog-st'}),label);
    const askOn=exportAskSaveOn();
    body.append(
      h('div',{class:'lu-cp-sec lu-exp-opts'},
        h('div',{class:'lu-cp-row'},h('span',{class:'lu-cp-rl','data-tip':maxTip},'每格卡数'),maxSeg),
        h('div',{class:'lu-exp-chips'},
          mkChip(prefs.pptWeightedCols,'智能列宽',()=>apply({pptWeightedCols:!prefs.pptWeightedCols}),'开启：PPT / PNG 中卡片多的列自动更宽，避免拥挤\n关闭：所有列严格等宽'),
          mkChip(prefs.pptAutoRowPaginate,'自动分页',()=>apply({pptAutoRowPaginate:!prefs.pptAutoRowPaginate}),'开启：价位行过多或字段较多时，自动拆成上下多页防字小重叠\n关闭：所有价位行压缩在一页内'),
          mkChip(askOn,'另存为',()=>{ setExportAskSave(!askOn); draw(); },'开启：每次导出弹出「另存为」自选目录与改名\n关闭：按时间戳直接保存，不覆盖旧文件'))));

    p.append(body);
    const liveA=$('#luExportBtn')||anchor;
    if(liveA&&liveA.nodeType) POP_ANCHOR=liveA;
    placePop(p,liveA);
  };
  draw();
}

function renderLineupMatrix(host,lu,mr,matrix,hiddenCount){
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
    host.append(h('div',{class:'lu-empty compact'},
      h('h3',null,'当前范围暂无命中型号'),
      h('div',{class:'lu-empty-acts'},
        h('button',{class:'btn primary',onclick:()=>setTab('explore')},'调整分析范围'),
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

  const title=lu.title.trim()||luDefaultTitle(lu);
  const board=h('section',{class:'lu-board'});
  const spotBar=brands.length>=2?h('div',{class:'lu-spot'},
    h('span',{class:'lu-spot-label'},'高亮品牌'),
    h('button',{type:'button',class:'lu-spot-btn'+(!LINEUP_SPOTLIGHT?' on':''),'aria-pressed':String(!LINEUP_SPOTLIGHT),onclick:()=>{ LINEUP_SPOTLIGHT=''; renderLineupTab(); }},'全部'),
    ...brands.slice(0,10).map(([b,n])=>h('button',{
      type:'button',
      class:'lu-spot-btn'+(LINEUP_SPOTLIGHT===b?' on':''),
      'aria-pressed':String(LINEUP_SPOTLIGHT===b),
      style:`--lu-brand:${luBrandColor(b)}`,
      onclick:()=>{ LINEUP_SPOTLIGHT=LINEUP_SPOTLIGHT===b?'':b; renderLineupTab(); },
    },h('i',{class:'lu-sdot'}),b,h('em',null,String(n))))):null;

  const lensBar=visibleLenses.length?h('div',{class:'lu-spot lu-lenses'},
    h('span',{class:'lu-spot-label'},'多维透视'),
    ...visibleLenses.map(l=>{
      const on=LINEUP_LENSES.has(l.id);
      return h('button',{
        type:'button',
        class:'lu-spot-btn'+(on?' on':''),
        'aria-pressed':String(on),
        'data-tip':l.tip||null,
        style:`--lu-brand:#${l.hex}`,
        onclick:()=>{
          hideTip();
          if(on){
            LINEUP_LENSES.delete(l.id);
          }else{
            if(l.group){
              lensSummary.forEach(o=>{ if(o.group===l.group&&o.id!==l.id) LINEUP_LENSES.delete(o.id); });
            }
            LINEUP_LENSES.add(l.id);
          }
          renderLineupTab();
        },
      },h('i',{class:'lu-sdot'}),l.label,h('em',null,String(l.count)));
    }),
    hasSpotFilter?h('span',{class:'lu-lens-hit'+(hitCount===0?' zero':'')},`命中 ${hitCount}/${matrix.cards.length}`):null,
    hasSpotFilter?h('button',{type:'button',class:'link lu-spot-reset',onclick:()=>{ LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); renderLineupTab(); }},'重置'):null):null;

  board.append(h('div',{class:'lu-board-hd'},
    h('div',{class:'lu-board-tl'},
      h('h2',null,title),
      spotBar,
      lensBar),
    h('div',{class:'lu-board-meta'},
      h('b',null,`${matrix.cols.length} 列 · ${matrix.seriesCount} 系列`),
      h('span',null,`${matrix.memberCount} 款型号`+(hiddenCount?` · ${hiddenCount} 款不在当前范围`:'')))));

  const prefs=luCardPrefs();
  const showBrand=AnyDLineup.cardShowBrand(prefs,{multiBrand:matrix.multiBrand});
  const extraFields=Math.max(0,prefs.fields.length-6);
  const cardW=prefs.wireframe
    ? (prefs.showYoy?258:(extraFields>0?242:224))
    : (prefs.showYoy?224:(extraFields>0?204:188));
  const wfScale=extraFields>=3?0.64:extraFields>=1?0.58:0.54;
  const tbl=h('table',{class:'lu-table',style:`--lu-cols:${matrix.cols.length};--lu-card-w:${cardW}px`});
  const thead=h('thead');
  const priceHead=rows=>h('th',{class:'lu-yhead',rowspan:rows,scope:'col'},h('span',null,'价格档'),h('small',null,'均价 · 大盘权重'));
  if(matrix.superGroups.length){
    const tr0=h('tr',{class:'lu-tr-super'},priceHead('2'));
    matrix.superGroups.forEach(g=>{
      const cls=g.label==='自由式'?'lu-sg-fs':g.label==='嵌入式'?'lu-sg-bi':'lu-sg-ot';
      tr0.append(h('th',{class:'lu-sg '+cls,colspan:String(g.span)},g.label||'其他'));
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
  matrix.cols.forEach(c=>{
    const covPct=Math.max(0,Math.min(100,c.coverageU*100));
    const th=h('th',{
      class:'lu-colhd draggable',
      scope:'col',
      draggable:'true',
      'data-col-key':c.key,
      title:'按住拖动可交换列位置',
    },
      h('div',{class:'lu-col-name'},h('span',{class:'lu-col-grip','aria-hidden':'true'},'⋮⋮'),h('span',null,c.label)),
      h('div',{class:'lu-col-stat'},`${nf0.format(Math.round(c.totalU))} 台 · ${covPct.toFixed(1)}%`),
      h('div',{class:'lu-col-bar',title:`展出系列占该列销量 ${covPct.toFixed(1)}%`},h('i',{style:`width:${covPct.toFixed(1)}%`})));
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
      lu.colOrder[lu.axisMode]=luReorderPkIds(colKeys,from,c.key,side);
      saveLineups();
      renderLineupTab();
    };
    tr1.append(th);
  });
  thead.append(tr1);
  tbl.append(thead);

  const tbody=h('tbody');
  const normalizedBandLabel=text=>text.replace(/[€\s,]/g,'').replace(/–/g,'-');
  matrix.rows.forEach(row=>{
    const tr=h('tr',row.isEmpty?{class:'lu-row-empty'}:null);
    const range=luBandLabel(row.band);
    const customLabel=normalizedBandLabel(row.band.label)!==normalizedBandLabel(range)?row.band.label:null;
    let wtNode=null, bandTip='';
    if(matrix.totalScopeU>0&&row.bandMktU!=null){
      const bPct=(row.bandShareU||0)*100;
      const isKey=bPct>=15;
      const relPct=matrix.maxBandShareU>0?Math.max(0,Math.min(100,(row.bandShareU||0)/matrix.maxBandShareU*100)):0;
      const hasFocus=!!(matrix.focusLabel&&row.bandMktU>0&&row.bandFocusShareU!=null);
      const fPct=hasFocus?row.bandFocusShareU*100:0;
      const isZeroKey=hasFocus&&row.bandFocusU===0&&(row.bandShareU||0)>=0.08;
      bandTip=`价格档 ${range}：全范围大盘 ${nf0.format(Math.round(row.bandMktU))} 台（占全盘 ${bPct.toFixed(1)}%）`
        +(hasFocus?`\n${matrix.focusLabel} 在该档销量 ${nf0.format(Math.round(row.bandFocusU))} 台（该档份额 ${fPct.toFixed(1)}%）`:'');
      wtNode=h('div',{class:'lu-band-wt'},
        h('div',{class:'lu-band-stat'+(isKey?' key':'')},row.bandMktU>0?`大盘 ${bPct.toFixed(1)}% · ${AnyDLineup.formatUnitsShort(row.bandMktU)}`:'大盘 0'),
        hasFocus?h('div',{class:'lu-band-focus'+(isZeroKey?' zero':'')},`${matrix.focusLabel} ${fPct.toFixed(1)}%`):null,
        h('div',{class:'lu-band-bar'},
          relPct>0?h('span',{class:'lu-band-bar-m'+(isKey?' key':''),style:`width:${Math.max(3,relPct).toFixed(1)}%`},
            hasFocus&&fPct>0?h('i',{class:'lu-band-bar-f',style:`width:${Math.max(4,Math.min(100,fPct)).toFixed(1)}%`}):null):null));
    }
    tr.append(h('th',{class:'lu-band',scope:'row',title:bandTip||null},range,customLabel?h('small',null,customLabel):null,wtNode));
    row.cells.forEach(cell=>{
      const oppOn=prefs.showOppGaps&&!cell.cards.length&&cell.mktU>0;
      const td=h('td',{class:'lu-cell'+(oppOn?' opp':'')});
      if(cell.cards.length){
        const wrap=h('div',{class:'lu-cell-cards'+(cell.cards.length>=2?' multi':'')});
        cell.cards.forEach(card=>{
          const clr=luBrandColor(card.brand);
          const sel=LINEUP_SEL.has(card.id);
          const isFocus=!!(prefs.focusHighlight&&matrix.multiBrand&&card.isFocus);
          const spotMatch=cardSpotMatch(card);
          const cb=h('input',{type:'checkbox',class:'lu-cb',checked:sel,title:'勾选合并系列或定向 PK','aria-label':`选择 ${card.displayName}`});
          cb.onclick=e=>{ e.stopPropagation(); if(cb.checked) LINEUP_SEL.add(card.id); else LINEUP_SEL.delete(card.id); renderLineupTab(); };

          const acts=h('span',{class:'lu-cacts'},
            h('button',{class:'lu-cbtn',title:'重命名',onclick:e=>{ e.stopPropagation(); luRenameItem(card); }},'✎'),
            card.members.length>1?h('button',{class:'lu-cbtn',title:'拆分单机',onclick:e=>{ e.stopPropagation(); luUnmergeItem(card.id); }},'⤢'):null,
            h('button',{class:'lu-cbtn del',title:'移出',onclick:e=>{ e.stopPropagation(); luRemoveItem(card.id); }},'×'));

          const lines=AnyDLineup.buildCardLines(card,prefs);
          const isBi=String(card.fb||'').toUpperCase()==='BI'||!!(card.wireframe&&card.wireframe.builtIn);
          const wfNode=card.image
            ?h('div',{class:'lu-wf-wrap img'},h('img',{src:card.image,alt:card.displayName}))
            :(prefs.wireframe?h('div',{class:'lu-wf-wrap'+(prefs.wfTrueScale?' is-scaled':''),html:luWireframeSvgHtml(card.wireframe||AnyDLineup.buildWireframeSpec(card),wfScale,!!prefs.wfTrueScale)}):null);
          const infoNodes=lines.map(ln=>{
            if(ln.id==='model'){
              return h('button',{type:'button',class:'lu-model',onclick:e=>{e.stopPropagation();openLineupCardModal(card,mr,lu);}},ln.text);
            }
            return h('div',{class:`lu-line tone-${ln.tone}`+(ln.bold?' b':'')+(ln.small?' sm':'')},
              ln.text,
              ln.delta?h('span',{class:'lu-dlt '+(ln.deltaDir||'flat')},` (${ln.delta})`):null);
          });

          const el=h('article',{
            class:'lu-card'+(sel?' on':'')+(card.badge?' leader':'')+(isFocus?' is-focus':'')+(spotMatch?(hasSpotFilter?' spot-hit':''):' dim')+(showBrand||isBi?'':' no-brand'),
            style:`--lu-brand:${clr}`,
            title:`${card.brand} ${card.displayName}${card.members.length>1?'\n成员：'+card.members.join(', '):''}`,
          },
            h('div',{class:'lu-card-top'+(showBrand||isBi?'':' compact')},
              showBrand?h('span',{class:'lu-brand'},h('i',{class:'lu-sdot','aria-hidden':'true'}),card.brand||'—'):null,
              isBi?h('span',{class:'lu-bi-pill',title:'嵌入式（Built-in）'},'BI'):null,
              h('span',{class:'lu-card-tools'},acts,cb)),
            h('div',{class:'lu-card-body'},
              wfNode,
              h('div',{class:'lu-card-info'},...infoNodes)),
            card.badge?h('span',{class:'lu-badge'+(card.badge==='量额双首'?' dual':'')},card.badge):null);

          el.onclick=()=>openLineupCardModal(card,mr,lu);
          wrap.append(el);
        });
        td.append(wrap);
      }else if(oppOn){
        td.append(h('div',{class:'lu-opp-gap',title:`当前范围该价格档全市场销量 ${nf0.format(Math.round(cell.mktU))} 台`},
          h('b',null,'机会带'),
          h('span',null,`大盘 ${AnyDLineup.formatUnitsShort(cell.mktU)}`)));
      }
      tr.append(td);
    });
    tbody.append(tr);
  });
  tbl.append(tbody);

  const scrollWrap=h('div',{class:'lu-scroll'},tbl);
  scrollWrap.onscroll=()=>{ LINEUP_MX_SCROLL_X=scrollWrap.scrollLeft||0; };
  board.append(scrollWrap);
  host.append(board);
  if(LINEUP_MX_SCROLL_X) requestAnimationFrame(()=>{ scrollWrap.scrollLeft=LINEUP_MX_SCROLL_X; });

  // 动态悬浮操作栏：仅在勾选卡片时优雅浮现，平时零噪音
  if(LINEUP_SEL.size){
    const n=LINEUP_SEL.size;
    host.append(h('div',{class:'lu-dock',role:'toolbar','aria-label':'已选卡片操作'},
      h('span',{class:'lu-dock-cnt'},`已选 ${n}`),
      h('button',{class:'btn sm'+(n>=2?' primary':''),disabled:n<2,onclick:luMergeSelected},'🔗 合并系列'),
      h('button',{class:'btn sm',disabled:n<2,onclick:()=>{ LINEUP_VIEW='pk'; renderLineupTab(); }},'⚖ 仅 PK 所选'),
      h('button',{class:'btn sm danger-ghost',onclick:luRemoveSelected},'移除'),
      h('button',{class:'lu-dock-x',title:'取消勾选',onclick:()=>{ LINEUP_SEL.clear(); renderLineupTab(); }},'×')));
  }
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
  let cards=selCards.length>=2?selCards:matrix.cards.slice().sort((a,b)=>(b.u||0)-(a.u||0)).slice(0,8);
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

  const diffBtn=h('button',{type:'button',class:'btn sm lu-pill-tog'+(LINEUP_PK_DIFF?' on':''),onclick:()=>{ LINEUP_PK_DIFF=!LINEUP_PK_DIFF; renderLineupTab(); }},'仅看差异');
  const clearSel=selCards.length>=2?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ LINEUP_SEL.clear(); LINEUP_PK_ORDER=[]; renderLineupTab(); }},`已限定 ${cards.length} 款 ×`):null;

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
  const thRow=h('tr',null,h('th',{class:'lu-pk-k'},h('div',{class:'lu-pk-k-bar'},diffBtn,clearSel)));
  cards.forEach(c=>{
    const isRef=c===refCard;
    const clr=luBrandColor(c.brand);
    const refCtrl=isRef
      ?h('span',{class:'lu-ref-tag'},'基准')
      :h('button',{type:'button',class:'lu-set-ref',title:'设为价差对比基准机',onclick:e=>{ e.stopPropagation(); LINEUP_PK_REF=c.id; renderLineupTab(); }},'设为基准');
    const th=h('th',{
      class:'lu-pk-col draggable'+(isRef?' ref':''),
      draggable:'true',
      'data-pk-id':c.id,
      style:`--lu-brand:${clr}`,
      title:'按住拖动可调整列顺序，放到想对比的型号旁边',
    },
      h('div',{class:'lu-pk-hd-top'},
        h('span',{class:'lu-pk-hd-l'},h('span',{class:'lu-pk-grip','aria-hidden':'true'},'⋮⋮'),h('span',{class:'lu-brand'},c.brand)),
        refCtrl),
      h('div',{class:'lu-pk-hd-name'},c.displayName),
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

/* ---------- 全屏演示开关 ---------- */
function setLineupPresent(on){
  LINEUP_PRESENT=!!on;
  document.body.classList.toggle('lu-present',LINEUP_PRESENT);
  const el=$('#lineupView'); if(el) el.classList.toggle('present',LINEUP_PRESENT);
  if(LINEUP_PRESENT&&LINEUP_PK_CHART&&!LINEUP_PK_CHART.isDisposed()) setTimeout(()=>LINEUP_PK_CHART.resize(),60);
}
window.addEventListener('keydown',e=>{ if(e.key==='Escape'&&LINEUP_PRESENT) setLineupPresent(false); });

/* 对阵专属「市场与日期」弹出浮层：可选跟随分析页，或仅对本对阵独立设置 */
function openLineupScopePop(anchor,lu){
  const p=openPop(anchor,'wide');
  const apply=(keepOpen)=>{
    saveLineups();
    renderLineupTab();
    if(keepOpen) placePop(p,$('#luScopeBtn')||anchor);
  };
  const ensureIndependent=()=>{
    if(lu.market==null) lu.market=CUR_MKT;
    if(lu.period==null) lu.period=clone(STATE.period||{k:'all'});
  };
  const draw=()=>{
    p.innerHTML='';
    const indep=luIsIndependent(lu);
    const modeSw=h('div',{class:'lu-seg lu-pp-seg'},
      h('button',{type:'button',class:'btn sm'+(!indep?' on':''),onclick:()=>{
        lu.market=null; lu.period=null; apply(true); draw();
      }},'同步分析页'),
      h('button',{type:'button',class:'btn sm'+(indep?' on':''),onclick:()=>{
        ensureIndependent(); apply(true); draw();
      }},'本对阵独立'));
    p.append(h('div',{class:'pop-h lu-pp-hd'},h('span',null,'市场与日期'),modeSw));

    const body=h('div',{class:'pop-b lu-sp-body'});
    const effMkt=luEffectiveMarket(lu);
    const effPer=luEffectivePeriod(lu);
    const [lo,hi]=resolvePeriod(effPer);
    const L=lastIdx();

    // 市场选择
    const C=mktCol();
    if(C&&C.labels.length>1){
      const mks=[['ALL','全部市场'],...C.labels.slice().sort(natCmp).map(l=>[l,l])];
      body.append(h('div',{class:'lu-sp-grp'},
        h('span',{class:'lu-sp-lab'},'市场'),
        h('div',{class:'lu-pp-chips'},...mks.map(([v,l])=>h('button',{
          type:'button',
          class:'chipb'+(effMkt===v?' on':''),
          onclick:()=>{ ensureIndependent(); lu.market=v; apply(true); draw(); },
        },l)))));
    }

    // 日期快捷预设 + 精确起止月份
    const presets=[['all','全部'],['mat','近12月'],['ytd','今年'],['lastyear','去年全年'],['l3m','近3月'],['lm','最近1月']];
    const fromSel=h('select',{class:'inp sm',title:'起始月份'});
    const toSel=h('select',{class:'inp sm',title:'结束月份'});
    for(let i=0;i<=L;i++){
      const ym=ymOfA(DS.baseA+i), lb=ymText(ym);
      fromSel.append(h('option',{value:String(ym),selected:i===lo},lb));
      toSel.append(h('option',{value:String(ym),selected:i===hi},lb));
    }
    const applyCustomYM=()=>{
      let a=+fromSel.value, b=+toSel.value;
      if(a>b){ const t=a; a=b; b=t; }
      ensureIndependent();
      lu.period={k:'custom',from:a,to:b};
      apply(true); draw();
    };
    fromSel.onchange=applyCustomYM;
    toSel.onchange=applyCustomYM;

    body.append(h('div',{class:'lu-sp-grp'},
      h('span',{class:'lu-sp-lab'},`日期区间（${hi-lo+1} 个月）`),
      h('div',{class:'lu-pp-chips'},...presets.map(([k,l])=>h('button',{
        type:'button',
        class:'chipb'+(effPer&&effPer.k===k?' on':''),
        onclick:()=>{ ensureIndependent(); lu.period={k}; apply(true); draw(); },
      },l))),
      h('div',{class:'lu-sp-range'},fromSel,h('span',null,'至'),toSel)));

    const foot=h('div',{class:'pop-f lu-pp-foot'},
      h('span',{class:'lu-sp-status'},indep?'仅影响本对阵，不改动分析页':'当前与分析页保持同步'),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'link',onclick:()=>{ closePop(); setTab('explore'); }},'去分析页改其他条件 →'));
    p.append(body,foot);
    placePop(p,anchor);
  };
  draw();
}

/* ---------- 主入口：渲染「对阵」工作区 ---------- */
function renderLineupTab(){
  const root=$('#lineupView'); if(!root) return;
  disposeLineupPkChart();
  root.innerHTML='';
  if(!DS||!DS.cols||!DS.cols.MODEL){
    root.append(h('div',{class:'lu-empty compact'},h('h3',null,'当前数据缺少型号列')));
    return;
  }

  const lu=activeLineup();
  const {mr, matrix, hiddenCount}=luBuildCurrentMatrix(lu);

  // 全屏演示悬浮条
  root.append(h('div',{class:'lu-pres-bar'},
    h('span',{class:'lu-pres-title'},lu.title.trim()||luDefaultTitle(lu)),
    h('span',{class:'sp'}),
    h('button',{class:'btn sm',onclick:()=>exportLineupPptx(lu,matrix,false)},'导出 PPT'),
    h('button',{class:'btn sm primary',onclick:()=>setLineupPresent(false)},'退出全屏')));

  // 主控制栏（精简、无前缀废话、无多余括号数字）
  const presetSel=h('select',{class:'inp sm lu-preset-sel',title:'切换阵容',onchange:e=>{ LINEUP_ACTIVE=e.target.value; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; saveLineups(); renderLineupTab(); }});
  LINEUPS.forEach(x=>presetSel.append(h('option',{value:x.id,selected:x.id===lu.id},x.name)));

  const hasCustomCols=!!(lu.colOrder&&lu.colOrder[lu.axisMode]&&lu.colOrder[lu.axisMode].length);
  const presetBtn=h('button',{class:'btn sm icon-txt',title:'阵容管理',onclick:e=>menu(e.currentTarget,{title:lu.name},[
    {label:'＋ 新建阵容',fn:()=>{ const n=prompt('新阵容名称：','新对阵阵容'); if(!n||!n.trim()) return; const nl=makeDefaultLineup(n.trim()); LINEUPS.push(nl); LINEUP_ACTIVE=nl.id; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; saveLineups(); renderLineupTab(); }},
    {label:'重命名',fn:()=>{ const n=prompt('阵容名称：',lu.name); if(!n||!n.trim()) return; lu.name=n.trim(); saveLineups(); renderLineupTab(); }},
    {label:'复制阵容',fn:()=>{ const cp=clone(lu); cp.id='lu_'+uid(); cp.name=lu.name+'（副本）'; LINEUPS.push(cp); LINEUP_ACTIVE=cp.id; LINEUP_PK_ORDER=[]; saveLineups(); renderLineupTab(); }},
    ...(hasCustomCols?[{label:'↺ 恢复默认列序',fn:()=>{ delete lu.colOrder[lu.axisMode]; saveLineups(); renderLineupTab(); }}]:[]),
    {label:'删除阵容',danger:true,fn:()=>{ if(LINEUPS.length<=1){ lu.items=[]; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; saveLineups(); renderLineupTab(); return; } LINEUPS=LINEUPS.filter(x=>x.id!==lu.id); LINEUP_ACTIVE=LINEUPS[0].id; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; saveLineups(); renderLineupTab(); }},
  ])},'⋯');

  const titleInp=h('input',{class:'inp sm lu-title-inp',placeholder:luDefaultTitle(lu),value:lu.title,title:'演示标题'});
  titleInp.onchange=()=>{ lu.title=titleInp.value.trim(); saveLineups(); renderLineupTab(); };

  // 一键分段横轴胶囊（零下拉点击摩擦）
  const axisSeg=h('div',{class:'lu-seg'},
    ...[['fb_segg','自由/嵌入×大类'],['seg','细分类'],['group','集团'],['brand','品牌']].map(([v,l])=>
      h('button',{type:'button',class:'btn sm'+(lu.axisMode===v?' on':''),onclick:()=>{ if(lu.axisMode===v) return; lu.axisMode=v; saveLineups(); renderLineupTab(); }},l)));

  const priceBtn=h('button',{id:'luPriceBtn',type:'button',class:'btn sm lu-price-btn',title:'自由调整价格步长或分界点',onclick:e=>openLineupPricePop(e.currentTarget,lu,mr,matrix)},luPriceBtnLabel(lu,matrix));
  const curEm=luEmptyRowsMode(lu);
  const emptyTri=luMakeTriSlider(LU_EMPTY_MODES,curEm,v=>{ setLuEmptyRowsMode(lu,v); renderLineupTab(); },'空价位行处理');
  const curPrefs=luCardPrefs();
  const cardPrefsBtn=h('button',{id:'luCardPrefsBtn',type:'button',class:'btn sm lu-cp-btn'+(curPrefs.wireframe?'':' off'),title:'拖拽自定义卡片字段、行序、冰箱线框图与同比变化（Web 与 PPT 同步）',onclick:e=>openLineupCardPrefsPop(e.currentTarget,lu)},luCardBtnLabel(curPrefs));

  const seedBtn=h('button',{class:'btn sm',onclick:e=>menu(e.currentTarget,{title:'自动初选'},[
    {label:'每格 Top 1（量额代表）',fn:()=>luAutoSeed(1,'both')},
    {label:'每格 Top 2（主力 + 补充）',fn:()=>luAutoSeed(2,'both')},
    {label:'每格按销量 Top 1',fn:()=>luAutoSeed(1,'units')},
    {label:'每格按销额 Top 1',fn:()=>luAutoSeed(1,'eur')},
    {label:'清空阵容',danger:true,fn:()=>{ lu.items=[]; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; saveLineups(); renderLineupTab(); }},
  ])},'自动选品 ▾');

  const expBtn=h('button',{id:'luExportBtn',type:'button',class:'btn sm primary',disabled:!matrix.cards.length,title:'PPT 实时分页体检、16:9 预览、防乱版设置与一键导出 PPT / PNG / Excel',onclick:e=>openLineupExportPop(e.currentTarget,lu)},'导出 ▾');

  const viewSw=h('div',{class:'lu-seg'},
    h('button',{type:'button',class:'btn sm'+(LINEUP_VIEW==='matrix'?' on':''),onclick:()=>{ LINEUP_VIEW='matrix'; renderLineupTab(); }},'▦ 矩阵'),
    h('button',{type:'button',class:'btn sm'+(LINEUP_VIEW==='pk'?' on':''),onclick:()=>{ LINEUP_VIEW='pk'; renderLineupTab(); }},'⚖ 参数 PK'));

  const indep=luIsIndependent(lu);
  const scopeStr=luScopeText(lu);
  const scopeBtn=h('button',{
    id:'luScopeBtn', type:'button',
    class:'lu-scope-chip'+(indep?' independent':''),
    title:indep?'本对阵独立市场/日期（点击调整或恢复同步分析页）':'当前同步分析页市场/日期（点击可独立设置）',
    onclick:e=>openLineupScopePop(e.currentTarget,lu),
  },(indep?'📌 ':'🔗 ')+(scopeStr.slice(0,38)+(scopeStr.length>38?'…':''))+' ▾');

  const toolbar=h('div',{class:'lu-toolbar'},
    h('div',{class:'lu-row'},
      presetSel, presetBtn, titleInp, h('span',{class:'sp'}), viewSw,
      h('button',{class:'btn sm',title:'全屏演示（Esc 退出）',disabled:!matrix.cards.length,onclick:()=>setLineupPresent(true)},uiIcEl('present',14),'演示'),
      expBtn),
    h('div',{class:'lu-row lu-row-sub'},
      LINEUP_VIEW==='matrix'?axisSeg:null,
      LINEUP_VIEW==='matrix'?priceBtn:null,
      LINEUP_VIEW==='matrix'?emptyTri:null,
      LINEUP_VIEW==='matrix'?cardPrefsBtn:null,
      seedBtn,
      h('button',{class:'btn sm',onclick:openLineupPicker},'＋ 添加型号'),
      h('span',{class:'sp'}),
      scopeBtn));

  const stage=h('div',{class:'lu-stage'});
  root.append(toolbar, stage);

  if(LINEUP_VIEW==='pk') renderLineupPK(stage,lu,mr,matrix);
  else renderLineupMatrix(stage,lu,mr,matrix,hiddenCount);
}

/* ============================== 智小能联动：对阵指令（buildLineup / listLineups / exportLineup） ============================== */
function luFindByName(q){
  const s=String(q||'').trim();
  if(!s) return activeLineup();
  const hit=LINEUPS.find(x=>x.id===s||x.name===s)||LINEUPS.find(x=>x.name.includes(s));
  if(!hit) throw new Error(`找不到对阵阵容「${s}」，现有：${LINEUPS.map(x=>x.name).join('、')||'无'}`);
  return hit;
}
ACTIONS.listLineups=()=>({
  lineups:LINEUPS.map(x=>({id:x.id,name:x.name,title:x.title,axisMode:x.axisMode,ladder:x.ladder,seriesCount:x.items.length,updatedAt:x.updatedAt})),
  active:LINEUP_ACTIVE,
});
ACTIONS.buildLineup=async c=>{
  if(!DS||!DS.cols||!DS.cols.MODEL) throw new Error('当前数据缺少型号（MODEL）列，无法生成对阵图');
  // 1. 按需应用筛选口径（market / period / scope / groups / brands / focus）
  const filters=[];
  if(Array.isArray(c.scope)) c.scope.forEach(f=>filters.push(Object.assign({},f,{scope:'both'})));
  if(Array.isArray(c.groups)&&c.groups.length) filters.push({field:F('GROUPF')?'GROUPF':'GROUP',values:c.groups.map(String),scope:'both'});
  if(Array.isArray(c.brands)&&c.brands.length) filters.push({field:'BRAND',values:c.brands.map(String),scope:'both'});
  if(c.focus&&c.focus.field&&c.focus.value) filters.push({field:c.focus.field,values:[String(c.focus.value)],scope:'num'});
  const sp={};
  if(c.market) sp.market=c.market;
  if(c.period) sp.period=c.period;
  if(filters.length) sp.filters=filters;
  if(Object.keys(sp).length) applyView(sp);
  if(c.focus&&c.focus.value) STATE.hl=String(c.focus.value);

  // 2. 新建或覆盖同名阵容
  const axisMode=['fb_segg','seg','group','brand'].includes(c.axisMode)?c.axisMode:(Array.isArray(c.brands)&&c.brands.length?'brand':Array.isArray(c.groups)&&c.groups.length?'group':'fb_segg');
  let priceCfg;
  if(Array.isArray(c.priceEdges)&&c.priceEdges.length) priceCfg={mode:'custom',edges:AnyDLineup.parsePriceEdges(c.priceEdges)};
  else if(c.priceStep!=null&&Number.isFinite(+c.priceStep)&&+c.priceStep>=10) priceCfg={mode:'step',step:+c.priceStep,min:c.priceMin??null,max:c.priceMax??null};
  else if(['standard','entry','ruleset'].includes(c.ladder)) priceCfg={mode:c.ladder};
  else priceCfg={mode:'step',step:100,min:null,max:null};
  const name=String(c.name||c.title||`${marketText()}产品对阵`).trim();
  let lu=LINEUPS.find(x=>x.name===name);
  if(!lu){ lu=makeDefaultLineup(name); LINEUPS.push(lu); }
  lu.title=String(c.title||name).trim();
  lu.axisMode=axisMode;
  lu.priceConfig=normPriceConfig(priceCfg);
  lu.ladder=lu.priceConfig.mode;
  lu.hideEmptyRows=c.hideEmptyRows!==false;
  lu.emptyRowsMode=['trim','hide','all'].includes(c.emptyRowsMode)?c.emptyRowsMode:(c.hideEmptyRows===false?'all':'trim');
  LINEUP_ACTIVE=lu.id;
  LINEUP_SEL.clear();

  // 3. 选型：显式 series / models 或自动每格 Top K
  const mr=modelRank(Object.assign({},STATE,{measure:'units'}),[]);
  if(!mr||!mr.rows.length) throw new Error(`当前筛选范围（${luScopeText()}）内没有符合条件的型号`);
  if(Array.isArray(c.series)&&c.series.length){
    lu.items=c.series.filter(s=>s&&Array.isArray(s.members)&&s.members.length).map(s=>({id:'it_'+uid(),members:s.members.map(String),name:String(s.name||'')}));
  }else if(Array.isArray(c.models)&&c.models.length){
    lu.items=[...new Set(c.models.map(String))].map(m=>({id:'it_'+uid(),members:[m],name:''}));
  }else{
    const picked=AnyDLineup.autoPickTopPerCell(mr.rows,{
      axisMode:lu.axisMode, ladder:lu.ladder, priceConfig:lu.priceConfig, rulesetBands:RULESET&&RULESET.priceBands,
      perCell:Math.max(1,Math.min(3,Number(c.perCell)||1)),
      rankBy:['units','eur','both'].includes(c.rankBy)?c.rankBy:'both',
      focusValue:STATE.hl||'',
    });
    lu.items=picked.map(p=>({id:'it_'+uid(),members:p.members,name:''}));
  }
  saveLineups();

  const {matrix}=luBuildCurrentMatrix(lu);
  const overridePrefs=c.cardPrefs||c.cardPreset?AnyDLineup.normCardPrefs(c.cardPrefs||c.cardPreset):null;
  const overrideEm=['trim','hide','all'].includes(c.emptyRowsMode)?c.emptyRowsMode:luEmptyRowsMode(lu);
  const pptPlan=window.AnyDPPT&&AnyDPPT.planLineupSlides?AnyDPPT.planLineupSlides(matrix,{title:lu.title,cardPrefs:overridePrefs||luCardPrefs(),emptyRowsMode:overrideEm}):null;
  const files=[];
  const formats=Array.isArray(c.formats)?c.formats:(c.export===true?['pptx']:[]);
  if(formats.includes('pptx')){ const p=await exportLineupPptx(lu,matrix,!!c.includePk,overridePrefs,overrideEm); if(p) files.push(p); }
  if(formats.includes('png')){ const p=await exportLineupPng(lu,matrix,false); if(p) files.push(p); }
  if(formats.includes('xlsx')){ const p=await exportLineupExcel(lu,matrix); if(p) files.push(p); }
  if(c.show!==false) setTab('lineup'); else if(!$('#lineupView')?.hidden) renderLineupTab();
  bridgeSyncInfo();
  return {
    lineupId:lu.id, name:lu.name, title:lu.title, axisMode:lu.axisMode, ladder:lu.ladder, emptyRowsMode:overrideEm,
    scope:luScopeText(), cols:matrix.cols.map(col=>({label:col.label,superGroup:col.superGroup,totalU:Math.round(col.totalU),coveragePct:+(col.coverageU*100).toFixed(1),series:col.cards.length})),
    seriesCount:matrix.seriesCount, memberCount:matrix.memberCount,
    pptPlan:pptPlan?{totalPages:pptPlan.totalPages,overflowCards:pptPlan.overflowCards,hiddenWfCards:pptPlan.hiddenWfCards}:null,
    topSeries:matrix.cards.slice().sort((a,b)=>(b.u||0)-(a.u||0)).slice(0,12).map(x=>({brand:x.brand,name:x.displayName,asp:Math.round(x.asp||0),units:Math.round(x.u||0),vol:x.vol,eec:x.eec,badge:x.badge})),
    files,
  };
};
ACTIONS.exportLineup=async c=>{
  const lu=luFindByName(c.name);
  const {matrix}=luBuildCurrentMatrix(lu);
  if(!matrix||!matrix.cards.length) throw new Error(`对阵阵容「${lu.name}」在当前筛选范围下没有数据可导出`);
  const overridePrefs=c.cardPrefs||c.cardPreset?AnyDLineup.normCardPrefs(c.cardPrefs||c.cardPreset):null;
  const overrideEm=['trim','hide','all'].includes(c.emptyRowsMode)?c.emptyRowsMode:null;
  const formats=Array.isArray(c.formats)&&c.formats.length?c.formats:['pptx'];
  const files=[];
  if(formats.includes('pptx')){ const p=await exportLineupPptx(lu,matrix,!!c.includePk,overridePrefs,overrideEm); if(p) files.push(p); }
  if(formats.includes('png')){ const p=await exportLineupPng(lu,matrix,false); if(p) files.push(p); }
  if(formats.includes('xlsx')){ const p=await exportLineupExcel(lu,matrix); if(p) files.push(p); }
  return {name:lu.name,title:lu.title||lu.name,seriesCount:matrix.seriesCount,files};
};
/* ===== END 08-lineup.js ===== */
