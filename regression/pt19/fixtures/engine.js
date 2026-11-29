'use strict';
// 031B: each engine instance has its own validated, immutable teaching parameters.
const PARAMETER_FIELDS=[];
function field(key,label,group,value,min,max,step=.01){PARAMETER_FIELDS.push(Object.freeze({key,label,group,value,min,max,step}));}
const roadNames=['省际干线','城际快线','县域班线','机场接驳','文旅专线','便民快巴'];
const businessNames=['定制出行撮合','企业通勤','数字出行平台','旅游包车','研学文旅'];
[...roadNames,...businessNames].forEach((n,i)=>field('demand'+i,n+' 基础需求倍率','市场容量',1,.2,3));
[-.025,-.015,0,.01,.015,-.005].forEach((v,i)=>field('growth'+i,roadNames[i]+' 年度自然增长率','市场增长',v,-.2,.15,.005));
[1.35,1.25,1.15,1.15,1.2].forEach((v,i)=>field('sensitivity'+i,roadNames[i]+' 价格敏感倍率','价格竞争',v,.5,3));
field('fastSensitivity','便民快巴专属市场价格敏感系数','价格竞争',3,1,6);
field('fastShared','便民快巴共享需求比例','价格竞争',.3,.05,.8);
[1.16,1.04,1.08,.9,.74,.98,.9,1,1,.76,1.2].forEach((v,i)=>field('season'+i,[...roadNames,...businessNames][i]+' 上半年需求倍率','季节性',v,.2,1.8));
[['days','运营天数',320,200,365,1],['litresPer100Km','百公里油耗（升）',28,15,45,.1],['dieselYuanPerLitre','柴油价格（元/升）',7.5,4,15,.1],['annualWages','单车工资（万元/年）',7,3,20,.1],['annualSocial','单车社保（万元/年）',2,.5,8,.1],['idleLaborRatio','闲置车辆人工比例',.7,0,1,.01],['insurance','车辆保险（万元/年）',1.2,.3,5,.1],['inspection','检验（万元/年）',.3,.05,2,.05],['baseMaintenance','基础维护（万元/年）',1,.1,5,.1],['repairPerKm','维修（元/公里）',.22,.05,1,.01],['tyrePerKm','轮胎（元/公里）',.08,.01,.4,.01],['managementBase','总部基础费用（万元）',120,20,1000,1],['managementPerVehicle','管理规模费用（万元/车）',.6,.1,3,.1]].forEach(a=>field(a[0],a[1],'运营成本',...a.slice(2)));
[.48,.30,.08,.20,.26,.04].forEach((v,i)=>field('toll'+i,roadNames[i]+' 通行费（元/公里）','运营成本',v,0,1.5));
[['dieselPrice','燃油车购置价（万元）',65,35,120,1],['lifeYears','折旧年限',8,4,12,1],['serviceLifeYears','运营寿命',10,5,15,1],['residualRate','残值率',.1,0,.3,.01],['receivableDays','应收天数',15,0,90,1],['inventoryDays','存货天数',10,0,60,1],['payableDays','应付天数',20,0,90,1],['cashReserveDays','现金储备天数',60,15,180,1],['interestRate','年贷款利率',.06,0,.2,.005],['taxRate','所得税率',.25,0,.4,.01]].forEach(a=>field(a[0],a[1],'资产与财务',...a.slice(2)));
businessNames.forEach((n,i)=>{field('supplier'+i,n+' 履约成本倍率','独立新业务',1,.5,1.5);field('capacity'+i,n+' 能力供给倍率','独立新业务',1,.25,3);field('processing'+i,n+' 交易服务费率','独立新业务',[.02,.01,.03,.02,.01][i],0,.15);});
field('dedicatedDivisor','专项投资能力转化分母','独立新业务',12,5,40,.5);field('retention','专项业务能力年度保留率','独立新业务',.95,.7,1);
Object.freeze(PARAMETER_FIELDS);
const DEFAULT_PARAMETERS=Object.freeze(Object.fromEntries(PARAMETER_FIELDS.map(f=>[f.key,f.value])));
function normalizeParameters(input={}){if(!input||typeof input!=='object'||Array.isArray(input)||Object.getPrototypeOf(input)!==Object.prototype)throw Error('行业参数必须为对象');const result={...DEFAULT_PARAMETERS};for(const [k,v] of Object.entries(input)){const f=PARAMETER_FIELDS.find(f=>f.key===k);if(!f||typeof v!=='number'||!Number.isFinite(v)||v<f.min||v>f.max||(f.step===1&&!Number.isInteger(v)))throw Error('行业参数无效：'+k);result[k]=v;}if(result.lifeYears>result.serviceLifeYears)throw Error('折旧年限不能超过运营寿命');return Object.freeze(result);}
function createEngine(input={}){const P=normalizeParameters(input);const module={exports:{}};
const R=[{name:'省际干线',fare:105,demand:120,km:260},{name:'城际快线',fare:55,demand:260,km:100},{name:'县域班线',fare:28,demand:360,km:55},{name:'机场接驳',fare:65,demand:180,km:80},{name:'文旅专线',fare:85,demand:100,km:130}];
// 教学假设：每车每日10小时可用运行窗口（不是驾驶员工时或法规上限），含停站周转。
const ROUTE_SPEED=[75,60,45,50,55],TURNAROUND=[.35,.25,.25,.25,.35];
R.forEach((r,i)=>{r.demand*=P['demand'+i];r.speed=ROUTE_SPEED[i];r.turnaround=TURNAROUND[i];r.maxTrips=Math.min(5,Math.floor(10/(r.km/r.speed+r.turnaround)))});
const E=[['平稳经营',1,1,1],['高铁分流',.86,1,1],['能源上涨',1,1.18,1],['文旅复苏',1.12,1,1.15],['需求收缩',.88,1,.9],['数字消费普及',1.04,1,1.1],['极端天气',.9,1.08,1],['区域出行复苏',1.12,1,1.08]];
const $=id=>document.getElementById(id), f=x=>Number(x).toLocaleString('zh-CN',{maximumFractionDigits:1}),cl=(x,a,b)=>Math.min(b,Math.max(a,x)),sum=a=>a.reduce((x,y)=>x+y,0),esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function decision(){return {routes:R.map((r,i)=>({fare:r.fare,buses:[18,24,24,20,14][i],trips:i===0?5:3})),buy:0,loan:0,repay:0,marketing:120,service:60,training:60,delegation:60,ai:100,newbiz:60,strategy:'均衡发展',partner:-1,allianceBudget:0,projects:[0,0,0],pilot:50}}
function init(){return {seasonId:require('node:crypto').randomUUID(),years:8,weight:60,ratings:{},year:1,phase:'ready',event:0,teams:Array.from({length:8},(_,i)=>({id:i,name:'第'+(i+1)+'集团',cash:5000,debt:2000,asset:100*P.dieselPrice,fleet:100,org:50,digital:20,innovation:0,brand:50,capabilities:[0,0,0],cum:0,d:decision(),submitted:false})),history:[],notes:[],deadline:0,remaining:900}}
// Growth mode is opt-in at room creation. Gates are frozen at the opening of each year.
function unlocks(t,year,years){let stage=Math.floor((year-1)*4/years);return [true,true,true,stage>=1&&t.org>=45,stage>=2&&t.digital>=22]}
// Opt-in regional aggregate scenario. Limits frozen at annual opening; no automatic capital grants.
function regionalScale(year,years){return 2.4*[1,2,4,8][Math.min(3,Math.floor((year-1)*4/years))]}
// Teaching scenario: staged market expansion, not unlimited demand growth.
function marketScale(state){return state.teams.every(calibrated)?2.4*[1,1.5,2.25,3.375][Math.min(3,Math.floor((state.year-1)*4/state.years))]:regionalScale(state.year,state.years)}
// 026: road demand is separate from new-business expansion. Scenario parameters, not fitted elasticities.
const ROAD_MARKET_PROFILE=Object.freeze({id:'road-demand-v1',regionalStages:Object.freeze([1,1.4,1.85,2.3]),annualGrowth:Object.freeze(Array.from({length:6},(_,i)=>P['growth'+i])),priceSensitivity:Object.freeze(Array.from({length:5},(_,i)=>P['sensitivity'+i])),outsideMultiplier:Object.freeze([1.35,1.25,1.15,1.15,1.2]),outsideAnnual:Object.freeze([.08,.06,.03,.04,.05])});
function roadCalibrated(state){return !!state.regional&&state.teams.every(calibrated)}
function roadMarketScale(state){return !state.regional?1:roadCalibrated(state)?2.4*ROAD_MARKET_PROFILE.regionalStages[Math.min(3,Math.floor((state.year-1)*4/state.years))]:marketScale(state)}
function roadGrowth(state,j){return (1+(roadCalibrated(state)?ROAD_MARKET_PROFILE.annualGrowth[j]:.01))**(state.year-1)}
function roadOutside(state,j,base){return roadCalibrated(state)?base*ROAD_MARKET_PROFILE.outsideMultiplier[j]*(1+ROAD_MARKET_PROFILE.outsideAnnual[j]*(state.year-1)):base}
function commercialMarket(state,periods){
 if(state.regional||!state.teams.every(calibrated))return null;
 const demand=600*1.01**(state.year-1)*sum(periods.map(p=>p.weight*E[p.event][3]));
 const offers=state.teams.map(t=>({capacity:Math.max(0,t.innovation*12+(t.capabilities||[0,0,0])[2]*6),quality:.5+t.brand/200}));
 // Demand is in万元 of potential annual transactions at the reference price.
 const total=sum(offers.map(o=>o.capacity*o.quality));
 return {demand,revenue:offers.map(o=>Math.min(o.capacity,total?demand*o.capacity*o.quality/total:0))};
}
// RC4.1.5: batch depreciation and physical service life are distinct teaching assumptions.
const ASSET_PROFILE=Object.freeze({id:'fleet-capital-v2',dieselPrice:P.dieselPrice,electricPrice:85,lifeYears:P.lifeYears,serviceLifeYears:P.serviceLifeYears,residualRate:P.residualRate,receivableDays:P.receivableDays,inventoryDays:P.inventoryDays,payableDays:P.payableDays,cashReserveDays:P.cashReserveDays,electricKwhPer100Km:95,electricYuanPerKwh:1.0,electricMaintenancePerKm:.18,leaseAnnual:12,discountRate:.06});
function fleetDepreciation(t,capex,fleet,p=ASSET_PROFILE){const book=Math.max(0,t.asset+capex),residual=fleet*p.dieselPrice*p.residualRate;return Math.min(Math.max(0,book-residual),(t.fleet*p.dieselPrice+capex*.5)*(1-p.residualRate)/p.lifeYears)}
// Batch ledger: amounts in 万元, half-year depreciation for purchases.
function fleetLots(t,year,p=ASSET_PROFILE){
 if(Array.isArray(t.fleetLots)&&t.fleetLots.reduce((n,l)=>n+l.qty,0)===t.fleet&&Math.abs(t.fleetLots.reduce((n,l)=>n+l.book,0)-t.asset)<1e-5)return structuredClone(t.fleetLots);
 if((t.fleetLots||[]).some(l=>l.power==='electric'))throw Error('新能源资产台账不一致');
 if(!t.fleet)return [];
 const gross=Math.max(t.asset,t.fleet*p.dieselPrice),floor=Math.min(t.asset,gross*p.residualRate),annual=(gross-floor)/p.lifeYears;
 const remaining=annual?Math.min(p.lifeYears,Math.max(0,(t.asset-floor)/annual)):0;
 return [{year:year-Math.round(p.lifeYears-remaining),qty:t.fleet,gross,book:t.asset,residual:floor,remaining,annual,serviceYear:year-Math.round(p.lifeYears-remaining),source:'opening-estimate'}];
}
function newLot(qty,gross,year,remaining=ASSET_PROFILE.lifeYears,p=ASSET_PROFILE){const residual=gross*p.residualRate;return {year,serviceYear:year,qty,gross,book:gross,residual,remaining,annual:remaining>0?(gross-residual)/remaining:0,source:'purchase'};}
const EV_PROFILE=Object.freeze({id:'ev-owned-v1',price:85,charger:5,kwhPerKm:.95,electricity:1,repairPerKm:.18,dailyKm:300});
function electricCount(t){return sum((t.fleetLots||[]).filter(l=>l.power==='electric').map(l=>l.qty));}
function evBuy(d){return d.electricBuy??0;}
function evOn(d,j){return d['evRoute'+j]??0;}
function purchaseCost(d){return (d.buy-evBuy(d))*P.dieselPrice+evBuy(d)*(EV_PROFILE.price+EV_PROFILE.charger);}
function evValid(t,d){const n=evBuy(d),stock=electricCount(t),counts=Array.from({length:6},(_,j)=>evOn(d,j));if(!Number.isInteger(n)||n<0||n>d.buy||counts.some(v=>!Number.isInteger(v)||v<0))return false;if(t.routeFirstPlan&&evBuy(t.routeFirstPlan)!==n)return false;if(!stock&&!n&&!counts.some(Boolean))return true;if(!calibrated(t)||!t.regional)return false;const actual=operationalPlan(t,d);const capacity=availableFleet(t)+d.buy,used=sum(d.routes.map(a=>a.buses))+dedicatedFleet(d),allocated=sum(counts);if(allocated>stock+n||used-allocated>capacity-stock-n)return false;return counts.every((v,j)=>{if(!v)return true;const a=j===5?{buses:fastFleet(actual),trips:actual.fastBusTrips??6,corridor:actual.fastBusCorridor}:actual.routes[j];const km=a.corridor?routeKm(j,a):Math.max(routeKm(j,a),...CORRIDORS[j].map(c=>c.km));return v<=a.buses&&km*a.trips<=EV_PROFILE.dailyKm;});}
function energyFor(t,d,j,buses,trips,km,weight,event){
 return (j===5?fastBusEnergyBreakdown(t,d,buses,trips,km,weight,event):roadEnergyBreakdown(t,d,j,buses,trips,km,weight,event)).totalCost;
}
function annualFleetLots(t,buy,year,p=ASSET_PROFILE,electric=0){const lots=fleetLots(t,year,p);if(buy-electric)lots.push(newLot(buy-electric,(buy-electric)*p.dieselPrice,year,p.lifeYears,p));if(electric)lots.push({...newLot(electric,electric*(EV_PROFILE.price+EV_PROFILE.charger),year,p.lifeYears,p),power:'electric'});let dep=0;for(const l of lots){const elapsed=Math.min(l.remaining,l.source==='purchase'&&l.year===year?.5:1),d=Math.min(Math.max(0,l.book-l.residual),l.annual*elapsed);l.book-=d;l.remaining-=elapsed;dep+=d;}return {lots,dep};}
function retireFleetLots(lots,year,p=ASSET_PROFILE){const retired=lots.filter(l=>year-(l.serviceYear??l.year)+1>=p.serviceLifeYears),active=lots.filter(l=>!retired.includes(l));const qty=sum(retired.map(l=>l.qty)),book=sum(retired.map(l=>l.book)),proceeds=sum(retired.map(l=>Math.min(l.book,l.residual)));return {lots:active,qty,book,proceeds,gain:proceeds-book};}
function tradeFleetLots(seller,buyer,qty,amount,year){const src=fleetLots(seller,year),dst=fleetLots(buyer,year);if(qty>seller.fleet-electricCount(seller)-(seller.leaseJournal?.outgoing||0))throw Error('新能源车辆暂不支持二手交易；燃油车辆不足');src.sort((a,b)=>a.year-b.year);let left=qty,book=0;for(const l of src){if(!left)break;if(l.power==='electric')continue;const take=Math.min(left,l.qty),ratio=take/l.qty;book+=l.book*ratio;for(const k of ['gross','book','residual','annual'])l[k]*=1-ratio;l.qty-=take;left-=take;const price=amount*take/qty,received=newLot(take,price,year,Math.max(.5,l.remaining));received.serviceYear=l.serviceYear??l.year;received.source='used-purchase';dst.push(received);}if(left)throw Error('fleet lot quantity insufficient');return {sellerLots:src.filter(l=>l.qty),buyerLots:dst,book};}
function capitalDetail(t,asset,fleet,opex,rev,p=ASSET_PROFILE,endLots){const book=(t.asset+asset)/2,extra=EV_PROFILE.price+EV_PROFILE.charger-p.dieselPrice,replacement=(Math.max(t.asset,t.fleet*p.dieselPrice+electricCount(t)*extra)+Math.max(asset,fleet*p.dieselPrice+(endLots?electricCount({fleetLots:endLots}):0)*extra))/2,receivables=Math.max(0,rev)*p.receivableDays/365,inventory=Math.max(0,opex)*p.inventoryDays/365,payables=Math.max(0,opex)*p.payableDays/365,cashReserve=Math.max(0,opex)*p.cashReserveDays/365,workingCapital=Math.max(0,receivables+inventory-payables)+cashReserve,leasedCapacity=(t.leaseJournal?.incoming||0)*p.dieselPrice;return {profile:p.id,book,replacement,receivables,inventory,payables,cashReserve,workingCapital,leasedCapacity,financial:Math.max(1,book+workingCapital),economic:Math.max(1,replacement+workingCapital+leasedCapacity)}}
function economicCapital(t,asset,fleet,opex,rev=0){return capitalDetail(t,asset,fleet,opex,rev).economic}
// Comparative TCO only: not a purchase/lease decision or accounting posting.
function vehicleTCO(kind,km,p=ASSET_PROFILE){if(!['diesel','electric','lease'].includes(kind)||!Number.isFinite(km)||km<0)throw Error('invalid vehicle TCO inputs');const electric=kind==='electric',lease=kind==='lease',price=lease?0:electric?p.electricPrice:p.dieselPrice,energy=km*(electric?p.electricKwhPer100Km*p.electricYuanPerKwh/100:COST_PROFILE.litresPer100Km*COST_PROFILE.dieselYuanPerLitre/100)/10000,maintenance=km*(electric?p.electricMaintenancePerKm:COST_PROFILE.repairPerKm)/10000,annual=energy+maintenance+(lease?p.leaseAnnual:0),residual=price*p.residualRate;let npv=price;for(let y=1;y<=p.lifeYears;y++)npv+=annual/(1+p.discountRate)**y;npv-=residual/(1+p.discountRate)**p.lifeYears;return {kind,price,energy,maintenance,annual,residual,lifeYears:p.lifeYears,npv};}
function softScore(x,scale,span){return cl(50+span*x/(scale+Math.abs(x)),0,100)}
function regionalStart(t,enabled){t.regional=!!enabled;t.cash=enabled?12000:5000;t.asset=(enabled?240:100)*P.dieselPrice;t.debt=enabled?4800:2000;t.fleet=enabled?240:100;t.d=decision();delete t.limits;delete t.routeEconomics;delete t.routePermits;delete t.routeFirstPlan;delete t.fleetLots;if(enabled)t.d.routes.forEach((r,i)=>r.buses=[43,58,58,48,33][i]);return t}
function applyGates(t,year,years){if(t.regional)t.limits={buy:Math.min(600,Math.max(50,Math.floor(t.fleet*.65))),loan:Math.min(30000,Math.max(0,Math.floor(t.asset*.4))),debt:Math.max(t.debt,12000,Math.floor(t.asset*1.1))};t.gates=unlocks(t,year,years);t.d.routes.forEach((r,i)=>{if(!t.gates[i])r.buses=0;r.trips=Math.min(r.trips,R[i].maxTrips)});if(!t.gates[3])t.d.projects[2]=0;if(!t.gates[4])t.d.newbiz=0;if(t.d.businessInvestment)t.d.businessInvestment=t.d.businessInvestment.map((x,i)=>t.gates[i<2?3:4]?x:0);if(!t.gates[4]){delete t.d.charterBuses;delete t.d.studyProduct}if(!t.gates[3]){delete t.d.customerBids;delete t.d.commuteContract;delete t.d.commuteYears;delete t.d.commutePortfolio;delete t.d.airportConnection;delete t.d.airportInvestment;delete t.d.fastBusBuses;delete t.d.fastBusCorridor}if((t.d.studyProduct||0)>studyMax(t))t.d.studyProduct=studyMax(t);return t}
// Growth mode: standard service is linear; premium delivery requires progressively more per-fleet investment. Illustrative, not industry-calibrated.
function availableFleet(t){return t.fleet+(t.leaseJournal?.incoming||0)-(t.leaseJournal?.outgoing||0)}
function calibrated(t){return ['basic','advanced','strategic'].includes(t.difficulty)}
// RC4.1.4: the same diminishing-return rule applies to every strategy in calibrated modes.
function capabilityGain(t,opening,spend,divisor,efficiency,retention){
 const retained=opening*retention, nominal=spend/divisor*efficiency;
 if(!calibrated(t))return cl(retained+nominal,0,100);
 // Bounded stock and investment marginal returns; spending remains fully expensed.
 return cl(retained+(100-retained)*(1-Math.exp(-nominal/100)),0,100);
}
function operatingDiagnostics(r){
 const capital=r.investedCapitalProxy;
 const ebit=r.rev-r.opex-r.dep,nopat=ebit-Math.max(0,ebit)*P.taxRate;
 return {investedCapitalProxy:capital,assetTurnover:r.rev/capital,nopatMargin:r.rev?nopat/r.rev:0,netMargin:r.rev?r.profit/r.rev:0,scoreNearCeiling:{profit:r.scoreParts.profit>=84,efficiency:r.scoreParts.efficiency>=89,cash:r.scoreParts.cash>=89}};
}

function serviceCost(t,d){if(!calibrated(t))return d.service*3+(t.gates?Math.max(0,d.service-60)**2*.8*(availableFleet(t)+d.buy)/100:0);return d.service*3+Math.max(0,d.service-60)**2*({basic:2,advanced:1.3,strategic:.9}[t.difficulty])*(availableFleet(t)+d.buy)/100}
function businessInvestment(d){return d.businessInvestment||[0,0,0,0,0]}
function validInvestment(t,d){return d.businessInvestment===undefined||(t.regional&&Array.isArray(d.businessInvestment)&&d.businessInvestment.length===5&&d.businessInvestment.every((x,i)=>Number.isFinite(x)&&x>=0&&x<=500&&(x===0||t.gates?.[i===0||i===1?3:4])))}
function studyMax(t){let a=t.businessCapabilities?.[4]||0;return a>=60?2:a>=30?1:0}
function validSpecial(t,d){let specs=[['charterBuses',4,Number.isInteger,0,availableFleet(t)+d.buy],['commuteContract',3,Number.isFinite,0,100],['airportConnection',3,Number.isFinite,0,100],['airportInvestment',3,Number.isFinite,0,500],['fastBusBuses',3,Number.isInteger,0,availableFleet(t)+d.buy],['studyProduct',4,Number.isInteger,0,studyMax(t)]];return (d.fastBusCorridor===undefined||(t.regional&&[0,1,2].includes(d.fastBusCorridor)&&(d.fastBusCorridor===0||t.gates?.[3])))&&(d.commutePortfolio===undefined||(t.regional&&t.gates?.[3]&&[0,1].includes(d.commutePortfolio)))&&(d.commuteYears===undefined||(t.regional&&t.gates?.[3]&&Number.isInteger(d.commuteYears)&&d.commuteYears>=1&&d.commuteYears<=3))&&(d.fastBusFare===undefined||(t.regional&&Number.isFinite(d.fastBusFare)&&d.fastBusFare>=8&&d.fastBusFare<=28))&&(d.fastBusTrips===undefined||(t.regional&&Number.isInteger(d.fastBusTrips)&&d.fastBusTrips>=1&&d.fastBusTrips<=8))&&specs.every(([k,g,check,min,max])=>d[k]===undefined||(t.regional&&check(d[k])&&d[k]>=min&&d[k]<=max&&(d[k]===0||t.gates?.[g])))}
function charterFleet(d){return d.charterBuses??0}
function fastFleet(d){return d.fastBusBuses??0}
// PT19: explicit diesel/gasoline mix for combustion fast-bus vehicles. Electric buses
// remain allocated through the existing EV asset ledger and evRoute5 decision field.
const FASTBUS_DEFAULT_POWERTRAIN=Object.freeze({dieselShare:.90,gasolineShare:.10,dieselLitresPer100Km:P.litresPer100Km,gasolineLitresPer100Km:20,dieselYuanPerLitre:P.dieselYuanPerLitre,gasolineYuanPerLitre:8.5,source:'PT16 teaching profile diesel90_gasoline10'});
function normalizePowertrainMix(m, label='车辆'){
 const dieselShare=Number(m.dieselShare),gasolineShare=Number(m.gasolineShare);
 if(!Number.isFinite(dieselShare)||!Number.isFinite(gasolineShare)||dieselShare<0||gasolineShare<0||Math.abs(dieselShare+gasolineShare-1)>1e-8)throw Error(`${label}柴油/汽油动力占比必须非负且合计100%`);
 const out={...FASTBUS_DEFAULT_POWERTRAIN,...m,dieselShare,gasolineShare};
 for(const k of ['dieselLitresPer100Km','gasolineLitresPer100Km','dieselYuanPerLitre','gasolineYuanPerLitre'])if(!Number.isFinite(out[k])||out[k]<=0)throw Error(`${label}动力参数无效：${k}`);
 return out;
}
function fleetPowertrain(t){return normalizePowertrainMix(t.fleetPowertrainMix||FASTBUS_DEFAULT_POWERTRAIN,'全车队')}
function fastBusPowertrain(t){return normalizePowertrainMix(t.fastBusPowertrainMix||t.fleetPowertrainMix||FASTBUS_DEFAULT_POWERTRAIN,'便民快巴')}
function roadSeatCount(t,d,j){const n=d.routes[j].buses,ev=Math.min(evOn(d,j),n),ice=n-ev,m=fleetPowertrain(t);return n>0?(ev*39+ice*(m.dieselShare*39+m.gasolineShare*23))/n:(m.dieselShare*39+m.gasolineShare*23)}
function roadSeatCapacity(t,d,j){return d.routes[j].buses*roadSeatCount(t,d,j)}
function fastBusSeatCount(t,d){const n=fastFleet(d),ev=Math.min(n,evOn(d,5)),ice=n-ev,m=fastBusPowertrain(t);return n>0?(ev*39+ice*(m.dieselShare*39+m.gasolineShare*23))/n:(m.dieselShare*39+m.gasolineShare*23)}
function fastBusSeatCapacity(t,d){return fastFleet(d)*fastBusSeatCount(t,d)}
function powertrainEnergyBreakdown(t,d,j,buses,trips,km,weight,event,mix){
 const m=mix,digital=Number(t.digital||0),capability=Number((t.capabilities||[0,0,0])[0]||0),factor=(1-digital*(calibrated(t)?.003:.002)-capability*(calibrated(t)?.0018:.001)),ev=Math.min(evOn(d,j),buses),ice=Math.max(0,buses-ev),vehicleKm=trips*km*P.days*weight*E[event][2]*factor;
 const dieselLitres=vehicleKm*ice*m.dieselShare*m.dieselLitresPer100Km/100;
 const gasolineLitres=vehicleKm*ice*m.gasolineShare*m.gasolineLitresPer100Km/100;
 const electricityKwh=vehicleKm*ev*EV_PROFILE.kwhPerKm;
 const dieselCost=dieselLitres*m.dieselYuanPerLitre/10000,gasolineCost=gasolineLitres*m.gasolineYuanPerLitre/10000,electricityCost=electricityKwh*EV_PROFILE.electricity/10000;
 return {vehicleKm:trips*km*P.days*weight,dieselBuses:ice*m.dieselShare,gasolineBuses:ice*m.gasolineShare,electricBuses:ev,dieselLitres,gasolineLitres,electricityKwh,dieselCost,gasolineCost,electricityCost,totalCost:dieselCost+gasolineCost+electricityCost};
}
function roadEnergyBreakdown(t,d,j,buses,trips,km,weight,event){return powertrainEnergyBreakdown(t,d,j,buses,trips,km,weight,event,fleetPowertrain(t))}
function annualRoadEnergyBreakdown(t,periods,i,j){const out={dieselLitres:0,gasolineLitres:0,electricityKwh:0,dieselCost:0,gasolineCost:0,electricityCost:0};for(const p of periods){const a=p.plans[i].routes[j],e=roadEnergyBreakdown(t,p.plans[i],j,a.buses,a.trips,routeKm(j,a),p.weight,p.event);for(const k of Object.keys(out))out[k]+=e[k];}return out;}
function fastBusEnergyBreakdown(t,d,buses,trips,km,weight,event){return powertrainEnergyBreakdown(t,d,5,buses,trips,km,weight,event,fastBusPowertrain(t))}
function dedicatedFleet(d){return charterFleet(d)+fastFleet(d)}
function airportCost(d){return (d.airportConnection??0)*.08*d.routes[3].buses}
function validBusinessPlan(d){return d.business===undefined||(Array.isArray(d.business)&&[3,5].includes(d.business.length)&&d.business.every(x=>x&&typeof x==='object'&&Number.isFinite(x.price)&&x.price>=80&&x.price<=130&&Number.isFinite(x.utilization)&&x.utilization>=0&&x.utilization<=100))}
// Fictional corridor distances: weighted all-network distance equals the legacy class distance.
const CORRIDORS={
 0:[{name:'云州—远川',share:.6,km:240},{name:'云州—临海',share:.4,km:290}],
 1:[{name:'云州—东泽市',share:.6,km:98},{name:'云州—西桥市',share:.4,km:103}],
 2:[{name:'云州—东泽县域',share:.6,km:45},{name:'云州—西桥县域',share:.4,km:70}],
 3:[{name:'云州—东航机场',share:.5,km:74},{name:'云州—西航机场',share:.5,km:86}],
 4:[{name:'云州—青岭景区',share:.55,km:112},{name:'云州—湖湾景区',share:.45,km:152}],
 5:[{name:'云州—东泽便民快巴',share:.6,km:25},{name:'云州—西桥便民快巴',share:.4,km:50}]
};
// Optional teaching scenario: entry permits remain valid throughout one season.
// All costs in CNY 10k; station fees are annual per allocated vehicle.
const ENTRY_FEES=[[90,110],[60,65],[35,45],[100,120],[55,75],[25,35]],STATION_FEES=[[1.6,2],[1.2,1.4],[.7,.9],[2.4,2.8],[1.1,1.5],[.45,.6]];
for(let j=0;j<6;j++)CORRIDORS[j].forEach((c,k)=>{c.entryFee=ENTRY_FEES[j][k];c.stationFee=STATION_FEES[j][k]});
function routeEconomics(t,plans){
 const permits=new Set(t.routePermits||[]),added=[],classes=Array.from({length:6},()=>({entry:0,station:0}));
 if(t.regional&&t.routeEconomics===true)for(const {d,weight} of plans)for(let j=0;j<6;j++){
   const a=j===5?{buses:fastFleet(d),corridor:d.fastBusCorridor}:d.routes[j];if(!(a.buses>0))continue;
   for(let k=0;k<2;k++){const c=CORRIDORS[j][k],focus=a.corridor||0;if(focus&&focus!==k+1)continue;
     const key=j+':'+(k+1);if(!permits.has(key)){permits.add(key);added.push(key);classes[j].entry+=c.entryFee}
     classes[j].station+=weight*a.buses*(focus?1:c.share)*c.stationFee;
   }
 }
 return {permits:[...permits].sort(),added,classes,entry:sum(classes.map(x=>x.entry)),station:sum(classes.map(x=>x.station))};
}
function routeBudget(t,d){return routeEconomics(t,t.routeFirstPlan?[{d:t.routeFirstPlan,weight:.5},{d,weight:.5}]:[{d,weight:1}]);}
function routeKm(j,a){return CORRIDORS[j]?.[(a.corridor||0)-1]?.km??(j===5?35:R[j].km)}
function validCorridors(t,d){return d.routes.every((r,j)=>r.corridor===undefined||(t.regional&&CORRIDORS[j]&&[0,1,2].includes(r.corridor)))}
// 收官A：可选财务危机保全规则。期初状态决定全年限制，保留债务、资产及已有合同责任。
function crisisStatus(t){const equity=t.cash+t.asset-t.debt;return {status:t.cash<0||equity<=0?'protection':'normal',cash:t.cash,equity,negativeCash:t.cash<0,nonpositiveEquity:equity<=0};}
function protectedTeam(t){return t.crisisPolicy==='protection-v1'&&crisisStatus(t).status==='protection';}
function protectionPlan(t){const d=decision();for(const k of ['buy','loan','repay','marketing','service','training','delegation','ai','newbiz','allianceBudget','pilot'])d[k]=0;d.projects=[0,0,0];d.routes.forEach((r,i)=>{r.buses=0;if(t.gates)r.trips=Math.min(r.trips,R[i].maxTrips)});if(t.regional){d.fastBusBuses=0;d.charterBuses=0;d.airportInvestment=0;d.airportConnection=0;d.commuteContract=0;d.businessInvestment=[0,0,0,0,0];d.business=Array.from({length:5},()=>({price:100,utilization:0}));}return d;}
function protectionValid(t,d){if(!protectedTeam(t))return true;return !!d&&['buy','loan','repay','marketing','service','training','delegation','pilot','ai','newbiz','allianceBudget','fastBusBuses','charterBuses','airportInvestment','airportConnection','commuteContract'].every(k=>(d[k]??0)===0)&&d.partner===-1&&Array.isArray(d.projects)&&d.projects.every(x=>x===0)&&Array.isArray(d.routes)&&d.routes.every(r=>r?.buses===0)&&Array.isArray(businessInvestment(d))&&businessInvestment(d).every(x=>x===0)&&!(d.customerBids?.length)&&(!t.regional||(Array.isArray(d.business)&&d.business.length===5&&d.business.every(b=>b?.utilization===0)));}
function validate(t){let d=t.d;if(!protectionValid(t,d))return false;if(!d||!validBusinessPlan(d)||!validInvestment(t,d)||!validSpecial(t,d)||!validBids(t,d)||!Array.isArray(d.routes)||d.routes.length!==R.length||!Array.isArray(d.projects)||d.routes.some(r=>!r||typeof r!=="object")||!validCorridors(t,d))return false;let nums=[d.buy,d.loan,d.repay,d.marketing,d.service,d.training,d.delegation,d.ai,d.newbiz,d.allianceBudget,d.pilot,...d.projects,...d.routes.flatMap(r=>[r.fare,r.buses,r.trips])];return (!t.gates||(d.routes.every((r,i)=>t.gates[i]||r.buses===0)&&(t.gates[3]||d.projects[2]===0)&&(t.gates[4]||d.newbiz===0)))&&nums.every(Number.isFinite)&&evValid(t,d)&&d.projects.length===3&&d.projects.every(x=>x>=0&&x<=500)&&d.allianceBudget>=0&&d.allianceBudget<=300&&d.pilot>=0&&d.pilot<=100&&d.buy>=0&&d.buy<=(t.limits?.buy??50)&&Number.isInteger(d.buy)&&d.loan>=0&&d.loan<=(t.limits?.loan??3000)&&d.repay>=0&&d.repay<=t.debt+d.loan&&d.marketing>=0&&d.marketing<=1000&&d.service>=0&&d.service<=100&&d.training>=0&&d.training<=1000&&d.delegation>=0&&d.delegation<=100&&d.ai>=0&&d.ai<=1500&&d.newbiz>=0&&d.newbiz<=1500&&d.routes.every((r,i)=>r.fare>=R[i].fare*.5&&r.fare<=R[i].fare*1.8&&Number.isInteger(r.buses)&&r.buses>=0&&r.trips>=1&&r.trips<=(t.gates?R[i].maxTrips:5)&&Number.isInteger(r.trips))&&sum(d.routes.map(r=>r.buses))+dedicatedFleet(d)<=availableFleet(t)+d.buy&&Math.max(0,t.cash+d.loan)>=purchaseCost(d)+d.repay+d.ai+d.newbiz+d.training+d.marketing+d.allianceBudget+sum(d.projects)+sum(businessInvestment(d))+(d.airportInvestment??0)+airportCost(d)+serviceCost(t,d)+routeBudget(t,d).entry+routeBudget(t,d).station&&t.debt+d.loan-d.repay<=(t.limits?.debt??12000)}
function allocate(demand,weights,caps){let out=weights.map(()=>0),left=demand;for(let k=0;k<weights.length+1&&left>1e-8;k++){let ids=weights.map((w,i)=>i).filter(i=>weights[i]>0&&caps[i]-out[i]>1e-8),w=sum(ids.map(i=>weights[i]));if(!w)break;let q=left,used=0;for(let i of ids){let x=Math.min(caps[i]-out[i],q*weights[i]/w);out[i]+=x;used+=x}left-=used;if(used<1e-8)break}return out}
// Three customer segments compete with an outside option (alternative transport / no trip).
const SEG=[{name:'价格敏感',share:.45,beta:2.6,service:.5,time:.8},{name:'时间敏感',share:.35,beta:1.7,service:.8,time:1.3},{name:'品质敏感',share:.20,beta:.9,service:1.6,time:.5}];
// 029: normalized half-year demand multipliers; optional strategic teaching scenario.
const SEASON_PROFILE=Object.freeze({id:'season-half-v1',road:Object.freeze(Array.from({length:6},(_,i)=>P['season'+i])),business:Object.freeze(Array.from({length:5},(_,i)=>P['season'+(i+6)]))});
function seasonalEnabled(s){return s.seasonal===true&&s.regional&&s.teams.every(t=>t.difficulty==='strategic');}
function seasonFactor(s,type,j,half=s.seasonHalf){if(!seasonalEnabled(s)||!(half===1||half===2))return 1;const v=SEASON_PROFILE[type][j];return half===1?v:2-v;}
function nativeRoadDemand(r,j,state,fraction=1){const ts=state.teams,e=E[state.event],growth=roadGrowth(state,j),specific=state.event===1?[.68,.84,.98,.93,.93][j]:e[1],scale=roadMarketScale(state),potential=r.demand*scale*growth*seasonFactor(state,"road",j)*(state.teams.every(calibrated)?[[1,1,1,1,1],[1,1,1,1,1],[.92,1.02,1.10,.95,.88],[.95,1.03,.95,1.14,1.30],[.85,.95,1.08,.9,.8],[.95,1.12,1.05,1.12,1.05],[.8,.95,1.08,.85,.7],[1.03,1.15,1.18,1.02,1.06]][state.event][j]:1)*(j===3&&state.regional?[1,.93,1,1.15,.80,1.06,.65,1.12][state.event]:specific)*(j===4?e[3]:1)*fraction;return potential;}
function market(r,j,state,allies,fraction=1,densityShare=1){const ts=state.teams,e=E[state.event],scale=roadMarketScale(state),potential=nativeRoadDemand(r,j,state,fraction),caps=ts.map(t=>roadSeatCapacity(t,t.d,j)*t.d.routes[j].trips*P.days/10000),active=ts.filter(t=>t.d.routes[j].buses>0),avgFare=active.length?sum(active.map(t=>t.d.routes[j].fare/r.fare))/active.length:1;
// Outside option grows over the season and differs by route. All groups face identical conditions.
const outsideBase=roadOutside(state,j,[1.05,.75,.35,.65,.9][j]+Math.max(0,state.year-2)*[.18,.13,.07,.1,.12][j]);
const weights=SEG.map(seg=>ts.map((t,i)=>{let d=t.d,a=d.routes[j];if(!a.buses)return 0;let price=a.fare/r.fare,beta=seg.beta*[1.05,1,.8,.85,1.1][j]*(roadCalibrated(state)?ROAD_MARKET_PROFILE.priceSensitivity[j]:1),utility=-beta*(price-1)+seg.time*.65*Math.log(a.trips/3)+seg.service*(ts.every(calibrated)&&ts[0].difficulty==='advanced'?.68:.95)*(d.service-60)/100+(ts.every(calibrated)&&ts[0].difficulty==='advanced'?.38:.55)*(t.brand-50)/100+.28*Math.log((100+d.marketing)/220)+.25*(t.digital-20)/100+(allies[i]?.08:0);return Math.pow(a.buses/([18,24,24,20,14][j]*scale*densityShare),ts.every(calibrated)&&state.regional?.40:.50)*Math.exp(utility+(j===3?((d.airportConnection??0)*.006+(t.airportCapability||0)*.004):0))}).concat(outsideBase));
// Route and event profiles are scenario assumptions, not observed customer statistics.
let shares=[[.42,.38,.20],[.43,.42,.15],[.63,.25,.12],[.26,.49,.25],[.30,.25,.45]][j].slice();
if(state.event===4){shares[0]+=.12;shares[1]-=.07;shares[2]-=.05}if(state.event===3&&j===4){shares[0]-=.05;shares[2]+=.05}
if(ts.every(calibrated)){
 const delta=state.event===2?.09:state.event===4?.05:state.event===3&&j===4?-.08:state.event===5?-.04:0;
 shares[0]+=delta;shares[2]-=delta;
}
let remaining=shares.map(x=>x*potential),pass=ts.map(()=>0),outside=0,segmentTotals=SEG.map(x=>({name:x.name,served:0,outside:0}));
// Simultaneous proportional allocation avoids priority bias between customer segments.
for(let k=0;k<ts.length+2&&sum(remaining)>1e-8;k++){let offers=weights.map((w,z)=>{let eligible=w.map((x,i)=>i===ts.length||caps[i]-pass[i]>1e-8?x:0),den=sum(eligible);return eligible.map(x=>den?remaining[z]*x/den:0)}),total=ts.map((_,i)=>sum(offers.map(o=>o[i]))),scales=total.map((x,i)=>x?cl((caps[i]-pass[i])/x,0,1):0);for(let z=0;z<SEG.length;z++){let served=0;for(let i=0;i<ts.length;i++){let q=offers[z][i]*scales[i];pass[i]+=q;served+=q}let lost=offers[z][ts.length];outside+=lost;segmentTotals[z].served+=served;segmentTotals[z].outside+=lost;remaining[z]=Math.max(0,remaining[z]-served-lost)}}
return {name:r.name,potential,demand:potential,caps,pass,avgFare,outside,segmentTotals,weights,shares}}
// Explicit corridor selection allocates capacity only to that destination. The default
// network strategy distributes effective seat capacity in proportion to demand shares.
function geographicMarket(r,j,state,allies,fraction=1){
 const corridors=CORRIDORS[j];
 if(!state.regional||!corridors||!state.geoActive?.[j]&&!state.teams.some(t=>t.d.routes[j].corridor>0))return market(r,j,state,allies,fraction);
 const parts=corridors.map((c,k)=>market(r,j,{...state,teams:state.teams.map(t=>{const a=t.d.routes[j],choice=a.corridor||0;return {...t,d:{...t.d,routes:t.d.routes.map((x,i)=>i===j?{...x,buses:x.buses*(choice===0?c.share:choice===k+1?1:0)}:x)}}})},allies,fraction*c.share,roadCalibrated(state)?c.share:1));
 const combine=fn=>sum(parts.map(fn));
 return {name:r.name,potential:combine(x=>x.potential),demand:combine(x=>x.demand),caps:state.teams.map((_,i)=>combine(x=>x.caps[i])),pass:state.teams.map((_,i)=>combine(x=>x.pass[i])),avgFare:sum(parts.map((x,i)=>x.avgFare*corridors[i].share)),outside:combine(x=>x.outside),segmentTotals:SEG.map((seg,z)=>({name:seg.name,served:combine(x=>x.segmentTotals[z].served),outside:combine(x=>x.segmentTotals[z].outside)})),corridors:parts.map((x,i)=>({name:corridors[i].name,demand:x.demand,served:sum(x.pass),outside:x.outside}))};
}
// Market allocations are calculated separately for two equal operating periods when a checkpoint exists.
// Annual investment, financing, service/marketing and alliance commitments remain fixed.
// Regional shared short-trip pool: reserve demand once; jointly allocate all pools under shared capacity.
// Shared demand is reported by destination mode, not counted twice.
// Public pre-decision outlook: gross native market before shared-pool allocation, not a sales forecast.
function fastBusOutlook(s){if(!s.regional)return undefined;const base=160*P.demand5*roadMarketScale(s)*roadGrowth(s,5),eventFactor=[1,.95,1,1.08,.90,1.04,.75,1.12][s.event],potential=base*eventFactor;return {name:'便民快巴',baseDemand:base,eventPotential:potential,eventFactor,referenceFare:18,minFare:8,maxFare:28,exclusiveShare:1-P.fastShared,sharedShare:P.fastShared,halfBaseDemand:[base*.5*seasonFactor(s,'road',5,1),base*.5*seasonFactor(s,'road',5,2)],seasonal:seasonalEnabled(s),corridors:CORRIDORS[5].map(c=>({name:c.name,km:c.km,share:c.share,baseDemand:base*c.share}))};}
function shortTripBase(state,allies,p,zoneShare=1,enabledOverride){
 const local={...state,event:p.event,teams:state.teams.map((t,i)=>({...t,d:p.plans[i]}))};
 const enabled=enabledOverride??(state.regional&&p.plans.some(d=>fastFleet(d)>0)),n=state.teams.length;
 const cuts=[0,.15,.25,0,0];
 p.rows=R.map((r,j)=>{const cut=enabled?1-cuts[j]:1;if(j===1||j===2)return market(r,j,local,allies,cut*zoneShare,zoneShare);if(zoneShare!==1)return null;return j===3?market(r,j,local,allies,cut):geographicMarket(r,j,local,allies,cut)});
 if(!enabled)return p;
 const scale=roadMarketScale(state),rawFast=160*P.demand5*scale*zoneShare*roadGrowth(state,5)*seasonFactor(state,"road",5,p.half)*[1,.95,1,1.08,.90,1.04,.75,1.12][p.event];
 const fc=p.plans.map((d,i)=>fastBusSeatCapacity(state.teams[i],d)*(d.fastBusTrips??6)*P.days/10000);
 const fw=p.plans.map((d,i)=>fc[i]>0?Math.sqrt(fastFleet(d)/Math.max(1,24*scale*zoneShare))*Math.exp(-P.fastSensitivity*((d.fastBusFare??18)/18-1)+.9*Math.log((d.fastBusTrips??6)/6)+.25*(state.teams[i].brand-50)/100+.6*(d.service-60)/100):0);
 const fast={pass:fc.map(()=>0),caps:fc,outside:0,demand:0};
 const origins=[p.rows[1].demand*.15/.85,p.rows[2].demand*.25/.75,rawFast*P.fastShared],pool=sum(origins);
 const modes=[p.rows[1],p.rows[2],fast],weights=[],caps=modes.flatMap(r=>r.caps),size=3*n;
 for(let m=0;m<3;m++)for(let i=0;i<n;i++){
   let d=p.plans[i],t=state.teams[i],a=m===2?{fare:d.fastBusFare??18,trips:d.fastBusTrips??6,buses:fastFleet(d)}:d.routes[m+1];
   weights.push(a.buses?Math.sqrt(a.buses/(24*scale*zoneShare))*Math.exp(-1.8*(a.fare/(roadCalibrated(state)?[R[1].fare,R[2].fare,18][m]:28)-1)*(roadCalibrated(state)?1.25:1)+.8*Math.log(a.trips/3)+.8*(d.service-60)/100+.35*(t.brand-50)/100+.12*(t.digital-20)/100+[.15,0,-.1][m]):0);
 }
 // Every exclusive segment and the shared pool bid simultaneously for the same seats.
 const pools=[];function add(demand,w,mode,segment){pools.push({demand,remaining:demand,w,mode,segment,served:Array(size).fill(0),outside:0})}
 for(let m=0;m<2;m++)for(let z=0;z<SEG.length;z++){let r=modes[m],w=Array(size).fill(0);r.weights[z].slice(0,n).forEach((v,i)=>w[m*n+i]=v);add(r.demand*r.shares[z],[...w,r.weights[z][n]],m,z)}
 add(rawFast*(1-P.fastShared),[...Array(2*n).fill(0),...fw,roadCalibrated(state)?roadOutside(state,2,.8):.8],2,0);add(pool,[...weights,roadCalibrated(state)?roadOutside(state,1,.85):.85],-1,0);
 const used=Array(size).fill(0);
 for(let k=0;k<size+3&&sum(pools.map(q=>q.remaining))>1e-8;k++){
   let offers=pools.map(q=>{let w=q.w.map((x,i)=>i===size||caps[i]-used[i]>1e-8?x:0),den=sum(w);return w.map(x=>q.remaining*x/den)});
   let totals=used.map((_,i)=>sum(offers.map(o=>o[i]))),factors=totals.map((v,i)=>v?cl((caps[i]-used[i])/v,0,1):0);
   pools.forEach((q,z)=>{let served=0;for(let i=0;i<size;i++){let x=offers[z][i]*factors[i];q.served[i]+=x;used[i]+=x;served+=x}let lost=offers[z][size];q.outside+=lost;q.remaining=Math.max(0,q.remaining-served-lost)});
 }
 // Any tiny residual due to numerical convergence is explicitly assigned to outside.
 pools.forEach(q=>{q.outside+=q.remaining;q.remaining=0});
 const shared=pools.at(-1),lost=shared.outside,served=[];
 for(let m=0;m<3;m++){
   const r=modes[m],own=pools.filter(q=>q.mode===m),extra=shared.served.slice(m*n,(m+1)*n),q=sum(extra),o=lost*origins[m]/pool;
   r.pass=used.slice(m*n,(m+1)*n);r.outside=sum(own.map(x=>x.outside))+o;r.demand=sum(own.map(x=>x.demand))+q+o;served.push(q);
   if(m<2){r.potential=r.demand;r.segmentTotals=SEG.map((seg,z)=>({name:seg.name,served:sum(own[z].served)+q*seg.share,outside:own[z].outside+o*seg.share}));}
 }
 p.fast=fast;p.shared={demand:pool,origins,served,outside:lost};return p;
}
// Common regional corridor allocation. A network plan uses statistical (not integer)
// fleet capacity proportional to demand, a focused plan uses all capacity in its zone.
function zoneFraction(choice,k,share){return !choice?share:choice===k+1?1:0}
function zonalPlan(d,j,k,share){return {...d,routes:d.routes.map((a,i)=>i===j?{...a,buses:a.buses*zoneFraction(a.corridor,k,share),corridor:0}:a)}}
function aggregateZones(parts,corridors,base){const total=fn=>sum(parts.map(fn));const out={...base,demand:total(r=>r.demand),outside:total(r=>r.outside),pass:parts[0].pass.map((_,i)=>total(r=>r.pass[i])),caps:parts[0].caps.map((_,i)=>total(r=>r.caps[i])),corridors:parts.map((r,i)=>({name:corridors[i].name,demand:r.demand,served:sum(r.pass),outside:r.outside}))};if(base?.segmentTotals){out.potential=total(r=>r.potential);out.segmentTotals=SEG.map((seg,z)=>({name:seg.name,served:total(r=>r.segmentTotals[z].served),outside:total(r=>r.segmentTotals[z].outside)}))}return out}
function sumShared(parts){return {demand:sum(parts.map(x=>x.demand)),outside:sum(parts.map(x=>x.outside)),origins:parts[0].origins.map((_,i)=>sum(parts.map(x=>x.origins[i]))),served:parts[0].served.map((_,i)=>sum(parts.map(x=>x.served[i])))}}
function shortTripMarket(state,allies,p){
 const base=shortTripBase(state,allies,p),active=state.regional&&(state.geoActive?.[1]||state.geoActive?.[2]||state.fastGeoActive);
 if(!active)return base;
 const enabled=state.regional&&p.plans.some(d=>fastFleet(d)>0);
 const zones=CORRIDORS[1].map((c,k)=>{let plans=p.plans.map(d=>({...zonalPlan(zonalPlan(d,1,k,c.share),2,k,c.share),fastBusBuses:fastFleet(d)*zoneFraction(d.fastBusCorridor,k,c.share),fastBusCorridor:0}));return shortTripBase(state,allies,{...p,plans},c.share,enabled)});
 for(let j of [1,2])base.rows[j]=aggregateZones(zones.map(z=>z.rows[j]),CORRIDORS[j],base.rows[j]);
 if(enabled){base.fast=aggregateZones(zones.map(z=>z.fast),CORRIDORS[5],base.fast);base.shared=sumShared(zones.map(z=>z.shared))}return base
}
function operationalPlan(t,d){if(!calibrated(t))return d;return {...d,routes:d.routes.map((a,j)=>{const km=a.corridor?routeKm(j,a):Math.max(R[j].km,...(t.regional?CORRIDORS[j].map(c=>c.km):[])),limit=Math.max(1,Math.min(5,Math.floor(10/(km/ROUTE_SPEED[j]+TURNAROUND[j]))));return {...a,trips:Math.min(a.trips,limit)};}),...(d.fastBusTrips!==undefined?{fastBusTrips:Math.min(d.fastBusTrips,Math.max(1,Math.min(8,Math.floor(10/((d.fastBusCorridor?routeKm(5,{corridor:d.fastBusCorridor}):50)/45+.25)))))}:{})};}
function periodMarkets(state,allies){let periods=state.checkpoint&&Array.isArray(state.checkpointPlans)&&state.checkpointPlans.length===state.teams.length?[{event:state.checkpointEvent,weight:.5,plans:state.checkpointPlans},{event:state.event,weight:.5,plans:state.teams.map(t=>t.d)}]:[{event:state.event,weight:1,plans:state.teams.map(t=>t.d)}];if(seasonalEnabled(state)){if(state.seasonPreview===true&&!state.checkpoint)periods=periods.map(p=>({...p,half:1}));else if(periods.length===1)periods=[{...periods[0],weight:.5,half:1},{...periods[0],weight:.5,half:2}];else periods=periods.map((p,i)=>({...p,half:i+1}));}periods=periods.map(p=>({...p,plans:p.plans.map((d,i)=>operationalPlan(state.teams[i],d))}));const geoActive=R.map((_,j)=>periods.some(p=>p.plans.some(d=>d.routes[j].corridor>0)));const fastGeoActive=periods.some(p=>p.plans.some(d=>d.fastBusCorridor>0));const marketState={...state,geoActive,fastGeoActive};return periods.map(p=>{const local={...marketState,seasonHalf:p.half};return airportTripMarket(local,shortTripMarket(local,allies,p),allies)})}
function combineMarkets(periods){return R.map((r,j)=>{let parts=periods.map(p=>({p,r:p.rows[j]})),weighted=fn=>sum(parts.map(({p,r})=>p.weight*fn(r,p)));return {name:r.name,potential:weighted(r=>r.potential),demand:weighted(r=>r.demand),caps:parts[0].r.caps.map((_,i)=>weighted(r=>r.caps[i])),pass:parts[0].r.pass.map((_,i)=>weighted(r=>r.pass[i])),avgFare:weighted(r=>r.avgFare),outside:weighted(r=>r.outside),corridors:CORRIDORS[j]&&parts.some(({r})=>r.corridors)?CORRIDORS[j].map((c,k)=>({name:c.name,demand:weighted(r=>r.corridors?.[k]?.demand||0),served:weighted(r=>r.corridors?.[k]?.served||0),outside:weighted(r=>r.corridors?.[k]?.outside||0)})):undefined,segmentTotals:SEG.map((seg,z)=>({name:seg.name,served:weighted(r=>r.segmentTotals[z].served),outside:weighted(r=>r.segmentTotals[z].outside)}))}})}
// Joint operation: actual eligible route costs fund a bounded savings pool; no extra passengers or revenue.
function jointRoute(d,j){return j===5?{buses:fastFleet(d),trips:d.fastBusTrips??6,corridor:d.fastBusCorridor}:d.routes[j];}
function jointResults(state,periods){let out=state.teams.map(()=>({fee:0,saving:0,contracts:[]}));for(let c of state.joints||[]){if(c.year!==state.year||c.status!=='executed')continue;let ids=[c.a,c.b],shares=[c.share/100,1-c.share/100],costShares=[c.costShare/100,1-c.costShare/100],fees=costShares.map(x=>c.budget*x),compliance=ids.map(i=>periods.every(p=>jointRoute(p.plans[i],c.route).buses>=c.minimum));let pool=0;if(compliance.every(Boolean)){for(let p of periods){let costs=ids.map(i=>{let t=state.teams[i],a=jointRoute(p.plans[i],c.route);if(evOn(p.plans[i],c.route))return energyFor(t,p.plans[i],c.route,a.buses,a.trips,routeKm(c.route,a),1,p.event);return a.buses*a.trips*routeKm(c.route,a)*P.days*(calibrated(t)?COST_PROFILE.litresPer100Km*COST_PROFILE.dieselYuanPerLitre/100:2.1)/10000*E[p.event][2]*(1-t.digital*(calibrated(t)?.003:.002)-(t.capabilities||[0,0,0])[0]*(calibrated(t)?.0018:.001))});pool+=p.weight*.10*sum(costs)}pool=Math.min(pool,c.budget*2.5,240)}let savings=shares.map(x=>pool*x);ids.forEach((i,k)=>{out[i].fee+=fees[k];out[i].saving+=savings[k];out[i].contracts.push({id:c.id,compliant:compliance[k],fulfilled:compliance.every(Boolean),fee:fees[k],saving:savings[k]})})}return out}
// Regional experimental asset-light businesses: independent shared demand, outsourced fulfillment.
// All monetary values in 万元, volume in orders (platform: transactions).
const BUSINESS=[{name:'定制出行撮合',demand:240000,price:0.12,cost:0.085,capacity:180,gate:3},{name:'企业通勤服务',demand:12000,price:2.4,cost:1.8,capacity:9,gate:3},{name:'数字出行平台',demand:1800000,price:0.008,cost:0.0035,capacity:1400,gate:4},{name:'旅游包车撮合',demand:60000,price:0.65,cost:0.48,capacity:24,gate:4},{name:'研学文旅服务',demand:160000,price:0.18,cost:0.13,capacity:65,gate:4}];
BUSINESS.forEach((b,i)=>{b.demand*=P['demand'+(i+6)];b.cost*=P['supplier'+i];b.capacity*=P['capacity'+i];});
// 027: agent versus principal classification is a teaching scenario, not an accounting opinion.
// Existing reference prices and supplier unit costs are retained. New processing rates are assumptions.
const BUSINESS_ECONOMICS=Object.freeze({id:'business-unit-v1',agency:Object.freeze([true,false,true,true,false]),processingRate:Object.freeze(Array.from({length:5},(_,i)=>P['processing'+i])),dedicatedDivisor:P.dedicatedDivisor,retention:P.retention});
function businessUnitEconomics(j,volume,self,gross,unitCost,energyFactor,penalty,enabled){
 const external=volume-self,legacyCost=external*unitCost+self*.22*energyFactor+penalty;
 if(!enabled)return {revenue:gross,cost:legacyCost};
 // Supplier payout is excluded from both recognized revenue and operating cost for agency orders only.
 const supplierPayout=BUSINESS_ECONOMICS.agency[j]?external*unitCost:0;
 const processingCost=gross*BUSINESS_ECONOMICS.processingRate[j];
 return {revenue:gross-supplierPayout,cost:legacyCost-supplierPayout+processingCost,gmv:gross,supplierPayout,processingCost};
}
// 416-02: optional network model. Points are annual service capacity equivalents, not people or named suppliers.
const NETWORK_PROFILE=Object.freeze({id:'network-v1',capabilityShare:.4,customerShare:.3,supplierShare:.3,customerPointCost:2,supplierPointCost:2.5,customerRetention:.85,supplierRetention:.90,repeatRate:.10,maxPoints:300,maintenancePerPoint:.35});
function networkEnabled(state){return state.networkPolicy===NETWORK_PROFILE.id&&state.regional&&state.teams.every(calibrated);}
function networkOpening(state,t,j){const prev=state.history?.findLast(h=>h.year===state.year-1)?.rows?.find(r=>r.id===t.id)?.businessDetails?.[j]?.network;return {customers:cl(prev?.closingCustomers||0,0,NETWORK_PROFILE.maxPoints),suppliers:cl(prev?.closingSuppliers||0,0,NETWORK_PROFILE.maxPoints)};}
function networkExtra(state,t,j,ability){if(!networkEnabled(state))return 0;const n=networkOpening(state,t,j);return Math.min(n.customers,n.suppliers,Math.max(0,ability)*3);}
function networkSettlement(state,t,j,volume,investment){const p=NETWORK_PROFILE,n=networkOpening(state,t,j),capabilitySpend=investment*p.capabilityShare,customerSpend=investment*p.customerShare,supplierSpend=investment-capabilitySpend-customerSpend,maintenance=(n.customers+n.suppliers)*p.maintenancePerPoint;return {profile:p.id,openingCustomers:n.customers,openingSuppliers:n.suppliers,capabilitySpend,customerSpend,supplierSpend,maintenance,closingCustomers:cl(n.customers*p.customerRetention+customerSpend/p.customerPointCost+p.repeatRate*volume/BUSINESS[j].capacity,0,p.maxPoints),closingSuppliers:cl(n.suppliers*p.supplierRetention+supplierSpend/p.supplierPointCost,0,p.maxPoints)};}
function dedicatedCapability(t,opening,spend){return t.regional&&calibrated(t)?capabilityGain(t,opening,spend,BUSINESS_ECONOMICS.dedicatedDivisor,.5+t.org/100,BUSINESS_ECONOMICS.retention):cl(opening*.95+spend/25,0,100)}
// Airport bus and customized group transport share a finite travel pool only when both are offered.
// Units: route passenger volume is in ten-thousand person-trips; a custom order represents 4 person-trips.
// Shares, occupancy and preference weights are explicit teaching assumptions, not observed airport data.
const AIRPORT_GROUP_SIZE=4;
function airportTripBase(state,p,zoneShare=1,enabledOverride){
 if(!state.regional)return p;
 const r=p.rows[3],n=state.teams.length,b=BUSINESS[0],scale=marketScale(state),rawOrders=b.demand*scale*E[p.event][3]*zoneShare*seasonFactor(state,"business",0,p.half);
 const orderToPax=AIRPORT_GROUP_SIZE/10000;
 const controls=p.plans.map(d=>d.business?.[0]||{price:100,utilization:100});
 const orderCaps=state.teams.map((t,i)=>t.gates?.[3]?(Math.min(100,Math.min(t.innovation,(t.capabilities||[0,0,0])[2])+(t.businessCapabilities?.[0]||0))+networkExtra(state,t,0,Math.min(100,Math.min(t.innovation,(t.capabilities||[0,0,0])[2])+(t.businessCapabilities?.[0]||0))))*b.capacity*controls[i].utilization/100*Math.min(1,(controls[i].price/100)**-1.8)*zoneShare:0);
 if(!(enabledOverride??(r.caps.some(x=>x>0)&&orderCaps.some(x=>x>0))))return p;
 const origins=[r.demand*.15,rawOrders*orderToPax*.20],pool=sum(origins),size=2*n;
 const caps=[...r.caps,...orderCaps.map(x=>x*orderToPax)],used=Array(size).fill(0),pools=[];
 function add(demand,w){pools.push({demand,remaining:demand,w,served:Array(size).fill(0),outside:0})}
 for(let z=0;z<SEG.length;z++){const w=r.weights[z];add(r.demand*.85*r.shares[z],[...w.slice(0,n),...Array(n).fill(0),w[n]])}
 add(rawOrders*orderToPax*.8,[...Array(n).fill(0),...orderCaps.map((c,i)=>c*Math.exp(-2*(controls[i].price/100-1))),0]);
 const busWeights=state.teams.map((t,i)=>{const a=p.plans[i].routes[3],d=p.plans[i];return a.buses?Math.sqrt(r.caps[i]/Math.max(1,25*roadMarketScale(state)*zoneShare))*Math.exp(-1.2*(a.fare/(roadCalibrated(state)?R[3].fare:160)-1)*(roadCalibrated(state)?1.15:1)+.6*Math.log(a.trips/3)+.7*(d.service-60)/100+.3*(t.brand-50)/100+(d.airportConnection||0)*.006+(t.airportCapability||0)*.004):0});
 const customWeights=state.teams.map((t,i)=>orderCaps[i]>0?Math.sqrt(orderCaps[i]*orderToPax/Math.max(1,25*scale*zoneShare))*Math.exp(-1.2*(b.price*controls[i].price/100*10000/AIRPORT_GROUP_SIZE/160-1)+.8+.7*(p.plans[i].service-60)/100+.3*(t.brand-50)/100+.3*(t.digital-20)/100):0);
 add(pool,[...busWeights,...customWeights,roadCalibrated(state)?roadOutside(state,3,.7):.7]);
 for(let k=0;k<size+3&&sum(pools.map(q=>q.remaining))>1e-8;k++){
  const offers=pools.map(q=>{const w=q.w.map((v,i)=>i===size||caps[i]-used[i]>1e-8?v:0),den=sum(w);return den?w.map(v=>q.remaining*v/den):w.map(()=>0)});
  const totals=used.map((_,i)=>sum(offers.map(o=>o[i]))),factors=totals.map((v,i)=>v?cl((caps[i]-used[i])/v,0,1):0);
  pools.forEach((q,z)=>{let served=0;for(let i=0;i<size;i++){let v=offers[z][i]*factors[i];q.served[i]+=v;used[i]+=v;served+=v}let lost=offers[z][size];q.outside+=lost;q.remaining=Math.max(0,q.remaining-served-lost)});
 }
 pools.forEach(q=>{q.outside+=q.remaining;q.remaining=0});
 const shared=pools.at(-1),served=[sum(shared.served.slice(0,n)),sum(shared.served.slice(n))],outside=shared.outside,own=pools.slice(0,SEG.length),custom=pools[SEG.length],busLost=outside*origins[0]/pool,customLost=outside*origins[1]/pool;
 r.pass=used.slice(0,n);r.outside=sum(own.map(q=>q.outside))+busLost;r.demand=sum(own.map(q=>q.demand))+served[0]+busLost;r.potential=r.demand;
 r.segmentTotals=SEG.map((seg,z)=>({name:seg.name,served:sum(own[z].served)+served[0]*seg.share,outside:own[z].outside+busLost*seg.share}));
 p.airportCustom={orders:used.slice(n).map(v=>v/orderToPax),demand:(custom.demand+served[1]+customLost)/orderToPax,outside:(custom.outside+customLost)/orderToPax};
 p.airportShared={demand:pool,origins,served,outside};return p;
}
function airportTripMarket(state,p,allies){
 if(!state.regional||!state.geoActive?.[3])return airportTripBase(state,p);
 // Evaluate enablement on the whole market before splitting; a zone without buses may
 // still be served by customized transport, instead of making demand disappear.
 const enabled=!!airportTripBase(state,{...p,rows:p.rows.map(r=>({...r}))}).airportShared;
 const zones=CORRIDORS[3].map((c,k)=>{let plans=p.plans.map(d=>zonalPlan(d,3,k,c.share));let local={...state,event:p.event,teams:state.teams.map((t,i)=>({...t,d:plans[i]}))};let rows=p.rows.slice();rows[3]=market(R[3],3,local,allies,c.share,c.share);return airportTripBase(state,{...p,plans,rows},c.share,enabled)});
 p.rows[3]=aggregateZones(zones.map(z=>z.rows[3]),CORRIDORS[3],p.rows[3]);
 if(enabled){p.airportShared=sumShared(zones.map(z=>z.airportShared));p.airportCustom={orders:state.teams.map((_,i)=>sum(zones.map(z=>z.airportCustom.orders[i]))),demand:sum(zones.map(z=>z.airportCustom.demand)),outside:sum(zones.map(z=>z.airportCustom.outside))}}return p
}
// Legacy single contract remains supported; portfolio mode signs distinct annual customer cohorts from spot sales only.
function activeCommute(t,year){return (Array.isArray(t.commuteContracts)?t.commuteContracts:(t.commuteCommitment?[t.commuteCommitment]:[])).filter(c=>c.year<=year&&year<=(c.endYear??c.year));}
function nextCommute(t,d,row,state){
 if(d.commutePortfolio===1||Array.isArray(t.commuteContracts))return undefined;
 const c=t.commuteCommitment;
 if(c&&c.year<=state.year&&state.year<(c.endYear??c.year))return {...c};
 if(!row||!(d.commuteContract>0)||!(row.volume>0)||state.year>=state.years)return undefined;
 const year=state.year+1,endYear=Math.min(state.years,state.year+(d.commuteYears??1));
 return {year,volume:row.volume*d.commuteContract/100,price:row.avgPrice,...(endYear>year?{endYear}: {})};
}
// Named tenders: fictional annual procurement, prices in 万元/单.
const CUSTOMERS=[{id:'east',name:'东泽装备集团',volume:60,budget:2.65},{id:'west',name:'西桥科技园',volume:90,budget:2.55},{id:'hub',name:'新城物流中心',volume:120,budget:2.45}];
function validBids(t,d){return d.customerBids===undefined||(Array.isArray(d.customerBids)&&d.customerBids.length===0)||(t.regional&&t.gates?.[3]&&Array.isArray(d.customerBids)&&d.customerBids.length<=CUSTOMERS.length&&new Set(d.customerBids.map(b=>b?.id)).size===d.customerBids.length&&d.customerBids.every(b=>b&&CUSTOMERS.some(c=>c.id===b.id)&&Number.isFinite(b.price)&&b.price>=1.8&&b.price<=3.12&&Number.isInteger(b.years)&&b.years>=1&&b.years<=3));}
function awardCustomers(state,business){
 const awards=state.teams.map(()=>[]);if(!business||state.year>=state.years)return awards;
 const capacity=state.teams.map((t,i)=>Math.max(0,(business[i]?.[1]?.spotVolume||0)*(1-(t.d.commuteContract||0)/100)));
 for(const c of CUSTOMERS){
 if(state.teams.some(t=>activeCommute(t,state.year).some(k=>k.id===`named-${c.id}`&&(k.endYear??k.year)>state.year)))continue;
 const candidates=state.teams.map((t,i)=>({t,i,b:t.d.customerBids?.find(b=>b.id===c.id)})).filter(x=>x.b&&x.t.gates?.[3]&&x.b.price<=c.budget&&capacity[x.i]>=c.volume).map(x=>({...x,score:60*(1-x.b.price/c.budget)+.25*x.t.d.service+.15*x.t.org})).sort((a,b)=>b.score-a.score||a.b.price-b.b.price||a.i-b.i);
 if(!candidates.length)continue;const {i,b}=candidates[0];capacity[i]-=c.volume;awards[i].push({id:`named-${c.id}`,customer:c.name,year:state.year+1,endYear:Math.min(state.years,state.year+b.years),volume:c.volume,price:b.price});
 }return awards;
}
function mergePortfolio(t,d,row,state,awards){if(!awards.length)return nextPortfolio(t,d,row,state);return [...nextPortfolio(t,{...d,commutePortfolio:1},row,state),...awards];}
function nextPortfolio(t,d,row,state){
 if(d.commutePortfolio!==1&&!Array.isArray(t.commuteContracts))return undefined;
 const retained=activeCommute(t,state.year).filter(c=>(c.endYear??c.year)>state.year).map(c=>({...c,id:c.id||`legacy-${c.year}`,customer:c.customer||`存量客户-${c.year}`}));
 if(d.commutePortfolio===1&&row?.spotVolume>0&&d.commuteContract>0&&state.year<state.years){
 const year=state.year+1,endYear=Math.min(state.years,state.year+(d.commuteYears??1));
 retained.push({id:`cohort-${state.year}`,customer:`企业客户批次-${state.year}`,year,endYear,volume:row.spotVolume*d.commuteContract/100,price:row.spotRevenue/row.spotVolume});
 }
 return retained;
}
function businessMarkets(state,periods){
 let out=state.teams.map(()=>[]);
 for(let [j,b] of BUSINESS.entries()){
  if(j>=3&&!state.teams.every(calibrated)&&!state.teams.some(t=>t.d.businessInvestment||t.businessCapabilities||t.d.business?.length===5||t.d.charterBuses||t.d.studyProduct)&&!periods.some(p=>p.plans.some(d=>d.charterBuses||d.studyProduct||d.business?.length===5)))continue;
  let detail=state.teams.map(()=>({name:b.name,volume:0,revenue:0,cost:0,capacity:0,marketDemand:0,selfVolume:0,externalVolume:0,vehicleCost:0,contractVolume:0,contractRequired:0,contractMarketShortfall:0,contractPenalty:0,spotVolume:0,spotRevenue:0,contractDetails:[]}));
  for(let p of periods){
   let demand=(j===0&&p.airportCustom?p.airportCustom.demand:b.demand*marketScale(state)*E[p.event][3]*seasonFactor(state,"business",j,p.half))*p.weight;
   let controls=p.plans.map(d=>d.business?.[j]||{price:100,utilization:100});
   let tiers=p.plans.map(d=>j===4?(d.studyProduct||0):0);
   let prices=controls.map((c,i)=>b.price*c.price/100*[1,1.4,1.8][tiers[i]]),costs=tiers.map(t=>b.cost*[1,1.35,1.75][t]);
   let caps=state.teams.map((t,i)=>{if(!t.gates?.[b.gate])return 0;let a=b.gate===4?Math.min(t.digital,t.innovation):Math.min(t.innovation,(t.capabilities||[0,0,0])[2]);let dedicated=t.businessCapabilities?.[j]||0; a=j>=3?dedicated:Math.min(100,a+dedicated);let season=j===3?(p.event===0?1.15:.85):1;return (Math.max(0,a)+networkExtra(state,t,j,a))*b.capacity*p.weight*controls[i].utilization/100*season*[1,.8,.6][tiers[i]]});
   // Contracted customers get priority from the same finite market. Market contraction is pro-rated; supply breaches incur damages.
   let contracts=state.teams.map(t=>j===1?activeCommute(t,state.year):[]);
   let commitments=contracts.map(cs=>sum(cs.map(c=>c.volume*p.weight))),scale=Math.min(1,demand/Math.max(1e-9,sum(commitments))),required=commitments.map(x=>x*scale),fulfilled=required.map((x,i)=>Math.min(x,caps[i]));
   let attainable=caps.map((c,i)=>Math.max(0,c-fulfilled[i])*Math.min(1,(controls[i].price/100)**-1.8));
   let weights=attainable.map((c,i)=>c*Math.exp(-2*(controls[i].price/100-1))*[1,1.1,1.2][tiers[i]]);
   // Reserve only fulfilled demand; customers whose supplier failed can buy on the spot market.
   let sold=j===0&&p.airportCustom?p.airportCustom.orders.map(v=>v*p.weight):allocate(Math.max(0,demand-sum(fulfilled)),weights,attainable);
   for(let [i,r] of detail.entries()){
    let v=sold[i]+fulfilled[i],penalty=0,contractRevenue=0;
    for(const c of contracts[i]){let requested=c.volume*p.weight,req=requested*scale,done=required[i]>0?req*fulfilled[i]/required[i]:0,fee=(req-done)*c.price*.10;penalty+=fee;contractRevenue+=done*c.price;let id=c.id||`legacy-${c.year}`,entry=r.contractDetails.find(x=>x.id===id);if(!entry){entry={id,customer:c.customer||`存量客户-${c.year}`,year:c.year,endYear:c.endYear??c.year,price:c.price,volume:c.volume,required:0,fulfilled:0,marketShortfall:0,revenue:0,penalty:0};r.contractDetails.push(entry)}entry.required+=req;entry.fulfilled+=done;entry.marketShortfall+=requested-req;entry.revenue+=done*c.price;entry.penalty+=fee;}
    let self=j===3?Math.min(v,charterFleet(p.plans[i])*180*p.weight):0;
    const enabled=calibrated(state.teams[i]);
    let vc=j===3?charterFleet(p.plans[i])*p.weight*((enabled?P.annualWages+P.annualSocial:9)*(1-state.teams[i].org*(enabled?.0025:.0015))+5):0;
    r.volume+=v;r.capacity+=caps[i];r.marketDemand+=demand;r.selfVolume+=self;r.externalVolume+=j===3?v-self:0;r.vehicleCost+=vc;
    r.contractVolume+=fulfilled[i];r.contractRequired+=required[i];r.contractMarketShortfall+=commitments[i]-required[i];r.contractPenalty+=penalty;r.spotVolume+=sold[i];r.spotRevenue+=sold[i]*prices[i];
    const u=businessUnitEconomics(j,v,self,sold[i]*prices[i]+contractRevenue,costs[i],E[p.event][2],penalty,enabled);
    r.revenue+=u.revenue;r.cost+=u.cost;
    if(enabled){r.spotGMV=(r.spotGMV||0)+sold[i]*prices[i];r.spotRevenue-=u.supplierPayout;r.gmv=(r.gmv||0)+u.gmv;r.supplierPayout=(r.supplierPayout||0)+u.supplierPayout;r.processingCost=(r.processingCost||0)+u.processingCost;}
   }
  }
  detail.forEach((r,i)=>{let investment=businessInvestment(state.teams[i].d)[j],network=networkEnabled(state)?networkSettlement(state,state.teams[i],j,r.volume,investment):null;if(network)r.cost+=network.maintenance;let contribution=r.revenue-r.cost-r.vehicleCost;out[i].push({...r,...(network?{network}:{}),avgPrice:r.volume?(r.gmv??r.revenue)/r.volume:0,investment,contribution,netContribution:contribution-investment,...(calibrated(state.teams[i])?{recognizedMargin:r.revenue?contribution/r.revenue:null,transactionMargin:r.gmv?contribution/r.gmv:null}: {})})});
 }
 return out;
}

// 便民快巴：独立短途市场，低价高频，自有/租入运力统一分配；数值为教学假设。
function fastBusMarket(state,periods){
 const rows=state.teams.map(()=>({name:'便民快巴',pass:0,capacity:0,revenue:0,fuelCost:0,dieselLitres:0,gasolineLitres:0,electricityKwh:0,dieselCost:0,gasolineCost:0,electricityCost:0,allocatedFleetCost:0,contribution:0,marketDemand:0,load:0}));
 let demandTotal=0,outsideTotal=0;
 if(!state.regional||!periods.some(p=>p.plans.some(d=>fastFleet(d)>0)))return {rows,demand:0,outside:0};
 for(const p of periods){if(!p.fast)continue;const demand=p.fast.demand*p.weight,caps=p.fast.caps.map(x=>x*p.weight),sold=p.fast.pass.map(x=>x*p.weight);demandTotal+=demand;outsideTotal+=p.fast.outside*p.weight;
 rows.forEach((r,i)=>{let d=p.plans[i],t=state.teams[i],n=fastFleet(d),energy=fastBusEnergyBreakdown(t,d,n,d.fastBusTrips??6,routeKm(5,{corridor:d.fastBusCorridor}),p.weight,p.event);r.pass+=sold[i];r.capacity+=caps[i];r.revenue+=sold[i]*(d.fastBusFare??18);r.fuelCost+=energy.totalCost;r.dieselLitres+=energy.dieselLitres;r.gasolineLitres+=energy.gasolineLitres;r.electricityKwh+=energy.electricityKwh;r.dieselCost+=energy.dieselCost;r.gasolineCost+=energy.gasolineCost;r.electricityCost+=energy.electricityCost;r.allocatedFleetCost+=p.weight*n*(9*(1-t.org*(calibrated(t)?.0025:.0015))+5);r.marketDemand+=demand;});
 } rows.forEach(r=>{r.contribution=r.revenue-r.fuelCost-r.allocatedFleetCost;r.load=r.capacity?r.pass/r.capacity*100:0});return {rows,demand:demandTotal,outside:outsideTotal,corridors:periods.some(p=>p.fast?.corridors)?CORRIDORS[5].map((c,k)=>({name:c.name,demand:sum(periods.map(p=>p.weight*(p.fast?.corridors?.[k]?.demand||0))),served:sum(periods.map(p=>p.weight*(p.fast?.corridors?.[k]?.served||0))),outside:sum(periods.map(p=>p.weight*(p.fast?.corridors?.[k]?.outside||0)))})):undefined};
}
// RC4.1.5 teaching assumptions, not observed industry averages. Amounts in 万元.
const COST_PROFILE=Object.freeze({id:'road-cost-v1',days:P.days,litresPer100Km:P.litresPer100Km,dieselYuanPerLitre:P.dieselYuanPerLitre,annualWages:P.annualWages,annualSocial:P.annualSocial,idleLaborRatio:P.idleLaborRatio,insurance:P.insurance,inspection:P.inspection,baseMaintenance:P.baseMaintenance,repairPerKm:P.repairPerKm,tyrePerKm:P.tyrePerKm,tollPerKm:Object.freeze(Array.from({length:6},(_,i)=>P['toll'+i])),managementBase:P.managementBase,managementPerVehicle:P.managementPerVehicle});
function routeCost(t,j,buses,trips,km,weight=1,profile=COST_PROFILE){
 const vehicleKm=buses*trips*km*profile.days*weight;
 const labor=buses*weight*(profile.annualWages+profile.annualSocial)*(1-t.org*.0025);
 const insurance=buses*weight*profile.insurance,inspection=buses*weight*profile.inspection,baseMaintenance=buses*weight*profile.baseMaintenance;
 const repair=vehicleKm*profile.repairPerKm/10000,tyres=vehicleKm*profile.tyrePerKm/10000,tolls=vehicleKm*profile.tollPerKm[j]/10000;
 return {vehicleKm,labor,insurance,inspection,baseMaintenance,repair,tyres,tolls,total:labor+insurance+inspection+baseMaintenance+repair+tyres+tolls};
}
function annualCost(t,periods,i,activeFleet,idleFleet,operatingFleet,profile=COST_PROFILE){
 const classes=Array.from({length:6},()=>({vehicleKm:0,labor:0,insurance:0,inspection:0,baseMaintenance:0,repair:0,tyres:0,tolls:0,total:0}));
 let charter=0;
 for(const p of periods){const d=p.plans[i];charter+=p.weight*charterFleet(d);for(let j=0;j<6;j++){const a=j===5?{buses:fastFleet(d),trips:d.fastBusTrips??6,corridor:d.fastBusCorridor}:d.routes[j];const c=routeCost(t,j,a.buses,a.trips,routeKm(j,a),p.weight,profile);if(evOn(d,j)){const delta=evOn(d,j)*a.trips*routeKm(j,a)*profile.days*p.weight*(EV_PROFILE.repairPerKm-profile.repairPerKm)/10000;c.repair+=delta;c.total+=delta;}for(const k of Object.keys(c))classes[j][k]+=c[k];}}
 const total=k=>sum(classes.map(c=>c[k]));
 const idleLabor=idleFleet*profile.idleLaborRatio*(profile.annualWages+profile.annualSocial)*(1-t.org*.0025),charterLabor=charter*(profile.annualWages+profile.annualSocial)*(1-t.org*.0025);
 // Charter mileage not yet available; retain legacy 5万元 annual fleet cost for this business.
 const labor=total('labor')+idleLabor+charterLabor,insurance=total('insurance')+idleFleet*profile.insurance,inspection=total('inspection')+idleFleet*profile.inspection,baseMaintenance=total('baseMaintenance')+idleFleet*profile.baseMaintenance,repair=total('repair'),tyres=total('tyres'),tolls=total('tolls'),charterMaintenance=charter*5,management=profile.managementBase+operatingFleet*profile.managementPerVehicle;
 return {profile:profile.id,classes,vehicleKm:total('vehicleKm'),labor,idleLabor,charterLabor,insurance,inspection,baseMaintenance,repair,tyres,tolls,charterMaintenance,management,maintenance:insurance+inspection+baseMaintenance+repair+tyres+tolls+charterMaintenance};
}
function calc(state){let e=E[state.event],ts=state.teams;if(!ts.every((t,i)=>validate({...t,routeFirstPlan:state.checkpoint?state.checkpointPlans?.[i]:undefined})))throw Error('存在无效经营决策');let allies=ts.map((t,i)=>{let p=t.d.partner;return p>=0&&p<8&&p!==i&&ts[p].d.partner===i&&t.d.allianceBudget>0&&ts[p].d.allianceBudget>0});allies=allies.map((v,i)=>v&&!(state.joints||[]).some(c=>c.year===state.year&&c.status==='executed'&&[c.a,c.b].some(x=>x===i||x===ts[i].d.partner)));let periods=periodMarkets(state,allies);if(!ts.every((t,i)=>validate({...t,routeFirstPlan:periods.length===2?periods[0].plans[i]:undefined})))throw Error('跨期经营预算不足');let routeRows=combineMarkets(periods),joint=jointResults(state,periods),business=state.regional?businessMarkets(state,periods):null,fast=fastBusMarket(state,periods),awards=awardCustomers(state,business),commercial= commercialMarket(state,periods);let rows=ts.map((t,i)=>{let d=t.d,fees=routeEconomics(t,periods.map(p=>({d:p.plans[i],weight:p.weight}))),fleet=t.fleet+d.buy,operatingFleet=availableFleet(t)+d.buy,leaseIncome=t.leaseJournal?.income||0,leaseExpense=t.leaseJournal?.expense||0,capex=purchaseCost(d),ledger=calibrated(t)?annualFleetLots(t,d.buy,state.year,ASSET_PROFILE,evBuy(d)):null,retirement=ledger?retireFleetLots(ledger.lots,state.year):null,dep=ledger?ledger.dep:Math.min(t.asset+capex,(t.asset+capex)*.12),debt=t.debt+d.loan-d.repay,interest=(t.debt+debt)/2*P.interestRate,pass=sum(routeRows.map(r=>r.pass[i]))+fast.rows[i].pass,fareRevenueFor=j=>sum(periods.map(p=>p.weight*p.rows[j].pass[i]*p.plans[i].routes[j].fare)),fuelFor=j=>sum(periods.map(p=>{let a=p.plans[i].routes[j];return energyFor(t,p.plans[i],j,a.buses,a.trips,routeKm(j,a),p.weight,p.event)})),fareRev=sum(R.map((_,j)=>fareRevenueFor(j)))+fast.rows[i].revenue,newRev=business?sum(business[i].map(b=>b.revenue)):commercial?commercial.revenue[i]:(t.innovation*16+(t.capabilities||[0,0,0])[2]*8)*sum(periods.map(p=>p.weight*E[p.event][3])),rev=fareRev+newRev+leaseIncome,fuel=sum(R.map((_,j)=>fuelFor(j)))+fast.rows[i].fuelCost,airportCoordination=sum(periods.map(p=>p.weight*airportCost(p.plans[i]))),activeFleet=sum(periods.map(p=>p.weight*(sum(p.plans[i].routes.map(r=>r.buses))+dedicatedFleet(p.plans[i])))),idleFleet=Math.max(0,operatingFleet-activeFleet),costDetail=calibrated(t)?annualCost(t,periods,i,activeFleet,idleFleet,operatingFleet):null,labor=costDetail?costDetail.labor:(activeFleet+.7*idleFleet)*9*(1-t.org*(calibrated(t)?.0025:.0015)),maint=costDetail?costDetail.maintenance:(activeFleet+.5*idleFleet)*5,alliance=allies[i]&&!joint[i].contracts.length&&!joint[ts[i].d.partner]?.contracts.length?Math.min(240,(fuel+maint)*.12,Math.min(d.allianceBudget,ts[d.partner].d.allianceBudget)*1.8):0,opex=fees.entry+fees.station+joint[i].fee-joint[i].saving+leaseExpense+fuel+labor+maint+airportCoordination+(d.airportInvestment??0)+d.marketing+serviceCost(t,d)+d.training+d.ai+d.newbiz+d.allianceBudget+sum(d.projects)+sum(businessInvestment(d))+(business?sum(business[i].map(b=>b.cost)):newRev*.68)+(costDetail?costDetail.management:180)-alliance,disposalGain=(t.tradeJournal?.gain||0)+(retirement?.gain||0),pretax=rev-opex-dep-interest+disposalGain,tax=Math.max(0,pretax)*P.taxRate,profit=pretax-tax,cash=t.cash+joint[i].fee+profit+dep-disposalGain-leaseIncome+leaseExpense-capex+d.loan-d.repay+(retirement?.proceeds||0),asset=t.asset+capex-dep-(retirement?.book||0),org=cl(t.org*.97+d.training/35+d.delegation*.07,0,100),digital=capabilityGain(t,t.digital,d.ai,50,.5+org/100,.96),innovation=capabilityGain(t,t.innovation,d.newbiz,55,.5+org/100,.94),capabilities=(t.capabilities||[0,0,0]).map((x,j)=>cl(x*.95+d.projects[j]/25*(.5+org/100)*(.5+d.pilot/200),0,100)),brand=cl(t.brand*.98+d.service*.04+d.marketing/160+(t.capabilities||[0,0,0])[1]*.025,0,100),equity=cash+asset-debt,routeDetails=R.map((r,j)=>{let a=d.routes[j],p=routeRows[j].pass[i],capacity=routeRows[j].caps[i],revenue=fareRevenueFor(j),fuelCost=fuelFor(j),energy=annualRoadEnergyBreakdown(t,periods,i,j),allocatedFleetCost=(costDetail?costDetail.classes[j].total:sum(periods.map(q=>q.weight*q.plans[i].routes[j].buses))*(9*(1-t.org*(calibrated(t)?.0025:.0015))+5))+(j===3?airportCoordination:0)+fees.classes[j].entry+fees.classes[j].station;return {name:r.name,...(calibrated(t)?{plannedTrips:a.trips,effectiveTrips:sum(periods.map(q=>q.weight*q.plans[i].routes[j].trips))}:{}),entryFee:fees.classes[j].entry,stationFee:fees.classes[j].station,vehicleKm:sum(periods.map(q=>{let a=q.plans[i].routes[j];return q.weight*a.buses*a.trips*routeKm(j,a)*P.days})),pass:p,capacity,revenue,fuelCost,...energy,allocatedFleetCost,contribution:revenue-fuelCost-allocatedFleetCost,load:capacity?p/capacity*100:0,breakeven:(fuelCost+allocatedFleetCost)/Math.max(.01,p?revenue/p:sum(periods.map(q=>q.weight*q.plans[i].routes[j].fare)))}}),capital=calibrated(t)?capitalDetail(t,asset,fleet-(retirement?.qty||0),opex,rev,ASSET_PROFILE,retirement?.lots):null,roic=(rev-opex-dep-Math.max(0,rev-opex-dep)*P.taxRate)/(capital?capital.financial:Math.max(1,(t.asset+asset)/2+Math.max(0,opex)*.25))*100;return{id:i,name:t.name,routePermits:fees.permits,routeNewPermits:fees.added,routeEntryFee:fees.entry,routeStationFee:fees.station,pass,rev,fareRev,newRev,businessDetails:business?business[i]:[],airportCoordination,airportInvestment:d.airportInvestment??0,airportCapability:t.regional?cl((t.airportCapability||0)*.95+(d.airportInvestment??0)/25,0,100):undefined,fastBus:fast.demand?{...fast.rows[i],entryFee:fees.classes[5].entry,stationFee:fees.classes[5].station,allocatedFleetCost:costDetail?costDetail.classes[5].total:fast.rows[i].allocatedFleetCost,contribution:fast.rows[i].revenue-fast.rows[i].fuelCost-(costDetail?costDetail.classes[5].total:fast.rows[i].allocatedFleetCost)-fees.classes[5].entry-fees.classes[5].station}:undefined,charterFleet:sum(periods.map(p=>p.weight*charterFleet(p.plans[i]))),commuteCommitment:awards[i].length?undefined:nextCommute(t,d,business?.[i]?.[1],state),commuteContracts:mergePortfolio(t,d,business?.[i]?.[1],state,awards[i]),businessCapabilities:t.regional&&(d.businessInvestment||t.businessCapabilities)?businessInvestment(d).map((x,j)=>dedicatedCapability(t,t.businessCapabilities?.[j]||0,networkEnabled(state)?x*NETWORK_PROFILE.capabilityShare:x)):undefined,opex,profit,cash,asset,debt,equity,fleet:fleet-(retirement?.qty||0),...(ledger?{fleetLots:retirement.lots,retirement:{qty:retirement.qty,book:retirement.book,proceeds:retirement.proceeds,gain:retirement.gain}}:{}),activeFleet,idleFleet,labor,maint,...(costDetail?{costDetail:{...costDetail,fuel}}:{}),org,digital,innovation,capabilities,brand,cum:t.cum+profit,capex,dep,interest,pretax,tax,disposalGain,tradeCash:t.tradeJournal?.cash||0,tradeAsset:t.tradeJournal?.asset||0,leaseIncome,leaseExpense,operatingFleet,capitalInjection:t.capitalJournal?.injection||0,debtConversion:t.capitalJournal?.conversion||0,originalOwnership:t.originalOwnership??1,rescueCount:t.rescueCount||0,openingCash:t.cash-(t.capitalJournal?.injection||0)+joint[i].fee-(t.tradeJournal?.cash||0)-leaseIncome+leaseExpense,openingAsset:t.asset-(t.tradeJournal?.asset||0),openingDebt:t.debt+(t.capitalJournal?.conversion||0),operatingCF:profit+dep-disposalGain,investingCF:-capex+(t.tradeJournal?.cash||0)+(retirement?.proceeds||0),financingCF:d.loan-d.repay+(t.capitalJournal?.injection||0),loan:d.loan,repay:d.repay,alliance,jointFee:joint[i].fee,jointSaving:joint[i].saving,jointContracts:joint[i].contracts,allianceNet:alliance-d.allianceBudget+joint[i].saving-joint[i].fee,routeDetails,roic,...(calibrated(t)?{capitalDetail:capital,economicCapital:capital.economic,economicROIC:(rev-opex-dep-Math.max(0,rev-opex-dep)*P.taxRate)/capital.economic*100}:{}),...(commercial?{commercialMarket:{demand:commercial.demand,revenue:commercial.revenue[i]}}:{}),investedCapitalProxy:capital?capital.financial:Math.max(1,(t.asset+asset)/2+Math.max(0,opex)*.25),market:pass/Math.max(1,sum(routeRows.map(r=>r.demand))+fast.demand)*100}});for(let r of rows){if(r.fastBus){const b=r.fastBus,i=r.id,t=ts[i],cost=b.fuelCost+b.allocatedFleetCost+b.entryFee+b.stationFee,periodFare=sum(periods.map(p=>p.weight*(p.plans[i].fastBusFare??18)));Object.assign(b,{plannedTrips:t.d.fastBusTrips??6,effectiveTrips:sum(periods.map(p=>p.weight*(p.plans[i].fastBusTrips??6))),vehicleKm:sum(periods.map(p=>{const d=p.plans[i];return p.weight*fastFleet(d)*(d.fastBusTrips??6)*routeKm(5,{corridor:d.fastBusCorridor})*P.days})),allocatedBuses:sum(periods.map(p=>p.weight*fastFleet(p.plans[i]))),directCost:cost,averageFare:b.pass?b.revenue/b.pass:null,breakeven:cost/Math.max(.01,b.pass?b.revenue/b.pass:periodFare),breakevenLoad:b.capacity?cost/Math.max(.01,b.pass?b.revenue/b.pass:periodFare)/b.capacity*100:null});}let margin=r.rev?r.profit/r.rev:0,liquidity=(r.cash-r.debt)/Math.max(1,r.opex),growth=r.cum/(Math.max(1,state.year)*2000);r.scoreParts={profit:cl(50+35*Math.tanh(growth),0,100),efficiency:cl(50+40*Math.tanh(r.roic/25),0,100),cash:cl(50+40*Math.tanh(liquidity),0,100),market:cl(100*r.market/25,0,100),org:r.org,innovation:(r.digital+r.innovation+sum(r.capabilities)/3)/3};if(calibrated(ts[r.id])){
 const initialCapital=(ts[r.id].regional?240:100)*P.dieselPrice;
 r.scoreParts.profit=softScore(r.cum/(Math.max(1,state.year)*initialCapital),.12,35);
 r.scoreParts.efficiency=softScore(r.economicROIC,25,40);
 r.scoreParts.cash=softScore(liquidity,1,40);
 // Innovation evaluation includes actual business contribution, not just capability stock.
 const contribution=r.businessDetails.length?sum(r.businessDetails.map(b=>b.contribution)):r.newRev*.32;
 r.scoreParts.innovation=.5*r.scoreParts.innovation+.5*softScore(contribution/Math.max(1,r.economicCapital),.04,45);
 }r.score=.25*r.scoreParts.profit+.20*r.scoreParts.efficiency+.20*r.scoreParts.cash+.15*r.scoreParts.market+.10*r.scoreParts.org+.10*r.scoreParts.innovation;if(r.cash<0)r.score=Math.max(0,r.score-20);if(r.equity<=0)r.score=Math.max(0,r.score-15);r.score=Math.max(0,r.score-Math.min(30,10*r.rescueCount)-20*(1-r.originalOwnership));r.originalEquity=r.equity*r.originalOwnership;if(calibrated(ts[r.id])){r.diagnostics=operatingDiagnostics(r);if(ts[r.id].regional){
 r.growthDiagnostics=growthDiagnostics(r,state);
 const airport=r.routeDetails[3],airportInvestment=r.airportInvestment||0;
 // These seven rows are analytical slices, not additional postings. Airport and fast-bus are in fareRev.
 r.businessEconomics=[...r.businessDetails.map(b=>({name:b.name,gmv:b.gmv??b.revenue,revenue:b.revenue,supplierPayout:b.supplierPayout??0,directCost:b.cost+b.vehicleCost,contribution:b.contribution,investment:b.investment,netContribution:b.netContribution})),{name:'机场接驳',gmv:airport.revenue,revenue:airport.revenue,supplierPayout:0,directCost:airport.fuelCost+airport.allocatedFleetCost,contribution:airport.contribution,investment:airportInvestment,netContribution:airport.contribution-airportInvestment},{name:'便民快巴',gmv:r.fastBus?.revenue||0,revenue:r.fastBus?.revenue||0,supplierPayout:0,directCost:r.fastBus?(r.fastBus.fuelCost+r.fastBus.allocatedFleetCost+r.fastBus.entryFee+r.fastBus.stationFee):0,contribution:r.fastBus?.contribution||0,investment:0,netContribution:r.fastBus?.contribution||0}];
 }}}if(seasonalEnabled(state)&&!state.seasonPreview){for(const r of rows){r.seasonalDiagnostics={profile:SEASON_PROFILE.id,periods:periods.map(p=>{const i=r.id,d=p.plans[i],routes=p.rows.map((m,j)=>({name:R[j].name,demand:m.demand*p.weight,pass:m.pass[i]*p.weight,capacity:m.caps[i]*p.weight,revenue:m.pass[i]*p.weight*d.routes[j].fare,buses:d.routes[j].buses,trips:d.routes[j].trips}));if(p.fast){routes.push({name:'便民快巴',demand:p.fast.demand*p.weight,pass:p.fast.pass[i]*p.weight,capacity:p.fast.caps[i]*p.weight,revenue:p.fast.pass[i]*p.weight*(d.fastBusFare??18),buses:fastFleet(d),trips:d.fastBusTrips??6});}return {half:p.half,event:E[p.event][0],routes,pass:sum(routes.map(x=>x.pass)),capacity:sum(routes.map(x=>x.capacity)),fareRevenue:sum(routes.map(x=>x.revenue))};})};}}
for(const r of rows){const t=ts[r.id],d=t.d;if(electricCount(t)||evBuy(d)){const routes=Array.from({length:6},(_,j)=>{let evKm=0,evCost=0,buses=0;for(const p of periods){const a=j===5?{trips:p.plans[r.id].fastBusTrips??6,corridor:p.plans[r.id].fastBusCorridor}:p.plans[r.id].routes[j],n=evOn(p.plans[r.id],j),k=n*a.trips*routeKm(j,a)*P.days*p.weight;evKm+=k;buses+=n*p.weight;evCost+=k*EV_PROFILE.kwhPerKm*EV_PROFILE.electricity/10000*(1-t.digital*.003-(t.capabilities||[0,0,0])[0]*.0018);}return {name:roadNames[j],buses,vehicleKm:evKm,electricityCost:evCost};});const electricityCost=sum(routes.map(x=>x.electricityCost)),dieselCost=sum(r.routeDetails.map(x=>x.dieselCost||0))+(r.fastBus?.dieselCost||0),gasolineCost=sum(r.routeDetails.map(x=>x.gasolineCost||0))+(r.fastBus?.gasolineCost||0);r.electricFleet={opening:electricCount(t),purchased:evBuy(d),closing:electricCount(r),retired:electricCount(t)+evBuy(d)-electricCount(r),capex:evBuy(d)*(EV_PROFILE.price+EV_PROFILE.charger),electricityCost,dieselCost,gasolineCost,combustionFuelCost:dieselCost+gasolineCost,routes};}if(t.crisisPolicy==='protection-v1')r.crisis={opening:crisisStatus(t),closing:crisisStatus(r),policy:t.crisisPolicy,protected:protectedTeam(t)};}
return {year:state.year,decisions:ts.map(t=>({strategy:t.d.strategy,partner:t.d.partner,allianceBudget:t.d.allianceBudget,projects:t.d.projects,pilot:t.d.pilot})),event:E[state.event][0],periods:periods.map(p=>({event:E[p.event][0],weight:p.weight,...(p.half?{half:p.half}:{})})),routes:routeRows,shortTripMarket:periods.some(p=>p.shared)?{name:"共享短途市场",demand:sum(periods.map(p=>p.weight*(p.shared?.demand||0))),origins:[0,1,2].map(i=>sum(periods.map(p=>p.weight*(p.shared?.origins[i]||0)))),served:[0,1,2].map(i=>sum(periods.map(p=>p.weight*(p.shared?.served[i]||0)))),outside:sum(periods.map(p=>p.weight*(p.shared?.outside||0)))}:undefined,airportSharedMarket:periods.some(p=>p.airportShared)?{name:"机场共享出行市场",groupSize:AIRPORT_GROUP_SIZE,demand:sum(periods.map(p=>p.weight*(p.airportShared?.demand||0))),origins:[0,1].map(i=>sum(periods.map(p=>p.weight*(p.airportShared?.origins[i]||0)))),served:[0,1].map(i=>sum(periods.map(p=>p.weight*(p.airportShared?.served[i]||0)))),outside:sum(periods.map(p=>p.weight*(p.airportShared?.outside||0)))}:undefined,fastBusMarket:fast.demand?{name:"便民快巴",demand:fast.demand,outside:fast.outside,served:sum(fast.rows.map(r=>r.pass)),corridors:fast.corridors}:undefined,rows}}

function milestones(row){const capacity=sum(row.routeDetails.map(r=>r.capacity))+(row.fastBus?.capacity||0);return [{name:'经营突围',ok:row.profit>0,detail:'本年净利润为正'},{name:'现金防线',ok:row.cash>=row.opex*.25,detail:'期末资金覆盖至少3个月年度运营费用'},{name:'运力精益',ok:capacity>0&&row.pass/capacity>=.65,detail:'整体客座率达到65%'},{name:'数字化进化',ok:row.digital>=40,detail:'数字化能力达到40分'},{name:'第二曲线',ok:row.rev>0&&row.newRev/row.rev>=.1,detail:'新业务收入占比达到10%'},{name:'合作共赢',ok:row.allianceNet>0,detail:'联盟节约超过本方投入'}]}
module.exports={crisisStatus,protectedTeam,protectionPlan,routeBudget,routeEconomics,routeKm,CORRIDORS,regionalStart,regionalScale,R,E,init,decision,validate,calc,applyGates,unlocks,milestones,serviceCost,availableFleet};

// Deterministic rule-based opponents. Only own state, public year/event and own first-half feedback.
const BOT_STYLES=['均衡发展','成本领先','服务差异','规模扩张','创新转型'];
function fixedBotPlan(t,s,styleIndex=t.id%5){
 const k=styleIndex, style=BOT_STYLES[k], d=s.checkpoint?structuredClone(s.checkpointPlans[t.id]):decision();
 const rates=calibrated(t)?[.98,.99,1.02,.94,.98]:[.88,.72,1.02,.82,.91], services=calibrated(t)?[60,48,78,62,65]:[60,40,78,62,65], weights=[[18,26,30,15,11],[8,25,43,14,10],[10,25,15,30,20],[15,30,30,15,10],[12,24,24,20,20]];
 if(!s.checkpoint){Object.assign(d,{strategy:style,service:services[k],marketing:[110,65,180,140,110][k],training:80,ai:k===4?300:90,newbiz:k===4?300:60,delegation:65,projects:k===4?[100,60,80]:[0,0,0],buy:k===3&&t.cash>4200&&s.year<=4?8:0,loan:0,repay:0,partner:-1,allianceBudget:0});if(t.cash<1200){d.buy=0;d.marketing=30;d.service=30;d.training=20;d.ai=0;d.newbiz=0;d.projects=[0,0,0]}}
 if(t.regional&&!s.checkpoint&&t.cash>0){let reserve=Math.max(1500,t.fleet*(calibrated(t)?23:12)), budget=Math.max(0,t.cash-reserve), expansion=(calibrated(t)?[.12,.10,.14,.22,.14]:[.12,.09,.16,.35,.22])[k];d.buy=Math.min(t.limits.buy,Math.floor(t.fleet*expansion),Math.floor(budget/P.dieselPrice));if(k===3&&t.cash>reserve&&t.debt<t.limits.debt){d.loan=Math.min(t.limits.loan,Math.max(0,t.limits.debt-t.debt),Math.floor(t.asset*(calibrated(t)?.06:.12)));d.buy=Math.min(t.limits.buy,Math.floor(t.fleet*(calibrated(t)?.18:.4)),Math.floor((budget+d.loan)/P.dieselPrice))}}
 let gates=t.gates||R.map(()=>true), active=R.map((_,i)=>i).filter(i=>gates[i]), w=weights[k].map((v,i)=>v*(s.event===1&&i===0?.55:s.event===3&&i===4?1.5:1));
 if(s.checkpoint){const prev=s.checkpointFeedback?.teams.find(r=>r.id===t.id);w=w.map((v,i)=>v*(prev?.routes[i].load<45?.65:1));}
 let total=Math.max(0,availableFleet(t)+d.buy-dedicatedFleet(d)),left=total,den=sum(active.map(i=>w[i]));d.routes=R.map((r,i)=>{let buses=!gates[i]?0:i===active.at(-1)?left:Math.floor(total*w[i]/den);left-=buses;return {buses,fare:r.fare*rates[k]*(s.event===4?.95:1),trips:Math.min(t.gates?r.maxTrips:5,calibrated(t)?(k===2||[1,2,3].includes(i)?3:2):(k===2?3:2))}});
 if(!s.checkpoint&&calibrated(t)&&k===1){d.ai=180;d.training=120;d.projects[0]=120;}
 if(!s.checkpoint&&t.gates)applyGates({...t,d},s.year,s.years);
 if(!validate({...t,d})&&!s.checkpoint){for(let x of ['buy','loan','repay','marketing','training','ai','newbiz','allianceBudget','service'])d[x]=0;d.projects=[0,0,0];d.routes.forEach(r=>r.buses=0)}
 if(!validate({...t,d})&&s.checkpoint)d.routes.forEach(r=>r.buses=0);
 if(!validate({...t,d}))throw Error('虚拟企业无法生成有效方案');return d;
}
// Feedback adaptation is opt-in via regional mode. No rival decisions are consumed.
function legacyBotPlan(t,s,styleIndex=t.id%5){
 const base=fixedBotPlan(t,s,styleIndex);
 if(!t.regional&&!calibrated(t))return base;
 const annual=(s.history||[]).findLast(h=>h.year===s.year-1)?.rows?.find(r=>r.id===t.id);
 const half=s.checkpoint?s.checkpointFeedback?.teams?.find(r=>r.id===t.id):null;
 const feedback=(half?.routes||annual?.routeDetails)?.slice(0,R.length);
 if(!feedback||feedback.length!==R.length)return base;
 const d=structuredClone(base),gates=t.gates||R.map(()=>true);
 // Capital and annual commitments may only change in the first period.
 if(!s.checkpoint&&annual){
   const reserve=Math.max(1500,Number(annual.opex||0)*.20);
   const weak=annual.profit<0||t.cash<reserve||t.debt>Math.max(1,t.asset)*.85;
   if(calibrated(t)&&d.buy>0){const utilization=(sum(annual.routeDetails.map(x=>x.pass))+(annual.fastBus?.pass||0))/Math.max(1,sum(annual.routeDetails.map(x=>x.capacity))+(annual.fastBus?.capacity||0));if(utilization<.65){d.buy=Math.floor(d.buy*.5);d.loan=Math.floor(d.loan*.5);}}
   if(weak){
     d.buy=0;d.loan=0;d.marketing*=.65;d.training*=.75;d.ai*=.75;d.newbiz*=.65;d.projects=d.projects.map(x=>x*.65);
     if(t.cash<reserve)d.service=Math.min(d.service,60);
   }
   if(t.debt>t.asset*.55&&t.cash>reserve+1000){d.repay=Math.min(t.debt,Math.floor((t.cash-reserve)*.15));}
 }
 const total=Math.max(0,availableFleet(t)+d.buy-dedicatedFleet(d));
 // Bounded weights blend the original strategy with own observed contribution margin and utilization.
 const weights=d.routes.map((r,i)=>{
   const a=feedback[i]; if(!gates[i])return 0;
   if(!a||!(a.capacity>0)||!Number.isFinite(a.load)||!Number.isFinite(a.contribution))return Math.max(1,r.buses);
   const margin=a.contribution/Math.max(1,a.revenue||0);
   const factor=cl(1+.65*cl(margin,-1,1)+.6*(cl(a.load,0,100)-60)/100,.35,1.75);
   if(a.load<45&&margin<0)r.trips=Math.max(1,r.trips-1);
   else if(a.load>85&&margin>.1)r.trips=Math.min(t.gates?R[i].maxTrips:5,r.trips+1);
   // Lower fares cautiously only on viable but underfilled routes; don't chase loss-making volume.
   const priceFactor=a.load<50&&margin>0?.95:a.load>85&&margin>0?1.04:margin<0?1.03:1;
   r.fare=cl(r.fare*priceFactor,R[i].fare*.5,R[i].fare*1.8);
   return Math.max(1,r.buses)*factor;
 });
 let remaining=total,den=sum(weights),active=weights.map((w,i)=>i).filter(i=>weights[i]>0);
 d.routes.forEach((r,i)=>{r.buses=weights[i]===0?0:i===active.at(-1)?remaining:Math.floor(total*weights[i]/Math.max(1e-9,den));remaining-=r.buses;});
 // Retain a small flexibility reserve in severely distressed cases rather than expand on leverage.
 if(annual&&annual.profit<0&&t.cash<Math.max(1500,annual.opex*.12))d.routes.forEach((r,i)=>{if(feedback[i]?.contribution<0&&feedback[i]?.load<50)r.buses=Math.floor(r.buses*.8)});
 // Existing regional bots now allocate dedicated investments after own-business feedback.
 if(t.regional&&!s.checkpoint&&annual&&t.cash>Math.max(2000,annual.opex*.2)&&annual.profit>0){
   let candidate=structuredClone(d),k=styleIndex;candidate.businessInvestment=BUSINESS.map((b,j)=>{
     if(!gates[b.gate]||((t.businessCapabilities?.[j]||0)>=95&&(!networkEnabled(s)||Math.min(...Object.values(networkOpening(s,t,j)))>=NETWORK_PROFILE.maxPoints*.95)))return 0;
     let prev=annual.businessDetails?.[j],profitable=prev&&prev.contribution>0;
     return profitable?Math.min(350,Math.floor(prev.contribution*.15)):(k===4?150:50);
   });
   if(validate({...t,d:candidate}))Object.assign(d,candidate);
 }
 if(t.regional){
   const prev=annual?.businessDetails||[];
   d.business=BUSINESS.map((b,j)=>{let x=prev[j],old=t.d.business?.[j]||{price:100,utilization:100};return {price:cl(old.price+(x?.capacity>0&&x.volume/x.capacity<.5?-3:x?.contribution>0?2:0),80,130),utilization:gates[b.gate]?(x?.contribution<0?Math.max(0,old.utilization-20):100):0}});
   // Renew a bounded share of actual orders only when own service is profitable.
   if(!s.checkpoint){d.commuteContract=gates[3]&&prev[1]?.contribution>0?30:0;if(gates[3]&&prev[1]?.contribution>0)d.customerBids=CUSTOMERS.map(c=>({id:c.id,price:Math.min(c.budget,2.4),years:2}));}
   if(gates[4]&&studyMax(t)>0)d.studyProduct=studyMax(t);
   if(gates[3]){let a=feedback[3];d.airportConnection=a?.load<70&&a?.contribution>0?15:0;}
   if(gates[4]&&prev[3]?.contribution>0&&(t.businessCapabilities?.[3]||0)>=20){
     const old=charterFleet(d),target=Math.min(Math.floor((availableFleet(t)+d.buy)*.08),Math.ceil(prev[3].volume/180));
     // Reallocate only spare vehicles or those on the least profitable historical routes.
     let needed=Math.max(0,target-old),order=R.map((_,i)=>i).sort((a,b)=>(feedback[a]?.contribution||0)/Math.max(1,d.routes[a].buses)-(feedback[b]?.contribution||0)/Math.max(1,d.routes[b].buses));
     let spare=Math.max(0,availableFleet(t)+d.buy-old-fastFleet(d)-sum(d.routes.map(r=>r.buses))),use=Math.min(spare,needed);needed-=use;
     for(const i of order){if(!needed)break;let take=Math.min(needed,d.routes[i].buses);d.routes[i].buses-=take;needed-=take;}d.charterBuses=Math.max(0,target-needed);
   }
 }
 if(t.regional&&gates[3]){
   if(!s.checkpoint&&annual?.profit>0&&t.cash>2000){let candidate={...d,airportInvestment:(t.airportCapability||0)<95?Math.min(150,Math.max(0,Math.floor((annual.routeDetails?.[3]?.contribution||0)*.1))):0};if(validate({...t,d:candidate}))Object.assign(d,candidate)}
   const prior=s.checkpoint&&half?half.routes?.find(x=>x.name==='便民快巴'):annual?.fastBus, old=fastFleet(d), target=prior?.contribution<0?Math.floor(old*.5):Math.min(12,Math.floor((availableFleet(t)+d.buy)*.03));
   let candidate=structuredClone(d),needed=Math.max(0,target-old),spare=Math.max(0,availableFleet(t)+d.buy-dedicatedFleet(d)-sum(d.routes.map(r=>r.buses)));needed=Math.max(0,needed-spare);
   for(const r of [...candidate.routes].sort((a,b)=>b.buses-a.buses)){let cut=Math.min(needed,r.buses);r.buses-=cut;needed-=cut;}
   candidate.fastBusBuses=target-needed;candidate.fastBusFare=prior?.load>85?19:prior?.load<45?16:18;candidate.fastBusTrips=6;
   if(validate({...t,d:candidate}))Object.assign(d,candidate);
 }
 if(t.routeEconomics===true){
   const candidate=structuredClone(d);
   const fastFeedback=s.checkpoint&&half?half.routes?.find(x=>x.name==='便民快巴'):annual?.fastBus;
   if(fastFleet(candidate)>0&&(fastFeedback?.load<55||fastFeedback?.contribution<0)){
     candidate.fastBusCorridor=CORRIDORS[5].map((c,k)=>({k:k+1,cost:c.km*(calibrated(t)?P.litresPer100Km*P.dieselYuanPerLitre/100:2.1)*(candidate.fastBusTrips??6)*P.days*fastFleet(candidate)/10000+c.stationFee*fastFleet(candidate)+((t.routePermits||[]).includes('5:'+(k+1))?0:c.entryFee)})).sort((a,b)=>a.cost-b.cost)[0].k;
   }
   for(let j=0;j<5;j++)if(candidate.routes[j].buses>0){
     const prev=feedback[j];if(prev?.load<55||prev?.contribution<0){
       const permitted=CORRIDORS[j].map((c,k)=>({k:k+1,cost:c.km*(calibrated(t)?P.litresPer100Km*P.dieselYuanPerLitre/100:2.1)*candidate.routes[j].trips*P.days*candidate.routes[j].buses/10000+c.stationFee*candidate.routes[j].buses+((t.routePermits||[]).includes(j+':'+(k+1))?0:c.entryFee)}));
       candidate.routes[j].corridor=permitted.sort((a,b)=>a.cost-b.cost)[0].k;
     }
   }
   if(validate({...t,d:candidate}))Object.assign(d,candidate);
 }
 return validate({...t,d})?d:base;
}
// New calibrated profiles use only public events and own results, never competitor bids.
const EXTENDED_BOT_STYLES=[...BOT_STYLES,'聚焦经营','轻资产经营'];
function botStyle(t){return (calibrated(t)?EXTENDED_BOT_STYLES:BOT_STYLES)[t.id%(calibrated(t)?7:5)]}
function rawBotPlan(t,s,styleIndex=t.id%(calibrated(t)?7:5)){
 if(styleIndex<5)return legacyBotPlan(t,s,styleIndex);
 if(!calibrated(t)||styleIndex>6)throw Error('无效策略');
 const focus=styleIndex===5,base=legacyBotPlan(t,s,focus?2:4),d=structuredClone(base);
 const annual=s.history?.findLast(h=>h.year===s.year-1)?.rows?.find(r=>r.id===t.id);
 const feedback=s.checkpoint?s.checkpointFeedback?.teams?.find(r=>r.id===t.id)?.routes:annual?.routeDetails;
 const gates=t.gates||R.map(()=>true),active=R.map((_,i)=>i).filter(i=>gates[i]);
 if(!s.checkpoint){
  d.strategy=EXTENDED_BOT_STYLES[styleIndex];d.buy=focus?Math.min(d.buy,Math.floor(t.fleet*.10)):0;d.loan=0;d.repay=Math.min(d.repay,Math.max(0,t.cash-2500));
  d.service=focus?64:68;d.marketing=focus?110:110;d.training=100;d.ai=focus?120:320;d.projects=focus?[60,100,0]:[160,40,gates[3]?250:0];d.newbiz=!t.gates||gates[4]?(focus?70:320):0;
  if(t.regional&& !focus){d.charterBuses=0;d.fastBusBuses=0;d.businessInvestment=[gates[3]?200:0,gates[3]?200:0,gates[4]?320:0,gates[4]?220:0,gates[4]?160:0];}
 }
 const rank=active.map(i=>({i,v:(feedback?.[i]?.capacity>0?feedback[i].contribution/feedback[i].capacity:R[i].fare*.30-R[i].km*.05)*(s.event===3&&i===4?1.35:s.event===1&&i===0?.65:s.event===2&&i===2?1.25:1)})).sort((a,b)=>b.v-a.v);
 const pool=Math.max(0,availableFleet(t)+d.buy-dedicatedFleet(d));let left=pool;
 const weights=R.map((r,i)=>{let j=rank.findIndex(a=>a.i===i);if(j<0)return 0;if(!focus)return [.30,.27,.23,.12,.08][j];const demand=r.demand*(s.event===1&&i===0?.68:s.event===3&&i===4?1.30:s.event===2&&i===2?1.10:1);const load=feedback?.[i]?.load;return demand*[1.35,1.15,1,.8,.65][j]*(Number.isFinite(load)&&feedback[i].capacity>0?cl(load/65,.55,1.25):1);});const den=sum(weights),used=weights.map((w,i)=>w>0?i:-1).filter(i=>i>=0);
 d.routes.forEach((r,i)=>{r.buses=weights[i]===0?0:i===used.at(-1)?left:Math.floor(pool*weights[i]/den);left-=r.buses;r.trips=Math.min(t.gates?R[i].maxTrips:5,focus?3:3);r.fare=R[i].fare*(focus?(s.event===4?.98:1.05):(s.event===2?1.02:.98));});
 if(validate({...t,d}))return d;
 // If the specialized plan exceeds the budget, retain its operating policy but reduce discretionary spend.
 if(!s.checkpoint){
   d.buy=0;d.loan=0;d.repay=0;d.marketing=0;d.training=0;d.ai=0;d.newbiz=0;d.projects=[0,0,0];d.service=0;d.businessInvestment=[0,0,0,0,0];d.airportInvestment=0;d.airportConnection=0;d.charterBuses=0;d.fastBusBuses=0;
   let capacity=availableFleet(t);for(const i of used){d.routes[i].buses=Math.min(d.routes[i].buses,capacity);capacity-=d.routes[i].buses;}
   if(validate({...t,d}))return {...d,strategyFallback:'budget'};
 }
 // A checkpoint cannot change annual commitments; the validated incumbent is the last resort.
 return {...base,strategy:EXTENDED_BOT_STYLES[styleIndex],strategyFallback:'incumbent'};
}
// 028: growth discipline for simulated rivals only. Human decisions and settlement remain unchanged.
const GROWTH_PROFILE=Object.freeze({id:'growth-discipline-v1',referenceRevenue:10000,challengeRevenue:100000,targetLoad:70,openingDeployment:.72,minimumCashMonths:3});
function growthDecision(t,s,base){
 if(!t.regional||t.difficulty!=='strategic')return base;
 const d=structuredClone(base),previous=s.history?.findLast(h=>h.year===s.year-1)?.rows?.find(r=>r.id===t.id);
 const half=s.checkpoint?s.checkpointFeedback?.teams?.find(r=>r.id===t.id):null;
 const feedback=half?.routes||previous?.routeDetails;
 if(!s.checkpoint){
  const load=previous?100*(sum(previous.routeDetails.map(a=>a.pass))+(previous.fastBus?.pass||0))/Math.max(.00001,sum(previous.routeDetails.map(a=>a.capacity))+(previous.fastBus?.capacity||0)):0;
  const reserve=previous?Math.max(1500,previous.opex*GROWTH_PROFILE.minimumCashMonths/12):Math.max(1500,t.fleet*23);
  if(!previous||previous.profit<=0||previous.operatingCF<=0||load<75||t.cash<reserve){d.buy=0;d.loan=0;d.repay=Math.min(d.repay,t.debt);}
  else {d.buy=Math.min(d.buy,Math.floor(Math.max(0,t.cash-reserve)/P.dieselPrice));d.loan=Math.min(d.loan,d.buy*P.dieselPrice);d.repay=Math.min(d.repay,t.debt+d.loan);}
 }
 const pool=Math.max(0,availableFleet(t)+d.buy-dedicatedFleet(d));let left=pool;
 const scale=s.checkpoint?1:previous?roadMarketScale(s)/roadMarketScale({...s,year:s.year-1}):1;
 const candidates=d.routes.map((r,j)=>{const a=feedback?.[j];let target=r.buses;
  if(!a||!(a.capacity>0))target=Math.ceil(target*GROWTH_PROFILE.openingDeployment);
  else {const utilization=cl(a.load,0,100),factor=cl(utilization/GROWTH_PROFILE.targetLoad*scale,.35,1.25);target=Math.ceil(target*factor);if(a.contribution<0&&utilization<55)target=Math.ceil(target*.85);}
  return Math.max(0,Math.min(r.buses,target));});
 d.routes.forEach((r,j)=>{r.buses=Math.min(left,candidates[j]);left-=r.buses;});
 return validate({...t,d})?d:base;
}
function regularBotPlan(t,s,styleIndex){const base=rawBotPlan(t,s,styleIndex);return s.growthPolicy==='disciplined'?growthDecision(t,s,base):base;}
// Close E: preserve the legacy strategy for diesel-only teams. Existing owned EVs must not
// cause the all-diesel planner to fall back to zero dispatch merely because it omitted EV allocation.
// This does not automatically buy EVs: purchasing remains a human strategic decision.
function botPlan(t,s,styleIndex=t.id%(calibrated(t)?7:5)){
 if(protectedTeam(t))return protectionPlan(t);
 const first=s.checkpoint?s.checkpointPlans?.[t.id]:null,stock=electricCount(t),committed=first?evBuy(first):0;
 if(!stock&&!committed)return regularBotPlan(t,s,styleIndex);
 const strip=d=>{if(!d)return d;const x=structuredClone(d);delete x.electricBuy;for(let j=0;j<6;j++)delete x['evRoute'+j];return x;};
 const shadow={...t,d:strip(t.d),fleetLots:t.fleetLots?.map(l=>{const x={...l};delete x.power;return x;}),routeFirstPlan:strip(t.routeFirstPlan)};
 const shadowState=first?{...s,checkpointPlans:s.checkpointPlans.map((p,i)=>i===t.id?strip(p):p)}:s;
 const d=regularBotPlan(shadow,shadowState,styleIndex);d.electricBuy=committed;
 const actual=operationalPlan(t,d);let remaining=stock+committed;
 for(let j=0;j<6;j++)d['evRoute'+j]=0;
 // Prefer short-distance markets; do not alter fares or trips solely to force EV deployment.
 for(const j of [5,2,3,1,4,0]){const a=j===5?{buses:fastFleet(actual),trips:actual.fastBusTrips??6,corridor:actual.fastBusCorridor}:actual.routes[j];const km=a.corridor?routeKm(j,a):Math.max(routeKm(j,a),...CORRIDORS[j].map(c=>c.km));if(km*a.trips<=EV_PROFILE.dailyKm){const n=Math.min(remaining,a.buses);d['evRoute'+j]=n;remaining-=n;}}
 // Unallocated electric vehicles cannot be counted as available diesel units.
 let excess=Math.max(0,sum(d.routes.map(r=>r.buses))+dedicatedFleet(d)-sum(Array.from({length:6},(_,j)=>evOn(d,j)))-(availableFleet(t)+d.buy-stock-committed));
 for(const j of [0,4,1,3,2,5]){const buses=j===5?fastFleet(d):d.routes[j].buses,cut=Math.min(excess,buses-evOn(d,j));if(j===5)d.fastBusBuses=buses-cut;else d.routes[j].buses-=cut;excess-=cut;}
 if(excess>0)d.charterBuses=Math.max(0,charterFleet(d)-excess);
 if(validate({...t,d,routeFirstPlan:first||undefined}))return d;
 if(first&&validate({...t,d:first,routeFirstPlan:first}))return structuredClone(first);
 throw Error('新能源虚拟企业无法生成有效经营方案');
}
function growthDiagnostics(r,state){
 const prior=state.history?.findLast(h=>h.year===state.year-1)?.rows?.find(x=>x.id===r.id);
 const first=state.history?.find(h=>h.year===1)?.rows?.find(x=>x.id===r.id);
 const start=first?.rev??(state.year===1?r.rev:null),elapsed=state.year-1;
 const capacity=sum(r.routeDetails.map(a=>a.capacity))+(r.fastBus?.capacity||0),passengers=sum(r.routeDetails.map(a=>a.pass))+(r.fastBus?.pass||0);
 return {profile:GROWTH_PROFILE.id,referenceRevenue:GROWTH_PROFILE.referenceRevenue,challengeRevenue:GROWTH_PROFILE.challengeRevenue,challengeProgress:r.rev/GROWTH_PROFILE.challengeRevenue,firstYearRevenue:start,revenueGrowth:prior?.rev>0?r.rev/prior.rev-1:null,cagr:elapsed>0&&start>0?Math.pow(r.rev/start,1/elapsed)-1:null,confirmedNewBusinessShare:r.rev>0?r.newRev/r.rev:0,fastBusRevenue:r.fastBus?.revenue||0,fastBusRevenueShare:r.rev>0?(r.fastBus?.revenue||0)/r.rev:0,fastBusContribution:r.fastBus?.contribution||0,transformationRevenueShare:r.rev>0?(r.newRev+(r.fastBus?.revenue||0)+(r.routeDetails[3]?.revenue||0))/r.rev:0,seatUtilization:capacity>0?passengers/capacity:null,cashCoverageMonths:r.opex>0?12*r.cash/r.opex:null,annualFleetRevenue:r.operatingFleet>0?r.fareRev/r.operatingFleet:null,profitable:r.profit>0,cashSafe:r.cash>=0&&r.equity>0,challengeMet:r.rev>=GROWTH_PROFILE.challengeRevenue,qualifiedChallenge:r.rev>=GROWTH_PROFILE.challengeRevenue&&r.profit>0&&r.cash>=0&&r.equity>0};
}
module.exports.GROWTH_PROFILE=GROWTH_PROFILE;module.exports.growthDecision=growthDecision;module.exports.rawBotPlan=rawBotPlan;module.exports.growthDiagnostics=growthDiagnostics;
module.exports.EXTENDED_BOT_STYLES=EXTENDED_BOT_STYLES;module.exports.botStyle=botStyle;
module.exports.businessMarkets=businessMarkets;module.exports.fixedBotPlan=fixedBotPlan;module.exports.botPlan=botPlan;module.exports.BOT_STYLES=BOT_STYLES;

module.exports.CUSTOMERS=CUSTOMERS;module.exports.awardCustomers=awardCustomers;

module.exports.capabilityGain=capabilityGain;

module.exports.marketScale=marketScale;module.exports.commercialMarket=commercialMarket;module.exports.economicCapital=economicCapital;module.exports.softScore=softScore;

module.exports.COST_PROFILE=COST_PROFILE;module.exports.routeCost=routeCost;module.exports.annualCost=annualCost;

module.exports.ASSET_PROFILE=ASSET_PROFILE;module.exports.fleetDepreciation=fleetDepreciation;module.exports.capitalDetail=capitalDetail;module.exports.vehicleTCO=vehicleTCO;

module.exports.operationalPlan=operationalPlan;module.exports.retireFleetLots=retireFleetLots;module.exports.fleetLots=fleetLots;module.exports.annualFleetLots=annualFleetLots;module.exports.tradeFleetLots=tradeFleetLots;module.exports.calibrated=calibrated;

module.exports.ROAD_MARKET_PROFILE=ROAD_MARKET_PROFILE;module.exports.roadMarketScale=roadMarketScale;module.exports.roadGrowth=roadGrowth;module.exports.market=market;

module.exports.BUSINESS_ECONOMICS=BUSINESS_ECONOMICS;module.exports.businessUnitEconomics=businessUnitEconomics;module.exports.dedicatedCapability=dedicatedCapability;

module.exports.SEASON_PROFILE=SEASON_PROFILE;module.exports.seasonalEnabled=seasonalEnabled;module.exports.seasonFactor=seasonFactor;

module.exports.fastBusOutlook=fastBusOutlook;module.exports.FASTBUS_DEFAULT_POWERTRAIN=FASTBUS_DEFAULT_POWERTRAIN;module.exports.fleetPowertrain=fleetPowertrain;module.exports.fastBusPowertrain=fastBusPowertrain;module.exports.roadSeatCount=roadSeatCount;module.exports.roadSeatCapacity=roadSeatCapacity;module.exports.fastBusSeatCount=fastBusSeatCount;module.exports.fastBusSeatCapacity=fastBusSeatCapacity;module.exports.roadEnergyBreakdown=roadEnergyBreakdown;module.exports.fastBusEnergyBreakdown=fastBusEnergyBreakdown;

// 031A: public market catalog. No current competitor decisions or capabilities are read.
const MARKET_NOTES=[
 ['跨省务工、探亲及长途旅客','铁路、高铁、其他道路客运','长距离空驶、能源价格、低频需求'],
 ['城际通勤、商务及探亲旅客','铁路、私家车、县域班线及快巴共享市场','价格战、共享客流流失、车辆闲置'],
 ['县域居民、短途通勤及探亲旅客','私家车、城际快线及快巴共享市场','低票价、需求分散、班次效率'],
 ['航空旅客、机场工作人员','定制出行共享市场、出租车及其他交通','航班波动、接驳效率、站点费用'],
 ['景区游客、周末休闲旅客','自驾、其他文旅交通','旺淡季、客座率、景区需求'],
 ['短途高频出行及通勤旅客','城际快线、县域班线共享市场及其他出行方式','低价战、存量班线蚕食、运力过剩'],
 ['小团体、预约出行客户','机场接驳共享市场、其他撮合平台','履约质量、供应商成本、需求转化'],
 ['企业、园区、机构长期通勤客户','其他合同服务商、公开竞标','续约、违约赔偿、运力不足'],
 ['线上出行用户、票务及交易客户','其他数字平台、线下渠道','获客、交易成本、能力投资回报'],
 ['团队旅游、企业团建及包车客户','自营和外部包车服务商','季节波动、供应商成本、自营车辆闲置'],
 ['学校、研学机构、家庭客群','其他研学与文旅机构','产品投入、履约质量、季节波动']
];
function marketIntelligence(s){
 const now={...s,seasonHalf:undefined}, isCal=s.teams.every(calibrated), activeRegional=!!s.regional, previous={...now,year:Math.max(1,s.year-1)}, yearBase=(j,st)=>j<5?R[j].demand*roadMarketScale(st)*roadGrowth(st,j):j===5?fastBusOutlook(st).baseDemand:BUSINESS[j-6].demand*marketScale(st),
 gateText=g=>g<3?'基础线路开放':g===3?'第二阶段起，组织能力≥45（成长赛）':'第三阶段起，数字化能力≥22（成长赛）';
 const rows=[];for(let j=0;j<(activeRegional?11:5);j++){
  const road=j<6,k=j-6,g=road?(j===5?3:j):BUSINESS[k].gate,name=j<5?R[j].name:j===5?'便民快巴':BUSINESS[k].name,base=yearBase(j,now),prior=yearBase(j,previous),potential=j<5?nativeRoadDemand(R[j],j,now):j===5?fastBusOutlook(now).eventPotential:base*E[s.event][3],
  profile=road?'road':'business',idx=road?j:k,reference=road?(j===5?18:R[j].fare):BUSINESS[k].price*10000;
  let economics;if(road){const km=routeKm(j,{}),refTeam={difficulty:isCal?'strategic':undefined,regional:activeRegional,org:50,digital:20,fleetPowertrainMix:FASTBUS_DEFAULT_POWERTRAIN,fastBusPowertrainMix:FASTBUS_DEFAULT_POWERTRAIN},plans=decision();plans.routes=plans.routes.map(a=>({...a,buses:1,trips:3}));plans.fastBusBuses=1;plans.fastBusTrips=6;const op=operationalPlan(refTeam,plans),trips=j===5?op.fastBusTrips:op.routes[j].trips,capacity=(j===5?fastBusSeatCount(refTeam,plans):roadSeatCount(refTeam,plans,j))*trips*P.days/10000,revenue=capacity*.65*reference,vehicleKm=km*trips*P.days,energy=(j===5?fastBusEnergyBreakdown(refTeam,plans,1,trips,km,1,0):roadEnergyBreakdown(refTeam,plans,j,1,trips,km,1,0)).totalCost,other=isCal?routeCost(refTeam,j,1,trips,km).total:9*(1-50*.0015)+5;
   economics={basis:'参考单车/年，65%客座率，组织50、数字化20，无事件',unit:'万元',revenue,cost:energy+other,contribution:revenue-energy-other,capacity,km,trips,excluded:'不含站点、开线、折旧、融资、总部费用及专项投资'};
  }else{const b=BUSINESS[k],u=businessUnitEconomics(k,1,0,b.price,b.cost,1,0,isCal);economics={basis:'参考单笔外部履约订单，无事件、基础产品',unit:'元',gmv:b.price*10000,revenue:u.revenue*10000,cost:u.cost*10000,contribution:(u.revenue-u.cost)*10000,excluded:'不含固定费用、专项投资及自营包车；合同、产品等级可改变结果'};}
  const history=(s.history||[]).map(h=>{if(j<5){const r=h.routes?.[j];return {year:h.year,demand:r?.demand??null,served:r?.pass?sum(r.pass):null}}if(j===5){const r=h.fastBusMarket;return {year:h.year,demand:r?.demand??null,served:r?.served??null}}const ds=(h.rows||[]).map(r=>r.businessDetails?.find(b=>b.name===name)).filter(Boolean);return {year:h.year,demand:ds[0]?.marketDemand??null,served:ds.length?sum(ds.map(b=>b.volume)):null}});
  rows.push({id:road?'road-'+j:'business-'+k,name,kind:road?'运输客运':'独立新业务',gate:g,entry:(!activeRegional&&!s.growth)||g<3?'基础赛制开放':gateText(g),baseDemand:base,eventPotential:potential,unit:road?'万人次':'服务单元',growth:s.year>1&&prior>0?base/prior-1:null,trend:Array.from({length:s.years||8},(_,i)=>({year:i+1,baseDemand:yearBase(j,{...now,year:i+1})})),halfBaseDemand:[base*.5*seasonFactor(now,profile,idx,1),base*.5*seasonFactor(now,profile,idx,2)],referencePrice:reference,priceRange:road?(j===5?[8,28]:[reference*.5,reference*1.8]):[reference*.8,reference*1.3],priceUnit:road?'元/人次':'元/服务单元',customers:MARKET_NOTES[j][0],competition:MARKET_NOTES[j][1],risk:MARKET_NOTES[j][2],economics,history,corridors:road&&activeRegional?CORRIDORS[j].map(c=>({name:c.name,km:c.km,baseDemand:base*c.share,share:c.share})):[]});
 }return {version:'market-intelligence-v1',year:s.year,seasonal:seasonalEnabled(s),markets:rows,regional:activeRegional};
}
module.exports.marketIntelligence=marketIntelligence;module.exports.nativeRoadDemand=nativeRoadDemand;
// 收官C：公开的规模瓶颈参考测算。仅用赛制与市场参数，不读取企业私有决策。
function growthCapacityOutlook(state){
 if(!state.regional||!state.teams.every(calibrated))return null;
 const markets=marketIntelligence(state).markets;
 const road=markets.slice(0,6).map(m=>({name:m.name,baseDemand:m.baseDemand,referenceFare:m.referencePrice,referenceRevenuePerVehicle:m.economics.revenue,referenceSeatsPerVehicle:m.economics.capacity}));
 const business=BUSINESS.map((b,j)=>{const m=markets[j+6],capacity=100*b.capacity*(j===3?1.15:1),volume=Math.min(capacity,m.baseDemand),u=businessUnitEconomics(j,volume,0,volume*b.price,b.cost,1,0,true);return {name:b.name,baseDemand:m.baseDemand,capacity,volume,gmv:u.gmv,revenue:u.revenue,contribution:u.revenue-u.cost};});
 return {year:state.year,basis:'100分能力、100%供给、参考价、基础产品、外部履约、平稳事件、无同业竞争；非预测或绝对上限',targetRevenue:GROWTH_PROFILE.challengeRevenue,road,business,referenceBusinessRevenue:sum(business.map(b=>b.revenue)),referenceBusinessGMV:sum(business.map(b=>b.gmv))};
}
module.exports.growthCapacityOutlook=growthCapacityOutlook;module.exports.NETWORK_PROFILE=NETWORK_PROFILE;module.exports.networkOpening=networkOpening;module.exports.networkEnabled=networkEnabled;
Object.assign(module.exports,{EV_PROFILE,electricCount,purchaseCost,evValid});


return Object.assign(module.exports,{parameters:P});
}
module.exports=Object.assign(createEngine(),{createEngine,normalizeParameters,PARAMETER_FIELDS,DEFAULT_PARAMETERS});