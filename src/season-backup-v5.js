'use strict';
// Offline, explicit backup and restore. Never overwrite the source or an existing destination.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const D=require('./durable-store'),W=require('./incremental-store'),L=require('./league');
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function check(ok,msg){if(!ok)throw Error(msg);}
function idOf(id){check(typeof id==='string'&&/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id),'备份ID格式非法');return id;}
function privateDir(p){const st=fs.lstatSync(p);check(st.isDirectory()&&!st.isSymbolicLink()&&(st.mode&0o077)===0,'目录须为管理员私有目录（0700），不得为符号链接');return fs.realpathSync(p);}
function separate(a,b){return a!==b&&!a.startsWith(b+path.sep)&&!b.startsWith(a+path.sep);}
function syncDir(dir){const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function writePrivate(p,data){const fd=fs.openSync(p,'wx',0o600);try{fs.writeFileSync(fd,data);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function readPrivate(p){const st=fs.lstatSync(p);check(st.isFile()&&!st.isSymbolicLink()&&(st.mode&0o077)===0,'备份文件须为私有普通文件（0600）');return fs.readFileSync(p);}
function locked(dir,fn){const unlock=D.lock(dir);try{return fn();}finally{unlock();}}
function manifestOf(s,bytes,id,mode){return {format:'dayun-season-backup-v1',id,mode,createdAt:new Date().toISOString(),schema:s.schema,revision:s.rev,period:s.league.period,years:s.league.config.years,parameterHash:s.league.parameterHash,seasonFingerprint:digest(s.hostHash),stateHash:L.hash(s),fileSha256:digest(bytes),bytes:bytes.length,credentialsIncluded:false};}
function verifyDirectory(dir){
 dir=privateDir(dir);
 const m=JSON.parse(readPrivate(path.join(dir,'manifest.json')).toString('utf8')),bytes=readPrivate(path.join(dir,'season.json'));
 check(m.format==='dayun-season-backup-v1'&&idOf(m.id)===path.basename(dir)&&['latest','previous-checkpoint'].includes(m.mode)&&m.credentialsIncluded===false,'备份清单格式非法');
 check(m.bytes===bytes.length&&m.fileSha256===digest(bytes),'备份文件SHA256校验失败');
 const record=JSON.parse(bytes.toString('utf8')),s=D.validate(record.state);
 check(record.checksum===L.hash(s)&&m.stateHash===record.checksum,'存档状态校验失败');
 check(m.schema===s.schema&&m.revision===s.rev&&m.period===s.league.period&&m.years===s.league.config.years&&m.parameterHash===s.league.parameterHash&&m.seasonFingerprint===digest(s.hostHash),'备份清单与赛局不一致');
 return {manifest:m,state:s,bytes};
}
function repository(root){
 check(typeof root==='string'&&root.length>0,'需要专用备份目录');
 root=path.resolve(root);fs.mkdirSync(root,{recursive:true,mode:0o700});root=privateDir(root);
 const folder=id=>path.join(root,idOf(id));
 function publish(target,writer){check(!fs.existsSync(target),'目标已存在，禁止覆盖');const parent=path.dirname(target),temp=fs.mkdtempSync(path.join(parent,'.pending-'));let moved=false;try{const result=writer(temp);syncDir(temp);check(!fs.existsSync(target),'目标已存在，禁止覆盖');fs.renameSync(temp,target);moved=true;syncDir(parent);return result;}finally{if(!moved)fs.rmSync(temp,{recursive:true,force:true});}}
 function capture(s,id,mode){
  D.validate(s);const target=folder(id),bytes=Buffer.from(JSON.stringify({checksum:L.hash(s),state:s})),m=manifestOf(s,bytes,id,mode);
  return publish(target,temp=>{writePrivate(path.join(temp,'season.json'),bytes);writePrivate(path.join(temp,'manifest.json'),JSON.stringify(m,null,2));check(L.hash(D.read(path.join(temp,'season.json')))===m.stateHash,'备份写入校验失败');return m;});
 }
 return {
  // Trusted in-process callback only, after the primary save has committed.
  captureCommitted(s,id){return locked(root,()=>capture(s,id,'latest'));},
  create(source,id,{mode='latest'}={}){
   const target=folder(id);source=privateDir(path.resolve(source));check(separate(source,root),'备份目录须与赛局目录独立');check(['latest','previous-checkpoint'].includes(mode),'备份模式非法');
   return locked(root,()=>locked(source,()=>{
    const file=path.join(source,'season.json');
    const s=mode==='latest'?W.recover(file).state:D.read(file+'.previous');
    return capture(s,id,mode);
   }));
  },
  verify:id=>locked(root,()=>verifyDirectory(folder(id)).manifest),
  list:()=>locked(root,()=>fs.readdirSync(root).filter(x=>/^[a-z0-9][a-z0-9_-]{0,63}$/.test(x)&&x!=='server.lock').sort().map(id=>{try{return {id,ok:true,...verifyDirectory(folder(id)).manifest};}catch{return {id,ok:false,error:'备份校验失败'};}})),
  restore(id,dest,{confirm=false,expectedSeasonFingerprint,expectedStateHash}={}){
   check(confirm===true,'恢复须明确确认');check(typeof dest==='string'&&dest.length>0,'需要全新恢复目录');
   dest=path.resolve(dest);const parent=privateDir(path.dirname(dest));dest=path.join(parent,path.basename(dest));check(separate(root,dest),'恢复目录须与备份库独立');
   return locked(root,()=>locked(parent,()=>{
    const {manifest:m,bytes}=verifyDirectory(folder(id));
    check(expectedSeasonFingerprint===m.seasonFingerprint&&expectedStateHash===m.stateHash,'恢复预览指纹不匹配');
    return publish(dest,temp=>{writePrivate(path.join(temp,'season.json'),bytes);const restored=D.read(path.join(temp,'season.json'));check(L.hash(restored)===m.stateHash,'恢复状态校验失败');return {restored:true,revision:m.revision,period:m.period,parameterHash:m.parameterHash,stateHash:m.stateHash,credentialsIncluded:false};});
   }));
  }
 };
}
module.exports={repository};
