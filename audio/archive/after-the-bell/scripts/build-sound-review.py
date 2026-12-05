"""Render original PCM masters and a portable set of web audition files.

Requires NumPy, FFmpeg, and the macOS Reed voice for the scratch dialogue.
Run from the project root: python scripts/build-sound-review.py --ffmpeg /path/to/ffmpeg
"""

import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import sys
import wave

import numpy as np


RATE = 48000
TAU = 2 * np.pi
ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'public/sound-review'
ASSETS = WEB / 'clips'
rng = np.random.default_rng(21417)
catalog = []
sounds = {}


def time(s):
    return np.arange(round(s * RATE)) / RATE


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def tone(t, hz):
    return np.sin(TAU * hz * t)


def noise(t, low, high):
    freq = np.fft.rfftfreq(len(t), 1 / RATE)
    spectrum = np.fft.rfft(rng.normal(size=len(t)))
    spectrum *= (freq / np.sqrt(freq**2 + low**2)) ** 3 / (1 + (freq / high) ** 4)
    sound = np.fft.irfft(spectrum, n=len(t))
    return sound / max(.0001, np.std(sound))


def envelope(t, rise, decay):
    return smooth(t / rise) * np.exp(-t / decay)


def peak(x, amount):
    return x * amount / max(1e-9, np.max(np.abs(x)))


def fades(x, head=.007, tail=.07):
    t = time(len(x) / RATE)
    gain = smooth(t / head) * smooth(t[::-1] / tail)
    return x * (gain[:, None] if x.ndim == 2 else gain)


def add(target, clip, start, gain=1, pan=0):
    at = round(start * RATE)
    count = min(len(clip), len(target) - at)
    if count <= 0:
        return
    if target.ndim == 2 and clip.ndim == 1:
        clip = clip[:, None] * np.sqrt([1 - pan, 1 + pan])
    target[at:at + count] += gain * clip[:count]


def reflections(x, taps):
    y = x.copy()
    for delay, gain in taps:
        add(y, x, delay, gain)
    return y


def asset(id, title, category, place, description, audio, *, loop=False, level=.56,
          group=None, transcript=None, cues=(), gain_db=-6):
    audio = peak(audio if loop else fades(audio), level)
    sounds[id] = audio
    entry = {
        'id': id, 'title': title, 'category': category, 'place': place,
        'description': description, 'loop': loop, 'seconds': round(len(audio) / RATE, 3),
        'gainDb': gain_db, 'channels': 1 if audio.ndim == 1 else audio.shape[1],
    }
    if group:
        entry['variantGroup'] = group
    if transcript:
        entry['transcript'] = transcript
    if cues:
        entry['cues'] = cues
    catalog.append(entry)


def bed(length, low, high, texture, weight, motion, detail):
    t = time(length)
    phase = TAU * t / length
    gust = .68 + motion * (.68 * np.sin(2 * phase + .5) + .32 * np.cos(5 * phase))
    shared = noise(t, low, high)
    air = noise(t, *texture)
    return np.column_stack([
        gust * (shared + weight * noise(t, low, high)) + detail * air *
        (.72 + .19 * np.sin(3 * phase + side)) + .1 * detail * noise(t, *texture)
        for side in (0, 1.5)
    ])


def beds():
    for id, title, place, description, bands, texture, motion, details in [
        ('amb-bench', 'Bench wake-up', 'Doe Exterior', 'Sheltered leaves and a faint road bed.', (32, 220), (590, 2500), .24, .33),
        ('amb-glade', 'Open lawn after midnight', 'Memorial Glade', 'Wide wind with rolling gusts across an open lawn.', (35, 420), (830, 3600), .52, .44),
        ('amb-hedge', 'Hedge shortcut', 'Memorial Glade', 'Close, irregular leaf movement beside a quieter wind bed.', (100, 480), (930, 4900), .54, .70),
        ('amb-covered', 'Covered path', 'Memorial Glade', 'Distant wind softened by an enclosed passage.', (50, 310), (280, 960), .33, .22),
        ('amb-reading-room', 'North Reading Room', 'Doe Library', 'Broad, quiet air with a low mechanical undertone.', (26, 155), (660, 1580), .08, .09),
        ('amb-stacks', 'Between the stacks', 'Doe Library', 'Dry, close air between shelves.', (30, 98), (330, 760), .15, .17),
        ('amb-esplanade', 'Campanile Esplanade', 'Campanile', 'Higher, brighter wind around a stone terrace.', (51, 520), (1200, 4000), .42, .27),
        ('amb-creek', 'Creek beneath Sather Gate', 'Sather Gate / Strawberry Creek', 'Moving water below a sheltered stone crossing.', (210, 780), (1100, 5200), .13, .75),
        ('amb-campus-edge', 'The city beyond campus', 'Campus Edge', 'A low wash of distant traffic and intermittent open air.', (28, 115), (280, 880), .24, .16),
    ]:
        asset(id, title, 'Ambience', place, description,
              bed(20, *bands, texture, .45, motion, details), loop=True, level=.30, gain_db=-13)


