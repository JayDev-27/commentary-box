"""One spoken turn through four Sarvam models.

Saaras v4 (speech to text) -> Sarvam Prism (intent) -> Sarvam 105B (reply)
-> Bulbul v4 Flash (speech).
"""

# Languages Bulbul can speak. Saaras understands more than this.
SPOKEN = {
    "hi-IN": "Hindi",
    "bn-IN": "Bengali",
    "gu-IN": "Gujarati",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
    "mr-IN": "Marathi",
    "od-IN": "Odia",
    "pa-IN": "Punjabi",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "en-IN": "Indian English",
}
FALLBACK_LANGUAGE = "hi-IN"
VOICE = "shubh_hi_ecomm"

INTENTS = {
    "question": "The speaker wants information or an explanation",
    "request": "The speaker wants something done for them",
    "chat": "The speaker is greeting, sharing or making conversation",
}


class NothingHeard(Exception):
    """The recording had no speech in it."""


def transcribe(client, audio, filename, content_type):
    result = client.speech_to_text.transcribe(
        file=(filename, audio, content_type),
        model="saaras:v4",
        mode="transcribe",
        language_code="unknown",
    )
    text = (result.transcript or "").strip()
    if not text:
        raise NothingHeard()
    return text, result.language_code


def read_intent(client, text):
    result = client.decisions.create(
        model="sarvam-prism",
        state=text,
        questions={
            "intent": {
                "type": "choice",
                "instructions": "What does the speaker want?",
                "criteria": INTENTS,
            }
        },
    )
    answer = result.answers["intent"]
    return answer.choice, answer.confidence


def write_reply(client, text, history, language, intent):
    system = (
        "You are a warm, quick voice companion. Reply only in "
        f"{SPOKEN[language]}, in its own script, in at most two short spoken "
        "sentences. No lists, emoji or markdown. "
        f"What the speaker wants: {INTENTS[intent]}."
    )
    result = client.chat.completions_v2(
        model="sarvam-105b-conversations",
        messages=[
            {"role": "system", "content": system},
            *history,
            {"role": "user", "content": text},
        ],
        temperature=0.6,
        max_tokens=300,
    )
    return (result.choices[0].message.content or "").strip()


def speak(client, text, language):
    result = client.text_to_speech.convert(
        text=text[:2500],
        language_code=language,
        model="bulbul:v4-flash",
        speaker=VOICE,
    )
    return result.audios[0]  # base64 WAV


def run_turn(client, audio, filename, content_type, history):
    heard, detected = transcribe(client, audio, filename, content_type)
    language = detected if detected in SPOKEN else FALLBACK_LANGUAGE
    intent, confidence = read_intent(client, heard)
    reply = write_reply(client, heard, history, language, intent)
    return {
        "heard": heard,
        "detected_language": detected,
        "reply_language": language,
        "intent": intent,
        "intent_confidence": confidence,
        "reply": reply,
        "audio": speak(client, reply, language),
    }
