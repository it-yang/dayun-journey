'use strict';
// Projection of an already posted capital liquidation. It must never post a second journal.
function project(prior,record,opening,closing){
 if(!prior||!record||record.completed!==true||record.companyId!==prior.id||typeof record.id!=='string'||!/^Y(?:[1-9]|10)Q[1-4]$/.test(record.periodId))throw Error('invalid liquidation source');
 if(prior.phase==='exited'||prior.audit.some(a=>a.id===record.id+':liquidation-state'))throw Error('duplicate liquidation state');
 if(!opening||!closing||![opening.cash,opening.totalAssets,opening.debt].every(Number.isFinite)||!['cash','totalAssets','totalLiabilities','debt','totalEquity'].every(k=>closing[k]===0))throw Error('liquidation balance mismatch');
 const year=Number(record.periodId.match(/^Y(\d+)Q/)[1]),round=n=>Math.round(n*100)/100;
 const before={cash:opening.cash,asset:round(opening.totalAssets-opening.cash),debt:opening.debt,equity:round(opening.totalAssets-opening.debt)},after={cash:0,asset:0,debt:0,equity:0};
 const exit={year,periodId:record.periodId,source:'posted_capital_liquidation',operationId:record.id,priorPhase:prior.phase,capitalRecord:structuredClone(record)};
 return {...structuredClone(prior),cash:0,asset:0,debt:0,assets:Object.fromEntries(Object.keys(prior.assets).map(k=>[k,0])),phase:'exited',teamRole:'adviser',exit,audit:[...structuredClone(prior.audit),{year,id:record.id+':liquidation-state',type:'postedLiquidation',detail:{source:exit.source,operationId:record.id,periodId:record.periodId},before,after,delta:Object.fromEntries(Object.keys(after).map(k=>[k,round(after[k]-before[k])]))}]};
}
module.exports={project};
