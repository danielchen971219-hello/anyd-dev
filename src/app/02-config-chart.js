/* ===== BEGIN 02-config-chart.js ===== */
/* AnyD 应用模块 · 02-config-chart.js — 主渲染管线、B 句式 / C 拖拽配置、口径条、KPI、同时看与图表增强 */
/* ============================== 渲染主流程 ============================== */
/* 页面在后台时浏览器暂停 requestAnimationFrame，改用微任务，保证智小能任务在后台也能出结果 */
function schedule(){ if(renderQueued) return; renderQueued=true; const run=()=>{ if(!renderQueued) return; renderQueued=false; render(); }; if(document.hidden) Promise.resolve().then(run); else requestAnimationFrame(run); }
/* 探索历史栈（支持 ↶ 撤销 / ↷ 重做 / Cmd+Z） */
const EXPLORE_HIST=[]; let EXPLORE_HIST_I=-1, EXPLORE_HIST_LOCK=false;
function pushExploreHist(){
  if(EXPLORE_HIST_LOCK||BRIDGE.instant||(WEB&&WEB.restoring)) return;
  const snap={st:clone(STATE),mkt:CUR_MKT}, sig=JSON.stringify(snap);
  if(EXPLORE_HIST_I>=0&&EXPLORE_HIST[EXPLORE_HIST_I]&&EXPLORE_HIST[EXPLORE_HIST_I].sig===sig) return;
  EXPLORE_HIST.splice(EXPLORE_HIST_I+1);
  EXPLORE_HIST.push({sig,snap});
  if(EXPLORE_HIST.length>25) EXPLORE_HIST.shift();
  EXPLORE_HIST_I=EXPLORE_HIST.length-1;
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
}
function applyExploreHistAt(idx){
  if(idx<0||idx>=EXPLORE_HIST.length) return;
  EXPLORE_HIST_I=idx;
  const {snap}=EXPLORE_HIST[idx];
  EXPLORE_HIST_LOCK=true;
  try{
    if(snap.mkt!==CUR_MKT){ CUR_MKT=snap.mkt||'ALL'; ls.set('market',CUR_MKT); RANKS.clear(); }
    STATE=normCfg(clone(snap.st));
    render();
  }finally{ EXPLORE_HIST_LOCK=false; if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar(); }
}
function exploreUndo(){ if(EXPLORE_HIST_I>0) applyExploreHistAt(EXPLORE_HIST_I-1); }
function exploreRedo(){ if(EXPLORE_HIST_I<EXPLORE_HIST.length-1) applyExploreHistAt(EXPLORE_HIST_I+1); }
function exploreReset(){ STATE=normCfg(clone(DEFAULT)); ACTIVE_ITEM=null; schedule(); toast('已恢复默认分析视图'); }
function syncExplorePane(){
  const el=$('#explore'); if(!el) return;
  el.dataset.paneCollapsed=String(ls.get('explorePaneCollapsed',false)===true);
}
function toggleExplorePane(){
  const next=!(ls.get('explorePaneCollapsed',false)===true);
  ls.set('explorePaneCollapsed',next);
  syncExplorePane();
  renderChartTypes();
  setTimeout(()=>{ chart&&chart.resize(); },45);
}
let EXPLORE_SAVE_T=null;
function render(){
  if(!DS) return;
  STATE=normCfg(STATE);
  pushExploreHist();
  let res;
  try{ res=enrich(compute(STATE),{spark:true}); }catch(e){ console.error(e); toast('计算出错：'+e.message); return; }
  lastRes=res;
  renderConfig(); renderScope(res); renderKpis(); renderChart(res); renderChartFacts(res); renderBottom(res); renderSaveBtn();
  if(!PANE_LOCK) renderPane();
  clearTimeout(EXPLORE_SAVE_T);
  const saveCfg=clone(STATE);
  EXPLORE_SAVE_T=setTimeout(()=>{ try{ history.replaceState(null,'','#v='+encodeState(saveCfg)); }catch(e){} ls.set('last',saveCfg); },180);
  bridgeOnRender();
}
const fieldName=k=>F(k)?F(k).sl:k;
function rangeText(f){
  const u=UNITS_OF[f.key]||'', fd=F(f.key), v=x=>fd&&fd.pct?String(+(x*100).toPrecision(12))+'%':String(x)+(u&&u!=='€'?u:'');
  const pre=u==='€'?'€':'';
  const dm=numDomain(f.key);
  if(!dm.count)return f.min!=null||f.max!=null?'已保存区间 · 当前无有效数值':'无有效数值';
  return `${pre}${v(f.min??dm.lo)} – ${pre}${v(f.max??dm.hi)}`+(f.min==null&&f.max==null?' · 全部数据':'');
}
function filterText(f,max){
  max=max||2;
  if(f.type==='range') return `${fieldName(f.key)} ${rangeText(f)}`;
  const vs=f.values.length>max?f.values.slice(0,max).join('、')+` 等${f.values.length}项`:f.values.join('、');
  return `${fieldName(f.key)}${f.exclude?'≠':'='}${vs}`;
}
const activeOf=scope=>STATE.filters.filter(f=>filterActive(f)&&(scope==='num'?f.scope==='num':f.scope!=='num'));
function marketText(){ const C=mktCol(); if(CUR_MKT!=='ALL') return CUR_MKT; if(!C) return '全部'; return C.labels.length>1?'全部市场':C.labels[0]; }

/* ---------- 配置区：B 句式 / C 货架 ---------- */
function measureLabel(){ return measure(STATE.measure).label; }
function showOpts(){
  const Xs=STATE.x?fieldName(STATE.x):'', Ss=STATE.s?fieldName(STATE.s):'', M=measure(STATE.measure), ok=M.share, dis=ok?null:'该指标不能算份额';
  const o=[{v:'value',l:'数值',d:`直接看「${M.label}」本身`}];
  o.push({v:'pct_total',l:'份额',d:'每一项 ÷ 统计范围总量（统计范围 = 右侧第一栏的条件）',dis});
  if(STATE.x) o.push(STATE.s?{v:'pct_x',l:`每个${Xs}内的构成`,d:`每个${Xs}内部，各${Ss}各占多少（每组合计 100%）`,dis}
                            :{v:'pct_x',l:`在每个${Xs}里的份额`,d:`关注对象 ÷ 该${Xs}的总量。例：Haier 在每个${Xs}里的份额`,dis});
  if(STATE.s) o.push({v:'pct_s',l:`每个${Ss}内的分布`,d:`每个${Ss}的总量分摊到各${Xs}（每个${Ss}合计 100%）`,dis});
  return o;
}
function showLabel(){ const M=measure(STATE.measure); const v=M.share?STATE.show:'value'; const o=showOpts().find(x=>x.v===v); return o?o.l:'数值'; }
function tok(label,onClick,o){
  o=o||{};
  const b=h('button',{class:'tok'+(o.empty?' blank':'')+(o.cls?' '+o.cls:''),title:o.title||null,onclick:e=>onClick(e.currentTarget)},h('span',{class:'lab'},label),h('span',{class:'cv'},'▾'));
  return b;
}
function exploreHistBar(){
  return h('span',{class:'hist-acts'},
    h('button',{type:'button',class:'btn sm ghost',title:'恢复默认分析视图','aria-label':'恢复默认分析视图',onclick:exploreReset},uiIcEl('reset',14)));
}
function exploreRecipesBar(){
  if(!DS) return null;
  const hasGeo=!!(window.AnyDGeo&&DS.cols.COUNTRY&&DS.cols.COUNTRY.labels.some(l=>AnyDGeo.resolveCountry(l)));
  const gKey=F('GROUPF')?'GROUPF':(F('GROUP')?'GROUP':'BRAND');
  const pbKey=F('PB')?'PB':(F('PBAND')?'PBAND':(F('ASP')?'ASP':null));
  const hasFeat=['NOFROST','INVERTER','DISPLAY','ZERO','SMART','WATER','ICE'].filter(k=>DS.cols[k]).length>=2;
  const list=[
    hasGeo&&{id:'rec_map',ic:'globe',label:'各国地图',tip:'按国家轮廓色阶直观对比各国份额',mkt:'ALL',patch:{measure:'units',show:'pct_total',x:'COUNTRY',s:null,chart:'map',compare:'none',extras:[],overlay:'none'}},
    F(gKey)&&{id:'rec_grp',ic:'trophy',label:'集团份额+同比',tip:'各集团销量份额，旁边并列份额同比变化与均价',patch:{measure:'units',show:'pct_total',x:gKey,s:null,chart:'auto',compare:'none',extras:DS.span>=13?(DS.cols.EUR?['sharechg','asp']:['sharechg']):(DS.cols.EUR?['asp']:[]),overlay:DS.span>=13?'sharechg':(DS.cols.EUR?'asp':'none')}},
    DS.span>=4&&{id:'rec_ctl',ic:'trend',label:'月度异常控制',tip:'均值中线 + ±2σ 异常波动警戒带',patch:{measure:'units',show:'value',x:'T_M',s:null,chart:'control',compare:'none',period:{k:'all'},extras:[],overlay:'none'}},
    hasFeat&&{id:'rec_up',ic:'grid',label:'配置交集 UpSet',tip:'核心卖点组合交集覆盖多少销量',patch:{measure:'units',show:'value',x:null,s:null,chart:'upset',compare:'none',extras:[],overlay:'none'}},
    DS.cols.MODEL&&DS.cols.EUR&&F(gKey)&&{id:'rec_den',ic:'wave',label:'价格带密度',tip:'单轴叠加主要集团平滑均价密度曲线',patch:{measure:'units',show:'value',x:gKey,s:null,chart:'density',compare:'none',extras:[],overlay:'none'}},
    F('SEGG')&&pbKey&&{id:'rec_bm',ic:'target',label:'大类×价位气泡',tip:'实心圆=额占比、虚线圈=量占比',patch:{measure:'units',show:'pct_total',x:'SEGG',s:pbKey,chart:'bmatrix',sort:'asp',compare:'none',extras:[],overlay:'none'}},
    F(gKey)&&{id:'rec_pc',ic:'flow',label:'多级流向',tip:'3 层平行类别流向分析',patch:{measure:'units',show:'value',x:gKey,s:null,chart:'parcats',compare:'none',extras:[],overlay:'none'}},
  ].filter(Boolean);
  if(!list.length) return null;
  return h('div',{class:'recipes',role:'region','aria-label':'高频分析速选'},
    h('span',{class:'recipes-lbl'},'速选'),
    ...list.map(r=>h('button',{type:'button',class:'recipe-chip'+(STATE.chart===r.patch.chart&&STATE.x===r.patch.x?' on':''),title:r.tip,onclick:()=>{
      if(r.mkt&&CUR_MKT!==r.mkt){ CUR_MKT=r.mkt; ls.set('market',CUR_MKT); RANKS.clear(); }
      STATE=normCfg(Object.assign(clone(STATE),{pick:{x:[],s:[]}},clone(r.patch)));
      ACTIVE_ITEM=null;
      schedule();
    }},uiIcEl(r.ic,13),r.label)));
}
function renderConfig(){
  const box=$('#config'); box.innerHTML='';
  if(LAYOUT==='C'){ renderShelves(box); renderLib(); const rec=exploreRecipesBar(); if(rec) box.append(rec); return; }
  const w=t=>h('span',{class:'w'},t);
  const s=h('div',{class:'sentence'});
  s.append(w('看'),tok(measureLabel(),pickMeasure,{title:measDesc(STATE.measure)}),w('的'),tok(showLabel(),pickShow),
    w('，按'),tok(STATE.x?F(STATE.x).l:'＋ 选分组',a=>pickField(a,{title:'分组（横轴 / 表格行）',allowNone:true,noneText:'不分组（只看合计）',current:STATE.x,onPick:k=>setX(k)}),{empty:!STATE.x,title:TIPS.x}));
  const swap=h('button',{class:'swap',title:'分组 ⇄ 分色 互换',onclick:swapXS},'⇄');
  if(STATE.s){
    s.append(w('×'),tok(F(STATE.s).l,a=>pickField(a,{title:'组内区分（不同颜色 / 表格列）',allowNone:true,noneText:'不区分',current:STATE.s,onPick:k=>setS(k)}),{title:TIPS.sB}),
      h('button',{class:'tok-x',title:'去掉组内区分',onclick:()=>setS(null)},'×'),swap);
  }else s.append(tok('＋ 分色',a=>pickField(a,{title:'组内区分（不同颜色 / 表格列）',current:null,exclude:[STATE.x],onPick:k=>setS(k)}),{empty:true,title:TIPS.sB}));
  s.append(w('·'),tok(seeLabel(),pickSee,{title:TIPS.see,cls:'see-tok'}),h('span',{class:'sp'}),exploreHistBar());
  box.append(s);
  const rec=exploreRecipesBar(); if(rec) box.append(rec);
}
/* 句式版：把当前选择翻成大白话（图长什么样 + 数代表什么 + 拿当前数据举个例子） */
const MORE={units:'卖得越多',eur:'销售额越大',asp:'均价越高',models:'型号越多',brands:'品牌越多',upm:'单型号销量越高'};
function more(M){ return MORE[M.id]||`${String(M.label).replace(/（.*）$/,'')}越大`; }
/* 句式版：一句话说清这张图（图形 = 什么，颜色 = 什么；数代表什么。例：……） */
function plainExplain(res){
  const c=res.cfg, M=res.M, show=res.show, type=resolveChart(res), k=M.fmt;
  const nat=key=>fieldName(key).replace(/补全$/,'').replace(/段$/,'');
  const val=(key,l)=>{ const u=UNITS_OF[key]; return F(key).kind==='num'&&u&&l!==OTHER&&l!==EMPTY?(u==='€'?'€'+l:l+' '+u):l; };
  const Xs=c.x?nat(c.x):'', Ss=c.s?nat(c.s):'';
  const nu=activeOf('num').map(f=>filterText(f,3).replace(/补全(?=[=≠])/,'')).join('、');
  const cmp=res.cmp&&res.prev?res.cmp:null, cmpTxt=cmp?`，对比${cmp.base}`:'';
  if(!c.x) return `只看一个总数：${nu?nu+' 的':''}${M.label}合计${cmpTxt}。`;
  const noun={barh:'横条',stackh:'横条',line:'线',area:'线',pie:'扇块',treemap:'方块',heatmap:'格子',table:'行'}[type]||'柱子';
  const up=type==='line'||type==='area'?'越高':noun==='横条'?'越长':'越高';
  // 图形 = 什么，颜色 = 什么
  let t;
  if(type==='heatmap') t=`格子 = ${Xs} × ${Ss}`;
  else if(type==='line'||type==='area') t=c.s?`线 = ${Ss}，横轴 = ${Xs}`:`横轴 = ${Xs}`;
  else t=`${noun} = ${Xs}`+(c.s?`，颜色 = ${Ss}`:'');
  // 数代表什么
  let m;
  if(show==='value') m=type==='heatmap'?`颜色越深 = ${more(M)}`:`${up} = ${more(M)}`;
  else if(show==='pct_total') m='数 = 占全部的比例';
  else if(show==='pct_x') m=c.s?`每根拉满 100%，看${Ss}各占几成`:nu?`数 = ${nu} 在该${Xs}的占比`:'每项都是 100%（加个关注对象才有意义）';
  else m=`数 = 占该${Ss}总量的比例`;
  t+=`；${m}${cmpTxt}。`;
  // 例：拿当前最大的一项
  const xs=res.sel.x.labels, cur=res.cur;
  let a=-1,best=-Infinity; xs.forEach((l,i)=>{ const v=c.s&&show==='pct_x'?cur.rawx[i]:cur.vx[i]; if(l!==OTHER&&Number.isFinite(v)&&v>best){ best=v; a=i; } });
  if(a<0) return t;
  const xl=val(c.x,xs[a]); let b=-1;
  if(c.s){ let bv=-Infinity; res.sel.s.labels.forEach((l,j)=>{ const v=cur.raw[a][j]; if(l!==OTHER&&Number.isFinite(v)&&v>bv){ bv=v; b=j; } }); }
  const sl=b>=0?val(c.s,res.sel.s.labels[b]):null, top=M.additive?'最多':'最高';
  const d=(v,pv)=>!cmp?'':show==='value'?`（${fmt(pv>0?v/pv-1:NaN,'gr')}）`:`（${fmt(v-pv,'pp')}）`;
  let e;
  if(show==='value') e=sl?`${xl} ${fmt(cur.rawx[a],k,true)}，${sl} ${top}`:`${xl} ${fmt(cur.rawx[a],k,true)}${d(cur.vx[a],cmp&&res.prev.vx[a])}`;
  else if(show==='pct_total') e=`${xl} 占 ${fmt(cur.vx[a],'pct')}${d(cur.vx[a],cmp&&res.prev.vx[a])}`;
  else if(sl) e=`${xl} 里 ${sl} 占 ${fmt(cur.v[a][b],'pct')}${d(cur.v[a][b],cmp&&res.prev.v[a][b])}`;
  else e=`${xl} ${fmt(cur.vx[a],'pct')}${d(cur.vx[a],cmp&&res.prev.vx[a])}`;
  return `${t}例：${e}。`;
}
function setX(k){ if(STATE.pick) STATE.pick.x=[]; STATE.x=k||null; if(STATE.s===STATE.x) STATE.s=null; if(!STATE.x&&STATE.show==='pct_x') STATE.show='pct_total'; schedule(); }
function setS(k){ if(STATE.pick) STATE.pick.s=[]; STATE.s=k||null; if(STATE.s&&STATE.s===STATE.x) STATE.x=null; if(!STATE.s&&STATE.show==='pct_s') STATE.show='pct_total'; schedule(); }
function swapXS(){ if(!STATE.s){ toast('先选一个分色字段'); return; } const t=STATE.x; STATE.x=STATE.s; STATE.s=t; if(STATE.pick) STATE.pick={x:STATE.pick.s||[],s:STATE.pick.x||[]}; if(STATE.show==='pct_x') STATE.show='pct_s'; else if(STATE.show==='pct_s') STATE.show='pct_x'; schedule(); }

