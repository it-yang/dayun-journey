'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const sourcePath = path.join(__dirname, '../regression/pt4/src/quarterly-transactions.js');
const source = fs.readFileSync(sourcePath, 'utf8');
const match = source.match(/function transferVehicleRecord\(v, ownerTeamId, gross\) \{[\s\S]*?\n\}\nfunction vehicleProfile\(v\) \{[\s\S]*?\n\}/);
assert.ok(match, 'PT4 source must provide profile-preserving vehicle transfer helpers');
const sandbox = { structuredClone };
vm.runInNewContext(`const clone=structuredClone;\n${match[0]}\nthis.helpers={transferVehicleRecord,vehicleProfile};`, sandbox);

test('vehicle sale preserves diesel, gasoline and electric operating profiles', () => {
  const samples = [
    { propulsion: 'diesel', litresPer100Km: 28, seats: 39 },
    { propulsion: 'gasoline', litresPer100Km: 19.5, seats: 23 },
    { propulsion: 'electric', kwhPer100Km: 95, batteryCapacityKwh: 420, socKwh: 210, batteryHealth: 88, seats: 39 }
  ];
  for (const [i, profile] of samples.entries()) {
    const original = { id: `V-${i}`, type: 'coach', ownerTeamId: 'SELLER', gross: 60, dep: 12, maxDailyKm: 650, ...profile };
    const moved = sandbox.helpers.transferVehicleRecord(original, 'BUYER', 48);
    assert.equal(moved.ownerTeamId, 'BUYER');
    assert.equal(moved.gross, 48);
    assert.equal(moved.dep, 0);
    for (const [key, value] of Object.entries(profile)) assert.deepEqual(moved[key], value);
    assert.equal(original.ownerTeamId, 'SELLER');
    assert.equal(original.gross, 60);
  }
});

test('vehicle asset profile snapshot deep-clones battery component records', () => {
  const vehicle = { propulsion: 'electric', kwhPer100Km: 95, batteryCapacityKwh: 420, batteryComponents: [{ id: 'BAT-01', bookValue: 12 }] };
  const profile = sandbox.helpers.vehicleProfile(vehicle);
  profile.batteryComponents[0].bookValue = 1;
  assert.equal(vehicle.batteryComponents[0].bookValue, 12);
});

test('vehicle sale and capital acquisition both use the same preservation helper', () => {
  assert.match(source, /buyer\.vehicles\.push\(\{ \.\.\.transferVehicleRecord\(v, t\.buyerTeamId, t\.price\)/);
  assert.match(source, /buyer\.vehicles\.push\(\{\.\.\.transferVehicleRecord\(v, d\.buyerId, fair\)/);
  assert.match(source, /row\.vehicleProfile=vehicleProfile\(v\)/);
});
