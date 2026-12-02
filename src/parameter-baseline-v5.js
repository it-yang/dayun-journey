'use strict';
// Read-only repository teaching baseline comparison; never a source approval.
function lookup(roots,pointer){
 if(typeof pointer!=='string'||!pointer.startsWith('/'))return {found:false};
 const parts=pointer.slice(1).split('/');
 if(parts.some(k=>/~(?![01])/.test(k)))return {found:false};
 let value=roots;
 for(const part of parts){const key=part.replace(/~1/g,'/').replace(/~0/g,'~');if(value===null||typeof value!=='object'||!Object.hasOwn(value,key))return {found:false};value=value[key];}
 return {found:true,value};
}
const scalar=x=>x===null||typeof x==='string'||typeof x==='boolean'||typeof x==='number'&&Number.isFinite(x);
function review(rows,roots){
 const counts={metadata:0,matching_teaching_baseline:0,changed_from_teaching_baseline:0,missing_baseline_path:0,non_scalar_unverified:0};
 const unresolvedCounts={...counts};
 const mapped=rows.map(row=>{
  const base=lookup(roots,row.path);
  const status=row.modelUsage==='metadata'?'metadata':!base.found?'missing_baseline_path':!scalar(row.value)||!scalar(base.value)?'non_scalar_unverified':row.value===base.value?'matching_teaching_baseline':'changed_from_teaching_baseline';
  counts[status]++;
  if(['unclassified','unbound_source','declaration_invalid'].includes(row.provenanceStatus))unresolvedCounts[status]++;
  return {...row,repositoryBaselineStatus:status,repositoryBaselineValue:base.found&&scalar(base.value)&&status!=='metadata'?base.value:null};
 });
 return {rows:mapped,coverage:{scope:'repository_teaching_config_value_comparison_only',counts,unresolvedCounts,independentApproval:false,productionReady:false,notice:'仅比较仓库教学配置同路径原值；不替代来源声明、行业数据审核或实际运行证据，原来源状态保持不变。'}};
}
module.exports={review};
