# Commentary Box

Do squats in front of your webcam and a cricket-style commentator calls them live, in your language.

**Try it:** https://commentary-box-uvpy.onrender.com (the first visit can take a minute while the server wakes)

Team Timedivers' entry for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), Dec 25 to 30, 2026. Track: Hit the Gym.

## How it works

1. Pick a language and a target of 10, 15 or 20 squats, say it ("fifteen squats, let's go"), or show a photo of your workout plan.
2. Sarvam writes and voices the whole set's commentary before you start, so no line arrives late.
3. 3, 2, 1, Go! Your browser tracks your knees, shows how far each one bends and counts each full squat. The commentator calls the first one, halfway, the pressure moments, the last one and the finish, teases shallow squats and coaxes you back if you stop.
4. Then comes the post-match interview: the commentator asks how it went, you answer out loud, and it replies to what you said.
5. Get a match report as a picture to share, written in your language and translated for a friend.
6. Say how it went, and it goes into your training diary as a tidy note. The diary stays on your device.
7. Ask the third umpire: see how deep and how quick every squat was, and hear a ruling and one tip.
8. Call the commentator: a live conversation of up to 3 minutes about your training. Interrupt any time and switch language as you talk. It knows how your last set went.

**No camera?** In the [Arena](https://commentary-box-uvpy.onrender.com/arena), choose the 3D man or the 3D woman. They squat on our ground and the same AI watches the picture and counts. You can change the speed and depth, walk around the athlete, and compare the knee angle the AI sees with the real one.

**The site has three pages.** Home is a 3D film you scroll through, from the commentary box down to the pitch. [Movements](https://commentary-box-uvpy.onrender.com/movements) lets you walk round a man and a woman doing seven exercises. Arena is where you do a set; it counts squats.

Your video stays on your device. These are sent to Sarvam: what you say after tapping a talk button or during a call, how many squats you did when you call, a workout plan you choose to upload, and the depth and time of each squat when you ask the third umpire.

| Step | Sarvam product | Model |
| -- | -- | -- |
| Hear a spoken command and its language | Saaras | `saaras:v4` |
| Decide the target and whether to start | Sarvam Prism | `sarvam-prism` |
| Write the commentary | Sarvam 105B | `sarvam-105b-conversations` |
| Voice it | Bulbul | `bulbul:v4-flash` |
| Translate the match report for a friend | Sarvam Translate | `sarvam-translate:v1` |
| Find the squats in a workout plan | Document AI (Extract) | `sarvam-vision-v1` |
| Tidy your spoken diary note | Dictate | `dictate-v1` |
| Rule on your set from its measurements | Token Factory, with an open model | `deepseekv4.1-flash-1214` |
| Talk with you on a live call | Voice Agents | agent "Commentary Box" |
| Interview you after the set | Four together: Saaras hears you, Prism judges your mood, 105B replies, Bulbul speaks | as above |

Languages: Hindi, Indian English, Bengali, Gujarati, Kannada, Marathi, Punjabi, Tamil and Telugu. A friend can also read the match report in Malayalam or Odia.

Squats are counted with [MediaPipe Pose Landmarker](https://www.npmjs.com/package/@mediapipe/tasks-vision), which runs in the browser. The pages are set in [Tiro](https://github.com/TiroTypeworks/Indigo) and [Anek](https://github.com/EkType/Anek), two type families drawn for Indian scripts, loaded from Google Fonts. The 3D uses [three.js](https://threejs.org); its two people are invented, and [people/README.md](app/static/people/README.md) says how they were made.

## Setup

You need Python 3.9 or later and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
git clone https://github.com/JayDev-27/commentary-box.git
cd commentary-box
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
```

Paste your key into `.env`, never into `.env.example`, which is public. The live call is optional and needs [its own key](https://indus.sarvam.ai/samvaad/settings/api-key) in `SARVAM_VOICE_AGENTS_KEY`, plus your own agent in place of `VOICE_AGENT` in [app/sarvam.py](app/sarvam.py). Without the key, the button is hidden.

The look of the site is written down in [DESIGN.md](DESIGN.md). To add an exercise to the 3D athletes, add an entry to `MOVES` in [moves.js](app/static/moves.js).

Then start the app and open http://localhost:8000:

```bash
.venv/bin/uvicorn app.main:app --reload
```

No key or camera? Open http://localhost:8000/?demo=1 for a pretend set with sample lines and only the countdown beeps.

## Put it online

[render.yaml](render.yaml) sets up a free [Render](https://render.com) web service and a small store for the daily count. In Render, choose New, then Blueprint, pick this repository and paste a Sarvam key when asked.

Every visitor shares one daily limit, which resets at midnight IST: 50 sets, 100 spoken commands, 50 interviews, 50 match reports, 30 workout plans, 100 diary notes, 50 umpire reviews and 10 live calls. Change it with `DAILY_SETS`, `DAILY_COMMANDS`, `DAILY_INTERVIEWS`, `DAILY_REPORTS`, `DAILY_PLANS`, `DAILY_NOTES`, `DAILY_REVIEWS` and `DAILY_CALLS`. A free server sleeps after 15 idle minutes, so the first visit after that takes about a minute.

## Tests

Neither needs a key.

```bash
.venv/bin/python -m pytest
```

```bash
node tests/reps.test.mjs
```

On a Mac without Node:

```bash
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/reps.test.mjs
```

## Team Timedivers

[JayDev-27](https://github.com/JayDev-27) and [Arxana04](https://github.com/Arxana04). Who does what: [TEAM.md](TEAM.md).
