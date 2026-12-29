// Squat counting from body landmarks. No DOM and no network, so it is easy to test.
//
// A rep is: stand, go down until the knee bends past DOWN, stand up past UP.
// Bending past PARTIAL but not DOWN, then standing, is a "shallow" rep.

export const UP = 150; // facing the camera, a straight leg can read as low as 155
export const PARTIAL = 140;
export const DOWN = 110;
const MIN_REP_MS = 600;
const MIN_VISIBILITY = 0.5;
const SMOOTHING = 0.5; // share of each new frame in the running angle

// MediaPipe pose indexes: hip, knee, ankle.
const LEGS = [[23, 25, 27], [24, 26, 28]];

export function angleAt(a, b, c) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z];
  const v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const size = Math.hypot(...u) * Math.hypot(...v);
  if (!size) return null;
  return (Math.acos(Math.max(-1, Math.min(1, dot / size))) * 180) / Math.PI;
}

// [left, right] knee angles, with null for a leg the camera cannot see.
export function kneeAngles(landmarks) {
  if (!landmarks) return [null, null];
  return LEGS
    .map(leg => leg.map(i => landmarks[i]))
    .map(leg => (leg.every(p => p && (p.visibility ?? 1) >= MIN_VISIBILITY) ? angleAt(...leg) : null));
}

// Average knee angle over the legs the camera can see, or null if it sees neither.
export function kneeAngle(landmarks) {
  const angles = kneeAngles(landmarks).filter(angle => angle !== null);
  if (!angles.length) return null;
  return angles.reduce((sum, a) => sum + a, 0) / angles.length;
}

export class SquatCounter {
  constructor(up = UP, down = DOWN, smoothing = SMOOTHING) {
    this.smoothing = smoothing;
    this.up = up;
    this.partial = PARTIAL;
    this.down = down;
    this.count = 0;
    this.smooth = null;
    this.standing = false; // true once we have seen the person upright
    this.tracking = false; // true from leaving upright until upright again
    this.lowest = 180;
    this.leftStandingAt = 0;
    this.squats = []; // every try: { angle, seconds, counted }
  }

  // Feed one frame. Returns 'rep', 'shallow' or null.
  update(angle, now, depthOK = true) {
    if (!Number.isFinite(angle)) return null;
    this.smooth = this.smooth === null
      ? angle
      : this.smooth + this.smoothing * (angle - this.smooth);

    if (this.smooth < this.up) {
      if (this.standing) {
        this.standing = false;
        this.tracking = true;
        this.reachedDepth = false;
        this.leftStandingAt = now;
        this.lowest = this.smooth;
      }
      if (this.tracking && depthOK && this.smooth <= this.down) this.reachedDepth = true;
      this.lowest = Math.min(this.lowest, this.smooth);
      return null;
    }

    const moved = this.tracking;
    this.standing = true;
    this.tracking = false;
    if (!moved || now - this.leftStandingAt < MIN_REP_MS) return null;
    if (this.lowest > this.partial) return null;
    const counted = this.reachedDepth;
    this.squats.push({ angle: this.lowest, seconds: (now - this.leftStandingAt) / 1000, counted });
    if (!counted) return 'shallow';
    this.count += 1;
    return 'rep';
  }
}

