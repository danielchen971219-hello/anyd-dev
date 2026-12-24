/* ===== BEGIN 06-bridge-actions.js ===== */
/* AnyD 应用模块 · 06-bridge-actions.js — 设置码编解码、结构化事实、智小能联动指令清单（ACTIONS）与多维分析模板 */
/* ============================== 设置码 + 自动化接口（智小能技能 / 脚本调用，也供「AI 设置」框使用） ==============================
   设置码 = 一段可读的 JSON（字段可写中文名或英文键），例：
   {"market":"英国","period":{"from":"2025-01","to":"2025-12"},"measure":"units","show":"pct_x","x":"分类","compare":"yoy",
    "filters":[{"field":"集团","values":["Haier"],"scope":"num"},{"field":"高度段","min":190}]} */
const SHOW_KEYS=['value','pct_total','pct_x','pct_s'], CMP_KEYS=['none','yoy','mom'], CHART_KEYS=CHART_TYPES.map(c=>c[0]);
const MEASURE_ALIAS={'销量':'units','台数':'units','销售额':'eur','销额':'eur','金额':'eur','均价':'asp','型号数':'models','在售型号数':'models','品牌数':'brands','在售品牌数':'brands','单型号产出':'upm'};
const SHOW_ALIAS={'数值':'value','份额':'pct_total','占比':'pct_total','组内份额':'pct_x','组内构成':'pct_x','区分内分布':'pct_s'};
const CMP_ALIAS={'不对比':'none','同比':'yoy','环比':'mom'};
function fieldIndex(){ const m=new Map(); for(const f of FIELDS.values()){ for(const n of [f.k,f.l,f.sl]) if(n) m.set(String(n).trim().toLowerCase(),f.k); } m.set('集团（原始）','GROUPF'); return m; }
function viewToState(spec,errs){
  const idx=fieldIndex(), fk=n=>{ if(n==null||n==='') return null; const k=idx.get(String(n).trim().toLowerCase()); if(!k) errs.push(`未知字段「${n}」`); return k||null; };
  const s=clone(DEFAULT);
  if(spec.measure){ const m=MEASURE_ALIAS[spec.measure]||spec.measure; if(measureAvailable(m)) s.measure=m; else errs.push(`未知指标「${spec.measure}」`); }
  s.show='value';   // 设置码没写显示方式时按「数值」
  if(spec.show){ const v=SHOW_ALIAS[spec.show]||spec.show; if(SHOW_KEYS.includes(v)) s.show=v; else errs.push(`未知显示方式「${spec.show}」`); }
  if('x' in spec) s.x=spec.x?fk(spec.x):null;
  if('s' in spec) s.s=spec.s?fk(spec.s):null;
  if(spec.compare){ const v=CMP_ALIAS[spec.compare]||spec.compare; if(CMP_KEYS.includes(v)) s.compare=v; else errs.push(`未知对比「${spec.compare}」`); }
  if(spec.cmpMode) s.cmpMode=spec.cmpMode==='side'?'side':'delta';
  if(spec.chart){ if(CHART_KEYS.includes(spec.chart)) s.chart=spec.chart; else errs.push(`未知图表类型「${spec.chart}」`); }
  for(const k of ['topX','topS']) if(spec[k]!=null) s[k]=+spec[k]||0;
  if(spec.sort) s.sort=spec.sort; if(spec.hl!=null) s.hl=String(spec.hl);
  if(spec.overlay!=null){ const v=OVERLAY_ALIAS[String(spec.overlay)]||spec.overlay; if(OVERLAY[v]){ s.overlay=v; s.extras=v==='none'?[]:[v]; } else errs.push(`overlay 只能是 none / ${Object.keys(EXTRAS).join(' / ')}`); }
  if(spec.extras!=null){ const raw=Array.isArray(spec.extras)?spec.extras:String(spec.extras).split(/[、,，\s]+/).filter(Boolean), ok=[];   // 3.5.0：旁边再看的指标，最多 4 个
    raw.forEach(x=>{ const v=OVERLAY_ALIAS[String(x)]||x; if(EXTRAS[v]) ok.push(v); else errs.push(`extras 里没有「${x}」，可选：${Object.keys(EXTRAS).join(' / ')}`); });
    if(new Set(ok).size>EXTRA_MAX) errs.push(`extras 最多 ${EXTRA_MAX} 个`); s.extras=[...new Set(ok)].slice(0,EXTRA_MAX); s.overlay=s.extras[0]||'none'; }
  if(spec.chgBase!=null){ const v={'同比':'yoy','环比':'mom'}[spec.chgBase]||spec.chgBase; if(v==='yoy'||v==='mom') s.chgBase=v; else errs.push('chgBase 只能是 yoy / mom'); }
  if(spec.labels!=null){ const v={'自动':'auto','显示':'on','隐藏':'off',true:'on',false:'off'}[spec.labels]||spec.labels; if(['auto','on','off'].includes(v)) s.labels=v; else errs.push(`labels 只能是 auto / on / off`); }
  if(spec.pick) s.pick={x:(spec.pick.x||[]).map(String),s:(spec.pick.s||[]).map(String)};
  const p=spec.period;
  if(p){ if(p.preset) s.period={k:p.preset}; else { const a=parseYM(p.from), b=parseYM(p.to||p.from); if(a&&b) s.period={k:'custom',from:Math.min(a,b),to:Math.max(a,b)}; else errs.push('期间格式应为 {"from":"2025-01","to":"2025-12"}'); } }
  else s.period={k:'lastyear'};   // 没写期间 = 最近一个完整年（和协议一致）
  if(spec.bins){for(const [name,b] of Object.entries(spec.bins)){const key=fk(name);if(key)try{s.bins[key]=AnyDBinning.normalize(b,key);}catch(e){errs.push(e.message);}}}
  s.filters=[];
  for(const f of spec.filters||[]){
    const key=fk(f.field||f.key); if(!key) continue;
    const scope=f.scope==='num'||f.scope==='分子'||f.scope==='关注对象'?'num':'both';
    if(f.min!=null||f.max!=null||(F(key).kind==='num'&&!('values' in f))){const msg=numericRangeError(key,f.min,f.max);if(msg){errs.push(`「${F(key).sl}」${msg}`);continue;}s.filters.push({id:uid(),key,type:'range',min:f.min==null?null:+f.min,max:f.max==null?null:+f.max,scope});}
    else{
      const labs=dim(key,0,s.bins).labels, low=new Map(labs.map(l=>[String(l).toLowerCase(),String(l)])), vals=[];
      for(const v of f.values||[]){ const m=low.get(String(v).trim().toLowerCase()); if(m) vals.push(m); else errs.push(`「${F(key).l}」里没有「${v}」`); }
      if(vals.length) s.filters.push({id:uid(),key,type:'values',values:vals,exclude:!!f.exclude,scope});
    }
  }
  return s;
}
function stateToView(st,mkt){
  const nm=k=>k&&F(k)?F(k).l:k, ymS=v=>v?ymText(v):null;
  const [lo,hi]=resolvePeriod(st.period);
  const v={market:mkt||CUR_MKT,period:{from:ymText(ymOfA(DS.baseA+lo)),to:ymText(ymOfA(DS.baseA+hi))},measure:st.measure,show:st.show,x:nm(st.x),s:nm(st.s),compare:st.compare};
  if(st.compare!=='none') v.cmpMode=st.cmpMode;
  if(st.chart!=='auto') v.chart=st.chart;
  if(st.sort&&st.sort!=='auto') v.sort=st.sort;
  if(st.labels&&st.labels!=='auto') v.labels=st.labels;
  { const ex=extrasOf(st); if(ex.length===1) v.overlay=ex[0]; else if(ex.length) v.extras=ex.slice(); if(ex.some(k=>EXTRAS[k].chg)&&st.chgBase==='mom') v.chgBase='mom'; }   // 一个指标仍写 overlay，旧技能能读
  if(st.topX!==DEFAULT.topX) v.topX=st.topX; if(st.s&&st.topS!==DEFAULT.topS) v.topS=st.topS;
  if(st.pick&&(st.pick.x.length||st.pick.s.length)) v.pick=st.pick;
  if(Object.keys(st.bins||{}).length)v.bins=clone(st.bins);
  v.filters=st.filters.filter(filterActive).map(f=>f.type==='range'?{field:nm(f.key),min:f.min,max:f.max,scope:f.scope}:Object.assign({field:nm(f.key),values:f.values,scope:f.scope},f.exclude?{exclude:true}:{}));
  return v;
}
function applyView(spec){
  const errs=[];
  if(typeof spec==='string'){ try{ spec=JSON.parse(spec.trim().replace(/^```(json)?|```$/g,'')); }catch(e){ return {ok:false,errors:['设置码不是有效的 JSON：'+e.message]}; } }
  if(spec&&spec.filters!=null&&!Array.isArray(spec.filters)) return {ok:false,errors:['filters 应是数组，如 [{"field":"集团","values":["Haier"],"scope":"num"}]']};
  let st; try{ st=viewToState(spec||{},errs); }catch(e){ return {ok:false,errors:['设置码格式不对：'+e.message+'（请对照设置码协议）']}; }
  if(errs.length)return {ok:false,errors:errs};
  if(spec&&!spec.market) setMarket('ALL');   // 没写市场 = 全部市场
  if(spec&&spec.market){ const C=mktCol(), want=String(spec.market); if(want==='ALL'||want==='全部'||want==='全部市场') setMarket('ALL'); else if(C&&C.labels.includes(want)) setMarket(want); else errs.push(`数据里没有市场「${want}」`); }
  STATE=normCfg(st); ACTIVE_ITEM=null;
  const n=STATE.filters.length; dropStaleFilters(); if(n!==STATE.filters.length) errs.push('有筛选值在数据里不存在，已跳过');
  render();
  return {ok:!errs.length,errors:errs,view:stateToView(STATE)};
}
/* 「设置码」框（智小能按钮菜单里）：粘贴智小能给的设置码；或复制当前视图的设置码 */
function openAISettings(){
  $('#modal .modal-box').classList.remove('xl');
  const code=JSON.stringify(stateToView(STATE),null,1);
  $('#modalBody').innerHTML=`<h2>设置码</h2>
    <p class="note" style="margin:0 0 10px">在智小能里说需求，把它给的「设置码」粘贴到下面，点「套用」即可；也可以把当前视图复制成设置码发给智小能。</p>
    <textarea id="aiCode" class="inp" style="width:100%;height:220px;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace" placeholder='{"measure":"销量","show":"份额","x":"分类", ...}'></textarea>
    <div id="aiMsg" class="note" style="min-height:18px;margin:6px 0"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button id="aiApply" class="btn primary">套用</button><button id="aiCopy" class="btn">复制当前视图的设置码</button><span class="sp" style="flex:1"></span><button id="aiInfo" class="btn">复制字段清单（给智小能参考）</button></div>`;
  $('#modal').hidden=false;
  $('#aiApply').onclick=()=>{ const r=applyView($('#aiCode').value); const m=$('#aiMsg'); if(r.ok){ closeModal(); toast('已套用设置'); } else { m.style.color='var(--down)'; m.textContent=r.errors.join('；'); } };
  const copy=async t=>{ try{ await navigator.clipboard.writeText(t); }catch(e){ const ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } };
  $('#aiCopy').onclick=async()=>{ await copy(code); $('#aiMsg').style.color=''; $('#aiMsg').textContent='已复制当前视图的设置码'; };
  $('#aiInfo').onclick=async()=>{ await copy(JSON.stringify(window.AnyD.info(),null,1)); $('#aiMsg').style.color=''; $('#aiMsg').textContent='已复制字段清单（只有字段名和品牌名等名称，不含任何销量数字）'; };
}
/* 给脚本用的接口：info / setView / getView / result / xlsx */
const INFO_VALUES=['COUNTRY','GROUPF','BRAND','SEG','SEGG','FB','EEC','PBAND','FREEZPOS','DOORS','NOFROST','COLOR'];
window.AnyD={
  htmlTasks:()=>!WEB_CONNECTING&&WEB?.queue?WEB.queue.list():[],htmlSubmit:c=>{if(WEB_CONNECTING)throw new Error('正在切换工作文件夹，请稍候');if(!WEB?.queue)throw new Error('请先连接工作文件夹');return WEB.queue.submit(c);},htmlFlush:()=>webFlush(),htmlDisconnect:()=>webDisconnect(),
  version:AnyDVersion.app,
  ready:()=>!!(DS&&lastRes)&&!WEB_CONNECTING,
  preflight:validateBatch,provenance:provenance,
  sourceType:()=>DS&&DS.source?DS.source.type:null,
  importCheck:()=>LAST_CHECK,
  dimName:()=>dimName(),
  report:async o=>{o=o||{};const rp=await makeReport(o);if((o.texts!=null||o.summary!=null)&&o.sourceToken!==rp.sourceToken)throw new Error('解读来源不匹配：请先生成报告取 sourceToken，再补充解读');LAST_REPORT=rp;return Object.assign({html:rp.html,doc:anydWordDoc(rp.html)},reportBrief(rp));},
  png:async()=>{ const c=await chartCardCanvas(); return c?c.toDataURL('image/png').split(',')[1]:null; },   // 导出用的图卡（base64）
  link:async d=>{ SAMPLE_OK=true; DEMO=false; const r=await startBridge(d); if(WEB) ls.set('sampleOk',true); syncWelcome(); return r; },   // 脚本 / 测试直接连文件夹：不弹「还没有数据」   // 测试 / 脚本用：直接传入文件夹句柄
  info(){
    const vals={}; for(const k of INFO_VALUES){ const c=col(k), f=F(k); if(!c||!f||c.kind!=='cat') continue; vals[f.l]=c.labels.filter(l=>l!==EMPTY).slice().sort(natCmp).slice(0,300); }
    return {app:'AnyD 多维数据分析工作台',version:AnyDVersion.app,runtime:'html',dataSig:dataSig(),dataHash:DATA_CONTENT_HASH,ruleHash:ruleHash(),rows:DS.n,months:{from:ymText(ymOfA(DS.baseA)),to:ymText(ymOfA(DS.baseA+DS.span-1))},markets:mktCol()?mktCol().labels.slice():[],
      ruleset:RULESET?RULESET.name:null,rulePolicy:projectRulesReady()?{state:'locked',hash:RULE_POLICY.hash,confirmedAt:RULE_POLICY.confirmedAt,version:RULE_POLICY.version||1,name:RULE_POLICY.ruleset.name}:{state:WEB?'pending':'demo'},ruleCoverage:ruleCoverage()||undefined,protocolMajor:4,
      fields:[...FIELDS.values()].filter(f=>!f.mo).map(f=>({key:f.k,name:f.l,type:f.kind==='num'?'数值（可用 min/max 区间筛选）':f.kind==='time'?'时间':'类别',group:f.g,desc:f.desc||undefined,...(f.kind==='num'?{range:numDomain(f.k),unit:UNITS_OF[f.k]||undefined}:{})})),
      measures:MEAS_UI.flatMap(([g,items])=>items.filter(([id])=>id!=='custom'&&measureAvailable(id)).map(([id,l])=>({key:id,name:l,group:g}))),
      show:{value:'数值',pct_total:'份额（占统计范围）',pct_x:'每个分组内的份额/构成',pct_s:'每个区分内的分布'},compare:{none:'不对比',yoy:'同比',mom:'环比'},charts:CHART_KEYS,values:vals};
  },
  setView:applyView,
  getView:()=>stateToView(STATE),
  result(){
    const res=lastRes; if(!res) return null;
    const kpis=$$('#kpis .kpi').map(k=>{ const d=$('.d',k), em=$('em',d); return {name:$('.k',k).firstChild.textContent.trim(),value:$('.v',k).textContent.trim(),change:(d.firstChild?d.firstChild.textContent.trim():'')+(em?' '+em.textContent:'')}; });
    const scope=$('#scope').innerText.replace(/\s*\?\s*/g,' ').replace(/\s+/g,' ').replace(/^口径\s*/,'').trim();
    const mr=modelRank(STATE,[]);
    return {title:titleOf(res),period:noteOf(res),scope,read:viewSentence(res),notes:res.notes,kpis,facts:computeFacts(res),table:tableMatrix(),
      models:mr?mr.rows.slice(0,100).map(r=>modelRow(r,mr)):[],primacy:res.primBadge?res.primBadge.plain:undefined,   /* 3.10.0：图右上角的首位度标注 */
      view:stateToView(STATE)};
  },
  xlsx(){
    if(typeof ensureXLSXSync==='function') ensureXLSXSync();
    if(!window.XLSX) throw new Error('Excel 引擎未就绪，请改用异步导出');
    const r=this.result(); const wb=XLSX.utils.book_new();
    const info=[['标题',r.title],['期间',r.period],['口径',r.scope],['怎么读',r.read],[],['关键事实'],...r.facts.map(f=>['',f]),[],['指标','数值','变化'],...r.kpis.map(k=>[k.name,k.value,k.change]),[],['设置码',JSON.stringify(r.view)]];
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(info),'说明');
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(r.table),'数据表');
    if(r.models.length) XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(r.models),'型号榜');
    return XLSX.write(wb,{type:'base64',bookType:'xlsx'});
  },
};

