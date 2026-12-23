# Original hot-jazz tune and cartoon sound effects, synthesised from scratch.
import numpy as np, sys, subprocess, os, json
from scipy.signal import butter, sosfilt, fftconvolve, lfilter
SR=44100; BPM=160; B=60/BPM; rng=np.random.default_rng(3)
def flt(x,kind,f,o=2): return sosfilt(butter(o,f,kind,fs=SR,output='sos'),x)
def T(d): return np.arange(int(d*SR))/SR
def env(n,a,r):
    e=np.ones(n); a=min(int(a*SR),n//2); r=min(int(r*SR),n-a); 
    if a: e[:a]=np.linspace(0,1,a)
    if r: e[-r:]*=np.linspace(1,0,r)**1.5
    return e
hz=lambda m:440*2**((m-69)/12)
def ks(m,d,br=.5,dec=.996):   # plucked string
    f=hz(m); N=SR/f; Ni=int(N); n=int(d*SR); x=np.zeros(n); ex=rng.uniform(-1,1,Ni); ex=flt(np.r_[ex,ex],'low',min(9000,1500+br*7000))[Ni:]; x[:Ni]=ex[:n]
    fr=N-Ni; b=np.zeros(1); a=np.zeros(Ni+3); a[0]=1; a[Ni]=-dec*.5*(1-fr); a[Ni+1]=-dec*.5; a[Ni+2]=-dec*.5*fr
    return lfilter([1],a,x)*env(n,.001,.03)
def piano(m,d,v=1):
    n=int((d+.25)*SR); t=np.arange(n)/SR; f=hz(m); y=np.zeros(n)
    for k in range(1,11):
        fk=f*k*np.sqrt(1+.0006*k*k)
        if fk>9000: break
        for det in(-.6,.7): y+=np.sin(2*np.pi*(fk+det*k*.35)*t+k)*(1/k**1.15)*np.exp(-t*(1.6+k*.9)*(f/260)**.4)
    y+=flt(rng.standard_normal(n),'band',[700,2600])*np.exp(-t*90)*.6
    return y*env(n,.002,.12)*v*.35
def reed(m,d,v=1,vib=5.6,scoop=.0,growl=0):   # clarinet
    n=int(d*SR); t=np.arange(n)/SR; vd=np.clip((t-.12)/.2,0,1)*.0065; f=hz(m)*(1+vd*np.sin(2*np.pi*vib*t))*2**(-scoop*np.exp(-t*28)/12); ph=2*np.pi*np.cumsum(f)/SR
    br=.55+.45*np.clip(t/.05,0,1); y=np.zeros(n)
    for k,a in((1,1),(2,.09),(3,.62*1),(4,.08),(5,.34),(6,.07),(7,.2),(9,.12),(11,.06)):
        if hz(m)*k<9500: y+=a*br**(k*.35)*np.sin(k*ph)
    if growl: y*=1+growl*np.sin(2*np.pi*31*t)
    y+=flt(rng.standard_normal(n),'band',[1800,6000])*.03
    return y*env(n,.018,.045)*v*.4
def brass(m,d,v=1,mute=1,fall=0,glide=0):
    n=int(d*SR); t=np.arange(n)/SR; f=hz(m)*(1+.006*np.sin(2*np.pi*5.2*t)*np.clip((t-.15)/.2,0,1)); f=f*2**((-fall*np.clip((t-d*.45)/(d*.55+1e-6),0,1)**1.6 - glide*np.exp(-t*16))/12); ph=2*np.pi*np.cumsum(f)/SR
    e=np.clip(t/.03,0,1)*(.72+.28*np.exp(-t*9)); y=np.zeros(n)
    for k in range(1,22):
        if hz(m)*k>9500: break
        y+=np.sin(k*ph)/k**.75*e**(1+k*.16)
    if mute:   # wah: a moving formant
        lo=flt(y,'band',[700,1300]); hi=flt(y,'band',[1500,3200]); w=np.clip(.25+.75*np.sin(np.pi*np.clip(t/(d*.9),0,1)),0,1); y=lo*(1-w*.5)+hi*w*1.3+y*.12
    return np.tanh(y*.55)*env(n,.008,.05)*v*.55
def tuba(m,d,v=1):
    n=int(d*SR); t=np.arange(n)/SR; f=hz(m)*(1+.03*np.exp(-t*50)); ph=2*np.pi*np.cumsum(f)/SR; y=sum(np.sin(k*ph)*a for k,a in((1,1),(2,.7),(3,.42),(4,.24),(5,.14),(6,.08),(7,.05)))
    return np.tanh(y*.8)*env(n,.014,.07)*(.65+.35*np.exp(-t*7))*v*.6
def nz(d): return rng.standard_normal(int(d*SR))
def kick(v=1): t=T(.22); return np.sin(2*np.pi*(52*t+38*(1-np.exp(-t*38))/38*2.2))*np.exp(-t*17)*v*.9
def brush(v=1): t=T(.16); return flt(nz(.16),'band',[1800,7500])*np.exp(-t*21)*np.clip(t/.008,0,1)*v*.5
def snare(v=1): t=T(.17); return (flt(nz(.17),'band',[1200,7000])*np.exp(-t*26)*.7+np.sin(2*np.pi*190*t)*np.exp(-t*35)*.5)*v*.7
def cym(d=.09,v=1): t=T(max(d*3,.1)); x=sum(np.sign(np.sin(2*np.pi*f*t)) for f in(3170,4233,5411,6277,7919)); return flt(x+nz(len(t)/SR)[:len(t)]*1.5,'high',4200)*np.exp(-t/d*1.6)*v*.09
def block(f=900,v=1): t=T(.09); return (np.sin(2*np.pi*f*t)+.5*np.sin(2*np.pi*f*1.51*t))*np.exp(-t*60)*v*.5
def bell(v=1,f=560): t=T(.25); return flt(np.sign(np.sin(2*np.pi*f*t))+np.sign(np.sin(2*np.pi*f*1.48*t)),'band',[500,3500])*np.exp(-t*17)*v*.22
def add(buf,x,t,g=1):
    i=int(t*SR); n=len(buf); idx=(np.arange(len(x))+i)%n; np.add.at(buf,idx,x*g)   # wraps, so the loop has no seam
sw=lambda e:(e//2)*1.0+(2/3 if e%2 else 0)   # swung eighths, in beats
N={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def mid(s): a=N[s[0]]; i=1
def mid(s):
    a=N[s[0]]; i=1
    while s[i] in '#b': a+=1 if s[i]=='#' else -1; i+=1
    return a+12*(int(s[i:])+1)
CH={'Dm':(38,[62,65,69]),'A7':(33,[61,64,67]),'Gm':(43,[62,67,70]),'Bb7':(34,[62,65,68]),'F':(41,[60,65,69]),'C7':(36,[60,64,70]),'D7':(38,[60,66,69]),'Gm6':(43,[62,64,70]),'E7':(40,[62,64,68]),'D':(38,[62,66,69]),'G':(43,[62,67,71])}
A1=['Dm','Dm','Gm','Dm','Bb7','A7','Dm','A7'];A2=A1[:7]+['Dm'];BB=['F','C7','F','D7','Gm','Gm6','E7','A7']
form=A1+A2+BB+A2
mA='''. A4 D5 F5 . E5 D5 -
A4 - . G#4 A4 - . .
. Bb4 D5 G5 . F5 D5 -
A4 - . G#4 A4 - D5 -
F5 - F5 E5 F5 - D5 Bb4
E5 - E5 D#5 E5 - C#5 A4
D5 F5 A5 - F5 - D5 -'''.split('\n')
t1='C#5 - A4 - E4 F4 G4 G#4'; t2='D5 - - - . A4 C#5 E5'; t3='D5 - D6 - . . . .'
mB='''C5 - A4 - F4 - A4 C5
Bb4 - - G4 Bb4 - - .
A4 - C5 - F5 - E5 D5
C5 - - A4 F#4 - - .
. G4 Bb4 D5 G5 - F5 D5
E5 - D5 - Bb4 - G4 -
B4 - D5 - G#5 - E5 D5
C#5 E5 G5 A5 - - - .'''.split('\n')
mel=mA+[t1]+mA+[t2]+mB+mA+[t3]
def notes(lines):
    toks=[x for l in lines for x in l.split()]; i=0; out=[]
    while i<len(toks):
        if toks[i] in '.-': i+=1; continue
        j=i+1
        while j<len(toks) and toks[j]=='-': j+=1
        out.append((i,j,mid(toks[i]))); i=j
    return out
def room(x,wet=.18,d=.55):
    n=int(d*SR); ir=flt(rng.standard_normal(n)*np.exp(-np.arange(n)/SR*9),'band',[250,4500]); ir/=np.sqrt((ir**2).sum()); L=len(x); y=fftconvolve(np.r_[x,x],ir)[L:2*L]; return x+wet*y
def old(x,lo=95,hi=6800,dr=1.3): x2=np.r_[x,x]; y=flt(flt(x2,'high',lo),'low',hi)[len(x):]; y=y/np.abs(y).max(); return np.tanh(y*dr)/np.tanh(dr)
bars=len(form); L=int(bars*4*B*SR); rh=np.zeros(L); cl=np.zeros(L); hn=np.zeros(L)
for b,c in enumerate(form):
    root,tr=CH[c]; t0=b*4*B; nx=CH[form[(b+1)%bars]][0]; fifth=root+7 if root+7<=45 else root-5
    line=[root,None,fifth,None]
    if b%4==3: line=[root,root+4 if c in('A7','D7','C7','E7') else root+3,fifth,nx+(1 if nx<fifth else -1)]
    if b%8==5: line=[root+12,root+7,root+4,root+2]
    for k,m in enumerate(line):
        if m: add(rh,tuba(m,B*(.82 if line[1] is None else .6)),t0+k*B,.62)
    for k in range(4):
        jit=rng.normal(0,.004)
        if k%2==0: add(rh,piano(root+12,.18,.9),t0+k*B,.42); add(rh,kick(),t0+k*B,.55)
        else:
            for m in tr: add(rh,piano(m+rng.choice([0,0,12]),.12,.8),t0+k*B+jit,.34)
            add(rh,snare(.8),t0+k*B,.42); add(rh,cym(.05),t0+k*B,.8)
        for q,(e,v) in enumerate(((0,.9 if k%2 else .55),(1,.42))):
            for i,m in enumerate(tr+[tr[0]+12]): add(rh,ks(m,.17 if k%2 else .11,.75,.985),t0+(k+(2/3 if e else 0))*B+i*.006,.16*v)
        add(rh,brush(.55),t0+(k+2/3)*B,.4)
    if b%8==7:
        for e in range(8): add(rh,snare(.5+.07*e),t0+sw(e)*B,.42)
    if b%8==0: add(rh,cym(.5),t0,1.1)
    # horn section: stabs that answer the tune, with a slide trombone underneath
    hit=[(1,.33,0),(3+2/3,.6,0)] if b%2==0 else [(1+2/3,.33,0),(3,.9,4)]
    if 16<=b<24: hit=[(0,1.6,0),(2,1.7,0)]
    for (bt,d,fl) in hit:
        for i,m in enumerate(tr): add(hn,brass(m+(12 if i==0 else 0),d*B,.8,1,fl),t0+bt*B,.3)
    if b%4==1: add(hn,brass(root+19,1.7*B,1,0,0,7),t0+2*B,.33)
    if b%4==3: add(hn,brass(root+24,1.1*B,1,0,9,3),t0+2*B,.33)
    for bt in((0,1.5) if b%2 else (0,2,2+2/3)): add(hn,bell(.8),t0+bt*B,.35)
    add(hn,cym(.12),t0+B,.8);add(hn,cym(.12),t0+3*B,.8)
for i,j,m in notes(mel):
    d=(sw(j)-sw(i))*B; add(cl,reed(m,max(.09,d*.93),1,5.6,1.2 if j-i>1 else .4,.0),sw(i)*B,.8)
    if i>=24*8 or 8*8<=i<16*8: # second player joins in thirds the later times round
        sc=[2,4,5,7,9,10,1]; pc=m%12; lo=m-3 if (m-3)%12 in sc else m-4; add(cl,brass(lo,max(.09,d*.85),.7,1),sw(i)*B+.008,.42)
cr=np.zeros(L); 
for _ in range(260): i=rng.integers(0,L-60); cr[i:i+rng.integers(2,18)]+=rng.normal(0,.5)*rng.random()**3
rh=room(rh,.12); cl=room(cl,.2); hn=room(hn,.16)
out=sys.argv[1]
def wav(name,x,br='88k'):
    x=(np.clip(x,-1,1)*32767).astype(np.int16).tobytes(); subprocess.run(['ffmpeg','-v','error','-y','-f','s16le','-ar',str(SR),'-ac','1','-i','-','-b:a',br,name],input=x,check=True)
PRE=int(.5*SR)
for n,x,g in(('rhythm',old(rh)+.02*old(cr,300,7000,1),.62),('lead',old(cl,180,6000,1.2),.5),('horns',old(hn,140,6200),.42)): x=x*g; wav(f'{out}/{n}.mp3',np.r_[x[-PRE:],x,x[:PRE]]); print(n,round(20*np.log10(np.sqrt((x**2).mean())),1))
# ---------- sound effects ----------
S={}
def slide(f0,f1,d,v=1,cv=1.0,vib=0):
    t=T(d); f=f0*(f1/f0)**((t/d)**cv)*(1+vib*np.sin(2*np.pi*14*t)); ph=2*np.pi*np.cumsum(f)/SR; return (np.sin(ph)+.12*np.sin(2*ph)+flt(nz(d),'band',[1500,5000])[:len(t)]*.04)*env(len(t),.012,.04)*v
def boing(f,d=.5,v=1,r=17): t=T(d); fr=f*(1+.35*np.exp(-t*5)*np.sin(2*np.pi*r*t)); ph=2*np.pi*np.cumsum(fr)/SR; return sum(np.sin(k*ph)/k for k in range(1,7))*np.exp(-t*7)*v*.5
def splash(d,v=1,lo=500,hi=5200): t=T(d); x=flt(nz(d),'band',[lo,hi]); m=1+.5*flt(nz(d),'low',18)*6; return x*np.clip(t/.01,0,1)*np.exp(-t*3.2/d)*np.clip(m,.2,2)*v*.5
def thud(f=70,d=.3,v=1): t=T(d); return np.sin(2*np.pi*(f*t+f*.9*(1-np.exp(-t*30))/30))*np.exp(-t*12)*v+flt(nz(d),'low',900)*np.exp(-t*40)*.8*v
def clank(f=420,d=.3,v=1): t=T(d); return sum(np.sin(2*np.pi*f*r*t+i)*np.exp(-t*(14+i*6))/(1+i*.4) for i,r in enumerate((1,2.32,3.9,5.13,6.7)))*v*.4
def mixs(*p):
    n=max(int(t*SR)+len(x) for t,x in p); y=np.zeros(n)
    for t,x in p: i=int(t*SR); y[i:i+len(x)]+=x
    return y
wh=lambda d,a,b:flt(nz(d),'band',[a,b])*np.sin(np.pi*T(d)/d)**1.5
S['swish']=mixs((0,wh(.12,900,5000)*.5),(0,slide(300,900,.09,.25)))
S['hit']=mixs((0,clank(330,.16,.8)),(0,block(620,1)),(0,thud(120,.12,.7)))
S['hitbig']=mixs((0,boing(105,.4,1.1,22)),(0,thud(90,.25,1)),(0,block(420,.6)))
S['grab']=mixs((0,block(1200,.7)),(.02,boing(240,.3,.6,24)))
S['jump']=slide(330,820,.17,.45,.8); S['land']=thud(95,.12,.5); S['tumble']=mixs((0,slide(700,350,.2,.3,1,.12)),(0,wh(.25,600,3000)*.3))
S['hurt']=mixs((0,boing(190,.45,1,15)),(0,block(300,1)),(.05,slide(1000,260,.35,.4)))
S['button']=mixs(*[(i*.1*.8**i+i*.05,clank(1500+i*90,.12,.6*.75**i)) for i in range(5)])
S['sew']=mixs(*[(i*.06,slide(700+i*170,820+i*190,.07,.35)) for i in range(5)],(.32,clank(1760,.4,.4)))
S['creak']=sum(slide(180+i*31,420+i*44,.55,.25,1.4,.05) for i in range(3))*(1+.6*np.sign(np.sin(2*np.pi*38*T(.55))))*.6
S['knot']=mixs((0,wh(.16,1500,7000)*.9),(.13,block(500,1.2)),(.13,thud(80,.4,1.2)),(.14,cym(.5,3)),(.14,boing(130,.7,1,12)),(.2,slide(400,1500,.3,.35)))
S['swell']=slide(140,1250,1.5,.5,1.7,.02)*(1+.4*np.sin(2*np.pi*27*T(1.5)))
S['burst']=mixs((0,thud(48,.9,1.6)),(0,flt(nz(.12),'low',6000)*np.exp(-T(.12)*40)*1.4),(.03,splash(1.4,1.8)),(0,cym(.9,4)),(.1,slide(1500,180,.9,.35,.6,.05)))
S['slam']=mixs((0,thud(55,.5,1.6)),(0,clank(260,.35,.9)),(.02,splash(.35,.9))); S['rise']=slide(220,620,.45,.35,1.3); S['gurgle']=mixs(*[(i*.085,slide(170+(i*67)%130,330+(i*91)%170,.075,.6)) for i in range(7)])
S['jet']=mixs((0,splash(.5,1.4,700,6500)),(0,slide(900,300,.2,.2))); S['plip']=slide(520,1300,.06,.4); S['pop']=mixs((0,slide(420,1900,.07,.8)),(.03,splash(.18,.6,1500,7000)))
S['throw']=slide(420,1250,.28,.4,.6,.03); S['wave']=mixs((0,splash(2.2,1.5,150,2600)*np.sin(np.pi*T(2.2)/2.2)*2)); S['steam']=mixs((0,flt(nz(1.0),'high',2500)*env(int(SR*1.0),.05,.3)*.35),(0,(slide(1150,1240,1,.3)+slide(1450,1560,1,.25))))
S['hop']=boing(75,.35,1,9); S['stomp']=mixs((0,thud(42,.7,1.9)),(0,clank(180,.5,1.1)),(.02,splash(.4,.7))); S['stick']=block(1500,1.1); S['click']=block(880,.8)
def band(seq,d): return mixs(*[(t*B,f) for t,f in seq])
S['lose']=band([(0,brass(62,.5*B*1.6,1,1)),(1,brass(61,.8*B,1,1)),(2,brass(60,.8*B,1,1)),(3,brass(59,2.6*B,1,1,2)),(0,tuba(38,.8*B)),(1,tuba(37,.8*B)),(2,tuba(36,.8*B)),(3,tuba(35,2.4*B)),(3.1,cym(.8,2))],0)
W=[('D',0),('G',1),('A7',2),('D',3),('D',4),('G',5),('A7',6),('D',7)]; ws=[]
for c,b in W:
    root,tr=CH[c]
    for k in range(4):
        ws+= [((b*4+k),tuba(root if k==0 else root+7 if root<40 else root-5,B*.8)*.6)] if k%2==0 else [((b*4+k),piano(m+(0),.15)*.5) for m in tr]+[((b*4+k),snare(.4))]
wm='''D5 - F#5 A5 - F#5 D5 -
G5 - B5 - A5 G5 E5 -
C#5 E5 G5 - F#5 E5 C#5 -
D5 - - A4 D5 - - .
D5 - F#5 A5 - F#5 D5 -
G5 - B5 - D6 B5 G5 -
A5 - G5 - E5 - C#5 -
D5 - F#5 - D6 - - -'''.split('\n')
for i,j,m in notes(wm): d=(sw(j)-sw(i))*B; ws+=[(sw(i),reed(m,d*.93)*.9),(sw(i)+.01,brass(m-12 if m>76 else m-5 if False else m-12,d*.85,.8,1)*.5)]
ws+=[(31,cym(1,3))]; S['win']=mixs(*[(t*B,x) for t,x in ws])
off={};buf=[];p=0
for n,x in S.items():
    x=flt(flt(x,'high',50),'low',8500); x=x/np.abs(x).max()*(.9 if n not in('lose','win') else .8); off[n]=[round(p/SR,4),round(len(x)/SR,4)]; g=np.zeros(int(.12*SR)); buf+=[x,g]; p+=len(x)+len(g)
wav(f'{out}/sfx.mp3',np.concatenate(buf),'96k'); json.dump(off,open(f'{out}/sfx.json','w')); print(off)
