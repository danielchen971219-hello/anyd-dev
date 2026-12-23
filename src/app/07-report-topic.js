/* ===== BEGIN 07-report-topic.js ===== */
/* AnyD 应用模块 · 07-report-topic.js — PNG/目录/Hitlist DB 导出、报告生成/渲染/导出（含 PPT）、查看修改回流、主题与回收站 */
/* ============================== 导出 PNG：标题 + 期间市场 + 图 + 口径 + 来源，简洁图卡 ============================== */
/* 导出用的图：「自动」模式下临时带上数字标签（网页上可以悬停看数，图片上不行） */
/* 报告悬停热区：在刚画好的图上找出每个数据块的位置（矩形 / 扇形 / 点 / 按类目的整列），
   用 showTip 让图自己生成提示框，记下提示内容。导出的 HTML 在图片上叠一层透明 SVG，鼠标放上去显示同样的提示。 */
function bakeHot(){
  const W=chart.getWidth(), H=chart.getHeight(), dom=chart.getDom(), model=chart.getModel(), opt=chart.getOption();
  const tips=[], ix=new Map(), shapes=[], r1=v=>Math.round(v*10)/10, MAX=400;   // 散点、价格梯这类一型号一个点的图最多取 400 个
  const tipNode=()=>[...dom.querySelectorAll('div')].reverse().find(d=>d.style&&String(d.style.zIndex)==='9999999');
  const grab=a=>{ chart.dispatchAction(Object.assign({type:'showTip'},a)); const el=tipNode(), html=el&&el.style.display!=='none'?el.innerHTML.replace(/<div class="tt-foot">点击[^<]*<\/div>/g,'').trim():''; /* 报告里不能点击，去掉「点击…」提示 */ if(!html) return -1; let k=ix.get(html); if(k==null){ k=tips.length; tips.push(html); ix.set(html,k); } return k; };
  const live=model.getSeries().filter(sm=>!sm.get('silent')&&sm.get(['tooltip','show'])!==false&&sm.name!=='_x');
  const trig=((opt.tooltip||[])[0]||{}).trigger||'item';
  if(trig==='axis'&&live.length){
    // 3.5.0 起一张图可能有多个网格（指标并列图）：每个网格的类目轴都做热区，导出的 HTML 里每一栏都能悬停
    for(const k of ['xAxis','yAxis']) for(const c of model.findComponents({mainType:k})){ const ax=c.axis; if(!ax||ax.type!=='category'||!ax.grid) continue;
      const sm=live.find(x=>x.coordinateSystem&&x.coordinateSystem.getAxis&&(x.coordinateSystem.getAxis('x')===ax||x.coordinateSystem.getAxis('y')===ax)); if(!sm) continue;
      const cats=ax.scale.getOrdinalMeta().categories, rect=ax.grid.getRect(), bw=ax.getBandWidth()||(k==='xAxis'?rect.width:rect.height)/Math.max(1,cats.length);
      for(let i=0;i<cats.length&&shapes.length<MAX;i++){ const c0=ax.toGlobalCoord(ax.dataToCoord(i)), t=grab({seriesIndex:sm.seriesIndex,dataIndex:i}); if(t<0) continue;
        shapes.push(k==='xAxis'?['r',r1(c0-bw/2),r1(rect.y),r1(bw),r1(rect.height),t]:['r',r1(rect.x),r1(c0-bw/2),r1(rect.width),r1(bw),t]); } }
  }else for(const sm of live){
    const data=sm.getData(); if(!data) continue;
    for(let j=0;j<data.count()&&shapes.length<MAX;j++){
      const el=data.getItemGraphicEl(j); let sh=null;
      if(el&&el.type==='sector'){ const q=el.shape, a0=q.startAngle, a1=q.endAngle, big=Math.abs(a1-a0)>Math.PI?1:0, sw=a1>a0?1:0, P=(r,a)=>`${r1(q.cx+r*Math.cos(a))} ${r1(q.cy+r*Math.sin(a))}`;
        sh=['p',`M${P(q.r,a0)}A${r1(q.r)} ${r1(q.r)} 0 ${big} ${sw} ${P(q.r,a1)}L${P(q.r0||0,a1)}`+(q.r0?`A${r1(q.r0)} ${r1(q.r0)} 0 ${big} ${1-sw} ${P(q.r0,a0)}`:'')+'Z']; }
      else if(el&&el.getBoundingRect){ const b=el.getBoundingRect().clone(); try{ b.applyTransform(el.getComputedTransform()); }catch(e){}
        if(b.width>0||b.height>0){ const w=Math.max(b.width,8), h=Math.max(b.height,8); sh=['r',r1(b.x-(w-b.width)/2),r1(b.y-(h-b.height)/2),r1(w),r1(h)]; } }
      if(!sh){ const pt=data.getItemLayout(j); if(Array.isArray(pt)&&Number.isFinite(pt[0])) sh=['c',r1(pt[0]),r1(pt[1]),7]; }
      if(!sh) continue; const t=grab({seriesIndex:sm.seriesIndex,dataIndex:j}); if(t<0) continue; sh.push(t); shapes.push(sh);
    }
  }
  chart.dispatchAction({type:'hideTip'}); chart.dispatchAction({type:'downplay'});
  return shapes.length?{w:W,h:H,shapes,tips}:null;
}
function chartImage(bg,withHot){
  chartImage.hot=null;
  if(!chart||$('#chart').hidden) return null;
  const auto=(STATE.labels||'auto')==='auto'&&lastRes;
  if(auto){ try{ const sp=chartSpec(Object.assign({},lastRes,{cfg:Object.assign({},lastRes.cfg,{labels:'on'})}),tokens(),false); if(sp.option){ sp.option.animation=false; chart.setOption(sp.option,true); } }catch(e){ console.warn(e); } }
  try{ chart.getZr().refreshImmediately(); }catch(e){}
  const url=chart.getDataURL({type:'png',pixelRatio:2,backgroundColor:bg});
  if(withHot){ try{ chartImage.hot=bakeHot(); }catch(e){ console.warn('报告热区跳过',e); } }
  if(auto){ const k=BRIDGE.instant; BRIDGE.instant=true; renderChart(lastRes); BRIDGE.instant=k; }
  return url;
}
const IMAGE_EXPORT_DEFAULT=Object.freeze({title:true,periodMarket:true,scope:true,classification:false,insights:false,source:true});
const IMAGE_EXPORT_FIELDS=[['title','标题','图表的分析标题'],['periodMarket','期间与市场','当前期间、对比期间和市场'],['scope','统计口径','统计范围、关注对象及数据提示'],['classification','分类口径名称','此工作文件夹当前使用的分类规则名称'],['insights','自动数据要点','系统计算的份额、排名、同比等事实；与智小能撰写的解读分开'],['source','数据来源与 AnyD 署名','GfK 或示例数据标识，以及 AnyD 名称']];
function imageExportPrefs(value=ls.get('imageExport',null)){return Object.fromEntries(Object.entries(IMAGE_EXPORT_DEFAULT).map(([k,v])=>[k,typeof value?.[k]==='boolean'?value[k]:v]));}
function openImageExportPrefs(options={}){
 const exporting=typeof options.exportAction==='function',draft=imageExportPrefs(),body=webPanel('image-export',exporting?(options.batch?'导出本页图表':'导出图片'):'图片导出偏好',exporting?(options.batch?'以下图片内容选项对本页整批图表生效，表格保持原格式。':'选择图片包含的内容；点击导出时记住本次配置。'):'保存为当前浏览器的个人偏好。单图、看板批量导出和智小能图片共用，切换工作文件夹后仍然沿用。');
 const choices=h('div',{class:'image-prefs-options'}),preview=h('div',{class:'image-prefs-preview'}),img=h('img',{alt:'当前分析图的导出图片预览'}),status=h('p',{class:'note','aria-live':'polite'});let generation=0;
 const update=async()=>{const n=++generation;status.textContent='正在更新预览…';try{const canvas=await chartCardCanvas(draft);if(n!==generation||!body.isConnected||body.dataset.web!=='image-export')return;if(canvas){img.src=canvas.toDataURL('image/png');img.hidden=false;status.textContent='当前分析图预览；看板导出时，各张图片使用对应分析的内容。';}else{img.hidden=true;status.textContent='当前分析为表格或单个数字，暂无图片预览。选择图表后可预览，偏好仍可保存。';}}catch(e){if(n===generation)status.textContent='暂时无法预览：'+e.message;}};
 for(const[k,title,desc]of IMAGE_EXPORT_FIELDS){const input=h('input',{type:'checkbox','aria-label':title});input.checked=draft[k];input.onchange=()=>{draft[k]=input.checked;update();};choices.append(h('label',{class:'image-prefs-option'},input,h('span',null,h('b',null,title),h('small',null,desc))));}
 const prompt=h('input',{type:'checkbox','aria-label':exporting?'以后按此配置直接导出，不再提示':'每次导出前显示配置'});prompt.checked=exporting?ls.get('imageExportAsk',true)===false:ls.get('imageExportAsk',true)!==false;
 const behavior=h('label',{class:'image-prefs-behavior'},prompt,h('span',null,h('b',null,exporting?'以后按此配置直接导出，不再提示':'每次导出前显示配置'),h('small',null,exporting?'随时可在「⚙ 设置 → 图片导出偏好」中修改或恢复询问。':'开启时，手动导出图片和看板整页图表前询问一次；智小能自动导出不弹窗。')));
 const commit=h('button',{class:'btn primary',onclick:async()=>{
  commit.disabled=true;const ask=exporting?!prompt.checked:prompt.checked;let previous;
  try{previous=[localStorage.getItem(UIP+'imageExport'),localStorage.getItem(UIP+'imageExportAsk')];localStorage.setItem(UIP+'imageExport',JSON.stringify(draft));localStorage.setItem(UIP+'imageExportAsk',JSON.stringify(ask));}catch{try{if(previous)['imageExport','imageExportAsk'].forEach((key,i)=>previous[i]==null?localStorage.removeItem(UIP+key):localStorage.setItem(UIP+key,previous[i]));}catch{}toast('当前浏览器无法保存偏好，请允许本地存储后重试。');commit.disabled=false;return;}
  closeModal();
  if(exporting){const result=await options.exportAction();if(result!==false&&!ask)toast('已记住导出偏好，可在「⚙ 设置 → 图片导出偏好」中修改，或恢复每次询问。');}
  else toast('已保存图片导出偏好；'+(ask?'下次手动导出时会先显示配置。':'下次手动导出将直接使用此配置。'));
 }},exporting?(options.batch?'导出本页图表':'导出图片'):'保存偏好');
 const footer=h('div',{class:'workspace-tools'},h('button',{class:'btn ghost',onclick:closeModal},'取消'),h('button',{class:'btn',onclick:()=>{Object.assign(draft,IMAGE_EXPORT_DEFAULT);$$('input',choices).forEach((input,i)=>input.checked=draft[IMAGE_EXPORT_FIELDS[i][0]]);prompt.checked=!exporting;update();}},'恢复默认'),commit);
 preview.append(img,status);body.append(h('div',{class:'image-prefs-layout'},choices,preview),behavior,footer);update();
}
async function chartCardCanvas(preferences){
 if(!chart||$('#chart').hidden)return null;
 try{chart.getZr().refreshImmediately();}catch(e){}
 const pref=imageExportPrefs(preferences),T=tokens(),r=window.AnyD.result();if(!r)return null;
 const hidden=!$('#chart').getClientRects().length,keepSize=hidden?{width:chart.getWidth(),height:chart.getHeight()}:null;let image;
 try{if(hidden)chart.resize({width:860,height:parseFloat($('#chart').style.height)||440});image=chartImage(T.surface);}finally{if(keepSize)chart.resize(keepSize);}
 const img=await new Promise((ok,no)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=no;im.src=image;});
 const S=2,cw=img.width/S,ch=img.height/S,P=32,W=Math.max(cw,720)+P*2,inner=W-P*2,font=T.font||'"PingFang SC","Microsoft YaHei",sans-serif',F=(sz,wt=400)=>`${wt} ${sz}px ${font}`;
 const c=document.createElement('canvas'),g=c.getContext('2d');
 const wrap=(text,width,f)=>{g.font=f;const out=[];let line='';for(const chr of String(text||'')){if(g.measureText(line+chr).width>width&&line){out.push(line);line=chr;}else line+=chr;}if(line)out.push(line);return out;};
 const top=[],bottom=[],add=(dest,text,size,height,color,weight=400)=>wrap(text,inner,F(size,weight)).forEach(text=>dest.push({text,size,height,color,weight}));
 if(pref.title)add(top,r.title,22,30,T.ink,700);
 if(pref.periodMarket)add(top,[r.period,marketText()].filter(Boolean).join('  ·  '),13,20,T.muted);
 if(pref.scope){add(bottom,'统计口径：'+r.scope,12,18,T.ink2);const warns=[...(r.facts||[]).filter(f=>/^注意/.test(f)),...(r.notes||[])].slice(0,2);warns.forEach(w=>add(bottom,w,12,18,T.s[3]));}
 if(pref.classification)add(bottom,'分类口径：'+(RULESET?.name||'默认口径'),12,18,T.ink2);
 if(pref.insights){const facts=(r.facts||[]).filter(f=>!/^注意/.test(f)).slice(0,4);if(facts.length){add(bottom,'自动数据要点',12,20,T.ink,600);facts.forEach(f=>add(bottom,'• '+f,12,18,T.ink2));}}
 if(pref.source)add(bottom,(DS?.source?.type==='sample'?'示例数据（虚构）':'数据来源：GfK')+'  ·  AnyD 多维数据分析工作台',11,17,T.muted);
 const topH=top.reduce((sum,l)=>sum+l.height,0),bottomH=bottom.reduce((sum,l)=>sum+l.height,0),H=P+topH+(top.length?14:0)+ch+(bottom.length?14:0)+bottomH+P;
 c.width=W*S;c.height=Math.ceil(H*S);g.scale(S,S);g.textBaseline='top';g.fillStyle=T.surface;g.fillRect(0,0,W,H);let y=P;
 const draw=lines=>lines.forEach(l=>{g.font=F(l.size,l.weight);g.fillStyle=l.color;g.fillText(l.text,P,y);y+=l.height;});
 draw(top);if(top.length)y+=14;g.drawImage(img,P+(inner-cw)/2,y,cw,ch);y+=ch;if(bottom.length)y+=14;draw(bottom);return c;
}
/* ============================== v14：导出目录 / 按维度命名 / 分析报告 ==============================
   已连接智小能时，导出的文件按「主题 → 类型」存进共享文件夹：AnyD导出/<文件夹>/图片|表格|报告/…；
   不在任何文件夹里的视图放「未归类」。没连接时照常由浏览器下载。文件名 = 所选维度（同一视图再导出会覆盖同名文件）。 */