def heel(surface, variation):
    t = time(.37)
    hertz, body, low, high, scrape = {
        'stone': (119, .58, 750, 5300, .24), 'grass': (75, .42, 300, 2150, .54),
        'gravel': (101, .39, 900, 6600, .68), 'indoor': (168, .58, 630, 4100, .18),
    }[surface]
    shift = (variation - 2.5) * .085
    main = body * tone(t, hertz * (1 + shift)) * envelope(t, .003, .033 + shift * .04)
    main += .38 * noise(t, low, high) * envelope(t, .0016, .014)
    u = np.maximum(t - .018 - variation * .003, 0)
    main += scrape * noise(t, low * .8, high) * envelope(u, .013, .047)
    if surface == 'gravel':
        for at in rng.uniform(.012, .108, 8):
            tap = np.maximum(t - at, 0)
            main += .13 * noise(t, 1700, 6300) * envelope(tap, .0008, .004)
    if surface == 'indoor':
        return reflections(main, [(0.024, .19), (.051, -.11), (.082, .08)])
    return main


def burst(length, low, high, rise=.015, decay=.12, pulses=(0,), body=0):
    t = time(length)
    signal = noise(t, low, high)
    result = np.zeros_like(t)
    for at in pulses:
        u = np.maximum(t - at, 0)
        result += (signal + .65 * tone(u, body) if body else signal) * envelope(u, rise, decay)
    return result


def foley():
    for surface in ('stone', 'grass', 'gravel', 'indoor'):
        for variant in range(1, 5):
            asset(f'step-{surface}-{variant:02}', f'{surface.title()} step {variant:02}', 'Foley', 'Player',
                  f'Shoe contact on {surface}. Rotate through the four takes.',
                  heel(surface, variant), group=f'step-{surface}', level=.48, gain_db=-10)
    for id, title, desc, profile, gain in [
        ('foley-breath', 'Sprint breath', 'One close double exhale.', (1.75, 180, 1450, .12, .19, (0, .58), 0), .34),
        ('foley-brake', 'Hard stop', 'A weighted sole scrape after sprinting.', (.61, 390, 5500, .03, .11, (0, .11), 76), .55),
        ('foley-bag', 'Backpack shift', 'Fabric movement and a loose zipper pull.', (.8, 710, 4900, .03, .09, (0, .13, .28), 420), .36),
        ('foley-hedge', 'Brush through the hedge', 'Dry leaf edges move past the listener.', (1.5, 1050, 6800, .06, .14, (0, .19, .39, .57), 0), .44),
        ('foley-sit', 'Bench settles', 'A short wooden groan after the seat takes weight.', (1.1, 90, 880, .05, .18, (0, .27), 112), .42),
        ('doe-book-out', 'Pull a book from the shelf', 'Rough cover drag and a paper edge flick.', (1.15, 490, 3800, .055, .21, (0, .43), 0), .44),
        ('doe-book-in', 'Return a book to the shelf', 'Paper friction ends in a low spine knock.', (.8, 200, 2700, .015, .10, (0, .2), 103), .45),
        ('doe-page', 'Turn one page', 'A rising paper swish and a short separation snap.', (.93, 870, 6500, .06, .10, (0, .29), 0), .43),
        ('doe-pencil', 'Pencil on paper', 'Three uneven graphite scratches.', (1.06, 1200, 5800, .025, .11, (0, .21, .57), 0), .39),
        ('doe-notebook', 'Close the notebook', 'A dry paper clap and a short cover thump.', (.63, 260, 4200, .002, .041, (0, .028), 93), .57),
        ('doe-latch', 'Door latch', 'Small metal cylinder and handle clicks.', (.6, 1150, 5500, .001, .043, (0, .093, .21), 871), .44),
        ('doe-hinge', 'Door swings inward', 'Friction, low hinge tones and a stop.', (1.6, 150, 1700, .09, .20, (0, .20, .53), 228), .44),
        ('tower-gear', 'Clockwork under load', 'Four uneven gear contacts and a heavier final catch.', (1.8, 260, 3400, .001, .09, (0, .16, .41, .66, .89), 364), .53),
        ('tower-set', 'Set the clock to 2:14', 'A ratchet winds down and the setting locks.', (1.25, 870, 5400, .001, .05, (0, .09, .20, .36, .58), 632), .47),
        ('rival-step', 'Rival stride', 'A heavier shoe with a slightly looser heel.', (.46, 460, 4200, .003, .071, (0, .046), 87), .46),
        ('rival-bag', 'Rival backpack', 'Loose hardware and canvas during a pass.', (.91, 800, 4800, .016, .09, (0, .12, .3), 1020), .43),
    ]:
        place = 'Doe Library' if id.startswith('doe-') else 'Campanile' if id.startswith('tower-') else 'Player / Rival'
        signal = burst(*profile)
        if place == 'Doe Library':
            signal = reflections(signal, [(.019, .16), (.046, -.09), (.071, .07)])
        asset(id, title, 'Foley', place, desc, signal, level=gain, gain_db=-9)


