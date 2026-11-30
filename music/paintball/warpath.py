from stems import *
# Warpath: 126, D minor, 32 bars
s=Loop(126,4,32)
ch=[[38,50,57,62,65],[34,46,53,62,65],[41,53,57,60,65],[36,48,55,60,64],[38,50,57,62,65],[34,46,53,62,65],[43,50,55,62,67],[33,45,52,61,64]]
A=['D3:1.5 F3:.5 A3:2','A3:1 G3:.5 F3:.5 D3:2','C4:1.5 A3:.5 F3:2','G3:1 E3:1 G3:2','A3:1.5 D4:.5 D4:2','C4:.5 A#3:.5 A3:1 F3:2','G3:1 A3:.5 A#3:.5 D4:2','C#4:3 A3:1']
V=['A5:3 F5:1','D5:2 F5:2','C5:3 A4:1','G4:2 C5:2','D5:3 E5:1','F5:2 D5:2','G5:2 F5:1 D5:1','E5:2 C#5:2']
for b in range(32):
    i=b%8;c=ch[i];sec=b//8;r=c[0];top=c[2:5]
    # 1: low held notes, a slow heartbeat, far-off piano
    s.n('1','cb',r if r<42 else r-12,b,0,4,.45,.15,.2); s.n('1','vc',c[1],b,0,4,.4,.3,.25); s.n('1','vla',c[2],b,0,4,.28,-.2,.3)
    s.pat('1d','bd2',b,'X.......o.......',.5)
    if i%2==0: s.n('1p','piano',[c[3]+12,c[4]+12],b,2,5,.34,-.2); 
    if sec in(1,3) and i%2: s.n('1p','piano',c[2]+12,b,1,4,.3,.1)
    # 2: ostinato and tapping drums
    minor=3 if 3 in((c[4]-c[1])%12,(c[3]-c[1])%12,(c[2]-c[1])%12) else 4
    for k,p in enumerate([0,0,7,0,12,0,7,0,0,0,7,0,12,7,minor,7]):
        q=r+p if r+p>=36 else r+p+12; s.n('2','vcS',q,b,k/4,.22,.62 if k in(0,3,6,10,12) else .42,.3)
    for k in(0,1.5,3): s.n('2','cbS',r if r<42 else r-12,b,k,.5,.55,.1)
    s.pat('2d','taiko',b,'x..o..x...o.x...' if i<7 else 'x..o..x.o.xoxoxx',.5,pan=-.2); s.pat('2d','frm',b,'o.oxo.oxo.oxo.ox',.35,pan=.35)
    # 3: a tune, for half of the time
    if sec==0: s.mel('3','horn',b,A[i],.45,-.2,att=.03)
    elif sec==1: s.n('3t','vlnT',top[1:],b,0,4,.35,-.3,.2)
    elif sec==2: s.mel('3','solo',b,V[i],.6,-.05,att=.05); s.n('3t','choir','',b,0,1) if 0 else s.n('3t','ooh',top,b,0,4,.45,0,.2)
    else: s.mel('3','horn',b,A[i],.5,-.2,att=.03); s.mel('3','vc',b,A[i],.5,.3)
    for k in(0,2): s.n('3t','vlaS',c[2],b,k,.4,.4,.1)
    # 4: everything
    s.pat('4d','bd',b,'X..X..x...X.x...',.9); s.pat('4d','taiko',b,'X..X..X...X.X.xx' if i<7 else 'X.x.X.x.XxxxXXXX',.85,pan=-.25); s.pat('4d','tomL',b,'x..x..x.o.x.X.xx',.7,pan=.25)
    s.n('4b','tbn',[c[1],c[2]],b,0,3.6,.75,.3,.02); s.n('4b','tuba',r,b,0,3.6,.7,.15); s.mel('4b','horn',b,A[i],.95,-.25)
    if sec%2: s.mel('4b','tpt',b,A[i],.75,.1,tr=12); s.mel('4s','vln',b,A[i],.85,-.35,tr=24)
    else: s.n('4s','vln',[x+12 for x in c[3:5]],b,0,3.9,.6,-.3,.06)
    s.n('4s','choir',top,b,0,3.9,.75,0,.06)
    for k in range(16): s.n('4v','vlnS',[c[3]+12,c[4]+12,c[2]+12,c[4]+12][[0,1,2,1,0,1,3,2][k%8]],b,k/4,.22,.62 if k%4==0 else .45,-.4)
    if i in(0,4): s.h('4f','clash',b,0,.6)
    if i==7: s.h('4f','cresc',b,.1,.6)
g=s.get; dr=np.tanh(comp(bell(bell(g('4d'),65,5),3500,4),-14,4,.012,.12)*1.8)*.5
S1=g('1')*.8+lp(g('1d'),300)*.5+g('1p')*1.3; S1=S1+.6*reverb(S1,3.2)
S2=shelf(g('2'),3000,3)+g('2d')*.35; S2=S2+.35*reverb(S2,2.4)
S3=g('3')+g('3t')*.55; S3=S3+.7*reverb(S3,2.8)
S4=dr*1.0+np.tanh(bell(g('4b'),1800,3)*1.4)*.75+hp(g('4s'),130)*1.0+g('4v')*.9+g('4f')*1.3; S4=bell(shelf(S4+.4*reverb(S4,2.6),4000,5),420,-2)
def ending(e):
    e.h('f','gong',0,0,.6);e.h('f','bd',0,0,1);e.h('f','clash',0,0,.7);e.n('a','tbn',[38,45,50],0,0,3,.9,.3);e.n('a','horn',[50,57,62,66],0,0,3.5,.9,-.3);e.n('a','tuba',38,0,0,3,.9);e.n('a','choir',[50,57,62,66],0,0,4,.8);e.n('a','vln',[62,69,74,78],0,0,4,.8)
    x=np.tanh(e.get('a')*1.2)+e.get('f')*.7; return shelf(x+.6*reverb(x,3),4000,4)
e=Loop(126,4,4); finish(s,'warpath',[S1,S2,S3,S4],ending(e))
