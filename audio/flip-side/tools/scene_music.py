"""Arrange score against each walk and event cut. Times are local to the audition."""
import numpy as np
from audio_dsp import RATE, add, fades, smooth
from locations import ROOMS, SITES
from score import CUES, render_music
from arrangement import LINES

# start, end, solo, starting bar, level, fade in, fade out
TIMELINES = {
    'scene-flip': [(0,6.73,'sproul',0,.92,.30,.66),(10.04,24,'night',2,.79,1.80,1.04)],
    'scene-sather': [(0,10.0,'creek',0,.96,.31,1.66),(11.48,24,'night',4,.66,2.08,1.15)],
    'scene-chest-seal': [(0,15.28,'night',1,.64,.62,.63),(16.42,23,'hunt',0,.77,.86,.97)],
    'scene-monster': [(0,5.96,'night',2,.67,.67,.85),(6.25,16.23,'hunt',0,.95,1.50,.38),
                      (18.85,25,'tower',4,.77,1.08,1.02)],
    'scene-checkpoint': [(0,8.49,'night',6,.50,.70,1.05),(12.64,22,'tower',0,.90,2.32,1.1)],
    'scene-interior-links': [(0,3.43,'sproul',0,.75,.39,.57),(2.98,12.93,'union',2,.75,.79,1.01),
                             (13.72,22,'tower',3,.71,1.25,.92)],
}
# Clear the musical foreground for short, direction-bearing gameplay information.
DUCKS = {
    'scene-flip': [(15.66,16.42,.23),(18.51,20.20,.38)],
    'scene-sather': [(5.32,6.35,.61),(18.37,20.25,.44)],
    'scene-chest-seal': [(3.36,4.38,.31),(7.98,9.44,.18),(16.43,17.34,.40)],
    'scene-monster': [(2.15,3.63,.34),(7.4,8.95,.42),(13.55,15.45,.22)],
    'scene-checkpoint': [(3.12,3.85,.23)],
    'scene-interior-links': [(2.48,3.36,.31),(6.06,7.06,.32),(10.16,11.14,.35),(13.32,14.56,.3),(18.14,19.1,.33)],
}
REEL = [
    ('site-sproul-plaza',0,7.3,'Sproul Plaza','A coasting bike crosses the guitar and upright bass.'),
    ('room-doe-library-02',.25,8.1,'Doe Library','A page turns between two soft piano phrases.'),
    ('room-zellerbach-hall-01',0,7.5,'Zellerbach Hall','A stage line and a cello answer across the lobby.'),
    ('scene-sather',.1,7.2,'Sather Gate','Harp and flute float over the creek.'),
    ('scene-monster',9.7,7.25,'Monster pursuit','Seven short pulses tighten into the catch.'),
    ('scene-checkpoint',8.85,9.8,'Campanile','The key turns. Bronze rings alone before the music returns.'),
]


def music_bus(segments, samples, length, ducks):
    music = np.zeros((length,2), dtype=np.float32)
    for start,end,key,bar,level,attack,release in segments:
        solo = samples['bgm-'+key]
        start_frame, end_frame = round(start*RATE), min(length,round(end*RATE))
        offset = round(len(solo)*bar/8)
        duration = end_frame-start_frame
        piece = solo[(offset+np.arange(duration))%len(solo)]
        music[start_frame:end_frame] += fades(piece,attack,release)*level
    for start,end,amount in ducks:
        lo, hi = round((start-.12)*RATE), min(length,round((end+.35)*RATE))
        t = np.arange(lo,hi)/RATE
        envelope = smooth((t-start+.12)/.12)*smooth((end+.35-t)/.35)
        music[lo:hi] *= (1-(1-amount)*envelope)[:,None]
    return music


def attach_pair(row, dry, scored, score_ids, samples, catalog):
    # Apply exactly the same fader to the common Foley in both files.
    gain = min(1., .86 / max(abs(dry).max(),abs(scored).max(),1e-7))
    base = row['id']
    partner = base+'-foley'
    row.update(foleyId=partner,fullMixId=base,scoreIds=score_ids)
    samples[base] = (scored*gain).astype(np.float32)
    samples[partner] = (dry*gain).astype(np.float32)
    catalog.append(dict(row,id=partner,title=row['title']+' · Foley only',category='Foley comparison',
                        description='Location sound and gameplay cues with the music muted.'))


