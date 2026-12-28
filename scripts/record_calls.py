"""Record the calls that every set can fall back on: numbers for the quiet reps, and a few lines for
a day when Sarvam cannot be reached. Bulbul says them, 105B writes the lines, Saaras checks each one.

    .venv/bin/python -m scripts.record_calls          # every language
    .venv/bin/python -m scripts.record_calls ta-IN    # one of them

Writes app/static/calls/<language>.json. The site plays these files and never runs this.
"""

import base64
import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from pathlib import Path

from dotenv import load_dotenv
from sarvamai.core.api_error import ApiError

from app.main import get_client
from app.sarvam import LANGUAGES, RULES, speak, write, written_in

FOLDER = Path(__file__).parent.parent / "app" / "static" / "calls"
TAKES = 4

# 1 to 29. A set never needs 30: its last rep always has a line of its own.
NUMBERS = {
    "en-IN": "One, Two, Three, Four, Five, Six, Seven, Eight, Nine, Ten, Eleven, Twelve, Thirteen, Fourteen, Fifteen, Sixteen, Seventeen, Eighteen, Nineteen, Twenty, Twenty-one, Twenty-two, Twenty-three, Twenty-four, Twenty-five, Twenty-six, Twenty-seven, Twenty-eight, Twenty-nine",
    "hi-IN": "एक, दो, तीन, चार, पाँच, छह, सात, आठ, नौ, दस, ग्यारह, बारह, तेरह, चौदह, पंद्रह, सोलह, सत्रह, अठारह, उन्नीस, बीस, इक्कीस, बाईस, तेईस, चौबीस, पच्चीस, छब्बीस, सत्ताईस, अट्ठाईस, उनतीस",
    "bn-IN": "এক, দুই, তিন, চার, পাঁচ, ছয়, সাত, আট, নয়, দশ, এগারো, বারো, তেরো, চৌদ্দ, পনেরো, ষোলো, সতেরো, আঠারো, উনিশ, কুড়ি, একুশ, বাইশ, তেইশ, চব্বিশ, পঁচিশ, ছাব্বিশ, সাতাশ, আটাশ, ঊনত্রিশ",
    "gu-IN": "એક, બે, ત્રણ, ચાર, પાંચ, છ, સાત, આઠ, નવ, દસ, અગિયાર, બાર, તેર, ચૌદ, પંદર, સોળ, સત્તર, અઢાર, ઓગણીસ, વીસ, એકવીસ, બાવીસ, ત્રેવીસ, ચોવીસ, પચ્ચીસ, છવ્વીસ, સત્તાવીસ, અઠ્ઠાવીસ, ઓગણત્રીસ",
    "kn-IN": "ಒಂದು, ಎರಡು, ಮೂರು, ನಾಲ್ಕು, ಐದು, ಆರು, ಏಳು, ಎಂಟು, ಒಂಬತ್ತು, ಹತ್ತು, ಹನ್ನೊಂದು, ಹನ್ನೆರಡು, ಹದಿಮೂರು, ಹದಿನಾಲ್ಕು, ಹದಿನೈದು, ಹದಿನಾರು, ಹದಿನೇಳು, ಹದಿನೆಂಟು, ಹತ್ತೊಂಬತ್ತು, ಇಪ್ಪತ್ತು, ಇಪ್ಪತ್ತೊಂದು, ಇಪ್ಪತ್ತೆರಡು, ಇಪ್ಪತ್ತಮೂರು, ಇಪ್ಪತ್ತನಾಲ್ಕು, ಇಪ್ಪತ್ತೈದು, ಇಪ್ಪತ್ತಾರು, ಇಪ್ಪತ್ತೇಳು, ಇಪ್ಪತ್ತೆಂಟು, ಇಪ್ಪತ್ತೊಂಬತ್ತು",
    "mr-IN": "एक, दोन, तीन, चार, पाच, सहा, सात, आठ, नऊ, दहा, अकरा, बारा, तेरा, चौदा, पंधरा, सोळा, सतरा, अठरा, एकोणीस, वीस, एकवीस, बावीस, तेवीस, चोवीस, पंचवीस, सव्वीस, सत्तावीस, अठ्ठावीस, एकोणतीस",
    "pa-IN": "ਇੱਕ, ਦੋ, ਤਿੰਨ, ਚਾਰ, ਪੰਜ, ਛੇ, ਸੱਤ, ਅੱਠ, ਨੌਂ, ਦਸ, ਗਿਆਰਾਂ, ਬਾਰਾਂ, ਤੇਰਾਂ, ਚੌਦਾਂ, ਪੰਦਰਾਂ, ਸੋਲਾਂ, ਸਤਾਰਾਂ, ਅਠਾਰਾਂ, ਉੱਨੀ, ਵੀਹ, ਇੱਕੀ, ਬਾਈ, ਤੇਈ, ਚੌਵੀ, ਪੱਚੀ, ਛੱਬੀ, ਸਤਾਈ, ਅਠਾਈ, ਉਨੱਤੀ",
    "ta-IN": "ஒன்று, இரண்டு, மூன்று, நான்கு, ஐந்து, ஆறு, ஏழு, எட்டு, ஒன்பது, பத்து, பதினொன்று, பன்னிரண்டு, பதிமூன்று, பதினான்கு, பதினைந்து, பதினாறு, பதினேழு, பதினெட்டு, பத்தொன்பது, இருபது, இருபத்தொன்று, இருபத்திரண்டு, இருபத்திமூன்று, இருபத்திநான்கு, இருபத்தைந்து, இருபத்தாறு, இருபத்தேழு, இருபத்தெட்டு, இருபத்தொன்பது",
    "te-IN": "ఒకటి, రెండు, మూడు, నాలుగు, ఐదు, ఆరు, ఏడు, ఎనిమిది, తొమ్మిది, పది, పదకొండు, పన్నెండు, పదమూడు, పద్నాలుగు, పదిహేను, పదహారు, పదిహేడు, పద్దెనిమిది, పంతొమ్మిది, ఇరవై, ఇరవై ఒకటి, ఇరవై రెండు, ఇరవై మూడు, ఇరవై నాలుగు, ఇరవై ఐదు, ఇరవై ఆరు, ఇరవై ఏడు, ఇరవై ఎనిమిది, ఇరవై తొమ్మిది",
    "ml-IN": "ഒന്ന്, രണ്ട്, മൂന്ന്, നാല്, അഞ്ച്, ആറ്, ഏഴ്, എട്ട്, ഒൻപത്, പത്ത്, പതിനൊന്ന്, പന്ത്രണ്ട്, പതിമൂന്ന്, പതിനാല്, പതിനഞ്ച്, പതിനാറ്, പതിനേഴ്, പതിനെട്ട്, പത്തൊൻപത്, ഇരുപത്, ഇരുപത്തിയൊന്ന്, ഇരുപത്തിരണ്ട്, ഇരുപത്തിമൂന്ന്, ഇരുപത്തിനാല്, ഇരുപത്തിയഞ്ച്, ഇരുപത്തിയാറ്, ഇരുപത്തിയേഴ്, ഇരുപത്തിയെട്ട്, ഇരുപത്തിയൊൻപത്",
    "od-IN": "ଏକ, ଦୁଇ, ତିନି, ଚାରି, ପାଞ୍ଚ, ଛଅ, ସାତ, ଆଠ, ନଅ, ଦଶ, ଏଗାର, ବାର, ତେର, ଚଉଦ, ପନ୍ଦର, ଷୋହଳ, ସତର, ଅଠର, ଊଣେଇଶ, କୋଡ଼ିଏ, ଏକୋଇଶ, ବାଇଶ, ତେଇଶ, ଚବିଶ, ପଚିଶ, ଛବିଶ, ସତେଇଶ, ଅଠେଇଶ, ଅଣତିରିଶ",
}
# These fit any exercise and any target.
MOMENTS = {
    "start": ("man", "The athlete walks out and is about to begin. Welcome them."),
    "first": ("woman", "The first one is done. Off the mark!"),
    "halfway": ("man", "Halfway there, the crowd is loving it."),
    "last": ("woman", "Only one more to go. Last-ball tension."),
    "finish": ("man", "The set is complete. Huge celebration."),
    "shallow": ("woman", "That one was not a full one, so it does not count. Tease them kindly to go all the way."),
    "idle": ("woman", "The athlete is resting. Tell them to come back when ready."),
}

