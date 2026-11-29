'use strict';
// Run on the trusted local administrator account. Credential files stay on disk.
const {manager}=require('../src/season-manager-v5');
const [root,command,...args]=process.argv.slice(2);
try{
 if(!root||!command)throw Error('用法: node tools/season-admin-v5.js <私有目录> <create|clone|list|inspect|compare|archive|restore|serve> ...');
 const m=manager(root);let result;
 switch(command){
 case 'create':result=m.create(args[0],{years:Number(args[1]),label:args[2]});break;
 case 'clone':result=m.clone(args[0],args[1],args[2]);break;
 case 'list':result=m.list();break;
 case 'inspect':result=m.inspect(args[0]);break;
 case 'compare':result=m.compare(args);break;
 case 'archive':result=m.archive(args[0]);break;
 case 'restore':result=m.restore(args[0]);break;
 case 'serve':{
  const port=Number(args[1]);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('端口须为1024–65535');
  const app=m.open(args[0]);app.server.on('error',e=>{console.error(e.message);process.exitCode=1;});
  for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>app.server.close());
  app.server.listen(port,'127.0.0.1',()=>console.log('赛季 '+args[0]+' http://127.0.0.1:'+port));
  break;
 }
 default:throw Error('未知命令');
 }
 if(result!==undefined)console.log(JSON.stringify(result,null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
