'use strict';
// Single post-control transfer of a retained conventional vehicle or registered route right.
// No fair-value impairment, component changes, onward sale, or deferred tax assumed.
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
const pnum=p=>{const m=/^Y(\d+)Q([1-4])$/.exec(p||'');return m?(+m[1]-1)*4+(+m[2]):NaN;};
const money=x=>Number.isFinite(x)&&x>=0&&round(x)===x;
function book(gross,dep,m,n){for(let i=0;i<n;i++)dep=round(dep+Math.max(0,Math.min(round(gross*(1-m.residualRate)-dep),round(gross*(1-m.residualRate)/(4*m.lifeYears)))));return round(gross-dep);}
const {matchesJournal}=require('./group-interest-source-v5');
function postedTransfer(journals,s){
 const {contractId,periodId,sellerTeamId:seller,buyerTeamId:buyer,price,bookValue}=s;
 if(typeof contractId!=='string'||!contractId||!Array.isArray(journals))return false;
 const vehicle=s.type==='vehicle_sale',account=vehicle?'FixedAssets':'RouteRightAsset';
 const entry=(teamId,account,side,amount)=>({teamId,account,side,amount});
 const sellerEntries=[
  entry(seller,'Cash','debit',price),
  entry(seller,account,'credit',vehicle?s.groupAssetBasis.gross:bookValue),
  entry(seller,'AccumulatedDepreciation','debit',vehicle?s.groupAssetBasis.dep:0),
  entry(seller,'AssetDisposalGain','credit',round(price-bookValue))
 ].filter(e=>e.amount>0);
 const buyerEntries=price>0?[entry(buyer,account,'debit',price),entry(buyer,'Cash','credit',price)]:[];
 return [['seller',sellerEntries],['buyer',buyerEntries]].every(([suffix,entries])=>{
  const id=`${contractId}:${periodId}:${suffix}`;
  return entries.length?matchesJournal(journals,id,periodId,entries):!journals.some(j=>j?.id===id);
 });
}
function derive(tx,league,members,periodId,settlements){
 const reasons=[],entries=[],bySeller={};let ppe=0,other=0,gain=0,depAdjustment=0;
 const reject=()=>reasons.push('INTERNAL_ASSET_BASIS_OR_LIFECYCLE_UNSUPPORTED');
 // Duplicate evidence must never be counted twice, even if both rows reference one contract.
 const keys=new Map();
 for(const s of settlements){if(!s)continue;const k=JSON.stringify([s.type,s.assetId]);keys.set(k,(keys.get(k)||0)+1);}
 for(const s of settlements){
  if(!s||!['vehicle_sale','route_right_transfer'].includes(s.type)||typeof s.assetId!=='string'||!s.assetId.trim()||keys.get(JSON.stringify([s.type,s.assetId]))!==1){reject();continue;}
  const {sellerTeamId:seller,buyerTeamId:buyer,assetId:id,price,bookValue:original}=s,n=pnum(periodId)-pnum(s.periodId);
  if(seller===buyer||!members.has(seller)||!members.has(buyer)||!money(price)||!money(original)||price<original||!Number.isInteger(n)||n<0){reject();continue;}
  // An onward transfer or change of asset basis requires a disposal roll-forward, not a guessed release.
  if(Object.values(tx.contracts||{}).some(c=>c.id!==s.contractId&&(c.settlementHistory||[]).some(x=>x.type===s.type&&x.assetId===id&&pnum(x.periodId)>=pnum(s.periodId)))){reject();continue;}
  let remaining=round(price-original),prior=remaining;
  if(s.type==='vehicle_sale'){
   const b=s.groupAssetBasis,v=league.teams.find(t=>t.id===buyer)?.vehicles.find(v=>v.id===id),m=league.config.models[b?.model];
   if(!b||b.component||!v||v.batteryAsset||v.type!==b.model||!m||!money(b.gross)||!money(b.dep)||b.dep>b.gross||round(b.gross-b.dep)!==original||v.gross!==price||!Number.isFinite(m.residualRate)||m.residualRate<0||m.residualRate>1||!Number.isFinite(m.lifeYears)||m.lifeYears<=0||!money(v.dep)||v.dep>v.gross){reject();continue;}
   const actual=book(price,0,m,n),reference=book(b.gross,b.dep,m,n);
   if(round(v.gross-v.dep)!==actual){reject();continue;}
   remaining=round(actual-reference);if(n>0)prior=round(book(price,0,m,n-1)-book(b.gross,b.dep,m,n-1));
   if(!postedTransfer(tx.ledger?.journals,s)){reject();continue;}
   ppe=round(ppe+remaining);
  }else{
   if(tx.routeRights[id]!==buyer||tx.routeRightBooks[id]!==price){reject();continue;}
   if(!postedTransfer(tx.ledger?.journals,s)){reject();continue;}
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
