'use strict';
// A custom title is an alias of a canonical seat. It cannot add rights or votes.
// Delegation is strictly draft-edit authority, never identity or approval authority.
const fail=(ok,msg,code='INVALID')=>{if(!ok)throw Object.assign(Error(msg),{code})};
function validate(policy,roles,size){
 if(policy.roleTitles!==undefined){const t=policy.roleTitles;fail(t&&typeof t==='object'&&!Array.isArray(t)&&Object.entries(t).every(([r,v])=>roles.slice(0,size).includes(r)&&typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=30&&!/[\x00-\x1f\x7f]/.test(v)),'自定义岗位名称无效');const names=roles.slice(0,size).map(r=>t[r]??r);fail(new Set(names).size===size,'岗位名称重复');}
 if(policy.editDelegation!==undefined)fail(typeof policy.editDelegation==='boolean','代理配置无效');
}
const enabled=s=>s.league.config.organizationPolicy?.editDelegation===true;
const current=s=>s.league.period+1;
function active(s,t,d){return enabled(s)&&s.league.period<s.league.config.years*4&&d.period===current(s)&&!d.revokedAt&&t.members.some(m=>m.id===d.from&&m.role===d.fromRole&&!m.credentialDisabled)&&t.members.some(m=>m.id===d.to&&m.role===d.toRole&&!m.credentialDisabled);}
function fieldsFor(s,t,a,base){return [...new Set([...base(s,a.role),...(t.editDelegations??[]).filter(d=>d.to===a.id&&active(s,t,d)).flatMap(d=>d.fields.filter(f=>base(s,d.fromRole).includes(f)))])];}
function grant(s,t,a,b,base){fail(enabled(s),'未启用草稿代理','FORBIDDEN');fail(b.rev===s.rev,'赛局版本冲突','CONFLICT');fail(!t.proposal&&!t.submitted,'提案后禁止新增授权','CONFLICT');const target=t.members.find(m=>m.id===b.target&&m.id!==a.id&&!m.credentialDisabled);fail(target,'代理人须为本组其他成员','FORBIDDEN');fail(Array.isArray(b.fields)&&b.fields.length&&new Set(b.fields).size===b.fields.length&&b.fields.every(f=>base(s,a.role).includes(f)),'只可转授本人原始字段','FORBIDDEN');fail(!(t.votingRecusals?.period===current(s)&&t.votingRecusals.ids.includes(a.id)),'回避成员不得新增代理','FORBIDDEN');t.editDelegations??=[];fail(!t.editDelegations.some(d=>active(s,t,d)&&d.from===a.id&&d.to===target.id),'已有有效授权');t.editDelegations.push({id:`D-${s.rev+1}`,from:a.id,fromRole:a.role,to:target.id,toRole:target.role,fields:[...b.fields],period:current(s),grantedAt:s.rev+1});}
function revoke(s,t,a,b){fail(enabled(s),'未启用草稿代理','FORBIDDEN');fail(b.rev===s.rev,'赛局版本冲突','CONFLICT');const d=t.editDelegations?.find(x=>x.id===b.delegationId&&active(s,t,x));fail(d&&(a.host||d.from===a.id||d.to===a.id),'仅授权人、代理人或主持人可撤销有效授权','FORBIDDEN');d.revokedAt=s.rev+1;d.revokedBy=a.id;}
function view(s,t){return (t.editDelegations??[]).filter(d=>d.period===current(s)).map(d=>({...structuredClone(d),active:active(s,t,d)}));}
// A rotation is a permanent revocation boundary, even if the same seats rotate back.
function revokeOnRotation(s,t,memberIds){
 const ids=new Set(memberIds);let count=0;
 for(const d of t.editDelegations??[]){if(d.period===current(s)&&!d.revokedAt&&(ids.has(d.from)||ids.has(d.to))){d.revokedAt=s.rev+1;d.revokedBy='HOST';count++;}}
 return count;
}
module.exports={validate,enabled,fieldsFor,grant,revoke,view,revokeOnRotation};
