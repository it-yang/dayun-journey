'use strict';
const test=require('node:test'),a=require('node:assert/strict'),E=require('../src/group-elimination-v5');
const members=new Set(['T1','T2','T3']),basis=[{periodId:'Y1Q1'}],rows=[...members].map(teamId=>({teamId,statements:{balanceSheet:{accountsReceivable:100,accountsPayable:100,otherAssets:100,otherLiabilities:100}}})),league={};
function pair(j,id,p,team,debit,credit,amount){if(amount>0)j.push({id:id+':'+p,periodId:p,entries:[{teamId:team,account:debit,side:'debit',amount},{teamId:team,account:credit,side:'credit',amount}]});}
function lease({rent=8,deposit=5,secondDeposit=0,vehicle='V',period='Y1Q2'}={}){
 const t={lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:'V',rentPerPeriod:8,deposit:5};
 const h=[{periodId:period,rent,deposit},{periodId:'Y1Q3',rent:8,deposit:secondDeposit}].map(s=>({...s,contractId:'L',type:'vehicle_lease',lessorTeamId:'T1',lesseeTeamId:'T2',vehicleId:vehicle}));
 const j=[];for(const s of h){const p=s.periodId;for(const [suffix,team,debit,credit,amount] of [['lessor','T1','LeaseReceivable','LeaseIncome',s.rent],['lessee','T2','LeaseExpense','LeasePayable',s.rent],['deposit-lessor','T1','Cash','LeaseDepositLiability',s.deposit],['deposit-lessee','T2','LeaseDepositReceivable','Cash',s.deposit]])if(amount)j.push({id:'L:'+p+':'+suffix,periodId:p,entries:[{teamId:team,account:debit,side:'debit',amount},{teamId:team,account:credit,side:'credit',amount}]});}
 return {contracts:{L:{id:'L',type:'vehicle_lease',proposerId:'T1',counterpartyId:'T2',startPeriod:'Y1Q2',endPeriod:'Y1Q3',terms:t,settledPeriods:h.map(s=>s.periodId),settlementHistory:h}},ledger:{journals:j}};
}
function joint({revenue=4,cost=2,recipient='T2',shares=.4}={}){
 const p='Y1Q2',t={businessId:'fastbus',marketPoolId:'short_trip_shared',partners:[{teamId:'T1',revenueShare:.6,costShare:.6},{teamId:'T2',revenueShare:.4,costShare:.4}]};
 const s={contractId:'J',type:'joint_operation',periodId:p,sourceSettlementId:p+':T1:fastbus',recognizedByTeamId:'T1',costRecognizedByTeamId:'T1',grossRevenue:10,directCost:5,revenueReallocation:revenue,costReallocation:cost,allocations:[{teamId:'T1',revenue:10-revenue,directCost:5-cost,revenueShare:1-shares,costShare:1-shares},{teamId:recipient,revenue,directCost:cost,revenueShare:shares,costShare:shares}]};
 const j=[];for(const [suffix,team,debit,credit,amount] of [['revenue-out','T1','MarketRevenueReallocation','IntercompanyPayable',revenue],[recipient+':revenue-in',recipient,'IntercompanyReceivable','JointOperationRevenueShare',revenue],['cost-out','T1','IntercompanyReceivable','OperatingCostReallocation',cost],[recipient+':cost-in',recipient,'JointOperationDirectCost','IntercompanyPayable',cost]])j.push({id:'J:'+p+':'+suffix,periodId:p,entries:[{teamId:team,account:debit,side:'debit',amount},{teamId:team,account:credit,side:'credit',amount}]});
 return {contracts:{J:{id:'J',type:'joint_operation',proposerId:'T1',counterpartyId:'T2',startPeriod:p,endPeriod:p,terms:t,settledPeriods:[p],settlementHistory:[s]}},ledger:{journals:j}};
}
const derive=tx=>E.derive(tx,members,basis,'Y1Q3',rows,league);
const bad=x=>a.ok(x.reasons.includes('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED'));
test('AUD-35 correct lease retains single deposit and current rent without mutation',()=>{const f=lease(),before=JSON.stringify(f),x=derive(f);a.deepEqual(x.reasons,[]);a.equal(x.rent,8);a.equal(x.deposit,5);a.equal(JSON.stringify(f),before);});
test('AUD-35 coordinated wrong rent or deposit journal cannot validate contract terms',()=>{for(const f of [lease({rent:9}),lease({deposit:6})])bad(derive(f));});
test('AUD-35 repeated deposit or wrong vehicle cannot validate contract terms',()=>{for(const f of [lease({secondDeposit:5}),lease({vehicle:'OTHER'})])bad(derive(f));});
test('AUD-35 settlement outside signed period fails closed',()=>{const f=lease();f.contracts.L.startPeriod='Y1Q3';bad(derive(f));});
test('AUD-35 fastbus joint operation keeps existing revenue/cost reallocation',()=>{const f=joint(),before=JSON.stringify(f),x=derive(f);a.deepEqual(x.reasons,[]);a.equal(x.joint,6);a.equal(JSON.stringify(f),before);});
test('AUD-35 coordinated wrong joint shares, amounts or recipient cannot validate',()=>{for(const f of [joint({revenue:5,cost:2.5}),joint({shares:.5}),joint({recipient:'T3'})]){const x=derive(f);bad(x);a.equal(x.joint,0);}});
