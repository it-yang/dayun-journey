'use strict';
// One deterministic paired teaching trial; not a fairness approval or production change.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const L=require('../src/league'),S=require('../src/strategy-league'),F=require('../src/fairness-v5'),C=require('../src/championship'),P=require('./fastbus-profile-factorial-v5');
const round=n=>Math.round(n*100)/100;
const amountFields=['profitWan','cashWan','fastbusRevenueWan','fastbusContributionWan'];
function selection(profile='cost-pressure',rotation=0){
 if(!P.profiles.includes(profile)||!Number.isSafeInteger(rotation)||rotation<0||rotation>7)throw Error('supported profile and rotation 0..7 required');
 return {profile,rotation};
}
// Descriptive eight-firm results, not social welfare or a causal estimate.
function aggregateImpact(control,trial){
 const cents=n=>{if(!Number.isFinite(n)||!Number.isSafeInteger(Math.round(n*100))||Math.abs(n*100-Math.round(n*100))>1e-6)throw Error('invalid aggregate amount');return Math.round(n*100);};
 for(const rows of [control,trial]){
  if(!Array.isArray(rows)||rows.length!==8||!F.ids.every(id=>rows.filter(t=>t?.strategy===id).length===1)||!F.seats.every(id=>rows.filter(t=>t?.seat===id).length===1))throw Error('eight paired strategy seats required');
  for(const t of rows)for(const f of amountFields){if(f==='fastbusRevenueWan'&&t[f]<0)throw Error('negative fastbus revenue');cents(t[f]);}
 }
 const changes=control.map(t=>{const u=trial.find(x=>x.seat===t.seat);if(u.strategy!==t.strategy)throw Error('seat assignment differs');return {strategy:t.strategy,...Object.fromEntries(amountFields.map(f=>[f,cents(u[f])-cents(t[f])]))};});
 const summarize=rows=>Object.fromEntries(amountFields.map(f=>{const total=rows.reduce((n,t)=>n+t[f],0);if(!Number.isSafeInteger(total))throw Error('aggregate amount out of range');return [f,total/100];}));
 const levels=rows=>summarize(rows.map(t=>Object.fromEntries(amountFields.map(f=>[f,cents(t[f])]))));
 const all=summarize(changes),treated=summarize(changes.filter(t=>t.strategy==='adaptive-ai')),other=summarize(changes.filter(t=>t.strategy!=='adaptive-ai'));
 return {controlTotals:levels(control),trialTotals:levels(trial),allTeamsDelta:all,treatedTeamDelta:treated,otherSevenDelta:other,profitImprovedTeams:changes.filter(t=>t.profitWan>0).length,profitDeclinedTeams:changes.filter(t=>t.profitWan<0).length,aggregateProfitDirection:all.profitWan>0?'increase':all.profitWan<0?'decrease':'unchanged',scope:'eight simulated firms only; not social welfare, actual market data or fairness approval'};
}
function validatePair(control,trial,modes,periods,run,engineHash){
 for(const x of [control,trial]){
  if(x.periods!==periods||x.cumulativeThrough!==periods||x.records.length!==periods||x.records.some((q,i)=>q.period!==i+1||q.pools.length!==8||new Set(q.pools.map(p=>p.poolId)).size!==8||q.pools.some(p=>p.gross!==p.external+p.served+p.unmet)||q.teams.length!==8||new Set(q.teams.map(t=>t.teamId)).size!==8||q.teams.some(t=>t.closeStatus!=='reconciled')))throw Error('quarter source mismatch');
  const e=x.finalEvidence;F.validateResult(run,{runId:run.id,planHash:run.planHash,engineHash,parameterHash:e.parameterHash,scoringHash:e.scoringHash,completedPeriods:x.periods,teams:e.teams});
 }
 if(control.adaptiveServiceTrial!==undefined||trial.adaptiveServiceTrial!==true)throw Error('incorrect trial arm');
 const applied=trial.records.flatMap(q=>q.choices.filter(c=>c.serviceTrialApplied).map(c=>({period:q.period,teamId:c.teamId,mode:c.mode,service:c.service})));
 const seat=run.assignment.find(a=>a.strategy==='adaptive-ai').seat;
 if(applied.some(c=>c.mode!=='adaptive-ai'||c.teamId!==seat||c.service!==1.1||c.period===1)||new Set(applied.map(c=>c.period)).size!==applied.length||applied.length!==trial.adaptiveServiceAppliedQuarters)throw Error('unexpected treatment');
 const first=applied[0]?.period??periods+1;
 for(let i=0;i<first-1;i++){
  const a=control.records[i],b=trial.records[i];
  if(L.hash(a.choices.map(c=>c.planHash))!==L.hash(b.choices.map(c=>c.planHash))||L.hash(a.teams)!==L.hash(b.teams)||L.hash(a.pools)!==L.hash(b.pools))throw Error('pre-treatment difference');
 }
 if(first<=periods){
  const a=control.records[first-1].choices,b=trial.records[first-1].choices;
  if(a.filter(c=>c.teamId!==seat).length!==b.filter(c=>c.teamId!==seat).length||a.filter(c=>c.teamId!==seat).some(c=>b.find(z=>z.teamId===c.teamId)?.planHash!==c.planHash))throw Error('other team plan changed at first treatment');
 }
 const metrics=x=>x.finalEvidence.teams.map(t=>({seat:t.seat,strategy:t.strategy,status:t.status,profitWan:t.profitWan,cashWan:t.cashWan,score:t.score,fastbusRevenueWan:t.businesses.fastbus.revenueWan,fastbusContributionWan:t.businesses.fastbus.contributionWan}));
 const a=metrics(control),b=metrics(trial),keys=['profitWan','cashWan','score','fastbusRevenueWan','fastbusContributionWan'],differences=a.map(t=>{const u=b.find(v=>v.seat===t.seat);return {strategy:t.strategy,seat:t.seat,...Object.fromEntries(keys.map(k=>[k,round(u[k]-t[k])]))}});
 const winner=x=>{const eligible=x.filter(t=>t.status!=='exited'),max=Math.max(...eligible.map(t=>t.score));return eligible.filter(t=>t.score===max).map(t=>t.strategy)};
 return {status:'REVIEW_REQUIRED',treatmentStatus:applied.length?'APPLIED':'NO_APPLICATION',applied,metrics:{control:a,trial:b},differences,aggregateImpact:aggregateImpact(a,b),winners:{control:winner(a),trial:winner(b)},notice:'One paired rotation, descriptive outcomes only. No fairness approval or actual data calibration.'};
}
function execute(profile='cost-pressure',rotation=0){
 selection(profile,rotation);
 const opts=P.experiment(profile,'unit-service-v3'),before=L.hash(opts),h=crypto.createHash('sha256'),root=path.resolve(__dirname,'../src');for(const f of fs.readdirSync(root).sort())if(f.endsWith('.js'))h.update(f).update(fs.readFileSync(path.join(root,f)));
 const engineHash=h.digest('hex'),parameterHash=L.initial(opts.config).parameterHash,scoringHash=L.hash(C.policy()),plan=F.makePlan({years:opts.periods/4,scenarios:[{id:profile,events:opts.events}],seeds:[17],parameterHash,scoringHash,engineHash}),run=plan.runs[rotation],modes=run.assignment.map(a=>a.strategy);
 const control=S.run({...opts,modes,captureFairness:true}),trial=S.run({...opts,modes,captureFairness:true,adaptiveServiceTrial:true});
 if(L.hash(opts)!==before)throw Error('input mutated');
 return {profile,decisionProfile:'unit-service-v3',rotation,periods:opts.periods,parameterHash,scoringHash,engineHash,planHash:run.planHash,...validatePair(control,trial,modes,opts.periods,run,engineHash)};
}
if(require.main===module){const args=process.argv.slice(2);let profile='cost-pressure',rotation=0,out;if(args.length===1)[out]=args;else if(args.length===3&&/^[0-7]$/.test(args[1])){profile=args[0];rotation=Number(args[1]);out=args[2];}else throw Error('[profile rotation(0..7)] NEW.json required');selection(profile,rotation);if(!out?.endsWith('.json')||fs.existsSync(out))throw Error('NEW.json required');const x=execute(profile,rotation);fs.writeFileSync(out,JSON.stringify(x,null,2),{flag:'wx'});console.log(JSON.stringify(x,null,2));}
module.exports={execute,validatePair,selection,aggregateImpact};
