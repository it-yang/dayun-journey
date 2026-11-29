'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),R=require('../src/minute-dispatch-v5');
const policy={driversPerTeam:3,maxShiftMinutes:480,averageSpeedKmh:50,turnaroundMinutes:15,chargeConnectors:1,chargePowerKw:100,chargeWindowMinutes:360,batteryCapacityKwh:200,reserveFraction:.2};
function setup(){const c=structuredClone(require('../config/league.json'));c.years=5;c.gates.fastbus=1;c.initialVehicles={diesel:2,gasoline:1,electric:2};c.dispatchPolicy=policy;const {state:s,credentials:k}=G.create({config:c});const key=k.teams[0].members[0].token;return {s,k,key};}
const trip=(id,vehicleId,driverId,day,startMinute,endMinute,businessId='fastbus')=>({id,kind:'trip',vehicleId,driverId,day,startMinute,endMinute,businessId,routeId:businessId,direction:'forward'});
const charge=(id,vehicleId,day,startMinute,endMinute,energyKwh)=>({id,kind:'charge',vehicleId,day,startMinute,endMinute,connector:1,energyKwh});
const req=(s,activities,initialSocKwh)=>({expectedPeriod:s.league.period+1,revision:s.teams.T1.revision,activities,...(initialSocKwh?{initialSocKwh}:{})});
test('同车跨业务多班次、柴油汽油分账、快巴独立容量与原赛局不变',()=>{
 const {s,key}=setup(),before=L.hash(s),o=R.options(s,key);
 a.equal(o.drivers.length,3);a.equal(o.vehicles.length,5);a.ok(o.routes.some(r=>r.businessId==='fastbus'));a.ok(!JSON.stringify(o).includes('T2-diesel'));
 const rows=[trip('a','T1-diesel-1','T1-D1',1,360,420),trip('b','T1-diesel-1','T1-D1',1,420,690,'provincial_route'),trip('c','T1-gasoline-1','T1-D2',1,360,420)];
 const out=R.evaluate(s,key,req(s,rows));a.equal(out.readOnly,true);a.equal(out.totals.trips,3);a.equal(out.fastbus.trips,2);a.equal(out.fastbus.seatTrips,58);a.equal(out.totals.km,270);a.equal(out.totals.dieselLitres,65.8);a.equal(out.totals.gasolineLitres,6.3);a.equal(out.businesses.reduce((n,b)=>n+b.trips,0),out.totals.trips);a.equal(L.hash(s),before);
});
test('连续跨日SOC、充电时序、储备、电池容量及充电枪并发',()=>{
 const {s,key}=setup(),v='T1-electric-1',w='T1-electric-2',initial={[v]:50,[w]:50};
 const rows=[charge('a',v,1,0,60,100),trip('b',v,'T1-D1',1,360,420),trip('c',v,'T1-D1',2,360,420),charge('d',v,3,0,60,60),trip('e',v,'T1-D1',3,360,420)];
 const r=R.evaluate(s,key,req(s,rows,initial));a.equal(r.totals.electricConsumedKwh,99.75);a.equal(r.totals.chargedKwh,160);a.equal(r.vehicles[0].endingSocKwh,110.25);a.equal(r.chargeSessions[1].socBeforeKwh,83.5);
 a.throws(()=>R.evaluate(s,key,req(s,[trip('a',v,'T1-D1',1,360,420),charge('b',v,2,0,60,100)],initial)),/SOC不足/);
 a.throws(()=>R.evaluate(s,key,req(s,[charge('a',v,1,0,60,100),charge('b',w,1,30,90,50)],initial)),/充电枪时段冲突/);
 a.throws(()=>R.evaluate(s,key,req(s,[charge('a',v,1,0,60,100)])),/超过有效电池容量/);
 a.throws(()=>R.evaluate(s,key,req(s,[charge('a',v,1,0,10,100)],initial)),/功率/);
});
test('拒绝跨组车辆、重复派车/司机、超工时、维修冲突、旧版本及未准入线路',()=>{
 const {s,key,k}=setup(),v='T1-diesel-1',w='T1-diesel-2',d='T1-D1',base=trip('a',v,d,1,360,420);
 const check=(rows,re)=>a.throws(()=>R.evaluate(s,key,req(s,rows)),re);
 check([base,trip('b',v,'T1-D2',1,400,460)],/车辆.*冲突/);check([base,trip('b',w,d,1,400,460)],/驾驶员重复/);
 check([base,trip('b',w,d,1,800,860)],/工时/);check([base,{id:'m',kind:'maintenance',vehicleId:v,day:1,startMinute:390,endMinute:450}],/车辆.*冲突/);
 check([trip('a','T2-diesel-1',d,1,360,420)],/本组/);check([trip('a',v,d,1,360,420,'tourism_route')],/未准入/);
 a.throws(()=>R.evaluate(s,key,{...req(s,[base]),revision:-1}),{code:'CONFLICT'});a.throws(()=>R.options(s,k.host),{code:'FORBIDDEN'});
 const before=L.hash(s);R.evaluate(s,key,req(s,[base]));a.equal(L.hash(s),before);
});
test('原生命周期停运规则生效且预演不改变保养状态',()=>{
 const {s,key}=setup(),c=structuredClone(s.league.config);c.lifecyclePolicy={maintenanceIntervalKm:100,maintenanceServiceWan:1,batteryDegradationPer10000Km:2,batteryReplacementThreshold:70,batteryExchangeServiceWan:1};
 const {state:n,credentials:k}=G.create({config:c});const v=n.league.teams[0].vehicles.find(x=>x.id==='T1-diesel-1');v.lifecycle={odometerKm:100,lastServiceKm:0,batteryHealth:null,serviceCount:0,batteryExchangeCount:0};const before=L.hash(n),token=k.teams[0].members[0].token;
 a.ok(R.options(n,token).vehicles.find(x=>x.id===v.id).blocked);
 a.throws(()=>R.evaluate(n,token,req(n,[trip('a',v.id,'T1-D1',1,360,420)])),/停运/);a.equal(L.hash(n),before);
});