// A side-on high plank keeps the shoulders, hips and ankles roughly in line.
// Measure each visible side independently so an occluded arm cannot dilute depth.
export const ARMS = [[11, 13, 15], [12, 14, 16]];
// The detector reads a push-up shallower than it is. On our 3D athletes, chest to the grass
// showed as an elbow of 83 to 96 degrees and a chest height of 0.61 to 0.64; half a push-up
// showed as 129 to 142 and 0.82 to 0.85. These limits sit between the two.
export const PUSH_DEPTH = 110;
export const MAX_CHEST_HEIGHT = 0.72;
const RIG = { up: 155, depth: 100, chest: 0.5 }; // for the athlete's own joints, which are exact
// Every exercise we count. move is its name in moves.js and in the address of the page.
// down is the bend that is deep enough, if there is one. up: the limb goes up, and its angle is measured down from overhead.
export const EXERCISES = {
  squats: {
    move: 'squat', one: 'squat', many: 'squats', title: 'Squats', works: 'Thighs & glutes',
    joint: 'knees bent to', down: DOWN, missed: 'too shallow to count',
    tip: 'Stand side-on, with your whole body in view.',
  },
  pushups: {
    move: 'pushup', one: 'push-up', many: 'push-ups', title: 'Push-ups', works: 'Chest, shoulders & arms',
    joint: 'elbows bent to', down: PUSH_DEPTH, missed: 'too shallow to count',
    tip: 'Place the camera side-on. Keep your hands and feet visible. Start with straight arms.',
  },
  lunges: {
    move: 'lunge', one: 'lunge', many: 'lunges', title: 'Lunges', works: 'Legs & balance',
    joint: 'knees bent to', down: 110, missed: 'too shallow to count',
    tip: 'Show both feet from a slight side angle. Step out, lower and return to standing. Each leg counts as one rep.',
  },
  jacks: {
    move: 'jack', one: 'jumping jack', many: 'jumping jacks', title: 'Jumping jacks', works: 'Full body & cardio',
    joint: 'arms raised to', down: 30, up: true, enough: 'Full jack', missed: 'not wide enough to count',
    tip: 'Face the camera with hands and feet visible. Jump out, bring both hands together overhead, then jump back with hands by your thighs.',
  },
  pullups: {
    move: 'pullup', one: 'pull-up', many: 'pull-ups', title: 'Pull-ups', works: 'Back & arms',
    joint: 'elbows bent to', down: 110, enough: 'Chin over', missed: 'chin not over the bar',
    tip: 'Face the camera with your head, arms and hands in view. Hang with straight arms, pull until your chin is over the bar, then lower all the way.',
  },
  // Nothing to measure in these but the count. pace is the seconds one takes.
  skips: {
    move: 'skip', one: 'rope jump', many: 'rope jumps', title: 'Skipping', works: 'Calves & cardio', pace: 0.56,
    tip: 'Face the camera with your feet in view. Jump with both feet, with or without a rope, and keep your hands low.',
  },
  steps: {
    move: 'run', one: 'running step', many: 'running steps', title: 'Running', works: 'Legs, heart & lungs', pace: 0.36,
    tip: 'Face the camera with your feet in view and run on the spot. Lift your feet well. Every step counts.',
  },
};
export const exerciseOf = move => Object.keys(EXERCISES).find(name => EXERCISES[name].move === move);
const visible = p => p && (p.visibility ?? 1) >= MIN_VISIBILITY &&
  [p.x, p.y, p.z].every(Number.isFinite);

// Signed upper-torso clearance above the wrist-to-ankle support line.
// Both landmarks sit above the physical floor. Use arm lengths, not absolute
// metres, and project along the support line to compensate for camera pitch.
const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);
function chestHeight(shoulder, elbow, wrist, hip, ankle, up) {
  const arm = distance(shoulder, elbow) + distance(elbow, wrist);
  const dx = ankle.x - wrist.x, dz = ankle.z - wrist.z;
  const span = dx*dx + dz*dz;
  if (span < .16 || arm < .1) return null;
  const chest = axis => shoulder[axis] * .75 + hip[axis] * .25;
  const t = ((chest('x') - wrist.x)*dx + (chest('z') - wrist.z)*dz) / span;
  const floor = wrist.y + t * (ankle.y - wrist.y);
  const height = up * (chest('y') - floor) / arm;
  return Number.isFinite(height) && height >= 0 ? height : null;
}

