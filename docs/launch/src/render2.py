import subprocess, os, sys
from playwright.sync_api import sync_playwright
PAGE, OUT = 'community.html', 'tokencast-community'
ALL=[('1',0,3.5),('2',3.5,7),('3',7,10.5),('4',10.5,15),('5',15,18.5),('6',18.5,22),('7',22,25.5)]
ONLY=sys.argv[1:]; SCENES=[x for x in ALL if not ONLY or x[0] in ONLY]
enc=['-c:v','libx264','-crf','18','-preset','veryfast','-pix_fmt','yuv420p','-r','30']
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1920,'height':1080})
    pg.goto('file:///home/claude/video/'+PAGE); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(600)
    for name,a,z in SCENES:
        tmp=f'c_{name}.part.mp4'
        ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','-',*enc,'-f','mp4',tmp],stdin=subprocess.PIPE)
        for f in range(round(a*30), round(z*30)):
            pg.evaluate(f"render({f/30})"); ff.stdin.write(pg.screenshot(type='jpeg', quality=92))
        ff.stdin.close()
        if ff.wait()==0: os.replace(tmp,f'c_{name}.mp4')
        print(name,'done',flush=True)
    b.close()
with open('clist.txt','w') as f:
    for n,_,_ in ALL: f.write(f"file 'c_{n}.mp4'\n")
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i','clist.txt','-c','copy','-movflags','+faststart',OUT+'.part.mp4'],check=True)
os.replace(OUT+'.part.mp4',OUT+'.mp4')
