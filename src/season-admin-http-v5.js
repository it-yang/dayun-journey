'use strict';
// Separate loopback-only administrator service. No credentials or raw season files over HTTP.
const http=require('node:http'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {manager}=require('./season-manager-v5');
const digest=x=>crypto.createHash('sha256').update(x).digest();
function createAdminServer({root,token}){
 if(typeof token!=='string'||!(/^[a-f0-9]{64}$/i.test(token)))throw Error('管理员凭证须为64位随机十六进制字符串');
 const secret=digest(token),m=manager(root),running=new Map();
 const html=fs.readFileSync(path.join(__dirname,'../public/season-admin-v5.html'),'utf8');
 let closing=false,personalAttempts=[];
 function failure(status,message){return Object.assign(Error(message),{status});}
 function authorize(req){const v=req.headers.authorization||'';if(!/^Bearer [a-f0-9]{64}$/i.test(v)||!crypto.timingSafeEqual(digest(v.slice(7)),secret))throw failure(401,'管理员凭证无效');}
 function exact(b,keys){if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!keys.includes(k)))throw failure(400,'请求字段非法');}
 function localPort(server){const a=server.address();return a&&typeof a==='object'?a.port:null;}
 function listen(server){return new Promise((resolve,reject)=>{const onError=e=>{server.removeListener('listening',onListen);reject(e);};const onListen=()=>{server.removeListener('error',onError);resolve(localPort(server));};server.once('error',onError);server.once('listening',onListen);server.listen(0,'127.0.0.1');});}
 function stop(server){return new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
 function list(){return m.list().map(x=>({...x,localPort:running.get(x.id)?.port??null}));}
 async function action(b){
  if(closing)throw failure(503,'管理服务正在关闭');
  if(!b||typeof b.action!=='string')throw failure(400,'缺少操作');
  switch(b.action){
   case 'create':exact(b,['action','id','label','years','size','businessWeight','dispatchPolicy','innovationPilotPolicy','openingScenario','dispatchRosterArchive','insuranceTeachingPreset']);return m.create(b.id,{label:b.label,years:b.years,size:b.size,businessWeight:b.businessWeight,openingScenario:b.openingScenario,dispatchPolicy:b.dispatchPolicy,dispatchRosterArchive:b.dispatchRosterArchive,insuranceTeachingPreset:b.insuranceTeachingPreset,innovationPilotPolicy:b.innovationPilotPolicy});
   case 'clone':exact(b,['action','source','id','label']);return m.clone(b.source,b.id,b.label);
   case 'inspect':exact(b,['action','id']);return m.inspect(b.id);
   case 'backupList':exact(b,['action','id']);return m.backupList(b.id);
   case 'backupCreate':exact(b,['action','id','backupId','mode']);return m.backupCreate(b.id,b.backupId,b.mode);
   case 'backupVerify':exact(b,['action','id','backupId']);return m.backupVerify(b.id,b.backupId);
   case 'backupRecover':exact(b,['action','id','backupId','recoveryId','confirm','expectedSeasonFingerprint','expectedStateHash']);return m.backupRecover(b.id,b.backupId,b.recoveryId,{confirm:b.confirm,expectedSeasonFingerprint:b.expectedSeasonFingerprint,expectedStateHash:b.expectedStateHash});
   case 'compare':exact(b,['action','ids']);return m.compare(b.ids);
   case 'archive':case 'restore':exact(b,['action','id']);return m[b.action](b.id);
   case 'start':{
    exact(b,['action','id']);if(running.has(b.id))throw failure(409,'赛季已启动或正在启动');
    const app=m.open(b.id),entry={server:app.server,port:null,starting:true,stopping:false};
    running.set(b.id,entry);app.server.once('close',()=>running.delete(b.id));
    try{entry.port=await listen(app.server);entry.starting=false;return {id:b.id,port:entry.port};}
    catch(e){running.delete(b.id);throw e;}
   }
   case 'stop':{
    exact(b,['action','id']);const entry=running.get(b.id);
    if(!entry||entry.starting||entry.stopping)throw failure(409,'仅可停止本管理器已启动且运行中的赛季');
    entry.stopping=true;try{await stop(entry.server);return {id:b.id,stopped:true};}catch(e){entry.stopping=false;throw e;}
   }
   default:throw failure(400,'未知管理操作');
  }
 }
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  function send(status,body,type='application/json; charset=utf-8'){res.writeHead(status,{'Content-Type':type});res.end(type.startsWith('application/json')?JSON.stringify(body):body);}
  try{
   const host='127.0.0.1:'+localPort(server);
   if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==host)throw failure(403,'仅支持本机管理入口');
   if(req.headers.origin&&req.headers.origin!=='http://'+host)throw failure(403,'跨来源请求禁止');
   if(req.method==='GET'&&req.url==='/')return send(200,html,'text/html; charset=utf-8');
   const personal=req.url==='/api/personal-compare';
   if(req.url!=='/api/seasons'&&!personal)throw failure(404,'接口不存在');
   if(!personal)authorize(req);
   if(req.method==='GET'&&!personal)return send(200,{seasons:list()});
   if(req.method!=='POST')throw failure(405,'请求方法不支持');
   if(!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type']||''))throw failure(415,'仅支持JSON请求');
   let chunks=[],size=0;for await(const chunk of req){size+=chunk.length;if(size>8192){return send(413,{error:'请求过大'});}chunks.push(chunk);}
   let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw failure(400,'JSON格式非法');}
   if(personal){
    const now=Date.now();personalAttempts=personalAttempts.filter(t=>now-t<60000);if(personalAttempts.length>=12)throw failure(429,'对比请求过于频繁');personalAttempts.push(now);
    exact(body,['entries','confirm']);try{return send(200,{result:m.personalCompare(body.entries,body.confirm)});}catch{throw failure(403,'对比不可用：检查每个赛季是否已停止、个人凭证和授权是否有效');}
   }
   return send(200,{result:await action(body)});
  }catch(e){
   const status=e.status??(e.code==='EEXIST'?409:e.code?500:400);
   const message=e.status?e.message:e.code==='EEXIST'?'赛季正在运行或管理锁未释放':e.code?'文件或服务操作失败，请在本机检查日志':e.message;
   if(!res.headersSent)send(status,{error:message});else res.end();
  }
 });
 return {listen(port=0){if(!Number.isInteger(port)||port<0||port>65535)throw Error('端口非法');return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve(localPort(server));});});},async close(){closing=true;await stop(server);for(const entry of running.values())if(entry.server.listening)await stop(entry.server);},manager:m};
}
module.exports={createAdminServer};
