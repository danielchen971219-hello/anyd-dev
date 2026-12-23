/* ===== BEGIN 04-board-rules.js ===== */
/* AnyD 应用模块 · 04-board-rules.js — 常用分析库、看板页、分类口径菜单、分类检查与规则表编辑器 */
/* ============================== 分析库：文件夹 + 常用分析 + 看板（同一份数据） ==============================
   LIB = {folders:[{id,name,period:{on,from,to}}], items:[{id,name,folder,cfg,onBoard}], loosePeriod}
   folder 为 null = 未归类；一条视图只存一份：在常用分析里点开，打开「看板」开关就出现在该文件夹的看板页上。 */
let LIB={folders:[],items:[],loosePeriod:{on:false}}, ACTIVE_ITEM=null, BOARD_FOLDER=undefined, LIBQ='';
const LIB_FOLDED=new Set();
function saveLib(){ requireProjectRules();ls.set('lib',LIB); updateBoardCount(); bridgeSyncInfo(); if(typeof markTabsDirty==='function') markTabsDirty(['board']); try{ renderSaveBtn(); renderOnboard(); }catch(e){} }
const folderOf=id=>LIB.folders.find(f=>f.id===id)||null;
const folderName=id=>id?((folderOf(id)||{}).name||'未归类'):'未归类';
const itemsIn=fid=>LIB.items.filter(x=>(x.folder||null)===(fid||null));
const noPeriod=c=>{ const o=clone(c||{}); delete o.period; return o; };
function loadLib(){
 const v=ls.get('lib',null);LIB=v&&Array.isArray(v.items)?Object.assign({},v,{folders:Array.isArray(v.folders)?v.folders:[],items:v.items,loosePeriod:v.loosePeriod||{on:false}}):{folders:[],items:[],loosePeriod:{on:false}};
 LIB_FOLDED.clear();ls.get('libFolded',[]).forEach(x=>LIB_FOLDED.add(x));
}
function newFolder(name){ const f={id:'f'+uid(),name:String(name).trim(),period:{on:false}}; LIB.folders.push(f); return f; }
function askFolderName(def){ const n=prompt('主题名称',def||''); return n&&n.trim()?n.trim():null; }
function applyItem(x){
  if(EDIT&&EDIT.itemId!==x.id) EDIT=null;   // 打开了别的常用分析：结束「修改中」
  const s=Object.assign(clone(DEFAULT),clone(x.cfg)), bp=periodOf(x.folder||null); s.period=bp.on&&bp.from&&bp.to?{k:'custom',from:bp.from,to:bp.to}:STATE.period;   // 打开常用分析时保留当前期间；主题设了统一期间就用主题的
  const tm=topicMkt(x.folder||null); if(tm&&tm!==CUR_MKT){ setMarket(tm); setTimeout(()=>toast(`主题「${folderName(x.folder)}」统一看 ${tm}，已切换市场`),50); }
  STATE=normCfg(s); const n=STATE.filters.length; dropStaleFilters();
  if(n!==STATE.filters.length) toast('有条件里的值在当前数据中不存在，已跳过');
  else{ x.cfg=Object.assign(clone(STATE),{period:x.cfg.period||STATE.period}); saveLib(); }   // 旧版带入的不完整设置补全，避免一直显示「已改动」
  ACTIVE_ITEM=x.id; schedule();
}

/* 保存当前视图：名称 + 文件夹（可当场新建）+ 是否放到看板 */
function openSave(anchor,opt){
  if(WEB&&!projectRulesReady()){openProjectRules();return;}
  opt=opt||{};
  const p=openPop(anchor,'wide'); p.append(h('div',{class:'pop-h'},opt.saveAs?'另存为新分析':'保存到常用分析'));
  const b=h('div',{class:'pop-b'});
  const nm=h('input',{class:'inp',value:opt.name||$('#chartTitle').textContent});
  const sel=h('select'); sel.append(h('option',{value:''},'未归类'));
  LIB.folders.forEach(f=>sel.append(h('option',{value:f.id},f.name))); sel.append(h('option',{value:'__new'},'＋ 新建主题…'));
  const lastF=opt.folder!==undefined?(opt.folder||''):ls.get('lastFolder',''); if(lastF&&folderOf(lastF)) sel.value=lastF;
  const nf=h('input',{class:'inp',placeholder:'新主题名称'}); const nfRow=h('div',{class:'row'},h('label',null,''),nf); nfRow.hidden=true;
  const cb=h('input',{type:'checkbox'}); cb.checked=opt.board!=null?!!opt.board:!!ls.get('saveOnBoard',false);   // 记住上次是否放到看板
  const vsel=h('select',null,...Object.entries(CARD_VIEW).map(([k,l])=>h('option',{value:k},l))); vsel.value=opt.view||(BT==='models'?'models':STATE.chart==='table'||$('#chart').hidden&&$('#hero').hidden?'table':'chart');   // 默认：底部在看型号榜 → 型号榜；图表选了「表格」→ 数据表；否则图
  const vrow=h('div',{class:'row'},h('label',null,'显示为'),vsel);
  const hint=h('div',{class:'more save-hint'});
  const sync=()=>{ const v=sel.value, n=v==='__new'?(nf.value.trim()||'新主题'):v?folderName(v):LOOSE, tl=v&&v!=='__new'?topicLine(v):'';
    hint.textContent=`保存到主题「${n}」`+(cb.checked?`，并出现在看板「${n}」页`:'；勾选下面一项，它就会出现在看板「'+n+'」页')+'。'+(tl?`这个主题${tl}，打开时按主题的来。`:'保存的是指标、分组、条件等设置，打开时用当前期间。'); };
  sel.onchange=()=>{ nfRow.hidden=sel.value!=='__new'; if(!nfRow.hidden) nf.focus(); sync(); }; cb.onchange=()=>{ vrow.hidden=!cb.checked; sync(); }; nf.oninput=sync; vrow.hidden=!cb.checked;
  b.append(h('div',{class:'row'},h('label',null,'名称'),nm),h('div',{class:'row'},h('label',null,'主题'),sel),nfRow,
    h('div',{class:'row'},h('label',null,''),h('label',{style:'width:auto;display:flex;gap:5px;align-items:center;font-size:12.5px;color:var(--ink-2)'},cb,'同时放到看板')),vrow,
    hint); sync();
  const save=()=>{
    const name=nm.value.trim(); if(!name){ toast('请填写名称'); return; }
    let fid=sel.value||null;
    if(fid==='__new'){ if(!nf.value.trim()){ toast('请填写新主题名称'); return; } fid=newFolder(nf.value).id; }
    const it={id:uid(),name,folder:fid,cfg:clone(STATE),onBoard:cb.checked}; if(cb.checked&&vsel.value!=='chart') it.view=vsel.value;
    LIB.items.push(it); ACTIVE_ITEM=it.id; ls.set('lastFolder',fid||''); ls.set('saveOnBoard',cb.checked); if(fid) LIB_FOLDED.delete(fid);
    saveLib(); closePop(); renderPane(); renderSaveBtn(); if(opt.onSaved) opt.onSaved(it); toast(`已保存到「${folderName(fid)}」`+(it.onBoard?`，并放到看板（显示为${CARD_VIEW[it.view||'chart']}）`:''));
  };
  nm.onkeydown=e=>{ if(e.key==='Enter') save(); };
  p.append(b,h('div',{class:'pop-f'},h('button',{class:'btn sm primary',onclick:save},'保存')));
  placePop(p,anchor); nm.select();
}
/* 下拉菜单。items 每项可以是：
   [文字, 函数, 危险?] 或 '-'（分隔线）或对象：
   {label,fn,hint,danger,disabled}  普通项，hint 是右侧灰字
   {toggle:true,label,on,fn}        开关，点了菜单不关
   {seg:true,label,options:[[值,文字]],value,pick}  一行分段选择，点了菜单不关
   {row:true,label,buttons:[[文字,函数,禁用?]]}     一行几个小按钮
   {note:'…',danger}                一行说明文字
   title 可以是文字或 {title,sub}；opts.rebuild：开关 / 分段改完后重画菜单 */
