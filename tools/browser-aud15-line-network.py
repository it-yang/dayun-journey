"""Native Chromium: editor export, validated new season, approved line stop/reopen and ledger conservation."""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path(__file__).resolve().parents[1]
base='http://127.0.0.1:'+os.environ.get('DAYUN_TEST_PORT','8790')
def request(endpoint,key):
    req=urllib.request.Request(base+endpoint,headers={'authorization':'Bearer '+key})
    with urllib.request.urlopen(req,timeout=10) as r:return json.load(r)
def start(directory,policy=None):
    env={**os.environ,'DAYUN_GOV_DIR':str(directory),'DAYUN_AUD15_FIXTURE':'1'}
    env.pop('DAYUN_LINE_CONFIG',None)
    if policy:env['DAYUN_LINE_CONFIG']=str(policy)
    p=subprocess.Popen(['node','tools/browser-aud15-line-fixture.js'],cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        for _ in range(200):
            if p.poll() is not None:raise RuntimeError(p.stdout.read())
            try:
                c=json.loads((directory/'credentials.json').read_text());request('/api/state',c['host']);return p,c
            except (OSError,ValueError):time.sleep(.05)
        raise RuntimeError('server readiness failed')
    except:
        p.terminate();p.wait(timeout=10);raise
def stop(p):
    p.terminate();p.wait(timeout=10)
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
    d=pathlib.Path(td);seed=d/'seed';seed.mkdir();season=d/'season';season.mkdir();policy=d/'custom.json';proc=None
    try:
        proc,c=start(seed);host=c['host'];before=request('/api/state',host);original=(seed/'season.json').read_bytes()
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or pw.chromium.executable_path,args=['--no-sandbox','--disable-dev-shm-usage'])
        page=browser.new_page(accept_downloads=True,viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        r=page.goto(base+'/line-config-editor');assert r and r.ok
        expect(page.locator('#map line')).to_have_count(9)
        page.locator('#add').click();expect(page.locator('#map line')).to_have_count(10)
        # Add a distinct corridor to the last line's segment, conserving its segment weight.
        def edit(row,col,value):
            field=page.locator('#table tr').nth(row).locator('input').nth(col);field.fill(str(value));field.press('Tab')
        edit(10,0,'AUD15-NEW');edit(10,2,'教学新增节点');edit(9,6,0.24)
        with page.expect_download() as dl:page.locator('#export').click()
        dl.value.save_as(policy)
        custom=json.loads(policy.read_text());lines=custom['pools']['short_trip_shared'];assert len(lines)==10 and lines[-1]['id']=='AUD15-NEW' and lines[-1]['destination']=='教学新增节点'
        subprocess.run(['node','tools/line-config-editor-v5.js','--validate',str(policy)],cwd=root,check=True)
        assert request('/api/state',host)['rev']==before['rev'] and (seed/'season.json').read_bytes()==original
        stop(proc);proc=None;proc,c=start(season,policy)
        gov=browser.new_page(viewport={'width':1440,'height':1000});gov.on('pageerror',lambda e:errors.append(str(e)))
        def login(key):
            r=gov.goto(base+'/governance');assert r and r.ok
            gov.locator('#key').fill(key);gov.locator('#enter').click();expect(gov.locator('#login')).to_be_hidden()
        def act(name):
            with gov.expect_response(lambda r:r.url==base+'/api/action' and r.request.method=='POST',timeout=60000) as res:gov.locator('[data-act="'+name+'"]').click()
            assert res.value.status==200,(name,res.value.status,res.value.text()[:400]);expect(gov.locator('#msg')).to_have_text('操作成功')
        def settle(weight):
            t=c['teams'][0];coo=next(m['token'] for m in t['members'] if m['role']=='COO')
            login(coo);field=gov.locator('[data-field="lineWeights"][data-key="fastbus:AUD15-NEW"]');expect(field).to_be_visible();field.fill(str(weight));act('edit')
            for team in c['teams']:
                ceo=team['members'][0]['token'];login(ceo);gov.locator('#reason').fill('AUD-15线路经营原生验收');act('propose')
                for m in team['members'][:5]:login(m['token']);act('yes')
                login(ceo);act('submit')
            login(c['host']);act('settle')
            key=t['members'][0]['token'];login(key)
            expect(gov.get_by_role('heading',name='本组线路经营分析',exact=False)).to_be_visible()
            expect(gov.get_by_role('heading',name='最近季度 · 线路外部交通竞争',exact=True)).to_be_visible()
            v=request('/api/state',key);p=v['linePortfolio'];line=next(l for l in p['lines'] if l['key']=='fastbus:AUD15-NEW')
            row=gov.locator('tr').filter(has_text='教学新增节点').filter(has_text=line['businessName']);expect(row).to_have_count(1)
            expect(row).to_contain_text('已停线' if weight==0 else '经营中')
            assert len(v['externalCompetition'])==10 and all(l['gross']==l['external']+l['served']+l['unmet'] for l in v['externalCompetition'])
            assert v['externalCompetition']==request('/api/state',c['teams'][1]['members'][0]['token'])['externalCompetition']
            assert p!=request('/api/state',c['teams'][1]['members'][0]['token'])['linePortfolio']
            assert all(l['servedUnits']<=l['capacityUnits'] for l in p['lines'])
            state=request('/api/state',key);assert state['team']['history'][-1]['row']['financialCloseAudit']['status']=='reconciled'
            return line
        closed=settle(0);assert closed['status']=='closed' and closed['vehicles']==closed['servedUnits']==closed['revenueYuan']==0
        reopened=settle(10000);assert reopened['status']=='operating' and reopened['vehicles']>0 and reopened['servedUnits']>0
        assert not errors,errors
        print(json.dumps({'status':'PASS','transport':'native Chromium loopback','seedUnchanged':True,'exportedLines':10,'fixtureFastbusGate':1,'quarters':2,'eightTeamsApproved':True,'closed':closed['status'],'reopened':reopened['status'],'marketConservation':True,'ownPortfolioIsolation':True,'financialReconciliation':True,'pageErrors':len(errors)},ensure_ascii=False))
        browser.close()
    finally:
        if proc:stop(proc)
