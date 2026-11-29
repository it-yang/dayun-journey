'use strict';
const M=require('../src/season-migration-v5');
const [cmd,...args]=process.argv.slice(2);
try{
 let result;
 switch(cmd){
 case 'preview':result=M.preview(args[0]);break;
 case 'transfer':result=M.transfer(args[0],args[1],{expectedSourceSha256:args[2],expectedStateHash:args[3],confirm:args[4]==='--confirm'});break;
 case 'verify':result=M.verifyArchive(args[0]);break;
 case 'replay':result=M.replay(args[0],Number(args[1]));break;
 default:throw Error('用法: node tools/season-migrate-v5.js preview|transfer|replay|verify ...');
 }
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
