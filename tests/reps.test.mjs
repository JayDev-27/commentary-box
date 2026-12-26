// Run with: node tests/reps.test.mjs
// On a Mac without Node, see the README.
import { SquatCounter, angleAt, kneeAngle } from '../app/static/reps.js';

let failed = 0;
const say = globalThis.console?.log ?? globalThis.print;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  say(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)}`}`);
}

// Move smoothly through the given knee angles, 30 frames a second.
function perform(angles, msPerMove = 700, counter = new SquatCounter()) {
  const events = [];
  let now = 0;
  const frame = 1000 / 30;
  for (let i = 1; i < angles.length; i++) {
    for (let t = 0; t < msPerMove; t += frame) {
      const angle = angles[i - 1] + (angles[i] - angles[i - 1]) * (t / msPerMove);
      const event = counter.update(angle, (now += frame));
      if (event) events.push(event);
    }
    for (let k = 0; k < 6; k++) {
      const event = counter.update(angles[i], (now += frame));
      if (event) events.push(event);
    }
  }
  return { events, count: counter.count };
}

check('three full squats', perform([175, 85, 175, 85, 175, 85, 175]).count, 3);
check('shallow squat is not a rep', perform([175, 125, 175]), { events: ['shallow'], count: 0 });
check('small knee movement is ignored', perform([175, 145, 175]), { events: [], count: 0 });
check('starting at the bottom does not count', perform([85, 175]).count, 0);
check('starting at the bottom, then one squat', perform([85, 175, 85, 175]).count, 1);
check('bouncing at the bottom is one rep', perform([175, 85, 120, 85, 175]).count, 1);
check('jitter faster than a squat is ignored', perform([175, 60, 175], 60).count, 0);

const measured = new SquatCounter();
perform([175, 85, 175, 125, 175], 700, measured);
check('each try is measured', measured.squats.map(s => [Math.round(s.angle), s.counted]), [[85, true], [125, false]]);
check('and timed', measured.squats.map(s => s.seconds > 0.6 && s.seconds < 2), [true, true]);

const lost = new SquatCounter();
perform([175, 85], 700, lost);
check('no person gives no event', lost.update(null, 5000), null);
check('squat still counts after a brief dropout', perform([85, 175], 700, Object.assign(lost, { leftStandingAt: -5000 })).count, 1);

const p = (x, y, visibility = 1) => ({ x, y, z: 0, visibility });
check('right angle', Math.round(angleAt(p(0, 1), p(0, 0), p(1, 0))), 90);
const body = [];
[body[23], body[25], body[27]] = [p(0, 0), p(0, 1), p(0, 2)];
[body[24], body[26], body[28]] = [p(0, 0), p(0, 1), p(1, 1, 0.1)];
check('hidden leg is ignored', Math.round(kneeAngle(body)), 180);
check('no legs visible', kneeAngle([]), null);
check('no landmarks', kneeAngle(undefined), null);

if (failed) throw new Error(`${failed} failed`);
say('all passed');
