'use strict';
const test=require('node:test'),a=require('node:assert/strict'),L=require('../src/league'),Q=require('../src/quarterly-transactions'),C=require('../src/capital'),D=require('../src/dividend-preview-v5');
function step(l,tx){return Q.settle(tx,l,L.plans(l,l.period+1,'equal'),{});}
function fixture(){const l=L.initial(),tx=Q.create(l);let r=step(l,tx);for(let i=1;i<4;i++)r=step(r.league,r.transactions);return r;}
const args=(r,amountWan=1)=>({league:r.league,capitalState:r.transactions.capitalState,companyId:'T1',amountWan,capTableRevision:r.transactions.capitalState.capTables.T1.revision});
test('AUD10 dividend preview uses actual quarter close and does not post or change state',()=>{
 const r=fixture(),x=args(r),before=L.hash(r),p=D.preview(x);
 a.equal(p.status,'preview_only');a.equal(p.postingAllowed,false);a.equal(p.amountWan,1);a.deepEqual(p.allocations,[{holderId:'T1',sharesPct:100,amountWan:1,recipientStatus:'founder_identity_unresolved'}]);a.equal(p.projectedCashWan,Math.round((r.league.teams[0].balance.cash-1)*100)/100);a.equal(L.hash(r),before);
});
test('AUD10 actual capital increase supports exact proportional allocation and stale ownership rejection',()=>{
 let r=fixture(),tx=r.transactions;let c=C.proposeResolution(tx.capitalState,{id:'DIV-CAP-RES',companyId:'T1',type:'capital_increase',proposedBy:'T1'});c=C.castVote(c,{resolutionId:'DIV-CAP-RES',holderId:'T1',vote:'yes'});tx.capitalState=C.closeResolution(c,'DIV-CAP-RES');
 Q.stageCapitalAction(tx,'capitalIncrease',{id:'DIV-CAP',companyId:'T1',investorId:'T2',amount:2000,preMoneyValuation:1000,resolutionId:'DIV-CAP-RES'},'Y2Q1');r=step(r.league,tx);
 const x=args(r,1.01),before=L.hash(r),p=D.preview(x);a.equal(p.allocations.find(h=>h.holderId==='T2').amountWan,.67);a.equal(p.allocations.find(h=>h.holderId==='T1').amountWan,.34);a.equal(p.postingAllowed,false);a.throws(()=>D.preview({...x,capTableRevision:x.capTableRevision-1}),{code:'DIVIDEND_STALE'});a.equal(L.hash(r),before);
});
test('AUD10 malformed close, invalid cash or retained-earnings limits and duplicate holders fail closed',()=>{
 const r=fixture(),x=args(r),before=L.hash(r);for(const value of [0,-1,Infinity,NaN,1000000000,.001])a.throws(()=>D.preview({...x,amountWan:value}));
 const invalid=structuredClone(r);invalid.league.history.at(-1).rows[0].statements.balanceSheet.cash+=1;a.throws(()=>D.preview(args(invalid)),{code:'DIVIDEND_CLOSE_UNVERIFIED'});
 const dup=structuredClone(r);dup.transactions.capitalState.capTables.T1.holders.push({holderId:'T1',sharesPct:1});a.throws(()=>D.preview(args(dup)),{code:'DIVIDEND_CAP_TABLE_INVALID'});a.equal(L.hash(r),before);
});

test('AUD10 real HTTP own-company dividend preview is read-only, role-isolated and revision-bound',async()=>{
 const G=require('../src/governance'),{createGovernanceServer}=require('../governance-server');
 const app=createGovernanceServer(),c=app.credentials;
 await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
 try{
  const request=async(key,path,body)=>{const r=await fetch('http://127.0.0.1:'+app.server.address().port+path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+key,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
  const action=async(key,body)=>{const r=await request(key,'/api/action',body);a.equal(r.status,200,JSON.stringify(r.data));return r.data;};
  for(let period=1;period<=4;period++){
   for(const t of c.teams){const k=t.members[0].token,st=await request(k,'/api/state');const p=await action(k,{action:'propose',revision:st.data.team.revision,reason:'dividend preview teaching test'}),hash=p.team.proposal.hash;for(const m of t.members.slice(0,5))await action(m.token,{action:'vote',hash,approve:true});await action(k,{action:'submit',hash});}
   await action(c.host,{action:'settle',rev:app.getState().rev,expectedPeriod:period});
  }
  const key=c.teams[0].members[0].token,cfo=c.teams[0].members.find(m=>m.role==='CFO').token,hr=c.teams[0].members.find(m=>m.role==='HR').token,other=c.teams[1].members[0].token,p='/api/dividend-preview',before=L.hash(app.getState());
  const x=await request(key,p);a.equal(x.status,200);a.equal(x.data.companyId,'T1');a.equal(x.data.period,4);
  const b={amountWan:1,period:x.data.period,rev:x.data.rev,capTableRevision:x.data.capTableRevision};
  for(const k of [key,cfo]){const y=await request(k,p,b);a.equal(y.status,200,JSON.stringify(y.data));a.equal(y.data.companyId,'T1');a.equal(y.data.postingAllowed,false);a.equal(y.data.allocations[0].amountWan,1);}
  for(const k of [hr,c.host]){a.equal((await request(k,p)).status,403);a.equal((await request(k,p,b)).status,403);}
  a.equal((await request(other,p)).data.companyId,'T2');a.equal((await request(other,p,{...b,companyId:'T1'})).status,400);
  a.equal((await request(key,p,{...b,rev:b.rev-1})).status,409);a.equal((await request(key,p,{...b,amountWan:1e9})).status,400);a.equal(L.hash(app.getState()),before);
 }finally{await new Promise(resolve=>app.server.close(resolve));}
});
