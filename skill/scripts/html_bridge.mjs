#!/usr/bin/env node
// HTML 文件队列辅助工具（2.3.0 起）（Node 版，与 html_bridge.py 同样的命令）：submit [--wait] / wait / status / check
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
const TERMINAL=new Set(['succeeded','failed','cancelled','expired','interrupted','stale']);
const key=s=>crypto.createHash('sha256').update(s).digest('hex');
const read=p=>{try{return JSON.parse(fs.readFileSync(p,'utf8').replace(/^﻿/,''));}catch{return null;}};
const age=at=>{const t=Date.parse(at);return Number.isFinite(t)?Math.round((Date.now()-t)/1000):null;};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const out=o=>console.log(JSON.stringify(o,null,1));
const stable=o=>JSON.stringify(o,Object.keys(o).sort());
function args(){const a=process.argv.slice(2),o={action:a[0],wait:false,timeout:90};for(let i=1;i<a.length;i++){const k=a[i].replace(/^--/,'');if(k==='wait')o.wait=true;else o[k]=a[++i];}return o;}
async function wait(link,task,timeout){
 const k=key(task),brief=path.join(link,'results',k+'.brief.json'),full=path.join(link,'results',k+'.json'),journal=path.join(link,'html-tasks',k+'.json'),t0=Date.now();
 for(;;){
  const b=read(brief);if(b){b.done=true;b.waitedSeconds=Math.round((Date.now()-t0)/1000);return b;}
  const j=read(journal);if(j&&TERMINAL.has(j.status)){const r=read(full)||{};return {done:true,id:task,status:j.status,message:j.message||r.message,completed:j.completed,total:(j.steps||[]).length,full};}
  const rej=((read(path.join(link,'anyd_tasks.json'))||{}).rejected||[]).filter(r=>r.id===task);if(rej.length&&!j)return {done:true,id:task,status:'rejected',message:rej[0].error,file:rej[0].file};
  const hb=read(path.join(link,'anyd_heartbeat.json'))||{},ha=age(hb.at);
  if(ha==null||ha>30)return {done:false,id:task,status:'page-not-responding',message:'工作台心跳超过 30 秒没更新：页面可能被关闭、冻结或电脑休眠。请用户打开工作台页面后再 wait。'};
  if(hb.status==='error')return {done:false,id:task,status:'save-error',message:`工作台保存异常：${hb.error}。请用户点「工作文件夹 → 重新保存」后再 wait。`};
  if(Date.now()-t0>=timeout*1000)return {done:false,id:task,status:j?.status||'waiting-in-queue',completed:j?.completed||0,total:(j?.steps||[]).length||null,progress:j?.progress,etaSeconds:hb.taskId===task?hb.etaSeconds:null,waitedSeconds:Math.round((Date.now()-t0)/1000),next:'任务还在执行：不要回复用户，直接再运行一次 wait'};
  await sleep(1500);
 }
}
async function main(){
 const o=args();if(!o.workspace)throw new Error('需要 --workspace');const root=path.resolve(o.workspace);if(!fs.existsSync(root))throw new Error('工作空间目录不存在或当前环境无法访问');
 const link=path.join(root,'AnyD联动'),cmds=path.join(link,'html-commands'),timeout=Math.max(10,Math.min(600,+o.timeout||90));
 if(o.action==='wait'){if(!o.task)throw new Error('wait 需要 --task');return out(await wait(link,o.task,timeout));}
 if(o.action==='status'){if(!o.task)throw new Error('status 需要 --task');const k=key(o.task),b=read(path.join(link,'results',k+'.brief.json'));if(b)return out({found:true,...b});const j=read(path.join(link,'html-tasks',k+'.json'));return out(j?{found:true,id:j.id,status:j.status,message:j.message,completed:j.completed,total:(j.steps||[]).length,progress:j.progress}:{found:false,taskId:o.task,waitingInQueue:fs.existsSync(path.join(cmds,k+'.json'))});}
 if(o.action==='check'){const hb=read(path.join(link,'anyd_heartbeat.json'))||{},t=read(path.join(link,'anyd_tasks.json'))||{};return out({heartbeat:hb,heartbeatAgeSeconds:age(hb.at),waitingFiles:fs.existsSync(cmds)?fs.readdirSync(cmds).filter(n=>n.endsWith('.json')):[],recentTasks:(t.tasks||[]).slice(0,10).map(x=>({id:x.id,status:x.status,completed:x.completed,total:x.total,message:x.message,brief:x.brief})),recentRejected:(t.rejected||[]).slice(0,10)});}
 if(o.action!=='submit')throw new Error('命令应为 submit / wait / status / check');
 if(!o.command)throw new Error('submit 需要 --command JSON 文件');
 const c=JSON.parse(fs.readFileSync(o.command,'utf8').replace(/^﻿/,''));if(typeof c.id!=='string'||!c.id.trim()||c.id.length>160)throw new Error('任务需要稳定的非空 id，最长 160 字符');delete c.createdAt;
 const hb=read(path.join(link,'anyd_heartbeat.json'))||{};if(hb.runtime!=='html'||String(hb.version||'').split('.')[0]!=='4')throw new Error('请先连接 4.x HTML 工作台，不能向 2.x 项目提交');if(hb.rulePolicy!=='locked'&&!['importData','result','listRulesets','setTheme'].includes(c.action))throw new Error('请用户先在工作台确认并固定项目分类口径');
 if(['previewClassification','applyClassification','explainClassification'].includes(c.action)&&Number(String(hb.version).split('.')[1])<2)throw new Error('协同分类需要 4.2.0 及以上工作台，请使用同版页面');
 const name=key(c.id)+'.json',file=path.join(cmds,name),old=read(file)||read(path.join(cmds,'done',name));let res;
 if(old){delete old.createdAt;if(JSON.stringify(c)!==JSON.stringify(old)&&stable(c)!==stable(old))throw new Error('同 id 已有其他内容，不覆盖；先用 status 查原任务，改需求请换新 id');res={ok:true,id:c.id,alreadySubmitted:true};}
 else{fs.mkdirSync(cmds,{recursive:true});const tmp=path.join(cmds,'.anyd-'+process.pid+'.tmp');fs.writeFileSync(tmp,JSON.stringify(c,null,1),'utf8');fs.renameSync(tmp,file);res={ok:true,id:c.id,file};}
 if(o.wait)res.result=await wait(link,c.id,timeout);out(res);
}
main().catch(e=>{console.log(JSON.stringify({ok:false,error:e.message}));process.exit(1);});
