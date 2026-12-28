# The two people

Neither person exists. OpenAI's image generator, through Codex, made the reference pictures of an invented man and woman.

- `man.jpg`, `woman.jpg`: the front and side views, side by side.
- `man.json`, `woman.json`: a depth map of each face, measured from the front view with MediaPipe Face Landmarker and corrected against the side view.

`head.js` builds the head from these. `body.js` sculpts the body and clothes in code, `moves.js` says how each exercise moves and `person.js` puts it together. `skin.js` and `face.js` do skin, sweat and expressions. `lips.js` listens to each commentary clip and works out the mouth shapes, and `presenters.js` moves the two commentators to match. The commentators are the same two people in blazers.

- `man-kit.bin`, `man-suit.bin`, `woman-kit.bin`, `woman-suit.bin`: finished bodies, saved so that visitors do not wait for the sculpting. Save them again after any change to `body.js`, with `bake` in `baked.js`; without them the page sculpts for itself.
- `../backdrops/`: the stadium and commentary box you can stand in front of on camera, also taken inside our own 3D ground.
- `poster.jpg`, the `-face.jpg` files and the `.webp` cut-outs are pictures taken inside our own 3D ground.

The ground is built in code (`ground.js`). The boards round the boundary name the Sarvam models this app uses, in our own lettering. They are not official Sarvam adverts.

`static/sarvam/` holds Sarvam AI's official wordmark, unmodified, from the [brand pack](https://www.sarvam.ai/brand-guidelines). It belongs to Sarvam AI: use the black file on light, the white one on dark, and change nothing in it.

Elsewhere in `static/`: `land.webp`, the painting in the footer, was made with the same image generator. The clips in `voices/` were written by Sarvam 105B and voiced by Bulbul through this app.
