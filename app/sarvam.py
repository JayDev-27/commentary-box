"""Everything that talks to Sarvam.

build_set:    Sarvam 105B writes a set's commentary for two, and Bulbul voices them both.
speak_as:     Content Studio's voice cloning calls it in the player's own voice instead.
follow:       Saaras Realtime hears the player read aloud, to light up each word.
makes_sense:  Prism reads whatever was written first, and gibberish is written again.
read_command: Saaras hears a spoken command, Sarvam Prism decides what it means.
interview:    all four. Saaras hears the athlete's answer after the set, unless they typed it, Prism
              judges the mood, 105B replies in character and Bulbul says it.
match_report: 105B writes up the set, Sarvam Translate puts it in a friend's language.
read_plan:    Document AI finds the exercise in a photo of a workout plan.
diary_note:   Dictate turns a spoken note after the set into a tidy diary entry.
call_link:    a Voice Agent takes a live call; this gets the link for one.
review:       a Token Factory model rules on the set from its measurements.
"""

import asyncio
import base64
import json
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor

import httpx
from sarvamai import RealtimeAudioInput, RealtimeEnd
from sarvamai.core.api_error import ApiError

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
    "ml-IN": ("Malayalam", "midhun_ml_companion"),
    "od-IN": ("Odia", "manas_or_customer"),
}
# The woman beside him at the desk. No sports voices here, so these are the liveliest ones
# that Saaras still heard correctly. Bulbul has no Punjabi woman: a Hindi one reads it.
HER_VOICES = {
    "hi-IN": "ritu_hi_social_lively",
    "en-IN": "ritu_en_reels",
    "bn-IN": "roopa_bn_conversational",
    "gu-IN": "pooja_gu_customer",
    "kn-IN": "chaitra_kn_conversation",
    "mr-IN": "mrunal_mr_narration",
    "pa-IN": "ritu_hi_social_lively",
    "ta-IN": "meenakshi_ta_narration",
    "te-IN": "harika_te_stories_dramatic",
    "ml-IN": "anagha_ml_companion",
    "od-IN": "rashmita_or_companion",
}
# Saaras Realtime and Dictate call Odia or-IN. Everything else we use says od-IN.
LIVE_CODES = {"od-IN": "or-IN"}
EXERCISES = {  # one, many
    "squats": ("squat", "squats"),
    "pushups": ("push-up", "push-ups"),
    "lunges": ("lunge", "lunges"),
    "jacks": ("jumping jack", "jumping jacks"),
    "pullups": ("pull-up", "pull-ups"),
    "skips": ("rope jump", "rope jumps"),
    "steps": ("running step", "running steps"),
}
FAST = {"skips": 0.56, "steps": 0.36}  # seconds each one takes: too quick to call one by one
TRIES = 3  # how often to ask again for lines we cannot use
MIN_TARGET, MAX_TARGET = 5, 30  # a workout plan may ask for any number between these
LIMITS = {**{name: (MIN_TARGET, MAX_TARGET) for name in EXERCISES}, "skips": (20, 100), "steps": (30, 200)}
TARGETS = {
    **{name: (10, 15, 20) for name in EXERCISES},
    "pullups": (5, 8, 10),
    "skips": (20, 30, 50),
    "steps": (30, 50, 100),
}
PLAN_SECONDS = 60  # longest wait for Document AI
IN_A_PLAN = {
    "squats": "squats, स्क्वाट, ஸ்குவாட்",
    "pushups": "push-ups, press-ups, पुश-अप, புஷ்-அப்",
    "lunges": "lunges, लंज, லஞ்ச்",
    "jacks": "jumping jacks, star jumps, जंपिंग जैक्स, ஜம்பிங் ஜாக்ஸ்",
    "pullups": "pull-ups, chin-ups, पुल-अप, புல்-அப்",
    "skips": "skipping, jump rope, रस्सी कूद, ஸ்கிப்பிங்",
    "steps": "running or jogging on the spot, high knees, counted in steps",
}


