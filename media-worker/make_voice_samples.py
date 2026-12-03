"""Generate the short audition clips from the same offline presets used for Reels."""
import argparse
from hashlib import sha256
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from speech import voice_engine

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ffmpeg", default="ffmpeg")
    args = parser.parse_args()
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    bank = voice_engine()
    folder = Path(__file__).resolve().parent / "voice-samples"
    folder.mkdir(exist_ok=True)
    with TemporaryDirectory() as tmp:
        wav = Path(tmp) / "sample.wav"
        for _, name in bank.list_preset_voices():
            sample = folder / (sha256(name.encode()).hexdigest() + ".mp3")
            bank.save(bank.infer("Xin chào, mình sẽ đọc bình luận này nhé.", voice=name), str(wav))
            subprocess.run([args.ffmpeg, "-v", "error", "-y", "-i", str(wav),
                            "-codec:a", "libmp3lame", "-b:a", "48k", str(sample)], check=True)
