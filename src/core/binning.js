/* src/binning.js */
/* 数值分段：与原始筛选精度独立；新分段左闭右开，最后一段含上限。旧边界数组保持旧语义。 */
(function(root){
'use strict';
const DIMENSIONS=new Set(['HEIGHT','WIDTH','DEPTH']);
const clean=v=>+Number(v).toFixed(8);
function precision(key,v){return DIMENSIONS.has(key)&&Number.isFinite(v)?Math.round((v+Number.EPSILON)*10)/10:v;}
function normalize(b,key){
 if(b==='raw'||b==='auto')return b;
 const num=v=>{if(v==null||String(v).trim()===''||!Number.isFinite(+v))throw new Error('分段边界必须是有效数字');const n=+v;if(DIMENSIONS.has(key)&&Math.abs(n*10-Math.round(n*10))>1e-7)throw new Error('尺寸分段最多一位小数（0.1 cm）');return clean(n);};
 if(Array.isArray(b)){if(!b.length)throw new Error('至少填写一个分段边界');return [...new Set(b.map(num))].sort((a,c)=>a-c);}
 if(!b||typeof b!=='object')throw new Error('分段设置不正确');
 if(b.mode==='equal'){
  const start=num(b.start),end=num(b.end),width=num(b.width);
  if(!(end>start)||!(width>0))throw new Error('终点必须大于起点，间隔必须大于 0');
  const count=Math.ceil(clean((end-start)/width));if(count>500)throw new Error('分段不能超过 500 个，请增大间隔');
  return {mode:'equal',start,end,width};
 }
 if(b.mode!=='custom'||!Array.isArray(b.ranges)||!b.ranges.length||b.ranges.length>500)throw new Error('请填写 1–500 个自定义区间');
 const ranges=b.ranges.map(r=>({name:String(r.name||'').trim(),min:num(r.min),max:num(r.max)})).sort((a,c)=>a.min-c.min);
 for(let i=0;i<ranges.length;i++){const r=ranges[i];if(!(r.max>r.min))throw new Error('区间上限必须大于下限');if(i&&r.min<ranges[i-1].max)throw new Error('自定义区间不能重叠');}
 const names=ranges.map(r=>r.name).filter(Boolean);if(new Set(names).size!==names.length)throw new Error('区间名称不能重复');
 return {mode:'custom',ranges};
}
function intervals(b,key){
 const v=normalize(b,key);if(typeof v!=='object'||Array.isArray(v))return null;
 if(v.mode==='custom')return v.ranges;
 const ranges=[];for(let i=0;i<500;i++){const min=clean(v.start+i*v.width);if(min>=v.end)break;ranges.push({name:'',min,max:Math.min(v.end,clean(v.start+(i+1)*v.width))});}return ranges;
}
function labels(ranges,fmt=String){return ranges.map((r,i)=>{const closed=i===ranges.length-1||ranges[i+1].min>r.max;return (r.name?r.name+' · ':'')+fmt(r.min)+' ≤ 值 '+(closed?'≤':'<')+' '+fmt(r.max);});}
function code(value,ranges,key){const v=precision(key,value);if(!Number.isFinite(v))return ranges.length+1;let lo=0,hi=ranges.length;while(lo<hi){const mid=(lo+hi)>>1;if(ranges[mid].min<=v)lo=mid+1;else hi=mid;}const i=lo-1;if(i<0)return ranges.length;const r=ranges[i],closed=i===ranges.length-1||ranges[i+1].min>r.max;return v<r.max||closed&&v===r.max?i:ranges.length;}
const api={normalize,intervals,labels,code,precision,isDimension:key=>DIMENSIONS.has(key)};root.AnyDBinning=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
