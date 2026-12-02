'use strict';
// Read-only detailed teaching roster. The current quarter engine remains authoritative.
const G=require('./governance'),L=require('./league'),D=require('./dispatch-policy'),Life=require('./vehicle-lifecycle-v5'),E=require('./business-economics'),Season=require('./season-format');
const fail=(ok,msg,code='INVALID')=>{if(!ok)throw Object.assign(Error(msg),{code});};
const round=n=>Math.round(n*10000)/10000;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
function context(s,key){
 const actor=G.authenticate(s,key);fail(!actor.host,'仅本组学员','FORBIDDEN');
 const l=s.league,c=l.config,p=l.period+1,own=l.teams.find(t=>t.id===actor.teamId),team=s.teams[actor.teamId];
 fail(p<=c.years*4,'赛季已结束');fail(own.status!=='exited'&&own.crisisPhase==='normal','企业当前不可新增运营','FORBIDDEN');
 const policy=c.dispatchPolicy;fail(policy,'赛季未启用调度策略','FORBIDDEN');D.validate(policy);
 const vehicles=structuredClone(own.vehicles),blocked=Life.prepare(vehicles,c.lifecyclePolicy,p).blocked;
 const stage=Season.phaseForYear(Math.floor((p-1)/4)+1,c.years);
 const routes=E.CATALOG.businesses.filter(b=>c.gates[b.id]<=stage&&l.snapshot.businesses[b.id]?.enabled&&l.snapshot.businesses[b.id].fleet.initialVehicles!=null).flatMap(b=>{
  const f=l.snapshot.businesses[b.id].fleet,lines=c.lineMarketPolicy?.pools[b.marketPoolId];
  const make=(id,distanceKm,origin,destination)=>({businessId:b.id,businessLabel:b.name??b.id,routeId:id,distanceKm,origin,destination,maxTripsPerVehicleDay:f.tripsPerVehiclePerDay,operatingDays:Math.min(92,Math.floor(f.operatingDays/4)),seatUnit:'seat-trip'});
  return lines?.length?lines.map(x=>make(x.id,x.distanceKm,x.origin,x.destination)):[make(b.id,f.averageDistanceKm,null,null)];
 });
 const vehicleRows=vehicles.map(v=>{const m=c.models[v.type],capacity=v.type==='electric'?(v.batteryCapacityKwh??policy.batteryCapacityKwh)*(v.lifecycle?.batteryHealth??100)/100:null;return {id:v.id,type:v.type,seats:m.seats,blocked:blocked.has(v.id),capacityKwh:capacity,reserveKwh:capacity===null?null:capacity*policy.reserveFraction,energyPerKm:v.type==='electric'?m.energyKwhPerKm:m.litresPer100Km/100};});
 const drivers=Array.from({length:policy.driversPerTeam},(_,i)=>actor.teamId+'-D'+(i+1));
 const resourceFingerprint=L.hash({teamId:actor.teamId,parameterHash:l.parameterHash,p,vehicleRows,routes,event:s.event});
 const contextFingerprint=L.hash({resourceFingerprint,revision:team.revision});
 return {actor,l,c,p,team,policy,vehicleRows,drivers,routes,contextFingerprint,resourceFingerprint};
}
function options(s,key){
 const actor=G.authenticate(s,key);fail(!actor.host,'仅本组学员','FORBIDDEN');
 const l=s.league,c=l.config,own=l.teams.find(t=>t.id===actor.teamId);
 fail(c.dispatchPolicy,'赛季未启用调度策略','FORBIDDEN');
 if(l.period>=c.years*4||own.status==='exited'||own.crisisPhase!=='normal')return {readOnly:true,historyOnly:true,teamId:actor.teamId,period:l.period+1,settledThrough:l.period,parameterHash:l.parameterHash,rosterArchiveEnabled:c.dispatchRosterArchive===true,reason:l.period>=c.years*4?'赛季已结束':own.status==='exited'?'企业已退出':'企业处于危机状态',vehicles:[],drivers:[],routes:[],ticketBusinesses:[],canAttach:false,capacityConstraint:null,policy:structuredClone(c.dispatchPolicy),limits:{maxActivities:0,maxServiceDay:0}};
 const x=context(s,key);return {readOnly:true,teamId:x.actor.teamId,period:x.p,revision:x.team.revision,parameterHash:x.l.parameterHash,contextFingerprint:x.contextFingerprint,vehicles:x.vehicleRows,drivers:x.drivers,routes:x.routes,policy:structuredClone(x.policy),capacityConstraint:x.team.draft.dispatchCap??null,rosterArchiveEnabled:x.c.dispatchRosterArchive===true,canAttach:['CEO','COO'].includes(x.actor.role),ticketBusinesses:[...new Set(x.routes.filter(r=>E.CATALOG.businesses.some(b=>b.id===r.businessId&&b.revenuePolicy==='ticket_gross'&&b.unit==='人次')).map(r=>r.businessId))],limits:{maxActivities:3000,maxServiceDay:92},warning:'教学模拟司机编号和季度内相对日期，不是实际驾驶员身份、法定工时或真实调度记录。'};
}
function evaluate(s,key,b){
 const x=context(s,key),{actor,l,c,p,team,policy,vehicleRows,drivers,routes}=x;
 fail(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>['expectedPeriod','revision','activities','initialSocKwh','contextFingerprint'].includes(k)),'排班字段非法');
 fail(b.expectedPeriod===p&&b.revision===team.revision,'季度或草稿版本变化','CONFLICT');
 if(b.contextFingerprint!==undefined)fail(b.contextFingerprint===x.contextFingerprint,'排班资源或经营事件已变化，请刷新','CONFLICT');
 fail(Array.isArray(b.activities)&&b.activities.length>0&&b.activities.length<=3000,'请输入1–3000项班次/充电/维修窗口');
 const vm=new Map(vehicleRows.map(v=>[v.id,v])),dm=new Set(drivers),rm=new Map(routes.map(r=>[r.businessId+'::'+r.routeId,r]));
 const start=b.initialSocKwh??{};fail(start&&typeof start==='object'&&!Array.isArray(start),'期初SOC格式非法');
 for(const [id,value] of Object.entries(start)){const v=vm.get(id);fail(v?.type==='electric'&&finite(value,v.reserveKwh,v.capacityKwh),'期初SOC越界或非本组纯电车辆');}
 const ids=new Set(),items=b.activities.map(a=>{
  fail(a&&typeof a==='object'&&!Array.isArray(a)&&typeof a.id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(a.id)&&!ids.has(a.id),'活动ID非法或重复');ids.add(a.id);
  const common=['id','kind','vehicleId','day','startMinute','endMinute'],extra=a.kind==='trip'?['driverId','businessId','routeId','direction']:a.kind==='charge'?['connector','energyKwh']:a.kind==='maintenance'?[]:null;
  fail(extra&&Object.keys(a).every(k=>[...common,...extra].includes(k)),'活动类型或字段非法');
  const v=vm.get(a.vehicleId);fail(v,'仅可调度本组现有车辆','FORBIDDEN');
  fail(integer(a.day,1,92)&&integer(a.startMinute,0,1439)&&integer(a.endMinute,1,1440)&&a.endMinute>a.startMinute,'日期或分钟窗口非法');
  const out={...a,vehicle:v,absoluteStart:(a.day-1)*1440+a.startMinute,absoluteEnd:(a.day-1)*1440+a.endMinute};
  if(a.kind!=='maintenance')fail(!v.blocked,'车辆处于季度保养或事故停运状态','FORBIDDEN');
  if(a.kind==='trip'){
   const r=rm.get(a.businessId+'::'+a.routeId);fail(r&&integer(a.day,1,r.operatingDays),'业务/线路未准入或超出教学运营日历');
   fail(dm.has(a.driverId),'驾驶员不在本组模拟名册','FORBIDDEN');
   fail(['forward','reverse'].includes(a.direction),'方向须为forward或reverse');
   fail(a.endMinute-a.startMinute>=Math.ceil(r.distanceKm/policy.averageSpeedKmh*60)+policy.turnaroundMinutes,'班次时长不足以覆盖行驶及周转');
   out.route=r;out.origin=a.direction==='forward'?r.origin:r.destination;out.destination=a.direction==='forward'?r.destination:r.origin;
  }else if(a.kind==='charge'){
   fail(v.type==='electric','燃油车不得充电');
   fail(integer(a.connector,1,policy.chargeConnectors),'充电枪编号非法');
   fail(a.endMinute<=policy.chargeWindowMinutes,'超出教学充电开放窗口');
   fail(finite(a.energyKwh,0.000001,policy.chargePowerKw*(a.endMinute-a.startMinute)/60),'充电量超过功率与时间上限');
  }
  return out;
 }).sort((a,b)=>a.absoluteStart-b.absoluteStart||a.absoluteEnd-b.absoluteEnd||a.id.localeCompare(b.id));
 const lastVehicle=new Map(),lastDriver=new Map(),lastConnector=new Map(),driverDays=new Map(),tripCounts=new Map(),soc=new Map(),lastLocation=new Map(),byBusiness=new Map(),byVehicle=new Map(),sessions=[];
 const total={trips:0,seatTrips:0,km:0,dieselLitres:0,gasolineLitres:0,electricConsumedKwh:0,chargedKwh:0,fuelCostYuan:0,chargeCostYuan:0};
 function exclusive(map,key,a,msg){fail((map.get(key)??-1)<=a.absoluteStart,msg);map.set(key,a.absoluteEnd);}
 function add(target,delta){for(const [k,v] of Object.entries(delta))target[k]=(target[k]??0)+v;}
 function bucket(map,key){if(!map.has(key))map.set(key,{});return map.get(key);}
 function energy(v){if(!soc.has(v.id))soc.set(v.id,start[v.id]??v.capacityKwh);return soc.get(v.id);}
 for(const a of items){
  const v=a.vehicle,m=c.models[v.type],vb=bucket(byVehicle,v.id);exclusive(lastVehicle,v.id,a,'车辆班次/充电/维修时段冲突');
  if(a.kind==='maintenance'){add(vb,{maintenanceMinutes:a.endMinute-a.startMinute});continue;}
  if(a.kind==='charge'){
   exclusive(lastConnector,a.connector,a,'同一充电枪时段冲突');
   const before=energy(v),after=before+a.energyKwh;fail(after<=v.capacityKwh+1e-8,'充电后SOC超过有效电池容量');
   soc.set(v.id,Math.min(after,v.capacityKwh));const chargeCostYuan=a.energyKwh*m.pricePerKwh*(s.event.electric??1);
   const delta={chargedKwh:a.energyKwh,chargeCostYuan};add(total,delta);add(vb,delta);sessions.push({id:a.id,vehicleId:v.id,day:a.day,connector:a.connector,startMinute:a.startMinute,endMinute:a.endMinute,energyKwh:a.energyKwh,socBeforeKwh:round(before),socAfterKwh:round(soc.get(v.id)),chargeCostYuan:round(chargeCostYuan)});continue;
  }
  exclusive(lastDriver,a.driverId,a,'驾驶员重复派班');
  const dk=a.driverId+'::'+a.day,span=driverDays.get(dk)??{driverId:a.driverId,day:a.day,startMinute:a.startMinute,endMinute:a.endMinute,workMinutes:0};
  span.endMinute=a.endMinute;span.workMinutes+=a.endMinute-a.startMinute;fail(span.endMinute-span.startMinute<=policy.maxShiftMinutes,'驾驶员当日班次跨度超出教学工时');driverDays.set(dk,span);
  const countKey=v.id+'::'+a.day+'::'+a.businessId,n=(tripCounts.get(countKey)??0)+1;fail(n<=a.route.maxTripsPerVehicleDay,'车辆该业务每日班次数超过教学上限');tripCounts.set(countKey,n);
  // If a route has explicit endpoints, do not teleport between known endpoints on the same day.
  const prev=lastLocation.get(v.id);if(prev?.day===a.day&&prev.destination&&a.origin)fail(prev.destination===a.origin,'跨线路衔接地点不一致；当前未支持空驶调位');
  lastLocation.set(v.id,{day:a.day,destination:a.destination});
  const km=a.route.distanceKm,delta={trips:1,seatTrips:v.seats,km};
  if(v.type==='electric'){
   const consumed=km*v.energyPerKm,before=energy(v),after=before-consumed;fail(after>=v.reserveKwh-1e-8,'班次SOC不足或低于安全储备；不得使用未来充电量');
   soc.set(v.id,Math.max(after,v.reserveKwh));delta.electricConsumedKwh=consumed;
  }else{const litres=km*v.energyPerKm;delta[v.type==='diesel'?'dieselLitres':'gasolineLitres']=litres;delta.fuelCostYuan=litres*m.pricePerLitre*(s.event[v.type]??1);}
  add(total,delta);add(vb,delta);add(bucket(byBusiness,a.businessId),delta);
 }
 fail(total.chargedKwh<=c.quarterlyChargeKwhPerTeam+1e-8,'累计充电量超过本组季度能源预算');
 const rounded=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,typeof v==='number'?round(v):v]));
 const businesses=[...byBusiness].map(([businessId,data])=>({businessId,...rounded(data)}));
 return {source:'minute-roster-teaching-preview',readOnly:true,teamId:actor.teamId,period:p,revision:team.revision,parameterHash:l.parameterHash,contextFingerprint:x.contextFingerprint,totals:rounded(total),businesses,fastbus:businesses.find(x=>x.businessId==='fastbus')??null,vehicles:[...byVehicle].map(([vehicleId,data])=>({vehicleId,...rounded(data),endingSocKwh:soc.has(vehicleId)?round(soc.get(vehicleId)):null})),driverDays:[...driverDays.values()],chargeSessions:sessions,warnings:['班次座位为供给能力，不是成交客流或营业收入；不重复计入便民快巴与其他业务。','柴油/汽油按模型油耗及当期倍率；纯电充电支出与行驶电耗分开，默认期初满电是教学假设。','季度内相对日期、模拟驾驶员和充电枪；不提供实际法定工时、空驶调位或车辆日间地理定位。','只读预演，不修改草稿、正式审批、资产或财务账；季度引擎仍按原有代表日约束结算。']};
}
// Explicit selected ticket business, bounded by the existing representative-day supply.
// Default is compact proof; raw roster copied only with frozen, size-bounded opt-in.
// This is not actual trip-cost or repair-order accounting.
function makeCap(s,key,request,businessId){
 const x=context(s,key);
 fail(request?.contextFingerprint===x.contextFingerprint,'排班预演指纹已变化','CONFLICT');
 fail(E.CATALOG.businesses.some(b=>b.id===businessId&&b.revenuePolicy==='ticket_gross'&&b.unit==='人次')&&x.routes.some(r=>r.businessId===businessId),'仅支持已准入票务客运业务');
 const result=evaluate(s,key,request),vm=new Map(x.vehicleRows.map(v=>[v.id,v])),rows=new Map();
 for(const trip of request.activities.filter(a=>a.kind==='trip'&&a.businessId===businessId)){
  const v=vm.get(trip.vehicleId),k=JSON.stringify([v.type,trip.routeId]),entry=rows.get(k)??{type:v.type,routeId:trip.routeId,seatTrips:0};
  entry.seatTrips+=v.seats;rows.set(k,entry);
 }
 fail(rows.size>0,'所选业务没有有效营运班次');
 const proof={source:'approved-roster-cap-v1',teamId:x.actor.teamId,period:x.p,parameterHash:x.l.parameterHash,eventHash:L.hash(s.event),resourceFingerprint:x.resourceFingerprint,sourceRevision:x.team.revision,businessId,rows:[...rows.values()].sort((a,b)=>a.type.localeCompare(b.type)||a.routeId.localeCompare(b.routeId)),rosterHash:L.hash({activities:request.activities,initialSocKwh:request.initialSocKwh??{}}),seatTrips:result.businesses.find(b=>b.businessId===businessId).seatTrips};
 if(x.c.dispatchRosterArchive===true){
  const roster={activities:structuredClone(request.activities),initialSocKwh:structuredClone(request.initialSocKwh??{})};
  fail(roster.activities.length<=300&&Buffer.byteLength(JSON.stringify(roster),'utf8')<=65536,'教学排班留存最多300项及64KiB；请缩减记录');
  proof.rosterArchive=roster;
 }
 return {...proof,proofHash:L.hash(proof)};
}
function assertCurrentCap(s,key,cap){
 const x=context(s,key);
 fail(cap.resourceFingerprint===x.resourceFingerprint&&cap.period===x.p&&cap.sourceRevision+1===x.team.revision,'排班约束过期，请重新校验并附加','CONFLICT');
}
// Approved, settled roster only. Never reconstruct missing raw activities from a compact legacy proof.
// Historical capacity must agree with the exact approved proof, not just its hash label.
function verifiedCapacity(cap,row,teamId,period,parameterHash){
 const pid='Y'+(Math.floor((period-1)/4)+1)+'Q'+((period-1)%4+1),v=row?.dispatchCapacityLimit,a=row?.financialCloseAudit;
 if(!cap||cap.source!=='approved-roster-cap-v1'||cap.teamId!==teamId||cap.period!==period||cap.parameterHash!==parameterHash||row?.teamId!==teamId||a?.teamId!==teamId||a.periodId!==pid||a.status!=='reconciled'||!v||v.source!==cap.source||v.proofHash!==cap.proofHash||v.businessId!==cap.businessId||v.seatTrips!==cap.seatTrips||v.accountingBasis!=='representative-day-costs-unchanged'||!Number.isSafeInteger(cap.seatTrips)||cap.seatTrips<=0||!Array.isArray(cap.rows)||!cap.rows.length||cap.rows.some(x=>!x||!Number.isSafeInteger(x.seatTrips)||x.seatTrips<=0)||cap.rows.reduce((n,x)=>n+x.seatTrips,0)!==cap.seatTrips)return false;
 const b=row.byBusiness?.filter(x=>x?.id===cap.businessId);
 return b?.length===1&&Number.isSafeInteger(b[0].servedUnits)&&b[0].servedUnits>=0&&b[0].servedUnits<=cap.seatTrips;
}
function history(s,key,period){
 const a=G.authenticate(s,key);fail(!a.host,'仅本组学员','FORBIDDEN');
 fail(Number.isSafeInteger(period)&&period>=1&&period<=s.league.period,'仅可读取已结算季度');
 const reviews=s.reviews.filter(r=>r.period===period);fail(reviews.length<=1,'季度审批记录重复');
 const decisions=reviews[0]?.decisions.filter(r=>r.teamId===a.teamId)??[];fail(decisions.length<=1,'本组审批记录重复');
 const d=decisions[0],cap=d?.plan?.dispatchCap,history=s.league.history[period-1],pid='Y'+(Math.floor((period-1)/4)+1)+'Q'+((period-1)%4+1);
 const closeRows=history?.rows.filter(r=>r.teamId===a.teamId)??[];fail(history?.periodId===pid&&closeRows.length===1,'缺少或重复本组季度结算证据');
 const closeRow=closeRows[0];
 const maintenanceEvidence=require('./maintenance-evidence-v5').review({period,teamId:a.teamId,history:s.league.history[period-1],row:closeRow,policy:s.league.config.lifecyclePolicy,journals:s.transactions?.ledger?.journals});
 const base={teamId:a.teamId,period,readOnly:true,rev:s.rev,canRecordCompletion:['CEO','COO'].includes(a.role),completionRecords:structuredClone((s.maintenanceCompletions??[]).filter(x=>x.teamId===a.teamId&&x.period===period)),maintenanceEvidence,lifecycle:closeRow.lifecycleSummary?structuredClone(closeRow.lifecycleSummary):null,accountingBasis:'representative-day-costs-unchanged',warning:'教学班次留存，不代表真实出勤、客流、充电流水或财务实绩；未留存原件不得重建'};
 if(!cap)return {...base,status:'not_attached'};
 const {proofHash,...proof}=cap;fail(cap.teamId===a.teamId&&cap.period===period&&proofHash===L.hash(proof),'历史排班证明损坏');
 const row=closeRow;fail(verifiedCapacity(cap,row,a.teamId,period,s.league.parameterHash),'历史排班与结算不一致');
 if(cap.rosterArchive){fail(L.hash(cap.rosterArchive)===cap.rosterHash,'历史排班原件指纹不一致');}
 const maintenanceWindows=cap.rosterArchive?cap.rosterArchive.activities.filter(a=>a.kind==='maintenance').map(a=>({activityId:a.id,vehicleId:a.vehicleId,day:a.day,startMinute:a.startMinute,endMinute:a.endMinute,minutes:a.endMinute-a.startMinute,status:'approved_planned_window',quarterLifecycleJobs:(base.lifecycle?.jobs??[]).filter(j=>j.vehicleId===a.vehicleId).map(j=>({kind:j.kind,expenseWan:j.expenseWan}))})):null;
 const recoveryEvidence=require('./maintenance-recovery-evidence-v5').review({league:s.league,teamId:a.teamId,period,windows:maintenanceWindows,records:base.completionRecords,proofHash,rosterHash:cap.rosterHash});
 return {...base,maintenanceWindows,recoveryEvidence,maintenanceNotice:'日期级审批计划窗口，不代表实际维修完工；季度生命周期费用仍以原模型为准，不再次入账。',status:cap.rosterArchive?'archived':'summary_only',businessId:cap.businessId,seatTrips:cap.seatTrips,proofHash,rosterHash:cap.rosterHash,roster:cap.rosterArchive?structuredClone(cap.rosterArchive):null,settlement:structuredClone(row.dispatchCapacityLimit)};
}
module.exports={options,evaluate,makeCap,assertCurrentCap,history,verifiedCapacity};
