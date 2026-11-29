"""Full same-origin browser UI against actual HTTP service (route proxy fallback)."""
import os, json, pathlib, tempfile, subprocess, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as d:
    proc=subprocess.Popen(['node','governance-server.js'],cwd=root,env={**os.environ,'DAYUN_GOV_DIR':d},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        f=pathlib.Path(d)/'credentials.json'; base='http://127.0.0.1:8790'
        for _ in range(100):
            if f.exists():break
            if proc.poll() is not None:raise RuntimeError(proc.stdout.read())
            time.sleep(.05)
        c=json.loads(f.read_text());time.sleep(.2)
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server'])
            ctx=browser.new_context(viewport={'width':1440,'height':1000});page=ctx.new_page();page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            try:
                r=page.goto(base,timeout=3000);direct=bool(r and r.ok and page.locator('#loginForm').count())
            except Exception:direct=False
            if not direct:
                def route(r):
                    req=r.request
                    url=base+req.url.split('8790',1)[1]
                    headers={k:v for k,v in req.headers.items() if k not in ('host','content-length','accept-encoding','connection')}
                    try:resp=urllib.request.urlopen(urllib.request.Request(url,data=req.post_data_buffer,headers=headers,method=req.method),timeout=15)
                    except urllib.error.HTTPError as e:resp=e
                    with resp:r.fulfill(status=resp.code,headers=dict(resp.headers.items()),body=resp.read())
                ctx.route(base+'/**',route);page.goto(base)
            print('transport:', 'native HTTP' if direct else 'same-origin Playwright HTTP routing',flush=True)
            def login(k):
                page.locator('#credential').fill(k);page.locator('#enter').click();page.locator('#app').wait_for(state='visible')
            def nav(n):
                page.locator(f'nav [data-page="{n}"]').click();page.locator('#refresh').wait_for(state='visible')
            login(c['teams'][0]['members'][0]['token']);assert page.locator('nav [data-page="screen"]').count()==0
            nav('governance');frame=page.frame_locator('#moduleFrame');frame.get_by_text('本组经营草稿',exact=False).first.wait_for();assert frame.locator('#login').is_hidden();print('PASS embedded governance login',flush=True)
            nav('ai');frame.locator('#workspace').wait_for(state='visible');assert frame.locator('#login').is_hidden();frame.locator('[data-role="bot"]').click();frame.locator('#mode').select_option('service-differentiation');frame.locator('#ask').click();frame.locator('#acceptAI').wait_for(state='visible');frame.locator('#acceptAI').click();frame.get_by_text('已采纳至草稿，请返回治理中心发起提案和投票。',exact=True).wait_for();page.screenshot(path=str(root/'evidence/experience-ai.png'));print('PASS AI proposal adoption',flush=True)
            nav('governance');frame.get_by_text('本组经营草稿',exact=False).first.wait_for();frame.locator('#reason').fill('最终体验验收');frame.get_by_role('button',name='发起提案').click();frame.get_by_text('提案：最终体验验收').wait_for();frame.get_by_role('button',name='同意',exact=True).click();frame.get_by_text('同意票 1').wait_for();print('PASS governance propose and vote',flush=True)
            nav('teaching');frame.locator('#app section').first.wait_for();assert frame.locator('#login').is_hidden();print('PASS embedded teaching login',flush=True)
            page.locator('#logout').click();assert page.locator('#login').is_visible();assert not page.locator('#content').inner_text();login(c['host']);nav('screen');page.locator('#projection').click();assert page.locator('#sidebar').is_hidden();page.screenshot(path=str(root/'evidence/experience-screen.png'));page.keyboard.press('Escape');assert page.locator('#sidebar').is_visible();print('PASS host projection and logout',flush=True)
            assert not errors,errors;browser.close()
    finally:proc.terminate();proc.wait(timeout=5)
