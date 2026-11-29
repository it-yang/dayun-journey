"""Chromium with a same-origin route proxy to the real local HTTP service. No demo credentials persisted."""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
kind=os.environ['DAYUN_SCENARIO']; years=8
assert years in (5,8,10)
with tempfile.TemporaryDirectory() as d:
    proc=subprocess.Popen(['node','tools/browser-final-fixture-430.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':d,'DAYUN_SEASON_YEARS':str(years)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        f=pathlib.Path(d)/'credentials.json'
        for _ in range(100):
            if f.exists(): break
            if proc.poll() is not None: raise RuntimeError(proc.stdout.read())
            time.sleep(.05)
        c=json.loads(f.read_text());base='http://127.0.0.1:'+os.environ.get('DAYUN_TEST_PORT','8790')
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
        crisis=kind in ('repay','rescue','convert','haircut')
        def settle():
            for t in c['teams']:
                ceo=t['members'][0]['token'];v=request('/api/state',ceo);v=request('/api/action',ceo,{'action':'propose','revision':v['team']['revision'],'reason':'RC4.3.0 浏览器验收'});h=v['team']['proposal']['hash']
                for m in t['members'][:5]:request('/api/action',m['token'],{'action':'vote','hash':h,'approve':True})
                request('/api/action',ceo,{'action':'submit','hash':h})
            request('/api/action',c['host'],{'action':'settle','rev':request('/api/state',c['host'])['rev']})
        if crisis:
            for _ in range(3):settle()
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
            def login(key):
                if page.locator('#logout').is_visible():page.locator('#logout').click()
                page.locator('#credential').fill(key);page.locator('#enter').click();page.locator('#app').wait_for(state='visible');page.locator('nav [data-page="trade"]').click()
            equity=kind in ('transferShares','acquireShares')
            typ={'transferShares':'share_transfer','acquireShares':'share_acquisition','liquidateCompany':'liquidation','rescue':'capital_increase'}.get(kind,'debt_restructure')
            login(c['teams'][2 if equity else 0]['members'][0]['token'])
            page.locator('summary').filter(has_text='发起股东决议').click();f=page.locator('[data-tx-form="resolutionPropose"]');f.locator('[name="resolutionId"]').fill('RES-FINAL');f.locator('[name="resolutionType"]').select_option(typ);f.locator('button[type="submit"]').click();page.get_by_text('RES-FINAL',exact=True).wait_for()
            if equity:login(c['teams'][0]['members'][0]['token'])
            vote=page.locator('[data-tx-vote="yes"][data-resolution="RES-FINAL"]');vote.click();vote.wait_for(state='detached')
            login(c['host']);close=page.locator('[data-tx-action="capitalResolutionClose"][data-resolution="RES-FINAL"]');close.click();close.wait_for(state='detached')
            terms={'id':'UI-FINAL','resolutionId':'RES-FINAL'}
            if crisis:
                terms.update(amount={'repay':50,'rescue':500,'convert':100,'haircut':1000}[kind])
                if kind in ('rescue','convert'):terms['preMoneyValuation']=1000 if kind=='rescue' else 5000
                page.locator('summary').filter(has_text='暂存年度末危机动作').click();f=page.locator('[data-tx-form="crisisStage"]');f.locator('[name="teamId"]').select_option('T1');f.locator('[name="crisisType"]').select_option(kind);pending='crisisActions'
            else:
                if equity:terms.update(targetCompanyId='T3',sellerId='T1',buyerId='T2',sharesPct=10,price=20,carryingValue=10,sellerConsent=True,buyerConsent=True,hostApproved=True)
                else:terms.update(companyId='T1',assetProceeds=json.loads((pathlib.Path(d)/'proceeds.json').read_text()),hostApproved=True)
                page.locator('summary').filter(has_text='暂存资本交易').click();f=page.locator('[data-tx-form="capitalStage"]');f.locator('[name="capitalType"]').select_option(kind);pending='capitalActions'
            for key,value in terms.items():
                field=f.locator(f'[data-structured-key="{key}"]')
                if not field.count():raise AssertionError('missing structured field '+key)
                if isinstance(value,bool):field.set_checked(value)
                elif field.evaluate('e=>e.tagName')=='SELECT':field.select_option(str(value))
                else:field.fill(str(value))
            f.locator('button[type="submit"]').click()
            for _ in range(40):
                v=request('/api/state',c['host'])
                if any(x['input']['id']=='UI-FINAL' for x in v['transactions']['pending'][pending]):break
                page.wait_for_timeout(100)
            else:raise AssertionError(page.locator('body').inner_text()[-3000:])
            settle();v=request('/api/workspace',c['host']);tx=v['transactions']
            if crisis:
                a=next(a for a in tx['crisis']['T1']['audit'] if a['id']=='UI-FINAL:crisis');assert a['type']==kind and a['detail']['amount']==terms['amount'],a
                amount=terms['amount'];expected={'repay':(-amount,-amount),'rescue':(amount,0),'convert':(0,-amount),'haircut':(0,-amount)}[kind]
                assert (a['delta']['cash'],a['delta']['debt'])==expected,a
            else:assert any(x['id']=='UI-FINAL' for x in tx['capitalOperations']),tx['capitalOperations']
            if equity:assert any(h['holderId']=='T2' and h['sharesPct']==10 for h in tx['capital']['capTables']['T3']['holders'])
            if kind=='liquidateCompany':
                company=tx['capital']['companies']['T1'];assert company['status']=='liquidated' and all(company[k]==0 for k in ('cash','totalAssets','totalLiabilities')),company
            for t in c['teams']:
                own=request('/api/state',t['members'][0]['token'])['team']['history'][-1]['row'];assert own['statements']['reconciliation']['ok'] and own['financialCloseAudit']['status']=='reconciled',t['teamId']
            page.locator('#refresh').click();page.locator('#refresh').wait_for(state='visible');page.wait_for_function("!document.getElementById('refresh').disabled");
            if not crisis:page.get_by_text('UI-FINAL',exact=True).wait_for()
            else:page.get_by_text('最近季度交易批次',exact=True).wait_for();assert tx['settlementHistory'][-1]['crisisOperationCount']==1
            assert not errors,errors
            page.screenshot(path=str(root/f'evidence/browser-final-{kind}.png'),full_page=True);browser.close();print('PASS',kind,'Chromium resolution/vote/stage and HTTP settlement; eight team reconciliation; transport:', 'direct' if direct else 'bridge',flush=True)
    finally:proc.terminate();proc.wait(timeout=5)
