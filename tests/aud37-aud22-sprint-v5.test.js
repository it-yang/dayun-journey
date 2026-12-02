'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Trial=require('../tools/fastbus-paired-trial-v5'),Factorial=require('../tools/fastbus-fairness-factorial-v5'),Calibration=require('../tools/calibration-rc8');
test('AUD-22 paired experiment preserves the previous five-year configuration and event schedule',()=>{
 const x=Trial.experiment();
 a.equal(x.profile,'cost-pressure');a.equal(x.periods,20);
 a.deepEqual(x.config,Factorial.variantConfig('combined'));
 a.deepEqual(x.events,Calibration.profiles['cost-pressure'].events);
});
test('AUD-22 paired experiment covers eight and ten year stress profiles without sharing mutable configuration',()=>{
 for(const [id,periods] of [['demand-expansion',32],['prolonged-contraction',40]]){
  const x=Trial.experiment(id),reference=Trial.experiment(id);
  a.equal(x.periods,periods);a.deepEqual(x.events,Calibration.profiles[id].events);
  a.equal(x.config.strategyDecisionProfile,'margin-aware-v1');
  a.ok(x.config.lineMarketPolicy.pools.short_trip_shared.some(l=>l.id==='TEACH-LOCAL-35'));
  a.notEqual(x.config,reference.config);a.notEqual(x.events,reference.events);
  a.notEqual(x.config.lineMarketPolicy,reference.config.lineMarketPolicy);
  x.events[5].demand=999;a.notEqual(reference.events[5].demand,999);
  a.notEqual(Calibration.profiles[id].events[5].demand,999);
 }
 a.throws(()=>Trial.experiment('constructor'),/unknown paired trial profile/);
 a.throws(()=>Trial.execute(8),/rotation/);
});
test('AUD-37 practice panel visibility follows dashboard and projection mode, without modifying practice choices',()=>{
 const source=fs.readFileSync(require.resolve('../public/workspace.js'),'utf8');
 const fn=source.match(/function syncPracticeVisibility\(\)\{[^\n]+\}/)?.[0];a.ok(fn);
 const ids=['practicePanel','investmentPracticePanel','cashPracticePanel'];
 const elements=Object.fromEntries(ids.map(id=>[id,{hidden:false,open:true,value:'unchanged'}]));
 const context={state:{actor:{host:false}},current:'home',projecting:false,$:id=>elements[id]};
 context.document={body:{classList:{contains:()=>context.projecting}}};
 vm.createContext(context);vm.runInContext(fn,context);
 for(const [page,projecting,loggedIn,hidden] of [['home',false,true,false],['finance',false,true,true],['screen',false,true,true],['home',true,true,true],['home',false,false,true],['home',false,true,false]]){
  context.current=page;context.projecting=projecting;context.state=loggedIn?{actor:{host:false}}:null;
  vm.runInContext('syncPracticeVisibility()',context);
  for(const id of ids){a.equal(elements[id].hidden,hidden);a.equal(elements[id].open,true);a.equal(elements[id].value,'unchanged');}
 }
 a.match(source,/function renderGuide\(\)\{syncPracticeVisibility\(\)/);
 a.match(source,/toggle\.setAttribute\('aria-expanded',String\(!box\.hidden\)\)/);
 a.match(source,/target\?\.focus\(\)/);
});
