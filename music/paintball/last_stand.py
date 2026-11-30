from stems import *
# Desert metal: 126bpm, E minor with a raised seventh
s=Loop(112,4,32)
N=int(s.secs*SR)+SR*8
def gtr(bus,p,t,d,mute=False,v=1.):
    """a plucked string, for the amp"""
    n=int(d*SR); 
    for k in p:
        f=hz(k); t0=np.arange(n)/SR; y=np.zeros(n); ic=.00012*(1 if mute else .55)
        pk=R.uniform(.11,.16); dec=(26 if mute else 2.0); 
        H=int(min(34,7000/f))
        for h in range(1,H):
            fh=f*h*np.sqrt(1+ic*h*h); y+=np.sin(np.pi*h*pk)/h*np.sin(2*np.pi*fh*t0+R.random()*.3)*np.exp(-t0*(dec*(.5+.12*h)))
        y+=R.standard_normal(n)*np.exp(-t0*400)*.08
        y*=np.minimum(1,np.arange(n)/60)*np.clip((n-np.arange(n))/(.012*SR),0,1)
        s.tk(bus).put(np.stack([y,y],1).astype('f4')*.3,t+R.normal(0,.0025),v)
def rhythm(b,root,kind,v=1.):
    E=[('X',.0,.5),('m',.5,.25),('m',.75,.25),('X',1,.5),('m',1.5,.25),('m',1.75,.25),('X',2,.5),('m',2.5,.25),('m',2.75,.25),('X',3,.5),('m',3.5,.25),('m',3.75,.25)] if kind=='gallop' else [('X',0,4)] if kind=='ring' else [('X',0,1.4),('m',1.5,.25),('m',1.75,.25),('X',2,.75),('m',2.75,.25),('X',3,1)]
    for k,t,d in E:
        for bus in('gL','gR'):
            gtr(bus,[root] if k=='m' else [root,root+7,root+12],s.T(b,t),d*s.spb*(.95 if k=='X' else .8),k=='m',v*(1 if k=='X' else 1.25))
        s.n('bass','bass',root-12 if root-12>=28 else root,b,t,d*.95,.9 if k=='X' else .7,hum=.002)
dkt=[]
def kit(b,kind,v=1.):
    K={'gallop':'X.xxX.xxX.xxX.xx','half':'X.....xxX.......','ring':'X...............','fill':'X.x.X.x.X...X...'}[kind]
    S_={'gallop':'....X.......X...','half':'........X.......','ring':'........X.......','fill':'....X..xX.X.XXXX'}[kind]
    s.pat('kick','k',b,K,.95*v); s.pat('snare','s',b,S_,v); s.pat('snare','snr',b,S_,.7*v)
    if kind=='fill': s.pat('tom','t1',b,'......X.X.......',.8,pan=-.4); s.pat('tom','t2',b,'.........XX.....',.8); s.pat('tom','t3',b,'............XXXX',.9,pan=.4)
    else: s.pat('cym','rd' if kind=='gallop' else 'oh',b,'X.x.X.x.X.x.X.x.' if kind=='gallop' else 'X...x...x...x...',.5*v,pan=.3)