// A camera that looks down, from a table say, shows the hands lower than the feet: by 0.2 to 0.53 m in
// videos of real push-ups. Hands above the feet mean a bench or a wall, and those do not count.
const HANDS_BELOW = 0.6;
export function pushupFrame(points) {
  const heights = [];
  const angles = [null, null];
  let hint = 'Turn side-on. Keep your shoulders, hands and feet in view.';
  for (const side of [0, 1]) {
    const joints = [...ARMS[side], ...LEGS[side]].map(i => points?.[i]);
    if (!joints.every(visible)) continue;
    const [shoulder, elbow, wrist, hip, knee, ankle] = joints;
    const span = Math.hypot(shoulder.x - ankle.x, shoulder.z - ankle.z);
    if (span < 0.55 || Math.abs(shoulder.y - ankle.y) > span * 0.65 ||
        wrist.y < shoulder.y + 0.04 || wrist.y - ankle.y < -0.24 || wrist.y - ankle.y > HANDS_BELOW) {
      hint = 'Start in a high plank with your hands on the floor.';
      continue;
    }
    if (angleAt(shoulder, hip, ankle) < 150 || angleAt(hip, knee, ankle) < 145) {
      hint = 'Keep your hips in line and legs straight.';
      continue;
    }
    const height = chestHeight(shoulder, elbow, wrist, hip, ankle, -1);
    const bend = angleAt(shoulder, elbow, wrist);
    if (height === null || bend === null) continue;
    heights.push(height);
    angles[side] = bend;
  }
  const valid = angles.filter(a => a !== null);
  const angle = valid.length ? valid.reduce((a,b) => a+b, 0) / valid.length : null;
  const clearance = heights.length ? Math.max(...heights) : null;
  if (valid.length) hint = angle <= PUSH_DEPTH && clearance > MAX_CHEST_HEIGHT
    ? 'Lower your chest closer to the floor.' : '';
  return { angles, angle, clearance, hint };
}

export class PushupCounter extends SquatCounter {
  constructor(simulated = false) {
    super(simulated ? RIG.up : UP, simulated ? RIG.depth : PUSH_DEPTH, simulated ? 1 : SMOOTHING);
    if (!simulated) this.partial = 146; // half a push-up can read as 142
    this.chest = simulated ? RIG.chest : MAX_CHEST_HEIGHT;
    this.simulated = simulated;
  }

  resetMotion() {
    this.standing = this.tracking = false;
    this.smooth = this.lastSeen = null;
    this.lowest = 180;
  }

  update(angle, now, clearance) {
    if (!this.simulated && this.lastSeen != null && now - this.lastSeen > 350) this.resetMotion();
    if (!Number.isFinite(angle)) return null;
    this.lastSeen = now;
    const low = Number.isFinite(clearance) && clearance >= 0 && clearance <= this.chest;
    return super.update(angle, now, low && angle <= this.down);
  }
}

// Rendered joints are exact. Smoothing those samples can hide the bottom
// of a fast rep on a slow display. Keep the same depth and extension rules.
export function simulatorCounter(pushup) {
  return pushup ? new PushupCounter(true) : new SquatCounter(UP, DOWN, 1);
}

export function rigElbowAngle({ bones }) {
  const angles = ['L', 'R'].map(side => angleAt(
    bones['upperArm' + side].at, bones['forearm' + side].at, bones['hand' + side].at
  ));
  return (angles[0] + angles[1]) / 2;
}

export function rigChestHeight({ bones, joints }) {
  const heights = ['L','R'].map((side, i) => chestHeight(
    bones['upperArm' + side].at, bones['forearm' + side].at, bones['hand' + side].at,
    joints.knees[i].hip, joints.knees[i].ankle, 1
  ));
  return heights.includes(null) ? null : Math.max(...heights);
}

