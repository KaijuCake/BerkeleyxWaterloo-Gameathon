"""Render the local Flip Side review, WAV masters, and coverage sheet."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
import json
from pathlib import Path
import re
import subprocess
import tempfile
from zipfile import ZipFile
from contextlib import nullcontext
from score_reference import match_reference

import numpy as np
from locations import ROOMS, SITES, place_detail, walk
from scene_music import score_review
from audio_dsp import RATE, TAU, add, bed, burst, envelope, fades, heel, modal, noise, peak, rng, smooth, time, tone, write_pcm

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'source'
WEB = ROOT / 'review'
WAV = ROOT / 'masters'
INDEX = json.loads((SOURCE / 'scene-index.json').read_text())
samples = {}
catalog = []
coverage = []


def frames(seconds):
    return round(seconds * RATE)


def f32(cmd, channels=1):
    raw = subprocess.check_output([FFMPEG, '-v', 'error', *map(str, cmd),
                                   '-ar', str(RATE), '-ac', str(channels), '-f', 'f32le', '-'])
    data = np.frombuffer(raw, dtype='<f4').astype(float)
    return data if channels == 1 else data.reshape(-1, channels)


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def effect(signal, args):
    channels = 1 if signal.ndim == 1 else signal.shape[1]
    with tempfile.TemporaryDirectory() as folder:
        file = Path(folder) / 'input.wav'
        write_pcm(file, signal, 24)
        return f32(['-i', file, *args], channels)


def apple(signal, mode):
    if not APPLE:
        raise RuntimeError('Provide the compiled Apple Audio Unit renderer with --apple-space.')
    with tempfile.TemporaryDirectory() as folder:
        dry, out = (Path(folder) / name for name in ('input.wav', 'output.caf'))
        write_pcm(dry, np.column_stack((signal, signal)), 24)
        subprocess.run([APPLE, dry, out, mode], check=True)
        return f32(['-i', out])


def reflection(dry, duration, density, gain, seed):
    rand = np.random.default_rng(seed)
    impulse = np.zeros(frames(duration))
    for t, amplifier in [(.022, .31), (.040, -.22), (.072, .18), (.115, .13), (.19, -.09)]:
        if t < duration:
            impulse[frames(t)] += amplifier
    for t in rand.uniform(.047, duration, density):
        impulse[frames(t)] += rand.choice([-1,1])*.064*np.exp(-t/(duration*.37))
    with tempfile.TemporaryDirectory() as folder:
        file, response = (Path(folder) / name for name in ('input.wav', 'impulse.wav'))
        write_pcm(file, dry, 24)
        write_pcm(response, impulse, 24)
        wet = f32(['-i', file, '-i', response, '-filter_complex',
                   '[0:a][1:a]afir=dry=1:wet=1:gtype=none:irnorm=-1,highpass=f=95,lowpass=f=4300'])
    return dry+wet[:len(dry)]*gain


def record(name, filters, channels=1):
    return f32(['-i', SOURCE/(name+'.mp3'), '-af', filters], channels)


def loop_record(recording, length=14, blend=.65):
    count, seam = frames(length), frames(blend)
    if len(recording) < count + seam:
        copies = int(np.ceil((count+seam)/len(recording)))
        recording = np.concatenate([recording]*copies)
    wave = recording[:count].copy()
    g = smooth(np.arange(seam)/seam).reshape((-1,) + (1,)*(wave.ndim-1))
    wave[:seam] = recording[count:count+seam]*(1-g)+wave[:seam]*g
    return wave


def save(id, title, category, scene, description, signal, *, loop=False, amount=.61, trigger='',
         cues=(), subtitle=None, preview_only=False, native_gain=None):
    assert id not in samples
    signal = signal.copy() if loop else fades(signal, .003, .075)
    signal = peak(signal, amount) if native_gain is None else signal*native_gain
    samples[id] = signal.astype(np.float32)
    entry = dict(id=id, title=title, category=category, scene=scene, description=description,
                 seconds=round(len(signal)/RATE,3), channels=1 if signal.ndim==1 else 2, loop=loop,
                 trigger=trigger, previewOnly=preview_only)
    if cues:
        entry['cues'] = [{'at': t, 'label': label, 'caption': caption} for t,label,caption in cues]
    if subtitle:
        entry['subtitle'] = subtitle
    catalog.append(entry)
    return id


def mix(id,title,scene,description,length,layers,events,cues=(),amount=.77):
    signal=np.zeros((frames(length),2))
    for clip,start,end,gain in layers:
        track=samples[clip]
        selection=track[np.arange(frames(end-start))%len(track)]
        add(signal,fades(selection,.45,.32),start,gain)
    for clip,start,gain,pan in events:
        add(signal,samples[clip],start,gain,pan)
    stereo = effect(np.tanh(signal), ['-af','alimiter=limit=0.89:level=false:latency=1'])
    return save(id,title,'Scene Mix',scene,description,stereo,amount=amount,cues=cues,preview_only=True)


def make_bells(old):
    dry=record('bronze-bell','atrim=start=0.802:end=12.8,asetpts=PTS-STARTPTS,highpass=f=85,equalizer=f=2200:t=q:w=1.1:g=2.2')
    dry=peak(dry,.72)
    shaped=apple(dry,'bell')
    ring=reflection(shaped,3.9,140,1.7,370)
    ring=effect(np.clip(ring,-.97,.97),['-af','acompressor=threshold=0.58:ratio=2:attack=12:release=160,alimiter=limit=0.89:level=false:latency=1'])
    original=f32(['-i',old])
    window=frames(3)
    old_rms=np.sqrt(np.mean(original[:window]**2))
    new_rms=np.sqrt(np.mean(ring[:window]**2))
    reference=min(old_rms*.79/np.max(np.abs(original)),new_rms*.79/np.max(np.abs(ring)))
    save('bell-original','Campanile Bell · Previous mix','Bell A/B','Campanile',
         'The previous local synthetic strike, matched against the new mix over the first three seconds.',
         original,native_gain=reference/old_rms,preview_only=True)
    save('bell-campanile','Campanile Bell · Recorded bronze','Bell A/B','Campanile',
         'Recorded clapper and bell body with locally shaped stone reflections.',
         ring,native_gain=reference/new_rms,trigger='enterFlipSide(); interact(): Campanile with key')
    distant=effect(peak(ring,.78),['-af','highpass=f=90,lowpass=f=1750,equalizer=f=420:t=q:w=1:g=-2'])
    save('bell-distant','Campanile Bell · Across campus','Ambience','Campanile',
         'A reduced direct strike from a more distant listening position.',distant,amount=.46,
         trigger='Outdoor day/night emitter at Campanile coordinates')
    warning=modal(2.45,276,[(.51,.21,.52),(1,.62,.79),(1.236,.30,.41),(2.136,.19,.18)],.009)
    save('seal-chime','Seal alert','Gameplay','Flip Side',
         'A short rising metal tone and stone scrape with room left for the monster.',
         warning+.26*burst(2.45,420,4600,.01,.09),amount=.54,
         trigger='draw(): first exterior overlap with seal; rearm on exit')
    timer=np.zeros(frames(5.6))
    add(timer,distant,0,.55)
    add(timer,modal(4.85,107,[(1,.62,1.35),(1.51,.32,.77),(2.07,.10,.46)],.13),.49,.79)
    save('bell-cycle-expired','Bell cycle expires','Gameplay','Flip Side','Distant bronze followed by a slow lower answer.',
         timer,amount=.59,trigger='draw(): timer crosses zero; one cue per expiry')


def make_effects():
    surfaces={'paving':('stone',116,1900), 'grass':('grass',72,1200),
              'stone-steps':('stone',101,3100), 'indoor-hard':('indoor',145,2300)}
    for surface,(model,hz,bite) in surfaces.items():
        for action, count in [('walk',4),('run',3),('land',3)]:
            for i in range(1,count+1):
                clip=.42 if action!='land' else .60
                t=time(clip)
                thud=heel(model,i)
                out=np.zeros_like(t)
                if action=='walk':
                    add(out,thud,0,.89)
                elif action=='run':
                    add(out,thud,0,1)
                    out+=.29*noise(t,bite,bite+3300)*envelope(t,.002,.039)
                else:
                    add(out,thud,.014,.64)
                    out+=.48*tone(t,hz*.71)*envelope(t,.003,.072)
                    out+=.26*noise(t,250,bite+1300)*envelope(t,.0013,.082)
                save(f'{surface}-{action}-{i:02}',f'{surface.replace("-"," ").title()} · {action.title()} {i:02}',
                     'Footsteps',surface.replace('-',' ').title(),
                     'Use with collision-resolved ground motion and surface classification.',out,
                     amount={'walk':.42,'run':.51,'land':.54}[action],
                     trigger='draw(): accepted grounded horizontal displacement' if action!='land'
                     else 'draw(): airborne → grounded')
    actions=[
        ('door-open','Exterior door opens','Transition','Door latch and heavy leaf release.',(1.22,390,4500,.005,.11,(0,.12,.43),184),'enterInterior(throughDoor=true)'),
        ('door-exit','Exit onto campus','Transition','Door closing into open campus air.',(1.19,370,4300,.006,.108,(0,.13,.41),151),'leaveInterior()'),
        ('stairs-link','Interior stair transition','Transition','Three rising, hard stone contacts.',(1.43,350,4500,.004,.083,(0,.24,.55),137),'nearbyAction(): stair link'),
        ('skybridge-link','Student Union skybridge','Transition','Thin handrail resonance and air around the landing.',(1.32,660,3100,.041,.156,(0,.25),321),'nearbyAction(): cross-building link'),
        ('tower-elevator','Campanile elevator','Transition','Relay, trolley movement and a quiet arrival tone.',(1.65,240,3900,.008,.155,(0,.18,.68),318),'nearbyAction(): elevator link'),
        ('chest-empty','Empty chest','Gameplay','Old hinge, lid stop and hollow chamber. No reward cue.',(1.37,170,4000,.002,.10,(0,.18,.47),163),'interact(): chest opened without key'),
        ('chest-key','Key chest opens','Gameplay','The same chest mechanism with a different inner rattle.',(1.37,270,4900,.002,.094,(0,.18,.51),196),'interact(): chest opened with key'),
        ('key-gain','Key acquired','Gameplay','Close bright metal contact and short confirmation. The chest grants the key.',(.92,1200,7000,.002,.065,(0,.061,.17),1274),'interact(): hasKey becomes true'),
        ('key-use','Campanile key confirmed','Gameplay','Short key contact under the checkpoint bell.',(.63,570,5900,.003,.062,(0,.12,.24),754),'interact(): save succeeds'),
        ('checkpoint-denied','Campanile without key','Gameplay','Muted latch response and tactile stop.',(.6,260,2350,.006,.07,(0,.105),101),'interact(): Campanile lacks key'),
        ('monster-route','The creature reads the route','Creature','Low, distant scrape before the creature closes in.',(1.6,170,2050,.08,.22,(0,.37),119),'draw(): visible pursuit/memory update; debounce'),
        ('lamp-short','Streetlamp short circuit','Lighting','Sharp ballast arc followed by a fast dying fizz.',(1.27,910,8200,.001,.097,(0,.012,.055,.138),189),'Future lighting event; review only'),
        ('lamp-relay','Streetlamp power returns','Lighting','Dry relay and relay return click.',(.69,430,4650,.001,.075,(0,.072),289),'Future lighting event; review only'),
    ]
    for id,title,category,desc,params,trigger in actions:
        signal=burst(*params)
        if id in ('key-gain','key-use'):
            signal+=.66*modal(params[0],1160,[(1,.59,.098),(1.55,.29,.057),(2.216,.17,.046)],.002)
        elif id.startswith('chest'):
            signal+=.62*modal(params[0],108,[(1,.63,.16),(1.91,.39,.095)],.012)
        save(id,title,category,'Campus interactables',desc,signal,trigger=trigger,preview_only=category=='Lighting')

    t=time(6)
    hum=(.7*tone(t,60)+.28*tone(t,120)+.12*tone(t,180))*(.88+.11*tone(t,4.5))+.043*noise(t,170,980)
    save('lamp-hum','Streetlamp ballast hum','Lighting','Flip Side','Electrical underscore at a lamp position.',
         hum,loop=True,amount=.29,trigger='Future lighting emitter; review only',preview_only=True)

    transition=time(4.1)
    draw=(.33*noise(transition,70,2000)+.24*np.sin(TAU*(50*transition+19*transition**2)))*smooth(transition/.75)*smooth((2.55-transition)/.31)
    save('flip-side-entry','Entering the Flip Side','Transition','Telegraph at Bancroft',
         'Air pulls inward and cuts out as the familiar street changes.',draw,amount=.61,trigger='enterFlipSide()')
    cue=burst(1.8,130,2500,.002,.16,(0,.085,.43),62)
    save('monster-caught','The monster finds you','Creature','Flip Side',
         'A close compressed impact with a brief pause before respawn.',cue,amount=.69,
         trigger='draw(): monster reaches player; immediately before respawnPlayer()')
    save('respawn-anchor','Respawn at the anchor','Gameplay','Flip Side',
         'The lower bronze tone returns the player to the plaza or saved tower.',modal(2.7,145,[(.5,.36,.51),(1,.63,.92),(2.01,.21,.43)],.038),
         amount=.5,trigger='respawnPlayer(): after exterior position is restored')
    for id,title,low,high,hz,pulses,amount in [
        ('monster-distant','Monster breathing · distant',75,1170,55,(.17,.92,1.84),.46),
        ('monster-near','Monster breathing · close',100,2670,72,(.09,.68,1.40),.65),
    ]:
        t=time(3.6)
        phonation=np.zeros_like(t)
        for pulse in pulses:
            u=np.maximum(t-pulse,0)
            attack=np.sin(TAU*(hz*u-6.7*u*u))+.24*tone(u,hz*2.07)
            phonation+=attack*envelope(u,.095,.19)*(.77+.23*tone(u,12.6))
        dry=.43*phonation+.38*burst(3.6,low,high,.17,.21,pulses)
        space=apple(peak(dry,.69),'creature')
        space=effect(peak(space,.75),['-af','acompressor=threshold=0.23:ratio=3:attack=16:release=100'])
        save(id,title,'Creature','Flip Side','Nonverbal creature vocal texture with locally processed reflections.',
             space,amount=amount,trigger='draw(): spatial monster proximity layer while alert and outdoors')


def make_outdoors():
    crowd=loop_record(record('plaza','atrim=start=3.5,highpass=f=155,lowpass=f=2700',2))
    creek=loop_record(record('creek','atrim=start=4.0,highpass=f=190,lowpass=f=3600',2))
    open_air=bed(14,45,365,(810,3200),.48,.43,.32)
    street=bed(14,32,220,(312,1410),.35,.30,.18)
    wooded=bed(14,61,450,(900,3490),.67,.39,.51)
    unlit=bed(14,61,405,(370,1430),.32,.53,.16)
    t=time(14)
    shadow=unlit*(.79+.18*np.cos(TAU*t/14))[:,None]
    for id,title,signal in [
        ('bed-telegraph','Telegraph / Bancroft traffic',street*.64+crowd*.86),
        ('bed-upper-sproul','Upper Sproul plaza walla',open_air*.42+crowd*1.22),
        ('bed-lower-sproul','Lower Sproul sheltered walla',street*.58+crowd*.64),
        ('bed-creek','Strawberry Creek sound design',open_air*.48+creek*1.82),
        ('bed-wind','Open campus wind',open_air),
        ('bed-woods','Wooded path leaves',wooded),
        ('bed-tower','Campanile esplanade',open_air*.76+wooded*.33),
        ('bed-night','Flip Side exterior',shadow),
        ('bed-creek-night','Sather Gate after the flip',shadow*.76+creek*.53),
    ]:
        save(id,title,'Ambience','Outdoors','Stereo loop layered for this campus zone.',signal,
             loop=True,amount=.33,trigger='Exterior zone and day / Flip Side state')
    outdoor_beds={
        'Campanile':('bed-tower','paving','Open tower terrace with a bell audible from the plaza.'),
        'Sather Gate':('bed-creek','paving','Creek water close below the stone crossing.'),
        'Telegraph at Bancroft':('bed-telegraph','paving','Near street wash and distant human voices.'),
        'Sproul Plaza':('bed-upper-sproul','paving','A broad outdoor plaza with soft crowd wash.'),
        'Lower Sproul Plaza':('bed-lower-sproul','paving','Sheltered voices in a lower stone plaza.'),
        'MLK stairs and ramp':('bed-lower-sproul','stone-steps','Hard stair contacts at the MLK switchback.'),
        'Doe Library':('bed-wind','stone-steps','Open approach and short hard entrance steps.'),
        'Memorial Stadium':('bed-wind','paving','Air and distant street noise on the east side.'),
        'Haas Pavilion':('bed-telegraph','paving','Muted urban wash around the venue.'),
        'Faculty Glade':('bed-woods','grass','Leaves and close grass.'),
        'Memorial Glade':('bed-woods','grass','Soft grass beneath wider air near Doe.'),
        'North Gate':('bed-woods','paving','Sheltered wind beside the north footpaths.'),
        'Foothill':('bed-woods','stone-steps','Wooded air and sharper uphill stone contacts.'),
        'Mining Circle':('bed-wind','paving','Open air and paving away from the plaza crowd.'),
    }
    for place in INDEX['landmarks']+['Memorial Glade']:
        fallback=('bed-upper-sproul','paving','Soft plaza reflections at the outside entrance.') if place in (
            'MLK Student Union','Eshleman Hall','Sproul Hall','Zellerbach Hall','Chavez Student Center') else (
            'bed-wind','paving','Outdoor air and stone paving at the building entrance.')
        clip,surface,desc=outdoor_beds.get(place,fallback)
        _,_,gait,model,at,again,signature=SITES[place]
        events=footfalls(surface,walk(place,gait),gain=.38)
        if place=='Campanile':
            events.append(('bell-distant',4.40,.38,.47))
        id='site-'+slug(place)
        mix(id,place+' · Outdoor walk',place,desc+' '+signature,11.5,[(clip,0,11.5,.56)],events,amount=.51)
        place_detail(samples[id],model,place,at,again,.29 if model in ('bus','bike','board') else .25)
        coverage.append(dict(kind='outdoor',scene=place,id=id,source=clip,
                             trigger='Landmark or outdoor acoustic zone',dayNight='day + shared Flip Side exterior'))


def footfalls(surface,times,action='walk',gain=.43):
    maximum=4 if action=='walk' else 3
    return [(f'{surface}-{action}-{1+i%maximum:02}',at,gain,[-.1,.1][i%2]) for i,at in enumerate(times)]


def make_rooms():
    params={
        'union':((41,200),(472,1720),.16,.42,.38,.76),
        'hall':((43,155),(280,1320),.10,.18,.85,.99),
        'library':((31,129),(459,1410),.075,.085,.31,.56),
        'theater':((29,154),(240,1320),.086,.095,1.03,1.02),
        'campus':((39,188),(441,1690),.095,.23,.38,.52),
    }
    walla=samples['bed-upper-sproul']
    for i,building in enumerate(INDEX['buildings']):
        for level in building['levels']:
            number=level['level']
            room=building['name']
            name=level['label']
            spec=params[level['finish']]
            if room=='Campanile':
                spec=((49,360),(440,2050),.29,.33,.37,.81) if number==3 else ((37,136),(350,1580),.17,.19,.44,.92)
            low,high,drift,detail,length,send=spec
            duration=10
            room_tone=bed(duration,*low,high,.34,drift,detail)
            if level['finish']=='union':
                room_tone+=loop_record(walla,duration)*.29
            fingerprint=('Quiet paper edges and reading-room air.' if room=='Doe Library' else
                         'The observation level opens onto wind.' if room=='Campanile' and number==3 else
                         'Low voices and sheltered floor reflections.' if level['finish']=='union' else
                         'Ventilation, distant movement and room reflections.')
            if room=='Campanile' and number==3:
                room_tone+=loop_record(samples['bed-tower'],duration)*.61
            if room=='Zellerbach Hall':
                length,send=1.48,.89
                fingerprint='Broad orchestra-room decay and soft ventilation.'
            if room=='Wheeler Hall':
                length,send=.69,.91
                fingerprint='Hollow mezzanine steps with a distinct short auditorium reflection.'
            if room=='Doe Library':
                tt=time(duration)
                room_tone+=.055*tone(tt,60)[:,None]
            if room=='Campanile' and number in (1,2):
                fingerprint='Narrow tower landing with hard stair contacts.'
            stem=f'{slug(room)}-{number+1:02}'
            _,_,gait,model,signature=ROOMS[room][number]
            room_tone=peak(room_tone,.115 if room=='Doe Library' else .15)
            place_detail(room_tone,model,stem,2.5 if gait=='pause' else .45,6.4,.18 if model not in ('gust','cable') else .21)
            fingerprint+=' '+signature
            bed_id=save(f'room-tone-{stem}',f'{room} · {name} · Room tone','Interior Bed',room,fingerprint,
                        room_tone,loop=True,amount=.23 if room=='Doe Library' else .30,
                        trigger=f'enterInterior(): plan={building["id"]}, level={number}')
            dry=np.zeros(frames(10))
            surface='stone-steps' if room=='Campanile' and number in (1,2) else 'indoor-hard'
            for n, at in enumerate(walk(stem,gait)):
                add(dry,samples[f'{surface}-walk-{1+n%4:02}'],at,.44)
            if room=='Campanile' and number==1:
                add(dry,samples['tower-elevator'],6.16,.44)
            wet=reflection(dry,length,75,send,101+i*5+number)
            stereo=samples[bed_id]*.77+np.column_stack([wet*.88,wet*.94])
            id=save(f'room-{stem}', f'{room} · {name}','Interior Walk',room,fingerprint,
                    stereo,amount=.55,trigger='Audition of room tone and grounded movement',preview_only=True)
            coverage.append(dict(kind='interior',scene=f'{room} / {name}',id=id,source=bed_id,
                                 trigger=f'enterInterior(): plan={building["id"]}, level={number}',dayNight='shared room; door crossfades to current exterior'))


def make_scenes():
    day=[('bed-telegraph',0,8.1,.69),('bed-night',9.45,24,.68)]
    mix('scene-flip','Enter the Flip Side','Telegraph at Bancroft',
        'The street drops away; a recorded bronze strike carries into night.',24,day,
        footfalls('paving',[2.1,2.7,3.3,3.92,4.6])+[
            ('bell-campanile',6.81,.75,.21),('flip-side-entry',7.35,.66,0),
            ('lamp-short',15.8,.27,-.52),('monster-distant',18.6,.28,.53)],
        [(0,'Telegraph at Bancroft','Daylight campus.'),(6.81,'Campanile strike','The bell rings.'),
         (7.35,'Enter the Flip Side','Berkeley turns inside out.'),
         (9.45,'Night exterior','The map remembers every footstep. Move.'),
         (15.8,'Optional lamp texture','Future lighting audition.')])
    mix('scene-sather','Day / Night at Sather Gate','Sather Gate',
        'The same creek crossing in daylight and on the Flip Side.',24,
        [('bed-creek',0,10.81,.76),('bed-creek-night',10.7,24,.74)],
        footfalls('paving',[2.1,2.72,3.35,4.0,14.8,15.43,16.05,16.71])+
        [('bell-distant',5.43,.36,.39),('monster-distant',18.5,.19,-.62)],
        [(0,'Daylight','Strawberry Creek beneath the crossing.'),(10.7,'Flip Side','The creek remains. The crowd is gone.')])
    mix('scene-chest-seal','Chest and Seal','Flip Side',
        'An empty box, the chest that grants a key, then the seal alert.',23,
        [('bed-night',0,23,.69)],
        [('chest-empty',3.5,.79,-.27),('chest-key',8.1,.76,.24),('key-gain',8.59,.74,.15),
         ('seal-chime',15.51,.77,-.03),('monster-route',16.15,.53,.41)]+
        footfalls('paving',[1.3,1.89,6.4,7.0,12.5,13.1,13.71,14.3]),
        [(3.5,'Empty chest','Empty. The thing below is learning your search pattern.'),
         (8.59,'Key acquired','The key is warm. Something heard the chest open.'),
         (15.51,'Seal triggered','SEAL BROKEN. The monster knows your location.')])
    mix('scene-monster','Monster and Respawn','Flip Side',
        'A bell deadline, the creature reading the route, and a return to the anchor.',25,
        [('bed-night',0,16.38,.61),('bed-night',18.08,25,.49)],
        [('bell-cycle-expired',2.3,.61,.28),('monster-route',6.13,.45,-.50),
         ('monster-distant',7.55,.44,.56),('monster-near',13.75,.75,-.25),
         ('monster-caught',16.6,.87,0),('respawn-anchor',18.08,.61,0)]+
        footfalls('paving',[10.4,10.76,11.11,11.46,11.80,12.15,12.51],action='run',gain=.36),
        [(2.3,'20:00 cycle expires','THE HOUR IS OVER. It has your position.'),
         (7.55,'Route learned','It learned your last route. The next trap will be waiting.'),
         (16.6,'Caught','The monster found the route you taught it.'),(18.08,'Respawn','Return to the active anchor.')])
    mix('scene-checkpoint','Campanile Checkpoint','Campanile',
        'A muted failed attempt followed by the successful key and bell.',22,
        [('bed-night',0,22,.41)],
        [('checkpoint-denied',3.25,.65,0),('key-use',8.58,.66,-.11),('bell-campanile',9,.8,.04)],
        [(3.25,'Missing key','The Campanile is quiet. Find the key first.'),
         (9,'Bell and checkpoint','The bell answers. Your position is hidden for another hour.')])
    mix('scene-interior-links','Interior Connections','Campus interiors',
        'Exterior door, interior stairs, the Student Union skybridge, the tower elevator and exit.',22,
        [('bed-lower-sproul',0,3.34,.53),('room-tone-mlk-student-union-01',2.7,14.2,.61),
         ('room-tone-campanile-02',13.36,19.07,.55),('bed-tower',18.33,22,.51)],
        [('door-open',2.62,.67,-.10),('stairs-link',6.2,.65,-.08),('skybridge-link',10.3,.65,.18),
         ('tower-elevator',13.4,.69,0),('door-exit',18.3,.65,.09)],
        [(2.62,'Exterior door','Enter the Student Union.'),(6.2,'Stairs','Move between public levels.'),
         (10.3,'Skybridge','Cross between MLK and Eshleman.'),(13.4,'Elevator','Move through the Campanile landings.'),
         (18.3,'Exit','Return to campus.')])
    place_detail(samples['scene-flip'],'bus','Bancroft avenue',.2,None,.18)
    place_detail(samples['scene-sather'],'birds','Gate daylight',1.0,None,.13)
    place_detail(samples['scene-sather'],'water','Gate after dark',12.2,20.8,.15)
    for row in catalog:
        if row['category'] in ('Gameplay','Transition','Creature','Lighting') and row['trigger']:
            coverage.append(dict(kind='event',scene=row['title'],id=row['id'],source=row['id'],
                                 trigger=row['trigger'],dayNight='review only' if row['previewOnly'] else 'contextual'))


def render():
    (WEB/'clips').mkdir(parents=True,exist_ok=True)
    WAV.mkdir(exist_ok=True)
    def encode(row):
        id=row['id']
        wav=WAV/(id+'.wav')
        write_pcm(wav,samples[id],24)
        if row['loop']:
            ext='flac'
            options=['-c:a','flac','-sample_fmt','s16']
        else:
            ext='m4a'
            options=['-c:a','aac','-b:a','192k' if row['channels']==2 else '112k','-movflags','+faststart']
        row['file']=f'clips/{id}.{ext}'
        row['masterFilename']=wav.name
        subprocess.run([FFMPEG,'-v','error','-y','-i',wav,*options,WEB/row['file']],check=True)
    with ThreadPoolExecutor(max_workers=5) as executor:
        list(executor.map(encode,catalog))
    document=dict(baseline=INDEX['commit'],branch=INDEX['branch'],catalog=catalog,coverage=coverage)
    (WEB/'catalog.js').write_text('window.flipSideReview = '+json.dumps(document,ensure_ascii=False,indent=2)+';\n')
    for folder in [WEB,WAV]:
        (folder/'cue-sheet.json').write_text(json.dumps(document,ensure_ascii=False,indent=2)+'\n')
        with (folder/'cue-sheet.csv').open('w',newline='') as file:
            writer=csv.DictWriter(file,lineterminator='\n',fieldnames=['kind','scene','id','source','trigger','dayNight','music','foley'])
            writer.writeheader()
            writer.writerows(coverage)
    print(f'Rendered {len(catalog)} clips; {sum(x["kind"]=="outdoor" for x in coverage)} outdoor, {sum(x["kind"]=="interior" for x in coverage)} interior coverage rows.')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ffmpeg',required=True)
    parser.add_argument('--apple-space',required=True)
    parser.add_argument('--previous-bell',type=Path,default=ROOT.parent/'archive/after-the-bell/masters/tower-bell.wav')
    parser.add_argument('--score-sampler',required=True)
    parser.add_argument('--previous-masters',type=Path,default=SOURCE/'v2-score')
    args=parser.parse_args()
    FFMPEG,APPLE=args.ffmpeg,args.apple_space
    make_bells(args.previous_bell)
    make_effects()
    make_outdoors()
    make_rooms()
    make_scenes()
    reference=args.previous_masters
    with (nullcontext(reference) if reference.is_dir() else ZipFile(reference)) as previous:
        def read_stereo(path):
            return f32(['-i',path],2)
        score_review(samples,catalog,coverage,save,args.score_sampler,read_stereo,
                     lambda id,audio: match_reference(id,audio,previous,FFMPEG,read_stereo))
    render()
