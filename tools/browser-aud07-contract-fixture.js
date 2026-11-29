'use strict';
const fs=require('fs'),path=require('path'),{createGovernanceServer}=require('../governance-server'),F=require('../src/finance'),L=require('../src/league'),T=require('../src/quarterly-transactions');
const kind=process.env.DAYUN_SCENARIO, dir=process.env.DAYUN_GOV_DIR;
const config=structuredClone(require('../config/league.json'));
const crisis={repay:[1000,5000],rescue:[10000,12000],convert:[3000,5000],haircut:[10000,12000]};
if(crisis[kind])config.creditLimitWan=crisis[kind][1];if(kind==='liquidateCompany')config.receivableRatio=0;
const app=createGovernanceServer({config,...(process.env.DAYUN_AUD07_PERSIST==='1'?{savePath:path.join(dir,'aud07-season.json')}: {})}),s=app.getState(),t=s.league.teams[0];
if(['transferShares','acquireShares','equity_transfer'].includes(kind)){t.balance.investments=50;t.balance.shareCapital+=50;t.balance=F.normalizeBS(t.balance);s.transactions=T.create(s.league);s.transactions.capitalState.companies.T1.investmentsIn.T3=50;s.transactions.capitalState.capTables.T3={companyId:'T3',holders:[{holderId:'T1',sharesPct:100}],revision:1,history:[]};s.transactions.capTables.T3={companyId:'T3',holders:[{teamId:'T1',sharesPct:100}],revision:1,history:[]};}
if(crisis[kind]){t.balance.debt=crisis[kind][0];const eq=t.balance.totalAssets-t.balance.debt;t.balance.shareCapital=Math.max(0,eq);t.balance.retainedEarnings=Math.min(0,eq);t.balance=F.normalizeBS(t.balance);s.transactions=T.create(s.league);}
const forecast=L.runQuarter(s.league,Object.values(s.teams).map(t=>t.draft),{});const p=forecast.teams[0];const b=forecast.history.at(-1).rows.find(r=>r.teamId==='T1').byBusiness.find(b=>b.id==='provincial_route');fs.writeFileSync(path.join(dir,'joint.json'),JSON.stringify({grossRevenue:b.revenueWan,directCost:b.costWan}));fs.writeFileSync(path.join(dir,'proceeds.json'),JSON.stringify(p.balance.totalAssets-p.balance.cash));
app.server.listen(Number(process.env.DAYUN_TEST_PORT||8790),'127.0.0.1',()=>fs.writeFileSync(path.join(dir,'credentials.json'),JSON.stringify(app.credentials),{mode:0o600}));