function menu(anchor,title,items,opts={}){
  const p=openPop(anchor,'menu'), b=h('div',{class:'pop-b mn'});
  if(title){ const t=typeof title==='string'?{title}:title; b.append(h('div',{class:'mh'},h('b',{title:t.title},t.title),t.sub?h('span',null,t.sub):null)); }
  const stay=fn=>()=>{ fn(); if(opts.rebuild) opts.rebuild(); else closePop(); };
  let sep=true;
  for(let it of items){
    if(!it) continue;
    if(it==='-'){ if(!sep) b.append(h('div',{class:'msep'})); sep=true; continue; }
    sep=false; if(Array.isArray(it)) it={label:it[0],fn:it[1],danger:it[2]};
    if(it.note){ b.append(h('div',{class:'mnote'+(it.danger?' danger':'')},it.note)); continue; }
    if(it.toggle){ b.append(h('button',{class:'item mt'+(it.on?' on':''),role:'switch','aria-checked':it.on?'true':'false',onclick:stay(it.fn)},h('span',{class:'l'},it.label),h('span',{class:'sw'}))); continue; }
    if(it.seg){ b.append(h('div',{class:'mrow'},h('span',{class:'ml'},it.label),h('span',{class:'mseg'},it.options.map(([v,l])=>h('button',{class:v===it.value?'on':null,onclick:stay(()=>it.pick(v))},l))))); continue; }
    if(it.row){ b.append(h('div',{class:'mrow'},h('span',{class:'ml'},it.label),h('span',{class:'mbtns'},it.buttons.filter(Boolean).map(([l,fn,dis])=>h('button',{disabled:!!dis,onclick:()=>{ closePop(); fn(); }},l))))); continue; }
    b.append(h('button',{class:'item'+(it.danger?' danger':''),disabled:!!it.disabled,onclick:()=>{ closePop(); it.fn(); }},h('span',{class:'l'},it.label),it.hint!=null&&it.hint!==''?h('span',{class:'hint'},it.hint):null));
  }
  if(b.lastChild&&b.lastChild.classList.contains('msep')) b.lastChild.remove();
  p.append(b); placePop(p,anchor);
}
/* 看板开关 + 显示方式：保存按钮菜单、常用分析「⋯」共用 */
function boardItems(it,after){
  const tn=folderName(it.folder);
  return [{toggle:true,label:`放到看板「${tn}」页`,on:!!it.onBoard,fn:()=>{ it.onBoard=!it.onBoard; saveLib(); after(); toast(it.onBoard?`已放到看板「${tn}」页`:'已移出看板，常用分析里保留'); }},
    it.onBoard&&{seg:true,label:'看板上显示为',options:Object.entries(CARD_VIEW).map(([k,l])=>[k,l.replace(/（.*$/,'')]),value:it.view||'chart',pick:k=>{ if(k==='chart') delete it.view; else it.view=k; saveLib(); after(); }}];
}
function renameItem(it,after){ const n=prompt('新名称',it.name); if(n&&n.trim()){ it.name=n.trim(); saveLib(); after(); } }
function moveMenu(anchor,it,after){
  menu(anchor,'移到主题',[...[[null,'未归类'],...LIB.folders.map(f=>[f.id,f.name])].filter(([id])=>(id||null)!==(it.folder||null)).map(([id,n])=>[n,()=>{ it.folder=id; saveLib(); after(); }]),
    ['＋ 新建主题…',()=>{ const n=askFolderName(); if(!n) return; it.folder=newFolder(n).id; saveLib(); after(); }]]);
}
function itemMenu(anchor,it){
  const after=()=>{ renderPane(); if(curTab()==='board') renderBoard(); };
  const a=()=>$$('.lib-i').find(el=>el.dataset.id===it.id)?.querySelector('.ib')||anchor;
  menu(anchor,{title:it.name,sub:'主题：'+folderName(it.folder)},[
    ...boardItems(it,after),
    '-',
    ['改名…',()=>renameItem(it,renderPane)],
    ['移到其他主题…',()=>moveMenu(a(),it,renderPane)],
    it.prevCfg&&{label:'恢复上一版',hint:'回到上次修改前的设置',fn:()=>{ restorePrevCfg(it); if(curTab()==='board') renderBoard(); }},
    {label:'用当前视图覆盖',fn:()=>{ if(confirm(`用当前的分析覆盖「${it.name}」？`)){ it.prevCfg=clone(it.cfg); it.cfg=clone(STATE); ACTIVE_ITEM=it.id; saveLib(); renderPane(); toast('已更新'); } }},
    '-',
    {label:'删除',hint:'进回收站，30 天内可恢复',danger:true,fn:()=>{ trashItem(it); saveLib(); renderPane(); if(curTab()==='board') renderBoard(); toast(`已删除「${it.name}」${it.onBoard?'，看板上的卡片也已去掉':''}；可在回收站恢复`); }},
  ],{rebuild:()=>itemMenu(a(),it)});
}
/* 删除文件夹：只删文件夹（分析移到未归类）或连同里面的分析彻底删除。用到它的报告按生成时保存的设置继续显示 */
function deleteFolder(fid,withItems){
  const f=folderOf(fid); if(!f) return 0; const its=itemsIn(fid);
  toTrash('topic',f.name,{folder:f,items:withItems?its:[]});
  if(withItems){ LIB.items=LIB.items.filter(x=>x.folder!==fid); if(its.some(x=>x.id===ACTIVE_ITEM)) ACTIVE_ITEM=null; }
  else its.forEach(x=>{ x.folder=null; });
  LIB.folders=LIB.folders.filter(x=>x!==f); if(BOARD_FOLDER===fid) BOARD_FOLDER=undefined;
  saveLib(); renderPane(); if(curTab()==='board') renderBoard(); return its.length;
}
function askDeleteFolder(anchor,fid){
  const f=folderOf(fid); if(!f) return; const n=itemsIn(fid).length;
  if(!n){ deleteFolder(fid,false); toast(`已删除空主题「${f.name}」，可在回收站恢复`); return; }
  menu(anchor,`删除主题「${f.name}」`,[
    [`只删主题，${n} 条分析移到「未归类」`,()=>{ deleteFolder(fid,false); toast(`已删除主题「${f.name}」，${n} 条分析在「未归类」里`); }],
    [`连同里面的 ${n} 条分析一起删除（进回收站）`,()=>{ deleteFolder(fid,true); toast(`已删除主题「${f.name}」和 ${n} 条分析；30 天内可在回收站恢复`); },true],
  ]);
}
/* 主题菜单：常用分析的主题行和看板右栏的主题行共用（3.4.1 起改名 topicMenu，原来和工作文件夹菜单同名，被后面的定义覆盖了） */
function topicMenu(anchor,fid,onBoard){
  const f=folderOf(fid), i=f?LIB.folders.indexOf(f):-1, its=itemsIn(fid), nb=its.filter(x=>x.onBoard).length;
  const after=()=>{ renderPane(); if(curTab()==='board') renderBoard(); };
  menu(anchor,{title:folderName(fid),sub:`${its.length} 条分析 · 看板 ${nb} 张`},[
    !onBoard&&['在看板打开这一页',()=>{ BOARD_FOLDER=fid||null; setTab('board'); }],
    {label:'主题设置…',hint:'统一市场 / 期间 / 说明',fn:()=>openTopicSettings(fid,!!onBoard)},
    f&&['改名…',()=>{ const n=askFolderName(f.name); if(n){ f.name=n; saveLib(); after(); } }],
    onBoard&&nb&&['这一页全部移出看板',()=>{ its.forEach(x=>x.onBoard=false); saveLib(); after(); toast('已全部移出看板，常用分析里都还在'); }],
    '-',
    its.length&&{label:'复制主题…',hint:'可换市场 / 关注对象',fn:()=>openCopyTopic(fid)},
    {label:'导出给同事',hint:'.json',fn:()=>exportLib(fid||null)},
    f&&LIB.folders.length>1&&{row:true,label:'排序',buttons:[['↑ 上移',()=>moveTopic(fid,-1),i<=0],['↓ 下移',()=>moveTopic(fid,1),i>=LIB.folders.length-1]]},
    '-',
    f&&{label:'删除主题…',danger:true,fn:()=>askDeleteFolder(anchor,fid)},
  ]);
}
function libMenu(anchor){
  loadTrash();
  menu(anchor,'常用分析',[
    ['保存当前视图…',()=>openSave(anchor)],
    ['新建主题…',()=>newTopicFlow()],
    LIB.folders.length&&{row:true,label:'主题列表',buttons:[['全部展开',()=>{ LIB_FOLDED.clear(); ls.set('libFolded',[]); renderPane(); }],['全部收起',()=>{ LIB.folders.forEach(f=>LIB_FOLDED.add(f.id)); LIB_FOLDED.add('__loose'); ls.set('libFolded',[...LIB_FOLDED]); renderPane(); }]]},
    '-',
    {label:'导入…',hint:'.json',fn:importLib},
    {label:'全部导出给同事',hint:'.json',fn:()=>exportLib(undefined)},
    '-',
    {label:'回收站',hint:TRASH.length?`${TRASH.length} 条`:'空',fn:openTrash},
  ]);
}
/* 常用分析卡片（统计范围上方）：按文件夹分组、可折叠、可搜索 */
function presetsCard(){
  const z=h('section',{class:'zone presets analysis-navigation'});
  z.append(h('div',{class:'zh'},h('span',{class:'ic'},'★'),h('b',null,'常用分析'),tipEl('把当前的分析（指标、分组、条件等）存下来，按主题归类。主题 = 这里的文件夹 = 看板的一页 = 导出目录。点名称打开；打开「▦ 看板」开关，它就出现在看板对应主题那一页；在这里删除会连看板一起去掉（进回收站，可恢复）。'),h('span',{class:'sp'}),
    h('button',{class:'ib lib-more',title:'更多',onclick:e=>libMenu(e.currentTarget)},'⋯')));
  if(!LIB.items.length&&!LIB.folders.length){ z.append(h('div',{class:'zsub',style:'margin:0'},'还没有保存的分析。点图右上角「☆ 保存」存下来，可以按主题归类，也可以同时放到看板。')); return z; }
  const q=h('input',{class:'inp lib-q',placeholder:'搜索常用分析',value:LIBQ});
  const list=h('div',{class:'lib-list'});
  if(LIB.items.length>=6) z.append(q);
  z.append(list);
  const draw=()=>{
    list.innerHTML=''; const s=LIBQ.trim().toLowerCase();
    const secs=[...LIB.folders.map(f=>[f.id,f.name]),...(itemsIn(null).length?[[null,'未归类']]:[])];
    let shown=0;
    secs.forEach(([fid,name])=>{
      const its=itemsIn(fid).filter(x=>!s||x.name.toLowerCase().includes(s)); if(s&&!its.length) return;
      const key=fid||'__loose', folded=!s&&LIB_FOLDED.has(key), nb=itemsIn(fid).filter(x=>x.onBoard).length;
      list.append(h('div',{class:'lib-f'},
        h('button',{class:'lib-ft',onclick:()=>{ LIB_FOLDED.has(key)?LIB_FOLDED.delete(key):LIB_FOLDED.add(key); ls.set('libFolded',[...LIB_FOLDED]); draw(); }},
          h('span',{class:'car'},folded?'▸':'▾'),h('span',{class:'nm'},name),h('em',null,String(itemsIn(fid).length)),nb?h('span',{class:'onb',title:`${nb} 条在看板「${name}」页上`},'看板 '+nb):null,
          (()=>{ const k=itemsIn(fid).filter(x=>cfgProblems(x.cfg).length).length; return k?h('span',{class:'stale',title:`${k} 条分析和当前数据对不上`},'⚠ '+k):null; })()),
        h('button',{class:'ib',title:'主题操作（设置、复制、删除）',onclick:e=>topicMenu(e.currentTarget,fid)},'⋯')));
      const tl=topicLine(fid), ds=fid?(folderOf(fid)||{}).desc:LIB.looseDesc; if(!folded&&(tl||ds)) list.append(h('div',{class:'lib-tl'},[ds,tl].filter(Boolean).join(' · ')));
      if(folded) return;
      if(!its.length) list.append(h('div',{class:'lib-empty'},'空主题：保存时选它即可放进来'));
      its.forEach(it=>{ shown++;
        list.append(h('div',{class:'lib-i'+(it.id===ACTIVE_ITEM?' on':''),'data-id':it.id},
          h('button',{class:'lib-n',title:it.name,onclick:()=>applyItem(it)},it.name),staleMark(cfgProblems(it.cfg)),
          h('button',{class:'lib-b'+(it.onBoard?' on':''),title:it.onBoard?`在看板「${folderName(it.folder)}」页上，点一下移出`:'不在看板上，点一下放上去','aria-label':it.onBoard?'移出看板':'放到看板',onclick:()=>{ it.onBoard=!it.onBoard; saveLib(); draw(); toast(it.onBoard?`已放到看板「${folderName(it.folder)}」`:'已移出看板'); }},'▦'),
          h('button',{class:'ib',title:'更多',onclick:e=>itemMenu(e.currentTarget,it)},'⋯')));
      });
    });
    if(s&&!shown) list.append(h('div',{class:'lib-empty'},'没有匹配的分析'));
  };
  q.oninput=()=>{ LIBQ=q.value; draw(); };
  draw(); return z;
}
/* 导出 / 导入（JSON 文件，可发给同事） */
function checkImportedLibrary(o){
 requireProjectRules();if(o.type!=='gfk-dashboard-lib'||!Array.isArray(o.items))throw new Error('不是工作台导出的常用分析文件');
 if(RULE_POLICY&&o.ruleHash!==RULE_POLICY.hash&&!(RULE_POLICY.history||[]).some(x=>x.hash===o.ruleHash))throw new Error(o.ruleHash?'分析文件的分类口径与当前项目不同，请在对应项目中使用':'这个分析文件缺少口径记录，3.0 暂不导入旧版分析；请在当前项目重新保存分析');
 for(const item of o.items){if(!item||!item.cfg)throw new Error('分析文件缺少图表设置');normCfg(clone(item.cfg));}
}
function exportLib(fid){
  const folders=fid===undefined?LIB.folders:fid?[folderOf(fid)]:[];
  const items=fid===undefined?LIB.items:itemsIn(fid);
  const data={type:'gfk-dashboard-lib',version:2,ruleHash:ruleHash(),exportedAt:new Date().toISOString(),folders:folders.map(f=>({id:f.id,name:f.name,desc:f.desc||'',market:f.market||'',period:f.period||{on:false}})),items:items.map(x=>({name:x.name,folder:x.folder,cfg:x.cfg,onBoard:!!x.onBoard,view:x.view||undefined}))};
  exportOut('other',safeName('常用分析_'+(fid===undefined?'全部':folderName(fid)))+'.json',new Blob([JSON.stringify(data,null,1)],{type:'application/json'}),'');
}
function importLib(){
  const fi=h('input',{type:'file',accept:'.json'});
  fi.onchange=async()=>{
    try{
      const o=JSON.parse(await fi.files[0].text()); checkImportedLibrary(o);
      const map={}; (o.folders||[]).forEach(f=>{ const ex=LIB.folders.find(x=>x.name===f.name); if(ex){ map[f.id]=ex.id; return; } const nf=newFolder(f.name); nf.desc=f.desc||''; nf.market=f.market||''; if(f.period) nf.period=f.period; map[f.id]=nf.id; });
      o.items.forEach(x=>x&&x.cfg&&LIB.items.push(Object.assign({id:uid(),name:x.name||'未命名',folder:x.folder?map[x.folder]||null:null,cfg:x.cfg,onBoard:!!x.onBoard},CARD_VIEW[x.view]&&x.view!=='chart'?{view:x.view}:{})));
      saveLib(); renderPane(); if(!$('#board').hidden) renderBoard(); toast(`已导入 ${o.items.length} 条（同名主题自动合并）`);
    }catch(e){ alert('导入失败：'+e.message); }
  };
  fi.click();
}

