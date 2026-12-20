/* src/classify.js */
/* 多维看板 v4 · 分类规则引擎
   规则 = 分类名 + 大类 + 5 个原始字段条件；从上往下逐条判断，命中即停，都不中归兜底（other）。
   数值条件 [lo, hi] 默认是「lo < 值 ≤ hi」（null = 不限），bounds 可覆盖端点是否包含；
   值为空/非数字（如门数 UNKNOWN）时，有该数值条件的规则一律不命中。
   文本条件（冷冻位置、F/B）不分大小写——Excel 的 = 比较本身就不分大小写。 */
'use strict';
const RULE_NUM=[['DOORS','门数'],['HEIGHT','高度 cm'],['WIDTH','宽度 cm']];
const RULE_SET=[['FREEZPOS','冷冻位置'],['FB','F/B']];
const BI=['BI'], FS=['FS'], TOP=['FREEZER TOP'], BOT=['FREEZER BOTTOM'], SIDE=['FREEZER LEFT','FREEZER RIGHT'];
/* hitlist 2026 标准分类（17 条规则）：按 F/B 细分 BI 单门/两门，调整 SBS/Combi/MD 门数与宽度分界，宽度与高度区间按「lo < 值 ≤ hi」取闭右开左 */
const BUILTIN_RULESET={id:'hitlist2026',name:'hitlist 2026 标准分类',builtin:true,fallback:'other',fallbackGroup:'other',rules:[
  {label:'1D≤90 BI', group:'单门', DOORS:[0,1], HEIGHT:[0,90], FB:BI},
  {label:'1D>90 BI', group:'单门', DOORS:[0,1], HEIGHT:[90,null], FB:BI},
  {label:'2D TM BI', group:'TM',  FB:BI, DOORS:[1,2], FREEZPOS:TOP},
  {label:'2D BM BI', group:'BM',  FB:BI, DOORS:[1,2], FREEZPOS:BOT},
  {label:'1D≤90',    group:'单门', DOORS:[0,1], HEIGHT:[0,90], FB:FS},
  {label:'1D>90',    group:'单门', DOORS:[0,1], HEIGHT:[90,null], FB:FS},
  {label:'2D TM≤60', group:'TM',  FB:FS, DOORS:[1,2], FREEZPOS:TOP, WIDTH:[0,60]},
  {label:'2D TM>60', group:'TM',  FB:FS, DOORS:[1,2], FREEZPOS:TOP, WIDTH:[60,null]},
  {label:'SBS',      group:'SBS', FB:FS, DOORS:[1,3], FREEZPOS:SIDE},
  {label:'Combi55',  group:'BM',  FB:FS, DOORS:[1,2], FREEZPOS:BOT, WIDTH:[0,57]},
  {label:'Combi60',  group:'BM',  FB:FS, DOORS:[1,3], FREEZPOS:BOT, WIDTH:[57,63]},
  {label:'Combi70',  group:'BM',  FB:FS, DOORS:[1,2], FREEZPOS:BOT, WIDTH:[63,77]},
  {label:'Combi80',  group:'BM',  FB:FS, DOORS:[1,2], FREEZPOS:BOT, WIDTH:[77,null]},
  {label:'MD 70',    group:'多门', FB:FS, WIDTH:[63,77], DOORS:[2,null]},
  {label:'MD 83',    group:'多门', FB:FS, WIDTH:[77,87], DOORS:[2,null]},
  {label:'MD 90',    group:'多门', FB:FS, WIDTH:[87,94], DOORS:[2,null]},
  {label:'MD 100',   group:'多门', FB:FS, WIDTH:[94,null], DOORS:[3,null]},
],groups:null,priceBands:null};
/* 4.0.0：口径 = 分类规则 + 集团对照（品牌 → 集团）+ 价位段（按 ASP 分档）。
   集团默认 = 用户提供的「group 对应.xlsx」右边那组；品牌不分大小写、空格；表里没有的品牌归 other。
   价位段默认 16 档，「下限 < ASP ≤ 上限」，ASP = 销售额 ÷ 销量。3.x 项目的口径没有这两部分时按默认算。 */
const DEFAULT_GROUPS={other:'other',list:[
  {name:'Haier',brands:['Haier Group','Haier','Candy','Hoover','ROSIERES','BAUMATIC','ZEROWATT','GASFIRE','IBERNA','FISHER&PAYKEL','DELONGHI']},
  {name:'HX',brands:['HX Group','HISENSE','Gorenje','FRIDGEMASTER','KELON','ASKO']},
  {name:'BSH',brands:['BSH','BOSCH','SIEMENS','GAGGENAU','JUNKER','VIVA (BSH)','Balay','Neff']},
  {name:'SS',brands:['SAMSUNG']},
  {name:'LG',brands:['LG']},
  {name:'Beko',brands:['Beko','ALTUS','BAUKNECHT','BLOMBERG','GRUNDIG','HITACHI','IGNIS','hotpoint','ARCELIK','ARCTIC','PRIVILEG','HOTPOINT-ARIS','Indesit','WHIRLPOOL','ZENITH']},
  {name:'Midea',brands:['Midea','COMFEE','MASTER KITCHE','TEKA']},
  {name:'Electrolux',brands:['Electrolux  GP','ELECTROLUX','AEG','FAURE','FRIGIDAIRE','ARTHUR MARTIN','LEONARD','PROGRESS','ZANUSSI']},
  {name:'Liebherr',brands:['Liebherr']}]};
