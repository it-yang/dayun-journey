'use strict';
const L=require('./league'),Calibration=require('./calibration-440');
const fail=(ok,msg,code='INVALID')=>{if(!ok)throw Object.assign(Error(msg),{code})};
const ptr=parts=>'/'+parts.map(x=>String(x).replace(/~/g,'~0').replace(/\//g,'~1')).join('/');
function inventory(s){
 const {config,snapshot,parameterHash}=s.league;
 fail(L.hash({config,snapshot})===parameterHash,'赛季参数指纹不一致','CONFLICT');
 const fields=new Map(Calibration.fields().map(x=>[x.path,x])),changes=new Map((config.calibration?.changes||[]).map(x=>[x.path,x])),rows=[];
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
function preview(s){
 const inv=inventory(s),fingerprint=L.hash(inv);
 const eligible=s.league.period===0&&!s.v5ParameterReview&&!Object.values(s.teams).some(t=>t.proposal||t.submitted)&&!s.audit.some(x=>x.action==='propose');
 return {...inv,fingerprint,eligible,review:s.v5ParameterReview??null,notice:'配置叶节点清单，不等于运行时有效字段或真实来源验证；未分类、单位未核验明确列出。主持人确认仅为教学参数快照审阅，不是独立审批或行业数据签署。'};
}
function confirm(s,b,actor){
 const p=preview(s);
 fail(actor.host&&p.eligible,'仅赛前未审批时允许主持人确认','CONFLICT');
 fail(b.confirm===true&&b.fingerprint===p.fingerprint&&b.parameterHash===p.parameterHash,'参数审阅预览失效','CONFLICT');
 fail(Object.keys(b).every(k=>['action','rev','confirm','fingerprint','parameterHash'].includes(k)),'非法参数审阅字段');
 return {schema:1,status:'host_acknowledged_teaching_snapshot',parameterHash:p.parameterHash,fingerprint:p.fingerprint,actorId:actor.id,acknowledgedAt:new Date().toISOString(),rowCount:p.rows.length,unclassified:p.unclassified,unknownUnit:p.unknownUnit,unknownUsage:p.unknownUsage,independentApproval:false,productionReady:false};
}
module.exports={inventory,preview,confirm};
