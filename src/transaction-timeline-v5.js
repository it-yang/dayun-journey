'use strict';
// Read-only projection of committed actions; never invent missing history timestamps.
const acts=new Set(['contractCreate','contractOffer','contractCounter','contractAccept','contractExternalAccept','contractWithdraw','contractApprove','contractActivate','contractTerminate','contractStageSettlement','capitalResolutionPropose','capitalResolutionVote','capitalResolutionClose','capitalStage','crisisStage']);
function reference(b,n){
 if(!acts.has(b.action))return {};
 if(b.action.startsWith('contract')){
  const id=b.action==='contractCreate'?b.contract.id:b.contractId,c=n.transactions.contracts[id];
  return {transactionRef:{kind:'contract',id,...(b.action==='contractStageSettlement'?{}:{historyIndex:c.history.length-1}),status:c.status}};
 }
 if(b.action.startsWith('capitalResolution')){
  const id=b.action==='capitalResolutionPropose'?b.id:b.resolutionId,r=n.transactions.capitalState.resolutions[id];
  return {transactionRef:{kind:'resolution',id,historyIndex:r.history.length-1,status:r.status}};
 }
 return {transactionRef:{kind:b.action==='capitalStage'?'capital':'crisis',id:b.input.id,status:'staged',type:b.type}};
}
const event=a=>({seq:a.seq,at:a.at,period:a.period,actor:a.actor,role:a.role,action:a.action,status:a.transactionRef?.status??null,journalIds:[],source:'governance-audit'});
function project(s,actor,visible){
 const tx=s.transactions||{},audit=s.audit||[],refs=audit.filter(a=>a.transactionRef),batches=tx.settlementHistory||[],journalIds=new Set((tx.ledger?.journals||[]).map(j=>j.id));
 const contracts=visible.contracts.map(c=>{
  const own=refs.filter(a=>a.transactionRef.kind==='contract'&&a.transactionRef.id===c.id),events=[];
  for(const [i,h] of (c.history||[]).entries()){
   const a=own.find(a=>a.transactionRef.historyIndex===i);
   if(a){events.push(event(a));continue;}
   const settled=h.actor==='settlement-engine'&&h.periodId;
   const link=settled?batches.find(b=>b.periodId===h.periodId)?.contractJournalRefs?.find(x=>x.contractId===c.id):null;
   const m=settled&&/^Y(\d+)Q([1-4])$/.exec(h.periodId);
   const close=link&&m?audit.find(a=>a.action==='settle'&&a.period===(Number(m[1])-1)*4+Number(m[2])):null;
   events.push({seq:close?.seq??null,at:close?.at??null,period:h.periodId??null,actor:close?.actor??h.actor??null,role:close?.role??null,action:settled?'contractSettled':'legacyContractState',status:h.to,journalIds:(link?.journalIds||[]).filter(id=>journalIds.has(id)),source:link?'settlement-ledger-reference':'legacy-history-time-unavailable'});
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
 const operations=actor.host?refs.filter(a=>['capital','crisis'].includes(a.transactionRef.kind)).map(a=>({kind:a.transactionRef.kind,id:a.transactionRef.id,type:a.transactionRef.type,status:'staged-record',events:[event(a)],risks:[]})):[];
 return {scope:'role_scoped_committed_events',rows:[...contracts,...resolutions,...operations],notice:'仅显示已提交操作及业务拒绝状态；历史缺失时间不补造。HTTP拒绝及失败结算不写入赛局；资本/危机结算关联、冲正及完整风险规则仍待。'};
}
module.exports={reference,project};
