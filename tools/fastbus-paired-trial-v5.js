'use strict';
// Compare the same eight-seat strategy rotations with/without an explicit fastbus teaching decision.
const fs=require('node:fs'),R=require('./fastbus-fairness-factorial-v5'),P=require('./calibration-rc8'),S=require('../src/strategy-league'),F=require('../src/fairness-v5'),L=require('../src/league');
const trial=Object.freeze({"strategy":"cost-leadership","routeId":"TEACH-LOCAL-35","price":18,"weight":2,"trips":4});
function execute(rotation){
 if(!Number.isSafeInteger(rotation)||rotation<0||rotation>7)throw Error('rotation 0..7 required');
 const config=R.variantConfig('combined'),events=P.profiles['cost-pressure'].events,modes=F.ids.map((_,i)=>F.ids[(i+rotation)%8]),baselineHash=L.hash(config);
 const run=fastbusTrial=>S.run({config,events,modes,periods:20,captureFairness:true,captureFastbusDiagnostics:true,...(fastbusTrial?{fastbusTrial}:{})});
 const control=run(null),candidate=run(trial),a=control.finalEvidence,b=candidate.finalEvidence;
 if(L.hash(config)!==baselineHash||control.periods!==20||candidate.periods!==20||a.parameterHash!==b.parameterHash||a.scoringHash!==b.scoringHash)throw Error('paired trial basis mismatch');
 const focal=a.teams.find(t=>t.strategy===trial.strategy),other=b.teams.find(t=>t.seat===focal.seat);
 if(other.strategy!==trial.strategy||!candidate.records.some(h=>h.choices.some(c=>c.teamId===focal.seat&&c.chosen.endsWith(':fastbus-teaching-trial'))))throw Error('trial not applied');
 for(const x of [control,candidate])for(const h of x.records){if(h.pools.some(p=>p.gross!==p.external+p.served+p.unmet)||h.teams.some(t=>t.closeStatus!=='reconciled'))throw Error('market or financial mismatch');}
 const summarize=t=>({seat:t.seat,strategy:t.strategy,score:t.score,profitWan:t.profitWan,cashWan:t.cashWan,status:t.status,fastbus:t.businesses.fastbus});
 const pairedEvidence=require('../src/fastbus-paired-evidence-v5').review({control,candidate,modes,trial,periods:20});
 return {rotation,trial,pairedEvidence,parameterHash:a.parameterHash,scoringHash:a.scoringHash,control:{teams:a.teams.map(summarize),focal:summarize(focal)},candidate:{teams:b.teams.map(summarize),focal:summarize(other)},notice:'Paired decision intervention on synthetic local corridor; not an independent stochastic season or fairness approval. Original score policy and demand pool unchanged.'};
}
if(require.main===module){const [rotation,out]=process.argv.slice(2);if(!out?.endsWith('.json')||fs.existsSync(out))throw Error('rotation and NEW.json required');const x=execute(Number(rotation));fs.writeFileSync(out,JSON.stringify(x,null,2),{flag:'wx'});console.log(JSON.stringify(x));}
module.exports={execute,trial};