// How high the hips may be at the bottom of a lunge, in leg lengths. The detector saw 0.48 to 0.64
// in full lunges of our 3D athletes, and 0.73 to 0.81 in half ones.
const HIPS_LOW = 0.69;
// One stepping lunge starts and ends with straight legs and feet together.
// Use leg lengths for scale. World landmarks use downward-positive y.
export function lungeFrame(points) {
  const angles = kneeAngles(points);
  const legs = LEGS.map(ids => ids.map(i => points?.[i]));
  const missing = { angles, valid: false, hint: 'Show both legs and feet from a slight side angle.' };
  // Side-on, a standing athlete's near leg hides the far one. Straight and close together is standing.
  const seen = legs.findIndex(leg => leg.every(visible));
  if (seen >= 0 && !legs[1-seen].every(visible)) {
    const [hip, knee, ankle] = legs[seen], other = legs[1-seen][2];
    const apart = other ? Math.hypot(ankle.x-other.x, ankle.z-other.z) / (distance(hip,knee) + distance(knee,ankle)) : NaN;
    if (angles[seen] >= 150 && apart < .46)
      return { valid:true, angles, front:seen, upright:true, split:false, deep:false, hint:'' };
  }
  if (!legs.flat().every(visible) || !angles.every(Number.isFinite)) return missing;
  const length = legs.reduce((sum,[h,k,a]) => sum + distance(h,k) + distance(k,a), 0) / 2;
  if (length < .2) return missing;
  const [[lh,lk,la],[rh,rk,ra]] = legs;
  const spread = Math.hypot(la.x-ra.x, la.z-ra.z) / length;
  const floor = Math.max(la.y,ra.y);
  const front = lk.y <= rk.y ? 0 : 1;
  const rear = legs[1-front][1];
  const upright = spread < .46 && Math.min(...angles) >= 150;
  const split = spread >= .52 && Math.abs(lk.y-rk.y) >= .10 * length;
  const deep = split && angles[front] <= 110 && angles[1-front] <= 115 &&
    floor - rear.y <= .32 * length && floor - (lh.y+rh.y)/2 <= HIPS_LOW * length;
  return { valid:true, angles, front, upright, split, deep, hint:'' };
}

export class LungeCounter {
  constructor() {
    this.count = 0;
    this.squats = []; // shared replay format
    this.resetMotion();
  }
  resetMotion() {
    this.ready = false;
    this.start = this.lastSeen = this.bottom = null;
    this.stepped = false;
    this.deep = false;
    this.lowest = 180;
  }
  update(frame, now) {
    const lost = this.lastSeen === null ? 0 : now - this.lastSeen;
    if (lost > 350) {
      // One leg can hide the other just as a step begins, so a short gap there is fine.
      const waiting = this.ready && !this.stepped && lost < 1500;
      this.resetMotion();
      this.ready = waiting;
    }
    if (!frame?.valid) return null;
    this.lastSeen = now;
    if (frame.upright) {
      const attempted = this.stepped && now - this.start >= MIN_REP_MS && this.lowest <= PARTIAL;
      const counted = this.deep;
      if (attempted) this.squats.push({ angle:this.lowest, seconds:(now-this.start)/1000, counted });
      this.resetMotion();
      this.ready = true;
      this.lastSeen = now;
      if (!attempted) return null;
      if (!counted) return 'shallow';
      this.count++;
      return 'rep';
    }
    if (!this.ready) return null;
    this.start ??= now;
    if (!frame.split) { this.bottom = null; return null; }
    // The camera can mix up the two legs for a moment, so a change of front leg does not end the rep.
    this.stepped = true;
    this.lowest = Math.min(this.lowest, frame.angles[frame.front]);
    if (frame.deep) {
      this.bottom ??= now;
      if (now - this.bottom >= 65) this.deep = true;
    } else this.bottom = null;
    return null;
  }
}