const DEFAULT_BANDS={edges:[100,200,300,400,500,600,700,800,900,1000,1200,1400,1600,2000,2500],
  labels:['≤100','100-200','200-300','300-400','400-500','500-600','600-700','700-800','800-900','900-1000','1000-1200','1200-1400','1400-1600','1600-2000','2000-2500','B>2500']};
BUILTIN_RULESET.groups=JSON.parse(JSON.stringify(DEFAULT_GROUPS)); BUILTIN_RULESET.priceBands=JSON.parse(JSON.stringify(DEFAULT_BANDS));
const brandKey=s=>String(s==null?'':s).trim().replace(/\s+/g,' ').toUpperCase();
const rsGroups=rs=>rs&&rs.groups&&Array.isArray(rs.groups.list)?rs.groups:DEFAULT_GROUPS;
const rsBands=rs=>rs&&rs.priceBands&&Array.isArray(rs.priceBands.edges)?rs.priceBands:DEFAULT_BANDS;
/* 品牌 → 集团：返回 {labels, codes}；集团按列表顺序，最后是「其余」（other） */
function groupRows(ds,rs){
  const C=ds.cols; if(!C.BRAND) return null; const G=rsGroups(rs), other=String(G.other||'other').trim()||'other';
  const labels=G.list.map(g=>String(g.name).trim()).filter(Boolean); if(!labels.includes(other)) labels.push(other);
  const gi=new Map(labels.map((l,i)=>[l,i])), b2g=new Map(); G.list.forEach(g=>(g.brands||[]).forEach(b=>{ const k=brandKey(b); if(k&&!b2g.has(k)) b2g.set(k,gi.get(String(g.name).trim())); }));
  const bl=C.BRAND.labels.map(l=>{ const v=b2g.get(brandKey(l)); return v==null?gi.get(other):v; }), codes=new Int32Array(ds.n), bc=C.BRAND.codes;
  for(let i=0;i<ds.n;i++) codes[i]=bl[bc[i]];
  return {labels,codes};
}
/* 行级 ASP：销售额 ÷ 销量（销量 > 0）；没有时用导入表里的 ASP 列 */
function rowAsp(ds){ const C=ds.cols, U=C.UNITS?C.UNITS.vals:null, E=C.EUR?C.EUR.vals:null, A=C.ASP?C.ASP.vals:null, out=new Float64Array(ds.n);
  for(let i=0;i<ds.n;i++){ let v=NaN; if(U&&E&&U[i]>0&&Number.isFinite(E[i])) v=E[i]/U[i]; else if(A&&Number.isFinite(A[i])) v=A[i]; out[i]=v; } return out; }
/* ASP → 价位段：返回 {labels, codes}；没有 ASP 的行归「(空)」 */
function bandRows(ds,rs){
  const C=ds.cols; if(!(C.EUR&&C.UNITS)&&!C.ASP) return null; const B=rsBands(rs), e=B.edges.map(Number), labels=B.labels.map(String), asp=rowAsp(ds), codes=new Int32Array(ds.n), EMPTYL='(空)', ei=labels.length;
  for(let i=0;i<ds.n;i++){ const v=asp[i]; if(!Number.isFinite(v)){ codes[i]=ei; continue; } let j=0; while(j<e.length&&v>e[j]) j++; codes[i]=j; }
  return {labels:labels.concat([EMPTYL]),codes,order:labels.concat([EMPTYL])};
}
/* 校验集团和价位段（应用口径前） */
function validateGroupsBands(rs){
  if(rs.groups!=null){ const G=rs.groups; if(!Array.isArray(G.list)) throw new Error('集团对照格式不对'); const names=new Set(), seen=new Map();
    for(const g of G.list){ const nm=String(g.name||'').trim(); if(!nm) throw new Error('每个集团都要有名称'); if(names.has(nm)) throw new Error(`集团「${nm}」重复了`); names.add(nm);
      for(const b of g.brands||[]){ const k=brandKey(b); if(!k) continue; if(seen.has(k)&&seen.get(k)!==nm) throw new Error(`品牌「${b}」同时在「${seen.get(k)}」和「${nm}」里`); seen.set(k,nm); } }
    if(!String(G.other||'').trim()) throw new Error('请填写「其余品牌归入」的名称'); }
  if(rs.priceBands!=null){ const B=rs.priceBands, e=B.edges||[], l=B.labels||[]; if(!e.length) throw new Error('价位段至少要有一个分界');
    for(let i=0;i<e.length;i++){ if(!Number.isFinite(+e[i])||+e[i]<=0) throw new Error('价位段分界要是大于 0 的数字'); if(i&&+e[i]<=+e[i-1]) throw new Error('价位段分界要从小到大'); }
    if(l.length!==e.length+1) throw new Error('价位段名称数量要比分界多 1'); if(l.some(x=>!String(x||'').trim())) throw new Error('每个价位段都要有名称'); if(new Set(l.map(x=>String(x).trim())).size!==l.length) throw new Error('价位段名称重复了'); }
}
const normTxt=s=>String(s==null?'':s).trim().toUpperCase();
function rulesetValid(rs){ return rs&&Array.isArray(rs.rules)&&typeof rs.name==='string'; }
const hasRuleBounds=rs=>!!rs?.rules?.some(r=>r.bounds&&Object.keys(r.bounds).length);
function ruleRange(r,k){
  const [min,max]=r[k], [includeMin,includeMax]=r.bounds?.[k]||[false,true];
  return [min==null?-Infinity:AnyDBinning.precision(k,+min),max==null?Infinity:AnyDBinning.precision(k,+max),includeMin,includeMax];
}
function inRuleRange(v,[lo,hi,includeMin,includeMax]){
  return Number.isFinite(v)&&(v>lo||includeMin&&v===lo)&&(v<hi||includeMax&&v===hi);
}

