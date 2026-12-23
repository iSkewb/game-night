# Paints the street in watercolour: every shape is a wash with pigment pooled at its edges, on toothy paper.
import numpy as np, cv2, sys
from PIL import Image, ImageDraw, ImageFont
cv2.setNumThreads(4)
W,H=2120,1080
rng=np.random.default_rng(7)
def noise(w,h,s,seed):
    r=np.random.default_rng(seed); out=np.zeros((h,w),np.float32); amp=1;tot=0
    for o in range(4):
        n=r.standard_normal((max(2,int(h/s)+3),max(2,int(w/s)+3))).astype(np.float32)
        out+=amp*cv2.resize(n,(w,h),interpolation=cv2.INTER_CUBIC); tot+=amp; amp*=.55; s=max(2,s/2.1)
    return out/tot
LOW=noise(W,H,170,1); MID=noise(W,H,34,2); GR=noise(W,H,3,3)
DX=noise(W,H,46,4); DY=noise(W,H,46,5); DX2=noise(W,H,9,6); DY2=noise(W,H,9,8)
def hexc(c): c=c.lstrip('#'); return np.array([int(c[i:i+2],16) for i in (0,2,4)],np.float32)/255
class Layer:
    def __init__(s,base=None):
        s.rgb=np.zeros((H,W,3),np.float32); s.a=np.zeros((H,W),np.float32)
        if base is not None: s.rgb[:]=hexc(base); s.a[:]=1
    def mask(s,polys):
        m=np.zeros((H,W),np.uint8)
        for p in polys: cv2.fillPoly(m,[np.round(np.array(p,np.float64)*16).astype(np.int32)],255,cv2.LINE_AA,4)
        return m
    def wash(s,polys,c,c2=None,wob=3.,edge=.5,mott=.10,op=1.,soft=0,cut=None,seed=0):
        if not isinstance(polys[0][0],(list,tuple,np.ndarray)): polys=[polys]
        allp=np.concatenate([np.array(p,np.float32) for p in polys]); pad=30+int(soft*3)
        x0,y0=np.maximum(np.floor(allp.min(0)-pad),0).astype(int); x1,y1=np.ceil(allp.max(0)+pad).astype(int); x1=min(W,x1);y1=min(H,y1)
        if x1<=x0 or y1<=y0: return
        m=s.mask(polys)[y0:y1,x0:x1].astype(np.float32)/255
        h,w=m.shape; gy,gx=np.mgrid[0:h,0:w].astype(np.float32); sl=np.s_[y0:y1,x0:x1]
        sh=(seed*37)%200
        m=cv2.remap(m,gx+wob*np.roll(DX,sh,1)[sl]*1.6+wob*.35*DX2[sl],gy+wob*np.roll(DY,sh,0)[sl]*1.6+wob*.35*DY2[sl],cv2.INTER_LINEAR)
        if soft: m=cv2.GaussianBlur(m,(0,0),soft)
        if cut is not None: m=m*(1-cut[sl])
        e=np.clip(m-cv2.GaussianBlur(m,(0,0),7),0,1)+.7*np.clip(m-cv2.GaussianBlur(m,(0,0),2.2),0,1)
        ca=hexc(c); cb=hexc(c2) if c2 else ca
        ph=np.array(polys[0],np.float32); t=np.clip((gy+y0-allp[:,1].min())/max(1,np.ptp(allp[:,1]))+.12*LOW[sl],0,1)[...,None]
        col=ca*(1-t)+cb*t
        d=1-edge*e+mott*np.roll(LOW,sh,1)[sl]+mott*.7*np.roll(MID,sh,0)[sl]-.035*np.clip(GR[sl],-1,2)
        # denser pigment also shifts toward its own hue
        col=np.clip(col,0.02,1)**np.clip(1+(1-d[...,None])*1.25,.4,3)
        A=(m*op)[...,None]; ba=s.a[sl][...,None]
        s.rgb[sl]=np.where(ba+A>0,(col*A+s.rgb[sl]*ba*(1-A))/np.maximum(ba+A*(1-ba),1e-4),s.rgb[sl])
        s.a[sl]=(A+ba*(1-A))[...,0]
    def glaze(s,polys,c,op=.4,**k):   # transparent shadow, multiplies
        if not isinstance(polys[0][0],(list,tuple,np.ndarray)): polys=[polys]
        m=s.mask(polys).astype(np.float32)/255; wob=k.get('wob',3)
        gy,gx=np.mgrid[0:H,0:W].astype(np.float32); m=cv2.remap(m,gx+wob*DX*1.6,gy+wob*DY*1.6,cv2.INTER_LINEAR)
        if k.get('soft'): m=cv2.GaussianBlur(m,(0,0),k['soft'])
        e=np.clip(m-cv2.GaussianBlur(m,(0,0),6),0,1)
        f=(m*op*(1+.8*e+.25*LOW+.15*MID))[...,None]
        s.rgb*=1-np.clip(f,0,1)*(1-hexc(c))
    def line(s,pts,c='#5b3d2c',w=2.6,op=.75,rough=1.2,close=False):
        p=np.array(pts,np.float64)
        if close: p=np.vstack([p,p[:1]])
        seg=np.hypot(*np.diff(p,axis=0).T); d=np.r_[0,np.cumsum(seg)]; n=max(2,int(d[-1]/5)); t=np.linspace(0,d[-1],n)
        x=np.interp(t,d,p[:,0]); y=np.interp(t,d,p[:,1]); r=np.random.default_rng(abs(int(p.sum()*7))%99999)
        k=np.convolve(r.standard_normal(n+20),np.ones(9)/9,'same')[10:10+n]*rough*2; k2=np.convolve(r.standard_normal(n+20),np.ones(9)/9,'same')[10:10+n]*rough*2
        x+=k;y+=k2; ww=w*(.75+.5*np.abs(np.sin(t/70+r.random()*9)))
        x0,y0=int(max(0,x.min()-8)),int(max(0,y.min()-8)); x1,y1=int(min(W,x.max()+8)),int(min(H,y.max()+8))
        if x1<=x0 or y1<=y0: return
        m=np.zeros(((y1-y0)*2,(x1-x0)*2),np.uint8)
        for i in range(n-1): cv2.line(m,(int((x[i]-x0)*32),int((y[i]-y0)*32)),(int((x[i+1]-x0)*32),int((y[i+1]-y0)*32)),255,max(1,int(round(ww[i]*2))),cv2.LINE_AA,4)
        m=cv2.resize(m,(x1-x0,y1-y0),interpolation=cv2.INTER_AREA).astype(np.float32)/255; sl=np.s_[y0:y1,x0:x1]
        A=(m*op*np.clip(1-.28*GR[sl],0.3,1))[...,None]; ba=s.a[sl][...,None]; s.rgb[sl]=s.rgb[sl]*(1-A)+hexc(c)*A; s.a[sl]=(ba+A*(1-ba))[...,0]
    def text(s,xy,t,size,c,font,op=.9,rot=0,arc=0):
        f=ImageFont.truetype(font,size); im=Image.new('L',(W,H)); d=ImageDraw.Draw(im); d.text(xy,t,font=f,fill=255,anchor='mm')
        if rot: im=im.rotate(rot,center=xy,resample=Image.BICUBIC)
        m=np.asarray(im).astype(np.float32)/255; gy,gx=np.mgrid[0:H,0:W].astype(np.float32); m=cv2.remap(m,gx+1.6*DX+DX2*.7,gy+1.6*DY+DY2*.7,cv2.INTER_LINEAR)
        A=(m*op*np.clip(1-.2*GR+.1*MID,.3,1))[...,None]; s.rgb=s.rgb*(1-A)+hexc(c)*A
    def save(s,name,alpha=True,q=88):
        rgb=np.clip(s.rgb+(GR*.012)[...,None],0,1); im=(rgb*255).astype(np.uint8)
        if alpha: im=np.dstack([im,(np.clip(s.a,0,1)*255).astype(np.uint8)])
        Image.fromarray(im).save(name,quality=q,method=4)
