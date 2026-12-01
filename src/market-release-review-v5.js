'use strict';
// Host-only projection of the last settled market, never a new market or accounting engine.
const E=require('./business-economics'),Season=require('./season-format'),L=require('./league');
const Hierarchy=require('./market-hierarchy-audit-v5');
const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0),round=n=>Math.round((n+Number.EPSILON)*100)/100;
const core=new Set(['custom_mobility_brokerage','enterprise_commute','tourism_charter','study_tourism','airport_shuttle','fastbus']);
function review(league){
 const h=league.history.at(-1);if(!h)return {status:'not_settled',businesses:[],pools:[],issues:[]};
 const issues=[],flag=(ok,code,details)=>{if(!ok)issues.push({code,...details})};
 const records=xs=>Array.isArray(xs)&&xs.every(x=>x!==null&&typeof x==='object'&&!Array.isArray(x));
 // A damaged settled snapshot cannot be presented as verified or crash the host dashboard.
 flag(records(h.rows)&&h.rows.every(r=>records(r.byBusiness)),'SETTLED_TEAM_ROWS_SHAPE',{});
 flag(records(h.results),'SETTLED_RESULT_ROWS_SHAPE',{});
 flag(records(h.pools),'SETTLED_POOL_ROWS_SHAPE',{});
 if(issues.length)return {status:'review_required',periodId:h.periodId,businesses:[],pools:[],issues,notice:'已结算市场底稿结构异常，请核查原存档；不确认市场或分业务成交，不修改经营账本。'};
 flag(L.hash({config:league.config,snapshot:league.snapshot})===league.parameterHash,'PARAMETER_HASH',{});
 const catalog=E.CATALOG.businesses,rows=h.rows,results=h.results,phase=Season.phaseForYear(h.year,league.config.years);
 const live=rows.filter(r=>!r.exited||r.byBusiness.length>0);
 flag(rows.length===8&&new Set(rows.map(r=>r.teamId)).size===8&&league.teams.every(t=>rows.some(r=>r.teamId===t.id)),'TEAM_COVERAGE',{});
 for(const r of rows){flag(r.financialCloseAudit?.status==='reconciled','CLOSE_NOT_RECONCILED',{teamId:r.teamId});if(live.includes(r))flag(r.byBusiness.length===catalog.length&&new Set(r.byBusiness.map(b=>b.id)).size===catalog.length&&catalog.every(b=>r.byBusiness.some(x=>x.id===b.id)),'BUSINESS_COVERAGE',{teamId:r.teamId});}
 for(const r of results){const b=catalog.find(x=>x.id===r.businessId);flag(b&&b.marketPoolId===r.marketPoolId&&b.revenuePolicy===r.revenuePolicy&&rows.some(x=>x.teamId===r.teamId)&&[r.servedUnits,r.poolUnits,r.capacityUnits,r.gmv,r.supplierSettlement,r.recognizedRevenue,r.directCost].every(n=>Number.isFinite(n)&&n>=0)&&r.servedUnits<=r.capacityUnits&&Math.abs(round(r.gmv-r.supplierSettlement-r.recognizedRevenue))<=.01,'RESULT_POLICY_OR_AMOUNT',{teamId:r.teamId,businessId:r.businessId});}
 const pools=E.CATALOG.marketPools.map(p=>{const matches=h.pools.filter(x=>x.poolId===p.id),m=matches[0];const posted=results.filter(x=>x.marketPoolId===p.id),served=sum(posted,x=>x.poolUnits);const valid=matches.length===1&&[m.gross,m.external,m.served,m.unmet].every(n=>Number.isSafeInteger(n)&&n>=0)&&m.gross===m.external+m.served+m.unmet&&m.served===served;flag(valid,'POOL_CONSERVATION',{poolId:p.id});
 const hierarchyIssues=[];
 if(m){try{hierarchyIssues.push(...Hierarchy.auditPool(m,posted));}catch{hierarchyIssues.push({code:'MARKET_HIERARCHY_INVALID',poolId:p.id});}}
 issues.push(...hierarchyIssues);
 return {poolId:p.id,status:valid&&!hierarchyIssues.length?'verified':'review_required',gross:m?.gross??null,served:m?.served??null,external:m?.external??null,unmet:m?.unmet??null,unit:m?.unit??null};});
 flag(h.pools.length===E.CATALOG.marketPools.length,'POOL_COVERAGE',{});
 const businesses=catalog.map(b=>{const active=league.config.gates[b.id]<=phase,rs=results.filter(r=>r.businessId===b.id);for(const row of live){const own=rs.filter(r=>r.teamId===row.teamId),br=row.byBusiness.find(x=>x.id===b.id);flag(br&&br.active===active&&br.servedUnits===sum(own,x=>x.servedUnits)&&br.revenueWan===round(sum(own,x=>x.recognizedRevenue)/10000)&&br.costWan===round(sum(own,x=>x.directCost)/10000),'BUSINESS_ROW_RECONCILIATION',{teamId:row.teamId,businessId:b.id});}
 if(!active)flag(!rs.length,'LOCKED_BUSINESS_RESULT',{businessId:b.id});if(b.id==='fastbus')flag(rs.every(r=>r.revenuePolicy==='ticket_gross'&&r.supplierSettlement===0&&r.gmv===r.recognizedRevenue),'FASTBUS_TICKET_POLICY',{businessId:b.id});
 return {id:b.id,name:b.name,core:core.has(b.id),poolId:b.marketPoolId,revenuePolicy:b.revenuePolicy,status:issues.some(issue=>issue.businessId===b.id)?'review_required':!active?'locked':rs.some(r=>r.servedUnits>0)?'settled_sales':'open_no_sales',teamsWithSales:new Set(rs.filter(r=>r.servedUnits>0).map(r=>r.teamId)).size};});
 return {status:issues.length?'review_required':'verified',periodId:h.periodId,phase,businesses,pools,issues,notice:'仅核对正式市场结算的11业务及8市场池；已锁定/开放无成交不等于业务缺失。独立合同、创新业务及资本交易另行核对，不重复计入票务；非真实参数审批或发布许可。'};
}
module.exports={review};
