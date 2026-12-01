'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../public/field-help-v5');
test('AUD-37 governor event and player decision field help distinguishes units and authority',()=>{a.match(G.explain('governance','','','demand'),/0–5/);a.match(G.explain('governance','weights'),/不是实际车辆/);a.match(G.explain('governance','buy'),/辆/);a.match(G.explain('governance','customerBids','years'),/1–3/);a.match(G.explain('governance','customerBids','price'),/锁价/);});
test('AUD-37 embedded AI teaching and dispatch field explanations do not imply execution',()=>{a.match(G.explain('ai','','','proposalHypothesis'),/不自动执行/);a.match(G.explain('teaching','','','plan-30-baseline'),/真实基线/);a.match(G.explain('dispatch','','','start'),/360=06:00/);a.match(G.explain('dispatch','','','soc'),/不是百分比/);});
test('AUD-37 unknown credential and inherited fields have no help content',()=>{for(const x of ['key','constructor','__proto__','unknown'])a.equal(G.explain('governance',x),null);a.equal(G.explain('unknown','demand'),null);});
test('AUD-37 isolated practice explains revenue versus contribution, not official game settlement',()=>{a.equal(G.practice('baseline').contribution,3000);a.equal(G.practice('discount').contribution,-600);a.equal(G.practice('premium').contribution,5000);a.equal(G.practice('unknown'),null);});

test('AUD-37 contract ratios, shares and interest preserve distinct units',()=>{a.match(G.explain('workspace','term:revenueShare'),/0–1/);a.match(G.explain('workspace','term:sharesPct'),/10代表10%/);a.match(G.explain('workspace','struct:annualRate'),/6代表6%/);a.match(G.explain('workspace','struct:grossRevenue'),/不得重复确认/);a.match(G.explain('innovation','','','assumed'),/不是市场实际分配/);a.match(G.explain('v5','','','clockMinutes'),/不自动结算/);});
test('AUD-37 readiness refuses incomplete and duplicate progress and preserves state',()=>{const s={actor:{host:true},seasonYears:8,period:1,progress:Array.from({length:8},(_,i)=>({id:'T'+(i+1),submitted:i!==7}))},before=JSON.stringify(s);a.deepEqual(G.readiness(s).pending,['T8']);a.equal(JSON.stringify(s),before);a.equal(G.readiness({...s,progress:s.progress.map(x=>({...x,submitted:true}))}).status,'ready_for_review');a.equal(G.readiness({...s,period:32}).status,'complete');a.equal(G.readiness({...s,actor:{host:false}}),null);a.equal(G.readiness({...s,progress:s.progress.slice(1)}).status,'unknown');a.equal(G.readiness({...s,progress:s.progress.map(x=>({...x,id:'T1'}))}).status,'unknown');});
test('AUD-37 recovery hints preserve authority and unknown errors',()=>{a.match(G.recovery('现金缺口超过授信'),/不得绕过/);a.match(G.recovery('无岗位字段权限'),/不要借用/);a.match(G.recovery('联营收入分成和成本分摊比例必须分别合计100%'),/各自合计1/);a.equal(G.recovery('未知错误'),'');});

test('AUD-37 purchase total includes finance and lease subsets, not extra vehicles',()=>{a.match(G.explain('governance','buy'),/采购总数量/);a.match(G.explain('governance','financeBuy'),/不能额外增加/);a.match(G.explain('governance','leaseBuy'),/之和不得超过/);});
test('AUD-37 finance practice follows equal-principal quote without writing any game state',()=>{const q=require('../src/vehicle-finance-quote-v5').quote({priceWan:85,downPaymentWan:17,annualRate:.06,quarters:12}),f=G.investmentPractice('finance');a.equal(f.buy,1);a.equal(f.finance,1);a.equal(f.cashPurchaseWan,q.initialCashWan);a.equal(f.additionalDebtWan,q.initialLiabilityWan);a.equal(f.nextDebtPaymentWan,q.schedule[0].paymentWan);a.equal(f.closingCashWan,93);a.equal(G.investmentPractice('expand').buy,2);a.equal(G.investmentPractice('constructor'),null);});
test('AUD-37 profitable cash practice preserves receivable and credit constraints',()=>{const p=G.cashPractice('prompt'),d=G.cashPractice('delayed'),o=G.cashPractice('overdue');a.equal(p.profitWan,30);a.equal(d.profitWan,30);a.equal(o.profitWan,30);a.equal(d.receivableWan,60);a.equal(d.closingDebtWan,100);a.equal(o.canSettle,false);a.equal(o.closingCashWan,null);a.equal(o.closingDebtWan,null);a.equal(G.cashPractice('__proto__'),null);});

