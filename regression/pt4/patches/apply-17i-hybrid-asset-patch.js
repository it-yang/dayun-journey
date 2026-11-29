'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
function sha256(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function replaceExactly(source, before, after, label) {
  if (source.includes(after)) return source;
  const count = source.split(before).length - 1;
  if (count !== 1) throw new Error(`${label}: expected exactly one source anchor, found ${count}; no files were written`);
  return source.replace(before, after);
}
function patchAssets(source) {
  let s = source;
  s = replaceExactly(s,
    "if (!v.vehicleId || !v.ownerTeamId || !['diesel', 'electric'].includes(v.propulsion)) fail('VEHICLE_FIELDS_INVALID', '车辆编号、所有人或动力类型非法');",
    "if (!v.vehicleId || !v.ownerTeamId || !['diesel', 'gasoline', 'electric'].includes(v.propulsion)) fail('VEHICLE_FIELDS_INVALID', '车辆编号、所有人或动力类型非法');",
    'assets.js propulsion enum');
  s = replaceExactly(s,
    "if (v.propulsion === 'diesel') { v.litresPer100Km = num(v.litresPer100Km ?? 28, 'litresPer100Km', 0.01, 200); }\n  else {",
    "if (v.propulsion === 'diesel') { v.litresPer100Km = num(v.litresPer100Km ?? 28, 'litresPer100Km', 0.01, 200); }\n  else if (v.propulsion === 'gasoline') { v.litresPer100Km = num(v.litresPer100Km, 'litresPer100Km', 0.01, 200); }\n  else {",
    'assets.js fuel consumption profile');
  s = replaceExactly(s,
`  let energyRequiredKwh = 0, fuelLitres = 0, energyCost = 0, chargedKwh = 0;
  if (vehicle.propulsion === 'electric') {
    energyRequiredKwh = totalKm * vehicle.kwhPer100Km / 100;
    const sessions = state.chargeSessions.filter(s => s.vehicleId === vehicle.vehicleId && s.periodId === periodId);
    if (sessions.some(s => s.teamId !== input.teamId)) fail('CHARGE_TEAM_MISMATCH', '充电费用承担企业必须与本期车辆运营企业一致');
    chargedKwh = sessions.reduce((sum, s) => sum + s.energyKwh, 0);
    const available = vehicle.socKwh + chargedKwh;
    if (available + 1e-8 < energyRequiredKwh) fail('EV_CHARGE_INSUFFICIENT', '当前电量和已预约充电量不足以完成本季度运营', { availableKwh: available, requiredKwh: energyRequiredKwh });
    energyCost = money(sessions.reduce((sum, s) => sum + s.cost, 0));
  } else {
    fuelLitres = totalKm * vehicle.litresPer100Km / 100;
    const fuelPrice = num(input.fuelPricePerLitre, 'fuelPricePerLitre', 0.01, 1000);
    energyCost = money(fuelLitres * fuelPrice / 10000);
  }`,
`  let energyRequiredKwh = 0, fuelLitres = 0, dieselLitres = 0, gasolineLitres = 0, energyCost = 0, dieselCost = 0, gasolineCost = 0, chargedKwh = 0;
  if (vehicle.propulsion === 'electric') {
    energyRequiredKwh = totalKm * vehicle.kwhPer100Km / 100;
    const sessions = state.chargeSessions.filter(s => s.vehicleId === vehicle.vehicleId && s.periodId === periodId);
    if (sessions.some(s => s.teamId !== input.teamId)) fail('CHARGE_TEAM_MISMATCH', '充电费用承担企业必须与本期车辆运营企业一致');
    chargedKwh = sessions.reduce((sum, s) => sum + s.energyKwh, 0);
    const available = vehicle.socKwh + chargedKwh;
    if (available + 1e-8 < energyRequiredKwh) fail('EV_CHARGE_INSUFFICIENT', '当前电量和已预约充电量不足以完成本季度运营', { availableKwh: available, requiredKwh: energyRequiredKwh });
    energyCost = money(sessions.reduce((sum, s) => sum + s.cost, 0));
  } else {
    fuelLitres = totalKm * vehicle.litresPer100Km / 100;
    const isDiesel = vehicle.propulsion === 'diesel';
    dieselLitres = isDiesel ? fuelLitres : 0;
    gasolineLitres = isDiesel ? 0 : fuelLitres;
    const priceField = isDiesel ? 'dieselPricePerLitre' : 'gasolinePricePerLitre';
    const price = isDiesel ? (input.dieselPricePerLitre ?? input.fuelPricePerLitre) : input.gasolinePricePerLitre;
    const fuelPrice = num(price, priceField, 0.01, 1000);
    energyCost = money(fuelLitres * fuelPrice / 10000);
    dieselCost = isDiesel ? energyCost : 0;
    gasolineCost = isDiesel ? 0 : energyCost;
  }`,
    'assets.js mixed-fuel allocation');
  s = replaceExactly(s,
    "  const schedule = { scheduleId: input.scheduleId || `${vehicle.vehicleId}:${periodId}`, vehicleId: vehicle.vehicleId, teamId: input.teamId, maintenancePayerTeamId, businessId: input.businessId, routeId: input.routeId, periodId, dailyKm, operatingDays, totalKm, energyRequiredKwh: money(energyRequiredKwh), chargedKwh: money(chargedKwh), fuelLitres: money(fuelLitres), energyCost, maintenanceCost };",
    "  const schedule = { scheduleId: input.scheduleId || `${vehicle.vehicleId}:${periodId}`, vehicleId: vehicle.vehicleId, propulsion: vehicle.propulsion, teamId: input.teamId, maintenancePayerTeamId, businessId: input.businessId, routeId: input.routeId, periodId, dailyKm, operatingDays, totalKm, energyRequiredKwh: money(energyRequiredKwh), chargedKwh: money(chargedKwh), fuelLitres: money(fuelLitres), dieselLitres: money(dieselLitres), gasolineLitres: money(gasolineLitres), dieselCost, gasolineCost, energyCost, maintenanceCost };",
    'assets.js schedule energy dimensions');
  s = replaceExactly(s,
    "  const journals = [], summary = { periodId, vehicles: [], stations: [], energyCost: 0, maintenanceCost: 0, depreciation: 0, totalKm: 0, totalEnergyKwh: 0 };",
    "  const journals = [], summary = { periodId, vehicles: [], stations: [], energyCost: 0, dieselCost: 0, gasolineCost: 0, electricityCost: 0, dieselLitres: 0, gasolineLitres: 0, totalFuelLitres: 0, electricKwh: 0, maintenanceCost: 0, depreciation: 0, totalKm: 0, totalEnergyKwh: 0 };",
    'assets.js period summary schema');
  s = replaceExactly(s,
    "    const rows = schedules.filter(s => s.vehicleId === v.vehicleId), km = rows.reduce((s, x) => s + x.totalKm, 0), energy = rows.reduce((s, x) => s + x.energyRequiredKwh, 0), fuelCost = rows.reduce((s, x) => s + (x.fuelLitres ? x.energyCost : 0), 0), maintenance = rows.reduce((s, x) => s + x.maintenanceCost, 0);",
    "    const rows = schedules.filter(s => s.vehicleId === v.vehicleId), km = rows.reduce((s, x) => s + x.totalKm, 0), energy = rows.reduce((s, x) => s + x.energyRequiredKwh, 0), dieselLitres = rows.reduce((s, x) => s + (x.dieselLitres ?? (x.propulsion === 'electric' ? 0 : (x.fuelLitres || 0))), 0), gasolineLitres = rows.reduce((s, x) => s + (x.gasolineLitres || 0), 0), fuelCost = rows.reduce((s, x) => s + ((x.fuelLitres || 0) ? x.energyCost : 0), 0), dieselCost = rows.reduce((s, x) => s + (x.dieselCost ?? (x.propulsion === 'electric' ? 0 : ((x.fuelLitres || 0) ? x.energyCost : 0))), 0), gasolineCost = rows.reduce((s, x) => s + (x.gasolineCost || 0), 0), maintenance = rows.reduce((s, x) => s + x.maintenanceCost, 0);",
    'assets.js period fuel aggregation');
  s = replaceExactly(s,
    "    summary.vehicles.push({ vehicleId: v.vehicleId, km, depreciation: totalDep, energyCost, maintenanceCost: maintenance, bookValue: money(v.bookValue + (v.batteryComponents || []).reduce((s, b) => s + b.bookValue, 0)), batteryHealth: v.batteryHealth ?? null, batteryReplacementDue: v.batteryReplacementDue ?? false, socKwh: v.socKwh ?? null });",
    "    summary.vehicles.push({ vehicleId: v.vehicleId, propulsion: v.propulsion, km, dieselLitres, gasolineLitres, fuelLitres: dieselLitres + gasolineLitres, electricKwh: energy, dieselCost, gasolineCost, electricityCost: chargeCost, depreciation: totalDep, energyCost, maintenanceCost: maintenance, bookValue: money(v.bookValue + (v.batteryComponents || []).reduce((s, b) => s + b.bookValue, 0)), batteryHealth: v.batteryHealth ?? null, batteryReplacementDue: v.batteryReplacementDue ?? false, socKwh: v.socKwh ?? null });",
    'assets.js vehicle summary');
  s = replaceExactly(s,
    "    summary.totalKm += km; summary.totalEnergyKwh += energy; summary.depreciation = money(summary.depreciation + totalDep); summary.energyCost = money(summary.energyCost + energyCost); summary.maintenanceCost = money(summary.maintenanceCost + maintenance);",
    "    summary.totalKm += km; summary.totalEnergyKwh += energy; summary.electricKwh += energy; summary.dieselLitres += dieselLitres; summary.gasolineLitres += gasolineLitres; summary.totalFuelLitres += dieselLitres + gasolineLitres; summary.dieselCost = money(summary.dieselCost + dieselCost); summary.gasolineCost = money(summary.gasolineCost + gasolineCost); summary.electricityCost = money(summary.electricityCost + chargeCost); summary.depreciation = money(summary.depreciation + totalDep); summary.energyCost = money(summary.energyCost + energyCost); summary.maintenanceCost = money(summary.maintenanceCost + maintenance);",
    'assets.js period totals');
  s = replaceExactly(s,
    "  return state.vehicles.map(v => ({ vehicleId: v.vehicleId, ownerTeamId: v.ownerTeamId, bookValue: money(v.bookValue + (v.batteryComponents || []).reduce((sum, b) => sum + b.bookValue, 0)), status: v.status, propulsion: v.propulsion }));",
    "  return state.vehicles.map(v => ({ ...clone(v), bookValue: money(v.bookValue + (v.batteryComponents || []).reduce((sum, b) => sum + b.bookValue, 0)), status: v.status, propulsion: v.propulsion }));",
    'assets.js commercial vehicle registry profile');
  return s;
}
function patchTransactions(source) {
  let s = source;
  s = replaceExactly(s,
    "function sum(a, f) { return round(a.reduce((s, x) => s + f(x), 0)); }",
    "function sum(a, f) { return round(a.reduce((s, x) => s + f(x), 0)); }\nfunction transferVehicleRecord(v, ownerTeamId, gross) {\n  const moved = { ...clone(v), gross, dep: 0 };\n  if (Object.prototype.hasOwnProperty.call(moved, 'ownerTeamId')) moved.ownerTeamId = ownerTeamId;\n  if (Object.prototype.hasOwnProperty.call(moved, 'teamId')) moved.teamId = ownerTeamId;\n  return moved;\n}\nfunction vehicleProfile(v) {\n  const keys = ['propulsion','litresPer100Km','kwhPer100Km','batteryCapacityKwh','socKwh','batteryHealth','batteryDegradationPer10000Km','batteryReplacementThreshold','batteryReplacementDue','batteryComponents','seats','maxDailyKm','maintenanceCostPerKm','fixedMaintenancePerQuarter'];\n  return Object.fromEntries(keys.filter(k => v[k] !== undefined).map(k => [k, clone(v[k])]));\n}",
    'quarterly-transactions.js vehicle profile helper');
  s = replaceExactly(s,
    "assets.push({ id: `VEHICLE:${t.id}:${v.id}`, ownerId: t.id, kind: 'vehicle', bookValue: book, status: 'active', encumbered: false, activeContractIds: [] });",
    "assets.push({ id: `VEHICLE:${t.id}:${v.id}`, ownerId: t.id, kind: 'vehicle', bookValue: book, status: 'active', encumbered: false, activeContractIds: [], vehicleProfile: vehicleProfile(v) });",
    'quarterly-transactions.js initial asset profile');
  s = replaceExactly(s,
    "    buyer.vehicles.push({ id: t.vehicleId, type: v.type, gross: t.price, dep: 0 });",
    "    buyer.vehicles.push({ ...transferVehicleRecord(v, t.buyerTeamId, t.price), id: t.vehicleId, type: v.type });",
    'quarterly-transactions.js vehicle sale profile');
  s = replaceExactly(s,
    "      const v=seller.vehicles.splice(idx,1)[0]; buyer.vehicles.push({id:v.id,type:v.type,gross:fair,dep:0});",
    "      const v=seller.vehicles.splice(idx,1)[0]; buyer.vehicles.push({...transferVehicleRecord(v, d.buyerId, fair),id:v.id,type:v.type}); asset.vehicleProfile = vehicleProfile(v);",
    'quarterly-transactions.js asset acquisition profile');
  s = replaceExactly(s,
    "row.ownerId=t.id;row.bookValue=round(Math.max(0,v.gross-v.dep));row.status='active';n.assets[id]=row;vehicleBook+=row.bookValue;",
    "row.ownerId=t.id;row.bookValue=round(Math.max(0,v.gross-v.dep));row.status='active';row.vehicleProfile=vehicleProfile(v);n.assets[id]=row;vehicleBook+=row.bookValue;",
    'quarterly-transactions.js capital asset sync profile');
  return s;
}
function apply(root, dryRun = false) {
  const files = ['assets.js', 'quarterly-transactions.js'];
  const before = Object.fromEntries(files.map(f => [f, fs.readFileSync(path.join(root, f), 'utf8')]));
  const after = { 'assets.js': patchAssets(before['assets.js']), 'quarterly-transactions.js': patchTransactions(before['quarterly-transactions.js']) };
  const report = files.map(f => ({ file: f, changed: before[f] !== after[f], beforeSha256: sha256(before[f]), afterSha256: sha256(after[f]) }));
  if (dryRun) return report;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backups = [];
  try {
    for (const f of files) {
      const full = path.join(root, f), backup = `${full}.pre-17i-${stamp}.bak`, temp = `${full}.17i.tmp`;
      fs.copyFileSync(full, backup, fs.constants.COPYFILE_EXCL); backups.push({ full, backup, temp });
      fs.writeFileSync(temp, after[f], 'utf8');
    }
    for (const b of backups) fs.renameSync(b.temp, b.full);
  } catch (err) {
    for (const b of backups) {
      if (fs.existsSync(b.backup)) fs.copyFileSync(b.backup, b.full);
      if (fs.existsSync(b.temp)) fs.unlinkSync(b.temp);
    }
    throw err;
  }
  return report;
}
if (require.main === module) {
  const args = process.argv.slice(2), dryRun = args.includes('--dry-run'), rootIndex = args.indexOf('--root');
  const root = rootIndex >= 0 ? path.resolve(args[rootIndex + 1]) : process.cwd();
  try { process.stdout.write(JSON.stringify({ mode: dryRun ? 'dry-run' : 'applied', root, report: apply(root, dryRun) }, null, 2) + '\n'); }
  catch (err) { process.stderr.write(`PATCH_ABORTED: ${err.message}\n`); process.exitCode = 1; }
}
module.exports = { patchAssets, patchTransactions, apply };
