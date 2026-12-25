"""Everything that talks to Sarvam.

build_set:    Sarvam 105B writes a set's commentary, Bulbul voices it.
read_command: Saaras hears a spoken command, Sarvam Prism decides what it means.
"""

import json
from concurrent.futures import ThreadPoolExecutor

# Language code: (name for the writer, Bulbul v4 Flash voice).
# Hindi and English have real sports voices. Listen before changing the others.
LANGUAGES = {
    "hi-IN": ("Hindi", "ratan_hi_sports"),
    "en-IN": ("Indian English", "ashwin_en_sports_energetic"),
    "bn-IN": ("Bengali", "arnab_bn_conversation"),
    "gu-IN": ("Gujarati", "bhavik_gu_conversation"),
    "kn-IN": ("Kannada", "chetan_kn_conversation"),
    "mr-IN": ("Marathi", "nilesh_mr_conversation"),
    "pa-IN": ("Punjabi", "anand_pa_conversation"),
    "ta-IN": ("Tamil", "gokul_ta_narration"),
    "te-IN": ("Telugu", "tarun_te_narration"),
}
TARGETS = (10, 15, 20)


class NothingHeard(Exception):
    """The recording had no speech in it."""


class BadScript(Exception):
    """The model did not return usable commentary."""


def plan_cues(target, best):
    """The moments that get a line: id -> (rep that triggers it, what happens)."""
    record = target > best > 0
    cues = {
        "start": (None, "The athlete walks out and is about to begin. Welcome them."),
        "shallow": (None, "That squat was not deep enough. Tease them kindly to go lower."),
        "idle": (None, "The athlete has stopped for a breather. Coax them back."),
        "rep_1": (1, "First squat done. Off the mark!"),
    }
    for rep, event in (
        (target // 2, f"Halfway: {target // 2} of {target} done."),
        (target * 3 // 4, f"{target * 3 // 4} of {target} done, the chase is on, pressure building."),
        (target - 1, "Just one squat left. Last-ball tension."),
    ):
        cues[f"rep_{rep}"] = (rep, event)
    cues[f"rep_{target}"] = (
        target,
        f"Set complete: {target} squats!"
        + (f" A new personal record, beating {best}!" if record else " Huge celebration."),
    )
    return cues


def write_script(client, language, cues):
    name = LANGUAGES[language][0]
    system = (
        "You are a thrilling, funny cricket commentator calling someone's "
        f"squats live. Write in natural spoken {name}, in its own script; common "
        "cricket words may stay in English. Write one line for each moment, at "
        "most 8 words, building excitement from first to last. Never name real "
        "people. Never comment on the athlete's body or looks. Give no exercise "
        "advice except to go lower when a squat is shallow. No emoji."
    )
    moments = "\n".join(f"{key}: {event}" for key, (_, event) in cues.items())
    result = client.chat.completions_v2(
        model="sarvam-105b-conversations",
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": moments},
        ],
        temperature=0.8,
        max_tokens=1500,
        response_format={
            "type": "json_schema",
            "json_schema": {
                "name": "commentary",
                "strict": True,
                "schema": {
                    "type": "object",
                    "properties": {key: {"type": "string"} for key in cues},
                    "required": list(cues),
                    "additionalProperties": False,
                },
            },
        },
    )
    try:
        script = json.loads(result.choices[0].message.content or "")
        lines = {key: script[key].strip()[:300] for key in cues}
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise BadScript() from error
    if not all(lines.values()):
        raise BadScript()
    return lines


def speak(client, text, language):
    result = client.text_to_speech.convert(
        text=text,
        language_code=language,
        model="bulbul:v4-flash",
        speaker=LANGUAGES[language][1],
        pace=1.15,
        temperature=0.8,
        output_audio_codec="mp3",
        enable_preprocessing=True,
    )
    return result.audios[0]  # base64 MP3


def build_set(client, language, target, best):
    """Write and voice a whole set up front, so no line is late during it."""
    cues = plan_cues(target, best)
    lines = write_script(client, language, cues)
    with ThreadPoolExecutor(max_workers=4) as pool:
        clips = list(pool.map(lambda key: speak(client, lines[key], language), cues))
    return [
        {"id": key, "rep": rep, "text": lines[key], "audio": clip}
        for (key, (rep, _)), clip in zip(cues.items(), clips)
    ]


def read_command(client, audio, filename, content_type):
    """Turn "give me fifteen squats", in any language, into settings."""
    heard = client.speech_to_text.transcribe(
        file=(filename, audio, content_type),
        model="saaras:v4",
        mode="transcribe",
        language_code="unknown",
    )
    text = (heard.transcript or "").strip()
    if not text:
        raise NothingHeard()
    answers = client.decisions.create(
        model="sarvam-prism",
        state=text,
        questions={
            "start": {
                "type": "noul",
                "instructions": "Does the speaker want to start exercising now?",
            },
            "target": {
                "type": "choice",
                "instructions": "How many squats does the speaker ask for?",
                "criteria": {
                    **{str(n): f"Closest to {n} squats" for n in TARGETS},
                    "none": "The speaker does not say a number",
                },
            },
        },
    ).answers
    target = answers["target"].choice
    return {
        "heard": text,
        "language": heard.language_code if heard.language_code in LANGUAGES else None,
        "start": answers["start"].noul >= 0.5,
        "target": int(target) if target != "none" else None,
    }