FONT='/tmp/ranchers.ttf'
def blob(cx,cy,rx,ry,n=40,j=.06,seed=1):
    r=np.random.default_rng(seed); a=np.linspace(0,2*np.pi,n,endpoint=False); k=1+j*np.convolve(np.tile(r.standard_normal(n),3),np.ones(5)/5,'same')[n:2*n]*2
    return np.c_[cx+rx*k*np.cos(a),cy+ry*k*np.sin(a)]
def bend(p,cx,amt):  # cartoon buildings lean and belly out
    p=np.array(p,np.float64); 
    # subdivide so the edges can curve
    q=[]
    for i in range(len(p)):
        a,b=p[i],p[(i+1)%len(p)]; n=max(1,int(np.hypot(*(b-a))/40))
        for k in range(n): q.append(a+(b-a)*k/n)
    q=np.array(q); u=(900-q[:,1])/800; q[:,0]+=amt*u*u*130+(q[:,0]-cx)*.10*np.sin(np.clip(u,0,1.2)*2.6); return q
def bl(pts,cx,amt):
    p=np.array(pts,np.float64); q=[]
    for i in range(len(p)-1):
        a,b=p[i],p[i+1]; n=max(1,int(np.hypot(*(b-a))/30))
        for k in range(n+1): q.append(a+(b-a)*k/n)
    q=np.array(q); u=(900-q[:,1])/800; q[:,0]+=amt*u*u*130+(q[:,0]-cx)*.10*np.sin(np.clip(u,0,1.2)*2.6); return q
