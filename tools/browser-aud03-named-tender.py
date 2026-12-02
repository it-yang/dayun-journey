"""AUD03: native named commute bid, award, delivery, private history and fastbus reconciliation.
Run against a disposable teaching fixture; not a real customer or production season.
"""
import json, os, pathlib, subprocess, tempfile, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parents[1]
FIXTURE = r"""
const fs=require('node:fs'),path=require('node:path');
const c=structuredClone(require('./config/league.json'));
c.years=5;c.gates.enterprise_commute=1;c.gates.fastbus=1;
c.namedTenderPolicy=structuredClone(require('./config/named-tender-policy.example.json'));
const dir=process.env.DAYUN_GOV_DIR;
if(!dir)throw Error('temporary fixture directory required');
const app=require('./governance-server').createGovernanceServer({config:c,savePath:path.join(dir,'season.json'),journalMode:true});
app.server.listen(0,'127.0.0.1',()=>{const f=path.join(dir,'ready.json');fs.writeFileSync(f+'.tmp',JSON.stringify({port:app.server.address().port,credentials:app.credentials}),{mode:0o600});fs.renameSync(f+'.tmp',f);});
"""
with tempfile.TemporaryDirectory(prefix="dayun-aud03-") as td, sync_playwright() as pw:
    proc = subprocess.Popen(["node", "-e", FIXTURE], cwd=ROOT,
                            env={**os.environ, "DAYUN_GOV_DIR":td},
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(300):
            if proc.poll() is not None:
                raise RuntimeError("fixture startup failed")
            try:
                ready=json.loads((pathlib.Path(td)/"ready.json").read_text())
                break
            except (FileNotFoundError,json.JSONDecodeError):
                time.sleep(.05)
        else:
            raise RuntimeError("fixture readiness timeout")
        base="http://127.0.0.1:"+str(ready["port"])
        c=ready["credentials"]
        host=c["host"]
        team=c["teams"][0]
        ceo=team["members"][0]["token"]
        cmo=next(m["token"] for m in team["members"] if m["role"]=="CMO")
        cfo=next(m["token"] for m in team["members"] if m["role"]=="CFO")
        other=c["teams"][1]["members"][0]["token"]
        def req(path,key,body=None,status=200):
            q=urllib.request.Request(base+path,
                data=json.dumps(body).encode() if body is not None else None,
                headers={"authorization":"Bearer "+key,"content-type":"application/json"})
            try:
                with urllib.request.urlopen(q,timeout=60) as r:
                    code=r.status;v=json.load(r)
            except urllib.error.HTTPError as e:
                code=e.code;v=json.load(e)
            assert code==status,(path,code,status,v.get("error"))
            return v
        def settle():
            for t in c["teams"]:
                k=t["members"][0]["token"];v=req("/api/state",k)
                v=req("/api/action",k,{"action":"propose","revision":v["team"]["revision"],"reason":"具名客户原生验收"})
                h=v["team"]["proposal"]["hash"]
                for m in t["members"][:5]:
                    req("/api/action",m["token"],{"action":"vote","hash":h,"approve":True})
                req("/api/action",k,{"action":"submit","hash":h})
            req("/api/action",host,{"action":"settle","rev":req("/api/state",host)["rev"]})
        browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),
                                   args=["--no-sandbox","--disable-dev-shm-usage"])
        try:
            page=browser.new_page(viewport={"width":1440,"height":1000})
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            def login(key):
                assert page.goto(base+"/governance").ok
                page.locator("#key").fill(key)
                page.locator("#enter").click()
                expect(page.locator("#login")).to_be_hidden()
            price='[data-field="customerBids"][data-key="east"][data-part="price"]'
            years='[data-field="customerBids"][data-key="east"][data-part="years"]'
            login(cfo)
            expect(page.locator(price)).to_have_count(0)
            login(cmo)
            expect(page.locator(price)).to_be_visible()
            page.locator(price).fill("2000")
            page.locator(years).fill("2")
            with page.expect_response(lambda r:r.url==base+"/api/action" and r.request.method=="POST",timeout=60000) as res:
                page.locator('[data-act="edit"]').click()
            assert res.value.status==200,res.value.json().get("error")
            assert req("/api/state",cmo)["team"]["draft"]["customerBids"]["east"]=={"price":2000,"years":2}
            assert "east" not in req("/api/state",other)["team"]["draft"].get("customerBids",{})
            settle()
            login(ceo)
            expect(page.get_by_role("heading",name="本季度中标（次期生效）",exact=True)).to_be_visible()
            expect(page.get_by_role("row").filter(has_text="东泽装备集团").filter(has_text="2000")).to_have_count(1)
            h=req("/api/workspace",ceo)["own"]["namedTenderHistory"]
            assert h["status"]=="verified" and len(h["periods"])==1
            a=h["periods"][0]["awards"]
            assert len(a)==1 and a[0]["price"]==2000 and a[0]["start"]==2 and a[0]["end"]==9
            assert h["periods"][0]["namedUnits"]==0
            login(other)
            expect(page.locator(price)).to_be_disabled()
            assert req("/api/workspace",other)["own"]["namedTenderHistory"]["periods"][0]["awards"]==[]
            settle()
            login(ceo)
            expect(page.get_by_role("heading",name="本组具名通勤合同履约",exact=True)).to_be_visible()
            expect(page.get_by_role("row").filter(has_text="东泽装备集团")).to_have_count(1)
            own=req("/api/workspace",ceo)["own"]
            h=own["namedTenderHistory"];d=h["periods"][1]["deliveries"]
            assert h["status"]=="verified" and len(d)==1 and d[0]["delivered"]==15 and d[0]["price"]==2000
            assert d[0]["revenueYuan"]==30000 and d[0]["penaltyWan"]==0
            assert h["periods"][1]["namedRevenueWan"]==3
            rival=req("/api/workspace",other)["own"]["namedTenderHistory"]
            assert all(not p["awards"] and not p["deliveries"] for p in rival["periods"])
            row=req("/api/state",ceo)["team"]["history"][-1]["row"]
            assert row["financialCloseAudit"]["status"]=="reconciled"
            assert abs(row["gmv"]-row["supplier"]-row["statements"]["incomeStatement"]["revenue"])<=.011
            market=req("/api/workspace",host)["marketReleaseReview"]
            assert market["status"]=="verified" and not market["issues"]
            assert next(b for b in market["businesses"] if b["id"]=="fastbus")["revenuePolicy"]=="ticket_gross"
            assert not errors,errors
            print(json.dumps({"status":"PASS","nativeBrowser":True,"settledQuarters":2,"teams":8,
                "bidSave":True,"roleRestriction":True,"nextQuarterAward":True,"lockedPriceDelivery":True,
                "privateHistory":True,"fastbusTicketPolicy":True,"financialReconciliation":True,"pageErrors":0},ensure_ascii=False))
        finally:
            browser.close()
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)
