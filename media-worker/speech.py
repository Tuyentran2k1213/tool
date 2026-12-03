"""Prepare model caches explicitly. Job invocations use offline inference only."""
import importlib.util
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / ".models"
os.environ["HF_HOME"] = str(CACHE / "hf")
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"
PRESET = "Hải Đăng"
MODEL = "pnnbao-ump/VieNeu-TTS-v3-Turbo"
ASR = "Systran/faster-whisper-base"


def voice_engine():
    from vieneu import Vieneu
    tts = Vieneu(mode="v3turbo", device="cpu", backend="onnx", threads=2, backbone_repo=MODEL)
    if PRESET not in {key for _, key in tts.list_preset_voices()}:
        raise RuntimeError("Exact preset Hai Dang is missing")
    return tts


def recognition_engine(offline):
    from faster_whisper import WhisperModel
    return WhisperModel(ASR, device="cpu", compute_type="int8", cpu_threads=2,
                        num_workers=1, local_files_only=offline, download_root=str(CACHE / "asr"))


def ready(cap):
    module = "vieneu" if cap == "tts" else "faster_whisper"
    if importlib.util.find_spec(module) is None or not (CACHE / (cap + ".ready")).is_file():
        return False
    required = [
        "hf/hub/models--pnnbao-ump--VieNeu-TTS-v3-Turbo/snapshots/*/onnx_update/vieneu_backbone_shared.data",
        "hf/hub/models--OpenMOSS-Team--MOSS-Audio-Tokenizer-Nano-ONNX/snapshots/*/moss_audio_tokenizer_decode_shared.data",
    ] if cap == "tts" else ["asr/models--Systran--faster-whisper-base/snapshots/*/model.bin"]
    return all(any(p.is_file() for p in CACHE.glob(pattern)) for pattern in required)


def prepare(cap):
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    if cap == "tts":
        tts = voice_engine()
        # Warm text normalizers and codec, which can load additional resources
        # lazily on the first actual spoken sentence.
        wav = tts.infer("Xin chào Việt Nam.", voice=PRESET)
        if len(wav) < tts.sample_rate // 10:
            raise RuntimeError("TTS smoke output is empty")
    elif cap == "asr":
        recognition_engine(False)
    else:
        raise ValueError("Choose tts or asr")
    (CACHE / (cap+".ready")).write_text("ready\n", encoding="ascii")
    print(f"{cap} ready")


def run(operation):
    raw = sys.stdin.buffer.read(256_001)
    if len(raw) > 256_000:
        raise ValueError("Request too large")
    data = json.loads(raw or b"{}")
    if operation == "status":
        return {"tts": ready("tts"), "asr": ready("asr")}
    if operation == "tts":
        if not ready("tts") or data.get("voice") != "hai_dang":
            raise ValueError("Prepare the exact voice first")
        engine = voice_engine()
        texts = data["texts"]
        if not isinstance(texts,list) or not 0 < len(texts) <= 120 or any(
            not isinstance(t,str) or not t.strip() or len(t)>600 for t in texts
        ):
            raise ValueError("Invalid timed cues")
        durations = []
        speakers = data.get("speakers", [0] * len(texts))
        if len(speakers) != len(texts) or any(type(n) is not int or n < 0 or n > 20 for n in speakers):
            raise ValueError("Invalid speaker indices")
        presets = [key for _, key in engine.list_preset_voices() if key != PRESET]
        # Keep each turn on one real offline preset, including when its text spans pages.
        preferred = ["Trúc Ly", "Thiện Minh", "Thùy Dung", "Quang Sơn", "Ngọc Trân"]
        voices = [PRESET] + [n for n in preferred if n in presets] + [n for n in presets if n not in preferred]
        voices = list(dict.fromkeys(voices))
        if max(speakers) > 0 and len(voices) < 2:
            raise ValueError("Alternating narration requires two offline voices")
        for i, text in enumerate(texts):
            wav = engine.infer(text, voice=voices[speakers[i] % len(voices)])
            seconds = len(wav) / engine.sample_rate
            if not 0 < seconds <= 240:
                raise ValueError("Invalid speech duration")
            engine.save(wav, f"cue-{i}.wav")
            durations.append(seconds)
        return {"durations": durations, "voice": PRESET}
    if operation == "asr":
        if not ready("asr"):
            raise ValueError("Prepare faster-whisper first")
        # speech.wav was decoded from validated local media by the JS worker.
        import wave
        import numpy as np
        with wave.open("speech.wav", "rb") as wav:
            if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, 16000):
                raise ValueError("Expected mono 16 kHz PCM")
            audio = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float32) / 32768
        segments, info = recognition_engine(True).transcribe(
            audio, language=data.get("language"), beam_size=3, vad_filter=True)
        cues = []
        for s in segments:
            text = s.text.strip()
            if not text:
                continue
            if len(cues)>=120 or len(text)>600:
                raise ValueError("Split long recordings before transcribing")
            start = max(cues[-1]["end"] if cues else 0,round(s.start,3))
            end = round(s.end,3)
            if end - start >= .05:
                cues.append({"start":start,"end":end,"text":text})
        return {"cues":cues,"language":info.language}
    raise ValueError("Unknown operation")


if __name__=="__main__":
    if len(sys.argv)==3 and sys.argv[1]=="prepare":
        prepare(sys.argv[2])
    else:
        os.environ["HF_HUB_OFFLINE"]="1"
        os.environ["TRANSFORMERS_OFFLINE"]="1"
        def forbid_network(event, _args):
            if event in {"socket.connect", "socket.sendto", "socket.getaddrinfo"}:
                raise PermissionError("Inference may use only local model caches")
        sys.addaudithook(forbid_network)
        # Keep stdout machine-readable even when an SDK prints startup banners.
        import contextlib
        with contextlib.redirect_stdout(sys.stderr):
            result=run(sys.argv[1])
        print(json.dumps(result,ensure_ascii=True))
