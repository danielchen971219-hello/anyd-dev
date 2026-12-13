/* src/chart.js */
/* 多维看板 v4 · 图表配置生成（源自 v3 chartSpec；对比改为 同比/环比 × 变化/并排） */
'use strict';
/* ============================== 图表 ============================== */
function tokens(){
  const cs=getComputedStyle(document.documentElement), g=n=>cs.getPropertyValue(n).trim();
  return {surface:g('--surface'),ink:g('--ink'),ink2:g('--ink-2'),muted:g('--muted'),grid:g('--grid'),axis:g('--axis'),border:g('--border'),
    s:[1,2,3,4,5,6,7,8].map(i=>g('--s'+i)),other:g('--other'),hlmute:g('--hl-mute'),seqLo:g('--seq-lo'),seqHi:g('--seq-hi'),
    neg:g('--div-neg'),mid:g('--div-mid'),pos:g('--div-pos'),font:g('--font')};
}
function seriesColors(key,labels,cfg,T){
  const f=F(key), out=new Array(labels.length).fill(null);
  if(f.kind==='time'||f.ord){ let k=0; labels.forEach((l,i)=>{ out[i]=l===OTHER?T.other:T.s[(k++)%8]; }); return out; }
  const gr=globalRank(key,cfg.bins), used=new Set();
  labels.forEach((l,i)=>{ if(l===OTHER){ out[i]=T.other; return; } const r=gr.get(l); if(r!=null&&r<8&&!used.has(r)){ out[i]=T.s[r]; used.add(r); } });
  const free=[0,1,2,3,4,5,6,7].filter(r=>!used.has(r));
  labels.forEach((l,i)=>{ if(out[i]==null) out[i]=free.length?T.s[free.shift()]:T.other; });
  return out;
}
const NOX_TYPES=['season','scatter','histogram','lifecycle','ecdf','parallel','polar','upset','density','splom','hexbin'];   // 不需要分组也能画的图
function resolveChart(res){
  const c=res.cfg, EXT=res.ext||{};
  if(NOX_TYPES.includes(c.chart)&&EXT[c.chart]&&EXT[c.chart].ok) return c.chart;
  if(!c.x) return 'hero';
  let t=c.chart||'auto'; if(t==='table') return 'table';
  const X=F(c.x), xTime=X.kind==='time', xOrd=xTime||!!res.A.X.ord;
  const side=!!(res.cmp&&c.cmpMode==='side'&&res.prev&&!c.s), delta=!!(res.cmp&&c.cmpMode!=='side'&&res.prev);
  const multi=side||!!c.s;
  const ovOn=!!(res.ov&&res.ov.vals&&!c.s&&!delta&&!side);
  const nEx=!c.s&&res.extras?res.extras.length:0;
  if(nEx>=2){   // 3.5.0：旁边再看 2 个以上 → 指标并列图：分组是月份时上下排，其余横条 + 右侧每个指标一栏
    if(!['auto','bar','barh','line'].includes(t)) t='auto';
    if(t==='auto') t=xTime?'bar':'barh';
    if(t==='line'&&!xTime) t='barh';
    return t;
  }
  if(t==='auto'){
    if(ovOn) t=comboVertical(res,xTime,xOrd&&!ORDER_ONLY.has(c.x))?'bar':'barh';   // 3.4.1：叠加时竖柱 + 右轴，放不下才用横条 + 右侧并列一栏
    else if(delta) t=c.s?(xTime?'line':'bar'):(xTime?'bar':'barh');
    else if(side) t=xTime?'line':(xOrd?'bar':'barh');
    else if(xTime) t=(c.s&&res.show==='pct_x')?'area':'line';
    else if(c.s) t=xOrd?'stack':'stackh';
    else t=xOrd?'bar':'barh';
  }
  const fallback=()=>xTime?'line':(xOrd?'bar':'barh');
  if(t==='pie'&&(multi||!res.M.additive||delta)) t=fallback();
  if(t==='treemap'&&(!res.M.additive||delta||side)) t=fallback();
  if(t==='heatmap'&&!c.s) t=fallback();
  if((t==='stack'||t==='stackh'||t==='area')&&(delta||side||!multi)) t=t==='stackh'?'barh':t==='area'?'line':'bar';
  if((t==='stack'||t==='stackh'||t==='area')&&res.show==='value'&&!res.M.additive) t=xTime?'line':'bar';
  if(t==='mekko'&&(!c.s||!res.M.additive||delta||side)) t=c.s?(xOrd?'stack':'stackh'):fallback();   // 马赛克：要有组内区分、可加总的指标
  if(t==='bubble'&&!(res.bub&&res.bub.ok)) t=fallback();
  if(t==='bmatrix'&&!(c.s&&res.bm&&res.bm.ok)) t=c.s?'heatmap':fallback();   // 气泡矩阵：要有组内区分
  if(t==='lollipop'&&c.s) t=xOrd?'stack':'stackh';
  if(t==='sankey'&&(!c.s||!res.M.additive||delta||side)) t=c.s?(xOrd?'stack':'stackh'):fallback();
  if(t==='stream'&&!(xTime&&c.s&&res.M.additive&&!delta&&!side)) t=c.s?(xTime?'area':'stack'):fallback();
  if(['waterfall','slope','dumbbell','pareto','boxplot','ladder','radar','pyramid','bullet','waffle','ecdf','ridgeline','violin','polar','parallel','upset','control','parcats','density','splom','hexbin','errorbar'].includes(t)&&!(EXT[t]&&EXT[t].ok)) t=fallback();
  if(t==='bump'&&!(xTime&&c.s)) t=c.s?(xTime?'line':'stack'):fallback();
  if(t==='multiples'&&!c.s) t=fallback();
  if((t==='sunburst'||t==='icicle')&&(!res.M.additive||delta||side)) t=c.s?(xOrd?'stack':'stackh'):fallback();
  if((t==='map'||t==='bubblemap')&&(c.x!=='COUNTRY'||c.s||typeof AnyDGeo==='undefined'||!res.sel.x.labels.some(l=>l!==OTHER&&AnyDGeo.resolveCountry(l)))) t=fallback();
  if(t==='windrose'&&(!res.M.additive||delta||side)) t=c.s?(xOrd?'stack':'stackh'):fallback();
  if(NOX_TYPES.includes(t)) t=fallback();   // 气泡：要能算出份额和同比
  return t;
}
const CHART_MAX=60;
const ORDER_ONLY=new Set(['SEG','SEGG']);   // 分类、分类大类：有固定的显示顺序，但不是先后递进，叠加时按没顺序的分组处理（画点不连线）
/* 叠加一个指标时用竖柱还是横条：月份一定竖；有顺序的分组（价格段、能效等）≤15 项竖；没顺序的分组（品牌、集团等）≤12 项且名称不超过 10 个字才竖 */
function comboVertical(res,xTime,xOrd){
  const L=res.sel.x.labels.slice(0,CHART_MAX), n=L.length;
  if(xTime) return true;
  if(xOrd) return n<=15;
  return n<=12&&L.every(l=>String(l).length<=10);
}
/* 3.10.0：首位度标签的样式（关注对象加粗着色） */
function primRich(T,size){ return {hl:{color:T.s[0],fontWeight:700,fontSize:size}}; }
/* 3.10.0：图右上角标「首位度 x.x：A > B · 去年 y.y（±z）」；会跟着图进导出图片、看板卡片、报告 */
function chartSpec(res,T,mini){
  const sp=chartSpecCore(res,T,mini), b=res.primBadge;
  if(sp&&sp.option){
    const o0=sp.option;
    if(o0.animation===undefined) o0.animation=true;
    if(o0.animationDuration===undefined) o0.animationDuration=200;
    if(o0.animationDurationUpdate===undefined) o0.animationDurationUpdate=160;
    if(!o0.animationEasing) o0.animationEasing='cubicOut';
    if(o0.animationThreshold===undefined) o0.animationThreshold=1000;
    if(o0.hoverLayerThreshold===undefined) o0.hoverLayerThreshold=2000;
    if(Array.isArray(o0.series)) o0.series.forEach(s=>{ if(s&&(s.type==='scatter'||s.type==='bar'||s.type==='line')&&s.progressive===undefined){ s.progressive=800; s.progressiveThreshold=1500; } });
  }
  if(!b||!sp||!sp.option) return sp;
  const o=sp.option, dy=mini?16:20, bump=x=>{ if(x&&typeof x.top==='number') x.top+=dy; else if(x&&x.top==null) x.top=(mini?40:60)+dy; };
  (Array.isArray(o.grid)?o.grid:[o.grid||(o.grid={})]).forEach(bump);
  if(o.title) (Array.isArray(o.title)?o.title:[o.title]).forEach(t=>{ if(typeof t.top==='number') t.top+=dy; else if(t.top==null) t.top=dy; });
  if(o.legend) (Array.isArray(o.legend)?o.legend:[o.legend]).forEach(l=>{ if(typeof l.top==='number') l.top+=dy; else if(l.top==null) l.top=dy; });
  const g={type:'text',right:8,top:0,z:100,silent:true,style:{text:b.text,fill:b.small?T.muted:T.ink,font:`600 ${mini?10:12}px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif`,rich:{hl:{fill:T.s[0],fontWeight:700,fontSize:mini?10:12}}}};
  o.graphic=(Array.isArray(o.graphic)?o.graphic:o.graphic?[o.graphic]:[]).concat([g]);
  sp.primBadge=b.plain; return sp;
}
function chartSpecCore(res,T,mini){
  const c=res.cfg, M=res.M, cur=res.cur, prev=res.prev, show=res.show;
  const type=resolveChart(res);
  if(type==='hero'||type==='table') return {type};
  const side=!!(res.cmp&&c.cmpMode==='side'&&prev&&!c.s), delta=!!(res.cmp&&c.cmpMode!=='side'&&prev);
  const base=res.cmp?res.cmp.base:'';
  const baseKind=show==='value'?M.fmt:'pct', kind=delta?(show==='value'?'gr':'pp'):baseKind;
  const dlt=(x,y)=>show==='value'?(y>0?x/y-1:NaN):x-y;
  const allX=res.sel.x.labels, NX=Math.min(allX.length,CHART_MAX), xs=allX.slice(0,NX);
  const hl=String(c.hl||'').trim().toLowerCase();
  const fs=mini?10:11;
  const LB=c.labels==='on'||c.labels==='off'?c.labels:'auto', labOn=LB==='on', labOff=LB==='off';   // 数字标签：自动 / 显示 / 隐藏
  const textStyle={fontFamily:T.font,color:T.ink2,fontSize:fs};
  const ttBase={confine:true,backgroundColor:T.surface,borderColor:T.border,borderWidth:1,padding:[10,12],textStyle:{color:T.ink,fontSize:12,fontFamily:T.font},extraCssText:'box-shadow:0 10px 28px rgba(15,23,42,.16);border-radius:10px;'};
  const row=(color,val,name,sub)=>`<div class="tt-r"><i style="background:${esc(color)}"></i><b>${esc(val)}</b><span>${esc(name)}</span>${sub?`<em>${esc(sub)}</em>`:''}</div>`;
  const sub=(a,b)=>{ const p=[]; if(show!=='value') p.push(fmt(cur.raw[a][b],M.fmt,true)); if(delta){ p.push('本期 '+fmt(cur.v[a][b],baseKind,true)); p.push(base+' '+fmt(prev.v[a][b],baseKind,true)); } return p.join(' · '); };
  const ss=res.sel.s.labels;

  if(type==='map'||type==='bubblemap'){   // 国家地理地图（分级设色 / 气泡地图，离线 Natural Earth 精细国界）
    const geo=AnyDGeo, hits=[];
    let mn=Infinity, mx=-Infinity;
    for(let a=0;a<NX;a++){
      const l=xs[a]; if(l===OTHER) continue;
      const co=geo.resolveCountry(l); if(!co) continue;
      const v=delta?dlt(cur.v[a][0],prev.v[a][0]):cur.v[a][0];
      if(!Number.isFinite(v)) continue;
      if(v<mn) mn=v; if(v>mx) mx=v;
      hits.push({l,a,co,v});
    }
    const scope=geo.autoScope(hits.map(d=>d.l));
    const mapName=geo.ensureEchartsMap(typeof echarts!=='undefined'?echarts:null, scope);
    const vp=geo.computeViewport(scope, hits.map(d=>d.l), null);
    const nameMap=geo.nameMapOf(scope, hits.map(d=>d.l));
    const m=Math.max(Math.abs(mn),Math.abs(mx))||1;
    const lo=delta?-m:(mn===mx?0:Math.min(0,mn)), hi=delta?m:(mx>lo?mx:lo+1);
    const isDark=T.surface&&/^#(0|1|2)/i.test(T.surface);
    const oceanBg=isDark?'#111827':'#f4f7fb';
    if(type==='bubblemap'){
      const pillBg=isDark?'rgba(15,23,42,0.85)':'rgba(255,255,255,0.90)';
      const pillBd=isDark?'rgba(148,163,184,0.35)':'rgba(15,23,42,0.16)';
      const bData=hits.map(d=>{
        const isHl=hl&&String(d.l).toLowerCase()===hl;
        const sz=Math.max(mini?14:18,Math.min(mini?42:58,Math.round((mini?12:16)+Math.sqrt(Math.abs(d.v)/m)*(mini?28:40))));
        const colr=delta?(d.v>=0?T.pos:T.neg):(isHl?T.s[1]:T.s[0]);
        return {name:d.l,value:[d.co.center[0],d.co.center[1],d.v],symbolSize:sz,_a:d.a,_code:d.co.code,
          itemStyle:{color:colr,opacity:0.84,borderColor:'#ffffff',borderWidth:1.6,shadowBlur:10,shadowColor:'rgba(15,23,42,0.22)'},
          label:{show:!labOff,position:sz>=40?'inside':'top',distance:4,
            backgroundColor:sz>=40?'transparent':pillBg,borderColor:sz>=40?'transparent':pillBd,borderWidth:sz>=40?0:0.7,borderRadius:5,padding:sz>=40?0:[2,5],
            formatter:mini?`${d.l}`:`{n|${d.l}}\n{v|${fmt(d.v,kind,true)}}`,
            rich:{n:{color:sz>=40?'#ffffff':T.ink,fontWeight:700,fontSize:mini?9:10,lineHeight:13,align:'center'},
              v:{color:sz>=40?'#ffffff':colr,fontWeight:600,fontSize:mini?8:10,lineHeight:13,align:'center'}}}};
      });
      return {type,NX:hits.length,option:{backgroundColor:oceanBg,textStyle,
        tooltip:Object.assign({trigger:'item',formatter:p=>{
          const d=p.data;
          if(!d||!(d._a>=0)) return `<div class="tt-h">${esc(p.name)}</div><div class="tt-r"><span>当前数据暂无该国家记录</span></div>`;
          return `<div class="tt-h">${esc(xs[d._a])}</div>`+row(p.color||T.s[0],fmt(d.value[2],kind),M.label,sub(d._a,0));
        }},ttBase),
        geo:{map:mapName,roam:!mini,center:vp.center,zoom:vp.zoom,aspectScale:scope==='europe'?0.72:0.75,nameMap,
          top:mini?8:12,bottom:mini?8:14,left:12,right:12,
          itemStyle:{areaColor:isDark?'#253142':'#dfe6ee',borderColor:isDark?'rgba(15,23,42,0.78)':'rgba(255,255,255,0.88)',borderWidth:0.75,
            shadowColor:isDark?'rgba(0,0,0,0.4)':'rgba(15,23,42,0.12)',shadowBlur:10,shadowOffsetY:3},
          emphasis:{itemStyle:{opacity:1,borderColor:T.ink,borderWidth:1.2},label:{show:false}},
          regions:geo.politicalRegions(scope,isDark,hits.map(d=>d.co.code),null,nameMap)},
        series:[{type:'scatter',coordinateSystem:'geo',name:M.label,z:6,data:bData}]}};
    }
    const data=hits.map(d=>{
      const tNorm=delta?Math.abs(d.v)/m:(d.v-lo)/((hi-lo)||1);
      const darkText=tNorm>0.56;
      return {name:nameMap[d.co.code]||d.l,value:d.v,_a:d.a,_code:d.co.code,
        label:{show:!labOff,color:darkText?'#ffffff':T.ink,textShadowColor:darkText?'rgba(0,0,0,.38)':'transparent',textShadowBlur:darkText?2:0,
          formatter:mini?`${d.l}`:`{n|${d.l}}\n{v|${fmt(d.v,kind,true)}}`,
          rich:{n:{fontWeight:600,fontSize:mini?9:10,lineHeight:13},v:{fontSize:mini?8:10,lineHeight:13}}}};
    });
    const emptyArea=isDark?'#1f2937':'#e9eff6', borderCol=isDark?'#334155':'#ffffff';
    return {type,NX:hits.length,option:{backgroundColor:oceanBg,textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{
        const d=p.data;
        if(!d||!(d._a>=0)) return `<div class="tt-h">${esc(p.name)}</div><div class="tt-r"><span>当前数据暂无该国家记录</span></div>`;
        return `<div class="tt-h">${esc(xs[d._a])}</div>`+row(p.color||T.s[0],fmt(d.value,kind),M.label,sub(d._a,0));
      }},ttBase),
      visualMap:{min:lo,max:hi,calculable:false,orient:'horizontal',left:'center',bottom:6,itemWidth:10,itemHeight:mini?110:180,textStyle:{color:T.muted,fontSize:10},formatter:axisFmt(kind),
        inRange:{color:delta?[T.neg,T.mid,T.pos]:[T.seqLo,T.seqHi]}},
      series:[{type:'map',map:mapName,roam:!mini,center:vp.center,zoom:vp.zoom,aspectScale:scope==='europe'?0.72:0.75,
        nameMap,selectedMode:false,top:mini?10:14,bottom:mini?34:46,left:12,right:12,
        itemStyle:{areaColor:emptyArea,borderColor:borderCol,borderWidth:0.8,shadowColor:isDark?'rgba(0,0,0,0.35)':'rgba(15,23,42,0.1)',shadowBlur:6,shadowOffsetY:2},
        emphasis:{label:{show:true,color:T.ink,fontWeight:600},itemStyle:{areaColor:T.s[1],borderColor:T.ink,borderWidth:1.2}},
        label:{show:false},
        data}]}};
  }
  if(type==='windrose'){   // 风玫瑰图（极坐标堆叠条形：支持 1–12 月周期 × 分层，或任意类别 × 分层）
    const isMonth=c.x==='T_M';
    let angLabs=[], mat=[];
    const ns=c.s?ss.length:1;
    if(isMonth){
      angLabs=Array.from({length:12},(_,i)=>`${i+1}月`);
      mat=Array.from({length:12},()=>new Float64Array(ns));
      for(let a=0;a<NX;a++){
        const mo=parseInt(String(xs[a]).slice(5,7),10)-1;
        if(!(mo>=0&&mo<12)) continue;
        for(let b=0;b<ns;b++){ const rv=cur.raw[a][b]; if(rv>0) mat[mo][b]+=rv; }
      }
    }else{
      const keep=[]; for(let a=0;a<NX;a++) if(xs[a]!==OTHER) keep.push(a);
      const cut=keep.slice(0,16);
      angLabs=cut.map(a=>xs[a]);
      mat=cut.map(a=>{ const r=new Float64Array(ns); for(let b=0;b<ns;b++){ const rv=cur.raw[a][b]; r[b]=rv>0?rv:0; } return r; });
    }
    const totAll=mat.reduce((s0,r)=>s0+r.reduce((s1,v)=>s1+v,0),0)||1;
    const valKind=show==='value'?M.fmt:'pct';
    const valsOf=(ri,b)=>{
      const rv=mat[ri][b];
      if(show==='value') return rv;
      if(show==='pct_x'){ const rt=mat[ri].reduce((s1,v)=>s1+v,0)||1; return rv/rt; }
      return rv/totAll;
    };
    const cols=c.s?seriesColors(c.s,ss,c,T):[T.s[0]];
    const wrSeries=Array.from({length:ns},(_,b)=>({
      type:'bar',coordinateSystem:'polar',stack:'wr',name:c.s?ss[b]:M.label,
      itemStyle:{color:cols[b],borderColor:T.surface,borderWidth:0.8},
      data:angLabs.map((_,ri)=>valsOf(ri,b)),
    }));
    return {type,NX:angLabs.length,option:{textStyle,
      tooltip:Object.assign({trigger:'axis',axisPointer:{type:'shadow'},formatter:ps=>{
        const arr=Array.isArray(ps)?ps:[ps], ri=arr[0]?arr[0].dataIndex:0;
        let tot=0; arr.forEach(p=>{ if(Number.isFinite(p.value)) tot+=p.value; });
        const lines=arr.filter(p=>p.value>0).sort((a,b)=>b.value-a.value).slice(0,10).map(p=>row(p.color,fmt(p.value,valKind,true),p.seriesName));
        return `<div class="tt-h">${esc(angLabs[ri])}</div>${lines.join('')}`+(arr.length>1?`<div class="tt-r"><span>合计</span><b>${esc(fmt(tot,valKind,true))}</b></div>`:'');
      }},ttBase),
      legend:c.s?{type:'scroll',top:0,left:'center',itemWidth:12,itemHeight:8,textStyle:{color:T.ink2,fontSize:mini?10:fs}}:undefined,
      polar:{radius:['14%',mini?'72%':'76%'],center:['50%',c.s?(mini?'56%':'55%'):'52%']},
      angleAxis:{type:'category',data:angLabs,startAngle:90,clockwise:true,axisLine:{lineStyle:{color:T.axis}},axisTick:{show:false},axisLabel:{color:T.ink2,fontSize:mini?9:fs}},
      radiusAxis:{axisLine:{show:false},axisTick:{show:false},splitLine:{lineStyle:{color:T.grid,type:'dashed'}},axisLabel:{color:T.muted,fontSize:9,formatter:axisFmt(valKind)}},
      series:wrSeries}};
  }
  if(type==='pie'){
    let list=xs.map((l,a)=>({l,a,v:cur.rawx[a]})).filter(d=>d.v>0).sort((p,q)=>q.v-p.v);
    if(list.length>6){ const rest=list.slice(5).reduce((s,d)=>s+d.v,0); list=list.slice(0,5).concat([{l:OTHER,a:-1,v:rest}]); }
    const cols=seriesColors(c.x,list.map(d=>d.l),c,T);
    return {type,option:{textStyle,tooltip:Object.assign({trigger:'item',formatter:p=>`<div class="tt-h">${esc(p.name)}</div>`+row(p.color,fmt(p.value,M.fmt,true),(p.percent).toFixed(1)+'%')},ttBase),
      series:[{type:'pie',radius:mini?['40%','66%']:['44%','70%'],center:['50%','52%'],avoidLabelOverlap:true,itemStyle:{borderColor:T.surface,borderWidth:2},
        label:{color:T.ink2,fontSize:fs,formatter:p=>`${p.name}\n${p.percent.toFixed(1)}%`},labelLine:{lineStyle:{color:T.axis}},
        data:list.map((d,i)=>({name:d.l,value:d.v,_a:d.a,itemStyle:{color:cols[i]}}))}]}};
  }
  if(type==='treemap'){
    const cols=seriesColors(c.x,xs,c,T), tot=cur.rawt||1;
    const data=xs.map((l,a)=>{
      const node={name:l,value:cur.rawx[a],_a:a,_b:-1,itemStyle:{color:cols[a]}};
      if(c.s){ node.children=ss.map((sl,b)=>({name:sl,value:cur.raw[a][b],_a:a,_b:b})).filter(d=>d.value>0); }
      return node;
    }).filter(d=>d.value>0);
    return {type,option:{textStyle,tooltip:Object.assign({trigger:'item',formatter:p=>{ const d=p.data||{}; const path=(p.treePathInfo||[]).slice(1).map(x=>x.name).join(' › '); return `<div class="tt-h">${esc(path||p.name)}</div>`+row(p.color||T.s[0],fmt(p.value,M.fmt,true),'占全部 '+fmt(p.value/tot,'pct')); }},ttBase),
      series:[{type:'treemap',roam:false,nodeClick:false,breadcrumb:{show:false},left:0,right:0,top:0,bottom:0,data,
        label:{show:true,color:'#fff',fontSize:fs,textShadowColor:'rgba(0,0,0,.45)',textShadowBlur:3,formatter:p=>`${p.name}\n${fmt(p.value/tot,'pct')}`},
        upperLabel:{show:!!c.s,height:20,color:'#fff',fontSize:fs,textShadowColor:'rgba(0,0,0,.45)',textShadowBlur:3,formatter:p=>`${p.name}  ${fmt(p.value/tot,'pct')}`},
        levels:[{itemStyle:{borderColor:T.surface,borderWidth:2,gapWidth:2}},{colorAlpha:[0.45,1],itemStyle:{borderColor:T.surface,borderWidth:1,gapWidth:1}}]}]}};
  }
  if(type==='heatmap'){
    const data=[]; let mn=Infinity,mx=-Infinity;
    for(let a=0;a<NX;a++) for(let b=0;b<ss.length;b++){ const v=delta?dlt(cur.v[a][b],prev.v[a][b]):cur.v[a][b]; if(Number.isFinite(v)){ data.push([a,b,v]); if(v<mn) mn=v; if(v>mx) mx=v; } }
    const m=Math.max(Math.abs(mn),Math.abs(mx))||1; const lo=delta?-m:Math.min(0,mn), hi=delta?m:mx||1;
    const showLab=labOn||(!labOff&&!mini&&NX*ss.length<=320);
    return {type,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const [a,b,v]=p.value; return `<div class="tt-h">${esc(xs[a])} × ${esc(ss[b])}</div>`+row(T.s[0],fmt(v,kind),M.label,sub(a,b)); }},ttBase),
      grid:{left:8,right:16,top:8,bottom:mini?36:52,containLabel:true},
      xAxis:{type:'category',data:xs,axisLine:{lineStyle:{color:T.axis}},axisTick:{show:false},axisLabel:{color:T.muted,fontSize:fs,rotate:NX>8?35:0,width:90,overflow:'truncate',interval:0},splitArea:{show:false}},
      yAxis:{type:'category',data:ss,inverse:true,axisLine:{lineStyle:{color:T.axis}},axisTick:{show:false},axisLabel:{color:T.muted,fontSize:fs,width:120,overflow:'truncate'}},
      visualMap:{min:lo,max:hi,calculable:false,orient:'horizontal',left:'center',bottom:0,itemWidth:10,itemHeight:mini?120:180,textStyle:{color:T.muted,fontSize:10},formatter:axisFmt(kind),
        inRange:{color:delta?[T.neg,T.mid,T.pos]:[T.seqLo,T.seqHi]}},
      series:[{type:'heatmap',data:data.map(d=>{ const t=delta?Math.abs(d[2])/m:(d[2]-lo)/((hi-lo)||1); return {value:d,label:{color:t>0.55?'#fff':T.ink}}; }),
        itemStyle:{borderColor:T.surface,borderWidth:2,borderRadius:2},label:{show:showLab,fontSize:10,formatter:p=>fmt(p.value[2],kind,true)},emphasis:{itemStyle:{borderColor:T.ink,borderWidth:1}}}]}};
  }
  if(type==='mekko'){   // 马赛克：柱宽 = 每个分组的数值，柱内各段高度 = 组内构成
    const w=xs.map((_,a)=>ss.reduce((t,_s,b)=>t+(cur.raw[a][b]>0?cur.raw[a][b]:0),0)), W=w.reduce((t,x)=>t+x,0)||1, cum=[]; w.reduce((t,x,a)=>{ cum[a]=t; return t+x; },0);
    const sh=(a,b)=>w[a]>0&&cur.raw[a][b]>0?cur.raw[a][b]/w[a]:0, base=(a,b)=>{ let t=0; for(let k=0;k<b;k++) t+=sh(a,k); return t; };
    const cols=seriesColors(c.s,ss,c,T), gap=2;
    const series=ss.map((sl,b)=>({type:'custom',name:sl,itemStyle:{color:cols[b]},data:xs.map((_,a)=>[a,b]),encode:{x:-1,y:-1},
      renderItem:(prm,api)=>{ const a=api.value(0), y0=base(a,b), y1=y0+sh(a,b); if(!(y1>y0)||!(w[a]>0)) return null;
        const p0=api.coord([cum[a],y1]), p1=api.coord([cum[a]+w[a],y0]), wd=Math.max(0,p1[0]-p0[0]-gap), ht=p1[1]-p0[1];
        const txt=!labOff&&wd>=30&&ht>=14?fmt(sh(a,b),'pct',true):'';
        return {type:'rect',shape:{x:p0[0],y:p0[1],width:wd,height:ht},style:{fill:cols[b],stroke:T.surface,lineWidth:1},
          textContent:txt?{style:{text:txt,fill:'#fff',fontSize:mini?9:10,textShadowColor:'rgba(0,0,0,.4)',textShadowBlur:2}}:undefined,textConfig:txt?{position:'inside'}:undefined}; }}));
    series.push({type:'custom',name:'_x',silent:true,data:xs.map((_,a)=>[a]),encode:{x:-1,y:-1},tooltip:{show:false},
      renderItem:(prm,api)=>{ const a=api.value(0); if(!(w[a]>0)) return null; const pb=api.coord([cum[a]+w[a]/2,0]), pt=api.coord([cum[a]+w[a]/2,1]), cw=api.size([w[a],0])[0];
        const kids=[{type:'text',x:pb[0],y:pb[1]+6,rotation:cw<64?Math.PI/5:0,style:{text:xs[a],fill:T.muted,fontSize:fs,align:cw<64?'right':'center',verticalAlign:'top',width:cw<64?90:cw-4,overflow:'truncate'}}];
        if(!labOff&&cw>=30) kids.push({type:'text',x:pt[0],y:pt[1]-3,style:{text:fmt(w[a]/W,'pct',true),fill:T.ink2,fontSize:mini?9:10,align:'center',verticalAlign:'bottom'}});
        return {type:'group',children:kids}; }});
    return {type,NX,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ if(p.seriesName==='_x') return ''; const [a,b]=p.value; return `<div class="tt-h">${esc(xs[a])} × ${esc(ss[b])}</div>`+row(cols[b],fmt(sh(a,b),'pct'),`占「${xs[a]}」`,fmt(cur.raw[a][b],M.fmt,true))+row(T.other,fmt(w[a]/W,'pct'),`「${xs[a]}」占全部`,fmt(w[a],M.fmt,true)); }},ttBase),
      legend:{type:'scroll',top:0,left:0,itemWidth:14,itemHeight:8,itemGap:14,data:ss,textStyle:{color:T.ink2,fontSize:fs},pageTextStyle:{color:T.muted},pageIconColor:T.ink2,pageIconInactiveColor:T.axis},
      grid:{left:44,right:12,top:52,bottom:NX>8?84:40},
      xAxis:{type:'value',min:0,max:W,show:false},
      yAxis:{type:'value',min:0,max:1,axisLabel:{color:T.muted,fontSize:fs,formatter:axisFmt('pct')},splitLine:{lineStyle:{color:T.grid}},axisLine:{show:false},axisTick:{show:false}},
      series}};
  }
  // ================= v29 新图 =================
  const EX=res.ext||{}, cfmt2=(v,k)=>v==null||!Number.isFinite(v)?'':fmt(v,k,true);
  const vAxis=(k,o)=>Object.assign({type:'value',axisLabel:{color:T.muted,fontSize:fs,formatter:axisFmt(k)},splitLine:{lineStyle:{color:T.grid}},axisLine:{show:false},axisTick:{show:false}},o||{});
  const cAxis=(data,o)=>Object.assign({type:'category',data,axisLine:{lineStyle:{color:T.axis}},axisTick:{show:false},axisLabel:{color:T.muted,fontSize:fs,interval:0,hideOverlap:true}},o||{});
  if(type==='waterfall'){   // 瀑布：去年同期 → 各项增减 → 本期
    const W=EX.waterfall, cats=[W.startLabel,...W.items.map(d=>d.l),W.endLabel];
    let run=W.start; const bases=[0], vals=[{value:W.start,itemStyle:{color:T.other}}];
    W.items.forEach(d=>{ const b=d.d>=0?run:run+d.d; bases.push(b); vals.push({value:Math.abs(d.d),_d:d.d,itemStyle:{color:d.d>=0?T.pos:T.neg}}); run+=d.d; });
    bases.push(0); vals.push({value:W.end,itemStyle:{color:T.s[0]}});
    return {type,NX:cats.length,option:{textStyle,
      tooltip:Object.assign({trigger:'axis',axisPointer:{type:'shadow'},formatter:ps=>{ const p=(Array.isArray(ps)?ps:[ps]).find(x=>x.seriesIndex===1); if(!p) return ''; const i=p.dataIndex;
        if(i===0||i===cats.length-1) return `<div class="tt-h">${esc(cats[i])}</div>`+row(p.color,fmt(p.value,M.fmt,true),M.label);
        const d=W.items[i-1]; return `<div class="tt-h">${esc(d.l)}</div>`+row(p.color,(d.d>=0?'+':'')+fmt(d.d,M.fmt,true),'同比增减')+(Number.isFinite(d.g)?row(T.other,fmt(d.g,'gr'),'增长率'):'')+row(T.other,fmt(d.d/(W.end-W.start||1),'pct'),'占整体增减'); }},ttBase),
      grid:{left:8,right:20,top:24,bottom:6,containLabel:true},
      xAxis:cAxis(cats,{axisLabel:{color:T.muted,fontSize:fs,interval:0,rotate:cats.length>8?35:0,width:90,overflow:'truncate'}}),yAxis:vAxis(M.fmt,{min:()=>{ let run=W.start, lo=Math.min(W.start,W.end); W.items.forEach(d=>{ run+=d.d; lo=Math.min(lo,run,run-d.d); }); const hi=Math.max(W.start,W.end), span=(hi-lo)||Math.abs(hi)||1; return Math.max(0,lo-span*1.2); },scale:true}),
      series:[{type:'bar',stack:'w',data:bases,itemStyle:{color:'rgba(0,0,0,0)'},emphasis:{disabled:true},silent:true,tooltip:{show:false}},
        {type:'bar',stack:'w',data:vals,barMaxWidth:42,label:{show:!labOff,position:'top',color:T.ink2,fontSize:mini?9:10,formatter:p=>p.data._d==null?fmt(p.value,M.fmt,true):(p.data._d>=0?'+':'−')+fmt(Math.abs(p.data._d),M.fmt,true)}}]}};
  }
  if(type==='slope'||type==='dumbbell'){   // 斜率 / 哑铃：去年同期 vs 本期
    const S=EX[type], k=S.kind, its=S.items;
    if(type==='slope'){
      const series=its.map(d=>{ const up=d.cur>=d.prev, isHl=hl&&String(d.l).toLowerCase()===hl, col=isHl?T.s[1]:up?T.pos:T.neg;
        return {type:'line',name:d.l,data:[d.prev,d.cur],symbol:'circle',symbolSize:mini?5:7,lineStyle:{width:isHl?3.5:1.8,color:col},itemStyle:{color:col},z:isHl?5:2,
          label:{show:!labOff,fontSize:mini?9:10,color:T.ink2,formatter:p=>p.dataIndex===0?`${d.l}  ${fmt(d.prev,k,true)}`:`${fmt(d.cur,k,true)}  ${d.l}`,position:'left'},
          endLabel:{show:false},labelLayout:p=>({hideOverlap:true}),emphasis:{focus:'series'}}; });
      series.forEach(s=>{ s.data=[{value:s.data[0],label:{position:'left'}},{value:s.data[1],label:{position:'right'}}]; });
      return {type,NX:its.length,option:{textStyle,tooltip:Object.assign({trigger:'item',formatter:p=>{ const d=its.find(x=>x.l===p.seriesName); return `<div class="tt-h">${esc(d.l)}</div>`+row(T.other,fmt(d.prev,k),S.prevLabel)+row(p.color,fmt(d.cur,k),'本期')+row(p.color,fmt(k==='pct'?d.cur-d.prev:(d.prev>0?d.cur/d.prev-1:NaN),k==='pct'?'pp':'gr'),'变化'); }},ttBase),
        grid:{left:mini?90:150,right:mini?90:150,top:24,bottom:10},xAxis:cAxis([S.prevLabel,'本期'],{boundaryGap:false,position:'top',axisLabel:{color:T.ink,fontSize:fs,fontWeight:600}}),
        yAxis:vAxis(k,{scale:true,show:false}),series}};
    }
    const data=its.map((d,i)=>[i,d.prev,d.cur]);
    return {type,NX:its.length,horiz:true,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const d=its[p.value[0]]; return `<div class="tt-h">${esc(d.l)}</div>`+row(T.other,fmt(d.prev,k),S.prevLabel)+row(T.s[0],fmt(d.cur,k),'本期')+row(d.cur>=d.prev?T.pos:T.neg,fmt(k==='pct'?d.cur-d.prev:(d.prev>0?d.cur/d.prev-1:NaN),k==='pct'?'pp':'gr'),'变化'); }},ttBase),
      legend:{top:0,left:0,itemWidth:10,itemHeight:10,textStyle:{color:T.ink2,fontSize:fs},data:[{name:S.prevLabel,icon:'circle',itemStyle:{color:T.other}},{name:'本期',icon:'circle',itemStyle:{color:T.s[0]}}]},
      grid:{left:8,right:mini?40:70,top:30,bottom:6,containLabel:true},
      yAxis:cAxis(its.map(d=>d.l),{inverse:true,axisLabel:{color:T.muted,fontSize:fs,width:150,overflow:'truncate'}}),xAxis:vAxis(k,{scale:true}),
      series:[{type:'custom',name:'本期',data,encode:{x:[1,2],y:0},renderItem:(prm,api)=>{ const i=api.value(0), a=api.coord([api.value(1),i]), b=api.coord([api.value(2),i]), up=api.value(2)>=api.value(1), d=its[i];
          const kids=[{type:'line',shape:{x1:a[0],y1:a[1],x2:b[0],y2:b[1]},style:{stroke:up?T.pos:T.neg,lineWidth:3,opacity:0.55}},
            {type:'circle',shape:{cx:a[0],cy:a[1],r:mini?3.5:5},style:{fill:T.other}},{type:'circle',shape:{cx:b[0],cy:b[1],r:mini?4:6},style:{fill:hl&&String(d.l).toLowerCase()===hl?T.s[1]:T.s[0]}}];
          if(!labOff) kids.push({type:'text',x:Math.max(a[0],b[0])+10,y:b[1],style:{text:`${fmt(d.cur,k,true)}（${(k==='pct'?fmt(d.cur-d.prev,'pp',true):fmt(d.prev>0?d.cur/d.prev-1:NaN,'gr',true))}）`,fill:T.ink2,fontSize:mini?9:10,verticalAlign:'middle'}});
          return {type:'group',children:kids}; }},
        {type:'scatter',name:S.prevLabel,data:[],itemStyle:{color:T.other}}]}};
  }
  if(type==='pareto'){   // 帕累托：从大到小排，柱 = 数值，线 = 累计占比，虚线 = 80%
    const P=EX.pareto, n=P.items.length;
    return {type,NX:n,option:{textStyle,
      tooltip:Object.assign({trigger:'axis',axisPointer:{type:'shadow'},formatter:ps=>{ const i=ps[0].dataIndex, d=P.items[i]; return `<div class="tt-h">第 ${i+1} 名 · ${esc(d.l)}</div>`+row(T.s[0],fmt(d.v,M.fmt,true),M.label)+row(T.other,fmt(d.v/P.tot,'pct'),'占比')+row(T.s[1],fmt(d.cum,'pct'),'累计占比'); }},ttBase),
      legend:{top:0,left:0,itemWidth:12,itemHeight:8,textStyle:{color:T.ink2,fontSize:fs},data:[M.label,'累计占比']},
      grid:{left:8,right:12,top:30,bottom:6,containLabel:true},
      xAxis:cAxis(P.items.map(d=>d.l),{axisLabel:{color:T.muted,fontSize:fs,rotate:n>8?40:0,interval:n>40?'auto':0,width:90,overflow:'truncate',hideOverlap:true}}),
      yAxis:[vAxis(M.fmt),vAxis('pct',{min:0,max:1,position:'right',splitLine:{show:false},axisLabel:{color:T.s[1],fontSize:fs,formatter:axisFmt('pct')}})],
      series:[{type:'bar',name:M.label,data:P.items.map((d,i)=>({value:d.rest?null:d.v,itemStyle:{color:i<P.n80?T.s[0]:T.hlmute}})),barMaxWidth:28,barCategoryGap:n>60?'10%':'25%'},
        {type:'line',name:'累计占比',yAxisIndex:1,data:P.items.map(d=>d.cum),symbol:n>40?'none':'circle',symbolSize:4,lineStyle:{color:T.s[1],width:2},itemStyle:{color:T.s[1]},
          markLine:{silent:true,symbol:'none',lineStyle:{color:T.axis,type:'dashed'},label:{color:T.muted,fontSize:10,formatter:`80%：前 ${P.n80} 项（共 ${P.all} 项）`,position:'insideEndTop'},data:[{yAxis:0.8}]}}]}};
  }
  if(type==='season'){   // 季节热力：行 = 年，列 = 1–12 月
    const S=EX.season, k=S.kind, vals=S.cells.map(d=>d[2]).filter(Number.isFinite), lo=Math.min(...vals), hi=Math.max(...vals);
    return {type,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const [m,y,v]=p.value; return `<div class="tt-h">${S.years[y]} 年 ${m+1} 月</div>`+row(T.s[0],fmt(v,k),S.label)+(Number.isFinite(p.data._g)?row(T.other,fmt(p.data._g,'gr'),'同比'):''); }},ttBase),
      grid:{left:8,right:16,top:8,bottom:44,containLabel:true},
      xAxis:cAxis(Array.from({length:12},(_,i)=>`${i+1}月`),{splitArea:{show:false}}),yAxis:cAxis(S.years.map(String),{axisLabel:{color:T.muted,fontSize:fs}}),
      visualMap:{dimension:2,min:lo,max:hi,calculable:false,orient:'horizontal',left:'center',bottom:0,itemWidth:10,itemHeight:mini?120:200,textStyle:{color:T.muted,fontSize:10},formatter:axisFmt(k),inRange:{color:[T.seqLo,T.seqHi]}},
      series:[{type:'heatmap',data:S.cells.map(d=>({value:d,_g:d[3],label:{color:(d[2]-lo)/((hi-lo)||1)>0.55?'#fff':T.ink}})),itemStyle:{borderColor:T.surface,borderWidth:2,borderRadius:3},
        label:{show:!labOff,fontSize:mini?9:10,formatter:p=>fmt(p.value[2],k,true)}}]}};
  }
  if(type==='scatter'){   // 型号散点：横轴均价，纵轴销量
    const S=EX.scatter, logY=S.maxU/Math.max(1,S.minU)>100;
    const top=new Set(S.pts.slice().sort((p,q)=>q.u-p.u).slice(0,mini?4:8).map(d=>d.model));
    const data=S.pts.map(d=>{ const isHl=hl&&(String(d.brand).toLowerCase()===hl||String(d.group).toLowerCase()===hl);
      return {value:[d.asp,d.u],_model:d.model,_d:d,itemStyle:{color:isHl?T.s[1]:T.s[0],opacity:isHl?0.9:0.45},label:{show:!labOff&&top.has(d.model),formatter:d.model}}; });
    return {type,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const d=p.data._d; return `<div class="tt-h">${esc(d.model)}</div>`+row(p.color,fmt(d.u,'int'),'销量')+row(T.other,fmt(d.asp,'eur0'),'均价')+row(T.other,`${d.brand} · ${d.seg}`,'品牌 · 分类')+'<div class="tt-foot">点击在型号榜里查看</div>'; }},ttBase),
      grid:{left:12,right:24,top:24,bottom:30,containLabel:true},
      xAxis:vAxis('eur0',{name:'均价',nameLocation:'middle',nameGap:26,nameTextStyle:{color:T.muted,fontSize:fs},scale:true,axisLine:{lineStyle:{color:T.axis}}}),
      yAxis:vAxis('int',Object.assign({name:'销量'+(logY?'（对数刻度）':''),nameTextStyle:{color:T.muted,fontSize:fs}},logY?{type:'log',min:Math.max(1,Math.pow(10,Math.floor(Math.log10(S.minU||1))))}:{})),
      series:[{type:'scatter',data,symbolSize:mini?5:8,label:{position:'right',color:T.ink2,fontSize:mini?9:10},labelLayout:{hideOverlap:true},emphasis:{focus:'self'}}]}};
  }
  if(type==='histogram'){   // 直方图：型号均价分布
    const Hs=EX.histogram;
    return {type,option:{textStyle,
      tooltip:Object.assign({trigger:'axis',axisPointer:{type:'shadow'},formatter:ps=>{ const b=Hs.bins[ps[0].dataIndex]; return `<div class="tt-h">均价 €${b.lo} – €${b.hi}</div>`+row(T.s[0],fmt(b.n,'int'),'型号数')+row(T.other,fmt(b.u,'int',true),'销量')+row(T.other,fmt(b.u/Hs.U,'pct'),'销量占比'); }},ttBase),
      grid:{left:8,right:16,top:24,bottom:6,containLabel:true},
      xAxis:cAxis(Hs.bins.map(b=>`€${b.lo}`),{name:'均价（区间下限）',nameLocation:'middle',nameGap:30,nameTextStyle:{color:T.muted,fontSize:fs},axisLabel:{color:T.muted,fontSize:fs,rotate:Hs.bins.length>14?40:0,interval:'auto',hideOverlap:true}}),
      yAxis:vAxis('int',{name:'型号数',nameTextStyle:{color:T.muted,fontSize:fs}}),
      series:[{type:'bar',data:Hs.bins.map(b=>b.n),barCategoryGap:'6%',itemStyle:{color:T.s[0],borderRadius:[2,2,0,0]},label:{show:labOn||(!labOff&&Hs.bins.length<=20),position:'top',color:T.ink2,fontSize:mini?9:10}},
        ...(Number.isFinite(Hs.median)?[{type:'line',data:[],markLine:{silent:true,symbol:'none',lineStyle:{color:T.s[1],type:'dashed'},label:{color:T.s[1],fontSize:10,formatter:`中位均价 €${Math.round(Hs.median)}`},data:[{xAxis:Hs.medIdx}]}}]:[])]}};
  }
  if(type==='boxplot'){   // 箱线：每个分组里型号均价的分布
    const Bx=EX.boxplot;
    return {type,NX:Bx.groups.length,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ if(p.seriesType==='scatter') return `<div class="tt-h">${esc(p.data._model)}</div>`+row(T.s[1],fmt(p.value[1],'eur0'),'均价（离群）'); const g=Bx.groups[p.dataIndex];
        return `<div class="tt-h">${esc(g.l)} · ${g.n} 个型号</div>`+row(T.other,fmt(g.box[4],'eur0'),'上沿')+row(T.s[0],fmt(g.box[3],'eur0'),'上四分位')+row(T.s[0],fmt(g.box[2],'eur0'),'中位')+row(T.s[0],fmt(g.box[1],'eur0'),'下四分位')+row(T.other,fmt(g.box[0],'eur0'),'下沿')+row(T.other,fmt(g.wavg,'eur0'),'销量加权均价'); }},ttBase),
      grid:{left:8,right:16,top:24,bottom:6,containLabel:true},
      xAxis:cAxis(Bx.groups.map(g=>g.l),{axisLabel:{color:T.muted,fontSize:fs,interval:0,rotate:Bx.groups.length>8?35:0,width:90,overflow:'truncate'}}),yAxis:vAxis('eur0',{name:'型号均价',nameTextStyle:{color:T.muted,fontSize:fs},scale:true}),
      series:[{type:'boxplot',data:Bx.groups.map(g=>({value:g.box,itemStyle:{color:T.surface,borderColor:hl&&String(g.l).toLowerCase()===hl?T.s[1]:T.s[0],borderWidth:1.5}})),boxWidth:[8,36]},
        {type:'scatter',data:Bx.out.map(o=>({value:[o.g,o.v],_model:o.model})),symbolSize:mini?3:5,itemStyle:{color:T.s[1],opacity:0.6}}]}};
  }
  if(type==='ladder'){   // 价格梯：每行一个分组，点 = 型号（横轴均价），点大小 = 销量
    const L=EX.ladder, cols=seriesColors(c.x,L.groups,c,T), mx=L.maxU||1;
    return {type,NX:L.groups.length,horiz:true,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const d=p.data._d; return `<div class="tt-h">${esc(d.model)}</div>`+row(p.color,fmt(d.asp,'eur0'),'均价')+row(T.other,fmt(d.u,'int'),'销量')+row(T.other,d.seg||'','分类')+'<div class="tt-foot">点击在型号榜里查看</div>'; }},ttBase),
      grid:{left:8,right:24,top:24,bottom:30,containLabel:true},
      yAxis:cAxis(L.groups,{inverse:true,splitLine:{show:true,lineStyle:{color:T.grid}},axisLabel:{color:T.ink2,fontSize:fs,width:130,overflow:'truncate'}}),
      xAxis:vAxis('eur0',{name:'均价',nameLocation:'middle',nameGap:26,nameTextStyle:{color:T.muted,fontSize:fs},scale:true,axisLine:{lineStyle:{color:T.axis}}}),
      series:[{type:'scatter',data:L.pts.map(d=>({value:[d.asp,d.g],_model:d.model,_d:d,symbolSize:Math.max(4,Math.sqrt(d.u/mx)*(mini?18:30)),itemStyle:{color:cols[d.g],opacity:0.62,borderColor:T.surface,borderWidth:0.5}}))}]}};
  }
  if(type==='lifecycle'){   // 型号生命周期：每个型号从第一个有销量的月到最后一个
    const Lc=EX.lifecycle, nm=Lc.items.map(d=>d.model), lastM=Lc.span-1;
    return {type,NX:nm.length,horiz:true,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const d=Lc.items[p.value[0]]; return `<div class="tt-h">${esc(d.model)}</div>`+row(T.s[0],ymText(Lc.ym(d.first)),'第一个有销量的月')+row(T.other,ymText(Lc.ym(d.last)),'最近一个有销量的月')+row(T.other,`${d.months} 个月`,'有销量的月数')+row(T.other,fmt(d.u,'int'),'本期销量')+`<div class="tt-foot">${esc(d.brand)} · ${esc(d.seg)}</div>`; }},ttBase),
      grid:{left:8,right:24,top:24,bottom:8,containLabel:true},
      yAxis:cAxis(nm,{inverse:true,axisLabel:{color:T.ink2,fontSize:mini?9:fs,width:130,overflow:'truncate'}}),
      xAxis:{type:'value',min:0,max:lastM,interval:Math.max(1,Math.round(Lc.span/8)),axisLabel:{color:T.muted,fontSize:fs,formatter:v=>ymText(Lc.ym(Math.round(v)))},splitLine:{lineStyle:{color:T.grid}}},
      series:[{type:'custom',data:Lc.items.map((d,i)=>[i,d.first,d.last]),encode:{x:[1,2],y:0},renderItem:(prm,api)=>{ const i=api.value(0), a=api.coord([api.value(1),i]), b=api.coord([api.value(2)+1,i]), hgt=api.size([0,1])[1]*0.56, d=Lc.items[i];
          const isNew=d.first>=Lc.lo, active=d.last>=lastM-1;
          return {type:'group',children:[{type:'rect',shape:{x:a[0],y:a[1]-hgt/2,width:Math.max(2,b[0]-a[0]),height:hgt,r:3},style:{fill:isNew?T.s[1]:T.s[0],opacity:active?0.85:0.4}},
            ...(!labOff&&b[0]-a[0]>60?[{type:'text',x:a[0]+5,y:a[1],style:{text:ymText(Lc.ym(d.first)),fill:'#fff',fontSize:9,verticalAlign:'middle'}}]:[])]}; },
        markArea:{silent:true,itemStyle:{color:'rgba(128,128,128,0.08)'},label:{show:true,position:'top',color:T.muted,fontSize:10,formatter:'当前期间'},data:[[{xAxis:Lc.lo},{xAxis:Lc.hi+1}]]}}],
      legend:{top:0,right:0,itemWidth:12,itemHeight:8,textStyle:{color:T.ink2,fontSize:fs},data:[{name:'当前期间内上市',icon:'roundRect',itemStyle:{color:T.s[1]}},{name:'更早上市',icon:'roundRect',itemStyle:{color:T.s[0]}}]}}};
  }
  if(type==='bump'){   // 排名变化：每个月按数值排名
    const items=ss.map((l,b)=>({l,b})).filter(d=>d.l!==OTHER), n=items.length, cols=seriesColors(c.s,ss,c,T);
    const rk=xs.map((_,a)=>{ const o=items.slice().sort((p,q)=>(cur.v[a][q.b]||0)-(cur.v[a][p.b]||0)); const m={}; o.forEach((d,r)=>{ m[d.b]=(cur.v[a][d.b]>0)?r+1:null; }); return m; });
    return {type,NX,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const d=items[p.seriesIndex], a=p.dataIndex; return `<div class="tt-h">${esc(xs[a])} · ${esc(d.l)}</div>`+row(p.color,`第 ${p.value} 名`,'排名')+row(T.other,fmt(cur.v[a][d.b],show==='value'?M.fmt:'pct'),M.label); }},ttBase),
      grid:{left:8,right:mini?60:110,top:14,bottom:6,containLabel:true},
      xAxis:cAxis(xs,{boundaryGap:false,axisLabel:{color:T.muted,fontSize:fs,hideOverlap:true}}),
      yAxis:{type:'value',inverse:true,min:1,max:n,interval:1,axisLabel:{color:T.muted,fontSize:fs,formatter:v=>`#${v}`},splitLine:{lineStyle:{color:T.grid}}},
      series:items.map(d=>{ const isHl=hl&&String(d.l).toLowerCase()===hl; return {type:'line',name:d.l,data:xs.map((_,a)=>rk[a][d.b]),connectNulls:false,symbol:'circle',symbolSize:mini?4:7,
        lineStyle:{width:isHl?4:2.2,color:cols[d.b]},itemStyle:{color:cols[d.b]},z:isHl?5:2,emphasis:{focus:'series'},endLabel:{show:true,formatter:'{a}',color:T.ink2,fontSize:mini?9:10,distance:6},
        label:{show:labOn,position:'top',fontSize:9,color:T.muted,formatter:p=>`#${p.value}`}}; })}};
  }
  if(type==='multiples'){   // 小多图：按区分拆成一格一张，坐标统一
    const items=ss.map((l,b)=>({l,b})).filter(d=>d.l!==OTHER).slice(0,12), n=items.length, colsN=n<=2?n:n<=4?2:n<=9?3:4, rows=Math.ceil(n/colsN);
    const xT=F(c.x).kind==='time', k=show==='value'?M.fmt:'pct', mx=Math.max(...items.flatMap(d=>xs.map((_,a)=>cur.v[a][d.b]||0)))||1, cols=seriesColors(c.s,ss,c,T);
    const W=100/colsN, Hh=100/rows, grids=[], xA=[], yA=[], ser=[], titles=[];
    items.forEach((d,i)=>{ const r=Math.floor(i/colsN), cc=i%colsN;
      grids.push({left:`${cc*W+3}%`,width:`${W-5}%`,top:`${r*Hh+7}%`,height:`${Hh-14}%`,containLabel:true});
      xA.push(cAxis(xs,{gridIndex:i,boundaryGap:!xT,axisLabel:{color:T.muted,fontSize:9,hideOverlap:true,interval:'auto',rotate:0}}));
      yA.push(vAxis(k,{gridIndex:i,max:mx,splitNumber:3,axisLabel:{color:T.muted,fontSize:9,formatter:axisFmt(k)}}));
      ser.push({type:xT?'line':'bar',name:d.l,xAxisIndex:i,yAxisIndex:i,data:xs.map((_,a)=>cur.v[a][d.b]),symbol:'none',barMaxWidth:18,itemStyle:{color:cols[d.b]},lineStyle:{color:cols[d.b],width:2},areaStyle:xT?{opacity:0.12,color:cols[d.b]}:undefined,
        label:{show:labOn,position:'top',fontSize:8,color:T.muted,formatter:p=>fmt(p.value,k,true)}});
      titles.push({text:d.l,left:`${cc*W+3}%`,top:`${r*Hh+0.5}%`,textStyle:{fontSize:mini?10:12,fontWeight:600,color:T.ink}}); });
    return {type,NX,tall:Math.max(440,rows*(mini?150:210)),option:{textStyle,title:titles,
      tooltip:Object.assign({trigger:'axis',formatter:ps=>{ const p=Array.isArray(ps)?ps[0]:ps; return `<div class="tt-h">${esc(p.seriesName)} · ${esc(xs[p.dataIndex])}</div>`+row(p.color,fmt(p.value,k,true),M.label); }},ttBase),
      grid:grids,xAxis:xA,yAxis:yA,series:ser}};
  }
  if(type==='sunburst'){   // 旭日：内圈 = 分组，外圈 = 区分
    const cols=seriesColors(c.x,xs,c,T), tot=cur.rawt||1;
    const data=xs.map((l,a)=>({name:l,value:cur.rawx[a],itemStyle:{color:cols[a]},children:c.s?ss.map((sl,b)=>({name:sl,value:cur.raw[a][b]})).filter(d=>d.value>0):undefined})).filter(d=>d.value>0);
    return {type,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const path=(p.treePathInfo||[]).slice(1).map(x=>x.name).join(' › '); const par=(p.treePathInfo||[]).length>2?p.treePathInfo[1].value:null;
        return `<div class="tt-h">${esc(path)}</div>`+row(p.color||T.s[0],fmt(p.value,M.fmt,true),M.label)+row(T.other,fmt(p.value/tot,'pct'),'占全部')+(par?row(T.other,fmt(p.value/par,'pct'),'占上一层'):''); }},ttBase),
      series:[{type:'sunburst',data,radius:[mini?'12%':'14%','92%'],sort:null,nodeClick:false,itemStyle:{borderColor:T.surface,borderWidth:1.5},
        label:{show:!labOff,color:'#fff',fontSize:mini?9:10,minAngle:8,textShadowColor:'rgba(0,0,0,.4)',textShadowBlur:2,formatter:p=>p.name===OTHER?'':`${p.name}\n${fmt(p.value/tot,'pct',true)}`},
        levels:[{},{r0:mini?'12%':'14%',r:c.s?'52%':'92%',label:{rotate:'tangential'}},{r0:'52%',r:'92%',itemStyle:{opacity:0.85},label:{rotate:'radial',formatter:p=>p.name===OTHER?'':`${p.name}`}}]}]}};
  }
  // ================= v4.17 新增 12 种分析图表（原生 ECharts 5.6.1） =================
  if(type==='sankey'){   // 桑基：分组 → 组内区分流量流向（节点加 L:/R: 前缀防同名成环）
    const colsX=seriesColors(c.x,xs,c,T), colsS=seriesColors(c.s,ss,c,T), tot=cur.rawt||1;
    const links=[], usedL=new Set(), usedR=new Set();
    for(let a=0;a<NX;a++) for(let b=0;b<ss.length;b++){
      const v=cur.raw[a][b];
      if(v>0){ const sn='L:'+xs[a], tn='R:'+ss[b]; links.push({source:sn,target:tn,value:v,_a:a,_b:b}); usedL.add(a); usedR.add(b); }
    }
    const nodes=[
      ...[...usedL].map(a=>({name:'L:'+xs[a],depth:0,itemStyle:{color:colsX[a],borderColor:T.surface,borderWidth:1}})),
      ...[...usedR].map(b=>({name:'R:'+ss[b],depth:1,itemStyle:{color:colsS[b],borderColor:T.surface,borderWidth:1}})),
    ];
    return {type,NX,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{
        if(p.dataType==='edge'){ const d=p.data, sLbl=d.source.slice(2), tLbl=d.target.slice(2), sTot=cur.rawx[d._a]||1;
          return `<div class="tt-h">${esc(sLbl)} → ${esc(tLbl)}</div>`+row(colsX[d._a]||T.s[0],fmt(d.value,M.fmt,true),M.label)+row(T.other,fmt(d.value/sTot,'pct'),`占「${sLbl}」`)+row(T.other,fmt(d.value/tot,'pct'),'占全部'); }
        const nm=String(p.name||'').slice(2); return `<div class="tt-h">${esc(nm)}</div>`+row(p.color||T.s[0],fmt(p.value,M.fmt,true),M.label)+row(T.other,fmt(p.value/tot,'pct'),'占全部');
      }},ttBase),
      series:[{type:'sankey',left:mini?8:16,right:mini?72:118,top:10,bottom:10,nodeWidth:mini?10:14,nodeGap:mini?6:10,draggable:false,layoutIterations:0,
        data:nodes,links,emphasis:{focus:'adjacency'},
        lineStyle:{color:'gradient',curveness:0.5,opacity:0.42},
        label:{show:!labOff,color:T.ink2,fontSize:mini?9:fs,formatter:p=>String(p.name||'').slice(2)}}]}};
  }
  if(type==='radar'){   // 雷达：多维核心指标归一化画像（tooltip 展示原始业务数值）
    const R=EX.radar, cols=seriesColors(c.x,R.items.map(d=>d.l),c,T);
    const data=R.items.map((d,i)=>{ const isHl=hl&&String(d.l).toLowerCase()===hl, col=cols[i];
      return {name:d.l,value:d.norm,_raw:d.raw,lineStyle:{width:isHl?3:1.8,color:col},itemStyle:{color:col},areaStyle:{color:col,opacity:isHl?0.22:0.08},symbol:'circle',symbolSize:mini?4:5}; });
    return {type,NX:R.items.length,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const raw=p.data&&p.data._raw||[];
        return `<div class="tt-h">${esc(p.name)}</div>`+R.dims.map((dm,i)=>row(p.color,raw[i]==null?'—':fmt(raw[i],dm.fmt,true),dm.label)).join(''); }},ttBase),
      legend:{type:'scroll',top:0,left:0,itemWidth:12,itemHeight:8,textStyle:{color:T.ink2,fontSize:fs},data:R.items.map(d=>d.l)},
      radar:{radius:mini?'56%':'66%',center:['50%',mini?'56%':'56%'],indicator:R.dims.map(d=>({name:d.label,max:100})),
        axisName:{color:T.ink2,fontSize:mini?9:fs},splitNumber:4,
        splitLine:{lineStyle:{color:T.grid}},splitArea:{areaStyle:{color:['transparent','rgba(128,128,128,0.035)']}},axisLine:{lineStyle:{color:T.axis}}},
      series:[{type:'radar',data,emphasis:{lineStyle:{width:3}}}]}};
  }
  if(type==='lollipop'){   // 棒棒糖：细杆 + 圆点替代实心柱，降低视觉墨水
    const X=F(c.x), xT=X.kind==='time', xO=xT||!!res.A.X.ord, horiz=!xT&&(!xO||NX>15);
    const vals=xs.map((_,a)=>delta?dlt(cur.v[a][0],prev.v[a][0]):cur.v[a][0]);
    const hlI=hl?xs.findIndex(l=>String(l).toLowerCase()===hl):-1;
    const data=vals.map((v,a)=>[horiz?(Number.isFinite(v)?v:null):a, horiz?a:(Number.isFinite(v)?v:null), a]).filter(d=>d[horiz?0:1]!=null);
    const colOf=(a,v)=>delta?(v>=0?T.pos:T.neg):(hlI>=0?(a===hlI?T.s[0]:T.hlmute):T.s[0]);
    const showL=!labOff&&(labOn||(!mini&&(horiz||NX<=18)));
    return {type,NX,horiz,option:{textStyle,
      tooltip:Object.assign({trigger:'axis',axisPointer:{type:'line',lineStyle:{color:T.axis,type:'dashed'}},formatter:ps=>{ const p=Array.isArray(ps)?ps[0]:ps; if(!p) return '';
        const a=p.data[2], v=vals[a]; return `<div class="tt-h">${esc(xs[a])}</div>`+row(colOf(a,v),fmt(v,kind),M.label,sub(a,0)); }},ttBase),
      grid:{left:8,right:horiz?(mini?40:64):16,top:mini?16:24,bottom:6,containLabel:true},
      xAxis:horiz?vAxis(kind,{scale:false}):cAxis(xs,{axisLabel:{color:T.muted,fontSize:fs,rotate:NX>8?35:0,width:90,overflow:'truncate'}}),
      yAxis:horiz?cAxis(xs,{inverse:true,axisLabel:{color:T.muted,fontSize:fs,width:140,overflow:'truncate'}}):vAxis(kind,{scale:false}),
      series:[{type:'custom',name:M.label,data,encode:{x:0,y:1},renderItem:(prm,api)=>{
        const a=api.value(2), v=api.value(horiz?0:1), col=colOf(a,v);
        const p0=api.coord(horiz?[0,a]:[a,0]), p1=api.coord(horiz?[v,a]:[a,v]);
        const kids=[{type:'line',shape:{x1:p0[0],y1:p0[1],x2:p1[0],y2:p1[1]},style:{stroke:col,lineWidth:mini?1.8:2.4}},
          {type:'circle',shape:{cx:p1[0],cy:p1[1],r:mini?3.8:5.5},style:{fill:col,stroke:T.surface,lineWidth:1.5}}];
        if(showL){ const txt=fmt(v,kind,true);
          if(horiz) kids.push({type:'text',x:p1[0]+(v>=0?9:-9),y:p1[1],style:{text:txt,fill:T.ink2,fontSize:mini?9:10,align:v>=0?'left':'right',verticalAlign:'middle'}});
          else kids.push({type:'text',x:p1[0],y:p1[1]+(v>=0?-10:12),style:{text:txt,fill:T.ink2,fontSize:mini?9:10,align:'center',verticalAlign:v>=0?'bottom':'top'}}); }
        return {type:'group',children:kids}; },
        markLine:delta?{silent:true,symbol:'none',lineStyle:{color:T.axis,type:'dashed'},label:{show:false},data:[horiz?{xAxis:0}:{yAxis:0}]}:undefined}]}};
  }
  if(type==='pyramid'){   // 镜像对比（人口金字塔）：左右背靠背条形，共享中脊与对称刻度
    const Py=EX.pyramid, its=Py.items, k=Py.kind, mx=Py.max*1.12, cats=its.map(d=>d.l);
    const padSide=mini?72:118;
    const tipFmt=ps=>{ const p=Array.isArray(ps)?ps[0]:ps; if(!p) return ''; const d=its[p.dataIndex];
      const df=d.right-d.left; return `<div class="tt-h">${esc(d.l)}</div>`+row(T.s[1],fmt(d.left,k),Py.leftLabel)+row(T.s[0],fmt(d.right,k),Py.rightLabel)+row(df>=0?T.pos:T.neg,(df>=0?'+':'')+fmt(df,k==='pct'?'pp':k),'右 − 左'); };
    return {type,NX:its.length,horiz:true,option:{textStyle,
      tooltip:Object.assign({trigger:'axis',axisPointer:{type:'shadow'},formatter:tipFmt},ttBase),
      legend:{top:0,left:'center',itemWidth:12,itemHeight:8,textStyle:{color:T.ink2,fontSize:fs},data:[Py.leftLabel,Py.rightLabel]},
      grid:[{left:padSide,right:'50%',top:30,bottom:24},{left:'50%',right:padSide,top:30,bottom:24}],
      xAxis:[
        vAxis(k,{gridIndex:0,inverse:true,min:0,max:mx,axisLabel:{color:T.muted,fontSize:mini?9:10,formatter:axisFmt(k)}}),
        vAxis(k,{gridIndex:1,min:0,max:mx,axisLabel:{color:T.muted,fontSize:mini?9:10,formatter:axisFmt(k)}}),
      ],
      yAxis:[
        cAxis(cats,{gridIndex:0,inverse:true,position:'left',axisLine:{show:false},axisLabel:{color:T.ink2,fontSize:fs,width:padSide-12,overflow:'truncate'}}),
        cAxis(cats,{gridIndex:1,inverse:true,axisLine:{lineStyle:{color:T.axis}},axisLabel:{show:false}}),
      ],
      series:[
        {type:'bar',name:Py.leftLabel,xAxisIndex:0,yAxisIndex:0,barMaxWidth:20,data:its.map(d=>d.left),itemStyle:{color:T.s[1],borderRadius:[3,0,0,3]},
          label:{show:!labOff&&(labOn||!mini),position:'left',color:T.ink2,fontSize:mini?8:10,formatter:p=>p.value>0?fmt(p.value,k,true):''}},
        {type:'bar',name:Py.rightLabel,xAxisIndex:1,yAxisIndex:1,barMaxWidth:20,data:its.map(d=>d.right),itemStyle:{color:T.s[0],borderRadius:[0,3,3,0]},
          label:{show:!labOff&&(labOn||!mini),position:'right',color:T.ink2,fontSize:mini?8:10,formatter:p=>p.value>0?fmt(p.value,k,true):''}},
      ]}};
  }
  if(type==='ecdf'){   // 经验累积分布（ECDF）：横轴均价，纵轴累计销量占比，直读 P50/P80 价位
    const Ec=EX.ecdf, cols=Ec.grouped?seriesColors(c.x,Ec.series.map(s=>s.name),c,T):[T.s[0]];
    const series=Ec.series.map((s,si)=>{ const isHl=hl&&String(s.name).toLowerCase()===hl, col=cols[si]||T.s[si%8];
      return {type:'line',name:s.name,step:'end',showSymbol:false,data:s.pts.map(p=>({value:[p[0],p[1]],_cn:p[2]})),
        lineStyle:{width:isHl?3.2:2,color:col},itemStyle:{color:col},emphasis:{focus:'series'},
        markLine:!Ec.grouped?{silent:true,symbol:'none',lineStyle:{color:T.axis,type:'dashed'},label:{color:T.ink2,fontSize:10,position:'insideEndTop'},
          data:[...(Number.isFinite(s.p50)?[{xAxis:s.p50,label:{formatter:`P50 €${Math.round(s.p50)}`}}]:[]),
            ...(Number.isFinite(s.p80)?[{xAxis:s.p80,label:{formatter:`P80 €${Math.round(s.p80)}`}}]:[])]}:undefined}; });
    return {type,NX:Ec.series.length,option:{textStyle,
      tooltip:Object.assign({trigger:'axis',axisPointer:{type:'cross',lineStyle:{color:T.axis,type:'dashed'}},formatter:ps=>{
        const arr=Array.isArray(ps)?ps:[ps]; if(!arr.length) return '';
        const xVal=arr[0].value[0];
        return `<div class="tt-h">均价 ≤ €${Math.round(xVal)}</div>`+arr.map(p=>row(p.color,fmt(p.value[1],'pct'),p.seriesName,p.data&&Number.isFinite(p.data._cn)?`型号占比 ${fmt(p.data._cn,'pct')}`:'')).join(''); }},ttBase),
      legend:Ec.grouped?{type:'scroll',top:0,left:0,itemWidth:14,itemHeight:8,textStyle:{color:T.ink2,fontSize:fs},data:Ec.series.map(s=>s.name)}:undefined,
      grid:{left:12,right:24,top:Ec.grouped?34:24,bottom:30,containLabel:true},
      xAxis:vAxis('eur0',{name:'型号均价',nameLocation:'middle',nameGap:26,nameTextStyle:{color:T.muted,fontSize:fs},scale:true,axisLine:{lineStyle:{color:T.axis}}}),
      yAxis:vAxis('pct',{min:0,max:1,name:'累计销量占比',nameTextStyle:{color:T.muted,fontSize:fs}}),
      series}};
  }
  if(type==='ridgeline'){   // 山脊图：多组型号均价 KDE 核密度曲线纵向错峰层叠
    const Rg=EX.ridgeline, gs=Rg.groups, n=gs.length, cols=seriesColors(c.x,gs.map(g=>g.l),c,T);
    return {type,NX:n,tall:Math.max(360,n*(mini?28:42)+76),option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const g=gs[p.value[0]];
        return `<div class="tt-h">${esc(g.l)} · ${g.n} 个型号</div>`+row(cols[p.value[0]],fmt(g.med,'eur0'),'中位均价')+row(T.other,fmt(g.wavg,'eur0'),'销量加权均价')+row(T.other,`${fmt(g.q1,'eur0')} – ${fmt(g.q3,'eur0')}`,'四分位区间'); }},ttBase),
      grid:{left:8,right:22,top:mini?26:42,bottom:30,containLabel:true},
      xAxis:vAxis('eur0',{min:Rg.lo,max:Rg.hi,name:'型号均价（销量加权密度）',nameLocation:'middle',nameGap:26,nameTextStyle:{color:T.muted,fontSize:fs},axisLine:{lineStyle:{color:T.axis}}}),
      yAxis:cAxis(gs.map(g=>g.l),{inverse:true,splitLine:{show:true,lineStyle:{color:T.grid}},axisLabel:{color:T.ink2,fontSize:fs,width:130,overflow:'truncate'}}),
      series:[{type:'custom',data:gs.map((g,i)=>[i,g.med]),encode:{x:1,y:0},renderItem:(prm,api)=>{
        const i=api.value(0), g=gs[i], col=cols[i], isHl=hl&&String(g.l).toLowerCase()===hl;
        const baseY=api.coord([Rg.lo,i])[1], rowH=Math.max(14,Math.abs(api.size([0,1])[1])), amp=rowH*1.32;
        if(!g.curve.length) return null;
        const linePts=g.curve.map(([xv,yv])=>{ const px=api.coord([xv,i])[0]; return [px,baseY-yv*amp]; });
        const poly=[[linePts[0][0],baseY],...linePts,[linePts[linePts.length-1][0],baseY]];
        const mx=api.coord([g.med,i])[0];
        const kids=[
          {type:'polygon',shape:{points:poly},style:{fill:col,opacity:isHl?0.42:0.24}},
          {type:'polyline',shape:{points:linePts},style:{stroke:col,lineWidth:isHl?2.4:1.6,fill:'none'}},
          {type:'line',shape:{x1:mx,y1:baseY,x2:mx,y2:baseY-amp*0.58},style:{stroke:col,lineWidth:1.5,lineDash:[2,2]}},
        ];
        if(!labOff&&!mini) kids.push({type:'text',x:mx+4,y:baseY-amp*0.58,style:{text:`€${Math.round(g.med)}`,fill:T.ink2,fontSize:9,verticalAlign:'bottom'}});
        return {type:'group',children:kids}; }}]}};
  }
  if(type==='violin'){   // 小提琴图：对称 KDE 轮廓 + 中位数/四分位线（箱线图升级版）
    const Vn=EX.violin, gs=Vn.groups, cols=seriesColors(c.x,gs.map(g=>g.l),c,T);
    return {type,NX:gs.length,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const g=gs[p.value[0]];
        return `<div class="tt-h">${esc(g.l)} · ${g.n} 个型号</div>`+row(cols[p.value[0]],fmt(g.med,'eur0'),'中位均价')+row(T.other,fmt(g.wavg,'eur0'),'销量加权均价')+row(T.other,`${fmt(g.q1,'eur0')} – ${fmt(g.q3,'eur0')}`,'四分位区间'); }},ttBase),
      grid:{left:8,right:16,top:24,bottom:6,containLabel:true},
      xAxis:cAxis(gs.map(g=>g.l),{axisLabel:{color:T.muted,fontSize:fs,interval:0,rotate:gs.length>8?35:0,width:90,overflow:'truncate'}}),
      yAxis:vAxis('eur0',{min:Vn.lo,max:Vn.hi,name:'型号均价',nameTextStyle:{color:T.muted,fontSize:fs}}),
      series:[{type:'custom',data:gs.map((g,i)=>[i,g.med]),encode:{x:0,y:1},renderItem:(prm,api)=>{
        const i=api.value(0), g=gs[i], col=cols[i], isHl=hl&&String(g.l).toLowerCase()===hl;
        if(!g.curve.length) return null;
        const cx=api.coord([i,Vn.lo])[0], halfW=Math.min(mini?18:34,Math.max(8,api.size([1,0])[0]*0.38));
        const right=[], left=[];
        g.curve.forEach(([xv,yv])=>{ const py=api.coord([i,xv])[1], dx=yv*halfW; right.push([cx+dx,py]); left.push([cx-dx,py]); });
        const poly=[...right,...left.reverse()];
        const y1=api.coord([i,g.q1])[1], y3=api.coord([i,g.q3])[1], ym=api.coord([i,g.med])[1];
        return {type:'group',children:[
          {type:'polygon',shape:{points:poly},style:{fill:col,opacity:isHl?0.38:0.24,stroke:col,lineWidth:isHl?2:1.3}},
          {type:'line',shape:{x1:cx,y1:y1,x2:cx,y2:y3},style:{stroke:col,lineWidth:mini?3:4.5,lineCap:'round'}},
          {type:'circle',shape:{cx,cy:ym,r:mini?2.5:3.5},style:{fill:T.surface,stroke:col,lineWidth:1.6}},
        ]}; }}]}};
  }
  if(type==='stream'){   // 河流图（ThemeRiver）：月度多类别围绕中心对称展开的潮汐更替
    const items=ss.map((l,b)=>({l,b})).filter(d=>d.l!==OTHER).slice(0,8), cols=seriesColors(c.s,items.map(d=>d.l),c,T);
    const data=[];
    for(let a=0;a<NX;a++) for(const d of items) data.push([String(xs[a])+'-01',Math.max(0,cur.raw[a][d.b]||0),d.l]);
    return {type,NX,option:{textStyle,color:cols,
      tooltip:Object.assign({trigger:'axis',axisPointer:{type:'line',lineStyle:{color:T.axis,width:1,type:'dashed'}},formatter:ps=>{
        const arr=(Array.isArray(ps)?ps:[ps]).filter(p=>p&&p.value); if(!arr.length) return '';
        const dt=String(arr[0].value[0]).slice(0,7);
        return `<div class="tt-h">${esc(dt)}</div>`+arr.slice().sort((p,q)=>q.value[1]-p.value[1]).map(p=>row(p.color,fmt(p.value[1],M.fmt,true),p.value[2])).join(''); }},ttBase),
      legend:{type:'scroll',top:0,left:0,itemWidth:12,itemHeight:8,textStyle:{color:T.ink2,fontSize:fs},data:items.map(d=>d.l)},
      singleAxis:{type:'time',top:mini?28:38,bottom:26,left:mini?16:28,right:mini?16:28,axisLabel:{color:T.muted,fontSize:fs},axisLine:{lineStyle:{color:T.axis}},splitLine:{show:true,lineStyle:{color:T.grid,type:'dashed'}}},
      series:[{type:'themeRiver',data,label:{show:!labOff&&!mini,color:T.ink,fontSize:10},emphasis:{itemStyle:{shadowBlur:10,shadowColor:'rgba(0,0,0,0.18)'}}}]}};
  }
  if(type==='parallel'){   // 平行坐标图：型号级多维规格轴，支持鼠标直接在轴上刷选区间
    const Pa=EX.parallel, brands=[...new Set(Pa.items.map(d=>d.brand))];
    const bCols=seriesColors('BRAND',brands.slice(0,16),c,T), bMap=new Map(brands.slice(0,16).map((b,i)=>[b,bCols[i]]));
    const data=Pa.items.map(d=>{ const isHl=hl&&(String(d.brand).toLowerCase()===hl||String(d.group).toLowerCase()===hl);
      const col=isHl?T.s[1]:(bMap.get(d.brand)||T.s[0]);
      return {value:d.vals,_model:d.model,_d:d,lineStyle:{color:col,width:isHl?2.2:1.1,opacity:hl?(isHl?0.85:0.16):0.42}}; });
    return {type,NX:Pa.items.length,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const d=p.data&&p.data._d; if(!d) return '';
        return `<div class="tt-h">${esc(d.model)}</div>`+row(T.other,`${d.brand}${d.seg?' · '+d.seg:''}`,'品牌 · 分类')+Pa.axes.map((ax,i)=>d.vals[i]==null?'':row(p.color||T.s[0],fmt(d.vals[i],ax.fmt,true),ax.label)).join('')+'<div class="tt-foot">点击在型号榜里查看</div>'; }},ttBase),
      parallel:{left:mini?24:40,right:mini?28:48,top:mini?34:46,bottom:20,
        parallelAxisDefault:{type:'value',nameLocation:'end',nameGap:12,nameTextStyle:{color:T.ink2,fontSize:mini?9:fs,fontWeight:600},axisLine:{lineStyle:{color:T.axis}},axisTick:{lineStyle:{color:T.axis}},axisLabel:{color:T.muted,fontSize:mini?8:10},
          areaSelectStyle:{width:18,borderWidth:1,borderColor:T.s[0],color:T.s[0],opacity:0.22}}},
      parallelAxis:Pa.axes.map((ax,i)=>({dim:i,name:ax.label,axisLabel:{color:T.muted,fontSize:mini?8:10,formatter:axisFmt(ax.fmt)}})),
      series:[{type:'parallel',smooth:0.12,inactiveOpacity:0.08,activeOpacity:0.9,emphasis:{lineStyle:{width:2.8,opacity:1}},data}]}};
  }
  if(type==='polar'){   // 极坐标季节图：1–12 月环形极坐标按年叠绘
    const Po=EX.polar, nY=Po.series.length, months=Array.from({length:12},(_,i)=>`${i+1}月`);
    return {type,NX:12,option:{textStyle,
      tooltip:Object.assign({trigger:'axis',formatter:ps=>{ const arr=Array.isArray(ps)?ps:[ps]; if(!arr.length) return '';
        return `<div class="tt-h">${esc(arr[0].axisValue)}</div>`+arr.map(p=>p.value==null?'':row(p.color,fmt(p.value,Po.kind,true),p.seriesName)).join(''); }},ttBase),
      legend:{type:'scroll',top:0,left:0,itemWidth:12,itemHeight:8,textStyle:{color:T.ink2,fontSize:fs},data:Po.series.map(s=>`${s.y}年`)},
      polar:{radius:mini?'62%':'72%',center:['50%','55%']},
      angleAxis:{type:'category',data:months,startAngle:90,clockwise:true,axisLine:{lineStyle:{color:T.axis}},axisTick:{show:false},axisLabel:{color:T.ink2,fontSize:mini?9:fs},splitLine:{show:true,lineStyle:{color:T.grid}}},
      radiusAxis:{axisLine:{show:false},axisTick:{show:false},axisLabel:{color:T.muted,fontSize:9,formatter:axisFmt(Po.kind)},splitLine:{lineStyle:{color:T.grid}}},
      series:Po.series.map((s,i)=>{ const col=T.s[i%8], isLast=i===nY-1;
        return {type:'line',coordinateSystem:'polar',name:`${s.y}年`,data:s.vals,connectNulls:true,symbol:'circle',symbolSize:mini?3:5,
          lineStyle:{width:isLast?2.6:1.6,color:col},itemStyle:{color:col},areaStyle:isLast?{color:col,opacity:0.13}:undefined,emphasis:{focus:'series'}}; })}};
  }
  if(type==='bullet'){   // 子弹图：背景 P25/P75/Max 参照区 + 主条实际值 + 基准竖标线
    const Bu=EX.bullet, its=Bu.items, k=Bu.kind;
    return {type,NX:its.length,horiz:true,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const d=its[p.value[0]], df=d.val-d.target;
        return `<div class="tt-h">${esc(d.l)}</div>`+row(T.s[0],fmt(d.val,k),'本期')+row(T.ink,fmt(d.target,k),Bu.targetLabel)+row(df>=0?T.pos:T.neg,(df>=0?'+':'')+fmt(df,k==='pct'?'pp':k),`对比${Bu.targetLabel}`); }},ttBase),
      legend:{top:0,left:0,itemWidth:12,itemHeight:8,textStyle:{color:T.ink2,fontSize:fs},data:[{name:'本期',icon:'roundRect',itemStyle:{color:T.s[0]}},{name:Bu.targetLabel,icon:'rect',itemStyle:{color:T.ink}}]},
      grid:{left:8,right:mini?46:84,top:30,bottom:6,containLabel:true},
      yAxis:cAxis(its.map(d=>d.l),{inverse:true,axisLabel:{color:T.ink2,fontSize:fs,width:140,overflow:'truncate'}}),
      xAxis:vAxis(k,{min:0,max:Bu.maxVal}),
      series:[{type:'custom',name:'本期',data:its.map((d,i)=>[i,d.val,d.target]),encode:{x:1,y:0},renderItem:(prm,api)=>{
        const i=api.value(0), d=its[i], isHl=hl&&String(d.l).toLowerCase()===hl, col=isHl?T.s[1]:T.s[0];
        const p0=api.coord([0,i]), pv=api.coord([d.val,i]), pt=api.coord([d.target,i]);
        const p25=api.coord([Bu.p25,i])[0], p75=api.coord([Bu.p75,i])[0], pMx=api.coord([Bu.maxVal,i])[0];
        const rowH=Math.max(12,Math.abs(api.size([0,1])[1])), bgH=Math.min(26,rowH*0.66), barH=bgH*0.48, cy=p0[1];
        const kids=[
          {type:'rect',shape:{x:p0[0],y:cy-bgH/2,width:Math.max(0,pMx-p0[0]),height:bgH,r:3},style:{fill:T.grid,opacity:0.45}},
          {type:'rect',shape:{x:p0[0],y:cy-bgH/2,width:Math.max(0,p75-p0[0]),height:bgH,r:3},style:{fill:T.axis,opacity:0.32}},
          {type:'rect',shape:{x:p0[0],y:cy-bgH/2,width:Math.max(0,p25-p0[0]),height:bgH,r:3},style:{fill:T.axis,opacity:0.48}},
          {type:'rect',shape:{x:p0[0],y:cy-barH/2,width:Math.max(2,pv[0]-p0[0]),height:barH,r:2},style:{fill:col}},
          {type:'line',shape:{x1:pt[0],y1:cy-bgH*0.58,x2:pt[0],y2:cy+bgH*0.58},style:{stroke:T.ink,lineWidth:2.4}},
        ];
        if(!labOff){ const endX=Math.max(pv[0],pt[0])+8;
          kids.push({type:'text',x:endX,y:cy,style:{text:fmt(d.val,k,true),fill:T.ink2,fontSize:mini?9:10,verticalAlign:'middle'}}); }
        return {type:'group',children:kids}; }},
        {type:'scatter',name:Bu.targetLabel,data:[],itemStyle:{color:T.ink}}]}};
  }
  if(type==='waffle'){   // 华夫饼图：10×10 百格矩阵（正方形居中，底部彩色图例）
    const Wf=EX.waffle, cols=seriesColors(c.x,Wf.items.map(d=>d.l),c,T);
    return {type,NX:Wf.items.length,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{ const d=p.data&&p.data._c; if(!d) return '';
        return `<div class="tt-h">${esc(d.l)}</div>`+row(cols[d.ci],`${d.n} / 100 格`,'百格占比')+row(T.other,fmt(d.pct,'pct'),'精确占比')+row(T.other,fmt(d.v,Wf.fmt,true),Wf.label); }},ttBase),
      legend:{type:'scroll',bottom:0,left:'center',itemWidth:11,itemHeight:11,textStyle:{color:T.ink2,fontSize:mini?10:fs},
        data:Wf.items.map((d,i)=>({name:`${d.l} (${fmt(d.pct,'pct',true)})`,icon:'roundRect',itemStyle:{color:cols[i]}}))},
      grid:{left:12,right:12,top:10,bottom:mini?30:38},
      xAxis:{type:'value',min:0,max:10,show:false},yAxis:{type:'value',min:0,max:10,inverse:true,show:false},
      series:[{type:'custom',silent:false,data:Wf.cells.map(ce=>({value:[ce.col,ce.row],_c:ce})),encode:{x:0,y:1},renderItem:(prm,api)=>{
        const ce=Wf.cells[prm.dataIndex], cs=prm.coordSys, side=Math.min(cs.width,cs.height), x0=cs.x+(cs.width-side)/2, y0=cs.y+(cs.height-side)/2;
        const step=side/10, gap=Math.max(1.5,step*0.14), sz=Math.max(2,step-gap);
        const col=cols[ce.ci], isHl=hl&&String(ce.l).toLowerCase()===hl;
        return {type:'rect',shape:{x:x0+ce.col*step+gap/2,y:y0+ce.row*step+gap/2,width:sz,height:sz,r:Math.max(2,sz*0.18)},
          style:{fill:col,opacity:hl?(isHl?1:0.35):0.92}}; }},
        ...Wf.items.map((d,i)=>({type:'scatter',name:`${d.l} (${fmt(d.pct,'pct',true)})`,data:[],itemStyle:{color:cols[i]}}))]}};
  }
  if(type==='control'){   // 控制图：均值中线 + ±2σ 正常波动带 + 异常点高亮
    const Ct=EX.control, pts=Ct.pts, k=Ct.kind;
    const isDark=T.surface&&/^#(0|1|2)/i.test(T.surface);
    const bandFill=isDark?'rgba(56,189,248,0.08)':'rgba(1,90,170,0.06)';
    const data=pts.map((d,i)=>({
      value:d.v,_d:d,symbolSize:d.state==='ok'?(mini?4:6):(mini?8:10),
      itemStyle:{color:d.state==='ok'?T.s[0]:'#dc2626',borderColor:T.surface,borderWidth:1.6},
      label:d.state!=='ok'&&!labOff?{show:true,position:d.state==='hi'?'top':'bottom',color:'#dc2626',fontSize:mini?9:10,fontWeight:700,formatter:fmt(d.v,k,true)}:{show:false},
    }));
    const vals=pts.map(d=>d.v); const yMin=Math.min(...vals,Ct.lcl), yMax=Math.max(...vals,Ct.ucl);
    const yPad=(yMax-yMin)*0.12||1;
    return {type,NX:pts.length,option:{textStyle,
      tooltip:Object.assign({trigger:'axis',axisPointer:{type:'line',lineStyle:{color:T.axis,type:'dashed'}},formatter:ps=>{
        const p=Array.isArray(ps)?ps[0]:ps; const d=p&&p.data&&p.data._d; if(!d) return '';
        const stTxt=d.state==='hi'?'高于上限 (+2σ 异常)':d.state==='lo'?'低于下限 (-2σ 异常)':'正常波动范围内';
        return `<div class="tt-h">${esc(d.l)}</div>`+row(d.state==='ok'?T.s[0]:'#dc2626',fmt(d.v,k),M.label)+row(T.muted,fmt(Ct.mu,k),'期间均值 (CL)')+row(T.other,(d.z>=0?'+':'')+d.z.toFixed(2)+' σ',stTxt);
      }},ttBase),
      grid:{left:8,right:mini?48:76,top:24,bottom:8,containLabel:true},
      xAxis:cAxis(pts.map(d=>d.l),{axisLabel:{color:T.muted,fontSize:fs,rotate:pts.length>14?35:0}}),
      yAxis:vAxis(k,{scale:true,min:Math.max(pts.every(d=>d.v>=0)?0:-Infinity,+(yMin-yPad).toPrecision(4)),max:+(yMax+yPad).toPrecision(4)}),
      series:[{type:'line',name:M.label,data,smooth:false,lineStyle:{color:T.s[0],width:2},
        markArea:{silent:true,itemStyle:{color:bandFill},data:[[{yAxis:Ct.lcl},{yAxis:Ct.ucl}]]},
        markLine:{silent:true,symbol:'none',data:[
          {yAxis:Ct.ucl,lineStyle:{color:'#dc2626',type:'dashed',width:1.2},label:{color:'#dc2626',fontSize:10,formatter:`UCL ${fmt(Ct.ucl,k,true)}`}},
          {yAxis:Ct.mu,lineStyle:{color:T.muted,type:'solid',width:1.2},label:{color:T.muted,fontSize:10,formatter:`均值 ${fmt(Ct.mu,k,true)}`}},
          {yAxis:Ct.lcl,lineStyle:{color:'#d97706',type:'dashed',width:1.2},label:{color:'#d97706',fontSize:10,formatter:`LCL ${fmt(Ct.lcl,k,true)}`}},
        ]}}]}};
  }
  if(type==='dotplot'){   // 点图：同轴圆点横向对比多系列（scale:true，不强迫从 0 开始）
    const lim=Math.min(NX,25), labs=xs.slice(0,lim);
    const sList=side?[{name:'本期',color:T.s[0],vals:labs.map((_,a)=>cur.v[a][0]),b:-1},{name:base,color:T.other,vals:labs.map((_,a)=>prev.v[a][0]),b:-1}]
      :(c.s?ss.map((sl,b)=>({name:sl,color:seriesColors(c.s,ss,c,T)[b],vals:labs.map((_,a)=>delta?dlt(cur.v[a][b],prev.v[a][b]):cur.v[a][b]),b}))
        :[{name:M.label,color:T.s[0],vals:labs.map((_,a)=>delta?dlt(cur.v[a][0],prev.v[a][0]):cur.v[a][0]),b:-1}]);
    const multiD=sList.length>1;
    const ranges=multiD?labs.map((_,a)=>{ const vs=sList.map(s=>s.vals[a]).filter(Number.isFinite); return vs.length>=2?[a,Math.min(...vs),Math.max(...vs)]:null; }).filter(Boolean):[];
    return {type,NX:labs.length,horiz:true,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{
        const d=p.data; if(!d||!(d._a>=0)) return '';
        const a=d._a, b=d._b>=0?d._b:0;
        return `<div class="tt-h">${esc(labs[a])}${d._b>=0?' × '+esc(ss[d._b]):''}</div>`+row(p.color||T.s[0],fmt(d.value[0],kind),p.seriesName,sub(a,b));
      }},ttBase),
      legend:multiD?{type:'scroll',top:0,left:0,itemWidth:10,itemHeight:10,textStyle:{color:T.ink2,fontSize:fs}}:undefined,
      grid:{left:8,right:mini?20:42,top:multiD?30:14,bottom:10,containLabel:true},
      yAxis:cAxis(labs,{inverse:true,splitLine:{show:true,lineStyle:{color:T.grid,type:'dashed'}},axisLabel:{color:T.ink2,fontSize:fs,width:140,overflow:'truncate'}}),
      xAxis:vAxis(kind,{scale:true}),
      series:[
        ...(ranges.length?[{type:'custom',silent:true,tooltip:{show:false},data:ranges,renderItem:(prm,api)=>{
          const p1=api.coord([api.value(1),api.value(0)]), p2=api.coord([api.value(2),api.value(0)]);
          return {type:'line',shape:{x1:p1[0],y1:p1[1],x2:p2[0],y2:p2[1]},style:{stroke:T.axis,lineWidth:2}};
        }}]:[]),
        ...sList.map(s=>({
          type:'scatter',name:s.name,symbolSize:mini?8:11,z:4,
          itemStyle:{color:s.color,borderColor:T.surface,borderWidth:1.6},
          label:!multiD&&!labOff?{show:true,position:'right',distance:6,color:T.ink2,fontSize:mini?9:10,formatter:p=>fmt(p.value[0],kind,true)}:{show:false},
          data:s.vals.map((v,a)=>Number.isFinite(v)?{value:[v,a],_a:a,_b:s.b,itemStyle:!multiD&&hl&&String(labs[a]).toLowerCase()===hl?{color:T.s[1],borderColor:T.surface,borderWidth:2}:undefined}:null).filter(Boolean),
        })),
      ]}};
  }
  if(type==='icicle'){   // 冰柱图：矩形分层条带自上而下展开（总计 → 分组 → 组内区分）
    const cols=seriesColors(c.x,xs,c,T), tot=cur.rawt||1, hasS=!!c.s, lvls=hasS?3:2;
    const rects=[{x0:0,x1:1,lvl:0,name:'全部合计',path:'全部合计',v:tot,pct:1,pPct:1,color:T.axis,_a:-1,_b:-1}];
    let accX=0;
    xs.forEach((xl,a)=>{
      const vx=cur.rawx[a]; if(!(vx>0)) return;
      const w=vx/tot, col=cols[a];
      rects.push({x0:accX,x1:accX+w,lvl:1,name:xl,path:xl,v:vx,pct:w,pPct:w,color:col,_a:a,_b:-1});
      if(hasS){
        let accS=accX;
        const sList=ss.map((sl,b)=>({sl,b,v:cur.raw[a][b]})).filter(d=>d.v>0).sort((p,q)=>q.v-p.v);
        sList.forEach((sd,si)=>{
          const sw=sd.v/tot;
          rects.push({x0:accS,x1:accS+sw,lvl:2,name:sd.sl,path:`${xl} › ${sd.sl}`,v:sd.v,pct:sw,pPct:sd.v/vx,color:col,alpha:Math.max(0.32,0.88-si*0.09),_a:a,_b:sd.b});
          accS+=sw;
        });
      }
      accX+=w;
    });
    return {type,NX,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{
        const d=p.data&&p.data._r; if(!d) return '';
        return `<div class="tt-h">${esc(d.path)}</div>`+row(d.color,fmt(d.v,M.fmt,true),M.label)+row(T.other,fmt(d.pct,'pct'),'占总计')+(d.lvl===2?row(T.other,fmt(d.pPct,'pct'),'占父级'):'');
      }},ttBase),
      grid:{left:10,right:10,top:10,bottom:10},
      xAxis:{type:'value',min:0,max:1,show:false},
      yAxis:{type:'value',min:0,max:lvls,inverse:true,show:false},
      series:[{type:'custom',data:rects.map((r,i)=>({value:[r.x0,r.lvl,r.x1],_r:r,_a:r._a,_b:r._b})),encode:{x:[0,2],y:1},renderItem:(prm,api)=>{
        const r=rects[prm.dataIndex];
        const p0=api.coord([r.x0,r.lvl]), p1=api.coord([r.x1,r.lvl+1]);
        const rw=Math.max(0,p1[0]-p0[0]-1.5), rh=Math.max(0,p1[1]-p0[1]-3);
        if(rw<1||rh<1) return null;
        const txt=!labOff&&rw>=38?`${r.name}${rw>=68?'\n'+fmt(r.pct,'pct',true):''}`:'';
        const darkBg=r.lvl>0&&(r.alpha==null||r.alpha>=0.55);
        return {type:'rect',shape:{x:p0[0],y:p0[1]+1.5,width:rw,height:rh,r:3},
          style:{fill:r.color,opacity:r.lvl===0?0.35:(r.alpha!=null?r.alpha:0.92),stroke:T.surface,lineWidth:1},
          textContent:txt?{style:{text:txt,fill:darkBg?'#ffffff':T.ink,fontSize:mini?9:10.5,fontWeight:r.lvl<=1?600:500,align:'center',lineHeight:13,width:rw-6,overflow:'truncate',textShadowColor:darkBg?'rgba(0,0,0,.35)':'transparent',textShadowBlur:darkBg?2:0}}:undefined,
          textConfig:txt?{position:'inside'}:undefined};
      }}]}};
  }
  if(type==='parcats'){   // 平行类别图：3 层多级分类流向（无环 DAG 桑基）
    const Pc=EX.parcats, nSt=Pc.stages.length, tot=Pc.tot||1;
    const stCols=[T.s[0],T.s[2],T.s[1],T.s[3]];
    const nodes=Pc.nodes.map(nd=>({
      name:nd.name,depth:nd.stage,
      itemStyle:{color:nd.labelText==='其余'?T.other:stCols[nd.stage%stCols.length]},
      label:{formatter:()=>nd.labelText},
    }));
    const hdrs=Pc.stages.map((st,si)=>({
      type:'text',top:4,left:si===0?16:(si===nSt-1?undefined:`${Math.round((si/(nSt-1))*84+8)}%`),right:si===nSt-1?16:undefined,
      style:{text:st.label,fill:T.muted,font:`600 ${mini?10:11.5}px ${T.font}`},silent:true,
    }));
    return {type,NX:nodes.length,option:{textStyle,graphic:hdrs,
      tooltip:Object.assign({trigger:'item',formatter:p=>{
        if(p.dataType==='edge'){
          const a=String(p.data.source).split('::')[1]||p.data.source, b=String(p.data.target).split('::')[1]||p.data.target;
          return `<div class="tt-h">${esc(a)} → ${esc(b)}</div>`+row(T.s[0],fmt(p.value,Pc.fmt,true),Pc.label,'占全部 '+fmt(p.value/tot,'pct'));
        }
        const nm=String(p.name).split('::')[1]||p.name;
        return `<div class="tt-h">${esc(nm)}</div>`+row(p.color||T.s[0],fmt(p.value,Pc.fmt,true),Pc.label,'占全部 '+fmt(p.value/tot,'pct'));
      }},ttBase),
      series:[{type:'sankey',left:16,right:mini?64:92,top:28,bottom:12,nodeWidth:mini?10:14,nodeGap:mini?6:10,nodeAlign:'justify',layoutIterations:16,draggable:false,
        emphasis:{focus:'adjacency'},lineStyle:{color:'gradient',curveness:0.46,opacity:0.32},
        label:{color:T.ink,fontSize:mini?9:11,width:84,overflow:'truncate'},
        data:nodes,links:Pc.links}]}};
  }
  if(type==='upset'){   // UpSet 配置交集图：上交集柱 + 左单配置边际柱 + 下点阵连线
    const Up=EX.upset, sets=Up.sets, combos=Up.combos, nC=combos.length, nS=sets.length;
    const isDark=T.surface&&/^#(0|1|2)/i.test(T.surface);
    const stripe=isDark?'rgba(255,255,255,0.03)':'rgba(15,23,42,0.03)', dotOff=isDark?'#334155':'#e2e8f0';
    return {type,NX:nC,tall:mini?340:470,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{
        if(p.seriesIndex===0){ const d=combos[p.dataIndex]; return `<div class="tt-h">${esc(d.label)}</div>`+row(T.s[0],fmt(d.v,Up.fmt,true),Up.label)+row(T.other,fmt(d.share,'pct'),'占当前范围'); }
        if(p.seriesIndex===1){ const s=sets[p.dataIndex]; return `<div class="tt-h">${esc(s.label)}（全部含该配置）</div>`+row(T.s[2],fmt(s.v,Up.fmt,true),Up.label)+row(T.other,fmt(s.share,'pct'),'配置渗透率'); }
        const d=combos[p.value[0]]; return d?`<div class="tt-h">${esc(d.label)}</div>`+row(T.s[0],fmt(d.v,Up.fmt,true),Up.label,'占 '+fmt(d.share,'pct')):'';
      }},ttBase),
      grid:[
        {left:'26%',right:'3%',top:20,height:'46%'},
        {left:'3%',right:'76%',top:'70%',bottom:16},
        {left:'26%',right:'3%',top:'70%',bottom:16},
      ],
      xAxis:[
        {gridIndex:0,type:'category',data:combos.map((_,i)=>i),axisLabel:{show:false},axisTick:{show:false},axisLine:{lineStyle:{color:T.axis}}},
        {gridIndex:1,type:'value',inverse:true,axisLabel:{color:T.muted,fontSize:9,formatter:axisFmt(Up.fmt)},splitLine:{lineStyle:{color:T.grid}},axisLine:{show:false},axisTick:{show:false}},
        {gridIndex:2,type:'category',data:combos.map((_,i)=>i),axisLabel:{show:false},axisTick:{show:false},axisLine:{show:false},splitLine:{show:false}},
      ],
      yAxis:[
        {gridIndex:0,type:'value',name:'交集'+Up.label,nameTextStyle:{color:T.muted,fontSize:10},axisLabel:{color:T.muted,fontSize:9,formatter:axisFmt(Up.fmt)},splitLine:{lineStyle:{color:T.grid}},axisLine:{show:false}},
        {gridIndex:1,type:'category',inverse:true,position:'right',data:sets.map(s=>s.label),axisLine:{show:false},axisTick:{show:false},axisLabel:{color:T.ink,fontSize:mini?9:11,fontWeight:600}},
        {gridIndex:2,type:'category',inverse:true,data:sets.map(s=>s.label),axisLabel:{show:false},axisTick:{show:false},axisLine:{show:false},splitLine:{show:false}},
      ],
      series:[
        {type:'bar',xAxisIndex:0,yAxisIndex:0,barMaxWidth:28,itemStyle:{color:T.s[0],borderRadius:[4,4,0,0]},
          label:{show:!labOff,position:'top',color:T.ink2,fontSize:mini?8:9.5,formatter:p=>fmt(p.value,Up.fmt,true)},
          data:combos.map(d=>d.v)},
        {type:'bar',xAxisIndex:1,yAxisIndex:1,barMaxWidth:14,itemStyle:{color:T.s[2],borderRadius:[3,0,0,3]},
          label:{show:!mini&&!labOff,position:'left',color:T.muted,fontSize:9,formatter:p=>fmt(sets[p.dataIndex].share,'pct',true)},
          data:sets.map(s=>s.v)},
        {type:'custom',xAxisIndex:2,yAxisIndex:2,data:combos.map((d,ci)=>[ci]),renderItem:(prm,api)=>{
          const ci=api.value(0), d=combos[ci], kids=[], r=mini?4:5.5;
          if(ci===0){
            for(let j=0;j<nS;j++){
              if(j%2===0){
                const py=api.coord([0,j])[1], rh=Math.abs(api.size([0,1])[1]);
                kids.push({type:'rect',silent:true,shape:{x:prm.coordSys.x,y:py-rh/2,width:prm.coordSys.width,height:rh},style:{fill:stripe}});
              }
            }
          }
          if(d.bits.length>=2){
            const y0=api.coord([ci,d.bits[0]])[1], y1=api.coord([ci,d.bits[d.bits.length-1]])[1], cx=api.coord([ci,0])[0];
            kids.push({type:'line',shape:{x1:cx,y1:y0,x2:cx,y2:y1},style:{stroke:T.s[0],lineWidth:2.2}});
          }
          for(let j=0;j<nS;j++){
            const pt=api.coord([ci,j]), on=d.bits.includes(j);
            kids.push({type:'circle',shape:{cx:pt[0],cy:pt[1],r:on?r:r*0.72},style:{fill:on?T.s[0]:dotOff}});
          }
          return {type:'group',children:kids};
        }},
      ]}};
  }
  if(type==='density'){   // 密度图：单坐标轴叠加半透明平滑 KDE 均价曲线
    const Dn=EX.density, gs=Dn.groups, cols=Dn.grouped?seriesColors(c.x,gs.map(g=>g.l),c,T):[T.s[0]];
    return {type,NX:gs.length,option:{textStyle,
      tooltip:Object.assign({trigger:'axis',axisPointer:{type:'line',lineStyle:{color:T.axis,type:'dashed'}},formatter:ps=>{
        const arr=Array.isArray(ps)?ps:[ps]; if(!arr.length) return '';
        const xVal=arr[0].value[0];
        return `<div class="tt-h">均价约 €${Math.round(xVal)}</div>`+arr.map((p,i)=>{
          const g=gs[p.seriesIndex]; return row(p.color,`密度 ${(p.value[1]*100).toFixed(0)}`,p.seriesName,g?`中位 €${Math.round(g.med)} · ${g.n}款`:'');
        }).join('');
      }},ttBase),
      legend:Dn.grouped?{type:'scroll',top:0,left:0,itemWidth:12,itemHeight:8,textStyle:{color:T.ink2,fontSize:fs}}:undefined,
      grid:{left:12,right:18,top:Dn.grouped?32:18,bottom:28,containLabel:true},
      xAxis:vAxis('eur0',{min:Dn.lo,max:Dn.hi,name:'型号均价 (€)',nameLocation:'middle',nameGap:24,nameTextStyle:{color:T.muted,fontSize:fs}}),
      yAxis:{type:'value',min:0,max:1.08,name:'相对密度',nameTextStyle:{color:T.muted,fontSize:fs},axisLabel:{show:false},splitLine:{lineStyle:{color:T.grid,type:'dashed'}},axisLine:{show:false}},
      series:gs.map((g,i)=>{
        const isHl=hl&&String(g.l).toLowerCase()===hl, col=isHl?T.s[1]:cols[i];
        return {type:'line',name:g.l,data:g.curve,smooth:0.35,symbol:'none',lineStyle:{color:col,width:isHl?3:2},itemStyle:{color:col},areaStyle:{color:col,opacity:Dn.grouped?(isHl?0.24:0.13):0.22},
          markLine:!Dn.grouped?{silent:true,symbol:'none',lineStyle:{color:T.s[1],type:'dashed'},label:{color:T.s[1],fontSize:10,formatter:`中位 €${Math.round(g.med)}`},data:[{xAxis:g.med}]}:undefined};
      })}};
  }
  if(type==='errorbar'){   // 误差棒图：各组型号均价的销量加权均值 ± 1 SD 须线 + P25–P75 内带
    const Eb=EX.errorbar, gs=Eb.groups;
    const yMax=Math.max(...gs.map(g=>g.hi))*1.08||1000;
    return {type,NX:gs.length,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{
        const g=gs[p.value[0]]; if(!g) return '';
        return `<div class="tt-h">${esc(g.l)}</div>`+row(T.s[0],`€${Math.round(g.mean)}`,'加权均价')+row(T.other,`€${Math.round(g.lo)} – €${Math.round(g.hi)}`,'均值 ± 1 SD')+row(T.other,`€${Math.round(g.p25)} – €${Math.round(g.p75)}`,'四分位 P25–P75')+row(T.other,`${g.n} 款 · ${fmt(g.u,'int',true)} 台`,'样本量');
      }},ttBase),
      grid:{left:12,right:18,top:18,bottom:8,containLabel:true},
      xAxis:cAxis(gs.map(g=>g.l),{axisLabel:{color:T.ink2,fontSize:fs,rotate:gs.length>8?30:0,width:96,overflow:'truncate'}}),
      yAxis:vAxis('eur0',{min:0,max:Math.ceil(yMax/50)*50}),
      series:[{type:'custom',data:gs.map((g,i)=>[i,g.mean,g.lo,g.hi,g.p25,g.p75]),encode:{x:0,y:[2,3]},renderItem:(prm,api)=>{
        const i=api.value(0), g=gs[i], isHl=hl&&String(g.l).toLowerCase()===hl, col=isHl?T.s[1]:T.s[0];
        const cx=api.coord([i,g.mean])[0], yMean=api.coord([i,g.mean])[1], yLo=api.coord([i,g.lo])[1], yHi=api.coord([i,g.hi])[1];
        const y25=api.coord([i,g.p25])[1], y75=api.coord([i,g.p75])[1], cap=mini?5:8;
        const kids=[
          {type:'line',shape:{x1:cx,y1:yHi,x2:cx,y2:yLo},style:{stroke:col,lineWidth:1.6,opacity:0.78}},
          {type:'line',shape:{x1:cx-cap,y1:yHi,x2:cx+cap,y2:yHi},style:{stroke:col,lineWidth:1.6}},
          {type:'line',shape:{x1:cx-cap,y1:yLo,x2:cx+cap,y2:yLo},style:{stroke:col,lineWidth:1.6}},
          {type:'line',shape:{x1:cx,y1:y75,x2:cx,y2:y25},style:{stroke:col,lineWidth:mini?4.5:6.5,opacity:0.32,lineCap:'round'}},
          {type:'circle',shape:{cx,cy:yMean,r:mini?3.5:5},style:{fill:col,stroke:T.surface,lineWidth:1.6}},
        ];
        if(!labOff&&!mini) kids.push({type:'text',x:cx,y:yHi-7,style:{text:`€${Math.round(g.mean)}`,fill:T.ink2,fontSize:10,align:'center',verticalAlign:'bottom'}});
        return {type:'group',children:kids};
      }}]}};
  }
  if(type==='hexbin'){   // 六边形分箱图：型号均价 × 销量（对数）高密度六边形热区
    const Hb=EX.hexbin, bins=Hb.bins;
    return {type,NX:bins.length,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{
        const b=bins[p.dataIndex]; if(!b) return '';
        return `<div class="tt-h">均价 €${Math.round(b.aspMin)}–€${Math.round(b.aspMax)}</div>`+row(p.color||T.s[0],`${b.count} 款`,'六边形内型号数')+row(T.other,fmt(b.units,'int',true)+' 台','合计销量')+row(T.other,`€${Math.round(b.avgAsp)}`,'格内平均均价')+(b.topModel?row(T.other,b.topModel,'格内最高销量型号'):'');
      }},ttBase),
      visualMap:{min:1,max:Hb.maxCnt,dimension:2,calculable:false,orient:'horizontal',left:'center',bottom:2,itemWidth:10,itemHeight:mini?110:170,textStyle:{color:T.muted,fontSize:10},inRange:{color:[T.seqLo,T.seqHi]}},
      grid:{left:12,right:18,top:18,bottom:mini?36:48,containLabel:true},
      xAxis:vAxis('eur0',{min:Hb.xLo,max:Hb.xHi,name:'型号均价 (€)',nameLocation:'middle',nameGap:22,nameTextStyle:{color:T.muted,fontSize:fs}}),
      yAxis:{type:'value',min:Hb.yLo,max:Hb.yHi,name:'销量 (对数)',nameTextStyle:{color:T.muted,fontSize:fs},axisLabel:{color:T.muted,fontSize:fs,formatter:v=>fmt(Math.round(Math.pow(10,v)),'int',true)},splitLine:{lineStyle:{color:T.grid,type:'dashed'}},axisLine:{show:false}},
      series:[{type:'custom',data:bins.map(b=>[b.cx,b.cy,b.count]),encode:{x:0,y:1},renderItem:(prm,api)=>{
        const b=bins[prm.dataIndex], center=api.coord([b.cx,b.cy]), pRx=api.coord([b.cx+Hb.rx,b.cy]), pRy=api.coord([b.cx,b.cy+Hb.ry]);
        const rPx=Math.max(4,Math.abs(pRx[0]-center[0])), rPy=Math.max(4,Math.abs(center[1]-pRy[1]));
        const pts=[]; for(let k=0;k<6;k++){ const ang=Math.PI/3*k+Math.PI/6; pts.push([center[0]+rPx*Math.cos(ang),center[1]+rPy*Math.sin(ang)]); }
        const fill=api.visual('color'), dark=b.count/Hb.maxCnt>0.55;
        return {type:'polygon',shape:{points:pts},style:{fill,stroke:T.surface,lineWidth:1.2},
          textContent:!labOff&&rPx>=11&&b.count>=2?{style:{text:String(b.count),fill:dark?'#ffffff':T.ink,fontSize:mini?8:10,fontWeight:600}}:undefined,
          textConfig:!labOff&&rPx>=11&&b.count>=2?{position:'inside'}:undefined};
      }}]}};
  }
  if(type==='splom'){   // 散点图矩阵（SPLOM）：N×N 规格两两相关性矩阵 + 对角线直方图
    const Sp=EX.splom, N=Sp.axes.length, cats=Sp.cats, cMap=new Map(cats.map((ct,i)=>[ct,T.s[i%8]]));
    const padL=44, padR=14, padT=mini?24:32, padB=28, gap=14;
    const grids=[], xAxes=[], yAxes=[], series=[];
    for(let r=0;r<N;r++) for(let cl=0;cl<N;cl++){
      const gi=r*N+cl;
      const cellW=(100-10)/N, cellH=(100-14)/N;
      grids.push({left:`${(6+cl*cellW).toFixed(1)}%`,top:`${(8+r*cellH).toFixed(1)}%`,width:`${(cellW-2.4).toFixed(1)}%`,height:`${(cellH-3.2).toFixed(1)}%`,show:true,borderColor:T.border,borderWidth:1});
      const axX=Sp.axes[cl], axY=Sp.axes[r];
      if(r===cl){
        const hs=Sp.hists[r];
        xAxes.push({gridIndex:gi,type:'category',data:hs.cnt.map((_,i)=>i),axisLine:{show:false},axisTick:{show:false},axisLabel:{show:false},splitLine:{show:false}});
        yAxes.push({gridIndex:gi,type:'value',axisLine:{show:false},axisTick:{show:false},axisLabel:{show:false},splitLine:{show:false}});
        series.push({type:'bar',xAxisIndex:gi,yAxisIndex:gi,silent:true,barCategoryGap:'8%',itemStyle:{color:T.s[0],opacity:0.28,borderRadius:[2,2,0,0]},data:hs.cnt,
          markPoint:{silent:true,symbol:'rect',symbolSize:[1,1],label:{show:true,formatter:axX.label,color:T.ink,fontWeight:700,fontSize:mini?9:11,position:'inside'},data:[{coord:[Math.floor(hs.cnt.length/2),Math.max(...hs.cnt)*0.55]}]}});
      }else{
        xAxes.push({gridIndex:gi,type:'value',scale:true,axisLine:{show:false},axisTick:{show:false},splitLine:{lineStyle:{color:T.grid}},
          axisLabel:{show:r===N-1,color:T.muted,fontSize:8.5,formatter:axisFmt(axX.fmt)},name:r===N-1?axX.short:'',nameLocation:'middle',nameGap:18,nameTextStyle:{color:T.muted,fontSize:9.5}});
        yAxes.push({gridIndex:gi,type:'value',scale:true,axisLine:{show:false},axisTick:{show:false},splitLine:{lineStyle:{color:T.grid}},
          axisLabel:{show:cl===0,color:T.muted,fontSize:8.5,formatter:axisFmt(axY.fmt)},name:cl===0?axY.short:'',nameTextStyle:{color:T.muted,fontSize:9.5}});
        const corr=Sp.corrs[r][cl], cStr=`r=${corr>=0?'+':''}${corr.toFixed(2)}`;
        series.push({type:'scatter',xAxisIndex:gi,yAxisIndex:gi,symbolSize:mini?3.5:5,
          data:Sp.pts.map(pt=>({value:[pt.vals[cl],pt.vals[r]],_pt:pt,_axX:axX,_axY:axY,itemStyle:{color:cMap.get(pt.cat)||T.other,opacity:0.68}})),
          markPoint:{silent:true,symbol:'rect',symbolSize:[1,1],label:{show:true,position:'insideTopRight',distance:2,formatter:cStr,color:Math.abs(corr)>=0.5?T.s[0]:T.muted,fontSize:9,fontWeight:Math.abs(corr)>=0.5?700:500},
            data:[{coord:[Sp.hists[cl].hi,Sp.hists[r].hi]}]}});
      }
    }
    return {type,NX:Sp.pts.length,tall:mini?420:600,option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>{
        const d=p.data; if(!d||!d._pt) return '';
        return `<div class="tt-h">${esc(d._pt.model)}</div>`+row(p.color||T.s[0],`${d._pt.brand} · ${d._pt.cat}`,'归属')+row(T.other,fmt(d.value[0],d._axX.fmt,true),d._axX.label)+row(T.other,fmt(d.value[1],d._axY.fmt,true),d._axY.label);
      }},ttBase),
      legend:{type:'scroll',top:0,left:'center',itemWidth:10,itemHeight:10,textStyle:{color:T.ink2,fontSize:mini?9:10.5},data:cats},
      grid:grids,xAxis:xAxes,yAxis:yAxes,
      series:[...series,...cats.map(ct=>({type:'scatter',xAxisIndex:1,yAxisIndex:1,name:ct,data:[],itemStyle:{color:cMap.get(ct)}}))]}};
  }
  if(type==='bmatrix'){   // 气泡矩阵：列 = 分组，行 = 组内区分；实心圆 = 额占比，虚线圈 = 量占比（都占统计范围总量）
    const B=res.bm, NS=ss.length, cols=seriesColors(c.x,xs,c,T), hasE=!!B.e;
    const big=Math.max(...[].concat(...B.u.map(r=>r.map(v=>v||0))),...(hasE?[].concat(...B.e.map(r=>r.map(v=>v||0))):[0]))||1;
    const maxPx=Math.max(14,Math.min(mini?34:72,(mini?220:Math.max(440,NS*58))/Math.max(NS,1)*1.05,(mini?420:960)/Math.max(NX,1)*0.85));
    const sz=v=>v>0?Math.max(3,Math.sqrt(v/big)*maxPx):0;
    const fill=[], ring=[];
    for(let a=0;a<NX;a++) for(let b=0;b<NS;b++){ const e=hasE?B.e[a][b]:null, u=B.u[a][b];
      if(hasE&&e>0) fill.push({value:[a,b,e],symbolSize:sz(e),itemStyle:{color:cols[a]}});
      else if(!hasE&&u>0) fill.push({value:[a,b,u],symbolSize:sz(u),itemStyle:{color:cols[a]}});
      if(hasE&&u>0) ring.push({value:[a,b,u],symbolSize:sz(u)}); }
    const lab=v=>labOff?'':sz(v)>=(labOn?20:26)?fmt(v,'pct',true):'';   // 圆够大才写数字
    const tip=p=>{ const [a,b]=p.value, e=hasE?B.e[a][b]:null, u=B.u[a][b];
      return `<div class="tt-h">${esc(xs[a])} × ${esc(ss[b])}</div>`+(hasE?row(cols[a],fmt(e,'pct'),'额占比',fmt(B.eRaw[a][b],'eur',true)):'')+row(T.axis,fmt(u,'pct'),'量占比',fmt(B.uRaw[a][b],'int',true)); };
    return {type,NX,tall:Math.max(440,NS*58+90),option:{textStyle,
      tooltip:Object.assign({trigger:'item',formatter:tip},ttBase),
      legend:{top:0,left:0,itemWidth:12,itemHeight:12,textStyle:{color:T.ink2,fontSize:fs},data:hasE?[{name:'额占比（实心）',icon:'circle',itemStyle:{color:T.s[0]}},{name:'量占比（虚线圈）',icon:'circle',itemStyle:{color:'rgba(0,0,0,0)',borderColor:T.ink2,borderWidth:1.2,borderType:'dashed'}}]:[{name:'量占比',icon:'circle',itemStyle:{color:T.s[0]}}]},
      grid:{left:8,right:16,top:mini?44:70,bottom:8,containLabel:true},
      xAxis:{type:'category',position:'top',data:xs,axisLine:{show:false},axisTick:{show:false},splitLine:{show:true,lineStyle:{color:T.grid}},
        axisLabel:{interval:0,color:T.ink,fontSize:fs,lineHeight:15,rotate:NX>8?30:0,formatter:(v,a)=>NX>8?v:`{n|${v}}\n{p|${hasE?'额 '+fmt(B.ex[a],'pct',true)+' · ':''}量 ${fmt(B.ux[a],'pct',true)}}`,rich:{n:{fontWeight:600,fontSize:fs,color:T.ink},p:{fontSize:mini?9:10,color:T.muted}}}},
      yAxis:{type:'category',data:ss,name:NX>8||!F(c.s)?'':F(c.s).sl,nameTextStyle:{color:T.muted,fontSize:fs},axisLine:{lineStyle:{color:T.axis}},axisTick:{show:false},axisLabel:{color:T.muted,fontSize:fs},splitLine:{show:false}},
      series:[{type:'scatter',name:hasE?'额占比（实心）':'量占比',data:fill,itemStyle:{opacity:0.88,borderColor:T.surface,borderWidth:1},z:2,
          label:{show:!labOff,position:'inside',color:'#fff',fontSize:mini?9:10,textShadowColor:'rgba(0,0,0,.45)',textShadowBlur:2,formatter:p=>lab(p.value[2])},labelLayout:{hideOverlap:true}},
        ...(hasE?[{type:'scatter',name:'量占比（虚线圈）',data:ring,z:3,itemStyle:{color:'rgba(0,0,0,0)',borderColor:T.ink2,borderType:'dashed',borderWidth:1.2},emphasis:{scale:false},silent:false}]:[])]}};
  }
  if(type==='bubble'){   // 气泡：横轴份额、纵轴同比增长，气泡大小 = 数值；支持鼠标框选批量进对阵
    const B=res.bub, xk=B.xKind, mx=Math.max(...B.size.map(v=>Number.isFinite(v)?v:0))||1;
    const data=xs.map((l,a)=>({name:l,_a:a,value:[B.x[a],B.gr[a],B.size[a]],symbolSize:Number.isFinite(B.size[a])&&B.size[a]>0?Math.max(8,Math.sqrt(B.size[a]/mx)*(mini?40:64)):0,
      itemStyle:{color:l===OTHER?T.other:(hl&&String(l).toLowerCase()===hl?T.s[1]:T.s[0]),opacity:0.72,borderColor:T.surface,borderWidth:1}})).filter(d=>Number.isFinite(d.value[0])&&Number.isFinite(d.value[1]));
    const brushCfg=!mini?{
      brush:{xAxisIndex:0,yAxisIndex:0,brushType:'rect',throttleType:'debounce',throttleDelay:160,outOfBrush:{colorAlpha:0.2}},
      toolbox:{show:true,right:12,top:0,feature:{brush:{type:['rect','clear'],title:{rect:'鼠标框选一批项（可送对阵/筛选）',clear:'清除框选'}}}},
    }:{};
    return {type,NX,brushable:!mini,option:Object.assign({textStyle,
      tooltip:Object.assign({trigger:'item',formatter:p=>`<div class="tt-h">${esc(p.name)}</div>`+row(T.s[0],fmt(p.value[0],xk),B.xLabel)+row(T.s[2],fmt(p.value[1],'gr'),B.yLabel)+row(T.other,fmt(p.value[2],M.fmt,true),M.label)},ttBase),
      grid:{left:12,right:80,top:mini?24:34,bottom:30,containLabel:true},
      xAxis:{type:'value',name:B.xLabel,max:v=>v.max+(v.max-Math.min(v.min,0))*0.06,nameLocation:'middle',nameGap:26,nameTextStyle:{color:T.muted,fontSize:fs},scale:xk!=='pct',axisLabel:{color:T.muted,fontSize:fs,formatter:axisFmt(xk),showMaxLabel:false},splitLine:{lineStyle:{color:T.grid}},axisLine:{lineStyle:{color:T.axis}}},
      yAxis:{type:'value',name:B.yLabel,nameTextStyle:{color:T.muted,fontSize:fs},axisLabel:{color:T.muted,fontSize:fs,formatter:axisFmt('gr')},splitLine:{lineStyle:{color:T.grid}},axisLine:{show:false}},
      series:[{type:'scatter',data,label:{show:!labOff,position:'right',color:T.ink2,fontSize:mini?9:10,formatter:p=>p.name},labelLayout:{hideOverlap:true},emphasis:{focus:'self'},
        markLine:Number.isFinite(B.tot)?{silent:true,symbol:'none',lineStyle:{color:T.axis,type:'dashed'},label:{color:T.muted,fontSize:10,formatter:`整体 ${fmt(B.tot,'gr')}`,position:'insideEndTop'},data:[{yAxis:B.tot}]}:undefined}]},brushCfg)};
  }
  // ---- 直角坐标系：柱 / 条 / 堆叠 / 折线 / 面积
  const horiz=type==='barh'||type==='stackh', isLine=type==='line'||type==='area', stacked=type==='stack'||type==='stackh'||type==='area';
  let series;
  if(side) series=[{name:'本期',color:T.s[0],vals:xs.map((_,a)=>cur.v[a][0])},{name:base,color:T.other,vals:xs.map((_,a)=>prev.v[a][0])}];
  else{
    const cols=c.s?seriesColors(c.s,ss,c,T):[T.s[0]];
    series=ss.map((sl,b)=>({name:c.s?sl:M.label,color:cols[b],vals:xs.map((_,a)=>delta?dlt(cur.v[a][b],prev.v[a][b]):cur.v[a][b])}));
  }
  const multi=series.length>1;
  const hlIdx=!multi&&hl?xs.findIndex(l=>String(l).toLowerCase()===hl):-1;
  const endLab=!mini&&multi&&series.length<=4&&type==='line';
  const colTot=xs.map((_,a)=>series.reduce((t,s)=>t+(Number.isFinite(s.vals[a])?Math.abs(s.vals[a]):0),0)), maxTot=Math.max(...colTot,0)||1;
  const segOk=(v,a)=>Number.isFinite(v)&&colTot[a]>0&&Math.abs(v)/colTot[a]>=0.05&&(show==='pct_x'||Math.abs(v)/maxTot>=0.035);   // 色块够大才标：占这根柱子 5% 以上，且不能太矮   // 堆叠时：色块占这根柱子 5% 以上才标数字
  const ov=!c.s&&res.ov&&res.ov.vals?res.ov:null, segPct=!!c.s&&stacked&&(Array.isArray(c.extras)&&c.extras.length?c.extras.includes('share'):c.overlay==='share')&&show==='value'&&!labOff;   // 叠加：无区分 → 竖柱 + 右轴 / 横条 + 右侧并列一栏；有区分 + 份额 → 色块上标份额
  const ovChg=!!ov&&(ov.kind==='gr'||ov.kind==='pp'), ovLink=!!ov&&(F(c.x).kind==='time'||(!!res.A.X.ord&&!ORDER_ONLY.has(c.x)));   // 变化类叠加按正负上色、画 0 线；分组有先后顺序才把叠加连成线
  const ovVals=ov?xs.map((_,a)=>{ const v=ov.vals[a]; return v==null||!Number.isFinite(v)?null:v; }):[];
  const lfs=mini?9:10, cfmt=p=>{ const v=Array.isArray(p.value)?p.value[1]:p.value; return v==null||!Number.isFinite(v)?'':fmt(v,kind,true); };
  const out=series.map((s,si)=>{
    const isHl=multi&&hl&&String(s.name).toLowerCase()===hl;
    const data=s.vals.map((v,a)=>{
      const item={value:Number.isFinite(v)?v:null};
      if(!multi&&!isLine){
        let colr=s.color; if(delta) colr=v>=0?T.pos:T.neg; else if(hlIdx>=0) colr=a===hlIdx?T.s[0]:T.hlmute;
        item.itemStyle={color:colr};
        if(horiz) item.label={position:'right'};
      }
      return item;
    });
    if(isLine) return {type:'line',name:s.name,data,stack:type==='area'?'t':undefined,
      areaStyle:type==='area'?{opacity:0.9,color:s.color}:undefined,symbol:type==='area'&&!labOn?'none':'circle',symbolSize:labOn&&NX>24?3:6,showSymbol:(type!=='area'&&NX<=24)||labOn,
      lineStyle:{width:type==='area'?1:(isHl?3.5:2),color:type==='area'?T.surface:s.color},itemStyle:{color:s.color,borderColor:T.surface,borderWidth:1.5},
      endLabel:endLab?{show:true,formatter:'{a}',color:T.ink2,fontSize:fs,distance:6}:undefined,emphasis:{focus:'series'},z:isHl?5:2,connectNulls:false,
      label:labOn?(type==='area'?{show:true,position:'inside',color:'#fff',fontSize:lfs,textShadowColor:'rgba(0,0,0,.4)',textShadowBlur:2,formatter:p=>{ const v=p.value; return Number.isFinite(v)&&colTot[p.dataIndex]>0&&Math.abs(v)/colTot[p.dataIndex]>=0.05?fmt(v,kind,true):''; }}:{show:true,position:'top',color:s.color,fontSize:lfs,formatter:cfmt}):{show:false},
      labelLayout:labOn?{hideOverlap:true}:undefined};
    return {type:'bar',name:s.name,data,stack:stacked?'t':undefined,barMaxWidth:horiz?22:36,barGap:'12%',barCategoryGap:'28%',
      itemStyle:{color:s.color,borderRadius:stacked?0:(delta?2:(horiz?[0,5,5,0]:[5,5,0,0])),borderColor:stacked?T.surface:undefined,borderWidth:stacked?1:0},
      label:labOff?{show:false}
        :(!multi&&(labOn||(!mini&&(horiz||NX<=16))))?{show:true,position:horiz?'right':'top',color:T.ink2,fontSize:labOn&&!horiz&&NX>16?lfs:fs,formatter:p=>fmt(p.value,kind,true)}
        :(labOn||segPct)&&stacked?{show:true,position:'inside',color:'#fff',fontSize:lfs,textShadowColor:'rgba(0,0,0,.4)',textShadowBlur:2,formatter:p=>{ const v=p.value; return segOk(v,p.dataIndex)?(segPct?fmt(Math.abs(v)/colTot[p.dataIndex],'pct',true):fmt(v,kind,true)):''; }}
        :labOn?{show:true,position:horiz?'right':'top',color:T.ink2,fontSize:lfs,formatter:cfmt}:{show:false},
      labelLayout:(labOn||segPct)&&multi?{hideOverlap:true}:undefined,
      emphasis:{focus:multi?'series':'none'}};
  });
  const isTimeX=!!(c.x&&F(c.x)&&F(c.x).kind==='time');
  let xsDisp=xs.slice(), forecastMeta=null;
  // 5.3.0：时间序列季节性预测（虚线叠加）+ 统计异动标红
  if(isLine&&isTimeX&&!stacked&&!multi&&!delta&&typeof computeTimeSeriesInsights==='function'&&(c.forecast>0||c.anomaly)){
    const ts=computeTimeSeriesInsights(xs,series[0].vals,{horizon:c.forecast||0,isPct:kind==='pct'});
    forecastMeta=ts;
    if(c.anomaly&&ts.anomalies.length&&out[0]){
      out[0].markPoint={
        symbolSize:34,
        label:{color:'#fff',fontSize:9,formatter:p=>p.data&&p.data._dir==='spike'?'▲':'▼'},
        data:ts.anomalies.map(an=>({
          name:`异动(${an.dir==='spike'?'激增':'骤降'} z=${an.z})`,
          coord:[an.index,an.value],
          _dir:an.dir,
          itemStyle:{color:an.dir==='spike'?T.pos:T.neg},
        })),
      };
    }
    if(c.forecast>0&&ts.forecast.length&&out[0]){
      const pad=Array(Math.max(0,xs.length-1)).fill(null);
      const lastV=series[0].vals[xs.length-1];
      const fData=[...pad,Number.isFinite(lastV)?lastV:null,...ts.forecast.map(f=>f.value)];
      xsDisp=[...xs,...ts.forecast.map(f=>f.label)];
      out[0].data=[...out[0].data,...Array(ts.forecast.length).fill({value:null})];
      out.push({
        type:'line',
        name:ts.mode==='seasonal'?'季节性趋势预测（参考）':'线性趋势预测（参考）',
        data:fData,
        symbol:'emptyCircle',symbolSize:5,showSymbol:true,connectNulls:false,
        lineStyle:{width:2,type:'dashed',color:T.s[1]},
        itemStyle:{color:T.s[1]},
        label:labOn?{show:true,position:'top',color:T.s[1],fontSize:lfs,formatter:cfmt}:{show:false},
      });
    }
  }
  // 5.3.0：自定义目标参考线（支持横/竖柱、折线、面积图）
  if(c.refLine&&Number.isFinite(c.refLine.value)&&out[0]){
    const rv=c.refLine.value;
    const rLab=(c.refLine.label?c.refLine.label+' ':'')+fmt(rv,kind,true);
    const refData=horiz?{xAxis:rv}:{yAxis:rv};
    out[0].markLine={
      silent:true,symbol:'none',
      lineStyle:{color:T.neg,type:'dashed',width:1.6},
      label:{show:true,color:T.neg,fontWeight:600,fontSize:10,position:'insideEndTop',formatter:rLab},
      data:[refData],
    };
  }
  const catAxis={type:'category',data:xsDisp,inverse:horiz,boundaryGap:!isLine,axisLine:{onZero:false,lineStyle:{color:T.axis}},axisTick:{show:false},
    axisLabel:{color:T.muted,fontSize:fs,interval:horiz?0:'auto',rotate:(!horiz&&!isLine&&xsDisp.length>8)?35:0,width:horiz?150:96,overflow:'truncate',hideOverlap:!horiz}};
  const valAxis={type:'value',axisLabel:{color:T.muted,fontSize:fs,formatter:axisFmt(kind)},splitLine:{lineStyle:{color:T.grid,type:'dashed'}},axisLine:{show:false},axisTick:{show:false},
    max:(stacked&&show==='pct_x')?1:null};
  const allEx=!c.s&&res.extras?res.extras:[], exNames=new Set(allEx.map(e=>e.label)), exVal=(e,a)=>{ const v=e.vals[a]; return v==null||!Number.isFinite(v)?null:v; };
  const tooltip=Object.assign({trigger:'axis',axisPointer:{type:isLine?'line':'shadow',lineStyle:{color:T.axis},shadowStyle:{color:'rgba(128,128,128,.08)'}},
    formatter:ps=>{ const arr=Array.isArray(ps)?ps:[ps]; if(!arr.length) return ''; const a=arr[0].dataIndex;
      let h=`<div class="tt-h">${esc(xs[a])}</div>`;
      const list=stacked?arr.slice().reverse():arr;
      let shown=0;
      for(const p of list){ if(exNames.has(p.seriesName)) continue; const b=side?0:(c.s?p.seriesIndex:0); const v=p.value; if(v==null) continue;
        h+=row(p.color,fmt(v,kind,true),side?p.seriesName:(c.s?p.seriesName:M.label),side?'':sub(a,b)); shown++; }
      if(!shown&&allEx.length) series.forEach(s0=>{ if(Number.isFinite(s0.vals[a])) h+=row(s0.color,fmt(s0.vals[a],kind,true),side?s0.name:M.label,side?'':sub(a,0)); });   // 鼠标在右侧 / 下方的指标栏上：主指标也写出来
      allEx.forEach(e=>{ const v=exVal(e,a); if(v!=null) h+=row(e.chg?(v>=0?T.pos:T.neg):T.s[1],fmt(v,e.kind,true)+(e.lab&&e.lab[a]?'  '+String(e.lab[a]).replace(/^\S+\s+/,'').replace(/\{hl\|([^}]*)\}/g,'$1'):''),e.label,e.tip&&e.tip[a]?e.tip[a]:''); });
      return h; }},ttBase);
  /* 3.5.0 指标并列图：旁边再看 2 个以上，每个指标一栏、各有刻度，不加第三根坐标轴。分组是月份 → 上下排、共用月份轴；其余 → 横条 + 右侧逐行对齐的栏 */
  if(allEx.length>=2){
    const k=allEx.length, sign=v=>v>=0?T.pos:T.neg, exLab=!labOff&&(labOn||(mini?NX<=12:NX<=30)), col=j=>T.s[(j+1)%8];
    const showName={value:M.label,pct_total:M.label+'份额',pct_x:'份额（每项内）',pct_s:'占比'}[show]||M.label;
    const mainName=side?`${showName}（本期 / ${base}）`:delta?`${showName}${show==='value'?'增长率':'变化'}`:showName;
    const ttl=(text,o)=>Object.assign({text,top:0,textStyle:{fontSize:mini?10:12,fontWeight:600,color:T.ink}},o);
    const exLabel=e=>exLab?{show:true,color:T.ink2,fontSize:mini?8:9,formatter:p=>p.value==null?'':(e.lab&&e.lab[p.dataIndex]!=null?e.lab[p.dataIndex]:fmt(p.value,e.kind,true)),rich:primRich(T,mini?8:9)}:{show:false};
    const narrow=typeof innerWidth==='number'&&innerWidth<600;   // 3.6.0：手机宽度下右侧多栏太窄，改成上下排
    if(horiz&&!narrow){
      const pw=k===2?19:k===3?15:12, gap=2.5, top=26;
      valAxis.axisLabel.showMaxLabel=false;   // 主栏最右的刻度数字贴着右侧第一栏，去掉
      const grid=[{left:8,right:(k*(pw+gap))+'%',top,bottom:6,containLabel:true}], xA=[Object.assign(valAxis,{splitNumber:3},delta?{}:{boundaryGap:[0,'16%']})], yA=[catAxis], titles=[ttl(mainName,{left:8})], ser=out.slice();
      allEx.forEach((e,j)=>{ const L=100-(k-j)*(pw+gap)+gap, gi=j+1;
        grid.push({left:L+'%',width:pw+'%',top,bottom:6,containLabel:true});
        xA.push({type:'value',gridIndex:gi,splitNumber:2,boundaryGap:e.chg?['22%','22%']:[0,'24%'],axisLabel:{show:!exLab,color:T.muted,fontSize:mini?8:9,formatter:axisFmt(e.kind),hideOverlap:true,showMinLabel:false},splitLine:{lineStyle:{color:T.grid}},axisLine:{show:false},axisTick:{show:false}});   // 每根条已标数字时不再显示刻度数字，避免相邻两栏的刻度挤在一起
        yA.push(Object.assign({},catAxis,{gridIndex:gi,axisLabel:{show:false},axisLine:{show:e.chg,onZero:true,lineStyle:{color:T.axis}}}));
        titles.push(ttl(e.label,{left:L+'%'}));
        ser.push({type:'bar',name:e.label,xAxisIndex:gi,yAxisIndex:gi,barMaxWidth:e.chg?14:10,z:3,emphasis:{focus:'none'},itemStyle:{color:e.chg?T.ink2:col(j),borderRadius:2},
          data:xs.map((_,a)=>{ const v=exVal(e,a); return v==null?{value:null}:{value:v,itemStyle:{color:e.chg?sign(v):col(j)},label:{position:v>=0?'right':'left'}}; }),label:exLabel(e)}); });
      return {type,horiz,NX,multiMetric:k,option:{textStyle,tooltip,title:titles,axisPointer:{link:[{yAxisIndex:'all'}]},grid,xAxis:xA,yAxis:yA,series:ser}};
    }
    const LM=mini?46:60, avail=82, mainH=k===2?44:k===3?38:32, gp=5, exH=(avail-mainH-k*gp)/k;
    const cat=horiz?Object.assign({},catAxis,{inverse:false,axisLabel:Object.assign({},catAxis.axisLabel,{interval:0,rotate:NX>5?40:0,width:70,hideOverlap:true})}):catAxis;   // 横条图在窄屏改成上下排时，类目轴放到下面
    if(horiz) out.forEach(sr=>{ if(sr.label) sr.label=Object.assign({},sr.label,{position:'top'}); (sr.data||[]).forEach(d=>{ if(d&&d.label) d.label=Object.assign({},d.label,{position:'top'}); }); });
    const grid=[{left:LM,right:16,top:'6%',height:mainH+'%'}], xA=[Object.assign({},cat,{axisLabel:{show:false}})], yA=[Object.assign(valAxis,{splitNumber:3})], titles=[ttl(mainName,{left:8})], ser=out.slice();
    allEx.forEach((e,j)=>{ const t=6+mainH+gp+j*(exH+gp), gi=j+1, last=j===k-1;
      grid.push({left:LM,right:16,top:t+'%',height:exH+'%'});
      xA.push(Object.assign({},cat,{gridIndex:gi},last?{}:{axisLabel:{show:false}}));
      yA.push({type:'value',gridIndex:gi,splitNumber:2,scale:!e.chg&&e.kind!=='pct',axisLabel:{color:T.muted,fontSize:mini?8:9,formatter:axisFmt(e.kind)},splitLine:{lineStyle:{color:T.grid}},axisLine:{show:false},axisTick:{show:false}});
      titles.push(ttl(e.label,{left:8,top:(t-gp+0.8)+'%'}));
      ser.push(e.chg?{type:'bar',name:e.label,xAxisIndex:gi,yAxisIndex:gi,barMaxWidth:18,emphasis:{focus:'none'},itemStyle:{color:T.ink2,borderRadius:2},
          data:xs.map((_,a)=>{ const v=exVal(e,a); return v==null?{value:null}:{value:v,itemStyle:{color:sign(v)},label:{position:v>=0?'top':'bottom'}}; }),label:Object.assign(exLabel(e),{show:exLab&&NX<=16})}
        :{type:'line',name:e.label,xAxisIndex:gi,yAxisIndex:gi,data:xs.map((_,a)=>exVal(e,a)),symbol:'circle',symbolSize:mini?3:5,showSymbol:NX<=24,connectNulls:false,lineStyle:{width:2,color:col(j)},itemStyle:{color:col(j)},label:Object.assign(exLabel(e),{show:exLab&&NX<=16,position:'top'})}); });
    return {type,horiz:false,NX,tall:Math.round((mini?170:240)+k*(mini?80:110)+60),multiMetric:k,option:{textStyle,tooltip,title:titles,axisPointer:{link:[{xAxisIndex:'all'}]},grid,xAxis:xA,yAxis:yA,series:ser}};
  }
  // 叠加：竖柱 → 右轴（有顺序的分组连成线，没顺序的只画圆点）；横条 → 右侧并列一栏，和左边逐行对齐。看板小卡片不显示数字时，叠加的点 / 条照样画出来
  const ovLine=ov&&!horiz, ovPanel=ov&&horiz, ovLab=labOn||(mini?NX<=8:NX<=16);
  const signColor=v=>v>=0?T.pos:T.neg;
  if(ovLine) out.push({type:'line',name:ov.label,yAxisIndex:1,
    data:ovVals.map(v=>v==null?{value:null}:{value:v,itemStyle:ovChg?{color:signColor(v)}:undefined,label:ovChg?{color:signColor(v)}:undefined}),
    symbol:'circle',symbolSize:ovLink?(mini?4:6):(mini?6:9),showSymbol:true,z:4,connectNulls:false,
    lineStyle:ovLink?{width:2,color:T.s[1],type:isLine?'dashed':'solid'}:{width:0,opacity:0},emphasis:ovLink?undefined:{lineStyle:{width:0,opacity:0}},
    itemStyle:{color:ovChg?T.ink2:T.s[1],borderColor:T.surface,borderWidth:1.5},   // 变化类：点按正负上色，图例用中性色
    label:labOff?{show:false}:{show:ovLab,position:'top',color:T.s[1],fontSize:lfs,formatter:p=>p.value==null?'':(ov.lab&&ov.lab[p.dataIndex]!=null?ov.lab[p.dataIndex]:fmt(p.value,ov.kind,true)),rich:primRich(T,lfs)},labelLayout:{hideOverlap:true},
    markLine:ovChg?{silent:true,symbol:'none',lineStyle:{color:T.axis,type:'dashed',width:1},label:{show:false},data:[{yAxis:0}]}:undefined});
  if(ovPanel) out.push({type:'bar',name:ov.label,xAxisIndex:1,yAxisIndex:1,barMaxWidth:ovChg?14:8,z:3,
    data:ovVals.map((v,a)=>v==null?{value:null}:{value:v,itemStyle:{color:ovChg?signColor(v):T.s[1],opacity:ov.small&&ov.small[a]?.35:1},label:{position:v>=0?'right':'left'}}),
    itemStyle:{color:ovChg?T.ink2:T.s[1],borderRadius:2},emphasis:{focus:'none'},
    label:labOff?{show:false}:{show:labOn||(mini?NX<=15:NX<=40),color:T.ink2,fontSize:lfs,formatter:p=>p.value==null?'':(ov.lab&&ov.lab[p.dataIndex]!=null?ov.lab[p.dataIndex]:fmt(p.value,ov.kind,true)),rich:primRich(T,lfs)}});
  // 竖柱 + 右轴：柱子压在下半部分，叠加浮在上半部分，两组数字不重叠
  const ovs=ovVals.filter(v=>v!=null), oMin=ovs.length?Math.min(...ovs):0, oMax=ovs.length?Math.max(...ovs):1;
  if(ovLine&&!isLine){ valAxis.max=v=>v.max>0?v.max*2.05:v.max; valAxis.axisLabel.showMaxLabel=false; }
  const valAxis2=ovLine?{type:'value',position:'right',min:v=>{ const lo=Math.min(oMin,0), hi=oMax>lo?oMax:lo+1; return lo-(hi-lo)*1.3; },max:v=>oMax>Math.min(oMin,0)?oMax+(oMax-Math.min(oMin,0))*0.12:oMax+1,
    axisLabel:{color:T.s[1],fontSize:fs,formatter:v=>v<Math.min(oMin,0)-1e-9?'':axisFmt(ov.kind)(v)},splitLine:{show:false},axisLine:{show:false},axisTick:{show:false}}:null;
  const legendOn=multi||!!ov||(forecastMeta&&c.forecast>0), top=legendOn?34:14;
  const legend=legendOn?{type:'scroll',top:0,left:0,itemWidth:14,itemHeight:8,itemGap:14,textStyle:{color:T.ink2,fontSize:fs},pageTextStyle:{color:T.muted},pageIconColor:T.ink2,pageIconInactiveColor:T.axis}:undefined;
  const useZoom=!mini&&!horiz&&(c.zoom||(isTimeX&&xsDisp.length>=18));
  const dataZoom=useZoom?[{type:'inside',xAxisIndex:0},{type:'slider',xAxisIndex:0,height:18,bottom:4,borderColor:T.grid,fillerColor:'rgba(1,90,170,.12)',handleSize:'70%',textStyle:{color:T.muted,fontSize:10}}]:undefined;
  if(ovPanel){
    if(!delta) valAxis.boundaryGap=[0,'14%'];   // 给条形末端的数字留位置，不挤进右侧一栏
    const panelX={type:'value',gridIndex:1,splitNumber:3,axisLabel:{color:T.muted,fontSize:fs,formatter:axisFmt(ov.kind),hideOverlap:true},splitLine:{lineStyle:{color:T.grid}},axisLine:{show:false},axisTick:{show:false},boundaryGap:ovChg?['14%','14%']:[0,'18%']};
    const panelY=Object.assign({},catAxis,{gridIndex:1,axisLabel:{show:false},axisLine:{show:ovChg,onZero:true,lineStyle:{color:T.axis}}});
    return {type,horiz,NX,option:{textStyle,tooltip,legend,axisPointer:{link:[{yAxisIndex:'all'}]},
      grid:[{left:8,right:'37%',top,bottom:6,containLabel:true},{left:'70%',right:mini?30:46,top,bottom:6,containLabel:true}],
      xAxis:[valAxis,panelX],yAxis:[catAxis,panelY],series:out}};
  }
  return {type,horiz,NX,forecastMeta,option:{animation:true,animationDuration:200,animationDurationUpdate:160,animationEasing:'cubicOut',animationThreshold:1000,hoverLayerThreshold:2000,textStyle,tooltip,legend,dataZoom,
    grid:{left:8,right:endLab?84:(horiz?48:20),top,bottom:useZoom?32:6,containLabel:true},
    xAxis:horiz?valAxis:catAxis,yAxis:horiz?catAxis:(valAxis2?[valAxis,valAxis2]:valAxis),series:out}};
}
