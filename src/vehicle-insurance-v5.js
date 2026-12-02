'use strict';
// Teaching-only prior-quarter exposure model; no actual claim data.
const crypto=require('node:crypto'),{matchesJournal}=require('./group-interest-source-v5');
const cents=x=>Math.round(x*100), wan=x=>x/100;
function validate(p){if(p===undefined)return;if(!p||typeof p!=='object'||Array.isArray(p)||typeof p.seed!=='string'||!p.seed||p.seed.length>100)throw Error('insurancePolicy seed invalid');if(p.payoutLagQuarters!==undefined&&![0,1].includes(p.payoutLagQuarters))throw Error('insurancePolicy.payoutLagQuarters invalid');
 for(const [k,min,max] of [['accidentProbabilityPer10000Km',0,1],['lossWan',0.01,500],['deductibleWan',0,500],['coverageRate',0,1],['claimLimitWan',0,500]])if(!Number.isFinite(p[k])||p[k]<min||p[k]>max)throw Error('insurancePolicy.'+k+' invalid');return p;}
function prepare(vehicles,p,period){const blocked=new Set(),claims=[],renewals=[];if(!p)return {blocked,claims,renewals,lossWan:0,recoveryWan:0};
 let loss=0,recovery=0;for(const v of vehicles){const h=v.lifecycle;const covered=v.insuranceAnnualYuan>0;const ins=h.insurance??={validThrough:0,claims:0,lastQuarterKm:0};if(!Number.isSafeInteger(ins.validThrough)||ins.validThrough<0||!Number.isSafeInteger(ins.claims)||ins.claims<0||!Number.isFinite(ins.lastQuarterKm)||ins.lastQuarterKm<0)throw Error('invalid insurance state');
 if(covered&&ins.validThrough<period){ins.validThrough=period+3;renewals.push({vehicleId:v.id,validFrom:period,validThrough:ins.validThrough,premiumPolicy:'existing-quarterly-insurance-direct-cost-no-extra-charge'});}
 const probability=ins.lastQuarterKm>0?1-(1-p.accidentProbabilityPer10000Km)**(ins.lastQuarterKm/10000):0;const draw=crypto.createHash('sha256').update(JSON.stringify([p.seed,v.id,period])).digest().readUInt32BE(0)/2**32;
 if(draw>=probability)continue;blocked.add(v.id);const l=cents(p.lossWan),r=covered?Math.min(l,cents(p.claimLimitWan),Math.round(Math.max(0,l-cents(p.deductibleWan))*p.coverageRate)):0;loss+=l;recovery+=r;ins.claims++;claims.push({vehicleId:v.id,period,exposureKm:ins.lastQuarterKm,covered,lossWan:wan(l),recoveryWan:wan(r),netLossWan:wan(l-r),downtime:'one-modeled-quarter'});
 }return {blocked,claims,renewals,lossWan:wan(loss),recoveryWan:wan(recovery)};}
