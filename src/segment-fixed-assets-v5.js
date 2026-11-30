'use strict';
// Integer units of 0.01万元. Never infer business ownership of non-vehicle assets.
function attribute(total,weights,split){
 if(!Number.isSafeInteger(total)||total<0||!Array.isArray(weights)||!weights.length||weights.some(n=>!Number.isSafeInteger(n)||n<0))throw Error('invalid fixed asset evidence');
 const vehicleTotal=weights.reduce((n,v)=>n+v,0);if(!Number.isSafeInteger(vehicleTotal))throw Error('invalid vehicle asset total');
 if(vehicleTotal>total)return {amounts:split(total,weights),status:'vehicle_book_exceeds_entity_fixed_net',vehicleNetWan:vehicleTotal/100,entityFixedNetWan:total/100,unallocatedOtherFixedNetWan:null,returnsSupported:false};
 const residual=total-vehicleTotal,amounts=[...weights];amounts[amounts.length-1]+=residual;
 return {amounts,status:residual?'other_fixed_net_unallocated':'vehicle_book_matches_entity_fixed_net',vehicleNetWan:vehicleTotal/100,entityFixedNetWan:total/100,unallocatedOtherFixedNetWan:residual/100,returnsSupported:true};
}
module.exports={attribute};
