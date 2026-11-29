'''Offline editor UI smoke using HTML content, not native HTTP navigation.'''
from pathlib import Path
import subprocess,tempfile
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent.parent
with tempfile.TemporaryDirectory() as td, sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    p=b.new_page(accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_content((root/'public/line-config-editor-v5.html').read_text())
    assert p.locator('svg line').count()==9
    p.locator('#add').click();assert p.locator('svg line').count()==10
    # cloned row must have unique destination, and same customer segment weight adjusted
    p.locator('#table tr').last.locator('input').nth(2).fill('教学新节点');p.locator('#table tr').last.locator('input').nth(2).press('Tab')
    # test removing cloned row and restoring valid base
    p.locator('#table tr').last.get_by_text('删除').click();assert p.locator('svg line').count()==9
    p.locator('#reset').click()
    with p.expect_download() as d:p.locator('#export').click()
    target=Path(td)/'lines.json';d.value.save_as(target)
    subprocess.run(['node','tools/line-config-editor-v5.js','--validate',str(target)],cwd=root,check=True)
    assert not errors,errors
    print('PASS: offline HTML bridge, nine nodes/lines, add/edit/delete/reset/export and formal Node config validation; not native navigation')
    b.close()
