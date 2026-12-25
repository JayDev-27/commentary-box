import json
import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sarvamai import SarvamAI
from sarvamai.core.api_error import ApiError

from app.sarvam import NothingHeard, run_turn

load_dotenv()
log = logging.getLogger("commentary_box")
app = FastAPI(title="Commentary Box")

PAGE = Path(__file__).parent / "static" / "index.html"
MAX_AUDIO_BYTES = 5 * 1024 * 1024
MAX_HISTORY = 8


def get_client():
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not key:
        raise HTTPException(503, "SARVAM_API_KEY is not set. Add it to .env.")
    return SarvamAI(api_subscription_key=key, timeout=40)


def clean_history(raw):
    """Keep only recent user and assistant text. The browser sends this."""
    try:
        items = json.loads(raw)
    except ValueError:
        raise HTTPException(400, "history must be JSON")
    if not isinstance(items, list):
        raise HTTPException(400, "history must be a list")
    return [
        {"role": item["role"], "content": item["content"][:1000]}
        for item in items[-MAX_HISTORY:]
        if isinstance(item, dict)
        and item.get("role") in ("user", "assistant")
        and isinstance(item.get("content"), str)
    ]


@app.get("/")
def page():
    return FileResponse(PAGE)


@app.get("/api/health")
def health():
    return {"ok": True, "key_set": bool(os.environ.get("SARVAM_API_KEY", "").strip())}


@app.post("/api/turn")
def turn(audio: UploadFile = File(...), history: str = Form("[]")):
    past = clean_history(history)
    data = audio.file.read(MAX_AUDIO_BYTES + 1)
    if not data:
        raise HTTPException(400, "The recording is empty.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "The recording is too long.")
    # Browsers send "audio/webm;codecs=opus"; the API wants the bare type.
    content_type = (audio.content_type or "audio/webm").split(";")[0]
    try:
        return run_turn(
            get_client(), data, audio.filename or "turn.webm", content_type, past
        )
    except NothingHeard:
        raise HTTPException(422, "I couldn't hear any speech. Try again.")
    except ApiError as error:
        log.warning("Sarvam API error %s: %s", error.status_code, error.body)
        if error.status_code == 429:
            raise HTTPException(429, "Too many requests. Wait a moment.")
        raise HTTPException(502, f"Sarvam API error ({error.status_code}).")
