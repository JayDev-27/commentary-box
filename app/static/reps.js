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
// What to call each exercise, and the bend that is deep enough.
export const EXERCISES = {
  squats: { one: 'squat', many: 'squats', joint: 'knees', down: DOWN },
  pushups: { one: 'push-up', many: 'push-ups', joint: 'elbows', down: PUSH_DEPTH },
  lunges: { one: 'lunge', many: 'lunges', joint: 'knees', down: 110 },
};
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
        wrist.y < shoulder.y + 0.04 || Math.abs(wrist.y - ankle.y) > 0.24) {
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

export function rigLungeFrame(pose) {
  const points = [];
  pose.joints.knees.forEach(({hip,knee,ankle},side) => {
    [hip,knee,ankle].forEach(({x,y,z},i) => { points[LEGS[side][i]] = {x,y:-y,z}; });
  });
  return lungeFrame(points);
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
