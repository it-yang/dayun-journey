'use strict';
const {createHash}=require('node:crypto');
const catalog=require('../config/tasks.json');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const catalogHash=digest(catalog);
const eventPrompts=Object.freeze({demand_shock:'核实公开需求冲击，比较守住现金与争夺市场的方案。',energy_cost:'比较能源费用与运力调度的敏感性，区分柴油、汽油、电动。',operating_cost:'比较运营成本上涨、班次与贡献边际，制定成本管控方案。',competition:'比较对手公开行动下的价格战与差异化方案。',service_disruption:'比较服务中断、履约与现金安全的取舍。'});
const fail=(ok,msg,code='INVALID')=>{if(!ok)throw Object.assign(Error(msg),{code});};
function createScheduler(authenticate,roomIdentity){
 fail(typeof authenticate==='function'&&typeof roomIdentity==='function','需要生产认证和房间身份适配器');
 const room=s=>{const id=roomIdentity(s);fail(typeof id==='string'&&id.length>0,'缺少稳定房间身份');return id;};
 const checkStore=(s,store)=>fail(store?.schemaVersion===1&&store.roomId===room(s)&&Number.isSafeInteger(store.revision)&&store.revision>=0&&store.issued&&typeof store.issued==='object'&&!Array.isArray(store.issued),'教学存档无效或房间不匹配');
 const auth=(s,key)=>{const a=authenticate(s,key);fail(a&&(a.host||typeof a.teamId==='string'&&Object.hasOwn(s.teams,a.teamId)),'无权限','FORBIDDEN');return a;};
 const host=(s,key)=>{const a=auth(s,key);fail(a.host===true,'仅主持人','FORBIDDEN');return a;};
 function validate(s){const y=s.league.config.years,p=s.league.period;fail([5,8,10].includes(y)&&Number.isInteger(p)&&p>=0&&p<=y*4&&Number.isSafeInteger(s.rev),'赛局版本或周期无效');return {p,end:y*4};}
 function preview(s,key,eventCode=null){host(s,key);const {p,end}=validate(s);fail(eventCode===null||Object.hasOwn(eventPrompts,eventCode),'未知教学情景');if(p===end)return {finished:true,period:null};const period=p+1;const task=catalog[(period-1)%catalog.length];const body={roomId:room(s),period,rev:s.rev,parameterHash:s.league.parameterHash??null,catalogHash,taskId:task.id,eventCode};return {...body,task:{...task},eventPrompt:eventCode?eventPrompts[eventCode]:null,source:'host-selected-teaching-context-not-engine-event',fingerprint:digest(body)};}
 function empty(s,key){host(s,key);return {schemaVersion:1,roomId:room(s),revision:0,issued:{}};}
 function issue(s,key,store,request){host(s,key);checkStore(s,store);fail(request&&request.confirm===true&&request.storeRevision===store.revision,'需确认最新教学版本','CONFLICT');const p=preview(s,key,request.eventCode??null);fail(!p.finished&&request.fingerprint===p.fingerprint,'旧预览或赛季结束','CONFLICT');fail(!Object.hasOwn(store.issued,p.period),'该季度已发布教学任务','CONFLICT');return {...store,revision:store.revision+1,issued:{...store.issued,[p.period]:{period:p.period,taskId:p.taskId,catalogHash:p.catalogHash,task:p.task,eventCode:p.eventCode,eventPrompt:p.eventPrompt,source:p.source,fingerprint:p.fingerprint,engineRev:p.rev}}};}
 function view(s,key,store,period){const a=auth(s,key),{p,end}=validate(s);checkStore(s,store);fail(Number.isInteger(period)&&period>=1&&period<=end&&period<=p+1,'不可访问未来季度');const task=store.issued[period];if(!task)return null;const result={...structuredClone(task),status:period<=p?'settled':'open',note:'教学任务不改变经营决策、结算或排名；情景标签不代表已施加引擎冲击。'};if(!a.host){const history=period<=p?s.league.history.find(h=>h.periodId===`Y${Math.ceil(period/4)}Q${(period-1)%4+1}`):null;const row=history?.rows.find(r=>r.teamId===a.teamId);const b=row?.byBusiness?.find(x=>x.id===task.taskId);result.evidence=b?{id:b.id,active:b.active,servedUnits:b.servedUnits,revenueWan:b.revenueWan,costWan:b.costWan,depreciationWan:b.depreciationWan}:null;}return result;}
 return {preview,empty,issue,view};
}
module.exports={createScheduler,catalogHash};
