'use strict';
// Read-only source attribution. A matching fixture or declared source is not actual data approval.
const nonempty=x=>typeof x==='string'&&x.trim().length>0;
const types=['teaching_assumption','scenario_override','industry_observed','user_confirmed'];
function dateOK(x){if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x))return false;const d=new Date(x+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===x;}
function fieldPathForPointer(pointer){
 if(typeof pointer!=='string'||!pointer.startsWith('/')||/~(?![01])/.test(pointer))return null;
 const parts=pointer.slice(1).split('/').map(k=>k.replace(/~1/g,'/').replace(/~0/g,'~'));
 if(!['league','snapshot'].includes(parts[0])||parts.some(p=>!p||p.includes('/')))return null;
 // A literal dot in a stored key is not a nested calibration catalogue field.
 return parts.some(part=>part.includes('.'))?null:parts.join('.');
}
function review(rows,fields,calibration,changesHashMatches){
 const catalog=new Map(fields.map(f=>[f.path,f])),changes=new Map();
 const list=Array.isArray(calibration?.changes)?calibration.changes:[];
 for(const c of list){if(!c||typeof c.path!=='string')continue;const xs=changes.get(c.path)||[];xs.push(c);changes.set(c.path,xs);}
 const labels={metadata:'元数据',teaching_default:'与默认教学值一致',declared_value_bound:'值匹配的来源声明（未独立核实）',declaration_invalid:'来源声明不一致或不完整',unbound_source:'旧来源未与当前值绑定',unclassified:'缺少可核实来源'};
 const mapped=rows.map(r=>{
  const path=fieldPathForPointer(r.path),field=catalog.get(path),cs=changes.get(path)||[],c=cs[0];
  let status='unclassified',effectiveSourceType=null,sourceRef=null,effectiveDate=null,reviewer=null,sourceVersion=null;
  if(r.modelUsage==='metadata')status='metadata';
  else if(cs.length){
   const valid=cs.length===1&&changesHashMatches===true&&nonempty(calibration?.profileId)&&field&&field.editable!==false&&field.modelUsage==='quarter_model_candidate'&&Number.isFinite(r.value)&&c.value===r.value&&r.rangeStatus!=='outside_single_value_bounds'&&types.includes(c.sourceType)&&nonempty(c.sourceRef)&&nonempty(c.reason)&&(!['industry_observed','user_confirmed'].includes(c.sourceType)||(dateOK(c.effectiveDate)&&nonempty(c.approvedBy)));
   status=valid?'declared_value_bound':'declaration_invalid';
   if(valid){effectiveSourceType=c.sourceType;sourceRef=c.sourceRef;effectiveDate=c.effectiveDate??null;reviewer=c.approvedBy??null;sourceVersion=calibration.profileId;}
  }else if(field&&Number.isFinite(r.value)&&field.defaultValue===r.value&&r.rangeStatus!=='outside_single_value_bounds'){status='teaching_default';effectiveSourceType='teaching_assumption';sourceRef='repository teaching baseline';sourceVersion='frozen parameter catalog default';}
  else if(r.sourceType!=='unclassified'&&r.sourceType!=null)status='unbound_source';
  return {...r,provenanceStatus:status,provenanceLabel:labels[status],effectiveSourceType,effectiveSourceRef:sourceRef,effectiveSourceDate:effectiveDate,effectiveSourceReviewer:reviewer,effectiveSourceVersion:sourceVersion,currentValueIndependentlyVerified:false};
 });
 const counts=Object.fromEntries(Object.keys(labels).map(k=>[k,mapped.filter(r=>r.provenanceStatus===k).length]));
 const orphanDeclarations=[...changes.keys()].filter(p=>!rows.some(r=>fieldPathForPointer(r.path)===p));
 return {rows:mapped,coverage:{counts,orphanDeclarations,changesHashMatches:calibration?changesHashMatches===true:null,independentApproval:false,productionReady:false,notice:'来源值绑定仅核对冻结值、默认教学目录及声明完整性；不验证外部证据或审核人身份。未绑定的旧标签不作为当前值来源，不改变原快照审阅指纹。'}};
}
module.exports={review,fieldPathForPointer};
