from eng import *
I={}
def lib():
    S=CO+'Strings/';B=CO+'Brass/'
    for k,d in dict(vln=S+'Violin Section/susVib',vlnS=S+'Violin Section/Spic',vlnT=S+'Violin Section/Trem',vlnP=S+'Violin Section/Pizz',vla=S+'Viola Section/susvib',vlaS=S+'Viola Section/spic',vlaT=S+'Viola Section/trem',
      vc=S+'Cello Section/susvib',vcS=S+'Cello Section/spic',vcT=S+'Cello Section/trem',vcP=S+'Cello Section/pizzT',cb=S+'Solo Contrabass/SusVib',cbS=S+'Solo Contrabass/Spic',cbP=S+'Solo Contrabass/Pizz',solo=S+'Solo Violin/Arco Vib',
      horn=B+'F Horn/sus',hornS=B+'F Horn/stac',tbn=B+'Tenor Trombone/sus',tbnS=B+'Tenor Trombone/stac',tpt=B+'Trumpet/sus',tptS=B+'Trumpet/stac',tuba=B+'Tuba/sus',tubaS=B+'Tuba/stac',
      flute=CO+'Woodwinds/Flute/expvib',bsnS=CO+'Woodwinds/Bassoon/stac',tenrec=VC+'Aerophones/Edge-blown Aerophones/Baroque Tenor Recorder/SusVib',altrec=VC+'Aerophones/Edge-blown Aerophones/Baroque Alto Recorder/SusVib',
      soprec=VC+'Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain',organ=VC+'Aerophones/Edge-blown Aerophones/Pipe Organ/Loud',pedal=VC+'Aerophones/Edge-blown Aerophones/Pipe Organ/Loud Pedal',reg=VC+'Aerophones/Edge-blown Aerophones/Renaissance Organ/Full',
      harmo=VC+'Aerophones/Free Aerophones/Harmonica-Hohner-Special20-C/Sustains/Vib',sax=VC+'Aerophones/Reed Aerophones/Tenor Saxophone/Vibrato',saxS=VC+'Aerophones/Reed Aerophones/Tenor Saxophone/Staccato',
      harp=VC+'Chordophones/Composite Chordophones/Folk Harp',strum=VC+'Chordophones/Composite Chordophones/Strumstick/Finger',psal=VC+'Chordophones/Zithers/Psaltery, Bowed and Plucked/Pluck',psalB=VC+'Chordophones/Zithers/Psaltery, Bowed and Plucked/LongBow',
      piano=VC+'Chordophones/Zithers/Grand Piano, Kawai - Legacy/Sustains',harpsi=VC+'Chordophones/Zithers/Harpsichord, English/Sustains/Normal',marim=VC+'Idiophones/Struck Idiophones/Marimba',vibes=VC+'Idiophones/Struck Idiophones/Vibraphone/Hard Mallets',
      chimes=VC+'Idiophones/Struck Idiophones/Tubular Bells 2').items():
        I[k]=Inst(d)
    return I
if __name__=='__main__': lib()
