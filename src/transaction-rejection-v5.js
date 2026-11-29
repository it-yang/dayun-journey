'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const LIMIT=512;
const actions=new Set(['contractCreate','contractOffer','contractCounter','contractAccept','contractExternalAccept','contractWithdraw','contractApprove','contractActivate','contractTerminate','contractStageSettlement','routeRightRegister','capitalResolutionPropose','capitalResolutionVote','capitalResolutionClose','capitalStage','crisisStage','transactionCancelPending','settle']);
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const validRow=r=>r&&Number.isSafeInteger(r.seq)&&r.seq>0&&typeof r.at==='string'&&typeof r.actor==='string'&&typeof r.role==='string'&&Number.isInteger(r.period)&&Number.isInteger(r.rev)&&actions.has(r.action)&&typeof r.code==='string'&&/^[A-Z][A-Z0-9_]{0,79}$/.test(r.code)&&[400,403,409].includes(r.status)&&(r.referenceHash===null||/^[a-f0-9]{64}$/.test(r.referenceHash));
function decode(bytes,seasonKey){
 if(bytes.length>1048576)throw Error('invalid sidecar size');
 const envelope=JSON.parse(bytes.toString('utf8')),v=envelope.data;
 if(!v||envelope.checksum!==hash(JSON.stringify(v))||v.schema!==1||v.scope!==hash(seasonKey)||!Number.isSafeInteger(v.nextSeq)||v.nextSeq<1||!Array.isArray(v.rows)||v.rows.length>LIMIT||!v.rows.every(validRow)||!v.rows.every((r,i)=>r.seq===v.nextSeq-v.rows.length+i))throw Error('invalid sidecar');
 return v;
}
function open(savePath,seasonKey){
 const file=savePath?savePath+'.transaction-rejections.json':null,scope=hash(seasonKey);
 let data={schema:1,scope,nextSeq:1,rows:[]},healthy=true;
 if(file){
  try{const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||(st.mode&0o077)!==0||st.size>1048576)throw Error('invalid sidecar');data=decode(fs.readFileSync(file),seasonKey);}catch(e){if(e.code!=='ENOENT')healthy=false;}
 }
 function persist(next){
  if(!file)return;
  const tmp=file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';let fd;
  try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,JSON.stringify({checksum:hash(JSON.stringify(next)),data:next}));fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,file);const dir=fs.openSync(path.dirname(file),'r');try{fs.fsyncSync(dir)}finally{fs.closeSync(dir)}}finally{if(fd!==undefined)fs.closeSync(fd);if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
 }
 function record(state,actor,body,error){
  if(!actions.has(body?.action)||!actor||!healthy)return;
  const code=typeof error?.code==='string'&&/^[A-Z][A-Z0-9_]{0,79}$/.test(error.code)?error.code:'BAD_REQUEST';
  if(['AUTH','RATE','STORAGE'].includes(code))return;
  const id=body.action==='contractCreate'?body.contract?.id:['capitalResolutionPropose','transactionCancelPending'].includes(body.action)?body.id:body.contractId??body.resolutionId??body.input?.id??body.routeId;
  const referenceHash=typeof id==='string'&&id.length>0?hash(id):null;
  const row={seq:data.nextSeq,at:new Date().toISOString(),actor:actor.id,role:actor.role||'HOST',teamId:actor.teamId||null,period:state.league.period+1,rev:state.rev,action:body.action,code,status:code==='FORBIDDEN'?403:code==='CONFLICT'?409:400,referenceHash};
  const next={...data,nextSeq:data.nextSeq+1,rows:[...data.rows,row].slice(-LIMIT)};
  try{persist(next);data=next;}catch{healthy=false;console.error('交易拒绝审计存储异常；赛局未修改。');}
 }
 function view(){
  return {scope:'authenticated_transaction_rejections_only',status:healthy?'available':'unavailable',storage:file?'bounded_sidecar':'memory_only',retentionLimit:LIMIT,totalRecorded:data.nextSeq-1,droppedCount:data.nextSeq-1-data.rows.length,rows:structuredClone(data.rows),notice:'仅已认证的正式交易操作拒绝；编号仅存SHA-256指纹，不保存请求正文、凭证或错误详情。独立滚动日志不属于经营账本，不是防篡改或永久合规日志。'};
 }
 return {record,view};
}
module.exports={open,LIMIT,decode};