/* C：货架 */
function shelf(role,key,label,onPick){
  const sh=h('div',{class:'shelf'+(key?' filled':'')}); sh.dataset.role=role;
  if(key){
    const p=h('span',{class:'pill',title:'点击更换'},h('span',{class:'lab'},label));
    p.onclick=e=>{ if(e.target.closest('.tok-x')) return; onPick(p); };
    if(role!=='m') p.append(h('button',{class:'tok-x',title:'移除',onclick:e=>{ e.stopPropagation(); role==='x'?setX(null):setS(null); }},'×'));
    sh.append(p);
  }else sh.append(h('span',{class:'hint'},role==='m'?'拖入指标':'拖入字段，或点击选择'));
  if(!key) sh.onclick=()=>onPick(sh);
  dropTarget(sh,d=>role==='m'?d.kind==='measure':d.kind==='field',d=>{ if(role==='m'){ STATE.measure=d.key; schedule(); } else if(role==='x') setX(d.key); else setS(d.key); });
  return sh;
}
function renderShelves(box){
  const g=h('div',{class:'shelves'});
  const lab=(t,tp)=>h('span',{class:'shelf-l'},t,tp?tipEl(tp):null);
  g.append(lab('指标'),h('div',{class:'shelf-row'},
    shelf('m',STATE.measure,measureLabel(),pickMeasure),lab('显示为'),tok(showLabel(),pickShow),lab('同时看',TIPS.see),tok(seeLabel(),pickSee,{cls:'see-tok'}),h('span',{class:'sp'}),exploreHistBar()));
  g.append(lab('分组 · 横轴 / 行',TIPS.x),h('div',{class:'shelf-row'},
    shelf('x',STATE.x,STATE.x?F(STATE.x).l:'',a=>pickField(a,{title:'分组（横轴 / 表格行）',allowNone:true,noneText:'不分组（只看合计）',current:STATE.x,onPick:k=>setX(k)})),
    h('button',{class:'swap',title:'分组 ⇄ 分色 互换',onclick:swapXS},'⇄'),
    lab('分色 · 图例 / 列',TIPS.s),
    shelf('s',STATE.s,STATE.s?F(STATE.s).l:'',a=>pickField(a,{title:'分色（图例 / 表格列）',allowNone:true,noneText:'不分色',current:STATE.s,exclude:[STATE.x],onPick:k=>setS(k)}))));
  box.append(g);
}
/* C：字段库 */
function renderLib(){
  const lib=$('#lib'); const st=lib.scrollTop; lib.innerHTML='';
  const q=h('input',{class:'inp',placeholder:'搜索字段',value:LIB_Q}); q.oninput=()=>{ LIB_Q=q.value; drawItems(); };
  const list=h('div'); lib.append(q,list);
  const used=new Set([STATE.x,STATE.s,...STATE.filters.map(f=>f.key)]);
  const item=(kind,key,label,desc,tt)=>{
    const it=h('div',{class:'fitem'+(kind==='measure'?' m':'')+((kind==='measure'?STATE.measure===key:used.has(key))?' used':''),draggable:'true',title:desc||label},h('span',{class:'t'},tt),h('span',{class:'l'},label));
    it.ondragstart=e=>{ dragData={kind,key}; e.dataTransfer.setData('text/plain',label); e.dataTransfer.effectAllowed='copy'; it.classList.add('dragging'); $$('.zone').forEach(z=>z.classList.toggle('drop-ok',kind==='field')); };
    it.ondragend=()=>{ dragData=null; it.classList.remove('dragging'); $$('.zone').forEach(z=>z.classList.remove('drop-ok')); };
    it.onclick=()=>{ if(kind==='measure'){ STATE.measure=key; schedule(); } else fieldMenu(it,key); };
    return it;
  };
  function drawItems(){
    list.innerHTML=''; const s=LIB_Q.trim().toLowerCase(), m=f=>!s||f.l.toLowerCase().includes(s)||String(f.desc||'').toLowerCase().includes(s);
    for(const [g,items] of MEAS_UI){
      const ms=items.filter(([id,l])=>id!=='custom'&&measureAvailable(id)&&(!s||l.toLowerCase().includes(s))); if(!ms.length) continue;
      const key='指标·'+g, fold=!s&&LIB_FOLD.has(key);
      list.append(h('h4',{onclick:()=>{ LIB_FOLD.has(key)?LIB_FOLD.delete(key):LIB_FOLD.add(key); drawItems(); }},'指标 · '+g,h('span',null,fold?'▸':'▾')));
      if(!fold) ms.forEach(([id,l])=>list.append(item('measure',id,l,measDesc(id),'∑')));
    }
    for(const g of GROUP_ORDER){
      const fs=[...FIELDS.values()].filter(f=>f.g===g&&!f.mo&&m(f)); if(!fs.length) continue;
      const fold=!s&&LIB_FOLD.has(g);
      const hd=h('h4',{onclick:()=>{ LIB_FOLD.has(g)?LIB_FOLD.delete(g):LIB_FOLD.add(g); drawItems(); }},g,h('span',null,fold?'▸':'▾'));
      list.append(hd); if(!fold) fs.forEach(f=>list.append(item('field',f.k,f.l,f.desc,typeTag(f))));
    }
  }
  drawItems(); lib.scrollTop=st;
}
function fieldMenu(anchor,key){
  const p=openPop(anchor,'menu'), b=h('div',{class:'pop-b',style:'padding-top:8px'});
  const it=(t,fn)=>b.append(h('button',{class:'item',onclick:()=>{ closePop(); fn(); }},t));
  const f=F(key); b.append(h('div',{class:'grp'},f.l+(f.desc?' · '+f.desc:'')));
  it('设为分组（横轴 / 行）',()=>setX(key)); it('设为分色（图例 / 列）',()=>setS(key));
  it('加到统计范围（分母）',()=>addFilterField(key,'both')); it('加到关注对象（分子）',()=>addFilterField(key,'num'));
  p.append(b); placePop(p,anchor);
}
function dropTarget(el,accept,onDrop){
  el.addEventListener('dragover',e=>{ if(!dragData||!accept(dragData)) return; e.preventDefault(); el.classList.add('drag-over'); });
  el.addEventListener('dragleave',e=>{ if(!el.contains(e.relatedTarget)) el.classList.remove('drag-over'); });
  el.addEventListener('drop',e=>{ el.classList.remove('drag-over'); if(!dragData||!accept(dragData)) return; e.preventDefault(); e.stopPropagation(); const d=dragData; dragData=null; $$('.zone').forEach(z=>z.classList.remove('drop-ok')); onDrop(d); });
}

/* ---------- 选择器（弹层） ---------- */
/* 字段选择：右边是完整的一维列表（按分类依次排下来），左边分类只做导航——点一下跳到该段，滚动时高亮当前段 */
let PICK_CAT=null;
function pickField(anchor,o){
  const p=openPop(anchor,'picker');
  p.append(h('div',{class:'pop-h'},o.title||'选择字段'));
  const q=h('input',{class:'inp',placeholder:'搜索全部字段（中文 / 英文）'}); p.append(h('div',{class:'srch'},q));
  const ex=new Set((o.exclude||[]).filter(Boolean));
  const ok=f=>!f.mo&&!ex.has(f.k)&&(!o.filterFn||o.filterFn(f));
  const all=[...FIELDS.values()].filter(ok);
  const cats=GROUP_ORDER.map(g=>[g,all.filter(f=>f.g===g)]).filter(c=>c[1].length);
  const side=h('div',{class:'pk-cats'}), list=h('div',{class:'pk-grid'});
  p.append(h('div',{class:'pk'},list,side));   // 左：字段列表；右：分类导航
  const navBtn={}, secEl={};
  cats.forEach(([g,fs])=>{ navBtn[g]=h('button',{class:'pk-cat',onclick:()=>{ q.value=''; if(list.dataset.mode!=='all') draw(); jump(g,true); }},h('span',null,g),h('em',null,String(fs.length))); side.append(navBtn[g]); });
  const setOn=g=>{ Object.entries(navBtn).forEach(([k,b])=>b.classList.toggle('on',k===g)); PICK_CAT=g; };
  let lockUntil=0;   // 点了分类后，滚动过程中保持高亮点的那一类
  const jump=(g,smooth)=>{ const el=secEl[g]; if(!el) return; lockUntil=Date.now()+900; list.scrollTo({top:el.offsetTop-2,behavior:smooth?'smooth':'auto'}); setOn(g); };
  let first=null;
  const row=f=>{ const b=h('button',{class:'pk-f'+(f.k===o.current?' on':''),title:f.desc||f.l,onclick:()=>{ closePop(); o.onPick(f.k); }},
    h('span',{class:'l'},h('span',{class:'t'},typeTag(f)),f.l),f.desc?h('span',{class:'ds'},f.desc):null); if(!first) first=b; return b; };
  const draw=()=>{
    list.innerHTML=''; first=null; const s=q.value.trim().toLowerCase();
    if(o.allowNone&&!s) list.append(h('button',{class:'pk-f none'+(!o.current?' on':''),onclick:()=>{ closePop(); o.onPick(null); }},h('span',{class:'l'},o.noneText||'无')));
    if(s){
      list.dataset.mode='search'; side.classList.add('dim');
      const sc=f=>{ const l=f.l.toLowerCase(); return l===s?0:l.startsWith(s)?1:l.includes(s)?2:f.k.toLowerCase().includes(s)?3:String(f.desc).toLowerCase().includes(s)?4:9; };
      const hit=all.filter(f=>sc(f)<9).sort((a,b)=>sc(a)-sc(b));
      hit.forEach(f=>list.append(row(f))); if(!hit.length) list.append(h('div',{class:'more'},'没有匹配的字段'));
      return;
    }
    list.dataset.mode='all'; side.classList.remove('dim');
    cats.forEach(([g,fs])=>{ secEl[g]=h('div',{class:'pk-anchor'}); list.append(secEl[g],h('div',{class:'pk-sec'},g)); fs.forEach(f=>list.append(row(f))); });   // 标题吸顶后 offsetTop 会变，跳转和高亮用不吸顶的定位点
  };
  list.onscroll=()=>{ if(list.dataset.mode!=='all'||Date.now()<lockUntil) return; const y=list.scrollTop+8; let cur=cats[0][0];
    for(const [g] of cats){ if(secEl[g].offsetTop<=y) cur=g; }
    if(list.scrollTop+list.clientHeight>=list.scrollHeight-2) cur=cats[cats.length-1][0];   // 滚到底：最后几段太短顶不到上面，直接亮最后一类
    setOn(cur); };
  q.oninput=draw; q.onkeydown=e=>{ if(e.key==='Enter'&&first){ e.preventDefault(); first.click(); } };
  draw(); placePop(p,anchor); q.focus();
  const cur=o.current&&F(o.current), start=cur&&secEl[cur.g]?cur.g:(PICK_CAT&&secEl[PICK_CAT]?PICK_CAT:cats[0][0]);
  jump(start,false);
}
function pickMeasure(anchor){
  const p=openPop(anchor,'wide'); p.append(h('div',{class:'pop-h'},'看什么指标'));
  const body=h('div',{class:'pop-b'});
  for(const [g,items] of MEAS_UI){
    const ok=items.filter(([id])=>id!=='custom'&&measureAvailable(id)); if(!ok.length) continue;
    body.append(h('div',{class:'grp'},g));
    ok.forEach(([id,l])=>body.append(h('button',{class:'item'+(STATE.measure===id?' on':''),onclick:()=>{ closePop(); STATE.measure=id; schedule(); }},
      h('span',{class:'tx'},h('span',{class:'l'},l),measDesc(id)?h('span',{class:'ds'},measDesc(id)):null))));
  }
  const savedC=ls.get('customMeasures',[]);
  if(Array.isArray(savedC)&&savedC.length){
    body.append(h('div',{class:'grp'},'已保存公式指标'));
    savedC.forEach((cm,idx)=>{
      const cid=`calc:${cm.label}:${cm.fmt||'num1'}:${cm.expr}`;
      body.append(h('div',{class:'item'+(STATE.measure===cid?' on':''),style:'display:flex;align-items:center;gap:6px;cursor:pointer',onclick:()=>{ closePop(); STATE.measure=cid; schedule(); }},
        h('span',{class:'tx',style:'flex:1'},h('span',{class:'l'},cm.label),h('span',{class:'ds'},cm.expr)),
        h('button',{type:'button',class:'tok-x',title:'删除该公式指标',onclick:e=>{ e.stopPropagation(); savedC.splice(idx,1); ls.set('customMeasures',savedC); if(STATE.measure===cid){ STATE.measure='units'; schedule(); } closePop(); pickMeasure(anchor); }},'×')));
    });
  }
  body.append(h('div',{class:'grp'},'自定义：任意数值字段 × 聚合方式'));
  const cf=h('select'), ca=h('select');
  [...FIELDS.values()].filter(f=>f.kind==='num').forEach(f=>cf.append(h('option',{value:f.k},f.sl)));
  Object.entries(AGG_LABEL).forEach(([k,l])=>ca.append(h('option',{value:k},l)));
  const cur=String(STATE.measure).split(':'); if(cur.length>1&&AGG_LABEL[cur[0]]){ ca.value=cur[0]; cf.value=cur.slice(1).join(':'); } else ca.value='wavg';
  body.append(h('div',{class:'row'},cf,ca,h('button',{class:'btn sm primary',onclick:()=>{ closePop(); STATE.measure=`${ca.value}:${cf.value}`; schedule(); }},'应用')));
  body.append(h('div',{class:'grp'},'自定义公式指标（变量：UNITS / EUR / ASP / MODELS / DWGT / VOL / KWH）'));
  const fnInp=h('input',{class:'inp',placeholder:'指标名，如 铺货单产',style:'width:110px'});
  const feInp=h('input',{class:'inp',placeholder:'公式，如 UNITS / DWGT',style:'flex:1;min-width:130px'});
  const ffSel=h('select',{style:'width:76px'},...[['num1','小数'],['eur0','欧元 €'],['pct','百分比 %'],['int','整数']].map(([v,l])=>h('option',{value:v},l)));
  body.append(h('div',{class:'row',style:'flex-wrap:wrap;gap:6px'},fnInp,feInp,ffSel,h('button',{class:'btn sm primary',onclick:()=>{
    const lb=fnInp.value.trim().replace(/:/g,' '), ex=feInp.value.trim();
    if(!lb||!ex){ toast('请填写指标名称和公式'); return; }
    const testVal=evalSafeFormula(ex,{UNITS:100,EUR:50000,ASP:500,MODELS:10,BRANDS:5,UPM:10,EPM:5000,VOL:350,DWGT:50,DUNW:40,KWH:150,PI:100});
    if(!Number.isFinite(testVal)){ toast('公式语法无效或含未知变量，请使用 UNITS/EUR/ASP/MODELS/DWGT 等'); return; }
    const next=ls.get('customMeasures',[]).filter(x=>x.label!==lb);
    next.unshift({label:lb,fmt:ffSel.value,expr:ex});
    ls.set('customMeasures',next.slice(0,12));
    closePop(); STATE.measure=`calc:${lb}:${ffSel.value}:${ex}`; schedule(); toast(`已创建公式指标「${lb}」`);
  }},'保存并用')));
  p.append(body); placePop(p,anchor);
}
function pickShow(anchor){
  const p=openPop(anchor,'wide'); p.append(h('div',{class:'pop-h'},'显示为'));
  const body=h('div',{class:'pop-b'}); const M=measure(STATE.measure);
  showOpts().forEach(o=>body.append(h('button',{class:'item'+((M.share?STATE.show:'value')===o.v?' on':'')+(o.dis?' dis':''),title:o.dis||null,onclick:()=>{ if(o.dis){ toast(o.dis); return; } closePop(); STATE.show=o.v; schedule(); }},
    h('span',{class:'tx'},h('span',{class:'l'},o.l),h('span',{class:'ds'},o.dis?o.dis:o.d)))));
  p.append(body); placePop(p,anchor);
}

/* ---------- 口径条（含可一键清除的筛选胶囊） ---------- */
function filterPresets(){ return ls.get('filterPresets',[]); }
function saveFilterPresets(list){ ls.set('filterPresets',(list||[]).slice(0,16)); }
function openFilterPresetMenu(anchor){
  const list=filterPresets();
  const hasCur=(CUR_MKT&&CUR_MKT!=='ALL')||(STATE.filters&&STATE.filters.some(filterActive));
  const items=[];
  if(hasCur){
    items.push({label:'＋ 保存当前筛选为预设…',hint:`${(STATE.filters||[]).filter(filterActive).length+(CUR_MKT&&CUR_MKT!=='ALL'?1:0)} 项条件`,fn:()=>{
      const defName=[CUR_MKT!=='ALL'?CUR_MKT:'',...activeOf('both').map(f=>filterText(f,2)),...activeOf('num').map(f=>filterText(f,2))].filter(Boolean).join(' · ')||'常用筛选';
      const nm=prompt('给这组筛选预设起个名字：',defName);
      if(!nm||!nm.trim()) return;
      const next=filterPresets().filter(x=>x.name!==nm.trim());
      next.unshift({id:uid(),name:nm.trim(),market:CUR_MKT,filters:clone((STATE.filters||[]).filter(filterActive))});
      saveFilterPresets(next);
      toast(`已保存筛选预设「${nm.trim()}」`);
      render();
    }});
  }
  if(list.length){
    if(items.length) items.push('-');
    list.forEach(pr=>{
      items.push({label:pr.name,hint:(pr.market&&pr.market!=='ALL'?pr.market+' · ':'')+`${(pr.filters||[]).length} 条件`,fn:()=>{
        if(pr.market) setMarket(pr.market);
        STATE.filters=clone(pr.filters||[]);
        dropStaleFilters();
        schedule();
        toast(`已套用筛选预设「${pr.name}」`);
      }});
    });
    items.push('-');
    items.push({label:'删除某个预设…',fn:()=>{
      const names=list.map((x,i)=>`${i+1}. ${x.name}`).join('\n');
      const pick=prompt('输入要删除的预设序号：\n'+names);
      const idx=parseInt(pick,10)-1;
      if(idx>=0&&idx<list.length){
        const rm=list.splice(idx,1)[0];
        saveFilterPresets(list);
        toast(`已删除预设「${rm.name}」`);
        render();
      }
    }});
  }
  if(!items.length) items.push({label:'暂无预设（添加筛选条件后即可保存）',disabled:true});
  menu(anchor,{title:'常用筛选组合',sub:'跨图表一键复用筛选条件'},items);
}
function appendScopeChips(box){
  const chips=[];
  if(CUR_MKT&&CUR_MKT!=='ALL'){
    chips.push({cls:'den',text:`市场 = ${CUR_MKT}`,rm:()=>setMarket('ALL')});
  }
  activeOf('both').forEach(f=>chips.push({cls:'den',text:filterText(f,3),rm:()=>{ STATE.filters=STATE.filters.filter(x=>x.id!==f.id); schedule(); }}));
  activeOf('num').forEach(f=>chips.push({cls:'num',text:'关注：'+filterText(f,3),rm:()=>{ STATE.filters=STATE.filters.filter(x=>x.id!==f.id); schedule(); }}));
  const hasPresets=filterPresets().length>0;
  const hasDrill=typeof DRILL_STACK!=='undefined'&&DRILL_STACK.length>0;
  if(!chips.length&&!hasPresets&&!hasDrill) return;
  const drillBtn=hasDrill?h('button',{type:'button',class:'schip num',title:'返回下钻前的上一层级',onclick:()=>{ if(typeof popDrillUp==='function') popDrillUp(); }},`← 返回上一层（${DRILL_STACK[DRILL_STACK.length-1].label}）`):null;
  const bar=h('div',{class:'scope-chips'},
    drillBtn,
    ...chips.map(c=>h('span',{class:'schip '+c.cls},h('span',null,c.text),h('button',{type:'button',class:'schip-x',title:'移除该筛选',onclick:c.rm},'×'))),
    chips.length>=2?h('button',{type:'button',class:'link muted',onclick:()=>{ if(CUR_MKT!=='ALL'){ CUR_MKT='ALL'; ls.set('market','ALL'); RANKS.clear(); } STATE.filters=[]; if(typeof DRILL_STACK!=='undefined') DRILL_STACK.length=0; schedule(); }},'清空筛选'):null,
    h('button',{type:'button',class:'link muted',title:'保存当前筛选条件或一键套用已存预设',onclick:e=>openFilterPresetMenu(e.currentTarget)},hasPresets?`筛选预设 (${filterPresets().length}) ▾`:'存为筛选预设'));
  box.append(bar);
}
function openExploreCaliberPop(anchor,res,den){
  const p=openPop(anchor,'wide');
  const M=res.M, show=res.show, nu=activeOf('num').map(f=>filterText(f));
  const Xs=STATE.x?fieldName(STATE.x):'', Ss=STATE.s?fieldName(STATE.s):'';
  const nT=M.val(res.A.nT), dT=M.val(res.A.dT), k=M.fmt;
  const b=h('div',{class:'pop-b'});
  p.append(h('div',{class:'pop-h'},'当前图表计算口径',h('button',{type:'button',class:'link muted',onclick:closePop},'关闭')));
  const fbox=h('div',{class:'scope'});
  if(LAYOUT==='B'){ scopeFraction(fbox,res,den); }
  else if(show==='pct_total'||(show==='value'&&nu.length&&M.share)){
    fbox.append(h('span',{class:'frac'},h('span',{class:'eq'},'份额 ='),
      h('span',{class:'nu'},nu.length?h('span',{class:'tag num'},'分子：'+nu.join(' · ')):h('span',null,STATE.x?`每个${Xs}的`:'合计'),h('span',null,M.label),nu.length?h('b',null,fmt(nT,k,true)):null),
      h('span',{class:'de'},h('span',{class:'tag den'},'分母：'+den),h('b',null,fmt(dT,k,true)))));
    if(nu.length&&dT>0) fbox.append(h('span',{class:'res'},'= '+fmt(nT/dT,'pct')));
  }else if(show==='pct_x'){
    fbox.append(h('span',{class:'say'},STATE.s?`每个${Xs}内：各${Ss} ÷ 该${Xs}合计（每组 100%）`:nu.length?`每个${Xs}内：关注对象 ÷ 该${Xs}总量`:`统计范围：${den}`));
  }else if(show==='pct_s'){
    fbox.append(h('span',{class:'say'},`每个${Ss}内：各${Xs} ÷ 该${Ss}合计（每列 100%）`));
  }else{
    fbox.append(h('span',{class:'say'},`显示数值：${M.label}（${den}）`+(M.additive?`，合计 ${fmt(nT,k,true)}`:'')));
  }
  b.append(fbox,h('div',{class:'read u-mt-sm'},h('b',null,'怎么读：'),viewSentence(res)));
  p.append(b); placePop(p,anchor);
}
function renderScope(res){
  const box=$('#scope'); if(!box) return;
  box.innerHTML='';
  const M=res.M, show=res.show, nu=activeOf('num').map(f=>filterText(f,3)), [lo,hi]=[res.lo,res.hi];
  const den=[marketText(),periodText(lo,hi),...activeOf('both').map(f=>filterText(f,3))].join(' · ');
  const nat=key=>fieldName(key).replace(/补全$/,'');
  const Xs=res.cfg.x?nat(res.cfg.x):'', Ss=res.cfg.s?nat(res.cfg.s):'';
  const nT=M.val(res.A.nT), dT=M.val(res.A.dT), k=M.fmt;
  let brief='';
  if(show==='value'){
    brief=`数值口径 · ${M.label}${nu.length?'（'+nu.join('、')+'）':''} · ${den}`+(M.additive?` · 合计 ${fmt(nT,k,true)}`:'');
  }else{
    const numBrief=(Xs?(Ss?`每${Xs}·${Ss} `:`每${Xs} `):'')+(nu.length?nu.join('、'):'全部')+M.label;
    const denBrief=show==='pct_x'&&Xs?`该${Xs}合计（${den}）`:show==='pct_s'&&Ss?`该${Ss}合计（${den}）`:`${den}`;
    brief=`份额 = ${numBrief} ÷ ${denBrief}`+(nu.length&&dT>0?` = ${fmt(nT/dT,'pct')}`:'');
  }
  const pill=h('button',{
    type:'button',class:'scope-pill',title:'点击查看完整分子/分母计算口径与读法',
    onclick:e=>openExploreCaliberPop(e.currentTarget,res,den),
  },h('span',{class:'scope-pill-ic','aria-hidden':'true'},'口径'),h('span',{class:'scope-pill-txt'},brief),h('span',{'aria-hidden':'true'},'▾'));
  box.append(pill);
  appendScopeChips(box);
}
/* 图表下方实时「自动数据要点」条 + 一键复制 */
function renderChartFacts(res){
  const box=$('#chartFacts'); if(!box) return;
  const facts=(typeof computeFacts==='function'&&res)?computeFacts(res).filter(Boolean):[];
  if(!facts.length){ box.hidden=true; box.innerHTML=''; return; }
  box.hidden=false; box.innerHTML='';
  const collapsed=ls.get('exploreFactsCollapsed',false)===true;
  const shown=facts.slice(0,4);
  const copyFacts=async()=>{
    const txt=`【${titleOf(res)} · ${noteOf(res)}】\n`+shown.map(f=>'• '+f).join('\n');
    try{ await navigator.clipboard.writeText(txt); }catch(e){ const ta=document.createElement('textarea'); ta.value=txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    toast('已复制数据要点到剪贴板');
  };
  box.append(
    h('div',{class:'cfacts-h'},
      h('button',{type:'button',class:'cfacts-tog',onclick:()=>{ ls.set('exploreFactsCollapsed',!collapsed); renderChartFacts(res); }},
        uiIcEl('spark',13),
        h('span',null,'自动数据要点'),
        h('em',null,collapsed?`展开 (${shown.length}) ▾`:'收起 ▴')),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'link cfacts-copy',onclick:copyFacts},uiIcEl('copy',13),'复制要点')));
  if(!collapsed) box.append(h('ul',{class:'cfacts-list'},...shown.map(f=>h('li',null,f))));
}