# Written by hand where 105B's line was unclear, called the athlete "he", or never came (Telugu).
BETTER = {
    "hi-IN": {"start": "अरे वाह, मैदान में आपका स्वागत है!", "shallow": "ये पूरा नहीं था, ये नहीं गिना जाएगा!"},
    "bn-IN": {"shallow": "এটা পুরো হলো না, এটা গোনা হবে না!"},
    "gu-IN": {"first": "પહેલું પૂરું, શાનદાર શરૂઆત!"},
    "kn-IN": {"start": "ಮೈದಾನಕ್ಕೆ ಸ್ವಾಗತ, ಆಟ ಶುರು ಮಾಡೋಣ!"},
    "mr-IN": {"first": "पहिला पूर्ण झाला, झकास सुरुवात!"},
    "pa-IN": {"start": "ਮੈਦਾਨ ਵਿੱਚ ਤੁਹਾਡਾ ਸੁਆਗਤ ਹੈ!"},
    "ta-IN": {"first": "முதல் ஒன்னு முடிஞ்சது, சூப்பர்!"},
    "od-IN": {"start": "ପଡ଼ିଆକୁ ସ୍ୱାଗତ, ଖେଳ ଆରମ୍ଭ ହେଉ!"},
    "te-IN": {
        "start": "మైదానంలోకి స్వాగతం, ఆట మొదలెడదాం!",
        "first": "మొదటిది పూర్తయింది, అదిరిపోయే ఆరంభం!",
        "halfway": "సగం దూరం వచ్చేశారు, జనం కేకలు!",
        "last": "ఇంకా ఒక్కటే, లాస్ట్ బాల్ టెన్షన్!",
        "finish": "సెట్ పూర్తయింది, భారీ సంబరాలు!",
        "shallow": "అది పూర్తి కాలేదు, లెక్కలోకి రాదు!",
        "idle": "విశ్రాంతి తీసుకోండి, రెడీ అయ్యాక రండి!",
    },
}


