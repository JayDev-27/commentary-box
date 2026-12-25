import json
from types import SimpleNamespace as NS

import pytest
from fastapi.testclient import TestClient
from sarvamai.core.api_error import ApiError

from app import limits, main
from app.sarvam import TARGETS, plan_cues


class FakeSarvam:
    def __init__(self, transcript="पंद्रह स्क्वाट", language="hi-IN", target="15", script=None, error=None):
        self.stt = self.chat_call = None
        self.spoken = []
        self.speech_to_text = NS(transcribe=self._stt)
        self.decisions = NS(create=self._decide)
        self.chat = NS(completions_v2=self._chat)
        self.text_to_speech = NS(convert=self._tts)
        self._heard = NS(transcript=transcript, language_code=language)
        self._target, self._script, self._error = target, script, error

    def _stt(self, **kw):
        self.stt = kw
        if self._error:
            raise self._error
        return self._heard

    def _decide(self, **kw):
        return NS(answers={"start": NS(noul=0.9), "target": NS(choice=self._target)})

    def _chat(self, **kw):
        self.chat_call = kw
        if self._error:
            raise self._error
        keys = kw["response_format"]["json_schema"]["schema"]["required"]
        content = self._script if self._script is not None else json.dumps({k: f"line {k}" for k in keys})
        return NS(choices=[NS(message=NS(content=content))])

    def _tts(self, **kw):
        self.spoken.append(kw)
        return NS(audios=["audio:" + kw["text"]])


@pytest.fixture(autouse=True)
def fresh_day(monkeypatch):
    limits.local.clear()
    for name in ("REDIS_URL", "DAILY_SETS", "DAILY_COMMANDS"):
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
    assert {kw["speaker"] for kw in fake.spoken} == {"ratan_hi_sports"}


@pytest.mark.parametrize("target", TARGETS)
def test_cues_never_collide(target):
    reps = [rep for rep, _ in plan_cues(target, 0).values() if rep]
    assert len(reps) == 5 and reps == sorted(set(reps)) and reps[-1] == target


@pytest.mark.parametrize("best,record", [(0, False), (8, True), (10, False)])
def test_record_is_only_called_when_it_is_one(best, record):
    assert ("record" in plan_cues(10, best)["rep_10"][1]) is record


@pytest.mark.parametrize("change", [{"language": "fr-FR"}, {"target": 500}, {"best": -1}])
def test_set_rejects_bad_input(api, change):
    assert ask(api(FakeSarvam()), **change).status_code == 422


@pytest.mark.parametrize("script", ["", "not json", "{}", "[]", "null"])
def test_unusable_script_is_reported(api, script):
    assert ask(api(FakeSarvam(script=script))).status_code == 502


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


def test_daily_limit_stops_calls_to_sarvam(api, monkeypatch):
    monkeypatch.setenv("DAILY_SETS", "2")
    fake = FakeSarvam()
    client = api(fake)
    assert [ask(client).status_code for _ in range(4)] == [200, 200, 429, 429]
    assert len(fake.spoken) == 2 * 8
    assert say(client).status_code == 200  # commands are counted separately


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
    for name in ("app.js", "ui.js", "reps.js", "style.css"):
        assert client.get(f"/static/{name}").status_code == 200
