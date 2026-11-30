'use strict';
function reject(code,message){throw Object.assign(Error(message),{code});}
function bankTerms(debt,input){
 if((debt?.creditorId==='BANK'||/^BANK-DEBT-T[1-8]$/.test(input?.debtId??''))&&(input.newRate!==undefined||input.newMaturityPeriod!==undefined))reject('BANK_TERMS_RESTRUCTURE_UNSUPPORTED','银行贷款利率与期限由冻结赛制确定，当前季度引擎不支持修改');
}
function crisisDebt(teamId,type,input,debts){
 if(type==='rescue')return;
 const id=input?.debtId??'BANK-DEBT-'+teamId;
 if(id!=='BANK-DEBT-'+teamId)reject('CRISIS_DEBT_SCOPE','危机重整仅允许本企业银行债务，企业间借款与车辆融资走独立流程');
 const debt=debts?.[id];
 if(debt&&(debt.debtorId!==teamId||debt.creditorId!=='BANK'))reject('CRISIS_DEBT_SCOPE','危机重整债务主体不一致');
 bankTerms(debt,{...input,debtId:id});
 return id;
}
module.exports={bankTerms,crisisDebt};
