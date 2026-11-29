"""Native browser acceptance for multi-season administrator and learner consent boundaries."""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error,secrets,socket
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
token=secrets.token_hex(32);base=f'http://127.0.0.1:{port}'
with tempfile.TemporaryDirectory() as td,sync_playwright() as pw:
    directory=pathlib.Path(td);proc=subprocess.Popen(['node','tools/season-admin-web-v5.js',str(directory),str(port)],cwd=root,env={**os.environ,'DAYUN_ADMIN_TOKEN':token},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(200):
            if proc.poll() is not None:raise RuntimeError('admin fixture exited before readiness')
            try:
                with urllib.request.urlopen(base,timeout=1) as r:
                    if r.status==200:break
            except OSError:time.sleep(.05)
        else:raise RuntimeError('admin readiness timeout')
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or pw.chromium.executable_path,args=['--no-sandbox','--disable-dev-shm-usage'])
        page=browser.new_page(viewport={'width':1440,'height':1000});errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept('copy' if d.type=='prompt' else None))
        assert page.goto(base).ok
        page.locator('#token').fill(token);page.locator('#enter').click();expect(page.locator('#workspace')).to_be_visible()
        def admin_action(click,expected=200,selected=None):
            with page.expect_response(lambda r:r.url==base+'/api/seasons' and r.request.method=='POST',timeout=30000) as res:click()
            response=res.value.json()
            if selected is not None:
                sent=res.value.request.post_data_json
                assert sorted(sent.get('ids',[]))==sorted(selected),('comparison selection mismatch',sent.get('ids',[]),selected)
            assert res.value.status==expected,(res.value.status,expected,response.get('error','no error detail'))
            if expected==200:expect(page.locator('#message')).to_have_text('操作成功')
            return response
        def row(id):return page.locator('#rows tr').filter(has=page.locator('input[value="'+id+'"]'))
        def create(id,years):
            page.locator('#newId').fill(id);page.locator('#newLabel').fill('教学 '+id);page.locator('#years').select_option(str(years))
            return admin_action(lambda:page.locator('#create').click())['result']
        one=create('one',5)
        copied=admin_action(lambda:row('one').get_by_role('button',name='复制模板').click())['result']
        assert copied['parameterHash']==one['parameterHash'] and copied['period']==0 and copied['templateOf']=='one'
        page.locator('#openingScenario').select_option('mixed-problem-v1')
        expect(page.locator('#openingNotice')).to_be_visible()
        different=create('different',8)
        assert different['openingScenario']=='mixed-problem-v1'
        expect(row('different')).to_contain_text('问题企业接管')
        page.locator('#openingScenario').select_option('standard')
        assert one['openingScenario']=='standard' and copied['openingScenario']=='standard'
        expect(page.locator('#compare')).to_be_disabled()
        row('one').locator('input').check();expect(page.locator('#compare')).to_be_disabled()
        row('different').locator('input').check();expect(page.locator('#compareSelection')).to_contain_text('已选 2 个赛季');expect(page.locator('#compare')).to_be_enabled()
        unequal=admin_action(lambda:page.locator('#compare').click(),selected=['one','different'])['result'];assert not unequal['comparable']
        expect(page.locator('#comparisonStatus')).to_contain_text('不可直接排名')
        expect(page.locator('#compare')).to_be_disabled()
        row('one').locator('input').check();row('copy').locator('input').check();expect(page.locator('#compareSelection')).to_contain_text('已选 2 个赛季');expect(page.locator('#compare')).to_be_enabled()
        equal=admin_action(lambda:page.locator('#compare').click(),selected=['one','copy'])['result'];assert equal['comparable']
        expect(page.locator('#comparisonStatus')).to_contain_text('同周期、同进度、同参数')
        assert all(s['totals']['fastbusRevenueWan']==0 for s in equal['seasons'])
        keys={id:json.loads((directory/'active'/id/'credentials.json').read_text()) for id in ['one','copy']}
        assert keys['one']['host']!=keys['copy']['host']
        ports={id:admin_action(lambda id=id:row(id).get_by_role('button',name='启动').click())['result']['port'] for id in ['one','copy']}
        assert ports['one']!=ports['copy']
        learner=browser.new_page();learner.on('pageerror',lambda e:errors.append(str(e)))
        def talent(id,key):
            assert learner.goto(f"http://127.0.0.1:{ports[id]}/talent").ok
            learner.locator('#key').fill(key)
            with learner.expect_response(lambda r:'/api/talent' in r.url) as res:learner.locator('#login').click()
            return res.value.status
        member={id:keys[id]['teams'][0]['members'][0]['token'] for id in keys}
        assert talent('one',member['copy'])==401
        for id in ['one','copy']:
            assert talent(id,member[id])==200
            expect(learner.locator('#crossSeason')).to_be_visible();learner.locator('#crossSeason').check()
            with learner.expect_response(lambda r:'/api/talent' in r.url and r.request.method=='POST') as res:learner.locator('#consent').click()
            assert res.value.status==200
            expect(learner.locator('#assessment')).to_be_visible()
            with learner.expect_response(lambda r:'/api/talent' in r.url and r.request.method=='POST') as res:learner.locator('#assessment').click()
            assert res.value.status==200
            expect(learner.locator('#roleSuggestions')).to_be_visible()
            expect(learner.locator('#roleSuggestions')).to_contain_text('仅本人自评学习建议')
            assert talent(id,keys[id]['teams'][0]['members'][1]['token'])==200
            expect(learner.locator('#roleSuggestions')).to_have_count(0)
        for id in ['one','copy']:admin_action(lambda id=id:row(id).get_by_role('button',name='停止').click())
        # Archive and restore preserve the learner's consent and assessment, without linking identities.
        admin_action(lambda:row('one').get_by_role('button',name='归档').click());expect(row('one')).to_contain_text('已归档')
        page.locator('#logout').click();expect(page.locator('#workspace')).to_be_hidden()
        expect(page.locator('#comparisonStatus')).to_be_hidden()
        def personal(a,b,status=200):
            page.locator('#personalIdA').fill('one');page.locator('#personalIdB').fill('copy')
            page.locator('#personalKeyA').fill(a);page.locator('#personalKeyB').fill(b)
            with page.expect_response(lambda r:r.url==base+'/api/personal-compare') as res:page.locator('#personalCompare').click()
            assert res.value.status==status,(res.value.status,status)
            expect(page.locator('#personalKeyA')).to_have_value('');expect(page.locator('#personalKeyB')).to_have_value('')
            if status==200:
                expect(page.locator('#message')).to_have_text('本人对比完成');expect(page.locator('#personalResult')).to_contain_text('readOnly')
            else:
                expect(page.locator('#message')).to_contain_text('对比不可用');expect(page.locator('#personalResult')).to_be_empty()
            return res.value.json()
        result=personal(member['one'],member['copy'])['result'];assert result['readOnly'] and len(result['seasons'])==2
        assert result['seasons'][0]['pre']==result['seasons'][1]['pre'] and result['seasons'][0]['pre']
        raw=json.dumps(result);assert all(k not in raw for k in [token,*member.values(),keys['one']['host'],keys['copy']['host'],'memberId'])
        personal(member['one'],member['one'],403)
        page.locator('#token').fill(token);page.locator('#enter').click();expect(page.locator('#workspace')).to_be_visible()
        admin_action(lambda:row('one').get_by_role('button',name='恢复').click())
        ports['one']=admin_action(lambda:row('one').get_by_role('button',name='启动').click())['result']['port']
        assert talent('one',member['one'])==200
        expect(learner.locator('#crossSeason')).to_be_checked();learner.locator('#crossSeason').uncheck()
        with learner.expect_response(lambda r:'/api/talent' in r.url and r.request.method=='POST') as res:learner.locator('#consent').click()
        assert res.value.status==200
        admin_action(lambda:row('one').get_by_role('button',name='停止').click())
        page.locator('#logout').click();personal(member['one'],member['copy'],403)
        assert not errors,errors
        print(json.dumps({'status':'PASS','nativeBrowser':True,'createdSeasons':3,'cloneFrozenParameters':True,'comparisonGuard':True,'independentPorts':True,'crossSeasonCredentialRejected':True,'archiveRestore':True,'learnerConsentAndAssessment':True,'consentWithdrawalRejected':True,'credentialInputsCleared':True,'openingTemplateVisible':True,'privateRoleSuggestions':True,'pageErrors':len(errors)},ensure_ascii=False))
        browser.close()
    finally:
        proc.terminate();proc.wait(timeout=20)
