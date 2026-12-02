'use strict';
// Single-writer, per-season local authentication-failure limiter. Valid members on shared IPs remain usable.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const LIMIT=2048,WINDOW=60000,MAX=10,hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const rate=()=>Object.assign(Error('凭证错误过多，请一分钟后重试'),{code:'RATE'});
function readRate(file){
 let fd;
 try{
  fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  const st=fs.fstatSync(fd);if(!st.isFile()||(st.mode&0o077)!==0||st.size>524288)throw Error('invalid private rate file');
  const e=JSON.parse(fs.readFileSync(fd,'utf8')),d=e.data;
  if(!d||e.checksum!==hash(JSON.stringify(d))||d.schema!==1||!(/^[a-f0-9]{64}$/.test(d.salt))||!Array.isArray(d.rows)||d.rows.length>LIMIT||new Set(d.rows.map(r=>r.key)).size!==d.rows.length||!d.rows.every(r=>r&&/^[a-f0-9]{64}$/.test(r.key)&&Number.isSafeInteger(r.since)&&r.since>=0&&Number.isInteger(r.count)&&r.count>=1&&r.count<=MAX))throw Error('invalid rate state');
  return d;
 }catch(e){if(e.code==='ENOENT')return null;throw Error('invalid private authentication rate state');}finally{if(fd!==undefined)fs.closeSync(fd);}
}
// Read-only preflight; no raw identifiers, salt or failure counters in its output.
function inspect(savePath){return readRate(savePath+'.auth-rate.json')!==null;}
function open(savePath,{clock=Date.now}={}){
 const file=savePath?savePath+'.auth-rate.json':null;
 let data={schema:1,salt:crypto.randomBytes(32).toString('hex'),rows:[]},healthy=true;
 const active=(r,now)=>now-r.since<WINDOW;
 if(file){try{data=readRate(file)??data;}catch{healthy=false;}}
 function persist(next){
  if(!file)return;
  const tmp=file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';let fd;
  try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,JSON.stringify({checksum:hash(JSON.stringify(next)),data:next}));fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,file);const dir=fs.openSync(path.dirname(file),'r');try{fs.fsyncSync(dir);}finally{fs.closeSync(dir);}}finally{if(fd!==undefined)fs.closeSync(fd);if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
 }
 function failure(ip){
  if(!healthy)throw rate();
  const now=clock();if(!Number.isSafeInteger(now)||now<0)throw rate();
  const key=crypto.createHmac('sha256',data.salt).update(String(ip??'unknown')).digest('hex'),rows=data.rows.filter(r=>active(r,now)),old=rows.find(r=>r.key===key);
  if(old?.count>=MAX||(!old&&rows.length>=LIMIT))throw rate();
  const next={...data,rows:old?rows.map(r=>r.key===key?{...r,count:r.count+1}:r):[...rows,{key,since:now,count:1}]};
  try{persist(next);data=next;}catch{healthy=false;throw rate();}
 }
 return {failure};
}
module.exports={open,inspect};
