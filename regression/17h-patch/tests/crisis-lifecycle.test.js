'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Crisis = require('../src/crisis-lifecycle');

const policy = {minCash:100,minNetAssets:50,minDscr:1.2,maxOverdueDebt:0,minOperatingCashFlow:0,consecutiveQuarters:2};
const healthy = {cash:180,netAssets:100,dscr:1.5,overdueDebt:0,operatingCashFlow:20};
const risk = ['现金流连续两个季度为负','短期债务集中到期'];
function toWatch() { return Crisis.transition(Crisis.createState({teamId:'T1',periodId:'Y1Q1'}),'watch',{periodId:'Y1Q1',actorId:'HOST',reason:'触发风险观察',riskSignals:risk}); }
function toProtection() { return Crisis.transition(toWatch(),'protection',{periodId:'Y1Q2',actorId:'HOST',reason:'启动保护期',riskSignals:risk,hostApproved:true}); }
function toRestructuring() { return Crisis.transition(toProtection(),'restructuring',{periodId:'Y1Q4',actorId:'HOST',reason:'批准债务重整方案',hostApproved:true,creditorConsent:true,shareholderResolution:true,contractReviewComplete:true,planId:'PLAN-T1-01',milestones:['现金流恢复','降低有息负债']}); }

test('17H-CRI-01 initial company starts in normal phase', () => {
  const s=Crisis.createState({teamId:'T1',periodId:'Y1Q1'});
  assert.equal(s.phase,'normal');
  assert.deepEqual(s.actions,[]);
});

test('17H-CRI-02 normal to watch requires documented risk signals and actor', () => {
  const s=toWatch();
  assert.equal(s.phase,'watch');
  assert.equal(s.riskSignals.length,2);
  assert.equal(s.audit.length,1);
});

test('17H-CRI-03 watch to protection requires host approval', () => {
  assert.throws(()=>Crisis.transition(toWatch(),'protection',{periodId:'Y1Q2',actorId:'HOST',reason:'保护期',riskSignals:risk}),{code:'CRISIS_EVIDENCE_REQUIRED'});
  assert.equal(toProtection().phase,'protection');
});

test('17H-CRI-04 normal cannot jump directly to restructuring', () => {
  assert.throws(()=>Crisis.transition(Crisis.createState({teamId:'T1'}),'restructuring',{actorId:'HOST',reason:'跳级',hostApproved:true,creditorConsent:true,shareholderResolution:true,contractReviewComplete:true,planId:'P1'}),{code:'CRISIS_TRANSITION_FORBIDDEN'});
});

test('17H-CRI-05 restructuring requires host, creditor, shareholder and contract review evidence', () => {
  assert.throws(()=>Crisis.transition(toProtection(),'restructuring',{periodId:'Y1Q4',actorId:'HOST',reason:'重整',hostApproved:true,creditorConsent:true,shareholderResolution:true,planId:'P1'}),{code:'CRISIS_EVIDENCE_REQUIRED'});
  assert.equal(toRestructuring().phase,'restructuring');
});

test('17H-CRI-06 rescue is explicit and cannot be triggered automatically', () => {
  const s=toProtection();
  assert.equal(s.actions.length,0);
  assert.throws(()=>Crisis.stageAction(s,{id:'R1',type:'rescue',amount:50,hostApproved:true,shareholderResolution:true}),{code:'CRISIS_EVIDENCE_REQUIRED'});
  const next=Crisis.stageAction(s,{id:'R1',type:'rescue',amount:50,hostApproved:true,shareholderResolution:true,rescueFundApproved:true,actorId:'HOST'});
  assert.equal(next.actions[0].status,'approved_pending_settlement');
});

test('17H-CRI-07 action settlement requires balance-sheet, ledger and journal evidence', () => {
  const s=Crisis.stageAction(toRestructuring(),{id:'D2E1',type:'debt_to_equity',amount:80,hostApproved:true,creditorConsent:true,shareholderResolution:true,actorId:'HOST'});
  assert.throws(()=>Crisis.settleAction(s,'D2E1',{settlementId:'S1',balanceSheetBalanced:true,ledgerBalanced:true,journalIds:[]}),{code:'CRISIS_JOURNAL_REQUIRED'});
  const done=Crisis.settleAction(s,'D2E1',{settlementId:'S1',periodId:'Y1Q4',balanceSheetBalanced:true,ledgerBalanced:true,journalIds:['J1','J2']});
  assert.equal(done.actions[0].status,'settled');
});