def electric():
    t = time(5)
    hum = (.56 * tone(t, 60) + .34 * tone(t, 120) + .13 * tone(t, 180))
    hum *= 1 + .075 * tone(t, 4.8) + .05 * tone(t, 7)
    hum += .09 * noise(t, 140, 940)
    asset('lamp-hum', 'Lamp ballast hum', 'Lighting', 'Memorial Glade', 'Steady local hum under a working lamp.',
          hum, loop=True, level=.32, gain_db=-15)
    for n in range(1, 3):
        signal = burst(.64, 610, 6400, .001, .039, (0, .038, .11 + n*.012), 146)
        asset(f'lamp-contact-{n:02}', f'Loose contact {n:02}', 'Lighting', 'Memorial Glade',
              'Small electrical chatter before a dropout.', signal, group='lamp-contact', level=.42)
    arc = burst(1.3, 880, 10400, .0009, .10, (0, .024, .058, .137), 180)
    t = time(1.3)
    arc *= (1 + .24 * tone(t, 120)) * np.exp(-t * .8)
    arc += .56 * tone(t, 84) * envelope(t, .001, .049)
    asset('lamp-short', 'Ballast short circuit', 'Lighting', 'Memorial Glade',
          'A sharp arc and dying electrical fizz. Cut the ballast hum on the arc.',
          arc, level=.76, cues=[{'at': 0, 'label': 'Lamp out', 'light': .04}])
    asset('lamp-relay', 'Lamp power returns', 'Lighting', 'Memorial Glade', 'A mechanical relay clicks before the hum returns.',
          burst(.71, 350, 4100, .001, .04, (0, .072), 380), level=.43,
          cues=[{'at': 0, 'label': 'Power returns', 'light': .79}])


def modal(length, pitch, partials, rise=.012):
    t = time(length)
    return sum(weight * tone(t, pitch * ratio) * envelope(t, rise, decay)
               for ratio, weight, decay in partials)


