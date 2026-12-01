'use strict';
// Same allocation rule as the validated isolated unit contribution experiment.
const round=x=>Math.round(x*100)/100;
function contributionWeights(weights,previous){
 if(!previous)return structuredClone(weights);
 const observed=previous.byBusiness.filter(b=>b.active&&Object.hasOwn(weights,b.id)&&weights[b.id]>0&&Number.isFinite(b.vehicles)&&b.vehicles>0&&[b.revenueWan,b.costWan,b.depreciationWan].every(Number.isFinite)).map(b=>({id:b.id,vehicles:b.vehicles,unit:(b.revenueWan-b.costWan-b.depreciationWan)/b.vehicles}));
 const positive=observed.filter(b=>b.unit>0);
 if(!positive.length)return structuredClone(weights);
 const mean=positive.reduce((n,b)=>n+b.unit*b.vehicles,0)/positive.reduce((n,b)=>n+b.vehicles,0);
 return Object.fromEntries(Object.entries(weights).map(([id,w])=>{const b=observed.find(b=>b.id===id);const factor=!b?1:b.unit<=0?.25:Math.max(.75,Math.min(2,b.unit/mean));return [id,w>0?Math.max(.01,Math.min(10000,round(w*factor))):0];}));
}
module.exports={contributionWeights};