/* 句式版：口径一律写成「分子 ÷ 分母」，保留清晰直观的分子/分母上下分式形态 */
function scopeFraction(box,res,den){
  const M=res.M, show=res.show, c=res.cfg;
  const nat=key=>fieldName(key).replace(/补全$/,'');
  const Xs=c.x?nat(c.x):'', Ss=c.s?nat(c.s):'';
  const nu=activeOf('num').map(f=>filterText(f,3).replace(/补全(?=[=≠])/,'')).join('、');
  const grp=c.x?(c.s?`每个${Xs}·${Ss}中 `:`每个${Xs}中 `):'';
  const numT=`${grp}${nu||'全部产品'} 的${M.label}`;
  const denT=!M.share?`统计范围（${den}）`:show==='pct_x'&&c.x?`该${Xs}的${M.label}合计`:show==='pct_s'&&c.s?`该${Ss}的${M.label}合计`:`统计范围（${den}）的${M.label}合计`;
  box.append(h('span',{class:'frac'},h('span',{class:'eq'},show==='value'?'':'份额 ='),
    h('span',{class:'nu'},h('span',{class:'tag num',title:numT},'分子：'+numT)),
    h('span',{class:'de'},h('span',{class:'tag den',title:denT},'分母：'+denT))));
  if(show==='pct_x'||show==='pct_s') box.append(h('span',{class:'tag den subtle',title:'统计范围'},den));
}

/* ---------- KPI ---------- */
function deltaHtml(v,k){
  if(!Number.isFinite(v)) return '<span class="flat">–</span>';
  const up=v>0.00005, dn=v<-0.00005;
  return `<span class="${up?'up':dn?'down':'flat'}">${up?'▲':dn?'▼':'■'} ${esc(fmt(v,k))}</span>`;
}
function renderKpis(){
  const [lo,hi]=resolvePeriod(STATE.period), len=hi-lo+1, mom=STATE.compare==='mom', off=mom?len:12, lbl=mom?'环比':'同比';
  const k=kpiCalc(STATE,lo,hi,0), okPrev=lo-off>=0, p=okPrev?kpiCalc(STATE,lo-off,hi-off,off):null; lastKpi=k;
  const gr=(a,b)=>p&&b>0?a/b-1:NaN, pp=(a,b)=>p&&Number.isFinite(b)?a-b:NaN;
  const tiles=[{l:'销量',v:fmt(k.u,'int',true),d:gr(k.u,p&&p.u),dk:'gr',t:k.hasNum?'关注对象的销量':'统计范围的销量'}];
  if(DS.cols.EUR){ tiles.push({l:'销售额',v:fmt(k.e,'eur',true),d:gr(k.e,p&&p.e),dk:'gr'}); tiles.push({l:'均价',v:fmt(k.asp,'eur0'),d:gr(k.asp,p&&p.asp),dk:'gr',t:'销售额 ÷ 销量'}); }
  if(DS.cols.MODEL) tiles.push({l:'型号数',v:fmt(k.models,'int'),d:gr(k.models,p&&p.models),dk:'gr',t:'有销量的型号数'});
  if(DS.cols.BRAND) tiles.push({l:'品牌数',v:fmt(k.brands,'int'),d:gr(k.brands,p&&p.brands),dk:'gr'});
  if(k.hasNum){
    tiles.push({l:'关注对象份额·量',v:fmt(k.dshU,'pct'),d:pp(k.dshU,p&&p.dshU),dk:'pp',t:'关注对象销量 ÷ 统计范围销量',focus:1});
    if(DS.cols.EUR) tiles.push({l:'关注对象份额·额',v:fmt(k.dshE,'pct'),d:pp(k.dshE,p&&p.dshE),dk:'pp',t:'关注对象销售额 ÷ 统计范围销售额',focus:1});
  }
  { const pf=(STATE.filters||[]).filter(f=>f.scope==='num'&&filterActive(f));   // 3.9.0：关注对象是单个集团 / 品牌时，对最强对手倍数
    if(pf.length===1&&pf[0].type==='values'&&!pf[0].exclude&&pf[0].values.length===1&&PRIM_KEYS.includes(pf[0].key)){
      const key=pf[0].key, me=String(pf[0].values[0]), lead=o=>{ const P=primacyStats(STATE,key,o,false), r=P&&P.map.get('*'); if(!r) return null; const f=r.all.find(x=>x.l===me), rv=r.all.find(x=>x.l!==me); return f&&rv&&rv.v>0?{r:f.v/rv.v,rival:rv.l,byE:P.byE}:null; };
      const L=lead(0), Lp=okPrev?lead(off):null, w=L&&L.byE?'销售额':'销量';
      if(L) tiles.push({l:'对最强对手倍数',v:fmt(L.r,'x1')+' 倍',d:Lp?d1(L.r,Lp.r):NaN,dk:'dx1',t:`${me} 的${w} ÷ 统计范围里最强对手 ${L.rival} 的${w}（按${fieldName(key)}排名）。>1 = 领先几倍（${me} 是第一名时就是首位度），<1 = 只有对方的几成`,focus:1}); } }
  if(k.hasBoth) tiles.push({l:(k.hasNum?'关注对象':'统计范围')+'占全市场·量',v:fmt(k.shU,'pct'),d:pp(k.shU,p&&p.shU),dk:'pp',t:`÷ ${marketText()}在该期间的全部销量（不受任何条件影响）`});
  $('#kpis').innerHTML=tiles.map(x=>`<div class="kpi${x.focus?' focus':''}"${x.t?` title="${esc(x.t)}"`:''}><div class="k">${esc(x.l)}</div><div class="v">${esc(x.v)}</div><div class="d">${okPrev?deltaHtml(x.d,x.dk):'<span class="flat">–</span>'}<em>${lbl}</em></div></div>`).join('');
}

