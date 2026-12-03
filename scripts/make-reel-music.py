"""Generate Studio's three original instrumental loops and two reaction sounds."""
import math
import shutil
import subprocess
import sys
import tempfile
import wave
from array import array
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "media-worker" / "music"
RATE = 22050
TAU = 2 * math.pi
TRACKS = {
    "keys": (76, [[50, 53, 57, 60], [46, 50, 53, 57], [48, 52, 55, 59], [45, 48, 52, 55]]),
    "guitar": (84, [[55, 59, 62, 66], [52, 55, 59, 62], [48, 52, 55, 59], [50, 54, 57, 60]]),
    "clouds": (62, [[53, 57, 60, 64], [50, 53, 57, 60], [46, 50, 53, 57], [48, 52, 55, 60]]),
}

def note(t, pitch, decay, attack):
    phase = TAU * 440 * 2 ** ((pitch - 69) / 12) * t
    return min(1, t / attack) * math.exp(-t / decay) * (math.sin(phase) + .18 * math.sin(2 * phase))

def song(name, bpm, chords):
    beat = 60 / bpm
    duration = 16 * beat
    for i in range(round(duration * RATE)):
        t = i / RATE
        bar = int(t / (4 * beat))
        chord = chords[min(bar, 3)]
        local = t % (4 * beat)
        step = int(local / (beat / 2))
        if name == "guitar":
            at = local % (beat / 2)
            value = .35 * note(at, chord[step % 4] + (12 if step % 3 == 0 else 0), .26, .007)
        else:
            value = sum(note(local, p, 1.5 if name == "keys" else 4, .02 if name == "keys" else .4) for p in chord) * .09
            if name == "keys":
                value += .15 * note(local % beat, chord[(step // 2) % 4]+12, .22, .012)
        value += .19 * note(local % (2 * beat), chord[0]-12, .7, .025)
        yield value * min(1, t/.035, (duration-t)/.13)

def hit(name):
    for i in range(int(.53 * RATE)):
        t = i / RATE
        if name == "laugh":
            pulse = t % .15
            value = math.sin(TAU * (470*t + 28*math.sin(13*t))) * math.exp(-pulse*24) * min(1, pulse/.012)
        else:
            value = math.sin(TAU*(300*t+400*t*t)) * math.exp(-5*t)
        yield .42 * value * min(1, t/.012, max(0,.53-t)/.06)

def main():
    binary = sys.argv[1] if len(sys.argv)>1 else shutil.which("ffmpeg")
    DEST.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "sound.wav"
        for name in [*TRACKS, "laugh", "shock"]:
            samples = song(name,*TRACKS[name]) if name in TRACKS else hit(name)
            with wave.open(str(path),"wb") as out:
                out.setparams((1,2,RATE,0,"NONE","not compressed"))
                out.writeframes(array("h",(round(v*26000) for v in samples)).tobytes())
            subprocess.run([binary,"-v","error","-y","-i",str(path),"-map_metadata","-1","-codec:a","libmp3lame","-b:a","64k",str(DEST/(name+".mp3"))],check=True)

if __name__ == "__main__":
    main()