R=lambda x,y,w,h:[(x,y),(x+w,y),(x+w,y+h),(x,y+h)]
out=sys.argv[1]
# ---------- sky ----------
s=Layer('#f6dfa6')
s.wash(R(-60,-60,W+120,760),'#e9a65a','#f8e6b8',edge=0,mott=.09)
for r,c,o in((330,'#f7c877',.55),(235,'#f9d68c',.6),(150,'#fdeebb',.95)): s.wash(blob(1010,330,r,r,60,.02,int(r)),c,op=o,edge=.35,wob=4)
for i in range(26):
    a=i*2*np.pi/26+.05; a2=a+.085; s.wash([(1010+390*np.cos(a),330+390*np.sin(a)),(1010+390*np.cos(a2),330+390*np.sin(a2)),(1010+1700*np.cos(a2+.03),330+1700*np.sin(a2+.03)),(1010+1700*np.cos(a-.03),330+1700*np.sin(a-.03))],'#fbe3a4',op=.34,edge=.25,wob=6,seed=i)
def cloud(x,y,k,c='#fbf0d2',op=.9,seed=0):
    ps=[blob(x+dx*k,y+dy*k,rx*k,ry*k,40,.05,seed+i) for i,(dx,dy,rx,ry) in enumerate([(-90,10,70,34),(-35,-18,66,52),(35,-26,76,60),(95,4,72,38),(0,20,150,24)])]
    s.wash(ps,c,'#eec98f',op=op,edge=.35,wob=5,seed=seed)
cloud(330,190,1.25,seed=3);cloud(1660,150,1.4,seed=9);cloud(1330,300,.7,op=.7,seed=5);cloud(690,95,.75,op=.75,seed=15)
s.save(out+'/sky.webp',False)
# ---------- far skyline ----------
f=Layer(); r=np.random.default_rng(21); x=-40; cols=['#d3a683','#c4a894','#b9ab97','#d8b27c','#bf9a8c']
i=0
while x<W+40:
    w=int(r.integers(90,170)); h=int(r.integers(230,480)); lean=float(r.uniform(-.35,.35)); y=900-h; c=cols[i%5]; cx=x+w/2
    kind=i%4
    pol=R(x,y,w,h+40)
    if kind==1: pol=[(x,y),(x+w*.2,y),(x+w*.2,y-50),(x+w*.8,y-50),(x+w*.8,y),(x+w,y),(x+w,940),(x,940)]
    if kind==3: pol=[(x,y),(cx-8,y-90),(cx,y-150),(cx+8,y-90),(x+w,y),(x+w,940),(x,940)]
    f.wash(bend(pol,cx,lean),c,'#ecd0a0',edge=.45,wob=4,op=.95,seed=i)
    for yy in range(int(y)+26,840,44):
        for xx in np.arange(x+16,x+w-22,30):
            if r.random()<.8: f.wash(bend(R(xx,yy,12,20),cx,lean),'#a57f6c' if r.random()<.75 else '#f6dc93',op=.6,wob=1.5,edge=.2,seed=i)
    if kind==2: # water tower
        for dx in(-26,26,0): f.line(bl([(cx+dx,y),(cx+dx*.8,y-46)],cx,lean),'#8c6650',4)
        f.wash(bend([(cx-34,y-46),(cx+34,y-46),(cx+30,y-108),(cx-30,y-108)],cx,lean),'#b98d63','#a87850',wob=3); f.wash(bend([(cx-40,y-104),(cx+40,y-104),(cx,y-142)],cx,lean),'#a26f55',wob=3)
    x+=w*r.uniform(.78,1.02); i+=1
