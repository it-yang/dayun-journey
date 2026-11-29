'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const L=require('../src/league'),R=require('../tools/calibration-rc8'),E=require('../tools/fastbus-fairness-factorial-v5');
test('AUD-22 factorial isolates corridor configuration and margin strategy without mutating defaults',()=>{
 const b=E.variantConfig('baseline'),c=E.variantConfig('corridor'),m=E.variantConfig('margin'),cm=E.variantConfig('combined');
 a.deepEqual(b,R.strategyConfig('cost-pressure'));a.deepEqual({...c,lineMarketPolicy:b.lineMarketPolicy},b);
 a.deepEqual({...m,strategyDecisionProfile:undefined},{...b,strategyDecisionProfile:undefined});
 a.deepEqual(cm,{...c,strategyDecisionProfile:'margin-aware-v1'});
 a.equal(new Set([b,c,m,cm].map(x=>L.initial(x).parameterHash)).size,4);
 const shares=x=>x.lineMarketPolicy.pools.short_trip_shared.reduce((n,v)=>n+v.share,0);
 a.ok(Math.abs(shares(b)-shares(c))<1e-9);a.throws(()=>E.variantConfig('unknown'));
});
test('AUD-28 native page rendering distinguishes due review, pending action and independent fastbus evidence',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/v5-center.html'),'utf8'),start=html.indexOf('function show(x,kind)'),end=html.indexOf('function renderClock()',start);
 a.ok(start>=0&&end>start);
 const nodes={raw:{},output:{children:[],replaceChildren(){this.children=[]},append(x){this.children.push(x)}}};
 const sandbox={$:id=>nodes[id],s:{actor:{teamId:'T1'}},document:{createElement:()=>({textContent:''})},table:(rows,cols)=>({rows,cols}),fmt:String};
 vm.createContext(sandbox);vm.runInContext(html.slice(start,end),sandbox);
 const plan={status:'submitted',diagnosis:'<img>',strategy:'改善',actions:[{action:'复盘'}, {action:'下一步'}]};
 const progress={throughQuarter:1,notice:'到期不等于完成',actions:[{index:0,status:'review_required'},{index:1,status:'not_due'}],quarters:[{period:1,fastbus:{revenueWan:5,contributionWan:-2,servedUnits:10}}]};
 sandbox.show({plan,progress},'takeover');
 const tables=nodes.output.children.filter(x=>x.rows);a.equal(tables.length,2);a.equal(tables[0].rows[0].status,'已到期·待复盘');a.equal(tables[0].rows[1].status,'未到期');a.equal(tables[1].rows[0].fastbusContributionWan,-2);a.ok(nodes.output.children.some(x=>x.textContent?.includes('<img>')));
 sandbox.show({plans:{T1:plan},progressByTeam:{T1:progress}},'takeover');a.equal(nodes.output.children.filter(x=>x.rows).length,2);
 sandbox.show({plan:null,progress:null},'takeover');a.equal(nodes.output.children.filter(x=>x.rows).length,0);
});
