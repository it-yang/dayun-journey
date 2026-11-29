"""Real Chromium + real disposable admin and governance servers; no participant data."""
import json, os, pathlib, shutil, subprocess, tempfile, urllib.request, urllib.error
from playwright.sync_api import sync_playwright, expect

root=pathlib.Path(__file__).resolve().parent.parent
js="""const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir=process.argv[1],key=crypto.randomBytes(32).toString('hex');
const app=require('./src/season-admin-http-v5').createAdminServer({root:dir,token:key});
app.listen().then(port=>console.log(JSON.stringify({url:'http://127.0.0.1:'+port,key})));
"""
def api(url,key,body=None,expected=200):
    req=urllib.request.Request(url,data=None if body is None else json.dumps(body).encode(),headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(req,timeout=60) as r:
            assert r.status==expected,(r.status,expected)
            return json.load(r)
    except urllib.error.HTTPError as e:
        assert e.code==expected,(e.code,expected)
        return json.load(e)

with tempfile.TemporaryDirectory(prefix='dayun-innovation-browser-') as directory:
    p=subprocess.Popen(['node','-e',js,directory],cwd=root,stdout=subprocess.PIPE,text=True)
    try:
        d=json.loads(p.stdout.readline()); admin=d['url']; admin_key=d['key']; errors=[]
        with sync_playwright() as pw:
            executable=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')
            browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}))
            try:
                def newpage():
                    page=browser.new_page()
                    page.on('pageerror',lambda e:errors.append(str(e)))
                    page.on('dialog',lambda dlg:dlg.accept())
                    return page
                ap=newpage();ap.goto(admin);ap.locator('#token').fill(admin_key);ap.locator('#enter').click()
                expect(ap.locator('#workspace')).to_be_visible()
                expect(ap.locator('#innovationEnabled')).not_to_be_checked()
                ap.locator('#newId').fill('off');ap.locator('#years').select_option('5');ap.locator('#create').click()
                expect(ap.locator('#rows')).to_contain_text('off')
                ap.locator('#newId').fill('on');ap.locator('#innovationEnabled').check()
                expect(ap.locator('#innovationConfig')).to_be_visible()
                ap.locator('#ip-quarterDemand').fill('8000');ap.locator('#create').click()
                expect(ap.locator('#rows')).to_contain_text('on')
                seasons=api(admin+'/api/seasons',admin_key)['seasons']
                assert len(seasons)==2
                assert next(x for x in seasons if x['id']=='on')['parameterHash']!=next(x for x in seasons if x['id']=='off')['parameterHash']
                for sid in ['off','on']:
                    creds=json.loads((pathlib.Path(directory)/'active'/sid/'credentials.json').read_text())
                    port=api(admin+'/api/seasons',admin_key,{'action':'start','id':sid})['result']['port']
                    url='http://127.0.0.1:'+str(port)
                    key=creds['teams'][0]['members'][0]['token'];host=creds['host']
                    page=newpage();page.goto(url);page.locator('#credential').fill(key);page.locator('#enter').click()
                    expect(page.locator('#app')).to_be_visible()
                    nav=page.locator('[data-page="innovation"]')
                    if sid=='off':
                        expect(nav).to_have_count(0)
                        page.goto(url+'/innovation');page.locator('#key').fill(key);page.locator('#enter').click()
                        expect(page.locator('#policyNote')).to_have_text('本赛季未启用创新市场')
                        expect(page.locator('#proposalPanel')).not_to_be_visible()
                        page.close()
                        continue
                    expect(nav).to_be_visible();nav.click()
                    frame=page.frame_locator('#moduleFrame')
                    expect(frame.locator('#status')).to_have_text('本组创新资源已加载')
                    before=api(url+'/api/state',host)['rev']
                    frame.locator('#hypothesis').fill('独立行李寄存，不含快巴票务')
                    frame.locator('#price').fill('99');frame.locator('#capacity').fill('1000')
                    frame.locator('#calculate').click()
                    expect(frame.locator('#status')).to_contain_text('有效商业假设')
                    frame.locator('#price').fill('10');frame.locator('#assumed').fill('1000');frame.locator('#calculate').click()
                    expect(frame.locator('#preview')).to_contain_text('5500')
                    assert api(url+'/api/state',host)['rev']==before
                    frame.locator('#save').click()
                    expect(frame.locator('#status')).to_have_text('创新草稿已写入，请发起正式审批')
                    other=creds['teams'][1]['members'][0]['token']
                    hr=next(m['token'] for m in creds['teams'][0]['members'] if m['role']=='HR')
                    assert 'innovationProposal' not in api(url+'/api/state',other)['team']['draft']
                    denied=newpage();denied.goto(url+'/innovation');denied.locator('#key').fill(hr);denied.locator('#enter').click()
                    expect(denied.locator('#save')).to_be_disabled();denied.close()
                    frame.locator('#clear').click();expect(frame.locator('#status')).to_have_text('创新草稿已清除')
                    frame.locator('#hypothesis').fill('独立行李寄存，不含快巴票务')
                    frame.locator('#price').fill('10');frame.locator('#capacity').fill('1000');frame.locator('#save').click()
                    expect(frame.locator('#status')).to_have_text('创新草稿已写入，请发起正式审批')
                    api(url+'/api/action',host,{'action':'settle','rev':api(url+'/api/state',host)['rev']},expected=400)
                    for t in creds['teams']:
                        k=t['members'][0]['token'];s=api(url+'/api/state',k)
                        s=api(url+'/api/action',k,{'action':'propose','revision':s['team']['revision'],'reason':'AUD03 browser acceptance'})
                        h=s['team']['proposal']['hash']
                        for m in t['members'][:5]:
                            api(url+'/api/action',m['token'],{'action':'vote','hash':h,'approve':True})
                        api(url+'/api/action',k,{'action':'submit','hash':h})
                    api(url+'/api/action',host,{'action':'settle','rev':api(url+'/api/state',host)['rev'],'expectedPeriod':1})
                    row=api(url+'/api/state',key)['team']['history'][0]['row'];v=row['innovationPilot']
                    assert v['revenueYuan']==10000 and v['costYuan']==4500 and v['contributionYuan']==5500
                    assert row['financialCloseAudit']['status']=='reconciled'
                    assert len(row['byBusiness'])==11 and len([b for b in row['byBusiness'] if b['id']=='fastbus'])==1
                    frame.locator('#refresh').click();expect(frame.locator('#who')).to_contain_text('第 2 季度')
                    expect(frame.locator('#history tr')).to_have_count(1)
                    expect(frame.locator('#history tr')).to_contain_text('5500')
                    expect(frame.locator('#draftStatus')).to_contain_text('未写入')
                    page.close()
                assert not errors,errors
            finally:
                browser.close()
        print(json.dumps({'status':'PASS','browser':'native Chromium','backend':'real admin and governance HTTP','checks':['admin default off','admin frozen policy','disabled season','embedded login','invalid input','read-only preview','CEO save/clear/re-save','team isolation and HR read-only','approval lock and eight-team settlement','fastbus and finance reconciliation','history and next-quarter reset'],'pageErrors':len(errors)},ensure_ascii=False))
    finally:
        p.terminate()
        try:p.wait(timeout=10)
        except subprocess.TimeoutExpired:p.kill();p.wait()
