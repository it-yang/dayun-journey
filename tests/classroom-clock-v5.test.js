'use strict';
const test=require('node:test'),a=require('node:assert/strict'),C=require('../src/classroom-clock-v5'),G=require('../src/governance'),V=require('../src/v5-integration'),L=require('../src/league'),T=require('../src/teaching');
const b=(command,extra={})=>({action:'classroomClock',command,confirm:true,expectedPeriod:1,...extra});
test('AUD-04 classroom clock: deterministic start pause resume expire reset; no automatic settlement',()=>{
 const s={league:{period:0,config:{years:5}}};const now=1000000;
 a.equal(C.current(s,now).status,'idle');s.v5ClassroomClock=C.change(s,b('start',{minutes:5}),now);a.equal(C.current(s,now+60000).remainingMs,240000);
 s.v5ClassroomClock=C.change(s,b('pause'),now+60000);a.equal(C.current(s,now+900000).remainingMs,240000);
 s.v5ClassroomClock=C.change(s,b('resume'),now+900000);a.equal(C.current(s,now+1140000).status,'expired');a.equal(s.league.period,0);
 a.equal(C.change(s,b('reset'),now+1140000),null);a.throws(()=>C.change(s,b('start',{minutes:121}),now+1140000));a.throws(()=>C.change(s,b('start',{minutes:1,expectedPeriod:2}),now+1140000));
 s.league.period=1;a.equal(C.current(s,now+1140000).status,'idle');s.league.period=20;a.equal(C.current(s,now+1140000).status,'finished');a.throws(()=>C.change(s,b('start',{minutes:1}),now+1140000));
});
test('AUD-04 classroom clock: real V5 host authorization revision and persistable state; learner read-only',()=>{
 let {state:s,credentials:c}=G.create();const learner=c.teams[0].members[0].token;
 a.throws(()=>V.transition(s,c.host,{...b('start',{minutes:5}),rev:s.rev}));s=V.transition(s,c.host,{action:'lockDifficulty',mode:'strategic',rev:s.rev});
 const before=L.hash(s);a.throws(()=>V.transition(s,learner,{...b('start',{minutes:5}),rev:s.rev}));a.equal(L.hash(s),before);
 const old=s.rev;s=V.transition(s,c.host,{...b('start',{minutes:5}),rev:s.rev});a.equal(s.rev,old+1);a.equal(s.league.period,0);a.equal(s.audit.at(-1).action,'v5:classroomClock');a.equal(V.view(s,learner,{kind:'clock'}).status,'running');
 a.throws(()=>V.transition(s,c.host,{...b('pause'),rev:old}));s=V.transition(s,c.host,{...b('pause'),rev:s.rev});a.equal(V.view(JSON.parse(JSON.stringify(s)),learner,{kind:'clock'}).status,'paused');
});
test('AUD-04 teaching view: actual season duration 20/32/40, no hardcoded 32',()=>{
 for(const years of [5,8,10]){const {state:s,credentials:c}=G.create({config:{...structuredClone(require('../config/league.json')),years}});const view=T.view(s,c.host);a.equal(view.seasonYears,years);a.equal(view.totalQuarters,years*4);}
});
