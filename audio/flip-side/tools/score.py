"""Original eight-bar performances for the campus score, in concert MIDI pitch."""
from dataclasses import dataclass
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from audio_dsp import RATE, TAU, smooth
from arrangement import LINES, performance


@dataclass(frozen=True)
class Cue:
    title: str
    place: str
    bpm: int
    beats: int
    meter: str
    # General MIDI program, stereo placement, relative gain.
    parts: tuple
    # Phrases use the third and seventh of the harmony as well as its root.
    harmony: tuple


CUES = {
    'sproul': Cue('Postcards from Sproul', 'Sproul Plaza', 100, 4, '4/4',
        ((24,-.28,1.0),(32,.04,.94),(71,.31,1.0)),
        ((50,57,64,66),(47,54,57,62),(43,55,59,66),(45,55,61,64),
         (50,57,61,66),(42,52,57,61),(43,54,59,62),(45,55,59,64))),
    'creek': Cue('Water Under Iron', 'Sather Gate', 68, 3, '3/4',
        ((46,-.27,.90),(73,.32,1.0),(48,-.03,.85)),
        ((50,57,64,69),(52,59,62,67),(47,54,62,66),(45,52,59,64),
         (43,55,62,69),(50,57,64,66),(52,59,62,69),(45,57,62,64))),
    'stacks': Cue('Marginalia', 'Doe Library', 58, 3, '3/4',
        ((0,-.18,.96),(41,.28,1.0)),
        ((50,57,64,65),(48,55,60,64),(46,53,60,65),(45,52,59,62),
         (50,57,60,65),(53,60,64,69),(46,53,60,64),(45,52,58,64))),
    'union': Cue('Coffee Between Classes', 'Student Union', 111, 4, '4/4',
        ((4,-.26,.98),(33,0,.96),(11,.34,.89)),
        ((48,55,62,64),(53,57,64,67),(50,57,60,65),(43,53,59,64),
         (48,55,59,64),(45,55,60,64),(50,57,62,65),(43,53,57,62))),
    'stage': Cue('Before the House Opens', 'Zellerbach / Wheeler', 72, 3, '3/4',
        ((42,-.18,1.0),(48,.28,.97),(45,-.45,.93)),
        ((48,55,62,63),(46,53,60,65),(44,55,60,63),(43,53,59,62),
         (48,55,63,67),(51,58,62,67),(44,51,60,65),(43,55,59,62))),
    'grove': Cue('Up the Redwood Path', 'Glades / Foothill', 76, 5, '5/4',
        ((12,-.32,.93),(71,.31,1.06),(45,0,.80)),
        ((50,57,62,69),(53,60,64,67),(48,55,62,67),(43,55,62,69),
         (50,57,65,69),(46,53,60,65),(48,55,62,67),(45,52,62,64))),
    'field': Cue('Concrete Bleachers', 'Stadium / Haas Pavilion', 104, 4, '4/4',
        ((45,-.14,.57),(59,.34,1.12),(47,-.28,.82)),
        ((46,53,58,65),(46,53,60,65),(51,58,63,67),(48,55,60,67),
         (46,53,62,65),(43,50,58,62),(51,58,63,67),(53,60,63,65))),
    'night': Cue('Wrong Side of the Hour', 'Flip Side exterior', 63, 5, '5/4',
        ((43,-.08,.96),(89,.34,1.02),(10,-.37,.75)),
        ((38,45,51,57),(38,46,52,58),(37,44,50,56),(41,48,54,60),
         (38,45,52,57),(34,41,47,53),(37,44,51,56),(38,45,51,57))),
    'hunt': Cue('One Step Behind', 'Monster pursuit', 138, 7, '7/8',
        ((45,-.22,.91),(47,.13,.94),(42,.34,1.0)),
        ((38,45,50,51),(38,45,51,53),(37,44,49,50),(41,48,53,54),
         (38,45,50,53),(34,41,46,47),(37,44,49,51),(38,45,50,51))),
    'tower': Cue('An Hour Borrowed', 'Campanile', 61, 4, '4/4',
        ((0,-.24,.95),(8,.33,.92),(48,.05,1.0)),
        ((50,57,62,66),(47,54,62,66),(43,55,62,67),(45,52,61,64),
         (50,57,64,69),(42,54,61,66),(43,55,59,66),(45,57,62,64))),
}