test('AUD-37 all 166 registered guidance keys resolve through the public helper',()=>{
 const source=require('node:fs').readFileSync(require.resolve('../public/field-help-v5'),'utf8'),map=JSON.parse(source.split('const fieldMap=')[1].split(';\nfunction explain')[0]);
 const counts={governance:40,ai:12,teaching:10,dispatch:16,workspace:66,innovation:4,v5:18};
 a.deepEqual(Object.fromEntries(Object.entries(map).map(([page,fields])=>[page,Object.keys(fields).length])),counts);
 for(const [page,fields] of Object.entries(map))for(const [key,expected] of Object.entries(fields)){
  const [field,part]=key.split(':');const actual=page==='governance'&&part?G.explain(page,field,part):page==='workspace'?G.explain(page,key):G.explain(page,'','',key);
  a.equal(actual,expected,page+':'+key);a.ok(actual.trim());
 }
});
test('AUD-37 all ten practice presets conserve simplified cash, costs and financing',()=>{
 for(const [choice,value] of [['baseline',3000],['discount',-600],['premium',5000]]){const r=G.practice(choice);a.equal(r.contribution,value);a.equal(r.revenue-r.variable-r.fixed,value);}
 for(const [choice,buy,finance,cash,debt] of [['defer',0,0,110,30],['cash',1,0,25,30],['finance',1,1,93,98],['expand',2,1,8,98]]){const r=G.investmentPractice(choice);a.deepEqual([r.buy,r.finance,r.closingCashWan,r.closingDebtWan],[buy,finance,cash,debt]);a.equal(r.assetWan,r.cashPurchaseWan+r.additionalDebtWan);a.equal(r.withinCredit,true);a.equal(r.withinCash,true);}
 for(const [choice,ar,loan,settle] of [['prompt',0,0,true],['delayed',60,10,true],['overdue',100,50,false]]){const r=G.cashPractice(choice);a.deepEqual([r.receivableWan,r.requiredLoanWan,r.canSettle],[ar,loan,settle]);a.equal(r.profitWan,30);if(!settle){a.equal(r.closingCashWan,null);a.equal(r.closingDebtWan,null);}}
});

test('AUD-37 focus help stays outside form layout and restores accessible descriptions',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),source=fs.readFileSync(require.resolve('../public/field-help-v5'),'utf8'),listeners={},body=[],head=[];
 const el=(props={})=>({attrs:new Map(),dataset:{},style:{},hidden:false,isConnected:true,setAttribute(k,v){this.attrs.set(k,v);},getAttribute(k){return this.attrs.get(k)??null;},removeAttribute(k){this.attrs.delete(k);},...props});
 const field=el({id:'demand',matches:()=>true,getBoundingClientRect:()=>({top:100}),insertAdjacentElement(){throw Error('help must not change form layout');}});field.setAttribute('aria-describedby','original');
 const document={head:{append:x=>head.push(x)},body:{append:x=>body.push(x)},createElement:()=>el(),addEventListener:(type,fn)=>{(listeners[type]??=[]).push(fn);}};
 vm.runInNewContext(source,{document,location:{pathname:'/governance'},innerHeight:800});const emit=(type,target)=>listeners[type].forEach(fn=>fn({target}));
 a.equal(body.length,1);const tip=body[0];a.match(head[0].textContent,/position:fixed/);a.match(head[0].textContent,/pointer-events:none/);a.equal(tip.hidden,true);
 emit('focusin',field);a.equal(tip.hidden,false);a.match(tip.textContent,/需求倍率/);a.equal(field.getAttribute('aria-describedby'),'original dayun-field-help-v5');a.equal(tip.style.bottom,'12px');
 emit('focusout',field);a.equal(tip.hidden,true);a.equal(field.getAttribute('aria-describedby'),'original');a.equal(body.length,1);
 emit('focusin',field);emit('dayun-workspace-logout',field);a.equal(tip.hidden,true);a.equal(field.getAttribute('aria-describedby'),'original');
 const credential=el({id:'key',matches:()=>false});emit('focusin',credential);a.equal(tip.hidden,true);a.equal(credential.getAttribute('aria-describedby'),null);
});


