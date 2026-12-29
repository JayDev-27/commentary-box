import asyncio
import base64
import io
import json
import wave
from types import SimpleNamespace as NS

import httpx
import pytest
from fastapi.testclient import TestClient
from sarvam_managed_agents import APIConnectionError, NotFoundError, RateLimitError
from sarvamai.core.api_error import ApiError
from starlette.websockets import WebSocketDisconnect

from app import awake, coach, limits, main
from app.sarvam import FAST, HER_VOICES, LANGUAGES, LIMITS, MAX_TARGET, MIN_TARGET, TARGETS, VOICE_AGENTS, mixes_scripts, plan_cues, what_stands_out


class FakeSarvam:
    def __init__(self, transcript="पंद्रह स्क्वाट", language="hi-IN", target="15", mood="tired", script=None, error=None, plan=None, job="completed", note="Felt good."):
        self.stt = self.chat_call = None
        self.spoken = []
        self.sense, self.checked = [], []  # what Prism will say about each script, then what it was asked
        self.speech_to_text = NS(transcribe=self._stt)
        self.decisions = NS(create=self._decide)
        self.chat = NS(completions_v2=self._chat)
        self.text_to_speech = NS(convert=self._tts)
        self.text = NS(translate=self._translate)
        self.translated = []
        self.plan_call = self.note_call = None
        self.doc_ai = NS(
            extract=self._extract,
            get_status=lambda job_id: NS(status=job),
            get_results=lambda job_id: NS(result=plan),
        )
        self.dictate = NS(transcribe=self._dictate)
        self._note = note
        self._heard = NS(transcript=transcript, language_code=language)
        self._target, self._mood, self._script, self._error = target, mood, script, error

    def _stt(self, **kw):
        self.stt = kw
        if self._error:
            raise self._error
        return self._heard

    def _decide(self, **kw):
        if "real" in kw["questions"]:
            self.checked.append(kw)
            score = self.sense.pop(0) if self.sense else 0.95
            if isinstance(score, Exception):
                raise score
            return NS(answers={"real": NS(noul=score)})
        if "mood" in kw["questions"]:
            return NS(answers={"mood": NS(choice=self._mood)})
        return NS(answers={"start": NS(noul=0.9), "target": NS(choice=self._target)})

    def _chat(self, **kw):
        self.chat_call = kw
        if self._error:
            raise self._error
        keys = kw["response_format"]["json_schema"]["schema"]["required"]
        content = self._script if self._script is not None else json.dumps({k: f"line {k}" for k in keys})
        return NS(choices=[NS(message=NS(content=content))])

    def _extract(self, **kw):
        self.plan_call = kw
        return NS(job_id="job")

    def _dictate(self, **kw):
        self.note_call = kw
        return NS(text=self._note)

    def _translate(self, **kw):
        self.translated.append(kw)
        return NS(translated_text=f"{kw['target_language_code']}:{kw['input']}")

    def _tts(self, **kw):
        self.spoken.append(kw)
        return NS(audios=["audio:" + kw["text"]])