def story():
    bell_partials = [(0.5, .42, 2.9), (1, .79, 2.55), (1.188, .25, 1.82),
                     (1.503, .32, 1.63), (2, .26, 1.14), (2.516, .12, .68),
                     (2.934, .10, .43), (4.16, .06, .24)]
    low = modal(8.5, 293.66, bell_partials)
    high = modal(8.5, 349.23, bell_partials)
    t = time(8.5)
    low += .06 * noise(t, 1500, 5200) * envelope(t, .0015, .014)
    low = reflections(low, [(.065, .125), (.125, -.07), (.22, .075)])
    far = modal(8.5, 293.66, bell_partials[:5], .038)
    far = reflections(far, [(.13, -.20), (.23, .18), (.42, -.12)])
    asset('tower-bell', 'Campanile bell, near', 'Story', 'Campanile', 'Original carillon-inspired strike for a positional source.', low, level=.67)
    asset('tower-bell-far', 'Campanile bell, distant', 'Story', 'Campanile', 'A softened strike with longer outdoor reflections.', far, level=.49)
    chime = np.zeros(len(time(10)))
    add(chime, low, 0, .84)
    add(chime, high, 1.42, .71)
    chime = reflections(chime, [(.28, .09), (.43, -.055)])
    asset('tower-chime-0217', '2:17 carillon chime', 'Story', 'Campanile',
          'The two-note game motif. Let the blackout cut the tail inside the timed loop.', chime, level=.73)

    t = time(2.7)
    v = np.maximum(t - .90, 0)
    swell = smooth(t / .87) * smooth((.90 - t) / .065)
    rise = swell * (.15 * np.sin(TAU * (72*t + 108*t**3)) + .084 * noise(t, 410, 3700))
    hit = (.84 * tone(v, 63) + .28 * noise(t, 150, 1500)) * envelope(v, .003, .025)
    hit *= smooth((1.07 - t) / .018)
    u = np.maximum(t - 1.20, 0)
    wake = (.46 * tone(u, 146.83) + .13 * tone(u, 293.66) + .068 * tone(u, 349.23)) * envelope(u, .035, .30)
    cues = [{'at': .90, 'label': 'Blackout / reset', 'light': .02}, {'at': 1.20, 'label': 'Bench light returns', 'light': .72}]
    asset('loop-reset-timed', 'Timed loop reset', 'Story', 'Doe Exterior', 'The campus folds inward, cuts out and reappears at the bench.',
          rise + hit + wake, level=.74, cues=cues)
    manual = wake + hit * .62 + rise * .35
    add(manual, sounds['doe-notebook'], .04, .82)
    asset('loop-reset-manual', 'Notebook loop reset', 'Story', 'Doe Exterior',
          'Paper closes first. The timing then matches the timed reset.', manual, level=.69, cues=cues)
    wake_only = (.46 * tone(t, 146.83) + .13 * tone(t, 293.66) + .068 * tone(t, 349.23)) * envelope(t, .035, .30)
    asset('loop-wake', 'Back at the bench', 'Story', 'Doe Exterior', 'The shared return tone, isolated for the bench animation.',
          wake_only[:RATE * 2], level=.48)

    for id, title, place, desc, pitches, length in [
        ('doe-clue', 'Clock diagram found', 'Doe Library', 'Two soft notes after finding the diagram.', [293.66, 349.23], 1.52),
        ('portal-open', 'The door lights up', 'Doe Library', 'A rising glassy tone and wide tonal bloom.', [146.83, 293.66, 440, 587.33], 2.4),
        ('portal-cross', 'Step through the door', 'Doe Library', 'A short suction gesture and a low arrival.', [403, 294, 146.83], 1.8),
        ('portal-close', 'The door collapses', 'Doe Library', 'A descending glass tone vanishes into a muted stop.', [469, 296, 143], 1.38),
        ('result-win', 'Escaped the loop', 'Game UI', 'The chime resolves into a soft landing.', [293.66, 349.23, 440, 587.33], 2.65),
        ('result-loss', 'Rival reaches Doe first', 'Game UI', 'A descending response that leaves the motif unresolved.', [349.23, 293.66, 207.65], 2.2),
        ('ui-confirm', 'Confirm', 'Game UI', 'A light, low-level confirmation cue.', [440, 587.33], .48),
        ('ui-denied', 'Unavailable interaction', 'Game UI', 'A short muted double response.', [122, 103], .42),
    ]:
        t = time(length)
        audio = np.zeros_like(t)
        for i, hz in enumerate(pitches):
            at = i * min(.19, length / 8)
            u = np.maximum(t - at, 0)
            glide = 11 if id == 'portal-open' else -12 if id.startswith('portal-') else 0
            phase = hz*u + glide * (1 - np.exp(-u*5)) / 5
            audio += (np.sin(TAU * phase) + .19 * np.sin(TAU * (2.006 * phase))) * envelope(
                u, .17 if id == 'portal-open' else .016, length * .22) / (1 + i*.21)
        if id.startswith('portal-'):
            audio += .2*noise(t, 730, 4800)*envelope(t, .085, .21)
        asset(id, title, 'Story', place, desc, audio, level=.42 if id.startswith('ui-') else .58)
    t = time(6)
    hum = (.56*tone(t, 146.8333333333) + .22*tone(t, 293.6666666667) + .085*tone(t, 443))
    hum = hum * (.78 + .13*tone(t, 1.5)) + .031*noise(t, 440, 2580)
    asset('portal-hum', 'Blue door field', 'Story', 'Doe Library', 'A local drone while the door is traversable.',
          hum, loop=True, level=.32, gain_db=-13)


