'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../public/workspace-guide-v5');
const s=(host=false)=>({actor:host?{host:true}:{host:false,teamId:'T1',role:'CFO'},period:0,season:{totalQuarters:32},progress:Array.from({length:8},(_,i)=>({id:'T'+(i+1),submitted:false}))});
test('AUD-37 host and member receive distinct instructions and parameters on allowed modules',()=>{for(const page of G.pages){const h=G.getGuide(s(true),page),m=G.getGuide({...s(),innovationEnabled:true},page);if(h){a.match(h.title,/主持人/);a.ok(h.parameters);a.equal(h.steps.length,4);}if(m){a.match(m.title,/参赛/);a.ok(m.parameters);a.match(m.role,/现金/);}}a.equal(G.getGuide(s(),'screen'),null);a.equal(G.getGuide(s(true),'dispatch'),null);a.equal(G.getGuide(s(),'innovation'),null);a.equal(G.getGuide(s(),'unknown'),null);});
test('AUD-37 guidance distinguishes pre-submit, submitted, host-ready and completed season',()=>{const p=s(),h=s(true);a.match(G.getGuide(p,'home').next,/尚未提交/);p.progress[0].submitted=true;a.match(G.getGuide(p,'home').next,/已提交/);a.match(G.getGuide(h,'home').next,/0\/8/);h.progress.forEach(t=>t.submitted=true);a.match(G.getGuide(h,'home').next,/八组均已提交/);p.period=32;a.match(G.getGuide(p,'home').next,/已结束/);});
test('AUD-37 fastbus and financial explanations preserve independent ticket and accounting boundaries',()=>{a.match(G.getGuide(s(),'business').parameters,/快巴独立票务/);a.match(G.getGuide(s(),'finance').parameters,/分母无效/);a.match(G.getGuide(s(true),'trade').parameters,/暂存不是已入账/);a.match(G.getGuide(s(),'governance').parameters,/门槛以本场页面为准/);});
test('AUD-37 guidance is read-only, does not expose credentials or private fields',()=>{const p={...s(),token:'SECRET_TOKEN',own:{private:'SECRET_PRIVATE'}};const before=JSON.stringify(p);const g=G.getGuide(p,'home');a.equal(JSON.stringify(p),before);a.ok(!JSON.stringify(g).includes('SECRET'));});

test('AUD-37 host governance guidance never asks host to act as player',()=>{a.match(G.getGuide(s(true),'governance').instruction,/不代替参赛人员/);a.match(G.getGuide(s(),'governance').instruction,/CEO发起提案/);});
test('AUD-37 invalid or duplicate progress does not imply readiness or season completion',()=>{const h=s(true);h.progress=Array.from({length:8},()=>({id:'T1',submitted:true}));a.match(G.getGuide(h,'home').next,/未核实/);h.period=32;a.match(G.getGuide(h,'home').next,/未核实/);const p=s();p.actor.teamId='T9';a.match(G.getGuide(p,'home').next,/未核实/);});


test('AUD37 own-team approval guidance distinguishes CEO submit, member voting and recusal',()=>{
 const p=s();p.own={decisionGuide:{period:1,stage:'voting',approvals:3,minimum:5,missingRequired:1,myBallot:'not_cast'}};
 a.match(G.getGuide(p,'home').next,/自主表决/);p.own.decisionGuide.myBallot='recused';a.match(G.getGuide(p,'home').next,/已回避/);
 p.own.decisionGuide={period:1,stage:'approval_ready',approvals:5,minimum:5,missingRequired:0,myBallot:'approved'};
 a.match(G.getGuide(p,'home').next,/等待CEO提交/);p.actor.role='CEO';a.match(G.getGuide(p,'home').next,/由CEO提交/);
 p.own.decisionGuide.missingRequired=1;a.match(G.getGuide(p,'home').next,/未核实/);
 p.own.decisionGuide={period:1,stage:'exited'};a.match(G.getGuide(p,'home').next,/退出经营/);p.progress[0].submitted=true;a.match(G.getGuide(p,'home').next,/退出经营/);
});
