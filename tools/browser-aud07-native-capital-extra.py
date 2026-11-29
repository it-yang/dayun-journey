"""Native Chromium only: target-quarter resolutions, transactions, votes and settlement via real pages. Crisis setup quarters use HTTP fixtures. No bridge or mocked fetch."""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright, expect
from aud07_persisted_evidence import saved_bytes, verify_ledger, reject_native, verify_detail
root=pathlib.Path(__file__).resolve().parents[1]
kind=os.environ['DAYUN_SCENARIO']; years=8
assert kind in ('capitalIncrease','acquireAsset','debtRestructure')
assert years in (5,8,10)
with tempfile.TemporaryDirectory() as d:
    proc=subprocess.Popen(['node','tools/browser-final-fixture-430.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':d,'DAYUN_AUD07_PERSIST':'1','DAYUN_SEASON_YEARS':str(years)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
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
            def login(key):
                if page.locator('#logout').is_visible():page.locator('#logout').click()
                page.locator('#credential').fill(key);page.locator('#enter').click();page.locator('#app').wait_for(state='visible');page.locator('nav [data-page="trade"]').click()
            equity=kind in ('transferShares','acquireShares')
            typ={'capitalIncrease':'capital_increase','acquireAsset':'asset_acquisition','debtRestructure':'debt_restructure'}[kind]
            login(c['teams'][2 if equity else 0]['members'][0]['token'])
            page.locator('summary').filter(has_text='发起股东决议').click();f=page.locator('[data-tx-form="resolutionPropose"]');f.locator('[name="resolutionId"]').fill('RES-FINAL');f.locator('[name="resolutionType"]').select_option(typ);f.locator('button[type="submit"]').click();page.locator('.tx-head').get_by_text('RES-FINAL',exact=True).wait_for()
            expect(page.locator('.tx-timeline')).to_contain_text('RES-FINAL')
            expect(page.locator('.tx-timeline')).to_contain_text('capitalResolutionPropose')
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
                elif kind=='capitalIncrease':terms.update(companyId='T1',investorId='T2',amount=100,preMoneyValuation=1000)
                elif kind=='acquireAsset':terms.update(assetId='VEHICLE:T1:T1-gasoline-1',sellerId='T1',buyerId='T2',price=40,assumedLiabilities=0,sellerConsent=True,buyerConsent=True,hostApproved=True)
                elif kind=='debtRestructure':terms.update(debtId='BANK-DEBT-T1',cashRepayment=100,haircut=0,debtToEquity=0,creditorConsent=True,hostApproved=True)
                else:raise AssertionError('unknown scenario')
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
            # Wait for actual UI completion after asynchronous rerender.
            expect(page.locator('#notice')).to_have_text('已提交。请刷新核对交易状态及审批结果。',timeout=60000)
            expect(page.locator('#refresh')).to_be_enabled(timeout=60000)
            before=request('/api/state',c['host']);saved=saved_bytes(d)
            summary=page.locator('summary').filter(has_text='暂存年度末危机动作' if crisis else '暂存资本交易')
            if summary.locator('..').get_attribute('open') is None:summary.click()
            f=page.locator('[data-tx-form="crisisStage"]' if crisis else '[data-tx-form="capitalStage"]')
            if crisis:f.locator('[name="teamId"]').select_option('T1')
            f.locator('[name="crisisType"]' if crisis else '[name="capitalType"]').select_option(kind)
            for key,value in terms.items():
                field=f.locator(f'[data-structured-key="{key}"]')
                if isinstance(value,bool):field.set_checked(value)
                elif field.evaluate('e=>e.tagName')=='SELECT':field.select_option(str(value))
                else:field.fill(str(value))
            with page.expect_response(lambda r:r.url==base+'/api/action' and r.request.method=='POST',timeout=60000) as res:f.locator('button[type="submit"]').click()
            assert res.value.status>=400,res.value.text()
            expect(page.locator('#refresh')).to_be_enabled(timeout=60000)
            after=request('/api/state',c['host'])
            assert before['rev']==after['rev'] and before['transactions']['pending']==after['transactions']['pending']
            assert saved_bytes(d)==saved,'duplicate operation changed persisted state'
            payload={'action':'crisisStage' if crisis else 'capitalStage','type':kind,'input':terms}
            if crisis:payload['teamId']='T1'
            negative=reject_native(page,d,c['teams'][0]['members'][0]['token'],c['host'],payload)
            settle_native();v=request('/api/workspace',c['host']);tx=v['transactions']
            evidence=verify_ledger(d,'CAP:UI-FINAL', 'Y1Q4' if crisis else 'Y1Q1')
            evidence.update(verify_detail(d,'CAP:UI-FINAL','Y1Q4' if crisis else 'Y1Q1',kind));evidence['browserNegative']=negative
            timeline=next(x for x in tx['timeline']['rows'] if x['id']=='UI-FINAL' and x['kind']==('crisis' if crisis else 'capital'))
            assert timeline['status']=='settled' and not timeline['risks'],timeline
            close=timeline['events'][-1];assert close['action']==('crisisSettled' if crisis else 'capitalSettled') and close['actor']=='HOST' and close['at'],close
            actual=[j['id'] for j in json.loads(saved_bytes(d))['state']['transactions']['ledger']['journals'] if j['id'].startswith('CAP:UI-FINAL:') and j['periodId']==evidence['period']]
            assert close['journalIds']==actual and len(actual)==evidence['operationJournals'],(close,actual)
            member_timeline=request('/api/workspace',c['teams'][0]['members'][0]['token'])['transactions']['timeline'];assert not any(x['kind'] in ('capital','crisis') for x in member_timeline['rows'])
            evidence['timelineSettlement']={'status':timeline['status'],'journalIds':actual,'hostOnly':True,'actor':close['actor']}
            if crisis:
                a=next(a for a in tx['crisis']['T1']['audit'] if a['id']=='UI-FINAL:crisis');assert a['type']==kind and a['detail']['amount']==terms['amount'],a
                amount=terms['amount'];expected={'repay':(-amount,-amount),'rescue':(amount,0),'convert':(0,-amount),'haircut':(0,-amount)}[kind]
                assert (a['delta']['cash'],a['delta']['debt'])==expected,a
            else:assert any(x['id']=='UI-FINAL' for x in tx['capitalOperations']),tx['capitalOperations']
            if kind=='capitalIncrease':assert any(h['holderId']=='T2' and h['sharesPct']==9.09 for h in tx['capital']['capTables']['T1']['holders'])
            if kind=='acquireAsset':assert any(a['ownerId']=='T2' and a['id'].endswith('T1-gasoline-1') for a in tx['capital']['assets'].values()),'acquired vehicle not owned by buyer'
            if kind=='debtRestructure':assert tx['capital']['debts']['BANK-DEBT-T1']['principal']==900,tx['capital']['debts']['BANK-DEBT-T1']
            if kind=='liquidateCompany':
                company=tx['capital']['companies']['T1'];assert company['status']=='liquidated' and all(company[k]==0 for k in ('cash','totalAssets','totalLiabilities')),company
            for t in c['teams']:
                own=request('/api/state',t['members'][0]['token'])['team']['history'][-1]['row'];assert own['statements']['reconciliation']['ok'] and own['financialCloseAudit']['status']=='reconciled',t['teamId']
            page.locator('#refresh').click();page.locator('#refresh').wait_for(state='visible');expect(page.locator('#refresh')).to_be_enabled(timeout=60000);
            if not crisis:page.locator('section.panel').filter(has=page.get_by_role('heading',name='资本交易暂存',exact=True)).get_by_text('UI-FINAL',exact=True).wait_for()
            else:page.get_by_text('最近季度交易批次',exact=True).wait_for();assert tx['settlementHistory'][-1]['crisisOperationCount']==1
            row=page.locator('.tx-timeline tbody tr').filter(has_text=close['action']).filter(has_text='UI-FINAL')
            expect(row).to_have_count(1);expect(row).to_contain_text('settled');expect(row).to_contain_text(actual[0])
            assert not errors,errors
            browser.close();print(json.dumps({'status':'PASS','scenario':kind,'transport':'native Chromium direct HTTP','checks':['shareholder resolution/vote/close','structured transaction stage','duplicate stage rejected with byte-identical persisted state','premature settlement rejected and persisted state unchanged','eight teams browser propose/vote/submit','host browser settle','transaction result and financial reconciliation'],'fixturePreparationQuarters':3 if crisis else 0,'pageErrors':len(errors),'ledgerEvidence':evidence},ensure_ascii=False),flush=True)
    finally:proc.terminate();proc.wait(timeout=5)
