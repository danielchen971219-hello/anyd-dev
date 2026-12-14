/* ===== BEGIN 01-core.js ===== */
/* AnyD 应用模块 · 01-core.js — DOM 工具、存储封装、说明文案、全局 STATE 与分类口径基础 */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
function h(tag,attrs,...kids){
  const e=document.createElement(tag);
  if(attrs) for(const [k,v] of Object.entries(attrs)){
    if(v==null||v===false) continue;
    if(k==='class') e.className=v; else if(k==='html') e.innerHTML=v; else if(k==='style') e.style.cssText=v;
    else if(k.startsWith('on')&&typeof v==='function') e[k]=v; else e.setAttribute(k,v===true?'':v);
  }
  for(const c of kids.flat()){ if(c==null||c===false) continue; e.append(c.nodeType?c:document.createTextNode(String(c))); }
  return e;
}
const uid=()=>Math.random().toString(36).slice(2,9);
const numOrNull=v=>v===''||v==null||!Number.isFinite(+v)?null:+v;
function debounce(fn,ms=90){
  let t=0;
  return function(...args){
    clearTimeout(t);
    t=setTimeout(()=>fn.apply(this,args),ms);
  };
}
const tipEl=t=>h('span',{class:'i','data-tip':t,tabindex:'0'},'?');
/* v4.17 极简线性 SVG 图标系统（16×16 stroke=currentColor，零外链替代彩色 Emoji） */
const UI_IC={
  folder:'<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.5h4.5A1.5 1.5 0 0 1 14 6v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12z"/>',
  pin:'<path d="M9.5 2.5L13.5 6.5L11 9l-1.5-.5L6.5 11.5l-2-2L7.5 6.5L7 5z"/><path d="M5.5 10.5L2.5 13.5"/>',
  sliders:'<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/><circle cx="5.5" cy="4.5" r="1.4" fill="var(--surface)"/><circle cx="10.5" cy="8" r="1.4" fill="var(--surface)"/><circle cx="6.5" cy="11.5" r="1.4" fill="var(--surface)"/>',
  expand:'<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>',
  sidebar:'<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M9.5 2.5v11"/>',
  image:'<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><circle cx="5.8" cy="6.2" r="1.1"/><path d="M14 10.5l-3.2-3.2-4.8 4.8"/>',
  slides:'<rect x="2" y="2.5" width="12" height="8.5" rx="1.5"/><path d="M8 11v2.5M5.2 13.5h5.6"/>',
  copy:'<rect x="5.5" y="5.5" width="8" height="8" rx="1.3"/><path d="M10.5 5.5V3.8A1.3 1.3 0 0 0 9.2 2.5H3.8A1.3 1.3 0 0 0 2.5 3.8v5.4a1.3 1.3 0 0 0 1.3 1.3h1.7"/>',
  spark:'<path d="M8 1.8l1.4 4.2 4.2 1.4-4.2 1.4L8 13l-1.4-4.2-4.2-1.4 4.2-1.4z"/>',
  bolt:'<path d="M9 1.8L3.5 9h4.2L7 14.2 12.5 7H8.3z"/>',
  undo:'<path d="M4.5 6.5H10a3.5 3.5 0 1 1 0 7H7.5"/><path d="M6.8 4L4.2 6.5 6.8 9"/>',
  redo:'<path d="M11.5 6.5H6a3.5 3.5 0 1 0 0 7h2.5"/><path d="M9.2 4l2.6 2.5-2.6 2.5"/>',
  reset:'<path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4L3 6.2"/><path d="M3 2.8v3.4h3.4"/>',
  present:'<rect x="2" y="3" width="12" height="8.5" rx="1.5"/><path d="M6.8 5.6l3 1.7-3 1.7z" fill="currentColor" stroke="none"/><path d="M8 11.5v2M5.5 13.5h5"/>',
  globe:'<circle cx="8" cy="8" r="5.8"/><path d="M2.2 8h11.6M8 2.2c1.8 1.7 1.8 9.9 0 11.6M8 2.2c-1.8 1.7-1.8 9.9 0 11.6"/>',
  trophy:'<path d="M5 2.5h6v3.5a3 3 0 0 1-6 0zM5 3.8H2.8a1.2 1.2 0 0 0 0 2.4H5M11 3.8h2.2a1.2 1.2 0 0 1 0 2.4H11M8 9v3.5M5.5 13.5h5"/>',
  trend:'<path d="M2.2 11.8l3.5-3.8 2.8 2.2 5.3-6"/><path d="M10.5 4.2h3.3v3.3"/>',
  grid:'<rect x="2.2" y="2.2" width="4.8" height="4.8" rx="1"/><rect x="9" y="2.2" width="4.8" height="4.8" rx="1"/><rect x="2.2" y="9" width="4.8" height="4.8" rx="1"/><rect x="9" y="9" width="4.8" height="4.8" rx="1"/>',
  wave:'<path d="M2 11.5c2 0 2.8-6.5 4.8-6.5s2.8 6.5 4.8 6.5c1 0 1.7-1.5 2.4-3"/>',
  target:'<circle cx="8" cy="8" r="5.8"/><circle cx="8" cy="8" r="3"/><circle cx="8" cy="8" r=".9" fill="currentColor" stroke="none"/>',
  flow:'<path d="M2.5 4h3c2 0 2 4 4.5 4h3.5M2.5 12h3c2 0 2-4 4.5-4h3.5"/>',
  link:'<path d="M6.8 9.2l2.4-2.4M5.4 10.6a2.6 2.6 0 0 1 0-3.7l1.5-1.5a2.6 2.6 0 0 1 3.7 3.7l-.7.7M10.6 5.4a2.6 2.6 0 0 1 0 3.7l-1.5 1.5a2.6 2.6 0 0 1-3.7-3.7l.7-.7"/>',
  help:'<circle cx="8" cy="8" r="5.8"/><path d="M6.3 6.2a1.8 1.8 0 0 1 3.4.7c0 1.1-1.7 1.4-1.7 2.4"/><circle cx="8" cy="11.6" r=".6" fill="currentColor" stroke="none"/>',
  theme:'<circle cx="8" cy="8" r="5.6"/><path d="M8 2.4v11.2a5.6 5.6 0 0 0 0-11.2z" fill="currentColor" stroke="none"/>',
  gear:'<circle cx="8" cy="8" r="2.2"/><path d="M8 2.2v1.4M8 12.4v1.4M2.2 8h1.4M12.4 8h1.4M3.9 3.9l1 1M11.1 11.1l1 1M12.1 3.9l-1 1M4.9 11.1l-1 1"/>',
  search:'<circle cx="7.2" cy="7.2" r="4.6"/><path d="M10.7 10.7L13.8 13.8"/>',
};
const uiIc=(k,sz=14)=>UI_IC[k]?`<svg class="ui-ic" width="${sz}" height="${sz}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI_IC[k]}</svg>`:'';
const uiIcEl=(k,sz=14)=>h('span',{class:'ui-ic-w','aria-hidden':'true',html:uiIc(k,sz)});
/* 「带数据的工作台」：数据随文件附带（gfk-embedded-*），本地存储按导出编号单独一套 */
const EMB=(()=>{ const m=document.getElementById('gfk-embedded-meta'); if(!m) return null; try{ return JSON.parse(m.textContent); }catch(e){ return null; } })();
let WEB=null;
let RULE_POLICY=null;
/* 2.9.0：设置和数据按「工作台所在位置」分开存。双击打开的 html 在浏览器眼里都是同一个网站（file://），
   以前所有文件夹里的工作台共用一套设置；现在按 html 所在文件夹的路径分开，新文件夹打开是干净的。
   授权文件夹后，设置和数据以文件夹里的 AnyD数据/ 为准（移动、改名、换电脑都不丢）。
   深浅色、新手引导开关 这类界面偏好所有位置共用。 */