/* 统一演示模式管理器（大盘 / 对阵互斥，单入口退出） */
function exitPresent(){
  if(typeof LINEUP_PRESENT!=='undefined'&&LINEUP_PRESENT&&typeof setLineupPresent==='function') setLineupPresent(false);
  if(typeof OV!=='undefined'&&OV.present&&typeof setOverviewPresent==='function') setOverviewPresent(false);
}
function enterPresent(tab){
  const t=tab||(typeof curTab==='function'?curTab():'explore');
  exitPresent();
  if(t==='lineup'&&typeof setLineupPresent==='function') setLineupPresent(true);
  else if(t==='overview'&&typeof setOverviewPresent==='function') setOverviewPresent(true);
}
/* 统一右侧抽屉折叠入口（快捷键 [ ，分析 / 看板 / 报告一致） */
function toggleActiveWorkspaceNav(){
  const t=typeof curTab==='function'?curTab():'explore';
  if(t==='explore'&&typeof toggleExplorePane==='function'){ toggleExplorePane(); return true; }
  if(t==='board'||t==='report'){ toggleWorkspaceNav(t); return true; }
  return false;
}
/* 五板块统一上下文深链跳转（市场 / 期间 / 品类 / 价位带 / 品牌 / 对阵 ID） */
function navigateWithContext(tab,ctx){
  ctx=ctx||{};
  if(tab==='lineup'){
    if(ctx.lineupId&&typeof LINEUPS!=='undefined'&&LINEUPS.some(x=>x.id===ctx.lineupId)){
      LINEUP_ACTIVE=ctx.lineupId;
    }
    const lu=typeof activeLineup==='function'?activeLineup():null;
    if(lu){
      if(ctx.market) lu.market=ctx.market;
      if(ctx.period) lu.period=clone(ctx.period);
      if(typeof saveLineups==='function') saveLineups();
    }
    setTab('lineup');
    return true;
  }
  if(tab==='overview'){
    if(typeof OV!=='undefined'){
      if(ctx.market) OV.market=ctx.market;
      if(ctx.period) OV.period=clone(ctx.period);
    }
    setTab('overview');
    return true;
  }
  if(tab==='explore'){
    if(ctx.market){ CUR_MKT=ctx.market; ls.set('market',CUR_MKT); RANKS.clear(); }
    if(ctx.cfg){
      STATE=normCfg(clone(ctx.cfg));
    }else{
      const next=clone(STATE);
      if(ctx.period) next.period=clone(ctx.period);
      if(ctx.x&&F(ctx.x)) next.x=ctx.x;
      if(ctx.s!==undefined) next.s=ctx.s&&F(ctx.s)?ctx.s:null;
      const filters=(next.filters||[]).filter(f=>{
        if(ctx.seg&&f.key==='SEG') return false;
        if(ctx.priceBand&&(f.key==='PBAND'||f.key==='PRICE')) return false;
        if(ctx.brand&&f.key==='BRAND') return false;
        return true;
      });
      if(ctx.seg&&F('SEG')) filters.push({id:uid(),key:'SEG',type:'values',values:[String(ctx.seg)],exclude:false,scope:'both'});
      if(ctx.priceBand&&F('PBAND')) filters.push({id:uid(),key:'PBAND',type:'values',values:[String(ctx.priceBand)],exclude:false,scope:'both'});
      if(ctx.priceRange&&Array.isArray(ctx.priceRange)&&F('PRICE')) filters.push({id:uid(),key:'PRICE',type:'range',min:ctx.priceRange[0],max:ctx.priceRange[1],scope:'both'});
      if(ctx.brand&&F('BRAND')) filters.push({id:uid(),key:'BRAND',type:'values',values:[String(ctx.brand)],exclude:false,scope:ctx.brandScope==='num'?'num':'both'});
      next.filters=filters;
      STATE=normCfg(next);
    }
    ACTIVE_ITEM=null;
    dropStaleFilters();
    setTab('explore');
    render();
    return true;
  }
  if(tab==='npd'){
    if(typeof NPD_UI!=='undefined'){
      if(ctx.subtab) NPD_UI.subtab=ctx.subtab;
      if(ctx.market) NPD_UI.defMarket=ctx.market;
      if(ctx.seg) NPD_UI.defSeg=ctx.seg;
      if(ctx.priceBand) NPD_UI.defBand=ctx.priceBand;
      if(ctx.group) NPD_UI.filterGroup=ctx.group;
    }
    setTab('npd');
    if(typeof renderNpdTab==='function') renderNpdTab();
    return true;
  }
  if(tab==='board'){
    if(ctx.folderId!==undefined) BOARD_FOLDER=ctx.folderId;
    setTab('board');
    if(typeof renderBoard==='function') renderBoard();
    return true;
  }
  setTab(tab);
  return true;
}
/* 看板撤销 / 重做栈 + 临时聚焦过滤 + 一键导出 16:9 PPTX */
const BOARD_UNDO=[], BOARD_REDO=[];
let BOARD_TEMP_FOCUS='';
let BOARD_CROSS_FILTERS=[]; // [{ key, label, sourceCardId }]
function toggleBoardCrossFilter(key,label,sourceCardId){
  if(!key||!label||label===OTHER||!F(key)) return;
  const idx=BOARD_CROSS_FILTERS.findIndex(x=>x.key===key&&x.label===label);
  if(idx>=0){
    BOARD_CROSS_FILTERS.splice(idx,1);
    toast(`已取消看板联动：${fieldName(key)} = ${label}`);
  }else{
    BOARD_CROSS_FILTERS=BOARD_CROSS_FILTERS.filter(x=>x.key!==key);
    BOARD_CROSS_FILTERS.push({key,label,sourceCardId:sourceCardId||null});
    toast(`看板已跨图联动：${fieldName(key)} = ${label}（再次点击取消）`);
  }
  renderBoard();
}
function clearBoardCrossFilters(){
  if(!BOARD_CROSS_FILTERS.length) return;
  BOARD_CROSS_FILTERS=[];
  renderBoard();
  toast('已清除看板跨图联动');
}
function applyBoardCrossFilters(cfg,cardId){
  if(!BOARD_CROSS_FILTERS.length||!DS) return cfg;
  const out=clone(cfg);
  for(const cf of BOARD_CROSS_FILTERS){
    if(cf.sourceCardId&&cf.sourceCardId===cardId){
      if(out.x===cf.key) out.hl=cf.label;
      continue;
    }
    if(!F(cf.key)) continue;
    out.filters=(out.filters||[]).filter(f=>!(f.scope==='both'&&f.type==='values'&&f.key===cf.key));
    out.filters.push({id:'bcf_'+cf.key,key:cf.key,type:'values',values:[cf.label],exclude:false,scope:'both'});
  }
  return out;
}
function boardPushUndo(label){
  BOARD_UNDO.push({label:label||'看板修改',lib:clone(LIB),folder:BOARD_FOLDER});
  if(BOARD_UNDO.length>30) BOARD_UNDO.shift();
  BOARD_REDO.length=0;
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
}
function boardUndo(){
  if(!BOARD_UNDO.length) return;
  const prev=BOARD_UNDO.pop();
  BOARD_REDO.push({label:prev.label,lib:clone(LIB),folder:BOARD_FOLDER});
  LIB=prev.lib; BOARD_FOLDER=prev.folder;
  saveLib(); renderPane(); renderBoard();
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
  toast('已撤销：'+prev.label);
}
function boardRedo(){
  if(!BOARD_REDO.length) return;
  const next=BOARD_REDO.pop();
  BOARD_UNDO.push({label:next.label,lib:clone(LIB),folder:BOARD_FOLDER});
  LIB=next.lib; BOARD_FOLDER=next.folder;
  saveLib(); renderPane(); renderBoard();
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
  toast('已重做：'+next.label);
}
function applyBoardTempFocus(cfg){
  if(!BOARD_TEMP_FOCUS||!DS) return cfg;
  const out=clone(cfg);
  const fkey=F('GROUPF')?'GROUPF':(F('BRAND')?'BRAND':null);
  if(!fkey) return out;
  out.filters=(out.filters||[]).filter(f=>!(f.scope==='num'&&f.key===fkey));
  out.filters.push({id:'bfocus',key:fkey,type:'values',values:[BOARD_TEMP_FOCUS],exclude:false,scope:'num'});
  return out;
}
async function buildBoardPptxArtifact(fid){
  if(!window.AnyDPPT||!AnyDPPT.buildBoardPptxBlob) return null;
  const realFid=fid===undefined?(BOARD_FOLDER===undefined?null:BOARD_FOLDER):fid;
  const fname=folderName(realFid), bp=periodOf(realFid), tm=topicMkt(realFid);
  const items=itemsIn(realFid).filter(x=>x.onBoard);
  if(!items.length) return null;
  const cards=[];
  await withViews(async()=>{
    for(const [i,it] of items.entries()){
      showLoading(`看板出图 ${i+1}/${items.length}：${it.name}`,{completed:i,total:items.length,unit:'张卡片'}); await tick();
      if(tm){ CUR_MKT=tm; RANKS.clear(); }
      const baseCfg=applyBoardTempFocus(it.cfg);
      useCfg(baseCfg,bp.on&&bp.from&&bp.to?{k:'custom',from:bp.from,to:bp.to}:null); ACTIVE_ITEM=it.id;
      const vw=it.view||'chart';
      const s=await snapView(920,vw==='table'||vw==='models');
      const r=s.r;
      let rows=null;
      if(vw==='table') rows=r.table;
      else if(vw==='models') rows=[['型号','品牌','销量','份额','均价'],...(r.models||[]).slice(0,10).map(m=>[m.型号,m.品牌,m.销量,m.份额,m.均价])];
      cards.push({
        title:it.name,
        subtitle:`${r.period||''} · ${marketText()}${BOARD_TEMP_FOCUS?' · 聚焦 '+BOARD_TEMP_FOCUS:''}`,
        dataUrl:vw==='chart'?s.img:null,
        rows,
        facts:r.facts||[],
        wide:cardWide(it,null),
      });
    }
  });
  const res=AnyDPPT.buildBoardPptxBlob({
    title:`${fname} · 主题看板`,
    subtitle:`${topicLine(realFid)||marketText()}${BOARD_TEMP_FOCUS?' · 临时聚焦：'+BOARD_TEMP_FOCUS:''}`,
    cards,
    appVer:AnyDVersion.app,
  });
  return {name:`${dirSafe(fname)}_主题看板.pptx`,blob:res.blob,slides:res.slides};
}
async function exportBoardPptx(fid){
  if(!window.AnyDPPT||!AnyDPPT.buildBoardPptxBlob){ toast('PPT 导出模块未加载'); return null; }
  return withOperation('导出看板 PPT',['采集看板卡片图表','组装 16:9 PPTX'],async()=>{
    const art=await buildBoardPptxArtifact(fid);
    if(!art){ toast('当前主题看板暂无卡片'); return null; }
    operationStage(1,'保存看板 PPT 文件…'); await tick();
    return exportOut('report',art.name,art.blob,folderName(fid===undefined?BOARD_FOLDER:fid));
  });
}
/* ============================== 看板页：一个文件夹一页 ============================== */
const TAB_DIRTY={explore:false,board:true,report:true,lineup:true,overview:true,npd:true,plan:true};
const TAB_RENDERED={explore:true,board:false,report:false,lineup:false,overview:false,npd:false,plan:false};
const TAB_VIEW_MAP={explore:'#explore',board:'#board',report:'#reportView',lineup:'#lineupView',overview:'#overviewView',npd:'#npdView',plan:'#planView'};
function markTabsDirty(tabs){
  (tabs||['board','report','lineup','overview','npd','plan']).forEach(t=>{ if(t in TAB_DIRTY) TAB_DIRTY[t]=true; });
}
function syncTabIndicator(instant){
  const ind=$('#tabIndicator'); if(!ind||!ind.style) return;
  const active=document.querySelector('header.top .seg-ctl .tab.on');
  if(!active||!active.offsetWidth){ ind.style.opacity='0'; return; }
  if(instant) ind.classList.add('no-anim');
  ind.style.opacity='1';
  ind.style.width=active.offsetWidth+'px';
  ind.style.transform=`translate3d(${active.offsetLeft}px,0,0)`;
  if(instant) requestAnimationFrame(()=>ind.classList.remove('no-anim'));
}
function resizeTabCharts(t){
  if(t==='explore'){ if(chart&&chart.resize) chart.resize(); }
  else if(t==='board'){ BOARD_CHARTS.forEach(c=>c&&!c.isDisposed?.()&&c.resize()); }
  else if(t==='report'){ if(typeof REPORT_CHARTS!=='undefined') REPORT_CHARTS.forEach(c=>c&&!c.isDisposed?.()&&c.resize()); }
  else if(t==='lineup'){ if(typeof LINEUP_PK_CHART!=='undefined'&&LINEUP_PK_CHART&&!LINEUP_PK_CHART.isDisposed?.()) LINEUP_PK_CHART.resize(); if(typeof syncLineupXBar==='function') syncLineupXBar(); }
  else if(t==='overview'&&typeof resizeOverviewCharts==='function'){ resizeOverviewCharts(); }
  else if(t==='npd'&&typeof resizeNpdCharts==='function'){ resizeNpdCharts(); }
}
function setTab(t){
  if(WEB&&!projectRulesReady()&&!WEB.restoring&&t!=='explore'){openProjectRules();return;}
  if(t!=='lineup'&&LINEUP_PRESENT) setLineupPresent(false);
  if(t!=='overview'&&typeof setOverviewPresent==='function'&&typeof OV!=='undefined'&&OV.present) setOverviewPresent(false);
  $$('.tab').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));
  $('#explore').hidden=t!=='explore'; $('#board').hidden=t!=='board'; $('#reportView').hidden=t!=='report'; $('#lineupView').hidden=t!=='lineup'; $('#overviewView').hidden=t!=='overview'; if($('#npdView')) $('#npdView').hidden=t!=='npd'; if($('#planView')) $('#planView').hidden=t!=='plan';
  syncTabIndicator(false);
  const viewEl=$(TAB_VIEW_MAP[t]);
  if(viewEl&&viewEl.classList){
    clearTimeout(viewEl._tabEnterT);
    viewEl.classList.remove('tab-enter');
    void viewEl.offsetWidth;
    viewEl.classList.add('tab-enter');
    viewEl._tabEnterT=setTimeout(()=>viewEl.classList.remove('tab-enter'),460);
  }
  const cached=!TAB_DIRTY[t]&&TAB_RENDERED[t]&&!(t==='lineup'&&!$('#lineupView')?.children?.length);
  if(cached){
    requestAnimationFrame(()=>resizeTabCharts(t));
  }else{
    if(t==='board') renderBoard();
    else if(t==='report') renderReportTab();
    else if(t==='lineup') renderLineupTab();
    else if(t==='overview') renderOverviewTab();
    else if(t==='npd'&&typeof renderNpdTab==='function') renderNpdTab();
    else if(t==='plan'&&typeof renderPlanTab==='function') renderPlanTab();
    else setTimeout(()=>chart&&chart.resize(),0);
  }
  if(typeof APP_ZOOM!=='undefined'&&APP_ZOOM.mode==='auto'&&typeof applyAppZoom==='function'){
    requestAnimationFrame(()=>applyAppZoom(APP_ZOOM,{skipSave:true,announce:false}));
  }
  if(typeof applyContentZoom==='function') applyContentZoom(t,null,{skipSave:true,announce:false});
  if(typeof syncLineupViewportLock==='function') syncLineupViewportLock();
  if(typeof syncPlanViewportLock==='function') syncPlanViewportLock();
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
}
/* 看板与报告各自记住侧栏状态，只属于浏览器界面偏好。 */
const NAV_VIEW={board:{root:'#board',side:'#boardNavigation',button:'#btnBoardImmersive',key:'boardNavCollapsed'},report:{root:'#reportView',side:'#reportNavigation',button:'#btnReportImmersive',key:'reportNavCollapsed'}};
function syncWorkspaceNav(view){
 const v=NAV_VIEW[view],root=$(v.root),side=$(v.side),button=$(v.button),collapsed=ls.get(v.key,false)===true;
 root.dataset.navCollapsed=String(collapsed);side.hidden=collapsed;
 if(button){button.replaceChildren(uiIcEl(collapsed?'sidebar':'expand',14),document.createTextNode(collapsed?'展开侧栏':'沉浸浏览'));button.setAttribute('aria-expanded',String(!collapsed));button.setAttribute('aria-pressed',String(collapsed));button.setAttribute('aria-controls',side.id);button.title=collapsed?'展开右侧管理栏':'向右收起管理栏，让内容铺满';button.onclick=()=>toggleWorkspaceNav(view);}
}
async function toggleWorkspaceNav(view){
 const v=NAV_VIEW[view],root=$(v.root),side=$(v.side),button=$(v.button);if(!button||button.disabled)return;button.disabled=true;
 const collapse=root.dataset.navCollapsed!=='true',reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const animate=async frames=>{if(!reduced&&side.animate)try{await side.animate(frames,{duration:170,easing:'cubic-bezier(.2,.7,.2,1)'}).finished;}catch{}};
 try{
  root.classList.add('workspace-nav-moving');
  if(collapse)await animate([{opacity:1,transform:'translateX(0)'},{opacity:0,transform:'translateX(38px)'}]);
  ls.set(v.key,collapse);syncWorkspaceNav(view);
  if(!collapse)await animate([{opacity:0,transform:'translateX(38px)'},{opacity:1,transform:'translateX(0)'}]);
  await new Promise(requestAnimationFrame);BOARD_CHARTS.forEach(c=>c.resize());REPORT_CHARTS.forEach(c=>c.resize());window.dispatchEvent(new Event('resize'));
 }finally{root.classList.remove('workspace-nav-moving');button.disabled=false;}
}
function reportImmersiveButton(){return h('button',{id:'btnReportImmersive',class:'btn sm workspace-nav-toggle'},uiIcEl('expand',14),'沉浸浏览');}
function updateBoardCount(){ const n=LIB.items.filter(x=>x.onBoard).length; $('#boardCount').textContent=n?`(${n})`:''; }
/* 图右上角的保存按钮：随状态变化。没存过 → ☆ 保存；是某条常用分析且没改 → ★ 已保存（菜单）；改过 → 保存修改 ▾ */
function renderSaveBtn(){
  const box=$('#saveBox'); if(!box||!STATE) return; box.innerHTML='';
  renderEditBar(); if(EDIT){ box.append(h('span',{class:'note'},'修改中 · 在上方保存')); return; }
  const act=ACTIVE_ITEM&&LIB.items.find(x=>x.id===ACTIVE_ITEM);
  if(!act){ box.append(h('button',{class:'btn sm primary',title:'存成常用分析，可以同时放到看板',onclick:e=>openSave(e.currentTarget)},'☆ 保存')); return; }
  const tn=folderName(act.folder), saveAs=()=>openSave($('#saveBox'),{saveAs:true,name:act.name+'（副本）',folder:act.folder||null});
  const changed=JSON.stringify(noPeriod(act.cfg))!==JSON.stringify(noPeriod(STATE));
  if(changed){
    box.append(h('span',{class:'split'},
      h('button',{class:'btn sm primary',title:`用当前视图覆盖「${act.name}」`,onclick:()=>{ act.prevCfg=clone(act.cfg); act.cfg=clone(STATE); saveLib(); renderPane(); renderSaveBtn(); toast(`已保存修改到「${act.name}」`); }},'保存修改'),
      h('button',{class:'btn sm primary split-r',title:'另存为、放弃修改','aria-label':'更多保存方式',onclick:e=>menu(e.currentTarget,{title:act.name,sub:'有改动，还没保存'},[
        ['另存为新分析…',saveAs],
        ['放弃修改',()=>{ applyItem(act); }]])},'▾')));
    return;
  }
  const savedMenu=()=>{ const a=$('#saveBox .saved'); if(!a) return; menu(a,{title:act.name,sub:'已保存 · 主题：'+tn},[
    ...boardItems(act,()=>renderPane()),
    '-',
    ['改名…',()=>renameItem(act,()=>{ renderPane(); renderSaveBtn(); })],
    ['移到其他主题…',()=>moveMenu($('#saveBox .saved'),act,()=>{ renderPane(); renderSaveBtn(); })],
    ['另存为新分析…',saveAs]],{rebuild:savedMenu}); };
  box.append(h('button',{class:'btn sm saved',title:`已保存为「${act.name}」· 主题「${tn}」`,onclick:savedMenu},'★ 已保存 ▾'));
}
const boardTabs=()=>[...LIB.folders.map(f=>f.id),...(itemsIn(null).some(x=>x.onBoard)?[null]:[])];   // 每个主题一页（空主题也显示，方便新建页后往里放）
function periodOf(fid){ if(fid){ const f=folderOf(fid); f.period=f.period||{on:false}; return f.period; } LIB.loosePeriod=LIB.loosePeriod||{on:false}; return LIB.loosePeriod; }
/* 3.4.1：图表跟着自己的容器重画（看板列宽变化、出现滚动条、侧栏收起都会触发），不只靠窗口缩放 */
let CHART_RO_FRAME=0;
const CHART_RO=window.ResizeObserver?new ResizeObserver(entries=>{ const els=entries.map(e=>e.target); cancelAnimationFrame(CHART_RO_FRAME); CHART_RO_FRAME=requestAnimationFrame(()=>els.forEach(el=>{ const ec=window.echarts&&echarts.getInstanceByDom(el); if(ec&&!ec.isDisposed()) ec.resize(); })); }):null;
function watchChart(ec){ if(CHART_RO&&ec) CHART_RO.observe(ec.getDom()); return ec; }
function disposeChartList(list){
  if(list._io){ try{ list._io.disconnect(); }catch{} list._io=null; }
  list._gen=(list._gen||0)+1;
  list.splice(0).forEach(c=>{ try{ if(CHART_RO) CHART_RO.unobserve(c.getDom()); c.dispose(); }catch(e){} });
}
function mountChartsStaggered(jobs,list){
  if(!jobs||!jobs.length||!window.echarts) return;
  const gen=list._gen=(list._gen||0)+1;
  const mountOne=job=>{
    if(list._gen!==gen||!job.el||job.el.isConnected===false) return;
    if(job.el.classList) job.el.classList.remove('skel-chart');
    try{
      const ec=job.mount();
      if(ec) list.push(watchChart(ec));
    }catch(e){ if(job.onError) job.onError(e); else job.el.textContent='无法计算：'+e.message; }
  };
  if(typeof IntersectionObserver==='undefined'||BRIDGE.instant||jobs.length<=2){
    jobs.forEach(mountOne); return;
  }
  const queue=[]; let pumpId=0;
  const pump=()=>{
    pumpId=0; if(list._gen!==gen) return;
    for(let k=0;k<2&&queue.length;k++) mountOne(queue.shift());
    if(queue.length) pumpId=requestAnimationFrame(pump);
  };
  const enqueue=job=>{ if(job._queued) return; job._queued=true; queue.push(job); if(!pumpId) pumpId=requestAnimationFrame(pump); };
  const io=new IntersectionObserver(entries=>{
    entries.forEach(en=>{
      if(!en.isIntersecting) return;
      const job=en.target._stJob;
      if(job){ io.unobserve(en.target); enqueue(job); }
    });
  },{rootMargin:'260px 0px'});
  list._io=io;
  jobs.forEach((job,i)=>{
    if(job.el.classList) job.el.classList.add('skel-chart');
    job.el._stJob=job;
    if(i<2) enqueue(job);
    else io.observe(job.el);
  });
}
/* 天然需要宽度的卡片占整行：气泡矩阵、小多图、散点矩阵、集合交叉、多维流向、地图、平行坐标、列多的热力图、型号榜；也可以在卡片 ⋯ 里手动设 */
const CARD_SIZE={auto:'自动',normal:'标准',wide:'整行'};
const WIDE_CHARTS=new Set(['bmatrix','multiples','splom','upset','parcats','sankey','map','bubblemap','parallel','icicle','ridgeline']);
function cardWide(it,spec){ if(it.size==='wide') return true; if(it.size==='normal') return false; if(it.view==='models') return true; return !!spec&&(spec.multiMetric>=2||WIDE_CHARTS.has(spec.type)||(spec.type==='heatmap'&&spec.NX>10)); }
function boardQuickBar(fid){
  if(!DS) return null;
  const bar=h('div',{class:'board-quick'});
  const C=mktCol();
  if(C&&C.labels.length>1){
    const curM=marketOf(fid), mkts=C.labels.slice().sort(natCmp);
    const msel=h('select',{'aria-label':'主题统一市场',title:'快速切换当前主题的统一市场'});
    msel.append(h('option',{value:''},`市场：跟随分析页 (${CUR_MKT==='ALL'?'全部':CUR_MKT})`));
    mkts.forEach(l=>msel.append(h('option',{value:l},'市场：'+l)));
    if(curM&&!mkts.includes(curM)) msel.append(h('option',{value:curM},`市场：${curM}（缺失）`));
    msel.value=curM||'';
    msel.onchange=()=>{
      const f=fid?folderOf(fid):null;
      if(f) f.market=msel.value; else LIB.looseMarket=msel.value;
      saveLib(); renderPane(); renderBoard();
    };
    bar.append(msel);
  }
  const bp=periodOf(fid);
  const presets=[['ytd','今年 (YTD)'],['mat','近 12 月 (MAT)'],['l3m','近 3 月'],['lastyear','去年全年'],['all','全部期间']];
  const psel=h('select',{'aria-label':'主题统一期间',title:'快速切换当前主题的统一期间'});
  psel.append(h('option',{value:'__own'},'期间：各卡片自带'));
  let curP='__own';
  presets.forEach(([k,lb])=>{
    const [lo,hi]=resolvePeriod({k}), fym=ymOfA(DS.baseA+lo), tym=ymOfA(DS.baseA+hi);
    psel.append(h('option',{value:k},'期间：'+lb));
    if(bp.on&&bp.from===fym&&bp.to===tym&&curP==='__own') curP=k;
  });
  if(bp.on&&bp.from&&bp.to&&curP==='__own'){
    psel.append(h('option',{value:'__custom'},`期间：${ymText(bp.from)} – ${ymText(bp.to)}`));
    curP='__custom';
  }
  psel.value=curP;
  psel.onchange=()=>{
    const v=psel.value;
    if(v==='__custom') return;
    if(v==='__own'){ bp.on=false; }
    else{ const [lo,hi]=resolvePeriod({k:v}); Object.assign(bp,{on:true,from:ymOfA(DS.baseA+lo),to:ymOfA(DS.baseA+hi)}); }
    saveLib(); renderPane(); renderBoard();
  };
  bar.append(psel);
  const fkey=F('GROUPF')?'GROUPF':(F('BRAND')?'BRAND':null);
  if(fkey){
    const vals=dim(fkey,0,{}).labels.filter(x=>x!==EMPTY).slice(0,40);
    if(vals.length){
      const fsel=h('select',{'aria-label':'看板临时聚焦对象',title:'临时将本页所有卡片的关注对象覆盖为指定集团/品牌（不改动已保存配置）'});
      fsel.append(h('option',{value:''},'聚焦：各卡片自带'));
      vals.forEach(v=>fsel.append(h('option',{value:v},'聚焦：'+v)));
      fsel.value=BOARD_TEMP_FOCUS||'';
      fsel.onchange=()=>{ BOARD_TEMP_FOCUS=fsel.value; renderBoard(); };
      bar.append(fsel);
    }
  }
  bar.append(h('button',{class:'btn sm ghost',title:'主题详细设置（自定义起止月份、说明、复制、删除）',onclick:()=>openTopicSettings(fid,true)},uiIcEl('sliders',13),'设置'));
  return bar;
}
function renderBoard(){
  TAB_DIRTY.board=false; TAB_RENDERED.board=true;
  disposeChartList(BOARD_CHARTS);
  syncWorkspaceNav('board');
  const grid=$('#boardGrid'), tabsBox=$('#boardTabs'); grid.innerHTML=''; tabsBox.innerHTML='';
  const tabs=boardTabs();
  $('#boardActs').hidden=!tabs.length; $('#boardInfo').innerHTML='';   // 市场、期间、说明都在右栏主题的「⋯ → 主题设置」里改
  $('#btnNewTopic').onclick=()=>newTopicFlow(f=>{BOARD_FOLDER=f.id;renderBoard();});
  $('#boardTitle').textContent='看板';
  if(!tabs.length){tabsBox.append(h('p',{class:'navigation-note'},'还没有主题'));grid.append(h('div',{class:'empty'},'看板按主题分页，一个主题一页。先点右侧「＋ 新建主题」，再在分析页保存分析并勾选「同时放到看板」。'));return;}
  if(BOARD_FOLDER===undefined) BOARD_FOLDER=ls.get('boardFolder',undefined);
  if(!tabs.includes(BOARD_FOLDER===undefined?'x':BOARD_FOLDER)) BOARD_FOLDER=tabs[0];
  const fid=BOARD_FOLDER; ls.set('boardFolder',fid);
  $('#boardTitle').textContent=folderName(fid);
  tabs.forEach(t=>{ const tab=h('button',{class:'workspace-nav-item board-topic'+(t===fid?' on':''),role:'tab','aria-selected':String(t===fid),tabindex:t===fid?'0':'-1',onclick:()=>{BOARD_FOLDER=t;renderBoard();},onkeydown:e=>{const at=tabs.indexOf(t),next=e.key==='ArrowDown'?(at+1)%tabs.length:e.key==='ArrowUp'?(at+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:null;if(next!=null){e.preventDefault();BOARD_FOLDER=tabs[next];renderBoard();$('#boardTabs [aria-selected="true"]').focus();}}},h('span',{class:'nav-item-title'},folderName(t)),h('em',null,itemsIn(t).filter(x=>x.onBoard).length+' 张图表'));
    tabsBox.append(h('div',{class:'board-topic-row'},tab,h('button',{class:'board-topic-more',title:'主题设置（统一市场 / 期间 / 说明）、改名、复制、删除','aria-label':`主题「${folderName(t)}」更多操作`,onclick:e=>topicMenu(e.currentTarget,t,true)},'⋯'))); });
  { const ds=fid?(folderOf(fid)||{}).desc:LIB.looseDesc, tl=topicLine(fid), info=$('#boardInfo');
    if(ds||tl) info.append(h('span',{class:'board-info-txt'},[ds,tl].filter(Boolean).join(' · ')));
    const qb=boardQuickBar(fid); if(qb) info.append(qb);
    if(BOARD_CROSS_FILTERS.length){
      info.append(h('div',{class:'board-cf-bar',style:'display:flex;align-items:center;gap:6px;flex-wrap:wrap;width:100%;padding:6px 10px;margin-top:4px;border-radius:8px;background:var(--accent-bg,rgba(1,90,170,.08));border:1px solid var(--bd);font-size:12px'},
        h('b',null,'🔗 跨图联动筛选：'),
        ...BOARD_CROSS_FILTERS.map(cf=>h('span',{class:'schip num'},h('span',null,`${fieldName(cf.key)} = ${cf.label}`),h('button',{type:'button',class:'schip-x',title:'移除该联动筛选',onclick:()=>toggleBoardCrossFilter(cf.key,cf.label,cf.sourceCardId)},'×'))),
        h('button',{type:'button',class:'link muted',style:'margin-left:auto',onclick:clearBoardCrossFilters},'清除全部联动')));
    } }
  const bp=periodOf(fid), T=tokens(), cards=itemsIn(fid).filter(x=>x.onBoard), tm=topicMkt(fid), pending=[];
  if(!cards.length) grid.append(h('div',{class:'empty'},`这一页还没有卡片：在右侧「常用分析」的「${folderName(fid)}」里打开某条的「▦ 看板」开关，或在分析页点图右上角「☆ 保存」，选这个主题并勾选「同时放到看板」。`));
  cards.forEach((it,i)=>{
    const cfg=normCfg(applyBoardCrossFilters(applyBoardTempFocus(it.cfg),it.id)); if(bp.on&&bp.from&&bp.to) cfg.period={k:'custom',from:bp.from,to:bp.to};
    const nt=h('p',{class:'note'}), ch=h('div',{class:'chart'});
    const b=(t,fn,title)=>h('button',{class:'btn sm',title:title||null,onclick:fn},t);
    const swap=j=>{ boardPushUndo(`调整「${it.name}」顺序`); const a=LIB.items.indexOf(it), c=LIB.items.indexOf(cards[j]); [LIB.items[a],LIB.items[c]]=[LIB.items[c],LIB.items[a]]; saveLib(); renderBoard(); };
    let res=null, spec=null, err=null;
    try{ res=withMkt(tm,()=>enrich(compute(cfg))); if(!it.view) spec=chartSpec(res,T,true); }catch(e){ err=e; }
    const box=h('div',{class:'card bcard'+(cardWide(it,spec)?' wide':'')},h('div',{class:'card-h'},h('div',null,h('h2',null,it.name,staleMark(cfgProblems(it.cfg))),nt),h('div',{class:'card-actions'},
      b('查看 / 修改',()=>startEdit({from:'board',item:it}),'在分析页查看这张图的完整设置和数据表，也可以修改（维度、指标、条件），保存后回到看板'),   // 3.7.1：原「修改」
      h('button',{class:'btn sm icon-sm',title:'更多：显示方式、宽度、位置、改名、移出','aria-label':'更多',onclick:e=>{ const a=e.currentTarget; menu(a,{title:it.name,sub:'主题：'+folderName(it.folder)},[
        cards.length>1&&{row:true,label:'位置',buttons:[['← 往前',()=>swap(i-1),i===0],['往后 →',()=>swap(i+1),i===cards.length-1]]},
        {seg:true,label:'显示为',options:Object.entries(CARD_VIEW).map(([k,l])=>[k,l.replace(/（.*$/,'')]),value:it.view||'chart',pick:k=>{ boardPushUndo(`切换「${it.name}」显示方式`); if(k==='chart') delete it.view; else it.view=k; saveLib(); renderBoard(); }},
        {seg:true,label:'宽度',options:Object.entries(CARD_SIZE),value:it.size||'auto',pick:k=>{ boardPushUndo(`调整「${it.name}」宽度`); if(k==='auto') delete it.size; else it.size=k; saveLib(); renderBoard(); }},
        '-',
        ['改名…',()=>renameItem(it,renderBoard)],
        ['移到其他主题…',()=>moveMenu(a,it,renderBoard)],
        it.prevCfg&&{label:'恢复上一版',hint:'回到上次修改前的设置',fn:()=>{ boardPushUndo(`恢复「${it.name}」上一版`); restorePrevCfg(it); renderBoard(); }},
        {label:'移出看板',hint:'常用分析里保留',fn:()=>{ boardPushUndo(`移出「${it.name}」`); it.onBoard=false; saveLib(); renderPane(); renderBoard(); }},
        '-',
        {label:'删除',hint:'进回收站',danger:true,fn:()=>{ boardPushUndo(`删除「${it.name}」`); trashItem(it); saveLib(); renderPane(); renderBoard(); toast(`已删除「${it.name}」，可按 ⌘/Ctrl+Z 撤销`); }}]); }},'⋯'))),ch);
    grid.append(box);
    if(err){ ch.textContent='无法计算：'+err.message; return; }
    try{
      const probs=cfgProblems(it.cfg); if(probs.length) box.insertBefore(h('div',{class:'notice'},'和当前数据对不上：'+probs.join('；')+'。点「修改」后会跳过不存在的条件，调整后保存即可。'),ch);
      const nf=cfg.filters.filter(f=>f.scope==='num'&&filterActive(f));
      nt.textContent=periodText(res.lo,res.hi)+(tm?' · '+tm:'')+(nf.length?' · 关注：'+nf.map(f=>filterText(f)).join('，'):'')+(it.view?' · '+CARD_VIEW[it.view]:'')+(!it.view&&cfg.x?' · 点图可跨卡联动':'');
      if(it.view==='table'){ ch.className='btable'; ch.innerHTML=cardTableHtml(tableOf(res)); return; }
      if(it.view==='models'){ ch.className='btable'; ch.innerHTML=cardModelsHtml(withMkt(tm,()=>modelRank(cfg,[]))); return; }
      if(spec.type==='hero'||spec.type==='table'){ ch.className='hero'; ch.innerHTML=`<div class="v">${esc(fmt(res.cur.vt,res.show==='value'?res.M.fmt:'pct'))}</div><div class="k">${esc(res.M.label)}</div>`; return; }
      pending.push({ch,spec,res,it});
    }catch(e){ ch.textContent='无法计算：'+e.message; }
  });
  // 3.4.1：全部卡片放进网格后再画图，这时的列宽才是最终宽度（auto-fit 网格只有一张卡时会占满整行）；之后宽度再变由 watchChart 重画
  if(!window.echarts) return;
  const jobs=pending.map(({ch,spec,res,it})=>{
    if(spec.tall) ch.style.height=tallHeight(spec,ch.clientWidth||($('#boardGrid').clientWidth/2-40),300,900)+'px';
    else if(spec.horiz) ch.style.height=Math.max(260,Math.min(520,spec.NX*20+60))+'px';
    return {
      el:ch,
      mount:()=>{
        const ec=echarts.init(ch,null,{renderer:'canvas'});
        spec.option.animation=false;
        ec.setOption(spec.option,true);
        if(res&&res.cfg&&res.cfg.x&&typeof chartIdx==='function'){
          ec.off('click');
          ec.on('click',p=>{
            const ix=chartIdx(p,spec,res);
            if(!ix||!(ix[0]>=0)) return;
            const lb=res.sel&&res.sel.x&&res.sel.x.labels[ix[0]];
            if(lb&&lb!==OTHER) toggleBoardCrossFilter(res.cfg.x,lb,it.id);
          });
        }
        return ec;
      },
      onError:e=>{ ch.textContent='无法计算：'+e.message; },
    };
  });
  mountChartsStaggered(jobs,BOARD_CHARTS);
  if(typeof applyContentZoom==='function') applyContentZoom('board',null,{skipSave:true,announce:false});
}
function restorePrevCfg(it){ if(!it.prevCfg) return; const c=it.cfg; it.cfg=it.prevCfg; it.prevCfg=c; saveLib(); renderPane(); if(ACTIVE_ITEM===it.id&&curTab()==='explore') applyItem(it); toast(`「${it.name}」已恢复上一版；再点一次「恢复上一版」可换回来`); }

/* ============================== 分类口径：菜单 + 规则编辑器 ============================== */
function openRulesMenu(anchor){
  if(WEB&&RULE_POLICY&&!projectRulesReady()){openRuleSaveRecovery();return;}
  if(RULE_POLICY){ const P=RULE_POLICY, nh=(P.history||[]).length;   // 3.6.0：口径跟项目走，可修改，每次应用是新的一版
    const normRs=x=>AnyDVersion.stable(Object.assign({},x,{id:'',name:'',builtin:false}));
    const diffBuiltin=normRs(P.ruleset)!==normRs(BUILTIN_RULESET);
    menu(anchor,{title:'项目分类口径 · 第 '+(P.version||1)+' 版',sub:P.ruleset.name},[
      ['查看规则',()=>openRuleEditor(P.ruleset)],
      {label:'复制并修改…',hint:'先看影响，再应用为新版本',fn:()=>ruleDraft(P.ruleset)},
      {label:'Excel 公式与核对…',hint:'从来源表或粘贴公式生成草稿',fn:()=>ruleDraft(P.ruleset,{mode:'formula'})},
      {label:'分类检查',hint:'覆盖率、没覆盖的型号',fn:openRuleCheck},
      nh>1&&{label:'版本历史…',hint:nh+' 版',fn:openRuleHistory},
      '-',
      diffBuiltin&&{label:'切换至内置「'+BUILTIN_RULESET.name+'」…',hint:'先对比影响，再应用为新版本',fn:()=>ruleDraft(BUILTIN_RULESET,{keepName:true,exact:true})},
      {label:'导入口径文件…',hint:'先对比再应用',fn:importRuleFile},
      {label:'导出口径文件',hint:'.json，发给同事',fn:()=>exportRuleFile(P.ruleset)},
      '-',
      {label:'使用其他口径…',hint:'打开或新建另一个工作文件夹',fn:newRuleProject}]); return; }
  if(WEB){openProjectRules();return;}
  const p=openPop(anchor,'wide'); p.append(h('div',{class:'pop-h'},'分类口径',tipEl(TIPS.rules)));
  const b=h('div',{class:'pop-b'});
  allRulesets().forEach(rs=>b.append(h('button',{class:'item'+(RULESET.id===rs.id?' on':''),onclick:()=>{ closePop(); setRuleset(rs); }},
    h('span',{class:'t'},RULESET.id===rs.id?'✓':''),h('span',{class:'tx',style:'flex:1'},h('span',{class:'l'},rs.name),h('span',{class:'ds'},`${rs.rules.length} 条规则${rs.builtin?' · 内置，只读':''}`)),
    h('span',{class:'tok-x',title:'删除这套口径',onclick:e=>{ e.stopPropagation(); if(deleteRuleset(rs)) openRulesMenu(anchor); }},'×'))));
  if(builtinHidden()) b.append(h('button',{class:'item',onclick:()=>{ ls.set('hideBuiltin',false); closePop(); toast('已恢复内置口径「'+BUILTIN_RULESET.name+'」'); }},h('span',{class:'t'},'↺'),h('span',{class:'tx'},h('span',{class:'l'},'恢复内置「'+BUILTIN_RULESET.name+'」'))));
  p.append(b,h('div',{class:'pop-f'},
    h('button',{class:'btn sm',onclick:()=>{ closePop(); openRuleEditor(RULESET); }},RULESET.builtin?'查看规则':'编辑规则'),
    h('button',{class:'btn sm primary',onclick:()=>{ closePop(); const c=clone(RULESET); c.id='rs'+Date.now(); c.name=RULESET.name+'（副本）'; delete c.builtin; openRuleEditor(c,true); }},'复制当前，新建口径'),
    h('button',{class:'btn sm',onclick:()=>{closePop();ruleDraft(RULESET,{mode:'formula'});}},'Excel 公式与核对…')));
  placePop(p,anchor);
}
/* ============================== 3.4.1：分类检查（规则编辑器、首次设置、导入检查共用） ==============================
   覆盖率 = 没有落到兜底的比例，按销量和按型号各算一次；再列出没覆盖的型号（按原因分组）、分界线附近的型号、规则顺序问题和规则本身的空档。
   只显示，不拦确认：有些数据本来就该归兜底（如门数缺失、特殊品类）。 */
let RULE_COVER_CACHE=null;
function coverageInfo(dg){
  const unit=dg.hasModel?'型号':'记录', u=dg.total.units?dg.covered.units/dg.total.units:1, m=dg.total.models?dg.covered.models/dg.total.models:1, left=dg.total.models-dg.covered.models;
  return {u,m,left,unit,text:`覆盖 ${fmt(u,'pct')} 销量 · ${fmt(m,'pct')} ${unit}`+(left?` · ${nf0.format(left)} 个${unit}没覆盖，归入「${dg.fallback}」`:' · 全部覆盖')};
}
function ruleCoverage(){   // 当前口径 × 当前数据，按内容缓存（索引、工作台信息、导入检查用）
  if(!DS||!RULESET) return null;if(RULESET.expressions)return {formula:true,note:'公式口径：在分类工作区查看分类与大类全量分布及计算错误'}; const key=DATA_CONTENT_HASH+'|'+ruleHash();
  if(RULE_COVER_CACHE&&RULE_COVER_CACHE.key===key) return RULE_COVER_CACHE.v;
  let v=null; try{ const dg=diagnoseRules(DS,RULESET,{light:true}), ci=coverageInfo(dg); v={units:+ci.u.toFixed(4),models:+ci.m.toFixed(4),uncoveredModels:ci.left,byModel:dg.hasModel,fallback:dg.fallback,zeroSize:(dg.zeroSize||[]).map(z=>({rule:z.label,field:z.field.replace(' cm',''),models:z.models,unitShare:+z.unitShare.toFixed(4)})),groups:dg.uncovered.slice(0,5).map(g=>({where:g.where,why:g.why,models:g.models}))}; }catch(e){ console.warn('分类检查失败',e); }
  RULE_COVER_CACHE={key,v}; return v;
}
const modelName=i=>DS.cols.MODEL?DS.cols.MODEL.labels[DS.cols.MODEL.codes[i]]:`第 ${i+1} 行`;
function uncoveredCsv(dg,name){
  const C=DS.cols, t=(k,i)=>C[k]?C[k].labels[C[k].codes[i]]:'', v=(k,i)=>{ const c=C[k]; if(!c) return ''; return c.kind==='num'?(Number.isFinite(c.vals[i])?c.vals[i]:''):c.labels[c.codes[i]]; };
  const rows=[['型号','品牌','F/B','冷冻位置','门数','高度 cm','宽度 cm','销量','情况','原因']];
  dg.uncovered.forEach(g=>g.items.forEach(m=>rows.push([modelName(m.i),t('BRAND',m.i),t('FB',m.i),t('FREEZPOS',m.i),v('DOORS',m.i),v('HEIGHT',m.i),v('WIDTH',m.i),Math.round(m.u),g.where,g.why])));
  const csv=rows.map(r=>r.map(x=>{ const s=String(x); return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; }).join(',')).join('\r\n');
  exportOut('csv',safeName(name||'分类检查')+'_未覆盖型号.csv',new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}),'');
}
function ruleCheckPanel(dg,o){
  o=o||{}; const ci=coverageInfo(dg), unit=ci.unit, wrap=h('div',{class:'rule-check'});
  wrap.append(h('div',{class:'rc-sum '+(ci.left?'warn':'ok')},h('b',null,ci.left?'!':'✓'),h('span',null,ci.text)));
  const sec=(title,count,open,body)=>{ const d=h('details',{class:'rc-sec'},h('summary',null,title,count!=null?h('em',null,count):null),body); d.open=!!open; return d; };
  // 0. 3.11.0：尺寸为 0（多半是缺失）被没写下限的规则归进来
  if(dg.zeroSize&&dg.zeroSize.length){ const zb=h('div',{class:'rc-body'},h('p',{class:'note'},'这些规则的高度 / 宽度没写下限，尺寸为 0 的'+unit+'（数据里多半是缺失）也被归了进来。hitlist 原表要求高度、宽度 > 0，这些'+unit+'在原表里归「'+dg.fallback+'」。'));
    dg.zeroSize.forEach(z=>zb.append(h('div',{class:'rc-row'},h('div',null,h('b',null,`第 ${z.rule+1} 条「${z.label}」`),h('span',{class:'rc-num'},`${z.field.replace(' cm','')}为 0 的 ${nf0.format(z.models)} 个${unit} · 销量 ${fmt(z.unitShare,'pct')}`)))));
    if(o.onFixZero) zb.append(h('button',{class:'btn sm primary',onclick:()=>o.onFixZero(dg.zeroSize)},'按原表修正（下限改为 > 0，先看影响）'));
    else zb.append(h('p',{class:'note'},'要修正：把这几条规则的'+[...new Set(dg.zeroSize.map(z=>z.field.replace(' cm','')))].join(' / ')+'下限填 0（表示 > 0）。'));
    wrap.append(sec('尺寸为 0 被归类',`${dg.zeroSize.length} 条规则`,true,zb)); }
  // 1. 没覆盖的
  const ub=h('div',{class:'rc-body'});
  if(!dg.uncovered.length) ub.append(h('p',{class:'note'},'全部'+unit+'都被规则覆盖。'));
  dg.uncovered.slice(0,30).forEach(g=>{ const ex=g.items.slice(0,6).map(m=>modelName(m.i)).join('、')+(g.items.length>6?` 等 ${g.items.length} 个`:'');
    ub.append(h('div',{class:'rc-row'},h('div',null,h('b',null,g.where||'（属性为空）'),h('span',{class:'rc-num'},`${nf0.format(g.models)} 个${unit} · 销量 ${fmt(g.unitShare,'pct')}`)),h('p',null,g.why),dg.hasModel?h('p',{class:'note'},'例：'+ex):null,
      o.onLocate&&g.nearest>=0?h('button',{class:'btn sm',onclick:()=>o.onLocate(g.nearest)},`定位第 ${g.nearest+1} 条规则`):null)); });
  if(dg.uncovered.length>30) ub.append(h('p',{class:'note'},`另有 ${dg.uncovered.length-30} 组，导出 CSV 可看全部。`));
  if(dg.uncovered.length) ub.append(h('button',{class:'btn sm',onclick:()=>uncoveredCsv(dg,o.name)},'导出没覆盖的'+unit+'（CSV）'));
  wrap.append(sec('没覆盖的'+unit,ci.left?`${nf0.format(ci.left)} 个`:'无',ci.left>0,ub));
  // 2. 分界线附近
  const bb=h('div',{class:'rc-body'}), to=list=>list.length?list.slice(0,2).map(x=>`${x.label} ${x.models}`).join('、')+(list.length>2?' 等':''):'';
  bb.append(h('p',{class:'note'},'规则写作「大于 a、不超过 b」：正好等于分界的归下面一档。厂家标称 60 cm 的机器常量出 59.5、59.8 或 60.2，分界写成 ≤59 / <60 / ≤60 结果会不同，请按业务口径核对。'));
  if(!dg.boundaries.length) bb.append(h('p',{class:'note'},'没有'+unit+'落在高度、宽度分界线的 1 cm 以内。'));
  else bb.append(h('table',{class:'rc-table'},h('thead',null,h('tr',null,h('th',null,'分界'),h('th',null,'低 1 cm 以内'),h('th',null,'正好等于'),h('th',null,'高 1 cm 以内'))),
    h('tbody',null,...dg.boundaries.map(b=>h('tr',null,h('td',null,`${b.field} ${b.value} cm`),...['below','eq','above'].map(sd=>h('td',null,b[sd]?h('b',null,nf0.format(b[sd])):'0',b[sd]?h('span',{class:'note'},' → '+to(b.to[sd])):null)))))));
  const nb=dg.boundaries.reduce((t,b)=>t+b.eq,0);
  wrap.append(sec('分界线附近',dg.boundaries.length?`${dg.boundaries.length} 条分界${nb?` · 正好等于分界的 ${nf0.format(nb)} 个`:''}`:'无',false,bb));
  // 3. 规则顺序
  const rb=h('div',{class:'rc-body'}), issues=[];
  dg.rules.forEach((r,i)=>{ const also=r.also.reduce((t,a)=>t+a.models,0);
    if(!r.models) issues.push(h('p',null,h('b',null,`第 ${i+1} 条「${r.label}」没有命中：`),also?`符合它的 ${nf0.format(also)} 个${unit}都被前面的规则先分走了（${r.also.map(a=>`第 ${a.by+1} 条「${a.label}」${a.models} 个`).join('、')}），检查顺序或条件。`:'数据里没有符合它的'+unit+'，检查条件是否写错。'));
    else if(also) issues.push(h('p',null,h('b',null,`第 ${i+1} 条「${r.label}」：`),`另有 ${nf0.format(also)} 个${unit}也符合它，但按顺序归到了${r.also.map(a=>`第 ${a.by+1} 条「${a.label}」（${a.models} 个）`).join('、')}。`)); });
  rb.append(h('p',{class:'note'},'规则从上往下判断，命中即停。顺序写错不会报错，只会让一部分'+unit+'悄悄归到前面的分类。'),...(issues.length?issues:[h('p',{class:'note'},'没有同时符合多条规则的'+unit+'，也没有没命中的规则。')]));
  wrap.append(sec('规则顺序',issues.length?`${issues.length} 条提示`:'无',false,rb));
  // 4. 规则空档
  if(dg.gaps.length){ const gb=h('div',{class:'rc-body'},h('p',{class:'note'},'这些组合目前数据里还没有'+unit+'，规则也没有覆盖；以后新数据里出现，会归入「'+dg.fallback+'」。只看数据里出现过的 F/B × 冷冻位置 组合。'),h('ul',null,...dg.gaps.slice(0,30).map(g=>h('li',null,g))));
    if(dg.gaps.length>30) gb.append(h('p',{class:'note'},`另有 ${dg.gaps.length-30} 条。`));
    wrap.append(sec('规则空档（数据里还没有）',`${dg.gaps.length} 处`,false,gb)); }
  return wrap;
}
/* 3.11.0：把「尺寸为 0 被归类」的规则下限改为 0（> 0），走「复制并修改」：先看影响，确认后应用为新版本 */
function fixZeroSize(zs){ const rs=clone(RULESET); zs.forEach(z=>{ const r=rs.rules[z.rule]; if(!r) return; const b=Array.isArray(r[z.key])?r[z.key]:[null,null]; r[z.key]=[0,b[1]==null?null:b[1]]; }); closeModal(); ruleDraft(rs,{keepName:true}); }
function openRuleCheck(){if(RULESET.expressions){openRuleEditor(RULESET,false,{preview:true});return;}   // 导入检查里「查看分类检查」：当前口径 × 当前数据，只读
  const dg=diagnoseRules(DS,RULESET); $('#modal .modal-box').classList.add('xl');
  $('#modalBody').replaceChildren(h('h2',null,'分类检查 · '+RULESET.name),h('p',{class:'note'},RULE_POLICY?'要调整规则：口径菜单「复制并修改」，改好后先看影响，再应用为新版本。':'在「口径 → 编辑规则」里可以调整规则，检查结果随改随算。'),ruleCheckPanel(dg,{name:RULESET.name,onFixZero:fixZeroSize}));
  $('#modal').hidden=false;
}
/* 4.0.0 口径编辑器 · 集团页：集团列表、每个集团的品牌、还没分配的品牌（按销量） */
function brandTotals(){ const C=DS&&DS.cols; if(!C||!C.BRAND) return []; const U=C.UNITS.vals, bc=C.BRAND.codes, m=new Map(); let t=0;
  for(let i=0;i<DS.n;i++){ const u=U[i]>0?U[i]:0; t+=u; const l=C.BRAND.labels[bc[i]]; if(l===EMPTY) continue; const k=brandKey(l); const o=m.get(k)||{label:l,units:0}; o.units+=u; m.set(k,o); }
  return [...m.values()].map(o=>Object.assign(o,{share:t?o.units/t:0})).sort((p,q)=>q.units-p.units); }