def instrument_loop(score, part, sampler, read_stereo, folder):
    # Rendering isolated players lets us balance a reed's sustain against a pluck's decay.
    events = [dict(note,part=0) for note in score['notes'] if note['part']==part]
    instrument = dict(score['parts'][part],pan=score['parts'][part]['pan']*.68,gain=1.0)
    source, out = folder/'performance.json', folder/'player.caf'
    source.write_text(json.dumps(dict(frames=score['frames'],parts=[instrument],notes=events)))
    subprocess.run([sampler,source,out],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
    rendered = read_stereo(out)
    n = score['frames']
    loop = rendered[n:2*n].copy()
    join = 9600
    weight = smooth(np.arange(join)/join)[:,None]
    loop[:join] = rendered[2*n:2*n+join]*(1-weight) + loop[:join]*weight
    return loop


def balance_player(track, part, line, cue):
    owners = line.owners
    # Evaluate the body of notes during the bars in which this player carries the tune.
    # A supporting part is judged against a quieter target. Both gains are fixed for the take.
    window = RATE//10
    blocks = track[:len(track)//window*window].reshape(-1,window,2)
    # A modest high-pass component approximates the stronger audibility of reed and metal attacks.
    bright = np.diff(blocks[:,::4,:],axis=1)
    energy = np.sqrt(np.mean(blocks**2,axis=(1,2)) + 1.3*np.mean(bright**2,axis=(1,2)))
    phase = (np.arange(len(blocks))+.5)*window/len(track)*8
    leads = np.asarray(owners)[phase.astype(int)]==part
    reference = np.quantile(energy[leads] if leads.any() else energy,.69)
    target = .084 if leads.any() else .043
    track *= target/max(reference,.0025)
    if leads.any() and not leads.all():
        # Approach a handoff before the bar, then give the answer room after it enters.
        phase_samples = np.arange(len(track))*8/len(track)
        tags = (np.asarray(owners)==part).astype(float)
        at = np.arange(-1,9)
        steps = np.take(tags,at,mode='wrap')
        entrances = np.array([bar[0][0]/cue.beats for bar in line.bars])
        handoffs = at + np.take(entrances,at,mode='wrap')
        points = np.column_stack((handoffs-.10,handoffs+.08)).ravel()
        values = np.column_stack((np.roll(steps,1),steps)).ravel()
        front = np.interp(phase_samples,points,values)
        track *= (.72+.28*front)[:,None]
    return track*cue.parts[part][2]


def render_music(key, sampler, read_stereo):
    score = performance(key,CUES[key])
    loop = np.zeros((score['frames'],2))
    with tempfile.TemporaryDirectory() as tmp:
        for part in range(len(score['parts'])):
            track = instrument_loop(score,part,sampler,read_stereo,Path(tmp))
            loop += balance_player(track,part,LINES[key],CUES[key])
    n = len(loop)
    # The return taps wrap around the phrase and decay independently in the two channels.
    wet = loop.copy()
    space = {'stacks':.57,'night':1.42,'creek':1.15,'tower':1.5,'stage':1.35,'hunt':.41}.get(key,.72)
    for t,gain in ((.023,.12),(.038,-.07),(.057,.085),(.083,.052),(.137,-.032),(.207,.023),(.319,.014)):
        wet += np.roll(loop[:,::-1],round(RATE*t*space),axis=0)*gain*space
    if key == 'night':
        # A backwards high-register resonance swells in the gaps between the bowed notes.
        period = n/8/RATE
        t = np.arange(n)/RATE
        beat = t/period % 1
        swell = (np.sin(np.pi*np.clip((beat-.41)/.43,0,1))**2)*.006
        for side,offset in enumerate((0,.35)):
            wet[:,side] += swell*(np.sin(TAU*t*(round(293.66*n/RATE)*RATE/n)+offset)
                                  +.38*np.sin(TAU*t*(round(311.13*n/RATE)*RATE/n)-offset))
    # A consistent solo reference also makes mix automation portable across instruments.
    rms = np.sqrt(np.mean(wet**2))
    return wet * min(.115/max(rms,1e-7), .76/max(abs(wet).max(),1e-7))
