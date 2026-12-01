'use strict';
const test=require('node:test'),a=require('node:assert/strict'),E=require('../src/group-equity-v5'),C=require('../src/liquidation-claims-v5'),V=require('../src/vehicle-lifecycle-v5'),G=require('../src/group-finance-v5');
test('AUD-10 invalid source equity movements cannot be accepted as direct equity adjustments',()=>{
 const row={teamId:'T1'};
 for(const [amount,side] of [[NaN,'credit'],[Infinity,'credit'],[-1,'credit'],[1,'unknown']]){
  const journals=[{id:'CAP:fixture',entries:[{teamId:'T1',account:'PaidInCapital',side,amount}]}];
  a.throws(()=>E.entity(row,journals),/invalid equity movement source/);
 }
});
test('AUD-12 same-class allocation rejects duplicate or blank claim identities, leaves creditors unchanged',()=>{
 const claim=(id,amount)=>({id,amount,creditorId:'T1',claimClass:'ordinary'});
 for(const cs of [[claim('X',1),claim('X',1)],[claim('',1)],[null]]){
  const before=JSON.stringify(cs);a.throws(()=>C.allocate(cs,1),/claim identity/);a.equal(JSON.stringify(cs),before);
 }
 const valid=[claim('A',1),claim('B',1)];a.deepEqual(C.allocate(valid,1).map(x=>x.paid),[.5,.5]);
});
test('AUD-34 vehicle mileage validation rejects bad or duplicate rows before updating any odometer',()=>{
 const p={batteryDegradationPer10000Km:1},vehicles=[{id:'A',type:'diesel',lifecycle:{odometerKm:100,lastServiceKm:0}},{id:'B',type:'diesel',lifecycle:{odometerKm:50,lastServiceKm:0}}],prepared={blocked:new Set(),jobs:[],expenseWan:0};
 for(const rows of [[{vehicleId:'A',km:10},{vehicleId:'B',km:-1}],[{vehicleId:'A',km:10},{vehicleId:'B',km:NaN}],[{vehicleId:'A',km:10},{vehicleId:'A',km:20}]]){
  const copy=structuredClone(vehicles);a.throws(()=>V.close(copy,p,{rows},prepared),/mileage evidence/);a.deepEqual(copy,vehicles);
 }
 const copy=structuredClone(vehicles);prepared.blocked.add('B');a.throws(()=>V.close(copy,p,{rows:[{vehicleId:'A',km:10},{vehicleId:'B',km:1}]},prepared),/maintenance vehicle operated/);a.deepEqual(copy,vehicles);
});
test('AUD-35 malformed group scope and missing entity or segment source must not fabricate group return',()=>{
 const report={parentId:'T1',periodId:'Y1Q2',status:'teaching_three_statements',periodStatementStatus:'stable_scope_full_quarter',equityMovement:{status:'reconciled',periodId:'Y1Q2'},balanceSheet:{},incomeStatement:{},subsidiaries:[{companyId:'T2'}],internalEliminations:{rent:0,deposit:0,joint:0,otherBalance:0,assets:{ppe:0,other:0,gain:0,depAdjustment:0},loans:{principal:0,interest:0,arrears:0,haircut:0}}};
 a.equal(G.capitalCashReturn({balanceSheet:{}},report).quarterCashReturnPct,null);
 const row=id=>({teamId:id,financialCloseAudit:{status:'reconciled',periodId:'Y1Q2',teamId:id},statements:{balanceSheet:{},incomeStatement:{}},managementMetrics:{businessCapitalReturn:{rows:[{id:'fastbus'}],reconciliation:{}}}});
 const first=row('T1'),second=row('T2');delete second.statements;
 const noPeriod={...report};delete noPeriod.periodId;
 a.equal(G.businessCapitalBridge(noPeriod,[first,row('T2')]).reason,'PERIOD_SOURCE_UNVERIFIED');
 a.equal(G.businessCapitalBridge({...report,equityMovement:{...report.equityMovement,periodId:'Y1Q1'}},[first,row('T2')]).reason,'PERIOD_SOURCE_UNVERIFIED');
 a.equal(G.businessCapitalBridge(report,[first,second]).reason,'ENTITY_TRANSACTION_OR_CLOSE_UNVERIFIED');
 const broken=row('T2');delete broken.managementMetrics.businessCapitalReturn.rows;
 a.equal(G.businessCapitalBridge(report,[first,broken]).reason,'SEGMENT_EVIDENCE_MISSING');
 first.managementMetrics.businessCapitalReturn.rows={};a.equal(G.businessCapitalBridge(report,[first,row('T2')]).reason,'SEGMENT_EVIDENCE_MISSING');
});


test('AUD-10/35 equity source rejects amounts below ledger precision before producing a report',()=>{
 const row={teamId:'T1'};
 for(const amount of [.001,.005,1.234,99.999]){
  const journals=[{id:'CAP:fixture',entries:[{teamId:'T1',account:'PaidInCapital',side:'credit',amount}]}];
  const before=JSON.stringify(journals);a.throws(()=>E.entity(row,journals),/invalid equity movement source/);a.equal(JSON.stringify(journals),before);
 }
});


test('AUD34 rejects unknown or malformed vehicle mileage evidence before mutating any lifecycle state',()=>{
 const p={batteryDegradationPer10000Km:1},vehicles=[{id:'A',type:'diesel',lifecycle:{odometerKm:100,lastServiceKm:0}},{id:'B',type:'diesel',lifecycle:{odometerKm:50,lastServiceKm:0}}],prepared={blocked:new Set(),jobs:[],expenseWan:0};
 for(const rows of [[{vehicleId:'A',km:10},{vehicleId:'FOREIGN',km:1}],[{vehicleId:'A',km:10},null],null]){
  const copy=structuredClone(vehicles);a.throws(()=>V.close(copy,p,{rows},prepared),/mileage evidence/);a.deepEqual(copy,vehicles);
 }
});
