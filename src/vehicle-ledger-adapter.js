'use strict';

const crypto = require('node:crypto');

const BUSINESS = Object.freeze({
  'custom-mobility': { label: '定制客运', bucket: 'new-business' },
  'enterprise-commute': { label: '企业通勤', bucket: 'new-business' },
  'tourism-charter': { label: '旅游包车', bucket: 'new-business' },
  'study-tourism': { label: '研学文旅', bucket: 'new-business' },
  'airport-shuttle': { label: '机场接驳', bucket: 'ticket-business' },
  fastbus: { label: '便民快巴', bucket: 'ticket-business' }
});
const ALIASES = Object.freeze({
  custom: 'custom-mobility', customized: 'custom-mobility', 'custom-passenger': 'custom-mobility', '定制客运': 'custom-mobility',
  commute: 'enterprise-commute', '企业通勤': 'enterprise-commute',
  tourism: 'tourism-charter', charter: 'tourism-charter', '旅游包车': 'tourism-charter',
  'study-tour': 'study-tourism', '研学文旅': 'study-tourism',
  airport: 'airport-shuttle', '机场接驳': 'airport-shuttle',
  'convenience-fastbus': 'fastbus', '便民快巴': 'fastbus'
});
const POWERTRAINS = ['diesel', 'gasoline', 'electric'];
const n = (v, field, min = 0) => {
  if (!Number.isFinite(v) || v < min) throw Object.assign(new TypeError(`${field}必须是大于等于${min}的有限数值`), { code: 'PT20_NUMBER_INVALID', field, value: v });
  return v;
};
const money = v => Math.round((v + Number.EPSILON) * 100) / 100;
const closeEnough = (a, b, tolerance = 0.011) => Math.abs(Number(a) - Number(b)) <= tolerance;
const money8 = v => Math.round((v + Number.EPSILON) * 1e8) / 1e8;
const isIsoDate = value => { if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const d = new Date(`${value}T00:00:00.000Z`); return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value; };
const canonicalBusinessId = id => BUSINESS[id] ? id : (ALIASES[id] || null);
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
};
const digest = value => crypto.createHash('sha256').update(stable(value)).digest('hex');