test('AUD-37 new dividend and maintenance fields disclose limits without implying payment or repair release',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const html=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
 a.match(html('v5-center.html'),/id="dividendAmount"/);
 a.match(html('minute-dispatch-v5.html'),/el\.dataset\.field=el===begin\?'completionStart':'completionEnd'/);
 const dividend=G.explain('v5','','','dividendAmount'),begin=G.explain('dispatch','completionStart'),end=G.explain('dispatch','completionEnd');
 a.match(dividend,/万元/);a.match(dividend,/现金与正留存收益的较小值/);a.match(dividend,/不形成付款/);
 a.match(begin,/不得早于已审批维修窗口开始/);a.match(begin,/360=06:00/);
 a.match(end,/须晚于实际开始/);a.match(end,/不解除停运或重复入账/);
 for(const [page,field] of [['v5','completionStart'],['dispatch','dividendAmount'],['v5','key']])a.equal(G.explain(page,field),null);
});
test('AUD-37 actual dynamic maintenance fields and dividend input display accessible focus help',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),source=fs.readFileSync(require.resolve('../public/field-help-v5'),'utf8');
 for(const [pathname,fields] of [['/dispatch',[['','completionStart'],['','completionEnd']]],['/v5-center',[['dividendAmount','']]]]){
  const listeners={},body=[];
  const el=(props={})=>({attrs:new Map(),dataset:{},style:{},hidden:false,isConnected:true,setAttribute(k,v){this.attrs.set(k,v);},getAttribute(k){return this.attrs.get(k)??null;},removeAttribute(k){this.attrs.delete(k);},...props});
  const document={head:{append(){}},body:{append:x=>body.push(x)},createElement:()=>el(),addEventListener:(type,fn)=>{(listeners[type]??=[]).push(fn);}};
  vm.runInNewContext(source,{document,location:{pathname},innerHeight:800});
  for(const [id,field] of fields){
   const input=el({id,dataset:{field},matches:()=>true,getBoundingClientRect:()=>({top:600})});
   listeners.focusin[0]({target:input});a.equal(body[0].hidden,false);a.match(body[0].textContent,/参数说明/);
   a.equal(input.getAttribute('aria-describedby'),'dayun-field-help-v5');a.equal(body[0].style.top,'12px');
   listeners.focusout[0]({target:input});a.equal(body[0].hidden,true);a.equal(input.getAttribute('aria-describedby'),null);
  }
 }
});


test('AUD-37 crisis contract recovery distinguishes blocked new commitments from existing obligations',()=>{const message='企业处于危机保护/复核/退出状态，禁止新增经营交易',hint=G.recovery(message);a.match(hint,/不得新增客户服务、联营或租入合同/);a.match(hint,/已生效合同仍按原规则履约或赔付/);a.match(hint,/经批准/);a.match(G.recovery('危机保护企业不得新增购车'),/救助或重整方案/);});


test('AUD37 actual AI authorization and teaching debrief field IDs have accurate help',()=>{
 const fs=require('node:fs'),path=require('node:path'),html=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8');
 a.match(html('ai.html'),/id="hostMinutes"/);a.match(html('ai.html'),/minutes:Number\(\$\('hostMinutes'\)\.value\)/);
 a.match(G.explain('ai','','','hostMinutes'),/授权有效期（分钟），1–30/);a.match(G.explain('ai','','','hostMinutes'),/到期不强制结算/);
 a.match(html('teaching.html'),/field\('alternative',/);a.match(html('teaching.html'),/field\('nextAction',/);
 a.match(G.explain('teaching','','','alternative'),/替代方案/);a.match(G.explain('teaching','','','nextAction'),/下一季度可执行/);a.match(G.explain('teaching','','','nextAction'),/不自动修改正式草稿/);
});

test('AUD37 dispatch errors explain safe next action without bypassing roster or accounting evidence',()=>{
 const pairs=[['教学完成时段须位于已审批维修窗口内','不改变原停运或费用'],['原维修计划已登记完工','不重复提交'],['历史排班与结算不一致','不重建或补写历史'],['排班约束过期，请重新校验并附加','重新校验排班'],['充电后SOC超过有效电池容量','kWh'],['仅本组CEO或COO登记教学维修完工','不借用其他账号']];
 for(const [message,expected] of pairs)a.ok(G.recovery(message).includes(expected));
 a.equal(G.recovery('校验通过；正式赛局未修改。'),'');
 const fs=require('node:fs'),html=fs.readFileSync(require('node:path').join(__dirname,'../public/minute-dispatch-v5.html'),'utf8');a.match(html,/DayunFieldHelp\?\.recovery\(t\)/);
});
