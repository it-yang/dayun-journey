'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const G=require('../src/governance');
const W=require('../src/workspace');

test('17D workspace exposes host-only capital ledgers and team-scoped capital data',()=>{
  const {state,credentials}=G.create({size:8});
  const host=W.view(state,credentials.host);
  const member=W.view(state,credentials.teams[0].members[0].token);
  assert.ok(host.transactions.capital.companies.T1);
  assert.ok(host.transactions.capital.capTables.T1);
  assert.ok(host.transactions.capital.assets);
  assert.ok(host.transactions.capital.debts);
  assert.ok(Array.isArray(host.transactions.contracts));
  assert.equal(member.transactions.capital,undefined);
  assert.equal(member.transactions.capitalOperations,undefined);
  assert.ok(member.teamCapital.capTable);
  assert.ok(Array.isArray(member.teamCapital.resolutions));
});

test('17D CEO can create and submit a shareholder resolution, host closes it, member sees own result',()=>{
  const {state,credentials}=G.create({size:8});
  let s=G.transition(state,credentials.teams[0].members[0].token,{action:'capitalResolutionPropose',expectedPeriod:1,id:'17D-RES-T1',companyId:'T1',type:'capital_increase',quorumPct:50,approvalPct:50.01,details:{purpose:'教学测试'}});
  s=G.transition(s,credentials.teams[0].members[0].token,{action:'capitalResolutionVote',expectedPeriod:1,resolutionId:'17D-RES-T1',vote:'yes'});
  s=G.transition(s,credentials.host,{action:'capitalResolutionClose',expectedPeriod:1,resolutionId:'17D-RES-T1'});
  assert.equal(s.transactions.capitalState.resolutions['17D-RES-T1'].status,'approved');
  assert.equal(W.view(s,credentials.teams[0].members[0].token).teamCapital.resolutions[0].status,'approved');
  assert.equal(W.view(s,credentials.host).transactions.capital.resolutions['17D-RES-T1'].status,'approved');
});

test('17D capital and crisis staging remain host-only and respect year-end restriction',()=>{
  const {state,credentials}=G.create({size:8});
  assert.throws(()=>G.transition(state,credentials.teams[0].members[0].token,{action:'capitalStage',expectedPeriod:1,type:'capitalIncrease',input:{id:'X'}}),{code:'FORBIDDEN'});
  assert.throws(()=>G.transition(state,credentials.host,{action:'crisisStage',expectedPeriod:1,teamId:'T1',type:'repay',input:{id:'X',amount:10}}),/年度末/);
  const s=G.transition(state,credentials.host,{action:'capitalStage',expectedPeriod:1,type:'capitalIncrease',input:{id:'17D-CAP-1',companyId:'T1',investorId:'T2',amount:10,preMoneyValuation:100,resolutionId:'RES-T1'}});
  assert.equal(s.transactions.pending.capitalActions.length,1);
});

test('17D transaction workbench has contract, route-right, capital, crisis and resolution controls',()=>{
  const js=fs.readFileSync(path.join(__dirname,'../public/workspace.js'),'utf8');
  const css=fs.readFileSync(path.join(__dirname,'../public/workspace.css'),'utf8');
  for(const marker of ['contractCreate','contractCounter','contractStageSettlement','routeRightRegister','capitalStage','crisisStage','capitalResolutionPropose','capitalResolutionVote','capitalResolutionClose']) assert.ok(js.includes(marker),`missing UI action ${marker}`);
  assert.ok(js.includes('主持人控制台'));
  assert.ok(js.includes('企业合同与合作'));
  assert.ok(css.includes('RC4.2.0-17D transaction workbench'));
});

test('17D external customer and internal contract examples preserve counterparty distinctions',()=>{
  const js=fs.readFileSync(path.join(__dirname,'../public/workspace.js'),'utf8');
  assert.ok(js.includes('EXT-CUSTOMER-001'));
  assert.ok(js.includes('providerTeamId:team'));
  assert.ok(js.includes('lessorTeamId:team,lesseeTeamId:other'));
  assert.ok(js.includes('sourceSettlementId'));
});


test('17E contract builder exposes structured fields for all six contract types and nested joint-operation shares',()=>{
  const js=fs.readFileSync(path.join(__dirname,'../public/workspace.js'),'utf8');
  const css=fs.readFileSync(path.join(__dirname,'../public/workspace.css'),'utf8');
  for(const type of ['customer_service','vehicle_lease','vehicle_sale','route_right_transfer','joint_operation','equity_transfer']) {
    assert.ok(js.includes(`${type}:[`),`missing structured schema for ${type}`);
  }
  for(const field of ['providerTeamId','vehicleId','routeId','partners.0.teamId','partners.1.revenueShare','sharesPct']) {
    assert.ok(js.includes(`'${field}'`) || js.includes(`"${field}"`),`missing builder field ${field}`);
  }
  assert.ok(js.includes('function syncContractBuilder'));
  assert.ok(js.includes('function setPath'));
  assert.ok(js.includes("syncContractBuilder(f)"));
  assert.ok(css.includes('RC4.2.0-17E structured contract builder'));
});