function auditCalibrationManifest(assetState, manifest, { requireVerified = true } = {}) {
  const blockers = [];
  if (!assetState || !Array.isArray(assetState.vehicles)) throw new TypeError('assetState.vehicles缺失');
  if (!manifest || !Array.isArray(manifest.vehicles)) throw new TypeError('校准清单manifest.vehicles缺失');
  const byId = new Map(manifest.vehicles.map(v => [v.vehicleId, v]));
  if (byId.size !== manifest.vehicles.length) blockers.push('校准清单存在重复vehicleId');
  const assetIds = new Set(assetState.vehicles.map(v => v.vehicleId));
  for (const c of manifest.vehicles) if (!assetIds.has(c.vehicleId)) blockers.push(`${c.vehicleId}:校准清单包含资产台账不存在的车辆`);
  const active = assetState.vehicles.filter(v => v.status === 'active');
  const counts = { diesel: 0, gasoline: 0, electric: 0 };
  const rows = active.map(v => {
    if (!POWERTRAINS.includes(v.propulsion)) blockers.push(`${v.vehicleId}:动力类型无效`);
    else counts[v.propulsion]++;
    const c = byId.get(v.vehicleId);
    if (!c) { blockers.push(`${v.vehicleId}:缺少校准记录`); return { vehicleId: v.vehicleId, propulsion: v.propulsion, status: 'missing' }; }
    if (c.propulsion !== v.propulsion) blockers.push(`${v.vehicleId}:校准动力类型与资产台账不一致`);
    if (requireVerified && c.status !== 'verified') blockers.push(`${v.vehicleId}:校准状态不是verified`);
    if (!isIsoDate(c.effectiveFrom)) blockers.push(`${v.vehicleId}:有效日期无效或不存在`);
    const evidence = c.evidence || {};
    for (const key of ['vehicleRegistry', 'energyConsumption', 'energyPrice']) {
      if (typeof evidence[key] !== 'string' || !evidence[key].trim()) blockers.push(`${v.vehicleId}:缺少${key}证据引用`);
    }
    if (v.propulsion === 'diesel' && !(Number.isFinite(v.litresPer100Km) && v.litresPer100Km > 0)) blockers.push(`${v.vehicleId}:柴油油耗缺失`);
    if (v.propulsion === 'gasoline' && !(Number.isFinite(v.litresPer100Km) && v.litresPer100Km > 0)) blockers.push(`${v.vehicleId}:汽油油耗缺失`);
    if (v.propulsion === 'electric' && !(Number.isFinite(v.kwhPer100Km) && v.kwhPer100Km > 0 && Number.isFinite(v.batteryCapacityKwh) && v.batteryCapacityKwh > 0)) blockers.push(`${v.vehicleId}:电耗或电池容量缺失`);
    const prices = c.energyPrices || {};
    const priceKey = v.propulsion === 'diesel' ? 'dieselPricePerLitre' : v.propulsion === 'gasoline' ? 'gasolinePricePerLitre' : 'electricityPricePerKwh';
    const hasEvTariffs = v.propulsion === 'electric' && prices.electricityTariffs && Object.values(prices.electricityTariffs).some(x => Number.isFinite(x) && x > 0);
    if (!(Number.isFinite(prices[priceKey]) && prices[priceKey] > 0) && !hasEvTariffs) blockers.push(`${v.vehicleId}:缺少有效的${priceKey}`);
    if (!(Number.isFinite(v.seats) && v.seats > 0 && Number.isFinite(v.acquisitionCost) && v.acquisitionCost > 0)) blockers.push(`${v.vehicleId}:座位数或购置成本缺失`);
    return { vehicleId: v.vehicleId, propulsion: v.propulsion, status: c.status, effectiveFrom: c.effectiveFrom };
  });
  const combustion = counts.diesel + counts.gasoline;
  return {
    schemaVersion: 'pt20-calibration-audit-v1', readyForProduction: blockers.length === 0,
    activeVehicleCount: active.length, powertrainCounts: counts,
    combustionShares: combustion ? { diesel: counts.diesel / combustion, gasoline: counts.gasoline / combustion } : { diesel: 0, gasoline: 0 },
    vehicles: rows, blockers, sourceDigest: digest({ revision: assetState.revision, vehicles: rows, manifest })
  };
}

function dieselLitresFor(schedule) { return Number(schedule.dieselLitres ?? (schedule.propulsion === 'diesel' ? schedule.fuelLitres || 0 : 0)); }
function gasolineLitresFor(schedule) { return Number(schedule.gasolineLitres ?? (schedule.propulsion === 'gasoline' ? schedule.fuelLitres || 0 : 0)); }

