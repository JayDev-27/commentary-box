import asyncio
import io
import logging
import os
import wave
from pathlib import Path
from typing import List, Literal, Optional

import httpx
import redis
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Request, Response, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator
from sarvam_managed_agents import APIError as AgentError
from sarvam_managed_agents import APIConnectionError, SarvamManagedAgents
from sarvamai import AsyncSarvamAI, SarvamAI
from sarvamai.core.api_error import ApiError
from starlette.exceptions import HTTPException as AnyHTTPException

from app.awake import stay_awake
from app.coach import NoSuchPlan, change_week, plan_week
from app.limits import give_back, take
from app.sarvam import (
    EXERCISES,
    LANGUAGES,
    LIMITS,
    MAX_TARGET,
    TARGETS,
    BadScript,
    NothingHeard,
    NotInPlan,
    build_set,
    call_link,
    diary_note,
    follow,
    interview,
    match_report,
    read_command,
    read_plan,
    review,
)

load_dotenv()
log = logging.getLogger("commentary_box")
app = FastAPI(title="Commentary Box", lifespan=stay_awake)

STATIC = Path(__file__).parent / "static"
MAX_AUDIO_BYTES = 2 * 1024 * 1024
READING_SECONDS = 25  # longest reading to follow; the page stops recording at 20
MAX_PLAN_BYTES = 5 * 1024 * 1024
# How each kind of plan file starts. Browsers can label a file wrongly.
PLAN_TYPES = {b"\xff\xd8\xff": "image/jpeg", b"\x89PNG": "image/png", b"%PDF": "application/pdf"}


Exercise = Literal[tuple(EXERCISES)]


class SetRequest(BaseModel):
    exercise: Exercise = "squats"
    language: Literal[tuple(LANGUAGES)]
    target: int
    best: int = Field(0, ge=0, le=1000)

    @model_validator(mode="after")
    def in_range(self):
        fewest, most = LIMITS[self.exercise]
        if not fewest <= self.target <= most:
            raise ValueError(f"target must be {fewest} to {most}")
        return self


class ReportRequest(SetRequest):
    friend: Literal[tuple(LANGUAGES)]
    watched: bool = False  # our 3D athlete did the set, not the player


class Squat(BaseModel):
    angle: float = Field(ge=0, le=180)
    seconds: float = Field(ge=0, le=600)
    counted: bool


class ReviewRequest(BaseModel):
    exercise: Exercise = "squats"
    language: Literal[tuple(LANGUAGES)]
    squats: List[Squat] = Field(min_length=1, max_length=60)


class Best(BaseModel):
    """The player's longest set of each exercise, 0 for none yet."""

    squats: int = Field(0, ge=0, le=1000)
    pushups: int = Field(0, ge=0, le=1000)


class DayDone(BaseModel):
    exercise: Literal[tuple(EXERCISES) + ("rest",)]
    reps: int = Field(ge=0, le=MAX_TARGET)
    sets: int = Field(ge=0, le=3)
    done: int = Field(ge=0, le=20)


