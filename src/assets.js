'use strict';
const Ledger = require('./ledger');
const clone = x => structuredClone(x);
function fail(code, message, details = {}) { throw Object.assign(new Error(message), { code, details }); }
function num(v, name, min = 0, max = Number.MAX_SAFE_INTEGER) { if (!Number.isFinite(v) || v < min || v > max) fail('ASSET_NUMBER_INVALID', `${name}数值非法`, { name, value: v }); return v; }
function integer(v, name, min = 0, max = Number.MAX_SAFE_INTEGER) { num(v, name, min, max); if (!Number.isSafeInteger(v)) fail('ASSET_INTEGER_REQUIRED', `${name}必须为整数`, { name, value: v }); return v; }
function money(v, name) { num(v, name, 0, 1e12); return Math.round((v + Number.EPSILON) * 100) / 100; }
function periodKey(p) { if (!/^Y[1-9]\d*Q[1-4]$/.test(String(p))) fail('ASSET_PERIOD_INVALID', '期间格式必须为Y{year}Q{quarter}', { periodId: p }); return p; }
function validateVehicle(v) {
  if (!v.vehicleId || !v.ownerTeamId || !['diesel', 'gasoline', 'electric'].includes(v.propulsion)) fail('VEHICLE_FIELDS_INVALID', '车辆编号、所有人或动力类型非法');
  v.acquisitionCost = money(v.acquisitionCost, 'acquisitionCost'); v.bookValue = money(v.bookValue ?? v.acquisitionCost, 'bookValue'); v.residualValue = money(v.residualValue ?? 0, 'residualValue');
  if (v.residualValue > v.bookValue || v.bookValue > v.acquisitionCost) fail('VEHICLE_BOOK_VALUE_INVALID', '车辆账面价值、残值和购置成本关系不正确');
  v.usefulLifeQuarters = integer(v.usefulLifeQuarters ?? 32, 'usefulLifeQuarters', 1, 400);
  v.odometerKm = num(v.odometerKm ?? 0, 'odometerKm'); v.seats = integer(v.seats ?? 39, 'seats', 1, 1000);
  v.maxDailyKm = num(v.maxDailyKm ?? (v.propulsion === 'electric' ? 300 : 900), 'maxDailyKm', 1, 2000);
  v.maintenanceCostPerKm = num(v.maintenanceCostPerKm ?? 0.0002, 'maintenanceCostPerKm', 0, 1); v.fixedMaintenancePerQuarter = money(v.fixedMaintenancePerQuarter ?? 0, 'fixedMaintenancePerQuarter');
  v.status = v.status || 'active'; if (!['active', 'maintenance', 'retired', 'transferred'].includes(v.status)) fail('VEHICLE_STATUS_INVALID', '车辆状态非法');
  v.authorizedTeamIds = [...new Set(v.authorizedTeamIds || [])];
  if (v.propulsion === 'diesel') { v.litresPer100Km = num(v.litresPer100Km ?? 28, 'litresPer100Km', 0.01, 200); }
  else if (v.propulsion === 'gasoline') { v.litresPer100Km = num(v.litresPer100Km, 'litresPer100Km', 0.01, 200); }
  else {
    v.kwhPer100Km = num(v.kwhPer100Km ?? 95, 'kwhPer100Km', 1, 500); v.batteryCapacityKwh = num(v.batteryCapacityKwh, 'batteryCapacityKwh', 1, 2000);
    v.socKwh = num(v.socKwh ?? 0, 'socKwh', 0, v.batteryCapacityKwh); v.batteryHealth = num(v.batteryHealth ?? 100, 'batteryHealth', 0, 100);
    v.batteryDegradationPer10000Km = num(v.batteryDegradationPer10000Km ?? 2, 'batteryDegradationPer10000Km', 0, 100);
    v.batteryReplacementThreshold = num(v.batteryReplacementThreshold ?? 70, 'batteryReplacementThreshold', 1, 99);
    v.batteryReplacementDue = Boolean(v.batteryReplacementDue); v.batteryComponents = (v.batteryComponents || []).map(b => ({ id: b.id, cost: money(b.cost, 'batteryComponent.cost'), bookValue: money(b.bookValue ?? b.cost, 'batteryComponent.bookValue'), residualValue: money(b.residualValue ?? 0, 'batteryComponent.residualValue'), usefulLifeQuarters: integer(b.usefulLifeQuarters ?? 12, 'batteryComponent.usefulLifeQuarters', 1, 200), ageQuarters: integer(b.ageQuarters ?? 0, 'batteryComponent.ageQuarters') }));
  }
  return v;
}
function validateStation(s) {
  if (!s.stationId || !s.ownerTeamId || !s.locationId) fail('STATION_FIELDS_INVALID', '充电站编号、所有人和位置缺失');
  s.connectors = integer(s.connectors, 'connectors', 1, 10000); s.powerKw = num(s.powerKw, 'powerKw', 1, 10000); s.tariffPerKwh = num(s.tariffPerKwh, 'tariffPerKwh', 0, 100);
  s.acquisitionCost = money(s.acquisitionCost, 'station.acquisitionCost'); s.bookValue = money(s.bookValue ?? s.acquisitionCost, 'station.bookValue'); s.residualValue = money(s.residualValue ?? 0, 'station.residualValue');
  if (s.residualValue > s.bookValue || s.bookValue > s.acquisitionCost) fail('STATION_BOOK_VALUE_INVALID', '充电设施账面价值关系不正确');
  s.usefulLifeQuarters = integer(s.usefulLifeQuarters ?? 40, 'station.usefulLifeQuarters', 1, 500); s.fixedMaintenancePerQuarter = money(s.fixedMaintenancePerQuarter ?? 0, 'station.fixedMaintenancePerQuarter'); s.authorizedTeamIds = [...new Set(s.authorizedTeamIds || [])]; s.status = s.status || 'active';
  if (!['active', 'maintenance', 'retired'].includes(s.status)) fail('STATION_STATUS_INVALID', '充电站状态非法');
  s.availableStartMinute = integer(s.availableStartMinute ?? 0, 'availableStartMinute', 0, 1439); s.availableEndMinute = integer(s.availableEndMinute ?? 1440, 'availableEndMinute', 1, 1440);
  if (s.availableEndMinute <= s.availableStartMinute) fail('STATION_AVAILABILITY_INVALID', '充电站开放时间段非法');
  return s;
}
function createAssetState({ vehicles = [], stations = [] } = {}) {
  const vs = vehicles.map(v => validateVehicle(clone(v))), ss = stations.map(s => validateStation(clone(s)));
  if (new Set(vs.map(v => v.vehicleId)).size !== vs.length) fail('VEHICLE_ID_DUPLICATE', '车辆编号重复');
  if (new Set(ss.map(s => s.stationId)).size !== ss.length) fail('STATION_ID_DUPLICATE', '充电站编号重复');
  return { schemaVersion: 1, vehicles: vs, stations: ss, chargeSessions: [], schedules: [], closedPeriods: [], assetTransactions: [], revision: 1 };
}
function authorized(asset, teamId) { return asset.ownerTeamId === teamId || asset.authorizedTeamIds?.includes(teamId); }
function overlappingMax(sessions) {
  const events = [];
  for (const s of sessions) { events.push([s.startMinute, 1]); events.push([s.endMinute, -1]); }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let active = 0, max = 0; for (const [, delta] of events) { active += delta; max = Math.max(max, active); } return max;
}
function bookChargeSession(stateInput, input) {
  const state = clone(stateInput), periodId = periodKey(input.periodId);
  if (state.closedPeriods.includes(periodId)) fail('ASSET_PERIOD_CLOSED', '该期间资产已结账');
  if (!input.sessionId || state.chargeSessions.some(s => s.sessionId === input.sessionId)) fail('CHARGE_SESSION_ID_INVALID', '充电会话编号缺失或重复');
  const vehicle = state.vehicles.find(v => v.vehicleId === input.vehicleId), station = state.stations.find(s => s.stationId === input.stationId);
  if (!vehicle || vehicle.propulsion !== 'electric' || vehicle.status !== 'active') fail('EV_VEHICLE_NOT_AVAILABLE', '只有在营新能源车辆可以充电');
  if (!station || station.status !== 'active') fail('CHARGER_NOT_AVAILABLE', '充电设施不存在或不可用');
  if (!authorized(vehicle, input.teamId) || !authorized(station, input.teamId)) fail('CHARGE_ACCESS_FORBIDDEN', '当前企业无权使用该车辆或充电设施');
  const startMinute = integer(input.startMinute, 'startMinute', 0, 1439), endMinute = integer(input.endMinute, 'endMinute', 1, 1440);
  if (endMinute <= startMinute || startMinute < station.availableStartMinute || endMinute > station.availableEndMinute) fail('CHARGE_TIME_INVALID', '充电时间超出设施开放时段');
  const energyKwh = num(input.energyKwh, 'energyKwh', 0.01, 1e7), maxEnergy = station.powerKw * (endMinute - startMinute) / 60;
  if (energyKwh > maxEnergy + 1e-8) fail('CHARGE_POWER_EXCEEDED', '充电量超过功率与时间允许上限', { energyKwh, maxEnergy });
  if (energyKwh > vehicle.batteryCapacityKwh + 1e-8) fail('BATTERY_CAPACITY_EXCEEDED', '单次充电量不能超过电池容量');
  const serviceDay = integer(input.serviceDay ?? 1, 'serviceDay', 1, 92);
  const vehicleDayEnergy = state.chargeSessions.filter(s => s.vehicleId === vehicle.vehicleId && s.periodId === periodId && s.serviceDay === serviceDay).reduce((sum, s) => sum + s.energyKwh, 0);
  if (vehicleDayEnergy + energyKwh > vehicle.batteryCapacityKwh + 1e-8) fail('BATTERY_CAPACITY_EXCEEDED', '同一天累计充电量不能超过电池容量');
  const sameVehicleDay = state.chargeSessions.filter(s => s.vehicleId === vehicle.vehicleId && s.periodId === periodId && s.serviceDay === serviceDay).map(s => ({ startMinute: s.startMinute, endMinute: s.endMinute }));
  if (overlappingMax([...sameVehicleDay, { startMinute, endMinute }]) > 1) fail('VEHICLE_CHARGE_SESSION_OVERLAP', '同一车辆同一天不能安排重叠充电时段');
  const stationSessions = state.chargeSessions.filter(s => s.stationId === station.stationId && s.periodId === periodId && s.serviceDay === serviceDay).map(s => ({ startMinute: s.startMinute, endMinute: s.endMinute }));
  if (overlappingMax([...stationSessions, { startMinute, endMinute }]) > station.connectors) fail('CHARGER_CONNECTOR_CAPACITY_EXCEEDED', '该时段充电枪数量不足');
  // Preserve sub-cent yuan precision per session; round only when aggregating the period ledger.
  const cost = Math.round((energyKwh * station.tariffPerKwh / 10000 + Number.EPSILON) * 1e8) / 1e8;
  state.chargeSessions.push({ sessionId: input.sessionId, vehicleId: vehicle.vehicleId, stationId: station.stationId, teamId: input.teamId, periodId, serviceDay, startMinute, endMinute, energyKwh, tariffPerKwh: station.tariffPerKwh, cost });
  state.revision += 1;
  return { state, session: state.chargeSessions.at(-1) };
}
function allocateVehicle(stateInput, input) {
  const state = clone(stateInput), periodId = periodKey(input.periodId);
  if (state.closedPeriods.includes(periodId)) fail('ASSET_PERIOD_CLOSED', '该期间资产已结账');
  const vehicle = state.vehicles.find(v => v.vehicleId === input.vehicleId);
  if (!vehicle || vehicle.status !== 'active') fail('VEHICLE_NOT_AVAILABLE', '车辆不存在或当前不可运营');
  if (!authorized(vehicle, input.teamId)) fail('VEHICLE_ACCESS_FORBIDDEN', '企业无权调度该车辆');
  if (state.schedules.some(s => s.vehicleId === vehicle.vehicleId && s.periodId === periodId)) fail('VEHICLE_PERIOD_DOUBLE_BOOKED', '同一车辆同一季度只能分配给一个业务单元');
  if (!input.businessId || !input.routeId) fail('VEHICLE_ASSIGNMENT_FIELDS_REQUIRED', '业务和线路编号缺失');
  const dailyKm = num(input.dailyKm, 'dailyKm', 1, 3000), operatingDays = integer(input.operatingDays, 'operatingDays', 1, 92);
  if (dailyKm > vehicle.maxDailyKm) fail('VEHICLE_DAILY_RANGE_EXCEEDED', '日运营里程超过车辆允许范围', { dailyKm, maxDailyKm: vehicle.maxDailyKm });
  const totalKm = dailyKm * operatingDays, maintenanceCost = money(totalKm * vehicle.maintenanceCostPerKm + vehicle.fixedMaintenancePerQuarter);
  const maintenancePayerTeamId = input.maintenancePayerTeamId || input.teamId;
  if (![vehicle.ownerTeamId, input.teamId].includes(maintenancePayerTeamId)) fail('MAINTENANCE_PAYER_INVALID', '维护费用承担方必须是车辆所有人或本期运营企业');
  let energyRequiredKwh = 0, fuelLitres = 0, dieselLitres = 0, gasolineLitres = 0, energyCost = 0, dieselCost = 0, gasolineCost = 0, chargedKwh = 0;
  let dieselPricePerLitre = null, gasolinePricePerLitre = null;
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
    const price = isDiesel
      ? (input.dieselPricePerLitre ?? input.fuelPricesPerLitre?.diesel ?? input.fuelPricePerLitre)
      : (input.gasolinePricePerLitre ?? input.fuelPricesPerLitre?.gasoline);
    const fuelPrice = num(price, priceField, 0.01, 1000);
    if (isDiesel) dieselPricePerLitre = fuelPrice; else gasolinePricePerLitre = fuelPrice;
    energyCost = money(fuelLitres * fuelPrice / 10000);
    dieselCost = isDiesel ? energyCost : 0;
    gasolineCost = isDiesel ? 0 : energyCost;
  }
  const schedule = { scheduleId: input.scheduleId || `${vehicle.vehicleId}:${periodId}`, vehicleId: vehicle.vehicleId, propulsion: vehicle.propulsion, teamId: input.teamId, maintenancePayerTeamId, businessId: input.businessId, routeId: input.routeId, periodId, dailyKm, operatingDays, totalKm, energyRequiredKwh: money(energyRequiredKwh), chargedKwh: money(chargedKwh), fuelLitres: money(fuelLitres), dieselLitres: money(dieselLitres), gasolineLitres: money(gasolineLitres), dieselPricePerLitre, gasolinePricePerLitre, dieselCost, gasolineCost, energyCost, maintenanceCost };
  state.schedules.push(schedule); state.revision += 1;
  return { state, schedule };
}
function closeAssetPeriod(stateInput, periodId) {
  periodKey(periodId); const state = clone(stateInput);
  if (state.closedPeriods.includes(periodId)) fail('ASSET_PERIOD_ALREADY_CLOSED', '该期间已经结账');
  const schedules = state.schedules.filter(s => s.periodId === periodId), sessions = state.chargeSessions.filter(s => s.periodId === periodId);
  const journals = [], summary = { periodId, vehicles: [], stations: [], energyCost: 0, dieselCost: 0, gasolineCost: 0, electricityCost: 0, dieselLitres: 0, gasolineLitres: 0, totalFuelLitres: 0, electricKwh: 0, maintenanceCost: 0, depreciation: 0, totalKm: 0, totalEnergyKwh: 0 };
  const addJournal = (id, teamId, memo, debitAccount, creditAccount, amount) => {
    const a = money(amount); if (a <= 0) return;
    journals.push({ id, periodId, memo, entries: [{ teamId, account: debitAccount, side: 'debit', amount: a }, { teamId, account: creditAccount, side: 'credit', amount: a }] });
  };
  for (const v of state.vehicles.filter(v => v.status === 'active')) {
    const rows = schedules.filter(s => s.vehicleId === v.vehicleId), km = rows.reduce((s, x) => s + x.totalKm, 0), energy = rows.reduce((s, x) => s + x.energyRequiredKwh, 0), dieselLitres = rows.reduce((s, x) => s + (x.dieselLitres ?? (x.propulsion === 'electric' ? 0 : (x.fuelLitres || 0))), 0), gasolineLitres = rows.reduce((s, x) => s + (x.gasolineLitres || 0), 0), fuelCost = rows.reduce((s, x) => s + ((x.fuelLitres || 0) ? x.energyCost : 0), 0), dieselCost = rows.reduce((s, x) => s + (x.dieselCost ?? (x.propulsion === 'electric' ? 0 : ((x.fuelLitres || 0) ? x.energyCost : 0))), 0), gasolineCost = rows.reduce((s, x) => s + (x.gasolineCost || 0), 0), maintenance = rows.reduce((s, x) => s + x.maintenanceCost, 0);
    const depreciation = Math.min(Math.max(0, v.bookValue - v.residualValue), Math.max(0, (v.acquisitionCost - v.residualValue) / v.usefulLifeQuarters));
    v.bookValue = money(v.bookValue - depreciation); v.odometerKm = Math.round(v.odometerKm + km);
    let batteryDepreciation = 0;
    if (v.propulsion === 'electric') {
      const charged = sessions.filter(s => s.vehicleId === v.vehicleId).reduce((s, x) => s + x.energyKwh, 0);
      const newSoc = v.socKwh + charged - energy;
      if (newSoc < -1e-7) fail('EV_STATE_OF_CHARGE_NEGATIVE', '季度结账后电池电量为负', { vehicleId: v.vehicleId, newSoc });
      if (newSoc > v.batteryCapacityKwh + 1e-7) fail('EV_FINAL_SOC_EXCEEDS_CAPACITY', '季度末电池剩余电量超过容量，需核对充电计划', { vehicleId: v.vehicleId, newSoc, capacity: v.batteryCapacityKwh });
      v.socKwh = Math.max(0, newSoc);
      v.batteryHealth = Math.max(0, v.batteryHealth - km / 10000 * v.batteryDegradationPer10000Km);
      v.batteryReplacementDue = v.batteryHealth <= v.batteryReplacementThreshold;
      for (const b of v.batteryComponents) {
        const d = Math.min(Math.max(0, b.bookValue - b.residualValue), Math.max(0, (b.cost - b.residualValue) / b.usefulLifeQuarters));
        b.bookValue = money(b.bookValue - d); b.ageQuarters += 1; batteryDepreciation = money(batteryDepreciation + d);
      }
    }
    const chargeCost = sessions.filter(s => s.vehicleId === v.vehicleId).reduce((s, x) => s + x.cost, 0);
    const energyCost = money(fuelCost + chargeCost), totalDep = money(depreciation + batteryDepreciation);
    const operatorTeamId = rows[0]?.teamId || sessions[0]?.teamId || v.ownerTeamId;
    const maintenanceTeamId = rows[0]?.maintenancePayerTeamId || v.ownerTeamId;
    addJournal(`ASSET:${v.vehicleId}:${periodId}:dep`, v.ownerTeamId, '车辆及电池折旧', 'DepreciationExpense', 'AccumulatedDepreciation', totalDep);
    addJournal(`ASSET:${v.vehicleId}:${periodId}:maint`, maintenanceTeamId, '车辆维护费用', 'VehicleMaintenanceExpense', 'AccountsPayable', maintenance);
    addJournal(`ASSET:${v.vehicleId}:${periodId}:energy`, operatorTeamId, '车辆能源费用', 'EnergyExpense', 'AccountsPayable', energyCost);
    summary.vehicles.push({ vehicleId: v.vehicleId, propulsion: v.propulsion, km, dieselLitres: money(dieselLitres), gasolineLitres: money(gasolineLitres), fuelLitres: money(dieselLitres + gasolineLitres), electricKwh: money(energy), dieselCost: money(dieselCost), gasolineCost: money(gasolineCost), electricityCost: money(chargeCost), depreciation: totalDep, energyCost, maintenanceCost: maintenance, bookValue: money(v.bookValue + (v.batteryComponents || []).reduce((s, b) => s + b.bookValue, 0)), batteryHealth: v.batteryHealth ?? null, batteryReplacementDue: v.batteryReplacementDue ?? false, socKwh: v.socKwh ?? null });
    summary.totalKm += km; summary.totalEnergyKwh += energy; summary.electricKwh = money(summary.electricKwh + energy); summary.dieselLitres = money(summary.dieselLitres + dieselLitres); summary.gasolineLitres = money(summary.gasolineLitres + gasolineLitres); summary.totalFuelLitres = money(summary.totalFuelLitres + dieselLitres + gasolineLitres); summary.dieselCost = money(summary.dieselCost + dieselCost); summary.gasolineCost = money(summary.gasolineCost + gasolineCost); summary.electricityCost = money(summary.electricityCost + chargeCost); summary.depreciation = money(summary.depreciation + totalDep); summary.energyCost = money(summary.energyCost + energyCost); summary.maintenanceCost = money(summary.maintenanceCost + maintenance);
  }
  for (const s of state.stations.filter(s => s.status === 'active')) {
    const energy = sessions.filter(x => x.stationId === s.stationId).reduce((sum, x) => sum + x.energyKwh, 0);
    const depreciation = Math.min(Math.max(0, s.bookValue - s.residualValue), Math.max(0, (s.acquisitionCost - s.residualValue) / s.usefulLifeQuarters));
    s.bookValue = money(s.bookValue - depreciation);
    addJournal(`CHARGER:${s.stationId}:${periodId}:dep`, s.ownerTeamId, '充电设施折旧', 'DepreciationExpense', 'AccumulatedDepreciation', depreciation);
    addJournal(`CHARGER:${s.stationId}:${periodId}:maint`, s.ownerTeamId, '充电设施维护', 'ChargerMaintenanceExpense', 'AccountsPayable', s.fixedMaintenancePerQuarter);
    const availableHours = (s.availableEndMinute - s.availableStartMinute) / 60;
    const capacityKwh = s.powerKw * s.connectors * availableHours * 92;
    const utilization = capacityKwh > 0 ? Math.min(1, energy / capacityKwh) : 0;
    summary.stations.push({ stationId: s.stationId, energyKwh: money(energy), depreciation, utilization, bookValue: s.bookValue });
    summary.depreciation = money(summary.depreciation + depreciation); summary.maintenanceCost = money(summary.maintenanceCost + s.fixedMaintenancePerQuarter);
  }
  state.closedPeriods.push(periodId); state.revision += 1; state.closeHistory = [...(state.closeHistory || []), summary];
  return { state, summary, journals };
}
function closeAssetPeriodAtomic(state, ledger, periodId) {
  const out = closeAssetPeriod(state, periodId);
  const nextLedger = out.journals.length ? Ledger.postBatch(ledger, out.journals) : clone(ledger);
  return { assetState: out.state, ledger: nextLedger, summary: out.summary, journalsPosted: out.journals.length, atomic: true };
}
function replaceBattery(stateInput, { vehicleId, teamId, periodId, replacementId, cost, batteryCapacityKwh, usefulLifeQuarters = 12 }) {
  const state = clone(stateInput); periodKey(periodId);
  if (state.closedPeriods.includes(periodId)) fail('ASSET_PERIOD_CLOSED', '该期间资产已结账');
  const v = state.vehicles.find(x => x.vehicleId === vehicleId);
  if (!v || v.propulsion !== 'electric' || v.status !== 'active') fail('EV_VEHICLE_NOT_AVAILABLE', '仅在营新能源车辆可以更换电池');
  if (v.ownerTeamId !== teamId) fail('ASSET_OWNER_REQUIRED', '只有车辆所有人可以批准电池更换');
  if (!v.batteryReplacementDue) fail('BATTERY_REPLACEMENT_NOT_DUE', '电池健康度尚未达到更换阈值');
  if (state.schedules.some(s => s.vehicleId === vehicleId && s.periodId === periodId)) fail('BATTERY_REPLACE_AFTER_SCHEDULE', '车辆已排定本季度运营，不能在本期中途更换电池');
  if (!replacementId || v.batteryComponents.some(b => b.id === replacementId)) fail('BATTERY_REPLACEMENT_ID_INVALID', '电池更换编号缺失或重复');
  const amount = money(cost, 'batteryReplacementCost'); if (amount <= 0) fail('BATTERY_REPLACEMENT_COST_INVALID', '电池更换成本必须大于0');
  v.batteryComponents.push({ id: replacementId, cost: amount, bookValue: amount, residualValue: 0, usefulLifeQuarters: integer(usefulLifeQuarters, 'usefulLifeQuarters', 1, 200), ageQuarters: 0 });
  v.batteryCapacityKwh = num(batteryCapacityKwh, 'batteryCapacityKwh', 1, 2000); v.socKwh = 0; v.batteryHealth = 100; v.batteryReplacementDue = false; v.batteryReplacements = (v.batteryReplacements || 0) + 1;
  state.assetTransactions.push({ id: replacementId, type: 'battery_replacement', vehicleId, teamId, periodId, cost: amount }); state.revision += 1;
  const journal = { id: `BATTERY:${replacementId}`, periodId, memo: '动力电池更换资本化', entries: [{ teamId, account: 'BatteryComponentAsset', side: 'debit', amount }, { teamId, account: 'Cash', side: 'credit', amount }] };
  return { state, journal };
}
function replaceBatteryAtomic(state, ledger, input) { const out = replaceBattery(state, input); return { assetState: out.state, ledger: Ledger.postBatch(ledger, [out.journal]), journal: out.journal, atomic: true }; }
function retireVehicle(stateInput, { vehicleId, teamId, periodId, proceeds, fee = 0, transactionId }) {
  const state = clone(stateInput); periodKey(periodId);
  if (state.closedPeriods.includes(periodId)) fail('ASSET_PERIOD_CLOSED', '该期间资产已结账');
  const v = state.vehicles.find(x => x.vehicleId === vehicleId);
  if (!v || !['active', 'maintenance'].includes(v.status)) fail('VEHICLE_NOT_AVAILABLE', '车辆不存在或不可处置');
  if (v.ownerTeamId !== teamId) fail('ASSET_OWNER_REQUIRED', '只有车辆所有人可以处置车辆');
  if (state.schedules.some(s => s.vehicleId === vehicleId && s.periodId === periodId)) fail('VEHICLE_ALREADY_SCHEDULED', '本季度已安排运营的车辆不能直接报废');
  if (!transactionId || state.assetTransactions.some(t => t.id === transactionId)) fail('ASSET_TRANSACTION_ID_INVALID', '资产处置编号缺失或重复');
  const sale = money(proceeds, 'proceeds'), disposalFee = money(fee, 'fee'); if (disposalFee > sale) fail('DISPOSAL_FEE_EXCEEDS_PROCEEDS', '处置费用不能超过处置收入');
  const batteryBook = (v.batteryComponents || []).reduce((sum, b) => sum + b.bookValue, 0), bookValue = money(v.bookValue + batteryBook), net = money(sale - disposalFee);
  const entries = []; if (net > 0) entries.push({ teamId, account: 'Cash', side: 'debit', amount: net });
  if (net >= bookValue) { if (bookValue > 0) entries.push({ teamId, account: 'VehicleAsset', side: 'credit', amount: bookValue }); if (net - bookValue > 0) entries.push({ teamId, account: 'AssetDisposalGain', side: 'credit', amount: money(net - bookValue) }); }
  else { if (bookValue - net > 0) entries.push({ teamId, account: 'AssetDisposalLoss', side: 'debit', amount: money(bookValue - net) }); if (bookValue > 0) entries.push({ teamId, account: 'VehicleAsset', side: 'credit', amount: bookValue }); }
  const journal = entries.length ? { id: `VEHICLE-RETIRE:${transactionId}`, periodId, memo: '车辆报废及资产处置', entries } : null;
  if (journal) Ledger.validateJournal(journal);
  v.status = 'retired'; v.retiredPeriod = periodId; v.retirementProceeds = sale; v.retirementFee = disposalFee;
  state.assetTransactions.push({ id: transactionId, type: 'vehicle_retirement', vehicleId, teamId, periodId, bookValue, proceeds: sale, fee: disposalFee }); state.revision += 1;
  return { state, journal, disposal: { bookValue, proceeds: sale, fee: disposalFee, disposalGainLoss: Math.round((net - bookValue + Number.EPSILON) * 100) / 100 } };
}
function retireVehicleAtomic(state, ledger, input) { const out = retireVehicle(state, input); return { assetState: out.state, ledger: out.journal ? Ledger.postBatch(ledger, [out.journal]) : clone(ledger), journal: out.journal, disposal: out.disposal, atomic: true }; }
function toCommercialVehicleRegistry(state) {
  return state.vehicles.map(v => ({ ...clone(v), bookValue: money(v.bookValue + (v.batteryComponents || []).reduce((sum, b) => sum + b.bookValue, 0)), status: v.status, propulsion: v.propulsion }));
}
module.exports = { createAssetState, bookChargeSession, allocateVehicle, closeAssetPeriod, closeAssetPeriodAtomic, replaceBattery, replaceBatteryAtomic, retireVehicle, retireVehicleAtomic, toCommercialVehicleRegistry };
