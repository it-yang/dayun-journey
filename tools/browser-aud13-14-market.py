"""Native Chromium acceptance of cohort/line/external market and host-only audit."""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
    proc=subprocess.Popen(['node','tools/browser-aud13-14-fixture.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':td},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(300):
            if proc.poll() is not None:raise RuntimeError('fixture startup failed')
            try:
                ready=json.loads((pathlib.Path(td)/'ready.json').read_text());break
            except (FileNotFoundError,json.JSONDecodeError):time.sleep(.05)
        else:raise RuntimeError('fixture readiness timeout')
        c=ready['credentials'];base='http://127.0.0.1:'+str(ready['port']);host=c['host'];members=c['teams'][0]['members'];ceo=members[0]['token'];cmo=next(m['token'] for m in members if m['role']=='CMO');other=c['teams'][1]['members'][0]['token']
        def req(path,key,body=None,status=200):
            q=urllib.request.Request(base+path,data=json.dumps(body).encode() if body is not None else None,headers={'authorization':'Bearer '+key,'content-type':'application/json'})
            try:
                with urllib.request.urlopen(q,timeout=60) as r:code=r.status;v=json.load(r)
            except urllib.error.HTTPError as e:code=e.code;v=json.load(e)
            assert code==status,(path,code,status,v.get('error'))
            return v
        executable=os.environ.get('CHROMIUM_PATH')
        browser=pw.chromium.launch(executable_path=executable,args=['--no-sandbox','--disable-dev-shm-usage'])
        page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        def login(path,key):
            assert page.goto(base+path).ok
            page.locator('#credential' if path=='/' else '#key').fill(key);page.locator('#enter').click();expect(page.locator('#login')).to_be_hidden()
        def market(key):
            login('/',key);page.locator('#nav [data-page="market"]').click()
        market(host);expect(page.get_by_role('heading',name='主持人 · 市场业务结算核验',exact=True)).to_be_visible();assert req('/api/workspace',host)['marketReleaseReview']['status']=='not_settled'
        login('/governance',cmo);field=page.locator('[data-field="linePrices"][data-key="fastbus:TEACH-LOCAL-35"]');expect(field).to_be_visible();field.fill('20')
        with page.expect_response(lambda r:r.url==base+'/api/action' and r.request.method=='POST',timeout=60000) as res:page.locator('[data-act="edit"]').click()
        assert res.value.status==200,res.value.json().get('error')
        assert req('/api/state',cmo)['team']['draft']['linePrices']['fastbus:TEACH-LOCAL-35']==20
        assert req('/api/state',other)['team']['draft'].get('linePrices',{}).get('fastbus:TEACH-LOCAL-35')!=20
        for t in c['teams']:
            k=t['members'][0]['token'];v=req('/api/state',k);v=req('/api/action',k,{'action':'propose','revision':v['team']['revision'],'reason':'市场客群原生验收'});h=v['team']['proposal']['hash']
            for m in t['members'][:5]:req('/api/action',m['token'],{'action':'vote','hash':h,'approve':True})
            req('/api/action',k,{'action':'submit','hash':h})
        req('/api/action',host,{'action':'settle','rev':req('/api/state',host)['rev']})
        market(host)
        expect(page.get_by_role('heading',name='主持人 · 市场业务结算核验',exact=True)).to_be_visible()
        expect(page.get_by_role('heading',name='细分客群市场实绩',exact=True)).to_be_visible()
        expect(page.get_by_role('heading',name='线路市场实绩',exact=True)).to_be_visible()
        h=req('/api/workspace',host);audit=h['marketReleaseReview'];assert audit['status']=='verified' and not audit['issues'] and len(audit['pools'])==8 and len(audit['businesses'])==11
        assert all(p['status']=='verified' for p in audit['pools']);assert next(b for b in audit['businesses'] if b['id']=='fastbus')['revenuePolicy']=='ticket_gross'
        p=next(p['latest'] for p in h['pools'] if p['id']=='short_trip_shared');assert len(p['lines'])==10 and p['external']>0
        for line in p['lines']:
            assert line['gross']==line['served']+line['external']+line['unmet']
            assert sum(x['external'] for x in line['cohortAvailable'])==line['external']
            assert sum(x['served'] for x in line['customerResults'])==line['served']
        assert p['gross']==p['served']+p['external']+p['unmet']
        market(ceo);expect(page.get_by_role('heading',name='主持人 · 市场业务结算核验',exact=True)).to_have_count(0)
        expect(page.get_by_role('heading',name='细分客群市场实绩',exact=True)).to_be_visible()
        expect(page.get_by_role('heading',name='本企业分业务服务声誉',exact=True)).to_be_visible()
        expect(page.get_by_role('heading',name='本企业单线经营收益',exact=True)).to_be_visible()
        own=req('/api/workspace',ceo);assert 'marketReleaseReview' not in own and 'marketReleaseReview' not in req('/api/workspace',other)
        assert len(own['own']['latest']['managementMetrics']['customerAssets'])==11
        login('/governance',ceo);expect(page.get_by_role('heading',name='最近季度 · 线路外部交通竞争',exact=True)).to_be_visible()
        s=req('/api/state',ceo);assert s['externalCompetition']==req('/api/state',other)['externalCompetition'] and len(s['externalCompetition'])==10
        assert all('offers' not in l and 'competition' not in l and l['gross']==l['served']+l['external']+l['unmet'] for l in s['externalCompetition'])
        assert s['team']['history'][-1]['row']['financialCloseAudit']['status']=='reconciled'
        assert not errors,errors
        print(json.dumps({'status':'PASS','nativeBrowser':True,'teamsApproved':8,'settledQuarters':1,'pools':8,'businesses':11,'lines':10,'hostAuditVerified':True,'cohortConservation':True,'externalCompetitionVisible':True,'fastbusPriceEdited':True,'fastbusTicketPolicy':True,'teamIsolation':True,'financialReconciliation':True,'pageErrors':0},ensure_ascii=False))
        browser.close()
    finally:
        if proc.poll() is None:proc.terminate();proc.wait(timeout=10)
