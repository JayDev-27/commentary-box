# The simulator's two people

Neither person exists. OpenAI's image generator, through Codex, made the reference pictures of an invented man and woman.

- `man.jpg`, `woman.jpg`: the front and side views, side by side.
- `man.json`, `woman.json`: a depth map of each face, measured from the front view with MediaPipe Face Landmarker and corrected against the side view.

`head.js` builds the head from these. `body.js` sculpts the body and clothes in code.

`poster.jpg`, `man-face.jpg` and `woman-face.jpg` are pictures taken inside our own simulator, for the page.

The stadium is painted in code (`simulator.js`). The boards round the boundary name the Sarvam models this app uses, in our own lettering. They are not official Sarvam adverts.
