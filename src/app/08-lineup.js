/* ===== BEGIN 08-lineup.js ===== */
/* AnyD 应用模块 · 08-lineup.js — 产品阵容二维对阵图、同平台合系列、参数 PK 与全屏演示 */

const LU_BRAND_COLORS = {
  haier:'#015AAA', candy:'#0284C7', hoover:'#0369A1',
  beko:'#0072CE', blomberg:'#1D4ED8', grundig:'#334155', indesit:'#2563EB', hotpoint:'#C2410C', whirlpool:'#D97706',
  hisense:'#00897B', gorenje:'#0F766E', fridgemaster:'#0D9488',
  bosch:'#B91C1C', siemens:'#0F4C81', neff:'#7C3AED', bsh:'#B91C1C',
  lg:'#A50034', samsung:'#1428A0', liebherr:'#92400E', miele:'#991B1B',
  electrolux:'#1E3A8A', aeg:'#374151', zanussi:'#CA8A04',
};
const LU_FALLBACK_COLORS = ['#015AAA','#0F766E','#B45309','#6D28D9','#BE123C','#1D4ED8','#334155'];
function luBrandColor(brand){
  const k=String(brand||'').trim().toLowerCase();
  if(LU_BRAND_COLORS[k]) return LU_BRAND_COLORS[k];
  let h0=0; for(let i=0;i<k.length;i++) h0=(h0*31+k.charCodeAt(i))>>>0;
  return LU_FALLBACK_COLORS[h0%LU_FALLBACK_COLORS.length];
}

let LINEUPS=[], LINEUP_ACTIVE='', LINEUP_VIEW='matrix', LINEUP_PRESENT=false;
let LINEUP_PK_REF='', LINEUP_PK_DIFF=false, LINEUP_PK_METRIC='u', LINEUP_SPOTLIGHT='';
let LINEUP_LENS_OPEN=false;
const LINEUP_LENSES=new Set();
const LINEUP_PK_HIDDEN=new Set();
let LINEUP_PK_ORDER=[], LINEUP_PK_SCROLL_X=0, LINEUP_MX_SCROLL_X=0;
let LINEUP_PK_CHART=null, LINEUP_PK_RO=null;
let LINEUP_MX_RO=null, LINEUP_MX_SYNC_XBAR=null;
let LINEUP_STALE_BANNER=null;
const LINEUP_SEL=new Set();
function syncLineupXBar(){ if(typeof LINEUP_MX_SYNC_XBAR==='function') LINEUP_MX_SYNC_XBAR(); }
function disposeLineupMatrixObservers(){
  if(LINEUP_MX_RO){ try{ LINEUP_MX_RO.disconnect(); }catch{} LINEUP_MX_RO=null; }
  LINEUP_MX_SYNC_XBAR=null;
}
const LU_INFO_CACHE={sig:'',map:new Map()};
const LU_UNDO=[], LU_REDO=[];
const LU_PHOTO_IDB_KEY='anyd_model_photos_v1';
const LU_PHOTO_ASSET_PREFIX='anyd_photo_v2:';
const LU_PHOTO_DIR_KEY='anyd_photo_dir_v1';
const LU_PHOTO_FOLDER='AnyD数据/产品图库';
const LU_PHOTO_URL_CACHE=new Map();
const LU_PHOTO_URL_CAP=16;
let MODEL_PHOTOS={};
let MODEL_PHOTOS_LOADED=false;
let LU_PHOTO_TRIM_WHITE=false;
let PHOTO_DIR_HANDLE=null;
let PHOTO_FS=null;
let PHOTO_DIR_NAME='';
let PHOTO_DIR_NEEDS_PERM=false;

async function luSavePhotoDirHandle(dir){
  try{
    if(typeof window!=='undefined'&&window.__ANYD_DESKTOP__?.saveDirHandle) await window.__ANYD_DESKTOP__.saveDirHandle(LU_PHOTO_DIR_KEY,dir);
    else if(typeof indexedDB!=='undefined'&&typeof idb!=='undefined') await idb.set(LU_PHOTO_DIR_KEY,dir);
  }catch{}
}
async function luLoadPhotoDirHandle(){
  try{
    if(typeof window!=='undefined'&&window.__ANYD_DESKTOP__?.loadDirHandle) return await window.__ANYD_DESKTOP__.loadDirHandle(LU_PHOTO_DIR_KEY);
    if(typeof indexedDB!=='undefined'&&typeof idb!=='undefined') return await idb.get(LU_PHOTO_DIR_KEY);
  }catch{}
  return null;
}
async function luClearPhotoDirHandle(){
  try{
    if(typeof window!=='undefined'&&window.__ANYD_DESKTOP__?.saveDirHandle) await window.__ANYD_DESKTOP__.saveDirHandle(LU_PHOTO_DIR_KEY,null);
    else if(typeof indexedDB!=='undefined'&&typeof idb!=='undefined') await idb.del(LU_PHOTO_DIR_KEY);
  }catch{}
}
function luAttachPhotoDirHandle(dir){
  PHOTO_DIR_HANDLE=dir||null;
  PHOTO_DIR_NAME=dir&&dir.name?String(dir.name):'';
  PHOTO_FS=(dir&&typeof AnyDBrowserRuntime!=='undefined'&&AnyDBrowserRuntime.FolderFS)?new AnyDBrowserRuntime.FolderFS(dir):null;
  PHOTO_DIR_NEEDS_PERM=false;
  return !!PHOTO_FS;
}
async function luRestorePhotoDirSilent(){
  const dir=await luLoadPhotoDirHandle();
  if(!dir) return false;
  let perm='granted';
  try{ if(typeof dir.queryPermission==='function') perm=await dir.queryPermission({mode:'read'}); }catch{ perm='prompt'; }
  if(perm==='granted') return luAttachPhotoDirHandle(dir);
  PHOTO_DIR_HANDLE=dir;
  PHOTO_DIR_NAME=dir.name?String(dir.name):'本地图库';
  PHOTO_FS=null;
  PHOTO_DIR_NEEDS_PERM=true;
  return false;
}
async function luMountPhotoFolder(reuseSaved){
  let dir=null;
  if(reuseSaved&&PHOTO_DIR_HANDLE){
    const perm=typeof PHOTO_DIR_HANDLE.requestPermission==='function'
      ?await PHOTO_DIR_HANDLE.requestPermission({mode:'read'})
      :'granted';
    if(perm!=='granted') throw new Error('未获得该图库文件夹的读取授权');
    dir=PHOTO_DIR_HANDLE;
  }else{
    if(typeof window==='undefined'||typeof window.showDirectoryPicker!=='function'){
      throw new Error('当前浏览器不支持挂载本地文件夹，请使用拖入或「选择图片文件夹」');
    }
    dir=await window.showDirectoryPicker({id:'anyd-photo-library',mode:'read'});
    await luSavePhotoDirHandle(dir);
  }
  luAttachPhotoDirHandle(dir);
  const res=await luSyncPhotosFromFolder({fs:PHOTO_FS,folder:'',sourceRoot:'photoDir',overwrite:false,silent:true});
  return Object.assign({name:PHOTO_DIR_NAME},res);
}
async function luUnmountPhotoFolder(){
  PHOTO_DIR_HANDLE=null;
  PHOTO_FS=null;
  PHOTO_DIR_NAME='';
  PHOTO_DIR_NEEDS_PERM=false;
  await luClearPhotoDirHandle();
}
function luAllocPhotoViewSlot(views,desiredId,desiredLabel,filePath,sourceRoot){
  const rootTag=String(sourceRoot||'');
  const fp=String(filePath||'');
  if(fp){
    const sameFile=views.find(v=>v.file===fp&&String(v.root||'')===rootTag);
    if(sameFile) return {id:sameFile.id,label:sameFile.label,reused:true};
  }
  const baseId=String(desiredId||'closed');
  if(!views.some(v=>v.id===baseId)) return {id:baseId,label:luPhotoViewLabel(baseId,desiredLabel),reused:false};
  let n=2;
  while(views.some(v=>v.id==='view_'+n)) n++;
  const nextId='view_'+n;
  return {id:nextId,label:luPhotoViewLabel(nextId),reused:false};
}
async function luCollectDroppedFiles(dt){
  if(!dt) return [];
  const items=dt.items?[...dt.items]:[];
  const entries=items.map(it=>typeof it.webkitGetAsEntry==='function'?it.webkitGetAsEntry():null).filter(Boolean);
  if(!entries.length) return dt.files?[...dt.files]:[];
  const out=[];
  const walk=async(ent,depth)=>{
    if(!ent||depth>32) return;
    if(ent.isFile){
      const f=await new Promise(res=>{ try{ ent.file(res,()=>res(null)); }catch{ res(null); } });
      if(f) out.push(f);
    }else if(ent.isDirectory){
      const reader=ent.createReader();
      while(true){
        const batch=await new Promise(res=>{ try{ reader.readEntries(res,()=>res([])); }catch{ res([]); } });
        if(!batch||!batch.length) break;
        for(const child of batch){
          if(!child.name||child.name.startsWith('.')) continue;
          await walk(child,depth+1);
        }
      }
    }
  };
  for(const ent of entries) await walk(ent,0);
  return out;
}

function luPhotoViewPresets(){
  return (typeof AnyDLineup!=='undefined'&&AnyDLineup.PHOTO_VIEW_PRESETS)||[
    {id:'closed',label:'关门正面'},{id:'open',label:'开门内部'},{id:'side',label:'侧面/斜角'},{id:'detail',label:'细节展示'},
  ];
}
function luPhotoViewLabel(viewId,customLabel){
  if(customLabel&&String(customLabel).trim()) return String(customLabel).trim();
  const hit=luPhotoViewPresets().find(p=>p.id===viewId);
  if(hit) return hit.label;
  const m=/^view_(\d+)$/.exec(String(viewId||''));
  if(m) return '视角 '+m[1];
  return String(viewId||'关门正面');
}
function luSortPhotoViews(views){
  const order={closed:0, open:1, side:2, detail:3};
  return (views||[]).slice().sort((a,b)=>{
    const oa=a.id in order?order[a.id]:99, ob=b.id in order?order[b.id]:99;
    return oa!==ob?oa-ob:String(a.id).localeCompare(String(b.id));
  });
}
function luNormPhotoEntry(entry){
  if(!entry||typeof entry!=='object'||entry.aliasOf) return null;
  let views=Array.isArray(entry.views)?entry.views.filter(v=>v&&v.id).map(v=>({
    id:String(v.id),
    label:luPhotoViewLabel(v.id,v.label),
    file:String(v.file||''),
    root:String(v.root||''),
    w:Number(v.w)||0,
    h:Number(v.h)||0,
    updatedAt:v.updatedAt||entry.updatedAt||'',
  })):[];
  const coverId=String(entry.coverViewId||(views[0]&&views[0].id)||'closed');
  if(!views.length&&entry.dataUrl){
    views=[{id:coverId, label:luPhotoViewLabel(coverId), file:'', w:Number(entry.w)||0, h:Number(entry.h)||0, updatedAt:entry.updatedAt||''}];
  }
  return {
    model:String(entry.model||''),
    brand:String(entry.brand||''),
    dataUrl:entry.dataUrl||'',
    coverViewId:coverId,
    w:Number(entry.w)||0,
    h:Number(entry.h)||0,
    views:luSortPhotoViews(views),
    source:entry.source||'manual',
    updatedAt:entry.updatedAt||'',
  };
}
function luResolvePhotoKey(model){
  let k=AnyDLineup.normModelKey(model);
  if(!k) return '';
  for(let hop=0;hop<3;hop++){
    const rec=MODEL_PHOTOS[k];
    if(rec&&rec.aliasOf&&MODEL_PHOTOS[rec.aliasOf]) k=rec.aliasOf;
    else break;
  }
  return k;
}
function luGetModelPhoto(model){
  const k=luResolvePhotoKey(model);
  const hit=k&&MODEL_PHOTOS[k];
  return hit&&!hit.aliasOf&&hit.dataUrl?hit.dataUrl:null;
}
function luGetModelPhotoEntry(model){
  const k=luResolvePhotoKey(model);
  const hit=k&&MODEL_PHOTOS[k];
  return hit&&!hit.aliasOf?luNormPhotoEntry(hit):null;
}
function luGetModelPhotoViews(model){
  const e=luGetModelPhotoEntry(model);
  return e?e.views:[];
}
function luGetModelPhotoCount(model){
  return luGetModelPhotoViews(model).length;
}
function luGetPhotoAliasesOf(targetModel){
  const ck=luResolvePhotoKey(targetModel);
  if(!ck) return [];
  const out=[];
  for(const [k,v] of Object.entries(MODEL_PHOTOS)){
    if(v&&v.aliasOf===ck) out.push({key:k, model:v.model||k, brand:v.brand||''});
  }
  return out.sort((a,b)=>a.model.localeCompare(b.model));
}
async function luBindPhotoAlias(aliasModel,aliasBrand,targetModel,opt){
  opt=opt||{};
  const ak=AnyDLineup.normModelKey(aliasModel);
  const tk=luResolvePhotoKey(targetModel);
  if(!ak||!tk||ak===tk) return false;
  const target=MODEL_PHOTOS[tk];
  if(!target||target.aliasOf||!target.dataUrl) return false;
  MODEL_PHOTOS[ak]={
    aliasOf:tk,
    model:String(aliasModel),
    brand:String(aliasBrand||target.brand||''),
    updatedAt:new Date().toISOString(),
  };
  if(!opt.skipSave) await saveModelPhotos();
  return true;
}
async function luUnbindPhotoAlias(aliasModel,opt){
  opt=opt||{};
  const ak=AnyDLineup.normModelKey(aliasModel);
  if(!ak||!MODEL_PHOTOS[ak]||!MODEL_PHOTOS[ak].aliasOf) return false;
  delete MODEL_PHOTOS[ak];
  if(!opt.skipSave) await saveModelPhotos();
  return true;
}
function luSuggestPhotoSiblings(model,brand,limit){
  const maxN=limit||14;
  if(!DS||!DS.cols||!DS.cols.MODEL) return [];
  const curKey=AnyDLineup.normModelKey(model);
  const curBrand=String(brand||'').trim().toLowerCase();
  const MC=DS.cols.MODEL, BC=DS.cols.BRAND, U=DS.cols.UNITS?DS.cols.UNITS.vals:null;
  const byM=new Map();
  for(let i=0;i<DS.n;i++){
    const m=MC.labels[MC.codes[i]];
    if(!m||m===EMPTY) continue;
    if(typeof isAggModel==='function'&&isAggModel(m)) continue;
    const b=BC?BC.labels[BC.codes[i]]:'';
    if(curBrand&&String(b||'').trim().toLowerCase()!==curBrand) continue;
    const k=AnyDLineup.normModelKey(m);
    if(!k||k===curKey||luGetModelPhoto(m)) continue;
    let rec=byM.get(k);
    if(!rec){ rec={model:m,brand:b||'',key:k,u:0}; byM.set(k,rec); }
    rec.u+=U&&U[i]>0?U[i]:0;
  }
  const commonPrefix=(a,b)=>{ let n=0; const lim=Math.min(a.length,b.length); while(n<lim&&a[n]===b[n]) n++; return n; };
  return [...byM.values()]
    .map(r=>Object.assign(r,{pref:commonPrefix(curKey,r.key)}))
    .sort((a,b)=>((b.pref>=5?1:0)-(a.pref>=5?1:0))||(b.pref-a.pref)||(b.u-a.u))
    .slice(0,maxN);
}
function luPhotoAssetKey(modelKey,viewId){
  return `${LU_PHOTO_ASSET_PREFIX}${modelKey}:${String(viewId||'closed')}`;
}
function luPhotoDiskFilename(model,viewId,ext){
  const stem=luSafePhotoFileStem(model);
  const vid=String(viewId||'closed').replace(/[^a-zA-Z0-9_-]+/g,'_')||'closed';
  return vid==='closed'?`${stem}.${ext}`:`${stem}_${vid}.${ext}`;
}
function luCachePutUrl(cacheKey,url,isObjUrl){
  if(LU_PHOTO_URL_CACHE.has(cacheKey)){
    const prev=LU_PHOTO_URL_CACHE.get(cacheKey);
    if(prev&&prev.isObjUrl&&prev.url!==url&&typeof URL!=='undefined'&&URL.revokeObjectURL){
      try{ URL.revokeObjectURL(prev.url); }catch{}
    }
    LU_PHOTO_URL_CACHE.delete(cacheKey);
  }
  LU_PHOTO_URL_CACHE.set(cacheKey,{url,isObjUrl:!!isObjUrl});
  while(LU_PHOTO_URL_CACHE.size>LU_PHOTO_URL_CAP){
    const oldestKey=LU_PHOTO_URL_CACHE.keys().next().value;
    const oldest=LU_PHOTO_URL_CACHE.get(oldestKey);
    LU_PHOTO_URL_CACHE.delete(oldestKey);
    if(oldest&&oldest.isObjUrl&&typeof URL!=='undefined'&&URL.revokeObjectURL){
      try{ URL.revokeObjectURL(oldest.url); }catch{}
    }
  }
}
function luCacheDrop(cacheKey){
  const prev=LU_PHOTO_URL_CACHE.get(cacheKey);
  if(prev){
    LU_PHOTO_URL_CACHE.delete(cacheKey);
    if(prev.isObjUrl&&typeof URL!=='undefined'&&URL.revokeObjectURL){
      try{ URL.revokeObjectURL(prev.url); }catch{}
    }
  }
}
function luRevokePhotoCache(){
  for(const v of LU_PHOTO_URL_CACHE.values()){
    if(v&&v.isObjUrl&&typeof URL!=='undefined'&&URL.revokeObjectURL){
      try{ URL.revokeObjectURL(v.url); }catch{}
    }
  }
  LU_PHOTO_URL_CACHE.clear();
}
function luDataUrlToBlob(dataUrl){
  const bin=luDataUrlToBytes(dataUrl);
  if(!bin||typeof Blob==='undefined') return null;
  const mime=bin.ext==='png'?'image/png':(bin.ext==='webp'?'image/webp':'image/jpeg');
  return new Blob([bin.bytes],{type:mime});
}
async function luBlobToBytesExt(blob){
  if(!blob) return null;
  const mime=String(blob.type||'image/jpeg').toLowerCase();
  const ext=mime.includes('png')?'png':(mime.includes('webp')?'webp':'jpg');
  if(typeof blob.arrayBuffer==='function'){
    const buf=await blob.arrayBuffer();
    return {ext, bytes:new Uint8Array(buf)};
  }
  if(blob.parts&&blob.parts[0] instanceof Uint8Array) return {ext, bytes:blob.parts[0]};
  return null;
}
async function luPutPhotoAsset(modelKey,viewId,blobOrDataUrl){
  const ak=luPhotoAssetKey(modelKey,viewId);
  luCacheDrop(ak);
  if(typeof indexedDB==='undefined'||typeof idb==='undefined'||!blobOrDataUrl) return;
  try{
    let val=blobOrDataUrl;
    if(typeof val==='string'&&typeof Blob!=='undefined'&&typeof Uint8Array!=='undefined'){
      const b=luDataUrlToBlob(val);
      if(b) val=b;
    }
    await idb.set(ak,val);
  }catch(e){ console.warn('保存高清视角图失败',e); }
}
async function luDelPhotoAsset(modelKey,viewId){
  const ak=luPhotoAssetKey(modelKey,viewId);
  luCacheDrop(ak);
  if(typeof indexedDB==='undefined'||typeof idb==='undefined') return;
  try{ await idb.del(ak); }catch{}
}
async function luGetPhotoViewBlobOrUrl(model,viewId){
  const key=luResolvePhotoKey(model);
  const entry=key&&MODEL_PHOTOS[key]&&!MODEL_PHOTOS[key].aliasOf?luNormPhotoEntry(MODEL_PHOTOS[key]):null;
  const vid=String(viewId||(entry&&entry.coverViewId)||'closed');
  const ak=luPhotoAssetKey(key,vid);
  if(typeof indexedDB!=='undefined'&&typeof idb!=='undefined'){
    try{
      const stored=await idb.get(ak);
      if(stored) return stored;
    }catch{}
  }
  const vMeta=entry&&entry.views.find(v=>v.id===vid);
  if(vMeta&&vMeta.file){
    const useExt=vMeta.root==='photoDir';
    const fs=useExt?PHOTO_FS:(typeof WEB!=='undefined'&&WEB&&WEB.fs?WEB.fs:null);
    const relPath=useExt?vMeta.file:`${LU_PHOTO_FOLDER}/${vMeta.file}`;
    if(fs){
      try{
        const bytes=await fs.bytes(relPath);
        const ext=(vMeta.file.split('.').pop()||'jpg').toLowerCase();
        const mime=ext==='png'?'image/png':(ext==='webp'?'image/webp':'image/jpeg');
        const val=typeof Blob!=='undefined'?new Blob([bytes],{type:mime}):luBytesToDataUrl(bytes,ext==='png'?'png':(ext==='webp'?'webp':'jpg'));
        await luPutPhotoAsset(key,vid,val);
        return val;
      }catch{}
    }
  }
  if(entry&&entry.dataUrl&&vid===entry.coverViewId) return entry.dataUrl;
  return null;
}
async function luGetPhotoViewUrl(model,viewId){
  const key=luResolvePhotoKey(model);
  if(!key) return null;
  const entry=MODEL_PHOTOS[key]&&!MODEL_PHOTOS[key].aliasOf?luNormPhotoEntry(MODEL_PHOTOS[key]):null;
  const vid=String(viewId||(entry&&entry.coverViewId)||'closed');
  const ak=luPhotoAssetKey(key,vid);
  if(LU_PHOTO_URL_CACHE.has(ak)){
    const hit=LU_PHOTO_URL_CACHE.get(ak);
    LU_PHOTO_URL_CACHE.delete(ak);
    LU_PHOTO_URL_CACHE.set(ak,hit);
    return hit.url;
  }
  const raw=await luGetPhotoViewBlobOrUrl(model,vid);
  if(!raw) return null;
  if(typeof raw==='string'){
    luCachePutUrl(ak,raw,false);
    return raw;
  }
  if(typeof URL!=='undefined'&&URL.createObjectURL){
    const url=URL.createObjectURL(raw);
    luCachePutUrl(ak,url,true);
    return url;
  }
  const be=await luBlobToBytesExt(raw);
  if(be){
    const du=luBytesToDataUrl(be.bytes,be.ext);
    luCachePutUrl(ak,du,false);
    return du;
  }
  return entry&&entry.dataUrl&&vid===entry.coverViewId?entry.dataUrl:null;
}
function luSafePhotoFileStem(model){
  return String(model||'model').trim().replace(/[\\/:*?"<>|\s]+/g,'_').slice(0,80)||'model';
}
function luSearchPhotoUrl(brand,model){
  const q=[brand,model,'refrigerator'].map(x=>String(x||'').trim()).filter(Boolean).join(' ');
  return 'https://www.bing.com/images/search?q='+encodeURIComponent(q);
}
function luDataUrlToBytes(dataUrl){
  const m=/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(String(dataUrl||'').trim());
  if(!m) return null;
  const ext=m[1].toLowerCase()==='png'?'png':(m[1].toLowerCase()==='webp'?'webp':'jpg');
  const bin=atob(m[2]);
  const out=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) out[i]=bin.charCodeAt(i);
  return {ext, bytes:out};
}
function luBytesToDataUrl(bytes,ext){
  const mime=ext==='png'?'image/png':(ext==='webp'?'image/webp':'image/jpeg');
  let bin='';
  for(let i=0;i<bytes.length;i+=32768) bin+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return `data:${mime};base64,${btoa(bin)}`;
}
async function saveModelPhotos(){
  if(typeof indexedDB==='undefined'||typeof idb==='undefined') return;
  try{ await idb.set(LU_PHOTO_IDB_KEY, MODEL_PHOTOS); }catch(e){ console.warn('保存型号图库失败',e); }
}
async function loadModelPhotos(){
  MODEL_PHOTOS_LOADED=true;
  if(typeof indexedDB!=='undefined'&&typeof idb!=='undefined'){
    try{
      const saved=await idb.get(LU_PHOTO_IDB_KEY);
      if(saved&&typeof saved==='object') MODEL_PHOTOS=Object.assign({},saved,MODEL_PHOTOS);
    }catch(e){ console.warn('读取型号图库失败',e); }
  }
  await luRestorePhotoDirSilent();
  if((typeof WEB!=='undefined'&&WEB&&WEB.fs)||PHOTO_FS){
    try{ await luSyncPhotosFromFolder({silent:true}); }catch{}
  }
  if(!$('#lineupView')?.hidden) renderLineupTab();
}
function luAllModelCandidates(lu){
  const out=[];
  const seen=new Set();
  const push=(model,brand)=>{
    const k=AnyDLineup.normModelKey(model);
    if(!k||seen.has(k)) return;
    seen.add(k);
    out.push({model:String(model),brand:String(brand||'')});
  };
  try{
    if(lu){
      const {matrix}=luBuildCurrentMatrix(lu);
      if(matrix&&matrix.cards){
        matrix.cards.forEach(c=>c.members.forEach(m=>push(m,c.brand)));
      }
    }
  }catch{}
  if(DS&&DS.cols&&DS.cols.MODEL){
    const MC=DS.cols.MODEL, BC=DS.cols.BRAND;
    if(BC){
      const mBrand=new Map();
      for(let i=0;i<DS.n;i++){
        const mc=MC.codes[i];
        if(mBrand.has(mc)) continue;
        const m=MC.labels[mc];
        if(!m||m===EMPTY) continue;
        const b=BC.labels[BC.codes[i]];
        mBrand.set(mc, b&&b!==EMPTY?b:'');
      }
      mBrand.forEach((b,mc)=>push(MC.labels[mc],b));
    }else{
      MC.labels.forEach(m=>{ if(m&&m!==EMPTY) push(m,''); });
    }
  }
  return out;
}
function luCompressImageBlob(blob,opt){
  opt=opt||{};
  const maxSide=Math.max(120,Number(opt.maxSide)||480);
  const hiMax=Number(opt.hiResMaxSide)>0?Math.max(maxSide,Number(opt.hiResMaxSide)):0;
  const trimWhite=!!opt.trimWhite;
  return new Promise((resolve,reject)=>{
    if(typeof FileReader==='undefined'){ reject(new Error('当前环境不支持读取图片')); return; }
    const fr=new FileReader();
    fr.onerror=()=>reject(new Error('图片读取失败'));
    fr.onload=()=>{
      const rawUrl=String(fr.result||'');
      if(typeof Image==='undefined'||typeof document==='undefined'){
        resolve(hiMax?{dataUrl:rawUrl,hiResDataUrl:rawUrl,hiResBlob:blob,w:400,h:400,hiW:400,hiH:400}:{dataUrl:rawUrl,w:400,h:400});
        return;
      }
      const img=new Image();
      img.onerror=()=>resolve(hiMax?{dataUrl:rawUrl,hiResDataUrl:rawUrl,hiResBlob:blob,w:400,h:400,hiW:400,hiH:400}:{dataUrl:rawUrl,w:400,h:400});
      img.onload=()=>{
        try{
          const sw=img.naturalWidth||img.width||400;
          const sh=img.naturalHeight||img.height||400;
          const c0=document.createElement('canvas');
          const workMax=hiMax?Math.max(hiMax*1.25,1600):Math.max(maxSide*1.5,720);
          const s0=Math.min(1, workMax/Math.max(sw,sh));
          c0.width=Math.max(1,Math.round(sw*s0));
          c0.height=Math.max(1,Math.round(sh*s0));
          const g0=c0.getContext('2d');
          if(!g0){ resolve({dataUrl:rawUrl,w:sw,h:sh}); return; }
          g0.drawImage(img,0,0,c0.width,c0.height);
          let sx=0, sy=0, cw=c0.width, ch=c0.height, hasAlpha=false;
          try{
            const data=g0.getImageData(0,0,c0.width,c0.height).data;
            let minX=c0.width, minY=c0.height, maxX=-1, maxY=-1;
            for(let y=0;y<c0.height;y++){
              for(let x=0;x<c0.width;x++){
                const idx=(y*c0.width+x)*4;
                const a=data[idx+3];
                if(a<250) hasAlpha=true;
                if(trimWhite){
                  const isBg=a<18||(data[idx]>245&&data[idx+1]>245&&data[idx+2]>245);
                  if(!isBg){
                    if(x<minX) minX=x;
                    if(x>maxX) maxX=x;
                    if(y<minY) minY=y;
                    if(y>maxY) maxY=y;
                  }
                }
              }
            }
            if(trimWhite&&maxX>minX+8&&maxY>minY+8){
              const pad=Math.max(2,Math.round(Math.max(maxX-minX,maxY-minY)*0.02));
              sx=Math.max(0,minX-pad);
              sy=Math.max(0,minY-pad);
              cw=Math.min(c0.width-sx,maxX-minX+1+pad*2);
              ch=Math.min(c0.height-sy,maxY-minY+1+pad*2);
            }
          }catch{}
          const drawScaled=limit=>{
            const sc=Math.min(1, limit/Math.max(cw,ch));
            const tw=Math.max(1,Math.round(cw*sc));
            const th=Math.max(1,Math.round(ch*sc));
            const cv=document.createElement('canvas');
            cv.width=tw; cv.height=th;
            const g=cv.getContext('2d');
            if(!hasAlpha){ g.fillStyle='#ffffff'; g.fillRect(0,0,tw,th); }
            g.drawImage(c0,sx,sy,cw,ch,0,0,tw,th);
            return {cv,w:tw,h:th};
          };
          const thumb=drawScaled(maxSide);
          const dataUrl=hasAlpha?thumb.cv.toDataURL('image/png'):thumb.cv.toDataURL('image/jpeg',0.86);
          if(!hiMax){ resolve({dataUrl, w:thumb.w, h:thumb.h}); return; }
          const hi=drawScaled(hiMax);
          const mime=hasAlpha?'image/png':'image/jpeg';
          const q=hasAlpha?undefined:0.88;
          if(typeof hi.cv.toBlob==='function'){
            hi.cv.toBlob(b=>{
              if(b) resolve({dataUrl, hiResBlob:b, w:thumb.w, h:thumb.h, hiW:hi.w, hiH:hi.h});
              else{
                const hiUrl=hasAlpha?hi.cv.toDataURL('image/png'):hi.cv.toDataURL('image/jpeg',0.88);
                resolve({dataUrl, hiResDataUrl:hiUrl, hiResBlob:luDataUrlToBlob(hiUrl), w:thumb.w, h:thumb.h, hiW:hi.w, hiH:hi.h});
              }
            },mime,q);
          }else{
            const hiUrl=hasAlpha?hi.cv.toDataURL('image/png'):hi.cv.toDataURL('image/jpeg',0.88);
            resolve({dataUrl, hiResDataUrl:hiUrl, hiResBlob:luDataUrlToBlob(hiUrl), w:thumb.w, h:thumb.h, hiW:hi.w, hiH:hi.h});
          }
        }catch{
          resolve(hiMax?{dataUrl:rawUrl,hiResDataUrl:rawUrl,hiResBlob:blob,w:400,h:400,hiW:400,hiH:400}:{dataUrl:rawUrl,w:400,h:400});
        }
      };
      img.src=rawUrl;
    };
    fr.readAsDataURL(blob);
  });
}
async function luSetModelPhotoView(model,brand,viewId,viewLabel,photo,opt){
  opt=opt||{};
  const key=AnyDLineup.normModelKey(model);
  const srcAsset=photo&&(photo.hiResBlob||photo.hiResDataUrl||photo.dataUrl);
  if(!key||!photo||!srcAsset) return false;
  const vid=String(viewId||'closed').trim()||'closed';
  const lbl=luPhotoViewLabel(vid,viewLabel);
  const now=new Date().toISOString();
  const prev=luNormPhotoEntry(MODEL_PHOTOS[key]);
  const views=prev?prev.views.slice():[];
  const idx=views.findIndex(v=>v.id===vid);
  const extHint=(()=>{
    if(photo.hiResBlob&&photo.hiResBlob.type){
      const t=String(photo.hiResBlob.type).toLowerCase();
      return t.includes('png')?'png':(t.includes('webp')?'webp':'jpg');
    }
    const m=/^data:image\/(png|jpeg|jpg|webp);/i.exec(String(photo.hiResDataUrl||photo.dataUrl||''));
    return m?(m[1].toLowerCase()==='png'?'png':(m[1].toLowerCase()==='webp'?'webp':'jpg')):'jpg';
  })();
  let diskFile=String(opt.file||'');
  if(!diskFile&&!opt.skipFs&&typeof WEB!=='undefined'&&WEB&&WEB.fs){
    diskFile=luPhotoDiskFilename(model,vid,extHint);
  }
  const vRec={
    id:vid,
    label:lbl,
    file:diskFile||(idx>=0?views[idx].file:''),
    root:String(opt.sourceRoot||(idx>=0?views[idx].root:'')||''),
    w:Number(photo.hiW||photo.w)||0,
    h:Number(photo.hiH||photo.h)||0,
    updatedAt:now,
  };
  if(idx>=0) views[idx]=vRec; else views.push(vRec);
  const makeCover=!prev||!prev.dataUrl||!!opt.asCover||prev.coverViewId===vid||(vid==='closed'&&!prev.coverViewId);
  MODEL_PHOTOS[key]={
    model:String(model),
    brand:String(brand||(prev&&prev.brand)||''),
    dataUrl:makeCover?(photo.dataUrl||photo.hiResDataUrl||''):(prev.dataUrl||''),
    coverViewId:makeCover?vid:(prev.coverViewId||'closed'),
    w:makeCover?(Number(photo.w)||0):(prev.w||0),
    h:makeCover?(Number(photo.h)||0):(prev.h||0),
    views:luSortPhotoViews(views),
    source:opt.source||(prev&&prev.source)||'manual',
    updatedAt:now,
  };
  await luPutPhotoAsset(key,vid,srcAsset);
  if(!opt.skipSave) await saveModelPhotos();
  if(!opt.skipFs&&typeof WEB!=='undefined'&&WEB&&WEB.fs){
    let bin=photo.hiResBlob?await luBlobToBytesExt(photo.hiResBlob):null;
    if(!bin) bin=luDataUrlToBytes(photo.hiResDataUrl||photo.dataUrl);
    if(bin){
      const fname=luPhotoDiskFilename(model,vid,bin.ext);
      vRec.file=fname;
      WEB.fs.write(`${LU_PHOTO_FOLDER}/${fname}`,bin.bytes).catch(()=>{});
    }
  }
  return true;
}
async function luSetModelPhoto(model,brand,photo,opt){
  opt=opt||{};
  const vid=opt.viewId||'closed';
  return luSetModelPhotoView(model,brand,vid,opt.viewLabel||'',photo,Object.assign({asCover:!opt.viewId||vid==='closed'},opt));
}
async function luSetCoverView(model,viewId){
  const key=luResolvePhotoKey(model);
  const entry=key&&MODEL_PHOTOS[key]&&!MODEL_PHOTOS[key].aliasOf?luNormPhotoEntry(MODEL_PHOTOS[key]):null;
  if(!entry) return false;
  const v=entry.views.find(x=>x.id===viewId);
  if(!v) return false;
  const raw=await luGetPhotoViewBlobOrUrl(model,viewId);
  if(!raw) return false;
  let thumbUrl='', w=v.w||entry.w||0, h=v.h||entry.h||0;
  if(typeof raw==='string'){
    thumbUrl=raw;
  }else if(typeof FileReader!=='undefined'&&typeof Image!=='undefined'&&typeof document!=='undefined'){
    const comp=await luCompressImageBlob(raw,{maxSide:480});
    thumbUrl=comp.dataUrl; w=comp.w; h=comp.h;
  }else{
    const be=await luBlobToBytesExt(raw);
    if(be) thumbUrl=luBytesToDataUrl(be.bytes,be.ext);
  }
  if(!thumbUrl) return false;
  entry.coverViewId=viewId;
  entry.dataUrl=thumbUrl;
  entry.w=w; entry.h=h;
  entry.updatedAt=new Date().toISOString();
  MODEL_PHOTOS[key]=entry;
  await saveModelPhotos();
  return true;
}
async function luDeleteModelPhotoView(model,viewId,opt){
  opt=opt||{};
  const key=luResolvePhotoKey(model);
  const entry=key&&MODEL_PHOTOS[key]&&!MODEL_PHOTOS[key].aliasOf?luNormPhotoEntry(MODEL_PHOTOS[key]):null;
  if(!entry) return false;
  const vid=String(viewId||entry.coverViewId||'closed');
  const hit=entry.views.find(v=>v.id===vid);
  if(!hit) return false;
  await luDelPhotoAsset(key,vid);
  if(!opt.skipFs&&hit.root!=='photoDir'&&typeof WEB!=='undefined'&&WEB&&WEB.fs){
    const stem=luSafePhotoFileStem(entry.model||model);
    const toRm=new Set();
    if(hit.file) toRm.add(hit.file);
    for(const ext of ['png','jpg','jpeg','webp']){
      toRm.add(luPhotoDiskFilename(entry.model||model,vid,ext));
      if(vid==='closed') toRm.add(`${stem}_closed.${ext}`);
    }
    for(const fn of toRm) WEB.fs.remove(`${LU_PHOTO_FOLDER}/${fn}`).catch(()=>{});
  }
  const rest=entry.views.filter(v=>v.id!==vid);
  if(!rest.length){
    delete MODEL_PHOTOS[key];
    for(const [ak,av] of Object.entries(MODEL_PHOTOS)){ if(av&&av.aliasOf===key) delete MODEL_PHOTOS[ak]; }
    if(!opt.skipSave) await saveModelPhotos();
    return true;
  }
  entry.views=luSortPhotoViews(rest);
  MODEL_PHOTOS[key]=entry;
  if(entry.coverViewId===vid){
    const nextCover=rest.find(v=>v.id==='closed')||rest[0];
    const ok=await luSetCoverView(entry.model||model,nextCover.id);
    if(!ok){
      entry.coverViewId=nextCover.id;
      MODEL_PHOTOS[key]=entry;
      if(!opt.skipSave) await saveModelPhotos();
    }
  }else if(!opt.skipSave){
    await saveModelPhotos();
  }
  return true;
}
async function luDeleteModelPhoto(model,opt){
  opt=opt||{};
  const key=AnyDLineup.normModelKey(model);
  const raw=key&&MODEL_PHOTOS[key];
  if(!raw) return false;
  if(raw.aliasOf){
    delete MODEL_PHOTOS[key];
    if(!opt.skipSave) await saveModelPhotos();
    return true;
  }
  const entry=luNormPhotoEntry(raw);
  if(!entry) return false;
  delete MODEL_PHOTOS[key];
  for(const [ak,av] of Object.entries(MODEL_PHOTOS)){ if(av&&av.aliasOf===key) delete MODEL_PHOTOS[ak]; }
  for(const v of entry.views){
    await luDelPhotoAsset(key,v.id);
    if(!opt.skipFs&&v.root!=='photoDir'&&typeof WEB!=='undefined'&&WEB&&WEB.fs&&v.file){
      WEB.fs.remove(`${LU_PHOTO_FOLDER}/${v.file}`).catch(()=>{});
    }
  }
  if(!opt.skipSave) await saveModelPhotos();
  if(!opt.skipFs&&entry.views.some(v=>v.root!=='photoDir')&&typeof WEB!=='undefined'&&WEB&&WEB.fs){
    const stem=luSafePhotoFileStem(entry.model||model);
    for(const ext of ['png','jpg','jpeg','webp']){
      WEB.fs.remove(`${LU_PHOTO_FOLDER}/${stem}.${ext}`).catch(()=>{});
      for(const p of luPhotoViewPresets()) WEB.fs.remove(`${LU_PHOTO_FOLDER}/${stem}_${p.id}.${ext}`).catch(()=>{});
    }
  }
  return true;
}
async function luClearAllModelPhotos(){
  const entries=Object.entries(MODEL_PHOTOS);
  for(const [key,raw] of entries){
    if(raw&&raw.aliasOf) continue;
    const entry=luNormPhotoEntry(raw);
    const vids=entry?entry.views.map(v=>v.id):['closed'];
    for(const vid of vids) await luDelPhotoAsset(key,vid);
  }
  luRevokePhotoCache();
  MODEL_PHOTOS={};
  await saveModelPhotos();
}
async function luImportPhotoFiles(fileList,lu,opt){
  opt=opt||{};
  const files=[...(fileList||[])].filter(f=>f&&(/\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i.test(f.name||'')||String(f.type||'').startsWith('image/')));
  const cands=luAllModelCandidates(lu);
  const matched=[], unmatched=[];
  for(const f of files){
    const hit=AnyDLineup.matchPhotoFilename(f.name,cands);
    const compressed=await luCompressImageBlob(f,{maxSide:480,hiResMaxSide:1280,trimWhite:!!opt.trimWhite});
    if(hit){
      const existing=luGetModelPhotoEntry(hit.model);
      const slot=luAllocPhotoViewSlot(existing?existing.views:[],hit.viewId||'closed',hit.viewLabel||'',f.name,'');
      await luSetModelPhotoView(hit.model,hit.brand,slot.id,slot.label,compressed,{skipSave:true,source:'batch',skipFs:!!opt.skipFs});
      matched.push({file:f.name, model:hit.model, brand:hit.brand, viewId:slot.id, viewLabel:slot.label, confidence:hit.confidence, dataUrl:compressed.dataUrl});
    }else{
      unmatched.push({file:f.name, dataUrl:compressed.dataUrl, hiResBlob:compressed.hiResBlob, hiResDataUrl:compressed.hiResDataUrl, w:compressed.w, h:compressed.h, hiW:compressed.hiW, hiH:compressed.hiH});
    }
  }
  if(matched.length) await saveModelPhotos();
  return {total:files.length, matched, unmatched};
}
async function luSyncPhotosFromFolder(opt){
  opt=opt||{};
  // 未指定 fs 时：依次同步工作文件夹与已关联的外部本地图库文件夹
  if(!opt.fs){
    let scanned=0, matched=0, added=0;
    const hasWs=typeof WEB!=='undefined'&&WEB&&WEB.fs;
    if(hasWs){
      const r1=await luSyncPhotosFromFolder(Object.assign({},opt,{fs:WEB.fs,folder:opt.folder!=null?opt.folder:LU_PHOTO_FOLDER,sourceRoot:'',silent:true}));
      scanned+=r1.scanned; matched+=r1.matched; added+=r1.added;
    }
    if(!opt.onlyWorkspace&&opt.folder==null&&PHOTO_FS){
      const r2=await luSyncPhotosFromFolder(Object.assign({},opt,{fs:PHOTO_FS,folder:'',sourceRoot:'photoDir',silent:true}));
      scanned+=r2.scanned; matched+=r2.matched; added+=r2.added;
    }
    if(!opt.silent&&added) toast(`已同步 ${added} 款产品实物图`);
    return {scanned, matched, added};
  }
  const fs=opt.fs;
  const folder=opt.folder!=null?String(opt.folder):'';
  const sourceRoot=String(opt.sourceRoot||'');
  const relPath=n=>folder?`${folder}/${n}`:n;
  let names=[];
  try{
    names=typeof fs.listFilesRecursive==='function'
      ?await fs.listFilesRecursive(folder,32)
      :await fs.list(folder);
  }catch{ return {scanned:0,matched:0,added:0}; }
  const imgNames=names.filter(n=>/\.(png|jpe?g|webp|gif|bmp|avif|jfif)$/i.test(n));
  if(!imgNames.length) return {scanned:0,matched:0,added:0};
  const cands=luAllModelCandidates(activeLineup());
  const byModel=new Map();
  let matched=0, added=0, dirty=false;
  for(const name of imgNames){
    const hit=AnyDLineup.matchPhotoFilename(name,cands);
    if(!hit) continue;
    matched++;
    const key=AnyDLineup.normModelKey(hit.model);
    if(!byModel.has(key)) byModel.set(key,{model:hit.model,brand:hit.brand,items:[]});
    byModel.get(key).items.push({name, viewId:hit.viewId||'closed', viewLabel:hit.viewLabel||'关门正面'});
  }
  const vOrd={closed:0,open:1,side:2,detail:3};
  for(const [key,grp] of byModel){
    grp.items.sort((a,b)=>((a.viewId in vOrd?vOrd[a.viewId]:99)-(b.viewId in vOrd?vOrd[b.viewId]:99))||a.name.localeCompare(b.name));
    const prevRaw=MODEL_PHOTOS[key];
    const prev=prevRaw&&!prevRaw.aliasOf?luNormPhotoEntry(prevRaw):null;
    const views=prev?prev.views.slice():[];
    const now=new Date().toISOString();
    let newViewMeta=false;
    for(const it of grp.items){
      const slot=luAllocPhotoViewSlot(views,it.viewId,it.viewLabel,it.name,sourceRoot);
      it.assignedViewId=slot.id;
      it.assignedViewLabel=slot.label;
      if(slot.reused){
        const ex=views.find(v=>v.id===slot.id);
        if(ex&&(ex.file!==it.name||String(ex.root||'')!==sourceRoot)){ ex.file=it.name; ex.root=sourceRoot; newViewMeta=true; }
      }else{
        views.push({id:slot.id,label:slot.label,file:it.name,root:sourceRoot,w:0,h:0,updatedAt:now});
        newViewMeta=true;
      }
      if(opt.overwrite) await luDelPhotoAsset(key,slot.id);
    }
    const sortedViews=luSortPhotoViews(views);
    const coverVid=(prev&&prev.coverViewId&&sortedViews.some(v=>v.id===prev.coverViewId))
      ?prev.coverViewId
      :(sortedViews.find(v=>v.id==='closed')||sortedViews[0]).id;
    const coverItem=grp.items.find(it=>it.assignedViewId===coverVid)||grp.items[0];
    const needCoverRead=!prev||!prev.dataUrl||!!opt.overwrite;
    if(needCoverRead&&coverItem){
      try{
        const bytes=await fs.bytes(relPath(coverItem.name));
        const ext=(coverItem.name.split('.').pop()||'jpg').toLowerCase();
        const mime=ext==='png'?'image/png':(ext==='webp'?'image/webp':'image/jpeg');
        const rawUrl=luBytesToDataUrl(bytes,ext==='png'?'png':(ext==='webp'?'webp':'jpg'));
        let thumb={dataUrl:rawUrl,w:0,h:0};
        if(typeof Blob!=='undefined'&&typeof Image!=='undefined'){
          thumb=await luCompressImageBlob(new Blob([bytes],{type:mime}),{maxSide:480});
        }
        const hiVal=typeof Blob!=='undefined'?new Blob([bytes],{type:mime}):rawUrl;
        await luPutPhotoAsset(key,coverItem.assignedViewId,hiVal);
        MODEL_PHOTOS[key]={
          model:grp.model,
          brand:grp.brand||(prev&&prev.brand)||'',
          dataUrl:thumb.dataUrl,
          coverViewId:coverItem.assignedViewId,
          w:thumb.w||0,
          h:thumb.h||0,
          views:sortedViews,
          source:sourceRoot==='photoDir'?'photoDir':'folder',
          updatedAt:now,
        };
        added++;
        dirty=true;
      }catch{}
    }else if(prev&&newViewMeta){
      prev.views=sortedViews;
      MODEL_PHOTOS[key]=prev;
      dirty=true;
    }
  }
  if(dirty) await saveModelPhotos();
  if(!opt.silent&&added) toast(`已从图库文件夹同步 ${added} 款产品实物图`);
  return {scanned:imgNames.length, matched, added};
}
function luPhotoStats(matrix){
  let uniqueSets=0, aliasCount=0;
  for(const v of Object.values(MODEL_PHOTOS)){
    if(!v) continue;
    if(v.aliasOf){ if(MODEL_PHOTOS[v.aliasOf]&&MODEL_PHOTOS[v.aliasOf].dataUrl) aliasCount++; }
    else if(v.dataUrl) uniqueSets++;
  }
  const totalLib=uniqueSets+aliasCount;
  const cards=(matrix&&matrix.cards)||[];
  let boardMatched=0;
  const missingCards=[];
  const seen=new Set();
  for(const c of cards){
    if(c.image){ boardMatched++; continue; }
    const k=AnyDLineup.normModelKey(c.repModel);
    if(seen.has(k)) continue;
    seen.add(k);
    missingCards.push(c);
  }
  missingCards.sort((a,b)=>(b.u||0)-(a.u||0));
  return {totalLib, uniqueSets, aliasCount, boardMatched, boardTotal:cards.length, missingCards};
}
/* ---------- 全库按集团 / 品牌配图进度统计与帕累托缺图清单导出 ---------- */
function luCollectAllModels(opt){
  opt=opt||{};
  if(!DS||!DS.cols||!DS.cols.MODEL) return {models:[],groupStats:[],brandStats:[],totalU:0,coveredU:0,periodLabel:''};
  const MC=DS.cols.MODEL, BC=DS.cols.BRAND||null;
  const GC=(DS.dcols&&DS.dcols.GROUPF)||DS.cols.GROUP||null;
  const SC=(DS.dcols&&DS.dcols.SEG)||DS.cols.CAT1||null;
  const CC=DS.cols.COUNTRY||null;
  const U=DS.cols.UNITS?DS.cols.UNITS.vals:null;
  const E=DS.cols.EUR?DS.cols.EUR.vals:null;
  const maxA=DS.baseA+DS.span-1;
  let loA=Math.max(DS.baseA,maxA-11), hiA=maxA;
  if(opt.period&&typeof resolvePeriod==='function'){
    const pr=resolvePeriod(opt.period);
    if(pr&&Number.isFinite(pr[0])&&Number.isFinite(pr[1])){ loA=pr[0]; hiA=pr[1]; }
  }
  const loIdx=loA-DS.baseA, hiIdx=hiA-DS.baseA;
  const mkt=opt.market&&opt.market!=='ALL'?String(opt.market):'';
  const mktCode=mkt&&CC?CC.labels.indexOf(mkt):-1;
  const byM=new Map();
  for(let i=0;i<DS.n;i++){
    if(DS.mIdx&&(DS.mIdx[i]<loIdx||DS.mIdx[i]>hiIdx)) continue;
    if(mkt&&CC&&CC.codes[i]!==mktCode) continue;
    const u=U?U[i]:0;
    if(!(u>0)) continue;
    const m=MC.labels[MC.codes[i]];
    if(!m||m===EMPTY) continue;
    if(typeof isAggModel==='function'&&isAggModel(m)) continue;
    const k=AnyDLineup.normModelKey(m);
    if(!k) continue;
    let rec=byM.get(k);
    if(!rec){
      const b=BC?BC.labels[BC.codes[i]]:'';
      const g=GC?GC.labels[GC.codes[i]]:'';
      const s=SC?SC.labels[SC.codes[i]]:'';
      rec={key:k, model:m, brand:b&&b!==EMPTY?b:'', group:g&&g!==EMPTY?g:'other', seg:s&&s!==EMPTY?s:'', u:0, e:0};
      byM.set(k,rec);
    }
    rec.u+=u;
    if(E&&Number.isFinite(E[i])) rec.e+=E[i];
  }
  const models=[...byM.values()].map(r=>{
    const entry=luGetModelPhotoEntry(r.model);
    const raw=MODEL_PHOTOS[r.key];
    const hasClosed=!!(entry&&entry.dataUrl);
    const hasOpen=!!(entry&&entry.views.some(v=>v.id==='open'));
    return {
      model:r.model, brand:r.brand, group:r.group, seg:r.seg,
      u:Math.round(r.u), asp:r.u>0&&r.e>0?Math.round(r.e/r.u):null,
      hasClosed, hasOpen, viewCount:entry?entry.views.length:0,
      isAlias:!!(raw&&raw.aliasOf),
    };
  }).sort((a,b)=>b.u-a.u);

  const gMap=new Map(), bMap=new Map();
  let totalU=0, coveredU=0;
  for(const m of models){
    totalU+=m.u;
    if(m.hasClosed) coveredU+=m.u;
    let gs=gMap.get(m.group);
    if(!gs){ gs={group:m.group,totalU:0,coveredU:0,openCoveredU:0,modelCount:0,coveredCount:0,openCount:0}; gMap.set(m.group,gs); }
    gs.totalU+=m.u; gs.modelCount++;
    if(m.hasClosed){ gs.coveredU+=m.u; gs.coveredCount++; }
    if(m.hasOpen){ gs.openCoveredU+=m.u; gs.openCount++; }
    const bk=m.brand||'未知品牌';
    let bs=bMap.get(bk);
    if(!bs){ bs={brand:bk,group:m.group,totalU:0,coveredU:0,modelCount:0,coveredCount:0,openCount:0}; bMap.set(bk,bs); }
    bs.totalU+=m.u; bs.modelCount++;
    if(m.hasClosed){ bs.coveredU+=m.u; bs.coveredCount++; }
    if(m.hasOpen) bs.openCount++;
  }
  const groupStats=[...gMap.values()].map(g=>Object.assign(g,{
    pctU:g.totalU>0?g.coveredU/g.totalU:0,
    pctOpenU:g.totalU>0?g.openCoveredU/g.totalU:0,
  })).sort((a,b)=>b.totalU-a.totalU);
  const brandStats=[...bMap.values()].map(b=>Object.assign(b,{
    pctU:b.totalU>0?b.coveredU/b.totalU:0,
  })).sort((a,b)=>b.totalU-a.totalU);
  const periodLabel=typeof periodText==='function'?periodText(loA,hiA):'';
  return {models, groupStats, brandStats, totalU, coveredU, periodLabel};
}
function luFilterLibraryMissing(allData,opt){
  opt=opt||{};
  const group=opt.group&&opt.group!=='ALL'?String(opt.group):'';
  const brand=opt.brand&&opt.brand!=='ALL'?String(opt.brand):'';
  const scopeMode=opt.scopeMode==='topPerBrand'?'topPerBrand':'coverage';
  const coverage=Math.max(0.1,Math.min(1,Number(opt.coverage)||0.8));
  const topPerBrand=Math.max(1,Math.min(500,Math.round(Number(opt.topPerBrand)||20)));
  const need=['closed','open','any'].includes(opt.need)?opt.need:'closed';

  let pool=(allData&&allData.models||[]).filter(m=>(!group||m.group===group)&&(!brand||m.brand===brand));
  let targets=[];
  if(scopeMode==='topPerBrand'){
    const cnt=new Map();
    for(const m of pool){
      const bk=m.brand||'';
      const n=cnt.get(bk)||0;
      if(n<topPerBrand){ targets.push(m); cnt.set(bk,n+1); }
    }
  }else{
    if(group||brand){
      const tot=pool.reduce((s,m)=>s+m.u,0);
      let acc=0;
      for(const m of pool){
        targets.push(m);
        acc+=m.u;
        if(tot>0&&acc/tot>=coverage) break;
      }
    }else{
      const byG=new Map();
      for(const m of pool){
        if(!byG.has(m.group)) byG.set(m.group,[]);
        byG.get(m.group).push(m);
      }
      for(const arr of byG.values()){
        const tot=arr.reduce((s,m)=>s+m.u,0);
        let acc=0;
        for(const m of arr){
          targets.push(m);
          acc+=m.u;
          if(tot>0&&acc/tot>=coverage) break;
        }
      }
      targets.sort((a,b)=>b.u-a.u);
    }
  }
  const targetU=targets.reduce((s,m)=>s+m.u,0);
  const coveredList=targets.filter(m=>need==='open'?m.hasOpen:(need==='any'?(m.hasClosed&&m.hasOpen):m.hasClosed));
  const coveredU=coveredList.reduce((s,m)=>s+m.u,0);
  const missingRaw=targets.filter(m=>{
    if(need==='open') return !m.hasOpen;
    if(need==='any') return !m.hasClosed||!m.hasOpen;
    return !m.hasClosed;
  });
  const items=missingRaw.map(m=>{
    const bDir=luSafePhotoFileStem(m.brand||m.group||'other');
    const mStem=luSafePhotoFileStem(m.model);
    return Object.assign({},m,{
      closedFile:`${bDir}/${mStem}.jpg`,
      openFile:`${bDir}/${mStem}_open.jpg`,
      searchClosedUrl:luSearchPhotoUrl(m.brand,m.model),
      searchOpenUrl:luSearchPhotoUrl(m.brand,m.model+' open door'),
    });
  });
  return {targetCount:targets.length, coveredCount:coveredList.length, targetU, coveredU, items};
}
function luExportBrandMissingCsv(items,titleTag){
  if(!items||!items.length){ toast('当前筛选范围暂无待补图型号'); return; }
  const rows=[['集团','品牌','型号','分类','均价€','销量(台)','已有封面','已有开门','建议关门路径','建议开门路径','搜关门图','搜开门图'],
    ...items.map(x=>[x.group,x.brand,x.model,x.seg,x.asp??'',x.u,x.hasClosed?'是':'否',x.hasOpen?'是':'否',x.closedFile,x.openFile,x.searchClosedUrl,x.searchOpenUrl])];
  const csv='\uFEFF'+rows.map(r=>r.map(v=>{ const s=String(v); return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; }).join(',')).join('\r\n');
  const safe=String(titleTag||'全库品牌').replace(/[\\/:*?"<>|]/g,'_');
  exportOut('csv',`${safe}_待补图清单.csv`,new Blob([csv],{type:'text/csv;charset=utf-8'}),'产品图库');
}
function luCopyBrandMissingJson(items,titleTag){
  if(!items||!items.length){ toast('当前筛选范围暂无待补图型号'); return; }
  const payload=JSON.stringify({
    folder:LU_PHOTO_FOLDER,
    scope:titleTag||'全库品牌',
    note:'将产品实拍图按型号名保存至本地图库文件夹（任意子目录结构均可，无需区分路径），在工作台关联该图库文件夹或同步工作文件夹即可按文件名自动匹配上墙。',
    count:items.length,
    models:items,
  },null,2);
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(payload).then(()=>toast(`已复制 ${items.length} 款待补图 JSON 清单`)).catch(()=>toast('复制失败'));
  }else{
    toast(`当前共 ${items.length} 款待补图型号`);
  }
}
function luBuildMissingPhotosList(matrix){
  const {missingCards}=luPhotoStats(matrix);
  return missingCards.map(c=>({
    brand:c.brand||'',
    group:c.group||'',
    model:c.repModel,
    seg:c.seg||'',
    asp:Number.isFinite(c.asp)?Math.round(c.asp):null,
    u:Math.round(c.u||0),
    suggestedFile:`${luSafePhotoFileStem(c.repModel)}.jpg`,
    searchUrl:luSearchPhotoUrl(c.brand,c.repModel),
  }));
}
function luExportMissingPhotosCsv(lu,matrix){
  const list=luBuildMissingPhotosList(matrix);
  if(!list.length){ toast('当前画板所有型号均已配齐实物图'); return; }
  const rows=[['品牌','集团','型号','分类','均价€','销量(台)','建议文件名','搜图链接'],
    ...list.map(x=>[x.brand,x.group,x.model,x.seg,x.asp??'',x.u,x.suggestedFile,x.searchUrl])];
  const csv='\uFEFF'+rows.map(r=>r.map(v=>{ const s=String(v); return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; }).join(',')).join('\r\n');
  const title=(lu.title.trim()||lu.name||'产品对阵').replace(/[\\/:*?"<>|]/g,'_');
  exportOut('csv',`${title}_缺图型号清单.csv`,new Blob([csv],{type:'text/csv;charset=utf-8'}),'产品图库');
}
function luCopyMissingPhotosJson(lu,matrix){
  const list=luBuildMissingPhotosList(matrix);
  if(!list.length){ toast('当前画板所有型号均已配齐实物图'); return; }
  const payload=JSON.stringify({
    folder:LU_PHOTO_FOLDER,
    note:'将产品实拍图按型号名放入本地图库文件夹（任意子目录结构均可，无需区分路径），在工作台关联该文件夹或同步工作文件夹即可自动匹配上墙。',
    count:list.length,
    models:list,
  },null,2);
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(payload).then(()=>toast(`已复制 ${list.length} 款缺图清单 JSON，可直接发给智小能批量找图`)).catch(()=>toast('复制失败'));
  }else{
    toast(`当前共 ${list.length} 款缺图型号`);
  }
}

function luPushUndo(label){
  LU_UNDO.push({lineups:clone(LINEUPS), activeId:LINEUP_ACTIVE, label:String(label||'上一步操作')});
  if(LU_UNDO.length>20) LU_UNDO.shift();
  LU_REDO.length=0;
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
}
function luUndo(){
  const snap=LU_UNDO.pop();
  if(!snap){ toast('暂无可撤销的操作'); return false; }
  LU_REDO.push({lineups:clone(LINEUPS), activeId:LINEUP_ACTIVE, label:snap.label});
  if(LU_REDO.length>20) LU_REDO.shift();
  LINEUPS=snap.lineups;
  LINEUP_ACTIVE=snap.activeId;
  LINEUP_SEL.clear();
  LINEUP_PK_ORDER=[];
  LINEUP_PK_HIDDEN.clear();
  LINEUP_STALE_BANNER=null;
  saveLineups();
  renderLineupTab();
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
  toast('已撤销：'+snap.label);
  return true;
}
function luRedo(){
  const snap=LU_REDO.pop();
  if(!snap){ toast('暂无可重做的操作'); return false; }
  LU_UNDO.push({lineups:clone(LINEUPS), activeId:LINEUP_ACTIVE, label:snap.label});
  if(LU_UNDO.length>20) LU_UNDO.shift();
  LINEUPS=snap.lineups;
  LINEUP_ACTIVE=snap.activeId;
  LINEUP_SEL.clear();
  LINEUP_PK_ORDER=[];
  LINEUP_PK_HIDDEN.clear();
  LINEUP_STALE_BANNER=null;
  saveLineups();
  renderLineupTab();
  if(typeof syncGlobalUndoBar==='function') syncGlobalUndoBar();
  toast('已重做：'+snap.label);
  return true;
}
function luToastUndo(msg){
  toast(msg,{action:{label:'撤销',fn:luUndo},ms:5500});
}

/* 轻量内嵌输入浮层（替代浏览器原生 prompt，保持沉浸体验） */
function openLineupPromptPop(anchor,opts){
  opts=opts||{};
  const target=(anchor&&anchor.nodeType)?anchor:($('#luPresetBtn')||$('#lineupView'));
  const p=openPop(target,'lu-inline-pop');
  p.innerHTML='';
  const inp=h('input',{
    class:'inp sm',
    value:opts.value||'',
    placeholder:opts.placeholder||'',
    style:'width:100%',
  });
  const commit=()=>{
    const val=inp.value.trim();
    if(!val&&!opts.allowEmpty){ toast('请输入名称'); try{ inp.focus(); }catch{} return; }
    closePop();
    if(opts.onSubmit) opts.onSubmit(val);
  };
  inp.onkeydown=e=>{
    if(e.key==='Enter'){ e.preventDefault(); commit(); }
    else if(e.key==='Escape'){ e.preventDefault(); closePop(); }
  };
  p.append(
    h('div',{class:'pop-h lu-pp-hd'},h('span',null,opts.title||'编辑名称')),
    h('div',{class:'pop-b lu-inline-pop-b'},
      inp,
      opts.hint?h('div',{class:'lu-inline-pop-hint'},opts.hint):null),
    h('div',{class:'pop-f lu-inline-pop-acts'},
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'btn sm ghost',onclick:closePop},'取消'),
      h('button',{type:'button',class:'btn sm primary',onclick:commit},opts.confirmLabel||'确定')));
  placePop(p,target);
  setTimeout(()=>{ try{ inp.focus(); inp.select(); }catch{} },20);
}

function normPriceConfig(raw, fallbackLadder){
  if(raw&&typeof raw==='object'){
    if(raw.mode==='custom'){
      const edges=AnyDLineup.parsePriceEdges(raw.edges);
      if(edges.length) return {mode:'custom', edges};
    }
    if(raw.mode==='step'){
      const step=Math.max(10,Math.min(5000,Number(raw.step)||100));
      const min=raw.min!=null&&raw.min!==''&&Number.isFinite(+raw.min)&&+raw.min>0?+raw.min:null;
      const max=raw.max!=null&&raw.max!==''&&Number.isFinite(+raw.max)&&+raw.max>0?+raw.max:null;
      return {mode:'step', step, min, max};
    }
    if(raw.mode==='ruleset') return {mode:'ruleset'};
    if(raw.mode==='standard'||raw.mode==='entry') return {mode:raw.mode};
  }
  if(fallbackLadder==='ruleset') return {mode:'ruleset'};
  if(fallbackLadder==='entry') return {mode:'entry'};
  if(fallbackLadder==='standard') return {mode:'standard'};
  return {mode:'step', step:100, min:null, max:null};
}
function luPriceSpec(lu){ return normPriceConfig(lu&&lu.priceConfig, lu&&lu.ladder); }

const LU_EMPTY_MODES=[['hide','隐空行','隐藏全部空价位行，排布最紧凑'],['trim','裁首尾','推荐：裁掉首尾空价位行，保留中间空白机会带'],['all','全保留','保留全部价位行，方便跨页逐行对齐']];

/* 三档实体滑块开关：一个白色滑块在 3 档之间丝滑滑动，既支持直接点选，也支持按住左右拖动切换 */
function luMakeTriSlider(options,curVal,onChange,ariaLabel,cls){
  let idx=Math.max(0,options.findIndex(o=>o[0]===curVal));
  const thumb=h('span',{class:'lu-tri-thumb','aria-hidden':'true'});
  const root=h('div',{
    class:'lu-tri'+(cls?' '+cls:''),
    role:'radiogroup',
    'aria-label':ariaLabel||'三档切换',
    style:`--tri-idx:${idx}`,
  },thumb);
  const btns=options.map(([val,label,tip],i)=>{
    const b=h('button',{
      type:'button',
      class:'lu-tri-opt'+(i===idx?' on':''),
      role:'radio',
      'aria-checked':String(i===idx),
      'data-val':val,
      'data-tip':tip||null,
      onclick:e=>{
        if(root._dragMoved){ root._dragMoved=false; return; }
        hideTip();
        if(val!==curVal) onChange(val);
      },
      onkeydown:e=>{
        if(e.key==='ArrowLeft'&&idx>0){ e.preventDefault(); hideTip(); onChange(options[idx-1][0]); }
        else if(e.key==='ArrowRight'&&idx<options.length-1){ e.preventDefault(); hideTip(); onChange(options[idx+1][0]); }
      },
    },label);
    return b;
  });
  root.append(...btns);

  // 按住滑块或轨道左右拖动切换档位（用 window 监听而非提前 setPointerCapture，确保普通单击 100% 触发按钮）
  let dragging=false, startX=0, liveIdx=idx;
  const setVisual=v=>{
    if(root.style&&root.style.setProperty) root.style.setProperty('--tri-idx',String(v));
    const snap=Math.max(0,Math.min(options.length-1,Math.round(v)));
    btns.forEach((b,i)=>b.classList.toggle('on',i===snap));
  };
  const onMove=e=>{
    if(!dragging) return;
    const dx=e.clientX-startX;
    if(!root._dragMoved&&Math.abs(dx)<5) return;
    if(!root._dragMoved){
      root._dragMoved=true;
      root.classList.add('dragging');
      hideTip();
    }
    const rect=root.getBoundingClientRect();
    const slotW=Math.max(1,(rect.width-4)/options.length);
    const rel=(e.clientX-rect.left-2)/slotW-0.5;
    liveIdx=Math.max(0,Math.min(options.length-1,rel));
    setVisual(liveIdx);
  };
  const onUp=()=>{
    if(!dragging) return;
    dragging=false;
    root.classList.remove('dragging');
    window.removeEventListener('pointermove',onMove);
    window.removeEventListener('pointerup',onUp);
    window.removeEventListener('pointercancel',onUp);
    if(root._dragMoved){
      const snap=Math.max(0,Math.min(options.length-1,Math.round(liveIdx)));
      idx=snap;
      setVisual(snap);
      const nextVal=options[snap][0];
      if(nextVal!==curVal) onChange(nextVal);
      setTimeout(()=>{ root._dragMoved=false; },0);
    }
  };
  root.onpointerdown=e=>{
    if(e.button!==0) return;
    dragging=true;
    root._dragMoved=false;
    startX=e.clientX;
    liveIdx=idx;
    window.addEventListener('pointermove',onMove);
    window.addEventListener('pointerup',onUp);
    window.addEventListener('pointercancel',onUp);
  };
  return root;
}
function luCardPrefs(){ return AnyDLineup.normCardPrefs(ls.get('lineupCardPrefs',null)); }
function saveLuCardPrefs(next){ ls.set('lineupCardPrefs',AnyDLineup.normCardPrefs(next)); }
function luEmptyRowsMode(lu){
  if(lu&&['trim','hide','all'].includes(lu.emptyRowsMode)) return lu.emptyRowsMode;
  if(lu&&lu.hideEmptyRows===false) return 'all';
  return luCardPrefs().emptyRowsMode||'trim';
}
function setLuEmptyRowsMode(lu,mode){
  const m=['trim','hide','all'].includes(mode)?mode:'trim';
  lu.emptyRowsMode=m;
  lu.hideEmptyRows=m!=='all';
  const p=luCardPrefs(); p.emptyRowsMode=m; saveLuCardPrefs(p);
  saveLineups();
}
function luWireframeSvgHtml(spec,scale,trueScale){
  const s=spec&&spec.lines?spec:AnyDLineup.buildWireframeSpec(spec);
  const isBi=!!(s.builtIn||s.dashed);
  const sc=Number(scale)||0.54;
  if(trueScale){
    // 真实物理等比缩放（统一标尺 980×2050 mm，固定画布同底对齐，高矮宽窄一目了然）
    const vw=52, vh=98, pad=2;
    const box=AnyDLineup.computeWireframeBox(s,pad,pad,vw-pad*2,vh-pad*2-1,true);
    const {ox,oy,ow,oh,topH,fx,fy,fw,fh,floorY}=box;
    const x=u=>(fx+u*fw).toFixed(1), y=v=>(fy+v*fh).toFixed(1);
    const sw=Math.max(1.2,Math.min(1.85,fw*0.068));
    const lnHtml=(s.lines||[]).map(l=>`<line x1="${x(l.x1)}" y1="${y(l.y1)}" x2="${x(l.x2)}" y2="${y(l.y2)}" stroke="currentColor" stroke-width="${(sw*(l.w||1)*0.92).toFixed(2)}" stroke-linecap="round"/>`).join('');
    const rcHtml=(s.rects||[]).map(r=>`<rect x="${x(r.x)}" y="${y(r.y)}" width="${(r.w*fw).toFixed(1)}" height="${(r.h*fh).toFixed(1)}" rx="1" fill="var(--lu-wf-sub,#f8fafc)" stroke="currentColor" stroke-width="1"${r.dashed?' stroke-dasharray="2.2 1.6"':''}/>`).join('');
    const cabHtml=isBi
      ? `<rect x="${ox.toFixed(1)}" y="${oy.toFixed(1)}" width="${ow.toFixed(1)}" height="${oh.toFixed(1)}" rx="2.6" fill="var(--lu-wf-cab,#e2e8f0)" stroke="var(--lu-wf-cab-bd,#94a3b8)" stroke-width="1.2"/>`+
        `<rect x="${(ox+0.8).toFixed(1)}" y="${(oy+0.8).toFixed(1)}" width="${Math.max(4,ow-1.6).toFixed(1)}" height="${Math.max(3,topH).toFixed(1)}" rx="1.2" fill="var(--lu-wf-cab-top,#cbd5e1)"/>`
      : '';
    const floorHtml=`<line x1="${pad}" y1="${floorY.toFixed(1)}" x2="${vw-pad}" y2="${floorY.toFixed(1)}" stroke="var(--lu-wf-floor,#cbd5e1)" stroke-width="1.1" stroke-linecap="round"/>`;
    return `<svg class="lu-wf-svg is-scaled${isBi?' is-bi':''}" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMax meet" width="${Math.round(vw*sc)}" height="${Math.round(vh*sc)}" aria-hidden="true">`+
      floorHtml+cabHtml+
      `<rect x="${fx.toFixed(1)}" y="${fy.toFixed(1)}" width="${fw.toFixed(1)}" height="${fh.toFixed(1)}" rx="1.8" fill="var(--lu-wf-fill,#fff)" stroke="currentColor" stroke-width="${sw.toFixed(2)}"/>`+
      lnHtml+rcHtml+`</svg>`;
  }
  const H=84, W=Math.max(28,Math.round(H*(s.aspect||0.42))), pad=1.5;
  if(isBi){
    // 方案 A：外围浅灰橱柜套框 + 顶部柜板 + 内部完整实线冰箱
    const cPadX=5.5, cTop=9, cBot=4.5;
    const ow=W+cPadX*2, oh=H+cTop+cBot;
    const vw=ow+pad*2, vh=oh+pad*2;
    const fx=pad+cPadX, fy=pad+cTop;
    const x=u=>(fx+u*W).toFixed(1), y=v=>(fy+v*H).toFixed(1);
    const lnHtml=(s.lines||[]).map(l=>`<line x1="${x(l.x1)}" y1="${y(l.y1)}" x2="${x(l.x2)}" y2="${y(l.y2)}" stroke="currentColor" stroke-width="${((l.w||1)*1.75).toFixed(2)}" stroke-linecap="round"/>`).join('');
    const rcHtml=(s.rects||[]).map(r=>`<rect x="${x(r.x)}" y="${y(r.y)}" width="${(r.w*W).toFixed(1)}" height="${(r.h*H).toFixed(1)}" rx="1.2" fill="var(--lu-wf-sub,#f8fafc)" stroke="currentColor" stroke-width="1.2"${r.dashed?' stroke-dasharray="2.4 1.8"':''}/>`).join('');
    return `<svg class="lu-wf-svg is-bi" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" width="${Math.round(vw*sc)}" height="${Math.round(vh*sc)}" aria-hidden="true">`+
      `<rect x="${pad}" y="${pad}" width="${ow}" height="${oh}" rx="3" fill="var(--lu-wf-cab,#e2e8f0)" stroke="var(--lu-wf-cab-bd,#94a3b8)" stroke-width="1.3"/>`+
      `<rect x="${pad+1}" y="${pad+1}" width="${ow-2}" height="6.5" rx="1.5" fill="var(--lu-wf-cab-top,#cbd5e1)"/>`+
      `<rect x="${fx}" y="${fy}" width="${W}" height="${H}" rx="1.8" fill="var(--lu-wf-fill,#fff)" stroke="currentColor" stroke-width="2"/>`+
      lnHtml+rcHtml+`</svg>`;
  }
  const vw=W+pad*2, vh=H+pad*2;
  const x=u=>(pad+u*W).toFixed(1), y=v=>(pad+v*H).toFixed(1);
  const lnHtml=(s.lines||[]).map(l=>`<line x1="${x(l.x1)}" y1="${y(l.y1)}" x2="${x(l.x2)}" y2="${y(l.y2)}" stroke="currentColor" stroke-width="${((l.w||1)*1.75).toFixed(2)}" stroke-linecap="round"/>`).join('');
  const rcHtml=(s.rects||[]).map(r=>`<rect x="${x(r.x)}" y="${y(r.y)}" width="${(r.w*W).toFixed(1)}" height="${(r.h*H).toFixed(1)}" rx="1.2" fill="var(--lu-wf-sub,#f8fafc)" stroke="currentColor" stroke-width="1.2"${r.dashed?' stroke-dasharray="2.4 1.8"':''}/>`).join('');
  return `<svg class="lu-wf-svg" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" width="${Math.round(vw*sc)}" height="${Math.round(vh*sc)}" aria-hidden="true">`+
    `<rect x="${pad}" y="${pad}" width="${W}" height="${H}" rx="2.2" fill="var(--lu-wf-fill,#fff)" stroke="currentColor" stroke-width="2"/>`+
    lnHtml+rcHtml+`</svg>`;
}

const LU_FILTER_KEYS=[
  ['fb','自由/嵌入','FB'],
  ['segg','分类大类','SEGG'],
  ['seg','细分类','SEG'],
  ['group','集团','GROUPF'],
  ['brand','品牌','BRAND'],
];
function normLineupFilters(raw){
  const out={fb:[], segg:[], seg:[], group:[], brand:[]};
  if(!raw||typeof raw!=='object') return out;
  for(const [k] of LU_FILTER_KEYS){
    if(Array.isArray(raw[k])) out[k]=[...new Set(raw[k].map(v=>String(v||'').trim()).filter(Boolean))];
  }
  return out;
}
function luFilterCount(lu){
  const f=normLineupFilters(lu&&lu.filters);
  return LU_FILTER_KEYS.reduce((s,[k])=>s+f[k].length,0);
}
function luColAxis(lu){
  const a=lu&&(lu.colAxis||lu.axisMode);
  return AnyDLineup.LINEUP_AXES.some(x=>x.id===a)?a:'fb_segg';
}
function luRowAxis(lu){
  const colA=luColAxis(lu);
  let r=lu&&lu.rowAxis;
  if(!AnyDLineup.LINEUP_AXES.some(x=>x.id===r)) r='price';
  if(r===colA) r=colA==='price'?'group':'price';
  return r;
}
function luSubColAxis(lu){
  const colA=luColAxis(lu), rowA=luRowAxis(lu);
  const s=lu&&lu.subColAxis;
  if(!s||!AnyDLineup.LINEUP_AXES.some(x=>x.id===s)) return '';
  if(s===colA||s===rowA) return '';
  return s;
}
function luColOrderKey(lu){
  const colA=luColAxis(lu), subA=luSubColAxis(lu);
  return subA?`${colA}__${subA}`:colA;
}
function luExtraColsFor(lu){
  const k=luColOrderKey(lu);
  const arr=lu&&lu.extraCols&&lu.extraCols[k];
  return Array.isArray(arr)?arr:[];
}
function luAxisFiltered(lu,axis){
  const f=normLineupFilters(lu&&lu.filters);
  if(axis==='fb') return f.fb.length>0;
  if(axis==='fb_segg') return f.fb.length>0||f.segg.length>0;
  if(axis==='segg') return f.segg.length>0;
  if(axis==='seg') return f.seg.length>0;
  if(axis==='group') return f.group.length>0;
  if(axis==='brand') return f.brand.length>0;
  return false;
}
function normAxisPicks(raw){
  const out={};
  if(!raw||typeof raw!=='object') return out;
  const valid=new Set(AnyDLineup.LINEUP_AXES.map(a=>a.id));
  for(const [k,v] of Object.entries(raw)){
    if(!valid.has(k)||!Array.isArray(v)) continue;
    const clean=[...new Set(v.map(s=>String(s||'').trim()).filter(Boolean))];
    if(clean.length) out[k]=clean;
  }
  return out;
}
function normSeedRule(raw){
  const r=(raw&&typeof raw==='object')?raw:{};
  return {
    perCell:Math.max(1,Math.min(4,Number(r.perCell)||1)),
    rankBy:['units','eur','both'].includes(r.rankBy)?r.rankBy:'both',
  };
}
function luAxisPicksFor(lu,axis){
  if(!lu||!lu.axisPicks||!axis) return [];
  const arr=lu.axisPicks[axis];
  return Array.isArray(arr)?arr:[];
}
function luPickDenomMode(lu){ return lu&&lu.pickDenomMode==='picked'?'picked':'market'; }
function luSeedRule(lu){ return normSeedRule(lu&&lu.seedRule); }
function luHasManualEdits(lu){
  return !!(lu&&Array.isArray(lu.items)&&lu.items.some(it=>(it.members&&it.members.length>1)||String(it.name||'').trim()));
}
function luRankByLabel(rk){ return rk==='units'?'按销量':rk==='eur'?'按销售额':'量额综合'; }
function luBandInfo(lu){
  if(lu&&lu.bandInfo) return AnyDLineup.normBandInfo(lu.bandInfo);
  const saved=ls.get('lineupBandInfo',null);
  return AnyDLineup.normBandInfo(saved);
}
function setLuBandInfo(lu,next){
  const clean=AnyDLineup.normBandInfo(next);
  lu.bandInfo=clean;
  ls.set('lineupBandInfo',clean);
  saveLineups();
  return clean;
}
function luEffectiveFocus(lu){ return String((lu&&lu.focus)||'').trim(); }
function luEngineFilters(lu){
  const f=normLineupFilters(lu&&lu.filters);
  const out=[];
  for(const [k,,fk] of LU_FILTER_KEYS){
    if(!f[k].length) continue;
    const key=fk==='GROUPF'?(F('GROUPF')?'GROUPF':(F('GROUP')?'GROUP':null)):(F(fk)?fk:null);
    if(key) out.push({key, type:'values', values:f[k].slice(), exclude:false, scope:'both'});
  }
  return out;
}

function makeDefaultLineup(name){
  const em=luCardPrefs().emptyRowsMode||'trim';
  const defPer=(DS&&DS.span>=12)?{k:'lastyear'}:{k:'all'};
  return {
    id:'lu_'+uid(), name:name||'默认对阵阵容', title:'',
    axisMode:'fb_segg', colAxis:'fb_segg', subColAxis:'', rowAxis:'price',
    ladder:'step', priceConfig:{mode:'step', step:100, min:null, max:null},
    market:'ALL', period:defPer, focus:'', filters:normLineupFilters(null),
    axisPicks:{}, seedRule:{perCell:1, rankBy:'both'}, pickDenomMode:'market',
    bandInfo:luBandInfo(null), colOrder:{}, extraCols:{},
    hideEmptyRows:em!=='all', emptyRowsMode:em, items:[], updatedAt:new Date().toISOString(),
  };
}
function activeLineup(){
  if(!LINEUPS.length) LINEUPS=[makeDefaultLineup()];
  let cur=LINEUPS.find(x=>x.id===LINEUP_ACTIVE);
  if(!cur){ cur=LINEUPS[0]; LINEUP_ACTIVE=cur.id; }
  return cur;
}
function loadLineups(){
  const raw=ls.get('lineups',[]);
  const defPer=(DS&&DS.span>=12)?{k:'lastyear'}:{k:'all'};
  LINEUPS=Array.isArray(raw)&&raw.length?raw.filter(x=>x&&typeof x==='object'&&Array.isArray(x.items)).map(x=>{
    const pc=normPriceConfig(x.priceConfig, x.ladder);
    const colOrder={};
    if(x.colOrder&&typeof x.colOrder==='object'){
      for(const [k,v] of Object.entries(x.colOrder)) if(Array.isArray(v)&&v.length) colOrder[k]=v.map(String);
    }
    const extraCols={};
    if(x.extraCols&&typeof x.extraCols==='object'){
      for(const [k,v] of Object.entries(x.extraCols)) if(Array.isArray(v)&&v.length) extraCols[k]=[...new Set(v.map(String).filter(Boolean))];
    }
    const validAxes=new Set(AnyDLineup.LINEUP_AXES.map(a=>a.id));
    const colA=validAxes.has(x.colAxis)?x.colAxis:(validAxes.has(x.axisMode)?x.axisMode:'fb_segg');
    let rowA=validAxes.has(x.rowAxis)?x.rowAxis:'price';
    if(rowA===colA) rowA=colA==='price'?'group':'price';
    let subA=validAxes.has(x.subColAxis)?x.subColAxis:'';
    if(subA===colA||subA===rowA) subA='';
    return {
      id:x.id||'lu_'+uid(), name:String(x.name||'未命名对阵'), title:String(x.title||''),
      axisMode:colA, colAxis:colA, subColAxis:subA, rowAxis:rowA,
      ladder:pc.mode,
      priceConfig:pc,
      market:typeof x.market==='string'&&x.market?x.market:'ALL',
      period:x.period&&typeof x.period==='object'&&x.period.k?clone(x.period):clone(defPer),
      focus:typeof x.focus==='string'?x.focus.trim():'',
      filters:normLineupFilters(x.filters),
      axisPicks:normAxisPicks(x.axisPicks),
      seedRule:normSeedRule(x.seedRule),
      pickDenomMode:x.pickDenomMode==='picked'?'picked':'market',
      bandInfo:x.bandInfo?AnyDLineup.normBandInfo(x.bandInfo):null,
      colOrder,
      extraCols,
      hideEmptyRows:x.hideEmptyRows!==false,
      emptyRowsMode:['trim','hide','all'].includes(x.emptyRowsMode)?x.emptyRowsMode:undefined,
      items:x.items.filter(it=>it&&(Array.isArray(it.members)&&it.members.length||it.model)).map(it=>({
        id:it.id||'it_'+uid(), members:[...new Set((it.members||[it.model]).map(String).filter(Boolean))], name:String(it.name||''),
      })),
      updatedAt:x.updatedAt||new Date().toISOString(),
    };
  }):[];
  const savedAct=ls.get('lineupActive','');
  LINEUP_ACTIVE=LINEUPS.some(x=>x.id===savedAct)?savedAct:(LINEUPS[0]?.id||'');
  LINEUP_SEL.clear();
  LINEUP_LENSES.clear();
  LINEUP_SPOTLIGHT='';
  LINEUP_PK_ORDER=[];
  LINEUP_PK_HIDDEN.clear();
  updateLineupCount();
}
function saveLineups(){
  const cur=activeLineup(); cur.updatedAt=new Date().toISOString();
  ls.set('lineups',LINEUPS); ls.set('lineupActive',LINEUP_ACTIVE);
  updateLineupCount();
}
function updateLineupCount(){
  const el=$('#lineupCount'); if(!el) return;
  el.textContent='';
}
function lineupsContaining(model){
  if(!model) return [];
  return LINEUPS.filter(lu=>lu.items.some(it=>it.members.includes(model)));
}
function isInLineup(model){
  return lineupsContaining(model).length>0;
}
function toggleModelInLineup(luId,model,silent){
  if(!model) return false;
  if(!LINEUPS.length) LINEUPS=[makeDefaultLineup()];
  const target=LINEUPS.find(x=>x.id===luId)||activeLineup();
  const idx=target.items.findIndex(it=>it.members.includes(model));
  let added=false;
  if(idx>=0){
    const it=target.items[idx];
    it.members=it.members.filter(m=>m!==model);
    if(!it.members.length){ target.items.splice(idx,1); if(target.id===LINEUP_ACTIVE) LINEUP_SEL.delete(it.id); }
  }else{
    target.items.push({id:'it_'+uid(), members:[model], name:''});
    added=true;
  }
  target.updatedAt=new Date().toISOString();
  saveLineups();
  if(!silent) toast(added?`已加入「${target.name}」`:`已从「${target.name}」移出 ${model}`);
  if(!$('#lineupView')?.hidden&&target.id===LINEUP_ACTIVE) renderLineupTab();
  return added;
}
function toggleLineupModel(model,silent){
  return toggleModelInLineup(activeLineup().id, model, silent);
}
function addModelsToLineup(models,luId){
  if(!LINEUPS.length) LINEUPS=[makeDefaultLineup()];
  const target=(luId&&LINEUPS.find(x=>x.id===luId))||activeLineup();
  const existing=new Set(target.items.flatMap(it=>it.members));
  let added=0;
  for(const m of models){
    if(m&&!existing.has(m)){ target.items.push({id:'it_'+uid(), members:[m], name:''}); existing.add(m); added++; }
  }
  if(added){ target.updatedAt=new Date().toISOString(); saveLineups(); if(!$('#lineupView')?.hidden&&target.id===LINEUP_ACTIVE) renderLineupTab(); }
  return {added, target};
}
/* 加入对阵选择器：仅 1 个阵容直接一键切换；多个阵容时弹出目标阵容选择菜单 */
function openLineupAssignMenu(anchor,models,onDone){
  const isBatch=Array.isArray(models);
  const list=isBatch?models.filter(Boolean):[models].filter(Boolean);
  if(!list.length){ toast('暂无可加入型号'); return; }
  if(!LINEUPS.length) LINEUPS=[makeDefaultLineup()];
  if(LINEUPS.length<=1){
    const cur=LINEUPS[0];
    if(isBatch){
      const {added}=addModelsToLineup(list,cur.id);
      toast(added?`已将 ${added} 款型号加入「${cur.name}」`:`所选型号均已在「${cur.name}」中`);
    }else{
      toggleModelInLineup(cur.id,list[0],false);
    }
    if(onDone) onDone();
    return;
  }
  const p=openPop(anchor);
  const drawMenu=()=>{
    p.innerHTML='';
    p.append(h('div',{class:'pop-h'},isBatch?`加入 ${list.length} 款型号到对阵`:`将 ${list[0]} 加入到对阵`));
    const body=h('div',{class:'pop-b lu-assign-list'});
    LINEUPS.forEach(lu=>{
      const has=!isBatch&&lu.items.some(it=>it.members.includes(list[0]));
      const row=h('button',{type:'button',class:'item lu-assign-item'+(has?' on':''),onclick:()=>{
        if(isBatch){
          const {added}=addModelsToLineup(list,lu.id);
          closePop();
          toast(added?`已将 ${added} 款加入「${lu.name}」`:`所选型号均已在「${lu.name}」中`);
          if(onDone) onDone();
        }else{
          toggleModelInLineup(lu.id,list[0],false);
          drawMenu();
          if(onDone) onDone();
        }
      }},
        h('span',{class:'lu-as-chk'},isBatch?'＋':(has?'✓':'')),
        h('span',{class:'lu-as-name'},lu.name),
        h('span',{class:'lu-as-cnt'},`${lu.items.length} 系列`));
      body.append(row);
    });
    const foot=h('div',{class:'pop-f lu-assign-foot'},
      h('button',{type:'button',class:'btn sm',onclick:()=>{
        closePop();
        setTimeout(()=>openLineupPromptPop(anchor,{
          title:'新建对阵阵容并加入',
          value:`新对阵 ${LINEUPS.length+1}`,
          placeholder:'输入阵容名称',
          confirmLabel:'创建并加入',
          onSubmit:n=>{
            luPushUndo('新建对阵阵容');
            const nl=makeDefaultLineup(n);
            LINEUPS.push(nl);
            const {added}=addModelsToLineup(list,nl.id);
            LINEUP_ACTIVE=nl.id;
            saveLineups();
            luToastUndo(`已新建「${nl.name}」并加入 ${added} 款型号`);
            if(onDone) onDone();
          },
        }),0);
      }},'＋ 新建对阵并加入'));
    p.append(body,foot);
    placePop(p,anchor);
  };
  drawMenu();
}

/* ---------- 数据提取（对阵页与分析页完全解耦：独立市场、日期、细分类别筛选与关注对象） ---------- */
function luEffectiveMarket(lu){
  const m=lu&&typeof lu.market==='string'&&lu.market?lu.market:'ALL';
  const C=mktCol();
  if(!C||m==='ALL') return 'ALL';
  return C.labels.includes(m)?m:'ALL';
}
function luEffectivePeriod(lu){
  if(lu&&lu.period&&lu.period.k) return lu.period;
  return (DS&&DS.span>=12)?{k:'lastyear'}:{k:'all'};
}
function luIsIndependent(){ return true; }
function luMarketText(lu){
  const m=luEffectiveMarket(lu), C=mktCol();
  if(!C) return '全市场';
  if(m==='ALL') return C.labels.length===1?C.labels[0]:'全部市场';
  return C.labels.includes(m)?m:'全部市场';
}
function luPeriodText(lu){ return periodText(...resolvePeriod(luEffectivePeriod(lu))); }
function withLineupScope(lu,fn,opt){
  opt=opt||{};
  const wantMkt=luEffectiveMarket(lu), prevMkt=CUR_MKT, changed=wantMkt!==prevMkt;
  if(changed){ CUR_MKT=wantMkt; RANKS.clear(); }
  try{
    const cfg=Object.assign(clone(DEFAULT),{
      period:luEffectivePeriod(lu),
      measure:'units',
      filters:opt.ignoreFilters?[]:luEngineFilters(lu),
    });
    return fn(cfg);
  }finally{
    if(changed){ CUR_MKT=prevMkt; RANKS.clear(); }
  }
}

function luInfoCached(model,lu){
  const mkt=luEffectiveMarket(lu);
  const sig=`${DATA_CONTENT_HASH}|${mkt}|${RULE_HASH_CACHE}`;
  if(LU_INFO_CACHE.sig!==sig){ LU_INFO_CACHE.sig=sig; LU_INFO_CACHE.map.clear(); }
  if(!LU_INFO_CACHE.map.has(model)){
    const inf=withLineupScope(lu,()=>modelInfo(model),{ignoreFilters:true});
    LU_INFO_CACHE.map.set(model, inf);
  }
  return LU_INFO_CACHE.map.get(model);
}

function luBuildCurrentMatrix(lu){
  return withLineupScope(lu,cfg=>{
    const mr=modelRank(cfg,[]);
    if(!mr) return {mr:null, matrix:null, hiddenCount:0, hiddenModels:[]};
    const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
    const focusVal=luEffectiveFocus(lu);
    const pc=luPriceSpec(lu);
    const bi=luBandInfo(lu);
    const matrix=AnyDLineup.buildMatrix(lu.items, mr.rows, {
      axisMode:colA,
      colAxis:colA,
      subColAxis:subA,
      rowAxis:rowA,
      pickColKeys:luAxisPicksFor(lu,colA),
      pickSubKeys:subA?luAxisPicksFor(lu,subA):[],
      pickRowKeys:luAxisPicksFor(lu,rowA),
      pickDenomMode:luPickDenomMode(lu),
      bandInfo:bi,
      ladder:pc.mode,
      priceConfig:pc,
      rulesetBands:RULESET&&RULESET.priceBands,
      hideEmptyRows:lu.hideEmptyRows,
      emptyRowsMode:luEmptyRowsMode(lu),
      focusValue:focusVal,
      colOrder:lu.colOrder&&lu.colOrder[luColOrderKey(lu)],
      extraColKeys:luExtraColsFor(lu),
      enrichFn:m=>{ const inf=luInfoCached(m,lu); return inf?inf.attr:{}; },
      photoFn:(m,b)=>luGetModelPhoto(m,b),
    });
    const shownModels=new Set(matrix.cards.flatMap(c=>c.members));
    const totalSavedModels=new Set(lu.items.flatMap(it=>it.members));
    const hiddenModels=[];
    totalSavedModels.forEach(m=>{ if(!shownModels.has(m)) hiddenModels.push(m); });
    return {mr, matrix, hiddenCount:hiddenModels.length, hiddenModels};
  });
}

function luScopeText(lu){
  lu=lu||activeLineup();
  const parts=[luMarketText(lu), luPeriodText(lu)];
  const f=normLineupFilters(lu.filters);
  for(const [k,lbl] of LU_FILTER_KEYS){
    if(f[k].length) parts.push(`${lbl}=${f[k].slice(0,2).join('/')}${f[k].length>2?`+${f[k].length-2}`:''}`);
  }
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  let hasPick=false;
  for(const ax of [colA, subA, rowA].filter(Boolean)){
    const pks=luAxisPicksFor(lu,ax);
    if(pks.length){
      hasPick=true;
      parts.push(`对阵${AnyDLineup.axisLabelOf(ax)}=${pks.slice(0,3).join('/')}${pks.length>3?`+${pks.length-3}`:''}`);
    }
  }
  if(hasPick&&luPickDenomMode(lu)==='picked') parts.push('分母:所选合计');
  const foc=luEffectiveFocus(lu);
  if(foc) parts.push(`关注:${foc}`);
  return parts.filter(Boolean).join(' · ');
}
function luDefaultTitle(lu){
  lu=lu||activeLineup();
  const f=normLineupFilters(lu.filters);
  const foc=luEffectiveFocus(lu);
  const segTag=f.seg.length?f.seg.slice(0,2).join('/'):(f.segg.length?f.segg.slice(0,2).join('/'):(f.fb.length?f.fb.join('/'):''));
  const who=foc||(f.group.length?f.group.slice(0,2).join('·'):(f.brand.length?f.brand.slice(0,2).join('·'):luMarketText(lu)));
  return `${who}${segTag?' '+segTag:''} 产品阵容对阵（${luPeriodText(lu)}）`;
}

/* ---------- 系列操作：合并 / 拖拽合系列 / 拆分 / 改名 / 隐藏排查 / 格子直选 / 自动初选 ---------- */
function luMergeSelected(){
  const lu=activeLineup();
  const selIds=[...LINEUP_SEL];
  if(selIds.length<2){ toast('请先勾选至少 2 张要合并为同一系列的卡片'); return; }
  const picked=lu.items.filter(it=>LINEUP_SEL.has(it.id));
  if(picked.length<2) return;
  luPushUndo(`合并 ${picked.length} 张卡片`);
  const members=[...new Set(picked.flatMap(it=>it.members))];
  const firstIdx=lu.items.findIndex(it=>LINEUP_SEL.has(it.id));
  const keep=lu.items.filter(it=>!LINEUP_SEL.has(it.id));
  const merged={id:'it_'+uid(), members, name:''};
  keep.splice(firstIdx,0,merged);
  lu.items=keep;
  LINEUP_SEL.clear();
  saveLineups();
  luToastUndo(`已合并 ${members.length} 款型号为系列：${AnyDLineup.abbrevSeriesName(members)}`);
  renderLineupTab();
}
function luMergePair(fromId,toId){
  if(!fromId||!toId||fromId===toId) return false;
  const lu=activeLineup();
  const fromIdx=lu.items.findIndex(it=>it.id===fromId);
  const toIdx=lu.items.findIndex(it=>it.id===toId);
  if(fromIdx<0||toIdx<0) return false;
  luPushUndo('拖拽合并系列');
  const target=lu.items[toIdx], source=lu.items[fromIdx];
  const members=[...new Set([...target.members, ...source.members])];
  const merged={id:'it_'+uid(), members, name:target.name||''};
  const next=lu.items.filter(it=>it.id!==fromId&&it.id!==toId);
  const insertAt=fromIdx<toIdx?toIdx-1:toIdx;
  next.splice(Math.max(0,insertAt),0,merged);
  lu.items=next;
  LINEUP_SEL.delete(fromId);
  LINEUP_SEL.delete(toId);
  LINEUP_PK_HIDDEN.delete(fromId);
  LINEUP_PK_HIDDEN.delete(toId);
  saveLineups();
  luToastUndo(`已合并 ${members.length} 款型号为系列：${AnyDLineup.abbrevSeriesName(members)}`);
  renderLineupTab();
  return true;
}
function luUnmergeItem(id){
  const lu=activeLineup();
  const idx=lu.items.findIndex(it=>it.id===id);
  if(idx<0||lu.items[idx].members.length<=1) return;
  luPushUndo('拆分合并系列');
  const members=lu.items[idx].members.slice();
  const split=members.map(m=>({id:'it_'+uid(), members:[m], name:''}));
  lu.items.splice(idx,1,...split);
  LINEUP_SEL.delete(id);
  LINEUP_PK_HIDDEN.delete(id);
  saveLineups();
  luToastUndo(`已拆分为 ${members.length} 张独立型号卡`);
  renderLineupTab();
}
function luRenameItem(card,anchor){
  const lu=activeLineup();
  const it=lu.items.find(x=>x.id===card.id); if(!it) return;
  openLineupPromptPop(anchor,{
    title:'自定义系列显示名称',
    value:it.name||card.displayName,
    placeholder:card.displayName,
    hint:'留空并确定则恢复自动按同平台后缀缩写',
    confirmLabel:'保存',
    allowEmpty:true,
    onSubmit:val=>{
      const clean=val.trim();
      if(clean===(it.name||'')) return;
      luPushUndo('修改系列名称');
      it.name=clean;
      saveLineups();
      renderLineupTab();
      luToastUndo(clean?`已改名为「${clean}」`:'已恢复自动系列简称');
    },
  });
}
function luRemoveSelected(){
  const lu=activeLineup();
  const n=LINEUP_SEL.size; if(!n) return;
  luPushUndo(`移除 ${n} 个系列`);
  lu.items=lu.items.filter(it=>!LINEUP_SEL.has(it.id));
  LINEUP_SEL.clear();
  saveLineups();
  luToastUndo(`已移除 ${n} 个系列`);
  renderLineupTab();
}
function luRemoveItem(id){
  const lu=activeLineup();
  const hit=lu.items.find(it=>it.id===id); if(!hit) return;
  luPushUndo(`移出 ${hit.name||AnyDLineup.abbrevSeriesName(hit.members)}`);
  lu.items=lu.items.filter(it=>it.id!==id);
  LINEUP_SEL.delete(id);
  LINEUP_PK_HIDDEN.delete(id);
  saveLineups();
  renderLineupTab();
  luToastUndo(`已移出 ${hit.name||AnyDLineup.abbrevSeriesName(hit.members)}`);
}
function luRemoveHiddenModels(lu,hiddenModels){
  lu=lu||activeLineup();
  const drop=new Set(hiddenModels||[]);
  if(!drop.size) return 0;
  luPushUndo(`清理 ${drop.size} 款不在当前范围的型号`);
  let removed=0;
  const next=[];
  lu.items.forEach(it=>{
    const kept=it.members.filter(m=>{ if(drop.has(m)){ removed++; return false; } return true; });
    if(kept.length) next.push(Object.assign({},it,{members:kept}));
  });
  lu.items=next;
  saveLineups();
  renderLineupTab();
  luToastUndo(`已清理 ${removed} 款不在当前范围的型号`);
  return removed;
}
function openLineupHiddenPop(anchor,lu,hiddenModels){
  const p=openPop(anchor,'wide lu-hidden-pop');
  p.innerHTML='';
  const list=hiddenModels||[];
  p.append(
    h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,`${list.length} 款不在当前统计范围`),
      h('span',{class:'lu-exp-meta'},luMarketText(lu))),
    h('div',{class:'pop-b lu-sp-body'},
      h('div',{class:'lu-inline-pop-hint'},'这些型号已保存在本阵容中，但在当前市场、日期或分析页筛选条件下暂无销量记录，因此暂时隐藏。'),
      h('div',{class:'lu-hidden-list'},...list.slice(0,30).map(m=>h('span',{class:'lu-hidden-tag'},m)),
        list.length>30?h('span',{class:'lu-hidden-tag more'},`+${list.length-30} 款`):null)),
    h('div',{class:'pop-f lu-inline-pop-acts'},
      h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ closePop(); const sb=$('#luScopeBtn'); if(sb) openLineupScopePop(sb,lu); }},'调整市场/日期'),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'btn sm danger-ghost',onclick:()=>{ closePop(); luRemoveHiddenModels(lu,list); }},`清理这 ${list.length} 款`)));
  placePop(p,anchor);
}
function openLineupCellPicker(anchor,lu,mr,col,row,bands){
  if(!mr||!col||!row) return;
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const isRowObj=!!(row&&typeof row==='object'&&row.band&&row.rowKey!=null);
  const bandObj=isRowObj?row.band:row;
  const rowLbl=luBandLabel(bandObj);
  const colFullLbl=col.superGroup?`${col.superGroup} › ${col.label}`:col.label;
  const p=openPop(anchor,'wide lu-cell-pick');
  const draw=()=>{
    p.innerHTML='';
    const inSet=new Set(lu.items.flatMap(it=>it.members));
    const cands=mr.rows.filter(r=>{
      const cm=AnyDLineup.compositeColMetaOf(r,colA,subA,bands);
      if(cm.key!==col.key) return false;
      if(isRowObj){
        const rm=AnyDLineup.axisMetaOf(r,rowA,bands);
        return rm.key===row.rowKey;
      }
      return AnyDLineup.matchPriceBand(r.asp,[bandObj])===0;
    }).sort((a,b)=>(b.u||0)-(a.u||0));
    const top=cands.slice(0,20);
    p.append(
      h('div',{class:'pop-h lu-pp-hd'},
        h('span',null,`${colFullLbl} · ${rowLbl}`),
        h('span',{class:'lu-exp-meta'},`${cands.length} 款可选`)));
    const body=h('div',{class:'pop-b lu-cell-pick-list'});
    if(!top.length){
      body.append(h('div',{class:'lu-inline-pop-hint'},'该横纵交叉格在当前筛选范围内暂无有销量的型号，可放宽分类筛选或打开全量选型库查看。'));
    }else{
      top.forEach(r=>{
        const has=inSet.has(r.model);
        const btn=h('button',{
          type:'button',
          class:'lu-cell-pick-item'+(has?' on':''),
          onclick:()=>{
            if(has){ toast(`「${r.model}」已在当前阵容中`); return; }
            luPushUndo(`补入 ${r.model}`);
            lu.items.push({id:'it_'+uid(), members:[r.model], name:''});
            saveLineups();
            closePop();
            renderLineupTab();
            luToastUndo(`已将 ${r.brand?r.brand+' ':''}${r.model} 补入 ${colFullLbl} · ${rowLbl}`);
          },
        },
          h('span',{class:'lu-cpk-main'},
            h('b',null,r.model),
            h('small',null,`${r.brand||'—'} · ${fmt(r.asp,'eur0')}`)),
          h('span',{class:'lu-cpk-stat'},
            h('em',null,`${AnyDLineup.formatUnitsShort(r.u)} 台`),
            h('i',{class:'lu-cpk-act'},has?'已在':'＋ 补入')));
        body.append(btn);
      });
    }
    p.append(body,
      h('div',{class:'pop-f lu-inline-pop-acts'},
        h('span',{class:'lu-inline-pop-hint'},'按当前范围销量排序，点一下即落位'),
        h('span',{class:'sp'}),
        h('button',{type:'button',class:'link',onclick:()=>{ closePop(); openLineupPicker(); }},'打开全量选型库 →')));
    placePop(p,anchor);
  };
  draw();
}
function luAutoSeed(perCell,rankBy,opt){
  opt=opt||{};
  const lu=activeLineup();
  const mr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
  if(!mr||!mr.rows.length){
    if(opt.preserveOnEmpty){
      LINEUP_STALE_BANNER=null;
      saveLineups();
      renderLineupTab();
      toast(opt.emptyText||'当前筛选范围没有可用型号');
      return;
    }
    toast('当前筛选范围没有可用型号');
    return;
  }
  const rule=luSeedRule(lu);
  const pcNum=Math.max(1,Math.min(4,Number(perCell!=null?perCell:rule.perCell)||1));
  const rk=['units','eur','both'].includes(rankBy)?rankBy:rule.rankBy;
  if(!opt.keepRule) lu.seedRule=normSeedRule({perCell:pcNum,rankBy:rk});
  const pc=luPriceSpec(lu);
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu), foc=luEffectiveFocus(lu);
  const hasSuperFilter=luAxisFiltered(lu,colA), hasSubFilter=subA?luAxisFiltered(lu,subA):false;
  const pickColKeys=luAxisPicksFor(lu,colA), pickSubKeys=subA?luAxisPicksFor(lu,subA):[], pickRowKeys=luAxisPicksFor(lu,rowA);
  if(opt.fillOnly&&lu.items.length){
    const {matrix}=luBuildCurrentMatrix(lu);
    const excludeCells=new Set();
    const includeCols=new Set();
    const includeSuperCols=new Set();
    const includeRows=new Set();
    if(matrix&&matrix.cols){
      matrix.cols.forEach(c=>{ if(c.superKey) includeSuperCols.add(c.superKey); });
    }
    if(matrix&&matrix.cards){
      matrix.cards.forEach(c=>{
        excludeCells.add(`${c.colKey}@@${c.rowKey}`);
        includeCols.add(c.colKey);
        includeRows.add(c.rowKey);
      });
    }
    const excludeModels=new Set(lu.items.flatMap(it=>it.members));
    const picked=AnyDLineup.autoPickTopPerCell(mr.rows,{
      axisMode:colA, colAxis:colA, subColAxis:subA, rowAxis:rowA, ladder:pc.mode, priceConfig:pc, rulesetBands:RULESET&&RULESET.priceBands,
      bands:matrix&&matrix.bands, includeCols, includeSuperCols, includeRows, excludeCells, excludeModels,
      pickColKeys, pickSubKeys, pickRowKeys,
      hasSuperFilter, hasSubFilter,
      perCell:pcNum, rankBy:rk, focusValue:foc,
    });
    LINEUP_STALE_BANNER=null;
    if(!picked.length){
      if(opt.skipUndo){
        saveLineups(); renderLineupTab();
        luToastUndo(opt.toastText||'已更新定向对阵设置（保留原有阵容）');
      }else{
        toast('当前矩阵已无更多可补齐的空缺格');
      }
      return;
    }
    if(!opt.skipUndo) luPushUndo(`补齐 ${picked.length} 个空缺格`);
    picked.forEach(p=>lu.items.push({id:'it_'+uid(), members:p.members, name:''}));
    saveLineups();
    renderLineupTab();
    luToastUndo(opt.toastText||`已保留原有阵容并补齐 ${picked.length} 个空缺格`);
    return;
  }
  if(!opt.skipUndo){
    if(lu.items.length) luPushUndo('自动选品替换');
    else luPushUndo('一键生成阵容');
  }
  const picked=AnyDLineup.autoPickTopPerCell(mr.rows,{
    axisMode:colA, colAxis:colA, subColAxis:subA, rowAxis:rowA, ladder:pc.mode, priceConfig:pc, rulesetBands:RULESET&&RULESET.priceBands,
    pickColKeys, pickSubKeys, pickRowKeys,
    hasSuperFilter, hasSubFilter,
    perCell:pcNum, rankBy:rk, focusValue:foc,
  });
  LINEUP_STALE_BANNER=null;
  if(opt.preserveOnEmpty&&!picked.length){
    saveLineups();
    renderLineupTab();
    if(!opt.silent) luToastUndo(opt.emptyText||`${opt.toastText||'已更新维度'}（当前限定下暂无可自动选入的型号）`);
    return;
  }
  lu.items=picked.map(p=>({id:'it_'+uid(), members:p.members, name:''}));
  LINEUP_SEL.clear();
  LINEUP_LENSES.clear();
  LINEUP_SPOTLIGHT='';
  LINEUP_PK_ORDER=[];
  LINEUP_PK_HIDDEN.clear();
  saveLineups();
  renderLineupTab();
  if(!opt.silent){
    luToastUndo(opt.toastText||(subA
      ?`已按三维（${AnyDLineup.axisLabelOf(colA)}×${AnyDLineup.axisLabelOf(subA)}×${AnyDLineup.axisLabelOf(rowA)}）生成 ${lu.items.length} 个型号（每格 Top ${pcNum} · ${luRankByLabel(rk)}）`
      :`已按当前规则生成 ${lu.items.length} 个主力型号（每格 Top ${pcNum} · ${luRankByLabel(rk)}）`));
  }
}

/* 维度或细分类切换后的智能刷新：无手工合并/改名则自动按现行规则重生成；有手工编辑则保护原卡片并弹出轻横幅 */
function luAfterDimensionChange(lu,reason,opt){
  opt=opt||{};
  LINEUP_SEL.clear();
  LINEUP_PK_ORDER=[];
  LINEUP_PK_HIDDEN.clear();
  const rule=luSeedRule(lu);
  if(!lu.items.length){
    if(opt.seedWhenEmpty){
      luAutoSeed(rule.perCell,rule.rankBy,{skipUndo:true,keepRule:true,preserveOnEmpty:true,toastText:`${reason}，已自动生成每格 Top ${rule.perCell}`});
    }else{
      LINEUP_STALE_BANNER=null;
      saveLineups();
      renderLineupTab();
      luToastUndo(reason);
    }
    return;
  }
  if(!luHasManualEdits(lu)){
    luAutoSeed(rule.perCell,rule.rankBy,{
      skipUndo:true,
      keepRule:true,
      preserveOnEmpty:true,
      toastText:`${reason}，已自动刷新为每格 Top ${rule.perCell}`,
      emptyText:`${reason}（当前范围暂无匹配型号）`,
    });
    return;
  }
  LINEUP_STALE_BANNER={luId:lu.id, reason:String(reason||'维度或分类已切换')};
  saveLineups();
  renderLineupTab();
  luToastUndo(`${reason}（检测到手工合并/改名，已保留原卡片）`);
}

function openLineupPicker(){
  const lu=activeLineup();
  const mr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
  if(!mr||!mr.rows.length){ toast('当前筛选范围没有可选型号'); return; }
  const box=$('#modalBody'); disposeCharts(box); $('#modal .modal-box').classList.add('xl'); box.innerHTML='';
  const q=h('input',{class:'inp',placeholder:'搜索型号 / 品牌 / 集团 / 分类（空格分隔多个词）',style:'flex:1;min-width:220px'});
  const cnt=h('span',{class:'cnt'});
  const list=h('div',{class:'table-wrap',style:'max-height:58vh;margin-top:8px'});
  let curRows=[];
  const draw=()=>{
    const inSet=new Set(lu.items.flatMap(it=>it.members));
    const toks=q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    curRows=toks.length?mr.rows.filter(r=>{ const hay=`${r.model} ${r.brand} ${r.group} ${r.seg} ${r.segg||''} ${r.fb||''}`.toLowerCase(); return toks.every(t=>hay.includes(t)); }):mr.rows;
    cnt.textContent=`匹配 ${nf0.format(curRows.length)} 款 · 已在阵容 ${inSet.size} 款`;
    const top=curRows.slice(0,150);
    const tbl=h('table',{class:'tbl'});
    tbl.innerHTML=`<thead><tr><th style="width:36px">选</th><th>#</th><th class="l">型号</th><th class="l">品牌</th><th class="l">分类</th><th>F/B</th><th>均价</th><th>销量</th><th>销售额</th></tr></thead>`;
    const tb=h('tbody');
    top.forEach(r=>{
      const on=inSet.has(r.model);
      const cb=h('input',{type:'checkbox',checked:on});
      const tr=h('tr',{class:on?'sel':''},
        h('td',null,cb),
        h('td',null,String(r.rankU)),
        h('td',{class:'l'},h('b',null,r.model)),
        h('td',{class:'l'},r.brand||'—'),
        h('td',{class:'l'},r.seg||'—'),
        h('td',null,r.fb||'—'),
        h('td',null,fmt(r.asp,'eur0')),
        h('td',null,fmt(r.u,'int')),
        h('td',null,fmt(r.e,'eur')));
      const flip=()=>{ toggleLineupModel(r.model,true); draw(); };
      cb.onchange=flip;
      tr.onclick=e=>{ if(e.target!==cb) flip(); };
      tb.append(tr);
    });
    tbl.append(tb);
    list.innerHTML=''; list.append(tbl);
  };
  q.oninput=draw;
  const bar=h('div',{class:'mtool'},q,
    h('button',{class:'btn sm',onclick:()=>{ const {added}=addModelsToLineup(curRows.slice(0,12).map(r=>r.model),lu.id); toast(added?`已批量加入前 ${added} 款型号`:'前 12 款均已在阵容中'); draw(); }},'＋ 加入当前前 12'),
    cnt);
  box.append(h('h2',null,'挑选型号加入对阵'),h('p',{class:'note'},`当前范围：${luScopeText(lu)}`),bar,list,
    h('div',{style:'display:flex;justify-content:flex-end;margin-top:10px'},h('button',{class:'btn primary',onclick:()=>closeModal()},'完成')));
  MODAL_ON_CLOSE=()=>{ if(!$('#lineupView')?.hidden) renderLineupTab(); };
  draw();
  $('#modal').hidden=false;
  setTimeout(()=>q.focus(),30);
}

/* ---------- 独立顶层大图放大灯箱 + 多视角切换（按需加载 Tier-2 高清 Blob，关闭自动释放） ---------- */
const LB_STATE={
  open:false, model:'', brand:'', fallbackUrl:'',
  activeId:'', armedId:'', armedLabel:'', aliasPanelOpen:false,
  zoom:1, panX:0, panY:0,
  onChanged:null, onKey:null, onPaste:null, loadSeq:0,
};
function closeModelPhotoLightbox(){
  const root=$('#photoLightbox');
  if(root){ root.hidden=true; root.innerHTML=''; }
  if(LB_STATE.onKey&&typeof document!=='undefined'&&document.removeEventListener){
    document.removeEventListener('keydown',LB_STATE.onKey);
    LB_STATE.onKey=null;
  }
  if(LB_STATE.onPaste&&typeof document!=='undefined'&&document.removeEventListener){
    document.removeEventListener('paste',LB_STATE.onPaste);
    LB_STATE.onPaste=null;
  }
  LB_STATE.open=false;
  LB_STATE.armedId='';
  LB_STATE.armedLabel='';
  LB_STATE.aliasPanelOpen=false;
  LB_STATE.zoom=1;
  LB_STATE.panX=0;
  LB_STATE.panY=0;
  luRevokePhotoCache();
}
function openModelPhotoLightbox(info,opt){
  opt=opt||{};
  const root=$('#photoLightbox');
  if(!root||!info||!info.model) return;
  closeModelPhotoLightbox();
  LB_STATE.open=true;
  LB_STATE.model=String(info.model);
  LB_STATE.brand=String(info.brand||'');
  LB_STATE.fallbackUrl=String(info.fallbackUrl||info.image||'');
  LB_STATE.onChanged=typeof info.onChanged==='function'?info.onChanged:(typeof opt.onChanged==='function'?opt.onChanged:null);
  LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0;
  LB_STATE.armedId=opt.armViewId||'';
  LB_STATE.armedLabel=opt.armViewLabel||'';
  LB_STATE.aliasPanelOpen=false;
  const initEntry=luGetModelPhotoEntry(LB_STATE.model);
  LB_STATE.activeId=opt.viewId||(initEntry&&initEntry.coverViewId)||(initEntry&&initEntry.views[0]&&initEntry.views[0].id)||'closed';

  const notifyChanged=()=>{
    if(!$('#lineupView')?.hidden) renderLineupTab();
    if(typeof LB_STATE.onChanged==='function'){ try{ LB_STATE.onChanged(); }catch{} }
  };
  const nextCustomView=()=>{
    const existing=new Set(luGetModelPhotoViews(LB_STATE.model).map(v=>v.id));
    let n=2;
    while(existing.has('view_'+n)) n++;
    return {id:'view_'+n, label:'视角 '+n};
  };
  const saveViewBlob=async (blob,vid,vlbl,opts)=>{
    if(!blob) return;
    try{
      const rawK=AnyDLineup.normModelKey(LB_STATE.model);
      const isAlias=!!(rawK&&MODEL_PHOTOS[rawK]&&MODEL_PHOTOS[rawK].aliasOf);
      const curEnt=luGetModelPhotoEntry(LB_STATE.model);
      const saveModel=isAlias&&curEnt&&curEnt.model?curEnt.model:LB_STATE.model;
      const saveBrand=isAlias&&curEnt&&curEnt.brand?curEnt.brand:LB_STATE.brand;
      const comp=await luCompressImageBlob(blob,{maxSide:480,hiResMaxSide:1280,trimWhite:LU_PHOTO_TRIM_WHITE});
      await luSetModelPhotoView(saveModel,saveBrand,vid,vlbl,comp,Object.assign({source:'lightbox'},opts||{}));
      LB_STATE.activeId=vid;
      LB_STATE.armedId='';
      LB_STATE.armedLabel='';
      LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0;
      toast(`已保存「${saveModel} · ${luPhotoViewLabel(vid,vlbl)}」${isAlias?'（已同步给全部同系共享型号）':''}`);
      notifyChanged();
      draw();
    }catch(err){
      toast('图片处理失败：'+(err&&err.message||err));
    }
  };
  const stepView=dir=>{
    const views=luGetModelPhotoViews(LB_STATE.model);
    if(views.length<2) return;
    const i=Math.max(0,views.findIndex(v=>v.id===LB_STATE.activeId));
    const next=views[(i+dir+views.length)%views.length];
    LB_STATE.activeId=next.id;
    LB_STATE.armedId='';
    LB_STATE.armedLabel='';
    LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0;
    draw();
  };
  let stageImg=null, zoomReadout=null;
  const applyTransform=()=>{
    if(LB_STATE.zoom<=1){ LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0; }
    if(stageImg){
      stageImg.style.transform=`translate(${Math.round(LB_STATE.panX)}px,${Math.round(LB_STATE.panY)}px) scale(${LB_STATE.zoom})`;
      stageImg.classList.toggle('zoomed',LB_STATE.zoom>1);
    }
    if(zoomReadout) zoomReadout.textContent=Math.round(LB_STATE.zoom*100)+'%';
  };
  const setZoom=z=>{
    LB_STATE.zoom=Math.max(1,Math.min(3,Math.round(z*100)/100));
    applyTransform();
  };

  LB_STATE.onKey=e=>{
    if(!LB_STATE.open) return;
    const t=e.target;
    const editing=t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable);
    if(editing) return;
    if(e.key==='ArrowLeft'){ e.preventDefault(); stepView(-1); return; }
    if(e.key==='ArrowRight'){ e.preventDefault(); stepView(1); return; }
    if(e.key==='+'||e.key==='='){ e.preventDefault(); setZoom(LB_STATE.zoom+0.35); return; }
    if(e.key==='-'||e.key==='_'){ e.preventDefault(); setZoom(LB_STATE.zoom-0.35); return; }
    if(e.key==='0'){ e.preventDefault(); setZoom(1); return; }
  };
  LB_STATE.onPaste=e=>{
    if(!LB_STATE.open) return;
    const items=e.clipboardData&&e.clipboardData.items;
    if(!items) return;
    for(const it of items){
      if(it.type&&it.type.startsWith('image/')){
        const f=it.getAsFile&&it.getAsFile();
        if(f){
          e.preventDefault();
          const vid=LB_STATE.armedId||LB_STATE.activeId||'closed';
          const vlbl=LB_STATE.armedLabel||luPhotoViewLabel(vid);
          saveViewBlob(f,vid,vlbl);
          return;
        }
      }
    }
  };
  if(typeof document!=='undefined'&&document.addEventListener){
    document.addEventListener('keydown',LB_STATE.onKey);
    document.addEventListener('paste',LB_STATE.onPaste);
  }

  const draw=()=>{
    if(!LB_STATE.open) return;
    root.innerHTML='';
    stageImg=null;
    const entry=luGetModelPhotoEntry(LB_STATE.model);
    const views=entry?entry.views:[];
    const coverId=entry?entry.coverViewId:'closed';
    if(!LB_STATE.armedId&&views.length&&!views.some(v=>v.id===LB_STATE.activeId)){
      LB_STATE.activeId=views[0].id;
    }
    const isArmed=!!LB_STATE.armedId||(!views.length&&!LB_STATE.fallbackUrl);
    const curView=views.find(v=>v.id===LB_STATE.activeId)||null;
    const curIdx=curView?views.indexOf(curView):-1;
    const viewTitle=isArmed
      ?`添加「${LB_STATE.armedLabel||luPhotoViewLabel(LB_STATE.armedId||'closed')}」`
      :(curView?curView.label:'产品实物图');
    const searchQ=LB_STATE.armedId==='open'||(!isArmed&&LB_STATE.activeId==='open')
      ?luSearchPhotoUrl(LB_STATE.brand,LB_STATE.model+' open door')
      :luSearchPhotoUrl(LB_STATE.brand,LB_STATE.model);

    const replaceInp=h('input',{type:'file',accept:'image/*',hidden:true});
    replaceInp.onchange=()=>{
      const f=replaceInp.files&&replaceInp.files[0];
      replaceInp.value='';
      if(!f) return;
      const vid=isArmed?(LB_STATE.armedId||'closed'):(LB_STATE.activeId||'closed');
      const vlbl=isArmed?(LB_STATE.armedLabel||luPhotoViewLabel(vid)):(curView?curView.label:luPhotoViewLabel(vid));
      saveViewBlob(f,vid,vlbl,{asCover:vid===coverId});
    };

    const rawKey=AnyDLineup.normModelKey(LB_STATE.model);
    const rawRec=rawKey&&MODEL_PHOTOS[rawKey];
    const isAliasModel=!!(rawRec&&rawRec.aliasOf);
    const canonModel=(entry&&entry.model)||LB_STATE.model;
    const aliases=entry?luGetPhotoAliasesOf(canonModel):[];
    zoomReadout=h('span',{class:'lb-zoom-val'},Math.round(LB_STATE.zoom*100)+'%');
    const head=h('div',{class:'lb-hd'},
      h('div',{class:'lb-title'},
        h('b',null,`${LB_STATE.brand?LB_STATE.brand+' ':''}${LB_STATE.model}`),
        h('span',{class:'lb-vbadge'},viewTitle),
        views.length>0&&!isArmed?h('span',{class:'lb-cnt'},`${curIdx+1} / ${views.length}`):null,
        isAliasModel?h('span',{class:'lb-alias-from'},`共享自 ${canonModel}`):null,
        isAliasModel?h('button',{type:'button',class:'btn sm ghost',title:'解除与原型号的共享关系，之后可单独配图',onclick:async()=>{
          await luUnbindPhotoAlias(LB_STATE.model);
          toast(`已解除「${LB_STATE.model}」的图库共享`);
          notifyChanged();
          closeModelPhotoLightbox();
        }},'解除共享'):null),
      h('div',{class:'lb-hd-r'},
        !isArmed?h('div',{class:'lb-zoom-bar',role:'group','aria-label':'图片缩放'},
          h('button',{type:'button',class:'btn sm ghost',title:'缩小 (-)',onclick:()=>setZoom(LB_STATE.zoom-0.35)},'−'),
          zoomReadout,
          h('button',{type:'button',class:'btn sm ghost',title:'放大 (+)',onclick:()=>setZoom(LB_STATE.zoom+0.35)},'+'),
          h('button',{type:'button',class:'btn sm ghost',title:'复位 100% (0)',onclick:()=>setZoom(1)},'复位')):null,
        h('button',{type:'button',class:'lb-close',title:'关闭 (Esc)','aria-label':'关闭大图预览',onclick:closeModelPhotoLightbox},'×')));

    const stage=h('div',{class:'lb-stage'});
    if(isArmed){
      const targetVid=LB_STATE.armedId||'closed';
      const targetLbl=LB_STATE.armedLabel||luPhotoViewLabel(targetVid);
      const drop=h('div',{class:'lb-drop-box'},
        h('div',{class:'lb-drop-t'},`添加「${targetLbl}」视角图`),
        h('p',{class:'note'},'拖入图片文件、点击下方选图，或直接按 ⌘/Ctrl+V 粘贴已复制的产品图（自动保留 1280px 高清图）'),
        h('div',{class:'lb-drop-acts'},
          h('button',{type:'button',class:'btn sm primary',onclick:()=>replaceInp.click()},'选择图片…'),
          h('a',{class:'btn sm ghost',href:searchQ,target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗'),
          views.length?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ LB_STATE.armedId=''; LB_STATE.armedLabel=''; draw(); }},'返回查看'):null));
      drop.ondragover=e=>{ e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave=()=>drop.classList.remove('over');
      drop.ondrop=e=>{
        e.preventDefault(); drop.classList.remove('over');
        const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
        if(f) saveViewBlob(f,targetVid,targetLbl);
      };
      stage.append(drop);
    }else{
      const imgEl=h('img',{class:'lb-img',alt:`${LB_STATE.model} ${viewTitle}`,draggable:'false'});
      stageImg=imgEl;
      const loadingTip=h('div',{class:'lb-loading'},'正在加载高清图…');
      const immediate=curView&&curView.id===coverId&&entry&&entry.dataUrl?entry.dataUrl:(views.length?null:LB_STATE.fallbackUrl);
      if(immediate){ imgEl.src=immediate; loadingTip.hidden=true; }
      const seq=++LB_STATE.loadSeq;
      if(curView){
        luGetPhotoViewUrl(LB_STATE.model,curView.id).then(url=>{
          if(!LB_STATE.open||seq!==LB_STATE.loadSeq) return;
          if(url){ imgEl.src=url; loadingTip.hidden=true; }
          else if(!imgEl.src){ loadingTip.textContent='未找到该视角高清文件，可点击下方「替换当前图」重新导入'; loadingTip.hidden=false; }
        }).catch(()=>{
          if(LB_STATE.open&&seq===LB_STATE.loadSeq&&!imgEl.src){ loadingTip.textContent='图片加载失败'; loadingTip.hidden=false; }
        });
      }
      let dragging=false, moved=false, sx=0, sy=0, ox=0, oy=0;
      imgEl.onmousedown=e=>{
        if(LB_STATE.zoom<=1) return;
        e.preventDefault();
        dragging=true; moved=false; sx=e.clientX; sy=e.clientY; ox=LB_STATE.panX; oy=LB_STATE.panY;
        imgEl.classList.add('dragging');
      };
      stage.onmousemove=e=>{
        if(!dragging) return;
        const dx=e.clientX-sx, dy=e.clientY-sy;
        if(Math.abs(dx)>3||Math.abs(dy)>3) moved=true;
        LB_STATE.panX=ox+dx; LB_STATE.panY=oy+dy;
        applyTransform();
      };
      const endDrag=()=>{ if(!dragging) return; dragging=false; imgEl.classList.remove('dragging'); };
      stage.onmouseup=endDrag;
      stage.onmouseleave=endDrag;
      imgEl.onclick=e=>{
        e.stopPropagation();
        if(moved){ moved=false; return; }
        setZoom(LB_STATE.zoom>1.05?1:2);
      };
      stage.onwheel=e=>{
        e.preventDefault();
        setZoom(LB_STATE.zoom+((e.deltaY||0)<0?0.25:-0.25));
      };
      stage.ondragover=e=>{ e.preventDefault(); stage.classList.add('over'); };
      stage.ondragleave=()=>stage.classList.remove('over');
      stage.ondrop=e=>{
        e.preventDefault(); stage.classList.remove('over');
        const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
        if(f&&curView) saveViewBlob(f,curView.id,curView.label,{asCover:curView.id===coverId});
      };
      stage.append(loadingTip,imgEl);
      if(views.length>1){
        stage.append(
          h('button',{type:'button',class:'lb-nav prev',title:'上一视角 (←)','aria-label':'上一视角',onclick:e=>{ e.stopPropagation(); stepView(-1); }},'‹'),
          h('button',{type:'button',class:'lb-nav next',title:'下一视角 (→)','aria-label':'下一视角',onclick:e=>{ e.stopPropagation(); stepView(1); }},'›'));
      }
      applyTransform();
    }

    // 底部视角切换栏：已有视角 + 缺失预设视角快捷添加胶囊
    const existIds=new Set(views.map(v=>v.id));
    const viewTabs=h('div',{class:'lb-views',role:'tablist','aria-label':'产品视角切换'});
    views.forEach(v=>{
      const on=!isArmed&&v.id===LB_STATE.activeId;
      viewTabs.append(h('button',{
        type:'button',
        role:'tab',
        'aria-selected':String(on),
        class:'lb-vtab'+(on?' on':''),
        onclick:()=>{ LB_STATE.activeId=v.id; LB_STATE.armedId=''; LB_STATE.armedLabel=''; LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0; draw(); },
      },v.label,v.id===coverId?h('em',{class:'lb-cov-dot'},'封面'):null));
    });
    luPhotoViewPresets().forEach(p=>{
      if(existIds.has(p.id)) return;
      const armed=isArmed&&LB_STATE.armedId===p.id;
      viewTabs.append(h('button',{
        type:'button',
        class:'lb-vtab ghost'+(armed?' on':''),
        title:`添加「${p.label}」视角图（支持直接 ⌘/Ctrl+V 粘贴）`,
        onclick:()=>{ LB_STATE.armedId=p.id; LB_STATE.armedLabel=p.label; draw(); },
      },`+ ${p.label}`));
    });
    const customNext=nextCustomView();
    const customArmed=isArmed&&LB_STATE.armedId===customNext.id;
    viewTabs.append(h('button',{
      type:'button',
      class:'lb-vtab ghost'+(customArmed?' on':''),
      title:'追加更多自定义视角图',
      onclick:()=>{ LB_STATE.armedId=customNext.id; LB_STATE.armedLabel=customNext.label; draw(); },
    },`+ 其他视角`));

    const isCover=curView&&curView.id===coverId;
    const acts=h('div',{class:'lb-acts'},
      h('span',{class:'lb-hint'},'点击或滚轮缩放 · ←/→ 切换视角 · 可直接 ⌘/Ctrl+V 贴图'),
      h('span',{class:'sp'}),
      !isArmed&&curView?h('button',{
        type:'button',
        class:'btn sm'+(LB_STATE.aliasPanelOpen?' primary':' ghost'),
        title:'将当前型号的整套视角图（含关门/开门等）0 冗余共享给同品牌同系型号',
        onclick:()=>{ LB_STATE.aliasPanelOpen=!LB_STATE.aliasPanelOpen; draw(); },
      },`🔗 共享同系${aliases.length?` (${aliases.length})`:''}`):null,
      !isArmed&&curView?h('button',{
        type:'button',
        class:'btn sm'+(isCover?' ghost':''),
        disabled:isCover,
        title:'设为对阵卡片与导出的默认封面图',
        onclick:async()=>{
          const ok=await luSetCoverView(LB_STATE.model,curView.id);
          if(ok){
            toast(`已将「${curView.label}」设为「${LB_STATE.model}」封面图`);
            notifyChanged();
            draw();
          }
        },
      },isCover?'✓ 当前封面':'设为卡片封面'):null,
      !isArmed?h('button',{type:'button',class:'btn sm',onclick:()=>replaceInp.click()},'替换当前图'):null,
      !isArmed&&curView?h('button',{
        type:'button',
        class:'btn sm danger-ghost',
        onclick:async()=>{
          const lbl=curView.label;
          await luDeleteModelPhotoView(LB_STATE.model,curView.id);
          toast(`已删除「${LB_STATE.model} · ${lbl}」`);
          notifyChanged();
          const left=luGetModelPhotoViews(LB_STATE.model);
          if(!left.length){ closeModelPhotoLightbox(); return; }
          LB_STATE.activeId=left[0].id;
          LB_STATE.zoom=1; LB_STATE.panX=0; LB_STATE.panY=0;
          draw();
        },
      },'删除此视角'):null,
      h('a',{class:'btn sm ghost',href:searchQ,target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗'));

    let aliasPanel=null;
    if(LB_STATE.aliasPanelOpen&&entry){
      const sugg=luSuggestPhotoSiblings(canonModel,LB_STATE.brand||entry.brand,10);
      const customInp=h('input',{class:'inp sm lb-alias-inp',placeholder:'输入其他型号名回车直接共享…'});
      const bindManual=async()=>{
        const v=customInp.value.trim();
        if(!v) return;
        const ok=await luBindPhotoAlias(v,LB_STATE.brand||entry.brand,canonModel);
        if(ok){
          customInp.value='';
          toast(`已将「${canonModel}」整套图片共享给「${v}」`);
          notifyChanged();
          draw();
        }else{
          toast('无法共享给同一型号或无效型号名');
        }
      };
      customInp.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); bindManual(); } };
      aliasPanel=h('div',{class:'lb-alias-panel'},
        h('div',{class:'lb-alias-row'},
          h('span',{class:'lb-alias-lbl'},`已共享同系 (${aliases.length})：`),
          ...(aliases.length
            ? aliases.map(a=>h('span',{class:'lb-alias-chip'},
                a.model,
                h('button',{type:'button',title:`取消「${a.model}」共享`,onclick:async()=>{
                  await luUnbindPhotoAlias(a.model);
                  toast(`已取消「${a.model}」共享`);
                  notifyChanged();
                  draw();
                }},'×')))
            : [h('span',{class:'note'},'暂无同系共享型号（共享后不复制图片字节，自动同步全部视角）')])),
        sugg.length?h('div',{class:'lb-alias-row'},
          h('span',{class:'lb-alias-lbl'},'推荐同品牌同系：'),
          ...sugg.map(s=>h('button',{
            type:'button',
            class:'lb-alias-sugg',
            title:`${s.brand?s.brand+' ':''}${s.model} · 销量 ${nf0.format(Math.round(s.u||0))} 台（点击一键共享）`,
            onclick:async()=>{
              await luBindPhotoAlias(s.model,s.brand,canonModel);
              toast(`已将「${canonModel}」共享给「${s.model}」`);
              notifyChanged();
              draw();
            },
          },`+ ${s.model}`))):null,
        h('div',{class:'lb-alias-row'},
          customInp,
          h('button',{type:'button',class:'btn sm',onclick:bindManual},'绑定共享')));
    }

    const panel=h('div',{class:'lb-panel'},replaceInp,head,stage,h('div',{class:'lb-ft'},viewTabs,acts,aliasPanel));
    root.onclick=e=>{ if(e.target===root) closeModelPhotoLightbox(); };
    root.append(panel);
  };

  draw();
  root.hidden=false;
}
function luPhotoCountBadge(model){
  const cnt=luGetModelPhotoCount(model);
  return cnt>1?h('span',{class:'lu-ph-cnt-badge',title:`共 ${cnt} 个视角，点击查看大图与切换视角`},`${cnt}图`):null;
}

/* ---------- 单卡快捷配图浮层（支持 ⌘/Ctrl+V 直接贴图、拖图、选图、一键去搜图） ---------- */
function openLineupCardPhotoPop(anchor,card,lu,onChanged){
  lu=lu||activeLineup();
  const model=card.repModel;
  const brand=card.brand||'';
  const p=openPop(anchor,'wide lu-ph-pop');
  let pasteFn=null;
  const cleanup=()=>{
    if(pasteFn&&typeof document!=='undefined'&&document.removeEventListener){
      document.removeEventListener('paste',pasteFn);
      pasteFn=null;
    }
  };
  const applyBlob=async blob=>{
    if(!blob) return;
    try{
      const comp=await luCompressImageBlob(blob,{maxSide:480,hiResMaxSide:1280,trimWhite:LU_PHOTO_TRIM_WHITE});
      await luSetModelPhoto(model,brand,comp,{source:'card'});
      toast(`已为「${model}」设置产品实物图`);
      if(!$('#lineupView')?.hidden) renderLineupTab();
      if(typeof onChanged==='function') onChanged();
      draw();
    }catch(err){
      toast('图片处理失败：'+(err&&err.message||err));
    }
  };
  pasteFn=e=>{
    if(LB_STATE.open) return;
    const popEl=$('#pop');
    if(!popEl||popEl.hidden){ cleanup(); return; }
    const items=e.clipboardData&&e.clipboardData.items;
    if(!items) return;
    for(const it of items){
      if(it.type&&it.type.startsWith('image/')){
        const f=it.getAsFile&&it.getAsFile();
        if(f){ e.preventDefault(); applyBlob(f); return; }
      }
    }
  };
  if(typeof document!=='undefined'&&document.addEventListener) document.addEventListener('paste',pasteFn);

  const draw=()=>{
    p.innerHTML='';
    const curImg=luGetModelPhoto(model)||card.image||null;
    const vCnt=luGetModelPhotoCount(model);
    const fInp=h('input',{type:'file',accept:'image/*',hidden:true});
    fInp.onchange=()=>{ if(fInp.files&&fInp.files[0]) applyBlob(fInp.files[0]); fInp.value=''; };

    const dropBox=h('div',{class:'lu-ph-mini-drop'},
      curImg
        ? h('img',{src:curImg,alt:model,class:'lu-ph-prev-img'})
        : h('div',{class:'lu-wf-wrap',html:luWireframeSvgHtml(card.wireframe||AnyDLineup.buildWireframeSpec(card),0.74,false)}),
      h('div',{class:'lu-ph-mini-info'},
        h('b',null,curImg?(vCnt>1?`已配 ${vCnt} 个视角图（可进大图管理）`:'已配实物图（可随时替换或追加多视角）'):'尚未配置实物图（当前回退线框图）'),
        h('span',{class:'note'},'把图片拖到这里，或直接按 ⌘/Ctrl + V 粘贴已复制的产品图')));
    dropBox.ondragover=e=>{ e.preventDefault(); dropBox.classList.add('over'); };
    dropBox.ondragleave=()=>dropBox.classList.remove('over');
    dropBox.ondrop=e=>{
      e.preventDefault(); dropBox.classList.remove('over');
      const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
      if(f) applyBlob(f);
    };

    const trimTog=h('button',{
      type:'button',
      class:'lu-exp-chip'+(LU_PHOTO_TRIM_WHITE?' on':''),
      'aria-pressed':String(LU_PHOTO_TRIM_WHITE),
      onclick:()=>{ LU_PHOTO_TRIM_WHITE=!LU_PHOTO_TRIM_WHITE; draw(); },
    },h('i',{class:'lu-tog-st'}),'贴图自动裁白边');

    p.append(
      h('div',{class:'pop-h lu-pp-hd'},
        h('span',null,`产品实物图 · ${brand?brand+' ':''}${model}`),
        h('a',{class:'link lu-ph-search-lnk',href:luSearchPhotoUrl(brand,model),target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗')),
      h('div',{class:'pop-b lu-ph-pop-body'},
        fInp,
        dropBox,
        h('div',{class:'lu-ph-pop-acts'},
          h('button',{type:'button',class:'btn sm primary',onclick:()=>fInp.click()},'选择图片…'),
          curImg?h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); openModelPhotoLightbox({model,brand,fallbackUrl:curImg,onChanged}); }},'🔍 大图 / 多视角'):null,
          trimTog,
          h('span',{class:'sp'}),
          curImg?h('button',{type:'button',class:'btn sm danger-ghost',onclick:async()=>{
            await luDeleteModelPhoto(model);
            toast(`已清除「${model}」实物图（回退线框图）`);
            if(!$('#lineupView')?.hidden) renderLineupTab();
            if(typeof onChanged==='function') onChanged();
            draw();
          }},'清除实物图'):null)));
    placePop(p,anchor);
  };
  draw();
}

/* ---------- 共享产品实物图库管理弹窗（当前画板 / 全库按品牌补齐 / ⚡ 连续贴图流水线） ---------- */
function openLineupPhotoModal(lu,matrix){
  lu=lu||activeLineup();
  const box=$('#modalBody'), shell=$('#modal .modal-box');
  if(!box||!shell) return;
  disposeCharts(box);
  shell.classList.remove('xl','card-sheet','lu-cal-sheet');
  shell.classList.add('lu-photo-sheet');
  box.innerHTML='';

  let activeTab='board'; // 'board' | 'brand' | 'sprint'
  let unmatchedFiles=[];
  let lastSummary='';
  let pasteTarget=null; // {model, brand, viewId?}
  let showAllLib=false;

  // 全库按品牌补齐筛选状态
  let fltMarket='ALL';
  let fltGroup='ALL';
  let fltBrand='ALL';
  let fltScope='cov80'; // 'cov80' | 'cov90' | 'top20' | 'top50'
  let fltNeed='closed'; // 'closed' | 'open' | 'any'
  let brandQuery='';
  let cachedAll=null, cachedAllMkt='';

  // 连续贴图流水线状态
  let sprintIdx=0;
  let sprintMode='both'; // 'both' | 'closed' | 'open'
  let sprintView='closed'; // 'closed' | 'open'
  let sprintDone=0;
  let sprintPinnedModel='';
  let sprintLoadSeq=0;

  const bumpPhotos=()=>{ cachedAll=null; };
  const getAllData=()=>{
    if(!cachedAll||cachedAllMkt!==fltMarket){
      cachedAll=luCollectAllModels({market:fltMarket});
      cachedAllMkt=fltMarket;
    }
    return cachedAll;
  };
  const getBrandFiltered=()=>{
    const allData=getAllData();
    const scopeOpt=fltScope==='cov90'?{scopeMode:'coverage',coverage:0.9}
      :fltScope==='top20'?{scopeMode:'topPerBrand',topPerBrand:20}
      :fltScope==='top50'?{scopeMode:'topPerBrand',topPerBrand:50}
      :{scopeMode:'coverage',coverage:0.8};
    const flt=luFilterLibraryMissing(allData,Object.assign({group:fltGroup,brand:fltBrand,need:fltNeed},scopeOpt));
    return {allData, flt};
  };
  const scopeTag=()=>{
    const parts=[];
    if(fltMarket!=='ALL') parts.push(fltMarket);
    if(fltGroup!=='ALL') parts.push(fltGroup);
    if(fltBrand!=='ALL') parts.push(fltBrand);
    parts.push(fltScope==='cov90'?'前90%销量':(fltScope==='top20'?'每品牌Top20':(fltScope==='top50'?'每品牌Top50':'前80%销量')));
    return parts.join('_')||'全库品牌';
  };
  const sameBrandPhotos=(brand,refModel)=>{
    const bLow=String(brand||'').trim().toLowerCase();
    const refKey=refModel?AnyDLineup.normModelKey(refModel):'';
    const prefLen=(a,b)=>{ let n=0; const lim=Math.min(a.length,b.length); while(n<lim&&a[n]===b[n]) n++; return n; };
    const out=[];
    for(const [k,v] of Object.entries(MODEL_PHOTOS)){
      if(!v||v.aliasOf||!v.dataUrl) continue;
      if(bLow&&String(v.brand||'').trim().toLowerCase()!==bLow) continue;
      out.push({key:k, model:v.model||k, brand:v.brand||'', views:(v.views&&v.views.length)||1, pref:refKey?prefLen(refKey,k):0});
    }
    return out.sort((a,b)=>(b.pref-a.pref)||a.model.localeCompare(b.model));
  };
  const resolveSprintCur=()=>{
    const {allData, flt}=getBrandFiltered();
    if(sprintPinnedModel){
      const hit=allData.models.find(m=>m.model===sprintPinnedModel);
      if(hit){
        const bDir=luSafePhotoFileStem(hit.brand||hit.group||'other');
        const mStem=luSafePhotoFileStem(hit.model);
        return {allData, flt, cur:Object.assign({},hit,{
          closedFile:`${bDir}/${mStem}.jpg`, openFile:`${bDir}/${mStem}_open.jpg`,
          searchClosedUrl:luSearchPhotoUrl(hit.brand,hit.model),
          searchOpenUrl:luSearchPhotoUrl(hit.brand,hit.model+' open door'),
        })};
      }
      sprintPinnedModel='';
    }
    if(!flt.items.length){ sprintIdx=0; return {allData, flt, cur:null}; }
    sprintIdx=Math.max(0,Math.min(flt.items.length-1,sprintIdx));
    return {allData, flt, cur:flt.items[sprintIdx]};
  };
  const pickSprintViewFor=item=>{
    if(sprintMode==='open') return 'open';
    if(sprintMode==='closed') return 'closed';
    return item&&item.hasClosed&&!item.hasOpen?'open':'closed';
  };
  const advanceSprint=delta=>{
    sprintPinnedModel='';
    const {flt}=getBrandFiltered();
    if(!flt.items.length){ sprintIdx=0; sprintView=sprintMode==='open'?'open':'closed'; return; }
    sprintIdx=Math.max(0,Math.min(flt.items.length-1,sprintIdx+delta));
    sprintView=pickSprintViewFor(flt.items[sprintIdx]);
  };
  const applySprintBlob=async (blob,vid)=>{
    if(!blob) return;
    const {cur}=resolveSprintCur();
    if(!cur){ toast('当前队列已全部补齐'); return; }
    const targetVid=vid||sprintView||'closed';
    try{
      const comp=await luCompressImageBlob(blob,{maxSide:480,hiResMaxSide:1280,trimWhite:LU_PHOTO_TRIM_WHITE});
      await luSetModelPhotoView(cur.model,cur.brand,targetVid,luPhotoViewLabel(targetVid),comp,{asCover:targetVid==='closed',source:'sprint'});
      sprintDone++;
      bumpPhotos();
      renderLineupTab();
      const updatedEntry=luGetModelPhotoEntry(cur.model);
      const nowHasOpen=!!(updatedEntry&&updatedEntry.views.some(v=>v.id==='open'));
      if(sprintMode==='both'&&targetVid==='closed'&&!nowHasOpen){
        sprintPinnedModel=cur.model;
        sprintView='open';
        toast(`已保存「${cur.model} · 关门正面」→ 请继续粘贴开门图（或按 → 跳过）`);
      }else{
        sprintPinnedModel='';
        const nextFlt=getBrandFiltered().flt;
        const stillSame=nextFlt.items[sprintIdx]&&nextFlt.items[sprintIdx].model===cur.model;
        if(stillSame) sprintIdx=Math.min(Math.max(0,nextFlt.items.length-1),sprintIdx+1);
        else sprintIdx=Math.max(0,Math.min(nextFlt.items.length-1,sprintIdx));
        const nxt=nextFlt.items[sprintIdx]||null;
        sprintView=pickSprintViewFor(nxt);
        toast(nxt?`已保存「${cur.model} · ${luPhotoViewLabel(targetVid)}」→ 下一款「${nxt.model}」`:`已保存「${cur.model}」· 本队列已全部补齐！`);
      }
      draw();
    }catch(err){
      toast('图片处理失败：'+(err&&err.message||err));
    }
  };

  const onPaste=async e=>{
    if($('#modal').hidden||LB_STATE.open) return;
    const items=e.clipboardData&&e.clipboardData.items;
    if(!items) return;
    let imgFile=null;
    for(const it of items){
      if(it.type&&it.type.startsWith('image/')){ imgFile=it.getAsFile&&it.getAsFile(); break; }
    }
    if(!imgFile) return;
    if(activeTab==='sprint'){
      e.preventDefault();
      await applySprintBlob(imgFile,sprintView);
      return;
    }
    if(activeTab==='brand'){
      const {flt}=getBrandFiltered();
      const fallback=flt.items[0]?{model:flt.items[0].model,brand:flt.items[0].brand,viewId:(fltNeed==='open'||flt.items[0].hasClosed)?'open':'closed'}:null;
      const target=pasteTarget||fallback;
      if(!target){ toast('当前筛选范围所有型号均已达标'); return; }
      e.preventDefault();
      const vid=target.viewId||'closed';
      const comp=await luCompressImageBlob(imgFile,{maxSide:480,hiResMaxSide:1280,trimWhite:LU_PHOTO_TRIM_WHITE});
      await luSetModelPhotoView(target.model,target.brand,vid,luPhotoViewLabel(vid),comp,{asCover:vid==='closed',source:'paste'});
      toast(`已粘贴「${luPhotoViewLabel(vid)}」给「${target.model}」`);
      pasteTarget=null;
      bumpPhotos();
      renderLineupTab();
      draw();
      return;
    }
    const curMx=luBuildCurrentMatrix(lu).matrix||matrix;
    const target=pasteTarget||luPhotoStats(curMx).missingCards.map(c=>({model:c.repModel,brand:c.brand}))[0];
    if(!target){ toast('当前画板所有型号均已有图，请先点选要替换的型号'); return; }
    e.preventDefault();
    const comp=await luCompressImageBlob(imgFile,{maxSide:480,hiResMaxSide:1280,trimWhite:LU_PHOTO_TRIM_WHITE});
    await luSetModelPhoto(target.model,target.brand,comp,{source:'paste'});
    toast(`已粘贴实物图给「${target.model}」`);
    pasteTarget=null;
    bumpPhotos();
    renderLineupTab();
    draw();
  };
  const onKey=e=>{
    if($('#modal').hidden||LB_STATE.open||activeTab!=='sprint') return;
    if(e.metaKey||e.ctrlKey||e.altKey) return;
    const t=e.target;
    if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable)) return;
    if(e.key==='ArrowRight'||e.key==='Enter'){ e.preventDefault(); advanceSprint(1); draw(); return; }
    if(e.key==='ArrowLeft'){ e.preventDefault(); advanceSprint(-1); draw(); return; }
  };
  if(typeof document!=='undefined'&&document.addEventListener){
    document.addEventListener('paste',onPaste);
    document.addEventListener('keydown',onKey);
  }

  const handleBatch=async files=>{
    if(!files||!files.length) return;
    const res=await luImportPhotoFiles(files,lu,{trimWhite:LU_PHOTO_TRIM_WHITE});
    unmatchedFiles=res.unmatched;
    lastSummary=`本次处理 ${res.total} 张：自动匹配 ${res.matched.length} 款${res.unmatched.length?`，待手动指派 ${res.unmatched.length} 张`:''}`;
    toast(lastSummary);
    bumpPhotos();
    renderLineupTab();
    draw();
  };

  const draw=()=>{
    box.innerHTML='';
    const curMx=luBuildCurrentMatrix(lu).matrix||matrix;
    const stats=luPhotoStats(curMx);
    const {allData, flt}=getBrandFiltered();
    const allPct=allData.totalU>0?Math.round(allData.coveredU/allData.totalU*100):0;
    const hasFolder=typeof WEB!=='undefined'&&WEB&&WEB.fs;
    const canPickDir=typeof window!=='undefined'&&typeof window.showDirectoryPicker==='function';

    const photoDirActs=[];
    if(PHOTO_FS){
      photoDirActs.push(
        h('button',{type:'button',class:'btn sm',title:`递归扫描已关联图库「${PHOTO_DIR_NAME}」内所有图片（只读，不修改原文件）`,onclick:async()=>{
          const r=await luSyncPhotosFromFolder({fs:PHOTO_FS,folder:'',sourceRoot:'photoDir',overwrite:true,silent:true});
          lastSummary=`图库「${PHOTO_DIR_NAME}」递归扫描 ${r.scanned} 张，匹配 ${r.matched} 张（新增/更新 ${r.added} 款）`;
          toast(lastSummary);
          bumpPhotos();
          renderLineupTab();
          draw();
        }},`📁 ${PHOTO_DIR_NAME||'本地图库'} · 🔄`),
        h('button',{type:'button',class:'btn sm ghost',title:'断开已关联的本地图库文件夹（不删除任何本地文件）',onclick:async()=>{
          await luUnmountPhotoFolder();
          lastSummary='已断开本地图库文件夹关联';
          toast(lastSummary);
          draw();
        }},'断开'));
    }else if(PHOTO_DIR_NEEDS_PERM){
      photoDirActs.push(
        h('button',{type:'button',class:'btn sm',title:`恢复对本地图库「${PHOTO_DIR_NAME}」的只读授权并同步`,onclick:async()=>{
          try{
            const r=await luMountPhotoFolder(true);
            lastSummary=`已恢复图库「${r.name}」：扫描 ${r.scanned} 张，匹配 ${r.matched} 张（新增 ${r.added} 款）`;
            toast(lastSummary);
            bumpPhotos();
            renderLineupTab();
            draw();
          }catch(e){ if(e&&e.name!=='AbortError') toast('恢复授权失败：'+(e.message||e)); }
        }},`🔓 恢复图库「${PHOTO_DIR_NAME||'本地'}」`),
        h('button',{type:'button',class:'btn sm ghost',title:'取消记住该图库文件夹',onclick:async()=>{ await luUnmountPhotoFolder(); draw(); }},'×'));
    }else if(canPickDir){
      photoDirActs.push(
        h('button',{type:'button',class:'btn sm',title:'选择电脑上任意存放产品图的文件夹（只读挂载、不限目录深度、按文件名匹配型号）',onclick:async()=>{
          try{
            const r=await luMountPhotoFolder(false);
            lastSummary=`已关联本地图库「${r.name}」：扫描 ${r.scanned} 张，匹配 ${r.matched} 张（新增 ${r.added} 款）`;
            toast(lastSummary);
            bumpPhotos();
            renderLineupTab();
            draw();
          }catch(e){ if(e&&e.name!=='AbortError') toast('关联图库失败：'+(e.message||e)); }
        }},'🔗 关联本地图库'));
    }

    const head=h('div',{class:'lu-cal-hd'},
      h('div',{class:'lu-cal-ht'},
        h('h2',null,'产品实物图库（全局共享 · Web / PNG / PPTX / 报告同步）'),
        h('p',{class:'note'},`本画板 ${stats.boardMatched}/${stats.boardTotal} 款 · 图库累计 ${stats.totalLib} 款（${stats.uniqueSets} 套独立图${stats.aliasCount?` + ${stats.aliasCount} 款同系共享`:''}）· 全库销量覆盖 ${allPct}%`)),
      h('div',{class:'lu-cal-hacts'},
        ...photoDirActs,
        hasFolder?h('button',{type:'button',class:'btn sm',title:`递归扫描 ${LU_PHOTO_FOLDER}/ 及任意层级子文件夹中的图片`,onclick:async()=>{
          const r=await luSyncPhotosFromFolder({overwrite:true});
          lastSummary=`图库递归扫描 ${r.scanned} 张，匹配 ${r.matched} 张（新增/更新 ${r.added} 款）`;
          toast(lastSummary);
          bumpPhotos();
          renderLineupTab();
          draw();
        }},'🔄 同步工作文件夹'):null,
        h('button',{type:'button',class:'btn sm primary',onclick:()=>closeModal()},'完成')));

    const tabs=h('div',{class:'lu-ph-tabs',role:'tablist','aria-label':'图库工作模式'},
      h('button',{type:'button',role:'tab','aria-selected':String(activeTab==='board'),class:'lu-ph-tab'+(activeTab==='board'?' on':''),onclick:()=>{ activeTab='board'; pasteTarget=null; draw(); }},`当前画板 (${stats.boardMatched}/${stats.boardTotal})`),
      h('button',{type:'button',role:'tab','aria-selected':String(activeTab==='brand'),class:'lu-ph-tab'+(activeTab==='brand'?' on':''),onclick:()=>{ activeTab='brand'; pasteTarget=null; draw(); }},`全库按品牌补齐 (${allPct}%)`),
      h('button',{type:'button',role:'tab','aria-selected':String(activeTab==='sprint'),class:'lu-ph-tab'+(activeTab==='sprint'?' on':''),onclick:()=>{
        activeTab='sprint';
        pasteTarget=null;
        sprintPinnedModel='';
        sprintView=pickSprintViewFor(flt.items[sprintIdx]||flt.items[0]);
        draw();
      }},`⚡ 连续贴图流水线${flt.items.length?` (${flt.items.length})`:''}`));

    box.append(head, tabs);
    if(lastSummary) box.append(h('div',{class:'lu-ph-banner'},lastSummary));

    // ==================== Tab 1：当前画板 ====================
    if(activeTab==='board'){
      const boardModels=(curMx&&curMx.cards||[]).map(c=>({model:c.repModel,brand:c.brand||''}));
      const dirInp=h('input',{type:'file',accept:'image/*',multiple:true,hidden:true});
      dirInp.setAttribute('webkitdirectory','');
      dirInp.onchange=()=>{ handleBatch(dirInp.files); dirInp.value=''; };

      const filesInp=h('input',{type:'file',accept:'image/*',multiple:true,hidden:true});
      filesInp.onchange=()=>{ handleBatch(filesInp.files); filesInp.value=''; };

      const dropZone=h('div',{class:'lu-ph-drop'},
        h('div',{class:'lu-ph-drop-t'},'拖入整个产品图片包/多层文件夹，或关联本地图库按文件名自动匹配'),
        h('div',{class:'lu-ph-drop-sub'},'不限文件夹层级、无需区分品牌路径；文件名含型号即自动命中，同型号多张图自动归入多视角（_open 等识别视角，其余自动顺延为视角 2/3）'),
        h('div',{class:'lu-ph-drop-acts'},
          h('button',{type:'button',class:'btn sm primary',onclick:()=>dirInp.click()},'📁 选择图片文件夹'),
          h('button',{type:'button',class:'btn sm',onclick:()=>filesInp.click()},'🖼 批量选择图片'),
          h('button',{
            type:'button',
            class:'lu-exp-chip'+(LU_PHOTO_TRIM_WHITE?' on':''),
            'aria-pressed':String(LU_PHOTO_TRIM_WHITE),
            onclick:()=>{ LU_PHOTO_TRIM_WHITE=!LU_PHOTO_TRIM_WHITE; draw(); },
          },h('i',{class:'lu-tog-st'}),'导入时自动裁白边')));
      dropZone.ondragover=e=>{ e.preventDefault(); dropZone.classList.add('over'); };
      dropZone.ondragleave=()=>dropZone.classList.remove('over');
      dropZone.ondrop=async e=>{
        e.preventDefault(); dropZone.classList.remove('over');
        const files=await luCollectDroppedFiles(e.dataTransfer);
        if(files.length) handleBatch(files);
      };
      box.append(dirInp, filesInp, dropZone);

      if(unmatchedFiles.length){
        const unSec=h('section',{class:'lu-cal-sec'},
          h('h3',null,`待手动指派的 ${unmatchedFiles.length} 张图片（文件名未命中已知型号）`),
          h('div',{class:'lu-ph-unmatched'},...unmatchedFiles.map((uf,idx)=>{
            const sel=h('select',{class:'inp sm'},h('option',{value:''},'选择要绑定的本画板型号…'),
              ...boardModels.map(m=>h('option',{value:m.model},`${m.brand?m.brand+' ':''}${m.model}`)));
            return h('div',{class:'lu-ph-un-row'},
              h('img',{src:uf.dataUrl,alt:uf.file,class:'lu-ph-un-thumb'}),
              h('span',{class:'lu-ph-un-name',title:uf.file},uf.file),
              sel,
              h('button',{type:'button',class:'btn sm primary',onclick:async()=>{
                if(!sel.value){ toast('请先选择一个目标型号'); return; }
                const bm=boardModels.find(x=>x.model===sel.value)||{model:sel.value,brand:''};
                const vInfo=AnyDLineup.detectPhotoView?AnyDLineup.detectPhotoView(uf.file):{viewId:'closed',viewLabel:'关门正面'};
                await luSetModelPhotoView(bm.model,bm.brand,vInfo.viewId,vInfo.viewLabel,uf,{source:'manual'});
                unmatchedFiles.splice(idx,1);
                toast(`已绑定给「${bm.model} · ${vInfo.viewLabel}」`);
                bumpPhotos();
                renderLineupTab();
                draw();
              }},'绑定'));
          })));
        box.append(unSec);
      }

      const missActs=h('div',{class:'lu-ph-miss-acts'},
        h('button',{type:'button',class:'btn sm',onclick:()=>luExportMissingPhotosCsv(lu,curMx)},'⬇ 导出缺图 CSV'),
        h('button',{type:'button',class:'btn sm',onclick:()=>luCopyMissingPhotosJson(lu,curMx)},'📋 复制缺图 JSON（给智小能）'));
      const missSec=h('section',{class:'lu-cal-sec'},
        h('div',{class:'lu-ph-sec-hd'},
          h('h3',null,`当前画板待补图型号（${stats.missingCards.length} 款，按销量排序）`),
          missActs));
      if(!stats.missingCards.length){
        missSec.append(h('div',{class:'lu-ph-empty-ok'},'🎉 当前画板所有主力型号均已配齐产品实物图！'));
      }else{
        const listEl=h('div',{class:'lu-ph-miss-list'});
        stats.missingCards.slice(0,40).forEach(c=>{
          const isPasteOn=pasteTarget&&pasteTarget.model===c.repModel;
          const singleInp=h('input',{type:'file',accept:'image/*',hidden:true});
          singleInp.onchange=async()=>{
            if(!singleInp.files||!singleInp.files[0]) return;
            const comp=await luCompressImageBlob(singleInp.files[0],{maxSide:480,hiResMaxSide:1280,trimWhite:LU_PHOTO_TRIM_WHITE});
            await luSetModelPhoto(c.repModel,c.brand,comp,{source:'manual'});
            toast(`已为「${c.repModel}」上传实物图`);
            bumpPhotos();
            renderLineupTab();
            draw();
          };
          listEl.append(h('div',{class:'lu-ph-miss-row'+(isPasteOn?' armed':'')},
            singleInp,
            h('span',{class:'lu-ph-m-brand'},c.brand||'—'),
            h('b',{class:'lu-ph-m-model'},c.repModel),
            h('span',{class:'lu-ph-m-u'},`${nf0.format(Math.round(c.u||0))} 台`),
            h('span',{class:'sp'}),
            h('a',{class:'btn sm ghost',href:luSearchPhotoUrl(c.brand,c.repModel),target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗'),
            h('button',{type:'button',class:'btn sm',onclick:()=>singleInp.click()},'选图'),
            h('button',{type:'button',class:'btn sm'+(isPasteOn?' primary':' ghost'),title:'点一下锁定该型号，然后按 ⌘/Ctrl+V 直接粘贴已复制的图片',onclick:()=>{
              pasteTarget=isPasteOn?null:{model:c.repModel,brand:c.brand||''};
              draw();
              if(pasteTarget) toast(`已锁定「${c.repModel}」，现在按 ⌘/Ctrl+V 粘贴图片即可`);
            }},isPasteOn?'等待 Ctrl+V…':'粘贴')));
        });
        if(stats.missingCards.length>40){
          listEl.append(h('div',{class:'lu-ph-more-note'},`还有 ${stats.missingCards.length-40} 款未展开，可点右上角「导出缺图 CSV」查看全量`));
        }
        missSec.append(listEl);
      }
      box.append(missSec);

      const entries=showAllLib
        ? Object.values(MODEL_PHOTOS).filter(v=>v&&!v.aliasOf&&v.dataUrl)
        : (curMx&&curMx.cards||[]).filter(c=>c.image).map(c=>({model:c.repModel,brand:c.brand||'',dataUrl:c.image}));
      if(stats.totalLib>0){
        const galSec=h('section',{class:'lu-cal-sec'},
          h('div',{class:'lu-ph-sec-hd'},
            h('h3',null,showAllLib?`本机全部独立图集（${stats.uniqueSets} 套，覆盖 ${stats.totalLib} 款型号）`:`本画板已配图（${entries.length} 款）`),
            h('div',{class:'lu-ph-miss-acts'},
              h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ showAllLib=!showAllLib; draw(); }},showAllLib?'仅看本画板':`查看全部图库 (${stats.uniqueSets})`),
              h('button',{type:'button',class:'btn sm danger-ghost',onclick:async()=>{
                if(typeof confirm==='function'&&!confirm(`确定清空本机全部 ${stats.totalLib} 款型号实物图（含全部视角）吗？`)) return;
                await luClearAllModelPhotos();
                toast('已清空本机型号实物图库');
                bumpPhotos();
                renderLineupTab();
                draw();
              }},'清空图库'))));
        const grid=h('div',{class:'lu-ph-grid'},...entries.map(it=>{
          const alCnt=luGetPhotoAliasesOf(it.model).length;
          return h('div',{class:'lu-ph-tile'},
            h('button',{type:'button',class:'lu-ph-tile-open',title:'点击查看大图、切视角或共享给同系型号',onclick:()=>openModelPhotoLightbox({model:it.model,brand:it.brand||'',fallbackUrl:it.dataUrl,onChanged:()=>{ bumpPhotos(); draw(); }})},
              h('img',{src:it.dataUrl,alt:it.model}),
              luPhotoCountBadge(it.model),
              alCnt?h('span',{class:'lu-ph-alias-tag',title:`已同系共享给 ${alCnt} 款型号`},`+${alCnt}共享`):null),
            h('div',{class:'lu-ph-tile-m',title:`${it.brand} ${it.model}`},it.model),
            h('button',{type:'button',class:'lu-ph-tile-del',title:'删除此型号全部图',onclick:async()=>{
              await luDeleteModelPhoto(it.model);
              bumpPhotos();
              renderLineupTab();
              draw();
            }},'×'));
        }));
        galSec.append(grid);
        box.append(galSec);
      }
      return;
    }

    // ==================== Tab 2：全库按品牌补齐 ====================
    if(activeTab==='brand'){
      if(!allData.models.length){
        box.append(h('div',{class:'lu-ph-empty-ok'},'当前未加载含销量的型号数据，请先导入 GfK 原表。'));
        return;
      }
      // 集团进度卡矩阵（前 12 大集团）
      const topGroups=allData.groupStats.slice(0,12);
      const gSec=h('section',{class:'lu-cal-sec'},
        h('div',{class:'lu-ph-sec-hd'},
          h('h3',null,`各集团主力图库进度（${allData.periodLabel||'近12月'} · 全库 ${allData.models.length} 款 · 点击集团卡片筛选）`),
          fltGroup!=='ALL'?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ fltGroup='ALL'; fltBrand='ALL'; draw(); }},'显示全部集团'):null),
        h('div',{class:'lu-ph-ggrid'},...topGroups.map(g=>{
          const pct=Math.round((g.pctU||0)*100);
          const on=fltGroup===g.group;
          return h('button',{
            type:'button',
            class:'lu-ph-gcard'+(on?' on':''),
            onclick:()=>{ fltGroup=on?'ALL':g.group; fltBrand='ALL'; pasteTarget=null; draw(); },
          },
            h('div',{class:'lu-ph-gc-top'},
              h('b',{title:g.group},g.group),
              h('span',{class:'lu-ph-gc-pct'+(pct>=80?' ok':'')},`${pct}%`)),
            h('div',{class:'lu-ph-gbar'},h('i',{class:'lu-ph-gbar-fill',style:`width:${Math.min(100,pct)}%`})),
            h('div',{class:'lu-ph-gc-meta'},`${g.coveredCount}/${g.modelCount} 款${g.openCount?` · 开门 ${g.openCount}`:''}`));
        })));
      box.append(gSec);

      // 筛选与导出工具栏
      const countries=DS&&DS.cols&&DS.cols.COUNTRY?DS.cols.COUNTRY.labels.filter(x=>x&&x!==EMPTY):[];
      const mktSel=countries.length>1?h('select',{class:'inp sm',onchange:e=>{ fltMarket=e.target.value; fltGroup='ALL'; fltBrand='ALL'; draw(); }},
        h('option',{value:'ALL',selected:fltMarket==='ALL'},'全部国家'),
        ...countries.map(c=>h('option',{value:c,selected:fltMarket===c},c))):null;
      const brandOpts=allData.brandStats.filter(b=>fltGroup==='ALL'||b.group===fltGroup);
      const brandSel=h('select',{class:'inp sm',onchange:e=>{ fltBrand=e.target.value; pasteTarget=null; draw(); }},
        h('option',{value:'ALL',selected:fltBrand==='ALL'},`全部品牌 (${brandOpts.length})`),
        ...brandOpts.slice(0,80).map(b=>h('option',{value:b.brand,selected:fltBrand===b.brand},`${b.brand} (${Math.round(b.pctU*100)}% · ${b.coveredCount}/${b.modelCount})`)));
      const scopeSel=h('select',{class:'inp sm',onchange:e=>{ fltScope=e.target.value; pasteTarget=null; draw(); }},
        h('option',{value:'cov80',selected:fltScope==='cov80'},'销量前 80%（帕累托主力）'),
        h('option',{value:'cov90',selected:fltScope==='cov90'},'销量前 90%（深度覆盖）'),
        h('option',{value:'top20',selected:fltScope==='top20'},'每品牌 Top 20'),
        h('option',{value:'top50',selected:fltScope==='top50'},'每品牌 Top 50'));
      const needSel=h('select',{class:'inp sm',onchange:e=>{ fltNeed=e.target.value; pasteTarget=null; draw(); }},
        h('option',{value:'closed',selected:fltNeed==='closed'},'缺关门封面图'),
        h('option',{value:'open',selected:fltNeed==='open'},'缺开门内部图'),
        h('option',{value:'any',selected:fltNeed==='any'},'缺关门或开门图'));

      const bBar=h('div',{class:'lu-ph-bbar'},
        mktSel, brandSel, scopeSel, needSel,
        h('span',{class:'sp'}),
        h('button',{type:'button',class:'btn sm',onclick:()=>luExportBrandMissingCsv(flt.items,scopeTag())},'⬇ 导出 CSV'),
        h('button',{type:'button',class:'btn sm',onclick:()=>luCopyBrandMissingJson(flt.items,scopeTag())},'📋 复制 JSON'),
        h('button',{type:'button',class:'btn sm primary',disabled:!flt.items.length,onclick:()=>{
          activeTab='sprint';
          sprintIdx=0;
          sprintDone=0;
          sprintPinnedModel='';
          sprintMode=fltNeed==='open'?'open':(fltNeed==='any'?'both':'closed');
          sprintView=pickSprintViewFor(flt.items[0]);
          draw();
        }},`⚡ 连续贴图 (${flt.items.length})`));
      box.append(bBar);

      // 目标池覆盖摘要 + 搜索过滤
      const qLower=brandQuery.trim().toLowerCase();
      const shown=qLower?flt.items.filter(m=>`${m.brand} ${m.model} ${m.seg}`.toLowerCase().includes(qLower)):flt.items;
      const targetCovPct=allData.totalU>0?Math.round(flt.targetU/allData.totalU*100):0;
      const donePct=flt.targetU>0?Math.round(flt.coveredU/flt.targetU*100):0;
      const searchInp=h('input',{class:'inp sm lu-ph-bq',value:brandQuery,placeholder:'过滤型号 / 分类…',oninput:e=>{ brandQuery=e.target.value; draw(); }});

      const listSec=h('section',{class:'lu-cal-sec'},
        h('div',{class:'lu-ph-sec-hd'},
          h('h3',null,`目标池 ${flt.targetCount} 款（占全库 ${targetCovPct}% 销量）· 已达标 ${flt.coveredCount} 款（${donePct}%）· 待补 ${flt.items.length} 款`),
          searchInp));
      if(!shown.length){
        listSec.append(h('div',{class:'lu-ph-empty-ok'},flt.items.length?'未匹配到过滤词对应的待补图型号':'🎉 当前筛选范围的目标池已全部达标！可切换至「缺开门内部图」继续补第二视角或放宽至「销量前 90%」。'));
      }else{
        const listEl=h('div',{class:'lu-ph-miss-list tall'});
        const brandPhotoCache=new Map();
        const getBP=(b,m)=>{
          const k=String(b||'').toLowerCase();
          if(!brandPhotoCache.has(k)) brandPhotoCache.set(k,sameBrandPhotos(b,''));
          return brandPhotoCache.get(k);
        };
        shown.slice(0,60).forEach(m=>{
          const targetVid=fltNeed==='open'||m.hasClosed?'open':'closed';
          const isPasteOn=pasteTarget&&pasteTarget.model===m.model;
          const singleInp=h('input',{type:'file',accept:'image/*',hidden:true});
          singleInp.onchange=async()=>{
            if(!singleInp.files||!singleInp.files[0]) return;
            const comp=await luCompressImageBlob(singleInp.files[0],{maxSide:480,hiResMaxSide:1280,trimWhite:LU_PHOTO_TRIM_WHITE});
            await luSetModelPhotoView(m.model,m.brand,targetVid,luPhotoViewLabel(targetVid),comp,{asCover:targetVid==='closed',source:'manual'});
            toast(`已为「${m.model}」上传${luPhotoViewLabel(targetVid)}`);
            bumpPhotos();
            renderLineupTab();
            draw();
          };
          const bp=!m.hasClosed?getBP(m.brand,m.model):[];
          const shareSel=bp.length?h('select',{
            class:'inp sm lu-ph-share-sel',
            title:'同外观型号直接复用同品牌已有图集（0 冗余）',
            onchange:async e=>{
              const tm=e.target.value;
              if(!tm) return;
              await luBindPhotoAlias(m.model,m.brand,tm);
              toast(`已将「${tm}」共享给「${m.model}」`);
              bumpPhotos();
              renderLineupTab();
              draw();
            },
          },h('option',{value:''},'共享同系 ▾'),...bp.slice(0,30).map(p=>h('option',{value:p.model},`${p.model}${p.views>1?` (${p.views}图)`:''}`))):null;

          listEl.append(h('div',{class:'lu-ph-miss-row'+(isPasteOn?' armed':'')},
            singleInp,
            h('span',{class:'lu-ph-m-brand'},m.brand||'—'),
            h('b',{class:'lu-ph-m-model'},m.model),
            h('span',{class:'lu-ph-m-pill'+(m.hasClosed?' open':'')},m.hasClosed?'缺开门':'缺关门'),
            h('span',{class:'lu-ph-m-u'},`${nf0.format(m.u)} 台${m.asp?` · €${m.asp}`:''}`),
            h('span',{class:'sp'}),
            shareSel,
            h('a',{class:'btn sm ghost',href:targetVid==='open'?m.searchOpenUrl:m.searchClosedUrl,target:'_blank',rel:'noopener noreferrer'},targetVid==='open'?'搜开门 ↗':'搜图 ↗'),
            h('button',{type:'button',class:'btn sm',onclick:()=>singleInp.click()},'选图'),
            h('button',{type:'button',class:'btn sm'+(isPasteOn?' primary':' ghost'),onclick:()=>{
              pasteTarget=isPasteOn?null:{model:m.model,brand:m.brand,viewId:targetVid};
              draw();
              if(pasteTarget) toast(`已锁定「${m.model} · ${luPhotoViewLabel(targetVid)}」，按 ⌘/Ctrl+V 贴图`);
            }},isPasteOn?'等待 Ctrl+V…':'粘贴')));
        });
        if(shown.length>60){
          listEl.append(h('div',{class:'lu-ph-more-note'},`仅预览前 60 款（共 ${shown.length} 款），可点「⚡ 连续贴图」逐款补齐或「⬇ 导出 CSV」交付外包`));
        }
        listSec.append(listEl);
      }
      box.append(listSec);
      return;
    }

    // ==================== Tab 3：⚡ 连续贴图流水线 ====================
    const {cur}=resolveSprintCur();
    const spHead=h('div',{class:'lu-ph-sp-bar'},
      h('div',{class:'lu-ph-sp-meta'},
        h('b',null,`${fltGroup==='ALL'?'全库':fltGroup}${fltBrand==='ALL'?'':' · '+fltBrand}`),
        h('span',{class:'note'},`本轮已贴 ${sprintDone} 张 · 队列待补 ${flt.items.length} 款`)),
      h('div',{class:'lu-ph-sp-ctrls'},
        h('select',{class:'inp sm',title:'连续贴图流转方式',onchange:e=>{
          sprintMode=e.target.value;
          sprintPinnedModel='';
          sprintView=pickSprintViewFor(cur);
          draw();
        }},
          h('option',{value:'closed',selected:sprintMode==='closed'},'仅补关门图（贴完自动下一款）'),
          h('option',{value:'both',selected:sprintMode==='both'},'关门 + 开门双图（贴完关门自动切开门）'),
          h('option',{value:'open',selected:sprintMode==='open'},'仅补开门图（贴完自动下一款）')),
        h('button',{
          type:'button',
          class:'lu-exp-chip'+(LU_PHOTO_TRIM_WHITE?' on':''),
          'aria-pressed':String(LU_PHOTO_TRIM_WHITE),
          onclick:()=>{ LU_PHOTO_TRIM_WHITE=!LU_PHOTO_TRIM_WHITE; draw(); },
        },h('i',{class:'lu-tog-st'}),'自动裁白边'),
        h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ activeTab='brand'; draw(); }},'调整筛选范围')));
    box.append(spHead);

    if(!cur){
      box.append(h('div',{class:'lu-ph-sp-done'},
        h('div',{class:'lu-ph-sp-done-t'},'🎉 当前筛选队列已全部补齐！'),
        h('p',{class:'note'},`本轮共粘贴 ${sprintDone} 张产品图，均已同步到全部对阵、大盘、报告与导出。`),
        h('button',{type:'button',class:'btn primary',onclick:()=>{ activeTab='brand'; draw(); }},'返回「全库按品牌补齐」切换其他品牌')));
      return;
    }

    const entry=luGetModelPhotoEntry(cur.model);
    const hasClosed=!!(entry&&entry.dataUrl);
    const hasOpen=!!(entry&&entry.views.some(v=>v.id==='open'));
    const curSeq=++sprintLoadSeq;

    const makeSlot=(vid,title,hintUrl,hasPic)=>{
      const armed=sprintView===vid;
      const inp=h('input',{type:'file',accept:'image/*',hidden:true});
      inp.onchange=()=>{ if(inp.files&&inp.files[0]) applySprintBlob(inp.files[0],vid); inp.value=''; };
      const prevEl=hasPic
        ? h('img',{class:'lu-ph-sp-img',alt:`${cur.model} ${title}`,src:vid==='closed'&&entry?entry.dataUrl:''})
        : h('div',{class:'lu-ph-sp-empty'},armed?'👉 当前就绪：直接按 ⌘/Ctrl+V 粘贴图片，或拖入文件':'点此切换至此槽位，再按 ⌘/Ctrl+V 粘贴');
      if(hasPic&&vid!=='closed'){
        luGetPhotoViewUrl(cur.model,vid).then(url=>{
          if(curSeq===sprintLoadSeq&&url) prevEl.src=url;
        }).catch(()=>{});
      }
      const slot=h('div',{class:'lu-ph-sp-slot'+(armed?' armed':'')+(hasPic?' filled':''),onclick:e=>{
        if(e.target.closest('button,a,input')) return;
        sprintView=vid;
        draw();
      }},
        inp,
        h('div',{class:'lu-ph-sp-shd'},
          h('b',null,title),
          h('span',{class:'lu-ph-sp-st'+(hasPic?' ok':(armed?' armed':''))},hasPic?'✓ 已配图':(armed?'等待 Ctrl+V':'未配图'))),
        h('div',{class:'lu-ph-sp-body'},prevEl),
        h('div',{class:'lu-ph-sp-sft'},
          h('a',{class:'btn sm ghost',href:hintUrl,target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗'),
          h('button',{type:'button',class:'btn sm',onclick:()=>inp.click()},hasPic?'替换图片':'选择图片…')));
      slot.ondragover=e=>{ e.preventDefault(); slot.classList.add('over'); };
      slot.ondragleave=()=>slot.classList.remove('over');
      slot.ondrop=e=>{
        e.preventDefault(); slot.classList.remove('over');
        const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
        if(f) applySprintBlob(f,vid);
      };
      return slot;
    };

    const bp=sameBrandPhotos(cur.brand,cur.model);
    let shareRow=null;
    if(!hasClosed&&bp.length){
      const shSel=h('select',{class:'inp sm'},...bp.slice(0,40).map(p=>h('option',{value:p.model},`${p.model}${p.views>1?` (${p.views} 视角)`:''}`)));
      shareRow=h('div',{class:'lu-ph-sp-share'},
        h('span',{class:'note'},'同外观型号可免找图直接复用同品牌图集：'),
        shSel,
        h('button',{type:'button',class:'btn sm',onclick:async()=>{
          if(!shSel.value) return;
          await luBindPhotoAlias(cur.model,cur.brand,shSel.value);
          sprintDone++;
          sprintPinnedModel='';
          bumpPhotos();
          renderLineupTab();
          const nextFlt=getBrandFiltered().flt;
          sprintIdx=Math.max(0,Math.min(nextFlt.items.length-1,sprintIdx));
          sprintView=pickSprintViewFor(nextFlt.items[sprintIdx]||null);
          toast(`已将「${shSel.value}」共享给「${cur.model}」→ 下一款`);
          draw();
        }},'🔗 共享并下一款'));
    }

    const spCard=h('div',{class:'lu-ph-sprint'},
      h('div',{class:'lu-ph-sp-cardhd'},
        h('div',{class:'lu-ph-sp-id'},
          h('span',{class:'lu-ph-sp-idx'},`第 ${Math.min(sprintIdx+1,Math.max(1,flt.items.length))} / ${Math.max(1,flt.items.length)} 款`),
          h('strong',null,`${cur.brand?cur.brand+' ':''}${cur.model}`),
          h('span',{class:'note'},`${cur.seg||'未分类'} · ${cur.asp!=null?fmt(cur.asp,'eur0'):'—'} · ${nf0.format(cur.u)} 台`)),
        h('div',{class:'lu-ph-sp-nav'},
          h('button',{type:'button',class:'btn sm ghost',disabled:sprintIdx<=0,onclick:()=>{ advanceSprint(-1); draw(); }},'← 上一款'),
          h('button',{type:'button',class:'btn sm',disabled:flt.items.length<=1,onclick:()=>{ advanceSprint(1); draw(); }},'跳过 / 下一款 →'))),
      h('div',{class:'lu-ph-sp-slots'},
        makeSlot('closed','关门正面（卡片默认封面）',cur.searchClosedUrl,hasClosed),
        makeSlot('open','开门内部（放大看图第二视角）',cur.searchOpenUrl,hasOpen)),
      shareRow,
      h('div',{class:'lu-ph-sp-tip'},'操作提示：浏览器右键「复制图像」后切回这里按 ⌘/Ctrl+V 即可秒存并自动跳下一个槽位/型号；键盘 ← / → 或 Enter 快速切换。'));
    box.append(spCard);
  };

  MODAL_ON_CLOSE=()=>{
    if(typeof document!=='undefined'&&document.removeEventListener){
      document.removeEventListener('paste',onPaste);
      document.removeEventListener('keydown',onKey);
    }
    const s=$('#modal .modal-box');
    if(s) s.classList.remove('lu-photo-sheet');
  };
  draw();
  $('#modal').hidden=false;
}

/* ---------- 点击卡片弹出实时型号详情（820px 紧凑两栏档案卡，无双层白框，支持合并系列切换成员） ---------- */
function openLineupCardModal(card,mr,lu){
  lu=lu||activeLineup();
  const box=$('#modalBody'), shell=$('#modal .modal-box');
  disposeCharts(box);
  shell.classList.remove('xl','lu-cal-sheet','lu-photo-sheet');
  shell.classList.add('card-sheet');
  box.innerHTML='';
  const rowMap=new Map((mr?.rows||[]).map(r=>[r.model,r]));
  const st={fam:'u',inModal:true,wide:true,period:luEffectivePeriod(lu),cardChart:null,cardRO:null};
  const cardHost=h('div',{class:'mcard lu-modal-card mc-wide'});
  const photoBar=h('div',{class:'lu-card-photo-bar'});
  let activeModel=card.repModel;

  const drawPhotoBar=()=>{
    photoBar.innerHTML='';
    const row=rowMap.get(activeModel);
    const brand=(row&&row.brand)||card.brand||'';
    const curImg=luGetModelPhoto(activeModel);
    const vCnt=luGetModelPhotoCount(activeModel);
    const fInp=h('input',{type:'file',accept:'image/*',hidden:true});
    const setBlob=async b=>{
      if(!b) return;
      const comp=await luCompressImageBlob(b,{maxSide:480,hiResMaxSide:1280,trimWhite:LU_PHOTO_TRIM_WHITE});
      await luSetModelPhoto(activeModel,brand,comp,{source:'cardModal'});
      toast(`已为「${activeModel}」更新实物图`);
      showMember(activeModel);
      if(!$('#lineupView')?.hidden) renderLineupTab();
    };
    fInp.onchange=()=>{ if(fInp.files&&fInp.files[0]) setBlob(fInp.files[0]); fInp.value=''; };
    photoBar.append(
      fInp,
      h('span',{class:'lu-cpb-none'+(curImg?' ok':'')},curImg?(vCnt>1?`已配 ${vCnt} 视角`:'已配实物图'):'线框图'),
      h('span',{class:'lu-cpb-hint'},`型号 ${activeModel} · 点图放大/切视角，或 ⌘/Ctrl+V 贴图`),
      h('span',{class:'sp'}),
      curImg?h('button',{type:'button',class:'btn sm',onclick:()=>openModelPhotoLightbox({model:activeModel,brand,fallbackUrl:curImg,onChanged:()=>showMember(activeModel)})},'🔍 大图 / 多视角'):null,
      h('a',{class:'btn sm ghost',href:luSearchPhotoUrl(brand,activeModel),target:'_blank',rel:'noopener noreferrer'},'去搜图 ↗'),
      h('button',{type:'button',class:'btn sm',onclick:()=>fInp.click()},curImg?'替换封面图':'上传实物图'),
      curImg?h('button',{type:'button',class:'btn sm danger-ghost',onclick:async()=>{
        await luDeleteModelPhoto(activeModel);
        toast(`已清除「${activeModel}」实物图`);
        showMember(activeModel);
        if(!$('#lineupView')?.hidden) renderLineupTab();
      }},'清除'):null);
  };

  const onModalPaste=async e=>{
    if($('#modal').hidden||LB_STATE.open) return;
    const items=e.clipboardData&&e.clipboardData.items;
    if(!items) return;
    for(const it of items){
      if(it.type&&it.type.startsWith('image/')){
        const f=it.getAsFile&&it.getAsFile();
        if(f){
          e.preventDefault();
          const row=rowMap.get(activeModel);
          const comp=await luCompressImageBlob(f,{maxSide:480,hiResMaxSide:1280,trimWhite:LU_PHOTO_TRIM_WHITE});
          await luSetModelPhoto(activeModel,(row&&row.brand)||card.brand||'',comp,{source:'paste'});
          toast(`已为「${activeModel}」粘贴产品实物图`);
          showMember(activeModel);
          if(!$('#lineupView')?.hidden) renderLineupTab();
          return;
        }
      }
    }
  };
  if(typeof document!=='undefined'&&document.addEventListener) document.addEventListener('paste',onModalPaste);
  MODAL_ON_CLOSE=()=>{
    if(typeof document!=='undefined'&&document.removeEventListener) document.removeEventListener('paste',onModalPaste);
  };

  const showMember=m=>{
    activeModel=m;
    drawPhotoBar();
    const row=rowMap.get(m);
    if(!row){ cardHost.innerHTML='<p class="note">该型号在当前筛选范围暂无数据</p>'; return; }
    withLineupScope(lu,()=>renderModelCard(cardHost,row,st));
  };
  if(card.members.length>1){
    const bar=h('div',{class:'lu-mem-bar'},h('span',{class:'note'},`合并系列（${card.members.length} 款成员 · 总销量 ${fmt(card.u,'int')} 台 · 加权均价 ${fmt(card.asp,'eur0')}）：`));
    card.members.forEach((m,i)=>{
      const b=h('button',{class:'chipb'+(i===0?' on':''),onclick:e=>{ $$('.chipb',bar).forEach(x=>x.classList.remove('on')); e.currentTarget.classList.add('on'); showMember(m); }},m);
      bar.append(b);
    });
    box.append(bar);
  }
  box.append(photoBar,cardHost);
  showMember(card.repModel);
  $('#modal').hidden=false;
}

/* ---------- 导出 PPTX / 高清 PNG / 剪贴板 / Excel ---------- */
async function exportLineupPptx(lu,matrix,includePk,overridePrefs,overrideEm){
  if(!window.AnyDPPT||!AnyDPPT.buildLineupPptxBlob){ toast('PPTX 导出模块未加载'); return null; }
  const title=lu.title.trim()||luDefaultTitle(lu);
  const pkTable=includePk?AnyDLineup.buildPkTable(matrix,{selectedIds:[...LINEUP_SEL],refId:LINEUP_PK_REF,orderIds:LINEUP_PK_ORDER,diffOnly:LINEUP_PK_DIFF,maxCards:6}):null;
  const prefs=overridePrefs?AnyDLineup.normCardPrefs(overridePrefs):luCardPrefs();
  const em=overrideEm&&['trim','hide','all'].includes(overrideEm)?overrideEm:luEmptyRowsMode(lu);
  const res=AnyDPPT.buildLineupPptxBlob(matrix,{
    title, period:luPeriodText(lu), market:luMarketText(lu), scope:luScopeText(lu), version:AnyDVersion.app, pkTable,
    cardPrefs:prefs, emptyRowsMode:em, bandInfo:luBandInfo(lu),
  });
  return exportOut('report',`${title}.pptx`,res.blob,'产品对阵');
}

/* 零依赖 2x Canvas 渲染高清对阵图（与 PPT 分页规划与 Web 语义色完全一致，支持实物图与线框图混排） */
async function renderLineupPngBlob(lu,matrix,overridePrefs,overrideEm){
  if(!window.AnyDPPT||!AnyDPPT.planLineupSlides) return null;
  const titleBase=lu.title.trim()||luDefaultTitle(lu);
  const prefs=overridePrefs?AnyDLineup.normCardPrefs(overridePrefs):luCardPrefs();
  const em=overrideEm&&['trim','hide','all'].includes(overrideEm)?overrideEm:luEmptyRowsMode(lu);
  const plan=AnyDPPT.planLineupSlides(matrix,{title:titleBase,cardPrefs:prefs,emptyRowsMode:em,bandInfo:luBandInfo(lu)});
  if(!plan.pages.length) return null;

  const vm=prefs.visualMode||(prefs.wireframe?'photo_wf':'none');
  const allowPhoto=vm==='photo_wf'||vm==='photo';
  const allowWf=vm==='photo_wf'||vm==='wf';
  const imgMap=new Map();
  if(allowPhoto&&typeof Image!=='undefined'){
    const urls=[...new Set((matrix&&matrix.cards||[]).map(c=>c.image).filter(Boolean))];
    await Promise.all(urls.map(u=>new Promise(res=>{
      const im=new Image();
      im.onload=()=>{ imgMap.set(u,im); res(); };
      im.onerror=()=>res();
      im.src=u;
    })));
  }

  const slideWIn=plan.slideWIn||13.3333;
  const slideHIn=plan.slideHIn||7.5;
  const maxDimIn=Math.max(slideWIn,slideHIn*plan.pages.length);
  const pxPerIn=Math.min(100,Math.max(40,Math.floor(2400/Math.max(13.3333,maxDimIn))));
  const scale=maxDimIn*pxPerIn>2400?1.5:2;
  const slideW=Math.round(slideWIn*pxPerIn);
  const slideH=Math.round(slideHIn*pxPerIn);
  const gapSlides=24;
  const totalH=plan.pages.length*slideH+(plan.pages.length-1)*gapSlides;

  const canvas=document.createElement('canvas');
  canvas.width=slideW*scale;
  canvas.height=totalH*scale;
  const ctx=canvas.getContext('2d');
  if(!ctx) return null;
  ctx.scale(scale,scale);
  ctx.fillStyle='#e2e8f0';
  ctx.fillRect(0,0,slideW,totalH);

  const ff='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  const rrect=(x,y,w,h,r)=>{
    const rad=Math.min(r,w/2,h/2);
    ctx.beginPath();
    ctx.moveTo(x+rad,y);ctx.arcTo(x+w,y,x+w,y+h,rad);ctx.arcTo(x+w,y+h,x,y+h,rad);ctx.arcTo(x,y+h,x,y,rad);ctx.arcTo(x,y,x+w,y,rad);ctx.closePath();
  };
  const clipText=(txt,maxW,font)=>{
    ctx.font=font;
    const s=String(txt||'');
    if(ctx.measureText(s).width<=maxW) return s;
    let lo=0,hi=s.length;
    while(lo<hi){ const mid=(lo+hi+1)>>1; if(ctx.measureText(s.slice(0,mid)+'…').width<=maxW) lo=mid; else hi=mid-1; }
    return s.slice(0,Math.max(1,lo))+'…';
  };
  const drawWf=(spec,bx,by,bw,bh,trueScale)=>{
    if(!spec||bw<4||bh<8) return;
    const {isBi,ox,oy,ow,oh,topH,fx,fy,fw,fh,floorY}=AnyDLineup.computeWireframeBox(spec,bx,by,bw,bh,!!trueScale);
    const slim=ow<24;
    ctx.save();
    if(trueScale){
      const flW=Math.min(bw,Math.max(ow+4,bw*0.86));
      const flX=bx+(bw-flW)/2;
      ctx.beginPath();
      ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=1;
      ctx.moveTo(flX,floorY); ctx.lineTo(flX+flW,floorY); ctx.stroke();
    }
    if(isBi){
      ctx.fillStyle='#e2e8f0'; ctx.strokeStyle='#94a3b8'; ctx.lineWidth=slim?0.8:1.1;
      rrect(ox,oy,ow,oh,3); ctx.fill(); ctx.stroke();
      const tH=Math.max(2.5,topH||oh*0.085);
      ctx.fillStyle='#cbd5e1'; rrect(ox+0.8,oy+0.8,Math.max(4,ow-1.6),tH,1.5); ctx.fill();
    }
    ctx.fillStyle='#ffffff';
    ctx.strokeStyle='#1e293b';
    ctx.lineWidth=slim?1.1:1.5;
    rrect(fx,fy,fw,fh,2.2); ctx.fill(); ctx.stroke();
    (spec.lines||[]).forEach(l=>{
      ctx.beginPath();
      ctx.lineWidth=(slim?1.0:1.4)*(l.w||1);
      ctx.moveTo(fx+l.x1*fw,fy+l.y1*fh);
      ctx.lineTo(fx+l.x2*fw,fy+l.y2*fh);
      ctx.stroke();
    });
    (spec.rects||[]).forEach(r=>{
      ctx.save();
      ctx.fillStyle='#f8fafc';
      ctx.strokeStyle='#475569';
      ctx.lineWidth=slim?0.7:0.9;
      if(r.dashed) ctx.setLineDash([2,2]);
      ctx.fillRect(fx+r.x*fw,fy+r.y*fh,Math.max(2.2,r.w*fw),Math.max(2.2,r.h*fh));
      ctx.strokeRect(fx+r.x*fw,fy+r.y*fh,Math.max(2.2,r.w*fw),Math.max(2.2,r.h*fh));
      ctx.restore();
    });
    ctx.restore();
  };

  const metaTop=[luPeriodText(lu),luMarketText(lu)].filter(Boolean).join(' · ')||'GfK 零售监测';
  const metaSub=`${matrix.cols.length} 列 · ${matrix.seriesCount} 个系列（含 ${matrix.memberCount} 款型号）`;
  const scopeNote=`口径：${luScopeText(lu)}`;

  plan.pages.forEach((pg,si)=>{
    const oy=si*(slideH+gapSlides);
    const px=v=>v*pxPerIn;
    const py=v=>oy+v*pxPerIn;
    const pgSc=pg.canvasScale!=null&&pg.canvasScale>0?pg.canvasScale:1;
    const fSc=(pxPerIn/100)*pgSc;
    const pgSlideHIn=pg.slideHIn||slideHIn;
    const totalW=pg.totalW||12.85;
    const rightX=pg.leftX+totalW;
    const titleY=pg.titleY!=null?pg.titleY:0.11;
    const titleH=pg.titleH!=null?pg.titleH:0.46;
    const titleFsPx=Math.max(6,Math.round((pg.titleFs||15.5)*1.29*(pxPerIn/100)));
    const topRuleY=pg.topRuleY!=null?pg.topRuleY:0.60;
    const footY=pg.footY!=null?pg.footY:7.14;
    const pad=pg.pad!=null?pg.pad:0.032;
    const gapX=pg.gapX!=null?pg.gapX:0.032;
    const gapY=pg.gapY!=null?pg.gapY:0.028;
    const density=pg.density||'normal';
    const rowHs=pg.rowHs&&pg.rowHs.length===pg.rows.length?pg.rowHs:pg.rows.map(()=>pg.rowH);
    const rowYs=pg.rowYs&&pg.rowYs.length===pg.rows.length?pg.rowYs:pg.rows.map((_,i)=>pg.bodyTop+i*pg.rowH);

    ctx.fillStyle='#ffffff';
    ctx.fillRect(0,oy,slideW,slideH);

    // 标题栏（随版面密度与画布比例自适应）
    const pageTitle=plan.pages.length>1?`${titleBase}（${si+1}/${plan.pages.length}）`:titleBase;
    ctx.fillStyle='#1d1d1f';
    ctx.font=`700 ${titleFsPx}px ${ff}`;
    ctx.textAlign='left'; ctx.textBaseline='middle';
    ctx.fillText(clipText(pageTitle,px(totalW*0.64),ctx.font),px(pg.leftX),py(titleY+titleH/2));
    ctx.textAlign='right';
    ctx.fillStyle='#334155'; ctx.font=`600 ${Math.max(5,(density==='ultra'?9.5:density==='dense'?10.5:11.5)*fSc).toFixed(1)}px ${ff}`;
    ctx.fillText(metaTop,px(rightX),py(titleY+titleH*0.32));
    ctx.fillStyle='#64748b'; ctx.font=`500 ${Math.max(4.5,(density==='ultra'?8.5:density==='dense'?9.2:10)*fSc).toFixed(1)}px ${ff}`;
    ctx.fillText(metaSub,px(rightX),py(titleY+titleH*0.74));
    ctx.fillStyle='#015aaa';
    ctx.fillRect(px(pg.leftX),py(topRuleY),px(totalW),Math.max(1,2*fSc));

    // 左上角
    ctx.fillStyle='#f1f5f9'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=0.8;
    ctx.fillRect(px(pg.leftX),py(pg.gridTop),px(pg.yColW),px(pg.superH+pg.colHeadH));
    ctx.strokeRect(px(pg.leftX),py(pg.gridTop),px(pg.yColW),px(pg.superH+pg.colHeadH));
    ctx.textAlign='center'; ctx.fillStyle='#1d1d1f'; ctx.font=`700 ${pg.yColW<0.80?9.2:11}px ${ff}`;
    const cornerH=pg.superH+pg.colHeadH;
    const showCornerSub=cornerH>=0.42;
    ctx.fillText(clipText(plan.rowAxisLabel||'价格档',px(pg.yColW-0.06),ctx.font),px(pg.leftX+pg.yColW/2),py(pg.gridTop+cornerH/2-(showCornerSub?0.07:0)));
    if(showCornerSub){
      ctx.fillStyle='#64748b'; ctx.font=`500 ${pg.yColW<0.80?7.2:9}px ${ff}`;
      ctx.fillText(clipText(AnyDLineup.bandInfoSubtitle(plan.bandInfo,plan.rowAxis),px(pg.yColW-0.06),ctx.font),px(pg.leftX+pg.yColW/2),py(pg.gridTop+cornerH/2+0.08));
    }

    // 双层一级表头（FS/BI 蓝紫；3D 多分组采用柔和四色交替 + 分组占比）
    const sgPal=[['#e9f1fb','#015aaa'],['#e6f4f1','#0f766e'],['#efebf9','#4f4698'],['#fef3c7','#b45309']];
    if(pg.hasSuper){
      let cur=0;
      const sgFs=density==='ultra'?9.5:density==='dense'?10.5:11.5;
      pg.sgs.forEach((g,gi)=>{
        let sw=0; for(let k=0;k<g.span;k++) sw+=pg.colWs[cur+k]||0;
        const gx=pg.colXs[cur];
        const [bg,fg]=g.label==='自由式'?['#e9f1fb','#015aaa']:g.label==='嵌入式'?['#efebf9','#4f4698']:plan.subColAxis?sgPal[(g.toneIdx!=null?g.toneIdx:gi)%4]:['#f1f5f9','#334155'];
        const sgTxt=(plan.subColAxis&&g.shareU>0.004&&sw>=1.45)?`${g.label||'其他'} · ${(g.shareU*100).toFixed(0)}%`:(g.label||'其他');
        ctx.fillStyle=bg;
        ctx.fillRect(px(gx),py(pg.gridTop),px(sw),px(pg.superH));
        ctx.strokeRect(px(gx),py(pg.gridTop),px(sw),px(pg.superH));
        ctx.fillStyle=fg;
        ctx.font=`700 ${sgFs}px ${ff}`; ctx.textAlign='center';
        ctx.fillText(clipText(sgTxt,px(sw-0.08),ctx.font),px(gx+sw/2),py(pg.gridTop+pg.superH/2));
        cur+=g.span;
      });
    }

    // 列标题 + 覆盖率进度条（明确标清占盘/占选份额与覆盖率，窄列自动简写）
    pg.cols.forEach((c,ci)=>{
      const cx=pg.colXs[ci], cw=pg.colWs[ci], cy=pg.gridTop+pg.superH;
      const cov=Math.max(0,Math.min(100,(c.coverageU||0)*100));
      const lblFs=cw<0.85?8.8:cw<1.10?9.8:11.5;
      const statFs=cw<0.85?7.0:cw<1.10?8.0:9.5;
      const covTxt=AnyDLineup.formatColStatLabel(c,matrix,{mode:'export',colWidthIn:cw});
      ctx.fillStyle='#f8fafc'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=0.8;
      ctx.fillRect(px(cx),py(cy),px(cw),px(pg.colHeadH));
      ctx.strokeRect(px(cx),py(cy),px(cw),px(pg.colHeadH));
      ctx.textAlign='center'; ctx.fillStyle='#1d1d1f'; ctx.font=`700 ${lblFs}px ${ff}`;
      ctx.fillText(clipText(c.label,px(cw-0.06),ctx.font),px(cx+cw/2),py(cy+pg.colHeadH*0.30));
      ctx.fillStyle='#64748b'; ctx.font=`500 ${statFs}px ${ff}`;
      ctx.fillText(clipText(covTxt,px(cw-0.05),ctx.font),px(cx+cw/2),py(cy+pg.colHeadH*0.64));
      const bp=Math.min(0.14,cw*0.11), bw=Math.max(0.18,cw-bp*2);
      const barOff=pg.colHeadH<0.36?0.052:0.08;
      const barPxH=pg.colHeadH<0.36?2.6:3.5;
      ctx.fillStyle='#e2e8f0'; rrect(px(cx+bp),py(cy+pg.colHeadH-barOff),px(bw),barPxH,2); ctx.fill();
      if(cov>0.5){ ctx.fillStyle='#015aaa'; rrect(px(cx+bp),py(cy+pg.colHeadH-barOff),px(Math.max(0.03,bw*cov/100)),barPxH,2); ctx.fill(); }
    });

    // 行与卡片（使用弹性行高 rowHs / rowYs + 同行双指标合并渲染）
    pg.rows.forEach((row,ri)=>{
      const ry=rowYs[ri], rhCur=rowHs[ri];
      ctx.fillStyle='#f8fafc'; ctx.strokeStyle='#cbd5e1'; ctx.lineWidth=0.7;
      ctx.fillRect(px(pg.leftX),py(ry),px(pg.yColW),px(rhCur));
      ctx.strokeRect(px(pg.leftX),py(ry),px(pg.yColW),px(rhCur));
      const rh=AnyDLineup.buildRowHeaderLines(row,plan,plan.bandInfo);
      const maxInfo=rhCur>=0.72?3:rhCur>=0.52?2:rhCur>=0.36?1:0;
      const rhLines=rh.lines.slice(0,maxInfo);
      const hasInfo=rhLines.length>0||(rh.showBar&&rhCur>=0.40);
      ctx.textAlign='center'; ctx.textBaseline='middle';
      const cxY=px(pg.leftX+pg.yColW/2);
      const bLblFs=rhCur<0.34?8.0:rhCur<0.52?9.0:pg.yColW<0.80?9.4:10.5;
      const bSubFs=rhCur<0.46?6.6:rhCur<0.58?7.4:8.4;
      if(hasInfo){
        const stepIn=rhLines.length>=3?Math.min(0.135,(rhCur-0.16)/3.6):Math.min(0.145,(rhCur-0.14)/Math.max(1.5,rhLines.length+0.8));
        const topOff=rhCur<0.44?0.10:(rhLines.length>=3?0.12:(rhLines.length===2?0.15:0.18));
        ctx.fillStyle=row.isEmpty?'#94a3b8':'#1d1d1f'; ctx.font=`700 ${bLblFs}px ${ff}`;
        ctx.fillText(clipText(row.band.label,px(pg.yColW-0.06),ctx.font),cxY,py(ry+topOff));
        rhLines.forEach((ln,li)=>{
          ctx.fillStyle='#'+(ln.colorHex||'64748b');
          ctx.font=`${ln.bold?'700':'500'} ${bSubFs}px ${ff}`;
          ctx.fillText(clipText(ln.text,px(pg.yColW-0.06),ctx.font),cxY,py(ry+topOff+(li+1)*stepIn));
        });
        if(rh.showBar&&rhCur>=0.40){
          const bp=Math.min(0.06,pg.yColW*0.08), bw=Math.max(0.18,pg.yColW-bp*2), by=ry+rhCur-(rhCur<0.48?0.055:0.078);
          const rel=rh.barRel||0;
          const bPxH=rhCur<0.48?2.6:3.5;
          ctx.fillStyle='#e2e8f0'; rrect(px(pg.leftX+bp),py(by),px(bw),bPxH,2); ctx.fill();
          if(rel>0.01){
            const mw=Math.max(0.03,bw*rel);
            ctx.fillStyle=rh.isKey?'#60a5fa':'#93c5fd'; rrect(px(pg.leftX+bp),py(by),px(mw),bPxH,2); ctx.fill();
            if(plan.focusLabel&&rh.barFocusRatio>0.01){
              const fw=Math.max(0.02,mw*Math.max(0,Math.min(1,rh.barFocusRatio)));
              ctx.fillStyle='#015aaa'; rrect(px(pg.leftX+bp),py(by),px(fw),bPxH,2); ctx.fill();
            }
          }
        }
      }else{
        ctx.fillStyle=row.isEmpty?'#94a3b8':'#1d1d1f'; ctx.font=`700 ${bLblFs}px ${ff}`;
        ctx.fillText(clipText(row.band.label,px(pg.yColW-0.06),ctx.font),cxY,py(ry+rhCur/2));
      }

      pg.cols.forEach((c,ci)=>{
        const cx=pg.colXs[ci], cw=pg.colWs[ci];
        const cp=pg.cellPlans[ri][ci];
        const oppOn=prefs.showOppGaps&&!cp.cards.length&&cp.mktU>0;
        ctx.fillStyle=oppOn?'#fffbeb':(ri%2===1?'#f8fafc':'#ffffff');
        ctx.strokeStyle='#e2e8f0'; ctx.lineWidth=0.6;
        ctx.fillRect(px(cx),py(ry),px(cw),px(rhCur));
        ctx.strokeRect(px(cx),py(ry),px(cw),px(rhCur));
        if(oppOn){
          ctx.textAlign='center';
          if(rhCur<0.34){
            ctx.fillStyle='#b45309'; ctx.font=`700 8px ${ff}`;
            ctx.fillText(clipText(`机会 ${AnyDLineup.formatUnitsShort(cp.mktU)}`,px(cw-0.06),ctx.font),px(cx+cw/2),py(ry+rhCur/2));
          }else{
            ctx.fillStyle='#b45309'; ctx.font=`700 9px ${ff}`;
            ctx.fillText('机会带',px(cx+cw/2),py(ry+rhCur/2-0.065));
            ctx.fillStyle='#92400e'; ctx.font=`500 8.5px ${ff}`;
            ctx.fillText(`大盘 ${AnyDLineup.formatUnitsShort(cp.mktU)}`,px(cx+cw/2),py(ry+rhCur/2+0.075));
          }
          return;
        }
        if(!cp.cards.length) return;
        const {visible,folded,colsInCell,rowsInCell,slotW,slotH}=cp;
        const blockW=colsInCell*slotW+Math.max(0,colsInCell-1)*gapX;
        const blockH=rowsInCell*slotH+Math.max(0,rowsInCell-1)*gapY;
        const startX=cx+pad+Math.max(0,(cw-pad*2-blockW)/2);
        const startY=ry+pad+Math.max(0,(rhCur-pad*2-blockH)/2);
        visible.forEach((card,ki)=>{
          const gc=ki%colsInCell, gr=Math.floor(ki/colsInCell);
          const sx=startX+gc*(slotW+gapX), sy=startY+gr*(slotH+gapY);
          const isFocus=!!(prefs.focusHighlight&&plan.multiBrand&&card.isFocus);
          const bClr=luBrandColor(card.brand);
          // 透明无外框风格：关注品牌仅用左侧细强调线，保持与透明底 PPT 一致
          if(isFocus){
            ctx.fillStyle=bClr;
            rrect(px(sx),py(sy+0.015),Math.max(2,px(0.026)),Math.max(6,px(slotH-0.03)),1.5); ctx.fill();
          }

          const photoImg=allowPhoto&&card.image?imgMap.get(card.image):null;
          const hasPhoto=!!photoImg;
          const hasWf=!hasPhoto&&allowWf;
          const visualW=hasPhoto
            ?Math.min((prefs.photoSize==='lg'?0.68:0.58)*pgSc,Math.min(slotW*0.38,Math.max(0.04*pgSc,slotW*(prefs.photoSize==='lg'?0.34:0.29))))
            :(hasWf?Math.min(0.54*pgSc,Math.min(slotW*0.34,Math.max(0.04*pgSc,slotW*0.27))):0);
          if(hasPhoto){
            const bx=px(sx+0.008*pgSc), by=py(sy+0.008*pgSc), bw=px(Math.max(0.02,visualW-0.014*pgSc)), bh=px(Math.max(0.02,slotH-0.016*pgSc));
            const iw=photoImg.naturalWidth||photoImg.width||1, ih=photoImg.naturalHeight||photoImg.height||1;
            const sc=Math.min(bw/iw,bh/ih);
            const dw=iw*sc, dh=ih*sc;
            ctx.drawImage(photoImg,bx+(bw-dw)/2,by+(bh-dh)/2,dw,dh);
          }else if(hasWf){
            drawWf(card.wireframe||AnyDLineup.buildWireframeSpec(card),px(sx+0.008*pgSc),py(sy+0.008*pgSc),px(Math.max(0.02,visualW-0.014*pgSc)),px(Math.max(0.03,slotH-0.016*pgSc)),!!prefs.wfTrueScale);
          }

          const isBi=String(card.fb||'').toUpperCase()==='BI'||!!(card.wireframe&&card.wireframe.builtIn);
          if(isBi&&slotW>=0.64&&slotH>=0.36){
            const bw2=slotW<0.90?16:20, bh2=slotH<0.44?11:13;
            ctx.fillStyle='#efebf9';
            rrect(px(sx+slotW)-bw2-2,py(sy)+2,bw2,bh2,3); ctx.fill();
            ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillStyle='#4f4698'; ctx.font=`700 ${slotH<0.44?6.2:7.2}px ${ff}`;
            ctx.fillText('BI',px(sx+slotW)-bw2/2-2,py(sy)+2+bh2/2);
          }

          const tx=px(sx+0.014+visualW), tw=Math.max(24,px(slotW-0.024-visualW));
          const rawLines=AnyDLineup.buildCardLines(card,prefs);
          const badgeTxt=slotW<1.05
            ?(card.badge==='量额双首'?'★双首':card.badge==='销量第1'?'★量#1':card.badge==='销额第1'?'★额#1':'')
            :(card.badge==='量额双首'?'★量额双首':card.badge==='销量第1'?'★量#1':card.badge==='销额第1'?'★额#1':'');
          const hasTop=plan.showBrand||!!badgeTxt;
          const maxBodyRows=Math.max(2,(cp.maxCardLines||rawLines.length+(hasTop?1:0))-(hasTop?1:0));
          const vRows=AnyDLineup.compactCardLines
            ?AnyDLineup.compactCardLines(rawLines,{compact:!!cp.compactMode,maxLines:maxBodyRows,slotW})
            :rawLines.map(ln=>({parts:[ln],isModel:ln.id==='model'}));
          const dltClr=d=>d==='up'?'#15803d':d==='down'?'#dc2626':d==='new'?'#2563eb':'#64748b';
          const allItems=[
            ...(hasTop?[{parts:[{text:`${plan.showBrand?(card.brand||''):''}${badgeTxt?(plan.showBrand?' ':'')+badgeTxt:''}`,color:bClr,bold:true,small:true}],isModel:false}]:[]),
            ...vRows.map(vr=>({
              isModel:!!vr.isModel,
              parts:vr.parts.map(ln=>({text:ln.text,delta:ln.delta||'',deltaDir:ln.deltaDir||'',color:'#'+(ln.hex||'1d1d1f'),bold:!!ln.bold,small:!!ln.small})),
            })),
          ];
          const availPx=Math.max(12,px(slotH-0.02));
          const pitch=availPx/Math.max(1,allItems.length);
          const maxFsByW=slotW>=1.55?10.5:slotW>=1.05?9.2:slotW>=0.82?8.0:7.2;
          const baseFs=Math.max(4.0,Math.min(maxFsByW,pitch*0.80));
          const startY=py(sy+slotH/2)-((allItems.length-1)*pitch)/2;
          ctx.textAlign='left'; ctx.textBaseline='middle';
          allItems.forEach((rowIt,li)=>{
            const yPos=startY+li*pitch;
            if(rowIt.parts.length===1){
              const it=rowIt.parts[0];
              const fs=rowIt.isModel?Math.min(maxFsByW+1.0,Math.max(4.4,baseFs*1.08)):(it.small?Math.max(4.0,baseFs*0.88):baseFs);
              ctx.font=`${it.bold?'700':'500'} ${fs.toFixed(1)}px ${ff}`;
              if(it.delta){
                const dStr=` (${it.delta})`;
                const mainW=ctx.measureText(it.text).width;
                ctx.fillStyle=it.color;
                ctx.fillText(clipText(it.text,Math.max(20,tw-22),ctx.font),tx,yPos);
                ctx.font=`700 ${Math.max(4.0,fs*0.88).toFixed(1)}px ${ff}`;
                ctx.fillStyle=dltClr(it.deltaDir);
                ctx.fillText(dStr,tx+Math.min(mainW,Math.max(20,tw-22)),yPos);
              }else{
                ctx.fillStyle=it.color;
                ctx.fillText(clipText(it.text,tw,ctx.font),tx,yPos);
              }
            }else{
              // 同行双指标逐段着色绘制（最低可压至 4.0px ≈ 3pt）
              let fs=Math.max(4.0,baseFs*0.92);
              const joined=rowIt.parts.map(p=>p.text+(p.delta?`(${p.delta})`:'')).join(' · ');
              ctx.font=`600 ${fs.toFixed(1)}px ${ff}`;
              const measured=ctx.measureText(joined).width;
              if(measured>tw&&measured>0) fs=Math.max(4.0,fs*(tw/measured)*0.97);
              let curX=tx;
              rowIt.parts.forEach((p,pi)=>{
                if(curX>=tx+tw-4) return;
                if(pi>0){
                  ctx.font=`500 ${fs.toFixed(1)}px ${ff}`;
                  ctx.fillStyle='#94a3b8';
                  const sep=' · ';
                  ctx.fillText(sep,curX,yPos);
                  curX+=ctx.measureText(sep).width;
                }
                ctx.font=`${p.bold?'700':'500'} ${fs.toFixed(1)}px ${ff}`;
                ctx.fillStyle=p.color;
                const remW=Math.max(8,tx+tw-curX);
                const tClip=clipText(p.text,remW,ctx.font);
                ctx.fillText(tClip,curX,yPos);
                curX+=ctx.measureText(tClip).width;
                if(p.delta&&curX<tx+tw-12){
                  const dStr=`(${p.delta})`;
                  ctx.font=`700 ${Math.max(4.0,fs*0.88).toFixed(1)}px ${ff}`;
                  ctx.fillStyle=dltClr(p.deltaDir);
                  ctx.fillText(dStr,curX,yPos);
                  curX+=ctx.measureText(dStr).width;
                }
              });
            }
          });
        });

        if(folded.length){
          const fi=visible.length, gc=fi%colsInCell, gr=Math.floor(fi/colsInCell);
          const ox=startX+gc*(slotW+gapX), oy2=startY+gr*(slotH+gapY);
          ctx.fillStyle='#eff6ff';
          rrect(px(ox),py(oy2),px(slotW),px(slotH),3.5); ctx.fill();
          ctx.textAlign='center'; ctx.fillStyle='#015aaa'; ctx.font=`700 ${slotH<0.30?6.5:slotH<0.36?7.5:9.0}px ${ff}`;
          ctx.fillText(`+${folded.length} 系列`,px(ox+slotW/2),py(oy2+slotH/2-(slotH>=0.34?0.065:0)));
          if(slotH>=0.34&&folded[0]){
            ctx.fillStyle='#475569'; ctx.font=`500 ${slotH<0.40?5.6:7.0}px ${ff}`;
            ctx.fillText(clipText(`${folded[0].displayName} €${Math.round(folded[0].asp||0)}`,px(slotW-0.05),ctx.font),px(ox+slotW/2),py(oy2+slotH/2+0.075));
          }
        }
      });
    });

    // 3D 一级分组边界竖线
    if(pg.hasSuper&&plan.subColAxis){
      let cur=0;
      pg.sgs.forEach((g,gi)=>{
        if(gi>0){
          const gx=pg.colXs[cur];
          ctx.fillStyle='#94a3b8';
          ctx.fillRect(px(gx)-1,py(pg.gridTop),2,py(pg.bodyBottom)-py(pg.gridTop));
        }
        cur+=g.span;
      });
    }

    // 页脚
    const footMidY=Math.min(pgSlideHIn-0.10*pgSc,footY+0.11*pgSc);
    ctx.textAlign='left'; ctx.fillStyle='#64748b'; ctx.font=`500 ${Math.max(4.5,(density==='ultra'?8.2:9.5)*fSc).toFixed(1)}px ${ff}`;
    ctx.fillText(clipText(scopeNote,px(totalW-2.4*pgSc),ctx.font),px(pg.leftX),py(footMidY));
    ctx.textAlign='right';
    ctx.fillText(`AnyD v${AnyDVersion.app} · ${pg.pageNo} / ${pg.totalPages}`,px(rightX),py(footMidY));
  });

  return new Promise(resolve=>{
    if(canvas.toBlob) canvas.toBlob(b=>resolve(b),'image/png');
    else resolve(null);
  });
}

async function exportLineupPng(lu,matrix,copyOnly){
  const title=lu.title.trim()||luDefaultTitle(lu);
  let preHandle=null;
  if(!copyOnly&&!isAutoExport()&&exportAskSaveOn()&&typeof window.showSaveFilePicker==='function'){
    const fh=await pickSaveHandle(`${title}.png`);
    if(fh&&fh.cancelled){ toast('已取消保存'); return null; }
    if(fh&&typeof fh.createWritable==='function') preHandle=fh;
  }
  const blob=await renderLineupPngBlob(lu,matrix);
  if(!blob){ toast('当前没有可导出的对阵画布'); return null; }
  if(copyOnly){
    try{
      if(navigator.clipboard&&typeof ClipboardItem!=='undefined'){
        await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
        toast('已复制高清对阵图到剪贴板，可直接粘贴到企微 / PPT');
        return true;
      }
    }catch(e){}
    toast('当前浏览器不支持直接写剪贴板，已自动保存为高清 PNG');
  }
  return exportOut('chart',`${title}.png`,blob,'产品对阵',{handle:preHandle});
}

/* 16:9 PPT 分页缩略预览弹窗（复用 AnyDPPT.planLineupSlides，导出前零惊喜核对） */
function openLineupPptPreviewModal(lu,matrix){
  if(!window.AnyDPPT||!AnyDPPT.planLineupSlides){ toast('PPT 分页规划模块未加载'); return; }
  const titleBase=lu.title.trim()||luDefaultTitle(lu);
  const prefs=luCardPrefs();
  const em=luEmptyRowsMode(lu);
  const plan=AnyDPPT.planLineupSlides(matrix,{title:titleBase,cardPrefs:prefs,emptyRowsMode:em,bandInfo:luBandInfo(lu)});

  const modal=$('#modal');
  const box=$('#modalBody');
  const inner=$('.modal-box',modal);
  if(inner){ inner.classList.remove('compact'); inner.classList.add('xl'); }
  box.innerHTML='';

  const statTone=(plan.overflowCards>0||plan.hiddenWfCards>0)?'warn':'ok';
  const isCanvas=plan.fitMode==='canvas';
  const canvasDim=isCanvas?`${(plan.slideWIn||13.333).toFixed(1)}×${(plan.slideHIn||7.5).toFixed(1)} in`+(plan.canvasScale<0.995?` · 等比缩 ${Math.round(plan.canvasScale*100)}%`:''):'';
  const fitTag=isCanvas
    ?`（大画布单页 · ${canvasDim}）`
    :(plan.totalPages===1&&plan.fitMode==='single'
      ?`（16:9 单页${plan.adaptiveNotes&&plan.adaptiveNotes.length?' · '+plan.adaptiveNotes.slice(0,2).join('/'):''}）`
      :(plan.fitMode==='multi'?'（宽松分页）':''));
  const statText=`共 ${plan.totalPages} 页${isCanvas?'大画布':' 16:9'} PPT${fitTag} · ${plan.totalCards} 张卡`
    +(plan.twoRowCells?` · ${plan.twoRowCells} 格多行排布`:'')
    +(plan.overflowCards?` · ⚠ ${plan.overflowCards} 张折入 +N 摘要`:' · 0 折叠')
    +(plan.hiddenWfCards?` · ⚠ ${plan.hiddenWfCards} 张窄槽无图`:(prefs.wireframe?' · 图示全保留':''));

  const head=h('div',{class:'lu-pv-hd'},
    h('div',{class:'lu-pv-hl'},
      h('h3',null,`${isCanvas?'PPT 大画布预览':'PPT 16:9 分页预览'} · ${titleBase}`),
      h('div',{class:'lu-pv-stat '+statTone},statText)),
    h('div',{class:'lu-pv-acts'},
      h('button',{type:'button',class:'btn sm',onclick:()=>exportLineupPng(lu,matrix,false)},'导出高清图 (.png)'),
      h('button',{type:'button',class:'btn sm primary',onclick:()=>exportLineupPptx(lu,matrix,false)},'⬇ 导出此版 PPT')));

  const grid=h('div',{class:'lu-pv-grid'});
  if(!plan.pages.length){
    grid.append(h('div',{class:'empty'},'当前阵容暂无可预览的卡片'));
  }else{
    plan.pages.forEach(pg=>{
      const totW=pg.totalW||12.85;
      const yPct=(pg.yColW/totW*100).toFixed(2);
      const colPcts=pg.colWs.map(w=>(w/totW*100).toFixed(2));
      const pgW=pg.slideWIn||plan.slideWIn||13.3333;
      const pgH=pg.slideHIn||plan.slideHIn||7.5;
      const ar=Math.max(0.55,Math.min(3.6,pgW/Math.max(1,pgH)));
      const slideCanvas=h('div',{class:'lu-pv-canvas',style:`aspect-ratio:${ar.toFixed(3)}`});
      slideCanvas.append(h('div',{class:'lu-pv-stitle'},
        h('b',null,plan.pages.length>1?`${titleBase}（${pg.pageNo}/${pg.totalPages}）`:titleBase),
        h('span',null,`${pg.cols.length} 列 × ${pg.rows.length} 档${isCanvas?` · ${pgW.toFixed(1)}×${pgH.toFixed(1)} in`:''}`)));

      const tbl=h('div',{class:'lu-pv-tbl'});
      if(pg.hasSuper){
        const sgRow=h('div',{class:'lu-pv-row sg'},h('div',{class:'lu-pv-y',style:`width:${yPct}%`},''));
        let cur=0;
        pg.sgs.forEach((g,gi)=>{
          let w=0; for(let k=0;k<g.span;k++) w+=pg.colWs[cur+k]||0;
          const sgCls=g.label==='自由式'?'fs':g.label==='嵌入式'?'bi':(plan.subColAxis?`t${(g.toneIdx!=null?g.toneIdx:gi)%4}`:'ot');
          const gsep=gi>0&&plan.subColAxis?' gsep':'';
          const sgTxt=(plan.subColAxis&&g.shareU>0.004)?`${g.label||'其他'} · ${(g.shareU*100).toFixed(0)}%`:(g.label||'其他');
          sgRow.append(h('div',{class:`lu-pv-sg ${sgCls}${gsep}`,style:`width:${(w/totW*100).toFixed(2)}%`},sgTxt));
          cur+=g.span;
        });
        tbl.append(sgRow);
      }
      const chRow=h('div',{class:'lu-pv-row ch'},h('div',{class:'lu-pv-y',style:`width:${yPct}%`},matrix.rowAxisLabel||'价格档'));
      pg.cols.forEach((c,ci)=>chRow.append(h('div',{class:'lu-pv-ch'+(c.groupStart&&plan.subColAxis?' gsep':''),style:`width:${colPcts[ci]}%`},c.label)));
      tbl.append(chRow);

      const body=h('div',{class:'lu-pv-body'});
      pg.rows.forEach((row,ri)=>{
        const rFlex=(pg.rowHs&&pg.rowHs[ri]!=null)?pg.rowHs[ri]:(pg.rowH||1);
        const rEl=h('div',{class:'lu-pv-row body',style:`flex:${rFlex.toFixed(3)} 0 0`},h('div',{class:'lu-pv-y',style:`width:${yPct}%`},row.band.label));
        pg.cols.forEach((c,ci)=>{
          const cp=pg.cellPlans[ri][ci];
          const oppOn=prefs.showOppGaps&&!cp.cards.length&&cp.mktU>0;
          const cellEl=h('div',{class:'lu-pv-cell'+(oppOn?' opp':'')+(c.groupStart&&plan.subColAxis?' gsep':''),style:`width:${colPcts[ci]}%;grid-template-columns:repeat(${cp.colsInCell},minmax(0,1fr))`});
          if(oppOn){
            cellEl.append(h('span',{class:'lu-pv-opp'},`机会 ${AnyDLineup.formatUnitsShort(cp.mktU)}`));
          }else{
            cp.visible.forEach(card=>{
              const isFocus=!!(prefs.focusHighlight&&plan.multiBrand&&card.isFocus);
              cellEl.append(h('div',{class:'lu-pv-card'+(isFocus?' focus':''),title:`${card.brand} ${card.displayName}`},
                cp.canWf?h('i',{class:'lu-pv-wf'}):null,
                h('span',null,card.displayName)));
            });
            if(cp.folded.length){
              cellEl.append(h('div',{class:'lu-pv-more',title:cp.folded.map(x=>x.displayName).join(', ')},`+${cp.folded.length}`));
            }
          }
          rEl.append(cellEl);
        });
        body.append(rEl);
      });
      tbl.append(body);
      slideCanvas.append(tbl);

      const pageNote=`第 ${pg.pageNo}/${pg.totalPages} 页 · ${pg.rows[0].band.label}～${pg.rows[pg.rows.length-1].band.label}`
        +(pg.overflowCards?` · ⚠ 折叠 ${pg.overflowCards} 张`:'')
        +(pg.hiddenWfCards?` · ${pg.hiddenWfCards} 张窄槽无图`:'');
      grid.append(h('div',{class:'lu-pv-item'},slideCanvas,h('div',{class:'lu-pv-cap'+(pg.overflowCards||pg.hiddenWfCards?' warn':'')},pageNote)));
    });
  }

  box.append(head,grid);
  modal.hidden=false;
}
async function exportLineupExcel(lu,matrix){
  await ensureXLSX();
  const title=lu.title.trim()||luDefaultTitle(lu);
  const sgHdr=matrix.subColAxis?(matrix.colAxisLabel||'列1分组'):'列分组';
  const colHdr=matrix.subColAxis?(matrix.subColAxisLabel||'列2子列'):(matrix.colAxisLabel||'列名称');
  const rows=[[sgHdr,colHdr,matrix.rowAxisLabel||'价位段','品牌','集团','系列名称','成员型号数','成员明细','徽章','均价€','销量','销售额€','容积L','能效','尺寸(mm)','上市时间','核心配置']];
  matrix.rows.forEach(r=>{
    r.cells.forEach((cell,ci)=>{
      const col=matrix.cols[ci];
      cell.cards.forEach(c=>{
        rows.push([col.superGroup||'', col.label, r.band.label, c.brand, c.group, c.displayName, c.members.length, c.members.join(' / '), c.badge||'',
          Number.isFinite(c.asp)?Math.round(c.asp):'', Math.round(c.u||0), Number.isFinite(c.e)?Math.round(c.e):'', c.vol||'', c.eec||'', c.dims||'', c.launchYm||'', (c.features||[]).join('/')]);
      });
    });
  });
  const wb=XLSX.utils.book_new();
  const ws=XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb,ws,'产品阵容对阵');
  const buf=XLSX.write(wb,{bookType:'xlsx',type:'array'});
  return exportOut('table',`${title}.xlsx`,new Blob([buf],{type:XLSX_TYPE}),'产品对阵');
}

/* ---------- 报告嵌入渲染器（HTML / Word / 报告页复用，与 Web / PPT 所见即所得） ---------- */
function luMatrixHtml(matrix,cardPrefs){
  if(!matrix||!matrix.cols||!matrix.cols.length) return '<p class="note">（暂无对阵数据）</p>';
  const prefs=AnyDLineup.normCardPrefs(cardPrefs||luCardPrefs());
  const showBrand=AnyDLineup.cardShowBrand(prefs,{multiBrand:matrix.multiBrand});
  const hasSuper=matrix.superGroups&&matrix.superGroups.length>0;
  const is3d=!!matrix.subColAxis;
  const sgPal=[['#e9f1fb','#015aaa'],['#e6f4f1','#0f766e'],['#efebf9','#4f4698'],['#fef3c7','#b45309']];
  const rowHeadLbl=matrix.rowAxisLabel||'价格档 EUR';
  const sgRow=hasSuper?`<tr><th rowspan="2" style="background:#f1f5f9;text-align:center;min-width:74px">${esc(rowHeadLbl)}</th>${matrix.superGroups.map((g,gi)=>{
    const [bg,fg]=g.label==='自由式'?['#e9f1fb','#015aaa']:g.label==='嵌入式'?['#efebf9','#4f4698']:is3d?sgPal[(g.toneIdx!=null?g.toneIdx:gi)%4]:['#f1f5f9','#334155'];
    const sep=(gi>0&&is3d)?';border-left:2px solid #94a3b8':'';
    const pct=(is3d&&g.shareU>0.004)?` <span style="font-weight:500;opacity:.8">· ${(g.shareU*100).toFixed(0)}%</span>`:'';
    return `<th colspan="${g.span}" style="background:${bg};color:${fg};text-align:center${sep}">${esc(g.label||'其他')}${pct}</th>`;
  }).join('')}</tr>`:'';
  const shareTag=(matrix.pickDenomMode==='picked'&&matrix.hasAxisPicks)?'占选':'占盘';
  const colRow=`<tr>${hasSuper?'':`<th style="background:#f1f5f9;text-align:center">${esc(rowHeadLbl)}</th>`}${matrix.cols.map(c=>`<th style="background:#f8fafc;color:#1d1d1f;text-align:center${c.groupStart&&is3d?';border-left:2px solid #94a3b8':''}"><div>${esc(c.label)}</div><div style="font-size:10px;font-weight:400;color:#64748b">${nf0.format(Math.round(c.totalU))}台 · ${shareTag}${((c.shareU||0)*100).toFixed(1)}% · 覆盖${((c.coverageU||0)*100).toFixed(1)}%</div></th>`).join('')}</tr>`;
  const bodyRows=matrix.rows.map(r=>{
    const rh=AnyDLineup.buildRowHeaderLines(r,matrix,matrix.bandInfo);
    const rhHtml=rh.lines.map(ln=>`<div style="font-size:9.5px;font-weight:${ln.bold?'700':'400'};color:#${ln.colorHex||'64748b'};margin-top:2px">${esc(ln.text)}</div>`).join('');
    return `<tr><th style="background:#f8fafc;text-align:center;white-space:nowrap"><div>${esc(r.band.label)}</div>${rhHtml}</th>${r.cells.map((cell,ci)=>{
    const sepStyle=(is3d&&matrix.cols[ci]&&matrix.cols[ci].groupStart)?'border-left:2px solid #94a3b8;':'';
    if(!cell.cards.length){
      if(prefs.showOppGaps&&cell.mktU>0) return `<td style="${sepStyle}background:#fffbeb;text-align:center;vertical-align:middle;padding:4px"><div style="font-size:10px;font-weight:700;color:#b45309">机会带</div><div style="font-size:9.5px;color:#92400e">大盘 ${esc(AnyDLineup.formatUnitsShort(cell.mktU))}</div></td>`;
      return sepStyle?`<td style="${sepStyle}"></td>`:'<td></td>';
    }
    const items=cell.cards.map(c=>{
      const clr=luBrandColor(c.brand);
      const isFocus=!!(prefs.focusHighlight&&matrix.multiBrand&&c.isFocus);
      const lines=AnyDLineup.buildCardLines(c,prefs);
      const isBi=String(c.fb||'').toUpperCase()==='BI'||!!(c.wireframe&&c.wireframe.builtIn);
      const vm=prefs.visualMode||(prefs.wireframe?'photo_wf':'none');
      const allowPhoto=vm==='photo_wf'||vm==='photo';
      const allowWf=vm==='photo_wf'||vm==='wf';
      const phW=prefs.photoSize==='lg'?70:54, phH=prefs.photoSize==='lg'?96:80;
      const wfScaleRep=prefs.photoSize==='lg'?0.86:0.72;
      const wfHtml=(allowPhoto&&c.image)
        ?`<div style="flex:none;width:${phW}px;display:flex;align-items:center;justify-content:center"><img src="${c.image}" alt="${esc(c.displayName)}" style="width:100%;height:100%;max-height:${phH}px;object-fit:contain;border-radius:4px"></div>`
        :(allowWf?`<div style="flex:none;width:${phW}px;color:#1e293b;display:flex;align-items:${prefs.wfTrueScale?'flex-end':'center'};justify-content:center">${luWireframeSvgHtml(c.wireframe||AnyDLineup.buildWireframeSpec(c),wfScaleRep,!!prefs.wfTrueScale)}</div>`:'');
      const dltClr=d=>d==='up'?'#15803d':d==='down'?'#dc2626':d==='new'?'#2563eb':'#64748b';
      const linesHtml=lines.map(ln=>`<div style="font-size:${ln.id==='model'?'11.5px':ln.small?'9.5px':'10.5px'};font-weight:${ln.bold?'700':'500'};color:#${ln.hex};line-height:1.28">${esc(ln.text)}${ln.delta?` <span style="font-size:9.5px;font-weight:700;color:${dltClr(ln.deltaDir)}">(${esc(ln.delta)})</span>`:''}</div>`).join('');
      return `<div style="border:1px solid ${isFocus?clr:'#cbd5e1'};border-radius:7px;padding:5px 7px;margin:2px 0;background:${isFocus?'#f0f7ff':'#fff'};text-align:left">
        ${showBrand||c.badge||isBi?`<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:9.5px;font-weight:700;color:${clr};margin-bottom:2px"><span>${showBrand?esc(c.brand):''}${c.badge?`${showBrand?' ':''}<span style="color:#9a6200">★${esc(c.badge)}</span>`:''}</span>${isBi?'<span style="font-size:8.5px;padding:1px 4px;border-radius:3px;background:#efebf9;color:#4f4698;border:1px solid #d8cff2">BI</span>':''}</div>`:''}
        <div style="display:flex;gap:6px;align-items:stretch">${wfHtml}<div style="min-width:0;flex:1">${linesHtml}</div></div>
      </div>`;
    }).join('');
    return `<td style="${sepStyle}vertical-align:top;padding:3px">${items}</td>`;
  }).join('')}</tr>`;
  }).join('');
  return `<div class="report-table"><table class="data lu-rep-tbl"><thead>${sgRow}${colRow}</thead><tbody>${bodyRows}</tbody></table></div>`;
}
function luPkHtml(pk){
  if(!pk||!pk.cards||pk.cards.length<2) return '<p class="note">（至少需要 2 个系列才能生成参数 PK 表）</p>';
  const head=`<tr><th style="text-align:left">对比维度</th>${pk.cards.map((c,i)=>`<th style="text-align:left;border-top:3px solid ${luBrandColor(c.brand)}">${esc(c.brand)} ${esc(c.displayName)}${i===0?'（基准）':''}</th>`).join('')}</tr>`;
  let lastGrp='';
  const rows=[];
  pk.rows.forEach(r=>{
    if(r.group&&r.group!==lastGrp){ lastGrp=r.group; rows.push(`<tr><td colspan="${pk.cards.length+1}" style="background:#f1f5f9;font-weight:700;color:#015aaa;text-align:left">${esc(r.group)}</td></tr>`); }
    rows.push(`<tr${r.diff?' style="background:#fffdf5"':''}><th style="text-align:left;font-weight:600">${esc(r.label)}</th>${r.vals.map((v,i)=>`<td style="text-align:left;${i===0?'font-weight:600;background:#f4f8fd;':''}${v==='✓ 有'?'color:#0b7a35;font-weight:600;':v==='–'?'color:#8a8882;':''}">${esc(v)}</td>`).join('')}</tr>`);
  });
  return `<div class="report-table"><table class="data lu-rep-pk"><thead>${head}</thead><tbody>${rows.join('')}</tbody></table></div>`;
}
function luBuildReportSections(lu,mode){
  const {matrix}=luBuildCurrentMatrix(lu);
  if(!matrix||!matrix.cards.length) throw new Error(`对阵阵容「${lu.name}」在当前筛选范围下没有命中型号`);
  const title=lu.title.trim()||lu.name||luDefaultTitle(lu);
  const period=luPeriodText(lu), market=luMarketText(lu), scope=luScopeText(lu);
  const topCol=matrix.cols.slice().sort((a,b)=>(b.totalU||0)-(a.totalU||0))[0];
  const topCard=matrix.cards.slice().sort((a,b)=>(b.u||0)-(a.u||0))[0];
  const facts=[
    `本阵容共覆盖 ${matrix.cols.length} 列、${matrix.seriesCount} 个系列（含 ${matrix.memberCount} 款型号）`,
    ...(topCol?[`最大体量列为「${topCol.label}」（${nf0.format(Math.round(topCol.totalU))} 台，${matrix.pickDenomMode==='picked'&&matrix.hasAxisPicks?'占所选':'占盘'} ${((topCol.shareU||0)*100).toFixed(1)}%，展出覆盖 ${((topCol.coverageU||0)*100).toFixed(1)}%）`]:[]),
    ...(topCard?[`主销代表系列为 ${topCard.brand} ${topCard.displayName}（均价 €${Math.round(topCard.asp||0)}，销量 ${nf0.format(Math.round(topCard.u||0))} 台）`]:[]),
  ];
  const out=[];
  if(mode==='matrix'||mode==='both'){
    out.push({
      title:`${title} · 二维对阵图`, chapter:'产品阵容与对阵', kind:'lineupMatrix', lineupId:lu.id,
      period, market, scope, facts, text:'', lineupMatrix:clone(matrix),
      cardPrefs:luCardPrefs(), emptyRowsMode:luEmptyRowsMode(lu),
    });
  }
  if(mode==='pk'||mode==='both'){
    const pk=AnyDLineup.buildPkTable(matrix,{selectedIds:[...LINEUP_SEL],refId:LINEUP_PK_REF,diffOnly:false,maxCards:6});
    if(pk){
      out.push({
        title:`${title} · 核心型号参数 PK`, chapter:'产品阵容与对阵', kind:'lineupPk', lineupId:lu.id,
        period, market, scope,
        facts:[`以 ${pk.cards[0].brand} ${pk.cards[0].displayName} 为基准，横向对比 ${pk.cards.length} 个主力系列的均价、销量、尺寸容积与核心配置`],
        text:'', pkTable:clone(pk),
      });
    }
  }
  return out;
}
function luInsertIntoReport(lu,mode,reportId){
  const r=REPORTS.find(x=>x.id===reportId)||REPORTS[0];
  if(!r){ toast('请先在顶部「报告」页生成一份报告'); return; }
  if(!r.frozen){ toast('该历史报告不支持插入，请先按最新数据生成新版'); return; }
  let secs; try{ secs=luBuildReportSections(lu,mode); }catch(e){ toast(e.message); return; }
  if(typeof reportPushUndo==='function') reportPushUndo(r,'插入对阵章节');
  r.frozen.sections=r.frozen.sections||[];
  r.snap=r.snap||[];
  secs.forEach(s=>{
    r.frozen.sections.push(s);
    r.snap.push({title:s.title,chapter:s.chapter,kind:s.kind,lineupId:s.lineupId,lineupMatrix:s.lineupMatrix,pkTable:s.pkTable,cardPrefs:s.cardPrefs,emptyRowsMode:s.emptyRowsMode,period:s.period,market:s.market,scope:s.scope,facts:s.facts});
  });
  r.updatedAt=new Date().toISOString();
  saveReports();
  if(REPORT_LIVE&&REPORT_LIVE.id===r.id) REPORT_LIVE=null;
  toast(`已插入 ${secs.length} 节到报告《${r.name}》，导出 PPT / HTML / Word 时将一并输出`);
  if(curTab()==='report') openReportById(r.id);
}

/* ---------- 视图 1：二维对阵图 ---------- */
const LU_PRICE_NUMBER=new Intl.NumberFormat('en-US',{maximumFractionDigits:20});
function luBandLabel(band){
  if(!band) return '';
  if(band.lo==null&&band.hi==null) return String(band.label||'');
  if(band.lo==null) return `≤ €${LU_PRICE_NUMBER.format(band.hi)}`;
  if(band.hi==null) return `> €${LU_PRICE_NUMBER.format(band.lo)}`;
  return `€${LU_PRICE_NUMBER.format(band.lo)}–${LU_PRICE_NUMBER.format(band.hi)}`;
}

function luBandInfoBtnLabel(lu,matrix){
  const bi=luBandInfo(lu);
  const head=luRowAxis(lu)==='price'?'价格档信息':'行头信息';
  if(!bi.fields.length) return `${head} · 极简 ▾`;
  return `${head} · ${bi.fields.length}项 ▾`;
}

/* 可自由选择更换的价格档 / 行头信息配置浮层（Web、PNG、PPTX 实时同步） */
function openLineupBandInfoPop(anchor,lu,opt){
  opt=opt||{};
  const p=openPop(anchor,'wide lu-bi-pop');
  const apply=next=>{
    setLuBandInfo(lu,next);
    renderLineupTab();
    draw();
    const cur=$('#luLayoutBtn')||$('#luBandInfoBtn')||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };
  const draw=()=>{
    p.innerHTML='';
    const bi=luBandInfo(lu);
    const rowLbl=AnyDLineup.axisLabelOf(luRowAxis(lu));
    if(opt.tabBar) p.append(opt.tabBar('row'));
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,`${rowLbl}信息内容`),
      h('span',{class:'lu-exp-meta'},`已选 ${bi.fields.length}/4 项 · Web/PNG/PPT 同步`)));
    const body=h('div',{class:'pop-b lu-sp-body'});

    // 快捷预设
    const presetRow=h('div',{class:'lu-sp-grp'},
      h('span',{class:'lu-sp-lab'},'快捷方案'),
      h('div',{class:'lu-pp-chips'},...Object.entries(AnyDLineup.BAND_INFO_PRESETS).map(([pid,pr])=>{
        const same=bi.showBar===!!pr.showBar&&bi.fields.length===pr.fields.length&&bi.fields.every((x,i)=>x===pr.fields[i]);
        return h('button',{type:'button',class:'chipb'+(same?' on':''),onclick:()=>apply(pid)},pr.label);
      })));

    // 11 项自由勾选（最多 4 项，点击添加/移除，可按先后顺序排布）
    const fieldGrid=h('div',{class:'lu-bi-fields'});
    AnyDLineup.BAND_INFO_FIELDS.forEach(f=>{
      const idx=bi.fields.indexOf(f.id);
      const on=idx>=0;
      const needEur=(f.id==='mktShareE'||f.id==='mktE'||f.id==='focusShareE'||f.id==='yoyE'||f.id==='asp');
      if(needEur&&DS&&!DS.cols.EUR) return;
      fieldGrid.append(h('button',{
        type:'button',
        class:'lu-bi-chip'+(on?' on':''),
        'aria-pressed':String(on),
        onclick:()=>{
          let next=bi.fields.slice();
          if(on){ next=next.filter(x=>x!==f.id); }
          else{
            if(next.length>=4){ toast('行头信息最多同时展示 4 项，请先取消一项再选'); return; }
            next.push(f.id);
          }
          apply({fields:next, showBar:bi.showBar});
        },
      },
        on?h('em',{class:'lu-bi-ord'},String(idx+1)):h('em',{class:'lu-bi-ord'},'＋'),
        h('span',null,f.label),
        h('small',null,f.sample)));
    });

    const barTog=h('button',{
      type:'button',
      class:'lu-exp-chip'+(bi.showBar?' on':''),
      'aria-pressed':String(!!bi.showBar),
      onclick:()=>apply({fields:bi.fields, showBar:!bi.showBar}),
    },h('i',{class:'lu-tog-st'}),'显示大盘占比进度条');

    body.append(
      presetRow,
      h('div',{class:'lu-sp-grp'},
        h('span',{class:'lu-sp-lab'},'自定义指标（点选增删，数字为展示顺序，最多 4 项）'),
        fieldGrid),
      h('div',{class:'lu-cp-row'},barTog,h('span',{class:'lu-inline-pop-hint'},'仅选额口径时进度条自动切为销额')));

    const foot=h('div',{class:'pop-f lu-inline-pop-acts'},
      h('span',{class:'lu-inline-pop-hint'},'点矩阵左上角列头也可随时切换'),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'link',onclick:()=>apply(AnyDLineup.DEFAULT_BAND_INFO)},'恢复默认'));
    p.append(body,foot);
    placePop(p,$('#luLayoutBtn')||$('#luBandInfoBtn')||anchor);
  };
  draw();
}

/* 对阵专属独立细分类别筛选浮层：自由/嵌入、分类大类、细分类、集团、品牌、关注对象 */
function openLineupFilterPop(anchor,lu){
  const p=openPop(anchor,'wide lu-fp-pop');
  const qMap={seg:'', group:'', brand:''};
  const baseMr=withLineupScope(lu,cfg=>modelRank(cfg,[]),{ignoreFilters:true});
  const baseRows=(baseMr&&baseMr.rows)||[];

  const applyFilters=(nextFilters,nextFocus,undoLabel)=>{
    const prevKey=JSON.stringify(normLineupFilters(lu.filters));
    const cleanNext=normLineupFilters(nextFilters);
    const filtersChanged=prevKey!==JSON.stringify(cleanNext);
    luPushUndo(undoLabel||'调整对阵分类筛选');
    lu.filters=cleanNext;
    if(nextFocus!==undefined) lu.focus=String(nextFocus||'').trim();
    if(filtersChanged){
      luAfterDimensionChange(lu,undoLabel||'已更新分类筛选');
    }else{
      LINEUP_SEL.clear();
      LINEUP_PK_ORDER=[];
      LINEUP_PK_HIDDEN.clear();
      saveLineups();
      renderLineupTab();
    }
    draw();
    const cur=$('#luFilterBtn')||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };

  const countBy=(rows,getter)=>{
    const m=new Map();
    for(const r of rows){
      const k=String(getter(r)||'').trim();
      if(!k||k===EMPTY||k==='other') continue;
      m.set(k,(m.get(k)||0)+(r.u||0));
    }
    return [...m.entries()].sort((a,b)=>b[1]-a[1]);
  };

  const draw=()=>{
    p.innerHTML='';
    const f=normLineupFilters(lu.filters);
    const foc=luEffectiveFocus(lu);
    const curMr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
    const hitModels=(curMr&&curMr.rows.length)||0;
    const hitUnits=(curMr&&curMr.rows.reduce((s,r)=>s+(r.u||0),0))||0;

    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'细分类别筛选（独立于分析页）'),
      h('span',{class:'lu-exp-meta'},`命中 ${nf0.format(hitModels)} 款 · ${AnyDLineup.formatUnitsShort(hitUnits)} 台`)));

    const body=h('div',{class:'pop-b lu-fp-body'});

    const fbList=countBy(baseRows,r=>String(r.fb||'').toUpperCase());
    const seggRows=f.fb.length?baseRows.filter(r=>f.fb.includes(String(r.fb||'').toUpperCase())):baseRows;
    const seggList=countBy(seggRows,r=>r.segg);
    const segRows=seggRows.filter(r=>!f.segg.length||f.segg.includes(String(r.segg||'')));
    const segList=countBy(segRows,r=>r.seg);
    const grpList=countBy(baseRows,r=>r.group);
    const brandRows=f.group.length?baseRows.filter(r=>f.group.includes(String(r.group||''))):baseRows;
    const brandList=countBy(brandRows,r=>r.brand);

    const mkSec=(key,label,entries,displayFn,searchable)=>{
      if(!entries.length&&!f[key].length) return null;
      const selected=new Set(f[key]);
      const merged=[...entries];
      selected.forEach(v=>{ if(!merged.some(([k])=>k===v)) merged.unshift([v,0]); });
      const qStr=searchable?(qMap[key]||'').trim().toLowerCase():'';
      const shown=qStr?merged.filter(([k])=>String(k).toLowerCase().includes(qStr)):merged.slice(0,searchable?18:24);

      const hd=h('div',{class:'lu-fp-sh'},
        h('span',{class:'lu-sp-lab'},label,selected.size?h('em',{class:'lu-fp-cnt'},`已选 ${selected.size}`):null),
        selected.size?h('button',{type:'button',class:'link',onclick:()=>{
          const nf=normLineupFilters(lu.filters); nf[key]=[];
          applyFilters(nf,undefined,`清空${label}筛选`);
        }},'不限'):null);

      let searchInp=null;
      if(searchable&&merged.length>12){
        searchInp=h('input',{class:'inp sm lu-fp-search',value:qMap[key]||'',placeholder:`搜${label}（共 ${merged.length} 项）…`});
        searchInp.oninput=()=>{ qMap[key]=searchInp.value; draw(); setTimeout(()=>{ const el=$('.lu-fp-search',p); if(el) el.focus(); },0); };
      }
      const chips=h('div',{class:'lu-fp-chips'},
        h('button',{type:'button',class:'chipb'+(!selected.size?' on':''),onclick:()=>{
          if(!selected.size) return;
          const nf=normLineupFilters(lu.filters); nf[key]=[];
          applyFilters(nf,undefined,`重置${label}为全部`);
        }},'全部'),
        ...shown.map(([val])=>{
          const on=selected.has(val);
          return h('button',{
            type:'button',
            class:'chipb'+(on?' on':''),
            onclick:()=>{
              const nf=normLineupFilters(lu.filters);
              if(on) nf[key]=nf[key].filter(x=>x!==val);
              else nf[key]=[...nf[key],val];
              applyFilters(nf,undefined,`${on?'取消':'筛选'}${label}：${val}`);
            },
          },displayFn?displayFn(val):val);
        }),
        !qStr&&merged.length>shown.length?h('span',{class:'lu-inline-pop-hint'},`+${merged.length-shown.length} 项可搜索`):null);
      return h('div',{class:'lu-fp-grp'},hd,searchInp,chips);
    };

    const fbDisp=v=>v==='FS'?'FS 自由式':v==='BI'?'BI 嵌入式':v;
    const secs=[
      mkSec('fb','自由 / 嵌入',fbList,fbDisp,false),
      mkSec('segg','分类大类',seggList,null,false),
      mkSec('seg','细分类',segList,null,true),
      mkSec('group','集团',grpList,null,true),
      mkSec('brand','品牌',brandList,null,true),
    ].filter(Boolean);
    body.append(...secs);

    // 独立关注对象（我方高亮 & 价格档我方份额）
    const focPool=[...new Set([...grpList.slice(0,8).map(x=>x[0]), ...brandList.slice(0,6).map(x=>x[0])])];
    if(foc&&!focPool.includes(foc)) focPool.unshift(foc);
    body.append(h('div',{class:'lu-fp-grp'},
      h('div',{class:'lu-fp-sh'},
        h('span',{class:'lu-sp-lab'},'关注对象（我方高亮与行头份额）')),
      h('div',{class:'lu-fp-chips'},
        h('button',{type:'button',class:'chipb'+(!foc?' on':''),onclick:()=>{ if(foc) applyFilters(lu.filters,'','取消关注对象'); }},'自动'),
        ...focPool.slice(0,12).map(val=>h('button',{
          type:'button',
          class:'chipb'+(foc.toLowerCase()===val.toLowerCase()?' on':''),
          onclick:()=>applyFilters(lu.filters,foc.toLowerCase()===val.toLowerCase()?'':val,`关注对象：${val}`),
        },val)))));

    const hasAny=luFilterCount(lu)>0||!!foc;
    const foot=h('div',{class:'pop-f lu-inline-pop-acts'},
      h('span',{class:'lu-inline-pop-hint'},'仅作用于当前对阵，不改动分析页'),
      h('span',{class:'sp'}),
      hasAny?h('button',{type:'button',class:'btn sm ghost',onclick:()=>applyFilters(normLineupFilters(null),'','清空对阵分类筛选')},'清空筛选'):null,
      h('button',{type:'button',class:'btn sm primary',onclick:closePop},'完成'));
    p.append(body,foot);
    placePop(p,$('#luFilterBtn')||anchor);
  };
  draw();
}

function luPriceBtnLabel(lu,matrix){
  const pc=luPriceSpec(lu);
  const total=(matrix&&matrix.bands&&matrix.bands.length)||0;
  if(pc.mode==='step') return `价位 · 每€${LU_PRICE_NUMBER.format(pc.step)} ▾`;
  if(pc.mode==='custom') return `价位 · 自定义 ${total} 档 ▾`;
  if(pc.mode==='ruleset') return `价位 · 口径 ${total} 档 ▾`;
  return `价位 · ${total||11} 档 ▾`;
}

/* 自由价格分档弹出浮层：不占页面纵向空间，按步长或任意分界点自由切分 */
function openLineupPricePop(anchor,lu,mr,matrix,opt){
  opt=opt||{};
  const p=openPop(anchor,'wide');
  const pc=luPriceSpec(lu);
  let tab=pc.mode==='custom'?'custom':'step';
  let curStep=pc.mode==='step'?pc.step:100;
  let curMin=pc.mode==='step'&&pc.min!=null?String(pc.min):'';
  let curMax=pc.mode==='step'&&pc.max!=null?String(pc.max):'';
  let curEdges=pc.mode==='custom'?pc.edges.slice():AnyDLineup.edgesFromBands(matrix&&matrix.bands||AnyDLineup.getPriceBands(pc,RULESET?.priceBands,mr?.rows));

  const applyCfg=(nextCfg,keepOpen)=>{
    lu.priceConfig=normPriceConfig(nextCfg);
    lu.ladder=lu.priceConfig.mode;
    saveLineups();
    renderLineupTab();
    if(keepOpen){
      const nextAnchor=$('#luLayoutBtn')||$('#luPriceBtn')||anchor;
      placePop(p,nextAnchor);
    }
  };

  const draw=()=>{
    p.innerHTML='';
    if(opt.tabBar) p.append(opt.tabBar('price'));
    const seg=h('div',{class:'lu-seg lu-pp-seg'},
      h('button',{type:'button',class:'btn sm'+(tab==='step'?' on':''),onclick:()=>{ tab='step'; draw(); }},'按步长等分'),
      h('button',{type:'button',class:'btn sm'+(tab==='custom'?' on':''),onclick:()=>{ tab='custom'; draw(); }},'自由分界点'));
    p.append(h('div',{class:'pop-h lu-pp-hd'},h('span',null,'价格分档'),seg));

    const body=h('div',{class:'pop-b lu-pp-body'});
    const sampleRows=mr?mr.rows:[];

    if(tab==='step'){
      const curPc=luPriceSpec(lu);
      const quickSteps=[50,100,150,200,250,300];
      const chips=h('div',{class:'lu-pp-chips'},
        ...quickSteps.map(s=>h('button',{type:'button',class:'chipb'+(curPc.mode==='step'&&curPc.step===s?' on':''),onclick:()=>{
          curStep=s;
          applyCfg({mode:'step',step:s,min:curMin===''?null:+curMin,max:curMax===''?null:+curMax},true);
          draw();
        }},`€${s}`)));
      const inpStep=h('input',{class:'inp sm',type:'number',min:'10',max:'5000',step:'10',value:String(curStep),placeholder:'100'});
      const inpMin=h('input',{class:'inp sm',type:'number',min:'0',step:'10',value:curMin,placeholder:'自动'});
      const inpMax=h('input',{class:'inp sm',type:'number',min:'0',step:'10',value:curMax,placeholder:'自动'});
      const doStep=()=>{
        const s=Math.max(10,Math.min(5000,Number(inpStep.value)||100));
        curStep=s; curMin=inpMin.value.trim(); curMax=inpMax.value.trim();
        const cfg={mode:'step',step:s,min:curMin===''?null:+curMin,max:curMax===''?null:+curMax};
        applyCfg(cfg,true);
        curEdges=AnyDLineup.edgesFromBands(AnyDLineup.getPriceBands(cfg,RULESET?.priceBands,sampleRows));
        draw();
      };
      [inpStep,inpMin,inpMax].forEach(el=>{ el.onkeydown=e=>{ if(e.key==='Enter') doStep(); }; });
      const previewBands=AnyDLineup.getPriceBands({mode:'step',step:curStep,min:curMin===''?null:+curMin,max:curMax===''?null:+curMax},RULESET?.priceBands,sampleRows);

      body.append(
        chips,
        h('div',{class:'lu-pp-grid'},
          h('label',null,h('span',null,'每档跨度 (€)'),inpStep),
          h('label',null,h('span',null,'最低分界 ≤'),inpMin),
          h('label',null,h('span',null,'最高分界 >'),inpMax),
          h('button',{type:'button',class:'btn sm primary',onclick:doStep},'应用')),
        h('div',{class:'lu-pp-prev'},
          h('div',{class:'lu-pp-prev-hd'},
            h('span',null,`将生成 ${previewBands.length} 档`),
            h('button',{type:'button',class:'link',onclick:()=>{ curEdges=AnyDLineup.edgesFromBands(previewBands); tab='custom'; draw(); }},'转自由分界微调 →')),
          h('div',{class:'lu-pp-tags'},...previewBands.map(b=>h('span',null,luBandLabel(b))))));
    }else{
      const batchInp=h('input',{class:'inp sm',value:curEdges.join(', '),placeholder:'输入分界价，逗号或空格分隔，如 250, 400, 600, 800, 1200'});
      const applyEdges=list=>{
        const clean=AnyDLineup.parsePriceEdges(list);
        if(!clean.length){ toast('请至少输入 1 个大于 0 的价格分界值'); return; }
        curEdges=clean;
        applyCfg({mode:'custom',edges:clean},true);
        draw();
      };
      batchInp.onkeydown=e=>{ if(e.key==='Enter') applyEdges(batchInp.value); };

      const addOne=h('input',{class:'inp sm lu-pp-add-inp',type:'number',min:'1',step:'10',placeholder:'+ 添加分界 (€)'});
      const doAdd=()=>{ const v=+addOne.value; if(!Number.isFinite(v)||v<=0) return; addOne.value=''; applyEdges([...curEdges,v]); };
      addOne.onkeydown=e=>{ if(e.key==='Enter') doAdd(); };

      const edgeChips=h('div',{class:'lu-pp-edge-chips'},
        ...curEdges.map(v=>h('span',{class:'lu-pp-edge'},`€${LU_PRICE_NUMBER.format(v)}`,
          h('button',{type:'button',title:'删除该分界点',onclick:()=>{ const rest=curEdges.filter(x=>x!==v); if(rest.length) applyEdges(rest); else toast('至少保留 1 个分界点'); }},'×'))),
        addOne,
        h('button',{type:'button',class:'btn sm',onclick:doAdd},'加'));

      const previewBands=AnyDLineup.bandsFromEdges(curEdges);
      body.append(
        h('div',{class:'lu-pp-batch'},batchInp,h('button',{type:'button',class:'btn sm primary',onclick:()=>applyEdges(batchInp.value)},'应用')),
        edgeChips,
        h('div',{class:'lu-pp-prev'},
          h('div',{class:'lu-pp-prev-hd'},h('span',null,`共 ${previewBands.length} 档（高 → 低）`)),
          h('div',{class:'lu-pp-tags'},...previewBands.map(b=>h('span',null,luBandLabel(b))))));
    }

    const hasRulesetBands=!!(RULESET&&RULESET.priceBands&&Array.isArray(RULESET.priceBands.edges)&&RULESET.priceBands.edges.length);
    const curEm=luEmptyRowsMode(lu);
    const emSeg=luMakeTriSlider(LU_EMPTY_MODES,curEm,m=>{
      setLuEmptyRowsMode(lu,m); renderLineupTab(); draw();
      const na=$('#luLayoutBtn')||$('#luPriceBtn')||anchor; if(na&&na.nodeType) POP_ANCHOR=na; placePop(p,na);
    },'空价位行处理','sm');
    const foot=h('div',{class:'pop-f lu-pp-foot'},
      emSeg,
      h('span',{class:'sp'}),
      hasRulesetBands?h('button',{type:'button',class:'link',onclick:()=>{
        const rsEdges=RULESET.priceBands.edges.map(Number).filter(n=>Number.isFinite(n)&&n>0);
        curEdges=rsEdges; tab='custom';
        applyCfg({mode:'ruleset'},true);
        draw();
      }},'沿用口径价位'):null,
      h('button',{type:'button',class:'link',onclick:()=>{
        curStep=100; curMin=''; curMax=''; tab='step';
        applyCfg({mode:'step',step:100,min:null,max:null},true);
        draw();
      }},'自动 €100'));

    p.append(body,foot);
    const liveA=$('#luLayoutBtn')||$('#luPriceBtn')||anchor;
    if(liveA&&liveA.nodeType) POP_ANCHOR=liveA;
    placePop(p,liveA);
  };
  draw();
}

/* 可视化拖拽卡片工作台（左：元件与未选字段池；右：所见即所得实时模拟卡，支持拖入/拖出/上下排序/一键点选） */
function luCardBtnLabel(prefs){
  const p=prefs||luCardPrefs();
  const vm=p.visualMode||(p.wireframe?'photo_wf':'none');
  const wfLbl=vm==='none'?'无图':(vm==='wf'?(p.wfTrueScale?'等比线框':'仅线框'):(vm==='photo'?'纯实物图':(p.photoSize==='lg'?'大实物图':'含图')));
  return `卡片 · ${p.fields.length}项${wfLbl}${p.showYoy?'·同比':''} ▾`;
}
function luBuildPreviewSampleCard(lu){
  const fallback={
    id:'sample_card', repModel:'HFR79F18DNMB', displayName:'HFR79F18DNMB', members:['HFR79F18DNMB'],
    brand:'HAIER', group:'Haier', fb:'FS', segg:'MULTI DOOR', seg:'French Door', isFocus:true,
    eec:'C', vol:700, dimsCompact:'905*738*1825', asp:1499, u:9460, e:14180540,
    share:0.042, eshare:0.051, gr:0.184, egr:0.221, shareChg:0.006, eshareChg:0.008, isNew:false,
    launchYm:'2026.7', pidx:112, features:['无霜','0°C','变频'], badge:'量额双首',
    wireframe:AnyDLineup.buildWireframeSpec({segg:'MULTI DOOR',seg:'French Door',fb:'FS',attr:{DOORS:3,DRAWERS:2,WATER:'YES',WIDTH:90.5,HEIGHT:182.5,VOLFRIG:440,VOLFRZ:260}}),
  };
  try{
    const {matrix}=luBuildCurrentMatrix(lu);
    if(matrix&&matrix.cards&&matrix.cards.length){
      const picked=matrix.cards.find(c=>c.isFocus&&c.eec&&c.vol&&c.dimsCompact&&Number.isFinite(c.gr))
        ||matrix.cards.find(c=>c.isFocus&&c.eec&&c.vol)
        ||matrix.cards[0];
      if(picked){
        // 补齐真实卡缺失的展示字段（仅用于模拟预览时能看清每一项效果）
        return Object.assign({},fallback,picked,{
          eec:picked.eec||'C',
          vol:picked.vol||387,
          dimsCompact:picked.dimsCompact||'595*658*2030',
          launchYm:picked.launchYm||'2026.7',
          pidx:Number.isFinite(picked.pidx)?picked.pidx:112,
          features:(picked.features&&picked.features.length)?picked.features:['无霜','变频'],
          gr:Number.isFinite(picked.gr)?picked.gr:0.124,
          egr:Number.isFinite(picked.egr)?picked.egr:0.158,
          shareChg:Number.isFinite(picked.shareChg)?picked.shareChg:0.006,
          eshareChg:Number.isFinite(picked.eshareChg)?picked.eshareChg:0.008,
          wireframe:picked.wireframe||AnyDLineup.buildWireframeSpec(picked),
        });
      }
    }
  }catch{}
  return fallback;
}
function openLineupCardPrefsPop(anchor,lu,opt){
  opt=opt||{};
  const p=openPop(anchor,'wide lu-cs-pop');
  const sampleCard=luBuildPreviewSampleCard(lu);
  let dragKind='', dragId='';
  const apply=(patch)=>{
    hideTip();
    const next=AnyDLineup.normCardPrefs(Object.assign({},luCardPrefs(),patch));
    saveLuCardPrefs(next);
    renderLineupTab();
    draw();
    const cur=$('#luLayoutBtn')||$('#luCardPrefsBtn')||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };
  const draw=()=>{
    p.innerHTML='';
    if(opt.tabBar) p.append(opt.tabBar('card'));
    const prefs=luCardPrefs();
    const allIds=AnyDLineup.CARD_FIELDS.map(f=>f.id);
    const fMap=new Map(AnyDLineup.CARD_FIELDS.map(f=>[f.id,f]));
    const allOn=prefs.fields.length>=allIds.length;
    const unselected=AnyDLineup.CARD_FIELDS.filter(f=>!prefs.fields.includes(f.id));
    const showBrand=prefs.brandMode!=='hide';
    const isBi=String(sampleCard.fb||'').toUpperCase()==='BI'||!!(sampleCard.wireframe&&sampleCard.wireframe.builtIn);

    const insertFieldAt=(fid,targetId,after)=>{
      if(!fid||fid==='model'||!fMap.has(fid)) return;
      const arr=prefs.fields.filter(x=>x!==fid);
      if(!targetId){ arr.push(fid); apply({fields:arr}); return; }
      let idx=arr.indexOf(targetId);
      if(idx<0){ arr.push(fid); apply({fields:arr}); return; }
      let pos=after?idx+1:idx;
      if(pos<1) pos=1; // 型号固定在首行
      arr.splice(pos,0,fid);
      apply({fields:arr});
    };
    const removeField=fid=>{
      if(!fid||fid==='model') return;
      apply({fields:prefs.fields.filter(x=>x!==fid)});
    };

    // 顶栏
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',{class:'lu-cs-title'},'卡片',h('em',{class:'lu-cs-cnt'},`${prefs.fields.length}/${allIds.length}`)),
      h('div',{class:'lu-cs-hacts'},
        h('button',{type:'button',class:'link',onclick:()=>apply({fields:allOn?AnyDLineup.DEFAULT_CARD_PREFS.fields:allIds})},allOn?'标准 6 项':'全选'),
        h('button',{type:'button',class:'link',onclick:()=>apply(AnyDLineup.DEFAULT_CARD_PREFS)},'恢复默认'))));

    const body=h('div',{class:'pop-b lu-cs-body'});

    // ========== 左栏：元件与未选字段池（支持拖入右侧模拟卡，也接受从右侧拖回移除） ==========
    const pool=h('div',{class:'lu-cs-pool'});
    pool.ondragover=e=>{
      if(dragKind==='active-field'||dragKind==='active-wf'){
        e.preventDefault();
        pool.classList.add('drop-rm');
      }
    };
    pool.ondragleave=e=>{ if(!pool.contains(e.relatedTarget)) pool.classList.remove('drop-rm'); };
    pool.ondrop=e=>{
      e.preventDefault();
      pool.classList.remove('drop-rm');
      const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
      const id=dragId||e.dataTransfer?.getData('text/plain')||'';
      dragKind=''; dragId='';
      if(k==='active-field') removeField(id);
      else if(k==='active-wf') apply({wireframe:false});
    };

    // 1. 线框图元件（用 div[role=button] 而非 button，确保 Chrome/Edge/Safari 原生 HTML5 拖拽 100% 顺畅）
    const wfChip=h('div',{
      role:'button',
      tabindex:'0',
      class:'lu-cs-chip wf'+(prefs.wireframe?' placed':''),
      draggable:'true',
      onclick:()=>apply({wireframe:!prefs.wireframe}),
      onkeydown:e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); apply({wireframe:!prefs.wireframe}); } },
    },
      h('span',{class:'lu-cs-grip','aria-hidden':'true'},'⋮⋮'),
      h('span',{class:'lu-cs-wf-ic','aria-hidden':'true'},'▭'),
      h('span',{class:'lu-cs-clab'},'冰箱线框'),
      h('em',{class:'lu-cs-st'},prefs.wireframe?'已在卡中':'＋ 拖入'));
    wfChip.ondragstart=e=>{
      dragKind='pool-wf'; dragId='wireframe';
      e.dataTransfer.setData('text/plain','wireframe');
      e.dataTransfer.setData('text/x-anyd-kind','pool-wf');
      e.dataTransfer.effectAllowed='copyMove';
      wfChip.classList.add('dragging');
      stageCard.classList.add('expect-wf');
    };
    wfChip.ondragend=()=>{ dragKind=''; dragId=''; wfChip.classList.remove('dragging'); stageCard.classList.remove('expect-wf'); };

    const scaleChip=h('button',{
      type:'button',
      class:'lu-exp-chip lu-cs-mini'+(prefs.wireframe&&prefs.wfTrueScale?' on':'')+(prefs.wireframe?'':' sub-dim'),
      'aria-pressed':String(!!(prefs.wireframe&&prefs.wfTrueScale)),
      'data-tip':'按真实宽×高统一标尺缩放并底对齐，直观看出高矮宽窄差',
      onclick:()=>apply({wireframe:true,wfTrueScale:!prefs.wfTrueScale}),
    },h('i',{class:'lu-tog-st'}),'按真实尺寸');

    // 2. 未选字段池（拖拽到右侧卡片精确插行，或单击加入）
    const fieldPoolWrap=h('div',{class:'lu-cs-flist'});
    if(unselected.length){
      unselected.forEach(f=>{
        const hex=AnyDLineup.CARD_TONES[f.tone]||'1D1D1F';
        const chip=h('div',{
          role:'button',
          tabindex:'0',
          class:'lu-cs-chip',
          draggable:'true',
          'data-field-id':f.id,
          onclick:()=>insertFieldAt(f.id,null,true),
          onkeydown:e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); insertFieldAt(f.id,null,true); } },
        },
          h('span',{class:'lu-cs-grip','aria-hidden':'true'},'⋮⋮'),
          h('i',{class:'lu-cp-dot',style:`background:#${hex}`}),
          h('span',{class:'lu-cs-clab'},f.label),
          h('em',{class:'lu-cs-cex'},f.sample));
        chip.ondragstart=e=>{
          dragKind='pool-field'; dragId=f.id;
          e.dataTransfer.setData('text/plain',f.id);
          e.dataTransfer.setData('text/x-anyd-kind','pool-field');
          e.dataTransfer.effectAllowed='copyMove';
          chip.classList.add('dragging');
          linesWrap.classList.add('expect-drop');
        };
        chip.ondragend=()=>{ dragKind=''; dragId=''; chip.classList.remove('dragging'); linesWrap.classList.remove('expect-drop'); };
        fieldPoolWrap.append(chip);
      });
    }else{
      fieldPoolWrap.append(h('div',{class:'lu-cs-empty'},'全部 11 项已在卡片中，拖回此处可移出'));
    }

    // 3. 左下紧凑效果开关（仅对非直觉的「机会带」保留悬停说明，其余点选立见预览）
    const mkMini=(on,label,patchFn,tip)=>h('button',{
      type:'button',
      class:'lu-exp-chip lu-cs-mini'+(on?' on':''),
      'aria-pressed':String(!!on),
      'data-tip':tip||null,
      onclick:()=>apply(patchFn(!on)),
    },h('i',{class:'lu-tog-st'}),label);
    const extrasRow=h('div',{class:'lu-cs-extras'},
      mkMini(prefs.showYoy,'同比变化',v=>({showYoy:v})),
      mkMini(prefs.focusHighlight!==false,'我方高亮',v=>({focusHighlight:v})),
      mkMini(prefs.showOppGaps,'机会带',v=>({showOppGaps:v}),'无卡但市场有销量的空白价位格标注大盘体量'));

    const vmCur=prefs.visualMode||(prefs.wireframe?'photo_wf':'none');
    const vmSeg=h('div',{class:'lu-seg sm lu-vm-seg'},
      ...[
        ['photo_wf','实物优先','有实物图展示照片，无图自动回退线框图'],
        ['photo','仅实物','仅展示已配实物图，无图不画线框'],
        ['wf','仅线框','全部统一用结构线框图'],
        ['none','无图','关闭所有左侧产品图'],
      ].map(([id,lbl,tip])=>h('button',{
        type:'button',
        class:'btn sm'+(vmCur===id?' on':''),
        title:tip,
        onclick:()=>apply({visualMode:id, wireframe:id==='photo_wf'||id==='wf'}),
      },lbl)));
    const phSizeChip=h('button',{
      type:'button',
      class:'lu-exp-chip lu-cs-mini'+(prefs.photoSize==='lg'?' on':'')+(vmCur==='wf'||vmCur==='none'?' sub-dim':''),
      'aria-pressed':String(prefs.photoSize==='lg'),
      title:'加大实物图展示槽位（64px），更醒目',
      onclick:()=>apply({photoSize:prefs.photoSize==='lg'?'md':'lg'}),
    },h('i',{class:'lu-tog-st'}),'实物大图');

    pool.append(
      h('div',{class:'lu-cs-sec'},
        h('div',{class:'lu-cs-sec-h'},'产品图示（实物图 / 线框）'),
        vmSeg,
        h('div',{class:'lu-cs-wf-ctl'},wfChip,scaleChip,phSizeChip)),
      h('div',{class:'lu-cs-sec grow'},
        h('div',{class:'lu-cs-sec-h'},'待选字段',h('span',{class:'lu-cs-hint'},unselected.length?`${unselected.length} · 拖入右侧`:'已全选')),
        fieldPoolWrap),
      extrasRow);

    // ========== 右栏：所见即所得实时模拟卡片（直接拖拽排序 / 拖入插行 / 拖出移除） ==========
    const clr=luBrandColor(sampleCard.brand);
    const cardLines=AnyDLineup.buildCardLines(sampleCard,prefs);

    // 左侧线框槽（有图可拖出/点×；无图可拖入/点+）
    let wfSlot;
    if(prefs.wireframe){
      const wfSvg=luWireframeSvgHtml(sampleCard.wireframe||AnyDLineup.buildWireframeSpec(sampleCard),0.72,!!prefs.wfTrueScale);
      wfSlot=h('div',{
        class:'lu-cs-wf-slot on'+(prefs.wfTrueScale?' is-scaled':''),
        draggable:'true',
      },
        h('div',{class:'lu-wf-wrap'+(prefs.wfTrueScale?' is-scaled':''),html:wfSvg}),
        h('button',{type:'button',class:'lu-cs-rm','aria-label':'关闭线框',onclick:e=>{e.stopPropagation();apply({wireframe:false});}},'×'));
      wfSlot.ondragstart=e=>{
        dragKind='active-wf'; dragId='wireframe';
        e.dataTransfer.setData('text/plain','wireframe');
        e.dataTransfer.setData('text/x-anyd-kind','active-wf');
        e.dataTransfer.effectAllowed='move';
        wfSlot.classList.add('dragging');
      };
      wfSlot.ondragend=()=>{ dragKind=''; dragId=''; wfSlot.classList.remove('dragging'); pool.classList.remove('drop-rm'); };
    }else{
      wfSlot=h('button',{
        type:'button',
        class:'lu-cs-wf-slot empty',
        onclick:()=>apply({wireframe:true}),
      },h('span',null,'＋'),h('em',null,'线框'));
    }
    wfSlot.ondragover=e=>{
      if(dragKind==='pool-wf'){ e.preventDefault(); wfSlot.classList.add('drop-in'); }
    };
    wfSlot.ondragleave=()=>wfSlot.classList.remove('drop-in');
    wfSlot.ondrop=e=>{
      e.preventDefault(); wfSlot.classList.remove('drop-in');
      const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
      dragKind=''; dragId='';
      if(k==='pool-wf') apply({wireframe:true});
    };

    // 右侧字段行堆栈（每行真实语义色 + 拖拽上下重排 + 拖出移除）
    const linesWrap=h('div',{class:'lu-cs-lines'});
    const clearDropMarks=()=>linesWrap.querySelectorAll('.drop-top,.drop-bot').forEach(el=>el.classList.remove('drop-top','drop-bot'));
    linesWrap.ondragover=e=>{
      if(dragKind==='pool-field'||dragKind==='active-field') e.preventDefault();
    };
    linesWrap.ondrop=e=>{
      if(e.target!==linesWrap) return;
      e.preventDefault(); clearDropMarks();
      const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
      const id=dragId||e.dataTransfer?.getData('text/plain')||'';
      dragKind=''; dragId='';
      if(k==='pool-field'||k==='active-field') insertFieldAt(id,null,true);
    };

    cardLines.forEach(ln=>{
      const def=fMap.get(ln.id);
      const locked=!!(def&&def.required);
      const rowEl=h('div',{
        class:`lu-cs-line tone-${ln.tone}`+(ln.bold?' b':'')+(ln.small?' sm':'')+(locked?' lock':''),
        draggable:locked?null:'true',
        'data-field-id':ln.id,
      },
        h('span',{class:'lu-cs-lgrip','aria-hidden':'true'},locked?'':'⋮⋮'),
        h('span',{class:'lu-cs-ltxt'},
          ln.text,
          ln.delta?h('span',{class:'lu-dlt '+(ln.deltaDir||'flat')},` (${ln.delta})`):null),
        locked?null:h('button',{type:'button',class:'lu-cs-rm','aria-label':'移出字段',onclick:e=>{e.stopPropagation();removeField(ln.id);}},'×'));

      if(!locked){
        rowEl.ondragstart=e=>{
          dragKind='active-field'; dragId=ln.id;
          e.dataTransfer.setData('text/plain',ln.id);
          e.dataTransfer.setData('text/x-anyd-kind','active-field');
          e.dataTransfer.effectAllowed='move';
          rowEl.classList.add('dragging');
        };
        rowEl.ondragend=()=>{ dragKind=''; dragId=''; rowEl.classList.remove('dragging'); clearDropMarks(); pool.classList.remove('drop-rm'); };
      }
      rowEl.ondragover=e=>{
        if(dragKind!=='pool-field'&&dragKind!=='active-field') return;
        if(dragId===ln.id) return;
        e.preventDefault();
        clearDropMarks();
        const rect=rowEl.getBoundingClientRect();
        const after=locked?true:(e.clientY>rect.top+rect.height/2);
        rowEl.classList.add(after?'drop-bot':'drop-top');
      };
      rowEl.ondragleave=()=>rowEl.classList.remove('drop-top','drop-bot');
      rowEl.ondrop=e=>{
        e.preventDefault(); e.stopPropagation();
        const rect=rowEl.getBoundingClientRect();
        const after=locked?true:(e.clientY>rect.top+rect.height/2);
        clearDropMarks();
        const k=dragKind||e.dataTransfer?.getData('text/x-anyd-kind')||'';
        const id=dragId||e.dataTransfer?.getData('text/plain')||'';
        dragKind=''; dragId='';
        if((k==='pool-field'||k==='active-field')&&id!==ln.id) insertFieldAt(id,ln.id,after);
      };
      linesWrap.append(rowEl);
    });

    const stageCard=h('div',{
      class:'lu-cs-card'+(prefs.focusHighlight!==false?' is-focus':''),
      style:`--lu-brand:${clr}`,
    },
      h('div',{class:'lu-card-top'+(showBrand||isBi?'':' compact')},
        showBrand?h('span',{class:'lu-brand'},h('i',{class:'lu-sdot','aria-hidden':'true'}),sampleCard.brand||'HAIER'):null,
        isBi?h('span',{class:'lu-bi-pill'},'BI'):null,
        h('span',{class:'lu-cs-live-tag'},'⋮⋮ 拖拽排序')),
      h('div',{class:'lu-cs-cbody'},wfSlot,linesWrap),
      sampleCard.badge?h('span',{class:'lu-badge'+(sampleCard.badge==='量额双首'?' dual':'')},sampleCard.badge):null);

    // 卡片下方：品牌行三档滑块
    const brandTri=luMakeTriSlider([
      ['auto','自动'],
      ['show','显示'],
      ['hide','隐藏'],
    ],prefs.brandMode,v=>apply({brandMode:v}),'品牌行显示','sm');

    const stage=h('div',{class:'lu-cs-stage'},
      h('div',{class:'lu-cs-canvas'},stageCard),
      h('div',{class:'lu-cs-bar'},
        h('span',{class:'lu-cp-rl'},'品牌'),
        brandTri));

    body.append(h('div',{class:'lu-cs-grid'},pool,stage));
    p.append(body);
    const liveA=$('#luLayoutBtn')||$('#luCardPrefsBtn')||anchor;
    if(liveA&&liveA.nodeType) POP_ANCHOR=liveA;
    placePop(p,liveA);
  };
  draw();
}

/* 整合浮层：把「卡片字段」「行头指标」「价格分档」统一收纳到一处三页签设置 */
function openLineupLayoutPop(anchor,lu,mr,matrix,initTab){
  lu=lu||activeLineup();
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const hasPrice=colA==='price'||subA==='price'||rowA==='price';
  let tab=initTab||'card';
  if(tab==='price'&&!hasPrice) tab='row';
  const makeTabBar=cur=>{
    const tabs=[
      ['card','卡片字段'],
      ['row',rowA==='price'?'价格档行头':'行头指标'],
      ...(hasPrice?[['price','价格分档']]:[]),
    ];
    return h('div',{class:'lu-lay-tabs',role:'tablist','aria-label':'对阵样式与分档'},
      ...tabs.map(([id,lbl])=>h('button',{
        type:'button',role:'tab','aria-selected':String(cur===id),
        class:'lu-lay-tab'+(cur===id?' on':''),
        onclick:()=>{
          const live=$('#luLayoutBtn')||anchor;
          const fresh=luBuildCurrentMatrix(lu);
          openLineupLayoutPop(live,lu,fresh.mr||mr,fresh.matrix||matrix,id);
        },
      },lbl)));
  };
  if(tab==='row') openLineupBandInfoPop(anchor,lu,{tabBar:makeTabBar});
  else if(tab==='price') openLineupPricePop(anchor,lu,mr,matrix,{tabBar:makeTabBar});
  else openLineupCardPrefsPop(anchor,lu,{tabBar:makeTabBar});
}

/* 画布右端「＋ 加列」与列头移出：支持对阵画布无限横向扩展列（2D/3D 通用） */
function luAddCanvasCols(lu,newKeys,mr,matrix){
  lu=lu||activeLineup();
  const keys=[...new Set((newKeys||[]).map(s=>String(s||'').trim()).filter(Boolean))];
  if(!keys.length) return 0;
  const colOrdKey=luColOrderKey(lu);
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const pc=luPriceSpec(lu);
  const bands=(matrix&&matrix.bands)||AnyDLineup.getPriceBands(pc,RULESET&&RULESET.priceBands,mr&&mr.rows);
  const rule=luSeedRule(lu);

  luPushUndo(`画布扩展 ${keys.length} 列`);
  lu.extraCols=lu.extraCols||{};
  const prevExtra=Array.isArray(lu.extraCols[colOrdKey])?lu.extraCols[colOrdKey]:[];
  lu.extraCols[colOrdKey]=[...new Set([...prevExtra,...keys])];

  // 若当前轴有限选，同步并入轴限选，确保新加的列可见且不被过滤
  const colPicks=luAxisPicksFor(lu,colA);
  if(!subA&&colPicks.length){
    lu.axisPicks=normAxisPicks(lu.axisPicks);
    lu.axisPicks[colA]=[...new Set([...colPicks,...keys])];
  }

  // 为新增列自动按现行 Top K 规则补入主力卡片（完整保留原有卡片与手工合并）
  const keySet=new Set(keys);
  const existingModels=new Set(lu.items.flatMap(it=>it.members));
  const targetRows=(mr&&mr.rows||[]).filter(r=>{
    const cm=AnyDLineup.compositeColMetaOf(r,colA,subA,bands);
    return keySet.has(cm.key);
  });
  let addedCards=0;
  if(targetRows.length){
    const picked=AnyDLineup.autoPickTopPerCell(targetRows,{
      axisMode:colA, colAxis:colA, subColAxis:subA, rowAxis:rowA,
      ladder:pc.mode, priceConfig:pc, rulesetBands:RULESET&&RULESET.priceBands, bands,
      unlimitedCols:true, excludeModels:existingModels,
      pickRowKeys:luAxisPicksFor(lu,rowA),
      perCell:rule.perCell, rankBy:rule.rankBy, focusValue:luEffectiveFocus(lu),
    });
    picked.forEach(p=>{ lu.items.push({id:'it_'+uid(), members:p.members, name:''}); addedCards++; });
  }
  saveLineups();
  renderLineupTab();
  luToastUndo(`已在画布扩展 ${keys.length} 列${addedCards?`（自动补入 ${addedCards} 张主力卡）`:''}`);
  return keys.length;
}
function luRemoveCanvasCol(lu,colObj,matrix){
  if(!lu||!colObj) return;
  const colOrdKey=luColOrderKey(lu);
  const colA=luColAxis(lu), subA=luSubColAxis(lu);
  luPushUndo(`移出列「${colObj.label}」`);
  if(lu.extraCols&&Array.isArray(lu.extraCols[colOrdKey])){
    lu.extraCols[colOrdKey]=lu.extraCols[colOrdKey].filter(k=>k!==colObj.key);
  }
  const dropIds=new Set((colObj.cards||[]).map(c=>c.id));
  if(dropIds.size){
    lu.items=lu.items.filter(it=>!dropIds.has(it.id));
    dropIds.forEach(id=>{ LINEUP_SEL.delete(id); LINEUP_PK_HIDDEN.delete(id); });
  }
  if(!subA&&lu.axisPicks&&Array.isArray(lu.axisPicks[colA])){
    lu.axisPicks[colA]=lu.axisPicks[colA].filter(k=>k!==colObj.key&&k!==colObj.label);
    if(!lu.axisPicks[colA].length) delete lu.axisPicks[colA];
  }
  saveLineups();
  renderLineupTab();
  luToastUndo(`已移出列「${colObj.label}」`);
}
function openLineupAddColPop(anchor,lu,mr,matrix){
  const colA=luColAxis(lu), subA=luSubColAxis(lu);
  const pc=luPriceSpec(lu);
  const bands=(matrix&&matrix.bands)||AnyDLineup.getPriceBands(pc,RULESET&&RULESET.priceBands,mr&&mr.rows);
  const existingSet=new Set((matrix&&matrix.cols||[]).map(c=>c.key));
  const availMap=new Map();
  for(const r of (mr&&mr.rows||[])){
    const cm=AnyDLineup.compositeColMetaOf(r,colA,subA,bands);
    if(existingSet.has(cm.key)) continue;
    let rec=availMap.get(cm.key);
    if(!rec){
      const disp=cm.superGroup?`${cm.superGroup} › ${cm.label}`:cm.label;
      rec={key:cm.key, label:disp, shortLabel:cm.label, totalU:0, count:0};
      availMap.set(cm.key,rec);
    }
    rec.totalU+=r.u||0;
    rec.count++;
  }
  const avail=[...availMap.values()].sort((a,b)=>b.totalU-a.totalU);
  const p=openPop(anchor,'wide lu-addcol-pop');
  const sel=new Set();
  let qStr='';
  let showAll=false;

  const commit=keys=>{
    closePop();
    luAddCanvasCols(lu,keys,mr,matrix);
  };
  const draw=()=>{
    p.innerHTML='';
    const qLow=qStr.trim().toLowerCase();
    const matched=qLow?avail.filter(c=>`${c.label} ${c.key}`.toLowerCase().includes(qLow)):avail;
    const shown=(qLow||showAll)?matched:matched.slice(0,40);
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,`扩展画布列（${AnyDLineup.axisLabelOf(colA)}${subA?' × '+AnyDLineup.axisLabelOf(subA):''}）`),
      h('span',{class:'lu-exp-meta'},avail.length?`还可追加 ${avail.length} 列（无上限）`:'已展开全部列')));

    if(!avail.length){
      p.append(h('div',{class:'pop-b lu-sp-body'},
        h('div',{class:'lu-inline-pop-hint'},'当前筛选范围下的全部列均已呈现在画布中，可通过顶部「筛选分类」放宽范围或切换横轴维度。')));
      placePop(p,anchor);
      return;
    }

    const inp=h('input',{class:'inp sm lu-ap-search',value:qStr,placeholder:`搜索要追加的列（共 ${avail.length} 列）…`});
    inp.oninput=()=>{ qStr=inp.value; draw(); setTimeout(()=>{ const el=$('.lu-ap-search',p); if(el) el.focus(); },0); };
    const quickRow=h('div',{class:'lu-ap-quick'},
      avail.length>=5?h('button',{type:'button',class:'chipb',onclick:()=>commit(avail.slice(0,5).map(c=>c.key))},'＋ 直接追加前 5 列'):null,
      h('button',{type:'button',class:'chipb',onclick:()=>commit(avail.map(c=>c.key))},`＋ 展开全部剩余 ${avail.length} 列`),
      avail.length>8?inp:null);

    const chips=h('div',{class:'lu-ap-chips'},
      ...shown.map(c=>{
        const on=sel.has(c.key);
        return h('button',{
          type:'button',
          class:'chipb lu-ap-chip'+(on?' on':''),
          onclick:()=>{ if(on) sel.delete(c.key); else sel.add(c.key); draw(); },
        },c.label,c.totalU>0?h('em',{class:'lu-ap-chip-u'},AnyDLineup.formatUnitsShort(c.totalU)):null);
      }),
      !qLow&&!showAll&&matched.length>shown.length?h('button',{type:'button',class:'link',onclick:()=>{ showAll=true; draw(); }},`展开全部 ${matched.length} 列 →`):null);

    p.append(
      h('div',{class:'pop-b lu-ap-body'},quickRow,chips),
      h('div',{class:'pop-f lu-inline-pop-acts'},
        h('span',{class:'lu-inline-pop-hint'},'新增列保留现有卡片与合并，并按现行规则自动补卡'),
        h('span',{class:'sp'}),
        h('button',{type:'button',class:'btn sm primary',disabled:!sel.size,onclick:()=>commit([...sel])},sel.size?`添加所选 ${sel.size} 列`:'请勾选要追加的列')));
    placePop(p,anchor);
  };
  draw();
}

/* 聚焦与多维透视浮层（替代画布顶部双行胶囊墙，实时高亮画布卡片） */
function openLineupSpotlightPop(anchor,lu,brands,visibleLenses,lensSummary,totalCards){
  const p=openPop(anchor,'wide lu-spot-pop');
  const draw=()=>{
    p.innerHTML='';
    const hasFilter=!!(LINEUP_SPOTLIGHT||LINEUP_LENSES.size);
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'聚焦品牌与多维透视'),
      hasFilter?h('button',{type:'button',class:'link',onclick:()=>{
        LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_LENS_OPEN=false;
        renderLineupTab();
        draw();
        const cur=$('#luSpotBtn')||anchor; if(cur&&cur.nodeType) POP_ANCHOR=cur; placePop(p,cur);
      }},'清除全部聚焦'):h('span',{class:'lu-exp-meta'},`共 ${totalCards} 张卡片`)));

    const body=h('div',{class:'pop-b lu-sp-body'});
    if(brands.length>=2){
      body.append(h('div',{class:'lu-sp-grp'},
        h('span',{class:'lu-sp-lab'},'高亮品牌'),
        h('div',{class:'lu-spot'},
          h('button',{type:'button',class:'lu-spot-btn'+(!LINEUP_SPOTLIGHT?' on':''),onclick:()=>{
            LINEUP_SPOTLIGHT=''; renderLineupTab(); draw();
            const cur=$('#luSpotBtn')||anchor; if(cur&&cur.nodeType) POP_ANCHOR=cur; placePop(p,cur);
          }},'全部'),
          ...brands.slice(0,16).map(([b,n])=>h('button',{
            type:'button',
            class:'lu-spot-btn'+(LINEUP_SPOTLIGHT===b?' on':''),
            style:`--lu-brand:${luBrandColor(b)}`,
            onclick:()=>{
              LINEUP_SPOTLIGHT=LINEUP_SPOTLIGHT===b?'':b;
              renderLineupTab(); draw();
              const cur=$('#luSpotBtn')||anchor; if(cur&&cur.nodeType) POP_ANCHOR=cur; placePop(p,cur);
            },
          },h('i',{class:'lu-sdot'}),b,h('em',null,String(n)))))));
    }
    if(visibleLenses.length){
      body.append(h('div',{class:'lu-sp-grp'},
        h('span',{class:'lu-sp-lab'},'多维透视镜（可叠加）'),
        h('div',{class:'lu-spot'},
          ...visibleLenses.map(l=>{
            const on=LINEUP_LENSES.has(l.id);
            return h('button',{
              type:'button',
              class:'lu-spot-btn'+(on?' on':''),
              'data-tip':l.tip||null,
              style:`--lu-brand:#${l.hex}`,
              onclick:()=>{
                hideTip();
                if(on) LINEUP_LENSES.delete(l.id);
                else{
                  if(l.group) lensSummary.forEach(o=>{ if(o.group===l.group&&o.id!==l.id) LINEUP_LENSES.delete(o.id); });
                  LINEUP_LENSES.add(l.id);
                }
                renderLineupTab(); draw();
                const cur=$('#luSpotBtn')||anchor; if(cur&&cur.nodeType) POP_ANCHOR=cur; placePop(p,cur);
              },
            },h('i',{class:'lu-sdot'}),l.label,h('em',null,String(l.count)));
          }))));
    }
    p.append(body);
    placePop(p,$('#luSpotBtn')||anchor);
  };
  draw();
}

/* 右上角蓝色「导出 ▾」统一导出与排版面板（体检 + 预览 + 导出 + 紧凑排版选项，零冗余文字） */
function openLineupExportPop(anchor,lu){
  const p=openPop(anchor,'wide lu-exp-pop');
  const apply=(patch)=>{
    const next=AnyDLineup.normCardPrefs(Object.assign({},luCardPrefs(),patch));
    saveLuCardPrefs(next);
    renderLineupTab();
    draw();
    const cur=$('#luExportBtn')||anchor;
    if(cur&&cur.nodeType) POP_ANCHOR=cur;
    placePop(p,cur);
  };
  const draw=()=>{
    p.innerHTML='';
    const prefs=luCardPrefs();
    const curEm=luEmptyRowsMode(lu);
    const {matrix}=luBuildCurrentMatrix(lu);
    const plan=window.AnyDPPT&&AnyDPPT.planLineupSlides&&matrix.cards.length
      ? AnyDPPT.planLineupSlides(matrix,{title:lu.title.trim()||luDefaultTitle(lu),cardPrefs:prefs,emptyRowsMode:curEm,bandInfo:luBandInfo(lu)})
      : null;

    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'导出'),
      h('span',{class:'lu-exp-meta'},`${matrix.cols.length} 列 · ${matrix.seriesCount} 系列`)));

    const body=h('div',{class:'pop-b lu-cp-body'});

    // 1. 实时 PPT 体检 + 画布/分页预览
    if(plan){
      const warn=plan.overflowCards>0||plan.hiddenWfCards>0;
      const isCanvas=plan.fitMode==='canvas';
      const dimTag=isCanvas?`大画布 ${(plan.slideWIn||13.333).toFixed(1)}×${(plan.slideHIn||7.5).toFixed(1)}in`+(plan.canvasScale<0.995?` · 缩${Math.round(plan.canvasScale*100)}%`:''):'';
      const modeTag=isCanvas
        ?`（${dimTag}）`
        :(plan.totalPages===1&&plan.fitMode==='single'
          ?(plan.adaptiveNotes&&plan.adaptiveNotes.length?`（16:9·${plan.adaptiveNotes.slice(0,2).join('/')}）`:'（16:9 单页）')
          :(plan.fitMode==='multi'?'（宽松分页）':''));
      const summary=`PPT ${plan.totalPages} 页${modeTag} · `
        +(plan.overflowCards?`⚠ ${plan.overflowCards} 折叠`:'0 折叠')
        +(plan.hiddenWfCards?` · ⚠ ${plan.hiddenWfCards} 无图`:(prefs.wireframe?' · 含图示':' · 无图'));
      body.append(h('div',{class:'lu-cp-pf'+(warn?' warn':' ok')},
        h('span',{class:'lu-cp-pf-txt'},summary),
        h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); openLineupPptPreviewModal(lu,matrix); }},isCanvas?'👁 画布预览':'👁 16:9 预览')));
    }

    // 2. 主导出动作区
    const actGrid=h('div',{class:'lu-exp-acts'},
      h('button',{type:'button',class:'btn sm primary',onclick:()=>{ closePop(); exportLineupPptx(lu,matrix,false); }},uiIcEl('slides',14),'PPT 对阵图'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupPptx(lu,matrix,true); }},uiIcEl('slides',14),'PPT 对阵 + PK'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupPng(lu,matrix,false); }},uiIcEl('image',14),'高清 PNG'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupPng(lu,matrix,true); }},uiIcEl('copy',14),'复制图片'),
      h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); exportLineupExcel(lu,matrix); }},uiIcEl('grid',14),'Excel'));
    if(REPORTS.length){
      const curRp=REPORTS.find(r=>r.id===REPORT_SEL)||REPORTS[0];
      actGrid.append(h('button',{type:'button',class:'btn sm',onclick:()=>{ closePop(); luInsertIntoReport(lu,'both',curRp.id); }},
        `＋ 插入《${curRp.name.slice(0,9)}${curRp.name.length>9?'…':''}》`));
    }
    body.append(actGrid);

    // 3. 紧凑排版与保存选项（默认大画布单页，也可切换 16:9 单页或宽松分页）
    const fitTip='大画布单页（默认）：自动放大画布至最大 56×56 in 锁定清晰卡片，超限则整页等比缩小，永不拆页\n16:9 单页：标准 13.33×7.5 in 宽屏单页自适应\n宽松分页：标准 16:9 按舒适大卡自动横向/纵向拆分为多页';
    const fitSeg=h('div',{class:'lu-seg lu-pp-seg','data-tip':fitTip},
      h('button',{type:'button',class:'btn sm'+(prefs.pptFitMode==='canvas'?' on':''),onclick:()=>{ hideTip(); apply({pptFitMode:'canvas'}); }},'大画布单页'),
      h('button',{type:'button',class:'btn sm'+(prefs.pptFitMode==='single'?' on':''),onclick:()=>{ hideTip(); apply({pptFitMode:'single'}); }},'16:9 单页'),
      h('button',{type:'button',class:'btn sm'+(prefs.pptFitMode==='multi'?' on':''),onclick:()=>{ hideTip(); apply({pptFitMode:'multi'}); }},'宽松分页'));
    const maxTip='PPT / PNG 单个价位格最多展开几张卡\n超出部分折叠为「+N 个系列」';
    const maxSeg=h('div',{class:'lu-seg lu-pp-seg','data-tip':maxTip},
      ...[2,3,4].map(n=>h('button',{
        type:'button',class:'btn sm'+(prefs.pptMaxPerCell===n?' on':''),
        onclick:()=>{ hideTip(); apply({pptMaxPerCell:n}); },
      },`${n} 张`)));
    const mkChip=(on,label,fn,tip)=>h('button',{
      type:'button',
      class:'lu-exp-chip'+(on?' on':''),
      'aria-pressed':String(!!on),
      'data-tip':tip||null,
      onclick:()=>{ hideTip(); fn(); },
    },h('i',{class:'lu-tog-st'}),label);
    const askOn=exportAskSaveOn();
    body.append(
      h('div',{class:'lu-cp-sec lu-exp-opts'},
        h('div',{class:'lu-cp-row'},h('span',{class:'lu-cp-rl','data-tip':fitTip},'PPT 版面'),fitSeg),
        h('div',{class:'lu-cp-row'},h('span',{class:'lu-cp-rl','data-tip':maxTip},'每格卡数'),maxSeg),
        h('div',{class:'lu-exp-chips'},
          mkChip(prefs.pptWeightedCols,'智能列宽',()=>apply({pptWeightedCols:!prefs.pptWeightedCols}),'开启：PPT / PNG 中卡片多的列自动更宽，避免拥挤\n关闭：所有列严格等宽'),
          mkChip(askOn,'另存为',()=>{ setExportAskSave(!askOn); draw(); },'开启：每次导出弹出「另存为」自选目录与改名\n关闭：按时间戳直接保存，不覆盖旧文件'))));

    p.append(body);
    const liveA=$('#luExportBtn')||anchor;
    if(liveA&&liveA.nodeType) POP_ANCHOR=liveA;
    placePop(p,liveA);
  };
  draw();
}

function renderLineupMatrix(host,lu,mr,matrix,hiddenCount,hiddenModels){
  hiddenModels=hiddenModels||[];
  if(!lu.items.length){
    // 用矩阵骨架示意图代替冗长说明文字，一眼看懂二维价格对阵形态
    const skel=h('div',{class:'lu-skel','aria-hidden':'true'},
      h('div',{class:'lu-skel-hd'},h('span',null,'EUR'),h('span',null,'BM 下冷冻'),h('span',null,'TM 上冷冻'),h('span',null,'MD 多门')),
      ...[
        ['€800+',[1,0,1]],
        ['€500–800',[2,1,1]],
        ['€350–500',[2,2,0]],
      ].map(([b,cols])=>h('div',{class:'lu-skel-row'},
        h('em',null,b),
        ...cols.map(cnt=>h('div',{class:'lu-skel-cell'},
          ...Array.from({length:cnt},(_,k)=>h('i',{class:'lu-skel-card c'+((k+b.length)%3)})))))));
    host.append(h('div',{class:'lu-empty'},
      skel,
      h('h3',null,'构建二维产品对阵'),
      h('div',{class:'lu-empty-acts'},
        h('button',{class:'btn primary',onclick:()=>luAutoSeed(1,'both')},'✨ 一键生成阵容（每格 Top 1）'),
        h('button',{class:'btn',onclick:()=>luAutoSeed(2,'both')},'每格 Top 2'),
        h('button',{class:'btn',onclick:openLineupPicker},'＋ 手动选型'))));
    return;
  }
  if(!matrix.cards.length){
    const rule=luSeedRule(lu);
    host.append(h('div',{class:'lu-empty compact'},
      h('h3',null,'当前范围暂无命中型号'),
      hiddenModels.length?h('p',{class:'note'},`阵容中已有 ${hiddenModels.length} 款型号在当前市场/日期/分类下无销量记录`):null,
      h('div',{class:'lu-empty-acts'},
        h('button',{class:'btn primary',onclick:()=>luAutoSeed(rule.perCell,rule.rankBy)},`✨ 按新范围重生成（Top ${rule.perCell}）`),
        h('button',{class:'btn',onclick:e=>{ const sb=$('#luScopeBtn'); if(sb) openLineupScopePop(sb,lu); else setTab('explore'); }},'调整市场/日期'),
        hiddenModels.length?h('button',{class:'btn',onclick:e=>openLineupHiddenPop(e.currentTarget,lu,hiddenModels)},`查看 ${hiddenModels.length} 款隐藏型号`):null,
        h('button',{class:'btn',onclick:openLineupPicker},'＋ 重新选型'))));
    return;
  }

  // 统计当前矩阵中的品牌分布与多维透视镜，支持正交叠加高亮
  const brandCnt=new Map();
  matrix.cards.forEach(c=>{ const b=c.brand||'其他'; brandCnt.set(b,(brandCnt.get(b)||0)+1); });
  const brands=[...brandCnt.entries()].sort((a,b)=>b[1]-a[1]);
  if(LINEUP_SPOTLIGHT&&!brandCnt.has(LINEUP_SPOTLIGHT)) LINEUP_SPOTLIGHT='';

  const [, hiIdx]=resolvePeriod(luEffectivePeriod(lu));
  const refYm=(DS&&Number.isFinite(DS.baseA)&&Number.isFinite(hiIdx))?ymOfA(DS.baseA+hiIdx):null;
  const lensCtx={refYm};
  const lensSummary=AnyDLineup.summarizeSpotlightLenses(matrix.cards,lensCtx);
  const visibleLenses=lensSummary.filter(l=>l.count>0||LINEUP_LENSES.has(l.id));
  const hasSpotFilter=!!(LINEUP_SPOTLIGHT||LINEUP_LENSES.size);
  const cardSpotMatch=card=>(!LINEUP_SPOTLIGHT||(card.brand||'其他')===LINEUP_SPOTLIGHT)&&AnyDLineup.matchSpotlightLenses(card,LINEUP_LENSES,lensCtx);
  const hitCount=hasSpotFilter?matrix.cards.reduce((s,c)=>s+(cardSpotMatch(c)?1:0),0):matrix.cards.length;

  const defTitle=luDefaultTitle(lu);
  const title=lu.title.trim()||defTitle;
  const board=h('section',{class:'lu-board'});

  // 就地可编辑看板主标题（消除顶栏重复标题输入框，带明确悬浮与编辑图标提示）
  const titleInp=h('input',{
    class:'lu-board-title-inp',
    value:lu.title,
    placeholder:defTitle,
    title:'点击直接编辑演示标题（回车保存，留空自动按市场与期间生成）',
    'aria-label':'演示标题',
  });
  const commitTitle=()=>{
    const next=titleInp.value.trim();
    if(next===(lu.title||'')) return;
    luPushUndo('修改对阵标题');
    lu.title=next;
    saveLineups();
    const presEl=$('.lu-pres-title');
    if(presEl) presEl.textContent=next||defTitle;
  };
  titleInp.onchange=commitTitle;
  titleInp.onkeydown=e=>{
    if(e.key==='Enter'){ e.preventDefault(); titleInp.blur(); }
    else if(e.key==='Escape'){ titleInp.value=lu.title||''; titleInp.blur(); }
  };
  const titleWrap=h('div',{class:'lu-board-title-wrap'},
    titleInp,
    h('span',{class:'lu-title-ic','aria-hidden':'true'},'✎'));

  const hiddenChip=hiddenCount?h('button',{
    type:'button',
    class:'lu-hidden-chip',
    title:'查看不在当前统计范围的型号清单，支持一键清理',
    onclick:e=>openLineupHiddenPop(e.currentTarget,lu,hiddenModels),
  },`⚠ ${hiddenCount} 款不在当前范围 ▾`):null;

  const spotActiveTxt=LINEUP_SPOTLIGHT
    ?`${LINEUP_SPOTLIGHT}${LINEUP_LENSES.size?` +${LINEUP_LENSES.size}`:''}`
    :(LINEUP_LENSES.size?`透视 (${LINEUP_LENSES.size})`:'聚焦透视');
  const spotTrigger=(brands.length>=2||visibleLenses.length)?h('div',{class:'lu-board-spot-acts'},
    hasSpotFilter?h('span',{class:'lu-lens-hit'+(hitCount===0?' zero':'')},`命中 ${hitCount}/${matrix.cards.length}`):null,
    h('button',{
      id:'luSpotBtn',
      type:'button',
      class:'btn sm ghost lu-spot-trigger'+(hasSpotFilter?' on':''),
      title:'按品牌高亮或叠加多维透视镜（新品、高能效、爆款等）',
      onclick:e=>openLineupSpotlightPop(e.currentTarget,lu,brands,visibleLenses,lensSummary,matrix.cards.length),
    },`✦ ${spotActiveTxt} ▾`),
    hasSpotFilter?h('button',{type:'button',class:'link lu-spot-reset',onclick:()=>{ LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_LENS_OPEN=false; renderLineupTab(); }},'重置'):null):null;

  const metaTxt=matrix.subColAxis
    ?`${matrix.superGroups.length} 组 · ${matrix.cols.length} 列 · ${matrix.seriesCount} 系列 · ${matrix.memberCount} 款`
    :`${matrix.cols.length} 列 · ${matrix.seriesCount} 系列 · ${matrix.memberCount} 款`;

  board.append(h('div',{class:'lu-board-hd'},
    h('div',{class:'lu-board-tl'},
      titleWrap,
      h('span',{class:'lu-board-stat'},metaTxt),
      hiddenChip),
    spotTrigger));

  if(LINEUP_STALE_BANNER&&LINEUP_STALE_BANNER.luId===lu.id){
    const rule=luSeedRule(lu);
    board.append(h('div',{class:'lu-stale-bar',role:'status'},
      h('span',{class:'lu-stale-msg'},`⚠ ${LINEUP_STALE_BANNER.reason} — 检测到本阵容含手工合并或重命名，已保留原卡片`),
      h('div',{class:'lu-stale-acts'},
        h('button',{type:'button',class:'btn sm primary',onclick:()=>{ LINEUP_STALE_BANNER=null; luAutoSeed(rule.perCell,rule.rankBy); }},`按新维度重生成（Top ${rule.perCell}）`),
        h('button',{type:'button',class:'btn sm',onclick:()=>{ LINEUP_STALE_BANNER=null; luAutoSeed(rule.perCell,rule.rankBy,{fillOnly:true}); }},'仅补齐空缺'),
        h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ LINEUP_STALE_BANNER=null; renderLineupTab(); }},'保持现状'))));
  }

  const prefs=luCardPrefs();
  const vm=prefs.visualMode||(prefs.wireframe?'photo_wf':'none');
  const allowPhoto=vm==='photo_wf'||vm==='photo';
  const allowWf=vm==='photo_wf'||vm==='wf';
  const hasAnyVisual=allowWf||(allowPhoto&&matrix.cards.some(c=>c.image));
  const showBrand=AnyDLineup.cardShowBrand(prefs,{multiBrand:matrix.multiBrand});
  const extraFields=Math.max(0,prefs.fields.length-6);
  const lgBump=(hasAnyVisual&&prefs.photoSize==='lg')?18:0;
  const cardW=(hasAnyVisual
    ? (prefs.showYoy?272:(extraFields>0?256:238))
    : (prefs.showYoy?224:(extraFields>0?204:188)))+lgBump;
  const wfScale=extraFields>=3?0.64:extraFields>=1?0.58:0.54;
  const bandInfo=luBandInfo(lu);
  const tbl=h('table',{class:'lu-table',style:`--lu-cols:${matrix.cols.length};--lu-card-w:${cardW}px`});
  const thead=h('thead');
  const yHeadLbl=matrix.rowAxisLabel||'价格档';
  const yHeadSub=AnyDLineup.bandInfoSubtitle(bandInfo,matrix.rowAxis);
  const priceHead=rows=>h('th',{
    class:'lu-yhead clickable',
    rowspan:rows,
    scope:'col',
    title:`点击自由更换「${yHeadLbl}」展示的信息内容或价格分档`,
    onclick:e=>openLineupLayoutPop(e.currentTarget,lu,mr,matrix,'row'),
  },
    h('span',{class:'lu-yhead-t'},yHeadLbl,h('i',{class:'lu-yhead-ic','aria-hidden':'true'},'⚙')),
    h('small',null,yHeadSub));
  const addColBtn=h('button',{
    id:'luAddColBtn',
    type:'button',
    class:'lu-col-add-btn',
    title:'向画布右侧无限扩展更多列（支持搜索与一键展开全部列）',
    onclick:e=>openLineupAddColPop(e.currentTarget,lu,mr,matrix),
  },h('b',null,'＋'),h('span',null,'加列'));
  const isPickedDenom=!!(matrix.pickDenomMode==='picked'&&matrix.hasAxisPicks);
  const shareTag=isPickedDenom?'占选':'占盘';
  if(matrix.superGroups.length){
    const tr0=h('tr',{class:'lu-tr-super'},priceHead('2'));
    matrix.superGroups.forEach((g,gi)=>{
      const cls=g.label==='自由式'?'lu-sg-fs':g.label==='嵌入式'?'lu-sg-bi':(matrix.subColAxis?`lu-sg-${(g.toneIdx!=null?g.toneIdx:gi)%4}`:'lu-sg-ot');
      const gsep=gi>0&&matrix.subColAxis?' lu-gsep':'';
      const sgPctBtn=(matrix.subColAxis&&g.shareU>0.004)?h('button',{
        type:'button',
        class:'lu-sg-pct lu-sg-pct-btn',
        title:`${g.label||'其他'} 一级分组${shareTag} ${(g.shareU*100).toFixed(1)}%（${nf0.format(Math.round(g.totalU||0))} ÷ ${nf0.format(Math.round(matrix.totalScopeU||0))} 台）\n点击查看计算口径 →`,
        onclick:e=>{ e.stopPropagation(); openLineupCaliberModal(lu,matrix,{type:'super',superKey:g.superKey||g.label}); },
      },`· 占 ${(g.shareU*100).toFixed(0)}%`):null;
      tr0.append(h('th',{class:'lu-sg '+cls+gsep,colspan:String(g.span)},
        g.label||'其他',
        sgPctBtn));
    });
    tr0.append(h('th',{class:'lu-col-add-th',rowspan:'2',scope:'col'},addColBtn));
    thead.append(tr0);
  }
  const tr1=h('tr',{class:'lu-tr-col'});
  if(!matrix.superGroups.length) tr1.append(priceHead());
  let dragColKey='';
  const clearColDrop=()=>{
    if(!tr1.querySelectorAll) return;
    tr1.querySelectorAll('.lu-colhd').forEach(el=>el.classList.remove('dragging','drop-left','drop-right'));
  };
  const colKeys=matrix.cols.map(c=>c.key);
  const compactColStat=matrix.cols.length>=6||!!matrix.subColAxis;
  matrix.cols.forEach(c=>{
    const covPct=Math.max(0,Math.min(100,(c.coverageU||0)*100));
    const sharePct=Math.max(0,Math.min(100,(c.shareU||0)*100));
    const colStatText=AnyDLineup.formatColStatLabel(c,matrix,{mode:'web',compact:compactColStat});
    const colCalTip=[
      `${c.label}（${matrix.subColAxis?`${matrix.colAxisLabel} › ${matrix.subColAxisLabel}`:matrix.colAxisLabel}）`,
      `总销量：${nf0.format(Math.round(c.totalU||0))} 台（当前范围共 ${c.modelCount||0} 款）`,
      `${shareTag}份额：${sharePct.toFixed(1)}%（占当前分母 ${nf0.format(Math.round(matrix.totalScopeU||0))} 台）`,
      `展出覆盖：${covPct.toFixed(1)}%（本列已摆 ${c.cards.length} 张卡合计 ${nf0.format(Math.round(c.shownU||0))} 台 ÷ 该列总销量）`,
      '点击查看完整计算口径 →',
    ].join('\n');
    const openColCal=e=>{ e.stopPropagation(); openLineupCaliberModal(lu,matrix,{type:'col',colKey:c.key}); };
    const th=h('th',{
      class:'lu-colhd draggable'+(c.groupStart&&matrix.subColAxis?' lu-gsep':''),
      scope:'col',
      draggable:'true',
      'data-col-key':c.key,
      title:'按住列标题拖动可交换列位置；点击下方数据查看计算口径',
    },
      h('div',{class:'lu-col-name'},
        h('span',{class:'lu-col-grip','aria-hidden':'true'},'⋮⋮'),
        h('span',null,c.label),
        matrix.cols.length>1?h('button',{
          type:'button',
          class:'lu-col-rm',
          draggable:'false',
          title:`从当前画布移出「${c.label}」列（可撤销）`,
          onmousedown:e=>e.stopPropagation(),
          onclick:e=>{ e.stopPropagation(); luRemoveCanvasCol(lu,c,matrix); },
        },'×'):null),
      h('button',{
        type:'button',
        class:'lu-col-stat lu-cal-link',
        draggable:'false',
        title:colCalTip,
        onmousedown:e=>e.stopPropagation(),
        onclick:openColCal,
      },colStatText),
      h('div',{
        class:'lu-col-bar lu-cal-bar',
        title:`展出覆盖率 ${covPct.toFixed(1)}%（已摆卡片销量 ÷ 该列总销量），点击查看计算口径`,
        onmousedown:e=>e.stopPropagation(),
        onclick:openColCal,
      },h('i',{style:`width:${covPct.toFixed(1)}%`})));
    th.ondragstart=e=>{
      dragColKey=c.key;
      th.classList.add('dragging');
      if(e.dataTransfer){ e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain',c.key); }catch{} }
    };
    th.ondragend=()=>{ dragColKey=''; clearColDrop(); };
    th.ondragover=e=>{
      if(!dragColKey||dragColKey===c.key) return;
      e.preventDefault();
      if(e.dataTransfer) e.dataTransfer.dropEffect='move';
      const rect=th.getBoundingClientRect();
      const side=e.clientX<rect.left+rect.width/2?'left':'right';
      th.classList.toggle('drop-left',side==='left');
      th.classList.toggle('drop-right',side==='right');
    };
    th.ondragleave=()=>{ th.classList.remove('drop-left','drop-right'); };
    th.ondrop=e=>{
      e.preventDefault();
      const from=dragColKey||(e.dataTransfer&&e.dataTransfer.getData('text/plain'))||'';
      if(!from||from===c.key){ clearColDrop(); return; }
      const rect=th.getBoundingClientRect();
      const side=e.clientX<rect.left+rect.width/2?'left':'right';
      clearColDrop();
      dragColKey='';
      lu.colOrder=lu.colOrder||{};
      lu.colOrder[luColOrderKey(lu)]=luReorderPkIds(colKeys,from,c.key,side);
      saveLineups();
      renderLineupTab();
    };
    tr1.append(th);
  });
  if(!matrix.superGroups.length) tr1.append(h('th',{class:'lu-col-add-th',scope:'col'},addColBtn));
  thead.append(tr1);
  tbl.append(thead);

  const tbody=h('tbody');
  let dragCardId='';
  const clearCardDrop=()=>{
    if(!tbody.querySelectorAll) return;
    tbody.querySelectorAll('.lu-card').forEach(el=>el.classList.remove('card-dragging','drop-merge'));
  };
  const normalizedBandLabel=text=>text.replace(/[€\s,]/g,'').replace(/–/g,'-');
  matrix.rows.forEach(row=>{
    const tr=h('tr',row.isEmpty?{class:'lu-row-empty'}:null);
    const range=luBandLabel(row.band);
    const customLabel=row.band.lo!=null||row.band.hi!=null
      ?(normalizedBandLabel(row.band.label)!==normalizedBandLabel(range)?row.band.label:null)
      :null;
    const rh=AnyDLineup.buildRowHeaderLines(row,matrix,bandInfo);
    const tipParts=[`${yHeadLbl} ${range}`];
    if(matrix.totalScopeU>0&&row.bandMktU!=null){
      tipParts.push(`销量：${nf0.format(Math.round(row.bandMktU))} 台（占全盘 ${((row.bandShareU||0)*100).toFixed(1)}%）`);
    }
    if(DS.cols.EUR&&matrix.totalScopeE>0&&row.bandMktE>0){
      tipParts.push(`销售额：${AnyDLineup.formatEurShort(row.bandMktE)}（占全盘 ${((row.bandShareE||0)*100).toFixed(1)}%）`);
    }
    if(matrix.focusLabel&&row.bandMktU>0&&row.bandFocusShareU!=null){
      tipParts.push(`${matrix.focusLabel}：量份额 ${(row.bandFocusShareU*100).toFixed(1)}%`+(row.bandFocusShareE!=null?` · 额份额 ${(row.bandFocusShareE*100).toFixed(1)}%`:''));
    }
    if(Number.isFinite(row.bandAsp)&&row.bandAsp>0) tipParts.push(`均价：€${Math.round(row.bandAsp)} · 在售 ${row.bandModels||0} 款`);
    tipParts.push('点击行头指标查看完整计算口径 →');
    const bandTip=tipParts.join('\n');
    let wtNode=null;
    if(rh.lines.length||rh.showBar){
      const relPct=(rh.barRel||0)*100;
      const focPct=(rh.barFocusRatio||0)*100;
      const openRowCal=e=>{ e.stopPropagation(); openLineupCaliberModal(lu,matrix,{type:'row',rowKey:row.rowKey}); };
      wtNode=h('div',{
        class:'lu-band-wt lu-cal-link',
        role:'button',
        tabindex:'0',
        title:bandTip,
        onclick:openRowCal,
        onkeydown:e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); openRowCal(e); } },
      },
        ...rh.lines.map(ln=>h('div',{class:`lu-band-line tone-${ln.tone||'muted'}`+(ln.bold?' b':'')},ln.text)),
        rh.showBar?h('div',{class:'lu-band-bar'},
          relPct>0?h('span',{class:'lu-band-bar-m'+(rh.isKey?' key':''),style:`width:${Math.max(3,relPct).toFixed(1)}%`},
            matrix.focusLabel&&focPct>0?h('i',{class:'lu-band-bar-f',style:`width:${Math.max(4,Math.min(100,focPct)).toFixed(1)}%`}):null):null):null);
    }
    tr.append(h('th',{class:'lu-band',scope:'row',title:bandTip||null},range,customLabel?h('small',null,customLabel):null,wtNode));
    row.cells.forEach((cell,ci)=>{
      const colObj=matrix.cols[ci];
      const oppOn=prefs.showOppGaps&&!cell.cards.length&&cell.mktU>0;
      const td=h('td',{class:'lu-cell'+(oppOn?' opp':'')+(!cell.cards.length?' is-empty':'')+(colObj&&colObj.groupStart&&matrix.subColAxis?' lu-gsep':'')});
      if(cell.cards.length){
        const wrap=h('div',{class:'lu-cell-cards'+(cell.cards.length>=2?' multi':'')});
        cell.cards.forEach(card=>{
          const clr=luBrandColor(card.brand);
          const sel=LINEUP_SEL.has(card.id);
          const isFocus=!!(prefs.focusHighlight&&matrix.multiBrand&&card.isFocus);
          const spotMatch=cardSpotMatch(card);
          const cb=h('input',{type:'checkbox',class:'lu-cb',checked:sel,title:'勾选多选合并系列或定向 PK','aria-label':`选择 ${card.displayName}`});
          cb.onclick=e=>{ e.stopPropagation(); if(cb.checked) LINEUP_SEL.add(card.id); else LINEUP_SEL.delete(card.id); renderLineupTab(); };

          const acts=h('span',{class:'lu-cacts'},
            h('button',{type:'button',class:'lu-cbtn',title:'设置或粘贴产品实物图（支持 ⌘/Ctrl+V）',onclick:e=>{ e.stopPropagation(); openLineupCardPhotoPop(e.currentTarget,card,lu); }},'📷'),
            h('button',{type:'button',class:'lu-cbtn',title:'重命名',onclick:e=>{ e.stopPropagation(); luRenameItem(card,e.currentTarget); }},'✎'),
            card.members.length>1?h('button',{type:'button',class:'lu-cbtn',title:'拆分单机',onclick:e=>{ e.stopPropagation(); luUnmergeItem(card.id); }},'⤢'):null,
            h('button',{type:'button',class:'lu-cbtn del',title:'移出（可撤销）',onclick:e=>{ e.stopPropagation(); luRemoveItem(card.id); }},'×'));

          const lines=AnyDLineup.buildCardLines(card,prefs);
          const isBi=String(card.fb||'').toUpperCase()==='BI'||!!(card.wireframe&&card.wireframe.builtIn);
          const wfNode=(allowPhoto&&card.image)
            ?h('button',{
              type:'button',
              class:'lu-wf-wrap img'+(prefs.photoSize==='lg'?' lg':''),
              title:'点击放大查看产品高清图与切换视角（右上角 📷 可快捷换图）',
              onclick:e=>{ e.stopPropagation(); openModelPhotoLightbox({model:card.repModel,brand:card.brand||'',fallbackUrl:card.image}); },
            },h('img',{src:card.image,alt:card.displayName}),luPhotoCountBadge(card.repModel))
            :(allowWf?h('div',{class:'lu-wf-wrap'+(prefs.photoSize==='lg'?' lg':'')+(prefs.wfTrueScale?' is-scaled':''),html:luWireframeSvgHtml(card.wireframe||AnyDLineup.buildWireframeSpec(card),wfScale,!!prefs.wfTrueScale)}):null);
          const infoNodes=lines.map(ln=>{
            if(ln.id==='model'){
              return h('button',{type:'button',class:'lu-model',onclick:e=>{e.stopPropagation();openLineupCardModal(card,mr,lu);}},ln.text);
            }
            return h('div',{class:`lu-line tone-${ln.tone}`+(ln.bold?' b':'')+(ln.small?' sm':'')},
              ln.text,
              ln.delta?h('span',{class:'lu-dlt '+(ln.deltaDir||'flat')},` (${ln.delta})`):null);
          });

          const el=h('article',{
            class:'lu-card'+(sel?' on':'')+(card.badge?' leader':'')+(isFocus?' is-focus':'')+(spotMatch?(hasSpotFilter?' spot-hit':''):' dim')+(showBrand||isBi?'':' no-brand'),
            draggable:'true',
            'data-card-id':card.id,
            style:`--lu-brand:${clr}`,
            title:`${card.brand} ${card.displayName}${card.members.length>1?'\n成员：'+card.members.join(', '):''}\n提示：点击看详情，拖到另一张卡上可直接合并为系列`,
          },
            h('div',{class:'lu-card-top'+(showBrand||isBi?'':' compact')},
              showBrand?h('span',{class:'lu-brand'},h('i',{class:'lu-sdot','aria-hidden':'true'}),card.brand||'—'):null,
              isBi?h('span',{class:'lu-bi-pill',title:'嵌入式（Built-in）'},'BI'):null,
              h('span',{class:'lu-card-tools'},acts,cb)),
            h('div',{class:'lu-card-body'},
              wfNode,
              h('div',{class:'lu-card-info'},...infoNodes)),
            card.badge?h('span',{class:'lu-badge'+(card.badge==='量额双首'?' dual':'')},card.badge):null);

          el.ondragstart=e=>{
            if(e.target&&/^(INPUT|BUTTON)$/i.test(e.target.tagName)){ e.preventDefault(); return; }
            dragCardId=card.id;
            el.classList.add('card-dragging');
            if(e.dataTransfer){
              e.dataTransfer.effectAllowed='move';
              try{ e.dataTransfer.setData('text/x-lu-card',card.id); e.dataTransfer.setData('text/plain',card.id); }catch{}
            }
          };
          el.ondragend=()=>{ dragCardId=''; clearCardDrop(); };
          el.ondragover=e=>{
            if(!dragCardId||dragCardId===card.id) return;
            e.preventDefault();
            if(e.dataTransfer) e.dataTransfer.dropEffect='move';
            el.classList.add('drop-merge');
          };
          el.ondragleave=e=>{
            if(!el.contains(e.relatedTarget)) el.classList.remove('drop-merge');
          };
          el.ondrop=e=>{
            const from=dragCardId||(e.dataTransfer&&e.dataTransfer.getData('text/x-lu-card'))||'';
            if(!from||from===card.id) return;
            e.preventDefault();
            e.stopPropagation();
            clearCardDrop();
            dragCardId='';
            luMergePair(from,card.id);
          };

          el.onclick=()=>openLineupCardModal(card,mr,lu);
          wrap.append(el);
        });
        td.append(wrap);
      }else if(oppOn){
        td.append(h('button',{
          type:'button',
          class:'lu-opp-gap clickable',
          title:`当前范围该交叉格全市场销量 ${nf0.format(Math.round(cell.mktU))} 台，点击挑选型号补入`,
          onclick:e=>openLineupCellPicker(e.currentTarget,lu,mr,colObj,row,matrix.bands),
        },
          h('b',null,'机会带'),
          h('span',null,`大盘 ${AnyDLineup.formatUnitsShort(cell.mktU)}`),
          h('em',{class:'lu-opp-add'},'＋ 补入')));
      }else if(colObj){
        const colTip=colObj.superGroup?`${colObj.superGroup} › ${colObj.label}`:colObj.label;
        td.append(h('button',{
          type:'button',
          class:'lu-cell-add',
          title:`向「${colTip} · ${range}」补入型号`,
          onclick:e=>openLineupCellPicker(e.currentTarget,lu,mr,colObj,row,matrix.bands),
        },'＋ 补入'));
      }
      tr.append(td);
    });
    tr.append(h('td',{class:'lu-col-add-td','aria-hidden':'true'}));
    tbody.append(tr);
  });
  tbl.append(tbody);

  const scrollWrap=h('div',{class:'lu-scroll'},tbl);
  const stepCols=dir=>{
    const maxX=Math.max(0,(scrollWrap.scrollWidth||0)-(scrollWrap.clientWidth||0));
    const step=Math.max(cardW+22,Math.round((scrollWrap.clientWidth||600)*0.45));
    const target=Math.max(0,Math.min(maxX,(scrollWrap.scrollLeft||0)+dir*step));
    if(typeof scrollWrap.scrollTo==='function'){
      try{ scrollWrap.scrollTo({left:target,behavior:'smooth'}); }catch{ scrollWrap.scrollLeft=target; }
    }else{
      scrollWrap.scrollLeft=target;
    }
    LINEUP_MX_SCROLL_X=target;
    syncXBar();
  };
  const navPrev=h('button',{type:'button',class:'lu-xnav prev',title:'向左翻列（也可按住 Shift + 滚轮横移）','aria-label':'向左翻列',hidden:true,onclick:()=>stepCols(-1)},'‹');
  const navNext=h('button',{type:'button',class:'lu-xnav next',title:'向右翻列（也可按住 Shift + 滚轮横移）','aria-label':'向右翻列',hidden:true,onclick:()=>stepCols(1)},'›');
  const navRail=h('div',{class:'lu-xnav-rail'},navPrev,navNext);

  const xSpacer=h('div',{class:'lu-xbar-spacer'});
  const xTrack=h('div',{class:'lu-xbar-track','aria-label':'对阵矩阵横向滚动条'},xSpacer);
  const xPosLbl=h('span',{class:'lu-xbar-pos'},'0%');
  const xPrevBtn=h('button',{type:'button',class:'lu-xbar-btn',title:'向左翻列','aria-label':'向左翻列',onclick:()=>stepCols(-1)},'‹');
  const xNextBtn=h('button',{type:'button',class:'lu-xbar-btn',title:'向右翻列','aria-label':'向右翻列',onclick:()=>stepCols(1)},'›');
  const xBar=h('div',{id:'luStickyXBar',class:'lu-xbar',hidden:true},xPrevBtn,xTrack,xNextBtn,xPosLbl);

  let syncingX=false;
  const syncXBar=()=>{
    const sw=scrollWrap.scrollWidth||0;
    const cw=scrollWrap.clientWidth||0;
    const maxX=Math.max(0,sw-cw);
    const overflow=maxX>4;
    xBar.hidden=!overflow;
    if(!overflow){
      navPrev.hidden=true;
      navNext.hidden=true;
      return;
    }
    xSpacer.style.width=sw+'px';
    const curX=Math.max(0,Math.min(maxX,scrollWrap.scrollLeft||0));
    if(!syncingX){
      syncingX=true;
      xTrack.scrollLeft=curX;
      syncingX=false;
    }
    const atStart=curX<=2;
    const atEnd=curX>=maxX-2;
    navPrev.hidden=atStart;
    navNext.hidden=atEnd;
    xPrevBtn.disabled=atStart;
    xNextBtn.disabled=atEnd;
    xPosLbl.textContent=`${maxX>0?Math.round(curX/maxX*100):0}%`;
  };
  LINEUP_MX_SYNC_XBAR=syncXBar;
  scrollWrap.onscroll=()=>{
    LINEUP_MX_SCROLL_X=scrollWrap.scrollLeft||0;
    if(!syncingX){
      syncingX=true;
      xTrack.scrollLeft=LINEUP_MX_SCROLL_X;
      syncingX=false;
    }
    syncXBar();
  };
  xTrack.onscroll=()=>{
    if(syncingX) return;
    syncingX=true;
    scrollWrap.scrollLeft=xTrack.scrollLeft||0;
    LINEUP_MX_SCROLL_X=scrollWrap.scrollLeft||0;
    syncingX=false;
    syncXBar();
  };
  if(typeof scrollWrap.addEventListener==='function'){
    scrollWrap.addEventListener('wheel',e=>{
      if(e.shiftKey&&!e.ctrlKey&&!e.metaKey&&(scrollWrap.scrollWidth||0)>(scrollWrap.clientWidth||0)+4){
        const d=Math.abs(e.deltaY||0)>=Math.abs(e.deltaX||0)?(e.deltaY||0):(e.deltaX||0);
        if(d){
          e.preventDefault();
          const maxX=Math.max(0,(scrollWrap.scrollWidth||0)-(scrollWrap.clientWidth||0));
          scrollWrap.scrollLeft=Math.max(0,Math.min(maxX,(scrollWrap.scrollLeft||0)+d));
          LINEUP_MX_SCROLL_X=scrollWrap.scrollLeft||0;
          syncXBar();
        }
      }
    },{passive:false});
  }
  board.append(navRail,scrollWrap,xBar);
  host.append(board);
  if(typeof ResizeObserver!=='undefined'){
    LINEUP_MX_RO=new ResizeObserver(()=>syncXBar());
    LINEUP_MX_RO.observe(scrollWrap);
    LINEUP_MX_RO.observe(tbl);
  }
  requestAnimationFrame(()=>{
    if(LINEUP_MX_SCROLL_X) scrollWrap.scrollLeft=LINEUP_MX_SCROLL_X;
    syncXBar();
    if(typeof APP_ZOOM!=='undefined'&&APP_ZOOM.mode==='auto'&&typeof applyAppZoom==='function'){
      applyAppZoom(APP_ZOOM,{skipSave:true,announce:false});
    }
  });

  // 动态悬浮操作栏：仅在勾选卡片时优雅浮现，平时零噪音
  if(LINEUP_SEL.size){
    const n=LINEUP_SEL.size;
    host.append(h('div',{class:'lu-dock',role:'toolbar','aria-label':'已选卡片操作'},
      h('span',{class:'lu-dock-cnt'},`已选 ${n}`),
      h('button',{class:'btn sm'+(n>=2?' primary':''),disabled:n<2,onclick:luMergeSelected},'🔗 合并系列'),
      h('button',{class:'btn sm',disabled:n<2,onclick:()=>{ LINEUP_VIEW='pk'; renderLineupTab(); }},'⚖ 仅 PK 所选'),
      h('button',{class:'btn sm danger-ghost',onclick:luRemoveSelected},'移除'),
      h('button',{class:'lu-dock-x',title:'取消勾选',onclick:()=>{ LINEUP_SEL.clear(); renderLineupTab(); }},'×')));
  }
}

/* ---------- 视图 2：参数 PK 表（可拖拽列换位 + 全展开吸顶表头）+ 下方多机月度走势 ---------- */
function disposeLineupPkChart(){
  if(LINEUP_PK_RO){ try{ LINEUP_PK_RO.disconnect(); }catch{} LINEUP_PK_RO=null; }
  if(LINEUP_PK_CHART){ try{ LINEUP_PK_CHART.dispose(); }catch{} LINEUP_PK_CHART=null; }
}
function luReorderPkIds(ids,fromId,toId,side){
  const list=ids.slice();
  const fi=list.indexOf(fromId);
  if(fi<0||fromId===toId) return list;
  list.splice(fi,1);
  let ti=list.indexOf(toId);
  if(ti<0){ list.push(fromId); return list; }
  if(side==='right') ti++;
  list.splice(ti,0,fromId);
  return list;
}
function renderLineupPK(host,lu,mr,matrix){
  disposeLineupPkChart();
  const selCards=LINEUP_SEL.size>=2?matrix.cards.filter(c=>LINEUP_SEL.has(c.id)):[];
  let rawCards=selCards.length>=2?selCards:matrix.cards.slice().sort((a,b)=>(b.u||0)-(a.u||0)).slice(0,8);
  let cards=LINEUP_PK_HIDDEN.size?rawCards.filter(c=>!LINEUP_PK_HIDDEN.has(c.id)):rawCards.slice();
  if(cards.length<2&&rawCards.length>=2){
    LINEUP_PK_HIDDEN.clear();
    cards=rawCards.slice();
  }
  if(cards.length<2){
    host.append(h('div',{class:'lu-empty compact'},
      h('h3',null,'至少选入 2 个系列即可参数 PK'),
      h('div',{class:'lu-empty-acts'},
        h('button',{class:'btn primary',onclick:()=>{ LINEUP_VIEW='matrix'; renderLineupTab(); }},'返回矩阵'),
        h('button',{class:'btn',onclick:openLineupPicker},'＋ 选型'))));
    return;
  }
  if(!cards.some(c=>c.id===LINEUP_PK_REF)){
    const haier=cards.find(c=>/haier/i.test(c.brand)||/haier/i.test(c.group));
    LINEUP_PK_REF=(haier||cards[0]).id;
  }
  const refCard=cards.find(c=>c.id===LINEUP_PK_REF)||cards[0];
  const cardById=new Map(cards.map(c=>[c.id,c]));
  const keptOrder=LINEUP_PK_ORDER.filter(id=>cardById.has(id));
  if(keptOrder.length){
    const rest=cards.map(c=>c.id).filter(id=>!keptOrder.includes(id));
    LINEUP_PK_ORDER=[...keptOrder, ...rest];
    cards=LINEUP_PK_ORDER.map(id=>cardById.get(id)).filter(Boolean);
  }else{
    cards=[refCard, ...cards.filter(c=>c.id!==refCard.id)];
    LINEUP_PK_ORDER=cards.map(c=>c.id);
  }

  const pkWrap=h('section',{class:'lu-pk'});

  const YES=v=>/^(YES|Y|SI|SÍ|1|TRUE)$/i.test(String(v==null?'':v).trim());
  const ppl=c=>(c.vol&&Number.isFinite(c.asp))?`€${(c.asp/c.vol).toFixed(2)}/L`:'—';
  const attrVal=(c,k,suf)=>{ const v=c.attr?.[k]; if(v==null||v===''||/^(N\.?A\.?|UNKNOWN|NOT APPLICABLE)$/i.test(String(v))) return '—'; return suf?`${Math.round(+v)||v}${suf}`:String(v); };
  const featVal=(c,k)=>{ const v=c.attr?.[k]; if(v==null) return '—'; return YES(v)?'✓':'–'; };

  const groups=[
    ['市场表现',[
      ['加权均价', c=>{
        const main=Number.isFinite(c.asp)?fmt(c.asp,'eur0'):'—';
        if(c===refCard||!Number.isFinite(c.asp)||!Number.isFinite(refCard.asp)||refCard.asp<=0) return {t:main};
        const d=Math.round(c.asp-refCard.asp), p=Math.round((c.asp/refCard.asp-1)*100);
        return {t:main, delta:`${d>=0?'+€':'-€'}${Math.abs(d)} · ${p>=0?'+':''}${p}%`, cls:d>0?'hi':d<0?'lo':''};
      }, true],
      ['销量', c=>({t:fmt(c.u,'int')+' 台', num:c.u})],
      ['销量份额', c=>({t:fmt(c.share,'pct')})],
      ['销量同比', c=>({t:c.isNew?'新':fmt(c.gr,'gr'), cls:Number.isFinite(c.gr)?(c.gr>0?'lo':c.gr<0?'hi':''):''})],
      ['销售额', c=>({t:Number.isFinite(c.e)?fmt(c.e,'eur'):'—'})],
      ['型号 PI', c=>({t:Number.isFinite(c.pidx)?String(Math.round(c.pidx)):'—'})],
      ['每升单价', c=>({t:ppl(c)})],
    ]],
    ['规格参数',[
      ['集团 / 品牌', c=>({t:`${c.group||'—'} / ${c.brand||'—'}`})],
      ['分类 / F·B', c=>({t:`${c.seg||'—'} · ${c.fb||'—'}`})],
      ['宽 × 深 × 高', c=>({t:c.dims||'—'})],
      ['总容积', c=>({t:c.vol?`${c.vol} L`:'—', num:c.vol||0})],
      ['冷藏 / 冷冻', c=>({t:`${attrVal(c,'VOLFRIG','L')} / ${attrVal(c,'VOLFRZ','L')}`})],
      ['能效等级', c=>({t:c.eec||'—'})],
      ['耗电 / 噪音', c=>({t:`${attrVal(c,'KWH',' kWh')} · ${attrVal(c,'NOISEDB',' dB')}`})],
      ['结构 / 门数', c=>({t:[attrVal(c,'DOORS','门'), attrVal(c,'FREEZPOS'), attrVal(c,'MOUNT')].filter(x=>x!=='—').join(' · ')||'—'})],
      ['外观', c=>({t:[attrVal(c,'FRONT'), attrVal(c,'COLOR')].filter(x=>x!=='—').join(' · ')||'—'})],
      ['上市', c=>({t:attrVal(c,'FIRST')})],
    ]],
    ['核心配置',[
      ['无霜', c=>({t:featVal(c,'NOFROST'), feat:1})],
      ['变频', c=>({t:featVal(c,'INVERTER'), feat:1})],
      ['0°C 保鲜', c=>({t:featVal(c,'ZERO'), feat:1})],
      ['制冰', c=>({t:featVal(c,'ICE'), feat:1})],
      ['饮水', c=>({t:featVal(c,'WATER'), feat:1})],
      ['显示屏', c=>({t:featVal(c,'DISPLAY'), feat:1})],
      ['智能互联', c=>({t:featVal(c,'SMART'), feat:1})],
      ['门中门', c=>({t:featVal(c,'DID'), feat:1})],
    ]],
  ];

  // 共用 colgroup 确保吸顶表头与展开表体列宽像素级对齐
  const mkColGroup=()=>h('colgroup',null,
    h('col',{class:'lu-pk-cg-k'}),
    ...cards.map(()=>h('col',{class:'lu-pk-cg-p'})));
  const tblStyle=`--pk-cols:${cards.length}`;

  let dragPkId='';
  const clearDropMarks=rowEl=>{
    if(!rowEl||!rowEl.querySelectorAll) return;
    rowEl.querySelectorAll('.lu-pk-col').forEach(el=>el.classList.remove('dragging','drop-left','drop-right'));
  };

  const headTbl=h('table',{class:'lu-pk-tbl lu-pk-head-tbl',style:tblStyle},mkColGroup());
  const thRow=h('tr',null,h('th',{class:'lu-pk-k'},h('span',{class:'lu-pk-k-lbl'},'对比项')));
  cards.forEach(c=>{
    const isRef=c===refCard;
    const clr=luBrandColor(c.brand);
    const refCtrl=isRef
      ?h('span',{class:'lu-ref-tag'},'基准')
      :h('button',{type:'button',class:'lu-set-ref',title:'设为价差对比基准机',onclick:e=>{ e.stopPropagation(); LINEUP_PK_REF=c.id; renderLineupTab(); }},'设为基准');
    const rmBtn=cards.length>2?h('button',{
      type:'button',
      class:'lu-pk-rm',
      title:'仅移出本次 PK（不从阵容删除）',
      onclick:e=>{
        e.stopPropagation();
        LINEUP_PK_HIDDEN.add(c.id);
        renderLineupTab();
        toast(`已移出本次 PK：${c.displayName}`,{action:{label:'恢复',fn:()=>{ LINEUP_PK_HIDDEN.delete(c.id); renderLineupTab(); }},ms:4500});
      },
    },'×'):null;
    const th=h('th',{
      class:'lu-pk-col draggable'+(isRef?' ref':''),
      draggable:'true',
      'data-pk-id':c.id,
      style:`--lu-brand:${clr}`,
      title:'按住拖动可调整列顺序，放到想对比的型号旁边',
    },
      h('div',{class:'lu-pk-hd-top'},
        h('span',{class:'lu-pk-hd-l'},h('span',{class:'lu-pk-grip','aria-hidden':'true'},'⋮⋮'),h('span',{class:'lu-brand'},c.brand)),
        h('span',{class:'lu-pk-hd-r'},refCtrl,rmBtn)),
      (c.image&&luCardPrefs().visualMode!=='wf'&&luCardPrefs().visualMode!=='none')
        ?h('button',{type:'button',class:'lu-pk-photo',title:'点击放大查看产品高清图与切换视角',onclick:e=>{ e.stopPropagation(); openModelPhotoLightbox({model:c.repModel,brand:c.brand||'',fallbackUrl:c.image}); }},h('img',{src:c.image,alt:c.displayName}),luPhotoCountBadge(c.repModel))
        :null,
      h('button',{type:'button',class:'lu-pk-hd-name lu-pk-hd-name-btn',title:'点击查看型号完整档案',onclick:e=>{ e.stopPropagation(); openLineupCardModal(c,mr,lu); }},c.displayName),
      c.members.length>1?h('div',{class:'lu-pk-hd-sub'},`${c.members.length} 款合并`):null);
    th.ondragstart=e=>{
      dragPkId=c.id;
      th.classList.add('dragging');
      if(e.dataTransfer){ e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain',c.id); }catch{} }
    };
    th.ondragend=()=>{ dragPkId=''; clearDropMarks(thRow); };
    th.ondragover=e=>{
      if(!dragPkId||dragPkId===c.id) return;
      e.preventDefault();
      if(e.dataTransfer) e.dataTransfer.dropEffect='move';
      const rect=th.getBoundingClientRect();
      const side=e.clientX<rect.left+rect.width/2?'left':'right';
      th.classList.toggle('drop-left',side==='left');
      th.classList.toggle('drop-right',side==='right');
    };
    th.ondragleave=()=>{ th.classList.remove('drop-left','drop-right'); };
    th.ondrop=e=>{
      e.preventDefault();
      const from=dragPkId||(e.dataTransfer&&e.dataTransfer.getData('text/plain'))||'';
      if(!from||from===c.id){ clearDropMarks(thRow); return; }
      const rect=th.getBoundingClientRect();
      const side=e.clientX<rect.left+rect.width/2?'left':'right';
      clearDropMarks(thRow);
      dragPkId='';
      LINEUP_PK_ORDER=luReorderPkIds(LINEUP_PK_ORDER,from,c.id,side);
      renderLineupTab();
    };
    thRow.append(th);
  });
  headTbl.append(h('thead',null,thRow));

  const bodyTbl=h('table',{class:'lu-pk-tbl lu-pk-body-tbl',style:tblStyle},mkColGroup());
  const tb=h('tbody');
  groups.forEach(([gName,rows])=>{
    const kept=[];
    rows.forEach(([label,fn,alwaysShow])=>{
      const cells=cards.map(fn);
      if(cells.every(x=>x.t==='—'||x.t==='— / —'||x.t==='— · —')) return;
      const diff=new Set(cells.map(x=>x.t)).size>1;
      if(LINEUP_PK_DIFF&&!diff&&!alwaysShow) return;
      const maxNum=Math.max(0,...cells.map(x=>Number.isFinite(x.num)?x.num:0));
      kept.push({label,cells,diff,maxNum});
    });
    if(!kept.length) return;
    tb.append(h('tr',{class:'lu-pk-grp'},h('td',{colspan:String(cards.length+1)},gName)));
    kept.forEach(({label,cells,diff,maxNum})=>{
      const tr=h('tr',{class:diff?'lu-pk-diff':''},h('th',{class:'lu-pk-k'},label));
      cells.forEach((cell,i)=>{
        const isRef=cards[i]===refCard;
        const td=h('td',{class:(isRef?'ref ':'')+(cell.feat?(cell.t==='✓'?'yes':'no'):'')});
        if(cell.feat){
          td.append(cell.t==='✓'?h('span',{class:'lu-fdot on'},'● 有'):h('span',{class:'lu-fdot'},'○'));
        }else{
          td.append(h('span',{class:'lu-pk-val'+(cell.cls?' '+cell.cls:'')},cell.t));
          if(cell.delta) td.append(h('em',{class:'lu-pk-dlt '+(cell.cls||'')},cell.delta));
          if(maxNum>0&&cell.num>0){
            td.append(h('div',{class:'lu-pk-bar-mini'},h('i',{style:`width:${Math.max(6,Math.round(cell.num/maxNum*100))}%`})));
          }
        }
        tr.append(td);
      });
      tb.append(tr);
    });
  });
  bodyTbl.append(tb);

  const headStick=h('div',{class:'lu-pk-head-stick'},headTbl);
  const bodyScroll=h('div',{class:'lu-pk-body-scroll'},bodyTbl);
  let syncingX=false;
  bodyScroll.onscroll=()=>{
    LINEUP_PK_SCROLL_X=bodyScroll.scrollLeft||0;
    if(syncingX) return; syncingX=true; headStick.scrollLeft=LINEUP_PK_SCROLL_X; syncingX=false;
  };
  headStick.onscroll=()=>{
    LINEUP_PK_SCROLL_X=headStick.scrollLeft||0;
    if(syncingX) return; syncingX=true; bodyScroll.scrollLeft=LINEUP_PK_SCROLL_X; syncingX=false;
  };
  if(typeof bodyScroll.addEventListener==='function'){
    bodyScroll.addEventListener('wheel',e=>{
      if(e.shiftKey&&!e.ctrlKey&&!e.metaKey&&(bodyScroll.scrollWidth||0)>(bodyScroll.clientWidth||0)+4){
        const d=Math.abs(e.deltaY||0)>=Math.abs(e.deltaX||0)?(e.deltaY||0):(e.deltaX||0);
        if(d){
          e.preventDefault();
          bodyScroll.scrollLeft=(bodyScroll.scrollLeft||0)+d;
          LINEUP_PK_SCROLL_X=bodyScroll.scrollLeft||0;
          headStick.scrollLeft=LINEUP_PK_SCROLL_X;
        }
      }
    },{passive:false});
  }
  const pkBox=h('div',{class:'lu-pk-box'},headStick,bodyScroll);
  const topEl=$('header.top');
  if(pkBox.style&&pkBox.style.setProperty&&topEl&&topEl.offsetHeight) pkBox.style.setProperty('--pk-top',topEl.offsetHeight+'px');
  pkWrap.append(pkBox);
  if(LINEUP_PK_SCROLL_X){
    requestAnimationFrame(()=>{ headStick.scrollLeft=LINEUP_PK_SCROLL_X; bodyScroll.scrollLeft=LINEUP_PK_SCROLL_X; });
  }

  // 多机月度走势叠图（置于对比表下方，与型号详情卡一致）
  const chBox=h('div',{class:'lu-pk-chart'});
  const mSw=h('div',{class:'lu-seg sm'},
    h('button',{class:'btn sm'+(LINEUP_PK_METRIC==='u'?' on':''),onclick:()=>{ LINEUP_PK_METRIC='u'; renderLineupTab(); }},'销量'),
    h('button',{class:'btn sm'+(LINEUP_PK_METRIC==='asp'?' on':''),onclick:()=>{ LINEUP_PK_METRIC='asp'; renderLineupTab(); }},'均价'));
  pkWrap.append(h('div',{class:'lu-pk-chart-wrap'},
    h('div',{class:'lu-pk-chart-hd'},h('span',null,'月度走势对比'),mSw),
    chBox));
  host.append(pkWrap);

  if(window.echarts&&DS&&DS.span>0){
    const T=tokens(), [lo,hi]=resolvePeriod(luEffectivePeriod(lu));
    const from=Math.max(0, Math.min(lo, hi-11));
    const idxs=[]; for(let m=from;m<=hi;m++) idxs.push(m);
    const series=cards.map(c=>{
      const mu=new Float64Array(DS.span), me=new Float64Array(DS.span);
      c.members.forEach(m=>{ const inf=luInfoCached(m,lu); if(!inf) return; for(let i=0;i<DS.span;i++){ mu[i]+=inf.mu[i]; me[i]+=inf.me[i]; } });
      return {
        name:`${c.brand} ${c.displayName}`, type:'line', smooth:0.2, symbol:'circle', symbolSize:5,
        lineStyle:{width:c===refCard?2.8:1.8, color:luBrandColor(c.brand)}, itemStyle:{color:luBrandColor(c.brand)},
        data:idxs.map(m=>LINEUP_PK_METRIC==='asp'?(mu[m]>0?Math.round(me[m]/mu[m]):null):Math.round(mu[m])),
      };
    });
    const ec=echarts.init(chBox,null,{renderer:'canvas'}); LINEUP_PK_CHART=ec;
    ec.setOption({
      animation:false,
      tooltip:{trigger:'axis',confine:true,backgroundColor:T.surface,borderColor:T.border,textStyle:{color:T.ink,fontSize:12}},
      legend:{type:'scroll',top:0,textStyle:{color:T.ink2,fontSize:11}},
      grid:{left:12,right:16,top:34,bottom:6,containLabel:true},
      xAxis:{type:'category',data:idxs.map(m=>ymText(ymOfA(DS.baseA+m))),axisLabel:{color:T.muted,fontSize:10},axisLine:{lineStyle:{color:T.axis}}},
      yAxis:{type:'value',axisLabel:{color:T.muted,fontSize:10,formatter:v=>LINEUP_PK_METRIC==='asp'?`€${v}`:compact(v)},splitLine:{lineStyle:{color:T.grid}}},
      series,
    });
    if(typeof ResizeObserver!=='undefined'){
      LINEUP_PK_RO=new ResizeObserver(()=>{ if(LINEUP_PK_CHART&&!LINEUP_PK_CHART.isDisposed()) LINEUP_PK_CHART.resize(); });
      LINEUP_PK_RO.observe(chBox);
    }
  }
}

/* ---------- 全屏演示开关 ---------- */
function setLineupPresent(on){
  LINEUP_PRESENT=!!on;
  document.body.classList.toggle('lu-present',LINEUP_PRESENT);
  const el=$('#lineupView'); if(el) el.classList.toggle('present',LINEUP_PRESENT);
  if(LINEUP_PRESENT&&LINEUP_PK_CHART&&!LINEUP_PK_CHART.isDisposed()) setTimeout(()=>LINEUP_PK_CHART.resize(),60);
}
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&LINEUP_PRESENT){ setLineupPresent(false); return; }
});

/* 对阵专属独立「市场与日期」弹出浮层（与分析页完全解耦） */
function openLineupScopePop(anchor,lu){
  const p=openPop(anchor,'wide');
  const apply=(keepOpen)=>{
    saveLineups();
    renderLineupTab();
    if(keepOpen) placePop(p,$('#luScopeBtn')||anchor);
  };
  const draw=()=>{
    p.innerHTML='';
    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'市场与日期（本对阵独立）'),
      h('span',{class:'lu-exp-meta'},'不改动分析页')));

    const body=h('div',{class:'pop-b lu-sp-body'});
    const effMkt=luEffectiveMarket(lu);
    const effPer=luEffectivePeriod(lu);
    const [lo,hi]=resolvePeriod(effPer);
    const L=lastIdx();

    // 市场选择
    const C=mktCol();
    if(C&&C.labels.length>1){
      const mks=[['ALL','全部市场'],...C.labels.slice().sort(natCmp).map(l=>[l,l])];
      body.append(h('div',{class:'lu-sp-grp'},
        h('span',{class:'lu-sp-lab'},'市场'),
        h('div',{class:'lu-pp-chips'},...mks.map(([v,l])=>h('button',{
          type:'button',
          class:'chipb'+(effMkt===v?' on':''),
          onclick:()=>{ lu.market=v; apply(true); draw(); },
        },l)))));
    }

    // 日期快捷预设 + 精确起止月份
    const presets=[['all','全部'],['mat','近12月'],['ytd','今年'],['lastyear','去年全年'],['l3m','近3月'],['lm','最近1月']];
    const fromSel=h('select',{class:'inp sm',title:'起始月份'});
    const toSel=h('select',{class:'inp sm',title:'结束月份'});
    for(let i=0;i<=L;i++){
      const ym=ymOfA(DS.baseA+i), lb=ymText(ym);
      fromSel.append(h('option',{value:String(ym),selected:i===lo},lb));
      toSel.append(h('option',{value:String(ym),selected:i===hi},lb));
    }
    const applyCustomYM=()=>{
      let a=+fromSel.value, b=+toSel.value;
      if(a>b){ const t=a; a=b; b=t; }
      lu.period={k:'custom',from:a,to:b};
      apply(true); draw();
    };
    fromSel.onchange=applyCustomYM;
    toSel.onchange=applyCustomYM;

    body.append(h('div',{class:'lu-sp-grp'},
      h('span',{class:'lu-sp-lab'},`日期区间（${hi-lo+1} 个月）`),
      h('div',{class:'lu-pp-chips'},...presets.map(([k,l])=>h('button',{
        type:'button',
        class:'chipb'+(effPer&&effPer.k===k?' on':''),
        onclick:()=>{ lu.period={k}; apply(true); draw(); },
      },l))),
      h('div',{class:'lu-sp-range'},fromSel,h('span',null,'至'),toSel)));

    const foot=h('div',{class:'pop-f lu-pp-foot'},
      h('span',{class:'lu-sp-status'},'与分析页完全独立，切换页面互不影响'),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'link',onclick:()=>{
        closePop();
        const fb=$('#luFilterBtn'); if(fb) openLineupFilterPop(fb,lu);
      }},'筛选细分类别 →'));
    p.append(body,foot);
    placePop(p,anchor);
  };
  draw();
}

/* ---------- 定向对阵配置浮层：轴上直选具体参战对象 + 每格 Top 1–4 + 双口径分母 ---------- */
function openLineupAxisPickPop(anchor,lu,role){
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const axisId=role==='subCol'?subA:(role==='row'?rowA:colA);
  if(!axisId) return;
  const axisLbl=AnyDLineup.axisLabelOf(axisId);
  const roleLbl=role==='subCol'?'列2':(role==='row'?'纵轴':(subA?'列1':'横轴'));
  const cands=withLineupScope(lu,cfg=>{
    const mr=modelRank(cfg,[]);
    if(!mr||!mr.rows.length) return [];
    return AnyDLineup.listAxisValues(mr.rows,axisId,{
      priceConfig:luPriceSpec(lu),
      rulesetBands:RULESET&&RULESET.priceBands,
      focusValue:luEffectiveFocus(lu),
    });
  })||[];

  const p=openPop(anchor,'wide lu-ap-pop');
  const draftSet=new Set(luAxisPicksFor(lu,axisId));
  let draftPer=luSeedRule(lu).perCell;
  let draftRank=luSeedRule(lu).rankBy;
  let draftDenom=luPickDenomMode(lu);
  let qStr='';
  let showAll=false;

  const commit=(fillOnly)=>{
    const picks=[...draftSet];
    const desc=picks.length?`定向对阵 ${axisLbl}（${picks.length} 项 · Top ${draftPer}）`:`重置 ${axisLbl} 为不限（Top ${draftPer}）`;
    luPushUndo(desc);
    lu.axisPicks=normAxisPicks(lu.axisPicks);
    if(picks.length) lu.axisPicks[axisId]=picks;
    else delete lu.axisPicks[axisId];
    lu.seedRule=normSeedRule({perCell:draftPer, rankBy:draftRank});
    lu.pickDenomMode=draftDenom;
    closePop();
    luAutoSeed(draftPer,draftRank,{fillOnly:!!fillOnly, skipUndo:true});
  };

  const pickTopK=k=>{
    draftSet.clear();
    const sorted=axisId==='price'
      ? cands.slice().sort((a,b)=>(b.totalU||0)-(a.totalU||0))
      : cands;
    sorted.slice(0,k).forEach(c=>draftSet.add(c.key));
    draw();
  };

  const draw=()=>{
    p.innerHTML='';
    const merged=[...cands];
    draftSet.forEach(k=>{ if(!merged.some(c=>c.key===k||c.label===k)) merged.unshift({key:k,label:k,totalU:0,count:0}); });
    const qLow=qStr.trim().toLowerCase();
    const shown=qLow
      ? merged.filter(c=>`${c.label} ${c.key} ${c.superGroup||''}`.toLowerCase().includes(qLow))
      : (showAll?merged:merged.slice(0,48));

    p.append(h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,`定向对阵 · ${roleLbl}（${axisLbl}）`),
      h('span',{class:'lu-exp-meta'},draftSet.size?`已选 ${draftSet.size} 项`:`不限（共 ${merged.length} 项）`)));

    const quickRow=h('div',{class:'lu-ap-quick'},
      h('button',{type:'button',class:'chipb'+(!draftSet.size?' on':''),onclick:()=>{ draftSet.clear(); draw(); }},'不限'),
      merged.length>=3?h('button',{type:'button',class:'chipb',onclick:()=>pickTopK(3)},'Top 3'):null,
      merged.length>=5?h('button',{type:'button',class:'chipb',onclick:()=>pickTopK(5)},'Top 5'):null,
      merged.length>5?h('button',{type:'button',class:'chipb'+(draftSet.size>=merged.length?' on':''),onclick:()=>{ draftSet.clear(); merged.forEach(c=>draftSet.add(c.key)); draw(); }},`全选 (${merged.length})`):null,
      merged.length>10?(()=>{
        const inp=h('input',{class:'inp sm lu-ap-search',value:qStr,placeholder:`搜索${axisLbl}…`});
        inp.oninput=()=>{ qStr=inp.value; draw(); setTimeout(()=>{ const el=$('.lu-ap-search',p); if(el) el.focus(); },0); };
        return inp;
      })():null);

    const chips=h('div',{class:'lu-ap-chips'},
      ...shown.map(c=>{
        const on=draftSet.has(c.key)||(axisId==='price'&&draftSet.has(c.label));
        const chipLbl=axisId==='fb_segg'&&c.superGroup?`${c.superGroup}·${c.label}`:c.label;
        return h('button',{
          type:'button',
          class:'chipb lu-ap-chip'+(on?' on':''),
          onclick:()=>{
            if(on){ draftSet.delete(c.key); draftSet.delete(c.label); }
            else draftSet.add(c.key);
            draw();
          },
        },chipLbl,c.totalU>0?h('em',{class:'lu-ap-chip-u'},AnyDLineup.formatUnitsShort(c.totalU)):null);
      }),
      !qLow&&!showAll&&merged.length>shown.length?h('button',{type:'button',class:'link',onclick:()=>{ showAll=true; draw(); }},`展开全部 ${merged.length} 项 →`):null);

    const perSeg=h('div',{class:'lu-seg lu-pp-seg'},
      ...[1,2,3,4].map(n=>h('button',{
        type:'button',class:'btn sm'+(draftPer===n?' on':''),
        onclick:()=>{ draftPer=n; draw(); },
      },`Top ${n}`)));
    const rankSeg=h('div',{class:'lu-seg lu-pp-seg'},
      ...[['both','量额综合'],['units','按销量'],['eur','按销售额']].map(([rk,lb])=>h('button',{
        type:'button',class:'btn sm'+(draftRank===rk?' on':''),
        onclick:()=>{ draftRank=rk; draw(); },
      },lb)));

    const denomChip=h('button',{
      type:'button',
      class:'lu-exp-chip'+(draftDenom==='picked'?' on':''),
      'aria-pressed':String(draftDenom==='picked'),
      onclick:()=>{ draftDenom=draftDenom==='picked'?'market':'picked'; draw(); },
    },h('i',{class:'lu-tog-st'}),'仅算所选合计为分母');

    const body=h('div',{class:'pop-b lu-ap-body'},
      h('div',{class:'lu-pp-sec'},
        h('div',{class:'lu-pp-sh'},`勾选要同台对阵的${axisLbl}`),
        quickRow,
        chips),
      h('div',{class:'lu-pp-sec lu-ap-rules'},
        h('div',{class:'lu-cp-row'},h('span',{class:'lu-cp-rl'},'每格头几名'),perSeg),
        h('div',{class:'lu-cp-row'},h('span',{class:'lu-cp-rl'},'排序依据'),rankSeg)),
      h('div',{class:'lu-pp-sec lu-ap-denom'},
        denomChip,
        h('span',{class:'lu-inline-pop-hint'},draftDenom==='picked'
          ?'当前：大盘占比与份额仅按所选对象合计 = 100% 重算'
          :'默认：保留当前范围真实大盘占比与我方真实份额，仅限定参战列/行')));

    const hasManual=luHasManualEdits(lu);
    const foot=h('div',{class:'pop-f lu-inline-pop-acts'},
      lu.items.length?h('button',{
        type:'button',class:'btn sm ghost',
        title:hasManual?'保留你手动合并的系列与改名，仅补齐新选对象或空缺格':'保留现有卡片，仅补齐空缺格',
        onclick:()=>commit(true),
      },'仅补齐空缺'):h('span',{class:'lu-inline-pop-hint'},'生成后支持 ⌘/Ctrl+Z 撤销'),
      h('span',{class:'sp'}),
      h('button',{type:'button',class:'btn sm primary',onclick:()=>commit(false)},'生成对阵'));

    p.append(body,foot);
    placePop(p,anchor);
  };
  draw();
}

/* ---------- 三维嵌套列对比浮层（4 组推荐三维预设 + 自定义二级子列） ---------- */
function openLineup3dPop(anchor,lu){
  const p=openPop(anchor,'wide lu-3d-pop');
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const availAxes=AnyDLineup.LINEUP_AXES.filter(a=>a.id!=='eec'||F('EEC'));
  const apply3d=(nextCol,nextSub,nextRow,label)=>{
    luPushUndo(label);
    lu.colAxis=nextCol; lu.axisMode=nextCol; lu.subColAxis=nextSub; lu.rowAxis=nextRow;
    closePop();
    luAfterDimensionChange(lu,`已切换三维：${AnyDLineup.axisLabelOf(nextCol)} × ${AnyDLineup.axisLabelOf(nextSub)} × ${AnyDLineup.axisLabelOf(nextRow)}`,{seedWhenEmpty:true});
  };
  p.innerHTML='';
  const presetCards=AnyDLineup.LINEUP_3D_PRESETS.map(pr=>{
    const on=colA===pr.colAxis&&subA===pr.subColAxis&&rowA===pr.rowAxis;
    return h('button',{
      type:'button',
      class:'lu-3d-preset'+(on?' on':''),
      onclick:()=>apply3d(pr.colAxis,pr.subColAxis,pr.rowAxis,`三维预设：${pr.label}`),
    },
      h('b',null,pr.label),
      h('span',null,pr.desc));
  });
  const subCands=availAxes.filter(a=>{
    if(a.id===colA||a.id===rowA) return false;
    if(a.id==='fb_segg'&&(colA==='fb'||colA==='segg')) return false;
    return true;
  });
  const customChips=subCands.map(a=>h('button',{
    type:'button',
    class:'chipb'+(subA===a.id?' on':''),
    onclick:()=>apply3d(colA,a.id,rowA,`叠加第3维：${a.label}`),
  },a.label));

  p.append(
    h('div',{class:'pop-h lu-pp-hd'},
      h('span',null,'三维对比 · 嵌套列维度'),
      h('span',{class:'lu-exp-meta'},'列1 × 列2 × 纵轴')),
    h('div',{class:'pop-b lu-3d-body'},
      h('div',{class:'lu-pp-sec'},
        h('div',{class:'lu-pp-sh'},'一键推荐三维视角'),
        h('div',{class:'lu-3d-presets'},...presetCards)),
      h('div',{class:'lu-pp-sec'},
        h('div',{class:'lu-pp-sh'},`在当前「${AnyDLineup.axisLabelOf(colA)}」下叠加二级子列`),
        h('div',{class:'lu-fp-chips'},...customChips))),
    h('div',{class:'pop-f lu-pp-foot'},
      h('span',{class:'lu-sp-status'},'自动选品默认 Top 4 主组 × 每组 Top 3 子列（筛选后全展开）'),
      h('span',{class:'sp'}),
      subA?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{
        luPushUndo('收起第3维');
        lu.subColAxis='';
        closePop();
        luAfterDimensionChange(lu,'已恢复二维对阵视图');
      }},'恢复二维'):null));
  placePop(p,anchor);
}

/* ---------- 活口径卡：实时带入当前对阵画板真实数字的指标计算口径面板 ---------- */
function buildLineupCaliberModel(lu,matrix,focusTarget){
  const m=matrix||{cols:[],rows:[],cards:[],superGroups:[],totalScopeU:0,totalScopeE:0,totalScopeModels:0};
  const isPicked=!!(m.pickDenomMode==='picked'&&m.hasAxisPicks);
  const denomLbl=isPicked?'仅所选合计（限选对象合计 = 100%）':'真实大盘（当前市场 + 日期 + 细分类筛选全范围 = 100%）';
  const shareTag=isPicked?'占选':'占盘';
  const scopeU=Number(m.totalScopeU)||0;
  const scopeE=Number(m.totalScopeE)||0;
  const scopeAsp=scopeU>0&&scopeE>0?(scopeE/scopeU):NaN;
  const fmtU=v=>`${nf0.format(Math.round(Number(v)||0))} 台`;
  const fmtP=v=>`${((Number(v)||0)*100).toFixed(1)}%`;
  const fmtE=v=>AnyDLineup.formatEurShort(Number(v)||0);

  let focus=null;
  if(focusTarget&&focusTarget.type==='col'){
    const col=(m.cols||[]).find(c=>c.key===focusTarget.colKey);
    if(col){
      const remainU=Math.max(0,Math.round((col.totalU||0)-(col.shownU||0)));
      const axisDesc=m.subColAxis?`${m.colAxisLabel} › ${m.subColAxisLabel}`:(m.colAxisLabel||'横轴');
      focus={
        kind:'col',
        badge:`当前选中列 · ${axisDesc}`,
        title:`「${col.label}」数字实时算式`,
        lines:[
          {name:'列总销量', val:fmtU(col.totalU), expr:`该列在当前统计范围内全部 ${col.modelCount||0} 款型号销量之和（含未摆上画板的型号）`},
          {name:`${shareTag}份额`, val:fmtP(col.shareU), expr:`${nf0.format(Math.round(col.totalU||0))} ÷ ${nf0.format(Math.round(scopeU))} 台${isPicked?'（所选合计）':'（当前范围总盘）'}`},
          {name:'展出覆盖率（进度条）', val:fmtP(col.coverageU), expr:`已摆 ${col.cards.length} 张卡合计 ${nf0.format(Math.round(col.shownU||0))} 台 ÷ 该列总销量 ${nf0.format(Math.round(col.totalU||0))} 台（非大盘份额，衡量当前卡片代表性）`},
          ...(Number.isFinite(col.totalE)&&col.totalE>0&&scopeE>0?[{name:`${shareTag}额份额`, val:fmtP(col.shareE), expr:`${fmtE(col.totalE)} ÷ ${fmtE(scopeE)}`}]:[]),
        ],
        note:remainU>0?`提示：该列尚有 ${nf0.format(remainU)} 台销量未选入卡片（多为长尾型号或未入选价位段），所以展出覆盖率小于 100%。`:'当前摆出的卡片已覆盖该列全部统计销量。',
      };
    }
  }else if(focusTarget&&focusTarget.type==='super'){
    const sg=(m.superGroups||[]).find(g=>(g.superKey||g.label)===focusTarget.superKey);
    if(sg){
      focus={
        kind:'super',
        badge:`三维一级主组 · ${m.colAxisLabel||'列1'}`,
        title:`「${sg.label||'其他'}」主组占比实时算式`,
        lines:[
          {name:`一级分组${shareTag}`, val:fmtP(sg.shareU), expr:`${nf0.format(Math.round(sg.totalU||0))} ÷ ${nf0.format(Math.round(scopeU))} 台（含该主组下全部二级子列）`},
          {name:'下辖展示子列', val:`${sg.span} 列`, expr:`横向跨 ${sg.span} 个「${m.subColAxisLabel||'列2'}」子列`},
        ],
        note:'三维一级主组头部的百分比为「主组大盘销量占比」，与下方单个子列的「展出覆盖率」含义不同。',
      };
    }
  }else if(focusTarget&&focusTarget.type==='row'){
    const row=(m.rows||[]).find(r=>r.rowKey===focusTarget.rowKey);
    if(row){
      const lines=[
        {name:`${m.rowAxisLabel||'行'}大盘销量与占比`, val:`${fmtU(row.bandMktU)}（${fmtP(row.bandShareU)}）`, expr:`${nf0.format(Math.round(row.bandMktU||0))} ÷ ${nf0.format(Math.round(scopeU))} 台`},
      ];
      if(scopeE>0&&row.bandMktE>0){
        lines.push({name:'档内销额与额占比', val:`${fmtE(row.bandMktE)}（${fmtP(row.bandShareE)}）`, expr:`${fmtE(row.bandMktE)} ÷ ${fmtE(scopeE)}`});
      }
      if(Number.isFinite(row.bandAsp)&&row.bandAsp>0){
        lines.push({name:'档内加权均价', val:`€${Math.round(row.bandAsp)}`, expr:`档内总销额 ${fmtE(row.bandMktE)} ÷ 档内总销量 ${fmtU(row.bandMktU)}`});
      }
      if(m.focusLabel&&row.bandFocusShareU!=null){
        lines.push({name:`${m.focusLabel} 该档量份额`, val:fmtP(row.bandFocusShareU), expr:`${m.focusLabel} 档内 ${nf0.format(Math.round(row.bandFocusU||0))} ÷ 档内总盘 ${nf0.format(Math.round(row.bandMktU||0))} 台`});
      }
      lines.push({name:'在售款数 / 行覆盖率', val:`${row.bandModels||0} 款 · 覆盖 ${fmtP(row.bandCovU)}`, expr:`本行已摆卡片合计 ${nf0.format(Math.round(row.bandShownU||0))} ÷ 档内总销量 ${nf0.format(Math.round(row.bandMktU||0))} 台`});
      if(Number.isFinite(row.bandYoyU)){
        lines.push({name:'档位销量同比', val:`${row.bandYoyU>=0?'+':''}${(row.bandYoyU*100).toFixed(1)}%`, expr:'(本期档内销量 ÷ 同期档内销量) - 1'});
      }
      focus={
        kind:'row',
        badge:`当前选中行 · ${m.rowAxisLabel||'价格档'}`,
        title:`「${row.band&&row.band.label||''}」行头指标实时算式`,
        lines,
        note:'点击左上角「价格档/行头 ⚙」可自由切换最多 4 项行头展示指标，Web / PNG / PPT 同步生效。',
      };
    }
  }

  const egCol=(m.cols&&m.cols[0])||null;
  const egSg=(m.superGroups&&m.superGroups[0])||null;
  const egRow=(m.rows||[]).find(r=>!r.isEmpty)||(m.rows&&m.rows[0])||null;
  const egCard=(m.cards||[]).slice().sort((a,b)=>(b.u||0)-(a.u||0))[0]||null;
  let egOpp=null;
  for(const r of (m.rows||[])){
    for(const cell of (r.cells||[])){
      if(!cell.cards.length&&cell.mktU>0){ egOpp={row:r.band.label, col:((m.cols||[]).find(c=>c.key===cell.colKey)||{}).label||'', u:cell.mktU}; break; }
    }
    if(egOpp) break;
  }

  const sections=[
    {
      id:'col',
      title:'① 列头与三维主组头指标',
      active:focus&&(focus.kind==='col'||focus.kind==='super'),
      rows:[
        {name:'列总销量（台）', formula:'当前统计范围（市场 + 日期 + 细分类筛选）内，归属该列的全部型号销量之和（含未摆卡片型号）', eg:egCol?`${egCol.label}：${fmtU(egCol.totalU)}（共 ${egCol.modelCount||0} 款）`:'—'},
        {name:`${shareTag}份额（占盘 / 占选）`, formula:`列总销量 ÷ 当前分母总销量（${isPicked?'仅算限选对象合计':'全范围真实大盘'}）`, eg:egCol?`${egCol.label}：${fmtP(egCol.shareU)} = ${nf0.format(Math.round(egCol.totalU||0))} ÷ ${nf0.format(Math.round(scopeU))}`:'—'},
        {name:'展出覆盖率 & 进度条', formula:'本列已摆出的所有产品卡销量之和 ÷ 该列总销量（衡量当前选品代表性，不是大盘份额）', eg:egCol?`${egCol.label}：${fmtP(egCol.coverageU)} = 已摆 ${egCol.cards.length} 张卡 ${nf0.format(Math.round(egCol.shownU||0))} ÷ ${nf0.format(Math.round(egCol.totalU||0))}`:'—'},
        {name:'三维一级主组占比（列1）', formula:'该一级主组在当前分母范围内的总销量 ÷ 当前分母总销量', eg:(m.subColAxis&&egSg)?`${egSg.label||'其他'}：${fmtP(egSg.shareU)} = ${nf0.format(Math.round(egSg.totalU||0))} ÷ ${nf0.format(Math.round(scopeU))}`:'开启「＋ 第3维」后显示'},
      ],
    },
    {
      id:'row',
      title:`② 左侧行头（${m.rowAxisLabel||'价格档'}）指标`,
      active:focus&&focus.kind==='row',
      rows:[
        {name:'大盘量/额占比', formula:'该行（档位）全部型号销量/销额 ÷ 当前分母总销量/总销额', eg:egRow?`${egRow.band.label}：量 ${fmtP(egRow.bandShareU)}（${fmtU(egRow.bandMktU)}）`:'—'},
        {name:'我方份额（关注对象）', formula:'关注品牌/集团在该行内的销量 ÷ 该行大盘总销量', eg:(egRow&&m.focusLabel&&egRow.bandFocusShareU!=null)?`${egRow.band.label} · ${m.focusLabel}：${fmtP(egRow.bandFocusShareU)}`:'在「筛选分类」设定关注对象后显示'},
        {name:'档内均价 / 在售款数', formula:'档内总销额 ÷ 档内总销量；统计当前范围内该行有销量的型号数量', eg:(egRow&&Number.isFinite(egRow.bandAsp))?`${egRow.band.label}：€${Math.round(egRow.bandAsp)} · ${egRow.bandModels||0} 款`:'—'},
        {name:'量/额同比与行覆盖率', formula:'同比 = (本期 ÷ 同期) - 1；行覆盖率 = 本行已摆卡片销量之和 ÷ 该行大盘销量', eg:egRow?`${egRow.band.label}：行覆盖 ${fmtP(egRow.bandCovU)}`:'—'},
        {name:'双色横向占比条', formula:'浅色外条 = 本行占比 ÷ 最大行占比（突出主力档）；深色内条 = 我方在该行的份额占比', eg:egRow?`相对最大行体量直观缩放`:'—'},
      ],
    },
    {
      id:'card',
      title:'③ 单张产品卡片指标',
      active:false,
      rows:[
        {name:'均价（ASP）', formula:'单型号取当期均价；多型号合并系列按加权均价 = Σ成员销额 ÷ Σ成员销量', eg:egCard?`${egCard.brand} ${egCard.displayName}：€${Math.round(egCard.asp||0)}${egCard.members.length>1?`（${egCard.members.length} 款加权）`:''}`:'—'},
        {name:'销量（Units）/ 销额（Sales）', formula:'单型号为当期销量/销额；合并系列为所有成员型号当期销量/销额之和', eg:egCard?`${egCard.displayName}：${fmtU(egCard.u)}${Number.isFinite(egCard.e)?' · '+fmtE(egCard.e):''}`:'—'},
        {name:'量份额 / 额份额', formula:'型号（或合并系列）销量/销额 ÷ 当前独立市场+日期+细分类筛选全范围的总盘', eg:(egCard&&Number.isFinite(egCard.share))?`${egCard.displayName}：量份额 ${fmtP(egCard.share)}${Number.isFinite(egCard.eshare)?' · 额份额 '+fmtP(egCard.eshare):''}`:'—'},
        {name:'价格指数（PI）', formula:'代表型号均价 ÷ 当前统计范围市场均价 × 100（100 即市场均价线，>100 高于均价）', eg:(egCard&&Number.isFinite(egCard.pidx))?`${egCard.displayName}：PI ${Math.round(egCard.pidx)}${Number.isFinite(scopeAsp)?`（市场均价约 €${Math.round(scopeAsp)}）`:''}`:'—'},
        {name:'同比（YoY）/ 份额变动 / 新品', formula:'销量或销额同比 = (本期 ÷ 同期) - 1；份额变动单位为百分点（pp）；同期为 0 且本期 > 0 标为「新品」', eg:egCard?(egCard.isNew?`${egCard.displayName}：新品`:(Number.isFinite(egCard.gr)?`${egCard.displayName}：量同比 ${egCard.gr>=0?'+':''}${(egCard.gr*100).toFixed(1)}%`:'无同期基数时留空')):'—'},
      ],
    },
    {
      id:'badge',
      title:'④ 冠军徽章与机会带',
      active:false,
      rows:[
        {name:'量额双首 / 销量第1 / 销额第1', formula:'仅在「当前这一列已摆出的卡片」内部比较销量与销额第一名（非全市场排名）', eg:egCard&&egCard.badge?`${egCard.displayName}：${egCard.badge}`:'按各列内已展卡片自动标注'},
        {name:'机会带（空格内大盘提示）', formula:'该交叉格在当前统计范围内存在真实市场销量，但当前阵容在该格尚未摆放任何卡片', eg:egOpp?`例如「${egOpp.col} × ${egOpp.row}」：大盘 ${AnyDLineup.formatUnitsShort(egOpp.u)} 台`:'当前未出现空白机会带'},
      ],
    },
  ];

  const scopeSummary=[
    {k:'统计范围', v:`${luMarketText(lu)} · ${luPeriodText(lu)}`, sub:luScopeText(lu)},
    {k:'份额分母口径', v:isPicked?'仅所选合计':'真实大盘', sub:denomLbl},
    {k:'分母总盘体量', v:`${fmtU(scopeU)}${scopeE>0?' / '+fmtE(scopeE):''}`, sub:`共 ${nf0.format(m.totalScopeModels||0)} 款${Number.isFinite(scopeAsp)?` · 范围均价 €${Math.round(scopeAsp)}`:''}`},
    {k:'当前画板展出', v:`${(m.cols||[]).length} 列 · ${m.seriesCount||0} 张卡`, sub:`合计包含 ${m.memberCount||0} 款型号`},
  ];

  return {scopeSummary, focus, sections, denomLbl, shareTag};
}

function buildLineupCaliberText(lu,matrix,focusTarget){
  const cal=buildLineupCaliberModel(lu,matrix,focusTarget);
  const out=[
    `【AnyD 产品对阵 · 数字计算口径说明】`,
    `阵容：${lu.title.trim()||lu.name||luDefaultTitle(lu)}`,
    ...cal.scopeSummary.map(x=>`- ${x.k}：${x.v}（${x.sub}）`),
  ];
  if(cal.focus){
    out.push('', `【当前聚焦】${cal.focus.title}`);
    cal.focus.lines.forEach(l=>out.push(`- ${l.name}：${l.val}  |  ${l.expr}`));
    if(cal.focus.note) out.push(`  注：${cal.focus.note}`);
  }
  cal.sections.forEach(sec=>{
    out.push('', sec.title);
    sec.rows.forEach(r=>out.push(`- ${r.name}：${r.formula}（当前例：${r.eg}）`));
  });
  return out.join('\n');
}

function openLineupCaliberModal(lu,matrix,focusTarget){
  lu=lu||activeLineup();
  const box=$('#modalBody'), shell=$('#modal .modal-box');
  if(!box||!shell) return;
  disposeCharts(box);
  shell.classList.remove('xl','card-sheet');
  shell.classList.add('lu-cal-sheet');
  box.innerHTML='';

  const cal=buildLineupCaliberModel(lu,matrix,focusTarget);
  const copyText=()=>{
    const txt=buildLineupCaliberText(lu,matrix,focusTarget);
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(txt).then(()=>toast('已复制全部计算口径与当前真实算式')).catch(()=>toast('复制失败，请手动选中复制'));
    }else{
      toast('当前环境不支持自动剪贴板写入');
    }
  };

  box.append(
    h('div',{class:'lu-cal-hd'},
      h('div',{class:'lu-cal-ht'},
        h('h2',null,'对阵页面数字计算口径'),
        h('p',{class:'note'},`${luMarketText(lu)} · ${luPeriodText(lu)} · 所有指标均实时联动当前画板数据`)),
      h('div',{class:'lu-cal-hacts'},
        h('button',{type:'button',class:'btn sm',onclick:copyText},'📋 复制口径说明'),
        h('button',{type:'button',class:'btn sm primary',onclick:()=>closeModal()},'知道了'))),
    h('div',{class:'lu-cal-scope'},
      ...cal.scopeSummary.map(s=>h('div',{class:'lu-cal-sc-item'},
        h('span',{class:'lu-cal-sc-k'},s.k),
        h('b',{class:'lu-cal-sc-v'},s.v),
        h('small',{class:'lu-cal-sc-sub'},s.sub)))));

  if(cal.focus){
    box.append(h('section',{class:'lu-cal-focus'},
      h('div',{class:'lu-cal-fhd'},
        h('span',{class:'lu-cal-fbadge'},cal.focus.badge),
        h('h3',null,cal.focus.title)),
      h('div',{class:'lu-cal-flist'},
        ...cal.focus.lines.map(ln=>h('div',{class:'lu-cal-frow'},
          h('span',{class:'lu-cal-fn'},ln.name),
          h('b',{class:'lu-cal-fv'},ln.val),
          h('span',{class:'lu-cal-fe'},ln.expr)))),
      cal.focus.note?h('div',{class:'lu-cal-fnote'},cal.focus.note):null));
  }

  cal.sections.forEach(sec=>{
    const tbl=h('table',{class:'lu-cal-tbl'},
      h('thead',null,h('tr',null,h('th',null,'显示指标'),h('th',null,'计算口径与公式'),h('th',null,'当前画板真实示例'))),
      h('tbody',null,...sec.rows.map(r=>h('tr',null,
        h('td',{class:'lu-cal-td-n'},r.name),
        h('td',{class:'lu-cal-td-f'},r.formula),
        h('td',{class:'lu-cal-td-e'},r.eg)))));
    box.append(h('section',{class:'lu-cal-sec'+(sec.active?' active':'')},
      h('h3',null,sec.title),
      h('div',{class:'lu-cal-tbl-wrap'},tbl)));
  });

  MODAL_ON_CLOSE=()=>{
    const s=$('#modal .modal-box');
    if(s) s.classList.remove('lu-cal-sheet');
  };
  $('#modal').hidden=false;
}

/* ---------- 主入口：渲染「对阵」工作区 ---------- */
function renderLineupTab(){
  const root=$('#lineupView'); if(!root) return;
  disposeLineupPkChart();
  disposeLineupMatrixObservers();
  if(!MODEL_PHOTOS_LOADED) loadModelPhotos().catch(()=>{});
  root.innerHTML='';
  if(!DS||!DS.cols||!DS.cols.MODEL){
    root.append(h('div',{class:'lu-empty compact'},h('h3',null,'当前数据缺少型号列')));
    return;
  }

  const lu=activeLineup();
  const {mr, matrix, hiddenCount, hiddenModels}=luBuildCurrentMatrix(lu);

  // 全屏演示悬浮条
  root.append(h('div',{class:'lu-pres-bar'},
    h('span',{class:'lu-pres-title'},lu.title.trim()||luDefaultTitle(lu)),
    h('span',{class:'sp'}),
    h('button',{class:'btn sm',onclick:()=>exportLineupPptx(lu,matrix,false)},'导出 PPT'),
    h('button',{class:'btn sm primary',onclick:()=>setLineupPresent(false)},'退出全屏')));

  // 主控制栏（精简两层：行1 阵容+范围+视图+演示导出；行2 按当前视图呈现矩阵或 PK 专属操作）
  const presetSel=h('select',{class:'inp sm lu-preset-sel',title:'切换阵容',onchange:e=>{ LINEUP_ACTIVE=e.target.value; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_LENS_OPEN=false; LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear(); LINEUP_STALE_BANNER=null; saveLineups(); renderLineupTab(); }});
  LINEUPS.forEach(x=>presetSel.append(h('option',{value:x.id,selected:x.id===lu.id},x.name)));

  const colOrdKey=luColOrderKey(lu);
  const hasCustomCols=!!(lu.colOrder&&lu.colOrder[colOrdKey]&&lu.colOrder[colOrdKey].length);
  const presetBtn=h('button',{id:'luPresetBtn',class:'btn sm icon-txt',title:'阵容管理',onclick:e=>{
    const anchor=e.currentTarget;
    menu(anchor,{title:lu.name},[
      {label:'＋ 新建阵容',fn:()=>setTimeout(()=>openLineupPromptPop(anchor,{
        title:'新建阵容', value:'新对阵阵容', placeholder:'输入新阵容名称', confirmLabel:'创建',
        onSubmit:n=>{
          luPushUndo('新建阵容');
          const nl=makeDefaultLineup(n);
          LINEUPS.push(nl); LINEUP_ACTIVE=nl.id;
          LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_LENS_OPEN=false; LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear();
          saveLineups(); renderLineupTab();
          luToastUndo(`已新建阵容「${nl.name}」`);
        },
      }),0)},
      {label:'重命名阵容',fn:()=>setTimeout(()=>openLineupPromptPop(anchor,{
        title:'重命名阵容', value:lu.name, placeholder:'输入阵容名称', confirmLabel:'保存',
        onSubmit:n=>{
          if(n===lu.name) return;
          luPushUndo('重命名阵容');
          lu.name=n; saveLineups(); renderLineupTab();
          luToastUndo(`已重命名为「${n}」`);
        },
      }),0)},
      {label:'复制阵容',fn:()=>{
        luPushUndo('复制阵容');
        const cp=clone(lu); cp.id='lu_'+uid(); cp.name=lu.name+'（副本）';
        LINEUPS.push(cp); LINEUP_ACTIVE=cp.id; LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear();
        saveLineups(); renderLineupTab();
        luToastUndo(`已复制为「${cp.name}」`);
      }},
      ...(hasCustomCols?[{label:'↺ 恢复默认列序',fn:()=>{ luPushUndo('恢复默认列序'); delete lu.colOrder[colOrdKey]; saveLineups(); renderLineupTab(); luToastUndo('已恢复默认列序'); }}]:[]),
      '-',
      {label:'删除阵容',danger:true,fn:()=>{
        luPushUndo(`删除阵容「${lu.name}」`);
        if(LINEUPS.length<=1){
          lu.items=[]; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear();
          saveLineups(); renderLineupTab();
          luToastUndo('已清空当前阵容');
          return;
        }
        const delName=lu.name;
        LINEUPS=LINEUPS.filter(x=>x.id!==lu.id); LINEUP_ACTIVE=LINEUPS[0].id;
        LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear();
        saveLineups(); renderLineupTab();
        luToastUndo(`已删除阵容「${delName}」`);
      }},
    ]);
  }},'⋯');

  // 自由横纵轴 + 渐进式第 3 维选择器（2D: 横 [＋第3维] ⇄ 纵；3D: 列1 › 列2 [×] ⇄ 纵）
  const availAxes=AnyDLineup.LINEUP_AXES.filter(a=>a.id!=='eec'||F('EEC'));
  const colA=luColAxis(lu), subA=luSubColAxis(lu), rowA=luRowAxis(lu);
  const colSel=h('select',{class:'inp sm lu-axis-sel',title:subA?'选择一级列分组维度（列1）':'选择横轴（列）分类维度',onchange:e=>{
    const v=e.target.value;
    if(v===colA) return;
    const lbl=AnyDLineup.axisLabelOf(v);
    luPushUndo(`切换${subA?'列1':'横轴'}为${lbl}`);
    if(v===rowA){ lu.rowAxis=colA; }
    else if(subA&&v===subA){ lu.subColAxis=colA; }
    lu.colAxis=v; lu.axisMode=v;
    luAfterDimensionChange(lu,`${subA?'列1':'横轴'}已切换为「${lbl}」`);
  }});
  const rowSel=h('select',{class:'inp sm lu-axis-sel',title:'选择纵轴（行）分类维度',onchange:e=>{
    const v=e.target.value;
    if(v===rowA) return;
    const lbl=AnyDLineup.axisLabelOf(v);
    luPushUndo(`切换纵轴为${lbl}`);
    if(v===colA){ lu.colAxis=rowA; lu.axisMode=rowA; }
    else if(subA&&v===subA){ lu.subColAxis=rowA; }
    lu.rowAxis=v;
    luAfterDimensionChange(lu,`纵轴已切换为「${lbl}」`);
  }});
  availAxes.forEach(a=>{
    colSel.append(h('option',{value:a.id,selected:a.id===colA},`${subA?'列1':'横'}：${a.label}`));
    rowSel.append(h('option',{value:a.id,selected:a.id===rowA},`纵：${a.label}`));
  });
  const colPicks=luAxisPicksFor(lu,colA), subPicks=subA?luAxisPicksFor(lu,subA):[], rowPicks=luAxisPicksFor(lu,rowA);
  const mkPickBtn=(id,role,picks,axLbl)=>h('button',{
    id, type:'button',
    class:'btn sm ghost lu-axis-pick'+(picks.length?' on':''),
    title:picks.length
      ?`已限定${axLbl}（${picks.join(' / ')}）· 点击修改对阵对象或每格 Top N`
      :`点选具体要对阵的${axLbl}及每格头几名`,
    onclick:e=>openLineupAxisPickPop(e.currentTarget,lu,role),
  },picks.length?`${picks.length}项`:'限选');
  const pickColBtn=mkPickBtn('luPickColBtn','col',colPicks,AnyDLineup.axisLabelOf(colA));
  const pickRowBtn=mkPickBtn('luPickRowBtn','row',rowPicks,AnyDLineup.axisLabelOf(rowA));
  let subNodes;
  if(subA){
    const subSel=h('select',{id:'luSubColSel',class:'inp sm lu-axis-sel',title:'选择二级子列维度（列2）',onchange:e=>{
      const v=e.target.value;
      if(v===subA) return;
      const lbl=AnyDLineup.axisLabelOf(v);
      luPushUndo(`切换列2为${lbl}`);
      if(v===colA){ lu.colAxis=subA; lu.axisMode=subA; }
      else if(v===rowA){ lu.rowAxis=subA; }
      lu.subColAxis=v;
      luAfterDimensionChange(lu,`列2已切换为「${lbl}」`);
    }});
    availAxes.forEach(a=>subSel.append(h('option',{value:a.id,selected:a.id===subA},`列2：${a.label}`)));
    const pickSubBtn=mkPickBtn('luPickSubBtn','subCol',subPicks,AnyDLineup.axisLabelOf(subA));
    const sepBtn=h('button',{type:'button',class:'lu-axis-sep',title:'切换推荐三维组合',onclick:e=>openLineup3dPop(e.currentTarget,lu)},'›');
    const clr3dBtn=h('button',{id:'lu3dClrBtn',type:'button',class:'btn sm ghost lu-3d-clr',title:'收起第3维，返回二维矩阵',onclick:()=>{
      luPushUndo('收起第3维');
      lu.subColAxis='';
      luAfterDimensionChange(lu,'已恢复二维对阵视图');
    }},'×');
    subNodes=[sepBtn,subSel,pickSubBtn,clr3dBtn];
  }else{
    subNodes=[h('button',{
      id:'lu3dAddBtn',type:'button',class:'btn sm ghost lu-3d-add',
      title:'叠加第 3 维嵌套子列，开启三维对比（列1 × 列2 × 纵轴）',
      onclick:e=>openLineup3dPop(e.currentTarget,lu),
    },'＋ 第3维')];
  }
  const swapAxisBtn=h('button',{
    type:'button',
    class:'btn sm ghost lu-axis-swap',
    title:subA?'一键互换列1与纵轴':'一键互换横轴与纵轴',
    onclick:()=>{
      luPushUndo('互换横纵轴');
      lu.colAxis=rowA; lu.axisMode=rowA; lu.rowAxis=colA;
      luAfterDimensionChange(lu,'横纵轴已互换');
    },
  },'⇄');
  const axisPair=h('div',{class:'lu-axis-pair'+(subA?' is-3d':''),role:'group','aria-label':subA?'三维对阵轴设置':'横纵轴分类'},colSel,pickColBtn,...subNodes,swapAxisBtn,rowSel,pickRowBtn);

  const hasPriceAxis=colA==='price'||subA==='price'||rowA==='price';
  const curPrefs=luCardPrefs();
  const pcSpec=luPriceSpec(lu);
  const priceShort=pcSpec.mode==='step'?`每€${LU_PRICE_NUMBER.format(pcSpec.step)}`:`${(matrix&&matrix.bands&&matrix.bands.length)||11}档`;
  const layoutBtn=h('button',{
    id:'luLayoutBtn',
    type:'button',
    class:'btn sm lu-layout-btn',
    title:'统一调整卡片字段与图示、行头指标及价格分档（Web / PNG / PPT 实时同步）',
    onclick:e=>openLineupLayoutPop(e.currentTarget,lu,mr,matrix,'card'),
  },hasPriceAxis?`样式与分档 · ${priceShort} ▾`:`样式与行头 · ${curPrefs.fields.length}项 ▾`);
  const pStats=luPhotoStats(matrix);
  const photoLibBtn=h('button',{
    id:'luPhotoLibBtn',
    type:'button',
    class:'btn sm lu-photo-btn'+(pStats.boardMatched?' has-photos':''),
    title:`管理全局型号实物图库（本画板已配 ${pStats.boardMatched}/${pStats.boardTotal}，本机共 ${pStats.totalLib} 款；支持全库按品牌补齐与连续贴图流水线）`,
    onclick:()=>openLineupPhotoModal(lu,matrix),
  },pStats.boardMatched?`📷 实物图 ${pStats.boardMatched}/${pStats.boardTotal}`:'📷 实物图');

  const hasItems=lu.items.length>0;
  const seedBtn=h('button',{id:'luPickModelsBtn',class:'btn sm',onclick:e=>menu(e.currentTarget,{title:hasItems?'选品与生成（可撤销）':'挑选型号或自动生成'},[
    {label:'🔍 手动挑选型号加入…',fn:openLineupPicker},
    '-',
    ...(hasItems?[
      {note:'补齐空缺格（保留现有已选与合并）'},
      {label:'✨ 补齐空缺格（每格 Top 1）',fn:()=>luAutoSeed(1,'both',{fillOnly:true})},
      {label:'✨ 补齐空缺格（每格 Top 2）',fn:()=>luAutoSeed(2,'both',{fillOnly:true})},
      '-',
      {note:'重新生成（替换整个阵容）'},
      {label:'替换：每格 Top 1（量额代表）',fn:()=>luAutoSeed(1,'both')},
      {label:'替换：每格 Top 2（主力 + 补充）',fn:()=>luAutoSeed(2,'both')},
      {label:'替换：每格 Top 3（完整梯队）',fn:()=>luAutoSeed(3,'both')},
      {label:'替换：每格 Top 4（深度覆盖）',fn:()=>luAutoSeed(4,'both')},
      {label:'替换：每格按销量 Top 2',fn:()=>luAutoSeed(2,'units')},
      {label:'替换：每格按销额 Top 2',fn:()=>luAutoSeed(2,'eur')},
      '-',
      {label:'清空阵容',danger:true,fn:()=>{ luPushUndo('清空阵容'); lu.items=[]; lu.extraCols={}; LINEUP_SEL.clear(); LINEUP_SPOTLIGHT=''; LINEUP_LENSES.clear(); LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear(); saveLineups(); renderLineupTab(); luToastUndo('已清空当前阵容'); }},
    ]:[
      {label:'✨ 自动初选：每格 Top 1（量额代表）',fn:()=>luAutoSeed(1,'both')},
      {label:'✨ 自动初选：每格 Top 2（主力 + 补充）',fn:()=>luAutoSeed(2,'both')},
      {label:'✨ 自动初选：每格 Top 3（完整梯队）',fn:()=>luAutoSeed(3,'both')},
      {label:'✨ 自动初选：每格按销量 Top 2',fn:()=>luAutoSeed(2,'units')},
      {label:'✨ 自动初选：每格按销额 Top 2',fn:()=>luAutoSeed(2,'eur')},
    ]),
  ])},'＋ 选品 ▾');

  const expBtn=h('button',{id:'luExportBtn',type:'button',class:'btn sm primary',disabled:!matrix.cards.length,title:'PPT 实时分页体检、16:9 预览、防乱版设置与一键导出 PPT / PNG / Excel',onclick:e=>openLineupExportPop(e.currentTarget,lu)},'导出 ▾');

  const viewSw=h('div',{class:'lu-seg'},
    h('button',{type:'button',class:'btn sm'+(LINEUP_VIEW==='matrix'?' on':''),onclick:()=>{ LINEUP_VIEW='matrix'; renderLineupTab(); }},'▦ 矩阵'),
    h('button',{type:'button',class:'btn sm'+(LINEUP_VIEW==='pk'?' on':''),onclick:()=>{ LINEUP_VIEW='pk'; renderLineupTab(); }},'⚖ 参数 PK'));

  const mktPerText=`${luMarketText(lu)} · ${luPeriodText(lu)}`;
  const scopeBtn=h('button',{
    id:'luScopeBtn', type:'button',
    class:'lu-scope-chip independent',
    title:'本对阵独立市场与日期（与分析页解耦，互不影响）',
    onclick:e=>openLineupScopePop(e.currentTarget,lu),
  },'📍 '+(mktPerText.slice(0,28)+(mktPerText.length>28?'…':''))+' ▾');

  const fCnt=luFilterCount(lu);
  const focVal=luEffectiveFocus(lu);
  const filterBtn=h('button',{
    id:'luFilterBtn', type:'button',
    class:'btn sm lu-filter-btn'+(fCnt||focVal?' on':''),
    title:'在本对阵内独立筛选自由/嵌入、大类、细分类、集团、品牌与关注对象',
    onclick:e=>openLineupFilterPop(e.currentTarget,lu),
  },fCnt?`筛选分类 (${fCnt}) ▾`:(focVal?`筛选 · 关注 ${focVal} ▾`:'筛选分类 ▾'));

  // 行 2：根据当前视图（矩阵 vs 参数 PK）自适应呈现上下文操作
  const subRow=LINEUP_VIEW==='pk'
    ? h('div',{class:'lu-row lu-row-sub'},
        h('button',{type:'button',class:'btn sm lu-pill-tog'+(LINEUP_PK_DIFF?' on':''),onclick:()=>{ LINEUP_PK_DIFF=!LINEUP_PK_DIFF; renderLineupTab(); }},'仅看差异'),
        LINEUP_SEL.size>=2?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ LINEUP_SEL.clear(); LINEUP_PK_ORDER=[]; LINEUP_PK_HIDDEN.clear(); renderLineupTab(); }},`已限定 ${LINEUP_SEL.size} 款 ×`):null,
        LINEUP_PK_HIDDEN.size?h('button',{type:'button',class:'btn sm ghost',onclick:()=>{ LINEUP_PK_HIDDEN.clear(); renderLineupTab(); }},`已移出 ${LINEUP_PK_HIDDEN.size} 列 · 恢复全部`):null,
        h('span',{class:'lu-pk-bar-info'},'拖拽列头可并排换位 · 点型号名看完整档案'),
        h('span',{class:'sp'}),
        h('button',{type:'button',class:'btn sm',onclick:openLineupPicker},'＋ 添加对比机'))
    : h('div',{class:'lu-row lu-row-sub'},
        axisPair,
        h('span',{class:'sp'}),
        layoutBtn,
        photoLibBtn,
        seedBtn);

  // 活跃分类筛选与定向对阵胶囊条（仅在设置了筛选/限选/关注时出现，零闲置占位）
  const activeChips=[];
  const curF=normLineupFilters(lu.filters);
  for(const [k,lbl] of LU_FILTER_KEYS){
    if(!curF[k].length) continue;
    activeChips.push(h('span',{class:'lu-fchip'},
      h('em',null,lbl),
      h('b',null,curF[k].slice(0,3).join(' / ')+(curF[k].length>3?` +${curF[k].length-3}`:'')),
      h('button',{type:'button',title:`清除${lbl}筛选`,onclick:()=>{
        luPushUndo(`清除${lbl}筛选`);
        lu.filters=normLineupFilters(lu.filters); lu.filters[k]=[];
        luAfterDimensionChange(lu,`已清除${lbl}筛选`);
      }},'×')));
  }
  const activePickAxes=[
    ['col',colA,colPicks,pickColBtn],
    ...(subA?[['subCol',subA,subPicks,null]]:[]),
    ['row',rowA,rowPicks,pickRowBtn],
  ].filter(([,,pks])=>pks.length>0);
  activePickAxes.forEach(([role,axId,pks,btnRef])=>{
    const axLbl=AnyDLineup.axisLabelOf(axId);
    activeChips.push(h('span',{class:'lu-fchip pick'},
      h('em',null,`对阵${axLbl}`),
      h('button',{type:'button',class:'lu-fchip-edit',title:`修改${axLbl}定向对象与 Top N`,onclick:e=>openLineupAxisPickPop(btnRef||e.currentTarget,lu,role)},
        pks.slice(0,3).join(' / ')+(pks.length>3?` +${pks.length-3}`:'')),
      h('button',{type:'button',title:`取消${axLbl}限选`,onclick:()=>{
        luPushUndo(`取消${axLbl}限选`);
        lu.axisPicks=normAxisPicks(lu.axisPicks);
        delete lu.axisPicks[axId];
        luAfterDimensionChange(lu,`已恢复${axLbl}不限`);
      }},'×')));
  });
  if(activePickAxes.length){
    const sr=luSeedRule(lu);
    activeChips.push(h('span',{class:'lu-fchip pick-rule'},
      h('em',null,'规则'),
      h('b',null,`每格 Top ${sr.perCell} · ${luRankByLabel(sr.rankBy)}`)));
    if(luPickDenomMode(lu)==='picked'){
      activeChips.push(h('span',{class:'lu-fchip pick-rule'},
        h('em',null,'分母'),
        h('b',null,'所选合计'),
        h('button',{type:'button',title:'恢复为真实大盘分母',onclick:()=>{
          luPushUndo('恢复真实大盘分母');
          lu.pickDenomMode='market';
          saveLineups(); renderLineupTab();
          luToastUndo('已恢复保留真实大盘分母');
        }},'×')));
    }
  }
  if(focVal){
    activeChips.push(h('span',{class:'lu-fchip focus'},
      h('em',null,'关注'),
      h('b',null,focVal),
      h('button',{type:'button',title:'恢复自动识别关注对象',onclick:()=>{
        luPushUndo('清除关注对象');
        lu.focus=''; saveLineups(); renderLineupTab();
        luToastUndo('已恢复自动识别关注对象');
      }},'×')));
  }
  const filterBar=activeChips.length?h('div',{class:'lu-fbar'},
    ...activeChips,
    h('button',{type:'button',class:'link lu-fbar-clr',onclick:()=>{
      luPushUndo('清空全部筛选与限选');
      lu.filters=normLineupFilters(null); lu.focus=''; lu.axisPicks={}; lu.pickDenomMode='market';
      luAfterDimensionChange(lu,'已清空对阵筛选与轴限选');
    }},'清空全部')):null;

  const scopeGroup=h('div',{class:'lu-scope-grp'},scopeBtn,filterBtn);
  const toolbar=h('div',{class:'lu-toolbar'},
    h('div',{class:'lu-row'},
      presetSel, presetBtn, scopeGroup, h('span',{class:'sp'}), viewSw,
      h('button',{class:'btn sm ghost',title:'全屏演示（Esc 退出）',disabled:!matrix.cards.length,onclick:()=>setLineupPresent(true)},uiIcEl('present',14),'演示'),
      expBtn),
    subRow,
    filterBar);

  const stage=h('div',{class:'lu-stage'});
  root.append(toolbar, stage);

  if(LINEUP_VIEW==='pk') renderLineupPK(stage,lu,mr,matrix);
  else renderLineupMatrix(stage,lu,mr,matrix,hiddenCount,hiddenModels);

  root.append(h('button',{
    id:'luCaliberFab',
    type:'button',
    class:'lu-cal-fab',
    title:'查看本对阵页面所有显示数字的计算口径与当前真实算式（也可直接点击列头或行头数字）',
    onclick:()=>openLineupCaliberModal(lu,matrix,null),
  },h('i',{class:'lu-cal-fab-ic','aria-hidden':'true'},'?'),h('span',null,'口径')));
  if(typeof applyContentZoom==='function') applyContentZoom('lineup',null,{skipSave:true,announce:false});
}

/* ============================== 智小能联动：对阵指令（buildLineup / listLineups / exportLineup） ============================== */
function luFindByName(q){
  const s=String(q||'').trim();
  if(!s) return activeLineup();
  const hit=LINEUPS.find(x=>x.id===s||x.name===s)||LINEUPS.find(x=>x.name.includes(s));
  if(!hit) throw new Error(`找不到对阵阵容「${s}」，现有：${LINEUPS.map(x=>x.name).join('、')||'无'}`);
  return hit;
}
ACTIONS.listLineups=()=>({
  lineups:LINEUPS.map(x=>({id:x.id,name:x.name,title:x.title,axisMode:luColAxis(x),colAxis:luColAxis(x),subColAxis:luSubColAxis(x),rowAxis:luRowAxis(x),market:luEffectiveMarket(x),ladder:x.ladder,seriesCount:x.items.length,updatedAt:x.updatedAt})),
  active:LINEUP_ACTIVE,
});
ACTIONS.buildLineup=async c=>{
  if(!DS||!DS.cols||!DS.cols.MODEL) throw new Error('当前数据缺少型号（MODEL）列，无法生成对阵图');
  c=c||{};
  // 1. 构建完全独立的对阵口径（绝不改动分析页 STATE / CUR_MKT）
  const nextFilters=normLineupFilters(c.filters);
  const mapScopeField=(fKey,vals)=>{
    const k=String(fKey||'').trim().toUpperCase();
    const list=[].concat(vals||[]).map(v=>String(v||'').trim()).filter(Boolean);
    if(!list.length) return;
    if(k==='FB'||k==='F/B'||k==='自由/嵌入') nextFilters.fb=[...new Set([...nextFilters.fb,...list])];
    else if(k==='SEGG'||k==='分类大类'||k==='大类') nextFilters.segg=[...new Set([...nextFilters.segg,...list])];
    else if(k==='SEG'||k==='分类'||k==='细分类') nextFilters.seg=[...new Set([...nextFilters.seg,...list])];
    else if(k==='GROUPF'||k==='GROUP'||k==='集团') nextFilters.group=[...new Set([...nextFilters.group,...list])];
    else if(k==='BRAND'||k==='品牌') nextFilters.brand=[...new Set([...nextFilters.brand,...list])];
  };
  if(Array.isArray(c.scope)) c.scope.forEach(f=>f&&mapScopeField(f.field||f.key,f.values));
  if(Array.isArray(c.fb)&&c.fb.length) mapScopeField('FB',c.fb);
  if(Array.isArray(c.segg)&&c.segg.length) mapScopeField('SEGG',c.segg);
  if(Array.isArray(c.seg)&&c.seg.length) mapScopeField('SEG',c.seg);
  if(Array.isArray(c.groups)&&c.groups.length) mapScopeField('GROUPF',c.groups);
  if(Array.isArray(c.brands)&&c.brands.length) mapScopeField('BRAND',c.brands);

  const nextMarket=(()=>{
    if(!c.market||c.market==='ALL'||c.market==='全部'||c.market==='全部市场') return 'ALL';
    const C=mktCol();
    if(C&&C.labels.includes(String(c.market))) return String(c.market);
    throw new Error(`找不到市场「${c.market}」，可选：${C?C.labels.join('、'):'无'}`);
  })();
  const nextPeriod=(()=>{
    if(!c.period) return (DS&&DS.span>=12)?{k:'lastyear'}:{k:'all'};
    if(typeof c.period==='string') return {k:c.period};
    if(c.period.preset) return {k:c.period.preset};
    if(c.period.from){ const a=parseYM(c.period.from), b=parseYM(c.period.to||c.period.from); if(a&&b) return {k:'custom',from:Math.min(a,b),to:Math.max(a,b)}; }
    if(c.period.k) return clone(c.period);
    return {k:'lastyear'};
  })();
  const nextFocus=typeof c.focus==='string'?c.focus.trim():(c.focus&&c.focus.value?String(c.focus.value).trim():'');

  // 2. 新建或覆盖同名阵容
  const validAxes=new Set(AnyDLineup.LINEUP_AXES.map(a=>a.id));
  const p3d=c.preset3d?AnyDLineup.LINEUP_3D_PRESETS.find(p=>p.id===c.preset3d):null;
  const wantCol=c.colAxis||c.axisMode||(p3d&&p3d.colAxis);
  const colAxis=validAxes.has(wantCol)?wantCol:(nextFilters.brand.length?'brand':nextFilters.group.length?'group':'fb_segg');
  let rowAxis=validAxes.has(c.rowAxis)?c.rowAxis:(p3d?p3d.rowAxis:'price');
  if(rowAxis===colAxis) rowAxis=colAxis==='price'?'group':'price';
  let subColAxis=validAxes.has(c.subColAxis)?c.subColAxis:(p3d?p3d.subColAxis:'');
  if(subColAxis===colAxis||subColAxis===rowAxis) subColAxis='';

  let priceCfg;
  if(Array.isArray(c.priceEdges)&&c.priceEdges.length) priceCfg={mode:'custom',edges:AnyDLineup.parsePriceEdges(c.priceEdges)};
  else if(c.priceStep!=null&&Number.isFinite(+c.priceStep)&&+c.priceStep>=10) priceCfg={mode:'step',step:+c.priceStep,min:c.priceMin??null,max:c.priceMax??null};
  else if(['standard','entry','ruleset'].includes(c.ladder)) priceCfg={mode:c.ladder};
  else priceCfg={mode:'step',step:100,min:null,max:null};

  const name=String(c.name||c.title||`${nextMarket==='ALL'?'全市场':nextMarket}产品对阵`).trim();
  let lu=LINEUPS.find(x=>x.name===name);
  if(!lu){ lu=makeDefaultLineup(name); LINEUPS.push(lu); }
  lu.title=String(c.title||name).trim();
  lu.market=nextMarket;
  lu.period=nextPeriod;
  lu.filters=nextFilters;
  lu.focus=nextFocus;
  lu.axisMode=colAxis;
  lu.colAxis=colAxis;
  lu.subColAxis=subColAxis;
  lu.rowAxis=rowAxis;
  const nextAxisPicks=normAxisPicks(c.axisPicks);
  if(Array.isArray(c.pickCols)&&c.pickCols.length) nextAxisPicks[colAxis]=[...new Set(c.pickCols.map(String).filter(Boolean))];
  if(subColAxis&&Array.isArray(c.pickSubCols)&&c.pickSubCols.length) nextAxisPicks[subColAxis]=[...new Set(c.pickSubCols.map(String).filter(Boolean))];
  if(Array.isArray(c.pickRows)&&c.pickRows.length) nextAxisPicks[rowAxis]=[...new Set(c.pickRows.map(String).filter(Boolean))];
  lu.axisPicks=nextAxisPicks;
  lu.pickDenomMode=c.pickDenomMode==='picked'?'picked':'market';
  const seedPer=Math.max(1,Math.min(4,Number(c.perCell)||1));
  const seedRank=['units','eur','both'].includes(c.rankBy)?c.rankBy:'both';
  lu.seedRule=normSeedRule({perCell:seedPer, rankBy:seedRank});
  if(c.bandInfo) lu.bandInfo=AnyDLineup.normBandInfo(c.bandInfo);
  lu.priceConfig=normPriceConfig(priceCfg);
  lu.ladder=lu.priceConfig.mode;
  lu.hideEmptyRows=c.hideEmptyRows!==false;
  lu.emptyRowsMode=['trim','hide','all'].includes(c.emptyRowsMode)?c.emptyRowsMode:(c.hideEmptyRows===false?'all':'trim');
  LINEUP_ACTIVE=lu.id;
  LINEUP_SEL.clear();
  LINEUP_PK_HIDDEN.clear();

  // 3. 选型：显式 series / models 或自动每格 Top K（严格在 lu 独立作用域内计算）
  const mr=withLineupScope(lu,cfg=>modelRank(cfg,[]));
  if(!mr||!mr.rows.length) throw new Error(`当前筛选范围（${luScopeText(lu)}）内没有符合条件的型号`);
  if(Array.isArray(c.series)&&c.series.length){
    lu.items=c.series.filter(s=>s&&Array.isArray(s.members)&&s.members.length).map(s=>({id:'it_'+uid(),members:s.members.map(String),name:String(s.name||'')}));
  }else if(Array.isArray(c.models)&&c.models.length){
    lu.items=[...new Set(c.models.map(String))].map(m=>({id:'it_'+uid(),members:[m],name:''}));
  }else{
    const picked=AnyDLineup.autoPickTopPerCell(mr.rows,{
      axisMode:colAxis, colAxis, subColAxis, rowAxis, ladder:lu.ladder, priceConfig:lu.priceConfig, rulesetBands:RULESET&&RULESET.priceBands,
      pickColKeys:luAxisPicksFor(lu,colAxis), pickSubKeys:subColAxis?luAxisPicksFor(lu,subColAxis):[], pickRowKeys:luAxisPicksFor(lu,rowAxis),
      hasSuperFilter:luAxisFiltered(lu,colAxis), hasSubFilter:subColAxis?luAxisFiltered(lu,subColAxis):false,
      perCell:seedPer,
      rankBy:seedRank,
      focusValue:nextFocus,
    });
    lu.items=picked.map(p=>({id:'it_'+uid(),members:p.members,name:''}));
  }
  saveLineups();

  const {matrix}=luBuildCurrentMatrix(lu);
  const baseOverride=c.cardPrefs||c.cardPreset?AnyDLineup.normCardPrefs(c.cardPrefs||c.cardPreset):null;
  const overridePrefs=(c.fitMode&&['canvas','single','multi'].includes(c.fitMode))
    ?AnyDLineup.normCardPrefs(Object.assign({},baseOverride||luCardPrefs(),{pptFitMode:c.fitMode}))
    :baseOverride;
  const overrideEm=['trim','hide','all'].includes(c.emptyRowsMode)?c.emptyRowsMode:luEmptyRowsMode(lu);
  const pptPlan=window.AnyDPPT&&AnyDPPT.planLineupSlides?AnyDPPT.planLineupSlides(matrix,{
    title:lu.title,cardPrefs:overridePrefs||luCardPrefs(),emptyRowsMode:overrideEm,bandInfo:luBandInfo(lu),
    fitMode:c.fitMode,maxColsPerSlide:c.maxColsPerSlide,
  }):null;
  const files=[];
  const formats=Array.isArray(c.formats)?c.formats:(c.export===true?['pptx']:[]);
  if(formats.includes('pptx')){ const p=await exportLineupPptx(lu,matrix,!!c.includePk,overridePrefs,overrideEm); if(p) files.push(p); }
  if(formats.includes('png')){ const p=await exportLineupPng(lu,matrix,false); if(p) files.push(p); }
  if(formats.includes('xlsx')){ const p=await exportLineupExcel(lu,matrix); if(p) files.push(p); }
  if(c.show!==false) setTab('lineup'); else if(!$('#lineupView')?.hidden) renderLineupTab();
  bridgeSyncInfo();
  return {
    lineupId:lu.id, name:lu.name, title:lu.title, axisMode:colAxis, colAxis, subColAxis, rowAxis,
    axisPicks:lu.axisPicks, seedRule:lu.seedRule, pickDenomMode:lu.pickDenomMode,
    bandInfo:luBandInfo(lu), ladder:lu.ladder, emptyRowsMode:overrideEm,
    scope:luScopeText(lu), cols:matrix.cols.map(col=>({label:col.label,superGroup:col.superGroup,totalU:Math.round(col.totalU),coveragePct:+(col.coverageU*100).toFixed(1),series:col.cards.length})),
    seriesCount:matrix.seriesCount, memberCount:matrix.memberCount,
    pptPlan:pptPlan?{totalPages:pptPlan.totalPages,fitMode:pptPlan.fitMode,density:pptPlan.density,slideWIn:pptPlan.slideWIn,slideHIn:pptPlan.slideHIn,canvasScale:pptPlan.canvasScale,adaptedToSingle:pptPlan.adaptedToSingle,adaptiveNotes:pptPlan.adaptiveNotes,overflowCards:pptPlan.overflowCards,hiddenWfCards:pptPlan.hiddenWfCards}:null,
    topSeries:matrix.cards.slice().sort((a,b)=>(b.u||0)-(a.u||0)).slice(0,12).map(x=>({brand:x.brand,name:x.displayName,asp:Math.round(x.asp||0),units:Math.round(x.u||0),vol:x.vol,eec:x.eec,badge:x.badge})),
    files,
  };
};
ACTIONS.exportLineup=async c=>{
  const lu=luFindByName(c.name);
  const {matrix}=luBuildCurrentMatrix(lu);
  if(!matrix||!matrix.cards.length) throw new Error(`对阵阵容「${lu.name}」在当前筛选范围下没有数据可导出`);
  const overridePrefs=c.cardPrefs||c.cardPreset?AnyDLineup.normCardPrefs(c.cardPrefs||c.cardPreset):null;
  const overrideEm=['trim','hide','all'].includes(c.emptyRowsMode)?c.emptyRowsMode:null;
  const formats=Array.isArray(c.formats)&&c.formats.length?c.formats:['pptx'];
  const files=[];
  if(formats.includes('pptx')){ const p=await exportLineupPptx(lu,matrix,!!c.includePk,overridePrefs,overrideEm); if(p) files.push(p); }
  if(formats.includes('png')){ const p=await exportLineupPng(lu,matrix,false); if(p) files.push(p); }
  if(formats.includes('xlsx')){ const p=await exportLineupExcel(lu,matrix); if(p) files.push(p); }
  return {name:lu.name,title:lu.title||lu.name,seriesCount:matrix.seriesCount,files};
};
ACTIONS.listMissingPhotos=c=>{
  c=c||{};
  if(c.scope==='all'){
    const allData=luCollectAllModels({market:c.market||'ALL',period:c.period||null});
    const res=luFilterLibraryMissing(allData,{
      group:c.group||'ALL',
      brand:c.brand||'ALL',
      scopeMode:c.topPerBrand?'topPerBrand':'coverage',
      coverage:c.coverage!=null?c.coverage:0.8,
      topPerBrand:c.topPerBrand||20,
      need:c.need||'closed',
    });
    const stats=luPhotoStats(null);
    return {
      scope:'all',
      folder:LU_PHOTO_FOLDER,
      period:allData.periodLabel,
      libraryTotal:stats.totalLib,
      uniqueSets:stats.uniqueSets,
      aliasCount:stats.aliasCount,
      targetCount:res.targetCount,
      coveredCount:res.coveredCount,
      missingCount:res.items.length,
      groupStats:allData.groupStats.slice(0,20),
      brandStats:allData.brandStats.slice(0,40),
      missing:res.items,
    };
  }
  const lu=luFindByName(c.name);
  const {matrix}=luBuildCurrentMatrix(lu);
  const stats=luPhotoStats(matrix);
  const missing=luBuildMissingPhotosList(matrix);
  return {
    scope:'board',
    lineup:lu.name,
    folder:LU_PHOTO_FOLDER,
    boardTotal:stats.boardTotal,
    boardMatched:stats.boardMatched,
    libraryTotal:stats.totalLib,
    uniqueSets:stats.uniqueSets,
    aliasCount:stats.aliasCount,
    missingCount:missing.length,
    missing,
  };
};
ACTIONS.importLineupPhotos=async c=>{
  const res=await luSyncPhotosFromFolder({folder:(c&&c.folder)||LU_PHOTO_FOLDER, overwrite:!!(c&&c.overwrite), silent:true});
  if(!$('#lineupView')?.hidden) renderLineupTab();
  return Object.assign({folder:(c&&c.folder)||LU_PHOTO_FOLDER, libraryTotal:Object.keys(MODEL_PHOTOS).length}, res);
};
/* ===== END 08-lineup.js ===== */
