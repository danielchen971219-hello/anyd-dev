/* src/browser-runtime.js */
/* AnyD HTML（版本见 versioning.js）：浏览器文件系统项目与任务队列。无 Node、无服务端、无模型 API。
   V35：有效期按文件写入时间（本机时钟）计算，不再依赖指令里手写的时间；坏 JSON 也留记录；处理过的指令移到 done/；文件被占用时自动重试。 */
(function(root){
'use strict';
const enc=new TextEncoder(),clone=v=>JSON.parse(JSON.stringify(v));
const stable=v=>root.AnyDVersion.stable(v),hash=v=>root.AnyDVersion.sha256(typeof v==='string'||ArrayBuffer.isView(v)?v:stable(v));
const digestBytes=v=>root.AnyDVersion.digest?root.AnyDVersion.digest(v):Promise.resolve(hash(v));
const now=()=>new Date().toISOString(),fileKey=id=>hash(String(id)),sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* Windows 上杀毒、同步盘会短暂占用文件：这类错误重试几次再报错；权限、找不到文件等直接报错 */
const TRANSIENT=new Set(['NoModificationAllowedError','InvalidStateError','NotReadableError','AbortError','UnknownError','EBUSY','EPERM','EAGAIN']);
async function retry(fn,delays=[150,500,1200]){for(let i=0;;i++){try{return await fn();}catch(e){if(i>=delays.length||!TRANSIENT.has(e.name)&&!TRANSIENT.has(e.code))throw e;await sleep(delays[i]);}}}
class FolderFS{
 constructor(handle){this.root=handle;}
 async parent(rel,create=false){const parts=String(rel).split('/');if(parts.some(p=>!p||p==='.'||p==='..'||/[\\\0]/.test(p)))throw new Error('文件路径不正确');const name=parts.pop();let dir=this.root;for(const p of parts)dir=await dir.getDirectoryHandle(p,{create});return {dir,name};}
 write(rel,value){return retry(()=>this._write(rel,value));}
 async _write(rel,value){const {dir,name}=await this.parent(rel,true),f=await dir.getFileHandle(name,{create:true}),w=await f.createWritable();try{await w.write(typeof value==='string'||value instanceof Blob||ArrayBuffer.isView(value)?value:JSON.stringify(value));await w.close();}catch(e){try{await w.abort();}catch{}throw e;}}
 async file(rel){const {dir,name}=await this.parent(rel);return retry(async()=>(await dir.getFileHandle(name)).getFile());}
 async text(rel){return retry(async()=>(await (await this.file(rel)).text()).replace(/^\uFEFF/,''));}
 async bytes(rel){return retry(async()=>new Uint8Array(await (await this.file(rel)).arrayBuffer()));}
 async json(rel,def=null){for(let i=0;;i++){try{return JSON.parse(await this.text(rel));}catch(e){if(e.name==='NotFoundError'||e.code==='ENOENT')return def;if(e instanceof SyntaxError&&i<4){await new Promise(r=>setTimeout(r,60*(i+1)));continue;}throw e;}}}   // 3.6.0：新建的文件在写完前是空的，读到半截就稍等重读
 async list(rel){let d=this.root;for(const p of rel.split('/'))d=await d.getDirectoryHandle(p,{create:true});const out=[];for await(const [n,h] of d.entries())if(h.kind==='file')out.push(n);return out.sort();}
 async listFilesRecursive(rel='',maxDepth=32){
  let rootDir=this.root;
  const parts=String(rel||'').split('/').filter(Boolean);
  for(const p of parts){
   try{rootDir=await rootDir.getDirectoryHandle(p,{create:false});}
   catch(e){if(e&&(e.name==='NotFoundError'||e.code==='ENOENT'))return [];throw e;}
  }
  const out=[];
  const walk=async(dir,prefix,depth)=>{
   for await(const [n,h] of dir.entries()){
    if(!n||n.startsWith('.')) continue;
    const sub=prefix?prefix+'/'+n:n;
    if(h.kind==='file') out.push(sub);
    else if(h.kind==='directory'&&depth<maxDepth) await walk(h,sub,depth+1);
   }
  };
  await walk(rootDir,'',0);
  return out.sort();
 }
 async remove(rel){const {dir,name}=await this.parent(rel);await dir.removeEntry(name);}
}
async function gzip(bytes){return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());}
async function gunzip(bytes){return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());}
function envelope(payload,id,revision,schema=2){return {format:'anyd-html-project',schema,version:root.AnyDVersion.app,projectId:id,revision,updatedAt:now(),checksum:hash(payload),payload};}
const supportedSchemas=[2,3,4,5];
function validatePolicy(settings){const p=settings.rulePolicy;if(!p)return;if(p.state!=='locked'||!p.ruleset?.id||!Array.isArray(p.ruleset.rules)||p.hash!==hash(p.ruleset))throw new Error('项目分类口径记录不完整或校验失败');if(p.history&&(!Array.isArray(p.history)||p.history.some(h=>!h||!h.ruleset||h.hash!==hash(h.ruleset))||p.history.at(-1)?.hash!==p.hash))throw new Error('项目分类口径的版本记录校验失败');const active=(settings.rulesets||[]).find(r=>r.id===settings.ruleset);if(!active||hash(active)!==p.hash||settings.ruleset!==p.ruleset.id)throw new Error('项目当前规则与已固定口径不一致');}
/* 3.6.0：口径按版本更新。新的口径只有作为当前版本的下一版（版本号 +1，历史里带着当前版本）才接受；替换成无关的口径、或去掉口径，仍然拒绝。 */
function policySuccessor(locked,incoming){if(!incoming)return false;if(stable(incoming)===stable(locked))return true;const lv=locked.version||1;return incoming.version===lv+1&&Array.isArray(incoming.history)&&incoming.history.some(h=>h.hash===locked.hash);}
function samePolicyLine(a,b){return !!a&&!!b&&(a.hash===b.hash||(a.history||[]).some(h=>h.hash===b.hash)||(b.history||[]).some(h=>h.hash===a.hash));}
function validate(p){if(!p||p.format!=='anyd-html-project'||!supportedSchemas.includes(p.schema)||!Number.isInteger(p.revision)||!p.payload?.settings||!p.payload.receipts)throw new Error('不是有效的 AnyD HTML 项目');if(p.checksum!==hash(p.payload))throw new Error('项目完整性校验失败');validatePolicy(p.payload.settings);const d=p.payload.dataset;if(d&&(!/^[a-f0-9]{64}$/.test(d.id)||!d.meta||!Number.isInteger(d.meta.n)))throw new Error('数据引用不正确');return p;}
/* 大块内容（报告图片 data:…、悬停热区 hot）单独存成 AnyD数据/html-assets/<哈希> 文件，写一次就不再重写；
   项目主记录里只留引用 {$asset} / {$assetJson}。这样每一步保存只写几十 KB，而不是每次重写所有报告图片。 */
