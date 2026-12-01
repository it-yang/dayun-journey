'use strict';const test=require('node:test'),a=require('node:assert/strict'),F=require('../src/fairness-v5');
const hashes={parameterHash:'a'.repeat(64),scoringHash:'b'.repeat(64),engineHash:'c'.repeat(64)};
const plan=(years=8,scenarios=[{id:'baseline',events:{}}],seeds=[17])=>F.makePlan({years,scenarios,seeds,...hashes});
const all=[...F.core,'provincial_route','intercity_express','county_route','tourism_route','digital_mobility_platform'];
function result(r,score=(x,i)=>80){return {runId:r.id,...hashes,planHash:r.planHash,completedPeriods:r.years*4,teams:r.assignment.map((x,i)=>({...x,score:score(x,i),profitWan:10,cashWan:100,status:'active',businesses:Object.fromEntries(all.map(id=>[id,{revenueWan:10,contributionWan:2,servedUnits:100}])),ticketRevenueWan:60,newBusinessRevenueWan:50,revenueWan:110,fastbusIncludedInNewBusiness:false}))}}
const complete=(p,fn)=>p.runs.map(r=>result(r,fn));
for(const y of [5,8,10])test(`${y}年完整轮换矩阵，每策略每座次每场景种子一次`,()=>{const p=plan(y,[{id:'a',events:{}},{id:'b',events:{1:{demand:.8}}}],[17,43,91]);a.equal(p.runs.length,48);for(const s of F.ids)for(const t of F.seats)a.equal(p.runs.filter(r=>r.assignment.some(x=>x.seat===t&&x.strategy===s)).length,6);a.equal(F.analyze(p,complete(p)).balancedRuns,48)});
test('固定赢家暴露优势策略与无获胜路径',()=>{const p=plan(),r=F.analyze(p,complete(p,x=>x.strategy==='balanced'?90:80));a.ok(r.issues.includes('WIN_CONCENTRATION'));a.ok(r.issues.includes('NO_OBSERVED_WIN_PATH'));a.equal(r.metrics.find(x=>x.strategy==='balanced').winShare,100)});
test('同分共享冠军积分，不按组号决胜',()=>{const p=plan(),r=F.analyze(p,complete(p));a.equal(r.status,'SCREEN_PASS');a.ok(r.metrics.every(x=>x.winShare===12.5));a.equal(r.metrics.reduce((s,x)=>s+x.winCredits,0),8)});
test('座位效应独立检测',()=>{const p=plan(),r=F.analyze(p,complete(p,(x,i)=>80+i));a.ok(r.issues.includes('SEAT_SENSITIVITY'))});
test('部分区块不计入均衡统计',()=>{const p=plan(8,[{id:'a',events:{}},{id:'b',events:{}}]),r=F.analyze(p,complete(p).slice(0,15));a.equal(r.balancedRuns,8);a.equal(r.status,'INCOMPLETE')});
test('重复记录拒绝',()=>{const p=plan(),r=result(p.runs[0]);a.throws(()=>F.analyze(p,[r,r]),/duplicate/)});
test('未知记录拒绝',()=>{const p=plan(),r=result(p.runs[0]);r.runId='x';a.throws(()=>F.analyze(p,[r]),/unexpected/)});
test('版本指纹不一致拒绝',()=>{const p=plan(),r=result(p.runs[0]);r.engineHash='x';a.throws(()=>F.analyze(p,[r]),/hash mismatch/)});
test('赛季中断拒绝',()=>{const p=plan(),r=result(p.runs[0]);r.completedPeriods=30;a.throws(()=>F.analyze(p,[r]),/incomplete season/)});
test('座次和策略篡改拒绝',()=>{const p=plan(),r=result(p.runs[0]);r.teams[0].strategy='focused';a.throws(()=>F.analyze(p,[r]),/assignment/)});
test('快巴不得漏项',()=>{const p=plan(),r=result(p.runs[0]);delete r.teams[0].businesses.fastbus;a.throws(()=>F.analyze(p,[r]),/11 businesses/)});
test('快巴不得重复归入新业务收入',()=>{const p=plan(),r=result(p.runs[0]);r.teams[0].fastbusIncludedInNewBusiness=true;a.throws(()=>F.analyze(p,[r]),/duplicate/)});
test('收入勾稽失败拒绝',()=>{const p=plan(),r=result(p.runs[0]);r.teams[0].ticketRevenueWan=80;a.throws(()=>F.analyze(p,[r]),/reconciliation/)});
test('退出企业不获奖',()=>{const p=plan(),rs=complete(p,x=>x.strategy==='balanced'?100:80);for(const r of rs)r.teams.find(t=>t.strategy==='balanced').status='exited';const out=F.analyze(p,rs);a.equal(out.metrics[0].winShare,0);a.equal(out.metrics[0].exits,8)});
test('全部退出不强发冠军',()=>{const p=plan(),rs=complete(p);for(const r of rs)for(const t of r.teams)t.status='exited';const out=F.analyze(p,rs);a.equal(out.noWinner,8);a.ok(out.issues.includes('NO_ELIGIBLE_WINNER'))});
test('赛前计划防修改',()=>{const p=plan();p.runs[0].assignment.reverse();a.throws(()=>F.analyze(p,[]),/plan changed/)});
test('非法事件或种子拒绝',()=>{a.throws(()=>plan(8,[{id:'a',events:{1:{diesel:0}}}]));a.throws(()=>plan(8,[{id:'a',events:{}}],[1,1]))});
test('适配器失败保留，不补造结果',async()=>{const p=plan();const r=await F.replay(p,run=>{if(run.rotation===7)throw Error('interrupted');return result(run)});a.equal(r.results.length,7);a.equal(r.failures.length,1);a.equal(r.report.status,'INCOMPLETE');a.equal(r.report.balancedRuns,0)});
test('缺少真实适配器不能执行',async()=>{await a.rejects(F.replay(plan(),null),/adapter required/)});
test('全部空结果不能通过',()=>{a.equal(F.analyze(plan(),[]).status,'INCOMPLETE')});
test('actual quarterly rounding evidence reconciles exactly and rejects disguised revenue',()=>{const p=plan(5),r=result(p.runs[0]),t=r.teams[0];t.revenueWan=110.04;t.revenueRoundingWan=.04;t.quarterRevenueReconciliation=Array.from({length:20},(_,i)=>({period:i+1,statementWan:5.5+(i<4?.01:0),businessWan:5.5,roundingWan:i<4?.01:0}));a.doesNotThrow(()=>F.validateResult(p.runs[0],r));t.quarterRevenueReconciliation[0].roundingWan=.02;a.throws(()=>F.validateResult(p.runs[0],r),/reconciliation/);});


test('AUD-22 revenue class transfer cannot hide behind unchanged aggregate revenue',()=>{
 const p=plan(5),r=result(p.runs[0]),t=r.teams[0];
 a.doesNotThrow(()=>F.validateResult(p.runs[0],r));
 t.ticketRevenueWan=50;t.newBusinessRevenueWan=60;
 a.throws(()=>F.validateResult(p.runs[0],r),/reconciliation/);
 t.ticketRevenueWan=59.99;t.newBusinessRevenueWan=50.01;
 a.throws(()=>F.validateResult(p.runs[0],r),/reconciliation/);
});
