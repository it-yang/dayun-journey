"""AUD-34 maintenance completion real Chromium + disposable HTTP season; no real participant credentials.
Run with Python Playwright and Chromium: python tools/browser-aud34-maintenance-live.py
"""
import json
import os
import pathlib
import shutil
import subprocess
import urllib.request
import urllib.error
from playwright.sync_api import sync_playwright, expect

root = pathlib.Path(__file__).resolve().parent.parent
js = """const config=structuredClone(require('./config/league.json'));
config.years=5;config.gates.fastbus=1;config.dispatchPolicy=structuredClone(require('./config/dispatch-policy.example.json'));
config.initialVehicles={diesel:2,gasoline:0,electric:0};config.dispatchRosterArchive=true;
config.lifecyclePolicy=structuredClone(require('./config/lifecycle-policy.example.json'));
const app=require('./governance-server').createGovernanceServer({config});
app.server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:'+app.server.address().port,credentials:app.credentials})));"""
p = subprocess.Popen(['node','-e',js],cwd=root,stdout=subprocess.PIPE,text=True)
try:
    d=json.loads(p.stdout.readline())
    url,c=d['url'],d['credentials']
    host,key=c['host'],c['teams'][0]['members'][0]['token']
    def api(k,body=None,path=None,expected=200):
        path=path or ('/api/action' if body is not None else '/api/state')
        req=urllib.request.Request(url+path,data=json.dumps(body).encode() if body is not None else None,
            headers={'Authorization':'Bearer '+k,'Content-Type':'application/json'})
        try:
            with urllib.request.urlopen(req,timeout=30) as r:
                assert r.status==expected,(r.status,expected)
                return json.load(r)
        except urllib.error.HTTPError as e:
            assert e.code==expected,(e.code,expected)
            return json.load(e)
    s=api(key)
    api(key,{'action':'edit','revision':s['team']['revision'],'patch':{'weights':{i:100 if i=='fastbus' else 0 for i in s['team']['draft']['weights']}}})
    errors=[]
    with sync_playwright() as pw:
        executable=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')
        browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}))
        try:
            page=browser.new_page()
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('dialog',lambda dialog:dialog.accept())
            page.goto(url+'/dispatch')
            page.locator('#key').fill(key)
            page.locator('#enter').click()
            expect(page.locator('#status')).to_have_text('本组资源已加载')
            expect(page.locator('#workspace')).to_be_visible()
            o=api(key,path='/api/minute-dispatch')
            before=api(host)['rev']
            vehicle=next(v for v in o['vehicles'] if v['type']=='diesel')
            route=next(r for r in o['routes'] if r['businessId']=='fastbus')
            page.locator('#vehicle').select_option(vehicle['id'])
            page.locator('#route').select_option(json.dumps([route['businessId'],route['routeId']],separators=(',',':')))
            page.locator('#driver').select_option(o['drivers'][0])
            page.locator('#start').fill('360')
            page.locator('#end').fill('420')
            page.locator('#add').click()
            expect(page.locator('#rows tr')).to_have_count(1)
            page.locator('#rows').get_by_role('button',name='编辑').click()
            page.locator('#day').fill('2')
            page.locator('#add').click()
            expect(page.locator('#rows tr')).to_contain_text('D2')
            # Duplicate overlapping trip; server must refuse the conflicting roster.
            page.locator('#add').click()
            expect(page.locator('#rows tr')).to_have_count(2)
            page.locator('#evaluate').click()
            expect(page.locator('#status')).to_contain_text('冲突')
            assert api(host)['rev']==before
            page.locator('#rows tr').last.get_by_role('button',name='删除').click()
            expect(page.locator('#rows tr')).to_have_count(1)
            # The service intentionally limits evaluations per team to one per second.
            page.wait_for_timeout(1100)
            page.locator('#evaluate').click()
            expect(page.locator('#status')).to_have_text('校验通过；正式赛局未修改。')
            result=json.loads(page.locator('#result').text_content())
            assert result['readOnly'] is True and result['fastbus']['seatTrips']==39
            expect(page.locator('#businessRows')).to_contain_text('便民快巴')
            assert api(host)['rev']==before
            page.locator('#capBusiness').select_option('fastbus')
            page.locator('#attachCap').click()
            expect(page.locator('#status')).to_contain_text('附件已写入经营草稿')
            expect(page.locator('#capStatus')).to_contain_text('39 座位班次')
            cap=api(key,path='/api/minute-dispatch')['capacityConstraint']
            assert cap['businessId']=='fastbus' and cap['seatTrips']==39
            assert api(c['teams'][1]['members'][0]['token'],path='/api/minute-dispatch')['capacityConstraint'] is None
            api(host,{'action':'settle','rev':api(host)['rev']},expected=400)
            page.wait_for_timeout(1100)
            page.locator('#clearCap').click()
            expect(page.locator('#status')).to_have_text('附件已移除。')
            assert api(key,path='/api/minute-dispatch')['capacityConstraint'] is None
            # Refresh after changing formal revision clears local roster; reconstruct it.
            page.locator('#vehicle').select_option(vehicle['id'])
            page.locator('#route').select_option(json.dumps([route['businessId'],route['routeId']],separators=(',',':')))
            page.locator('#driver').select_option(o['drivers'][0])
            page.locator('#day').fill('2')
            page.locator('#start').fill('360')
            page.locator('#end').fill('420')
            page.locator('#add').click()
            expect(page.locator('#rows tr')).to_have_count(1)
            page.locator('#kind').select_option('maintenance')
            page.locator('#day').fill('3')
            page.locator('#start').fill('480')
            page.locator('#end').fill('600')
            page.locator('#add').click()
            expect(page.locator('#rows tr')).to_have_count(2)
            page.wait_for_timeout(1100)
            page.locator('#capBusiness').select_option('fastbus')
            page.locator('#attachCap').click()
            expect(page.locator('#status')).to_contain_text('附件已写入经营草稿')
            # Formal decisions use existing real HTTP approval path, not mocked browser state.
            for t in c['teams']:
                k=t['members'][0]['token']
                s=api(k)
                s=api(k,{'action':'propose','revision':s['team']['revision'],'reason':'AUD33 browser acceptance'})
                h=s['team']['proposal']['hash']
                for member in t['members'][:5]:
                    api(member['token'],{'action':'vote','hash':h,'approve':True})
                api(k,{'action':'submit','hash':h})
            api(host,{'action':'settle','rev':api(host)['rev'],'expectedPeriod':1})
            state=api(key)
            row=state['team']['history'][0]['row']
            fastbus=next(b for b in row['byBusiness'] if b['id']=='fastbus')
            assert fastbus['servedUnits']<=39
            assert row['financialCloseAudit']['status']=='reconciled'
            assert row['dispatchCapacityLimit']['accountingBasis']=='representative-day-costs-unchanged'
            assert api(key,path='/api/minute-dispatch')['capacityConstraint'] is None
            page.locator('#refresh').click()
            expect(page.locator('#who')).to_contain_text('第 2 季度')
            page.locator('#historyRead').click()
            expect(page.locator('#historyState')).to_contain_text('原件已留存')
            repair=page.locator('#historyRows tr').filter(has_text='维修 · 已审批计划')
            expect(repair).to_contain_text('D3')
            expect(repair).to_contain_text('08:00–10:00')
            expect(page.locator('#historyMaintenance')).to_contain_text('季度生命周期维护费用 0 万元')
            history=api(key,path='/api/minute-dispatch?historyPeriod=1')
            assert history['maintenanceWindows'][0]['minutes']==120
            assert history['maintenanceWindows'][0]['quarterLifecycleJobs']==[]
            rival=api(c['teams'][1]['members'][0]['token'],path='/api/minute-dispatch?historyPeriod=1')
            assert rival['status']=='not_attached' and 'maintenanceWindows' not in rival
            # Native browser confirmation from the settled, approved maintenance window.
            before=api(host)['rev']
            panel=page.locator('#maintenanceCompletionRows')
            expect(panel).to_contain_text('待登记教学完工')
            expect(panel.get_by_role('button',name='确认教学完工')).to_have_count(1)
            # The dynamic fields must be bound in the actual rendered history, not only a DOM stub.
            tip=page.locator('#dayun-field-help-v5')
            for field_id,fragment in [('completionStart','不得早于已审批维修窗口开始'),('completionEnd','不得超过已审批维修窗口结束')]:
                field=panel.locator('[data-field="'+field_id+'"]')
                expect(field).to_be_visible()
                field.focus()
                expect(tip).to_be_visible()
                expect(tip).to_contain_text(fragment)
                expect(tip).to_contain_text('仅教学登记')
                expect(field).to_have_attribute('aria-describedby','dayun-field-help-v5')
                panel.get_by_role('button',name='确认教学完工').focus()
                expect(tip).to_be_hidden()
                assert field.get_attribute('aria-describedby') is None
            assert api(host)['rev']==before
            panel.get_by_label('模拟实际开始分钟',exact=False).fill('479')
            panel.get_by_role('button',name='确认教学完工').click()
            expect(page.locator('#status')).to_contain_text('审批维修窗口')
            assert api(host)['rev']==before
            panel.get_by_label('模拟实际开始分钟',exact=False).fill('490')
            panel.get_by_label('模拟实际结束分钟',exact=False).fill('590')
            panel.get_by_role('button',name='确认教学完工').click()
            expect(page.locator('#status')).to_contain_text('教学完工登记已保存')
            expect(panel).to_contain_text('已登记教学完工 08:10–09:50')
            expect(panel.get_by_role('button',name='确认教学完工')).to_have_count(0)
            saved=api(key,path='/api/minute-dispatch?historyPeriod=1')
            assert saved['rev']==before+1 and len(saved['completionRecords'])==1
            record=saved['completionRecords'][0]
            assert record['minutes']==100 and record['additionalExpenseWan']==0
            assert record['actualCompletionVerified'] is False
            assert api(key)['team']['history'][0]['row']==row
            page.reload()
            page.locator('#key').fill(key)
            page.locator('#enter').click()
            expect(page.locator('#status')).to_have_text('本组资源已加载')
            page.locator('#historyRead').click()
            expect(panel).to_contain_text('已登记教学完工')
            # Same history available read-only to HR; no write control.
            hr=next(m['token'] for m in c['teams'][0]['members'] if m['role']=='HR')
            for token,own in [(hr,True),(c['teams'][1]['members'][0]['token'],False)]:
                mobile=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
                other=mobile.new_page()
                other.on('pageerror',lambda e:errors.append(str(e)))
                other.goto(url+'/dispatch')
                other.locator('#key').fill(token)
                other.locator('#enter').click()
                expect(other.locator('#status')).to_have_text('本组资源已加载')
                other.locator('#historyRead').click()
                expect(other.locator('#historyState')).to_contain_text('原件已留存' if own else '本季未附加排班')
                expect(other.locator('#maintenanceCompletionRows').get_by_role('button',name='确认教学完工')).to_have_count(0)
                if own: expect(other.locator('#maintenanceCompletionRows')).to_contain_text('已登记教学完工')
                else: expect(other.locator('#maintenanceCompletionRows')).to_be_empty()
                mobile.close()
            assert api(host)['rev']==saved['rev']
            assert not errors,errors
        finally:
            browser.close()
    print(json.dumps({'status':'PASS','browser':'native Chromium','backend':'real disposable HTTP server','checks':['login','add/edit/delete','overlap rejected','read-only fastbus supply','attach/clear/reattach','cross-team isolation','unapproved settlement rejected','eight-team approval and settlement','fastbus cap and financial reconciliation','next-quarter refresh','approved dated maintenance versus posted lifecycle cost','native dynamic field focus/blur and aria help','native completion rejected outside window','native completion write and reload','mobile HR and cross-team isolation','no duplicate accounting'],'pageErrors':len(errors)},ensure_ascii=False))
finally:
    p.terminate()
    try:
        p.wait(timeout=10)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait()
