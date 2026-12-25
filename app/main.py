import logging
import os
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sarvamai import SarvamAI
from sarvamai.core.api_error import ApiError

from app.sarvam import (
    LANGUAGES,
    TARGETS,
    BadScript,
    NothingHeard,
    build_set,
    read_command,
)

load_dotenv()
log = logging.getLogger("commentary_box")
app = FastAPI(title="Commentary Box")

STATIC = Path(__file__).parent / "static"
MAX_AUDIO_BYTES = 2 * 1024 * 1024


class SetRequest(BaseModel):
    language: Literal[tuple(LANGUAGES)]
    target: Literal[TARGETS]
    best: int = Field(0, ge=0, le=1000)


def get_client():
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not key:
        raise HTTPException(503, "SARVAM_API_KEY is not set. Add it to .env.")
    return SarvamAI(api_subscription_key=key, timeout=40)


def call(work, *args):
    """Run a Sarvam task and turn its failures into messages for the page."""
    client = get_client()
    try:
        return work(client, *args)
    except NothingHeard:
        raise HTTPException(422, "I couldn't hear any speech. Try again.")
    except BadScript:
        raise HTTPException(502, "The commentator lost his notes. Try again.")
    except ApiError as error:
        log.warning("Sarvam API error %s: %s", error.status_code, error.body)
        if error.status_code == 429:
            raise HTTPException(429, "Too many requests. Wait a moment.")
        raise HTTPException(502, f"Sarvam API error ({error.status_code}).")


@app.get("/")
def page():
    return FileResponse(STATIC / "index.html")


@app.get("/api/config")
def config():
    return {
        "languages": {code: name for code, (name, _) in LANGUAGES.items()},
        "targets": TARGETS,
        "key_set": bool(os.environ.get("SARVAM_API_KEY", "").strip()),
    }


@app.post("/api/set")
def new_set(request: SetRequest):
    return {"cues": call(build_set, request.language, request.target, request.best)}


@app.post("/api/command")
def command(audio: UploadFile = File(...)):
    data = audio.file.read(MAX_AUDIO_BYTES + 1)
    if not data:
        raise HTTPException(400, "The recording is empty.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "The recording is too long.")
    # Browsers send "audio/webm;codecs=opus"; the API wants the bare type.
    kind = (audio.content_type or "audio/webm").split(";")[0]
    return call(read_command, data, audio.filename or "command.webm", kind)


app.mount("/static", StaticFiles(directory=STATIC), name="static")
