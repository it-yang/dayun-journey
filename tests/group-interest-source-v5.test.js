'use strict';
const test=require('node:test'),a=require('node:assert/strict'),V=require('../src/group-interest-source-v5');
const debt={id:'LOAN',debtorId:'T1',creditorId:'T2'},p='Y1Q3',prefix='IL:LOAN:'+p+':';
const j=(id,team,accounts,n)=>({id:prefix+id,periodId:p,entries:accounts.map(([account,side])=>({teamId:team,account,side,amount:n}))});
function fixture(){return [j('accrue:debtor','T1',[['InterestExpense','debit'],['IntercompanyInterestPayable','credit']],2),j('accrue:creditor','T2',[['IntercompanyInterestReceivable','debit'],['IntercompanyInterestIncome','credit']],2),j('pay:debtor','T1',[['IntercompanyInterestPayable','debit'],['Cash','credit']],1),j('pay:creditor','T2',[['Cash','debit'],['IntercompanyInterestReceivable','credit']],1)];}
test('AUD-35 paired interest journals verify accrual and partial payment without altering sources',()=>{const x=fixture(),before=JSON.stringify(x);a.equal(V.verify(x,debt,p,2,1),true);a.equal(JSON.stringify(x),before);a.equal(V.verify(x.slice(0,2),debt,p,2,0),true);a.equal(V.verify([],debt,p,0,0),true);});
test('AUD-35 missing duplicate or misattributed loan journal rejects elimination evidence',()=>{for(const corrupt of [x=>x.pop(),x=>x.push(x[0]),x=>x[0].periodId='Y1Q2',x=>x[1].entries[0].teamId='T3',x=>x[2].entries[0].amount=2,x=>x[3].entries[0].side='credit',x=>x[0].entries.push(x[0].entries[0])]){const x=fixture();corrupt(x);a.equal(V.verify(x,debt,p,2,1),false);}a.equal(V.verify(fixture(),debt,p,2,0),false);});

test('AUD35 interest elimination rejects sub-cent matched amounts and invalid counterparties even with matching journals',()=>{
 const x=fixture();x.slice(0,2).forEach(j=>j.entries.forEach(e=>e.amount=2.001));
 a.equal(V.verify(x,debt,p,2.001,1),false);
 for(const d of [{...debt,creditorId:'T1'},{...debt,debtorId:''},{...debt,id:''}])a.equal(V.verify([],d,p,0,0),false);
 a.equal(V.verify([],debt,'Y1Q5',0,0),false);
 const j=fixture()[0],entries=[j.entries[0],j.entries[0]];a.equal(V.matchesJournal([j],j.id,p,entries),false);
 a.equal(V.matchesJournal([j],j.id,p,[]),false);
});
