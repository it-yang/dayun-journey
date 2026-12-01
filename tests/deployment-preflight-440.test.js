'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process'),D=require('../src/durable-store'),G=require('../src/governance');
const root=path.join(__dirname,'..');
test('preflight refuses missing or symlinked credentials before reading a saved season',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-preflight-'));try{const {state,credentials}=G.create();D.write(path.join(dir,'season.json'),state);const env={...process.env,DAYUN_GOV_DIR:dir,DAYUN_SEASON_YEARS:'8',DAYUN_TEAM_SIZE:'8',DAYUN_JOURNAL_MODE:'1'};for(const k of ['DAYUN_CALIBRATION_PROFILE','DAYUN_AI_URL','DAYUN_AI_MODEL','DAYUN_AI_KEY'])delete env[k];const check=()=>spawnSync(process.execPath,['deployment/preflight-440.js'],{cwd:root,env,encoding:'utf8'});let r=check();assert.equal(r.status,1);assert.match(r.stdout,/lacks credential file/);const f=path.join(dir,'credentials.json'),other=path.join(dir,'other.json');fs.writeFileSync(other,JSON.stringify(credentials),{mode:0o600});fs.symlinkSync(other,f);r=check();assert.equal(r.status,1);assert.match(r.stdout,/unsafe file permissions/);fs.unlinkSync(f);fs.renameSync(other,f);r=check();assert.equal(r.status,0,r.stdout+r.stderr);}finally{fs.rmSync(dir,{recursive:true,force:true});}});

test('preflight rejects public path through ancestor alias, unsafe WAL/head and rejection sidecar without modifying evidence',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-preflight-sec-')),data=path.join(dir,'data');fs.mkdirSync(data,{mode:0o700});
 try{const {state,credentials}=G.create(),file=path.join(data,'season.json');D.write(file,state);fs.writeFileSync(path.join(data,'credentials.json'),JSON.stringify(credentials),{mode:0o600});const env={...process.env,DAYUN_GOV_DIR:data,DAYUN_SEASON_YEARS:'8',DAYUN_TEAM_SIZE:'8',DAYUN_JOURNAL_MODE:'1'};for(const k of ['DAYUN_CALIBRATION_PROFILE','DAYUN_AI_URL','DAYUN_AI_MODEL','DAYUN_AI_KEY'])delete env[k];
 const run=(over={})=>spawnSync(process.execPath,['deployment/preflight-440.js'],{cwd:root,env:{...env,...over},encoding:'utf8'});
 const alias=path.join(dir,'alias');fs.symlinkSync(path.join(root,'public'),alias);let r=run({DAYUN_GOV_DIR:path.join(alias,'not-created')});assert.equal(r.status,1);assert.match(r.stdout,/data must not be in public directory/);assert.equal(fs.existsSync(path.join(alias,'not-created')),false);
 const R=require('../src/transaction-rejection-v5'),W=require('../src/incremental-store'),store=W.open(file);store.commit(G.transition(state,credentials.host,{action:'event',event:{diesel:1.1},rev:state.rev,expectedPeriod:1}));const wal=W.journal(file,state.rev);R.open(file,state.hostHash).record(store.state,G.authenticate(store.state,credentials.host),{action:'settle'},Object.assign(Error('private'),{code:'CONFLICT'}));const side=file+'.transaction-rejections.json';
 r=run();assert.equal(r.status,0,r.stdout+r.stderr);
 for(const target of [wal,wal+'.head',side]){const bytes=fs.readFileSync(target);fs.chmodSync(target,0o644);r=run();assert.equal(r.status,1);assert.match(r.stdout,/unsafe file permissions/);assert.deepEqual(fs.readFileSync(target),bytes);fs.chmodSync(target,0o600);}
 const hidden=side+'.saved';fs.renameSync(side,hidden);fs.symlinkSync(hidden,side);r=run();assert.equal(r.status,1);assert.match(r.stdout,/unsafe file permissions/);assert.ok(fs.lstatSync(side).isSymbolicLink());fs.unlinkSync(side);fs.renameSync(hidden,side);assert.equal(run().status,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('AUD25 preflight rejects unsafe authentication-rate sidecar and orphaned rate state without modifying it',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-preflight-rate-'));try{const file=path.join(dir,'season.json'),side=file+'.auth-rate.json',env={...process.env,DAYUN_GOV_DIR:dir,DAYUN_SEASON_YEARS:'8',DAYUN_TEAM_SIZE:'8',DAYUN_JOURNAL_MODE:'1'};for(const k of ['DAYUN_CALIBRATION_PROFILE','DAYUN_AI_URL','DAYUN_AI_MODEL','DAYUN_AI_KEY'])delete env[k];const run=()=>spawnSync(process.execPath,['deployment/preflight-440.js'],{cwd:root,env,encoding:'utf8'});require('../src/auth-rate-v5').open(file).failure('192.0.2.1');const bytes=fs.readFileSync(side);let r=run();assert.equal(r.status,1);assert.match(r.stdout,/incomplete prior season/);const {state,credentials}=G.create();D.write(file,state);fs.writeFileSync(path.join(dir,'credentials.json'),JSON.stringify(credentials),{mode:0o600});assert.equal(run().status,0);fs.chmodSync(side,0o644);r=run();assert.equal(r.status,1);assert.match(r.stdout,/unsafe file permissions/);assert.deepEqual(fs.readFileSync(side),bytes);fs.chmodSync(side,0o600);const hidden=side+'.saved';fs.renameSync(side,hidden);fs.symlinkSync(hidden,side);r=run();assert.equal(r.status,1);assert.match(r.stdout,/unsafe file permissions/);assert.ok(fs.lstatSync(side).isSymbolicLink());assert.deepEqual(fs.readFileSync(hidden),bytes);fs.unlinkSync(side);fs.renameSync(hidden,side);assert.equal(run().status,0);}finally{fs.rmSync(dir,{recursive:true,force:true});}});

test('deployment preflight agrees with the championship policy for every supported and unsupported scoring weight',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-preflight-weight-'));try{const env={...process.env,DAYUN_GOV_DIR:dir,DAYUN_SEASON_YEARS:'8',DAYUN_TEAM_SIZE:'8',DAYUN_JOURNAL_MODE:'1'};for(const k of ['DAYUN_CALIBRATION_PROFILE','DAYUN_AI_URL','DAYUN_AI_MODEL','DAYUN_AI_KEY'])delete env[k];const C=require('../src/championship');for(const weight of ['40','50','60','70','0','30','55','80','100','60.5','NaN']){let allowed=true;try{C.policy(Number(weight))}catch{allowed=false}const r=spawnSync(process.execPath,['deployment/preflight-440.js'],{cwd:root,env:{...env,DAYUN_BUSINESS_WEIGHT:weight},encoding:'utf8'});assert.equal(r.status,allowed?0:1,r.stdout+r.stderr);assert.equal(JSON.parse(r.stdout).checks.find(x=>x.name==='season years, team size, port and scoring').ok,allowed);}}finally{fs.rmSync(dir,{recursive:true,force:true});}});

test('AUD-25 preflight validates persisted authentication state without resetting it',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-preflight-auth-'));
 try{const {state,credentials}=G.create(),file=path.join(dir,'season.json'),side=file+'.auth-rate.json';
  const env={...process.env,DAYUN_GOV_DIR:dir,DAYUN_SEASON_YEARS:'8',DAYUN_TEAM_SIZE:'8',DAYUN_JOURNAL_MODE:'1'};for(const k of ['DAYUN_CALIBRATION_PROFILE','DAYUN_AI_URL','DAYUN_AI_MODEL','DAYUN_AI_KEY'])delete env[k];
  const run=()=>spawnSync(process.execPath,['deployment/preflight-440.js'],{cwd:root,env,encoding:'utf8'});
  assert.equal(run().status,0);require('../src/auth-rate-v5').open(file).failure('192.0.2.1');let r=run();assert.equal(r.status,1);assert.match(r.stdout,/orphan authentication rate state/);
  D.write(file,state);fs.writeFileSync(path.join(dir,'credentials.json'),JSON.stringify(credentials),{mode:0o600});
  const bytes=fs.readFileSync(side);r=run();assert.equal(r.status,0,r.stdout+r.stderr);assert.deepEqual(fs.readFileSync(side),bytes);
  fs.chmodSync(side,0o644);r=run();assert.equal(r.status,1);assert.match(r.stdout,/invalid private authentication rate state/);fs.chmodSync(side,0o600);
  fs.writeFileSync(side,'damaged');r=run();assert.equal(r.status,1);assert.match(r.stdout,/invalid private authentication rate state/);assert.equal(fs.readFileSync(side,'utf8'),'damaged');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('AUD25 preflight detects foreign or malformed credential handout without logging secrets, permits original handout after rotation',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-preflight-credentials-'));
 try{const {state,credentials}=G.create(),file=path.join(dir,'season.json'),f=path.join(dir,'credentials.json');
  const env={...process.env,DAYUN_GOV_DIR:dir,DAYUN_SEASON_YEARS:'8',DAYUN_TEAM_SIZE:'8',DAYUN_JOURNAL_MODE:'1'};for(const k of ['DAYUN_CALIBRATION_PROFILE','DAYUN_AI_URL','DAYUN_AI_MODEL','DAYUN_AI_KEY'])delete env[k];
  const run=()=>spawnSync(process.execPath,['deployment/preflight-440.js'],{cwd:root,env,encoding:'utf8'}),write=x=>fs.writeFileSync(f,x,{mode:0o600});
  D.write(file,state);write(JSON.stringify(credentials));assert.equal(run().status,0);
  const foreign=G.create().credentials,duplicate=structuredClone(credentials);duplicate.teams[0].members[1]=structuredClone(duplicate.teams[0].members[0]);
  for(const value of ['broken',JSON.stringify(foreign),JSON.stringify(duplicate)]){
   write(value);const r=run();assert.equal(r.status,1);assert.match(r.stdout,/credential manifest does not match saved season/);assert.equal(fs.readFileSync(f,'utf8'),value);assert.ok(!r.stdout.includes(credentials.host)&&!r.stdout.includes(foreign.host));
  }
  write(JSON.stringify(credentials));state.hostCredentialHashes=[require('node:crypto').createHash('sha256').update('different teaching host token').digest('hex')];state.teams.T1.members[0].credentialDisabled=true;state.teams.T1.members[0].role='SERVICE';D.write(file,state);
  assert.equal(run().status,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