/* ============================== 关键事实：给 AI 解读用的确定数字（解读里的数字只能引用这里） ============================== */
function extFacts(res,out){   // 新图的数据要点
  const c=res.cfg, M=res.M;
  { const E=res.ext||{};
    if(c.chart==='waterfall'&&E.waterfall&&E.waterfall.ok){ const W=E.waterfall, it=W.items.filter(d=>!/^其余/.test(d.l)), up=it.filter(d=>d.d>0).slice(0,3), dn=it.filter(d=>d.d<0).sort((p,q)=>p.d-q.d).slice(0,3);
      out.unshift(`${W.startLabel} ${fmt(W.start,M.fmt)} → 本期 ${fmt(W.end,M.fmt)}（${fmt(W.start>0?W.end/W.start-1:NaN,'gr')}）`);
      if(up.length) out.push(`增长贡献最多：${up.map(d=>`${d.l} +${fmt(d.d,M.fmt,true)}`).join('；')}`); if(dn.length) out.push(`拖累最多：${dn.map(d=>`${d.l} −${fmt(-d.d,M.fmt,true)}`).join('；')}`); }
    if(c.chart==='pareto'&&E.pareto&&E.pareto.ok) out.unshift(`前 ${E.pareto.n80} 项贡献了 80% 的${M.label}（共 ${E.pareto.all} 项，占 ${fmt(E.pareto.n80/E.pareto.all,'pct')}）`);
    if((c.chart==='slope'||c.chart==='dumbbell')&&E[c.chart]&&E[c.chart].ok){ const S=E[c.chart], ch=S.items.map(d=>({l:d.l,d:S.kind==='pct'?d.cur-d.prev:(d.prev>0?d.cur/d.prev-1:NaN)})).filter(d=>Number.isFinite(d.d)).sort((p,q)=>q.d-p.d), kk=S.kind==='pct'?'pp':'gr';
      if(ch.length) out.push(`升得最多：${ch.slice(0,3).filter(d=>d.d>0).map(d=>`${d.l} ${fmt(d.d,kk)}`).join('；')||'无'}；降得最多：${ch.slice(-3).reverse().filter(d=>d.d<0).map(d=>`${d.l} ${fmt(d.d,kk)}`).join('；')||'无'}`); }
    if(c.chart==='season'&&E.season&&E.season.ok){ const avg=Array.from({length:12},(_,m)=>{ const v=E.season.cells.filter(d=>d[0]===m).map(d=>d[2]); return v.length?v.reduce((a2,b2)=>a2+b2,0)/v.length:NaN; }), ok=avg.map((v,m)=>[m,v]).filter(d=>Number.isFinite(d[1])).sort((p,q)=>q[1]-p[1]);
      if(ok.length>2) out.unshift(`旺季：${ok.slice(0,3).map(d=>d[0]+1+'月').join('、')}；淡季：${ok.slice(-2).map(d=>d[0]+1+'月').join('、')}（各年同月平均）`); }
    if(c.chart==='histogram'&&E.histogram&&E.histogram.ok){ const Hs=E.histogram, top=Hs.bins.slice().sort((p,q)=>q.n-p.n)[0]; out.unshift(`型号均价中位 €${Math.round(Hs.median)}；型号最多的区间 €${top.lo}–€${top.hi}（${top.n} 个型号）`); }
    if(c.chart==='boxplot'&&E.boxplot&&E.boxplot.ok){ const g=E.boxplot.groups.map(x=>({l:x.l,w:x.box[3]-x.box[1],m:x.box[2]})).filter(x=>Number.isFinite(x.w)); const wide=g.slice().sort((p,q)=>q.w-p.w)[0], hiM=g.slice().sort((p,q)=>q.m-p.m)[0], loM=g.slice().sort((p,q)=>p.m-q.m)[0];
      if(wide) out.unshift(`中位均价最高：${hiM.l} €${Math.round(hiM.m)}；最低：${loM.l} €${Math.round(loM.m)}；价格带最宽：${wide.l}`); }
    if(c.chart==='lifecycle'&&E.lifecycle&&E.lifecycle.ok){ const L=E.lifecycle, nw=L.items.filter(d=>d.first>=L.lo), gone=L.items.filter(d=>d.last<L.span-2); out.unshift(`销量前 ${L.items.length} 的型号里，当前期间内上市的有 ${nw.length} 个${nw.length?'（'+nw.slice(0,4).map(d=>d.model).join('、')+'）':''}${gone.length?`；已停售或近两个月没销量的 ${gone.length} 个`:''}`); }
    if(c.chart==='scatter'&&E.scatter&&E.scatter.ok){ const P=E.scatter.pts, mu=P.slice().sort((p,q)=>q.u-p.u).slice(0,10), avg=mu.reduce((a2,d)=>a2+d.asp,0)/(mu.length||1); out.unshift(`共 ${P.length} 个有销量的型号；销量前 10 的型号平均均价 €${Math.round(avg)}`); }
    if(c.chart==='sankey'&&c.x&&c.s&&M.additive){ const xs=res.sel.x.labels, ss=res.sel.s.labels, tot=res.cur.rawt||1, pairs=[];
      xs.forEach((xl,a)=>ss.forEach((sl,b)=>{ const v=res.cur.raw[a][b]; if(v>0&&xl!==OTHER&&sl!==OTHER) pairs.push({xl,sl,v}); }));
      pairs.sort((p,q)=>q.v-p.v); if(pairs.length) out.unshift(`最大流向：${pairs.slice(0,3).map(d=>`${d.xl} → ${d.sl} ${fmt(d.v,M.fmt,true)}（占 ${fmt(d.v/tot,'pct')}）`).join('；')}`); }
    if(c.chart==='radar'&&E.radar&&E.radar.ok){ const R=E.radar, tops=R.dims.map((dm,di)=>{ const best=R.items.filter(it=>it.raw[di]!=null).sort((p,q)=>q.raw[di]-p.raw[di])[0];
        return best?`${dm.label}最高：${best.l}（${fmt(best.raw[di],dm.fmt,true)}）`:null; }).filter(Boolean);
      if(tops.length) out.unshift(tops.slice(0,4).join('；')); }
    if(c.chart==='pyramid'&&E.pyramid&&E.pyramid.ok){ const Py=E.pyramid, totL=Py.items.reduce((s,d)=>s+d.left,0), totR=Py.items.reduce((s,d)=>s+d.right,0);
      const big=Py.items.slice().sort((p,q)=>Math.abs(q.right-q.left)-Math.abs(p.right-p.left))[0];
      if(big) out.unshift(`${Py.leftLabel} vs ${Py.rightLabel} 差异最大项：${big.l}（${fmt(big.left,Py.kind,true)} vs ${fmt(big.right,Py.kind,true)}）；展示项合计 ${fmt(totL,Py.kind,true)} vs ${fmt(totR,Py.kind,true)}`); }
    if(c.chart==='bullet'&&E.bullet&&E.bullet.ok){ const Bu=E.bullet, above=Bu.items.filter(d=>d.val>=d.target).length, best=Bu.items.slice().sort((p,q)=>(q.val-q.target)-(p.val-p.target))[0];
      if(best) out.unshift(`共 ${Bu.items.length} 项中，${above} 项高于${Bu.targetLabel}；超额最多：${best.l}（${fmt(best.val,Bu.kind,true)} vs ${fmt(best.target,Bu.kind,true)}）`); }
    if(c.chart==='waffle'&&E.waffle&&E.waffle.ok){ const Wf=E.waffle;
      out.unshift(`百格占比：${Wf.items.slice(0,4).map(d=>`${d.l} ${d.n}格（${fmt(d.pct,'pct')}）`).join('；')}`); }
    if(c.chart==='ecdf'&&E.ecdf&&E.ecdf.ok){ const Ec=E.ecdf;
      if(!Ec.grouped) out.unshift(`成交均价分位（按销量累计）：P25 €${Math.round(Ec.p25)}、中位 P50 €${Math.round(Ec.p50)}、P80 €${Math.round(Ec.p80)}（共 ${Ec.n} 款型号）`);
      else out.unshift(`各组销量中位均价（P50）：${Ec.series.map(s=>`${s.name} €${Math.round(s.p50)}`).join('；')}`); }
    if((c.chart==='ridgeline'||c.chart==='violin')&&E[c.chart]&&E[c.chart].ok){ const gs=E[c.chart].groups;
      const hiM=gs.slice().sort((p,q)=>q.med-p.med)[0], loM=gs.slice().sort((p,q)=>p.med-q.med)[0], wide=gs.slice().sort((p,q)=>(q.q3-q.q1)-(p.q3-p.q1))[0];
      if(hiM&&loM) out.unshift(`中位均价最高：${hiM.l} €${Math.round(hiM.med)}；最低：${loM.l} €${Math.round(loM.med)}${wide?`；四分位跨度最宽：${wide.l}（€${Math.round(wide.q1)}–€${Math.round(wide.q3)}）`:''}`); }
    if(c.chart==='polar'&&E.polar&&E.polar.ok){ const Po=E.polar, avg=Array.from({length:12},(_,m)=>{ const vs=Po.series.map(s=>s.vals[m]).filter(Number.isFinite); return vs.length?vs.reduce((a2,b2)=>a2+b2,0)/vs.length:NaN; });
      const ok=avg.map((v,m)=>[m,v]).filter(d=>Number.isFinite(d[1])).sort((p,q)=>q[1]-p[1]);
      if(ok.length>2) out.unshift(`周期峰值月：${ok.slice(0,3).map(d=>d[0]+1+'月').join('、')}；低谷月：${ok.slice(-2).map(d=>d[0]+1+'月').join('、')}（${Po.years.join('/')}年平均）`); }
    if(c.chart==='parallel'&&E.parallel&&E.parallel.ok){ const Pa=E.parallel;
      const rng=Pa.axes.slice(0,4).map((ax,i)=>{ const vs=Pa.items.map(it=>it.vals[i]).filter(v=>v!=null); return vs.length?`${ax.label} ${fmt(Math.min(...vs),ax.fmt,true)}–${fmt(Math.max(...vs),ax.fmt,true)}`:null; }).filter(Boolean);
      out.unshift(`共纳入销量前 ${Pa.items.length} 款型号（${Pa.axes.length} 个规格轴）：${rng.join('；')}`); }
    if(c.chart==='stream'&&c.s&&F(c.x)&&F(c.x).kind==='time'){ const ss=res.sel.s.labels.filter(l=>l!==OTHER), xs=res.sel.x.labels;
      if(xs.length>=2&&ss.length){ const b0=0, bLast=xs.length-1, ch=ss.map(sl=>{ const b=res.sel.s.labels.indexOf(sl); return {sl,s0:res.cur.raw[b0][b]||0,s1:res.cur.raw[bLast][b]||0}; }).sort((p,q)=>(q.s1-q.s0)-(p.s1-p.s0));
        if(ch.length) out.unshift(`${xs[b0]} → ${xs[bLast]} 增幅最大：${ch[0].sl}（${fmt(ch[0].s0,M.fmt,true)} → ${fmt(ch[0].s1,M.fmt,true)}）`); } }
    if((c.chart==='map'||c.chart==='bubblemap')&&c.x==='COUNTRY'&&!c.s&&typeof AnyDGeo!=='undefined'){
      const mapped=res.sel.x.labels.map((l,a)=>({l,v:res.cur.vx[a],co:l!==OTHER?AnyDGeo.resolveCountry(l):null})).filter(d=>d.co&&Number.isFinite(d.v)).sort((p,q)=>q.v-p.v);
      if(mapped.length){ const k=res.show==='value'?M.fmt:'pct';
        out.unshift(`${c.chart==='bubblemap'?'气泡地图':'国家地图'}覆盖 ${mapped.length} 个国家：最高 ${mapped[0].l}（${fmt(mapped[0].v,k,true)}）`+(mapped.length>1?`，最低 ${mapped[mapped.length-1].l}（${fmt(mapped[mapped.length-1].v,k,true)}）`:'')); }
    }
    if(c.chart==='windrose'&&c.x&&M.additive){
      const xs=res.sel.x.labels, byDir=new Map();
      xs.forEach((l,a)=>{ if(l===OTHER) return; const key=c.x==='T_M'?(parseInt(String(l).slice(5,7),10)+'月'):l; byDir.set(key,(byDir.get(key)||0)+(res.cur.rawx[a]||0)); });
      const arr=[...byDir.entries()].filter(d=>d[1]>0).sort((p,q)=>q[1]-p[1]);
      if(arr.length) out.unshift(`风玫瑰图峰值方位：${arr[0][0]}（${fmt(arr[0][1],M.fmt,true)}）`+(arr.length>1?`，最低：${arr[arr.length-1][0]}（${fmt(arr[arr.length-1][1],M.fmt,true)}）`:''));
    }
    if(c.chart==='control'&&E.control&&E.control.ok){ const Ct=E.control;
      const abn=Ct.pts.filter(d=>d.state!=='ok');
      out.unshift(`期间均值 ${fmt(Ct.mu,Ct.kind,true)}，±2σ 警戒区间 ${fmt(Ct.lcl,Ct.kind,true)}–${fmt(Ct.ucl,Ct.kind,true)}；`+(abn.length?`共 ${abn.length} 期超出警戒带：${abn.slice(0,4).map(d=>`${d.l}（${fmt(d.v,Ct.kind,true)}，${d.z>=0?'+':''}${d.z.toFixed(1)}σ）`).join('、')}`:'全部期间均处于正常波动范围内')); }
    if(c.chart==='upset'&&E.upset&&E.upset.ok){ const Up=E.upset, top=Up.combos[0], topSet=Up.sets[0];
      out.unshift(`最大配置组合：${top.label}（${fmt(top.v,Up.fmt,true)}，占 ${fmt(top.share,'pct')}）；单配置渗透率最高：${topSet.label}（${fmt(topSet.share,'pct')}）`); }
    if(c.chart==='parcats'&&E.parcats&&E.parcats.ok){ const Pc=E.parcats, topL=Pc.links.slice().sort((a,b)=>b.value-a.value)[0];
      if(topL){ const s0=String(topL.source).split('::')[1], t0=String(topL.target).split('::')[1];
        out.unshift(`多级流向（${Pc.stages.map(s=>s.label).join(' → ')}）中最大单段流量：${s0} → ${t0}（${fmt(topL.value,Pc.fmt,true)}，占 ${fmt(topL.value/(Pc.tot||1),'pct')}）`); } }
    if(c.chart==='icicle'&&c.x&&M.additive){ const xs=res.sel.x.labels, tot=res.cur.rawt||1;
      const top=xs.map((l,a)=>({l,v:res.cur.rawx[a]})).filter(d=>d.l!==OTHER&&d.v>0).sort((p,q)=>q.v-p.v)[0];
      if(top) out.unshift(`冰柱层级首位分支：${top.l}（${fmt(top.v,M.fmt,true)}，占总计 ${fmt(top.v/tot,'pct')}）`); }
    if(c.chart==='density'&&E.density&&E.density.ok){ const Dn=E.density;
      if(!Dn.grouped) out.unshift(`型号均价分布中位数 €${Math.round(Dn.groups[0].med)}，销量加权均价 €${Math.round(Dn.groups[0].wavg)}（共 ${Dn.groups[0].n} 款）`);
      else out.unshift(`各组密度分布中位均价：${Dn.groups.map(g=>`${g.l} €${Math.round(g.med)}`).join('；')}`); }
    if(c.chart==='errorbar'&&E.errorbar&&E.errorbar.ok){ const gs=E.errorbar.groups;
      const hi=gs.slice().sort((a,b)=>b.mean-a.mean)[0], wide=gs.slice().sort((a,b)=>b.sd-a.sd)[0];
      if(hi&&wide) out.unshift(`加权均价最高：${hi.l} €${Math.round(hi.mean)}（±€${Math.round(hi.sd)}）；价格离散度最大：${wide.l}（标准差 €${Math.round(wide.sd)}）`); }
    if(c.chart==='hexbin'&&E.hexbin&&E.hexbin.ok){ const Hb=E.hexbin, hot=Hb.bins.slice().sort((a,b)=>b.count-a.count)[0];
      if(hot) out.unshift(`共分箱 ${Hb.totalModels} 款型号；型号最密集价位热区：€${Math.round(hot.aspMin)}–€${Math.round(hot.aspMax)}（聚集 ${hot.count} 款，合计 ${fmt(hot.units,'int',true)} 台）`); }
    if(c.chart==='splom'&&E.splom&&E.splom.ok){ const Sp=E.splom, pairs=[];
      for(let i=0;i<Sp.axes.length;i++) for(let j=i+1;j<Sp.axes.length;j++) pairs.push({a:Sp.axes[i].short,b:Sp.axes[j].short,r:Sp.corrs[i][j]});
      pairs.sort((p,q)=>Math.abs(q.r)-Math.abs(p.r));
      if(pairs.length) out.unshift(`规格相关性最强（前 ${Sp.pts.length} 款型号）：${pairs.slice(0,2).map(p=>`${p.a} × ${p.b}（r=${p.r>=0?'+':''}${p.r.toFixed(2)}）`).join('；')}`); }
  }
}
/* 3.10.0：首位度展示用的信息——谁 > 谁、两家份额、去年同期、关注对象高亮、样本小 */
function primFocus(c,pk){ const pf=(c.filters||[]).filter(f=>f.scope==='num'&&filterActive(f)); return pf.length===1&&pf[0].type==='values'&&!pf[0].exclude&&pf[0].values.length===1&&pf[0].key===pk?String(pf[0].values[0]):null; }
function primInfo(c,pk,lo){
  const P=primacyStats(c,pk,0,!PRIM_KEYS.includes(c.x)), A=primacyStats(c,pk,0,false), hasPrev=lo-12>=0;
  const Pp=hasPrev?primacyStats(c,pk,12,!PRIM_KEYS.includes(c.x)):null, Ap=hasPrev?primacyStats(c,pk,12,false):null;
  const focus=primFocus(c,pk), byE=!!(A&&A.byE), word=`${pk==='BRAND'?'品牌':'集团'}·${byE?'销额':'销量'}`;
  const nm=(l,rich)=>rich&&focus&&l===focus?`{hl|${l}}`:l;
  const pair=(r,rich)=>!r||!r.first?'':!r.second||!(r.second.v>0)?`只有 ${nm(r.first.l,rich)}`:`${nm(r.first.l,rich)} ${r.ratio<1.05?'≈':'>'} ${nm(r.second.l,rich)}`;
  const small=r=>!!(r&&r.first&&(r.first.u+(r.second?r.second.u:0))<100);
  const sh=v=>fmt(v,'pct');
  const tip=(r,p)=>!r||!r.first?'':`第一名 ${r.first.l} ${sh(r.first.share)}`+(r.second?` · 第二名 ${r.second.l} ${sh(r.second.share)}`:'')+(p&&Number.isFinite(p.ratio)&&Number.isFinite(r.ratio)?`（同期 ${fmt(p.ratio,'x1')}，${fmt(d1(r.ratio,p.ratio),'dx1')}）`:'')+(small(r)?' · 样本小（前两名合计不到 100 台）':'');
  const all=A&&A.map.get('*'), allPrev=Ap&&Ap.map.get('*');
  const badge=lead=>{ if(!all||!all.first) return null; const ok=Number.isFinite(all.ratio);
    const yoy=ok&&allPrev&&Number.isFinite(allPrev.ratio)?`（同期 ${fmt(allPrev.ratio,'x1')}，${fmt(d1(all.ratio,allPrev.ratio),'dx1')}）`:'';   // 3.10.1：同期 = 去年同一段期间；没有那段数据就不写
    const fi=focus?all.all.findIndex(x=>x.l===focus):-1, fr=fi>=2?` · ${nm(focus,true)} 排第 ${fi+1}`:'';   // 3.10.0：关注对象不在前两名时写名次
    const body=(ok?`${lead} ${fmt(all.ratio,'x1')}：${pair(all,true)}${yoy}`:`${lead}：${pair(all,true)}`)+fr;
    return {text:body+(small(all)?' · 样本小':''),plain:body.replace(/\{hl\|([^}]*)\}/g,'$1')+(small(all)?' · 样本小':''),small:small(all),word}; };
  return {cur:P?P.map:new Map(),prev:Pp?Pp.map:null,all,allPrev,focus,word,pair,tip,small,badge};
}
/* 3.9.0：首位度一句话（按统计范围排名，不受关注对象和 Top N 影响） */
function primFacts(res,out){
  const c=res.cfg; if(!PRIM_KEYS.includes(c.x)||!['units','eur',undefined,null,''].includes(c.measure)) return;
  const P=primacyStats(c,c.x,0,false), r=P&&P.map.get('*'); if(!r||!r.first) return;
  const w=P.byE?'销额':'销量', Xs=fieldName(c.x);
  if(!Number.isFinite(r.ratio)){ out.push(`首位度（按${Xs}·${w}）：只有 ${r.first.l} 有${w==='销额'?'销售额':'销量'}，没有第二名`); return; }
  const Q=res.lo-12>=0?primacyStats(c,c.x,12,false):null, q=Q&&Q.map.get('*');
  out.push(`首位度（按${Xs}·${w}）${fmt(r.ratio,'x1')}：第一名 ${r.first.l} 是第二名 ${r.second.l} 的 ${fmt(r.ratio,'x1')} 倍`+(q&&Number.isFinite(q.ratio)?`（同期 ${fmt(q.ratio,'x1')}，${fmt(d1(r.ratio,q.ratio),'dx1')}${q.first&&q.first.l!==r.first.l?`，同期第一名是 ${q.first.l}`:''}）`:''));
  if(r.first.u+r.second.u<100) out.push('注意：前两名合计销量不到 100 台，首位度容易大起大落');
}
/* 3.10.0：同时看里有首位度、分组不是集团 / 品牌时：首位度最高、最接近（不算样本小的组），关注对象当第一 / 第二的组数 */
function primGroupFacts(res,out){
  const e=(res.extras||[]).find(x=>x.prim); if(!e) return;
  const xs=res.sel.x.labels, it=e.prim.rows.map((R,a)=>({l:xs[a],r:R.cur})).filter(d=>d.l!==OTHER&&d.r&&d.r.first&&d.r.second&&Number.isFinite(d.r.ratio)), ok=it.filter(d=>!(d.r.first.u+d.r.second.u<100)), Xs=fieldName(res.cfg.x);
  const pair=r=>`${r.first.l} ${r.ratio<1.05?'≈':'>'} ${r.second.l}`;
  if(ok.length>=2){ const hi=ok.reduce((m,d)=>d.r.ratio>m.r.ratio?d:m), lo=ok.reduce((m,d)=>d.r.ratio<m.r.ratio?d:m);
    out.push(`首位度（按${e.prim.word}）最高：${hi.l} ${fmt(hi.r.ratio,'x1')}（${pair(hi.r)}）；最接近：${lo.l} ${fmt(lo.r.ratio,'x1')}（${pair(lo.r)}）`+(it.length>ok.length?`；另有 ${it.length-ok.length} 个${Xs}前两名合计不到 100 台，没算在内`:'')); }
  const f=e.prim.focus; if(f){ const n1=it.filter(d=>d.r.first.l===f).length, n2=it.filter(d=>d.r.second.l===f).length; out.push(`${f} 在 ${n1} 个${Xs}里是第一名，${n2} 个里是第二名（共 ${it.length} 个${Xs}）`); }
}
function computeFacts(res){
  const c=res.cfg, M=res.M, show=res.show, cur=res.cur, prev=res.cmp&&res.prev?res.prev:null, k=show==='value'?M.fmt:'pct';
  const Xs=c.x?fieldName(c.x):'', Ss=c.s?fieldName(c.s):'', base=res.cmp?res.cmp.base:'', F_=(v,kk)=>fmt(v,kk||k);
  const dl=(v,p)=>show==='value'?(p>0?v/p-1:NaN):v-p, dk=show==='value'?'gr':'pp';
  const out=[];
  if(!c.x){ out.push(`${M.label}合计 ${F_(cur.vt)}`+(prev?`，${res.cmp.label} ${fmt(dl(cur.vt,prev.vt),dk)}`:'')); extFacts(res,out); return out; }
  const xs=res.sel.x.labels, items=xs.map((l,a)=>({l,a,v:cur.vx[a],r:cur.rawx[a],p:prev?prev.vx[a]:NaN})).filter(d=>d.l!==OTHER&&Number.isFinite(d.v));
  if(!items.length) return ['当前条件下没有数据'];
  const isTime=F(c.x).kind==='time';
  if(isTime){
    const first=items[0], last=items[items.length-1], pk=items.reduce((m,d)=>d.v>m.v?d:m), lo=items.reduce((m,d)=>d.v<m.v?d:m);
    out.push(`${first.l} 到 ${last.l}：从 ${F_(first.v)} 到 ${F_(last.v)}（${fmt(dl(last.v,first.v),dk)}）`);
    out.push(`最高 ${pk.l}（${F_(pk.v)}），最低 ${lo.l}（${F_(lo.v)}）`);
  }else if(!(show==='pct_x'&&c.s)){   // 组内构成：每组都是 100%，不做组间排名
    const sorted=items.slice().sort((p,q)=>q.v-p.v), top=sorted.slice(0,3);
    out.push(`${Xs}排名前 3：`+top.map((d,i)=>`${i+1}. ${d.l} ${F_(d.v)}`+(show!=='value'?`（${M.label} ${fmt(d.r,M.fmt,true)}）`:'')).join('；'));
    if(show==='pct_x'&&!c.s&&cur.vt>0){ const all=cur.rawt/cur.vt, small=top.filter(d=>d.v>0&&d.r/d.v<all*0.02); if(small.length) out.push(`注意：${small.map(d=>d.l).join('、')} 本身销量很小（不到统计范围的 2%），这里的份额容易大起大落`); }
    if(M.additive&&(show==='value'||show==='pct_total')&&cur.rawt>0&&sorted.length>3) out.push(`前 3 名合计占 ${fmt(top.reduce((s,d)=>s+d.r,0)/cur.rawt,'pct')}，共 ${res.sel.x.total||items.length} 个${Xs}`);
    if(sorted.length>1) out.push(`最低：${sorted[sorted.length-1].l} ${F_(sorted[sorted.length-1].v)}`);
    primFacts(res,out);   // 3.9.0：按集团 / 品牌分组时加首位度
    primGroupFacts(res,out);
  }
  if(prev){
    const ch=items.map(d=>({l:d.l,d:dl(d.v,d.p),v:d.v})).filter(d=>Number.isFinite(d.d));
    if(ch.length){ const up=ch.slice().sort((p,q)=>q.d-p.d).slice(0,3).filter(d=>d.d>0), dn=ch.slice().sort((p,q)=>p.d-q.d).slice(0,3).filter(d=>d.d<0);
      if(show==='value'||(show==='pct_x'&&!c.s)) out.push(`和${base}比，整体 ${fmt(dl(cur.vt,prev.vt),dk)}`);   // 份额合计恒为 100%，不报整体变化
      if(up.length) out.push(`涨得最多：`+up.map(d=>`${d.l} ${fmt(d.d,dk)}`).join('；'));
      if(dn.length) out.push(`跌得最多：`+dn.map(d=>`${d.l} ${fmt(d.d,dk)}`).join('；')); }
  }
  if(!c.s) (res.extras||[]).forEach(ov=>{ if(ov.prim&&F(c.x).kind!=='time') return;   /* 3.10.0：首位度另写（带谁 > 谁） */
    if(ov.prim){ const R=ov.prim.rows, idx=xs.map((l,a)=>a).filter(a=>xs[a]!==OTHER&&R[a]&&R[a].cur&&Number.isFinite(R[a].cur.ratio)); if(idx.length<2) return;
      const a0=idx[0], a1=idx[idx.length-1], r0=R[a0].cur, r1=R[a1].cur, pr=r=>`${r.first.l} > ${r.second.l}`, chg=idx.filter((a,i)=>i>0&&R[a].cur.first.l!==R[idx[i-1]].cur.first.l);
      out.push(`${ov.label}：${xs[a0]} ${fmt(r0.ratio,'x1')}（${pr(r0)}）→ ${xs[a1]} ${fmt(r1.ratio,'x1')}（${pr(r1)}）`+(chg.length?`；第一名换过 ${chg.length} 次（${chg.slice(0,3).map(a=>`${xs[a]} 起 ${R[a].cur.first.l}`).join('、')}）`:'；第一名一直是 '+r0.first.l)); return; }
    const it=xs.map((l,a)=>({l,v:ov.vals[a]})).filter(d=>d.l!==OTHER&&d.v!=null&&Number.isFinite(d.v)).sort((p,q)=>q.v-p.v);   // 旁边再看的每个指标一条
    if(it.length>1) out.push(`${ov.label}最高：${it.slice(0,3).map(d=>`${d.l} ${fmt(d.v,ov.kind)}`).join('；')}；最低：${it[it.length-1].l} ${fmt(it[it.length-1].v,ov.kind)}`); });
  extFacts(res,out);
  if(res.bm&&res.bm.ok&&c.chart==='bmatrix'){ const B=res.bm, ss=res.sel.s.labels, cells=[];
    xs.forEach((l,a)=>ss.forEach((sl,b)=>{ if(l!==OTHER&&sl!==OTHER) cells.push({n:`${l} × ${sl}`,u:B.u[a][b]||0,e:B.e?B.e[a][b]||0:null}); }));
    const k=B.e?'e':'u', top=cells.slice().sort((p,q)=>q[k]-p[k]).slice(0,3);
    if(top.length) out.push(`${B.e?'额占比':'量占比'}最大的格子：${top.map(d=>`${d.n} ${fmt(d[k],'pct')}`).join('；')}`);
    if(B.e){ const d=cells.filter(x=>x.u+x.e>=0.01).map(x=>({n:x.n,g:x.e-x.u})); const hi=d.slice().sort((p,q)=>q.g-p.g).slice(0,2).filter(x=>x.g>0.002), lo=d.slice().sort((p,q)=>p.g-q.g).slice(0,2).filter(x=>x.g<-0.002);
      if(hi.length) out.push(`量少额多（额占比高于量占比）：${hi.map(x=>`${x.n} ${fmt(x.g,'pp')}`).join('；')}`); if(lo.length) out.push(`量多额少（额占比低于量占比）：${lo.map(x=>`${x.n} ${fmt(x.g,'pp')}`).join('；')}`); } }
  if(res.bub&&res.bub.ok&&c.chart==='bubble'){ const B=res.bub, q=xs.map((l,a)=>({l,x:B.x[a],g:B.gr[a]})).filter(d=>d.l!==OTHER&&Number.isFinite(d.x)&&Number.isFinite(d.g));
    const big=q.slice().sort((p,r2)=>r2.x-p.x).slice(0,Math.max(1,Math.ceil(q.length/3))), fast=big.filter(d=>d.g>B.tot), slowS=q.filter(d=>!big.includes(d)&&d.g>B.tot);
    if(fast.length) out.push(`${B.xLabel}靠前、增速又高于整体（${fmt(B.tot,'gr')}）的：${fast.map(d=>d.l).join('、')}`); if(slowS.length) out.push(`${B.xLabel}不大但增速高于整体的：${slowS.slice(0,5).map(d=>d.l).join('、')}`); }
  if(c.s){
    const ss=res.sel.s.labels, big=items.slice().sort((p,q)=>q.r-p.r).slice(0,show==='pct_x'?3:1);
    big.forEach((top,i)=>{ let b=-1,bv=-Infinity; ss.forEach((l,j)=>{ const v=cur.raw[top.a][j]; if(l!==OTHER&&Number.isFinite(v)&&v>bv){ bv=v; b=j; } });
      if(b>=0) out.push(`${i?'':'最大的'}${Xs}「${top.l}」里，${Ss}「${ss[b]}」最多（${show==='value'?F_(cur.raw[top.a][b]):fmt(cur.v[top.a][b],'pct')}）`); });
  }
  return out;
}

