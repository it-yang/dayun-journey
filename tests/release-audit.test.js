'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const audit = require('../config/requirements-audit-17e.json');
const backlog = require('../config/release-backlog-17e.json');
const tx = require('../config/transaction-coverage-17e.json');
const fastbus = require('../config/fastbus-regression-matrix.json');

test('17E audit contains all 47 original requirement IDs with conservative status counts', () => {
  assert.equal(audit.total, 47);
  assert.deepEqual(audit.items.map(x => x.id), Array.from({length:47}, (_,i)=>i+1));
  const counts = audit.items.reduce((a,x)=>(a[x.audit_status]=(a[x.audit_status]||0)+1,a),{});
  assert.deepEqual(counts, {partial:32, not_implemented:14, pending_user:1});
});

test('17E backlog has 36 traceable tasks with dependencies and acceptance criteria', () => {
  assert.equal(backlog.taskCount, 36);
  assert.equal(backlog.tasks.length, 36);
  for (const t of backlog.tasks) {
    assert.ok(t.id && t.title && t.priority && t.status && t.dependency && t.acceptance && t.outcome);
  }
  const p0 = backlog.tasks.filter(x=>x.priority==='P0').length;
  const p1 = backlog.tasks.filter(x=>x.priority==='P1').length;
  const p2 = backlog.tasks.filter(x=>x.priority==='P2').length;
  assert.deepEqual([p0,p1,p2],[19,14,3]);
  assert.deepEqual(backlog.priorityCounts,{P0:19,P1:14,P2:3});
  assert.deepEqual(backlog.statusCounts,backlog.tasks.reduce((a,x)=>(a[x.status]=(a[x.status]||0)+1,a),{}));
});

test('17E transaction coverage distinguishes engine coverage from browser end-to-end coverage', () => {
  assert.equal(tx.summary.transactionTypes,16);
  assert.equal(tx.summary.engineIntegrationCovered,16);
  assert.equal(tx.summary.browserHttpE2ECovered,4);
  assert.equal(tx.summary.browserHttpE2EPending,12);
  assert.equal(tx.items.length,16);
  assert.equal(tx.items.filter(x=>x.uiStatus==='browser_http_bridge_passed').length,4);
  assert.equal(tx.items.filter(x=>x.uiStatus==='browser_http_stage_passed').length,2);
});

test('17E fastbus matrix keeps the five integration/calibration gates visible', () => {
  assert.equal(fastbus.coverageCount,30);
  assert.equal(fastbus.checks.filter(x=>x.status==='candidate_tested').length,25);
  assert.equal(fastbus.checks.filter(x=>x.status==='integration_or_calibration_pending').length,5);
  assert.ok(fs.existsSync(path.join(root,'public','project-audit.html')));
  assert.ok(fs.existsSync(path.join(root,'docs','全量迭代审计与剩余任务清单.md')));
});
