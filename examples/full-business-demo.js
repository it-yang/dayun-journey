'use strict';
const fs=require('node:fs');const path=require('node:path');const E=require('../src/business-economics');
const snapshot=JSON.parse(fs.readFileSync(path.join(__dirname,'../config/full-business-teaching-scenario.json'),'utf8'));
const audit=E.auditConfig(snapshot,{mode:'full',stage:2,orgCapability:50});
const h1=E.calculatePortfolioHalfYear({snapshot,halfYear:'H1',stage:2,orgCapability:50});
const h2=E.calculatePortfolioHalfYear({snapshot,halfYear:'H2',stage:2,orgCapability:50});
const result={scenario:'11类业务8市场池全量教学场景；所有参数均为教学假设',snapshot,audit,h1,h2,annualTotals:Object.fromEntries(['gmv','recognizedRevenue','supplierSettlement','directCost','contributionProfit','operatingProfit','ebitda','capabilityInvestment','servedUnits','vehicleKm'].map(k=>[k,Math.round((h1.totals[k]+h2.totals[k])*100)/100])),coverage:{businesses:snapshot.businesses?Object.values(snapshot.businesses).filter(x=>x.enabled).length:0,marketPools:Object.values(snapshot.marketPools).filter(x=>x.annualDemand!==null).length,sourceTags:audit.sources.missingSourceTags.length}};
process.stdout.write(JSON.stringify(result,null,2)+'\n');
