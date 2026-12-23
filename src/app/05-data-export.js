/* ===== BEGIN 05-data-export.js ===== */
/* AnyD 应用模块 · 05-data-export.js — 长操作进度面板、数据导入/说明、杂项工具与带数据工作台导出 */
/* ============================== 数据导入 / 数据说明 ============================== */
/* 前台长操作共享进度面板；嵌套导出不能提前关闭父操作。百分比只来自实际完成数。 */
const OPERATIONS=[];
let LEGACY_OPERATION=null,OPERATION_CLOCK=null;
function opActiveMs(op){
 if(!op)return 0;
 const base=Number.isFinite(op.activeMs)?op.activeMs:0;
 const start=Number.isFinite(op.resumedAt)?op.resumedAt:(op.started||performance.now());
 return op.paused?base:Math.max(0,base+(performance.now()-start));
}
function opAbortError(op,reason){
 const isTimeout=reason==='timeout';
 const stageName=(op&&op.stages&&op.stages[op.stage])||'当前步骤';
 const elapsed=Math.round(opActiveMs(op)/1000);
 const err=new Error(isTimeout?`在「${stageName}」阶段耗时超过 ${Math.max(1,Math.round((op.timeoutMs||300000)/60000))} 分钟，已自动退出后续步骤并保留原有数据`:`已取消「${stageName}」`);
 err.code=isTimeout?'OP_TIMEOUT':'OP_CANCELLED';
 err.stageIndex=op?op.stage:0;
 err.stageName=stageName;
 err.detail=op?(op.detail||''):'';
 err.elapsedMs=elapsed*1000;
 return err;
}
function operationView(){
 const top=OPERATIONS.at(-1)||LEGACY_OPERATION,op=top?.suspended?null:top,box=$('#loading');if(!box)return;
 if(top&&top.timeoutMs>0&&!top.paused&&!top.aborted&&opActiveMs(top)>=top.timeoutMs){
  top.abort?.('timeout');
  return;
 }
 box.hidden=!op;document.body.toggleAttribute('data-operation-busy',!!op);
 if(!op){clearInterval(OPERATION_CLOCK);OPERATION_CLOCK=null;return;}
 if($('#loadingTitle').textContent!==op.title)$('#loadingTitle').textContent=op.title;const detail=op.detail||'正在处理…';if($('#loadingText').textContent!==detail)$('#loadingText').textContent=detail;
 const seconds=Math.floor(opActiveMs(op)/1000);$('#loadingElapsed').textContent='已用 '+(seconds<60?seconds+' 秒':Math.floor(seconds/60)+' 分 '+seconds%60+' 秒');
 $('#loadingHint').textContent=op.timeoutMs>0&&seconds>=15
  ?`若单次流程累计超过 ${Math.max(1,Math.round(op.timeoutMs/60000))} 分钟将自动退出并保留原数据，也可随时点击下方取消。`
  :(seconds>=10?'这一步耗时较长，请保持页面打开；完成后会显示结果。':'正在处理，请稍候。');
 const actBox=$('#loadingActions'),cancelBtn=$('#btnCancelOperation');
 if(actBox&&cancelBtn){
  actBox.hidden=!op.cancellable;
  cancelBtn.disabled=!!op.aborted;
  const lbl=op.cancelLabel||'取消操作';
  if(cancelBtn.textContent!==lbl)cancelBtn.textContent=lbl;
  cancelBtn.onclick=op.cancellable?()=>{if(!op.aborted)op.abort?.('user');}:null;
 }
 const measured=Number.isFinite(op.total)&&op.total>0,progress=$('#loadingProgress');
 progress.classList.toggle('indeterminate',!measured);progress.setAttribute('aria-valuetext',measured?`已完成 ${op.completed} / ${op.total} ${op.unit||'项'}`:'正在处理，完成比例暂不可测');
 if(measured){progress.setAttribute('aria-valuenow',Math.round(op.completed/op.total*100));$('#loadingFill').style.width=(op.completed/op.total*100)+'%';}else{progress.removeAttribute('aria-valuenow');$('#loadingFill').style.width='';}
 $('#loadingCount').textContent=measured?`已完成 ${op.completed} / ${op.total} ${op.unit||'项'}`:'处理中';
 $('#loadingStages').replaceChildren(...op.stages.map((name,i)=>h('li',{'data-state':i<op.stage?'done':i===op.stage?'current':'pending','aria-current':i===op.stage?'step':null},h('span',{'aria-hidden':'true'},i<op.stage?'✓':i+1),name)));
 if(!OPERATION_CLOCK)OPERATION_CLOCK=setInterval(operationView,500);
}
function operationStage(index,detail,counts){const op=OPERATIONS.at(-1)||LEGACY_OPERATION;if(!op)return;op.stage=index;op.detail=detail;op.completed=null;op.total=null;if(counts)Object.assign(op,counts);operationView();}
async function withOperation(title,stages,fn,opts){
 if(!OPERATIONS.length)LEGACY_OPERATION=null;
 opts=opts||{};
 const now=performance.now();
 const ctrl=typeof AbortController==='function'?new AbortController():{signal:{aborted:false,reason:null,addEventListener(){},removeEventListener(){}},abort(r){this.signal.aborted=true;this.signal.reason=r;}};
 let rejectAbort=null,watchdog=0;
 const abortPromise=new Promise((_,rej)=>{rejectAbort=rej;});
 abortPromise.catch(()=>{});
 const op={
  title,stages,stage:0,detail:stages[0]+'…',started:now,activeMs:0,resumedAt:now,paused:false,
  timeoutMs:Number.isFinite(opts.timeoutMs)&&opts.timeoutMs>0?opts.timeoutMs:0,
  cancellable:!!opts.cancellable,cancelLabel:opts.cancelLabel||'取消导入',aborted:false,
  abort(reason){
   if(op.aborted)return;
   op.aborted=true;
   const err=opAbortError(op,reason);
   try{ctrl.abort(err);}catch{}
   if(typeof opts.onAbort==='function'){try{opts.onAbort(err,op);}catch{}}
   if(rejectAbort)rejectAbort(err);
  },
 };
 const checkAborted=()=>{if(ctrl.signal.aborted)throw ctrl.signal.reason||opAbortError(op,'user');};
 const armWatchdog=()=>{
  clearTimeout(watchdog);watchdog=0;
  if(!op.timeoutMs||op.paused||op.aborted)return;
  const remain=Math.max(10,op.timeoutMs-opActiveMs(op));
  watchdog=setTimeout(()=>{if(!op.paused&&!op.aborted&&opActiveMs(op)>=op.timeoutMs)op.abort('timeout');else armWatchdog();},remain);
 };
 op._armWatchdog=armWatchdog;
 const previous=document.activeElement;
 OPERATIONS.push(op);operationView();armWatchdog();$('#loading').focus({preventScroll:true});
 try{
  await tick();
  checkAborted();
  const work=Promise.resolve().then(()=>fn({signal:ctrl.signal,op,checkAborted}));
  return await (op.timeoutMs>0||op.cancellable?Promise.race([work,abortPromise]):work);
 }finally{
  clearTimeout(watchdog);watchdog=0;
  const i=OPERATIONS.indexOf(op);if(i>=0)OPERATIONS.splice(i,1);
  operationView();
  if(!OPERATIONS.length&&previous?.isConnected&&document.activeElement===$('#loading'))previous.focus({preventScroll:true});
 }
}
async function pauseOperation(fn){
 const op=OPERATIONS.at(-1);
 if(op){
  if(!op.paused){op.activeMs=opActiveMs(op);op.paused=true;}
  op.suspended=true;
  op._armWatchdog?.();
 }
 operationView();
 try{return await fn();}
 finally{
  if(op){
   op.suspended=false;
   if(op.paused){op.resumedAt=performance.now();op.paused=false;}
   op._armWatchdog?.();
  }
  operationView();
 }
}
function showLoading(t,counts){
 if(WEB?.busy)WEB.queue.progress(t).catch(webFault);
 let op=OPERATIONS.at(-1)||LEGACY_OPERATION;if(!op)op=LEGACY_OPERATION={title:'正在处理',stages:[],stage:0,started:performance.now()};op.detail=t;
 if(counts)Object.assign(op,counts);operationView();
}
function hideLoading(){LEGACY_OPERATION=null;operationView();}
let xlsxPromise=null;
function ensureXLSXSync(){
  if(window.XLSX) return true;
  const el=document.getElementById('anyd-vendor-xlsx');
  if(!el||!el.textContent) return false;
  (0,eval)(el.textContent);
  return !!window.XLSX;
}
function ensureXLSX(){
  if(ensureXLSXSync()) return Promise.resolve();
  const load=src=>new Promise((res,rej)=>{ const s=document.createElement('script'); s.src=src; s.onload=()=>window.XLSX?res():rej(); s.onerror=rej; document.head.appendChild(s); });
  xlsxPromise=xlsxPromise||load('vendor/xlsx.full.min.js').catch(()=>load('lib/xlsx.full.min.js')).catch(()=>{ xlsxPromise=null; throw new Error('缺少内联或 lib/xlsx.full.min.js，请改用 CSV'); });
  return xlsxPromise;
}
let LAST_CHECK=null;
const IMPORT_FINGERPRINTS=new Set();
const fileFingerprint=f=>f?`${f.name||''}|${f.size||0}|${f.lastModified||0}`:'';
function detectEprelHeaderText(headText){
  const raw=String(headText||'').toLowerCase();
  const compact=raw.replace(/[^a-z0-9]/g,'');
  return /(eprelregistrationnumber|registrationidentifier|modelidentifier|brandortrademark|dateoffirstplacingonthemarket|energyefficiencyclass|energyclass|annualenergyconsumption|supplierortrademark|winestoragededicatedappliance)/.test(compact)
    ||(raw.includes('eprel')&&(raw.includes('kwh')||raw.includes('energy')||raw.includes('model')));
}
/* 复用单例离屏导入 Worker：
   1) .xlsx 优先走零依赖「原生流式 OOXML」轻量 Worker（C++ DecompressionStream('deflate-raw') + 列式 TypedArray 零拷贝回传 + 实时百分比进度），
      91MB / 28.6 万行 XLSX 仅 ~3.2s / 455MB（比 SheetJS 快 10×、省内存 8×）；
   2) .xls / ZIP64 / 加密 / eprel-xlsx 自动回落 SheetJS Worker（dense:true 零样式解析），失败再平滑降级主线程；空闲 90s 自动释放。 */
