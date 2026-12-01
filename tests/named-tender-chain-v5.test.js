'use strict';
const test=require('node:test'),a=require('node:assert/strict'),T=require('../src/named-tender-v5');
const policy={version:'named-tender-quarter-v1',source:'teaching-assumption',customers:[{id:'east',name:'教学客户A',quarterUnits:15,budgetYuan:2600}],minBidYuan:1800,maxBidYuan:2800,penaltyRate:.1};
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
function fixture(){
 const league={config:{years:5,namedTenderPolicy:structuredClone(policy)},teams:['T1','T2'].map(id=>({id,status:'active',crisisPhase:'normal'})),history:[],namedTenderContracts:[]};
 const offers=league.teams.map(t=>({teamId:t.id,id:T.ID,cap:30}));
 const plans=league.teams.map(t=>({teamId:t.id,service:1,customerBids:{east:{price:t.id==='T1'?2000:2200,years:1}}}));
 function settle(period,{capacity=30,demand=40,spotPrice=2400,renew=false}={}){
  const current=offers.map(o=>({...o,cap:o.teamId==='T1'?capacity:o.cap}));
  const reserved=T.reserve(league,period,current,[{demand:Math.floor(demand/2)},{demand:Math.ceil(demand/2)}]);
  const next=T.award(league,period,period===1||renew?plans:[],current,league.teams);
  const results=league.teams.map(t=>{const deliveries=reserved.deliveries.filter(d=>d.teamId===t.id),servedUnits=deliveries.reduce((n,d)=>n+d.delivered,0)+(period===1?1:0);return T.priceResult({teamId:t.id,businessId:T.ID,servedUnits,price:spotPrice,recognizedRevenue:servedUnits*spotPrice,contributionProfit:0,operatingProfit:0,ebitda:0},deliveries);});
  const rows=league.teams.map(t=>{const deliveries=reserved.deliveries.filter(d=>d.teamId===t.id),r=results.find(r=>r.teamId===t.id);return {teamId:t.id,financialCloseAudit:{status:'reconciled'},byBusiness:[{id:T.ID,revenueWan:round(r.recognizedRevenue/10000)},{id:'fastbus',revenueWan:7.5}],managementMetrics:{namedTender:{awards:next.awards.filter(d=>d.teamId===t.id),deliveries,penaltyWan:round(deliveries.reduce((n,d)=>n+d.penaltyWan,0))}}};});
  league.history.push({periodId:`Y${Math.floor((period-1)/4)+1}Q${(period-1)%4+1}`,rows,results:[...results,{teamId:'T1',businessId:'fastbus',recognizedRevenue:75000}]});league.namedTenderContracts=next.contracts;return reserved;
 }
 return {league,settle};
}
test('AUD-03 actual award/reserve/priceResult/history chain locks price, does not add fastbus revenue',()=>{
 const {league,settle}=fixture();settle(1);const r=settle(2,{capacity:14,demand:40});a.equal(r.deliveries[0].delivered,14);a.equal(r.deliveries[0].penaltyWan,.02);a.equal(r.matrix.flat().reduce((n,x)=>n+x,0),14);
 const before=JSON.stringify(league),h=T.history(league,'T1');a.equal(h.status,'verified');a.equal(h.periods[1].namedRevenueWan,2.8);a.equal(h.periods[1].spotRevenueWan,0);a.equal(h.periods[1].penaltyWan,.02);a.equal(T.history(league,'T2').periods[1].namedUnits,0);a.equal(league.history[1].rows[0].byBusiness[1].revenueWan,7.5);a.equal(JSON.stringify(league),before);
});
test('AUD-03 same customer can renew only after expiry and new award remains traceable',()=>{
 const {league,settle}=fixture();for(let p=1;p<=6;p++)settle(p,{renew:true});const h=T.history(league,'T1');a.equal(h.status,'verified');a.equal(h.periods[1].deliveries[0].id,'TENDER:east:2');a.equal(h.periods[4].deliveries[0].id,'TENDER:east:2');a.equal(h.periods[4].awards[0].id,'TENDER:east:6');a.equal(h.periods[5].deliveries[0].id,'TENDER:east:6');
});
test('AUD-03 original award, locked price and missing fulfillment tampering suppress private evidence',()=>{
 const {league,settle}=fixture();settle(1);settle(2);settle(3);for(const edit of [l=>l.history[0].rows[0].managementMetrics.namedTender.awards[0].customerName='other',l=>l.history[1].rows[0].managementMetrics.namedTender.deliveries[0].price=2400,l=>l.history[1].rows[0].managementMetrics.namedTender.deliveries=[]]){const changed=structuredClone(league);edit(changed);const h=T.history(changed,'T1');a.equal(h.status,'review_required');a.deepEqual(h.periods[2].deliveries,[]);a.equal(T.history(changed,'T2').status,'verified');}
});
test('AUD-03 named reservation cannot exceed actual demand or capacity and rejects duplicate external customer contract',()=>{
 const {league,settle}=fixture();settle(1);const r=settle(2,{capacity:14,demand:8});a.equal(r.deliveries[0].delivered,8);a.equal(r.matrix.flat().reduce((n,x)=>n+x,0),8);a.equal(T.history(league,'T1').status,'verified');a.throws(()=>T.assertSeparate({type:'customer_service',terms:{customerId:'east'}},policy),/不得重复/);
});