/* 返回 {labels, codes, glabels, gcodes, hits[规则序号→销量], hitRows} ；hits 最后一位 = 兜底 */
function legacyClassifyRows(ds,rs){
  const n=ds.n, C=ds.cols, rules=rs.rules||[], NR=rules.length, P=AnyDBinning.precision;
  const numCol=k=>{
    const c=C[k]; if(!c) return null;
    const out=new Float64Array(n);
    if(c.kind==='num'){ const vs=c.vals; for(let i=0;i<n;i++) out[i]=P(k,vs[i]); return out; }
    const lv=c.labels.map(l=>{ const m=String(l).match(/-?\d+(?:\.\d+)?/); return m?P(k,+m[0]):NaN; });
    const cc=c.codes; for(let i=0;i<n;i++) out[i]=lv[cc[i]]; return out;
  };
  const NUM={}; RULE_NUM.forEach(([k])=>NUM[k]=numCol(k));
  // 数值条件预计算精度并扁平化，文本条件预编译成「标签 code → 是否允许」
  const comp=rules.map(r=>{
    const nums=[], sets=[];
    for(const [k] of RULE_NUM){ const b=r[k]; if(!b||(b[0]==null&&b[1]==null)) continue; const [lo,hi,incMin,incMax]=ruleRange(r,k); nums.push({V:NUM[k],lo,hi,incMin,incMax}); }
    for(const [k] of RULE_SET){ const v=r[k]; if(!v||!v.length) continue; const c=C[k]; const want=new Set(v.map(normTxt));
      sets.push(c?{cc:c.codes,al:Uint8Array.from(c.labels,l=>want.has(normTxt(l))?1:0)}:{cc:null,al:null}); }
    return {nums,sets};
  });
  const labels=[], lmap=new Map(), glabels=[], gmap=new Map();
  const ruleCode=rules.map(r=>{ const l=String(r.label||'').trim()||'(未命名)'; if(!lmap.has(l)){ lmap.set(l,labels.length); labels.push(l); } return lmap.get(l); });
  const ruleG=rules.map(r=>{ const g=String(r.group||'').trim()||String(r.label||'').trim()||'(未命名)'; if(!gmap.has(g)){ gmap.set(g,glabels.length); glabels.push(g); } return gmap.get(g); });
  const fb=String(rs.fallback||'other').trim()||'other', fbg=String(rs.fallbackGroup||fb).trim()||fb;
  if(!lmap.has(fb)){ lmap.set(fb,labels.length); labels.push(fb); }
  if(!gmap.has(fbg)){ gmap.set(fbg,glabels.length); glabels.push(fbg); }
  const FBc=lmap.get(fb), FBg=gmap.get(fbg);
  const codes=new Int32Array(n), gcodes=new Int32Array(n), hits=new Float64Array(NR+1), U=C.UNITS?C.UNITS.vals:null;
  for(let i=0;i<n;i++){
    let hit=-1;
    rule: for(let r=0;r<NR;r++){
      const cr=comp[r], nums=cr.nums, sets=cr.sets;
      for(let j=0;j<nums.length;j++){
        const cond=nums[j], V=cond.V; if(!V) continue rule;
        const v=V[i];
        if(!(v===v)||!(v>cond.lo||(cond.incMin&&v===cond.lo))||!(v<cond.hi||(cond.incMax&&v===cond.hi))) continue rule;
      }
      for(let j=0;j<sets.length;j++){ const s=sets[j]; if(!s.cc||!s.al[s.cc[i]]) continue rule; }
      hit=r; break;
    }
    if(hit<0){ codes[i]=FBc; gcodes[i]=FBg; } else { codes[i]=ruleCode[hit]; gcodes[i]=ruleG[hit]; }
    const u=U?U[i]:0; if(u>0) hits[hit<0?NR:hit]+=u;
  }
  return {labels,codes,glabels,gcodes,hits};
}

/* 3.4.1 分类检查：覆盖率、没覆盖的型号（按原因分组）、分界线附近的型号、规则顺序（同时符合多条 / 没命中），以及规则本身的空档。
   按型号统计（没有型号列时按记录，每个型号用第一条记录的属性），销量只算 > 0 的记录。 */
