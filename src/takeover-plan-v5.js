'use strict';
const T=require('./season-teaching-v5');const clone=structuredClone;
const assert=(ok,m)=>{if(!ok)throw Error(m)};
const clean=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
function actor(s,k,auth){const a=auth(s,k);assert(a&&(a.host===true||a.teamId&&a.id&&a.role),'未认证');return a;}
function init(s,key,auth,policy,roomId){assert(actor(s,key,auth).host===true,'仅主持人');T.verify(s,policy,roomId);assert(s.league.period===0,'仅开局');return {schema:1,roomId,policyHash:policy.policyHash,rev:0,plans:{}};}
function check(s,book,policy,roomId){T.verify(s,policy,roomId);assert(book?.roomId===roomId&&book.policyHash===policy.policyHash&&Number.isInteger(book.rev),'接管账本不匹配');}
// Read-only evidence for approved first-year actions. A due date is not proof of completion.
function progress(s,plan,teamId){
 if(!plan||plan.status!=='submitted')return null;
 const through=Math.min(s.league.period,4),quarters=[];
 for(let p=1;p<=through;p++){
  const h=s.league.history?.[p-1],rows=h?.rows?.filter(r=>r.teamId===teamId)||[];
  assert(rows.length===1,'缺少或重复接管季度证据');
  const r=rows[0],i=r.statements?.incomeStatement,c=r.statements?.cashFlow,b=r.byBusiness?.filter(x=>x.id==='fastbus')||[];
  assert(b.length===1,'缺少或重复便民快巴证据');
  const fast=b[0],values=[i?.revenue,i?.netProfit,c?.operatingCashFlow,fast.revenueWan,fast.costWan,fast.depreciationWan,fast.servedUnits];
  assert(values.every(Number.isFinite),'接管季度财务证据不完整');
  const evidence={period:p,revenueWan:i.revenue,netProfitWan:i.netProfit,operatingCashFlowWan:c.operatingCashFlow,fastbus:{revenueWan:fast.revenueWan,contributionWan:Math.round((fast.revenueWan-fast.costWan-fast.depreciationWan)*100)/100,servedUnits:fast.servedUnits},financialCloseStatus:r.financialCloseAudit?.status??null};
  quarters.push({...evidence,evidenceHash:T.hash(evidence)});
 }
 return {planHash:plan.planHash,throughQuarter:through,quarters,actions:plan.actions.map((x,index)=>({index,ownerRole:x.ownerRole,dueQuarter:x.dueQuarter,metric:x.metric,target:x.target,status:x.dueQuarter>through?'not_due':plan.actionReviews?.[index]?.confirmation?'review_confirmed':plan.actionReviews?.[index]?'awaiting_confirmation':'review_required',evidenceHash:quarters[x.dueQuarter-1]?.evidenceHash??null,review:clone(plan.actionReviews?.[index]??null)})),notice:'经营证据只读；到期不等于完成，文本目标须由团队复盘确认，不自动评分。'};
}
function view(s,key,auth,book,policy,roomId){check(s,book,policy,roomId);const a=actor(s,key,auth);return a.host?{...clone(book),progressByTeam:Object.fromEntries(Object.entries(book.plans).map(([id,p])=>[id,progress(s,p,id)]))}:{roomId,rev:book.rev,plan:clone(book.plans[a.teamId]??null),progress:progress(s,book.plans[a.teamId],a.teamId)};}
function transition(s,key,auth,book,policy,roomId,action){check(s,book,policy,roomId);const a=actor(s,key,auth);assert(action?.rev===book.rev,'版本冲突');assert(!a.host,'主持人只读接管计划');const t=s.league.teams.find(t=>t.id===a.teamId);assert(t&&t.status!=='exited','企业不可操作');const n=clone(book),p=n.plans[a.teamId];if(['recordAction','confirmAction'].includes(action.type)){
  assert(p?.status==='submitted'&&p.planHash===action.planHash,'接管计划指纹不匹配');
  assert(Number.isInteger(action.index)&&action.index>=0&&action.index<p.actions.length,'行动编号非法');
  const task=p.actions[action.index],v=progress(s,p,a.teamId).actions[action.index];
  assert(v.status!=='not_due'&&v.evidenceHash===action.evidenceHash,'行动未到期或季度证据变化');
  assert(action.confirm===true,'须明确确认复盘操作');
  p.actionReviews??={};const old=p.actionReviews[action.index];
  if(action.type==='recordAction'){
   assert(a.role===task.ownerRole&&!old,'仅当前责任岗位首次记录');
   assert(['implemented','adapted','not_implemented'].includes(action.execution)&&clean(action.note,1000),'执行情况及证据说明非法');
   const record={actor:a.id,role:a.role,execution:action.execution,note:action.note.trim(),recordedAtPeriod:s.league.period,dueQuarter:task.dueQuarter,evidenceHash:v.evidenceHash,planHash:p.planHash,index:action.index};
   p.actionReviews[action.index]={...record,reviewHash:T.hash(record)};
  }else{
   assert(old&&!old.confirmation&&old.actor!==a.id&&['CEO','CFO','CMO','COO','STRATEGY'].includes(a.role),'须独立经营岗位确认且不可重复');
   assert(old.reviewHash===action.reviewHash&&old.evidenceHash===v.evidenceHash,'复盘记录已变化');
   assert(typeof action.agree==='boolean'&&clean(action.note,1000),'须明确确认意见与理由');
   old.confirmation={actor:a.id,role:a.role,agree:action.agree,note:action.note.trim(),period:s.league.period};
  }
  n.rev++;return n;
 }
 assert(s.league.period===0,'接管计划仅开局');const current=T.report(s,key,auth,policy,roomId);switch(action.type){case 'draft':{
 assert(a.role==='CEO','仅CEO起草');assert(!p||p.status==='draft','已提交计划不可覆盖');assert(action.evidenceHash===current.evidenceHash,'体检证据已变化');const x=action.plan;assert(x&&clean(x.diagnosis,1500)&&clean(x.strategy,1500)&&Array.isArray(x.actions)&&x.actions.length>=1&&x.actions.length<=8,'计划不完整');const actions=x.actions.map(v=>{assert(v&&clean(v.action,300)&&clean(v.metric,100)&&clean(v.target,100)&&['CEO','CFO','CMO','COO','HR','STRATEGY','DIGITAL','SERVICE'].includes(v.ownerRole)&&Number.isInteger(v.dueQuarter)&&v.dueQuarter>=1&&v.dueQuarter<=4,'行动项非法');assert(s.teams?.[a.teamId]?.members?.some(m=>m.role===v.ownerRole),'行动负责人岗位不存在');return {action:v.action.trim(),metric:v.metric.trim(),target:v.target.trim(),ownerRole:v.ownerRole,dueQuarter:v.dueQuarter};});const data={diagnosis:x.diagnosis.trim(),strategy:x.strategy.trim(),actions,evidenceHash:current.evidenceHash};n.plans[a.teamId]={...data,planHash:T.hash(data),status:'draft',author:a.id,reviews:[]};break;}
 case 'review':assert(p?.status==='draft'&&p.planHash===action.planHash&&p.evidenceHash===current.evidenceHash,'计划或证据已变化');assert(a.id!==p.author&&['CFO','COO','CMO','STRATEGY'].includes(a.role),'须本组独立经营岗位评审');assert(!p.reviews.some(r=>r.actor===a.id||r.role===a.role),'重复评审');assert(action.approve===true||action.approve===false,'须明确评审意见');p.reviews.push({actor:a.id,role:a.role,approve:action.approve});break;
 case 'submit':assert(a.role==='CEO'&&p?.status==='draft'&&p.planHash===action.planHash&&p.evidenceHash===current.evidenceHash,'CEO或计划状态非法');assert(p.reviews.length>=2&&p.reviews.every(r=>r.approve===true),'至少两岗位同意且无反对');p.status='submitted';break;
 default:throw Error('未知操作');}n.rev++;return n;}
module.exports={init,view,transition};
