import json
from urllib.parse import quote
from urllib.request import Request, urlopen

from ..config import settings


def generate_json(prompt: str, parts: list[dict], *, timeout: int) -> dict:
    payload = {
        "systemInstruction": {"parts": [{"text": prompt}]},
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
    }
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{quote(settings.gemini_model, safe='')}:generateContent"
    )
    request = Request(url, data=json.dumps(payload).encode("utf-8"),
                      headers={"Content-Type": "application/json", "x-goog-api-key": settings.gemini_api_key},
                      method="POST")
    try:
        with urlopen(request, timeout=timeout) as response:
            result = json.loads(response.read())
        response_parts = result["candidates"][0]["content"]["parts"]
        raw = "".join(part["text"] for part in response_parts if not part.get("thought") and isinstance(part.get("text"), str))
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return parsed
    except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError):
        pass
    raise RuntimeError("Gemini returned no usable result.")
