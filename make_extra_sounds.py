"""Builds extra.ogg (M249 and MCX Spear) from the recordings already in guns.ogg, and writes their table into audio.js.
No recordings of these two guns exist in the project: each sound is other real recordings, re-pitched and layered.
Run:  python make_extra_sounds.py   (needs numpy, scipy and ffmpeg)"""
import json, re, subprocess
import numpy as np
from scipy import signal
SR = 44100
text = open('audio.js').read()
clips = {k: (float(a), float(b)) for k, a, b in re.findall(r"'(\d\w+)': \[([\d.]+), ([\d.]+)\]", re.search(r'const GUN_CLIPS = \{.*?\n\};', text, re.S).group(0))}
guns = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', 'guns.ogg', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float)


def cut(name, rate=1.0):
    at, length = clips[name]
    a = guns[int(at * SR):int((at + length) * SR)]
    return np.interp(np.arange(0, len(a) - 1, rate), np.arange(len(a)), a)


def mix(*layers):
    """(sound, level, delay)"""
    out = np.zeros(max(len(a) + int(d * SR) for a, _, d in layers))
    for a, level, delay in layers:
        d = int(delay * SR)
        out[d:d + len(a)] += a * level
    return out


def band(a, f, kind):
    return signal.sosfilt(signal.butter(2, f, kind, fs=SR, output='sos'), a)


def thump(hz, seconds=0.22):
    t = np.arange(int(seconds * SR)) / SR
    return np.sin(2 * np.pi * hz * (t - t * t / seconds / 4)) * np.exp(-t * 22) * np.minimum(1, t * 300)


def finish(a, drive=1.0, peak=0.92):
    a = np.tanh(a / (np.abs(a).max() + 1e-9) * drive)
    n = int(len(a) * 0.3)
    a[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return a / np.abs(a).max() * peak


def rattle(n, gap, rate):          # the links of a belt knocking together
    return mix(*[(cut('4dry', rate * (1 + 0.07 * ((k * 5) % 4))), 0.35 + 0.1 * (k % 3), k * gap * (1 + 0.25 * (k % 2))) for k in range(n)])


def m249_shot(rate):
    return finish(mix((cut('7shot', rate), 0.8, 0), (band(cut('1shot', 0.9), 900, 'lowpass')[:int(1.1 * SR)], 0.7, 0), (thump(88), 0.45, 0), (cut('4dry', 0.7), 0.25, 0.045)), 2.1)


def spear_shot(rate):
    return finish(mix((cut('7shot', 0.82 * rate), 0.9, 0), (band(cut('6shot', 1.15 * rate), 500, 'highpass'), 0.55, 0), (thump(68, 0.3), 0.55, 0.002)), 2.3)


out = {
    '8shot': [m249_shot(0.93), m249_shot(0.9), m249_shot(0.965)],
    '8quiet': [finish(mix((cut('7quiet', 0.86), 1, 0), (cut('4dry', 0.75), 0.3, 0.04)))],
    '8out': [finish(mix((cut('2out', 1.1), 1, 0), (rattle(5, 0.055, 0.9), 0.8, 0.12)))],
    '8in': [finish(mix((rattle(4, 0.05, 1.0), 0.7, 0), (cut('2in', 1.12), 1, 0.1), (rattle(3, 0.06, 1.15), 0.5, 0.45)))],
    '8back': [finish(mix((cut('2back', 1.18), 1, 0), (rattle(3, 0.07, 1.2), 0.35, 0.08)))],
    '8home': [finish(cut('2home', 1.15))],
    '8dry': [finish(cut('2dry', 1.2), peak=0.7)],
    '9shot': [spear_shot(1.0), spear_shot(0.97), spear_shot(1.035)],
    '9quiet': [finish(mix((cut('3quiet', 0.8), 1, 0), (cut('7quiet', 0.9), 0.6, 0)))],
    '9out': [finish(cut('1out', 1.12))],
    '9in': [finish(mix((cut('1in', 0.94), 1, 0), (cut('7in', 0.9), 0.5, 0.06)))],
    '9back': [finish(cut('7back', 0.84))],
    '9home': [finish(mix((cut('7home', 0.86), 1, 0), (cut('1home', 1.05), 0.6, 0.01)))],
    '9dry': [finish(cut('7dry', 0.82), peak=0.7)],
}
gap, pcm, table, at = np.zeros(int(0.05 * SR)), [], {}, 0
for name, takes in out.items():
    table[name] = []
    for a in takes:
        table[name].append([round(at / SR, 4), round(len(a) / SR, 4)])
        pcm += [a, gap]
        at += len(a) + len(gap)
raw = (np.concatenate(pcm) * 32767).astype('<i2').tobytes()
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '4', 'extra.ogg'], input=raw, check=True)
rows = ',\n  '.join("'%s': %s" % (k, json.dumps(v)) for k, v in table.items())
new = re.sub(r'const EXTRA_CLIPS = \{.*?\};', lambda _: 'const EXTRA_CLIPS = {\n  ' + rows + '\n};', open('audio.js', newline='').read(), count=1, flags=re.S)
open('audio.js', 'w', newline='').write(new)
print('%d sounds, %.1f seconds' % (sum(map(len, out.values())), at / SR))
