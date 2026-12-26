# Who does what

Each file has one owner. Need a change in the other person's file? Message them.

| Owner | Area | Files |
| -- | -- | -- |
| JayDev-27 | Counting, commentary, server, going live | `app/*.py`, `app/static/app.js`, `pose.js`, `reps.js`, `report.js`, `diary.js`, `umpire.js`, `call.js`, `simulator.js`, `body.js`, `head.js`, `people/`, `tests/`, `render.yaml`, `README.md` |
| Arxana04 | Everything the player sees, and the demo video | `app/static/index.html`, `style.css`, `ui.js`, `demo.js`, any images |

**Where the two halves meet:** `app.js` decides what happens and calls the functions in `ui.js`. Arxana04 can change anything inside those functions but keeps their names, and keeps the `id`s that `ui.js` uses. `showLine(text, id)` says which moment it is (`start`, `rep_5`, `shallow`, `idle`, `interview`, `reply`), so the commentator can react to it. The page can be designed without a key or camera at `/?demo=1`.

## Plan

| Day | JayDev-27 | Arxana04 |
| -- | -- | -- |
| Sat 26 | Done: real squats counted, app online with a daily limit, post-match interview, match report to share, 3D simulator, countdown, workout plans, diary, third umpire, live call | Run `/?demo=1`, design the stadium look and scoreboard |
| Sun 27 | Test full sets on the live site, on a phone too | Commentator character that reacts to each moment; phone layout |
| Mon 28 | Add a second exercise only if squats are solid; fix what testers find | First-time instructions, restyle the match report card in `report.js`; get five people to try it |
| Tue 29 | README, dub the demo video into Hindi with Sarvam Content Studio, final submission by 8 PM | Record and post the demo video by 5 PM |

Together: listen to the commentary in every language you speak, and ask a native speaker about the rest.

## Working without collisions

1. `git pull` before starting.
2. Commit small, push often, and both commit every day: commit days earn points.
3. Never commit `.env`. The key goes there and nowhere else.
4. Working with an AI assistant? [AGENTS.md](AGENTS.md) tells it what to do after each improvement, up to the X post and the hackathon form. It asks before anything goes out.
