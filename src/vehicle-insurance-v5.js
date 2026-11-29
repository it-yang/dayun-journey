'use strict';
// Teaching-only prior-quarter exposure model; no actual claim data.
const crypto=require('node:crypto');
const cents=x=>Math.round(x*100), wan=x=>x/100;
function validate(p){if(p===undefined)return;if(!p||typeof p!=='object'||Array.isArray(p)||typeof p.seed!=='string'||!p.seed||p.seed.length>100)throw Error('insurancePolicy seed invalid');
 for(const [k,min,max] of [['accidentProbabilityPer10000Km',0,1],['lossWan',0.01,500],['deductibleWan',0,500],['coverageRate',0,1],['claimLimitWan',0,500]])if(!Number.isFinite(p[k])||p[k]<min||p[k]>max)throw Error('insurancePolicy.'+k+' invalid');return p;}
function prepare(vehicles,p,period){const blocked=new Set(),claims=[],renewals=[];if(!p)return {blocked,claims,renewals,lossWan:0,recoveryWan:0};
 let loss=0,recovery=0;for(const v of vehicles){const h=v.lifecycle;const covered=v.insuranceAnnualYuan>0;const ins=h.insurance??={validThrough:0,claims:0,lastQuarterKm:0};if(!Number.isSafeInteger(ins.validThrough)||ins.validThrough<0||!Number.isSafeInteger(ins.claims)||ins.claims<0||!Number.isFinite(ins.lastQuarterKm)||ins.lastQuarterKm<0)throw Error('invalid insurance state');
 if(covered&&ins.validThrough<period){ins.validThrough=period+3;renewals.push({vehicleId:v.id,validFrom:period,validThrough:ins.validThrough,premiumPolicy:'existing-quarterly-insurance-direct-cost-no-extra-charge'});}
 const probability=ins.lastQuarterKm>0?1-(1-p.accidentProbabilityPer10000Km)**(ins.lastQuarterKm/10000):0;const draw=crypto.createHash('sha256').update(JSON.stringify([p.seed,v.id,period])).digest().readUInt32BE(0)/2**32;
 if(draw>=probability)continue;blocked.add(v.id);const l=cents(p.lossWan),r=covered?Math.min(l,cents(p.claimLimitWan),Math.round(Math.max(0,l-cents(p.deductibleWan))*p.coverageRate)):0;loss+=l;recovery+=r;ins.claims++;claims.push({vehicleId:v.id,period,exposureKm:ins.lastQuarterKm,covered,lossWan:wan(l),recoveryWan:wan(r),netLossWan:wan(l-r),downtime:'one-modeled-quarter'});
 }return {blocked,claims,renewals,lossWan:wan(loss),recoveryWan:wan(recovery)};}
function close(vehicles,p,ledger,prepared){if(!p)return null;const byId=new Map(ledger.rows.map(r=>[r.vehicleId,r]));for(const v of vehicles){const km=byId.get(v.id)?.km??0;if(prepared.blocked.has(v.id)&&km!==0)throw Error('accident vehicle operated');v.lifecycle.insurance.lastQuarterKm=km;}return {source:'teaching-prior-quarter-exposure-not-actual-claims',lossWan:prepared.lossWan,recoveryWan:prepared.recoveryWan,netLossWan:wan(cents(prepared.lossWan)-cents(prepared.recoveryWan)),blockedVehicles:prepared.blocked.size,claims:prepared.claims,renewals:prepared.renewals,postingPolicy:'gross-nonoperating-expense-and-income-same-quarter-cash'};}
module.exports={validate,prepare,close};