test('17H-CRI-08 recovery is blocked while any restructuring action is unsettled', () => {
  const s=Crisis.stageAction(toRestructuring(),{id:'H1',type:'haircut',amount:30,hostApproved:true,creditorConsent:true,actorId:'HOST'});
  assert.throws(()=>Crisis.transition(s,'recovery',{periodId:'Y2Q1',actorId:'HOST',reason:'申请恢复',metrics:healthy,policy}),{code:'CRISIS_ACTIONS_OUTSTANDING'});
});

test('17H-CRI-09 recovery requires all configurable financial thresholds', () => {
  const s=toRestructuring();
  assert.throws(()=>Crisis.transition(s,'recovery',{periodId:'Y2Q1',actorId:'HOST',reason:'恢复',metrics:{...healthy,dscr:0.8},policy}),{code:'CRISIS_RECOVERY_NOT_MET'});
  const next=Crisis.transition(s,'recovery',{periodId:'Y2Q1',actorId:'HOST',reason:'恢复',metrics:healthy,policy});
  assert.equal(next.phase,'recovery');
  assert.equal(next.recovery.consecutiveQuarters,1);
});

test('17H-CRI-10 recovery probation must pass consecutive quarters before returning to normal', () => {
  let s=Crisis.transition(toRestructuring(),'recovery',{periodId:'Y2Q1',actorId:'HOST',reason:'恢复观察',metrics:healthy,policy});
  const q2=Crisis.recordRecoveryQuarter(s,{periodId:'Y2Q2',metrics:healthy,policy,actorId:'HOST'});
  s=q2.state;
  assert.equal(s.recovery.consecutiveQuarters,2);
  const normal=Crisis.transition(s,'normal',{periodId:'Y2Q3',actorId:'HOST',reason:'恢复正常经营',metrics:healthy,policy});
  assert.equal(normal.phase,'normal');
});

test('17H-CRI-11 failed recovery quarter resets probation instead of auto-rescuing', () => {
  let s=Crisis.transition(toRestructuring(),'recovery',{periodId:'Y2Q1',actorId:'HOST',reason:'恢复观察',metrics:healthy,policy});
  const q2=Crisis.recordRecoveryQuarter(s,{periodId:'Y2Q2',metrics:{...healthy,cash:10},policy,actorId:'HOST'});
  assert.equal(q2.passed,false);
  assert.equal(q2.state.recovery.consecutiveQuarters,0);
  assert.equal(q2.state.phase,'recovery');
});

test('17H-CRI-12 liquidation requires insolvency/plan failure, host approval, contract and claims review', () => {
  const s=toProtection();
  assert.throws(()=>Crisis.transition(s,'liquidation',{periodId:'Y2Q4',actorId:'HOST',reason:'清算',hostApproved:true,insolvencyConfirmed:true}),{code:'CRISIS_EVIDENCE_REQUIRED'});
  const next=Crisis.transition(s,'liquidation',{periodId:'Y2Q4',actorId:'HOST',reason:'重整失败后清算',hostApproved:true,planFailed:true,contractReviewComplete:true,claimsReconciled:true});
  assert.equal(next.phase,'liquidation');
});

test('17H-CRI-13 exit requires zero assets/equity, settled claims, closed contracts and released route rights', () => {
  const s=Crisis.transition(toProtection(),'liquidation',{periodId:'Y2Q4',actorId:'HOST',reason:'依法清算',hostApproved:true,insolvencyConfirmed:true,contractReviewComplete:true,claimsReconciled:true});
  assert.throws(()=>Crisis.transition(s,'exited',{periodId:'Y3Q1',actorId:'HOST',reason:'退出',liquidationSettled:true,allClaimsSettled:true,contractsClosed:true,routeRightsReleased:true,closingEquity:10,closingAssets:0}),{code:'CRISIS_EXIT_EQUITY_NOT_ZERO'});
  const out=Crisis.transition(s,'exited',{periodId:'Y3Q1',actorId:'HOST',reason:'清算完成退出',liquidationSettled:true,allClaimsSettled:true,contractsClosed:true,routeRightsReleased:true,closingEquity:0,closingAssets:0});
  assert.equal(out.phase,'exited');
});

test('17H-CRI-14 exited is terminal', () => {
  const s=Crisis.transition(toProtection(),'liquidation',{periodId:'Y2Q4',actorId:'HOST',reason:'清算',hostApproved:true,insolvencyConfirmed:true,contractReviewComplete:true,claimsReconciled:true});
  const out=Crisis.transition(s,'exited',{periodId:'Y3Q1',actorId:'HOST',reason:'退出',liquidationSettled:true,allClaimsSettled:true,contractsClosed:true,routeRightsReleased:true,closingEquity:0,closingAssets:0});
  assert.throws(()=>Crisis.transition(out,'normal',{periodId:'Y3Q2',actorId:'HOST',reason:'恢复'}),{code:'CRISIS_TRANSITION_FORBIDDEN'});
});

