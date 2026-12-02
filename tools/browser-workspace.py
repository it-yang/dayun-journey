"""Chromium with a same-origin route proxy to the real local HTTP service. No demo credentials persisted."""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as d:
    proc=subprocess.Popen(['node','governance-server.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':d},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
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
            page.locator('#credential').fill(c['teams'][0]['members'][0]['token']);page.locator('#enter').click();page.locator('#app').wait_for(state='visible');page.get_by_text('T1 企业经营驾驶舱').wait_for();page.screenshot(path=str(root/'evidence/workspace-desktop.png'),full_page=True)
            assert page.locator('nav [data-page="screen"]').count()==0
            def nav(name):page.locator(f'nav [data-page="{name}"]').click()
            nav('market');page.get_by_text('短途共享市场',exact=True).wait_for();assert page.locator('.pool').count()==8;page.screenshot(path=str(root/'evidence/workspace-market.png'),full_page=True)
            nav('business');page.locator('section.panel').filter(has=page.get_by_role('heading',name='业务准入与经营参数',exact=True)).get_by_text('便民快巴',exact=True).wait_for();page.locator('section.panel').filter(has=page.get_by_role('heading',name='本企业最近季度分业务结果',exact=True)).get_by_text('便民快巴',exact=True).wait_for()
            nav('fleet');page.get_by_text('汽油考斯特',exact=True).wait_for()
            nav('finance');page.get_by_text('最近季度三表勾稽通过').wait_for()
            nav('trade');page.get_by_text('本企业合同与合作',exact=True).wait_for()
            # Exercise the CEO-facing contract form against the real HTTP service.
            form=page.locator('[data-tx-form="contractCreate"]')
            form.locator('[name="contractId"]').fill('UI-CUSTOMER-17D')
            # Exercise all six contract schemas in the actual Chromium workbench.
            for contract_type, field in [
                ('customer_service','committedUnits'),('vehicle_lease','vehicleId'),
                ('vehicle_sale','bookValue'),('route_right_transfer','routeId'),
                ('joint_operation','partners.0.teamId'),('equity_transfer','sharesPct')
            ]:
                form.locator('[name="contractType"]').select_option(contract_type)
                assert form.locator(f'[data-term-path="{field}"]').count()==1, f'missing builder field for {contract_type}'
            form.locator('[name="contractType"]').select_option('customer_service')
            form.locator('[name="counterparty"]').select_option('EXT-CUSTOMER-001')
            form.locator('[data-term-path="customerName"]').fill('浏览器验收客户')
            form.locator('[data-term-path="committedUnits"]').fill('100')
            form.locator('[data-term-path="unitPrice"]').fill('20')
            form.locator('[data-term-path="businessId"]').fill('fastbus')
            form.locator('[data-term-path="marketPoolId"]').fill('short_trip_shared')
            builder_terms=json.loads(form.locator('[name="terms"]').input_value())
            assert builder_terms['customerName']=='浏览器验收客户'
            assert builder_terms['customerId']=='EXT-CUSTOMER-001'
            assert builder_terms['committedUnits']==100
            form.locator('button[type="submit"]').click();page.get_by_text('UI-CUSTOMER-17D',exact=True).wait_for()
            page.locator('[data-tx-action="contractOffer"][data-contract="UI-CUSTOMER-17D"]').click()
            page.get_by_text('offered',exact=True).wait_for()
            # CEO shareholder resolution: create, vote by equity weight, then host closes.
            page.locator('summary').filter(has_text='发起股东决议').click()
            resform=page.locator('[data-tx-form="resolutionPropose"]')
            resform.locator('[name="resolutionId"]').fill('UI-RES-T1-17D')
            resform.locator('[name="resolutionType"]').select_option('capital_increase')
            resform.locator('[name="purpose"]').fill('测试增资扩股')
            resform.locator('button[type="submit"]').click();page.get_by_text('UI-RES-T1-17D',exact=True).wait_for()
            page.locator('[data-tx-vote="yes"][data-resolution="UI-RES-T1-17D"]').click()
            if direct:
                nav('governance');frame=page.frame_locator('#moduleFrame');frame.get_by_text('本组经营草稿').wait_for(timeout=10000);assert frame.locator('#login').is_hidden();frame.locator('#reason').fill('统一工作台提案');frame.get_by_role('button',name='发起提案').click();frame.get_by_text('提案：统一工作台提案').wait_for();frame.get_by_role('button',name='同意',exact=True).click();frame.get_by_text('同意票 1').wait_for()
                nav('ai');frame.locator('#workspace').wait_for(state='visible');frame.locator('#ask').click();frame.locator('#result').wait_for(state='visible');assert frame.locator('#login').is_hidden()
                nav('teaching');frame.locator('#app section').first.wait_for();assert frame.locator('#login').is_hidden()
            else:
                # Embedded navigation contract only; browser transport is blocked by policy.
                for name in ['governance','ai','teaching']:
                    nav(name);assert page.locator('#moduleFrame').get_attribute('src')=='/'+name+'?embedded=1'
            # Host completes external-customer acceptance, approval, activation and stages delivery.
            page.locator('#logout').click();page.locator('#credential').fill(c['host']);page.locator('#enter').click();page.locator('#app').wait_for(state='visible');nav('trade')
            page.get_by_text('UI-CUSTOMER-17D',exact=True).wait_for()
            page.locator('[data-tx-action="capitalResolutionClose"][data-resolution="UI-RES-T1-17D"]').click()
            capdetails=page.locator('details').filter(has_text='暂存资本交易');capdetails.locator('summary').first.click()
            capform=capdetails.locator('[data-tx-form="capitalStage"]')
            for key,value in {'id':'UI-CAP-T1-17D','companyId':'T1','investorId':'T2','amount':10,'preMoneyValuation':100,'resolutionId':'UI-RES-T1-17D'}.items():
                field=capform.locator(f'[data-structured-key="{key}"]')
                if field.evaluate('e=>e.tagName')=='SELECT':field.select_option(str(value))
                else:field.fill(str(value))
            capform.locator('button[type="submit"]').click()
            page.once('dialog',lambda dialog:dialog.accept('已核验客户订单确认及邮件回执'))
            page.locator('[data-tx-action="contractExternalAccept"][data-contract="UI-CUSTOMER-17D"]').click()
            page.locator('[data-tx-action="contractApprove"][data-contract="UI-CUSTOMER-17D"]').click()
            page.locator('[data-tx-action="contractActivate"][data-contract="UI-CUSTOMER-17D"]').click()
            card=page.locator('.tx-card').filter(has_text='UI-CUSTOMER-17D');card.locator('summary').filter(has_text='加入本季度履约结算').click()
            card.locator('[data-structured-key="deliveredUnits"]').fill('100')
            card.locator('[data-tx-stage-contract="UI-CUSTOMER-17D"]').click()
            # All eight teams submit approved decisions for Q2, then the host settles.
            for t in c['teams']:
                ceo=t['members'][0]['token'];v=request('/api/state',ceo);v=request('/api/action',ceo,{'action':'propose','revision':v['team']['revision'],'reason':'17D图形化交易中心端到端验收'});h=v['team']['proposal']['hash']
                for m in t['members'][:5]:request('/api/action',m['token'],{'action':'vote','hash':h,'approve':True})
                request('/api/action',ceo,{'action':'submit','hash':h})
            request('/api/action',c['host'],{'action':'settle','rev':request('/api/state',c['host'])['rev']})
            refreshed=request('/api/state',c['host']);assert any(x['id']=='UI-CUSTOMER-17D' and x['settledPeriods']==['Y1Q2'] for x in refreshed['transactions']['contracts']);assert any(x['id']=='UI-CAP-T1-17D' for x in refreshed['transactions']['capitalOperations'])
            page.locator('#refresh').click();page.get_by_text('UI-CUSTOMER-17D',exact=True).wait_for();page.screenshot(path=str(root/'evidence/transaction-workbench-host.png'),full_page=True)
            nav('home');page.set_viewport_size({'width':390,'height':844});page.screenshot(path=str(root/'evidence/workspace-mobile.png'),full_page=True);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.locator('#logout').click();assert page.locator('#login').is_visible();assert not page.locator('#content').inner_text();page.locator('#credential').fill(c['host']);page.locator('#enter').click();page.locator('#app').wait_for(state='visible');page.set_viewport_size({'width':1440,'height':900});nav('trade');page.get_by_text('交易引擎已接入主持人统一季度结算',exact=False).first.wait_for();nav('screen');page.locator('#projection').click();assert page.locator('#sidebar').is_hidden();page.screenshot(path=str(root/'evidence/workspace-screen.png'),full_page=True);page.keyboard.press('Escape');assert page.locator('#sidebar').is_visible();assert not errors,errors
            browser.close();print('PASS: '+('direct local HTTP' if direct else 'Chromium in-memory + real HTTP bridge; embedded login transport NOT verified')+'; login, navigation, contract creation/offer, shareholder resolution, capital staging, external acceptance, contract approval/activation, contract settlement, 8-team quarter commit, mobile and host projection')
    finally:proc.terminate();proc.wait(timeout=5)
