'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Assets = require('../vendor/pt4/src/assets');
const { auditCalibrationManifest, buildPeriodBusinessLedger, reconcileRevenueBuckets, buildBusinessEconomics, canonicalBusinessId } = require('../src/vehicle-ledger-adapter');

const vehicle = (vehicleId, propulsion, extra = {}) => ({
  vehicleId, ownerTeamId: 'T1', propulsion, acquisitionCost: 100, bookValue: 100, residualValue: 10,
  usefulLifeQuarters: 32, seats: propulsion === 'gasoline' ? 23 : 39, maxDailyKm: 900,
  maintenanceCostPerKm: 0.0002, fixedMaintenancePerQuarter: 0,
  ...(propulsion === 'diesel' ? { litresPer100Km: 30 } : {}),
  ...(propulsion === 'gasoline' ? { litresPer100Km: 20 } : {}),
  ...(propulsion === 'electric' ? { kwhPer100Km: 100, batteryCapacityKwh: 500, socKwh: 0 } : {}),
  ...extra
});
const assignment = (vehicleId, businessId, routeId, extra = {}) => ({
  vehicleId, teamId: 'T1', businessId, routeId, periodId: 'Y1Q1', dailyKm: 100, operatingDays: 20,
  ...(extra)
});
function mixedAssetState() {
  let state = Assets.createAssetState({
    vehicles: [vehicle('D1', 'diesel'), vehicle('G1', 'gasoline'), vehicle('E1', 'electric')],
    stations: [{ stationId: 'S1', ownerTeamId: 'T1', locationId: 'DEPOT-1', connectors: 1, powerKw: 100, tariffPerKwh: 1.2, acquisitionCost: 10, bookValue: 10, residualValue: 1, usefulLifeQuarters: 40, fixedMaintenancePerQuarter: 0, availableStartMinute: 0, availableEndMinute: 1440 }]
  });
  state = Assets.allocateVehicle(state, assignment('D1', 'enterprise-commute', 'COMMUTE-1', { dieselPricePerLitre: 7.5 })).state;
  state = Assets.allocateVehicle(state, assignment('G1', 'fastbus', 'FB-01', { gasolinePricePerLitre: 9 })).state;
  for (let day = 1; day <= 20; day++) state = Assets.bookChargeSession(state, { sessionId: `CHG-${day}`, vehicleId: 'E1', stationId: 'S1', teamId: 'T1', periodId: 'Y1Q1', serviceDay: day, startMinute: 0, endMinute: 60, energyKwh: 100 }).state;
  state = Assets.allocateVehicle(state, assignment('E1', 'airport-shuttle', 'AIR-01')).state;
  return state;
}
function calibrationFor(state, status = 'verified') {
  return { version: 'fleet-calibration-v1', effectiveFrom: '2026-01-01', vehicles: state.vehicles.map(v => ({
    vehicleId: v.vehicleId, propulsion: v.propulsion, status, effectiveFrom: '2026-01-01',
    energyPrices: v.propulsion === 'diesel' ? { dieselPricePerLitre: 7.5 } : v.propulsion === 'gasoline' ? { gasolinePricePerLitre: 9 } : { electricityPricePerKwh: 1.2 },
    evidence: { vehicleRegistry: `vehicle-register:${v.vehicleId}`, energyConsumption: `energy-test:${v.vehicleId}`, energyPrice: `energy-contract:${v.propulsion}` }
  })) };
}

test('PT20 maps per-vehicle diesel, gasoline and EV schedules to six separate business buckets', () => {
  const state = mixedAssetState();
  const closed = Assets.closeAssetPeriod(state, 'Y1Q1');
  const ledger = buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1', closeSummary: closed.summary });
  assert.equal(ledger.settlementStatus, 'closed');
  assert.deepEqual(ledger.powertrainCounts, { diesel: 1, gasoline: 1, electric: 1 });
  assert.equal(ledger.totals.dieselLitres, 600);
  assert.equal(ledger.totals.gasolineLitres, 400);
  assert.equal(ledger.totals.electricityKwh, 2000);
  assert.equal(ledger.totals.dieselCost, 0.45);
  assert.equal(ledger.totals.gasolineCost, 0.36);
  assert.equal(ledger.businesses.find(x => x.businessId === 'enterprise-commute').dieselCost, 0.45);
  assert.equal(ledger.businesses.find(x => x.businessId === 'fastbus').gasolinePricePerLitre, 9);
  assert.equal(ledger.totals.electricityCost, 0.24);
  assert.equal(closed.summary.electricityCost, 0.24);
  const fast = ledger.businesses.find(x => x.businessId === 'fastbus');
  assert.equal(fast.gasolineLitres, 400);
  assert.equal(fast.dieselLitres, 0);
  assert.equal(fast.electricityKwh, 0);
  assert.ok(fast.directCost > 0);
  const airport = ledger.businesses.find(x => x.businessId === 'airport-shuttle');
  assert.equal(airport.electricityKwh, 2000);
  assert.equal(airport.gasolineLitres, 0);
});

