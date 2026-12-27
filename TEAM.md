# Who does what

Each file has one owner. Need a change in the other person's file? Message them.

| Owner | Area | Files |
| -- | -- | -- |
| JayDev-27 | Counting, commentary, server, going live | `app/*.py`, `app/static/app.js`, `pose.js`, `reps.js`, `report.js`, `diary.js`, `umpire.js`, `call.js`, `myvoice.js`, `follow.js`, `coach.js`, `extras.js`, the 3D (`ground.js`, `person.js`, `moves.js`, `body.js`, `baked.js`, `head.js`, `simulator.js`, `boxcam.js`, `monitors.js`), the pages `home.*`, `movements.*`, `site.*`, `glass.js`, `footer.js`, `people/`, `voices/`, `tests/`, `render.yaml`, `README.md` |
| Arxana04 | Camera backgrounds, counting more exercises, the arena page, and the demo video | `app/static/index.html`, `style.css`, `ui.js`, `demo.js`, `background.js` (new); for the backgrounds also `app.js` and `pose.js`; for the new exercises also `app.js`, `reps.js`, `tests/reps.test.mjs` and the squat wording in `app/sarvam.py` and `app/main.py` |

**Where the two halves meet:** `app.js` decides what happens and calls the functions in `ui.js`. Arxana04 can change anything inside those functions but keeps their names, and keeps the `id`s that `ui.js` uses. `showLine(text, id)` says which moment it is (`start`, `rep_5`, `shallow`, `idle`, `interview`, `reply`), so the commentator can react to it. The page can be designed without a key or camera at `/?demo=1`.

## Plan

| Day | JayDev-27 | Arxana04 |
| -- | -- | -- |
| Sat 26 | Done: real squats counted, app online with a daily limit, post-match interview, match report to share, 3D simulator, countdown, workout plans, diary, third umpire, live call | Run `/?demo=1`, design the stadium look and scoreboard |
| Sun 27 | New design: 3D home page, movements page, arena; test full sets on a phone | Camera backgrounds: blur, virtual and custom |
| Mon 28 | Fix what testers find | Push-ups, then jumping jacks, then lunges: counting and commentary. Get five people to try the app |
| Tue 29 | README, dub the demo video into Hindi with Sarvam Content Studio, final submission by 8 PM | Record and post the demo video by 5 PM |

Together: listen to the commentary in every language you speak, and ask a native speaker about the rest.

## Arxana04's work, in order

### 1. Camera backgrounds (Sun 27)

A **Camera settings** button in the arena, with these choices:

- None (the default)
- Blur: light or strong
- Virtual backgrounds: three or four ready-made, such as the stadium, the commentary box and the village ground
- Custom: your own picture (JPG, PNG or WebP)

How to build it:

- Background segmentation, separating the person from the room, is the base for all of them. Try `outputSegmentationMasks: true` on the pose model in `pose.js` first, so there is no second model to download. If the edges look bad, try MediaPipe's Image Segmenter with the selfie model.
- New code goes in `background.js`. Draw on a new canvas above `#camera` and below `#pose`.
- Keep counting from the original camera video, never from the edited picture.
- Mirror the person as the camera is now, but not the background, or its text reads backwards.
- Custom pictures stay on the device and are never uploaded.
- Show a preview in the panel before a set starts.
- Use only pictures we are allowed to use, and note where each came from.
- Remember the choice. If it fails or runs slowly, go back to the plain camera.

Done when 10 real squats still count as 10 with each choice, the whole body stays visible at the bottom of a squat, and it runs smoothly on a phone at 375 pixels wide.

### 2. More exercises (Mon 28)

Push-ups first, then jumping jacks, then lunges if there is time. Two that work well beat six that don't. Add a test for each in `tests/reps.test.mjs`. The Movements page already shows push-ups, pull-ups, lunges, jumping jacks, skipping and running, but only as 3D animations: squats are the only exercise really counted. JayDev-27 has draft counting code.

Each exercise needs its own rep counting, a form check, commentary that names it, and a choice in the arena. Squats must still count correctly. Pull-ups, skipping and running come last, and only if the first three work well.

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
- Listen to all nine languages. Punjabi used to come out as nonsense now and then: Prism now checks each script first, so report any you still hear.
- Make a live call with headphones and record a diary note.
- Report each bug as an issue: screenshot, device, and what you did.

Then five people try it. Write down what confused them and send it to JayDev-27.

### 5. Demo video (Tue 29, by 5 PM)

A real set, the commentary, a background change and the interview.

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