Weekday = Literal["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


class WeekRequest(BaseModel):
    language: Literal[tuple(LANGUAGES)]
    goal: str = Field(min_length=3, max_length=200)
    best: Best = Best()
    weekday: Weekday
    last_week: List[DayDone] = Field([], max_length=7)


class ChangeRequest(BaseModel):
    language: Literal[tuple(LANGUAGES)]
    session: str = Field(pattern=r"^[0-9A-Za-z-]{10,64}$")
    change: str = Field(min_length=3, max_length=200)
    day: int = Field(1, ge=1, le=7)
    weekday: Weekday
    best: Best = Best()


def check_reps(exercise, reps):
    fewest, most = LIMITS[exercise]
    if not fewest <= reps <= most:
        raise HTTPException(422, f"Choose {fewest} to {most} for this exercise.")


def api_key():
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not key:
        raise HTTPException(503, "SARVAM_API_KEY is not set. Add it to .env.")
    return key


def get_client(kind=SarvamAI):
    return kind(api_subscription_key=api_key(), timeout=15)  # most replies take 2 to 5 seconds


def get_agents():
    return SarvamManagedAgents(api_key=api_key(), timeout=15)


def voice_key():
    """Voice Agents has its own key, made at indus.sarvam.ai/samvaad/settings/api-key."""
    return os.environ.get("SARVAM_VOICE_AGENTS_KEY", "").strip()


def visitor_of(request):
    """The address a visitor comes from. Render puts it in this header.

    It can be faked, so it only shares out the day's turns. The daily limit protects the credits.
    """
    sent = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return sent or (request.client.host if request.client else "")


def count(kind, visitor=""):
    """Use one of today's turns, or say why there is none."""
    try:
        allowed = take(kind, visitor)
    except redis.RedisError as error:
        log.error("Cannot check the daily limit: %s", error)
        raise HTTPException(503, "The commentator is unavailable. Try again soon.")
    if not allowed:
        raise HTTPException(429, "The commentator is done for today. Come back tomorrow!")


def not_used(kind):
    try:
        give_back(kind)
    except redis.RedisError as error:
        log.warning("Could not give a turn back: %s", error)


def call(kind, work, *args, visitor=""):
    """Run a Sarvam task within the daily limit, with messages for the page."""
    client = get_client()
    count(kind, visitor)
    try:
        return work(client, *args)
    except NothingHeard:
        raise HTTPException(422, "I couldn't hear any speech. Try again.")
    except NotInPlan:
        raise HTTPException(422, "I couldn't find that exercise in the plan. Try a clearer photo.")
    except TimeoutError:
        raise HTTPException(504, "That took too long. Try again.")
    except NoSuchPlan:
        raise HTTPException(404, "The coach no longer has that plan. Ask for a new one.")
    except BadScript:
        who = "The coach" if kind == "weeks" else "The commentator"
        raise HTTPException(502, f"{who} lost the notes. Try again.")
    except (httpx.TransportError, APIConnectionError) as error:
        log.warning("Sarvam did not answer: %r", error)
        not_used(kind)
        raise HTTPException(504, "The commentator didn't answer. Try again.")
    except ApiError as error:
        log.warning("Sarvam API error %s: %s", error.status_code, error.body)
        not_used(kind)
        if error.status_code == 429:
            raise HTTPException(429, "Too many requests. Wait a moment.")
        if error.status_code == 402:
            raise HTTPException(503, "The commentator is out of credits.")
        raise HTTPException(502, f"Sarvam API error ({error.status_code}).")
    except AgentError as error:
        log.warning("Cowork agent error: %r", error)
        raise HTTPException(502, "The coach is unavailable. Try again soon.")


@app.middleware("http")
async def check_for_updates(request, call_next):
    """After a deploy, browsers must not mix old scripts with new ones."""
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-cache")
    return response


@app.exception_handler(AnyHTTPException)
async def lost(request, error):
    """People get a page. Our own scripts get the message."""
    wants_page = request.method == "GET" and "text/html" in request.headers.get("accept", "")
    if error.status_code == 404 and wants_page and not request.url.path.startswith("/api/"):
        return FileResponse(STATIC / "404.html", status_code=404)
    return await http_exception_handler(request, error)


@app.get("/")
def home(demo: Optional[str] = None):
    if demo is not None:
        return arena()
    return FileResponse(STATIC / "home.html")


@app.get("/movements")
def movements():
    return FileResponse(STATIC / "movements.html")


@app.get("/arena")
def arena():
    return FileResponse(STATIC / "index.html")


@app.get("/api/config")
def config():
    return {
        "languages": {code: name for code, (name, _) in LANGUAGES.items()},
        "targets": TARGETS,
        "limits": LIMITS,
        "calls": bool(voice_key()),
        "key_set": bool(os.environ.get("SARVAM_API_KEY", "").strip()),
    }


@app.post("/api/set")
def new_set(request: SetRequest, http: Request):
    cues = call(
        "sets", build_set, request.language, request.target, request.best, None, request.exercise, visitor=visitor_of(http)
    )
    return {"cues": cues}


def voice_clip(upload):
    """Check a recording of the player's voice: a few seconds of plain WAV."""
    data, _, _ = recording(upload)
    try:
        with wave.open(io.BytesIO(data)) as sound:
            seconds = sound.getnframes() / sound.getframerate()
    except (wave.Error, EOFError, ZeroDivisionError):
        raise HTTPException(415, "That recording could not be read. Record it again.")
    if not 4 <= seconds <= 15:
        raise HTTPException(422, "Record between 4 and 15 seconds of your voice.")
    return data


@app.websocket("/api/listen")
async def listen(socket: WebSocket, language: Literal[tuple(LANGUAGES)]):
    """Hear the player read aloud and send back the words. The page works without it."""
    await socket.accept()
    stopped = False

    async def sound():
        nonlocal stopped
        left = READING_SECONDS * 16000 * 2
        while left > 0:
            chunk = (await socket.receive()).get("bytes")
            if not chunk:  # they stopped, or left the page
                stopped = True
                return
            left -= len(chunk)
            yield chunk

    async def show(words):
        if not stopped:
            await socket.send_json(words)

    try:
        client = get_client(AsyncSarvamAI)
        await run_in_threadpool(count, "readings")
        await asyncio.wait_for(follow(client, language, sound(), show), READING_SECONDS + 5)
    except WebSocketDisconnect:
        return
    except Exception as error:  # nothing here may break the recording itself
        log.warning("Could not follow a reading: %r", error)
    if not stopped:
        await socket.close()


@app.post("/api/my-set")
def my_set(
    audio: UploadFile = File(...),
    consent: Literal["yes"] = Form(...),
    language: Literal[tuple(LANGUAGES)] = Form(...),
    target: int = Form(...),
    best: int = Form(0, ge=0, le=1000),
    exercise: Exercise = Form("squats"),
):
    """A set called in the player's own voice. The clip is not kept."""
    check_reps(exercise, target)
    return {"cues": call("voices", build_set, language, target, best, voice_clip(audio), exercise)}


@app.post("/api/report")
def report(request: ReportRequest):
    return call(
        "reports", match_report, request.language, request.friend, request.target, request.best, request.exercise, request.watched
    )


@app.post("/api/review")
def third_umpire(request: ReviewRequest):
    squats = [squat.model_dump() for squat in request.squats]
    return call("reviews", review, request.language, squats, request.exercise)


# The page says whom to call, man/ or woman/, and the browser SDK adds the rest of this path itself.
@app.get("/api/call/{path:path}")
def live_call(path: str, response: Response):
    key = voice_key()
    if not key:
        raise HTTPException(503, "Live calls are not set up yet.")
    count("calls")
    response.headers["Cache-Control"] = "no-store"
    try:
        return call_link(key, "woman" if path.startswith("woman/") else "man")
    except (httpx.HTTPError, ValueError, KeyError) as error:
        log.warning("No link for a live call: %s", type(error).__name__)
        raise HTTPException(502, "The commentator didn't pick up. Try again.")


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
def command(audio: UploadFile = File(...), exercise: Exercise = Form("squats")):
    return call("commands", read_command, exercise, *recording(audio))


@app.post("/api/interview")
def answer(
    audio: Optional[UploadFile] = File(None),
    typed: str = Form("", max_length=300),
    language: Literal[tuple(LANGUAGES)] = Form(...),
    reps: int = Form(...),
    question: str = Form(..., min_length=1, max_length=300),
    exercise: Exercise = Form("squats"),
):
    check_reps(exercise, reps)
    words = typed.strip()
    if not words and not audio:
        raise HTTPException(400, "Say or type an answer first.")
    return call("interviews", interview, language, exercise, reps, question, words or recording(audio))


@app.post("/api/plan")
def plan(
    plan: UploadFile = File(...),
    language: Literal[tuple(LANGUAGES)] = Form(...),
    exercise: Exercise = Form("squats"),
):
    data = plan.file.read(MAX_PLAN_BYTES + 1)
    if len(data) > MAX_PLAN_BYTES:
        raise HTTPException(413, "That file is too big. Try a photo of the plan.")
    kind = next((kind for start, kind in PLAN_TYPES.items() if data.startswith(start)), None)
    if not kind:
        raise HTTPException(415, "Use a photo (JPG or PNG) or a PDF.")
    return call("plans", read_plan, language, exercise, data, "plan." + kind.split("/")[1], kind)


@app.post("/api/note")
def note(audio: UploadFile = File(...), language: Literal[tuple(LANGUAGES)] = Form(...)):
    return call("notes", diary_note, language, *recording(audio))


@app.post("/api/week")
def week(request: WeekRequest):
    last_week = [day.model_dump() for day in request.last_week]
    return call("weeks", plan_week, get_agents(), request.language, request.goal, request.best.model_dump(), request.weekday, last_week)


@app.post("/api/week/change")
def week_change(request: ChangeRequest):
    return call("weeks", change_week, get_agents(), request.language, request.session, request.change, request.best.model_dump(), request.day, request.weekday)


app.mount("/static", StaticFiles(directory=STATIC), name="static")
