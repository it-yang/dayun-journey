'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{auditPool}=require('../src/market-hierarchy-audit-v5');
function fixture(){const line={id:'LOCAL',gross:100,external:20,available:80,served:60,unmet:20,externalByMode:{rail:15,ridehail:5},offers:[{teamId:'T1',businessId:'fastbus',servedUnits:35,capacityUnits:40},{teamId:'T2',businessId:'county_route',servedUnits:25,capacityUnits:30}],cohortAvailable:[{id:'commute',gross:70,external:10,available:60},{id:'leisure',gross:30,external:10,available:20}],customerResults:[{region:'A',parentCustomer:'short',customer:'commute',available:60,served:45,unmet:15,byBusiness:[{teamId:'T1',businessId:'fastbus',servedUnits:30},{teamId:'T2',businessId:'county_route',servedUnits:15}]},{region:'A',parentCustomer:'short',customer:'leisure',available:20,served:15,unmet:5,byBusiness:[{teamId:'T1',businessId:'fastbus',servedUnits:5},{teamId:'T2',businessId:'county_route',servedUnits:10}]}]};return {poolId:'short_trip_shared',gross:100,external:20,served:60,unmet:20,lines:[line]};}
const codes=p=>auditPool(p).map(x=>x.code);
test('AUD-03/13/14 market hierarchy accepts reconciled fastbus shared pool and remains read-only',()=>{const p=fixture(),before=JSON.stringify(p);a.deepEqual(auditPool(p),[]);a.equal(JSON.stringify(p),before);a.deepEqual(auditPool({poolId:'independent',gross:0,external:0,served:0,unmet:0}),[]);});
test('AUD-03/13/14 rejects balanced but wrong line totals and duplicate line',()=>{const p=fixture();p.gross++;p.unmet++;a.ok(codes(p).includes('LINE_POOL_TOTAL'));const q=fixture();q.lines.push(structuredClone(q.lines[0]));a.ok(codes(q).includes('LINE_DUPLICATE'));});
test('AUD-03/13/14 rejects balanced customer rows whose aggregate differs from parent',()=>{const p=fixture();p.lines[0].customerResults[0].served--;p.lines[0].customerResults[0].unmet++;a.ok(codes(p).includes('COHORT_PARENT_TOTAL'));a.ok(codes(p).includes('COHORT_BUSINESS_TOTAL'));});
test('AUD-14 rejects corrupted external split or capacity evidence',()=>{const p=fixture();p.lines[0].externalByMode.rail++;p.lines[0].offers[0].capacityUnits=34;p.lines[0].cohortAvailable[0].available++;const r=codes(p);for(const c of ['EXTERNAL_MODE_TOTAL','LINE_OFFER_TOTAL','EXTERNAL_COHORT_TOTAL','COHORT_EXTERNAL_TO_SALES'])a.ok(r.includes(c),c);});
test('AUD-13 rejects duplicate cohort and malformed rows; accepts exact large safe unit sums',()=>{const p=fixture();p.lines[0].customerResults.push(structuredClone(p.lines[0].customerResults[0]));a.ok(codes(p).includes('COHORT_DUPLICATE'));const q=fixture();q.lines[0].offers[0].servedUnits=NaN;a.ok(codes(q).includes('LINE_OFFER_TOTAL'));const n=Number.MAX_SAFE_INTEGER;a.deepEqual(auditPool({poolId:'p',gross:n,external:0,served:n,unmet:0,lines:[{id:'x',gross:n,external:0,available:n,served:n,unmet:0}]}),[]);});


test('AUD03 posted pool/line totals remain auditable without optional offer or customer breakdown',()=>{
 const p={poolId:'short_trip_shared',gross:100,external:20,served:60,unmet:20,lines:[{id:'A',gross:50,external:10,available:40,served:30,unmet:10},{id:'B',gross:50,external:10,available:40,served:30,unmet:10}]};
 const posted=[{teamId:'T1',businessId:'fastbus',poolUnits:30,lineId:'A'},{teamId:'T2',businessId:'county_route',poolUnits:30,lineId:'B'}];
 a.deepEqual(auditPool(p,posted),[]);const before=JSON.stringify(p);
 const wrong=structuredClone(posted);wrong[0].poolUnits=20;wrong[1].poolUnits=40;
 a.ok(auditPool(p,wrong).some(x=>x.code==='POSTED_LINE_TOTAL'));
 const orphan=structuredClone(posted);orphan[0].lineId='C';a.ok(auditPool(p,orphan).some(x=>x.code==='POSTED_LINE_ID_UNKNOWN'));
 const missing=structuredClone(posted);missing[0].poolUnits=20;a.ok(auditPool(p,missing).some(x=>x.code==='POSTED_POOL_TOTAL'));
 const legacy=posted.map(({lineId,...r})=>r);a.deepEqual(auditPool(p,legacy),[]);
 a.equal(JSON.stringify(p),before);
});
