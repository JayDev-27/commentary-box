// How to read a frame and count, for every exercise. No DOM and no network, so it is easy to test.
import {
  JackCounter, LungeCounter, PushupCounter, SquatCounter,
  jackFrame, kneeAngle, kneeAngles, lungeFrame, pushupFrame,
} from './reps.js';
import { PullupCounter, RunCounter, SkipCounter, pullupFrame, runFrame, skipFrame } from './drills.js';

const whole = (counter, frame, now) => counter.update(frame, now);
// read(picture landmarks, world landmarks, aspect) measures one frame; feed gives it to the counter.
// Anything that leaves the ground needs the picture: world landmarks are centred on the hips, which hides a jump.
export const COUNTING = {
  squats: { Counter: SquatCounter, read: (_, world) => ({ angle: kneeAngle(world), angles: kneeAngles(world) }), feed: (counter, f, now) => counter.update(f.angle, now) },
  pushups: { Counter: PushupCounter, read: (_, world) => pushupFrame(world), feed: (counter, f, now) => counter.update(f.angle, now, f.clearance) },
  lunges: { Counter: LungeCounter, read: (_, world) => lungeFrame(world), feed: whole },
  jacks: { Counter: JackCounter, read: (points, _, aspect) => jackFrame(points, aspect), feed: whole },
  pullups: { Counter: PullupCounter, read: (points, _, aspect) => pullupFrame(points, aspect), feed: whole },
  skips: { Counter: SkipCounter, read: (points, world, aspect) => ({ ...skipFrame(points, aspect), angles: kneeAngles(world) }), feed: whole },
  steps: { Counter: RunCounter, read: (points, world, aspect) => ({ ...runFrame(points, aspect), angles: kneeAngles(world) }), feed: whole },
};

// A 3D athlete's own joints, numbered as MediaPipe numbers yours, for when there is no detector.
export function rigPoints({ bones, joints }) {
  const points = [], put = (i, { x, y, z }) => { points[i] = { x, y: -y, z }; };
  put(0, bones.head.at);
  ['L', 'R'].forEach((side, n) => {
    put(11 + n, bones['upperArm' + side].at); put(13 + n, bones['forearm' + side].at); put(15 + n, bones['hand' + side].at);
    const { hip, knee, ankle } = joints.knees[n];
    put(23 + n, hip); put(25 + n, knee); put(27 + n, ankle);
  });
  return points;
}