def patrol():
    for id, title, desc, profile in [
        ('patrol-step', 'Paper figure step', 'Dry folding paper under a weightless foot.', (.56, 920, 6900, .017, .079, (0, .11), 0)),
        ('patrol-turn', 'Paper figure turns', 'Cardstock creases as the figure changes direction.', (.98, 1400, 7100, .065, .13, (0, .22), 0)),
        ('patrol-sweep', 'Patrol lamp sweeps past', 'A wide friction breath with a faint bearing ring.', (1.8, 520, 3300, .23, .27, (0, .42), 286)),
        ('patrol-alert', 'Spotted', 'A sharp upward signal after detection.', (.86, 1200, 4600, .006, .11, (0, .08), 565)),
        ('patrol-stamp', 'LATE stamp', 'A bassy impact followed by paper compression.', (.87, 175, 5150, .001, .047, (0, .029), 81)),
    ]:
        asset(id, title, 'Patrol', 'Memorial Glade', desc, burst(*profile), level=.56)


def speech(ffmpeg):
    for id, title, line, desc in [
        ('meet', 'First encounter', 'Hey. Is that your handwriting?', 'The rival notices the notebook in Doe.'),
        ('shortcut', 'The rival remembers', 'Nice shortcut. Thanks for showing me.', 'Play once when the rival takes the player’s revealed route.'),
        ('caught', 'Caught by the patrol', 'I had that. Keep moving.', 'Rival radio chatter after a patrol penalty.'),
        ('race', 'Race to Doe', 'The door is open. See you at Doe.', 'The rival reacts when the door opens.'),
    ]:
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / 'voice.aiff'
            subprocess.run(['say', '-v', 'Reed (English (US))', '-r', '164', '-o', str(source), line], check=True)
            pcm = subprocess.check_output([ffmpeg, '-v', 'error', '-i', str(source), '-f', 'f32le', '-ac', '1', '-ar', str(RATE), '-'])
        voice = np.frombuffer(pcm, dtype='<f4').astype(float)
        voiced = np.flatnonzero(np.abs(voice) > .012)
        if not len(voiced):
            raise ValueError(f'Empty voice take: {id}')
        voice = voice[max(0, voiced[0] - 1800):voiced[-1] + 4200]
        dry = np.pad(voice, (round(.14*RATE), round(.19*RATE)))
        freq = np.fft.rfftfreq(len(dry), 1 / RATE)
        voice_band = (freq / np.sqrt(freq**2 + 270**2))**3 / (1 + (freq / 3350)**6)
        radio = .8*np.tanh(2*np.fft.irfft(np.fft.rfft(dry)*voice_band, n=len(dry)))
        add(radio, peak(fades(burst(.17, 860, 5200, .003, .033)), .23), .01)
        add(radio, peak(fades(burst(.16, 850, 4260, .002, .034)), .19), len(dry)/RATE-.17)
        place = 'Doe Library' if id == 'meet' else 'Rival Radio'
        asset(f'vo-{id}-dry', title + ' — dry', 'Dialogue', place, desc + ' Synthetic scratch voice.',
              dry, transcript=line, level=.60, gain_db=-4)
        asset(f'vo-{id}-radio', title + ' — radio', 'Dialogue', place, desc + ' Band-limited radio treatment.',
              radio, transcript=line, level=.60, gain_db=-4)
    asset('radio-open', 'Radio opens', 'Dialogue', 'Rival Radio', 'A short squelch before dialogue.',
          burst(.40, 870, 5200, .002, .049, (0, .052), 1040), level=.37)
    asset('radio-close', 'Radio drops out', 'Dialogue', 'Rival Radio', 'Static ends in one quiet relay click.',
          burst(.33, 890, 4650, .001, .04, (0, .077), 0), level=.32)


