'use strict';
const fs=require('node:fs'),path=require('node:path'),{createGovernanceServer}=require('../governance-server');
const dir=process.env.DAYUN_GOV_DIR,config=structuredClone(require('../config/takeover-mixed-opening.example.json'));config.years=5;
const app=createGovernanceServer({size:6,config,savePath:path.join(dir,'season.json'),journalMode:true});
app.server.listen(0,'127.0.0.1',()=>fs.writeFileSync(path.join(dir,'ready.json'),JSON.stringify({port:app.server.address().port,credentials:app.credentials}),{mode:0o600}));
