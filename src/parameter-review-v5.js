'use strict';
const L=require('./league'),Calibration=require('./calibration-440'),Provenance=require('./parameter-provenance-v5');
const fail=(ok,msg,code='INVALID')=>{if(!ok)throw Object.assign(Error(msg),{code})};
const ptr=parts=>'/'+parts.map(x=>String(x).replace(/~/g,'~0').replace(/\//g,'~1')).join('/');
function inventory(s){
 const {config,snapshot,parameterHash}=s.league;
 fail(L.hash({config,snapshot})===parameterHash,'赛季参数指纹不一致','CONFLICT');
 const declared=config.calibration?.changes;
 const fields=new Map(Calibration.fields().map(x=>[x.path,x]));
 const changes=new Map((Array.isArray(declared)?declared:[]).filter(x=>typeof x?.path==='string').map(x=>[x.path,x])),rows=[];
 function walk(value,parts){
  if(value!==null&&typeof value==='object'&&Object.keys(value).length){for(const k of Object.keys(value).sort())walk(value[k],[...parts,k]);return}
  const path=parts.join('.'),field=fields.get(path),decl=changes.get(path),source=parts[0]==='snapshot'?snapshot.sourceRegistry?.[parts.slice(1).join('.')]:null;
  const metadata=parts[0]==='snapshot'&&['sourceRegistry','notes'].includes(parts[1])||parts[0]==='league'&&parts[1]==='calibration';
  const claimed=decl?.value===value?decl:source;
  rows.push({path:ptr(parts),value:structuredClone(value),unit:field?.unit??null,modelUsage:metadata?'metadata':field?.modelUsage??'not_yet_verified',sourceType:metadata?'metadata':claimed?.sourceType??'unclassified',sourceRef:metadata?null:claimed?.sourceRef??null,declaredReviewer:metadata?null:claimed?.approvedBy??null,sourceVersion:metadata?null:claimed?.effectiveVersion??(decl?.value===value?config.calibration?.profileId:null)??null,verification:metadata?'not_applicable':'not_independently_verified'});
 }
 walk(config,['league']);walk(snapshot,['snapshot']);
 const core=Object.fromEntries(Object.entries(snapshot.businesses||{}).filter(([k])=>['custom_mobility_brokerage','enterprise_commute','tourism_charter','study_tourism','airport_shuttle','fastbus'].includes(k)).map(([k,b])=>[k,{businessId:k,marketPoolId:b.marketPoolId,parameterRows:rows.filter(x=>x.path.startsWith('/snapshot/businesses/'+k+'/')).length}]));
 return {parameterHash,rows,core,unclassified:rows.filter(r=>r.sourceType==='unclassified').length,unknownUnit:rows.filter(r=>r.modelUsage!=='metadata'&&r.unit===null).length,unknownUsage:rows.filter(r=>r.modelUsage==='not_yet_verified').length};
}
const batteryRentalPath='/league/batteryAssetPolicy/replacementRentalQuarterWan';
const businessIds=require('./business-economics').CATALOG.businesses.map(b=>b.id);
const descriptiveMetadata=new Set([
 '/league/source','/league/version',
 ...['diesel','gasoline','electric'].map(type=>'/league/models/'+type+'/name'),
 ...['configId','coverageMode','name','revision','schemaVersion','status'].map(key=>'/snapshot/'+key),
 ...businessIds.map(id=>'/snapshot/businesses/'+id+'/parameterStatus')
]);
const seasonRuleUnits=new Map([
 ['/league/teams','组'],['/league/years','年'],
 ...businessIds.map(id=>['/league/gates/'+id,'阶段'])
]);
const catalogRuleUnits=new Map(businessIds.flatMap(id=>[
 ['/snapshot/businesses/'+id+'/enabled','布尔值'],
 ['/snapshot/businesses/'+id+'/marketPoolId','市场池编号'],
 ['/snapshot/businesses/'+id+'/revenuePolicy','收入规则枚举']
]));
const compatibilityUnits=new Map([
 ['decisionPeriodsPerYear','期/年'],['phaseCount','阶段'],['teamCount','组'],
 ['minTeamSize','人/组'],['maxTeamSize','人/组'],['years','年']
].map(([key,unit])=>['/snapshot/game/'+key,unit]));
const legacyBusinessDeclarations=new Map(businessIds.flatMap(id=>[
 ['contract/minTermYears','年','src/contracts.js'],
 ['contract/maxTermYears','年','src/contracts.js'],
 ['contract/penaltyRate','比例','src/contracts.js'],
 ['unlock/minDigital','能力值','src/league.js'],
 ['unlock/minOrganization','能力值','src/league.js'],
 ['unlock/stage','阶段','src/league.js']
].map(([key,unit,ruleSource])=>['/snapshot/businesses/'+id+'/'+key,{unit,ruleSource}])));
const snapshotFleetFields=new Map(businessIds.flatMap(id=>[
 ['mode','车辆权属枚举'],['seats','座'],['powertrain','动力类型枚举']
].map(([field,unit])=>['/snapshot/businesses/'+id+'/fleet/'+field,{field,unit,fleetPath:'/snapshot/businesses/'+id+'/fleet/initialVehicles'}])));
const noFleetUnits=new Map([
 ['fleet/initialVehicles','辆'],['fleet/operatingDays','天/年'],
 ['fleet/tripsPerVehiclePerDay','班/车/日'],['fleet/averageDistanceKm','公里/班'],
 ...['fuelPerVehicleKm','tollPerVehicleKm'].map(k=>['cost/'+k,'元/车公里']),
 ...['insurancePerVehicleYear','maintenancePerVehicleYear','laborPerVehicleYear','stationFeePerVehicleYear'].map(k=>['cost/'+k,'元/车/年'])
]);
const optionalBusinessUnits=new Map([
 ['cost/deliveryCostPerUnit','元/业务计量单位'],['cost/variableCostPerUnit','元/业务计量单位'],
 ['cost/supplierPayoutRate','比例'],['pricing/commissionRate','比例'],
 ['investment/annualCapabilityInvestment','元/年']
]);
const knownBusinessIds=new Set(businessIds);
// Contract terms are negotiated; league.gates is the authoritative quarterly access rule.
// Keep the original inventory fingerprint stable for existing saved acknowledgements.
function rangeReview(inv){
 const fields=new Map(Calibration.fields().map(f=>[f.path,f]));
 const stored=new Map(inv.rows.map(r=>[r.path,r.value]));
 return inv.rows.map(r=>{
  if(r.path===batteryRentalPath){
   const v=r.value,valid=Number.isFinite(v)&&v>0&&v<=100&&Math.round((v+Number.EPSILON)*100)/100===v;
   return {...r,unit:'万元/车/季度',modelUsage:'quarter_model_candidate',ruleSource:'src/battery-asset-v5.js',bounds:{min:0,max:100,minExclusive:true,integer:false},rangeStatus:valid?'within_single_value_bounds':'outside_single_value_bounds',rangeLabel:'(0, 100]，精确到0.01万元；仅配置外部电池租用且车辆更换后适用；非行业报价'};
  }
  if(descriptiveMetadata.has(r.path))return {...r,unit:null,modelUsage:'metadata',sourceType:'metadata',sourceRef:null,declaredReviewer:null,sourceVersion:null,verification:'not_applicable',bounds:null,rangeStatus:'not_catalogued',rangeLabel:'描述性元数据'};
  const ruleUnit=seasonRuleUnits.get(r.path);
  if(ruleUnit)return {...r,unit:ruleUnit,modelUsage:'season_rule',ruleSource:'src/league.js',bounds:null,rangeStatus:'not_editable_in_current_quarter',rangeLabel:'赛前冻结的赛制规则'};
  const catalogUnit=catalogRuleUnits.get(r.path);
  if(catalogUnit)return {...r,unit:catalogUnit,modelUsage:'business_catalog_rule',ruleSource:'src/business-economics.js',bounds:null,rangeStatus:'not_editable_in_current_quarter',rangeLabel:'正式业务目录与整合模式校验'};
  const compatibilityUnit=compatibilityUnits.get(r.path);
  if(compatibilityUnit)return {...r,unit:compatibilityUnit,modelUsage:'snapshot_compatibility',ruleSource:'src/season-format.js',bounds:null,rangeStatus:'not_editable_in_current_quarter',rangeLabel:'历史快照声明；正式季度赛制以 league 配置为准'};
  const legacy=legacyBusinessDeclarations.get(r.path);
  if(legacy)return {...r,...legacy,modelUsage:'legacy_business_declaration',bounds:null,rangeStatus:'not_editable_in_current_quarter',rangeLabel:'旧业务声明；正式合同条款及季度准入另有依据'};
  const fleetField=snapshotFleetFields.get(r.path);
  if(fleetField){
   const count=stored.get(fleetField.fleetPath);
   if(Number.isFinite(count))return {...r,unit:fleetField.unit,modelUsage:'fleet_overridden',ruleSource:'src/league.js',bounds:null,rangeStatus:'not_editable_in_current_quarter',rangeLabel:'正式季度按逐车分配和车型表覆盖'};
   if(count===null&&fleetField.field!=='powertrain')return {...r,unit:fleetField.unit,modelUsage:'non_fleet_placeholder',ruleSource:'src/business-economics.js',bounds:null,rangeStatus:'not_editable_in_current_quarter',rangeLabel:'本快照业务无自营车型运力'};
  }
  const parts=r.path.split('/'),[,root,section,sub,key,field]=parts;
  if(parts.length===6&&root==='snapshot'&&section==='businesses'&&knownBusinessIds.has(sub)){
   const relative=key+'/'+field,noFleetUnit=noFleetUnits.get(relative),optionalUnit=optionalBusinessUnits.get(relative);
   if(r.value===null&&noFleetUnit&&stored.get('/snapshot/businesses/'+sub+'/fleet/initialVehicles')===null)
    return {...r,unit:noFleetUnit,modelUsage:'non_fleet_placeholder',ruleSource:'src/league.js',bounds:null,rangeStatus:'not_editable_in_current_quarter',rangeLabel:'本快照业务无自营车队'};
   if(r.value===null&&optionalUnit)
    return {...r,unit:optionalUnit,modelUsage:'unset_snapshot_option',ruleSource:'src/business-economics.js',bounds:null,rangeStatus:'not_editable_in_current_quarter',rangeLabel:'本快照未设置，适用条件由业务规则决定'};
   if(relative==='investment/annualCapabilityInvestment'&&Number.isFinite(r.value))
    return {...r,unit:'元/年',modelUsage:'quarter_model_candidate',ruleSource:'src/league.js',bounds:null,rangeStatus:'not_catalogued',rangeLabel:'按季度进入运营费用；现有导入目录未登记'};
  }
  const path=Provenance.fieldPathForPointer(r.path);
  const f=fields.get(path);
  if(!f||r.modelUsage==='metadata')return {...r,...(!f&&r.modelUsage!=='metadata'?{unit:null,modelUsage:'not_yet_verified'}:{}),bounds:null,rangeStatus:'not_catalogued',rangeLabel:'未登记'};
  if(f.editable===false||f.modelUsage!=='quarter_model_candidate')return {...r,bounds:null,rangeStatus:'not_editable_in_current_quarter',rangeLabel:'当前季度引擎不可直接校准'};
  const b=Calibration.valueBounds(path),v=r.value,valid=Number.isFinite(v)&&v>=b.min&&v<=b.max&&(!b.minExclusive||v>b.min)&&(!b.integer||Number.isInteger(v));
  return {...r,bounds:b,rangeStatus:valid?'within_single_value_bounds':'outside_single_value_bounds',rangeLabel:(b.minExclusive?'(':'[')+b.min+', '+b.max+']'+(b.integer?' 整数':'')};
 });
}
// Explicit evidence of controlled software fixtures, not verification of the current frozen value.
const runtimeFixtures=Object.freeze({
 '/league/models/diesel/pricePerLitre':'柴油价格单变量季度成本敏感性',
 '/league/models/gasoline/pricePerLitre':'汽油价格单变量季度成本敏感性',
 '/league/models/electric/pricePerKwh':'纯电价格单变量季度成本敏感性（含纯电车测试夹具）',
 '/snapshot/businesses/fastbus/price/basePrice':'便民快巴解锁后独立票务收入',
 '/snapshot/marketPools/short_trip_shared/annualDemand':'短途共享市场池需求守恒及快巴独立确认收入'
});
// Additional evidence is tied to the exact verified source head and test fixture.
const additionalRuntimeFixtures=Object.freeze({
 '/league/receivableRatio':{fixture:'应收比例单变量季度结算',source:'tests/p0-market-coverage-sensitivity.test.js',testId:829},
 '/league/payableRatio':{fixture:'应付比例单变量季度结算',source:'tests/p0-market-coverage-sensitivity.test.js',testId:830},
 '/league/annualInterestRate':{fixture:'年利率单变量季度结算',source:'tests/p0-market-coverage-sensitivity.test.js',testId:831},
 '/league/taxRate':{fixture:'所得税率单变量季度结算',source:'tests/p0-market-coverage-sensitivity.test.js',testId:832},
 '/snapshot/marketPools/airport_custom_shared/annualDemand':{fixture:'航旅定制共享需求池单变量回归（测试提前解锁）',source:'tests/aud06-core-pool-regression.test.js',testId:96},
 '/snapshot/marketPools/enterprise_commute/annualDemand':{fixture:'企业通勤需求池单变量回归（测试提前解锁）',source:'tests/aud06-core-pool-regression.test.js',testId:96},
 '/snapshot/marketPools/charter_service/annualDemand':{fixture:'旅游包车需求池单变量回归（测试提前解锁）',source:'tests/aud06-core-pool-regression.test.js',testId:96},
 '/snapshot/marketPools/study_product/annualDemand':{fixture:'研学文旅需求池单变量回归（测试提前解锁）',source:'tests/aud06-core-pool-regression.test.js',testId:96}
});
const localPoolFixtures=Object.freeze({
 '/snapshot/marketPools/provincial_network/annualDemand':'省内线路需求池单变量回归',
 '/snapshot/marketPools/tourism_route/annualDemand':'景区专线需求池单变量回归',
 '/snapshot/marketPools/digital_platform/annualDemand':'数字平台需求池单变量回归'
});
const localQuarterFixtures=Object.freeze({
 '/snapshot/businesses/fastbus/cost/laborPerVehicleYear':'快巴人工成本',
 '/snapshot/businesses/fastbus/cost/tollPerVehicleKm':'快巴通行成本',
 '/snapshot/businesses/fastbus/cost/stationFeePerVehicleYear':'快巴站点成本',
 '/snapshot/businesses/fastbus/cost/fixedAnnualCost':'快巴固定成本',
 '/snapshot/businesses/fastbus/cost/variableCostPerUnit':'快巴单位变动成本',
 '/snapshot/businesses/fastbus/fleet/averageDistanceKm':'快巴平均班次里程',
 '/snapshot/businesses/fastbus/fleet/operatingDays':'快巴营业天数',
 '/snapshot/businesses/fastbus/fleet/tripsPerVehiclePerDay':'快巴单车日班次',
 '/snapshot/businesses/fastbus/capacity/annualMaxUnits':'快巴年度容量上限',
 '/league/models/diesel/seats':'柴油车型座位对快巴运力',
 '/league/models/gasoline/seats':'汽油车型座位对快巴运力',
 '/league/models/electric/seats':'纯电车型座位对快巴运力',
 '/snapshot/businesses/study_tourism/investment/annualCapabilityInvestment':'研学能力投入计入运营费用'
});
// PR97 verified exact remaining three demand pools; not evidence of current frozen values.
const pr97DemandFixtures=Object.freeze({
 '/snapshot/marketPools/provincial_network/annualDemand':'provincial_network需求池单变量正式季度回归（测试提前解锁）',
 '/snapshot/marketPools/tourism_route/annualDemand':'tourism_route需求池单变量正式季度回归（测试提前解锁）',
 '/snapshot/marketPools/digital_platform/annualDemand':'digital_platform需求池单变量正式季度回归（测试提前解锁）'
});
function pr97Evidence(path){
 if(Object.hasOwn(pr97DemandFixtures,path))return {fixture:pr97DemandFixtures[path],source:'tests/aud06-all-pool-demand.test.js',testId:96,verifiedCommit:'951b609c82be93178cdeb65b8da00251fcd9e744',workflowRunId:46344121987,workflowJobId:141602339693,scope:'controlled_teaching_fixture_only',currentFrozenValueVerified:false};
 return null;
}
const verifiedOverheadFixtures=Object.freeze({
 '/league/headquartersAnnualWan':{fixture:'总部管理年费独立增加40万元，正式季度费用增加10万元',testId:104},
 '/league/marketingAnnualWan':{fixture:'基础营销年费独立增加40万元，正式季度费用增加10万元',testId:105}
});
const verifiedEnergyIntensityFixtures=Object.freeze({
 '/league/models/diesel/litresPer100Km':{fixture:'柴油百公里油耗独立正式季度回归',testId:116},
 '/league/models/gasoline/litresPer100Km':{fixture:'汽油百公里油耗独立正式季度回归',testId:117},
 '/league/models/electric/energyKwhPerKm':{fixture:'纯电每公里电耗独立正式季度回归（固定充电额度教学夹具）',testId:118}
});
function runtimeEvidenceFor(path){
 if(path===batteryRentalPath)return {fixture:'有/无独立季度电池租用模式对照：固定示例2万元，实际两季租金、资产、残值及凭证核验；不是费率多点敏感性',source:'tests/battery-asset-v5.test.js',sourceSha256:'b15d0db44bb693a12a3f0b9c778217354bcb90adcc7314c2daa874bc3da17cb0',testId:332,verifiedCommit:'b9eaf9eadb726f0b20fae532892aa459c1b06dc4',workflowRunId:46631124160,workflowJobId:142585624055,scope:'controlled_teaching_fixture_only',currentFrozenValueVerified:false};
 if(Object.hasOwn(verifiedEnergyIntensityFixtures,path))return {...verifiedEnergyIntensityFixtures[path],source:'tests/aud06-energy-intensity-v5.test.js',sourceSha256:'c9660c4e354ba35a8400128ebe0d102912200a27630a973c5899b3d80e220e02',verifiedCommit:'6e9afbbd7699d58dadb2abd3585ac06e8b29864f',workflowRunId:46613789259,workflowJobId:142525469579,scope:'controlled_teaching_fixture_only',currentFrozenValueVerified:false};
 if(Object.hasOwn(verifiedOverheadFixtures,path))return {...verifiedOverheadFixtures[path],source:'tests/aud03-aud06-closeout-v5.test.js',sourceSha256:'ea4643f270d3da946f93f6e6951d21ae1b2742972ba7eb87f66de462f6b99d46',verifiedCommit:'97cbe372d598d46cada4cd047b79b8effa091142',workflowRunId:46580689472,workflowJobId:142414173326,scope:'controlled_teaching_fixture_only',currentFrozenValueVerified:false};
 if(Object.hasOwn(localQuarterFixtures,path))return {
  fixture:localQuarterFixtures[path]+'单变量正式季度关账',source:'tests/aud06-runtime-sensitivity.test.js',
  sourceSha256:'1a43d4b39a3dc6e8924193a8fff78947bc72474d13f26516e972ce41e8009b89',verificationEnvironment:'local_node_v26.4.0',
  scope:'controlled_teaching_fixture_only',currentFrozenValueVerified:false
 };
 if(Object.hasOwn(runtimeFixtures,path))return {fixture:runtimeFixtures[path],source:'tests/aud06-runtime-sensitivity.test.js',verifiedCommit:'ab4faeae4850912e34893ffee7fa815a2f5dce82',workflowRunId:46231173276,scope:'controlled_teaching_fixture_only',currentFrozenValueVerified:false};
 if(Object.hasOwn(localPoolFixtures,path))return {
  fixture:localPoolFixtures[path],source:'tests/aud06-all-pool-demand.test.js',
  verifiedCommit:'a3cc9cb72166dc0905f36a14f722d27f902d6447',verificationEnvironment:'local_node_v26.4.0',additionalVerifiedEvidence:pr97Evidence(path),
  scope:'controlled_teaching_fixture_only',currentFrozenValueVerified:false
 };
 if(!Object.hasOwn(additionalRuntimeFixtures,path))return null;
 return {...additionalRuntimeFixtures[path],verifiedCommit:'ae03d46cd2c8f7b6bf4b9823f907d2b3b7117e7e',workflowRunId:46259690142,workflowJobId:141336284046,scope:'controlled_teaching_fixture_only',currentFrozenValueVerified:false};
}
function runtimeReview(rows,core){
 const labels={controlled_fixture_pass:'已验证受控软件夹具',candidate_unverified:'候选字段，未登记独立运行时证据',not_current_quarter:'当前季度引擎不可直接校准',unclassified:'使用未核验',metadata:'元数据，不适用'};
 const ruleLabels={season_rule:'赛前冻结规则，按正式入口校验',business_catalog_rule:'业务目录规则，按正式快照入口校验',snapshot_compatibility:'保留历史声明，不作为正式季度赛制依据',legacy_business_declaration:'历史业务声明，非正式合同条款或季度准入输入',fleet_overridden:'正式季度由逐车车型及资产台账覆盖',non_fleet_placeholder:'本快照业务无车队配置，保留历史字段',unset_snapshot_option:'本快照未设置，由业务规则读取或默认'};
 const mapped=rows.map(r=>{
  const fixture=runtimeEvidenceFor(r.path);
  const status=r.modelUsage==='metadata'?'metadata':r.rangeStatus==='not_editable_in_current_quarter'?'not_current_quarter':r.modelUsage==='quarter_model_candidate'?(fixture?'controlled_fixture_pass':'candidate_unverified'):r.modelUsage==='not_yet_verified'?'unclassified':'not_current_quarter';
  return {...r,runtimeEvidenceStatus:status,runtimeEvidenceLabel:ruleLabels[r.modelUsage]??labels[status],runtimeEvidence:status==='controlled_fixture_pass'?fixture:null};
 });
 const counts=Object.fromEntries(Object.keys(labels).map(k=>[k,mapped.filter(r=>r.runtimeEvidenceStatus===k).length]));
 const businesses=Object.values(core).map(b=>{const prefix='/snapshot/businesses/'+b.businessId+'/',poolPrefix='/snapshot/marketPools/'+b.marketPoolId+'/';const own=mapped.filter(r=>r.path.startsWith(prefix)),pool=mapped.filter(r=>r.path.startsWith(poolPrefix));return {businessId:b.businessId,marketPoolId:b.marketPoolId,directFixtureCount:own.filter(r=>r.runtimeEvidenceStatus==='controlled_fixture_pass').length,directCandidateUnverified:own.filter(r=>r.runtimeEvidenceStatus==='candidate_unverified').length,sharedPoolFixtureCount:pool.filter(r=>r.runtimeEvidenceStatus==='controlled_fixture_pass').length,sharedPoolEvidenceNotAdditive:true};});
 return {rows:mapped,coverage:{scope:'registered_controlled_fixture_evidence_only',counts,businesses,independentApproval:false,productionReady:false,currentFrozenValueVerified:false,notice:'仅登记已有受控敏感性回归的具体路径；未登记不等于运行无效，静态范围及跨字段通过不等于运行时验证。共享需求池证据不得按业务重复计数；当前冻结值与真实行业数据仍未独立验证。'}};
}
function preview(s){
 const inv=inventory(s),fingerprint=L.hash(inv);
 const eligible=s.league.period===0&&!s.v5ParameterReview&&!Object.values(s.teams).some(t=>t.proposal||t.submitted)&&!s.audit.some(x=>x.action==='propose');
 const runtime=runtimeReview(rangeReview(inv),inv.core),calibration=s.league.config.calibration;
 const provenance=Provenance.review(runtime.rows,Calibration.fields(),calibration,Array.isArray(calibration?.changes)&&L.hash(calibration.changes)===calibration.changesHash);
 const baseline=require('./parameter-baseline-v5').review(provenance.rows,{league:require('../config/league.json'),snapshot:require('../config/full-business-teaching-scenario.json')}),rows=baseline.rows;
 const applicable=require('./parameter-applicability-v5').applicability;
 for(const r of rows){const a=applicable(r.path,s.league.config,s.league.snapshot,r.modelUsage);r.executionApplicability=a.kind;r.executionApplicabilityLabel=a.label;}
 const cross=Calibration.reviewCrossFields(s.league.config,s.league.snapshot);
 const crossFieldReview={ok:cross.ok,scope:cross.scope,checks:cross.checks,productionReady:false,independentApproval:false,notice:'仅为冻结教学配置的跨字段静态校验，不代表实际运营数据或独立签署；不改变主持人审阅指纹。'};
 return {...inv,rows,unclassified:rows.filter(r=>r.sourceType==='unclassified').length,
  unknownUnit:rows.filter(r=>r.modelUsage!=='metadata'&&r.unit===null).length,
  unknownUsage:runtime.coverage.counts.unclassified,provenanceCoverage:provenance.coverage,repositoryBaselineCoverage:baseline.coverage,runtimeCoverage:runtime.coverage,crossFieldReview,rangeCoverage:{catalogued:rows.filter(r=>r.bounds!==null).length,outside:rows.filter(r=>r.rangeStatus==='outside_single_value_bounds').length,notCatalogued:rows.filter(r=>r.rangeStatus==='not_catalogued').length,notEditable:rows.filter(r=>r.rangeStatus==='not_editable_in_current_quarter').length,scope:'single_value_only',crossFieldNotice:'单值范围不表示真实行业范围或运行时生效验证；业务票价排序、便民快巴8—28元教学票价等跨字段静态校验结果另列。'},fingerprint,eligible,review:s.v5ParameterReview??null,notice:'配置叶节点清单，不等于运行时有效字段或真实来源验证；未分类、单位未核验明确列出。主持人确认仅为教学参数快照审阅，不是独立审批或行业数据签署。'};
}
function confirm(s,b,actor){
 const p=preview(s);
 fail(actor.host&&p.eligible,'仅赛前未审批时允许主持人确认','CONFLICT');
 fail(b.confirm===true&&b.fingerprint===p.fingerprint&&b.parameterHash===p.parameterHash,'参数审阅预览失效','CONFLICT');
 fail(Object.keys(b).every(k=>['action','rev','confirm','fingerprint','parameterHash'].includes(k)),'非法参数审阅字段');
 return {schema:1,status:'host_acknowledged_teaching_snapshot',parameterHash:p.parameterHash,fingerprint:p.fingerprint,actorId:actor.id,acknowledgedAt:new Date().toISOString(),rowCount:p.rows.length,unclassified:p.unclassified,unknownUnit:p.unknownUnit,unknownUsage:p.unknownUsage,independentApproval:false,productionReady:false};
}
module.exports={inventory,preview,confirm};
