# Cuts the phone recordings in Sounds/ into the clips the game plays, and packs them into packs.ogg.
import subprocess, sys, numpy as np
SRC = sys.argv[1] if len(sys.argv) > 1 else 'Sounds'
RATE = 48000
FILES = {1: 'Dragonov-sounds.mp3', 4: 'Glock-sounds.mp3', 5: 'Luger-sounds.mp3', 6: 'Desert-Eagle-sounds.mp3', 7: 'M4a1-sounds.mp3'}
# gun number (RIFLES order) -> clip name -> [(start, seconds), ...]
CUTS = {
    1: {'shot': [(6.93, 1.2), (8.92, 1.15), (10.09, 1.3), (14.66, 1.75)], 'dry': [(0.18, 0.38)], 'out': [(0.1, 0.5)], 'in': [(0.8, 0.7)], 'back': [(1.77, 0.32)], 'home': [(2.06, 0.4)]},
    4: {'shot': [(5.75, 0.46), (6.77, 0.45), (7.52, 0.45), (15.99, 0.46), (16.73, 0.46)], 'out': [(9.74, 0.19)], 'in': [(9.94, 0.3)], 'back': [(10.30, 0.11)], 'home': [(10.40, 0.3)], 'dry': [(10.73, 0.12)]},
    5: {'out': [(6.82, 0.3)], 'in': [(7.54, 0.5)], 'back': [(8.5, 0.2)], 'home': [(9.5, 0.2)], 'dry': [(10.3, 0.12)]},
    6: {'shot': [(3.77, 1.23), (9.65, 1.3), (12.29, 1.7)], 'out': [(5.33, 0.2)], 'in': [(5.53, 0.3)], 'back': [(5.88, 0.12)], 'home': [(6.0, 0.25)], 'dry': [(6.33, 0.12)]},
    7: {'shot': [(5.98, 0.92), (22.71, 0.39), (12.61, 0.36), (14.62, 0.42), (8.46, 0.4)], 'dry': [(16.31, 0.2)], 'out': [(17.93, 0.24)], 'back': [(19.42, 0.2)], 'home': [(19.56, 0.28)], 'in': [(21.24, 0.36)]},
}
out, table, at = [], {}, 0
for gun, names in CUTS.items():
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', SRC + '/' + FILES[gun], '-f', 'f32le', '-ac', '2', '-ar', str(RATE), '-'], capture_output=True, check=True).stdout
    sound = np.frombuffer(raw, np.float32).reshape(-1, 2)
    for name, takes in names.items():
        for start, seconds in takes:
            clip = sound[int(start * RATE):int((start + seconds) * RATE)].copy()
            shot = name == 'shot'
            if shot:                       # start right on the bang
                loud = np.nonzero(np.abs(clip).max(1) > np.abs(clip).max() * 0.12)[0]
                if len(loud):
                    clip = clip[max(0, loud[0] - int(0.003 * RATE)):]
            clip *= (0.95 if shot else 0.6) / max(1e-6, np.abs(clip).max())
            a, b = int(0.002 * RATE), min(len(clip) // 2, int((0.12 if shot else 0.02) * RATE))
            clip[:a] *= np.linspace(0, 1, a)[:, None]
            clip[-b:] *= np.linspace(1, 0, b)[:, None]
            table.setdefault(str(gun) + name, []).append([round(at / RATE, 4), round(len(clip) / RATE, 4)])
            gap = np.zeros((int(0.05 * RATE), 2), np.float32)
            out += [clip, gap]
            at += len(clip) + len(gap)
data = np.concatenate(out).astype(np.float32)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(RATE), '-i', '-', '-c:a', 'libvorbis', '-q:a', '5', 'packs.ogg'], input=data.tobytes(), check=True)
print('const PACK_CLIPS = {')
print(',\n'.join("  '%s': %s" % (k, v) for k, v in table.items()))
print('};')
