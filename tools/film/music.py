# An original, quiet bed: warm pad, plucked arpeggio, soft bass. No samples.
import numpy as np, sys, wave
D=float(sys.argv[1]); sr=48000; n=int(D*sr); L=np.zeros(n+sr*6); R=np.zeros(n+sr*6); rng=np.random.default_rng(4)
f=lambda m:440*2**((m-69)/12); bpm=84; b=60/bpm; bar=4*b
ch=[(50,[62,66,69,73]),(47,[62,66,69,71]),(43,[62,67,71,74]),(45,[61,64,69,73])]
def add(x,t,pan,g):
    i=int(t*sr); x=x[:max(0,len(L)-i)]; L[i:i+len(x)]+=x*g*np.cos(pan*np.pi/2); R[i:i+len(x)]+=x*g*np.sin(pan*np.pi/2)
nb=int(np.ceil(D/bar))
for k in range(nb):
    root,ns=ch[k%4]; t0=k*bar; T=np.arange(int((bar+1.6)*sr))/sr; env=np.minimum(1,T/1.3)*np.minimum(1,np.maximum(0,(bar+1.6-T)/1.6))
    for j,m in enumerate(ns):
        for det,p in((-.06,.25),(.06,.75)):
            w=2*np.pi*f(m+det-12)*T; add((np.sin(w)+.35*np.sin(2*w)+.12*np.sin(3*w))*env,t0,p,.05)
    if k>=2:
        tb=np.arange(int(b*3.4*sr))/sr; add(np.sin(2*np.pi*f(root-12)*tb)*np.exp(-tb*1.0)*np.minimum(1,tb/.02),t0,.5,.2)
        if k<nb-2: add(np.sin(2*np.pi*f(root-12)*tb)*np.exp(-tb*1.6)*np.minimum(1,tb/.02),t0+2.5*b,.5,.11)
    if k>=1 and k<nb-1:
        for s in range(8):
            m=ns[[0,2,1,3,2,1,3,2][s]]+12; ta=np.arange(int(1.8*sr))/sr; w=2*np.pi*f(m)*ta; x=(np.sin(w)+.4*np.sin(2*w)*np.exp(-ta*5)+.15*np.sin(4*w)*np.exp(-ta*11))*np.exp(-ta*3.2)*np.minimum(1,ta/.004); add(x,t0+s*b/2,.3+.4*(s%2),(.06+.012*rng.random())*min(1,.6+k*.08))
    if k>=4 and k<nb-2:
        for q in range(4):
            tk=np.arange(int(.22*sr))/sr; add(np.sin(2*np.pi*(46*tk+22*(1-np.exp(-tk*38))/38*2.2))*np.exp(-tk*16),t0+q*b,.5,.17)
for d,g in((.27,.22),(.41,.15),(.63,.09)):
    i=int(d*sr); l=L.copy(); L[i:]+=R[:-i]*g; R[i:]+=l[:-i]*g
L=L[:n];R=R[:n]; e=np.minimum(1,np.arange(n)/sr/.6)*np.minimum(1,(D-np.arange(n)/sr)/3.2); S=np.stack([L*e,R*e],1); S=np.tanh(S/np.abs(S).max()*1.15)*.7
w=wave.open('music.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes((S*32767).astype('<i2').tobytes())
