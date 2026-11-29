"""Chromium with a same-origin route proxy to the real local HTTP service. No demo credentials persisted."""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
years=int(os.environ.get('DAYUN_BROWSER_YEARS','10'))
assert years in (5,8,10)
with tempfile.TemporaryDirectory() as d:
    proc=subprocess.Popen(['node','governance-server.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':d,'DAYUN_SEASON_YEARS':str(years)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        f=pathlib.Path(d)/'credentials.json'
        for _ in range(100):
            if f.exists(): break
            if proc.poll() is not None: raise RuntimeError(proc.stdout.read())
            time.sleep(.05)
        c=json.loads(f.read_text());base='http://127.0.0.1:8790'
        def request(path,key=None,body=None):
            headers={'content-type':'application/json'}
            if key: headers['authorization']='Bearer '+key
            req=urllib.request.Request(base+path,data=json.dumps(body).encode() if body else None,headers=headers)
            with urllib.request.urlopen(req,timeout=10) as r:return json.load(r)
        for _ in range(100):
            try:
                request('/api/state',c['host']);break
            except (urllib.error.URLError,ConnectionError):
                if proc.poll() is not None: raise RuntimeError(proc.stdout.read())
                time.sleep(.05)
        else: raise RuntimeError('local governance server did not become ready')
        # Settle one real quarter, so every chart/table has actual data.
        for t in c['teams']:
            ceo=t['members'][0]['token'];v=request('/api/state',ceo);v=request('/api/action',ceo,{'action':'propose','revision':v['team']['revision'],'reason':'浏览器测试季度方案'});h=v['team']['proposal']['hash']
            for m in t['members'][:5]:request('/api/action',m['token'],{'action':'vote','hash':h,'approve':True})
            request('/api/action',ceo,{'action':'submit','hash':h})
        request('/api/action',c['host'],{'action':'settle','rev':request('/api/state',c['host'])['rev']})
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
            page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            # Direct navigation may be forbidden in this environment. Proxy all same-origin resources, including iframe requests, via urllib.
            try:
                r=page.goto(base,timeout=3500);direct=bool(r and r.ok and page.locator('#loginForm').count())
            except Exception:direct=False
            if not direct:
                page=browser.new_page(viewport={"width":1440,"height":1000});errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
                def bridge(url,method,headers,body):
                    assert url in ['/api/workspace','/api/state','/api/action','/api/advice','/api/teaching']
                    rr=urllib.request.Request(base+url,data=body.encode() if body else None,headers=headers,method=method)
                    try: res=urllib.request.urlopen(rr,timeout=10)
                    except urllib.error.HTTPError as e:res=e
                    with res:return {'status':res.code,'body':res.read().decode()}
                page.expose_function('workspaceBridge',bridge)
                shim="<script>window.fetch=async(u,o={})=>{const r=await window.workspaceBridge(u,o.method||'GET',o.headers||{},o.body||null);return {ok:r.status>=200&&r.status<300,status:r.status,json:async()=>JSON.parse(r.body)}};</script>"
                html=(root/'public/workspace.html').read_text().replace('<link rel="stylesheet" href="/workspace.css">','<style>'+(root/'public/workspace.css').read_text()+'</style>').replace('<script src="/workspace.js"></script>',shim+'<script>'+(root/'public/workspace.js').read_text()+'</script>')
                page.set_content(html)
            page.locator('#credential').fill(c['teams'][0]['members'][0]['token']);page.locator('#enter').click();page.locator('#app').wait_for(state='visible');page.get_by_text('T1 企业经营驾驶舱').wait_for();page.screenshot(path=str(root/f'evidence/browser-capital-{years}y-desktop.png'),full_page=True)
            assert page.locator('nav [data-page="screen"]').count()==0
            def nav(name):page.locator(f'nav [data-page="{name}"]').click()
            nav('market');page.get_by_text('短途共享市场',exact=True).wait_for();assert page.locator('.pool').count()==8;page.screenshot(path=str(root/f'evidence/browser-capital-{years}y-market.png'),full_page=True)
            nav('business');assert page.get_by_text('便民快巴',exact=True).count()==2
            nav('fleet');page.get_by_text('汽油考斯特',exact=True).wait_for()
            nav('finance');page.get_by_text('最近季度三表勾稽通过').wait_for()
            nav('trade');page.get_by_text('本企业合同与合作',exact=True).wait_for()
            def login(key):
                page.locator('#logout').click();page.locator('#credential').fill(key);page.locator('#enter').click();page.locator('#app').wait_for(state='visible');nav('trade')
            scenarios=[('UI-ASSET','asset_acquisition','acquireAsset',{'assetId':'VEHICLE:T1:T1-gasoline-1','sellerId':'T1','buyerId':'T2','price':40,'assumedLiabilities':0,'sellerConsent':True,'buyerConsent':True,'hostApproved':True}),('UI-DEBT','debt_restructure','debtRestructure',{'debtId':'BANK-DEBT-T1','cashRepayment':50,'haircut':0,'debtToEquity':0,'creditorConsent':True,'hostApproved':True})]
            for ident,res_type,_,_ in scenarios:
                page.locator('summary').filter(has_text='发起股东决议').click();f=page.locator('[data-tx-form="resolutionPropose"]');f.locator('[name="resolutionId"]').fill('RES-'+ident);f.locator('[name="resolutionType"]').select_option(res_type);f.locator('button[type="submit"]').click();page.get_by_text('RES-'+ident,exact=True).wait_for();page.locator(f'[data-tx-vote="yes"][data-resolution="RES-{ident}"]').click();page.locator(f'[data-tx-vote="yes"][data-resolution="RES-{ident}"]').wait_for(state='detached')
            login(c['host'])
            for ident,_,kind,terms in scenarios:
                page.locator(f'[data-tx-action="capitalResolutionClose"][data-resolution="RES-{ident}"]').click();page.locator(f'[data-tx-action="capitalResolutionClose"][data-resolution="RES-{ident}"]').wait_for(state='detached');page.locator('summary').filter(has_text='暂存资本交易').click();f=page.locator('[data-tx-form="capitalStage"]');f.locator('[name="capitalType"]').select_option(kind);
                for key,value in {'id':ident,'resolutionId':'RES-'+ident,**terms}.items():
                    field=f.locator(f'[data-structured-key="{key}"]')
                    if isinstance(value,bool):field.set_checked(value)
                    elif field.evaluate('e=>e.tagName')=='SELECT':field.select_option(str(value))
                    else:field.fill(str(value))
                f.locator('button[type="submit"]').click();page.wait_for_timeout(300);v=request('/api/state',c['host']);assert any(x['input']['id']==ident for x in v['transactions']['pending']['capitalActions']),v['transactions']['pending']
            # All eight teams submit approved decisions for Q2, then the host settles.
            for t in c['teams']:
                ceo=t['members'][0]['token'];v=request('/api/state',ceo);v=request('/api/action',ceo,{'action':'propose','revision':v['team']['revision'],'reason':'17D图形化交易中心端到端验收'});h=v['team']['proposal']['hash']
                for m in t['members'][:5]:request('/api/action',m['token'],{'action':'vote','hash':h,'approve':True})
                request('/api/action',ceo,{'action':'submit','hash':h})
            request('/api/action',c['host'],{'action':'settle','rev':request('/api/state',c['host'])['rev']})
            refreshed=request('/api/state',c['host'])
            for ident,_,kind,_ in scenarios:
                assert any(x['id']==ident for x in refreshed['transactions']['capitalOperations']),ident
                print('PASS:',kind,'Chromium shareholder resolution, vote, host close, stage and real HTTP settlement',flush=True)
            page.locator('#refresh').click();page.get_by_text('UI-ASSET',exact=False).first.wait_for();assert not errors,errors
            page.screenshot(path=str(root/'evidence/browser-capital-430.png'),full_page=True);browser.close();print('TRANSPORT:', 'direct HTTP' if direct else 'Chromium + real HTTP bridge',flush=True)
    finally:proc.terminate();proc.wait(timeout=5)
