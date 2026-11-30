'use strict';
// Disposable synthetic teaching room; never imports a live season or production credentials.
const fs=require('node:fs'),path=require('node:path'),{createGovernanceServer}=require('../governance-server'),R=require('./calibration-rc8');
const dir=process.env.DAYUN_GOV_DIR;if(!dir)throw Error('temporary fixture directory required');
const config=R.localConfig();
for(const line of config.lineMarketPolicy.pools.short_trip_shared)line.externalCompetition.cohortChoice=true;
const {server,credentials}=createGovernanceServer({config,savePath:path.join(dir,'season.json'),credentialsPath:path.join(dir,'credentials.json'),journalMode:true});
server.listen(0,'127.0.0.1',()=>{const p=path.join(dir,'ready.json');fs.writeFileSync(p+'.tmp',JSON.stringify({port:server.address().port,credentials}),{mode:0o600});fs.renameSync(p+'.tmp',p);});
process.once('SIGTERM',()=>server.close(()=>process.exit(0)));
