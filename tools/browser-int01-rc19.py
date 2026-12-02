"""INT-01 native Chromium + real HTTP acceptance. Uses disposable local season.
Run from repository: python tools/browser-int01-rc19.py
Requires Python Playwright and Chromium; no credentials persisted.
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
config.gates.fastbus=1;
const app=require('./governance-server').createGovernanceServer({config});
app.server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:'+app.server.address().port,credentials:app.credentials})));"""
p = subprocess.Popen(['node', '-e', js], cwd=root, stdout=subprocess.PIPE, text=True)
try:
    d = json.loads(p.stdout.readline())
    url, credentials = d['url'], d['credentials']
    host, member = credentials['host'], credentials['teams'][0]['members'][0]['token']
    def api(key, body=None, path=None, expected=200):
        path = path or ('/api/action' if body is not None else '/api/state')
        req = urllib.request.Request(url+path, data=json.dumps(body).encode() if body is not None else None,
            headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                assert r.status == expected, (r.status, expected)
                return json.load(r)
        except urllib.error.HTTPError as e:
            assert e.code == expected, (e.code, expected)
            return json.load(e)
    errors = []
    with sync_playwright() as pw:
        executable = os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')
        browser = pw.chromium.launch(headless=True, **({'executable_path':executable} if executable else {}))
        try:
            page = browser.new_page()
            page.on('pageerror', lambda e: errors.append(str(e)))
            def login(pg, key):
                pg.goto(url+'/ai')
                pg.locator('#key').fill(key)
                pg.locator('#enter').click()
                expect(pg.locator('#workspace')).to_be_visible()
            login(page, host)
            expect(page.locator('#hostPanel')).to_be_visible()
            expect(page.locator('#hostOutput')).to_contain_text('"rev"')
            expect(page.locator('#customEventConfirm')).to_be_disabled()
            before = api(host)
            # Focus help must not move the real action button during blur/click.
            field = page.locator('#customEventJson')
            action = page.locator('#customEventPreview')
            field.scroll_into_view_if_needed()
            position = '(el) => {const r=el.getBoundingClientRect();return [r.x+scrollX,r.y+scrollY,r.width,r.height]}'
            initial = action.evaluate(position)
            field.focus()
            expect(page.locator('#dayun-field-help-v5')).to_be_visible()
            assert page.locator('#dayun-field-help-v5').evaluate('(el) => getComputedStyle(el).pointerEvents') == 'none'
            assert all(abs(a-b)<0.5 for a,b in zip(initial,action.evaluate(position)))
            field.evaluate('(el) => el.blur()')
            expect(page.locator('#dayun-field-help-v5')).to_be_hidden()
            assert all(abs(a-b)<0.5 for a,b in zip(initial,action.evaluate(position)))
            page.locator('#customEventJson').fill('{"demand":-1}')
            page.locator('#customEventPreview').click()
            expect(page.locator('#status')).to_contain_text('事件倍率无效')
            expect(page.locator('#customEventConfirm')).to_be_disabled()
            custom = {'demand':0.9,'diesel':1.2,'gasoline':1.1,'electric':1.05,'operatingCost':1.1}
            page.locator('#customEventJson').fill(json.dumps(custom))
            page.locator('#customEventPreview').click()
            expect(page.locator('#customEventConfirm')).to_be_enabled()
            assert api(host)['rev'] == before['rev']
            assert api(host)['event'] == before['event']
            page.locator('#customEventJson').fill(json.dumps({**custom,'demand':0.8}))
            expect(page.locator('#customEventConfirm')).to_be_disabled()
            page.locator('#resilienceEventPreview').click()
            expect(page.locator('#customEventConfirm')).to_be_enabled()
            expect(page.locator('#customEventOutput')).to_contain_text('综合经营韧性')
            assert api(host)['rev'] == before['rev']
            page.locator('#customEventConfirm').click()
            expect(page.locator('#customEventOutput')).to_contain_text('事件已确认发布')
            expect(page.locator('#status')).to_contain_text('经营事件发布完成')
            expect(page.locator('#customEventConfirm')).to_be_disabled()
            state = api(host)
            assert state['rev'] == before['rev'] + 1
            assert state['event'] == {'demand':.85,'diesel':1.15,'gasoline':1.1,'electric':1.05,'operatingCost':1.1}
            assert state['audit'][-1]['eventChange']['scenario']['id'] == 'resilience'
            page.locator('#customEventJson').fill(json.dumps(custom))
            page.locator('#customEventPreview').click()
            expect(page.locator('#customEventConfirm')).to_be_enabled()
            # A separate real request changes the revision; old preview cannot publish.
            api(host, {'action':'undoEvent','rev':state['rev'],'expectedPeriod':1})
            current = api(host)
            page.locator('#customEventConfirm').click()
            expect(page.locator('#status')).to_contain_text('版本')
            assert api(host)['rev'] == current['rev']
            assert api(host)['event'] == before['event']
            # Successful custom publish through browser; no other route or mock.
            page.locator('#customEventPreview').click()
            expect(page.locator('#customEventConfirm')).to_be_enabled()
            page.locator('#customEventConfirm').click()
            expect(page.locator('#customEventOutput')).to_contain_text('事件已确认发布')
            expect(page.locator('#status')).to_contain_text('经营事件发布完成')
            state = api(host)
            assert state['event'] == custom
            assert state['audit'][-1]['eventChange']['scenario']['source'] == 'host-custom'
            student = browser.new_page()
            student.on('pageerror', lambda e: errors.append(str(e)))
            login(student, member)
            expect(student.locator('#hostPanel')).to_be_hidden()
            expect(student.locator('#simulationPanel')).to_be_visible()
            api(member, {'event':custom}, '/api/event-preview', 403)
            own = api(member)
            api(member, {'action':'propose','revision':own['team']['revision'],'reason':'INT01 browser freeze'})
            frozen = api(host)
            page.locator('#resilienceEventPreview').click()
            expect(page.locator('#status')).to_contain_text('已冻结')
            expect(page.locator('#customEventConfirm')).to_be_disabled()
            assert api(host)['rev'] == frozen['rev']
            assert not errors, errors
        finally:
            browser.close()
    print(json.dumps({'status':'PASS','browser':'native Chromium headless','backend':'real disposable HTTP server','checks':['host login','invalid input','read-only preview','input invalidation','resilience confirmation','stale confirmation rejected','custom confirmation','student forbidden','proposal freeze'],'pageErrors':len(errors)}, ensure_ascii=False))
finally:
    p.terminate()
    try:
        p.wait(timeout=10)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait()
