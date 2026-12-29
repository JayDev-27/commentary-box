# Design: first light over the ground

A cricket ground at dawn, built from Indian gateways, where a commentary box is watching you exercise. Everything on the site belongs to that one place and that one hour.

## Pages

| Page | What a visitor does there |
| -- | -- |
| `/` Home | Scrolls a film: commentary box, over the crowd, down to the athletes, into the voices, through the Sarvam stack |
| `/arena` Arena | Does a real set on camera, or with a 3D athlete, and hears it called |
| `/movements` Movements | Walks round a man and a woman doing every exercise, at any speed |

Nav, footer, type and colour are the same on all three (`site.css`, `site.js`).

## The film on the home page

One 3D scene. Scrolling moves the camera, nothing jumps.

1. **The box.** Behind two commentators at their desk, headsets on, the ground glowing through a scalloped arch. The headline is above them.
2. **The way down.** Through the arch, over a crowd made of points of light. A wave runs round the stands as you pass.
3. **The pitch.** A woman squats at sunrise. The skeleton the AI sees is drawn over her, with her knee angle.
4. **The line-up.** The camera tracks along the grass past push-ups, skipping, pull-ups, running, jumping jacks and lunges.
5. **The voices.** The crowd leaves its seats and writes "well done" in nine scripts. Pick a language and hear a line.
6. **The stack.** What each Sarvam model does during one set, in the order it happens.
7. **The footer.** A dithered painting of a village ground, with our name setting behind the hills. Day and night. It plays with the pointer: moving it slowly brings on the night, then the morning again. It carries a lantern, rustles the leaves and sheds petals, or sparks at night. A click throws marigolds by day and fireworks by night, which gather into our logo before they fall, while our name steps back. On a touch screen each tap also turns the day a quarter of the way. It fills about two thirds of the screen, and the nav steps aside for its links.

## Colour

Sarvam's own blue-to-orange, read as a sky.

| Name | Hex | Use |
| -- | -- | -- |
| Ink | `#16172b` | Text, dark buttons |
| Slate | `#4c4f6b` | Second text |
| Paper | `#fbfbfe` | Page |
| Haze | `#dfe4fb` | Mist, panels, lines |
| Indigo | `#3b35b8` | Links, focus, the AI's drawing |
| Ember | `#e2712a` | The sun; one accent at a time |
| Rust | `#a8430c` | Ember for small text |

## Type

- **Tiro** for headlines. One literary serif drawn for Indian scripts, with a Latin to match.
- **Anek** for everything else. One sans in every script we speak.

## Sarvam's logo

Follow https://www.sarvam.ai/brand-guidelines: official file only, black on light or white on dark, no effects, never larger than our own name, and never the wordmark beside the logomark. Say "Sarvam AI" the first time, then "Sarvam".

## Rules

- Say only what the app does. The page never shows invented users, results or quotes.
- Reduced motion gets still frames of the same scenes. No WebGL gets the text on the dawn gradient.
- Text stays readable over the 3D at all times: 4.5 to 1.
