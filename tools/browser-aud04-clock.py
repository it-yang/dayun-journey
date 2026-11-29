"""AUD-04 native classroom clock: two isolated browser contexts and real saved-season restart."""
import json,os,pathlib,subprocess,tempfile,urllib.request,urllib.error,shutil,time
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path(__file__).resolve().parent.parent
js="""const fs=require('node:fs'),path=require('node:path'),dir=process.argv[1],port=Number(process.argv[2]||0);
const savePath=path.join(dir,'season.json'),credentialsPath=path.join(dir,'credentials.json'),config=structuredClone(require('./config/league.json'));config.years=5;
const app=require('./governance-server').createGovernanceServer({config,savePath,credentialsPath,journalMode:true});
app.server.listen(port,'127.0.0.1',()=>console.log(JSON.stringify({port:app.server.address().port})));"""
with tempfile.TemporaryDirectory(prefix='dayun-clock-') as d:
    proc=None
    def start(port=0):
        global proc
        proc=subprocess.Popen(['node','-e',js,d,str(port)],cwd=root,stdout=subprocess.PIPE,text=True)
        return json.loads(proc.stdout.readline())['port']
    def stop():
        global proc
        if proc:
            proc.terminate()
            try:proc.wait(timeout=10)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
            proc=None
    try:
        port=start();url='http://127.0.0.1:'+str(port)
        c=json.loads((pathlib.Path(d)/'credentials.json').read_text());host=c['host'];member=c['teams'][0]['members'][0]['token']
        def api(key,path='/api/v5',body=None,expected=200):
            req=urllib.request.Request(url+path,data=None if body is None else json.dumps(body).encode(),headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'})
            try:
                with urllib.request.urlopen(req,timeout=20) as resp:
                    assert resp.status==expected,(resp.status,expected)
                    return json.load(resp)
            except urllib.error.HTTPError as e:
                assert e.code==expected,(e.code,expected)
                return json.load(e)
        errors=[]
        with sync_playwright() as pw:
            executable=os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')
            browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}))
            try:
                def login(pg,key,path='/v5-center'):
                    pg.goto(url+path);pg.locator('#key').fill(key);pg.locator('#enter').click()
                    expect(pg.locator('#login')).to_be_hidden(timeout=15000)
                def click(pg,selector):
                    with pg.expect_response(lambda r:r.url==url+'/api/v5' and r.request.method=='POST') as res:pg.locator(selector).click()
                    assert res.value.status==200,res.value.text()
                    expect(pg.locator('#msg')).to_have_text('已保存至统一赛局')
                h=browser.new_page();m=browser.new_page()
                for pg in [h,m]:
                    pg.on('pageerror',lambda e:errors.append(str(e)));pg.on('dialog',lambda dlg:dlg.accept())
                login(h,host);login(m,member)
                expect(h.locator('[data-clock="start"]')).to_be_disabled();expect(m.locator('#clockControls')).to_be_hidden()
                h.locator('#mode').select_option('strategic');click(h,'#lock')
                expect(h.locator('[data-clock="start"]')).to_be_enabled()
                h.locator('#clockMinutes').fill('2');click(h,'[data-clock="start"]')
                expect(h.locator('#clockDisplay')).to_contain_text('计时中')
                expect(m.locator('#clockDisplay')).to_contain_text('计时中',timeout=12000)
                before=api(host);api(member,body={'action':'classroomClock','command':'pause','rev':before['rev'],'expectedPeriod':1,'confirm':True},expected=403)
                assert api(host)['rev']==before['rev']
                click(h,'[data-clock="pause"]');expect(m.locator('#clockDisplay')).to_contain_text('已暂停',timeout=12000)
                paused=api(host,'/api/v5?kind=clock');assert paused['status']=='paused' and 0<paused['remainingMs']<=120000
                # Same save directory, same credentials, actual process restart; no reconstructed timer.
                stop();assert start(port)==port
                login(h,host);expect(h.locator('#clockDisplay')).to_contain_text('已暂停')
                restored=api(host,'/api/v5?kind=clock');assert restored['remainingMs']==paused['remainingMs']
                click(h,'[data-clock="resume"]');expect(m.locator('#clockDisplay')).to_contain_text('计时中',timeout=12000)
                click(h,'[data-clock="reset"]');expect(m.locator('#clockDisplay')).to_contain_text('尚未开始',timeout=12000)
                assert api(host)['period']==0
                legacy=browser.new_page();legacy.on('pageerror',lambda e:errors.append(str(e)));login(legacy,member,'/teaching');expect(legacy.locator('#app')).to_contain_text('已结算 0/20 季度')
                assert not errors,errors
            finally:browser.close()
        print(json.dumps({'status':'PASS','browser':'native Chromium direct HTTP','checks':['host authorization','learner read-only','start and automatic second context sync','unauthorized mutation rejected','pause and sync','real WAL process restart preserves remaining time','resume and sync','reset no settlement','5-year teaching display'],'pageErrors':len(errors)},ensure_ascii=False))
    finally:stop()
