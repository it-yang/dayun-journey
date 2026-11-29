'use strict';
// Read-only projection of committed actions; never invent missing history timestamps.
const acts=new Set(['contractCreate','contractOffer','contractCounter','contractAccept','contractExternalAccept','contractWithdraw','contractApprove','contractActivate','contractTerminate','contractStageSettlement','capitalResolutionPropose','capitalResolutionVote','capitalResolutionClose','capitalStage','crisisStage']);
function reference(b,n){
 if(b.action==='transactionCancelPending'){const x=n.transactions.cancelledPending.at(-1);return {transactionRef:{kind:x.kind,id:x.id,type:x.type,status:'cancelled-pending',reason:x.reason,inputHash:x.inputHash}};}
 if(!acts.has(b.action))return {};
 if(b.action.startsWith('contract')){
  const id=b.action==='contractCreate'?b.contract.id:b.contractId,c=n.transactions.contracts[id];
  return {transactionRef:{kind:'contract',id,...(b.action==='contractStageSettlement'?{}:{historyIndex:c.history.length-1}),status:c.status}};
 }
 if(b.action.startsWith('capitalResolution')){
  const id=b.action==='capitalResolutionPropose'?b.id:b.resolutionId,r=n.transactions.capitalState.resolutions[id];
  return {transactionRef:{kind:'resolution',id,historyIndex:r.history.length-1,status:r.status}};
 }
 return {transactionRef:{kind:b.action==='capitalStage'?'capital':'crisis',id:b.input.id,status:'staged',type:b.type,resolutionIds:[b.input.resolutionId,b.input.creditorResolutionId].filter(x=>typeof x==='string'&&x.length>0)}};
}
const event=a=>({seq:a.seq,at:a.at,period:a.period,actor:a.actor,role:a.role,action:a.action,status:a.transactionRef?.status??null,...(a.transactionRef?.reason?{reason:a.transactionRef.reason}:{}),journalIds:[],source:'governance-audit'});
function project(s,actor,visible){
 const tx=s.transactions||{},audit=s.audit||[],refs=audit.filter(a=>a.transactionRef),batches=tx.settlementHistory||[],journalById=new Map((tx.ledger?.journals||[]).map(j=>[j.id,j]));
 const contracts=visible.contracts.map(c=>{
  const own=refs.filter(a=>a.transactionRef.kind==='contract'&&a.transactionRef.id===c.id),events=[];
  for(const [i,h] of (c.history||[]).entries()){
   const a=own.find(a=>a.transactionRef.historyIndex===i);
   if(a){events.push(event(a));continue;}
   const settled=h.actor==='settlement-engine'&&h.periodId;
   const link=settled?batches.find(b=>b.periodId===h.periodId)?.contractJournalRefs?.find(x=>x.contractId===c.id):null;
   const m=settled&&/^Y(\d+)Q([1-4])$/.exec(h.periodId);
   const close=link&&m?audit.find(a=>a.action==='settle'&&a.period===(Number(m[1])-1)*4+Number(m[2])):null;
   events.push({seq:close?.seq??null,at:close?.at??null,period:h.periodId??null,actor:close?.actor??h.actor??null,role:close?.role??null,action:settled?'contractSettled':'legacyContractState',status:h.to,journalIds:(link?.journalIds||[]).filter(id=>journalById.get(id)?.periodId===h.periodId),source:link?'settlement-ledger-reference':'legacy-history-time-unavailable'});
  }
  for(const a of own.filter(a=>a.transactionRef.historyIndex===undefined)){const e=event(a),next=events.findIndex(x=>x.seq!==null&&x.seq>e.seq);if(next<0)events.push(e);else events.splice(next,0,e);}
  const risks=[];
  if(c.status==='defaulted')risks.push({code:'CONTRACT_DEFAULTED',label:'合同已违约'});
  if(['draft','offered','countered','accepted','approved'].includes(c.status))risks.push({code:'NOT_ACTIVE',label:'合同尚未生效'});
  if(c.status==='active'&&tx.pending?.contractSettlements?.some(x=>x.contractId===c.id))risks.push({code:'STAGED_NOT_SETTLED',label:'已暂存，等待主持人季度结算'});
  return {kind:'contract',id:c.id,type:c.type,status:c.status,events,risks};
 });
 const resolutions=Object.values(actor.host?visible.capital?.resolutions||{}:visible.resolutions||[]).map(r=>{
  const own=refs.filter(a=>a.transactionRef.kind==='resolution'&&a.transactionRef.id===r.id);
  const events=(r.history||[]).map((h,i)=>{const a=own.find(a=>a.transactionRef.historyIndex===i);return a?event(a):{seq:null,at:null,period:null,actor:h.holderId??(h.action==='proposed'?r.proposedBy:null),role:null,action:'legacyResolution:'+h.action,status:h.status??null,journalIds:[],source:'legacy-history-time-unavailable'};});
  return {kind:'resolution',id:r.id,type:r.type,status:r.status,events,risks:r.status==='rejected'?[{code:'RESOLUTION_REJECTED',label:'股东决议未通过'}]:r.status==='open'?[{code:'RESOLUTION_OPEN',label:'股东决议等待表决'}]:[]};
 });
 const operations=[];
 if(actor.host){
  const rows=new Map(),key=(kind,id)=>JSON.stringify([kind,id]);
  const get=(kind,id,type)=>{const k=key(kind,id);if(!rows.has(k))rows.set(k,{kind,id,type,status:'staged-record',events:[],risks:[],resolutionIds:[]});return rows.get(k);};
  for(const a of refs.filter(a=>['capital','crisis'].includes(a.transactionRef.kind))){
   const t=a.transactionRef,r=get(t.kind,t.id,t.type);r.events.push(event(a));if(t.status==='cancelled-pending'){r.status='cancelled-pending';r.risks=[];}else r.resolutionIds=t.resolutionIds||[];
  }
  // Legacy pending operations may have no structured action reference. Do not invent actor/time.
  for(const [kind,pending] of [['capital',tx.pending?.capitalActions||[]],['crisis',tx.pending?.crisisActions||[]]])for(const x of pending){
   const r=get(kind,x.input.id,x.type);r.status='pending';r.resolutionIds=[x.input.resolutionId,x.input.creditorResolutionId].filter(v=>typeof v==='string'&&v.length>0);
   if(!r.events.length)r.events.push({seq:null,at:null,period:x.input.periodId??null,actor:null,role:null,action:'legacyOperationStaged',status:'staged',journalIds:[],source:'legacy-history-time-unavailable'});
   r.risks.push({code:'STAGED_NOT_SETTLED',label:'已暂存，等待主持人季度结算'});
   if(!r.resolutionIds.length||r.resolutionIds.some(id=>tx.capitalState?.resolutions?.[id]?.status!=='approved'))r.risks.push({code:'RESOLUTION_NOT_CONFIRMED',label:'决议编号缺失或尚未批准（非完整交易资格校验）'});
  }
  for(const b of batches)for(const x of b.operationJournalRefs||[]){
   const r=get(x.kind,x.id,x.type),m=/^Y(\d+)Q([1-4])$/.exec(b.periodId),close=m?audit.find(a=>a.action==='settle'&&a.period===(Number(m[1])-1)*4+Number(m[2])):null;
   r.status='settled';r.risks=[];
   const actual=(x.journalIds||[]).filter(id=>journalById.get(id)?.periodId===b.periodId);
   r.events.push({seq:close?.seq??null,at:close?.at??null,period:b.periodId,actor:close?.actor??null,role:close?.role??null,action:x.kind==='capital'?'capitalSettled':'crisisSettled',status:'settled',journalIds:actual,source:'settlement-ledger-reference'});
   if(actual.length!==(x.journalIds||[]).length)r.risks.push({code:'JOURNAL_REFERENCE_MISSING',label:'结算凭证引用缺失或期间不匹配'});
  }
  operations.push(...rows.values());
 }
 return {scope:'role_scoped_committed_events',rows:[...contracts,...resolutions,...operations],notice:'仅显示已提交操作及业务拒绝状态；历史缺失时间不补造。HTTP拒绝及失败结算不写入赛局；资本/危机明细仅主持人可见；旧结算缺少精确关联不补造；主持人可撤销未入账的暂存交易；不得改写已结算账本。拒绝请求另有独立审计；已入账冲正及完整风险规则仍待。'};
}
module.exports={reference,project};
