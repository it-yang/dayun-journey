"""Real CLI startup, local HTTP + direct Chromium only; no bridge or injected app. Disposable data."""
import json, os, pathlib, socket, subprocess, tempfile, time, urllib.request, urllib.error, stat
ROOT=pathlib.Path(__file__).resolve().parents[1]
PROFILE=ROOT/'config/calibration-profile-440.example.json'
with tempfile.TemporaryDirectory(prefix='dayun-deploy-440-') as d:
    data=pathlib.Path(d)/'data'
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0)); port=sock.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    env={**os.environ,'DAYUN_GOV_DIR':str(data),'DAYUN_JOURNAL_MODE':'1','DAYUN_TEAM_SIZE':'8','DAYUN_SEASON_YEARS':'8','DAYUN_PORT':str(port),'DAYUN_CALIBRATION_PROFILE':str(PROFILE)}
    for key in ('DAYUN_AI_URL','DAYUN_AI_MODEL','DAYUN_AI_KEY'):env.pop(key,None)
    result={'scope':'single-process loopback CLI deployment; temporary synthetic credentials; no external AI; not a real multi-device or public deployment','checks':{}}
    def request(path,key=None,body=None):
        headers={'content-type':'application/json'}
        if key:headers['authorization']='Bearer '+key
        r=urllib.request.Request(base+path,data=json.dumps(body).encode() if body else None,headers=headers)
        try:res=urllib.request.urlopen(r,timeout=10)
        except urllib.error.HTTPError as e:res=e
        with res:return res.code,res.headers,res.read()
    def read(path,key=None,body=None,expected=200):
        status,_,raw=request(path,key,body);assert status==expected,(path,status,raw[:200]);return json.loads(raw)
    def launch(config=env):return subprocess.Popen(['node','governance-server.js'],cwd=ROOT,env=config,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    def stop(proc):
        if proc.poll() is None:
            proc.terminate()
            try:proc.wait(10)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
    def ready(proc):
        for _ in range(100):
            if proc.poll() is not None:raise RuntimeError(proc.stdout.read())
            try:
                if request('/')[0]==200:return
            except (urllib.error.URLError,ConnectionError):pass
            time.sleep(.05)
        raise RuntimeError('CLI server not ready')
    proc=launch()
    try:
        ready(proc);c=json.loads((data/'credentials.json').read_text());host=c['host'];member=c['teams'][0]['members'][0]['token'];assert len(c['teams'])==8 and sum(len(t['members']) for t in c['teams'])==64
        assert stat.S_IMODE((data/'credentials.json').stat().st_mode)==0o600
        assert stat.S_IMODE(data.stat().st_mode)==0o700
        assert stat.S_IMODE((data/'season.json').stat().st_mode)==0o600
        result['checks']['restricted_data_and_credentials_permissions']='pass'
        result['checks']['64_distinct_member_credentials']='pass';assert len({m['token'] for t in c['teams'] for m in t['members']})==64
        w=read('/api/workspace',member);assert w['models']['diesel']['pricePerLitre']==7.8;assert next(x for x in w['catalog'] if x['id']=='fastbus')['basePrice']==19
        parameter_hash=w['parameterHash'];result['checks']['calibration_profile_in_actual_cli_workspace']='pass'
        assert request('/api/workspace')[0]==401;assert request('/credentials.json')[0]==404;assert request('/governance-data/season.json')[0]==404;assert request('/api/action',member,{'action':'settle','rev':0})[0]==403
        result['checks']['anonymous_private_files_and_host_action_denied']='pass'
        for p in ['/governance','/ai','/teaching']:
            status,h,body=request(p);assert status==200 and "frame-ancestors 'self'" in h['Content-Security-Policy'] and b'embedded.js' in body
        result['checks']['same_origin_embedding_http_headers']='pass'
        # Real browser with direct navigation only. A blocked browser is explicitly not a pass.
        try:
            from playwright.sync_api import sync_playwright
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
                try:
                    page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                    response=page.goto(base,timeout=8000);assert response and response.ok
                    page.locator('#credential').fill(member);page.locator('#enter').click();page.locator('#app').wait_for(state='visible',timeout=8000)
                    page.get_by_text('T1 企业经营驾驶舱').wait_for(timeout=8000);result['checks']['native_browser_login']='pass'
                    for tab in ('governance','ai','teaching'):
                        page.locator(f'nav [data-page="{tab}"]').click();frame=page.frame_locator('#moduleFrame')
                        frame.locator('#login').wait_for(state='hidden',timeout=8000)
                        assert frame.locator('#key').input_value()==member
                        result['checks'][f'native_embed_{tab}']='pass'
                    assert not errors,errors
                    page.locator('nav [data-page="home"]').click();page.screenshot(path=str(ROOT/'evidence/deploy-native-440.png'),full_page=True)
                finally:browser.close()
        except Exception as e:
            result['native_browser_blocker']=str(e)[:1200]
            result['checks'].setdefault('native_browser_login','not_passed')
        # Use actual HTTP approval, settlement and a persisted restart in deployment configuration.
        for t in c['teams']:
            ceo=t['members'][0]['token'];v=read('/api/state',ceo);v=read('/api/action',ceo,{'action':'propose','revision':v['team']['revision'],'reason':'部署验收季度'});h=v['team']['proposal']['hash']
            for m in t['members']:read('/api/action',m['token'],{'action':'vote','hash':h,'approve':True})
            read('/api/action',ceo,{'action':'submit','hash':h})
        rev=read('/api/state',host)['rev'];v=read('/api/action',host,{'action':'settle','rev':rev});assert v['period']==1
        result['checks']['64_votes_8_submissions_1_quarter']='pass'
        stop(proc);proc=launch();ready(proc);w=read('/api/workspace',member);assert w['period']==1 and w['parameterHash']==parameter_hash
        result['checks']['restart_same_profile_and_credentials']='pass'
        stop(proc)
        wrong=pathlib.Path(d)/'different-profile.json';other=json.loads(PROFILE.read_text());other['changes'][0]['value']=20;wrong.write_text(json.dumps(other));proc=launch({**env,'DAYUN_CALIBRATION_PROFILE':str(wrong)});out=proc.communicate(timeout=10)[0];assert proc.returncode!=0 and '禁止覆盖历史参数' in out
        result['checks']['reject_mismatched_profile_existing_season']='pass'
        assert not (data/'server.lock').exists()
        proc=launch();ready(proc);assert read('/api/workspace',member)['parameterHash']==parameter_hash;assert read('/api/state',host)['period']==1
        result['checks']['original_season_unchanged_after_rejected_launch']='pass'
    finally:stop(proc)
    (ROOT/'evidence/deployment-smoke-440.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    print(json.dumps(result,ensure_ascii=False,indent=2))
