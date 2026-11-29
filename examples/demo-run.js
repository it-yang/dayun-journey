'use strict';
const C = require('../src/capital');
function pass(s,id,companyId,type,voters){
  s=C.proposeResolution(s,{id,companyId,type,proposedBy:Object.keys(voters)[0]});
  for(const [holderId,vote] of Object.entries(voters)) s=C.castVote(s,{resolutionId:id,holderId,vote});
  return C.closeResolution(s,id);
}
let state=C.createCapitalState({
  companies:[
    {id:'PARENT-A',name:'黔运发展',cash:1000,totalAssets:1200,totalLiabilities:200,investments:0,annualRevenue:1800,ebitda:180,netProfit:70},
    {id:'TARGET-T',name:'城际快线公司',cash:200,totalAssets:1200,totalLiabilities:300,investments:0,annualRevenue:900,ebitda:120,netProfit:45},
    {id:'SELLER-S',name:'原股东平台',cash:100,totalAssets:500,totalLiabilities:0,investments:200,investmentsIn:{'TARGET-T':200}},
    {id:'DISTRESSED-D',name:'困境运输公司',cash:100,totalAssets:400,totalLiabilities:200,investments:0},
    {id:'CREDITOR-C',name:'金融机构',cash:200,totalAssets:300,totalLiabilities:0,loansReceivable:100}
  ],
  capTables:[
    {companyId:'TARGET-T',holders:[{holderId:'SELLER-S',sharesPct:60},{holderId:'Founder-T',sharesPct:40}]},
    {companyId:'DISTRESSED-D',holders:[{holderId:'Founder-D',sharesPct:100}]}
  ],
  debts:[{id:'LOAN-D-01',debtorId:'DISTRESSED-D',creditorId:'CREDITOR-C',principal:100,rate:8,maturityPeriod:'Y2Q4'}]
});

// 1) Primary capital increase: parent invests into target, causing dilution.
state=pass(state,'RES-CI-01','TARGET-T','capital_increase',{'SELLER-S':'yes','Founder-T':'yes'});
const increase=C.capitalIncrease(state,{id:'CI-01',companyId:'TARGET-T',investorId:'PARENT-A',amount:200,preMoneyValuation:800,resolutionId:'RES-CI-01',periodId:'Y1Q1'});
state=increase.state;

// 2) Share acquisition: parent buys another 35% from existing shareholder, reaching control.
const targetTable=state.capTables['TARGET-T'];
const votes=Object.fromEntries(targetTable.holders.map(h=>[h.holderId,'yes']));
state=pass(state,'RES-MA-01','TARGET-T','share_acquisition',votes);
const acquisition=C.acquireShares(state,{id:'MA-01',targetCompanyId:'TARGET-T',sellerId:'SELLER-S',buyerId:'PARENT-A',sharesPct:35,price:500,carryingValue:100,sellerConsent:true,buyerConsent:true,hostApproved:true,resolutionId:'RES-MA-01',periodId:'Y1Q2'});
state=acquisition.state;
const group=C.buildConsolidatedView(state,'PARENT-A');

// 3) Debt restructuring: cash repayment + haircut + debt-to-equity conversion.
state=pass(state,'RES-DR-01','DISTRESSED-D','debt_restructure',{'Founder-D':'yes'});
const restructure=C.executeDebtRestructure(state,{id:'DR-01',debtId:'LOAN-D-01',cashRepayment:20,haircut:10,debtToEquity:20,preMoneyValuation:200,resolutionId:'RES-DR-01',creditorConsent:true,hostApproved:true,newRate:5,newMaturityPeriod:'Y4Q4',periodId:'Y1Q3'});
state=restructure.state;

const valuation=C.valueCompany({totalAssets:state.companies['TARGET-T'].totalAssets,totalLiabilities:state.companies['TARGET-T'].totalLiabilities,annualRevenue:900,ebitda:120,netProfit:45});
const schedule=C.generateDebtSchedule({principal:restructure.detail.remainingPrincipal,annualRate:state.debts['LOAN-D-01'].rate,periods:8,frequency:4,method:'equal_principal',startPeriod:'Y2Q1'});
const result={
  scenario:'RC4.2.0-07教学集成演示，不代表真实企业估值或法律清算顺序',
  capitalIncrease:{newSharesPct:increase.newSharesPct,postMoneyValuation:increase.postMoneyValuation,targetCapTable:state.capTables['TARGET-T']},
  merger:{...acquisition.deal,targetDebtUnchanged:state.companies['TARGET-T'].totalLiabilities===300,group},
  debtRestructure:{...restructure.detail,updatedCapTable:state.capTables['DISTRESSED-D'],newRepaymentSchedule:schedule.schedule.slice(0,4)},
  targetValuation:valuation,
  audit:C.auditState(state),
  operations:state.operations.map(x=>({id:x.id,type:x.type})),
  journalCount:state.ledger.journals.length
};
process.stdout.write(JSON.stringify(result,null,2)+'\n');
