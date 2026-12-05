"""Shared audio primitives from the earlier local review."""


import wave


import numpy as np


RATE=48000
TAU=2*np.pi
rng=np.random.default_rng(214370)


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


def modal(length, pitch, partials, rise=.012):
    t = time(length)
    return sum(weight * tone(t, pitch * ratio) * envelope(t, rise, decay)
               for ratio, weight, decay in partials)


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
