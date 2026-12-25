# Commentary Box

A workout app where a cricket-style commentator calls your reps live, in your language.

Team Timedivers' entry for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), Dec 25 to 30, 2026.

Track: Hit the Gym.

**Status:** the voice loop below is written and has unit tests. Rep counting from the webcam and live commentary are planned next and are not built yet.

## What works in the code today

Speak in an Indian language and get a spoken answer in the same language.

| Step | Sarvam product | Model |
| -- | -- | -- |
| Hear the speaker and detect the language | Saaras | `saaras:v4` |
| Decide what the speaker wants | Sarvam Prism | `sarvam-prism` |
| Write the reply | Sarvam 105B | `sarvam-105b-conversations` |
| Say it out loud | Bulbul | `bulbul:v4-flash` |

It replies in 11 languages: Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil, Telugu and Indian English.

## Setup

You need Python 3.9 or later and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
git clone https://github.com/JayDev-27/commentary-box.git
cd commentary-box
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
```

Paste your key into `.env`, then start the app and open http://localhost:8000:

```bash
.venv/bin/uvicorn app.main:app --reload
```

Run the tests, which need no key:

```bash
.venv/bin/python -m pytest
```

## Team Timedivers

[JayDev-27](https://github.com/JayDev-27) and [Arxana04](https://github.com/Arxana04)
