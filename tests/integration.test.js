'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
test('capital demo completes capital increase, control acquisition and debt restructuring',()=>{
  const r=spawnSync(process.execPath,[path.join(__dirname,'../examples/demo-run.js')],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  const d=JSON.parse(r.stdout);
  assert.equal(d.audit.ok,true);
  assert.equal(d.capitalIncrease.newSharesPct,20);
  assert.equal(d.merger.controlAcquired,true);
  assert.equal(d.merger.postDealBuyerOwnershipPct,55);
  assert.equal(d.merger.targetDebtUnchanged,true);
  assert.equal(d.debtRestructure.remainingPrincipal,50);
  assert.ok(d.journalCount>=5);
});
test('capital demo produces a control-consolidation teaching view with explicit scope limit',()=>{
  const r=spawnSync(process.execPath,[path.join(__dirname,'../examples/demo-run.js')],{encoding:'utf8'});
  const d=JSON.parse(r.stdout);
  assert.equal(d.merger.group.controlledSubsidiaryCount,1);
  assert.match(d.merger.group.disclaimer,/尚未执行/);
});
