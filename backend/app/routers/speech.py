from collections import deque
from threading import Lock
from time import monotonic
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, StringConstraints
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..access import CUSTOMER, SELLER, SessionIdentity
from ..database import get_db
from ..services import gnani

router = APIRouter(prefix="/api/v1/assistant")
# Bound paid requests per account per API process, including failed provider calls.
_recent: dict[int, deque] = {}
_lock = Lock()


def authorize(identity: SessionIdentity, db: Session = Depends(get_db)):
    account, session = identity
    if session.channel != "mobile" or account.role not in (CUSTOMER, SELLER):
        raise HTTPException(403, "Sign in on mobile.")
    with _lock:
        now = monotonic()
        for key in list(_recent):
            if _recent[key][-1] <= now - 60:
                del _recent[key]
        calls = _recent.setdefault(account.id, deque())
        while calls and calls[0] <= now - 60:
            calls.popleft()
        if len(calls) >= 40:
            raise HTTPException(429, "Too many speech requests. Please wait a minute.")
        calls.append(now)
    db.rollback()  # Release the authentication connection before waiting for speech.


@router.post("/transcribe", dependencies=[Depends(authorize)])
async def transcribe(request: Request, response: Response, language: gnani.Language | None = None):
    """One clip of mono 16 kHz signed little-endian PCM16, at most 20 seconds."""
    if request.headers.get("content-type", "").split(";")[0] != "application/octet-stream":
        raise HTTPException(415, "Send PCM audio as application/octet-stream.")
    pcm = bytearray()
    async for chunk in request.stream():
        if len(pcm) + len(chunk) > gnani.MAX_BYTES:
            raise HTTPException(413, "Speak for up to 20 seconds at a time.")
        pcm.extend(chunk)
    response.headers["Cache-Control"] = "no-store"
    return await run_in_threadpool(gnani.transcribe, bytes(pcm), language)


class Utterance(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1200)]
    language: gnani.Language


@router.post("/speak", dependencies=[Depends(authorize)])
def speak(payload: Utterance):
    audio = gnani.synthesize(payload.text, payload.language)
    return Response(audio, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})