test('17H-CRI-15 duplicate crisis action IDs and negative amounts are rejected', () => {
  const s=Crisis.stageAction(toProtection(),{id:'RP1',type:'repay',amount:20,hostApproved:true,creditorConsent:true,actorId:'HOST'});
  assert.throws(()=>Crisis.stageAction(s,{id:'RP1',type:'repay',amount:10,hostApproved:true,creditorConsent:true}),{code:'CRISIS_ACTION_DUPLICATE'});
  assert.throws(()=>Crisis.stageAction(toProtection(),{id:'RP2',type:'repay',amount:-1,hostApproved:true,creditorConsent:true,actorId:'HOST'}),{code:'CRISIS_ACTION_AMOUNT_INVALID'});
});

test('17H-CRI-16 failed transition leaves original state unchanged', () => {
  const s=toProtection();
  const before=structuredClone(s);
  assert.throws(()=>Crisis.transition(s,'restructuring',{periodId:'Y1Q4',actorId:'HOST',reason:'缺少审批',hostApproved:true}),{code:'CRISIS_EVIDENCE_REQUIRED'});
  assert.deepEqual(s,before);
});


test('17H-CRI-17 cash-affecting repay/rescue actions require cash-flow reconciliation evidence', () => {
  const s=Crisis.stageAction(toProtection(),{id:'RP-CF',type:'repay',amount:20,hostApproved:true,creditorConsent:true,actorId:'HOST'});
  assert.throws(()=>Crisis.settleAction(s,'RP-CF',{settlementId:'S-CF',balanceSheetBalanced:true,ledgerBalanced:true,journalIds:['J-CF']}),{code:'CRISIS_EVIDENCE_REQUIRED'});
  const out=Crisis.settleAction(s,'RP-CF',{settlementId:'S-CF',balanceSheetBalanced:true,ledgerBalanced:true,cashFlowBalanced:true,journalIds:['J-CF']});
  assert.equal(out.actions[0].status,'settled');
});

test('17H-CRI-18 recovery probation must use consecutive quarters', () => {
  const s=Crisis.transition(toRestructuring(),'recovery',{periodId:'Y2Q1',actorId:'HOST',reason:'恢复观察',metrics:healthy,policy});
  assert.throws(()=>Crisis.recordRecoveryQuarter(s,{periodId:'Y2Q3',metrics:healthy,policy,actorId:'HOST'}),{code:'CRISIS_RECOVERY_PERIOD_NOT_CONSECUTIVE'});
});

test('17H-CRI-19 recovery thresholds cannot be relaxed mid-probation', () => {
  const s=Crisis.transition(toRestructuring(),'recovery',{periodId:'Y2Q1',actorId:'HOST',reason:'恢复观察',metrics:healthy,policy});
  const relaxed={...policy,minCash:1};
  assert.throws(()=>Crisis.recordRecoveryQuarter(s,{periodId:'Y2Q2',metrics:healthy,policy:relaxed,actorId:'HOST'}),{code:'CRISIS_RECOVERY_POLICY_CHANGED'});
});

test('17H-CRI-20 watch phase may return to normal only after supplied consecutive healthy quarters', () => {
  const s=toWatch();
  assert.throws(()=>Crisis.transition(s,'normal',{periodId:'Y2Q1',actorId:'HOST',reason:'恢复',metrics:healthy,policy,observedHealthyQuarters:1}),{code:'CRISIS_RECOVERY_PROBATION_INCOMPLETE'});
  const out=Crisis.transition(s,'normal',{periodId:'Y2Q1',actorId:'HOST',reason:'连续指标恢复',metrics:healthy,policy,observedHealthyQuarters:2});
  assert.equal(out.phase,'normal');
});


test('17H-CRI-21 recovery cannot be approved using a relaxed threshold at final transition', () => {
  const s=Crisis.transition(toRestructuring(),'recovery',{periodId:'Y2Q1',actorId:'HOST',reason:'恢复观察',metrics:healthy,policy});
  const relaxed={...policy,minDscr:0.1};
  assert.throws(()=>Crisis.transition(s,'normal',{periodId:'Y2Q2',actorId:'HOST',reason:'绕过恢复阈值',metrics:healthy,policy:relaxed}),{code:'CRISIS_RECOVERY_POLICY_CHANGED'});
});