/* ---------- 图表 ---------- */
const I=d=>`<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const CHART_TYPES=[
  ['auto','自动',I('<path d="M8 1.8l1.6 4.6 4.6 1.6-4.6 1.6L8 14.2l-1.6-4.6L1.8 8l4.6-1.6z"/>')],
  ['bar','竖柱',I('<path d="M3.5 13.5V8M8 13.5V3M12.5 13.5V6" stroke-width="2.6"/>')],
  ['barh','横条',I('<path d="M2.5 3.5h6M2.5 8h11M2.5 12.5h4" stroke-width="2.6"/>')],
  ['stack','堆叠柱',I('<rect x="2.5" y="7" width="4" height="6.5"/><rect x="9.5" y="3" width="4" height="10.5"/><path d="M2.5 10h4M9.5 8h4"/>')],
  ['stackh','堆叠条',I('<rect x="2.5" y="2.5" width="8" height="4"/><rect x="2.5" y="9.5" width="11" height="4"/><path d="M6 2.5v4M8 9.5v4"/>')],
  ['line','折线',I('<path d="M2 12l4-5 3 3 5-7"/>')],
  ['area','面积',I('<path d="M2 13.5V9l4-4 3 3 5-5v10.5z" fill="currentColor" fill-opacity=".22"/>')],
  ['pie','环形',I('<circle cx="8" cy="8" r="5.6"/><circle cx="8" cy="8" r="2.4"/><path d="M8 2.4v3.2"/>')],
  ['treemap','树图',I('<rect x="2" y="2" width="12" height="12" rx="1"/><path d="M9 2v12M9 8h5M2 10h7"/>')],
  ['heatmap','热力',I('<rect x="2" y="2" width="5" height="5" fill="currentColor" fill-opacity=".45"/><rect x="9" y="2" width="5" height="5"/><rect x="2" y="9" width="5" height="5"/><rect x="9" y="9" width="5" height="5" fill="currentColor" fill-opacity=".45"/>')],
  ['mekko','马赛克',I('<rect x="2" y="2.5" width="6" height="6"/><rect x="2" y="8.5" width="6" height="5"/><rect x="9" y="2.5" width="5" height="3"/><rect x="9" y="5.5" width="5" height="8"/>')],
  ['bubble','气泡',I('<circle cx="5" cy="10" r="3"/><circle cx="11" cy="5.5" r="2.2"/><circle cx="11.5" cy="12" r="1.4"/>')],
  ['bmatrix','气泡矩阵',I('<circle cx="4.5" cy="4.5" r="2"/><circle cx="11" cy="4.5" r="1.2"/><circle cx="4.5" cy="11" r="1.3"/><circle cx="11" cy="11" r="2.6" stroke-dasharray="1.6 1.2"/>')],
  ['sunburst','旭日',I('<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2.6"/><path d="M8 2v3.4M13.2 11l-2.9-1.7M2.8 11l2.9-1.7"/>')],
  ['waterfall','瀑布',I('<path d="M2.5 13.5V9h2.5v4.5M6.5 9V5.5H9V9M10.5 5.5V3H13v10.5h-2.5" />')],
  ['slope','斜率',I('<circle cx="3" cy="11" r="1.3"/><circle cx="13" cy="4" r="1.3"/><circle cx="3" cy="5" r="1.3"/><circle cx="13" cy="10" r="1.3"/><path d="M4.2 10.2l7.6-5.4M4.2 5.6l7.6 3.8"/>')],
  ['dumbbell','哑铃',I('<path d="M4 4.5h7M6 11.5h6"/><circle cx="3.5" cy="4.5" r="1.6"/><circle cx="12" cy="4.5" r="1.6"/><circle cx="5" cy="11.5" r="1.6"/><circle cx="12.5" cy="11.5" r="1.6"/>')],
  ['bump','排名变化',I('<path d="M2 4l4 4 4-5 4 6M2 11l4-3 4 4 4-6"/>')],
  ['season','季节热力',I('<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 6.5h12M2 10h12M6 3v10M10 3v10"/>')],
  ['multiples','小多图',I('<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>')],
  ['pareto','帕累托',I('<path d="M3 13.5V5M6 13.5V8M9 13.5v-3.5M12 13.5V12"/><path d="M2.5 9l3-4 3-1.6 3-.8 2-.3"/>')],
  ['histogram','直方图',I('<path d="M2 13.5h12M3 13.5V9h2.5v4.5M5.5 13.5V5H8v8.5M8 13.5V7h2.5v6.5M10.5 13.5V11H13v2.5"/>')],
  ['boxplot','箱线',I('<path d="M5 2.5v3M5 10.5v3M11 4v2M11 11v2"/><rect x="3" y="5.5" width="4" height="5"/><rect x="9" y="6" width="4" height="5"/><path d="M3 8h4M9 8.5h4"/>')],
  ['scatter','散点',I('<circle cx="4" cy="11" r="1.1"/><circle cx="7" cy="7" r="1.1"/><circle cx="10" cy="9" r="1.1"/><circle cx="12" cy="4" r="1.1"/><circle cx="5.5" cy="4.5" r="1.1"/>')],
  ['ladder','价格梯',I('<path d="M2 4.5h12M2 8h12M2 11.5h12"/><circle cx="5" cy="4.5" r="1.3"/><circle cx="10" cy="4.5" r="1.8"/><circle cx="7" cy="8" r="1.5"/><circle cx="12" cy="11.5" r="1.3"/>')],
  ['lifecycle','型号生命周期',I('<path d="M2 4h7M4 8h9M3 12h6" stroke-width="2.4"/>')],
  ['lollipop','棒棒糖',I('<path d="M2.5 4h7M2.5 8h10M2.5 12h5"/><circle cx="10.8" cy="4" r="1.5" fill="currentColor"/><circle cx="13.5" cy="8" r="1.5" fill="currentColor"/><circle cx="8.8" cy="12" r="1.5" fill="currentColor"/>')],
  ['dotplot','点图',I('<path d="M2.5 4h11M2.5 8h11M2.5 12h11" opacity=".28"/><circle cx="5.5" cy="4" r="1.4" fill="currentColor"/><circle cx="11.5" cy="4" r="1.4"/><circle cx="7.5" cy="8" r="1.4" fill="currentColor"/><circle cx="12.5" cy="8" r="1.4"/><circle cx="4.5" cy="12" r="1.4" fill="currentColor"/><circle cx="9.5" cy="12" r="1.4"/>')],
  ['errorbar','误差棒',I('<path d="M4.5 3v10M3 3h3M3 13h3M11.5 4.5v7.5M10 4.5h3M10 12h3"/><circle cx="4.5" cy="8" r="1.6" fill="currentColor"/><circle cx="11.5" cy="8.2" r="1.6" fill="currentColor"/>')],
  ['bullet','子弹',I('<rect x="2" y="3" width="12" height="3.5" fill="currentColor" fill-opacity=".18" stroke="none"/><path d="M2 4.75h8" stroke-width="2.2"/><path d="M11 2.2v5"/><rect x="2" y="9.5" width="12" height="3.5" fill="currentColor" fill-opacity=".18" stroke="none"/><path d="M2 11.25h5.5" stroke-width="2.2"/><path d="M9.5 8.7v5"/>')],
  ['radar','雷达',I('<polygon points="8,2 13.5,6 11.5,13 4.5,13 2.5,6" fill="currentColor" fill-opacity=".14"/><polygon points="8,4.2 11.4,6.8 10.2,11.2 5.8,11.2 4.6,6.8"/>')],
  ['sankey','桑基',I('<path d="M2.5 3v4M2.5 9v4M13.5 3v3M13.5 8v5" stroke-width="2.2"/><path d="M3.5 4.5C7 4.5 9 4.5 12.5 4.5M3.5 6.2C7 6.2 9 10 12.5 10M3.5 11C7 11 9 11.5 12.5 11.5" opacity=".75"/>')],
  ['parcats','平行类别',I('<path d="M2.5 2.5v4.5M2.5 9v4.5M8 2.5v3.5M8 7.5v6M13.5 2.5v5M13.5 9v4.5" stroke-width="1.9"/><path d="M3.2 4.5L7.3 4.2L12.8 5M3.2 11L7.3 10.5L12.8 11.2" opacity=".65"/>')],
  ['icicle','冰柱',I('<rect x="2" y="2.2" width="12" height="3"/><rect x="2" y="6.2" width="7" height="3.2"/><rect x="9.5" y="6.2" width="4.5" height="3.2"/><rect x="2" y="10.4" width="3.5" height="3.2"/><rect x="6" y="10.4" width="3" height="3.2"/><rect x="9.5" y="10.4" width="4.5" height="3.2"/>')],
  ['upset','配置交集',I('<path d="M5.5 7.5V3M9 7.5V4.5M12.5 7.5V2.2" stroke-width="1.9"/><circle cx="5.5" cy="10.2" r="1.1" fill="currentColor"/><circle cx="9" cy="10.2" r="1.1" fill="currentColor"/><circle cx="9" cy="13.2" r="1.1" fill="currentColor"/><circle cx="12.5" cy="13.2" r="1.1" fill="currentColor"/><path d="M9 10.2v3"/>')],
  ['waffle','华夫饼',I('<rect x="2.5" y="2.5" width="3" height="3" fill="currentColor"/><rect x="6.5" y="2.5" width="3" height="3" fill="currentColor"/><rect x="10.5" y="2.5" width="3" height="3" fill="currentColor" fill-opacity=".35"/><rect x="2.5" y="6.5" width="3" height="3" fill="currentColor"/><rect x="6.5" y="6.5" width="3" height="3" fill="currentColor" fill-opacity=".35"/><rect x="10.5" y="6.5" width="3" height="3"/><rect x="2.5" y="10.5" width="3" height="3" fill="currentColor" fill-opacity=".35"/><rect x="6.5" y="10.5" width="3" height="3"/><rect x="10.5" y="10.5" width="3" height="3"/>')],
  ['pyramid','镜像对比',I('<path d="M8 2v12"/><path d="M7.5 4.5H4M8.5 4.5H12.5M7.5 8H2.5M8.5 8H13.5M7.5 11.5H5M8.5 11.5H11" stroke-width="2.2"/>')],
  ['control','控制图',I('<path d="M2 4.2h12M2 11.8h12" stroke-dasharray="2 1.6" opacity=".6"/><path d="M2 8h12" opacity=".35"/><path d="M2.5 9.2L5.5 7.2L8.5 8.8L11.5 3.2L13.8 7.6"/><circle cx="11.5" cy="3.2" r="1.5" fill="currentColor"/>')],
  ['stream','河流',I('<path d="M2 9.5C5 6 10 6.5 14 4.5v5.5C10 11 5 11.5 2 12.5z" fill="currentColor" fill-opacity=".26"/><path d="M2 7C5.5 4.5 10.5 5 14 3.5"/>')],
  ['polar','极坐标季节',I('<circle cx="8" cy="8" r="5.5" opacity=".45"/><circle cx="8" cy="8" r="2.8" opacity=".45"/><path d="M8 2.5l3.8 3.2L12 10.5 7.5 12.2 4 9.5 4.8 5z" fill="currentColor" fill-opacity=".2"/>')],
  ['density','密度',I('<path d="M2 13C4.2 13 5.2 4.5 7.2 4.5S10 13 14 13" fill="currentColor" fill-opacity=".2"/><path d="M2 13C5.8 13 7.5 6.2 10 6.2S12.5 13 14 13"/>')],
  ['ecdf','累积分布',I('<path d="M2 13.5h12M2.5 13h2v-2h2.5V8.5H9.5V5.5H12V3.5h1.5"/>')],
  ['ridgeline','山脊',I('<path d="M2 6.5C4.5 6.5 5.5 2.5 7.5 2.5S10 6.5 14 6.5M2 10C5 10 6.5 6.2 9 6.2S11.5 10 14 10M2 13.5C4 13.5 5.5 10 8 10S11 13.5 14 13.5"/>')],
  ['violin','小提琴',I('<path d="M5.5 2.5C7.4 4.8 7.6 10.8 5.5 13.5 3.4 10.8 3.6 4.8 5.5 2.5zM11 3.5C12.8 5.5 12.6 10.5 11 12.8 9.4 10.5 9.2 5.5 11 3.5z" fill="currentColor" fill-opacity=".18"/>')],
  ['hexbin','六边形分箱',I('<polygon points="6,3 8.5,4.4 8.5,7.2 6,8.6 3.5,7.2 3.5,4.4" fill="currentColor" fill-opacity=".32"/><polygon points="10.5,5.5 13,6.9 13,9.7 10.5,11.1 8,9.7 8,6.9" fill="currentColor" fill-opacity=".16"/><polygon points="6,8.6 8.5,10 8.5,12.8 6,14.2 3.5,12.8 3.5,10"/>')],
  ['splom','散点矩阵',I('<rect x="2" y="2" width="5.2" height="5.2" rx=".8"/><rect x="8.8" y="2" width="5.2" height="5.2" rx=".8"/><rect x="2" y="8.8" width="5.2" height="5.2" rx=".8"/><rect x="8.8" y="8.8" width="5.2" height="5.2" rx=".8"/><circle cx="10.8" cy="4.8" r=".8" fill="currentColor"/><circle cx="12.4" cy="3.6" r=".8" fill="currentColor"/><circle cx="3.8" cy="12" r=".8" fill="currentColor"/><circle cx="5.4" cy="10.6" r=".8" fill="currentColor"/>')],
  ['parallel','平行坐标',I('<path d="M3 2.5v11M8 2.5v11M13 2.5v11" opacity=".45"/><path d="M3 4.5L8 10.5L13 5.5M3 11L8 5L13 10.5"/>')],
  ['map','国家地图',I('<circle cx="8" cy="8" r="6"/><path d="M2.2 8h11.6M8 2a8.5 8.5 0 0 1 0 12M8 2a8.5 8.5 0 0 0 0 12"/>')],
  ['bubblemap','气泡地图',I('<circle cx="8" cy="8" r="6" opacity=".45"/><circle cx="6.2" cy="7" r="2.6" fill="currentColor" fill-opacity=".3"/><circle cx="10.8" cy="9.8" r="1.7" fill="currentColor" fill-opacity=".3"/>')],
  ['windrose','风玫瑰图',I('<circle cx="8" cy="8" r="5.5" opacity=".35"/><path d="M8 8L6.5 2.5h3zM8 8L13.5 6.5v3zM8 8L9.5 13h-3zM8 8L3.5 9.2v-2.4z" fill="currentColor" fill-opacity=".28"/>')],
  ['table','表格',I('<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 6.5h12M2 9.8h12M6 3v10"/>')],
];
function specialTitle(res,subj){
  const c=res.cfg, M=res.M, E=res.ext||{}, Xs=c.x?fieldName(c.x):'', Ss=c.s?fieldName(c.s):'', ok=k=>E[k]&&E[k].ok;
  switch(c.chart){
    case 'waterfall': return ok('waterfall')?`${subj}${M.label}同比增减拆解 · 按${Xs}`:null;
    case 'slope': case 'dumbbell': return ok(c.chart)?`${subj}${M.label}${c.show==='value'?'':'份额'} · 按${Xs} · ${E[c.chart].prevLabel} vs 本期`:null;
    case 'pareto': return ok('pareto')?`${subj}${M.label}集中度（帕累托）· 按${Xs}`:null;
    case 'season': return ok('season')?`${subj}${E.season.label}季节性 · 年 × 月`:null;
    case 'scatter': return ok('scatter')?`${subj}型号：均价 × 销量`:null;
    case 'histogram': return ok('histogram')?`${subj}型号均价分布`:null;
    case 'boxplot': return ok('boxplot')?`${subj}型号均价分布 · 按${Xs}`:null;
    case 'ladder': return ok('ladder')?`${subj}价格梯 · 按${Xs}`:null;
    case 'lifecycle': return ok('lifecycle')?`${subj}型号生命周期（销量前 ${E.lifecycle.items.length} 个型号）`:null;
    case 'bump': return c.s&&c.x&&F(c.x).kind==='time'?`${subj}${Ss}排名变化 · 按${Xs}`:null;
    case 'sankey': return c.x&&c.s&&M.additive?`${subj}${M.label}流向 · ${Xs} → ${Ss}`:null;
    case 'radar': return ok('radar')?`${subj}多维综合画像（雷达）· 按${Xs}`:null;
    case 'pyramid': return ok('pyramid')?`${subj}${M.label}镜像对比 · ${E.pyramid.leftLabel} vs ${E.pyramid.rightLabel} · 按${Xs}`:null;
    case 'bullet': return ok('bullet')?`${subj}${M.label}达标对比（vs ${E.bullet.targetLabel}）· 按${Xs}`:null;
    case 'waffle': return ok('waffle')?`${subj}${M.label}百格占比（华夫饼）· 按${Xs}`:null;
    case 'stream': return c.s&&c.x&&F(c.x).kind==='time'&&M.additive?`${subj}${Ss}潮汐演变（河流图）· 按${Xs}`:null;
    case 'polar': return ok('polar')?`${subj}${E.polar.label}年度季节循环（极坐标）`:null;
    case 'ecdf': return ok('ecdf')?`${subj}型号均价累积销量分布（ECDF）${E.ecdf.grouped?' · 按'+Xs:''}`:null;
    case 'ridgeline': return ok('ridgeline')?`${subj}型号均价密度山脊 · 按${Xs}`:null;
    case 'violin': return ok('violin')?`${subj}型号均价分布形状（小提琴）· 按${Xs}`:null;
    case 'parallel': return ok('parallel')?`${subj}型号多维规格平行坐标（销量前 ${E.parallel.items.length} 款）`:null;
    case 'map': return c.x==='COUNTRY'&&!c.s?`${subj}${M.label}${c.show==='value'?'':'份额'} · 国家地图`:null;
    case 'bubblemap': return c.x==='COUNTRY'&&!c.s?`${subj}${M.label}${c.show==='value'?'':'份额'} · 气泡地图`:null;
    case 'windrose': return c.x&&M.additive?`${subj}${M.label}${c.show==='value'?'':'份额'} · 风玫瑰图（${c.x==='T_M'?'1–12月':Xs}${c.s?' × '+Ss:''}）`:null;
    case 'dotplot': return c.x?`${subj}${M.label}${c.show==='value'?'':'份额'}点图 · 按${Xs}${c.s?' × '+Ss:''}`:null;
    case 'errorbar': return ok('errorbar')?`${subj}型号均价均值 ± 标准差（误差棒）· 按${Xs}`:null;
    case 'icicle': return c.x&&M.additive?`${subj}${M.label}层级拆解（冰柱图）· ${Xs}${c.s?' → '+Ss:''}`:null;
    case 'parcats': return ok('parcats')?`${subj}${E.parcats.label}多级流向（平行类别）· ${E.parcats.stages.map(s=>s.label).join(' → ')}`:null;
    case 'upset': return ok('upset')?`${subj}核心配置组合交集（UpSet · 按${E.upset.label}）`:null;
    case 'control': return ok('control')?`${subj}${M.label}${c.show==='value'?'':'份额'}波动控制图（±2σ）· 按${Xs}`:null;
    case 'density': return ok('density')?`${subj}型号均价重叠密度曲线${E.density.grouped?' · 按'+Xs:''}`:null;
    case 'hexbin': return ok('hexbin')?`${subj}型号量价高密度六边形分箱（共 ${E.hexbin.totalModels} 款）`:null;
    case 'splom': return ok('splom')?`${subj}型号规格散点图矩阵（${E.splom.axes.map(a=>a.short).join(' × ')}）`:null;
  }
  return null;
}
function titleOf(res){
  const c=res.cfg, M=res.M;
  const fb=activeOf('both').map(f=>filterText(f)).join('，'), fn=activeOf('num').map(f=>filterText(f)).join('，');
  const subj=fn?`${fn} 在 ${fb||marketText()} 中的`:(fb?fb+' · ':'');
  const Xs=c.x?fieldName(c.x):'', Ss=c.s?fieldName(c.s):'';
  const showTxt={value:'',pct_total:'份额',pct_x:c.s?`构成（每个${Xs}内）`:`份额（每个${Xs}内）`,pct_s:`分布（每个${Ss}内）`}[res.show];
  const spT=specialTitle(res,subj); if(spT) return spT;
  let t=c.chart==='bmatrix'&&c.s?`${subj}${DS.cols.EUR?'额占比 / 量占比':'量占比'}`:`${subj}${M.label}${showTxt}`;
  if(c.x) t+=` · 按${Xs}${c.s?' × '+Ss:''}`;
  if(res.cmp&&res.prev) t+=` · ${res.cmp.label}${c.cmpMode==='side'&&!c.s?'（并排）':'变化'}`;
  return t;
}
function noteOf(res){ let t=periodText(res.lo,res.hi); if(res.cmp&&res.prev) t+=` vs ${periodText(res.lo-res.cmp.off,res.hi-res.cmp.off)}（${res.cmp.base}）`; return t; }
/* ---------- v29：新图需要的补算（只在选了对应图表时算） ---------- */
const XFIELD={BRAND:'brand',GROUPF:'group',GROUP:'group',SEG:'seg',SEGG:'segg',FB:'fb',EEC:'eec',LAUNCHY:'launch'};   // 型号级图：分组字段 → 型号榜里的列
const quant=(arr,q)=>{ if(!arr.length) return NaN; const p=(arr.length-1)*q, i=Math.floor(p), f=p-i; return arr[i]+(arr[i+1]!==undefined?(arr[i+1]-arr[i])*f:0); };
/* 4.17：高斯核密度估计（Silverman 带宽，支持销量加权，防单点/零方差除零） */
function kdeCurve(vals,weights,lo,hi,nPts=48){
  const n=vals.length; if(!n||!(hi>lo)) return [];
  const ws=weights&&weights.length===n?weights:vals.map(()=>1);
  let wSum=0, mean=0;
  for(let i=0;i<n;i++){ const w=ws[i]>0?ws[i]:0; wSum+=w; mean+=vals[i]*w; }
  if(!(wSum>0)) return [];
  mean/=wSum;
  let v2=0; for(let i=0;i<n;i++){ const w=ws[i]>0?ws[i]:0, d=vals[i]-mean; v2+=w*d*d; }
  const std=Math.sqrt(v2/wSum), span=hi-lo;
  const h=Math.max(std>0?1.06*std*Math.pow(Math.max(2,n),-0.2):0, span*0.045, 15);
  const inv=1/(h*Math.sqrt(2*Math.PI)), out=[]; let mx=0;
  for(let k=0;k<nPts;k++){
    const x=lo+(span*k)/(nPts-1); let s=0;
    for(let i=0;i<n;i++){ const w=ws[i]>0?ws[i]:0; if(!w) continue; const z=(x-vals[i])/h; if(Math.abs(z)<4.5) s+=w*Math.exp(-0.5*z*z); }
    const y=s*inv/wSum; if(y>mx) mx=y; out.push([x,y]);
  }
  if(mx>0) for(let k=0;k<out.length;k++) out[k][1]=out[k][1]/mx;
  return out;
}
/* 4.17：最大余额法将构成占比精确分配到 100 格（华夫饼图） */
function waffleAlloc(rawItems){
  let list=(rawItems||[]).filter(d=>d&&d.v>0).sort((p,q)=>q.v-p.v);
  if(!list.length) return {items:[],cells:[],tot:0};
  if(list.length>6){ const rest=list.slice(5).reduce((s,d)=>s+d.v,0); list=list.slice(0,5).concat([{l:OTHER,v:rest}]); }
  const tot=list.reduce((s,d)=>s+d.v,0)||1;
  const alloc=list.map((d,i)=>{ const exact=(d.v/tot)*100, fl=Math.floor(exact); return {l:d.l,v:d.v,pct:d.v/tot,n:fl,rem:exact-fl,ci:i}; });
  let rem=100-alloc.reduce((s,a)=>s+a.n,0);
  alloc.slice().sort((p,q)=>q.rem-p.rem).forEach(a=>{ if(rem>0){ a.n++; rem--; } });
  const cells=[]; let idx=0;
  alloc.forEach(a=>{ for(let k=0;k<a.n;k++){ cells.push({i:idx,col:idx%10,row:Math.floor(idx/10),l:a.l,v:a.v,pct:a.pct,ci:a.ci,n:a.n}); idx++; } });
  return {items:alloc,cells,tot};
}
function enrichExt(res,opt){
  const c=res.cfg, M=res.M, ext={}, xs=c.x?res.sel.x.labels:[], t=c.chart;
  const base=patch=>Object.assign(clone(c),{overlay:'none',pick:{x:[],s:[]},compare:'none'},patch);
  const run=cc=>{ try{ return compute(cc); }catch(e){ console.warn('补算失败',e); return null; } };
  const enough=DS&&DS.span>=13;
  if((t==='waterfall')&&c.x&&!c.s&&M.additive&&enough){
    const r=run(base({s:null,topX:0,show:'value',compare:'yoy',cmpMode:'side'}));
    if(r&&r.prev){ const all=r.sel.x.labels.map((l,a)=>({l,d:(r.cur.vx[a]||0)-(r.prev.vx[a]||0),g:r.prev.vx[a]>0?r.cur.vx[a]/r.prev.vx[a]-1:NaN})).filter(d=>d.l!==OTHER&&Math.abs(d.d)>0);
      all.sort((p,q)=>Math.abs(q.d)-Math.abs(p.d)); const lim=+c.topX>0?+c.topX:15, keep=all.slice(0,lim), rest=all.slice(lim).reduce((s,d)=>s+d.d,0);
      keep.sort((p,q)=>q.d-p.d); if(Math.abs(rest)>0) keep.push({l:`其余 ${all.length-lim} 项`,d:rest,g:NaN});
      ext.waterfall={ok:true,start:r.prev.vt,end:r.cur.vt,items:keep,startLabel:r.cmp.base,endLabel:'本期'}; }
  }
  if((t==='slope'||t==='dumbbell')&&c.x&&!c.s&&enough){
    const sh=c.show==='value'?'value':'pct_total', r=run(base({s:null,show:sh,compare:'yoy',cmpMode:'side',pick:{x:xs.filter(l=>l!==OTHER),s:[]},topX:0}));
    if(r&&r.prev){ const lim=t==='slope'?12:20; const its=r.sel.x.labels.map((l,a)=>({l,cur:r.cur.vx[a],prev:r.prev.vx[a]})).filter(d=>d.l!==OTHER&&Number.isFinite(d.cur)&&Number.isFinite(d.prev)).sort((p,q)=>q.cur-p.cur).slice(0,lim);
      ext[t]={ok:its.length>0,items:its,kind:sh==='value'?M.fmt:'pct',prevLabel:r.cmp.base}; }
  }
  if(t==='pareto'&&c.x&&M.additive){
    const r=run(base({s:null,topX:0,show:'value'}));
    if(r){ const its=r.sel.x.labels.map((l,a)=>({l,v:r.cur.vx[a]})).filter(d=>d.l!==OTHER&&d.v>0).sort((p,q)=>q.v-p.v); const tot=its.reduce((s,d)=>s+d.v,0)||1; let acc=0, n80=0;
      its.forEach((d,i)=>{ acc+=d.v; d.cum=acc/tot; if(!n80&&d.cum>=0.8) n80=i+1; });
      const lim=Math.min(its.length,Math.max(30,Math.min(600,Math.ceil((n80||its.length)*1.25)))), shown=its.slice(0,lim);
      if(its.length>lim){ const rest=its.slice(lim).reduce((s2,d)=>s2+d.v,0); shown.push({l:`其余 ${its.length-lim} 项`,v:rest,cum:1,rest:true}); }
      ext.pareto={ok:its.length>1,items:shown,tot,n80:n80||its.length,all:its.length}; }
  }
  if(t==='season'||t==='polar'){
    const sh=c.show==='pct_total'?'pct_total':'value', r=run(base({x:'T_M',s:null,topX:0,show:sh,period:{k:'all'}}));
    if(r){ const ys=new Map(), cells=[]; r.sel.x.labels.forEach((l,a)=>{ const y=+String(l).slice(0,4), m=+String(l).slice(5,7)-1; if(!ys.has(y)) ys.set(y,{}); ys.get(y)[m]=r.cur.vx[a]; });
      const years=[...ys.keys()].sort((a,b)=>a-b); years.forEach((y,yi)=>{ for(let m=0;m<12;m++){ const v=ys.get(y)[m]; if(Number.isFinite(v)&&v!==0){ const pv=ys.has(y-1)?ys.get(y-1)[m]:NaN; cells.push([m,yi,v,Number.isFinite(pv)&&pv>0?v/pv-1:NaN]); } } });
      const label=sh==='value'?M.label:M.label+'份额', kind=sh==='value'?M.fmt:'pct';
      if(t==='season') ext.season={ok:cells.length>0,years,cells,kind,label};
      else{ const series=years.map(y=>({y,vals:Array.from({length:12},(_,m)=>{ const v=ys.get(y)[m]; return Number.isFinite(v)&&v!==0?v:null; })}));
        ext.polar={ok:series.length>0&&cells.length>0,years,series,kind,label}; } }
  }
  if(t==='radar'&&c.x&&!c.s){
    const hlL=String(c.hl||'').trim().toLowerCase();
    const rawNames=xs.filter(l=>l!==OTHER);
    let pick=rawNames.slice(0,6);
    if(hlL&&!pick.some(l=>String(l).toLowerCase()===hlL)){ const hit=rawNames.find(l=>String(l).toLowerCase()===hlL); if(hit) pick=pick.slice(0,5).concat([hit]); }
    if(pick.length>=2){
      const dims=[{id:'uShare',label:'销量份额',fmt:'pct',cfg:{measure:'units',show:'pct_total'}}];
      if(DS.cols.EUR){ dims.push({id:'eShare',label:'销额份额',fmt:'pct',cfg:{measure:'eur',show:'pct_total'}}); dims.push({id:'asp',label:'均价',fmt:'eur0',cfg:{measure:'asp',show:'value'}}); }
      if(DS.cols.MODEL){ dims.push({id:'models',label:'型号数',fmt:'int',cfg:{measure:'models',show:'value'}}); dims.push({id:'upm',label:'单型号产出',fmt:'int',cfg:{measure:'upm',show:'value'}}); }
      if(enough) dims.push({id:'yoy',label:'销量同比',fmt:'gr',yoy:1,cfg:{measure:'units',show:'value',compare:'yoy',cmpMode:'side'}});
      if(dims.length>=3){
        const maps=dims.map(d=>{ const r=run(base(Object.assign({s:null,topX:0,pick:{x:pick,s:[]}},d.cfg))); const mp=new Map();
          if(r) r.sel.x.labels.forEach((l,a)=>{ const v=d.yoy?(r.prev&&r.prev.vx[a]>0?r.cur.vx[a]/r.prev.vx[a]-1:NaN):r.cur.vx[a]; if(Number.isFinite(v)) mp.set(l,v); });
          return mp; });
        const stats=dims.map((d,di)=>{ const vs=pick.map(l=>maps[di].get(l)).filter(Number.isFinite);
          return {min:vs.length?Math.min(...vs):0,max:vs.length?Math.max(...vs):1}; });
        const items=pick.map(l=>{ const raw=dims.map((_,di)=>{ const v=maps[di].get(l); return Number.isFinite(v)?v:null; });
          const norm=dims.map((d,di)=>{ const v=raw[di]; if(v==null) return 0; const st=stats[di];
            if(d.yoy){ const lo=Math.min(st.min,-0.1), hi=Math.max(st.max,0.1); return Math.max(8,Math.min(100,((v-lo)/((hi-lo)||1))*90+10)); }
            return st.max>0?Math.max(0,Math.min(100,(v/st.max)*100)):0; });
          return {l,raw,norm}; });
        ext.radar={ok:items.length>=2,dims:dims.map(d=>({id:d.id,label:d.label,fmt:d.fmt})),items};
      }
    }
  }
  if(t==='pyramid'&&c.x){
    if(c.s){
      const ss0=res.sel.s.labels.filter(l=>l!==OTHER);
      if(ss0.length>=2){
        const b0=res.sel.s.labels.indexOf(ss0[0]), b1=res.sel.s.labels.indexOf(ss0[1]);
        const its=xs.map((l,a)=>({l,left:res.cur.v[a][b0]||0,right:res.cur.v[a][b1]||0})).filter(d=>d.l!==OTHER&&(d.left>0||d.right>0)).slice(0,20);
        const mx=Math.max(...its.flatMap(d=>[Math.abs(d.left),Math.abs(d.right)]),0)||1;
        ext.pyramid={ok:its.length>0,leftLabel:ss0[0],rightLabel:ss0[1],items:its,kind:res.show==='value'?M.fmt:'pct',max:mx,mode:'s'};
      }
    }else if(enough){
      const sh=c.show==='value'?'value':'pct_total', r=run(base({s:null,show:sh,compare:'yoy',cmpMode:'side',pick:{x:xs.filter(l=>l!==OTHER),s:[]},topX:0}));
      if(r&&r.prev){ const its=r.sel.x.labels.map((l,a)=>({l,left:r.prev.vx[a]||0,right:r.cur.vx[a]||0})).filter(d=>d.l!==OTHER&&(d.left>0||d.right>0)).slice(0,20);
        const mx=Math.max(...its.flatMap(d=>[Math.abs(d.left),Math.abs(d.right)]),0)||1;
        ext.pyramid={ok:its.length>0,leftLabel:r.cmp.base,rightLabel:'本期',items:its,kind:sh==='value'?M.fmt:'pct',max:mx,mode:'yoy'}; }
    }
  }
  if(t==='bullet'&&c.x&&!c.s){
    const sh=c.show==='value'?'value':'pct_total';
    const r=enough?run(base({s:null,show:sh,compare:'yoy',cmpMode:'side',pick:{x:xs.filter(l=>l!==OTHER),s:[]},topX:0})):null;
    const src=r||res, hasPrev=!!(r&&r.prev);
    const raw=src.sel.x.labels.map((l,a)=>({l,val:src.cur.vx[a],prev:hasPrev?src.prev.vx[a]:NaN})).filter(d=>d.l!==OTHER&&Number.isFinite(d.val)).slice(0,15);
    if(raw.length>=1){
      const mean=raw.reduce((s,d)=>s+d.val,0)/raw.length;
      const items=raw.map(d=>({l:d.l,val:d.val,target:hasPrev&&Number.isFinite(d.prev)?d.prev:mean}));
      const vals=items.map(d=>d.val).sort((p,q)=>p-q);
      const maxVal=Math.max(...items.flatMap(d=>[d.val,d.target]),0)*1.08||1;
      ext.bullet={ok:true,items,targetLabel:hasPrev?r.cmp.base:'均值',kind:sh==='value'?M.fmt:'pct',p25:quant(vals,0.25)||0,p75:quant(vals,0.75)||maxVal*0.75,maxVal};
    }
  }
  if(t==='waffle'&&c.x&&!c.s&&M.additive){
    const r=run(base({s:null,topX:0,show:'value'}));
    if(r){ const alloc=waffleAlloc(r.sel.x.labels.map((l,a)=>({l,v:r.cur.vx[a]})).filter(d=>d.l!==OTHER&&d.v>0));
      ext.waffle=Object.assign({ok:alloc.cells.length===100,fmt:M.fmt,label:M.label},alloc); }
  }
  if(t==='control'&&c.x&&F(c.x)&&F(c.x).kind==='time'&&!c.s){
    const k=res.show==='value'?M.fmt:'pct';
    const pts=xs.map((l,a)=>({l,a,v:res.cur.vx[a]})).filter(d=>d.l!==OTHER&&Number.isFinite(d.v));
    if(pts.length>=4){
      const mu=pts.reduce((s,d)=>s+d.v,0)/pts.length;
      const v2=pts.reduce((s,d)=>s+(d.v-mu)*(d.v-mu),0)/Math.max(1,pts.length-1);
      const sd=Math.sqrt(v2);
      const nonNeg=pts.every(d=>d.v>=0);
      const ucl=mu+2*sd, lcl=nonNeg?Math.max(0,mu-2*sd):mu-2*sd;
      let outHi=0, outLo=0;
      pts.forEach(d=>{ d.z=sd>0?(d.v-mu)/sd:0; d.state=d.v>ucl?'hi':d.v<lcl?'lo':'ok'; if(d.state==='hi') outHi++; else if(d.state==='lo') outLo++; });
      ext.control={ok:true,pts,mu,sd,ucl,lcl,kind:k,outHi,outLo};
    }
  }
  if(t==='upset'){
    const featCands=[['NOFROST','无霜'],['INVERTER','变频'],['DISPLAY','显示屏'],['ZERO','0°C保鲜'],['SMART','智能互联'],['WATER','饮水机'],['ICE','自动制冰']];
    const avail=featCands.filter(([k])=>DS.cols[k]&&DS.cols[k].kind==='cat');
    if(avail.length>=2){
      const [lo,hi]=resolvePeriod(c.period), {fb,fn}=filterSpecs(c,0), MKC=mktCol()?mktCol().codes:null, MK=mktCode();
      const U=col('UNITS').vals, byE=c.measure==='eur'&&!!DS.cols.EUR, V=byE?DS.cols.EUR.vals:U, mi=DS.mIdx;
      const NO_RE=/^(no|none|without|n\.?\s?a\.?|n\/a|unknown|not applicable|0|-|—|\(空\))$/i;
      const flags=avail.map(([k,lb])=>{ const colC=DS.cols[k]; return {k,lb,codes:colC.codes,ok:Uint8Array.from(colC.labels,s=>{ const st=String(s==null?'':s).trim(); return st&&!NO_RE.test(st)?1:0; }),tot:0}; });
      // 先统计每个配置的总量，取前 6 个有效配置
      let totScope=0;
      outerU1: for(let i=0;i<DS.n;i++){
        const m=mi[i]; if(m<lo||m>hi) continue; if(MK>=0&&MKC[i]!==MK) continue;
        for(const f of fb) if(!pass(f,i)) continue outerU1; for(const f of fn) if(!pass(f,i)) continue outerU1;
        const v=V[i]>0?V[i]:0; if(!(v>0)) continue;
        totScope+=v;
        for(let j=0;j<flags.length;j++) if(flags[j].ok[flags[j].codes[i]]) flags[j].tot+=v;
      }
      const sets=flags.filter(f=>f.tot>0).sort((a,b)=>b.tot-a.tot).slice(0,6);
      if(sets.length>=2&&totScope>0){
        const combMap=new Map();
        outerU2: for(let i=0;i<DS.n;i++){
          const m=mi[i]; if(m<lo||m>hi) continue; if(MK>=0&&MKC[i]!==MK) continue;
          for(const f of fb) if(!pass(f,i)) continue outerU2; for(const f of fn) if(!pass(f,i)) continue outerU2;
          const v=V[i]>0?V[i]:0; if(!(v>0)) continue;
          let mask=0; for(let j=0;j<sets.length;j++) if(sets[j].ok[sets[j].codes[i]]) mask|=(1<<j);
          combMap.set(mask,(combMap.get(mask)||0)+v);
        }
        const combos=[...combMap.entries()].filter(([m,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,12).map(([mask,v])=>{
          const bits=[]; for(let j=0;j<sets.length;j++) if(mask&(1<<j)) bits.push(j);
          return {mask,bits,v,share:v/totScope,label:bits.length?bits.map(j=>sets[j].lb).join(' + '):'基础款（无上述配置）'};
        });
        ext.upset={ok:combos.length>=1,sets:sets.map(s=>({key:s.k,label:s.lb,v:s.tot,share:s.tot/totScope})),combos,tot:totScope,fmt:byE?'eur':'int',label:byE?'销售额':'销量'};
      }
    }
  }
  if(t==='parcats'&&c.x&&M.additive&&!(res.cmp&&res.prev)){
    const wantKeys=[c.x]; if(c.s&&!wantKeys.includes(c.s)) wantKeys.push(c.s);
    const pool=['COUNTRY','GROUPF','SEGG','FB','PB','EEC','SEG'];
    for(const pk of pool){
      if(wantKeys.length>=3) break;
      if(wantKeys.includes(pk)||!F(pk)) continue;
      if(pk==='COUNTRY'&&(!mktCol()||mktCol().labels.length<2||CUR_MKT!=='ALL')) continue;
      wantKeys.push(pk);
    }
    if(wantKeys.length>=2){
      const [lo,hi]=resolvePeriod(c.period), {fb,fn}=filterSpecs(c,0), MKC=mktCol()?mktCol().codes:null, MK=mktCode();
      const U=col('UNITS').vals, byE=c.measure==='eur'&&!!DS.cols.EUR, V=byE?DS.cols.EUR.vals:U, mi=DS.mIdx;
      const dims=wantKeys.map(k=>({key:k,label:fieldName(k),d:dim(k,0,c.bins)}));
      const stageTot=dims.map(dm=>new Float64Array(dm.d.labels.length));
      let totScope=0;
      outerP1: for(let i=0;i<DS.n;i++){
        const m=mi[i]; if(m<lo||m>hi) continue; if(MK>=0&&MKC[i]!==MK) continue;
        for(const f of fb) if(!pass(f,i)) continue outerP1; for(const f of fn) if(!pass(f,i)) continue outerP1;
        const v=V[i]>0?V[i]:0; if(!(v>0)) continue;
        totScope+=v;
        for(let s=0;s<dims.length;s++) stageTot[s][dims[s].d.codes[i]]+=v;
      }
      if(totScope>0){
        const keepSets=dims.map((dm,s)=>{
          const arr=dm.d.labels.map((lb,ci)=>({ci,lb,v:stageTot[s][ci]})).filter(x=>x.v>0&&x.lb!==EMPTY).sort((a,b)=>b.v-a.v);
          return new Set(arr.slice(0,6).map(x=>x.ci));
        });
        const edgeMaps=Array.from({length:dims.length-1},()=>new Map());
        outerP2: for(let i=0;i<DS.n;i++){
          const m=mi[i]; if(m<lo||m>hi) continue; if(MK>=0&&MKC[i]!==MK) continue;
          for(const f of fb) if(!pass(f,i)) continue outerP2; for(const f of fn) if(!pass(f,i)) continue outerP2;
          const v=V[i]>0?V[i]:0; if(!(v>0)) continue;
          const names=dims.map((dm,s)=>{ const ci=dm.d.codes[i]; const lb=keepSets[s].has(ci)?dm.d.labels[ci]:'其余'; return `${s}::${lb}`; });
          for(let s=0;s<dims.length-1;s++){
            const ek=names[s]+'\t'+names[s+1];
            edgeMaps[s].set(ek,(edgeMaps[s].get(ek)||0)+v);
          }
        }
        const nodeSet=new Set(), links=[];
        edgeMaps.forEach(mp=>mp.forEach((v,ek)=>{
          if(!(v>0)) return;
          const [src,tgt]=ek.split('\t'); nodeSet.add(src); nodeSet.add(tgt);
          links.push({source:src,target:tgt,value:v});
        }));
        const nodes=[...nodeSet].map(n=>{ const [si,lb]=n.split('::'); return {name:n,stage:+si,labelText:lb}; });
        ext.parcats={ok:nodes.length>=2&&links.length>0,stages:dims.map(d=>({key:d.key,label:d.label})),nodes,links,tot:totScope,fmt:byE?'eur':'int',label:byE?'销售额':'销量'};
      }
    }
  }
  if(['scatter','histogram','boxplot','ladder','lifecycle','ecdf','ridgeline','violin','parallel','density','splom','hexbin','errorbar'].includes(t)&&DS.cols.MODEL){
    const mr=modelRank(c,[]), rows=mr?mr.rows.filter(r=>r.u>0):[], E=!!DS.cols.EUR;
    const priced=rows.filter(r=>Number.isFinite(r.asp)&&r.asp>0);
    if(t==='scatter'&&E&&priced.length>=3) ext.scatter={ok:true,pts:priced.slice(0,1500).map(r=>({model:r.model,brand:r.brand,group:r.group,seg:r.seg,u:r.u,asp:r.asp})),maxU:Math.max(...priced.map(r=>r.u)),minU:Math.min(...priced.map(r=>r.u))};
    if(t==='histogram'&&E&&priced.length>=3){ const a=priced.map(r=>r.asp).sort((p,q)=>p-q), lo=quant(a,0.02), hi=quant(a,0.98), steps=[10,20,25,50,100,200,250,500,1000];
      const w=steps.find(s=>(hi-lo)/s<=24)||1000, b0=Math.floor(lo/w)*w, nb=Math.max(1,Math.ceil((hi-b0)/w)), bins=Array.from({length:nb},(_,i)=>({lo:b0+i*w,hi:b0+(i+1)*w,n:0,u:0}));
      priced.forEach(r=>{ const i=Math.min(nb-1,Math.max(0,Math.floor((r.asp-b0)/w))); bins[i].n++; bins[i].u+=r.u; }); const med=quant(a,0.5);
      ext.histogram={ok:true,bins,U:priced.reduce((s,r)=>s+r.u,0)||1,median:med,medIdx:Math.min(nb-1,Math.max(0,Math.floor((med-b0)/w)))}; }
    if((t==='boxplot'||t==='ladder')&&E&&c.x&&XFIELD[c.x]){
      const fk=XFIELD[c.x], want=xs.filter(l=>l!==OTHER), groups=(want.length?want:[...new Set(priced.map(r=>String(r[fk])))]).slice(0,25), gi=new Map(groups.map((g,i)=>[String(g),i]));
      const by=groups.map(()=>[]); priced.forEach(r=>{ const i=gi.get(String(r[fk])); if(i!=null) by[i].push(r); });
      if(t==='boxplot'){ const out=[]; const gs=groups.map((l,i)=>{ const a=by[i].map(r=>r.asp).sort((p,q)=>p-q); if(!a.length) return {l,n:0,box:[NaN,NaN,NaN,NaN,NaN],wavg:NaN};
          const q1=quant(a,0.25), q3=quant(a,0.75), iqr=q3-q1, lo=q1-1.5*iqr, hi=q3+1.5*iqr, inn=a.filter(v=>v>=lo&&v<=hi);
          by[i].forEach(r=>{ if(r.asp<lo||r.asp>hi) out.push({g:i,v:r.asp,model:r.model}); });
          const U=by[i].reduce((s,r)=>s+r.u,0), Ev=by[i].reduce((s,r)=>s+r.u*r.asp,0);
          return {l,n:a.length,box:[inn[0],q1,quant(a,0.5),q3,inn[inn.length-1]],wavg:U>0?Ev/U:NaN}; }).filter(g=>g.n>0);
        ext.boxplot={ok:gs.length>0,groups:gs,out:out.slice(0,400)}; }
      else{ const pts=[]; by.forEach((arr,g)=>arr.slice(0,300).forEach(r=>pts.push({g,model:r.model,asp:r.asp,u:r.u,seg:r.seg}))); ext.ladder={ok:pts.length>0,groups:groups.map(String),pts,maxU:Math.max(1,...pts.map(d=>d.u))}; }
    }
    if(t==='density'&&E&&priced.length>=3){
      const allA=priced.map(r=>r.asp).sort((p,q)=>p-q), q02=quant(allA,0.02), q98=quant(allA,0.98), pad=Math.max((q98-q02)*0.06,20);
      const lo=Math.max(0,Math.floor(q02-pad)), hi=Math.ceil(q98+pad);
      if(c.x&&XFIELD[c.x]&&c.x!=='MODEL'){
        const fk=XFIELD[c.x], hlL=String(c.hl||'').trim().toLowerCase(), want=xs.filter(l=>l!==OTHER);
        let groups=(want.length?want:[...new Set(priced.map(r=>String(r[fk])))]).slice(0,5);
        if(hlL&&!groups.some(g=>String(g).toLowerCase()===hlL)){ const hit=want.find(g=>String(g).toLowerCase()===hlL); if(hit) groups=groups.slice(0,4).concat([hit]); }
        const gs=groups.map(g=>{ const arr=priced.filter(r=>String(r[fk])===String(g)); if(arr.length<2) return null;
          const asps=arr.map(r=>r.asp).sort((p,q)=>p-q), us=arr.map(r=>r.u), U=us.reduce((s,v)=>s+v,0)||1;
          return {l:String(g),n:arr.length,med:quant(asps,0.5),wavg:arr.reduce((s,r)=>s+r.asp*r.u,0)/U,curve:kdeCurve(arr.map(r=>r.asp),us,lo,hi,56)};
        }).filter(Boolean);
        ext.density={ok:gs.length>0,grouped:true,lo,hi,groups:gs};
      }else{
        const us=priced.map(r=>r.u), U=us.reduce((s,v)=>s+v,0)||1;
        ext.density={ok:true,grouped:false,lo,hi,groups:[{l:'全部型号',n:priced.length,med:quant(allA,0.5),wavg:priced.reduce((s,r)=>s+r.asp*r.u,0)/U,curve:kdeCurve(priced.map(r=>r.asp),us,lo,hi,56)}]};
      }
    }
    if(t==='errorbar'&&E&&c.x&&XFIELD[c.x]&&priced.length>=3){
      const fk=XFIELD[c.x], want=xs.filter(l=>l!==OTHER), groups=(want.length?want:[...new Set(priced.map(r=>String(r[fk])))]).slice(0,15);
      const gs=groups.map(g=>{ const arr=priced.filter(r=>String(r[fk])===String(g)); if(arr.length<2) return null;
        const us=arr.map(r=>r.u), U=us.reduce((s,v)=>s+v,0)||1;
        const mean=arr.reduce((s,r)=>s+r.asp*r.u,0)/U;
        const sd=Math.sqrt(arr.reduce((s,r)=>s+r.u*(r.asp-mean)*(r.asp-mean),0)/U);
        const asps=arr.map(r=>r.asp).sort((p,q)=>p-q);
        return {l:String(g),n:arr.length,u:U,mean,sd,lo:Math.max(0,mean-sd),hi:mean+sd,p25:quant(asps,0.25),p75:quant(asps,0.75)};
      }).filter(Boolean);
      ext.errorbar={ok:gs.length>0,groups:gs};
    }
    if(t==='hexbin'&&E&&priced.length>=10){
      const asps=priced.map(r=>r.asp).sort((p,q)=>p-q), xLo=Math.max(0,Math.floor(quant(asps,0.01))), xHi=Math.ceil(quant(asps,0.98)*1.04)||1000;
      const ys=priced.map(r=>Math.log10(Math.max(1,r.u))), yLo=Math.floor(Math.min(...ys)*10)/10, yHi=Math.ceil(Math.max(...ys)*10)/10+0.1;
      const nx=15, ny=9, dx=(xHi-xLo)/nx||50, dy=(yHi-yLo)/ny||0.3, rx=dx*0.56, ry=dy*0.58;
      const map=new Map();
      priced.forEach(r=>{
        const px=Math.min(xHi,Math.max(xLo,r.asp)), py=Math.log10(Math.max(1,r.u));
        const row=Math.max(0,Math.min(ny-1,Math.round((py-yLo)/dy)));
        const shift=(row%2)*0.5;
        const col=Math.max(0,Math.min(nx-1,Math.round((px-xLo)/dx-shift)));
        const key=`${col},${row}`;
        let b=map.get(key);
        if(!b){ b={col,row,cx:xLo+(col+shift)*dx,cy:yLo+row*dy,count:0,units:0,sumAsp:0,topModel:'',topU:-1,aspMin:Infinity,aspMax:-Infinity}; map.set(key,b); }
        b.count++; b.units+=r.u; b.sumAsp+=r.asp; if(r.asp<b.aspMin) b.aspMin=r.asp; if(r.asp>b.aspMax) b.aspMax=r.asp;
        if(r.u>b.topU){ b.topU=r.u; b.topModel=r.model; }
      });
      const bins=[...map.values()].map(b=>Object.assign(b,{avgAsp:b.sumAsp/b.count}));
      ext.hexbin={ok:bins.length>0,bins,xLo:xLo-rx,xHi:xHi+rx,yLo:yLo-ry,yHi:yHi+ry,rx,ry,totalModels:priced.length,maxCnt:Math.max(1,...bins.map(b=>b.count))};
    }
    if(t==='splom'&&rows.length>=10){
      const top=rows.slice(0,180);
      const cands=[
        {key:'asp',label:'均价 (€)',short:'均价',fmt:'eur0'},
        {key:'u',label:'销量 (台)',short:'销量',fmt:'int'},
        {key:'vol',label:'容积 (L)',short:'容积',fmt:'int'},
        {key:'height',label:'高度 (cm)',short:'高度',fmt:'num'},
        {key:'width',label:'宽度 (cm)',short:'宽度',fmt:'num'},
      ];
      const axes=cands.filter(ax=>top.filter(r=>Number.isFinite(+r[ax.key])&&+r[ax.key]>0).length>=10).slice(0,4);
      if(axes.length>=3){
        const pts=top.map(r=>({model:r.model,brand:r.brand||'',cat:r.segg||r.group||'其他',vals:axes.map(ax=>{ const v=+r[ax.key]; return Number.isFinite(v)&&v>0?v:null; })}))
          .filter(it=>it.vals.every(v=>v!=null));
        if(pts.length>=10){
          const N=axes.length, cats=[...new Set(pts.map(p=>p.cat))].slice(0,6);
          const corrs=Array.from({length:N},()=>new Array(N).fill(1));
          for(let i=0;i<N;i++) for(let j=i+1;j<N;j++){
            const xs2=pts.map(p=>p.vals[i]), ys2=pts.map(p=>p.vals[j]);
            const mx=xs2.reduce((a,b)=>a+b,0)/pts.length, my=ys2.reduce((a,b)=>a+b,0)/pts.length;
            let num=0, dx2=0, dy2=0;
            for(let k=0;k<pts.length;k++){ const a=xs2[k]-mx, b=ys2[k]-my; num+=a*b; dx2+=a*a; dy2+=b*b; }
            const r=dx2>0&&dy2>0?num/Math.sqrt(dx2*dy2):0;
            corrs[i][j]=corrs[j][i]=r;
          }
          const hists=axes.map((ax,i)=>{
            const vs=pts.map(p=>p.vals[i]), lo=Math.min(...vs), hi=Math.max(...vs), nb=10, step=(hi-lo)/nb||1;
            const cnt=new Array(nb).fill(0); vs.forEach(v=>{ cnt[Math.min(nb-1,Math.floor((v-lo)/step))]++; });
            return {lo,hi,cnt};
          });
          ext.splom={ok:true,axes,pts,corrs,hists,cats};
        }
      }
    }
    if(t==='ecdf'&&E&&priced.length>=3){
      const mkEcdf=(arr,name)=>{ const s=arr.slice().sort((p,q)=>p.asp-q.asp), U=s.reduce((t2,r)=>t2+r.u,0)||1, N=s.length;
        let accU=0, p25=NaN, p50=NaN, p80=NaN; const raw=[];
        s.forEach((r,i)=>{ accU+=r.u; const cu=accU/U, cn=(i+1)/N;
          if(!Number.isFinite(p25)&&cu>=0.25) p25=r.asp; if(!Number.isFinite(p50)&&cu>=0.5) p50=r.asp; if(!Number.isFinite(p80)&&cu>=0.8) p80=r.asp;
          raw.push([r.asp,cu,cn]); });
        const step=Math.max(1,Math.floor(raw.length/120)); const pts=raw.filter((_,i)=>i===0||i===raw.length-1||i%step===0);
        return {name,pts,p25,p50,p80,n:N,U}; };
      if(c.x&&XFIELD[c.x]&&c.x!=='MODEL'){
        const fk=XFIELD[c.x], want=xs.filter(l=>l!==OTHER), groups=(want.length?want:[...new Set(priced.map(r=>String(r[fk])))]).slice(0,6);
        const series=groups.map(g=>mkEcdf(priced.filter(r=>String(r[fk])===String(g)),String(g))).filter(s=>s.n>=2);
        ext.ecdf={ok:series.length>0,grouped:true,series};
      }else{
        const s=mkEcdf(priced,'全部型号');
        ext.ecdf={ok:true,grouped:false,series:[s],p25:s.p25,p50:s.p50,p80:s.p80,n:s.n,U:s.U};
      }
    }
    if((t==='ridgeline'||t==='violin')&&E&&c.x&&XFIELD[c.x]&&priced.length>=3){
      const fk=XFIELD[c.x], lim=t==='ridgeline'?10:12, want=xs.filter(l=>l!==OTHER);
      const groups=(want.length?want:[...new Set(priced.map(r=>String(r[fk])))]).slice(0,lim);
      const gi=new Map(groups.map((g,i)=>[String(g),i])), by=groups.map(()=>[]);
      priced.forEach(r=>{ const i=gi.get(String(r[fk])); if(i!=null) by[i].push(r); });
      const allA=by.flat().map(r=>r.asp).sort((p,q)=>p-q);
      if(allA.length>=3){
        const q02=quant(allA,0.02), q98=quant(allA,0.98), pad=Math.max((q98-q02)*0.06,20);
        const lo=Math.max(0,Math.floor(q02-pad)), hi=Math.ceil(q98+pad);
        const gs=groups.map((l,i)=>{ const arr=by[i]; if(arr.length<2) return null;
          const asps=arr.map(r=>r.asp).sort((p,q)=>p-q), us=arr.map(r=>r.u), U=us.reduce((s,v)=>s+v,0)||1;
          const wavg=arr.reduce((s,r)=>s+r.asp*r.u,0)/U;
          return {l:String(l),n:arr.length,q1:quant(asps,0.25),med:quant(asps,0.5),q3:quant(asps,0.75),wavg,curve:kdeCurve(arr.map(r=>r.asp),us,lo,hi,48)};
        }).filter(Boolean);
        ext[t]={ok:gs.length>0,lo,hi,groups:gs};
      }
    }
    if(t==='parallel'&&rows.length>=3){
      const top=rows.slice(0,200);
      const cands=[
        {key:'asp',label:'均价 (€)',fmt:'eur0'},
        {key:'u',label:'销量 (台)',fmt:'int'},
        {key:'vol',label:'容积 (L)',fmt:'int'},
        {key:'height',label:'高度 (cm)',fmt:'num'},
        {key:'width',label:'宽度 (cm)',fmt:'num'},
        {key:'pidx',label:'型号 PI',fmt:'int'},
      ];
      const axes=cands.filter(ax=>top.filter(r=>Number.isFinite(+r[ax.key])&&+r[ax.key]>0).length>=5);
      if(axes.length>=3){
        const items=top.map(r=>({model:r.model,brand:r.brand||'其他',group:r.group||'其他',seg:r.seg||'',vals:axes.map(ax=>{ const v=+r[ax.key]; return Number.isFinite(v)&&v>0?v:null; })}))
          .filter(it=>it.vals.filter(v=>v!=null).length>=3);
        ext.parallel={ok:items.length>=3,axes,items};
      }
    }
    if(t==='lifecycle'){ const lim=Math.min(40,+c.topX>0?+c.topX:20), [lo,hi]=resolvePeriod(c.period);
      const items=rows.slice(0,lim).map(r=>{ const info=modelInfo(r.model); if(!info) return null; const mu=info.mu; let f=-1,l=-1,m=0; for(let i=0;i<mu.length;i++) if(mu[i]>0){ if(f<0) f=i; l=i; m++; }
        return f<0?null:{model:r.model,brand:r.brand,seg:r.seg,u:r.u,first:f,last:l,months:m}; }).filter(Boolean);
      ext.lifecycle={ok:items.length>0,items,span:DS.span,lo,hi,ym:i=>ymOfA(DS.baseA+i)}; }
  }
  // 迷你走势：数据表每行近 12 个月（分组不是时间、没有区分时）
  if(opt&&opt.spark&&c.x&&!c.s&&F(c.x)&&F(c.x).kind!=='time'&&DS.span>=3){
    const hi=res.hi, lo=Math.max(0,hi-11), r=run(base({s:'T_M',topS:0,show:'value',period:{k:'custom',from:ymOfA(DS.baseA+lo),to:ymOfA(DS.baseA+hi)},pick:{x:xs.filter(l=>l!==OTHER),s:[]},topX:0}));
    if(r){ const ax=new Map(r.sel.x.labels.map((l,a)=>[l,a])); res.spark=xs.map(l=>{ const a=ax.get(l); return a==null?null:r.sel.s.labels.map((_,b)=>r.cur.raw[a][b]||0); }); res.sparkFrom=ymText(ymOfA(DS.baseA+lo)); res.sparkN=hi-lo+1; }
  }
  res.ext=ext; return res;
}
const sparkSvg=(a,w,hh)=>{ if(!a||a.length<2) return ''; w=w||72; hh=hh||18; const mx=Math.max(...a), mn=Math.min(...a), r=mx-mn||1; const pts=a.map((v,i)=>`${(i/(a.length-1)*w).toFixed(1)},${(hh-2-(v-mn)/r*(hh-4)).toFixed(1)}`).join(' ');
  const up=a[a.length-1]>=a[0]; return `<svg class="spark" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}"><polyline points="${pts}" fill="none" stroke="${up?'var(--up)':'var(--down)'}" stroke-width="1.4" stroke-linejoin="round"/></svg>`; };
