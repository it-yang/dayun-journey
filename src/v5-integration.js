'use strict';
// V5 integration: one authoritative governance state, existing settlement and official scoring.
const G=require('./governance'),L=require('./league'),T=require('./teaching'),C=require('./championship'),Season=require('./season-format');
const Schedule=require('./teaching-schedule-v5'),Event=require('./teaching-event-v5'),Difficulty=require('./season-teaching-v5'),Takeover=require('./takeover-plan-v5'),Methods=require('./methodology-v5'),Customer=require('./customer-value-v5'),Provider=require('./ai-provider-v5');
const Health=require('./longitudinal-health-v5');
const Clock=require('./classroom-clock-v5');
const Param=require('./parameter-review-v5');
const customerPolicy=require('../config/customer-value.example.json');
const CORE=require('./rankings-v5').CORE;
const fail=(ok,message,code='INVALID')=>{if(!ok)throw Object.assign(Error(message),{code})};
const roomId=s=>'room-'+L.hash({hostHash:s.hostHash}).slice(0,40);
const scheduler=Schedule.createScheduler(G.authenticate,roomId);
const events=Event.createEventBridge({authenticate:G.authenticate,transition:G.transition,roomIdentity:roomId});
function own(s,a,requested){const id=a.host?requested:a.teamId;fail(typeof id==='string'&&(!requested||id===requested)&&Object.hasOwn(s.teams,id),'仅本组或主持人指定组','FORBIDDEN');return id;}
function host(a){fail(a.host,'仅主持人','FORBIDDEN');}
function period(s,p){fail(Number.isInteger(p)&&p>=1&&p<=s.league.period,'仅已结算季度');return p;}
function withAudit(s,a,changes,action){const rev=s.rev+1;return {...s,...changes,rev,audit:[...s.audit,{seq:rev,at:new Date().toISOString(),period:s.league.period+1,actor:a.id,teamId:a.teamId||null,role:a.role||'HOST',action:'v5:'+action}]};}
function ensurePreProposal(s){fail(s.league.period<s.league.config.years*4&&!Object.values(s.teams).some(t=>t.proposal||t.submitted)&&!s.audit.some(x=>x.period===s.league.period+1&&x.action==='propose'),'赛季结束或已开始审批','CONFLICT');}
function ranked(rows,key){let prev=null,rank=0;return rows.filter(x=>Number.isFinite(x[key])).sort((a,b)=>b[key]-a[key]||a.teamId.localeCompare(b.teamId)).map((r,i)=>{if(r[key]!==prev)rank=i+1;prev=r[key];return {teamId:r.teamId,score:r[key],rank};});}
function boards(s,a){
 // Same authoritative original championship score. Separate boards never mutate the original winner.
 if(!a.host&&!s.championship)return {status:'not-published',period:s.league.period,boards:null};
 const r=C.calculate(s,true);if(r.status==='incomplete-season')return {...r,boards:null};
 const rows=r.rows;
 const stats=rows.map(t=>{let fast=0,served=0;const core=Object.fromEntries(CORE.map(k=>[k,{served:0,contribution:0}]));for(const h of s.league.history){const row=h.rows.find(x=>x.teamId===t.teamId);for(const b of row.byBusiness||[]){const c=b.revenueWan-b.costWan-b.depreciationWan;if(b.id==='fastbus'){fast+=c;served+=b.servedUnits;}if(Object.hasOwn(core,b.id)){core[b.id].served+=b.servedUnits;core[b.id].contribution+=c;}}}return {...t,eligible:s.league.teams.find(x=>x.id===t.teamId).status!=='exited',fastbusContribution:Math.round(fast*100)/100,fastbusServed:served,portfolio:Object.values(core).filter(x=>x.served>0&&x.contribution>0).length};});
 const award=(k,pred)=>{const v=stats.filter(x=>x.eligible&&pred(x));if(!v.length)return [];const m=Math.max(...v.map(x=>x[k]));return v.filter(x=>x[k]===m).map(x=>x.teamId).sort();};
 return {status:s.championship?'published':r.status,period:r.period,policy:r.policy,missingCount:r.missingCount,boards:{operating:ranked(rows,'businessScore'),team:ranked(rows,'teamScore'),combined:r.missingCount?[]:ranked(rows,'totalScore')},awards:{profit:award('profit',x=>x.profit>0),cashFlow:award('cashFlow',x=>x.cashFlow>0),fastbus:award('fastbusContribution',x=>x.fastbusServed>0&&x.fastbusContribution>0),portfolio:award('portfolio',x=>x.portfolio>0)},awardsStatus:s.championship?'published-reference':'host-preview',note:'复用原正式评分及权重；专项荣誉不额外计分，退出企业不参与专项奖；学员仅在原榜单发布后查看。'};
}
function view(s,key,{kind='status',teamId,p,code}={}){const a=G.authenticate(s,key),id=roomId(s),policy=s.v5TeachingPolicy;const deps={authenticate:G.authenticate,roomId:id,evidence:T.evidence};switch(kind){
 case 'status':return {actor:a,rev:s.rev,period:s.league.period,years:s.league.config.years,roomId:id,policy:policy??null,customerPolicy:customerPolicy.version,scorePolicy:s.scoringPolicy??C.policy(),scheduleRevision:s.teachingScheduleV5?.revision??0,scheduleIssued:s.teachingScheduleV5?Object.keys(s.teachingScheduleV5.issued).map(Number):[],note:'独立教学辅助不替代正式审批、结算、评分。'};
 case 'clock':return Clock.current(s);
 case 'parameters':host(a);return Param.preview(s);
 case 'schedule-preview':host(a);ensurePreProposal(s);return scheduler.preview(s,key,code??null);
 case 'event-preview':host(a);ensurePreProposal(s);return events.preview(s,key,code);
 case 'schedule':return s.teachingScheduleV5?events.view(s,key,p??s.league.period+1):null;
 case 'boards':return boards(s,a);
 case 'timeline':fail(policy,'主持人尚未锁定教学难度');return Difficulty.timeline(s,policy,id);
 case 'difficulty-event':fail(policy,'主持人尚未锁定教学难度');host(a);return Difficulty.previewEvent(s,key,G.authenticate,policy,id);
 case 'diagnosis':fail(policy,'主持人尚未锁定教学难度');return Difficulty.report(s,key,G.authenticate,policy,id,own(s,a,teamId));
 case 'takeover':fail(policy&&s.v5Takeover,'主持人尚未锁定教学难度');return Takeover.view(s,key,G.authenticate,s.v5Takeover,policy,id);
 case 'methods':return Methods.read(s,key,deps,period(s,p),own(s,a,teamId));
 case 'outcome':return Methods.outcome(s,key,deps,own(s,a,teamId));
 case 'health':return Health.read(s.league,own(s,a,teamId));
 case 'customer':return Customer.read(s,key,{...deps,policy:s.v5CustomerPolicy??customerPolicy},period(s,p),own(s,a,teamId));
 case 'budget-local':return Provider.summary(s,a,a.host?'host':'finance');
 default:throw Error('未知V5视图');}}
