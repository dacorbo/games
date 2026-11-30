from kit import *
import io,contextlib
lib()
M=VC+'Membranophones/Struck Membranophones/';D=VC+'Idiophones/Struck Idiophones/'
P=dict(bd=Perc(M+'Bass Drum 1','v7'),bd2=Perc(M+'Bass Drum 2','hit_ff|hit_f'),tomL=Perc(M+'Tom 2/Mallet','HitM_v4'),tomH=Perc(M+'Tom 1/Mallet','HitM_v4'),
 taiko=Perc(M+'Bass Drum 1','v5|v7',pitch=1.35),snr=Perc(M+'Snare Drum, Modern 2','HitSN_v5'),snrl=Perc(M+'Snare Drum, Modern 2','HitSN_v[23]'),rope=Perc(M+'Snare Drum, Rope Tension/Low','_tsn_Main_vl[34]'),ropel=Perc(M+'Snare Drum, Rope Tension/Low','_tsn_Main_vl[12]'),
 frL=Perc(M+'Frame Drum','HDrumL_Hit_v3'),frS=Perc(M+'Frame Drum','HDrumS_Hit_v3'),frm=Perc(M+'Frame Drum','HDrumS_HitMuted_v3'),dk1=Perc(M+'Darbuka','_1_hit_vl2'),dk2=Perc(M+'Darbuka','_3_hit_vl2'),dk3=Perc(M+'Darbuka','_5_hit_vl2'),
 anvil=Perc(D+'Anvil','Hit1_v3'),brake=Perc(D+'Brake Drum','1_Hammer_v3'),brake2=Perc(D+'Brake Drum','2_Hammer3_v[23]'),clash=Perc(D+'Clash Cymbals 1','_ff'),sus=Perc(D+'Suspended Cymbal 1','hit_f'),cresc=Perc(D+'Suspended Cymbal 1','cresc_2s'),cresc4=Perc(D+'Suspended Cymbal 1','cresc_4s'),
 hh=Perc(D+'Hi-Hat Cymbal','HitC_v[34]'),hho=Perc(D+'Hi-Hat Cymbal','HitO'),gong=Perc(D+'Gong 1','gong_f.wav|gong_fff'),shk=Perc(D+'Shaker, Small','HighFaster_Down'),shk2=Perc(D+'Shaker, Small','HighFaster_Up'),tamb=Perc(D+'Tambourine 1','Hit_v2'),clap=Perc(D+'Claps','Clap_rr'),
 bongH=Perc(M+'Bongos','BongoH_Hit1_v3'),bongL=Perc(M+'Bongos','BongoL_Hit1_v3'),bongm=Perc(M+'Bongos','BongoH_HitMuted1_v[23]'),conga=Perc(M+'Conga','Conga_HitN_v3'),tumba=Perc(M+'Conga','Tumba_HitN_v4'),slap=Perc(D+'Slapstick','slapstick_rr'),cajon=Perc(D+'Cajon','hit1_f'),
 ride=Perc(D+'Suspended Cymbal 1','hit_stick_mp'),bell=Perc(D+'Suspended Cymbal 1','hit_bell_mf'),roll=Perc(M+'Bass Drum 2','cresc_med'),guiro=Perc(D+'Guiro','Slow'),
 k=SFPerc(36,16),s=SFPerc(38,16),rk=SFPerc(36,8),t1=SFPerc(48,16),t2=SFPerc(45,16),t3=SFPerc(41,16),cr=SFPerc(49,16),cr2=SFPerc(57,16),ch=SFPerc(42,16),oh=SFPerc(46,16),rd=SFPerc(51,16),jk=SFPerc(36,32),js=SFPerc(38,32),xs=SFPerc(37,32),jr=SFPerc(51,32),jh=SFPerc(44,32))
I.update(choir=SF(52,rel=.5),ooh=SF(53,rel=.5),whist=SF(78,rel=.15),nyl=SF(24,rel=.15),steel=SF(25,rel=.15),clean=SF(27,rel=.12),palm=SF(28,rel=.05),bass=SF(34,rel=.06),fbass=SF(33,rel=.06),drawn=SF(109,rel=.1),ham=SF(15,rel=.4),sham=SF(106,rel=.2))
R=np.random.default_rng(7)
class Song:
    def __init__(s,bpm,beats,bars,tail=5):
        s.spb=60/bpm;s.beats=beats;s.len=bars*beats*s.spb;s.tr={};s.secs=s.len+tail
    def T(s,bar,beat=0): return 0.05+(bar*s.beats+beat)*s.spb
    def tk(s,k):
        if k not in s.tr: s.tr[k]=Track(s.secs)
        return s.tr[k]
    def n(s,bus,ins,p,bar,beat,d,v=.7,pan=0,att=0.,rel=None,hum=.006,off=0.,tr=0):
        for q in (p if isinstance(p,(list,tuple)) else [p]): note(s.tk(bus),I[ins],q+tr,max(0,s.T(bar,beat)+R.normal(0,hum)),d*s.spb,min(1,max(.05,v+R.normal(0,.02))),pan,att,rel,off)
    def h(s,bus,k,bar,beat,v=.8,pan=0,d=None,pitch=1.,hum=.004): P[k].hit(s.tk(bus),max(0,s.T(bar,beat)+R.normal(0,hum)),min(1,v*(1+R.normal(0,.04))),pan,d,pitch)
    def pat(s,bus,k,bar,p,v=.8,step=.25,pan=0,d=None,pitch=1.):
        """'X' hard, 'x' normal, 'o' soft"""
        for i,c in enumerate(p.replace(' ','')):
            if c!='.': s.h(bus,k,bar,i*step,v*{'X':1,'x':.78,'o':.45}[c],pan,d,pitch)
    def mel(s,bus,ins,bar,txt,v=.7,pan=0,leg=1.,**k):
        """'D4:1.5 r:.5 ...' lengths in beats"""
        b=0
        for w in txt.split():
            p,d=w.split(':');d=float(d)
            if p!='r': s.n(bus,ins,[nm(q) for q in p.split('+')],bar,b,d*leg,v,pan,**k)
            b+=d
        return b
    def get(s,k): return s.tk(k).b.copy()
    def fin(s,x,fade=3.5,target=-14):
        x=x[:int((s.secs)*SR)]; k=int(fade*SR); x[-k:]*=(np.linspace(1,0,k)**1.5)[:,None].astype('f4'); return master(x,target)
def report(stems):
    for k,x in stems.items(): print('   %-9s %.1f'%(k,10*np.log10((x**2).mean()*2+1e-12)))
