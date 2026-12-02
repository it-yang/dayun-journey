'use strict';
// Read-only proposal, not an approval, cash transfer, tax assessment or journal.
// Initial holderId may equal companyId: identity must be resolved before posting.
function reject(code,message){throw Object.assign(Error(message),{code});}
function cents(n,label,signed=false){
 const v=Math.round(n*100);
 if(typeof n!=='number'||!Number.isFinite(n)||!Number.isSafeInteger(v)||Math.abs(n*100-v)>1e-6||(!signed&&v<0))reject('DIVIDEND_AMOUNT_INVALID',label+'金额必须为有效的万元两位小数');
 return BigInt(v);
}
const wan=n=>Number(n)/100;
function preview({league,capitalState,companyId,amountWan,capTableRevision}={}){
 if(!/^T[1-8]$/.test(companyId??''))reject('DIVIDEND_COMPANY_INVALID','必须选择参赛企业');
 const team=league?.teams?.find(t=>t.id===companyId),company=capitalState?.companies?.[companyId],table=capitalState?.capTables?.[companyId];
 if(!team||team.status==='exited'||company?.status!=='active'||table?.companyId!==companyId)reject('DIVIDEND_COMPANY_INVALID','企业或股权表不可用');
 if(!Number.isInteger(table.revision)||table.revision!==capTableRevision)reject('DIVIDEND_STALE','股权版本变化，重新预览');
 if(!Number.isInteger(league.period)||league.period<1||!Array.isArray(league.history)||league.history.length!==league.period)reject('DIVIDEND_CLOSE_UNVERIFIED','需要已结算季度');
 const rows=league.history.at(-1)?.rows?.filter(r=>r.teamId===companyId);
 if(rows?.length!==1||rows[0].financialCloseAudit?.status!=='reconciled')reject('DIVIDEND_CLOSE_UNVERIFIED','缺少唯一已关账法人记录');
 const bs=team.balance,posted=rows[0].statements?.balanceSheet;
 if(!bs||!posted)reject('DIVIDEND_CLOSE_UNVERIFIED','缺少财务底稿');
 const cash=cents(bs.cash,'现金'),retained=cents(bs.retainedEarnings,'留存收益',true);
 for(const key of ['cash','retainedEarnings','totalAssets','totalLiabilities','shareCapital','otherEquity','totalEquity']){
  if(cents(bs[key],key,true)!==cents(posted[key],key,true))reject('DIVIDEND_CLOSE_UNVERIFIED','法人余额与关账报表不一致');
 }
 if(cents(company.cash,'资本现金')!==cash||cents(company.totalAssets,'资本资产')!==cents(bs.totalAssets,'资产')||cents(company.totalLiabilities,'资本负债')!==cents(bs.totalLiabilities,'负债'))reject('DIVIDEND_CLOSE_UNVERIFIED','资本台账与法人余额不一致');
 const amount=cents(amountWan,'拟分配金额'),limit=retained>0n?(cash<retained?cash:retained):0n;
 if(amount<=0n||amount>limit)reject('DIVIDEND_LIMIT','拟分配金额须为正且不得超过现金与留存收益上限');
 const holders=table.holders;
 if(!Array.isArray(holders)||!holders.length||holders.some(h=>!h||typeof h.holderId!=='string'||!h.holderId.trim())||new Set(holders.map(h=>h.holderId)).size!==holders.length)reject('DIVIDEND_CAP_TABLE_INVALID','股东身份不完整或重复');
 const split=holders.map(h=>{
  const weight=cents(h.sharesPct,'持股比例');
  if(weight<=0n||weight>10000n)reject('DIVIDEND_CAP_TABLE_INVALID','持股比例非法');
  const raw=amount*weight;
  return {holderId:h.holderId,weight,paid:raw/10000n,remainder:raw%10000n};
 });
 if(split.reduce((n,h)=>n+h.weight,0n)!==10000n)reject('DIVIDEND_CAP_TABLE_INVALID','持股比例合计必须为100%');
 let left=amount-split.reduce((n,h)=>n+h.paid,0n);
 split.sort((a,b)=>a.remainder===b.remainder?(a.holderId<b.holderId?-1:1):a.remainder>b.remainder?-1:1);
 for(const h of split){if(!left)break;h.paid++;left--;}
 if(left!==0n||split.reduce((n,h)=>n+h.paid,0n)!==amount)reject('DIVIDEND_ALLOCATION_MISMATCH','分配总额不守恒');
 return {status:'preview_only',companyId,period:league.period,capTableRevision,amountWan,upperBoundWan:wan(limit),projectedCashWan:wan(cash-amount),projectedRetainedEarningsWan:wan(retained-amount),allocations:split.map(h=>({holderId:h.holderId,sharesPct:wan(h.weight),amountWan:wan(h.paid),recipientStatus:h.holderId===companyId?'founder_identity_unresolved':capitalState.companies?.[h.holderId]?'registered_company_requires_review':'recipient_identity_unresolved'})),postingAllowed:false,notice:'教学算术上限非可分配利润法律审核；须另行确认股东收款身份、审批、储备、危机限制、税费及集团抵销。'};
}
// Read-only member endpoint: company identity always derives from authenticated role.
function ownContext(state,key){
 const actor=require('./governance').authenticate(state,key);
 if(actor.host||!['CEO','CFO'].includes(actor.role))reject('FORBIDDEN','仅本组CEO或CFO可进行股利预审');
 const table=state.transactions?.capitalState?.capTables?.[actor.teamId];
 if(!table||!Number.isSafeInteger(table.revision))reject('DIVIDEND_CAP_TABLE_INVALID','股权表不可用');
 return {companyId:actor.teamId,period:state.league.period,rev:state.rev,capTableRevision:table.revision,postingAllowed:false};
}
function ownPreview(state,key,b){
 const ctx=ownContext(state,key);
 if(!b||Array.isArray(b)||Object.keys(b).some(k=>!['amountWan','period','rev','capTableRevision'].includes(k)))reject('DIVIDEND_REQUEST_INVALID','预审请求字段非法');
 if(b.period!==ctx.period||b.rev!==ctx.rev||b.capTableRevision!==ctx.capTableRevision)reject('CONFLICT','经营或股权版本变化，请重新读取');
 return preview({league:state.league,capitalState:state.transactions.capitalState,companyId:ctx.companyId,amountWan:b.amountWan,capTableRevision:ctx.capTableRevision});
}
module.exports={preview,ownContext,ownPreview};
