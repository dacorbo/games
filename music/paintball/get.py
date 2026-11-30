import json,os,urllib.request,urllib.parse,concurrent.futures as cf,sys
B=os.path.dirname(os.path.abspath(__file__))+'/dl/'
W={'VSCO-2-CE':['Brass/F Horn/','Brass/Tenor Trombone/','Brass/Trumpet/sus/','Brass/Trumpet/susvib/','Brass/Trumpet/stac/','Brass/Tuba/','Strings/Cello','Strings/Solo','Strings/Viola','Strings/Violin Section','Woodwinds/Flute/expvib','Woodwinds/Bassoon/stac','Woodwinds/Piccolo'],
'VCSL':['Aerophones/Edge-blown Aerophones/Baroque','Aerophones/Edge-blown Aerophones/Pipe Organ/Loud','Aerophones/Edge-blown Aerophones/Renaissance Organ/Full','Aerophones/Free Aerophones/Harmonica-Hohner-Special20-C/Sustains','Aerophones/Reed Aerophones/Tenor Sax','Chordophones/Composite Chordophones/','Chordophones/Zithers/Psaltery','Chordophones/Zithers/Grand Piano, Kawai - Legacy/Sus','Chordophones/Zithers/Harpsichord, English/Sustains/Normal','Idiophones/','Membranophones/']}
SK=['Friction','Legacy/Triang','Triangles','Wine','Mark Trees','Kalimba','Mbira','Hand Chimes','Hand Bells','Tubular Glock']
jobs=[]
for r,ps in W.items():
    for t in json.load(open(B+r+'.json'))['tree']:
        p=t['path']
        if p.lower().endswith('.wav') and any(p.startswith(x) for x in ps) and not any(s in p for s in SK): jobs.append((r,p,t['size']))
print(len(jobs),sum(j[2] for j in jobs)//1e6,flush=True)
def g(j):
    r,p,s=j;d=B+r+'/'+p
    assert '..' not in p
    if os.path.exists(d) and os.path.getsize(d)==s: return
    os.makedirs(os.path.dirname(d),exist_ok=True)
    for k in range(4):
        try: urllib.request.urlretrieve('https://raw.githubusercontent.com/sgossner/%s/HEAD/%s'%(r,urllib.parse.quote(p)),d);return
        except Exception as e: err=e
    print('FAIL',p,err)
with cf.ThreadPoolExecutor(24) as x: list(x.map(g,jobs))
print('done')
