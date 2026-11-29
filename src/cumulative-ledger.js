'use strict';
// Canonical enterprise book. Source transaction ledger is retained unchanged for traceability.
const L=require('./ledger'), A=require('./quarter-close-audit'), crypto=require('node:crypto');
const cents=x=>Math.round(x*100), digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function fail(msg,details={}){throw Object.assign(Error(msg),{code:'CUMULATIVE_LEDGER_MISMATCH',details});}
function balances(book,teamId){return Object.fromEntries(L.trialBalance(book,teamId).map(r=>[r.account,cents(r.netDebit)]));}
function verify(book,teamId,expected){const b=balances(book,teamId);for(const [k,sign] of Object.entries(A.balanceSigns))if((b[k]||0)!==cents(expected[k])*sign)fail('累计账余额不连续',{teamId,account:k,actual:(b[k]||0)/100,expected:expected[k]*sign});for(const [k,v] of Object.entries(b))if(!Object.hasOwn(A.balanceSigns,k)&&v!==0)fail('期末非资产负债科目未结清',{teamId,account:k,amount:v/100});}
function append(book,openingLeague,closedLeague,sourceLedger,periodId,audits){
 const prior=openingLeague.period, next=prior+1;
 if(book&&book.through!==prior)fail('累计账期间不连续');
 const n=book?structuredClone(book):{schemaVersion:1,startOrdinal:next,through:prior,historyCoverage:prior===0?'full-season':'legacy-opening-only',ledger:L.createLedger(),periods:[]};
 if(book){const old=sourceLedger.journals.filter(j=>n.periods.some(p=>p.periodId===j.periodId));if(digest(old)!==n.sourceDigest)fail('历史来源凭证已变更');}
 if(audits.some(a=>a.status!=='reconciled'))fail('存在未对账的季度', {audits:audits.filter(a=>a.status!=='reconciled').map(a=>({teamId:a.teamId,differences:a.differences,unmappedAccounts:a.unmappedAccounts,unclassifiedCash:a.unclassifiedCash}))});
 const opening=[];
 if(!book){for(const t of openingLeague.teams){const j=A.buildOpening(t.id,periodId,t.balance);if(j.entries.length)opening.push({...j,source:'canonical-opening-posted'});}if(opening.length)n.ledger=L.postBatch(n.ledger,opening);}
 for(const t of openingLeague.teams)verify(n.ledger,t.id,t.balance);
 const ids=new Set(openingLeague.teams.map(t=>t.id)), js=sourceLedger.journals.filter(j=>j.periodId===periodId), moves=[];
 // Preserve one journal per source journal per enterprise; external counterparties are outside this book.
 for(const j of js){L.validateJournal(j);for(const teamId of ids){const entries=j.entries.filter(e=>e.teamId===teamId).map(e=>{const account=A.canonicalAccount(e,j);if(!account)fail('未映射科目',{journalId:j.id,account:e.account});return {...e,account};});if(!entries.length)continue;const net=entries.reduce((s,e)=>s+(e.side==='debit'?1:-1)*cents(e.amount),0);if(net!==0)fail('单企业凭证不平',{journalId:j.id,teamId,net});moves.push({id:`CAN:${j.id}:${teamId}`,periodId,source:'canonical-source-posted',sourceJournalId:j.id,entries});}}
 if(moves.length)n.ledger=L.postBatch(n.ledger,moves);
 const closes=audits.filter(a=>a.closingJournal.entries.length).map(a=>({...a.closingJournal,source:'canonical-pnl-close-posted'}));if(closes.length)n.ledger=L.postBatch(n.ledger,closes);
 for(const t of closedLeague.teams)verify(n.ledger,t.id,t.balance);
 n.through=next;n.periods.push({periodId,sourceCount:js.length,openingCount:opening.length,movementCount:moves.length,closingCount:closes.length});n.sourceDigest=digest(sourceLedger.journals.filter(j=>n.periods.some(p=>p.periodId===j.periodId)));return n;
}
module.exports={append,verify};