test('pre-close ledger explicitly marks depreciation incomplete rather than treating it as zero', () => {
  const ledger = buildPeriodBusinessLedger(mixedAssetState(), { periodId: 'Y1Q1', teamId: 'T1' });
  assert.equal(ledger.settlementStatus, 'pre-close');
  assert.equal(ledger.depreciationComplete, false);
  assert.equal(ledger.businesses.find(x => x.businessId === 'fastbus').directCost, null);
});

test('closed ledger reconciles vehicle energy and maintenance to asset close summary', () => {
  const state = mixedAssetState();
  const closed = Assets.closeAssetPeriod(state, 'Y1Q1');
  const changedClose = structuredClone(closed.summary);
  changedClose.vehicles.find(x => x.vehicleId === 'D1').energyCost += 1;
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1', closeSummary: changedClose }), { code: 'PT20_ENERGY_COST_RECONCILIATION_FAILED' });
});

test('business and route subtotals reconcile to the same unique vehicle schedule set', () => {
  const state = mixedAssetState();
  const ledger = buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1' });
  assert.equal(ledger.businesses.reduce((s,x)=>s+x.vehicles,0), 3);
  assert.equal(ledger.routes.reduce((s,x)=>s+x.vehicles,0), 3);
  assert.equal(ledger.routes.length, 3);
  assert.equal(ledger.businesses.reduce((s,x)=>s+x.gasolineLitres,0), ledger.totals.gasolineLitres);
});

test('vehicle double booking in a period is rejected at the adapter boundary', () => {
  const state = mixedAssetState();
  state.schedules.push({ ...state.schedules[0], scheduleId: 'D1:DUPLICATE', routeId: 'R2' });
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1' }), { code: 'PT20_VEHICLE_DOUBLE_BOOKED' });
});

test('unknown business identifiers fail closed instead of disappearing from business reporting', () => {
  const state = mixedAssetState();
  state.schedules[0].businessId = 'digital-platform';
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1' }), { code: 'PT20_BUSINESS_ID_UNKNOWN' });
});

test('propulsion mismatch and cross-unit energy leakage are rejected', () => {
  const state = mixedAssetState();
  state.schedules[0].gasolineLitres = 2;
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1' }), { code: 'PT20_ENERGY_UNIT_LEAK' });
  const other = mixedAssetState(); other.schedules[0].propulsion = 'gasoline';
  assert.throws(() => buildPeriodBusinessLedger(other, { periodId: 'Y1Q1', teamId: 'T1' }), { code: 'PT20_POWERTRAIN_MISMATCH' });
});

test('calibration audit is production-ready only with verified per-vehicle evidence', () => {
  const state = mixedAssetState();
  const audit = auditCalibrationManifest(state, calibrationFor(state));
  assert.equal(audit.readyForProduction, true);
  assert.equal(audit.activeVehicleCount, 3);
  assert.deepEqual(audit.powertrainCounts, { diesel: 1, gasoline: 1, electric: 1 });
  assert.equal(audit.combustionShares.diesel, 0.5);
  assert.equal(audit.combustionShares.gasoline, 0.5);
});

test('calibration audit blocks teaching placeholders, missing sources and stale vehicle profiles', () => {
  const state = mixedAssetState();
  const placeholder = auditCalibrationManifest(state, calibrationFor(state, 'teaching-placeholder'));
  assert.equal(placeholder.readyForProduction, false);
  assert.ok(placeholder.blockers.some(x => x.includes('不是verified')));
  const missing = calibrationFor(state); missing.vehicles[1].evidence.energyPrice = '';
  assert.equal(auditCalibrationManifest(state, missing).readyForProduction, false);
  const mismatch = calibrationFor(state); mismatch.vehicles[0].propulsion = 'gasoline';
  assert.equal(auditCalibrationManifest(state, mismatch).readyForProduction, false);
});

test('calibration audit catches duplicate vehicle records', () => {
  const state = mixedAssetState();
  const manifest = calibrationFor(state); manifest.vehicles.push({ ...manifest.vehicles[0] });
  assert.equal(auditCalibrationManifest(state, manifest).readyForProduction, false);
});