def plan_fields(exercise):
    one, many = EXERCISES[exercise]
    return {
        "exercise": {
            "type": "string",
            "description": f"The {one} exercise as written in the workout plan, in any language or script "
            f"({IN_A_PLAN[exercise]}). Null if the plan has no {many}.",
        },
        "sets": {"type": "integer", "description": f"How many sets of {many}"},
        "reps": {"type": "integer", "description": f"How many {many} in one set"},
    }


UMPIRE = {
    "model": "deepseekv4.1-flash-1214",  # got the facts right most often, in about a second
    "reasoning_effort": "none",  # thinking would use up the token limit
}
# The live call: https://indus.sarvam.ai/samvaad. An agent has one voice, so there are two of them,
# "Commentary Box" and "Commentary Box Her", with the same instructions. Names, not secrets.
VOICE_WORKSPACE = (
    "https://apps.sarvam.ai/api/app-runtime/orgs/019e90ca-5318-71dc-b3d1-d783d3be94d4"
    "/workspaces/019e90ca-5351-7380-97fe-3701df62c212"
)
VOICE_AGENTS = {"man": "Commentary--8e9c9fb6-c95c", "woman": "Commentary--0749001d-d979"}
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


class NotInPlan(Exception):
    """The workout plan does not ask for this exercise, or could not be read."""


class BadScript(Exception):
    """The model did not return usable commentary."""


def quick_moments(target, exercise):
    """Skips and steps come faster than anyone can speak, so share out as many calls as there is time for."""
    many = EXERCISES[exercise][1]
    parts = max(2, min(5, int(target * FAST[exercise] / 3.4)))
    for part in range(1, parts):
        rep = target * part // parts
        if part == parts - 1 and part > 1:
            yield rep, f"Only {target - rep} {many} left. Last-over tension."
        elif rep * 2 == target:
            yield rep, f"Halfway there! {rep} {many} done."
        else:
            yield rep, f"{rep} {many} done, the pace is building."