@pytest.fixture(autouse=True)
def fresh_day(monkeypatch):
    limits.local.clear()
    for name in ("REDIS_URL", "DAILY_SETS", "DAILY_COMMANDS", "DAILY_INTERVIEWS", "DAILY_REPORTS", "DAILY_PLANS", "DAILY_NOTES", "DAILY_REVIEWS", "DAILY_VOICES", "DAILY_READINGS", "DAILY_WEEKS", "DAILY_CALLS", "SARVAM_VOICE_AGENTS_KEY"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def api(monkeypatch):
    def _api(fake):
        monkeypatch.setattr(main, "get_client", lambda: fake)
        return TestClient(main.app)

    return _api


def ask(client, **changes):
    return client.post("/api/set", json={"language": "hi-IN", "target": 10, "best": 0, **changes})


def say(client, audio=b"abc"):
    return client.post("/api/command", files={"audio": ("c.webm", audio, "audio/webm;codecs=opus")})


def test_set_pairs_every_line_with_its_own_audio(api):
    fake = FakeSarvam()
    cues = ask(api(fake)).json()["cues"]
    assert [c["rep"] for c in cues if c["rep"]] == [1, 5, 7, 9, 10]
    assert all(c["audio"] == "audio:" + c["text"] for c in cues)


def test_a_speaker_label_is_never_read_out(api):
    keys = [c["id"] for c in ask(api(FakeSarvam())).json()["cues"]]
    script = {key: "शानदार शॉट!" for key in keys}
    script["rep_1"], script["start"] = "पुरुष: पहला squat पूरा!", "सेट पूरा: दो स्क्वाट!"
    cues = {c["id"]: c["text"] for c in ask(api(FakeSarvam(script=json.dumps(script)))).json()["cues"]}
    assert cues["rep_1"] == "पहला squat पूरा!"
    assert cues["start"] == "सेट पूरा: दो स्क्वाट!"  # a colon inside a line stays


def test_a_line_that_repeats_one_word_is_written_again(api):
    fake = FakeSarvam()
    write, stuck = fake.chat.completions_v2, ["ठहरो, ठहरो, ठहरो, ठहरो, ठहरो!"]

    def sometimes(**kw):
        result = write(**kw)
        if stuck:
            script = json.loads(result.choices[0].message.content)
            result.choices[0].message.content = json.dumps({**script, "shallow": stuck.pop()})
        return result

    fake.chat = NS(completions_v2=sometimes)
    cues = ask(api(fake)).json()["cues"]
    assert not stuck and all("ठहरो" not in cue["text"] for cue in cues)


def test_the_two_commentators_share_the_set(api):
    fake = FakeSarvam()
    cues = ask(api(fake)).json()["cues"]
    assert [c["by"] for c in cues if c["rep"]] == ["man", "woman", "man", "woman", "man"]
    assert {c["id"] for c in cues if c["by"] == "woman" and not c["rep"]} == {"shallow", "idle", "interview"}
    speakers = {kw["text"]: kw["speaker"] for kw in fake.spoken}
    voices = {"man": "ratan_hi_sports", "woman": "ritu_hi_social_lively"}
    assert all(speakers[c["text"]] == voices[c["by"]] for c in cues)


def test_every_language_has_two_different_voices():
    assert HER_VOICES.keys() == LANGUAGES.keys()
    assert all(HER_VOICES[code] != his for code, (_, his) in LANGUAGES.items())


@pytest.mark.parametrize("target", range(MIN_TARGET, MAX_TARGET + 1))
def test_cues_never_collide(target):
    reps = [rep for rep, _ in plan_cues(target, 0).values() if rep]
    assert len(reps) == 5 and reps == sorted(set(reps)) and reps[-1] == target


@pytest.mark.parametrize("target", range(MIN_TARGET, MAX_TARGET + 1))
def test_jumping_jacks_are_quick_so_lines_are_further_apart(target):
    reps = [rep for rep, _ in plan_cues(target, 0, "jacks").values() if rep]
    assert reps == sorted(set(reps)) and reps[-1] == target
    if target >= 10:
        assert all(later - rep >= 2 for rep, later in zip(reps, reps[1:]))


def voice(seconds=7.7, rate=24000):
    file = io.BytesIO()
    with wave.open(file, "wb") as sound:
        sound.setnchannels(1)
        sound.setsampwidth(2)
        sound.setframerate(rate)
        sound.writeframes(bytes(int(seconds * rate) * 2))
    return file.getvalue()


def ask_in_my_voice(client, clip=None, **changes):
    form = {"language": "hi-IN", "target": 10, "best": 0, "consent": "yes", **changes}
    form = {key: value for key, value in form.items() if value is not None}
    return client.post("/api/my-set", data=form, files={"audio": ("voice.wav", voice() if clip is None else clip, "audio/wav")})


def cloning(takes=("line x",)):
    """A fake whose copied voice says each take in turn, for every line, then repeats the last."""
    fake, said = FakeSarvam(), {}

    def clone(**kw):
        said.setdefault(kw["text"], []).append(kw)
        take = takes[min(len(said[kw["text"]]), len(takes)) - 1]
        return NS(audio=base64.b64encode(take.encode()).decode(), audio_b64=None)

    fake.voice_cloning = NS(convert=clone)
    fake.speech_to_text = NS(transcribe=lambda **kw: NS(transcript=kw["file"][1].decode()))
    fake.cloned = said
    return fake


def spoken_by_me(response):
    return {base64.b64decode(c["audio"]).decode() for c in response.json()["cues"] if c["id"] != "interview"}


def test_my_voice_calls_the_set_but_not_the_interview(api):
    fake = cloning()
    response = ask_in_my_voice(api(fake))
    assert response.status_code == 200 and spoken_by_me(response) == {"line x"}
    assert [kw["text"] for kw in fake.spoken] == ["line interview"]
    assert len(fake.cloned) == 8 and all(len(calls) == 1 for calls in fake.cloned.values())
    assert all(calls[0]["language_code"] == "hi-IN" for calls in fake.cloned.values())


def test_a_babbling_take_is_recorded_again(api):
    response = ask_in_my_voice(api(cloning(["line x and more", "line x"])))
    assert spoken_by_me(response) == {"line x"}


def test_the_least_bad_take_is_kept(api):
    fake = cloning(["line x and more", "line x more", "line x and even more"])
    assert spoken_by_me(ask_in_my_voice(api(fake))) == {"line x more"}
    assert all(len(calls) == 3 for calls in fake.cloned.values())


@pytest.mark.parametrize("clip,changes,status", [
    (None, {"consent": None}, 422),
    (None, {"consent": "no"}, 422),
    (None, {"target": 500}, 422),
    (b"not a recording", {}, 415),
    (b"", {}, 400),
    (voice(2), {}, 422),
    (voice(16), {}, 422),
])
def test_my_voice_needs_consent_and_a_proper_clip(api, clip, changes, status):
    fake = cloning()
    assert ask_in_my_voice(api(fake), clip, **changes).status_code == status
    assert not fake.cloned


def test_my_voice_has_its_own_daily_limit(api, monkeypatch):
    monkeypatch.setenv("DAILY_VOICES", "1")
    client = api(cloning())
    assert ask_in_my_voice(client).status_code == 200
    assert ask_in_my_voice(client).status_code == 429
    assert ask(client).status_code == 200


class FakeLive:
    """Saaras Realtime: says one more word for each chunk of sound, then ends."""

    def __init__(self, fails=False):
        self.fails, self.sound, self.asked = fails, [], None
        self.speech_to_text_realtime_streaming = self

    def connect(self, **kw):
        if self.fails:
            raise OSError("secret detail")
        self.asked, self.events = kw, asyncio.Queue()
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        pass

    async def send_realtime_audio_input(self, message):
        self.sound.append(base64.b64decode(message.audio))
        await self.events.put(NS(event="transcript.partial", utterance_idx=0, text="word " * len(self.sound)))

    async def send_realtime_end(self, _):
        await self.events.put(NS(event="session.end"))

    async def __aiter__(self):
        while True:
            yield await self.events.get()


def live(api, monkeypatch, fake):
    client = api(fake)
    monkeypatch.setattr(main, "get_client", lambda kind=None: fake)
    return client


def test_a_reading_is_followed_live(api, monkeypatch):
    fake = FakeLive()
    with live(api, monkeypatch, fake).websocket_connect("/api/listen?language=ta-IN") as page:
        for n in (1, 2):
            page.send_bytes(bytes(3200))
            assert page.receive_json() == {"part": 0, "text": "word " * n, "final": False}
        page.close()
    assert fake.asked["language_code"] == "ta-IN" and fake.sound == [bytes(3200)] * 2


def test_a_reading_cannot_go_on_for_ever(api, monkeypatch):
    fake = FakeLive()
    monkeypatch.setattr(main, "READING_SECONDS", 1)
    with live(api, monkeypatch, fake).websocket_connect("/api/listen?language=hi-IN") as page:
        page.send_bytes(bytes(32000))
        page.receive_json()
        with pytest.raises(WebSocketDisconnect):
            page.receive_json()


def test_a_reading_that_cannot_be_followed_just_closes(api, monkeypatch):
    with live(api, monkeypatch, FakeLive(fails=True)).websocket_connect("/api/listen?language=hi-IN") as page:
        with pytest.raises(WebSocketDisconnect) as closed:
            page.receive_json()
    assert "secret" not in str(closed.value.reason)


def test_readings_have_a_daily_limit_and_a_known_language(api, monkeypatch):
    monkeypatch.setenv("DAILY_READINGS", "DAILY_WEEKS", "0")
    fake = FakeLive()
    client = live(api, monkeypatch, fake)
    with client.websocket_connect("/api/listen?language=hi-IN") as page:
        with pytest.raises(WebSocketDisconnect):
            page.receive_json()
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/api/listen?language=xx") as page:
            page.receive_json()
    assert fake.asked is None


def test_gibberish_is_written_again_before_it_is_voiced(api):
    fake = FakeSarvam()
    fake.sense = [0.05, 0.05, 0.95]
    assert ask(api(fake), language="pa-IN").status_code == 200
    assert len(fake.checked) == 3 and "Punjabi" in str(fake.checked[0]["questions"])
    assert len(fake.spoken) == 9  # one set of lines, not three


def test_only_gibberish_is_reported_and_never_voiced(api):
    fake = FakeSarvam()
    fake.sense = [0.05] * 3
    assert ask(api(fake)).status_code == 502
    assert not fake.spoken


@pytest.mark.parametrize("error", [ApiError(status_code=500, body="down"), httpx.ConnectTimeout("slow")])
def test_a_broken_check_does_not_stop_the_set(api, error):
    fake = FakeSarvam()
    fake.sense = [error]
    assert ask(api(fake)).status_code == 200


@pytest.mark.parametrize("text,mixed", [
    ("ਪନ୍ଦର ਸਕੁਐਟ", True), ("ਪੰਦਰਾਂ squats, 15!", False), ("आख़िरी गेंद!", False), ("Café squats", False),
])
def test_a_line_keeps_to_one_indian_alphabet(text, mixed):
    assert mixes_scripts(text) is mixed


def test_cues_never_say_one_number_of_another():
    # The writer turned "5 of 10" into "five of five".
    assert not any(" of 1" in event for _, event in plan_cues(10, 0).values())


@pytest.mark.parametrize("best,record", [(0, False), (8, True), (10, False)])
def test_record_is_only_called_when_it_is_one(best, record):
    assert ("record" in plan_cues(10, best)["rep_10"][1]) is record


@pytest.mark.parametrize("change", [{"language": "fr-FR"}, {"target": 500}, {"best": -1}])
def test_set_rejects_bad_input(api, change):
    assert ask(api(FakeSarvam()), **change).status_code == 422


@pytest.mark.parametrize("script", ["", "not json", "{}", "[]", "null"])
def test_unusable_script_is_reported(api, script):
    assert ask(api(FakeSarvam(script=script))).status_code == 502


@pytest.mark.parametrize("bad", ["{cut off", json.dumps({key: "hi</arg_key>" for key in plan_cues(10, 0)})])
def test_one_bad_script_is_retried(api, bad):
    fake = FakeSarvam(script=bad)
    good, tries = FakeSarvam()._chat, []

    def flaky(**kw):
        tries.append(1)
        return fake._chat(**kw) if len(tries) == 1 else good(**kw)

    fake.chat = NS(completions_v2=flaky)
    assert ask(api(fake)).status_code == 200 and len(tries) == 2


def test_command(api):
    fake = FakeSarvam()
    assert say(api(fake)).json() == {
        "heard": "पंद्रह स्क्वाट", "language": "hi-IN", "start": True, "target": 15,
    }
    assert fake.stt["file"][2] == "audio/webm"


def test_command_without_number_in_a_language_we_cannot_voice(api):
    body = say(api(FakeSarvam(language="mai-IN", target="none"))).json()
    assert body["language"] is None and body["target"] is None


@pytest.mark.parametrize(
    "fake,audio,status",
    [
        (FakeSarvam(transcript=" "), b"abc", 422),
        (FakeSarvam(), b"", 400),
        (FakeSarvam(), b"a" * (2 * 1024 * 1024 + 1), 413),
        (FakeSarvam(error=ApiError(status_code=429)), b"abc", 429),
        (FakeSarvam(error=ApiError(status_code=403)), b"abc", 502),
    ],
)
def test_command_errors(api, fake, audio, status):
    assert say(api(fake), audio).status_code == status


def reply_to(client, audio=b"abc", **changes):
    data = {"language": "ta-IN", "reps": "10", "question": "How was it?", **changes}
    return client.post("/api/interview", data=data, files={"audio": ("a.webm", audio, "audio/webm")})


def test_interview_replies_in_the_language_of_the_set(api):
    fake = FakeSarvam(transcript="थक गया", language="hi-IN")
    body = reply_to(api(fake)).json()
    assert body == {"heard": "थक गया", "mood": "tired", "text": "line reply", "audio": "audio:line reply"}
    assert fake.spoken[0]["language_code"] == "ta-IN"
    system, user = (m["content"] for m in fake.chat_call["messages"])
    assert "Tamil" in system and "How was it?" in user and "थक गया" in user


def test_interview_takes_a_typed_answer(api):
    fake = FakeSarvam(transcript="not this")
    data = {"language": "en-IN", "reps": "10", "question": "How was it?", "typed": " My legs are jelly. "}
    body = api(fake).post("/api/interview", data=data).json()
    assert body["heard"] == "My legs are jelly." and body["text"] == "line reply"
    assert "My legs are jelly." in fake.chat_call["messages"][1]["content"]


@pytest.mark.parametrize("typed,status", [("", 400), ("   ", 400), ("a" * 301, 422)])
def test_interview_needs_an_answer(api, typed, status):
    data = {"language": "en-IN", "reps": "10", "question": "How was it?", "typed": typed}
    assert api(FakeSarvam()).post("/api/interview", data=data).status_code == status


def test_interview_takes_pain_seriously(api):
    fake = FakeSarvam(mood="hurt")
    reply_to(api(fake))
    assert "doctor" in fake.chat_call["messages"][0]["content"]


@pytest.mark.parametrize(
    "change", [{"language": "fr-FR"}, {"reps": "500"}, {"question": ""}, {"question": "a" * 301}]
)
def test_interview_rejects_bad_input(api, change):
    assert reply_to(api(FakeSarvam()), **change).status_code == 422


def test_interview_has_its_own_daily_limit(api, monkeypatch):
    monkeypatch.setenv("DAILY_INTERVIEWS", "1")
    client = api(FakeSarvam())
    assert [reply_to(client).status_code for _ in range(2)] == [200, 429]
    assert ask(client).status_code == 200


def report(client, **changes):
    data = {"language": "hi-IN", "friend": "ml-IN", "target": 10, "best": 0, **changes}
    return client.post("/api/report", json=data)


def test_report_is_translated_for_a_friend(api):
    fake = FakeSarvam()
    assert report(api(fake)).json() == {
        "headline": "line headline",
        "report": "line report",
        "friend": {"headline": "ml-IN:line headline", "report": "ml-IN:line report"},
    }
    assert {kw["source_language_code"] for kw in fake.translated} == {"hi-IN"}
    assert not fake.spoken


def test_report_skips_translation_into_the_same_language(api):
    fake = FakeSarvam()
    body = report(api(fake), friend="hi-IN").json()
    assert body["friend"]["report"] == body["report"] and not fake.translated


@pytest.mark.parametrize("best,record", [(0, False), (8, True), (10, False)])
def test_report_mentions_a_record_only_when_it_is_one(api, best, record):
    fake = FakeSarvam()
    report(api(fake), best=best)
    assert ("personal record" in fake.chat_call["messages"][1]["content"]) is record


def test_report_on_an_athlete_does_not_claim_the_set(api):
    fake = FakeSarvam()
    report(api(fake), watched=True, best=8)
    system, facts = (message["content"] for message in fake.chat_call["messages"])
    assert "watched" in system and "watched a 3D athlete finish 10 squats" in facts and "record" not in facts


@pytest.mark.parametrize("change", [{"friend": "fr-FR"}, {"language": "fr-FR"}, {"target": 31}])
def test_report_rejects_bad_input(api, change):
    assert report(api(FakeSarvam()), **change).status_code == 422


def test_report_has_its_own_daily_limit(api, monkeypatch):
    monkeypatch.setenv("DAILY_REPORTS", "1")
    client = api(FakeSarvam())
    assert [report(client).status_code for _ in range(2)] == [200, 429]


PNG = b"\x89PNG picture"


def show_plan(client, data=PNG, language="hi-IN"):
    return client.post("/api/plan", data={"language": language}, files={"plan": ("p.png", data, "image/png")})


@pytest.mark.parametrize(
    "found,sets,target",
    [
        ({"exercise": "स्क्वाट", "sets": 3, "reps": 12}, 3, 12),
        ({"exercise": "Squats", "sets": None, "reps": 100}, 1, MAX_TARGET),
        ({"exercise": "Squats", "sets": 5, "reps": 2}, 5, MIN_TARGET),
    ],
)
def test_plan_sets_the_target(api, found, sets, target):
    fake = FakeSarvam(plan=found)
    body = show_plan(api(fake)).json()
    assert (body["sets"], body["reps"], body["target"]) == (sets, found["reps"], target)
    assert fake.plan_call["file"][0][2] == "image/png" and fake.plan_call["language"] == "hi-IN"


@pytest.mark.parametrize(
    "fake",
    [
        FakeSarvam(plan={"exercise": None, "sets": None, "reps": None}),
        FakeSarvam(plan={"exercise": "Squats", "reps": None}),
        FakeSarvam(plan=None),
        FakeSarvam(job="failed"),
    ],
)
def test_plan_without_squats(api, fake):
    assert show_plan(api(fake)).status_code == 422


def test_plan_gives_up_when_it_takes_too_long(api, monkeypatch):
    monkeypatch.setattr("app.sarvam.PLAN_SECONDS", -1)
    assert show_plan(api(FakeSarvam(job="running"))).status_code == 504


@pytest.mark.parametrize("data,status", [(b"GIF89a", 415), (b"", 415), (PNG + b"a" * 5 * 1024 * 1024, 413)])
def test_plan_rejects_bad_files(api, data, status):
    fake = FakeSarvam()
    assert show_plan(api(fake), data).status_code == status
    assert fake.plan_call is None


def take_note(client, audio=b"abc", language="ta-IN"):
    return client.post("/api/note", data={"language": language}, files={"audio": ("a.webm", audio, "audio/webm;codecs=opus")})


def test_diary_note(api):
    fake = FakeSarvam(note=" Legs felt strong. ")
    assert take_note(api(fake)).json() == {"text": "Legs felt strong."}
    assert fake.note_call["language_code"] == "ta-IN" and fake.note_call["file"][2] == "audio/webm"


def test_silent_diary_note(api):
    assert take_note(api(FakeSarvam(note=""))).status_code == 422


@pytest.mark.parametrize("name,send", [("DAILY_PLANS", show_plan), ("DAILY_NOTES", take_note)])
def test_plans_and_notes_have_their_own_limits(api, monkeypatch, name, send):
    monkeypatch.setenv(name, "1")
    client = api(FakeSarvam(plan={"exercise": "Squats", "sets": 1, "reps": 10}))
    assert [send(client).status_code for _ in range(2)] == [200, 429]


def squats(angles, seconds=None, counted=None):
    seconds, counted = seconds or [2] * len(angles), counted or [True] * len(angles)
    return [{"angle": a, "seconds": s, "counted": c} for a, s, c in zip(angles, seconds, counted)]


@pytest.mark.parametrize(
    "tries,finding",
    [
        (squats([90] * 6), "steady"),
        (squats([80, 80, 88, 92, 98, 100]), "shallower"),
        (squats([90] * 6, [2, 2, 2, 3, 3, 3]), "slowed"),
        (squats([90] * 6, [3, 3, 3, 2, 2, 2]), "rushed"),
        (squats([80, 105, 80, 105, 80, 105]), "deeper than others"),
        (squats([90, 130, 90, 130], counted=[True, False, True, False]), "too shallow"),
        (squats([130], counted=[False]), "steady"),
        (squats([90]), "steady"),
    ],
)
def test_umpire_finds_what_stands_out(tries, finding):
    assert finding in what_stands_out(tries)


def ask_umpire(client, language="ta-IN", tries=None):
    return client.post("/api/review", json={"language": language, "squats": squats([90] * 6) if tries is None else tries})


def test_umpire_speaks_its_ruling(api):
    fake = FakeSarvam(script='{"verdict": "நாட் அவுட்", "tip": "அதே depth"}')
    assert ask_umpire(api(fake)).json() == {
        "verdict": "நாட் அவுட்", "tip": "அதே depth", "audio": "audio:நாட் அவுட் அதே depth",
    }
    assert not fake.chat_call["model"].startswith("sarvam")
    assert "Tamil" in fake.chat_call["messages"][0]["content"]


def test_umpire_must_use_the_right_letters(api):
    assert ask_umpire(api(FakeSarvam())).status_code == 502
    assert ask_umpire(api(FakeSarvam()), language="en-IN").status_code == 200


@pytest.mark.parametrize("tries", [[], squats([200]), squats([90] * 61)])
def test_umpire_rejects_bad_measurements(api, tries):
    assert ask_umpire(api(FakeSarvam()), tries=tries).status_code == 422


def test_umpire_has_its_own_daily_limit(api, monkeypatch):
    monkeypatch.setenv("DAILY_REVIEWS", "1")
    client = api(FakeSarvam())
    assert [ask_umpire(client, "en-IN").status_code for _ in range(2)] == [200, 429]


LINK = "/api/call/orgs/-/workspaces/-/apps/-/url?interaction_type=call"


def voice_agent(monkeypatch, status=200, body=None):
    asked = []

    def get(url, **kw):
        asked.append((url, kw))
        body_ = {"url": "wss://once", "reference_id": "r", "secret": "no"} if body is None else body
        return httpx.Response(status, json=body_, request=httpx.Request("GET", url))

    monkeypatch.setenv("SARVAM_VOICE_AGENTS_KEY", "voice-key")
    monkeypatch.setattr("app.sarvam.httpx.get", get)
    return asked


def test_live_call_gives_the_browser_a_link_and_not_the_key(monkeypatch):
    asked = voice_agent(monkeypatch)
    answer = TestClient(main.app).get(LINK)
    assert answer.json() == {"url": "wss://once", "reference_id": "r"}
    assert answer.headers["cache-control"] == "no-store"
    assert asked[0][1]["headers"] == {"X-API-Key": "voice-key"} and asked[0][0].startswith("https://apps.sarvam.ai/")


def test_a_live_call_can_be_with_the_man_or_the_woman(monkeypatch):
    asked = voice_agent(monkeypatch)
    client = TestClient(main.app)
    for who in VOICE_AGENTS:
        assert client.get(LINK.replace("/call/", f"/call/{who}/")).status_code == 200
    assert VOICE_AGENTS["man"] != VOICE_AGENTS["woman"]
    assert [url.split("/")[-2] for url, _ in asked] == [VOICE_AGENTS["man"], VOICE_AGENTS["woman"]]


@pytest.mark.parametrize("status,body", [(401, {}), (500, {}), (200, {"url": "x"}), (200, [])])
def test_live_call_that_does_not_connect(monkeypatch, status, body):
    voice_agent(monkeypatch, status, body)
    assert TestClient(main.app).get(LINK).status_code == 502


def test_live_calls_have_their_own_daily_limit(monkeypatch):
    asked = voice_agent(monkeypatch)
    monkeypatch.setenv("DAILY_CALLS", "1")
    client = TestClient(main.app)
    assert [client.get(LINK).status_code for _ in range(2)] == [200, 429] and len(asked) == 1


def test_live_calls_are_off_without_their_key(monkeypatch):
    client = TestClient(main.app)
    assert client.get("/api/config").json()["calls"] is False
    assert client.get(LINK).status_code == 503
    voice_agent(monkeypatch)
    assert client.get("/api/config").json()["calls"] is True


def test_odia_has_another_name_in_dictate_and_realtime(api, monkeypatch):
    fake = FakeSarvam()
    files = {"audio": ("n.webm", b"x", "audio/webm")}
    assert api(fake).post("/api/note", data={"language": "od-IN"}, files=files).status_code == 200
    assert fake.note_call["language_code"] == "or-IN"
    heard = FakeLive()
    with live(api, monkeypatch, heard).websocket_connect("/api/listen?language=od-IN") as page:
        page.send_bytes(b"")
    assert heard.asked["language_code"] == "or-IN"


def test_daily_limit_stops_calls_to_sarvam(api, monkeypatch):
    monkeypatch.setenv("DAILY_SETS", "2")
    fake = FakeSarvam()
    client = api(fake)
    assert [ask(client).status_code for _ in range(4)] == [200, 200, 429, 429]
    assert len(fake.spoken) == 2 * 9
    assert say(client).status_code == 200  # commands are counted separately


def test_one_visitor_cannot_use_up_the_day(api, monkeypatch):
    monkeypatch.setitem(limits.EACH, "sets", 2)
    client = api(FakeSarvam())
    def sets(visitor):
        body = {"language": "hi-IN", "target": 10}
        return client.post("/api/set", json=body, headers={"x-forwarded-for": f"{visitor}, 10.0.0.1"}).status_code
    assert [sets("1.1.1.1") for _ in range(3)] == [200, 200, 429]
    assert sets("2.2.2.2") == 200
    assert not any("1.1.1.1" in key for key in limits.local)  # addresses are never stored


def test_a_set_sarvam_did_not_make_is_not_counted(api, monkeypatch):
    monkeypatch.setenv("DAILY_SETS", "1")
    assert ask(api(FakeSarvam(error=httpx.ReadTimeout("slow")))).status_code == 504
    assert ask(api(FakeSarvam(error=ApiError(status_code=402)))).status_code == 503
    assert ask(api(FakeSarvam())).status_code == 200


def test_limit_resets_the_next_day(monkeypatch):
    monkeypatch.setenv("DAILY_SETS", "1")
    assert [limits.take("sets"), limits.take("sets")] == [True, False]
    yesterday = {key: 1 for key in limits.local}
    limits.local.clear()
    limits.local.update({key.replace("20", "19", 1): n for key, n in yesterday.items()})
    assert limits.take("sets")


def test_refuses_when_the_count_cannot_be_checked(api, monkeypatch):
    monkeypatch.setenv("REDIS_URL", "redis://127.0.0.1:1")
    fake = FakeSarvam()
    assert ask(api(fake)).status_code == 503
    assert not fake.spoken


def test_sarvam_not_answering(api):
    assert ask(api(FakeSarvam(error=httpx.ReadTimeout("slow")))).status_code == 504


def test_out_of_credits(api):
    assert ask(api(FakeSarvam(error=ApiError(status_code=402)))).status_code == 503


def test_missing_key(monkeypatch):
    monkeypatch.delenv("SARVAM_API_KEY", raising=False)
    client = TestClient(main.app)
    assert ask(client).status_code == 503
    assert client.get("/api/config").json()["key_set"] is False


def test_page_and_scripts_are_served():
    client = TestClient(main.app)
    assert client.get("/").status_code == 200
    assert client.get("/static/app.js").headers["cache-control"] == "no-cache"
    for name in ("app.js", "ui.js", "reps.js", "counting.js", "background.js", "backdrops/stadium.jpg", "backdrops/box.jpg", "land.webp", "report.js", "diary.js", "umpire.js", "call.js", "simulator.js", "body.js", "head.js", "person.js", "moves.js", "ground.js", "home.js", "movements.js", "site.js", "site.css", "people/man-kit.bin", "voices/hi.mp3", "people/man.jpg", "people/woman.json", "style.css"):
        assert client.get(f"/static/{name}").status_code == 200


def test_pages():
    with TestClient(main.app) as browser:
        assert 'id="journey"' in browser.get("/").text
        assert 'id="walk"' in browser.get("/movements").text
        for url in ("/arena", "/?demo=1"):
            assert 'id="controls"' in browser.get(url).text


# ---------- The team coach ----------


REST = {"exercise": "rest", "reps": 0, "sets": 0, "note": "आराम का दिन"}
DAY = {"exercise": "squats", "reps": 10, "sets": 2, "note": "आसान शुरुआत"}
PUSH = {"exercise": "pushups", "reps": 5, "sets": 2, "note": "मज़बूत बाज़ू"}
GOOD = {"message": "चलो शुरू करें", "days": [DAY, REST, PUSH, DAY, REST, PUSH, REST]}


class FakeAgents:
    """Cowork's agents: gives the prepared answers in order, repeating the last."""

    def __init__(self, *answers, status="completed", owner="coach-id", error=None):
        self.answers, self.asked, self.applied, self.sessions = list(answers) or [GOOD], [], 0, []
        self.status, self.owner, self.error = status, owner, error
        self.agents = NS(apply=self._apply, sessions=NS(create=self._create, get=self._get))

    def _apply(self, spec):
        self.applied += 1
        if self.error:
            raise self.error
        return NS(agent=NS(id="coach-id"))

    def _session(self):
        return NS(id="01SESSIONID0", target_agent_id=self.owner, turns=NS(create=self._turn, get=self._read))

    def _create(self, **kw):
        self.sessions.append(kw)
        return self._session()

    def _get(self, session_id):
        if session_id != "01SESSIONID0":
            raise NotFoundError("gone")
        return self._session()

    def _turn(self, input, max_wait):
        self.asked.append(input)
        return NS(status=self.status, id="turn", error=None)

    def _read(self, turn_id):
        return NS(structured_output=self.answers.pop(0) if len(self.answers) > 1 else self.answers[0])


@pytest.fixture
def team(api, monkeypatch):
    def _team(agents, sarvam=None):
        monkeypatch.setattr(coach, "ready", None)
        monkeypatch.setattr(main, "get_agents", lambda: agents)
        return api(sarvam or FakeSarvam())

    return _team


def plan_a_week(client, **changes):
    return client.post("/api/week", json={"language": "hi-IN", "goal": "30 a day", "best": {"squats": 10}, "weekday": "Sunday", **changes})


def change_it(client, **changes):
    return client.post("/api/week/change", json={"language": "hi-IN", "session": "01SESSIONID0", "change": "rest on Friday", "best": {"squats": 10}, "weekday": "Monday", "day": 2, **changes})


def test_a_week_is_planned_and_spoken(team):
    agents = FakeAgents()
    plan = plan_a_week(team(agents)).json()
    assert plan["days"] == GOOD["days"]
    assert plan["audio"] == "audio:" + GOOD["message"]
    assert plan["session"] == "01SESSIONID0" and plan["language"] == "hi-IN"
    assert "30 a day" in agents.asked[0] and "Sunday" in agents.asked[0]


def test_the_coach_never_learns_who_owns_the_key(team):
    agents = FakeAgents()
    client = team(agents)
    plan_a_week(client)
    plan_a_week(client)
    players = [session["end_user_id"] for session in agents.sessions]
    assert all(players) and players[0] != players[1]


def test_the_agent_is_set_up_once(team):
    agents = FakeAgents()
    client = team(agents)
    plan_a_week(client)
    plan_a_week(client)
    assert agents.applied == 1


@pytest.mark.parametrize("days, says", [
    ([DAY] * 7, "rest days"),
    ([DAY, DAY, DAY, DAY, REST, REST, DAY], "in a row"),
    ([{**DAY, "reps": 12}, REST, DAY, REST, DAY, REST, REST], "first day of squats"),
    ([{**DAY, "sets": 3}, REST, DAY, REST, DAY, REST, REST], "2 sets"),
    ([DAY, REST, {**DAY, "reps": 16}, REST, DAY, REST, REST], "more than 15"),
    ([DAY, REST, {**DAY, "reps": 3}, REST, DAY, REST, REST], "fewer than 5"),
    ([DAY, REST, {**DAY, "sets": 0}, REST, DAY, REST, REST], "both reps and sets"),
    ([{**DAY, "note": "Easy start"}, REST, DAY, REST, DAY, REST, REST], "Hindi"),
    ([{**PUSH, "reps": 10}, REST, DAY, REST, DAY, REST, REST], "first day of push-ups"),
    ([PUSH, REST, {**PUSH, "reps": 11}, REST, DAY, REST, REST], "more than 10 push-ups"),
    ([DAY, {**REST, "sets": 1}, DAY, REST, DAY, REST, REST], "is for rest"),
])
def test_a_bad_plan_goes_back_to_the_coach(team, days, says):
    agents = FakeAgents({"message": "चलो", "days": days}, GOOD)
    assert plan_a_week(team(agents)).json()["days"] == GOOD["days"]
    assert says in agents.asked[1]


def test_a_plan_that_stays_bad_is_never_shown(team):
    agents = FakeAgents({"message": "चलो", "days": [DAY] * 7})
    assert plan_a_week(team(agents)).status_code == 502
    assert len(agents.asked) == 3


def test_gibberish_goes_back_to_the_coach(team):
    agents, sarvam = FakeAgents(), FakeSarvam()
    sarvam.sense = [0.05, 0.9]
    assert plan_a_week(team(agents, sarvam)).status_code == 200
    assert "not real Hindi" in agents.asked[1]


def test_a_week_of_rest_is_allowed(team):
    # The coach plans one for a player in pain.
    agents = FakeAgents({"message": "पहले डॉक्टर से मिलें", "days": [REST] * 7})
    assert plan_a_week(team(agents), goal="my knee hurts").status_code == 200


def test_the_coach_hears_only_about_exercises_it_plans(team):
    agents = FakeAgents()
    plan_a_week(team(agents))
    assert "push-ups" in agents.asked[0] and "lunges" not in agents.asked[0] and "jacks" not in agents.asked[0]


def test_the_next_week_knows_how_this_one_went(team):
    agents = FakeAgents()
    plan_a_week(team(agents), last_week=[{"exercise": "pushups", "reps": 10, "sets": 2, "done": 1}, {"exercise": "rest", "reps": 0, "sets": 0, "done": 0}])
    assert "Day 1: 1 of 2 sets of 10 push-ups done" in agents.asked[0]
    assert "Day 2: rest" in agents.asked[0]


def test_a_plan_can_be_changed(team):
    agents = FakeAgents()
    assert change_it(team(agents)).json()["days"] == GOOD["days"]
    assert "rest on Friday" in agents.asked[0] and "day 2" in agents.asked[0]
    assert not agents.sessions  # the same conversation, not a new one


def test_only_our_own_plans_can_be_changed(team):
    assert change_it(team(FakeAgents(owner="another-agent"))).status_code == 404
    assert change_it(team(FakeAgents()), session="01SOMEONEELSE").status_code == 404
    assert change_it(team(FakeAgents()), session="../agents").status_code == 422


def test_coach_trouble_is_explained(team):
    assert plan_a_week(team(FakeAgents(status="failed"))).status_code == 502
    assert plan_a_week(team(FakeAgents({"message": "x", "days": []}))).status_code == 502
    assert plan_a_week(team(FakeAgents({"message": "x", "days": []}, GOOD))).status_code == 200  # asked again
    assert plan_a_week(team(FakeAgents(error=RateLimitError("busy", status=429)))).status_code == 502
    assert plan_a_week(team(FakeAgents(error=APIConnectionError("no answer")))).status_code == 504


def test_weeks_have_a_daily_limit(team, monkeypatch):
    monkeypatch.setenv("DAILY_WEEKS", "1")
    client = team(FakeAgents())
    assert plan_a_week(client).status_code == 200
    assert plan_a_week(client).status_code == 429


def test_goals_are_checked(team):
    client = team(FakeAgents())
    assert plan_a_week(client, goal="x").status_code == 422
    assert plan_a_week(client, goal="x" * 201).status_code == 422


def test_push_ups_get_their_own_commentary(api):
    fake = FakeSarvam()
    asked = []
    write = fake.chat.completions_v2
    fake.chat = NS(completions_v2=lambda **kw: asked.append(str(kw["messages"])) or write(**kw))
    client = api(fake)
    about = {"language": "en-IN", "exercise": "pushups"}
    assert ask(client, exercise="pushups").status_code == 200
    assert client.post("/api/report", json={**about, "target": 10, "friend": "en-IN"}).status_code == 200
    assert client.post("/api/review", json={**about, "squats": squats([90] * 6)}).status_code == 200
    assert len(asked) == 3 and all("push-ups" in text and "squat" not in text for text in asked)


@pytest.mark.parametrize("exercise,many", [("lunges", "lunges"), ("jacks", "jumping jacks"), ("pullups", "pull-ups")])
def test_every_line_of_a_hindi_set_is_written_and_voiced_live(api, exercise, many):
    fake = FakeSarvam()
    asked = []
    write = fake.chat.completions_v2
    fake.chat = NS(completions_v2=lambda **kw: asked.append(str(kw["messages"])) or write(**kw))
    response = ask(api(fake), exercise=exercise, language="hi-IN", best=8)
    assert response.status_code == 200
    assert many in asked[0] and "squat" not in asked[0]
    for cue in response.json()["cues"]:
        assert f"{cue['id']}:" in asked[0]
    assert "personal record" in asked[0]


@pytest.mark.parametrize("exercise", FAST)
def test_skips_and_steps_leave_time_for_each_line(exercise):
    for target in range(LIMITS[exercise][0], LIMITS[exercise][1] + 1):
        cues = plan_cues(target, 0, exercise)
        reps = [rep for rep, _ in cues.values() if rep]
        assert reps[-1] == target and "shallow" not in cues
        assert all((b - a) * FAST[exercise] >= 3 for a, b in zip([0] + reps, reps))


@pytest.mark.parametrize("exercise", LIMITS)
def test_every_exercise_has_its_own_targets(api, exercise):
    client = api(FakeSarvam())
    fewest, most = LIMITS[exercise]
    assert all(fewest <= target <= most for target in TARGETS[exercise])
    assert client.get("/api/config").json()["targets"][exercise] == list(TARGETS[exercise])
    assert ask(client, exercise=exercise, target=TARGETS[exercise][-1]).status_code == 200
    for target in (fewest - 1, most + 1):
        assert ask(client, exercise=exercise, target=target).status_code == 422


def test_short_pull_ups_are_told_to_go_higher():
    tip = what_stands_out(squats([90] * 3) + [{"angle": 130, "seconds": 2, "counted": False}] * 2, "pullups")
    assert "higher" in tip and "lower" not in tip


def test_unknown_exercises_are_refused(api):
    assert ask(api(FakeSarvam()), exercise="cartwheels").status_code == 422


def test_a_plan_can_be_read_for_push_ups(api):
    fake = FakeSarvam(plan={"exercise": "Push-ups", "sets": 2, "reps": 10})
    response = api(fake).post(
        "/api/plan", data={"language": "hi-IN", "exercise": "pushups"}, files={"plan": ("p.png", PNG, "image/png")}
    )
    assert response.status_code == 200 and "squat" not in fake.plan_call["schema"]


def test_a_wrong_address_shows_a_page_to_people_and_a_message_to_scripts():
    client = TestClient(main.app)
    page = client.get("/nowhere", headers={"accept": "text/html"})
    assert page.status_code == 404 and "out of the ground" in page.text
    assert client.get("/api/nowhere", headers={"accept": "text/html"}).json() == {"detail": "Not Found"}
    assert client.get("/static/nowhere.js").json() == {"detail": "Not Found"}


@pytest.mark.parametrize("language", LANGUAGES)
def test_every_language_has_recorded_calls(language):
    pack = json.loads((main.STATIC / "calls" / f"{language.split('-')[0]}.json").read_text())
    assert len(pack["numbers"]) == MAX_TARGET - 1
    assert set(pack["lines"]) == {"start", "first", "halfway", "last", "finish", "shallow", "idle"}
    for call in [*pack["lines"].values(), *pack["numbers"]]:
        assert call["by"] in ("man", "woman") and call["text"] and len(base64.b64decode(call["audio"])) > 1000


def test_the_server_visits_itself_only_on_render(monkeypatch):
    visited = []

    async def visit(address):
        visited.append(address)

    monkeypatch.setattr(awake, "visit", visit)
    for address in ("", "https://example.onrender.com"):
        monkeypatch.setenv("RENDER_EXTERNAL_URL", address)
        with TestClient(main.app) as client:
            client.get("/api/config")
    assert visited == ["https://example.onrender.com"]
