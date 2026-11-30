'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createGovernanceServer}=require('../governance-server');
test('AUD-25 invalid credential rate limit survives real HTTP restart while valid members stay usable',async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'auth-rate-http-')),savePath=path.join(dir,'season.json');let app;
 async function start(){app=createGovernanceServer({savePath,journalMode:true});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+app.server.address().port;}
 async function stop(){await new Promise(r=>app.server.close(r));app=null;}
 try{let base=await start(),token=app.credentials.teams[0].members[0].token;const get=async(k)=>{const r=await fetch(base+'/api/state',{headers:{authorization:'Bearer '+k}});await r.text();return r.status;};for(let i=0;i<10;i++)a.equal(await get('invalid'),401);a.equal(await get('invalid'),429);a.equal(await get(token),200);await stop();base=await start();a.equal(await get('invalid'),429);a.equal(await get(token),200);a.ok(!fs.readFileSync(savePath+'.auth-rate.json','utf8').includes(token));}finally{if(app)await stop();fs.rmSync(dir,{recursive:true,force:true});}
});