f.save(out+'/far.webp')
# ---------- street ----------
g=Layer(); INK='#54382b'
def window(x,y,w,h,cx,am,kind=0,frame='#f0dcae'):
    g.wash(bend(R(x-7,y-7,w+14,h+14),cx,am),frame,wob=2,edge=.35); g.wash(bend(R(x,y,w,h),cx,am),'#5d6f73','#8fa39a',wob=2,edge=.4,seed=int(x)%17)
    if kind==1: g.wash(bend(R(x,y,w,h*.55),cx,am),'#e8c67c','#d8ab5c',wob=2)
    if kind==2: g.wash(bend([(x,y),(x+w*.45,y),(x+w*.1,y+h),(x,y+h)],cx,am),'#c97a62',wob=2,op=.9);g.wash(bend([(x+w,y),(x+w*.55,y),(x+w*.9,y+h),(x+w,y+h)],cx,am),'#c97a62',wob=2,op=.9)
    g.line(bl([(x,y+h/2),(x+w,y+h/2)],cx,am),'#f0dcae',5,.9,.5); g.line(bl([(x-7,y-7),(x+w+7,y-7),(x+w+7,y+h+7),(x-7,y+h+7),(x-7,y-7)],cx,am),INK,2.4,.7)
    g.wash(bend(R(x-14,y+h+6,w+28,11),cx,am),'#dcc08c',wob=2); g.line(bl([(x-14,y+h+17),(x+w+14,y+h+17)],cx,am),INK,3,.75)
def bricks(x,y,w,h,cx,am,c,n,seed):
    r=np.random.default_rng(seed)
    for _ in range(n):
        bx=x+r.random()*(w-34); by=y+int(r.random()*h/13)*13; g.wash(bend(R(bx,by,r.uniform(18,32),8),cx,am),c,op=r.uniform(.25,.55),wob=1.4,edge=.3,seed=int(bx)%19)
def building(x,w,top,c,c2,am,seed,cor='#e2c28a'):
    cx=x+w/2; g.wash(bend(R(x,top,w,880-top),cx,am),c,c2,edge=.55,wob=3,seed=seed); bricks(x+6,top+30,w-12,560,cx,am,INK if seed%2 else '#8d4f3d',int(w/5),seed)
    g.glaze(bend(R(x+w-46,top,46,880-top),cx,am),'#8a6f8d',.42,soft=5)
    g.wash(bend([(x-16,top-26),(x+w+16,top-26),(x+w+4,top+16),(x-4,top+16)],cx,am),cor,'#c99f63',wob=3); 
    for k in np.arange(x+4,x+w-10,30): g.wash(bend(R(k,top+14,13,20),cx,am),'#c99f63',wob=2)
    g.line(bl([(x-16,top-26),(x+w+16,top-26),(x+w+4,top+16),(x-4,top+16),(x-16,top-26)],cx,am),INK,3.4,.8); g.line(bl([(x,top+16),(x,880)],cx,am),INK,3.2,.7); g.line(bl([(x+w,top+16),(x+w,880)],cx,am),INK,4,.8)
    return cx
