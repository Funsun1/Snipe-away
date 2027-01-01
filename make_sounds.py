"""Builds guns.ogg (every gun sound in one file) and the table of where each one starts.
Run:  python make_sounds.py <folder of source recordings>   (needs numpy, scipy and ffmpeg)

All sources are real recordings from The Free Firearm Sound Library by Ben Jaszczak, Brian Nelson, Kevin Heras
and Matthew Nanney, released CC0 (no rights reserved): https://opengameart.org/content/the-free-firearm-sound-library
None of them is a recording of the exact gun except the AR-15; the closest match is used and tuned:
  AWM   .30-06 Springfield 1917, lower     SVD  Mosin-Nagant (same 7.62x54R round), AK-47 handling
  TAC-50 Springfield + 12 gauge, much lower  Scout  Tikka T3, Savage 10 handling
  Glock Walther PPQ 9 mm    Luger  Bersa .380 + Carl Gustav 9 mm    Desert Eagle  1911 .45 + 12 gauge, lower
  M4A1  AR-15 5.56          suppressed  real suppressed 9 mm and .300 Blackout
"""
import json, re, subprocess, sys
import numpy as np
from scipy import signal
SR = 44100
SRC = sys.argv[1].rstrip('/') + '/'


def load(name):
    ext = '.wav' if re.match(r'^[A-Z]_\d+$', name) else '.flac'
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', SRC + name + ext, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).astype(float)


