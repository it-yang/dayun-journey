'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8');
test('AUD-03 retention UI: frozen admin v2 opt-in, integer boundary and v1 default',()=>{
 const src=read('season-admin-v5.html').match(/<script>([\s\S]*?)<\/script>/)[1];new vm.Script(src);
 const ids=Object.fromEntries(['newId','newLabel','years','size','weight','openingScenario','dispatchEnabled','innovationEnabled','innovationRetention','ip-retentionRatePct','create','quarterDemand','minPriceYuan','maxPriceYuan','variableCostYuan','fixedCostYuan','maxCapacity','maxQuarterCostYuan'].map(k=>[k,{value:'5',checked:false}]));
 ids.newId.value='teaching';ids.newLabel.value='';ids.years.value='5';ids.size.value='8';ids.weight.value='60';ids.openingScenario.value='standard';ids.innovationEnabled.checked=true;
 const policy=require('../config/innovation-pilot-policy.example.json');for(const k of Object.keys(policy))if(typeof policy[k]==='number')ids['ip-'+k]={value:String(policy[k])};
 let sent=null,msg='',accept=false;const ctx={$:id=>ids[id],act:b=>{sent=b},message:t=>{msg=t},confirm:()=>accept};vm.createContext(ctx);const start=src.indexOf("$('create').onclick="),end=src.indexOf('act(b);};',start)+'act(b);};'.length;a.ok(start>=0&&end>start);vm.runInContext(src.slice(start,end),ctx);
 ids.create.onclick();a.equal(sent.openingScenario,'standard');a.equal(sent.innovationPilotPolicy.version,'innovation-pilot-v1');a.equal(sent.innovationPilotPolicy.retentionRatePct,undefined);
 ids.innovationRetention.checked=true;ids['ip-retentionRatePct'].value='30';ids.create.onclick();a.equal(sent.innovationPilotPolicy.version,'innovation-pilot-v2');a.equal(sent.innovationPilotPolicy.retentionRatePct,30);
 sent=null;ids['ip-retentionRatePct'].value='101';ids.create.onclick();a.equal(sent,null);a.match(msg,/复购比例/);
 ids.innovationEnabled.checked=false;ids.create.onclick();a.equal(sent.innovationPilotPolicy,undefined);
 sent=null;ids.openingScenario.value='mixed-problem-v1';ids.create.onclick();a.equal(sent,null);accept=true;ids.create.onclick();a.equal(sent.openingScenario,'mixed-problem-v1');a.equal(sent.innovationPilotPolicy,undefined);
});
test('AUD-03 retention UI: historical repeat and competitive counts preserve zero and old missing values',()=>{
 const html=read('innovation-v5.html'),src=html.match(/<script>([\s\S]*?)<\/script>/)[1];new vm.Script(src);
 const node=()=>({children:[],textContent:'',append(x){this.children.push(x)},replaceChildren(){this.children=[]}});const history=node(),ctx={$:()=>history,node:()=>node(),t:{history:[{periodId:'Y1Q1',row:{innovationPilot:{servedUnits:100,repeatServedUnits:0,competitiveServedUnits:100,revenueYuan:1000,costYuan:400,contributionYuan:600}}},{periodId:'Y1Q2',row:{innovationPilot:{servedUnits:100,revenueYuan:1000,costYuan:400,contributionYuan:600}}}]}};ctx.node=(tag,val)=>({...node(),textContent:String(val??'')});vm.createContext(ctx);
 const start=src.indexOf(" $('history').replaceChildren();"),end=src.indexOf('\n}',start);a.ok(start>=0&&end>start);vm.runInContext(src.slice(start,end),ctx);
 a.deepEqual(Array.from(history.children[0].children,x=>x.textContent),['Y1Q1','100','0','100','1000','400','600']);
 a.deepEqual(Array.from(history.children[1].children,x=>x.textContent),['Y1Q2','100','—','—','1000','400','600']);
});
