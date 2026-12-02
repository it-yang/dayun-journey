'use strict';
// Opt-in teaching component accounting; all amounts in 0.01 万元, included in vehicle PPE once.
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
// Optional cancellable one-quarter supplier rental; not a financing lease or a statutory ROU model.
const rentalRate=p=>p?.replacementRentalQuarterWan;
const validRent=x=>Number.isFinite(x)&&x>0&&x<=100&&round(x)===x;
function validate(p,lifecycle){if(rentalRate(p)!==undefined&&!validRent(rentalRate(p)))throw Error('invalid battery rental rate');if(p===undefined)return;if(!p||!lifecycle||lifecycle.batteryExchangeServiceWan!==0||!Number.isFinite(p.initialShare)||p.initialShare<=0||p.initialShare>=1||!Number.isFinite(p.replacementWan)||p.replacementWan<=0||p.replacementWan>500||!Number.isInteger(p.lifeQuarters)||p.lifeQuarters<1||p.lifeQuarters>40||!Number.isFinite(p.residualRate)||p.residualRate<0||p.residualRate>=1||!Number.isFinite(p.recoveryRate)||p.recoveryRate<0||p.recoveryRate>1)throw Error('invalid batteryAssetPolicy; requires lifecycle and zero exchange service fee');}
function initial(v,p){if(p&&v.type==='electric')v.batteryAsset={gross:round(v.gross*p.initialShare),dep:0,lifeQuarters:p.lifeQuarters,residualRate:p.residualRate,recoveryRate:p.recoveryRate,generation:1};return v;}
function rebase(v,old){if(v.batteryAsset){const b=v.batteryAsset,oldBook=round(old.gross-old.dep),batteryBook=round(b.gross-b.dep);b.gross=round(v.gross*(oldBook>0?batteryBook/oldBook:old.gross>0?b.gross/old.gross:0));b.dep=0;}return v;}
function prepare(vs,p,jobs,period){const m={capex:0,grossDisposed:0,depDisposed:0,bookDisposed:0,proceeds:0,gain:0,loss:0,replacements:0};if(!p)return m;
 const rent=rentalRate(p),rental=rent!==undefined;
 if(rental&&(!validRent(rent)||!Number.isSafeInteger(period)||period<1))throw Error('invalid battery rental period or rate');
 // A supplier-owned battery has zero owned cost and zero accumulated depreciation.
 for(const v of vs){const b=v.batteryAsset;if(!b?.rental)continue;
  if(!rental||v.type!=='electric'||b.gross!==0||b.dep!==0||b.rental.mode!=='quarterly-renewable'||!Number.isSafeInteger(b.rental.sincePeriod)||b.rental.sincePeriod<1||b.rental.sincePeriod>period||!Number.isSafeInteger(b.generation)||b.generation<1)throw Error('invalid rented battery source');
 }
 // Validate the entire replacement batch before changing any vehicle or component.
 const exchanges=jobs.filter(j=>j.kind==='battery-exchange-service'),seen=new Set();
 for(const j of exchanges){
  const matches=vs.filter(v=>v.id===j.vehicleId),v=matches[0],b=v?.batteryAsset;
  if(seen.has(j.vehicleId)||matches.length!==1||v.type!=='electric'||!b||![v.gross,v.dep,b.gross,b.dep].every(n=>Number.isFinite(n)&&n>=0)||(b.rental?b.gross!==0:b.gross<=0)||b.dep>b.gross||v.dep>v.gross||b.gross>v.gross||b.dep>v.dep||round(v.dep-b.dep)>round(v.gross-b.gross)||!Number.isSafeInteger(b.generation)||b.generation<1)throw Error('invalid battery replacement source');
  seen.add(j.vehicleId);
 }
 for(const j of exchanges){const v=vs.find(v=>v.id===j.vehicleId),b=v?.batteryAsset;if(!b)throw Error('missing battery asset');const book=round(b.gross-b.dep),proceeds=round(b.gross*p.recoveryRate);m.grossDisposed=round(m.grossDisposed+b.gross);m.depDisposed=round(m.depDisposed+b.dep);m.bookDisposed=round(m.bookDisposed+book);m.proceeds=round(m.proceeds+proceeds);m.gain=round(m.gain+Math.max(0,proceeds-book));m.loss=round(m.loss+Math.max(0,book-proceeds));const replacement=rental?0:p.replacementWan;m.capex=round(m.capex+replacement);m.replacements++;v.gross=round(v.gross-b.gross+replacement);v.dep=round(v.dep-b.dep);v.batteryAsset={...b,gross:round(replacement),dep:0,generation:b.generation+1,...(rental?{rental:{mode:'quarterly-renewable',sincePeriod:b.rental?.sincePeriod??period}}:{})};}
 if(rental){const rows=vs.filter(v=>v.batteryAsset?.rental).map(v=>({vehicleId:v.id,period,generation:v.batteryAsset.generation,rentalExpenseWan:rent,ownership:'external-supplier',ownedBatteryGrossWan:0}));Object.assign(m,{rentalExpenseWan:round(rows.length*rent),rentalRows:rows,rentalBasis:'quarterly-renewable-supplier-rental-expensed-once'});}return m;}
function depreciation(v,m){const b=v.batteryAsset;if(!b)return Math.max(0,Math.min(round(v.gross*(1-m.residualRate)-v.dep),round(v.gross*(1-m.residualRate)/(4*m.lifeYears))));const bg=round(v.gross-b.gross),bd=round(v.dep-b.dep);if(bg<0||bd<0||b.dep>b.gross)throw Error('battery component ledger mismatch');const chassis=Math.max(0,Math.min(round(bg*(1-m.residualRate)-bd),round(bg*(1-m.residualRate)/(4*m.lifeYears))));const battery=Math.max(0,Math.min(round(b.gross*(1-b.residualRate)-b.dep),round(b.gross*(1-b.residualRate)/b.lifeQuarters)));b.dep=round(b.dep+battery);return round(chassis+battery);}
function disclosure(vs){return {grossWan:round(vs.reduce((n,v)=>n+(v.batteryAsset?.gross??0),0)),accumulatedDepWan:round(vs.reduce((n,v)=>n+(v.batteryAsset?.dep??0),0)),netWan:round(vs.reduce((n,v)=>n+(v.batteryAsset?v.batteryAsset.gross-v.batteryAsset.dep:0),0))};}
module.exports={validate,initial,rebase,prepare,depreciation,disclosure};
