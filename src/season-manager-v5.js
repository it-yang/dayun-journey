'use strict';
// Local administrator boundary. No network-wide admin API and no credential export.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const D=require('./durable-store'),W=require('./incremental-store'),G=require('./governance'),L=require('./league'),C=require('./championship');
function check(ok,msg){if(!ok)throw Error(msg);}
function idOf(id){check(typeof id==='string'&&/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id),'赛季ID须为1–48位小写字母数字、下划线或连字符');return id;}
function dirSafe(dir){const st=fs.lstatSync(dir);check(st.isDirectory()&&!st.isSymbolicLink(),'赛季目录非法');check((st.mode&0o077)===0,'管理目录必须仅管理员可访问（0700）');return dir;}
function syncDir(dir){const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function writePrivate(file,data){const fd=fs.openSync(file,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(data,null,2));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function manager(root){
 check(typeof root==='string'&&root.length>0,'需要专用管理目录');
 root=path.resolve(root);fs.mkdirSync(root,{recursive:true,mode:0o700});dirSafe(root);
 const dirs={active:path.join(root,'active'),archived:path.join(root,'archived')};
 const backupRoot=path.join(root,'backups'),recoveryRoot=path.join(root,'recovery');
 for(const dir of [backupRoot,recoveryRoot]){fs.mkdirSync(dir,{mode:0o700,recursive:true});dirSafe(dir);}
 const backupRepo=id=>{const dir=path.join(backupRoot,idOf(id));fs.mkdirSync(dir,{mode:0o700,recursive:true});dirSafe(dir);return require('./season-backup-v5').repository(dir);};
 const checkpointStatus=new Map();
 for(const dir of Object.values(dirs)){fs.mkdirSync(dir,{mode:0o700,recursive:true});dirSafe(dir);}
 function withRoot(fn){const unlock=D.lock(root);try{return fn();}finally{unlock();}}
 function locate(id){id=idOf(id);const hits=Object.entries(dirs).filter(([status,dir])=>fs.existsSync(path.join(dir,id)));check(hits.length===1,hits.length?'赛季目录冲突':'赛季不存在');const [status,dir]=hits[0];return {id,status,dir:dirSafe(path.join(dir,id))};}
 function withSeason(entry,fn){const unlock=D.lock(entry.dir);try{return fn();}finally{unlock();}}
 function state(entry){return W.recover(path.join(entry.dir,'season.json')).state;}
 function meta(entry){const m=JSON.parse(fs.readFileSync(path.join(entry.dir,'metadata.json'),'utf8'));check(m.id===entry.id&&m.schema===1,'赛季元数据不匹配');return m;}
 function brief(entry,s){const m=meta(entry);return {id:entry.id,label:m.label,status:entry.status,createdAt:m.createdAt,templateOf:m.templateOf,openingScenario:m.openingScenario??'unspecified',years:s.league.config.years,period:s.league.period,revision:s.rev,parameterHash:s.league.parameterHash,teams:s.league.teams.length,teamSize:Object.values(s.teams)[0].members.length};}
 function createInternal(id,options={},templateOf=null,inheritedOpening=null){
  id=idOf(id);check(!Object.values(dirs).some(dir=>fs.existsSync(path.join(dir,id))),'赛季ID已存在');
  const label=options.label??id;check(typeof label==='string'&&label.trim().length>0&&label.length<=80,'赛季名称须为1–80字');
  const opening=options.openingScenario;
  check(opening===undefined||['standard','mixed-problem-v1'].includes(opening),'开局教学场景非法');
  check(opening===undefined||options.config===undefined,'不可同时指定模板与自定义配置');
  const openingScenario=inheritedOpening??opening??(options.config?'custom':'standard');
  const config=structuredClone(options.config??(opening==='mixed-problem-v1'?require('../config/takeover-mixed-opening.example.json'):require('../config/league.json')));
  if(options.years!==undefined)config.years=options.years;
  if(options.dispatchPolicy!==undefined){const p=options.dispatchPolicy,allowed=Object.keys(require('../config/dispatch-policy.example.json'));check(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).length===allowed.length&&Object.keys(p).every(k=>allowed.includes(k)),'调度教学参数字段非法');require('./dispatch-policy').validate(p);config.dispatchPolicy=structuredClone(p);}
  if(options.insuranceTeachingPreset!==undefined){
   check(options.insuranceTeachingPreset==='lag-one-quarter-v1'&&!!config.dispatchPolicy&&config.lifecyclePolicy===undefined,'保险教学预设非法或与已有生命周期策略冲突');
   config.lifecyclePolicy={...require('../config/lifecycle-policy.example.json'),insurance:structuredClone(require('../config/insurance-accrual-policy.example.json'))};
  }
  if(options.dispatchRosterArchive!==undefined){check(typeof options.dispatchRosterArchive==='boolean'&&(!options.dispatchRosterArchive||!!config.dispatchPolicy),'排班留存须启用调度策略');config.dispatchRosterArchive=options.dispatchRosterArchive;}
  if(options.innovationPilotPolicy!==undefined){require('./innovation-pilot-v5').validatePolicy(options.innovationPilotPolicy);config.innovationPilotPolicy=structuredClone(options.innovationPilotPolicy);}
  check([5,8,10].includes(config.years),'仅支持5/8/10年赛季');
  const {state:s,credentials}=G.create({size:options.size??8,config,snapshot:options.snapshot});
  s.scoringPolicy=C.policy(options.businessWeight??60);
  const temp=fs.mkdtempSync(path.join(dirs.active,'.new-'));let published=false;
  try{
   D.write(path.join(temp,'season.json'),s,{backup:false});
   writePrivate(path.join(temp,'credentials.json'),credentials);
   writePrivate(path.join(temp,'metadata.json'),{schema:1,id,label:label.trim(),templateOf,openingScenario,createdAt:new Date().toISOString()});
   syncDir(temp);const target=path.join(dirs.active,id);fs.renameSync(temp,target);published=true;syncDir(dirs.active);
   return brief({id,status:'active',dir:target},s);
  }finally{if(!published)fs.rmSync(temp,{recursive:true,force:true});}
 }
 function move(id,from,to){
  return withRoot(()=>{const entry=locate(id);check(entry.status===from,'赛季状态不允许该操作');
   const unlock=D.lock(entry.dir),target=path.join(dirs[to],entry.id);let moved=false;
   try{const s=state(entry);meta(entry);check(!fs.existsSync(target),'目标赛季已存在');fs.renameSync(entry.dir,target);moved=true;syncDir(dirs[from]);syncDir(dirs[to]);return brief({id:entry.id,status:to,dir:target},s);}
   finally{if(moved){fs.unlinkSync(path.join(target,'server.lock'));syncDir(target);}else unlock();}
  });
 }
 function report(entry,s){const summary=L.summary(s.league);return {...brief(entry,s),annual:summary.annual.map(x=>({...x})),totals:{
  revenueWan:Math.round(summary.teams.reduce((n,t)=>n+t.revenueWan,0)*100)/100,
  profitWan:Math.round(summary.teams.reduce((n,t)=>n+t.profitWan,0)*100)/100,
  fastbusRevenueWan:Math.round(summary.annual.reduce((n,y)=>n+y.fastbusRevenueWan,0)*100)/100
 },championshipStatus:s.championship?.status??'not-published'};}
 return {
  create:(id,options)=>withRoot(()=>createInternal(id,options)),
  clone:(source,id,label)=>withRoot(()=>{const entry=locate(source);return withSeason(entry,()=>{const s=state(entry);return createInternal(id,{label,config:s.league.config,snapshot:s.league.snapshot,size:Object.values(s.teams)[0].members.length,businessWeight:s.scoringPolicy?.businessWeight??60},entry.id,meta(entry).openingScenario??'unspecified');});}),
  archive:id=>move(id,'active','archived'),
  restore:id=>move(id,'archived','active'),
  list:()=>withRoot(()=>Object.entries(dirs).flatMap(([status,dir])=>fs.readdirSync(dir).filter(id=>/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id)).sort().map(id=>{const entry=locate(id);if(fs.existsSync(path.join(entry.dir,'server.lock')))return {id,status,busy:true};try{return withSeason(entry,()=>brief(entry,state(entry)));}catch(e){if(e.code==='EEXIST')return {id,status,busy:true};return {id,status,damaged:true};}}))),
  inspect:id=>withRoot(()=>{const entry=locate(id);return withSeason(entry,()=>report(entry,state(entry)));}),
  compare:ids=>withRoot(()=>{check(Array.isArray(ids)&&ids.length>=2&&ids.length<=20&&new Set(ids).size===ids.length,'请选择2–20个不同赛季');const seasons=ids.map(id=>{const entry=locate(id);return withSeason(entry,()=>report(entry,state(entry)));});return {seasons,comparable:seasons.every(x=>x.years===seasons[0].years&&x.period===seasons[0].period&&x.parameterHash===seasons[0].parameterHash),warning:'仅汇总经营结果，不合并参赛者身份、学员档案或评分；不同周期/参数不宜直接排名。'};}),
  backupList:id=>withRoot(()=>{const e=locate(id);return {id:e.id,checkpoint:checkpointStatus.get(e.id)??null,backups:backupRepo(e.id).list()};}),
  backupCreate:(id,backupId,mode)=>withRoot(()=>{const e=locate(id);return backupRepo(e.id).create(e.dir,backupId,{mode:mode??'latest'});}),
  backupVerify:(id,backupId)=>withRoot(()=>{const e=locate(id);return backupRepo(e.id).verify(backupId);}),
  backupRecover:(id,backupId,recoveryId,confirmation)=>withRoot(()=>{const e=locate(id);const dest=path.join(recoveryRoot,e.id+'--'+idOf(recoveryId));return {...backupRepo(e.id).restore(backupId,dest,confirmation),recoveryId:e.id+'--'+recoveryId,isolated:true};}),
  personalCompare:(entries,confirm)=>withRoot(()=>{
   check(confirm===true&&Array.isArray(entries)&&entries.length>=2&&entries.length<=10,'需明确同意并提供2–10个赛季凭证');
   check(entries.every(x=>x&&typeof x==='object'&&Object.keys(x).every(k=>['id','key'].includes(k))&&typeof x.key==='string'&&/^[a-f0-9]{48}$/i.test(x.key)),'个人凭证格式无效');
   check(new Set(entries.map(x=>x.id)).size===entries.length,'请选择不同赛季');
   const seasons=entries.map(({id,key})=>{const e=locate(id);return withSeason(e,()=>{const s=state(e);const actor=G.authenticate(s,key);check(!actor.host,'仅学员本人凭证可用');const x=s.talent?.profiles?.[actor.id];check(x?.crossSeasonEnabled===true,'该赛季未开启本人跨赛季授权');const ratings=p=>p?.ratings?Object.fromEntries(G.dims.map(k=>[k,p.ratings[k]])):null;return {id:e.id,label:meta(e).label,years:s.league.config.years,period:s.league.period,role:actor.role,pre:ratings(x.pre),post:ratings(x.post),reviewCount:x.reviews?.length??0,followupCount:x.followups?.length??0};});});
   return {seasons,readOnly:true,warning:'仅对照本人逐赛季授权的学习指标；不建立实名关联，不存储凭证或跨赛季身份，不比较能力排名。'};
  }),
  open:id=>withRoot(()=>{const entry=locate(id);check(entry.status==='active','已归档赛季不可启动');const unlock=D.lock(entry.dir);let released=false;const release=()=>{if(!released){released=true;unlock();}};
   try{const r=backupRepo(entry.id);const app=require('../governance-server').createGovernanceServer({savePath:path.join(entry.dir,'season.json'),journalMode:true,onCheckpoint:s=>{const id='auto-q'+s.league.period+'-r'+s.rev;try{const m=r.captureCommitted(s,id,entry.dir);checkpointStatus.set(entry.id,{ok:true,period:m.period,revision:m.revision,id:m.id});}catch(e){checkpointStatus.set(entry.id,{ok:false,period:s.league.period,revision:s.rev,warning:'季度结算已提交，自动备份失败；请停止赛季后手动补备份'});}}});app.server.once('close',release);app.server.once('error',release);return app;}
   catch(e){release();throw e;}
  })
 };
}
module.exports={manager};
