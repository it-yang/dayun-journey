'use strict';
const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {createGovernanceServer}=require('../governance-server');
const D=require('../src/durable-store');
const records=[];
for(const size of [6,7,8]) test(`RC4.4: ${size*8} authenticated clients, durable concurrent voting and settlement`,async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rc440-')),savePath=path.join(dir,'season.json');
 const app=createGovernanceServer({size,savePath}),c=app.credentials;
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${app.server.address().port}`,samples={};
 async function request(token,body,endpoint='/api/state',phase='other'){
 const start=performance.now();const r=await fetch(base+(body?'/api/action':endpoint),{method:body?'POST':'GET',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const data=await r.json();(samples[phase]??=[]).push(performance.now()-start);return {status:r.status,data};}
 const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data).slice(0,500));return r.data};
 try{
 const members=c.teams.flatMap(t=>t.members.map(m=>({...m,teamId:t.teamId})));
 const reads=await Promise.all(members.map(m=>request(m.token,undefined,'/api/workspace','workspace')));reads.forEach(ok);
 const collisions=await Promise.all(c.teams.flatMap(t=>[1,2].map(n=>request(t.members[0].token,{action:'edit',revision:0,patch:{service:1+n/10}},undefined,'edit'))));
 for(let i=0;i<8;i++)assert.deepEqual(collisions.slice(i*2,i*2+2).map(r=>r.status).sort(),[200,409]);
 const proposals=(await Promise.all(c.teams.map(t=>request(t.members[0].token,{action:'propose',revision:1,reason:'并发经营验收'},undefined,'propose')))).map(ok);
 const votes=await Promise.all(c.teams.flatMap((t,i)=>t.members.map(m=>request(m.token,{action:'vote',hash:proposals[i].team.proposal.hash,approve:true},undefined,'vote'))));votes.forEach(ok);
 const duplicates=await Promise.all(c.teams.flatMap((t,i)=>[0,1].map(()=>request(t.members[0].token,{action:'submit',hash:proposals[i].team.proposal.hash},undefined,'submit'))));
 for(let i=0;i<8;i++)assert.deepEqual(duplicates.slice(i*2,i*2+2).map(r=>r.status).sort(),[200,409]);
 const rev=app.getState().rev;
 const settlements=await Promise.all([0,1].map(()=>request(c.host,{action:'settle',rev},undefined,'settle')));assert.deepEqual(settlements.map(r=>r.status).sort(),[200,409]);
 const state=app.getState();assert.equal(state.league.period,1);assert.equal(state.reviews.length,1);assert.equal(state.reviews[0].decisions.reduce((n,d)=>n+Object.keys(d.proposal.votes).length,0),size*8);assert.ok(state.league.history[0].rows.every(r=>r.statements.reconciliation.ok));assert.deepEqual(D.read(savePath),JSON.parse(JSON.stringify(state)));
 const after=await Promise.all(members.map(m=>request(m.token,undefined,'/api/workspace','workspace_after')));after.forEach(ok);
 const metrics=Object.fromEntries(Object.entries(samples).map(([k,v])=>{v.sort((a,b)=>a-b);return [k,{count:v.length,p50Ms:Math.round(v[Math.ceil(v.length*.5)-1]),p95Ms:Math.round(v[Math.ceil(v.length*.95)-1]),maxMs:Math.round(v.at(-1))}]}));
 const record={clients:size*8,requests:Object.values(samples).reduce((a,v)=>a+v.length,0),expectedConflicts:17,unexpectedFailures:0,period:state.league.period,metrics};records.push(record);console.log('RC440_METRICS '+JSON.stringify(record));
 }finally{await new Promise(r=>app.server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
});
