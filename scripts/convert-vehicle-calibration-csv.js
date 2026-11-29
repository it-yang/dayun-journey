#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const REQUIRED = ['vehicleId','propulsion','status','effectiveFrom','dieselPricePerLitre','gasolinePricePerLitre','electricityPricePerKwh','vehicleRegistryEvidence','energyConsumptionEvidence','energyPriceEvidence'];
function parseCsv(text) {
  const rows=[]; let row=[], field='', quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){ if(c==='"' && text[i+1]==='"'){field+='"';i++;} else if(c==='"') quoted=false; else field+=c; }
    else if(c==='"') quoted=true;
    else if(c===','){row.push(field);field='';}
    else if(c==='\n'){row.push(field.replace(/\r$/,''));if(row.some(x=>x.trim()))rows.push(row);row=[];field='';}
    else field+=c;
  }
  if(quoted) throw new Error('CSV存在未闭合引号');
  if(field.length||row.length){row.push(field.replace(/\r$/,''));if(row.some(x=>x.trim()))rows.push(row);}
  if(rows.length<2) throw new Error('CSV必须包含表头和至少一辆车');
  const headers=rows[0].map(x=>x.trim());
  if(new Set(headers).size!==headers.length) throw new Error('CSV表头存在重复字段');
  const missing=REQUIRED.filter(x=>!headers.includes(x));
  if(missing.length) throw new Error(`CSV缺少必需字段：${missing.join(', ')}`);
  return rows.slice(1).map((values,index)=>{
    if(values.length!==headers.length) throw new Error(`第${index+2}行列数与表头不一致`);
    return Object.fromEntries(headers.map((h,i)=>[h,(values[i]??'').trim()]));
  });
}
function numOrNull(v, field, row) { if(v==='')return null; const n=Number(v); if(!Number.isFinite(n)||n<=0)throw new Error(`第${row}行${field}必须是正数`); return n; }
function convert(text,{fleetId,effectiveFrom}){
  if(!fleetId?.trim()) throw new Error('必须提供fleetId');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom||'')) throw new Error('effectiveFrom必须为YYYY-MM-DD');
  const rows=parseCsv(text), seen=new Set();
  const vehicles=rows.map((r,i)=>{
    const line=i+2;
    if(!r.vehicleId) throw new Error(`第${line}行vehicleId不能为空`);
    if(seen.has(r.vehicleId)) throw new Error(`第${line}行vehicleId重复：${r.vehicleId}`); seen.add(r.vehicleId);
    if(!['diesel','gasoline','electric'].includes(r.propulsion)) throw new Error(`第${line}行动力类型无效：${r.propulsion}`);
    if(!['pending','verified','teaching-placeholder'].includes(r.status)) throw new Error(`第${line}行status无效`);
    for(const k of ['vehicleRegistryEvidence','energyConsumptionEvidence','energyPriceEvidence']) if(!r[k]) throw new Error(`第${line}行缺少证据引用：${k}`);
    const prices={dieselPricePerLitre:null,gasolinePricePerLitre:null,electricityPricePerKwh:null};
    const key=r.propulsion==='diesel'?'dieselPricePerLitre':r.propulsion==='gasoline'?'gasolinePricePerLitre':'electricityPricePerKwh';
    prices[key]=numOrNull(r[key],key,line);
    if(prices[key]===null) throw new Error(`第${line}行缺少当前动力类型的能源价格${key}`);
    return {vehicleId:r.vehicleId,propulsion:r.propulsion,status:r.status,effectiveFrom:r.effectiveFrom||effectiveFrom,energyPrices:prices,evidence:{vehicleRegistry:r.vehicleRegistryEvidence,energyConsumption:r.energyConsumptionEvidence,energyPrice:r.energyPriceEvidence}};
  });
  return {schemaVersion:'pt20-vehicle-calibration-manifest-v1',fleetId,effectiveFrom,vehicles,notes:['CSV转换结果需再与资产台账校验。','verified仅可用于已核实证据；教学占位不得标记为verified。']};
}
function arg(name){const i=process.argv.indexOf(name);return i>=0?process.argv[i+1]:null;}
if(require.main===module){try{const input=arg('--input'),output=arg('--output');if(!input||!output)throw new Error('用法：node scripts/convert-vehicle-calibration-csv.js --input <csv> --output <json> --fleet-id <id> --effective-from YYYY-MM-DD');const result=convert(fs.readFileSync(path.resolve(input),'utf8'),{fleetId:arg('--fleet-id'),effectiveFrom:arg('--effective-from')});fs.writeFileSync(path.resolve(output),JSON.stringify(result,null,2)+'\n');process.stdout.write(`已转换${result.vehicles.length}辆车：${path.resolve(output)}\n`);}catch(e){process.stderr.write(`PT20_CSV_CONVERSION_ERROR: ${e.message}\n`);process.exitCode=1;}}
module.exports={parseCsv,convert};
