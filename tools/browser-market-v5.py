'''Local Chromium smoke for new marketing field and own market report. Requires playwright and Chromium. No credentials persisted.''' 
import subprocess,json,urllib.request,pathlib,time
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parent.parent
js="""const config=structuredClone(require('./config/league.json'));config.regionalMarketPolicy=require('./config/customer-market-policy.example.json');config.lineMarketPolicy=require('./config/guizhou-nine-network.example.json');config.dispatchPolicy={...require('./config/dispatch-policy.example.json'),driversPerTeam:66};config.initialVehicles.electric=6;config.gates.fastbus=1;config.customerAssetPolicy=require('./config/customer-commercial-policy.example.json');const app=require('./governance-server').createGovernanceServer({config});app.server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:'+app.server.address().port,credentials:app.credentials})));"""
p=subprocess.Popen(['node','-e',js],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
 d=json.loads(p.stdout.readline());url=d['url'];c=d['credentials'];key=c['teams'][0]['members'][2]['token'];errors=[]
 def api(key,body=None):
  req=urllib.request.Request(url+('/api/action' if body is not None else '/api/state'),data=json.dumps(body).encode() if body is not None else None,headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'})
  return json.load(urllib.request.urlopen(req,timeout=15))
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=browser.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(url+'/governance');page.locator('#key').fill(key);page.locator('#enter').click();field=page.locator('[data-field="marketingExtraWan"]');field.wait_for();field.fill('20');page.locator('[data-act="edit"]').click();page.wait_for_function("document.querySelector('[data-field=marketingExtraWan]')?.value==='20'")
  for i in range(20):
   if api(key)['team']['draft'].get('marketingExtraWan')==20:break
   time.sleep(.1)
  assert api(key)['team']['draft']['marketingExtraWan']==20
  for t in c['teams']:
   ceo=t['members'][0]['token'];v=api(ceo);v=api(ceo,{'action':'propose','revision':v['team']['revision'],'reason':'browser market smoke'});h=v['team']['proposal']['hash']
   for m in t['members'][:5]:api(m['token'],{'action':'vote','hash':h,'approve':True})
   api(ceo,{'action':'submit','hash':h})
  api(c['host'],{'action':'settle','rev':api(c['host'])['rev']})
  page.goto(url);page.locator('#credential').fill(key);page.locator('#enter').click();page.locator('#nav [data-page="market"]').click();page.get_by_text('本企业客户经营投入',exact=True).wait_for();assert '追加营销（万元）' in page.locator('#content').inner_text();assert not errors,errors
  browser.close()
 print(json.dumps({'browser':'local Chromium headless','status':'pass','marketingField':'CMO browser edit 20 wan','approvedSettlement':'8 team API approvals and actual quarterly settlement','ownMarketPanel':'rendered','pageErrors':len(errors)},ensure_ascii=False))
finally:
 p.terminate();p.wait(timeout=10)
