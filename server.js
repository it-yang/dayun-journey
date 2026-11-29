'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const C=require('./src/capital');
const F=require('./src/finance');
const B=require('./src/business-economics');
const demo=JSON.parse(fs.readFileSync(path.join(__dirname,'evidence','demo-run.json'),'utf8'));
const MIME={'.html':'text/html; charset=utf-8','.json':'application/json; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
function send(res,status,body,type='application/json; charset=utf-8'){res.writeHead(status,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:"});res.end(type.startsWith('application/json')?JSON.stringify(body):body);}
function readBody(req,max=32768){return new Promise((resolve,reject)=>{let data='';req.on('data',chunk=>{data+=chunk;if(data.length>max){reject(new Error('请求体过大'));req.destroy();}});req.on('end',()=>{try{resolve(JSON.parse(data||'{}'));}catch{reject(new Error('JSON格式错误'));}});req.on('error',reject);});}
function createServer(){return http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(req.method==='GET'&&url.pathname==='/api/health')return send(res,200,{ok:true,version:'4.2.0-12',mode:'read-only-demo'});
  if(req.method==='GET'&&url.pathname==='/api/league-demo')return send(res,200,JSON.parse(fs.readFileSync(path.join(__dirname,'evidence','league-summary.json'),'utf8')));
  if(req.method==='GET'&&url.pathname==='/league')return send(res,200,fs.readFileSync(path.join(__dirname,'public','league.html'),'utf8'),'text/html; charset=utf-8');
  if(req.method==='GET'&&url.pathname==='/api/demo')return send(res,200,demo);
  if(req.method==='GET'&&url.pathname==='/api/finance-demo'){const financeDemo=JSON.parse(fs.readFileSync(path.join(__dirname,'evidence','finance-demo.json'),'utf8'));return send(res,200,financeDemo);}
  if(req.method==='GET'&&url.pathname==='/api/business-catalog'){const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'config','business-catalog.json'),'utf8'));return send(res,200,catalog);}
  if(req.method==='GET'&&url.pathname==='/api/business-config-audit'){const scenario=JSON.parse(fs.readFileSync(path.join(__dirname,'config','fastbus-teaching-scenario.json'),'utf8'));return send(res,200,B.auditConfig(scenario,{mode:'pilot',stage:2,orgCapability:50}));}
  if(req.method==='GET'&&url.pathname==='/api/fastbus-demo'){const sample=JSON.parse(fs.readFileSync(path.join(__dirname,'evidence','business-demo.json'),'utf8'));return send(res,200,sample);}
  if(req.method==='GET'&&url.pathname==='/api/full-business-demo'){const sample=JSON.parse(fs.readFileSync(path.join(__dirname,'evidence','full-business-demo.json'),'utf8'));return send(res,200,sample);}
  if(req.method==='POST'&&url.pathname==='/api/valuation'){const body=await readBody(req);return send(res,200,C.valueCompany(body));}
  if(req.method==='POST'&&url.pathname==='/api/debt-schedule'){const body=await readBody(req);return send(res,200,C.generateDebtSchedule(body));}
  if(req.method==='POST'&&url.pathname==='/api/three-statements'){const body=await readBody(req,65536);return send(res,200,F.buildThreeStatements(body));}
  if(req.method==='POST'&&url.pathname==='/api/working-capital'){const body=await readBody(req);return send(res,200,F.workingCapitalMetrics(body));}
  if(req.method==='POST'&&url.pathname==='/api/ppa'){const body=await readBody(req);return send(res,200,F.purchasePriceAllocation(body));}
  if(req.method==='POST'&&url.pathname==='/api/consolidation'){const body=await readBody(req,65536);return send(res,200,F.consolidateStatements(body));}
  if(req.method==='POST'&&url.pathname==='/api/validate-business-config'){const body=await readBody(req,65536);return send(res,200,B.auditConfig(body.snapshot,body.options||{}));}
  if(req.method==='POST'&&url.pathname==='/api/portfolio-half-year'){const body=await readBody(req,65536);return send(res,200,B.calculatePortfolioHalfYear(body));}
  if(req.method==='POST'&&url.pathname==='/api/fastbus-stress'){const body=await readBody(req,65536);return send(res,200,B.stressTestFastbus(body));}
  if(req.method==='POST'&&url.pathname==='/api/investment-returns'){const body=await readBody(req);return send(res,200,B.calculateInvestmentReturns(body));}
  if(req.method==='POST'&&url.pathname==='/api/fleet-assignments'){const body=await readBody(req);return send(res,200,B.validateFleetAssignments(body.assignments));}
  if(req.method==='POST'&&url.pathname==='/api/fleet-cost-allocation'){const body=await readBody(req);return send(res,200,B.allocateSharedFleetCosts(body));}
  if(req.method==='GET'&&url.pathname==='/finance'){const html=fs.readFileSync(path.join(__dirname,'public','finance.html'),'utf8');return send(res,200,html,'text/html; charset=utf-8');}
  if(req.method==='GET'&&url.pathname==='/business'){const html=fs.readFileSync(path.join(__dirname,'public','business.html'),'utf8');return send(res,200,html,'text/html; charset=utf-8');}
  if(req.method==='GET'&&(url.pathname==='/'||url.pathname==='/index.html')){const html=fs.readFileSync(path.join(__dirname,'public','index.html'),'utf8');return send(res,200,html,'text/html; charset=utf-8');}
  return send(res,404,{error:'Not found'});
}catch(e){return send(res,400,{error:e.message,code:e.code||'BAD_REQUEST'});}});}
if(require.main===module){const server=createServer();server.listen(8789,'127.0.0.1',()=>process.stdout.write('RC4.2.0-12 local demo: http://127.0.0.1:8789/league\n'));}
module.exports={createServer};
