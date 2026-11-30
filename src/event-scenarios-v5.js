'use strict';
// Teaching scenarios, not real forecasts. Suggestions cannot settle or publish a season.
const crypto = require('node:crypto');
const presets = [
 {id:'demand-down', label:'需求收缩', event:{demand:0.8}, rationale:'检验运力收缩与现金安全'},
 {id:'diesel-up', label:'柴油成本冲击', event:{diesel:1.25}, rationale:'检验柴油车辆成本、票价及替代动力'},
 {id:'mixed-energy', label:'能源成本分化', event:{diesel:1.15,gasoline:1.1,electric:0.9}, rationale:'比较柴油、汽油及纯电车型'},
 {id:'demand-up', label:'需求增长', event:{demand:1.2}, rationale:'检验运力约束及竞争分配'},
 {id:'operating-up', label:'非能源成本上涨', event:{operatingCost:1.15}, rationale:'检验费用控制与业务组合'},
 {id:'resilience', label:'综合经营韧性', event:{demand:0.85,diesel:1.15,gasoline:1.1,electric:1.05,operatingCost:1.1}, rationale:'同时检验需求收缩、能源及运营成本上涨下的现金安全与业务组合'}
];
function available(s) {
 const p=s.league.period+1;
 return s.league.period<s.league.config.years*4 &&
  !Object.entries(s.teams).some(([id,t])=>t.proposal||(t.submitted&&!(s.league.teams.find(x=>x.id===id)?.status==='exited'&&t.submitted.period===p&&t.submitted.proposal?.hash==='AUTO-EXITED'))) &&
  !s.audit.some(x=>x.period===p&&x.action==='propose');
}
function preview(s) {
 if(!available(s))return [];
 const p=s.league.period+1;
 const pool=s.league.history.at(-1)?.pools?.find(x=>x.poolId==='short_trip_shared');
 const road=pool ? pool.gross-pool.external : 0;
 const ratio=road>0&&Number.isFinite(pool?.unmet)?pool.unmet/road:null;
 const choice=ratio===null?'diesel-up':ratio>=0.2?'demand-up':'demand-down';
 const selected=presets.find(x=>x.id===choice);
 const suggestions=[...presets.map(x=>({...x,source:'preset'})),{
  ...selected,id:'local-suggestion',label:'本地规则建议 · '+selected.label,source:'local-rule',
  rationale:ratio===null?'暂无有效上一季短途市场数据，建议检验能源风险':
    '上一季共享短途市场未满足率 '+(ratio*100).toFixed(1)+'%，建议开展'+selected.label+'压力教学；非市场预测'
 }];
 return suggestions.map(x=>{
  const event=structuredClone(x.event);
  const fingerprint=crypto.createHash('sha256').update(JSON.stringify({
   rev:s.rev,period:p,parameterHash:s.league.parameterHash,current:s.event,id:x.id,event
  })).digest('hex');
  return {...x,event,period:p,rev:s.rev,fingerprint};
 });
}
// Custom preview is read-only. Callers must authenticate the host before exposing it.
function previewCustom(s,raw){
 const fail=(ok,message,code='INVALID')=>{if(!ok)throw Object.assign(Error(message),{code});};
 fail(raw&&typeof raw==='object'&&!Array.isArray(raw),'事件无效');
 for(const [field,value] of Object.entries(raw)){
  fail(['demand','diesel','gasoline','electric','operatingCost'].includes(field)&&Number.isFinite(value)&&value>=(field==='demand'?0:.01)&&value<=5,'事件倍率无效');
 }
 fail(available(s),'本季度事件已冻结或赛季已结束','CONFLICT');
 const event=Object.fromEntries(Object.entries(raw).sort(([a],[b])=>a.localeCompare(b)));
 const period=s.league.period+1,rev=s.rev,id='custom';
 const fingerprint=crypto.createHash('sha256').update(JSON.stringify({
  rev,period,parameterHash:s.league.parameterHash,current:s.event,id,event
 })).digest('hex');
 return {id,label:'自定义经营事件',source:'host-custom',event,previous:structuredClone(s.event),period,rev,fingerprint,rationale:'教学假设；必须由主持人确认，不自动发布'};
}
module.exports={preview,available,previewCustom};