let IMPORT_WORKER_STATE=null;
function buildImportWorkerSource(xlsxCode,xlsxUrl){
  const loader=xlsxCode
    ? xlsxCode+'\n'
    : (xlsxUrl?`importScripts(${JSON.stringify(xlsxUrl)});\n`:'');
  return loader+`
function decodeBuf(buf){
  var u8=new Uint8Array(buf);
  if(u8[0]===0xEF&&u8[1]===0xBB&&u8[2]===0xBF)return new TextDecoder('utf-8').decode(u8.subarray(3));
  if(u8[0]===0xFF&&u8[1]===0xFE)return new TextDecoder('utf-16le').decode(u8.subarray(2));
  try{return new TextDecoder('utf-8',{fatal:true}).decode(u8);}catch(e){return new TextDecoder('gb18030').decode(u8);}
}
function parseCSV(text){
  var nl=text.indexOf('\\n'),first=nl>0?text.slice(0,nl):text;
  var cnt=function(ch){return first.split(ch).length-1;};
  var cands=[[',',cnt(',')],[';',cnt(';')],['\\t',cnt('\\t')]].sort(function(a,b){return b[1]-a[1];});
  var D=cands[0][0].charCodeAt(0);
  var rows=[],row=[],i=0,n=text.length;
  while(i<n){
    var c=text.charCodeAt(i),val;
    if(c===34){
      var j=i+1,s='';
      for(;;){
        var k=text.indexOf('"',j);
        if(k<0){s+=text.slice(j);i=n;break;}
        if(text.charCodeAt(k+1)===34){s+=text.slice(j,k+1);j=k+2;continue;}
        s+=text.slice(j,k);i=k+1;break;
      }
      while(i<n){var d=text.charCodeAt(i);if(d===D||d===10||d===13)break;i++;}
      val=s;
    }else{
      var j2=i;while(j2<n){var d2=text.charCodeAt(j2);if(d2===D||d2===10||d2===13)break;j2++;}
      val=text.slice(i,j2);i=j2;
    }
    row.push(val);c=text.charCodeAt(i);
    if(c===D){i++;if(i>=n)row.push('');continue;}
    rows.push(row);row=[];
    if(c===13&&text.charCodeAt(i+1)===10)i+=2;else i++;
  }
  if(row.length)rows.push(row);
  return rows.filter(function(r){return !(r.length===1&&String(r[0]).trim()==='');});
}
function firstText(row){
  if(!row)return '';
  for(var i=0;i<row.length;i++){var v=row[i];if(v!=null){var s=String(v).trim();if(s)return s.replace(/\\s+/g,' ');}}
  return '';
}
function readTypedDense(ws){
  var data=Array.isArray(ws)?ws:(ws&&Array.isArray(ws['!data'])?ws['!data']:null);
  if(data){
    var rg=ws['!ref']?self.XLSX.utils.decode_range(ws['!ref']):{e:{r:data.length-1,c:0}};
    var maxR=Math.max(rg.e.r,data.length-1),rows=new Array(maxR+1),maxC=rg.e.c;
    for(var i=0;i<=maxR;i++){var dr=data[i];if(dr&&dr.length-1>maxC)maxC=dr.length-1;}
    for(var r=0;r<=maxR;r++){
      var dr2=data[r],row=new Array(maxC+1);
      for(var c=0;c<=maxC;c++){
        var cell=dr2&&dr2[c];
        row[c]=!cell||cell.t==='z'?null:cell.t==='e'?{error:cell.w||String(cell.v)}:cell.f&&cell.v===undefined?{error:'公式缺少缓存结果'}:cell.v===undefined?null:cell.v;
      }
      rows[r]=row;
    }
    return rows;
  }
  var rg2=self.XLSX.utils.decode_range(ws['!ref']||'A1'),out=[];
  for(var rr=0;rr<=rg2.e.r;rr++){var row2=[];for(var cc=0;cc<=rg2.e.c;cc++){var ce=ws[self.XLSX.utils.encode_cell({r:rr,c:cc})];row2.push(!ce||ce.t==='z'?null:ce.t==='e'?{error:ce.w||String(ce.v)}:ce.f&&ce.v===undefined?{error:'公式缺少缓存结果'}:ce.v===undefined?null:ce.v);}out.push(row2);}
  return out;
}
function decodeXmlEntities(s){
  if(s.indexOf('&')<0)return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\\d+|amp|lt|gt|quot|apos);/g,function(_,m){
    if(m==='amp')return '&';
    if(m==='lt')return '<';
    if(m==='gt')return '>';
    if(m==='quot')return '"';
    if(m==='apos')return "'";
    if(m[0]==='#'){
      var cp=m[1]==='x'||m[1]==='X'?parseInt(m.slice(2),16):parseInt(m.slice(1),10);
      return isFinite(cp)?String.fromCodePoint(cp):_;
    }
    return _;
  });
}
function xmlAttr(str,s,e,name){
  var p=s;
  var nLen=name.length;
  while(p<e){
    var i=str.indexOf(name+'=',p);
    if(i<0||i>=e)return null;
    if(i>s){var prev=str.charCodeAt(i-1);if(prev!==32&&prev!==9&&prev!==10&&prev!==13){p=i+1;continue;}}
    var qPos=i+nLen+1;
    var q=str.charCodeAt(qPos);
    if(q!==34&&q!==39){p=i+1;continue;}
    var qEnd=str.indexOf(q===34?'"':"'",qPos+1);
    if(qEnd<0||qEnd>e)return null;
    return str.slice(qPos+1,qEnd);
  }
  return null;
}
function colRefToIdx(ref,start,end){
  var c=0;
  for(var i=start;i<end;i++){
    var ch=ref.charCodeAt(i);
    if(ch>=65&&ch<=90)c=c*26+(ch-64);
    else if(ch>=97&&ch<=122)c=c*26+(ch-96);
    else break;
  }
  return c-1;
}
function normZipPath(baseDir,target){
  if(!target)return '';
  var t=String(target).replace(/\\\\/g,'/');
  if(t[0]==='/')return t.slice(1);
  var parts=(baseDir?baseDir.split('/'):[]).concat(t.split('/'));
  var out=[];
  for(var i=0;i<parts.length;i++){
    var seg=parts[i];
    if(!seg||seg==='.')continue;
    if(seg==='..'){if(out.length)out.pop();}
    else out.push(seg);
  }
  return out.join('/');
}
function parseZipEntries(u8){
  if(u8.length<22||u8[0]!==0x50||u8[1]!==0x4B||u8[2]!==0x03||u8[3]!==0x04)return null;
  var dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
  var eocd=-1,minOff=Math.max(0,u8.length-65558);
  for(var i=u8.length-22;i>=minOff;i--){
    if(dv.getUint32(i,true)===0x06054b50){eocd=i;break;}
  }
  if(eocd<0)return null;
  var cdCount=dv.getUint16(eocd+10,true);
  var cdOff=dv.getUint32(eocd+16,true);
  if(cdCount===0xffff||cdOff===0xffffffff)return null;
  var map=new Map(),td=new TextDecoder('utf-8'),p=cdOff;
  for(var j=0;j<cdCount;j++){
    if(p+46>u8.length||dv.getUint32(p,true)!==0x02014b50)return null;
    var flags=dv.getUint16(p+8,true);
    if(flags&1)return null;
    var method=dv.getUint16(p+10,true);
    var compSz=dv.getUint32(p+20,true);
    var uncompSz=dv.getUint32(p+24,true);
    if(compSz===0xffffffff||uncompSz===0xffffffff)return null;
    var nameLen=dv.getUint16(p+28,true);
    var extraLen=dv.getUint16(p+30,true);
    var commLen=dv.getUint16(p+32,true);
    var lfhOff=dv.getUint32(p+42,true);
    var name=td.decode(u8.subarray(p+46,p+46+nameLen));
    map.set(name,{name:name,method:method,compSz:compSz,uncompSz:uncompSz,lfhOff:lfhOff});
    p+=46+nameLen+extraLen+commLen;
  }
  return map;
}
function getZipSlice(u8,e){
  var dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
  var o=e.lfhOff;
  var nLen=dv.getUint16(o+26,true);
  var xLen=dv.getUint16(o+28,true);
  var start=o+30+nLen+xLen;
  return u8.subarray(start,start+e.compSz);
}
async function inflateZipText(u8,e){
  var comp=getZipSlice(u8,e);
  if(e.method===0)return new TextDecoder('utf-8').decode(comp);
  if(e.method!==8)throw new Error('fallback-method');
  var ab=await new Response(new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  return new TextDecoder('utf-8').decode(ab);
}
function parseSharedStrings(xml){
  var sst=[],pos=0,len=xml.length;
  while(pos<len){
    var si=xml.indexOf('<si',pos);
    if(si<0)break;
    var siGt=xml.indexOf('>',si+3);
    if(siGt<0)break;
    if(xml.charCodeAt(siGt-1)===47){sst.push('');pos=siGt+1;continue;}
    var siEnd=xml.indexOf('</si>',siGt+1);
    if(siEnd<0)break;
    var body=xml.slice(siGt+1,siEnd);
    if(body.indexOf('<rPh')>=0)body=body.replace(/<rPh\\b[\\s\\S]*?<\\/rPh>/g,'');
    var s='',p=0,bLen=body.length;
    while(p<bLen){
      var t=body.indexOf('<t',p);
      if(t<0)break;
      var gt=body.indexOf('>',t+2);
      if(gt<0)break;
      if(body.charCodeAt(gt-1)===47){p=gt+1;continue;}
      var te=body.indexOf('</t>',gt+1);
      if(te<0)break;
      s+=body.slice(gt+1,te);
      p=te+4;
    }
    sst.push(decodeXmlEntities(s));
    pos=siEnd+5;
  }
  return sst;
}
function parseWorkbookSheets(wbXml,relsXml){
  var rels=new Map(),rp=0,rLen=relsXml.length;
  while(rp<rLen){
    var rS=relsXml.indexOf('<Relationship',rp);
    if(rS<0)break;
    var rE=relsXml.indexOf('>',rS+13);
    if(rE<0)break;
    var rid=xmlAttr(relsXml,rS,rE,'Id');
    var tgt=xmlAttr(relsXml,rS,rE,'Target');
    if(rid&&tgt)rels.set(rid,normZipPath('xl',decodeXmlEntities(tgt)));
    rp=rE+1;
  }
  var sheets=[],sp=0,sLen=wbXml.length;
  while(sp<sLen){
    var sS=wbXml.indexOf('<sheet ',sp);
    if(sS<0)break;
    var sE=wbXml.indexOf('>',sS+7);
    if(sE<0)break;
    var nm=xmlAttr(wbXml,sS,sE,'name');
    var id=xmlAttr(wbXml,sS,sE,'r:id');
    var state=xmlAttr(wbXml,sS,sE,'state');
    if(nm&&id&&rels.has(id)&&state!=='veryHidden'){
      sheets.push({name:decodeXmlEntities(nm),target:rels.get(id)});
    }
    sp=sE+1;
  }
  return sheets;
}
function materializeCell(tag,nums,row,sst,extraStrs,errs){
  if(tag===-1)return null;
  if(tag===-2)return nums?nums[row]:null;
  if(tag===-3)return true;
  if(tag===-4)return false;
  if(tag<=-10)return {error:errs[-10-tag]||'#ERR'};
  return tag<sst.length?sst[tag]:extraStrs[tag-sst.length];
}
var EPREL_NEED_HDR_RE=/model|brand|supplier|trademark|eprel|registration|energy|eec|kwh|consumption|height|width|depth|dimension|volume|total|frozen|fresh|chill|noise|acoustic|airborne|design|install|mount|freestand|built|category|door|freezer|placing|market|date|end|wine|lownoise|gtin|ean|commercial|seg|price|url|compartment|型号|品牌|集团|能效|能耗|耗电|容积|冷冻|冷藏|噪音|宽度|高度|深度|上市|酒柜|链接/i;
async function parseSheetColStream(u8,entry,sst,onProgress,opt){
  var comp=getZipSlice(u8,entry);
  if(entry.method!==0&&entry.method!==8)throw new Error('fallback-method');
  var stream=entry.method===0
    ? new Blob([comp]).stream()
    : new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  var reader=stream.getReader(),td=new TextDecoder('utf-8');
  var carry='',nRows=0,nCols=0;
  var colTags=[],colNums=[],extraStrs=[],extraMap=new Map(),errs=[],errMap=new Map();
  var sstLen=sst.length;
  var filterEprel=!!(opt&&opt.eprelColFilter),keepMask=null,hdrChecked=false;
  var internExtra=function(s){
    var idx=extraMap.get(s);
    if(idx===undefined){idx=sstLen+extraStrs.length;extraStrs.push(s);extraMap.set(s,idx);}
    return idx;
  };
  var internErr=function(s){
    var idx=errMap.get(s);
    if(idx===undefined){idx=errs.length;errs.push(s);errMap.set(s,idx);}
    return -10-idx;
  };
  var estRows=1024;
  var ensureCol=function(c,needNum){
    while(colTags.length<=c){
      var a=new Int32Array(estRows);a.fill(-1);
      colTags.push(a);colNums.push(null);
    }
    if(needNum&&!colNums[c]){
      var na=new Float64Array(colTags[c].length);na.fill(NaN);
      colNums[c]=na;
    }
  };
  var grow=function(minRows){
    var next=estRows;
    while(next<minRows)next=next*2;
    estRows=next;
    for(var c=0;c<colTags.length;c++){
      var nt=new Int32Array(next);nt.fill(-1);nt.set(colTags[c]);colTags[c]=nt;
      if(colNums[c]){var nn=new Float64Array(next);nn.fill(NaN);nn.set(colNums[c]);colNums[c]=nn;}
    }
  };
  var inData=false,dimChecked=false,doneSheet=false,bytesUncomp=0,lastProg=0;
  var estUncomp=entry.uncompSz||Math.max(1,entry.compSz*6);
  var processChunk=function(text){
    var p=0,len=text.length;
    if(!dimChecked){
      var dm=text.indexOf('<dimension');
      if(dm>=0){
        var dmE=text.indexOf('>',dm+10);
        if(dmE>=0){
          var ref=xmlAttr(text,dm,dmE,'ref');
          if(ref){
            var colon=ref.indexOf(':');
            if(colon>=0){
              var endRef=ref.slice(colon+1),k=0;
              while(k<endRef.length&&endRef.charCodeAt(k)>=65)k++;
              var rr=parseInt(endRef.slice(k),10);
              if(rr>estRows&&rr<=2000000)grow(rr+16);
            }
          }
          dimChecked=true;
        }
      }
    }
    if(!inData){
      var sd=text.indexOf('<sheetData');
      if(sd<0)return text.slice(Math.max(0,len-32));
      var gt=text.indexOf('>',sd+10);
      if(gt<0)return text.slice(sd);
      if(text.charCodeAt(gt-1)===47){doneSheet=true;return '';}
      inData=true;p=gt+1;
    }
    while(p<len){
      var rowS=text.indexOf('<row',p);
      if(rowS<0){
        var endSd=text.indexOf('</sheetData>',p);
        if(endSd>=0){doneSheet=true;return '';}
        return text.slice(p);
      }
      if(rowS+4>=len)return text.slice(rowS);
      var chAfterRow=text.charCodeAt(rowS+4);
      if(chAfterRow!==32&&chAfterRow!==62&&chAfterRow!==47&&chAfterRow!==9&&chAfterRow!==10&&chAfterRow!==13){p=rowS+4;continue;}
      var rowTagEnd=text.indexOf('>',rowS+4);
      if(rowTagEnd<0)return text.slice(rowS);
      if(text.charCodeAt(rowTagEnd-1)===47){p=rowTagEnd+1;continue;}
      var rowE=text.indexOf('</row>',rowTagEnd+1);
      if(rowE<0)return text.slice(rowS);
      var rowIdx=nRows;
      var rAttr=xmlAttr(text,rowS+4,rowTagEnd,'r');
      if(rAttr){var rn=parseInt(rAttr,10);if(rn>0)rowIdx=rn-1;}
      if(rowIdx>=estRows)grow(rowIdx+1024);
      if(rowIdx+1>nRows)nRows=rowIdx+1;
      var cp=rowTagEnd+1,colAuto=0;
      while(cp<rowE){
        var cS=text.indexOf('<c',cp);
        if(cS<0||cS>=rowE)break;
        if(cS+2>=rowE)break;
        var chAfterC=text.charCodeAt(cS+2);
        if(chAfterC!==32&&chAfterC!==62&&chAfterC!==47&&chAfterC!==9&&chAfterC!==10&&chAfterC!==13){cp=cS+2;continue;}
        var cTagEnd=text.indexOf('>',cS+2);
        if(cTagEnd<0||cTagEnd>=rowE)break;
        if(text.charCodeAt(cTagEnd-1)===47){colAuto++;cp=cTagEnd+1;continue;}
        var cE=text.indexOf('</c>',cTagEnd+1);
        if(cE<0||cE>rowE)break;
        var colIdx=colAuto;
        var cr=xmlAttr(text,cS+2,cTagEnd,'r');
        if(cr)colIdx=colRefToIdx(cr,0,cr.length);
        colAuto=colIdx+1;
        if(colIdx+1>nCols)nCols=colIdx+1;
        if(keepMask&&rowIdx>0&&!keepMask[colIdx]){cp=cE+4;continue;}
        var cType=0;
        var ct=xmlAttr(text,cS+2,cTagEnd,'t');
        if(ct){
          if(ct==='s')cType=1;
          else if(ct==='str')cType=2;
          else if(ct==='b')cType=3;
          else if(ct==='e')cType=4;
          else if(ct==='inlineStr')cType=5;
          else if(ct==='n')cType=0;
        }
        if(cType===5){
          var isStr='',ip=cTagEnd+1;
          while(ip<cE){
            var tS=text.indexOf('<t',ip);
            if(tS<0||tS>=cE)break;
            var tGt=text.indexOf('>',tS+2);
            if(tGt<0||tGt>=cE)break;
            if(text.charCodeAt(tGt-1)===47){ip=tGt+1;continue;}
            var tE=text.indexOf('</t>',tGt+1);
            if(tE<0||tE>cE)break;
            isStr+=text.slice(tGt+1,tE);
            ip=tE+4;
          }
          if(isStr){ensureCol(colIdx,false);colTags[colIdx][rowIdx]=internExtra(decodeXmlEntities(isStr));}
        }else{
          var vS=text.indexOf('<v>',cTagEnd+1);
          if(vS>0&&vS<cE){
            var vE=text.indexOf('</v>',vS+3);
            if(vE>0&&vE<=cE){
              var rawV=text.slice(vS+3,vE);
              if(cType===1){ensureCol(colIdx,false);colTags[colIdx][rowIdx]=parseInt(rawV,10);}
              else if(cType===0){ensureCol(colIdx,true);colTags[colIdx][rowIdx]=-2;colNums[colIdx][rowIdx]=+rawV;}
              else if(cType===2){ensureCol(colIdx,false);colTags[colIdx][rowIdx]=internExtra(decodeXmlEntities(rawV));}
              else if(cType===3){ensureCol(colIdx,false);colTags[colIdx][rowIdx]=rawV==='1'?-3:-4;}
              else if(cType===4){ensureCol(colIdx,false);colTags[colIdx][rowIdx]=internErr(decodeXmlEntities(rawV));}
            }
          }else{
            var fS=text.indexOf('<f',cTagEnd+1);
            if(fS>0&&fS<cE){ensureCol(colIdx,false);colTags[colIdx][rowIdx]=internErr('公式缺少缓存结果');}
          }
        }
        cp=cE+4;
      }
      if(filterEprel&&!hdrChecked&&rowIdx===0){
        hdrChecked=true;
        if(nCols>40){
          var mask=new Uint8Array(nCols),hasModel=false,kept=0;
          for(var hc=0;hc<nCols;hc++){
            var hCol=colTags[hc];
            if(!hCol)continue;
            var hv=materializeCell(hCol[0],colNums[hc],0,sst,extraStrs,errs);
            var hs=hv==null?'':String(hv);
            var hcCompact=hs.toLowerCase().replace(/[^a-z0-9\\u4e00-\\u9fa5]/g,'');
            if(hs&&EPREL_NEED_HDR_RE.test(hcCompact)){
              mask[hc]=1;kept++;
              if(/modelidentifier|modelname|productmodel|^model$|型号/.test(hcCompact))hasModel=true;
            }
          }
          if(hasModel&&kept>0&&kept<nCols){
            keepMask=mask;
            for(var kc=0;kc<colTags.length;kc++){if(!keepMask[kc]){colTags[kc]=null;colNums[kc]=null;}}
          }
        }
      }
      p=rowE+6;
    }
    return '';
  };
  while(!doneSheet){
    var rd=await reader.read();
    if(rd.done)break;
    bytesUncomp+=rd.value.byteLength;
    carry=processChunk(carry+td.decode(rd.value,{stream:true}));
    if(onProgress){
      var now=Date.now();
      if(now-lastProg>=120){lastProg=now;onProgress(Math.min(0.99,bytesUncomp/estUncomp),nRows);}
    }
  }
  if(!doneSheet){var tail=td.decode();if(carry||tail)processChunk(carry+tail);}
  try{reader.cancel();}catch(e){}
  var cols=new Array(nCols),transfers=[];
  for(var c=0;c<nCols;c++){
    var tArr=colTags[c];
    if(!tArr){cols[c]=null;continue;}
    var tOut=tArr.length===nRows?tArr:tArr.slice(0,nRows);
    transfers.push(tOut.buffer);
    var nArr=colNums[c];
    var nOut=null;
    if(nArr){nOut=nArr.length===nRows?nArr:nArr.slice(0,nRows);transfers.push(nOut.buffer);}
    cols[c]={tags:tOut,nums:nOut};
  }
  var pvN=Math.min(30,nRows),previewRows=new Array(pvN);
  for(var r=0;r<pvN;r++){
    var row=new Array(nCols);
    for(var cc=0;cc<nCols;cc++){
      var col=cols[cc];
      row[cc]=col?materializeCell(col.tags[r],col.nums,r,sst,extraStrs,errs):null;
    }
    previewRows[r]=row;
  }
  return {sheet:{nRows:nRows,nCols:nCols,extraStrs:extraStrs,errs:errs,previewRows:previewRows,cols:cols},transfers:transfers};
}
async function parseXlsxNative(buf,id,opt){
  if(typeof DecompressionStream!=='function')return {fallbackSheetJS:true};
  var firstOnly=!!(opt&&opt.firstSheetOnly);
  var u8=new Uint8Array(buf);
  var entries=parseZipEntries(u8);
  if(!entries||entries.has('EncryptedPackage')||!entries.has('xl/workbook.xml')||!entries.has('xl/_rels/workbook.xml.rels'))return {fallbackSheetJS:true};
  var wbXml=await inflateZipText(u8,entries.get('xl/workbook.xml'));
  var relsXml=await inflateZipText(u8,entries.get('xl/_rels/workbook.xml.rels'));
  var sheetDefs=parseWorkbookSheets(wbXml,relsXml);
  if(!sheetDefs.length)return {fallbackSheetJS:true};
  var sstEntry=entries.get('xl/sharedStrings.xml');
  var sst=sstEntry?parseSharedStrings(await inflateZipText(u8,sstEntry)):[];
  var sheetNames=sheetDefs.map(function(s){return s.name;});
  var totalComp=0;
  var limitDefs=firstOnly?1:sheetDefs.length;
  for(var i=0;i<limitDefs;i++){
    var e=entries.get(sheetDefs[i].target);
    if(e&&(firstOnly||sheetDefs[i].name!=='字段说明'))totalComp+=Math.max(1,e.compSz);
  }
  totalComp=Math.max(1,totalComp);
  var doneComp=0,sheets=[],transfers=[],isRaw=false;
  for(var si=0;si<limitDefs;si++){
    var sd=sheetDefs[si];
    if(si>0&&sd.name==='字段说明')continue;
    var shEntry=entries.get(sd.target);
    if(!shEntry)continue;
    var shComp=Math.max(1,shEntry.compSz);
    var res=await parseSheetColStream(u8,shEntry,sst,function(frac,rowsNow){
      var pct=Math.min(99,Math.round(((doneComp+shComp*frac)/totalComp)*100));
      self.postMessage({id:id,progress:true,text:'解析「'+sd.name+'」（已读 '+rowsNow+' 行）…',completed:pct,total:100});
    },{eprelColFilter:!!(opt&&opt.eprelColFilter)});
    doneComp+=shComp;
    res.sheet.name=sd.name;
    sheets.push(res.sheet);
    for(var ti=0;ti<res.transfers.length;ti++)transfers.push(res.transfers[ti]);
    if(firstOnly)break;
    if(si===0){
      isRaw=/RETAIL\\s+AUDIT/i.test(firstText(res.sheet.previewRows[0]));
      if(isRaw)break;
    }
  }
  return {result:{kind:'xlsx-col',sheetNames:sheetNames,isRaw:isRaw,sst:sst,sheets:sheets},transfers:transfers};
}
self.onmessage=async function(e){
  var msg=e.data,id=msg.id;
  try{
    if(msg.kind==='csv'){
      self.postMessage({id:id,ok:true,result:{kind:'csv',rows:parseCSV(decodeBuf(msg.buf))}});
      return;
    }
    if(msg.kind==='xlsx-fast'){
      try{
        var fast=await parseXlsxNative(msg.buf,id,{firstSheetOnly:!!msg.firstSheetOnly,eprelColFilter:!!msg.eprelColFilter});
        if(fast.fallbackSheetJS){self.postMessage({id:id,ok:true,result:{kind:'fallback-sheetjs'}});return;}
        self.postMessage({id:id,ok:true,result:fast.result},fast.transfers);
      }catch(fe){
        self.postMessage({id:id,ok:true,result:{kind:'fallback-sheetjs',reason:(fe&&fe.message)||String(fe)}});
      }
      return;
    }
    if(!self.XLSX)throw new Error('worker-no-xlsx');
    var wb=self.XLSX.read(new Uint8Array(msg.buf),{type:'array',dense:true,cellStyles:false,cellHTML:false,cellNF:false,cellDates:false,sheetStubs:false});
    var names=wb.SheetNames||[];
    if(msg.kind==='eprel-xlsx'){
      var wsE=names.length?wb.Sheets[names[0]]:null;
      var rowsE=wsE?self.XLSX.utils.sheet_to_json(wsE,{defval:''}):[];
      self.postMessage({id:id,ok:true,result:{kind:'eprel-xlsx',sheetNames:names,rows:rowsE}});
      return;
    }
    if(!names.length){self.postMessage({id:id,ok:true,result:{kind:'xlsx',sheetNames:[],isRaw:false,sheets:[]}});return;}
    var s0=names[0],r0=readTypedDense(wb.Sheets[s0]);
    var isRaw=/RETAIL\\s+AUDIT/i.test(firstText(r0[0]));
    var sheets=[{name:s0,rows:r0}];
    if(!isRaw){
      for(var k=1;k<names.length;k++){
        var sn=names[k];
        if(sn==='字段说明')continue;
        sheets.push({name:sn,rows:readTypedDense(wb.Sheets[sn])});
      }
    }
    self.postMessage({id:id,ok:true,result:{kind:'xlsx',sheetNames:names,isRaw:isRaw,sheets:sheets}});
  }catch(err){
    self.postMessage({id:id,ok:false,msg:(err&&err.message)||String(err)});
  }
};`;
}
function disposeImportWorker(){
  if(!IMPORT_WORKER_STATE)return;
  const st=IMPORT_WORKER_STATE;IMPORT_WORKER_STATE=null;
  clearTimeout(st.idleTimer);
  try{st.worker.terminate();}catch{}
  try{URL.revokeObjectURL(st.url);}catch{}
  for(const p of st.pending.values()){clearTimeout(p.timer);p.reject(new Error('worker-disposed'));}
  st.pending.clear();
}
function getImportWorker(needXlsx){
  if(typeof Worker!=='function'||typeof Blob!=='function')return null;
  if(IMPORT_WORKER_STATE&&(!needXlsx||IMPORT_WORKER_STATE.hasXlsx))return IMPORT_WORKER_STATE;
  if(IMPORT_WORKER_STATE&&needXlsx&&!IMPORT_WORKER_STATE.hasXlsx)disposeImportWorker();
  let xlsxCode='',xlsxUrl='';
  if(needXlsx){
    const el=document.getElementById('anyd-vendor-xlsx');
    if(el&&el.textContent){xlsxCode=el.textContent;}
    else{
      const sc=[...document.scripts].find(s=>s.src&&/xlsx/i.test(s.src));
      if(sc&&sc.src){xlsxUrl=sc.src;}
      else{
        try{xlsxUrl=new URL('vendor/xlsx.full.min.js',location.href).href;}catch{}
      }
    }
    if(!xlsxCode&&!xlsxUrl)return null;
  }
  try{
    const url=URL.createObjectURL(new Blob([buildImportWorkerSource(xlsxCode,xlsxUrl)],{type:'application/javascript'}));
    const worker=new Worker(url);
    const st={worker,url,hasXlsx:!!needXlsx,seq:0,pending:new Map(),idleTimer:0};
    const resetIdle=()=>{clearTimeout(st.idleTimer);if(!st.pending.size)st.idleTimer=setTimeout(()=>{if(IMPORT_WORKER_STATE===st&&!st.pending.size)disposeImportWorker();},90000);};
    worker.onmessage=ev=>{
      const d=ev.data;if(!d)return;
      const p=st.pending.get(d.id);if(!p)return;
      if(d.progress){ if(p.onProgress) try{p.onProgress(d);}catch{} return; }
      st.pending.delete(d.id);clearTimeout(p.timer);resetIdle();
      if(d.ok)p.resolve(d.result);else p.reject(new Error(d.msg||'worker-fail'));
    };
    worker.onerror=err=>{
      if(IMPORT_WORKER_STATE===st)disposeImportWorker();
      else for(const p of st.pending.values()){clearTimeout(p.timer);p.reject(err);}
    };
    IMPORT_WORKER_STATE=st;
    return st;
  }catch(e){
    console.warn('创建导入 Worker 失败，降级为主线程:',e);
    return null;
  }
}
function runImportWorker(kind,buf,fileName,onProgress,extra){
  const signal=extra&&extra.signal;
  if(signal&&signal.aborted)return Promise.reject(signal.reason||Object.assign(new Error('操作已取消'),{code:'OP_CANCELLED'}));
  const needXlsx=kind!=='csv'&&kind!=='xlsx-fast';
  const st=getImportWorker(needXlsx);
  if(!st)return Promise.reject(new Error('no-worker'));
  clearTimeout(st.idleTimer);
  const id=++st.seq;
  const timeoutMs=extra&&Number.isFinite(extra.timeoutMs)&&extra.timeoutMs>0?Math.min(300000,extra.timeoutMs):180000;
  return new Promise((resolve,reject)=>{
    let settled=false;
    const onAbort=()=>{
      if(settled)return;settled=true;
      clearTimeout(timer);
      st.pending.delete(id);
      if(IMPORT_WORKER_STATE===st)disposeImportWorker();
      reject((signal&&signal.reason)||Object.assign(new Error('操作已取消'),{code:'OP_CANCELLED'}));
    };
    const cleanup=()=>{if(signal&&signal.removeEventListener)try{signal.removeEventListener('abort',onAbort);}catch{}};
    const timer=setTimeout(()=>{
      if(settled)return;settled=true;
      cleanup();
      st.pending.delete(id);
      if(IMPORT_WORKER_STATE===st)disposeImportWorker();
      reject(Object.assign(new Error('worker-timeout'),{code:'OP_TIMEOUT'}));
    },timeoutMs);
    if(signal&&signal.addEventListener)signal.addEventListener('abort',onAbort,{once:true});
    st.pending.set(id,{
      resolve:v=>{if(settled)return;settled=true;cleanup();resolve(v);},
      reject:e=>{if(settled)return;settled=true;cleanup();reject(e);},
      timer,onProgress,
    });
    try{st.worker.postMessage({id,kind,buf,fileName,firstSheetOnly:!!(extra&&extra.firstSheetOnly),eprelColFilter:!!(extra&&extra.eprelColFilter)},[buf]);}
    catch(e){if(!settled){settled=true;cleanup();st.pending.delete(id);clearTimeout(timer);reject(e);}}
  });
}
async function readXlsxWorkbookAsync(buf,fileName){
  await ensureXLSX();
  await tick();
  return XLSX.read(buf,{type:'array',dense:true,cellStyles:false,cellHTML:false,cellNF:false,cellDates:false,sheetStubs:false});
}
async function parseTableFileAsync(f,opt,onProgress){
  const signal=opt&&opt.signal;
  const check=()=>{if(signal&&signal.aborted)throw signal.reason||Object.assign(new Error('操作已取消'),{code:'OP_CANCELLED'});};
  check();
  const isXlsx=/\.xlsx?$/i.test(f.name);
  const isStrictXlsx=/\.xlsx$/i.test(f.name);
  const kind=opt&&opt.forEprel?(isXlsx?'eprel-xlsx':'csv'):(isXlsx?'xlsx':'csv');
  const buf=await f.arrayBuffer();
  check();
  if((kind==='xlsx'||kind==='eprel-xlsx')&&isStrictXlsx&&typeof DecompressionStream==='function'){
    try{
      const fast=await runImportWorker('xlsx-fast',buf,f.name,onProgress,{
        firstSheetOnly:kind==='eprel-xlsx',
        eprelColFilter:kind==='eprel-xlsx',
        signal,
        timeoutMs:opt&&opt.timeoutMs,
      });
      check();
      if(fast&&fast.kind==='xlsx-col') return fast;
    }catch(e){
      if(e&&(e.code==='OP_CANCELLED'||(signal&&signal.aborted))) throw e;
      console.warn('原生流式 OOXML 降级到 SheetJS Worker:',f.name,e);
    }
  }
  const buf2=buf.byteLength?buf:await f.arrayBuffer();
  check();
  try{
    const res=await runImportWorker(kind,buf2,f.name,onProgress,{signal,timeoutMs:opt&&opt.timeoutMs});
    check();
    return res;
  }catch(e){
    if(e&&(e.code==='OP_CANCELLED'||(signal&&signal.aborted))) throw e;
    console.warn('Worker 解析降级为主线程:',f.name,e);
  }
  await tick();
  check();
  const fbBuf=buf2.byteLength?buf2:await f.arrayBuffer();
  check();
  if(kind==='csv'){
    return {kind:'csv',rows:parseCSV(decodeBuf(fbBuf))};
  }
  if(opt&&opt.forEprel&&fbBuf.byteLength>12*1024*1024){
    throw new Error(`该 XLSX 文件较大（${(fbBuf.byteLength/1048576).toFixed(1)} MB）且后台解析未成功，为防止界面假死已中止；建议在 EPREL 官网直接导出 CSV 后拖入导入`);
  }
  await ensureXLSX();
  check();
  const wb=XLSX.read(fbBuf,{type:'array',dense:true,cellStyles:false,cellHTML:false,cellNF:false,cellDates:false,sheetStubs:false});
  const names=wb.SheetNames||[];
  if(kind==='eprel-xlsx'){
    const wsE=names.length?wb.Sheets[names[0]]:null;
    return {kind:'eprel-xlsx',sheetNames:names,rows:wsE?XLSX.utils.sheet_to_json(wsE,{defval:''}):[]};
  }
  if(!names.length)return {kind:'xlsx',sheetNames:[],isRaw:false,sheets:[]};
  const s0=names[0],r0=readTypedSheet(wb.Sheets[s0]),isRaw=isGfkRaw(r0);
  const sheets=[{name:s0,rows:r0}];
  if(!isRaw)for(let k=1;k<names.length;k++){const sn=names[k];if(sn!=='字段说明')sheets.push({name:sn,rows:readTypedSheet(wb.Sheets[sn])});}
  return {kind:'xlsx',sheetNames:names,isRaw,sheets};
}
function classifyDroppedFiles(fileList,activeTab){
  const list=[...(fileList||[])];
  const groups={backup:[],json:[],images:[],eprel:[],gfk:[],unknown:[]};
  list.forEach(f=>{
    const nm=String(f&&f.name||'').toLowerCase();
    if(nm.endsWith('.anydhtml')) groups.backup.push(f);
    else if(nm.endsWith('.json')) groups.json.push(f);
    else if(/\.(png|jpe?g|webp|gif)$/i.test(nm)) groups.images.push(f);
    else if(/\.(csv|txt|xlsx|xls)$/i.test(nm)){
      if(activeTab==='npd'||/eprel|energylabel|eu_label/i.test(nm)) groups.eprel.push(f);
      else groups.gfk.push(f);
    }else groups.unknown.push(f);
  });
  return groups;
}
async function smartHandleDrop(fileList){
  const activeTab=typeof curActiveTab==='function'?curActiveTab():'explore';
  const g=classifyDroppedFiles(fileList,activeTab);
  // 对 CSV/TXT 额外做前 2KB 表头嗅探，避免在非新品页拖入 EPREL 导出表时错走 GfK
  if(g.gfk.length){
    const remain=[];
    for(const f of g.gfk){
      if(/\.(csv|txt)$/i.test(f.name)){
        try{
          const head=await f.slice(0,2048).text();
          if(detectEprelHeaderText(head)){ g.eprel.push(f); continue; }
        }catch{}
      }
      remain.push(f);
    }
    g.gfk=remain;
  }
  if(g.backup.length){
    if(typeof openBackupFile==='function') await openBackupFile(g.backup[0]);
    else toast('请先连接工作文件夹后在「备份与恢复」中恢复 .anydhtml 文件');
  }
  for(const jf of g.json){
    try{
      const txt=await jf.text(), obj=JSON.parse(txt);
      if(obj&&(obj.format==='anyd-classification-rules'||(Array.isArray(obj.rules)&&obj.name))){
        const rs=readRuleFile(txt);
        if(WEB&&RULE_POLICY) ruleDraft(rs,{keepName:true,note:'拖入导入口径文件'});
        else{ rs.id='rs'+Date.now(); delete rs.builtin; RULESETS.push(rs); ls.set('rulesets',RULESETS); setRuleset(rs); toast(`已导入口径「${rs.name}」`); }
      }else if(obj&&obj.type==='gfk-dashboard-lib'&&Array.isArray(obj.items)){
        checkImportedLibrary(obj);
        const map={}; (obj.folders||[]).forEach(f=>{ const ex=LIB.folders.find(x=>x.name===f.name); if(ex){ map[f.id]=ex.id; return; } const nf=newFolder(f.name); nf.desc=f.desc||''; nf.market=f.market||''; if(f.period) nf.period=f.period; map[f.id]=nf.id; });
        obj.items.forEach(x=>x&&x.cfg&&LIB.items.push(Object.assign({id:uid(),name:x.name||'未命名',folder:x.folder?map[x.folder]||null:null,cfg:x.cfg,onBoard:!!x.onBoard},CARD_VIEW[x.view]&&x.view!=='chart'?{view:x.view}:{})));
        saveLib(); renderPane(); if(!$('#board').hidden) renderBoard();
        toast(`已导入 ${obj.items.length} 条常用分析（同名主题自动合并）`);
      }else if(typeof importEprelFiles==='function'){
        setTab('npd');
        await importEprelFiles([jf]);
      }else toast(`无法识别 JSON 文件：${jf.name}`);
    }catch(e){ toast(`导入 ${jf.name} 失败：`+(e?.message||e)); }
  }
  if(g.images.length){
    if(typeof batchImportModelPhotosByFilename==='function'){
      await batchImportModelPhotosByFilename(g.images);
    }else toast('请在「产品对阵」页的图库中批量配图');
  }
  if(g.eprel.length){
    if(typeof importEprelFiles==='function'){
      setTab('npd');
      await importEprelFiles(g.eprel);
    }else toast('当前版本未启用新品 EPREL 导入');
  }
  if(g.gfk.length){
    await handleFiles(g.gfk,{mode:'accumulate'});
  }
  if(!g.backup.length&&!g.json.length&&!g.images.length&&!g.eprel.length&&!g.gfk.length){
    toast('未识别到可导入的文件（支持 GfK/EPREL 表格、口径/分析 JSON、.anydhtml 备份及产品实拍图）');
  }
}
/* 4.0.0：累积导入前确认：新增哪些「国家 × 月份」、哪些已有会被新文件替换 */
function confirmImportPreview(pv){
  return new Promise(resolve=>{
    const mm=ms=>ms.length>3?`${ymText(ms[0])} – ${ymText(ms[ms.length-1])}（${ms.length} 个月）`:ms.map(ymText).join('、');
    const list=(t,arr,cls)=>arr.length?`<h3>${t}</h3><table class="imp-pv ${cls}"><tbody>${arr.map(x=>`<tr><th>${esc(x.market)}</th><td>${esc(mm(x.months))}</td></tr>`).join('')}</tbody></table>`:'';
    $('#modalBody').innerHTML=`<h2>导入新数据</h2>${list('将新增',pv.add,'add')}${list('已有，将用新文件替换',pv.replace,'rep')}${!pv.add.length&&!pv.replace.length?'<p class="note">这些文件里没有认得的数据。</p>':''}${pv.bad.length?`<p class="note">认不出的表：${esc(pv.bad.join('、'))}（会跳过）</p>`:''}
      <p class="note">同一国家同一月份以这次的文件为准；其余已有数据不动。</p><div class="row-end"><button class="btn" id="impNo">取消</button><button class="btn primary" id="impGo">导入</button></div>`;
    $('#modal').hidden=false; const x=$('.modal-x'), done=v=>{ x.onclick=closeModal; closeModal(); resolve(v); };   // 关窗时把关闭按钮还原
    $('#impNo').onclick=()=>done(false); $('#impGo').onclick=()=>done(true); x.onclick=()=>done(false);
  });
}
function pickImport(mode){ const fi=$('#fileInput'); fi.dataset.mode=mode; fi.click(); }
async function handleFiles(fileList,opt){return withOperation('导入数据',['读取文件','解析与检查','建立索引','保存数据'],()=>handleFilesInner(fileList,opt));}
async function handleFilesInner(fileList,opt){
  opt=opt||{};
  const auto=!!window.ANYD_NONINTERACTIVE, interactive=opt.interactive!==false&&!auto, silent=!!opt.silent||auto;   // 脚本 / 智小能导入：不弹窗
  const files=[...fileList].filter(f=>/\.(csv|txt|xlsx|xls)$/i.test(f.name));
  if(!files.length){ toast('请选择 CSV 或 XLSX 文件'); return null; }
  if(interactive&&files.length){
    const dupFiles=files.filter(f=>IMPORT_FINGERPRINTS.has(fileFingerprint(f)));
    if(dupFiles.length&&dupFiles.length<files.length){
      if(confirm(`检测到 ${dupFiles.length} 个文件本次会话已导入过（${dupFiles.slice(0,3).map(f=>f.name).join('、')}${dupFiles.length>3?' 等':''}）。\n\n确定：跳过重复文件，仅导入其余 ${files.length-dupFiles.length} 个新文件\n取消：全部重新解析导入`)){
        const skipSet=new Set(dupFiles);
        for(let i=files.length-1;i>=0;i--) if(skipSet.has(files[i])) files.splice(i,1);
      }
    }else if(dupFiles.length===files.length&&DS&&DS.source&&DS.source.type==='file'){
      if(!confirm(`这 ${dupFiles.length} 个文件在本次会话中已导入过且未修改，仍要重新导入吗？`)) return null;
    }
  }
  /* 4.0.0：不再弹「追加还是替换」。mode：accumulate（默认，累积导入：同一国家同一月份由新文件替换）/ replace（替换全部数据） */
  const hasFile=!!(DS&&DS.source&&DS.source.type==='file');
  const mode=opt.mode||('append' in opt?(opt.append?'accumulate':'replace'):'accumulate'), append=mode==='accumulate'&&hasFile;
  const tables=[], rawErr=[], rawNotes=[];
  try{
    for(const [fileIndex,f] of files.entries()){
      operationStage(0,`读取并解析 ${f.name}…`,{completed:fileIndex,total:files.length,unit:'个文件'}); await tick();
      const parsed=await parseTableFileAsync(f,null,p=>{ if(p&&p.text) showLoading(p.text,{completed:p.completed,total:p.total,unit:'%'}); });
      if(parsed.kind==='xlsx-col'){
        if(!parsed.sheets.length) continue;
        if(parsed.isRaw){
          const sh0=parsed.sheets[0]; sh0.sst=parsed.sst;
          const r0=colSheetToRows(sh0), g=gfkRawTable(r0,f.name);
          if(g&&g.error) rawErr.push(`${f.name}：${g.error}`);
          else if(g){ tables.push({name:`${f.name}（GfK 原表 · ${g.label} ${ymText(g.ym)}）`,rows:g.rows}); if(parsed.sheetNames.length>1) rawNotes.push(`「${f.name}」是 GfK 原表，只读第一个工作表「${sh0.name}」，其余工作表（${parsed.sheetNames.slice(1).join('、')}）没有导入`); }
          else tables.push({name:`${f.name} › ${sh0.name}`,rows:r0});
        }else{
          for(const sh of parsed.sheets){ sh.sst=parsed.sst; tables.push({name:`${f.name} › ${sh.name}`,colSheet:sh}); }
        }
      }else if(parsed.kind==='xlsx'){
        if(!parsed.sheets.length) continue;
        const s0=parsed.sheets[0].name, r0=parsed.sheets[0].rows, g=gfkRawTable(r0,f.name);
        if(g){ if(g.error) rawErr.push(`${f.name}：${g.error}`); else { tables.push({name:`${f.name}（GfK 原表 · ${g.label} ${ymText(g.ym)}）`,rows:g.rows}); if(parsed.sheetNames.length>1) rawNotes.push(`「${f.name}」是 GfK 原表，只读第一个工作表「${s0}」，其余工作表（${parsed.sheetNames.slice(1).join('、')}）没有导入`); } }   // 4.0.0：GfK 原表只读第一个 sheet
        else for(const sh of parsed.sheets) tables.push({name:`${f.name} › ${sh.name}`,rows:sh.rows});
      }else{ const rows=parsed.rows, g=gfkRawTable(rows,f.name); if(g&&g.error) rawErr.push(`${f.name}：${g.error}`); else tables.push({name:g?`${f.name}（GfK 原表 · ${g.label} ${ymText(g.ym)}）`:f.name,rows:g?g.rows:rows}); }
    }
  }catch(e){ hideLoading(); console.error(e); const ck={ok:false,rows:DS?DS.n:0,added:0,markets:[],months:{},files:[],skipped:['读取文件失败：'+e.message],badMonths:[],missing:[],unknown:[],quality:[],classification:'',notes:[]}; LAST_CHECK=ck; if(!silent) showImportCheck(ck); return ck; }
  if(!tables.length&&rawErr.length){ hideLoading(); const ck={ok:false,rows:DS?DS.n:0,added:0,markets:[],months:{},files:[],skipped:rawErr,badMonths:[],missing:[],unknown:[],quality:[],classification:'',notes:[]}; LAST_CHECK=ck; if(!silent) showImportCheck(ck); return ck; }
  operationStage(1,'检查表头与字段对应…');await tick();
  const {tables:tbs,notes}=await resolveTables(tables,interactive);
  notes.push(...rawNotes);
  if(append&&interactive&&!opt.confirmed){ const pv=previewImport(tbs,DS); const go=await pauseOperation(()=>confirmImportPreview(pv)); if(!go){ hideLoading(); toast('已取消导入'); return null; } }   // 4.0.0：先看新增 / 替换哪些「国家 × 月份」
  operationStage(2,'建立索引与分类结果…'); await tick();
  const base=append?DS:null, prevFiles=base?base.report.files.length:0, prevSkipped=base?base.report.skipped.length:0;
  const deltaSnap=typeof captureGfkDeltaSnapshot==='function'?captureGfkDeltaSnapshot(DS):null;
  let ds;
  try{ ds=await buildDatasetAsync(tbs,base,{type:'file',files:(base?base.source.files:[]).concat(files.map(f=>f.name)),loadedAt:new Date().toISOString()},{replace:append},(done,total)=>showLoading('建立索引与分类结果…',{completed:done,total,unit:'行'})); if(rawErr.length) ds.report.skipped.push(...rawErr); }
  catch(e){ hideLoading(); const ck={ok:false,rows:DS?DS.n:0,added:0,markets:[],months:{},files:[],skipped:String(e.message).split('\n').filter(Boolean),badMonths:[],missing:[],unknown:[],quality:[],classification:'',notes}; LAST_CHECK=ck; if(!silent) showImportCheck(ck); return ck; }
  operationStage(3,'更新分析视图…');await tick();
  await useDataset(ds,true);if(WEB&&!WEB.busy){showLoading('保存数据到工作文件夹…');await tick();await webFlush(true);} hideLoading();
  files.forEach(f=>{ const fp=fileFingerprint(f); if(fp) IMPORT_FINGERPRINTS.add(fp); });
  const ck=buildImportCheck(ds,{prevFiles,skippedBefore:prevSkipped,notes}); ck.ruleCoverage=ruleCoverage();
  if(typeof computeGfkDeltaBrief==='function') ck.deltaBrief=computeGfkDeltaBrief(ds,deltaSnap);
  LAST_CHECK=ck;
  if(!silent) showImportCheck(ck); else toast(`已载入 ${nf0.format(ck.added)} 行`);
  return ck;
}
async function useDataset(ds,persist){
  DS=ds; prepare(DS);if(WEB)webDirty(true);const packed=DS._packed||encodeDataset(DS);Object.defineProperty(DS,'_packed',{value:packed,configurable:true,writable:true,enumerable:false});DATA_CONTENT_HASH=await AnyDVersion.data(packed.meta,packed.bytes);
  if(persist&&EMB){ try{ await idb.set(DSKEY,{n:ds.n,ym:ds.ym,cols:ds.cols,source:ds.source,report:ds.report}); }catch(e){ console.warn('缓存失败',e); toast('已载入，但无法缓存到本机'); } }
  afterDataChange();
}
function afterDataChange(){
  setTimeout(()=>{ try{ renderOnboard(); }catch(e){} },0);
  bridgeSyncInfo();   // 数据变了：更新索引
  if(mktCol()&&CUR_MKT!=='ALL'&&!mktCol().labels.includes(CUR_MKT)) CUR_MKT='ALL';
  STATE=normCfg(STATE); dropStaleFilters();
  const bd=$('#dataBadge'); bd.textContent=DS.source.embedded?`附带数据 · 导出于 ${String(DS.source.exportedAt||'').slice(0,10)}`:'示例数据'; bd.hidden=!(DS.source.type==='sample'||DS.source.embedded); $('#btnImport').classList.toggle('primary',DS.source.type==='sample');
  if($('#btnInfo')) $('#btnInfo').title=`${nf0.format(DS.n)} 行 · ${ymText(ymOfA(DS.baseA))} – ${ymText(ymOfA(DS.baseA+DS.span-1))}`;
  if($('#btnRules')) $('#btnRules').hidden=!F('SEG');
  if(chart){ chart.dispose(); chart=null; }
  if(typeof markTabsDirty==='function') markTabsDirty();
  if(typeof refreshNpdOnDataChange==='function') refreshNpdOnDataChange();
  updateBoardCount(); updateLineupCount();
  const active=typeof curActiveTab==='function'?curActiveTab():'explore';
  if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY[active]=false;
  if(typeof TAB_RENDERED!=='undefined') TAB_RENDERED[active]=true;
  if(active==='board'){ renderBoard(); }
  else if(active==='lineup'){ renderLineupTab(); }
  else if(active==='overview'){ renderOverviewTab(); }
  else if(active==='report'){ if(typeof renderReportTab==='function') renderReportTab(); }
  else if(active==='npd'){ if(typeof renderNpdTab==='function') renderNpdTab(); }
  else { render(); }
}
/* 使用说明：一屏看完 */
const HELP=[
  ['导入数据','点右上角「导入数据」，选 GfK 明细 Excel 或 CSV，可一次选多个；同一国家同一月份只算一次。至少要有「月份」和「销量」两列；导入后会弹出「导入检查」，列名认不出来时会让你手动对应。标准模板在「数据」里下载。没导入时显示的是示例数据。'],
  ['选怎么看','顶部一句话：看【指标】的【数值 / 份额】，按【字段】分组，组内按【字段】区分，对比【同比 / 环比】。点任一个框就能换。'],
  ['定范围','右侧「统计范围」= 分母：市场、期间、条件。「关注对象」= 分子，例如 品牌 = Haier。份额 = 关注对象 ÷ 统计范围，口径行会写明。'],
  ['看细节','点图或表里任意一个数，弹出文字说明和对应型号；底部「型号榜」可搜索型号，右侧是型号信息卡片。'],
  ['存起来','看板卡片右上角「修改」：在分析页改好，点顶部「保存并返回」。图右上角「☆ 保存」：存成常用分析，按主题归类，可以同时放到看板（显示为图、数据表或型号榜）。打开已存的分析后，按钮变成「★ 已保存」；改动后变成「保存修改」，旁边「▾」可另存为新分析。主题 = 常用分析里的文件夹 = 看板的一页 = 导出目录；删除的分析、主题、报告进回收站，30 天内可恢复。'],
  ['图表与同时看','图表栏「图表 ▾」：前面是常用的 8 种（自动、竖柱、横条、折线、堆叠柱、表格、瀑布、哑铃），其余按类别直接展示在下方；按当前设置画不了的图是灰色，鼠标放上去看缺什么。句子里的「同时看 ▾」一处管两件事：柱子画什么（本期 / 和去年并排 / 只看变化），以及旁边再看哪些指标（最多 4 个）。加 1 个：月份和有顺序的分组画在右轴，品牌这类分组项少时用圆点，项多时用横条 + 右侧一栏；加 2 个以上：每个指标一栏、各有刻度，按月时上下排。每种图怎么用见本页上方「图表类型说明」。'],
  ['小技巧','「⚙ 设置」改显示前几名、自选显示项和分段；顶部「口径」查看、修改项目的分类规则（每次应用是新的一版，先看影响再应用）；图和表都能导出，文件名按所选维度命名；保存到文件夹后导出的文件存进该文件夹「AnyD导出/文件夹/图片、表格、报告」。连接项目文件夹后自动保存项目和任务；未连接的示例模式只在内存中，关闭后不保存。'],
  ['工作文件夹','打开工作台选择工作文件夹并允许编辑。常用分析、主题、看板、报告、口径和数据都存在文件夹的 AnyD数据 里，移动、改名、换电脑都不丢；不同文件夹互不影响。浏览器只记住上次打开的是哪个文件夹。选「先看示例数据」是示例模式，改动不保存。'],
  ['用智小能','智小能的工作空间选同一个文件夹，之后在智小能里先选好「AnyD」技能，再说一句话，工作台就会跟着换图，智小能给出解读；保存分析、整理看板、导出也都能直接说。右上角「智小能」显示联动就绪、执行中或需要处理，点开查看联动指南和任务进度；工作文件夹另设按钮，可直接切换文件夹和备份。智小能执行任务时工作台页面不能关闭；切到其他窗口也会继续执行。'],
  ['报告','顶部「报告」页保存所有生成的报告：图按当前数据现算、可悬停查看，每节右上角「修改」回到分析页改，保存后同步回报告（来自常用分析的，看板卡片也一起更新）；解读可以直接在页面上改。右上角「导出 ▾」：HTML / Word / PDF。新建：报告页「＋ 新建报告」（全面诊断 / 主题 / 自选常用分析）；要带解读，在智小能里说「出一份……的报告」。'],
  ['转发给同事','点「数据」→「导出带数据的工作台」，得到一个 html 文件：对方双击就能看到同样的数据、常用分析和看板，不用再导入。只在公司内部转发。'],
];
/* 新手引导：按实际状态判断，不按「是不是第一次打开」。
   还在用示例数据、或还没有任何常用分析时才显示（老用户已有数据和分析，看不到）；三步都做完自动消失。
   「稍后」= 这次打开先不显示；「不再显示」= 长期关闭，使用说明里可重新打开。 */
