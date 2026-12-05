"""Spatial Foley and blocking for each location in the review."""
import zlib
import numpy as np
from audio_dsp import RATE, TAU, add, envelope, fades, modal, noise, peak, smooth, time, tone

# Score, first musical bar, walking pace, source, first entrance, second entrance, listening note.
SITES = {
    'Campanile': ('tower',2,'pause','clock',1.6,7.7,'An escapement ticks above the terrace before the tower answers.'),
    'Sather Gate': ('creek',0,'stroll','water',.8,7.3,'Two small water impacts answer the creek under the ironwork.'),
    'Doe Library': ('stacks',4,'pause','paper',2.5,7.1,'A folded page flaps near the steps and settles.'),
    'Sproul Plaza': ('sproul',0,'cross','bike',.35,7.9,'A coasting bicycle crosses the open plaza from left to right.'),
    'Telegraph at Bancroft': ('sproul',3,'stop','bus',.22,8.0,'A passing engine approaches from the street, drops in pitch and recedes.'),
    'MLK Student Union': ('union',1,'cross','cups',1.5,7.5,'A cluster of ceramic taps carries from the building entrance.'),
    'MLK stairs and ramp': ('union',5,'climb','rail',.9,6.8,'A hand touches the rail between uneven flights.'),
    'Lower Sproul Plaza': ('union',2,'stroll','board',.4,7.2,'A skateboard rolls over joints in the sheltered plaza.'),
    'Sproul Hall': ('stacks',1,'stop','door',1.5,7.8,'A weighted latch returns inside the entrance.'),
    'Eshleman Hall': ('union',6,'pause','pencils',.5,7.3,'Clipped taps from a nearby table carry through the doorway.'),
    'Zellerbach Hall': ('stage',2,'pause','rig',1.8,8.1,'A muffled pulley turns inside the hall.'),
    'Wheeler Hall': ('stage',0,'climb','seat',1.2,7.6,'A wooden seat folds somewhere beyond the steps.'),
    'Memorial Stadium': ('field',0,'cross','ball',.85,7.5,'Three hollow bounces spread across the concrete approach.'),
    'Haas Pavilion': ('field',4,'stop','shoe',1.2,7.2,'A sharp rubber pivot carries from the venue.'),
    'Dwinelle Hall': ('stacks',6,'cross','door',1.1,6.9,'A closer hinge closes before the walk continues.'),
    'Chavez Student Center': ('union',3,'stroll','paper',.9,7.4,'Sheets shuffle by the learning center entrance.'),
    'Mining Circle': ('creek',5,'pause','water',1.4,7.8,'Individual water drops sound across the open paving.'),
    'Foothill': ('grove',2,'climb','leaves',.45,7.5,'Dry foliage shifts from the low side of the uphill path.'),
    'Faculty Glade': ('grove',4,'stroll','birds',.8,7.0,'A two-note bird call carries through the trees.'),
    'North Gate': ('grove',6,'stop','bike',1.4,8.3,'A freewheel fades around the corner of the north path.'),
    'Memorial Glade': ('grove',0,'pause','leaves',1.75,7.4,'A broad sweep of leaves settles into the open lawn.'),
}

ROOMS = {
    'MLK Student Union': [('union',0,'cross','cups','Ceramics at the Lower Sproul counter.'),
                          ('sproul',4,'stop','board','A pair of wheels crosses the upper lobby.'),
                          ('stage',5,'stroll','shoe','A shoe slides and catches on the ballroom floor.')],
    'Eshleman Hall': [('union',2,'cross','door','Two lobby doors return at different distances.'),
                      ('stacks',3,'stop','copier','A feed roller draws a sheet into the copier.'),
                      ('union',6,'pause','pencils','A pencil and tabletop make an irregular four-tap figure.')],
    'Doe Library': [('stacks',0,'stop','paper','An unfolded sheet rasps by the north entrance.'),
                    ('stacks',5,'pause','page','A single page lifts, turns and brushes the desk in Reference Hall.')],
    'Wheeler Hall': [('stage',4,'pause','seat','A wooden auditorium seat unfolds below the mezzanine.')],
    'Dwinelle Hall': [('stacks',2,'cross','door','A distant weighted door closes across the north lobby.'),
                      ('grove',1,'stop','chalk','Chalk strokes from a room along the classroom wing.')],
    'Sproul Hall': [('stacks',6,'pause','stamp','A desk stamp lands against a stack of forms.')],
    'Zellerbach Hall': [('stage',0,'stroll','rig','A stage line slides through a pulley beyond the lobby.')],
    'Chavez Student Center': [('union',4,'stop','pencils','A pencil moves between a pad and the shared table.')],
    'Campanile': [('tower',0,'pause','clock','Paired mechanical ticks rise through the visitor lobby.'),
                  ('night',2,'stop','cable','The elevator motor winds down behind the landing.'),
                  ('tower',6,'climb','rail','A brushed metal rail resonates up the narrow stairwell.'),
                  ('creek',3,'stroll','gust','A crosswind passes the open observation level.')],
}
GAITS = {
    'cross': [1.05,1.56,2.07,2.58,3.08,3.57,5.55,6.12,6.69],
    'stop': [.72,1.32,1.96,2.69,5.83,6.50,7.16],
    'pause': [.88,1.58,2.35,5.9,6.66],
    'stroll': [1.22,1.9,2.57,3.25,4.01,6.32,7.08],
    'climb': [.69,1.12,1.58,2.08,3.46,4.04,4.65,6.11,6.8],
}


def seed(key):
    return zlib.crc32(key.encode())


def walk(key, gait):
    random = np.random.default_rng(seed(key))
    return [at*random.uniform(.987,1.013)+random.uniform(0,.12) for at in GAITS[gait]]


