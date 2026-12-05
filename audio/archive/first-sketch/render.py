from array import array
from math import cos, exp, pi, sin, sqrt, tanh
from pathlib import Path
from random import Random
import sys
import wave

RATE = 48000
TAU = 2 * pi
DEST = Path('public/audio')
rng = Random(214)


def frames(seconds):
    return round(seconds * RATE)


def zeros(seconds):
    return array('f', [0]) * frames(seconds)


def smooth(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def filter_noise(length, low, high, loop=False):
    white = array('f', (rng.uniform(-1, 1) for _ in range(length)))
    quick = 1 - exp(-TAU * high / RATE)
    slow = 1 - exp(-TAU * low / RATE)
    top = bottom = 0.0
    if loop:
        for i in range(max(0, length - RATE * 2), length):
            top += quick * (white[i] - top)
            bottom += slow * (top - bottom)
    result = array('f')
    for value in white:
        top += quick * (value - top)
        bottom += slow * (top - bottom)
        result.append(top - bottom)
    return result


def scale(channels, peak):
    maximum = max(abs(value) for channel in channels for value in channel)
    for channel in channels:
        for i, value in enumerate(channel):
            channel[i] = value * peak / maximum
    return channels


def fade(signal, head, tail):
    for i in range(frames(head)):
        signal[i] *= smooth(i / frames(head))
    for i in range(frames(tail)):
        signal[-1 - i] *= smooth(i / frames(tail))
    return signal


def mix(dst, sample, offset, gain=1.0, circular=False):
    first = frames(offset)
    for i, value in enumerate(sample):
        position = first + i
        if circular:
            position %= len(dst)
        if position >= len(dst):
            break
        dst[position] += value * gain


def write(filename, channels):
    pcm = array('h')
    for samples in zip(*channels):
        pcm.extend(round(max(-1, min(1, sample)) * 32767) for sample in samples)
    if sys.byteorder != 'little':
        pcm.byteswap()
    with wave.open(str(DEST / (filename + '.wav')), 'wb') as output:
        output.setnchannels(len(channels))
        output.setsampwidth(2)
        output.setframerate(RATE)
        output.writeframes(pcm.tobytes())


# Shared air carries through both stereo channels. Independent tree rustle adds width.
wind_length = 16
wind_count = frames(wind_length)
common = filter_noise(wind_count, 32, 450, loop=True)
leaves = [filter_noise(wind_count, 610, 3600, loop=True) for _ in range(2)]
ambience = [zeros(wind_length), zeros(wind_length)]
for i in range(wind_count):
    phase = TAU * i / wind_count
    gust = 0.51 + 0.19 * sin(2 * phase + 0.6) + 0.12 * sin(5 * phase - 1.1)
    for channel in range(2):
        branches = 0.6 + 0.22 * sin(3 * phase + channel * 0.8)
        ambience[channel][i] = gust * (common[i] * 0.84 + leaves[channel][i] * 0.23 * branches)
scale(ambience, 0.30)
write('ambience-night-glade', ambience)


# Offset the contact, grit and weight slightly on every strike.
steps = []
for i, (pitch, gain) in enumerate([(104, .88), (91, 1), (112, .77), (98, .93)], start=1):
    step = zeros(.26)
    count = len(step)
    contact = filter_noise(count, 670, 4600)
    scrape = filter_noise(count, 250, 2250)
    for n in range(count):
        t = n / RATE
        scuff = max(0, t - (.022 + .003 * i))
        sole = 0.18 * sin(TAU * pitch * t) * exp(-t * 44)
        heel = 0.8 * contact[n] * exp(-t * (96 - i * 5))
        grit = 0.55 * scrape[n] * (1 - exp(-scuff * 108)) * exp(-scuff * 38)
        step[n] = (sole + heel + grit) * (1 - exp(-t * 2100))
    fade(step, .001, .03)
    scale([step], .49 * gain)
    steps.append(step)
    write(f'footstep-stone-{i:02d}', [step])


def bell(frequency):
    strike = zeros(5.2)
    overtones = [(0.50, .35, 1.81), (1, .70, 1.45), (1.19, .22, .97),
                 (1.50, .31, 1.17), (2.01, .22, .56), (2.40, .18, .32),
                 (2.67, .15, .22), (3.49, .11, .15), (4.20, .08, .10)]
    tap = filter_noise(len(strike), 900, 5000)
    for n in range(len(strike)):
        t = n / RATE
        modes = sum(
            amp * exp(-t / decay) * (
                sin(TAU * frequency * ratio * t) +
                .22 * sin(TAU * frequency * ratio * 1.003 * t)
            )
            for ratio, amp, decay in overtones
        )
        strike[n] = modes * (1 - exp(-t * 700)) + .5 * tap[n] * exp(-t * 140) * (1 - exp(-t * 1100))
    return fade(strike, .002, .42)


chime_low = scale([bell(293.66)], .73)[0]
chime_high = scale([bell(349.23)], .63)[0]
write('campanile-bell', [chime_low])
chime = zeros(6.5)
mix(chime, chime_low, 0, .92)
mix(chime, chime_high, 1.25, .78)
fade(chime, .002, .18)
write('campanile-0217', [chime])


# The impact at 0.90 s is the lighting cue, followed by a soft bench arrival.
reset = zeros(2.35)
air = filter_noise(len(reset), 80, 2400)
for i in range(len(reset)):
    t = i / RATE
    if t < .90:
        u = t / .90
        rise = smooth(u) * smooth((.90 - t) / .025)
        glide = sin(TAU * (61 * t + 190 * t ** 3))
        reset[i] = rise * (.37 * air[i] + .14 * glide + .075 * sin(TAU * 2.014 * (61 * t + 190 * t ** 3)))
    elif t < 1.07:
        impact = t - .90
        reset[i] = smooth(impact / .005) * exp(-impact * 36) * (
            .8 * sin(TAU * 62 * impact) + .5 * air[i]
        )
    elif t >= 1.20:
        wake = t - 1.20
        reset[i] = smooth(wake / .048) * exp(-wake * 4.7) * (
            .39 * sin(TAU * 146.83 * wake) + .15 * sin(TAU * 293.66 * wake)
        )
fade(reset, .012, .16)
scale([reset], .78)
write('loop-reset', [reset])


portal = zeros(1.9)
spark = filter_noise(len(portal), 1100, 4900)
for i in range(len(portal)):
    t = i / RATE
    swell = smooth(t / .39) * exp(-max(0, t - .39) * 3.2)
    voice = sum(weight * sin(TAU * (hz * t - shift * exp(-t * 4) / 4))
                for hz, shift, weight in [(293.66, -52, .42), (440, -72, .23), (587.33, -96, .15)])
    portal[i] = swell * voice + .35 * spark[i] * smooth(t / .02) * exp(-t * 12)
fade(portal, .008, .26)
scale([portal], .65)
write('doe-portal-open', [portal])


# Eight bars at 75 bpm. Contributions that cross the loop point wrap into bar one.
score = [zeros(25.6), zeros(25.6)]
progression = [(146.83, 220, 261.63, 329.63), (130.81, 196, 261.63, 293.66),
               (116.54, 174.61, 220, 261.63), (130.81, 196, 246.94, 293.66)]
for bar in range(8):
    chord = progression[(bar // 2) % len(progression)]
    for part, hz in enumerate(chord):
        note = zeros(4.4 if part == 0 else 2.75)
        for i in range(len(note)):
            t = i / RATE
            if part == 0:
                envelope = smooth(t / .40) * exp(-t * .68)
                voice = sin(TAU * hz * t) + .14 * sin(TAU * hz * 2 * t)
            else:
                envelope = smooth(t / .072) * exp(-t * 1.58)
                voice = sin(TAU * hz * t) + .28 * sin(TAU * hz * 2.007 * t) * exp(-t * 3)
            note[i] = envelope * voice
        fade(note, .003, .33)
        offset = bar * 3.2 + [0, .4, 1.25, 2.15][part]
        for channel, balance in enumerate([(0.56, .52), (.42, .22), (.22, .39), (.23, .37)][part]):
            mix(score[channel], note, offset, balance, circular=True)
            if part:
                mix(score[channel], note, offset + .34 + (.08 * channel), balance * .18, circular=True)
scale(score, .47)
write('music-after-hours', score)


# A single audition with the sound effects in context.
preview = [zeros(19), zeros(19)]
for channel, out in enumerate(preview):
    for i in range(len(out)):
        t = i / RATE
        cut = 1 - .91 * smooth((t - 13.68) / .05) * (1 - smooth((t - 14.05) / .72))
        out[i] = cut * (
            ambience[channel][i % wind_count] * 1.05 + score[channel][i] * (0.43 + .21 * smooth((t - 5) / 3))
        )
    mix(out, chime_low, 1.3 if channel == 0 else 1.315, .33 if channel == 0 else .25)
    for index, time in enumerate([3.15, 3.67, 4.16, 4.69, 5.21, 5.75, 7.8, 8.17, 8.54, 8.92]):
        mix(out, steps[index % len(steps)], time, .67 if index % 2 == channel else .49)
    mix(out, portal, 6.72, .52)
    mix(out, chime, 10.35 if channel == 0 else 10.361, .60 if channel == 0 else .52)
    for i in range(frames(13.67), frames(14.5)):
        out[i] *= 1 - .95 * smooth((i / RATE - 13.67) / .06) * (1 - smooth((i / RATE - 14.1) / .4))
    mix(out, reset, 12.8, .85)
    fade(out, .34, .72)
    for i, value in enumerate(out):
        out[i] = tanh(value * 1.1)
scale(preview, .9)
write('preview-night-at-doe', preview)
