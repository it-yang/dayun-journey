'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../src/quarterly-transactions.js','utf8');
const helperMatch=source.match(/function transferVehicleRecord\(v, ownerTeamId, gross\) \{[\s\S]*?\n\}\nfunction vehicleProfile\(v\) \{[\s\S]*?\n\}/);
assert.ok(helperMatch,'vehicle transfer/profile helpers are present');
const sandbox={structuredClone};
vm.runInNewContext(`const clone=structuredClone;\n${helperMatch[0]}\nthis.helpers={transferVehicleRecord,vehicleProfile};`,sandbox);

test('vehicle transfer preserves complete diesel/gasoline/electric record and changes ownership',()=>{
 const v={id:'COASTER-01',type:'Coaster',ownerTeamId:'SELLER',gross:60,dep:12,propulsion:'gasoline',litresPer100Km:19.5,seats:23,maxDailyKm:650,maintenanceCostPerKm:.0003};
 const moved=sandbox.helpers.transferVehicleRecord(v,'BUYER',48);
 assert.equal(moved.ownerTeamId,'BUYER');assert.equal(moved.gross,48);assert.equal(moved.dep,0);
 for(const k of ['propulsion','litresPer100Km','seats','maxDailyKm','maintenanceCostPerKm'])assert.equal(moved[k],v[k]);
 assert.equal(v.ownerTeamId,'SELLER','source vehicle must remain immutable');
});

test('asset vehicle profile retains energy and battery fields without sharing mutable references',()=>{
 const v={propulsion:'electric',kwhPer100Km:95,batteryCapacityKwh:420,socKwh:210,batteryHealth:88,batteryComponents:[{id:'BAT-1',bookValue:12}],seats:39};
 const p=sandbox.helpers.vehicleProfile(v);
 assert.equal(p.propulsion,'electric');assert.equal(p.kwhPer100Km,95);assert.equal(p.batteryCapacityKwh,420);assert.equal(p.batteryHealth,88);
 p.batteryComponents[0].bookValue=1;assert.equal(v.batteryComponents[0].bookValue,12);
});

test('sale, asset acquisition and capital sync all use the same profile-preserving helper',()=>{
 assert.match(source,/buyer\.vehicles\.push\(\{ \.\.\.transferVehicleRecord\(v, t\.buyerTeamId, t\.price\)/);
 assert.match(source,/buyer\.vehicles\.push\(\{\.\.\.transferVehicleRecord\(v, d\.buyerId, fair\)/);
 assert.match(source,/row\.vehicleProfile=vehicleProfile\(v\)/);
});