def transient(model, variation):
    rand = np.random.default_rng(variation)
    t = time(3.1)
    a = np.zeros_like(t)
    def tap(at, freq, amp, decay, grit=.12):
        u = np.maximum(t-at,0)
        strike = (tone(u,freq)+.33*tone(u,freq*1.64)+.18*tone(u,freq*3.07))*envelope(u,.0018,decay)
        return amp*(strike+grit*noise(t,800,5900)*envelope(u,.0015,min(.04,decay)))
    def breath(at, duration, lo, hi):
        phase=np.clip((t-at)/duration,0,1)
        return noise(t,lo,hi)*np.sin(np.pi*phase)**2
    shift = rand.uniform(.87,1.12)
    if model in ('paper','page','chalk','leaves','gust','rig'):
        grains = {
            'page': [(.07,.29,900,4800,.27),(.33,.15,1800,6200,.35),(.51,.37,600,2900,.28)],
            'paper': [(.08,.21,700,3900,.4),(.29,.17,1250,5800,.3),(.65,.38,600,3500,.5),(.99,.16,1400,5700,.19)],
            'chalk': [(.12,.28,1100,3900,.42),(.46,.18,1500,5800,.27),(.86,.47,970,4400,.37)],
            'leaves': [(.06,.91,600,6500,.36),(.52,1.09,1100,5500,.34),(1.38,.90,750,4000,.21)],
            'gust': [(.05,2.9,100,1700,.52),(.6,1.52,730,3400,.28)],
            'rig': [(.12,.67,250,2100,.36),(.69,.69,400,1900,.27)],
        }[model]
        for at,duration,lo,hi,gain in grains:
            a += gain*breath(at*shift,duration,lo,hi)
        if model == 'rig': a += tap(1.42,134,.6,.17)
        if model == 'page': a += tap(.82,290,.09,.028)
        if model == 'chalk': a += .15*tone(t,1160+77*shift)*smooth((t-.12)/.07)*smooth((.36-t)/.07)
    elif model in ('bus','cable','bike','board'):
        passby = np.sin(np.pi*np.clip(t/2.9,0,1))**1.65
        if model == 'bus':
            phi = TAU*(94*t-8.7*t**2)*shift
            a = passby*(.52*np.sin(phi)+.28*np.sin(2*phi)+.13*np.sin(4*phi)+.18*noise(t,140,1100))
        elif model == 'cable':
            phi = TAU*(89*t-10.8*t**2)*shift
            a = passby*(.4*np.sin(phi)+.21*np.sin(4*phi)+.10*noise(t,250,1250))
            a += tap(2.55,184,.48,.10)
        else:
            a += .12*passby*noise(t,220,2000)
            times = np.cumsum(np.linspace(.037,.077,43)) if model=='bike' else [.28,.34,.73,.8,1.29,1.38,1.94,2.03]
            for at in times:
                u=np.maximum(t-at,0)
                a+=passby*tone(u,(1690 if model=='bike' else 174)*shift)*envelope(u,.0014,.009 if model=='bike' else .043)*.63
    elif model in ('birds','shoe'):
        for at,duration,freq,sweep in ([(.14,.18,2180,660),(.41,.27,2830,-1100),(1.55,.17,2260,680),(1.80,.23,2750,-950)]
                                      if model=='birds' else [(.22,.27,740,540),(.62,.13,980,-390)]):
            u=np.maximum(t-at,0)
            gain=np.sin(np.pi*np.clip(u/duration,0,1))**1.35
            phase=TAU*shift*(freq*u+sweep*u*u/(2*duration))
            a+=(np.sin(phase)+.15*np.sin(phase*2)+(.09*noise(t,500,3200) if model=='shoe' else 0))*gain
    else:
        patterns={
            'rail': [(0,433,.6,.31),(.30,887,.24,.37)],
            'clock': [(0,1160,.6,.023),(.53,780,.43,.030),(1.06,1160,.52,.022),(1.59,780,.37,.031)],
            'water': [(.10,760,.46,.062),(.41,1320,.38,.056),(1.28,930,.49,.071)],
            'ball': [(.08,98,.9,.14),(.65,109,.63,.13),(1.07,117,.42,.10),(1.38,121,.30,.08)],
            'door': [(.10,480,.27,.06),(.61,93,.78,.14),(.65,275,.35,.08)],
            'seat': [(.10,233,.28,.12),(.34,152,.47,.14),(.61,110,.67,.12)],
            'cups': [(.12,1320,.58,.18),(.34,1810,.44,.10),(.83,920,.36,.16)],
            'pencils': [(.10,738,.42,.025),(.25,557,.54,.031),(.68,630,.4,.028),(1.11,890,.31,.02)],
            'stamp': [(.25,158,.85,.064),(.31,420,.27,.031),(.72,281,.34,.04)],
            'copier': [(.08,340,.39,.04),(.25,176,.46,.28),(1.12,710,.33,.066)],
        }
        for at,hz,amp,decay in patterns[model]:
            a+=tap(at*shift,hz*shift,amp,decay,.28)
        if model in ('seat','copier'): a+=.26*breath(.22,.78,320,2300)
    # Perspective changes across the pass. Other close details are seated in a smaller acoustic space.
    if model in ('bus','bike','board','gust'):
        pan = -.78 + 1.53*smooth(t/2.74)
    else:
        pan = rand.uniform(-.60,.60) + .12*smooth(t/1.4)
    stereo = a[:,None]*np.sqrt(np.stack((1-pan,1+pan),axis=1))
    return peak(fades(stereo,.014,.10),1)


def place_detail(signal, model, key, at, again, gain):
    take = transient(model,seed(key))
    add(signal,take,at,gain)
    if again is not None:
        add(signal,transient(model,seed(key+' return'))[:,::-1],again,gain*.57)
