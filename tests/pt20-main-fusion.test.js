'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../src/assets');
const L = require('../src/league');
const PT20 = require('../src/vehicle-ledger-adapter');
const Main = require('../src');

const vehicle = (vehicleId, propulsion, extra = {}) => ({
  vehicleId, ownerTeamId: 'T1', propulsion,
  acquisitionCost: 100, bookValue: 100, residualValue: 0,
  usefulLifeQuarters: 32, seats: 39, maxDailyKm: 900,
  maintenanceCostPerKm: 0.0002, ...extra
});
const assignment = (vehicleId, extra = {}) => ({
  vehicleId, teamId: 'T1', businessId: 'fastbus', routeId: 'FB-01',
  periodId: 'Y1Q1', dailyKm: 100, operatingDays: 20, ...extra
});

test('17J main entry exposes PT20 vehicle ledger and proposal-only AI bridge', () => {
  assert.equal(typeof Main.vehicleLedgerAdapter.buildPeriodBusinessLedger, 'function');
  assert.equal(typeof Main.aiProposalBridge.buildDecisionProposal, 'function');
  assert.equal(typeof Main.aiProposalBridge.assertProposalFresh, 'function');
});

test('17J league vehicle records retain configured diesel/gasoline/electric operating profiles', () => {
  const config = structuredClone(require('../config/league.json'));
  config.initialVehicles.electric = Math.max(1, config.initialVehicles.electric);
  config.initialVehicles.gasoline = Math.max(1, config.initialVehicles.gasoline);
  const s = L.initial(config);
  const byType = Object.fromEntries(['diesel','gasoline','electric'].map(type => [type, s.teams[0].vehicles.find(v => v.type === type)]));
  for (const type of Object.keys(byType)) assert.ok(byType[type], `missing ${type} starter vehicle`);
  assert.equal(byType.diesel.propulsion, 'diesel');
  assert.ok(byType.diesel.litresPer100Km > 0);
  assert.equal(byType.gasoline.propulsion, 'gasoline');
  assert.ok(byType.gasoline.litresPer100Km > 0);
  assert.equal(byType.electric.propulsion, 'electric');
  assert.ok(byType.electric.kwhPer100Km > 0);
  assert.ok(byType.diesel.seats > 0 && byType.gasoline.seats > 0 && byType.electric.seats > 0);
});

test('17J asset subledger separately records diesel and gasoline volume/cost', () => {
  let s = A.createAssetState({
    vehicles: [
      vehicle('D-01','diesel',{litresPer100Km:30}),
      vehicle('G-01','gasoline',{litresPer100Km:20})
    ]
  });
  s = A.allocateVehicle(s, assignment('D-01',{dieselPricePerLitre:7.5})).state;
  s = A.allocateVehicle(s, assignment('G-01',{gasolinePricePerLitre:9})).state;
  const closed = A.closeAssetPeriod(s,'Y1Q1');
  assert.equal(closed.summary.dieselLitres,600);
  assert.equal(closed.summary.gasolineLitres,400);
  assert.equal(closed.summary.dieselCost,0.45);
  assert.equal(closed.summary.gasolineCost,0.36);
  assert.equal(closed.summary.totalFuelLitres,1000);
});

test('17J electric charging preserves sub-cent source precision and separates kWh from litres', () => {
  let s = A.createAssetState({
    vehicles:[vehicle('E-01','electric',{kwhPer100Km:90,batteryCapacityKwh:2000,socKwh:0})],
    stations:[{stationId:'S-01',ownerTeamId:'T1',locationId:'DEPOT-01',connectors:1,powerKw:200,tariffPerKwh:0.8,acquisitionCost:10,bookValue:10,residualValue:0,usefulLifeQuarters:40}]
  });
  s = A.bookChargeSession(s,{sessionId:'CH-01',vehicleId:'E-01',stationId:'S-01',teamId:'T1',periodId:'Y1Q1',serviceDay:1,startMinute:0,endMinute:540,energyKwh:1800}).state;
  s = A.allocateVehicle(s,assignment('E-01')).state;
  const closed=A.closeAssetPeriod(s,'Y1Q1');
  assert.equal(closed.summary.totalFuelLitres,0);
  assert.equal(closed.summary.dieselLitres,0);
  assert.equal(closed.summary.gasolineLitres,0);
  assert.equal(closed.summary.electricKwh,1800);
  assert.ok(closed.summary.electricityCost > 0);
});

test('17J six-business revenue buckets keep fastbus ticket revenue out of independent new-business revenue', () => {
  const out=PT20.reconcileRevenueBuckets({
    regularRoadTicketRevenue:500,
    airportShuttleTicketRevenue:300,
    fastBusTicketRevenue:400,
    independentNewBusinessRevenue:[{businessId:'enterprise-commute',revenue:200}]
  });
  assert.equal(out.ticketRevenue,1200);
  assert.equal(out.independentNewBusinessRevenue,200);
  assert.equal(out.totalRecognizedRevenue,1400);
  assert.throws(()=>PT20.reconcileRevenueBuckets({
    fastBusTicketRevenue:400,
    independentNewBusinessRevenue:[{businessId:'fastbus',revenue:400}]
  }),{code:'PT20_REVENUE_BUCKET_INVALID'});
});
