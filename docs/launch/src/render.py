import subprocess, os
from playwright.sync_api import sync_playwright
FPS=30
ALL=[('a',0,2),('b',2,4),('c',4,6.5),('d',6.5,9),('e',9,12)]
import sys
ONLY=sys.argv[1:]
SCENES=[x for x in ALL if not ONLY or x[0] in ONLY]
enc=['-c:v','libx264','-crf','18','-preset','veryfast','-pix_fmt','yuv420p','-r','30']
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1920,'height':1080})
    pg.goto('file:///home/claude/video/video.html'); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(600)
    for name,a,z in SCENES:
        tmp=f'scene_{name}.part.mp4'
        ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','-',*enc,'-f','mp4',tmp],stdin=subprocess.PIPE)
        for f in range(round(a*FPS), round(z*FPS)):
            pg.evaluate(f"render({f/FPS})")
            ff.stdin.write(pg.screenshot(type='jpeg', quality=92))
        ff.stdin.close()
        if ff.wait()==0: os.replace(tmp,f'scene_{name}.mp4')
        print(name,'done',flush=True)
    b.close()
with open('list.txt','w') as f:
    for n,_,_ in ALL: f.write(f"file 'scene_{n}.mp4'\n")
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i','list.txt','-c','copy','-movflags','+faststart','tokencast-launch.part.mp4'],check=True)
os.replace('tokencast-launch.part.mp4','tokencast-launch.mp4')
