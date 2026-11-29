'use strict';
// The original operating engine owns assignments, energy costs and financial postings.
// The approved roster is an additional passenger-capacity ceiling, never extra supply.
function validate(cap,{league,teamId,event,active,hash,catalog}){
 if(cap===undefined)return;
 const fail=(ok,msg)=>{if(!ok)throw Error(msg);};
 const {proofHash,...proof}=cap??{};
 fail(cap?.source==='approved-roster-cap-v1'&&league.config.dispatchPolicy&&cap.teamId===teamId&&cap.period===league.period+1&&cap.parameterHash===league.parameterHash&&cap.eventHash===hash(event)&&proofHash===hash(proof),'排班运力约束指纹无效');
 if(league.config.dispatchRosterArchive===true){const r=cap.rosterArchive;fail(r&&Array.isArray(r.activities)&&r.activities.length>=1&&r.activities.length<=300&&r.initialSocKwh&&typeof r.initialSocKwh==='object'&&!Array.isArray(r.initialSocKwh)&&Buffer.byteLength(JSON.stringify(r),'utf8')<=65536&&hash(r)===cap.rosterHash,'排班留存原件指纹或容量非法');}else fail(cap.rosterArchive===undefined,'赛局未启用排班留存');
 fail(active.includes(cap.businessId)&&catalog.some(b=>b.id===cap.businessId&&b.revenuePolicy==='ticket_gross'&&b.unit==='人次'),'排班运力约束业务非法');
 fail(Array.isArray(cap.rows)&&cap.rows.length>0&&cap.rows.length<=3000,'排班约束明细非法');
 const ids=new Set();let total=0;
 for(const row of cap.rows){const k=JSON.stringify([row.type,row.routeId]);fail(['diesel','gasoline','electric'].includes(row.type)&&typeof row.routeId==='string'&&row.routeId.length>0&&Number.isSafeInteger(row.seatTrips)&&row.seatTrips>0&&row.seatTrips<=300000&&!ids.has(k),'排班约束分组非法');ids.add(k);total+=row.seatTrips;}
 fail(total===cap.seatTrips&&total<=300000,'排班运力合计不平');
}
function ceiling(cap,businessId,group,dedicated){
 if(!cap||cap.businessId!==businessId)return null;
 if(dedicated&&!group.line)return 0;
 return cap.rows.filter(row=>row.type===group.type&&(!dedicated||row.routeId===group.line.id)).reduce((sum,row)=>sum+row.seatTrips,0);
}
module.exports={validate,ceiling};
