'use strict';
// Evidence-only validation; no change to live decisions, market, parameters or score.
const D=require('./fastbus-diagnostics-v5');
const marker=':fastbus-teaching-trial',round=n=>Math.round(n*100)/100;
const check=(v,m)=>{if(!v)throw Error(m);};
const seats=Array.from({length:8},(_,i)=>'T'+(i+1));
function uniqueTeams(rows,key){return Array.isArray(rows)&&rows.length===8&&new Set(rows.map(x=>x?.[key])).size===8&&seats.every(id=>rows.some(x=>x?.[key]===id));}
function review({control,candidate,modes,trial,periods}){
 check(Number.isSafeInteger(periods)&&periods>0&&Array.isArray(modes)&&modes.length===8&&new Set(modes).size===8&&modes.includes(trial?.strategy),'invalid paired experiment basis');
 const focalSeat=seats[modes.indexOf(trial.strategy)],a=control?.finalEvidence,b=candidate?.finalEvidence;
 check(a&&b&&a.parameterHash===b.parameterHash&&a.scoringHash===b.scoringHash&&control.fastbusTrial===undefined&&JSON.stringify(candidate.fastbusTrial)===JSON.stringify(trial),'paired experiment basis mismatch');
 const appliedPeriods=[],totals={};
 for(const [label,run] of [['control',control],['candidate',candidate]]){
  check(run.periods===periods&&JSON.stringify(run.modes)===JSON.stringify(modes)&&run.records?.length===periods&&run.fastbusDiagnostics?.length===periods&&uniqueTeams(run.finalEvidence.teams,'seat'),'incomplete paired evidence');
  const bySeat=Object.fromEntries(seats.map(id=>[id,[]]));
  for(let i=0;i<periods;i++){
   const h=run.records[i],q=run.fastbusDiagnostics[i],periodId='Y'+(Math.floor(i/4)+1)+'Q'+(i%4+1);
   check(h?.period===i+1&&q?.period===i+1&&uniqueTeams(h.teams,'teamId')&&uniqueTeams(q.teams,'teamId')&&Array.isArray(h.choices),'quarter identity or team coverage mismatch');
   check(new Set(h.choices.map(x=>x.teamId)).size===h.choices.length&&h.choices.every(x=>seats.includes(x.teamId)&&x.mode===modes[seats.indexOf(x.teamId)]&&typeof x.chosen==='string'),'choice identity mismatch');
   const edits=h.choices.filter(x=>x.chosen.endsWith(marker));
   check(edits.length<2&&edits.every(x=>label==='candidate'&&x.teamId===focalSeat),'unexpected trial intervention');
   if(edits.length)appliedPeriods.push(i+1);
   for(const id of seats){
    const t=h.teams.find(x=>x.teamId===id),m=q.teams.find(x=>x.teamId===id).metrics,rows=t.businesses?.filter(x=>x.id==='fastbus');
    check(t.closeStatus==='reconciled'&&rows?.length===1,'fastbus quarter row missing');
    const v=rows[0];
    if(m===null){check(v.servedUnits===0&&v.revenueWan===0&&v.contributionWan===0,'excluded quarter has activity');}
    else{
     check(m&&m.periodId===periodId&&['servedUnits','capacityUnits','vehicleKm','revenueWan','directCostWan','energyCostWan','otherDirectCostWan','depreciationWan','contributionWan'].every(k=>Number.isFinite(m[k]))&&m.servedUnits>=0&&m.servedUnits<=m.capacityUnits&&m.servedUnits===v.servedUnits&&m.revenueWan===v.revenueWan&&m.contributionWan===v.contributionWan,'quarter fastbus diagnostic mismatch');
    }
    bySeat[id].push(m);
   }
  }
  totals[label]=Object.fromEntries(seats.map((id,i)=>{
   const t=run.finalEvidence.teams.find(x=>x.seat===id),v=D.aggregate(bySeat[id]),fb=t.businesses?.fastbus;
   check(t.strategy===modes[i]&&fb&&t.fastbusIncludedInNewBusiness===false&&v.revenueWan===fb.revenueWan&&v.contributionWan===fb.contributionWan&&v.servedUnits===fb.servedUnits&&[t.score,t.profitWan,t.cashWan].every(Number.isFinite),'final fastbus evidence mismatch');
   return [id,v];
  }));
 }
 check(appliedPeriods.length>0,'trial not applied');
 const x=totals.control[focalSeat],y=totals.candidate[focalSeat],ct=a.teams.find(t=>t.seat===focalSeat),dt=b.teams.find(t=>t.seat===focalSeat);
 return {focalSeat,appliedPeriods,appliedQuarterCount:appliedPeriods.length,totalQuarters:periods,diagnostics:totals,focalDelta:{contributionWan:round(y.contributionWan-x.contributionWan),revenueWan:round(y.revenueWan-x.revenueWan),servedUnits:y.servedUnits-x.servedUnits,profitWan:round(dt.profitWan-ct.profitWan),cashWan:round(dt.cashWan-ct.cashWan),score:round(dt.score-ct.score)},notice:'Observed decision-marker exposure, not guaranteed vehicle assignment or causal profit. Exited quarters remain excluded from diagnostics.'};
}
module.exports={review};
