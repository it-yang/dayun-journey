'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { patchAssets, patchTransactions } = require('../patches/apply-17i-hybrid-asset-patch');

const assetSource = [
"if (!v.vehicleId || !v.ownerTeamId || !['diesel', 'electric'].includes(v.propulsion)) fail('VEHICLE_FIELDS_INVALID', '车辆编号、所有人或动力类型非法');",
"if (v.propulsion === 'diesel') { v.litresPer100Km = num(v.litresPer100Km ?? 28, 'litresPer100Km', 0.01, 200); }",
"  else {",
"  let energyRequiredKwh = 0, fuelLitres = 0, energyCost = 0, chargedKwh = 0;",
"  if (vehicle.propulsion === 'electric') {",
"    energyRequiredKwh = totalKm * vehicle.kwhPer100Km / 100;",
"    const sessions = state.chargeSessions.filter(s => s.vehicleId === vehicle.vehicleId && s.periodId === periodId);",
"    if (sessions.some(s => s.teamId !== input.teamId)) fail('CHARGE_TEAM_MISMATCH', '充电费用承担企业必须与本期车辆运营企业一致');",
"    chargedKwh = sessions.reduce((sum, s) => sum + s.energyKwh, 0);",
"    const available = vehicle.socKwh + chargedKwh;",
"    if (available + 1e-8 < energyRequiredKwh) fail('EV_CHARGE_INSUFFICIENT', '当前电量和已预约充电量不足以完成本季度运营', { availableKwh: available, requiredKwh: energyRequiredKwh });",
"    energyCost = money(sessions.reduce((sum, s) => sum + s.cost, 0));",
"  } else {",
"    fuelLitres = totalKm * vehicle.litresPer100Km / 100;",
"    const fuelPrice = num(input.fuelPricePerLitre, 'fuelPricePerLitre', 0.01, 1000);",
"    energyCost = money(fuelLitres * fuelPrice / 10000);",
"  }",
"  const schedule = { scheduleId: input.scheduleId || `${vehicle.vehicleId}:${periodId}`, vehicleId: vehicle.vehicleId, teamId: input.teamId, maintenancePayerTeamId, businessId: input.businessId, routeId: input.routeId, periodId, dailyKm, operatingDays, totalKm, energyRequiredKwh: money(energyRequiredKwh), chargedKwh: money(chargedKwh), fuelLitres: money(fuelLitres), energyCost, maintenanceCost };",
"  const journals = [], summary = { periodId, vehicles: [], stations: [], energyCost: 0, maintenanceCost: 0, depreciation: 0, totalKm: 0, totalEnergyKwh: 0 };",
"    const rows = schedules.filter(s => s.vehicleId === v.vehicleId), km = rows.reduce((s, x) => s + x.totalKm, 0), energy = rows.reduce((s, x) => s + x.energyRequiredKwh, 0), fuelCost = rows.reduce((s, x) => s + (x.fuelLitres ? x.energyCost : 0), 0), maintenance = rows.reduce((s, x) => s + x.maintenanceCost, 0);",
"    summary.vehicles.push({ vehicleId: v.vehicleId, km, depreciation: totalDep, energyCost, maintenanceCost: maintenance, bookValue: money(v.bookValue + (v.batteryComponents || []).reduce((s, b) => s + b.bookValue, 0)), batteryHealth: v.batteryHealth ?? null, batteryReplacementDue: v.batteryReplacementDue ?? false, socKwh: v.socKwh ?? null });",
"    summary.totalKm += km; summary.totalEnergyKwh += energy; summary.depreciation = money(summary.depreciation + totalDep); summary.energyCost = money(summary.energyCost + energyCost); summary.maintenanceCost = money(summary.maintenanceCost + maintenance);",
"  return state.vehicles.map(v => ({ vehicleId: v.vehicleId, ownerTeamId: v.ownerTeamId, bookValue: money(v.bookValue + (v.batteryComponents || []).reduce((sum, b) => sum + b.bookValue, 0)), status: v.status, propulsion: v.propulsion }));"
].join('\n');

const transactionSource = [
"function sum(a, f) { return round(a.reduce((s, x) => s + f(x), 0)); }",
"assets.push({ id: `VEHICLE:${t.id}:${v.id}`, ownerId: t.id, kind: 'vehicle', bookValue: book, status: 'active', encumbered: false, activeContractIds: [] });",
"    buyer.vehicles.push({ id: t.vehicleId, type: v.type, gross: t.price, dep: 0 });",
"      const v=seller.vehicles.splice(idx,1)[0]; buyer.vehicles.push({id:v.id,type:v.type,gross:fair,dep:0});",
"row.ownerId=t.id;row.bookValue=round(Math.max(0,v.gross-v.dep));row.status='active';n.assets[id]=row;vehicleBook+=row.bookValue;"
].join('\n');

test('assets patch adds gasoline and independent diesel/gasoline price paths', () => {
  const out = patchAssets(assetSource);
  for (const marker of ['gasoline', 'dieselPricePerLitre', 'gasolinePricePerLitre', 'dieselLitres', 'gasolineLitres', 'electricKwh']) assert.ok(out.includes(marker), marker);
  assert.ok(out.includes('input.dieselPricePerLitre ?? input.fuelPricePerLitre'), 'legacy price alias remains diesel-only');
  assert.ok(out.includes(': input.gasolinePricePerLitre'), 'gasoline requires its own configured price');
  assert.ok(out.includes("num(v.litresPer100Km, 'litresPer100Km'"), 'gasoline consumption must be explicit');
  assert.ok(out.includes('...clone(v)'), 'commercial registry preserves full vehicle profile');
});

test('transactions preserve vehicle propulsion and operating profile on sale and acquisition', () => {
  const out = patchTransactions(transactionSource);
  for (const marker of ['function transferVehicleRecord(v, ownerTeamId, gross)', 'function vehicleProfile(v)', 'vehicleProfile: vehicleProfile(v)', 'transferVehicleRecord(v, t.buyerTeamId, t.price)', 'transferVehicleRecord(v, d.buyerId, fair)', 'row.vehicleProfile=vehicleProfile(v)']) assert.ok(out.includes(marker), marker);
});

test('patches are idempotent', () => {
  const a = patchAssets(assetSource); assert.equal(patchAssets(a), a);
  const t = patchTransactions(transactionSource); assert.equal(patchTransactions(t), t);
});

test('patches fail closed on unexpected source versions', () => {
  assert.throws(() => patchAssets('unrecognized assets source'), /expected exactly one source anchor/);
  assert.throws(() => patchTransactions('unrecognized transaction source'), /expected exactly one source anchor/);
});