function buildPeriodBusinessLedger(assetState, { periodId, teamId, closeSummary = null, calibrationManifest = null, requireVerifiedCalibration = false } = {}) {
  if (!assetState || !Array.isArray(assetState.vehicles) || !Array.isArray(assetState.schedules) || !Array.isArray(assetState.chargeSessions)) throw new TypeError('资产台账结构不完整');
  if (!periodId || !teamId) throw new TypeError('periodId和teamId必填');
  if (requireVerifiedCalibration && !calibrationManifest) throw Object.assign(new Error('生产模式必须提供逐车校准清单'), { code: 'PT20_CALIBRATION_REQUIRED' });
  const calibrationAudit = calibrationManifest ? auditCalibrationManifest(assetState, calibrationManifest, { requireVerified: true }) : null;
  if (calibrationAudit && !calibrationAudit.readyForProduction) throw Object.assign(new Error('车辆校准证据未达到生产门槛'), { code: 'PT20_CALIBRATION_NOT_READY', details: calibrationAudit.blockers });
  const calibrationById = new Map((calibrationManifest?.vehicles || []).map(v => [v.vehicleId, v]));
  const schedules = assetState.schedules.filter(s => s.periodId === periodId && s.teamId === teamId);
  const vehicleById = new Map(assetState.vehicles.map(v => [v.vehicleId, v]));
  const seen = new Set();
  const closeVehicles = new Map((closeSummary?.vehicles || []).map(v => [v.vehicleId, v]));
  const businessRows = new Map();
  const routeRows = new Map();
  const totals = { vehicles: 0, totalKm: 0, dieselLitres: 0, gasolineLitres: 0, electricityKwh: 0, chargedKwh: 0, dieselCost: 0, gasolineCost: 0, electricityCost: 0, maintenanceCost: 0, depreciation: 0 };

  for (const s of schedules) {
    if (seen.has(s.vehicleId)) throw Object.assign(new Error(`车辆${s.vehicleId}在${periodId}重复分配`), { code: 'PT20_VEHICLE_DOUBLE_BOOKED' });
    seen.add(s.vehicleId);
    const v = vehicleById.get(s.vehicleId);
    if (!v) throw Object.assign(new Error(`排班车辆${s.vehicleId}不在资产台账中`), { code: 'PT20_VEHICLE_NOT_FOUND' });
    if (v.propulsion !== s.propulsion) throw Object.assign(new Error(`车辆${s.vehicleId}动力类型与排班快照不一致`), { code: 'PT20_POWERTRAIN_MISMATCH' });
    const businessId = canonicalBusinessId(s.businessId);
    if (!businessId) throw Object.assign(new Error(`未知业务ID：${s.businessId}`), { code: 'PT20_BUSINESS_ID_UNKNOWN' });
    const expectedKm = n(s.dailyKm, 'dailyKm', 0) * n(s.operatingDays, 'operatingDays', 0);
    if (Math.abs(expectedKm - Number(s.totalKm || 0)) > 1e-6) throw Object.assign(new Error(`车辆${s.vehicleId}里程勾稽失败`), { code: 'PT20_KM_RECONCILIATION_FAILED' });
    const sessions = assetState.chargeSessions.filter(x => x.vehicleId === s.vehicleId && x.periodId === periodId);
    // Charge sessions are source records, not trusted totals: verify uniqueness, physical inputs and tariff math.
    const sessionIds = new Set();
    for (const session of sessions) {
      if (typeof session.sessionId !== 'string' || !session.sessionId.trim() || sessionIds.has(session.sessionId)) throw Object.assign(new Error(`车辆${s.vehicleId}充电会话编号缺失或重复`), { code: 'PT20_CHARGE_SESSION_ID_INVALID' });
      sessionIds.add(session.sessionId);
      if (s.propulsion !== 'electric') throw Object.assign(new Error(`非纯电车辆${s.vehicleId}存在充电会话`), { code: 'PT20_ENERGY_UNIT_LEAK' });
      const kwh = n(Number(session.energyKwh), 'charge.energyKwh', 0.000001);
      const tariff = n(Number(session.tariffPerKwh), 'charge.tariffPerKwh', 0.000001);
      const cost = n(Number(session.cost), 'charge.cost');
      const expectedCost = money8(kwh * tariff / 10000);
      if (!closeEnough(cost, expectedCost, 1e-7)) throw Object.assign(new Error(`车辆${s.vehicleId}充电会话${session.sessionId}电量、电价与费用不一致`), { code: 'PT20_CHARGE_COST_RECONCILIATION_FAILED' });
    }
    const calibration = calibrationById.get(s.vehicleId);
    if (calibrationManifest && calibration) {
      const prices = calibration.energyPrices || {};
      if (s.propulsion === 'diesel' && Math.abs(Number(s.dieselPricePerLitre) - Number(prices.dieselPricePerLitre)) > 1e-8) throw Object.assign(new Error(`车辆${s.vehicleId}柴油价格与已校准价格不一致`), { code: 'PT20_CALIBRATION_PRICE_MISMATCH' });
      if (s.propulsion === 'gasoline' && Math.abs(Number(s.gasolinePricePerLitre) - Number(prices.gasolinePricePerLitre)) > 1e-8) throw Object.assign(new Error(`车辆${s.vehicleId}汽油价格与已校准价格不一致`), { code: 'PT20_CALIBRATION_PRICE_MISMATCH' });
      if (s.propulsion === 'electric') for (const session of sessions) { const expected = prices.electricityTariffs?.[session.stationId] ?? prices.electricityPricePerKwh; if (Number.isFinite(expected) && Math.abs(session.tariffPerKwh - expected) > 1e-8) throw Object.assign(new Error(`车辆${s.vehicleId}充电站电价与已校准价格不一致`), { code: 'PT20_CALIBRATION_PRICE_MISMATCH' }); }
    }
    if (sessions.some(x => x.teamId !== teamId)) throw Object.assign(new Error(`车辆${s.vehicleId}充电费用承担企业不一致`), { code: 'PT20_CHARGE_TEAM_MISMATCH' });
    const chargedKwh = sessions.reduce((a, x) => a + n(x.energyKwh, 'charge.energyKwh'), 0);
    const electricityCost = sessions.reduce((a, x) => a + n(x.cost, 'charge.cost'), 0);
    const dieselLitres = n(Number(s.dieselLitres || 0), 'dieselLitres');
    const gasolineLitres = n(Number(s.gasolineLitres || 0), 'gasolineLitres');
    const electricityKwh = n(Number(s.energyRequiredKwh || 0), 'energyRequiredKwh');
    if (s.propulsion === 'electric') {
      const expectedRequiredKwh = money(n(Number(v.kwhPer100Km), 'vehicle.kwhPer100Km', 0.000001) * expectedKm / 100);
      if (!closeEnough(electricityKwh, expectedRequiredKwh, 0.011)) throw Object.assign(new Error(`车辆${s.vehicleId}电耗与车辆档案/运营里程不一致`), { code: 'PT20_ELECTRIC_CONSUMPTION_RECONCILIATION_FAILED' });
      if (!closeEnough(chargedKwh, Number(s.chargedKwh || 0), 0.011)) throw Object.assign(new Error(`车辆${s.vehicleId}充电会话电量与排班快照不一致`), { code: 'PT20_CHARGED_KWH_RECONCILIATION_FAILED' });
      if (chargedKwh + Number(v.socKwh || 0) + 0.011 < electricityKwh) throw Object.assign(new Error(`车辆${s.vehicleId}充电量与期初电量不足以覆盖运营电耗`), { code: 'PT20_EV_ENERGY_INSUFFICIENT' });
    } else {
      const expectedLitres = money(n(Number(v.litresPer100Km), 'vehicle.litresPer100Km', 0.000001) * expectedKm / 100);
      const actualLitres = s.propulsion === 'diesel' ? dieselLitres : gasolineLitres;
      if (!closeEnough(actualLitres, expectedLitres, 0.011)) throw Object.assign(new Error(`车辆${s.vehicleId}燃油升数与车辆档案/运营里程不一致`), { code: 'PT20_FUEL_CONSUMPTION_RECONCILIATION_FAILED' });
    }
    if (s.propulsion === 'diesel' && (gasolineLitres > 1e-8 || electricityKwh > 1e-8)) throw Object.assign(new Error(`柴油车辆${s.vehicleId}出现跨动力能源数量`), { code: 'PT20_ENERGY_UNIT_LEAK' });
    if (s.propulsion === 'gasoline' && (dieselLitres > 1e-8 || electricityKwh > 1e-8)) throw Object.assign(new Error(`汽油车辆${s.vehicleId}出现跨动力能源数量`), { code: 'PT20_ENERGY_UNIT_LEAK' });
    if (s.propulsion === 'electric' && (dieselLitres > 1e-8 || gasolineLitres > 1e-8)) throw Object.assign(new Error(`纯电车辆${s.vehicleId}出现燃油升数`), { code: 'PT20_ENERGY_UNIT_LEAK' });
    if (s.propulsion !== 'electric' && chargedKwh > 1e-8) throw Object.assign(new Error(`燃油车辆${s.vehicleId}出现充电量`), { code: 'PT20_ENERGY_UNIT_LEAK' });
    const energyCost = s.propulsion === 'electric' ? electricityCost : n(Number(s.energyCost || 0), 'fuel.energyCost');
    const dieselPricePerLitre = s.dieselPricePerLitre == null ? null : n(Number(s.dieselPricePerLitre), 'dieselPricePerLitre', 0.01);
    const gasolinePricePerLitre = s.gasolinePricePerLitre == null ? null : n(Number(s.gasolinePricePerLitre), 'gasolinePricePerLitre', 0.01);
    if (s.propulsion === 'diesel' && !closeEnough(energyCost, dieselLitres * dieselPricePerLitre / 10000)) throw Object.assign(new Error(`车辆${s.vehicleId}柴油升数、单价与费用不一致`), { code: 'PT20_FUEL_PRICE_RECONCILIATION_FAILED' });
    if (s.propulsion === 'gasoline' && !closeEnough(energyCost, gasolineLitres * gasolinePricePerLitre / 10000)) throw Object.assign(new Error(`车辆${s.vehicleId}汽油升数、单价与费用不一致`), { code: 'PT20_FUEL_PRICE_RECONCILIATION_FAILED' });
    if (s.propulsion === 'diesel' && !closeEnough(Number(s.dieselCost || 0), energyCost)) throw Object.assign(new Error(`车辆${s.vehicleId}柴油分项成本与能源总成本不一致`), { code: 'PT20_FUEL_COST_BUCKET_MISMATCH' });
    if (s.propulsion === 'gasoline' && !closeEnough(Number(s.gasolineCost || 0), energyCost)) throw Object.assign(new Error(`车辆${s.vehicleId}汽油分项成本与能源总成本不一致`), { code: 'PT20_FUEL_COST_BUCKET_MISMATCH' });
    if (s.propulsion === 'electric' && !closeEnough(electricityCost, energyCost, 0.011)) throw Object.assign(new Error(`车辆${s.vehicleId}充电会话费用与能源总成本不一致`), { code: 'PT20_ELECTRIC_COST_BUCKET_MISMATCH' });
    const maintenanceCost = n(Number(s.maintenanceCost || 0), 'maintenanceCost');
    const closed = closeVehicles.get(s.vehicleId);
    const depreciation = closed ? n(Number(closed.depreciation || 0), 'depreciation') : null;
    const row = {
      vehicleId: s.vehicleId, teamId, businessId, businessLabel: BUSINESS[businessId].label,
      routeId: s.routeId, propulsion: s.propulsion, seats: v.seats, totalKm: s.totalKm,
      dieselLitres, gasolineLitres, electricityKwh, chargedKwh,
      dieselPricePerLitre, gasolinePricePerLitre,
      dieselCost: n(Number(s.dieselCost || 0), 'dieselCost'), gasolineCost: n(Number(s.gasolineCost || 0), 'gasolineCost'),
      electricityCost, energyCost, maintenanceCost, depreciation,
      directCostBeforeDepreciation: money(energyCost + maintenanceCost),
      directCost: depreciation === null ? null : money(energyCost + maintenanceCost + depreciation)
    };
    const bKey = businessId;
    const rKey = `${businessId}::${s.routeId}`;
    const add = (map, key) => {
      if (!map.has(key)) map.set(key, { businessId, businessLabel: BUSINESS[businessId].label, routeId: map === routeRows ? s.routeId : undefined, vehicles: 0, seats: 0, totalKm: 0, dieselLitres: 0, gasolineLitres: 0, electricityKwh: 0, chargedKwh: 0, dieselCost: 0, gasolineCost: 0, electricityCost: 0, maintenanceCost: 0, depreciation: 0, dieselPriceWeighted: 0, dieselPriceVolume: 0, gasolinePriceWeighted: 0, gasolinePriceVolume: 0, depreciationComplete: true });
      const x = map.get(key); x.vehicles++; x.seats += v.seats; x.totalKm += row.totalKm;
      for (const k of ['dieselLitres','gasolineLitres','electricityKwh','chargedKwh','dieselCost','gasolineCost','electricityCost','maintenanceCost']) x[k] += row[k];
      if (row.dieselPricePerLitre != null) { x.dieselPriceWeighted += row.dieselPricePerLitre * row.dieselLitres; x.dieselPriceVolume += row.dieselLitres; }
      if (row.gasolinePricePerLitre != null) { x.gasolinePriceWeighted += row.gasolinePricePerLitre * row.gasolineLitres; x.gasolinePriceVolume += row.gasolineLitres; }
      if (row.depreciation === null) x.depreciationComplete = false; else x.depreciation += row.depreciation;
    };
    add(businessRows, bKey); add(routeRows, rKey);
    totals.vehicles++; totals.totalKm += row.totalKm;
    for (const k of ['dieselLitres','gasolineLitres','electricityKwh','chargedKwh','dieselCost','gasolineCost','electricityCost','maintenanceCost']) totals[k] += row[k];
    if (depreciation !== null) totals.depreciation += depreciation;
  }

  const finalize = x => ({ ...x, dieselPricePerLitre: x.dieselPriceVolume ? x.dieselPriceWeighted / x.dieselPriceVolume : null, gasolinePricePerLitre: x.gasolinePriceVolume ? x.gasolinePriceWeighted / x.gasolinePriceVolume : null, directEnergyCost: money(x.dieselCost + x.gasolineCost + x.electricityCost), directCostBeforeDepreciation: money(x.dieselCost + x.gasolineCost + x.electricityCost + x.maintenanceCost), directCost: x.depreciationComplete ? money(x.dieselCost + x.gasolineCost + x.electricityCost + x.maintenanceCost + x.depreciation) : null });
  const businesses = [...businessRows.values()].map(finalize).sort((a,b)=>a.businessId.localeCompare(b.businessId));
  const routes = [...routeRows.values()].map(finalize).sort((a,b)=>`${a.businessId}::${a.routeId}`.localeCompare(`${b.businessId}::${b.routeId}`));
  const closed = !!closeSummary;
  if (closeSummary) {
    const expected = new Map((closeSummary.vehicles || []).map(v => [v.vehicleId, v]));
    for (const s of schedules) {
      const x = expected.get(s.vehicleId);
      if (!x) throw Object.assign(new Error(`资产结账结果缺少车辆${s.vehicleId}`), { code: 'PT20_CLOSE_SUMMARY_MISSING_VEHICLE' });
      const vehicleSessions = assetState.chargeSessions.filter(c => c.vehicleId === s.vehicleId && c.periodId === periodId);
      const scheduleEnergy = s.propulsion === 'electric' ? vehicleSessions.reduce((a,c)=>a+c.cost,0) : Number(s.energyCost || 0);
      if (!closeEnough(scheduleEnergy, Number(x.energyCost || 0))) throw Object.assign(new Error(`车辆${s.vehicleId}能源费用与资产结账不一致`), { code: 'PT20_ENERGY_COST_RECONCILIATION_FAILED' });
      if (!closeEnough(Number(s.maintenanceCost || 0), Number(x.maintenanceCost || 0))) throw Object.assign(new Error(`车辆${s.vehicleId}维护费用与资产结账不一致`), { code: 'PT20_MAINTENANCE_RECONCILIATION_FAILED' });
      if (!closeEnough(dieselLitresFor(s), Number(x.dieselLitres || 0))) throw Object.assign(new Error(`车辆${s.vehicleId}柴油升数与资产结账不一致`), { code: 'PT20_DIESEL_VOLUME_RECONCILIATION_FAILED' });
      if (!closeEnough(gasolineLitresFor(s), Number(x.gasolineLitres || 0))) throw Object.assign(new Error(`车辆${s.vehicleId}汽油升数与资产结账不一致`), { code: 'PT20_GASOLINE_VOLUME_RECONCILIATION_FAILED' });
      if (!closeEnough(Number(x.dieselCost || 0), Number(s.dieselCost || 0)) || !closeEnough(Number(x.gasolineCost || 0), Number(s.gasolineCost || 0))) throw Object.assign(new Error(`车辆${s.vehicleId}燃油分项费用与资产结账不一致`), { code: 'PT20_FUEL_COST_CLOSE_RECONCILIATION_FAILED' });
      if (!closeEnough(Number(x.electricityCost || 0), s.propulsion === 'electric' ? vehicleSessions.reduce((a,c)=>a+c.cost,0) : 0)) throw Object.assign(new Error(`车辆${s.vehicleId}电费与资产结账不一致`), { code: 'PT20_ELECTRIC_COST_CLOSE_RECONCILIATION_FAILED' });
    }
  }
  const powertrainCounts = { diesel: 0, gasoline: 0, electric: 0 };
  for (const id of seen) powertrainCounts[vehicleById.get(id).propulsion]++;
  const digestInput = { revision: assetState.revision, periodId, teamId, schedules, businesses, routes, closeSummary: closeSummary || null };
  return {
    schemaVersion: 'pt20-business-vehicle-ledger-v1', periodId, teamId, sourceRevision: assetState.revision,
    settlementStatus: closed ? 'closed' : 'pre-close', depreciationComplete: closed,
    powertrainCounts, totals: Object.fromEntries(Object.entries(totals).map(([k,v]) => [k, money(v)])),
    businesses, routes, vehicleRows: schedules.map(s => ({ vehicleId: s.vehicleId, businessId: canonicalBusinessId(s.businessId), routeId: s.routeId, propulsion: s.propulsion, dieselPricePerLitre: s.dieselPricePerLitre ?? null, gasolinePricePerLitre: s.gasolinePricePerLitre ?? null })),
    sourceDigest: digest(digestInput)
  };
}

