'use strict';
// Independent teaching experiment, not a live-room mutation or equilibrium solver.
const catalog=require('./business-economics').CATALOG;
const businessPool=Object.fromEntries(catalog.businesses.map(x=>[x.id,x.marketPoolId]));
const G=require('./governance'),A=require('./advisors'),L=require('./league'),Q=require('./quarter-ai'),T=require('./teaching');
const core=['custom_mobility_brokerage','enterprise_commute','tourism_charter','study_tourism','airport_shuttle','fastbus'];
const round=x=>Math.round(x*100)/100;
// Opt-in isolated teaching experiment. A budget guard, not an estimate of service ROI.
function adaptiveServicePatch({mode,chosen,teamId,periodId,previous,balance,config,draft,event}){
 if(mode!=='adaptive-ai'||!['focused','balanced'].includes(chosen)||draft?.service!==1||previous?.teamId!==teamId||previous.financialCloseAudit?.periodId!==periodId||previous.financialCloseAudit?.status!=='reconciled')return null;
 const profit=previous.statements?.incomeStatement?.netProfit,cfo=previous.statements?.cashFlow?.operatingCashFlow,cash=balance?.cash,debt=balance?.debt,limit=config?.creditLimitWan,cp=config?.customerAssetPolicy?.commercial;
 if(!cp||![profit,cfo,cash,debt,limit,cp.serviceCostWan].every(Number.isFinite)||profit<=0||cfo<=0||cash<Math.max(500,debt*.25)||limit-debt<100||!Number.isFinite(event?.demand??1)||(event?.demand??1)<.8||cp.serviceCostWan<=0)return null;
 // Isolate service only; leave other investment decisions unchanged. Skip complex spending.
 const nonzero=x=>x&&Object.values(x).some(v=>v!==0);
 if(nonzero(draft.buy)||nonzero(draft.financeBuy)||nonzero(draft.leaseBuy)||nonzero(draft.networkInvestmentWan)||draft.innovationProposal||draft.intelOrders?.length||(draft.trainingWan??0)!==0||(draft.aiInvestment??0)!==0)return null;
 const marketing=draft.marketingExtraWan??0;
 if(!Number.isFinite(marketing)||marketing<0||marketing>cp.maxMarketingWan)return null;
 const extra=round(.1*cp.serviceCostWan),budget=Math.min(profit*.1,cfo*.1,cash-Math.max(500,cash*.8)-marketing);
 if(extra<=0||extra>budget)return null;
 return {service:1.1};
}
function run({config,snapshot,periods=12,events={},modes=Q.STRATEGIES.map(x=>x.id),captureFairness=false,captureFastbusDiagnostics=false,fastbusTrial=null,adaptiveServiceTrial=false}={}){
 if(typeof adaptiveServiceTrial!=='boolean'||adaptiveServiceTrial&&(fastbusTrial||modes.filter(m=>m==='adaptive-ai').length!==1))throw Error('adaptive service trial requires one adaptive strategy and no other trial');
 if(modes.length!==8||modes.some(m=>!Q.STRATEGIES.some(x=>x.id===m)))throw Error('需要八组有效经营策略');
 let {state:s,credentials:c}=G.create({config,snapshot});
 if(!Number.isInteger(periods)||periods<1||periods>s.league.config.years*4)throw Error('实验季度数无效');
 const records=[],fastbusDiagnostics=[];
 if(fastbusTrial){if(!modes.includes(fastbusTrial.strategy))throw Error('trial strategy missing');require('./fastbus-teaching-trial-v5').trialPatch({trial:fastbusTrial,config:s.league.config,snapshot:s.league.snapshot,draft:{weights:{}},mode:fastbusTrial.strategy});}
 for(let p=1;p<=periods;p++){
  if(events[p])s=G.transition(s,c.host,{action:'event',event:events[p]});
  const choices=[];
  for(const [i,t] of c.teams.entries()){
   if(s.teams[t.teamId].submitted?.period===p)continue;
   const key=t.members[0].token,lt=s.league.teams.find(x=>x.id===t.teamId);
   let chosen='crisis-protected-default',serviceTrialApplied=false;
   if(lt.crisisPhase==='normal'){
    const r=A.analyze(s,key,'bot',modes[i]),a=r.proposal;
    s=G.transition(s,key,{action:'acceptAIPlan',mode:a.mode,revision:a.revision,expectedPeriod:p,fingerprint:a.fingerprint});chosen=r.strategyTrace.chosen;
    if(adaptiveServiceTrial){const prior=s.league.history.at(-1),patch=adaptiveServicePatch({mode:modes[i],chosen,teamId:t.teamId,periodId:prior?.periodId,previous:prior?.rows.find(r=>r.teamId===t.teamId),balance:lt.balance,config:s.league.config,draft:s.teams[t.teamId].draft,event:s.event});if(patch){s=G.transition(s,key,{action:'edit',revision:s.teams[t.teamId].revision,patch});serviceTrialApplied=true;}}
    if(fastbusTrial){const patch=require('./fastbus-teaching-trial-v5').trialPatch({trial:fastbusTrial,config:s.league.config,snapshot:s.league.snapshot,draft:s.teams[t.teamId].draft,mode:modes[i]});if(patch){s=G.transition(s,key,{action:'edit',revision:s.teams[t.teamId].revision,patch});chosen+=':fastbus-teaching-trial';}}
   }
   s=G.transition(s,key,{action:'propose',revision:s.teams[t.teamId].revision,reason:'教学实验：模拟成员审批，非真人评价'});
   const h=s.teams[t.teamId].proposal.hash;
   for(const m of t.members.slice(0,G.voteMinimum(s,s.teams[t.teamId])))s=G.transition(s,m.token,{action:'vote',hash:h,approve:true});
   s=G.transition(s,key,{action:'submit',hash:h});choices.push({teamId:t.teamId,mode:modes[i],chosen,planHash:L.hash(s.teams[t.teamId].submitted.plan),...(adaptiveServiceTrial?{serviceTrialApplied,service:s.teams[t.teamId].submitted.plan.service}:{})});
  }
  s=G.transition(s,c.host,{action:'settle',rev:s.rev});
  const h=s.league.history.at(-1);
  if(captureFastbusDiagnostics)fastbusDiagnostics.push({period:p,teams:h.rows.map(r=>({teamId:r.teamId,metrics:require('./fastbus-diagnostics-v5').quarter(h,r)}))});
  records.push({period:p,choices,pools:h.pools,teams:h.rows.map(r=>({teamId:r.teamId,profitWan:r.statements.incomeStatement.netProfit,cashWan:r.statements.balanceSheet.cash,closeStatus:r.financialCloseAudit.status,...(r.managementMetrics?.customerCommercial?{customerCommercial:r.managementMetrics.customerCommercial}:{}),marketShares:h.pools.map(pool=>{const units=h.results.filter(x=>x.teamId===r.teamId&&businessPool[x.businessId]===pool.poolId).reduce((n,x)=>n+x.poolUnits,0);return {poolId:pool.poolId,units,sharePct:pool.served?round(units/pool.served*100):null};}),businesses:core.map(id=>{const b=r.byBusiness.find(x=>x.id===id);return {id,servedUnits:b?.servedUnits??0,revenueWan:b?.revenueWan??0,contributionWan:b?round(b.revenueWan-b.costWan-b.depreciationWan):0};})}))});
 }
 const finalEvidence=captureFairness?fairnessEvidence(s,modes):undefined;
 return {...(adaptiveServiceTrial?{adaptiveServiceTrial:true,adaptiveServiceAppliedQuarters:records.filter(r=>r.choices.some(c=>c.serviceTrialApplied)).length}:{}),...(fastbusTrial?{fastbusTrial:structuredClone(fastbusTrial)}:{}),...(captureFairness?{finalEvidence}:{}),...(captureFastbusDiagnostics?{fastbusDiagnostics}:{}),source:'isolated-governance-teaching-experiment',periods:s.league.period,modes,records,summary:L.summary(s.league),cumulativeThrough:s.transactions.cumulativeBook.through,limitations:['模拟成员投票，不是实际人员能力评价','无自然交易或真人操作，不是博弈均衡或预测','每组只使用自身历史与公开市场，策略响应经真实共享市场结算']};
}
function fairnessEvidence(s,modes){
 if(s.league.period!==s.league.config.years*4)throw Error('公平性须完整赛季');
 const score=require('./championship').calculate(s,true),summ=L.summary(s.league);return {parameterHash:s.league.parameterHash,scoringHash:L.hash(score.policy),teams:s.league.teams.map((t,i)=>{const rows=s.league.history.map(h=>h.rows.find(r=>r.teamId===t.id)),businesses=Object.fromEntries(catalog.businesses.map(b=>{const rr=rows.flatMap(r=>r.byBusiness.filter(x=>x.id===b.id));return [b.id,{revenueWan:round(rr.reduce((n,x)=>n+x.revenueWan,0)),contributionWan:round(rr.reduce((n,x)=>n+x.revenueWan-x.costWan-x.depreciationWan,0)),servedUnits:rr.reduce((n,x)=>n+x.servedUnits,0)}];})),ticketRevenueWan=round(catalog.businesses.filter(b=>b.revenuePolicy==='ticket_gross').reduce((n,b)=>n+businesses[b.id].revenueWan,0)),newBusinessRevenueWan=round(catalog.businesses.filter(b=>b.revenuePolicy!=='ticket_gross').reduce((n,b)=>n+businesses[b.id].revenueWan,0)),total=summ.teams.find(r=>r.teamId===t.id),quarterRevenueReconciliation=rows.map((r,i)=>({period:i+1,statementWan:r.statements.incomeStatement.revenue,businessWan:round(r.byBusiness.reduce((n,b)=>n+b.revenueWan,0)),roundingWan:round(r.statements.incomeStatement.revenue-r.byBusiness.reduce((n,b)=>n+b.revenueWan,0))})),revenueRoundingWan=round(quarterRevenueReconciliation.reduce((n,r)=>n+r.roundingWan,0));return {seat:t.id,strategy:modes[i],score:score.rows.find(r=>r.teamId===t.id).businessScore,status:t.status==='exited'?'exited':t.crisisPhase==='normal'?'active':'protected',profitWan:total.profitWan,cashWan:total.cash,businesses,ticketRevenueWan,newBusinessRevenueWan,revenueWan:total.revenueWan,revenueRoundingWan,quarterRevenueReconciliation,fastbusIncludedInNewBusiness:false};})};
}
function review(s,teamId){const p=s.league.period;if(!p)return null;const e=T.evidence(s,teamId,p),t=s.teams[teamId],d=s.reviews.find(x=>x.period===p)?.decisions.find(x=>x.teamId===teamId),count=t.reflections.filter(x=>x.period===p).length;
 return {period:p,businesses:e.businesses.filter(b=>core.includes(b.id)),finance:e.finance,approval:{available:!!d&&d.proposal.hash!=='AUTO-EXITED',votes:d&&d.proposal.hash!=='AUTO-EXITED'?Object.values(d.proposal.votes||{}).filter(Boolean).length:null},reflection:{submitted:count,members:t.members.length},questions:['战略：哪些业务贡献变化值得验证？','财务：利润与经营现金流为何不同？','市场：同池成交份额是否与价格、服务或容量相关？','运营：是否存在闲置运力或能源约束？','协作：团队是否记录不同意见与决策依据？','复盘：下一季可验证的行动假设是什么？'],warning:'只提供本企业已结算事实与讨论问题；不自动给个人或团队评分，不推断因果'};
}
module.exports={run,review,adaptiveServicePatch};
