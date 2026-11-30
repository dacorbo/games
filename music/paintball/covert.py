from stems import *
# Covert: 7/8 (2+2+3), E minor, 32 bars
s=Loop(236,7,32)
bl=[[28,None,31,None,33,34,35],[28,None,26,None,28,31,None]]
prog=[0,0,0,0,5,5,0,0,3,3,-2,-2,0,0,-1,-1]
def ch(b): return {0:[52,59,64,67],5:[57,60,64,69],3:[55,59,62,67],-2:[50,57,62,66],-1:[51,57,63,66]}[prog[b%16]]
lead=['E5:4 D5:1 B4:2','A4:1 B4:1 D5:1 E5:4','G5:4 E5:1 D5:2','E5:3 B4:4','A5:4 G5:1 E5:2','C6:2 B5:1 A5:1 G5:3','E5:4 D5:1 B4:2','D5:1 E5:1 G5:1 E5:4','B5:4 G5:1 D5:2','G5:2 F#5:1 E5:1 D5:3','A5:4 F#5:1 D5:2','F#5:3 E5:1 D5:3','G5:4 E5:1 B4:2','E5:3 G5:1 A#5:3','A5:4 F#5:1 D#5:2','B5:3 A5:1 F#5:3']
for b in range(32):
    i=b%16;sec=b//16;o=prog[i];c=ch(b)
    # 1: bass alone, a clock, a chill in the strings
    for k,p in enumerate(bl[b%2]):
        if p is not None and (b%2 or k in(0,2,4)): s.n('1','cbP',p+o if p+o>=28 else p+o+12,b,k,1.6,.6 if k in(0,4) else .48)
    s.pat('1c','xs',b,'x.o.o.o',.35,1,pan=.3); s.n('1t','vlnT',[c[2]+12],b,0,7,.2,-.3,.3)
    if i%8 in(3,7): s.mel('1v','vibes',b,['r:2 B5:1 A#5:4','r:2 G5:1 F#5:4'][sec],.4,-.3)
    # 2: hand drums, brushed kit
    s.pat('2','bongm',b,'o.oxo.o',.4,1,pan=.35); s.pat('2','conga',b,'..x..x.',.5,1,pan=-.35); s.pat('2','tumba',b,'x...x.o',.55,1,pan=-.2)
    for k in range(14): s.h('2','shk' if k%2==0 else 'shk2',b,k/2,.3 if k%4==0 else .16,.5)
    s.pat('2k','jk',b,'x...x..',.5,1); s.pat('2k','js',b,'..o...o',.45,1); s.n('2b','fbass',[p for p in bl[b%2]][0]+o,b,0,1.6,.55)
    # 3: vibes motif, then sax
    if sec==0:
        if i%4<2 or i>=12: s.mel('3v','vibes',b,['r:2 B4:1 D5:1 E5:2 G5:1','F#5:3 E5:1 D5:2 B4:1'][b%2],.55,-.3,tr=o)
        s.n('3p','vla',c[1:3],b,0,6.8,.35,.3,.1)
    else: s.mel('3','sax',b,lead[i],.6,.05,att=.02,tr=-12)
    if b%4==3: s.n('3p','tptS',[c[2]+12,c[3]+12],b,5,.5,.4,.25); s.n('3p','hornS',c[1:3],b,5,.5,.45,-.2)
    # 4
    f=i%8==7
    s.pat('4k','k',b,'X..x.X.' if b%2 else 'X...X..',.9,1); s.pat('4k','s',b,'..X...X' if not f else 'X.XxXXX',.75,1); s.pat('4k','snr',b,'..X...X' if not f else 'X.XxXXX',.45,1); s.pat('4c','rd',b,'X.x.x.x',.5,1,pan=.3)
    for k,v in enumerate('..X..X.' if b%4!=3 else 'X..X..X'):
        if v=='X': s.n('4b','tptS',[c[2]+12,c[3]+12],b,k,.5,.85,.25); s.n('4b','tbnS',c[:2],b,k,.5,.9,-.3); s.n('4b','hornS',c[1:3],b,k,.5,.85,-.1)
    for k in range(7): s.n('4s','vcS',[c[0],c[0],c[0]+12,c[0],c[1],c[0],c[0]+12][k],b,k,.8,.7 if k in(0,2,4) else .5,.3); s.n('4s','vlnS',[c[2]+12,c[3]+12][k%2],b,k,.8,.6 if k in(0,2,4) else .45,-.35)
    s.mel('4h','horn',b,lead[i],.8,-.2,tr=-12)
    if sec: s.mel('4h','tpt',b,lead[i],.65,.1); s.mel('4v','vln',b,lead[i],.6,-.3,tr=12)
    for k,p in enumerate(bl[b%2]): 
        if p is not None: s.n('4l','fbass',p+o,b,k,.95,.8)
    if i%8==0: s.h('4c','cr',b,0,.6)
g=s.get
S1=comp(bell(g('1'),1200,3),-20,2)*1.2+g('1c')*.35+g('1t')*.5+g('1v')*1.0; S1=S1+.4*reverb(S1,2,.02,5000,250)
S2=shelf(hp(g('2'),70),3000,2)*.8+g('2k')*.5+lp(g('2b'),900)*.5; S2=S2+.18*reverb(S2,1.4)
S3=g('3v')*1.1+g('3')*1.0+g('3p')*.7; S3=S3+.6*reverb(S3,2.2,.02,5000)
kt=np.tanh(comp(bell(bell(g('4k'),70,3),4500,3),-14,3)*1.6)*.6; S4=kt+g('4c')*.8+np.tanh(g('4b')*1.7)*.6+shelf(g('4s'),3000,3)*.9+np.tanh(g('4h')*1.3)*.75+g('4v')*.7+lp(np.tanh(g('4l')*1.6),900)*.4; S4=shelf(S4+.28*reverb(S4,1.8,.02,5500),5000,3)
e=Loop(118,4,4); e.n('a','tbn',[40,47,52],0,0,.7,1);e.n('a','tptS',[67,71,76],0,0,.7,1);e.n('a','cbP',28,0,0,6,1);e.h('f','k',0,0,1);e.h('f','cr',0,0,.6);e.n('a','piano',[28,40],0,0,9,.9);e.n('a','vibes',[78,83],0,1.5,6,.5);e.n('a','vlnT',[76,83],0,0,6,.35)
x=e.get('a')+e.get('f')*.5; finish(s,'covert',[S1,S2,S3,S4],shelf(x+.6*reverb(x,2.6),5000,2),(-26.5,-26,-22.5,-17.5))