// Image coordinates preserve jumps. MediaPipe world coordinates are hip-centred
// and would remove the very translation we want to measure.
export const JACK_ARMS = [[23,11,13],[24,12,14]];
export function jackFrame(points, aspect = 1) {
  const missing = {valid:false, angles:[null,null], hint:'Face the camera. Show both hands and feet.'};
  const ids = [0,11,12,13,14,15,16,23,24,27,28];
  if (!ids.every(i => visible(points?.[i]))) return missing;
  const xy = i => ({x:points[i].x * aspect, y:points[i].y, z:0});
  const width = Math.abs(xy(11).x - xy(12).x);
  if (width < .01) return missing;
  const angles = JACK_ARMS.map(chain => angleAt(...chain.map(xy)));
  const elbows = ARMS.map(chain => angleAt(...chain.map(xy)));
  if (![...angles,...elbows].every(Number.isFinite)) return missing;
  const gap = (a,b) => distance(xy(a),xy(b))/width;
  const feet = Math.abs(xy(27).x-xy(28).x)/width;
  const hip = (xy(23).y+xy(24).y)/2;
  const sign = Math.sign(xy(11).x-xy(12).x);
  const extended = Math.min(...elbows) >= 135 && Math.abs(angles[0]-angles[1]) <= 30;
  const sides = [0,1];
  const tips = sides.map(s => [17+s,19+s,21+s].filter(i => visible(points[i])));
  const overhead = sides.every(s => xy(15+s).y < xy(0).y-.15*width &&
    (!tips[s].length || tips[s].some(i => xy(i).y < xy(0).y)));
  const closeHands = overhead && gap(15,16) <= .75;
  const open = extended && closeHands && Math.min(...angles) >= 150 && feet >= 1.5;
  const sweep = extended && sides.every(s => angles[s] > 47 && angles[s] < 136 &&
    (xy(15+s).x-xy(11+s).x)*sign*(s ? -1 : 1) > .55*width);
  const closed = feet <= .8 && sides.every(s => angles[s] <= 30 &&
    xy(15+s).y >= xy(23+s).y-.18*width && Math.abs(xy(15+s).x-xy(23+s).x) <= width);
  let hint = '';
  if (!extended && !closed) hint = 'Keep both arms straight and move them together.';
  else if (Math.min(...angles) >= 150 && !closeHands) hint = 'Bring both hands closer together overhead.';
  else if (closeHands && feet < 1.5) hint = 'Spread your feet as your hands meet.';
  return {valid:true, angles, width, hip, ankles:[xy(27),xy(28)], feet, extended, sweep, closed, open, closeHands, hint};
}

// Arms may look bent for this long at a stretch. The detector often misreads an elbow for a few frames
// as the arm passes the shoulder, on the way up and again on the way down.
const BENT_MS = 150;
export class JackCounter {
  constructor() {
    this.count = 0;
    this.squats = [];
    this.resetMotion();
  }
  resetMotion() {
    this.base = this.start = this.lastSeen = null;
    this.out = this.air = this.peak = this.back = this.returnAir = false;
    this.highest = this.bent = this.bentNow = 0;
  }
  update(f, now) {
    if (this.lastSeen !== null && now-this.lastSeen > 350) this.resetMotion();
    if (!f?.valid) return null;
    const passed = this.lastSeen === null ? 0 : now-this.lastSeen;
    this.lastSeen = now;
    if (f.closed) {
      const attempted = this.start !== null && now-this.start >= 400 && this.highest > 60;
      const counted = this.peak && this.back && this.returnAir && this.bent < BENT_MS;
      // Store degrees remaining to overhead for the shared replay chart.
      if (attempted) this.squats.push({angle:180-this.highest, seconds:(now-this.start)/1000, counted});
      this.resetMotion();
      this.base = f;
      this.lastSeen = now;
      if (!attempted) return null;
      if (!counted) return 'shallow';
      this.count++;
      return 'rep';
    }
    if (!this.base) return null;
    this.start ??= now;
    const b = this.base;
    const airborne = b.hip-f.hip > .035*b.width &&
      f.ankles.every((pt,i) => b.ankles[i].y-pt.y > .05*b.width);
    this.highest = Math.max(this.highest, Math.min(...f.angles));
    this.bentNow = f.extended ? 0 : this.bentNow + passed;
    this.bent = Math.max(this.bent, this.bentNow);
    if (!this.peak) {
      if (f.sweep) this.out = true;
      if (airborne) this.air = true; // on a slow camera this may not be the frame of the sweep
      const apart = f.ankles.every((pt,i) => (pt.x-b.ankles[i].x) *
        Math.sign(f.ankles[i].x-f.ankles[1-i].x) > .18*b.width);
      if (this.out && this.air && f.open && apart) this.peak = f;
    } else {
      if (f.sweep) this.back = true;
      if (airborne && f.feet < this.peak.feet) this.returnAir = true;
    }
    return null;
  }
}
