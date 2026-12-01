'use strict';
// Optional teaching lifecycle: one-quarter preventive downtime, expensed service/battery exchange.
// Never a real maintenance, insurance or charging record. Physical battery component capitalisation is separate.
const Insurance=require('./vehicle-insurance-v5');
const round=x=>Math.round((x+Number.EPSILON)*100)/100;
function validate(p,dispatch){if(p===undefined)return;if(!p||typeof p!=='object'||Array.isArray(p)||!dispatch)throw Error('lifecyclePolicy requires dispatchPolicy');
 for(const [k,min,max] of [['maintenanceIntervalKm',1,1e7],['maintenanceServiceWan',0,100],['batteryDegradationPer10000Km',0,100],['batteryReplacementThreshold',1,99],['batteryExchangeServiceWan',0,500]])if(!Number.isFinite(p[k])||p[k]<min||p[k]>max)throw Error('lifecyclePolicy.'+k+' invalid');Insurance.validate(p.insurance);return p;}
function prepare(vehicles,p,period){const blocked=new Set(),jobs=[];if(!p)return {blocked,jobs,expenseWan:0};
 for(const v of vehicles){const h=v.lifecycle??={odometerKm:0,lastServiceKm:0,batteryHealth:v.type==='electric'?100:null,serviceCount:0,batteryExchangeCount:0};
 if(!Number.isFinite(h.odometerKm)||!Number.isFinite(h.lastServiceKm)||h.lastServiceKm<0||h.odometerKm<h.lastServiceKm||!Number.isSafeInteger(h.serviceCount)||h.serviceCount<0||!Number.isSafeInteger(h.batteryExchangeCount)||h.batteryExchangeCount<0||(v.type==='electric'&&(!Number.isFinite(h.batteryHealth)||h.batteryHealth<0||h.batteryHealth>100)))throw Error('invalid vehicle lifecycle state');
 const service=h.odometerKm-h.lastServiceKm>=p.maintenanceIntervalKm,exchange=v.type==='electric'&&h.batteryHealth<=p.batteryReplacementThreshold;
 if(service){blocked.add(v.id);h.lastServiceKm=h.odometerKm;h.serviceCount++;jobs.push({vehicleId:v.id,period,kind:'preventive-service',expenseWan:p.maintenanceServiceWan});}
 if(exchange){blocked.add(v.id);h.batteryHealth=100;h.batteryExchangeCount++;jobs.push({vehicleId:v.id,period,kind:'battery-exchange-service',expenseWan:p.batteryExchangeServiceWan});}
 }const insurance=Insurance.prepare(vehicles,p.insurance,period);for(const id of insurance.blocked)blocked.add(id);return {blocked,jobs,insurance,expenseWan:round(jobs.reduce((s,j)=>s+j.expenseWan,0))};}
function close(vehicles,p,ledger,prepared){if(!p)return null;const byId=new Map(ledger.rows.map(r=>[r.vehicleId,r]));if(byId.size!==ledger.rows.length)throw Error('duplicate vehicle mileage evidence');for(const v of vehicles){const km=byId.has(v.id)?byId.get(v.id).km:0;if(!Number.isFinite(km)||km<0)throw Error('invalid vehicle mileage evidence');if(prepared.blocked.has(v.id)&&km!==0)throw Error('maintenance vehicle operated');}for(const v of vehicles){const km=byId.get(v.id)?.km??0;const h=v.lifecycle;h.odometerKm=round(h.odometerKm+km);if(v.type==='electric')h.batteryHealth=round(Math.max(0,h.batteryHealth-km/10000*p.batteryDegradationPer10000Km));}
 const insurance=Insurance.close(vehicles,p.insurance,ledger,prepared.insurance);
 return {...(insurance?{insurance}:{}),source:'teaching-lifecycle-not-actual',expenseWan:prepared.expenseWan,blockedVehicles:prepared.blocked.size,jobs:prepared.jobs,postingPolicy:'included-once-in-operating-expenses',maintenanceDue:vehicles.filter(v=>v.lifecycle.odometerKm-v.lifecycle.lastServiceKm>=p.maintenanceIntervalKm).length,batteryExchangeDue:vehicles.filter(v=>v.type==='electric'&&v.lifecycle.batteryHealth<=p.batteryReplacementThreshold).length};}
module.exports={validate,prepare,close};
