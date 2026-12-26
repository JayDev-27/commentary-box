"""Everything that talks to Sarvam.

build_set:    Sarvam 105B writes a set's commentary, Bulbul voices it.
read_command: Saaras hears a spoken command, Sarvam Prism decides what it means.
interview:    all four. Saaras hears the athlete's answer after the set, Prism
              judges the mood, 105B replies in character and Bulbul says it.
match_report: 105B writes up the set, Sarvam Translate puts it in a friend's language.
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
# A friend can also read the match report in these.
FRIEND_LANGUAGES = {
    **{code: name for code, (name, _) in LANGUAGES.items()},
    "ml-IN": "Malayalam",
    "od-IN": "Odia",
}
TARGETS = (10, 15, 20)
RULES = (
    "Never name real people. Never comment on the athlete's body or looks. "
    "No jokes about betting or match-fixing. No emoji."
)
# What Prism listens for in an answer: mood -> (how to spot it, how to reply).
MOODS = {
    "hurt": (
        "Mentions pain, injury, dizziness or feeling unwell",
        "Drop the jokes. Tell them kindly to stop and rest, and to see a doctor if it does not pass.",
    ),
    "tired": ("Tired or found it hard", "Salute the effort with warm humour."),
    "proud": ("Happy, proud or wants more", "Match their energy and hype them up."),
    "joking": ("Joking, teasing or boasting", "Joke back, playfully."),
    "other": ("None of the others", "Reply warmly to what they said."),
}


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
    cues["interview"] = (
        None,
        "The set is over. Ask the athlete: so, how did that feel?",
    )
    return cues


def written_in(language):
    """How to tell the writer which language and letters to use."""
    script = "the Latin alphabet" if language == "en-IN" else "its own script"
    return f"{LANGUAGES[language][0]} only, in {script}"


def write(client, system, prompt, keys):
    """Have Sarvam 105B write one line for each key, with one retry.

    Now and then it rambles past the token limit, which cuts off the JSON.
    """
    try:
        return write_once(client, system, prompt, keys)
    except BadScript:
        return write_once(client, system, prompt, keys)


def write_once(client, system, prompt, keys):
    result = client.chat.completions_v2(
        model="sarvam-105b-conversations",
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        temperature=0.5,
        max_tokens=1500,
        response_format={
            "type": "json_schema",
            "json_schema": {
                "name": "commentary",
                "strict": True,
                "schema": {
                    "type": "object",
                    "properties": {key: {"type": "string"} for key in keys},
                    "required": list(keys),
                    "additionalProperties": False,
                },
            },
        },
    )
    try:
        script = json.loads(result.choices[0].message.content or "")
        lines = {key: script[key].strip()[:300] for key in keys}
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise BadScript() from error
    # It sometimes leaks a stray tag, which Bulbul would read out.
    if not all(lines.values()) or any("<" in line for line in lines.values()):
        raise BadScript()
    return lines


def write_script(client, language, cues):
    system = (
        "You are a thrilling, funny cricket commentator calling someone's "
        f"squats live. Write in natural spoken {written_in(language)}; common "
        "cricket words may stay in English. Write one line for each moment, at "
        "most 8 words, building excitement from first to last. Give no exercise "
        f"advice except to go lower when a squat is shallow. {RULES}"
    )
    moments = "\n".join(f"{key}: {event}" for key, (_, event) in cues.items())
    return write(client, system, moments, cues)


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


def hear(client, audio, filename, content_type):
    """Transcribe speech in any language: (text, language code)."""
    heard = client.speech_to_text.transcribe(
        file=(filename, audio, content_type),
        model="saaras:v4",
        mode="transcribe",
        language_code="unknown",
    )
    text = (heard.transcript or "").strip()
    if not text:
        raise NothingHeard()
    return text, heard.language_code


def read_command(client, *recording):
    """Turn "give me fifteen squats", in any language, into settings."""
    text, language = hear(client, *recording)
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
        "language": language if language in LANGUAGES else None,
        "start": answers["start"].noul >= 0.5,
        "target": int(target) if target != "none" else None,
    }


def interview(client, language, reps, question, *recording):
    """Reply, in character and out loud, to the athlete's answer after a set."""
    text, _ = hear(client, *recording)
    mood = client.decisions.create(
        model="sarvam-prism",
        state=text,
        questions={
            "mood": {
                "type": "choice",
                "instructions": "How does the speaker feel after their workout?",
                "criteria": {mood: sign for mood, (sign, _) in MOODS.items()},
            },
        },
    ).answers["mood"].choice
    system = (
        "You are a funny, warm cricket commentator interviewing someone who just "
        f"finished {reps} squats. Reply in natural spoken {written_in(language)}"
        "; common cricket words may stay in English. Pick up on "
        "something they actually said without repeating it back, then sign off. "
        f"At most 25 words, and ask nothing back. {MOODS[mood][1]} Give no exercise advice. {RULES}"
    )
    prompt = f"You asked: {question}\nThey answered: {text}"
    reply = write(client, system, prompt, ["reply"])["reply"]
    return {"heard": text, "mood": mood, "text": reply, "audio": speak(client, reply, language)}


def translate(client, text, source, target):
    if source == target:
        return text
    return client.text.translate(
        input=text,
        source_language_code=source,
        target_language_code=target,
        model="sarvam-translate:v1",  # Mayura changed the meaning too often
    ).translated_text


def match_report(client, language, friend, target, best):
    """Write up a finished set like a sports page, in two languages."""
    system = (
        "You write short, playful sports-page notes for a friend about a set of "
        f"exercise squats. Write in simple, natural {written_in(language)}. "
        "Speak as the player, in the first person, without showing "
        "gender. The headline is at most 6 words. The report is 2 short sentences: "
        "what I did, then a friendly dare to my friend to do more squats than me. "
        "Say squats, not reps, runs, score or century. State only the facts given, "
        "and call nothing a record unless the facts do. No idioms, no insults and no exercise "
        f"advice. {RULES}"
    )
    facts = f"I finished {target} squats."
    if target > best > 0:
        facts += f" That is my new personal record. My old one was {best}."
    lines = write(client, system, facts, ["headline", "report"])
    with ThreadPoolExecutor(max_workers=2) as pool:
        headline, report = pool.map(
            lambda key: translate(client, lines[key], language, friend), lines
        )
    return {**lines, "friend": {"headline": headline, "report": report}}
