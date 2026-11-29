'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),G=require('../src/governance'),L=require('../src/league'),W=require('../src/incremental-store'),{manager}=require('../src/season-manager-v5');
function setup(){const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-seasons-'));return {root,m:manager(root),cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};}
function file(root,id,name,status='active'){return path.join(root,status,id,name);}
function keys(root,id){return JSON.parse(fs.readFileSync(file(root,id,'credentials.json'),'utf8'));}
test('创建5/8/10年赛季，独立身份与私有凭证，不覆盖重复ID或非法路径',()=>{
 const {root,m,cleanup}=setup();try{
  for(const years of [5,8,10]){const r=m.create('y'+years,{years,size:6});a.equal(r.years,years);a.equal(r.teams,8);a.equal(r.teamSize,6);a.equal(r.period,0);a.equal(fs.statSync(file(root,r.id,'credentials.json')).mode&0o777,0o600);}
  const c5=keys(root,'y5'),c8=keys(root,'y8'),s8=W.recover(file(root,'y8','season.json')).state;
  a.notEqual(c5.host,c8.host);a.throws(()=>G.authenticate(s8,c5.host),{code:'AUTH'});
  a.throws(()=>G.authenticate(s8,c5.teams[0].members[0].token),{code:'AUTH'});
  a.throws(()=>m.create('y5',{years:5}),/已存在/);a.throws(()=>m.create('../bad',{years:5}),/赛季ID/);a.throws(()=>m.create('bad',{years:7}),/5\/8\/10/);
  a.equal(m.list().length,3);a.ok(!JSON.stringify(m.list()).includes(c5.host));
 }finally{cleanup();}
});
test('真实八组季度结算后模板仅复制参数，归档恢复保留WAL及快巴独立收入',()=>{
 const {root,m,cleanup}=setup();try{
  const config=structuredClone(require('../config/league.json'));config.years=5;config.gates.fastbus=1;
  m.create('source',{config});const c=keys(root,'source'),store=W.open(file(root,'source','season.json'));let s=store.state;
  const commit=n=>{store.commit(n);s=n;};
  for(const t of c.teams){const key=t.members[0].token;commit(G.transition(s,key,{action:'propose',revision:s.teams[t.teamId].revision,reason:'多赛季验证'}));const hash=s.teams[t.teamId].proposal.hash;for(const member of t.members.slice(0,5))commit(G.transition(s,member.token,{action:'vote',hash,approve:true}));commit(G.transition(s,key,{action:'submit',hash}));}
  commit(G.transition(s,c.host,{action:'settle',rev:s.rev}));
  commit(G.transition(s,c.host,{action:'event',event:{diesel:1.2}}));
  const original=L.hash(s),copied=m.clone('source','copy','全新赛季'),n=W.recover(file(root,'copy','season.json')).state;
  a.equal(copied.parameterHash,s.league.parameterHash);a.equal(n.league.period,0);a.equal(n.audit.length,0);a.notEqual(keys(root,'copy').host,c.host);
  a.equal(m.inspect('source').totals.fastbusRevenueWan,L.summary(s.league).annual[0].fastbusRevenueWan);
  a.equal(m.compare(['source','copy']).comparable,false);
  a.equal(m.archive('source').status,'archived');a.throws(()=>m.open('source'),/不可启动/);
  a.equal(L.hash(W.recover(file(root,'source','season.json','archived')).state),original);
  a.equal(m.restore('source').status,'active');a.equal(L.hash(W.recover(file(root,'source','season.json')).state),original);
  a.ok(!JSON.stringify(m.inspect('source')).includes(c.host));
 }finally{cleanup();}
});
test('两个真实HTTP赛局隔离、并发锁、归档期间禁止启动',async()=>{
 const {root,m,cleanup}=setup();let app1,app2;
 const listen=app=>new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const close=app=>new Promise(r=>app.server.close(r));
 async function get(app,key,body){const res=await fetch('http://127.0.0.1:'+app.server.address().port+(body?'/api/action':'/api/state'),{method:body?'POST':'GET',headers:{authorization:'Bearer '+key,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,body:await res.json()};}
 try{
  m.create('one',{years:5});m.create('two',{years:8});const k1=keys(root,'one').host,k2=keys(root,'two').host;
  app1=m.open('one');app2=m.open('two');await Promise.all([listen(app1),listen(app2)]);
  a.equal((await get(app1,k2)).status,401);a.equal((await get(app2,k1)).status,401);
  a.equal((await get(app1,k1,{action:'event',event:{demand:0.8},rev:0,expectedPeriod:1})).status,200);
  a.deepEqual((await get(app2,k2)).body.event,{});
  a.throws(()=>m.archive('one'),/EEXIST/);a.throws(()=>m.open('one'),/EEXIST/);
  a.equal(m.list().filter(x=>x.busy).length,2);
  await close(app1);app1=null;m.archive('one');a.throws(()=>m.open('one'),/不可启动/);m.restore('one');
  app1=m.open('one');await listen(app1);a.deepEqual((await get(app1,k1)).body.event,{demand:0.8});
 }finally{if(app1)await close(app1);if(app2)await close(app2);cleanup();}
});
