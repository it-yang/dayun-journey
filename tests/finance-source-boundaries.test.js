'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const I=require('../src/vehicle-insurance-v5'),A=require('../src/group-asset-elimination-v5');
const policy={payoutLagQuarters:1};
const insurance=()=>({recoveryWan:2,claims:[{vehicleId:'T1-v1',recoveryWan:2}]});
test('AUD-34 valid cross-quarter claim continuity and disabled mode unchanged',()=>{
 const q1=I.timing(insurance(),policy,null,0,1);a.equal(q1.cashCollectedWan,0);a.equal(q1.closingClaimReceivableWan,2);
 const q2=I.timing({recoveryWan:0,claims:[]},policy,q1,2,2);a.equal(q2.cashCollectedWan,2);a.equal(q2.closingClaimReceivableWan,0);a.deepEqual(q2.collectedClaims,q1.outstandingClaims);
 a.equal(I.timing(null,{payoutLagQuarters:0},null,0,1),null);
});
test('AUD-34 invalid opening receivable, periods and missing or invalid claims fail closed',()=>{
 const q=I.timing(insurance(),policy,null,0,1);
 for(const amount of [NaN,Infinity,-1,undefined,1])a.throws(()=>I.timing(insurance(),policy,q,amount,2),/opening receivable mismatch/);
 for(const period of [0,NaN,1.5,Infinity])a.throws(()=>I.timing(insurance(),policy,null,0,period),/period invalid/);
 for(const v of [{recoveryWan:0},{recoveryWan:0,claims:[null]},{recoveryWan:2,claims:[{vehicleId:'T1-v1',recoveryWan:2},{vehicleId:'T1-v2',recoveryWan:-1}]},{recoveryWan:0,claims:[{vehicleId:'',recoveryWan:0}]}])a.throws(()=>I.timing(v,policy,null,0,1),/source missing or invalid/);
});
test('AUD-34 duplicate current or prior claims and wrong origin period cannot create cash',()=>{
 a.throws(()=>I.timing({recoveryWan:4,claims:[...insurance().claims,...insurance().claims]},policy,null,0,1),/duplicate claim/);
 const q=I.timing(insurance(),policy,null,0,1),before=JSON.stringify(q);
 const b=structuredClone(q);b.outstandingClaims[0].originPeriod=0;a.throws(()=>I.timing(insurance(),policy,b,2,2),/prior claim mismatch/);
 const d=structuredClone(q);d.outstandingClaims=[{...d.outstandingClaims[0],amountWan:1},{...d.outstandingClaims[0],amountWan:1}];a.throws(()=>I.timing(insurance(),policy,d,2,2),/prior claim mismatch/);a.equal(JSON.stringify(q),before);
});
function group(){
 const tx={contracts:{},routeRights:{R:'T2'},routeRightBooks:{R:120}},league={teams:[{id:'T2',vehicles:[{id:'V',type:'diesel',gross:120,dep:0}]}],config:{models:{diesel:{residualRate:.1,lifeYears:8}}}},members=new Set(['T1','T2']);
 const route={type:'route_right_transfer',contractId:'R1',assetId:'R',sellerTeamId:'T1',buyerTeamId:'T2',price:120,bookValue:100,periodId:'Y1Q1'},vehicle={...route,type:'vehicle_sale',contractId:'V1',assetId:'V',groupAssetBasis:{model:'diesel',gross:100,dep:0}};
 const entry=(teamId,account,side,amount)=>({teamId,account,side,amount});
 tx.ledger={journals:[['R1','RouteRightAsset'],['V1','FixedAssets']].flatMap(([id,account])=>[
  {id:id+':Y1Q1:seller',periodId:'Y1Q1',entries:[entry('T1','Cash','debit',120),entry('T1',account,'credit',100),entry('T1','AssetDisposalGain','credit',20)]},
  {id:id+':Y1Q1:buyer',periodId:'Y1Q1',entries:[entry('T2',account,'debit',120),entry('T2','Cash','credit',120)]}
 ])};
 return {tx,league,members,route,vehicle};
}
const derive=(f,rows)=>A.derive(f.tx,f.league,f.members,'Y1Q1',rows);
test('AUD-35/36 ordinary retained vehicle and route transfers retain independently reconciled elimination',()=>{
 const f=group(),x=derive(f,[f.route,f.vehicle]);a.deepEqual(x.reasons,[]);a.equal(x.other,20);a.equal(x.ppe,20);a.equal(x.gain,40);a.equal(x.entries.length,2);a.equal(x.bySeller.T1.equityAdjustment,-40);a.equal(x.bySeller.T1.profitAdjustment,-40);
});
test('AUD-35 duplicate evidence suppressed for entire duplicated asset, unrelated asset preserved',()=>{
 const f=group(),x=derive(f,[f.route,{...f.route},f.vehicle]);a.ok(x.reasons.includes('INTERNAL_ASSET_BASIS_OR_LIFECYCLE_UNSUPPORTED'));a.equal(x.other,0);a.equal(x.ppe,20);a.equal(x.entries.length,1);a.equal(x.gain,20);
});
test('AUD-35/36 unsupported type, invalid depreciation or model basis do not manufacture adjustments',()=>{
 for(const corrupt of [f=>f.vehicle.type='other',f=>f.vehicle.assetId='',f=>f.league.teams[0].vehicles[0].dep=-1,f=>f.league.config.models.diesel.residualRate=1.1]){const f=group();corrupt(f);const x=derive(f,[f.vehicle]);a.ok(x.reasons.length);a.equal(x.entries.length,0);a.equal(x.gain,0);a.equal(x.ppe,0);}
 const f=group();a.ok(derive(f,[null]).reasons.length);
});

test('AUD-35 missing or misattributed original transfer journal cannot support asset elimination',()=>{
 const f=group();
 f.tx.ledger.journals.find(j=>j.id==='V1:Y1Q1:seller').entries[0].teamId='T3';
 const x=derive(f,[f.route,f.vehicle]);
 a.equal(x.ppe,0);a.equal(x.other,20);a.equal(x.gain,20);
 a.deepEqual(x.entries.map(e=>e.contractId),['R1']);
 a.deepEqual(x.reasons,['INTERNAL_ASSET_BASIS_OR_LIFECYCLE_UNSUPPORTED']);
 f.tx.ledger.journals=f.tx.ledger.journals.filter(j=>j.id!=='R1:Y1Q1:buyer');
 a.deepEqual(derive(f,[f.route,f.vehicle]).entries,[]);
});
