'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const manifest=require('../integration/manifest.json');
const root=process.argv[2];if(!root){console.error('Usage: node scripts/inspect-main.cjs /path/to/main');process.exit(2)}
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const files=manifest.requiredMainFiles.map(p=>{const f=path.join(root,p);return{path:p,present:fs.existsSync(f)&&fs.statSync(f).isFile(),sha256:fs.existsSync(f)&&fs.statSync(f).isFile()?sha(f):null}});
const overlay=manifest.files.map(x=>{const f=path.join(root,x.path),staged=path.join(__dirname,'../integration/overlay',x.path);return{path:x.path,stagedValid:sha(staged)===x.sha256,state:!fs.existsSync(f)?'new':sha(f)===x.sha256?'identical':'collision-review'}});
console.log(JSON.stringify({status:files.every(x=>x.present)&&overlay.every(x=>x.stagedValid&&x.state!=='collision-review')?'MANUAL_BASELINE_AND_CALLSITE_REVIEW_REQUIRED':'BLOCKED',files,overlay,warning:'Read-only inspection; never merges or certifies baseline compatibility.'},null,2));if(files.some(x=>!x.present)||overlay.some(x=>!x.stagedValid||x.state==='collision-review'))process.exitCode=2;
