'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createGovernanceServer}=require('../governance-server');
test('AUD-25 invalid credential rate limit survives real HTTP restart while valid members stay usable',async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'auth-rate-http-')),savePath=path.join(dir,'season.json');let app;
 async function start(){app=createGovernanceServer({savePath,journalMode:true});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+app.server.address().port;}
 async function stop(){await new Promise(r=>app.server.close(r));app=null;}
 try{let base=await start(),token=app.credentials.teams[0].members[0].token;const get=async(k)=>{const r=await fetch(base+'/api/state',{headers:{authorization:'Bearer '+k}});await r.text();return r.status;};for(let i=0;i<10;i++)a.equal(await get('invalid'),401);a.equal(await get('invalid'),429);a.equal(await get(token),200);await stop();base=await start();a.equal(await get('invalid'),429);a.equal(await get(token),200);a.ok(!fs.readFileSync(savePath+'.auth-rate.json','utf8').includes(token));}finally{if(app)await stop();fs.rmSync(dir,{recursive:true,force:true});}
});

for(const journalMode of [false,true]){
 test('AUD-25 host credential rotation is durable and preserves season identity in '+(journalMode?'WAL':'snapshot')+' mode',async()=>{
  const {randomBytes}=require('node:crypto'),{roomId}=require('../src/v5-integration'),L=require('../src/league');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'host-rotation-')),savePath=path.join(dir,'season.json');
  let app,base;
  async function start(){
   app=createGovernanceServer({savePath,journalMode});
   await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
   base='http://127.0.0.1:'+app.server.address().port;
  }
  async function stop(){
   await new Promise(resolve=>app.server.close(resolve));
   app=null;
  }
  async function request(token,body){
   const headers={authorization:'Bearer '+token,'content-type':'application/json'};
   const r=await fetch(base+(body?'/api/action':'/api/state'),body?{method:'POST',headers,body:JSON.stringify(body)}:{headers});
   a.equal(r.headers.get('cache-control'),'no-store');
   return {status:r.status,data:await r.json()};
  }
  try{
   await start();
   const {host,teams}=app.credentials,member=teams[0].members[0].token;
   const first=randomBytes(24).toString('hex'),second=randomBytes(24).toString('hex');
   const initial=app.getState(),identity=roomId(initial),before=L.hash(initial);
   const rotate={action:'rotateHostCredential',rev:initial.rev,confirm:true,replacementToken:first};
   a.equal((await request(member,rotate)).status,403);
   a.equal((await request(host,{...rotate,rev:initial.rev-1})).status,409);
   a.equal((await request(host,{...rotate,confirm:false})).status,400);
   a.equal((await request(host,{...rotate,replacementToken:member})).status,400);
   a.equal(L.hash(app.getState()),before);
   a.deepEqual(await request(host,rotate),{status:200,data:{rev:initial.rev+1}});
   a.equal((await request(host)).status,401);
   a.equal((await request(first)).status,200);
   a.deepEqual(await request(first,{...rotate,rev:initial.rev+1,replacementToken:second}),{status:200,data:{rev:initial.rev+2}});
   a.equal((await request(first)).status,401);
   a.equal((await request(second,{...rotate,rev:initial.rev+2})).status,400);
   a.equal(roomId(app.getState()),identity);
   a.equal(app.getState().hostHash,initial.hostHash);
   a.deepEqual(app.getState().league,initial.league);
   a.deepEqual(app.getState().transactions,initial.transactions);
   a.equal(app.getState().audit.filter(x=>x.action==='rotateHostCredential').length,2);
   await stop();
   await start();
   a.equal((await request(host)).status,401);
   a.equal((await request(first)).status,401);
   a.equal((await request(member)).status,200);
   const active=await request(second);
   a.equal(active.status,200);
   a.equal(roomId(app.getState()),identity);
   for(const hash of app.getState().hostCredentialHashes)a.ok(!JSON.stringify(active.data).includes(hash));
   for(const file of fs.readdirSync(dir)){
    const contents=fs.readFileSync(path.join(dir,file),'utf8');
    a.ok([host,first,second].every(token=>!contents.includes(token)));
   }
  }finally{
   if(app)await stop();
   fs.rmSync(dir,{recursive:true,force:true});
  }
 });
}
