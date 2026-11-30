import os,re,glob,json,numpy as np,soundfile as sf
from scipy import signal
from fractions import Fraction
SR=44100
DL=os.path.join(os.path.dirname(os.path.abspath(__file__)),'dl','')
CO=DL+'VSCO-2-CE/';VC=DL+'VCSL/'
NN={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def nm(s):
    """'A#2' -> midi, C4=60"""
    m=re.match(r'([A-G])([#b]?)(-?\d)$',s); return NN[m[1]]+{'#':1,'b':-1,'':0}[m[2]]+12*(int(m[3])+1)
_c={}
def load(p):
    if p in _c: return _c[p]
    x,sr=sf.read(p,dtype='float32',always_2d=True)
    if x.shape[1]==1: x=np.repeat(x,2,1)
    x=x[:,:2]
    if sr!=SR:
        f=Fraction(SR,sr); x=signal.resample_poly(x,f.numerator,f.denominator,axis=0).astype('f4')
    # trim the silence before the attack
    e=np.abs(x).max(1); pk=e.max()+1e-9
    on=int(np.argmax(e>pk*0.06)); on=max(0,on-int(.004*SR)); x=x[on:].copy()
    k=min(len(x),int(.003*SR)); x[:k]*=np.linspace(0,1,k)[:,None]
    _c[p]=x; return x
def loud(x):
    w=int(.12*SR); y=x[:int(1.2*SR)]; n=max(1,len(y)//w)
    return max(np.sqrt((y[i*w:(i+1)*w]**2).mean()) for i in range(n))+1e-6
def f0(x,guess):
    y=x[int(.08*SR):int(.08*SR)+16384].mean(1)
    if len(y)<4096: y=x[:16384].mean(1)
    n=1<<17; S=np.abs(np.fft.rfft(y*np.hanning(len(y)),n)); 
    best=None
    for d in (-24,-12,0,12,24):
      for fine in np.arange(-.6,.61,.1):
        f=440*2**((guess+d+fine-69)/12)
        if f<25: continue
        k=(np.arange(1,9)*f*n/SR).astype(int); k=k[k<len(S)-9]
        pw=[S[i-2:i+3].max() for i in k]
        hk=((np.arange(1,8)-.5)*f*n/SR).astype(int); hk=hk[hk<len(S)-9]
        miss=[S[i-2:i+3].max() for i in hk]
        s=sum(np.sqrt(pw)/np.arange(1,len(pw)+1)**.5)-0.8*sum(np.sqrt(miss)/np.arange(1,len(miss)+1)**.5)
        if best is None or s>best[0]: best=(s,d,fine)
    return best[1],best[2]
class Inst:
    def __init__(s,d,gain=1.,pat=None,rel=.18,octv=None,tune=True):
        s.rel=rel;s.g=gain;s.z={};s.rr={}
        for p in sorted(glob.glob(glob.escape(d)+'/*.wav')):
            b=os.path.basename(p)
            if pat and not re.search(pat,b): continue
            m=[t for t in re.split(r'[_ .]',b) if re.match(r'^[A-G]#?-?\d$',t)]
            if not m: continue
            v=re.search(r'_(?:v|vl)(\d)',b); v=int(v[1]) if v else {'pp':1,'p':1,'mp':2,'mf':2,'f':3,'ff':4}.get(next((t for t in re.split(r'[_ .\d]',b) if t in('pp','p','mp','mf','f','ff')),''),1)
            s.z.setdefault(nm(m[0]),{}).setdefault(v,[]).append(p)
        assert s.z,d
        cf=DL+'../oct.json'; C=json.load(open(cf)) if os.path.exists(cf) else {}
        key=d[len(DL):]+(pat or '')
        if key not in C:
            votes=[];fin={}
            for n in s.z:
                p=s.z[n][max(s.z[n])][0]; o,fi=f0(load(p),n); votes.append(o);fin[n]=fi
            C[key]=[max(set(votes),key=votes.count),votes.count(max(set(votes),key=votes.count))/len(votes)]
            json.dump(C,open(cf,'w'))
            print('tuned',d[len(DL):],'oct',C[key],'range',min(s.z)+C[key][0],max(s.z)+C[key][0],'layers',sorted({v for q in s.z.values() for v in q}))
        o=octv if octv is not None else C[key][0]
        s.z={n+o:v for n,v in s.z.items()}
    def get(s,n,vel):
        k=min(s.z,key=lambda q:(abs(q-n),q)); L=sorted(s.z[k]); v=L[min(len(L)-1,int(vel*len(L)))]
        ps=s.z[k][v]; i=s.rr.get((k,v),0); s.rr[k,v]=i+1
        return load(ps[i%len(ps)]),n-k
def rate(x,r,N):
    """play x at r speed, at most N samples"""
    N=min(N,int((len(x)-2)/r))
    if N<2: return x[:1]
    t=np.arange(N)*r; i=t.astype(int); f=(t-i)[:,None].astype('f4')
    return x[i]*(1-f)+x[i+1]*f
class Track:
    def __init__(s,secs): s.b=np.zeros((int(secs*SR)+SR*8,2),'f4')
    def put(s,x,t,g=1.,pan=0.):
        i=int(t*SR)
        if i<0 or i>=len(s.b): return
        x=x[:len(s.b)-i]; s.b[i:i+len(x)]+=x*np.array([np.sqrt((1-pan)/2),np.sqrt((1+pan)/2)],'f4')*1.414*g
_r={}
def rise(x):
    if id(x) not in _r:
        e=np.sqrt(np.convolve((x[:SR]**2).mean(1),np.ones(441)/441,'same')); _r[id(x)]=(float(np.argmax(e>loud(x)*.6))/SR,x)
    return _r[id(x)][0]
def note(tr,ins,n,t,d,vel=.7,pan=0.,att=0.,rel=None,off=0.):
    x,dn=ins.get(n,vel); r=2**(dn/12); rel=rel or ins.rel
    # sound on the beat, not start on it
    up=rise(x)/r
    if up>.16: off+=min(up*.5,.3); att=max(att,.04); up=.07
    lead=max(0,up-.012); lead=min(lead,t); t-=lead; d+=lead
    g=ins.g*.11/loud(x)*(vel**1.4)
    y=rate(x[int(off*SR):],r,int((d+rel)*SR)).copy()
    want=int((d+rel)*SR); R=int(rel*SR); e=np.ones(len(y),'f4'); st=int(d*SR)
    if st<len(y): e[st:]=np.maximum(0,1-(np.arange(len(y)-st)/R))**2
    elif len(y)>400: e[-400:]*=np.linspace(1,0,400)
    if att: 
        k=min(len(y),int(att*SR)); e[:k]*=np.sin(np.linspace(0,np.pi/2,k))**2
    tr.put(y*e[:,None],t,g,pan)
class Perc:
    def __init__(s,d,pat,gain=1.,pitch=1.):
        s.ps=sorted(p for p in glob.glob(glob.escape(d)+'/*.wav') if re.search(pat,os.path.basename(p))); assert s.ps,(d,pat)
        s.g=gain;s.r=pitch;s.i=0
    def hit(s,tr,t,vel=1.,pan=0.,d=None,pitch=1.):
        x=load(s.ps[s.i%len(s.ps)]); s.i+=1
        y=rate(x,s.r*pitch,int((d or 8)*SR)).copy()
        if d: k=min(len(y),int(.06*SR)); y[-k:]*=np.linspace(1,0,k)[:,None]
        tr.put(y,t,s.g*vel**1.3*.5/(np.abs(x).max()+1e-6),pan)
# ---- effects
def filt(x,kind,f,order=2): return signal.sosfilt(signal.butter(order,f,kind,fs=SR,output='sos'),x,axis=0).astype('f4')
def lp(x,f,o=2): return filt(x,'low',f,o)
def hp(x,f,o=2): return filt(x,'high',f,o)
def bell(x,f,db,q=.8):
    A=10**(db/40);w=2*np.pi*f/SR;a=np.sin(w)/(2*q)
    b=[1+a*A,-2*np.cos(w),1-a*A];c=[1+a/A,-2*np.cos(w),1-a/A]
    return signal.lfilter(np.array(b)/c[0],np.array(c)/c[0],x,axis=0).astype('f4')
def shelf(x,f,db):  # high shelf
    h=hp(x,f,1); return x+h*(10**(db/20)-1)
_ir={}
def reverb(x,secs=2.2,pre=.02,bright=5000,lowcut=160,seed=1):
    k=(secs,pre,bright)
    if k not in _ir:
        r=np.random.default_rng(seed); n=int(secs*1.25*SR); t=np.arange(n)/SR; o=np.zeros((n,2))
        for lo,hi,m in((60,400,1.0),(400,1600,.95),(1600,4500,.7),(4500,12000,.4)):
            b=signal.sosfilt(signal.butter(2,[lo,hi],'band',fs=SR,output='sos'),r.standard_normal((n,2)),axis=0)
            o+=b*np.exp(-6.9*t/(secs*m))[:,None]
        o*=np.minimum(1,t/.03)[:,None]
        for q in range(14):
            i=int(r.uniform(.006,.08)*SR); o[i,q%2]+=r.choice([-1,1])*r.uniform(.5,1)*3
        o=lp(o,bright,1); o=np.vstack([np.zeros((int(pre*SR),2)),o]); _ir[k]=o/np.sqrt((o**2).sum(0))
    w=signal.oaconvolve(hp(x,lowcut),_ir[k],axes=0)[:len(x)]
    return w.astype('f4')
def comp(x,th=-18,ratio=3,att=.01,rel=.15,makeup=0,key=None):
    import math
    k=np.abs(key if key is not None else x).max(1); e=_env(k,math.exp(-1/(att*SR)),math.exp(-1/(rel*SR)))
    db=20*np.log10(e+1e-7); g=np.where(db>th,(th-db)*(1-1/ratio),0)+makeup
    return (x*(10**(g/20))[:,None]).astype('f4')
import numba
@numba.njit
def _env(k,a,r):
    o=np.empty(len(k)); v=0.
    for i in range(len(k)):
        c=a if k[i]>v else r; v=c*v+(1-c)*k[i]; o[i]=v
    return o
@numba.njit
def ladder(x,fc,res):
    o=np.empty(len(x)); a=b=c=d=0.
    for i in range(len(x)):
        g=1-np.exp(-2*np.pi*min(fc[i],9000.)/88200.)
        for _ in range(2):
            u=np.tanh(x[i]-res*d); a+=g*(u-a); b+=g*(a-b); c+=g*(b-c); d+=g*(c-d)
        o[i]=d
    return o
def sweep(x,fc,res=1.):
    fc=np.broadcast_to(np.asarray(fc,float),(len(x),)).copy()
    return np.stack([ladder(x[:,c].astype(float),fc,res) for c in(0,1)],1).astype('f4')
def saw(f,n,ph=0.):
    """band-limited saw; f number or array"""
    dt=np.broadcast_to(np.asarray(f,float)/SR,(n,)); p=(ph+np.cumsum(dt))%1; y=2*p-1
    a=p<dt; y[a]-=-( (p[a]/dt[a])**2-2*p[a]/dt[a]+1)*-1
    b=p>1-dt; q=(p[b]-1)/dt[b]; y[b]-=q*q+2*q+1
    return y.astype('f4')
def hz(n): return 440*2**((np.asarray(n)-69)/12)
def amp(x,drive=14,hi=4200):
    """high gain guitar amp and cabinet, per channel"""
    y=hp(x,140); y=bell(y,800,5); y=signal.resample_poly(y,4,1,axis=0)
    y=np.tanh(drive*y+.12); y=np.tanh(1.8*y)
    y=signal.resample_poly(y,1,4,axis=0).astype('f4')
    y=hp(y,75); y=bell(y,110,4,1.1); y=bell(y,450,-5,.8); y=bell(y,2300,4,1.); y=lp(y,hi,4)
    return y
def duck(x,times,depth=.6,rel=.22):
    g=np.ones(len(x),'f4'); n=int(rel*SR); c=1-depth*(1-np.sin(np.linspace(0,np.pi/2,n)))
    for t in times:
        i=int(t*SR)
        if i<len(g): m=min(n,len(g)-i); g[i:i+m]=np.minimum(g[i:i+m],c[:m])
    return x*g[:,None]
def lufs(x):
    y=bell(x,2000,0);y=hp(shelf(x,1500,4),38); w=int(.4*SR); p=np.array([(y[i:i+w]**2).mean(0).sum() for i in range(0,len(y)-w,w//2)])
    p=p[p>1e-7]; l=-.69+10*np.log10(p); l2=p[l>(-.69+10*np.log10(p.mean())-10)]; return -.69+10*np.log10(l2.mean())
def master(x,target=-14,ceil=.89):
    x=hp(x,28); x=comp(x,-16,1.8,.025,.2)
    for _ in range(3):
        x=x*10**((target-lufs(x))/20); L=int(.004*SR); 
        pk=np.abs(x).max(1); from scipy.ndimage import maximum_filter1d,uniform_filter1d
        g=np.minimum(1,ceil/np.maximum(1e-6,maximum_filter1d(pk,2*L+1))); g=uniform_filter1d(g,L); 
        rl=np.exp(-1/(.06*SR)); g=1-_env(1-g,0.,rl); x=(x*g[:,None]).astype('f4')
    return np.clip(x,-.95,.95)
def save(x,name,out=None):
    out=out or os.path.dirname(DL[:-1])+'/out/'; os.makedirs(out,exist_ok=True)
    sf.write(out+name+'.wav',x,SR); os.system("ffmpeg -v error -y -i '%s%s.wav' -c:a libmp3lame -q:a 1 '%s%s.mp3'"%(out,name,out,name))
    print(name,'%.1fs LUFS %.1f peak %.2f'%(len(x)/SR,lufs(x),np.abs(x).max()))
# ---- soundfont
_s=None
class SF:
    """an instrument of the MuseScore soundfont, note by note"""
    def __init__(s,prog,bank=0,gain=1.,rel=.15): s.p=prog;s.b=bank;s.g=gain;s.rel=rel;s.c={}
    def get(s,n,vel):
        global _s
        import tinysoundfont
        if _s is None: _s=tinysoundfont.Synth(samplerate=SR); _s.i=_s.sfload(DL+'ms.sf2')
        v=int(40+round(vel*5)*17); v=min(127,v); k=(n,v)
        if k not in s.c:
            _s.program_select(0,_s.i,s.b,s.p,s.b==128); _s.noteon(0,n,v)
            x=np.frombuffer(bytes(_s.generate(SR*5)),'f4').reshape(-1,2).copy(); _s.sounds_off(0)
            _s.generate(SR*2); s.c[k]=x
        return s.c[k],0
class SFPerc:
    def __init__(s,n,prog=0,gain=1.,pitch=1.): s.n=n;s.i=SF(prog,128);s.g=gain;s.r=pitch
    def hit(s,tr,t,vel=1.,pan=0.,d=None,pitch=1.):
        x,_=s.i.get(s.n,min(1,vel)); y=rate(x,s.r*pitch,int((d or 4)*SR)).copy()
        if d: k=min(len(y),int(.05*SR)); y[-k:]*=np.linspace(1,0,k)[:,None]
        tr.put(y,t,s.g*vel**1.3*.5/(np.abs(x).max()+1e-6),pan)
