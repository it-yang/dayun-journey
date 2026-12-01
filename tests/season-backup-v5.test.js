'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),G=require('../src/governance'),L=require('../src/league'),D=require('../src/durable-store'),W=require('../src/incremental-store'),{repository}=require('../src/season-backup-v5');
function setup(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-backup-')),source=path.join(root,'source'),other=path.join(root,'other'),restore=path.join(root,'restored'),backups=path.join(root,'backups');
 for(const dir of [source,other,restore])fs.mkdirSync(dir,{mode:0o700});
 const cfg=structuredClone(require('../config/league.json'));cfg.years=5;cfg.gates.fastbus=1;
 const {state:s,credentials:c}=G.create({config:cfg}),file=path.join(source,'season.json'),store=W.open(file,s);
 return {root,source,other,restore,backups,c,file,store,r:repository(backups),cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};
}
function confirm(m){return {confirm:true,expectedSeasonFingerprint:m.seasonFingerprint,expectedStateHash:m.stateHash};}
test('多版本离线备份保留实际八组结算、便民快巴、WAL及原身份，损坏主档不覆盖恢复',()=>{
 const f=setup();try{
  let s=f.store.state;const commit=n=>{f.store.commit(n);s=n;};
  const initial=f.r.create(f.source,'initial');
  for(const t of f.c.teams){const key=t.members[0].token;commit(G.transition(s,key,{action:'propose',revision:s.teams[t.teamId].revision,reason:'备份验收'}));const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,5))commit(G.transition(s,m.token,{action:'vote',hash,approve:true}));commit(G.transition(s,key,{action:'submit',hash}));}
  commit(G.transition(s,f.c.host,{action:'settle',rev:s.rev}));
  commit(G.transition(s,f.c.host,{action:'event',event:{diesel:1.2},rev:s.rev,expectedPeriod:2}));
  const latest=f.r.create(f.source,'latest'),previous=f.r.create(f.source,'previous',{mode:'previous-checkpoint'});
  a.equal(latest.period,1);a.equal(latest.revision,s.rev);a.equal(initial.seasonFingerprint,latest.seasonFingerprint);a.equal(previous.period,0);a.equal(f.r.list().length,3);
  a.deepEqual(f.r.verify('latest'),latest);a.equal(fs.statSync(path.join(f.backups,'latest','season.json')).mode&0o777,0o600);
  fs.writeFileSync(f.file,'corrupt');a.throws(()=>W.recover(f.file));const dest=path.join(f.restore,'latest');
  a.throws(()=>f.r.restore('latest',dest,{confirm:true}),/指纹/);
  f.r.restore('latest',dest,confirm(latest));const n=W.recover(path.join(dest,'season.json')).state;
  a.equal(L.hash(n),L.hash(s));a.equal(L.summary(n.league).annual[0].fastbusRevenueWan,L.summary(s.league).annual[0].fastbusRevenueWan);
  a.equal(G.authenticate(n,f.c.host).host,true);a.deepEqual(n.event,{diesel:1.2});a.equal(fs.readFileSync(f.file,'utf8'),'corrupt');a.equal(fs.existsSync(path.join(dest,'credentials.json')),false);
  a.throws(()=>f.r.restore('latest',dest,confirm(latest)),/禁止覆盖/);
 }finally{f.cleanup();}
});
test('篡改备份、错误赛季指纹、路径越界、运行锁及恢复失败保护原目录',()=>{
 const f=setup();try{
  const m=f.r.create(f.source,'good');const dest=path.join(f.restore,'copy');
  const other=G.create();D.write(path.join(f.other,'season.json'),other.state);const m2=f.r.create(f.other,'other');
  a.notEqual(m.seasonFingerprint,m2.seasonFingerprint);a.throws(()=>f.r.restore('good',dest,confirm(m2)),/指纹/);a.equal(fs.existsSync(dest),false);
  a.throws(()=>f.r.create(f.source,'../bad'),/ID/);a.throws(()=>f.r.create(f.source,'good'),/禁止覆盖/);
  const release=D.lock(f.source);try{a.throws(()=>f.r.create(f.source,'busy'),/EEXIST/);}finally{release();}
  const backup=path.join(f.backups,'good','season.json');fs.appendFileSync(backup,' ');
  a.throws(()=>f.r.verify('good'),/SHA256/);a.throws(()=>f.r.restore('good',dest,confirm(m)),/SHA256/);a.equal(fs.existsSync(dest),false);
  a.equal(f.r.list().find(x=>x.id==='good').ok,false);a.equal(f.r.verify('other').stateHash,m2.stateHash);a.equal(L.hash(W.recover(f.file).state),m.stateHash);
 }finally{f.cleanup();}
});

