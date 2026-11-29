'use strict';
// Teaching-only cohort-equivalent ledger. No identity, no demand or accounting mutation.
const {IDS,hash}=require('./season-teaching-v5');
const fail=(ok,msg)=>{if(!ok)throw Error(msg)};
const finite=Number.isFinite, nonneg=x=>finite(x)&&x>=0;
const round=x=>Math.round(x*1e6)/1e6;
const sum=a=>a.reduce((n,x)=>n+x,0);
const has=(o,k)=>Object.hasOwn(o,k);
function validate(p){
 fail(p&&typeof p.version==='string'&&p.version&&p.source==='teaching-assumption','明确教学假设来源与版本');
 fail(Number.isInteger(p.horizonQuarters)&&p.horizonQuarters>=1&&p.horizonQuarters<=40&&nonneg(p.quarterDiscountRate)&&p.quarterDiscountRate<=1,'预测期限或折现率无效');
 fail(p.businesses&&Object.keys(p.businesses).length===IDS.length&&IDS.every(id=>has(p.businesses,id)),'11类业务参数必须齐全');
 for(const id of IDS){const b=p.businesses[id];fail(b&&finite(b.unitsPerEquivalent)&&b.unitsPerEquivalent>=1&&finite(b.retentionRate)&&b.retentionRate>=0&&b.retentionRate<=1,'客户当量参数非法 '+id);}
 return p;
}
function authorize(s,key,deps,requested){const a=deps.authenticate(s,key);fail(a&&(a.host===true||a.teamId&&a.id),'未认证');const id=a.host?requested:a.teamId;fail(typeof id==='string'&&(!requested||requested===id)&&s.league.teams.some(t=>t.id===id),'仅本组或主持人指定组');return id;}
function marketing(row){const value=(row.managementMetrics?.customerCommercial??row.commercial)?.marketingExtraWan; if(value===undefined||value===null)return null;fail(nonneg(value),'实际追加营销费用非法');return value;}
// Allocate cents of 10k Yuan (= 100 Yuan) exactly to positive revenue; preserve unallocated expense.
function allocateMarketing(wan,businesses){if(wan===null)return {allocated:Object.fromEntries(IDS.map(id=>[id,null])),unallocatedWan:null};const cents=Math.round(wan*100);fail(Math.abs(wan*100-cents)<1e-6&&Number.isSafeInteger(cents),'营销费用精度须与财务账一致');const total=sum(businesses.map(b=>b.revenueWan));if(!total)return {allocated:Object.fromEntries(IDS.map(id=>[id,0])),unallocatedWan:wan};const parts=businesses.map(b=>{const x=cents*b.revenueWan/total;return {id:b.id,n:Math.floor(x),r:x-Math.floor(x)};});let left=cents-sum(parts.map(x=>x.n));for(const p of [...parts].sort((a,b)=>b.r-a.r||a.id.localeCompare(b.id)))if(left>0){p.n++;left--;}return {allocated:Object.fromEntries(parts.map(p=>[p.id,p.n/100])),unallocatedWan:0};}
function read(s,key,deps,period,requested){
 const id=authorize(s,key,deps,requested),l=s.league,rates=l.config.customerAssetPolicy?.retentionFeedback?.rates,p=validate(rates?{...deps.policy,businesses:Object.fromEntries(Object.entries(deps.policy.businesses).map(([k,b])=>[k,{...b,retentionRate:rates[k]}]))}:deps.policy);fail(typeof deps.roomId==='string'&&deps.roomId,'缺少服务器赛局ID');
 fail([5,8,10].includes(l.config.years)&&Number.isInteger(period)&&period>=1&&period<=l.period&&period<=l.config.years*4,'仅已结算季度');
 const history=[];let prev=null;
 for(let q=1;q<=period;q++){
  const h=l.history[q-1];fail(h&&h.periodId===`Y${Math.ceil(q/4)}Q${(q-1)%4+1}`,'历史季度缺失或错序');const matches=h.rows.filter(r=>r.teamId===id);fail(matches.length===1,'缺少或重复本组结算');const row=matches[0];const bs=row.byBusiness;
  fail(Array.isArray(bs)&&bs.length===IDS.length&&IDS.every(k=>bs.filter(b=>b.id===k).length===1),'业务缺失或重复');
  for(const b of bs){fail(typeof b.active==='boolean'&&Number.isSafeInteger(b.servedUnits)&&b.servedUnits>=0&&nonneg(b.revenueWan)&&nonneg(b.costWan)&&nonneg(b.depreciationWan)&& (b.active||b.servedUnits===0&&b.revenueWan===0),'业务结算非法 '+b.id);}
  const m=marketing(row),allocation=allocateMarketing(m,bs);
  const horizon=Math.min(p.horizonQuarters,l.config.years*4-q+1);
  const businesses=IDS.map(k=>{const b=bs.find(b=>b.id===k),policy=p.businesses[k],old=prev?.find(x=>x.id===k),active=b.servedUnits/policy.unitsPerEquivalent,prior=old?.activeEquivalent??null;
   const retained=prior===null?null:Math.min(active,prior*policy.retentionRate),newEq=retained===null?null:active-retained,churn=retained===null?null:prior-retained;
   const contribution=b.revenueWan-b.costWan-b.depreciationWan,per=active>0?contribution*10000/active:null,allocated=allocation.allocated[k];
   const cac=allocated!==null&&newEq>0?allocated*10000/newEq:null;
   const value=per===null?null:sum(Array.from({length:horizon},(_,t)=>per*Math.pow(policy.retentionRate/(1+p.quarterDiscountRate),t)));
   const reputation=(row.managementMetrics?.customerAssets??row.customerAssets)?.find(x=>x.id===k)?.closingIndex;
   return {id:k,active:b.active,servedUnits:b.servedUnits,revenueWan:b.revenueWan,directContributionWan:round(contribution),unitsPerEquivalent:policy.unitsPerEquivalent,assumedRetentionRate:policy.retentionRate,priorEquivalent:prior,activeEquivalent:active,retainedEquivalent:retained,newEquivalent:newEq,churnEquivalent:churn,modeledRetentionRate:prior>0?retained/prior:null,allocatedExtraMarketingWan:allocated,cacProxyYuan:cac===null?null:round(cac),contributionPerEquivalentYuan:per===null?null:round(per),clvGrossProxyYuan:value===null?null:round(value),clvNetOfAllocatedCACProxyYuan:value===null||cac===null?null:round(value-cac),forecastQuarters:horizon,reputationIndex:finite(reputation)&&reputation>=0&&reputation<=1?reputation:null};
  });
  const last=history.at(-1),contributionWan=round(sum(businesses.map(b=>b.directContributionWan)));
  const entry={period:q,periodId:h.periodId,extraMarketingWan:m,unallocatedExtraMarketingWan:allocation.unallocatedWan,businesses,marketingObservation:{directContributionWan:contributionWan,changeFromPriorWan:last?round(contributionWan-last.marketingObservation.directContributionWan):null,spendChangeWan:last&&last.extraMarketingWan!==null&&m!==null?round(m-last.extraMarketingWan):null,incrementalROI:null,notice:'前后变化不是受控实验；无可信对照不计算增量ROI'},marketingEfficiency:{directContributionPerExtraMarketingYuan:m>0?round(sum(businesses.map(b=>b.directContributionWan))/m):null,notice:'当期直接贡献/追加营销费，仅描述比例，不是营销增量ROI'}};
  history.push(entry);prev=businesses;
 }
 const body={roomId:deps.roomId,teamId:id,parameterHash:l.parameterHash,policyVersion:p.version,policyHash:hash(p),period,history,readOnly:true,limitations:['模拟客户当量=成交单位/假设频次，不是真实去重客户；不跨业务汇总','首期无客户历史，不推断新客或留存；后续为假设下的存量分解','追加营销费用按确认收入比例教学分摊，不代表真实渠道归因；缺失费用留空','CLV按本期直接贡献、假设留存、折现及赛季剩余期限预测，不是账面资产或企业净利润','便民快巴票务独立，仅分析已确认收入，不增记收入、费用或市场需求']};return {...body,evidenceHash:hash(body)};
}
module.exports={validate,allocateMarketing,read};