const LOC=(()=>{ try{ const u=new URL(location.href), path=decodeURIComponent(u.pathname), dir=path.replace(/\/[^\/]*$/,''), parts=dir.split('/').filter(Boolean);
  return {key:u.protocol+'//'+u.host+dir, dir:(u.host?u.host:'')+dir, file:path.split('/').pop()||'', folder:parts[parts.length-1]||''}; }catch(e){ return {key:'',dir:'',file:'',folder:''}; } })();
const NS=EMB?'':'p'+AnyDVersion.sha256(LOC.key||'default').slice(0,12);
const LSP=EMB?`gfk34x-${EMB.id}-`:`gfk35-${NS}-`, DSKEY=EMB?`dataset-${EMB.id}`:`dataset-${NS}`;
const UI_KEYS=new Set(['theme','onboardOff','hasUsedFolder','imageExport','imageExportAsk','boardNavCollapsed','reportNavCollapsed','explorePaneCollapsed','exploreFactsCollapsed','modelAllCols','modelFullTable','tableExpanded','lineupCardPrefs','exportAskSave','overviewShareMode']), UIP='gfk-ui-';
const MEM=new Map();   // 示例模式（没选工作文件夹）时的设置：只在内存里，关掉页面就丢
const ls={ get(k,d){ try{ if(UI_KEYS.has(k)){ const v=localStorage.getItem(UIP+k); return v==null?d:JSON.parse(v); }
    if(WEB)return k in WEB.settings?WEB.settings[k]:d;
    const v=EMB?localStorage.getItem(LSP+k):MEM.get(k); return v==null?d:JSON.parse(v); }catch(e){ return d; } },
  set(k,v){ if(UI_KEYS.has(k)){ try{ localStorage.setItem(UIP+k,JSON.stringify(v)); }catch(e){} return; }
    if(WEB){WEB.settings[k]=v;webDirty();return;}
    if(EMB){ try{ localStorage.setItem(LSP+k,JSON.stringify(v)); }catch(e){} } else MEM.set(k,JSON.stringify(v)); } };
