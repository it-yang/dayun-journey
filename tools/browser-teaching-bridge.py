"""Chromium in-memory HTML bridged to actual local Node API; not native navigation."""
import json, os, pathlib, subprocess, tempfile, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as d:
    env={k:v for k,v in os.environ.items() if not k.startswith('DAYUN_AI_')}
    proc=subprocess.Popen(['node','governance-server.js'],cwd=root,env={**env,'DAYUN_GOV_DIR':d},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        f=pathlib.Path(d)/'credentials.json'
        for _ in range(100):
            if f.exists(): break
            if proc.poll() is not None: raise RuntimeError(proc.stdout.read())
            time.sleep(.05)
        c=json.loads(f.read_text()); time.sleep(.15)
        def bridge(url,method,headers,body):
            assert url in ['/api/state','/api/action','/api/teaching']
            req=urllib.request.Request('http://127.0.0.1:8790'+url,data=body.encode() if body else None,headers=headers,method=method)
            try:
                with urllib.request.urlopen(req,timeout=15) as r:return {'status':r.status,'body':r.read().decode()}
            except urllib.error.HTTPError as e:return {'status':e.code,'body':e.read().decode()}
        def api(key,body=None):
            r=bridge('/api/action' if body else '/api/state','POST' if body else 'GET',{'authorization':'Bearer '+key,'content-type':'application/json'},json.dumps(body) if body else None)
            assert r['status']==200,r['body'][:500]
            return json.loads(r['body'])
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
            page=browser.new_page(viewport={'width':1440,'height':1000}); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.expose_function('teachBridge',bridge)
            shim="<script>window.fetch=async (u,o={})=>{const r=await window.teachBridge(u,o.method||'GET',o.headers||{},o.body||null);return {ok:r.status>=200&&r.status<300,status:r.status,json:async()=>JSON.parse(r.body)};}</script>"
            page.set_content(shim+(root/'public/teaching.html').read_text())
            def login(key):
                page.locator('#key').fill(key);page.locator('#enter').click();page.locator('#refresh').wait_for()
            login(c['host']);page.locator('[data-assign=cash]').click();page.locator('#selectTask').wait_for();assert page.locator('#selectTask').input_value()=='1-cash';page.locator('#logout').click()
            login(c['teams'][0]['members'][0]['token']);page.locator('#hypothesis').fill('在购车前保持经营现金安全');page.locator('#metric').fill('经营现金流');page.locator('#expected').fill('大于0万元');page.locator('#hyp').click();page.get_by_text('结算前假设：在购车前保持经营现金安全').wait_for()
            for team in c['teams']:
                key=team['members'][0]['token'];v=api(key);v=api(key,{'action':'propose','revision':v['team']['revision'],'reason':'经营教学试验'});h=v['team']['proposal']['hash']
                for m in team['members'][:5]:api(m['token'],{'action':'vote','hash':h,'approve':True})
                api(key,{'action':'submit','hash':h})
            v=api(c['host']);api(c['host'],{'action':'settle','rev':v['rev']});page.locator('#refresh').click();page.locator('#observation').wait_for()
            assert '便民快巴' in page.locator('table').inner_text();assert '汽油 L' in page.locator('table').inner_text();page.get_by_text('复盘导师 · 本地规则点拨').wait_for()
            for id,val in [('observation','实际经营现金流为正'),('explanation','保留现金，注意应收'),('alternative','推迟购车'),('nextAction','下一季复测')]:page.locator('#'+id).fill(val)
            page.locator('#debrief').click();page.locator('#plan').wait_for();page.locator('#personal').fill('本人复盘，不公开');page.locator('#reflect').click();page.get_by_text('我的私人反思：本人复盘，不公开').wait_for()
            for day in [30,60,90]:
                for field,val in [('action','复测快巴成本'),('owner','运营总监'),('metric','单车贡献'),('baseline','待采集'),('target','依据实测设定')]:page.locator(f'#plan-{day}-{field}').fill(val)
            page.locator('#plan').click();page.get_by_text('责任：运营总监').first.wait_for();page.screenshot(path=str(root/'evidence/teaching-desktop.png'),full_page=True)
            page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.screenshot(path=str(root/'evidence/teaching-mobile.png'),full_page=True)
            page.locator('#logout').click();login(c['host']);page.locator('summary').first.click();page.locator('#T1-feedback').fill('下一轮请补充证据');page.locator('[data-evaluate=T1]').click();page.get_by_text('操作成功').wait_for();page.locator('summary').first.click();page.get_by_text('下一轮请补充证据').wait_for();assert '本人复盘，不公开' not in page.locator('#app').inner_text()
            page.set_viewport_size({'width':1440,'height':1000});page.screenshot(path=str(root/'evidence/teaching-host.png'),full_page=True);assert not errors,errors
            browser.close();print('PASS: Chromium in-memory + genuine HTTP bridge; host publish, CEO hypothesis, 8-group actual settlement, debrief, personal privacy, 90-day plan, host evaluation, mobile. Native browser HTTP navigation not verified.')
    finally:
        proc.terminate();proc.wait(timeout=5)