def hit(name, seconds, rate=1.0, nth=0, lead=0.006):
    """Cut from the nth loud moment of a recording, played at a different speed (lower = bigger)."""
    a = load(name)
    step = SR // 200
    e = np.sqrt(np.mean(a[:len(a) // step * step].reshape(-1, step) ** 2, 1))
    loud, starts, last = e > e.max() * 0.12, [], -99
    for i, v in enumerate(loud):
        if v and i - last > 40:
            starts.append(i)
        if v:
            last = i
    at = starts[min(nth, len(starts) - 1)] * step
    a = a[max(0, int(at - lead * SR)):int(at + seconds * rate * SR)]
    if rate != 1.0:
        a = np.interp(np.arange(0, len(a) - 1, rate), np.arange(len(a)), a)
    return a / (np.abs(a).max() + 1e-9)


def band(a, lo=None, hi=None, order=2):
    kind, f = ('bandpass', [lo, hi]) if lo and hi else ('highpass', lo) if lo else ('lowpass', hi)
    return signal.sosfilt(signal.butter(order, f, kind, fs=SR, output='sos'), a)


def mix(seconds, *layers):
    """Layers are (sound, level, delay)."""
    out = np.zeros(int(seconds * SR))
    for a, level, delay in layers:
        d = int(delay * SR)
        n = min(len(a), len(out) - d)
        out[d:d + n] += a[:n] * level
    return out


def finish(a, drive=1.0, fade=0.25, peak=0.92):
    a = np.tanh(a / (np.abs(a).max() + 1e-9) * drive)
    n = int(len(a) * fade)
    a[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    a[:40] *= np.linspace(0, 1, 40)
    return a / np.abs(a).max() * peak


def thump(hz, seconds, drop=0.5):
    t = np.arange(int(seconds * SR)) / SR
    return np.sin(2 * np.pi * hz * (t - drop * t * t / seconds / 2)) * np.exp(-t * 5 / seconds) * np.minimum(1, t * 300)


def shot(seconds, near, far, rate, tail=0.55, bass=None, extra=(), drive=1.6, floor=60, bite=1.2):
    """Close recording plus the distant echo. Headset speakers are small, so the weight is moved up to where
    they can play it: lows under `floor` go, and the crack between 700 Hz and 6 kHz is lifted by `bite`."""
    n = hit(near, seconds, rate)
    n = band(n, floor)
    n = n + band(n, 180, 700, 1) * bite * 0.7 + band(n, 700, 6000, 1) * bite
    n /= np.abs(n).max()
    layers = [(n, 1.0, 0), (band(hit(far, seconds, rate), 60, 5200), tail, 0.018), *extra]
    if bass:
        layers.append((thump(*bass[:2]), bass[2], 0.002))
    return finish(mix(seconds, *layers), drive, 0.5)


def part(name, seconds=0.45, rate=1.0, nth=0, skip=0.0):
    return finish(band(hit(name, seconds + skip, rate, nth, 0.012)[int(skip * SR):], 90), 1.15, 0.35)


def pair(a, b, gap, rate=1.0, seconds=0.7):
    return finish(band(mix(seconds, (hit(a, 0.4, rate), 0.8, 0), (hit(b, 0.5, rate), 1.0, gap)), 90), 1.15, 0.3)


quiet = lambda name, seconds, rate, nth=0, hi=7500: finish(band(hit(name, seconds, rate, nth), 70, hi), 1.3, 0.55)
spring, tikka, mosin = 'springfield-1917-3006-', 'tikka-', 'mosin-nagant-'

CLIPS = {
    # shots: every gun its own recording
    '0shot': shot(2.8, spring + 'near-1', spring + 'mid-1', 0.84, 0.7, (62, 0.4, 0.22), drive=2.4, floor=70, bite=2.4),
    '1shot': shot(2.1, mosin + 'near-1', mosin + 'mid-1', 1.0, 0.6, (84, 0.25, 0.15), drive=1.8, floor=75, bite=0.9),
    '2shot': shot(3.3, spring + 'near-2', spring + 'mid-1', 0.62, 0.8, (48, 0.7, 0.35), [(band(hit('model-12-near-1', 3.3, 0.66), 70), 0.7, 0.0)], 3.2, 55, 2.6),
    '3shot': shot(1.7, tikka + 'near-1', tikka + 'mid-1', 1.1, 0.5, None, drive=1.9, floor=110, bite=2.0),
    '4shot': shot(0.95, 'walther-ppq-near-1', 'walther-ppq-mid-1', 1.02, 0.4, (130, 0.1, 0.15), drive=1.5),
    '5shot': shot(0.95, 'bersa-near-1', 'bersa-mid-1', 0.92, 0.35, (110, 0.12, 0.2), [(hit('carl-gustav-m45-near-1', 0.9, 1.05), 0.5, 0.001)], 1.5),
    '6shot': shot(1.7, '1911-45-near-1', '1911-45-mid-2', 0.7, 0.5, (70, 0.3, 0.22), [(band(hit('model-12-near-2', 1.3, 0.9), 90), 0.5, 0.0)], 2.6, 80, 1.8),
    '7shot': shot(1.25, 'ar-15-near-1', 'ar-15-mid-1', 1.0, 0.45, (95, 0.14, 0.2), drive=1.7),
    '7shotb': shot(1.25, 'ar-15-near-2', 'ar-15-mid-2', 1.02, 0.45, (95, 0.14, 0.2), drive=1.7),
    # suppressed
    '0quiet': quiet('T_28', 0.75, 0.8), '1quiet': quiet('T_30', 0.6, 0.97), '2quiet': quiet('T_28', 1.0, 0.6, 2, 5200), '3quiet': quiet('T_30', 0.5, 1.15, 1),
    '4quiet': quiet('X_42', 0.45, 1.0), '5quiet': quiet('X_44', 0.45, 1.1, 1), '6quiet': quiet('X_42', 0.6, 0.7, 1, 6000), '7quiet': quiet('T_28', 0.42, 1.12, 2),
    # magazine in, magazine out, action back, action home, dry fire
    '0in': part('W_4', 0.5, 0.92), '0out': part('W_5', 0.45, 0.92), '0up': part('W_6', 0.25, 0.92), '0back': part('W_9', 0.4, 0.92), '0home': pair('W_12', 'T_6', 0.17, 0.92), '0dry': part('W_13', 0.3, 0.92),
    '1in': part('C_10', 0.5, 1.0, 0, 0.06), '1out': part('C_11', 0.45), '1back': part('C_12', 0.35), '1home': part('C_13', 0.4), '1dry': part('C_7', 0.3),
    '2in': part('C_10', 0.65, 0.66, 0, 0.1), '2out': part('C_11', 0.6, 0.66), '2up': part('B_1', 0.35, 0.74), '2back': part('B_3', 0.55, 0.74), '2home': pair('B_5', 'B_6', 0.24, 0.74, 0.95), '2dry': part('B_9', 0.4, 0.78),
    '3in': part('W_2', 0.45, 1.12), '3out': part('W_3', 0.45, 1.1), '3up': part('T_1', 0.25, 1.1), '3back': part('T_3', 0.35, 1.1), '3home': pair('T_5', 'T_6', 0.14, 1.12, 0.6), '3dry': part('T_7', 0.3, 1.1),
    '4in': part('X_4', 0.45), '4out': part('X_3', 0.4), '4back': part('X_8', 0.35), '4home': part('X_11', 0.35), '4dry': part('X_18', 0.25),
    '5in': part('F_4', 0.45, 0.95), '5out': part('F_3', 0.4, 0.95), '5back': part('F_8', 0.4, 1.06), '5home': part('F_11', 0.4, 1.1), '5dry': part('F_23', 0.3),
    '6in': part('A_4', 0.5, 0.86), '6out': part('A_3', 0.45, 0.86), '6back': part('A_8', 0.45, 0.82), '6home': part('A_11', 0.45, 0.8), '6dry': part('A_19', 0.3, 0.88),
    '7in': part('D_4', 0.55), '7out': part('D_3', 0.45, 1.0, 1), '7back': part('D_9', 0.4), '7home': part('D_13', 0.4, 1.0, 1), '7dry': part('D_16', 0.3),
}

if __name__ == '__main__':
    gap, out, table = np.zeros(int(0.05 * SR)), [], {}
    at = 0
    for name, a in CLIPS.items():
        table[name] = [round(at / SR, 4), round(len(a) / SR, 4)]
        out += [a, gap]
        at += len(a) + len(gap)
    pcm = (np.concatenate(out) * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '4', 'guns.ogg'], input=pcm, check=True)
    rows = ',\n  '.join(', '.join("'%s': [%s, %s]" % (k, *v) for k, v in table.items() if k[0] == str(i)) for i in range(8))
    text = open('audio.js').read()
    text = re.sub(r'const GUN_CLIPS = \{.*?\n\};', lambda _: 'const GUN_CLIPS = {\n  ' + rows + '\n};', text, flags=re.S)
    open('audio.js', 'w').write(text)
    print('%d sounds, %.1f seconds' % (len(table), at / SR))
