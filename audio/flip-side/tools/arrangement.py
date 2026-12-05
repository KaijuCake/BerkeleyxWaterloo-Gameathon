"""Eight-bar ensemble arrangements. A melody can change hands without starting a new line."""
from collections import defaultdict
from dataclasses import dataclass

import numpy as np

from audio_dsp import RATE


@dataclass(frozen=True)
class Line:
    # Each bar has one melody player. Offsets are expressed in the cue's meter.
    owners: tuple
    bars: tuple
    note: str
    listen: str


LINES = {
    'sproul': Line((0,2,2,0,0,2,2,0), (
        ((.5,66),(1.5,69),(2.5,71),(3.5,69)), ((.5,66),(1.5,64),(2.5,62)),
        ((.5,67),(1.5,69),(2.5,71),(3.5,69)), ((.5,64),(2,61),(3.5,64)),
        ((.5,66),(1.5,69),(2.5,73),(3.5,71)), ((.5,69),(1.5,66),(2.5,64)),
        ((.5,67),(1.5,66),(2.5,64)), ((.5,61),(2,62),(3.5,64))),
        'Guitar opens a rising phrase. Clarinet takes the falling answer over the same offbeat, with upright bass below.',
        'Hear the clarinet finish the shape the guitar starts.'),
    'creek': Line((1,1,0,0,1,1,0,0), (
        ((.5,69),(1.5,71),(2.5,74)), ((.5,76),(1.75,74)),
        ((.25,71),(1.25,69),(2.25,66)), ((.5,64),(2,67)),
        ((.5,69),(1.5,71),(2.5,74)), ((.5,78),(1.75,76)),
        ((.25,74),(1.25,71),(2.25,67)), ((.5,64),(2.25,67))),
        'Flute and harp share one arch in three. Bowed thirds move underneath the handoff.',
        'Follow the flute up and the harp down, particularly at bars two and three.'),
    'stacks': Line((0,0,1,1,0,0,1,0), (
        ((.25,65),(1.5,64),(2.5,62)), ((.75,60),(2.25,62)),
        ((.25,65),(1.5,64),(2.5,62)), ((.75,59),(2,61)),
        ((.25,65),(1.5,67),(2.5,69)), ((.75,67),(2.25,64)),
        ((.25,65),(1.5,64),(2.5,62)), ((.75,61),(2.25,64))),
        'Soft piano and viola pass a three-note sigh between them. The piano leaves space above its left hand when the bow enters.',
        'The viola borrows the piano’s falling three notes.'),
    'union': Line((0,0,2,0,0,0,2,0), (
        ((.5,64),(1.25,67),(2.5,69),(3.25,67)), ((.5,65),(2,64),(3.5,62)),
        ((.5,65),(1.25,69),(2.5,67)), ((.5,64),(2,62),(3.5,59)),
        ((.5,64),(1.25,67),(2.5,71),(3.25,69)), ((.5,67),(2,64),(3.5,62)),
        ((.5,65),(1.25,69),(2.5,67)), ((.5,62),(2,59),(3.5,62))),
        'Electric piano and bass lean into a shared syncopation. Vibes finish the short answer while the keys thin to two notes.',
        'The bass anticipates the same accents as the keys. The vibes take just the answer.'),
    'stage': Line((0,0,0,1,0,0,0,1), (
        ((.25,55),(1.5,60),(2.5,62)), ((.5,65),(2,63)),
        ((.25,60),(1.5,58),(2.5,56)), ((.5,55),(2,59)),
        ((.25,60),(1.5,63),(2.5,67)), ((.5,70),(2,67)),
        ((.25,65),(1.5,63),(2.5,60)), ((.5,59),(2,55))),
        'The cello carries a long bowed sentence. Upper strings take its cadence while a quiet pizzicato marks the change of harmony.',
        'Hear the upper strings take the cello’s cadence at the fourth bar.'),
    'grove': Line((0,1,1,0,0,1,1,0), (
        ((.5,69),(1.5,71),(3,74)), ((.5,76),(2,74),(3.5,72)),
        ((.5,67),(1.5,69),(3,72)), ((.5,71),(2,69),(3.5,67)),
        ((.5,69),(1.5,72),(3,74)), ((.5,77),(2,74),(3.5,72)),
        ((.5,67),(1.5,69),(3,72)), ((.5,71),(2,69),(3.5,67))),
        'The marimba taps a three-plus-two figure. Clarinet carries it across the long beat, over sparse plucked bass.',
        'Count three, then two, under both the wooden attacks and the longer reed notes.'),
    'field': Line((1,1,0,1,1,1,0,1), (
        ((.25,65),(1.5,62),(2.5,58)), ((.5,60),(2,62),(3.5,65)),
        ((.25,67),(1.5,63),(2.5,58)), ((.5,60),(2,62),(3.5,63)),
        ((.25,65),(1.5,62),(2.5,58)), ((.5,62),(2,65),(3.5,67)),
        ((.25,67),(1.5,63),(2.5,58)), ((.5,60),(2,63),(3.5,65))),
        'Muted trumpet calls across the bleachers. Plucked strings take its descending figure while timpani settle on the harmonic roots.',
        'The strings borrow the descending brass call in bars three and seven.'),
    'night': Line((0,0,1,0,0,1,1,0), (
        ((.5,50),(2.5,51),(4,50)), ((.75,50),(2.5,52),(4,51)),
        ((.5,49),(2.5,50),(4,49)), ((.75,53),(2.5,54),(4,53)),
        ((.5,50),(2.5,52),(4,50)), ((.75,46),(2.5,47),(4,46)),
        ((.5,49),(2.5,51),(4,50)), ((.75,50),(2.5,51),(4,50))),
        'Bowed bass circles a semitone. The soft pad inherits that turn while the bass holds the floor and a metal overtone fades behind it.',
        'Follow the semitone turn in the written line as it passes from bass to pad.'),
    'hunt': Line((0,0,2,2,0,0,2,0), (
        ((0,50),(3,53),(5,51)), ((0,50),(3,53),(5,55)),
        ((0,49),(3,52),(5,50)), ((0,53),(3,56),(5,54)),
        ((0,50),(3,53),(5,57)), ((0,53),(3,50),(5,46)),
        ((0,49),(3,52),(5,51)), ((0,50),(3,51),(5,49))),
        'Low strings and timpani share the seven-eighths accents. The cello stretches the same three notes over the quieter plucks.',
        'Keep counting three, two, two when the cello takes over.'),
    'tower': Line((0,0,1,2,0,0,1,0), (
        ((.5,66),(2,69),(3.5,74)), ((.75,73),(2.5,71)),
        ((.5,67),(2,71),(3.5,74)), ((.75,73),(2.5,69)),
        ((.5,66),(2,69),(3.5,76)), ((.75,73),(2.5,69)),
        ((.5,67),(2,71),(3.5,74)), ((.75,73),(2.5,69),(3.5,64))),
        'Piano offers three notes to celesta and strings. The celesta enters in the piano’s register and leaves its last note for the bow.',
        'Listen for one line changing color from piano to celesta to strings.'),
}


