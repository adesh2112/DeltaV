import argparse
import json
import os
import subprocess
import sys
import wave

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")


def load_audio_float32(audio_path: str, ffmpeg_bin: str | None):
    import numpy as np

    if ffmpeg_bin:
        proc = subprocess.run(
            [
                ffmpeg_bin,
                "-nostdin",
                "-threads",
                "0",
                "-i",
                audio_path,
                "-f",
                "f32le",
                "-acodec",
                "pcm_f32le",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-",
            ],
            capture_output=True,
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f"FFmpeg audio decode failed: {proc.stderr.decode('utf-8', 'ignore')[:240]}"
            )
        return np.frombuffer(proc.stdout, dtype=np.float32)

    if audio_path.lower().endswith(".wav"):
        with wave.open(audio_path, "rb") as wf:
            n_channels = wf.getnchannels()
            sample_width = wf.getsampwidth()
            sample_rate = wf.getframerate()
            raw = wf.readframes(wf.getnframes())
        if sample_width != 2:
            raise RuntimeError("Pass --ffmpeg for non-16-bit PCM WAV decoding.")
        pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        if n_channels > 1:
            pcm = pcm.reshape(-1, n_channels).mean(axis=1)
        if sample_rate != 16000 and len(pcm) > 0:
            ratio = 16000.0 / float(sample_rate)
            x_old = np.linspace(0, len(pcm) - 1, num=len(pcm))
            x_new = np.linspace(0, len(pcm) - 1, num=max(1, int(len(pcm) * ratio)))
            pcm = np.interp(x_new, x_old, pcm).astype(np.float32)
        return pcm

    raise RuntimeError("Pass --ffmpeg to decode compressed audio formats.")


def main():
    parser = argparse.ArgumentParser(description="DeltaV local Whisper transcription runner")
    parser.add_argument("--audio", required=True, help="Path to extracted audio file")
    parser.add_argument("--language", default="auto", help="Language hint (auto, en, hi, mr, hi-en, etc.)")
    parser.add_argument("--model", default="base", help="Whisper model size (tiny, base, small)")
    parser.add_argument("--ffmpeg", default=None, help="Path to ffmpeg binary for PCM decoding")
    args = parser.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        sys.stderr.write(f"faster-whisper is not installed: {exc}\n")
        sys.exit(2)

    if not os.path.exists(args.audio):
        sys.stderr.write(f"Audio file not found: {args.audio}\n")
        sys.exit(3)

    audio_data = load_audio_float32(args.audio, args.ffmpeg)

    cpu_threads = max(1, min(4, os.cpu_count() or 2))
    model = WhisperModel(
        args.model,
        device="cpu",
        compute_type="int8",
        cpu_threads=cpu_threads,
    )

    lang = (args.language or "auto").strip().lower()
    transcribe_kwargs = {
        "word_timestamps": True,
        "vad_filter": True,
        "beam_size": 3,
    }

    if lang == "hi-en":
        transcribe_kwargs["task"] = "transcribe"
        transcribe_kwargs["language"] = "en"
        transcribe_kwargs["initial_prompt"] = (
            "Indian creator speaking Hinglish: namaste dosto, bahut accha video, subscribe zaroor karein."
        )
    elif lang == "hi":
        transcribe_kwargs["task"] = "transcribe"
        transcribe_kwargs["language"] = "hi"
        transcribe_kwargs["initial_prompt"] = (
            "यह हिंदी भाषा का वीडियो है। देवनागरी लिपि में लिखें: नमस्ते दोस्तों, डेल्टा वी स्टूडियो में आपका स्वागत है।"
        )
    elif lang == "mr":
        transcribe_kwargs["task"] = "transcribe"
        transcribe_kwargs["language"] = "mr"
        transcribe_kwargs["initial_prompt"] = (
            "हा मराठी भाषेतील व्हिडिओ आहे. देवनागरी लिपीत लिहा: नमस्कार मित्रांनो, डेल्टा व्ही स्टुडिओमध्ये तुमचे स्वागत आहे."
        )
    elif lang != "auto" and lang:
        transcribe_kwargs["task"] = "transcribe"
        transcribe_kwargs["language"] = lang[:5]
    else:
        transcribe_kwargs["task"] = "transcribe"
        transcribe_kwargs["initial_prompt"] = (
            "Accurate punctuation for English, Hindi (देवनागरी), Marathi (मराठी), and Hinglish speech."
        )

    raw_segments, info = model.transcribe(audio_data, **transcribe_kwargs)
    segments = []
    full_parts = []
    for seg in raw_segments:
        text = (seg.text or "").strip()
        if not text:
            continue
        start_t = max(0.0, round(float(seg.start), 2))
        end_t = max(start_t + 0.2, round(float(seg.end), 2))
        words = []
        if seg.words:
            for w in seg.words:
                wt = (w.word or "").strip()
                if wt:
                    words.append({
                        "word": wt,
                        "start": max(0.0, round(float(w.start), 2)),
                        "end": max(round(float(w.end), 2), round(float(w.start), 2)),
                    })
        segments.append({
            "startTime": start_t,
            "endTime": end_t,
            "text": text,
            "words": words if words else None,
        })
        full_parts.append(text)

    detected = lang if lang == "hi-en" else (getattr(info, "language", None) or "en")
    payload = {
        "detectedLanguage": detected,
        "fullText": " ".join(full_parts).strip(),
        "segments": [
            {k: v for k, v in s.items() if v is not None} for s in segments
        ],
    }
    sys.stdout.buffer.write(json.dumps(payload, ensure_ascii=False).encode("utf-8"))


if __name__ == "__main__":
    main()