function transition(s,key,b){const a=G.authenticate(s,key);fail(b&&typeof b==='object'&&!Array.isArray(b)&&b.rev===s.rev,'赛局版本冲突','CONFLICT');const id=roomId(s),policy=s.v5TeachingPolicy;
 switch(b.action){
 case 'confirmParameters':host(a);return withAudit(s,a,{v5ParameterReview:Param.confirm(s,b,a)},b.action);
 case 'classroomClock':host(a);fail(policy,'主持人尚未锁定教学难度');return withAudit(s,a,{v5ClassroomClock:Clock.change(s,b)},b.action);
 case 'lockDifficulty':host(a);ensurePreProposal(s);fail(!policy&&!s.audit.some(x=>x.action==='propose'),'教学难度已锁定或已开始审批','CONFLICT');{const next=Difficulty.makePolicy(s,key,G.authenticate,{mode:b.mode,roomId:id,phaseForYear:Season.phaseForYear});return withAudit(s,a,{v5TeachingPolicy:next,v5Takeover:Takeover.init(s,key,G.authenticate,next,id),v5CustomerPolicy:structuredClone(customerPolicy)},b.action);}
 case 'issueSchedule':host(a);ensurePreProposal(s);{const store=s.teachingScheduleV5??scheduler.empty(s,key);return withAudit(s,a,{teachingScheduleV5:scheduler.issue(s,key,store,{confirm:b.confirm,storeRevision:b.storeRevision,fingerprint:b.fingerprint,eventCode:b.eventCode})},b.action);}
 case 'publishEvent':host(a);ensurePreProposal(s);return events.execute(s,key,{code:b.code,confirm:b.confirm,fingerprint:b.fingerprint});
 case 'publishDifficultyEvent':host(a);ensurePreProposal(s);fail(policy,'未锁定难度');{const e=Difficulty.previewEvent(s,key,G.authenticate,policy,id);fail(b.confirm===true&&e.canPropose&&b.policyHash===e.policyHash&&b.period===e.period,'需要确认有效事件预览','CONFLICT');return G.transition(s,key,{action:'event',rev:s.rev,expectedPeriod:e.period,event:e.event});}
 case 'takeover':fail(policy&&s.v5Takeover,'未锁定难度');return withAudit(s,a,{v5Takeover:Takeover.transition(s,key,G.authenticate,s.v5Takeover,policy,id,b.planAction)},b.action);
 default:throw Error('未知V5操作');}}
function gateway(options){if(!options)return null;const store=Provider.openStore(options.storePath);try{return Provider.createGateway({config:options.config,store,authorize:(s,k,role)=>{const a=G.authenticate(s,k.key);return {...a,allowed:role==='host'?a.host:!a.host,roomId:roomId(s),externalConsent:k.consent===true}},local:(s,a,role)=>Provider.summary(s,a,role),transport:options.transport});}catch(e){store.close();throw e;}}
module.exports={view,transition,boards,roomId,gateway};
