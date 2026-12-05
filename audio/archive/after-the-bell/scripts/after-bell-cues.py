"""Additional original audio for the playable tutorial."""
from pathlib import Path
import subprocess
import tempfile

import numpy as np


def build(base, ffmpeg):
    time, tone, noise, envelope = base.time, base.tone, base.noise, base.envelope
    smooth, add, fade, asset = base.smooth, base.add, base.fades, base.asset
    burst, modal = base.burst, base.modal
    rate = base.RATE
    sounds = base.sounds

    def bell(pitch, distant=False):
        t = time(11)
        direct = np.zeros_like(t)
        # Hum, prime, tierce, quint and nominal carry the cast bell.
        # The clapper excites a separate, much shorter body of high modes.
        modes = [
            (.501, .25, 1.17), (1.002, .72, 1.56), (1.197, .42, 1.06),
            (1.505, .24, .84), (2.009, .40, .85), (2.386, .23, .73),
            (2.692, .19, .55), (3.083, .18, .39), (4.168, .21, .28),
            (5.294, .12, .16), (7.146, .10, .086), (10.26, .04, .04),
        ]
        for i, (ratio, level, decay) in enumerate(modes):
            hz = pitch*ratio
            phase = .4 + i*.37
            bloom = (np.sin(base.TAU*hz*t+phase) +
                     .19*np.sin(base.TAU*hz*(1.0016+i*.00022)*t+phase*.72))
            direct += level*bloom*envelope(t, .0015+i*.00012, decay)
        direct += .44*noise(t, 1400, 7600)*envelope(t,.00065,.0047)
        direct += .24*noise(t, 430, 2800)*envelope(t,.0009,.019)
        direct = fade(direct, .0008, .095)
        freq = np.fft.rfftfreq(len(t), 1/rate)
        filtered = np.fft.irfft(
            np.fft.rfft(direct)/(1+(freq/(1500 if distant else 3300))**2), n=len(t))
        result = direct * (.55 if distant else 1)
        if distant:
            result = filtered*.64 + direct*.12
        for when, gain in [(.083,.32),(.151,-.21),(.260,.26),(.409,.18),(.632,-.14),(.88,.11),(1.23,.085),(1.68,.062)]:
            add(result, filtered, when*(1.19 if distant else 1), gain*(1.27 if distant else 1))
        late = np.zeros_like(result)
        for when in np.linspace(.7, 3.6, 26):
            delay = when + base.rng.uniform(-.035,.035)
            shade = base.rng.choice([-1,1])*.046*np.exp(-when/1.28)
            add(late, filtered, delay, shade)
        result += late
        stone_tail = modal(11, pitch, [
            (.501,.27,2.66), (1.002,.57,2.63), (1.197,.15,1.97), (2.009,.20,1.63),
        ], .11)
        for when, gain in [(1.15,.13),(1.62,-.087),(2.36,.079),(3.12,.060),(4.11,-.045)]:
            add(result, stone_tail, when, gain*(1.24 if distant else 1))
        return fade(result, .001, .76)

    original = sounds['tower-bell'].copy()
    revised = bell(293.66)
    near_rms = np.sqrt(np.mean(revised[:rate*3]**2))
    old_rms = np.sqrt(np.mean(original[:rate*3]**2))
    old_peak = np.max(np.abs(original))
    near_peak = np.max(np.abs(revised))
    reference_level = min(.77/near_peak*near_rms, .77/old_peak*old_rms)

    replacements = {'tower-bell', 'tower-bell-far', 'tower-chime-0217'}
    base.catalog[:] = [row for row in base.catalog if row['id'] not in replacements]
    asset('tower-bell-original', 'Campanile bell — original A/B', 'Story', 'Campanile',
          'Previous strike, loudness-matched over the first three seconds.',
          original, level=reference_level/old_rms*old_peak)
    asset('tower-bell', 'Campanile bell — revised', 'Story', 'Campanile',
          'A sharp bronze clapper and long, irregular stone reflections.',
          revised, level=reference_level/near_rms*near_peak)
    asset('tower-bell-far', 'Campanile bell — across campus', 'Story', 'Campanile',
          'Less direct sound and a longer sense of distance.', bell(293.66, True), level=.61)
    for hz, id in [(196,'196'),(246.94,'247')]:
        asset('tower-strike-'+id, 'Campanile strike · '+id+' Hz', 'Story', 'Campanile',
              'Individual pitched bronze strike for the opening cinematic.', bell(hz), level=.73)
    pitches = ['tower-strike-196','tower-strike-247','tower-bell','tower-strike-247','tower-strike-196']
    strike_times = [.12,1.62,3.2,4.85,6.18]
    opening = np.zeros((round(17.2*rate),2))
    for i, (id, at) in enumerate(zip(pitches,strike_times)):
        add(opening,sounds[id],at,.72,[.10,.02,-.12,-.02,.13][i])
    asset('scene-campanile-opening','Campanile Opening · Five strikes','Scene','Campanile',
          'The tutorial’s five strikes and the full stone tail.',
          np.tanh(opening),level=.81,cues=[
              {'at':at,'label':f'Strike {i+1}','light':.73} for i,at in enumerate(strike_times)
          ])
    clock = np.zeros(round(12.7*rate))
    add(clock, sounds['tower-bell'],0,.83)
    add(clock, bell(349.23),1.42,.34)
    asset('tower-chime-0217','2:17 carillon chime','Story','Campanile',
          'The revised two-note clock cue for the Doe loop.',clock,level=.72)

    def characterize(ids, actor, role):
        for row in base.catalog[-ids:]:
            row['character'] = actor
            row['role'] = role

    def voice_take(line, voice, speed):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'line.aiff'
            subprocess.run(['say','-v',voice,'-r',str(speed),'-o',str(path),line],check=True)
            data = subprocess.check_output([ffmpeg,'-v','error','-i',str(path),'-ac','1','-ar',str(rate),'-f','f32le','-'])
        spoken = np.frombuffer(data,dtype='<f4').astype(float)
        voiced = np.flatnonzero(np.abs(spoken)>.012)
        if len(voiced)==0:
            raise ValueError(f'Silent scratch take: {line}')
        return np.pad(spoken[max(0,voiced[0]-1500):voiced[-1]+3200],(4800,7200))

    for actor, prefix, weight, lines, voice, speed in [
        ('Oski','oski',.79,
         ['Thought I heard someone.', 'You left good tracks, Warrior.', 'Race you to the tower.'],
         'Reed (English (US))',152),
        ('King Warrior','king-warrior',1.22,
         ['There you are, Oski.', 'I took the shortcut first.', 'Try to keep up, Bear.'],
         'Eddy (English (US))',175),
    ]:
        for i in range(1,5):
            t=time(.40)
            step=base.heel('stone',i)
            signal=np.zeros_like(t)
            if prefix=='oski':
                add(signal,step,0,.83)
                signal += .63*tone(t,73+i*5)*envelope(t,.003,.052)
                signal += .11*noise(t,320,2100)*envelope(t,.008,.091)
            else:
                add(signal,step,0,.73)
                signal += .44*noise(t,1350,5800)*envelope(t,.001,.026)
                add(signal,burst(.21,1100,5900,.001,.034,(0,.049),810+i*23),.052,.22)
            asset(f'{prefix}-step-{i:02}',f'{actor} · Stone step {i:02}','Foley',actor,
                  'A short grounded footfall for the player.',signal,level=.49,group=f'{prefix}-step')
        for name,title,spec in [
            ('breath','Sprint breath',(1.1,120*weight,1350*weight,.08,.19,(0,.39),96*weight)),
            ('effort','Attack effort',(.55,195*weight,1880*weight,.016,.077,(0,),126*weight)),
            ('hurt','Hurt reaction',(.72,140*weight,2050*weight,.007,.125,(0,.084),83*weight)),
        ]:
            s=burst(*spec)
            t=time(len(s)/rate)
            s*=.86+.14*tone(t,10+5*weight)
            asset(f'{prefix}-{name}',f'{actor} · {title}','Foley',actor,
                  'Original close vocal effort and cloth texture.',s,level=.53)
        characterize(7,actor,'Player')
        approach=np.zeros(len(time(3.75)))
        for i,at in enumerate([.26,.97,1.59,2.16,2.72,3.21]):
            add(approach,sounds[f'{prefix}-step-{1+i%4:02}'],at,.27+.12*i)
        asset(f'rival-{prefix}-approach',f'{actor} · Rival approaching','Foley',actor,
              'The other mascot closes distance from just out of earshot.',approach,level=.53)
        for label,line in zip(['encounter','shortcut','challenge'],lines):
            dry=voice_take(line,voice,speed)
            t=time(len(dry)/rate)
            freq=np.fft.rfftfreq(len(dry),1/rate)
            radio=np.fft.irfft(np.fft.rfft(dry)*(freq/np.sqrt(freq**2+260**2))**2/(1+(freq/3350)**5),n=len(dry))
            radio=.72*np.tanh(radio*2.3)
            add(radio,base.peak(fade(burst(.14,920,4900,.002,.026)),.14),0)
            add(radio,base.peak(fade(burst(.15,900,4600,.002,.028)),.13),t[-1]-.15)
            for kind,sound in [('dry',dry),('radio',radio)]:
                asset(f'rival-{prefix}-{label}-{kind}',f'{actor} · {label.title()} ({kind})','Dialogue',actor,
                      'English synthetic scratch take for the opposing mascot.',sound,level=.58,transcript=line)
        characterize(7,actor,'Rival')

    for index, name, pitch, noise_band, rhythm in [
        (1,'Shadow 1 · Scrape',176,(1100,5750),(0,.11,.18)),
        (2,'Shadow 2 · Hollow',79,(125,1600),(0,.14,.27)),
        (3,'Shadow 3 · Hiss',306,(990,5700),(0,.07,.14)),
    ]:
        low,high=noise_band
        for event,length,rise,decay,pulses,amount in [
            ('approach',1.1,.075,.14,rhythm,.42), ('windup',.56,.023,.23,(0,),.61),
            ('strike',.66,.002,.08,(0,.067),.58), ('hit',.55,.003,.088,(0,),.55),
            ('disperse',1.19,.023,.19,(0,.18),.53),
        ]:
            t=time(length)
            if event=='windup':
                s=(.57*noise(t,low,high)+.55*np.sin(base.TAU*(pitch*t+120*t*t)))*smooth(t/.10)*(1+.65*t)
            elif event=='disperse':
                s=burst(length,low,high,rise,decay,pulses,pitch*.57)
                s+=.49*np.sin(base.TAU*(pitch*t-32*t*t))*envelope(t,.024,.19)
            else:
                s=burst(length,low,high,rise,decay,pulses,pitch)
            if index==2:
                s=base.reflections(s,[(.056,-.32),(.127,.17)])
            if index==3:
                s *= .74 + .26*tone(t,8)
            asset(f'shadow-{index}-{event}',f'{name} · {event.title()}',
                  'Combat',name,f'Positional {event} cue for the {index} encounter slot.',s,level=amount)
        characterize(5,name,'Shadow')

    for id,title,description,spec in [
        ('chest-open','Open the wooden chest','Latch, hollow wood, hinge and lid stop.',(1.24,210,3750,.003,.087,(0,.13,.29,.51),198)),
        ('pickup-blade','Pick up the Rift Blade','Bright steel draw with a short grip thud.',(.91,1200,7900,.023,.099,(0,.24),1160)),
        ('pickup-hood','Pick up the Scout Hood','Dry fabric and a small buckle tooth.',(.63,710,3900,.023,.085,(0,.17),375)),
        ('pickup-boots','Pick up the Trail Boots','Leather flex and muted sole impact.',(.70,220,2940,.007,.11,(0,.12),88)),
        ('pickup-charm','Pick up the Bell Charm','A small bright chink with a short tail.',(.96,1400,7400,.001,.065,(0,.082),1320)),
        ('pickup-generic','Pick up an item','One clean handling cue with a soft receipt tick.',(.48,510,3800,.003,.055,(0,.075),510)),
        ('pickup-key','Pick up a key','Two small uneven metal contacts.',(.71,1700,7200,.001,.074,(0,.067,.13),1660)),
        ('key-insert','Insert the key','Close scrape and seated pin click.',(.69,980,5700,.006,.072,(0,.19),815)),
        ('key-turn','Turn the lock','Ratchet teeth, then a firm latch release.',(.86,520,6100,.005,.083,(0,.083,.25),712)),
        ('item-equip','Equip item','Short fabric pull and a small clasp.',(.50,480,3700,.012,.065,(0,.14),328)),
        ('item-unequip','Stow item','Loose fabric and a softer return into the bag.',(.51,410,2900,.022,.079,(0,.13),190)),
    ]:
        s=burst(*spec)
        t=time(len(s)/rate)
        if id in ('pickup-blade','pickup-charm','pickup-key'):
            pitch={'pickup-blade':886,'pickup-charm':1760,'pickup-key':1225}[id]
            s+=.74*modal(len(s)/rate,pitch,[(1,.63,.12),(1.37,.33,.07),(2.19,.22,.047)],.002)
        if id=='chest-open':
            s += .36*np.sin(base.TAU*(102*t-30*t*t))*envelope(t,.12,.22)
        asset(id,title,'Items','Inventory',description,s,level=.55)

    t=time(10)
    hum=(.66*tone(t,78)+.24*tone(t,156)+.086*tone(t,235.1))*(.7+.17*tone(t,1.1))+.08*noise(t,260,1300)
    asset('sather-resonance','Sather Gate · Metal resonance','Crossing','Sather Gate',
          'Directional iron vibration used as the player approaches.',hum,loop=True,level=.31)
    campus = base.bed(20,43,410,(370,1900),.38,.30,.35)
    creek = sounds['amb-creek']
    campus += creek*.47 + sounds['amb-campus-edge']*.29
    asset('sather-exterior','Sather Gate · Creekside exterior','Ambience','Sather Gate',
          'Low traffic, creek air and sheltered stone.',campus,loop=True,level=.35)
    t=time(24)
    water=base.bed(24,97,490,(240,1700),.45,.43,.36)
    phase=base.TAU*t/24
    pulse=(.18+.13*np.cos(5*phase+.2))[:,None]
    shadow=water*.84+pulse*noise(t,430,2050)[:,None]
    asset('shadow-campus-bed','Shadow Campus · Distant reverse air','Ambience','Shadow Campus',
          'Narrow wind and a recognizable creek rhythm hollowed into irregular reflections.',
          shadow,loop=True,level=.32)
    shadow_chest=base.bed(20,45,210,(130,1230),.32,.19,.12)
    asset('shadow-chest-bed','Shadow Campus · Chest clearing','Ambience','Shadow Campus',
          'Subdued shadow air around the chest and combat clearing.',shadow_chest,loop=True,level=.24)

    s=burst(1.12,510,6300,.001,.10,(0,.039,.103),159)
    asset('sather-open','Sather Gate · Rift opens','Crossing','Sather Gate',
          'A dry iron crack with short stone reflections.',base.reflections(s,[(.061,.24),(.171,.19)]),level=.68)
    t=time(2.42)
    suction=(.55*noise(t,135,2300)+.29*np.sin(base.TAU*(42*t+32*t**3)))*smooth(t/.8)*smooth((2.19-t)/.22)
    asset('sather-pull','Sather Gate · The pull','Crossing','Sather Gate',
          'Air accelerates and drops away as the screen darkens.',suction,level=.60)
    s=burst(1.69,100,2600,.003,.13,(0,.102,.35),68)
    asset('sather-arrival','Shadow Campus · Landing','Crossing','Shadow Campus',
          'A close impact and one hollow reflection beyond the gate.',base.reflections(s,[(.21,.22),(.42,-.16)]),level=.62)

    def mix_scene(*args,**kwargs):
        base.scene_mix(*args,**kwargs)

    mix_scene('scene-sather-crossing','Sather Gate · Approach → Crossing → Shadow Campus','Sather Gate',
              'Walk beside the creek, hear the gate pull the air away, then land in shadow Berkeley.',26,
              [('sather-exterior',0,12.14,.76),('sather-resonance',4,11,.49),
               ('shadow-campus-bed',13.55,26,.73),('shadow-chest-bed',19,26,.33)],
              [('tower-bell-far',.8,.36,-.48),('sather-open',11,.72,.27),('sather-pull',11,.63,0),
               ('sather-arrival',13.55,.69,0),('shadow-3-approach',20.6,.29,-.43),
               ('chest-open',22.3,.48,.22),('pickup-blade',22.95,.48,.21)] +
              base.steps('stone',[3.4,4.06,4.69,5.31,5.93,6.54,7.15,7.76,8.35,8.94,9.49,10.02]),
              [{'at':0,'label':'Creekside approach','light':.66},{'at':11,'label':'Gate opens','light':.83},
               {'at':11.54,'label':'The pull begins','light':.58},{'at':12.58,'label':'Fade to shadow','light':.06},
               {'at':13.55,'label':'Shadow Campus landing','light':.31}],
              stops={'tower-bell-far':10.99})
