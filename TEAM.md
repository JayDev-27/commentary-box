# Who does what

Each file has one owner. Need a change in the other person's file? Message them.

| Owner | Area | Files |
| -- | -- | -- |
| JayDev-27 | Counting, commentary, server, going live | `app/*.py`, `app/static/app.js`, `pose.js`, `reps.js`, `report.js`, `diary.js`, `umpire.js`, `call.js`, `sound.js`, `myvoice.js`, `follow.js`, `coach.js`, `extras.js`, `drills.js`, `counting.js`, the 3D (`ground.js`, `person.js`, `moves.js`, `body.js`, `baked.js`, `head.js`, `simulator.js`, `boxcam.js`, `monitors.js`), the pages `home.*`, `movements.*`, `site.*`, `glass.js`, `footer.js`, `people/`, `voices/`, `tests/`, `render.yaml`, `README.md` |
| Arxana04 | Camera backgrounds, counting more exercises, the arena page, and the demo video | `app/static/index.html`, `style.css`, `ui.js`, `demo.js`, `background.js` (new); for the backgrounds also `app.js` and `pose.js`; for the new exercises also `app.js`, `reps.js`, `tests/reps.test.mjs` and the squat wording in `app/sarvam.py` and `app/main.py` |

**Where the two halves meet:** `app.js` decides what happens and calls the functions in `ui.js`. Arxana04 can change anything inside those functions but keeps their names, and keeps the `id`s that `ui.js` uses. `showLine(text, id)` says which moment it is (`start`, `rep_5`, `shallow`, `idle`, `interview`, `reply`), so the commentator can react to it. The page can be designed without a key or camera at `/?demo=1`.

## Plan

| Day | JayDev-27 | Arxana04 |
| -- | -- | -- |
| Sat 26 | Done: real squats counted, app online with a daily limit, post-match interview, match report to share, 3D simulator, countdown, workout plans, diary, third umpire, live call | Run `/?demo=1`, design the stadium look and scoreboard |
| Sun 27 | New design: 3D home page, movements page, arena; test full sets on a phone | Arena redesign and push-up counting |
| Mon 28 | Done: camera backgrounds, one shared table of exercises. Fix what testers find | Done: every exercise counted and called, in English and ten Indian languages. Get five people to try the app |
| Tue 29 | README, dub the demo video into Hindi with Sarvam Content Studio, final submission by 8 PM | Record and post the demo video by 5 PM |

Together: listen to the commentary in every language you speak, and ask a native speaker about the rest.

## Arxana04's work, in order

### 1. Camera backgrounds: built, needs real testing

JayDev-27 built these on Mon 28, in `background.js`. Still to do: a real set on a laptop and a phone with each choice.

Under **Camera background** on the match card: none, light or strong blur, three grounds (stadium, commentary box, village) and your own picture. The pose model marks which pixels are the player, so there is no second model to download. Counting always reads the plain camera, the choice is remembered, and if it fails or runs slowly the plain camera comes back.

Done when 10 real squats still count as 10 with each choice, the whole body stays visible at the bottom of a squat, and it runs smoothly on a phone at 375 pixels wide.

### 2. More exercises: built, needs real testing

All seven are counted and called: squats, push-ups, lunges, jumping jacks, pull-ups, skipping and running on the spot. The last three were tested on our 3D athletes only, so try each one on a real camera and compare the counts.

To add one: write its frame check and counter in `drills.js`, then add it to `EXERCISES` in `reps.js`, to `COUNTING` in `counting.js`, to the list in `index.html`, to `VIEWS` in `demo.js`, to `openArenaView` and `chooseWorkout` in `ui.js`, and to `EXERCISES` in `app/sarvam.py`. Add a test to `tests/reps.test.mjs`. Squats must still count correctly.

### 3. Improve the site (any day)

Nothing about our own look is final: logo, colours, layout and wording can all change. JayDev-27 owns most of these files, so say which one you are taking first.

- Our logo is `app/static/mark.svg`, with a copy in `site.js`. Change both.
- Never edit the Sarvam wordmark in `app/static/sarvam/`. Their rules forbid it.
- Keep the `id`s in `index.html` and the function names in `ui.js`.

### 4. Testing (Mon 28)

- Do real sets on camera and write down the true count beside the app's count.
- Try good light, bad light, a messy room and someone walking behind you.
- Use every background option during a real set.
- Try a laptop, an Android phone and an iPhone, in Chrome and Safari.
- Listen to all eleven languages. Malayalam and Odia are new, and nobody has listened to them yet. Punjabi used to come out as nonsense now and then: Prism now checks each script first, so report any you still hear.
- Make a live call with each commentator, with headphones, and record a diary note.
- Report each bug as an issue: screenshot, device, and what you did.

Then five people try it. Write down what confused them and send it to JayDev-27.

### 5. Demo video (Tue 29, by 5 PM)

Done: just over 2 minutes with real people from free stock videos and the 3D man and woman, all counted by the AI and called by Sarvam in all ten Indian languages and English. It is [app/static/demo.mp4](app/static/demo.mp4), behind "Watch the demo" on the home page.

### After each finished feature

1. Run the tests, commit under your own name and push to `main`. Never force push.
2. Check it on the live site.
3. Post it on X with a picture, the live link and `@SarvamAI @SarvamForDevs #SarvamYearEndHackathon`. Do not post the same thing as each other.
4. Add the post's link on the hackathon site.

## Working without collisions

1. `git pull` before starting.
2. Commit small, push often, and both commit every day: commit days earn points.
3. Never commit `.env`. The key goes there and nowhere else.
4. Working with an AI assistant? [AGENTS.md](AGENTS.md) tells it what to do after each improvement, up to the X post and the hackathon form. It asks before anything goes out.
