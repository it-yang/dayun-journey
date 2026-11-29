'use strict';
// Model-derived allocation, never evidence of real fuel-card or charging sessions.
const {allocateModeledVehicleCosts}=require('./vehicle-ledger-adapter');
const round=x=>Math.round((x+Number.EPSILON)*100)/100;
const cents=x=>{if(!Number.isFinite(x)||x<0)throw Error('invalid modeled amount');const n=Math.round(x*100);if(!Number.isSafeInteger(n))throw Error('modeled amount overflow');return n;};
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
function idleVehicleCostCents(model){return cents(model.maintenanceAnnualYuan/4)+cents(model.insuranceAnnualYuan/4);}
function split(value,n){const total=cents(value),base=Math.floor(total/n),rest=total%n;return Array.from({length:n},(_,i)=>(base+(i<rest?1:0))/100);}
function buildQuarterEnergyLedger({periodId,teamId,results,assignments,models,idleCostWan,vehicleDepreciationWan,vehicles}){
 const rows=[],groups=[],used=new Set(); let directCents=0,energyCents=0;
 for(const r of results){
  if(r.teamId!==teamId)throw Error('energy ledger team mismatch');
  const a=assignments.filter(x=>x.teamId===teamId&&x.businessId===r.businessId&&x.propulsion===r.propulsion&&(x.lineId??null)===(r.lineId??null)).sort((x,y)=>x.vehicleId.localeCompare(y.vehicleId));
  if(a.length!==r.vehicles.total)throw Error('energy ledger assignment count mismatch');
  const fuel=cents(r.costBreakdown.fuel),electric=cents(r.costBreakdown.energy),direct=cents(r.directCost);
  if(fuel+electric>direct||(!a.length&&(fuel||electric)))throw Error('energy ledger cost mismatch');
  if((r.propulsion==='electric'&&fuel)||(r.propulsion!=='electric'&&electric))throw Error('energy ledger cross propulsion cost');
  const litres=sum(r.fuelDetails||[],x=>x.litres),kwh=r.propulsion==='electric'?round(r.vehicleKm*models.electric.energyKwhPerKm):0;
  const amounts=a.length?split((fuel+electric)/100,a.length):[],kms=a.length?split(r.vehicleKm,a.length):[],ls=a.length?split(litres,a.length):[],ks=a.length?split(kwh,a.length):[];
  const costAllocation=allocateModeledVehicleCosts(r,a.map(v=>v.vehicleId));
  if(cents(costAllocation.vehicleCostYuan)+fuel+electric>direct)throw Error('vehicle direct costs exceed group direct cost');
  a.forEach((v,i)=>{if(used.has(v.vehicleId)||v.periodId!==periodId)throw Error('energy ledger duplicate or wrong period');used.add(v.vehicleId);rows.push({vehicleId:v.vehicleId,businessId:r.businessId,propulsion:v.propulsion,...(v.lineId?{lineId:v.lineId}:{}),km:kms[i],dieselLitres:v.propulsion==='diesel'?ls[i]:0,gasolineLitres:v.propulsion==='gasoline'?ls[i]:0,electricKwh:ks[i],energyCostYuan:amounts[i],...costAllocation.rows[i],...(vehicleDepreciationWan?{depreciationWan:vehicleDepreciationWan[v.vehicleId]}:{}),source:'modeled-equal-allocation'});});
  const allocated=sum(amounts,cents);if(allocated!==fuel+electric)throw Error('energy ledger allocation mismatch');
  groups.push({businessId:r.businessId,propulsion:r.propulsion,...(r.lineId?{lineId:r.lineId}:{}),energyCostYuan:allocated/100,vehicleNonEnergyCostYuan:costAllocation.vehicleCostYuan,nonVehicleDirectCostYuan:(direct-fuel-electric-cents(costAllocation.vehicleCostYuan))/100,otherDirectCostYuan:(direct-fuel-electric)/100,directCostYuan:(direct-fuel-electric+allocated)/100});directCents+=direct-fuel-electric+allocated;energyCents+=allocated;
 }
 if(used.size!==assignments.filter(a=>a.teamId===teamId).length)throw Error('energy ledger orphan assignment');
 let fleetCostAudit=null;
 if(vehicles&&vehicleDepreciationWan){
  const ids=new Set(vehicles.map(v=>v.id));if(ids.size!==vehicles.length||[...used].some(id=>!ids.has(id)))throw Error('vehicle asset mapping mismatch');
  const idle=vehicles.filter(v=>!used.has(v.id)).sort((a,b)=>a.id.localeCompare(b.id));
  const idleAmounts=idle.map(v=>idleVehicleCostCents(models[v.type])/100);
  if(round(sum(idle, v=>idleVehicleCostCents(models[v.type]))/1000000)!==idleCostWan)throw Error('idle vehicle cost mismatch');
  const idleRows=idle.map((v,i)=>({vehicleId:v.id,propulsion:v.type,maintenanceYuan:cents(models[v.type].maintenanceAnnualYuan/4)/100,insuranceYuan:cents(models[v.type].insuranceAnnualYuan/4)/100,directCostYuan:idleAmounts[i],depreciationWan:vehicleDepreciationWan[v.id]}));
  for(const v of vehicles)if(!Number.isFinite(vehicleDepreciationWan[v.id])||vehicleDepreciationWan[v.id]<0)throw Error('vehicle depreciation missing');
  fleetCostAudit={source:'modeled-pre-transaction-quarter',fleetCount:vehicles.length,idleRows,vehicleNonEnergyCostYuan:round(sum(groups,g=>g.vehicleNonEnergyCostYuan)),nonVehicleDirectCostYuan:round(sum(groups,g=>g.nonVehicleDirectCostYuan)),depreciationWan:round(sum(vehicles,v=>vehicleDepreciationWan[v.id])),idleCostRoundingYuan:round(idleCostWan*10000-sum(idleAmounts,x=>x)),postingPolicy:'analysis-only-no-additional-journal'};
 }
 return {periodId,teamId,...(fleetCostAudit?{fleetCostAudit}:{}),source:'teaching-model-not-actual',actualCalibrationVerified:false,rows,groups,energyCostYuan:energyCents/100,directCostWan:round(directCents/1000000+idleCostWan),idleCostWan,postingPolicy:'included-once-in-quarter-direct-cost'};
}
module.exports={buildQuarterEnergyLedger,idleVehicleCostCents};
