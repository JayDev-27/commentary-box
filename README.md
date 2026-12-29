<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-light.svg">
  <img src="app/static/mark.svg" width="96" alt="Commentary Box logo: an arched window with an orange sun in it">
</picture>

# Commentary Box

**Keep a New Year fitness resolution: a coach plans your week, your webcam counts squats, push-ups, lunges, jumping jacks, pull-ups, skipping and running, and a cricket-style commentator calls every one live, in your language.**

[Try it](https://commentary-box-uvpy.onrender.com) · [Watch the demo](https://commentary-box-uvpy.onrender.com/static/demo.mp4) (just over 2 minutes) · [Arena](https://commentary-box-uvpy.onrender.com/arena) · [Movements](https://commentary-box-uvpy.onrender.com/movements) · [Report a bug](https://github.com/JayDev-27/commentary-box/issues/new/choose)

[![Tests](https://github.com/JayDev-27/commentary-box/actions/workflows/tests.yml/badge.svg)](https://github.com/JayDev-27/commentary-box/actions/workflows/tests.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-3b35b8)](LICENSE)
![Python 3.9 or later](https://img.shields.io/badge/python-3.9%2B-3b35b8)

<img src="docs/home.jpg" width="840" alt="The home page: two commentators at a desk, looking out over a full cricket ground at sunrise">

</div>

Team Timedivers' entry for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), 25 to 30 December 2026. Track: Hit the Gym. If the server was asleep, the first visit can take a minute.

**Contents:** [Try it in two minutes](#try-it-in-two-minutes) · [What it does](#what-it-does) · [Built with Sarvam AI](#built-with-sarvam-ai) · [Privacy](#privacy) · [Setup](#setup) · [Put it online](#put-it-online) · [Tests](#tests) · [Project layout](#project-layout) · [Contributors](#contributors) · [Licence](#licence)

## Try it in two minutes

No camera, account or key needed.

1. **[Watch a live set](https://commentary-box-uvpy.onrender.com/arena?workout=squat&player=woman&reps=10&lang=en-IN&go=1)** with the sound on. If the setup card appears, press Start set. The 3D woman does ten squats, the AI counts them from the picture, and two commentators call them with lines Sarvam wrote for this set.
2. When it ends, press **Answer out loud** and say how it felt, or **Type it**. The commentator replies to what you said.
3. Change **Commentary language** to Hindi, Tamil or any of the eleven, and press Go again.
4. Have a camera? Choose **My camera**, stand side-on and do your own ten.

## Why

"I will exercise this year" is easy to say and dull to do alone at home. Most fitness apps count, and few make you want to come back, least of all in Hindi, Tamil or Punjabi. Commentary Box gives you a small plan you can keep and a crowd for every set. You need a browser and a bit of floor: no gym, watch or account.

## What it does

**The team coach.** Say what you want from the new year in your own words. You get seven days of squats and push-ups that suit your goal, start from your best set of each, build up gently and include rest days, in your language. Ask for changes ("I can't train on Friday"), and at the end of the week the next plan starts from how this one went. Mention pain, illness or pregnancy and it plans rest and tells you to see a doctor first.

**A set.**

1. Pick a language and a target, such as 10, 15 or 20 squats, say it ("fifteen squats, let's go"), or show a photo of your workout plan.
2. Sarvam writes and voices the whole set's commentary before you start, so no line arrives late.
3. 3, 2, 1, Go! Your browser follows your joints, shows the angle it measures and counts each full rep. Two commentators call the first one, halfway, the pressure moments, the last one and the finish, and count the reps in between aloud (skipping and running are too quick for that). They tease half reps and coax you back if you stop.
4. The result and the setup for your next set sit side by side on a laptop, so Go again is one click. Then comes the post-match interview: the commentator asks how it went, you answer out loud or type, and it replies to what you said.
5. Get a match report as a picture to share, written in your language and translated for a friend.
6. Say how it went, and it goes into your training diary as a tidy note. The diary stays on your device.
7. Ask the third umpire: see how deep and how quick every squat was, and hear a ruling and one tip.
8. Call the commentator: a live conversation of up to 3 minutes about your training. Choose whether the man or the woman picks up, interrupt any time and switch language as you talk. They know how your last set went.

**Messy room?** Under Camera background, blur it, stand in our stadium, the commentary box or a village ground, or use your own picture. Your video and your picture stay on your device, and counting still reads the plain camera.

**No camera?** In the [Arena](https://commentary-box-uvpy.onrender.com/arena), choose the 3D man or the 3D woman. They do the set on our ground, and the same AI watches the picture and counts. You can change the speed and depth, walk around the athlete, and compare the angle the AI sees with the real one. The interview and the match report work for their sets too; the diary keeps only your own.

**No connection to Sarvam?** The set still runs, called by commentators recorded in all eleven languages.

<img src="docs/set.jpg" width="840" alt="A set in progress: the 3D man doing squats on the left, the commentator and the score, 7 of 10, on the right">

<img src="docs/knee.jpg" width="840" alt="A 3D athlete standing side-on while the site measures the angle of the knee">

The site has three pages. **Home** is a 3D film you scroll through, from the commentary box down to the pitch. **Movements** lets you walk round a man and a woman doing seven exercises. **Arena** is where you do a set: squats, push-ups, which are counted by your elbows, your body line and how low your chest gets, lunges, which are counted by both knees, how far you step and how low your hips get, jumping jacks, which are counted by your arms, your feet and the jump itself, pull-ups, which are counted when your chin gets over the bar and you hang straight again, skipping, which is counted each time both feet leave the ground, and running on the spot, which is counted by each foot. All seven get live commentary, the interview and the match report, and the first five the third umpire.

## What's next

A phone app for Android and iPhone: a morning reminder in the commentator's voice, the coach's week in your pocket, and sets that work without internet. The home page shows the design. It is a plan, not something you can download yet.

## Built with Sarvam AI

How one set runs:

```mermaid
flowchart TB
    subgraph before [Before the set]
        coach["Cowork agent<br>plans the week"]
        ears["Saaras<br>hears 'fifteen squats'"]
        paper["Document AI<br>reads a workout plan"]
        prism["Prism<br>understands the command"]
        target(["Exercise and target"])
        writer["Sarvam 105B<br>writes every line"]
        voice["Bulbul or your own voice<br>speaks every line"]
    end
    subgraph during [During the set, on your device]
        camera["Camera or 3D athlete"] --> pose["33 body points<br>counts each full rep"]
        pose --> line["The right line,<br>at the right rep"]
    end
    subgraph after [After the set]
        interview["Interview<br>Saaras, Prism, 105B, Bulbul"]
        umpire["Third umpire<br>Token Factory"]
        report["Match report<br>105B, Sarvam Translate"]
        diary["Diary<br>Dictate"]
        phone["Live call<br>Voice Agents"]
    end
    ears --> prism --> target
    coach --> target
    paper --> target
    target --> writer --> voice --> line
    target --> camera
    line --> interview & umpire & report & diary & phone
```


| Step | Sarvam product | Model |
| -- | -- | -- |
| Plan your week, and change it when you ask | Cowork agent, run from code with Managed Agents | agent `commentary-box-coach-2`, on `deepseekv4.1-flash-1017` |
| Hear a spoken command and its language | Saaras | `saaras:v4` |
| Decide the target and whether to start | Sarvam Prism | `sarvam-prism` |
| Write the commentary | Sarvam 105B | `sarvam-105b-conversations` |
| Voice it, with a man and a woman taking turns | Bulbul | `bulbul:v4-flash` |
| Translate the match report for a friend | Sarvam Translate | `sarvam-translate:v1` |
| Find the exercise in a workout plan | Document AI (Extract) | `sarvam-vision-v1` |
| Tidy your spoken diary note | Dictate | `dictate-v1` |
| Rule on your set from its measurements | Token Factory, with an open model | `deepseekv4.1-flash-1214` |
| Talk with you on a live call | Voice Agents | two agents, a man and a woman |
| Call the set in your own voice | Content Studio (instant voice cloning), checked by Saaras | `/voices/clone` |
| Light up each word as you read, and stop recording at the end | Saaras Realtime | `saaras:v4` |
| Interview you after the set | Four together: Saaras hears you, Prism judges your mood, 105B replies, Bulbul speaks | as above |

Languages: Hindi, Indian English, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil and Telugu: the commentary, your own voice, the interview, the coach, the live call and the match report all work in every one.

## Privacy

Your video stays on your device. These are sent to Sarvam: your goal, the changes you ask for, your best set and how your week went if you use the coach (Sarvam keeps that conversation, without your name, so you can change the plan later), what you say after tapping a talk button or during a call, an interview answer you type, how many squats you did when you call, a workout plan you choose to upload, your reading, live, and a few seconds of it with each set if you choose to be your own commentator, and the depth and time of each squat when you ask the third umpire.

Your voice recording stays in your browser tab until you close the tab or remove it. We do not store it, and we do not save it as a voice at Sarvam.

To share the day's sets out fairly, the server counts them per visitor under a scrambled form of your internet address, and forgets it after two days.

## Setup

You need Python 3.9 or later and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
git clone https://github.com/JayDev-27/commentary-box.git
cd commentary-box
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
```

Paste your key into `.env`, never into `.env.example`, which is public. The live call is optional and needs [its own key](https://indus.sarvam.ai/samvaad/settings/api-key) in `SARVAM_VOICE_AGENTS_KEY`, plus your own two agents in place of `VOICE_WORKSPACE` and `VOICE_AGENTS` in [app/sarvam.py](app/sarvam.py). Without the key, the button is hidden.

The coach needs no setting up: the first plan creates its agent in your Sarvam workspace, from the instructions in [app/coach.py](app/coach.py).

Then start the app and open http://localhost:8000:

```bash
.venv/bin/uvicorn app.main:app --reload
```

No key or camera? Open http://localhost:8000/arena?demo=1 for a pretend set with recorded commentary.

## Put it online

[render.yaml](render.yaml) sets up a free [Render](https://render.com) web service and a small store for the daily count. In Render, choose New, then Blueprint, pick this repository and paste a Sarvam key when asked.

Every visitor shares one daily limit, which resets at midnight IST: 200 sets (at most 40 for one visitor), 100 spoken commands, 50 interviews, 50 match reports, 30 workout plans, 100 diary notes, 50 umpire reviews, 20 sets in your own voice, 60 voice recordings followed live, 60 plans or changes from the coach and 10 live calls. Change it with `DAILY_SETS`, `DAILY_COMMANDS`, `DAILY_INTERVIEWS`, `DAILY_REPORTS`, `DAILY_PLANS`, `DAILY_NOTES`, `DAILY_REVIEWS`, `DAILY_VOICES`, `DAILY_READINGS`, `DAILY_WEEKS` and `DAILY_CALLS`. A turn that Sarvam could not answer is given back. When there is no live commentary, for this or any other reason, the set still runs with calls recorded in all eleven languages. A free server sleeps after 15 idle minutes and takes about a minute to wake. During the hackathon [awake.yml](.github/workflows/awake.yml) wakes ours if it stopped, and [awake.py](app/awake.py) then keeps it up; in a copy of this repository it does nothing.

## Tests

None of these needs a key.

```bash
.venv/bin/python -m pytest
```

```bash
node tests/reps.test.mjs
```

```bash
node tests/follow.test.mjs
```

On a Mac without Node:

```bash
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/reps.test.mjs
```

```bash
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/follow.test.mjs
```

GitHub runs both on every push to `main`.

We also ran the counters on free stock videos of real people, and compared the count with what we could see:

| Video | Exercise | Done | Counted |
| -- | -- | -- | -- |
| [Woman in a gym](https://mixkit.co/free-stock-video/a-young-woman-wearing-a-black-sportswear-outfit-performs-squats-52106/) | Squats | 3 | 3 |
| [Woman with a ball](https://mixkit.co/free-stock-video/woman-doing-squats-752/) | Squats | 2 | 2 |
| [Man on a balcony](https://mixkit.co/free-stock-video/a-young-man-doing-a-pushup-routine-on-the-balcony-50762/) | Push-ups | 6 | 6 |
| [Football player on grass](https://mixkit.co/free-stock-video/football-player-doing-push-ups-2253/) | Push-ups | 6 | 6 |
| [Man in a gym](https://mixkit.co/free-stock-video/man-doing-pull-ups-735/) | Pull-ups | 1 | 1 |
| [Man in a gym](https://mixkit.co/free-stock-video/man-jumping-rope-725/) | Skipping | 17 | 17 |
| [Man at home](https://mixkit.co/free-stock-video/young-sportsman-jumping-rope-at-home-5050/) | Skipping | 10 | 10 |

This found a real bug: push-ups filmed from above were not counted at all. They are now, and a test keeps it so. An [eighth video](https://mixkit.co/free-stock-video/athletic-man-doing-push-ups-on-a-running-track-40784/), a close-up without the feet, was not counted: the counter needs your whole body in view.

## Project layout

| Where | What |
| -- | -- |
| [app/main.py](app/main.py) | The server and its routes |
| [app/sarvam.py](app/sarvam.py) | Every call to Sarvam |
| [app/coach.py](app/coach.py) | The team coach: its instructions, and the checks on every plan |
| [app/limits.py](app/limits.py) | The daily limits |
| [app/awake.py](app/awake.py) | Keeps the free server awake during the hackathon |
| [scripts/record_calls.py](scripts/record_calls.py) | Records the numbers and spare lines in every language, with Bulbul |
| [scripts/dub.py](scripts/dub.py) | Dubs a video into another language with Sarvam's Dubbing API |
| [app/static/](app/static) | The pages, the 3D and the counting, in plain JavaScript with no build step |
| [tests/](tests) | Tests for the server, the rep counters and following a reading |
| [DESIGN.md](DESIGN.md) | The look of the site |
| [TEAM.md](TEAM.md) | Who does what, and the plan |

To add an exercise to the 3D athletes, add an entry to `MOVES` in [moves.js](app/static/moves.js). To count one, see "More exercises" in [TEAM.md](TEAM.md).

Reps are counted, and backgrounds cut out, with [MediaPipe Pose Landmarker](https://www.npmjs.com/package/@mediapipe/tasks-vision), which runs in the browser. The pages are set in [Tiro](https://github.com/TiroTypeworks/Indigo) and [Anek](https://github.com/EkType/Anek), two type families drawn for Indian scripts, loaded from Google Fonts. The videos of real people in the demo are from [Mixkit](https://mixkit.co/license/#videoFree), under its free licence. The 3D uses [three.js](https://threejs.org); its two people are invented, and [people/README.md](app/static/people/README.md) says how they were made.

## Contributors

Team Timedivers:

| | GitHub | Works on |
| -- | -- | -- |
| <img src="https://github.com/JayDev-27.png?size=80" width="40" alt=""> | [JayDev-27](https://github.com/JayDev-27) | Counting, commentary, server and the 3D site |
| <img src="https://github.com/Arxana04.png?size=80" width="40" alt=""> | [Arxana04](https://github.com/Arxana04) | The arena, camera backgrounds, more exercises and the demo video |

Found a bug or have an idea? Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). For a security problem, read [SECURITY.md](SECURITY.md).

## Licence

Our code is released under the [MIT licence](LICENSE). It does not cover the Sarvam AI name and wordmark, which belong to Sarvam AI, or the libraries and fonts above, which have their own licences. This is a hackathon entry, not a Sarvam AI product.

<br>

<div align="center">

Powered by

<a href="https://www.sarvam.ai">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="app/static/sarvam/wordmark-light.svg">
    <img src="app/static/sarvam/wordmark-dark.svg" width="150" alt="Sarvam AI">
  </picture>
</a>

</div>
