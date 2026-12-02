'use strict';
// Explicit offline migration. Never infer quarterly results or identity from historic reports.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const D=require('./durable-store'),W=require('./incremental-store'),L=require('./league');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function check(ok,msg){if(!ok)throw Error(msg);}
function privateDir(p){const st=fs.lstatSync(p);check(st.isDirectory()&&!st.isSymbolicLink()&&(st.mode&0o077)===0,'须使用私有目录（0700）');return fs.realpathSync(p);}
function read(p){const st=fs.lstatSync(p);check(st.isFile()&&!st.isSymbolicLink()&&st.size<=128*1024*1024,'须为不超过128MiB的普通文件');return fs.readFileSync(p);}
function write(p,bytes){const fd=fs.openSync(p,'wx',0o600);try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function sync(p){const fd=fs.openSync(p,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function locked(p,fn){const unlock=D.lock(p);try{return fn();}finally{unlock();}}
function replayRows(d){
 if(!Array.isArray(d?.records)||d.records.length<1||d.records.length>40)return null;
 const rows=[];
 for(const [i,r] of d.records.entries()){
  if(!r||r.period!=='Y'+(Math.floor(i/4)+1)+'Q'+(i%4+1)||!Array.isArray(r.teams)||r.teams.length!==8)return null;
  const teams=r.teams.map(t=>({id:t?.id,profit:t?.profit,cash:t?.cash}));
  if(new Set(teams.map(t=>t.id)).size!==8||teams.some(t=>!/^T[1-8]$/.test(t.id)||!Number.isFinite(t.profit)||!Number.isFinite(t.cash)))return null;
  rows.push({period:r.period,teams});
 }
 return rows;
}
function inspectUnlocked(source){
 const bytes=read(source);let data;try{data=JSON.parse(bytes.toString('utf8'));}catch{throw Error('JSON损坏，拒绝迁移或回放');}
 const sourceSha256=hash(bytes);
 if(data&&typeof data==='object'&&(Object.hasOwn(data,'checksum')||Object.hasOwn(data,'state'))){
  check(data.state?.schema===1,'不支持的存档schema；禁止猜测转换');
  check(typeof data.checksum==='string'&&data.checksum===L.hash(data.state),'存档校验失败');
  D.validate(data.state);
  const state=path.basename(source)==='season.json'?W.recover(source).state:data.state;
  check(typeof state.hostHash==='string'&&/^[a-f0-9]{64}$/i.test(state.hostHash),'存档身份校验结构非法');
  const hostCredentials=state.hostCredentialHashes;
  if(hostCredentials!==undefined)check(Array.isArray(hostCredentials)&&hostCredentials.length>0
   &&hostCredentials.every(h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h)&&h!==state.hostHash)
   &&new Set(hostCredentials).size===hostCredentials.length,'主持人轮换凭证记录非法');
  const report={kind:'compatible-quarterly',sourceSha256,revision:state.rev,period:state.league.period,years:state.league.config.years,parameterHash:state.league.parameterHash,stateHash:L.hash(state),continuable:true,fastbusRevenueWan:L.summary(state.league).annual.reduce((n,y)=>n+y.fastbusRevenueWan,0)};
  return {report,bytes,state};
 }
 const rows=replayRows(data);
 const report={kind:rows?'historical-quarter-replay':'unrecognized-json',sourceSha256,records:rows?.length??null,continuable:false,fastbusRevenueWan:null,warning:'仅保存原始记录；不可转换为可继续的季度存档，缺失经营指标不补零'};
 return {report,bytes,rows};
}
function sourceAction(source,fn){check(typeof source==='string'&&source.length>0,'需要源文件');source=path.resolve(source);const parent=privateDir(path.dirname(source));source=path.join(parent,path.basename(source));return locked(parent,()=>fn(source,inspectUnlocked(source)));}
function preview(source){return sourceAction(source,(_,x)=>x.report);}
function transfer(source,destination,{confirm=false,expectedSourceSha256,expectedStateHash}={}){
 check(confirm===true,'迁移须明确确认');check(typeof destination==='string'&&destination.length>0,'需要全新目标目录');
 return sourceAction(source,(p,x)=>{
  const sourceDir=path.dirname(p),parent=privateDir(path.dirname(path.resolve(destination))),target=path.join(parent,path.basename(destination));
  check(target!==sourceDir&&!target.startsWith(sourceDir+path.sep)&&!sourceDir.startsWith(target+path.sep),'源与目标目录须独立');
  check(expectedSourceSha256===x.report.sourceSha256,'原件指纹变化，重新预演');
  if(x.report.continuable)check(expectedStateHash===x.report.stateHash,'有效存档状态变化，重新预演');
  return locked(parent,()=>{
   check(!fs.existsSync(target),'目标已存在，禁止覆盖');const temp=fs.mkdtempSync(path.join(parent,'.migration-'));let published=false;
   try{
    write(path.join(temp,'original.json'),x.bytes);
    if(x.state){D.write(path.join(temp,'season.json'),x.state,{backup:false});check(L.hash(D.read(path.join(temp,'season.json')))===x.report.stateHash,'迁移状态校验失败');}
    write(path.join(temp,'migration.json'),JSON.stringify({format:'dayun-migration-v1',...x.report,credentialsIncluded:false},null,2));
    check(hash(read(path.join(temp,'original.json')))===x.report.sourceSha256,'原件复制校验失败');
    sync(temp);check(!fs.existsSync(target),'目标已存在，禁止覆盖');fs.renameSync(temp,target);published=true;sync(parent);
    return {...x.report,credentialsIncluded:false};
   }finally{if(!published)fs.rmSync(temp,{recursive:true,force:true});}
  });
 });
}
function replay(dir,period){
 dir=privateDir(path.resolve(dir));return locked(dir,()=>{
  const m=JSON.parse(read(path.join(dir,'migration.json')).toString('utf8')),bytes=read(path.join(dir,'original.json'));
  check(m.format==='dayun-migration-v1'&&m.kind==='historical-quarter-replay'&&m.continuable===false&&hash(bytes)===m.sourceSha256,'历史回放归档校验失败');
  const rows=replayRows(JSON.parse(bytes.toString('utf8')));check(rows&&rows.length===m.records,'历史记录结构变化');
  check(Number.isInteger(period)&&period>=1&&period<=rows.length,'回放季度越界');
  return {readOnly:true,continuable:false,sourceSha256:m.sourceSha256,record:rows[period-1],fastbusRevenueWan:null,warning:'原回放仅提供利润和现金；非重新结算，不补造快巴或其他业务结果'};
 });
}
// Offline archive verification, not a repair or a conversion of unknown annual schemas.
function verifyArchive(dir){
 dir=privateDir(path.resolve(dir));return locked(dir,()=>{
  const m=JSON.parse(read(path.join(dir,'migration.json')).toString('utf8')),bytes=read(path.join(dir,'original.json'));
  check(m.format==='dayun-migration-v1'&&m.credentialsIncluded===false&&hash(bytes)===m.sourceSha256,'迁移原件或清单指纹校验失败');
  const data=JSON.parse(bytes.toString('utf8')),season=path.join(dir,'season.json');
  if(m.kind==='compatible-quarterly'){
   check(m.continuable===true&&data?.state?.schema===1&&data.checksum===L.hash(data.state),'原季度存档校验失败');D.validate(data.state);
   check(fs.existsSync(season),'目标季度存档缺失');read(season);
   const state=W.recover(season).state;D.validate(state);
   check(state.league.parameterHash===m.parameterHash&&state.rev>=m.revision&&state.league.period>=m.period,'目标状态早于迁移或参数不一致');
   const same=L.hash(state)===m.stateHash;
   check(state.rev!==m.revision||same,'同版本状态指纹不一致');
   return {status:same?'snapshot_matches':'advanced_state_requires_review',kind:m.kind,sourceSha256:m.sourceSha256,continuable:true,revision:state.rev,period:state.league.period,originalEnvelopeMatchesMigratedState:L.hash(data.state)===m.stateHash,notice:'原件与当前存档可读性复核；原WAL可能已使迁移状态晚于原快照。继续经营后仅报告变化，不自动认定篡改或完整历史等价。'};
  }
  check(m.continuable===false&&!fs.existsSync(season),'只读档案不得包含可运行赛局');
  if(m.kind==='historical-quarter-replay'){const rows=replayRows(data);check(rows&&rows.length===m.records,'历史回放结构变化');return {status:'archive_verified',kind:m.kind,records:rows.length,continuable:false,sourceSha256:m.sourceSha256,fastbusRevenueWan:null};}
  check(m.kind==='unrecognized-json'&&!replayRows(data)&&!(data&&typeof data==='object'&&(Object.hasOwn(data,'checksum')||Object.hasOwn(data,'state'))),'未知档案类型不匹配');
  return {status:'original_only_verified',kind:m.kind,continuable:false,sourceSha256:m.sourceSha256,fastbusRevenueWan:null,notice:'旧年度或未知结构只验证原件；未转换季度或身份。'};
 });
}
module.exports={preview,transfer,replay,verifyArchive};
