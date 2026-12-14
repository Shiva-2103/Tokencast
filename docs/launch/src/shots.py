import sys
from playwright.sync_api import sync_playwright
PAGE=sys.argv[1]
ts=[float(x) for x in sys.argv[2:]]
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1920,'height':1080}); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file:///home/claude/video/'+PAGE); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(500)
    for t in ts:
        pg.evaluate(f"render({t})"); pg.screenshot(path=f'/tmp/v_{t}.jpg', type='jpeg', quality=85)
    print(errs, pg.evaluate("[...document.fonts].filter(f=>f.status=='loaded').map(f=>f.family+f.weight).join(',')"))
    b.close()