function close(vehicles,p,ledger,prepared){if(!p)return null;const byId=new Map(ledger.rows.map(r=>[r.vehicleId,r]));if(byId.size!==ledger.rows.length)throw Error('duplicate insurance mileage evidence');for(const v of vehicles){const km=byId.has(v.id)?byId.get(v.id).km:0;if(!Number.isFinite(km)||km<0||!v.lifecycle?.insurance)throw Error('invalid insurance mileage evidence');if(prepared.blocked.has(v.id)&&km!==0)throw Error('accident vehicle operated');}for(const v of vehicles)v.lifecycle.insurance.lastQuarterKm=byId.get(v.id)?.km??0;return {source:'teaching-prior-quarter-exposure-not-actual-claims',lossWan:prepared.lossWan,recoveryWan:prepared.recoveryWan,netLossWan:wan(cents(prepared.lossWan)-cents(prepared.recoveryWan)),blockedVehicles:prepared.blocked.size,claims:prepared.claims,renewals:prepared.renewals,postingPolicy:'gross-nonoperating-expense-and-income-same-quarter-cash'};}
// Claim entitlement belongs to the company at the accident date, never to a transferred vehicle.
function timing(insurance,policy,prior,openingReceivableWan,period){
 if(policy?.payoutLagQuarters!==1)return null;
 const validAmount=x=>Number.isFinite(x)&&x>=0&&Number.isSafeInteger(cents(x))&&Math.abs(x*100-cents(x))<1e-6;
 if(!Number.isSafeInteger(period)||period<1||period>=Number.MAX_SAFE_INTEGER)throw Error('insurance timing period invalid');
 if(!insurance||!validAmount(insurance.recoveryWan)||!Array.isArray(insurance.claims)||insurance.claims.some(c=>!c||!validAmount(c.recoveryWan)||typeof c.vehicleId!=='string'||!c.vehicleId.trim()))throw Error('insurance timing source missing or invalid');
 if(new Set(insurance.claims.map(c=>c.vehicleId)).size!==insurance.claims.length)throw Error('insurance duplicate claim');
 if(period>1&&!prior)throw Error('insurance timing prior quarter missing');
 const pending=prior?.closingClaimReceivableWan??0;
 if(!validAmount(openingReceivableWan)||!validAmount(pending)||cents(pending)>cents(openingReceivableWan)||prior&&prior.period!==period-1)throw Error('insurance timing opening receivable mismatch');
 const recognized=cents(insurance.recoveryWan);
 if(recognized<0)throw Error('insurance recovery invalid');
 const claims=insurance.claims.filter(c=>c.recoveryWan>0).map(c=>({vehicleId:c.vehicleId,originPeriod:period,duePeriod:period+1,amountWan:c.recoveryWan}));
 if(claims.reduce((n,c)=>n+cents(c.amountWan),0)!==recognized)throw Error('insurance claim total mismatch');
 if(prior&&(!Array.isArray(prior.outstandingClaims)||prior.outstandingClaims.some(c=>!c||c.duePeriod!==period||c.originPeriod!==period-1||!validAmount(c.amountWan)||c.amountWan<=0||typeof c.vehicleId!=='string'||!c.vehicleId.trim())||new Set(prior.outstandingClaims.map(c=>c.vehicleId)).size!==prior.outstandingClaims.length||prior.outstandingClaims.reduce((n,c)=>n+cents(c.amountWan),0)!==cents(pending)))throw Error('insurance prior claim mismatch');
 return {period,openingClaimReceivableWan:pending,recognizedRecoveryWan:wan(recognized),cashCollectedWan:pending,closingClaimReceivableWan:wan(recognized),outstandingClaims:claims,collectedClaims:structuredClone(prior?.outstandingClaims??[]),postingPolicy:'one-quarter-lag; current accrual next-quarter cash; teaching only'};
}
function postedClaim(journals,teamId,periodId,kind,amount,debit,credit){
 const id=`OP:${periodId}:${teamId}:insurance-${kind}`;
 const rows=journals.filter(j=>j.id===id);
 if(amount===0)return rows.length===0;
 if(rows.length!==1||rows[0].source!=='modeled-operating-quarter'||rows[0].moneyUnit!=='万元')return false;
 return matchesJournal(rows,id,periodId,[
  {teamId,account:debit,side:'debit',amount},
  {teamId,account:credit,side:'credit',amount}
 ]);
}
// Read-only, company-scoped teaching disclosure. The current liquidation guard requires receivables to be collected first;
// anomalous legacy exit evidence must never invent insurer cash collection.
function disclosure(league,teamId,journals){
 const team=league.teams.find(t=>t.id===teamId);
 if(!team||league.config.lifecyclePolicy?.insurance?.payoutLagQuarters!==1)return null;
 const insuranceJournals=Array.isArray(journals)?journals.filter(j=>typeof j?.id==='string'&&/^OP:[^:]+:[^:]+:insurance-(?:recovery|collection)$/.test(j.id)):null;
 const periods=[];let prior=null,chainValid=true;
 const claimKey=x=>JSON.stringify(x.map(c=>[c.vehicleId,c.originPeriod,c.duePeriod,c.amountWan]).sort((a,b)=>a[0].localeCompare(b[0])));
 for(const [index,h] of league.history.entries()){
  const periodId=`Y${Math.floor(index/4)+1}Q${index%4+1}`;
  const companyRows=Array.isArray(h?.rows)?h.rows.filter(r=>r?.teamId===teamId):[];
  if(h?.periodId!==periodId||index>=league.config.years*4||companyRows.length!==1){
   chainValid=false;periods.push({periodId,status:'review_required'});continue;
  }
  const row=companyRows[0],v=row.lifecycleSummary?.insurance?.timing;
  if(!v){if(row.exited&&chainValid&&prior?.closingClaimReceivableWan===0)continue;chainValid=false;periods.push({periodId,status:'review_required'});continue;}
  const guard=require('./financial-evidence-guard-v5');
  const verified=guard.insuranceTiming(v,prior,index+1)&&guard.claimSource(row.lifecycleSummary.insurance,v,index+1)&&row.financialCloseAudit?.status==='reconciled'&&[v.openingClaimReceivableWan,v.recognizedRecoveryWan,v.cashCollectedWan,v.closingClaimReceivableWan].every(n=>Number.isFinite(n)&&n>=0)&&cents(v.openingClaimReceivableWan)+cents(v.recognizedRecoveryWan)-cents(v.cashCollectedWan)===cents(v.closingClaimReceivableWan)&&v.period===index+1;
  let sourceVerified=false;
  if(verified&&chainValid)try{const expected=timing(row.lifecycleSummary.insurance,league.config.lifecyclePolicy.insurance,prior,v.openingClaimReceivableWan,index+1);sourceVerified=['openingClaimReceivableWan','recognizedRecoveryWan','cashCollectedWan','closingClaimReceivableWan'].every(k=>expected[k]===v[k])&&claimKey(expected.outstandingClaims)===claimKey(v.outstandingClaims)&&claimKey(expected.collectedClaims)===claimKey(v.collectedClaims);}catch{/* Missing or inconsistent claim-level history cannot certify collection. */}
  const posted=sourceVerified&&insuranceJournals
   &&postedClaim(insuranceJournals,teamId,h.periodId,'recovery',v.recognizedRecoveryWan,'AccountsReceivable','InsuranceRecovery')
   &&postedClaim(insuranceJournals,teamId,h.periodId,'collection',v.cashCollectedWan,'Cash','AccountsReceivable');
  if(!posted){chainValid=false;periods.push({periodId:h.periodId,status:'review_required'});continue;}
  const disposed=row.exited===true&&v.closingClaimReceivableWan>0,ar=row.statements?.balanceSheet?.accountsReceivable;
  if(!Number.isFinite(ar)||ar<0||!Number.isSafeInteger(cents(ar))||Math.abs(ar*100-cents(ar))>=1e-6||(!disposed&&cents(v.closingClaimReceivableWan)>cents(ar))){chainValid=false;periods.push({periodId:h.periodId,status:'review_required',closingWan:null});continue;}
  prior=v;
  const status=disposed?'aggregate_disposal_unverified':v.closingClaimReceivableWan===0?'no_pending_claim':index+1===league.config.years*4?'pending_after_season':'awaiting_next_quarter';
  if(disposed)chainValid=false;
  periods.push({periodId:h.periodId,status,openingWan:v.openingClaimReceivableWan,recognizedWan:v.recognizedRecoveryWan,collectedWan:v.cashCollectedWan,preLiquidationClaimWan:v.closingClaimReceivableWan,closingWan:disposed||status==='review_required'?null:v.closingClaimReceivableWan});
 }
 return {teamId,periods,notice:'教学保险归属明细，按本组主账核对确认与到账；清算前须先结清应收；异常旧退出记录的分项回款待核验；赛季结束不预记下一季到账。'};
}
module.exports={validate,prepare,close,timing,disclosure};