function diagnoseRules(ds,rs,opt){
  const light=!!(opt&&opt.light);
  const n=ds.n, C=ds.cols, rules=rs.rules||[], NR=rules.length, U=C.UNITS?C.UNITS.vals:null, P=AnyDBinning.precision;
  const NUM={};
  for(const [k] of RULE_NUM){ const c=C[k]; if(!c){ NUM[k]=null; continue; }
    const out=new Float64Array(n);
    if(c.kind==='num') for(let i=0;i<n;i++){ const v=P(k,c.vals[i]); out[i]=Number.isFinite(v)?v:NaN; }
    else{ const lv=c.labels.map(l=>{ const m=String(l).match(/-?\d+(?:\.\d+)?/); return m?P(k,+m[0]):NaN; }); for(let i=0;i<n;i++) out[i]=lv[c.codes[i]]; }
    NUM[k]=out; }
  const TXT={}; for(const [k] of RULE_SET){ const c=C[k]; TXT[k]=c?{codes:c.codes,labels:c.labels.map(normTxt)}:null; }
  const tv=(k,i)=>TXT[k]?TXT[k].labels[TXT[k].codes[i]]:'';
  const nv=(k,i)=>NUM[k]?NUM[k][i]:NaN;
  const conds=rules.map(r=>{ const L=[];
    for(const [k,l] of RULE_NUM){ const b=r[k]; if(!b||(b[0]==null&&b[1]==null)) continue;
      const range=ruleRange(r,k), [lo,hi,includeMin,includeMax]=range;
      const need=[b[0]!=null?(includeMin?'≥':'>')+b[0]:'',b[1]!=null?(includeMax?'≤':'<')+b[1]:''].filter(Boolean).join(' ');
      L.push({k,l:l.replace(' cm',''),num:true,lo,hi,range,need}); }
    for(const [k,l] of RULE_SET){ const v=r[k]; if(!v||!v.length) continue; const T=TXT[k], want=new Set(v.map(normTxt)); L.push({k,l,num:false,set:want,al:T?Uint8Array.from(T.labels,x=>want.has(x)?1:0):null,need:v.join(' / ')}); }
    return L; });
  const pass=(c,i)=>c.num?inRuleRange(nv(c.k,i),c.range):!!c.al&&!!c.al[TXT[c.k].codes[i]];
  const ok=(r,i)=>{ const cs=conds[r]; for(let j=0;j<cs.length;j++) if(!pass(cs[j],i)) return false; return true; };
  // 每个型号一条代表记录 + 销量合计
  const MC=C.MODEL||null, M=new Map(); let uT=0, uC=0;
  for(let i=0;i<n;i++){ const u=U&&U[i]>0?U[i]:0; uT+=u; const key=MC?MC.codes[i]:i; let m=M.get(key); if(!m){ m={i,u:0}; M.set(key,m); } m.u+=u; }
  const label=r=>String(rules[r].label||'').trim()||'(未命名)', fbName=String(rs.fallback||'other');
  const ruleStat=rules.map((_,r)=>({label:label(r),models:0,units:0,also:new Map()}));
  const groups=new Map(), models=[];
  let mC=0;
  for(const [key,m] of M){ const i=m.i, hit=[]; for(let r=0;r<NR;r++) if(ok(r,i)) hit.push(r);
    m.hit=hit.length?hit[0]:-1; models.push(m);
    if(hit.length){ mC++; uC+=m.u; const st=ruleStat[hit[0]]; st.models++; st.units+=m.u; for(const j of hit.slice(1)){ const a=ruleStat[j].also; a.set(hit[0],(a.get(hit[0])||0)+1); } continue; }
    const miss=RULE_NUM.filter(([k])=>(!Number.isFinite(nv(k,i))||(k!=='DOORS'&&nv(k,i)<=0))&&conds.some(cs=>cs.some(c=>c.k===k))).map(([k,l])=>l.replace(' cm',''));   // 3.11.0：高度 / 宽度为 0 也算缺失
    let best=-1, bf=null, bp=-1; for(let r=0;r<NR;r++){ const f=conds[r].filter(c=>!pass(c,i)), np=conds[r].length-f.length; if(!bf||f.length<bf.length||(f.length===bf.length&&np>bp)){ best=r; bf=f; bp=np; } }   // 差的条件最少；一样多时取满足条件更多的
    const attrs={FB:tv('FB',i),FREEZPOS:tv('FREEZPOS',i),DOORS:nv('DOORS',i)};
    const gk=miss.length?'miss|'+miss.join('/')+'|'+attrs.FB+'|'+attrs.FREEZPOS:best+'|'+(bf||[]).map(c=>c.k).join('/')+'|'+attrs.FB+'|'+attrs.FREEZPOS+'|'+(Number.isFinite(attrs.DOORS)?attrs.DOORS:'');
    let g=groups.get(gk); if(!g){ g={missing:miss,nearest:best,fails:bf||[],attrs,models:0,units:0,items:[],range:{}}; groups.set(gk,g); }
    g.models++; g.units+=m.u; g.items.push(m);
    for(const k of ['HEIGHT','WIDTH']){ const v=nv(k,i); if(!Number.isFinite(v)) continue; const R=g.range[k]||(g.range[k]=[v,v]); if(v<R[0]) R[0]=v; if(v>R[1]) R[1]=v; } }
  const fmtR=(k,R)=>R?(R[0]===R[1]?String(R[0]):R[0]+'–'+R[1]):'';
  const uncovered=[...groups.values()].sort((a,b)=>b.units-a.units||b.models-a.models).map(g=>{
    const a=g.attrs, where=[a.FB&&'F/B '+a.FB,Number.isFinite(a.DOORS)?'门数 '+a.DOORS:'',a.FREEZPOS&&'冷冻位置 '+a.FREEZPOS,g.range.HEIGHT&&'高度 '+fmtR('HEIGHT',g.range.HEIGHT),g.range.WIDTH&&'宽度 '+fmtR('WIDTH',g.range.WIDTH)].filter(Boolean).join(' · ');
    const why=g.missing.length?`${g.missing.join('、')}为空：带这些条件的规则都不会命中空值`:g.nearest>=0?`最接近第 ${g.nearest+1} 条「${label(g.nearest)}」，差在：`+g.fails.map(c=>c.num?`${c.l} ${fmtR(c.k,g.range[c.k])||nvText(a,c.k)} 不满足 ${c.need}`:`${c.l} ${a[c.k]||'（空）'} 不在 ${c.need}`).join('；'):'没有任何规则';
    return {where,why,nearest:g.nearest,models:g.models,units:g.units,unitShare:uT?g.units/uT:0,items:g.items}; });
  function nvText(a,k){ return k==='DOORS'&&Number.isFinite(a.DOORS)?String(a.DOORS):'（空）'; }
  // 分界线附近与规则空档仅在完整诊断面板展示，light 模式跳过
  const boundaries=[];
  const gaps=[];
  if(!light){
  for(const k of ['HEIGHT','WIDTH']){ if(!NUM[k]) continue; const l=k==='HEIGHT'?'高度':'宽度';
    const B=[...new Set(conds.flatMap(cs=>cs.filter(c=>c.k===k).flatMap(c=>[c.lo,c.hi])).filter(Number.isFinite))].sort((x,y)=>x-y);
    for(const b of B){ const z={eq:new Map(),below:new Map(),above:new Map()}, cnt={eq:0,below:0,above:0};
      for(const m of models){ const v=nv(k,m.i); if(!Number.isFinite(v)) continue; const side=v===b?'eq':v>b-1&&v<b?'below':v>b&&v<=b+1?'above':null; if(!side) continue;
        cnt[side]++; const lab=m.hit>=0?label(m.hit):fbName; z[side].set(lab,(z[side].get(lab)||0)+1); }
      if(cnt.eq+cnt.below+cnt.above) boundaries.push({field:l,key:k,value:b,eq:cnt.eq,below:cnt.below,above:cnt.above,
        to:Object.fromEntries(['eq','below','above'].map(sd=>[sd,[...z[sd].entries()].sort((x,y)=>y[1]-x[1]).map(([lab,c])=>({label:lab,models:c}))]))}); } }
  const cuts=k=>{
    const B=[...new Set(conds.flatMap(cs=>cs.filter(c=>c.k===k).flatMap(c=>[c.lo,c.hi])).filter(Number.isFinite))].sort((x,y)=>x-y);
    const points=new Set(conds.flatMap(cs=>cs.filter(c=>c.num&&c.k===k).flatMap(c=>[c.range[2]?c.lo:null,c.range[3]?null:c.hi])).filter(Number.isFinite));
    const I=[]; let a=-Infinity;
    for(const b of B){ I.push([a,b,false,!points.has(b)]); if(points.has(b)) I.push([b,b,true,true]); a=b; }
    I.push([a,Infinity,false,false]); return I;
  };
  const DI=cuts('DOORS'), HI=cuts('HEIGHT'), WI=cuts('WIDTH');
  const cellOf=(I,v)=>Number.isFinite(v)?I.findIndex(range=>inRuleRange(v,range)):-1;
  const seen=new Map();
  for(const m of models){ const i=m.i, pk=tv('FB',i)+'\u0001'+tv('FREEZPOS',i); let o=seen.get(pk); if(!o){ o={fb:tv('FB',i),fp:tv('FREEZPOS',i),cells:new Set()}; seen.set(pk,o); }
    const d=cellOf(DI,nv('DOORS',i)), hh=cellOf(HI,nv('HEIGHT',i)), w=cellOf(WI,nv('WIDTH',i)); if(d>=0&&hh>=0&&w>=0) o.cells.add(d+','+hh+','+w); }
  const covers=(fb,fp,d,hh,w)=>conds.some(cs=>cs.every(c=>{
    if(!c.num) return c.set.has(c.k==='FB'?fb:fp);
    const [lo,hi,includeMin,includeMax]=c.k==='DOORS'?DI[d]:c.k==='HEIGHT'?HI[hh]:WI[w];
    return (lo>c.lo||lo===c.lo&&(!includeMin||c.range[2]))&&(hi<c.hi||hi===c.hi&&(!includeMax||c.range[3]));
  }));
  const iText=([lo,hi,includeMin,includeMax],unit)=>{
    if(lo===hi)return '='+lo+unit;
    const parts=[];
    if(Number.isFinite(lo))parts.push((includeMin?'≥':'>')+lo);
    if(Number.isFinite(hi))parts.push((includeMax?'≤':'<')+hi);
    return parts.length?parts.join(' ')+unit:'任意';
  };
  for(const o of seen.values()) for(let d=0;d<DI.length;d++){
    const free=[]; for(let hh=0;hh<HI.length;hh++) for(let w=0;w<WI.length;w++) if(!o.cells.has(d+','+hh+','+w)&&!covers(o.fb,o.fp,d,hh,w)) free.push([hh,w]);
    if(!free.length) continue;
    const head=[o.fb&&'F/B '+o.fb,'门数 '+iText(DI[d],''),o.fp&&'冷冻位置 '+o.fp].filter(Boolean).join(' · ');
    if(free.length===HI.length*WI.length){ gaps.push(head+' · 任意高度和宽度'); continue; }
    for(let hh=0;hh<HI.length;hh++){ const ws=free.filter(x=>x[0]===hh).map(x=>x[1]).sort((x,y)=>x-y); if(!ws.length) continue;
      const runs=[]; for(const w of ws){ const last=runs[runs.length-1]; if(last&&last[1]===w-1) last[1]=w; else runs.push([w,w]); }
      runs.forEach(([w0,w1])=>gaps.push(head+(HI.length>1?' · 高度 '+iText(HI[hh],' cm'):'')+' · 宽度 '+iText([WI[w0][0],WI[w1][1],WI[w0][2],WI[w1][3]],' cm'))); } }
  }
  /* 3.11.0：高度 / 宽度没写下限的规则，会把尺寸为 0（多半是缺失）的型号也归进来；hitlist 原表要求 > 0 */
  const zeroSize=[];
  rules.forEach((_,r)=>conds[r].forEach(c=>{ if(!c.num||c.k==='DOORS'||c.lo!==-Infinity) return; let mo=0,un=0; for(const m of models){ if(m.hit!==r) continue; const v=nv(c.k,m.i); if(Number.isFinite(v)&&v<=0){ mo++; un+=m.u; } }
    if(mo) zeroSize.push({rule:r,label:label(r),key:c.k,field:c.l,models:mo,units:un,unitShare:uT?un/uT:0}); }));
  return {hasModel:!!MC,fallback:fbName,total:{models:M.size,units:uT},covered:{models:mC,units:uC},zeroSize,
    uncovered,boundaries,rules:ruleStat.map(st=>({label:st.label,models:st.models,units:st.units,also:[...st.also.entries()].map(([by,c])=>({by,label:label(by),models:c}))})),gaps};
}

