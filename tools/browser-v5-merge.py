'''Native Chromium loopback smoke, no external network or stored credentials.'''
import json,pathlib,subprocess
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parent.parent
js="""const app=require('./governance-server').createGovernanceServer();app.server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:'+app.server.address().port,credentials:app.credentials})));"""
p=subprocess.Popen(['node','-e',js],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
try:
    fixture=json.loads(p.stdout.readline());url=fixture['url'];creds=fixture['credentials']
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
        page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
        page.goto(url,timeout=10000);page.locator('#credential').fill(creds['host']);page.locator('#enter').click();page.locator('nav button[data-page=v5]').click();frame=page.frame_locator('#moduleFrame');frame.locator('#app').wait_for(state='visible',timeout=10000);frame.locator('#mode').select_option('advanced');frame.locator('#lock').click();frame.locator('#msg').filter(has_text='已保存').wait_for(timeout=10000);frame.locator('#schedulePreview').click();frame.locator('#confirm').click();frame.locator('#msg').filter(has_text='已保存').wait_for(timeout=10000);frame.locator('[data-view=timeline]').click();frame.locator('#output table').wait_for(timeout=10000);assert frame.locator('#output table tbody tr').count()==32
        assert not errors,errors
        print('PASS: native Chromium host login, embedded unified center, lock difficulty, publish schedule, 32-quarter timeline; no page errors')
        browser.close()
finally:
    p.terminate();p.wait(timeout=10)
