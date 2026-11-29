'use strict';
// Teaching heuristics: only own settled business results and public aggregate pools.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const round=n=>Math.round(n*100)/100;
function signals(f){
 const last=f.history.at(-1),markets=new Map(f.markets.map(m=>[m.id,m]));
 return f.businesses.filter(b=>b.active).map(b=>{const old=last?.byBusiness.find(x=>x.id===b.id),p=markets.get(b.pool)?.last;
  const demand=p? p.served+p.unmet:0,unmet=demand>0?round(p.unmet/demand*100):null;
  const contribution=old?.active?round(old.revenueWan-old.costWan-old.depreciationWan):null;
  return {id:b.id,pool:b.pool,unmetPct:unmet,contributionWan:contribution,servedUnits:old?.servedUnits??0};});
}
function choose(f,low){const evidence=signals(f),last=f.history.at(-1),shock=f.event.demand??1;
 if(low||last?.profit<0||last?.cfo<0||shock<.8)return {chosen:'asset-light',reason:'现金、利润、经营现金流或公开需求冲击触发防守',evidence,defensive:true};
 if(!last)return {chosen:'balanced',reason:'无已结算数据，先采用均衡策略',evidence,defensive:false};
 const positive=evidence.filter(x=>x.contributionWan>0&&x.servedUnits>0);
 if(positive.some(x=>x.unmetPct!==null&&x.unmetPct>=20))return {chosen:'focused',reason:'自身正贡献业务所在公开市场存在未满足需求，优先聚焦',evidence,defensive:false};
 if(positive.some(x=>x.unmetPct!==null&&x.unmetPct<=5))return {chosen:'service-differentiation',reason:'自身正贡献业务所在市场供给较充分，尝试服务差异化',evidence,defensive:false};
 return {chosen:'balanced',reason:'未发现满足阈值的机会，保持均衡',evidence,defensive:false};
}
function adjust(b,signal,price,weight,decision){
 // Use reference price rather than accumulating unbounded percentage changes.
 let factor=1,weightFactor=1,reason='缺少已结算证据，保持策略基准';
 if(signal?.contributionWan!==null&&signal?.contributionWan!==undefined){
  if(signal.contributionWan<0){weightFactor=.8;reason='自身直接贡献为负，收缩相对运力；不盲目降价';}
  else if(!decision.defensive&&signal.contributionWan>0&&signal.unmetPct!==null&&signal.unmetPct>=20){factor=1.02;weightFactor=1.15;reason='正贡献且公开未满足需求较高，测试小幅提价和相对运力倾斜';}
  else if(!decision.defensive&&signal.contributionWan>0&&signal.unmetPct!==null&&signal.unmetPct<=5){factor=.99;reason='正贡献但市场供给较充分，测试小幅价格竞争';}
  else reason='未触发业务调整阈值';
 }
 return {price:clamp(round(clamp(price*factor,b.basePrice*.85,b.basePrice*1.15)),b.minPrice,b.maxPrice),weight:b.fleet?clamp(round(weight*weightFactor),0,10000):weight,reason};
}
module.exports={signals,choose,adjust};
