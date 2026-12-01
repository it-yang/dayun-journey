'use strict';
// Separate teaching completion register. No additional journal or real-world repair claim.
const G=require('./governance'),L=require('./league'),R=require('./minute-dispatch-v5');
function reject(code,message){throw Object.assign(Error(message),{code});}
function recordCompletion(s,key,register,input){
 const actor=G.authenticate(s,key);
 if(actor.host||!['CEO','COO'].includes(actor.role))reject('FORBIDDEN','仅本组CEO或COO登记教学维修完工');
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['period','activityId','vehicleId','day','startMinute','endMinute','proofHash','confirm'].includes(k))||input.confirm!==true)reject('MAINTENANCE_COMPLETION_INVALID','需明确确认并提供原计划及模拟完成时间');
 if(!Array.isArray(register)||register.some(x=>!x||typeof x.id!=='string')||new Set(register.map(x=>x.id)).size!==register.length)reject('MAINTENANCE_REGISTER_INVALID','完工登记底稿无效');
 const h=R.history(s,key,input.period);
 if(h.status!=='archived'||h.proofHash!==input.proofHash||!Array.isArray(h.maintenanceWindows))reject('MAINTENANCE_SOURCE_UNVERIFIED','缺少原审批排班证明');
 const windows=h.maintenanceWindows.filter(w=>w.activityId===input.activityId&&w.vehicleId===input.vehicleId);
 if(windows.length!==1)reject('MAINTENANCE_SOURCE_UNVERIFIED','维修窗口不存在或重复');
 const w=windows[0];
 if(input.day!==w.day||!Number.isSafeInteger(input.startMinute)||!Number.isSafeInteger(input.endMinute)||input.startMinute<w.startMinute||input.endMinute>w.endMinute||input.startMinute>=input.endMinute)reject('MAINTENANCE_WINDOW_INVALID','教学完成时段须位于已审批维修窗口内');
 const id=JSON.stringify([actor.teamId,input.period,input.activityId]);
 if(register.some(x=>x.id===id))reject('MAINTENANCE_COMPLETION_DUPLICATE','原维修计划已登记完工');
 const completion={id,teamId:actor.teamId,actorId:actor.id,role:actor.role,period:input.period,activityId:w.activityId,vehicleId:w.vehicleId,day:w.day,startMinute:input.startMinute,endMinute:input.endMinute,minutes:input.endMinute-input.startMinute,proofHash:h.proofHash,rosterHash:h.rosterHash,source:'participant-confirmed-teaching-completion',status:'completed_teaching',actualCompletionVerified:false,accountingEffect:'none',additionalExpenseWan:0};
 return {register:[...structuredClone(register),completion],completion:structuredClone(completion),gameHash:L.hash(s)};
}
module.exports={recordCompletion};
