'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const roles=['strategy','finance','market','organization','host'];
const ids=require('../config/tasks.json').map(x=>x.id);
const keys=['demand','diesel','gasoline','electric','operatingCost'];
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=(ok,msg)=>{if(!ok)throw Error(msg)};
// Server-authorized identities only. No free text, raw state, prompts, or individual records.
function summary(s,a,role){
 const l=s.league,h=l.history.at(-1),event=Object.fromEntries(keys.map(k=>[k,num(s.event?.[k])??1]));
 if(role==='host')return {quarter:l.period+1,settledQuarter:l.period,event,submitted:Object.values(s.teams).filter(t=>t.submitted?.period===l.period+1).length,teams:Object.keys(s.teams).length};
 const t=l.teams.find(t=>t.id===a.teamId);fail(t,'TEAM_NOT_FOUND');
 const r=h?.rows.find(r=>r.teamId===a.teamId),inc=r?.statements?.incomeStatement;
 const base={quarter:l.period+1,settledQuarter:l.period,event,finance:{cashWan:num(t.balance?.cash),debtWan:num(t.balance?.debt),profitWan:num(inc?.netProfit),revenueWan:num(inc?.revenue),cfoWan:num(r?.statements?.cashFlow?.operatingCashFlow)},businesses:ids.map(id=>{const b=r?.byBusiness?.find(x=>x.id===id);return {id,active:typeof b?.active==='boolean'?b.active:null,servedUnits:num(b?.servedUnits),revenueWan:num(b?.revenueWan),costWan:num(b?.costWan),depreciationWan:num(b?.depreciationWan)};})};
 // Organization advisor receives only team-level financial/operational evidence, no staff metrics or peer reviews.
 return base;
}
function openStore(file){
 fail(path.isAbsolute(file),'ABSOLUTE_STORE_PATH_REQUIRED');fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
 const lock=file+'.lock';const fd=fs.openSync(lock,'wx',0o600);fs.closeSync(fd);
 let state,closed=false;
 const save=next=>{fail(!closed,'STORE_CLOSED');const tmp=file+'.'+crypto.randomUUID()+'.tmp';let f;try{f=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(f,JSON.stringify(next));fs.fsyncSync(f);fs.closeSync(f);f=undefined;fs.renameSync(tmp,file);const d=fs.openSync(path.dirname(file),'r');try{fs.fsyncSync(d)}finally{fs.closeSync(d)}state=next;}finally{if(f!==undefined)fs.closeSync(f);if(fs.existsSync(tmp))fs.unlinkSync(tmp);}};
 try{state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{version:1,policyHash:null,entries:[]};fail(state.version===1&&Array.isArray(state.entries),'BAD_STORE');}catch(e){fs.unlinkSync(lock);throw e;}
 return {read:()=>{fail(!closed,'STORE_CLOSED');return structuredClone(state)},save,close:()=>{fail(!closed,'STORE_CLOSED');closed=true;fs.unlinkSync(lock)}};
}
function configCheck(c){
 fail(c&&typeof c==='object'&&typeof c.enabled==='boolean','BAD_CONFIG');for(const k of ['roomBudgetMicro','teamBudgetMicro','roomQuarterCalls','teamQuarterCalls','maxInputTokens','maxOutputTokens','inputMicroPer1000','outputMicroPer1000','timeoutMs','maxConcurrent','maxResponseBytes'])fail(integer(c[k],1,1e9),'BAD_'+k);
 fail(c.maxInputTokens<=100000&&c.maxOutputTokens<=16000&&c.timeoutMs<=60000&&c.maxConcurrent<=64&&c.maxResponseBytes<=1000000,'CONFIG_LIMIT');
 fail(typeof c.model==='string'&&/^[a-zA-Z0-9._:/-]{1,100}$/.test(c.model),'BAD_MODEL');
}
function cost(c,i,o){return Number((BigInt(i)*BigInt(c.inputMicroPer1000)+999n)/1000n+(BigInt(o)*BigInt(c.outputMicroPer1000)+999n)/1000n)}
function createGateway({config,store,authorize,local,transport}){
 const c=Object.freeze({enabled:false,...config});configCheck(c);fail(typeof authorize==='function'&&typeof local==='function'&&typeof transport==='function','ADAPTERS_REQUIRED');
 const pHash=hash(Object.fromEntries(Object.keys(c).sort().map(k=>[k,c[k]]))),initial=store.read();
 fail(initial.policyHash===null||initial.policyHash===pHash,'POLICY_CHANGED');if(initial.policyHash===null)store.save({...initial,policyHash:pHash});
 const reservation=cost(c,c.maxInputTokens,c.maxOutputTokens);let inflight=0,broken=false;
 const fallback=async (s,a,role,reason)=>({source:'local-rule',reason,advice:await local(s,a,role)});
 const total=rows=>rows.reduce((n,e)=>n+e.chargeMicro,0);
 function scope(s,key,role){fail(roles.includes(role),'BAD_ROLE');const a=authorize(s,key,role);fail(a&&a.allowed===true&&typeof a.roomId==='string'&&/^[\w-]{1,80}$/.test(a.roomId),'FORBIDDEN');fail(role==='host'?a.host===true:!a.host&&/^T[1-8]$/.test(a.teamId),'FORBIDDEN');return {...a,bucket:role==='host'?'HOST':a.teamId};}
 function inspect(s,key,role){const a=scope(s,key,role);const entries=store.read().entries.filter(e=>e.roomId===a.roomId);const own=a.host?entries:entries.filter(e=>e.bucket===a.bucket);return {currency:'CNY',unit:'micro-CNY',budgetMicro:a.host?c.roomBudgetMicro:c.teamBudgetMicro,usedOrReservedMicro:total(own),entries:own.map(({roomId,bucket,quarter,role,requestId,status,chargeMicro,usage})=>({roomId,bucket,quarter,role,requestId,status,chargeMicro,usage}))};}
 async function advise(s,key,role,requestId){
  const a=scope(s,key,role);fail(typeof requestId==='string'&&/^[\w-]{1,80}$/.test(requestId),'BAD_REQUEST_ID');
  if(!c.enabled||a.externalConsent!==true)return fallback(s,a,role,'external-disabled-or-no-consent');
  if(broken)return fallback(s,a,role,'accounting-unavailable');
  const q=s.league.period+1;fail(integer(q,1,s.league.config.years*4+1),'BAD_PERIOD');
  const data=summary(s,a,role),payload={role,summary:data,limitations:['仅依据所给已结算数据与公开事件','不生成执行指令、不改分、不承诺预测','缺失数据明确说明；便民快巴独立核算']};
  if(Buffer.byteLength(JSON.stringify(payload),'utf8')+1024>c.maxInputTokens)return fallback(s,a,role,'input-bound');
  let st=store.read(),room=st.entries.filter(e=>e.roomId===a.roomId),own=room.filter(e=>e.bucket===a.bucket);
  if(own.some(e=>e.requestId===requestId))return fallback(s,a,role,'duplicate-request');
  if(room.some(e=>e.status==='usage-over-limit'))return fallback(s,a,role,'provider-limit-violation');
  if(total(room)+reservation>c.roomBudgetMicro||total(own)+reservation>c.teamBudgetMicro)return fallback(s,a,role,'budget-limit');
  if(room.filter(e=>e.quarter===q).length>=c.roomQuarterCalls||own.filter(e=>e.quarter===q).length>=c.teamQuarterCalls)return fallback(s,a,role,'quota-limit');
  if(inflight>=c.maxConcurrent)return fallback(s,a,role,'busy');
  const id=crypto.randomUUID(),entry={id,roomId:a.roomId,bucket:a.bucket,quarter:q,role,requestId,status:'reserved',chargeMicro:reservation,usage:null};
  try{store.save({...st,entries:[...st.entries,entry]});}catch{broken=true;return fallback(s,a,role,'accounting-unavailable');}inflight++;
  let result,reason='provider-error',charge=reservation,status='uncertain',usage=null,timer;
  const ac=new AbortController();
  try{
   result=await Promise.race([transport(payload,{signal:ac.signal,model:c.model,maxOutputTokens:c.maxOutputTokens}),new Promise((_,rej)=>{timer=setTimeout(()=>{ac.abort();rej(Error('timeout'))},c.timeoutMs)})]);
   const u=result?.usage;
   if(integer(u?.inputTokens,0,1e9)&&integer(u?.outputTokens,0,1e9)){usage={inputTokens:u.inputTokens,outputTokens:u.outputTokens};if(u.inputTokens>c.maxInputTokens||u.outputTokens>c.maxOutputTokens){status='usage-over-limit';charge=Math.max(reservation,cost(c,u.inputTokens,u.outputTokens));reason='provider-limit-violation';}else{status='settled';charge=cost(c,u.inputTokens,u.outputTokens);reason='invalid-output';}}
   if(status==='settled'&&typeof result.text==='string'&&result.text.trim()&&Buffer.byteLength(result.text)<=c.maxResponseBytes)reason=null;
  }catch(e){reason=ac.signal.aborted?'timeout':'provider-error';}finally{clearTimeout(timer);inflight--;}
  try{st=store.read();store.save({...st,entries:st.entries.map(e=>e.id===id?{...e,status,chargeMicro:charge,usage}:e)});}catch{broken=true;return fallback(s,a,role,'accounting-unavailable');}
  if(reason!==null)return fallback(s,a,role,reason);
  return {source:'external-model',advice:result.text,usage,chargeMicro:charge,warning:'仅供团队讨论；不执行经营操作，不替代审批或正式评分。'};
 }
 return {advise,inspect,close:()=>{fail(inflight===0,'INFLIGHT');store.close()}};
}
// OpenAI-compatible Chat Completions adapter; fixed trusted endpoint, no redirects, bounded body.
function createHttpTransport({endpoint,apiKey,maxResponseBytes=65536,allowLoopbackForTest=false}){
 const u=new URL(endpoint);fail((u.protocol==='https:'||(allowLoopbackForTest&&u.protocol==='http:'&&['127.0.0.1','[::1]'].includes(u.hostname)))&&!u.username&&!u.password&&!u.hash&&!u.search,'INVALID_ENDPOINT');fail(typeof apiKey==='string'&&apiKey.length>0,'MISSING_KEY');
 return async(payload,{signal,model,maxOutputTokens})=>{
  const response=await fetch(u,{method:'POST',redirect:'error',signal,headers:{authorization:'Bearer '+apiKey,'content-type':'application/json'},body:JSON.stringify({model,messages:[{role:'system',content:'你是道路客运商战教学顾问。仅使用提供的匿名数据，输出分析与讨论问题。不得声称有执行权限。'},{role:'user',content:JSON.stringify(payload)}],max_tokens:maxOutputTokens,stream:false})});
  if(!response.ok){await response.body?.cancel();throw Error('PROVIDER_HTTP');}let size=0,chunks=[];for await(const chunk of response.body){size+=chunk.length;fail(size<=maxResponseBytes,'RESPONSE_LIMIT');chunks.push(chunk);}const x=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return {text:x.choices?.[0]?.message?.content,usage:{inputTokens:x.usage?.prompt_tokens,outputTokens:x.usage?.completion_tokens}};
 };
}
module.exports={summary,openStore,createGateway,createHttpTransport};
