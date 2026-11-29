'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../src/business-economics'),A=require('../src/assets'),L=require('../src/ledger');
const base=require('../config/full-business-teaching-scenario.json'),profile=require('../config/fuel-profile-example.json');
function config(){const c=structuredClone(base.businesses.fastbus);Object.assign(c.fleet,{powertrain:profile.powertrain,fuelMix:structuredClone(profile.fuelMix),initialVehicles:10,operatingDays:320,tripsPerVehiclePerDay:6,averageDistanceKm:35});c.capacity.annualMaxUnits=1e7;delete c.cost.fuelPerVehicleKm;return c;}
function calc(c=config(),decision={}){return E.calculateBusinessEconomics({businessId:'fastbus',config:c,decision,allocatedDemand:1e7});}
function asset(propulsion='gasoline'){return {vehicleId:'V',ownerTeamId:'A',propulsion,acquisitionCost:65,litresPer100Km:18,seats:19};}
const schedule={vehicleId:'V',teamId:'A',businessId:'fastbus',routeId:'R',periodId:'Y1Q1',dailyKm:100,operatingDays:30};
test('90/10整数车辆与公里、油耗、油费守恒',()=>{const r=calc();assert.deepEqual(r.fuelDetails.map(x=>x.vehicles),[9,1]);assert.equal(r.vehicleKm,336000);assert.equal(r.fuelDetails[0].litres,84672);assert.equal(r.fuelDetails[1].litres,6048);assert.equal(r.costBreakdown.fuel,683424);assert.equal(r.fuelDetails.reduce((s,x)=>s+x.vehicleKm,0),r.vehicleKm);});
test('考斯特座位数进入快巴实际供给',()=>{assert.equal(calc().capacityUnits,(9*39+19)*6*160);});
test('燃油费用仅入直接成本一次',()=>{const r=calc();assert.equal(r.directCost,Math.round(Object.values(r.costBreakdown).reduce((s,x)=>s+x,0)*100)/100);assert.equal(r.costBreakdown.energy,0);});
test('汽油油价单独变动不影响柴油成本或市场容量',()=>{const c=config(),a=calc(c);c.fleet.fuelMix[1].pricePerLitre=9;const b=calc(c);assert.equal(a.fuelDetails[0].cost,b.fuelDetails[0].cost);assert.equal(b.costBreakdown.fuel-a.costBreakdown.fuel,6048);assert.equal(a.capacityUnits,b.capacityUnits);});
test('全部柴油与全部汽油比例可设',()=>{const c=config();c.fleet.fuelMix[0].share=1;c.fleet.fuelMix[1].share=0;assert.deepEqual(calc(c).fuelDetails.map(x=>x.vehicles),[10,0]);c.fleet.fuelMix[0].share=0;c.fleet.fuelMix[1].share=1;assert.deepEqual(calc(c).fuelDetails.map(x=>x.vehicles),[0,10]);});
test('少量车辆整数化不超配',()=>{const r=calc(config(),{vehicles:3});assert.equal(r.fuelDetails.reduce((s,x)=>s+x.vehicles,0),3);});
test('真实车型数量可覆盖默认比例',()=>{const r=calc(config(),{fuelVehicleCounts:{'diesel-coach':7,'gasoline-coaster':3}});assert.deepEqual(r.fuelDetails.map(x=>x.vehicles),[7,3]);});
test('车型数量与车辆总数不符拒绝',()=>{assert.throws(()=>calc(config(),{fuelVehicleCounts:{'diesel-coach':8,'gasoline-coaster':3}}),{code:'FUEL_CONFIG_INVALID'});});
test('比例合计不等于100%拒绝',()=>{const c=config();c.fleet.fuelMix[1].share=.2;assert.throws(()=>calc(c),{code:'FUEL_CONFIG_INVALID'});});
test('汽油价格缺失拒绝',()=>{const c=config();delete c.fleet.fuelMix[1].pricePerLitre;assert.throws(()=>calc(c),{code:'FUEL_CONFIG_INVALID'});});
test('零投放不产生虚假客流或油费',()=>{const r=calc(config(),{vehicles:0});assert.equal(r.capacityUnits,0);assert.equal(r.servedUnits,0);assert.equal(r.costBreakdown.fuel,0);});
test('纯电模式不混用燃油结构',()=>{assert.throws(()=>calc(config(),{powertrain:'electric'}),{code:'FUEL_CONFIG_INVALID'});});
test('资产汽油车使用独立油价且不需电池',()=>{const a=A.allocateVehicle(A.createAssetState({vehicles:[asset()]}),{...schedule,fuelPricesPerLitre:{diesel:7.5,gasoline:8}});assert.equal(a.schedule.fuelLitres,540);assert.equal(a.schedule.energyCost,.43);assert.equal(a.schedule.propulsion,'gasoline');const out=A.closeAssetPeriodAtomic(a.state,L.createLedger(),'Y1Q1');assert.equal(out.summary.vehicles[0].propulsion,'gasoline');assert.equal(out.summary.vehicles[0].fuelLitres,540);assert.equal(out.summary.energyCost,.43);});
test('汽油车拒绝误用历史柴油单价',()=>{assert.throws(()=>A.allocateVehicle(A.createAssetState({vehicles:[asset()]}),{...schedule,fuelPricePerLitre:7.5}),{code:'ASSET_NUMBER_INVALID'});});
test('汽油车不接受仅柴油价格表',()=>{assert.throws(()=>A.allocateVehicle(A.createAssetState({vehicles:[asset()]}),{...schedule,fuelPricesPerLitre:{diesel:7.5}}),{code:'ASSET_NUMBER_INVALID'});});
test('汽油车油耗必填',()=>{const v=asset();delete v.litresPer100Km;assert.throws(()=>A.createAssetState({vehicles:[v]}),{code:'ASSET_NUMBER_INVALID'});});
test('柴油旧资产单价兼容',()=>{const r=A.allocateVehicle(A.createAssetState({vehicles:[asset('diesel')]}),{...schedule,fuelPricePerLitre:7.5});assert.equal(r.schedule.energyCost,.41);});
test('11业务场景启用混配仍守恒',()=>{const s=structuredClone(base);s.businesses.fastbus=config();const r=E.calculatePortfolioHalfYear({snapshot:s,stage:2,orgCapability:50});assert.equal(r.activeBusinessCount,11);assert.equal(r.poolCount,8);assert.ok(r.revenueReconciliation.ok&&r.marketReconciliation.ok);assert.equal(r.businesses.find(x=>x.businessId==='fastbus').fuelDetails.length,2);});
test('快巴压力测试实际调整两种油品价格',()=>{const s=structuredClone(base);s.businesses.fastbus=config();const rows=E.stressTestFastbus({snapshot:s,scenarios:[{name:'基准'},{name:'油价及成本上涨',costMultiplier:1.2}],stage:2,orgCapability:50});assert.equal(rows[1].fastbus.fuelDetails[0].pricePerLitre,9);assert.equal(rows[1].fastbus.fuelDetails[1].pricePerLitre,9.6);assert.ok(rows[1].fastbus.costBreakdown.fuel>rows[0].fastbus.costBreakdown.fuel);});
