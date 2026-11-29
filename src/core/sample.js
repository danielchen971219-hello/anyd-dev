/* src/sample.js */
/* 多维看板 v4 · 示例数据（固定种子随机生成，结构同 GfK 47 列；两个市场用来演示市场切换） */
'use strict';
const HEADER=['国家','month','Group','BRAND','MODEL','CONSTR.2','F/B','分类1','分类2','NO. OF DOORS','NO. OF DRAWER D','FREEZ. POSITION','HEIGHT IN CM','WIDTH IN CM','DEPTH IN CM','MATERIAL','COLOR','NET LTRS. TOTAL','NETFRIG. LTRS.','NETFREEZER LTR.','21EN.EFF.CLASS','NOFROST SYSTEM','FREEZER STARS','21 NOISE LEVEL CLASS','NOISE LEVEL DB','FRONT DECORAT.','ICE-CUBE DISPEN','WATER DISPENSER','0° COOLING','DISPLAY','MOUNTING SYSTEM','INVERTER MOTOR','DOOR INSIDE DOO','SMART CONNECT','21 EN.CONS.YEAR','FIRSTACTIVITYMONTHLY','SALES UNITS','SALES UNITS%','SALES EUR','SALES VALUE%','D.UNW. SALES','D.WGT. SALES','PRICE INDEX%','PRICE EUR/UN.','TOS VAL','ASP','价位段'];
function genSampleRows(seed,country,total25){
  const R=mulberry32(seed);
  const rnd=(a,b)=>a+(b-a)*R(), pick=a=>a[Math.floor(R()*a.length)], chance=p=>R()<p;
  const gauss=()=>{ let u=0,v=0; while(!u) u=R(); while(!v) v=R(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); };
  const wpick=(arr,wf)=>{ let t=0; arr.forEach(x=>t+=wf(x)); let r=R()*t; for(const x of arr){ r-=wf(x); if(r<=0) return x; } return arr[arr.length-1]; };
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const CATS=[
    {c:'Combi60',w:30,d:'2',fp:'FREEZER BOTTOM',Wv:[59.5,60,59.8],H:[176,203],V:[290,390],P:[380,950],fr:.3,tr:.01,c2:'Combi60',k:'combi'},
    {c:'Combi55',w:9,d:'2',fp:'FREEZER BOTTOM',Wv:[54,55,55.4],H:[150,186],V:[220,300],P:[300,600],fr:.32,tr:-.03,c2:'Combi55',k:'combi'},
    {c:'Combi70',w:9,d:'2',fp:'FREEZER BOTTOM',Wv:[70,70.5],H:[185,203],V:[380,480],P:[650,1300],fr:.3,tr:.07,c2:'Combi70',k:'combi'},
    {c:'Combi80',w:1.5,d:'2',fp:'FREEZER BOTTOM',Wv:[78,80],H:[190,203],V:[440,520],P:[900,1600],fr:.3,tr:.03,c2:'',k:'combi'},
    {c:'2D TM≤60',w:8,d:'2',fp:'FREEZER TOP',Wv:[50,54,55,60],H:[120,172],V:[170,280],P:[220,480],fr:.24,tr:-.06,c2:'2D TM≤60',k:'tm'},
    {c:'2D TM>60',w:3,d:'2',fp:'FREEZER TOP',Wv:[70],H:[170,186],V:[340,440],P:[480,800],fr:.24,tr:-.02,c2:'2D TM>60',k:'tm'},
    {c:'2D BM',w:6,d:'2',fp:'FREEZER BOTTOM',Wv:[54,54.1,55.6],H:[177,178],V:[240,270],P:[550,1200],fr:.3,tr:.04,bi:1,c2:'2D BM',k:'bi'},
    {c:'1D≤90',w:7,d:'1',fp:'NO FREEZER',Wv:[48,50,55,59.5,60],H:[82,85],V:[90,140],P:[150,320],fr:0,tr:0,c2:'1D≤90',k:'1d'},
    {c:'1D>90',w:7,d:'1',fp:'NO FREEZER',Wv:[55,59.5,60],H:[140,186],V:[240,380],P:[350,900],fr:0,tr:.02,c2:'1D>90',k:'1d'},
    {c:'SBS',w:7,d:'2',fp:'FREEZER LEFT',Wv:[90,91,91.2],H:[178,180],V:[530,650],P:[800,1800],fr:.36,tr:.01,c2:'SBS',k:'sbs'},
    {c:'MD 70',w:2,d:'4',fp:'FREEZER BOTTOM',Wv:[70],H:[188,200],V:[400,450],P:[900,1500],fr:.32,tr:.05,c2:'多门',k:'md'},
    {c:'MD 83',w:2.5,d:'4',fp:'FREEZER BOTTOM',Wv:[83,83.5],H:[178,185],V:[470,540],P:[1000,1900],fr:.34,tr:.05,c2:'多门',k:'md'},
    {c:'MD 90',w:4,d:'4',fp:'FREEZER BOTTOM',Wv:[90,91],H:[178,182],V:[540,640],P:[1100,2600],fr:.34,tr:.09,c2:'多门',k:'md'},
    {c:'MD 100',w:.8,d:'4',fp:'FREEZER BOTTOM',Wv:[100],H:[182,184],V:[600,700],P:[1600,3200],fr:.33,tr:.06,c2:'多门',k:'md'},
    {c:'other',w:2,d:'3',fp:'FREEZER TOP',Wv:[55,60],H:[170,186],V:[260,330],P:[300,600],fr:.2,tr:0,c2:'',k:'other'},
  ];
  const BR=[['BOSCH','BSH',10,1.15,'KGN'],['BALAY','BSH',9,1,'3KF'],['SIEMENS','BSH',3,1.3,'KG'],['NEFF','BSH',.8,1.45,'KI'],['GAGGENAU','BSH',.15,3,'RB'],
    ['HAIER','Haier',4,1.1,'HDW'],['CANDY','Haier',2.5,.75,'CCE'],['HOOVER','Haier',1.2,.8,'HOC'],
    ['BEKO','Beko',7,.85,'B5RC'],['GRUNDIG','Beko',.8,.95,'GKN'],['WHIRLPOOL','Beko',2.5,.95,'W7X'],['INDESIT','Beko',3,.75,'LI8'],['HOTPOINT','Beko',.7,.85,'H7X'],
    ['LG','LG',6,1.15,'GBB'],['SAMSUNG','SS',7.5,1.15,'RB3'],['MIDEA','Midea',1.5,.8,'MDRB'],['COMFEE','Midea',.6,.65,'RCB'],
    ['HISENSE','HX',3,.8,'RB4'],['GORENJE','HX',.7,.95,'NRK'],['ASKO','HX',.12,1.6,'RFN'],['LIEBHERR','Liebherr',1,1.6,'CND'],
    ['ELECTROLUX','Electrolux',1,1,'LNT'],['AEG','Electrolux',1.8,1.25,'RCB7'],['ZANUSSI','Electrolux',1.2,.85,'ZNM'],
    ['SMEG','other',.8,1.6,'FAB'],['TEKA','other',1.6,.95,'NFL'],['CORBERO','other',2,.7,'ECCH'],['CECOTEC','other',1,.75,'BOL'],['INFINITON','other',1.1,.6,'FG'],['SHARP','other',.6,.9,'SJ'],['TCL','other',.6,.7,'RP'],
    ['EDESA','',1.2,.75,'EFC'],['SVAN','',1,.65,'SVF'],['NEVIR','',.5,.6,'NVR'],['ORBEGOZO','',.6,.6,'NVE'],['JOHNSON','',.4,.7,'JF'],['DAEWOO','',.5,.7,'FKM'],['HYUNDAI','',.4,.65,'HYC'],['TRADEBRAND','',1.5,.6,'TB'],['MILECTRIC','',.3,.55,'NV'],['WINIA','',.2,.8,'RMB'],['VESTFROST','',.2,.9,'CW']];
  const ASIAN=new Set(['LG','SS','HX','Haier','Midea']);
  const lean=(g,tier,cat)=>{ let f=1; if(tier>=1.25) f*={md:2.2,sbs:1.6,bi:2.2,'1d':.6,tm:.35,other:.3,combi:1}[cat.k]; if(tier<=.75) f*={md:.25,sbs:.5,bi:.3,'1d':1.8,tm:2,other:2.5,combi:1}[cat.k]; if(cat.c==='Combi55'&&tier<=.85) f*=1.8; if(ASIAN.has(g)&&(cat.k==='sbs'||cat.k==='md')) f*=2.6; if(cat.c==='Combi70'&&tier>=1) f*=1.5; return f; };
  const winLo=2024*12, winHi=2026*12+7;
  const models=[]; const used=new Set();
  for(const [b,g,w,tier,pre] of BR){
    const nm=Math.max(3,Math.round(w*9));
    for(let k=0;k<nm;k++){
      const cat=wpick(CATS,c=>c.w*lean(g,tier,c));
      const launch=winHi-Math.floor(Math.pow(R(),1.15)*100), life=26+Math.floor(R()*56);
      if(launch+life<winLo) continue;
      let code=b==='TRADEBRAND'&&chance(.15)?'TRADE MODEL':''; if(!code){ do{ code=pre+(100+Math.floor(R()*900))+pick(['W','X','S','B','I','E','D','N'])+pick(['','A','B','N','2','F']); }while(used.has(code)); used.add(code); }
      const ly=Math.floor(launch/12);
      const ei=clamp(Math.round(2+(ly-2018)*.33+gauss()*1.1+(tier-1)*1.6),0,6);
      const V=Math.round(rnd(cat.V[0],cat.V[1]));
      let fp=cat.fp, fr=cat.fr, stars=fr?'4 STARS':'WITHOUT FREEZER';
      if(cat.c==='1D≤90'&&chance(.4)){ fp='FREEZER TOP'; fr=.12; stars=pick(['3 STARS','4 STARS']); }
      const Vz=fr?Math.round(V*fr*rnd(.85,1.15)):0;
      const big=cat.k==='md'||cat.k==='sbs';
      const deco=cat.bi?'NO F.DECORATION':(tier>=1.25?wpick([['STAINLESS STEEL',.35],['BLACK',.25],['GLASS/MIRROR',.15],['METAL LOOK',.15],['WHITE',.1]],x=>x[1])[0]:tier<=.8?wpick([['WHITE',.55],['SILVER',.15],['METAL LOOK',.15],['BLACK',.05],['STAINLESS STEEL',.1]],x=>x[1])[0]:wpick([['WHITE',.3],['SILVER',.15],['METAL LOOK',.2],['BLACK',.15],['STAINLESS STEEL',.15],['GLASS/MIRROR',.05]],x=>x[1])[0]);
      if(cat.k==='other'&&chance(.5)){ }
      const matMap={'STAINLESS STEEL':'STAINLESS STEEL','GLASS/MIRROR':'GLASS','WHITE':'METAL','BLACK':pick(['METAL','GLASS','METAL+GLASS']),'METAL LOOK':'METAL','SILVER':'METAL','NO F.DECORATION':'NOT APPLICABLE'};
      const colMap={'STAINLESS STEEL':'SILVER','GLASS/MIRROR':'BLACK','WHITE':'WHITE','BLACK':'BLACK','METAL LOOK':pick(['SILVER','GRAY']),'SILVER':'SILVER','NO F.DECORATION':'NOT APPLICABLE'};
      const missMat=chance(.4);
      let colr=colMap[deco]; if(cat.k==='other') colr=pick(['RED','BLUE','PINK','BEIGE','GREEN','WHITE','BLACK','MULTI/PATTERN']);
      const nf=cat.k==='md'||cat.k==='sbs'?'YES':chance({combi:.85,tm:.4,bi:.6,'1d':.15,other:0}[cat.k])?'YES':'NO';
      const db=Math.round(clamp(rnd(33,42)-(tier-1)*3,30,44));
      models.push({b,g,code,cat,tier,launch,life,ei,eec:'GFEDCBA'[ei],
        W:pick(cat.Wv),H:Math.round(rnd(cat.H[0],cat.H[1])*2)/2,Dp:cat.bi?Math.round(rnd(54.5,56)*2)/2:Math.round(rnd(big?68:60,big?76:68)*2)/2,
        V,Vz,Vf:V-Vz,fp,stars,deco,mat:missMat?'':matMap[deco],colr:missMat?'':colr,nf,db,ncls:db<=32?'A':db<=35?'B':db<=38?'C':'D',
        doors:chance(.01)?'UNKNOWN':cat.d,drawers:cat.k==='md'?(cat.d==='4'?'2':'1'):cat.k==='1d'||cat.k==='other'?pick(['N.A.','0']):'0',
        ice:cat.k==='sbs'?(chance(.4)?'YES':'NO'):cat.k==='md'?(chance(.2)?'YES':'NO'):'NO',water:cat.k==='sbs'?(chance(.55)?'YES':'NO'):cat.k==='md'?(chance(.25)?'YES':'NO'):'NO',
        zero:chance(cat.k==='md'?.6:cat.c==='Combi70'?.3:cat.k==='sbs'?.2:.08)?'YES':'NO',disp:chance(clamp(.2+(tier-1)*.6+(big?.3:0),.03,.95))?'YES':'NO',
        mount:cat.bi?pick(['SLIDE MOUNTING','SLIDE MOUNTING','FIXED DOOR']):'NOT APPLICABLE',inv:chance(.03)?'N.A.':chance(ASIAN.has(g)?.8:.35)?'YES':'NO',
        did:chance(.02)?'N.A.':(b==='LG'&&big&&chance(.4))?'YES':'NO',smart:chance(.02)?'N.A.':chance(clamp(.06+(tier-1)*.4+(ASIAN.has(g)?.1:0),.01,.9))?pick(['SMART APP CTRL.','SMART APP CTRL.','VOICE CONTROL','SMART CHECK/DIA']):'NO',
        kwh:Math.round((V*.55+90)*(1.5-ei*.12)),first:MONTHS_EN[launch%12]+' '+Math.floor(launch/12),
        price:rnd(cat.P[0],cat.P[1])*tier*(1+(ei-3)*.05),pot:w*Math.pow(cat.w,.35)*Math.exp(gauss()*.75)/nm,c2flag:chance(.75),
        dunw:clamp(Math.round(15+Math.log(1+w*cat.w)*9+gauss()*8),1,95)});
    }
  }
  const SEAS=[.8,.75,.86,.93,1.05,1.22,1.36,1.24,.98,.92,1,.89];
  const rec=[];
  for(const md of models){
    for(let A=Math.max(md.launch,winLo);A<=Math.min(md.launch+md.life,winHi);A++){
      const age=A-md.launch, t=(A-winLo)/12, rem=md.life-age;
      let life=age<4?(age+1)/5:1; if(rem<md.life*.3) life*=Math.max(.2,rem/(md.life*.3));
      const trend=(1+md.cat.tr*t)*(md.g==='Haier'?1+.14*t:1)*(md.g===''||md.g==='other'?1-.05*t:1)*(1-.015*t);
      const promo=chance(.1);
      rec.push([md,A,md.pot*SEAS[A%12]*life*trend*Math.exp(gauss()*.18)*(promo?1.3:1),md.price*(1-.0035*age)*(promo?.88:1)*(1+gauss()*.015)]);
    }
  }
  let s25=0; rec.forEach(r=>{ if(Math.floor(r[1]/12)===2025) s25+=r[2]; }); const scale=total25/s25;
  const tot=new Map();
  rec.forEach(r=>{ r[2]=Math.round(r[2]*scale); const t=tot.get(r[1])||{u:0,e:0}; t.u+=r[2]; t.e+=r[2]*r[3]; tot.set(r[1],t); });
  const th=v=>nf0.format(Math.round(v));
  const band=p=>{ if(p<100) return chance(.5)?'<100':'≤100'; if(p>=2500) return chance(.3)?'B>2500':'>2500'; if(p>=1000&&p<1200) return chance(.2)?'1000-1400':'1000-1200'; if(p>=1200&&p<1400) return chance(.2)?'1000-1400':'1200-1400';
    const e=[100,200,300,400,500,600,700,800,900,1000,1400,1600,2000,2500]; for(let i=0;i<e.length-1;i++) if(p>=e[i]&&p<e[i+1]) return `${e[i]}-${e[i+1]}`; return '>2500'; };
  const rows=[HEADER];
  for(const [md,A,u,price] of rec){
    let units=u;
    if(units<1){ if(!chance(.04)) continue; units=0; }
    const ym=Math.floor(A/12)*100+A%12+1, t=tot.get(A), eur=units*price, avg=t.e/t.u;
    rows.push([country,String(ym),md.g,md.b,md.code,md.cat.bi?'BUILT IN/UNDER':'FREESTANDING',md.cat.bi?'BI':'FS',md.cat.c,(ym>=202601&&md.c2flag)?md.cat.c2:'',
      md.doors,md.drawers,md.fp,String(md.H),String(md.W),String(md.Dp),md.mat,md.colr,String(md.V),String(md.Vf),String(md.Vz),md.eec,md.nf,md.stars,md.ncls,String(md.db),md.deco,
      md.ice,md.water,md.zero,md.disp,md.mount,md.inv,md.did,md.smart,String(md.kwh),md.first,
      th(units),(units/t.u*100).toFixed(2),th(eur),(eur/t.e*100).toFixed(2),String(units?clamp(Math.round(md.dunw+gauss()*4),1,99):0),units?(md.dunw*rnd(.8,1.6)).toFixed(1):'0',
      units?(price/avg*100).toFixed(1):'0',units?price.toFixed(2):'0.00',String(chance(.002)?-88:Math.round(rnd(-5,35))),units?String(Math.round(price)):'',units?band(price):'#DIV/0!']);
  }
  return rows;
}
function sampleDataset(){ return buildDataset([{name:'示例 · 西班牙',rows:genSampleRows(20261009,'西班牙',1.32e6)},{name:'示例 · 意大利',rows:genSampleRows(20261010,'意大利',1.55e6)}],null,{type:'sample',files:[]}); }