/* 图表类型说明（使用说明 → 图表类型说明） */
const CHART_GUIDE=[
  ['基础','自动','按分组和区分自动选合适的图','不用设','—'],
  ['基础','竖柱 / 横条','比较各项大小；项多、名称长时用横条','分组','各品牌销量'],
  ['基础','折线 / 面积','看走势；面积还能看构成','分组 = 月','月度销量、各集团份额走势'],
  ['基础','表格','只看表格','任意','—'],
  ['基础','棒棒糖','细杆 + 圆点替代实心柱，项多或数值相近时更清爽','分组，不要组内区分','前 20 品牌均价 / 份额排行'],
  ['基础','点图','同轴圆点横向对比多个系列，不强制从 0 开始，特别适合均价与 PI 对标','分组（+ 可选组内区分）','各品牌在 4 国的均价横向点图'],
  ['基础','误差棒','每组型号均价的销量加权均值 ± 标准差（含 P25–P75 内带），评估定价离散度','分组 = 品牌 / 集团 / 分类 / 大类 / F/B / 能效','主要品牌均价均值与波动区间'],
  ['基础','子弹','主条 = 本期值，竖线 = 去年同期/均值基准，灰带 = 参照区间','分组，不要组内区分','各集团 / 分类同比达标评估'],
  ['基础','雷达','5–6 项核心指标归一化轮廓，一眼看出综合优劣势','分组，不要组内区分','前 5 大集团综合竞争力画像'],
  ['结构','堆叠柱 / 堆叠条','总量 + 内部构成','分组 + 组内区分','品牌 × 分类'],
  ['结构','环形','占比，项少（6 个以内）时用','分组，可加总的指标','前 5 大集团份额'],
  ['结构','华夫饼','10×10 百格矩阵：每 100 份里占几份，汇报极直观','分组，可加总的指标','集团 / 能效等级百格占比'],
  ['结构','树图','面积 = 大小，可看两层','分组（+ 区分）','集团 → 品牌'],
  ['结构','旭日','内圈 = 分组，外圈 = 区分，一圈圈展开','分组 + 区分，可加总的指标','集团 → 品牌 → 份额'],
  ['结构','冰柱','矩形分层条带自上而下展开，比旭日图更易精确读取比例','分组（+ 区分），可加总的指标，不能对比','集团 → 分类大类分层拆解'],
  ['结构','桑基','带宽 = 流量，展示分组流向组内区分的路径与去向','分组 + 组内区分，可加总的指标','集团 → 分类大类 / 价格段流向'],
  ['结构','平行类别','3 层以上多级分类流向，自动串接关键结构维度','分组，可加总的指标，不能对比','国家 → 集团 → 分类大类流向'],
  ['结构','配置交集 (UpSet)','展示无霜/变频/显示屏/0°C/智能/饮水/制冰等多重配置组合的交集规模','不用设分组（自动识别配置列）','核心卖点组合覆盖了多少销量'],
  ['结构','马赛克','柱宽 = 每组大小，柱内 = 构成','分组 + 区分，不能对比','品牌 × 分类'],
  ['结构','热力','两个维度交叉的强弱','分组 + 区分','分类 × 价格段'],
  ['结构','气泡矩阵','每格实心圆 = 额占比，虚线圈 = 量占比','分组 + 区分；排序选「按均价」','分类大类 × ASP 段'],
  ['结构','国家地图','按国家地理轮廓着色对比各国指标，支持缩放与点击下钻','分组 = 国家，不要组内区分','欧洲 4 国销量 / 份额 / 均价对比'],
  ['结构','气泡地图','柔和政区底图 + 按量/额面积缩放的地理气泡，避免国家面积掩盖真实体量','分组 = 国家，不要组内区分','欧洲各国销量规模与同比涨跌气泡'],
  ['变化','同时看（不是图类型）','一张图再看最多 4 个指标：份额变化、增长率、份额、均价、销量等，每个一栏','句子里的「同时看 ▾」','集团份额 + 份额变化 + 均价'],
  ['变化','控制图','按时间监控指标走势、均值中线与 ±2σ 波动警戒带，标红异常月份','分组 = 月 / 季，不要组内区分，至少 4 期','识别均价或销量异常波动月'],
  ['变化','瀑布','去年同期 → 各项增减 → 本期，看增长从哪来','分组，可加总的指标，≥13 个月','各品牌对销量增长的贡献'],
  ['变化','斜率','每项一条线：去年同期 → 本期，看谁升谁降','分组，≥13 个月','品牌份额 2024 → 2025'],
  ['变化','哑铃','每项两个点连一条线：去年同期 vs 本期','分组，≥13 个月','集团份额今年 vs 去年'],
  ['变化','排名变化','每月排名起伏','分组 = 月 + 组内区分','前 10 品牌按月排名'],
  ['变化','河流','多类别面积围绕中心线展开，看品类/能效潮汐更替','分组 = 月 + 组内区分，可加总的指标','能效等级月度更替潮汐'],
  ['变化','季节热力','行 = 年、列 = 1–12 月，看旺季淡季','不用设分组（按月汇总）','每年每月销量'],
  ['变化','极坐标季节','1–12 月环形极坐标按年叠绘，直观对比周期峰谷','不用设分组（按月汇总）','多年度旺淡季循环轮廓'],
  ['变化','风玫瑰图','极坐标扇区堆叠条形：按 1–12 月或分类方位角展示分层构成与旺淡季强度','分组（常用月 / 分类大类）+ 可选区分，可加总指标，不能对比','1–12 月 × 能效等级 / 分类大类玫瑰图'],
  ['变化','气泡','横轴份额、纵轴同比增长、大小 = 规模','分组，≥13 个月','集团竞争格局'],
  ['对比','小多图','按区分拆成一格一张，坐标统一','分组 + 组内区分','4 个国家各一张月度走势'],
  ['对比','镜像对比','左右背靠背水平条形，一眼看清两组结构偏差','分组 + 2 组区分（或 ≥13 个月同比）','自由式 vs 嵌入式各价格段对比'],
  ['分布','帕累托','从大到小排，累计到 80% 要多少项','分组，可加总的指标','型号 / 品牌集中度'],
  ['分布','直方图','型号均价分布（型号数）','不用设分组','市场上型号集中在哪个价位'],
  ['分布','密度图','单轴叠加 1–5 组半透明平滑核密度曲线，直观对比价格带重叠与错位','不用设分组（或按品牌/集团/分类分组）','Haier vs Beko vs BSH 均价分布重叠'],
  ['分布','累积分布（ECDF）','按均价累计销量占比阶梯线，直读 P50 / P80 成交价与阈值以下占比','不用设分组（或按品牌/分类分组叠绘）','€500 以下占多少销量'],
  ['分布','箱线','每组里型号均价的分布：中位、四分位、离群','分组 = 品牌 / 集团 / 分类 / 分类大类 / F/B / 能效','各品牌价格带宽度'],
  ['分布','山脊','多组型号均价核密度曲线纵向叠放，看双峰分布与价格上移','分组 = 品牌 / 集团 / 分类 / 分类大类 / F/B / 能效','主要品牌价格带形态对比'],
  ['分布','小提琴','左右对称密度轮廓 + 中位数/四分位，箱线图升级版','分组 = 品牌 / 集团 / 分类 / 分类大类 / F/B / 能效','各品牌价格带胖瘦与双峰'],
  ['型号','散点','每个点一个型号：横轴均价、纵轴销量','不用设分组','哪些型号又贵又好卖'],
  ['型号','六边形分箱','将大量型号的均价 × 销量划成六边形按密度着色，解决散点重叠','不用设分组（需型号和销售额）','上千款型号的量价主战区热区'],
  ['型号','散点图矩阵','一屏展示均价 / 销量 / 容积 / 高度两两散点相关性（含 r 系数与直方图）','不用设分组（取销量前 180 型号）','探索价格与容积/高度的关联规律'],
  ['型号','价格梯','每行一个品牌，点 = 型号的均价，点大小 = 销量','分组 = 品牌 / 集团 / 分类 / 分类大类','品牌定价对标'],
  ['型号','平行坐标','每轴一项规格（均价/销量/容积/高/宽/PI），支持在轴上直接刷选','不用设分组（销量前 200 型号）','刷选 >400L 且 <€800 的主力机型'],
  ['型号','型号生命周期','每个型号从第一个有销量的月到最近一个','不用设分组（取销量前 N 个型号）','新品节奏、老型号退出'],
  ['表格','迷你走势','数据表每行一条近 12 个月走势（数据不足 12 个月时按实际月数）；型号榜也有','分组不是月、没有区分时自动显示','—'],
];
function openChartGuide(){
  $('#modal .modal-box').classList.add('xl');
  let last='';
  $('#modalBody').innerHTML=`<h2>图表类型说明</h2><p class="note" style="margin:0 0 10px;line-height:1.7">在图表栏「图表 ▾」里选。<b>常用</b>的 8 种放在最前面（下表标 ★），其余按类别直接展示在下方「更多图表」区域。<b>灰色</b> = 按当前的分组 / 组内区分 / 对比 / 指标画不了，鼠标放上去或点一下会说缺什么（比如「需要分组 = 月 + 组内区分」），改好设置后就能选。「≥13 个月」= 要能算同比。型号级的图（散点、直方图、箱线、价格梯、生命周期）需要数据里有型号和销售额。</p>
    <div class="rules-wrap" style="max-height:66vh"><table class="rules chart-guide"><thead><tr><th>类别</th><th>图</th><th>适合回答的问题</th><th>怎么设置</th><th>例子</th></tr></thead><tbody>
    ${CHART_GUIDE.map(([g,n,q,how,ex])=>{ const gg=g===last?'':g; last=g; const star=/^(自动|竖柱|折线|表格|堆叠柱|瀑布|哑铃)/.test(n)?'★ ':''; return `<tr><td class="note">${esc(gg)}</td><td><b>${star}${esc(n)}</b></td><td>${esc(q)}</td><td>${esc(how)}</td><td class="note">${esc(ex)}</td></tr>`; }).join('')}</tbody></table></div>`;
  $('#modal').hidden=false;
}
/* ---------- 3.5.0「同时看」：一个入口管「柱子画什么」（本期 / 并排 / 只看变化）和「旁边再看」的指标（最多 4 个） ----------
   旁边再看的指标存在 STATE.extras（按选择顺序）；overlay 保留为第一个，兼容 3.4.x 的设置码和项目。 */