test('AUD-26 latest backup carries bounded rejection audit; previous and legacy backups do not invent evidence',()=>{
 const f=setup(),R=require('../src/transaction-rejection-v5'),side=f.file+'.transaction-rejections.json';
 try{
  const s=f.store.state,actor=G.authenticate(s,f.c.host);
  R.open(f.file,s.hostHash).record(s,actor,{action:'settle'},Object.assign(Error('private'),{code:'CONFLICT'}));
  const raw=fs.readFileSync(side),m=f.r.create(f.source,'audit');
  a.equal(m.rejectionAudit.status,'included');a.equal(m.rejectionAudit.rows,1);a.deepEqual(f.r.verify('audit'),m);
  const dest=path.join(f.restore,'audit');const report=f.r.restore('audit',dest,confirm(m));a.equal(report.rejectionAudit,'included');
  const restoredFile=path.join(dest,'season.json');a.deepEqual(fs.readFileSync(restoredFile+'.transaction-rejections.json'),raw);a.equal(fs.statSync(restoredFile+'.transaction-rejections.json').mode&0o777,0o600);
  a.deepEqual(R.open(restoredFile,s.hostHash).view().rows,R.open(f.file,s.hostHash).view().rows);
  a.equal(fs.existsSync(path.join(dest,'credentials.json')),false);
  // Previous checkpoint has no matching sidecar; never copy the latest audit into it.
  D.write(f.file,s);const prev=f.r.create(f.source,'prev',{mode:'previous-checkpoint'});a.equal(prev.rejectionAudit.status,'not_captured_historical_checkpoint');
  a.equal(fs.existsSync(path.join(f.backups,'prev','season.json.transaction-rejections.json')),false);
  const mf=path.join(f.backups,'prev','manifest.json'),legacy=JSON.parse(fs.readFileSync(mf));delete legacy.rejectionAudit;fs.writeFileSync(mf,JSON.stringify(legacy));
  a.deepEqual(f.r.verify('prev'),legacy);const oldDest=path.join(f.restore,'legacy');a.equal(f.r.restore('prev',oldDest,confirm(legacy)).rejectionAudit,'legacy_not_captured');
  a.equal(fs.existsSync(path.join(oldDest,'season.json.transaction-rejections.json')),false);
  const backupSide=path.join(f.backups,'audit','season.json.transaction-rejections.json');fs.appendFileSync(backupSide,' ');
  a.throws(()=>f.r.verify('audit'),/拒绝审计备份校验/);a.throws(()=>f.r.restore('audit',path.join(f.restore,'bad'),confirm(m)));a.equal(fs.existsSync(path.join(f.restore,'bad')),false);
  a.deepEqual(fs.readFileSync(side),raw);
  fs.writeFileSync(side,'corrupt');a.throws(()=>f.r.create(f.source,'bad-source'));a.equal(fs.existsSync(path.join(f.backups,'bad-source')),false);
 }finally{f.cleanup();}
});

test('AUD-26 offline backup refuses unsafe snapshot, WAL and checkpoint before publication',()=>{
 const f=setup();try{
  const original=fs.readFileSync(f.file);fs.chmodSync(f.file,0o644);
  a.throws(()=>f.r.create(f.source,'public-source'),/私有普通文件/);fs.chmodSync(f.file,0o600);
  const wal=f.file+'.wal-0.head';fs.symlinkSync(f.file,wal);
  a.throws(()=>f.r.create(f.source,'linked-wal'),/私有普通文件/);fs.unlinkSync(wal);
  const previous=f.file+'.previous';fs.symlinkSync(f.file,previous);
  a.throws(()=>f.r.create(f.source,'linked-previous',{mode:'previous-checkpoint'}),/私有普通文件/);fs.unlinkSync(previous);
  const m=f.r.create(f.source,'good-private');const dest=path.join(f.restore,'dangling');
  fs.symlinkSync(path.join(f.root,'absent'),dest);a.throws(()=>f.r.restore('good-private',dest,confirm(m)),/禁止覆盖/);
  a.equal(fs.lstatSync(dest).isSymbolicLink(),true);a.deepEqual(fs.readFileSync(f.file),original);
  a.deepEqual(f.r.list().map(x=>x.id),['good-private']);
 }finally{f.cleanup();}
});


