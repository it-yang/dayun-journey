'use strict';
// Only invoked by isolated strategy-league experiments, never live AI or settlement.
function trialPatch({trial,config,snapshot,draft,mode}){
 if(!trial)return null;
 const lines=config.lineMarketPolicy?.pools?.short_trip_shared,fb=snapshot.businesses.fastbus;
 if(config.lineMarketPolicy?.vehicleRouting!=='dedicated-quarter'||!Array.isArray(lines)||lines.filter(l=>l.id===trial.routeId).length!==1||!Number.isFinite(trial.price)||trial.price<fb.price.minPrice||trial.price>fb.price.maxPrice||Math.abs(trial.price*100-Math.round(trial.price*100))>1e-7||!Number.isFinite(trial.weight)||trial.weight<=0||trial.weight>10000||!Number.isSafeInteger(trial.trips)||trial.trips<1||trial.trips>fb.fleet.tripsPerVehiclePerDay||typeof trial.strategy!=='string')throw Error('invalid fastbus teaching trial');
 if(mode!==trial.strategy||!Object.hasOwn(draft.weights,'fastbus'))return null;
 const lineWeights={...draft.lineWeights},lineTrips={...draft.lineTrips},linePrices={...draft.linePrices};
 for(const l of lines){const k='fastbus:'+l.id;lineWeights[k]=l.id===trial.routeId?100:0;lineTrips[k]=trial.trips;linePrices[k]=trial.price;}
 return {weights:{fastbus:trial.weight},prices:{fastbus:trial.price},lineWeights,lineTrips,linePrices};
}
module.exports={trialPatch};
