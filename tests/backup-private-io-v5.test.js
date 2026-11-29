'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const I=require('../src/backup-private-io-v5');
function withDir(fn){const root=fs.mkdtempSync(path.join(os.tmpdir(),'aud26-private-'));try{fn(root);}finally{fs.rmSync(root,{recursive:true,force:true});}}
function privateFile(root,name){const p=path.join(root,name);fs.writeFileSync(p,'synthetic fixture',{mode:0o600});return p;}
test('AUD-26 private snapshot and WAL inputs accepted; public snapshot rejected',()=>withDir(root=>{
 const p=privateFile(root,'season.json');privateFile(root,'season.json.wal-0');privateFile(root,'season.json.wal-0.head');
 a.doesNotThrow(()=>I.assertSourceFiles(root,'latest'));a.equal(I.readPrivate(p).toString(),'synthetic fixture');
 fs.chmodSync(p,0o644);a.throws(()=>I.assertSourceFiles(root,'latest'),/私有普通文件/);a.throws(()=>I.readPrivate(p),/私有普通文件/);
}));
test('AUD-26 source symlink, WAL symlink and nonregular entries fail closed',()=>withDir(root=>{
 const p=privateFile(root,'external');const snapshot=path.join(root,'season.json');fs.symlinkSync(p,snapshot);
 a.throws(()=>I.assertSourceFiles(root,'latest'),/私有普通文件/);a.throws(()=>I.readPrivate(snapshot));
 fs.unlinkSync(snapshot);privateFile(root,'season.json');const wal=path.join(root,'season.json.wal-1.head');fs.symlinkSync(p,wal);
 a.throws(()=>I.assertSourceFiles(root,'latest'),/私有普通文件/);fs.unlinkSync(wal);fs.mkdirSync(wal,{mode:0o700});
 a.throws(()=>I.assertSourceFiles(root,'latest'),/私有普通文件/);a.throws(()=>I.readPrivate(wal));a.equal(fs.readFileSync(p,'utf8'),'synthetic fixture');
}));
test('AUD-26 previous checkpoint scope and dangling destination detection',()=>withDir(root=>{
 const p=privateFile(root,'season.json.previous');a.doesNotThrow(()=>I.assertSourceFiles(root,'previous-checkpoint'));a.throws(()=>I.assertSourceFiles(root,'latest'));
 const link=path.join(root,'dangling');fs.symlinkSync(path.join(root,'absent'),link);a.equal(I.pathEntryExists(link),true);a.equal(I.pathEntryExists(path.join(root,'absent')),false);
 a.equal(I.pathEntryExists(p),true);a.throws(()=>I.assertSourceFiles(root,'unknown'),/备份模式/);
}));
