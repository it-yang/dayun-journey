'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const {createAdminServer}=require('../src/season-admin-http-v5');
test('真实管理HTTP：独立认证、跨源拒绝、创建复制归档恢复及跨赛季比较，无凭证泄露',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-admin-')),token=crypto.randomBytes(32).toString('hex'),app=createAdminServer({root,token});const port=await app.listen();const base='http://127.0.0.1:'+port;
 async function req(b,headers={}){const r=await fetch(base+'/api/seasons',{method:b?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json',...headers},body:b?JSON.stringify(b):undefined});return {status:r.status,body:await r.json()};}
 try{
  const html=await (await fetch(base)).text();a.match(html,/多赛季运营管理/);new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  a.equal((await req(null,{authorization:''})).status,401);a.equal((await req(null,{origin:'http://untrusted.example'})).status,403);
  const created=await req({action:'create',id:'test-one',years:5,size:6,businessWeight:60});a.equal(created.status,200);a.equal(created.body.result.years,5);
  const creds=JSON.parse(fs.readFileSync(path.join(root,'active/test-one/credentials.json'),'utf8'));
  a.equal((await req(null,{authorization:'Bearer '+creds.host})).status,401);
  a.equal((await req({action:'create',id:'../bad',years:5})).status,400);
  a.equal((await req({action:'clone',source:'test-one',id:'test-two'})).status,200);
  const report=await req({action:'compare',ids:['test-one','test-two']});a.equal(report.status,200);a.equal(report.body.result.comparable,true);
  a.equal(report.body.result.seasons[0].totals.fastbusRevenueWan,0);
  a.ok(!JSON.stringify(report).includes(creds.host));a.ok(!JSON.stringify(await req()).includes(creds.host));
  a.equal((await req({action:'archive',id:'test-one'})).body.result.status,'archived');
  a.equal((await req({action:'start',id:'test-one'})).status,400);
  a.equal((await req({action:'restore',id:'test-one'})).body.result.status,'active');
  a.equal((await req({action:'delete',id:'test-one'})).status,400);
 }finally{await app.close();fs.rmSync(root,{recursive:true,force:true});}
});
test('管理台启动停止真实赛局，管理员与比赛凭证不互通，运行锁及重启存档保持',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-admin-live-')),token=crypto.randomBytes(32).toString('hex'),app=createAdminServer({root,token});const base='http://127.0.0.1:'+await app.listen();
 async function req(b){const r=await fetch(base+'/api/seasons',{method:b?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:b?JSON.stringify(b):undefined});return {status:r.status,body:await r.json()};}
 try{
  a.equal((await req({action:'create',id:'live',years:8})).status,200);
  const key=JSON.parse(fs.readFileSync(path.join(root,'active/live/credentials.json'),'utf8')).host;
  let r=await req({action:'start',id:'live'});a.equal(r.status,200);let game='http://127.0.0.1:'+r.body.result.port;
  const request=(key,body)=>fetch(game+(body?'/api/action':'/api/state'),{method:body?'POST':'GET',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
  a.equal((await request(token)).status,401);
  a.equal((await request(key,{action:'event',event:{diesel:1.2},rev:0,expectedPeriod:1})).status,200);
  a.equal((await req({action:'archive',id:'live'})).status,409);a.equal((await req({action:'start',id:'live'})).status,409);
  a.equal((await req()).body.seasons[0].localPort,r.body.result.port);
  a.equal((await req({action:'stop',id:'live'})).status,200);
  r=await req({action:'start',id:'live'});a.equal(r.status,200);game='http://127.0.0.1:'+r.body.result.port;
  a.deepEqual((await (await request(key)).json()).event,{diesel:1.2});
  a.equal((await req({action:'stop',id:'live'})).status,200);
 }finally{await app.close();fs.rmSync(root,{recursive:true,force:true});}
});
