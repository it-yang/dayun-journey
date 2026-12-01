'use strict';
const {repository}=require('../src/season-backup-v5');
const [root,cmd,...args]=process.argv.slice(2);
try{
 if(!root||!cmd)throw Error('用法: node tools/season-backup-v5.js <私有备份库> create|create-sealed|list|verify|restore|seal|verify-sealed|restore-sealed ...');
 const r=repository(root);let result;
 switch(cmd){
 case 'create':result=r.create(args[0],args[1],{mode:args[2]||'latest'});break;
 case 'create-sealed':if(args.length<4||args.length>5)throw Error('create-sealed <赛局目录> <ID> <新密文文件> <独立密钥文件> [latest|previous-checkpoint]');result=r.createSealed(args[0],args[1],args[2],args[3],{mode:args[4]||'latest'});break;
 case 'seal':result=r.seal(args[0],args[1],args[2]);break;
 case 'verify-sealed':result=r.verifySealed(args[0],args[1]);break;
 case 'restore-sealed':result=r.restoreSealed(args[0],args[1],args[2],{confirm:args[5]==='--confirm',expectedSeasonFingerprint:args[3],expectedStateHash:args[4]});break;
 case 'list':result=r.list();break;
 case 'verify':result=r.verify(args[0]);break;
 case 'restore':result=r.restore(args[0],args[1],{confirm:args[4]==='--confirm',expectedSeasonFingerprint:args[2],expectedStateHash:args[3]});break;
 default:throw Error('未知操作');
 }
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
