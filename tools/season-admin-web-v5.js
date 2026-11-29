'use strict';
const {createAdminServer}=require('../src/season-admin-http-v5');
async function main(){
 const root=process.argv[2],port=Number(process.argv[3]||8788);
 if(!root||!Number.isInteger(port)||port<1024||port>65535)throw Error('用法: DAYUN_ADMIN_TOKEN=<随机64位十六进制凭证> node tools/season-admin-web-v5.js <私有目录> [端口]');
 const app=createAdminServer({root,token:process.env.DAYUN_ADMIN_TOKEN});
 await app.listen(port);console.log('多赛季管理台：http://127.0.0.1:'+port);
 let stopping=false;for(const sig of ['SIGINT','SIGTERM'])process.once(sig,async()=>{if(stopping)return;stopping=true;try{await app.close();}catch(e){console.error(e.message);process.exitCode=1;}});
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
