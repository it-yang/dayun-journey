'use strict';
// Reporting projection only. The quarter engine rolls ordinary AR/AP into new
// market balances at each operating close; other assets/liabilities persist.
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
const pnum=p=>{const m=/^Y(\d+)Q([1-4])$/.exec(p||'');return m?(+m[1]-1)*4+(+m[2]):NaN;};
const {matchesJournal}=require('./group-interest-source-v5');
function postedPair(journals,settlement,suffix,teamId,debit,credit,amount){
 const id=`${settlement.contractId}:${settlement.periodId}:${suffix}`;
 if(!Array.isArray(journals))return false;
 if(amount===0)return !journals.some(j=>j?.id===id);
 return matchesJournal(journals,id,settlement.periodId,[
  {teamId,account:debit,side:'debit',amount},
  {teamId,account:credit,side:'credit',amount}
 ]);
}
// Match the signed teaching contract as well as the settlement and both source journals.
const money=x=>Number.isFinite(x)&&x>=0&&Number.isSafeInteger(Math.round(x*100))&&Math.abs(x*100-Math.round(x*100))<1e-6;
function jointTermsMatch(t,s){
 const p=t.partners,a=s.allocations;
 if(!Array.isArray(p)||p.length!==2||new Set(p.map(x=>x.teamId)).size!==2||!Array.isArray(a)||a.length!==2||!money(s.grossRevenue)||!money(s.directCost))return false;
 if(!p.every(x=>a.some(y=>y.teamId===x.teamId&&y.revenueShare===x.revenueShare&&y.costShare===x.costShare)))return false;
 return [['revenueShare','revenue',s.grossRevenue],['costShare','directCost',s.directCost]].every(([share,field,amount])=>{
  if(!p.every(x=>Number.isFinite(x[share])&&x[share]>=0&&x[share]<=1))return false;
  const total=p[0][share]+p[1][share];if(Math.abs(total-1)>1e-8)return false;
  const cents=Math.round(amount*100),first=Math.max(0,Math.min(cents,Math.round(cents*(p[0][share]/total))));
  return p.every((x,i)=>a.find(y=>y.teamId===x.teamId)?.[field]===(i===0?first:cents-first)/100);
 });
}
function derive(tx,members,basis,periodId,rows,league){
 const reasons=[],entries=[],balances={},assetSettlements=[];let rent=0,deposit=0,joint=0;
 const journals=tx.ledger?.journals;
 const start=Math.max(...basis.map(b=>pnum(b?.periodId)||Infinity));
 const add=(id,k,v)=>{balances[id]||={};balances[id][k]=round((balances[id][k]||0)+v);};
 for(const c of Object.values(tx.contracts||{})){
  const t=c.terms||{},parties=new Set([c.proposerId,c.counterpartyId,t.sellerTeamId,t.buyerTeamId,t.lessorTeamId,t.lesseeTeamId,...(t.partners||[]).map(p=>p.teamId)].filter(id=>members.has(id)));
  if(!c.settledPeriods?.length||parties.size<2)continue;
  if(!['vehicle_lease','joint_operation','vehicle_sale','route_right_transfer'].includes(c.type)){reasons.push('INTERNAL_CONTRACT_REQUIRES_ELIMINATION');continue;}
  const h=c.settlementHistory||[],periods=new Set(h.map(s=>s.periodId)),firstPeriod=Math.min(...h.map(s=>pnum(s.periodId)));
  if(h.length!==c.settledPeriods.length||periods.size!==h.length||c.settledPeriods.some(p=>!periods.has(p))||h.some(s=>s.contractId!==c.id||s.type!==c.type||!Number.isFinite(pnum(s.periodId))||pnum(s.periodId)<=start||pnum(s.periodId)>pnum(periodId)||!Number.isFinite(pnum(c.startPeriod))||!Number.isFinite(pnum(c.endPeriod))||pnum(s.periodId)<pnum(c.startPeriod)||pnum(s.periodId)>pnum(c.endPeriod))){reasons.push('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED');continue;}
  for(const s of h){
   const current=s.periodId===periodId;
   if(['vehicle_sale','route_right_transfer'].includes(c.type)){if(s.sellerTeamId!==t.sellerTeamId||s.buyerTeamId!==t.buyerTeamId||s.price!==t.price||s.assetId!==(t.vehicleId||t.routeId)){reasons.push('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED');continue;}assetSettlements.push(s);continue;}
   if(c.type==='vehicle_lease'){
    if(!members.has(s.lessorTeamId)||!members.has(s.lesseeTeamId)||s.lessorTeamId!==t.lessorTeamId||s.lesseeTeamId!==t.lesseeTeamId||s.lessorTeamId===s.lesseeTeamId||s.vehicleId!==t.vehicleId||!money(s.rent)||!money(s.deposit)||!money(t.rentPerPeriod)||!money(t.deposit)||s.rent!==t.rentPerPeriod||s.deposit!==(pnum(s.periodId)===firstPeriod?t.deposit:0)){reasons.push('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED');continue;}
    const pairs=[
     ['lessor',s.lessorTeamId,'LeaseReceivable','LeaseIncome',s.rent],
     ['lessee',s.lesseeTeamId,'LeaseExpense','LeasePayable',s.rent],
     ['deposit-lessor',s.lessorTeamId,'Cash','LeaseDepositLiability',s.deposit],
     ['deposit-lessee',s.lesseeTeamId,'LeaseDepositReceivable','Cash',s.deposit]
    ];
    if(!pairs.every(args=>postedPair(journals,s,...args))){reasons.push('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED');continue;}
    if(current){rent=round(rent+s.rent);add(s.lessorTeamId,'accountsReceivable',s.rent);add(s.lesseeTeamId,'accountsPayable',s.rent);}
    deposit=round(deposit+s.deposit);add(s.lessorTeamId,'otherLiabilities',s.deposit);add(s.lesseeTeamId,'otherAssets',s.deposit);
    entries.push({contractId:c.id,periodId:s.periodId,type:c.type,rentCurrent:current?s.rent:0,deposit:s.deposit});
   }else{
    const a=s.allocations||[],rs=s.recognizedByTeamId,cs=s.costRecognizedByTeamId;
    if(!jointTermsMatch(t,s)||a.length!==2||new Set(a.map(x=>x.teamId)).size!==2||!a.every(x=>members.has(x.teamId)&&Number.isFinite(x.revenue)&&x.revenue>=0&&Number.isFinite(x.directCost)&&x.directCost>=0)||!a.some(x=>x.teamId===rs)||!a.some(x=>x.teamId===cs)||round(a.reduce((n,x)=>n+x.revenue,0)-s.grossRevenue)!==0||round(a.reduce((n,x)=>n+x.directCost,0)-s.directCost)!==0){reasons.push('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED');continue;}
    const ro=round(a.filter(x=>x.teamId!==rs).reduce((n,x)=>n+x.revenue,0)),co=round(a.filter(x=>x.teamId!==cs).reduce((n,x)=>n+x.directCost,0));
    if(ro!==s.revenueReallocation||co!==s.costReallocation){reasons.push('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED');continue;}
    const revenueRecipient=a.find(x=>x.teamId!==rs),costRecipient=a.find(x=>x.teamId!==cs);
    const pairs=[
     ['revenue-out',rs,'MarketRevenueReallocation','IntercompanyPayable',ro],
     [revenueRecipient.teamId+':revenue-in',revenueRecipient.teamId,'IntercompanyReceivable','JointOperationRevenueShare',ro],
     ['cost-out',cs,'IntercompanyReceivable','OperatingCostReallocation',co],
     [costRecipient.teamId+':cost-in',costRecipient.teamId,'JointOperationDirectCost','IntercompanyPayable',co]
    ];
    if(!pairs.every(args=>postedPair(journals,s,...args))){reasons.push('INTERNAL_SETTLEMENT_BASIS_UNVERIFIED');continue;}
    add(rs,'otherLiabilities',ro);add(cs,'otherAssets',co);for(const x of a){if(x.teamId!==rs)add(x.teamId,'otherAssets',x.revenue);if(x.teamId!==cs)add(x.teamId,'otherLiabilities',x.directCost);}
    joint=round(joint+ro+co);entries.push({contractId:c.id,periodId:s.periodId,type:c.type,sourceSettlementId:s.sourceSettlementId,reallocatedRevenue:ro,reallocatedCost:co});
   }
  }
 }
 for(const [id,b] of Object.entries(balances)){const row=rows.find(r=>r.teamId===id);for(const [f,v] of Object.entries(b))if(!row||!Number.isFinite(row.statements.balanceSheet[f])||round(row.statements.balanceSheet[f]-v)<0)reasons.push('INTERNAL_BALANCE_EXCEEDS_ENTITY_LEDGER');}
 const assets=require('./group-asset-elimination-v5').derive(tx,league,members,periodId,assetSettlements);return {reasons:[...new Set([...reasons,...assets.reasons])],rent,deposit,joint,otherBalance:round(deposit+joint),entries,balances,assets};
}
module.exports={derive};
