'use strict';
// Teaching assumption: expense-only digital service, no intangible asset recognition.
// Launch quarter has no benefit; next eight quarters save 10% of HQ expense,
// capped by the actual modeled HQ cost, with 1 wan maintenance per active quarter.
const round=x=>Math.round(x*100)/100;
function validate(v){if(v!==0&&v!==20)throw Error('AI启动投入仅支持0或20万元');}
function advance(team,amount,period,config){validate(amount);const old=team.aiProject;const active=old&&period>old.start&&period<=old.start+8;
 if(amount&&(active||team.crisisPhase&&team.crisisPhase!=='normal'||team.status==='exited'))throw Error('AI项目尚在运行或企业处于危机/退出状态');
 if(amount)team.aiProject={start:period};
 const savings=active?round(config.headquartersAnnualWan/4*.1):0,maintenance=active?1:0;
 return {source:'teaching-expensed-digital-service',launchWan:amount,savingsWan:savings,maintenanceWan:maintenance,netExpenseWan:round(amount+maintenance-savings),active:!!active};
}
module.exports={validate,advance};
