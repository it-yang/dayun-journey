'use strict';
// Isolated 8-year teaching experiment. Same formal approvals and ledger, no live room writes.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const G=require('../src/governance'),L=require('../src/league'),Book=require('../src/cumulative-ledger'),R=require('./calibration-rc8');
const [mode,out]=process.argv.slice(2);
a.ok(['reference-default','reference-target','local-default','local-target','local-all-target'].includes(mode)&&out);
const local=mode.startsWith('local-'),target=mode.endsWith('target'),all=mode==='local-all-target';
const config=local?R.localConfig():R.config(8);config.years=8;
const lineId=local?'TEACH-LOCAL-35':'GY-AS';
const lines=config.lineMarketPolicy.pools.short_trip_shared;
a.ok(lines.some(l=>l.id===lineId));
const events={5:{demand:.7},13:{diesel:1.15,gasoline:1.1},21:{demand:.85,operatingCost:1.1},29:{demand:1.1}};
let {state:s,credentials:c}=G.create({config});
const parameterHash=s.league.parameterHash,records=[];
for(let p=1;p<=32;p++){
 if(events[p])s=G.transition(s,c.host,{action:'event',event:events[p]});
 let interventions=0;
 for(const t of c.teams){
  if(s.teams[t.teamId].submitted?.period===p)continue;
  const key=t.members[0].token,lt=s.league.teams.find(x=>x.id===t.teamId),draft=s.teams[t.teamId].draft;
  if(target&&(all||t.teamId==='T1')&&lt.crisisPhase==='normal'&&lt.status!=='exited'){
   const b=s.league.snapshot.businesses.fastbus,price=Math.max(b.price.minPrice,Math.min(b.price.maxPrice,22)),trips=Math.min(4,b.fleet.tripsPerVehiclePerDay);
   const lineWeights={...draft.lineWeights,...Object.fromEntries(lines.map(l=>['fastbus:'+l.id,l.id===lineId?100:0]))};
   const lineTrips={...draft.lineTrips,...Object.fromEntries(lines.map(l=>['fastbus:'+l.id,trips]))};
   const linePrices={...draft.linePrices,...Object.fromEntries(lines.map(l=>['fastbus:'+l.id,price]))};
   s=G.transition(s,key,{action:'edit',revision:s.teams[t.teamId].revision,expectedPeriod:p,patch:{weights:{fastbus:2},prices:{fastbus:price},lineWeights,lineTrips,linePrices}});
   interventions++;
  }
  s=G.transition(s,key,{action:'propose',revision:s.teams[t.teamId].revision,reason:'快巴跨期教学敏感性实验，非真人决策'});
  const hash=s.teams[t.teamId].proposal.hash;
  for(const m of t.members.slice(0,G.voteMinimum(s,s.teams[t.teamId])))s=G.transition(s,m.token,{action:'vote',hash,approve:true});
  s=G.transition(s,key,{action:'submit',hash});
 }
 s=G.transition(s,c.host,{action:'settle',rev:s.rev,expectedPeriod:p});
 const h=s.league.history.at(-1);a.equal(s.league.period,p);a.equal(s.league.parameterHash,parameterHash);
 for(const pool of h.pools)a.equal(pool.gross,pool.served+pool.unmet+pool.external);
 a.equal(new Set(h.assignments.map(x=>x.vehicleId)).size,h.assignments.length);
 const teams=h.rows.map(r=>{
  a.equal(r.financialCloseAudit.status,'reconciled');Book.verify(s.transactions.cumulativeBook.ledger,r.teamId,s.league.teams.find(t=>t.id===r.teamId).balance);
  const b=r.byBusiness.filter(x=>x.id==='fastbus');a.equal(b.length,1);
  const v=b[0],details=h.results.filter(x=>x.teamId===r.teamId&&x.businessId==='fastbus');
  for(const d of details){a.equal(d.recognizedRevenue,d.gmv);a.equal(d.supplierSettlement,0);}
  a.equal(details.reduce((n,d)=>n+d.servedUnits,0),v.servedUnits);
  a.ok(Math.abs(r.gmv-r.supplier-r.statements.incomeStatement.revenue)<=.011);
  return {teamId:r.teamId,served:v.servedUnits,revenueWan:v.revenueWan,directCostWan:v.costWan,depreciationWan:v.depreciationWan,contributionWan:Math.round((v.revenueWan-v.costWan-v.depreciationWan)*100)/100,profitWan:r.statements.incomeStatement.netProfit,cashWan:r.statements.balanceSheet.cash};
 });
 const pool=h.pools.find(x=>x.poolId==='short_trip_shared');
 records.push({period:p,interventions,market:{gross:pool.gross,external:pool.external,served:pool.served,unmet:pool.unmet},teams});
}
a.equal(s.transactions.cumulativeBook.through,32);
const round=x=>Math.round(x*100)/100;
const summary=c.teams.map(t=>{const rows=records.map(r=>r.teams.find(x=>x.teamId===t.teamId));return {teamId:t.teamId,served:rows.reduce((n,r)=>n+r.served,0),revenueWan:round(rows.reduce((n,r)=>n+r.revenueWan,0)),contributionWan:round(rows.reduce((n,r)=>n+r.contributionWan,0)),positiveQuarters:rows.filter(r=>r.contributionWan>0).length,negativeQuarters:rows.filter(r=>r.contributionWan<0).length,totalProfitWan:round(rows.reduce((n,r)=>n+r.profitWan,0)),closingCashWan:rows.at(-1).cashWan,status:s.league.teams.find(x=>x.id===t.teamId).status};});
const result={status:'PASS',mode,parameterHash,periods:32,teams:8,interventions:records.reduce((n,r)=>n+r.interventions,0),events,summary,records,scope:'synthetic teaching parameters, fixed strategy, actual governance simulation; not calibrated field economics or proof of causal profitability'};
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2));console.log(JSON.stringify({...result,records:undefined}));
