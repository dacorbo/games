"""Renders a song as stems that loop together, quietest layer first, and an ending."""
from song import *
import sys
PRE=.5; PAD=.2 # seconds before the first beat while rendering; loop seconds repeated either side in the file
class Loop(Song):
    def __init__(s,bpm,beats,bars): super().__init__(bpm,beats,bars,9+PRE)
    def T(s,bar,beat=0): return PRE+(bar*s.beats+beat)*s.spb
    def fold(s,x):
        """whatever rings past the end comes round to the start"""
        L=int(round(s.len*SR)); x=x[:len(x)//L*L+L]; o=np.zeros((L,2),'f4')
        for i in range(0,len(x),L): o[:min(L,len(x)-i)]+=x[i:i+L]
        return np.roll(o,-int(PRE*SR),0)
OUT=DL+'../out/'
def enc(x,f,q=4):
    sf.write(f+'.wav',x,SR); os.system("ffmpeg -v error -y -i '%s.wav' -map_metadata -1 -c:a libmp3lame -q:a %d '%s.mp3'"%(f,q,f)); os.remove(f+'.wav')
LV=(-27.5,-25.5,-22.5,-17.5)
def finish(s,name,stems,end,lv=LV):
    os.makedirs(OUT,exist_ok=True); st=[]
    for x,l in zip(stems,lv):
        y=s.fold(hp(x,28)); y=y*10**((l-lufs(y))/20)
        pk=np.abs(y).max()
        if pk>.6: y=np.tanh(y/.6)*.6 if pk<1.2 else np.tanh(y/.7)*.7
        st.append(y.astype('f4'))
    full=sum(st); g=min(1,.97/np.abs(full).max()); p=int(PAD*SR)
    for i,y in enumerate(st): enc(np.vstack([y[-p:],y,y[:p]])*g,OUT+'%s-%d'%(name,i+1))
    e=end[int((PRE-.05)*SR):]; e=e[:int(6.5*SR)].copy(); k=int(3*SR); e[-k:]*=(np.linspace(1,0,k)**1.5)[:,None].astype('f4'); e=np.tanh(e*10**((-17-lufs(e))/20)*g)
    enc(e,OUT+name+'-end')
    print(name,'loop %.5fs'%(len(full)/SR),'mix LUFS by layers',[round(float(lufs(sum(st[:i+1])*g)),1) for i in range(4)],'gain %.2f peak %.2f'%(g,np.abs(full).max()*g))
    # a listen: quiet, warming up, closing stages, finale
    tot=np.vstack([full*0]*2); T=len(tot)/SR; t=np.arange(len(tot))/SR/T
    lvls=np.interp(t,[0,.2,.3,.42,.5,.64,.74,1],[.1,.1,.4,.4,.65,.65,1,1]); mix=0
    for (a,b),y in zip(BANDS,st):
        q=np.clip((lvls-a)/(b-a),0,1); q=q*q*(3-2*q); mix=mix+np.vstack([y,y])*q[:,None].astype('f4')*g
    mix=mix[:int(T*SR)]; n=int(.05*SR); mix[-n:]*=np.linspace(1,0,n)[:,None]; pr=np.vstack([mix,np.zeros_like(e)]); j=len(mix)-int(.05*SR); pr[j:j+len(e)]+=e
    enc(np.clip(pr*1.0,-.99,.99),OUT+name+'-preview',2)
BANDS=((-1,0),(.15,.4),(.4,.65),(.7,.95))
