'use strict';
// Opt-in fuel structure. Historical single-fuel per-km configs remain unchanged.
const round=x=>Math.round((x+Number.EPSILON)*100)/100;
function fail(code,message){throw Object.assign(new Error(message),{code});}
function number(x,min,max,label){if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max)fail('FUEL_CONFIG_INVALID',`${label}超出范围或缺失`);return x;}
function fuelGroups(fleet,decision,total){
  const groups=fleet.fuelMix;
  if(groups===undefined||groups===null)return null;
  if(!Array.isArray(groups)||!groups.length)fail('FUEL_CONFIG_INVALID','燃油车型配置不能为空');
  const powertrain=decision.powertrain||fleet.powertrain||'diesel';
  if(!['diesel','gasoline','fuel_mix'].includes(powertrain))fail('FUEL_CONFIG_INVALID','燃油混配不能与纯电分支同时启用');
  if(!Number.isSafeInteger(total)||total<0)fail('FUEL_CONFIG_INVALID','车辆数量必须是非负整数');
  const ids=new Set();let share=0;
  const rows=groups.map(g=>{if(typeof g.id!=='string'||!g.id||ids.has(g.id)||!['diesel','gasoline'].includes(g.propulsion)||typeof g.vehicleModel!=='string'||!g.vehicleModel)fail('FUEL_CONFIG_INVALID','车型编号、车型名称或燃料类型无效');ids.add(g.id);const s=number(g.share,0,1,'车型比例');share+=s;const seats=number(g.seats,1,1000,'座位数');if(!Number.isInteger(seats))fail('FUEL_CONFIG_INVALID','座位数必须是整数');const litresPer100Km=number(g.litresPer100Km,.01,200,'百公里油耗'),pricePerLitre=number(g.pricePerLitre,.01,1000,'油价');return {...g,share:s,seats,litresPer100Km,pricePerLitre};});
  if(Math.abs(share-1)>1e-8)fail('FUEL_CONFIG_INVALID','燃油车型比例合计必须等于100%');
  if(powertrain!=='fuel_mix'&&rows.some(g=>g.propulsion!==powertrain))fail('FUEL_CONFIG_INVALID','单一动力模式必须与车型油品一致');
  if(decision.fuelVehicleCounts!==undefined){const counts=decision.fuelVehicleCounts;if(!counts||typeof counts!=='object'||Array.isArray(counts)||Object.keys(counts).length!==rows.length||rows.some(g=>!Object.hasOwn(counts,g.id)||!Number.isSafeInteger(counts[g.id])||counts[g.id]<0)||rows.reduce((sum,g)=>sum+counts[g.id],0)!==total)fail('FUEL_CONFIG_INVALID','实际车型数量必须为非负整数且合计等于总车辆数');return rows.map(g=>({...g,count:counts[g.id]}));}
  const exact=rows.map(g=>({...g,count:Math.floor(total*g.share),remainder:total*g.share-Math.floor(total*g.share)}));
  let left=total-exact.reduce((s,g)=>s+g.count,0);for(const g of [...exact].sort((a,b)=>b.remainder-a.remainder||(a.id<b.id?-1:a.id>b.id?1:0))){if(left<=0)break;g.count++;left--;}
  return exact.map(({remainder,...g})=>g);
}
function fuelUsage(groups,vehicleKm,total){if(!groups)return null;let remaining=vehicleKm;const active=groups.filter(g=>g.count>0);return groups.map(g=>{const km=g.count===0?0:g===active.at(-1)?round(remaining):round(vehicleKm*g.count/total);remaining-=km;const litres=km*g.litresPer100Km/100;return {id:g.id,vehicleModel:g.vehicleModel,propulsion:g.propulsion,vehicles:g.count,seats:g.seats,vehicleKm:km,litres:round(litres),pricePerLitre:g.pricePerLitre,fuelGrade:g.fuelGrade??null,cost:round(litres*g.pricePerLitre)};});}
module.exports={fuelGroups,fuelUsage};