def music():
    length = 25.6
    samples = round(length*RATE)
    def wrap(track, clip, at):
        start = round(at*RATE) % samples
        end = min(len(clip), samples-start)
        track[start:start+end] += clip[:end]
        track[:len(clip)-end] += clip[end:]

    explore, clock, chase = (np.zeros((samples, 2)) for _ in range(3))
    for bar, root in enumerate([146.83, 146.83, 130.81, 130.81, 116.54, 116.54, 130.81, 130.81]):
        base = bar*3.2
        for j, f in enumerate([root, root*1.5, 293.66, 349.23]):
            t = time(4.7)
            osc = .78*tone(t, f) + .22*tone(t, f*2.004)
            e = envelope(t, .38 if j == 0 else .08, 1.46 if j == 0 else .71)
            note = fades(osc*e, .008, .31)
            width = [-.08, -.35, .28, .56][j]
            spread = np.sqrt([1-width, 1+width])
            note = note[:, None]*spread*[.24, .14, .10, .09][j]
            at = base + [0, .40, 1.22, 2.10][j]
            wrap(explore, note, at)
            if j:
                wrap(explore, note[:, ::-1]*.19, at+.39)
        for step in range(8):
            at = base + step*.4
            t = time(.34)
            tick = fades((.4*tone(t, 885) + .23*noise(t, 1950, 5900))*envelope(t, .002, .043))
            wrap(clock, tick[:, None]*([.21,.16] if step%2 else [.16,.21]), at)
            pitch = root/2 * ([1, 1, 1.5, 1, 1, 2, 1.5, 1][step])
            pulse = fades((.85*tone(t, pitch) + .22*tone(t, pitch*2))*envelope(t, .011, .10))
            wrap(chase, pulse[:, None]*[.32,.31], at)
        t = time(.42)
        kick = fades(np.sin(TAU*(52*t+1.5*(1-np.exp(-t*35))))*envelope(t, .004, .075))
        wrap(chase, kick[:, None]*[.37,.37], base)
        wrap(chase, kick[:, None]*[.32,.32], base+1.6)
    asset('music-explore', 'After Hours', 'Music', 'Score', '75 BPM exploration bed. Bars 1–8 share a start point with both overlays.',
          explore, loop=True, level=.42, gain_db=-12)
    asset('music-clock', 'Approaching 2:17', 'Music', 'Score', '75 BPM countdown overlay. Start in sync with After Hours.',
          clock, loop=True, level=.29, gain_db=-14)
    asset('music-chase', 'Race back to Doe', 'Music', 'Score', '75 BPM chase overlay with a low pulse. Start in sync with After Hours.',
          chase, loop=True, level=.40, gain_db=-13)
    t = time(3.4)
    phrase = .72 * tone(t, 293.66)*envelope(t, .054, 1.08)
    u = np.maximum(t-.49, 0)
    phrase += .58*tone(u, 349.23)*envelope(u, .055, .75)
    asset('music-end', 'After Hours ending', 'Music', 'Score', 'Short closing phrase built from the carillon motif.',
          np.column_stack((phrase, reflections(phrase, [(.042,.14)]))), level=.43)


def scene_mix(id, title, place, description, length, layers, events, cues=(), stops=None):
    signal = np.zeros((round(length * RATE), 2))
    for clip_id, start, end, gain in layers:
        clip = sounds[clip_id]
        count = round((end-start) * RATE)
        phase = round(start * RATE) if clip_id.startswith("music-") else 0
        continuous = clip[(phase + np.arange(count)) % len(clip)]
        add(signal, fades(continuous, .6, .12), start, gain)
    for clip_id, start, gain, pan in events:
        clip = sounds[clip_id]
        if stops and clip_id in stops:
            clip = fades(clip[:round((stops[clip_id] - start) * RATE)], .005, .018)
        add(signal, clip, start, gain, pan)
    adjusted = .81 * np.tanh(signal * 1.21)
    asset(id, title, 'Scene', place, description, adjusted, level=.82, cues=cues)


def steps(surface, times, gain=.41, pan=0):
    return [(f'step-{surface}-{1+i%4:02}', at, gain, pan) for i, at in enumerate(times)]


