'''Chromium in-memory HTML against genuine local HTTP API. Not native navigation/iframe test.'''
import json,pathlib,subprocess,urllib.request,urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parent.parent
js="""const app=require('./governance-server').createGovernanceServer();app.server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:'+app.server.address().port,credentials:app.credentials})));"""
p=subprocess.Popen(['node','-e',js],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
try:
    f=json.loads(p.stdout.readline());base=f['url'];c=f['credentials']
    def bridge(url,method,headers,body):
        assert url.startswith('/api/v5') or url in ['/api/state','/api/action']
        r=urllib.request.Request(base+url,data=body.encode() if body else None,headers=headers,method=method)
        try: res=urllib.request.urlopen(r,timeout=20)
        except urllib.error.HTTPError as e:res=e
        with res:return {'status':res.code,'body':res.read().decode()}
    def api(key,body=None):
        r=bridge('/api/action' if body else '/api/state','POST' if body else 'GET',{'authorization':'Bearer '+key,'content-type':'application/json'},json.dumps(body) if body else None)
        assert r['status']==200,r['body'][:500]
        return json.loads(r['body'])
    html=(root/'public/v5-center.html').read_text().replace('<link rel="stylesheet" href="/workspace.css">','<style>'+(root/'public/workspace.css').read_text()+'</style>').replace('<script src="/embedded.js"></script>','')
    shim="<script>window.fetch=async(u,o={})=>{const r=await window.v5Bridge(u,o.method||'GET',o.headers||{},o.body||null);return {ok:r.status>=200&&r.status<300,status:r.status,json:async()=>JSON.parse(r.body)}};</script>"
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage']);errors=[]
        def page_for(key):
            page=browser.new_page(viewport={'width':1440,'height':900});page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.expose_function('v5Bridge',bridge);page.set_content(shim+html);page.locator('#key').fill(key);page.locator('#enter').click();page.locator('#app').wait_for(state='visible',timeout=12000);return page
        host=page_for(c['host']);host.locator('#mode').select_option('advanced');host.locator('#lock').click();host.locator('#msg').filter(has_text='已保存').wait_for(timeout=12000);host.locator('#schedulePreview').click();host.locator('#confirm').click();host.locator('#msg').filter(has_text='已保存').wait_for(timeout=12000);host.locator('[data-view=timeline]').click();host.locator('#output table').wait_for();assert host.locator('#output table tbody tr').count()==32
        ceo=page_for(c['teams'][0]['members'][0]['token']);ceo.locator('[data-view=diagnosis]').click();ceo.locator('#output table').wait_for();assert ceo.locator('#output table tbody tr').count()==11;ceo.locator('#diagnosis').fill('检查现金与运力');ceo.locator('#strategy').fill('提高单车贡献');ceo.locator('#action').fill('验证快巴经营方案');ceo.locator('#metric').fill('贡献');ceo.locator('#target').fill('正值');ceo.locator('#draft').click();ceo.locator('#msg').filter(has_text='已保存').wait_for(timeout=12000)
        for i in [1,2]:
            reviewer=page_for(c['teams'][0]['members'][i]['token']);reviewer.locator('#approve').click();reviewer.locator('#msg').filter(has_text='已保存').wait_for(timeout=12000);reviewer.close()
        ceo.locator('#submit').click();ceo.locator('#msg').filter(has_text='已保存').wait_for(timeout=12000)
        for t in c['teams']:
            k=t['members'][0]['token'];v=api(k);v=api(k,{'action':'propose','revision':v['team']['revision'],'reason':'融合界面联调'});h=v['team']['proposal']['hash'];
            for m in t['members'][:5]:api(m['token'],{'action':'vote','hash':h,'approve':True})
            api(k,{'action':'submit','hash':h})
        api(c['host'],{'action':'settle','rev':api(c['host'])['rev']});ceo.locator('[data-view=status]').click();ceo.locator('#identity').filter(has_text='已结算 1 季度').wait_for(timeout=12000);ceo.locator('[data-view=customer]').click();ceo.locator('#output table').wait_for();assert ceo.locator('#output table tbody tr').count()==11;assert 'fastbus' in ceo.locator('#output table').inner_text();ceo.locator('[data-view=methods]').click();ceo.locator('#output').get_by_text('便民快巴单位经济性',exact=False).wait_for();assert not errors,errors
        print('PASS: Chromium in-memory + real HTTP bridge; host difficulty/schedule/timeline, CEO diagnosis/plan, two role reviews, real 8-team settlement, 11-business customer and method views; 0 page errors. Native URL navigation NOT verified.')
        browser.close()
finally:
    p.terminate();p.wait(timeout=10)
