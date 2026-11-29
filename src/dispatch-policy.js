'use strict';
// Optional teaching resource constraints. A repeating representative day, not a real roster.
function integer(v,k,min,max){if(!Number.isSafeInteger(v)||v<min||v>max)throw Error(`dispatchPolicy.${k} invalid`);return v;}
function positive(v,k,max){if(!Number.isFinite(v)||v<=0||v>max)throw Error(`dispatchPolicy.${k} invalid`);return v;}
function validate(p){if(p===undefined)return; if(!p||typeof p!=='object'||Array.isArray(p))throw Error('dispatchPolicy invalid');
 integer(p.driversPerTeam,'driversPerTeam',0,2000);integer(p.maxShiftMinutes,'maxShiftMinutes',1,1440);positive(p.averageSpeedKmh,'averageSpeedKmh',150);integer(p.turnaroundMinutes,'turnaroundMinutes',0,240);
 integer(p.chargeConnectors,'chargeConnectors',0,2000);positive(p.chargePowerKw,'chargePowerKw',1000);integer(p.chargeWindowMinutes,'chargeWindowMinutes',0,1439);positive(p.batteryCapacityKwh,'batteryCapacityKwh',2000);if(!Number.isFinite(p.reserveFraction)||p.reserveFraction<0||p.reserveFraction>=1)throw Error('dispatchPolicy.reserveFraction invalid');return p;}
function slots(p,evs){const sorted=[...evs].sort((a,b)=>a.id.localeCompare(b.id));if(!sorted.length)return new Map();const batch=p.chargeConnectors?Math.ceil(sorted.length/p.chargeConnectors):0;const minutes=batch?Math.floor(p.chargeWindowMinutes/batch):0;return new Map(sorted.map((v,i)=>[v.id,{vehicleId:v.id,connector:minutes?i%p.chargeConnectors+1:null,startMinute:minutes?Math.floor(i/p.chargeConnectors)*minutes:0,endMinute:minutes?(Math.floor(i/p.chargeConnectors)+1)*minutes:0,minutes}]));}
function constrain({policy:p,config:cfg,model,vehicles,chargeSlots,type,quarterChargeKwh}){
 const days=cfg.fleet.operatingDays/2,requestedTrips=cfg.fleet.tripsPerVehiclePerDay,distance=cfg.fleet.averageDistanceKm;
 const tripMinutes=Math.ceil(distance/p.averageSpeedKmh*60)+p.turnaroundMinutes;
 // For all types reserve the common overnight charging window, making the operating and charging windows disjoint.
 const shift=Math.min(p.maxShiftMinutes,1440-p.chargeWindowMinutes),driverTrips=Math.floor(shift/Math.max(1,tripMinutes));
 let trips=Math.max(0,Math.floor(Math.min(requestedTrips,driverTrips))),energyTrips=null,availableKwh=null,slotsForGroup=[];
 if(type==='electric'){
   slotsForGroup=vehicles.map(v=>chargeSlots.get(v.id));if(slotsForGroup.some(x=>!x))throw Error('missing EV charge slot');
   const perDay=Math.min(...slotsForGroup.map(x=>x.minutes*p.chargePowerKw/60));
   const usable=Math.min(...vehicles.map(v=>(v.batteryCapacityKwh??p.batteryCapacityKwh)*(v.lifecycle?.batteryHealth===undefined||v.lifecycle?.batteryHealth===null?1:v.lifecycle.batteryHealth/100)))*(1-p.reserveFraction);
   const groupPerDay=days>0?quarterChargeKwh/(days*vehicles.length):0;
   const dailyKwh=Math.min(perDay,usable,groupPerDay);const perTrip=distance*model.energyKwhPerKm;
   energyTrips=perTrip>0?Math.floor(dailyKwh/perTrip):trips;trips=Math.min(trips,energyTrips);
   availableKwh=Math.min(quarterChargeKwh,perDay*days*vehicles.length);
   // Engine uses the representative operating days again; only put the group's budget here.
   cfg.fleet.energySupply={chargerCount:1,powerKw:days?availableKwh/days:0,hoursPerDay:1};
 }
 cfg.fleet.tripsPerVehiclePerDay=trips;
 // Order/vehicle-day economics uses one trip for capacity, so zero days must be explicit if no trip is feasible.
 if(!trips)cfg.fleet.operatingDays=0;
 return {source:'representative-day-teaching-constraint',requestedTripsPerVehicleDay:requestedTrips,feasibleTripsPerVehicleDay:trips,tripMinutes,driverShiftMinutes:shift,operatingStartMinute:p.chargeWindowMinutes,operatingEndMinute:p.chargeWindowMinutes+trips*tripMinutes,operatingDays:trips?days:0,vehicleCount:vehicles.length,driverCount:vehicles.length,chargeWindowMinutes:p.chargeWindowMinutes,energyTripsPerDay:energyTrips,availableChargeKwh:availableKwh,chargeSlots:slotsForGroup};
}
module.exports={validate,slots,constrain};