/* 与导入的「分类1」对账：按销量算一致率，列出差异最大的组合 */
function reconcileCAT1(ds){
  const S=ds.dcols.SEG, C1=ds.cols.CAT1; if(!S||!C1) return null;
  const nk=s=>normTxt(s).replace(/\s+/g,'');
  const U=ds.cols.UNITS.vals; let same=0, tot=0; const diff=new Map();
  for(let i=0;i<ds.n;i++){
    const u=U[i]; if(!(u>0)) continue; tot+=u;
    const a=S.labels[S.codes[i]], b=C1.labels[C1.codes[i]];
    if(nk(a)===nk(b)) same+=u; else { const k=b+'\u0001'+a; diff.set(k,(diff.get(k)||0)+u); }
  }
  const top=[...diff.entries()].sort((p,q)=>q[1]-p[1]).slice(0,12).map(([k,u])=>{ const [b,a]=k.split('\u0001'); return {imported:b,rule:a,share:tot>0?u/tot:0}; });
  return {rate:tot>0?same/tot:NaN,top};
}

/* 规则 → 一句话描述（用于提示） */
function ruleText(r){
  const p=[];
  for(const [k,l] of RULE_SET){ const v=r[k]; if(v&&v.length) p.push(`${l}=${v.join('/')}`); }
  for(const [k,l] of RULE_NUM){ const b=r[k]; if(!b) continue; const [lo,hi]=b; const nm=l.replace(' cm','');
    const [, ,includeMin,includeMax]=ruleRange(r,k), upper=includeMax?'≤':'<';
    if(lo!=null&&hi!=null) p.push(`${lo}${includeMin?'≤':'<'}${nm}${upper}${hi}`); else if(lo!=null) p.push(`${nm}${includeMin?'≥':'>'}${lo}`); else if(hi!=null) p.push(`${nm}${upper}${hi}`); }
  return p.join('，')||'（无条件，全部命中）';
}

