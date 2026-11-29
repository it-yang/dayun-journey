'use strict';
// Offline trusted local preview. Do not put participant credentials on the command line.
const fs=require('node:fs'),path=require('node:path'),D=require('../src/durable-store'),W=require('../src/incremental-store'),R=require('../src/minute-dispatch-v5');
const [dir,command,input]=process.argv.slice(2);
try{
 if(!dir||!['options','evaluate'].includes(command)||!process.env.DAYUN_MEMBER_TOKEN)throw Error('用法: DAYUN_MEMBER_TOKEN=<本人凭证> node tools/minute-dispatch-v5.js <已停止赛局目录> options|evaluate [排班JSON]');
 const root=path.resolve(dir),unlock=D.lock(root);
 try{const s=W.recover(path.join(root,'season.json')).state,key=process.env.DAYUN_MEMBER_TOKEN;const result=command==='options'?R.options(s,key):R.evaluate(s,key,JSON.parse(fs.readFileSync(input,'utf8')));console.log(JSON.stringify(result,null,2));}finally{unlock();}
}catch(e){console.error(e.message);process.exitCode=1;}