/* ============================== 连接智小能：通过本地文件夹联动 ==============================
   智小能写 anyd_command.json → 工作台每秒读取并套用 → 写回 anyd_result.json（+ anyd_chart.png）。
   工作台上手动改了视图，也会更新 anyd_current.json，方便智小能「解读现在这张图」。数据本身不离开浏览器。 */
const BRIDGE={dir:null,io:null,seen:new Set(),timer:null,busy:false,curT:null};
async function bWrite(name,data){
  const fh=await (BRIDGE.io||BRIDGE.dir).getFileHandle(name,{create:true}), w=await fh.createWritable();
  await w.write(typeof data==='string'||data instanceof Blob?data:JSON.stringify(data,null,1)); await w.close();
}
async function bRead(name,dir){ try{ const fh=await (dir||BRIDGE.io||BRIDGE.dir).getFileHandle(name); return await (await fh.getFile()).text(); }catch(e){ return null; } }
function bridgeResult(){ const r=window.AnyD.result(); return Object.assign({},r,{models:r.models.slice(0,20)}); }
async function chartBlob(){ const c=await chartCardCanvas(); return c?await new Promise(r=>c.toBlob(r,'image/png')):null; }
function bridgeOnRender(){   // 手动操作后，1 秒内把当前视图写给智小能
  if(!BRIDGE.dir) return; clearTimeout(BRIDGE.curT);
  BRIDGE.curT=setTimeout(async()=>{ try{ await bWrite('anyd_current.json',Object.assign({at:new Date().toISOString()},bridgeResult())); }catch(e){} },1000);
}
async function connectXiaoneng(){
 if(WEB)return folderMenu($('#btnFolder'));
 try{if(WEB_SAVED_HANDLE){const permission=await WEB_SAVED_HANDLE.requestPermission({mode:'readwrite'});if(permission==='granted')return await webConnect(WEB_SAVED_HANDLE);WEB_SAVED_HANDLE=null;updateLinkBtn();toast('目录授权未通过，请在工作文件夹菜单中选择其他文件夹');return;}
 if(!window.showDirectoryPicker)throw new Error('请用新版 Edge / Chrome 打开 HTML');const dir=await pickProjectFolder();await enterFolder(dir);
 }catch(e){if(e.name!=='AbortError')toast(e.message);}
}
async function startBridge(dir){return webConnect(dir);}
async function disconnectBridge(){return webDisconnect();}
function openLinkHelp(){
 const st=linkState(),body=webPanel('xiaoneng','智小能联动', '在智小能中选择 AnyD 技能，并使用与工作台相同的工作文件夹。');
 body.append(h('div',{class:'workspace-summary'},h('b',{id:'xiaonengState'},'智小能 · '+st.t),h('p',null,'当前工作文件夹：'+(WEB?.dir.name||'尚未选择')),h('p',{class:'note'},'“联动就绪”表示文件夹通道可用；工作台无法直接判断智小能是否选中了技能，或对话是否仍在进行。')));
 const steps=h('ol',{class:'workspace-steps'});
 for(const[t,d]of [['选择 AnyD 技能','在智小能聊天窗口里选择「AnyD」技能。'],['选择同一个工作文件夹',WEB?'在智小能「选择工作空间」中选择「'+WEB.dir.name+'」。切换工作台文件夹后，也要同步切换智小能的工作空间。':'先在工作台选择工作文件夹，再在智小能「选择工作空间」中选择同一个文件夹。'],['提出分析需求','开始提问。执行任务时保持工作台页面打开，切到其他窗口也可以继续执行。']])steps.append(h('li',null,h('b',null,t),h('p',null,d)));
 body.append(steps,h('div',{class:'workspace-tools'},h('button',{class:'btn',disabled:!WEB,onclick:webTasks},'查看任务进度'),h('button',{class:'btn',onclick:()=>openFolderSwitch()},WEB?'切换工作文件夹…':'选择工作文件夹…')));
 const guide=webGuideContext();if(guide)body.append(webAction('展开任务提示',guide.label,()=>{closeModal();webExpandGuide();}));
 const more=h('details',{class:'workspace-advanced'},h('summary',null,'更多操作'));more.append(webAction('设置码','粘贴智小能提供的设置码，或复制当前分析设置。',openAISettings));body.append(more);
}


