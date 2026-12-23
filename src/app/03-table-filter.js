/* ===== BEGIN 03-table-filter.js ===== */
/* AnyD 应用模块 · 03-table-filter.js — 图表绘制与下钻、数据表、型号榜与型号卡、右侧统计范围/关注对象筛选与弹层 */
async function exportBoardPage(skipAsk=false){if(!skipAsk&&ls.get('imageExportAsk',true)!==false)return openImageExportPrefs({exportAction:()=>exportBoardPage(true),batch:true});try{const r=await exportFolderAll(undefined,null,{onBoard:true});if(r&&r.cancelled)return false;toast(`已导出「${r.folder}」的 ${r.files.length} 个文件`+(r.customDir?`到自选文件夹「${r.folder}」`:r.zipped?`，打包为「${dirSafe(r.folder)}_图表.zip」`:`，在共享文件夹 AnyD导出/${r.folder}/ 里`));return r;}catch(e){toast('看板导出未完成：'+e.message);return false;}}
async function exportChartPng(skipAsk=false){if(skipAsk!==true&&ls.get('imageExportAsk',true)!==false)return openImageExportPrefs({exportAction:()=>exportChartPng(true)});try{return await withOperation('导出图片',['生成图片','保存文件'],async()=>{const c=await chartCardCanvas();if(!c){toast('没有可导出的图');return;}const blob=await new Promise(r=>c.toBlob(r,'image/png'));operationStage(1,'保存图片…');return await exportOut('png',dimName()+'.png',blob);});}catch(e){toast('图片导出未完成：'+e.message);return false;}}
async function copyChartPng(){
  try{
    const c=await chartCardCanvas();
    if(!c){ toast('没有可复制的图'); return false; }
    const blob=await new Promise(r=>c.toBlob(r,'image/png'));
    if(!blob){ toast('生成图片失败'); return false; }
    if(navigator.clipboard&&typeof ClipboardItem!=='undefined'){
      await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
      toast('已复制高清图表到剪贴板，可直接粘贴到企微 / PPT');
      return true;
    }
    toast('当前浏览器不支持写剪贴板，已自动保存为 PNG');
    return await exportOut('png',dimName()+'.png',blob);
  }catch(e){ toast('复制图片失败：'+(e?.message||e)); return false; }
}
/* 需要高度的图（气泡矩阵、小多图等 spec.tall）在报告页、看板卡片里按可用宽度等比缩小，保持原来的长宽比，不再压成固定高度 */
const tallHeight=(sp,w,min,max)=>Math.max(min,Math.round(Math.min(max,sp.tall)*Math.min(1,(w||900)/1040)));
function renderChart(res){
  const el=$('#chart'), hero=$('#hero');
  $('#chartTitle').textContent=titleOf(res); $('#chartNote').textContent=noteOf(res);
  const notes=res.notes.slice(); const T=tokens(); const spec=chartSpec(res,T,false); lastSpecType=spec.type; renderChartTypes();
  if(STATE.chart!=='auto'&&STATE.chart!=='table'&&spec.type!==STATE.chart&&spec.type!=='hero') notes.push(CHART_NEED[STATE.chart]?CHART_NEED[STATE.chart]+'，已自动切换':STATE.chart==='bmatrix'?'气泡矩阵需要「组内区分」（如 按分类大类分组、组内按 ASP 段区分），已自动切换':STATE.chart==='mekko'?'马赛克图需要「组内区分」和可加总的指标（销量 / 销售额等），不能和对比一起用，已自动切换':STATE.chart==='bubble'?'气泡图需要至少 13 个月的数据（算同比），已自动切换':'该图形不适用，已自动切换');
  { const off=extrasOf(STATE).map(k=>[k,overlayWhy(res,k)]).filter(([,w])=>w); if(off.length) notes.push('旁边再看没有显示：'+off.map(([k,w])=>`${extraLabel(k,res.M,STATE)}（${w}）`).join('；')); }
  if(res.sel.x.labels.length>CHART_MAX) notes.push(`图中只画前 ${CHART_MAX} 项`);
  if(res.show==='pct_x'&&!STATE.s&&!activeOf('num').length) notes.push('每项都是 100%：在右侧加「关注对象」才看得出份额');
  const nb=$('#notice'); nb.hidden=!notes.length; nb.textContent=notes.join('；');
  if(spec.type==='hero'||spec.type==='table'){
    el.hidden=true; if(chart) chart.clear(); hero.hidden=spec.type!=='hero';
    if(spec.type==='hero'){ const kind=res.show==='value'?res.M.fmt:'pct'; let d=''; if(res.prev&&res.cmp){ const dv=res.show==='value'?(res.prev.vt>0?res.cur.vt/res.prev.vt-1:NaN):res.cur.vt-res.prev.vt; d=deltaHtml(dv,res.show==='value'?'gr':'pp')+` <span class="note" style="display:inline">${res.cmp.label}</span>`; }
      hero.innerHTML=`<div class="v">${esc(fmt(res.cur.vt,kind))}</div><div class="k">${esc(res.M.label)}${res.show==='value'?'':'份额'}</div><div class="d">${d}</div>`; }
    return;
  }
  hero.hidden=true; el.hidden=false;
  el.style.height=(spec.tall?Math.min(1100,spec.tall):spec.horiz?Math.max(320,Math.min(1600,spec.NX*(res.cfg.s?28:24)+90)):(innerWidth<960?380:440))+'px';
  if(!window.echarts){ el.textContent='图表库未加载（缺少 lib/echarts.min.js）'; return; }
  if(!chart) chart=echarts.init(el,null,{renderer:'canvas'}); else chart.resize();
  spec.option.animationDuration=200; spec.option.animationDurationUpdate=160; if(BRIDGE.instant) spec.option.animation=false;
  const tf=spec.option.tooltip&&spec.option.tooltip.formatter;
  if(tf) spec.option.tooltip.formatter=p=>{ const ix=Array.isArray(p)?null:chartIdx(p,spec,res); return tf(p)+(ix?`<div class="tt-say">${esc(cellSentence(res,ix[0],ix[1]))}</div>`:'')+'<div class="tt-foot">点击查看文字说明和对应型号</div>'; };
  chart.setOption(spec.option,true);
  chart.off('click'); chart.on('click',p=>onChartClick(p,spec,res));
  chart.off('brushSelected');
  let brushBar=$('#chartBrushBar');
  if(brushBar) brushBar.remove();
  if(spec.brushable){
    brushBar=h('div',{id:'chartBrushBar',style:'display:none;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 12px;margin:6px 0 0;border-radius:8px;background:var(--accent-bg,rgba(1,90,170,.08));border:1px solid var(--bd);font-size:12px'});
    el.insertAdjacentElement('afterend',brushBar);
    const sData=(spec.option.series&&spec.option.series[0]&&spec.option.series[0].data)||[];
    chart.on('brushSelected',ev=>{
      const batch=ev&&ev.batch&&ev.batch[0], selArr=batch&&batch.selected&&batch.selected[0];
      const idxs=selArr&&Array.isArray(selArr.dataIndex)?selArr.dataIndex:[];
      const picked=idxs.map(i=>sData[i]).filter(Boolean).map(d=>String(d.name)).filter(n=>n&&n!==OTHER);
      if(!picked.length){ brushBar.style.display='none'; brushBar.innerHTML=''; return; }
      brushBar.style.display='flex';
      const xKey=res.cfg.x;
      const preview=picked.slice(0,4).join('、')+(picked.length>4?` 等 ${picked.length} 项`:'');
      brushBar.replaceChildren(
        h('b',null,`已框选 ${picked.length} 项：`),
        h('span',{class:'note',style:'margin:0'},preview),
        xKey?h('button',{type:'button',class:'btn sm primary',onclick:()=>{
          STATE.filters=(STATE.filters||[]).filter(f=>!(f.key===xKey&&f.scope==='both'&&f.type==='values'));
          STATE.filters.push({id:uid(),key:xKey,type:'values',values:picked,exclude:false,scope:'both'});
          schedule(); toast(`已聚焦筛选框选的 ${picked.length} 项`);
        }},'设为筛选'):null,
        DS.cols.MODEL&&xKey?h('button',{type:'button',class:'btn sm',onclick:e=>{
          const mExtra=[{key:xKey,type:'values',values:picked,scope:'num'}];
          const mr=modelRank(Object.assign({},STATE,{filters:(STATE.filters||[]).concat(mExtra)}),[]);
          const models=(mr&&mr.rows||[]).slice(0,12).map(r=>r.model);
          if(!models.length){ toast('框选范围内无匹配型号'); return; }
          openLineupAssignMenu(e.currentTarget,models,()=>toast(`已将框选范围内前 ${models.length} 款主力型号同步至对阵`));
        }},'＋ 对应型号进对阵'):null,
        h('button',{type:'button',class:'link muted',style:'margin-left:auto',onclick:()=>{ try{ chart.dispatchAction({type:'brush',areas:[]}); }catch{} brushBar.style.display='none'; }},'清除框选'));
    });
  }
}
function binEditor(key){
  const f=F(key), b=STATE.bins[key];
  const text=Array.isArray(b)?`${b.length} 个分段边界`:b==='raw'?'按原值':b?.mode==='equal'?`每 ${b.width} ${UNITS_OF[key]||''} 一段`:b?.mode==='custom'?`${b.ranges.length} 个自定义区间`:'默认分段';
  return h('div',{class:'row'},h('label',null,f.sl+' 分段'),h('button',{class:'btn sm',onclick:()=>{closePop();openBinEditor(key);}},text+' · 设置…'));
}
function openBinEditor(key){
 const f=F(key),dm=numDomain(key),unit=UNITS_OF[key]||'',old=clone(STATE.bins[key]||f.bins||'auto');
 const box=$('#modalBody');$('#modal .modal-box').classList.remove('xl');box.dataset.web='bins';box.dataset.field=key;
 const mode=h('select',{'aria-label':'分段方式'},...Object.entries({default:'默认分段',raw:'按原值',equal:'等宽分段',custom:'自定义区间',boundaries:'边界列表（兼容旧版）'}).map(([v,t])=>h('option',{value:v},t)));
 mode.value=Array.isArray(STATE.bins[key])?'boundaries':STATE.bins[key]==='raw'?'raw':STATE.bins[key]?.mode||'default';
 const num=(label,value)=>h('input',{class:'inp',type:'number',inputmode:'decimal',step:AnyDBinning.isDimension(key)?'.1':'any','aria-label':label,value});
 const start=num('分段起点',old.start??dm.lo??''),end=num('分段终点',old.end??dm.hi??''),width=num('每段宽度',old.width??(AnyDBinning.isDimension(key)?5:unit==='€'?200:10));
 const bounds=h('input',{class:'inp','aria-label':'分段边界',value:Array.isArray(old)?old.join(', '):dm.count?[dm.lo,dm.hi].join(', '):''});
 const rows=h('tbody'),fields=h('div',{class:'bin-fields'}),preview=h('div',{class:'bin-preview','aria-live':'polite'}),error=h('p',{class:'notice',role:'alert',hidden:true});
 function add(r={}){const name=h('input',{class:'inp','aria-label':'区间名称',placeholder:'可选名称',value:r.name||''}),min=num('区间下限',r.min??''),max=num('区间上限',r.max??'');const tr=h('tr',null,h('td',null,name),h('td',null,min),h('td',null,max),h('td',null,h('button',{class:'btn sm',onclick:()=>tr.remove(),'aria-label':'删除区间'},'×')));tr.read=()=>({name:name.value,min:min.value,max:max.value});rows.append(tr);}
 (old.ranges||[{min:dm.lo??'',max:dm.hi??''}]).forEach(add);
 function value(){if(mode.value==='default')return null;if(mode.value==='raw')return 'raw';if(mode.value==='equal')return AnyDBinning.normalize({mode:'equal',start:start.value,end:end.value,width:width.value},key);if(mode.value==='boundaries')return AnyDBinning.normalize(bounds.value.split(/[,，\s]+/).filter(Boolean),key);return AnyDBinning.normalize({mode:'custom',ranges:[...rows.children].map(r=>r.read())},key);}
 function draw(){fields.replaceChildren();preview.replaceChildren();error.hidden=true;
  if(mode.value==='equal')fields.append(h('div',{class:'bin-equal'},h('label',null,'起点',start),h('label',null,'终点',end),h('label',null,'每段宽度',width)),h('button',{class:'btn sm',disabled:!dm.count,onclick:()=>{start.value=dm.lo;end.value=dm.hi;}},'使用数据上下限'));
  if(mode.value==='custom')fields.append(h('table',{class:'bin-ranges'},h('thead',null,h('tr',null,...['名称','下限','上限',''].map(t=>h('th',null,t)))),rows),h('button',{class:'btn sm',onclick:()=>add()},'＋ 添加区间'));
  if(mode.value==='boundaries')fields.append(h('p',{class:'note'},'输入递增边界，逗号分隔；保留旧版连续分段及两端开放组。'),bounds);
 }
 function inspect(){try{const v=value(),b=v??f.bins??'auto';const d=dim(key,0,{[key]:b}),counts=new Float64Array(d.labels.length),units=new Float64Array(d.labels.length),U=col('UNITS').vals;
   for(let i=0;i<DS.n;i++){counts[d.codes[i]]++;units[d.codes[i]]+=Number.isFinite(U[i])?U[i]:0;}const total=units.reduce((a,b)=>a+b,0);
   preview.replaceChildren(h('p',{class:'note'},'全数据预览：记录数、销量占比（未套用当前筛选）。'),h('table',{class:'bin-ranges'},h('thead',null,h('tr',null,...['区间','记录数','销量占比'].map(t=>h('th',null,t)))),h('tbody',null,...d.labels.slice(0,501).map((l,i)=>h('tr',null,h('td',null,l),h('td',null,nf0.format(counts[i])),h('td',null,total?fmt(units[i]/total,'pct'):'—'))))));error.hidden=true;
  }catch(e){error.textContent=e.message;error.hidden=false;preview.replaceChildren();}}
 mode.onchange=draw;
 box.replaceChildren(h('h2',null,fieldName(key)+' · 分段设置'),h('p',{class:'note'},dm.count?`全数据范围：${dm.lo}–${dm.hi} ${unit}。分段边界可以超出数据范围，方便使用整数价位等边界。`:'该字段没有有效数值。'),h('p',{class:'note'},`单位：${unit||'原字段单位'}。筛选精度与分段宽度独立。新分段下限包含，上限不包含；最后一段、间隔前一段包含上限。未覆盖的数值归“其他”，缺失值单列。`),h('div',{class:'row'},h('label',null,'分段方式'),mode),fields,error,h('div',{class:'bin-actions'},h('button',{class:'btn',onclick:inspect},'预览分布'),h('button',{class:'btn primary',onclick:()=>{try{const v=value();if(v==null)delete STATE.bins[key];else STATE.bins[key]=v;const n=STATE.filters.length;STATE.filters=STATE.filters.filter(x=>!(x.key===key&&x.type==='values'));if(STATE.x===key)STATE.pick.x=[];if(STATE.s===key)STATE.pick.s=[];closeModal();schedule();if(n!==STATE.filters.length)toast('分段已更新，该字段旧的分段值条件已清除；数值范围条件保留');}catch(e){error.textContent=e.message;error.hidden=false;}}},'应用分段')),preview);
 draw();$('#modal').hidden=false;
}
/* 分组 / 分色显示哪些：前 N，或自选具体项（自选优先；该字段上有筛选条件时自动只显示通过条件的值） */
function showRow(role,opts){
  const key=STATE[role], picked=(STATE.pick&&STATE.pick[role])||[];
  const auto=STATE.filters.filter(f=>f.key===key&&f.type==='values'&&filterActive(f));
  const sel=h('select'); opts.forEach(([v,l])=>sel.append(h('option',{value:v},l))); sel.append(h('option',{value:'pick'},'自选…'));
  sel.value=picked.length?'pick':String(role==='x'?STATE.topX:STATE.topS);
  sel.onchange=()=>{ if(sel.value==='pick'){ pickItems(sel,role); return; } STATE.pick=Object.assign({x:[],s:[]},STATE.pick,{[role]:[]}); if(role==='x') STATE.topX=+sel.value; else STATE.topS=+sel.value; schedule(); };
  const wrap=h('div',null,h('div',{class:'row'},h('label',null,(role==='x'?'分组':'分色')+'显示'),sel,picked.length?h('button',{class:'link',onclick:()=>pickItems(sel,role)},'改'):null,
    tipEl('前 N：按数值取最大的 N 项，其余合并为「其余合计」。自选：只显示你勾选的项。该字段上有包含 / 排除条件时，自动只显示符合条件的项。')));
  const N=role==='x'?STATE.topX:STATE.topS, tot=lastRes&&lastRes.sel[role]&&lastRes.sel[role].total, fn=fieldName(key);
  const lines=[];
  if(picked.length) lines.push('自选：'+picked.join('、')+'（前 N 不生效）');
  else{
    if(auto.length) lines.push('已按条件限定为：'+auto.map(f=>f.type==='range'?rangeText(f):(f.exclude?'排除 ':'')+f.values.join('、')).join('；')+'，前 N 在这些里面取');
    if(Number.isFinite(tot)) lines.push(`当前共 ${tot} 个${fn}`+(N>0&&tot<=N?`，前 ${N} 已经是全部`:N>0?`，显示最大的 ${N} 个，其余合并为「其余合计」`:''));
  }
  lines.forEach(t=>wrap.append(h('div',{class:'more'},t)));
  return wrap;
}
function pickItems(anchor,role){
  const key=STATE[role], {d,cnt}=valueShares(STATE,key), cur=new Set((STATE.pick&&STATE.pick[role])||[]);
  let codes=[...cnt.keys()].filter(c=>cnt[c]>0||cur.has(String(d.labels[c])));
  codes.sort(d.ord?(a,b)=>d.rank[a]-d.rank[b]:(a,b)=>cnt[b]-cnt[a]);
  const p=openPop(anchor,'wide'); p.append(h('div',{class:'pop-h'},`自选显示的${fieldName(key)}`));
  const q=h('input',{class:'inp',placeholder:'搜索'}), body=h('div',{class:'pop-b'});
  const draw=()=>{ body.innerHTML=''; const s=q.value.trim().toLowerCase();
    codes.filter(c=>!s||String(d.labels[c]).toLowerCase().includes(s)).slice(0,300).forEach(c=>{ const l=String(d.labels[c]); const cb=h('input',{type:'checkbox'}); cb.checked=cur.has(l); cb.onchange=()=>{ cb.checked?cur.add(l):cur.delete(l); };
      body.append(h('label',{class:'item',style:'align-items:center'},cb,h('span',{class:'tx'},h('span',{class:'l'},l)))); }); };
  q.oninput=draw; draw();
  p.append(h('div',{class:'srch'},q),body,h('div',{class:'pop-f'},
    h('button',{class:'btn sm',onclick:()=>{ cur.clear(); draw(); }},'清空'),
    h('button',{class:'btn sm primary',onclick:()=>{ STATE.pick=Object.assign({x:[],s:[]},STATE.pick,{[role]:[...cur]}); closePop(); schedule(); }},'应用')));
  placePop(p,anchor); q.focus();
}
function openChartOpts(anchor){
  const p=openPop(anchor,'wide'); p.append(h('div',{class:'pop-h'},'图表设置'));
  const b=h('div',{class:'pop-b'});
  const sel=(opts,val,on)=>{ const s=h('select'); opts.forEach(([v,l])=>s.append(h('option',{value:v},l))); s.value=String(val); s.onchange=()=>on(s.value); return s; };
  const row=(l,el,t)=>h('div',{class:'row'},h('label',null,l),el,t?tipEl(t):null);
  if(STATE.x) b.append(showRow('x',[[5,'前 5'],[10,'前 10'],[15,'前 15'],[20,'前 20'],[30,'前 30'],[50,'前 50'],[100,'前 100'],[0,'全部']]));
  if(STATE.s) b.append(showRow('s',[[3,'前 3'],[5,'前 5'],[8,'前 8'],[12,'前 12'],[20,'前 20'],[0,'全部']]));
  b.append(row('排序',sel([['auto','自动'],['value','按数值'],['label','按名称'],...(DS.cols.EUR?[['asp','按均价（低 → 高）']]:[])],STATE.sort,v=>{ STATE.sort=v; schedule(); }),'自动：有顺序的字段（月份、能效、分段）按自身顺序，其余按数值从大到小'));
  const hl=h('input',{class:'inp',value:STATE.hl||'',list:'hlList',placeholder:'如 Haier'}); hl.oninput=debounce(()=>{ STATE.hl=hl.value; schedule(); },120);
  const dl=h('datalist',{id:'hlList'}); if(lastRes) [...new Set([...lastRes.sel.x.labels,...lastRes.sel.s.labels.filter(Boolean)])].filter(l=>l!==OTHER).slice(0,60).forEach(l=>dl.append(h('option',{value:l})));
  b.append(row('高亮',hl,'单色柱图里把这一项标成主色、其余变灰；多条折线时加粗这一条'),dl);
  for(const k of [STATE.x,STATE.s]) if(k&&F(k).kind==='num') b.append(binEditor(k));
  if(DS.cols.EUR) b.append(row('金额单位',sel([['auto','€（自动缩写）'],['M','M€（百万欧元）']],UNIT,v=>{ UNIT=v; ls.set('unit',v); rerenderAll(); })));
  /* 5.3.0 专业 BI 高级图表控制：预测 / 异动 / 缩放 / 参考目标线 */
  const isTimeNow=!!(STATE.x&&F(STATE.x)&&F(STATE.x).kind==='time');
  if(isTimeNow){
    b.append(row('趋势预测',sel([['0','关闭'],['3','未来 3 个月（季节性参考）'],['6','未来 6 个月（季节性参考）']],STATE.forecast||0,v=>{ STATE.forecast=+v; schedule(); }),'折线图单序列下自动叠加未来 3/6 月季节性外推虚线（<24月自动降级为线性趋势）'));
    const anomCb=h('input',{type:'checkbox',checked:!!STATE.anomaly,onchange:()=>{ STATE.anomaly=anomCb.checked; schedule(); }});
    b.append(row('异动标红',h('label',{style:'display:inline-flex;align-items:center;gap:6px;cursor:pointer'},anomCb,'自动标出突变月 (MAD Z≥2.2)')));
  }
  const zoomCb=h('input',{type:'checkbox',checked:!!STATE.zoom,onchange:()=>{ STATE.zoom=zoomCb.checked; schedule(); }});
  b.append(row('时间轴缩放',h('label',{style:'display:inline-flex;align-items:center;gap:6px;cursor:pointer'},zoomCb,'显示底部 DataZoom 拖拽滑块')));
  const curRef=STATE.refLine;
  const refValInp=h('input',{class:'inp',style:'width:92px',placeholder:'如 15% 或 650',value:curRef?(lastRes&&lastRes.show!=='value'?(curRef.value*100).toFixed(1)+'%':String(curRef.value)):''});
  const refLabInp=h('input',{class:'inp',style:'width:110px',placeholder:'标签，如 目标线',value:curRef?curRef.label:''});
  const applyRef=()=>{
    const raw=refValInp.value.trim();
    if(!raw){ STATE.refLine=null; schedule(); return; }
    const isPct=/%$/.test(raw);
    const num=parseFloat(raw.replace(/%$/,''));
    if(!Number.isFinite(num)){ toast('请输入有效数字（如 15% 或 650）'); return; }
    STATE.refLine={value:isPct?num/100:num,label:refLabInp.value.trim()||'目标线'};
    schedule();
  };
  b.append(row('目标参考线',h('div',{style:'display:flex;gap:5px;align-items:center;flex-wrap:wrap'},refValInp,refLabInp,h('button',{type:'button',class:'btn sm',onclick:applyRef},'应用'),curRef?h('button',{type:'button',class:'link muted',onclick:()=>{ STATE.refLine=null; refValInp.value=''; refLabInp.value=''; schedule(); }},'清除'):null),'在图表上画一条水平/垂直目标红线'));
  b.append(h('div',{class:'export-prefs-entry'},h('button',{class:'btn',onclick:()=>{closePop();openImageExportPrefs();}},'图片导出偏好…'),h('span',{class:'note'},'配置图片内容，以及每次导出前是否询问')));
  p.append(b); placePop(p,anchor);
}
/* ---------- 文字说明：整张图怎么读 / 每个数是什么 ---------- */
const pickV=(o,a,b)=>a>=0&&b>=0?o.v[a][b]:a>=0?o.vx[a]:b>=0?o.vs[b]:o.vt;
const pickR=(o,a,b)=>a>=0&&b>=0?o.raw[a][b]:a>=0?o.rawx[a]:b>=0?o.raws[b]:o.rawt;
function scopeSentence(res){ const both=activeOf('both').map(f=>filterText(f,4)); return `${periodText(res.lo,res.hi)}，${marketText()}${both.length?'，'+both.join('，'):''}`; }
function viewSentence(res){
  const c=res.cfg, M=res.M, Xs=c.x?fieldName(c.x).replace(/补全$/,''):'', Ss=c.s?fieldName(c.s).replace(/补全$/,''):'', nu=activeOf('num').map(f=>filterText(f,4).replace(/补全(?=[=≠])/,'')).join('、');
  const who=nu?`（只算 ${nu}）`:'';
  let t;
  if(!c.x) t=`${M.label}合计${who}`;
  else if(res.show==='value') t=`每个${Xs}${c.s?`里各${Ss}`:''}的${M.label}${who}`;
  else if(res.show==='pct_total') t=`每个${Xs}${c.s?`里各${Ss}`:''}的${M.label}${who} ÷ 统计范围总${M.label}`;
  else if(res.show==='pct_x') t=c.s?`每个${Xs}里，各${Ss}占这个${Xs}总${M.label}的比例${who}，每组加起来是 100%`:`每个${Xs}里，${nu||'全部产品'}占这个${Xs}总${M.label}的比例`;
  else t=`每个${Ss}的${M.label}分到各${Xs}的比例${who}，每个${Ss}加起来是 100%`;
  if(res.cmp&&res.prev) t+=`，再和${res.cmp.base}比，看变化${res.show==='value'?'（增长率）':'（百分点）'}`;
  return `图里每个数 = ${t}。统计范围：${scopeSentence(res)}。点任意一个数，可看它的文字说明和对应型号。`;
}
function cellSentence(res,a,b){
  const c=res.cfg, M=res.M, show=res.show, k=M.fmt, Xs=c.x?fieldName(c.x):'', Ss=c.s?fieldName(c.s):'';
  const xl=a>=0?res.sel.x.labels[a]:null, sl=b>=0&&c.s?res.sel.s.labels[b]:null;
  const nm=(f,l)=>l===OTHER?`${f}为「其余合计」（前 N 名以外）`:`${f}为 ${l}`;
  const conds=[xl&&nm(Xs,xl),sl&&nm(Ss,sl),...activeOf('num').filter(f=>!((xl&&f.key===c.x)||(sl&&f.key===c.s))).map(f=>filterText(f,4))].filter(Boolean);
  const v=pickV(res.cur,a,b), raw=pickR(res.cur,a,b);
  let t=`${scopeSentence(res)}范围内，${conds.length?conds.join('、')+' 的产品':'全部产品'}，${M.label}为 ${fmt(raw,k)}`;
  if(show!=='value'&&Number.isFinite(v)&&v>0){
    const of=show==='pct_total'?'统计范围':show==='pct_x'?(xl?`${Xs}「${xl}」`:'统计范围'):(sl?`${Ss}「${sl}」`:'统计范围');
    t+=`，占${of}总${M.label}（${fmt(raw/v,k)}）的 ${fmt(v,'pct')}`;
  }
  if(res.cmp&&res.prev){
    const pv=pickV(res.prev,a,b), pr=pickR(res.prev,a,b);
    if(show==='value') t+=`；${res.cmp.base}为 ${fmt(pr,k)}，${res.cmp.label} ${fmt(pv>0?v/pv-1:NaN,'gr')}`;
    else t+=`；${res.cmp.base}的占比是 ${fmt(pv,'pct')}，变化 ${fmt(v-pv,'pp')}`;
  }
  return t+'。';
}