function reconcileRevenueBuckets(input) {
  const value = (key) => n(Number(input?.[key] ?? 0), key);
  const regularRoadTicketRevenue = value('regularRoadTicketRevenue');
  const airportShuttleTicketRevenue = value('airportShuttleTicketRevenue');
  const fastBusTicketRevenue = value('fastBusTicketRevenue');
  const entries = input?.independentNewBusinessRevenue || [];
  if (!Array.isArray(entries)) throw new TypeError('independentNewBusinessRevenue必须为数组');
  const seen = new Set();
  const newBusiness = entries.map(x => {
    const id = canonicalBusinessId(x.businessId);
    if (!id || BUSINESS[id].bucket !== 'new-business') throw Object.assign(new Error(`业务${x.businessId}不得计入独立新业务收入`), { code: 'PT20_REVENUE_BUCKET_INVALID' });
    if (seen.has(id)) throw Object.assign(new Error(`独立新业务${id}重复计入`), { code: 'PT20_REVENUE_DUPLICATE' });
    seen.add(id);
    return { businessId: id, businessLabel: BUSINESS[id].label, revenue: n(Number(x.revenue), `${id}.revenue`) };
  });
  const independentNewBusinessRevenue = money(newBusiness.reduce((a,x)=>a+x.revenue,0));
  const ticketRevenue = money(regularRoadTicketRevenue + airportShuttleTicketRevenue + fastBusTicketRevenue);
  return {
    regularRoadTicketRevenue: money(regularRoadTicketRevenue), airportShuttleTicketRevenue: money(airportShuttleTicketRevenue),
    fastBusTicketRevenue: money(fastBusTicketRevenue), ticketRevenue, independentNewBusiness: newBusiness,
    independentNewBusinessRevenue, totalRecognizedRevenue: money(ticketRevenue + independentNewBusinessRevenue),
    rule: '便民快巴与机场接驳进入票务收入；定制客运、企业通勤、旅游包车、研学文旅进入独立新业务收入；数字平台为辅助能力，不作为第七项核心业务'
  };
}

