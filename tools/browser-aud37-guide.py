"""AUD37 native Chromium desktop/mobile viewport checks against an isolated real season.
Scripted users, not human usability or actual physical-device acceptance.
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
config.years=5;config.gates.fastbus=1;
// Test-only opt-in, matching the existing AUD33 native dispatch fixture.
config.dispatchPolicy=structuredClone(require('./config/dispatch-policy.example.json'));
const app=require('./governance-server').createGovernanceServer({config});
app.server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:'+app.server.address().port,credentials:app.credentials})));"""
process = subprocess.Popen(['node','-e',js],cwd=root,stdout=subprocess.PIPE,text=True)
try:
    data=json.loads(process.stdout.readline())
    url,credentials=data['url'],data['credentials']
    host=credentials['host']
    player=credentials['teams'][0]['members'][0]['token']
    def api(key,body=None,path=None):
        req=urllib.request.Request(url+(path or ('/api/action' if body is not None else '/api/state')),
            data=json.dumps(body).encode() if body is not None else None,
            headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'})
        with urllib.request.urlopen(req,timeout=30) as response:
            return json.load(response)
    checks=[]
    errors=[]
    panels=['practicePanel','investmentPracticePanel','cashPracticePanel']
    def login(page,key):
        response=page.goto(url+'/')
        assert response and response.status==200,'workspace route unavailable'
        page.locator('#credential').fill(key)
        page.locator('#enter').click()
        expect(page.locator('#app')).to_be_visible()
        expect(page.locator('#login')).to_be_hidden()
        expect(page.locator('#pageTitle')).to_have_text('经营驾驶舱')
    def navigate(page,name,mobile):
        if mobile:
            page.locator('#menu').click()
        page.locator('#nav [data-page="'+name+'"]').click()
        expect(page.locator('#nav [aria-current="page"]')).to_have_attribute('data-page',name)
    with sync_playwright() as pw:
        executable=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')
        browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}))
        try:
            before=api(host)['rev']
            for mobile in [False,True]:
                for is_host,key in [(False,player),(True,host)]:
                    context=browser.new_context(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900},is_mobile=mobile,has_touch=mobile)
                    page=context.new_page()
                    page.on('pageerror',lambda e:errors.append(str(e)))
                    login(page,key)
                    role='主持人' if is_host else '玩家'
                    expect(page.locator('#content')).to_contain_text(role+'入门 · 1/4')
                    for panel in panels:
                        expect(page.locator('#'+panel)).to_be_visible()
                    for step in [2,3,4]:
                        page.locator('[data-ux-guide="next"]').click()
                        expect(page.locator('#content')).to_contain_text(role+'入门 · '+str(step)+'/4')
                        expect(page.locator('[data-ux-guide="next"]')).to_be_focused()
                    page.locator('[data-ux-guide="prev"]').click()
                    expect(page.locator('#content')).to_contain_text(role+'入门 · 3/4')
                    page.locator('[data-ux-guide="next"]').click()
                    page.locator('[data-ux-guide="next"]').click()
                    expect(page.locator('[data-ux-guide="restart"]')).to_be_focused()
                    page.locator('[data-ux-guide="restart"]').click()
                    expect(page.locator('#content')).to_contain_text(role+'入门 · 1/4')
                    page.locator('[data-ux-guide="close"]').click()
                    expect(page.locator('[data-ux-guide="restart"]')).to_be_visible()
                    page.locator('[data-ux-guide="restart"]').click()
                    page.locator('#guideToggle').click()
                    expect(page.locator('#guidePanel')).to_be_hidden()
                    expect(page.locator('#guideToggle')).to_have_attribute('aria-expanded','false')
                    page.locator('#guideToggle').click()
                    expect(page.locator('#guidePanel')).to_be_visible()
                    expect(page.locator('#guideToggle')).to_have_attribute('aria-expanded','true')
                    for panel,option in zip(panels,['discount','finance','overdue']):
                        box=page.locator('#'+panel)
                        box.locator('summary').click()
                        output=box.locator('output')
                        old=output.text_content()
                        box.locator('select').select_option(option)
                        expect(output).not_to_have_text(old)
                    navigate(page,'business',mobile)
                    for panel in panels:
                        expect(page.locator('#'+panel)).to_be_hidden()
                    expect(page.locator('#content')).to_contain_text('便民快巴')
                    navigate(page,'home',mobile)
                    for panel in panels:
                        expect(page.locator('#'+panel)).to_be_visible()
                    expect(page.locator('#cashChoice')).to_have_value('overdue')
                    if is_host:
                        navigate(page,'screen',mobile)
                        page.locator('#projection').click()
                        expect(page.locator('#guidePanel')).to_be_hidden()
                        expect(page.locator('#guideToggle')).to_have_attribute('aria-expanded','false')
                        page.keyboard.press('Escape')
                        expect(page.locator('body')).not_to_have_class('projecting')
                    page.locator('#logout').click()
                    expect(page.locator('#login')).to_be_visible()
                    login(page,key)
                    expect(page.locator('#content')).to_contain_text(role+'入门 · 1/4')
                    expect(page.locator('#cashChoice')).to_have_value('prompt')
                    context.close()
                    checks.append({'role':role,'viewport':'mobile-emulated' if mobile else 'desktop','guide':True,'practiceReadOnly':True,'logoutReset':True})
            assert api(host)['rev']==before,'read-only guide modified formal season'
            # Existing approval path is driven by actual HTTP identities, not UI mocks.
            for t in credentials['teams']:
                k=t['members'][0]['token']
                s=api(k)
                s=api(k,{'action':'propose','revision':s['team']['revision'],'reason':'AUD37 scripted first-quarter workflow'})
                h=s['team']['proposal']['hash']
                for member in t['members'][:5]:
                    api(member['token'],{'action':'vote','hash':h,'approve':True})
                api(k,{'action':'submit','hash':h})
            api(host,{'action':'settle','rev':api(host)['rev'],'expectedPeriod':1})
            for t in credentials['teams']:
                row=api(t['members'][0]['token'])['team']['history'][0]['row']
                assert row['financialCloseAudit']['status']=='reconciled'
                assert len([b for b in row['byBusiness'] if b['id']=='fastbus'])==1
            page=browser.new_page()
            page.on('pageerror',lambda e:errors.append(str(e)))
            login(page,player)
            expect(page.locator('#period')).to_contain_text('Q2')
            navigate(page,'finance',False)
            expect(page.locator('#pageTitle')).to_have_text('财务中心')
            expect(page.locator('#guidePanel')).to_be_visible()
            # Real post-close V5 fields, not simulated DOM. Verify access for four roles.
            before_fields=api(host)['rev']
            field_checks=[]
            members=credentials['teams'][0]['members']
            for role,key in [('CEO',player),('CFO',next(m['token'] for m in members if m['role']=='CFO')),('HR',next(m['token'] for m in members if m['role']=='HR')),('HOST',host)]:
                for mobile in [False,True]:
                    context=browser.new_context(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900},is_mobile=mobile,has_touch=mobile)
                    field_page=context.new_page()
                    field_page.on('pageerror',lambda e:errors.append(str(e)))
                    response=field_page.goto(url+'/v5-center')
                    assert response and response.status==200
                    field_page.locator('#key').fill(key)
                    field_page.locator('#enter').click()
                    expect(field_page.locator('#app')).to_be_visible()
                    panel=field_page.locator('#dividendPanel')
                    allowed=role in ['CEO','CFO']
                    if allowed:
                        expect(panel).to_be_visible()
                        field=field_page.locator('#dividendAmount')
                        tip=field_page.locator('#dayun-field-help-v5')
                        field.focus()
                        expect(tip).to_be_visible()
                        expect(tip).to_contain_text('拟分配股利（万元）')
                        expect(tip).to_contain_text('不形成付款')
                        expect(field).to_have_attribute('aria-describedby','dayun-field-help-v5')
                        field_page.locator('#dividendPreview').focus()
                        expect(tip).to_be_hidden()
                        assert field.get_attribute('aria-describedby') is None
                    else:
                        expect(panel).to_be_hidden()
                    field_checks.append({'role':role,'viewport':'mobile-emulated' if mobile else 'desktop','dividendVisible':allowed,'focusHelpVerified':allowed})
                    context.close()
            assert api(host)['rev']==before_fields,'field help changed formal state'
            # Authorize a teaching assignment in the disposable season, never a live session.
            teacher=browser.new_page()
            teacher.on('pageerror',lambda e:errors.append(str(e)))
            login(teacher,host)
            navigate(teacher,'teaching',False)
            frame=teacher.frame_locator('#moduleFrame')
            expect(frame.locator('#login')).to_be_hidden()
            publish=frame.locator('[data-assign]').first
            expect(publish).to_be_visible()
            publish.click()
            expect(frame.locator('#selectTask')).to_be_visible()
            teacher.close()
            before_embedded=api(host)['rev']
            dispatch=api(player,path='/api/minute-dispatch')
            assert dispatch['teamId']=='T1' and dispatch['period']==2 and not dispatch.get('historyOnly'), 'dispatch fixture prerequisites not satisfied'
            assert dispatch['policy']['driversPerTeam']>0 and dispatch['vehicles'] and dispatch['routes'], 'dispatch fixture resources missing'
            try:
                api(host,path='/api/minute-dispatch')
            except urllib.error.HTTPError as exc:
                assert exc.code==403, 'unexpected host dispatch rejection'
            else:
                raise AssertionError('host unexpectedly allowed to access player dispatch')
            embedded_checks=[]
            cases=[
                ('HOST',host,'governance','#demand','需求倍率'),
                ('HOST',host,'ai','#hostMinutes','授权有效期'),
                ('CEO',player,'governance','[data-field="weights"]','不是实际车辆'),
                ('CEO',player,'ai','#proposalHypothesis','不自动执行'),
                ('CEO',player,'teaching','#hypothesis','结算前'),
                ('CEO',player,'dispatch','#start','360=06:00')
            ]
            for mobile in [False,True]:
                for role,key,route,selector,expected in cases:
                    ctx=browser.new_context(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900},is_mobile=mobile,has_touch=mobile)
                    page=ctx.new_page()
                    page.on('pageerror',lambda e:errors.append(str(e)))
                    login(page,key)
                    navigate(page,route,mobile)
                    frame=page.frame_locator('#moduleFrame')
                    case=f"{role}/{route}/{'mobile-emulated' if mobile else 'desktop'}"
                    print('AUD37 embedded case: '+case,flush=True)
                    try:
                        expect(frame.locator('#login')).to_be_hidden(timeout=10000)
                    except AssertionError as exc:
                        raise AssertionError('embedded login failed: '+case) from exc
                    field=frame.locator(selector).first
                    tip=frame.locator('#dayun-field-help-v5')
                    expect(field).to_be_visible()
                    prior=field.get_attribute('aria-describedby')
                    field.focus()
                    expect(tip).to_be_visible()
                    expect(tip).to_contain_text(expected)
                    assert 'dayun-field-help-v5' in (field.get_attribute('aria-describedby') or '').split()
                    field.evaluate('(el)=>el.blur()')
                    expect(tip).to_be_hidden()
                    assert field.get_attribute('aria-describedby')==prior
                    print('AUD37 embedded case passed: '+case,flush=True)
                    embedded_checks.append({'role':role,'route':route,'selector':selector,'viewport':'mobile-emulated' if mobile else 'desktop','focusHelpVerified':True,'descriptionRestored':True})
                    ctx.close()
            assert api(host)['rev']==before_embedded,'embedded focus help changed formal state'
            assert not errors,errors
        finally:
            browser.close()
    result={'status':'PASS','browser':'native Chromium','checks':checks,'guideReadOnlyRevUnchanged':True,'fieldChecks':field_checks,'fieldHelpReadOnly':True,'embeddedFieldChecks':embedded_checks,'embeddedFieldHelpReadOnly':True,'actualHttpQuarterSettled':1,'reconciledTeams':8,'pageErrors':0,'limits':'scripted roles, emulated mobile viewport; no human or physical-device approval'}
    print(json.dumps(result,ensure_ascii=False))
finally:
    process.terminate()
    try: process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()