function groupsPane(draft,ro,redraw,live){
  const G=ro?rsGroups(draft):(draft.groups||(draft.groups=clone(DEFAULT_GROUPS))), all=brandTotals(), owner=new Map();
  G.list.forEach((g,i)=>(g.brands||[]).forEach(b=>owner.set(brandKey(b),i)));
  const moveTo=(brand,gi)=>{ const k=brandKey(brand); G.list.forEach(g=>{ g.brands=(g.brands||[]).filter(b=>brandKey(b)!==k); }); if(gi!=null&&G.list[gi]) G.list[gi].brands.push(brand); redraw(); };
  const dl=h('datalist',{id:'brandList'},...all.map(b=>h('option',{value:b.label})));
  const tb=h('tbody');
  G.list.forEach((g,i)=>{ const nm=h('input',{class:'inp gname',value:g.name}); nm.disabled=ro; nm.onchange=()=>{ g.name=nm.value.trim(); live(); };
    const chips=h('div',{class:'bchips'},...(g.brands||[]).map(b=>h('span',{class:'bchip'},b,ro?null:h('button',{title:'从这个集团移出（归「其余」）',onclick:()=>moveTo(b,null)},'×'))));
    if(!ro){ const add=h('input',{class:'inp badd',list:'brandList',placeholder:'＋ 品牌'}); add.onchange=()=>{ const v=add.value.trim(); if(!v) return; const o=owner.get(brandKey(v)); if(o!=null&&o!==i) toast(`「${v}」已从「${G.list[o].name}」移到「${g.name}」`); moveTo(v,i); }; chips.append(add); }
    const op=(t,title,fn)=>h('button',{title,onclick:()=>{ fn(); redraw(); }},t);
    tb.append(h('tr',null,h('td',null,nm),h('td',null,chips),h('td',{class:'hit','data-gshare':g.name},''),h('td',{class:'ops'},ro?null:[op('↑','上移',()=>{ if(i>0) G.list.splice(i-1,0,G.list.splice(i,1)[0]); }),op('↓','下移',()=>{ if(i<G.list.length-1) G.list.splice(i+1,0,G.list.splice(i,1)[0]); }),op('×','删除这个集团（品牌归「其余」）',()=>G.list.splice(i,1))]))); });
  const oth=h('input',{class:'inp gname',value:G.other||'other'}); oth.disabled=ro; oth.onchange=()=>{ G.other=oth.value.trim()||'other'; live(); };
  tb.append(h('tr',{class:'fallback'},h('td',null,oth),h('td',{class:'note'},'其余：上面没有的品牌都归这里'),h('td',{class:'hit','data-gshare':'__other'},''),h('td')));
  const wrap=h('div',{class:'groups-pane'},dl,h('div',{class:'rules-wrap'},h('table',{class:'rules gtable'},h('thead',null,h('tr',null,...['集团','品牌','销量占比',''].map(x=>h('th',null,x)))),tb)));
  if(!ro) wrap.append(h('div',{class:'rule-foot',style:'margin-top:6px'},h('button',{class:'btn sm',onclick:()=>{ G.list.push({name:'新集团',brands:[]}); redraw(); }},'＋ 新增集团')));
  const un=all.filter(b=>!owner.has(brandKey(b.label)));
  if(un.length) wrap.append(h('details',{class:'rc-sec',open:true},h('summary',null,'还没分到集团的品牌（归「'+(G.other||'other')+'」）',h('em',null,`${un.length} 个 · 销量 ${fmt(un.reduce((t,b)=>t+b.share,0),'pct')}`)),
    h('div',{class:'rc-body bchips'},...un.slice(0,60).map(b=>h('button',{class:'bchip un',disabled:ro?'':null,title:ro?'':'点一下分到某个集团',onclick:e=>{ const p=openPop(e.currentTarget); p.append(h('div',{class:'pop-h'},`「${b.label}」分到`),h('div',{class:'pop-b'},...G.list.map((g,gi)=>h('button',{class:'item',onclick:()=>{ closePop(); moveTo(b.label,gi); }},g.name)))); placePop(p,e.currentTarget); }},`${b.label} `,h('em',null,fmt(b.share,'pct')))),un.length>60?h('span',{class:'note'},`另有 ${un.length-60} 个`):null)));
  return wrap;
}
/* 4.0.0 口径编辑器 · 价位段页：每一档的下限（上一档的上限）、上限、名称、销量占比 */
function bandsPane(draft,ro,redraw,live){
  const B=ro?rsBands(draft):(draft.priceBands||(draft.priceBands=clone(DEFAULT_BANDS))), e=B.edges, l=B.labels, tb=h('tbody');
  l.forEach((name,i)=>{ const lo=i?e[i-1]:null, hi=i<e.length?e[i]:null;
    const hiIn=hi==null?h('span',{class:'note'},'不限'):h('input',{class:'inp bnum',value:hi}); if(hi!=null){ hiIn.disabled=ro; hiIn.onchange=()=>{ const v=numOrNull(hiIn.value); if(v==null) return; e[i]=v; live(); }; }
    const nm=h('input',{class:'inp bname',value:name}); nm.disabled=ro; nm.onchange=()=>{ l[i]=nm.value.trim(); live(); };
    const op=(t,title,fn)=>h('button',{title,onclick:()=>{ fn(); redraw(); }},t);
    tb.append(h('tr',null,h('td',null,lo==null?'—':'> '+lo),h('td',null,hi==null?hiIn:h('span',null,'≤ ',hiIn)),h('td',null,nm),h('td',{class:'hit','data-bshare':String(i)},''),
      h('td',{class:'ops'},ro?null:[op('＋','把这一档拆成两档',()=>{ const a=lo==null?0:lo, b=hi==null?(lo==null?100:lo*2):hi, mid=Math.round((a+b)/2); e.splice(i,0,mid); l.splice(i,1,`${a}-${mid}`,hi==null?`>${mid}`:`${mid}-${b}`); }),
        l.length>2?op('×','删掉这一档（并入相邻一档）',()=>{ if(i<e.length) e.splice(i,1); else e.splice(i-1,1); l.splice(i,1); }):null]))); });
  tb.append(h('tr',{class:'fallback'},h('td',{colspan:3,class:'note'},'没有 ASP 的行（没有销量或销售额）归「(空)」'),h('td',{class:'hit','data-bshare':'__empty'},''),h('td')));
  const wrap=h('div',{class:'bands-pane'},h('div',{class:'rules-wrap'},h('table',{class:'rules btable2'},h('thead',null,h('tr',null,...['下限（不含）','上限（含）','名称','销量占比',''].map(x=>h('th',null,x)))),tb)));
  const ag=pbandAgreement(DS,draft); if(ag) wrap.append(h('p',{class:'note'},`和导入表里的「价位段」对比（${ag.from} 年起、两边都有值的行）：按销量 ${fmt(ag.rate,'pct')} 一致`+(ag.top.length?`；不一致最多的：${ag.top.map(x=>`导入「${x.imported}」→ 算出「${x.computed}」${fmt(x.share,'pct')}`).join('、')}`:'')));
  return wrap;
}
/* 编辑器里随改随算：各集团 / 各价位段的销量占比 */
function paneShares(box,draft,tab){ try{ const R=tab==='groups'?groupRows(DS,draft):bandRows(DS,draft); if(!R) return; const U=DS.cols.UNITS.vals, sum=new Float64Array(R.labels.length); let t=0; for(let i=0;i<DS.n;i++){ const u=U[i]>0?U[i]:0; sum[R.codes[i]]+=u; t+=u; }
  if(tab==='groups'){ const G=rsGroups(draft), oth=String(G.other||'other'); $$('[data-gshare]',box).forEach(td=>{ const nm=td.dataset.gshare==='__other'?oth:td.dataset.gshare, j=R.labels.indexOf(nm); td.textContent=j<0?'—':fmt(t?sum[j]/t:0,'pct'); }); }
  else $$('[data-bshare]',box).forEach(td=>{ const j=td.dataset.bshare==='__empty'?R.labels.length-1:+td.dataset.bshare; td.textContent=fmt(t?sum[j]/t:0,'pct'); }); }catch(e){ console.warn(e); } }