def scenes():
    scene_mix('scene-bench', '2:14 · Back on the bench', 'Doe Exterior',
              'The plaza is still. Leaves, a far-off bell and a few steps establish the campus after hours.', 26,
              [('amb-bench', 0, 26, .65), ('amb-campus-edge', 0, 26, .28), ('music-explore', 0, 26, .41)],
              [('loop-wake', .24, .48, 0), ('foley-sit', .76, .47, -.27), ('tower-bell-far', 5.3, .48, .48),
               ('foley-bag', 12.2, .30, -.2)] + steps('stone', [12.52,13.14,13.78,14.40,15.03,15.65,16.27]))
    scene_mix('scene-lamp', 'Cross the Glade · Lamp failure', 'Memorial Glade',
              'Wind opens up as you leave the hedge. The ballast chatters and shorts as a paper patrol passes.', 28,
              [('amb-hedge', 0, 8.2, .54), ('amb-glade', 4, 28, .57), ('lamp-hum', 6.0, 11, .47),
               ('lamp-hum', 15.4, 28, .39), ('music-explore', 0, 28, .25)],
              steps('grass', [1.78,2.36,2.94,3.52,4.12,4.69,5.28,5.86,6.45]) +
              [('foley-hedge', 4.4, .53, -.48), ('lamp-contact-01', 8.1, .4, .42),
               ('lamp-contact-02', 9.7, .48, .42), ('lamp-short', 11, .91, .40), ('lamp-relay', 15.4, .6, .39),
               ('patrol-turn', 17.1, .44, -.57), ('patrol-sweep', 18.4, .62, -.39),
               ('patrol-step', 19.8, .43, -.28), ('patrol-step', 20.45, .45, -.06),
               ('patrol-alert', 22.3, .58, -.12), ('patrol-stamp', 22.8, .75, 0)],
              [{'at': 8.1, 'label': 'Loose contact', 'light': .48},
               {'at': 8.32, 'label': 'Lamp holds', 'light': .82},
               {'at': 9.7, 'label': 'Ballast falters', 'light': .43},
               {'at': 9.93, 'label': 'Lamp holds', 'light': .75},
               {'at': 11, 'label': 'Arc / lamp out', 'light': .04},
               {'at': 15.4, 'label': 'Relay / power returns', 'light': .83}])
    scene_mix('scene-doe', 'Inside Doe · The clock diagram', 'Doe Library',
              'The open campus falls away at the doorway. The rival speaks while you look through the stacks.', 29,
              [('amb-bench', 0, 4.5, .55), ('amb-reading-room', 3.7, 13.4, .58), ('amb-stacks', 11.5, 29, .68),
               ('music-explore', 8, 29, .39)],
              [('doe-latch', 2.5, .56, .25), ('doe-hinge', 3.0, .65, .14), ('vo-meet-dry', 9.1, .71, -.25),
               ('doe-book-out', 15.1, .65, .32), ('doe-page', 17.0, .55, -.13),
               ('doe-pencil', 19.4, .54, .15), ('doe-clue', 21.4, .64, 0), ('doe-book-in', 25.1, .49, .31)] +
              steps('indoor', [4.1,4.76,5.4,6.06,6.72,7.35,12.7,13.29]))
    scene_mix('scene-race', 'Clock set · Race back to Doe', 'Campanile → Doe',
              'Clockwork, a lit doorway and the rival on the radio. A second musical layer picks up the sprint.', 30,
              [('amb-esplanade', 0, 9.2, .59), ('amb-covered', 6.8, 24.5, .51),
               ('amb-bench', 21.1, 30, .49), ('music-explore', 0, 30, .45),
               ('music-clock', 0, 9.6, .60), ('music-chase', 3.2, 27, .66), ('portal-hum', 19.9, 26.1, .38)],
              [('tower-gear', .9, .7, -.26), ('tower-set', 2.9, .69, -.26), ('portal-open', 4.4, .66, .55),
               ('vo-race-radio', 6.4, .62, 0), ('foley-breath', 10.0, .43, 0),
               ('vo-shortcut-radio', 13.1, .64, 0), ('rival-bag', 17.4, .5, -.28), ('rival-step', 18.1, .45, -.36),
               ('portal-cross', 26.1, .82, 0), ('portal-close', 26.7, .36, .29), ('result-win', 27.45, .57, 0)] +
              steps('stone', [9.8,10.17,10.57,10.97,11.36,11.76,12.16,16.16,16.53,16.93,17.33,17.73,18.13,24.0,24.39,24.78]),
              [{'at': 4.4, 'label': 'Blue door goes live', 'light': .75},
               {'at': 26.7, 'label': 'Door closes', 'light': .11}])
    scene_mix('scene-reset', '2:17 · The campus folds', 'Memorial Glade → Doe Exterior',
              'The chime begins to ring, then its tail cuts out with the blackout. The bench comes back first.', 23,
              [('amb-glade', 0, 12.1, .61), ('amb-bench', 12.22, 23, .63), ('music-explore', 0, 12.08, .46),
               ('music-clock', 0, 12.06, .49)],
              [('tower-chime-0217', 8.2, .72, .32), ('loop-reset-timed', 11.2, .88, 0),
               ('foley-sit', 13.06, .42, -.24), ('vo-shortcut-radio', 16.9, .64, .11)],
              [{'at': 8.2, 'label': '2:17 carillon', 'light': .68},
               {'at': 12.1, 'label': 'Blackout / reset', 'light': .02},
               {'at': 12.4, 'label': 'Bench light returns', 'light': .72}],
              stops={'tower-chime-0217': 12.10})
    # Event subtitles are timed against the actual rendered dialogue duration.
    by_id = {row['id']: row for row in catalog}
    for scene, takes in {
        'scene-doe': [('vo-meet-dry', 9.1)],
        'scene-race': [('vo-race-radio', 6.4), ('vo-shortcut-radio', 13.1)],
        'scene-reset': [('vo-shortcut-radio', 16.9)],
    }.items():
        by_id[scene]['subtitles'] = [
            {'at': at+.08, 'until': at+by_id[take]['seconds'], 'text': by_id[take]['transcript']}
            for take, at in takes
        ]


