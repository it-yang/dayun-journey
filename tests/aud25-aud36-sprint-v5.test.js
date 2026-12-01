'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const R=require('../src/business-roic-v5');
test('AUD-25 preflight refuses orphan rejection audit and dangling lock without modifying files',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-preflight-safety-'));
 try{
  const dir=path.join(root,'season');fs.mkdirSync(dir,{mode:0o700});
  const env={...process.env,DAYUN_GOV_DIR:dir,DAYUN_PORT:'8790',DAYUN_SEASON_YEARS:'8',DAYUN_TEAM_SIZE:'8',DAYUN_JOURNAL_MODE:'1',DAYUN_BUSINESS_WEIGHT:'60'};
  for(const key of ['DAYUN_CALIBRATION_PROFILE','DAYUN_AI_URL','DAYUN_AI_MODEL','DAYUN_AI_KEY'])delete env[key];
  const run=()=>{const r=spawnSync(process.execPath,['deployment/preflight-440.js'],{env,encoding:'utf8'});return {status:r.status,result:JSON.parse(r.stdout)};};
  a.equal(run().status,0);
  const orphan=path.join(dir,'season.json.transaction-rejections.json');fs.writeFileSync(orphan,'{}',{mode:0o600});
  let r=run();a.notEqual(r.status,0);a.match(r.result.checks.find(x=>x.name==='existing season, WAL and credential file').detail,/incomplete prior season/);a.equal(fs.readFileSync(orphan,'utf8'),'{}');fs.unlinkSync(orphan);
  const lock=path.join(dir,'server.lock');fs.symlinkSync(path.join(root,'missing'),lock);r=run();a.notEqual(r.status,0);a.match(r.result.checks.find(x=>x.name==='single writer and protected data location').detail,/server.lock exists/);a.ok(fs.lstatSync(lock).isSymbolicLink());fs.unlinkSync(lock);
  const season=path.join(dir,'season.json');fs.symlinkSync(path.join(root,'missing-season'),season);r=run();a.notEqual(r.status,0);a.ok(fs.lstatSync(season).isSymbolicLink());a.equal(fs.existsSync(path.join(dir,'credentials.json')),false);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('AUD-36 absent segment rows refuse attribution without changing source state',()=>{
 const row={teamId:'T1',managementMetrics:{businessCapitalBridge:{unattributedDelta:{}}},financialCloseAudit:{status:'reconciled'}},before=JSON.stringify(row);
 for(const fn of [R.jointAttribution,R.vehicleSaleAttribution]){
  const out=fn({row,periodId:'Y1Q1',contracts:{},results:[],refs:[],journals:[],settledRows:[],assignments:[]});
  a.equal(out.status,'review_required');a.deepEqual(out.rows,[]);
 }
 a.equal(JSON.stringify(row),before);
});
test('AUD-36 missing source business breakdown does not crash or attribute joint revenue',()=>{
 const b=require('../src/business-economics').CATALOG.businesses.find(x=>x.id==='fastbus');
 const row={teamId:'T1',managementMetrics:{businessCapitalBridge:{unattributedDelta:{revenue:0,ebit:0}},businessCapitalReturn:{rows:[{id:'fastbus'}]}},financialCloseAudit:{status:'reconciled'}};
 const args={row,periodId:'Y1Q1',contracts:{J:{terms:{businessId:'fastbus',marketPoolId:b.marketPoolId}}},results:[{kind:'contract',contractId:'J',settlement:{type:'joint_operation',recognizedByTeamId:'T1',allocations:[{teamId:'T1'}]}}],refs:[],journals:[],settledRows:[{teamId:'T1'}]};
 const out=R.jointAttribution(args);a.equal(out.status,'review_required');a.deepEqual(out.rows,[]);a.deepEqual(out.issues,['J']);
});


test('AUD-36 joint operation requires exact journal purposes for both entities, not just matching sums',()=>{
 const b=require('../src/business-economics').CATALOG.businesses.find(x=>x.id==='fastbus'),periodId='Y1Q1',id='J';
 const entry=(teamId,account,side,amount)=>({teamId,account,side,amount});
 const j=(suffix,entries)=>({id:id+':'+periodId+':'+suffix,periodId,entries});
 const journals=[
  j('revenue-out',[entry('T1','MarketRevenueReallocation','debit',40),entry('T1','IntercompanyPayable','credit',40)]),
  j('T2:revenue-in',[entry('T2','IntercompanyReceivable','debit',40),entry('T2','JointOperationRevenueShare','credit',40)]),
  j('cost-out',[entry('T1','IntercompanyReceivable','debit',20),entry('T1','OperatingCostReallocation','credit',20)]),
  j('T2:cost-in',[entry('T2','JointOperationDirectCost','debit',20),entry('T2','IntercompanyPayable','credit',20)])
 ];
 const contracts={J:{terms:{businessId:'fastbus',marketPoolId:b.marketPoolId,partners:[{teamId:'T1'},{teamId:'T2'}]}}};
 const settlement={type:'joint_operation',periodId,recognizedByTeamId:'T1',costRecognizedByTeamId:'T1',sourceSettlementId:periodId+':T1:fastbus',grossRevenue:100,directCost:50,allocations:[{teamId:'T1',revenue:60,directCost:30},{teamId:'T2',revenue:40,directCost:20}]};
 const args={periodId,contracts,results:[{kind:'contract',contractId:id,settlement}],refs:[{contractId:id,journalIds:journals.map(j=>j.id)}],journals,settledRows:[{teamId:'T1',byBusiness:[{id:'fastbus',revenueWan:100,costWan:50}]}]};
 for(const [teamId,sign] of [['T1',-1],['T2',1]]){
  const row={teamId,managementMetrics:{businessCapitalBridge:{unattributedDelta:{revenue:40*sign,ebit:20*sign}},businessCapitalReturn:{rows:[{id:'fastbus'}]}},financialCloseAudit:{status:'reconciled'}};
  const before=JSON.stringify({...args,row}),good=R.jointAttribution({...args,row});a.equal(good.status,'source_verified');a.equal(good.rows[0].revenueDeltaWan,40*sign);a.equal(good.rows[0].directCostDeltaWan,20*sign);
  const swapped=structuredClone(journals);[swapped[0].entries,swapped[2].entries]=[swapped[2].entries,swapped[0].entries];
  const bad=R.jointAttribution({...args,row,journals:swapped});a.equal(bad.status,'review_required');a.deepEqual(bad.rows,[]);a.deepEqual(bad.issues,[id]);
  a.equal(JSON.stringify({...args,row}),before);
 }
});