const EXTRA_MAX=4;
const EXTRAS={share:{short:'份额',kind:'pct'},sharechg:{short:'份额变化',kind:'pp',chg:1},yoy:{short:'增长率',kind:'gr',chg:1},asp:{short:'均价',kind:'eur0',measure:'asp'},units:{short:'销量',measure:'units'},eur:{short:'销售额',measure:'eur'},models:{short:'型号数',measure:'models'},
  primg:{short:'首位度（按集团）',kind:'x1',prim:'g'},primb:{short:'首位度（按品牌）',kind:'x1',prim:'b'}};   /* 3.9.0：每组第一名 ÷ 第二名 */
const OVERLAY=Object.assign({none:{short:'无'}},EXTRAS);   // 旧名字：设置码 overlay 仍然接受这些值
const OVERLAY_ALIAS={'无':'none','不叠加':'none','份额':'share','占比':'share','同比':'yoy','同比增长':'yoy','同比增长率':'yoy','增长率':'yoy','环比增长率':'yoy','份额变化':'sharechg','份额同比':'sharechg','均价':'asp','销量':'units','销售额':'eur','型号数':'models','首位度':'primg','首位度（按集团）':'primg','首位度（按品牌）':'primb'};
const CHG_OVERLAY=new Set(['yoy','sharechg']);
const extrasOf=c=>!c?[]:Array.isArray(c.extras)?c.extras.filter(k=>EXTRAS[k]):(c.overlay&&EXTRAS[c.overlay]?[c.overlay]:[]);
function setExtras(list){ STATE.extras=[...new Set(list.filter(k=>EXTRAS[k]))].slice(0,EXTRA_MAX); STATE.overlay=STATE.extras[0]||'none'; }
const baseWord=c=>(c&&c.chgBase==='mom')?'环比':'同比';
const primKey=k=>EXTRAS[k]&&EXTRAS[k].prim==='b'?'BRAND':(F('GROUPF')?'GROUPF':F('GROUP')?'GROUP':null);
const primWord=(c)=>(c&&c.measure==='eur'&&DS&&DS.cols&&DS.cols.EUR)?'销额':'销量';
function extraLabel(k,M,c){
  if(EXTRAS[k]&&EXTRAS[k].prim) return `首位度（按${EXTRAS[k].prim==='b'?'品牌':'集团'}·${primWord(c)}）`;
  if(k==='share') return M&&!M.share?'销量份额':'份额';
  if(k==='sharechg') return `份额变化（${baseWord(c)}）`;
  if(k==='yoy') return baseWord(c)+'增长率';
  const m=measure(EXTRAS[k].measure); return m?m.label:EXTRAS[k].short;
}
const extraKind=k=>EXTRAS[k].kind||((measure(EXTRAS[k].measure)||{}).fmt)||'num';
function overlayWhy(res,k){   // 这个指标现在不能加的原因（能加返回空）
  const c=res.cfg, M=res.M, e=EXTRAS[k];
  if(k==='none') return '';
  if(!e) return '没有这个指标';
  if(!c.x) return '先选一个分组';
  if(c.s) return k==='share'?(res.show!=='value'?'有「组内区分」时，份额要在「显示为：数值」下加（标在色块上）':(M.share?'':`「${M.label}」不能算份额`)):'有「组内区分」时只能加份额（标在色块上）';
  if(k==='sharechg'&&!M.share) return `「${M.label}」不能算份额`;
  if(k==='share'&&res.show==='pct_total') return '柱子已经是份额了';
  if(e.chg&&c.compare&&c.compare!=='none'&&c.cmpMode!=='side') return '柱子已经是变化了';
  if(e.chg&&baseWord(c)==='同比'&&!(DS&&DS.span>=13)) return '数据不到 13 个月，算不了同比';
  if(e.prim){ const pk=primKey(k); if(!pk||!F(pk)) return `数据里没有${e.prim==='b'?'品牌':'集团'}列`; return ''; }   // 3.10.0：分组是集团 / 品牌时也能勾，图右上角标一行
  if(e.measure){ if(!measureAvailable(e.measure)) return e.measure==='asp'?'数据里没有销售额，算不出均价':`数据里没有「${extraLabel(k,M,c)}」`; if(c.measure===e.measure&&res.show==='value') return `柱子已经是${extraLabel(k,M,c)}了`; }
  return '';
}
function recOverlay(res){ const M=res.M; if(res.show!=='value'&&M.share) return 'sharechg'; if(!M.additive) return 'share'; return 'yoy'; }
/* 句子里的标签：柱子画什么 + 旁边再看什么 */
function seeLabel(){
  const ex=extrasOf(STATE), M=measure(STATE.measure), main=STATE.compare==='none'?'':`${baseWord(STATE)}${STATE.cmpMode==='side'?'并排':'变化'}`;
  const parts=[main,...ex.map(k=>extraLabel(k,M,STATE))].filter(Boolean);
  return parts.length?parts.join('、'):'只看本期';
}
function seePreview(res){
  if(!res||!res.cfg.x) return '先选一个分组';
  const ex=(res.extras||[]).map(e=>e.label), n=ex.length, t=resolveChart(res), main=res.cmp&&res.prev?(res.cfg.cmpMode==='side'?`本期和${res.cmp.base}并排`:`${res.cmp.label}变化`):'本期';
  if(res.cfg.s){
    const segPct=res.show==='value'&&extrasOf(res.cfg).includes('share')&&res.M.share;
    return segPct?`堆叠图形 = ${main}，色块上标注份额。`:`分组 × 组内区分 = ${main}（去掉组内区分后可并列其他指标）。`;
  }
  if(!n) return `柱子 = ${main}。`;
  if(n>1&&typeof innerWidth==='number'&&innerWidth<600) return `上面柱子 = ${main}，下面依次是 ${ex.join('、')}（窄屏上下排）。`;
  if(n===1) return t==='barh'?`横条 = ${main}，右侧一栏 = ${ex[0]}。`:`柱子 = ${main}，右轴 = ${ex[0]}。`;
  return F(res.cfg.x).kind==='time'?`上面柱子 = ${main}，下面依次是 ${ex.join('、')}，共用月份轴。`:`横条 = ${main}，右侧 ${n} 栏：${ex.join('、')}，逐行对齐。`;
}
function pickSee(anchor){
  const p=openPop(anchor,'wide see-pop'), body=h('div',{class:'pop-b see'});
  p.append(h('div',{class:'pop-h'},'同时看',tipEl('一个地方管两件事：柱子画什么（本期 / 和去年并排 / 只看变化），以及旁边再看哪些指标（最多 4 个，每个一栏，各有刻度）。')),body);
  const draw=()=>{
    const res=lastRes; body.innerHTML=''; if(!res) return;
    const M=measure(STATE.measure), cur=STATE.compare==='none'?'now':STATE.cmpMode==='side'?'side':'delta', bw=baseWord(STATE);
    const seg=h('div',{class:'mini-seg'});
    [['now','本期'],['side',`本期与${bw==='同比'?'去年':'上一期'}并排`],['delta','只看变化']].forEach(([v,l])=>seg.append(h('button',{class:cur===v?'on':'',onclick:()=>{
      if(v!=='now'&&STATE.s&&v==='side'){ toast('有「组内区分」时不能并排：去掉组内区分，或用「只看变化」'); return; }
      if(v==='now') STATE.compare='none'; else { STATE.compare=STATE.chgBase==='mom'?'mom':'yoy'; STATE.cmpMode=v; if(v==='delta') setExtras(extrasOf(STATE).filter(k=>!EXTRAS[k].chg)); }
      run(); }},l)));
    const base=h('div',{class:'mini-seg'});
    [['yoy','同比'],['mom','环比']].forEach(([v,l])=>base.append(h('button',{class:(STATE.chgBase==='mom'?'mom':'yoy')===v?'on':'',title:v==='yoy'?'和去年同期比':'和上一期比（横轴是月 / 季时逐期比）',onclick:()=>{ STATE.chgBase=v; if(STATE.compare!=='none') STATE.compare=v; run(); }},l)));
    body.append(h('div',{class:'row'},h('label',null,'柱子画什么'),seg),h('div',{class:'row'},h('label',null,'比'),base));
    let banner=null;
    if(!STATE.x){
      banner=h('div',{class:'see-banner'},h('span',null,'当前为「不分组（只看合计）」，请先选择一个分组字段后再同时看其他指标。'));
    }else if(STATE.s){
      const txt=res.show!=='value'
        ?`已选组内区分「${fieldName(STATE.s)}」，多维度图暂不支持再并列其他指标；去掉组内区分即可任选最多 ${EXTRA_MAX} 个指标`+(M.share?'，或改为「显示为：数值」后在色块上标份额。':'。')
        :`已选组内区分「${fieldName(STATE.s)}」，当前仅可勾选「份额」（标在堆叠色块上）；去掉组内区分即可任选最多 ${EXTRA_MAX} 个指标。`;
      const acts=[h('button',{type:'button',class:'btn sm primary',onclick:()=>{ if(STATE.pick) STATE.pick.s=[]; STATE.s=null; if(STATE.show==='pct_s') STATE.show='pct_total'; run(); }},'去掉组内区分')];
      if(res.show!=='value'&&M.share) acts.push(h('button',{type:'button',class:'btn sm',onclick:()=>{ STATE.show='value'; run(); }},'改为显示数值'));
      banner=h('div',{class:'see-banner'},h('span',null,txt),h('div',{class:'see-banner-acts'},...acts));
    }else if(!(DS&&DS.span>=13)&&bw==='同比'){
      banner=h('div',{class:'see-banner'},h('span',null,'当前数据不足 13 个月，无法计算同比变化；可切换为环比查看变化类指标。'),
        h('div',{class:'see-banner-acts'},h('button',{type:'button',class:'btn sm',onclick:()=>{ STATE.chgBase='mom'; if(STATE.compare!=='none') STATE.compare='mom'; run(); }},'切换为环比')));
    }
    const ex=extrasOf(STATE), rec=recOverlay(res), list=h('div',{class:'see-list'});
    ['sharechg','yoy','share','asp','units','eur','models','primg','primb'].forEach(k=>{ if(EXTRAS[k].prim&&!primKey(k)) return; const why=overlayWhy(res,k), on=ex.includes(k), full=!on&&ex.length>=EXTRA_MAX;
      if(EXTRAS[k].measure&&!measureAvailable(EXTRAS[k].measure)) return;
      const cb=h('input',{type:'checkbox'}); cb.checked=on; cb.disabled=!on&&(!!why||full);
      cb.onchange=()=>{ setExtras(cb.checked?[...ex,k]:ex.filter(x=>x!==k)); run(); };
      const whyShort=why?(STATE.s?(k==='share'&&res.show!=='value'?'需改为「显示为：数值」':'有组内区分时不可用'):why):'';
      list.append(h('label',{class:'see-it'+(cb.disabled?' off':''),title:why||(full?`最多 ${EXTRA_MAX} 个`:'')},
        cb,
        h('span',{class:'see-it-tx'},
          h('span',{class:'see-it-top'},
            h('span',{class:'see-it-lab'},extraLabel(k,M,STATE)),
            on?h('em',{class:'see-no'},String(ex.indexOf(k)+1)):null,
            rec===k&&!why?h('em',{class:'see-rec'},'推荐'):null),
          whyShort?h('em',{class:'see-it-why'},whyShort):null))); });
    body.append(h('div',{class:'see-h'},`旁边再看（最多 ${EXTRA_MAX} 个，按勾选顺序排列）`),banner,list,
      h('p',{class:'see-preview'},'图上会是：'+seePreview(res)),
      ex.length?h('button',{class:'btn sm',onclick:()=>{ setExtras([]); run(); }},'清空旁边的指标'):null);
  };
  const run=()=>{
    render();
    draw();
    const cur=($('#config')&&$('#config').querySelector('.see-tok'))||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };
  draw(); placePop(p,anchor);
}
/* 补算旁边再看的指标、气泡图需要的份额和同比：用同一套条件再算一次（只换显示方式 / 对比 / 指标），按分组名称对齐 */
function enrich(res,opt){
  if(!res||!res.cfg) return res;
  const c=res.cfg; res.ov=null; res.extras=[]; res.bub=null; res.spark=null; res.primBadge=null;
  if(!c.x) return enrichExt(res,opt);
  const xs=res.sel.x.labels, memo=new Map();
  const sec=patch=>{ const key=JSON.stringify(patch); if(memo.has(key)) return memo.get(key); let out=null;
    try{ const cc=Object.assign(clone(c),{s:null,overlay:'none',extras:[],pick:{x:xs.filter(l=>l!==OTHER),s:[]},topX:0},patch); const r=compute(cc); const m=new Map(r.sel.x.labels.map((l,a)=>[l,a])); out={r,at:l=>m.has(l)?m.get(l):-1}; }catch(e){ console.warn('补算指标失败',e); }
    memo.set(key,out); return out; };
  const col=(S,f)=>S?xs.map(l=>{ const a=S.at(l); if(a<0) return null; const v=f(S.r,a); return Number.isFinite(v)?v:null; }):null;
  const base=c.chgBase==='mom'?'mom':'yoy';
  const shareS=()=>sec({show:'pct_total',compare:'none'}), yoyS=(b)=>sec({show:'value',compare:b||'yoy',cmpMode:'side'});
  if(!c.s) for(const o of extrasOf(c)){
    if(overlayWhy(res,o)) continue;
    let vals=null, total=null, more=null;
    if(o==='share'){ const S=res.M.share?shareS():sec({measure:'units',show:'pct_total',compare:'none'}); vals=col(S,(r,a)=>r.cur.vx[a]); total=1; }   // 均价等不能算份额的指标：看销量份额
    else if(o==='yoy'){ const S=yoyS(base); vals=col(S,(r,a)=>r.prev&&r.prev.vx[a]>0?r.cur.vx[a]/r.prev.vx[a]-1:NaN); if(S&&S.r.prev&&S.r.prev.vt>0) total=S.r.cur.vt/S.r.prev.vt-1; }
    else if(o==='sharechg'){ const S=sec({show:res.show==='value'?'pct_total':res.show,compare:base,cmpMode:'side'}); vals=col(S,(r,a)=>r.prev?r.cur.vx[a]-r.prev.vx[a]:NaN); }   // 和主图同一个份额口径（如「每个分类内」）
    else if(EXTRAS[o].prim){ const I=primInfo(c,primKey(o),res.lo);   // 3.10.0：右上角标整体首位度（谁 > 谁）；分组不是集团 / 品牌时右侧一栏逐组，带名字
      res.primBadge=I.badge(PRIM_KEYS.includes(c.x)?'首位度':`整体首位度（按${I.word}）`);
      if(PRIM_KEYS.includes(c.x)) continue;
      const g=l=>I.cur.get(String(l)), q=l=>I.prev?I.prev.get(String(l)):null;
      vals=xs.map(l=>{ const r=g(l); return r&&Number.isFinite(r.ratio)?r.ratio:null; }); total=I.all&&Number.isFinite(I.all.ratio)?I.all.ratio:null;
      const isT=F(c.x).kind==='time'; let last='';
      more={lab:xs.map(l=>{ const r=g(l); if(!(r&&Number.isFinite(r.ratio))) return null; const pr=I.pair(r,true); if(isT&&pr===last) return fmt(r.ratio,'x1'); last=pr; return `${fmt(r.ratio,'x1')}  ${pr}`; }),   // 按月：名字只在开头和换人时标
        tip:xs.map(l=>I.tip(g(l),q(l))), small:xs.map(l=>I.small(g(l))),
        prim:{word:I.word,rows:xs.map(l=>({cur:g(l)||null,prev:q(l)||null})),total:{cur:I.all,prev:I.allPrev},focus:I.focus}}; }
    else { const S=sec({measure:EXTRAS[o].measure,show:'value',compare:'none'}); vals=col(S,(r,a)=>r.cur.vx[a]); if(S) total=S.r.cur.vt; }
    if(vals) res.extras.push(Object.assign({key:o,label:extraLabel(o,res.M,c),kind:extraKind(o),chg:!!EXTRAS[o].chg,vals,total},more||{}));
  }
  res.ov=res.extras[0]||null;
  if(c.chart==='bmatrix'&&c.s){
    const ss=res.sel.s.labels;
    const two=patch=>{ try{ const cc=Object.assign(clone(c),{overlay:'none',topX:0,topS:0,show:'pct_total',compare:'none',pick:{x:xs.filter(l=>l!==OTHER),s:ss.filter(l=>l!==OTHER)}},patch); const r=compute(cc);
      const ax=new Map(r.sel.x.labels.map((l,a)=>[l,a])), bs=new Map(r.sel.s.labels.map((l,b)=>[l,b])); const g=(m,a,b)=>{ const i=ax.get(xs[a]), j=bs.get(ss[b]); return i==null||j==null?null:m[i][j]; };
      return {v:xs.map((_,a)=>ss.map((_,b)=>g(r.cur.v,a,b))),raw:xs.map((_,a)=>ss.map((_,b)=>g(r.cur.raw,a,b))),vx:xs.map(l=>{ const i=ax.get(l); return i==null?null:r.cur.vx[i]; })}; }catch(e){ console.warn('气泡矩阵计算失败',e); return null; } };
    const U=two({measure:'units'}), E=DS.cols.EUR?two({measure:'eur'}):null;
    res.bm={ok:!!U,u:U?U.v:[],uRaw:U?U.raw:[],ux:U?U.vx:[],e:E?E.v:null,eRaw:E?E.raw:null,ex:E?E.vx:null};
  }
  if(c.chart==='bubble'&&(DS&&DS.span>=13)){
    const Y=yoyS(), share=res.M.share?shareS():null, V=sec({show:'value',compare:'none'});
    const gr=col(Y,(r,a)=>r.prev&&r.prev.vx[a]>0?r.cur.vx[a]/r.prev.vx[a]-1:NaN), size=col(V,(r,a)=>r.cur.vx[a]);
    const x=share?col(share,(r,a)=>r.cur.vx[a]):size;
    const ok=!!(gr&&size&&x&&gr.some(v=>v!=null));
    res.bub={ok,x:x||[],gr:gr||[],size:size||[],xKind:share?'pct':res.M.fmt,xLabel:share?'份额':res.M.label,yLabel:'同比增长率',tot:Y&&Y.r.prev&&Y.r.prev.vt>0?Y.r.cur.vt/Y.r.prev.vt-1:NaN};
  }
  return enrichExt(res,opt);
}
/* 图表类型：收进一个下拉面板（图标 + 名称 + 一句说明） */
const CHART_DESC={sunburst:'内圈分组、外圈区分',waterfall:'同比增量按项拆解',slope:'去年 → 本期，谁升谁降',dumbbell:'去年 vs 本期两点一线',bump:'每月排名起伏（月 × 区分）',season:'年 × 月，看旺季淡季',multiples:'按区分拆成小图并排',pareto:'集中度：前几项占 80%',histogram:'型号均价分布',boxplot:'每组型号均价的分布',scatter:'型号：均价 × 销量',ladder:'品牌在价格轴上的型号分布',lifecycle:'型号从上市到最近有销量',lollipop:'细杆 + 圆点，项多数值近时更清爽',dotplot:'同轴圆点横向对比多系列（不强迫从0起）',errorbar:'均值 ± 标准差与 P25–P75 区间误差棒',bullet:'本期值 vs 基准线 + 参照区间',radar:'多维核心指标竞争力轮廓',sankey:'分组 → 区分的流量路径与去向',parcats:'3 层多级分类流向（平行类别）',icicle:'矩形分层条带自上而下拆解占比',upset:'多配置卖点组合交集规模（UpSet）',waffle:'10×10 百格矩阵，每百份占几份',pyramid:'两组或去年 vs 本期左右镜像对比',control:'均值中线 + ±2σ 警戒带监控异常月',stream:'月度多类别潮汐更替（河流图）',polar:'1–12 月环形极坐标年度循环',windrose:'极坐标扇区堆叠玫瑰（周期/类别分层）',density:'单轴叠加半透明平滑密度曲线对比',ecdf:'均价累计销量占比，直读 P50/P80',ridgeline:'多组均价密度曲线层叠看双峰',violin:'对称密度轮廓 + 中位/四分位',hexbin:'六边形密度分箱，解决海量型号散点重叠',splom:'多规格两两散点相关性矩阵',parallel:'型号多规格平行轴，支持鼠标刷选',map:'按国家精细地理轮廓着色对比各国指标',bubblemap:'政区底图 + 按规模缩放的地理气泡',auto:'按分组和区分自动选',bar:'比较各项大小',barh:'项多、名称长时用',stack:'总量 + 内部构成',stackh:'总量 + 构成（横向）',line:'看走势（按月）',area:'走势 + 构成',pie:'占比，项少时用',treemap:'面积 = 大小，可看层级',heatmap:'两个维度交叉的强弱',mekko:'柱宽 = 大小，柱内 = 构成',bubble:'份额 × 增速 × 规模',bmatrix:'品类 × 价格段的额 / 量占比',table:'只看表格'};
let lastSpecType=null, CT_TAB='all', CT_ONLY_OK=false;
/* 图表类型下拉：常用的放前面；其余按 5 类分组 + 顶部筛选条与「仅看当前可用」 */
const CT_COMMON=['auto','bar','barh','line','stack','table','waterfall','dumbbell'];
const CT_MORE=[
  ['比较与 KPI',['lollipop','dotplot','bullet','radar','errorbar']],
  ['结构与流向',['map','bubblemap','stackh','area','pie','waffle','treemap','sunburst','icicle','sankey','parcats','upset','mekko','heatmap','bmatrix']],
  ['变化与周期',['control','slope','bump','stream','season','polar','windrose','bubble']],
  ['分布与多维',['multiples','pyramid','pareto','histogram','density','ecdf','boxplot','ridgeline','violin']],
  ['型号洞察',['scatter','hexbin','splom','ladder','parallel','lifecycle']],
];
function chartWhyNot(k){   // 当前设置能不能画这种图：能 → ''；不能 → 原因
  const c=STATE, M=measure(c.measure), hasX=!!c.x, hasS=!!c.s, cmp=c.compare&&c.compare!=='none', add=!!(M&&M.additive), y13=DS&&DS.span>=13;
  const xTime=hasX&&F(c.x)&&F(c.x).kind==='time', model=!!(DS&&DS.cols.MODEL), eur=!!(DS&&DS.cols.EUR);
  const need=(ok,why)=>ok?'':why;
  if(!hasS&&extrasOf(c).length>=2&&!['auto','bar','barh','line','table'].includes(k)) return '旁边再看 2 个以上指标时用指标并列图（自动 / 竖柱 / 横条 / 折线 / 表格）';
  switch(k){
    case 'auto': case 'table': return '';
    case 'bar': case 'barh': case 'line': case 'area': return need(hasX,'先选一个分组');
    case 'lollipop': return need(hasX&&!hasS,'需要分组，且不要组内区分');
    case 'bullet': return need(hasX&&!hasS,'需要分组，且不要组内区分');
    case 'radar': return need(hasX&&!hasS,'需要分组，且不要组内区分')||need(eur||model,'数据里需要销售额或型号列来构建多维指标');
    case 'stack': case 'stackh': return need(hasX&&hasS,'需要分组 + 组内区分')||need(!cmp,'有对比时不能堆叠');
    case 'pie': case 'waffle': return need(hasX&&!hasS,'需要分组，且不要组内区分')||need(add,'指标要能加总（销量 / 销售额）')||need(!cmp,'不能和对比一起用');
    case 'treemap': case 'sunburst': return need(hasX,'先选一个分组')||need(add,'指标要能加总（销量 / 销售额）')||need(!cmp,'不能和对比一起用');
    case 'sankey': return need(hasX&&hasS,'需要分组 + 组内区分（如集团 → 分类大类）')||need(add,'指标要能加总（销量 / 销售额）')||need(!cmp,'不能和对比一起用');
    case 'heatmap': case 'bmatrix': return need(hasX&&hasS,'需要分组 + 组内区分');
    case 'mekko': return need(hasX&&hasS,'需要分组 + 组内区分')||need(add,'指标要能加总（销量 / 销售额）')||need(!cmp,'不能和对比一起用');
    case 'bubble': return need(hasX,'先选一个分组')||need(y13,'数据要满 13 个月');
    case 'waterfall': return need(hasX&&!hasS,'需要分组，且不要组内区分')||need(add,'指标要能加总（销量 / 销售额）')||need(y13,'数据要满 13 个月');
    case 'slope': case 'dumbbell': return need(hasX&&!hasS,'需要分组，且不要组内区分')||need(y13,'数据要满 13 个月');
    case 'pyramid': return need(hasX,'先选一个分组')||need(hasS||y13,'需要组内区分（取前 2 组）或数据满 13 个月（同比镜像）');
    case 'bump': return need(xTime&&hasS,'需要分组 = 月 + 组内区分（如品牌）');
    case 'stream': return need(xTime&&hasS,'需要分组 = 月 + 组内区分（如能效 / 分类）')||need(add,'指标要能加总（销量 / 销售额）')||need(!cmp,'不能和对比一起用');
    case 'season': return need(y13,'数据要满 13 个月');
    case 'polar': return need(DS&&DS.span>=6,'数据至少需要 6 个月');
    case 'multiples': return need(hasX&&hasS,'需要分组 + 组内区分（按区分拆小图）');
    case 'pareto': return need(hasX,'先选一个分组（常用：型号 / 品牌）')||need(add,'指标要能加总（销量 / 销售额）');
    case 'histogram': case 'scatter': case 'ecdf': return need(model&&eur,'数据里要有型号和销售额');
    case 'boxplot': case 'ladder': case 'ridgeline': case 'violin': return need(model&&eur,'数据里要有型号和销售额')||need(hasX&&XFIELD[c.x],'分组要是 品牌 / 集团 / 分类 / 分类大类 / F/B / 能效 / 上市年份');
    case 'parallel': case 'lifecycle': return need(model,'数据里要有型号');
    case 'map': case 'bubblemap': return need(c.x==='COUNTRY'&&!hasS,'需要「分组 = 国家」且不要组内区分')||need(!!(window.AnyDGeo&&DS&&DS.cols.COUNTRY&&DS.cols.COUNTRY.labels.some(l=>AnyDGeo.resolveCountry(l))),'当前国家列未匹配到内置地图国家');
    case 'windrose': return need(hasX,'先选一个分组（如月 / 月份 1–12 / 分类大类）')||need(add,'指标要能加总（销量 / 销售额）')||need(!cmp,'不能和对比一起用');
    case 'dotplot': return need(hasX,'先选一个分组');
    case 'icicle': case 'parcats': return need(hasX,'先选一个分组')||need(add,'指标要能加总（销量 / 销售额）')||need(!cmp,'不能和对比一起用');
    case 'upset': return need(DS&&['NOFROST','INVERTER','DISPLAY','ZERO','SMART','WATER','ICE'].filter(k=>DS.cols[k]).length>=2,'数据里至少需要 2 个配置功能列（无霜 / 变频 / 显示屏 / 0°C / 智能等）');
    case 'control': return need(xTime&&!hasS,'需要分组 = 月 / 季等时间字段，且不要组内区分')||need(DS&&DS.span>=4,'数据至少需要 4 期');
    case 'density': case 'hexbin': return need(model&&eur,'数据里要有型号和销售额');
    case 'errorbar': return need(model&&eur,'数据里要有型号和销售额')||need(hasX&&XFIELD[c.x],'分组要是 品牌 / 集团 / 分类 / 分类大类 / F/B / 能效 / 上市年份');
    case 'splom': return need(model,'数据里要有型号');
  }
  return '';
}
/* 3.5.0「这组设置还适合」：按当前的分组 / 区分 / 指标 / 数据，挑出能画、且回答不同问题的小众图（最多 3 个）；「自动」本身不换，只在菜单里推荐 */
function chartSuggest(){
  const c=STATE; if(!DS||!c.x) return [];
  const M=measure(c.measure), f=F(c.x), xTime=f&&f.kind==='time', hasS=!!c.s, add=!!(M&&M.additive), y13=DS.span>=13, NX=lastRes?lastRes.sel.x.labels.length:0, NS=lastRes&&c.s?lastRes.sel.s.labels.filter(l=>l!==OTHER).length:0, model=!!DS.cols.MODEL, eur=!!DS.cols.EUR;
  const L=[];
  if(c.x==='COUNTRY'&&!hasS) L.push(['map','在国家地图上按色阶直观对比各国'],['bubblemap','在政区地图上用气泡面积对比各国体量']);
  if((c.x==='T_M'||c.x==='T_MOY')&&add) L.push(['windrose','极坐标风玫瑰看 1–12 月周期分层']);
  if(xTime&&hasS&&add) L.push(['stream','多类别月度潮汐更替']);
  if(xTime&&hasS) L.push(['bump','每月排名怎么起伏'],['multiples','每个一张小图，坐标统一']);
  if(xTime&&!hasS&&DS.span>=4) L.push(['control','均值中线 + ±2σ 异常波动警戒带']);
  if(xTime&&!hasS&&y13) L.push(['season','看旺季淡季、每年同月比'],['polar','1–12 月环形极坐标看周期']);
  if(hasS&&!xTime&&!add) L.push(['dotplot','同轴圆点多系列横向对标']);
  if(hasS&&NS===2) L.push(['pyramid','左右镜像对比两组结构差异']);
  if(hasS&&add) L.push(['sankey','分组流向组内区分的路径'],['parcats','3 层多级分类流向'],['icicle','矩形分层条带精确读占比'],['mekko','柱宽 = 规模，柱内 = 构成'],['heatmap','两个维度交叉的强弱']);
  if(!xTime&&!hasS&&y13) L.push(['dumbbell','去年同期和本期两个点，线越长变化越大'],['bullet','主条 + 基准线紧凑看达标'],['slope','谁升谁降一眼看出']);
  if(!xTime&&!hasS&&y13&&add&&c.show==='value') L.push(['waterfall','整体增减由哪几项贡献']);
  if(!xTime&&!hasS&&model&&eur&&XFIELD[c.x]) L.push(['density','单轴叠绘平滑密度曲线看价格重叠'],['errorbar','均值 ± 标准差误差棒看价格离散度'],['ridgeline','各组型号均价密度山脊（看双峰）'],['ecdf','累计销量分布，直读 P50/P80 价位'],['boxplot','每组型号的价格带']);
  if(!xTime&&!hasS&&(eur||model)&&NX>=3&&NX<=15) L.push(['radar','多维指标综合竞争力画像']);
  if(!xTime&&!hasS&&NX>=10) L.push(['lollipop','细杆 + 圆点，项多更清爽']);
  if(!xTime&&add&&(c.x==='MODEL'||NX>20)) L.push(['pareto','前几项占多少：集中度']);
  if(!xTime&&!hasS&&y13&&NX<=30) L.push(['bubble','份额 × 增长 × 规模']);
  const seen=new Set(); return L.filter(([k])=>{ if(seen.has(k)||k===c.chart||k===lastSpecType||chartWhyNot(k)) return false; seen.add(k); return true; }).slice(0,3);
}
/* 4.17：灰色不可用图表「一键自动适配」计算器 —— 若仅是当前维度/对比/指标配置不匹配，返回最小调整补丁；若数据本身缺字段/月数不足返回 null */
function adaptChartConfig(k){
  if(!DS||!STATE) return null;
  const c=STATE, M=measure(c.measure), add=!!(M&&M.additive), y13=DS.span>=13, model=!!DS.cols.MODEL, eur=!!DS.cols.EUR;
  const defX=F('GROUPF')?'GROUPF':(F('SEGG')?'SEGG':(F('BRAND')?'BRAND':(F('SEG')?'SEG':null)));
  const pickS=(avoid,prefer)=>{ for(const p of (prefer||['SEGG','FB','PB','EEC','GROUPF','BRAND'])) if(p&&p!==avoid&&F(p)) return p; return null; };
  const patch={}, notes=[];
  const clearExtras=()=>{ if(extrasOf(c).length>=2){ patch.extras=[]; patch.overlay='none'; notes.push('清空多指标并列'); } };
  const clearS=()=>{ if(c.s){ patch.s=null; if(c.show==='pct_s') patch.show='pct_total'; notes.push('去掉组内区分'); } };
  const clearCmp=()=>{ if(c.compare&&c.compare!=='none'){ patch.compare='none'; notes.push('关闭对比'); } };
  const ensureAdd=()=>{ if(!add){ patch.measure='units'; notes.push('指标切为销量'); } };
  const ensureX=pref=>{ const tx=pref||c.x||defX; if(!tx||!F(tx)) return null; if(tx!==c.x){ patch.x=tx; notes.push('分组='+fieldName(tx)); } return tx; };
  clearExtras();
  switch(k){
    case 'auto': case 'table': break;
    case 'bar': case 'barh': case 'line': case 'area': case 'dotplot':
      if(!ensureX()) return null; break;
    case 'lollipop': case 'bullet':
      if(!ensureX()) return null; clearS(); break;
    case 'radar':
      if(!(eur||model)||!ensureX()) return null; clearS(); break;
    case 'map': case 'bubblemap':
      if(!(window.AnyDGeo&&DS.cols.COUNTRY&&DS.cols.COUNTRY.labels.some(l=>AnyDGeo.resolveCountry(l)))) return null;
      ensureX('COUNTRY'); clearS();
      if(CUR_MKT!=='ALL'){ patch._market='ALL'; notes.push('切换全部市场'); }
      break;
    case 'control':
      if(!(DS.span>=4)) return null;
      ensureX('T_M'); clearS(); clearCmp();
      { const [lo,hi]=resolvePeriod(c.period); if(hi-lo+1<4){ patch.period={k:'all'}; notes.push('期间=全部'); } }
      break;
    case 'stack': case 'stackh': {
      const tx=ensureX(); if(!tx) return null;
      if(!c.s||c.s===tx){ const ts=pickS(tx); if(!ts) return null; patch.s=ts; notes.push('分色='+fieldName(ts)); }
      clearCmp(); break;
    }
    case 'pie': case 'waffle':
      if(!ensureX()) return null; clearS(); ensureAdd(); clearCmp(); break;
    case 'treemap': case 'sunburst': case 'icicle': case 'parcats': case 'windrose':
      if(!ensureX()) return null; ensureAdd(); clearCmp(); break;
    case 'sankey': case 'mekko': {
      const tx=ensureX(); if(!tx) return null;
      if(!c.s||c.s===tx){ const ts=pickS(tx,['SEGG','PB','FB','EEC','GROUPF']); if(!ts) return null; patch.s=ts; notes.push('分色='+fieldName(ts)); }
      ensureAdd(); clearCmp(); break;
    }
    case 'heatmap': case 'bmatrix': case 'multiples': {
      const tx=ensureX(k==='bmatrix'?(F('SEGG')?'SEGG':defX):null); if(!tx) return null;
      if(!c.s||c.s===tx){ const ts=pickS(tx,k==='bmatrix'?['PB','PBAND','ASP','FB','SEGG']:['SEGG','FB','PB','GROUPF']); if(!ts) return null; patch.s=ts; notes.push('分色='+fieldName(ts)); }
      if(k==='bmatrix') patch.sort='asp';
      break;
    }
    case 'waterfall':
      if(!y13||!ensureX()) return null; clearS(); ensureAdd(); clearCmp(); patch.show='value'; break;
    case 'slope': case 'dumbbell': case 'bubble':
      if(!y13||!ensureX()) return null; clearS(); clearCmp(); break;
    case 'pyramid': {
      const tx=ensureX(); if(!tx) return null;
      if(!c.s&&!y13){ const ts=pickS(tx,['FB','COUNTRY','SEGG']); if(!ts) return null; patch.s=ts; notes.push('分色='+fieldName(ts)); }
      break;
    }
    case 'bump': case 'stream': {
      ensureX('T_M');
      if(!c.s||c.s==='T_M'){ const ts=pickS('T_M',['GROUPF','SEGG','EEC','BRAND']); if(!ts) return null; patch.s=ts; notes.push('分色='+fieldName(ts)); }
      if(k==='stream'){ ensureAdd(); clearCmp(); }
      break;
    }
    case 'season': if(!y13) return null; break;
    case 'polar': if(!(DS.span>=6)) return null; break;
    case 'pareto': if(!ensureX()) return null; ensureAdd(); break;
    case 'histogram': case 'scatter': case 'ecdf': case 'density': case 'hexbin':
      if(!(model&&eur)) return null; break;
    case 'boxplot': case 'ladder': case 'ridgeline': case 'violin': case 'errorbar': {
      if(!(model&&eur)) return null;
      const gx=(c.x&&XFIELD[c.x])?c.x:(F('GROUPF')?'GROUPF':(F('BRAND')?'BRAND':(F('SEG')?'SEG':null)));
      if(!gx) return null;
      ensureX(gx); clearS(); break;
    }
    case 'parallel': case 'lifecycle': case 'splom':
      if(!model) return null; break;
    case 'upset':
      if(['NOFROST','INVERTER','DISPLAY','ZERO','SMART','WATER','ICE'].filter(x=>DS.cols[x]).length<2) return null; break;
    default: return null;
  }
  return {patch,note:notes.join('、')||'自动适配'};
}
function applyChartAdapt(k,label,ad){
  if(!ad) return;
  const p=clone(ad.patch);
  if(p._market){ CUR_MKT=p._market; ls.set('market',CUR_MKT); RANKS.clear(); delete p._market; }
  if('x' in p&&p.x!==STATE.x&&STATE.pick) STATE.pick.x=[];
  if('s' in p&&p.s!==STATE.s&&STATE.pick) STATE.pick.s=[];
  Object.assign(STATE,p,{chart:k});
  schedule();
  toast(`已自动调整（${ad.note}）并切换为「${label}」（点 ↶ 可撤销）`);
}
function chartTypeMenu(anchor){
  const p=openPop(anchor,'wide');
  const item=k=>{ const t=CHART_TYPES.find(x=>x[0]===k); if(!t) return null; const [,l,ic]=t, why=chartWhyNot(k);
    const ad=why?adaptChartConfig(k):null;
    return h('button',{class:'ct-it'+(STATE.chart===k?' on':'')+(why?(ad?' adapt':' off'):''),title:why?(ad?`点击一键适配（${ad.note}）并切换为「${l}」`:`现在用不了：${why}`):CHART_DESC[k]||'',onclick:()=>{
      if(why){
        if(ad){ closePop(); applyChartAdapt(k,l,ad); return; }
        toast(`「${l}」现在用不了：${why}`); return;
      }
      closePop(); STATE.chart=k; schedule();
    }},
      h('span',{class:'ct-ic',html:ic}),
      h('span',{class:'ct-tx'},
        h('b',null,l,ad?h('span',{class:'ct-adapt'},uiIcEl('bolt',11),'一键适配'):null),
        h('em',null,why?`需要：${why.replace(/^需要/,'')}`:CHART_DESC[k]||''))); };
  const draw=()=>{
    p.innerHTML='';
    p.append(h('div',{class:'pop-h'},'图表类型'));
    const body=h('div',{class:'pop-b'});
    const sug=chartSuggest();
    if(sug.length){
      body.append(h('div',{class:'ct-suggest'},h('div',{class:'ct-gh',style:'border-top:0;padding-top:2px'},'这组设置还适合'),h('div',{class:'ct-grid'},...sug.map(([k,why])=>{ const b=item(k); if(b){ const em=b.querySelector('em'); if(em) em.textContent=why; } return b; }).filter(Boolean))));
    }
    const commonKs=CT_ONLY_OK?CT_COMMON.filter(k=>!chartWhyNot(k)):CT_COMMON;
    if(CT_TAB==='all'||CT_TAB==='common'){
      const g=h('div',{class:'ct-grid'}); commonKs.forEach(k=>{ const b=item(k); if(b) g.append(b); });
      body.append(h('div',{class:'ct-gh',style:sug.length?'':'border-top:0;padding-top:2px'},'常用'),g);
    }
    const allMore=CT_MORE.flatMap(([,ks])=>ks), nOk=allMore.filter(k=>!chartWhyNot(k)).length;
    const tabs=h('div',{class:'ct-tabs'},
      ...[['all','全部'],...CT_MORE.map(([gn])=>[gn,gn])].map(([v,l])=>h('button',{type:'button',class:'ct-tab'+(CT_TAB===v?' on':''),onclick:()=>{ CT_TAB=v; draw(); }},l)));
    const okBtn=h('button',{type:'button',class:'ct-only-ok'+(CT_ONLY_OK?' on':''),'aria-pressed':String(CT_ONLY_OK),onclick:()=>{ CT_ONLY_OK=!CT_ONLY_OK; draw(); }},`仅看可用 (${nOk}/${allMore.length})`);
    body.append(h('div',{class:'ct-bar'},tabs,okBtn));
    const more=h('div',{class:'ct-grid ct-more'});
    let shownMore=0;
    CT_MORE.forEach(([gn,ks])=>{
      if(CT_TAB!=='all'&&CT_TAB!==gn) return;
      const list=CT_ONLY_OK?ks.filter(k=>!chartWhyNot(k)):ks;
      if(!list.length) return;
      more.append(h('div',{class:'ct-gh'},gn));
      list.forEach(k=>{ const b=item(k); if(b){ more.append(b); shownMore++; } });
    });
    if(!shownMore) more.append(h('div',{class:'ct-empty'},'该分类下当前设置暂无可用图表，可关闭「仅看可用」查看所需条件'));
    body.append(more,h('div',{class:'ct-foot'},'带「一键适配」的图可直接点击自动调参出图（点撤销可恢复）；灰色项表示当前数据缺少对应字段或月数。'));
    p.append(body);
    placePop(p,anchor);
  };
  draw();
}
function renderChartTypes(){
  syncExplorePane();
  const box=$('#chartTypes'); box.innerHTML='';
  const ct=CHART_TYPES.find(x=>x[0]===STATE.chart)||CHART_TYPES[0], shown=lastSpecType&&STATE.chart==='auto'?(CHART_TYPES.find(x=>x[0]===lastSpecType)||[])[1]:'';
  box.append(h('button',{class:'ct-btn',title:'换图表类型',html:ct[2]+`<span>图表：${ct[1]}${shown?`（${shown}）`:''}</span><span class="car">▾</span>`,onclick:e=>chartTypeMenu(e.currentTarget)}));
  const cur=STATE.labels||'auto', tip={auto:'自动：放得下才标数字；导出图片、报告时自动带上数字',on:'显示：每个柱子 / 色块 / 点都标数字（色块太小的不标）',off:'隐藏：图上不标数字'};
  const LBL={auto:'自动',on:'显示',off:'隐藏'};
  box.append(h('button',{class:'ov-btn'+(cur!=='auto'?' on':''),title:'图上的数字标签',onclick:e=>menu(e.currentTarget,'图上的数字',Object.entries(LBL).map(([k,l])=>({label:(cur===k?'✓ ':'')+l,hint:{auto:'放得下才标，导出时都标',on:'每项都标',off:'不标'}[k],fn:()=>{ STATE.labels=k; schedule(); }})))},`数字：${LBL[cur]} ▾`));
  const paneOff=ls.get('explorePaneCollapsed',false)===true;
  box.append(h('span',{class:'sp'}),
    h('button',{class:'tb-btn'+(paneOff?' on':''),title:paneOff?'展开右侧筛选与常用分析栏':'收起右侧筛选栏，全宽看大图表',onclick:toggleExplorePane},uiIcEl(paneOff?'sidebar':'expand',14),paneOff?'展开筛选':'宽屏'),
    h('button',{class:'tb-btn',title:'PVM 量·价·结构自动归因瀑布：拆解均价与销售额变化驱动因子',onclick:()=>{ if(typeof openPvmModal==='function') openPvmModal(); }},uiIcEl('spark',14),'归因分析'),
    h('button',{class:'tb-btn',title:'将当前分析图插入到「大盘」对应国家或区域页',onclick:e=>{ if(typeof pinCurrentToOverview==='function') pinCurrentToOverview(e.currentTarget); }},uiIcEl('pin',14),'插入大盘'),
    h('button',{class:'tb-btn',title:'Top N、排序、高亮、预测、参考线、分段与金额单位',onclick:e=>openChartOpts(e.currentTarget)},uiIcEl('sliders',14),'设置'),
    h('button',{class:'tb-btn',title:'复制高清图表到剪贴板，直接粘贴到企微 / PPT',onclick:()=>copyChartPng()},uiIcEl('copy',14),'复制图'),
    h('button',{class:'tb-btn',title:'按个人图片导出偏好导出；可在设置中修改',onclick:()=>exportChartPng()},uiIcEl('image',14),'导出图片'));
}
/* ===== END 02-config-chart.js ===== */