test('fuel and electricity units remain separate and are never added into one quantity', () => {
  const state = mixedAssetState();
  const ledger = buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1' });
  assert.equal(ledger.totals.dieselLitres + ledger.totals.gasolineLitres, 1000);
  assert.equal(ledger.totals.electricityKwh, 2000);
  assert.notEqual(ledger.totals.dieselLitres + ledger.totals.gasolineLitres, ledger.totals.dieselLitres + ledger.totals.gasolineLitres + ledger.totals.electricityKwh);
});

test('revenue reconciliation keeps airport and fastbus ticket revenue outside new-business revenue', () => {
  const out = reconcileRevenueBuckets({
    regularRoadTicketRevenue: 500, airportShuttleTicketRevenue: 300, fastBusTicketRevenue: 400,
    independentNewBusinessRevenue: [
      { businessId: 'custom-mobility', revenue: 100 }, { businessId: 'enterprise-commute', revenue: 200 },
      { businessId: 'tourism-charter', revenue: 250 }, { businessId: 'study-tourism', revenue: 150 }
    ]
  });
  assert.equal(out.ticketRevenue, 1200);
  assert.equal(out.independentNewBusinessRevenue, 700);
  assert.equal(out.totalRecognizedRevenue, 1900);
});

test('fastbus, airport shuttle and digital platform cannot be double-counted as independent new-business revenue', () => {
  for (const businessId of ['fastbus', 'airport-shuttle', 'digital-platform', '便民快巴']) {
    assert.throws(() => reconcileRevenueBuckets({ independentNewBusinessRevenue: [{ businessId, revenue: 100 }] }), { code: 'PT20_REVENUE_BUCKET_INVALID' });
  }
});

test('duplicate independent new-business revenue lines are rejected', () => {
  assert.throws(() => reconcileRevenueBuckets({ independentNewBusinessRevenue: [{ businessId: 'custom', revenue: 100 }, { businessId: 'custom-mobility', revenue: 200 }] }), { code: 'PT20_REVENUE_DUPLICATE' });
});

test('six-business economics keeps fastbus as an independent ticket business and marks missing fleet allocation', () => {
  const state = mixedAssetState();
  const close = Assets.closeAssetPeriod(state, 'Y1Q1');
  const ledger = buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1', closeSummary: close.summary });
  const economics = buildBusinessEconomics(ledger, {
    regularRoadTicketRevenue: 0, airportShuttleTicketRevenue: 300, fastBusTicketRevenue: 400,
    independentNewBusinessRevenue: [{ businessId: 'enterprise-commute', revenue: 200 }]
  });
  const fast = economics.rows.find(x => x.businessId === 'fastbus');
  assert.equal(fast.revenue, 400);
  assert.ok(fast.directCost > 0);
  assert.equal(fast.unallocatedRevenue, false);
  const custom = economics.rows.find(x => x.businessId === 'custom-mobility');
  assert.equal(custom.revenue, 0);
  assert.equal(custom.vehicleCount, 0);
});

test('canonical business aliases resolve to the six fixed business identifiers', () => {
  assert.equal(canonicalBusinessId('便民快巴'), 'fastbus');
  assert.equal(canonicalBusinessId('机场接驳'), 'airport-shuttle');
  assert.equal(canonicalBusinessId('旅游包车'), 'tourism-charter');
  assert.equal(canonicalBusinessId('数字出行平台'), null);
});

test('electric charge cost preserves sub-cent session precision and rounds once at period close', () => {
  let state = Assets.createAssetState({ vehicles: [vehicle('E2', 'electric', { kwhPer100Km: 100, batteryCapacityKwh: 500, socKwh: 0 })], stations: [{ stationId: 'S2', ownerTeamId: 'T1', locationId: 'DEPOT-2', connectors: 1, powerKw: 100, tariffPerKwh: 1.2, acquisitionCost: 10, bookValue: 10, residualValue: 1, usefulLifeQuarters: 40, fixedMaintenancePerQuarter: 0, availableStartMinute: 0, availableEndMinute: 1440 }] });
  for (let day = 1; day <= 20; day++) state = Assets.bookChargeSession(state, { sessionId: `E2-${day}`, vehicleId: 'E2', stationId: 'S2', teamId: 'T1', periodId: 'Y1Q1', serviceDay: day, startMinute: 0, endMinute: 60, energyKwh: 100 }).state;
  state = Assets.allocateVehicle(state, assignment('E2', 'fastbus', 'FB-02')).state;
  const sessionCostTotal = state.chargeSessions.reduce((sum, x) => sum + x.cost, 0);
  assert.ok(Math.abs(sessionCostTotal - 0.24) < 1e-8);
  const closed = Assets.closeAssetPeriod(state, 'Y1Q1');
  assert.equal(closed.summary.electricityCost, 0.24);
});

