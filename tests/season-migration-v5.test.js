'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),G=require('../src/governance'),D=require('../src/durable-store'),W=require('../src/incremental-store'),L=require('../src/league'),M=require('../src/season-migration-v5');
function setup(){const root=fs.mkdtempSync(path.join(os.tmpdir(),'dayun-migrate-')),source=path.join(root,'source'),target=path.join(root,'target');fs.mkdirSync(source,{mode:0o700});fs.mkdirSync(target,{mode:0o700});return {source,target,cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};}
function confirm(m){return {confirm:true,expectedSourceSha256:m.sourceSha256,expectedStateHash:m.stateHash};}
test('兼容季度存档预演、WAL状态指纹、八组财务快巴及原身份完整迁移',()=>{
 const f=setup();try{
  const config=structuredClone(require('../config/league.json'));config.years=5;config.gates.fastbus=1;
  const {state,credentials:c}=G.create({config}),file=path.join(f.source,'season.json'),store=W.open(file,state);
  let s=store.state;const commit=n=>{store.commit(n);s=n;};
  for(const t of c.teams){const key=t.members[0].token;commit(G.transition(s,key,{action:'propose',revision:s.teams[t.teamId].revision,reason:'迁移验收'}));const hash=s.teams[t.teamId].proposal.hash;for(const m of t.members.slice(0,5))commit(G.transition(s,m.token,{action:'vote',hash,approve:true}));commit(G.transition(s,key,{action:'submit',hash}));}
  commit(G.transition(s,c.host,{action:'settle',rev:s.rev}));
  const original=fs.readFileSync(file),old=M.preview(file);
  commit(G.transition(s,c.host,{action:'event',rev:s.rev,event:{diesel:1.2},expectedPeriod:2}));
  const dest=path.join(f.target,'new');a.throws(()=>M.transfer(file,dest,confirm(old)),/状态变化/);a.equal(fs.existsSync(dest),false);
  const m=M.preview(file);a.equal(m.kind,'compatible-quarterly');a.equal(m.period,1);a.equal(m.fastbusRevenueWan,L.summary(s.league).annual[0].fastbusRevenueWan);
  M.transfer(file,dest,confirm(m));const n=W.recover(path.join(dest,'season.json')).state;
  a.equal(L.hash(n),L.hash(s));a.deepEqual(n.event,{diesel:1.2});a.equal(G.authenticate(n,c.host).host,true);a.equal(fs.existsSync(path.join(dest,'credentials.json')),false);
  a.deepEqual(fs.readFileSync(file),original);a.deepEqual(fs.readFileSync(path.join(dest,'original.json')),original);a.throws(()=>M.transfer(file,dest,confirm(m)),/禁止覆盖/);
 }finally{f.cleanup();}
});
test('实际历史32季度回放原件只读保留，不虚构快巴数据或生成可写赛局',()=>{
 const f=setup();try{
  const original=fs.readFileSync(path.join(__dirname,'../evidence/rc2-history/replayed-natural-season-430.json')),file=path.join(f.source,'historic.json');fs.writeFileSync(file,original);
  const m=M.preview(file);a.equal(m.kind,'historical-quarter-replay');a.equal(m.records,32);a.equal(m.continuable,false);a.equal(m.fastbusRevenueWan,null);
  const dest=path.join(f.target,'history');M.transfer(file,dest,confirm(m));a.deepEqual(fs.readFileSync(path.join(dest,'original.json')),original);a.equal(fs.existsSync(path.join(dest,'season.json')),false);
  const r=M.replay(dest,32);a.deepEqual(r.record.teams,JSON.parse(original).records[31].teams);a.equal(r.fastbusRevenueWan,null);a.throws(()=>M.replay(dest,33),/越界/);
  fs.appendFileSync(path.join(dest,'original.json'),' ');a.throws(()=>M.replay(dest,1),/校验失败/);
 }finally{f.cleanup();}
});
test('未知年度JSON只归档，损坏及不支持schema拒绝，预演过期和锁保护不产生目标',()=>{
 const f=setup();try{
  const file=path.join(f.source,'old.json'),dest=path.join(f.target,'new');fs.writeFileSync(file,JSON.stringify({annual:[{year:1,revenue:1000}]}));const m=M.preview(file);a.equal(m.kind,'unrecognized-json');a.equal(m.continuable,false);
  fs.appendFileSync(file,' ');a.throws(()=>M.transfer(file,dest,confirm(m)),/指纹变化/);a.equal(fs.existsSync(dest),false);
  M.transfer(file,dest,confirm(M.preview(file)));a.equal(fs.existsSync(path.join(dest,'season.json')),false);a.throws(()=>M.replay(dest,1),/校验失败/);
  fs.writeFileSync(file,'{');a.throws(()=>M.preview(file),/JSON损坏/);
  fs.writeFileSync(file,JSON.stringify({checksum:'x',state:{schema:0}}));a.throws(()=>M.preview(file),/schema/);
  const unlock=D.lock(f.source);try{a.throws(()=>M.preview(file),/EEXIST/);}finally{unlock();}
 }finally{f.cleanup();}
});

function historicalSource(f){
 const file=path.join(f.source,'historic.json');
 const teams=Array.from({length:8},(_,i)=>({id:'T'+(i+1),profit:0,cash:1}));
 fs.writeFileSync(file,JSON.stringify({records:[{period:'Y1Q1',teams}]}));
 return file;
}
test('AUD-26 migration refuses to overwrite a dangling symlink destination',()=>{
 const f=setup();try{
  const file=historicalSource(f),m=M.preview(file),dest=path.join(f.target,'dangling');
  const absent=path.join(f.target,'absent-target');fs.symlinkSync(absent,dest);
  a.throws(()=>M.transfer(file,dest,confirm(m)),/目标已存在，禁止覆盖/);
  a.equal(fs.lstatSync(dest).isSymbolicLink(),true);a.equal(fs.existsSync(absent),false);
  a.deepEqual(fs.readdirSync(f.target),['dangling']);
 }finally{f.cleanup();}
});
test('AUD-26 read-only archive rejects a dangling season.json symlink',()=>{
 const f=setup();try{
  const file=historicalSource(f),m=M.preview(file),dest=path.join(f.target,'history');
  M.transfer(file,dest,confirm(m));
  const season=path.join(dest,'season.json');fs.symlinkSync(path.join(f.target,'absent-season'),season);
  a.throws(()=>M.verifyArchive(dest),/只读档案不得包含可运行赛局/);
  a.equal(fs.lstatSync(season).isSymbolicLink(),true);
 }finally{f.cleanup();}
});
