'use strict';
// Execute isolated teaching seasons, never mutate live rooms or score rules.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),L=require('../src/league'),S=require('../src/strategy-league'),F=require('../src/fairness-v5'),C=require('../src/championship'),R=require('./calibration-rc8'),P=require('./aud22-scenario-plan-v5'),B=require('./aud22-batch-core-v5'),{coverage}=require('./aud22-evidence-coverage');
function identity(){
 const config=R.strategyConfig('demand-expansion'),snapshot=structuredClone(require('../config/full-business-teaching-scenario.json'));
 const root=path.resolve(__dirname,'../src'),hash=crypto.createHash('sha256');
 for(const f of fs.readdirSync(root).sort())if(f.endsWith('.js'))hash.update(f).update(fs.readFileSync(path.join(root,f)));
 const plan=P.plan({parameterHash:L.initial(config,snapshot).parameterHash,scoringHash:L.hash(C.policy()),engineHash:hash.digest('hex')});
 const adapterHash=crypto.createHash('sha256');for(const f of ['aud22-batch-core-v5.js','aud22-batch-run-v5.js','aud22-scenario-plan-v5.js','calibration-rc8.js','aud22-evidence-coverage.js'])adapterHash.update(f).update(fs.readFileSync(path.join(__dirname,f)));
 return {config,snapshot,plan,adapterHash:adapterHash.digest('hex')};
}
// Publish only complete JSON, without overwriting earlier evidence (same filesystem).
function publish(file,data){
 const bytes=JSON.stringify(data,null,2)+'\n',tmp=file+'.'+crypto.randomUUID()+'.tmp';
 fs.writeFileSync(tmp,bytes,{flag:'wx',mode:0o600});
 try{try{fs.linkSync(tmp,file);}catch(e){if(e.code!=='EEXIST'||fs.readFileSync(file,'utf8')!==bytes)throw e;}}
 finally{fs.unlinkSync(tmp);}
}
function execute({dir,start=0,count=8,reportOnly=false}){
 if(typeof dir!=='string'||!dir.trim())throw Error('evidence directory required');
 const {config,snapshot,plan,adapterHash}=identity(),manifest={schema:1,profile:'RC8 demand-expansion configuration; factorial events replace profile events',scope:'deterministic isolated teaching experiment; seed is a label',adapterHash,plan};
 if(!reportOnly&&(!Number.isInteger(start)||!Number.isInteger(count)||start<0||count<1||start+count>plan.runs.length))throw Error('invalid batch range');
 fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,'manifest.json');
 if(reportOnly&&!fs.existsSync(file))throw Error('no manifest');
 publish(file,manifest);
 const name=i=>path.join(dir,'run-'+String(i).padStart(3,'0')+'.json');
 const read=i=>fs.existsSync(name(i))?JSON.parse(fs.readFileSync(name(i),'utf8')):null;
 const load=()=>{const results=[];for(let i=0;i<plan.runs.length;i++){const r=read(i);if(r!==null)results.push(F.validateResult(plan.runs[i],r));}return results;};
 // Check all previous records before running anything; no mixed-version resumes.
 load();
 const progress=reportOnly?{executed:0,reused:0,failures:[]}:B.batch({plan,start,count,read,write:(i,v)=>publish(name(i),v),validate:F.validateResult,execute:run=>B.verifySeason(run,S.run({config:structuredClone(config),snapshot:structuredClone(snapshot),periods:run.years*4,events:run.events,modes:run.assignment.map(a=>a.strategy),captureFairness:true}))});
 const results=load(),report=F.analyze(plan,results),unique=coverage([{plan,results}],F.analyze);
 return {plan,results,progress,report,coverage:unique,completedLeagueQuarters:results.reduce((n,r)=>n+r.completedPeriods,0),notice:'Screen only; no real parameter or winner fairness approval. Failed runs remain missing; repeat the range to retry.'};
}
if(require.main===module){
 const [dir,op,n]=process.argv.slice(2),reportOnly=op==='--report';
 const out=execute({dir,reportOnly,start:op===undefined?0:Number(op),count:n===undefined?8:Number(n)});
 console.log(JSON.stringify(out,null,2));if(out.progress.failures.length)process.exitCode=1;
}
module.exports={identity,execute};
