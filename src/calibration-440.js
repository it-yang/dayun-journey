'use strict';
const L=require('./league'),E=require('./business-economics');
const defaultLeague=require('../config/league.json'),defaultSnapshot=require('../config/full-business-teaching-scenario.json');
const roots={league:defaultLeague,snapshot:defaultSnapshot};
const six={custom_mobility_brokerage:'定制客运（撮合）',enterprise_commute:'企业通勤',tourism_charter:'旅游包车',study_tourism:'研学文旅',airport_shuttle:'机场接驳',fastbus:'便民快巴'};
const allowedLeague=/^(initialCashWan|initialDebtWan|creditLimitWan|annualInterestRate|taxRate|marketScale|headquartersAnnualWan|marketingAnnualWan|receivableRatio|payableRatio|quarterlyChargeKwhPerTeam|customPassengersPerOrder|initialVehicles\.(diesel|gasoline|electric)|models\.(diesel|gasoline|electric)\.(seats|purchaseWan|lifeYears|residualRate|litresPer100Km|pricePerLitre|energyKwhPerKm|pricePerKwh|maintenanceAnnualYuan|insuranceAnnualYuan))$/;
const allowedSnapshot=/^(marketPools\.[a-z_]+\.(annualDemand|annualGrowthRate|externalChoiceShare|priceElasticity|h1DemandMultiplier|h2DemandMultiplier)|businesses\.[a-z_]+\.(marketShare|price\.(basePrice|minPrice|maxPrice)|capacity\.annualMaxUnits|fleet\.(initialVehicles|tripsPerVehiclePerDay|operatingDays|averageDistanceKm)|cost\.[A-Za-z]+|pricing\.commissionRate))$/;
function get(o,path){for(const k of path.split('.')){if(!o||!Object.hasOwn(o,k))throw Error('未知参数 '+path);o=o[k];}return o;}
function usage(path){if(/^snapshot\.businesses\.[a-z_]+\.cost\.(fuelPerVehicleKm|maintenancePerVehicleYear|insurancePerVehicleYear|depreciationPerVehicleYear|leaseCostPerVehicleYear)$/.test(path))return 'legacy_or_overridden_in_quarter_engine';if(path==='snapshot.businesses.tourism_charter.pricing.commissionRate')return 'outsourced_mode_only_not_used_by_current_quarter_engine';return 'quarter_model_candidate';}
function unit(p){if(/(Rate|Ratio|Share)$/.test(p))return '比例（0—1；增长率可为负）';if(/(Wan|purchaseWan)$/.test(p))return '万元';if(/pricePerLitre$/.test(p))return '元/升';if(/pricePerKwh$/.test(p))return '元/千瓦时';if(/litresPer100Km$/.test(p))return '升/百公里';if(/energyKwhPerKm$/.test(p))return '千瓦时/公里';if(/quarterlyChargeKwhPerTeam$/.test(p))return '千瓦时/季度/组';if(/(AnnualYuan|PerVehicleYear)$/.test(p))return '元/车/年';if(/(PerVehicleKm)$/.test(p))return '元/车公里';if(/(PerUnit|\.price\.)/.test(p))return '元/业务计量单位';if(/(annualDemand|annualMaxUnits)$/.test(p))return '对应市场池或业务单位/年';if(/tripsPerVehiclePerDay$/.test(p))return '班/车/日';if(/operatingDays$/.test(p))return '天/年';if(/averageDistanceKm$/.test(p))return '公里/班';if(/lifeYears$/.test(p))return '年';if(/initialVehicles/.test(p))return '辆（业务初始值为调度权重）';if(/seats$/.test(p))return '座';if(/fixedAnnualCost$/.test(p))return '元/年';return '模型系数';}
function fields(){const out=[];function walk(o,p,root){for(const [k,v] of Object.entries(o)){const key=p?p+'.'+k:k;if(v&&typeof v==='object'&&!Array.isArray(v))walk(v,key,root);else if(typeof v==='number'&&(root==='league'?allowedLeague:allowedSnapshot).test(key))out.push({path:root+'.'+key,defaultValue:v,unit:unit(root+'.'+key),modelUsage:usage(root+'.'+key),editable:usage(root+'.'+key)==='quarter_model_candidate'&&root+'.'+key!=='snapshot.businesses.tourism_charter.cost.supplierPayoutRate',sourceType:'teaching_assumption',status:'pending_evidence'});}}for(const [k,v] of Object.entries(roots))walk(v,'',k);return out;}
// Single-value teaching bounds. Cross-field and engine checks remain in build().
function valueBounds(p){
 let min=0,max=1e12,minExclusive=false,integer=/(annualDemand|annualMaxUnits|initialVehicles|tripsPerVehiclePerDay|operatingDays|seats)$/.test(p);
 if(p.endsWith('.annualGrowthRate')){min=-.5;max=1;}
 else{
  if(/(Rate|Ratio|Share)$/.test(p))max=1;
  if(p.endsWith('.externalChoiceShare'))max=.95;
  if(p.endsWith('.priceElasticity'))max=5;
  if(/DemandMultiplier$/.test(p)){min=.1;max=3;}
  if(/\.price\./.test(p)||p.endsWith('.averageDistanceKm'))minExclusive=true;
  if(p.endsWith('.operatingDays')){min=1;max=366;}
 }
 return {min,max,minExclusive,integer,scope:'single_value_teaching_validation'};
}
function validateValue(p,v){
 const b=valueBounds(p);
 if(!Number.isFinite(v)||Math.abs(v)>1e12)throw Error('有限数值 '+p);
 if(v<b.min||v>b.max||(b.minExclusive&&v===b.min))throw Error('参数范围 '+p);
 if(b.integer&&!Number.isInteger(v))throw Error('须为整数 '+p);
}
function validDate(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const t=new Date(v+'T00:00:00Z');return Number.isFinite(+t)&&t.toISOString().slice(0,10)===v;}
// Read-only cross-field review. Reuse the same rules and order as calibration import.
function reviewCrossFields(config,snapshot){
 const checks=[];
 const add=(id,label,ok,message,details={})=>checks.push({id,label,status:ok?'pass':'fail',message:ok?'':message,...details});
 try{L.validateConfig(config);add('league_config','赛制、授信及车型配置',true,'');}catch(e){add('league_config','赛制、授信及车型配置',false,e.message);}
 for(const [id,b] of Object.entries(snapshot.businesses)){
  if(b.revenuePolicy==='net_commission'&&b.cost?.supplierPayoutRate!=null){
   const commission=b.pricing.commissionRate,payout=b.cost.supplierPayoutRate;
   add('commission:'+id,'净佣金与供应商结算 · '+id,Number.isFinite(commission)&&Number.isFinite(payout)&&commission>=0&&commission<=1&&payout>=0&&payout<=1&&Math.abs(payout-(1-commission))<=0.010001,'佣金与供应商结算比例不匹配 '+id,{businessId:id,values:{commission,payout},paths:['snapshot.businesses.'+id+'.pricing.commissionRate','snapshot.businesses.'+id+'.cost.supplierPayoutRate']});
  }
 }
 const fb=snapshot.businesses.fastbus;
 add('fastbus_ticket_bounds','便民快巴教学票价边界',!(fb.price.minPrice<8||fb.price.maxPrice>28),'便民快巴仍须遵守教学票价范围8—28元',{businessId:'fastbus',values:{min:fb.price.minPrice,base:fb.price.basePrice,max:fb.price.maxPrice},paths:['snapshot.businesses.fastbus.price.minPrice','snapshot.businesses.fastbus.price.basePrice','snapshot.businesses.fastbus.price.maxPrice']});
 const audit=E.auditConfig(snapshot,{mode:'full',stage:4,orgCapability:100});
 // Split the existing authoritative business audit into display groups; do not invent a second validator.
 const groups=[
  ['price_order','各业务最低价≤基准价≤最高价',e=>e.code==='PRICE_BOUNDS_INVALID'],
  ['shared_pool','共享市场业务份额合计≤100%',e=>e.code==='SHARED_MARKET_SHARES_EXCEED_100'],
  ['business_config','业务准入、收入政策、运力、油电及市场池配置',e=>!['PRICE_BOUNDS_INVALID','SHARED_MARKET_SHARES_EXCEED_100'].includes(e.code)]
 ];
 for(const [id,label,select] of groups){
  const errors=audit.errors.filter(select);
  add(id,label,!errors.length,errors.length?'业务校准错误 '+JSON.stringify(errors):'',{errors,...(id==='shared_pool'?{values:audit.shareByPool}:{}),...(id==='price_order'?{values:Object.fromEntries(Object.entries(snapshot.businesses).map(([k,b])=>[k,b.price]))}:{})});
 }
 return {ok:checks.every(x=>x.status==='pass'),scope:'teaching_config_validation_only',checks,audit,productionReady:false,independentApproval:false};
}
function build(profile={schema:1,profileId:'teaching-default',changes:[]},years=8){if(profile.schema!==1||typeof profile.profileId!=='string'||!profile.profileId.trim()||!Array.isArray(profile.changes))throw Error('校准包格式错误');const config=structuredClone(defaultLeague),snapshot=structuredClone(defaultSnapshot),targets={league:config,snapshot},registry=Object.fromEntries(fields().map(f=>[f.path,{...f}]));const seen=new Set();for(const x of profile.changes){const p=x.path;if(!Object.hasOwn(registry,p)||seen.has(p))throw Error('未支持或重复校准参数 '+p);if(registry[p].editable===false||registry[p].modelUsage!=='quarter_model_candidate')throw Error('当前季度引擎未直接使用该参数，请校准车型或对应主工程字段 '+p);seen.add(p);validateValue(p,x.value);if(!['teaching_assumption','scenario_override','industry_observed','user_confirmed'].includes(x.sourceType))throw Error('来源类型错误 '+p);if(typeof x.sourceRef!=='string'||!x.sourceRef.trim()||typeof x.reason!=='string'||!x.reason.trim())throw Error('来源及说明必填 '+p);if(['industry_observed','user_confirmed'].includes(x.sourceType)&&(!validDate(x.effectiveDate)||typeof x.approvedBy!=='string'||!x.approvedBy.trim()))throw Error('行业或企业数据须有日期和审核人 '+p);const [root,...keys]=p.split('.');const key=keys.pop(),parent=keys.length?get(targets[root],keys.join('.')):targets[root];parent[key]=x.value;registry[p]={...registry[p],value:x.value,sourceType:x.sourceType,sourceRef:x.sourceRef,reason:x.reason,effectiveDate:x.effectiveDate??null,approvedBy:x.approvedBy??null,status:'declared_not_independently_verified'};if(root==='snapshot')snapshot.sourceRegistry[keys.concat(key).join('.')]={sourceType:x.sourceType,sourceRef:x.sourceRef,reason:x.reason,approvedBy:x.approvedBy??'',effectiveVersion:profile.profileId};}
config.years=years;snapshot.game.years=years;snapshot.game.decisionPeriodsPerYear=4;config.calibration={profileId:profile.profileId,changesHash:L.hash(profile.changes),changes:structuredClone(profile.changes),status:'candidate_not_independently_verified'};const review=reviewCrossFields(config,snapshot);const failed=review.checks.find(x=>x.status==='fail');if(failed)throw Error(failed.id==='price_order'||failed.id==='shared_pool'||failed.id==='business_config'?'业务校准错误 '+JSON.stringify(review.audit.errors):failed.message);const audit=review.audit;const state=L.initial(config,snapshot);return {config,snapshot,report:{profileId:profile.profileId,parameterHash:state.parameterHash,fields:Object.values(registry),businesses:audit.businessRows,marketPools:audit.poolRows,coreBusinesses:six,changed:seen.size,externallyVerified:0,productionReady:false,notes:['来源声明并不代表独立验证；默认均为教学假设。','共享市场需求只在marketPools配置一次。','车型实际台账、AI独立项目参数及真实运营记录需另行校准；未自动推断。']}};}
module.exports={build,fields,valueBounds,reviewCrossFields};