# gap between buildings lets the sun through around x=950-1130
cx=building(-60,430,250,'#c98a6b','#d9a884',-.35,3)
for yy in(320,470): 
    for k,xx in enumerate((20,130,240)): window(xx,yy,62,96,cx,-.35,(k+yy//150)%3)
c2=building(390,440,170,'#8fa596','#a9b59b',-.12,4)
for yy in(235,380,525):
    for k,xx in enumerate((425,525,632,735)): window(xx,yy,56,92,c2,-.12,(k*2+yy//145)%3)
# fire escape on the green building
for yy in(345,490):
    g.wash(bend(R(505,yy-4,214,12),c2,-.12),'#6b5350',wob=2)
    for xx in range(508,720,19): g.line(bl([(xx,yy-44),(xx,yy)],c2,-.12),INK,3,.8,.6)
    g.line(bl([(505,yy-45),(719,yy-45)],c2,-.12),INK,5,.85,.7)
g.line(bl([(560,345),(660,486)],c2,-.12),INK,6,.85,.6);g.line(bl([(586,345),(686,486)],c2,-.12),INK,6,.85,.6)
for k in range(9): g.line(bl([(560+k*11.6,350+k*16),(586+k*11.6,350+k*16)],c2,-.12),INK,4,.8,.5)
c3=building(1190,400,215,'#d6a45a','#e3bd7e',.14,6)
for yy in(280,425):
    for k,xx in enumerate((1225,1320,1415,1505)): window(xx,yy,54,92,c3,.14,(k+yy//145)%3)
c4=building(1610,560,120,'#8d7a90','#b09a9c',.36,5)
for yy in(190,340):
    for k,xx in enumerate((1650,1760,1870,1980)): window(xx,yy,66,100,c4,.36,(k*2+yy//150)%3)
# shop fronts
def shop(x,w,cx,am,body,a1,a2,sign,signc,textc):
    g.wash(bend(R(x,650,w,232),cx,am),body,wob=3); g.wash(bend(R(x+24,716,w*.5,118),cx,am),'#4f6468','#8aa39b',wob=2); g.wash(bend(R(x+w*.66,712,w*.22,170),cx,am),'#6b4a3a','#7d5642',wob=2); g.wash(bend(R(x+w*.69,728,w*.16,76),cx,am),'#6f8583',wob=2)
    g.wash(bend([(x+40,722),(x+80,722),(x+60,828),(x+30,828)],cx,am),'#dfe6cf',op=.35,wob=2,edge=.1)
    g.line(bl([(x+24,716),(x+24+w*.5,716),(x+24+w*.5,834),(x+24,834),(x+24,716)],cx,am),INK,3.4,.8); g.line(bl([(x+w*.66,882),(x+w*.66,712),(x+w*.88,712),(x+w*.88,882)],cx,am),INK,3.4,.8)
    n=9
    for k in range(n):
        a=x-14+(w+28)*k/n; b=x-14+(w+28)*(k+1)/n; a0=x+6+(w-12)*k/n; b0=x+6+(w-12)*(k+1)/n; m=(a+b)/2
        g.wash(bend([(a0,640),(b0,640),(b,712),((b+m)/2,726),(m,730),((a+m)/2,726),(a,712)],cx,am),a1 if k%2 else a2,wob=1.6,edge=.45,seed=k)
        g.line(bl([(a0,640),(a,712),((a+m)/2,726),(m,730),((b+m)/2,726),(b,712)],cx,am),INK,2.6,.7)
    g.glaze(bend(R(x,728,w,34),cx,am),'#6d5a78',.45,soft=4)
    g.wash(bend(R(x+10,588,w-20,54),cx,am),signc,wob=2); g.line(bl([(x+10,588),(x+w-10,588),(x+w-10,642),(x+10,642),(x+10,588)],cx,am),INK,3.4,.85)
    u=(900-615)/800; g.text((x+w/2+am*u*u*130,616),sign,40,textc,FONT)
shop(-10,350,cx,-.35,'#d9b98a','#f3e3bd','#b7563f','ICE: SOLD OUT','#f0ddb0','#7a3a2c')
shop(425,380,c2,-.12,'#b89b78','#f3e3bd','#5d8a80','NICKEL SODA','#e9cf95','#3f5b55')
shop(1215,350,c3,.14,'#c9a679','#f3e3bd','#c98a35','DRY GOODS','#eedcae','#7a4a26')
# firehouse doors behind the boss
g.wash(bend(R(1680,600,330,284),c4,.36),'#e4cfa0',wob=3)
dq=[(1705,884),(1705,700)]+[(1845-140*np.cos(a),700-78*np.sin(a)) for a in np.linspace(0,np.pi,14)]+[(1985,884)]
g.wash(bend(dq,c4,.36),'#4f6d66','#658278',wob=2,edge=.6); 
for xx in(1775,1845,1915): g.line(bl([(xx,630),(xx,884)],c4,.36),INK,3,.7)
g.line(bl(dq,c4,.36),INK,4,.85); g.wash(bend(R(1665,534,360,62),c4,.36),'#e8c878',wob=2); g.line(bl([(1665,534),(2025,534),(2025,596),(1665,596),(1665,534)],c4,.36),INK,3.6,.85); g.text((1855,566),'WATER 5¢ A DRIP',42,'#7a2f25',FONT)
# laundry across the gap
tt=np.linspace(0,1,30); rope=[(826+(1196-826)*t,300+95*np.sin(np.pi*t)*1.0) for t in tt]; g.line(rope,INK,3.2,.8,.4)
def ropey(x): t=(x-826)/370; return 300+95*np.sin(np.pi*t)
for xx,k,c in((880,0,'#f4ead0'),(965,1,'#cf7c5e'),(1050,0,'#e6d3a3'),(1125,2,'#8fae a4'.replace(' ',''))):
    y=ropey(xx)
    if k==0: p=[(xx-26,y),(xx+26,y+3),(xx+24,y+70),(xx-28,y+66)]
    elif k==1: p=[(xx-34,y),(xx+34,y+2),(xx+44,y+26),(xx+26,y+34),(xx+24,y+78),(xx-24,y+76),(xx-26,y+32),(xx-44,y+24)]
    else: p=[(xx-20,y),(xx+20,y-4),(xx+22,y+74),(xx+4,y+72),(xx+1,y+30),(xx-3,y+72),(xx-22,y+74)]
    g.wash(p,c,wob=3,edge=.5); g.line(p,INK,2.6,.7,close=True)
# pavement and road
g.wash([(-60,868),(W+60,868),(W+60,950),(-60,950)],'#e2c999','#d3b482',wob=2,edge=.3,mott=.12); 
g.wash([(-60,944),(W+60,944),(W+60,972),(-60,972)],'#b99a72','#a58560',wob=2,edge=.5)
g.wash([(-60,968),(W+60,968),(W+60,1140),(-60,1140)],'#a58d7a','#8c7469',wob=2,edge=.3,mott=.14)
g.line([(-20,868),(W+20,868)],INK,3,.55); g.line([(-20,945),(W+20,945)],INK,4.4,.8); g.line([(-20,971),(W+20,971)],INK,3.6,.8)
for k in range(-6,22): 
    xx=k*130+40; vx=1060; g.line([(xx+(vx-xx)*.05,869),(xx,944)],INK,2.4,.5); g.line([(xx,946),(xx-4,970)],INK,2,.4)
r=np.random.default_rng(5)
for _ in range(26): x=r.random()*W;y=r.uniform(985,1070); g.wash(blob(x,y,r.uniform(20,60),r.uniform(4,9),24,.1,int(x)),'#7c665e' if r.random()<.6 else '#bba48b',op=.45,wob=2)
for _ in range(12): x=r.random()*W;y=r.uniform(880,930); g.line([(x,y),(x+14,y+6),(x+22,y+1),(x+40,y+9)],INK,1.8,.5)
g.glaze(R(-60,866,W+120,22),'#7c6480',.5,soft=6)
# light wash so the players stand out from the street behind them
m=np.clip(1-np.abs(np.mgrid[0:H,0:W][0]-560)/420,0,1)[...,None]*.13; g.rgb=g.rgb*(1-m)+hexc('#f3d9a4')*m
g.save(out+'/street.webp')
