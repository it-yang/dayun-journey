"""Real API response delayed in browser to reproduce logout during a transaction."""
import os,json,pathlib,tempfile,subprocess,time,urllib.request,urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as d:
    proc=subprocess.Popen(['node','governance-server.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':d},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        f=pathlib.Path(d)/'credentials.json';base='http://127.0.0.1:8790'
        for _ in range(100):
            if f.exists():break
            time.sleep(.05)
        c=json.loads(f.read_text());time.sleep(.2)
        def bridge(url,method,headers,body):
            assert url in ['/api/workspace','/api/action']
            try:r=urllib.request.urlopen(urllib.request.Request(base+url,data=body.encode() if body else None,headers=headers,method=method),timeout=10)
            except urllib.error.HTTPError as e:r=e
            with r:return {'status':r.code,'body':r.read().decode()}
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage']);page=browser.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.expose_function('workspaceBridge',bridge)
            shim="<script>window.fetch=async(u,o={})=>{const r=await window.workspaceBridge(u,o.method||'GET',o.headers||{},o.body||null);if(u==='/api/action'){window.delayedStatus=r.status;await new Promise(resolve=>window.releaseTransaction=resolve)}return {ok:r.status>=200&&r.status<300,status:r.status,json:async()=>JSON.parse(r.body)}};</script>"
            page.set_content((root/'public/workspace.html').read_text().replace('<link rel="stylesheet" href="/workspace.css">','<style>'+(root/'public/workspace.css').read_text()+'</style>').replace('<script src="/workspace.js"></script>',shim+'<script>'+(root/'public/workspace.js').read_text()+'</script>'))
            page.locator('#credential').fill(c['teams'][0]['members'][0]['token']);page.locator('#enter').click();page.locator('#app').wait_for(state='visible');page.locator('nav [data-page="trade"]').click();page.wait_for_function('!busy');form=page.locator('[data-tx-form="contractCreate"]');form.locator('[name="contractId"]').fill('SESSION-TEST');form.locator('[name="contractType"]').select_option('customer_service');form.locator('[name="counterparty"]').select_option('EXT-CUSTOMER-001');form.locator('[data-term-path="customerName"]').fill('会话验收客户');form.locator('[data-term-path="committedUnits"]').fill('100');form.locator('[data-term-path="unitPrice"]').fill('20');form.locator('[data-term-path="businessId"]').fill('fastbus');form.locator('[data-term-path="marketPoolId"]').fill('short_trip_shared');form.locator('button[type="submit"]').click();page.wait_for_function('typeof window.releaseTransaction === "function"');assert page.evaluate('window.delayedStatus')==200;page.locator('#logout').click();page.evaluate('window.releaseTransaction()');page.wait_for_function('!busy');assert page.locator('#login').is_visible();assert not page.locator('#content').inner_text();assert not page.locator('#notice').is_visible();assert page.evaluate('state===null && token===""');assert not errors,errors;browser.close();print('PASS: real transaction commits; logout before response; stale response cannot restore UI state or notice')
    finally:proc.terminate();proc.wait(timeout=5)
