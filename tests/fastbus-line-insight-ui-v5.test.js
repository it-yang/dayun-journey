'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
test('fastbus insight UI: real page renderer, zero/null values, text-only isolation and empty reset',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/ai.html'),'utf8'),src=html.match(/<script>([\s\S]*?)<\/script>/)[1];new vm.Script(src);
 const start=src.indexOf('function renderFastbusInsight('),end=src.indexOf('function select(',start);a.ok(start>=0&&end>start);
 const node=()=>({children:[],hidden:false,textContent:'',style:{},append(x){this.children.push(x)},replaceChildren(){this.children=[]}}),map=Object.fromEntries(['fastbusInsight','fastbusInsightRows','fastbusInsightNote','fastbusInsightLimits'].map(k=>[k,node()]));
 const ctx={document:{createElement:node},$:id=>map[id]};vm.createContext(ctx);vm.runInContext(src.slice(start,end),ctx);
 ctx.renderFastbusInsight({status:'available',period:2,lines:[{origin:'<b>A</b>',destination:'B',distanceKm:35,vehicleCount:1,served:0,capacity:10,utilizationPct:0,revenueYuan:0,costYuan:100,depreciationYuan:10,contributionYuan:-110,breakEvenPassengers:null,alerts:['NEGATIVE_CONTRIBUTION']}],limitations:['只读']});
 const cells=map.fastbusInsightRows.children[0].children;a.equal(cells[0].textContent,'<b>A</b>—B / 35km');a.equal(cells[3].textContent,'0%');a.equal(cells[8].textContent,'—');a.equal(cells[9].textContent,'经营贡献为负');
 ctx.renderFastbusInsight({status:'no-history',lines:[]});a.equal(map.fastbusInsightRows.children.length,0);a.match(map.fastbusInsightNote.textContent,/尚无/);
 ctx.renderFastbusInsight(undefined);a.equal(map.fastbusInsight.hidden,true);
});
