'use strict';
function validateJournal(j) {
  const d=(j.entries||[]).filter(x=>x.side==='debit').reduce((s,x)=>s+x.amount,0);
  const c=(j.entries||[]).filter(x=>x.side==='credit').reduce((s,x)=>s+x.amount,0);
  if(Math.abs(d-c)>0.01) throw new Error('unbalanced journal');
  return true;
}
function createLedger(){return {journals:[],ids:[]};}
function postBatch(state, journals){
  const next=structuredClone(state||createLedger());
  for(const j of journals){validateJournal(j);if(next.ids.includes(j.id))throw new Error('duplicate journal');next.ids.push(j.id);next.journals.push(structuredClone(j));}
  return next;
}
module.exports={validateJournal,createLedger,postBatch};