/* ============================== 联动指令清单：工作台上的所有功能都能由智小能用一句话完成 ==============================
   每条指令写在 anyd_command.json：{"id":"…","action":"<指令>", ...参数}，执行结果写回 anyd_result.json。
   会改变视图的指令（setView / openAnalysis / resetView / setRuleset / setUnit）结果里带图表和关键事实。 */
const VIEW_ACTS=new Set(['openAnalysis','resetView','setRuleset','setUnit']);
const need=(v,msg)=>{ if(v==null||v==='') throw new Error(msg); return v; };
function findItem(q){
  need(q,'请说明是哪一条常用分析（name）');
  const s=String(q).trim(), lo=s.toLowerCase();
  let it=LIB.items.find(x=>x.id===s)||LIB.items.find(x=>x.name===s);
  if(!it){ const hit=LIB.items.filter(x=>x.name.toLowerCase().includes(lo)); if(hit.length===1) it=hit[0]; else if(hit.length>1) throw new Error(`有 ${hit.length} 条常用分析都包含「${s}」：${hit.map(x=>x.name).join('、')}，请说全名`); }
  if(!it) throw new Error(`找不到常用分析「${s}」`);
  return it;
}
function folderIdOf(name,create){
  if(name==null||name===''||name==='未归类') return null;
  const f=LIB.folders.find(x=>x.name===String(name).trim());
  if(f) return f.id;
  if(create) return newFolder(name).id;
  throw new Error(`找不到主题「${name}」`);
}
function libSummary(){
  const one=fid=>itemsIn(fid).map(x=>({name:x.name,onBoard:!!x.onBoard,view:CARD_VIEW[x.view||'chart'],stale:cfgProblems(x.cfg).length?cfgProblems(x.cfg):undefined}));
  return {folders:[...LIB.folders.map(f=>({name:f.name,desc:f.desc||undefined,market:f.market||undefined,items:one(f.id),boardPeriod:f.period&&f.period.on?{from:ymText(f.period.from),to:ymText(f.period.to)}:null})),...(itemsIn(null).length?[{name:'未归类',items:one(null)}]:[])],
    current:ACTIVE_ITEM&&LIB.items.find(x=>x.id===ACTIVE_ITEM)?LIB.items.find(x=>x.id===ACTIVE_ITEM).name:null};
}
const fileName=(n,ext)=>safeName(n||$('#chartTitle').textContent)+(String(n||'').toLowerCase().endsWith(ext)?'':ext);
const csvOf=m=>'﻿'+m.map(r=>r.map(v=>{ const s=String(v==null?'':v); return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; }).join(',')).join('\r\n');
const b64Blob=(b64,type)=>{ const bin=atob(b64), u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i); return new Blob([u],{type}); };
/* ============================== 多维分析模块（2.6.0） ==============================
   智小能一条 analyzeMarket 指令：按模块生成一组分析 → 存进主题并上看板 → 生成报告（先不导出）。
   模块可挑选、可加减章节、可限定统计范围；用户也可以存自己的模板（savePreset），以后按自己的维度来。 */
