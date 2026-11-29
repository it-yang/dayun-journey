'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),W=require('../src/incremental-store'),{createAdminServer}=require('../src/season-admin-http-v5');
test('AUD-28 admin opening template allowlist, identical opening balance, clone freeze and credential isolation',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-opening-')),token=crypto.randomBytes(32).toString('hex'),app=createAdminServer({root,token});const base='http://127.0.0.1:'+await app.listen();
 const req=async(b,k=token)=>{const r=await fetch(base+'/api/seasons',{method:'POST',headers:{authorization:'Bearer '+k,'content-type':'application/json'},body:JSON.stringify(b)});return {status:r.status,body:await r.json()}};
 try{
  a.equal((await req({action:'create',id:'bad',openingScenario:'../custom'})).status,400);
  a.equal((await req({action:'create',id:'bad',openingScenario:'mixed-problem-v1'},'bad')).status,401);
  const b=await req({action:'create',id:'problem',years:5,size:6,openingScenario:'mixed-problem-v1'});a.equal(b.status,200);a.equal(b.body.result.openingScenario,'mixed-problem-v1');
  const s=W.recover(path.join(root,'active/problem/season.json')).state;a.equal(s.league.period,0);a.equal(s.league.history.length,0);a.ok(s.league.teams.every(t=>t.balance.cash===300&&t.balance.debt===2400&&t.vehicles.length===40&&t.balance.balanceDifference===0));
  const copy=await req({action:'clone',source:'problem',id:'copy'});a.equal(copy.status,200);a.equal(copy.body.result.openingScenario,'mixed-problem-v1');a.equal(copy.body.result.parameterHash,b.body.result.parameterHash);
  const old=await req({action:'create',id:'standard',years:5,size:6});a.equal(old.status,200);a.equal(old.body.result.openingScenario,'standard');a.notEqual(old.body.result.parameterHash,b.body.result.parameterHash);
  const creds=id=>JSON.parse(fs.readFileSync(path.join(root,'active',id,'credentials.json'),'utf8'));a.notEqual(creds('problem').host,creds('copy').host);a.ok(!JSON.stringify(b).includes(creds('problem').host));
  a.equal((await req({action:'inspect',id:'problem'})).body.result.totals.fastbusRevenueWan,0);
 }finally{await app.close();fs.rmSync(root,{recursive:true,force:true})}
});
