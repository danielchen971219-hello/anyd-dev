#!/usr/bin/env python3
"""HTML / 桌面端双模联动辅助工具（5.1+）。
优先通过本机 127.0.0.1 令牌通道毫秒级唤醒与管理桌面端，云端/浏览器环境自动无感回落到 AnyD联动/ 文件队列。
ensure  检查并自动拉起本地桌面版或安全空闲切换到目标工作文件夹
submit  写指令（不写 createdAt）；本地桌面端自动唤醒并支持 --wait
wait    阻塞等待任务结束（直连模式 0.25s 轮询，文件模式 1.5s）
status  查单个任务；check 汇总桌面连接态、心跳与队列状态"""
import argparse,datetime,hashlib,json,os,pathlib,platform,subprocess,sys,tempfile,time,urllib.error,urllib.request
for _st in (sys.stdout,sys.stderr):
 if hasattr(_st,'reconfigure'):
  try:_st.reconfigure(encoding='utf-8',errors='replace')
  except Exception:pass

TERMINAL={'succeeded','failed','cancelled','expired','interrupted','stale'}
def stable(o):return json.dumps(o,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def key(s):return hashlib.sha256(s.encode()).hexdigest()
def parse_ver(v):
 parts=[]
 for seg in str(v or '0').split('.')[:3]:
  try:parts.append(int(''.join(ch for ch in seg if ch.isdigit()) or '0'))
  except Exception:parts.append(0)
 while len(parts)<3:parts.append(0)
 return tuple(parts)
def hb_supported(hb):
 if not isinstance(hb,dict) or hb.get('runtime')!='html':return False
 return hb.get('protocolMajor')==4 or parse_ver(hb.get('version'))>=(4,0,0)
def read(p):
 try:return json.loads(pathlib.Path(p).read_text(encoding='utf-8-sig'))
 except Exception:return None
def write(p,o):
 p.parent.mkdir(parents=True,exist_ok=True)
 fd,tmp=tempfile.mkstemp(prefix='.anyd-',suffix='.tmp',dir=p.parent)
 try:
  with os.fdopen(fd,'w',encoding='utf8') as f:json.dump(o,f,ensure_ascii=False,indent=1);f.flush();os.fsync(f.fileno())
  os.replace(tmp,p)
 finally:
  if os.path.exists(tmp):os.unlink(tmp)
def age(at):
 try:return round((datetime.datetime.now(datetime.timezone.utc)-datetime.datetime.fromisoformat(str(at).replace('Z','+00:00'))).total_seconds())
 except Exception:return None
def out(o):print(json.dumps(o,ensure_ascii=False,indent=1))

def runtime_file():
 env=os.environ.get('ANYD_DESKTOP_RUNTIME')
 return pathlib.Path(env).expanduser() if env else (pathlib.Path.home()/'.anyd'/'desktop-runtime.json')

def rpc_call(rt,method,endpoint,payload=None,timeout=3.0):
 if not rt or not rt.get('rpcUrl') or not rt.get('token'):return None
 url=str(rt['rpcUrl']).rstrip('/')+endpoint
 data=json.dumps(payload,ensure_ascii=False).encode('utf-8') if payload is not None else None
 headers={'Authorization':'Bearer '+str(rt['token'])}
 if data is not None:headers['Content-Type']='application/json'
 req=urllib.request.Request(url,data=data,headers=headers,method=method)
 opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
 try:
  with opener.open(req,timeout=timeout) as resp:
   raw=resp.read().decode('utf-8')
   return resp.status,json.loads(raw) if raw else {}
 except urllib.error.HTTPError as e:
  try:body=json.loads(e.read().decode('utf-8'))
  except Exception:body={'ok':False,'error':str(e)}
  return e.code,body
 except Exception:
  return None

def probe_desktop():
 rt=read(runtime_file())
 if not rt:return None,None
 res=rpc_call(rt,'GET','/health',timeout=1.5)
 if res and res[0]==200 and isinstance(res[1],dict) and res[1].get('ok'):
  return rt,res[1]
 return rt,None

def same_path(a,b):
 if not a or not b:return False
 try:
  pa=os.path.realpath(str(a));pb=os.path.realpath(str(b))
  return pa.lower()==pb.lower() if os.name=='nt' else pa==pb
 except Exception:return False

def find_desktop_executable(rt=None):
 cands=[]
 if rt:
  if rt.get('executablePath'):cands.append(pathlib.Path(rt['executablePath']))
  if rt.get('appPath') and platform.system()=='Darwin':
   cands.append(pathlib.Path(rt['appPath'])/'Contents'/'MacOS'/'AnyD')
 sysname=platform.system()
 if sysname=='Darwin':
  cands+=[
   pathlib.Path('/Applications/AnyD.app/Contents/MacOS/AnyD'),
   pathlib.Path.home()/'Applications'/'AnyD.app'/'Contents'/'MacOS'/'AnyD',
  ]
 elif sysname=='Windows':
  la=os.environ.get('LOCALAPPDATA')
  if la:cands.append(pathlib.Path(la)/'Programs'/'AnyD'/'AnyD.exe')
 for p in cands:
  try:
   if p.is_file() and os.access(str(p),os.X_OK):return str(p)
  except Exception:pass
 return None

def ensure_workspace(root,link,auto_launch=True,launch_timeout=25):
 hb=read(link/'anyd_heartbeat.json') or {}
 ha=age(hb.get('at'))
 rt,health=probe_desktop()
 if health and same_path(health.get('workspacePath'),root) and ha is not None and ha<=30:
  return {'ok':True,'mode':'rpc','rpc':rt,'health':health,'heartbeat':hb,'launched':False,'switched':False}
 if health:
  res=rpc_call(rt,'POST','/workspace/open',{'path':str(root)},timeout=15.0)
  if res is None:pass
  elif res[0]==409:
   raise RuntimeError(res[1].get('error') or '当前工作文件夹正忙或有未保存改动，暂不自动切换')
  elif res[0]==200 and res[1].get('ok'):
   t0=time.time()
   while time.time()-t0<15:
    hb=read(link/'anyd_heartbeat.json') or {}
    if hb_supported(hb) and (age(hb.get('at')) or 99)<=30:
     return {'ok':True,'mode':'rpc','rpc':rt,'health':health,'heartbeat':hb,'launched':False,'switched':bool(res[1].get('switched'))}
    time.sleep(0.25)
   return {'ok':True,'mode':'rpc','rpc':rt,'health':health,'heartbeat':read(link/'anyd_heartbeat.json') or {},'launched':False,'switched':bool(res[1].get('switched'))}
  else:
   raise RuntimeError((res[1] or {}).get('error') or '自动切换桌面工作文件夹失败')
 if hb_supported(hb) and ha is not None and ha<=30:
  return {'ok':True,'mode':'file','rpc':None,'health':None,'heartbeat':hb,'launched':False,'switched':False}
 if auto_launch:
  exe=find_desktop_executable(rt)
  if exe:
   kw={'stdin':subprocess.DEVNULL,'stdout':subprocess.DEVNULL,'stderr':subprocess.DEVNULL}
   if os.name=='nt':kw['creationflags']=getattr(subprocess,'DETACHED_PROCESS',0)|getattr(subprocess,'CREATE_NEW_PROCESS_GROUP',0)
   else:kw['start_new_session']=True
   subprocess.Popen([exe,'--workspace',str(root)],**kw)
   t0=time.time()
   while time.time()-t0<launch_timeout:
    rt2,h2=probe_desktop()
    hb=read(link/'anyd_heartbeat.json') or {}
    if hb_supported(hb) and (age(hb.get('at')) or 99)<=30:
     return {'ok':True,'mode':'rpc' if h2 else 'file','rpc':rt2 if h2 else None,'health':h2,'heartbeat':hb,'launched':True,'switched':False}
    time.sleep(0.4)
   raise RuntimeError(f'已启动本地 AnyD 桌面版，但 {launch_timeout} 秒内未就绪，请检查桌面窗口状态')
 return {'ok':False,'mode':'file','rpc':None,'health':None,'heartbeat':hb,'launched':False,'switched':False}

def wait(link,task,timeout,rpc=None):
 """精简结果出现 = 结束；被拒收 / 页面没响应也立即返回。直连桌面端 0.25s 轮询，文件模式 1.5s。"""
 k=key(task);brief=link/'results'/f'{k}.brief.json';full=link/'results'/f'{k}.json';journal=link/'html-tasks'/f'{k}.json'
 t0=time.time();interval=0.25 if rpc else 1.5
 while True:
  b=read(brief)
  if b is not None:b['done']=True;b['waitedSeconds']=round(time.time()-t0,2);return b
  j=read(journal)
  if j and j.get('status') in TERMINAL:
   r=read(full) or {};return {'done':True,'id':task,'status':j['status'],'message':j.get('message') or r.get('message'),'completed':j.get('completed'),'total':len(j.get('steps',[])),'full':str(full)}
  rej=[r for r in (read(link/'anyd_tasks.json') or {}).get('rejected',[]) if r.get('id')==task]
  if rej and not j:return {'done':True,'id':task,'status':'rejected','message':rej[0].get('error'),'file':rej[0].get('file')}
  hb=read(link/'anyd_heartbeat.json') or {};ha=age(hb.get('at'))
  if ha is None or ha>30:return {'done':False,'id':task,'status':'page-not-responding','message':'工作台心跳超过 30 秒没更新：页面可能被关闭、冻结或电脑休眠。请用户打开工作台页面后再 wait。'}
  if hb.get('status')=='error':return {'done':False,'id':task,'status':'save-error','message':f"工作台保存异常：{hb.get('error')}。请用户点「工作文件夹 → 重新保存」后再 wait。"}
  if time.time()-t0>=timeout:
   return {'done':False,'id':task,'status':(j or {}).get('status','waiting-in-queue'),'completed':(j or {}).get('completed',0),'total':len((j or {}).get('steps',[])) or None,
    'progress':(j or {}).get('progress'),'etaSeconds':hb.get('etaSeconds') if hb.get('taskId')==task else None,'waitedSeconds':round(time.time()-t0),'next':'任务还在执行：不要回复用户，直接再运行一次 wait'}
  time.sleep(interval)

def main():
 a=argparse.ArgumentParser();a.add_argument('action',choices=['ensure','submit','wait','status','check']);a.add_argument('--workspace',required=True);a.add_argument('--command');a.add_argument('--task')
 a.add_argument('--wait',action='store_true',help='submit 后直接等待结束');a.add_argument('--timeout',type=int,default=90,help='wait 单次最长秒数（10–600）')
 a.add_argument('--no-launch',action='store_true',help='不自动拉起桌面端');args=a.parse_args()
 root=pathlib.Path(args.workspace).expanduser().resolve()
 if not root.is_dir():raise ValueError('工作空间目录不存在或当前环境无法访问')
 link=root/'AnyD联动';cmds=link/'html-commands';timeout=max(10,min(600,args.timeout))
 if args.action=='ensure':
  ens=ensure_workspace(root,link,auto_launch=not args.no_launch)
  out({'ok':ens['ok'],'transport':ens['mode'],'launched':ens['launched'],'switched':ens['switched'],'workspace':str(root),'heartbeatAgeSeconds':age((ens['heartbeat'] or {}).get('at')),'version':(ens['heartbeat'] or {}).get('version'),'client':(ens['heartbeat'] or {}).get('client')})
  if not ens['ok']:raise SystemExit(1)
  return
 if args.action=='wait':
  if not args.task:raise ValueError('wait 需要 --task')
  rt,h=probe_desktop()
  out(wait(link,args.task,timeout,rpc=rt if h else None));return
 if args.action=='check':
  rt,h=probe_desktop()
  hb=read(link/'anyd_heartbeat.json') or {};tasks=read(link/'anyd_tasks.json') or {}
  o={'transport':'rpc' if (h and same_path(h.get('workspacePath'),root)) else 'file',
   'desktop':{'running':bool(h),'pid':h.get('pid') if h else None,'version':h.get('version') if h else None,'workspacePath':h.get('workspacePath') if h else None,'rpcReachable':bool(h),'executableDetected':bool(find_desktop_executable(rt))},
   'heartbeat':{k:hb.get(k) for k in ['version','protocolMajor','desktop','client','platform','rulePolicy','status','error','at','lastScanAt','queued','etaSeconds','rejected','lastRejected','visibility','note','taskId','completed','total']},
   'heartbeatAgeSeconds':age(hb.get('at')),'scanAgeSeconds':age(hb.get('lastScanAt')),
   'waitingFiles':sorted(p.name for p in cmds.glob('*.json')) if cmds.is_dir() else [],
   'recentTasks':[{k:t.get(k) for k in ['id','status','completed','total','message','note','brief']} for t in tasks.get('tasks',[])[:10]],
   'recentRejected':tasks.get('rejected',[])[:10]}
  hints=[]
  if o['heartbeatAgeSeconds'] is None or o['heartbeatAgeSeconds']>30:
   hints.append('心跳超过 30 秒没更新：可运行 ensure 自动拉起本地 AnyD 桌面版，或请用户打开工作台页面')
  elif hb.get('status')=='error':hints.append('保存异常：'+str(hb.get('error'))+'；请用户点「工作文件夹 → 重新保存」')
  if hb.get('note'):hints.append(hb['note'])
  o['hints']=hints;out(o);return
 if args.action=='status':
  if not args.task:raise ValueError('status 需要 --task')
  k=key(args.task);b=read(link/'results'/f'{k}.brief.json')
  if b is not None:b['found']=True;out(b);return
  j=read(link/'html-tasks'/f'{k}.json')
  if j is None:
   rej=[r for r in (read(link/'anyd_tasks.json') or {}).get('rejected',[]) if r.get('id')==args.task]
   out({'found':False,'taskId':args.task,'waitingInQueue':(cmds/f'{k}.json').exists(),'rejected':rej});return
  out({'found':True,'id':j.get('id'),'status':j.get('status'),'message':j.get('message'),'completed':j.get('completed'),'total':len(j.get('steps',[])),'progress':j.get('progress'),
   'steps':[{x:s.get(x) for x in ['id','status','message']} for s in j.get('steps',[])]});return
 if not args.command:raise ValueError('submit 需要 --command JSON 文件')
 c=json.loads(pathlib.Path(args.command).read_text(encoding='utf-8-sig'));id=c.get('id')
 ens=ensure_workspace(root,link,auto_launch=not args.no_launch)
 hb=read(link/'anyd_heartbeat.json') or {}
 if not hb_supported(hb):raise ValueError('请先连接 4.x / 5.x 工作台（protocolMajor:4），不能向旧版项目提交')
 if c.get('action') in ('previewClassification','applyClassification','explainClassification') and parse_ver(hb.get('version'))<(4,2,0):raise ValueError('协同分类需要 4.2.0 及以上工作台，请使用同版页面')
 if hb.get('rulePolicy')!='locked' and c.get('action') not in ('importData','result','listRulesets','setTheme'):raise ValueError('请用户先在工作台确认并固定项目分类口径')
 if not isinstance(id,str) or not id.strip() or len(id)>160:raise ValueError('任务需要稳定的非空 id，最长 160 字符')
 c.pop('createdAt',None)
 name=key(id)+'.json';file=cmds/name;done=cmds/'done'/name
 old=read(file) or read(done)
 if old is not None:
  old.pop('createdAt',None)
  if stable(c)!=stable(old):raise ValueError('同 id 已有其他内容，不覆盖；先用 status 查原任务，改需求请换新 id')
  res={'ok':True,'id':id,'alreadySubmitted':True,'transport':ens['mode']}
 else:
  write(file,c);res={'ok':True,'id':id,'file':str(file),'transport':ens['mode']}
  if ens.get('rpc'):rpc_call(ens['rpc'],'POST','/wakeup',timeout=1.5)
 if ens.get('launched'):res['launched']=True
 if ens.get('switched'):res['switched']=True
 if args.wait:res['result']=wait(link,id,timeout,rpc=ens.get('rpc'))
 out(res)
if __name__=='__main__':
 try:main()
 except Exception as e:print(json.dumps({'ok':False,'error':str(e)},ensure_ascii=False));raise SystemExit(1)