def plan_cues(target, best, exercise="squats"):
    """The moments that get a line: id -> (rep that triggers it, what happens)."""
    record = target > best > 0
    one, many = EXERCISES[exercise]
    cues = {
        "start": (None, "The athlete walks out and is about to begin. Welcome them."),
        "shallow": (None, f"That {one} was not deep enough. Tease them kindly to go lower."),
        "idle": (None, f"The athlete is resting between {many}. Tell them to come back when ready."),
    }
    moments = [
        (1, f"First {one} done. Off the mark!"),
        (target // 2, f"{'Nearly halfway' if target % 2 else 'Halfway there'}! {target // 2} {many} done."),
        (target * 3 // 4, f"{target * 3 // 4} {many} done, the chase is on, pressure building."),
        (target - 1, f"Only 1 {one} left. Last-ball tension."),
    ]
    if exercise == "jacks" and target >= 10:  # one a second: leave time to finish each line
        moments = [
            (2, f"The first {many} done. Off the mark!"),
            moments[1],
            (target - 3, f"Only 3 {many} left. Last-over tension."),
        ]
    if exercise in FAST:
        moments = quick_moments(target, exercise)
    for rep, event in moments:
        cues[f"rep_{rep}"] = (rep, event)
    cues[f"rep_{target}"] = (
        target,
        f"Set complete: {target} {many}!"
        + (f" A new personal record, beating {best}!" if record else " Huge celebration."),
    )
    cues["interview"] = (
        None,
        "The set is over. Ask the athlete: so, how did that feel?",
    )
    if exercise == "jacks":
        cues["start"] = (None, "Welcome the athlete. Jump wide with both hands overhead, then jump closed.")
        cues["shallow"] = (None, "Incomplete jumping jack. Encourage both arms overhead and feet wide together.")
    if exercise == "lunges":
        cues["start"] = (None, "Welcome the athlete. Each completed lunge counts once, either leg.")
    if exercise == "pullups":
        cues["start"] = (None, "Welcome the athlete, hanging from the bar and about to begin.")
        cues["shallow"] = (None, "The chin did not get over the bar, so that one does not count. Tease them kindly to pull higher.")
    if exercise in FAST:
        del cues["shallow"]  # there is no such thing as half a skip
    return cues


def hers(cues):
    """The moments she calls: every other rep, the asides between them and the interview."""
    reps = [key for key, (rep, _) in cues.items() if rep]
    return {"shallow", "idle", "interview", *reps[1::2]}


def spelled(exercise, language):
    """How to write the exercise: 105B's Hindi sometimes had "लंग्स", which is lungs."""
    if exercise == "lunges" and language in ("hi-IN", "mr-IN"):
        return "Always write lunge and lunges as लंज, never लंग्स. "
    return ""


def written_in(language):
    """How to tell the writer which language and letters to use."""
    script = "the Latin alphabet" if language == "en-IN" else "its own script"
    return f"{LANGUAGES[language][0]} only, in {script}"


def mostly_latin(text):
    # Vowel signs are not letters to Python, so count everything but spaces and punctuation.
    letters = [c for c in text if unicodedata.category(c)[0] in "LM"]
    return sum(c.isascii() for c in letters) * 4 > len(letters) * 3


def mixes_scripts(text):
    """Whether two Indian alphabets appear together, such as an Odia letter in a Punjabi word."""
    letters = (c for c in text if unicodedata.category(c)[0] in "LM")
    return len({unicodedata.name(c, "?").split()[0] for c in letters if not c.isascii()} - {"LATIN"}) > 1


def babbles(line):
    """Whether the same word comes four times in a row, such as "wait, wait, wait, wait"."""
    words = re.sub(r"[,.!?।…]", " ", line.lower()).split()
    return any(len(set(words[n:n + 4])) == 1 for n in range(len(words) - 3))


def makes_sense(client, text, language):
    """Whether this is real language. Now and then 105B writes Punjabi letters that spell nothing.

    Real commentary scored 0.64 or more in every language, gibberish 0.05.
    """
    try:
        real = client.decisions.create(
            model="sarvam-prism",
            state=text,
            questions={
                "real": {
                    "type": "noul",
                    "instructions": f"Is this real {LANGUAGES[language][0]} that a native speaker would "
                    "understand? English words mixed in are fine. Answer no if the words are made up "
                    "or make no sense.",
                },
            },
        ).answers["real"].noul
    except (ApiError, httpx.TransportError):
        return True  # a missing check must not cost the player their commentary
    return real >= 0.4


def write(client, language, system, prompt, keys, **options):
    """Have a model (Sarvam 105B unless told otherwise) write one line for each key.

    Tries again if it rambles past the token limit, which cuts off the JSON, writes gibberish or
    says one word over and over.
    """
    for _ in range(TRIES):
        try:
            lines = write_once(client, system, prompt, keys, **options)
        except BadScript:
            continue
        text = "\n".join(lines.values())
        if not any(map(babbles, lines.values())) and not mixes_scripts(text) and makes_sense(client, text, language):
            return lines
    raise BadScript()


def write_once(client, system, prompt, keys, model="sarvam-105b-conversations", **options):
    result = client.chat.completions_v2(
        model=model,
        **options,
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


def write_script(client, language, cues, exercise):
    one, many = EXERCISES[exercise]
    correction = {
        "jacks": " except to coordinate overhead hands and wide feet on incomplete jumps",
        "pullups": " except to pull higher when the chin is not over the bar",
        "skips": "",
        "steps": "",
    }.get(exercise, f" except to go lower when a {one} is shallow")
    system = (
        "You are a thrilling, funny cricket commentator calling someone's "
        f"{many} live. Write in natural spoken {written_in(language)}; common "
        "cricket words may stay in English. Write one line for each moment, at "
        "most 8 words, building excitement from first to last. Give no exercise "
        f"advice{correction}. {RULES} {spelled(exercise, language)}"
        # Naming the speaker of each line made Telugu ramble in 6 tries of 8; this never did.
        "The lines are read by two different people, so never mention yourself. Write "
        "only the words that are spoken, with no name or label before them."
    )
    moments = "\n".join(f"{key}: {event}" for key, (_, event) in cues.items())
    lines = write(client, language, system, moments, cues)
    # Once in a long while a line still starts with its speaker ("Man: ..."), which would be read out.
    # Hindi lines sometimes end with "!.".
    return {key: re.sub(r"([!?])\.$", r"\1", re.sub(r"^\s*[^\s:]{1,14}:\s+(?=\S)", "", line).strip()) for key, line in lines.items()}


def speak(client, text, language, by="man"):
    result = client.text_to_speech.convert(
        text=text,
        language_code=language,
        model="bulbul:v4-flash",
        speaker=HER_VOICES[language] if by == "woman" else LANGUAGES[language][1],
        pace=1.15,
        temperature=0.8,
        output_audio_codec="mp3",
        enable_preprocessing=True,
    )
    return result.audios[0]  # base64 MP3


def speak_as(client, text, language, clip):
    """Say a line in the voice of a short recording. Nothing is saved at Sarvam as a voice.

    A copied voice often babbles on after its line, so Saaras listens to each one and
    we keep the take with the fewest words too many or too few.
    """
    best = None
    for _ in range(TRIES):
        result = client.voice_cloning.convert(
            text=text,
            ref_audio=("voice.wav", clip, "audio/wav"),
            language_code=language,
            pace=1.1,
            output_audio_codec="mp3",
        )
        audio = result.audio or result.audio_b64
        heard = client.speech_to_text.transcribe(
            file=("line.mp3", base64.b64decode(audio), "audio/mpeg"),
            model="saaras:v4",
            mode="transcribe",
            language_code=language,
        ).transcript or ""
        off = abs(len(heard.split()) - len(text.split()))
        if best is None or off < best[0]:
            best = (off, audio)
        if not off:
            break
    return best[1]


async def follow(client, language, sound, show):
    """Send live sound to Saaras and show() its words as they come.

    sound: yields 16 kHz, 16-bit, one-channel chunks until the player stops.
    """
    async with client.speech_to_text_realtime_streaming.connect(
        model="saaras:v4",
        language_code=LIVE_CODES.get(language, language),
        stream_type="fast",
        encoding="linear16",
        sample_rate="16000",
    ) as live:

        async def send():
            async for chunk in sound:
                await live.send_realtime_audio_input(RealtimeAudioInput(audio=base64.b64encode(chunk).decode()))
            await live.send_realtime_end(RealtimeEnd())

        sending = asyncio.ensure_future(send())
        try:
            async for message in live:
                if message.event in ("transcript.partial", "transcript.final"):
                    await show({
                        "part": message.utterance_idx,
                        "text": message.text,
                        "final": message.event == "transcript.final",
                    })
                elif message.event == "session.end" or (message.event == "error" and message.is_fatal):
                    break
        finally:
            sending.cancel()


def build_set(client, language, target, best, clip=None, exercise="squats"):
    """Write and voice a whole set up front, so no line is late during it.

    With a clip of the player's voice, they call their own set. The interview question
    stays with the usual commentator: nobody interviews themselves.
    """
    cues = plan_cues(target, best, exercise)
    lines = write_script(client, language, cues, exercise)
    by = {
        key: "me" if clip and key != "interview" else "woman" if key in hers(cues) else "man"
        for key in cues
    }
    with ThreadPoolExecutor(max_workers=6 if clip else 4) as pool:
        clips = list(pool.map(
            lambda key: speak_as(client, lines[key], language, clip)
            if by[key] == "me" else speak(client, lines[key], language, by[key]),
            cues,
        ))
    return [
        {"id": key, "rep": rep, "text": lines[key], "audio": audio, "by": by[key]}
        for (key, (rep, _)), audio in zip(cues.items(), clips)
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


def read_command(client, exercise, *recording):
    """Turn "give me fifteen squats", in any language, into settings."""
    many = EXERCISES[exercise][1]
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
                "instructions": f"How many {many} does the speaker ask for?",
                "criteria": {
                    **{str(n): f"Closest to {n} {many}" for n in TARGETS[exercise]},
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


def interview(client, language, exercise, reps, question, answer):
    """Reply, in character and out loud, to the athlete's answer after a set: typed words, or a recording."""
    text = answer if isinstance(answer, str) else hear(client, *answer)[0]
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
        "You are a funny, warm cricket commentator, a woman, interviewing someone who just "
        f"finished {reps} {EXERCISES[exercise][1]}. Reply in natural spoken {written_in(language)}"
        "; common cricket words may stay in English. Pick up on "
        "something they actually said without repeating it back, then sign off. "
        "Do not address them as a man, a woman, a son or a daughter: you do not know. "
        f"At most 25 words, and ask nothing back. {MOODS[mood][1]} Give no exercise advice. {RULES}"
    )
    prompt = f"You asked: {question}\nThey answered: {text}"
    reply = write(client, language, system, prompt, ["reply"])["reply"]
    return {"heard": text, "mood": mood, "text": reply, "audio": speak(client, reply, language, "woman")}  # she asked the question


def translate(client, text, source, target):
    if source == target:
        return text
    return client.text.translate(
        input=text,
        source_language_code=source,
        target_language_code=target,
        model="sarvam-translate:v1",  # Mayura changed the meaning too often
    ).translated_text


def match_report(client, language, friend, target, best, exercise="squats", watched=False):
    """Write up a finished set like a sports page, in two languages.

    watched: our 3D athlete did it and the player only looked on, so the report must not claim it for them.
    """
    many = EXERCISES[exercise][1]
    # In other letters, Sarvam Translate took lunges for bribes and steps for feet. The English words come out right.
    in_english = (f"Always write the words {many} in English letters, even inside another script. "
                  if exercise in ("lunges", "steps", "skips") else "")
    system = (
        "You write short, playful sports-page notes for a friend about a set of "
        f"{many}, the exercise. Write in simple, natural {written_in(language)}. "
        + ("Speak as somebody who watched a computer-made 3D athlete do the set, without showing "
           "gender. The headline is at most 6 words. The report is 2 short sentences: "
           f"what the 3D athlete did, then a friendly dare to my friend to do more {many} than the athlete, not than me. "
           if watched else
           "Speak as the player, in the first person, without showing "
           "gender. The headline is at most 6 words. The report is 2 short sentences: "
           f"what I did, then a friendly dare to my friend to do more {many} than me. ")
        + f"Say {many}, not reps, runs, score or century. State only the facts given, "
        "and call nothing a record unless the facts do. No idioms, no insults and no exercise "
        f"advice. {in_english}{RULES}"
    )
    facts = f"I watched a 3D athlete finish {target} {many}." if watched else f"I finished {target} {many}."
    if target > best > 0 and not watched:
        facts += f" That is my new personal record. My old one was {best}."
    lines = write(client, language, system, facts, ["headline", "report"])
    with ThreadPoolExecutor(max_workers=2) as pool:
        headline, report = pool.map(
            lambda key: translate(client, lines[key], language, friend), lines
        )
    return {**lines, "friend": {"headline": headline, "report": report}}


def read_plan(client, language, exercise, *upload):
    """Find one exercise in a photo or PDF of a workout plan."""
    data, filename, content_type = upload
    job = client.doc_ai.extract(
        file=[(filename, data, content_type)],
        schema=json.dumps({"type": "object", "properties": plan_fields(exercise)}),
        language=language,
        mode="basic",
    )
    deadline = time.monotonic() + PLAN_SECONDS
    while (status := client.doc_ai.get_status(job.job_id).status) not in (
        "completed", "partially_completed", "failed", "rejected"
    ):
        if time.monotonic() > deadline:
            raise TimeoutError()
        time.sleep(1)
    if status not in ("completed", "partially_completed"):
        raise NotInPlan()
    found = client.doc_ai.get_results(job.job_id).result or {}
    reps, sets = found.get("reps"), found.get("sets")
    if not found.get("exercise") or not isinstance(reps, int) or reps < 1:
        raise NotInPlan()
    fewest, most = LIMITS[exercise]
    return {
        "exercise": str(found["exercise"])[:80],
        "reps": reps,
        "sets": sets if isinstance(sets, int) and sets > 0 else 1,
        "target": max(fewest, min(most, reps)),
    }


def diary_note(client, language, *recording):
    """Clean up a spoken note: no fillers or false starts, same words otherwise."""
    audio, filename, content_type = recording
    note = client.dictate.transcribe(
        file=(filename, audio, content_type),
        language_code=LIVE_CODES.get(language, language),
        style={
            "preset": "clean",
            "rules": "A short first-person training diary entry. Keep every fact the speaker "
            "gives and add none. Write in the language they spoke.",
        },
    )
    text = (note.text or "").strip()
    if not text:
        raise NothingHeard()
    return {"text": text[:600]}


def what_stands_out(squats, exercise="squats"):
    """The one thing worth telling the player, found by arithmetic, not by the model."""
    many = EXERCISES[exercise][1]
    full = [squat for squat in squats if squat["counted"]]
    shallow = len(squats) - len(full)
    if exercise == "jacks" and shallow:
        return "Some jumping jacks were incomplete. Coordinate wide feet with hands overhead and return together."
    up = exercise == "pullups"
    if shallow >= 2 and shallow * 5 >= len(squats):
        if up:
            return "Several pull-ups stopped with the chin below the bar. Suggest pulling a little higher."
        return f"Several {many} were too shallow to count. Suggest going a little lower."
    third = len(full) // 3
    if third:
        def change(key):
            first, last = (sum(s[key] for s in part) / third for part in (full[:third], full[-third:]))
            return first, last

        first, last = change("angle")
        if last - first >= 8 and up:
            return "The pull-ups got lower towards the end. Suggest reaching the same height to the last one."
        if last - first >= 8:
            return f"The {many} got shallower towards the end. Suggest keeping the same depth to the last one."
        first, last = change("seconds")
        if last >= first * 1.35:
            return f"The {many} slowed down towards the end. Suggest an even pace from the start."
        if last <= first * 0.7:
            return f"The {many} got faster and rushed towards the end. Suggest keeping them slow and even."
    if full and max(s["angle"] for s in full) - min(s["angle"] for s in full) >= 20:
        return f"Some {many} were much {'higher' if up else 'deeper'} than others. Suggest reaching the same {'height' if up else 'depth'} every time."
    return f"{'Height' if up else 'Depth'} and pace were steady from first to last. Suggest keeping exactly that up next set."


def review(client, language, squats, exercise="squats"):
    """A third umpire's ruling on the set, spoken. The page shows the numbers itself."""
    system = (
        "You are the third umpire in a cricket match, giving your ruling on someone's set of "
        f"{EXERCISES[exercise][1]} after the replay. Write in natural spoken {written_in(language)}; common cricket "
        "words may stay in English. verdict: a fun ruling that says plainly what stood out, at most 14 "
        "words. tip: the suggested thing to try next set, friendly, at most 16 words. Use only "
        "what you are told. Use no numbers and do not say how many were done. Nothing "
        f"medical, and no other exercise advice. {spelled(exercise, language)}{RULES}"
        + ("" if language == "en-IN" else " Never write it in English letters.")
    )
    for _ in range(3):
        lines = write(client, language, system, what_stands_out(squats, exercise), ["verdict", "tip"], **UMPIRE)
        # It sometimes writes Hindi in English letters, which Bulbul would misread.
        if language == "en-IN" or not any(map(mostly_latin, lines.values())):
            break
    else:
        raise BadScript()
    return {**lines, "audio": speak(client, f"{lines['verdict']} {lines['tip']}", language)}


def call_link(key, by="man"):
    """A link that starts one live call. It works once, so the browser may have it."""
    answer = httpx.get(
        f"{VOICE_WORKSPACE}/apps/{VOICE_AGENTS[by]}/url", params={"interaction_type": "call"}, headers={"X-API-Key": key}, timeout=15
    )
    answer.raise_for_status()
    link = answer.json()
    if not isinstance(link, dict):
        raise ValueError("unexpected answer")
    return {"url": link["url"], "reference_id": link["reference_id"]}
