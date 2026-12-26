import logging
import os
from pathlib import Path
from typing import Literal

import redis
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sarvamai import SarvamAI
from sarvamai.core.api_error import ApiError

from app.limits import take
from app.sarvam import (
    FRIEND_LANGUAGES,
    LANGUAGES,
    TARGETS,
    BadScript,
    NothingHeard,
    build_set,
    interview,
    match_report,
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


class ReportRequest(SetRequest):
    friend: Literal[tuple(FRIEND_LANGUAGES)]


def get_client():
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not key:
        raise HTTPException(503, "SARVAM_API_KEY is not set. Add it to .env.")
    return SarvamAI(api_subscription_key=key, timeout=40)


def call(kind, work, *args):
    """Run a Sarvam task within the daily limit, with messages for the page."""
    client = get_client()
    try:
        allowed = take(kind)
    except redis.RedisError as error:
        log.error("Cannot check the daily limit: %s", error)
        raise HTTPException(503, "The commentator is unavailable. Try again soon.")
    if not allowed:
        raise HTTPException(429, "The commentator is done for today. Come back tomorrow!")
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
        if error.status_code == 402:
            raise HTTPException(503, "The commentator is out of credits.")
        raise HTTPException(502, f"Sarvam API error ({error.status_code}).")


@app.get("/")
def page():
    return FileResponse(STATIC / "index.html")


@app.get("/api/config")
def config():
    return {
        "languages": {code: name for code, (name, _) in LANGUAGES.items()},
        "friend_languages": FRIEND_LANGUAGES,
        "targets": TARGETS,
        "key_set": bool(os.environ.get("SARVAM_API_KEY", "").strip()),
    }


@app.post("/api/set")
def new_set(request: SetRequest):
    return {"cues": call("sets", build_set, request.language, request.target, request.best)}


@app.post("/api/report")
def report(request: ReportRequest):
    return call(
        "reports", match_report, request.language, request.friend, request.target, request.best
    )


def recording(audio):
    """Check an upload and return what Saaras needs: bytes, name, type."""
    data = audio.file.read(MAX_AUDIO_BYTES + 1)
    if not data:
        raise HTTPException(400, "The recording is empty.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "The recording is too long.")
    # Browsers send "audio/webm;codecs=opus"; the API wants the bare type.
    kind = (audio.content_type or "audio/webm").split(";")[0]
    return data, audio.filename or "speech.webm", kind


@app.post("/api/command")
def command(audio: UploadFile = File(...)):
    return call("commands", read_command, *recording(audio))


@app.post("/api/interview")
def answer(
    audio: UploadFile = File(...),
    language: Literal[tuple(LANGUAGES)] = Form(...),
    reps: Literal[tuple(map(str, TARGETS))] = Form(...),
    question: str = Form(..., min_length=1, max_length=300),
):
    return call("interviews", interview, language, reps, question, *recording(audio))


app.mount("/static", StaticFiles(directory=STATIC), name="static")