test('AUD03 market-wide contract source rejects duplicate customer and forged terms before reserve or renewal',()=>{
 const {league,settle}=fixture();settle(1);const baseline=JSON.stringify(league),offers=league.teams.map(t=>({teamId:t.id,id:T.ID,cap:30})),cohorts=[{demand:40}];
 a.equal(T.reserve(league,2,offers,cohorts).deliveries[0].delivered,15);a.equal(JSON.stringify(league),baseline);
 for(const edit of [l=>l.namedTenderContracts.push({...l.namedTenderContracts[0],teamId:'T2'}),l=>l.namedTenderContracts[0].teamId='T9',l=>l.namedTenderContracts[0].price=2600.01,l=>l.namedTenderContracts[0].units=16,l=>l.namedTenderContracts[0].id='forged']){
  const x=structuredClone(league);edit(x);const before=JSON.stringify(x);a.throws(()=>T.reserve(x,2,offers,cohorts),/合同来源非法或跨组重复/);a.equal(JSON.stringify(x),before);
 }
 const duplicate=structuredClone(league);duplicate.namedTenderContracts.push({...duplicate.namedTenderContracts[0],teamId:'T2'});a.throws(()=>T.award(duplicate,2,[],offers,duplicate.teams),/合同来源非法或跨组重复/);
});

test('AUD03 historical spot price, units and revenue must reconcile independently of aggregate income',()=>{
 const {league,settle}=fixture();settle(1);settle(2);settle(3);
 const orig=JSON.stringify(league);a.equal(T.history(league,'T1').status,'verified');a.equal(JSON.stringify(league),orig);
 const result=l=>l.history[0].results.find(r=>r.teamId==='T1'&&r.businessId===T.ID);
 for(const edit of [l=>{result(l).price+=100;},l=>{const r=result(l);r.namedTender.spotRevenueYuan+=100;r.recognizedRevenue+=100;l.history[0].rows[0].byBusiness[0].revenueWan+=.01;},l=>{const r=result(l);r.namedTender.spotUnits=-1;r.namedTender.namedUnits=2;},l=>l.history[0].rows[0].byBusiness.push({...l.history[0].rows[0].byBusiness[0]})]){
  const x=structuredClone(league);edit(x);const before=JSON.stringify(x),h=T.history(x,'T1');a.equal(h.status,'review_required');a.equal(h.periods[0].status,'review_required');a.deepEqual(h.periods[2].deliveries,[]);a.equal(T.history(x,'T2').status,'verified');a.equal(JSON.stringify(x),before);
 }
 const missing=structuredClone(league);missing.history[0].results=null;a.equal(T.history(missing,'T1').status,'review_required');
});
