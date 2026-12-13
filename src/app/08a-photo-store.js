/* ===== BEGIN 08a-photo-store.js ===== */
/* AnyD 应用模块 · 08a-photo-store.js — 对阵共享状态、本地图库挂载、自动裁白边与 IndexedDB 存储 */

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
let LINEUP_MX_RO=null, LINEUP_MX_RO_RAF=0, LINEUP_MX_SYNC_XBAR=null;
let LINEUP_STALE_BANNER=null;
const LINEUP_SEL=new Set();
function syncLineupXBar(){ if(typeof LINEUP_MX_SYNC_XBAR==='function') LINEUP_MX_SYNC_XBAR(); }
function disposeLineupMatrixObservers(){
  if(LINEUP_MX_RO_RAF&&typeof cancelAnimationFrame==='function'){ cancelAnimationFrame(LINEUP_MX_RO_RAF); LINEUP_MX_RO_RAF=0; }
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
let LU_PHOTO_TRIM_WHITE=true;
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
function luNormPhotoViewId(viewId){
  return String(viewId||'').trim().toLowerCase()==='open'?'open':'closed';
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
    {id:'closed',label:'关门图'},{id:'open',label:'开门图'},
  ];
}
function luPhotoViewLabel(viewId){
  return luNormPhotoViewId(viewId)==='open'?'开门图':'关门图';
}
function luSortPhotoViews(views){
  const order={closed:0, open:1};
  return (views||[]).slice().sort((a,b)=>(order[a.id]??9)-(order[b.id]??9));
}
function luNormPhotoEntry(entry){
  if(!entry||typeof entry!=='object'||entry.aliasOf) return null;
  const byId=new Map();
  if(Array.isArray(entry.views)){
    for(const v of entry.views){
      if(!v||(v.id!=='closed'&&v.id!=='open')) continue;
      byId.set(v.id,{
        id:v.id,
        label:luPhotoViewLabel(v.id),
        file:String(v.file||''),
        root:String(v.root||''),
        dataUrl:v.dataUrl?String(v.dataUrl):'',
        w:Number(v.w)||0,
        h:Number(v.h)||0,
        updatedAt:v.updatedAt||entry.updatedAt||'',
      });
    }
  }
  let views=luSortPhotoViews([...byId.values()]);
  if(!views.length&&entry.dataUrl){
    views=[{id:'closed', label:'关门图', file:'', root:'', dataUrl:'', w:Number(entry.w)||0, h:Number(entry.h)||0, updatedAt:entry.updatedAt||''}];
  }
  const coverId=views.some(v=>v.id==='closed')?'closed':((views[0]&&views[0].id)||'closed');
  return {
    model:String(entry.model||''),
    brand:String(entry.brand||''),
    dataUrl:entry.dataUrl||'',
    coverViewId:coverId,
    w:Number(entry.w)||0,
    h:Number(entry.h)||0,
    views,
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
  const vid=luNormPhotoViewId(viewId||(entry&&entry.coverViewId)||'closed');
  const vMeta=entry&&entry.views.find(v=>v.id===vid);
  // 关联本地图库或工作文件夹时按路径直读原文件，不往 IndexedDB 囤积高清 Blob 缓存
  if(vMeta&&vMeta.file){
    const useExt=vMeta.root==='photoDir';
    const fs=useExt?PHOTO_FS:(typeof WEB!=='undefined'&&WEB&&WEB.fs?WEB.fs:null);
    const relPath=useExt?vMeta.file:`${LU_PHOTO_FOLDER}/${vMeta.file}`;
    if(fs){
      try{
        const bytes=await fs.bytes(relPath);
        const ext=(vMeta.file.split('.').pop()||'jpg').toLowerCase();
        const mime=ext==='png'?'image/png':(ext==='webp'?'image/webp':'image/jpeg');
        return typeof Blob!=='undefined'?new Blob([bytes],{type:mime}):luBytesToDataUrl(bytes,ext==='png'?'png':(ext==='webp'?'webp':'jpg'));
      }catch{}
    }
  }
  if(vMeta&&vMeta.dataUrl) return vMeta.dataUrl;
  if(entry&&entry.dataUrl&&vid===entry.coverViewId) return entry.dataUrl;
  const ak=luPhotoAssetKey(key,vid);
  if(typeof indexedDB!=='undefined'&&typeof idb!=='undefined'){
    try{
      const stored=await idb.get(ak);
      if(stored) return stored;
    }catch{}
  }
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
  // 清理历史版本遗留的多视角（side / detail / view_*）与废弃高清 Blob 缓存
  let cleaned=false;
  for(const [k,raw] of Object.entries(MODEL_PHOTOS)){
    if(!raw||raw.aliasOf) continue;
    if(Array.isArray(raw.views)&&raw.views.some(v=>v&&v.id!=='closed'&&v.id!=='open')){
      for(const v of raw.views){
        if(v&&v.id&&v.id!=='closed'&&v.id!=='open') await luDelPhotoAsset(k,v.id);
      }
      MODEL_PHOTOS[k]=luNormPhotoEntry(raw);
      cleaned=true;
    }
  }
  if(cleaned) await saveModelPhotos();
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
  const dataUrl=photo&&(photo.dataUrl||photo.hiResDataUrl||'');
  if(!key||!photo||!dataUrl) return false;
  const vid=luNormPhotoViewId(viewId);
  const lbl=luPhotoViewLabel(vid);
  const now=new Date().toISOString();
  const prev=luNormPhotoEntry(MODEL_PHOTOS[key]);
  const views=prev?prev.views.slice():[];
  const idx=views.findIndex(v=>v.id===vid);
  // 覆盖同一型号同视角前先清内存 URL 缓存，并同步写入 MODEL_PHOTOS 确保读取立即可见
  luCacheDrop(luPhotoAssetKey(key,vid));
  const mExt=/^data:image\/(png|jpeg|jpg|webp);/i.exec(String(dataUrl));
  const extHint=mExt?(mExt[1].toLowerCase()==='png'?'png':(mExt[1].toLowerCase()==='webp'?'webp':'jpg')):'jpg';
  let diskFile=String(opt.file||'');
  const writeWs=!diskFile&&!opt.skipFs&&opt.sourceRoot!=='photoDir'&&typeof WEB!=='undefined'&&WEB&&WEB.fs;
  if(writeWs) diskFile=luPhotoDiskFilename(model,vid,extHint);
  const hasDiskLink=!!diskFile;
  const vRec={
    id:vid,
    label:lbl,
    file:diskFile,
    root:hasDiskLink?String(opt.sourceRoot||''):'',
    dataUrl:hasDiskLink?'':(vid==='open'?dataUrl:''),
    w:Number(photo.w)||0,
    h:Number(photo.h)||0,
    updatedAt:now,
  };
  if(idx>=0) views[idx]=vRec; else views.push(vRec);
  const sorted=luSortPhotoViews(views);
  const makeCover=vid==='closed'||!prev||!prev.dataUrl||prev.coverViewId===vid;
  if(makeCover&&vid==='open') vRec.dataUrl='';
  MODEL_PHOTOS[key]={
    model:String(model),
    brand:String(brand||(prev&&prev.brand)||''),
    dataUrl:makeCover?dataUrl:(prev.dataUrl||''),
    coverViewId:makeCover?vid:(prev.coverViewId||'closed'),
    w:makeCover?(Number(photo.w)||0):(prev.w||0),
    h:makeCover?(Number(photo.h)||0):(prev.h||0),
    views:sorted,
    source:opt.source||(prev&&prev.source)||'manual',
    updatedAt:now,
  };
  await luDelPhotoAsset(key,vid);
  if(!opt.skipSave) await saveModelPhotos();
  if(writeWs){
    const bin=luDataUrlToBytes(dataUrl);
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
  const trimWhite=opt.trimWhite!==undefined?!!opt.trimWhite:LU_PHOTO_TRIM_WHITE;
  const matched=[], unmatched=[];
  for(const f of files){
    const hit=AnyDLineup.matchPhotoFilename(f.name,cands);
    const compressed=await luCompressImageBlob(f,{maxSide:480,trimWhite});
    if(hit){
      const vid=luNormPhotoViewId(hit.viewId);
      const vLbl=luPhotoViewLabel(vid);
      await luSetModelPhotoView(hit.model,hit.brand,vid,vLbl,compressed,{skipSave:true,source:'batch',skipFs:!!opt.skipFs});
      matched.push({file:f.name, model:hit.model, brand:hit.brand, viewId:vid, viewLabel:vLbl, confidence:hit.confidence, dataUrl:compressed.dataUrl});
    }else{
      unmatched.push({file:f.name, dataUrl:compressed.dataUrl, w:compressed.w, h:compressed.h});
    }
  }
  if(matched.length) await saveModelPhotos();
  return {total:files.length, matched, unmatched};
}
async function batchImportModelPhotosByFilename(fileList){
  const lu=typeof activeLineup==='function'?activeLineup():null;
  const res=await withOperation('批量匹配产品实拍图',['按文件名匹配型号并压缩','保存至图库'],()=>luImportPhotoFiles(fileList,lu));
  if(!res||!res.total){ toast('未发现可导入的图片文件'); return res; }
  if(res.matched.length){
    if(typeof renderLineupTab==='function'&&$('#lineupView')&&!$('#lineupView').hidden) renderLineupTab();
    toast(`批量配图完成：成功匹配 ${res.matched.length}/${res.total} 张${res.unmatched.length?`（${res.unmatched.length} 张文件名未命中型号）`:''}`);
  }else{
    toast(`拖入 ${res.total} 张图片但文件名未命中在库型号（建议按型号名命名，如 KGN39VLDA.png）`);
  }
  return res;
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
  const trimWhite=opt.trimWhite!==undefined?!!opt.trimWhite:LU_PHOTO_TRIM_WHITE;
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
    const vid=luNormPhotoViewId(hit.viewId);
    if(!byModel.has(key)) byModel.set(key,{model:hit.model,brand:hit.brand,byView:new Map()});
    const grp=byModel.get(key);
    // 同一型号每个视角（closed / open）严格只保留 1 条链接，不叠加占缓存
    const prevIt=grp.byView.get(vid);
    if(!prevIt||name.localeCompare(prevIt.name)<0){
      grp.byView.set(vid,{name, viewId:vid, viewLabel:luPhotoViewLabel(vid)});
    }
  }
  for(const [key,grp] of byModel){
    const items=[...grp.byView.values()].sort((a,b)=>(a.viewId==='closed'?0:1)-(b.viewId==='closed'?0:1));
    const prevRaw=MODEL_PHOTOS[key];
    const prev=prevRaw&&!prevRaw.aliasOf?luNormPhotoEntry(prevRaw):null;
    const views=prev?prev.views.slice():[];
    const now=new Date().toISOString();
    let newViewMeta=false, coverPathChanged=false;
    for(const it of items){
      const exIdx=views.findIndex(v=>v.id===it.viewId);
      if(exIdx<0){
        views.push({id:it.viewId,label:it.viewLabel,file:it.name,root:sourceRoot,dataUrl:'',w:0,h:0,updatedAt:now});
        newViewMeta=true;
        if(it.viewId==='closed') coverPathChanged=true;
      }else{
        const ex=views[exIdx];
        if(ex.file!==it.name||String(ex.root||'')!==sourceRoot||ex.dataUrl){
          views[exIdx]={id:it.viewId,label:it.viewLabel,file:it.name,root:sourceRoot,dataUrl:'',w:0,h:0,updatedAt:now};
          newViewMeta=true;
          if(it.viewId==='closed') coverPathChanged=true;
        }
      }
      await luDelPhotoAsset(key,it.viewId);
    }
    const sortedViews=luSortPhotoViews(views);
    const coverVid=sortedViews.some(v=>v.id==='closed')?'closed':sortedViews[0].id;
    const coverItem=grp.byView.get(coverVid)||items[0];
    const needCoverRead=!prev||!prev.dataUrl||coverPathChanged||!!opt.overwrite;
    if(needCoverRead&&coverItem){
      try{
        const bytes=await fs.bytes(relPath(coverItem.name));
        const ext=(coverItem.name.split('.').pop()||'jpg').toLowerCase();
        const mime=ext==='png'?'image/png':(ext==='webp'?'image/webp':'image/jpeg');
        const rawUrl=luBytesToDataUrl(bytes,ext==='png'?'png':(ext==='webp'?'webp':'jpg'));
        let thumb={dataUrl:rawUrl,w:0,h:0};
        if(typeof Blob!=='undefined'&&typeof Image!=='undefined'){
          thumb=await luCompressImageBlob(new Blob([bytes],{type:mime}),{maxSide:480,trimWhite});
        }
        MODEL_PHOTOS[key]={
          model:grp.model,
          brand:grp.brand||(prev&&prev.brand)||'',
          dataUrl:thumb.dataUrl,
          coverViewId:coverItem.viewId,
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
      prev.coverViewId=coverVid;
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
/* ===== END 08a-photo-store.js ===== */
