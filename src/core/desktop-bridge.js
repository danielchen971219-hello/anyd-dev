/* src/desktop-bridge.js */
/* AnyD Windows 桌面端桥接层：仅在 Electron 注入 __ANYD_DESKTOP_IPC__ 时生效，普通浏览器打开直接跳过。 */
(function(root){
'use strict';
const ipc=root.__ANYD_DESKTOP_IPC__;
if(!ipc)return;
const enc=new TextEncoder();
const CHUNK_SIZE=4*1024*1024;
const DOM_ERR_NAMES=new Set(['NotFoundError','AbortError','NotAllowedError','NoModificationAllowedError','TypeMismatchError','InvalidStateError','SecurityError']);

function makeError(err){
  const name=(err&&err.name)||'Error';
  const message=(err&&err.message)||'桌面文件操作失败';
  let e;
  if(DOM_ERR_NAMES.has(name)&&typeof DOMException==='function'){
    e=new DOMException(message,name);
  }else{
    e=new Error(message);
    e.name=name;
  }
  if(err&&err.code)try{e.code=err.code;}catch{}
  return e;
}

function unwrap(res){
  if(res&&res.ok)return res.data;
  throw makeError(res&&res.error);
}

async function toBytes(data){
  if(data==null)return new Uint8Array(0);
  if(typeof data==='string')return enc.encode(data);
  if(data instanceof Uint8Array)return data;
  if(ArrayBuffer.isView(data))return new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
  if(data instanceof ArrayBuffer)return new Uint8Array(data);
  if(typeof Blob!=='undefined'&&data instanceof Blob)return new Uint8Array(await data.arrayBuffer());
  if(typeof data==='object'&&data.type==='write')return toBytes(data.data);
  return enc.encode(String(data));
}

function toElectronFilters(types){
  if(!Array.isArray(types)||!types.length)return undefined;
  const out=[];
  for(const t of types){
    if(!t||!t.accept||typeof t.accept!=='object')continue;
    const exts=[];
    for(const list of Object.values(t.accept)){
      for(const raw of [].concat(list||[])){
        const clean=String(raw||'').replace(/^\./,'').trim();
        if(clean&&!exts.includes(clean))exts.push(clean);
      }
    }
    if(exts.length)out.push({name:t.description||'文件',extensions:exts});
  }
  return out.length?out:undefined;
}

class DesktopWritableStream{
  constructor(target){
    this._target=target;
    this._writeId=null;
    this._closed=false;
    this._aborted=false;
  }
  async _ensureOpen(){
    if(this._closed||this._aborted)throw makeError({name:'InvalidStateError',message:'写入流已关闭'});
    if(!this._writeId){
      const opened=unwrap(await ipc.writeOpen(this._target));
      this._writeId=opened.writeId;
    }
  }
  async write(chunk){
    await this._ensureOpen();
    const bytes=await toBytes(chunk);
    for(let off=0;off<bytes.byteLength;off+=CHUNK_SIZE){
      const end=Math.min(bytes.byteLength,off+CHUNK_SIZE);
      const slice=off===0&&end===bytes.byteLength?bytes:bytes.subarray(off,end);
      unwrap(await ipc.writeChunk(this._writeId,slice));
    }
  }
  async close(){
    if(this._closed)return;
    await this._ensureOpen();
    this._closed=true;
    unwrap(await ipc.writeCommit(this._writeId));
  }
  async abort(){
    if(this._closed||this._aborted)return;
    this._aborted=true;
    if(this._writeId){
      try{await ipc.writeAbort(this._writeId);}catch{}
    }
  }
}

class DesktopFileHandle{
  constructor(target,name){
    this.kind='file';
    this.name=String(name||'');
    this._target=target;
  }
  async getFile(){
    const data=unwrap(await ipc.readFile(this._target));
    const bytes=data.bytes instanceof Uint8Array?data.bytes:new Uint8Array(data.bytes||[]);
    const fname=data.name||this.name;
    const lastModified=Number.isFinite(data.lastModified)?data.lastModified:Date.now();
    if(typeof File==='function')return new File([bytes],fname,{lastModified});
    const dec=new TextDecoder();
    return {
      name:fname,
      size:bytes.byteLength,
      lastModified,
      async arrayBuffer(){return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);},
      async text(){return dec.decode(bytes);},
    };
  }
  async createWritable(){
    return new DesktopWritableStream(this._target);
  }
  async isSameEntry(other){
    if(!other||other.kind!=='file'||!other._target)return false;
    return !!unwrap(await ipc.isSameEntry(this._target,other._target));
  }
  async queryPermission(){
    return unwrap(await ipc.checkAccess(this._target));
  }
  async requestPermission(){
    return unwrap(await ipc.checkAccess(this._target));
  }
}

class DesktopDirHandle{
  constructor(rootId,rel,name){
    this.kind='directory';
    this._rootId=rootId;
    this._rel=Array.isArray(rel)?rel.slice():[];
    this.name=String(name||'');
  }
  get _target(){
    return {rootId:this._rootId,rel:this._rel};
  }
  async getDirectoryHandle(name,opts={}){
    const nextRel=[...this._rel,String(name)];
    const info=unwrap(await ipc.getDirectoryHandle(this._rootId,nextRel,!!opts.create));
    return new DesktopDirHandle(this._rootId,nextRel,info.name||name);
  }
  async getFileHandle(name,opts={}){
    const nextRel=[...this._rel,String(name)];
    const info=unwrap(await ipc.getFileHandle(this._rootId,nextRel,!!opts.create));
    return new DesktopFileHandle({rootId:this._rootId,rel:nextRel},info.name||name);
  }
  async *entries(){
    const list=unwrap(await ipc.listEntries(this._rootId,this._rel));
    for(const item of list){
      const nextRel=[...this._rel,item.name];
      const handle=item.kind==='directory'
        ?new DesktopDirHandle(this._rootId,nextRel,item.name)
        :new DesktopFileHandle({rootId:this._rootId,rel:nextRel},item.name);
      yield [item.name,handle];
    }
  }
  async removeEntry(name,opts={}){
    unwrap(await ipc.removeEntry(this._rootId,[...this._rel,String(name)],!!opts.recursive));
  }
  async isSameEntry(other){
    if(!other||other.kind!=='directory'||!other._rootId)return false;
    return !!unwrap(await ipc.isSameEntry(this._target,other._target));
  }
  async queryPermission(){
    return unwrap(await ipc.checkAccess(this._target));
  }
  async requestPermission(){
    return unwrap(await ipc.checkAccess(this._target));
  }
}

function startInPayload(startIn){
  if(startIn&&startIn.kind==='directory'&&startIn._rootId){
    return {rootId:startIn._rootId,rel:startIn._rel||[]};
  }
  return null;
}

root.showDirectoryPicker=async function showDirectoryPicker(opts={}){
  const res=unwrap(await ipc.pickDir({
    id:opts.id||'',
    startIn:startInPayload(opts.startIn),
  }));
  return new DesktopDirHandle(res.rootId,[],res.name);
};

root.showSaveFilePicker=async function showSaveFilePicker(opts={}){
  const res=unwrap(await ipc.pickSaveFile({
    id:opts.id||'',
    suggestedName:opts.suggestedName||'',
    filters:toElectronFilters(opts.types),
    startIn:startInPayload(opts.startIn),
  }));
  return new DesktopFileHandle({fileId:res.fileId},res.name);
};

root.__ANYD_DESKTOP__={
  isDesktop:true,
  platform:ipc.platform||'win32',
  async saveDirHandle(key,dir){
    if(!dir||!dir._rootId)return;
    unwrap(await ipc.saveDirKey(String(key),dir._rootId,dir._rel||[]));
  },
  async loadDirHandle(key){
    const res=unwrap(await ipc.loadDirKey(String(key)));
    if(!res||!res.rootId)return null;
    return new DesktopDirHandle(res.rootId,[],res.name);
  },
  async revealInExplorer(dir){
    if(!dir||!dir._rootId)return;
    unwrap(await ipc.revealDir(dir._rootId,dir._rel||[]));
  },
  async revealFile(dir,relPath){
    if(!dir||!dir._rootId||typeof ipc.revealFile!=='function')return false;
    const parts=Array.isArray(relPath)?relPath:String(relPath||'').split(/[\\/]+/).filter(Boolean);
    const full=[...(dir._rel||[]),...parts];
    unwrap(await ipc.revealFile(dir._rootId,full));
    return true;
  },
  async openFile(dir,relPath){
    if(!dir||!dir._rootId||typeof ipc.openFile!=='function')return false;
    const parts=Array.isArray(relPath)?relPath:String(relPath||'').split(/[\\/]+/).filter(Boolean);
    const full=[...(dir._rel||[]),...parts];
    unwrap(await ipc.openFile(dir._rootId,full));
    return true;
  },
  notifyWorkspace(dir){
    if(typeof ipc.setActiveWorkspace!=='function')return;
    const payload=dir&&dir._rootId?{rootId:dir._rootId,rel:dir._rel||[],name:dir.name}:null;
    Promise.resolve(ipc.setActiveWorkspace(payload)).catch(()=>{});
  },
  notifyTheme(theme){
    if(typeof ipc.setTheme!=='function')return;
    const t=theme==='dark'?'dark':theme==='light'?'light':'auto';
    Promise.resolve(ipc.setTheme(t)).catch(()=>{});
  },
  async getPendingWorkspace(){
    if(typeof ipc.getPendingWorkspace!=='function')return null;
    const res=unwrap(await ipc.getPendingWorkspace());
    if(!res||!res.rootId)return null;
    return new DesktopDirHandle(res.rootId,[],res.name);
  },
  onWakeup(fn){
    if(typeof ipc.onWakeup!=='function')return ()=>{};
    return ipc.onWakeup(fn);
  },
  async renderHtmlToPdf(html,opts={}){
    if(typeof ipc.renderHtmlToPdf!=='function')throw makeError({name:'NotSupportedError',message:'当前桌面端不支持静默 PDF 导出'});
    const data=unwrap(await ipc.renderHtmlToPdf(String(html||''),opts||{}));
    return data.bytes instanceof Uint8Array?data.bytes:new Uint8Array(data.bytes||[]);
  },
  async printPdf(){
    if(typeof ipc.printPdf!=='function')return null;
    return unwrap(await ipc.printPdf());
  },
  async eprelHasKey(){
    if(typeof ipc.eprelHasKey!=='function')return false;
    return Boolean(unwrap(await ipc.eprelHasKey()));
  },
  async eprelSaveKey(apiKey){
    if(typeof ipc.eprelSaveKey!=='function')throw makeError({name:'NotSupportedError',message:'当前版本不支持本机密钥保存'});
    return unwrap(await ipc.eprelSaveKey(String(apiKey||'')));
  },
  async eprelClearKey(){
    if(typeof ipc.eprelClearKey!=='function')return false;
    return unwrap(await ipc.eprelClearKey());
  },
  async eprelFetch(params){
    if(typeof ipc.eprelFetch!=='function')throw makeError({name:'NotSupportedError',message:'当前版本不支持桌面端 EPREL 直连'});
    return unwrap(await ipc.eprelFetch(params||{}));
  },
  async fetchSiteHtml(url,opts){
    if(typeof ipc.fetchSiteHtml!=='function')throw makeError({name:'NotSupportedError',message:'直接抓取外部站点需使用本地 AnyD 桌面版（浏览器版可使用「粘贴源码摘取」）'});
    return unwrap(await ipc.fetchSiteHtml(String(url||''),opts||{}));
  },
  async agentBrowserStatus(force){
    if(typeof ipc.agentBrowserStatus!=='function')return {available:false,version:'',binPath:'',installCmd:'npm install -g agent-browser && agent-browser install'};
    return unwrap(await ipc.agentBrowserStatus(Boolean(force)));
  },
  async agentBrowserFetch(url){
    if(typeof ipc.agentBrowserFetch!=='function')throw makeError({name:'NotSupportedError',message:'本地调用 agent-browser CLI 需使用 AnyD 桌面版（浏览器版可复制技能指令交由智小能执行）'});
    return unwrap(await ipc.agentBrowserFetch(String(url||'')));
  },
  notify(title,body){
    if(typeof ipc.notify!=='function')return;
    Promise.resolve(ipc.notify(String(title||''),String(body||''))).catch(()=>{});
  },
  wrapRoot(rootId,name){
    return new DesktopDirHandle(rootId,[],name);
  },
};
})(globalThis);
