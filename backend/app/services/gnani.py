"""Gnani REST speech client. Audio and transcripts stay in memory for a single request."""
import io
import wave
from typing import Literal, get_args

import httpx
from fastapi import HTTPException

from ..config import settings

Language = Literal["en-IN", "hi-IN", "mr-IN", "bn-IN", "gu-IN", "pa-IN", "ta-IN", "te-IN", "kn-IN", "ml-IN"]
LANGUAGES = get_args(Language)
SAMPLE_RATE = 16_000
MAX_BYTES = 20 * SAMPLE_RATE * 2
API = "https://api.vachana.ai"


def call(path: str, **options) -> httpx.Response:
    key = settings.gnani_api_key.get_secret_value().strip()
    if not key:
        raise HTTPException(503, "Gnani speech is not configured. Use text or the on-screen buttons.")
    try:
        result = httpx.post(API + path, headers={"X-API-Key-ID": key}, follow_redirects=False,
                            timeout=httpx.Timeout(20, connect=5), **options)
        result.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(502, "Speech service unavailable. Try again or use text.") from None
    return result


def transcribe(pcm: bytes, language: Language | None):
    if not 3200 <= len(pcm) <= MAX_BYTES or len(pcm) % 2:
        raise HTTPException(422, "Invalid recording. Try speaking again.")
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(SAMPLE_RATE)
        audio.writeframes(pcm)
    response = call("/stt/v3", files={"audio_file": ("speech.wav", buffer.getvalue(), "audio/wav")},
                    data={"model": "prisma-v3.0", "language_code": language or "indic-auto"})
    try:
        result = response.json()
    except ValueError:
        result = None
    if not isinstance(result, dict) or result.get("success") is False:
        raise HTTPException(502, "Speech service returned an invalid transcript.")
    text = result.get("transcript")
    if result.get("truncated") or not isinstance(text, str) or not 1 <= len(text.strip()) <= 250:
        raise HTTPException(422, "Please repeat one short request.")
    # A short follow-up like “OK” can be detected as English even during a Hindi order.
    locale = language or result.get("detected_language_code")
    if locale not in LANGUAGES:
        raise HTTPException(422, "Could not identify the language. Please speak a full sentence.")
    return {"text": text.strip(), "language": locale}


def synthesize(text: str, language: Language) -> bytes:
    result = call("/api/v1/tts/inference", json={
        "model": "timbre-v3.0", "voice": "Shivani", "language": language,
        "text": text.replace("<", " ").replace(">", " "),
        "audio_config": {"container": "mp3", "sample_rate": 24000, "bitrate": "64k"},
    })
    if (result.headers.get("content-type", "").split(";")[0] not in ("audio/mpeg", "audio/mp3")
            or not 0 < len(result.content) <= 4_000_000):
        raise HTTPException(502, "Speech service returned invalid audio.")
    return result.content
