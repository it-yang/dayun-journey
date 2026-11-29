'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),V=require('../src/v5-integration'),T=require('../src/talent-v5'),E=require('../src/external-competition-v5'),C=require('../src/customer-market-v5'),R=require('../tools/calibration-rc8');
test('AUD-13/14 cohort external diversion conserves shared capacity and downstream remaining demand',()=>{
 const mix=[{id:'budget',share:.5,priceSensitivity:5,serviceSensitivity:0},{id:'service',share:.5,priceSensitivity:0,serviceSensitivity:5}];
 const line={id:'L',region:'R',customer:'P',share:1,externalCompetition:{cohortChoice:true,priceSensitivity:1,timeSensitivity:0,serviceSensitivity:1,roadMinutes:60,modes:{rail:{share:.5,priceIndex:.5,minutes:60,service:.5,priceResponse:0,quarterCapacity:30}}}};
 const seg={region:'R',customer:'P',share:1,customerMix:mix};
 const p=E.demand(100,[seg],[line],[]).segments[0].lineDemand[0];a.equal(p.external,30);a.equal(p.available,70);a.equal(p.externalByMode.rail,30);a.equal(p.cohortAvailable.reduce((n,c)=>n+c.gross,0),100);a.ok(p.cohortAvailable[0].external>p.cohortAvailable[1].external);
 for(const x of p.cohortAvailable)a.equal(x.gross,x.available+x.external);
 const cohorts=C.cohorts([{...p,region:'R',customer:'P',customerMix:mix}]);a.deepEqual(cohorts.map(x=>x.demand),p.cohortAvailable.map(x=>x.available));
 a.throws(()=>C.cohorts([{...p,available:71,region:'R',customer:'P',customerMix:mix}]),/守恒/);
 const old=E.demand(100,[seg],[{...line,externalCompetition:{...line.externalCompetition,cohortChoice:false}}],[]);a.equal(old.segments[0].lineDemand[0].cohortAvailable,undefined);
});
test('AUD-13/14 real quarterly engine opt-in preserves line/pool conservation and independent fastbus',()=>{
 const cfg=R.config();for(const line of cfg.lineMarketPolicy.pools.short_trip_shared)line.externalCompetition.cohortChoice=true;
 const s=L.initial(cfg),next=require('../src/quarterly-transactions').settle(require('../src/quarterly-transactions').create(s),s,L.plans(s,1,'equal'),{}).league,h=next.history[0],p=h.pools.find(x=>x.poolId==='short_trip_shared');
 a.ok(p.lines.every(l=>l.cohortAvailable&&l.customerResults));for(const l of p.lines){a.equal(l.gross,l.external+l.served+l.unmet);a.equal(l.cohortAvailable.reduce((n,x)=>n+x.external,0),l.external);a.equal(l.customerResults.reduce((n,x)=>n+x.available,0),l.available);for(const x of l.customerResults)a.equal(x.available,x.served+x.unmet);}
 a.equal(p.gross,p.external+p.served+p.unmet);for(const r of h.rows){a.equal(r.byBusiness.filter(b=>b.id==='fastbus').length,1);a.equal(r.financialCloseAudit.status,'reconciled');}
});
test('AUD-17 private self-report role suggestions do not assign roles or reveal another member',()=>{
 let {state:s,credentials:c}=G.create({size:6});const k=c.teams[0].members[0].token,other=c.teams[0].members[1].token,h=L.hash(s.league),members=L.hash(s.teams);
 a.equal(T.view(s,k).roleSuggestions,null);s=T.transition(s,k,{action:'consent',enabled:true,shareWithHost:false});s=T.transition(s,k,{action:'assessment',phase:'pre',ratings:{strategy:2,finance:5,market:1,operations:3,collaboration:1,reflection:5}});
 const v=T.view(s,k).roleSuggestions;a.equal(v.roles[0].role,'CFO');a.equal(v.roles.length,5);a.ok(!v.roles.some(r=>r.role==='CEO'||r.role==='DIGITAL'));a.equal(T.view(s,other).roleSuggestions,null);a.equal(T.view(s,c.host).shared.length,0);a.equal(T.view(s,c.host).roleSuggestions,undefined);a.equal(L.hash(s.league),h);a.equal(L.hash(s.teams),members);
 s=T.transition(s,k,{action:'consent',enabled:false,shareWithHost:false});a.equal(T.view(s,k).roleSuggestions,null);
});
test('AUD-28 problem enterprise opening template uses official balance and identical eight-team starting conditions',()=>{
 const cfg=require('../config/takeover-mixed-opening.example.json'),normal=G.create().state;let {state:s,credentials:c}=G.create({config:cfg});a.equal(s.league.period,0);a.equal(s.league.history.length,0);a.notEqual(s.league.parameterHash,normal.league.parameterHash);a.equal(s.league.teams.length,8);a.ok(s.league.teams.every(x=>x.balance.cash===300&&x.balance.debt===2400&&x.vehicles.length===40&&x.balance.balanceDifference===0));
 s=V.transition(s,c.host,{action:'lockDifficulty',mode:'strategic',rev:s.rev});const d=V.view(s,c.teams[0].members[0].token,{kind:'diagnosis'});a.equal(d.history,null);a.ok(d.alerts.includes('LEVERAGE_HIGH'));a.equal(d.businesses.filter(x=>x.id==='fastbus').length,1);a.equal(d.businesses.find(x=>x.id==='fastbus').revenueWan,null);
});
