'use strict';
// Offline, explicit backup and restore. Never overwrite the source or an existing destination.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const D=require('./durable-store'),W=require('./incremental-store'),L=require('./league');
const {assertSourceFiles,readPrivate,pathEntryExists}=require('./backup-private-io-v5');
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function check(ok,msg){if(!ok)throw Error(msg);}
function idOf(id){check(typeof id==='string'&&/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id),'备份ID格式非法');return id;}
function privateDir(p){const st=fs.lstatSync(p);check(st.isDirectory()&&!st.isSymbolicLink()&&(st.mode&0o077)===0,'目录须为管理员私有目录（0700），不得为符号链接');return fs.realpathSync(p);}
function separate(a,b){return a!==b&&!a.startsWith(b+path.sep)&&!b.startsWith(a+path.sep);}
function syncDir(dir){const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function writePrivate(p,data){const fd=fs.openSync(p,'wx',0o600);try{fs.writeFileSync(fd,data);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function locked(dir,fn){const unlock=D.lock(dir);try{return fn();}finally{unlock();}}
function manifestOf(s,bytes,id,mode){return {format:'dayun-season-backup-v1',id,mode,createdAt:new Date().toISOString(),schema:s.schema,revision:s.rev,period:s.league.period,years:s.league.config.years,parameterHash:s.league.parameterHash,seasonFingerprint:digest(s.hostHash),stateHash:L.hash(s),fileSha256:digest(bytes),bytes:bytes.length,credentialsIncluded:false};}
const auditName='season.json.transaction-rejections.json';
function auditPayload(bytes,s){
 const v=require('./transaction-rejection-v5').decode(bytes,s.hostHash);
 check(v.rows.every(r=>r.rev>=0&&r.rev<=s.rev&&r.period>=1&&r.period<=s.league.period+1),'拒绝审计日志超出备份赛局版本或季度');
 return {status:'included',fileSha256:digest(bytes),bytes:bytes.length,rows:v.rows.length,totalRecorded:v.nextSeq-1};
}
function auditCapture(source,s,mode){
 if(mode==='previous-checkpoint')return {manifest:{status:'not_captured_historical_checkpoint'}};
 if(!source)return {manifest:{status:'not_captured_no_source'}};
 const file=path.join(source,auditName);
 try{fs.lstatSync(file);}catch(e){if(e.code==='ENOENT')return {manifest:{status:'not_present'}};throw e;}
 const bytes=readPrivate(file);return {bytes,manifest:auditPayload(bytes,s)};
}
function verifyPayload(m,bytes,auditBytes,id){
 check(m.format==='dayun-season-backup-v1'&&idOf(m.id)===id&&['latest','previous-checkpoint'].includes(m.mode)&&m.credentialsIncluded===false,'备份清单格式非法');
 check(m.bytes===bytes.length&&m.fileSha256===digest(bytes),'备份文件SHA256校验失败');
 const record=JSON.parse(bytes.toString('utf8')),s=D.validate(record.state);
 check(record.checksum===L.hash(s)&&m.stateHash===record.checksum,'存档状态校验失败');
 check(m.schema===s.schema&&m.revision===s.rev&&m.period===s.league.period&&m.years===s.league.config.years&&m.parameterHash===s.league.parameterHash&&m.seasonFingerprint===digest(s.hostHash),'备份清单与赛局不一致');
 const meta=m.rejectionAudit;
 if(meta?.status==='included'){check(m.mode==='latest'&&Buffer.isBuffer(auditBytes),'历史检查点或缺失拒绝审计');check(JSON.stringify(auditPayload(auditBytes,s))===JSON.stringify(meta),'拒绝审计备份校验失败');}
 else{check(auditBytes===undefined,'未登记拒绝审计文件');check(meta===undefined||['not_present','not_captured_historical_checkpoint','not_captured_no_source'].includes(meta.status),'拒绝审计清单非法');}
 return {manifest:m,state:s,bytes,auditBytes};
}
function verifyDirectory(dir){
 dir=privateDir(dir);
 const m=JSON.parse(readPrivate(path.join(dir,'manifest.json')).toString('utf8')),bytes=readPrivate(path.join(dir,'season.json')),auditFile=path.join(dir,auditName);
 const auditBytes=pathEntryExists(auditFile)?readPrivate(auditFile):undefined;
 return verifyPayload(m,bytes,auditBytes,path.basename(dir));
}
// Offline portable encrypted archive. Key is a separate private 32-byte random file;
// no passphrase, plaintext credential handout, or key material in the archive/CLI output.
const sealMagic=Buffer.from('DYSEAL01','ascii');
function keyBytes(file){const k=readPrivate(path.resolve(file));if(k.length!==32){k.fill(0);throw Error('加密密钥必须为独立的32字节随机文件');}return k;}
function sealPayload(v,keyFile){
 const key=keyBytes(keyFile),nonce=crypto.randomBytes(12);
 let plain;
 try{
  plain=Buffer.from(JSON.stringify({manifest:v.manifest,season:v.bytes.toString('base64'),...(v.auditBytes?{audit:v.auditBytes.toString('base64')}:{})}));
  const c=crypto.createCipheriv('aes-256-gcm',key,nonce);c.setAAD(sealMagic);
  const enc=Buffer.concat([c.update(plain),c.final()]);
  return Buffer.concat([sealMagic,nonce,c.getAuthTag(),enc]);
 }finally{key.fill(0);plain?.fill(0);}
}
function openSealed(file,keyFile){
 const enc=readPrivate(path.resolve(file)),key=keyBytes(keyFile);let plain;
 try{
  check(enc.length>36&&enc.subarray(0,8).equals(sealMagic),'加密备份格式非法');
  const d=crypto.createDecipheriv('aes-256-gcm',key,enc.subarray(8,20));d.setAAD(sealMagic);d.setAuthTag(enc.subarray(20,36));
  // Do not parse or publish plaintext until authentication has succeeded.
  const first=d.update(enc.subarray(36));
  try{plain=Buffer.concat([first,d.final()]);}finally{first.fill(0);}
  const x=JSON.parse(plain.toString('utf8'));
  check(x&&typeof x.season==='string'&&(x.audit===undefined||typeof x.audit==='string'),'加密备份内容非法');
  return verifyPayload(x.manifest,Buffer.from(x.season,'base64'),x.audit===undefined?undefined:Buffer.from(x.audit,'base64'),x.manifest?.id);
 }catch{throw Error('加密备份认证或内容校验失败');}finally{key.fill(0);plain?.fill(0);}
}
function repository(root){
 check(typeof root==='string'&&root.length>0,'需要专用备份目录');
 root=path.resolve(root);fs.mkdirSync(root,{recursive:true,mode:0o700});root=privateDir(root);
 const folder=id=>path.join(root,idOf(id));
 function publish(target,writer){check(!pathEntryExists(target),'目标已存在，禁止覆盖');const parent=path.dirname(target),temp=fs.mkdtempSync(path.join(parent,'.pending-'));let moved=false;try{const result=writer(temp);syncDir(temp);check(!pathEntryExists(target),'目标已存在，禁止覆盖');fs.renameSync(temp,target);moved=true;syncDir(parent);return result;}finally{if(!moved)fs.rmSync(temp,{recursive:true,force:true});}}
 function publishSealed(dest,v,keyFile){
  const parent=path.dirname(dest);check(!pathEntryExists(dest),'目标已存在，禁止覆盖');
  const enc=sealPayload(v,keyFile),temp=fs.mkdtempSync(path.join(parent,'.sealed-')),file=path.join(temp,'archive');
  try{writePrivate(file,enc);fs.linkSync(file,dest);syncDir(parent);return {sealed:true,format:'DYSEAL01',bytes:enc.length,credentialsIncluded:false};}finally{fs.rmSync(temp,{recursive:true,force:true});}
 }
 function capture(s,id,mode,source){
  D.validate(s);const target=folder(id),bytes=Buffer.from(JSON.stringify({checksum:L.hash(s),state:s})),m=manifestOf(s,bytes,id,mode),audit=auditCapture(source,s,mode);m.rejectionAudit=audit.manifest;
  return publish(target,temp=>{writePrivate(path.join(temp,'season.json'),bytes);if(audit.bytes)writePrivate(path.join(temp,auditName),audit.bytes);writePrivate(path.join(temp,'manifest.json'),JSON.stringify(m,null,2));check(L.hash(D.read(path.join(temp,'season.json')))===m.stateHash,'备份写入校验失败');return m;});
 }
 return {
  // Trusted in-process callback only, after the primary save has committed.
  captureCommitted(s,id,source){if(source){source=privateDir(path.resolve(source));check(separate(source,root),'备份目录须与赛局目录独立');}return locked(root,()=>capture(s,id,'latest',source));},
  create(source,id,{mode='latest'}={}){
   const target=folder(id);source=privateDir(path.resolve(source));check(separate(source,root),'备份目录须与赛局目录独立');check(['latest','previous-checkpoint'].includes(mode),'备份模式非法');
   return locked(root,()=>locked(source,()=>{
    assertSourceFiles(source,mode);
    const file=path.join(source,'season.json');
    const s=mode==='latest'?W.recover(file).state:D.read(file+'.previous');
    return capture(s,id,mode,source);
   }));
  },
  // Direct offline capture: plaintext is never published to the backup repository.
  createSealed(source,id,dest,keyFile,{mode='latest'}={}){
   idOf(id);check(['latest','previous-checkpoint'].includes(mode),'备份模式非法');
   check(typeof dest==='string'&&dest.length>0,'需要新加密备份文件');
   source=privateDir(path.resolve(source));dest=path.resolve(dest);
   const parent=privateDir(path.dirname(dest));dest=path.join(parent,path.basename(dest));
   check(separate(source,root)&&separate(source,dest)&&separate(root,dest)&&parent!==root&&parent!==source,'加密备份目标、赛局目录及备份库须独立');
   return locked(root,()=>locked(source,()=>locked(parent,()=>{
    check(!pathEntryExists(dest),'目标已存在，禁止覆盖');
    assertSourceFiles(source,mode);const file=path.join(source,'season.json'),s=mode==='latest'?W.recover(file).state:D.read(file+'.previous');
    D.validate(s);const bytes=Buffer.from(JSON.stringify({checksum:L.hash(s),state:s})),m=manifestOf(s,bytes,id,mode),audit=auditCapture(source,s,mode);
    m.rejectionAudit=audit.manifest;
    try{const v=verifyPayload(m,bytes,audit.bytes,id);return {...publishSealed(dest,v,keyFile),manifest:m,plaintextBackupPublished:false};}
    finally{bytes.fill(0);audit.bytes?.fill(0);}
   })));
  },
  // Export only a verified snapshot; publish ciphertext atomically without overwriting.
  seal(id,dest,keyFile){
   check(typeof dest==='string'&&dest.length>0,'需要新加密备份文件');dest=path.resolve(dest);
   const parent=privateDir(path.dirname(dest));dest=path.join(parent,path.basename(dest));check(separate(root,dest),'加密备份文件须与备份库独立');
   return locked(root,()=>locked(parent,()=>{
    check(!pathEntryExists(dest),'目标已存在，禁止覆盖');return publishSealed(dest,verifyDirectory(folder(id)),keyFile);
   }));
  },
  verifySealed(file,keyFile){return locked(root,()=>openSealed(file,keyFile).manifest);},
  restoreSealed(file,dest,keyFile,{confirm=false,expectedSeasonFingerprint,expectedStateHash}={}){
   check(confirm===true,'恢复须明确确认');check(typeof dest==='string'&&dest.length>0,'需要全新恢复目录');
   dest=path.resolve(dest);const parent=privateDir(path.dirname(dest));dest=path.join(parent,path.basename(dest));check(separate(root,dest),'恢复目录须与备份库独立');
   return locked(root,()=>locked(parent,()=>{
    const {manifest:m,bytes,auditBytes}=openSealed(file,keyFile);
    check(expectedSeasonFingerprint===m.seasonFingerprint&&expectedStateHash===m.stateHash,'恢复预览指纹不匹配');
    return publish(dest,temp=>{writePrivate(path.join(temp,'season.json'),bytes);if(auditBytes)writePrivate(path.join(temp,auditName),auditBytes);check(L.hash(D.read(path.join(temp,'season.json')))===m.stateHash,'恢复状态校验失败');return {restored:true,encryptedSource:true,revision:m.revision,period:m.period,stateHash:m.stateHash,credentialsIncluded:false,rejectionAudit:m.rejectionAudit?.status??'legacy_not_captured'};});
   }));
  },
  verify:id=>locked(root,()=>verifyDirectory(folder(id)).manifest),
  list:()=>locked(root,()=>fs.readdirSync(root).filter(x=>/^[a-z0-9][a-z0-9_-]{0,63}$/.test(x)&&x!=='server.lock').sort().map(id=>{try{return {id,ok:true,...verifyDirectory(folder(id)).manifest};}catch{return {id,ok:false,error:'备份校验失败'};}})),
  restore(id,dest,{confirm=false,expectedSeasonFingerprint,expectedStateHash}={}){
   check(confirm===true,'恢复须明确确认');check(typeof dest==='string'&&dest.length>0,'需要全新恢复目录');
   dest=path.resolve(dest);const parent=privateDir(path.dirname(dest));dest=path.join(parent,path.basename(dest));check(separate(root,dest),'恢复目录须与备份库独立');
   return locked(root,()=>locked(parent,()=>{
    const {manifest:m,bytes,auditBytes}=verifyDirectory(folder(id));
    check(expectedSeasonFingerprint===m.seasonFingerprint&&expectedStateHash===m.stateHash,'恢复预览指纹不匹配');
    return publish(dest,temp=>{writePrivate(path.join(temp,'season.json'),bytes);if(auditBytes)writePrivate(path.join(temp,auditName),auditBytes);const restored=D.read(path.join(temp,'season.json'));check(L.hash(restored)===m.stateHash,'恢复状态校验失败');return {restored:true,revision:m.revision,period:m.period,parameterHash:m.parameterHash,stateHash:m.stateHash,credentialsIncluded:false,rejectionAudit:m.rejectionAudit?.status??'legacy_not_captured'};});
   }));
  }
 };
}
module.exports={repository};
