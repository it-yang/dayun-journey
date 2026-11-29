'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const path=require('node:path');
const originalLoad=Module._load;
Module._load=function(request,parent,isMain){if(request==='./ledger'&&parent&&parent.filename===path.resolve(__dirname,'../src/assets.js'))return {postBatch:(s,j)=>s,validateJournal:()=>true};return originalLoad.apply(this,arguments)};
const A=require('../src/assets');
Module._load=originalLoad;
const vehicle=(id,propulsion,extra={})=>({vehicleId:id,ownerTeamId:'T1',propulsion,acquisitionCost:100,bookValue:100,residualValue:0,usefulLifeQuarters:32,seats:39,maxDailyKm:900,maintenanceCostPerKm:0.0002,...extra});
const assignment=(vehicleId,extra={})=>({vehicleId,teamId:'T1',businessId:'charter',routeId:'R1',periodId:'Y1Q1',dailyKm:100,operatingDays:20,...extra});

test('mixed fleet accepts diesel gasoline and electric; gasoline profile is explicit',()=>{
 const s=A.createAssetState({vehicles:[vehicle('D1','diesel'),vehicle('G1','gasoline',{litresPer100Km:20}),vehicle('E1','electric',{kwhPer100Km:90,batteryCapacityKwh:2000,socKwh:2000})]});
 assert.equal(s.vehicles.length,3);
 assert.throws(()=>A.createAssetState({vehicles:[vehicle('G2','gasoline')]}),/litresPer100Km/);
});

test('diesel and gasoline have separate price fields and separate cost totals',()=>{
 let s=A.createAssetState({vehicles:[vehicle('D1','diesel',{litresPer100Km:30}),vehicle('G1','gasoline',{litresPer100Km:20})]});
 s=A.allocateVehicle(s,assignment('D1',{dieselPricePerLitre:7.5})).state;
 s=A.allocateVehicle(s,assignment('G1',{gasolinePricePerLitre:9})).state;
 const d=s.schedules.find(x=>x.vehicleId==='D1'),g=s.schedules.find(x=>x.vehicleId==='G1');
 assert.equal(d.dieselLitres,600); assert.equal(d.gasolineLitres,0); assert.equal(d.energyCost,0.45);
 assert.equal(g.dieselLitres,0); assert.equal(g.gasolineLitres,400); assert.equal(g.energyCost,0.36);
 const out=A.closeAssetPeriod(s,'Y1Q1');
 assert.equal(out.summary.dieselLitres,600); assert.equal(out.summary.gasolineLitres,400);
 assert.equal(out.summary.dieselCost,0.45); assert.equal(out.summary.gasolineCost,0.36);
 assert.equal(out.summary.totalFuelLitres,1000); assert.equal(out.summary.energyCost,0.81);
});

test('legacy fuelPricePerLitre remains a diesel-only compatibility alias',()=>{
 let s=A.createAssetState({vehicles:[vehicle('D1','diesel',{litresPer100Km:30}),vehicle('G1','gasoline',{litresPer100Km:20})]});
 s=A.allocateVehicle(s,assignment('D1',{fuelPricePerLitre:7.5})).state;
 assert.equal(s.schedules[0].energyCost,0.45);
 assert.throws(()=>A.allocateVehicle(s,assignment('G1',{fuelPricePerLitre:9})),/gasolinePricePerLitre/);
});

test('electricity remains separate from fuel litres and fuel costs',()=>{
 let s=A.createAssetState({vehicles:[vehicle('E1','electric',{kwhPer100Km:90,batteryCapacityKwh:2000,socKwh:2000})]});
 s=A.allocateVehicle(s,assignment('E1')).state;
 const out=A.closeAssetPeriod(s,'Y1Q1');
 assert.equal(out.summary.totalFuelLitres,0); assert.equal(out.summary.dieselLitres,0); assert.equal(out.summary.gasolineLitres,0);
 assert.equal(out.summary.electricKwh,1800); assert.equal(out.summary.dieselCost,0); assert.equal(out.summary.gasolineCost,0);
});

test('commercial registry retains full vehicle operating and powertrain profile',()=>{
 const s=A.createAssetState({vehicles:[vehicle('G1','gasoline',{litresPer100Km:20,maintenanceCostPerKm:0.001,maxDailyKm:600,seats:23})]});
 const row=A.toCommercialVehicleRegistry(s)[0];
 assert.equal(row.propulsion,'gasoline');assert.equal(row.litresPer100Km,20);assert.equal(row.maintenanceCostPerKm,0.001);assert.equal(row.maxDailyKm,600);assert.equal(row.seats,23);
});
