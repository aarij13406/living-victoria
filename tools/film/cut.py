import subprocess
S=[('open',5.5),('empress',4.5),('parliament',4.5),('bridge',4),('wharf',3.5),('uvec',11.2),('tour',6),('bus',8.5),('ferry',4),('camera',5),('wildlife',5),('light',7),('snow',4),('region',5.5),('end',6)]; X=.4
a=[];f='';
for i,(n,d) in enumerate(S): a+=['-i',f'raw/{n}.mp4']; f+=f'[{i}]trim=duration={d},setpts=PTS-STARTPTS,settb=1/30,fps=30,format=yuv420p[v{i}];'
t=S[0][1]; p='v0'
for i in range(1,len(S)): f+=f'[{p}][v{i}]xfade=transition=fade:duration={X}:offset={t-X:.3f}[x{i}];'; p=f'x{i}'; t+=S[i][1]-X
f+=f'[{p}]fade=t=out:st={t-.6:.2f}:d=0.6[v]'
print('length',t); subprocess.run(['python3','music.py',str(t)],check=True)
subprocess.run(['ffmpeg','-y','-loglevel','error',*a,'-i','music.wav','-filter_complex',f,'-map','[v]','-map',f'{len(S)}:a','-c:v','libx264','-preset','medium','-crf','17','-maxrate','24M','-bufsize','48M','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-c:a','aac','-b:a','192k','-movflags','+faststart','-shortest','Living Victoria launch film.mp4'],check=True)
