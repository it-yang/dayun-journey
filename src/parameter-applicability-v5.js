'use strict';
// Static execution conditions, never runtime evidence or approval.
function applicability(path,config,snapshot,usage){
 const parts=path.split('/'),business=parts[1]==='snapshot'&&parts[2]==='businesses'?parts[3]:null,field=parts.slice(4).join('/');
 if(usage==='metadata')return {kind:'metadata',label:'元数据，不参与经营计算'};
 if(business==='tourism_charter'&&['pricing/commissionRate','cost/supplierPayoutRate'].includes(field))return {kind:'inactive',label:'当前自营包车不使用；外包模式才适用'};
 if(business&&field==='cost/supplierPayoutRate'&&snapshot?.businesses?.[business]?.revenuePolicy==='net_commission')return {kind:'constraint',label:'佣金一致性校验；实际收入由佣金率计算'};
 if(business&&field==='fleet/initialVehicles')return {kind:'conditional',label:'默认决策运力权重；实际车辆以车队台账与玩家分配为准'};
 if(business&&['fleet/averageDistanceKm','fleet/tripsPerVehiclePerDay'].includes(field)&&snapshot?.businesses?.[business]?.revenuePolicy==='ticket_gross'&&config?.lineMarketPolicy?.vehicleRouting==='dedicated-quarter'&&config.lineMarketPolicy.pools?.[snapshot.businesses[business].marketPoolId])return {kind:field==='fleet/averageDistanceKm'?'overridden':'conditional',label:field==='fleet/averageDistanceKm'?'逐车定线时由线路距离覆盖':'默认班次；线路决策可覆盖，调度可限制'};
 if(business&&field==='fleet/tripsPerVehiclePerDay'&&config?.dispatchPolicy)return {kind:'conditional',label:'申请班次，实际受司机、车辆及能源约束'};
 if(business&&field==='fleet/energySupply')return {kind:'overridden',label:'季度纯电供应由正式车队能源配额和调度策略确定'};
 if(usage==='legacy_or_overridden_in_quarter_engine')return {kind:'overridden',label:'旧业务成本口径；当前季度由车型及资产台账决定'};
 if(usage==='outsourced_mode_only_not_used_by_current_quarter_engine')return {kind:'inactive',label:'当前季度模式不使用'};
 if(usage==='quarter_model_candidate')return {kind:'candidate',label:'季度候选字段；须结合运行证据'};
 return {kind:'unclassified',label:'尚未独立核验，不代表无效'};
}
module.exports={applicability};
