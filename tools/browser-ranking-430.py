"""Run full season with legitimate transitions, then publish via browser against real HTTP.
Synthetic votes/ratings; bridge transport only. Credentials and state remain in temp dir.
"""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as d:
    subprocess.run(['node','--test','tests/natural-season-430.test.js'],cwd=root,env={**os.environ,'DAYUN_BROWSER_FIXTURE_DIR':d},check=True)
    c=json.loads((pathlib.Path(d)/'credentials.json').read_text());base='http://127.0.0.1:8790'
    proc=subprocess.Popen(['node','governance-server.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':d},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        def bridge(url,method,headers,body):
            assert url in ['/api/workspace','/api/action']
            try:r=urllib.request.urlopen(urllib.request.Request(base+url,data=body.encode() if body else None,headers=headers,method=method),timeout=15)
            except urllib.error.HTTPError as e:r=e
            with r:return {'status':r.code,'body':r.read().decode()}
        for _ in range(100):
            try:
                if bridge('/api/workspace','GET',{'authorization':'Bearer '+c['host']},None)['status']==200:break
            except OSError:pass
            if proc.poll() is not None:raise RuntimeError(proc.stdout.read())
            time.sleep(.1)
        else:raise RuntimeError('service not ready')
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage']);page=browser.new_page(viewport={'width':1440,'height':1000});page.set_default_timeout(15000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.expose_function('workspaceBridge',bridge)
            shim="<script>window.fetch=async(u,o={})=>{const r=await window.workspaceBridge(u,o.method||'GET',o.headers||{},o.body||null);return {ok:r.status>=200&&r.status<300,status:r.status,json:async()=>JSON.parse(r.body)}};</script>"
            html=(root/'public/workspace.html').read_text().replace('<link rel="stylesheet" href="/workspace.css">','<style>'+(root/'public/workspace.css').read_text()+'</style>').replace('<script src="/workspace.js"></script>',shim+'<script>'+(root/'public/workspace.js').read_text()+'</script>');page.set_content(html)
            def login(k):
                page.locator('#credential').fill(k);page.locator('#enter').click();page.locator('#app').wait_for(state='visible')
            login(c['teams'][0]['members'][0]['token']);page.get_by_text('等待主持人发布。',exact=True).wait_for();assert page.locator('#publishChampion').count()==0;assert page.locator('nav [data-page="screen"]').count()==0;page.locator('#logout').click()
            login(c['host']);page.locator('#publishChampion').wait_for();panel=page.locator('section.panel').filter(has=page.get_by_role('heading',name='综合冠军榜 · 候选评分规则'));assert panel.locator('tbody tr').count()==8;page.once('dialog',lambda dialog:dialog.accept());page.locator('#publishChampion').click();page.get_by_text('冠军榜已发布',exact=True).wait_for();assert page.locator('#publishChampion').count()==0;page.screenshot(path=str(root/'evidence/experience-ranking-host.png'),full_page=True)
            page.locator('nav [data-page="screen"]').click();page.locator('#projection').click();assert page.locator('#sidebar').is_hidden();assert panel.locator('tbody tr').count()==8;page.screenshot(path=str(root/'evidence/experience-ranking-projection.png'),full_page=True);page.keyboard.press('Escape');page.locator('#logout').click();login(c['teams'][0]['members'][0]['token']);page.get_by_text('已发布榜单',exact=True).wait_for();assert panel.locator('tbody tr').count()==8;assert page.locator('#publishChampion').count()==0;page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.screenshot(path=str(root/'evidence/experience-ranking-mobile.png'),full_page=True);assert not errors,errors;browser.close();print('PASS: full-season state; participant pre-publication isolation, host publish, eight rows, no republish, host projection, participant visibility, mobile')
    finally:proc.terminate();proc.wait(timeout=5)
