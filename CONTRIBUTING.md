# Contributing

Thank you for looking. Until the hackathon ends on 30 December 2026, the code comes from team Timedivers only, so please send bug reports and ideas as [issues](https://github.com/JayDev-27/commentary-box/issues) rather than pull requests. After that, pull requests are welcome.

By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md). For a security problem, follow [SECURITY.md](SECURITY.md) instead of opening an ordinary issue.

## Set up

Follow [Setup](README.md#setup) in the README. `/arena?demo=1` runs without a key or a camera.

## Make a change

1. Create a branch from the latest `main`.
2. Make one change at a time, and match the code around it. There is no build step: the pages are plain JavaScript modules.
3. If you change how reps are counted, add a case to `tests/reps.test.mjs`.
4. Look at it in a browser, on a wide screen and at 375 pixels.
5. Run both sets of [tests](README.md#tests).
6. Open a pull request that says what changed and how you checked it.

## Rules that keep it working

- Never commit `.env` or a key.
- Camera video stays on the device.
- Keep the `id`s in `index.html` and the function names in `ui.js`; `app.js` depends on them.
- Do not alter the Sarvam wordmark in `app/static/sarvam/`.
- Add only pictures, sounds and code we are allowed to use, and say where they came from.

[DESIGN.md](DESIGN.md) describes the look, and [TEAM.md](TEAM.md) says who owns which file. By contributing, you agree that your work is released under the [MIT licence](LICENSE).