const OB_LATER='anyd-onboard-later';let OB_FORCE=false;
function renderOnboard(){
  const box=$('#onboard'); if(!box||!DS||!LIB) return;
  const steps=[
    {done:DS.source.type!=='sample',t:'导入你的 GfK 数据',d:'现在显示的是示例数据',btn:['导入数据',()=>$('#fileInput').click()]},
    {done:!!WEB,t:'选择工作文件夹',d:'设置和数据存在文件夹里，现在是示例模式，改动不保存',btn:['选择',connectXiaoneng]},
    {done:LIB.items.length>0,t:'保存一个常用分析',d:'点图右上角「☆ 保存」，可同时放到看板',btn:null}];
  let later=false; try{ later=sessionStorage.getItem(OB_LATER)==='1'; }catch{}
  const fresh=DS.source.type==='sample'||!LIB.items.length;
  const show=!ls.get('onboardOff',false)&&!later&&(fresh||OB_FORCE)&&!steps.every(x=>x.done);
  box.hidden=!show; if(!show){ box.replaceChildren(); return; }
  const n=steps.filter(x=>x.done).length, next=steps.findIndex(x=>!x.done);
  box.replaceChildren(
    h('div',{class:'ob-h'},h('b',null,'开始使用'),h('span',{class:'ob-c'},`${n} / 3 已完成`),h('span',{class:'sp'}),
      h('button',{class:'link',title:'这次先不显示，下次打开再提示',onclick:()=>{ try{ sessionStorage.setItem(OB_LATER,'1'); }catch{} OB_FORCE=false; renderOnboard(); }},'稍后'),
      h('button',{class:'link',title:'长期关闭；在「使用说明」里可以重新打开',onclick:()=>{ ls.set('onboardOff',true); OB_FORCE=false; renderOnboard(); toast('已关闭新手引导，可在「使用说明」里重新打开'); }},'不再显示')),
    h('ol',{class:'ob-steps'},steps.map((x,i)=>h('li',{class:x.done?'done':i===next?'next':null},
      h('span',{class:'ob-n'},x.done?'✓':String(i+1)),
      h('div',{class:'ob-t'},h('b',null,x.t),h('span',null,x.d)),
      !x.done&&x.btn?h('button',{class:'btn sm'+(i===next?' primary':''),onclick:x.btn[1]},x.btn[0]):null))));
}
function showOnboard(){
  ls.set('onboardOff',false); try{ sessionStorage.removeItem(OB_LATER); }catch{} OB_FORCE=true; closeModal(); setTab('explore'); renderOnboard();
  if($('#onboard').hidden) toast('三步都已完成，不需要引导了'); else $('#onboard').scrollIntoView({block:'nearest'});
}
function openHelp(){
  $('#modal .modal-box').classList.add('xl');
  $('#modalBody').innerHTML=`<h2>使用说明</h2><div class="help-contact">有问题请联系：<b>陈贇豪</b><span>20022510</span></div><p class="note" style="margin:0 0 12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">${HELP.length} 步看懂 AnyD · 任何「?」图标上悬停都有解释<button class="btn sm" id="btnChartGuide">图表类型说明</button><button class="btn sm" id="btnShowOnboard">显示新手引导</button></p>
    <div class="help-grid">${HELP.map(([t,d],i)=>`<div class="help-step"><span class="hn">${i+1}</span><div><b>${esc(t)}</b><p>${esc(d)}</p></div></div>`).join('')}</div>`;
  $('#btnChartGuide').onclick=openChartGuide; $('#btnShowOnboard').onclick=showOnboard;
  $('#modal').hidden=false;
}
/* 3.11.0：数据质量补充说明（导入检查弹窗和给智小能的 importCheck.quality 共用） */
function qualityNotes(q,ds){
  const L=[], pct=v=>fmt(v,'pct'), fn=k=>fieldName(k);
  if(q.neg&&q.neg.rows) L.push(`${nf0.format(q.neg.rows)} 行销量为负（合计 ${nf0.format(Math.round(q.neg.units))} 台）${q.neg.eurRows?`、${nf0.format(q.neg.eurRows)} 行销售额为负`:''}：多半是退货或更正，已原样计入合计`);
  (q.size||[]).forEach(z=>L.push(`${z.key==='HEIGHT'?'高度':'宽度'}为 0 或空：${nf0.format(z.rows)} 行，占销量 ${pct(z.share)}`+(z.top.length?`，集中在 ${z.top.map(t=>`${t.market}（${pct(t.share)}）`).join('、')}`:'')+'。多半是源数据缺失，这些型号不会按这个尺寸归类，建议向数据来源确认'));
  (q.yearLabels||[]).forEach(y=>L.push(`「${fn(y.key)}」的取值像是换了写法：`+y.groups.map(g=>`只在 ${g.years} 有：${g.labels.slice(0,6).join('、')}${g.labels.length>6?' 等':''}`).join('；')+`。跨年对比时同一档会分成两个值`+(y.key==='PBAND'?'；价位建议用「ASP 段」或「单价段」（按数值现算，各年一致）':'')));
  if(q.conflict) L.push(`${nf0.format(q.conflict.models)} 个型号在同月同市场有属性互相矛盾的记录（门数 / 冷冻位置 / 尺寸不同，共 ${nf0.format(q.conflict.rows)} 行）`+(q.conflict.aggShare>0.5?`，${pct(q.conflict.aggShare)} 来自汇总型号（如 TRADE MODEL）：汇总型号不进型号榜、型号数、单型号产出，但这些行会被各自归到不同分类`:`，最多的是 ${q.conflict.top.join('、')}`));
  if(q.brandVariants) L.push(`疑似同一品牌的不同写法（品牌数会被算多、份额被拆开）：`+q.brandVariants.map(g=>g.join(' / ')).join('；')+'。工作台不自动合并，建议在数据源统一');
  if(q.groupFill){ const G=q.groupFill, ys=G.byYear.filter(x=>x.rows); L.push(`导入表里的集团（原始）为空：`+ys.map(x=>`${x.year} 年 ${nf0.format(x.rows)} 行`).join('、')+(G.byYear.some(x=>!x.rows)?`（${G.byYear.filter(x=>!x.rows).map(x=>x.year).join('、')} 年没有）`:'')+`。「集团」按口径里的集团对照算，不受影响（共 ${nf0.format(G.brands)} 个品牌，如 ${G.top.map(t=>`${t.brand} → ${t.group}`).join('、')}）`); }
  /* 4.0.0：集团对照里没有的品牌（按销量）；算出的价位段和导入表里的价位段对不上 */
  if(ds&&ds.cols.BRAND&&RULESET){ const G=rsGroups(RULESET), own=new Set(); G.list.forEach(g=>(g.brands||[]).forEach(b=>own.add(brandKey(b)))); const U=ds.cols.UNITS.vals, m=new Map(); let t=0;
    for(let i=0;i<ds.n;i++){ const u=U[i]>0?U[i]:0; t+=u; const lb=ds.cols.BRAND.labels[ds.cols.BRAND.codes[i]]; if(lb===EMPTY||own.has(brandKey(lb))) continue; m.set(lb,(m.get(lb)||0)+u); }
    const un=[...m].sort((p,q)=>q[1]-p[1]); if(un.length) L.push(`集团对照里没有的品牌 ${nf0.format(un.length)} 个（归「${G.other||'other'}」，占销量 ${pct(t?un.reduce((a,x)=>a+x[1],0)/t:0)}），销量最大的：${un.slice(0,6).map(([b,u])=>`${b}（${pct(t?u/t:0)}）`).join('、')}。要归到某个集团：口径 → 复制并修改 → 集团`); }
  if(ds&&RULESET){ const ag=pbandAgreement(ds,RULESET); if(ag&&ag.rate<0.995) L.push(`按口径算的价位段和导入表里的价位段（${ag.from} 年起）按销量 ${pct(ag.rate)} 一致；不一致最多的：${ag.top.map(x=>`导入「${x.imported}」→ 算出「${x.computed}」（${pct(x.share)}）`).join('、')}。如果是分档定义不同：口径 → 复制并修改 → 价位段`); }
  return L;
}
let MODAL_ON_CLOSE=null, MODAL_PREV_FOCUS=null;
function bindFocusTrap(container,onEsc){
  if(!container) return ()=>{};
  const sel='button:not([disabled]),[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  const handler=e=>{
    if(e.key==='Escape'&&typeof onEsc==='function'){ e.preventDefault(); onEsc(); return; }
    if(e.key!=='Tab') return;
    const list=[...container.querySelectorAll(sel)].filter(el=>el.offsetParent!==null||el.getClientRects?.().length);
    if(!list.length) return;
    const first=list[0], last=list[list.length-1];
    if(e.shiftKey){ if(document.activeElement===first||!container.contains(document.activeElement)){ e.preventDefault(); last.focus(); } }
    else{ if(document.activeElement===last||!container.contains(document.activeElement)){ e.preventDefault(); first.focus(); } }
  };
  container.addEventListener('keydown',handler);
  return ()=>container.removeEventListener('keydown',handler);
}
let MODAL_UNTRAP=null;
function showModalBox(){
  const m=$('#modal'); if(!m) return;
  if(m.hidden){ MODAL_PREV_FOCUS=document.activeElement||null; }
  m.hidden=false;
  if(MODAL_UNTRAP){ MODAL_UNTRAP(); MODAL_UNTRAP=null; }
  const box=$('#modal .modal-box');
  if(box) MODAL_UNTRAP=bindFocusTrap(box,closeModal);
}
function closeModal(){
  $('#modal').hidden=true;
  if(MODAL_UNTRAP){ MODAL_UNTRAP(); MODAL_UNTRAP=null; }
  delete $('#modalBody').dataset.web;
  $('#modal .modal-box').classList.remove('xl','card-sheet','lu-cal-sheet','lu-photo-sheet','cmdk-box');
  disposeCharts($('#modalBody'));
  const cb=MODAL_ON_CLOSE; MODAL_ON_CLOSE=null;
  if(typeof cb==='function'){ try{ cb(); }catch{} }
  const prev=MODAL_PREV_FOCUS; MODAL_PREV_FOCUS=null;
  if(prev&&prev.isConnected&&typeof prev.focus==='function'){ try{ prev.focus({preventScroll:true}); }catch{} }
}
/* 4.0.0：国家 × 月份 行数表（月份从新到旧） */
function marketMonthGrid(ds){
  const MC=ds.cols.COUNTRY; if(!MC||ds.source.type==='sample') return null;
  const mk=MC.labels.map((l,i)=>[l,i]).filter(([l])=>l!==EMPTY), cnt=new Map();
  for(let i=0;i<ds.n;i++){ const k=ds.mIdx[i]*1000+MC.codes[i]; cnt.set(k,(cnt.get(k)||0)+1); }
  const rows=[]; for(let m=ds.span-1;m>=0;m--) rows.push({ym:ymOfA(ds.baseA+m),cells:mk.map(([,c])=>cnt.get(m*1000+c)||0)});
  return {markets:mk.map(([l])=>l),rows};
}
function openInfo(){
  const ds=DS, r=ds.report, q=ds.quality, sample=ds.source.type==='sample';
  const rpm=[...ds.rowsPerMonth].map((n,i)=>`<td>${ymText(ymOfA(ds.baseA+i))}</td><td class="u-r">${nf0.format(n)}</td>`);
  const rpmRows=[]; for(let i=0;i<rpm.length;i+=4) rpmRows.push('<tr>'+rpm.slice(i,i+4).join('')+'</tr>');
  const known=Object.keys(ds.cols).filter(k=>!k.startsWith('X:')).length, unk=Object.keys(ds.cols).filter(k=>k.startsWith('X:')).map(k=>k.slice(2));
  const missing=r.files.length?r.files[r.files.length-1].missing:[];
  const fnm={GROUP:'Group',MATERIAL:'MATERIAL',COLOR:'COLOR',CAT2:'分类2'};
  const MC=ds.cols.COUNTRY;
  const mktCell=f=>f.markets&&f.markets.length?esc(f.markets.join('、'))+(f.dropped?`<span class="note">（另有 ${nf0.format(f.dropped)} 行同市场同月重复，已跳过）</span>`:''):'—';
  const rec=reconcileCAT1(ds);
  const hits=ds.ruleHits, ht=hits?hits.reduce((s,x)=>s+x,0):0;
  $('#modalBody').innerHTML=`
  <h2>数据</h2>
  <div class="data-acts"><button class="btn primary" id="btnImpAcc" title="新增的月份加进来，已有的同国家同月份用新文件替换">导入新数据（累积）</button><button class="btn" id="btnImpAll" title="清空现有数据，只用这次选的文件">重新导入全部（替换）</button><button class="btn" id="btnHitlist" title="按年份分工作表，47 列和现在的 hitlist DB 表一致，后面接原表多出来的列"${sample?' disabled':''}>导出 hitlist DB 表</button><button class="btn" id="btnHitlistCsv"${sample?' disabled':''}>导出 CSV（按年）</button></div>
  <table><tbody>
    <tr><th>来源</th><td>${sample?'示例数据（随机生成）':esc((ds.source.files||[]).join('、'))}${ds.source.embedded?`<span class="note">（随工作台文件附带，导出于 ${esc(String(ds.source.exportedAt||'').slice(0,16).replace('T',' '))}）</span>`:''}</td></tr>
    ${MC?`<tr><th>市场</th><td>${esc(MC.labels.join('、'))}（当前：${CUR_MKT==='ALL'?'全部市场':esc(CUR_MKT)}）</td></tr>`:''}
    <tr><th>行数</th><td>${nf0.format(ds.n)}</td></tr>
    <tr><th>月份</th><td>${ymText(ymOfA(ds.baseA))} – ${ymText(ymOfA(ds.baseA+ds.span-1))}</td></tr>
    <tr><th>字段</th><td>识别 ${known} 个${unk.length?`；未识别：${esc(unk.join('、'))}`:''}${missing.length?`；缺少：${esc(missing.join('、'))}`:''}</td></tr>
  </tbody></table>
  ${sample?'':`<h3>文件</h3><table><thead><tr><th>文件 / 工作表</th><th>行数</th><th>市场</th><th>月份</th></tr></thead><tbody>${r.files.map(f=>`<tr><td>${esc(f.name)}</td><td>${nf0.format(f.rows)}</td><td>${mktCell(f)}</td><td>${ymText(f.from)} – ${ymText(f.to)}</td></tr>`).join('')}</tbody></table>`}
  ${r.skipped.length?`<h3>已跳过</h3><ul>${r.skipped.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}
  <h3>分类口径：${esc(RULESET?RULESET.name:'—')}</h3>
  ${ds.dcols.SEG?`<p class="note u-mb-sm">兜底（${esc(RULESET.fallback||'other')}）占销量 ${fmt(ht?hits[hits.length-1]/ht:NaN,'pct')}${rec?`；和导入的「分类1」按销量 ${fmt(rec.rate,'pct')} 一致`:''}</p>
    ${rec&&rec.top.length?`<table><thead><tr><th>导入的分类1</th><th>规则算出的分类</th><th>销量占比</th></tr></thead><tbody>${rec.top.map(x=>`<tr><td>${esc(x.imported)}</td><td>${esc(x.rule)}</td><td>${fmt(x.share,'pct')}</td></tr>`).join('')}</tbody></table>`:''}`
    :'<p class="note">缺少门数 / 宽度 / 冷冻位置等原始字段，暂用导入的「分类1」。</p>'}
  <h3>质量</h3>
  <table><tbody>
    ${q.empty.map(([k,v])=>`<tr><th>${fnm[k]||k} 为空</th><td>${fmt(v,'pct')}</td></tr>`).join('')}
    ${q.divzero!=null?`<tr><th>价位段错误值</th><td>${nf0.format(q.divzero)} 行</td></tr>`:''}
    ${q.aspMismatch!=null?`<tr><th>ASP ≠ 销额÷销量</th><td>${nf0.format(q.aspMismatch)} 行</td></tr>`:''}
    <tr><th>销量为 0 / 空</th><td>${nf0.format(q.zeroUnits-((q.neg&&q.neg.rows)||0))} 行</td></tr>
    ${q.neg?`<tr><th>销量为负</th><td>${nf0.format(q.neg.rows)} 行</td></tr>`+(q.neg.eurRows!=null?`<tr><th>销售额为负</th><td>${nf0.format(q.neg.eurRows)} 行</td></tr>`:''):''}
  </tbody></table>
  ${(()=>{ const L=qualityNotes(q,ds); return L.length?`<ul class="qa-notes">${L.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''; })()}
  ${(()=>{ const G=marketMonthGrid(ds); if(!G) return ''; return `<h3>国家 × 月份（行数；— = 没有数据）</h3><div class="mm-wrap"><table class="mm-grid"><thead><tr><th>月份</th>${G.markets.map(m=>`<th>${esc(m)}</th>`).join('')}</tr></thead><tbody>${G.rows.map(r=>`<tr><th>${ymText(r.ym)}</th>${r.cells.map(n=>n?`<td>${nf0.format(n)}</td>`:'<td class="gap">—</td>').join('')}</tr>`).join('')}</tbody></table></div>`; })()}
  <h3>每月行数（全部市场）</h3>
  <table><tbody>${rpmRows.join('')}</tbody></table>
  <h3>数据格式</h3>
  <p class="note u-mb">必须有「月份」和「销量」两列；其他 GfK 标准列能识别多少用多少，表头认不出来时导入会弹出列对应窗口。</p>
  <p><button id="btnTpl" class="btn">下载标准模板（含字段说明）</button>${LAST_CHECK?' <button id="btnLastCk" class="btn">查看上次导入检查</button>':''}</p>
  <h3>转发给同事</h3>
  <p class="note u-mb">导出一个带数据的工作台文件：对方双击打开，直接看到这份数据和你的常用分析、看板、分类口径，不用再导入。文件包含全部导入数据，请只在公司内部转发。</p>
  <p class="u-flex"><button id="btnExportData" class="btn primary">导出带数据的工作台</button><span class="note u-m0">${nf0.format(ds.n)} 行，约需几秒</span></p>
  <p class="u-flex u-mt"><button id="btnClearCache" class="btn"${EMB?'':' hidden'}>${EMB?'清除本地改动（恢复附带数据）':'清除缓存（恢复示例数据）'}</button><button id="btnClearBoard" class="btn">全部移出看板</button></p>`;
  showModalBox();
  $('#btnTpl').onclick=downloadTemplate; if($('#btnLastCk')) $('#btnLastCk').onclick=()=>showImportCheck(LAST_CHECK);
  $('#btnExportData').onclick=()=>{ closeModal(); exportWithData(); };
  $('#btnImpAcc').onclick=()=>{ closeModal(); pickImport('accumulate'); };   // 4.0.0
  $('#btnImpAll').onclick=()=>{ if(sample||confirm('重新导入全部：现有数据会被这次选的文件全部替换（常用分析、看板、报告、口径都保留）。继续？')){ closeModal(); pickImport('replace'); } };
  $('#btnHitlist').onclick=()=>{ closeModal(); exportHitlist(); };
  $('#btnHitlistCsv').onclick=()=>{ closeModal(); exportHitlist('csv'); };
  $('#btnClearCache').onclick=async()=>{ try{ await idb.del(DSKEY); }catch(e){} closeModal(); await useDataset(EMB?await decodeEmbedded():sampleDataset(),false); toast('已恢复示例数据'); };
  $('#btnClearBoard').onclick=()=>{ if(confirm('把所有卡片移出看板？（常用分析里都还在）')){ LIB.items.forEach(x=>x.onBoard=false); saveLib(); if(!$('#board').hidden) renderBoard(); toast('已全部移出看板'); } };
}

/* ============================== 杂项 ============================== */
function rerenderAll(){
  if(typeof markTabsDirty==='function') markTabsDirty();
  const active=typeof curActiveTab==='function'?curActiveTab():'explore';
  if(active==='explore'){ render(); }
  else if(active==='board'){ if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY.board=false; renderBoard(); }
  else if(active==='lineup'){ renderLineupTab(); }
  else if(active==='overview'){ if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY.overview=false; renderOverviewTab(); }
  else if(active==='report'&&typeof renderReportTab==='function'){ if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY.report=false; renderReportTab(); }
  else if(active==='npd'&&typeof renderNpdTab==='function'){ if(typeof TAB_DIRTY!=='undefined') TAB_DIRTY.npd=false; renderNpdTab(); }
}
const safeName=s=>String(s||'chart').replace(/[\\/:*?"<>|]/g,'_').slice(0,80);
function download(url,name){ const a=document.createElement('a'); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove(); }
let toastT=null;
function toast(msg,opt){
  const t=$('#toast'); if(!t) return;
  clearTimeout(toastT);
  if(opt&&opt.action&&typeof opt.action.fn==='function'){
    t.innerHTML='';
    t.classList.add('has-act');
    t.append(
      h('span',null,String(msg)),
      h('button',{type:'button',class:'toast-act',onclick:()=>{ clearTimeout(toastT); t.hidden=true; opt.action.fn(); }},opt.action.label||'撤销'));
    t.hidden=false;
    toastT=setTimeout(()=>t.hidden=true,opt.ms||5500);
  }else{
    t.classList.remove('has-act');
    t.textContent=msg;
    t.hidden=false;
    toastT=setTimeout(()=>t.hidden=true,(opt&&opt.ms)||3200);
  }
}
function setLayout(l){
  if(window.GFK_LAYOUT) l=window.GFK_LAYOUT;   // 句式版 / 拖拽版各自固定布局
  LAYOUT=l==='C'?'C':'B'; ls.set('layout',LAYOUT); $('#explore').dataset.layout=LAYOUT;
  $$('#layoutSw button').forEach(b=>b.classList.toggle('on',b.dataset.l===LAYOUT));
  if(DS){ render(); setTimeout(()=>chart&&chart.resize(),0); }
}
const APP_ZOOM_MIN=0.6, APP_ZOOM_MAX=1.5, APP_ZOOM_STEP=0.1;
let APP_ZOOM={mode:'manual', factor:1, applied:1};
const CONTENT_ZOOM_MIN=0.5, CONTENT_ZOOM_MAX=1.6, CONTENT_ZOOM_STEP=0.1;
const CONTENT_ZOOM={};
const CONTENT_ZOOM_NAMES={lineup:'对阵内容',explore:'分析内容',board:'看板内容',report:'报告内容',overview:'大盘内容',npd:'新品布局内容'};
let LAST_POINTER_TARGET=null;
let ZOOM_RESIZE_T=null;
let WHEEL_ZOOM_RAF=0, WHEEL_APP_DELTA=0, WHEEL_CONTENT_DELTA=0, WHEEL_CONTENT_ZONE=null, ZOOM_SAVE_T=0, ZOOMING_T=0;
function scheduleZoomResizeAndSave(isContent){
  const root=document.documentElement;
  if(root&&root.classList){ root.classList.add('is-zooming'); clearTimeout(ZOOMING_T); ZOOMING_T=setTimeout(()=>root.classList.remove('is-zooming'),180); }
  clearTimeout(ZOOM_SAVE_T);
  ZOOM_SAVE_T=setTimeout(()=>{
    if(isContent) ls.set('contentZoom',Object.assign({},CONTENT_ZOOM));
    else ls.set('appZoom',{mode:APP_ZOOM.mode,factor:APP_ZOOM.factor});
  },220);
  clearTimeout(ZOOM_RESIZE_T);
  ZOOM_RESIZE_T=setTimeout(resizeVisibleCharts,140);
}
function getAppZoomFactor(){ return APP_ZOOM.applied||1; }
function clampZoom(v){ return Math.max(APP_ZOOM_MIN, Math.min(APP_ZOOM_MAX, Math.round((Number(v)||1)*100)/100)); }
function clampContentZoom(v){ return Math.max(CONTENT_ZOOM_MIN, Math.min(CONTENT_ZOOM_MAX, Math.round((Number(v)||1)*100)/100)); }
function getContentZoomFactor(tab){
  const t=tab||curActiveTab();
  return CONTENT_ZOOM[t]||1;
}
function getContentZoomEl(tab){
  const t=tab||curActiveTab();
  if(t==='lineup'){
    const lv=$('#lineupView');
    if(!lv||!lv.querySelector) return null;
    return lv.querySelector('.lu-table')||lv.querySelector('.lu-pk-box');
  }
  if(t==='explore'){
    const ex=$('#explore');
    return ex&&ex.querySelector?ex.querySelector('.main'):null;
  }
  if(t==='board') return $('#boardGrid');
  if(t==='report') return $('#rvBody');
  if(t==='overview'){
    const ov=$('#overviewView');
    return ov&&ov.querySelector?ov.querySelector('.ov-stage'):null;
  }
  if(t==='npd'){
    const nv=$('#npdView');
    return nv&&nv.querySelector?nv.querySelector('.npd-stage'):null;
  }
  return null;
}
function resolveContentZoomZone(target){
  if(!target||typeof target.closest!=='function') return null;
  if($('#modal')&&!$('#modal').hidden) return null;
  if(typeof LB_STATE!=='undefined'&&LB_STATE.open) return null;
  if(target.closest('.lu-xbar,.lu-xnav,.lu-cal-fab,header.top,.lu-toolbar,.lu-fbar,.ov-toolbar,.ov-pres-bar,.board-h,.workspace-navigation,#lib,#pane')) return null;
  const tab=curActiveTab();
  if(tab==='lineup') return target.closest('#lineupView .lu-stage')?'lineup':null;
  if(tab==='explore') return target.closest('#explore > .main')?'explore':null;
  if(tab==='board') return target.closest('#boardGrid')?'board':null;
  if(tab==='report') return target.closest('#rvBody')?'report':null;
  if(tab==='overview') return target.closest('#overviewView .ov-stage')?'overview':null;
  if(tab==='npd') return target.closest('#npdView .npd-stage')?'npd':null;
  return null;
}
function computeAutoZoom(){
  const vw=Math.max(320, window.innerWidth||1440);
  const lv=$('#lineupView');
  if(lv&&!lv.hidden&&lv.querySelector){
    const tbl=lv.querySelector('.lu-table');
    const naturalW=tbl?(tbl.scrollWidth||0):0;
    const avail=Math.max(320, vw-48);
    if(naturalW>avail+4) return clampZoom(Math.min(1, avail/naturalW));
  }
  if(vw<1400) return clampZoom(Math.min(1, vw/1440));
  if(vw>=2200) return 1.1;
  return 1;
}
function resizeVisibleCharts(){
  if(typeof chart!=='undefined'&&chart&&chart.resize) chart.resize();
  if(typeof BOARD_CHARTS!=='undefined'&&BOARD_CHARTS) BOARD_CHARTS.forEach(c=>c&&c.resize&&c.resize());
  if(typeof REPORT_CHARTS!=='undefined'&&REPORT_CHARTS) REPORT_CHARTS.forEach(c=>c&&c.resize&&c.resize());
  if(typeof LINEUP_PK_CHART!=='undefined'&&LINEUP_PK_CHART&&!LINEUP_PK_CHART.isDisposed()) LINEUP_PK_CHART.resize();
  if(typeof resizeOverviewCharts==='function') resizeOverviewCharts();
  if(typeof resizeNpdCharts==='function') resizeNpdCharts();
  if(typeof syncLineupXBar==='function') syncLineupXBar();
}
function syncZoomBtn(){
  const b=$('#btnZoom'); if(!b) return;
  const tab=curActiveTab();
  const pct=Math.round((APP_ZOOM.applied||1)*100);
  const cz=getContentZoomFactor(tab);
  const czPct=Math.round(cz*100);
  const cName=CONTENT_ZOOM_NAMES[tab]||'内容';
  if(czPct!==100){
    b.textContent=(APP_ZOOM.mode==='manual'&&pct===100)?`内容 ${czPct}%`:`${pct}%·内${czPct}%`;
  }else{
    b.textContent=APP_ZOOM.mode==='auto'?`自动 ${pct}%`:`${pct}%`;
  }
  b.classList.toggle('on', APP_ZOOM.mode==='auto'||pct!==100||czPct!==100);
  b.setAttribute('aria-label', `缩放 ${b.textContent}`);
  b.dataset.tip=`页面缩放：${APP_ZOOM.mode==='auto'?'自动 '+pct+'%':pct+'%'} · ${cName}：${czPct}%\n鼠标在外部：⌘/Ctrl+滚轮缩放整页 · 鼠标在内容区：仅等比缩放内容`;
}
function applyContentZoom(tab,factor,opt){
  opt=opt||{};
  const t=tab||curActiveTab();
  if(factor!=null&&Number.isFinite(Number(factor))){
    const clamped=clampContentZoom(factor);
    if(clamped===1) delete CONTENT_ZOOM[t];
    else CONTENT_ZOOM[t]=clamped;
  }
  const applied=getContentZoomFactor(t);
  const el=getContentZoomEl(t);
  if(el){
    if(el.style) el.style.zoom=applied===1?'':String(applied);
    if(el.dataset) el.dataset.contentZoom=String(Math.round(applied*100));
  }
  if(!opt.skipSave) ls.set('contentZoom',Object.assign({},CONTENT_ZOOM));
  syncZoomBtn();
  if(typeof hideTip==='function'&&$('#tip')) hideTip();
  const popEl=$('#pop');
  if(popEl&&!popEl.hidden&&typeof POP_ANCHOR!=='undefined'&&POP_ANCHOR&&typeof placePop==='function') placePop(popEl,POP_ANCHOR);
  if(t==='lineup'&&typeof syncLineupXBar==='function'){ syncLineupXBar(); if(typeof requestAnimationFrame==='function') requestAnimationFrame(()=>{ if(typeof syncLineupXBar==='function') syncLineupXBar(); }); }
  clearTimeout(ZOOM_RESIZE_T);
  ZOOM_RESIZE_T=setTimeout(resizeVisibleCharts,60);
  if(opt.announce){
    const pct=Math.round(applied*100);
    const label=CONTENT_ZOOM_NAMES[t]||'内容';
    toast(`${label}缩放：${pct}%`, pct!==100?{action:{label:'还原 100%',fn:()=>setContentZoom(t,1,{announce:true})},ms:2600}:{ms:1800});
  }
  return applied;
}
function setContentZoom(tab,factor,opt){
  return applyContentZoom(tab||curActiveTab(), clampContentZoom(factor), opt);
}
function stepContentZoom(tab,delta,opt){
  const t=tab||curActiveTab();
  const base=getContentZoomFactor(t);
  const next=clampContentZoom(Math.round((base+delta)*100)/100);
  return applyContentZoom(t, next, Object.assign({announce:true}, opt));
}
function fitContentZoom(tab,opt){
  const t=tab||curActiveTab();
  if(t!=='lineup') return setContentZoom(t,1,Object.assign({announce:true},opt));
  const lv=$('#lineupView');
  const tbl=lv&&lv.querySelector?lv.querySelector('.lu-table'):null;
  const wrap=lv&&lv.querySelector?lv.querySelector('.lu-scroll'):null;
  if(!tbl||!wrap) return setContentZoom(t,1,Object.assign({announce:true},opt));
  const prev=tbl.style?tbl.style.zoom:'';
  if(tbl.style) tbl.style.zoom='';
  const nw=tbl.scrollWidth||tbl.offsetWidth||0;
  const avail=Math.max(240,(wrap.clientWidth||0)-4);
  if(tbl.style) tbl.style.zoom=prev;
  const target=nw>avail+2?clampContentZoom(Math.min(1,avail/nw)):1;
  return setContentZoom(t,target,Object.assign({announce:true},opt));
}
function applyAppZoom(next,opt){
  opt=opt||{};
  if(next&&typeof next==='object'){
    if(next.mode==='auto'||next.mode==='manual') APP_ZOOM.mode=next.mode;
    if(next.factor!=null&&Number.isFinite(Number(next.factor))) APP_ZOOM.factor=clampZoom(next.factor);
  }
  const applied=APP_ZOOM.mode==='auto'?computeAutoZoom():clampZoom(APP_ZOOM.factor);
  APP_ZOOM.applied=applied;
  const root=document.documentElement;
  if(root&&root.style) root.style.zoom=applied===1?'':String(applied);
  if(root&&root.dataset){
    root.dataset.zoom=String(Math.round(applied*100));
    root.dataset.zoomMode=APP_ZOOM.mode;
  }
  if(!opt.skipSave) ls.set('appZoom',{mode:APP_ZOOM.mode, factor:APP_ZOOM.factor});
  syncZoomBtn();
  if(typeof syncLineupViewportLock==='function') syncLineupViewportLock();
  if(typeof hideTip==='function'&&$('#tip')) hideTip();
  const popEl=$('#pop');
  if(popEl&&!popEl.hidden&&typeof POP_ANCHOR!=='undefined'&&POP_ANCHOR&&typeof placePop==='function') placePop(popEl,POP_ANCHOR);
  clearTimeout(ZOOM_RESIZE_T);
  ZOOM_RESIZE_T=setTimeout(resizeVisibleCharts,60);
  if(opt.announce){
    const pct=Math.round(applied*100);
    const msg=APP_ZOOM.mode==='auto'?`自适应缩放：${pct}%`:`页面缩放：${pct}%`;
    toast(msg, pct!==100?{action:{label:'还原 100%',fn:()=>setAppZoom(1,'manual',{announce:true})},ms:2600}:{ms:1800});
  }
  return applied;
}
function setAppZoom(factor,mode,opt){
  return applyAppZoom({mode:mode||'manual', factor:clampZoom(factor)}, opt);
}
function stepAppZoom(delta,opt){
  const base=APP_ZOOM.applied||1;
  const next=clampZoom(Math.round((base+delta)*10)/10);
  return applyAppZoom({mode:'manual', factor:next}, Object.assign({announce:true}, opt));
}
function toggleAutoAppZoom(opt){
  opt=opt||{};
  if(APP_ZOOM.mode==='auto'&&!opt.forceAuto){
    return applyAppZoom({mode:'manual', factor:1}, Object.assign({announce:true}, opt));
  }
  return applyAppZoom({mode:'auto'}, Object.assign({announce:true}, opt));
}
function loadAppZoom(){
  const savedC=ls.get('contentZoom',null);
  if(savedC&&typeof savedC==='object'){
    for(const [k,v] of Object.entries(savedC)){
      const c=clampContentZoom(v);
      if(c!==1) CONTENT_ZOOM[k]=c;
    }
  }
  const saved=ls.get('appZoom',null);
  if(saved&&typeof saved==='object'&&(saved.mode==='auto'||saved.mode==='manual')){
    applyAppZoom(saved,{skipSave:true,announce:false});
  }else{
    syncZoomBtn();
  }
  applyContentZoom(curActiveTab(),null,{skipSave:true,announce:false});
}
function openZoomPop(anchor){
  const p=openPop(anchor,'zoom-pop');
  const draw=()=>{
    p.innerHTML='';
    const tab=curActiveTab();
    const cName=CONTENT_ZOOM_NAMES[tab]||'当前内容';
    const pct=Math.round((APP_ZOOM.applied||1)*100);
    const czPct=Math.round(getContentZoomFactor(tab)*100);
    const isAuto=APP_ZOOM.mode==='auto';
    p.append(
      h('div',{class:'pop-h zoom-pop-hd'},
        h('span',null,'缩放控制（外围整页 / 内容独立）'),
        h('span',{class:'zoom-pop-cur'},czPct!==100?`内 ${czPct}%`:(isAuto?`自动 ${pct}%`:`${pct}%`))),
      h('div',{class:'pop-b zoom-pop-body'},
        h('div',{class:'zoom-sec-hd'},h('b',null,`${cName}缩放`),h('span',{class:'note'},'鼠标在内容区内 ⌘/Ctrl+滚轮')),
        h('div',{class:'zoom-step-row'},
          h('button',{type:'button',class:'btn sm',title:'缩小内容',disabled:czPct<=Math.round(CONTENT_ZOOM_MIN*100),onclick:()=>{ stepContentZoom(tab,-CONTENT_ZOOM_STEP,{announce:false}); draw(); }},'−'),
          h('span',{class:'zoom-readout'},`${czPct}%`),
          h('button',{type:'button',class:'btn sm',title:'放大内容',disabled:czPct>=Math.round(CONTENT_ZOOM_MAX*100),onclick:()=>{ stepContentZoom(tab,CONTENT_ZOOM_STEP,{announce:false}); draw(); }},'＋'),
          h('button',{type:'button',class:'btn sm ghost',title:'还原内容 100%',onclick:()=>{ setContentZoom(tab,1,{announce:false}); draw(); }},'100%'),
          tab==='lineup'?h('button',{type:'button',class:'chipb',title:'按当前窗口宽度等比缩放到全部列可见',onclick:()=>{ fitContentZoom('lineup',{announce:false}); draw(); }},'铺满宽度'):null),
        h('div',{class:'zoom-presets'},
          ...[60,75,90,100,115,130].map(v=>h('button',{
            type:'button',
            class:'chipb'+(czPct===v?' on':''),
            onclick:()=>{ setContentZoom(tab,v/100,{announce:false}); draw(); },
          },`${v}%`))),
        h('hr',{class:'zoom-pop-sep'}),
        h('div',{class:'zoom-sec-hd'},h('b',null,'全站页面缩放'),h('span',{class:'note'},'鼠标在顶栏/工具栏/外围 ⌘/Ctrl+滚轮')),
        h('div',{class:'zoom-step-row'},
          h('button',{type:'button',class:'btn sm',title:'缩小页面 (⌘/Ctrl + -)',disabled:pct<=Math.round(APP_ZOOM_MIN*100),onclick:()=>{ stepAppZoom(-APP_ZOOM_STEP,{announce:false}); draw(); }},'−'),
          h('span',{class:'zoom-readout'},`${pct}%`),
          h('button',{type:'button',class:'btn sm',title:'放大页面 (⌘/Ctrl + +)',disabled:pct>=Math.round(APP_ZOOM_MAX*100),onclick:()=>{ stepAppZoom(APP_ZOOM_STEP,{announce:false}); draw(); }},'＋'),
          h('button',{type:'button',class:'btn sm ghost',title:'还原 100% (⌘/Ctrl + 0)',onclick:()=>{ setAppZoom(1,'manual',{announce:false}); draw(); }},'100%'),
          h('button',{type:'button',class:'chipb'+(isAuto?' on':''),title:'按屏幕与对阵宽度自动缩放 (⌘/Ctrl + Shift + 0)',onclick:()=>{ toggleAutoAppZoom({announce:false}); draw(); }},'自适应')),
        h('div',{class:'zoom-presets'},
          ...[75,90,100,110,125,150].map(v=>h('button',{
            type:'button',
            class:'chipb'+(!isAuto&&pct===v?' on':''),
            onclick:()=>{ setAppZoom(v/100,'manual',{announce:false}); draw(); },
          },`${v}%`))),
        h('div',{class:'zoom-hint'},'鼠标在内容区（如对阵矩阵）时仅等比缩放内容，顶栏与工具栏保持 100%；鼠标移到外围则缩放整页。')));
    placePop(p,$('#btnZoom')||anchor);
  };
  draw();
}

/* ---------- 顶栏全局撤销 / 重做分发器（统一 HistoryBus 注册表） ---------- */
function curActiveTab(){
  if(typeof curTab==='function') return curTab();
  if($('#overviewView')&&!$('#overviewView').hidden) return 'overview';
  if($('#board')&&!$('#board').hidden) return 'board';
  if($('#reportView')&&!$('#reportView').hidden) return 'report';
  if($('#lineupView')&&!$('#lineupView').hidden) return 'lineup';
  if($('#npdView')&&!$('#npdView').hidden) return 'npd';
  if($('#planView')&&!$('#planView').hidden) return 'plan';
  return 'explore';
}
const HIST_ADAPTERS={};
function registerHistAdapter(tab,fn){ if(tab&&typeof fn==='function') HIST_ADAPTERS[tab]=fn; }
registerHistAdapter('explore',()=>{
  const u=typeof EXPLORE_HIST_I==='number'&&EXPLORE_HIST_I>0;
  const r=typeof EXPLORE_HIST_I==='number'&&typeof EXPLORE_HIST!=='undefined'&&EXPLORE_HIST_I<EXPLORE_HIST.length-1;
  return {
    canUndo:u, canRedo:r,
    undoTip:u?'撤销上一步分析操作 (⌘/Ctrl+Z)':'分析页暂无可撤销操作 (⌘/Ctrl+Z)',
    redoTip:r?'重做下一步分析操作 (⌘/Ctrl+Shift+Z)':'分析页暂无可重做操作 (⌘/Ctrl+Shift+Z)',
    undo:typeof exploreUndo==='function'?exploreUndo:null,
    redo:typeof exploreRedo==='function'?exploreRedo:null,
  };
});
registerHistAdapter('lineup',()=>{
  const uArr=typeof LU_UNDO!=='undefined'?LU_UNDO:[], rArr=typeof LU_REDO!=='undefined'?LU_REDO:[];
  const u=uArr.length>0, r=rArr.length>0;
  return {
    canUndo:u, canRedo:r,
    undoTip:u?`撤销：${uArr[uArr.length-1].label} (⌘/Ctrl+Z)`:'对阵页暂无可撤销操作 (⌘/Ctrl+Z)',
    redoTip:r?`重做：${rArr[rArr.length-1].label} (⌘/Ctrl+Shift+Z)`:'对阵页暂无可重做操作 (⌘/Ctrl+Shift+Z)',
    undo:typeof luUndo==='function'?luUndo:null,
    redo:typeof luRedo==='function'?luRedo:null,
  };
});
registerHistAdapter('overview',()=>{
  const uArr=typeof OV_UNDO!=='undefined'?OV_UNDO:[], rArr=typeof OV_REDO!=='undefined'?OV_REDO:[];
  const u=uArr.length>0, r=rArr.length>0;
  return {
    canUndo:u, canRedo:r,
    undoTip:u?`撤销：${uArr[uArr.length-1].label} (⌘/Ctrl+Z)`:'大盘页暂无可撤销操作 (⌘/Ctrl+Z)',
    redoTip:r?`重做：${rArr[rArr.length-1].label} (⌘/Ctrl+Shift+Z)`:'大盘页暂无可重做操作 (⌘/Ctrl+Shift+Z)',
    undo:typeof ovUndo==='function'?ovUndo:null,
    redo:typeof ovRedo==='function'?ovRedo:null,
  };
});
registerHistAdapter('report',()=>{
  const uArr=typeof REPORT_UNDO!=='undefined'?REPORT_UNDO:[], rArr=typeof REPORT_REDO!=='undefined'?REPORT_REDO:[];
  const u=uArr.length>0, r=rArr.length>0;
  return {
    canUndo:u, canRedo:r,
    undoTip:u?`撤销：${uArr[uArr.length-1].label} (⌘/Ctrl+Z)`:'报告页暂无可撤销操作 (⌘/Ctrl+Z)',
    redoTip:r?`重做：${rArr[rArr.length-1].label} (⌘/Ctrl+Shift+Z)`:'报告页暂无可重做操作 (⌘/Ctrl+Shift+Z)',
    undo:typeof reportUndo==='function'?reportUndo:null,
    redo:typeof reportRedo==='function'?reportRedo:null,
  };
});
registerHistAdapter('board',()=>{
  const uArr=typeof BOARD_UNDO!=='undefined'?BOARD_UNDO:[], rArr=typeof BOARD_REDO!=='undefined'?BOARD_REDO:[];
  const u=uArr.length>0, r=rArr.length>0;
  return {
    canUndo:u, canRedo:r,
    undoTip:u?`撤销：${uArr[uArr.length-1].label} (⌘/Ctrl+Z)`:'看板页暂无可撤销操作 (⌘/Ctrl+Z)',
    redoTip:r?`重做：${rArr[rArr.length-1].label} (⌘/Ctrl+Shift+Z)`:'看板页暂无可重做操作 (⌘/Ctrl+Shift+Z)',
    undo:typeof boardUndo==='function'?boardUndo:null,
    redo:typeof boardRedo==='function'?boardRedo:null,
  };
});
/* 跨板块市场 / 期间联动（可选开关 + 一次性广播） */
const isCtxSyncOn=()=>ls.get('ctxSyncOn',false)===true;
function setCtxSyncOn(on){ ls.set('ctxSyncOn',!!on); toast(on?'已开启跨板块市场/期间联动':'已关闭跨板块市场/期间联动（各板块保持独立视角）'); }
function broadcastContextToAll(patch){
  patch=patch||{};
  const mkt=patch.market||(curActiveTab()==='overview'&&typeof OV!=='undefined'?OV.market:CUR_MKT)||'ALL';
  const per=patch.period||(curActiveTab()==='overview'&&typeof OV!=='undefined'?OV.period:STATE&&STATE.period)||null;
  if(mkt){ CUR_MKT=mkt; ls.set('market',CUR_MKT); RANKS.clear(); }
  if(per&&STATE) STATE=normCfg(Object.assign(clone(STATE),{period:clone(per)}));
  if(typeof OV!=='undefined'){
    if(mkt) OV.market=mkt;
    if(per) OV.period=clone(per);
  }
  if(typeof activeLineup==='function'){
    const lu=activeLineup();
    if(lu){ if(mkt) lu.market=mkt; if(per) lu.period=clone(per); if(typeof saveLineups==='function') saveLineups(); }
  }
  if(typeof NPD_UI!=='undefined'&&mkt) NPD_UI.defMarket=mkt;
  if(typeof markTabsDirty==='function') markTabsDirty();
  rerenderAll();
  toast(`已将当前口径（${mkt==='ALL'?'全部市场':mkt}）同步到全部 6 个板块`);
}
function triggerCurrentTabQuickExport(kind){
  const t=curActiveTab();
  if(kind==='bundle'&&typeof openExecutiveBundleModal==='function') return openExecutiveBundleModal();
  if(t==='overview'){
    if(kind==='copy') return exportOverviewPng(true);
    if(kind==='png') return exportOverviewPng(false);
    return exportOverviewPptx();
  }
  if(t==='board'){
    if(kind==='ppt') return exportBoardPptx();
    return exportBoardPage();
  }
  if(t==='report'){
    const cur=REPORTS.find(x=>x.id===REPORT_SEL)||REPORTS[0];
    if(!cur){ toast('暂无已保存报告'); return; }
    if(kind==='pdf') return exportReport(cur,'pdf');
    return exportReport(cur,'pptx');
  }
  if(t==='lineup'){
    const lu=typeof activeLineup==='function'?activeLineup():null;
    if(!lu||!lu.items||!lu.items.length){ toast('请先在对阵页添加型号'); return; }
    const matrix=AnyDLineup.buildMatrix(DS,RULESET,lu,luBandInfo(lu));
    if(kind==='copy') return exportLineupPng(lu,matrix,true);
    if(kind==='xlsx') return exportLineupExcel(lu,matrix);
    return exportLineupPptx(lu,matrix,false);
  }
  if(t==='npd'){
    if(kind==='ppt'&&typeof exportNpdPortfolioPptx==='function') return exportNpdPortfolioPptx();
    if(typeof refreshAllNpdSources==='function') return refreshAllNpdSources();
  }
  if(t==='plan'){
    if(kind==='png'&&typeof exportPlanSlidePng==='function') return exportPlanSlidePng();
    if(typeof exportPlanPptx==='function') return exportPlanPptx();
  }
  if(kind==='copy'&&typeof copyChartPng==='function') return copyChartPng();
  if(kind==='xlsx'&&$('#btnXlsx')) return $('#btnXlsx').click();
  return exportChartPng();
}
function getGlobalHistState(){
  const fn=HIST_ADAPTERS[curActiveTab()]||HIST_ADAPTERS.board;
  return fn();
}
function syncGlobalUndoBar(){
  const bu=$('#btnUndo'), br=$('#btnRedo');
  if(!bu&&!br) return;
  const s=getGlobalHistState();
  if(bu){ bu.disabled=!s.canUndo; bu.dataset.tip=s.undoTip; bu.setAttribute('aria-label',s.undoTip); }
  if(br){ br.disabled=!s.canRedo; br.dataset.tip=s.redoTip; br.setAttribute('aria-label',s.redoTip); }
}

/* ---------- 统一外观主题切换 + 工作区菜单（#btnMore）+ 全局 ⌘K 命令面板 ---------- */
function syncDesktopTheme(){
  const root=document.documentElement;
  const t=root&&root.dataset&&root.dataset.theme;
  const resolved=t==='dark'||t==='light'?t:(typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
  window.__ANYD_DESKTOP__?.notifyTheme?.(resolved);
}
function setAppTheme(mode){
  const root=document.documentElement;
  if(mode==='auto'||!mode){
    delete root.dataset.theme;
    ls.set('theme',null);
  }else{
    root.dataset.theme=mode==='dark'?'dark':'light';
    ls.set('theme',root.dataset.theme);
  }
  syncDesktopTheme();
  rerenderAll();
}
function openWorkspaceMenu(anchor,toggleFsFn,isFsFn){
  const curTheme=ls.get('theme',null)||'auto';
  const zoomTxt=($('#btnZoom')&&$('#btnZoom').textContent)||'100%';
  const dsHint=DS?`${nf0.format(DS.n)} 行`:'';
  const rebuild=()=>openWorkspaceMenu(anchor,toggleFsFn,isFsFn);
  menu(anchor,{title:'工作区菜单',sub:DS?`${ymText(ymOfA(DS.baseA))} – ${ymText(ymOfA(DS.baseA+DS.span-1))}`:'系统与外观设置'},[
    {label:'快速命令面板…',hint:'⌘K',fn:openCommandPalette},
    {label:'一键导出汇报大礼包…',hint:'PPT+PDF',fn:()=>{ if(typeof openExecutiveBundleModal==='function') openExecutiveBundleModal(); }},
    {label:'同步当前市场·期间到全站',hint:'6 板块',fn:()=>broadcastContextToAll()},
    {label:(isCtxSyncOn()?'✓ ':'')+'跨板块自动联动市场/期间',hint:isCtxSyncOn()?'已开启':'独立视角',fn:()=>setCtxSyncOn(!isCtxSyncOn())},
    {label:'数据概况、模板与转发…',hint:dsHint,fn:openInfo},
    '-',
    {label:(typeof isFsFn==='function'&&isFsFn())?'退出全屏工作台':'全屏工作台',hint:'F',fn:()=>{ if(typeof toggleFsFn==='function') toggleFsFn(); }},
    {label:'页面与内容缩放…',hint:zoomTxt,fn:()=>openZoomPop($('#btnZoom')||anchor)},
    {seg:true,label:'外观主题',value:curTheme,options:[['light','浅色'],['dark','深色'],['auto','自动']],pick:v=>setAppTheme(v)},
    {label:'图片导出偏好…',fn:()=>openImageExportPrefs()},
    '-',
    !window.GFK_LAYOUT?{seg:true,label:'分析页配置方式',value:LAYOUT,options:[['B','句式'],['C','拖拽']],pick:v=>setLayout(v)}:null,
    {label:'折叠 / 展开右侧栏',hint:'[',fn:()=>{ if(typeof toggleActiveWorkspaceNav==='function') toggleActiveWorkspaceNav(); }},
    {label:'重播品牌开场动画',fn:()=>{ if(typeof playIntro==='function') playIntro(true); }},
    {label:'使用说明与联系…',fn:openHelp},
  ],{rebuild});
}
/* ============================== GfK 导入「本期增量快报」 ============================== */
function captureGfkDeltaSnapshot(ds){
  const snap={ prevYms:new Set(), prevMarkets:new Set(), prevN:0, prevUnlaunchedKeys:new Set(), prevType:ds&&ds.source?ds.source.type:'' };
  if(ds&&ds.n&&ds.ym&&ds.source&&ds.source.type==='file'){
    snap.prevN=ds.n;
    for(let i=0;i<ds.n;i++) if(ds.ym[i]>0) snap.prevYms.add(ds.ym[i]);
    if(ds.cols&&ds.cols.COUNTRY){
      for(const lb of ds.cols.COUNTRY.labels) if(lb&&lb!==EMPTY) snap.prevMarkets.add(lb);
    }
  }
  const cache=typeof NPD_CACHE!=='undefined'?NPD_CACHE:null;
  if(cache&&cache.diff&&Array.isArray(cache.diff.records)){
    for(const r of cache.diff.records) if(r.status==='unlaunched'&&r.modelKey) snap.prevUnlaunchedKeys.add(r.modelKey);
  }
  return snap;
}
function computeGfkDeltaBrief(ds,snap){
  if(!ds||!ds.n||!ds.ym||!ds.cols||!ds.cols.UNITS) return null;
  const s=snap||{ prevYms:new Set(), prevMarkets:new Set(), prevN:0, prevUnlaunchedKeys:new Set(), prevType:'' };
  const ymSet=new Set();
  for(let i=0;i<ds.n;i++) if(ds.ym[i]>0) ymSet.add(ds.ym[i]);
  const allYms=[...ymSet].sort((a,b)=>a-b);
  if(!allYms.length) return null;
  const addedMonths=s.prevYms.size?allYms.filter(y=>!s.prevYms.has(y)):[];
  const mkts=ds.cols.COUNTRY?ds.cols.COUNTRY.labels.filter(l=>l&&l!==EMPTY):[];
  const addedMarkets=s.prevMarkets.size?mkts.filter(m=>!s.prevMarkets.has(m)):[];
  const latestYm=allYms[allYms.length-1];
  const prevMonthYm=allYms.length>=2?allYms[allYms.length-2]:0;
  const G=(ds.dcols&&(ds.dcols.GROUPF||ds.dcols.GROUP))||(ds.cols&&(ds.cols.GROUPF||ds.cols.GROUP))||ds.cols.BRAND||null;
  const U=ds.cols.UNITS.vals, ymArr=ds.ym;
  let latestUnits=0, prevUnits=0;
  const grpCur=new Map(), grpPrev=new Map();
  for(let i=0;i<ds.n;i++){
    const ym=ymArr[i], u=U[i];
    if(!Number.isFinite(u)||u<=0) continue;
    if(ym===latestYm){
      latestUnits+=u;
      if(G){ const g=G.labels[G.codes[i]]; if(g&&g!==EMPTY) grpCur.set(g,(grpCur.get(g)||0)+u); }
    }else if(prevMonthYm&&ym===prevMonthYm){
      prevUnits+=u;
      if(G){ const g=G.labels[G.codes[i]]; if(g&&g!==EMPTY) grpPrev.set(g,(grpPrev.get(g)||0)+u); }
    }
  }
  let topRiser=null, topFaller=null;
  if(prevMonthYm&&G){
    const allG=new Set([...grpCur.keys(),...grpPrev.keys()]);
    for(const g of allG){
      const d=(grpCur.get(g)||0)-(grpPrev.get(g)||0);
      if(d>0&&(!topRiser||d>topRiser.delta)) topRiser={ group:g, delta:Math.round(d) };
      if(d<0&&(!topFaller||d<topFaller.delta)) topFaller={ group:g, delta:Math.round(d) };
    }
  }
  const newlyLanded=[];
  if(s.prevUnlaunchedKeys.size&&ds.cols.MODEL&&typeof AnyDNpd!=='undefined'){
    const seen=new Set();
    for(const lb of ds.cols.MODEL.labels){
      if(!lb||lb===EMPTY) continue;
      const mk=AnyDNpd.normModelKey(lb);
      if(mk&&s.prevUnlaunchedKeys.has(mk)&&!seen.has(mk)){ seen.add(mk); newlyLanded.push(lb); }
    }
  }
  return {
    addedMonths, addedMarkets, latestYm, latestUnits:Math.round(latestUnits),
    prevMonthYm, prevUnits:Math.round(prevUnits),
    momPct:prevUnits>0?((latestUnits-prevUnits)/prevUnits):null,
    topRiser, topFaller, newlyLanded,
    isAppend:s.prevType==='file'&&s.prevN>0,
  };
}

/* ============================== 全局型号全息侧抽屉 ============================== */
const MODEL_DRAWER_STATE={ el:null, chart:null, escHandler:null };
function closeModelDrawer(){
  if(MODEL_DRAWER_STATE.chart){ try{ MODEL_DRAWER_STATE.chart.dispose(); }catch{} MODEL_DRAWER_STATE.chart=null; }
  if(MODEL_DRAWER_STATE.escHandler){ document.removeEventListener('keydown',MODEL_DRAWER_STATE.escHandler,true); MODEL_DRAWER_STATE.escHandler=null; }
  if(MODEL_DRAWER_STATE.el){ try{ MODEL_DRAWER_STATE.el.remove(); }catch{} MODEL_DRAWER_STATE.el=null; }
}
function openModelDrawer(modelName,opt){
  opt=opt||{};
  const rawName=String(modelName||'').trim();
  if(!rawName) return;
  closeModelDrawer();
  closePop();
  const mk=typeof AnyDNpd!=='undefined'&&AnyDNpd.normModelKey?AnyDNpd.normModelKey(rawName):rawName.toUpperCase().replace(/[^A-Z0-9]/g,'');

  // 1. 解析 GfK 型号档案
  let gfkModel=null, gfkInfo=null;
  if(DS&&DS.cols&&DS.cols.MODEL&&typeof modelInfo==='function'){
    const labels=DS.cols.MODEL.labels||[];
    if(labels.includes(rawName)) gfkModel=rawName;
    else if(mk){
      for(let i=0;i<labels.length;i++){
        const lb=labels[i]; if(!lb||lb===EMPTY) continue;
        const lmk=typeof AnyDNpd!=='undefined'&&AnyDNpd.normModelKey?AnyDNpd.normModelKey(lb):lb.toUpperCase().replace(/[^A-Z0-9]/g,'');
        if(lmk===mk){ gfkModel=lb; break; }
      }
    }
    if(gfkModel) gfkInfo=modelInfo(gfkModel);
  }

  // 2. 解析 EPREL 备案档案 + 同平台衍生型号
  let ep=opt.eprelRec||null;
  const epPool=(typeof NPD_CACHE!=='undefined'&&NPD_CACHE&&NPD_CACHE.diff&&Array.isArray(NPD_CACHE.diff.records))
    ?NPD_CACHE.diff.records
    :((typeof NPD!=='undefined'&&Array.isArray(NPD.records))?NPD.records:[]);
  if(!ep&&epPool.length){
    if(opt.eprelId) ep=epPool.find(r=>r.eprelId===String(opt.eprelId))||null;
    if(!ep&&mk) ep=epPool.find(r=>(r.modelKey||(typeof AnyDNpd!=='undefined'?AnyDNpd.normModelKey(r.model):''))===mk)||null;
  }
  let siblings=[];
  if(ep&&typeof NPD_CACHE!=='undefined'&&NPD_CACHE&&Array.isArray(NPD_CACHE.platforms)){
    const pf=NPD_CACHE.platforms.find(p=>p.members&&p.members.some(m=>m.id===ep.id||(ep.modelKey&&m.modelKey===ep.modelKey)));
    if(pf&&pf.members.length>1) siblings=pf.members.filter(m=>m.model!==(ep.model||rawName)).slice(0,12);
  }

  // 3. 汇总 GfK 月度销量/均价/国家分布
  let totalU=0, totalE=0, firstYm=0, lastYm=0;
  const months=[], uSeries=[], aspSeries=[];
  const mktShares=[];
  if(gfkInfo&&DS){
    const span=DS.span||0;
    for(let i=0;i<span;i++){
      const u=gfkInfo.mu[i]||0, e=gfkInfo.me[i]||0;
      if(u<=0&&e<=0) continue;
      const ym=ymOfA(DS.baseA+i);
      if(!firstYm) firstYm=ym; lastYm=ym;
      totalU+=u; totalE+=e;
      months.push(ymText(ym));
      uSeries.push(Math.round(u));
      aspSeries.push(u>0&&e>0?Math.round(e/u):null);
    }
    if(DS.cols.COUNTRY&&DS.cols.MODEL){
      const code=DS.cols.MODEL.labels.indexOf(gfkModel);
      const MC=DS.cols.MODEL.codes, CC=DS.cols.COUNTRY.codes, CL=DS.cols.COUNTRY.labels, UV=DS.cols.UNITS.vals;
      const mMap=new Map();
      for(let i=0;i<DS.n;i++){
        if(MC[i]!==code) continue;
        const u=UV[i]>0?UV[i]:0; if(!u) continue;
        const cn=CL[CC[i]]; if(!cn||cn===EMPTY) continue;
        mMap.set(cn,(mMap.get(cn)||0)+u);
      }
      [...mMap.entries()].sort((a,b)=>b[1]-a[1]).forEach(([cn,u])=>mktShares.push({cn,u:Math.round(u),pct:totalU>0?Math.round(u/totalU*1000)/10:0}));
    }
  }
  const attr=(gfkInfo&&gfkInfo.attr)||{};
  const displayModel=gfkModel||(ep&&ep.model)||rawName;
  const brand=attr.BRAND||(ep&&ep.brand)||'';
  const group=attr.GROUPF||attr.GROUP||(ep&&ep.group)||'';
  const seg=attr.SEG||(ep&&ep.seg)||'';
  const fb=attr.FB||(ep&&ep.fb)||'';
  const eec=attr.EEC||(ep&&ep.eec)||'';
  const asp=totalU>0&&totalE>0?Math.round(totalE/totalU):(ep&&ep.estAsp?ep.estAsp:null);

  const badges=[];
  if(group&&group!=='other') badges.push(h('span',{class:'npd-tag'},group));
  if(brand) badges.push(h('span',{class:'npd-tag'},brand));
  if(seg) badges.push(h('span',{class:'npd-tag'},seg));
  if(fb) badges.push(h('span',{class:'npd-tag'},fb==='BI'?'BI 嵌入':'FS 独立'));
  if(eec) badges.push(h('span',{class:'npd-eec '+eec.charAt(0)},eec.charAt(0)));
  if(ep&&ep.status) badges.push(h('span',{class:'npd-st '+ep.status},ep.status==='unlaunched'?'EPREL 未上盘':ep.status==='variant'?'系列变体':'已在售'));
  else if(gfkInfo) badges.push(h('span',{class:'npd-st landed'},'GfK 在售'));

  const kwh=ep&&ep.kwh!=null?ep.kwh:(attr.KWH!=null&&Number.isFinite(+attr.KWH)?Math.round(+attr.KWH):null);
  const vol=ep&&ep.vol!=null?ep.vol:(attr.VOL!=null&&Number.isFinite(+attr.VOL)?Math.round(+attr.VOL):null);
  const noise=ep&&ep.noise!=null?ep.noise:(attr.NOISEDB!=null&&Number.isFinite(+attr.NOISEDB)?Math.round(+attr.NOISEDB):null);

  const bodyNodes=[];
  const photoBox=h('div',{class:'mdrawer-photo',hidden:true});
  const syncPhoto=url=>{
    if(!url) return;
    photoBox.hidden=false;
    photoBox.replaceChildren(h('img',{src:url,alt:displayModel}));
  };
  const syncP=typeof luGetModelPhoto==='function'?luGetModelPhoto(displayModel):null;
  if(syncP) syncPhoto(syncP);
  else if(typeof luGetPhotoViewUrl==='function'){
    luGetPhotoViewUrl(displayModel).then(u=>{ if(u&&MODEL_DRAWER_STATE.el) syncPhoto(u); }).catch(()=>{});
  }
  bodyNodes.push(photoBox);

  bodyNodes.push(h('div',{class:'mdrawer-kpis'},
    h('div',{class:'mdrawer-kpi'},h('span',null,'GfK 累计销量'),h('b',null,gfkInfo?nf0.format(Math.round(totalU))+' 台':'—')),
    h('div',{class:'mdrawer-kpi'},h('span',null,'均价 / 标价'),h('b',null,asp?'€'+nf0.format(asp):'—')),
    h('div',{class:'mdrawer-kpi'},h('span',null,'能效 / 耗电'),h('b',null,(eec||'—')+(kwh!=null?` · ${kwh}kWh`:''))),
    h('div',{class:'mdrawer-kpi'},h('span',null,'容积 / 噪音'),h('b',null,(vol!=null?vol+'L':'—')+(noise!=null?` · ${noise}dB`:'')))));

  let chartBox=null;
  if(gfkInfo&&months.length){
    chartBox=h('div',{class:'mdrawer-chart'});
    bodyNodes.push(h('section',{class:'mdrawer-sec'},
      h('h4',null,'GfK 月度销量与均价走势',h('span',{class:'note'},`${ymText(firstYm)} – ${ymText(lastYm)}`)),
      chartBox,
      mktShares.length?h('div',{class:'mdrawer-chips'},...mktShares.map(ms=>h('span',{class:'npd-tag'},`${ms.cn} ${ms.pct}% (${nf0.format(ms.u)})`))):null));
  }else{
    bodyNodes.push(h('section',{class:'mdrawer-sec'},
      h('h4',null,'GfK 零售监测状态'),
      h('div',{class:'note'},'当前 GfK 数据集中暂未监测到该精确型号销量记录（属未上盘新品或需按系列变体核对）。')));
  }

  if(ep){
    const dims=ep.heightMm&&ep.widthMm?`${ep.heightMm}×${ep.widthMm}×${ep.depthMm||'—'} mm`:'—';
    const specPair=(k,v)=>h('div',{class:'mdrawer-spec'},h('span',null,k),h('b',null,v||'—'));
    const epLink=ep.eprelUrl?h('a',{href:ep.eprelUrl,target:'_blank',rel:'noopener noreferrer',class:'link'},`${ep.eprelId||'查看'} ↗`):(ep.eprelId||'—');
    bodyNodes.push(h('section',{class:'mdrawer-sec'},
      h('h4',null,'EU EPREL 官方规格档案',epLink),
      h('div',{class:'mdrawer-specs'},
        specPair('首次上市日',ep.marketDate||'—'),
        specPair('备案→上盘前置期',ep.leadMonths!=null?`${ep.leadMonths} 个月`:'—'),
        specPair('尺寸 高×宽×深',dims),
        specPair('总 / 冷藏 / 冷冻',`${ep.vol??'—'} / ${ep.volFresh??'—'} / ${ep.volFrozen??'—'} L`),
        specPair('年耗电',ep.kwh!=null?`${ep.kwh} kWh`:'—'),
        specPair('噪音 / 等级',`${ep.noise!=null?ep.noise+' dB':'—'}${ep.noiseClass?' · '+ep.noiseClass:''}`),
        specPair('安装类型',ep.designType||ep.fb||'—'),
        specPair('数据来源',ep.sourceSiteName||ep.source||'EPREL'))));
  }

  if(siblings.length){
    bodyNodes.push(h('section',{class:'mdrawer-sec'},
      h('h4',null,`同平台衍生型号（${siblings.length}）`,h('span',{class:'note'},'点击切换查看')),
      h('div',{class:'mdrawer-chips'},...siblings.map(s=>h('button',{
        type:'button',class:'mdrawer-sib',
        onclick:()=>openModelDrawer(s.model,{eprelRec:s}),
      },s.model)))));
  }

  const ftActs=[
    h('button',{
      type:'button',class:'btn sm primary',
      onclick:e=>{
        if(gfkModel&&typeof openLineupAssignMenu==='function'){ openLineupAssignMenu(e.currentTarget,gfkModel); }
        else if(ep&&typeof pushVirtualToLineup==='function'){
          closeModelDrawer();
          pushVirtualToLineup({ model:ep.model,brand:ep.brand,group:ep.group,seg:ep.seg,segg:ep.segg,fb:ep.fb,asp:ep.estAsp||(ep.gfkMatch&&ep.gfkMatch.asp)||699,vol:ep.vol,eec:ep.eec,widthMm:ep.widthMm,heightMm:ep.heightMm,depthMm:ep.depthMm,noise:ep.noise,kwh:ep.kwh,eprelId:ep.eprelId,badge:ep.status==='unlaunched'?'EPREL 未上盘':'EPREL 变体' });
        }else toast('当前型号暂无可加入对阵的字段信息');
      },
    },gfkModel?'＋ 加入对阵':'＋ 虚拟卡入对阵'),
    (ep||seg)&&typeof jumpToDefinerFor==='function'?h('button',{
      type:'button',class:'btn sm',
      onclick:()=>{ closeModelDrawer(); setTab('npd'); jumpToDefinerFor({ seg:seg||'Combi60',fb:fb||'FS',eec:eec||'',benchmark:ep||{model:displayModel,brand,group,vol,kwh,noise},tier:'flagship' }); },
    },'设为立项对标'):null,
    gfkModel?h('button',{
      type:'button',class:'btn sm',
      onclick:()=>{
        closeModelDrawer();
        setTab('explore');
        if(typeof setBT==='function') setBT('models');
        if(typeof MB!=='undefined'){ MB.q=gfkModel; MB.sel=gfkModel; }
        if(typeof renderModels==='function') renderModels();
      },
    },'分析页查看'):null,
    h('button',{
      type:'button',class:'btn sm ghost',style:'margin-left:auto',
      onclick:()=>{ navigator.clipboard?.writeText(displayModel).then(()=>toast(`已复制 ${displayModel}`)).catch(()=>{}); },
    },'复制型号'),
  ];

  const backdrop=h('div',{
    class:'mdrawer-backdrop',
    onclick:e=>{ if(e.target===backdrop) closeModelDrawer(); },
  },h('aside',{class:'mdrawer',role:'dialog','aria-label':`${displayModel} 全息详情`},
    h('div',{class:'mdrawer-hd'},
      h('div',{class:'mdrawer-title-wrap'},
        h('h3',{class:'mdrawer-title',title:'点击复制型号',onclick:()=>{ navigator.clipboard?.writeText(displayModel).then(()=>toast(`已复制 ${displayModel}`)).catch(()=>{}); }},displayModel),
        h('div',{class:'mdrawer-badges'},...badges)),
      h('button',{type:'button',class:'mdrawer-close','aria-label':'关闭全息抽屉',onclick:closeModelDrawer},'×')),
    h('div',{class:'mdrawer-body'},...bodyNodes),
    h('div',{class:'mdrawer-ft'},...ftActs)));

  const onEsc=e=>{ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); closeModelDrawer(); } };
  document.addEventListener('keydown',onEsc,true);
  MODEL_DRAWER_STATE.el=backdrop;
  MODEL_DRAWER_STATE.escHandler=onEsc;
  document.body.append(backdrop);

  if(chartBox&&typeof echarts!=='undefined'){
    requestAnimationFrame(()=>{
      if(!MODEL_DRAWER_STATE.el) return;
      const dark=document.documentElement.dataset.theme==='dark'||(!document.documentElement.dataset.theme&&matchMedia('(prefers-color-scheme: dark)').matches);
      const ch=echarts.init(chartBox);
      MODEL_DRAWER_STATE.chart=ch;
      ch.setOption({
        animationDuration:200,
        tooltip:{ trigger:'axis', confine:true },
        legend:{ top:0, textStyle:{ color:dark?'#b4c2d8':'#33455e', fontSize:11 } },
        grid:{ left:10, right:10, top:30, bottom:18, containLabel:true },
        xAxis:{ type:'category', data:months, axisLabel:{ color:dark?'#b4c2d8':'#33455e', fontSize:10 }, axisLine:{ lineStyle:{ color:dark?'#32415c':'#c4d2e4' } } },
        yAxis:[
          { type:'value', name:'台', nameTextStyle:{ color:dark?'#7f8fa8':'#60728a', fontSize:10 }, axisLabel:{ color:dark?'#7f8fa8':'#60728a', fontSize:10 }, splitLine:{ lineStyle:{ color:dark?'#1f2a3f':'#e1e9f3', type:'dashed' } } },
          { type:'value', name:'€', nameTextStyle:{ color:dark?'#7f8fa8':'#60728a', fontSize:10 }, axisLabel:{ color:dark?'#7f8fa8':'#60728a', fontSize:10 }, splitLine:{ show:false } },
        ],
        series:[
          { name:'销量', type:'bar', barMaxWidth:18, itemStyle:{ color:dark?'#4b96ff':'#0150ff', borderRadius:[3,3,0,0] }, data:uSeries },
          { name:'均价 €', type:'line', yAxisIndex:1, smooth:0.25, symbolSize:5, lineStyle:{ color:dark?'#38d9f5':'#e3642f', width:2 }, itemStyle:{ color:dark?'#38d9f5':'#e3642f' }, data:aspSeries },
        ],
      });
    });
  }
}

function openCommandPalette(){
  const box=$('#modalBody'), shell=$('#modal .modal-box');
  if(!box||!shell) return;
  closePop();
  disposeCharts(box);
  shell.classList.remove('xl','card-sheet','lu-cal-sheet','lu-photo-sheet');
  shell.classList.add('cmdk-box');
  const items=[];
  [['overview','大盘 · 国家与区域故事板','Alt+1'],['explore','分析 · 多维图表与型号榜','Alt+2'],['board','看板 · 主题卡片墙','Alt+3'],['report','报告 · 策略与自动总结','Alt+4'],['lineup','对阵 · 价格矩阵与参数 PK','Alt+5'],['npd','新品 · EU EPREL 雷达与立项','Alt+6']].forEach(([t,l,kb])=>{
    items.push({grp:'切换板块',label:l,sub:kb,keys:l+' '+t+' '+kb,run:()=>setTab(t)});
  });
  (typeof REPORTS!=='undefined'?REPORTS:[]).slice(0,15).forEach(r=>{
    items.push({grp:'已保存报告',label:r.name,sub:r.type==='strategy'?'策略报告':'分析报告',keys:`报告 report ${r.name} ${r.folder||''}`,run:()=>{ setTab('report'); if(typeof openReportById==='function') openReportById(r.id); }});
  });
  (typeof EXPORT_HISTORY!=='undefined'?EXPORT_HISTORY:[]).slice(0,8).forEach(eh=>{
    items.push({grp:'最近导出',label:`定位：${eh.name}`,sub:eh.inWorkspace?'工作文件夹':'已导出',keys:`导出 最近 文件 ${eh.name} ${eh.path||''}`,run:()=>{
      if(eh.inWorkspace&&BRIDGE.dir&&window.__ANYD_DESKTOP__?.revealFile) window.__ANYD_DESKTOP__.revealFile(BRIDGE.dir,eh.path).catch(e=>toast('无法定位：'+(e?.message||e)));
      else toast(`最近导出文件：${eh.path||eh.name}`);
    }});
  });
  if(DS&&mktCol()){
    mktCol().labels.filter(x=>x!==EMPTY).forEach(m=>{
      items.push({grp:'切换市场',label:`大盘查看：${m}`,sub:'大盘',keys:`市场 国家 大盘 ${m}`,run:()=>navigateWithContext('overview',{market:m})});
      items.push({grp:'切换市场',label:`对阵查看：${m}`,sub:'对阵',keys:`市场 国家 对阵 ${m}`,run:()=>navigateWithContext('lineup',{market:m})});
    });
  }
  if(DS&&DS.cols&&DS.cols.BRAND){
    const bList=(typeof dim==='function'?dim('BRAND',0,{}).labels:DS.cols.BRAND.labels).filter(x=>x!==EMPTY).slice(0,20);
    bList.forEach(b=>items.push({grp:'关注品牌',label:`在分析页看品牌：${b}`,sub:'分析',keys:`品牌 brand ${b}`,run:()=>navigateWithContext('explore',{brand:b,brandScope:'num',x:'T_M'})}));
  }
  COMMON.filter(k=>typeof F==='function'&&F(k)).forEach(k=>{
    const f=F(k);
    items.push({grp:'按字段分组',label:`按「${f.sl}」分组分析`,sub:k,keys:`字段 ${f.sl} ${f.l} ${k}`,run:()=>{ STATE.x=k; setTab('explore'); render(); }});
  });
  (typeof LIB!=='undefined'&&LIB.items?LIB.items:[]).slice(0,20).forEach(it=>{
    items.push({grp:'常用分析',label:it.name,sub:folderName(it.folder),keys:`分析 收藏 ${it.name} ${folderName(it.folder)}`,run:()=>{ setTab('explore'); applyItem(it); render(); }});
  });
  (typeof LINEUPS!=='undefined'?LINEUPS:[]).slice(0,15).forEach(lu=>{
    items.push({grp:'产品对阵阵容',label:lu.name,sub:`${(lu.items||[]).length} 系列`,keys:`对阵 阵容 ${lu.name}`,run:()=>navigateWithContext('lineup',{lineupId:lu.id})});
  });
  (typeof NPD!=='undefined'&&Array.isArray(NPD.concepts)?NPD.concepts:[]).slice(0,10).forEach(c=>{
    items.push({grp:'新品立项草案',label:c.name,sub:`${c.seg||''} · ${c.score??'—'}分`,keys:`新品 立项 草案 ${c.name} ${c.seg||''}`,run:()=>{ setTab('npd'); if(typeof NPD_UI!=='undefined'){ NPD_UI.subtab='definer'; NPD_UI.editingConceptId=c.id; NPD_UI.draft=clone(c); NPD_UI.defSeg=c.seg; NPD_UI.defBand=c.band||''; } if(typeof renderNpdTab==='function') renderNpdTab(); }});
  });
  items.push(
    {grp:'快捷导出',label:'一键导出汇报大礼包（大盘 + 报告 + 看板 + 对阵）',sub:'大礼包',keys:'导出 汇报 大礼包 bundle ppt pdf zip',run:()=>triggerCurrentTabQuickExport('bundle')},
    {grp:'快捷导出',label:'导出当前页 PPT (.pptx)',sub:'PPT',keys:'导出 ppt pptx 幻灯片',run:()=>triggerCurrentTabQuickExport('ppt')},
    {grp:'快捷导出',label:'导出当前页 PDF / 高清图',sub:'PDF/PNG',keys:'导出 pdf png 图片 打印',run:()=>triggerCurrentTabQuickExport('pdf')},
    {grp:'快捷导出',label:'复制当前页高清图到剪贴板',sub:'剪贴板',keys:'复制 剪贴板 企微 贴图 copy png',run:()=>triggerCurrentTabQuickExport('copy')},
    {grp:'快捷导出',label:'导出当前数据表为 Excel (.xlsx)',sub:'Excel',keys:'导出 excel xlsx 表格 数据',run:()=>triggerCurrentTabQuickExport('xlsx')},
    {grp:'快捷操作',label:'⚡ 量·价·结构（PVM）自动归因分析',sub:'归因瀑布',keys:'pvm 归因 瀑布 均价 结构 销量 驱动',run:()=>{ setTab('explore'); if(typeof openPvmModal==='function') openPvmModal(); }},
    {grp:'快捷操作',label:'将当前市场与期间同步到全部 6 个板块',sub:'同步口径',keys:'同步 联动 市场 期间 全站 口径',run:()=>broadcastContextToAll()},
    {grp:'快捷操作',label:'导入新数据（Excel / CSV）',sub:'导入',keys:'导入 excel csv 数据',run:()=>$('#btnImport')?.click()},
    {grp:'快捷操作',label:'新品布局 · 导入 EPREL 或配置盯盘规则',sub:'EPREL',keys:'新品 eprel 欧盟 能源 备案 盯盘 预警',run:()=>{ setTab('npd'); if(typeof openNpdConfigModal==='function') openNpdConfigModal(); }},
    {grp:'快捷操作',label:'新品布局 · 刷新关注竞品网站与新品雷达',sub:'刷新',keys:'刷新 竞品 网站 官网 电商 摘取 新品',run:()=>{ setTab('npd'); if(typeof refreshAllNpdSources==='function') refreshAllNpdSources(); }},
    {grp:'快捷操作',label:'新品布局 · 管理关注竞品网站通道',sub:'关注网站',keys:'关注 网站 竞品 官网 电商 url',run:()=>{ if(typeof NPD_UI!=='undefined') NPD_UI.subtab='sites'; setTab('npd'); if(typeof renderNpdTab==='function') renderNpdTab(); }},
    {grp:'快捷操作',label:'数据概况与导出带数据工作台',sub:'数据',keys:'数据 模板 转发',run:openInfo},
    {grp:'快捷操作',label:'切换深色 / 浅色外观',sub:'主题',keys:'主题 深色 浅色 dark light',run:()=>{ const d=document.documentElement.dataset.theme==='dark'; setAppTheme(d?'light':'dark'); }},
    {grp:'快捷操作',label:'重置缩放为 100%',sub:'⌘0',keys:'缩放 zoom 100%',run:()=>{ setAppZoom(1,'manual',{announce:true}); setContentZoom(curActiveTab(),1,{announce:false}); }},
    {grp:'快捷操作',label:'折叠 / 展开右侧边栏',sub:'[',keys:'侧栏 沉浸 折叠',run:()=>{ if(typeof toggleActiveWorkspaceNav==='function') toggleActiveWorkspaceNav(); }},
    {grp:'快捷操作',label:'打开使用说明',sub:'帮助',keys:'帮助 说明 快捷键',run:openHelp}
  );
  let activeIdx=0, filtered=items.slice(0,16);
  const inp=h('input',{id:'cmdkInput',type:'text',class:'cmdk-inp',placeholder:'搜索型号、EPREL 编号、品牌、国家、板块、分析或操作…',autocomplete:'off','aria-label':'命令面板搜索'});
  const listEl=h('div',{class:'cmdk-list',role:'listbox'});
  const runAt=idx=>{ const it=filtered[idx]; if(!it) return; closeModal(); it.run(); };
  const draw=()=>{
    const q=inp.value.trim().toLowerCase();
    let pool=q?items.filter(it=>it.keys.toLowerCase().includes(q)):items;
    // 动态全库检索：同时命中 GfK 在售型号与 EU EPREL 备案型号 / EPREL 编号，回车弹出全息侧抽屉
    if(q.length>=2){
      const qCompact=q.replace(/[^a-z0-9]/g,'');
      const hitMap=new Map();
      const scoreHit=(label,qStr)=>{ const lo=label.toLowerCase(); return lo===qStr?3:lo.startsWith(qStr)?2:lo.includes(qStr)?1:0; };
      if(DS&&DS.cols&&DS.cols.MODEL){
        const labels=DS.cols.MODEL.labels||[];
        const gHits=[];
        for(let i=0;i<labels.length;i++){
          const lb=labels[i]; if(!lb||lb===EMPTY) continue;
          const sc=scoreHit(lb,q);
          if(sc>0){ gHits.push({lb,sc}); if(sc===3&&gHits.length>=8) break; }
        }
        gHits.sort((a,b)=>b.sc-a.sc||a.lb.length-b.lb.length);
        for(const gh of gHits.slice(0,8)){
          const mk=typeof AnyDNpd!=='undefined'?AnyDNpd.normModelKey(gh.lb):gh.lb.toUpperCase().replace(/[^A-Z0-9]/g,'');
          hitMap.set(mk,{ model:gh.lb, hasGfk:true, eprelRec:null, sc:gh.sc });
        }
      }
      const epPool=(typeof NPD_CACHE!=='undefined'&&NPD_CACHE&&NPD_CACHE.diff&&Array.isArray(NPD_CACHE.diff.records))
        ?NPD_CACHE.diff.records
        :((typeof NPD!=='undefined'&&Array.isArray(NPD.records))?NPD.records:[]);
      if(epPool.length){
        const eHits=[];
        for(let i=0;i<epPool.length;i++){
          const r=epPool[i]; if(!r||!r.model) continue;
          const idMatch=r.eprelId&&String(r.eprelId).toLowerCase().includes(q)?2:0;
          const mMatch=scoreHit(r.model,q);
          const kMatch=(!mMatch&&qCompact.length>=2&&r.modelKey&&r.modelKey.toLowerCase().includes(qCompact))?1:0;
          const sc=Math.max(idMatch,mMatch,kMatch);
          if(sc>0) eHits.push({r,sc});
        }
        eHits.sort((a,b)=>b.sc-a.sc||a.r.model.length-b.r.model.length);
        for(const eh of eHits.slice(0,8)){
          const mk=eh.r.modelKey||(typeof AnyDNpd!=='undefined'?AnyDNpd.normModelKey(eh.r.model):eh.r.model.toUpperCase());
          const ex=hitMap.get(mk);
          if(ex){ ex.eprelRec=eh.r; ex.sc=Math.max(ex.sc,eh.sc); }
          else hitMap.set(mk,{ model:eh.r.model, hasGfk:false, eprelRec:eh.r, sc:eh.sc });
        }
      }
      const dynItems=[...hitMap.values()].sort((a,b)=>b.sc-a.sc).slice(0,10).map(h=>{
        const ep=h.eprelRec;
        const badge=h.hasGfk&&ep?'GfK + EPREL':h.hasGfk?'GfK 在售':(ep&&ep.status==='unlaunched'?`EPREL 未上盘${ep.eec?' · '+ep.eec+'级':''}`:'EPREL 备案');
        const prefix=ep&&ep.brand?`${ep.brand} · `:'';
        return {
          grp:'型号全息直达',
          label:`${prefix}${h.model}${ep&&ep.eprelId?` (#${ep.eprelId})`:''}`,
          sub:badge,
          keys:h.model,
          run:()=>openModelDrawer(h.model,{eprelRec:ep,eprelId:ep&&ep.eprelId}),
        };
      });
      if(dynItems.length) pool=[...dynItems,...pool];
    }
    filtered=pool.slice(0,20);
    if(activeIdx>=filtered.length) activeIdx=Math.max(0,filtered.length-1);
    listEl.innerHTML='';
    if(!filtered.length){ listEl.append(h('div',{class:'cmdk-empty'},'没有匹配的命令或对象')); return; }
    let lastG='';
    filtered.forEach((it,idx)=>{
      if(it.grp!==lastG){ lastG=it.grp; listEl.append(h('div',{class:'cmdk-grp'},it.grp)); }
      listEl.append(h('button',{
        type:'button',role:'option',class:'cmdk-it'+(idx===activeIdx?' on':''),
        onmouseenter:()=>{ activeIdx=idx; $$('.cmdk-it',listEl).forEach((el,i)=>el.classList.toggle('on',i===idx)); },
        onclick:()=>runAt(idx),
      },h('span',null,it.label),h('span',{class:'cmdk-it-sub'},it.sub||'')));
    });
  };
  inp.oninput=()=>{ activeIdx=0; draw(); };
  inp.onkeydown=e=>{
    if(e.key==='ArrowDown'){ e.preventDefault(); if(filtered.length){ activeIdx=(activeIdx+1)%filtered.length; draw(); } }
    else if(e.key==='ArrowUp'){ e.preventDefault(); if(filtered.length){ activeIdx=(activeIdx-1+filtered.length)%filtered.length; draw(); } }
    else if(e.key==='Enter'){ e.preventDefault(); runAt(activeIdx); }
  };
  box.replaceChildren(
    h('div',{class:'cmdk-hd'},uiIcEl('search',15),inp,h('span',{class:'cmdk-kbd'},'Esc')),
    listEl,
    h('div',{class:'cmdk-ft'},h('span',null,'↑↓ 选择 · Enter 执行 · [ 折叠侧栏'),h('span',null,'⌘/Ctrl+K 快速唤起'))
  );
  draw();
  showModalBox();
  setTimeout(()=>{ try{ inp.focus(); }catch{} },10);
}

function wire(){
  const verEl=$('#appVer'); if(verEl&&window.AnyDVersion) verEl.textContent='v'+AnyDVersion.app;
  document.addEventListener('keydown',e=>{if(!$('#loading').hidden&&['Tab','Escape'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();}},true);
  $$('.tab').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
  $$('#layoutSw button').forEach(b=>b.onclick=()=>setLayout(b.dataset.l));
  $$('.btabs [data-bt]').forEach(b=>b.onclick=()=>setBT(b.dataset.bt));
  $('#btnRules').onclick=e=>openRulesMenu(e.currentTarget);
  const matrix=()=>BT==='models'?modelMatrix():tableMatrix();
  $('#btnCsv').onclick=()=>{ const csv=matrix().map(r=>r.map(v=>{ const s=String(v); return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; }).join(',')).join('\r\n'); exportOut('csv',(BT==='models'?'型号榜_':'')+dimName()+'.csv',new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'})); };
  if($('#btnXlsx')) $('#btnXlsx').onclick=async()=>{
    try{
      await ensureXLSX();
      if(BT==='models'){
        const wb=XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(modelMatrix()),'型号榜');
        const buf=XLSX.write(wb,{type:'array',bookType:'xlsx'});
        await exportOut('xlsx','型号榜_'+dimName()+'.xlsx',new Blob([buf],{type:XLSX_TYPE}));
      }else{
        const b64=window.AnyD&&window.AnyD.xlsx?window.AnyD.xlsx():null;
        if(b64) await exportOut('xlsx',dimName()+'.xlsx',b64Blob(b64,XLSX_TYPE));
        else{
          const wb=XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(tableMatrix()),'分析表');
          const buf=XLSX.write(wb,{type:'array',bookType:'xlsx'});
          await exportOut('xlsx',dimName()+'.xlsx',new Blob([buf],{type:XLSX_TYPE}));
        }
      }
    }catch(e){ toast('导出 Excel 失败：'+(e?.message||e)); }
  };
  $('#btnCopy').onclick=async()=>{ const tsv=matrix().map(r=>r.join('\t')).join('\n'); try{ await navigator.clipboard.writeText(tsv); }catch(e){ const ta=document.createElement('textarea'); ta.value=tsv; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } toast('已复制，可直接粘贴到 Excel'); };
  $('#btnImport').onclick=async()=>{ if(!EMB&&!WEB&&window.showDirectoryPicker&&confirm('示例模式不保存导入的数据。先选择工作文件夹，导入的数据就会保存在里面。\n\n确定：先选文件夹　取消：只看看，不保存')){ try{ await enterFolder(await pickProjectFolder()); }catch(e){ if(e.name!=='AbortError') toast(e.message); return; } } pickImport('accumulate'); };
  $('#fileInput').onchange=async e=>{const fl=[...e.target.files],mode=e.target.dataset.mode||'accumulate';e.target.value='';delete e.target.dataset.mode;if(fl.length)try{await handleFiles(fl,{mode});}catch(error){toast('导入未完成：'+error.message);}};
  if($('#btnInfo')) $('#btnInfo').onclick=openInfo;
  syncWorkspaceNav('board');
  $('#btnBoardReport').onclick=()=>openReport({type:'folder',folder:BOARD_FOLDER||''});
  $('#btnNewReport').onclick=()=>openReport();
  $('#btnBoardExport').onclick=e=>menu(e.currentTarget,'导出当前看板',[
    {label:'导出本页为 16:9 PPT',hint:'.pptx（2×2 排版）',fn:()=>exportBoardPptx()},
    {label:'导出全部图表与 Excel',hint:'PNG + XLSX / ZIP',fn:()=>exportBoardPage()},
    {sep:true},
    exportModeMenuItem()]);
  if($('#btnHelp')) $('#btnHelp').onclick=openHelp;
  if($('#btnLink')) $('#btnLink').onclick=openLinkHelp;
  if($('#btnFolder')) $('#btnFolder').onclick=e=>folderMenu(e.currentTarget);
  const FS_SVG_ENTER='<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/></svg>';
  const FS_SVG_EXIT='<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2.5V6H2.5M13.5 6H10V2.5M10 13.5V10h3.5M2.5 10H6v3.5"/></svg>';
  const isAppFs=()=>!!(document.fullscreenElement||document.webkitFullscreenElement);
  const syncFsBtn=()=>{
    const b=$('#btnFull'); if(!b) return;
    const on=isAppFs();
    b.classList.toggle('on',on);
    b.setAttribute('aria-pressed',String(on));
    b.setAttribute('aria-label',on?'退出全屏':'全屏工作台');
    b.dataset.tip=on?'退出全屏 (F / Esc)':'全屏工作台 (F)';
    b.innerHTML=on?FS_SVG_EXIT:FS_SVG_ENTER;
  };
  const toggleAppFs=async()=>{
    try{
      if(isAppFs()){
        const ex=document.exitFullscreen||document.webkitExitFullscreen;
        if(ex) await ex.call(document);
      }else{
        const el=document.documentElement;
        const rq=el&&(el.requestFullscreen||el.webkitRequestFullscreen);
        if(rq) await rq.call(el);
        else toast('当前浏览器不支持网页全屏，可按 F11 切换');
      }
    }catch(e){ toast('无法切换全屏：'+(e?.message||'请点击页面后再试')); }
    syncFsBtn();
  };
  if($('#btnUndo')) $('#btnUndo').onclick=()=>{ const s=getGlobalHistState(); if(s.canUndo&&s.undo) s.undo(); };
  if($('#btnRedo')) $('#btnRedo').onclick=()=>{ const s=getGlobalHistState(); if(s.canRedo&&s.redo) s.redo(); };
  syncGlobalUndoBar();
  if($('#btnZoom')) $('#btnZoom').onclick=e=>openZoomPop(e.currentTarget);
  if($('#btnFull')) $('#btnFull').onclick=toggleAppFs;
  if($('#btnMore')) $('#btnMore').onclick=e=>openWorkspaceMenu(e.currentTarget,toggleAppFs,isAppFs);
  const onFsChange=()=>{ syncFsBtn(); setTimeout(()=>{ if(APP_ZOOM.mode==='auto') applyAppZoom(APP_ZOOM,{skipSave:true,announce:false}); else resizeVisibleCharts(); },120); };
  document.addEventListener('fullscreenchange',onFsChange);
  document.addEventListener('webkitfullscreenchange',onFsChange);
  if($('#btnTheme')) $('#btnTheme').onclick=()=>{ const root=document.documentElement; const dark=root.dataset.theme?root.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches; setAppTheme(dark?'light':'dark'); };
  try{ matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{ syncDesktopTheme(); rerenderAll(); }); }catch(e){}
  $('.modal-x').onclick=closeModal;
  $('#modal').onclick=e=>{ if(e.target.id==='modal') closeModal(); };
  document.addEventListener('keydown',e=>{
    const lbOpen=typeof LB_STATE!=='undefined'&&!!LB_STATE.open;
    if(e.key==='Escape'){
      if(lbOpen&&typeof closeModelPhotoLightbox==='function'){ closeModelPhotoLightbox(); hideTip(); return; }
      if(!$('#pop').hidden) closePop(); else closeModal(); hideTip(); return;
    }
    if(lbOpen) return;
    const t=e.target;
    const editing=t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable||(t.closest&&t.closest('[contenteditable="true"]')));
    if((e.metaKey||e.ctrlKey)&&!e.altKey&&!editing){
      const k=e.key, cd=e.code||'';
      const zone=resolveContentZoomZone(LAST_POINTER_TARGET);
      if(k==='+'||k==='='||cd==='Equal'||cd==='NumpadAdd'){ e.preventDefault(); if(zone) stepContentZoom(zone,CONTENT_ZOOM_STEP); else stepAppZoom(APP_ZOOM_STEP); return; }
      if(k==='-'||k==='_'||cd==='Minus'||cd==='NumpadSubtract'){ e.preventDefault(); if(zone) stepContentZoom(zone,-CONTENT_ZOOM_STEP); else stepAppZoom(-APP_ZOOM_STEP); return; }
      if(k==='0'||k===')'||cd==='Digit0'||cd==='Numpad0'){
        e.preventDefault();
        if(e.shiftKey) toggleAutoAppZoom();
        else if(zone) setContentZoom(zone,1,{announce:true});
        else setAppZoom(1,'manual',{announce:true});
        return;
      }
    }
    if((e.metaKey||e.ctrlKey)&&!e.altKey&&String(e.key||'').toLowerCase()==='k'){
      if(!$('#loading').hidden||!$('#intro').hidden) return;
      e.preventDefault();
      if(!$('#modal').hidden&&$('#cmdkInput')){ closeModal(); return; }
      openCommandPalette();
      return;
    }
    if((e.metaKey||e.ctrlKey)&&!e.altKey&&!editing&&$('#modal').hidden){
      const k=String(e.key||'').toLowerCase();
      if(k==='z'&&!e.shiftKey){ const s=getGlobalHistState(); if(s.canUndo&&s.undo){ e.preventDefault(); s.undo(); return; } }
      if((k==='z'&&e.shiftKey)||k==='y'){ const s=getGlobalHistState(); if(s.canRedo&&s.redo){ e.preventDefault(); s.redo(); return; } }
    }
    if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!editing&&$('#modal').hidden&&$('#loading').hidden){
      const tabHot=['overview','explore','board','report','lineup','npd'];
      const d=e.code&&/^Digit([1-6])$/.exec(e.code);
      if(d){ e.preventDefault(); setTab(tabHot[+d[1]-1]); return; }
    }
    if(e.key==='['&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!editing&&$('#modal').hidden&&$('#loading').hidden){
      if(typeof toggleActiveWorkspaceNav==='function'&&toggleActiveWorkspaceNav()){ e.preventDefault(); return; }
    }
    if((e.key==='f'||e.key==='F')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){
      if(editing||!$('#loading').hidden||!$('#intro').hidden) return;
      e.preventDefault();
      toggleAppFs();
    }
  });
  let lastTipHost=null;
  document.addEventListener('pointermove',e=>{ LAST_POINTER_TARGET=e.target||null; },{passive:true});
  document.addEventListener('mouseleave',()=>{ LAST_POINTER_TARGET=null; });
  window.addEventListener('wheel',e=>{
    if(typeof LB_STATE!=='undefined'&&LB_STATE.open) return;
    if((e.metaKey||e.ctrlKey)&&!e.altKey){
      e.preventDefault();
      const dy=e.deltaY||0;
      const step=Math.abs(dy)<40?0.05:APP_ZOOM_STEP;
      const delta=dy<0?step:-step;
      const zone=resolveContentZoomZone(e.target);
      if(zone){ WHEEL_CONTENT_ZONE=zone; WHEEL_CONTENT_DELTA+=delta; }
      else { WHEEL_APP_DELTA+=delta; }
      if(!WHEEL_ZOOM_RAF){
        WHEEL_ZOOM_RAF=requestAnimationFrame(()=>{
          WHEEL_ZOOM_RAF=0;
          if(WHEEL_CONTENT_DELTA&&WHEEL_CONTENT_ZONE){
            const d=WHEEL_CONTENT_DELTA, z=WHEEL_CONTENT_ZONE; WHEEL_CONTENT_DELTA=0;
            stepContentZoom(z,d,{skipSave:true});
            scheduleZoomResizeAndSave(true);
          }
          if(WHEEL_APP_DELTA){
            const d=WHEEL_APP_DELTA; WHEEL_APP_DELTA=0;
            stepAppZoom(d,{skipSave:true});
            scheduleZoomResizeAndSave(false);
          }
        });
      }
    }
  },{passive:false});
  document.addEventListener('mousedown',e=>{ const p=$('#pop'); if(!p.hidden&&!p.contains(e.target)&&!(POP_ANCHOR&&POP_ANCHOR.contains(e.target))) closePop(); });
  document.addEventListener('mouseover',e=>{ const t=e.target.closest&&e.target.closest('[data-tip]'); if(t===lastTipHost) return; lastTipHost=t||null; if(t) showTip(t); });
  document.addEventListener('mouseout',e=>{ const t=e.target.closest&&e.target.closest('[data-tip]'); if(t&&!t.contains(e.relatedTarget)){ lastTipHost=null; hideTip(); } });
  document.addEventListener('focusin',e=>{ const t=e.target.closest&&e.target.closest('[data-tip]'); if(t) showTip(t); });
  document.addEventListener('focusout',()=>{ lastTipHost=null; hideTip(); });
  document.addEventListener('scroll',()=>{ const tipEl=$('#tip'); if(tipEl&&!tipEl.hidden){ lastTipHost=null; hideTip(); } },{capture:true,passive:true});
  let rt=null; window.addEventListener('resize',()=>{ clearTimeout(rt); rt=setTimeout(()=>{ if(typeof syncTabIndicator==='function') syncTabIndicator(true); if(APP_ZOOM.mode==='auto') applyAppZoom(APP_ZOOM,{skipSave:true,announce:false}); else resizeVisibleCharts(); },120); });
  let dragN=0;
  window.addEventListener('dragenter',e=>{ if(e.dataTransfer&&[...e.dataTransfer.types].includes('Files')){ dragN++; $('#drop').hidden=false; } });
  window.addEventListener('dragleave',e=>{ if(e.dataTransfer&&[...e.dataTransfer.types].includes('Files')){ dragN=Math.max(0,dragN-1); if(!dragN) $('#drop').hidden=true; } });
  window.addEventListener('dragover',e=>e.preventDefault());
  window.addEventListener('drop',e=>{ e.preventDefault(); dragN=0; $('#drop').hidden=true; if(e.dataTransfer.files&&e.dataTransfer.files.length) smartHandleDrop(e.dataTransfer.files); });
}

/* ============================== 导出「带数据的工作台」 ==============================
   数据按列存：类别列存「字典 + 编码」，数值列按需用 Int32 / Float32 / Float64，再 gzip + base64 嵌进 HTML。 */
function encodeDataset(ds){
  const parts=[]; let off=0;
  const add=arr=>{ off+=(8-off%8)%8; const o=off; parts.push([o,arr]); off+=arr.byteLength; return o; };
  const meta={n:ds.n,source:ds.source,report:ds.report,cols:{}};
  meta.ym={enc:'i32',off:add(ds.ym instanceof Int32Array?ds.ym:new Int32Array(ds.ym))};
  for(const [k,c] of Object.entries(ds.cols)){
    if(c.kind==='cat'){ const L=c.labels.length, T=L<256?Uint8Array:L<65536?Uint16Array:Int32Array;
      const arr=(c.codes instanceof T)?c.codes:new T(c.codes);
      meta.cols[k]={kind:'cat',header:c.header,labels:c.labels,enc:T.name,off:add(arr)}; continue; }
    const v=c.vals; let isInt=true, isF32=true;
    for(let i=0;i<v.length&&(isInt||isF32);i++){ const x=v[i]; if(x!==x) continue; if(isInt&&!(Number.isInteger(x)&&x>-2147483648&&x<=2147483647)) isInt=false; if(isF32&&Math.fround(x)!==x) isF32=false; }
    let arr, enc;
    if(isInt){ arr=new Int32Array(v.length); for(let i=0;i<v.length;i++){ const x=v[i]; arr[i]=x===x?x:-2147483648; } enc='i32n'; }
    else if(isF32){ arr=new Float32Array(v); enc='f32'; } else { arr=(v instanceof Float64Array)?v:new Float64Array(v); enc='f64'; }
    meta.cols[k]={kind:'num',header:c.header,enc,off:add(arr)};
  }
  for(const [k,c]of Object.entries(ds.cols))if(c.raw)meta.cols[k].raw={labels:c.raw.labels,off:add(c.raw.codes instanceof Int32Array?c.raw.codes:new Int32Array(c.raw.codes))};
  const bytes=new Uint8Array(off); for(const [o,arr] of parts) bytes.set(new Uint8Array(arr.buffer,arr.byteOffset,arr.byteLength),o);
  return {meta,bytes};
}
async function decodeEmbedded(){
  const el=document.getElementById('gfk-embedded-data'); if(!el||!EMB) throw new Error('没有附带数据');
  const bin=atob(el.textContent.trim()), u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
  const buf=await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n=EMB.n, T={i32:Int32Array,i32n:Int32Array,f32:Float32Array,f64:Float64Array,Uint8Array,Uint16Array,Int32Array};
  const view=(enc,off)=>new T[enc](buf,off,n);
  const ds={n,ym:Int32Array.from(view('i32',EMB.ym.off)),cols:{},source:Object.assign({},EMB.source,{embedded:true,exportedAt:EMB.exportedAt}),report:EMB.report};
  for(const [k,c] of Object.entries(EMB.cols)){
    if(c.kind==='cat') ds.cols[k]={kind:'cat',header:c.header,labels:c.labels,codes:Int32Array.from(view(c.enc,c.off))};
    else{ const v=view(c.enc,c.off), out=new Float64Array(n); if(c.enc==='i32n'){ for(let i=0;i<n;i++) out[i]=v[i]===-2147483648?NaN:v[i]; } else out.set(v); ds.cols[k]={kind:'num',header:c.header,vals:out}; }
  }
  decodeRaw(ds,EMB,view);return ds;
}
function sliceDatasetByMarkets(ds,allowedMarkets){
  if(!ds||!ds.cols||!ds.cols.COUNTRY||!Array.isArray(allowedMarkets)||!allowedMarkets.length) return ds;
  const MC=ds.cols.COUNTRY, allValid=MC.labels.filter(l=>l&&l!==EMPTY);
  if(allowedMarkets.length>=allValid.length&&allValid.every(m=>allowedMarkets.includes(m))) return ds;
  const allowCodes=new Set(allowedMarkets.map(m=>MC.labels.indexOf(m)).filter(i=>i>=0));
  const keep=[];
  for(let i=0;i<ds.n;i++) if(allowCodes.has(MC.codes[i])) keep.push(i);
  const m=keep.length;
  const out={n:m,ym:new Int32Array(m),cols:{},source:Object.assign({},ds.source,{slicedMarkets:allowedMarkets.slice()}),report:clone(ds.report)};
  for(let k=0;k<m;k++) out.ym[k]=ds.ym[keep[k]];
  for(const [ck,c] of Object.entries(ds.cols)){
    if(c.kind==='cat'){
      const codes=new Int32Array(m);
      for(let k=0;k<m;k++) codes[k]=c.codes[keep[k]];
      out.cols[ck]={kind:'cat',header:c.header,labels:c.labels.slice(),codes};
    }else{
      const vals=new Float64Array(m);
      for(let k=0;k<m;k++) vals[k]=c.vals[keep[k]];
      out.cols[ck]={kind:'num',header:c.header,vals};
    }
    if(c.raw){
      const rcodes=new Int32Array(m);
      for(let k=0;k<m;k++) rcodes[k]=c.raw.codes[keep[k]];
      out.cols[ck].raw={labels:c.raw.labels.slice(),codes:rcodes};
    }
  }
  return out;
}
async function buildDataHtml(targetDs,forcedMkt){
  if(!window.__GFK_SHELL||[...document.scripts].some(s=>s.src)) throw new Error('请在「_单文件」版本里导出（当前打开的是开发版，代码分散在多个文件里）');
  if(!('CompressionStream' in window)) throw new Error('浏览器版本太旧，不支持导出，请用新版 Edge / Chrome');
  const dsToPack=targetDs||DS;
  const {meta,bytes}=encodeDataset(dsToPack);
  const gz=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let b64=''; for(let i=0;i<gz.length;i+=0x8000) b64+=String.fromCharCode.apply(null,gz.subarray(i,i+0x8000)); b64=btoa(b64);
  Object.assign(meta,{v:1,id:Date.now().toString(36),exportedAt:new Date().toISOString(),lib:LIB,reports:REPORTS,rulesets:RULESETS,rulePolicy:RULE_POLICY,hideBuiltin:builtinHidden(),ruleset:RULESET&&RULESET.id,market:forcedMkt||CUR_MKT,state:STATE});
  const safe=t=>String(t).replace(/<\/script/gi,'<\\/script');
  const scripts=[...document.scripts].filter(x=>!['gfk-shell','gfk-embedded-meta','gfk-embedded-data'].includes(x.id))
    .map(x=>`<script${x.type?` type="${x.type}"`:''}>${safe(x.textContent)}<\/script>`).join('\n');
  const shell=window.__GFK_SHELL.replace(/<\/body>\s*<\/html>\s*$/i,'');
  return '<!doctype html>\n'+shell+`\n<script type="application/json" id="gfk-embedded-meta">${safe(JSON.stringify(meta))}<\/script>\n<script type="application/octet-stream" id="gfk-embedded-data">${b64}<\/script>\n${scripts}\n</body></html>`;
}
async function exportWithData(allowedMarkets){
  const mc=mktCol(), mkts=mc?mc.labels.filter(l=>l&&l!==EMPTY):[];
  if(!allowedMarkets&&mkts.length>1&&!isAutoExport()){
    const box=$('#modalBody'), shell=$('#modal .modal-box');
    if(box&&shell){
      shell.classList.remove('xl','cmdk-box','card-sheet','lu-cal-sheet','lu-photo-sheet');
      const cbs=mkts.map(m=>({m,el:h('input',{type:'checkbox',checked:true})}));
      box.replaceChildren(
        h('h2',null,'导出带数据的工作台（可按国家裁剪）'),
        h('p',{class:'note'},'勾选要打包进单文件 HTML 的国家数据：发给单国团队时只勾选对应国家，文件更小且不外泄他国明细。'),
        h('div',{style:'display:flex;gap:12px;flex-wrap:wrap;margin:10px 0 14px'},...cbs.map(x=>h('label',{style:'display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--bd);border-radius:8px;cursor:pointer'},x.el,x.m))),
        h('div',{class:'row-end'},
          h('button',{type:'button',class:'btn',onclick:closeModal},'取消'),
          h('button',{type:'button',class:'btn primary',onclick:()=>{
            const picked=cbs.filter(x=>x.el.checked).map(x=>x.m);
            if(!picked.length){ toast('请至少勾选一个国家'); return; }
            closeModal();
            exportWithData(picked);
          }},'开始打包导出')));
      showModalBox();
      return null;
    }
  }
  const targetDs=allowedMarkets?sliceDatasetByMarkets(DS,allowedMarkets):DS;
  const tag=allowedMarkets&&mkts.length>1&&allowedMarkets.length<mkts.length?'_'+allowedMarkets.slice(0,3).join('-'):'';
  const d=new Date(), ymd=`${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  const fname=`AnyD_含数据${tag}_${ymd}.html`;
  let preHandle=null;
  if(!isAutoExport()&&exportAskSaveOn()&&typeof window.showSaveFilePicker==='function'){
    const fh=await pickSaveHandle(fname);
    if(fh&&fh.cancelled){ toast('已取消导出'); return null; }
    if(fh&&typeof fh.createWritable==='function') preHandle=fh;
  }
  return withOperation('导出带数据的工作台',['打包数据','生成文件'],()=>exportWithDataInner(fname,preHandle,targetDs,allowedMarkets&&allowedMarkets.length===1?allowedMarkets[0]:null));
}
async function exportWithDataInner(fname,preHandle,targetDs,forcedMkt){
  showLoading('打包数据…'); await tick();
  try{
    const dsUsed=targetDs||DS;
    const html=await buildDataHtml(dsUsed,forcedMkt);operationStage(1,'保存带数据工作台…');await tick();
    await exportOut('other',fname,new Blob([html],{type:'text/html'}),'',{handle:preHandle});
    toast(`已导出带数据的工作台，约 ${(html.length/1e6).toFixed(1)} MB（${nf0.format(dsUsed.n)} 行）`);
  }catch(e){ console.error(e); alert('导出失败：'+e.message); }
  finally{ hideLoading(); }
}
/* ===== END 05-data-export.js ===== */