function buildBusinessEconomics(ledger, revenueBuckets) {
  if (!ledger || ledger.schemaVersion !== 'pt20-business-vehicle-ledger-v1') throw new TypeError('业务车辆成本账版本不正确');
  const revenue = reconcileRevenueBuckets(revenueBuckets);
  const revenueById = new Map(revenue.independentNewBusiness.map(x => [x.businessId, x.revenue]));
  revenueById.set('airport-shuttle', revenue.airportShuttleTicketRevenue);
  revenueById.set('fastbus', revenue.fastBusTicketRevenue);
  const costById = new Map(ledger.businesses.map(x => [x.businessId, x]));
  const rows = Object.entries(BUSINESS).map(([businessId, meta]) => {
    const c = costById.get(businessId);
    const rev = revenueById.get(businessId) || 0;
    const directCost = c?.directCost ?? c?.directCostBeforeDepreciation ?? 0;
    return { businessId, businessLabel: meta.label, revenue: money(rev), directCost: money(directCost), directCostComplete: c?.directCost !== null && c?.directCost !== undefined, contributionBeforeOverhead: money(rev - directCost), vehicleCount: c?.vehicles || 0, unallocatedRevenue: rev > 0 && !(c?.vehicles) };
  });
  return { schemaVersion: 'pt20-business-economics-v1', periodId: ledger.periodId, teamId: ledger.teamId, rows, revenueReconciliation: revenue, totalDirectCost: money(rows.reduce((a,x)=>a+x.directCost,0)), totalContributionBeforeOverhead: money(rows.reduce((a,x)=>a+x.contributionBeforeOverhead,0)), sourceLedgerDigest: ledger.sourceDigest };
}