def write_pcm(path, audio, bits):
    channels = 1 if audio.ndim == 1 else audio.shape[1]
    scale = 2 ** (bits - 1) - 1
    pcm = np.round(np.clip(audio, -1, 1) * scale).astype('<i4')
    if bits == 24:
        payload = pcm.view(np.uint8).reshape(-1, 4)[:, :3].tobytes()
    else:
        payload = pcm.astype('<i2').tobytes()
    with wave.open(str(path), 'wb') as out:
        out.setnchannels(channels)
        out.setsampwidth(bits // 8)
        out.setframerate(RATE)
        out.writeframes(payload)


def render(ffmpeg, masters):
    ASSETS.mkdir(parents=True, exist_ok=True)
    masters.mkdir(parents=True, exist_ok=True)
    for entry in catalog:
        id = entry['id']
        audio = sounds[id]
        wavefile = masters / f'{id}.wav'
        write_pcm(wavefile, audio, 24)
        if entry['loop']:
            # FLAC keeps the phase and exact loop length without encoder padding.
            extension = 'flac'
            encoding = ['-c:a', 'flac', '-sample_fmt', 's16']
        else:
            extension = 'm4a'
            encoding = ['-c:a', 'aac', '-b:a', '192k' if entry['channels'] == 2 else '96k', '-movflags', '+faststart']
        dest = ASSETS / f'{id}.{extension}'
        subprocess.run([ffmpeg, '-v', 'error', '-y', '-i', str(wavefile), *encoding, str(dest)], check=True)
        entry['file'] = f'clips/{dest.name}'
    manifest = json.dumps(catalog, indent=2, ensure_ascii=False)
    (WEB / 'catalog.js').write_text(f'window.doeAudioCatalog = {manifest};\n', encoding='utf-8')
    (masters / 'cue-sheet.json').write_text(manifest + '\n', encoding='utf-8')
    print(f'Rendered {len(catalog)} sounds and scene mixes.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ffmpeg', default='ffmpeg')
    parser.add_argument('--masters', type=Path, required=True)
    args = parser.parse_args()
    beds()
    foley()
    electric()
    story()
    module = importlib.util.spec_from_file_location('after_bell_cues', Path(__file__).with_name('after-bell-cues.py'))
    extension = importlib.util.module_from_spec(module)
    module.loader.exec_module(extension)
    extension.build(sys.modules[__name__], args.ffmpeg)
    patrol()
    speech(args.ffmpeg)
    music()
    scenes()
    render(args.ffmpeg, args.masters)