const EXP_ROOT='AnyD导出', LINK_DIR='AnyD联动', LOOSE='未归类';
const EXP_DIR={png:'图片',chart:'图片',xlsx:'表格',csv:'表格',table:'表格',models:'表格',report:'报告',pptx:'报告',pdf:'报告',bundle:'汇报包',library:'常用分析',withData:'带数据工作台',template:'模板',hitlist:'hitlist'};
const EXPORT_HISTORY=[];
function recordExportHistory(entry){
  if(!entry||!entry.name) return;
  EXPORT_HISTORY.unshift(Object.assign({time:new Date().toISOString()},entry));
  if(EXPORT_HISTORY.length>20) EXPORT_HISTORY.length=20;
}
const dirSafe=s=>String(s==null?'':s).replace(/[\\/:*?"<>|]/g,'-').replace(/\s+/g,' ').trim().slice(0,80);
function periodShort(lo,hi){
  const a=ymOfA(DS.baseA+lo), b=ymOfA(DS.baseA+hi), ya=Math.floor(a/100), yb=Math.floor(b/100), ma=a%100, mb=b%100;
  if(lo===hi) return `${ya}年${ma}月`;
  if(ya===yb&&ma===1&&mb===12) return `${ya}年`;
  return ya===yb?`${ya}年${ma}-${mb}月`:`${ya}年${ma}月-${yb}年${mb}月`;
}
/* 文件名：关注对象_按分组×区分_指标显示_对比_期间_市场_统计范围条件，如「按集团_销量份额_同比变化_2025年_全部市场」 */
function dimName(res){
  res=res||lastRes; if(!res) return 'AnyD';
  const c=res.cfg, M=res.M, fn=activeOf('num').map(f=>filterText(f,2)), fb=activeOf('both').map(f=>filterText(f,2));
  const show={value:'',pct_total:'份额',pct_x:c.s?'构成':'份额',pct_s:'分布'}[res.show]||'';
  const parts=[...fn,c.x?'按'+fieldName(c.x)+(c.s?'×'+fieldName(c.s):''):'合计',M.label+show];
  if(res.cmp&&res.prev) parts.push(res.cmp.label+(c.cmpMode==='side'&&!c.s?'并排':'变化'));
  parts.push(periodShort(res.lo,res.hi),marketText(),...fb);
  return parts.join('_').replace(/[\\/:*?"<>|]/g,'-').replace(/\s+/g,'').slice(0,120);
}
function ctxFolder(){   // 当前视图属于哪个文件夹
  if(!$('#reportView').hidden){ const r=REPORTS.find(x=>x.id===REPORT_SEL); return r&&r.folder||LOOSE; }
  if(!$('#board').hidden) return BOARD_FOLDER?folderName(BOARD_FOLDER):LOOSE;
  const it=ACTIVE_ITEM&&LIB.items.find(x=>x.id===ACTIVE_ITEM); return it&&it.folder?folderName(it.folder):LOOSE;
}
async function subDir(root,parts){ let d=root; for(const p of parts.map(dirSafe).filter(Boolean)) d=await d.getDirectoryHandle(p,{create:true}); return d; }

/* ============================== 4.12.0 统一安全导出（原生另存为 + 批量选文件夹 + 全局防覆盖自动编号） ============================== */
const EXPORT_PICKER_TYPES={
  '.pptx':{description:'PowerPoint 演示文稿',accept:{'application/vnd.openxmlformats-officedocument.presentationml.presentation':['.pptx']}},
  '.png':{description:'PNG 图片',accept:{'image/png':['.png']}},
  '.xlsx':{description:'Excel 工作簿',accept:{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}},
  '.html':{description:'HTML 网页报告',accept:{'text/html':['.html']}},
  '.doc':{description:'Word 文档',accept:{'application/msword':['.doc']}},
  '.csv':{description:'CSV 表格',accept:{'text/csv':['.csv']}},
  '.json':{description:'JSON 配置文件',accept:{'application/json':['.json']}},
  '.zip':{description:'ZIP 压缩包',accept:{'application/zip':['.zip']}},
  '.anydhtml':{description:'AnyD 完整备份',accept:{'application/gzip':['.anydhtml']}},
};
const exportAskSaveOn=()=>{
  const v=ls.get('exportAskSave',null);
  if(v!==null) return v!==false;
  return !BRIDGE.dir; // 已连接工作文件夹时默认静默防覆盖直存，免重复弹另存为
};
function setExportAskSave(on){ ls.set('exportAskSave',!!on); }
const isAutoExport=()=>!!(WEB?.busy||WEB?.queue?.running);
function splitFileExt(name){
  const s=String(name||'export');
  const i=s.lastIndexOf('.');
  return i>0&&i<s.length-1?[s.slice(0,i),s.slice(i)]:[s,''];
}
function exportTimestamp(d){
  const t=d||new Date(), p=n=>String(n).padStart(2,'0');
  return `${t.getFullYear()}${p(t.getMonth()+1)}${p(t.getDate())}_${p(t.getHours())}${p(t.getMinutes())}`;
}
function stampExportName(rawName,d){
  const safe=dirSafe(rawName);
  const [base,ext]=splitFileExt(safe);
  if(/_\d{8}_\d{4}$/.test(base)) return safe;
  return `${base}_${exportTimestamp(d)}${ext}`;
}
/* 写入目录前默认附加时间戳（文件名_YYYYMMDD_HHMM.ext），同一分钟内重名再递增 (2)/(3)，彻底杜绝静默覆盖 */
async function uniqueNameInDir(dirHandle,rawName){
  const stamped=stampExportName(rawName);
  if(!dirHandle||typeof dirHandle.getFileHandle!=='function') return stamped;
  const [base,ext]=splitFileExt(stamped);
  let cand=stamped;
  for(let n=2;n<=999;n++){
    try{
      await dirHandle.getFileHandle(cand,{create:false});
      cand=`${base} (${n})${ext}`;
    }catch(e){
      if(e&&e.name==='NotFoundError') return cand;
      return cand;
    }
  }
  return `${base}_${Date.now()}${ext}`;
}
async function writeBlobToHandle(fh,data){
  const w=await fh.createWritable();
  await w.write(data);
  await w.close();
}
async function pickSaveHandle(suggestedName,startDir){
  if(typeof window.showSaveFilePicker!=='function') return null;
  const safe=stampExportName(suggestedName);
  const [,ext]=splitFileExt(safe);
  const tp=EXPORT_PICKER_TYPES[ext.toLowerCase()];
  const opts={id:'anyd-export',suggestedName:safe};
  if(tp) opts.types=[tp];
  const sDir=startDir||BRIDGE.dir;
  if(sDir) opts.startIn=sDir;
  try{ return await window.showSaveFilePicker(opts); }
  catch(e){
    if(e&&e.name==='AbortError') return {cancelled:true};
    if(e&&e.name==='SecurityError') return {expired:true};
    // startIn 句柄失效时去掉 startIn 再试一次
    if(opts.startIn){
      delete opts.startIn;
      try{ return await window.showSaveFilePicker(opts); }
      catch(e2){
        if(e2&&e2.name==='AbortError') return {cancelled:true};
        if(e2&&e2.name==='SecurityError') return {expired:true};
      }
    }
    return null;
  }
}
async function pickExportDir(startDir){
  if(typeof window.showDirectoryPicker!=='function') return null;
  const opts={id:'anyd-export-dir',mode:'readwrite'};
  const sDir=startDir||BRIDGE.dir;
  if(sDir) opts.startIn=sDir;
  try{ return await window.showDirectoryPicker(opts); }
  catch(e){
    if(e&&e.name==='AbortError') return {cancelled:true};
    if(opts.startIn){
      delete opts.startIn;
      try{ return await window.showDirectoryPicker(opts); }
      catch(e2){ if(e2&&e2.name==='AbortError') return {cancelled:true}; }
    }
    return null;
  }
}
function exportModeMenuItem(){
  const ask=exportAskSaveOn();
  return {
    label:(ask?'✓ ':'')+'每次导出自选文件夹（另存为）',
    hint:ask?'防覆盖 · 点击可切直存':'当前直存工作文件夹（自动编号）',
    fn:()=>{
      setExportAskSave(!ask);
      toast(!ask?'已开启：每次手动导出弹出「另存为」自选文件夹':'已切换：直存工作文件夹（重名自动递增编号，不覆盖旧文件）');
    },
  };
}
async function saveExport(kind,folder,name,data){
  const parts=[EXP_ROOT,folder===''?'':(folder||LOOSE),EXP_DIR[kind]||'其他'].filter(Boolean), d=await subDir(BRIDGE.dir,parts);   // folder 为空串：不分主题（模板、带数据工作台、全部常用分析）
  const finalName=await uniqueNameInDir(d,name);
  const fh=await d.getFileHandle(finalName,{create:true});
  await writeBlobToHandle(fh,data);
  return [...parts.map(dirSafe),finalName].join('/');
}
async function exportOut(kind,name,blob,folder,opt){if(OPERATIONS.length)return exportOutInner(kind,name,blob,folder,opt);return withOperation('导出文件',['保存文件'],()=>exportOutInner(kind,name,blob,folder,opt));}
async function exportOutInner(kind,name,blob,folder,opt){
  opt=opt||{};
  // 1. 慢速导出已提前选好文件句柄（如 28 万行 Hitlist / 含数据 HTML / 完整备份）
  if(opt.handle&&typeof opt.handle.createWritable==='function'){
    await writeBlobToHandle(opt.handle,blob);
    const saved=opt.handle.name||dirSafe(name);
    recordExportHistory({kind,name:saved,path:saved,inWorkspace:false});
    toast('已保存到 '+saved);
    return saved;
  }
  // 2. 手动导出且开启「每次自选文件夹（另存为）」→ 弹出系统原生另存为窗口（可改路径与文件名，OS 自带同名防误覆确认）
  if(!isAutoExport()&&!opt.silent&&exportAskSaveOn()&&typeof window.showSaveFilePicker==='function'){
    const fh=await pickSaveHandle(name);
    if(fh&&fh.cancelled){ toast('已取消保存'); return null; }
    if(fh&&typeof fh.createWritable==='function'){
      try{
        await writeBlobToHandle(fh,blob);
        const saved=fh.name||dirSafe(name);
        recordExportHistory({kind,name:saved,path:saved,inWorkspace:false});
        toast('已保存到 '+saved);
        return saved;
      }catch(e){ console.warn(e); toast('保存失败，转为自动防覆盖保存：'+e.message); }
    }
  }
  // 3. 静默直存 / 智小能后台联动 / 不支持原生另存为弹窗时 → 写入工作文件夹（自动加时间戳防覆盖）或浏览器下载
  if(BRIDGE.dir){
    try{
      const p=await saveExport(kind,folder==null?ctxFolder():folder,name,blob);
      recordExportHistory({kind,name:p.split('/').pop()||dirSafe(name),path:p,inWorkspace:true});
      if(!opt.quietToast){
        const canReveal=!!(window.__ANYD_DESKTOP__&&typeof window.__ANYD_DESKTOP__.revealFile==='function');
        toast('已保存到 '+p,canReveal?{ms:6500,action:{label:'定位文件',fn:()=>{ window.__ANYD_DESKTOP__.revealFile(BRIDGE.dir,p).catch(e=>toast('无法定位：'+(e?.message||e))); }}}:undefined);
      }
      return p;
    }catch(e){ console.warn(e); toast('写入共享文件夹失败，改为下载：'+e.message); }
  }
  const dlName=stampExportName(name);
  recordExportHistory({kind,name:dlName,path:dlName,inWorkspace:false});
  const u=URL.createObjectURL(blob); download(u,dlName); setTimeout(()=>URL.revokeObjectURL(u),8000); return null;
}
const XLSX_TYPE='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/* ---------- 逐个视图出图：报告、批量导出共用。临时切到浅色、分析页，结束后恢复原来的视图 ---------- */
const curTab=()=>!$('#overviewView').hidden?'overview':!$('#board').hidden?'board':!$('#reportView').hidden?'report':!$('#lineupView').hidden?'lineup':($('#npdView')&&!$('#npdView').hidden)?'npd':($('#planView')&&!$('#planView').hidden)?'plan':'explore';
async function withViews(fn,opt){
  opt=opt||{};
  const root=document.documentElement, keep={st:clone(STATE),mkt:CUR_MKT,item:ACTIVE_ITEM,tab:curTab(),theme:root.dataset.theme,lock:PANE_LOCK,last:ls.get('last',null)};
  if(opt.light!==false) root.dataset.theme='light'; PANE_LOCK=true; if(keep.tab!=='explore') setTab('explore');
  try{ return await fn(); }
  finally{
    if(keep.theme) root.dataset.theme=keep.theme; else delete root.dataset.theme;
    PANE_LOCK=keep.lock; STATE=normCfg(keep.st); CUR_MKT=keep.mkt; ls.set('market',CUR_MKT); RANKS.clear(); ACTIVE_ITEM=keep.item;
    BRIDGE.instant=false; try{ if(chart){ chart.clear(); chart.resize({width:'auto',height:'auto'}); } }catch(e){} render(); if(keep.tab!=='explore') setTab(keep.tab); hideLoading();
  }
}
function useCfg(cfg,period){   // 套用常用分析的设置（不改市场）
  const s=Object.assign(clone(DEFAULT),clone(cfg)); if(period) s.period=period;
  STATE=normCfg(s); dropStaleFilters();
}
async function snapView(width,noImg){   // 当前 STATE → 渲染 → 图片 + 结果
  try{ chart&&chart.clear(); }catch(e){}   // 清掉上一张图，避免残影
  BRIDGE.instant=true; render(); BRIDGE.instant=false; await tick();
  let img=null;
  let hot=null;
  if(!noImg&&chart&&!$('#chart').hidden){ try{ if(width) chart.resize({width}); img=chartImage('#ffffff',true); hot=chartImage.hot; }catch(e){ console.warn(e); } }
  const r=window.AnyD.result(), isTime=!!(STATE.x&&F(STATE.x)&&F(STATE.x).kind==='time');
  if(isTime&&r.table){ const body=r.table.slice(1).filter(x=>x[0]!=='合计'); if(body.length>24) r.table=[r.table[0],...body.slice(-24)]; }   // 3.6.2：按月的表显示整个期间（以前只取最近 10 个月），超过 24 个月才取最近 24 个月并去掉合计
  return {img,hot,r,name:dimName(),isTime};
}

/* ---------- 批量导出：一个文件夹里的全部分析 → AnyD导出/<文件夹>/图片 + 表格 ---------- */
/* ============================== 4.0.0 导出 hitlist DB 表 ==============================
   和现在的 hitlist DB 表一样：按年份分工作表，47 列（列名、顺序一致），后面接原表多出来的列（别的国家没有就空着）。
   集团、分类1、F/B、ASP、价位段按当前口径填；分类2 空着；缺失的尺寸保持为空。
   流式写 xlsx：一行一行生成 XML、边压缩边算 CRC，28 万行也不会一次占满内存。 */
const HITLIST_COLS=[['国家','COUNTRY'],['month','@ym'],['Group','@GROUPF'],['BRAND','BRAND'],['MODEL','MODEL'],['CONSTR.2','CONSTR'],['NO. OF DOORS','DOORS'],['F/B','FB'],['分类1','@SEG'],['分类2','@blank'],
  ['NO. OF DRAWER D','DRAWERS'],['FREEZ. POSITION','FREEZPOS'],['HEIGHT IN CM','HEIGHT'],['WIDTH IN CM','WIDTH'],['DEPTH IN CM','DEPTH'],['MATERIAL','MATERIAL'],['COLOR','COLOR'],['21EN.EFF.CLASS','EEC'],['NOFROST SYSTEM','NOFROST'],
  ['NET LTRS. TOTAL','VOL'],['NETFRIG. LTRS.','VOLFRIG'],['NETFREEZER LTR.','VOLFRZ'],['FREEZER STARS','STARS'],['21 NOISE LEVEL CLASS','NOISECLS'],['NOISE LEVEL DB','NOISEDB'],['FRONT DECORAT.','FRONT'],['ICE-CUBE DISPEN','ICE'],
  ['WATER DISPENSER','WATER'],['0° COOLING','ZERO'],['DISPLAY','DISPLAY'],['MOUNTING SYSTEM','MOUNT'],['INVERTER MOTOR','INVERTER'],['DOOR INSIDE DOO','DID'],['SMART CONNECT','SMART'],['21 EN.CONS.YEAR','KWH'],
  ['FIRSTACTIVITYMONTHLY','FIRST'],['SALES UNITS','UNITS'],['SALES UNITS%','UNITSPCT'],['SALES EUR','EUR'],['SALES VALUE%','EURPCT'],['D.UNW. SALES','DUNW'],['D.WGT. SALES','DWGT'],['PRICE INDEX%','PI'],['PRICE EUR/UN.','PRICE'],['TOS VAL','TOS'],['ASP','@asp'],['价位段','@PB']];
function hitlistColumns(ds){
  const C=ds.cols, D=ds.dcols, asp=rowAsp(ds), cat=c=>i=>{ const l=c.labels[c.codes[i]]; return l===EMPTY||l==='(空)'?'':l; }, num=c=>i=>{ const v=c.vals[i]; return Number.isFinite(v)?v:''; }, none=()=>'';
  const of=k=>{ if(k==='@ym') return i=>ds.ym[i]; if(k==='@blank') return none; if(k==='@asp') return i=>Number.isFinite(asp[i])?+asp[i].toFixed(4):''; if(k[0]==='@'){ const d=D[k.slice(1)]; return d?cat(d):none; }
    const c=C[k]; if(!c) return none; return c.kind==='num'?num(c):cat(c); };
  const cols=HITLIST_COLS.map(([h,k])=>({h,get:of(k)}));
  Object.entries(C).filter(([k])=>k.startsWith('X:')).forEach(([k,c])=>cols.push({h:c.header||k.slice(2),get:c.kind==='num'?num(c):cat(c)}));   // 原表多出来的列
  return cols;
}
const XT=(()=>{ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; })();
async function deflateEntry(name,chunks){   // chunks：异步生成字符串
  const enc=new TextEncoder(), cs=new CompressionStream('deflate-raw'), w=cs.writable.getWriter(), out=new Response(cs.readable).blob(); let crc=0xFFFFFFFF, size=0;
  for await(const str of chunks){ const b=enc.encode(str); for(let i=0;i<b.length;i++) crc=XT[(crc^b[i])&255]^(crc>>>8); size+=b.length; await w.write(b); }
  await w.close(); const blob=await out; return {name,crc:(crc^0xFFFFFFFF)>>>0,size,blob};
}
function zipDeflated(entries){
  const enc=new TextEncoder(), parts=[], cen=[]; let off=0;
  for(const f of entries){ const nm=enc.encode(f.name), cz=f.blob.size;
    const lh=new DataView(new ArrayBuffer(30)); [[0,0x04034b50,4],[4,20,2],[6,0x0800,2],[8,8,2],[12,0x21,2],[14,f.crc,4],[18,cz,4],[22,f.size,4],[26,nm.length,2]].forEach(([o,v,n])=>n===4?lh.setUint32(o,v,true):lh.setUint16(o,v,true));
    const ch=new DataView(new ArrayBuffer(46)); [[0,0x02014b50,4],[4,20,2],[6,20,2],[8,0x0800,2],[10,8,2],[14,0x21,2],[16,f.crc,4],[20,cz,4],[24,f.size,4],[28,nm.length,2],[42,off,4]].forEach(([o,v,n])=>n===4?ch.setUint32(o,v,true):ch.setUint16(o,v,true));
    parts.push(new Uint8Array(lh.buffer),nm,f.blob); cen.push(new Uint8Array(ch.buffer),nm); off+=30+nm.length+cz; }
  const cs=cen.reduce((a,b)=>a+b.length,0), e=new DataView(new ArrayBuffer(22)); e.setUint32(0,0x06054b50,true); e.setUint16(8,entries.length,true); e.setUint16(10,entries.length,true); e.setUint32(12,cs,true); e.setUint32(16,off,true);
  return new Blob([...parts,...cen,new Uint8Array(e.buffer)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
const xesc=v=>String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const colRef=j=>{ let s='',n=j+1; while(n>0){ const m=(n-1)%26; s=String.fromCharCode(65+m)+s; n=Math.floor((n-1)/26); } return s; };
async function* sheetXml(cols,rows,onRow){
  const refs=cols.map((_,j)=>colRef(j)), cell=(v,j,r)=>v===''||v==null?'':typeof v==='number'?`<c r="${refs[j]}${r}"><v>${v}</v></c>`:`<c r="${refs[j]}${r}" t="inlineStr"><is><t>${xesc(v)}</t></is></c>`;
  yield '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>';
  yield `<row r="1">${cols.map((c,j)=>cell(c.h,j,1)).join('')}</row>`;
  let buf=[]; for(let k=0;k<rows.length;k++){ const i=rows[k], r=k+2; buf.push(`<row r="${r}">${cols.map((c,j)=>cell(c.get(i),j,r)).join('')}</row>`); if(buf.length>=500){ yield buf.join(''); buf=[]; if(onRow) await onRow(k+1); } }
  if(buf.length) yield buf.join(''); yield '</sheetData></worksheet>';
}
async function* once(s){ yield s; }
async function hitlistBlob(ds,onProgress){
  const cols=hitlistColumns(ds), MC=ds.cols.COUNTRY, idx=[...Array(ds.n).keys()].sort((a,b)=>(ds.ym[a]-ds.ym[b])||(MC?MC.codes[a]-MC.codes[b]:0)||(a-b));
  const years=[...new Set(idx.map(i=>Math.floor(ds.ym[i]/100)))], byY=new Map(years.map(y=>[y,[]])); idx.forEach(i=>byY.get(Math.floor(ds.ym[i]/100)).push(i));
  const entries=[], names=years.map(y=>`${String(y).slice(2)}年`); let done=0;
  for(const [si,y] of years.entries()){ const rows=byY.get(y); entries.push(await deflateEntry(`xl/worksheets/sheet${si+1}.xml`,sheetXml(cols,rows,async n=>{ if(onProgress) await onProgress(done+n,ds.n); }))); done+=rows.length; }
  const W='http://schemas.openxmlformats.org/', R=W+'officeDocument/2006/relationships';
  const fixed=[['[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${W}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${names.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${W}package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${W}spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${names.map((n,i)=>`<sheet name="${xesc(n)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${W}package/2006/relationships">${names.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${R}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`]];
  const head=[]; for(const [n,x] of fixed) head.push(await deflateEntry(n,once(x)));
  return {blob:zipDeflated([...head,...entries]),years:names,rows:ds.n,cols:cols.length,extra:cols.length-HITLIST_COLS.length};
}
async function hitlistCsvBlob(ds,onProgress){
 const cols=hitlistColumns(ds),years=[...new Set(Array.from(ds.ym,y=>Math.floor(y/100)))].sort(),entries=[];
 const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';let done=0;
 for(const year of years){
  async function* lines(){yield '\uFEFF'+cols.map(c=>q(c.h)).join(',')+'\r\n';let buf=[];
   for(let i=0;i<ds.n;i++)if(Math.floor(ds.ym[i]/100)===year){buf.push(cols.map(c=>q(c.get(i))).join(',')+'\r\n');done++;if(buf.length>=500){yield buf.join('');buf=[];await onProgress(done,ds.n);}}
   if(buf.length)yield buf.join('');
  }
  entries.push(await deflateEntry(`${String(year).slice(2)}年.csv`,lines()));
 }
 return {blob:new Blob([zipDeflated(entries)],{type:'application/zip'}),years:years.map(y=>`${String(y).slice(2)}年`),rows:ds.n,cols:cols.length,extra:cols.length-HITLIST_COLS.length};
}
async function exportHitlist(format='xlsx'){
  if(!['xlsx','csv'].includes(format))throw new Error('导出格式只能是 xlsx 或 csv');
  if(!DS||DS.source.type==='sample') return toast('请先导入数据');
  if(!('CompressionStream' in window)) return toast('浏览器版本太旧，不支持导出，请用新版 Edge / Chrome');
  const a=ymText(ymOfA(DS.baseA)), b=ymText(ymOfA(DS.baseA+DS.span-1)), name=`hitlist DB 表_${a}_${b}.${format==='csv'?'zip':'xlsx'}`;
  // 28 万行生成耗时较长，趁用户点击手势有效提前弹出「另存为」选择保存位置
  let preHandle=null;
  if(!isAutoExport()&&exportAskSaveOn()&&typeof window.showSaveFilePicker==='function'){
    const fh=await pickSaveHandle(name);
    if(fh&&fh.cancelled){ toast('已取消导出'); return null; }
    if(fh&&typeof fh.createWritable==='function') preHandle=fh;
  }
  try{ return await withOperation('导出 hitlist DB 表',['生成表格','保存文件'],async()=>{
    const progress=async(n,t)=>{ operationStage(0,`生成表格… ${nf0.format(n)} / ${nf0.format(t)} 行`,{completed:n,total:t,unit:'行'}); await tick(); };
    const r=format==='csv'?await hitlistCsvBlob(DS,progress):await hitlistBlob(DS,async(n,t)=>{ operationStage(0,`生成表格… ${nf0.format(n)} / ${nf0.format(t)} 行`,{completed:n,total:t,unit:'行'}); await tick(); });
    operationStage(1,'保存文件…');
    const path=await exportOut('hitlist',name,r.blob,'',{handle:preHandle}); toast(`已导出 hitlist DB 表（${r.years.join('、')}，${nf0.format(r.rows)} 行，${r.cols} 列${r.extra?`，含原表多出来的 ${r.extra} 列`:''}）`);
    return {path,name,years:r.years,rows:r.rows,cols:r.cols,extra:r.extra}; }); }
  catch(e){ toast('导出失败：'+e.message); throw e; }
}
/* 简单 zip（不压缩：图片和 xlsx 本身已压缩），文件名用 UTF-8，中文不乱码 */
function zipBlob(files){
  const enc=new TextEncoder(), T=zipBlob.T||(zipBlob.T=(()=>{ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; })());
  const crc=d=>{ let c=0xFFFFFFFF; for(let i=0;i<d.length;i++) c=T[(c^d[i])&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; };
  const parts=[], cen=[]; let off=0;
  for(const f of files){ const nm=enc.encode(f.name), d=f.data, c=crc(d);
    const lh=new DataView(new ArrayBuffer(30)); [[0,0x04034b50,4],[4,20,2],[6,0x0800,2],[12,0x21,2],[14,c,4],[18,d.length,4],[22,d.length,4],[26,nm.length,2]].forEach(([o,v,n])=>n===4?lh.setUint32(o,v,true):lh.setUint16(o,v,true));
    const ch=new DataView(new ArrayBuffer(46)); [[0,0x02014b50,4],[4,20,2],[6,20,2],[8,0x0800,2],[14,0x21,2],[16,c,4],[20,d.length,4],[24,d.length,4],[28,nm.length,2],[42,off,4]].forEach(([o,v,n])=>n===4?ch.setUint32(o,v,true):ch.setUint16(o,v,true));
    parts.push(new Uint8Array(lh.buffer),nm,d); cen.push(new Uint8Array(ch.buffer),nm); off+=30+nm.length+d.length; }
  const cs=cen.reduce((a,b)=>a+b.length,0), e=new DataView(new ArrayBuffer(22)); e.setUint32(0,0x06054b50,true); e.setUint16(8,files.length,true); e.setUint16(10,files.length,true); e.setUint32(12,cs,true); e.setUint32(16,off,true);
  return new Blob([...parts,...cen,new Uint8Array(e.buffer)],{type:'application/zip'});
}
/* 导出一个主题的图表：图卡 → PNG + Excel；数据表卡片 → Excel；型号榜卡片 → Excel（含型号榜）。
   已连接智小能：写进 AnyD导出/<主题>/图片|表格；没连接：打成一个 zip 下载（浏览器一次只让下载一个文件） */
async function exportFolderAll(folderQ,kinds,opt){
  opt=opt||{};
  // 批量导出多文件：趁用户点击手势有效，只弹一次「选择目标文件夹」，批内所有文件自动防覆盖写入
  let customDir=opt.targetDir||null;
  if(!customDir&&!isAutoExport()&&exportAskSaveOn()&&typeof window.showDirectoryPicker==='function'){
    const dir=await pickExportDir();
    if(dir&&dir.cancelled){ toast('已取消导出'); return {folder:'',files:[],zipped:false,cancelled:true}; }
    if(dir&&typeof dir.getFileHandle==='function') customDir=dir;
  }
  return withOperation('导出看板图表',['生成图表与表格','打包并保存'],()=>exportFolderAllInner(folderQ,kinds,Object.assign({},opt,{targetDir:customDir})));
}
async function exportFolderAllInner(folderQ,kinds,opt){
  kinds=kinds&&kinds.length?kinds:['png','xlsx']; opt=opt||{};
  const fid=folderQ===undefined?(BOARD_FOLDER===undefined?null:BOARD_FOLDER):folderIdOf(folderQ,false), bp=periodOf(fid), fname=folderName(fid);
  const items=itemsIn(fid).filter(x=>!opt.onBoard||x.onBoard);
  if(!items.length) throw new Error(opt.onBoard?`看板「${fname}」这一页还没有卡片`:`「${fname}」里还没有常用分析`);
  await ensureXLSX(); const files=[], zip=[], used=new Set(), customDir=opt.targetDir||null;
  const uniq=n=>{ let k=n, i=2; const m=n.match(/^(.*?)(\.\w+)$/); while(used.has(k)) k=`${m[1]}(${i++})${m[2]}`; used.add(k); return k; };
  const put=async(kind,name,blob)=>{
    name=uniq(name);
    if(customDir){
      const sub=await customDir.getDirectoryHandle(kind==='png'?'图片':'表格',{create:true});
      const finalName=await uniqueNameInDir(sub,name);
      const fh=await sub.getFileHandle(finalName,{create:true});
      await writeBlobToHandle(fh,blob);
      files.push(`${customDir.name}/${kind==='png'?'图片':'表格'}/${finalName}`);
    }else if(BRIDGE.dir){
      files.push(await exportOut(kind,name,blob,fname,{silent:true})||name);
    }else{
      zip.push({name:(kind==='png'?'图片/':'表格/')+name,data:new Uint8Array(await blob.arrayBuffer())}); files.push(name);
    }
  };
  await withViews(async()=>{
    for(const [i,it] of items.entries()){
      showLoading(`正在导出：${it.name}`,{completed:i,total:items.length,unit:'项分析'}); await tick();
      const tmk=topicMkt(fid); if(tmk){ CUR_MKT=tmk; RANKS.clear(); }
      useCfg(it.cfg,bp.on&&bp.from&&bp.to?{k:'custom',from:bp.from,to:bp.to}:null); ACTIVE_ITEM=it.id;
      BRIDGE.instant=true; render(); BRIDGE.instant=false; await tick();
      const base=dimName(), vw=it.view||'chart', pre=vw==='table'?'数据表_':vw==='models'?'型号榜_':'';
      if(vw==='chart'&&kinds.includes('png')){ const c=await chartCardCanvas(); if(c) await put('png',base+'.png',await new Promise(r=>c.toBlob(r,'image/png'))); }
      if(kinds.includes('xlsx')||vw!=='chart') await put('xlsx',pre+base+'.xlsx',b64Blob(window.AnyD.xlsx(),XLSX_TYPE));
      await tick();
    }
  });
  operationStage(1,customDir||BRIDGE.dir?'整理导出结果…':'打包导出文件…');await tick();
  if(!customDir&&!BRIDGE.dir&&zip.length){ await exportOut('other',dirSafe(fname)+'_图表.zip',zipBlob(zip),fname); }
  return {folder:customDir?customDir.name:fname,files,zipped:!customDir&&!BRIDGE.dir,customDir:!!customDir};
}

/* ---------- 分析报告 ----------
   全面诊断：按当前数据自动排章节（市场概况 / 竞争格局 / 产品结构 / 重点关注 / 热销型号）；
   专题报告：一个文件夹、自选的常用分析，或智小能给出的一组设置码。
   每节 = 图 + 数据要点（工作台按数据整理）+ 可选的解读文字（智小能写）+ 前 10 行数据 + 口径。 */
function fullSections(o){
  const multi=mktCol()&&mktCol().labels.length>1&&CUR_MKT==='ALL';
  return buildModuleSections({tier:o.tier||'full',modules:o.modules||null,focus:o.focus&&o.focus.value?o.focus:null,period:o.period||{preset:'lastyear'},multi});
}
/* 4.18：三层自动总结（离线、确定性；只引用各节 facts / kpis / 型号表，不编数字）：执行摘要 4 卡片 + 每章要点 + 机会 / 风险 / 行动建议 */
function buildAutoReportSummary(rp,focusOpt){
  const secs=rp.sections||[], clip=(s,n)=>{ s=String(s||'').replace(/\s+/g,' ').trim(); return s.length>n?s.slice(0,n-1)+'…':s; };
  const first=s=>((s&&s.facts)||[]).find(f=>!/^注意/.test(f))||'';
  const inCh=names=>secs.filter(s=>names.includes(s.chapter)&&!s.lineupMatrix&&!s.pkTable);
  const lead=(names,max,w)=>{ const out=[]; for(const s of inCh(names)){ const f=first(s); if(f&&!out.some(x=>x.endsWith(clip(f,w||90)))) out.push(`${s.title}：${clip(f,w||90)}`); if(out.length>=max) break; } return out; };
  const kp=(rp.kpis||[]).slice(0,3).map(k=>`${k.name} ${k.value}`+(k.change?`（${String(k.change).replace(/[▲▼■]\s*/,'').trim()}）`:''));
  const fm=rp.focusName||(focusOpt&&focusOpt.value?[].concat(focusOpt.value).join('、'):'')||((secs.find(s=>s.chapter==='重点品牌深度攻防')||{}).title||'').split(' ')[0];
  const cards=[], add=(tag,title,lines)=>{ lines=lines.filter(Boolean).slice(0,5); if(lines.length) cards.push({tag,title,lines}); };
  add('大盘定调','市场大盘',[...kp,...lead(['市场大盘与走势'],3)]);
  add('竞争态势','品牌竞争格局',lead(['品牌竞争格局'],4));
  add('产品结构','产品与价格趋势',lead(['品类与形态结构','价格带与定价效率','尺寸与容积规格','能效与核心卖点配置','外观与材质趋势','新品迭代与生命周期'],5));
  const ms=secs.find(s=>s.models&&s.models.length), m1=ms&&ms.models[0];
  if(fm&&inCh(['重点品牌深度攻防']).length) add(`${fm} 表现`,'关注品牌',lead(['重点品牌深度攻防'],4));
  else add('效率与爆款','铺货效率与爆款',[...lead(['渠道铺货与单产效率'],2),...(m1?[`销量第 1 的型号 ${m1.型号}（${m1.品牌}）销量 ${m1.销量}`]:[]),...lead(['热销爆款与集中度'],1)]);
  const notes={}, byCh=new Map();
  secs.forEach(s=>{ if(!s.chapter||s.lineupMatrix||s.pkTable) return; if(!byCh.has(s.chapter)) byCh.set(s.chapter,[]); byCh.get(s.chapter).push(s); });
  byCh.forEach((arr,ch)=>{ const fs=arr.flatMap(s=>s.facts||[]).filter(f=>!/^注意/.test(f)), a=first(arr[0]),
      up=fs.find(f=>/^(涨得最多|升得最多|增长贡献最多|份额变化（同比）最高|同比增长率最高|最大配置组合)/.test(f)),
      dn=fs.find(f=>/^(跌得最多|降得最多|拖累最多)/.test(f)||/共 \d+ 期超出警戒带/.test(f));
    const parts=[a,up,dn].filter((x,i,r)=>x&&r.indexOf(x)===i).map(x=>clip(x,85)); if(parts.length) notes[ch]=clip(parts.join('；'),230); });
  const allF=[]; secs.forEach(s=>(s.facts||[]).forEach(f=>allF.push({s,f})));
  const opp=[], risk=[], put=(arr,x)=>{ if(x&&!arr.includes(x)) arr.push(x); };
  allF.forEach(({s,f})=>{
    const mLow=f.match(/；最低：([^；]+[-−]\d[^；]*)$/);
    const posHead=mLow?f.slice(0,mLow.index):f;
    if(/^(涨得最多|升得最多|增长贡献最多|同比增长率最高|份额变化（同比）最高|量少额多|增速又高于整体|不大但增速高于整体|最大配置组合)/.test(f)){
      if(!/最高：[^；]+[-−]/.test(posHead)) put(opp,`${s.title}：${clip(posHead,96)}`);
    }
    if(mLow) put(risk,`${s.title}：下降最多为 ${clip(mLow[1],80)}`);
    if(/^(跌得最多|降得最多|拖累最多)/.test(f)||/共 \d+ 期超出警戒带/.test(f)) put(risk,`${s.title}：${clip(f,100)}`);
    else if(/^注意/.test(f)) put(risk,`${s.title}：${clip(f.replace(/^注意：?/,''),100)}`); });
  const cv=typeof ruleCoverage==='function'?ruleCoverage():null;
  if(cv&&cv.units<0.95) put(risk,`分类口径只覆盖 ${fmt(cv.units,'pct')} 销量，其余归入「${cv.fallback}」，涉及分类的结论需结合这一点解读。`);
  const act=[];
  if(opp[0]) put(act,`【产品企划】优先围绕增长信号加码：${opp[0]}`);
  const px=allF.find(({s,f})=>s.chapter==='价格带与定价效率'&&/^(涨得最多|份额变化（同比）最高|量少额多)/.test(f)); if(px) put(act,`【定价与结构】关注价位带机会：${px.s.title}：${clip(px.f.split('；最低：')[0],90)}`);
  const fd=fm&&allF.find(({s,f})=>s.chapter==='重点品牌深度攻防'&&(/^(跌得最多|降得最多)/.test(f)||/；最低：[^；]+[-−]/.test(f)));
  if(fd) put(act,`【竞争与渠道】${fm} 需补强：${fd.s.title}：${clip(fd.f,90)}`);
  else if(risk[0]) put(act,`【竞争与渠道】复核下滑或异常项：${risk[0]}`);
  if(m1) put(act,`【爆款聚焦】以销量第 1 的型号 ${m1.型号}（${m1.品牌}）为标杆，对照规格与价位梳理自有阵容缺口。`);
  if(!risk.length) risk.push('各图表未出现明显的下滑或异常提示（仍建议结合业务背景复核）。');
  const has=cards.length||Object.keys(notes).length||opp.length||act.length;
  return has?{execCards:cards,chapterNotes:notes,closing:{opportunities:opp.slice(0,5),risks:risk.slice(0,4),actions:act.slice(0,4),note:'以上结论由工作台按当前数据的要点自动归纳，行动建议为基于数据规律的推导，仅供参考，请结合业务判断。'}}:null;
}
/* 自动总结的 HTML 片段：报告页、导出 HTML、Word 共用（用表格排版，Word 也能正常显示） */
function axExecHtml(as){
  const cs=as&&as.execCards; if(!cs||!cs.length) return '';
  const rows=[]; for(let i=0;i<cs.length;i+=2) rows.push(cs.slice(i,i+2));
  return `<div class="ax-box"><div class="lab">执行摘要</div><table class="ax-grid">${rows.map(r=>`<tr>${r.map(c=>`<td class="ax-card"><div class="ax-h">${esc(c.title)}<span>${esc(c.tag)}</span></div><ul>${c.lines.map(l=>`<li>${esc(l)}</li>`).join('')}</ul></td>`).join('')}${r.length<2?'<td class="ax-card ax-empty"></td>':''}</tr>`).join('')}</table></div>`;
}
const axNoteHtml=(as,ch)=>as&&as.chapterNotes&&as.chapterNotes[ch]?`<p class="ax-note"><b>本章要点</b>${esc(as.chapterNotes[ch])}</p>`:'';
function axClosingHtml(as,id,h2cls){
  const c=as&&as.closing; if(!c||!(c.opportunities.length||c.risks.length||c.actions.length)) return '';
  const col=(cls,t,arr)=>`<td class="ax-col ${cls}"><div class="ax-h">${t}</div>${arr.length?`<ul>${arr.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p class="note">暂无</p>'}</td>`;
  return `<div class="ax-box ax-closing" id="${id}"><h2 class="${h2cls}">总结：机会点、风险预警与行动建议</h2><table class="ax-grid ax3"><tr>${col('opp','增长机会',c.opportunities)}${col('risk','风险预警',c.risks)}${col('act','行动建议',c.actions)}</tr></table><p class="note ax-foot">${esc(c.note||'')}</p></div>`;
}
function folderSections(fid){ const bp=periodOf(fid), m=topicMkt(fid); return itemsIn(fid).map(it=>({title:it.name,item:it,mkt:m,chapter:it.chapter,why:it.why,period:bp.on&&bp.from&&bp.to?{k:'custom',from:bp.from,to:bp.to}:null})); }
function textFor(texts,i,title){ if(!texts) return ''; if(Array.isArray(texts)) return texts[i]||''; return texts[title]||''; }
async function makeReport(o){
  requireProjectRules();
  o=o||{}; const type=o.type||'full';
  if(type==='strategy') return makeStrategyReport(o);
  REPORT_DEPTH++;try{
  let defs, folder;
  if(type==='full'){ defs=fullSections(o); folder=o.folder||'全面诊断'; }
  else if(type==='folder'){ const fid=o.folderId&&folderOf(o.folderId)?o.folderId:o.folder==null?(BOARD_FOLDER===undefined?null:BOARD_FOLDER):folderIdOf(o.folder,false); defs=folderSections(fid); folder=folderName(fid); if(!defs.length) throw new Error(`「${folder}」里还没有常用分析`); }
  else{ defs=[]; (o.items||[]).forEach(n=>{ const it=findItem(n); defs.push({title:it.name,item:it}); });
    (o.sections||[]).forEach(s=>{ if(s.lineupMatrix||s.pkTable){ defs.push(clone(s)); return; } if(s.cfg){ defs.push({title:s.title,cfgRaw:s.cfg,mkt:s.mkt,models:s.models,view:s.view,text:s.text,chapter:s.chapter,why:s.why,itemId:s.itemId}); return; } if(s.analysis){ const it=findItem(s.analysis); defs.push({title:s.title||it.name,item:it,text:s.text,chapter:s.chapter,why:s.why}); } else defs.push({title:s.title||'',spec:s.spec||{},text:s.text,chapter:s.chapter,why:s.why}); });
    folder=o.folder||'专题报告'; if(!defs.length) throw new Error('请给出要放进报告的常用分析（items）或设置码（sections）'); }
  if(Array.isArray(o.lineups)&&o.lineups.length){
    for(const q of o.lineups){
      const lu=luFindByName(q);
      luBuildReportSections(lu,o.includePk?'both':'matrix').forEach(sec=>defs.push(sec));
    }
  }
  const W=900, out={type,folder,sections:[],errors:[]}, keepMkt=CUR_MKT;
  const live=!!o.live;   // 报告页：不出图片，留下图表设置（可交互）
  await withViews(async()=>{
    // 封面上的总体指标：统计范围 = 报告期间、当前市场、无条件
    showLoading('生成报告：总体指标…'); await tick();
    if(type==='full'){ applyView(Object.assign({period:o.period||{preset:'lastyear'}},keepMkt!=='ALL'?{market:keepMkt}:{})); const s=await snapView(); out.kpis=s.r.kpis; out.period=s.r.period; }
    const mk=keepMkt;
    for(const [i,d] of defs.entries()){
      showLoading(`生成报告 ${i+1}/${defs.length}：${d.title}`,{completed:i,total:defs.length,unit:'个章节'}); await tick();
      if(d.lineupMatrix||d.pkTable){
        out.sections.push({
          chapter:d.chapter||'产品阵容与对阵', title:d.title||'产品对阵', why:d.why||'', kind:d.kind||(d.pkTable?'lineupPk':'lineupMatrix'),
          lineupId:d.lineupId||null, lineupMatrix:d.lineupMatrix?clone(d.lineupMatrix):null, pkTable:d.pkTable?clone(d.pkTable):null,
          cardPrefs:d.cardPrefs?clone(d.cardPrefs):undefined, emptyRowsMode:d.emptyRowsMode||undefined,
          period:d.period||periodText(...resolvePeriod(STATE.period)), market:d.market||marketText(), scope:d.scope||'',
          facts:Array.isArray(d.facts)?d.facts.slice():[], text:d.text||textFor(o.texts,i,d.title||'产品对阵'),
        });
        continue;
      }
      let errs=[];
      if(d.item){ CUR_MKT=d.mkt||mk; RANKS.clear(); useCfg(d.item.cfg,d.period||null); }
      else if(d.cfgRaw){ CUR_MKT=d.mkt||mk; RANKS.clear(); useCfg(d.cfgRaw); }
      else{ const sp=Object.assign({},d.spec); if(!sp.market&&mk!=='ALL') sp.market=mk; let r=applyView(sp); if(!r.ok&&d.alt){ r=applyView(Object.assign(sp,d.alt)); } errs=r.ok?[]:r.errors;
        if(!r.ok&&r.errors.some(e=>/字段|没有/.test(e))){ out.errors.push(`「${d.title}」跳过：${r.errors.join('；')}`); continue; }
        if(r.ok&&d.spec.chart){ const why=chartWhyNot(d.spec.chart); if(why){ out.errors.push(`「${d.title}」跳过：这份数据画不了（${why}）`); continue; } } }   // 3.5.0：小众图条件不满足时跳过
      const vw=(d.item&&d.item.view)||d.view||null; if(vw==='models') d.models=true;
      const s=await snapView(W,vw==='table'), r=s.r;
      const sec={chapter:d.chapter||'',title:d.title||r.title,why:d.why||'',name:s.name,img:d.models||vw==='table'?null:s.img,hot:d.models||vw==='table'?null:s.hot,live:live&&!d.models&&vw!=='table'?{spec:chartSpec(lastRes,tokens(),false),res:lastRes,cfg:clone(STATE),mkt:CUR_MKT}:null,viewTitle:r.title,period:r.period,market:marketText(),scope:r.scope,read:String(r.read||'').replace(/点任意一个数[^。]*。?/,''),
        isTime:s.isTime,itemId:d.item?d.item.id:(d.itemId&&LIB.items.some(x=>x.id===d.itemId)?d.itemId:null),cardView:vw,tableMain:vw==='table',cfg:clone(STATE),mkt:CUR_MKT,facts:(r.facts||[]).slice().sort((a,b)=>(r.view&&r.view.compare!=='none')?(/涨|跌|同期/.test(b)-/涨|跌|同期/.test(a)):0),notes:r.notes||[],table:d.models?null:(r.table||[]).slice(0,vw==='table'?31:s.isTime?26:11),models:d.models?(r.models||[]).slice(0,10):null,kpis:vw!=='table'&&!d.models&&$('#chart').hidden?r.kpis:null,text:d.text||textFor(o.texts,i,d.title||r.title),view:r.view,errors:errs};
      out.sections.push(sec);
    }
  },{light:!live});
  const uniq=a=>[...new Set(a.filter(Boolean))];
  if(!out.period) out.period=uniq(out.sections.map(s=>String(s.period).split(' vs ')[0])).join('、');
  out.market=uniq(out.sections.map(s=>s.market)).join('、')||marketText();
  out.title=o.title||(type==='full'?`${marketText()} · 市场诊断报告（${out.period||''}）`:`${folder} · 分析报告`);
  out.summary=o.summary||'';
  out.points=out.sections.filter(s=>s.facts.length).slice(0,8).map(s=>`${s.title}：${s.facts[0]}`);
  out.tier=o.tier||null; out.focusName=o.focus&&o.focus.value?[].concat(o.focus.value).join('、'):'';
  out.autoSummary=buildAutoReportSummary(out,o.focus);   // 4.18：三层自动总结
  out.provenance=provenance();out.sourceType=DS.source&&DS.source.type;out.sourceToken=reportToken(out);
  if(!live) out.html=reportHtml(out);
  return out;
  }finally{REPORT_DEPTH--;}
}
const mdLite=t=>{   // 解读文字：空行分段，「- 」开头为列表，**加粗**
  const e=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>');
  return String(t||'').trim().split(/\n\s*\n/).map(p=>{ const ls=p.split('\n'); return ls.every(l=>/^\s*[-•·]\s+/.test(l))?'<ul>'+ls.map(l=>'<li>'+e(l.replace(/^\s*[-•·]\s+/,''))+'</li>').join('')+'</ul>':'<p>'+ls.map(e).join('<br>')+'</p>'; }).join('');
};
/* 3.6.2：3.6.0 及更早生成的报告里「近 12 个月」只存了最近 8 个月（旧版缺陷）；表头写的月数比实际存的多时标出来 */
function trendShort(m){ if(!m||m.length<2||!m[0]) return null; const out=[];
  m[0].forEach((hd,i)=>{ const g=/^近 (\d+) 个月/.exec(String(hd)); if(!g) return; const k=Math.max(0,...m.slice(1).map(r=>String(r[i]==null?'':r[i]).split(' / ').filter(x=>x.trim()!==''&&Number.isFinite(+x)).length)); if(k>=2&&k<+g[1]) out.push({i,n:+g[1],k}); });
  return out.length?out:null; }
/* 3.8.0：报告型号表量额并列（报告里有哪几项就列哪几项，旧报告照旧）；排名按生成时的排名依据 */
function modelReportRows(ms){ const f=ms&&ms[0]||{}, e=f.排名依据==='销售额', has=k=>Object.prototype.hasOwnProperty.call(f,k);
  if(!has('销售额')&&!e) return [['排名','型号','品牌','分类','销量','份额 %','销量同比 %','均价 €'],...ms.map(m=>[m.排名,m.型号,m.品牌,m.分类,m.销量,m.份额,m.销量同比,m.均价])];
  const C=[[e?'排名（按销售额）':'排名（按销量）','排名'],['型号','型号'],['品牌','品牌'],['销量','销量'],['销量份额 %','份额'],['销量同比 %','销量同比'],['销售额 €','销售额'],['销额份额 %','销额份额'],['销额同比 %','销额同比'],['均价 €','均价'],['型号 PI','型号 PI']].filter(([,k])=>has(k)||(k==='型号 PI'&&has('型号价格指数')));   /* 3.8.1：改名「型号 PI」，3.8.0 的报告存的是「型号价格指数」 */
  return [C.map(c=>c[0]),...ms.map(m=>C.map(([,k])=>k==='型号 PI'&&!(k in m)?m.型号价格指数:m[k]))]; }
function tableLabel(s){ if(!s.isTime) return '数据（前 10 行）'; const n=(s.table||[]).slice(1).filter(x=>x[0]!=='合计').length; return `数据（${n} 个月）`; }
function reportTable(m,maxCols){
  if(!m||m.length<2) return '';
  const short=new Map((trendShort(m)||[]).map(t=>[t.i,t]));
  const cols=Math.min(m[0].length,maxCols||10), fmtc=v=>typeof v==='number'?nf0.format(Math.round(v*100)/100):esc(v);
  const trend=new Set(m[0].map((h,i)=>/^近 \d+ 个月/.test(String(h))?i:-1).filter(i=>i>=0));   // 3.6.1：月度走势列不再是一长串数字
  const startOf=i=>{ const g=/（(\d{4})-(\d{2}) 起）/.exec(String(m[0][i]||'')); return g?{y:+g[1],m:+g[2]}:null; };
  const trendCell=(x,st)=>{ const v=String(x||'').split(' / ').map(Number).filter(Number.isFinite); if(v.length<2) return esc(x);
    const w=150,hh=22,mx=Math.max(...v),mn=Math.min(...v),r=mx-mn||1,pts=v.map((y,i)=>`${(i/(v.length-1)*w).toFixed(1)},${(hh-2-(y-mn)/r*(hh-4)).toFixed(1)}`).join(' '),up=v[v.length-1]>=v[0],k=y=>fmt(y,'int',true);
    /* 3.6.3：折线下面列出每个月的数字（每行 6 个月，带月份，最高值加粗）；Word 里去掉折线、数字按行排 */
    const lab=j=>{ if(!st) return ''; const t=st.y*12+st.m-1+j; return `${Math.floor(t/12)}-${String(t%12+1).padStart(2,'0')}`; }, rows=[];
    for(let a=0;a<v.length;a+=6) rows.push(v.slice(a,a+6).map((y,b)=>`<span class="tn${y===mx?' mx':''}">${st?`<i>${lab(a+b)}</i> `:''}${esc(nf0.format(Math.round(y)))}</span>`).join('<span class="sep"> · </span>'));
    return `<svg class="no-word" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" style="display:block"><polyline points="${pts}" fill="none" stroke="${up?'#2e8b57':'#d64545'}" stroke-width="1.5" stroke-linejoin="round"/></svg><div class="trend-nums">${rows.map(r=>`<div class="tr">${r}</div>`).join('')}</div>`; };
  return `<table class="data"><thead><tr>${m[0].slice(0,cols).map((x,i)=>`<th${trend.has(i)?' class="trend"':''}>${esc(x)}${short.has(i)?`<span class="trend-txt">本报告只存了最近 ${short.get(i).k} 个月</span>`:''}</th>`).join('')}</tr></thead><tbody>${m.slice(1).map(r=>`<tr>${r.slice(0,cols).map((x,i)=>`<td${trend.has(i)?' class="trend"':''}>${trend.has(i)?trendCell(x,startOf(i)):fmtc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function kpiTable(k){
  if(!k||!k.length) return '';
  return `<table class="kpis"><tr>${k.slice(0,5).map(x=>`<td><div class="k">${esc(x.name)}</div><div class="v">${esc(x.value)}</div><div class="c ${/▲/.test(x.change)?'up':/▼/.test(x.change)?'down':''}">${esc(x.change.replace(/[▲▼■]\s*/,''))}</div></td>`).join('')}</tr></table>`;
}
/* 热区 SVG：和图片同尺寸叠在上面，提示内容放在页尾脚本里（Word / 打印时去掉） */
function hotSvg(hot,i){
  if(!hot||!hot.shapes) return '';
  const el=x=>x[0]==='r'?`<rect x="${x[1]}" y="${x[2]}" width="${x[3]}" height="${x[4]}" data-t="${x[5]}"/>`:x[0]==='c'?`<circle cx="${x[1]}" cy="${x[2]}" r="${x[3]}" data-t="${x[4]}"/>`:`<path d="${x[1]}" data-t="${x[2]}"/>`;
  return `<svg class="hot no-word" data-s="${i}" viewBox="0 0 ${hot.w} ${hot.h}" preserveAspectRatio="none" aria-hidden="true">${hot.shapes.map(el).join('')}</svg>`;
}
const HOT_JS=`(function(){var T=window.ANYD_TIPS||{},tip=document.createElement('div');tip.className='atip';document.body.appendChild(tip);var cur=null;
function hide(){tip.style.display='none';if(cur){cur.classList.remove('on');cur=null;}}
function show(e){var t=e.target,k=t&&t.getAttribute&&t.getAttribute('data-t');if(k==null){hide();return;}var arr=T[t.parentNode.getAttribute('data-s')]||[];if(cur!==t){if(cur)cur.classList.remove('on');cur=t;t.classList.add('on');tip.innerHTML=arr[+k]||'';}
tip.style.display='block';var x=e.clientX+14,y=e.clientY+14,w=tip.offsetWidth,h=tip.offsetHeight;if(x+w>innerWidth-8)x=e.clientX-w-14;if(y+h>innerHeight-8)y=e.clientY-h-14;tip.style.left=Math.max(8,x)+'px';tip.style.top=Math.max(8,y)+'px';}
[].forEach.call(document.querySelectorAll('svg.hot'),function(s){s.addEventListener('mousemove',show);s.addEventListener('click',show);s.addEventListener('mouseleave',hide);});
addEventListener('scroll',hide,{passive:true});})();`;
/* 同一份章节编号供报告页、导出 HTML 和打印目录使用；标题只作文字，不作为 DOM id。 */
function reportOutline(sections,prefix=''){
  let chap='',ci=0,n=0;
  return sections.map((s,i)=>{let chapter=null;if(s.chapter&&s.chapter!==chap){chap=s.chapter;ci++;n=0;chapter={id:prefix+'c'+ci,label:ci+'. '+chap};}n++;return {id:prefix+'s'+i,label:(ci?ci+'.'+n:n)+' '+s.title,chapter,nested:ci>0};});
}
function reportToc(outline,top,summary,closing){
  return `<ol><li><a href="#${top}">报告首页</a></li><li><a href="#${summary}">核心结论 / 数据要点</a></li>${outline.map(x=>(x.chapter?`<li class="tc"><a href="#${x.chapter.id}">${esc(x.chapter.label)}</a></li>`:'')+`<li${x.nested?' class="ts"':''}><a href="#${x.id}">${esc(x.label)}</a></li>`).join('')}${closing?`<li class="tc"><a href="#${closing}">总结与行动建议</a></li>`:''}</ol>`;
}
/* 自包含：导出时复用。仅绑定当前报告的锚点，重画/切报告时释放监听。 */
function reportNavigation(nav,scope){
  if(!nav||!scope)return ()=>{};
  const links=Array.from(nav.querySelectorAll('a[href^="#"]')),pairs=links.map(a=>[a,scope.querySelector('[id="'+a.getAttribute('href').slice(1)+'"]')]).filter(x=>x[1]);
  let frame=0;
  const update=()=>{frame=0;let active=pairs[0];for(const p of pairs){if(p[1].getBoundingClientRect().top<=135)active=p;}
    if(scrollY>0&&innerHeight+scrollY>=document.documentElement.scrollHeight-2)active=pairs[pairs.length-1];
    for(const p of pairs){const on=p===active;p[0].classList.toggle('on',on);if(on)p[0].setAttribute('aria-current','location');else p[0].removeAttribute('aria-current');}};
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  const click=e=>{const a=e.target.closest('a');const p=pairs.find(x=>x[0]===a);if(!p||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();p[1].scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});p[1].tabIndex=-1;p[1].focus({preventScroll:true});};
  nav.addEventListener('click',click);window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);update();
  return ()=>{nav.removeEventListener('click',click);window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);cancelAnimationFrame(frame);};
}
function reportHtml(rp){
  if(rp&&rp.type==='strategy'&&typeof strategyReportHtml==='function') return strategyReportHtml(rp);
  const now=new Date(rp.provenance?.generatedAt||Date.now()), stamp=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  const src=(rp.sourceType||DS?.source?.type)==='sample'?'示例数据（虚构，仅演示）':'GfK 零售监测数据';
  const scrollTable=(m,n)=>'<div class="report-table">'+reportTable(m,n)+'</div>';
  const outline=reportOutline(rp.sections),ax=rp.autoSummary,closeHtml=axClosingHtml(ax,'report-closing','ch'),toc=reportToc(outline,'report-start','report-summary',closeHtml?'report-closing':null),body=[];
  rp.sections.forEach((s,i)=>{
    const entry=outline[i];if(entry.chapter)body.push(`<h2 class="ch" id="${entry.chapter.id}">${esc(entry.chapter.label)}</h2>`+axNoteHtml(ax,s.chapter));
    const id=entry.id,no=entry.label.split(' ')[0];
    body.push(`<section class="sec" id="${id}"><h3>${no} ${esc(s.title)}</h3><p class="sub">${esc(s.period)} · ${esc(s.market)}${s.viewTitle&&s.viewTitle!==s.title?' · '+esc(s.viewTitle):''}</p>
      ${s.why?`<p class="why">${esc(s.why)}</p>`:''}
      ${s.img?`<div class="cw"><img class="chart" src="${s.img}" data-w="600" alt="${esc(s.title)}">${hotSvg(s.hot,i)}</div>`:s.lineupMatrix?luMatrixHtml(s.lineupMatrix,s.cardPrefs):s.pkTable?luPkHtml(s.pkTable):s.kpis&&!s.models?kpiTable(s.kpis):''}
      ${s.text?`<div class="ai"><div class="lab">解读</div>${mdLite(s.text)}</div>`:''}
      ${s.facts.length?`<div class="pts"><div class="lab">数据要点</div><ul>${s.facts.map(f=>`<li class="${/^注意/.test(f)?'warn':''}">${esc(f)}</li>`).join('')}</ul></div>`:''}
      ${s.models?scrollTable([...modelReportRows(s.models)],12):''}
      ${s.table&&s.tableMain?scrollTable(s.table):s.table?`<details open class="tb"><summary>${tableLabel(s)}</summary>${scrollTable(s.table)}</details>`:''}
      <p class="scope">口径：${esc(s.scope)}</p></section>`);
  });
  const summary=axExecHtml(ax)+(rp.summary?`<div class="ai"><div class="lab">核心结论</div>${mdLite(rp.summary)}</div>`:(rp.points.length&&!(ax&&ax.execCards&&ax.execCards.length)?`<div class="pts"><div class="lab">数据要点汇总（工作台按数据自动整理）</div><ul>${rp.points.map(p=>`<li>${esc(p)}</li>`).join('')}</ul></div>`:''));
  const fname=dirSafe(rp.title);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(rp.title)}</title>
<style>
:root{--ink:#1d1d1f;--ink2:#4a4945;--muted:#8a8882;--line:#e6e4df;--brand:#2a78d6;--soft:#f6f5f2}
*{box-sizing:border-box}body{margin:0;background:#efeee9;color:var(--ink);font:14px/1.7 "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif}
.report-layout{max-width:1164px;margin:28px auto;display:grid;grid-template-columns:220px minmax(0,920px);gap:24px;align-items:start}.side-toc{position:sticky;top:64px;max-height:calc(100vh - 88px);overflow:auto;background:#fff;border:1px solid var(--line);border-radius:8px;padding:16px;font-size:13px}.side-toc ol{list-style:none;padding:0;margin:8px 0 0}.side-toc a{display:block;color:var(--ink2);text-decoration:none;padding:5px 8px;border-radius:4px;line-height:1.5}.side-toc a.on{background:#e9f1fc;color:var(--brand);font-weight:600}.side-toc .tc{font-weight:600;margin-top:8px}.side-toc .ts{padding-left:10px}.side-toc a:hover,.toc a:hover{color:var(--brand);text-decoration:underline}.page .toc{display:none}.page [id]{scroll-margin-top:24px}.page{min-width:0;max-width:920px;margin:0;background:#fff;padding:52px 60px;border-radius:4px;box-shadow:0 1px 4px rgba(0,0,0,.06)}
.bar{position:fixed;top:14px;right:16px;display:flex;gap:8px;z-index:9}.bar button{font:inherit;font-size:13px;padding:6px 14px;border-radius:6px;border:1px solid #d6d4ce;background:#fff;cursor:pointer}.bar button.p{background:var(--brand);border-color:var(--brand);color:#fff}
.kicker{color:var(--brand);font-size:13px;font-weight:600;letter-spacing:.02em}h1{font-size:28px;line-height:1.3;margin:8px 0 10px}
.meta{color:var(--muted);font-size:13px;margin:0}.meta span+span:before{content:"  ·  "}
.toc{margin:26px 0 8px;padding:14px 18px;background:var(--soft);border-radius:6px;font-size:13px}.toc ol{list-style:none;margin:6px 0 0;padding:0;columns:2;column-gap:28px}.toc li{break-inside:avoid}.toc .tc{font-weight:600;margin-top:4px}.toc .ts{padding-left:14px}.toc a{color:var(--ink2);text-decoration:none}
h2.ch{font-size:20px;margin:44px 0 6px;padding-bottom:6px;border-bottom:2px solid var(--ink)}
.sec{margin:28px 0 38px}h3{font-size:16.5px;margin:0}.sub{color:var(--muted);font-size:12.5px;margin:2px 0 8px}.why{color:var(--ink2);margin:0 0 10px}
img.chart{width:100%;display:block;border:1px solid var(--line);border-radius:6px}
.cw{position:relative}.cw svg.hot{position:absolute;inset:1px;width:calc(100% - 2px);height:calc(100% - 2px)}
svg.hot>*{fill:transparent;cursor:crosshair;vector-effect:non-scaling-stroke}svg.hot>rect.on,svg.hot>path.on,svg.hot>circle.on{fill:rgba(42,120,214,.10);stroke:rgba(42,120,214,.55);stroke-width:1}
.atip{position:fixed;display:none;z-index:50;pointer-events:none;background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.15);padding:8px 10px;font-size:12px;line-height:1.5;max-width:360px;color:#1d1d1f}
.atip .tt-h{font-weight:600;margin-bottom:4px}.atip .tt-r{display:flex;align-items:center;gap:6px;line-height:1.55}.atip .tt-r i{display:inline-block;width:10px;height:3px;border-radius:2px;flex-shrink:0}.atip .tt-r b{font-variant-numeric:tabular-nums}.atip .tt-r span{color:#4a4945}.atip .tt-r em{font-style:normal;color:#8a8882;font-size:11.5px}.atip .tt-say{white-space:normal;color:#4a4945;border-top:1px solid #e6e4df;margin-top:6px;padding-top:6px}.atip .tt-foot{color:#8a8882;font-size:11px;margin-top:4px}
.hint-hot{font-size:12px;color:var(--muted);margin:4px 0 0}
.lab{font-size:12px;font-weight:700;color:var(--brand);margin-bottom:2px}
.ai{background:#f2f6fc;border-left:3px solid var(--brand);padding:10px 16px;margin:14px 0;border-radius:0 6px 6px 0}.ai p{margin:4px 0}.ai ul{margin:4px 0;padding-left:20px}
.pts{margin:12px 0}.pts .lab{color:var(--ink)}.pts ul{margin:2px 0;padding-left:20px}.pts li.warn{color:#9a6200}
details.tb{margin:8px 0}details.tb summary{cursor:pointer;color:var(--muted);font-size:12.5px}
.report-table{max-width:100%;overflow-x:auto}table.data td.trend,table.data th.trend{text-align:left;white-space:nowrap;padding-left:18px}.trend-txt{display:block;font-size:11px;color:#6b7280;line-height:1.4}.trend-nums{margin-top:4px;font-size:10.5px;line-height:1.35}.trend-nums .tr{display:grid;grid-template-columns:repeat(6,max-content);column-gap:10px}.trend-nums .tr+.tr{margin-top:3px}.trend-nums .tn{display:flex;flex-direction:column;align-items:flex-end;font-variant-numeric:tabular-nums}.trend-nums .tn i{font-style:normal;font-size:10px;color:#9ca3af}.trend-nums .tn.mx{font-weight:600}.trend-nums .sep{display:none}table.data{border-collapse:collapse;width:100%;font-size:12px;margin-top:6px}table.data th,table.data td{border-bottom:1px solid var(--line);padding:4px 8px;text-align:right;white-space:nowrap}table.data th{background:var(--soft);font-weight:600}table.data th:first-child,table.data td:first-child{text-align:left;white-space:normal}
table.kpis{width:100%;border-collapse:separate;border-spacing:8px 0;margin:18px -8px 4px}table.kpis td{background:var(--soft);border-radius:8px;padding:10px 14px;width:20%}.kpis .k{font-size:12px;color:var(--muted)}.kpis .v{font-size:21px;font-weight:700;line-height:1.3}.kpis .c{font-size:12px;font-weight:600;color:var(--muted)}.kpis .up{color:#0b7a35}.kpis .down{color:#d03b3b}
.scope{font-size:12px;color:var(--muted);margin:8px 0 0}
footer{border-top:1px solid var(--line);margin-top:44px;padding-top:12px;color:var(--muted);font-size:12px}
@media (max-width:1000px){.report-layout{display:block;margin:28px auto;max-width:920px}.side-toc{display:none}.page .toc{display:block}}
@media (max-width:720px){.report-layout{margin:0}.page{margin:0;padding:28px 16px;border-radius:0}.toc ol{columns:1}table.kpis td{display:block;width:auto;margin-bottom:6px}.bar{position:static;justify-content:flex-end;padding:8px 16px}}
@media print{.report-table{overflow:visible}table.data th,table.data td{white-space:normal;overflow-wrap:anywhere}svg.hot,.atip,.side-toc{display:none!important}body{background:#fff}.report-layout{display:block;margin:0;max-width:none}.page .toc{display:block}.page [id]{scroll-margin-top:0}.page{margin:0;max-width:none;padding:0;box-shadow:none}.bar{display:none}.toc{break-after:page}h2.ch,h3,.sub,.why{break-after:avoid}img.chart,.ai,.pts,table.kpis{break-inside:avoid}table.data tr{break-inside:avoid}details.tb summary{display:none}a{color:inherit}}
${'.ax-box{margin:18px 0}.ax-grid{width:100%;border-collapse:separate;border-spacing:10px;margin:0 -10px}.ax-card,.ax-col{background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:12px 14px;vertical-align:top;width:50%}.ax3 .ax-col{width:33.33%}.ax-h{font-weight:700;font-size:14px;margin-bottom:6px}.ax-h span{font-weight:500;font-size:12px;color:var(--muted);margin-left:8px}.ax-card ul,.ax-col ul{margin:0;padding-left:18px}.ax-card li,.ax-col li{margin:3px 0;font-size:13px}.ax-card li:first-child{font-weight:600}.ax-col.opp .ax-h{color:#0b7a35}.ax-col.risk .ax-h{color:#9a6200}.ax-col.act .ax-h{color:var(--brand)}.ax-col .note,.ax-foot{color:var(--muted);font-size:12px;margin:4px 0 0}.ax-note{background:#f2f6fc;border-left:3px solid var(--brand);margin:6px 0 14px;padding:8px 14px;border-radius:0 6px 6px 0;font-size:13px}.ax-note b{color:var(--brand);margin-right:8px}.ax-closing h2.ch{margin-top:34px}@media (max-width:720px){.ax-grid,.ax-grid tbody,.ax-grid tr,.ax-card,.ax-col{display:block;width:auto}.ax-card,.ax-col{margin-bottom:8px}}@media print{.ax-card,.ax-col{break-inside:avoid}}'}
@page{size:A4;margin:16mm 14mm}
</style></head><body>
<div class="bar no-word"><button onclick="window.print()">存为 PDF / 打印</button><button class="p" onclick="anydDownloadWord()">下载 Word</button></div>
<div class="report-layout"><nav class="side-toc no-word" aria-label="报告目录"><b>报告目录</b>${toc}</nav>
<div class="page" id="report-start">
<div class="kicker">AnyD for GfK · 分析报告</div><h1>${esc(rp.title)}</h1>
<p class="meta"><span>期间：${esc(rp.period||'')}</span><span>市场：${esc(rp.market||marketText())}</span>${rp.provenance?.ruleset?`<span>分类口径：${esc(rp.provenance.ruleset)}</span>`:''}<span>生成：${stamp}</span><span>数据版本：${esc((rp.provenance?.dataHash||'旧版').slice(0,12))}</span><span>口径版本：${esc((rp.provenance?.ruleHash||'旧版').slice(0,12))}</span></p>
${rp.kpis?kpiTable(rp.kpis):''}
<nav class="toc" aria-label="报告目录"><b>目录 · 点击标题跳转</b>${toc}</nav>
<div id="report-summary">${summary}</div>
${body.join('\n')}
${closeHtml}
${rp.errors.length?`<p class="scope">未生成的章节：${esc(rp.errors.join('；'))}</p>`:''}
<footer>数据来源：${src} · 由 AnyD for GfK 生成 · 数字由工作台按所选口径计算；「解读」由智小能根据这些数字撰写，原因类判断为推断 · 仅限公司内部使用</footer>
</div></div>
<script>(${reportNavigation.toString()})(document.querySelector('.side-toc'),document.querySelector('.page'));
window.ANYD_TIPS=${JSON.stringify(Object.fromEntries(rp.sections.map((x,k)=>[k,x.hot&&x.hot.tips]).filter(([,v])=>v))).replace(/</g,'\\u003c')};
${HOT_JS}
${anydWordDoc.toString()}
function anydDownloadWord(){ var b=new Blob([anydWordDoc(document)],{type:'application/msword'}), a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download=${JSON.stringify(fname+'.doc')}; document.body.appendChild(a); a.click(); a.remove(); }
<\/script></body></html>`;
}
/* HTML → Word 能直接打开的 .doc（MHTML 格式，图片内嵌；Word / WPS 都能打开、编辑、另存为 docx）。函数自包含，会原样嵌进报告页 */
function anydWordDoc(doc){
  var d=typeof doc==='string'?new DOMParser().parseFromString(doc,'text/html'):doc.cloneNode(true);
  Array.prototype.forEach.call(d.querySelectorAll('.no-word,script,style,details>summary'),function(e){ e.remove(); });
  var parts=[], n=0;
  Array.prototype.forEach.call(d.querySelectorAll('img'),function(img){ var m=/^data:(image\/(\w+));base64,(.*)$/.exec(img.getAttribute('src')||''); if(!m) return;
    var loc='file:///C:/anyd/img'+(++n)+'.'+m[2]; parts.push({loc:loc,type:m[1],b64:m[3]}); img.setAttribute('src',loc); img.setAttribute('width',img.getAttribute('data-w')||'600'); img.removeAttribute('class'); });
  Array.prototype.forEach.call(d.querySelectorAll('details'),function(e){ var s=d.createElement('div'); s.innerHTML=e.innerHTML; e.replaceWith(s); });
  var css='body{font-family:"Microsoft YaHei","微软雅黑",sans-serif;font-size:10.5pt;line-height:1.6;color:#1d1d1f}h1{font-size:20pt}h2{font-size:15pt;border-bottom:1.5pt solid #1d1d1f;margin-top:18pt}h3{font-size:12.5pt;margin:12pt 0 2pt}'+
    '.kicker{color:#2a78d6;font-size:9pt;font-weight:bold}.meta,.sub,.scope,footer{color:#8a8882;font-size:9pt}.lab{font-weight:bold;font-size:9pt;color:#2a78d6}.ai{background:#f2f6fc;border-left:3pt solid #2a78d6;padding:4pt 8pt}'+
    'table{border-collapse:collapse}table.data td,table.data th{border:.5pt solid #d6d4ce;padding:2pt 5pt;font-size:8.5pt;text-align:right}table.data th{background:#f6f5f2}table.kpis td{background:#f6f5f2;padding:4pt 8pt;border:2pt solid #fff}.kpis .v{font-size:14pt;font-weight:bold}.kpis .k,.kpis .c{font-size:8.5pt;color:#8a8882}.up{color:#0b7a35}.down{color:#d03b3b}li.warn{color:#9a6200}'+'table.ax-grid{border-collapse:separate;border-spacing:6pt;width:100%}td.ax-card,td.ax-col{background:#f6f5f2;border:.5pt solid #d6d4ce;padding:6pt 8pt;vertical-align:top;width:50%}table.ax3 td.ax-col{width:33%}.ax-h{font-weight:bold;font-size:10.5pt}.ax-h span{color:#8a8882;font-size:8.5pt;margin-left:6pt;font-weight:normal}td.opp .ax-h{color:#0b7a35}td.risk .ax-h{color:#9a6200}td.act .ax-h{color:#2a78d6}.ax-note{background:#f2f6fc;border-left:3pt solid #2a78d6;padding:3pt 8pt;font-size:9.5pt}.ax-note b{color:#2a78d6;margin-right:6pt}.ax-foot{color:#8a8882;font-size:8.5pt}';
  var html='<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>'+(d.title||'报告')+'</title><style>'+css+'</style></head><body>'+d.body.innerHTML+'</body></html>';
  var b64=function(s){ var u=new TextEncoder().encode(s), bin='', i; for(i=0;i<u.length;i+=32768) bin+=String.fromCharCode.apply(null,u.subarray(i,i+32768)); return btoa(bin); };
  var wrap=function(s){ return s.replace(/.{76}/g,'$&\r\n'); }, B='----=_AnyD_Report_Part';
  var out='MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="'+B+'"; type="text/html"\r\n\r\n--'+B+'\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/anyd/report.htm\r\n\r\n'+wrap(b64(html))+'\r\n';
  parts.forEach(function(p){ out+='--'+B+'\r\nContent-Type: '+p.type+'\r\nContent-Transfer-Encoding: base64\r\nContent-Location: '+p.loc+'\r\n\r\n'+wrap(p.b64)+'\r\n'; });
  return out+'--'+B+'--\r\n';
}
let LAST_REPORT=null;
/* 「分析报告」弹窗 */
function openReport(preset){
  preset=preset||{};
  $('#modal .modal-box').classList.remove('xl');
  const fl=[...LIB.folders.map(f=>[f.id,f.name]),...(itemsIn(null).length?[['',LOOSE]]:[])].filter(([id])=>itemsIn(id||null).length);
  const gv=(()=>{ const C=col('GROUPF')||col('GROUP'); return C?C.labels.filter(l=>l!==EMPTY&&l!=='other'):[]; })().slice().sort(natCmp);
  const type=preset.type||'full';
  $('#modalBody').innerHTML=`<h2>分析报告</h2>
  <p class="note u-mb">报告里的图和数字都按工作台当前的数据、市场（${esc(marketText())}）和分类口径计算。生成后可以预览、下载 HTML 或 Word；在预览页点「存为 PDF」得到 PDF。想要带解读的报告，可以在智小能里说「出一份……的分析报告」。</p>
  <div class="rp-opts">
    <label class="rp-o"><input type="radio" name="rpType" value="full"${type==='full'?' checked':''}><span><b>全面诊断</b><em>按数据自动排章节，覆盖大盘、竞争、形态结构、价格、规格、卖点配置、外观、新品、铺货与爆款，并自动生成执行摘要与行动建议</em></span></label>
    <div class="rp-sub" data-for="full">
      <div class="rp-tiers" role="radiogroup" aria-label="报告档位">${Object.keys(REPORT_TIERS).map(k=>`<label class="rp-tier"><input type="radio" name="rpTier" value="${k}"${k==='full'?' checked':''}><span><b>${esc(REPORT_TIERS[k].label)}${k==='full'?'（推荐）':''}</b><em>${esc(REPORT_TIERS[k].desc)}</em></span></label>`).join('')}</div>
      <div class="rp-row"><label>期间 <select id="rpPeriod"><option value="lastyear">最近一个完整年</option><option value="mat">近 12 个月</option><option value="ytd"${defaultPeriod().preset==='ytd'?' selected':''}>今年至今</option></select></label>
      <label>重点关注（可选） <select id="rpFocus"><option value="">不设</option>${gv.map(v=>`<option${v==='Haier'?' selected':''}>${esc(v)}</option>`).join('')}</select></label></div>
      <div class="rp-mods-h"><b>包含模块</b><span id="rpModCnt" class="note"></span></div>
      <div class="rp-mods" id="rpMods">${MODULE_NAMES.map(m=>`<label class="rp-mod"><input type="checkbox" value="${esc(m)}"> ${esc(m)}</label>`).join('')}</div>
      ${(()=>{ const lus=(typeof LINEUPS!=='undefined'?LINEUPS:[]).filter(x=>x.items&&x.items.length); return lus.length?`<div class="rp-lu" id="rpLineups"><div class="rp-mods-h"><b>并入已保存的产品对阵</b><span class="note">对阵图会作为报告末尾章节一起导出</span></div>${lus.map(x=>`<label class="rp-mod"><input type="checkbox" data-lu value="${esc(x.name)}"> ${esc(x.name)}（${x.items.length} 个系列）</label>`).join('')}<label class="rp-mod"><input type="checkbox" id="rpPk"> 同时含参数 PK 表</label></div>`:''; })()}
    </div>
    <label class="rp-o"><input type="radio" name="rpType" value="strategy"${type==='strategy'?' checked':''}><span><b>市场引领策略（新版咨询风）</b><em>从 GfK 明细现算三对阵、五类病灶判据、迁移上限、款数配额与倒排时间轴；含「一页纸高管总结」与四道验算</em></span></label>
    <div class="rp-sub" data-for="strategy">
      <div class="rp-st-grid">
        <label>报告档位 <select id="rpStMode"><option value="full12">12 章完整引领策略（推荐）</option><option value="diag6">6 章定量诊断简版（01–06）</option></select></label>
        <label>期间 <select id="rpStPeriod"><option value="lastyear">最近一个完整年</option><option value="mat">近 12 个月</option><option value="ytd"${defaultPeriod().preset==='ytd'?' selected':''}>今年至今</option></select></label>
        <label>我方对象 <select id="rpStSelf">${gv.map(v=>`<option${v==='Haier'?' selected':''}>${esc(v)}</option>`).join('')}</select></label>
        <label>有效款数门槛（台） <select id="rpStMinUnits"><option value="300" selected>≥ 300 台（推荐）</option><option value="100">≥ 100 台</option><option value="0">0（全部在售）</option></select></label>
        <label>目标额份额（%） <input id="rpStTarget" type="number" min="1" max="90" step="0.5" placeholder="自动按现状+5pp"></label>
        <label>目标年限 <input id="rpStYears" type="number" min="1" max="10" value="3"></label>
      </div>
      <label class="rp-mod" style="margin-top:8px"><input type="checkbox" id="rpStAnn" checked> 不足 12 个月按年化折算款数门槛</label>
      ${(()=>{ const lus=(typeof LINEUPS!=='undefined'?LINEUPS:[]).filter(x=>x.items&&x.items.length); return lus.length?`<div class="rp-lu" id="rpStLineups"><div class="rp-mods-h"><b>并入第 09 章产品对阵</b><span class="note">同步导出到策略 HTML / PPTX</span></div>${lus.map(x=>`<label class="rp-mod"><input type="checkbox" data-st-lu value="${esc(x.name)}"> ${esc(x.name)}（${x.items.length} 系列）</label>`).join('')}<label class="rp-mod"><input type="checkbox" id="rpStPk"> 同时含参数 PK 表</label></div>`:''; })()}
    </div>
    <label class="rp-o"><input type="radio" name="rpType" value="folder"${type==='folder'?' checked':''}${fl.length?'':' disabled'}><span><b>主题</b><em>${fl.length?'主题里的每条常用分析各成一节（按主题的统一市场 / 期间）':'还没有常用分析'}</em></span></label>
    <div class="rp-sub" data-for="folder"><select id="rpFolder">${fl.map(([id,n])=>`<option value="${id}"${preset.folder===id?' selected':''}>${esc(n)}（${itemsIn(id||null).length} 条）</option>`).join('')}</select></div>
    <label class="rp-o"><input type="radio" name="rpType" value="items"${type==='items'?' checked':''}${LIB.items.length?'':' disabled'}><span><b>自选常用分析</b><em>勾选要放进报告的分析</em></span></label>
    <div class="rp-sub rp-items" data-for="items">${LIB.items.map(it=>`<label><input type="checkbox" value="${it.id}"> ${esc(it.name)} <span class="note">${esc(folderName(it.folder))}</span></label>`).join('')}</div>
  </div>
  <div class="row u-row-tight"><label class="u-lbl-auto">标题</label><input id="rpTitle" placeholder="不填则自动生成" class="u-flex1"></div>
  <p><button id="rpGo" class="btn primary">生成报告</button></p>
  <div id="rpOut"></div>`;
  const sync=()=>{ const t=$('input[name=rpType]:checked').value; $$('.rp-sub').forEach(e=>e.hidden=e.dataset.for!==t); }; sync();
  $$('input[name=rpType]').forEach(r=>r.onchange=sync);
  const modSync=()=>{ $('#rpModCnt').textContent=`已选 ${$$('#rpMods input:checked').length}/${MODULE_NAMES.length} 个模块`; };
  const tierSync=()=>{ const k=($('input[name=rpTier]:checked')||{}).value||'full'; $$('#rpMods input').forEach(c=>{ c.checked=REPORT_TIERS[k].modules.includes(c.value); }); modSync(); };
  $$('input[name=rpTier]').forEach(r=>r.onchange=tierSync); $$('#rpMods input').forEach(c=>c.onchange=modSync); tierSync();
  $('#rpGo').onclick=async()=>{
    const t=$('input[name=rpType]:checked').value, o={title:$('#rpTitle').value.trim()||undefined};
    if(t==='full'){ o.type='full'; o.tier=$('input[name=rpTier]:checked').value; o.modules=$$('#rpMods input:checked').map(c=>c.value); if(!o.modules.length){ toast('请至少勾选一个模块'); return; }
      o.period={preset:$('#rpPeriod').value}; const f=$('#rpFocus').value; if(f) o.focus={field:'集团',value:f};
      const lu=$$('#rpLineups input[data-lu]:checked').map(c=>c.value); if(lu.length){ o.lineups=lu; o.includePk=!!($('#rpPk')&&$('#rpPk').checked); } }
    else if(t==='strategy'){
      o.type='strategy';
      const stTargetVal=+$('#rpStTarget').value;
      const stLus=$$('#rpStLineups input[data-st-lu]:checked').map(c=>c.value);
      o.params={
        mode:$('#rpStMode').value,
        period:{k:$('#rpStPeriod').value},
        selfName:$('#rpStSelf').value,
        minUnits:+$('#rpStMinUnits').value,
        annualizeUnits:!!$('#rpStAnn').checked,
        years:Math.max(1,Math.round(+$('#rpStYears').value||3)),
        ...(stTargetVal>0?{targetShare:stTargetVal/100}:{}),
        ...(stLus.length?{lineups:stLus,includePk:!!($('#rpStPk')&&$('#rpStPk').checked)}:{}),
      };
    }
    else if(t==='folder'){ o.type='folder'; o.folder=$('#rpFolder').value||null; o.folder=o.folder?folderName(o.folder):LOOSE; }
    else{ o.type='custom'; o.items=$$('.rp-items input:checked').map(x=>x.value); if(!o.items.length){ toast('请至少勾选一条常用分析'); return; } o.folder=o.items.length?folderName((LIB.items.find(x=>x.id===o.items[0])||{}).folder):LOOSE; }
    let rp; try{ rp=await makeReport(Object.assign({},o,{live:true})); }catch(e){ hideLoading(); alert('生成失败：'+e.message); return; }
    const r=upsertReport(o,rp); rp.id=r.id; rp.sig=liveSig(); REPORT_SEL=r.id; REPORT_LIVE=rp; closeModal(); setTab('report'); window.scrollTo(0,0);
    toast(`已生成「${r.name}」，保存在「报告」页；右上角可导出 HTML / Word / PPT / PDF`);
  };
  $('#modal').hidden=false;
}
async function saveReport(rp,formats){   // 已连接 → 写进 AnyD导出/<文件夹>/报告/
  if(!BRIDGE.dir) return [];
  const f=[], base=dirSafe(rp.title);
  if(formats.includes('html')){if(WEB?.busy)await WEB.queue.progress('写入 HTML 文件…');f.push(await saveExport('report',rp.folder,base+'.html',new Blob([rp.html],{type:'text/html'})));}
  if(formats.includes('onepager')&&rp.type==='strategy'){if(WEB?.busy)await WEB.queue.progress('写入一页纸总结…');f.push(await saveExport('report',rp.folder,base+'-一页总结.html',new Blob([strategyOnePagerHtml(rp)],{type:'text/html'})));}
  if(formats.includes('doc')){if(WEB?.busy)await WEB.queue.progress('生成并写入 Word 文件…');f.push(await saveExport('report',rp.folder,base+'.doc',new Blob([anydWordDoc(rp.html)],{type:'application/msword'})));}
  if(formats.includes('pptx')){if(WEB?.busy)await WEB.queue.progress('生成并写入 PPT 文件…');const ppt=rp.type==='strategy'&&window.AnyDPPT.buildStrategyPptxBlob?window.AnyDPPT.buildStrategyPptxBlob(rp):window.AnyDPPT.buildReportPptxBlob(rp);f.push(await saveExport('report',rp.folder,base+'.pptx',ppt.blob));}
  if(formats.includes('pdf')){
    if(!window.__ANYD_DESKTOP__?.renderHtmlToPdf) throw new Error('自动导出 PDF 需要使用本地 AnyD 桌面版；浏览器版请在报告页点击「存为 PDF」。');
    if(WEB?.busy)await WEB.queue.progress('渲染并写入 PDF 文件…');
    const pdfBytes=await window.__ANYD_DESKTOP__.renderHtmlToPdf(rp.html,{pageSize:'A4',landscape:false});
    f.push(await saveExport('report',rp.folder,base+'.pdf',new Blob([pdfBytes],{type:'application/pdf'})));
    if(rp.type==='strategy'&&formats.includes('onepager')){
      if(WEB?.busy)await WEB.queue.progress('渲染并写入一页纸 PDF…');
      const opBytes=await window.__ANYD_DESKTOP__.renderHtmlToPdf(strategyOnePagerHtml(rp),{pageSize:'A4',landscape:true});
      f.push(await saveExport('report',rp.folder,base+'-一页总结.pdf',new Blob([opBytes],{type:'application/pdf'})));
    }
  }
  return f;
}
function reportDone(rp,saved){
  const box=$('#rpOut'); if(!box) return;
  const url=URL.createObjectURL(new Blob([rp.html],{type:'text/html'})), base=dirSafe(rp.title);
  box.innerHTML=`<div class="ck-row u-mt-sm"><span class="ck-i ok">✓</span><div>已生成「${esc(rp.title)}」，${rp.sections.length} 节${rp.errors.length?`（${rp.errors.length} 节因数据缺字段跳过）`:''}${saved.length?`<br><span class="note">已保存到共享文件夹：${saved.map(esc).join('<br>')}</span>`:''}</div></div>
    <p class="u-flex-wrap u-mt"><button class="btn primary" id="rpView">打开预览（可存为 PDF）</button><button class="btn" id="rpPptx">下载 PPT</button><button class="btn" id="rpHtml">下载 HTML</button><button class="btn" id="rpDoc">下载 Word</button></p>`;
  $('#rpView').onclick=()=>window.open(url,'_blank');
  $('#rpPptx').onclick=()=>{ const ppt=window.AnyDPPT.buildReportPptxBlob(rp); exportOut('report',base+'.pptx',ppt.blob,rp.folder); };
  $('#rpHtml').onclick=()=>exportOut('report',base+'.html',new Blob([rp.html],{type:'text/html'}),rp.folder);
  $('#rpDoc').onclick=()=>exportOut('report',base+'.doc',new Blob([anydWordDoc(rp.html)],{type:'application/msword'}),rp.folder);
}
const reportBrief=rp=>({sourceToken:rp.sourceToken,hasSummary:!!rp.summary,provenance:rp.provenance,title:rp.title,folder:rp.folder,period:rp.period,kpis:rp.kpis||null,tier:rp.tier||null,autoSummary:rp.autoSummary||null,errors:rp.errors,
  sections:rp.sections.map((s,i)=>({index:i,chapter:s.chapter,title:s.title,period:s.period,view:s.view,facts:s.facts,table:s.table?s.table.slice(0,6):null,models:s.models,hasText:!!s.text}))});

/* ============================== v15：报告页 ==============================
   报告保存在工作文件夹里，存的是「生成规则 + 解读文字」，不存死图片：
   每次打开都按当前数据现算，图可以悬停、点「在分析页打开」回到分析；解读可以直接在页面上改。
   导出 HTML / Word / PDF 时才固化成图片。「导出带数据的工作台」会把报告一起带上。 */
let REPORTS=[], REPORT_SEL=null, REPORT_LIVE=null, REPORT_BUILDING=false;
const REPORT_CHARTS=[], REPORT_UNDO=[], REPORT_REDO=[];
let REPORT_NAV_CLEANUP=null;
const RTYPE={full:'全面诊断',strategy:'引领策略',folder:'主题',custom:'专题'};
function loadReports(){const v=ls.get('reports',[]);REPORTS=Array.isArray(v)?v.filter(r=>r&&r.id&&r.opts):[];}
function saveReports(){ ls.set('reports',REPORTS); updateReportCount(); bridgeSyncInfo(); if(typeof markTabsDirty==='function') markTabsDirty(['report']); }
function updateReportCount(){ const e=$('#reportCount'); if(e) e.textContent=REPORTS.length?`(${REPORTS.length})`:''; }
/* 数据签名：数据、分类口径一变就变。智小能拿它判断 AnyD索引.md 是否最新 */
function ruleHash(){const raw=AnyDVersion.stable(RULESET||{});if(raw!==RULE_HASH_CACHE){RULE_HASH_CACHE=raw;RULE_CONTENT_HASH=AnyDVersion.sha256(raw);}return RULE_CONTENT_HASH;}
function dataSig(){return DS?AnyDVersion.sha256(DATA_CONTENT_HASH+'|'+ruleHash()):'';}
function provenance(){return {dataHash:DATA_CONTENT_HASH,ruleHash:ruleHash(),dataSig:dataSig(),ruleset:RULESET?RULESET.name:'',generatedAt:new Date().toISOString()};}
/* AnyD索引.md：工作台自己维护（连接、导入 / 追加数据、换分类口径、增改常用分析或报告后自动重写），智小能新开会话先读它 */
/* 索引里的示例问题：按数据现成生成，智小能照着说即可，不用每次自己编 */
function exampleLines(i){
  const mk=(i.markets||[])[0]||'', groups=(i.values||{})['集团']||[], g=groups.find(x=>/^haier$/i.test(x))||groups[0], dp={preset:defaultPeriod().preset}, J=o=>'`'+JSON.stringify(o)+'`';
  const L=['## 可以这样问（工作台按数据生成，连同设置码）'];
  if(groups.length) L.push(`- 「${mk||'全部市场'}各集团的销量份额和同比变化」：${J(Object.assign(mk?{market:mk}:{},{x:'集团',show:'pct_total',compare:'yoy',period:dp}))}`);
  if(g) L.push(`- 「${g} 在${mk||'各市场'}各分类的份额」：${J(Object.assign(mk?{market:mk}:{},{x:'分类',show:'pct_x',compare:'yoy',period:dp,filters:[{field:'集团',values:[g],scope:'num'}]}))}`);
  L.push(`- 「${mk||'全部市场'}多维分析并生成报告」：${J(Object.assign({action:'analyzeMarket'},mk?{market:mk}:{},g?{focus:{field:'集团',value:g}}:{}))}`);
  return [...L,''];
}
function indexMd(){
  const i=window.AnyD.info(), src=DS.source||{}, now=new Date(), pad=n=>String(n).padStart(2,'0');
  const stamp=`${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const from=src.type==='sample'?'示例数据（虚构）':src.embedded?'随工作台附带的数据':(src.files||[]).join('、')||'导入的文件';
  const L=['# AnyD 索引','','> 由 AnyD 多维数据分析工作台自动维护：连接智小能、导入或追加数据、换分类口径、增改常用分析或报告后自动重写，请勿手改。','> 智小能：指令结果里的 `dataSig` 和下面的「数据签名」不同，说明索引已过期，重读本文件。','',
    `- 工作台版本：${i.version}`,`- 数据签名：${i.dataSig}`,`- 更新时间：${stamp}`,`- 数据：${nf0.format(i.rows)} 行 · 月份 ${i.months.from} 至 ${i.months.to} · 来源：${from}`,
    `- 市场：${(i.markets||[]).join('、')||'（无国家列，只当作一个市场）'}`,`- 分类口径：${i.ruleset||'—'}`,...(i.ruleCoverage?[`- 分类覆盖：${fmt(i.ruleCoverage.units,'pct')} 销量 · ${fmt(i.ruleCoverage.models,'pct')} ${i.ruleCoverage.byModel?'型号':'记录'}`+(i.ruleCoverage.uncoveredModels?`，${i.ruleCoverage.uncoveredModels} 个没覆盖、归入「${i.ruleCoverage.fallback}」（出报告时如实说明）`:'，全部覆盖')]:[]),'',
    `- 默认期间（用户没说期间时用）：${defaultPeriod().text}`,'',
    ...exampleLines(i),
    '## 多维分析（analyzeMarket）',`- 模块：${MODULE_NAMES.join('、')}（「重点」需要 focus）`,...(presetsOf().length?presetsOf().map(x=>`- 用户模板「${x.name}」：${(x.modules||MODULE_NAMES).join('、')}${x.add&&x.add.length?' + '+x.add.map(a=>a.title).join('、'):''}${x.drop&&x.drop.length?' − '+x.drop.join('、'):''}`):['- 用户模板：（暂无）']),'',
    '## 指标',(i.measures||[]).map(m=>`${m.name}（${m.key}）`).join('、'),'',
    '## 字段',...(i.fields||[]).map(f=>`- ${f.name}（${f.key}）：${f.type}${f.group?' · '+f.group:''}${f.range?(f.range.count?` · 数据范围 ${f.range.lo}–${f.range.hi}${f.unit?' '+f.unit:''}`:' · 无有效数值'):''}`),'',
    '## 取值名称',...Object.entries(i.values||{}).map(([k,v])=>`- **${k}**（${v.length}${v.length>=300?'+':''}）：${v.join('、')}`),'',
    '## 主题与常用分析（主题 = 常用分析文件夹 = 看板的一页）',...(LIB.items.length||LIB.folders.length?[...LIB.folders,{id:null,name:LOOSE}].map(f=>{ const it=itemsIn(f.id), tl=topicLine(f.id); return it.length||f.id?`- ${f.name}${tl?`（${tl}）`:''}：${it.map(x=>x.name+(x.onBoard?'（看板）':'')).join('、')}`:''; }).filter(Boolean):['（暂无）']),'',
    '## 报告',...(REPORTS.length?REPORTS.map(r=>`- ${r.name}（${RTYPE[r.type]||''} · ${String(r.updatedAt||'').slice(0,10)}${r.summary||Object.keys(r.texts||{}).length?' · 有解读':''}）`):['（暂无）']),'',
    '## 产品对阵阵容（buildLineup / exportLineup）',...(LINEUPS.length?LINEUPS.map(x=>`- ${x.name}（${x.items.length} 个系列 · 横轴 ${x.axisMode} · 纵轴 ${x.ladder}）`):['（暂无）'])];
  return L.join('\n')+'\n';
}
function bridgeSyncInfo(){   // 写 AnyD联动/anyd_info.json + 工作文件夹根目录 AnyD索引.md（合并短时间内的多次变化）
  if(!BRIDGE.dir||!DS||WEB_CONNECTING) return; clearTimeout(BRIDGE.infoT);
  BRIDGE.infoT=setTimeout(async()=>{ try{ await bWrite('anyd_info.json',window.AnyD.info()); const fh=await BRIDGE.dir.getFileHandle('AnyD索引.md',{create:true}), w=await fh.createWritable(); await w.write(indexMd()); await w.close(); }catch(e){ console.warn('索引写入失败',e); } },600);
}
const liveSig=()=>dataSig()+'|'+CUR_MKT;
const findReport=q=>{ need(q,'请说明是哪一份报告（name）'); const s=String(q).trim(); const r=REPORTS.find(x=>x.id===s||x.name===s)||REPORTS.find(x=>x.name.includes(s)); if(!r) throw new Error(`找不到报告「${s}」，现有：${REPORTS.map(x=>x.name).join('、')||'无'}`); return r; };
/* 生成后存进报告列表：同名报告覆盖（智小能两步出解读时，第二次会覆盖第一次） */
function reportToken(rp){return AnyDVersion.sha256(AnyDVersion.stable({dataSig:dataSig(),type:rp.type,period:rp.period,market:rp.market,sections:rp.sections.map(x=>({title:x.title,view:x.view,facts:x.facts,table:x.table,models:x.models}))}));}
function frozenReport(r){
  const rp=clone(r.frozen);rp.title=r.name;
  if(r.type==='strategy'||rp.type==='strategy'){
    rp.type='strategy';
    rp.historical=r.dataSig!==dataSig();
    if(rp.strategy&&r.strategyEdits){
      Object.keys(r.strategyEdits).forEach(p=>stApplyDotPath(rp.strategy.narrative,p,r.strategyEdits[p]));
      rp.strategy.audit=auditStrategyReport(rp.strategy.metrics,rp.strategy.narrative,rp.strategy.params);
      rp.strategy.onepager=stBuildOnePagerData(rp.strategy.metrics,rp.strategy.narrative);
    }
    rp.html=strategyReportHtml(rp);
    return rp;
  }
  rp.summary=r.summary||'';rp.sections.forEach(x=>x.text=(r.texts||{})[x.title]||'');rp.historical=r.dataSig!==dataSig();rp.html=reportHtml(rp);return rp;
}
/* 3.4.1：主题报告的主题还在、里面有分析 → 按主题里当前的常用分析生成新版（修改过的分析会进报告）；否则按快照 */
function liveTopicOf(r){ const fid=r.type==='folder'&&r.opts&&r.opts.folderId; return fid&&folderOf(fid)&&itemsIn(fid).length?fid:null; }
async function refreshReport(r){
  if(r.type==='strategy'){
    const oldM=r.frozen&&r.frozen.strategy&&r.frozen.strategy.metrics;
    const prevKpiSnap=oldM?{shA:oldM.entity&&oldM.entity.self?oldM.entity.self.shA:0,asp:oldM.market?oldM.market.asp:0,date:String(r.updatedAt||'').slice(0,10)}:null;
    const title=r.name+'（更新 '+new Date().toLocaleString('zh-CN',{hour12:false})+'）';
    const rp=await makeStrategyReport({params:r.frozen&&r.frozen.strategy?r.frozen.strategy.params:(r.opts&&r.opts.params),edits:r.strategyEdits,title,live:true});
    const nr=upsertReport({type:'strategy',params:rp.strategy.params},rp);
    nr.strategyEdits=r.strategyEdits?clone(r.strategyEdits):undefined;
    if(prevKpiSnap) nr.prevKpiSnap=prevKpiSnap;
    REPORT_SEL=nr.id; REPORT_LIVE=rp; rp.id=nr.id; rp.sig=liveSig();
    saveReports(); renderReportTab();
    return {reportId:nr.id,title:nr.name};
  }
  const fid=liveTopicOf(r),opts=fid?{type:'folder',folder:folderName(fid),folderId:fid}:r.snap?.length?snapOpts(r):r.opts;const title=r.name+'（更新 '+new Date().toLocaleString('zh-CN',{hour12:false})+'）';return ACTIONS.buildReport({...opts,title,texts:undefined,summary:undefined,show:true});
}
function upsertReport(o,rp){
  const idOf=n=>{ try{ return findItem(n).id; }catch(e){ return n; } };
  const opts=rp.type==='strategy'?{type:'strategy',params:rp.strategy&&rp.strategy.params,folder:rp.folder}:{type:rp.type,folder:o.folder,period:o.period,focus:o.focus,tier:o.tier,modules:o.modules,
    items:o.items?o.items.map(idOf):undefined,
    sections:o.sections?o.sections.map(s=>Object.assign({},s,s.analysis?{analysis:idOf(s.analysis)}:{},{text:undefined})):undefined};
  let r=REPORTS.find(x=>x.name===rp.title);
  if(r&&r.sourceToken!==rp.sourceToken){rp.title=rp.title+'（新版 '+new Date().toLocaleString('zh-CN',{hour12:false})+'）';r=null;}
  if(!r){ r={id:'r'+uid(),name:rp.title,createdAt:new Date().toISOString()}; REPORTS.unshift(r); }
  const texts={}; rp.sections.forEach(s=>{ if(s.text) texts[s.title]=s.text; });
  if(rp.type==='folder'){ try{ opts.folderId=folderIdOf(o.folder==null?folderName(BOARD_FOLDER||null):o.folder,false); }catch(e){} }
  const snap=rp.sections.map(s=>s.lineupMatrix||s.pkTable?{title:s.title,chapter:s.chapter,kind:s.kind,lineupId:s.lineupId,lineupMatrix:s.lineupMatrix,pkTable:s.pkTable,cardPrefs:s.cardPrefs,emptyRowsMode:s.emptyRowsMode,period:s.period,market:s.market,scope:s.scope,facts:s.facts}:{title:s.title,chapter:s.chapter,why:s.why,cfg:s.cfg,mkt:s.mkt,models:!!s.models,view:s.cardView||undefined,itemId:s.itemId||undefined});   // 设置快照：原文件夹 / 分析被删后，报告照这个显示；itemId 记下来源的常用分析（3.4.1），修改时同步
  const frozen=clone({...rp,sections:rp.sections.map(({live,...rest})=>rest),...(rp.strategy?{strategy:{...rp.strategy,charts:Object.fromEntries(Object.entries(rp.strategy.charts||{}).map(([k,v])=>[k,{title:v.title,img:v.img,hot:v.hot}]))}}:{}),html:undefined});
  Object.assign(r,{frozen,sourceToken:rp.sourceToken,provenance:rp.provenance,reportRevision:(r.reportRevision||0)+1,snap,type:rp.type,folder:rp.folder,opts:JSON.parse(JSON.stringify(opts)),texts,summary:rp.summary||'',updatedAt:new Date().toISOString(),dataSig:dataSig()});
  saveReports(); return r;
}
async function openReportById(id){
  const r=REPORTS.find(x=>x.id===id); if(!r) return;
  REPORT_SEL=id; ls.set('reportSel',id); REPORT_BUILDING=true; REPORT_LIVE=null;
  if(curTab()==='report') renderReportTab();
  try{ if(!r.frozen)throw new Error('这份旧报告没有保存数字和图片快照，请按当前数据生成新版，原记录继续保留。');
    const lv=r.dataSig!==dataSig()?frozenReport(r):(r.type==='strategy'?await makeStrategyReport({params:r.frozen.strategy&&r.frozen.strategy.params,edits:r.strategyEdits,title:r.name,folder:r.folder,live:true}):await makeReport(snapOpts(r,{live:true})));
    lv.id=id;lv.sourceToken=r.sourceToken;lv.provenance=r.provenance;lv.type=r.type; lv.sig=liveSig(); REPORT_LIVE=lv; }
  catch(e){hideLoading();REPORT_LIVE={id,sig:liveSig(),error:e.message};}
  finally{ REPORT_BUILDING=false; }
  if(curTab()==='report') renderReportTab();
}
const snapOpts=(r,x)=>Object.assign({type:'custom',folder:r.folder,title:r.name,tier:r.opts&&r.opts.tier,focus:r.opts&&r.opts.focus,texts:r.texts,summary:r.summary,sections:r.snap.map((s,i)=>s.lineupMatrix||s.pkTable?clone(s):({title:s.title,chapter:s.chapter,why:s.why,cfg:s.cfg,mkt:s.mkt,models:s.models,view:s.view,itemId:secItemId(r,i)}))},x||{});
/* 报告第 i 节来自哪条常用分析：3.4.1 起快照里记 itemId；更早的主题报告按「同主题、同名」找回 */
function secItemId(r,i){ const s=r.snap&&r.snap[i]; if(!s) return null; if(s.itemId&&LIB.items.some(x=>x.id===s.itemId)) return s.itemId;
  const fid=r.type==='folder'&&r.opts&&r.opts.folderId; if(fid&&folderOf(fid)){ const it=itemsIn(fid).find(x=>x.name===s.title); if(it) return it.id; } return null; }
async function staticReport(r){if(!r.frozen)throw new Error('旧报告缺少数字快照，请先生成新版后再导出');return frozenReport(r);}
function deleteReport(r,ask){ toTrash('report',r.name,{report:r}); REPORTS=REPORTS.filter(x=>x!==r); if(ask) toast(`已删除报告「${r.name}」，可在回收站恢复`); if(REPORT_SEL===r.id){ REPORT_SEL=null; REPORT_LIVE=null; } saveReports(); if(curTab()==='report') renderReportTab(); return true; }
/* 报告节/章级撤销与重做（20 步）及单节 / 整章删除 */
function reportSnapOf(r){
  return {
    reportId: r.id,
    frozen: clone(r.frozen),
    snap: clone(r.snap),
    opts: clone(r.opts),
    texts: clone(r.texts),
    staleTexts: r.staleTexts ? clone(r.staleTexts) : undefined,
    updatedAt: r.updatedAt,
    liveSections: (REPORT_LIVE && REPORT_LIVE.id === r.id && Array.isArray(REPORT_LIVE.sections)) ? REPORT_LIVE.sections.slice() : null,
  };
}
function reportPushUndo(r, label){
  if(!r || !r.frozen) return;
  REPORT_UNDO.push({snap: reportSnapOf(r), label: String(label || '上一步操作')});
  if(REPORT_UNDO.length > 20) REPORT_UNDO.shift();
  REPORT_REDO.length = 0;
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
}
function reportApplySnap(snap){
  const r = REPORTS.find(x => x.id === snap.reportId);
  if(!r) return false;
  r.frozen = clone(snap.frozen);
  r.snap = clone(snap.snap);
  r.opts = clone(snap.opts);
  r.texts = clone(snap.texts);
  if(snap.staleTexts) r.staleTexts = clone(snap.staleTexts); else delete r.staleTexts;
  r.updatedAt = snap.updatedAt || new Date().toISOString();
  REPORT_SEL = r.id;
  ls.set('reportSel', r.id);
  saveReports();
  if(REPORT_LIVE && REPORT_LIVE.id === r.id && REPORT_LIVE.sig === liveSig() && Array.isArray(snap.liveSections)){
    REPORT_LIVE.sections = snap.liveSections.slice();
    REPORT_LIVE.points = clone(r.frozen.points || []);
    REPORT_LIVE.autoSummary = clone(r.frozen.autoSummary || null);
    if(curTab() === 'report') renderReportTab();
  }else{
    REPORT_LIVE = null;
    if(curTab() === 'report') openReportById(r.id);
  }
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
  return true;
}
function reportUndo(){
  while(REPORT_UNDO.length){
    const item = REPORT_UNDO.pop();
    const r = REPORTS.find(x => x.id === item.snap.reportId);
    if(!r) continue;
    REPORT_REDO.push({snap: reportSnapOf(r), label: item.label});
    if(REPORT_REDO.length > 20) REPORT_REDO.shift();
    reportApplySnap(item.snap);
    toast('已撤销：' + item.label);
    return true;
  }
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
  toast('暂无可撤销的操作');
  return false;
}
function reportRedo(){
  while(REPORT_REDO.length){
    const item = REPORT_REDO.pop();
    const r = REPORTS.find(x => x.id === item.snap.reportId);
    if(!r) continue;
    REPORT_UNDO.push({snap: reportSnapOf(r), label: item.label});
    if(REPORT_UNDO.length > 20) REPORT_UNDO.shift();
    reportApplySnap(item.snap);
    toast('已重做：' + item.label);
    return true;
  }
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
  toast('暂无可重做的操作');
  return false;
}
function removeReportIndices(r, rmSet, label, toastMsg){
  if(!r || !r.frozen || !Array.isArray(r.frozen.sections)) return false;
  const prevLen = r.frozen.sections.length;
  const keep = (_, k) => !rmSet.has(k);
  reportPushUndo(r, label);
  r.frozen.sections = r.frozen.sections.filter(keep);
  if(Array.isArray(r.snap) && r.snap.length === prevLen) r.snap = r.snap.filter(keep);
  if(r.opts && Array.isArray(r.opts.sections) && r.opts.sections.length === prevLen) r.opts.sections = r.opts.sections.filter(keep);
  r.frozen.points = r.frozen.sections.filter(s => s.facts && s.facts.length).slice(0, 8).map(s => `${s.title}：${s.facts[0]}`);
  r.frozen.autoSummary = buildAutoReportSummary(r.frozen, r.opts && r.opts.focus);
  r.updatedAt = new Date().toISOString();
  if(REPORT_LIVE && REPORT_LIVE.id === r.id && Array.isArray(REPORT_LIVE.sections)){
    if(REPORT_LIVE.sections.length === prevLen) REPORT_LIVE.sections = REPORT_LIVE.sections.filter(keep);
    REPORT_LIVE.points = clone(r.frozen.points);
    REPORT_LIVE.autoSummary = clone(r.frozen.autoSummary);
  }
  saveReports();
  if(curTab() === 'report') renderReportTab();
  if(typeof syncGlobalUndoBar === 'function') syncGlobalUndoBar();
  toast(toastMsg, {action: {label: '撤销', fn: reportUndo}, ms: 5500});
  return true;
}
function deleteReportSection(r, idx){
  if(!r || !r.frozen || !Array.isArray(r.frozen.sections)) return false;
  const secs = r.frozen.sections;
  if(!Number.isInteger(idx) || idx < 0 || idx >= secs.length) return false;
  if(secs.length <= 1){
    toast('至少保留 1 节，若要删除整份报告请点右侧报告旁的 ×');
    return false;
  }
  const title = secs[idx].title || `第 ${idx + 1} 节`;
  return removeReportIndices(r, new Set([idx]), `删除「${title}」`, `已删除「${title}」`);
}
function deleteReportChapter(r, chName, startIdx){
  if(!r || !r.frozen || !Array.isArray(r.frozen.sections)) return false;
  const secs = r.frozen.sections;
  const rm = new Set();
  if(Number.isInteger(startIdx) && startIdx >= 0 && startIdx < secs.length && secs[startIdx].chapter === chName){
    for(let k = startIdx; k < secs.length && secs[k].chapter === chName; k++) rm.add(k);
  }else{
    secs.forEach((s, k) => { if(s && s.chapter === chName) rm.add(k); });
  }
  if(!rm.size) return false;
  if(rm.size >= secs.length){
    toast('至少保留 1 个章节，若要删除整份报告请点右侧报告旁的 ×');
    return false;
  }
  return removeReportIndices(r, rm, `删除章节「${chName}」`, `已删除章节「${chName}」（共 ${rm.size} 节）`);
}
async function exportReport(r,kind){
  const canHeadlessPdf=!!(window.__ANYD_DESKTOP__&&typeof window.__ANYD_DESKTOP__.renderHtmlToPdf==='function');
  const popup=(kind==='pdf'&&!canHeadlessPdf)?window.open('','_blank'):null;
  if(popup) popup.document.write('<p style="font:14px sans-serif;padding:24px">正在生成报告…</p>');
  try{return await withOperation('导出报告',['整理报告','保存文件'],()=>exportReportInner(r,kind,popup));}catch(e){if(popup)popup.close();throw e;}
}
async function exportReportInner(r,kind,popup){   // kind：html / doc / pptx / pdf / onepager / onepager-pdf
  const rp=await staticReport(r), base=dirSafe(rp.title);
  if(kind==='pdf'){
    if(window.__ANYD_DESKTOP__&&typeof window.__ANYD_DESKTOP__.renderHtmlToPdf==='function'){
      operationStage(1,'桌面无头引擎渲染高清 PDF…'); await tick();
      const pdfBytes=await window.__ANYD_DESKTOP__.renderHtmlToPdf(rp.html,{pageSize:'A4',landscape:false});
      return exportOut('pdf',base+'.pdf',new Blob([pdfBytes],{type:'application/pdf'}),rp.folder);
    }
    const w=popup; operationStage(1,'准备浏览器打印窗口…');
    if(!w){ toast('浏览器拦截了新窗口：请先导出 HTML，打开后点「存为 PDF」'); return; }
    w.document.open(); w.document.write(rp.html); w.document.close(); setTimeout(()=>{ try{ w.focus(); w.print(); }catch(e){} },800); return;
  }
  if(kind==='onepager-pdf'&&rp.type==='strategy'){
    const opHtml=strategyOnePagerHtml(rp);
    if(window.__ANYD_DESKTOP__&&typeof window.__ANYD_DESKTOP__.renderHtmlToPdf==='function'){
      operationStage(1,'渲染横向一页纸 PDF…'); await tick();
      const opBytes=await window.__ANYD_DESKTOP__.renderHtmlToPdf(opHtml,{pageSize:'A4',landscape:true});
      return exportOut('pdf',base+'-一页总结.pdf',new Blob([opBytes],{type:'application/pdf'}),rp.folder);
    }
    return exportOut('report',base+'-一页总结.html',new Blob([opHtml],{type:'text/html'}),rp.folder);
  }
  operationStage(1,'保存 '+base+'…');await tick();
  if(kind==='html') return exportOut('report',base+'.html',new Blob([rp.html],{type:'text/html'}),rp.folder);
  if(kind==='onepager'&&rp.type==='strategy') return exportOut('report',base+'-一页总结.html',new Blob([strategyOnePagerHtml(rp)],{type:'text/html'}),rp.folder);
  if(kind==='pptx'){ const ppt=rp.type==='strategy'&&window.AnyDPPT.buildStrategyPptxBlob?window.AnyDPPT.buildStrategyPptxBlob(rp):window.AnyDPPT.buildReportPptxBlob(rp); return exportOut('report',base+'.pptx',ppt.blob,rp.folder); }
  return exportOut('report',base+'.doc',new Blob([anydWordDoc(rp.html)],{type:'application/msword'}),rp.folder);
}
/* ============================== 5.3.0：一键导出汇报大礼包（Executive Bundle） ============================== */
function openExecutiveBundleModal(){
  const box=$('#modalBody'), shell=$('#modal .modal-box');
  if(!box||!shell) return;
  closePop();
  shell.classList.remove('cmdk-box','card-sheet','lu-cal-sheet','lu-photo-sheet','xl');
  const hasRep=Array.isArray(REPORTS)&&REPORTS.length>0;
  const curRep=hasRep?(REPORTS.find(x=>x.id===REPORT_SEL)||REPORTS[0]):null;
  const hasBoard=LIB.items.some(x=>x.onBoard);
  const hasLu=Array.isArray(LINEUPS)&&LINEUPS.some(x=>x.items&&x.items.length);
  const canPdf=!!(window.__ANYD_DESKTOP__&&typeof window.__ANYD_DESKTOP__.renderHtmlToPdf==='function');
  const opts=[
    {id:'ovPpt',checked:true,disabled:false,label:'大盘概览 16:9 PPT',sub:'区域/国家地图 + 6 KPI + 诊断图'},
    {id:'ovPng',checked:false,disabled:false,label:'大盘概览高清图 (.png)',sub:'2x 汇报截图，可直接贴企微'},
    {id:'repPpt',checked:hasRep,disabled:!hasRep,label:`报告 PPT${curRep?'（'+curRep.name+'）':''}`,sub:hasRep?'当前选中报告的可编辑 PPTX':'暂无已保存报告'},
    {id:'repPdf',checked:hasRep&&canPdf,disabled:!hasRep||!canPdf,label:'报告高清 PDF（桌面无头直出）',sub:canPdf?'A4 排版，策略报告附横向一页总结':'需 AnyD 桌面版'},
    {id:'boardPpt',checked:hasBoard,disabled:!hasBoard,label:'当前主题看板 16:9 PPT',sub:hasBoard?`主题「${folderName(BOARD_FOLDER===undefined?null:BOARD_FOLDER)}」卡片墙`:'看板暂无卡片'},
    {id:'luPpt',checked:hasLu,disabled:!hasLu,label:'当前产品阵容对阵 PPT + PNG',sub:hasLu?'16:9 对阵矩阵 + 2x 高清图':'暂无已选型号的对阵阵容'},
  ];
  box.innerHTML='';
  const list=h('div',{class:'bundle-list',style:'display:flex;flex-direction:column;gap:8px;margin:12px 0'});
  const checks={};
  opts.forEach(o=>{
    const cb=h('input',{type:'checkbox',checked:o.checked,disabled:o.disabled});
    checks[o.id]=cb;
    list.append(h('label',{style:`display:flex;align-items:flex-start;gap:10px;padding:9px 12px;border:1px solid var(--bd);border-radius:10px;cursor:${o.disabled?'not-allowed':'pointer'};opacity:${o.disabled?'0.52':'1'}`},
      cb,
      h('span',{style:'display:flex;flex-direction:column;gap:2px'},h('b',null,o.label),h('span',{class:'note',style:'margin:0'},o.sub))));
  });
  box.append(
    h('h2',null,'一键导出汇报大礼包'),
    h('p',{class:'note'},BRIDGE.dir?'已勾选产物将统一写入工作文件夹「AnyD导出/汇报包_时间戳/」，一次完成不反复弹窗。':'未连接工作文件夹时将自动打包为单个 .zip 下载。'),
    list,
    h('div',{class:'row-end'},
      h('button',{type:'button',class:'btn',onclick:closeModal},'取消'),
      h('button',{type:'button',class:'btn primary',onclick:()=>{
        const sel={}; Object.keys(checks).forEach(k=>{ sel[k]=!!checks[k].checked; });
        if(!Object.values(sel).some(Boolean)){ toast('请至少勾选一项要导出的内容'); return; }
        closeModal();
        exportExecutiveBundle(sel).catch(e=>toast('汇报大礼包导出失败：'+(e?.message||e)));
      }},'开始一键打包导出')));
  showModalBox();
}
async function exportExecutiveBundle(sel){
  sel=sel||{ovPpt:true};
  const bundleFolder='汇报包_'+exportTimestamp();
  const files=[], zipItems=[];
  const put=async(name,blob)=>{
    if(!blob) return;
    if(BRIDGE.dir){
      const p=await saveExport('bundle',bundleFolder,name,blob);
      files.push(p);
    }else{
      zipItems.push({name:dirSafe(name),data:new Uint8Array(await blob.arrayBuffer())});
      files.push(name);
    }
  };
  return withOperation('导出汇报大礼包',['采集并生成各项产物','整理输出'],async()=>{
    const tasks=[];
    if(sel.ovPpt) tasks.push('ovPpt');
    if(sel.ovPng) tasks.push('ovPng');
    if(sel.repPpt) tasks.push('repPpt');
    if(sel.repPdf) tasks.push('repPdf');
    if(sel.boardPpt) tasks.push('boardPpt');
    if(sel.luPpt) tasks.push('luPpt');
    let done=0;
    const step=async msg=>{ operationStage(0,msg,{completed:done,total:tasks.length,unit:'项'}); await tick(); };
    if(sel.ovPpt&&typeof buildOverviewPptxArtifact==='function'){
      await step('生成大盘概览 PPT…');
      const r=await buildOverviewPptxArtifact();
      if(r&&r.blob) await put(r.name,r.blob);
      done++;
    }
    if(sel.ovPng&&typeof buildOverviewPngArtifact==='function'){
      await step('生成大盘概览 PNG…');
      const r=await buildOverviewPngArtifact();
      if(r&&r.blob) await put(r.name,r.blob);
      done++;
    }
    const curRep=(sel.repPpt||sel.repPdf)&&REPORTS.length?(REPORTS.find(x=>x.id===REPORT_SEL)||REPORTS[0]):null;
    if(curRep){
      const rp=await staticReport(curRep), base=dirSafe(rp.title);
      if(sel.repPpt){
        await step('生成报告 PPT…');
        const ppt=rp.type==='strategy'&&window.AnyDPPT?.buildStrategyPptxBlob?window.AnyDPPT.buildStrategyPptxBlob(rp):window.AnyDPPT.buildReportPptxBlob(rp);
        if(ppt&&ppt.blob) await put(base+'.pptx',ppt.blob);
        done++;
      }
      if(sel.repPdf&&window.__ANYD_DESKTOP__?.renderHtmlToPdf){
        await step('桌面引擎渲染报告 PDF…');
        const pdfBytes=await window.__ANYD_DESKTOP__.renderHtmlToPdf(rp.html,{pageSize:'A4',landscape:false});
        await put(base+'.pdf',new Blob([pdfBytes],{type:'application/pdf'}));
        if(rp.type==='strategy'){
          const opBytes=await window.__ANYD_DESKTOP__.renderHtmlToPdf(strategyOnePagerHtml(rp),{pageSize:'A4',landscape:true});
          await put(base+'-一页总结.pdf',new Blob([opBytes],{type:'application/pdf'}));
        }
        done++;
      }
    }
    if(sel.boardPpt&&typeof buildBoardPptxArtifact==='function'){
      await step('生成当前主题看板 PPT…');
      const r=await buildBoardPptxArtifact(BOARD_FOLDER);
      if(r&&r.blob) await put(r.name,r.blob);
      done++;
    }
    if(sel.luPpt&&typeof activeLineup==='function'){
      const lu=activeLineup();
      if(lu&&lu.items&&lu.items.length){
        await step('生成产品阵容对阵 PPT + PNG…');
        const matrix=AnyDLineup.buildMatrix(DS,RULESET,lu,luBandInfo(lu));
        const title=lu.title.trim()||luDefaultTitle(lu);
        if(window.AnyDPPT?.buildLineupPptxBlob){
          const res=window.AnyDPPT.buildLineupPptxBlob(matrix,{title,subtitle:luSubtitle(lu),cardPrefs:luCardPrefs(),emptyRowsMode:luEmptyRowsMode(lu),bandInfo:luBandInfo(lu),pkRows:AnyDLineup.buildPkTable(DS,RULESET,lu)});
          if(res&&res.blob) await put(title+'.pptx',res.blob);
        }
        if(typeof renderLineupPngBlob==='function'){
          const pb=await renderLineupPngBlob(lu,matrix);
          if(pb) await put(title+'.png',pb);
        }
        done++;
      }
    }
    operationStage(1,'完成打包并保存…'); await tick();
    if(!BRIDGE.dir&&zipItems.length){
      const zb=zipBlob(zipItems);
      await exportOut('bundle',`AnyD_${bundleFolder}.zip`,zb,'');
      toast(`已打包导出 ${files.length} 个汇报文件 (.zip)`);
    }else if(files.length){
      const first=files[0];
      recordExportHistory({kind:'bundle',name:`${bundleFolder}（${files.length} 文件）`,path:first,inWorkspace:true});
      const canReveal=!!(window.__ANYD_DESKTOP__&&typeof window.__ANYD_DESKTOP__.revealFile==='function');
      toast(`汇报大礼包完成：共 ${files.length} 个文件写入 ${EXP_ROOT}/${bundleFolder}`,canReveal?{ms:7000,action:{label:'定位文件夹',fn:()=>{ window.__ANYD_DESKTOP__.revealFile(BRIDGE.dir,first).catch(()=>{}); }}}:undefined);
    }else{
      toast('没有可导出的内容');
    }
    return {folder:bundleFolder,files};
  });
}
function renderReportTab(){
  if(typeof TAB_DIRTY!=='undefined'){ TAB_DIRTY.report=false; TAB_RENDERED.report=true; }
  REPORT_NAV_CLEANUP?.();REPORT_NAV_CLEANUP=null;const nav=$('#rvToc');if(nav){nav.hidden=true;nav.innerHTML='';}
  disposeChartList(REPORT_CHARTS);
  const list=$('#rvItems'), body=$('#rvBody'); list.innerHTML=''; body.innerHTML='';body.append(h('div',{class:'report-view-tools'},reportImmersiveButton()));syncWorkspaceNav('report');
  if(!REPORT_SEL&&REPORTS.length) REPORT_SEL=ls.get('reportSel',null);
  if(!REPORTS.some(r=>r.id===REPORT_SEL)) REPORT_SEL=REPORTS[0]?REPORTS[0].id:null;
  const day=t=>t?String(t).slice(0,10):'';
  REPORTS.forEach(r=>list.append(h('div',{class:'rv-it workspace-nav-item'+(r.id===REPORT_SEL?' on':''),role:'button','aria-current':r.id===REPORT_SEL?'page':null,tabindex:'0',onkeydown:e=>{if(['Enter',' '].includes(e.key)&&e.target===e.currentTarget){e.preventDefault();e.currentTarget.click();}},onclick:()=>{ if(r.id!==REPORT_SEL||!REPORT_LIVE) openReportById(r.id); }},
    h('b',null,r.name),h('span',{class:'note'},`${RTYPE[r.type]||''}${r.folder&&r.type!=='full'?' · '+r.folder:''} · ${day(r.updatedAt)}${Object.keys(r.texts||{}).length||r.summary?' · 有解读':''}`),
    h('button',{class:'rv-x',title:'删除这份报告',onclick:e=>{ e.stopPropagation(); deleteReport(r,true); }},'×'))));
  list.append(h('button',{class:'link rv-trash',onclick:openTrash},'回收站'+(loadTrash(),TRASH.length?`（${TRASH.length}）`:'')));
  if(!REPORTS.length){ body.append(h('div',{class:'empty rv-empty'},h('b',null,'暂无报告'),h('button',{class:'btn primary',onclick:()=>openReport()},'＋ 新建报告'))); return; }
  if(REPORT_BUILDING){ body.append(h('div',{class:'empty'},'正在按当前数据生成报告…')); return; }
  if(!REPORT_LIVE||REPORT_LIVE.id!==REPORT_SEL||REPORT_LIVE.sig!==liveSig()){ body.append(h('div',{class:'empty'},'正在按当前数据生成报告…')); setTimeout(()=>openReportById(REPORT_SEL),0); return; }
  const r=REPORTS.find(x=>x.id===REPORT_SEL), lv=REPORT_LIVE;
  if(lv.error){ body.append(h('div',{class:'empty'},h('p',null,`「${r.name}」没法按当前数据生成：${lv.error}`),h('p',null,'原报告记录会保留；新版使用当前数据重新计算，不沿用旧解读。'),h('p',null,h('button',{class:'btn primary',onclick:()=>deleteReport(r,true)},'删除这份报告'),' ',h('button',{class:'btn',onclick:()=>refreshReport(r).catch(e=>alert(e.message))},'按当前数据生成新版')))); return; }
  if(r.type==='strategy'&&lv.strategy){ renderStrategyReportTab(r,lv,body,nav); return; }
  const stale=r.dataSig&&r.dataSig!==dataSig();
  const outline=reportOutline(lv.sections,'rv-'),parts=[],closeHtml=axClosingHtml(lv.autoSummary,'rv-closing','rv-ch');
  lv.sections.forEach((s,i)=>{
    const entry=outline[i];
    if(entry.chapter){
      let chCnt=0; while(i+chCnt<lv.sections.length&&lv.sections[i+chCnt].chapter===s.chapter) chCnt++;
      const delChBtn=lv.sections.length>chCnt?`<button type="button" class="btn sm ghost rv-del-btn" data-del-ch="${i}" data-ch-name="${esc(s.chapter)}" title="删除整个「${esc(s.chapter)}」章节（共 ${chCnt} 节，可从顶栏撤销）">删除本章</button>`:'';
      parts.push(`<div class="rv-ch-row"><h2 class="rv-ch" id="${entry.chapter.id}">${esc(entry.chapter.label)}</h2>${delChBtn}</div>`+axNoteHtml(lv.autoSummary,s.chapter));
    }
    const no=entry.label.split(' ')[0],txt=(r.texts||{})[s.title]||'',oldTxt=txt&&(r.staleTexts||{})[s.title];
    const luBackBtn=(s.lineupMatrix||s.pkTable)&&s.lineupId?`<button type="button" class="btn sm" data-open-lu="${esc(s.lineupId)}" title="跳转到「对阵」页继续编辑该产品阵容">回到对阵编辑 ↗</button>`:'';
    const editBtn=s.cfg||s.live?(stale?`<button class="btn sm" disabled title="历史快照报告不能单独修改一节：先点「按最新数据生成新版」">查看 / 修改</button>`:`<button class="btn sm" data-edit="${i}" title="在分析页查看这张图的完整设置和数据表，也可以修改（维度、指标、条件），保存后回到这一节；来自常用分析的会同步到看板">查看 / 修改</button>`):luBackBtn;
    const delSecBtn=lv.sections.length>1?`<button type="button" class="btn sm ghost rv-del-btn" data-del-sec="${i}" title="从本报告删除这一节（可从顶栏撤销）">删除</button>`:'';
    const shActs=(editBtn||delSecBtn)?`<div class="rv-sh-acts">${editBtn}${delSecBtn}</div>`:'';
    parts.push(`<section class="card rv-sec" id="${outline[i].id}" data-i="${i}"><div class="rv-sh"><div><h3>${no} ${esc(s.title)}</h3><p class="note">${esc(s.period)} · ${esc(s.market)}${s.viewTitle&&s.viewTitle!==s.title?' · '+esc(s.viewTitle):''}</p></div>${shActs}</div>
      ${s.why?`<p class="rv-why">${esc(s.why)}</p>`:''}
      ${s.live?`<div class="rv-chart" data-c="${i}"></div>`:s.img?`<img class="rv-frozen-chart" src="${s.img}" alt="${esc(s.title)}">`:s.lineupMatrix?luMatrixHtml(s.lineupMatrix,s.cardPrefs):s.pkTable?luPkHtml(s.pkTable):''}${s.kpis&&!s.models?kpiTable(s.kpis):''}
      ${oldTxt?`<p class="notice rv-old-text">这段解读写于图表修改之前，请核对是否还对得上。 <button class="btn sm" data-clear-text="${i}">清除解读</button> <button class="btn sm" data-keep-text="${i}">已核对，保留</button></p>`:''}
      <div class="rv-ai"><div class="lab">解读</div><div class="rv-ed" contenteditable="true" data-k="${esc(s.title)}" data-ph="点这里写解读，或让智小能写">${txt?mdLite(txt):''}</div></div>
      ${s.facts.length?`<div class="rv-pts"><div class="lab">数据要点</div><ul>${s.facts.map(f=>`<li class="${/^注意/.test(f)?'warn':''}">${esc(f)}</li>`).join('')}</ul></div>`:''}
      ${s.models?reportTable([...modelReportRows(s.models)],12):''}
      ${s.table&&s.tableMain?`<div class="btable rv-main">${reportTable(s.table)}</div>`:s.table?`<details class="rv-tb"><summary>${tableLabel(s)}</summary>${reportTable(s.table)}</details>`:''}
      <p class="note rv-scope">口径：${esc(s.scope)}</p></section>`);
  });
  body.innerHTML=`<div class="rv-head" id="rv-top"><div><h2>${esc(r.name)}</h2><p class="note">${esc(RTYPE[r.type]||'')} · 期间 ${esc(lv.period||'')} · 市场 ${esc(lv.market||'')} · 分类口径 ${esc(r.provenance?.ruleset||(RULESET?RULESET.name:''))} · ${lv.historical?'生成时的历史快照':'与生成时数据一致 · 图表可交互'}</p></div>
    <div class="card-actions"><button class="btn sm" id="rvInsertLineup" title="把已保存的「对阵」二维阵容图或参数 PK 表插入本报告，一起导出 PPT / HTML / Word">＋ 插入对阵页 ▾</button><button class="btn sm" id="rvRefresh" title="保留原报告，使用最新数据生成一份没有旧解读的新版">按最新数据生成新版</button><button class="btn sm" id="rvExport" title="导出 PPT / HTML / Word，或用浏览器存为 PDF">导出 ▾</button><button class="btn sm" id="rvMore">⋯</button><button class="btn sm workspace-nav-toggle" id="btnReportImmersive">${uiIc('expand',14)}沉浸浏览</button></div></div>
    ${lv.fallback?`<div class="notice">原来用到的${r.type==='folder'?`主题「${esc(r.folder||'')}」`:'常用分析'}已删除或改了名（${esc(lv.fallback)}），报告按生成时保存的设置显示。<button class="btn sm" id="rvFix">改为专题报告，不再跟随原主题</button></div>`:''}
    ${lv.sections.some(s=>trendShort(s.table))?`<div class="notice">这份报告由 3.6.0 或更早的版本生成，表格里「近 12 个月」一列只存了最近 8 个月（旧版缺陷，其他数字不受影响）。点“按最新数据生成新版”可得到完整的月份。</div>`:''}
    ${stale?`<div class="notice">这份报告生成于 ${esc(String(r.updatedAt||'').slice(0,10))}，之后数据或分类口径有变化：这里保留生成时的图、表、数字和解读，不会自动替换。历史图为静态快照；点“按最新数据生成新版”可重新分析。</div>`:''}
    ${lv.kpis?kpiTable(lv.kpis):''}
    ${axExecHtml(lv.autoSummary)}
    <div class="rv-ai rv-sum" id="rv-summary"><div class="lab">核心结论</div><div class="rv-ed" contenteditable="true" data-k="__summary" data-ph="点这里写核心结论，或让智小能写">${r.summary?mdLite(r.summary):''}</div></div>
    ${!r.summary&&lv.points.length&&!(lv.autoSummary&&lv.autoSummary.execCards&&lv.autoSummary.execCards.length)?`<div class="rv-pts"><div class="lab">数据要点汇总（工作台按数据自动整理）</div><ul>${lv.points.map(p=>`<li>${esc(p)}</li>`).join('')}</ul></div>`:''}
    ${parts.join('')}${closeHtml}${lv.errors.length?`<p class="note">未生成的章节：${esc(lv.errors.join('；'))}</p>`:''}`;
  syncWorkspaceNav('report');
  if(nav){nav.innerHTML='<b>本报告目录</b>'+reportToc(outline,'rv-top','rv-summary',closeHtml?'rv-closing':null);nav.hidden=false;REPORT_NAV_CLEANUP=reportNavigation(nav,body);}
  if(REPORT_SCROLL!=null){ const el=$('#rv-s'+REPORT_SCROLL); REPORT_SCROLL=null; if(el) setTimeout(()=>el.scrollIntoView({block:'start'}),0); }
  // 可交互的图（分帧惰性挂载，防多图报告切入瞬间主线程冻结）
  const T=tokens(), repJobs=[];
  $$('.rv-chart',body).forEach(el=>{ const s=lv.sections[+el.dataset.c], sp=s.live&&s.live.spec; if(!sp||!sp.option||!window.echarts){ el.remove(); return; }
    el.style.height=(sp.tall?tallHeight(sp,el.clientWidth,340,1100):sp.horiz?Math.max(260,Math.min(900,sp.NX*(s.live.cfg.s?24:20)+80)):340)+'px';
    repJobs.push({el,mount:()=>{ const ec=echarts.init(el,null,{renderer:'canvas'}); const opt=Object.assign({},sp.option,{animation:false}); ec.setOption(opt,true); return ec; }});
  });
  mountChartsStaggered(repJobs,REPORT_CHARTS);
  $$('[data-edit]',body).forEach(b=>b.onclick=()=>startEdit({from:'report',report:r,index:+b.dataset.edit}));
  $$('[data-open-lu]',body).forEach(b=>b.onclick=()=>{ if(typeof navigateWithContext==='function') navigateWithContext('lineup',{lineupId:b.dataset.openLu}); else setTab('lineup'); });
  $$('[data-del-sec]',body).forEach(b=>b.onclick=()=>deleteReportSection(r,+b.dataset.delSec));
  $$('[data-del-ch]',body).forEach(b=>b.onclick=()=>deleteReportChapter(r,b.dataset.chName,+b.dataset.delCh));
  const textMark=(i,clear)=>{ const t=lv.sections[i].title; if(clear&&r.texts) delete r.texts[t]; if(r.staleTexts) delete r.staleTexts[t]; r.updatedAt=new Date().toISOString(); saveReports(); renderReportTab(); };
  $$('[data-clear-text]',body).forEach(b=>b.onclick=()=>textMark(+b.dataset.clearText,true));
  $$('[data-keep-text]',body).forEach(b=>b.onclick=()=>textMark(+b.dataset.keepText,false));
  // 解读可以直接改：点进去显示原文，离开时保存
  $$('.rv-ed',body).forEach(el=>{ const k=el.dataset.k, raw=()=>k==='__summary'?(r.summary||''):((r.texts||{})[k]||'');
    el.onfocus=()=>{ el.innerText=raw(); };
    el.onblur=()=>{ const v=el.innerText.trim(); if(k==='__summary') r.summary=v; else { r.texts=r.texts||{}; if(v) r.texts[k]=v; else delete r.texts[k]; } r.updatedAt=new Date().toISOString(); saveReports(); el.innerHTML=v?mdLite(v):''; }; });
  const run=async(fn)=>{ try{ await fn(); }catch(e){ hideLoading(); alert(e.message); } };
  $('#rvInsertLineup').onclick=e=>{
    const valid=LINEUPS.filter(x=>x.items&&x.items.length);
    if(!valid.length){ toast('还没有已选型号的对阵阵容，请先到顶部「对阵」页选型'); return; }
    const items=[];
    valid.forEach(lu=>{
      items.push({label:`${lu.name} · 对阵图 + 参数 PK`,hint:`${lu.items.length} 系列`,fn:()=>luInsertIntoReport(lu,'both',r.id)});
      items.push({label:`${lu.name} · 仅二维对阵图`,fn:()=>luInsertIntoReport(lu,'matrix',r.id)});
      items.push({label:`${lu.name} · 仅参数 PK 表`,fn:()=>luInsertIntoReport(lu,'pk',r.id)});
    });
    menu(e.currentTarget,{title:'插入产品对阵章节',sub:'导出 PPT / HTML / Word 时同步输出'},items);
  };
  $('#rvRefresh').onclick=()=>run(()=>refreshReport(r));
  if($('#rvFix')) $('#rvFix').onclick=()=>{ const o=snapOpts(r); r.type='custom'; r.opts={type:'custom',folder:r.folder,sections:o.sections}; saveReports(); openReportById(r.id); toast('已改为专题报告'); };
  $('#rvExport').onclick=e=>{
    const canPdf=!!(window.__ANYD_DESKTOP__&&typeof window.__ANYD_DESKTOP__.renderHtmlToPdf==='function');
    menu(e.currentTarget,'导出报告',[
      {label:'导出 PPT',hint:'.pptx（可编辑汇报版）',fn:()=>run(()=>exportReport(r,'pptx'))},
      {label:canPdf?'导出 PDF':'存为 PDF',hint:canPdf?'桌面高清直出 A4':'浏览器打印',fn:()=>run(()=>exportReport(r,'pdf'))},
      {label:'导出 HTML',hint:'图表可悬停',fn:()=>run(()=>exportReport(r,'html'))},
      {label:'导出 Word',hint:'.doc',fn:()=>run(()=>exportReport(r,'doc'))},
      {sep:true},
      {label:'一键汇报大礼包…',hint:'大盘+报告+看板+对阵',fn:openExecutiveBundleModal},
      exportModeMenuItem()]);
  };
  $('#rvMore').onclick=e=>menu(e.currentTarget,r.name,[
    ['改名',()=>{ const nm=prompt('报告名称',r.name); if(nm&&nm.trim()){ r.name=nm.trim(); saveReports(); renderReportTab(); } }],
    ['复制一份',()=>{ const c=clone(r); c.id='r'+uid(); c.name=r.name+'（副本）'; REPORTS.unshift(c); saveReports(); openReportById(c.id); }],
    ['删除',()=>deleteReport(r,true)]]);
  if(typeof applyContentZoom==='function') applyContentZoom('report',null,{skipSave:true,announce:false});
}
/* ============================== 3.4.1：从看板 / 报告「修改」一张图 ==============================
   在分析页里改（同一套设置，不另做编辑器）；页面上方一条状态栏写清楚改的是哪里。
   「保存并返回」列出会更新的位置：常用分析（看板卡片跟着变）、当前报告这一节，以及另外用到它的报告（默认不改）。 */
const editSig=()=>JSON.stringify(EDIT&&EDIT.from==='report'?STATE:noPeriod(STATE))+'|'+(EDIT&&EDIT.from==='report'?CUR_MKT:'');
function editChanged(){ return !!EDIT&&editSig()!==EDIT.base; }
function startEdit(o){
  if(o.from==='board'){
    const it=o.item; EDIT=null; applyItem(it); if(it.view==='table') setBT('table'); else if(it.view==='models') setBT('models');
    EDIT={from:'board',itemId:it.id,fid:it.folder||null,title:it.name};
  }else{
    const r=o.report, i=o.index, s=REPORT_LIVE&&REPORT_LIVE.id===r.id?REPORT_LIVE.sections[i]:null; if(!s) return;
    if(r.dataSig!==dataSig()){ toast('历史快照报告不能单独修改一节：先点「按最新数据生成新版」'); return; }
    const cfg=(s.live&&s.live.cfg)||s.cfg, mkt=(s.live&&s.live.mkt)||s.mkt; if(!cfg) return;
    const itemId=s.itemId||secItemId(r,i);
    EDIT=null; setMarket(mkt||'ALL'); STATE=normCfg(clone(cfg)); ACTIVE_ITEM=itemId||null;
    if(s.cardView==='table') setBT('table'); else if(s.cardView==='models'||s.models) setBT('models');
    EDIT={from:'report',reportId:r.id,index:i,title:s.title,itemId,no:(reportOutline(REPORT_LIVE.sections)[i]||{}).label?.split(' ')[0]||String(i+1)};
  }
  EDIT.base='';
  setTab('explore'); render(); EDIT.base=editSig(); renderEditBar(); window.scrollTo(0,0);   // 先画一遍再记基准：打开时补全的设置不算改动
}
function editWhere(){
  const e=EDIT, it=e.itemId&&LIB.items.find(x=>x.id===e.itemId);
  if(e.from==='board') return `看板「${folderName(e.fid)}」的「${e.title}」`;
  const r=REPORTS.find(x=>x.id===e.reportId);
  return `报告《${r?r.name:''}》第 ${e.no} 节「${e.title}」`+(it&&it.onBoard?`（来自常用分析，看板「${folderName(it.folder)}」上的卡片会一起更新）`:it?'（来自常用分析）':'');
}
function renderEditBar(){
  const bar=$('#editBar'); if(!bar) return;
  if(!EDIT){ bar.hidden=true; bar.innerHTML=''; return; }
  const ch=editChanged();
  bar.hidden=false; bar.replaceChildren(
    h('div',{class:'edit-bar-text'},h('b',null,ch?'正在修改：':'正在查看：'),   /* 3.7.1：没改动时是「查看」 */editWhere(),h('span',{class:'note'},ch?' · 有改动，还没保存':' · 还没有改动')),
    h('div',{class:'edit-bar-acts'},
      h('button',{class:'btn sm primary',onclick:e=>saveEditMenu(e.currentTarget)},'保存并返回'),
      h('button',{class:'btn sm',title:'存成一条新的常用分析，原来的不变',onclick:e=>openSave(e.currentTarget,{saveAs:true,name:EDIT.title+'（副本）',onSaved:()=>{ EDIT=null; renderSaveBtn(); }})},'另存为新分析'),
      h('button',{class:'btn sm',onclick:discardEdit},ch?'放弃并返回':'返回')));
}
function reportsUsing(itemId,except){ return itemId?REPORTS.filter(r=>r.id!==except&&r.snap&&r.snap.some((_,i)=>secItemId(r,i)===itemId)):[]; }
function saveEditMenu(anchor){
  const e=EDIT; if(!e) return;
  if(!editChanged()){ toast('没有改动'); endEdit(true); return; }
  const it=e.itemId&&LIB.items.find(x=>x.id===e.itemId), cur=e.from==='report'&&REPORTS.find(x=>x.id===e.reportId), others=reportsUsing(e.itemId,e.reportId);
  const p=openPop(anchor,'wide'); p.append(h('div',{class:'pop-h'},'保存到这些位置'));
  const b=h('div',{class:'pop-b edit-targets'}), boxes={};
  const ck=(k,on,label,note)=>{ const c=h('input',{type:'checkbox'}); c.checked=on; boxes[k]=c; b.append(h('label',{class:'edit-target'},c,h('span',null,h('b',null,label),note?h('em',null,note):null))); };
  if(it) ck('item',true,`常用分析「${it.name}」`,it.onBoard?`看板「${folderName(it.folder)}」上的卡片跟着更新；上一版设置会保留，可在 ⋯ 里恢复`:'上一版设置会保留，可在 ⋯ 里恢复');
  if(cur) ck('report',true,`报告《${cur.name}》第 ${e.no} 节`,'这一节按新设置重新计算；原来的解读保留并标注「写于修改前」');
  if(cur&&!it) ck('newItem',false,'同时存为常用分析并放到看板',`主题「${cur.folder||'专题报告'}」，名称「${e.title}」`);
  others.forEach(r=>ck('r:'+r.id,false,`报告《${r.name}》`,'也用到这条分析；报告是生成时的记录，默认不改'));
  const go=h('button',{class:'btn sm primary',onclick:async()=>{ const sel={item:!!boxes.item?.checked,report:!!boxes.report?.checked,newItem:!!boxes.newItem?.checked,others:others.filter(r=>boxes['r:'+r.id].checked).map(r=>r.id)};
    if(!sel.item&&!sel.report&&!sel.newItem&&!sel.others.length){ toast('至少选一个位置，或点「放弃并返回」'); return; }
    closePop(); try{ await commitEdit(sel); }catch(err){ hideLoading(); alert('保存未完成：'+err.message); } }},'保存并返回');
  p.append(b,h('div',{class:'pop-f'},go)); placePop(p,anchor);
}
/* 报告的某几节换成新设置后，同一份报告原地重算：名称、解读、目录位置不变，不另出「新版」 */
function markSnap(r,idx,cfg,mkt,itemId,keepPeriod){
  idx.forEach(i=>{ const s=r.snap[i]; if(!s) return; const c=clone(cfg); if(keepPeriod&&s.cfg&&s.cfg.period) c.period=clone(s.cfg.period); s.cfg=c; if(mkt!=null) s.mkt=mkt;
    const id=itemId||secItemId(r,i); if(id) s.itemId=id;
    if(r.texts&&r.texts[s.title]){ r.staleTexts=r.staleTexts||{}; r.staleTexts[s.title]=true; } });
}
async function rebuildReportInPlace(r){
  const rp=await makeReport(snapOpts(r)); rp.title=r.name;
  Object.assign(r,{frozen:clone({...rp,sections:rp.sections.map(({live,...rest})=>rest),html:undefined}),sourceToken:rp.sourceToken,provenance:rp.provenance,reportRevision:(r.reportRevision||0)+1,
    snap:rp.sections.map((s,i)=>s.lineupMatrix||s.pkTable?{title:s.title,chapter:s.chapter,kind:s.kind,lineupId:s.lineupId,lineupMatrix:s.lineupMatrix,pkTable:s.pkTable,cardPrefs:s.cardPrefs,emptyRowsMode:s.emptyRowsMode,period:s.period,market:s.market,scope:s.scope,facts:s.facts}:({title:s.title,chapter:s.chapter,why:s.why,cfg:s.cfg,mkt:s.mkt,models:!!s.models,view:s.cardView||undefined,itemId:s.itemId||(r.snap[i]&&r.snap[i].itemId)||undefined})),
    updatedAt:new Date().toISOString(),dataSig:dataSig()});
}
async function commitEdit(sel){
  const e=EDIT, cfg=clone(STATE), mkt=CUR_MKT; let it=e.itemId&&LIB.items.find(x=>x.id===e.itemId);
  if(it&&sel.item){ it.prevCfg=clone(it.cfg); it.cfg=clone(cfg); }
  const cur=e.from==='report'&&REPORTS.find(x=>x.id===e.reportId);
  if(!it&&sel.newItem&&cur){ const fid=folderIdOf(cur.folder||'专题报告',true); it={id:uid(),name:e.title,folder:fid,cfg:clone(cfg),onBoard:true}; LIB.items.push(it); ACTIVE_ITEM=it.id; e.itemId=it.id; }
  if(sel.item||sel.newItem) saveLib();
  const todo=[];
  if(cur&&sel.report){ markSnap(cur,[e.index],cfg,mkt,sel.newItem&&it?it.id:null,false); todo.push(cur); }
  sel.others.forEach(id=>{ const r=REPORTS.find(x=>x.id===id); if(!r) return; markSnap(r,r.snap.map((_,i)=>i).filter(i=>secItemId(r,i)===e.itemId),cfg,null,null,true); todo.push(r); });
  if(todo.length) await withOperation('更新报告',['重新计算修改的章节'],async()=>{ for(const [k,r] of todo.entries()){ operationStage(0,`更新《${r.name}》（${k+1}/${todo.length}）…`,{completed:k,total:todo.length,unit:'份报告'}); await rebuildReportInPlace(r); } });
  if(todo.length) saveReports();
  const n=[sel.item||sel.newItem?'常用分析'+(it&&it.onBoard?'和看板':''):'',todo.length?todo.length+' 份报告':''].filter(Boolean).join('、');
  endEdit(true); toast(`已保存：${n}`);
}
function discardEdit(){ const e=EDIT; if(!e) return; const it=e.itemId&&LIB.items.find(x=>x.id===e.itemId); if(it&&editChanged()) applyItem(it); endEdit(true); }
function endEdit(back){
  const e=EDIT; EDIT=null; renderSaveBtn(); if(!back||!e) return;
  if(e.from==='board'){ BOARD_FOLDER=e.fid; setTab('board'); window.scrollTo(0,0); return; }
  REPORT_SEL=e.reportId; REPORT_LIVE=null; REPORT_SCROLL=e.index; setTab('report');
}


/* ---------- 看板卡片：图 / 数据表 / 型号榜 ---------- */
const CARD_VIEW={chart:'图',table:'数据表',models:'型号榜（前 10）'};
const cardView=v=>{ if(!v) return null; const s=String(v); return CARD_VIEW[s]?s:/表格|数据表/.test(s)?'table':/型号/.test(s)?'models':/图/.test(s)?'chart':null; };
function cardTableHtml(t,max){
  max=max||15; const rows=t.rows.slice(0,max), more=t.rows.length-rows.length;
  const td=(cl,mh)=>cellHtml(Object.assign({},cl,{a:undefined}),mh).replace(/ title="[^"]*"/,'');
  return `<table class="data"><thead><tr>${t.head.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(cl=>td(cl,t.maxHeat)).join('')}</tr>`).join('')}</tbody>${t.foot?`<tfoot><tr>${t.foot.map(cl=>td(cl,0)).join('')}</tr></tfoot>`:''}</table>${more>0?`<p class="note" style="margin:6px 0 0">还有 ${more} 行，点「打开」看完整表格</p>`:''}`;
}
function cardModelsHtml(mr){
  if(!mr||!mr.rows||!mr.rows.length) return '<div class="empty">数据里没有型号列，或当前条件下没有型号</div>';
  const rows=mr.rows.slice(0,10), hasE=!!mr.hasE, nw='<span class="newtag">新上市</span>';   // 3.8.0：量额并列；# 按保存时的指标排名
  return `<table class="data"><thead><tr><th title="按${mr.measure==='eur'?'销售额':'销量'}排名">#</th><th>型号</th><th>品牌</th><th>分类</th><th>销量</th><th>销量份额</th><th>销量同比</th>${hasE?'<th>销售额</th><th>销额份额</th><th>销额同比</th>':''}<th>均价</th>${hasE?`<th title="${esc(PIDX_TIP)}">型号 PI</th>`:''}</tr></thead><tbody>${rows.map(r=>`<tr><td>${r.rank}</td><td>${esc(r.model)}</td><td>${esc(r.brand||'')}</td><td>${esc(r.seg||'')}</td><td>${esc(fmt(r.u,'int'))}</td><td>${esc(fmt(r.share,'pct'))}</td><td>${r.isNew?nw:deltaHtml(r.gr,'gr')}</td>${hasE?`<td>${esc(fmt(r.e,'eur',true))}</td><td>${esc(fmt(r.eshare,'pct'))}</td><td>${r.isNew?nw:deltaHtml(r.egr,'gr')}</td>`:''}<td>${esc(fmt(r.asp,'eur0'))}</td>${hasE?`<td>${Number.isFinite(r.pidx)?Math.round(r.pidx):'–'}</td>`:''}</tr>`).join('')}</tbody></table><p class="note" style="margin:6px 0 0">共 ${nf0.format(mr.rows.length)} 个型号${mr.excluded?`（已排除汇总型号 ${esc(mr.excluded.labels.slice(0,2).join('、'))}，占 ${fmt(mr.excluded.share,'pct')}）`:''}</p>`;
}
/* ============================== v23：主题（= 常用分析文件夹 = 看板的一页 = 导出目录）、回收站、失效提示、复制主题 ============================== */
/* 主题设置：统一期间（period）、统一市场（market）、说明（desc）。未归类的设置存在 LIB.loosePeriod / LIB.looseMarket */
function marketOf(fid){ const f=fid?folderOf(fid):null, m=f?f.market:LIB.looseMarket; return m||''; }
function topicMkt(fid){ const m=marketOf(fid), C=mktCol(); return m&&C&&C.labels.includes(m)?m:null; }
function withMkt(m,fn){ if(!m||m===CUR_MKT) return fn(); const k=CUR_MKT; CUR_MKT=m; RANKS.clear(); try{ return fn(); } finally{ CUR_MKT=k; RANKS.clear(); } }
function topicLine(fid){   // 「统一市场：英国 · 统一期间：2025-01 – 2025-06」
  const m=marketOf(fid), bp=periodOf(fid), p=[];
  if(m) p.push(`统一市场：${m}${topicMkt(fid)?'':'（当前数据里没有）'}`);
  if(bp.on&&bp.from&&bp.to) p.push(`统一期间：${ymText(bp.from)} – ${ymText(bp.to)}`);
  return p.join(' · ');
}
function openTopicSettings(fid,fromBoard){
  const f=fid?folderOf(fid):null, bp=periodOf(fid), C=mktCol();
  const months=Array.from({length:DS.span},(_,i)=>ymOfA(DS.baseA+i)), L=lastIdx();
  const opt=(v,t,sel)=>`<option value="${esc(v)}"${sel?' selected':''}>${esc(t)}</option>`;
  $('#modal .modal-box').classList.remove('xl');
  $('#modalBody').innerHTML=`<h2>主题设置</h2>
    <p class="note u-mb">主题 = 常用分析里的一个文件夹 = 看板的一页 = 导出目录 AnyD导出/主题名/。这里的设置对这个主题里的看板卡片、主题报告、整页导出生效；从这个主题打开分析时也会切到统一市场。</p>
    <div class="row" style="padding:0;margin-bottom:8px"><label>名称</label><input id="tpName" class="inp" value="${esc(folderName(fid))}"${f?'':' disabled'} style="flex:1"></div>
    <div class="row" style="padding:0;margin-bottom:8px"><label>说明</label><input id="tpDesc" class="inp" value="${esc(f?f.desc||'':LIB.looseDesc||'')}" placeholder="一句话说明这个主题看什么，如「四国竞品月度跟踪」" style="flex:1"></div>
    <div class="row" style="padding:0;margin-bottom:8px"><label>统一市场</label><select id="tpMkt">${opt('','不统一（跟随当前市场）',!marketOf(fid))}${C&&C.labels.length>1?C.labels.slice().sort(natCmp).map(l=>opt(l,l,marketOf(fid)===l)).join(''):''}</select></div>
    <div class="row" style="padding:0;margin-bottom:8px"><label>统一期间</label><label style="width:auto;display:flex;gap:5px;align-items:center"><input type="checkbox" id="tpPer"${bp.on?' checked':''}> 启用</label>
      <select id="tpFrom">${months.map(m=>opt(m,ymText(m),String(bp.from||ymOfA(DS.baseA+Math.max(0,L-11)))===String(m))).join('')}</select><span>–</span><select id="tpTo">${months.map(m=>opt(m,ymText(m),String(bp.to||ymOfA(DS.baseA+L))===String(m))).join('')}</select></div>
    <p style="margin-top:14px;display:flex;gap:8px"><button class="btn primary" id="tpOk">保存</button><button class="btn" id="tpCancel">取消</button></p>
    <div class="tp-more"><span class="note">其他操作</span>${fromBoard?'<button class="btn sm" id="tpLib">在常用分析里查看</button>':''}${itemsIn(fid).length?'<button class="btn sm" id="tpCopy">复制这个主题…</button>':''}${fromBoard&&itemsIn(fid).some(x=>x.onBoard)?'<button class="btn sm" id="tpOff">这一页全部移出看板</button>':''}${f?'<button class="btn sm danger" id="tpDel">删除主题…</button>':''}</div>`;
  $('#modal').hidden=false;
  $('#tpCancel').onclick=closeModal;
  const nm=folderName(fid);
  if($('#tpLib')) $('#tpLib').onclick=()=>{ closeModal(); LIB_FOLDED.delete(fid||'__loose'); ls.set('libFolded',[...LIB_FOLDED]); setTab('explore'); renderPane(); setTimeout(()=>{ const el=$$('.lib-ft .nm').find(e=>e.textContent===nm); if(el) el.scrollIntoView({block:'center'}); },60); };
  if($('#tpCopy')) $('#tpCopy').onclick=()=>openCopyTopic(fid);
  if($('#tpOff')) $('#tpOff').onclick=()=>{ closeModal(); itemsIn(fid).forEach(x=>x.onBoard=false); saveLib(); renderPane(); renderBoard(); toast('已全部移出看板，常用分析里都还在'); };
  if($('#tpDel')) $('#tpDel').onclick=()=>{ closeModal(); askDeleteFolder($('#btnBoardFolder')&&!$('#btnBoardFolder').closest('[hidden]')&&curTab()==='board'?$('#btnBoardFolder'):$('#btnLink'),fid); };
  $('#tpOk').onclick=()=>{
    if(f){ const n=$('#tpName').value.trim(); if(n&&n!==f.name){ if(LIB.folders.some(x=>x!==f&&x.name===n)){ alert(`已经有主题「${n}」`); return; } f.name=n; } f.desc=$('#tpDesc').value.trim(); f.market=$('#tpMkt').value; }
    else{ LIB.looseDesc=$('#tpDesc').value.trim(); LIB.looseMarket=$('#tpMkt').value; }
    Object.assign(bp,{on:$('#tpPer').checked,from:+$('#tpFrom').value,to:+$('#tpTo').value}); if(bp.from>bp.to) [bp.from,bp.to]=[bp.to,bp.from];
    saveLib(); closeModal(); renderPane(); if(curTab()==='board') renderBoard(); toast('主题设置已保存');
  };
}
function moveTopic(fid,d){ const i=LIB.folders.findIndex(x=>x.id===fid), j=i+d; if(i<0||j<0||j>=LIB.folders.length) return; [LIB.folders[i],LIB.folders[j]]=[LIB.folders[j],LIB.folders[i]]; saveLib(); renderPane(); if(curTab()==='board') renderBoard(); }
function newTopicFlow(after){ const n=askFolderName(); if(!n) return null; if(LIB.folders.some(x=>x.name===n)){ alert(`已经有主题「${n}」`); return null; } const f=newFolder(n); saveLib(); renderPane(); if(after) after(f); return f; }

/* ---------- 失效提示：换了数据后，分析里用到的字段或条件值不存在 ---------- */
function cfgProblems(cfg){
  const p=[]; if(!cfg) return p;
  const chk=(k,what)=>{ if(k&&!F(k)) p.push(`没有字段「${k}」（${what}）`); };
  chk(cfg.x,'分组'); chk(cfg.s,'区分');
  let bins={}; try{ bins=withRangeBins(normCfg(clone(cfg))).bins; }catch(e){}
  (cfg.filters||[]).forEach(f=>{
    if(!F(f.key)){ p.push(`没有字段「${f.key}」（条件）`); return; }
    if(f.type!=='values'||!f.values||!f.values.length) return;
    let labels=null; try{ labels=dim(f.key,0,bins).labels; }catch(e){ return; }
    const miss=f.values.filter(v=>!labels.includes(v)); if(miss.length) p.push(`「${fieldName(f.key)}」里没有 ${miss.slice(0,3).join('、')}${miss.length>3?` 等 ${miss.length} 项`:''}`);
  });
  return p;
}
const staleMark=(probs)=>probs.length?h('span',{class:'stale',title:'这条分析和当前数据对不上：\n'+probs.join('\n')+'\n打开后会自动跳过不存在的条件'},'⚠'):null;

/* ---------- 回收站：删除的分析、主题、报告保留 30 天，可以恢复 ---------- */
let TRASH=[];
const TRASH_DAYS=30, TKIND={item:'分析',topic:'主题',report:'报告'};
function loadTrash(){const v=ls.get('trash',[]),lim=Date.now()-TRASH_DAYS*864e5;TRASH=(Array.isArray(v)?v:[]).filter(t=>t&&Date.parse(t.at)>lim);}
function saveTrash(){ ls.set('trash',TRASH); }
function toTrash(kind,name,payload){ TRASH.unshift(Object.assign({id:'t'+uid(),kind,name,at:new Date().toISOString()},clone(payload))); saveTrash(); }
function trashItem(it){ toTrash('item',it.name,{item:it,topic:folderName(it.folder)}); LIB.items=LIB.items.filter(x=>x!==it); if(ACTIVE_ITEM===it.id) ACTIVE_ITEM=null; }
function restoreTrash(t){
  const free=id=>!LIB.items.some(x=>x.id===id);
  if(t.kind==='item'){ const it=t.item; let fid=it.folder&&folderOf(it.folder)?it.folder:((LIB.folders.find(x=>x.name===t.topic)||{}).id||null);
    LIB.items.push(Object.assign({},it,{id:free(it.id)?it.id:uid(),folder:fid})); saveLib(); }
  else if(t.kind==='topic'){ let name=t.folder.name; while(LIB.folders.some(x=>x.name===name)) name+='（恢复）';
    const f=Object.assign({},t.folder,{id:folderOf(t.folder.id)?'f'+uid():t.folder.id,name}); LIB.folders.push(f);
    (t.items||[]).forEach(it=>LIB.items.push(Object.assign({},it,{id:free(it.id)?it.id:uid(),folder:f.id}))); saveLib(); }
  else if(t.kind==='report'){ const r=Object.assign({},t.report); while(REPORTS.some(x=>x.name===r.name)) r.name+='（恢复）'; if(REPORTS.some(x=>x.id===r.id)) r.id='r'+uid(); REPORTS.unshift(r); saveReports(); }
  TRASH=TRASH.filter(x=>x!==t); saveTrash(); renderPane(); if(curTab()==='board') renderBoard(); if(curTab()==='report') renderReportTab();
  return `已恢复${TKIND[t.kind]}「${t.name}」`;
}
function openTrash(){
  loadTrash(); $('#modal .modal-box').classList.remove('xl');
  const day=s=>String(s).slice(0,16).replace('T',' ');
  $('#modalBody').innerHTML=`<h2>回收站</h2><p class="note" style="margin:0 0 10px">删除的分析、主题、报告在这里保留 ${TRASH_DAYS} 天，期间可以恢复；过期自动清除。</p>
    ${TRASH.length?`<table><thead><tr><th>类型</th><th>名称</th><th>删除时间</th><th></th></tr></thead><tbody>${TRASH.map((t,i)=>`<tr><td>${TKIND[t.kind]}</td><td>${esc(t.name)}${t.kind==='topic'?`<span class="note">（${(t.items||[]).length} 条分析）</span>`:t.kind==='item'?`<span class="note">（原主题：${esc(t.topic||LOOSE)}）</span>`:''}</td><td class="note">${day(t.at)}</td><td style="white-space:nowrap"><button class="btn sm" data-r="${i}">恢复</button> <button class="btn sm" data-d="${i}">永久删除</button></td></tr>`).join('')}</tbody></table>
      <p style="margin-top:12px"><button class="btn" id="trEmpty">清空回收站</button></p>`:'<div class="empty">回收站是空的。</div>'}`;
  $('#modal').hidden=false;
  $$('[data-r]',$('#modalBody')).forEach(b=>b.onclick=()=>{ toast(restoreTrash(TRASH[+b.dataset.r])); openTrash(); });
  $$('[data-d]',$('#modalBody')).forEach(b=>b.onclick=()=>{ const t=TRASH[+b.dataset.d]; if(confirm(`永久删除「${t.name}」？不能再恢复。`)){ TRASH=TRASH.filter(x=>x!==t); saveTrash(); openTrash(); } });
  if($('#trEmpty')) $('#trEmpty').onclick=()=>{ if(confirm(`清空回收站（${TRASH.length} 项）？不能再恢复。`)){ TRASH=[]; saveTrash(); openTrash(); } };
}

/* ---------- 复制主题：整套分析复制一份，换市场 / 换关注对象（如 英国竞品 → 法国竞品，Haier → Beko） ---------- */
function topicFocusPairs(fid){   // 主题里各分析的关注对象：[[字段键, 值], …]
  const m=new Map(); itemsIn(fid).forEach(it=>(it.cfg.filters||[]).forEach(f=>{ if(f.scope==='num'&&f.type==='values') (f.values||[]).forEach(v=>m.set(f.key+'\u0001'+v,[f.key,v])); })); return [...m.values()];
}
function copyTopic(fid,o){
  const src=fid?folderOf(fid):null, srcName=folderName(fid), rep=o.replace&&o.replace.to&&o.replace.from?o.replace:null;
  let name=(o.name||'').trim();
  if(!name){ name=srcName; const sm=marketOf(fid); if(o.market&&sm&&name.includes(sm)) name=name.split(sm).join(o.market); else if(o.market) name+=` · ${o.market}`; if(rep&&name.includes(rep.from)) name=name.split(rep.from).join(rep.to); if(name===srcName) name+='（副本）'; }
  while(LIB.folders.some(x=>x.name===name)) name+='（副本）';
  const nf=newFolder(name); nf.desc=src?src.desc||'':LIB.looseDesc||''; { const sm=marketOf(fid); if(o.market&&sm) nf.desc=nf.desc.split(sm).join(o.market); if(rep) nf.desc=nf.desc.split(rep.from).join(rep.to); } nf.period=clone(periodOf(fid)); nf.market=o.market!=null?o.market:marketOf(fid);
  let n=0, hit=0;
  itemsIn(fid).forEach(it=>{ const c=clone(it.cfg); let nm=it.name;
    if(rep){ let h=false; (c.filters||[]).forEach(f=>{ if(f.key===rep.field&&Array.isArray(f.values)&&f.values.includes(rep.from)){ f.values=f.values.map(v=>v===rep.from?rep.to:v); h=true; } });
      if(String(c.hl||'').toLowerCase()===String(rep.from).toLowerCase()) c.hl=rep.to; if(h) hit++; if(nm.includes(rep.from)) nm=nm.split(rep.from).join(rep.to); }
    const sm=marketOf(fid); if(o.market&&sm&&nm.includes(sm)) nm=nm.split(sm).join(o.market);
    LIB.items.push(Object.assign({id:uid(),name:nm,folder:nf.id,cfg:c,onBoard:!!it.onBoard},it.view?{view:it.view}:{})); n++; });
  saveLib(); renderPane(); return {folder:nf,count:n,replaced:hit};
}
function openCopyTopic(fid){
  const pairs=topicFocusPairs(fid), C=mktCol(), srcName=folderName(fid);
  const opt=(v,t,sel)=>`<option value="${esc(v)}"${sel?' selected':''}>${esc(t)}</option>`;
  $('#modal .modal-box').classList.remove('xl');
  $('#modalBody').innerHTML=`<h2>复制主题「${esc(srcName)}」</h2>
    <p class="note" style="margin:0 0 12px">把这个主题里的 ${itemsIn(fid).length} 条分析整套复制成一个新主题，可以同时换市场、换关注对象。适合「英国做好一套，复制给法国 / 德国」。</p>
    <div class="row" style="padding:0;margin-bottom:8px"><label>统一市场</label><select id="cpMkt">${opt('__keep','沿用原主题'+(marketOf(fid)?`（${marketOf(fid)}）`:'（不统一）'),true)}${opt('','不统一')}${C&&C.labels.length>1?C.labels.slice().sort(natCmp).map(l=>opt(l,l)).join(''):''}</select></div>
    <div class="row" style="padding:0;margin-bottom:8px"><label>换关注对象</label><select id="cpFrom">${opt('','不换')}${pairs.map(([k,v],i)=>opt(i,`${fieldName(k)}：${v}`)).join('')}</select><span>换成</span><select id="cpTo" disabled></select></div>
    <div class="row" style="padding:0;margin-bottom:8px"><label>新主题名</label><input id="cpName" class="inp" style="flex:1"></div>
    <p style="margin-top:14px;display:flex;gap:8px"><button class="btn primary" id="cpOk">复制</button><button class="btn" id="cpCancel">取消</button></p>`;
  $('#modal').hidden=false;
  const guess=()=>{ const sm=marketOf(fid), mv=$('#cpMkt').value, m=mv==='__keep'?'':mv, pi=$('#cpFrom').value, to=$('#cpTo').value; let n=srcName;
    if(m&&sm&&n.includes(sm)) n=n.split(sm).join(m); else if(m) n+=` · ${m}`; if(pi!==''&&to){ const fr=pairs[+pi][1]; if(n.includes(fr)) n=n.split(fr).join(to); else n+=` · ${to}`; } if(n===srcName) n+='（副本）'; $('#cpName').value=n; };
  $('#cpFrom').onchange=()=>{ const pi=$('#cpFrom').value, to=$('#cpTo'); to.innerHTML=''; to.disabled=pi==='';
    if(pi!==''){ const [k,v]=pairs[+pi]; let labels=[]; try{ labels=dim(k,0,{}).labels; }catch(e){ const c=col(k); labels=c&&c.labels?c.labels:[]; } labels.filter(l=>l!==v&&l!==EMPTY).slice().sort(natCmp).forEach(l=>to.append(h('option',{value:l},l))); } guess(); };
  $('#cpTo').onchange=guess; $('#cpMkt').onchange=guess; guess();
  $('#cpCancel').onclick=closeModal;
  $('#cpOk').onclick=()=>{ const mv=$('#cpMkt').value, pi=$('#cpFrom').value;
    const r=copyTopic(fid,{name:$('#cpName').value,market:mv==='__keep'?undefined:mv,replace:pi!==''?{field:pairs[+pi][0],from:pairs[+pi][1],to:$('#cpTo').value}:null});
    closeModal(); BOARD_FOLDER=r.folder.id; toast(`已复制为主题「${r.folder.name}」（${r.count} 条分析${pi!==''?`，${r.replaced} 条换了关注对象`:''}）`); if(curTab()==='board') renderBoard(); };
}
/* ===== END 07-report-topic.js ===== */