// Quarterly engine adapter: modeled amounts only, in yuan/cents. This does not
// synthesize PT20 physical charging sessions or certify actual calibration.
const VEHICLE_COST_KEYS = ['toll','labor','maintenance','insurance','station','lease','batteryLease','batteryReplacement'];
function allocateModeledVehicleCosts(result, orderedVehicleIds) {
  const cents = v => { if (!Number.isFinite(v) || v < 0 || !Number.isSafeInteger(Math.round(v*100))) throw Error('vehicle cost invalid'); return Math.round(v*100); };
  const count = orderedVehicleIds.length;
  if (count !== result.vehicles.total || new Set(orderedVehicleIds).size !== count) throw Error('vehicle cost assignment mismatch');
  const rows = orderedVehicleIds.map(vehicleId => ({vehicleId}));
  let total = 0;
  for (const key of VEHICLE_COST_KEYS) {
    const amount = cents(result.costBreakdown[key] ?? 0);
    if (!count && amount) throw Error('vehicle cost without vehicle');
    total += amount;
    rows.forEach((r,i) => { r[key+'Yuan'] = (Math.floor(amount/count)+(i<amount%count?1:0))/100; });
  }
  if (cents(result.costBreakdown.depreciation ?? 0) !== 0) throw Error('vehicle depreciation must come from fixed asset ledger');
  return {rows, vehicleCostYuan: total/100};
}
module.exports = { allocateModeledVehicleCosts, BUSINESS, canonicalBusinessId, auditCalibrationManifest, buildPeriodBusinessLedger, reconcileRevenueBuckets, buildBusinessEconomics };