const ASSETS='AnyD数据/html-assets';
async function quickHash(text){const sub=root.crypto&&root.crypto.subtle;if(sub){const b=await sub.digest('SHA-256',enc.encode(text));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}return hash(text);}
class Project{
 constructor(fs){this.fs=fs;this.file='AnyD数据/html-project.json';this.backup='AnyD数据/html-project.backup.json';this.tail=Promise.resolve();this.current=null;this.guard=async()=>{};this.recovered=false;this._dataCache=null;}
 async init(opt={}){
  let p;try{p=await this.fs.json(this.file);if(p&&!supportedSchemas.includes(p.schema)){const e=new Error('这个文件夹属于其他版本的项目，当前页面暂不支持迁移。请使用对应版本的工作台。原项目未改动。');e.code='UNSUPPORTED_PROJECT';throw e;}if(p){validate(p);await this.loadData(p);}}catch(e){
   if(e.code==='UNSUPPORTED_PROJECT')throw e;
   let b;try{b=validate(await this.fs.json(this.backup));await this.loadData(b);}catch{throw new Error('项目或数据损坏，且没有可用备份。原文件未覆盖：'+e.message);}
   const damaged=await this.fs.text(this.file).catch(()=>null);if(damaged){if(opt.readOnly)this.damagedText=damaged;else await this.fs.write('AnyD数据/html-project.damaged-'+Date.now()+'.json',damaged);}p=b;this.recovered=true;
  }
  // 固定口径的首次提交若在主文件写入前中断，采用已完整写入的确认副本，不能恢复成未确认状态。
  if(p&&!p.payload.settings.rulePolicy){let b;try{b=await this.fs.json(this.backup);}catch{}if(b?.projectId===p.projectId&&b.payload?.settings?.rulePolicy&&b.revision===p.revision+1){validate(b);await this.loadData(b);p=b;this.recovered=true;}}
  this.current=p||envelope({settings:{},dataset:null,receipts:{}},crypto.randomUUID(),0);this.isNew=!p;return this.current;
 }
 async assetIds(){if(!this._assets)this._assets=new Set((await this.fs.list(ASSETS)).map(n=>n.replace(/\.(txt|json)$/,'')));return this._assets;}
 async pack(v){
  const ids=await this.assetIds(),put=async(text,ext)=>{const id=await quickHash(text);if(!ids.has(id+ext)){await this.fs.write(ASSETS+'/'+id+ext,text);ids.add(id+ext);}return id;};
  const walk=async(x,k)=>{if(typeof x==='string')return x.length>8192&&x.startsWith('data:')?{$asset:await put(x,'.txt')}:x;if(!x||typeof x!=='object')return x;if(k==='hot'&&!x.$assetJson)return {$assetJson:await put(JSON.stringify(x),'.json')};if(Array.isArray(x)){const o=[];for(const y of x)o.push(await walk(y));return o;}const o={};for(const [kk,y] of Object.entries(x))o[kk]=await walk(y,kk);return o;};
  return walk(v);
 }
 /* 读出完整设置（把引用换回内容）；给页面恢复和导出备份用 */
 async settings(p=this.current){
  const walk=async x=>{if(!x||typeof x!=='object')return x;if(typeof x.$asset==='string')return this.fs.text(ASSETS+'/'+x.$asset+'.txt');if(typeof x.$assetJson==='string')return JSON.parse(await this.fs.text(ASSETS+'/'+x.$assetJson+'.json'));if(Array.isArray(x))return Promise.all(x.map(y=>walk(y)));const entries=Object.entries(x),vals=await Promise.all(entries.map(([,y])=>walk(y))),o={};for(let i=0;i<entries.length;i++)o[entries[i][0]]=vals[i];return o;};
  return walk(p.payload.settings);
 }
 async loadData(p=this.current){const ref=p.payload.dataset;if(!ref)return null;if(this._dataCache&&this._dataCache.id===ref.id)return {meta:ref.meta,bytes:this._dataCache.bytes};const gz=await this.fs.bytes('AnyD数据/html-datasets/'+ref.id+'.gz'),gzHash=await digestBytes(gz);if(hash(stable(ref.meta)+'|'+gzHash)!==ref.id)throw new Error('原始数据校验失败');const bytes=await gunzip(gz);this._dataCache={id:ref.id,bytes};return {meta:ref.meta,bytes};}
 async persistInitial(){await this.guard();if(this.recovered){if(this.damagedText){await this.fs.write('AnyD数据/html-project.damaged-'+Date.now()+'.json',this.damagedText);this.damagedText=null;}await this.fs.write(this.file,this.current);this.recovered=false;}else if(this.isNew){if(await this.fs.json(this.file))throw new Error('项目被其他页面建立，请重新连接');await this.fs.write(this.file,this.current);this.isNew=false;}}
 commit(snapshot,opt={}){const op=this.tail.then(async()=>{
  await this.guard();const disk=validate(await this.fs.json(this.file));
  /* 上次写入其实已落盘、只是确认那一步出错：认领这份，不当成冲突 */
  if(this.attempt&&disk.checksum===this.attempt.checksum&&disk.revision===this.current.revision+1)this.current=disk;
  if(disk.projectId!==this.current.projectId||disk.revision!==this.current.revision||disk.checksum!==this.current.checksum)throw conflict('项目已被其他页面修改，请点「重新载入已保存内容」，未覆盖文件');
  validatePolicy(snapshot.settings);
  const locked=disk.payload.settings.rulePolicy,incoming=snapshot.settings.rulePolicy;
  if(locked&&!policySuccessor(locked,incoming))throw new Error('项目分类口径已固定为当前版本：只能在工作台「口径」里应用新版本，不能替换或解除');
  let dataset=disk.payload.dataset;
  if(snapshot.data){const meta=clone(snapshot.data.meta),gz=await gzip(snapshot.data.bytes),gzHash=await digestBytes(gz),id=hash(stable(meta)+'|'+gzHash);await this.fs.write('AnyD数据/html-datasets/'+id+'.gz',gz);dataset={id,meta};this._dataCache={id,bytes:snapshot.data.bytes};}
  const receipts={...disk.payload.receipts};if(opt.receipt){const r=opt.receipt;receipts[r.key]={hash:r.hash,result:r.result,at:now()};}
  const customBounds=[incoming?.ruleset,...(incoming?.history||[]).map(entry=>entry.ruleset),...(snapshot.settings.rulesets||[])].some(rs=>rs?.rules?.some(rule=>rule.bounds&&Object.keys(rule.bounds).length));
  const raw=snapshot.settings.classificationDrafts||snapshot.data&&Object.values(snapshot.data.meta.cols||{}).some(c=>c.raw);
  const schema=Math.max(disk.schema,customBounds?5:raw?4:incoming?.ruleset?.expressions?3:2);
  const next=envelope({settings:await this.pack(snapshot.settings),dataset,receipts},disk.projectId,disk.revision+1,schema);
  await this.guard();const latest=await this.fs.json(this.file);if(!latest||latest.revision!==disk.revision||latest.checksum!==disk.checksum)throw conflict('保存冲突：另一页面已更新项目');
  await this.fs.write(this.backup,incoming&&!locked?next:disk);
  this.attempt=next;await this.fs.write(this.file,next);const check=validate(await this.fs.json(this.file));if(check.checksum!==next.checksum)throw new Error('项目写入后校验失败');this.current=next;this.attempt=null;return next;
 });this.tail=op.catch(()=>{});return op;}
 async bundle(){await this.tail;const data=await this.loadData(),c=this.current,full=envelope({...c.payload,settings:await this.settings()},c.projectId,c.revision,c.schema);return gzip(enc.encode(JSON.stringify({format:'anyd-html-backup',schema:1,project:full,data:data?{meta:data.meta,base64:toBase64(data.bytes)}:null})));}
 async importBundle(bytes){const b=JSON.parse(new TextDecoder().decode(await gunzip(bytes)));if(b.format!=='anyd-html-backup'||b.schema!==1)throw new Error('不是 HTML 项目备份');validate(b.project);const settings=clone(b.project.payload.settings),locked=this.current.payload.settings.rulePolicy;
  if(locked){if(!samePolicyLine(settings.rulePolicy,locked))throw new Error('备份口径与当前项目不同；请在新的工作文件夹导入');settings.rulePolicy=clone(locked);settings.rulesets=[clone(locked.ruleset)];settings.ruleset=locked.ruleset.id;}   // 同一项目较早版本口径的备份：恢复内容，口径保持当前版本
  const data=b.data?{meta:b.data.meta,bytes:fromBase64(b.data.base64)}:null;return this.commit({settings,data});}
}
function conflict(m){const e=new Error(m);e.code='CONFLICT';return e;}
function toBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);}
function fromBase64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
class WriterLease{
 /* browser：同一个浏览器（同一用户配置）的固定编号。关闭标签页时来不及写「已断开」，
    但同一浏览器里只要拿到了项目锁，就说明原来的标签页已经关了，可以直接接管；
    别的浏览器 / 别的电脑写的记录，20 秒没更新（正常每 5 秒更新一次）也视为已关闭。 */
 constructor(fs,projectId,token,browser){this.fs=fs;this.id=projectId;this.token=token;this.browser=browser||null;this.releaseLock=null;this.held=false;this.tookOver=false;this.file='AnyD联动/html_writer.json';}
 async acquire(){
  if(!navigator.locks)throw new Error('此浏览器缺少项目锁功能，请用新版 Edge / Chrome');
  await new Promise((resolve,reject)=>{navigator.locks.request('anyd-html-'+this.id,{ifAvailable:true},async lock=>{if(!lock){reject(new Error('这个项目正在本浏览器的另一个标签页中使用，请先关闭那个标签页'));return;}await new Promise(done=>{this.releaseLock=done;resolve();});}).catch(reject);});
  try{const old=await this.fs.json(this.file);if(old&&old.token!==this.token&&old.status!=='released'){
    const age=Date.now()-Date.parse(old.at),same=!!(this.browser&&old.browser===this.browser);
    if(!same&&age<20000)throw new Error('这个项目正在另一个浏览器或另一台电脑上使用，请先在那边断开连接；如果那边已经关闭，约 20 秒后再试');
    this.tookOver=true;
   }
   await this.fs.write(this.file,{projectId:this.id,token:this.token,browser:this.browser,at:now(),status:'active'});await this.check();this.held=true;
  }catch(e){this.releaseLock?.();this.releaseLock=null;throw e;}
 }
 async check(){const o=await this.fs.json(this.file);if(!o||o.token!==this.token||o.projectId!==this.id)throw new Error('项目写入权已改变，已停止执行，请重新连接');}
 async pulse(){await this.check();await this.fs.write(this.file,{projectId:this.id,token:this.token,browser:this.browser,at:now(),status:'active'});}
 async release(){if(this.held){try{await this.check();await this.fs.write(this.file,{projectId:this.id,token:this.token,browser:this.browser,at:now(),status:'released'});}catch{}}this.held=false;this.releaseLock?.();this.releaseLock=null;}
}
/* 执行回执只为「不重跑」：去掉整张表 / 型号榜，避免项目记录越存越大 */
const slim=r=>{if(!r||typeof r!=='object')return r;const o={...r};delete o.table;delete o.models;delete o.library;if(Array.isArray(o.sections))o.sections=o.sections.map(({table,models,...x})=>x);return o;};
const terminal=new Set(['succeeded','failed','cancelled','expired','stale']);
const CMD='AnyD联动/html-commands',TTL_MIN=30,LIST_MAX=50;
/* 给智小能看的精简结果：只留结论用得到的字段，去掉整张表和型号榜（完整结果仍在 results/<id>.json） */
const BRIEF_KEYS=['draftId','base','summary','sourceAudit','version','ruleHash','results','inputs','trace','ok','message','errors','title','name','analysisId','reportId','sourceToken','hasSummary','files','folder','period','analyses','skipped','periodNote','modules','focus','scope','customize','kpis','facts','notes','png'];
function briefOf(r){if(!r||typeof r!=='object')return undefined;const o={};for(const k of BRIEF_KEYS){const v=r[k];if(v==null||Array.isArray(v)&&!v.length||k==='ok'&&v===true)continue;o[k]=k==='sourceAudit'?{...v,diffs:(v.diffs||[]).slice(0,10),fullDiffsInResult:true}:v;}if(Array.isArray(r.sections))o.sections=r.sections.map(x=>({index:x.index,chapter:x.chapter||undefined,title:x.title,period:x.period,facts:x.facts,hasText:x.hasText}));return o;}
const avgMs=t=>{const a=t.stepMs||[];return a.length?a.reduce((x,y)=>x+y,0)/a.length:null;};
const etaOf=t=>{const m=avgMs(t),left=t.steps.length-t.completed;return m==null||!left?null:Math.round(m*left/1000);};
const stepView=s=>({id:s.id,label:s.command.label||s.command.name||s.command.title||s.command.action,status:s.status,action:s.command.action||'setView',message:s.message});
class Queue{
 constructor(project,{execute,preflight,onChange=()=>{},onSaved=()=>{},onFault=()=>{}}){this.project=project;this.fs=project.fs;this.execute=execute;this.preflight=preflight;this.onChange=onChange;this.onSaved=onSaved;this.onFault=onFault;this.tasks=new Map();this.briefDone=new Set();this.running=false;this.ready=false;this.blocked=false;this.stopped=false;this.submitTail=Promise.resolve();this.ioTail=Promise.resolve();this.scanning=false;this.observed=new Map();this.badSeen=new Map();this.rejected=[];this.lastScanAt=null;this.pendingCommit=null;}
 async init(){const names=(await this.fs.list('AnyD联动/html-tasks')).filter(n=>/^[a-f0-9]{64}\.json$/.test(n));const loaded=await Promise.all(names.map(async n=>[n,await this.fs.json('AnyD联动/html-tasks/'+n)]));for(const [n,t] of loaded){if(!t?.id||!t.steps)throw new Error('任务记录不完整，已停止执行：'+n);if(terminal.has(t.status))this.briefDone.add(t.id);if(t.projectId!==this.project.current.projectId)continue;let lost=false;for(const step of t.steps){if(step.status==='succeeded'){const receipt=this.project.current.payload.receipts[fileKey(t.id+'\0'+step.id)];if(!receipt){step.status='pending';delete step.result;lost=true;}else if(receipt.hash!==hash(step.command))throw new Error('任务步骤与执行回执不匹配：'+t.id);}}if(lost||['running','queued'].includes(t.status)){t.status='interrupted';t.message=lost?'项目恢复到上一份备份；缺少回执的步骤需要继续，其余不会重跑。':'页面曾中断，继续前会核对已提交步骤。';}t.completed=t.steps.filter(s=>s.status==='succeeded').length;this.tasks.set(t.id,t);}
  try{const old=await this.fs.json('AnyD联动/anyd_tasks.json');if(Array.isArray(old?.rejected))this.rejected=old.rejected.slice(0,20);if(old?.lastFinished)this.lastFinished=old.lastFinished;}catch{}
  await this.publish();}
 /* 页面里看的完整列表（含每步结果） */
 list(){return [...this.tasks.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(t=>({...t,steps:t.steps.map(s=>({...stepView(s),result:s.result}))}));}
 /* 给智小能看的 anyd_tasks.json：最近 50 条、步骤只有状态；每步结果在 results/ 里 */
 shown(t){return terminal.has(t.status)&&!this.briefDone.has(t.id)?'running':t.status;}   /* 3.6.0：结果文件写完前，状态一律显示执行中（不论从哪条路径结束） */
 summary(){return [...this.tasks.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,LIST_MAX).map(t=>({id:t.id,label:t.label,status:this.shown(t),completed:t.completed,total:t.steps.length,progress:t.progress||undefined,etaSeconds:t.status==='running'?etaOf(t)??undefined:undefined,brief:terminal.has(t.status)&&this.briefDone.has(t.id)?'AnyD联动/results/'+fileKey(t.id)+'.brief.json':undefined,message:t.message||undefined,note:t.note||undefined,file:t.file||undefined,createdAt:t.createdAt,expiresAt:t.expiresAt,updatedAt:t.updatedAt,steps:t.steps.map(stepView)}));}
 stats(){const all=[...this.tasks.values()],run=all.find(t=>t.status==='running');return {queued:all.filter(t=>t.status==='queued').length,running:run?.id||null,etaSeconds:run?etaOf(run):null,lastScanAt:this.lastScanAt,rejected:this.rejected.length,lastRejected:this.rejected[0]||null,blocked:this.blocked,canRetry:this.blocked};}
 async publish(){const info={version:root.AnyDVersion.app,runtime:'html',projectId:this.project.current.projectId,updatedAt:now(),...this.stats(),lastFinished:this.lastFinished||undefined,tasks:this.summary(),rejected:this.rejected};
  const all=[...this.tasks.values()].sort((a,b)=>(b.updatedAt||b.createdAt).localeCompare(a.updatedAt||a.createdAt)),t=all.find(x=>x.status==='running')||all.find(x=>x.status==='queued')||all[0];
  const status={version:info.version,runtime:'html',projectId:info.projectId,updatedAt:info.updatedAt,queued:info.queued,running:info.running,blocked:info.blocked,
   task:t?{id:t.id,label:t.label,status:this.shown(t),completed:t.completed,total:t.steps.length,progress:t.progress||undefined,progressAt:t.lastResponseAt||t.updatedAt,etaSeconds:t.status==='running'?etaOf(t):undefined,message:t.message||undefined,brief:terminal.has(t.status)&&this.briefDone.has(t.id)?'AnyD联动/results/'+fileKey(t.id)+'.brief.json':undefined}:null,
   lastFinished:this.lastFinished?{id:this.lastFinished.id,status:this.lastFinished.status,brief:'AnyD联动/results/'+fileKey(this.lastFinished.id)+'.brief.json'}:undefined,
   lastRejected:this.rejected[0]||undefined,hint:'如果智小能对话中断或没有回复，请输入「继续」；只查询状态请输入「查看进度」。工作台任务状态与对话状态分开判断，已成功的步骤不重跑。'};
  const op=this.ioTail.then(async()=>{await this.fs.write('AnyD联动/anyd_tasks.json',info);await this.fs.write('AnyD联动/anyd_status.json',status);});this.ioTail=op.catch(()=>{});await op;this.onChange(this.list());}
 async save(t,quiet){t.updatedAt=now();const value=clone(t);const op=this.ioTail.then(()=>this.fs.write('AnyD联动/html-tasks/'+fileKey(t.id)+'.json',value));this.ioTail=op.catch(()=>{});await op;if(!quiet)await this.publish();}
 async result(id,r){await this.fs.write('AnyD联动/results/'+fileKey(id)+'.json',r);await this.fs.write('AnyD联动/anyd_result.json',r);}
 submit(c,meta){const op=this.submitTail.then(()=>this._submit(c,meta));this.submitTail=op.catch(()=>{});return op;}
 /* meta.receivedAt：文件写入时间（本机时钟）。有效期从这里算，指令里的 createdAt 只做参考，时区写错也不影响 */
 async _submit(c,meta={}){
  if(!c||typeof c.id!=='string'||!c.id.trim()||c.id.length>160)throw new Error('任务必须有非空 id，最长 160 字符');const h=hash(c),existing=this.tasks.get(c.id);if(existing){if(existing.hash!==h)throw new Error('此 id 已用于其他内容，不能修改后重发；要改需求请换新 id 和新文件名');return existing;}
  if(['resumeTask','cancelTask','listTasks','taskStatus','retrySave'].includes(c.action)){let r;if(c.action==='resumeTask')r=await this.resume(c.taskId);else if(c.action==='cancelTask')r=await this.cancel(c.taskId);else if(c.action==='retrySave')r=await this.retry();else if(c.action==='taskStatus'){r=this.tasks.get(c.taskId);if(!r)throw new Error('找不到该任务');}else r=this.summary();const out={id:c.id,action:c.action,ok:true,result:r,at:now()};await this.result(c.id,out);return out;}
  const defs=c.action==='batch'?c.steps:[c];if(!Array.isArray(defs)||!defs.length||defs.length>64)throw new Error('每批须为 1–64 步');const ids=new Set();const steps=defs.map((s,i)=>{if(!s||typeof s!=='object')throw new Error(`第 ${i+1} 步不是对象`);const id=c.action==='batch'?s.id:'main';if(typeof id!=='string'||!id||ids.has(id))throw new Error(`第 ${i+1} 步须有唯一 id`);if(['batch','resumeTask','cancelTask','listTasks','taskStatus','retrySave'].includes(s.action))throw new Error('不能嵌套批量 / 管理指令');ids.add(id);return {id,status:'pending',command:{...s,id:c.id+':'+id}};});
  const received=Number.isFinite(meta.receivedAt)?meta.receivedAt:Date.now();let ttl=Number(c.ttlMinutes),note='';
  if(!(ttl>0))ttl=TTL_MIN;ttl=Math.min(ttl,1440);let expires=received+ttl*60000;
  if(c.expiresAt!=null&&c.ttlMinutes==null){const e=Date.parse(c.expiresAt);if(Number.isFinite(e)&&e>received&&e<=received+864e5)expires=e;else note=`expiresAt「${c.expiresAt}」早于文件写入时间或超过 24 小时（常见原因：时区写错），已改按 ${TTL_MIN} 分钟计算`;}
  const t={id:c.id,label:c.label||c.title||c.name||c.id,projectId:this.project.current.projectId,hash:h,file:meta.file||undefined,createdAt:new Date(received).toISOString(),aiCreatedAt:c.createdAt||undefined,expiresAt:new Date(expires).toISOString(),note:note||undefined,dataSig:c.dataSig||null,status:Date.now()>expires?'expired':'queued',completed:0,steps,cancelRequested:false};this.tasks.set(t.id,t);await this.save(t);if(t.status==='expired')await this.finish(t);else this.pump();return t;
 }
 async finish(t){delete t.currentStep;t.progress='';this.briefDone.delete(t.id);await this.save(t,true);   /* 3.6.0：先写完整结果和精简结果，状态文件才显示结束并给出结果路径 */const single=t.steps.length===1?t.steps[0].result:null;const r={...(single||{}),id:t.id,action:t.steps.length===1?t.steps[0].command.action:'batch',ok:t.status==='succeeded',status:t.status,completed:t.completed,total:t.steps.length,message:t.message||(t.status==='succeeded'?'任务已完成':t.status==='expired'?`指令已过期，未执行（文件写入于 ${t.createdAt}，有效到 ${t.expiresAt}）`:t.status==='cancelled'?'已停止后续步骤':'任务未完成'),steps:t.steps.map(s=>({id:s.id,status:s.status,result:s.result,message:s.message})),dataSig:single?.dataSig||t.dataSig,at:now()};await this.result(t.id,r);
  const started=Date.parse(t.startedAt||t.createdAt),rep=t.steps.map(s=>s.result).filter(x=>x&&x.sourceToken).pop();
  const brief={id:t.id,label:t.label,status:t.status,ok:r.ok,message:r.message,completed:t.completed,total:t.steps.length,seconds:Number.isFinite(started)?Math.round((Date.now()-started)/1000):undefined,
   steps:t.steps.map(s=>({id:s.id,action:s.command.action||'setView',status:s.status,...(briefOf(s.result)||{}),message:s.message||s.result?.message||undefined})),
   next:rep?'写解读时只引用各节 facts / kpis；补解读用同一 title、同一设置，带 sourceToken 和 texts / summary 再提交 buildReport':undefined,full:'AnyD联动/results/'+fileKey(t.id)+'.json',at:now()};
  await this.fs.write('AnyD联动/results/'+fileKey(t.id)+'.brief.json',brief);this.briefDone.add(t.id);
  this.lastFinished=brief;await this.publish();   /* 最近结束的任务连同精简结果写进 anyd_tasks.json，读一次就够 */
  return r;}
 async resume(id){const t=this.tasks.get(id);if(!t)throw new Error('找不到任务');if(['running','queued','succeeded'].includes(t.status))return {id,status:t.status};if(this.blocked)throw new Error('保存异常，请先在工作文件夹菜单点「重新保存」，或在故障处理中重新载入已保存内容');t.status='queued';t.cancelRequested=false;t.started=true;delete t.message;for(const s of t.steps)if(s.status!=='succeeded'){s.status='pending';delete s.message;}await this.save(t);this.pump();return {id,status:'queued'};}
 async cancel(id){const t=this.tasks.get(id);if(!t)throw new Error('找不到任务');if(terminal.has(t.status))return {id,status:t.status};t.cancelRequested=true;if(t.status!=='running'){t.status='cancelled';await this.finish(t);}else await this.save(t);return {id,status:t.status,message:'当前一步先保存，后续步骤停止'};}
 /* 保存失败后重试：先补存「已执行、未保存」的那一步（带回执，不会重跑），再继续排队任务 */
 async retry(){
  const pc=this.pendingCommit;
  if(pc){const {t,s,output,rk,h}=pc;const p=await this.project.commit(output.snapshot,{receipt:{key:rk,hash:h,result:slim(output.result)}});this.onSaved(p,output.snapshot);this.pendingCommit=null;s.result=output.result;s.status='succeeded';delete s.message;t.completed=t.steps.filter(x=>x.status==='succeeded').length;delete t.message;t.status=t.steps.every(x=>x.status==='succeeded')?'succeeded':'queued';t.started=true;await this.save(t);if(t.status==='succeeded')await this.finish(t);}
  for(const t of this.tasks.values())if(t.status==='running'){t.status='queued';t.started=true;await this.save(t);}
  this.blocked=false;this.pump();return {ok:true,blocked:false};
 }
 start(){this.ready=true;this.pump();}
 async pump(){if(this.running||!this.ready||this.blocked||this.stopped)return;this.running=true;
  try{for(;;){const t=[...this.tasks.values()].find(x=>x.status==='queued');if(!t||this.stopped)break;if(!t.started&&Date.now()>Date.parse(t.expiresAt)){t.status='expired';await this.finish(t);continue;}
   t.status='running';t.started=true;t.startedAt=t.startedAt||now();await this.save(t);
   try{const rest=t.steps.filter(s=>s.status!=='succeeded'&&!this.project.current.payload.receipts[fileKey(t.id+'\0'+s.id)]);if(rest.length&&this.preflight){t.preflight=await this.preflight(rest.map(s=>s.command),t);if(!t.preflight.ok)throw new Error(t.preflight.errors.join('；'));if(t.dataSig&&t.preflight.dataSig&&t.dataSig!==t.preflight.dataSig)throw new Error('数据或分类口径已变化，请核对后新建任务');if(!t.dataSig)t.dataSig=t.preflight.dataSig;}}
   catch(e){t.status='failed';t.message='预检查未通过：'+e.message;await this.finish(t);continue;}
   for(const s of t.steps){if(s.status==='succeeded')continue;if(t.cancelRequested||this.stopped){t.status=this.stopped?'interrupted':'cancelled';break;}
    const rk=fileKey(t.id+'\0'+s.id),h=hash(s.command),receipt=this.project.current.payload.receipts[rk];
    if(receipt){if(receipt.hash!==h||receipt.result.ok===false){t.status='failed';s.status='failed';t.message='已提交步骤的内容或结果不匹配，禁止重跑';break;}s.result=receipt.result;s.status='succeeded';t.completed=t.steps.filter(x=>x.status==='succeeded').length;await this.save(t);continue;}
    s.status='running';t.currentStep=s.id;t.progress=s.command.label||s.command.title||s.command.name||s.command.action;t.lastResponseAt=now();await this.save(t);const st=Date.now();
    let output;try{await this.project.guard();output=await this.execute(s.command,t);if(output.result.ok===false)throw new Error((output.result.errors||[]).join('；')||'执行失败');
      await this.progress('保存项目与执行回执…');
      const p=await this.project.commit(output.snapshot,{receipt:{key:rk,hash:h,result:slim(output.result)}});this.onSaved(p,output.snapshot);
    }catch(e){
     if(output&&output.result.ok!==false){/* 这一步已执行、只是没存上：记下待补存，点「重试保存」时连回执一起存，不会重跑 */
      this.pendingCommit={t,s,output,rk,h};s.status='failed';s.message='已执行，保存失败：'+e.message;t.status='interrupted';t.message='保存失败，等待重试：'+e.message;this.blocked=true;await this.save(t).catch(()=>{});this.onFault(e);return;}
     s.status='failed';s.message=e.message;t.status='failed';t.message=e.message;break;}
    s.result=output.result;s.status='succeeded';t.completed=t.steps.filter(x=>x.status==='succeeded').length;t.stepMs=[...(t.stepMs||[]),Date.now()-st].slice(-20);await this.save(t);
   }
   if(t.status==='running')t.status=t.cancelRequested?'cancelled':'succeeded';await this.finish(t);if(this.blocked)break;
  }}catch(e){this.blocked=true;this.onFault(e);}finally{this.running=false;this.onChange(this.list());}}
 async progress(message){const t=[...this.tasks.values()].find(x=>x.status==='running');if(t){t.progress=String(message).slice(0,300);t.lastResponseAt=now();await this.save(t);}}
 /* 拒收：原因写进 rejected/<原文件名>，同时记在 anyd_tasks.json 的 rejected 里；原指令移出队列 */
 async reject(n,text,error,id){const rec={file:n,id:id||undefined,ok:false,error,pageTime:now()};this.rejected=[rec,...this.rejected.filter(r=>r.file!==n)].slice(0,20);await this.fs.write('AnyD联动/rejected/'+n,{...rec,command:text.slice(0,20000)});await this.publish();await this.archive(n,text);}
 /* 处理过的指令移到 html-commands/done/，队列里只留没处理的；移动失败也不会重复处理（按内容记住） */
 async archive(n,text){const path=CMD+'/'+n;this.observed.set(path,text);try{await this.fs.write(CMD+'/done/'+n,text);if(await this.fs.text(path)===text){await this.fs.remove(path);this.observed.delete(path);}}catch{}}
 async scan(){if(this.scanning||this.stopped)return;this.scanning=true;try{
  this.lastScanAt=now();const names=await this.fs.list(CMD);
  for(const n of names){if(!n.endsWith('.json'))continue;const path=CMD+'/'+n;let text,file;try{file=await this.fs.file(path);text=(await file.text()).replace(/^﻿/,'');}catch{continue;}
   if(this.observed.get(path)===text)continue;
   let c;try{c=JSON.parse(text);if(!c||typeof c!=='object'||Array.isArray(c))throw new Error('内容应是一个 JSON 对象 {…}');}
   catch(e){/* 可能还没写完：连续两次读到同样的坏内容才拒收 */if(this.badSeen.get(path)!==text){this.badSeen.set(path,text);continue;}this.badSeen.delete(path);
    const enc=/\u0000|�/.test(text)?'；文件可能不是 UTF-8 编码，请用 UTF-8 保存':'';await this.reject(n,text,'JSON 格式不正确：'+e.message+enc);continue;}
   this.badSeen.delete(path);
   try{await this.submit(c,{receivedAt:file.lastModified,file:n});}catch(e){await this.reject(n,text,e.message,c.id);continue;}
   await this.archive(n,text);
  }
  for(const p of this.badSeen.keys())if(!names.includes(p.slice(CMD.length+1)))this.badSeen.delete(p);
 }finally{this.scanning=false;}}
}
const api={FolderFS,Project,Queue,WriterLease,hash,fileKey,stable,gzip,gunzip,toBase64,fromBase64,validate};root.AnyDBrowserRuntime=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