def patient(work, *args, **options):
    """Try again after a pause when Sarvam says there are too many requests."""
    for wait in (2, 5, 10, 20, 0):
        try:
            return work(*args, **options)
        except ApiError as error:
            if error.status_code not in (429, 500, 503) or not wait:
                raise
            time.sleep(wait)


def hear(client, audio, language):
    return patient(
        client.speech_to_text.transcribe,
        file=("line.mp3", base64.b64decode(audio), "audio/mpeg"),
        model="saaras:v4",
        mode="transcribe",
        language_code=language,
    ).transcript or ""


def likeness(text, heard, number=None):
    """1 when Saaras heard just what was written. It writes some numbers as digits."""
    digits = re.findall(r"\d+", heard)
    if number and digits:
        return float(digits == [str(number)])
    plain = [re.sub(r"[^\w\u0900-\u0dff]", "", words.lower()) for words in (text, heard)]
    return SequenceMatcher(None, *plain).ratio()


def record(client, text, language, by, number=None):
    """The take that Saaras heard best."""
    best = (-1, "", "")
    for _ in range(TAKES):
        audio = patient(speak, client, text, language, by)
        heard = hear(client, audio, language)
        best = max(best, (likeness(text, heard, number), heard, audio))
        if best[0] >= 0.9:
            break
    return best


def write_lines(client, language):
    system = (
        "You are a thrilling, funny cricket commentator calling a workout live. Write in natural spoken "
        f"{written_in(language)}; common cricket words may stay in English. Write one line for each moment, "
        "at most 7 words. Never name the exercise, never give a number of reps, and give no exercise advice. "
        f"{RULES} Write only the words that are spoken, with no name or label before them."
    )
    return write(client, language, system, "\n".join(f"{key}: {what}" for key, (_, what) in MOMENTS.items()), MOMENTS)


def record_language(client, language):
    """Only what is new gets recorded. Delete a language's file to do all of it again."""
    path = FOLDER / f"{language.split('-')[0]}.json"
    old = json.loads(path.read_text()) if path.exists() else {"lines": {}, "numbers": []}
    done = {(call["text"], call["by"]): call["audio"] for call in [*old["lines"].values(), *old["numbers"]]}
    better = BETTER.get(language, {})
    lines = {key: call["text"] for key, call in old["lines"].items()}
    if not lines and set(better) != set(MOMENTS):
        lines = write_lines(client, language)
    lines = {key: better.get(key) or lines[key] for key in MOMENTS}
    numbers = NUMBERS[language].split(", ")
    # They take turns on the numbers, he the odd ones and she the even ones.
    jobs = [(lines[key], by, None) for key, (by, _) in MOMENTS.items()]
    jobs += [(f"{word}!", "man" if n % 2 else "woman", n) for n, word in enumerate(numbers, 1)]
    with ThreadPoolExecutor(max_workers=3) as pool:
        takes = list(pool.map(
            lambda job: (1, "", done[job[:2]]) if job[:2] in done else record(client, job[0], language, job[1], job[2]), jobs
        ))
    for (text, by, _), (score, heard, _) in zip(jobs, takes):
        if score < 0.75:
            print(f"{language} {by}: {text}  heard: {heard}  {score:.2f}", flush=True)
    spoken = [{"text": text, "by": by, "audio": audio} for (text, by, _), (_, _, audio) in zip(jobs, takes)]
    FOLDER.mkdir(exist_ok=True)
    pack = {"lines": dict(zip(MOMENTS, spoken)), "numbers": spoken[len(MOMENTS):]}
    path.write_text(json.dumps(pack, ensure_ascii=False, separators=(",", ":")))
    print(f"{language}: {path.stat().st_size // 1024} KB. " + " | ".join(lines.values()), flush=True)


if __name__ == "__main__":
    load_dotenv()
    languages = sys.argv[1:] or list(LANGUAGES)
    assert all(len(NUMBERS[language].split(", ")) == 29 for language in languages)
    client = get_client()
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(lambda language: record_language(client, language), languages))
