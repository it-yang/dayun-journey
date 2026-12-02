'use strict';
const fs=require('node:fs'),R=require('./fastbus-cross-season-v5'),L=require('../src/league'),S=require('../src/strategy-league'),F=require('../src/fairness-v5'),D=require('../src/fastbus-diagnostics-v5'),P=require('./calibration-rc8');
function summarizeTeams(x){
 if(x.fastbusDiagnostics.length!==x.periods)throw Error('incomplete diagnostic quarters');
 return x.finalEvidence.teams.map(t=>{const v=D.aggregate(x.fastbusDiagnostics.map(h=>h.teams.find(k=>k.teamId===t.seat).metrics));const b=t.businesses.fastbus;if(v.revenueWan!==b.revenueWan||v.contributionWan!==b.contributionWan||v.servedUnits!==b.servedUnits)throw Error('diagnostic vs score evidence mismatch');return {strategy:t.strategy,score:t.score,...v};});
}
function execute(profile,variant){
 const config=R.configuration(profile,variant),years=config.years,modes=F.ids;
 const x=S.run({config,periods:years*4,events:P.profiles[profile].events,modes,captureFairness:true,captureFastbusDiagnostics:true});
 if(x.periods!==years*4||x.finalEvidence.parameterHash!==L.initial(config).parameterHash||x.fastbusDiagnostics.length!==years*4)throw Error('incomplete diagnostic replay');
 const teams=summarizeTeams(x);
 return {profile,variant,years,teams,parameterHash:x.finalEvidence.parameterHash,scoringHash:x.finalEvidence.scoringHash,quarters:x.fastbusDiagnostics,notice:'Single representative seat rotation, not new fairness screen; compare within same scenario, no new scoring or production parameter.'};
}
if(require.main===module){const [p,v,out]=process.argv.slice(2);if(!out?.endsWith('.json')||fs.existsSync(out))throw Error('new JSON required');const x=execute(p,v);fs.writeFileSync(out,JSON.stringify(x,null,2),{flag:'wx'});console.log(JSON.stringify({...x,quarters:x.quarters.length},null,2));}
module.exports={execute,summarizeTeams};
