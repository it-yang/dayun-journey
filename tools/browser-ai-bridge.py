"""Chromium memory page smoke + genuine local HTTP via Python; not native navigation."""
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
        c=json.loads(f.read_text())
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
            page=browser.new_page(viewport={'width':1440,'height':1000})
            errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            def bridge(url,method,headers,body):
                assert url in ['/api/state','/api/advice','/api/action']
                req=urllib.request.Request('http://127.0.0.1:8790'+url,data=body.encode() if body else None,headers=headers,method=method)
                try:
                    with urllib.request.urlopen(req,timeout=10) as r:return {'status':r.status,'body':r.read().decode()}
                except urllib.error.HTTPError as e:return {'status':e.code,'body':e.read().decode()}
            page.expose_function('aiBridge',bridge)
            shim="<script>window.fetch=async (u,o={})=>{const r=await window.aiBridge(u,o.method||'GET',o.headers||{},o.body||null);return {ok:r.status>=200&&r.status<300,status:r.status,json:async()=>JSON.parse(r.body)};}</script>"
            page.set_content(shim+(root/'public/ai.html').read_text())
            page.locator('#key').fill(c['teams'][0]['members'][0]['token']);page.locator('#enter').click()
            page.locator('#workspace').wait_for();page.get_by_role('button',name='运营顾问').click();page.locator('#ask').click();page.get_by_text('分车型能源成本').wait_for()
            assert '汽油' in page.locator('#items').inner_text();assert '尚未解锁' in page.locator('#items').inner_text()
            page.screenshot(path=str(root/'evidence/ai-desktop.png'),full_page=True)
            page.set_viewport_size({'width':390,'height':844});page.screenshot(path=str(root/'evidence/ai-mobile.png'),full_page=True)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.get_by_role('button',name='虚拟竞争企业').click();page.locator('#ask').click();page.get_by_text('规则策略建议').wait_for();assert page.locator('#external').is_disabled();page.locator('#acceptAI').wait_for(state='visible');page.locator('#acceptAI').click();page.get_by_text('已采纳至草稿，请返回治理中心发起提案和投票。',exact=True).wait_for();assert page.locator('#acceptAI').is_hidden();assert not errors,errors
            browser.close();print('PASS: Chromium in-memory + HTTP bridge; login, operation adviser, bot, CEO proposal adoption, fastbus lock, fuel types, mobile; native navigation not verified')
    finally:
        proc.terminate();proc.wait(timeout=5)