test('AUD25 authenticated encrypted offline export and restore preserve state and audit without credentials or overwrite',()=>{
 const f=setup(),crypto=require('node:crypto'),key=path.join(f.other,'key'),wrong=path.join(f.other,'wrong'),archive=path.join(f.other,'season.sealed'),bad=path.join(f.other,'tampered.sealed');
 try{
  const s=f.store.state,R=require('../src/transaction-rejection-v5');R.open(f.file,s.hostHash).record(s,G.authenticate(s,f.c.host),{action:'settle'},Object.assign(Error('private'),{code:'CONFLICT'}));
  const original=fs.readFileSync(f.file),side=fs.readFileSync(f.file+'.transaction-rejections.json'),m=f.r.create(f.source,'encrypted');
  fs.writeFileSync(key,crypto.randomBytes(32),{mode:0o600});fs.writeFileSync(wrong,crypto.randomBytes(32),{mode:0o600});
  const sealed=f.r.seal('encrypted',archive,key),raw=fs.readFileSync(archive);a.equal(sealed.sealed,true);a.equal(raw.subarray(0,8).toString(),'DYSEAL01');a.equal(fs.statSync(archive).mode&0o777,0o600);a.ok(!raw.includes(Buffer.from(s.hostHash)));
  a.deepEqual(f.r.verifySealed(archive,key),m);a.throws(()=>f.r.seal('encrypted',archive,key),/禁止覆盖/);
  a.throws(()=>f.r.verifySealed(archive,wrong),/认证或内容校验失败/);
  const changed=Buffer.from(raw);changed[changed.length-1]^=1;fs.writeFileSync(bad,changed,{mode:0o600});
  const dest=path.join(f.restore,'encrypted');
  a.throws(()=>f.r.restoreSealed(bad,dest,key,confirm(m)),/认证或内容校验失败/);a.equal(fs.existsSync(dest),false);
  a.throws(()=>f.r.restoreSealed(archive,dest,key,{confirm:true}),/指纹/);a.equal(fs.existsSync(dest),false);
  const report=f.r.restoreSealed(archive,dest,key,confirm(m));a.equal(report.encryptedSource,true);a.equal(L.hash(D.read(path.join(dest,'season.json'))),m.stateHash);a.deepEqual(fs.readFileSync(path.join(dest,'season.json.transaction-rejections.json')),side);
  a.equal(fs.existsSync(path.join(dest,'credentials.json')),false);a.throws(()=>f.r.restoreSealed(archive,dest,key,confirm(m)),/禁止覆盖/);
  a.deepEqual(fs.readFileSync(f.file),original);a.deepEqual(fs.readFileSync(archive),raw);
  fs.chmodSync(key,0o644);a.throws(()=>f.r.verifySealed(archive,key),/私有普通文件/);
 }finally{f.cleanup();}
});


test('AUD25 directly encrypted capture requires no plaintext backup directory and restores authenticated current snapshot',()=>{
 const f=setup(),crypto=require('node:crypto'),key=path.join(f.other,'key'),archive=path.join(f.other,'direct.sealed'),badKey=path.join(f.other,'bad-key'),badArchive=path.join(f.other,'bad.sealed');
 try{
  const s=f.store.state,R=require('../src/transaction-rejection-v5');R.open(f.file,s.hostHash).record(s,G.authenticate(s,f.c.host),{action:'settle'},Object.assign(Error('private'),{code:'CONFLICT'}));
  fs.writeFileSync(key,crypto.randomBytes(32),{mode:0o600});fs.writeFileSync(badKey,Buffer.alloc(16),{mode:0o600});
  const original=fs.readFileSync(f.file),side=fs.readFileSync(f.file+'.transaction-rejections.json'),before=f.r.list();
  a.throws(()=>f.r.createSealed(f.source,'bad',badArchive,badKey),/32字节/);a.equal(fs.existsSync(badArchive),false);
  a.throws(()=>f.r.createSealed(f.source,'inside',path.join(f.source,'inside.sealed'),key),/独立/);
  a.throws(()=>f.r.createSealed(f.source,'inside',path.join(f.backups,'inside.sealed'),key),/独立/);
  const result=f.r.createSealed(f.source,'direct',archive,key),m=result.manifest;
  a.equal(result.plaintextBackupPublished,false);a.equal(result.sealed,true);a.deepEqual(f.r.list(),before);a.equal(fs.existsSync(path.join(f.backups,'direct')),false);
  a.equal(m.rejectionAudit.status,'included');a.equal(fs.statSync(archive).mode&0o777,0o600);a.deepEqual(f.r.verifySealed(archive,key),m);
  const raw=fs.readFileSync(archive);a.equal(raw.subarray(0,8).toString(),'DYSEAL01');a.ok(!raw.includes(Buffer.from(s.hostHash)));
  a.throws(()=>f.r.createSealed(f.source,'direct',archive,key),/禁止覆盖/);
  const dest=path.join(f.restore,'direct');f.r.restoreSealed(archive,dest,key,confirm(m));a.equal(L.hash(D.read(path.join(dest,'season.json'))),L.hash(s));a.deepEqual(fs.readFileSync(path.join(dest,'season.json.transaction-rejections.json')),side);a.equal(fs.existsSync(path.join(dest,'credentials.json')),false);
  a.deepEqual(fs.readFileSync(f.file),original);a.deepEqual(fs.readFileSync(archive),raw);a.ok(!fs.readdirSync(f.other).some(n=>n.startsWith('.sealed-')));
 }finally{f.cleanup();}
});
