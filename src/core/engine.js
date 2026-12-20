/* src/engine.js */
/* 多维看板 v4 · 计算引擎（源自 v3，增：区间筛选、环比、分类规则引擎、型号榜） */
'use strict';
/* ============================== 工具 ============================== */
const $=(s,r=document)=>r.querySelector(s);
const OTHER='其余合计', EMPTY='(空)';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf0=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
/* 让出主线程：页面在前台时等 20ms 让「处理中」提示画出来；在后台时浏览器会把定时器放慢到 1 秒甚至 1 分钟，改用消息通道，不受影响 */
const tick=(()=>{let ch=null;const q=[];return ()=>new Promise(r=>{if(typeof document==='undefined'||!document.hidden||typeof MessageChannel==='undefined')return setTimeout(r,20);if(!ch){ch=new MessageChannel();ch.port1.onmessage=()=>{const f=q.shift();if(f)f();};}q.push(r);ch.port2.postMessage(0);});})();
const clone=o=>JSON.parse(JSON.stringify(o));
const trimNum=(v,d)=>String(+(+v).toFixed(d));
function compact(v){
  if(!Number.isFinite(v)) return '–';
  const a=Math.abs(v);
  if(a>=1e9) return trimNum(v/1e9,2)+'B';
  if(a>=1e6) return trimNum(v/1e6,a>=1e8?0:a>=1e7?1:2)+'M';
  if(a>=1e3) return trimNum(v/1e3,a>=1e5?0:1)+'K';
  return trimNum(v,a<10?2:a<100?1:0);
}
let UNIT='auto';   // 金额单位：auto（€ 原值/缩写）| M（百万欧元，对齐 hitlist 的 M€）
/* 3.10.1：首位度（1 位小数）的差值用显示出来的两个数相减，不用原始数（否则 1.2 / 1.4 / −0.1 这类对不上） */
const d1=(a,b)=>+(+a.toFixed(1)-+b.toFixed(1)).toFixed(1);   // 和显示用同一种舍入（toFixed，1 位小数）
function fmt(v,k,short){
  if(v==null||!Number.isFinite(v)) return '–';
  switch(k){
    case 'pct': return (v*100).toFixed(1)+'%';
    case 'pp': return (v>=0?'+':'')+(v*100).toFixed(1)+'pp';
    case 'gr': return (v>=0?'+':'')+(v*100).toFixed(1)+'%';
    case 'eur': return UNIT==='M'?(v/1e6).toFixed(2)+' M€':'€'+(short?compact(v):nf0.format(v));
    case 'eur0': return '€'+nf0.format(v);
    case 'num1': return Math.abs(v)>=1000?nf0.format(v):Math.abs(v)>=100?v.toFixed(0):v.toFixed(1);
    case 'cm': return v.toFixed(1);
    case 'x1': return v.toFixed(1);   /* 3.9.0：首位度等倍数，1 位小数 */
    case 'dx1': return (v>=0?'+':'')+v.toFixed(1);
    default: return short?compact(v):nf0.format(v);
  }
}
function axisFmt(k){
  return v=>{
    if(k==='pct') return trimNum(v*100,1)+'%';
    if(k==='pp') return (v>0?'+':'')+trimNum(v*100,1)+'pp';
    if(k==='gr') return (v>0?'+':'')+trimNum(v*100,0)+'%';
    if(k==='eur'&&UNIT==='M') return trimNum(v/1e6,2)+'M€';
    if(k==='eur'||k==='eur0') return '€'+compact(v);
    if(k==='x1') return trimNum(v,1);
    return compact(v);
  };
}
const TAIL=new Set(['N.A.','NA','N/A','UNKNOWN','NOT APPLICABLE',EMPTY,'#DIV/0!',OTHER]);
function numKey(s){
  s=String(s);const m=s.match(/-?\d+(?:\.\d+)?/);if(!m) return null;
  let v=parseFloat(m[0]);const pre=s.slice(0,m.index);
  if(/[<≤]/.test(pre)) v-=0.001; if(/[>≥]/.test(pre)) v+=0.001; return v;
}
function natCmp(a,b){
  const ta=TAIL.has(a),tb=TAIL.has(b); if(ta!==tb) return ta?1:-1;
  const na=numKey(a),nb=numKey(b);
  if(na!==null&&nb!==null&&na!==nb) return na-nb;
  if(na!==null&&nb===null) return -1; if(nb!==null&&na===null) return 1;
  return String(a).localeCompare(String(b),'zh-CN',{numeric:true});
}
function pnum(s){
  if(typeof s==='number') return s;
  if(s==null) return NaN; s=String(s).trim(); if(!s) return NaN;
  s=s.replace(/[,\s€%]/g,''); if(!s||s==='-') return NaN;
  const v=+s; return Number.isFinite(v)?v:NaN;
}
const A_=ym=>Math.floor(ym/100)*12+ym%100-1;
const ymOfA=a=>Math.floor(a/12)*100+a%12+1;
const ymText=ym=>`${Math.floor(ym/100)}-${String(ym%100).padStart(2,'0')}`;
/* 月份识别：202501 / 2025-01 / 2025/1/1 / 2025年1月 / 1/1/2025 / Jan-2025 / 2025 Jan / Excel 日期序号（45658）都能认 */
const MON3={JAN:1,FEB:2,MAR:3,APR:4,MAY:5,JUN:6,JUL:7,AUG:8,SEP:9,OCT:10,NOV:11,DEC:12,ENE:1,ABR:4,AGO:8,DIC:12,GEN:1,MAG:5,GIU:6,LUG:7,SET:9,OTT:10,JANV:1,FEV:2,AVR:4,MAI:5,JUIN:6,JUIL:7,AOU:8};
function parseYM(v){
  const ok=(y,m)=>(y>1990&&y<2100&&m>=1&&m<=12)?y*100+m:0;
  const serial=n=>{ const d=new Date(Date.UTC(1899,11,30)+Math.round(n)*86400000); return ok(d.getUTCFullYear(),d.getUTCMonth()+1); };
  if(v==null) return 0;
  if(typeof v==='number'){ if(Number.isInteger(v)&&v>=199001&&v<=210012) return ok(Math.floor(v/100),v%100); if(Number.isInteger(v)&&v>=19900101&&v<=21001231) return ok(Math.floor(v/10000),Math.floor(v/100)%100); if(v>20000&&v<80000) return serial(v); return 0; }
  const s=String(v).trim(); if(!s) return 0;
  let m;
  if((m=s.match(/^(\d{4})(\d{2})(\d{2})?$/))) return ok(+m[1],+m[2]);                                   // 202501 / 20250101
  if((m=s.match(/^(\d{4})\s*[-\/.年]\s*(\d{1,2})(?!\d)/))) return ok(+m[1],+m[2]);                         // 2025-01 / 2025/1/1 / 2025年1月
  if((m=s.match(/^(\d{1,2})\s*[-\/.]\s*(\d{1,2})\s*[-\/.]\s*(\d{2,4})(?!\d)/))){                          // 1/1/2025、1/31/25、31/1/2025
    let a=+m[1], b=+m[2], y=+m[3]; if(y<100) y+=2000;
    const mon=a>12?b:b>12?a:b===1?a:a===1?b:a; return ok(y,mon); }   // 大于 12 的一定是「日」；月度数据一般是每月 1 日
  if((m=s.match(/^(\d{1,2})\s*[-\/.]\s*(\d{4})$/))) return ok(+m[2],+m[1]);                                 // 01/2025
  const U=s.toUpperCase();
  if((m=U.match(/^([A-ZÉÛ]{3,})[\s\-\/.,']*(\d{2,4})$/))){ const k=MON3[m[1].slice(0,4)]||MON3[m[1].slice(0,3)]; let y=+m[2]; if(y<100) y+=2000; if(k) return ok(y,k); }   // Jan-2025 / Jan 25
  if((m=U.match(/^(\d{4})[\s\-\/.]*([A-ZÉÛ]{3,})/))){ const k=MON3[m[2].slice(0,4)]||MON3[m[2].slice(0,3)]; if(k) return ok(+m[1],k); }  // 2025 Jan
  if(/^\d{5}(\.\d+)?$/.test(s)) return serial(+s);                                                          // Excel 日期序号
  const d=s.replace(/\D/g,''); return d.length>=6?ok(+d.slice(0,4),+d.slice(4,6)):0;                       // 兜底：前 6 位数字
}
const MONTHS_EN=['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'];
const MONTHS_ES=['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
function parseFirst(s){
  s=String(s||'').toUpperCase().trim(); if(!s||TAIL.has(s)) return NaN;
  const y=s.match(/(19|20)\d{2}/); if(!y) return NaN; const year=+y[0];
  let m=MONTHS_EN.findIndex(n=>s.includes(n)); if(m<0) m=MONTHS_ES.findIndex(n=>s.includes(n));
  if(m<0){ const ym=parseYM(s); if(ym) return A_(ym); m=0; }
  return year*12+m;
}
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

/* ============================== 字段定义 ============================== */
const canon=h=>String(h==null?'':h).replace(/^﻿/,'').toUpperCase().replace(/[\s._\-]/g,'');
const PRICE_BREAKS=[100,200,300,400,500,600,700,800,900,1000,1200,1400,1600,2000,2500];
const GROUP_ORDER=['市场与主体','品类与结构','尺寸与容积','价格','能效与功能','外观','时间','分销与其他','其他字段'];
const D=(k,l,sl,g,t,a,o)=>Object.assign({k,l,sl,g,t,a},o||{});
const DEFS=[
  D('COUNTRY','国家','国家','市场与主体','cat',['国家','COUNTRY']),
  D('MONTH','月份','月份','时间','month',['MONTH','月份','PERIOD']),
  D('GROUP','集团（原始）','集团原始','市场与主体','cat',['GROUP','集团','Group']),
  D('BRAND','品牌','品牌','市场与主体','cat',['BRAND','品牌','Item']),   // 4.0.0：法 / 意原表的品牌列叫 Item
  D('MODEL','型号','型号','市场与主体','cat',['MODEL','型号']),
  // 分类1/分类2 不再进字段列表：分类改由规则引擎按 5 个原始字段现算（SEG/SEGG），导入的分类1 只用于对账
  D('CAT1','分类1（导入）','分类1','品类与结构','cat',['分类1'],{hide:1}),
  D('CAT2','分类2（导入）','分类2','品类与结构','cat',['分类2'],{hide:1}),
  D('FB','F/B','F/B','品类与结构','cat',['F/B','FB']),
  D('CONSTR','安装构造','安装构造','品类与结构','cat',['CONSTR.2','CONSTR','CONSTRUCTION','CONSTR.2 APPL.']),
  D('DOORS','门数','门数','品类与结构','cat',['NO. OF DOORS'],{ord:1}),
  D('DRAWERS','抽屉数','抽屉数','品类与结构','cat',['NO. OF DRAWER D','NO. OF DRAWERS'],{ord:1}),
  D('FREEZPOS','冷冻室位置','冷冻室位置','品类与结构','cat',['FREEZ. POSITION','FREEZER POSITION']),
  D('VOL','总容积段','总容积段','尺寸与容积','num',['NET LTRS. TOTAL','NET LTRS TOTAL'],{bins:[150,200,250,300,350,400,450,500,550,600]}),
  D('VOLFRIG','冷藏容积段','冷藏容积段','尺寸与容积','num',['NETFRIG. LTRS.','NET FRIG. LTRS.'],{bins:[100,150,200,250,300,350,400]}),
  D('VOLFRZ','冷冻容积段','冷冻容积段','尺寸与容积','num',['NETFREEZER LTR.','NET FREEZER LTR.'],{bins:[1,50,75,100,125,150,200,250]}),
  D('HEIGHT','高度段','高度段','尺寸与容积','num',['HEIGHT IN CM'],{bins:[85,100,150,170,180,190,200]}),
  D('WIDTH','宽度','宽度','尺寸与容积','num',['WIDTH IN CM'],{bins:'raw'}),
  D('DEPTH','深度段','深度段','尺寸与容积','num',['DEPTH IN CM'],{bins:[55,60,65,70,75]}),
  D('PRICE','单价段','单价段','价格','num',['PRICE EUR/UN.','PRICE EUR/UN','PRICE EUR','PRICE EURO'],{bins:PRICE_BREAKS}),
  D('PBAND','价位段（原始）','价位段','价格','cat',['价位段'],{ord:1}),
  D('ASP','ASP 段','ASP 段','价格','num',['ASP'],{bins:PRICE_BREAKS}),
  D('PI','价格指数段','价格指数段','价格','num',['PRICE INDEX%'],{bins:[60,80,90,100,110,120,150,200]}),
  D('EEC','能效等级','能效等级','能效与功能','cat',['21EN.EFF.CLASS','EN.EFF.CLASS'],{ord:1}),
  D('KWH','年耗电段','年耗电段','能效与功能','num',['21 EN.CONS.YEAR','EN.CONS.YEAR'],{bins:[100,150,200,250,300,400]}),
  D('NOFROST','无霜','无霜','能效与功能','cat',['NOFROST SYSTEM','NO FROST SYSTEM']),
  D('STARS','冷冻星级','冷冻星级','能效与功能','cat',['FREEZER STARS'],{ord:1}),
  D('NOISECLS','噪音等级','噪音等级','能效与功能','cat',['21 NOISE LEVEL CLASS','NOISE LEVEL CLASS','21 NOISE LCL'],{ord:1}),
  D('NOISEDB','噪音段','噪音段','能效与功能','num',['NOISE LEVEL DB'],{bins:[35,37,39,41,43]}),
  D('INVERTER','变频电机','变频','能效与功能','cat',['INVERTER MOTOR']),
  D('ZERO','0° 保鲜','0°保鲜','能效与功能','cat',['0° COOLING','0 COOLING','0º COOLING','0°/CHILLER ZONE']),
  D('DISPLAY','显示屏','显示屏','能效与功能','cat',['DISPLAY','APPL. DISPLAY']),
  D('ICE','自动制冰','自动制冰','能效与功能','cat',['ICE-CUBE DISPEN','ICE-CUBE DISPENSER']),
  D('WATER','饮水机','饮水机','能效与功能','cat',['WATER DISPENSER']),
  D('DID','门中门','门中门','能效与功能','cat',['DOOR INSIDE DOO','DOOR INSIDE DOOR','DOOR IN DOOR']),
  D('SMART','智能互联','智能互联','能效与功能','cat',['SMART CONNECT']),
  D('MOUNT','嵌入式安装方式','安装方式','能效与功能','cat',['MOUNTING SYSTEM']),
  D('FRONT','前面板装饰','面板装饰','外观','cat',['FRONT DECORAT.','FRONT DECORATION']),
  D('MATERIAL','门体材质','材质','外观','cat',['MATERIAL','Material +','MATERIAL MDA']),
  D('COLOR','颜色','颜色','外观','cat',['COLOR','COLOUR','Color +','COLOR MDA']),
  D('FIRST','首次活跃月','首次活跃月','时间','cat',['FIRSTACTIVITYMONTHLY','FIRST ACTIVITY MONTHLY','FirstActivity']),
  D('UNITS','销量','销量','指标','num',['SALES UNITS'],{mo:1}),
  D('UNITSPCT','原始销量份额%','原始销量份额','指标','num',['SALES UNITS%'],{mo:1}),
  D('EUR','销售额','销售额','指标','num',['SALES EUR'],{mo:1}),
  D('EURPCT','原始销额份额%','原始销额份额','指标','num',['SALES VALUE%'],{mo:1}),
  D('DUNW','D.UNW 段','D.UNW','分销与其他','num',['D.UNW. SALES'],{bins:'auto'}),
  D('DWGT','D.WGT 段','D.WGT','分销与其他','num',['D.WGT. SALES','D.WGT. TOTAL'],{bins:'auto'}),
  D('TOS','TOS VAL 段','TOS VAL','分销与其他','num',['TOS VAL','TOS'],{bins:'auto'}),
];
const ALIAS=new Map(); DEFS.forEach(d=>d.a.forEach(a=>ALIAS.set(canon(a),d)));
const DERIVED={
  T_Y:{l:'年',sl:'年',g:'时间',kind:'time'},
  T_H:{l:'半年',sl:'半年',g:'时间',kind:'time'},
  T_Q:{l:'季度',sl:'季度',g:'时间',kind:'time'},
  T_M:{l:'月',sl:'月',g:'时间',kind:'time'},
  T_MOY:{l:'月份（1–12）',sl:'月份',g:'时间',kind:'time'},
  LAUNCHY:{l:'上市年份',sl:'上市年份',g:'时间',kind:'cat',ord:1},
  AGE:{l:'上市月龄段',sl:'上市月龄段',g:'时间',kind:'num',bins:[3,6,12,24,36,60]},
  FRZR:{l:'冷冻占比段',sl:'冷冻占比段',g:'尺寸与容积',kind:'num',pct:1,bins:[0.01,0.2,0.3,0.4,0.5]},
  PL:{l:'每升价格段',sl:'每升价格段',g:'价格',kind:'num',bins:[1,1.5,2,2.5,3,4,5]},
  GROUPF:{l:'集团',sl:'集团',g:'市场与主体',kind:'cat'},
  PB:{l:'价位段',sl:'价位段',g:'价格',kind:'cat',ord:true},   // 4.0.0：按口径里的价位段分档（ASP = 销售额 ÷ 销量）
  SEG:{l:'分类',sl:'分类',g:'品类与结构',kind:'cat',ord:1},
  SEGG:{l:'分类大类',sl:'大类',g:'品类与结构',kind:'cat',ord:1},
};
// 字段说明（悬停 ⓘ 显示）
const FIELD_DESC={
  SEG:'按「分类口径」规则，用 门数 / 高度 / 宽度 / 冷冻位置 / F-B 逐条判断得出，不依赖导入表里的分类1',
  SEGG:'分类的上一级（单门 / TM / BM / 多门 / SBS），在分类规则里可改',
  COUNTRY:'数据所属国家；顶部「市场」可切换整体范围',
  GROUP:'导入表里的集团原值，可能有空值；一般用「集团」即可', GROUPF:'按口径里的集团对照（品牌 → 集团）算，表里没有的品牌归「其余」；口径 → 集团 可以改',PB:'按口径里的价位段分档：下限 < ASP ≤ 上限，ASP = 销售额 ÷ 销量；口径 → 价位段 可以改',
  MODEL:'型号（SKU）', FB:'FS = 独立式，BI = 嵌入式',
  FREEZPOS:'冷冻室位置：TOP 上冷冻 / BOTTOM 下冷冻 / LEFT·RIGHT 侧冷冻',
  PRICE:'标价，可现场改分段边界', PBAND:'导入表里的价位段（hitlist 16 档，按 ASP 划分）', ASP:'行级均价 = 销售额 ÷ 销量',
  PI:'价格指数：>100 表示比市场均价贵', PL:'每升价格 = 单价 ÷ 总容积，用来跨容积比价',
  AGE:'当月距该型号首次上市的月数', LAUNCHY:'型号首次上市的年份', FRZR:'冷冻容积 ÷ 总容积',
  EEC:'欧盟能效等级 A–G', T_MOY:'只看 1–12 月，跨年叠加，用来看季节性',
};

/* ============================== 数据集 ============================== */
let DS=null, FIELDS=new Map();
const CACHE=new Map(), RANKS=new Map();
const col=k=>DS.cols[k]||DS.dcols[k];
const F=k=>FIELDS.get(k);

function decodeBuf(buf){
  const u8=new Uint8Array(buf);
  if(u8[0]===0xEF&&u8[1]===0xBB&&u8[2]===0xBF) return new TextDecoder('utf-8').decode(u8.subarray(3));
  if(u8[0]===0xFF&&u8[1]===0xFE) return new TextDecoder('utf-16le').decode(u8.subarray(2));
  try{ return new TextDecoder('utf-8',{fatal:true}).decode(u8); }
  catch(e){ return new TextDecoder('gb18030').decode(u8); }
}
function parseCSV(text){
  const nl=text.indexOf('\n'); const first=nl>0?text.slice(0,nl):text;
  const cnt=ch=>first.split(ch).length-1;
  const cands=[[',',cnt(',')],[';',cnt(';')],['\t',cnt('\t')]].sort((a,b)=>b[1]-a[1]);
  const D=cands[0][0].charCodeAt(0);
  const rows=[]; let row=[]; let i=0; const n=text.length;
  while(i<n){
    let c=text.charCodeAt(i), val;
    if(c===34){
      let j=i+1, s='';
      for(;;){
        const k=text.indexOf('"',j);
        if(k<0){ s+=text.slice(j); i=n; break; }
        if(text.charCodeAt(k+1)===34){ s+=text.slice(j,k+1); j=k+2; continue; }
        s+=text.slice(j,k); i=k+1; break;
      }
      while(i<n){ const d=text.charCodeAt(i); if(d===D||d===10||d===13) break; i++; }
      val=s;
    }else{
      let j=i; while(j<n){ const d=text.charCodeAt(j); if(d===D||d===10||d===13) break; j++; }
      val=text.slice(i,j); i=j;
    }
    row.push(val); c=text.charCodeAt(i);
    if(c===D){ i++; if(i>=n) row.push(''); continue; }
    rows.push(row); row=[];
    if(c===13&&text.charCodeAt(i+1)===10) i+=2; else i++;
  }
  if(row.length) rows.push(row);
  return rows.filter(r=>!(r.length===1&&String(r[0]).trim()===''));
}

/* 4.0.0：GfK 官网原表（标题块「RETAIL AUDIT  COOLING  FR  SEPTEMBER 2026」+ 第 8/9 行表头 + 末尾合计行）→ 和 hitlist 一样的行：
   加「国家」「month」（从标题读，读不出时看文件名）、F/B（由安装构造算）、ASP（销售额 ÷ 销量）；去掉合计行；空值 / UNKNOWN / N.A. 照旧当缺失；认不出的列按原名保留 */
const GFK_CC={FR:'法国',ES:'西班牙',IT:'意大利',GB:'英国',UK:'英国',DE:'德国',PL:'波兰',NL:'荷兰',BE:'比利时',PT:'葡萄牙',AT:'奥地利',CH:'瑞士',SE:'瑞典',DK:'丹麦',NO:'挪威',FI:'芬兰',CZ:'捷克',GR:'希腊',RO:'罗马尼亚',HU:'匈牙利',IE:'爱尔兰'};
const GFK_FILE_CC=[[/fran[cç]|(^|[^a-z])fr([^a-z]|$)/i,'FR'],[/spa|spain|espa|(^|[^a-z])es([^a-z]|$)/i,'ES'],[/ital|(^|[^a-z])it([^a-z]|$)/i,'IT'],[/(^|[^a-z])(uk|gb)([^a-z]|$)|brit/i,'GB'],[/germ|(^|[^a-z])de([^a-z]|$)/i,'DE']];
const firstText=row=>String((row||[]).find(x=>String(x==null?'':x).trim())||'').replace(/\s+/g,' ').trim();
function isGfkRaw(rows){ return !!rows&&/RETAIL\s+AUDIT/i.test(firstText(rows[0])); }
function gfkRawTable(rows,fileName){
  if(!isGfkRaw(rows)) return null;
  const title=firstText(rows[0]); let cc=null, ym=0;
  const m=title.match(/\b([A-Z]{2})\s+([A-Z]{3,9})\s+(\d{4})\s*$/i);
  if(m){ cc=m[1].toUpperCase(); const mo=MON3[m[2].toUpperCase().slice(0,3)]; if(mo) ym=+m[3]*100+mo; }
  if(!ym){ const f=String(fileName||'').match(/(20\d{2})[-_.]?(0[1-9]|1[0-2])(?!\d)/); if(f) ym=+f[1]*100+(+f[2]); }
  if(!cc){ const hit=GFK_FILE_CC.find(([re])=>re.test(String(fileName||''))); if(hit) cc=hit[1]; }
  let hr=-1; for(let r=0;r<Math.min(rows.length,20);r++){ if((rows[r]||[]).filter(h=>ALIAS.has(canon(h))).length>=3){ hr=r; break; } }
  if(hr<0) return {error:'认出是 GfK 原表，但找不到表头行'};
  if(!cc||!ym) return {error:`认不出${!cc?'国家':''}${!cc&&!ym?'和':''}${!ym?'月份':''}（标题：「${title}」）；请检查第一行标题或把文件名改成含国家和年月，如「GfK-Report 202610 France.xlsx」`};
  const header=rows[hr].map(h=>String(h==null?'':h).trim()), key=header.map(h=>{ const d=ALIAS.get(canon(h)); return d?d.k:null; });
  const iNo=canon(header[0])==='NO'?0:-1, iC=key.indexOf('CONSTR'), iU=key.indexOf('UNITS'), iE=key.indexOf('EUR'), hasFB=key.includes('FB'), hasASP=key.includes('ASP');
  const keepIdxs=[]; for(let i=0;i<header.length;i++) if(i!==iNo) keepIdxs.push(i);   // 「NO.」是 GfK 表里的行号，不带进数据
  const kLen=keepIdxs.length, cLabel=GFK_CC[cc]||cc, outLen=2+kLen+(hasFB?0:1)+(hasASP?0:1);
  const hdrOut=new Array(outLen); hdrOut[0]='国家'; hdrOut[1]='month';
  for(let j=0;j<kLen;j++) hdrOut[2+j]=header[keepIdxs[j]];
  let hPos=2+kLen; if(!hasFB) hdrOut[hPos++]='F/B'; if(!hasASP) hdrOut[hPos++]='ASP';
  const out=[hdrOut]; let dropped=0;
  for(let r=hr+1;r<rows.length;r++){
    const row=rows[r]; if(!row||rowIsBlank(row)) continue;
    if(iNo>=0&&!Number.isFinite(pnum(row[iNo]))){ dropped++; continue; }   // 合计行
    const rec=new Array(outLen); rec[0]=cLabel; rec[1]=ym;
    for(let j=0;j<kLen;j++){ const v=row[keepIdxs[j]]; rec[2+j]=v==null?null:v; }
    let p=2+kLen;
    if(!hasFB){ const cv=iC>=0?row[iC]:''; const c=cv==null?'':String(cv).trim().toUpperCase(); rec[p++]=/^FREE\s*STANDING/.test(c)?'FS':/^BUILT/.test(c)?'BI':''; }
    if(!hasASP){ const u=iU>=0?pnum(row[iU]):NaN, e=iE>=0?pnum(row[iE]):NaN; rec[p++]=u>0&&Number.isFinite(e)?e/u:''; }
    out.push(rec);
  }
  return {rows:out,country:cc,label:cLabel,ym,dropped,title,derivedFB:!hasFB};
}
const MSEP='\u0001';
const mktKeyOf=v=>{ const s=v==null?'':String(v).trim(); return s?s:EMPTY; };
const dedupKey=(ym,mk)=>ym+MSEP+(mk==null?'':mk);
const baseKeyOf=base=>{ const MC=base.cols.COUNTRY; return i=>dedupKey(base.ym[i],MC?mktKeyOf(MC.labels[MC.codes[i]]):null); };
function rowIsBlank(row){
  if(!row) return true;
  for(let i=0;i<row.length;i++){
    const x=row[i];
    if(x!=null&&x!==''&&(typeof x!=='string'||x.trim()!=='')) return false;
  }
  return true;
}
function makeYmParser(){
  const cache=new Map();
  return v=>{
    if(v==null) return 0;
    const hit=cache.get(v);
    if(hit!==undefined) return hit;
    const ym=parseYM(v);
    if(cache.size<20000) cache.set(v,ym);
    return ym;
  };
}
/* drop：4.0.0 累积导入时要被新文件替换的「月份 + 国家」，这些旧行不带进新数据 */
function newBuilder(base,drop){
  const st={n:0,ym:[],cols:new Map(),months:new Set()};
  if(base){
    const hasDrop=!!(drop&&drop.size), kOf=baseKeyOf(base), keep=[];
    if(hasDrop){
      for(let i=0;i<base.n;i++){ const k=kOf(i); if(drop.has(k)) continue; keep.push(i); st.months.add(k); }
    }else{
      for(let i=0;i<base.n;i++) st.months.add(kOf(i));
    }
    const copyAll=!hasDrop||keep.length===base.n;
    if(copyAll){
      st.n=base.n; st.ym=Array.from(base.ym);
      for(const [k,c] of Object.entries(base.cols)){
        if(c.kind==='cat') st.cols.set(k,{kind:'cat',header:c.header,labels:c.labels.slice(),dict:new Map(c.labels.map((l,i)=>[l,i])),codes:Array.from(c.codes)});
        else st.cols.set(k,{kind:'num',header:c.header,vals:Array.from(c.vals)});
        const colObj=st.cols.get(k);
        if(c.raw) colObj.raw={labels:c.raw.labels.slice(),codes:Array.from(c.raw.codes)};
        else { const rc=new Array(base.n); rc.fill(-2); colObj.raw={labels:[],codes:rc}; }
      }
    }else{
      const kn=keep.length; st.n=kn;
      const ym=new Array(kn); for(let j=0;j<kn;j++) ym[j]=base.ym[keep[j]]; st.ym=ym;
      for(const [k,c] of Object.entries(base.cols)){
        if(c.kind==='cat'){
          const codes=new Array(kn), src=c.codes; for(let j=0;j<kn;j++) codes[j]=src[keep[j]];
          st.cols.set(k,{kind:'cat',header:c.header,labels:c.labels.slice(),dict:new Map(c.labels.map((l,i)=>[l,i])),codes});
        }else{
          const vals=new Array(kn), src=c.vals; for(let j=0;j<kn;j++) vals[j]=src[keep[j]];
          st.cols.set(k,{kind:'num',header:c.header,vals});
        }
        const rcodes=new Array(kn);
        if(c.raw){ const rsrc=c.raw.codes; for(let j=0;j<kn;j++) rcodes[j]=rsrc[keep[j]]; st.cols.get(k).raw={labels:c.raw.labels.slice(),codes:rcodes}; }
        else { rcodes.fill(-2); st.cols.get(k).raw={labels:[],codes:rcodes}; }
      }
    }
  }
  return st;
}
/* 5.3.1+：列式表辅助（原生流式 OOXML Worker 零拷贝回传结构，避免 1,350 万个 JS cell 对象） */
function colSheetCell(cs,cIdx,r){
  const col=cs.cols[cIdx]; if(!col) return null;
  const t=col.tags[r];
  if(t===-1) return null;
  if(t===-2) return col.nums?col.nums[r]:null;
  if(t===-3) return true;
  if(t===-4) return false;
  if(t<=-10) return {error:(cs.errs&&cs.errs[-10-t])||'#ERR'};
  return t<cs.sst.length?cs.sst[t]:cs.extraStrs[t-cs.sst.length];
}
function colSheetToRows(cs){
  const nr=cs.nRows, nc=cs.nCols, out=new Array(nr);
  for(let r=0;r<nr;r++){
    const row=new Array(nc);
    for(let c=0;c<nc;c++) row[c]=colSheetCell(cs,c,r);
    out[r]=row;
  }
  return out;
}
function rowIsBlankCol(cs,r){
  const cols=cs.cols;
  for(let c=0;c<cols.length;c++){
    const col=cols[c]; if(!col) continue;
    const t=col.tags[r];
    if(t===-1) continue;
    if(t>=0){
      const s=t<cs.sst.length?cs.sst[t]:cs.extraStrs[t-cs.sst.length];
      if(s&&s.trim()!=='') return false;
      continue;
    }
    return false;
  }
  return true;
}
function detectTableHeader(t){
  if(!t) return {ok:false,reason:'空表'};
  if(t.colSheet){
    if(t.colMap){
      const pv=t.colSheet.previewRows||[];
      const hr=t.colMap.hr;
      const baseRow=pv[hr]||[];
      const header=baseRow.map((h,i)=>t.colMap.map[i]!=null?t.colMap.map[i]:String(h==null?'':h).trim());
      const keys=header.map(h=>{ const d=ALIAS.get(canon(h)); return d?d.k:(h?'X:'+h:null); });
      const seen=new Set(); keys.forEach((k,i)=>{ if(!k) return; if(seen.has(k)) keys[i]=null; else seen.add(k); });
      const miss=[!keys.includes('MONTH')&&'月份（month）',!keys.includes('UNITS')&&'销量（SALES UNITS）'].filter(Boolean);
      if(miss.length) return {ok:false,reason:`缺少必需的列：${miss.join('、')}`,need:'required',hr,header,keys};
      return {ok:true,hr,header,keys};
    }
    return detectHeader(t.colSheet.previewRows);
  }
  return detectHeader(t.rows);
}
/* 4.0.0：累积导入前先看：每个文件会新增哪些「国家 × 月份」、哪些已有（会被新文件替换） */
function tableKeys(t){
  const det=detectTableHeader(t); if(!det.ok) return null;
  const mi=det.keys.indexOf('MONTH'), ci=det.keys.indexOf('COUNTRY'), ks=new Set(), ymP=makeYmParser();
  if(t.colSheet){
    const cs=t.colSheet, nR=cs.nRows, mCol=cs.cols[mi], cCol=ci>=0?cs.cols[ci]:null;
    const sst=cs.sst, sstLen=sst.length, extra=cs.extraStrs;
    const strAt=(col,r)=>{ const tag=col.tags[r]; return tag>=0?(tag<sstLen?sst[tag]:extra[tag-sstLen]):(tag===-2?col.nums[r]:null); };
    for(let r=det.hr+1;r<nR;r++){
      if(!mCol) continue;
      const ym=ymP(strAt(mCol,r));
      if(ym) ks.add(dedupKey(ym,cCol?mktKeyOf(strAt(cCol,r)):null));
    }
    return ks;
  }
  for(let r=det.hr+1;r<t.rows.length;r++){ const row=t.rows[r]; if(!row) continue; const ym=ymP(row[mi]); if(ym) ks.add(dedupKey(ym,ci>=0?mktKeyOf(row[ci]):null)); } return ks;
}
function previewImport(tables,base){
  const have=new Set(); if(base){ const kOf=baseKeyOf(base); for(let i=0;i<base.n;i++) have.add(kOf(i)); }
  const add=new Map(), repl=new Map(), bad=[], seen=new Set(), put=(m,k)=>{ const [ym,mk]=k.split(MSEP); const key=mk||'（无国家列）'; if(!m.has(key)) m.set(key,new Set()); m.get(key).add(+ym); };
  for(const t of tables){ const ks=tableKeys(t); if(!ks){ bad.push(t.name); continue; } ks.forEach(k=>{ if(seen.has(k)) return; seen.add(k); put(have.has(k)?repl:add,k); }); }
  const list=m=>[...m].map(([market,s])=>({market,months:[...s].sort((a,b)=>a-b)}));
  return {add:list(add),replace:list(repl),bad};
}
function pushV(c,v){
  AnyDRaw.push(c,v);
  if(c.kind==='num'){ c.vals.push(typeof v==='object'&&v!==null?NaN:AnyDRaw.numeric(v)); return; }
  let s=v==null?'':typeof v==='string'?v.trim():String(v).trim(); if(!s) s=EMPTY;
  let code=c.dict.get(s); if(code===undefined){ code=c.labels.length; c.labels.push(s); c.dict.set(s,code); }
  c.codes.push(code);
}
function addCol(st,k,kind,header){
  const n=st.n;
  const r={labels:n?[null]:[],codes:n?new Array(n).fill(0):[],dict:n?new Map([[null,0]]):new Map()};
  if(kind==='num'){
    const c={kind,header,vals:n?new Array(n).fill(NaN):[],raw:r};
    st.cols.set(k,c); return c;
  }
  const c={kind,header,labels:n?[EMPTY]:[],dict:n?new Map([[EMPTY,0]]):new Map(),codes:n?new Array(n).fill(0):[],raw:r};
  st.cols.set(k,c); return c;
}
/* 在前 30 行里找表头：命中 ≥3 个已知列名的第一行；并检查必须有的「月份」「销量」 */
function detectHeader(rows){
  if(!rows||!rows.length) return {ok:false,reason:'空表'};
  let hr=-1;
  for(let r=0;r<Math.min(rows.length,30);r++){ const hits=(rows[r]||[]).filter(h=>ALIAS.has(canon(h))).length; if(hits>=3){ hr=r; break; } }
  if(hr<0) return {ok:false,reason:'表头认不出来（需要有 month、BRAND、SALES UNITS 等 GfK 标准列名）',need:'header'};
  const header=rows[hr].map(h=>String(h==null?'':h).trim());
  const keys=header.map(h=>{ const d=ALIAS.get(canon(h)); return d?d.k:(h?'X:'+h:null); });
  const seen=new Set(); keys.forEach((k,i)=>{ if(!k) return; if(seen.has(k)) keys[i]=null; else seen.add(k); });
  const miss=[!keys.includes('MONTH')&&'月份（month）',!keys.includes('UNITS')&&'销量（SALES UNITS）'].filter(Boolean);
  if(miss.length) return {ok:false,reason:`缺少必需的列：${miss.join('、')}`,need:'required',hr,header,keys};
  return {ok:true,hr,header,keys};
}
function prepBuildState(tables,base,opt){
  let drop=null;   // 4.0.0：opt.replace —— 新文件里的「国家 + 月份」替换旧数据
  if(opt&&opt.replace&&base){ drop=new Set(); for(const t of tables){ const ks=tableKeys(t); if(ks) ks.forEach(k=>drop.add(k)); } }
  const st=newBuilder(base,drop);
  const report=base?clone(base.report):{files:[],skipped:[]};
  if(drop&&base){ const kOf=baseKeyOf(base), had=new Set(); for(let i=0;i<base.n;i++){ const k=kOf(i); if(drop.has(k)) had.add(k); }
    if(had.size) (report.replaced=report.replaced||[]).push({at:new Date().toISOString(),keys:[...had].map(k=>{ const [ym,mk]=k.split(MSEP); return {market:mk||'',ym:+ym}; }),rows:base.n-st.n}); }
  return {st,report};
}
function finalizeBuildState(st,source,report){
  if(!st.n) throw new Error(report.skipped.join('\n')||'没有读到有效的数据行');
  const out={n:st.n,ym:st.ym instanceof Int32Array?st.ym:new Int32Array(st.ym),cols:{},source,report};
  for(const [k,c] of st.cols){
    out.cols[k]=c.kind==='cat'?{kind:'cat',header:c.header,labels:c.labels,codes:c.codes instanceof Int32Array?c.codes:new Int32Array(c.codes)}:{kind:'num',header:c.header,vals:c.vals instanceof Float64Array?c.vals:new Float64Array(c.vals)};
    if(c.raw)out.cols[k].raw={labels:c.raw.labels,codes:c.raw.codes instanceof Int32Array?c.raw.codes:new Int32Array(c.raw.codes)};
  }
  return out;
}
function prepTableCols(st,header,keys,data){
  const pCols=[], pIdxs=[], unknown=[], presentSet=new Set();
  for(let i=0;i<keys.length;i++){
    const k=keys[i]; if(!k||k==='MONTH') continue;
    let c=st.cols.get(k);
    if(!c){
      let kind;
      const def=ALIAS.get(canon(header[i]));
      if(def) kind=def.t==='num'?'num':'cat';
      else{
        const sample=[]; for(let r=0;r<data.length&&sample.length<400;r++){ const v=data[r][1][i]; if(v!=null&&String(v).trim()!=='') sample.push(v); }
        const ok=sample.filter(v=>Number.isFinite(pnum(v))).length;
        kind=sample.length&&ok/sample.length>=0.9?'num':'cat'; unknown.push(header[i]);
      }
      c=addCol(st,k,kind,header[i]);
    }
    pCols.push(c); pIdxs.push(i); presentSet.add(c);
  }
  const aCols=[]; for(const c of st.cols.values()) if(!presentSet.has(c)) aCols.push(c);
  return {pCols,pIdxs,aCols,unknown};
}
function ensureRawDict(c){
  const r=c.raw||(c.raw={labels:[],codes:[]});
  if(!r.dict){r.dict=new Map();for(let i=0;i<r.labels.length;i++){const x=r.labels[i];if(x===null||typeof x!=='object')r.dict.set(x,i);}}
  return r;
}
function internRawPrim(r,v){
  let code=r.dict.get(v);
  if(code===undefined){code=r.labels.length;r.labels.push(v);r.dict.set(v,code);}
  return code;
}
function prepTableColsCol(st,header,keys,cs,keepRows){
  const pCols=[], pIdxs=[], unknown=[], presentSet=new Set();
  for(let i=0;i<keys.length;i++){
    const k=keys[i]; if(!k||k==='MONTH') continue;
    let c=st.cols.get(k);
    if(!c){
      let kind;
      const def=ALIAS.get(canon(header[i]));
      if(def) kind=def.t==='num'?'num':'cat';
      else{
        const sample=[];
        for(let j=0;j<keepRows.length&&sample.length<400;j++){
          const v=colSheetCell(cs,i,keepRows[j]);
          if(v!=null&&String(v).trim()!=='') sample.push(v);
        }
        const ok=sample.filter(v=>Number.isFinite(pnum(v))).length;
        kind=sample.length&&ok/sample.length>=0.9?'num':'cat'; unknown.push(header[i]);
      }
      c=addCol(st,k,kind,header[i]);
    }
    pCols.push(c); pIdxs.push(i); presentSet.add(c);
  }
  const aCols=[]; for(const c of st.cols.values()) if(!presentSet.has(c)) aCols.push(c);
  return {pCols,pIdxs,aCols,unknown};
}
function ingestColColumn(c,cs,srcIdx,keepRows,added,baseN){
  const sc=cs.cols[srcIdx], tags=sc?sc.tags:null, nums=sc?sc.nums:null;
  const sst=cs.sst, sstLen=sst.length, extra=cs.extraStrs, errs=cs.errs, dictLen=sstLen+extra.length;
  const rObj=ensureRawDict(c), nullRawCode=internRawPrim(rObj,null);
  const rCodes=rObj.codes;
  if(rCodes.length<baseN+added) rCodes.length=baseN+added;
  if(c.kind==='cat'){
    const codes=c.codes;
    if(codes.length<baseN+added) codes.length=baseN+added;
    let nullCatCode=c.dict.get(EMPTY);
    if(nullCatCode===undefined){nullCatCode=c.labels.length;c.labels.push(EMPTY);c.dict.set(EMPTY,nullCatCode);}
    if(!tags){
      for(let k=0;k<added;k++){codes[baseN+k]=nullCatCode;rCodes[baseN+k]=nullRawCode;}
      return;
    }
    const catMap=new Int32Array(dictLen); catMap.fill(-1);
    const rawMap=new Int32Array(dictLen); rawMap.fill(-1);
    const cDict=c.dict, cLabels=c.labels;
    for(let k=0;k<added;k++){
      const r=keepRows[k], tag=tags[r];
      if(tag===-1){codes[baseN+k]=nullCatCode;rCodes[baseN+k]=nullRawCode;}
      else if(tag>=0){
        let cc=catMap[tag];
        if(cc===-1){
          const sv=tag<sstLen?sst[tag]:extra[tag-sstLen];
          let tr=sv.trim(); if(!tr) tr=EMPTY;
          cc=cDict.get(tr);
          if(cc===undefined){cc=cLabels.length;cLabels.push(tr);cDict.set(tr,cc);}
          catMap[tag]=cc;
          rawMap[tag]=internRawPrim(rObj,sv);
        }
        codes[baseN+k]=cc; rCodes[baseN+k]=rawMap[tag];
      }else{
        const v=tag===-2?(nums?nums[r]:null):(tag===-3?true:(tag===-4?false:{error:(errs&&errs[-10-tag])||'#ERR'}));
        let rc;
        if(v===null||typeof v==='number'&&v!==v) rc=nullRawCode;
        else if(typeof v==='object'){
          if(!rObj.objDict){rObj.objDict=new Map();for(let q=0;q<rObj.labels.length;q++){const x=rObj.labels[q];if(x!==null&&typeof x==='object')rObj.objDict.set(JSON.stringify(x),q);}}
          const ok=JSON.stringify(v); rc=rObj.objDict.get(ok);
          if(rc===undefined){rc=rObj.labels.length;rObj.labels.push(v);rObj.objDict.set(ok,rc);}
        }else rc=internRawPrim(rObj,v);
        let s=v==null?'':String(v).trim(); if(!s) s=EMPTY;
        let cc=cDict.get(s); if(cc===undefined){cc=cLabels.length;cLabels.push(s);cDict.set(s,cc);}
        codes[baseN+k]=cc; rCodes[baseN+k]=rc;
      }
    }
    return;
  }
  // Numeric column fast path
  const vals=c.vals;
  if(vals.length<baseN+added) vals.length=baseN+added;
  if(!tags){
    for(let k=0;k<added;k++){vals[baseN+k]=NaN;rCodes[baseN+k]=nullRawCode;}
    return;
  }
  const strSeen=new Uint8Array(dictLen), strNum=new Float64Array(dictLen), strRaw=new Int32Array(dictLen);
  for(let k=0;k<added;k++){
    const r=keepRows[k], tag=tags[r];
    if(tag===-2){
      const v=nums?nums[r]:NaN;
      if(v===v){vals[baseN+k]=v;rCodes[baseN+k]=-1;}
      else{vals[baseN+k]=NaN;rCodes[baseN+k]=nullRawCode;}
    }else if(tag===-1){
      vals[baseN+k]=NaN;rCodes[baseN+k]=nullRawCode;
    }else if(tag>=0){
      if(!strSeen[tag]){
        const sv=tag<sstLen?sst[tag]:extra[tag-sstLen];
        strNum[tag]=AnyDRaw.numeric(sv);
        strRaw[tag]=internRawPrim(rObj,sv);
        strSeen[tag]=1;
      }
      vals[baseN+k]=strNum[tag];rCodes[baseN+k]=strRaw[tag];
    }else if(tag===-3||tag===-4){
      const b=tag===-3;
      vals[baseN+k]=AnyDRaw.numeric(b);
      rCodes[baseN+k]=internRawPrim(rObj,b);
    }else{
      const ev={error:(errs&&errs[-10-tag])||'#ERR'};
      if(!rObj.objDict){rObj.objDict=new Map();for(let q=0;q<rObj.labels.length;q++){const x=rObj.labels[q];if(x!==null&&typeof x==='object')rObj.objDict.set(JSON.stringify(x),q);}}
      const ok=JSON.stringify(ev); let rc=rObj.objDict.get(ok);
      if(rc===undefined){rc=rObj.labels.length;rObj.labels.push(ev);rObj.objDict.set(ok,rc);}
      vals[baseN+k]=NaN;rCodes[baseN+k]=rc;
    }
  }
}
function fillAbsentCol(c,added,baseN){
  const rObj=ensureRawDict(c), nullRawCode=internRawPrim(rObj,null);
  const rCodes=rObj.codes;
  if(rCodes.length<baseN+added) rCodes.length=baseN+added;
  if(c.kind==='cat'){
    let nullCatCode=c.dict.get(EMPTY);
    if(nullCatCode===undefined){nullCatCode=c.labels.length;c.labels.push(EMPTY);c.dict.set(EMPTY,nullCatCode);}
    const codes=c.codes; if(codes.length<baseN+added) codes.length=baseN+added;
    for(let k=0;k<added;k++){codes[baseN+k]=nullCatCode;rCodes[baseN+k]=nullRawCode;}
  }else{
    const vals=c.vals; if(vals.length<baseN+added) vals.length=baseN+added;
    for(let k=0;k<added;k++){vals[baseN+k]=NaN;rCodes[baseN+k]=nullRawCode;}
  }
}
function scanColSheetRows(cs,hr,mi,ci,ymP){
  const nR=cs.nRows, mCol=cs.cols[mi], cCol=ci>=0?cs.cols[ci]:null;
  const sst=cs.sst, sstLen=sst.length, extra=cs.extraStrs;
  const validRows=[], validYms=[], rkeys=[];
  let badMonth=0, badSample=null;
  for(let r=hr+1;r<nR;r++){
    let mv=null;
    if(mCol){
      const mt=mCol.tags[r];
      if(mt===-2) mv=mCol.nums?mCol.nums[r]:null;
      else if(mt>=0) mv=mt<sstLen?sst[mt]:extra[mt-sstLen];
      else if(mt===-1){ if(rowIsBlankCol(cs,r)) continue; badMonth++; continue; }
      else mv=colSheetCell(cs,mi,r);
    }else if(rowIsBlankCol(cs,r)) continue;
    const ym=ymP(mv);
    if(ym){
      validRows.push(r); validYms.push(ym);
      let cv=null;
      if(cCol){
        const ct=cCol.tags[r];
        if(ct>=0) cv=ct<sstLen?sst[ct]:extra[ct-sstLen];
        else if(ct===-2) cv=cCol.nums?cCol.nums[r]:null;
      }
      rkeys.push(dedupKey(ym,cCol?mktKeyOf(cv):null));
    }else{
      if(rowIsBlankCol(cs,r)) continue;
      badMonth++;
      if(badSample==null&&mv!=null){ const s=String(mv).trim(); if(s) badSample=s; }
    }
  }
  return {validRows,validYms,rkeys,badMonth,badSample};
}
function buildDataset(tables,base,source,opt){
  const {st,report}=prepBuildState(tables,base,opt), ymP=makeYmParser();
  for(const t of tables){
    if(t.colSheet){
      const cs=t.colSheet;
      if(!cs.nRows){ report.skipped.push(`${t.name}：空表`); continue; }
      const det=detectTableHeader(t);
      if(!det.ok){ report.skipped.push(`${t.name}：${det.reason}`); continue; }
      const {hr,header,keys}=det;
      const mi=keys.indexOf('MONTH'), ci=keys.indexOf('COUNTRY');
      const {validRows,validYms,rkeys,badMonth,badSample}=scanColSheetRows(cs,hr,mi,ci,ymP);
      if(!validRows.length){ report.skipped.push(`${t.name}：月份那一列的值认不出来${badSample?`（例：「${badSample}」）`:''}，应为 202501、2025-01 这类年月`); continue; }
      const fresh=new Set();
      for(let j=0;j<rkeys.length;j++) if(!st.months.has(rkeys[j])) fresh.add(rkeys[j]);
      if(!fresh.size){
        const mkts=[...new Set(validRows.map(r=>ci>=0?mktKeyOf(colSheetCell(cs,ci,r)):'（无国家列）'))];
        const tM=[...new Set(validYms)].sort((a,b)=>a-b);
        report.skipped.push(`${t.name}：市场 ${mkts.join('、')} 的 ${tM.length?ymText(tM[0])+'–'+ymText(tM[tM.length-1]):'全部'} 数据已载入过，已跳过（同市场同月不重复计算）`);
        continue;
      }
      const keepRows=[]; const mktSet=new Set();
      for(let j=0;j<validRows.length;j++){
        if(!fresh.has(rkeys[j])) continue;
        keepRows.push(validRows[j]); st.ym.push(validYms[j]);
        mktSet.add(ci>=0?mktKeyOf(colSheetCell(cs,ci,validRows[j])):'（无国家列）');
      }
      const added=keepRows.length, baseN=st.n;
      const {pCols,pIdxs,aCols,unknown}=prepTableColsCol(st,header,keys,cs,keepRows);
      for(let p=0;p<pCols.length;p++) ingestColColumn(pCols[p],cs,pIdxs[p],keepRows,added,baseN);
      for(let a=0;a<aCols.length;a++) fillAbsentCol(aCols[a],added,baseN);
      st.n+=added;
      fresh.forEach(k=>st.months.add(k));
      const missing=DEFS.filter(d=>d.t!=='month'&&!keys.includes(d.k)).map(d=>d.a[0]);
      const fms=[...new Set([...fresh].map(k=>+k.slice(0,k.indexOf(MSEP))))].sort((a,b)=>a-b);
      report.files.push({name:t.name,rows:added,from:fms[0],to:fms[fms.length-1],months:fms.length,cols:header.filter(Boolean).length,unknown,missing,dropped:validRows.length-added,markets:[...mktSet],badMonth,badSample});
      continue;
    }
    const rows=t.rows;
    if(!rows||!rows.length){ report.skipped.push(`${t.name}：空表`); continue; }
    const det=detectHeader(rows);
    if(!det.ok){ report.skipped.push(`${t.name}：${det.reason}`); continue; }
    const {hr,header,keys}=det;
    const mi=keys.indexOf('MONTH'), ci=keys.indexOf('COUNTRY');
    const data=[]; let badMonth=0, badSample=null;
    for(let r=hr+1;r<rows.length;r++){ const row=rows[r]; if(!row||row.length<3||rowIsBlank(row)) continue; const ym=ymP(row[mi]); if(ym) data.push([ym,row]); else { badMonth++; if(badSample==null&&String(row[mi]==null?'':row[mi]).trim()) badSample=String(row[mi]).trim(); } }
    if(!data.length){ report.skipped.push(`${t.name}：月份那一列的值认不出来${badSample?`（例：「${badSample}」）`:''}，应为 202501、2025-01 这类年月`); continue; }
    const rkeys=new Array(data.length), fresh=new Set();
    for(let j=0;j<data.length;j++){ const rk=dedupKey(data[j][0],ci>=0?mktKeyOf(data[j][1][ci]):null); rkeys[j]=rk; if(!st.months.has(rk)) fresh.add(rk); }
    if(!fresh.size){
      const mkts=[...new Set(data.map(d=>ci>=0?mktKeyOf(d[1][ci]):'（无国家列）'))];
      const tM=[...new Set(data.map(d=>d[0]))].sort((a,b)=>a-b);
      report.skipped.push(`${t.name}：市场 ${mkts.join('、')} 的 ${tM.length?ymText(tM[0])+'–'+ymText(tM[tM.length-1]):'全部'} 数据已载入过，已跳过（同市场同月不重复计算）`);
      continue;
    }
    const {pCols,pIdxs,aCols,unknown}=prepTableCols(st,header,keys,data);
    const pLen=pCols.length, aLen=aCols.length, ymArr=st.ym;
    let added=0;
    for(let j=0;j<data.length;j++){
      if(!fresh.has(rkeys[j])) continue;
      const item=data[j], row=item[1];
      ymArr.push(item[0]);
      for(let p=0;p<pLen;p++) pushV(pCols[p],row[pIdxs[p]]);
      for(let a=0;a<aLen;a++) pushV(aCols[a],null);
      added++;
    }
    st.n+=added;
    fresh.forEach(k=>st.months.add(k));
    const missing=DEFS.filter(d=>d.t!=='month'&&!keys.includes(d.k)).map(d=>d.a[0]);
    const fms=[...new Set([...fresh].map(k=>+k.slice(0,k.indexOf(MSEP))))].sort((a,b)=>a-b);
    const mktSet=new Set(); for(let j=0;j<data.length;j++) if(fresh.has(rkeys[j])) mktSet.add(ci>=0?mktKeyOf(data[j][1][ci]):'（无国家列）');
    report.files.push({name:t.name,rows:added,from:fms[0],to:fms[fms.length-1],months:fms.length,cols:header.filter(Boolean).length,unknown,missing,dropped:data.length-added,markets:[...mktSet],badMonth,badSample});
  }
  return finalizeBuildState(st,source,report);
}
async function buildDatasetAsync(tables,base,source,opt,onProgress){
  const {st,report}=prepBuildState(tables,base,opt), ymP=makeYmParser();
  const totalEst=tables.reduce((s,t)=>s+Math.max(0,(t&&t.colSheet?t.colSheet.nRows:(t&&t.rows?t.rows.length:1))-1),0);
  let doneEst=0, sliceT0=performance.now();
  const maybeYield=async force=>{
    if(force||performance.now()-sliceT0>16){
      if(onProgress) onProgress(Math.min(doneEst,totalEst),totalEst);
      await new Promise(r=>setTimeout(r,0));
      sliceT0=performance.now();
    }
  };
  for(const t of tables){
    if(t.colSheet){
      const cs=t.colSheet;
      if(!cs.nRows){ report.skipped.push(`${t.name}：空表`); continue; }
      const det=detectTableHeader(t);
      if(!det.ok){ report.skipped.push(`${t.name}：${det.reason}`); doneEst+=Math.max(0,cs.nRows-1); continue; }
      const {hr,header,keys}=det;
      const mi=keys.indexOf('MONTH'), ci=keys.indexOf('COUNTRY');
      const {validRows,validYms,rkeys,badMonth,badSample}=scanColSheetRows(cs,hr,mi,ci,ymP);
      if(!validRows.length){ report.skipped.push(`${t.name}：月份那一列的值认不出来${badSample?`（例：「${badSample}」）`:''}，应为 202501、2025-01 这类年月`); doneEst+=Math.max(0,cs.nRows-1); t.colSheet=null; continue; }
      const fresh=new Set();
      for(let j=0;j<rkeys.length;j++) if(!st.months.has(rkeys[j])) fresh.add(rkeys[j]);
      if(!fresh.size){
        const mkts=[...new Set(validRows.map(r=>ci>=0?mktKeyOf(colSheetCell(cs,ci,r)):'（无国家列）'))];
        const tM=[...new Set(validYms)].sort((a,b)=>a-b);
        report.skipped.push(`${t.name}：市场 ${mkts.join('、')} 的 ${tM.length?ymText(tM[0])+'–'+ymText(tM[tM.length-1]):'全部'} 数据已载入过，已跳过（同市场同月不重复计算）`);
        doneEst+=Math.max(0,cs.nRows-1); t.colSheet=null; continue;
      }
      const keepRows=[]; const mktSet=new Set();
      for(let j=0;j<validRows.length;j++){
        if(!fresh.has(rkeys[j])) continue;
        keepRows.push(validRows[j]); st.ym.push(validYms[j]);
        mktSet.add(ci>=0?mktKeyOf(colSheetCell(cs,ci,validRows[j])):'（无国家列）');
      }
      const added=keepRows.length, baseN=st.n;
      const {pCols,pIdxs,aCols,unknown}=prepTableColsCol(st,header,keys,cs,keepRows);
      const colStep=Math.max(0,cs.nRows-1)/Math.max(1,pCols.length);
      for(let p=0;p<pCols.length;p++){
        ingestColColumn(pCols[p],cs,pIdxs[p],keepRows,added,baseN);
        doneEst+=colStep;
        await maybeYield(false);
      }
      for(let a=0;a<aCols.length;a++) fillAbsentCol(aCols[a],added,baseN);
      st.n+=added;
      fresh.forEach(k=>st.months.add(k));
      const missing=DEFS.filter(d=>d.t!=='month'&&!keys.includes(d.k)).map(d=>d.a[0]);
      const fms=[...new Set([...fresh].map(k=>+k.slice(0,k.indexOf(MSEP))))].sort((a,b)=>a-b);
      report.files.push({name:t.name,rows:added,from:fms[0],to:fms[fms.length-1],months:fms.length,cols:header.filter(Boolean).length,unknown,missing,dropped:validRows.length-added,markets:[...mktSet],badMonth,badSample});
      t.colSheet=null;
      await maybeYield(true);
      continue;
    }
    const rows=t.rows;
    if(!rows||!rows.length){ report.skipped.push(`${t.name}：空表`); continue; }
    const det=detectHeader(rows);
    if(!det.ok){ report.skipped.push(`${t.name}：${det.reason}`); doneEst+=Math.max(0,rows.length-1); continue; }
    const {hr,header,keys}=det;
    const mi=keys.indexOf('MONTH'), ci=keys.indexOf('COUNTRY');
    const data=[]; let badMonth=0, badSample=null;
    for(let r=hr+1;r<rows.length;r++){
      const row=rows[r];
      if(!row||row.length<3||rowIsBlank(row)) continue;
      const ym=ymP(row[mi]);
      if(ym) data.push([ym,row]); else { badMonth++; if(badSample==null&&String(row[mi]==null?'':row[mi]).trim()) badSample=String(row[mi]).trim(); }
      if((r&2047)===0) await maybeYield(false);
    }
    if(!data.length){ report.skipped.push(`${t.name}：月份那一列的值认不出来${badSample?`（例：「${badSample}」）`:''}，应为 202501、2025-01 这类年月`); doneEst+=Math.max(0,rows.length-1); continue; }
    const rkeys=new Array(data.length), fresh=new Set();
    for(let j=0;j<data.length;j++){ const rk=dedupKey(data[j][0],ci>=0?mktKeyOf(data[j][1][ci]):null); rkeys[j]=rk; if(!st.months.has(rk)) fresh.add(rk); }
    if(!fresh.size){
      const mkts=[...new Set(data.map(d=>ci>=0?mktKeyOf(d[1][ci]):'（无国家列）'))];
      const tM=[...new Set(data.map(d=>d[0]))].sort((a,b)=>a-b);
      report.skipped.push(`${t.name}：市场 ${mkts.join('、')} 的 ${tM.length?ymText(tM[0])+'–'+ymText(tM[tM.length-1]):'全部'} 数据已载入过，已跳过（同市场同月不重复计算）`);
      doneEst+=Math.max(0,rows.length-1); continue;
    }
    const {pCols,pIdxs,aCols,unknown}=prepTableCols(st,header,keys,data);
    const pLen=pCols.length, aLen=aCols.length, ymArr=st.ym;
    let added=0;
    for(let j=0;j<data.length;j++){
      if(fresh.has(rkeys[j])){
        const item=data[j], row=item[1];
        ymArr.push(item[0]);
        for(let p=0;p<pLen;p++) pushV(pCols[p],row[pIdxs[p]]);
        for(let a=0;a<aLen;a++) pushV(aCols[a],null);
        added++;
      }
      doneEst++;
      if((j&1023)===0) await maybeYield(false);
    }
    st.n+=added;
    fresh.forEach(k=>st.months.add(k));
    const missing=DEFS.filter(d=>d.t!=='month'&&!keys.includes(d.k)).map(d=>d.a[0]);
    const fms=[...new Set([...fresh].map(k=>+k.slice(0,k.indexOf(MSEP))))].sort((a,b)=>a-b);
    const mktSet=new Set(); for(let j=0;j<data.length;j++) if(fresh.has(rkeys[j])) mktSet.add(ci>=0?mktKeyOf(data[j][1][ci]):'（无国家列）');
    report.files.push({name:t.name,rows:added,from:fms[0],to:fms[fms.length-1],months:fms.length,cols:header.filter(Boolean).length,unknown,missing,dropped:data.length-added,markets:[...mktSet],badMonth,badSample});
    await maybeYield(true);
  }
  return finalizeBuildState(st,source,report);
}

function prepare(ds){
  const n=ds.n, ym=ds.ym;
  let lo=Infinity,hi=-Infinity;
  for(let i=0;i<n;i++){ const a=A_(ym[i]); if(a<lo) lo=a; if(a>hi) hi=a; }
  ds.baseA=lo; ds.span=hi-lo+1;
  const mIdx=new Int16Array(n), rpm=new Int32Array(ds.span);
  for(let i=0;i<n;i++){ mIdx[i]=A_(ym[i])-lo; rpm[mIdx[i]]++; }
  ds.mIdx=mIdx; ds.rowsPerMonth=rpm;
  const C=ds.cols; ds.dcols={};
  if(C.FIRST){
    const fa=C.FIRST.labels.map(parseFirst);
    const yl=fa.map(a=>Number.isFinite(a)?String(Math.floor(a/12)):EMPTY);
    const labs=[...new Set(yl)]; const map=new Map(labs.map((l,i)=>[l,i])); const remap=yl.map(l=>map.get(l));
    const codes=new Int32Array(n), age=new Float64Array(n), fc=C.FIRST.codes;
    for(let i=0;i<n;i++){ codes[i]=remap[fc[i]]; const f=fa[fc[i]]; age[i]=Number.isFinite(f)?lo+mIdx[i]-f:NaN; }
    ds.dcols.LAUNCHY={kind:'cat',labels:labs,codes}; ds.dcols.AGE={kind:'num',vals:age};
  }
  if(C.GROUP&&C.BRAND){
    const b2g=new Map(), gl=C.GROUP.labels, gc=C.GROUP.codes, bl=C.BRAND.labels, bc=C.BRAND.codes;
    for(let i=0;i<n;i++){ const g=gl[gc[i]]; if(g!==EMPTY&&!b2g.has(bl[bc[i]])) b2g.set(bl[bc[i]],g); }
    const labs2=[...new Set(b2g.values())]; labs2.push(EMPTY);
    const gmap=new Map(labs2.map((l,i)=>[l,i]));
    const gcodes=new Int32Array(n);
    for(let i=0;i<n;i++){ const g=b2g.get(bl[bc[i]]); gcodes[i]=gmap.get(g===undefined?EMPTY:g); }
    ds.dcols.GROUPF={kind:'cat',labels:labs2,codes:gcodes};
  }
  if(C.VOL&&C.VOLFRZ){
    const r=new Float64Array(n),V=C.VOL.vals,Z=C.VOLFRZ.vals;
    for(let i=0;i<n;i++) r[i]=V[i]>0&&Z[i]>=0?Z[i]/V[i]:NaN; ds.dcols.FRZR={kind:'num',vals:r};
  }
  if(C.VOL&&(C.PRICE||C.EUR)){
    const r=new Float64Array(n),V=C.VOL.vals,P=C.PRICE?C.PRICE.vals:null,U=C.UNITS.vals,E=C.EUR?C.EUR.vals:null;
    for(let i=0;i<n;i++){ let p=P?P[i]:NaN; if(!(p>0)&&E&&U[i]>0) p=E[i]/U[i]; r[i]=V[i]>0&&p>0?p/V[i]:NaN; }
    ds.dcols.PL={kind:'num',vals:r};
  }
  const segOk=applyClassification(ds);
  FIELDS=new Map();
  const add=(k,o)=>FIELDS.set(k,Object.assign({k,desc:FIELD_DESC[k]||''},o));
  for(const d of DEFS){ if(d.t==='month'||!C[d.k]) continue; if(d.hide&&!(d.k==='CAT1'&&!segOk)) continue; add(d.k,{l:d.l,sl:d.sl,g:d.g,kind:d.t,ord:!!d.ord,bins:d.bins,pct:0,mo:!!d.mo}); }
  for(const [k,c] of Object.entries(C)){ if(k.startsWith('X:')) add(k,{l:c.header,sl:c.header,g:'其他字段',kind:c.kind,ord:false,bins:'auto',x:1}); }
  for(const [k,o] of Object.entries(DERIVED)){ if(o.kind==='time'||ds.dcols[k]) add(k,Object.assign({ord:!!o.ord||o.kind!=='cat',pct:0},o,ds.dcols[k]&&ds.dcols[k].order?{order:ds.dcols[k].order}:{})); }
  CACHE.clear(); RANKS.clear(); DOMAIN.clear();
  // 质量报告仅在「导入检查」「数据说明」按需读取，启动期改为懒计算自缓存
  Object.defineProperty(ds,'quality',{
    configurable:true,enumerable:true,
    get(){ const q=qualityOf(ds); Object.defineProperty(ds,'quality',{value:q,configurable:true,writable:true,enumerable:true}); return q; }
  });
}
/* 分类规则引擎：按当前口径（RULESET）给每行算 SEG（分类）/ SEGG（大类）。缺 5 个原始字段时返回 false（退回显示导入的分类1） */
let RULESET=null;
function applyClassification(ds){
  const C=ds.cols;
  if(RULESET){ const g=groupRows(ds,RULESET); if(g) ds.dcols.GROUPF={kind:'cat',labels:g.labels,codes:g.codes};   // 4.0.0：集团、价位段跟口径走
    const b=bandRows(ds,RULESET); if(b) ds.dcols.PB={kind:'cat',labels:b.labels,codes:b.codes,order:b.order}; else delete ds.dcols.PB; }
  if(!RULESET||!(C.DOORS||C.WIDTH||C.FREEZPOS)){ delete ds.dcols.SEG; delete ds.dcols.SEGG; return false; }
  const r=classifyRows(ds,RULESET);
  ds.dcols.SEG={kind:'cat',labels:r.labels,codes:r.codes,order:r.labels};
  ds.dcols.SEGG={kind:'cat',labels:r.glabels,codes:r.gcodes,order:r.glabels};
  ds.ruleHits=r.hits;
  return true;
}
/* 换口径：只重算分类两列，其余缓存保留 */
function reclassify(){
  if(!DS) return;
  applyClassification(DS);
  for(const k of ['SEG','SEGG','GROUPF','PB']){ const f=F(k), d=DS.dcols[k]; if(f&&d) f.order=d.order; }
  for(const k of [...CACHE.keys()]) if(/^(SEGG?|GROUPF|PB)\|/.test(k)) CACHE.delete(k);
  RANKS.clear();
}
function qualityOf(ds){
  const q={}; const n=ds.n, C=ds.cols;
  const emptyRate=k=>{ const c=C[k]; if(!c||c.kind!=='cat') return null; const e=c.labels.indexOf(EMPTY); if(e<0) return 0; let m=0; for(let i=0;i<n;i++) if(c.codes[i]===e) m++; return m/n; };
  q.empty=['GROUP','MATERIAL','COLOR','CAT2'].map(k=>[k,emptyRate(k)]).filter(x=>x[1]!==null);
  if(C.PBAND){ const bad=C.PBAND.labels.map((l,i)=>[l,i]).filter(([l])=>/DIV|#/.test(l)).map(x=>x[1]); let m=0; for(let i=0;i<n;i++) if(bad.includes(C.PBAND.codes[i])) m++; q.divzero=m; q.pbandLabels=C.PBAND.labels.slice().sort(natCmp); }
  if(C.ASP&&C.EUR){ let m=0; const U=C.UNITS.vals,E=C.EUR.vals,P=C.ASP.vals; for(let i=0;i<n;i++){ if(U[i]>0&&Number.isFinite(P[i])&&Math.abs(E[i]/U[i]-P[i])>1.5) m++; } q.aspMismatch=m; }
  let zero=0; const U=C.UNITS.vals; for(let i=0;i<n;i++) if(!(U[i]>0)) zero++; q.zeroUnits=zero;
  /* 3.11.0 数据质量补充：负值单列；高度 / 宽度为 0 或空（按市场看集中在哪）；同一字段的取值只在部分年份出现（疑似换了写法）；集团为空按年份 + 按品牌补全了什么 */
  const E=C.EUR?C.EUR.vals:null, CC=C.COUNTRY||null, mIdx=ds.mIdx, span=ds.span, mYr=new Int16Array(span), lab=(c,i)=>String(c.labels[c.codes[i]]);
  for(let m=0;m<span;m++) mYr[m]=Math.floor(ymOfA(ds.baseA+m)/100);
  const yr=i=>mYr[mIdx[i]];
  let uT=0, nu=0, su=0, ne=0, se=0;
  for(let i=0;i<n;i++){
    const u=U[i]; if(u>0) uT+=u; else if(u<0){ nu++; su+=u; }
    if(E&&E[i]<0){ ne++; se+=E[i]; }
  }
  q.neg={rows:nu,units:su,eurRows:E?ne:null,eur:E?se:null};
  q.size=['HEIGHT','WIDTH'].filter(k=>C[k]&&C[k].kind==='num').map(k=>{ const V=C[k].vals; let rows=0,u=0; const by=new Map();
    for(let i=0;i<n;i++){ const v=V[i]; if(Number.isFinite(v)&&v>0) continue; rows++; const w=U[i]>0?U[i]:0; u+=w; if(CC){ const l=lab(CC,i); by.set(l,(by.get(l)||0)+w); } }
    return {key:k,rows,units:u,share:uT?u/uT:0,top:[...by].filter(x=>x[1]>0).sort((p,q2)=>q2[1]-p[1]).slice(0,3).map(([m,w])=>({market:m,share:u?w/u:0}))}; }).filter(x=>x.rows);
  const yrSeen=new Set(); for(let m=0;m<span;m++) if(ds.rowsPerMonth&&ds.rowsPerMonth[m]>0) yrSeen.add(mYr[m]);
  if(!yrSeen.size) for(let i=0;i<n;i++) yrSeen.add(mYr[mIdx[i]]);
  const allYears=[...yrSeen].sort((a,b)=>a-b);
  q.yearLabels=[];
  if(allYears.length>=2){
    const useBit=allYears.length<=30;
    const yrPos=new Map(allYears.map((y,idx)=>[y,idx]));
    const yrBit=useBit?new Uint32Array(span):null;
    if(useBit) for(let m=0;m<span;m++){ const p=yrPos.get(mYr[m]); if(p!==undefined) yrBit[m]=1<<p; }
    const lastBit=useBit?(1<<(allYears.length-1)):0, firstBit=1;
    const last=allYears[allYears.length-1];
    for(const k of ['PBAND','CAT1','CAT2','FB','FREEZPOS','CONSTR','EEC','DOORS']){ const c=C[k]; if(!c||c.kind!=='cat') continue;
      let gone=[], fresh=[];
      if(useBit){
        const L=c.labels.length, masks=new Uint32Array(L), fullMask=(1<<allYears.length)-1;
        for(let i=0;i<n;i++) if(U[i]>0) masks[c.codes[i]]|=yrBit[mIdx[i]];
        for(let cd=0;cd<L;cd++){
          const mk=masks[cd]; if(!mk||mk===fullMask) continue;
          const l=String(c.labels[cd]); if(l===EMPTY||/DIV|#/.test(l)) continue;
          if(!(mk&lastBit)) gone.push([cd,mk]);
          else if(!(mk&firstBit)) fresh.push([cd,mk]);
        }
        if(!gone.length||!fresh.length) continue;
        const grp=list=>{ const m=new Map(); list.forEach(([cd,mk])=>{ const ys=[]; for(let yi=0;yi<allYears.length;yi++) if(mk&(1<<yi)) ys.push(allYears[yi]); const key=ys.join('、'); if(!m.has(key)) m.set(key,[]); m.get(key).push(String(c.labels[cd])); }); return [...m].map(([years,labels])=>({years,labels:labels.sort(natCmp)})); };
        q.yearLabels.push({key:k,groups:grp(gone).concat(grp(fresh))});
      }else{
        const ys=new Map(); for(let i=0;i<n;i++){ if(!(U[i]>0)) continue; const cd=c.codes[i]; let st=ys.get(cd); if(!st){ st=new Set(); ys.set(cd,st); } st.add(yr(i)); }
        const part=[...ys].filter(([cd,st])=>{ const l=String(c.labels[cd]); return st.size<allYears.length&&l!==EMPTY&&!/DIV|#/.test(l); });
        gone=part.filter(([,st])=>!st.has(last)); fresh=part.filter(([,st])=>st.has(last)&&!st.has(allYears[0]));
        if(!gone.length||!fresh.length) continue;
        const grp=list=>{ const m=new Map(); list.forEach(([cd,st])=>{ const key=[...st].sort().join('、'); if(!m.has(key)) m.set(key,[]); m.get(key).push(String(c.labels[cd])); }); return [...m].map(([years,labels])=>({years,labels:labels.sort(natCmp)})); };
        q.yearLabels.push({key:k,groups:grp(gone).concat(grp(fresh))});
      }
    }
  }
  if(C.GROUP&&ds.dcols&&ds.dcols.GROUPF&&C.BRAND){ const e=C.GROUP.labels.indexOf(EMPTY);
    if(e>=0){ const byY=new Map(), byB=new Map(), G=ds.dcols.GROUPF; for(let i=0;i<n;i++){ if(C.GROUP.codes[i]!==e) continue; const y=yr(i), w=U[i]>0?U[i]:0; const a=byY.get(y)||{rows:0,units:0}; a.rows++; a.units+=w; byY.set(y,a);
        const b=lab(C.BRAND,i); const x=byB.get(b)||{units:0,group:String(G.labels[G.codes[i]])}; x.units+=w; byB.set(b,x); }
      if(byY.size) q.groupFill={byYear:allYears.map(y=>({year:y,rows:(byY.get(y)||{}).rows||0,units:(byY.get(y)||{}).units||0})),brands:byB.size,top:[...byB].sort((p,q2)=>q2[1].units-p[1].units).slice(0,5).map(([brand,x])=>({brand,group:x.group}))}; } }
  /* 同一型号、同月、同市场的几行属性互相矛盾（门数 / 冷冻位置 / 宽度 / 高度不同）；汇总型号占多少 */
  if(C.MODEL){
    const MC=C.MODEL, MK=CC, attr=['DOORS','FREEZPOS','WIDTH','HEIGHT'].filter(k=>C[k]);
    const attrCols=attr.map(k=>C[k].kind==='num'?C[k].vals:C[k].codes), aLen=attrCols.length;
    const mktLen=MK?Math.max(1,MK.labels.length):1;
    const useIntKey=(MC.labels.length*span*mktLen)<9e15;
    const mcCodes=MC.codes, mkCodes=MK?MK.codes:null;
    const first=new Map(), by=new Map(); let rows=0;
    for(let i=0;i<n;i++){
      const mc=mcCodes[i], mi=mIdx[i], mk=mkCodes?mkCodes[i]:0;
      const key=useIntKey?((mc*span+mi)*mktLen+mk):(mc+'|'+mi+'|'+mk);
      const fi=first.get(key);
      if(fi===undefined){ first.set(key,i); continue; }
      let diff=false;
      for(let a=0;a<aLen;a++){
        const arr=attrCols[a], v1=arr[fi], v2=arr[i];
        if(v1!==v2&&!(v1!==v1&&v2!==v2)){ diff=true; break; }
      }
      if(diff){ rows++; by.set(mc,(by.get(mc)||0)+1); }
    }
    if(rows){ const AGF=Uint8Array.from(MC.labels,l=>{ const t=String(l==null?'':l).trim(); return !t||t===EMPTY||AGG_MODEL.test(t)?1:0; }); let ag=0; by.forEach((r,c)=>{ if(AGF[c]) ag+=r; });
      q.conflict={rows,models:by.size,aggShare:ag/rows,top:[...by].sort((p,q2)=>q2[1]-p[1]).slice(0,3).map(([c])=>String(MC.labels[c]))}; }
  }
  /* 疑似同一品牌的不同写法：去掉大小写、空格、连字符、重音后相同，或一个是另一个的第一个词（如 A / A FAM） */
  if(C.BRAND){ const norm=t=>String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,''), labs=C.BRAND.labels.map(String).filter(l=>l!==EMPTY&&l.trim()), g=new Map();
    labs.forEach(l=>{ const k=norm(l); if(k.length<3) return; if(!g.has(k)) g.set(k,new Set()); g.get(k).add(l); });
    const keys=new Map(labs.map(l=>[norm(l),l])); labs.forEach(l=>{ const w=l.trim().split(/\s+/); if(w.length<2) return; const k1=norm(w[0]); if(k1.length>=4&&keys.has(k1)&&g.has(norm(l))){ g.get(k1).add(l); } });
    const sets=[...g.values()].filter(x=>x.size>1).map(x=>[...x].sort());
    if(sets.length) q.brandVariants=sets.slice(0,12).concat(sets.length>12?[[`另有 ${sets.length-12} 组`]]:[]); }
  return q;
}

/* ============================== 维度（含分段、时间） ============================== */
function niceStep(x){ const p=Math.pow(10,Math.floor(Math.log10(x))); const m=x/p; return (m<1.5?1:m<3?2:m<7?5:10)*p; }
function autoBreaks(vals){
  const s=[]; const step=Math.max(1,Math.floor(vals.length/3000));
  for(let i=0;i<vals.length;i+=step){ const v=vals[i]; if(Number.isFinite(v)) s.push(v); }
  if(!s.length) return [0]; s.sort((a,b)=>a-b);
  const p5=s[Math.floor(s.length*.05)], p95=s[Math.floor(s.length*.95)];
  if(p95<=p5) return [p5];
  const st=niceStep((p95-p5)/7); const out=[]; for(let v=Math.ceil(p5/st)*st; v<=p95+1e-9&&out.length<12; v+=st) out.push(+v.toFixed(6));
  return out.length?out:[p5];
}
const fmtBin=(v,f)=>f.pct?Math.round(v*100)+'%':String(+(+v).toFixed(2));
function binsFor(key,bins){ const f=F(key); let b=(bins&&bins[key])||f.bins||'auto'; if(b==='auto') b=autoBreaks(col(key).vals); return b; }
function dim(key,off,bins){
  const f=F(key); off=f.kind==='time'?(off||0):0;
  const b=f.kind==='num'?binsFor(key,bins):null;
  const sig=key+'|'+off+'|'+(b?JSON.stringify(b):'');
  let d=CACHE.get(sig); if(d) return d;
  if(f.kind==='cat'){
    const c=col(key); const labels=c.labels;
    const ordPos=f.order?new Map(f.order.map((l,i)=>[l,i])):null;
    const cmp=ordPos?(a,b2)=>{ const pa=ordPos.has(labels[a])?ordPos.get(labels[a]):1e6, pb=ordPos.has(labels[b2])?ordPos.get(labels[b2]):1e6; return pa-pb||natCmp(labels[a],labels[b2]); }:(a,b2)=>natCmp(labels[a],labels[b2]);
    const idx=labels.map((_,i)=>i).sort(cmp);
    const rank=new Int32Array(labels.length); idx.forEach((ci,p)=>rank[ci]=p);
    d={codes:c.codes,labels,rank,ord:!!f.ord,isTime:false};
  }else if(f.kind==='time') d=timeDim(key,off);
  else d=numDim(key,f,b);
  CACHE.set(sig,d); return d;
}
function timeDim(key,off){
  const n=DS.n, mi=DS.mIdx, base=DS.baseA, y0=Math.floor(base/12), span=DS.span+12;
  const codes=new Int32Array(n); const labels=[];
  const yr=a=>Math.floor(a/12), mo=a=>a%12+1;
  const y1=yr(base+span);
  if(key==='T_M'){ for(let i=0;i<span;i++){ const a=base+i; labels.push(yr(a)+'-'+String(mo(a)).padStart(2,'0')); } for(let i=0;i<n;i++) codes[i]=mi[i]+off; }
  else if(key==='T_Y'){ for(let y=y0;y<=y1;y++) labels.push(String(y)); for(let i=0;i<n;i++) codes[i]=yr(base+mi[i]+off)-y0; }
  else if(key==='T_H'){ for(let y=y0;y<=y1;y++) labels.push(y+' H1',y+' H2'); for(let i=0;i<n;i++){ const a=base+mi[i]+off; codes[i]=(yr(a)-y0)*2+(mo(a)>6?1:0); } }
  else if(key==='T_Q'){ for(let y=y0;y<=y1;y++) for(let q=1;q<=4;q++) labels.push(y+' Q'+q); for(let i=0;i<n;i++){ const a=base+mi[i]+off; codes[i]=(yr(a)-y0)*4+Math.floor((mo(a)-1)/3); } }
  else { for(let m=1;m<=12;m++) labels.push(m+'月'); for(let i=0;i<n;i++) codes[i]=(base+mi[i])%12; }
  const rank=new Int32Array(labels.length); for(let i=0;i<labels.length;i++) rank[i]=i;
  return {codes,labels,rank,ord:true,isTime:key!=='T_MOY'};
}
function numDim(key,f,b){
  const vals=col(key).vals, n=DS.n, codes=new Int32Array(n); let labels;
  if(b&&typeof b==='object'&&!Array.isArray(b)){
    const ranges=AnyDBinning.intervals(b,key);
    labels=[...AnyDBinning.labels(ranges,v=>fmtBin(v,f)),'其他',EMPTY];
    for(let i=0;i<n;i++) codes[i]=AnyDBinning.code(vals[i],ranges,key);
    return {codes,labels,rank:Int32Array.from(labels,(_,i)=>i),ord:true,isTime:false};
  }
  if(b==='raw'){
    const uniq=new Set(); for(let i=0;i<n;i++){ const v=vals[i]; if(v===v) uniq.add(Math.round(v*10)/10); }
    const sorted=[...uniq].sort((p,q)=>p-q); const pos=new Map(sorted.map((v,i)=>[v,i]));
    labels=sorted.map(v=>fmtBin(v,f)); labels.push(EMPTY); const E=labels.length-1;
    for(let i=0;i<n;i++){ const v=vals[i]; codes[i]=v===v?pos.get(Math.round(v*10)/10):E; }
  }else{
    const br=b.slice().sort((p,q)=>p-q);
    labels=['<'+fmtBin(br[0],f)];
    for(let k=0;k<br.length-1;k++) labels.push(fmtBin(br[k],f)+'–'+fmtBin(br[k+1],f));
    labels.push('≥'+fmtBin(br[br.length-1],f)); labels.push(EMPTY); const E=labels.length-1;
    for(let i=0;i<n;i++){
      const v=vals[i]; if(!(v===v)){ codes[i]=E; continue; }
      let lo=0,hi=br.length; while(lo<hi){ const m=(lo+hi)>>1; if(br[m]<=v) lo=m+1; else hi=m; } codes[i]=lo;
    }
  }
  const rank=new Int32Array(labels.length); for(let i=0;i<labels.length;i++) rank[i]=i;
  return {codes,labels,rank,ord:true,isTime:false};
}
function globalRank(key,bins){
  const b=F(key).kind==='num'?binsFor(key,bins):null; const sig=key+'|'+JSON.stringify(b);
  if(RANKS.has(sig)) return RANKS.get(sig);
  const d=dim(key,0,bins), U=col('UNITS').vals, s=new Float64Array(d.labels.length);
  const MKC=mktCol()?mktCol().codes:null, MK=mktCode();
  for(let i=0;i<DS.n;i++){ if(MK>=0&&MKC[i]!==MK) continue; const u=U[i]; if(u>0) s[d.codes[i]]+=u; }
  const order=[...s.keys()].sort((a,c)=>s[c]-s[a]); const m=new Map(); order.forEach((c,r)=>m.set(d.labels[c],r));
  RANKS.set(sig,m); return m;
}

/* ============================== 指标 ============================== */
const AGG_LABEL={sum:'合计',wavg:'销量加权平均',avg:'简单平均',max:'最大值',min:'最小值'};
/* 安全四则算术求值器（零 eval / new Function，供自定义派生指标复用） */
function evalSafeFormula(expr,vars){
  const src=String(expr||'').trim();
  if(!src||src.length>200) return NaN;
  const toks=[];
  let p=0;
  while(p<src.length){
    const ch=src[p];
    if(/\s/.test(ch)){ p++; continue; }
    if('+-*/()'.includes(ch)){ toks.push({t:ch}); p++; continue; }
    const numM=/^\d+(?:\.\d+)?/.exec(src.slice(p));
    if(numM){ toks.push({t:'num',v:parseFloat(numM[0])}); p+=numM[0].length; continue; }
    const idM=/^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(p));
    if(idM){ toks.push({t:'id',v:idM[0].toUpperCase()}); p+=idM[0].length; continue; }
    return NaN;
  }
  let pos=0;
  const peek=()=>toks[pos];
  const parseExpr=()=>{
    let v=parseTerm();
    while(peek()&&(peek().t==='+'||peek().t==='-')){
      const op=toks[pos++].t, r=parseTerm();
      v=op==='+'?v+r:v-r;
    }
    return v;
  };
  const parseTerm=()=>{
    let v=parseUnary();
    while(peek()&&(peek().t==='*'||peek().t==='/')){
      const op=toks[pos++].t, r=parseUnary();
      v=op==='*'?v*r:(r===0?NaN:v/r);
    }
    return v;
  };
  const parseUnary=()=>{
    if(peek()&&peek().t==='+'){ pos++; return parseUnary(); }
    if(peek()&&peek().t==='-'){ pos++; return -parseUnary(); }
    return parseAtom();
  };
  const parseAtom=()=>{
    const tk=peek();
    if(!tk) return NaN;
    if(tk.t==='num'){ pos++; return tk.v; }
    if(tk.t==='id'){ pos++; const val=vars&&Object.prototype.hasOwnProperty.call(vars,tk.v)?vars[tk.v]:NaN; return Number.isFinite(val)?val:NaN; }
    if(tk.t==='('){ pos++; const v=parseExpr(); if(!peek()||peek().t!==')') return NaN; pos++; return v; }
    return NaN;
  };
  const out=parseExpr();
  return pos===toks.length&&Number.isFinite(out)?out:NaN;
}
function parseCustomMeasureId(id){
  const m=/^calc:([^:]+):([^:]+):(.+)$/.exec(String(id||''));
  if(!m) return null;
  return {label:m[1],fmt:['pct','eur0','num1','int','x1'].includes(m[2])?m[2]:'num1',expr:m[3]};
}
function measure(id){
  const U=col('UNITS').vals, E=DS.cols.EUR?DS.cols.EUR.vals:null;
  const sumM=(V,label,fmtK)=>({id,label,fmt:fmtK,share:true,additive:true,
    init:()=>({s:0}),add:(a,i)=>{ const v=V[i]; if(v===v) a.s+=v; },merge:(a,b)=>{a.s+=b.s;},val:a=>a?a.s:0});
  if(id==='units') return sumM(U,'销量','int');
  if(id==='eur'&&E) return sumM(E,'销售额','eur');
  if(id==='asp'&&E) return {id,label:'均价',fmt:'eur0',share:false,additive:false,
    init:()=>({u:0,e:0}),add:(a,i)=>{ const u=U[i],e=E[i]; if(u>0&&e===e){a.u+=u;a.e+=e;} },merge:(a,b)=>{a.u+=b.u;a.e+=b.e;},val:a=>a&&a.u>0?a.e/a.u:NaN};
  if(id==='models'||id==='brands'){
    const C=DS.cols[id==='models'?'MODEL':'BRAND'], AGF=id==='models'?aggModels():null; if(C) return {id,label:id==='models'?'在售型号数':'在售品牌数',fmt:'int',share:true,additive:false,
      init:()=>({s:new Set()}),add:(a,i)=>{ if(U[i]>0&&!(id==='models'&&AGF&&AGF[C.codes[i]])) a.s.add(C.codes[i]); },merge:(a,b)=>{ b.s.forEach(v=>a.s.add(v)); },val:a=>a?a.s.size:0};
  }
  if(id==='upm'&&DS.cols.MODEL){ const C=DS.cols.MODEL.codes, AGF=aggModels(); return {id,label:'单型号产出',fmt:'num1',share:false,additive:false,
    init:()=>({u:0,s:new Set()}),add:(a,i)=>{ const u=U[i]; if(u>0&&!(AGF&&AGF[C[i]])){a.u+=u;a.s.add(C[i]);} },merge:(a,b)=>{a.u+=b.u;b.s.forEach(v=>a.s.add(v));},val:a=>a&&a.s.size?a.u/a.s.size:NaN}; }
  if(id==='epm'&&DS.cols.MODEL&&E){ const C=DS.cols.MODEL.codes, AGF=aggModels(); return {id,label:'单型号销额',fmt:'eur',share:false,additive:false,
    init:()=>({e:0,s:new Set()}),add:(a,i)=>{ const u=U[i],e=E[i]; if(u>0&&e===e&&!(AGF&&AGF[C[i]])){a.e+=e;a.s.add(C[i]);} },merge:(a,b)=>{a.e+=b.e;b.s.forEach(v=>a.s.add(v));},val:a=>a&&a.s.size?a.e/a.s.size:NaN}; }
  if(id==='high_eec_share'&&DS.cols.EEC){ const C=DS.cols.EEC, ok=Uint8Array.from(C.labels,l=>/^[AB](\+*)?$/i.test(String(l||'').trim())?1:0);
    return {id,label:'高能效占比 (A/B级)',fmt:'pct',share:false,additive:false,
      init:()=>({h:0,t:0}),add:(a,i)=>{ const u=U[i]; if(u>0){ a.t+=u; if(ok[C.codes[i]]) a.h+=u; } },merge:(a,b)=>{a.h+=b.h;a.t+=b.t;},val:a=>a&&a.t>0?a.h/a.t:NaN}; }
  if(id==='large_vol_share'&&DS.cols.VOL){ const V=DS.cols.VOL.vals;
    return {id,label:'大容积占比 (≥400L)',fmt:'pct',share:false,additive:false,
      init:()=>({h:0,t:0}),add:(a,i)=>{ const u=U[i],v=V[i]; if(u>0&&v===v){ a.t+=u; if(v>=400) a.h+=u; } },merge:(a,b)=>{a.h+=b.h;a.t+=b.t;},val:a=>a&&a.t>0?a.h/a.t:NaN}; }
  if(id==='new_model_share'&&col('AGE')){ const V=col('AGE').vals;
    return {id,label:'新品销量占比 (≤12月)',fmt:'pct',share:false,additive:false,
      init:()=>({h:0,t:0}),add:(a,i)=>{ const u=U[i],v=V[i]; if(u>0&&v===v){ a.t+=u; if(v>=0&&v<=12) a.h+=u; } },merge:(a,b)=>{a.h+=b.h;a.t+=b.t;},val:a=>a&&a.t>0?a.h/a.t:NaN}; }
  if(id==='dist_yield'&&DS.cols.DWGT){ const D=DS.cols.DWGT.vals;
    return {id,label:'铺货单点产出',fmt:'num1',share:false,additive:false,
      init:()=>({u:0,ws:0,ww:0}),add:(a,i)=>{ const u=U[i],d=D[i]; if(u>0){ a.u+=u; if(d===d&&d>0){ a.ws+=d*u; a.ww+=u; } } },merge:(a,b)=>{a.u+=b.u;a.ws+=b.ws;a.ww+=b.ww;},val:a=>{ const dw=a&&a.ww>0?a.ws/a.ww:0; return dw>0?a.u/dw:NaN; }}; }
  const cm=parseCustomMeasureId(id);
  if(cm){
    const MC=DS.cols.MODEL?DS.cols.MODEL.codes:null, AGF=MC?aggModels():null;
    const BC=DS.cols.BRAND?DS.cols.BRAND.codes:null;
    const VOL=DS.cols.VOL?DS.cols.VOL.vals:null, DWGT=DS.cols.DWGT?DS.cols.DWGT.vals:null, DUNW=DS.cols.DUNW?DS.cols.DUNW.vals:null, KWH=DS.cols.KWH?DS.cols.KWH.vals:null, PI=DS.cols.PI?DS.cols.PI.vals:null;
    return {id,label:cm.label,fmt:cm.fmt,share:false,additive:false,
      init:()=>({u:0,e:0,ms:new Set(),bs:new Set(),volS:0,volW:0,dwS:0,dwW:0,duS:0,duW:0,kwS:0,kwW:0,piS:0,piW:0}),
      add:(a,i)=>{ const u=U[i]; if(!(u>0)) return; a.u+=u; if(E&&E[i]===E[i]) a.e+=E[i];
        if(MC&&!(AGF&&AGF[MC[i]])) a.ms.add(MC[i]); if(BC) a.bs.add(BC[i]);
        if(VOL&&VOL[i]===VOL[i]){ a.volS+=VOL[i]*u; a.volW+=u; }
        if(DWGT&&DWGT[i]===DWGT[i]){ a.dwS+=DWGT[i]*u; a.dwW+=u; }
        if(DUNW&&DUNW[i]===DUNW[i]){ a.duS+=DUNW[i]*u; a.duW+=u; }
        if(KWH&&KWH[i]===KWH[i]){ a.kwS+=KWH[i]*u; a.kwW+=u; }
        if(PI&&PI[i]===PI[i]){ a.piS+=PI[i]*u; a.piW+=u; }
      },
      merge:(a,b)=>{ a.u+=b.u; a.e+=b.e; b.ms.forEach(v=>a.ms.add(v)); b.bs.forEach(v=>a.bs.add(v));
        a.volS+=b.volS; a.volW+=b.volW; a.dwS+=b.dwS; a.dwW+=b.dwW; a.duS+=b.duS; a.duW+=b.duW; a.kwS+=b.kwS; a.kwW+=b.kwW; a.piS+=b.piS; a.piW+=b.piW; },
      val:a=>{ if(!a||!(a.u>0)) return NaN;
        const vars={UNITS:a.u,EUR:a.e,ASP:a.u>0?a.e/a.u:NaN,MODELS:a.ms.size,BRANDS:a.bs.size,UPM:a.ms.size?a.u/a.ms.size:NaN,EPM:a.ms.size?a.e/a.ms.size:NaN,
          VOL:a.volW?a.volS/a.volW:NaN,DWGT:a.dwW?a.dwS/a.dwW:NaN,DUNW:a.duW?a.duS/a.duW:NaN,KWH:a.kwW?a.kwS/a.kwW:NaN,PI:a.piW?a.piS/a.piW:NaN};
        return evalSafeFormula(cm.expr,vars);
      }};
  }
  const p=String(id).split(':'); const agg=p[0], key=p.slice(1).join(':');
  const c=col(key);
  if(c&&c.kind==='num'&&AGG_LABEL[agg]){
    const V=c.vals, fl=String((F(key)||{}).sl||key).replace(/段$/,'');
    if(agg==='sum') return Object.assign(sumM(V,`${fl}（合计）`,'num1'),{id});
    if(agg==='wavg') return {id,label:`${fl}（销量加权平均）`,fmt:AnyDBinning.isDimension(key)?'cm':'num1',share:false,additive:false,
      init:()=>({w:0,s:0}),add:(a,i)=>{ const v=V[i],w=U[i]; if(v===v&&w>0){a.s+=v*w;a.w+=w;} },merge:(a,b)=>{a.s+=b.s;a.w+=b.w;},val:a=>a&&a.w>0?a.s/a.w:NaN};
    if(agg==='avg') return {id,label:`${fl}（简单平均）`,fmt:AnyDBinning.isDimension(key)?'cm':'num1',share:false,additive:false,
      init:()=>({c:0,s:0}),add:(a,i)=>{ const v=V[i]; if(v===v){a.s+=v;a.c++;} },merge:(a,b)=>{a.s+=b.s;a.c+=b.c;},val:a=>a&&a.c?a.s/a.c:NaN};
    const mx=agg==='max';
    return {id,label:`${fl}（${AGG_LABEL[agg]}）`,fmt:AnyDBinning.isDimension(key)?'cm':'num1',share:false,additive:false,
      init:()=>({v:NaN}),add:(a,i)=>{ const v=V[i]; if(v===v&&(!(a.v===a.v)||(mx?v>a.v:v<a.v))) a.v=v; },merge:(a,b)=>{ if(b.v===b.v&&(!(a.v===a.v)||(mx?b.v>a.v:b.v<a.v))) a.v=b.v; },val:a=>a?a.v:NaN};
  }
  return measure('units');
}
const MEAS_UI=[
  ['规模',[['units','销量'],['eur','销售额']]],
  ['价格',[['asp','均价'],['wavg:PI','价格指数（销量加权）'],['wavg:PL','每升价格（销量加权）']]],
  ['产品线',[['models','在售型号数'],['brands','在售品牌数'],['upm','单型号产出'],['epm','单型号销额']]],
  ['派生效率与结构',[['high_eec_share','高能效占比 (A/B级)'],['large_vol_share','大容积占比 (≥400L)'],['new_model_share','新品销量占比 (≤12月)'],['dist_yield','铺货单点产出']]],
  ['规格（销量加权平均）',[['wavg:VOL','平均总容积'],['wavg:VOLFRIG','平均冷藏容积'],['wavg:VOLFRZ','平均冷冻容积'],['wavg:HEIGHT','平均高度'],['wavg:WIDTH','平均宽度'],['wavg:DEPTH','平均深度'],['wavg:KWH','平均年耗电'],['wavg:NOISEDB','平均噪音'],['wavg:AGE','平均上市月龄']]],
  ['分销与其他',[['wavg:DUNW','D.UNW. SALES（销量加权）'],['wavg:DWGT','D.WGT. SALES（销量加权）']]],
  ['自定义',[['custom','自定义…']]],
];
function measureAvailable(id){
  if(id==='custom') return true;
  if(id==='units') return true;
  if(id==='eur'||id==='asp') return !!DS.cols.EUR;
  if(id==='models'||id==='upm') return !!DS.cols.MODEL;
  if(id==='epm') return !!(DS.cols.MODEL&&DS.cols.EUR);
  if(id==='brands') return !!DS.cols.BRAND;
  if(id==='high_eec_share') return !!DS.cols.EEC;
  if(id==='large_vol_share') return !!DS.cols.VOL;
  if(id==='new_model_share') return !!col('AGE');
  if(id==='dist_yield') return !!DS.cols.DWGT;
  if(parseCustomMeasureId(id)) return true;
  const k=id.split(':').slice(1).join(':'); return !!(col(k));
}

/* ============================== 期间 ============================== */
function lastIdx(){ return DS.span-1; }
const idxOfYM=ym=>A_(ym)-DS.baseA;
function fullYears(){
  const out=[]; const y0=Math.floor(DS.baseA/12), y1=Math.floor((DS.baseA+DS.span-1)/12);
  for(let y=y0;y<=y1;y++){ let k=0; for(let m=0;m<12;m++){ const i=y*12+m-DS.baseA; if(i>=0&&i<DS.span&&DS.rowsPerMonth[i]>0) k++; } out.push([y,k]); }
  return out;
}

function resolvePeriod(p){
  const L=lastIdx(); p=p||{k:'all'};
  const maxYM=ymOfA(DS.baseA+L), maxY=Math.floor(maxYM/100), maxM=maxYM%100;
  let lo=0,hi=L;
  const k=p.k;
  if(k==='lastyear'){ const lf=fullYears().filter(x=>x[1]===12).pop(); if(lf){ lo=idxOfYM(lf[0]*100+1); hi=idxOfYM(lf[0]*100+12); } }
  else if(/^Y\d{4}$/.test(k)){ const y=+k.slice(1); lo=idxOfYM(y*100+1); hi=idxOfYM(y*100+12); }
  else if(k==='ytd'){ lo=idxOfYM(maxY*100+1); }
  else if(k==='ytdp'){ lo=idxOfYM((maxY-1)*100+1); hi=idxOfYM((maxY-1)*100+maxM); }
  else if(k==='mat'){ lo=L-11; }
  else if(k==='l3m'){ lo=L-2; }
  else if(k==='lm'){ lo=L; }
  else if(k==='custom'&&p.from&&p.to){ lo=idxOfYM(p.from); hi=idxOfYM(p.to); }
  lo=Math.max(0,Math.min(lo,L)); hi=Math.max(0,Math.min(hi,L)); if(lo>hi){ const t=lo; lo=hi; hi=t; }
  return [lo,hi];
}
const periodText=(lo,hi)=>lo===hi?ymText(ymOfA(DS.baseA+lo)):`${ymText(ymOfA(DS.baseA+lo))} – ${ymText(ymOfA(DS.baseA+hi))}`;

/* ============================== 聚合引擎 ============================== */
/* 筛选两种：values（类别/分段标签，含或排除）与 range（数值字段按原始值取区间，min/max 为 null = 不限）。
   scope：both = 统计范围（分子分母都筛）；num = 关注对象（只筛分子，统计范围不变） */
function filterActive(f){
  const fd=F(f.key); if(!fd) return false;
  if(f.type==='range') return fd.kind==='num'&&(f.min!=null||f.max!=null);
  return !!(f.values&&f.values.length);
}
function filterSpecs(cfg,off,skipKey){
  const fb=[],fn=[], B=withRangeBins(cfg).bins;   // 和图表用同一套分段（区间条件会改变分段）
  for(const f of cfg.filters||[]){
    if(!filterActive(f)||f.key===skipKey) continue;
    let spec;
    if(f.type==='range') spec={vals:col(f.key).vals,lo:f.min==null?-Infinity:AnyDBinning.precision(f.key,+f.min),hi:f.max==null?Infinity:AnyDBinning.precision(f.key,+f.max),dimension:AnyDBinning.isDimension(f.key)};
    else{
      const d=dim(f.key,off,B), set=new Set(f.values.map(String)), allow=new Uint8Array(d.labels.length);
      d.labels.forEach((l,c)=>{ const inn=set.has(String(l)); allow[c]=f.exclude?(inn?0:1):(inn?1:0); });
      spec={codes:d.codes,allow};
    }
    (f.scope==='num'?fn:fb).push(spec);
  }
  return {fb,fn};
}
const pass=(f,i)=>{if(f.allow)return f.allow[f.codes[i]]===1;const v=f.dimension?AnyDBinning.precision('WIDTH',f.vals[i]):f.vals[i];return v>=f.lo&&v<=f.hi;};
function aggregate(cfg,M,lo,hi,off){
  const n=DS.n, mi=DS.mIdx, U=col('UNITS').vals, EV=DS.cols.EUR?DS.cols.EUR.vals:null;
  const X=cfg.x?dim(cfg.x,off,cfg.bins):null, S=cfg.s?dim(cfg.s,off,cfg.bins):null;
  const {fb,fn}=filterSpecs(cfg,off);
  const NS=S?S.labels.length:1, xc=X?X.codes:null, sc=S?S.codes:null;
  const cell=new Map(),nX=new Map(),nS=new Map(),dX=new Map(),dS=new Map(),uX=new Map(),uS=new Map(),eX=new Map(),eS=new Map();
  const nT=M.init(), dT=M.init();
  const get=(m,k)=>{ let a=m.get(k); if(!a){ a=M.init(); m.set(k,a); } return a; };
  const MKC=mktCol()?mktCol().codes:null, MK=mktCode();
  outer: for(let i=0;i<n;i++){
    const m=mi[i]; if(m<lo||m>hi) continue;
    if(MK>=0&&MKC[i]!==MK) continue;
    for(let j=0;j<fb.length;j++){ if(!pass(fb[j],i)) continue outer; }
    const x=xc?xc[i]:0, s=sc?sc[i]:0;
    M.add(get(dX,x),i); M.add(get(dS,s),i); M.add(dT,i);
    for(let j=0;j<fn.length;j++){ if(!pass(fn[j],i)) continue outer; }
    M.add(get(cell,x*NS+s),i); M.add(get(nX,x),i); M.add(get(nS,s),i); M.add(nT,i);
    const u=U[i]; if(u>0){ uX.set(x,(uX.get(x)||0)+u); uS.set(s,(uS.get(s)||0)+u); if(EV&&EV[i]===EV[i]){ eX.set(x,(eX.get(x)||0)+EV[i]); eS.set(s,(eS.get(s)||0)+EV[i]); } }
  }
  return {X,S,NS,cell,nX,nS,dX,dS,uX,uS,eX,eS,nT,dT,hasNum:fn.length>0};
}
function chooseList(D,nMap,dMap,uMap,M,top,sort,isS,hasNum,ownDen,allow,eMap){
  if(!D) return {codes:[0],labels:[null]};
  const keys=new Set(nMap.keys()); if(hasNum) dMap.forEach((_,k)=>keys.add(k));
  let codes=[...keys];
  if(allow){ codes=codes.filter(c=>allow.has(c)); if(allow.isPick) top=0; }   // 自选：只显示勾选的项；被条件限定：在限定范围内再取前 N
  // 关注对象在别的字段上时（如 集团=Haier、按品牌分组），无序字段里分子为空的项（其他集团的品牌）不显示；有序字段（分类、月份、分段）保留 0 便于对比
  if(hasNum&&!D.ord&&!D.isTime) codes=codes.filter(c=>nMap.has(c));
  const total=codes.length;
  const v=c=>{ const a=nMap.get(c); const x=a?M.val(a):(M.additive?0:NaN); if(!ownDen) return x; const d=dMap.get(c), dv=d?M.val(d):0; return dv>0?x/dv:0; };
  const score=c=>M.additive?v(c):(uMap.get(c)||0);
  const natural=sort==='label'||(sort==='auto'&&D.ord);
  let fold=false;
  if(D.isTime){
    codes.sort((a,b)=>D.rank[a]-D.rank[b]);
    if(isS&&top>0&&codes.length>top) codes=codes.slice(-top);
  }else{
    const foldable=!D.ord||codes.length>40;
    if(top>0&&codes.length>top&&foldable){ codes.sort((a,b)=>score(b)-score(a)); codes=codes.slice(0,top); fold=true; }
    const asp=c=>{ const u=uMap.get(c)||0; return u>0&&eMap?(eMap.get(c)||0)/u:Infinity; };
    if(sort==='asp'&&eMap&&eMap.size) codes.sort((a,b)=>asp(a)-asp(b)||D.rank[a]-D.rank[b]);   // 按均价从低到高
    else if(natural) codes.sort((a,b)=>D.rank[a]-D.rank[b]);
    else codes.sort((a,b)=>(v(b)||0)-(v(a)||0));
  }
  if(fold) codes.push(-1);
  return {codes,labels:codes.map(c=>c<0?OTHER:String(D.labels[c])),total};
}
function shapeIt(A,sel,M,show){
  const xs=sel.x.codes, ss=sel.s.codes, NX=xs.length, NS=ss.length;
  const ix=new Map(xs.map((c,i)=>[c,i])), is=new Map(ss.map((c,i)=>[c,i]));
  const ox=ix.has(-1)?ix.get(-1):-1, os=is.has(-1)?is.get(-1):-1;
  const mx=c=>ix.has(c)?ix.get(c):ox, ms=c=>is.has(c)?is.get(c):os;
  const mk=k=>Array.from({length:k},()=>M.init());
  const C=mk(NX*NS), NXm=mk(NX), DXm=mk(NX), NSm=mk(NS), DSm=mk(NS);
  for(const [k,acc] of A.cell){ const x=Math.floor(k/A.NS), s=k-x*A.NS; const a=mx(x), b=ms(s); if(a<0||b<0) continue; M.merge(C[a*NS+b],acc); }
  for(const [x,acc] of A.nX){ const a=mx(x); if(a>=0) M.merge(NXm[a],acc); }
  for(const [x,acc] of A.dX){ const a=mx(x); if(a>=0) M.merge(DXm[a],acc); }
  for(const [s,acc] of A.nS){ const b=ms(s); if(b>=0) M.merge(NSm[b],acc); }
  for(const [s,acc] of A.dS){ const b=ms(s); if(b>=0) M.merge(DSm[b],acc); }
  const den=(a,b)=>show==='pct_total'?A.dT:show==='pct_x'?(a>=0?DXm[a]:A.dT):(b>=0?DSm[b]:A.dT);
  const dv=(num,a,b)=>{ const v=M.val(num); if(show==='value') return v; const d=M.val(den(a,b)); return d>0?v/d:(v===0?0:NaN); };
  const v=[],raw=[];
  for(let a=0;a<NX;a++){ v.push([]); raw.push([]); for(let b=0;b<NS;b++){ v[a].push(dv(C[a*NS+b],a,b)); raw[a].push(M.val(C[a*NS+b])); } }
  return {v,raw,vx:NXm.map((x,a)=>dv(x,a,-1)),vs:NSm.map((s,b)=>dv(s,-1,b)),vt:dv(A.nT,-1,-1),
    rawx:NXm.map(x=>M.val(x)),raws:NSm.map(s=>M.val(s)),rawt:M.val(A.nT)};
}
function compute(cfg){
  cfg=withRangeBins(cfg);
  const M=measure(cfg.measure); const notes=[];
  let show=cfg.show||'value';
  if(show!=='value'&&!M.share){ notes.push('该指标不支持份额，已显示数值'); show='value'; }
  if(show==='pct_s'&&!cfg.s) show='pct_total';
  const [lo,hi]=resolvePeriod(cfg.period);
  const A=aggregate(cfg,M,lo,hi,0);
  const noAgg=(role,D,set)=>{ if(cfg[role]!=='MODEL'||!D||!aggModelAny()) return set; const f=aggModels(), out=new Set();   // 3.11.0：按型号分组时不放汇总型号
    if(set){ set.forEach(c=>{ if(!f[c]) out.add(c); }); out.isPick=set.isPick; } else for(let c=0;c<D.labels.length;c++) if(!f[c]) out.add(c);
    let ex=0, nm=new Set(); (role==='x'?A.dX:A.dS).forEach((a,c)=>{ if(f[c]){ const v=M.val(a); if(Number.isFinite(v)&&v>0){ ex+=v; nm.add(String(D.labels[c])); } } });
    const t=M.val(A.dT); if(ex>0) notes.push(`已排除汇总型号 ${[...nm].slice(0,3).join('、')}（不是一个真实型号，${M.additive&&t>0?`占统计范围${M.label} ${(ex/t*100).toFixed(1)}%，`:''}照常计入合计和品牌、分类）`);
    return out; };
  const sel={x:chooseList(A.X,A.nX,A.dX,A.uX,M,cfg.x?(+cfg.topX||0):0,cfg.sort||'auto',false,A.hasNum,show==='pct_x'&&A.hasNum,noAgg('x',A.X,allowSet(cfg,'x',A.X)),A.eX),
             s:chooseList(A.S,A.nS,A.dS,A.uS,M,cfg.s?(cfg.topS==null||cfg.topS===''?8:+cfg.topS||0):0,cfg.sort||'auto',true,A.hasNum,show==='pct_s'&&A.hasNum,noAgg('s',A.S,allowSet(cfg,'s',A.S)),A.eS)};
  const cur=shapeIt(A,sel,M,show);
  let prev=null, prevOk=true;
  const cmp=compareInfo(cfg,lo,hi);
  if(cmp){
    if(lo-cmp.off<0){ prevOk=false; notes.push(`${cmp.base}数据不完整`); }
    if(hi-cmp.off>=0){ const P=aggregate(cfg,M,lo-cmp.off,hi-cmp.off,cmp.off); prev=shapeIt(P,sel,M,show); }
  }
  return {cfg,M,show,lo,hi,sel,cur,prev,prevOk,A,notes,cmp};
}
/* 分组/分色只显示哪些项：① 用户自选（cfg.pick.x / pick.s 存标签）；② 该字段上有「包含/排除」条件时，只留通过条件的值（避免关注对象之外的项显示成 0） */
function allowSet(cfg,role,D){
  const key=cfg[role]; if(!key||!D) return null;
  let set=null;
  const pick=cfg.pick&&cfg.pick[role];
  if(pick&&pick.length){ const want=new Set(pick.map(String)); set=new Set(); D.labels.forEach((l,c)=>{ if(want.has(String(l))) set.add(c); }); set.isPick=true; }
  for(const f of cfg.filters||[]){
    if(f.key!==key||!filterActive(f)) continue;
    if(f.type==='range'){
      const fd=F(key); if(!fd||fd.kind!=='num') continue;
      const b=binsFor(key,cfg.bins); if(!Array.isArray(b)) continue;   // 原值模式不处理
      const br=b.slice().sort((p,q)=>p-q), mn=f.min==null?-Infinity:+f.min, mx=f.max==null?Infinity:+f.max, ok=new Set();
      for(let c=0;c<=br.length;c++){ const lo=c===0?-Infinity:br[c-1], hi=c===br.length?Infinity:br[c]; if(lo<=mx&&hi>mn) ok.add(c); }
      { const was=set&&set.isPick; set=set?new Set([...set].filter(c=>ok.has(c))):ok; if(was) set.isPick=true; } continue;
    }
    const vs=new Set(f.values.map(String)), ok=new Set();
    D.labels.forEach((l,c)=>{ if(vs.has(String(l))!==!!f.exclude) ok.add(c); });
    const was=set&&set.isPick; set=set?new Set([...set].filter(c=>ok.has(c))):ok; if(was) set.isPick=true;
  }
  return set;
}
/* 对比口径：同比 = 平移 12 个月；环比 = 横轴/细分是月·季·半年·年时逐期比（平移 1/3/6/12 个月），否则和紧挨着的上一段等长期间比 */
const TIME_GRAN={T_M:1,T_Q:3,T_H:6,T_Y:12};
function compareInfo(cfg,lo,hi){
  const c=cfg.compare; if(!c||c==='none') return null;
  if(c==='yoy') return {kind:'yoy',off:12,label:'同比',base:'去年同期'};
  const g=TIME_GRAN[cfg.x]||TIME_GRAN[cfg.s];
  return {kind:'mom',off:g||(hi-lo+1),label:'环比',base:g?'上一期':'上一段同长期间'};
}
function kpiCalc(cfg,lo,hi,off){
  const n=DS.n, mi=DS.mIdx, U=col('UNITS').vals, E=DS.cols.EUR?DS.cols.EUR.vals:null;
  const MC=DS.cols.MODEL?DS.cols.MODEL.codes:null, BC=DS.cols.BRAND?DS.cols.BRAND.codes:null, AGF=aggModels();
  const {fb,fn}=filterSpecs(cfg,off);
  const MKC=mktCol()?mktCol().codes:null, MK=mktCode();
  let u=0,e=0,mu=0,me=0,du=0,de=0; const ms=new Set(), bs=new Set();
  outer: for(let i=0;i<n;i++){
    const m=mi[i]; if(m<lo||m>hi) continue;
    if(MK>=0&&MKC[i]!==MK) continue;
    const ui=U[i]>0?U[i]:0, ei=E&&E[i]===E[i]?E[i]:0;
    mu+=ui; me+=ei;
    for(const f of fb) if(!pass(f,i)) continue outer;
    du+=ui; de+=ei;
    for(const f of fn) if(!pass(f,i)) continue outer;
    u+=ui; e+=ei; if(ui>0){ if(MC&&!(AGF&&AGF[MC[i]])) ms.add(MC[i]); if(BC) bs.add(BC[i]); }
  }
  return {u,e,du,de,mu,me,asp:u>0?e/u:NaN,models:ms.size,brands:bs.size,shU:mu>0?u/mu:NaN,shE:me>0?e/me:NaN,dshU:du>0?u/du:NaN,dshE:de>0?e/de:NaN,
    hasNum:fn.length>0,hasBoth:fb.length>0,hasAny:fb.length+fn.length>0};
}

/* ---------- 筛选面板用：值分布（销量占比）与数值直方图。统计范围 = 期间 + 市场 + 其他统计范围条件（不含该字段自身的条件） ---------- */
function scopeRows(cfg,skipKey,fn){
  const [lo,hi]=resolvePeriod(cfg.period), n=DS.n, mi=DS.mIdx, U=col('UNITS').vals;
  const {fb}=filterSpecs(cfg,0,skipKey);
  const MKC=mktCol()?mktCol().codes:null, MK=mktCode();
  outer: for(let i=0;i<n;i++){
    const m=mi[i]; if(m<lo||m>hi) continue;
    if(MK>=0&&MKC[i]!==MK) continue;
    for(let j=0;j<fb.length;j++){ if(!pass(fb[j],i)) continue outer; }
    const u=U[i]; if(u>0) fn(i,u);
  }
}
function valueShares(cfg,key){
  const d=dim(key,0,withRangeBins(cfg).bins), cnt=new Float64Array(d.labels.length); let tot=0;
  scopeRows(cfg,key,(i,u)=>{ cnt[d.codes[i]]+=u; tot+=u; });
  return {d,cnt,tot};
}
const SLIDER_STEP={HEIGHT:5,WIDTH:5,DEPTH:5,VOL:10,VOLFRIG:10,VOLFRZ:10,PRICE:50,ASP:50,KWH:10};
const FILTER_STEP={HEIGHT:.1,WIDTH:.1,DEPTH:.1};
const DOMAIN=new Map();
/* 数值字段既做分组/区分、又有区间条件时：按区间重新切段（步长同滑条，最多约 10 段），用户在设置里手动改过分段则以用户为准 */
function rangeBreaks(key,min,max){
  const dm=numDomain(key), lo=min!=null?+min:dm.lo, hi=max!=null?+max:dm.hi, base=SLIDER_STEP[key]||dm.step;
  if(!(hi>lo)) return [lo];
  let step=base; for(const m of [1,2,4,10,20,40,100]){ step=base*m; if((hi-lo)/step<=10) break; }
  const br=[]; for(let b=lo; b<hi-1e-9&&br.length<60; b=+(b+step).toFixed(6)) br.push(+b.toFixed(6));
  if(max!=null&&br.length) br.push(+(hi+1e-6).toFixed(7));   // 有上限时最后一段收在上限（含上限值），标签显示「85–90」而不是「≥85」
  return br.length?br:[lo];
}
function withRangeBins(cfg){
  let bins=null;
  for(const role of ['x','s']){
    const key=cfg[role], fd=key&&F(key); if(!fd||fd.kind!=='num'||(cfg.bins&&cfg.bins[key])) continue;
    const f=(cfg.filters||[]).find(x=>x.key===key&&x.type==='range'&&filterActive(x)); if(!f) continue;
    bins=bins||Object.assign({},cfg.bins); bins[key]=rangeBreaks(key,f.min,f.max);
  }
  return bins?Object.assign({},cfg,{bins}):cfg;
}
function numDomain(key){
  if(DOMAIN.has(key)) return DOMAIN.get(key);
  const v=col(key)?.vals||[], dimension=AnyDBinning.isDimension(key);
  let lo=Infinity,hi=-Infinity,count=0;
  // 完整扫描且缓存；不抽样、不裁剪极值、不为常数列虚构范围。
  for(const raw of v){if(!Number.isFinite(raw))continue;const x=dimension?AnyDBinning.precision(key,raw):raw;lo=Math.min(lo,x);hi=Math.max(hi,x);count++;}
  const out={lo:count?lo:null,hi:count?hi:null,step:FILTER_STEP[key]||(count&&hi>lo?niceStep((hi-lo)/100):1),count,missing:v.length-count};
  DOMAIN.set(key,out); return out;
}
function numericRangeError(key,min,max){
  if(F(key)?.kind!=='num')return '该字段不是数值字段';
  const dm=numDomain(key);
  if(min==null&&max==null)return '';
  if(!dm.count)return '该字段没有有效数值，无法设置范围';
  for(const v of [min,max])if(v!=null){
    if(String(v).trim()===''||!Number.isFinite(+v))return '范围必须填写有效数字';
    if(AnyDBinning.isDimension(key)&&Math.abs(+v*10-Math.round(+v*10))>1e-7)return '尺寸最多一位小数（0.1 cm）';
    if(+v<dm.lo||+v>dm.hi)return `范围必须在 ${dm.lo}–${dm.hi} 内`;
  }
  if(min!=null&&max!=null&&+min>+max)return '下限不能大于上限';
  return '';
}
function histogram(cfg,key,nb){
  const dm=numDomain(key), V=col(key).vals, h=new Float64Array(nb), w=(dm.hi-dm.lo)/nb; let tot=0;
  scopeRows(cfg,key,(i,u)=>{ const raw=V[i]; if(!Number.isFinite(raw)) return;const v=AnyDBinning.precision(key,raw);let b=w>0?Math.floor((v-dm.lo)/w):0;if(b<0)b=0;if(b>=nb)b=nb-1;h[b]+=u;tot+=u; });
  return {h,tot,dm};
}

/* ---------- 型号榜：在「关注对象」范围内（期间+市场+全部筛选+可选的限定条件）按型号汇总 ---------- */
function modelRank(cfg,extra){
  const C=DS.cols; if(!C.MODEL) return null;
  const [lo,hi]=resolvePeriod(cfg.period), n=DS.n, mi=DS.mIdx, U=col('UNITS').vals, E=C.EUR?C.EUR.vals:null, MC=C.MODEL.codes;
  const c2=Object.assign({},cfg,{filters:(cfg.filters||[]).concat(extra||[])});
  const {fb,fn}=filterSpecs(c2,0), P=filterSpecs(c2,12);
  const MKC=mktCol()?mktCol().codes:null, MK=mktCode();
  const agg=new Map(); let den=0, pden=0, eden=0, peden=0, exU=0; const AGF=aggModels(), exL=new Set();   // 3.7.0：同时算销售额分母（销额份额）和去年销售额（销额同比）
  const run=(lo2,hi2,specs,cur)=>{
    outer: for(let i=0;i<n;i++){
      const m=mi[i]; if(m<lo2||m>hi2) continue;
      if(MK>=0&&MKC[i]!==MK) continue;
      for(const f of specs.fb) if(!pass(f,i)) continue outer;
      const u=U[i]>0?U[i]:0;
      const ev=E&&E[i]===E[i]?E[i]:0;
      if(cur){ den+=u; eden+=ev; } else { pden+=u; peden+=ev; }
      for(const f of specs.fn) if(!pass(f,i)) continue outer;
      if(!(u>0)) continue;
      if(AGF&&AGF[MC[i]]){ if(cur){ exU+=u; exL.add(MC[i]); } continue; }   // 3.11.0：汇总型号不进型号榜
      let a=agg.get(MC[i]); if(!a){ if(!cur) continue; a={c:MC[i],u:0,e:0,pu:0,pe:0,best:-1,bu:0,first:Infinity,last:-1}; agg.set(MC[i],a); }
      if(cur){ a.u+=u; if(E&&E[i]===E[i]) a.e+=E[i]; if(u>a.bu){ a.bu=u; a.best=i; } if(m<a.first) a.first=m; if(m>a.last) a.last=m; }
      else { a.pu+=u; a.pe+=ev; }
    }
  };
  run(lo,hi,{fb,fn},true);
  const prevOk=lo-12>=0; if(hi-12>=0) run(lo-12,hi-12,P,false);
  const lab=(k,i)=>{ const c=col(k); if(!c) return ''; return c.kind==='cat'?c.labels[c.codes[i]]:c.vals[i]; };
  const byE=cfg.measure==='eur'&&!!E, key=byE?'e':'u';
  const rankU=new Map([...agg.values()].sort((p,q)=>q.u-p.u).map((a,r)=>[a.c,r+1])), rankE=E?new Map([...agg.values()].sort((p,q)=>q.e-p.e).map((a,r)=>[a.c,r+1])):null;
  const rows=[...agg.values()].sort((p,q)=>q[key]-p[key]).map((a,r)=>({rank:r+1,rankU:rankU.get(a.c),rankE:rankE?rankE.get(a.c):null,model:C.MODEL.labels[a.c],brand:lab('BRAND',a.best),group:lab(DS.dcols.GROUPF?'GROUPF':'GROUP',a.best),
    seg:DS.dcols.SEG?DS.dcols.SEG.labels[DS.dcols.SEG.codes[a.best]]:lab('CAT1',a.best),segg:DS.dcols.SEGG?DS.dcols.SEGG.labels[DS.dcols.SEGG.codes[a.best]]:'',fb:lab('FB',a.best),
    width:lab('WIDTH',a.best),height:lab('HEIGHT',a.best),vol:lab('VOL',a.best),eec:lab('EEC',a.best),launch:DS.dcols.LAUNCHY?DS.dcols.LAUNCHY.labels[DS.dcols.LAUNCHY.codes[a.best]]:'',
    u:a.u,e:E?a.e:NaN,pu:prevOk?a.pu:NaN,pe:E&&prevOk?a.pe:NaN,asp:a.u>0&&E?a.e/a.u:NaN,share:den>0?a.u/den:NaN,gr:prevOk&&a.pu>0?a.u/a.pu-1:NaN,isNew:prevOk&&!(a.pu>0),
    eshare:E&&eden>0?a.e/eden:NaN,egr:E&&prevOk&&a.pe>0?a.e/a.pe-1:NaN,
    shareChg:prevOk&&den>0&&pden>0?(a.u/den)-(a.pu/pden):NaN,
    eshareChg:E&&prevOk&&eden>0&&peden>0?(a.e/eden)-(a.pe/peden):NaN,
    pidx:E&&a.u>0&&den>0&&eden>0?(a.e/a.u)/(eden/den)*100:NaN}));   // 3.8.0：型号价格指数 = 型号均价 ÷ 统计范围均价 × 100（= 销额份额 ÷ 销量份额 × 100）
  return {rows,den,eden:E?eden:NaN,prevOk,measure:byE?'eur':'units',hasE:!!E,excluded:exU>0?{labels:[...exL].map(c=>String(C.MODEL.labels[c])),units:exU,share:den>0?exU/den:NaN}:null};
}

/* 型号榜迷你走势：每个型号近 n 个月的销量（一次扫描） */
/* 3.9.0：首位度 = 第一名 ÷ 第二名（按 rankKey 排名，只用统计范围的条件，不受关注对象影响；按销售额时用销售额，否则用销量）。
   「其余合计」「(空)」、other / others 等不是真实品牌的项不参与排名。byX：按当前分组逐组算（每个分类一个首位度）。 */
const PRIM_SKIP=/^(other|others|otros|otras|autres|altri|andere|sonstige|n\.?\s?a\.?|n\/a|unknown|not applicable|#div\/0!|trade ?brands?|private ?labels?|own ?brands?|store ?brands?|distributor ?brands?)$/i;   // 3.11.0：零售商自有品牌合计（TRADEBRAND 等）不是一个品牌，不参与首位度排名
const PRIM_KEYS=['GROUPF','GROUP','BRAND'];
/* 3.11.0：汇总型号（如 TRADEBRAND 下的「TRADE MODEL」，一行里属性互相矛盾，不是一个真实型号）。型号层面的指标（型号榜、型号数、单型号产出、按型号分组的图）不算它；
   它的销量照常计入统计范围合计、品牌 / 分类等其他维度 */
const AGG_MODEL=/^(trade ?models?|other ?models?|others?|private ?label( ?models?)?|n\.?\s?a\.?|n\/a|unknown|not applicable)$/i;
let AGG_CACHE=null;
function aggModels(){ const C=DS&&DS.cols&&DS.cols.MODEL; if(!C) return null; if(AGG_CACHE&&AGG_CACHE.labels===C.labels) return AGG_CACHE.flag;
  const f=Uint8Array.from(C.labels,l=>{ const t=String(l==null?'':l).trim(); return !t||t===EMPTY||AGG_MODEL.test(t)?1:0; }); AGG_CACHE={labels:C.labels,flag:f,any:f.some(Boolean)}; return f; }
const aggModelAny=()=>{ aggModels(); return !!(AGG_CACHE&&AGG_CACHE.any); };
function primacyStats(cfg,rankKey,off,byX){
  off=off||0; const R=F(rankKey)?dim(rankKey,0,cfg.bins):null; if(!R) return null;
  const X=byX&&cfg.x?dim(cfg.x,off,cfg.bins):null;
  const [lo0,hi0]=resolvePeriod(cfg.period), lo=lo0-off, hi=hi0-off; if(lo<0||hi<0) return null;
  const {fb}=filterSpecs(cfg,off), U=col('UNITS').vals, byE=cfg.measure==='eur'&&!!DS.cols.EUR, E=byE?DS.cols.EUR.vals:null;
  const MKC=mktCol()?mktCol().codes:null, MK=mktCode(), mi=DS.mIdx, by=new Map();
  outer: for(let i=0;i<DS.n;i++){ const m=mi[i]; if(m<lo||m>hi) continue; if(MK>=0&&MKC[i]!==MK) continue;
    for(const f of fb) if(!pass(f,i)) continue outer;
    const u=U[i]; if(!(u>0)) continue; const v=E?(E[i]===E[i]?E[i]:0):u, xc=X?X.codes[i]:0, rc=R.codes[i];
    let g=by.get(xc); if(!g){ g=new Map(); by.set(xc,g); } let a=g.get(rc); if(!a){ a={v:0,u:0}; g.set(rc,a); } a.v+=v; a.u+=u; }
  const skip=c=>{ const l=String(R.labels[c]==null?'':R.labels[c]).trim(); return !l||l===OTHER||l===EMPTY||PRIM_SKIP.test(l); };
  const out=new Map();
  by.forEach((g,xc)=>{ let tot=0; g.forEach(x=>{ tot+=x.v; });   // 3.10.0：份额 = 占这一组（统计范围）的比重，分母含「其余 / (空) / other」
    const arr=[...g].filter(([c])=>!skip(c)).sort((p,q)=>q[1].v-p[1].v), it=k=>arr[k]?{l:String(R.labels[arr[k][0]]),v:arr[k][1].v,u:arr[k][1].u,share:tot>0?arr[k][1].v/tot:NaN}:null;
    const a=it(0), b=it(1), all=arr.map(([c,x])=>({l:String(R.labels[c]),v:x.v}));
    out.set(X?String(X.labels[xc]):'*',{first:a,second:b,ratio:a&&b&&b.v>0?a.v/b.v:(a&&a.v>0&&!(b&&b.v>0)?Infinity:NaN),n:arr.length,all}); });
  return {byE,rankKey,map:out};
}
function modelSpark(cfg,extra,n){   /* 3.7.0：cfg.measure==='eur' 时按销售额 */
  n=n||12; const C=DS.cols; if(!C.MODEL) return new Map();
  const hi=resolvePeriod(cfg.period)[1], lo=Math.max(0,hi-n+1), c2=Object.assign({},cfg,{filters:(cfg.filters||[]).concat(extra||[])}), {fb,fn}=filterSpecs(c2,0);
  const MKC=mktCol()?mktCol().codes:null, MK=mktCode(), U=col('UNITS').vals, E=cfg.measure==='eur'&&C.EUR?C.EUR.vals:null, MC=C.MODEL.codes, mi=DS.mIdx, m=new Map(), AGF=aggModels();
  outer: for(let i=0;i<DS.n;i++){ const t=mi[i]; if(t<lo||t>hi) continue; if(MK>=0&&MKC[i]!==MK) continue;
    for(const f of fb) if(!pass(f,i)) continue outer; for(const f of fn) if(!pass(f,i)) continue outer;
    const u=U[i]; if(!(u>0)||(AGF&&AGF[MC[i]])) continue; let a=m.get(MC[i]); if(!a){ a=new Float64Array(hi-lo+1); m.set(MC[i],a); } a[t-lo]+=E?(E[i]===E[i]?E[i]:0):u; }
  const out=new Map(); m.forEach((a,code)=>out.set(C.MODEL.labels[code],Array.from(a))); return out;
}

let CUR_MKT='ALL';
function mktCol(){ return DS&&DS.cols&&DS.cols.COUNTRY?DS.cols.COUNTRY:null; }
function mktCode(){ if(CUR_MKT==='ALL') return -1; const C=mktCol(); if(!C) return -1; return C.labels.indexOf(CUR_MKT); }

/* ---------- 型号信息卡：某型号的属性（取当前市场里最近一个有销量的月份那一行）+ 每月销量/销售额 ---------- */
const CARD_KEYS=['BRAND','GROUPF','GROUP','SEG','SEGG','FB','CONSTR','DOORS','DRAWERS','FREEZPOS','WIDTH','HEIGHT','DEPTH','VOL','VOLFRIG','VOLFRZ',
  'EEC','KWH','NOISEDB','NOISECLS','NOFROST','INVERTER','ICE','WATER','DISPLAY','SMART','DID','ZERO','MOUNT','FRONT','COLOR','MATERIAL','FIRST','LAUNCHY','STARS'];
function modelInfo(label){
  const C=DS.cols; if(!C.MODEL) return null;
  const code=C.MODEL.labels.indexOf(label); if(code<0) return null;
  const MC=C.MODEL.codes, U=C.UNITS.vals, E=C.EUR?C.EUR.vals:null, mi=DS.mIdx, n=DS.n, mk=mktCol(), MK=mktCode();
  const mu=new Float64Array(DS.span), me=new Float64Array(DS.span), mkts=new Set();
  let best=-1, bestM=-1, any=-1;
  for(let i=0;i<n;i++){
    if(MC[i]!==code) continue; any=i;
    if(mk) mkts.add(mk.labels[mk.codes[i]]);
    if(MK>=0&&mk.codes[i]!==MK) continue;
    const u=U[i]>0?U[i]:0; mu[mi[i]]+=u; if(E&&E[i]===E[i]) me[mi[i]]+=E[i];
    if(u>0&&mi[i]>=bestM){ bestM=mi[i]; best=i; }
  }
  if(best<0) best=any;
  const attr={};
  for(const k of CARD_KEYS){ const c=col(k); if(!c||best<0) continue; const v=c.kind==='cat'?c.labels[c.codes[best]]:c.vals[best]; if(v!==EMPTY&&v!==''&&!(typeof v==='number'&&!Number.isFinite(v))) attr[k]=v; }
  let act=0; for(let m=0;m<DS.span;m++) if(mu[m]>0) act++;
  return {mu,me,attr,markets:[...mkts].sort(natCmp),activeMonths:act};
}

/* ============================== 5.3.0 专业 BI 分析算法：PVM 量价结构归因 & 时间序列预测/异动 ============================== */
/* 数学恒等闭合：
   - 均价变化 ΔASP = P1 - P0 = aspPrice + aspMix + aspInter
   - 销额变化 ΔEUR = E1 - E0 = revVol + revPrice + revMix
   过滤 u>0 且 e>=0 的有效记录，并显式报告被隔离的负销量/缺销额行数。 */
function computePvmAttribution(cfg,dimKey){
  if(!DS||!DS.cols.EUR) return {ok:false,error:'当前数据缺少销售额（EUR）列，无法进行量·价·结构归因'};
  const [lo,hi]=resolvePeriod(cfg.period), len=hi-lo+1;
  const wantMom=cfg.compare==='mom';
  let off=wantMom?len:12, cmpLabel=wantMom?'环比':'同比';
  if(lo-off<0){
    if(!wantMom&&lo-len>=0){ off=len; cmpLabel='环比'; }
    else return {ok:false,error:`当前期间（${periodText(lo,hi)}）之前没有足够历史期用于对比归因`};
  }
  const key=dimKey&&F(dimKey)?dimKey:(F('SEG')?'SEG':F('PB')?'PB':F('GROUPF')?'GROUPF':F('BRAND')?'BRAND':null);
  if(!key) return {ok:false,error:'缺少可用于结构拆解的分组维度'};
  const D=dim(key,0,cfg.bins), Dp=dim(key,off,cfg.bins);
  const {fb,fn}=filterSpecs(cfg,0), {fb:fbp,fn:fnp}=filterSpecs(cfg,off);
  const U=col('UNITS').vals, E=DS.cols.EUR.vals, mi=DS.mIdx, MKC=mktCol()?mktCol().codes:null, MK=mktCode();
  const scan=(loA,hiA,dimObj,fB,fN)=>{
    const map=new Map(); let totU=0, totE=0, skippedNeg=0, skippedNoPrice=0;
    outer: for(let i=0;i<DS.n;i++){
      const m=mi[i]; if(m<loA||m>hiA) continue;
      if(MK>=0&&MKC[i]!==MK) continue;
      for(let j=0;j<fB.length;j++) if(!pass(fB[j],i)) continue outer;
      for(let j=0;j<fN.length;j++) if(!pass(fN[j],i)) continue outer;
      const u=U[i], e=E[i];
      if(!(u>0)){ if(u<0) skippedNeg++; continue; }
      if(!(e===e)||e<0){ skippedNoPrice++; continue; }
      const lb=String(dimObj.labels[dimObj.codes[i]]);
      let b=map.get(lb); if(!b){ b={u:0,e:0}; map.set(lb,b); }
      b.u+=u; b.e+=e; totU+=u; totE+=e;
    }
    return {map,totU,totE,asp:totU>0?totE/totU:NaN,skippedNeg,skippedNoPrice};
  };
  const cur=scan(lo,hi,D,fb,fn), prev=scan(lo-off,hi-off,Dp,fbp,fnp);
  if(!(cur.totU>0)||!(prev.totU>0)) return {ok:false,error:'本期或基期有效正销量为 0，无法归因'};
  const P0=prev.asp, P1=cur.asp, dAsp=P1-P0, dRev=cur.totE-prev.totE;
  const labels=[...new Set([...cur.map.keys(),...prev.map.keys()])];
  let aspPrice=0, aspMix=0, aspInter=0;
  const rows=[];
  labels.forEach(lb=>{
    const c0=prev.map.get(lb)||{u:0,e:0}, c1=cur.map.get(lb)||{u:0,e:0};
    const w0=c0.u/prev.totU, w1=c1.u/cur.totU;
    const p0=c0.u>0?c0.e/c0.u:P0, p1=c1.u>0?c1.e/c1.u:P0;
    const pr=c0.u>0&&c1.u>0?w0*(p1-p0):0;
    const mx=(w1-w0)*(p0-P0);
    const it=c0.u>0&&c1.u>0?(w1-w0)*(p1-p0):(c1.u>0?w1*(p1-P0):0);
    aspPrice+=pr; aspMix+=mx; aspInter+=it;
    rows.push({
      label:lb, u0:c0.u, u1:c1.u, e0:c0.e, e1:c1.e,
      p0:c0.u>0?c0.e/c0.u:NaN, p1:c1.u>0?c1.e/c1.u:NaN,
      w0, w1, dw:w1-w0, revDelta:c1.e-c0.e,
      aspPrice:pr, aspMix:mx+it,
    });
  });
  // 浮点精度校正至完全恒等闭合
  aspInter=dAsp-aspPrice-aspMix;
  const revVol=(cur.totU-prev.totU)*P0;
  const revPrice=cur.totU*aspPrice;
  const revMix=dRev-revVol-revPrice; // === cur.totU*(aspMix+aspInter)
  rows.sort((a,b)=>Math.abs(b.revDelta)-Math.abs(a.revDelta));
  const topPos=rows.filter(r=>r.revDelta>0).sort((a,b)=>b.revDelta-a.revDelta).slice(0,5);
  const topNeg=rows.filter(r=>r.revDelta<0).sort((a,b)=>a.revDelta-b.revDelta).slice(0,5);
  const mainAspDriver=Math.abs(aspMix+aspInter)>=Math.abs(aspPrice)?'结构迁移':'同档调价';
  const mainRevDriver=Math.abs(revVol)>=Math.max(Math.abs(revPrice),Math.abs(revMix))?'销量规模':(Math.abs(revMix)>=Math.abs(revPrice)?'结构升级':'同档调价');
  const summary=`${cmpLabel}视角（${periodText(lo,hi)} vs ${periodText(lo-off,hi-off)}）：均价由 €${Math.round(P0)} → €${Math.round(P1)}（${dAsp>=0?'+':''}€${dAsp.toFixed(1)}），主要由「${mainAspDriver}」驱动（纯价格 ${aspPrice>=0?'+':''}€${aspPrice.toFixed(1)}，结构+交互 ${(aspMix+aspInter)>=0?'+':''}€${(aspMix+aspInter).toFixed(1)}）；销售额变化 ${dRev>=0?'+':''}${fmt(dRev,'eur',true)}，主导因子为「${mainRevDriver}」。`;
  return {
    ok:true, dimKey:key, dimLabel:(F(key)||{}).sl||key, cmpLabel,
    periodCur:periodText(lo,hi), periodPrev:periodText(lo-off,hi-off),
    cur, prev, P0, P1, dAsp, dRev,
    asp:{price:aspPrice,mix:aspMix,inter:aspInter,mixTotal:aspMix+aspInter},
    rev:{vol:revVol,price:revPrice,mix:revMix},
    rows, topPos, topNeg, summary,
    skippedNeg:cur.skippedNeg+prev.skippedNeg,
    skippedNoPrice:cur.skippedNoPrice+prev.skippedNoPrice,
  };
}

function nextMonthLabel(lastLabel,step){
  const m=/^(\d{4})[-/年](\d{1,2})/.exec(String(lastLabel||''));
  if(!m) return `+${step}期 (预测)`;
  const a=(+m[1])*12+(+m[2]-1)+step;
  const y=Math.floor(a/12), mo=a%12+1;
  return `${y}-${String(mo).padStart(2,'0')}*`;
}
function computeTimeSeriesInsights(labels,vals,opt){
  opt=opt||{};
  const horizon=Math.max(0,Math.min(12,parseInt(opt.horizon,10)||0));
  const pts=[];
  (vals||[]).forEach((v,i)=>{ if(Number.isFinite(v)) pts.push({i,v}); });
  const anomalies=[];
  if(pts.length>=6){
    const diffs=[];
    for(let k=1;k<pts.length;k++){
      const prev=pts[k-1].v, cur=pts[k].v;
      diffs.push({idx:pts[k].i,v:cur,d:cur-prev,pct:Math.abs(prev)>1e-9?(cur-prev)/Math.abs(prev):0});
    }
    const sorted=diffs.map(x=>x.d).slice().sort((a,b)=>a-b);
    const med=sorted[sorted.length>>1];
    const absDev=sorted.map(x=>Math.abs(x-med)).sort((a,b)=>a-b);
    const mad=absDev[absDev.length>>1]||0;
    const scale=mad>1e-9?1.4826*mad:Math.sqrt(diffs.reduce((s,x)=>s+(x.d-med)*(x.d-med),0)/diffs.length);
    if(scale>1e-9){
      diffs.forEach(x=>{
        const z=(x.d-med)/scale;
        if(Math.abs(z)>=2.2&&Math.abs(x.pct)>=0.10){
          anomalies.push({index:x.idx,label:labels[x.idx],value:x.v,z:+z.toFixed(2),dir:z>0?'spike':'drop'});
        }
      });
    }
  }
  const forecast=[];
  let mode='none';
  if(horizon>0&&pts.length>=6){
    const lastLbl=labels[labels.length-1];
    const nonNeg=pts.every(p=>p.v>=0);
    const isPct=opt.isPct===true;
    const clampVal=v=>{ if(isPct) return Math.max(0,Math.min(1,v)); return nonNeg?Math.max(0,v):v; };
    if(pts.length>=24){
      mode='seasonal';
      const n=pts.length;
      const last12=pts.slice(n-12).reduce((s,p)=>s+p.v,0);
      const prev12=pts.slice(n-24,n-12).reduce((s,p)=>s+p.v,0);
      const rawGr=prev12>1e-9?(last12/prev12-1):0;
      const dampedGr=Math.max(-0.35,Math.min(0.35,rawGr*0.75));
      for(let h=1;h<=horizon;h++){
        const base=pts[n-12+((h-1)%12)].v;
        const pred=clampVal(base*(1+dampedGr));
        forecast.push({label:nextMonthLabel(lastLbl,h),value:pred,lo:clampVal(pred*0.88),hi:clampVal(pred*1.12)});
      }
    }else{
      mode='linear';
      const win=pts.slice(-Math.min(12,pts.length));
      const m=win.length;
      let sx=0, sy=0, sxx=0, sxy=0;
      win.forEach((p,idx)=>{ sx+=idx; sy+=p.v; sxx+=idx*idx; sxy+=idx*p.v; });
      const denom=m*sxx-sx*sx;
      const slope=denom?((m*sxy-sx*sy)/denom):0;
      const intercept=(sy-slope*sx)/m;
      for(let h=1;h<=horizon;h++){
        const pred=clampVal(intercept+slope*(m-1+h));
        forecast.push({label:nextMonthLabel(lastLbl,h),value:pred,lo:clampVal(pred*0.85),hi:clampVal(pred*1.15)});
      }
    }
  }
  return {mode,forecast,anomalies};
}

/* 4.2：原始类型字典，-1 复用数值列，-2 表示旧项目原始类型不可知。 */
const AnyDRaw=(()=>{
 function numeric(v){if(typeof v==='string'&&/^[-+]?\d+,\d{1,2}$/.test(v.trim()))return Number(v.replace(',','.'));return pnum(v);}
 function push(c,v){
  const r=c.raw||(c.raw={labels:[],codes:[]});
  if(typeof v==='number'&&c.kind==='num'&&v===v){r.codes.push(-1);return;}
  if(v===undefined||(typeof v==='number'&&v!==v)) v=null;
  if(v!==null&&typeof v==='object'){
   if(!r.objDict){r.objDict=new Map();for(let i=0;i<r.labels.length;i++){const x=r.labels[i];if(x!==null&&typeof x==='object')r.objDict.set(JSON.stringify(x),i);}}
   const k=JSON.stringify(v);let code=r.objDict.get(k);
   if(code===undefined){code=r.labels.length;r.labels.push(v);r.objDict.set(k,code);}
   r.codes.push(code);return;
  }
  if(!r.dict){r.dict=new Map();for(let i=0;i<r.labels.length;i++){const x=r.labels[i];if(x===null||typeof x!=='object')r.dict.set(x,i);}}
  let code=r.dict.get(v);
  if(code===undefined){code=r.labels.length;r.labels.push(v);r.dict.set(v,code);}
  r.codes.push(code);
 }
 function get(c,i){if(c.raw){const k=c.raw.codes[i];if(k>=0)return c.raw.labels[k];if(k===-1)return c.vals[i];}if(c.kind==='num')return Number.isFinite(c.vals[i])?c.vals[i]:null;const v=c.labels[c.codes[i]];return v===EMPTY?null:v;}
 function state(c,i){if(!c.raw||c.raw.codes[i]===-2)return '旧数据：原始类型未知';const v=get(c,i);return v===null?'空白':v===''?'空字符串':v&&typeof v==='object'?'Excel 错误':typeof v==='number'?(v===0?'数值 0':'数值'):typeof v==='string'&&v.toUpperCase()==='UNKNOWN'?'UNKNOWN':typeof v==='string'&&v.trim()!==''&&Number.isFinite(Number(v))?'数字文本':typeof v==='boolean'?'逻辑值':'文本';}
 return {numeric,push,get,state};
})();
