'use strict';
const {repository}=require('../src/season-backup-v5');
const [root,cmd,...args]=process.argv.slice(2);
try{
 if(!root||!cmd)throw Error('用法: node tools/season-backup-v5.js <私有备份库> create|list|verify|restore ...');
 const r=repository(root);let result;
 switch(cmd){
 case 'create':result=r.create(args[0],args[1],{mode:args[2]||'latest'});break;
 case 'list':result=r.list();break;
 case 'verify':result=r.verify(args[0]);break;
 case 'restore':result=r.restore(args[0],args[1],{confirm:args[4]==='--confirm',expectedSeasonFingerprint:args[2],expectedStateHash:args[3]});break;
 default:throw Error('未知操作');
 }
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
