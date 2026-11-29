"""Actual Chromium UI acceptance; 47 synthetic members consent via API, one via browser."""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
    proc=subprocess.Popen(['node','tools/browser-p0-teaching-fixture.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':td},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(300):
            if proc.poll() is not None:raise RuntimeError('fixture startup failed')
            try:
                ready=json.loads((pathlib.Path(td)/'ready.json').read_text());break
            except (FileNotFoundError,json.JSONDecodeError):time.sleep(.05)
        else:raise RuntimeError('fixture readiness timeout')
        c=ready['credentials'];base='http://127.0.0.1:'+str(ready['port']);host=c['host']
        members=[m for t in c['teams'] for m in t['members']]
        def req(path,key,body=None,status=200):
            r=urllib.request.Request(base+path,data=json.dumps(body).encode() if body is not None else None,headers={'authorization':'Bearer '+key,'content-type':'application/json'})
            try:
                with urllib.request.urlopen(r,timeout=60) as res:code=res.status;v=json.load(res)
            except urllib.error.HTTPError as e:code=e.code;v=json.load(e)
            assert code==status,(path,code,status,v.get('error'))
            return v
        browser=pw.chromium.launch(args=['--no-sandbox','--disable-dev-shm-usage'])
        page=browser.new_page(viewport={'width':1440,'height':1000});errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
        def login(path,key,selector):
            assert page.goto(base+path).ok
            page.locator('#key').fill(key)
            page.locator(selector).click()
            if path=='/talent':expect(page.locator('#message')).to_have_text('已读取最新状态')
            elif path=='/v5-center':expect(page.locator('#app')).to_be_visible()
            else:expect(page.locator('#login')).to_be_hidden()
        def post(selector,path,msg=None):
            with page.expect_response(lambda r:r.url==base+path and r.request.method=='POST',timeout=60000) as res:
                page.locator(selector).click()
            rr=res.value
            assert rr.status==200,(selector,rr.status,rr.json().get('error'))
            if msg:expect(page.locator('#message' if path=='/api/talent' else '#msg')).to_have_text(msg)
            return rr.json()
        dims=['strategy','finance','market','operations','collaboration','reflection']
        for i,m in enumerate(members[:-1]):
            key=m['token']
            req('/api/talent',key,{'action':'consent','enabled':True,'shareWithHost':True})
            req('/api/talent',key,{'action':'assessment','phase':'pre','ratings':{k:(i+j)%5+1 for j,k in enumerate(dims)}})
            req('/api/talent',key,{'action':'groupPlanningConsent','enabled':True})
        login('/talent',host,'#login')
        expect(page.locator('#content')).to_contain_text('47/48')
        expect(page.locator('#saveBalanced')).to_have_count(0)
        last=members[-1]['token'];login('/talent',last,'#login')
        page.locator('#share').check();post('#consent','/api/talent','已读取最新状态')
        expect(page.locator('#assessment')).to_be_visible();post('#assessment','/api/talent','已读取最新状态')
        expect(page.locator('#assessment')).to_have_count(0)
        post('#groupPlanningToggle','/api/talent','已读取最新状态')
        expect(page.locator('#groupPlanningToggle')).to_have_text('撤回组队参考授权')
        login('/talent',host,'#login');expect(page.locator('#content')).to_contain_text('48/48')
        post('#saveBalanced','/api/talent','已读取最新状态')
        assert req('/api/talent',host)['savedGroupPlan']['mode']=='balanced'
        groups=[[m['id'] for m in t['members']] for t in c['teams']]
        page.locator('#freeGroups').fill('\n'.join(' '.join(g) for g in groups))
        post('#saveFree','/api/talent','已读取最新状态')
        saved=req('/api/talent',host)['savedGroupPlan'];assert saved['mode']=='free' and saved['groups']==groups
        login('/talent',last,'#login');post('#groupPlanningToggle','/api/talent','已读取最新状态')
        assert req('/api/talent',host)['savedGroupPlan'] is None
        # Real takeover plan UI, explicit independent review, then actual approval and settlement through the API.
        ceo,cfo,cmo=[m['token'] for m in c['teams'][0]['members'][:3]]
        login('/v5-center',host,'#enter');page.locator('#mode').select_option('strategic')
        post('#lock','/api/v5','已保存至统一赛局')
        login('/v5-center',ceo,'#enter')
        for id,val in [('diagnosis','开局现金与债务风险'),('strategy','现金优先'),('action','快巴经营复盘'),('metric','经营贡献'),('target','改善')]:page.locator('#'+id).fill(val)
        page.locator('#owner').select_option('CFO');page.locator('#due').select_option('1')
        post('#draft','/api/v5','已保存至统一赛局')
        expect(page.locator('#output')).to_contain_text('待评审')
        for k in [cfo,cmo]:
            login('/v5-center',k,'#enter');post('#approve','/api/v5','已保存至统一赛局')
            expect(page.locator('#output')).to_contain_text('待评审')
        login('/v5-center',ceo,'#enter');post('#submit','/api/v5','已保存至统一赛局')
        expect(page.locator('#output')).to_contain_text('已提交')
        for t in c['teams']:
            k=t['members'][0]['token'];s=req('/api/state',k)
            s=req('/api/action',k,{'action':'propose','revision':s['team']['revision'],'reason':'教学原生验收'})
            h=s['team']['proposal']['hash']
            for m in t['members'][:5]:req('/api/action',m['token'],{'action':'vote','hash':h,'approve':True})
            req('/api/action',k,{'action':'submit','hash':h})
        req('/api/action',host,{'action':'settle','rev':req('/api/state',host)['rev']})
        login('/v5-center',cfo,'#enter');page.locator('#reviewNote').fill('基于本组正式结算调整经营计划')
        post('#recordAction','/api/v5','已保存至统一赛局');expect(page.locator('#output')).to_contain_text('已记录·待独立确认')
        login('/v5-center',cmo,'#enter');page.locator('#reviewNote').fill('成本假设仍需验证')
        post('#disagreeAction','/api/v5','已保存至统一赛局');expect(page.locator('#output')).to_contain_text('复盘意见有分歧')
        b=req('/api/v5?kind=takeover',cfo);assert b['progress']['actions'][0]['review']['confirmation']['agree'] is False
        assert req('/api/v5?kind=takeover',c['teams'][1]['members'][0]['token'])['plan'] is None
        # Actual host credential stop UI and subsequent rejection/reissue via API.
        victim=c['teams'][1]['members'][1];login('/governance',host,'#enter')
        page.locator('#credential-stop').select_option('T2:'+victim['id'])
        page.locator('#credential-reason').fill('教学凭证遗失')
        post('[data-act="disableMemberCredential"]','/api/action','操作成功')
        expect(page.locator('body')).to_contain_text('已停用')
        req('/api/state',victim['token'],status=401)
        v=req('/api/action',host,{'action':'resetMemberCredential','teamId':'T2','memberId':victim['id'],'rev':req('/api/state',host)['rev']})
        assert v['token']!=victim['token'];req('/api/state',v['token']);req('/api/state',victim['token'],status=401)
        assert not errors,errors
        print(json.dumps({'status':'PASS','nativeBrowser':True,'consentingFixtureMembers':48,'nativeGroupSave':True,'nativeGroupWithdrawal':True,'actualQuarterSettled':1,'nativeTakeoverReview':True,'nativeCredentialStop':True,'reissueAPI':True,'pageErrors':len(errors)}))
        browser.close()
    finally:
        proc.terminate();proc.wait(timeout=20)
