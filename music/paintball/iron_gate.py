from stems import *
# Iron Gate: D dorian, 6/8, 48 bars
s=Loop(288,6,48)
H='D D C D D F C D'.split(); h2='D F C D D F G D'.split()
CH=dict(D=[38,45,50,57,62,65],C=[36,43,48,55,60,64],F=[41,48,53,57,60,65],G=[43,50,55,59,62,67])
th=['D5:2 E5:1 F5:2 E5:1','D5:1 C5:1 A4:1 C5:2 A4:1','G4:2 A4:1 C5:2 E5:1','D5:1 E5:1 D5:1 A4:3','D5:2 E5:1 F5:2 G5:1','A5:2 G5:1 F5:1 E5:1 D5:1','E5:1 F5:1 E5:1 C5:2 A4:1','D5:6']
t2=['A5:3 A5:2 G5:1','F5:1 G5:1 A5:1 G5:3','G5:2 F5:1 E5:2 C5:1','E5:1 F5:1 G5:1 F5:1 E5:1 D5:1','A5:3 A5:2 B5:1','C6:2 B5:1 A5:2 G5:1','B4:1 D5:1 G5:1 F5:1 E5:1 D5:1','D5:6']
chant=['D3+A3:6','F3+C4:6','E3+B3:3 G3+D4:3','D3+A3:6','F3+C4:3 G3+D4:3','A3+E4:6','G3+D4:3 E3+B3:3','D3+A3:6']
# sections of 8: harmony, tune
for b in range(48):
    i=b%8;sec=b//8;two=sec in(2,5);hs=h2 if two else H;c=CH[hs[i]];m=t2 if two else th
    if sec==3: c=CH['DFCDFDGD'[i]]
    if b%2==0: s.n('1','vc',[38,45],b,0,12,.38,.3,.3,.5); s.n('1','cb',38,b,0,12,.4,.1,.3,.5)
    s.pat('1d','frL',b,'X.....' if b%2==0 else '...o..',.55,1)
    if sec in(0,2,4,5):
        for k,j in enumerate([0,2,3,4,3,2] if i%2==0 else [0,3,4]): s.n('1h','harp',c[j]+(12 if j else 0),b,k if i%2==0 else k*2,3,.42 if k==0 else .32,-.4)
    if sec==3: s.n('1h','ooh',c[2:4],b,0,6,.4,0,.3)
    if i==0 and sec in(0,3): s.n('1h','chimes',74,b,0,6,.35)
    # 2
    s.pat('2d','frL',b,'X..x.o' if b%2 else 'X..o.x',.7,1); s.pat('2d','frm',b,'..o.oo',.4,1,pan=.35); s.pat('2d','dk2',b,'o.oo.o',.3,1,pan=-.4)
    for k in range(6): s.n('2','vcS',[c[1],c[2],c[2],c[1],c[2],c[2]][k],b,k,.85,.5 if k%3==0 else .34,.3)
    for t in(0,3): 
        for j,p in enumerate(c[3:6]): note(s.tk('2p'),I['strum'],p,s.T(b,t)+j*.014,1.8*s.spb,.45,.45)
    # 3
    if sec in(0,1): s.mel('3','altrec',b,m[i],.55 if sec==0 else .6,-.1)
    if sec==1: s.mel('3','vla',b,m[i],.4,.3,tr=-12)
    if sec==2: s.mel('3','solo',b,m[i],.5,.15,att=.03)
    if sec==3: s.mel('3c','choir',b,chant[i],.75,.1,leg=1.02,att=.12); s.mel('3c','choir',b,chant[i],.5,-.15,att=.12,tr=12)
    if sec==4: s.n('3','horn',c[2:4],b,0,5.6,.45,-.3,.1); s.mel('3','psal',b,m[i],.4,-.4)
    if sec==5: s.mel('3','solo',b,m[i],.5,.15,att=.03); s.mel('3','altrec',b,m[i],.5,-.15)
    # 4
    s.pat('4d','bd',b,'X..x.x' if i<7 else 'X.XXXX',1,1); s.pat('4d','taiko',b,'X.xX.x' if i<7 else 'XxXXXX',.85,1,pan=-.2); s.pat('4r','rope',b,'X.oxox' if i<7 else 'XxXxXX',.55,1,pan=.15)
    if sec!=3: s.mel('4s','vln',b,m[i],.85,-.35,att=.01); s.mel('4s','vln',b,m[i],.75,-.15,att=.01,tr=-12); s.mel('4b','horn',b,m[i],.85,-.3,tr=-12)
    else: s.n('4b','horn',c[2:4],b,0,5.6,.85,-.3); s.n('4s','vlnT',[x+12 for x in c[3:6]],b,0,6,.6,-.3)
    if sec in(2,5): s.mel('4b','tpt',b,m[i],.6,.15)
    s.n('4s','choir',c[3:6],b,0,5.8,.7,0,.05); s.n('4b','tbn',[c[1],c[2]],b,0,5.4,.65,.3,.02); s.n('4l','cb',c[0],b,0,5.7,.8,.2,.02)
    for k in range(6): s.n('4l','vlaS',max(48,c[3+k%2]),b,k,.85,.65 if k%3==0 else .5,.1)
    if i==0: s.h('4f','clash',b,0,.55)
    if i in(0,4): s.h('4f','anvil',b,0,.3,.4)
g=s.get
S1=g('1')*.7+lp(g('1d'),500)*.5+g('1h')*.75; S1=S1+.7*reverb(S1,3.6,.035,4200)
S2=bell(g('2d'),90,3)*.55+shelf(g('2p'),3000,2)*.5+g('2')*.8; S2=S2+.4*reverb(S2,3,.03,4200)
S3=g('3')+g('3c')*1.0; S3=S3+.8*reverb(S3,3.6,.035,4200)
w=np.tanh(comp(bell(g('4d'),70,5),-14,3)*1.8)*.5; S4=w*.9+g('4r')*1.3+g('4s')*1.15+np.tanh(g('4b')*1.4)*.75+g('4l')*.9+g('4f')*.9; S4=bell(shelf(S4+.5*reverb(S4,3.2,.035,4200),4000,4),420,-2.5)
e=Loop(96,4,4); e.n('a','horn',[50,57,62],0,0,3,.9,-.3);e.n('a','tbn',[38,45,50],0,0,3,.85,.3);e.n('a','choir',[50,57,62,69],0,0,3.5,.9);e.n('a','vln',[62,69,74],0,0,3.5,.85);e.n('a','cb',38,0,0,3.5,.8);e.h('f','bd',0,0,1);e.h('f','taiko',0,0,1);e.h('f','clash',0,0,.6);e.n('a','chimes',74,0,0,4,.7);e.n('a','reg',[38,50,57],0,0,3,.6)
x=np.tanh(e.get('a'))+e.get('f')*.6; finish(s,'iron-gate',[S1,S2,S3,S4],shelf(x+.7*reverb(x,3.6),4000,4))
