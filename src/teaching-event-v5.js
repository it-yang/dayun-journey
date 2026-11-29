'use strict';
const {createHash}=require('node:crypto');
const {createScheduler}=require('./teaching-schedule-v5');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fail=(ok,msg,code='INVALID')=>{if(!ok)throw Object.assign(Error(msg),{code});};
const fields=['demand','diesel','gasoline','electric','operatingCost'];
const presets=Object.freeze({
 demand_shock:{demand:.8},
 energy_cost:{diesel:1.2,gasoline:1.15,electric:1.1},
 operating_cost:{operatingCost:1.15}
});
const labels={demand_shock:'demand_shock',energy_cost:'energy_cost',operating_cost:'operating_cost'};
function normalize(event){fail(event&&typeof event==='object'&&!Array.isArray(event),'事件无效');for(const [k,v] of Object.entries(event))fail(fields.includes(k)&&Number.isFinite(v)&&v>=(k==='demand'?0:.01)&&v<=5,'事件倍率无效');return Object.fromEntries(fields.map(k=>[k,event[k]??1]));}
function createEventBridge({authenticate,transition,roomIdentity}){
 fail(typeof transition==='function','需要真实治理事件接口');const scheduler=createScheduler(authenticate,roomIdentity);
 function host(s,key){fail(authenticate(s,key)?.host===true,'仅主持人','FORBIDDEN');}
 function store(s,key){return s.teachingScheduleV5??scheduler.empty(s,key);}
 function preview(s,key,code){host(s,key);fail(typeof code==='string'&&Object.hasOwn(presets,code),'未支持的经营事件');const st=store(s,key),p=scheduler.preview(s,key,labels[code]);if(p.finished)return {finished:true};fail(st.roomId===p.roomId&&st.schemaVersion===1&&Number.isSafeInteger(st.revision)&&st.revision>=0&&st.issued&&typeof st.issued==='object','教学存档无效');fail(!Object.hasOwn(st.issued,p.period),'本季度已有教学任务','CONFLICT');const current=normalize(s.event??{});fail(fields.every(k=>current[k]===1),'已存在非中性经营事件，不覆盖','CONFLICT');const event=structuredClone(presets[code]);const body={roomId:p.roomId,period:p.period,engineRev:s.rev,storeRevision:st.revision,parameterHash:p.parameterHash,catalogHash:p.catalogHash,taskId:p.taskId,code,event,current};return {...body,task:p.task,fingerprint:digest(body),status:'proposal-not-applied'};}
 function execute(s,key,request){host(s,key);fail(request&&typeof request==='object'&&!Array.isArray(request)&&Object.keys(request).every(k=>['code','confirm','fingerprint'].includes(k))&&request.confirm===true,'需要明确确认');const p=preview(s,key,request.code);fail(!p.finished&&p.fingerprint===request.fingerprint,'预览失效','CONFLICT');const st=store(s,key);
 // Work on a copy so adapter exceptions cannot change the supplied state. Real service must commit returned state once under a room lock.
 const next=transition(structuredClone(s),key,{action:'event',rev:s.rev,event:structuredClone(p.event)});
 fail(next&&next.rev===s.rev+1&&next.league.period===s.league.period&&next.league.parameterHash===s.league.parameterHash&&roomIdentity(next)===p.roomId&&digest(normalize(next.event))===digest(normalize(p.event)),'治理事件接口返回不符','CONFLICT');
 const taskPreview=scheduler.preview(next,key,labels[p.code]);const issued=scheduler.issue(next,key,st,{confirm:true,storeRevision:st.revision,fingerprint:taskPreview.fingerprint,eventCode:labels[p.code]});
 const record=issued.issued[p.period];record.source='governance-event-confirmed';record.engineEvent={code:p.code,multipliers:structuredClone(p.event),effective:normalize(p.event),publicationRev:next.rev,publicationFingerprint:p.fingerprint};
 return {...next,teachingScheduleV5:issued};
 }
 function view(s,key,period){const a=authenticate(s,key);fail(a&&(a.host===true||typeof a.teamId==='string'&&Object.hasOwn(s.teams,a.teamId)),'无权限','FORBIDDEN');if(!s.teachingScheduleV5)return null;const record=scheduler.view(s,key,s.teachingScheduleV5,period);if(!record?.engineEvent)return record;const expected=record.engineEvent.effective;const settled=period<=s.league.period;const h=settled?s.league.history.find(x=>x.periodId===`Y${Math.ceil(period/4)}Q${(period-1)%4+1}`):null;const actual=settled?h?.event:s.event;let matches=null;try{if(actual!==undefined)matches=digest(normalize(actual))===digest(expected);}catch{}return {...record,eventStatus:matches===null?'unverified':settled?(matches?'settled-match':'settled-mismatch'):(matches?'published-match':'changed-after-publication'),actualEvent:matches===null?null:normalize(actual),note:'经营事件通过既有治理接口发布；结算后核对实际倍率。只显示本组结算证据，不推断因果。'};}
 return {preview,execute,view};
}
module.exports={createEventBridge,normalize};
