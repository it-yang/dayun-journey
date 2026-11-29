'use strict';
// Single post-control transfer of a retained conventional vehicle or registered route right.
// No fair-value impairment, component changes, onward sale, or deferred tax assumed.
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
const pnum=p=>{const m=/^Y(\d+)Q([1-4])$/.exec(p||'');return m?(+m[1]-1)*4+(+m[2]):NaN;};
const money=x=>Number.isFinite(x)&&x>=0&&round(x)===x;
function book(gross,dep,m,n){for(let i=0;i<n;i++)dep=round(dep+Math.max(0,Math.min(round(gross*(1-m.residualRate)-dep),round(gross*(1-m.residualRate)/(4*m.lifeYears)))));return round(gross-dep);}
function derive(tx,league,members,periodId,settlements){
 const reasons=[],entries=[],bySeller={};let ppe=0,other=0,gain=0,depAdjustment=0;
 const reject=()=>reasons.push('INTERNAL_ASSET_BASIS_OR_LIFECYCLE_UNSUPPORTED');
 for(const s of settlements){
  const {sellerTeamId:seller,buyerTeamId:buyer,assetId:id,price,bookValue:original}=s,n=pnum(periodId)-pnum(s.periodId);
  if(seller===buyer||!members.has(seller)||!members.has(buyer)||!money(price)||!money(original)||price<original||!Number.isInteger(n)||n<0){reject();continue;}
  // An onward transfer or change of asset basis requires a disposal roll-forward, not a guessed release.
  if(Object.values(tx.contracts||{}).some(c=>c.id!==s.contractId&&(c.settlementHistory||[]).some(x=>x.type===s.type&&x.assetId===id&&pnum(x.periodId)>=pnum(s.periodId)))){reject();continue;}
  let remaining=round(price-original),prior=remaining;
  if(s.type==='vehicle_sale'){
   const b=s.groupAssetBasis,v=league.teams.find(t=>t.id===buyer)?.vehicles.find(v=>v.id===id),m=league.config.models[b?.model];
   if(!b||b.component||!v||v.batteryAsset||v.type!==b.model||!m||!money(b.gross)||!money(b.dep)||b.dep>b.gross||round(b.gross-b.dep)!==original||v.gross!==price||!Number.isFinite(m.residualRate)||!Number.isFinite(m.lifeYears)||m.lifeYears<=0){reject();continue;}
   const actual=book(price,0,m,n),reference=book(b.gross,b.dep,m,n);
   if(round(v.gross-v.dep)!==actual){reject();continue;}
   remaining=round(actual-reference);if(n>0)prior=round(book(price,0,m,n-1)-book(b.gross,b.dep,m,n-1));
   ppe=round(ppe+remaining);
  }else{
   if(tx.routeRights[id]!==buyer||tx.routeRightBooks[id]!==price){reject();continue;}
   other=round(other+remaining);
  }
  const g=n===0?round(price-original):0,d=n>0?round(remaining-prior):0;
  gain=round(gain+g);depAdjustment=round(depAdjustment+d);
  const a=bySeller[seller]||={equityAdjustment:0,profitAdjustment:0};a.equityAdjustment=round(a.equityAdjustment-remaining);a.profitAdjustment=round(a.profitAdjustment-g-d);
  entries.push({contractId:s.contractId,assetId:id,type:s.type,sellerTeamId:seller,buyerTeamId:buyer,periodId:s.periodId,originalBook:original,price,remainingAdjustment:remaining,currentGainReduction:g,currentDepreciationAdjustment:d});
 }
 return {reasons:[...new Set(reasons)],entries,ppe,other,gain,depAdjustment,bySeller};
}
module.exports={derive};