def score_review(samples, catalog, coverage, save, sampler, read_stereo, compare):
    for key,cue in CUES.items():
        audio = render_music(key,sampler,read_stereo)
        id = 'bgm-'+key
        audio,previous,target=compare(id,audio)
        phrase=LINES[key]
        old_id=id+'-previous'
        bar_seconds=len(audio)/RATE/8
        handoff=next(i for i,owner in enumerate(phrase.owners) if owner!=phrase.owners[0])
        cues=[(0,'Opening',phrase.note),
              (round((handoff-.33)*bar_seconds,2),'First handoff',phrase.listen),
              (round(7.35*bar_seconds,2),'Loop turnaround','Let the final bar lead back into the opening.')]
        for sound_id,buffer,category,desc in [
            (id,audio,'Original score',phrase.note),
            (old_id,previous,'Previous arrangement','Earlier arrangement, matched to the revised take for comparison.'),
        ]:
            save(sound_id,cue.title,category,cue.place,desc,buffer,loop=True,native_gain=1.,
                 trigger='Music audition for '+cue.place,cues=cues if sound_id==id else (),
                 preview_only=sound_id==old_id)
            catalog[-1].update(bpm=cue.bpm,meter=cue.meter,bars=8,beatUnit='quarter note',revisedId=id,
                               previousId=old_id,comparisonLUFS=target)
            if sound_id==old_id:
                catalog[-1]['cues']=[dict(at=t,label=label,caption='Previous arrangement at the same bar.') for t,label,_ in cues]
        coverage.append(dict(kind='music',scene=cue.place,id=id,source=id,trigger=phrase.note,
                             dayNight='adaptive score'))
    for row in list(catalog):
        id = row['id']
        if not (id.startswith(('site-','scene-')) or row['category']=='Interior Walk'):
            continue
        dry = samples[id]
        if id in TIMELINES:
            segments=TIMELINES[id]
        else:
            if id.startswith('site-'):
                key,bar,*_ = SITES[row['scene']]
            else:
                key,bar,*_ = ROOMS[row['scene']][int(id.rsplit('-',1)[1])-1]
            level = {'stacks':.79,'night':.64,'stage':.90,'creek':.92,'union':.86}.get(key,.88)
            segments = [(0,len(dry)/RATE,key,bar,level,.33,.80)]
        music = music_bus(segments,samples,len(dry),DUCKS.get(id,[]))
        ids = list(dict.fromkeys('bgm-'+seg[2] for seg in segments))
        attach_pair(row,dry,dry+music,ids,samples,catalog)
        row['musicTimeline'] = [dict(start=a,end=b,id='bgm-'+key,bar=bar+1) for a,b,key,bar,*_ in segments]
    # A short listening route is cut from the actual scenes, using identical edits in both versions.
    length = round((sum(s[2] for s in REEL)-.28*(len(REEL)-1))*RATE)
    dry,full = (np.zeros((length,2),np.float32) for _ in range(2))
    at=0.
    marks=[]
    score_ids=[]
    lookup={r['id']:r for r in catalog}
    for id,offset,duration,label,caption in REEL:
        marks.append((round(at,2),label,caption))
        score_ids.extend(lookup[id]['scoreIds'])
        clip=slice(round(offset*RATE),round((offset+duration)*RATE))
        for destination,source in [(dry,samples[id+'-foley']),(full,samples[id])]:
            add(destination,fades(source[clip],.28,.28),at)
        at+=duration-.28
    id=save('scene-campus-reel','Campus in Six Cuts','Scene Mix','Campus listening tour',
            'From a bicycle on Sproul to the Campanile after a chase. Jump between six scenes below.',
            full,native_gain=1.,cues=marks,preview_only=True)
    attach_pair(catalog[-1],dry,full,list(dict.fromkeys(score_ids)),samples,catalog)
    for row in coverage:
        item = lookup[row['id']]
        if 'scoreIds' in item:
            row.update(music=' | '.join(item['scoreIds']),foley=item['foleyId'])
