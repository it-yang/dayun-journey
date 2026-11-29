"""Real HTTP browser smoke test. Uses a temporary season, never real credentials."""
import json, os, pathlib, subprocess, tempfile, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as d:
    proc=subprocess.Popen(['node','governance-server.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':d},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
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
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            def bridge(url, method, headers, body):
                assert url in ['/api/state','/api/action']
                req=urllib.request.Request('http://127.0.0.1:8790'+url,data=body.encode() if body else None,headers=headers,method=method)
                try:
                    with urllib.request.urlopen(req,timeout=10) as r: return {'status':r.status,'body':r.read().decode()}
                except urllib.error.HTTPError as e: return {'status':e.code,'body':e.read().decode()}
            page.expose_function('govBridge',bridge)
            shim="<script>window.fetch=async (u,o={})=>{const r=await window.govBridge(u,o.method||'GET',o.headers||{},o.body||null);return {ok:r.status>=200&&r.status<300,status:r.status,json:async()=>JSON.parse(r.body)};}</script>"
            page.set_content(shim+(root/'public/governance.html').read_text())
            page.locator('#key').fill(c['teams'][0]['members'][0]['token'])
            page.locator('#enter').click();page.get_by_text('本组经营草稿').wait_for(timeout=5000)
            page.locator('#reason').fill('现金安全优先');page.get_by_role('button',name='发起提案').click();page.get_by_text('提案：现金安全优先').wait_for()
            page.get_by_role('button',name='同意',exact=True).click();page.get_by_text('同意票 1').wait_for()
            page.screenshot(path=str(root/'evidence/governance-desktop.png'),full_page=True)
            page.set_viewport_size({'width':390,'height':844});page.screenshot(path=str(root/'evidence/governance-mobile.png'),full_page=True)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'mobile horizontal overflow'
            assert not errors, errors
            browser.close()
            print('PASS: Chromium in-memory page + Python HTTP bridge; login, proposal, vote, mobile viewport; direct browser HTTP not verified')
    finally:
        proc.terminate();proc.wait(timeout=5)