/* ---------- 点图 / 点表里的数 → 数据详情（说明 + 操作 + 符合条件的型号） ---------- */
function chartIdx(p,spec,res){
  const c=res.cfg;
  if(spec.type==='pie') return p.data&&p.data._a>=0?[p.data._a,-1]:null;
  if(spec.type==='treemap') return p.data?[p.data._a,p.data._b>=0?p.data._b:-1]:null;
  if(spec.type==='heatmap') return [p.value[0],p.value[1]];
  if(spec.type==='mekko') return p.seriesName==='_x'?null:[p.value[0],p.value[1]];
  if(spec.type==='bubble') return p.data?[p.data._a,-1]:null;
  if(spec.type==='bmatrix') return [p.value[0],p.value[1]];
  if(spec.type==='sankey') return p.dataType==='edge'&&p.data&&p.data._a>=0?[p.data._a,p.data._b]:null;
  if(spec.type==='lollipop') return Array.isArray(p.data)&&p.data[2]>=0?[p.data[2],-1]:null;
  if(spec.type==='map'||spec.type==='bubblemap') return p.data&&p.data._a>=0?[p.data._a,-1]:null;
  if(spec.type==='dotplot'||spec.type==='icicle') return p.data&&p.data._a>=0?[p.data._a,p.data._b>=0?p.data._b:-1]:null;
  if(NOCLICK.has(spec.type)) return null;
  return [p.dataIndex,(c.s&&!(c.cmpMode==='side'&&res.cmp))?p.seriesIndex:-1];
}
const CHART_NEED={waterfall:'瀑布图需要分组（没有组内区分）、可加总的指标（销量 / 销售额），数据至少 13 个月',slope:'斜率图需要分组（没有组内区分），数据至少 13 个月',dumbbell:'哑铃图需要分组（没有组内区分），数据至少 13 个月',bump:'排名变化图需要「分组 = 月」+ 组内区分（如品牌）',multiples:'小多图需要组内区分（按它拆成小图）',sunburst:'旭日图需要可加总的指标，不能和对比一起用',pareto:'帕累托图需要分组、可加总的指标',boxplot:'箱线图需要数据里有型号和销售额，分组为品牌 / 集团 / 分类 / 分类大类 / F/B / 能效 / 上市年份',ladder:'价格梯需要数据里有型号和销售额，分组为品牌 / 集团 / 分类 / 分类大类 / F/B / 能效 / 上市年份',scatter:'散点图需要数据里有型号和销售额',histogram:'直方图需要数据里有型号和销售额',lifecycle:'生命周期图需要数据里有型号',season:'季节热力图没有算出数据',sankey:'桑基图需要分组 + 组内区分，指标可加总，不能和对比一起用',radar:'雷达图需要分组（没有组内区分），且数据含销售额或型号列',lollipop:'棒棒糖图需要分组（没有组内区分）',pyramid:'镜像对比图需要分组 + 至少 2 组区分，或数据满 13 个月（同比镜像）',bullet:'子弹图需要分组（没有组内区分）',waffle:'华夫饼图需要分组（没有组内区分）、可加总的指标，不能和对比一起用',stream:'河流图需要「分组 = 月」+ 组内区分，指标可加总，不能和对比一起用',polar:'极坐标季节图至少需要 6 个月数据',windrose:'风玫瑰图需要分组、可加总的指标，且不能和对比一起用',ecdf:'累积分布图需要数据里有型号和销售额',ridgeline:'山脊图需要数据里有型号和销售额，分组为品牌 / 集团 / 分类 / 分类大类 / F/B / 能效 / 上市年份',violin:'小提琴图需要数据里有型号和销售额，分组为品牌 / 集团 / 分类 / 分类大类 / F/B / 能效 / 上市年份',parallel:'平行坐标图需要数据里有型号且至少有 3 个有效数值规格列',map:'国家地图需要「分组 = 国家」且不要组内区分，且国家名称需匹配内置地图',bubblemap:'气泡地图需要「分组 = 国家」且不要组内区分，且国家名称需匹配内置地图',dotplot:'点图需要至少选一个分组',errorbar:'误差棒需要数据里有型号和销售额，分组为品牌 / 集团 / 分类 / 分类大类 / F/B / 能效 / 上市年份',icicle:'冰柱图需要分组、可加总的指标，不能和对比一起用',parcats:'平行类别图需要分组、可加总的指标，不能和对比一起用',upset:'配置交集图至少需要 2 个配置功能列（无霜 / 变频 / 显示屏 / 0°C / 智能等）',control:'控制图需要分组 = 月 / 季等时间字段，不要组内区分，且至少有 4 期数据',density:'密度图需要数据里有型号和销售额',hexbin:'六边形分箱图需要数据里有型号和销售额（至少 10 款有价型号）',splom:'散点图矩阵需要数据里有型号且至少有 3 个有效数值规格列'};
const NOCLICK=new Set(['sunburst','waterfall','slope','dumbbell','bump','season','multiples','pareto','histogram','boxplot','scatter','ladder','lifecycle','radar','pyramid','bullet','waffle','stream','polar','windrose','ecdf','ridgeline','violin','parallel','upset','parcats','density','splom','hexbin','errorbar']);
function onChartClick(p,spec,res){ if(p&&p.data&&p.data._model){ MB.q=String(p.data._model); MB.sel=MB.q; MB.limit=100; setBT('models'); $('#modelPane').scrollIntoView({block:'start',behavior:'smooth'}); return; } if(NOCLICK.has(spec.type)) return; if((spec.type==='map'||spec.type==='bubblemap'||spec.type==='icicle'||spec.type==='dotplot')&&(!p||!p.data||!(p.data._a>=0))) return; const ix=chartIdx(p,spec,res); if(!ix){ toast('「其他」是合并项，换成柱图可以逐项点开'); return; } openDetail(ix[0],ix[1]); }
function disposeCharts(root){ if(window.echarts) $$('[_echarts_instance_]',root).forEach(el=>{ const i=echarts.getInstanceByDom(el); if(i) i.dispose(); }); }
const DRILL_PATHS=[['GROUPF','BRAND','MODEL'],['SEGG','SEG','PB'],['T_Y','T_Q','T_M']];
const DRILL_STACK=[];
function nextDrillDim(curKey){
  for(const path of DRILL_PATHS){
    const idx=path.indexOf(curKey);
    if(idx>=0&&idx<path.length-1){
      for(let j=idx+1;j<path.length;j++) if(F(path[j])) return path[j];
    }
  }
  return null;
}
function drillDownTo(fromKey,valLabel,nextKey){
  DRILL_STACK.push({label:fieldName(fromKey),cfg:clone(STATE)});
  if(DRILL_STACK.length>8) DRILL_STACK.shift();
  addValueFilter(fromKey,valLabel,false,'both');
  setX(nextKey);
  toast(`已下钻至「${fieldName(nextKey)}」（限定 ${valLabel}）`);
}
function popDrillUp(){
  if(!DRILL_STACK.length) return;
  const prev=DRILL_STACK.pop();
  STATE=normCfg(prev.cfg);
  schedule();
  toast(`已返回上一层：${prev.label}`);
}
/* ============================== 5.3.0：PVM 量·价·结构自动归因瀑布弹窗 ============================== */
function openPvmModal(initDim){
  if(!DS||!DS.cols.EUR){ toast('当前数据缺少销售额列，无法进行量·价·结构归因'); return; }
  const box=$('#modalBody'), shell=$('#modal .modal-box');
  if(!box||!shell) return;
  closePop(); disposeCharts(box);
  shell.classList.remove('cmdk-box','card-sheet','lu-cal-sheet','lu-photo-sheet');
  shell.classList.add('xl');
  const dimOpts=['SEG','PB','COUNTRY','GROUPF','BRAND','SEGG'].filter(k=>F(k));
  let curDim=initDim&&dimOpts.includes(initDim)?initDim:(dimOpts.includes(STATE.x)?STATE.x:dimOpts[0]);
  const renderPvm=()=>{
    disposeCharts(box);
    box.innerHTML='';
    const res=computePvmAttribution(STATE,curDim);
    const pills=h('div',{style:'display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px'},
      h('span',{class:'note',style:'margin:0'},'拆解维度：'),
      ...dimOpts.map(k=>h('button',{type:'button',class:'chipb'+(k===curDim?' on':''),onclick:()=>{ curDim=k; renderPvm(); }},fieldName(k))));
    if(!res.ok){
      box.append(h('h2',null,'量 · 价 · 结构（PVM）自动归因'),pills,h('p',{class:'notice'},res.error));
      showModalBox(); return;
    }
    const acts=h('div',{style:'display:flex;gap:6px;margin-left:auto'},
      h('button',{type:'button',class:'btn sm',onclick:()=>{
        const lines=[res.summary,'','Top 正贡献：',...res.topPos.map(r=>`• ${r.label}：销额 ${r.revDelta>=0?'+':''}${fmt(r.revDelta,'eur',true)}（均价 €${Math.round(r.p0||0)}→€${Math.round(r.p1||0)}）`),'Top 负拖累：',...res.topNeg.map(r=>`• ${r.label}：销额 ${fmt(r.revDelta,'eur',true)}（均价 €${Math.round(r.p0||0)}→€${Math.round(r.p1||0)}）`)];
        navigator.clipboard?.writeText(lines.join('\n')).then(()=>toast('已复制 PVM 归因结论到剪贴板')).catch(()=>{});
      }},'复制归因结论'),
      h('button',{type:'button',class:'btn sm primary',onclick:async()=>{
        try{
          await ensureXLSX();
          const mat=[[res.dimLabel,'基期销量','本期销量','基期均价€','本期均价€','基期销量占比','本期销量占比','纯价格效应(€/台)','结构+交互效应(€/台)','销售额变化(€)'],
            ...res.rows.map(r=>[r.label,Math.round(r.u0),Math.round(r.u1),Number.isFinite(r.p0)?Math.round(r.p0):'',Number.isFinite(r.p1)?Math.round(r.p1):'',+(r.w0*100).toFixed(2)+'%',+(r.w1*100).toFixed(2)+'%',+r.aspPrice.toFixed(2),+r.aspMix.toFixed(2),Math.round(r.revDelta)])];
          const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(mat),'PVM归因明细');
          const buf=XLSX.write(wb,{type:'array',bookType:'xlsx'});
          await exportOut('xlsx',`PVM归因_${res.dimLabel}_${safeName(res.periodCur)}.xlsx`,new Blob([buf],{type:XLSX_TYPE}));
        }catch(e){ toast('导出失败：'+(e?.message||e)); }
      }},'导出归因 Excel'));
    pills.append(acts);
    const chAsp=h('div',{style:'height:260px;flex:1;min-width:280px;border:1px solid var(--bd);border-radius:10px;padding:8px'});
    const chRev=h('div',{style:'height:260px;flex:1;min-width:280px;border:1px solid var(--bd);border-radius:10px;padding:8px'});
    const chartsRow=h('div',{style:'display:flex;gap:12px;flex-wrap:wrap;margin:10px 0'},chAsp,chRev);
    const qaWarn=(res.skippedNeg||res.skippedNoPrice)?h('p',{class:'note',style:'margin:4px 0 8px'},`口径说明：归因仅计入有效正销量与有效销售额记录，已自动隔离 ${res.skippedNeg} 行负销量退货与 ${res.skippedNoPrice} 行缺价记录；三因子之和与总变化精确恒等闭合。`):null;
    const tbl=h('div',{class:'table-wrap',style:'max-height:32vh'},
      h('table',{class:'tbl'},
        h('thead',null,h('tr',null,...[res.dimLabel,'基期均价','本期均价','销量占比变化','纯调价贡献(€)','结构迁移贡献(€)','销售额增量'].map((t,i)=>h('th',{class:i===0?'l':''},t)))),
        h('tbody',null,...res.rows.slice(0,25).map(r=>h('tr',null,
          h('td',{class:'l'},h('b',null,r.label)),
          h('td',null,Number.isFinite(r.p0)?fmt(r.p0,'eur0'):'—'),
          h('td',null,Number.isFinite(r.p1)?fmt(r.p1,'eur0'):'—'),
          h('td',null,fmt(r.dw,'pp')),
          h('td',{class:r.aspPrice>=0?'up':'down'},`${r.aspPrice>=0?'+':''}€${r.aspPrice.toFixed(1)}`),
          h('td',{class:r.aspMix>=0?'up':'down'},`${r.aspMix>=0?'+':''}€${r.aspMix.toFixed(1)}`),
          h('td',{class:r.revDelta>=0?'up':'down'},`${r.revDelta>=0?'+':''}${fmt(r.revDelta,'eur',true)}`))))));
    box.append(
      h('h2',null,`量 · 价 · 结构（PVM）自动归因 · ${res.cmpLabel}`),
      pills,
      h('div',{class:'notice',style:'margin:0 0 8px'},res.summary),
      qaWarn,
      chartsRow,
      h('h3',{style:'margin:8px 0 6px'},`按「${res.dimLabel}」拆解贡献明细（按销额变化绝对值排序）`),
      tbl);
    showModalBox();
    if(window.echarts){
      const T=tokens();
      const buildWf=(el,title,steps,fmtK)=>{
        const ec=echarts.init(el,null,{renderer:'canvas'});
        let run=0;
        const base=[], pos=[], neg=[];
        steps.forEach((st,idx)=>{
          if(st.total){ base.push(0); pos.push(st.val>=0?{value:st.val,itemStyle:{color:T.s[0]}}:null); neg.push(st.val<0?{value:st.val,itemStyle:{color:T.s[0]}}:null); run=st.val; }
          else{
            const start=run, end=run+st.val; run=end;
            base.push(Math.min(start,end));
            pos.push(st.val>=0?st.val:null);
            neg.push(st.val<0?Math.abs(st.val):null);
          }
        });
        ec.setOption({
          animation:false,
          title:{text:title,left:6,top:0,textStyle:{fontSize:12,fontWeight:600,color:T.ink}},
          grid:{left:12,right:12,top:34,bottom:26,containLabel:true},
          xAxis:{type:'category',data:steps.map(s=>s.name),axisLabel:{color:T.muted,fontSize:10}},
          yAxis:{type:'value',axisLabel:{color:T.muted,fontSize:10,formatter:axisFmt(fmtK)},splitLine:{lineStyle:{color:T.grid,type:'dashed'}}},
          tooltip:{trigger:'axis',formatter:ps=>{ const i=ps[0].dataIndex, st=steps[i]; return `${esc(st.name)}：<b>${st.total?'':(st.val>=0?'+':'')}${esc(fmt(st.val,fmtK,true))}</b>`; }},
          series:[
            {type:'bar',stack:'wf',silent:true,itemStyle:{color:'transparent'},data:base},
            {type:'bar',stack:'wf',itemStyle:{color:T.pos,borderRadius:[4,4,0,0]},label:{show:true,position:'top',fontSize:10,color:T.ink2,formatter:p=>p.value==null?'':(steps[p.dataIndex].total?'':'+')+fmt(steps[p.dataIndex].val,fmtK,true)},data:pos},
            {type:'bar',stack:'wf',itemStyle:{color:T.neg,borderRadius:[4,4,0,0]},label:{show:true,position:'top',fontSize:10,color:T.ink2,formatter:p=>p.value==null?'':fmt(steps[p.dataIndex].val,fmtK,true)},data:neg},
          ],
        });
      };
      buildWf(chAsp,`均价（ASP）归因瀑布：€${Math.round(res.P0)} → €${Math.round(res.P1)}`,[
        {name:'基期均价',val:res.P0,total:true},
        {name:'同档调价',val:res.asp.price},
        {name:'结构+交互',val:res.asp.mixTotal},
        {name:'本期均价',val:res.P1,total:true},
      ],'eur0');
      buildWf(chRev,`销售额归因瀑布：${fmt(res.prev.totE,'eur',true)} → ${fmt(res.cur.totE,'eur',true)}`,[
        {name:'基期销额',val:res.prev.totE,total:true},
        {name:'销量规模',val:res.rev.vol},
        {name:'同档调价',val:res.rev.price},
        {name:'结构迁移',val:res.rev.mix},
        {name:'本期销额',val:res.cur.totE,total:true},
      ],'eur');
    }
  };
  renderPvm();
}
function openDetail(a,b){
  const res=lastRes; if(!res) return; if(chart) chart.dispatchAction({type:'hideTip'});
  const c=res.cfg, xl=a>=0?res.sel.x.labels[a]:null, sl=b>=0&&c.s?res.sel.s.labels[b]:null;
  const box=$('#modalBody'); disposeCharts(box); $('#modal .modal-box').classList.add('xl'); box.innerHTML='';
  box.append(h('h2',null,[xl,sl].filter(Boolean).join(' × ')||'合计'),h('p',{class:'say-line'},cellSentence(res,a,b)));
  const acts=h('div',{class:'detail-acts'});
  const act=(t,fn,primary)=>acts.append(h('button',{class:'btn sm'+(primary?' primary':''),onclick:()=>{ closeModal(); fn(); schedule(); }},t));
  if(xl&&xl!==OTHER&&c.x){
    const nxt=nextDrillDim(c.x);
    if(nxt) acts.append(h('button',{class:'btn sm primary',title:`按预设层级下钻：${fieldName(c.x)} → ${fieldName(nxt)}`,onclick:()=>{ closeModal(); drillDownTo(c.x,xl,nxt); }},`⬇ 下钻到「${fieldName(nxt)}」`));
  }
  for(const [key,lab] of [[c.x,xl],[c.s,sl]]) if(key&&lab&&lab!==OTHER){
    act(`只看 ${lab}`,()=>addValueFilter(key,lab,false,'both'));
    act(`排除 ${lab}`,()=>addValueFilter(key,lab,true,'both'));
    act(`把 ${lab} 设为关注对象`,()=>addValueFilter(key,lab,false,'num'));
  }
  if(xl&&xl!==OTHER){
    const s=h('select'); s.append(h('option',{value:''},`只看 ${xl}，再按…分组`));
    DRILL_DIMS.filter(k=>F(k)&&k!==c.x).forEach(k=>s.append(h('option',{value:k},fieldName(k))));
    s.onchange=()=>{ if(!s.value) return; const k=s.value; closeModal(); addValueFilter(c.x,xl,false,'both'); setX(k); };
    acts.append(s);
  }
  if(acts.children.length) box.append(acts);
  if(DS.cols.MODEL){
    const extra=[];
    for(const [key,lab,role] of [[c.x,xl,'x'],[c.s,sl,'s']]) if(key&&lab){
      if(lab===OTHER) extra.push({key,type:'values',values:res.sel[role].labels.filter(l=>l!==OTHER),exclude:true,scope:'num'});
      else extra.push({key,type:'values',values:[lab],scope:'num'});
    }
    box.append(h('h3',null,'符合条件的型号'));
    const mb=h('div'); box.append(mb);
    modelBrowser(mb,extra,{q:'',sort:{k:'u',dir:-1},limit:100,sel:null,inModal:true},{maxH:'62vh'});
  }
  $('#modal').hidden=false;
}
function addValueFilter(key,label,exclude,scope){
  const fs=STATE.filters; const i=fs.findIndex(f=>f.key===key&&f.type==='values'&&f.scope===scope);
  if(i<0){ fs.push({id:uid(),key,type:'values',values:[label],exclude:!!exclude,scope}); return; }
  const f=fs[i];
  if(!exclude){ fs[i]=Object.assign(f,{values:[label],exclude:false}); return; }
  if(f.exclude){ if(!f.values.includes(label)) f.values.push(label); }
  else{ f.values=f.values.filter(v=>v!==label); if(!f.values.length) fs.splice(i,1); }
}