def performance(key, cue):
    line = LINES[key]
    meter = cue.beats
    beat = 60 / cue.bpm / (2 if cue.meter == '7/8' else 1)
    cycle = 8 * meter
    notes = []
    # A shared clock settles at the two cadences. Bar lengths still add up to an exact loop.
    def clock(b):
        return beat*(b + .042*np.sin(2*np.pi*b/(4*meter)) - .024*np.sin(2*np.pi*b/(2*meter)))
    def phrase_shape(b):
        return np.interp(b % cycle, np.arange(9)*meter, [0,2,4,1,-2,3,5,1,0])
    def put(part, pitch, start, stop, velocity):
        start_s = clock(start)
        notes.append(dict(part=part,pitch=int(pitch),at=start_s,length=clock(stop)-start_s,
                          velocity=round(velocity+phrase_shape(start))))

    melody=[(bar*meter+off,pitch,line.owners[bar],bar) for bar,events in enumerate(line.bars) for off,pitch in events]
    for i,(at,pitch,owner,bar) in enumerate(melody):
        nxt,_,next_owner,next_bar = melody[(i+1)%len(melody)]
        if i==len(melody)-1: nxt+=cycle
        # Handovers share the beat, with a slight overlap for the decay of the first instrument.
        release = .035 if owner!=next_owner else -.018
        if next_bar!=bar and bar in (3,7):
            release = -.10 if key in ('night','hunt','stage') else -.25
        if owner==next_owner and next_bar!=bar and bar in (1,5) and key in ('creek','field','grove'):
            release = -.17
        velocities={'night':58,'stacks':61,'tower':60,'hunt':73,'field':69}
        strong = 3 if i==0 or melody[i-1][3]!=bar else -1
        put(owner,pitch,at,nxt+release,velocities.get(key,67)+strong)

    for bar,(root,fifth,color,top) in enumerate(cue.harmony):
        base = meter*bar
        owner = line.owners[bar]
        next_root = cue.harmony[(bar+1)%8][0]
        def support(part,pitch,at,dur,vel):
            put(part,pitch,base+at,base+at+dur,vel)
        def shell(part,pitches,at,dur,vel):
            for j,p in enumerate(pitches):
                support(part,p,at+.018*j,dur,vel-j)

        if key=='sproul':
            support(1,root-12,0,1.68,65)
            support(1,fifth-12,2.5,.81,57)
            if bar in (1,3,5,7): support(1,next_root-12+(2 if next_root<root else -2),3.56,.40,51)
            if owner==2:
                shell(0,(fifth,color),.5,.91,51)
                shell(0,(fifth,top),2.5,.77,49)
            else: support(0,root,0,1.46,55)
        elif key=='creek':
            support(2,fifth-12,.12,2.98,41)
            support(0,root,0,1.8,53)
            if owner==1:
                support(0,fifth,.52,1.55,48)
                support(0,color,1.52,1.54,45)
        elif key=='stacks':
            support(0,root,.035,2.68,49)
            if owner==1: shell(0,(fifth,color),1.48,1.45,43)
            elif bar in (1,5): support(1,fifth,.70,2.33,44)
        elif key=='union':
            for pos,p,d,v in [(0,root-12,1.02,66),(1.25,fifth-12,.50,56),(2.5,root-12,.86,60)]:
                support(1,p,pos,d,v)
            if bar%2: support(1,next_root-13,3.52,.42,53)
            if owner==2:
                shell(0,(fifth,color),.5,.61,51)
                shell(0,(fifth,color),2.5,.71,47)
            elif bar in (1,5): support(2,fifth,2.5,1.36,43)
        elif key=='stage':
            if owner==0: shell(1,(fifth,color),.19,2.90,44)
            else: support(0,root,.11,2.97,51)
            if bar in (0,2,4,6): support(2,root-12,.22,1.16,53)
            if bar in (3,7): support(2,fifth-12,2.50,.44,49)
        elif key=='grove':
            support(2,root-12,0,2.5,60)
            support(2,fifth-12,3,1.57,54)
            if owner==1:
                support(0,fifth,.51,1.38,46)
                support(0,color,3.01,1.38,49)
        elif key=='field':
            support(2,root-12,0,1.38,53)
            if owner==1:
                support(0,root,0,1.09,62)
                support(0,fifth,2.50,.83,55)
            if bar in (1,3,5,7): support(0,next_root-1,3.53,.42,50)
        elif key=='night':
            if owner==0: support(1,fifth,.31,4.84,43)
            else: support(0,root,.08,4.99,50)
            if bar in (1,4,7): support(2,top,4.02,1.36,39)
        elif key=='hunt':
            support(1,root-12,0,1.71,65)
            support(1,fifth-12,5,1.2,55)
            if owner==2:
                for off,p,v in [(0,root,60),(3,fifth,56),(5,root,57)]:
                    support(0,p,off,.78,v)
            elif bar in (1,4,7): support(2,fifth,.18,5.67,45)
        elif key=='tower':
            support(0,root,0,2.81,49)
            support(0,fifth,1.04,2.86,44)
            if owner!=2 and bar in (0,1,4,5,7): support(2,color,.38,3.74,41)

    # MIDI note-off is keyed by part and pitch. A held accompaniment may meet the
    # next melody note on that same key, including over the end of the loop.
    duration = cycle*beat
    keys = defaultdict(list)
    for note in notes: keys[note['part'],note['pitch']].append(note)
    for voice in keys.values():
        voice.sort(key=lambda note:note['at'])
        for i,note in enumerate(voice):
            following = voice[(i+1)%len(voice)]['at'] + (duration if i==len(voice)-1 else 0)
            note['length']=min(note['length'],following-note['at']-.004)
            if note['length']<=0: raise ValueError(f'Colliding voices in {key}: {note}')
    return dict(frames=round(duration*RATE),parts=[dict(program=p,pan=s,gain=g) for p,s,g in cue.parts],notes=notes)