/* 4.1.0：行级分类公式。仅解释受支持语法，不执行 JS，不按位置猜字段。 */
(function(root){
'use strict';
const FUN=new Set(['IF','IFS','AND','OR','NOT','ISBLANK','ISNUMBER','IFERROR']);
function parse(input){
 const s=String(input).trim().replace(/^\\?=/,'');let pos=0,tokens=[];
 while(pos<s.length){if(/\s/.test(s[pos])){pos++;continue;}const rem=s.slice(pos);let m;
  if(rem[0]==='"'){let v='',j=1,closed=false;for(;j<rem.length;j++){if(rem[j]==='"'){if(rem[j+1]==='"'){v+='"';j++;}else{closed=true;j++;break;}}else v+=rem[j];}if(!closed)throw Error('字符串缺少结束引号');tokens.push({t:'value',v});pos+=j;}
  else if((m=rem.match(/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/))){tokens.push({t:'value',v:+m[0]});pos+=m[0].length;}
  else if((m=rem.match(/^\$?([A-Za-z]{1,3})\$?(\d+)(?![A-Za-z0-9_])/))){if(m[0].includes('$'))throw Error('固定引用 '+m[0]+' 请先改为当前行引用，或在公式中写明参数值');tokens.push({t:'ref',col:m[1].toUpperCase(),row:+m[2]});pos+=m[0].length;}
  else if((m=rem.match(/^[A-Za-z_][A-Za-z_0-9.]*/))){tokens.push({t:'name',v:m[0].toUpperCase()});pos+=m[0].length;}
  else if((m=rem.match(/^(>=|<=|<>|[=><+*/(),;\-])/))){tokens.push({t:m[0]===';'?',':m[0]});pos+=m[0].length;}
  else throw Error('不支持的位置：'+rem.slice(0,24)+'（跨表、区域或查找公式请先展开为行级字段）');
 }
 let n=0;const peek=()=>tokens[n],take=t=>{if(peek()?.t!==t)throw Error('这里需要 '+t);return tokens[n++];};
 function atom(){const t=peek();if(!t)throw Error('公式未结束');if(t.t==='value'){n++;return {type:'literal',value:t.v};}if(t.t==='ref'){n++;return {type:'ref',column:t.col,row:t.row};}if(t.t==='('){n++;const a=expr();take(')');return a;}if(t.t==='-'||t.t==='+'){n++;return {type:'unary',op:t.t,arg:atom()};}if(t.t==='name'){n++;if(t.v==='TRUE'||t.v==='FALSE')return {type:'literal',value:t.v==='TRUE'};if(!FUN.has(t.v))throw Error('暂不支持函数 '+t.v);take('(');const args=[];if(peek()?.t!==')'){args.push(expr());while(peek()?.t===','){n++;args.push(expr());}}take(')');const k=args.length;if(t.v==='IF'&&k!==3||['NOT','ISBLANK','ISNUMBER'].includes(t.v)&&k!==1||t.v==='IFERROR'&&k!==2||t.v==='IFS'&&(k<2||k%2)||['AND','OR'].includes(t.v)&&!k)throw Error(t.v+' 参数数量不正确');return {type:'call',name:t.v,args};}throw Error('无法识别的表达式');}
 function mul(){let a=atom();while(['*','/'].includes(peek()?.t)){const op=tokens[n++].t;a={type:'binary',op,left:a,right:atom()};}return a;}
 function add(){let a=mul();while(['+','-'].includes(peek()?.t)){const op=tokens[n++].t;a={type:'binary',op,left:a,right:mul()};}return a;}
 function expr(){let a=add();if(['=','<>','>','>=','<','<='].includes(peek()?.t)){const op=tokens[n++].t;a={type:'binary',op,left:a,right:add()};}return a;}
 const ast=expr();if(n!==tokens.length)throw Error('公式尾部有未识别内容');const refs=[];walk(ast,a=>{if(a.type==='ref')refs.push(a);});if(new Set(refs.map(r=>r.row)).size>1)throw Error('公式引用了不同行，不能直接解释为单条记录规则');return {ast,columns:[...new Set(refs.map(r=>r.column))]};
}
function walk(a,fn){fn(a);if(a.type==='binary'){walk(a.left,fn);walk(a.right,fn);}if(a.type==='unary')walk(a.arg,fn);if(a.type==='call')a.args.forEach(x=>walk(x,fn));}
function bind(ast,map){const a=JSON.parse(JSON.stringify(ast));walk(a,x=>{if(x.type==='ref'){if(!map[x.column])throw Error('请对应 '+x.column+' 列');x.key=map[x.column];delete x.row;}});return a;}
function validate(rs){if(!rs.expressions)return;const ex=rs.expressions;for(const key of Object.keys(ex)){if(!['SEG','SEGG'].includes(key))throw Error('此版支持分类、分类大类两个计算结果');if(!ex[key]?.ast)throw Error('缺少分类表达式');walk(ex[key].ast,a=>{if(!['literal','ref','call','binary','unary'].includes(a.type))throw Error('表达式格式错误');if(a.type==='ref'&&!a.key)throw Error('存在未对应字段');if(a.type==='call'&&!FUN.has(a.name))throw Error('不支持函数 '+a.name);if(a.type==='binary'&&!['=','<>','>','>=','<','<=','+','-','*','/','contains','in'].includes(a.op))throw Error('不支持操作符');});}
 const seen=new Set(),visiting=new Set();function visit(k){if(visiting.has(k))throw Error('分类与大类存在循环引用');if(seen.has(k)||!ex[k])return;visiting.add(k);walk(ex[k].ast,a=>{if(a.type==='ref'&&ex[a.key])visit(a.key);});visiting.delete(k);seen.add(k);}Object.keys(ex).forEach(visit);
}
const err=msg=>({formulaError:msg}),isErr=v=>v&&typeof v==='object'&&v.formulaError;
function operation(op,a,b){if(isErr(a))return a;if(isErr(b))return b;
 if(['+','-','*','/'].includes(op)){const x=a==null?0:Number(a),y=b==null?0:Number(b);if(!Number.isFinite(x)||!Number.isFinite(y))return err('数值无效');return op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:y===0?err('除零'):x/y;}
 if(op==='contains')return String(a??'').toUpperCase().includes(String(b??'').toUpperCase());
 if(op==='in')return String(b??'').split('|').map(x=>x.toUpperCase()).includes(String(a??'').toUpperCase());
 if(a==null)a=typeof b==='string'?'':typeof b==='boolean'?false:0;if(b==null)b=typeof a==='string'?'':typeof a==='boolean'?false:0;
 let c;if(typeof a===typeof b){a=typeof a==='string'?a.toUpperCase():a;b=typeof b==='string'?b.toUpperCase():b;c=a===b?0:a<b?-1:1;}else{const rank=x=>typeof x==='boolean'?3:typeof x==='string'?2:1;c=rank(a)-rank(b);}
 return op==='='?c===0:op==='<>'?c!==0:op==='>'?c>0:op==='>='?c>=0:op==='<'?c<0:c<=0;
}
function compile(a,get){if(a.type==='literal')return ()=>a.value;if(a.type==='ref')return get(a.key);if(a.type==='unary'){const f=compile(a.arg,get);return i=>operation(a.op==='-'?'*':'+',a.op==='-'?-1:0,f(i));}if(a.type==='binary'){const l=compile(a.left,get),r=compile(a.right,get);return i=>operation(a.op,l(i),r(i));}
 const f=a.args.map(x=>compile(x,get));return i=>{const name=a.name;if(name==='IF'){const c=f[0](i);return isErr(c)?c:f[c?1:2](i);}if(name==='IFERROR'){const v=f[0](i);return isErr(v)?f[1](i):v;}if(name==='IFS'){for(let j=0;j<f.length;j+=2){const c=f[j](i);if(isErr(c))return c;if(c)return f[j+1](i);}return err('IFS未命中');}if(name==='ISBLANK')return f[0](i)==null;if(name==='ISNUMBER')return typeof f[0](i)==='number';if(name==='NOT'){const c=f[0](i);return isErr(c)?c:!c;}const vs=f.map(x=>x(i)),e=vs.find(isErr);return e|| (name==='AND'?vs.every(Boolean):vs.some(Boolean));};
}
function classify(ds,rs,legacy){validate(rs);const old=legacy(ds,rs),ex=rs.expressions,fs={},active=new Set();let errors=0;const get=k=>{if(fs[k])return fs[k];if(ex[k]){if(active.has(k))throw Error('循环引用');active.add(k);const f=compile(ex[k].ast,get);active.delete(k);return fs[k]=f;}if(k==='SEG')return i=>old.labels[old.codes[i]];if(k==='SEGG')return i=>old.glabels[old.gcodes[i]];const c=ds.cols[k]||ds.dcols?.[k];if(!c)throw Error('当前数据没有字段 '+k);if(c.raw)return i=>{const v=AnyDRaw.get(c,i);return v&&typeof v==='object'&&v.error?err(v.error):v;};if(c.kind==='cat')return i=>{const v=c.labels[c.codes[i]];return v==='(空)'?null:k==='DOORS'&&/^\d+(\.\d+)?$/.test(v)?Number(v):v;};return i=>Number.isFinite(c.vals[i])?c.vals[i]:null;};
 const sf=get('SEG'),gf=get('SEGG'),labels=[],glabels=[],lm=new Map(),gm=new Map(),codes=new Int32Array(ds.n),gcodes=new Int32Array(ds.n),hits=new Float64Array(1);const code=(v,ls,m)=>{if(isErr(v)){errors++;v='(计算错误)';}const s=v==null||v===''?'(空)':String(v);if(!m.has(s)){m.set(s,ls.length);ls.push(s);}return m.get(s);};
 for(let i=0;i<ds.n;i++){codes[i]=code(sf(i),labels,lm);gcodes[i]=code(gf(i),glabels,gm);hits[0]+=Math.max(0,ds.cols.UNITS?.vals[i]||0);}return {labels,glabels,codes,gcodes,hits,errors};}
function describe(a,label=k=>k){if(a.type==='literal')return typeof a.value==='string'?'“'+a.value+'”':String(a.value);if(a.type==='ref')return label(a.key||a.column);if(a.type==='unary')return a.op+describe(a.arg,label);if(a.type==='binary')return describe(a.left,label)+' '+({'=':'＝','<>':'≠','>=':'≥','<=':'≤',contains:'包含',in:'属于'}[a.op]||a.op)+' '+describe(a.right,label);if(a.name==='AND'||a.name==='OR')return a.args.map(x=>'('+describe(x,label)+')').join(a.name==='AND'?' 且 ':' 或 ');return a.name+'('+a.args.map(x=>describe(x,label)).join('，')+')';}
root.AnyDFormula={parse,bind,validate,classify,describe,walk,operation,compile,isErr};
})(globalThis);

function classifyRows(ds,rs){return rs.expressions?AnyDFormula.classify(ds,rs,legacyClassifyRows):legacyClassifyRows(ds,rs);}
