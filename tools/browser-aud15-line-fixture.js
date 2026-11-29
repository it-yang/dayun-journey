'use strict';
// Disposable browser acceptance fixture: fastbus gate is advanced to Q1 ONLY in this test.
const fs=require('node:fs'),path=require('node:path'),{createGovernanceServer}=require('../governance-server'),C=require('../src/line-config-v5');
const dir=process.env.DAYUN_GOV_DIR,port=Number(process.env.DAYUN_TEST_PORT||8790);
if(!dir||!process.env.DAYUN_AUD15_FIXTURE)throw Error('test fixture only');
let config=structuredClone(require('../config/league.json'));config.years=5;
if(process.env.DAYUN_LINE_CONFIG){config=C.build(config,JSON.parse(fs.readFileSync(process.env.DAYUN_LINE_CONFIG,'utf8')));config.gates.fastbus=1;}
const {server}=createGovernanceServer({config,savePath:path.join(dir,'season.json'),credentialsPath:path.join(dir,'credentials.json'),journalMode:true});
server.listen(port,'127.0.0.1');process.once('SIGTERM',()=>server.close(()=>process.exit(0)));
