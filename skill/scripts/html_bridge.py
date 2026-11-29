#!/usr/bin/env python3
"""HTML 文件队列辅助工具（2.3.0 起）。仅在运行环境能直接访问指定工作空间时使用。
submit  写指令（不写 createdAt，有效期由工作台按文件写入时间计算）；加 --wait 写完直接等到结束
wait    阻塞等待一个任务结束（默认最多 90 秒一次，没结束就再调用一次），结束时输出精简结果
status  查一个任务；check 按排查顺序汇总队列状态"""
import argparse,hashlib,json,pathlib,datetime,os,tempfile,time

TERMINAL={'succeeded','failed','cancelled','expired','interrupted','stale'}
def stable(o):return json.dumps(o,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def key(s):return hashlib.sha256(s.encode()).hexdigest()
def read(p):
 try:return json.loads(p.read_text(encoding='utf-8-sig'))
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

def wait(link,task,timeout):
 """每 1.5 秒看一次：精简结果出现 = 结束；被拒收 / 页面没响应也立即返回。到时间还没结束返回当前进度。"""
 k=key(task);brief=link/'results'/f'{k}.brief.json';full=link/'results'/f'{k}.json';journal=link/'html-tasks'/f'{k}.json'
 t0=time.time();last=None
 while True:
  b=read(brief)
  if b is not None:b['done']=True;b['waitedSeconds']=round(time.time()-t0);return b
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
  time.sleep(1.5)

def main():
 a=argparse.ArgumentParser();a.add_argument('action',choices=['submit','wait','status','check']);a.add_argument('--workspace',required=True);a.add_argument('--command');a.add_argument('--task')
 a.add_argument('--wait',action='store_true',help='submit 后直接等待结束');a.add_argument('--timeout',type=int,default=90,help='wait 单次最长秒数（10–600）');args=a.parse_args()
 root=pathlib.Path(args.workspace).expanduser().resolve()
 if not root.is_dir():raise ValueError('工作空间目录不存在或当前环境无法访问')
 link=root/'AnyD联动';cmds=link/'html-commands';timeout=max(10,min(600,args.timeout))
 if args.action=='wait':
  if not args.task:raise ValueError('wait 需要 --task')
  out(wait(link,args.task,timeout));return
 if args.action=='check':
  hb=read(link/'anyd_heartbeat.json') or {};tasks=read(link/'anyd_tasks.json') or {}
  o={'heartbeat':{k:hb.get(k) for k in ['version','protocolMajor','rulePolicy','status','error','at','lastScanAt','queued','etaSeconds','rejected','lastRejected','visibility','note','taskId','completed','total']},
   'heartbeatAgeSeconds':age(hb.get('at')),'scanAgeSeconds':age(hb.get('lastScanAt')),
   'waitingFiles':sorted(p.name for p in cmds.glob('*.json')) if cmds.is_dir() else [],
   'recentTasks':[{k:t.get(k) for k in ['id','status','completed','total','message','note','brief']} for t in tasks.get('tasks',[])[:10]],
   'recentRejected':tasks.get('rejected',[])[:10]}
  hints=[]
  if o['heartbeatAgeSeconds'] is None or o['heartbeatAgeSeconds']>30:hints.append('心跳超过 30 秒没更新：工作台页面可能没开、被冻结或已断开，请用户打开工作台页面')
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
 hb=read(link/'anyd_heartbeat.json') or {}
 if hb.get('runtime')!='html' or str(hb.get('version','')).split('.')[0]!='4':raise ValueError('请先连接 4.x HTML 工作台，不能向 2.x 项目提交')
 if c.get('action') in ('previewClassification','applyClassification','explainClassification') and tuple(int(x) for x in str(hb.get('version','0')).split('.')[:3])<(4,2,0):raise ValueError('协同分类需要 4.2.0 及以上工作台，请使用同版页面')
 if hb.get('rulePolicy')!='locked' and c.get('action') not in ('importData','result','listRulesets','setTheme'):raise ValueError('请用户先在工作台确认并固定项目分类口径')
 if not isinstance(id,str) or not id.strip() or len(id)>160:raise ValueError('任务需要稳定的非空 id，最长 160 字符')
 c.pop('createdAt',None)
 name=key(id)+'.json';file=cmds/name;done=cmds/'done'/name
 old=read(file) or read(done)
 if old is not None:
  old.pop('createdAt',None)
  if stable(c)!=stable(old):raise ValueError('同 id 已有其他内容，不覆盖；先用 status 查原任务，改需求请换新 id')
  res={'ok':True,'id':id,'alreadySubmitted':True}
 else:
  write(file,c);res={'ok':True,'id':id,'file':str(file)}
 if args.wait:res['result']=wait(link,id,timeout)
 out(res)
if __name__=='__main__':
 try:main()
 except Exception as e:print(json.dumps({'ok':False,'error':str(e)},ensure_ascii=False));raise SystemExit(1)