/* 算出的价位段和导入表里的价位段（2025 年起：写法已统一的年份）按销量比一致率；写法上「<=」「≤」、空格不算差别 */
function pbandAgreement(ds,rs){ const C=ds&&ds.cols; if(!C||!C.PBAND) return null; const R=bandRows(ds,rs); if(!R) return null; const U=C.UNITS.vals, nz=x=>String(x).replace(/\s+/g,'').replace(/<=/g,'≤').toUpperCase();
  let from=2025; const yrs=new Set(); for(let i=0;i<ds.n;i++) yrs.add(Math.floor(ds.ym[i]/100)); if(!yrs.has(from)) from=Math.min(...yrs);
  let same=0,tot=0; const diff=new Map(); for(let i=0;i<ds.n;i++){ if(Math.floor(ds.ym[i]/100)<from) continue; const imp=C.PBAND.labels[C.PBAND.codes[i]]; if(imp===EMPTY||/DIV|#/.test(imp)) continue; const cpt=R.labels[R.codes[i]]; if(cpt==='(空)') continue; const u=U[i]>0?U[i]:0; tot+=u; if(nz(imp)===nz(cpt)) same+=u; else { const k=imp+'\u0001'+cpt; diff.set(k,(diff.get(k)||0)+u); } }
  if(!tot) return null; return {from,rate:same/tot,top:[...diff].sort((p,q)=>q[1]-p[1]).slice(0,3).map(([k,u])=>{ const [a,b]=k.split('\u0001'); return {imported:a,computed:b,share:u/tot}; })}; }
function openRuleEditor(rs,isNew,opt={}){
  const ex=rs.expressions;
  if((!opt.tab||opt.tab==='rules')&&(opt.mode==='formula'||ex?.SEG&&ex?.SEGG||opt.preview&&ex)) return openFormulaRuleEditor(rs,isNew,opt);
  return openClassicRuleEditor(rs,isNew,opt);
}
function openClassicRuleEditor(rs,isNew,opt){
  opt=opt||{}; const project=!!(WEB&&RULE_POLICY), ro=project?!isNew:!!rs.builtin; let draft=clone(rs);   // 3.6.0：项目里先看当前版本（只读），「复制并修改」后可编辑并和当前版本对比
  const curVer=project?(RULE_POLICY.version||1):0;
  const box=$('#modalBody'); $('#modal .modal-box').classList.add('xl');
  const vals=k=>{ const c=DS.cols[k]; const s=new Set(c?c.labels.map(normTxt).filter(x=>x&&x!=='(空)'):[]); return [...s].sort(natCmp); };
  const VALS={FREEZPOS:vals('FREEZPOS'),FB:vals('FB')};
  let timer=null, tab=opt.tab||'rules', mounted=null, showChecks=false;
  const validInputs=()=>!$('input:invalid',box)||$('input:invalid',box).reportValidity();
  const showTab=k=>{
    if(tab===k||!validInputs())return;
    if(k==='rules'&&opt.onRules){opt.onRules(draft);return;}
    if(k==='rules'&&draft.expressions?.SEG&&draft.expressions?.SEGG){openRuleEditor(draft,isNew,{...opt,tab:k});return;}
    tab=k;draw();
  };
  const formulaOutput=draft.expressions?.SEG?'品类':draft.expressions?.SEGG?'大类':'';
  const tableOutput=formulaOutput==='品类'?'大类':'品类';
  const draw=()=>{
    box.innerHTML='';
    const name=h('input',{class:'inp',value:draft.name}); name.disabled=ro; name.oninput=()=>draft.name=name.value;
    const heading=h('h2',null,project?(isNew?`修改项目口径 · 应用后为第 ${curVer+1} 版`:`项目口径 · 第 ${curVer} 版`):ro?'分类规则（内置，只读）':isNew?'新建分类口径':'编辑分类口径');
    mounted=heading;
    box.append(heading,
      h('div',{class:'rule-tabs',role:'tablist'},...[['rules','分类'],['groups','集团'],['bands','价位段']].map(([k,l])=>h('button',{class:'rule-tab'+(tab===k?' on':''),role:'tab','aria-selected':tab===k?'true':'false','data-tab':k,onclick:()=>showTab(k)},l))),
      h('div',{class:'rule-toolbar'},h('label',{class:'rule-head'},h('span',null,'口径名称'),name)),
      h('p',{class:'note rule-editor-note'},tab==='rules'?(formulaOutput?`${formulaOutput}由公式计算。此表决定${tableOutput}，并供引用该结果的公式使用。区间符号可切换，留空表示不限。`:'规则从上往下判断，命中即停。区间符号可切换，留空表示不限。'):tab==='groups'?'没分到集团的品牌归「其余」。':'按 ASP（销售额 ÷ 销量）分档，下限 < ASP ≤ 上限。'));
    if(tab!=='rules') box.append(tab==='groups'?groupsPane(draft,ro,()=>{ draw(); live(); },live):bandsPane(draft,ro,()=>{ draw(); live(); },live),project&&isNew?h('div',{id:'ruleImpact'}):null);
    else{
    const tb=h('tbody');
    const numCell=(r,k,field)=>{
      const b=r[k]||[null,null], flags=[...(r.bounds?.[k]||[false,true])];
      const inputs=b.map((value,i)=>h('input',{class:'inp',value:value??'',placeholder:'—',inputmode:'decimal',disabled:ro,'aria-label':field+(i?'上限':'下限')}));
      const symbols=[['>','≥'],['<','≤']];
      const buttons=flags.map((flag,i)=>{
        const end=i?'上限':'下限';
        const button=h('button',{class:'range-op',disabled:ro,onclick:()=>{flags[i]=!flags[i];updateSymbol(button,i);update();}});
        updateSymbol(button,i);return button;
        function updateSymbol(button,index){
          button.textContent=symbols[index][Number(flags[index])];
          const text=field+end+(flags[index]?'包含端点':'不包含端点');
          button.title=text;button.setAttribute('aria-label',text);button.setAttribute('aria-pressed',String(flags[index]));
        }
      });
      function update(){
        const values=inputs.map(input=>numOrNull(input.value.trim()));
        inputs.forEach((input,i)=>{
          const value=values[i];
          const problem=input.value.trim()&&value===null?'请输入有效数字':AnyDBinning.isDimension(k)&&value!=null&&Math.abs(value*10-Math.round(value*10))>1e-7?'尺寸最多一位小数':'';
          input.setCustomValidity(problem);
        });
        if(inputs.some(input=>!input.validity.valid))return;
        const [lo,hi]=values;
        if(lo!=null&&hi!=null&&(lo>hi||lo===hi&&!flags.every(Boolean))){
          inputs[1].setCustomValidity('上限必须大于下限；相等时两端都须包含');return;
        }
        if(lo==null&&hi==null)delete r[k];else r[k]=values;
        const endpoints=[lo==null?false:flags[0],hi==null?true:flags[1]];
        if(endpoints[0]||!endpoints[1])(r.bounds||(r.bounds={}))[k]=endpoints;
        else if(r.bounds){delete r.bounds[k];if(!Object.keys(r.bounds).length)delete r.bounds;}
        live();
      }
      inputs.forEach(input=>{input.oninput=input.onchange=update;});
      return h('td',null,h('div',{class:'rng'},buttons[0],inputs[0],buttons[1],inputs[1]));
    };
    const setCell=(r,k)=>{ const v=r[k]||[]; const btn=h('button',{class:'setb'+(v.length?'':' any'),title:v.join(' / ')||'不限'},v.length?v.join(' / '):'不限'); btn.disabled=ro;
      btn.onclick=()=>{ const p=openPop(btn); const bb=h('div',{class:'pop-b',style:'padding-top:8px'}); const cur=new Set((r[k]||[]).map(normTxt));
        const all=[...new Set([...VALS[k],...cur])];
        all.forEach(x=>{ const cb=h('input',{type:'checkbox'}); cb.checked=cur.has(x); cb.onchange=()=>{ cb.checked?cur.add(x):cur.delete(x); r[k]=[...cur]; if(!r[k].length) delete r[k]; btn.textContent=r[k]?r[k].join(' / '):'不限'; btn.classList.toggle('any',!r[k]); live(); }; bb.append(h('label',{class:'item'},cb,x)); });
        if(!all.length) bb.append(h('div',{class:'more'},'数据里没有这个字段'));
        p.append(h('div',{class:'pop-h'},RULE_SET.find(x=>x[0]===k)[1]+'（不勾 = 不限）'),bb); placePop(p,btn); };
      return h('td',null,btn); };
    draft.rules.forEach((r,i)=>{
      const nm=h('input',{class:'inp nm',value:r.label}), gp=h('input',{class:'inp gp',value:r.group||'',list:'grpList'}); nm.disabled=gp.disabled=ro;
      nm.onchange=()=>{ r.label=nm.value.trim(); live(); }; gp.onchange=()=>{ r.group=gp.value.trim(); live(); };
      const op=(t,title,fn)=>h('button',{title,onclick:()=>{ if(!validInputs())return; fn(); draw(); live(); }},t);
      tb.append(h('tr',null,h('td',{class:'note'},String(i+1)),h('td',null,nm),h('td',null,gp),...RULE_NUM.map(([k,l])=>numCell(r,k,l.replace(' cm',''))),setCell(r,'FREEZPOS'),setCell(r,'FB'),
        h('td',{class:'hit','data-hit':i},''),h('td',{class:'hit','data-models':i},''),
        h('td',{class:'ops'},ro?null:[op('↑','上移',()=>{ if(i>0) draft.rules.splice(i-1,0,draft.rules.splice(i,1)[0]); }),op('↓','下移',()=>{ if(i<draft.rules.length-1) draft.rules.splice(i+1,0,draft.rules.splice(i,1)[0]); }),
          op('⧉','复制这一条',()=>draft.rules.splice(i+1,0,clone(r))),op('×','删除',()=>draft.rules.splice(i,1))])));
    });
    const fbn=h('input',{class:'inp nm',value:draft.fallback||'other'}), fbg=h('input',{class:'inp gp',value:draft.fallbackGroup||draft.fallback||'other'}); fbn.disabled=fbg.disabled=ro;
    fbn.onchange=()=>{ draft.fallback=fbn.value.trim()||'other'; live(); }; fbg.onchange=()=>{ draft.fallbackGroup=fbg.value.trim(); live(); };
    tb.append(h('tr',{class:'fallback'},h('td',null,''),h('td',null,fbn),h('td',null,fbg),h('td',{colspan:5,class:'note'},'兜底：上面都不满足的归这里'),h('td',{class:'hit','data-hit':'fb'},''),h('td',{class:'hit','data-models':'fb'},''),h('td')));
    const dl=h('datalist',{id:'grpList'}); [...new Set(draft.rules.map(r=>r.group).filter(Boolean))].forEach(g=>dl.append(h('option',{value:g})));
    const checks=h('details',{class:'rule-table-check',open:showChecks,ontoggle:e=>showChecks=e.currentTarget.open},h('summary',null,'分类检查'),h('div',{id:'ruleCheck'}));
    box.append(h('div',{class:'rules-wrap'},h('table',{class:'rules'},h('thead',null,h('tr',null,...['#','分类名','大类','门数','高度 cm','宽度 cm','冷冻位置','F/B','销量占比','型号数',''].map(x=>h('th',null,x)))),tb)),dl,project&&isNew?h('div',{id:'ruleImpact'}):null,checks);
    }
    const foot=h('div',{class:'rule-foot'+(tab==='rules'?' rule-table-footer':'')});
    if(opt.returnToFormula)foot.append(h('button',{class:'btn sm',onclick:()=>{if(validInputs())opt.returnToFormula(draft);}},'返回 Excel 工作区'));
    if(project){
      if(!ro&&tab==='rules') foot.append(h('button',{class:'btn sm',onclick:()=>{ if(!validInputs())return; draft.rules.push({label:'新分类',group:''}); draw(); live(); }},'＋ 新增规则'));
      if(ro&&(RULE_POLICY.history||[]).length>1) foot.append(h('button',{class:'btn sm',onclick:openRuleHistory},'版本历史…'));
      foot.append(h('span',{class:'sp'}));
      if(ro) foot.append(h('button',{class:'btn primary',onclick:()=>ruleDraft(RULE_POLICY.ruleset,{tab})},'复制并修改'));
      else foot.append(h('button',{class:'btn',onclick:()=>openRuleEditor(RULE_POLICY.ruleset)},'放弃修改'),h('button',{class:'btn primary',onclick:async e=>{
        if(!validInputs())return;
        if(opt.pendingFormula?.()){toast('请回到 Excel 公式完成转换');return;}
        const b=e.currentTarget; b.disabled=true; try{ await applyProjectRules(draft,{note:opt.note||''}); }catch(err){ b.disabled=false; toast(err.message); }
      }},`应用到本项目（第 ${curVer+1} 版）`));
      box.append(foot); live(true); return;
    }
    if(!ro&&tab==='rules') foot.append(h('button',{class:'btn sm',onclick:()=>{ draft.rules.push({label:'新分类',group:''}); draw(); live(); }},'＋ 新增规则'));
    foot.append(h('button',{class:'btn sm',onclick:()=>{if(validInputs())exportRuleFile(draft);}},'导出 JSON'));
    const fi=h('input',{type:'file',accept:'.json',hidden:true}); fi.onchange=async()=>{ try{ assertRuleMutable();const o=readRuleFile(await fi.files[0].text()); o.id='rs'+Date.now(); delete o.builtin;RULESETS.push(o); ls.set('rulesets',RULESETS); closeModal(); setRuleset(o);if(WEB)openProjectRules(); }catch(e){ alert('导入失败：'+e.message); } };
    foot.append(fi,...(RULE_POLICY?[]:[h('button',{class:'btn sm',onclick:()=>fi.click()},'导入 JSON')]),h('span',{class:'sp'}));
    if(ro&&!RULE_POLICY) foot.append(h('button',{class:'btn',onclick:()=>{ if(deleteRuleset(rs)) closeModal(); }},'删除口径'));
    if(ro&&!RULE_POLICY) foot.append(h('button',{class:'btn primary',onclick:()=>{ const c=clone(rs); c.id='rs'+Date.now(); c.name=rs.name+'（副本）'; delete c.builtin; openRuleEditor(c,true); }},'复制为新口径'));
    else if(!ro){
      if(!isNew) foot.append(h('button',{class:'btn',onclick:()=>{ if(!confirm(`删除口径「${draft.name}」？`)) return; RULESETS=RULESETS.filter(x=>x.id!==draft.id); ls.set('rulesets',RULESETS); closeModal(); if(RULESET.id===draft.id) setRuleset(BUILTIN_RULESET); }},'删除口径'));
      foot.append(h('button',{class:'btn primary',onclick:()=>{ if(!validInputs())return; try{assertRuleMutable();validateProjectRules(draft);}catch(e){toast(e.message);return;} if(!draft.name.trim()){ toast('请填写名称'); return; } const i=RULESETS.findIndex(x=>x.id===draft.id); if(i<0) RULESETS.push(draft); else RULESETS[i]=draft; ls.set('rulesets',RULESETS); closeModal(); setRuleset(draft); if(WEB)openProjectRules(); }},WEB?'保存草稿并预览':'保存并使用'));
    }
    box.append(foot);
    live(true);
  };
  const live=now=>{ clearTimeout(timer); timer=setTimeout(()=>{
    if(box.firstChild!==mounted||$('#modal').hidden)return;
    if(tab==='groups'||tab==='bands') paneShares(box,draft,tab);
    if(tab==='rules'){
    const r=legacyClassifyRows(DS,draft), tot=r.hits.reduce((s,x)=>s+x,0)||1;
    $$('[data-hit]',box).forEach(td=>{ const k=td.dataset.hit, v=k==='fb'?r.hits[r.hits.length-1]:r.hits[+k]; td.textContent=fmt(v/tot,'pct'); td.style.color=v>0?'':'var(--muted)'; });
    // 3.4.1：分类检查（覆盖率、没覆盖的型号、分界线附近、规则顺序、规则空档），随改随算
    try{ const dg=diagnoseRules(DS,draft), rows=$$('.rules tbody tr',box);
      $$('[data-models]',box).forEach(td=>{ const k=td.dataset.models, v=k==='fb'?dg.total.models-dg.covered.models:dg.rules[+k].models; td.textContent=nf0.format(v); td.style.color=v>0?'':'var(--muted)'; td.closest('tr').classList.toggle('rc-dead',k!=='fb'&&!v); });
      const holder=$('#ruleCheck',box); if(holder){ const opened=$$('details',holder).map(d=>d.open); holder.replaceChildren(ruleCheckPanel(dg,{name:draft.name,onLocate:i=>{ rows.forEach(tr=>tr.classList.remove('rc-hl')); const tr=rows[i]; if(tr){ tr.classList.add('rc-hl'); tr.scrollIntoView({block:'center',behavior:'smooth'}); } }})); if(opened.length) $$('details',holder).forEach((d,j)=>{ if(j<opened.length) d.open=opened[j]; }); }
    }catch(e){ console.warn('分类检查失败',e); }
    }
    const imp=$('#ruleImpact',box); if(imp&&project){ try{ const key=d=>(d.querySelector('summary')?.firstChild?.textContent||''), opened=new Map($$('details',imp).map(d=>[key(d),d.open])); imp.replaceChildren(ruleImpactPanel(ruleImpact(RULE_POLICY.ruleset,draft),curVer)); $$('details',imp).forEach(d=>{ if(opened.has(key(d))) d.open=opened.get(key(d)); }); /* 按标题保留展开状态（各段会随改动出现 / 消失） */ }catch(e){ console.warn('口径对比失败',e); } }   // 3.6.0：和当前版本比
  },now?0:150); };
  draw(); $('#modal').hidden=false;
}
/* ===== END 04-board-rules.js ===== */
