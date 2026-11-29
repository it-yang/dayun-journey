'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../src/engine.js');
const Baseline = require('./fixtures/engine-baseline.js');

function team(){return {difficulty:'strategic',digital:20,capabilities:[0,0,0]};}

test('default mixed-fuel profile models 90% diesel and 10% gasoline among combustion fleet',()=>{
  assert.equal(Engine.FUEL_PROFILE.dieselFleetShare,0.9);
  assert.equal(Engine.FUEL_PROFILE.gasolineFleetShare,0.1);
  assert.equal(Engine.parameters.gasolineLitresPer100Km,20);
  assert.equal(Engine.parameters.gasolineYuanPerLitre,8.5);
  assert.equal(Engine.parameters.gasolineVehiclePrice,65);
});

test('mixed-fuel calculation splits bus counts, litres and costs by fuel type',()=>{
  const d=Engine.energyBreakdown(team(),{},0,10,3,100,1,0);
  assert.equal(d.dieselBuses,9);
  assert.equal(d.gasolineBuses,1);
  assert.equal(d.dieselLitres,241920);
  assert.equal(d.gasolineLitres,19200);
  assert.equal(d.totalFuelLitres,261120);
  assert.ok(d.dieselCost>0 && d.gasolineCost>0);
  assert.equal(d.totalCost,d.dieselCost+d.gasolineCost+d.electricityCost);
});

test('gasoline price shock changes gasoline cost only; diesel price shock changes diesel cost only',()=>{
  const base=Engine.energyBreakdown(team(),{},0,10,3,100,1,0);
  const gas=Engine.createEngine({gasolineYuanPerLitre:10.5}).energyBreakdown(team(),{},0,10,3,100,1,0);
  const diesel=Engine.createEngine({dieselYuanPerLitre:9}).energyBreakdown(team(),{},0,10,3,100,1,0);
  assert.equal(gas.dieselCost,base.dieselCost);
  assert.ok(gas.gasolineCost>base.gasolineCost);
  assert.equal(diesel.gasolineCost,base.gasolineCost);
  assert.ok(diesel.dieselCost>base.dieselCost);
});

test('fleet share boundaries 0% and 100% do not leak fuel costs across categories',()=>{
  const noGas=Engine.createEngine({gasolineFleetShare:0}).energyBreakdown(team(),{},0,10,3,100,1,0);
  assert.equal(noGas.gasolineLitres,0);assert.equal(noGas.gasolineCost,0);assert.equal(noGas.dieselBuses,10);
  const allGas=Engine.createEngine({gasolineFleetShare:1}).energyBreakdown(team(),{},0,10,3,100,1,0);
  assert.equal(allGas.dieselLitres,0);assert.equal(allGas.dieselCost,0);assert.equal(allGas.gasolineBuses,10);
});

test('electric vehicles are kept outside diesel/gasoline litre totals',()=>{
  const d=Engine.energyBreakdown(team(),{evRoute0:2},0,10,3,100,1,0);
  assert.equal(d.electricBuses,2);
  assert.equal(d.dieselBuses,7.2);
  assert.equal(d.gasolineBuses,0.8);
  assert.equal(d.totalFuelLitres,d.dieselLitres+d.gasolineLitres);
  assert.ok(d.electricKwh>0 && d.electricityCost>0);
});

test('gasoline TCO and weighted fleet acquisition costs are exposed',()=>{
  const custom=Engine.createEngine({gasolineFleetShare:.2,gasolineVehiclePrice:45});
  assert.equal(custom.averageFuelVehiclePrice(),61);
  assert.equal(custom.purchaseCost({buy:10,electricBuy:0}),610);
  const tco=custom.vehicleTCO('gasoline',10000);
  assert.equal(tco.kind,'gasoline');assert.equal(tco.price,45);assert.equal(tco.energy,1.7);
  assert.throws(()=>custom.vehicleTCO('unknown',10000),/invalid vehicle TCO inputs/);
});

test('zero gasoline share preserves the previous diesel-only cost baseline exactly',()=>{
  const oldState=Baseline.init();oldState.teams.forEach(t=>{t.difficulty='strategic'});
  const newEngine=Engine.createEngine({gasolineFleetShare:0});
  const newState=newEngine.init();newState.teams.forEach(t=>{t.difficulty='strategic'});
  const oldFuel=Baseline.calc(oldState).rows[0].costDetail.fuel;
  const newFuel=newEngine.calc(newState).rows[0].costDetail.fuel;
  assert.equal(newFuel,oldFuel);
});

test('8 groups expose reconciled mixed-fuel results across eight annual scenario runs',()=>{
  const e=Engine.createEngine();
  const s=e.init();
  for(let year=1;year<=8;year++){
    s.year=year;s.event=(year-1)%e.E.length;
    const out=e.calc(s);
    assert.equal(out.rows.length,8);
    for(const row of out.rows){
      const f=row.fuelBreakdown;
      assert.ok(f);
      assert.ok(Math.abs(f.totalCost-f.dieselCost-f.gasolineCost-f.electricityCost)<1e-8);
      assert.ok(Math.abs(f.totalFuelLitres-f.dieselLitres-f.gasolineLitres)<1e-8);
      assert.ok(Number.isFinite(row.profit)&&Number.isFinite(row.cash));
    }
  }
});

test('便民快巴 fuel breakdown remains separate and reconciles into team total',()=>{
  const e=Engine.createEngine();
  const s=e.init();s.regional=true;s.year=4;
  s.teams.forEach(t=>{e.regionalStart(t,true);t.difficulty='strategic';e.applyGates(t,4,8);t.d.fastBusBuses=1;t.d.fastBusTrips=6;t.d.fastBusCorridor=1;});
  const out=e.calc(s);
  assert.ok(out.fastBusMarket && out.fastBusMarket.demand>0);
  const row=out.rows[0];
  assert.ok(row.fastBus);
  assert.ok(row.fastBus.dieselLitres>0 && row.fastBus.gasolineLitres>0);
  assert.ok(row.fuelBreakdown.totalFuelLitres>=row.fastBus.totalFuelLitres);
  assert.ok(Math.abs(row.fastBus.fuelCost-row.fastBus.dieselCost-row.fastBus.gasolineCost-row.fastBus.electricityCost)<1e-8);
});

test('mixed-fuel configuration rejects impossible shares and invalid energy prices',()=>{
  assert.throws(()=>Engine.createEngine({gasolineFleetShare:1.01}),/行业参数无效：gasolineFleetShare/);
  assert.throws(()=>Engine.createEngine({gasolineYuanPerLitre:0}),/行业参数无效：gasolineYuanPerLitre/);
});

test('Coaster gasoline seating capacity is lower than diesel coach and feeds route capacity',()=>{
  const e=Engine.createEngine();
  assert.equal(e.FUEL_PROFILE.dieselSeats,39);
  assert.equal(e.FUEL_PROFILE.gasolineSeats,23);
  assert.equal(e.fleetSeatCapacity(team(),{},0,10),374);
  const mixedEV=e.fleetSeatCapacity(team(),{evRoute0:2},0,10);
  assert.equal(mixedEV,377.2);
  const s=e.init();s.teams.forEach(t=>{t.d.routes[0].buses=10;t.d.routes[0].trips=2;});
  const m=e.market(e.R[0],0,s,s.teams.map(()=>false));
  assert.equal(m.caps[0],e.fleetSeatCapacity(s.teams[0],s.teams[0].d,0,10)*2*e.parameters.days/10000);
});
