const test=require('node:test');
const assert=require('node:assert/strict');
const Season=require('../src/season-format');
const L=require('../src/league');
const G=require('../src/governance');
const C=require('../src/championship');
const D=require('../src/durable-store');
const QT=require('../src/quarterly-transactions');
const F=require('../src/finance');
test('赛制日历支持5/8/10年及四阶段边界',()=>{
  for(const years of [5,8,10]){
    const d=Season.describe(years);
    assert.equal(d.totalQuarters,years*4);
    assert.equal(Season.parsePeriod(d.finalPeriodId,years),years*4);
    assert.equal(Season.periodId(years*4,years),`Y${years}Q4`);
    assert.equal(d.phaseRanges[0].phase,1);
    assert.equal(d.phaseRanges[3].endYear,years);
  }
  assert.equal(Season.phaseForYear(5,5),4);
  assert.equal(Season.phaseForYear(5,10),2);
  assert.throws(()=>Season.config(6),e=>e.code==='SEASON_YEARS_UNSUPPORTED');
});
test('经营联算可分别运行5年20季度和10年40季度',()=>{
  for(const years of [5,10]){
    const config=structuredClone(require('../config/league.json'));config.years=years;
    const state=L.simulate({config,mode:'equal'});
    assert.equal(state.period,years*4);
    assert.equal(state.history.length,years*4);
    assert.equal(state.history.at(-1).periodId,`Y${years}Q4`);
    assert.equal(L.summary(state).annual.length,years);
  }
});
test('冠军预览和存档边界随5年/10年赛制动态变化',()=>{
  for(const years of [5,10]){
    const config=structuredClone(require('../config/league.json'));config.years=years;
    const created=G.create({config}); const state=created.state;
    state.league=L.simulate({config,mode:'equal'});
    for(const t of Object.values(state.teams))t.teamEvaluation=Array.from({length:years},(_,i)=>({year:i+1,ratings:Object.fromEntries(G.dims.map(k=>[k,5]))}));
    const report=C.preview(state);
    assert.equal(report.status,'ready');
    assert.equal(report.period,years*4);
    assert.equal(report.rows.length,8);
    assert.equal(report.rows[0].teamScore,100);
    assert.equal(D.validate(state),state);
    const published=C.publish(state, created.credentials.host, {rev:state.rev});
    assert.equal(published.championship.status,'published');
    assert.equal(published.championship.period,years*4);
  }
});
test('交易、财务期间解析支持Y10Q4并拒绝超出赛制的交易',()=>{
  assert.equal(QT.normalizePeriod(40),'Y10Q4');
  assert.equal(QT.normalizePeriod('Y10Q4'),'Y10Q4');
  const config=structuredClone(require('../config/league.json'));config.years=5;
  const {state}=G.create({config});
  assert.throws(()=>QT.addContract(state.transactions,{id:'OUTSIDE-SEASON',type:'customer_service',proposerId:'T1',counterpartyId:'EXT-1',startPeriod:'Y6Q1',endPeriod:'Y6Q4',terms:{providerTeamId:'T1',customerId:'EXT-1',customerName:'外部客户',businessId:'fastbus',marketPoolId:'short_trip_shared',committedUnits:100,unitPrice:20,penaltyRate:0,defaultThreshold:0}}),e=>e.code==='CONTRACT_PERIOD_OUTSIDE_SEASON');
  const bs={cash:100,shareCapital:100};
  const f=F.buildThreeStatements({periodId:'Y10Q4',opening:bs,income:{revenue:0,directCost:0,operatingExpenses:0,depreciation:0,interestExpense:0,incomeTax:0}});
  assert.equal(f.periodId,'Y10Q4');
});

test('交易存档不允许跨5/8/10年赛制误复用',()=>{
  const c8=structuredClone(require('../config/league.json'));
  const s8=G.create({config:c8}).state;
  const c5=structuredClone(c8);c5.years=5;
  assert.throws(()=>QT.ensure(s8.transactions,L.initial(c5)),e=>e.code==='TRANSACTION_SEASON_MISMATCH');
});

test('AI经营实验默认按所选赛制年限运行',()=>{
  const A=require('../src/advisors');
  for(const years of [5,10]){
    const config=structuredClone(require('../config/league.json'));config.years=years;
    const r=A.experiment({config});
    assert.equal(r.summary.periods,years*4);
  }
});

test('统一工作台公开赛制年限与季度总数，支持5年和10年新赛局配置',()=>{
  const W=require('../src/workspace');
  for(const years of [5,10]){
    const config=structuredClone(require('../config/league.json'));config.years=years;
    const created=G.create({config});
    const view=W.view(created.state,created.credentials.host);
    assert.equal(view.season.years,years);
    assert.equal(view.season.totalQuarters,years*4);
  }
});

test('HTTP工作台在5年赛制下返回正确的赛季边界',async()=>{
  const {createGovernanceServer}=require('../governance-server');
  const config=structuredClone(require('../config/league.json'));config.years=5;
  const app=createGovernanceServer({config});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  try{
    const url=`http://127.0.0.1:${app.server.address().port}/api/workspace`;
    const response=await fetch(url,{headers:{authorization:'Bearer '+app.credentials.host}});
    assert.equal(response.status,200);
    const view=await response.json();
    assert.equal(view.season.years,5);
    assert.equal(view.season.totalQuarters,20);
  }finally{await new Promise(resolve=>app.server.close(resolve));}
});

test('championship refuses incomplete or corrupt scoring evidence without changing valid score rules',()=>{const {state:s,credentials:c}=G.create({config:{...require('../config/league.json'),years:5}});const ids=s.league.teams.map(t=>t.id);s.league.period=20;s.league.history=Array.from({length:20},(_,i)=>({periodId:'Y'+(Math.floor(i/4)+1)+'Q'+(i%4+1),rows:ids.map(teamId=>({teamId,statements:{incomeStatement:{netProfit:10,revenue:100},cashFlow:{operatingCashFlow:12}}}))}));for(const t of s.league.teams){t.balance.totalEquity=100;t.balance.totalAssets=200;s.teams[t.id].teamEvaluation=Array.from({length:5},(_,i)=>({year:i+1,ratings:Object.fromEntries(G.dims.map(k=>[k,3]))}));}const baseline=C.preview(s);assert.equal(baseline.status,'ready');assert.ok(baseline.rows.every(x=>x.totalScore===54&&x.rank===1));const mutations=[x=>x.league.history.pop(),x=>x.league.history[1].periodId='Y1Q1',x=>x.league.history[0].rows[1].teamId='T1',x=>delete x.league.history[0].rows[0].statements.cashFlow.operatingCashFlow,x=>x.league.teams[0].balance.totalEquity=NaN,x=>x.teams.T1.teamEvaluation.push(x.teams.T1.teamEvaluation[0]),x=>x.teams.T1.teamEvaluation[0].ratings[G.dims[0]]=6];for(const mutate of mutations){const x=structuredClone(s);mutate(x);const r=C.preview(x);assert.equal(r.status,'invalid-evidence');assert.equal(r.rows.length,0);assert.equal(C.calculate(x,true).status,'invalid-evidence');assert.throws(()=>C.publish(x,c.host,{rev:x.rev}),/评分证据/);}const missing=structuredClone(s);missing.teams.T1.teamEvaluation.pop();assert.equal(C.preview(missing).status,'awaiting-evaluation');assert.equal(C.preview(missing).missingCount,1);assert.deepEqual(C.preview(s),baseline);});