def twang(b,txt,v=.8,tr=0,d=0): s.mel('twang','clean',b,txt,v,-.15,leg=1.1,tr=tr,rel=.3)
pr=[40,40,36,38,40,43,36,35]
CC={40:[52,59,64,67],36:[48,55,60,64],38:[50,57,62,66],43:[55,62,67,71],35:[47,54,59,63],45:[57,60,64,69]}
M1=['E4:1.5 G4:.5 B4:2','B4:.5 C5:.5 B4:.5 A4:.5 G4:2','G4:1.5 A4:.5 C5:2','A4:1 F#4:1 D4:2','E4:1.5 G4:.5 B4:2','D5:1 B4:.5 A4:.5 G4:2','E5:1.5 D5:.5 C5:1 A4:1','B4:2 A4:.5 G4:.5 F#4:1']
# Last Stand: 112, E minor, 32 bars
M2=['B5:3 A5:.5 G5:.5','E5:4','C6:3 B5:.5 A5:.5','D5:4','B5:3 A5:.5 G5:.5','G5:4','C6:2 A5:2','B5:2 D#6:2']
for b in range(32):
    i=b%8;sec=b//8;r=pr[i];c=CC[r];lo=r if r<45 else r-12
    # 1: fingered guitar, wind, a bell now and then
    for k,j in enumerate([0,1,2,1,3,1,2,1] if i%2==0 else [0,1,2,3]): s.n('1','nyl',c[j],b,k/2 if i%2==0 else k,1.6,.5 if k==0 else .38,.35)
    s.n('1p','cb',r if r<42 else r-12,b,0,4,.4,.1,.3); s.n('1p','vlnT',c[2]+12,b,0,4,.18,-.3,.4)
    if i in(0,4): s.n('1b','chimes',76,b,0,6,.4); s.h('1d','bd2',b,0,.4)
    if sec in(1,3) and i%4==0: twang(b,['E3:1.5 G3:.5 B3:2','E3:1.5 D3:.5 E3:2'][i//4],.5)
    # 2: shaker, low drums, muted strings and picked bass
    s.pat('2d','shk',b,'o.oxo.oxo.oxo.ox',.4,pan=.4); s.pat('2d','taiko',b,'x.....o.x.......' if i<7 else 'x.....o.x...o.xx',.5); s.pat('2d','tamb',b,'....o.......o...',.35,pan=-.4)
    for t,d in((0,1.4),(1.5,.5),(2,1.4),(3.5,.5)): s.n('2','bass',lo-12 if lo>=40 else lo,b,t,d*.9,.5)
    for k in range(16):
        if k%4!=1: s.n('2','palm',lo,b,k/4,.2,.5 if k%4==0 else .35,-.35)
    # 3: whistle, twang, violin
    if sec==0: s.mel('3w','whist',b,M1[i],.5,.1,tr=12,att=.04)
    if sec==1: s.mel('3','clean',b,M1[i],.55,-.15,rel=.3)
    if sec==2: s.mel('3w','solo',b,M2[i],.6,0,att=.05); s.n('3c','ooh',c[1:4],b,0,4,.45,0,.2)
    if sec==3: s.mel('3','clean',b,M1[i],.55,-.15,rel=.3); s.n('3w','horn',c[1:3],b,0,3.8,.4,-.3,.1)
    # 4: the charge
    rhythm(b,lo,'gallop' if sec!=2 else 'half'); kit(b,'fill' if i==7 else ('gallop' if sec!=2 else 'half'))
    s.n('4c','choir',c[1:4],b,0,3.9,.75,0,.05)
    if sec!=2: s.mel('4b','tpt',b,M1[i],.85,.2,tr=12); s.mel('4b','horn',b,M1[i],.85,-.3)
    else: s.n('4b','tbn',[c[0],c[1]],b,0,3.6,.7,.3); s.mel('4b','horn',b,M2[i],.85,-.3,tr=-12); s.mel('4b','tpt',b,M2[i],.7,.2)
    if sec in(1,3):
        for k in range(16): s.n('4v','vlnS',[c[2]+12,c[3]+12,c[1]+12,c[3]+12][k%4],b,k/4,.22,.65 if k%4==0 else .48,-.4)
    if i in(0,4): s.h('cym','cr',b,0,.7)
g=s.get
tw=lambda x:np.tanh(bell(x,2600,4)*1.4)*(1-.25*(.5+.5*np.sin(2*np.pi*5.5*np.arange(len(x))/SR)))[:,None].astype('f4')
S1=g('1')*1.0+g('1p')*.6+g('1b')*.6+lp(g('1d'),300)*.5+tw(g('twang'))*.5; S1=S1+.6*reverb(S1,3,.04,5000,200)
S2=g('2d')*.5+lp(g('2'),2600)*.5; S2=S2+.25*reverb(S2,1.8)
S3=tw(g('3'))*.8+g('3w')*1.0+g('3c')*.6; S3=S3+.75*reverb(S3,3,.04,5000,200)
gl=amp(g('gL'),13,4000)[:,0];gr=amp(g('gR'),12,4300)[:,1]; gt=hp(np.stack([gl*.95+gr*.05,gr*.95+gl*.05],1),90)*.24
k=np.tanh(bell(bell(g('kick'),60,4),4200,4)*1.8)*.45; sn=np.tanh(bell(hp(g('snare'),110),190,3)*1.5)*.42
S4=comp(k+sn+g('tom')*.5+g('cym')*.55,-12,3,.015,.1)+gt+comp(np.tanh(bell(g('bass'),900,3)*1.6),-16,4)*.5+hp(g('4c'),180)*.95+np.tanh(g('4b')*1.4)*.7+shelf(g('4v'),3000,3)*1.0+.1*reverb(sn,1.1); S4=shelf(S4+.2*reverb(g('4c')+g('4b'),2.6),4500,4)
m=s; s=Loop(112,4,4)
for bus in('gL','gR'): gtr(bus,[40,47,52],s.T(0),4)
s.n('a','bass',28,0,0,6,1);s.h('f','k',0,0,1);s.h('f','cr',0,0,.8);s.n('a','chimes',76,0,0,6,.8);s.n('a','choir',[52,59,64,67],0,0,4,.8);s.n('a','tbn',[40,47],0,0,3,.8);s.n('a','whist',88-0,0,2.2,2,.35)
q=np.stack([amp(s.get('gL'),13,4000)[:,0],amp(s.get('gR'),12,4300)[:,1]],1)*.2; x=s.get('a')+s.get('f')*.6
finish(m,'last-stand',[S1,S2,S3,S4],hp(q,90)+x+.5*reverb(x,3))