/* ---------- 底部：数据表 / 型号榜 ---------- */
function setBT(t){ BT=t; ls.set('btab',t); $$('.btabs [data-bt]').forEach(b=>b.classList.toggle('on',b.dataset.bt===t)); $('#tablePane').hidden=t!=='table'; $('#modelPane').hidden=t!=='models'; if(lastRes) renderBottom(lastRes); }
function renderBottom(res){
  $('#tablePane').hidden=BT!=='table'; $('#modelPane').hidden=BT!=='models';
  if(BT==='table'){ renderTable(res); $('#modelCount').textContent=''; } else { lastTable=tableOf(res); renderModels(); }   // 3.7.0：底部显示型号榜时也更新数据表（以前结果、报告、导出会用到旧视图的表）
}
function tableOf(res){   // 数据表内容（分析页底部、看板卡片共用）
  const c=res.cfg, M=res.M, cur=res.cur, prev=res.cmp?res.prev:null, show=res.show;
  const bk=show==='value'?M.fmt:'pct', dk=show==='value'?'gr':'pp';
  const dlt=(x,y)=>show==='value'?(y>0?x/y-1:NaN):x-y;
  const xs=res.sel.x.labels, ss=res.sel.s.labels;
  const showLabel={value:M.label,pct_total:M.label+'份额',pct_x:'占比（行内）',pct_s:'占比（列内）'}[show];
  const cell=(v,pv,heat,a,b)=>({n:v,k:bk,d:pv!==undefined?{n:dlt(v,pv),k:dk}:null,heat,a,b});
  let head=[],rows=[],foot=null;
  if(!c.x){ head=['',showLabel]; rows=[[{t:'合计',a:-1,b:-1},cell(cur.vt,prev?prev.vt:undefined,false,-1,-1)]]; }
  else if(c.s){
    head=[fieldName(c.x)+' ＼ '+fieldName(c.s),...ss,'合计'];
    xs.forEach((xl,a)=>rows.push([{t:xl,a,b:-1},...ss.map((_,b)=>cell(cur.v[a][b],prev?prev.v[a][b]:undefined,true,a,b)),cell(cur.vx[a],prev?prev.vx[a]:undefined,false,a,-1)]));
    foot=[{t:'合计',a:-1,b:-1},...ss.map((_,b)=>cell(cur.vs[b],prev?prev.vs[b]:undefined,false,-1,b)),cell(cur.vt,prev?prev.vt:undefined,false,-1,-1)];
  }else{
    head=[fieldName(c.x),showLabel]; if(show!=='value') head.push(M.label); if(prev) head.push(res.cmp.base,show==='value'?res.cmp.label:res.cmp.label+'变化'); if(res.spark) head.push(`近 ${res.sparkN||12} 个月（${res.sparkFrom} 起）`); /* 3.6.1：写明实际月数和起始月 */ (res.extras||[]).forEach(e=>{ if(e.prim) head.push(`第一名（按${e.prim.word}）`,'第一名份额','第二名','第二名份额',e.label,'同期首位度'); else head.push(e.label); }); const bubT=res.bub&&res.bub.ok&&c.chart==='bubble'; if(bubT){ if(res.bub.xKind==='pct') head.push('份额'); head.push('同比增长率'); }
    const mk=(lab,v,raw,pv,a)=>{ const r=[{t:lab,a,b:-1},{n:v,k:bk,a,b:-1}]; if(show!=='value') r.push({n:raw,k:M.fmt,a,b:-1}); if(prev) r.push({n:pv,k:bk,a,b:-1},{n:dlt(v,pv),k:dk,delta:1,a,b:-1}); if(res.spark) r.push({spark:a>=0?res.spark[a]:null}); (res.extras||[]).forEach(e=>{ if(e.prim){ const R=a>=0?e.prim.rows[a]:e.prim.total, x=R&&R.cur, pv=R&&R.prev;   /* 3.10.0：首位度拆成 第一名 / 份额 / 第二名 / 份额 / 首位度 / 去年同期 */
        r.push({t:x&&x.first?x.first.l:'–'},{n:x&&x.first?x.first.share:NaN,k:'pct'},{t:x&&x.second?x.second.l:'–'},{n:x&&x.second?x.second.share:NaN,k:'pct'},{n:x&&Number.isFinite(x.ratio)?x.ratio:NaN,k:'x1'},{n:pv&&Number.isFinite(pv.ratio)?pv.ratio:NaN,k:'x1'}); return; }
      r.push(a>=0?{n:e.vals[a]==null?NaN:e.vals[a],k:e.kind,delta:e.chg?1:0,a,b:-1}:{n:e.total==null?NaN:e.total,k:e.kind,a,b:-1}); });
      if(bubT){ const B=res.bub; if(B.xKind==='pct') r.push({n:a>=0&&B.x[a]!=null?B.x[a]:a<0?1:NaN,k:'pct',a,b:-1}); r.push({n:a>=0?(B.gr[a]==null?NaN:B.gr[a]):B.tot,k:'gr',delta:1,a,b:-1}); } return r; };
    xs.forEach((xl,a)=>rows.push(mk(xl,cur.v[a][0],cur.raw[a][0],prev?prev.v[a][0]:undefined,a)));
    foot=mk('合计',cur.vt,cur.rawt,prev?prev.vt:undefined,-1);
  }
  let maxHeat=0; rows.forEach(r=>r.forEach(cl=>{ if(cl.heat&&Number.isFinite(cl.n)) maxHeat=Math.max(maxHeat,Math.abs(cl.n)); }));
  return {head,rows,foot,sortCol:null,sortDir:-1,maxHeat};
}
function renderTable(res){ lastTable=tableOf(res); drawTable(); }
function cellHtml(cl,maxHeat){
  if(cl.spark!==undefined) return `<td class="spk">${sparkSvg(cl.spark)}</td>`;
  const da=cl.a!==undefined?` data-a="${cl.a}" data-b="${cl.b}"`:'';
  if(cl.t!==undefined) return `<td${da} title="${esc(cl.t)} · 点击看说明和型号">${esc(cl.t)}</td>`;
  let style='';
  if(cl.heat&&maxHeat>0&&Number.isFinite(cl.n)&&cl.n>0){ const p=Math.round(4+34*Math.abs(cl.n)/maxHeat); style=` style="background:color-mix(in srgb, var(--s1) ${p}%, transparent)"`; }
  const main=cl.delta?deltaHtml(cl.n,cl.k):esc(fmt(cl.n,cl.k));
  const d=cl.d?`<span class="d">${deltaHtml(cl.d.n,cl.d.k)}</span>`:'';
  return `<td${da}${style}>${main}${d}</td>`;
}
function syncTableScrollCue(wrap,hintEl,colCount){
  if(!wrap) return;
  const update=()=>{
    const ox=wrap.scrollWidth-wrap.clientWidth;
    const hasX=ox>4;
    wrap.classList.toggle('has-x-left',hasX&&wrap.scrollLeft>2);
    wrap.classList.toggle('has-x-right',hasX&&(ox-wrap.scrollLeft)>2);
    if(hintEl){
      hintEl.hidden=!hasX;
      if(hasX) hintEl.textContent=colCount?`← 可左右滑动查看全部 ${colCount} 列 →`:'← 可左右滑动查看更多列 →';
    }
  };
  if(!wrap._cueBound){
    wrap._cueBound=true;
    wrap.addEventListener('scroll',()=>wrap._cueUpdate&&wrap._cueUpdate(),{passive:true});
    if(typeof ResizeObserver==='function'){
      const ro=new ResizeObserver(()=>wrap._cueUpdate&&wrap._cueUpdate());
      ro.observe(wrap);
      wrap._cueRO=ro;
    }
  }
  wrap._cueUpdate=update;
  requestAnimationFrame(update);
}
function drawTable(){
  const t=lastTable, tbl=$('#tbl'), wrap=tbl&&tbl.closest('.table-wrap'), pane=$('#tablePane');
  let rows=t.rows.slice();
  if(t.sortCol!==null){ const k=t.sortCol, dir=t.sortDir; rows.sort((p,q)=>{ const a=p[k],b=q[k]; if(a.t!==undefined) return dir*natCmp(a.t,b.t); const x=Number.isFinite(a.n)?a.n:-Infinity, y=Number.isFinite(b.n)?b.n:-Infinity; return dir*(x-y); }); }
  const th=t.head.map((x,i)=>`<th data-i="${i}" title="点击排序">${esc(x)}${t.sortCol===i?`<span class="ar">${t.sortDir>0?'▲':'▼'}</span>`:''}</th>`).join('');
  tbl.innerHTML=`<thead><tr>${th}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(cl=>cellHtml(cl,t.maxHeat)).join('')}</tr>`).join('')}</tbody>${t.foot?`<tfoot><tr>${t.foot.map(cl=>cellHtml(cl,0)).join('')}</tr></tfoot>`:''}`;
  tbl.classList.add('clickable');
  tbl.querySelectorAll('th').forEach(x=>x.onclick=()=>{ const i=+x.dataset.i; if(t.sortCol===i) t.sortDir=-t.sortDir; else { t.sortCol=i; t.sortDir=i===0?1:-1; } drawTable(); });
  tbl.querySelectorAll('td[data-a]').forEach(td=>td.onclick=()=>openDetail(+td.dataset.a,+td.dataset.b));
  if(pane&&wrap){
    let meta=$('#tableMeta');
    if(!meta){ meta=h('div',{id:'tableMeta',class:'tbl-meta'}); pane.insertBefore(meta,wrap); }
    let expanded=!!ls.get('tableExpanded',false);
    wrap.classList.toggle('is-expanded',expanded);
    const xcue=h('span',{class:'tbl-xcue',hidden:true});
    const expBtn=h('button',{type:'button',class:'btn sm'+(expanded?' on':''),hidden:rows.length<=12&&!expanded},expanded?'收起高度':`展开全部 ${rows.length} 行`);
    expBtn.onclick=()=>{
      expanded=!expanded; ls.set('tableExpanded',expanded);
      wrap.classList.toggle('is-expanded',expanded);
      expBtn.classList.toggle('on',expanded);
      expBtn.textContent=expanded?'收起高度':`展开全部 ${rows.length} 行`;
      syncTableScrollCue(wrap,xcue,t.head.length);
    };
    meta.replaceChildren(
      h('span',null,`共 ${nf0.format(rows.length)} 行 × ${t.head.length} 列`),
      xcue,
      h('span',{class:'sp'}),
      expBtn
    );
    syncTableScrollCue(wrap,xcue,t.head.length);
    requestAnimationFrame(()=>{
      const tall=wrap.scrollHeight>wrap.clientHeight+12;
      expBtn.hidden=!expanded&&!tall;
    });
  }
}
function tableMatrix(){
  if(!lastTable) return [];
  const t=lastTable, num=cl=>{ if(cl.spark!==undefined) return cl.spark?cl.spark.map(v=>Math.round(v)).join(' / '):''; if(cl.t!==undefined) return cl.t; if(!Number.isFinite(cl.n)) return '';
    if(cl.k==='pct'||cl.k==='pp'||cl.k==='gr') return (cl.n*100).toFixed(2)+'%'; return +cl.n.toFixed(2); };
  const out=[t.head.slice()]; t.rows.forEach(r=>out.push(r.map(num))); if(t.foot) out.push(t.foot.map(num)); return out;
}

/* ---------- 型号榜：左边列表（精简列）+ 右边信息卡片（固定位置，不弹窗） ---------- */
const MB={q:'',sort:{k:'u',dir:-1},limit:100,sel:null,rows:[]};
function subseq(t,s){ let i=0; for(const ch of s){ if(ch===t[i]) i++; if(i===t.length) return true; } return false; }
function filterModels(data,st){
  const toks=st.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let rows=data.rows;
  if(toks.length) rows=rows.filter(r=>{ const hay=`${r.model} ${r.brand} ${r.group} ${r.seg}`.toLowerCase(), m=String(r.model).toLowerCase();
    return toks.every(t=>hay.includes(t)||(t.length>=3&&subseq(t,m))); });
  const k=st.sort.k, dir=st.sort.dir;
  if(k!=='rank'||dir!==1||st.fam==='e') rows=rows.slice().sort((p,q)=>{ const a=p[k],b=q[k]; if(typeof a==='number'||typeof b==='number'){ const x=Number.isFinite(a)?a:-Infinity, y=Number.isFinite(b)?b:-Infinity; return dir*(x-y); } return dir*natCmp(String(a),String(b)); });
  return rows;
}
/* 4.5.0：左侧列表默认精简 7 列（# / 型号 / 品牌 / 销量 / 销量份额 / 销售额 / 销额份额），把更多宽度留给右侧详情卡片；
   右上角可一键切换「全部列（13 列）」，偏好存在浏览器 UI 存储（modelAllCols），不进项目文件。 */
const E_KEYS=['e','eshare','egr'], U_KEYS=['u','share','gr'];
const PIDX_TIP='型号 PI（型号价格指数）= 本型号均价 ÷ 当前统计范围均价 × 100（= 销额份额 ÷ 销量份额 × 100）；100 = 和统计范围一样贵，120 = 贵 20%。工作台按当前统计范围算，和 GfK 数据里的「价格指数段」不是一回事';
function listCols(hasE,allCols){
  if(!allCols) return [['rank','#'],['model','型号','l'],['brand','品牌','l'],['u','销量'],['share','销量份额'],...(hasE?[['e','销售额'],['eshare','销额份额']]:[['gr','销量同比']])];
  return [['rank','#'],['model','型号','l'],['brand','品牌','l'],['u','销量'],['share','销量份额'],['gr','销量同比'],
    ...(hasE?[['e','销售额'],['eshare','销额份额'],['egr','销额同比'],['asp','均价'],['pidx','型号 PI',null,PIDX_TIP]]:[]),['seg','分类','l'],['spark','近 12 月']];
}
function modelBrowser(root,extra,st,opt){
  opt=opt||{};
  if(st.cardRO){ try{ st.cardRO.disconnect(); }catch{} st.cardRO=null; }
  if(st.cardChart){ st.cardChart.dispose(); st.cardChart=null; }
  root.innerHTML='';
  const data=modelRank(Object.assign({},STATE,{measure:'units'}),extra);
  if(!data){ root.append(h('p',{class:'note'},'数据里没有型号（MODEL）列')); return null; }
  const hasE=!!DS.cols.EUR;
  let allCols=!!ls.get('modelAllCols',false);
  let fullTable=!!ls.get('modelFullTable',false);
  if(!hasE&&(E_KEYS.includes(st.sort.k)||['asp','pidx'].includes(st.sort.k))) st.sort={k:'u',dir:-1};
  if(E_KEYS.includes(st.sort.k)) st.fam='e'; else if(U_KEYS.includes(st.sort.k)) st.fam='u'; st.fam=st.fam==='e'&&hasE?'e':'u';
  const SPK={}, spkOf=f=>SPK[f]||(SPK[f]=modelSpark(Object.assign({},STATE,{measure:f==='e'?'eur':'units'}),extra,12));
  const q=h('input',{class:'inp',placeholder:'搜索型号、品牌、分类…',value:st.q});
  const colsBtn=h('button',{class:'btn sm mc-col-toggle',type:'button',title:'切换精简 7 列 / 全部 13 列'});
  const fullBtn=h('button',{class:'btn sm mc-col-toggle',type:'button',title:'将型号表展开为全宽，型号详情卡片移到下方'});
  const xcue=h('span',{class:'tbl-xcue',hidden:true});
  st.checked=st.checked instanceof Set?st.checked:new Set();
  const addLuBtn=h('button',{class:'btn sm',type:'button',title:'将当前前 8 款型号批量加入对阵',onclick:e=>{ const list8=(st.rows||[]).slice(0,8).map(x=>x.model); openLineupAssignMenu(e.currentTarget,list8,()=>draw()); }},'＋ 前 8 进对阵');
  const bulkBar=h('div',{class:'mb-bulk',style:'display:none;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 10px;margin:0 0 6px;border-radius:8px;background:var(--accent-bg,rgba(1,90,170,.08));border:1px solid var(--bd)'});
  const syncBulkBar=()=>{
    const picked=[...st.checked].filter(m=>(st.rows||[]).some(r=>r.model===m));
    bulkBar.style.display=picked.length?'flex':'none';
    if(!picked.length){ bulkBar.innerHTML=''; return; }
    bulkBar.replaceChildren(
      h('b',{style:'font-size:12px'},`已勾选 ${picked.length} 款型号`),
      h('button',{type:'button',class:'btn sm primary',onclick:e=>openLineupAssignMenu(e.currentTarget,picked,()=>{ draw(); })},'＋ 批量进对阵'),
      h('button',{type:'button',class:'btn sm',onclick:async()=>{
        try{
          if(typeof ensureXLSX==='function') await ensureXLSX();
          const setP=new Set(picked), sub=(st.rows||[]).filter(r=>setP.has(r.model));
          const rows=[['排名','型号','品牌','分类','销量','量份额','同比','销售额','均价'],...sub.map(r=>[r.rank,r.model,r.brand,r.seg,Math.round(r.u||0),Number.isFinite(r.share)?+(r.share*100).toFixed(2)+'%':'',Number.isFinite(r.gr)?+(r.gr*100).toFixed(1)+'%':'',Number.isFinite(r.e)?Math.round(r.e):'',Number.isFinite(r.asp)?Math.round(r.asp):''])];
          const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'已选型号');
          const buf=XLSX.write(wb,{type:'array',bookType:'xlsx'});
          await exportOut('xlsx',`已选_${picked.length}款型号.xlsx`,new Blob([buf],{type:XLSX_TYPE}));
        }catch(err){ toast('导出失败：'+(err?.message||err)); }
      }},'导出选中 Excel'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ navigator.clipboard?.writeText(picked.join('\n')).then(()=>toast(`已复制 ${picked.length} 个型号名（每行一个，可直接粘贴到对阵批量导入）`)).catch(()=>{}); }},'复制型号名'),
      h('button',{type:'button',class:'link muted',style:'margin-left:auto',onclick:()=>{ st.checked.clear(); draw(); }},'清空勾选'));
  };
  const cnt=h('span',{class:'cnt'}), list=h('div',{class:'table-wrap mb-list',tabindex:'0'}), card=h('aside',{class:'mcard'});
  const split=h('div',{class:'mb'+(allCols?' mb-wide':'')+(fullTable?' mb-full':'')},list,card);
  if(opt.maxH){ list.style.maxHeight=opt.maxH; card.style.maxHeight=opt.maxH; }
  const syncColBtn=()=>{
    colsBtn.textContent=allCols?'精简列':'全部列'; colsBtn.setAttribute('aria-pressed',allCols?'true':'false'); colsBtn.classList.toggle('on',allCols); split.classList.toggle('mb-wide',allCols);
    fullBtn.textContent=fullTable?'左表右卡':'全宽表'; fullBtn.setAttribute('aria-pressed',fullTable?'true':'false'); fullBtn.classList.toggle('on',fullTable); split.classList.toggle('mb-full',fullTable);
  };
  syncColBtn();
  const X=data.excluded, exTag=X?h('span',{class:'tag mb-ex',title:`已自动排除汇总型号 ${X.labels.join('、')}（占 ${fmt(X.share,'pct')}），销量照常计入合计`},`已排除汇总型号 · ${fmt(X.share,'pct')}`):null;
  root.append(h('div',{class:'mtool'},q,...(opt.tags||[]),exTag,addLuBtn,colsBtn,fullBtn,xcue,cnt),bulkBar,split);
  const VROW_H=34, VOVER=12;
  let curRows=[], curCols=[], curSpk=null, curMark=s=>esc(s), curTbody=null, lastWinKey='', scrollRaf=0;
  const nw='<span class="newtag">新</span>';
  const cell=(k,r)=>{ switch(k){
    case 'rank': return `<td>${r.rank}</td>`; case 'model': return `<td title="${esc(r.model)}">${curMark(r.model)}</td>`; case 'brand': return `<td class="l" title="${esc(r.brand)}">${curMark(r.brand)}</td>`; case 'seg': return `<td class="l" title="${esc(r.seg)}">${curMark(r.seg)}</td>`;
    case 'u': return `<td>${fmt(r.u,'int')}</td>`; case 'share': return `<td>${fmt(r.share,'pct')}</td>`; case 'gr': return `<td>${r.isNew?nw:deltaHtml(r.gr,'gr')}</td>`;
    case 'e': return `<td class="ecol" title="${esc(fmt(r.e,'eur'))}">${fmt(r.e,'eur',true)}</td>`; case 'eshare': return `<td class="ecol">${fmt(r.eshare,'pct')}</td>`; case 'egr': return `<td class="ecol">${r.isNew?nw:deltaHtml(r.egr,'gr')}</td>`;
    case 'asp': return `<td>${fmt(r.asp,'eur0')}</td>`; case 'pidx': return `<td>${Number.isFinite(r.pidx)?Math.round(r.pidx):'–'}</td>`;
    case 'spark': return `<td class="spk">${curSpk?sparkSvg(curSpk.get(r.model),44,16):''}</td>`; } return '<td></td>'; };
  const renderWindow=force=>{
    if(!curTbody) return;
    const n=curRows.length;
    const colSpan=curCols.length+2;
    if(!n){ curTbody.innerHTML=''; lastWinKey='empty'; return; }
    const vpH=list.clientHeight||620;
    const stTop=list.scrollTop||0;
    const sIdx=Math.max(0,Math.floor(stTop/VROW_H)-VOVER);
    const eIdx=Math.min(n,Math.ceil((stTop+vpH)/VROW_H)+VOVER);
    const wk=`${sIdx}:${eIdx}:${n}:${st.sel||''}`;
    if(!force&&wk===lastWinKey) return;
    lastWinKey=wk;
    const topH=sIdx*VROW_H, botH=Math.max(0,(n-eIdx)*VROW_H);
    const parts=[];
    if(topH>0) parts.push(`<tr class="npd-vspacer"><td colspan="${colSpan}" style="height:${topH}px"></td></tr>`);
    for(let i=sIdx;i<eIdx;i++){
      const r=curRows[i], on=isInLineup(r.model), ck=st.checked.has(r.model);
      parts.push(`<tr data-i="${i}" data-m="${esc(r.model)}"${r.model===st.sel?' class="sel"':''}><td class="mb-chk-td" style="text-align:center"><input type="checkbox" class="mb-chk" data-m="${esc(r.model)}"${ck?' checked':''}></td>${curCols.map(([k])=>cell(k,r)).join('')}<td class="lu-act-td"><button type="button" class="mb-lu-btn${on?' on':''}" data-lu="${esc(r.model)}" title="${on?'已加入对阵（点击移出）':'加入对阵'}">${on?'✓':'＋'}</button></td></tr>`);
    }
    if(botH>0) parts.push(`<tr class="npd-vspacer"><td colspan="${colSpan}" style="height:${botH}px"></td></tr>`);
    curTbody.innerHTML=parts.join('');
  };
  list.onscroll=()=>{
    if(scrollRaf) return;
    scrollRaf=requestAnimationFrame(()=>{ scrollRaf=0; renderWindow(false); });
  };
  const show=(r,ensureScroll)=>{
    st.sel=r?r.model:null;
    if(r&&ensureScroll!==false){
      const idx=curRows.indexOf(r);
      if(idx>=0){
        const vpH=list.clientHeight||620;
        const rowTop=idx*VROW_H, rowBot=rowTop+VROW_H;
        const hdrH=34;
        if(rowTop<list.scrollTop) list.scrollTop=Math.max(0,rowTop);
        else if(rowBot>list.scrollTop+vpH-hdrH) list.scrollTop=Math.max(0,rowBot-vpH+hdrH);
      }
    }
    renderWindow(true);
    renderModelCard(card,r,st);
  };
  const draw=()=>{
    const LCOLS=listCols(hasE,allCols);
    if(E_KEYS.includes(st.sort.k)&&hasE) st.fam='e'; else if(U_KEYS.includes(st.sort.k)) st.fam='u';
    data.rows.forEach(r=>{ r.rank=st.fam==='e'?r.rankE:r.rankU; });   // # 按当前排序的量或额排名
    const rows=filterModels(data,st); st.rows=rows; curRows=rows; curCols=LCOLS; curSpk=allCols?spkOf(st.fam):null;
    const famL=st.fam==='e'?'销售额':'销量';
    cnt.textContent=`${nf0.format(rows.length)}`+(data.rows.length!==rows.length?` / ${nf0.format(data.rows.length)}`:'');
    const toks=st.q.trim().toLowerCase().split(/\s+/).filter(Boolean).sort((a,b)=>b.length-a.length);
    curMark=s=>{ s=String(s); const t=toks.find(t=>s.toLowerCase().includes(t)); if(!t) return esc(s); const i=s.toLowerCase().indexOf(t); return esc(s.slice(0,i))+'<mark>'+esc(s.slice(i,i+t.length))+'</mark>'+esc(s.slice(i+t.length)); };
    const tipOf=(k,t)=>k==='rank'?`按${famL}排名`:k==='spark'?`近 12 月${famL}`:t||'';
    const allChecked=rows.length>0&&rows.every(r=>st.checked.has(r.model));
    const th=`<th class="mb-chk-th" style="width:26px;text-align:center"><input type="checkbox" class="mb-chk-all" title="全选/取消全部筛选型号"${allChecked?' checked':''}></th>`+LCOLS.map(([k,l,al,t])=>`<th data-k="${k}" class="${al||''}${E_KEYS.includes(k)?' ecol':''}" title="${esc(tipOf(k,t))}">${l}${st.sort.k===k?`<span class="ar">${st.sort.dir>0?'▲':'▼'}</span>`:''}</th>`).join('')+'<th class="lu-act-th" title="快速加入/移出对阵"></th>';
    list.innerHTML=`<table class="models"><thead><tr>${th}</tr></thead><tbody></tbody></table>`+(rows.length?'':'<p class="note" style="padding:18px;text-align:center">无匹配型号</p>');
    curTbody=$('tbody',list);
    list.scrollTop=0;
    const chkAll=$('.mb-chk-all',list);
    if(chkAll) chkAll.onchange=()=>{ if(chkAll.checked) rows.forEach(r=>st.checked.add(r.model)); else rows.forEach(r=>st.checked.delete(r.model)); renderWindow(true); syncBulkBar(); };
    syncBulkBar();
    list.querySelectorAll('th[data-k]').forEach(x=>x.onclick=()=>{ const k=x.dataset.k; if(k==='spark') return; if(st.sort.k===k) st.sort.dir=-st.sort.dir; else st.sort={k,dir:['model','brand','seg','rank'].includes(k)?1:-1}; draw(); });
    if(curTbody){
      curTbody.onclick=e=>{
        const cb=e.target.closest('.mb-chk');
        if(cb){
          e.stopPropagation();
          if(cb.checked) st.checked.add(cb.dataset.m); else st.checked.delete(cb.dataset.m);
          syncBulkBar();
          return;
        }
        const btn=e.target.closest('.mb-lu-btn');
        if(btn){
          e.stopPropagation();
          const m=btn.dataset.lu;
          openLineupAssignMenu(btn,m,()=>{
            renderWindow(true);
            if(st.sel===m){ const cur=curRows.find(x=>x.model===m); if(cur) renderModelCard(card,cur,st); }
          });
          return;
        }
        const tr=e.target.closest('tr[data-i]');
        if(tr) show(curRows[+tr.dataset.i],false);
      };
      curTbody.ondblclick=e=>{
        if(e.target.closest('input,button')) return;
        const tr=e.target.closest('tr[data-i]');
        if(tr&&curRows[+tr.dataset.i]&&typeof openModelDrawer==='function'){
          openModelDrawer(curRows[+tr.dataset.i].model);
        }
      };
    }
    st.refreshList=()=>renderWindow(true);
    syncTableScrollCue(list,xcue,LCOLS.length+2);
    show(rows.find(r=>r.model===st.sel)||rows[0]||null,true);
  };
  list.onkeydown=e=>{
    if(e.key!=='ArrowDown'&&e.key!=='ArrowUp') return;
    const rows=st.rows||[]; if(!rows.length) return;
    e.preventDefault();
    const curIdx=rows.findIndex(r=>r.model===st.sel);
    const nextIdx=e.key==='ArrowDown'?Math.min(rows.length-1,curIdx+1):Math.max(0,curIdx-1);
    if(nextIdx>=0&&rows[nextIdx]) show(rows[nextIdx]);
  };
  colsBtn.onclick=()=>{ allCols=!allCols; ls.set('modelAllCols',allCols); syncColBtn(); draw(); if(st.cardChart) requestAnimationFrame(()=>st.cardChart&&st.cardChart.resize()); };
  fullBtn.onclick=()=>{ fullTable=!fullTable; ls.set('modelFullTable',fullTable); syncColBtn(); syncTableScrollCue(list,xcue,listCols(hasE,allCols).length+2); if(st.cardChart) requestAnimationFrame(()=>st.cardChart&&st.cardChart.resize()); };
  q.oninput=debounce(()=>{ st.q=q.value; st.limit=100; draw(); },90);
  q.onkeydown=e=>{ if(e.key==='ArrowDown'||e.key==='ArrowUp') list.onkeydown(e); };
  draw();
  return st;
}
function renderModels(){
  const extra=MODEL_SCOPE.filter(s=>F(s.key)).map(s=>({key:s.key,type:'values',values:[s.label],scope:'num'}));
  const tags=MODEL_SCOPE.map((s,i)=>h('span',{class:'tag num'},`限定：${fieldName(s.key)} = ${s.label}`,h('button',{class:'tok-x',title:'去掉限定',onclick:()=>{ MODEL_SCOPE.splice(i,1); renderModels(); }},'×')));
  modelBrowser($('#modelPane'),extra,MB,{tags,maxH:'680px'});
  $('#modelCount').textContent=MB.rows?`(${nf0.format(MB.rows.length)})`:'';
}
const YES=v=>/^(YES|Y|SI|SÍ|1|TRUE)$/i.test(String(v).trim());
function eecTone(v){ const s=String(v||'').trim().toUpperCase(); if(/^[AB]/.test(s)) return 'good'; if(/^[CD]/.test(s)) return 'mid'; if(/^[EFG]/.test(s)) return 'low'; return ''; }
function renderModelCard(box,r,st){
  if(st.cardRO){ try{ st.cardRO.disconnect(); }catch{} st.cardRO=null; }
  if(st.cardChart){ st.cardChart.dispose(); st.cardChart=null; }
  box.innerHTML='';
  if(!r){ box.append(h('div',{class:'mcard-empty'},'选择左侧型号查看详情')); return; }
  const info=modelInfo(r.model)||{attr:{},mu:[],me:[],markets:[],activeMonths:0}, A=info.attr;
  const num=(k,u,d)=>A[k]!=null&&Number.isFinite(+A[k])?String(+(+A[k]).toFixed(d||0))+(u||''):null;
  const hasE=!!DS.cols.EUR, nw='<span class="newtag">新</span>';
  let chartFam=hasE&&(st.cardFam?st.cardFam==='e':st&&st.fam==='e')?'e':'u';
  const brandClr=typeof luBrandColor==='function'?luBrandColor(A.BRAND||r.brand):'var(--accent)';
  if(box.style&&box.style.setProperty) box.style.setProperty('--mc-brand',brandClr);

  /* 顶部 Hero：型号名与「加入对阵」同排 + 品牌色点与分类徽章 + 双排名 */
  const tagNodes=[];
  if(A.SEG) tagNodes.push(h('span',{class:'mc-tag primary'},A.SEG));
  if(A.SEGG&&A.SEGG!==A.SEG) tagNodes.push(h('span',{class:'mc-tag'},A.SEGG));
  if(A.FB) tagNodes.push(h('span',{class:'mc-tag'},A.FB==='BI'?'BI 嵌入':A.FB==='FS'?'FS 独立':A.FB));
  if(A.EEC) tagNodes.push(h('span',{class:'mc-tag eec '+eecTone(A.EEC)},'能效 '+A.EEC));
  const rankNodes=[h('div',{class:'mc-rank'+(chartFam==='u'?' on':'')},h('span',null,'量'),h('b',null,'#'+r.rankU))];
  if(hasE) rankNodes.push(h('div',{class:'mc-rank'+(chartFam==='e'?' on':'')},h('span',null,'额'),h('b',null,'#'+r.rankE)));
  const modelEl=h('div',{class:'mc-model copyable',title:'点击复制型号名',onclick:()=>{ navigator.clipboard?.writeText(r.model).then(()=>toast(`已复制 ${r.model}`)).catch(()=>{}); }},r.model);

  const luBtn=h('button',{type:'button',class:'btn sm mc-lu-btn',title:'加入或移出产品对阵'});
  const syncLuBtn=()=>{
    const hits=typeof lineupsContaining==='function'?lineupsContaining(r.model):[];
    const multi=Array.isArray(LINEUPS)&&LINEUPS.length>1;
    const on=hits.length>0;
    luBtn.classList.toggle('on',on);
    if(!multi) luBtn.textContent=on?'✓ 已在对阵':'＋ 加入对阵';
    else if(!on) luBtn.textContent='＋ 加入对阵 ▾';
    else if(hits.length===1){ const nm=hits[0].name; luBtn.textContent=`✓ ${nm.length>8?nm.slice(0,7)+'…':nm} ▾`; }
    else luBtn.textContent=`✓ ${hits.length} 个对阵 ▾`;
  };
  syncLuBtn();
  luBtn.onclick=e=>openLineupAssignMenu(e.currentTarget,r.model,()=>{ syncLuBtn(); if(st.refreshList) st.refreshList(); });
  const holoBtn=typeof openModelDrawer==='function'?h('button',{type:'button',class:'btn sm ghost',title:'打开 GfK + EPREL 全息侧抽屉',onclick:()=>openModelDrawer(r.model)},'全息 ↗'):null;

  const photoUrl=typeof luGetModelPhoto==='function'?luGetModelPhoto(r.model):null;
  const photoCnt=typeof luGetModelPhotoCount==='function'?luGetModelPhotoCount(r.model):0;
  const wfSpec=(!photoUrl&&typeof AnyDLineup!=='undefined'&&AnyDLineup.buildWireframeSpec)
    ?AnyDLineup.buildWireframeSpec({seg:A.SEG||r.seg,segg:A.SEGG||r.segg,fb:A.FB||r.fb,attr:A})
    :null;
  let mcVisual=null;
  if(photoUrl||(wfSpec&&typeof luWireframeSvgHtml==='function')){
    mcVisual=h('button',{
      type:'button',
      class:'mc-visual'+(photoUrl?' has-photo':''),
      title:photoUrl?'点击放大查看产品高清图与切换多视角':'点击上传或粘贴产品实物图（当前显示结构线框图）',
      onclick:e=>{
        e.stopPropagation();
        if(photoUrl&&typeof openModelPhotoLightbox==='function'){
          openModelPhotoLightbox({
            model:r.model,
            brand:A.BRAND||r.brand||'',
            fallbackUrl:photoUrl,
            onChanged:()=>renderModelCard(box,r,st),
          });
          return;
        }
        if(typeof openLineupCardPhotoPop==='function'){
          openLineupCardPhotoPop(
            e.currentTarget,
            {repModel:r.model,brand:A.BRAND||r.brand||'',wireframe:wfSpec,image:photoUrl},
            typeof activeLineup==='function'?activeLineup():null,
            ()=>renderModelCard(box,r,st)
          );
        }
      },
    },photoUrl
      ?h('img',{src:photoUrl,alt:r.model,class:'mc-visual-img'})
      :h('div',{class:'mc-visual-wf',html:luWireframeSvgHtml(wfSpec,1,false)}),
    photoUrl&&photoCnt>1?h('span',{class:'lu-ph-cnt-badge',title:`共 ${photoCnt} 个视角，点击查看大图与切换视角`},`${photoCnt}图`):null);
  }

  box.append(h('div',{class:'mc-hero'},
    mcVisual,
    h('div',{class:'mc-hero-main'},
      h('div',{class:'mc-title-row'},modelEl,holoBtn,luBtn),
      h('div',{class:'mc-meta-row'},
        h('span',{class:'mc-sub'},h('i',{class:'mc-bdot','aria-hidden':'true'}),[A.BRAND||r.brand,A.GROUPF||A.GROUP].filter(Boolean).join(' · ')),
        tagNodes.length?h('div',{class:'mc-tags'},tagNodes):null)),
    h('div',{class:'mc-ranks'},rankNodes)));

  /* 核心业绩双主卡（Excalidraw 手绘风线框 + 份额进度条） */
  const pillar=(title,main,shareVal,shareNum,grHtml,active)=>{
    const pct=Number.isFinite(shareNum)?Math.max(2,Math.min(100,shareNum*100*4)):0;
    return h('div',{class:'mc-pillar mc-sketch'+(active?' on':'')},
      h('div',{class:'mc-p-top'},h('span',{class:'mc-p-title'},title),h('span',{class:'mc-p-gr',html:grHtml})),
      h('div',{class:'mc-p-val'},main),
      h('div',{class:'mc-p-bar'},h('i',{style:`width:${pct.toFixed(1)}%`})),
      h('div',{class:'mc-p-meta'},h('span',null,'份额 ',h('b',null,shareVal))));
  };
  const pillars=[pillar('销量',fmt(r.u,'int')+' 台',fmt(r.share,'pct'),r.share,r.isNew?nw:deltaHtml(r.gr,'gr'),chartFam==='u')];
  if(hasE) pillars.push(pillar('销售额',fmt(r.e,'eur',true),fmt(r.eshare,'pct'),r.eshare,r.isNew?nw:deltaHtml(r.egr,'gr'),chartFam==='e'));
  const pillarsEl=h('div',{class:'mc-pillars'+(hasE?'':' single')},pillars);

  /* 价格定位条（手绘线框 + 可视化 PI 居中刻度尺） */
  let priceEl=null;
  if(hasE){
    const piRound=Number.isFinite(r.pidx)?Math.round(r.pidx):null;
    const piDelta=piRound==null?null:piRound-100;
    const piCls=piDelta==null?'':piDelta>3?' hi':piDelta<-3?' lo':'';
    const piPos=piRound==null?50:Math.max(4,Math.min(96,50+(piRound-100)*0.65));
    const volNum=A.VOL!=null&&Number.isFinite(+A.VOL)&&+A.VOL>0?+A.VOL:null;
    const ppl=volNum&&Number.isFinite(r.asp)?`€${(r.asp/volNum).toFixed(2)}/L`:null;
    priceEl=h('div',{class:'mc-price-strip mc-sketch'},
      h('div',{class:'mc-ps-item'},h('span',null,'均价'),h('b',null,fmt(r.asp,'eur0'))),
      h('div',{class:'mc-ps-item mc-ps-pi',title:PIDX_TIP},
        h('span',null,'型号 PI'),
        h('div',{class:'mc-pi-row'},
          h('b',null,piRound==null?'–':String(piRound)),
          piDelta!=null?h('em',{class:'mc-pi-hint'+piCls},piDelta>0?`+${piDelta}%`:`${piDelta}%`):null),
        piRound!=null?h('div',{class:'mc-pi-gauge'},h('i',{class:'mc-pi-mid'}),h('i',{class:'mc-pi-dot'+piCls,style:`left:${piPos.toFixed(1)}%`})):null),
      ...(ppl?[h('div',{class:'mc-ps-item'},h('span',null,'每升单价'),h('b',null,ppl))]:[]));
  }

  /* 产品规格与配置（紧凑规整三层结构：核心硬指标格 → 清晰键值行 → 配置亮点条） */
  const clean=v=>v!=null&&String(v).trim()&&!/^(N\.?A\.?|UNKNOWN|NOT APPLICABLE)$/i.test(String(v).trim())?String(v).trim():null;
  const toMm=k=>{ const v=+A[k]; return A[k]!=null&&Number.isFinite(v)&&v>0?Math.round(v<300?v*10:v):null; };
  const wMm=toMm('WIDTH'), dMm=toMm('DEPTH'), hMm=toMm('HEIGHT');
  const dimsLabel=wMm&&dMm&&hMm?'宽×深×高 (mm)':wMm&&hMm?'宽×高 (mm)':'宽度 (mm)';
  const dimsMain=wMm&&dMm&&hMm?`${wMm}×${dMm}×${hMm}`:(wMm&&hMm?`${wMm}×${hMm}`:wMm?String(wMm):null);
  const vFrig=A.VOLFRIG!=null&&Number.isFinite(+A.VOLFRIG)&&+A.VOLFRIG>0?Math.round(+A.VOLFRIG):0;
  const vFrz=A.VOLFRZ!=null&&Number.isFinite(+A.VOLFRZ)&&+A.VOLFRZ>0?Math.round(+A.VOLFRZ):0;
  const vSplit=vFrig&&vFrz?Math.round(vFrig/(vFrig+vFrz)*100):0;
  const volSub=vFrig||vFrz?[vFrig?`冷${vFrig}`:null,vFrz?`冻${vFrz}`:null].filter(Boolean).join(' / '):null;

  const coreSpecs=[
    dimsMain?{k:dimsLabel,v:dimsMain}:null,
    num('VOL',' L')?{k:'总容积',v:num('VOL',' L'),s:volSub,split:vSplit}:null,
    clean(A.EEC)||num('KWH',' kWh')?{k:'能效 / 耗电',v:clean(A.EEC)?`${clean(A.EEC)} 级`:num('KWH',' kWh'),s:clean(A.EEC)?num('KWH',' kWh/年'):null,tone:clean(A.EEC)?'eec-'+eecTone(A.EEC):''}:null,
    num('NOISEDB',' dB')?{k:'噪音',v:num('NOISEDB',' dB'),s:clean(A.NOISECLS)?`${clean(A.NOISECLS)} 级`:null}:null,
  ].filter(Boolean);

  const structParts=[clean(A.DOORS)?clean(A.DOORS)+'门':null,clean(A.FREEZPOS),clean(A.DRAWERS)&&clean(A.DRAWERS)!=='0'?clean(A.DRAWERS)+'抽屉':null,clean(A.MOUNT)].filter(Boolean);
  const appParts=[clean(A.COLOR),clean(A.FRONT),clean(A.MATERIAL)].filter((v,i,a)=>v&&a.indexOf(v)===i);
  const launchTxt=[clean(A.FIRST),info.activeMonths?`售 ${info.activeMonths} 月`:null].filter(Boolean).join(' · ');
  const kvRows=[
    structParts.length?{k:'结构',v:structParts.join(' · ')}:null,
    appParts.length?{k:'外观',v:appParts.join(' · ')}:null,
    launchTxt?{k:'上市',v:launchTxt}:null,
  ].filter(Boolean);

  const feats=[['NOFROST','无霜'],['INVERTER','变频'],['ZERO','0°保鲜'],['DISPLAY','显示屏'],['ICE','制冰'],['WATER','饮水'],['SMART','智能'],['DID','门中门']]
    .filter(([k])=>A[k]!=null)
    .sort((a,b)=>(YES(A[b[0]])?1:0)-(YES(A[a[0]])?1:0));

  let specEl=null;
  if(coreSpecs.length||kvRows.length||info.markets.length||feats.length){
    const sheet=h('div',{class:'mc-spec-sheet mc-sketch'});
    if(coreSpecs.length){
      const grid=h('div',{class:'mc-core-grid',style:`--mc-cols:${Math.min(4,coreSpecs.length)}`});
      coreSpecs.forEach(t=>grid.append(h('div',{class:'mc-core-cell'+(t.tone?' '+t.tone:'')},
        h('span',{class:'mc-sk'},t.k),
        h('b',{class:'mc-sv'},t.v),
        t.split?h('div',{class:'mc-vbar',title:`冷藏 ${t.split}% / 冷冻 ${100-t.split}%`},h('i',{style:`width:${t.split}%`})):null,
        t.s?h('em',{class:'mc-ss'},t.s):null)));
      sheet.append(grid);
    }
    if(kvRows.length||info.markets.length){
      const kvs=h('div',{class:'mc-kv-list'});
      kvRows.forEach(kv=>kvs.append(h('div',{class:'mc-kv'},h('span',{class:'mc-kv-k'},kv.k),h('span',{class:'mc-kv-v',title:kv.v},kv.v))));
      if(info.markets.length){
        kvs.append(h('div',{class:'mc-kv mc-kv-full'},
          h('span',{class:'mc-kv-k'},'市场'),
          h('span',{class:'mc-kv-mkts'},...info.markets.map(m=>h('span',{class:'mc-mkt-pill'},m)))));
      }
      sheet.append(kvs);
    }
    if(feats.length){
      sheet.append(h('div',{class:'mc-feats'},feats.map(([k,l])=>h('span',{class:'mc-feat'+(YES(A[k])?' on':''),title:`${l}：${A[k]}`},(YES(A[k])?'✓ ':'– ')+l))));
    }
    specEl=h('div',{class:'mc-section'},sheet);
  }

  /* 卡片月度走势图（复用实例 + 200ms 丝滑过渡） */
  const ch=h('div',{class:'mc-chart'});
  const drawCardChart=()=>{
    if(!window.echarts||!info.mu.length) return;
    const T=tokens(), [lo,hi]=resolvePeriod(st.period||STATE.period);
    let f=0; while(f<info.mu.length&&!(info.mu[f]>0)) f++; const from=Math.max(0,Math.min(f,lo));
    const idx=[]; for(let m=from;m<info.mu.length;m++) idx.push(m);
    const alive=st.cardChart&&!(st.cardChart.isDisposed&&st.cardChart.isDisposed())&&st.cardChart.getDom&&st.cardChart.getDom()===ch;
    const ec=alive?st.cardChart:echarts.init(ch,null,{renderer:'canvas'});
    if(!alive&&st.cardChart){ try{ st.cardChart.dispose(); }catch{} }
    st.cardChart=ec;
    ec.setOption({animation:true,animationDuration:200,animationDurationUpdate:180,animationEasing:'cubicOut',
      grid:{left:6,right:6,top:10,bottom:4,containLabel:true},
      tooltip:{trigger:'axis',confine:true,backgroundColor:T.surface,borderColor:T.border,textStyle:{color:T.ink,fontSize:12},
        formatter:ps=>{ const m=idx[ps[0].dataIndex]; return `<b>${ymText(ymOfA(DS.baseA+m))}</b><br>销量 ${fmt(info.mu[m],'int')}${hasE?`<br>销售额 ${fmt(info.me[m],'eur')}`:''}<br>均价 ${fmt(info.mu[m]>0?info.me[m]/info.mu[m]:NaN,'eur0')}`; }},
      xAxis:{type:'category',data:idx.map(m=>ymText(ymOfA(DS.baseA+m))),axisLabel:{color:T.muted,fontSize:10},axisLine:{lineStyle:{color:T.axis}},axisTick:{show:false}},
      yAxis:[{type:'value',axisLabel:{color:T.muted,fontSize:10,formatter:v=>compact(v)},splitLine:{lineStyle:{color:T.grid}}},{type:'value',show:false,scale:true}],
      series:[{type:'bar',data:idx.map(m=>({value:chartFam==='e'?Math.round(info.me[m]):info.mu[m],itemStyle:{color:m>=lo&&m<=hi?T.s[0]:T.seqLo,borderRadius:[3,3,0,0]}})),barCategoryGap:'28%'},
        {type:'line',yAxisIndex:1,data:idx.map(m=>info.mu[m]>0?Math.round(info.me[m]/info.mu[m]):null),symbol:'circle',symbolSize:4,showSymbol:false,lineStyle:{color:T.s[1],width:2},itemStyle:{color:T.s[1]},connectNulls:false}]},true);
  };
  const chSw=hasE?h('div',{class:'mc-ch-sw'},
    h('button',{type:'button',class:chartFam==='u'?'on':'',onclick:e=>{ chartFam='u'; st.cardFam='u'; $$('button',chSw).forEach(b=>b.classList.remove('on')); e.currentTarget.classList.add('on'); drawCardChart(); }},'销量'),
    h('button',{type:'button',class:chartFam==='e'?'on':'',onclick:e=>{ chartFam='e'; st.cardFam='e'; $$('button',chSw).forEach(b=>b.classList.remove('on')); e.currentTarget.classList.add('on'); drawCardChart(); }},'销额')):null;
  const chartEl=h('div',{class:'mc-chart-box mc-sketch'},
    h('div',{class:'mc-chart-hd'},
      h('span',{class:'mc-cap'},'月度走势'),
      chSw,
      h('span',{class:'mc-legend'},h('i',{class:'mc-dot bar'}),'期间',h('i',{class:'mc-dot line'}),'均价')),
    ch);

  /* 底部快捷分析操作栏（加入对阵已上移到顶部型号名行） */
  const act=(t,fn,primary)=>h('button',{class:'btn sm'+(primary?' primary':''),onclick:()=>{ if(st.inModal) closeModal(); fn(); schedule(); }},t);
  const actsEl=h('div',{class:'mc-acts'},
    act('设为关注',()=>addValueFilter('MODEL',r.model,false,'num'),true),
    act('只看此型号',()=>addValueFilter('MODEL',r.model,false,'both')),
    act('月度走势',()=>{ addValueFilter('MODEL',r.model,false,'both'); STATE.x='T_M'; STATE.s=null; STATE.show='value'; STATE.compare='none'; }));

  if(st.wide){
    /* 宽弹窗两栏排布：左栏=商业表现与走势（业绩+价格+月度走势），右栏=产品档案与动作（规格+配置+快捷操作） */
    box.classList.add('mc-wide');
    box.append(h('div',{class:'mc-body-2col'},
      h('div',{class:'mc-col mc-col-perf'},...[pillarsEl,priceEl,chartEl].filter(Boolean)),
      h('div',{class:'mc-col mc-col-spec'},...[specEl,actsEl].filter(Boolean))));
  }else{
    box.classList.remove('mc-wide');
    box.append(...[pillarsEl,priceEl,specEl,chartEl,actsEl].filter(Boolean));
  }

  drawCardChart();
  if(window.echarts&&info.mu.length&&typeof ResizeObserver!=='undefined'){
    const ro=new ResizeObserver(()=>{ if(st.cardChart&&!st.cardChart.isDisposed()) st.cardChart.resize(); });
    ro.observe(ch); st.cardRO=ro;
  }
}
/* 3.7.0：给智小能 / 报告的型号行。「份额」= 销量份额（保留旧键）；有销售额时加销售额、销额份额、销额同比；排名依据 = 销量 / 销售额 */
function modelRow(r,mr){ const p=(v,d)=>Number.isFinite(v)?+(v*100).toFixed(d):null, o={排名:r.rank,排名依据:mr&&mr.measure==='eur'?'销售额':'销量',型号:r.model,品牌:r.brand,集团:r.group,分类:r.seg,销量:Math.round(r.u),份额:p(r.share,2),销量同比:r.isNew?'新':p(r.gr,1)};
  o.销量排名=r.rankU;   // 3.8.0：两个排名都给，加型号价格指数
  if(mr&&mr.hasE) Object.assign(o,{销额排名:r.rankE,销售额:Number.isFinite(r.e)?Math.round(r.e):null,销额份额:p(r.eshare,2),销额同比:r.isNew?'新':p(r.egr,1)});
  o.均价=Number.isFinite(r.asp)?Math.round(r.asp):null; if(mr&&mr.hasE) o['型号 PI']=Number.isFinite(r.pidx)?Math.round(r.pidx):null; return o; }
function modelMatrix(){
  const rows=MB.rows||[];
  const pc=(v,d)=>Number.isFinite(v)?(v*100).toFixed(d)+'%':'';   /* 3.8.0：销量排名、销额排名两列；末尾加型号价格指数 */
  return [['销量排名','销额排名','型号','品牌','集团','分类','宽×高 cm','总容积 L','能效','上市','销量','销量份额','销量同比','销售额','销额份额','销额同比','均价','型号 PI'],...rows.map(r=>[r.rankU,r.rankE==null?'':r.rankE,r.model,r.brand,r.group,r.seg,`${r.width}×${r.height}`,r.vol,r.eec,r.launch,Math.round(r.u),pc(r.share,2),r.isNew?'新':pc(r.gr,1),Number.isFinite(r.e)?Math.round(r.e):'',pc(r.eshare,2),r.isNew?'新':pc(r.egr,1),Number.isFinite(r.asp)?Math.round(r.asp):'',Number.isFinite(r.pidx)?Math.round(r.pidx):''])];
}

/* ============================== 右侧：统计范围 / 关注对象 ============================== */
let LAST_PANE_SIG='';
function renderPane(force){
  const pane=$('#pane'); if(!pane) return;
  const sig=[DS&&DS.n,CUR_MKT,STATE&&JSON.stringify(STATE.period),STATE&&JSON.stringify(STATE.filters),EXP&&[...EXP].join(','),LIB&&LIB.items.length,LIB&&LIB.folders.length,ACTIVE_ITEM,lastKpi?lastKpi.du+','+lastKpi.u:'',RULESET&&RULESET.id].join('|');
  if(!force&&pane.childElementCount&&sig===LAST_PANE_SIG) return;
  LAST_PANE_SIG=sig;
  const st=pane.scrollTop;
  $$('.vlist',pane).forEach(l=>{ if(l.dataset.id) LIST_SCROLL[l.dataset.id]=l.scrollTop; });
  pane.innerHTML='';
  const k=lastKpi;
  pane.append(presetsCard());
  // 统计范围
  const den=h('section',{class:'zone den'});
  den.append(h('div',{class:'zh',title:TIPS.den},h('span',{class:'ic'},'◯'),h('b',null,'统计范围'),h('small',null,'分母'),h('span',{class:'sp'}),
    k?h('small',{title:'统计范围销量'},fmt(k.du,'int',true)+' 台'):null));
  const C=mktCol();
  if(C){
    const ch=h('div',{class:'chips'});
    const mk=[['ALL',C.labels.length>1?'全部市场':C.labels[0]],...(C.labels.length>1?C.labels.slice().sort(natCmp).map(l=>[l,l]):[])];
    mk.forEach(([v,l])=>ch.append(h('button',{class:'chipb'+(CUR_MKT===v?' on':''),onclick:()=>setMarket(v)},l)));
    den.append(h('div',{class:'frow'},h('div',{class:'flabel'},'市场'),ch));
  }
  den.append(periodBox());
  STATE.filters.filter(f=>f.scope!=='num').forEach(f=>den.append(fcard(f)));
  den.append(h('button',{class:'addf',onclick:e=>pickField(e.currentTarget,{title:'添加统计范围条件',exclude:STATE.filters.filter(f=>f.scope!=='num').map(f=>f.key),onPick:key=>addFilterField(key,'both')})},'＋ 添加条件'));
  // 关注对象
  const num=h('section',{class:'zone num'});
  const hasNum=activeOf('num').length>0;
  num.append(h('div',{class:'zh',title:TIPS.num},h('span',{class:'ic'},'◎'),h('b',null,'关注对象'),h('small',null,'分子'),h('span',{class:'sp'}),
    k&&hasNum?h('small',{title:'关注对象销量 · 份额'},`${fmt(k.u,'int',true)} 台 · ${fmt(k.dshU,'pct')}`):null));
  STATE.filters.filter(f=>f.scope==='num').forEach(f=>num.append(fcard(f)));
  num.append(h('button',{class:'addf',onclick:e=>pickField(e.currentTarget,{title:'添加关注对象',exclude:STATE.filters.filter(f=>f.scope==='num').map(f=>f.key),onPick:key=>addFilterField(key,'num')})},'＋ 添加关注对象'));
  for(const [z,scope] of [[den,'both'],[num,'num']]){
    z.dataset.scope=scope;
    dropTarget(z,d=>d.kind==='field'||(d.kind==='filter'),d=>{
      if(d.kind==='field') addFilterField(d.key,scope);
      else { const f=STATE.filters.find(x=>x.id===d.key); if(f&&f.scope!==scope){ f.scope=scope; schedule(); } }
    });
  }
  pane.append(den,num);
  pane.scrollTop=st;
}
function setMarket(v){
  CUR_MKT=v||'ALL'; ls.set('market',CUR_MKT); RANKS.clear(); schedule();
  if(typeof markTabsDirty==='function') markTabsDirty(['board','report','lineup','overview','npd','plan']);
  if(!$('#board').hidden){ if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY.board=false; renderBoard(); }
  if(!$('#lineupView').hidden){ if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY.lineup=false; renderLineupTab(); }
  if(!$('#overviewView').hidden){ if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY.overview=false; renderOverviewTab(); }
  if($('#npdView')&&!$('#npdView').hidden){ if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY.npd=false; if(typeof renderNpdTab==='function') renderNpdTab(); }
  if($('#planView')&&!$('#planView').hidden){ if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY.plan=false; if(typeof renderPlanTab==='function') renderPlanTab(); }
}
function addFilterField(key,scope){
  const f=F(key); if(!f) return;
  const ex=STATE.filters.find(x=>x.key===key&&x.scope===scope);
  if(ex){ EXP.clear(); EXP.add(ex.id); schedule(); return; }
  const nf=f.kind==='num'?{id:uid(),key,type:'range',min:null,max:null,scope}:{id:uid(),key,type:'values',values:[],exclude:false,scope};
  STATE.filters.push(nf); if(nf.type==='values'){ EXP.clear(); EXP.add(nf.id); } schedule();
}
const PERIOD_PRESETS=[['all','全部'],['mat','近12月'],['ytd','今年'],['lastyear','去年全年'],['l3m','近3月'],['lm','最近1月']];
function periodBox(){
  const L=lastIdx(), [lo,hi]=resolvePeriod(STATE.period);
  // 每月销量（当前市场 + 统计范围条件，不含期间），画在滑条上方
  const n=DS.n, mi=DS.mIdx, U=col('UNITS').vals, hist=new Float64Array(DS.span), {fb}=filterSpecs(STATE,0), MKC=mktCol()?mktCol().codes:null, MK=mktCode();
  outer: for(let i=0;i<n;i++){ if(MK>=0&&MKC[i]!==MK) continue; for(const f of fb) if(!pass(f,i)) continue outer; const u=U[i]; if(u>0) hist[mi[i]]+=u; }
  const lab=i=>ymText(ymOfA(DS.baseA+i));
  const rs=rangeSlider({lo:0,hi:L,step:1,min:lo,max:hi,hist,discrete:true,fmtV:lab,
    onInput:(a,b)=>{ STATE.period={k:'custom',from:ymOfA(DS.baseA+a),to:ymOfA(DS.baseA+b)}; schedule(); }});
  return h('div',{class:'frow'},h('div',{class:'flabel'},'期间',h('span',{class:'sp'}),h('span',{class:'note',style:'margin:0'},`${hi-lo+1} 个月`)),rs);
}
function fcard(f){
  const fd=F(f.key), open=f.type==='range'||EXP.has(f.id);
  const card=h('div',{class:'fcard',draggable:'true'});
  card.ondragstart=e=>{ if(e.target.closest('.rs,.vlist,input')){ e.preventDefault(); return; } dragData={kind:'filter',key:f.id}; e.dataTransfer.setData('text/plain',fd.l); };
  card.ondragend=()=>{ dragData=null; };
  let sum;
  if(f.type==='range') sum=h('span',{class:'fs'+(filterActive(f)?'':' off')},rangeText(f));
  else if(!f.values.length) sum=h('span',{class:'fs off'},'未选择 · 不生效');
  else sum=h('span',{class:'fs',title:f.values.join('、')},f.exclude?h('span',{class:'ex'},'排除 '):null,f.values.length>3?f.values.slice(0,3).join('、')+` 等${f.values.length}项`:f.values.join('、'));
  const other=f.scope==='num'?'统计范围':'关注对象';
  const head=h('div',{class:'fh',title:f.type==='values'?(open?'收起':'展开选择'):''},
    h('span',{class:'fn'},fd.sl),sum,
    h('button',{class:'ib',title:`移到「${other}」`,onclick:e=>{ e.stopPropagation(); f.scope=f.scope==='num'?'both':'num'; schedule(); }},'⇅'),
    h('button',{class:'ib',title:'删除条件',onclick:e=>{ e.stopPropagation(); STATE.filters=STATE.filters.filter(x=>x!==f); EXP.delete(f.id); schedule(); }},'×'));
  if(f.type==='values') head.onclick=()=>{ const was=EXP.has(f.id); EXP.clear(); if(!was) EXP.add(f.id); renderPane(); };
  card.append(head);
  if(open){ const body=h('div',{class:'fb'}); f.type==='range'?rangeBody(f,body):valueBody(f,body); card.append(body); }
  return card;
}
function rangeBody(f,body){
  const fd=F(f.key), u=UNITS_OF[f.key]||'', NB=36;
  const {h:hist,dm}=histogram(STATE,f.key,NB);
  const fv=v=>fd.pct?String(+(v*100).toPrecision(12))+'%':(u==='€'?'€':'')+String(v)+(u&&u!=='€'?' '+u:'');
  body.append(h('div',{class:'range-domain'},dm.count?`全数据范围：${fv(dm.lo)} – ${fv(dm.hi)}`:'该字段没有有效数值，无法设置范围'));
  if(dm.count&&dm.missing)body.append(h('div',{class:'range-domain'},`另有 ${nf0.format(dm.missing)} 条缺失或无效值；全部数据保留，数值区间不包含。`));
  if(!dm.count){if(f.min!=null||f.max!=null)body.append(h('p',{class:'range-error'},'已保存的范围仍保留；当前数据无有效数值。'));return;}
  body.append(rangeSlider({lo:dm.lo,hi:dm.hi,step:dm.step,min:f.min,max:f.max,hist,fmtV:fv,unit:fd.pct?'%':u,scale:fd.pct?100:1,key:f.key,
    onInput:(a,b)=>{ const g=STATE.filters.find(x=>x.id===f.id); if(g){ g.min=a; g.max=b; } schedule(); }}));
  body.append(h('button',{class:'btn sm',onclick:()=>openBinEditor(f.key)},'图表分段设置…'));
}
function valueBody(f,body){
  const {d,cnt,tot}=valueShares(STATE,f.key), sel=new Set(f.values);
  let codes=[...cnt.keys()].filter(c=>cnt[c]>0||sel.has(String(d.labels[c])));
  codes.sort(d.ord?(a,b)=>d.rank[a]-d.rank[b]:(a,b)=>cnt[b]-cnt[a]);
  const mx=Math.max(1e-9,...codes.map(c=>cnt[c]));
  const q=h('input',{class:'inp',placeholder:'搜索',value:VQ[f.id]||''});
  const seg=h('div',{class:'mini-seg',title:'包含 = 只要选中的；排除 = 去掉选中的'});
  [[false,'包含'],[true,'排除']].forEach(([v,l])=>seg.append(h('button',{class:f.exclude===v?'on':'',onclick:()=>{ f.exclude=v; schedule(); }},l)));
  const list=h('div',{class:'vlist'}); list.dataset.id=f.id;
  const toggle=lab=>{ const i=f.values.indexOf(lab); i<0?f.values.push(lab):f.values.splice(i,1); schedule(); };
  let visible=[];
  const draw=()=>{
    list.innerHTML=''; const s=q.value.trim().toLowerCase(); visible=codes.filter(c=>!s||String(d.labels[c]).toLowerCase().includes(s));
    visible.slice(0,200).forEach(c=>{ const lab=String(d.labels[c]);
      const cb=h('input',{type:'checkbox'}); cb.checked=sel.has(lab);
      const row=h('label',{class:'vrow'},cb,h('span',{class:'bar',style:`width:${(cnt[c]/mx*100).toFixed(1)}%`}),h('span',{class:'l',title:lab},lab),h('span',{class:'c'},tot>0?fmt(cnt[c]/tot,'pct'):''));
      cb.onchange=()=>toggle(lab); list.append(row); });
    if(visible.length>200) list.append(h('div',{class:'vmore'},`另有 ${visible.length-200} 项，请搜索`));
    if(!visible.length) list.append(h('div',{class:'vmore'},'没有匹配项'));
  };
  q.oninput=()=>{ VQ[f.id]=q.value; draw(); };
  draw();
  const acts=h('div',{class:'vacts'},
    h('button',{class:'link',onclick:()=>{ visible.forEach(c=>{ const l=String(d.labels[c]); if(!f.values.includes(l)) f.values.push(l); }); schedule(); }},'全选可见'),
    h('button',{class:'link muted',onclick:()=>{ f.values=[]; schedule(); }},'清空'),
    h('span',{class:'note',style:'margin:0 0 0 auto'},'右侧 % = 在统计范围内的销量占比'));
  body.append(h('div',{class:'vtool'},q,seg),list,acts);
  requestAnimationFrame(()=>{ if(LIST_SCROLL[f.id]) list.scrollTop=LIST_SCROLL[f.id]; });
}

/* 连续数值以真实极值为边界；月份仍使用离散索引。null 端点随数据更新，显式端点固定。 */
function rangeSlider(o){
  const {lo,hi,step,hist,discrete}=o, span=hi-lo||1,scale=o.scale||1;
  const clampV=v=>Math.max(lo,Math.min(hi,v));
  const snap=v=>{if(v<=lo)return lo;if(v>=hi)return hi;const s=step||1;return clampV(+(Math.round(v/s)*s).toPrecision(12));};
  let rawA=o.min??null,rawB=o.max??null,a=rawA==null?lo:clampV(+rawA),b=rawB==null?hi:clampV(+rawB);
  const el=h('div',{class:'rs'});let bars=[];
  if(hist&&hist.length){
    const NB=hist.length,mx=Math.max(1e-9,...hist),W=100/NB;
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 100 30');svg.setAttribute('preserveAspectRatio','none');
    for(let i=0;i<NB;i++){const r=document.createElementNS('http://www.w3.org/2000/svg','rect'),bh=hist[i]>0?Math.max(1.2,hist[i]/mx*28):0;r.setAttribute('x',(i*W+W*.12).toFixed(3));r.setAttribute('width',(W*.76).toFixed(3));r.setAttribute('y',(30-bh).toFixed(3));r.setAttribute('height',bh.toFixed(3));r.setAttribute('rx','.6');svg.append(r);bars.push(r);}
    const wrap=h('div',{style:'margin:0 7px'});wrap.append(svg);el.append(wrap);
  }
  const rail=h('div',{class:'rail'}),sel=h('div',{class:'sel'});
  const t1=h('div',{class:'th',tabindex:lo===hi?'-1':'0',role:'slider','aria-label':'下限'}),t2=h('div',{class:'th',tabindex:lo===hi?'-1':'0',role:'slider','aria-label':'上限'});
  const track=h('div',{class:'track'},rail,sel,t1,t2);el.append(track);
  const pos=v=>(v-lo)/span*100;
  const out=()=>discrete?[Math.round(a),Math.round(b)]:[rawA,rawB];
  let ia,ib,va,vb,mode,error;
  function showError(message){if(!error)return;error.textContent=message;error.hidden=!message;for(const input of [ia,ib]){input.setCustomValidity(message);input.setAttribute('aria-invalid',String(!!message));}}
  function emit(which){
    if(!discrete){const x=which===1?a:rawA,y=which===2?b:rawB,msg=numericRangeError(o.key,x,y);if(msg){showError(msg);return;}rawA=x;rawB=y;showError('');}
    paint();o.onInput(...out());
  }
  if(discrete){
    const mk=()=>{const s=h('select',{class:'v vsel',title:'点开选择月份'});for(let i=lo;i<=hi;i++)s.append(h('option',{value:i},o.fmtV(i)));return s;};va=mk();vb=mk();
    const onSel=()=>{a=+va.value;b=+vb.value;if(a>b){const t=a;a=b;b=t;}paint();o.onInput(Math.round(a),Math.round(b));};va.onchange=vb.onchange=onSel;
    el.append(h('div',{class:'io'},va,h('span',null,'至'),vb));
  }else{
    const attrs={type:'number',inputmode:'decimal',min:lo*scale,max:hi*scale,step:AnyDBinning.isDimension(o.key)?'.1':'any'};
    ia=h('input',{...attrs,'aria-label':'范围下限'});ib=h('input',{...attrs,'aria-label':'范围上限'});
    error=h('p',{class:'range-error',role:'alert',hidden:true});mode=h('span',{class:'range-mode'});
    el.append(h('div',{class:'io'},ia,h('span',null,'–'),ib,o.unit?h('span',null,o.unit):null),error,
      h('div',{class:'range-actions'},mode,h('button',{class:'link',onclick:()=>{rawA=null;rawB=null;a=lo;b=hi;showError('');paint();o.onInput(null,null);}},'恢复全部范围'),
        h('button',{class:'link',onclick:()=>{const msg=numericRangeError(o.key,rawA,rawB);if(msg){showError(msg);return;}rawA=a;rawB=b;showError('');paint();o.onInput(rawA,rawB);}},'固定当前区间')));
    ia.oninput=()=>{ia.dataset.edited='true';};ib.oninput=()=>{ib.dataset.edited='true';};
    const onTxt=()=>{
      if(!ia.value.trim()||!ib.value.trim()){showError('请填写上下限；使用「恢复全部范围」恢复默认。');return;}
      const read=input=>{const v=Number(input.value);return v===lo*scale?lo:v===hi*scale?hi:v/scale;};
      const x=ia.dataset.edited?read(ia):rawA,y=ib.dataset.edited?read(ib):rawB,msg=numericRangeError(o.key,x,y);
      if(msg){showError(msg);return;}
      rawA=x;rawB=y;a=x==null?lo:+x;b=y==null?hi:+y;delete ia.dataset.edited;delete ib.dataset.edited;showError('');paint();o.onInput(rawA,rawB);
    };
    ia.onchange=ib.onchange=onTxt;ia.onkeydown=ib.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();onTxt();}};
  }
  function paint(){
    t1.style.left=pos(a)+'%';t2.style.left=pos(b)+'%';sel.style.left=pos(a)+'%';sel.style.width=Math.max(0,pos(b)-pos(a))+'%';
    for(const [th,v] of [[t1,a],[t2,b]]){th.setAttribute('aria-valuemin',lo);th.setAttribute('aria-valuemax',hi);th.setAttribute('aria-valuenow',v);th.setAttribute('aria-valuetext',o.fmtV(v));th.setAttribute('aria-disabled',String(lo===hi));}
    if(bars.length){const NB=bars.length;bars.forEach((r,i)=>{const c=lo+(i+.5)*span/NB,inside=c>=a-1e-9&&c<=b+1e-9;r.setAttribute('fill',inside?'var(--accent)':'var(--surface-3)');r.setAttribute('fill-opacity',inside?'.55':'1');});}
    if(discrete){va.value=String(Math.round(a));vb.value=String(Math.round(b));}
    else{if(document.activeElement!==ia)ia.value=String((rawA??lo)*scale);if(document.activeElement!==ib)ib.value=String((rawB??hi)*scale);mode.textContent=rawA==null&&rawB==null?'全部数据 · 自动跟随':rawA!=null&&rawB!=null?'固定区间':rawA==null?'下限随数据 · 上限固定':'下限固定 · 上限随数据';}
  }
  const valAt=x=>{const r=track.getBoundingClientRect();return snap(lo+(x-r.left)/r.width*span);};
  const drag=(th,which)=>{
    th.onpointerdown=e=>{if(lo===hi)return;e.preventDefault();th.setPointerCapture(e.pointerId);PANE_LOCK=true;
      th.onpointermove=ev=>{const v=valAt(ev.clientX);if(which===1)a=Math.min(v,b);else b=Math.max(v,a);emit(which);};
      th.onpointerup=th.onpointercancel=()=>{th.onpointermove=null;th.onpointerup=null;PANE_LOCK=false;schedule();};};
    th.onkeydown=e=>{if(lo===hi)return;const s=(step||1)*(e.shiftKey?10:1);let d=0;if(e.key==='ArrowLeft'||e.key==='ArrowDown')d=-s;else if(e.key==='ArrowRight'||e.key==='ArrowUp')d=s;else return;e.preventDefault();if(which===1)a=Math.min(snap(a+d),b);else b=Math.max(snap(b+d),a);emit(which);};
  };
  drag(t1,1);drag(t2,2);
  rail.onpointerdown=sel.onpointerdown=e=>{if(lo===hi)return;const v=valAt(e.clientX),which=Math.abs(v-a)<=Math.abs(v-b)?1:2;if(which===1)a=Math.min(v,b);else b=Math.max(v,a);emit(which);};
  paint();if(!discrete){const msg=numericRangeError(o.key,rawA,rawB);if(msg)showError('已保存区间超出当前数据范围，原条件已保留。'+msg+'；可修改或恢复全部范围。');}
  return el;
}

/* ============================== 弹层 / 提示 ============================== */
let POP_ANCHOR=null;
function openPop(anchor,cls){ const p=$('#pop'); p.className='pop'+(cls?' '+cls:''); p.innerHTML=''; p.hidden=false; POP_ANCHOR=anchor&&anchor.nodeType?anchor:null; return p; }
function closePop(){ const p=$('#pop'); p.hidden=true; p.innerHTML=''; p.className='pop'; POP_ANCHOR=null; }
function placePop(p,anchor){
  p.hidden=false;
  const z=(typeof getAppZoomFactor==='function'&&getAppZoomFactor())||1;
  const r=anchor.getBoundingClientRect?anchor.getBoundingClientRect():{left:anchor.x,top:anchor.y,bottom:anchor.y,width:0};
  const vw=innerWidth/z, vh=innerHeight/z;
  const w=p.offsetWidth, ht=p.offsetHeight;
  let x=(r.left||0)/z, y=(r.bottom||0)/z+6;
  if(x+w>vw-12) x=vw-w-12; if(x<12) x=12;
  if(y+ht>vh-12) y=Math.max(12,((r.top!=null?r.top:r.bottom)||0)/z-ht-6);
  p.style.left=x+'px'; p.style.top=y+'px';
}
function showTip(el){
  const t=$('#tip'); t.textContent=el.dataset.tip; t.style.whiteSpace='pre-line'; t.hidden=false;
  const z=(typeof getAppZoomFactor==='function'&&getAppZoomFactor())||1;
  const r=el.getBoundingClientRect();
  const vw=innerWidth/z, vh=innerHeight/z;
  const w=t.offsetWidth, ht=t.offsetHeight;
  let x=(r.left+(r.width||0)/2)/z-w/2, y=r.bottom/z+8;
  if(x+w>vw-8) x=vw-w-8; if(x<8) x=8;
  if(y+ht>vh-8) y=r.top/z-ht-8;
  t.style.left=x+'px'; t.style.top=y+'px';
}
const hideTip=()=>{ $('#tip').hidden=true; };
/* ===== END 03-table-filter.js ===== */
