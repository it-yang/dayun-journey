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
// Only reject unsupported terms independent of future quarter cash and balances.
// The settlement engine still checks actual debt status, balance and approvals.
function restructureTerms(debt,input){
 bankTerms(debt,input);
 if(debt?.debtKind==='intercompany-demand'&&((input.debtToEquity??0)!==0||input.newRate!==undefined||input.newMaturityPeriod!==undefined))reject('INTERNAL_LOAN_RESTRUCTURE_UNSUPPORTED','企业间借款仅支持现金偿还及双方决议批准的本金减免');
 if(debt?.creditorId==='VEHICLE_FINANCE'&&((input.haircut??0)!==0||(input.debtToEquity??0)!==0||input.newRate!==undefined||input.newMaturityPeriod!==undefined))reject('VEHICLE_FINANCE_RESTRUCTURE_UNSUPPORTED','车辆融资仅支持季度计划还款后的现金提前清偿，不支持修改期限利率及减免');
}
module.exports={bankTerms,crisisDebt,restructureTerms};
