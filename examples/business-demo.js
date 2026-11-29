'use strict';
const fs=require('node:fs');const path=require('node:path');
const E=require('../src/business-economics');
const diesel=JSON.parse(fs.readFileSync(path.join(__dirname,'../config/fastbus-teaching-scenario.json'),'utf8'));
const electric=JSON.parse(fs.readFileSync(path.join(__dirname,'../config/fastbus-electric-teaching-scenario.json'),'utf8'));
const audit=E.auditConfig(diesel,{mode:'pilot',stage:2,orgCapability:50});
const h1=E.calculatePortfolioHalfYear({snapshot:diesel,halfYear:'H1',stage:2,orgCapability:50});
const h2=E.calculatePortfolioHalfYear({snapshot:diesel,halfYear:'H2',stage:2,orgCapability:50});
const evH1=E.calculatePortfolioHalfYear({snapshot:electric,halfYear:'H1',stage:2,orgCapability:50});
const stress=E.stressTestFastbus({snapshot:diesel,halfYear:'H1',stage:2,orgCapability:50,scenarios:[
  {name:'基准情景',demandMultiplier:1,priceMultiplier:1,costMultiplier:1},
  {name:'需求下降20%',demandMultiplier:0.8,priceMultiplier:1,costMultiplier:1},
  {name:'价格竞争下降10%',demandMultiplier:1,priceMultiplier:0.9,costMultiplier:1},
  {name:'燃油及通行成本上升20%',demandMultiplier:1,priceMultiplier:1,costMultiplier:1.2},
  {name:'需求下降且成本上升',demandMultiplier:0.8,priceMultiplier:0.95,costMultiplier:1.2}
]});
const fastH1=h1.businesses.find(x=>x.businessId==='fastbus'),fastH2=h2.businesses.find(x=>x.businessId==='fastbus');
const annualEbitda=fastH1.ebitda+fastH2.ebitda;
const returns=E.calculateInvestmentReturns({initialInvestment:4500000,annualCashFlows:Array.from({length:8},(_,i)=>round(annualEbitda*Math.pow(1.03,i))),discountRate:0.1,terminalValue:500000});
function round(x){return Math.round((x+Number.EPSILON)*100)/100;}
const result={scenario:'RC4.2.0-09教学参数场景；非行业实测数据',snapshot:diesel,configAudit:audit,sharedMarket:{h1:h1.pools[0],h2:h2.pools[0]},diesel:{h1,h2,fastbusAnnual:{gmv:round(fastH1.gmv+fastH2.gmv),recognizedRevenue:round(fastH1.recognizedRevenue+fastH2.recognizedRevenue),directCost:round(fastH1.directCost+fastH2.directCost),operatingProfit:round(fastH1.operatingProfit+fastH2.operatingProfit),ebitda:round(annualEbitda)}},electric:{h1:evH1.businesses.find(x=>x.businessId==='fastbus'),portfolio:evH1.totals},stress,investmentReturns:returns,controls:{fleetAssignments:E.validateFleetAssignments([{vehicleId:'BUS-001',businessId:'fastbus',periodId:'Y1H1'},{vehicleId:'BUS-001',businessId:'intercity_express',periodId:'Y1H2'}]),sharedCostAllocation:E.allocateSharedFleetCosts({totalCost:100000,allocations:[{businessId:'fastbus',vehicleKm:30000},{businessId:'intercity_express',vehicleKm:70000}]})}};
process.stdout.write(JSON.stringify(result,null,2)+'\n');