test('production ledger mode requires verified per-vehicle calibration and rejects price drift', () => {
  const state = mixedAssetState(); const close = Assets.closeAssetPeriod(state, 'Y1Q1');
  const manifest = calibrationFor(state);
  const ledger = buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1', closeSummary: close.summary, calibrationManifest: manifest, requireVerifiedCalibration: true });
  assert.equal(ledger.settlementStatus, 'closed');
  const drift = structuredClone(manifest); drift.vehicles.find(x => x.vehicleId === 'G1').energyPrices.gasolinePricePerLitre = 10;
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1', closeSummary: close.summary, calibrationManifest: drift, requireVerifiedCalibration: true }), { code: 'PT20_CALIBRATION_PRICE_MISMATCH' });
  const pending = structuredClone(manifest); pending.vehicles[0].status = 'pending';
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1', closeSummary: close.summary, calibrationManifest: pending, requireVerifiedCalibration: true }), { code: 'PT20_CALIBRATION_NOT_READY' });
});

test('PT20 rejects tampered EV charge-session cost against kWh and tariff', () => {
  const state = mixedAssetState();
  state.chargeSessions[0].cost += 0.01;
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1' }), { code: 'PT20_CHARGE_COST_RECONCILIATION_FAILED' });
});

test('PT20 rejects diesel and gasoline cost bucket drift from the schedule energy cost', () => {
  const diesel = mixedAssetState(); diesel.schedules.find(x => x.propulsion === 'diesel').dieselCost = 0;
  assert.throws(() => buildPeriodBusinessLedger(diesel, { periodId: 'Y1Q1', teamId: 'T1' }), { code: 'PT20_FUEL_COST_BUCKET_MISMATCH' });
  const gasoline = mixedAssetState(); gasoline.schedules.find(x => x.propulsion === 'gasoline').gasolineCost = 0;
  assert.throws(() => buildPeriodBusinessLedger(gasoline, { periodId: 'Y1Q1', teamId: 'T1' }), { code: 'PT20_FUEL_COST_BUCKET_MISMATCH' });
});

test('PT20 reconciles charge-session kWh with the schedule snapshot', () => {
  const state = mixedAssetState(); state.schedules.find(x => x.propulsion === 'electric').chargedKwh -= 1;
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1' }), { code: 'PT20_CHARGED_KWH_RECONCILIATION_FAILED' });
});

test('PT20 reconciles fuel volume with vehicle consumption profile and total kilometers', () => {
  const state = mixedAssetState(); state.schedules.find(x => x.propulsion === 'diesel').dieselLitres -= 10;
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1' }), { code: 'PT20_FUEL_CONSUMPTION_RECONCILIATION_FAILED' });
});

test('PT20 reconciles electric consumption with vehicle kWh profile and total kilometers', () => {
  const state = mixedAssetState(); state.schedules.find(x => x.propulsion === 'electric').energyRequiredKwh -= 10;
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1' }), { code: 'PT20_ELECTRIC_CONSUMPTION_RECONCILIATION_FAILED' });
});

test('PT20 closed asset ledger reconciles fuel litres and fuel cost buckets individually', () => {
  const state = mixedAssetState(); const closed = Assets.closeAssetPeriod(state, 'Y1Q1');
  const changed = structuredClone(closed.summary);
  changed.vehicles.find(x => x.vehicleId === 'G1').gasolineLitres += 1;
  assert.throws(() => buildPeriodBusinessLedger(state, { periodId: 'Y1Q1', teamId: 'T1', closeSummary: changed }), { code: 'PT20_GASOLINE_VOLUME_RECONCILIATION_FAILED' });
});

test('PT20 calibration audit rejects impossible calendar dates', () => {
  const state = mixedAssetState(); const manifest = calibrationFor(state);
  manifest.vehicles[0].effectiveFrom = '2026-02-30';
  const audit = auditCalibrationManifest(state, manifest);
  assert.equal(audit.readyForProduction, false);
  assert.ok(audit.blockers.some(x => x.includes('有效日期无效')));
});

test('PT20 calibration audit rejects manifest rows for unknown vehicle IDs', () => {
  const state = mixedAssetState(); const manifest = calibrationFor(state);
  manifest.vehicles.push({ ...structuredClone(manifest.vehicles[0]), vehicleId: 'GHOST-404' });
  const audit = auditCalibrationManifest(state, manifest);
  assert.equal(audit.readyForProduction, false);
  assert.ok(audit.blockers.some(x => x.includes('资产台账不存在')));
});