/* v4.18：零售产品多维分析 11 模块 × 三档位。analyzeMarket 与报告页「全面诊断」共用同一份目录（buildModuleSections）。
   每项 {title,spec,alt,view,why,depth}；depth 决定进哪个档位（exec ⊂ full ⊂ deep）。字段尽量用内部键（COUNTRY/PB/VOL…），避免中文别名撞名。 */
const REPORT_TIERS={
  exec:{label:'高管精简版',desc:'约 9–12 节快报：大盘、竞争、分类瀑布、价位段、关注攻防与爆款',depths:['exec'],modules:['概况','竞争','结构','价格','重点','型号']},
  full:{label:'零售产品全景版',desc:'约 24–30 节：大盘、竞争、形态流向、价格密度、规格、卖点组合、外观、新品、铺货全覆盖',depths:['exec','full'],modules:['概况','竞争','结构','价格','规格','能效与配置','外观','新品','铺货','重点','型号']},
  deep:{label:'产品企划深度版',desc:'约 32–38 节：全景版 + 季节热力、PI/PL 定价效率、规格矩阵、噪音、材质、月龄',depths:['exec','full','deep'],modules:['概况','竞争','结构','价格','规格','能效与配置','外观','新品','铺货','重点','型号']},
};
const MODULE_ALIAS={'能效':'能效与配置','配置':'能效与配置','尺寸':'规格','容积':'规格','渠道':'铺货','生命周期':'新品'};
const CHAPTER_OF={概况:'市场大盘与走势',竞争:'品牌竞争格局',结构:'品类与形态结构',价格:'价格带与定价效率',规格:'尺寸与容积规格',能效与配置:'能效与核心卖点配置',外观:'外观与材质趋势',新品:'新品迭代与生命周期',铺货:'渠道铺货与单产效率',重点:'重点品牌深度攻防',型号:'热销爆款与集中度'};
const MODULES={
  概况:m=>[
    m.multi&&{title:'各国地理分布地图',spec:{x:'COUNTRY',show:'pct_total',chart:'map'},why:'按国家精细轮廓直观对比各市场份额格局。',depth:'exec'},
    m.multi&&{title:'各市场规模与同比',spec:{x:'COUNTRY',overlay:'yoy'},why:'柱 = 各市场销量，点 = 同比增长率。',depth:'exec'},
    {title:'月度销量走势',spec:m.multi?{x:'T_M',s:'COUNTRY',chart:'line',period:{preset:'all'}}:{x:'T_M',overlay:'yoy',period:{preset:'all'}},why:m.multi?'每月销量按市场分线，观察整体走势与区域分化。':'柱 = 每月销量，线 = 同比增长率。',depth:'exec'},
    {title:'月度波动控制（±2σ）',spec:{x:'T_M',chart:'control',period:{preset:'all'}},why:'以均值中线与 ±2σ 警戒带识别异常高销或异常下滑的月份。',depth:'full'},
    {title:'月度均价走势',spec:{x:'T_M',measure:'asp',chart:'line',period:{preset:'all'}},why:'跟踪行业整体均价（ASP）的月度升级或承压趋势。',depth:'full'},
    {title:'月度销量季节热力',spec:{x:'T_M',chart:'season',period:{preset:'all'}},why:'行 = 年、列 = 1–12 月，定位旺淡季规律与同月变化。',depth:'deep'},
  ],
  竞争:()=>[
    {title:'集团份额与同比',spec:{x:'GROUPF',show:'pct_total',extras:['sharechg','asp'],topX:12},why:'横条 = 各集团销量份额，右侧并列份额同比变化（pp）与均价。',depth:'exec'},
    {title:'品牌份额前 10',spec:{x:'BRAND',show:'pct_total',extras:['sharechg','asp'],topX:10},why:'销量份额最高的 10 个品牌，同步看份额增减与均价定位。',depth:'exec'},
    {title:'集团多维竞争力雷达',spec:{x:'GROUPF',chart:'radar',topX:6},why:'综合对比头部集团在销量、销额、均价、型号数与单产维度的均衡实力。',depth:'full'},
    {title:'集团份额 今年 vs 去年',spec:{x:'GROUPF',show:'pct_total',chart:'dumbbell',topX:10},why:'左点去年同期、右点本期，看出头部集团份额的扩张与收缩幅度。',depth:'full'},
    {title:'各集团均价',spec:{x:'GROUPF',measure:'asp',overlay:'share',topX:12},why:'柱 = 各集团均价，点 = 销量份额，评估定价定位与规模关系。',depth:'deep'},
  ],
  结构:()=>[
    {title:'分类结构与同比',spec:{x:'SEG',show:'pct_total',overlay:'sharechg'},why:'各细分品类占市场总量的份额及同比百分点变化。',depth:'exec'},
    {title:'分类销量增减拆解',spec:{x:'SEG',chart:'waterfall'},why:'瀑布图拆解去年同期至本期的销量净增减，锁定核心增长与拖累品类。',depth:'exec'},
    {title:'独立 / 嵌入式（F/B）结构与同比',spec:{x:'FB',show:'pct_total',extras:['sharechg','asp']},why:'对比独立式（FS）与嵌入式（BI）的份额变化与均价差距。',depth:'full'},
    {title:'集团 → 大类 → 结构多级流向',spec:{x:'GROUPF',chart:'parcats'},why:'平行类别多级流向，看头部集团在不同大类与安装结构间的核心布局。',depth:'full'},
    {title:'各分类里的集团构成',spec:{x:'SEG',s:'GROUPF',show:'pct_x',chart:'stackh',topS:6},why:'每个细分品类内部，各集团各占多少。',depth:'full'},
  ],
  价格:()=>[
    {title:'价格段结构与同比',spec:{x:'PB',show:'pct_total',overlay:'sharechg'},alt:{x:'PRICE'},why:'各价格段的销量占比与同比变动，识别消费升级或下移区间。',depth:'exec'},
    {title:'品类 × 价格段',spec:{x:'SEGG',s:'PB',chart:'bmatrix'},alt:{s:'ASP'},why:'实心圆 = 销额占比、虚线圈 = 销量占比，发现量少额多的高价值主战场。',depth:'full'},
    {title:'主要集团价格带密度对比',spec:{x:'GROUPF',chart:'density'},why:'同轴叠加主要集团的型号均价密度曲线，直看价格带正面重叠与错位空间。',depth:'full'},
    {title:'各品牌价格带',spec:{x:'BRAND',chart:'boxplot',topX:10},why:'箱线图对比头部品牌型号均价的中位数、四分位区间与高端离群款。',depth:'full'},
    {title:'各集团每升单价与均价',spec:{x:'GROUPF',measure:'wavg:PL',extras:['asp','share'],topX:10},alt:{measure:'wavg:PI'},why:'评估各集团单位容积溢价能力（€/L）与整体均价水平。',depth:'deep'},
  ],
  规格:()=>[
    {title:'总容积段结构与同比',spec:{x:'VOL',show:'pct_total',extras:['sharechg','asp']},why:'主流容积区间的份额及同比变化，验证大容量化趋势与溢价。',depth:'full'},
    {title:'高度段结构与同比',spec:{x:'HEIGHT',show:'pct_total',extras:['sharechg','asp']},why:'不同机身高度段的市场占比、增减趋势与均价梯度。',depth:'full'},
    {title:'宽度分布与同比',spec:{x:'WIDTH',show:'pct_total',extras:['sharechg','asp'],topX:12},why:'核心宽度规格（如 60cm / 70cm / 90cm）的占比演进与价格带差异。',depth:'full'},
    {title:'型号规格相关性矩阵',spec:{x:null,chart:'splom'},why:'多规格两两散点矩阵，一次性观察均价、销量、容积与高度的相关结构。',depth:'deep'},
  ],
  能效与配置:()=>[
    {title:'能效等级结构与同比',spec:{x:'EEC',show:'pct_total',extras:['sharechg','asp']},why:'欧洲能效标下各等级的份额迁徙与高能效均价溢价。',depth:'full'},
    {title:'核心卖点配置组合交集',spec:{x:null,chart:'upset'},why:'量化无霜、变频、0° 保鲜、显示屏、智能、制冰等高频卖点组合的市场覆盖规模。',depth:'full'},
    {title:'各集团的能效构成',spec:{x:'GROUPF',s:'EEC',show:'value',chart:'mekko',topX:8},why:'柱宽 = 集团规模、柱内 = 能效构成，识别高能效领先与落后阵营。',depth:'full'},
    {title:'噪音等级结构与同比',spec:{x:'NOISECLS',show:'pct_total',extras:['sharechg','asp']},why:'静音化趋势与不同噪音等级的均价表现。',depth:'deep'},
  ],
  外观:()=>[
    {title:'主流颜色结构与同比',spec:{x:'COLOR',show:'pct_total',extras:['sharechg','asp'],topX:10},why:'白色、不锈钢 / 银灰、黑色等色系的占比变动与溢价对比。',depth:'full'},
    {title:'门体材质结构与同比',spec:{x:'MATERIAL',show:'pct_total',extras:['sharechg','asp'],topX:10},alt:{x:'FRONT'},why:'主流门体材质与前面板装饰的市场结构与价格定位。',depth:'deep'},
  ],
  新品:()=>[
    {title:'上市年份结构与新品均价',spec:{x:'LAUNCHY',show:'pct_total',extras:['asp','models'],topX:10},why:'对比近年上市新品与老品的销量占比、型号数量与均价溢价。',depth:'full'},
    {title:'热销型号生命周期跨度',spec:{x:null,chart:'lifecycle'},why:'观察头部热销型号从首次活跃至最新有销量的在售时长。',depth:'full'},
    {title:'上市月龄段结构与均价',spec:{x:'AGE',show:'pct_total',extras:['asp']},why:'区分 6 个月内新品、1–2 年主力款与 3 年以上长青款的销量与定价。',depth:'deep'},
  ],
  铺货:()=>[
    {title:'各集团单型号产出与型号数',spec:{x:'GROUPF',measure:'upm',extras:['models','share'],topX:10},why:'评估各集团 SKU 精简度与爆款效率（高单产 = 少款高产，低单产 = 机海战术）。',depth:'full'},
    {title:'各集团加权铺货与份额',spec:{x:'GROUPF',measure:'wavg:DWGT',extras:['share','asp'],topX:10},alt:{measure:'models',extras:['upm','share']},why:'对比主要集团的渠道加权铺货广度与终端份额转化效率。',depth:'full'},
  ],
  重点:m=>{ if(!m.focus) return []; const fk=m.focus.field||'集团', fv=[].concat(m.focus.value)[0], v=[].concat(m.focus.value).join('、'), fl=[{field:fk,values:[].concat(m.focus.value),scope:'num'}];
    return [
      {title:`${v} 在各分类的份额`,spec:{x:'SEG',show:'pct_x',overlay:'sharechg',filters:fl},why:`${v} 在各细分品类的占有率及同比变动，识别优势与短板品类。`,depth:'exec'},
      {title:`${v} 和主要对手的份额变化`,spec:{x:fk,show:'pct_total',chart:'slope',topX:8,hl:fv},why:`去年同期 → 本期的份额斜率，突出 ${v} 与主要对手的走势。`,depth:'exec'},
      {title:`${v} 月度份额走势`,spec:{x:'T_M',show:'pct_x',chart:'line',period:{preset:'all'},filters:fl},why:`跟踪 ${v} 逐月市占率的波动与关键拐点。`,depth:'full'},
      m.multi&&{title:`${v} 在各市场的份额`,spec:{x:'COUNTRY',show:'pct_x',overlay:'sharechg',filters:fl},why:`对比 ${v} 在各国家的渗透率强弱与同比变化。`,depth:'full'},
      {title:`${v} 在各价格段的份额`,spec:{x:'PB',show:'pct_x',overlay:'sharechg',filters:fl},alt:{x:'PRICE'},why:`检视 ${v} 在低、中、高各价格带的竞争力与高端突破进度。`,depth:'full'},
      {title:`${v} 在独立 / 嵌入式的份额`,spec:{x:'FB',show:'pct_x',overlay:'sharechg',filters:fl},why:`对比 ${v} 在独立式与嵌入式两大安装结构的份额差距。`,depth:'deep'},
    ]; },
  型号:()=>[
    {title:'销量前 10 的型号',spec:{x:'BRAND',show:'pct_total'},view:'models',why:'统计范围内销量最高的 10 款标杆爆品及其均价、同比与型号 PI。',depth:'exec'},
    {title:'型号销量集中度',spec:{x:'MODEL',chart:'pareto',topX:0},why:'计算贡献 80% 销量所需的头部型号数量，判断长尾还是爆款主导。',depth:'full'},
  ],
};
const MODULE_NAMES=Object.keys(MODULES);
/* 默认期间：今年已有 3 个月以上数据 → 今年至今对比去年同期；否则去年全年 */
function defaultPeriod(){ const last=ymOfA(DS.baseA+lastIdx()), mon=last%100; return mon>=3?{preset:'ytd',text:`今年至今（${String(last).slice(0,4)}-01 至 ${ymText(last)}），对比去年同期`}:{preset:'lastyear',text:'去年全年，对比前年'}; }
function presetsOf(){ return ls.get('analysisPresets',[])||[]; }
function analysisPlan(c){
  const pre=c.preset?presetsOf().find(p=>p.name===c.preset):null; if(c.preset&&!pre) throw new Error(`没有名为「${c.preset}」的模板，现有：${presetsOf().map(p=>p.name).join('、')||'（无）'}`);
  const tier=c.tier||pre?.tier||'full'; if(!REPORT_TIERS[tier]) throw new Error(`没有档位「${tier}」，可选：${Object.keys(REPORT_TIERS).join(' / ')}`);
  const T=REPORT_TIERS[tier], explicit=c.modules||pre?.modules;
  const modules=[...new Set([].concat(explicit||T.modules).filter(Boolean).map(m=>MODULE_ALIAS[m]||m))]; const bad=modules.filter(m=>!MODULES[m]); if(bad.length) throw new Error(`没有模块「${bad.join('、')}」，可选：${MODULE_NAMES.join('、')}`);
  const focus=c.focus||pre?.focus||null, multi=c.multi!=null?!!c.multi:(!c.market&&mktCol()&&mktCol().labels.length>1&&CUR_MKT==='ALL');
  const drop=new Set([].concat(c.drop||pre?.drop||[])), list=[];
  modules.forEach(m=>MODULES[m]({multi,focus:m==='重点'?focus:null}).filter(Boolean).forEach(d=>{ if(T.depths.includes(d.depth)&&!drop.has(d.title)) list.push(Object.assign({module:m,chapter:CHAPTER_OF[m]},d)); }));
  [].concat(pre?.add||[],c.add||[]).forEach(a=>{ if(!a||!a.title||!a.spec) throw new Error('add 里每项要有 title 和 spec'); if(!drop.has(a.title)) list.push({module:'自定义',chapter:'自定义分析',title:a.title,spec:a.spec,view:a.view}); });
  if(modules.includes('重点')&&c.modules&&!focus) throw new Error('「重点」模块需要 focus，例如 {"field":"集团","value":"Haier"}');
  return {list,modules:modules.filter(m=>m!=='重点'||focus),focus,tier};
}
/* 报告页「全面诊断」与 analyzeMarket 共用同一份模块目录：返回报告章节定义 */
function buildModuleSections(o){
  const P=o.period||{preset:'lastyear'}, focus=o.focus&&o.focus.value?o.focus:null;
  let mods=o.modules&&o.modules.length?o.modules.filter(m=>focus||(MODULE_ALIAS[m]||m)!=='重点'):null;
  const plan=analysisPlan({tier:o.tier||'full',modules:mods,focus,multi:o.multi});
  return plan.list.map(d=>d.view==='models'
    ?{chapter:d.chapter,title:d.title,why:d.why,spec:{period:P,x:null},models:true}
    :{chapter:d.chapter,title:d.title,why:d.why,spec:Object.assign({period:P},d.spec),alt:d.alt});
}
const ACTIONS={
  analyzeMarket:async c=>{
    const plan=analysisPlan(c), dp=defaultPeriod(), per=c.period||{preset:dp.preset}, perText=c.period?null:dp.text;
    const scope=[].concat(c.scope||[]).map(f=>Object.assign({},f,{scope:'both'}));
    const mk=c.market&&!['ALL','全部','全部市场'].includes(c.market)?String(c.market):'';
    if(mk&&!(mktCol()&&mktCol().labels.includes(mk))) throw new Error(`数据里没有市场「${mk}」`);
    const name=String(c.folder||[mk||'全部市场',...scope.map(f=>[].concat(f.values||[]).join('/')),'多维分析'].filter(Boolean).join(' ')).trim();
    const fid=folderIdOf(name,true), f=folderOf(fid); if(f&&mk) f.market=mk;
    const saved=[], skipped=[];
    for(const d of plan.list){
      showLoading(`多维分析：${d.title}（${saved.length+skipped.length+1}/${plan.list.length}）`); await tick();
      const sp=s=>Object.assign({period:per},s,mk?{market:mk}:{},{filters:[...scope,...(s.filters||[])]});
      let r=applyView(sp(d.spec)); if(!r.ok&&d.alt) r=applyView(sp(Object.assign({},d.spec,d.alt)));
      if(r.ok&&d.spec.chart){ const why=chartWhyNot(d.spec.chart); if(why){ skipped.push(`${d.title}：这份数据画不了（${why}）`); continue; } }   // 3.5.0：小众图条件不满足时跳过，不悄悄换成普通图
      if(!r.ok){ skipped.push(`${d.title}：${r.errors.join('；')}`); continue; }
      let it=LIB.items.find(x=>(x.folder||null)===(fid||null)&&x.name===d.title);
      if(!it){ it={id:uid(),name:d.title,folder:fid,cfg:clone(STATE),onBoard:true}; LIB.items.push(it); } else { it.cfg=clone(STATE); it.onBoard=true; }
      if(d.chapter) it.chapter=d.chapter; if(d.why) it.why=d.why;   // 4.18：报告按章节分组并带「为什么看这张图」
      if(d.view==='models') it.view='models'; else delete it.view;
      saved.push(d.title);
    }
    saveLib(); renderPane(); hideLoading();
    if(!saved.length) throw new Error('一个分析都没有生成：'+skipped.join('；'));
    const out={message:`已在主题「${name}」生成 ${saved.length} 个分析并放到看板`+(skipped.length?`；跳过 ${skipped.length} 个`:''),folder:name,analyses:saved,skipped,modules:plan.modules,tier:plan.tier,focus:plan.focus||undefined,scope:scope.length?scope:undefined,periodNote:perText||JSON.stringify(per),
      customize:'想换维度：说要加 / 去掉哪些分析、换哪些模块（'+MODULE_NAMES.join('、')+'）、换档位 tier（'+Object.keys(REPORT_TIERS).map(k=>k+'='+REPORT_TIERS[k].label).join('、')+'）或限定范围；常用的组合可以存成自己的模板（savePreset）'};
    if(c.report===false) return out;
    const rp=await ACTIONS.buildReport({type:'folder',folder:name,title:c.title||name+'报告',formats:c.formats||[],show:false,focus:plan.focus||undefined,tier:plan.tier,lineups:c.lineups,includePk:c.includePk});
    return Object.assign(out,rp,{message:out.message+'；'+rp.message});
  },
  savePreset:c=>{ const n=String(need(c.name,'请给模板起个名字（name）')).trim(); analysisPlan({modules:c.modules,tier:c.tier,add:c.add,drop:c.drop,focus:c.focus||{field:'集团',value:'检查用'}});
    const p={name:n,modules:c.modules||null,tier:c.tier||null,add:c.add||[],drop:c.drop||[],focus:c.focus||null,updatedAt:new Date().toISOString()}; const list=presetsOf().filter(x=>x.name!==n); list.push(p); ls.set('analysisPresets',list); bridgeSyncInfo();
    return {message:`已保存多维分析模板「${n}」`,presets:list.map(x=>x.name)}; },
  listPresets:()=>({modules:MODULE_NAMES,tiers:Object.fromEntries(Object.entries(REPORT_TIERS).map(([k,v])=>[k,v.label])),presets:presetsOf(),defaultPeriod:defaultPeriod().text}),
  deletePreset:c=>{ const n=String(need(c.name,'请说明删除哪个模板（name）')); const list=presetsOf(); if(!list.some(x=>x.name===n)) throw new Error(`没有模板「${n}」`); ls.set('analysisPresets',list.filter(x=>x.name!==n)); bridgeSyncInfo(); return {message:`已删除模板「${n}」`}; },
  info:()=>({info:window.AnyD.info()}),
  library:()=>({library:libSummary()}),
  importCheck:()=>({check:LAST_CHECK}),
  /* ---- 常用分析 ---- */
  saveAnalysis:c=>{
    const fid=folderIdOf(c.folder,true), it={id:uid(),name:String(c.name||$('#chartTitle').textContent).trim(),folder:fid,cfg:clone(STATE),onBoard:!!c.onBoard};
    const vw=cardView(c.view); if(vw&&vw!=='chart') it.view=vw;
    LIB.items.push(it); ACTIVE_ITEM=it.id; saveLib(); renderPane();
    return {analysisId:it.id,message:`已保存「${it.name}」到「${folderName(fid)}」`+(it.view?`（看板上显示为${CARD_VIEW[it.view]}）`:'')+(it.onBoard?'，并放到看板':''),library:libSummary()};
  },
  updateAnalysis:c=>{ const it=c.name?findItem(c.name):LIB.items.find(x=>x.id===ACTIVE_ITEM); if(!it) throw new Error('请说明要用当前视图覆盖哪一条常用分析'); it.prevCfg=clone(it.cfg); it.cfg=clone(STATE); ACTIVE_ITEM=it.id; saveLib(); renderPane(); return {message:`已用当前视图更新「${it.name}」`}; },
  openAnalysis:c=>{ const it=findItem(c.name); setTab('explore'); applyItem(it); render(); return {message:`已打开「${it.name}」`}; },
  renameAnalysis:c=>{ const it=findItem(c.name), old=it.name; it.name=String(need(c.newName,'请给出新名称（newName）')).trim(); saveLib(); renderPane(); return {message:`「${old}」已改名为「${it.name}」`}; },
  moveAnalysis:c=>{ const it=findItem(c.name); it.folder=folderIdOf(c.folder,true); saveLib(); renderPane(); return {message:`「${it.name}」已移到「${folderName(it.folder)}」`,library:libSummary()}; },
  deleteAnalysis:c=>{ const it=findItem(c.name); trashItem(it); saveLib(); renderPane(); if(!$('#board').hidden) renderBoard(); return {message:`已删除「${it.name}」`,library:libSummary()}; },
  setOnBoard:c=>{ const it=findItem(c.name); it.onBoard=c.on!==false; { const vw=cardView(c.view); if(vw==='chart') delete it.view; else if(vw) it.view=vw; } saveLib(); renderPane(); if(!$('#board').hidden) renderBoard(); return {message:it.onBoard?`「${it.name}」已放到看板「${folderName(it.folder)}」`:`「${it.name}」已移出看板`}; },
  /* ---- 文件夹 ---- */
  createFolder:c=>{ const n=String(need(c.name,'请给出主题名称（name）')).trim(); if(LIB.folders.some(f=>f.name===n)) return {message:`主题「${n}」已存在`}; const folder=newFolder(n); saveLib(); renderPane(); return {folderId:folder.id,message:`已新建主题「${n}」`}; },
  renameFolder:c=>{ const f=folderOf(folderIdOf(c.name,false)); if(!f) throw new Error('「未归类」不能改名'); const old=f.name; f.name=String(need(c.newName,'请给出新名称（newName）')).trim(); saveLib(); renderPane(); return {message:`主题「${old}」已改名为「${f.name}」`}; },
  topicSettings:c=>{ const fid=folderIdOf(need(c.name,'请给出主题名（name）'),false), f=fid?folderOf(fid):null, bp=periodOf(fid);
    if(c.market!==undefined){ const m=c.market==='ALL'||c.market==='全部'||c.market==='全部市场'?'':String(c.market||''); if(m&&!(mktCol()&&mktCol().labels.includes(m))) throw new Error(`数据里没有市场「${m}」`); if(f) f.market=m; else LIB.looseMarket=m; }
    if(c.desc!==undefined){ if(f) f.desc=String(c.desc||''); else LIB.looseDesc=String(c.desc||''); }
    if(c.from&&c.to){ Object.assign(bp,{on:true,from:parseYM(c.from),to:parseYM(c.to)}); } if(c.period===false) bp.on=false;
    saveLib(); renderPane(); if(curTab()==='board') renderBoard(); return {message:`主题「${folderName(fid)}」：${topicLine(fid)||'不统一市场和期间'}`}; },
  copyTopic:c=>{ const fid=folderIdOf(need(c.name,'请给出要复制的主题（name）'),false); let rep=null;
    if(c.replace&&c.replace.from&&c.replace.to){ const fk=c.replace.field?fieldIndex().get(String(c.replace.field).trim().toLowerCase())||c.replace.field:null; const pr=topicFocusPairs(fid).find(([k,v])=>v===c.replace.from&&(!fk||k===fk)); if(!pr) throw new Error(`主题「${c.name}」的关注对象里没有「${c.replace.from}」`); rep={field:pr[0],from:pr[1],to:c.replace.to}; }
    const r=copyTopic(fid,{name:c.newName,market:c.market===undefined?undefined:(c.market==='ALL'?'':c.market),replace:rep}); if(curTab()==='board'){ BOARD_FOLDER=r.folder.id; renderBoard(); }
    return {message:`已复制为主题「${r.folder.name}」（${r.count} 条分析${rep?`，${r.replaced} 条换了关注对象`:''}）`,library:libSummary()}; },
  listTrash:()=>{ loadTrash(); return {trash:TRASH.map(t=>({kind:TKIND[t.kind],name:t.name,deletedAt:t.at}))}; },
  restoreTrash:c=>{ loadTrash(); const n=String(need(c.name,'请给出要恢复的名称（name）')); const t=TRASH.find(x=>x.name===n&&(!c.kind||TKIND[x.kind]===c.kind||x.kind===c.kind))||TRASH.find(x=>x.name.includes(n)); if(!t) throw new Error(`回收站里没有「${n}」`); return {message:restoreTrash(t)}; },
  deleteFolder:c=>{ const fid=folderIdOf(c.name,false); if(!fid) throw new Error('「未归类」不能删除'); const n=deleteFolder(fid,!!c.withItems); if(c.withItems) return {message:`已彻底删除主题「${c.name}」和里面的 ${n} 条分析`,library:libSummary()}; return {message:`已删除主题「${c.name}」，里面 ${n} 条分析移到「未归类」`}; },
  /* ---- 看板页 ---- */
  showBoard:c=>{ if(c.folder!=null) BOARD_FOLDER=folderIdOf(c.folder,false); setTab('board'); const fid=BOARD_FOLDER===undefined?null:BOARD_FOLDER;
    return {message:`已打开看板「${folderName(fid)}」`,board:{pages:boardTabs().map(folderName),cards:itemsIn(fid).filter(x=>x.onBoard).map(x=>x.name)}}; },
  showAnalysis:()=>{ setTab('explore'); return {message:'已回到分析页'}; },
  setBoardPeriod:c=>{ const fid=c.folder!=null?folderIdOf(c.folder,false):(BOARD_FOLDER===undefined?null:BOARD_FOLDER), bp=periodOf(fid);
    if(c.on===false){ bp.on=false; } else { const a=parseYM(c.from), b=parseYM(c.to||c.from); if(!a||!b) throw new Error('期间格式应为 from:"2025-01", to:"2025-12"'); Object.assign(bp,{on:true,from:Math.min(a,b),to:Math.max(a,b)}); }
    saveLib(); if(!$('#board').hidden) renderBoard(); return {message:bp.on?`看板「${folderName(fid)}」统一期间：${ymText(bp.from)} – ${ymText(bp.to)}`:`看板「${folderName(fid)}」取消统一期间`}; },
  /* ---- 导出（写到共享文件夹里，智小能可以直接把文件发给用户） ---- */
  exportHitlist:async c=>{ const r=await exportHitlist(c.format||'xlsx'); if(!r) throw new Error('没有可导出的数据'); return {message:`已导出 hitlist DB 表（${r.years.join('、')}，${nf0.format(r.rows)} 行，${r.cols} 列）`,files:r.path?[r.path]:[],years:r.years,rows:r.rows,cols:r.cols,extraCols:r.extra}; },   // 4.0.0
  exportFile:async c=>{   // 写到 AnyD导出/<文件夹>/<类型>/，文件名 = 所选维度
    const kind=c.kind||'png'; let name, blob, folder=c.folder!=null?String(c.folder):ctxFolder();
    const base=c.name?String(c.name).replace(/\.(png|xlsx|csv|json|html)$/i,''):dimName();
    if(kind==='png'){ blob=await chartBlob(); if(!blob) throw new Error('当前视图没有图（表格或单个数字视图），可以导出 xlsx / csv'); name=base+'.png'; }
    else if(kind==='xlsx'){ if(typeof ensureXLSX==='function') await ensureXLSX(); blob=b64Blob(window.AnyD.xlsx(),XLSX_TYPE); name=base+'.xlsx'; }
    else if(kind==='csv'){ blob=new Blob(['﻿'+csvOf(tableMatrix())],{type:'text/csv'}); name=base+'.csv'; }
    else if(kind==='models'){ const mr=modelRank(STATE,[]); if(!mr) throw new Error('数据里没有型号列'); const keep=MB.rows; MB.rows=mr.rows; const m=modelMatrix(); MB.rows=keep; blob=new Blob(['﻿'+csvOf(m)],{type:'text/csv'}); name='型号榜_'+base+'.csv'; }
    else if(kind==='library'){ const fid=c.folder!=null?folderIdOf(c.folder,false):undefined; const folders=fid===undefined?LIB.folders:fid?[folderOf(fid)]:[], items=fid===undefined?LIB.items:itemsIn(fid);
      blob=new Blob([JSON.stringify({type:'gfk-dashboard-lib',version:2,ruleHash:ruleHash(),exportedAt:new Date().toISOString(),folders:folders.map(f=>({id:f.id,name:f.name,desc:f.desc||'',market:f.market||'',period:f.period||{on:false}})),items:items.map(x=>({name:x.name,folder:x.folder,cfg:x.cfg,onBoard:!!x.onBoard,view:x.view||undefined}))},null,1)],{type:'application/json'});
      name=(c.name?base:'常用分析_'+(fid===undefined?'全部':folderName(fid)))+'.json'; folder=fid===undefined?'':folderName(fid); }
    else if(kind==='template'){ const wb=await templateWorkbook(); blob=new Blob([XLSX.write(wb,{type:'array',bookType:'xlsx'})],{type:XLSX_TYPE}); name=c.name?base+'.xlsx':TPL_NAME; folder=''; }
    else if(kind==='withData'){ const html=await buildDataHtml(); blob=new Blob([html],{type:'text/html'}); name=(c.name?base:'AnyD_含数据')+'.html'; folder=''; }
    else throw new Error('kind 只能是 png / xlsx / csv / models / library / withData / template');
    const path=await saveExport(kind,folder,name,blob); return {message:`已导出到共享文件夹：${path}`,file:path,size:blob.size};
  },
  exportFolder:async c=>{ const r=await exportFolderAll(c.folder,c.kinds); return {message:`已导出「${r.folder}」的 ${r.files.length} 个文件`,folder:r.folder,files:r.files}; },
  buildReport:async c=>{
    if(WEB?.busy)await WEB.queue.progress('更新报告内容…');
    const o={type:c.type||(c.folder&&!c.sections&&!c.items?'folder':c.sections||c.items?'custom':'full'),title:c.title,folder:c.folder,folderId:c.folderId,items:c.items,sections:c.sections,period:c.period,focus:c.focus,summary:c.summary,texts:c.texts,tier:c.tier,modules:c.modules,lineups:c.lineups,includePk:c.includePk};
    const ex=c.title&&REPORTS.find(x=>x.name===c.title),hasText=c.texts!=null||c.summary!=null;
    /* 补解读：同一份报告、数据没变时直接沿用上次的图和数字，只换解读文字，不再重画全部图表 */
    const reuse=hasText&&ex&&ex.frozen&&c.sourceToken&&ex.sourceToken===c.sourceToken&&ex.dataSig===dataSig();
    let rp;
    if(reuse){ rp=clone(ex.frozen); rp.title=ex.name; rp.sourceToken=ex.sourceToken; rp.provenance=ex.provenance; rp.type=ex.type||rp.type; rp.historical=false;
      rp.summary=c.summary!=null?c.summary:(ex.summary||''); rp.sections.forEach((sec,i)=>{ sec.text=c.texts!=null?textFor(c.texts,i,sec.title):((ex.texts||{})[sec.title]||''); }); }
    else rp=await makeReport(o);
    if(hasText&&(!c.sourceToken||c.sourceToken!==rp.sourceToken||!ex||ex.sourceToken!==c.sourceToken)){const e=new Error('解读来源不匹配：请先生成报告，使用返回的 sourceToken 和同一个报告标题补充解读');e.code='REPORT_SOURCE';throw e;}
    if(!hasText&&ex&&ex.sourceToken===rp.sourceToken){rp.summary=ex.summary||'';rp.sections.forEach(sec=>sec.text=(ex.texts||{})[sec.title]||'');}
    const rr=upsertReport(o,rp);if(WEB?.busy)await WEB.queue.progress('生成 HTML 报告…');rp.html=reportHtml(rp);LAST_REPORT=rp;const files=await saveReport(rp,c.formats||['html','doc']);
    if(c.show!==false){await openReportById(rr.id);setTab('report');window.scrollTo(0,0);}
    return Object.assign({message:`已生成报告「${rp.title}」（${rp.sections.length} 节）`,files,reportId:rr.id},reportBrief(rp));
  },
  buildStrategyReport:async c=>{
    c=c||{};
    if(WEB?.busy)await WEB.queue.progress('计算市场引领策略台账…');
    const hasNarrative=!!(c.narrative&&typeof c.narrative==='object');
    const ex=c.title&&REPORTS.find(x=>x.name===c.title&&x.type==='strategy');
    let rp;
    if(hasNarrative){
      if(!c.sourceToken||!ex||ex.sourceToken!==c.sourceToken){
        const e=new Error('策略报告来源不匹配：请先不带 narrative 调用 buildStrategyReport 获取 sourceToken 与 metrics，再携带同一个 title 与 sourceToken 写回终版');
        e.code='REPORT_SOURCE'; throw e;
      }
      rp=await makeStrategyReport({params:Object.assign({},ex.frozen&&ex.frozen.strategy?ex.frozen.strategy.params:{},c.params||c),narrative:c.narrative,title:c.title,folder:c.folder});
    }else{
      rp=await makeStrategyReport({params:c.params||c,title:c.title,folder:c.folder});
    }
    const rr=upsertReport({type:'strategy',params:rp.strategy.params,folder:rp.folder},rp);
    if(hasNarrative) rr.strategyEdits=undefined;
    rp.html=strategyReportHtml(rp); LAST_REPORT=rp;
    const files=await saveReport(rp,c.formats||[]);
    if(c.show!==false){await openReportById(rr.id);setTab('report');window.scrollTo(0,0);}
    const st=rp.strategy;
    return {
      message:`已生成引领策略报告「${rp.title}」（四道验算 ${st.audit.passCount}/4 通过）`,
      reportId:rr.id, title:rp.title, sourceToken:rp.sourceToken, files,
      audit:st.audit, metrics:st.metrics,
    };
  },
  listReports:()=>({reports:REPORTS.map(r=>({name:r.name,type:RTYPE[r.type],folder:r.folder,updatedAt:r.updatedAt,hasText:!!(r.summary||Object.keys(r.texts||{}).length)}))}),
  showReport:async c=>{ const r=findReport(c.name); await openReportById(r.id); setTab('report'); window.scrollTo(0,0); return Object.assign({message:`已在「报告」页打开「${r.name}」`},REPORT_LIVE&&!REPORT_LIVE.error?reportBrief(REPORT_LIVE):{}); },
  exportReport:async c=>{ const r=findReport(c.name), rp=await staticReport(r), fm=c.formats||['html','doc']; LAST_REPORT=rp; const files=await saveReport(rp,fm); return {message:`已导出「${r.name}」`,files}; },
  deleteReport:c=>{ const r=findReport(c.name); deleteReport(r,false); return {message:`已删除报告「${r.name}」`}; },
  /* ---- 导入（文件需先放进共享文件夹） ---- */
  importData:async c=>{
    const names=[].concat(need(c.files,'请给出共享文件夹里的数据文件名（files）')), files=[];
    for(const n of names){ try{ files.push(await (await BRIDGE.dir.getFileHandle(n)).getFile()); }catch(e){ throw new Error(`共享文件夹里没有「${n}」`); } }
    const ck=await handleFiles(files,{mode:c.mode==='replace'?'replace':'accumulate',interactive:false,silent:true});   // 4.0.0：默认累积导入（同国家同月份替换）；mode:"replace" 替换全部
    if(!ck||!ck.ok){ const why=(ck&&ck.skipped.join('；'))||'未知原因'; throw new Error('没有导入任何数据：'+why+(/表头|必需的列/.test(why)?'。表头认不出来的表，请在工作台里点「导入数据」手动导入，会弹出窗口对应列名（对应关系可以记住，之后再用智小能导入同样表头的表就能直接认出）':'')); }
    return {message:`已导入 ${nf0.format(ck.added)} 行（共 ${nf0.format(ck.rows)} 行）`,check:ck,info:window.AnyD.info()};
  },
  importLibrary:async c=>{
    const n=need(c.file,'请给出共享文件夹里的常用分析 json 文件名（file）'); let o;
    try{ o=JSON.parse(await (await (await BRIDGE.dir.getFileHandle(n)).getFile()).text()); }catch(e){ throw new Error(`读不了「${n}」：${e.message}`); }
    checkImportedLibrary(o);
    const map={}; (o.folders||[]).forEach(f=>{ const ex=LIB.folders.find(x=>x.name===f.name); if(ex){ map[f.id]=ex.id; return; } const nf=newFolder(f.name); nf.desc=f.desc||''; nf.market=f.market||''; if(f.period) nf.period=f.period; map[f.id]=nf.id; });
    o.items.forEach(x=>x&&x.cfg&&LIB.items.push(Object.assign({id:uid(),name:x.name||'未命名',folder:x.folder?map[x.folder]||null:null,cfg:x.cfg,onBoard:!!x.onBoard},CARD_VIEW[x.view]&&x.view!=='chart'?{view:x.view}:{})));
    saveLib(); renderPane(); return {message:`已导入 ${o.items.length} 条常用分析`,library:libSummary()};
  },
  /* ---- 分类口径、显示 ---- */
  listRulesets:()=>({rulesets:allRulesets().map(r=>({name:r.name,builtin:!!r.builtin,current:RULESET.id===r.id}))}),
  setRuleset:c=>{ const n=String(need(c.name,'请给出分类口径名称（name）')).trim(); const rs=allRulesets().find(r=>r.name===n)||allRulesets().find(r=>r.name.includes(n)); if(!rs) throw new Error(`找不到分类口径「${n}」`); setRuleset(rs,true); render(); return {message:`分类口径已切换为「${rs.name}」`}; },
  setTheme:c=>{ const t=c.theme==='dark'||c.theme==='深色'?'dark':'light'; document.documentElement.dataset.theme=t; ls.set('theme',t); if(typeof syncDesktopTheme==='function') syncDesktopTheme(); rerenderAll(); return {message:t==='dark'?'已切换为深色':'已切换为浅色'}; },
  setUnit:c=>{ UNIT=c.unit==='M'||c.unit==='M€'?'M':'auto'; ls.set('unit',UNIT); rerenderAll(); return {message:UNIT==='M'?'金额单位：M€（百万欧元）':'金额单位：€'}; },
  resetView:()=>{ STATE=normCfg(clone(DEFAULT)); ACTIVE_ITEM=null; setTab('explore'); render(); return {message:'已恢复默认视图'}; },
  /* ---- 型号榜 ---- */
  showModels:c=>{ if(c.measure!=null){ const v=String(c.measure); if(!['units','eur'].includes(v)) throw new Error('measure 只能是 units（销量）或 eur（销售额）'); if(v==='eur'&&!DS.cols.EUR) throw new Error('数据里没有销售额列，不能按销售额看型号'); MB.sort={k:v==='eur'?'e':'u',dir:-1}; MB.fam=v==='eur'?'e':'u'; }   /* 3.8.0：只决定型号榜排序，不改分析页的指标 */ setTab('explore'); MB.q=c.search!=null?String(c.search):MB.q; MB.limit=100; if(c.model){ MB.q=String(c.model); MB.sel=String(c.model); } setBT('models'); $('#modelPane').scrollIntoView({block:'start'});
    return {message:'已打开型号榜'+(MB.q?`（搜索「${MB.q}」）`:''),count:MB.rows?MB.rows.length:0,excluded:(()=>{ const r=modelRank(Object.assign({},STATE,{measure:'units'}),[]); return r&&r.excluded?{models:r.excluded.labels,unitShare:+r.excluded.share.toFixed(4)}:undefined; })(),measure:MB.fam==='e'?'eur':'units',top:(MB.rows||[]).slice(0,10).map(r=>{ const o=modelRow(r,{measure:MB.fam==='e'?'eur':'units',hasE:!!DS.cols.EUR}); delete o.集团; return o; })}; },
  showTable:()=>{ setTab('explore'); setBT('table'); return {message:'已切换到数据表'}; },
  /* ---- 新品布局（EU EPREL 雷达 / 主动盯盘预警 / 立项草案） ---- */
  importEprel:async c=>{
    const names=[].concat(need(c.files||c.file,'请给出共享文件夹里的 EPREL 文件名（files 或 file）')), files=[];
    for(const n of names){ try{ files.push(await (await BRIDGE.dir.getFileHandle(n)).getFile()); }catch(e){ throw new Error(`共享文件夹里没有「${n}」`); } }
    const res=await importEprelFiles(files,{silent:true});
    if(c.show!==false) setTab('npd');
    const cache=computeNpdCache();
    return {message:`已导入 EPREL 备案数据：新增 ${res.added} 款，更新 ${res.updated} 款（库内共 ${res.total} 款）`,added:res.added,updated:res.updated,total:res.total,unlaunched:cache?cache.diff.records.filter(r=>r.status==='unlaunched').length:0,highAlerts:cache?cache.activeAlerts.filter(a=>a.severity==='high').length:0};
  },
  listNpdRadar:c=>{
    const cache=computeNpdCache();
    if(!cache) throw new Error('当前暂无可分析的 GfK / EPREL 数据');
    if(c&&c.show) setTab('npd');
    const unlaunched=cache.diff.records.filter(r=>r.status==='unlaunched'&&(!c?.group||r.group===c.group)&&(!c?.seg||r.seg===c.seg));
    const platforms=cache.platforms.filter(p=>p.hasUnlaunched&&(!c?.group||p.group===c.group)&&(!c?.seg||p.seg===c.seg));
    return {
      message:`EPREL 雷达共 ${cache.diff.records.length} 款，未上盘新品 ${unlaunched.length} 款（${platforms.length} 平台），活跃预警 ${cache.activeAlerts.length} 条`,
      summary:{total:cache.diff.records.length,unlaunched:unlaunched.length,platforms:platforms.length,unreadHigh:cache.unreadHigh,unreadAll:cache.unreadAll,leadMedianMonths:cache.diff.overallLead.median},
      alerts:cache.activeAlerts.slice(0,15).map(a=>({id:a.id,severity:a.severity,rule:a.ruleLabel,group:a.group,seg:a.seg,title:a.title,models:a.models.slice(0,4),date:a.date})),
      topOpportunities:(cache.matrix.rows||[]).slice(0,8).map(o=>({seg:o.seg,band:o.band,score:o.score,ourShare:o.ourShare,leaderGroup:o.leaderGroup,rivalPlatforms:o.rivalPlatforms})),
      unlaunchedTop:unlaunched.slice(0,30).map(r=>({group:r.group,brand:r.brand,model:r.model,seg:r.seg,fb:r.fb,eec:r.eec,kwh:r.kwh,vol:r.vol,noise:r.noise,dims:r.heightMm&&r.widthMm?`${r.heightMm}×${r.widthMm}×${r.depthMm||''}`:'',eprelId:r.eprelId,date:r.marketDate})),
      concepts:(NPD.concepts||[]).map(x=>({id:x.id,name:x.name,seg:x.seg,eec:x.eec,vol:x.vol,noise:x.noise,targetAsp:x.targetAsp,score:x.score})),
    };
  },
  saveNpdConcept:c=>{
    const name=String(need(c.name,'请给出新品立项草案名称（name）')).trim();
    const seg=String(need(c.seg,'请给出目标分类（seg）')).trim();
    const cache=computeNpdCache();
    const draft={
      id:c.id||('npd_'+uid()), name, seg,
      fb:c.fb==='BI'?'BI':'FS', band:c.band||'', market:c.market||'ALL',
      ourGroup:c.ourGroup||NPD.rules.ourGroup||'Haier',
      eec:c.eec||'A', kwh:Number(c.kwh)||112, noise:Number(c.noise)||34, vol:Number(c.vol)||385,
      widthMm:Number(c.widthMm)||595, heightMm:Number(c.heightMm)||2010, depthMm:Number(c.depthMm)||665,
      targetAsp:Number(c.targetAsp)||799, benchmarkModel:c.benchmarkModel||'', notes:c.notes||'',
      updatedAt:new Date().toISOString(),
    };
    const ev=AnyDNpd.scoreConcept(draft,DS,RULESET,cache.diff);
    draft.score=ev.total;
    const i=NPD.concepts.findIndex(x=>x.id===draft.id||x.name===draft.name);
    if(i>=0) NPD.concepts[i]=draft; else NPD.concepts.unshift(draft);
    saveNpd();
    if(c.show!==false){ NPD_UI.subtab='definer'; NPD_UI.draft=clone(draft); NPD_UI.editingConceptId=draft.id; setTab('npd'); }
    return {message:`已保存新品立项草案「${draft.name}」（竞争力 ${ev.total}/100）`,concept:draft,evaluation:{total:ev.total,priceIndex:ev.priceIndex,dims:ev.dims,verdict:ev.verdict}};
  },
  addWatchSite:c=>{
    const url=String(need(c.url,'请给出关注网站 URL（url）')).trim();
    if(!/^https?:\/\//i.test(url)) throw new Error('url 必须以 http:// 或 https:// 开头');
    const sites=Array.isArray(NPD.watchSites)?NPD.watchSites:(NPD.watchSites=[]);
    let site=sites.find(s=>s.url===url||(c.name&&s.name===c.name));
    if(site){
      Object.assign(site,{name:c.name||site.name,url,siteType:c.siteType||site.siteType||'custom',groupHint:c.groupHint??site.groupHint,brandHint:c.brandHint??site.brandHint,modelRegex:c.modelRegex??site.modelRegex,enabled:c.enabled!==false});
    }else{
      site={id:'ws_'+uid(),name:c.name||url.replace(/^https?:\/\/(www\.)?/i,'').split('/')[0],url,siteType:c.siteType||'custom',groupHint:c.groupHint||'',brandHint:c.brandHint||'',modelRegex:c.modelRegex||'',enabled:c.enabled!==false,lastCheckedAt:null,lastStatus:'idle',lastSummary:'',lastError:''};
      sites.unshift(site);
    }
    saveNpd();
    if(c.show!==false){ NPD_UI.subtab='sites'; setTab('npd'); }
    return {message:`已保存关注竞品网站「${site.name}」`,site,totalSites:sites.length};
  },
  ingestWebModels:c=>{
    const siteName=String(c.siteName||c.name||'智小能抓取站点').trim();
    const siteUrl=String(c.siteUrl||c.url||'').trim();
    const sites=Array.isArray(NPD.watchSites)?NPD.watchSites:(NPD.watchSites=[]);
    let site=sites.find(s=>(siteUrl&&s.url===siteUrl)||s.name===siteName);
    if(!site){
      site={id:'ws_'+uid(),name:siteName,url:siteUrl,siteType:c.siteType||'retail',groupHint:c.groupHint||'',brandHint:c.brandHint||'',modelRegex:c.modelRegex||'',enabled:true,lastCheckedAt:null,lastStatus:'idle',lastSummary:'',lastError:''};
      sites.unshift(site);
    }
    const payload=Array.isArray(c.models)?c.models:(c.html||c.text||'');
    if(!payload||(typeof payload==='string'&&!payload.trim())||(Array.isArray(payload)&&!payload.length)){
      throw new Error('请提供网页 html/text 或已提取的 models 数组');
    }
    const stat=ingestSiteContent(site,payload,{silent:true,skipUndo:true});
    if(c.show!==false){ NPD_UI.subtab='catalog'; NPD_UI.catStatus='unlaunched'; setTab('npd'); }
    return Object.assign({message:`已从「${site.name}」摘取 ${stat.total} 款，其中库中无同款新品 ${stat.novel} 款（新入池 ${stat.added}，跨源补全 ${stat.updated}）`,site:site.name},stat);
  },
  /* ---- 16:9 规划页（智小能全链路规划事实读取与结论自动写回） ---- */
  getPlanContext:c=>{
    if(typeof ensurePlanLoaded==='function') ensurePlanLoaded();
    if(typeof AnyDPlan==='undefined'||!PLAN) throw new Error('规划页模块未加载');
    if(c&&(c.market||c.seg||c.year||c.periodMode||c.entityAxis||c.ourGroup||Array.isArray(c.rivalGroups)||Array.isArray(c.priceEdges))){
      const sc=PLAN.scope||(PLAN.scope=AnyDPlan.pickScopeDefaults(DS));
      if(c.market) sc.market=c.market;
      if(c.seg) sc.seg=c.seg;
      if(c.year) sc.year=Number(c.year)||sc.year;
      if(['ytd','full','mat'].includes(c.periodMode)) sc.periodMode=c.periodMode;
      if(['group','brand'].includes(c.entityAxis)) sc.entityAxis=c.entityAxis;
      if(c.ourGroup) sc.ourGroup=String(c.ourGroup).trim();
      if(Array.isArray(c.priceEdges)&&c.priceEdges.length) sc.priceEdges=c.priceEdges.map(Number).filter(n=>Number.isFinite(n)&&n>0).sort((a,b)=>a-b);
      if(Array.isArray(c.rivalGroups)&&c.rivalGroups.length){ sc.rivalGroups=c.rivalGroups.filter(Boolean); sc.groups=[sc.ourGroup||'Haier',...sc.rivalGroups]; }
      const sl=planActiveSlide();
      if(sl&&sl.template==='roadmap') AnyDPlan.syncRoadmapSlideToScope(sl,DS,RULESET,NPD,sc,{applyLocalDraft:false});
      if(typeof savePlanDeck==='function') savePlanDeck();
    }
    const factPack=AnyDPlan.buildPlanFactPack(PLAN,DS,RULESET,NPD);
    return {message:`已导出规划事实包：${factPack.market} · ${factPack.seg} · ${factPack.periodLabel}（${factPack.priceBands.length} 价位段，对手 ${factPack.rivalGroups.join('/')}）`,factPack};
  },
  applyPlanInsights:c=>{
    if(typeof ensurePlanLoaded==='function') ensurePlanLoaded();
    if(typeof AnyDPlan==='undefined'||!PLAN) throw new Error('规划页模块未加载');
    const sl=(c.slideId&&PLAN.slides.find(x=>x.id===c.slideId))||PLAN.slides.find(x=>x.template==='roadmap')||planActiveSlide();
    if(!sl) throw new Error('未找到可写回的规划页');
    if(typeof planPushUndo==='function') planPushUndo('智小能写回规划结论');
    const updated=AnyDPlan.applyPlanInsightsPayload(sl,c,{ds:DS,ruleset:RULESET,npd:NPD});
    if(!updated.length) throw new Error('请至少提供 persona / conclusions / targetBar / target27 / futureLineup / issues 中任意一项');
    PLAN.activeSlideId=sl.id;
    if(typeof savePlanDeck==='function') savePlanDeck();
    if(c.show!==false){ setTab('plan'); if(typeof renderPlanTab==='function') renderPlanTab(); }
    return {message:`已由智小能写回规划页「${sl.name}」：${updated.join('、')}`,slideId:sl.id,updated};
  },
};
/* ===== END 06-bridge-actions.js ===== */