const idb={
  db:null,
  open(){ if(this.db) return Promise.resolve(this.db); return new Promise((res,rej)=>{ const r=indexedDB.open('es-fridge-dash',1); r.onupgradeneeded=()=>r.result.createObjectStore('kv'); r.onsuccess=()=>{ this.db=r.result; res(r.result); }; r.onerror=()=>rej(r.error); }); },
  async get(k){ const db=await this.open(); return new Promise((res,rej)=>{ const q=db.transaction('kv').objectStore('kv').get(k); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error); }); },
  async set(k,v){ const db=await this.open(); return new Promise((res,rej)=>{ const tx=db.transaction('kv','readwrite'); tx.objectStore('kv').put(v,k); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); },
  async del(k){ const db=await this.open(); return new Promise((res,rej)=>{ const tx=db.transaction('kv','readwrite'); tx.objectStore('kv').delete(k); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); },
};

/* ============================== 说明文案 ============================== */
const TIPS={
  den:'份额的分母。这里的条件决定统计范围，分子、分母都会被筛。\n例：F/B 选 FS → 分母 = 独立式冰箱总量。',
  num:'份额的分子。只筛你关注的那部分，分母不变。\n例：品牌 = Haier → 份额 = Haier ÷ 统计范围总量。\n不设置 = 统计范围内的全部。',
  x:'分组：按这个字段分成几组，每组一根柱 / 一个点；在数据表里是「行」。',
  s:'分色：每组里再按这个字段分颜色（堆叠或多条线）；在数据表里是「列」。可不选。',
  sB:'组内区分：每组里再按这个字段分开，用不同颜色表示（堆叠或多条线）；在数据表里是「列」。相当于 Power BI / Excel 的「图例」。可不选。',
  cmp:'同比 = 和去年同期比；环比 = 和上一期比（横轴是月 / 季时逐期比，否则和紧挨着的上一段同长期间比）。\n数值看增长率 %，份额看变化 pp（百分点）。',
  see:'同时看 = 一个地方管两件事。\n柱子画什么：本期；本期与去年（上一期）并排；只看变化（谁涨谁跌）。\n旁边再看：份额变化、增长率、份额、均价、销量等，最多 4 个；加 1 个画在右轴或右侧一栏，加 2 个以上每个指标一栏，各有刻度、逐行对齐（按月时上下排、共用月份轴）。\n比：同比 = 和去年同期比，环比 = 和上一期比。',
  scope:'口径：图里每个数是怎么算出来的。分子 = 关注对象，分母 = 统计范围。',
  rules:'「分类」不再读导入表里的分类1，而是用 门数 / 高度 / 宽度 / 冷冻位置 / F-B 五个原始字段按规则逐条判断。口径跟工作文件夹走，默认 hitlist 2026；「复制并修改」后先看和当前版本的差别，再应用为新的一版，可以回到旧版本。',
};
const MEAS_DESC={units:'销售台数合计',eur:'销售额合计（欧元）',asp:'销售额 ÷ 销量，即市场真实均价（按销量加权）','wavg:PI':'价格指数按销量加权，>100 表示比市场均价贵','wavg:PL':'单价 ÷ 总容积，按销量加权',
  models:'有销量的型号去重计数',brands:'有销量的品牌去重计数',upm:'销量 ÷ 型号数：平均每个型号卖多少台'};
const measDesc=id=>MEAS_DESC[id]||(String(id).startsWith('wavg:')?'按销量加权平均（卖得多的型号权重大）':'');
const UNITS_OF={HEIGHT:'cm',WIDTH:'cm',DEPTH:'cm',VOL:'L',VOLFRIG:'L',VOLFRZ:'L',PRICE:'€',ASP:'€',KWH:'kWh',NOISEDB:'dB',AGE:'月',PL:'€/L'};
const COMMON=['SEG','SEGG','GROUPF','BRAND','MODEL','T_M','T_Y','FB','PRICE','PBAND','VOL','WIDTH','HEIGHT','EEC'];
const DRILL_DIMS=['SEG','SEGG','GROUPF','BRAND','VOL','PRICE','WIDTH','HEIGHT','EEC','FB','T_M','MODEL'];
const typeTag=f=>f.kind==='num'?'#':f.kind==='time'?'时':'Abc';

/* ============================== 状态 ============================== */
const DEFAULT={labels:'auto',overlay:'none',extras:[],chgBase:'yoy',pick:{x:[],s:[]},measure:'units',show:'pct_total',x:'SEG',s:null,chart:'auto',compare:'none',cmpMode:'delta',topX:15,topS:8,sort:'auto',hl:'Haier',filters:[],period:{k:'lastyear'},bins:{},zoom:false,refLine:null,forecast:0,anomaly:false};
let STATE=clone(DEFAULT), RULESETS=[], LAYOUT='B', BT='table';
let DATA_CONTENT_HASH='',RULE_HASH_CACHE='',RULE_CONTENT_HASH='';
let REPORT_DEPTH=0;
let chart=null, lastRes=null, lastTable=null, lastKpi=null, renderQueued=false, PANE_LOCK=false;
const BOARD_CHARTS=[], EXP=new Set(), VQ={}, LIST_SCROLL={};
let EDIT=null, REPORT_SCROLL=null;   // 3.4.1：从看板 / 报告「修改」一张图时的状态；返回报告后滚到哪一节
let MODEL_SCOPE=[], dragData=null, LIB_Q='';
const LIB_FOLD=new Set(['外观','分销与其他','其他字段','指标·规格（销量加权平均）','指标·分销与其他']);

/* 就地规整（保持对象引用不变，滑条拖动时的闭包才不会失效） */
function normFilter(f){
  if(!f||!F(f.key)) return null;
  f.scope=f.scope==='num'?'num':'both'; f.id=f.id||uid();
  if(f.type==='range'){ if(F(f.key).kind!=='num') return null; f.min=numOrNull(f.min); f.max=numOrNull(f.max); return f; }
  f.type='values'; f.values=(f.values||[]).map(String); f.exclude=!!f.exclude; return f;
}
function normCfg(c){
  const s=Object.assign(clone(DEFAULT),c||{});
  const segKey=F('SEG')?'SEG':F('CAT1')?'CAT1':null;
  const mapKey=k=>(k==='CAT1'||k==='CAT2')&&F('SEG')?'SEG':k==='DOORT'?(F('SEGG')?'SEGG':segKey):k==='GROUP'&&F('GROUPF')?'GROUPF':k;   // 兼容 v3 保存的视图
  if(s.x) s.x=mapKey(s.x); if(s.s) s.s=mapKey(s.s);
  if(s.compare==='delta'){ s.compare='yoy'; s.cmpMode='delta'; } else if(s.compare==='side'){ s.compare='yoy'; s.cmpMode='side'; }
  if(!['none','yoy','mom'].includes(s.compare)) s.compare='none';
  if(s.cmpMode!=='side') s.cmpMode='delta';
  if(!['auto','on','off'].includes(s.labels)) s.labels='auto';
  if(!OVERLAY[s.overlay]) s.overlay='none';
  { const raw=Array.isArray(s.extras)&&s.extras.length?s.extras:(s.overlay!=='none'?[s.overlay]:[]); s.extras=[...new Set(raw.map(k=>OVERLAY_ALIAS[k]||k).filter(k=>EXTRAS[k]))].slice(0,EXTRA_MAX); s.overlay=s.extras[0]||'none'; }   // 3.5.0：旁边再看的指标，最多 4 个；overlay 保留为第一个
  s.chgBase=s.compare!=='none'?s.compare:(s.chgBase==='mom'?'mom':'yoy');
  s.filters=(s.filters||[]).map(f=>{ if(!f) return null; f.key=mapKey(f.key); return normFilter(f); }).filter(Boolean);
  if(!measureAvailable(s.measure)||s.measure==='custom') s.measure='units';
  if(s.x&&!F(s.x)) s.x=segKey;
  if(s.s&&(!F(s.s)||s.s===s.x)) s.s=null;
  if(s.show==='pct_s'&&!s.s) s.show='pct_total';
  if(s.show==='pct_x'&&!s.x) s.show='pct_total';
  s.bins=s.bins||{};
  for(const [k,b] of Object.entries(s.bins)){if(F(k)?.kind==='num')s.bins[k]=AnyDBinning.normalize(b,k);}
  const pk=s.pick||{}; s.pick={x:Array.isArray(pk.x)?pk.x.map(String):[],s:Array.isArray(pk.s)?pk.s.map(String):[]};
  s.zoom=!!s.zoom;
  s.forecast=[0,3,6].includes(+s.forecast)?+s.forecast:0;
  s.anomaly=!!s.anomaly;
  if(s.refLine&&typeof s.refLine==='object'&&Number.isFinite(+s.refLine.value)) s.refLine={value:+s.refLine.value,label:String(s.refLine.label||'')};
  else s.refLine=null;
  return s;
}
const encodeState=s=>{ try{ return btoa(unescape(encodeURIComponent(JSON.stringify(s)))); }catch(e){ return ''; } };
const decodeState=x=>{ try{ return JSON.parse(decodeURIComponent(escape(atob(x)))); }catch(e){ return null; } };
function dropStaleFilters(){
  STATE.filters=STATE.filters.filter(f=>{
    if(f.type!=='values'||!f.values.length) return true;
    const d=dim(f.key,0,withRangeBins(STATE).bins); f.values=f.values.filter(v=>d.labels.includes(v)); return f.values.length>0;
  });
}

/* ============================== 分类口径 ============================== */
const builtinHidden=()=>!!ls.get('hideBuiltin',false)&&RULESETS.length>0;   // 内置口径可删除（至少保留一套）
const allRulesets=()=>RULE_POLICY?[RULE_POLICY.ruleset]:(builtinHidden()?RULESETS.slice():[BUILTIN_RULESET,...RULESETS]);
function assertRuleMutable(){if(RULE_POLICY)throw new Error('项目分类口径请在顶部「口径」里修改，确认影响后应用为新版本。');}
function projectRulesReady(){return !!RULE_POLICY&&(!WEB||WEB.project.current.payload.settings.rulePolicy?.hash===RULE_POLICY.hash);}
function requireProjectRules(){if(WEB&&!projectRulesReady()&&!WEB.restoring)throw new Error('分类口径还在设置或保存，请稍候再试。');}
function validateProjectRules(rs){
 AnyDFormula.validate(rs);validateGroupsBands(rs);   // 4.0.0
 if(!rulesetValid(rs)||!rs.id||!rs.name.trim()||!rs.rules.length)throw new Error('口径需要名称和至少一条规则');
 for(const r of rs.rules){
  if(!String(r.label||'').trim())throw new Error('每条规则必须填写分类名');
  if(r.bounds!=null&&(typeof r.bounds!=='object'||Array.isArray(r.bounds)))throw new Error('规则端点格式不正确');
  for(const [k,flags] of Object.entries(r.bounds||{})){
   if(!RULE_NUM.some(([field])=>field===k)||!Array.isArray(r[k])||!Array.isArray(flags)||flags.length!==2||flags.some(v=>typeof v!=='boolean'))throw new Error('规则端点格式不正确');
  }
  for(const [k] of RULE_NUM){
   const b=r[k];if(!b)continue;
   if(!Array.isArray(b)||b.length!==2||b.some(v=>v!=null&&!Number.isFinite(+v)))throw new Error('规则数值范围不正确');
   const [lo,hi,includeMin,includeMax]=ruleRange(r,k);
   if(lo>hi||lo===hi&&!(includeMin&&includeMax))throw new Error('规则上限必须大于下限；相等时两端都须包含');
   if(AnyDBinning.isDimension(k)&&b.some(v=>v!=null&&Math.abs(v*10-Math.round(v*10))>1e-7))throw new Error('尺寸规则最多一位小数');
  }
  for(const [k] of RULE_SET)if(r[k]!=null&&!Array.isArray(r[k]))throw new Error('规则文本条件必须是数组');
 }
 return rs;
}
/* 3.6.0 项目分类口径：跟工作文件夹走，但不锁死。新项目自动用内置 hitlist 2026 作为第 1 版；
   修改 = 复制当前版本 → 改规则 → 和当前版本对比影响 → 应用为新版本。每一版都记在项目里，可以回到任意一版（回退也是新的一版）。
   常用分析、看板按新口径重算；报告保留生成时的数字（数据签名含口径，变了就成为历史快照）。 */
async function applyProjectRules(rs,o={}){
 if(!WEB)throw new Error('请先选择工作文件夹');validateProjectRules(rs);if(!String(rs.name||'').trim())throw new Error('请填写口径名称');
 const w=WEB,q=w.queue,ready=q.ready;if(w.busy||q.running||!$('#loading').hidden)throw new Error('数据导入或任务正在执行，请完成后再修改口径');q.ready=false;
 const prev=RULE_POLICY;
 try{await withOperation(prev?'应用分类口径':'设置分类口径',['保存分类规则','重新分类并核对'],async()=>{
  await webFlush(true);
  const next=clone(rs);if(prev){next.groups=clone(rs.groups||prev.ruleset.groups||DEFAULT_GROUPS);next.priceBands=clone(rs.priceBands||prev.ruleset.priceBands||DEFAULT_BANDS);}if(next.builtin&&AnyDVersion.stable(Object.assign({},next,{name:BUILTIN_RULESET.name}))!==AnyDVersion.stable(BUILTIN_RULESET))delete next.builtin;   // 改过的内置口径不再标「内置」
  if(!next.id||(prev&&next.id===prev.ruleset.id&&AnyDVersion.stable(next)!==AnyDVersion.stable(prev.ruleset)))next.id='rs'+Date.now();
  RULESET=clone(next);RULESETS=[clone(next)];ls.set('ruleset',next.id);$('#rulesName').textContent=next.name;
  if(DS){reclassify();dropStaleFilters();}
  const hash=ruleHash(),now=new Date().toISOString(),ver=prev?(prev.version||1)+1:1;
  const hist=prev?(prev.history||[{version:prev.version||1,ruleset:clone(prev.ruleset),hash:prev.hash,appliedAt:prev.confirmedAt}]):[];
  RULE_POLICY={state:'locked',ruleset:clone(next),hash,confirmedAt:now,version:ver,history:[...hist,{version:ver,ruleset:clone(next),hash,appliedAt:now,note:o.note||''}]};
  w.settings.rulePolicy=clone(RULE_POLICY);w.epoch++;operationStage(1,'写入并核对分类口径…');await tick();await webFlush(true);
  if(!projectRulesReady())throw new Error('分类口径尚未保存，请重试保存');
 });}
 catch(e){
  if(prev&&RULE_POLICY!==prev){ RULE_POLICY=prev;RULESET=clone(prev.ruleset);RULESETS=[clone(prev.ruleset)];ls.set('ruleset',prev.ruleset.id);$('#rulesName').textContent=prev.ruleset.name;w.settings.rulePolicy=clone(prev);if(DS){reclassify();dropStaleFilters();}schedule(); }   // 写入失败：留在当前版本，不出现半新半旧
  else if(!prev&&RULE_POLICY)webFault(e);
  throw e;}finally{q.ready=ready;q.pump();}
 if(!o.silent)closeModal();WELCOME_STEP=null;updateLinkBtn();bridgeSyncInfo();REPORT_LIVE=null;schedule();if(curTab()==='board')renderBoard();else if(curTab()==='report')renderReportTab();
 await webPulse(WEB).catch(()=>{});
 if(!o.silent)toast(`已应用「${RULESET.name}」第 ${RULE_POLICY.version} 版：分析和看板按新口径重算，已有报告保留生成时的数字`);
}
/* 新项目（或 3.x 里还没确认口径的项目）：页面空闲后自动把当前口径（默认内置 hitlist 2026）设为第 1 版，不再单独一步确认 */
let RULE_AUTO=null;
function ensureDefaultRules(){
 const w=WEB;if(RULE_AUTO||!w||EMB||(RULE_POLICY&&projectRulesReady()))return RULE_AUTO;
 RULE_AUTO=(async()=>{
  for(let i=0;i<240;i++){if(WEB!==w||w.stopped)return;if(!w.busy&&!w.restoring&&!w.queue?.running&&!WEB_CONNECTING&&$('#loading').hidden)break;await new Promise(r=>setTimeout(r,250));}
  if(WEB!==w||(RULE_POLICY&&projectRulesReady()))return;
  if(RULE_POLICY&&!projectRulesReady()){await webRetry();return;}
  await applyProjectRules(RULESET&&RULESET.rules?RULESET:BUILTIN_RULESET,{silent:true,note:'默认口径'});
 })().catch(e=>{console.warn('默认口径设置失败',e);webFault(e);}).finally(()=>{RULE_AUTO=null;syncWelcome();updateLinkBtn();});
 return RULE_AUTO;
}
function openRuleSaveRecovery(){const box=$('#modalBody');box.dataset.web='rule-save';box.replaceChildren(h('h2',null,'分类口径尚未保存'),h('p',{class:'notice'},WEB.error||'等待保存确认，请重试；保存成功前不能开始正式分析。'),h('button',{class:'btn primary',onclick:async()=>{try{await webRetry();if(!projectRulesReady())throw new Error('口径尚未保存成功');closeModal();syncWelcome();toast('分类口径已保存');}catch(e){toast(e.message);}}},'重试保存'));$('#modal').hidden=false;}
function openProjectRules(){
 if(!WEB)return toast('请先选择工作文件夹');if(RULE_POLICY&&!projectRulesReady())return openRuleSaveRecovery();
 if(!RULE_POLICY){ensureDefaultRules();return toast('正在设置默认分类口径，请稍候');}
 openRuleEditor(RULE_POLICY.ruleset);
}
const ruleDraft=(rs,o)=>{const c=clone(rs||RULE_POLICY.ruleset);if(!o||!o.exact)delete c.builtin;if(!o||!o.keepName)c.name=String(c.name||'').replace(/（自定义）$/,'')+(c.name===BUILTIN_RULESET.name?'（自定义）':'');openRuleEditor(c,true,o);};
/* 改之前看影响：哪些型号换了分类、各类份额变化、哪些分析和报告受影响 */
function ruleImpact(a,b){
 const ra=classifyRows(DS,a),rb=classifyRows(DS,b),U=DS.cols.UNITS.vals,MC=DS.cols.MODEL,n=DS.n,seen=new Set(),moves=new Map(),sa=new Map(),sb=new Map();
 let uT=0,uMoved=0,mAll=0,mMoved=0;
 for(let i=0;i<n;i++){const u=U[i]>0?U[i]:0;uT+=u;const la=ra.labels[ra.codes[i]],lb=rb.labels[rb.codes[i]];sa.set(la,(sa.get(la)||0)+u);sb.set(lb,(sb.get(lb)||0)+u);
  const k=la+'\u0001'+lb;if(la!==lb){uMoved+=u;let o=moves.get(k);if(!o){o={from:la,to:lb,models:0,units:0};moves.set(k,o);}o.units+=u;}
  const key=MC?MC.codes[i]:i;if(!seen.has(key)){seen.add(key);mAll++;if(la!==lb){mMoved++;moves.get(k).models++;}}}
 const labels=[...new Set([...sa.keys(),...sb.keys()])],shares=labels.map(l=>({label:l,a:uT?(sa.get(l)||0)/uT:0,b:uT?(sb.get(l)||0)/uT:0})).map(x=>Object.assign(x,{d:x.b-x.a})).filter(x=>Math.abs(x.d)>1e-9).sort((p,q)=>Math.abs(q.d)-Math.abs(p.d));
 /* 4.0.0：集团、价位段也比 */
 const cmpCodes=(A,B)=>{ if(!A||!B) return null; const mv=new Map(),xa=new Map(),xb=new Map(); let m=0; for(let i=0;i<n;i++){ const u=U[i]>0?U[i]:0, la=A.labels[A.codes[i]], lb=B.labels[B.codes[i]]; xa.set(la,(xa.get(la)||0)+u); xb.set(lb,(xb.get(lb)||0)+u); if(la!==lb){ m+=u; const k=la+'\u0001'+lb; let o=mv.get(k); if(!o){ o={from:la,to:lb,units:0}; mv.set(k,o); } o.units+=u; } }
   const ls=[...new Set([...xa.keys(),...xb.keys()])].map(l=>({label:l,a:uT?(xa.get(l)||0)/uT:0,b:uT?(xb.get(l)||0)/uT:0})).map(x=>Object.assign(x,{d:x.b-x.a})).filter(x=>Math.abs(x.d)>1e-9).sort((p,q)=>Math.abs(q.d)-Math.abs(p.d));
   return {uMoved:uT?m/uT:0,moves:[...mv.values()].sort((p,q)=>q.units-p.units),shares:ls,labels:new Set(B.labels)}; };
 const ga=groupRows(DS,a),gb=groupRows(DS,b),G=cmpCodes(ga,gb); if(G&&DS.cols.BRAND){ const BC=DS.cols.BRAND, bm=new Map(); for(let i=0;i<n;i++){ const fa=ga.labels[ga.codes[i]], fb=gb.labels[gb.codes[i]]; if(fa===fb) continue; const br=BC.labels[BC.codes[i]]; let o=bm.get(br); if(!o){ o={brand:br,from:fa,to:fb,units:0}; bm.set(br,o); } o.units+=U[i]>0?U[i]:0; } G.brands=[...bm.values()].sort((p,q)=>q.units-p.units); }
 const PBc=cmpCodes(bandRows(DS,a),bandRows(DS,b));
 const newL=new Set(rb.labels),newG=new Set(rb.glabels),uses=[],gone=[];
 const KN={SEG:'分类',SEGG:'大类',GROUPF:'集团',PB:'价位段'}, newOf=k=>k==='SEG'?newL:k==='SEGG'?newG:k==='GROUPF'?(G?G.labels:null):(PBc?PBc.labels:null);
 LIB.items.forEach(it=>{const c=it.cfg||{},keys=[c.x,c.s];const fs=(c.filters||[]).filter(f=>KN[f.key]);if(keys.some(k=>KN[k])||fs.length)uses.push(it.name);
  fs.forEach(f=>{ const L=newOf(f.key); if(L) (f.values||[]).forEach(v=>{if(!L.has(v))gone.push(`「${it.name}」的条件「${KN[f.key]} = ${v}」`);}); });});
 const reports=REPORTS.filter(r=>r.dataSig===dataSig()).length;
 return {byModel:!!MC,uT,models:mAll,mMoved,uMoved:uT?uMoved/uT:0,moves:[...moves.values()].sort((p,q)=>q.units-p.units),shares,uses,gone,reports,groups:G,bands:PBc};
}
function ruleImpactPanel(im,ver){
 const unit=im.byModel?'型号':'记录',wrap=h('div',{class:'rule-check rule-impact'});
 const gm=im.groups&&im.groups.uMoved>0, bm=im.bands&&im.bands.uMoved>0, parts=[];   // 4.0.0：分类 / 集团 / 价位段 分别说
 if(im.mMoved) parts.push(`${nf0.format(im.mMoved)} 个${unit}（${fmt(im.uMoved,'pct')} 销量）换了分类`);
 if(gm) parts.push(`${nf0.format(im.groups.brands?im.groups.brands.length:0)} 个品牌（${fmt(im.groups.uMoved,'pct')} 销量）换了集团`);
 if(bm) parts.push(`${fmt(im.bands.uMoved,'pct')} 销量换了价位段`);
 wrap.append(h('div',{class:'rc-sum '+(parts.length?'warn':'ok')},h('b',null,parts.length?'!':'='),h('span',null,parts.length?`和当前第 ${ver} 版比：${parts.join('；')}`:`和当前第 ${ver} 版比：分类、集团、价位段结果完全相同`)));
 const sec=(title,count,open,body)=>{const d=h('details',{class:'rc-sec'},h('summary',null,title,count!=null?h('em',null,count):null),body);d.open=!!open;return d;};
 const pctT=v=>fmt(im.uT?v/im.uT:NaN,'pct'), tbl=(heads,rows)=>h('table',{class:'rc-table'},h('thead',null,h('tr',null,...heads.map(x=>h('th',null,x)))),h('tbody',null,...rows));
 const shareSec=(t,X)=>X.shares.length?sec(t,`${X.shares.length} 项有变化`,false,h('div',{class:'rc-body'},tbl(['','当前','修改后','变化'],X.shares.slice(0,15).map(x=>h('tr',null,h('td',null,x.label),h('td',null,fmt(x.a,'pct')),h('td',null,fmt(x.b,'pct')),h('td',{html:deltaHtml(x.d,'pp')})))))):null;
 if(gm){ wrap.append(sec('换了集团的品牌',`${im.groups.brands.length} 个`,true,h('div',{class:'rc-body'},tbl(['品牌','当前集团','修改后','销量占比'],im.groups.brands.slice(0,20).map(x=>h('tr',null,h('td',null,x.brand),h('td',null,x.from),h('td',null,x.to),h('td',null,pctT(x.units))))))));
   const s1=shareSec('各集团份额变化',im.groups); if(s1) wrap.append(s1); }
 if(bm){ wrap.append(sec('换了价位段的销量',`${im.bands.moves.length} 种变化`,true,h('div',{class:'rc-body'},tbl(['当前价位段','修改后','销量占比'],im.bands.moves.slice(0,15).map(x=>h('tr',null,h('td',null,x.from),h('td',null,x.to),h('td',null,pctT(x.units))))))));
   const s2=shareSec('各价位段份额变化',im.bands); if(s2) wrap.append(s2); }
 if(im.moves.length)wrap.append(sec('换了分类的'+unit,`${im.moves.length} 种变化`,true,h('div',{class:'rc-body'},h('table',{class:'rc-table'},h('thead',null,h('tr',null,h('th',null,'当前分类'),h('th',null,'修改后'),h('th',null,unit+'数'),h('th',null,'销量占比'))),
  h('tbody',null,...im.moves.slice(0,15).map(m=>h('tr',null,h('td',null,m.from),h('td',null,m.to),h('td',null,nf0.format(m.models)),h('td',null,fmt(im.uT?m.units/im.uT:NaN,'pct')))))))));
 if(im.shares.length)wrap.append(sec('各分类份额变化',`${im.shares.length} 类有变化`,false,h('div',{class:'rc-body'},h('table',{class:'rc-table'},h('thead',null,h('tr',null,h('th',null,'分类'),h('th',null,'当前'),h('th',null,'修改后'),h('th',null,'变化'))),
  h('tbody',null,...im.shares.slice(0,15).map(x=>h('tr',null,h('td',null,x.label),h('td',null,fmt(x.a,'pct')),h('td',null,fmt(x.b,'pct')),h('td',{html:deltaHtml(x.d,'pp')}))))))));
 const ab=h('div',{class:'rc-body'});
 ab.append(h('p',null,im.uses.length?`${im.uses.length} 条常用分析按分类 / 大类 / 集团 / 价位段分组或筛选，应用后按新口径重算（看板跟着变）：${im.uses.slice(0,8).join('、')}${im.uses.length>8?' 等':''}`:'没有常用分析直接按分类 / 大类 / 集团 / 价位段分组或筛选；份额等数字仍按新口径重算。'));
 if(im.gone.length)ab.append(h('p',{class:'warn'},`新口径里没有这些分类名，相关条件会被跳过：${im.gone.slice(0,6).join('；')}${im.gone.length>6?' 等':''}`));
 ab.append(h('p',null,im.reports?`${im.reports} 份报告保留生成时的数字和解读，标「口径已更新」，可按新口径生成新版。`:'没有需要标注的报告。'));
 wrap.append(sec('影响的分析和报告',`${im.uses.length} 条分析 · ${im.reports} 份报告`,!!im.gone.length,ab));
 return wrap;
}
function openRuleHistory(){
 const P=RULE_POLICY;if(!P)return;const hist=(P.history||[{version:P.version||1,ruleset:P.ruleset,hash:P.hash,appliedAt:P.confirmedAt}]).slice().reverse();
 $('#modal .modal-box').classList.add('xl');
 $('#modalBody').replaceChildren(h('h2',null,'分类口径 · 版本历史'),h('p',{class:'note'},'每次应用都是新的一版。「回到这一版」会先和当前版本对比，确认后作为新的一版应用；历史不会被删除。'),
  h('table',{class:'rc-table'},h('thead',null,h('tr',null,h('th',null,'版本'),h('th',null,'名称'),h('th',null,'应用时间'),h('th',null,'规则数'),h('th',null,'说明'),h('th',null,''))),
   h('tbody',null,...hist.map(x=>h('tr',null,h('td',null,'第 '+x.version+' 版'+(x.hash===P.hash?'（当前）':'')),h('td',null,x.ruleset.name),h('td',null,String(x.appliedAt||'').replace('T',' ').slice(0,16)),h('td',null,String(x.ruleset.rules.length)),h('td',null,x.note||''),
    h('td',null,x.hash===P.hash?'':h('button',{class:'btn sm',onclick:()=>ruleDraft(x.ruleset,{keepName:true,exact:true,note:'回到第 '+x.version+' 版'})},'回到这一版')))))));
 $('#modal').hidden=false;
}
function importRuleFile(){
 const fi=h('input',{type:'file',accept:'.json',hidden:true});document.body.append(fi);
 fi.onchange=async()=>{try{const o=readRuleFile(await fi.files[0].text());if(WEB&&RULE_POLICY)ruleDraft(o,{keepName:true,note:'导入口径文件'});else{o.id='rs'+Date.now();delete o.builtin;RULESETS.push(o);ls.set('rulesets',RULESETS);setRuleset(o);}}catch(e){alert('导入失败：'+e.message);}finally{fi.remove();}};
 fi.click();
}
function readRuleFile(text){
 const file=JSON.parse(text);
 const rs=file?.format==='anyd-classification-rules'&&file.schema===2?file.ruleset:file;
 if(!rulesetValid(rs))throw new Error('不是此版本支持的分类口径文件');
 validateProjectRules({id:'imported',...rs});return rs;
}
const exportRuleFile=rs=>exportOut('other',safeName(rs.name)+'.json',new Blob([JSON.stringify(hasRuleBounds(rs)?{format:'anyd-classification-rules',schema:2,ruleset:rs}:rs,null,2)],{type:'application/json'}),'');
function newRuleProject(){openFolderSwitch(true);}
async function resetFolderState(){
 RULE_POLICY=null;MEM.clear();for(const [k,v] of Object.entries({lib:{folders:[],items:[],loosePeriod:{on:false}},reports:[],trash:[],rulesets:[],ruleset:BUILTIN_RULESET.id}))MEM.set(k,JSON.stringify(v));
 RULESETS=[];RULESET=BUILTIN_RULESET;STATE=clone(DEFAULT);CUR_MKT='ALL';ACTIVE_ITEM=null;REPORT_SEL=null;REPORT_LIVE=null;BOARD_FOLDER=undefined;LAST_CHECK=null;loadLib();loadReports();loadTrash();DS=sampleDataset();prepare(DS);const data=encodeDataset(DS);DATA_CONTENT_HASH=await AnyDVersion.data(data.meta,data.bytes);afterDataChange();
}
function activeRuleset(){ const id=ls.get('ruleset',BUILTIN_RULESET.id), all=allRulesets(); return all.find(r=>r.id===id)||all[0]; }
function deleteRuleset(rs){
  assertRuleMutable();
  if(allRulesets().length<=1){ alert('至少要保留一套分类口径。\n可以先「复制当前，新建口径」，再删除这一套。'); return false; }
  if(!confirm(`删除分类口径「${rs.name}」？`+(rs.builtin?'\n（内置口径删除后，可在分类口径菜单里恢复）':''))) return false;
  if(rs.builtin) ls.set('hideBuiltin',true); else { RULESETS=RULESETS.filter(x=>x.id!==rs.id); ls.set('rulesets',RULESETS); }
  if(RULESET.id===rs.id) setRuleset(allRulesets()[0]); else $('#rulesName').textContent=RULESET.name;
  return true;
}
function setRuleset(rs,quiet){
  assertRuleMutable();
  RULESET=rs; ls.set('ruleset',rs.id); $('#rulesName').textContent=rs.name;
  if(!DS) return;
  reclassify(); dropStaleFilters(); bridgeSyncInfo(); if(!quiet) toast(`分类口径：${rs.name}`); schedule(); if(!$('#board').hidden) renderBoard();
}
/* ===== END 01-core.js ===== */
