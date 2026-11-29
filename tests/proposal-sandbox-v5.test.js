'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../src/governance'),L=require('../src/league'),S=require('../src/proposal-sandbox-v5'),{createGovernanceServer}=require('../governance-server');
function config(){const c=structuredClone(require('../config/league.json'));c.gates.fastbus=1;return c;}
const fixture=()=>G.create({config:config()});
function request(s,id='T1'){return {kind:'proposal',hypothesis:'通过快巴降价与运力组合检验客流增长',expectedPeriod:s.league.period+1,revision:s.teams[id].revision,patch:{prices:{fastbus:s.league.snapshot.businesses.fastbus.price.minPrice},weights:{fastbus:20}}};}
test('开放式假设、快巴独立收入、三场景和真实状态只读；对手私有草稿与资源隔离',()=>{
 const {state:s,credentials:c}=fixture(),key=c.teams[0].members[0].token,b=request(s),hash=L.hash(s),r=S.compare(s,key,b);
 a.equal(r.readOnly,true);a.equal(r.hypothesis,b.hypothesis);a.equal(L.hash(s),hash);
 a.equal(r.scenarios.length,3);
 for(const x of r.scenarios){a.equal(x.status,'simulated');a.equal(x.balanceDifferenceWan,0);a.equal(x.businesses.length,11);a.deepEqual(x.fastbus,x.businesses.find(y=>y.id==='fastbus'));}
 s.teams.T2.draft.prices.fastbus=99999;s.league.teams[1].balance.cash=99999999;s.league.teams[1].vehicles=[];
 a.deepEqual(S.compare(s,key,b),r);
});
test('拒绝越权、非法价格、旧季度、未知字段与已正式提案；支持非票务业务',()=>{
 const {state:s,credentials:c}=fixture(),key=c.teams[0].members[0].token,member=c.teams[0].members.find(m=>m.role==='HR').token,b=request(s),hash=L.hash(s);
 a.throws(()=>S.compare(s,c.host,b),{code:'FORBIDDEN'});
 a.throws(()=>S.compare(s,member,b),{code:'FORBIDDEN'});
 a.throws(()=>S.compare(s,key,{...b,revision:-1}),{code:'CONFLICT'});
 a.throws(()=>S.compare(s,key,{...b,patch:{prices:{fastbus:999999}}}),/票价越界/);
 a.throws(()=>S.compare(s,key,{...b,patch:{capital:1}}),/经营字段/);
 const biz=Object.keys(s.teams.T1.draft.prices).find(id=>require('../config/business-catalog.json').businesses.some(x=>x.id===id&&x.revenuePolicy!=='ticket_gross'));
 if(biz){const r=S.compare(s,key,{...b,patch:{prices:{[biz]:s.teams.T1.draft.prices[biz]}}});a.equal(r.scenarios[1].status,'simulated');a.ok(r.scenarios[1].businesses.some(x=>x.id===biz));}
 const n=G.transition(s,key,{action:'propose',revision:s.teams.T1.revision,reason:'正式提案'});
 a.throws(()=>S.compare(n,key,b),{code:'CONFLICT'});a.equal(L.hash(s),hash);
});
test('真实HTTP共享限频和认证，开放提案只读及页面入口',async()=>{
 const app=createGovernanceServer({config:config()});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+app.server.address().port,hash=L.hash(app.getState());
 const send=(token,body)=>fetch(url+'/api/ai-simulation',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 try{const key=app.credentials.teams[0].members[0].token,b=request(app.getState()),r=await send(key,b);a.equal(r.status,200);a.equal((await r.json()).readOnly,true);a.equal((await send(key,b)).status,429);a.equal((await send(app.credentials.host,b)).status,403);a.equal((await send('invalid',b)).status,401);a.equal(L.hash(app.getState()),hash);a.match(await (await fetch(url+'/ai')).text(),/proposalSimulate/);}finally{await new Promise(r=>app.server.close(r));}
});
