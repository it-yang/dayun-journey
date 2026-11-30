"""Native Chromium contract acceptance. Only read-only API evidence; initial equity fixture is synthetic."""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright, expect
from aud07_persisted_evidence import saved_bytes, verify_ledger, reject_native, verify_detail
root=pathlib.Path(__file__).resolve().parents[1]
kind=os.environ['DAYUN_SCENARIO']; years=8
assert kind in ('customer_service','vehicle_lease','vehicle_sale','route_right_transfer','joint_operation','equity_transfer')
with tempfile.TemporaryDirectory() as d:
    proc=subprocess.Popen(['node','tools/browser-aud07-contract-fixture.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':d,'DAYUN_AUD07_PERSIST':'1','DAYUN_SEASON_YEARS':str(years)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        f=pathlib.Path(d)/'credentials.json'
        for _ in range(200):
            if proc.poll() is not None: raise RuntimeError('fixture process exited before credentials were ready')
            try:
                c=json.loads(f.read_text())
                if isinstance(c,dict) and isinstance(c.get('host'),str) and len(c['host'])==48 and len(c.get('teams',[]))==8:break
            except (FileNotFoundError,json.JSONDecodeError):
                pass
            time.sleep(.05)
        else: raise RuntimeError('complete fixture credentials were not ready')
        base='http://127.0.0.1:'+os.environ.get('DAYUN_TEST_PORT','8790')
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
            browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or p.chromium.executable_path,args=['--no-sandbox','--disable-dev-shm-usage'])
            page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            r=page.goto(base,timeout=30000)
            assert r and r.ok and page.locator('#loginForm').count(), 'native HTTP navigation required'
            governance=browser.new_page()
            governance.on('pageerror',lambda e:errors.append(str(e)))
            def gov_login(key):
                r=governance.goto(base+'/governance')
                assert r and r.ok
                governance.locator('#key').fill(key)
                governance.locator('#enter').click()
                expect(governance.locator('#login')).to_be_hidden()
            def action(name,expected=200):
                with governance.expect_response(lambda r:r.url==base+'/api/action' and r.request.method=='POST',timeout=60000) as res:
                    governance.locator('[data-act="'+name+'"]').click()
                rr=res.value
                assert rr.status==expected,(name,rr.status,rr.text()[:500])
                if expected==200:
                    expect(governance.locator('#msg')).to_have_text('操作成功')
                else:
                    expect(governance.locator('#msg')).to_be_visible()
                return rr.json()
            def settle_native():
                gov_login(c['host'])
                before=request('/api/state',c['host'])['rev'];saved=saved_bytes(d)
                action('settle',400)
                assert request('/api/state',c['host'])['rev']==before
                assert saved_bytes(d)==saved,'premature settle changed persisted state'
                for team in c['teams']:
                    ceo=team['members'][0]['token']
                    gov_login(ceo)
                    governance.locator('#reason').fill('AUD-07 原生浏览器审批验收')
                    action('propose')
                    for member in team['members'][:5]:
                        gov_login(member['token']);action('yes')
                    gov_login(ceo);action('submit')
                gov_login(c['host']);action('settle')
            def login(key, pause_refresh=False):
                if page.locator('#logout').is_visible():page.locator('#logout').click()
                page.locator('#credential').fill(key);page.locator('#enter').click();page.locator('#app').wait_for(state='visible')
                held=[]
                def hold(route):
                    held.append(route)
                if pause_refresh:
                    page.route('**/api/workspace',hold,times=1)
                page.locator('nav [data-page="trade"]').click()
                if pause_refresh:
                    content=page.locator('#content')
                    expect(content).to_have_attribute('aria-busy','true')
                    assert content.evaluate('(el) => el.inert')
                    field=content.locator('[name="contractId"]')
                    field.evaluate('(el) => el.focus()')
                    assert not field.evaluate('(el) => el === document.activeElement')
                    assert len(held)==1
                    held[0].continue_()
                expect(page.locator('#refresh')).to_be_enabled(timeout=60000)
                expect(page.locator('#content')).not_to_have_attribute('aria-busy','true')
            t1=c['teams'][0]['members'][0]['token'];t2=c['teams'][1]['members'][0]['token'];host=c['host'];id='UI-CONTRACT'
            def click(selector,expected=200,scope=page):
                expect(page.locator('#refresh')).to_be_enabled(timeout=60000)
                if selector=='button[type="submit"]':
                    invalid=scope.evaluate("(f)=>Array.from(f.querySelectorAll(':invalid')).map(e=>({name:e.name,term:e.dataset.termPath,message:e.validationMessage}))")
                    assert not invalid,('invalid native form',kind,invalid)
                try:
                    with page.expect_response(lambda r:r.url==base+'/api/action' and r.request.method=='POST',timeout=60000) as res:
                        scope.locator(selector).click()
                except Exception as exc:
                    raise AssertionError((kind,selector,'no POST response',page.locator('#message').text_content() if page.locator('#message').count() else 'no message',errors)) from exc
                rr=res.value;assert rr.status==expected,(kind,selector,rr.status,rr.text()[:500])
                expect(page.locator('#refresh')).to_be_enabled(timeout=60000)
                return rr.json()
            if kind=='route_right_transfer':
                login(host);page.locator('summary').filter(has_text='登记线路经营权').click()
                f=page.locator('[data-tx-form="routeRegister"]')
                f.locator('[name="routeId"]').fill('ROUTE-AUD07');f.locator('[name="ownerTeamId"]').select_option('T1');f.locator('[name="bookValue"]').fill('0')
                click('button[type="submit"]',scope=f)
                assert request('/api/workspace',host)['transactions']['routeRights']['ROUTE-AUD07']=='T1'
            login(t1, pause_refresh=kind=='route_right_transfer');f=page.locator('[data-tx-form="contractCreate"]')
            f.locator('[name="contractId"]').fill(id);f.locator('[name="contractType"]').select_option(kind)
            f.locator('[name="counterparty"]').select_option('EXT-CUSTOMER-001' if kind=='customer_service' else 'T2')
            f.locator('[name="startPeriod"]').fill('Y1Q1');f.locator('[name="endPeriod"]').fill('Y1Q4')
            fields={
              'customer_service':{'customerName':'AUD07 external teaching customer','businessId':'enterprise_commute','marketPoolId':'enterprise_mobility','committedUnits':100,'unitPrice':1000},
              'vehicle_lease':{'vehicleId':'T1-gasoline-1','rentPerPeriod':10,'deposit':5},
              'vehicle_sale':{'vehicleId':'T1-gasoline-1','price':40,'bookValue':30},
              'route_right_transfer':{'routeId':'ROUTE-AUD07','price':10,'bookValue':0},
              'joint_operation':{'businessId':'provincial_route','marketPoolId':'provincial_network'},
              'equity_transfer':{'targetCompanyId':'T3','sharesPct':10,'price':20,'carryingValue':10}
            }[kind]
            for key,value in fields.items():f.locator('[data-term-path="'+key+'"]').fill(str(value))
            expect(f.locator('[name="contractId"]')).to_have_value(id)
            click('button[type="submit"]',scope=f)
            expect(page.locator('.tx-head').get_by_text(id,exact=True)).to_be_visible()
            expect(page.locator('.tx-timeline')).to_contain_text(id)
            expect(page.locator('.tx-timeline')).to_contain_text('contractCreate')
            click('[data-tx-action="contractOffer"][data-contract="'+id+'"]')
            login(c['teams'][3]['members'][0]['token']);expect(page.get_by_text(id,exact=True)).to_have_count(0)
            expect(page.locator('.tx-timeline').get_by_text(id,exact=True)).to_have_count(0)
            if kind!='customer_service':
                login(t2);click('[data-tx-action="contractAccept"][data-contract="'+id+'"]')
            login(host)
            if kind=='customer_service':
                page.once('dialog',lambda dlg:dlg.accept('AUD07 teaching customer confirmation'))
                click('[data-tx-action="contractExternalAccept"][data-contract="'+id+'"]')
            click('[data-tx-action="contractApprove"][data-contract="'+id+'"]')
            click('[data-tx-action="contractActivate"][data-contract="'+id+'"]')
            def stage():
                card=page.locator('.tx-card').filter(has_text=id)
                details=card.locator('summary').filter(has_text='加入本季度履约结算');details.click()
                if kind=='customer_service':card.locator('[data-structured-key="deliveredUnits"]').fill('90')
                if kind=='joint_operation':
                    values=json.loads((pathlib.Path(d)/'joint.json').read_text())
                    for key,value in {'sourceSettlementId':'Y1Q1:T1:provincial_route','recognizedByTeamId':'T1','costRecognizedByTeamId':'T1',**values}.items():card.locator('[data-structured-key="'+key+'"]').fill(str(value))
                    card.locator('[data-structured-key="revenueAlreadyRecognized"]').check()
                return '[data-tx-stage-contract="'+id+'"]'
            click(stage())
            before=request('/api/state',host);saved=saved_bytes(d)
            assert len(before['transactions']['pending']['contractSettlements'])==1
            # Duplicate stage through the actual UI, must not change revision or pending list.
            selector=stage()
            with page.expect_response(lambda r:r.url==base+'/api/action' and r.request.method=='POST') as res:page.locator(selector).click()
            assert res.value.status>=400,res.value.text()
            expect(page.locator('#refresh')).to_be_enabled()
            after=request('/api/state',host)
            assert before['rev']==after['rev'] and before['transactions']['pending']==after['transactions']['pending']
            assert saved_bytes(d)==saved,'duplicate contract stage changed persisted state'
            negative=reject_native(page,d,t1,host,{'action':'contractStageSettlement','contractId':id,'input':{}})
            settle_native()
            evidence=verify_ledger(d,id+':','Y1Q1')
            evidence.update(verify_detail(d,id+':','Y1Q1',kind));evidence['browserNegative']=negative
            tx=request('/api/workspace',host)['transactions']
            contract=next(x for x in tx['contracts'] if x['id']==id)
            assert contract['settledPeriods']==['Y1Q1'],contract
            assert tx['settlementHistory'][-1].get('contractCount')==1 or len(tx['settlementHistory'][-1].get('results',[]))==1,tx['settlementHistory'][-1]
            if kind=='route_right_transfer':assert tx['routeRights']['ROUTE-AUD07']=='T2'
            if kind=='vehicle_sale':assert any(a['ownerId']=='T2' and a['id'].endswith('T1-gasoline-1') for a in tx['capital']['assets'].values())
            if kind=='equity_transfer':assert any(h['holderId']=='T2' and h['sharesPct']==10 for h in tx['capital']['capTables']['T3']['holders'])
            for t in c['teams']:
                own=request('/api/state',t['members'][0]['token'])['team']['history'][-1]['row']
                assert own['statements']['reconciliation']['ok'] and own['financialCloseAudit']['status']=='reconciled',t['teamId']
            page.locator('#refresh').click();expect(page.locator('#refresh')).to_be_enabled(timeout=60000)
            expect(page.locator('.tx-card').filter(has_text=id)).to_contain_text('Y1Q1')
            expect(page.locator('.tx-timeline')).to_contain_text('contractSettled')
            expect(page.locator('.tx-timeline')).to_contain_text(id+':Y1Q1:')
            assert not errors,errors
            browser.close();print(json.dumps({'status':'PASS','scenario':kind,'transport':'native Chromium direct HTTP','checks':['structured contract create/offer','unrelated company isolation','counterparty acceptance and host approval/activation','stage settlement','duplicate stage rejection unchanged revision/pending','eight-team browser approvals','host browser settle','contract period and eight-team reconciliation'],'refreshRaceChecked':kind=='route_right_transfer','pageErrors':len(errors),'ledgerEvidence':evidence},ensure_ascii=False))
    finally:proc.terminate();proc.wait(timeout=5)
