// Counting for pull-ups, skipping and running on the spot. No DOM and no network, so it is easy to test.
//
// These three read the picture, not MediaPipe's world landmarks: those are centred on the hips,
// so a body that leaves the ground would not seem to move at all.

import { ARMS, angleAt } from './reps.js';

const seen = p => p && (p.visibility ?? 1) >= 0.5 && Number.isFinite(p.x) && Number.isFinite(p.y);
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: 0 });
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Points in the picture, with x stretched so that both directions use the same unit.
const flat = (points, aspect, ids) => {
  if (!ids.every(i => seen(points?.[i]))) return null;
  const out = [];
  for (const i of ids) out[i] = { x: points[i].x * aspect, y: points[i].y, z: 0 };
  return out;
};
const GONE_MS = 600; // out of sight for longer than this, start again

// ---------- Pull-ups ----------

// A rep: hang with straight arms, pull until the chin is over the hands, hang again.
export const CHIN_UP = 110; // elbow bend at the top, or less
// With the chin over the bar, the nose is this far above the wrists, in arm lengths. Our 3D athletes
// showed 0.7 in full pull-ups and at most 0.08 in half ones.
const NOSE_UP = 0.2;
export function pullupFrame(points, aspect = 1) {
  const at = flat(points, aspect, [0, 11, 12, 13, 14, 15, 16]);
  if (!at) return { valid: false, angles: [null, null], hint: 'Face the camera. Show your head, arms and hands.' };
  const angles = ARMS.map(arm => angleAt(...arm.map(i => at[i])));
  const arm = ARMS.reduce((sum, [s, e, w]) => sum + apart(at[s], at[e]) + apart(at[e], at[w]), 0) / 2;
  const hands = middle(at[15], at[16]), shoulders = middle(at[11], at[12]);
  const up = at[15].y < at[11].y && at[16].y < at[12].y;
  return {
    valid: angles.every(Number.isFinite), angles, angle: (angles[0] + angles[1]) / 2, arm, hands, shoulders,
    up, // both hands above the shoulders
    chin: hands.y - at[0].y >= NOSE_UP * arm,
    hint: up || (angles[0] + angles[1]) / 2 < 145 ? '' : 'Hang from the bar with straight arms.',
  };
}

const OFF_MS = 200; // hands away from the bar for this long have let go
export class PullupCounter {
  constructor() {
    this.count = 0;
    this.squats = []; // every try, for the replay: { angle, seconds, counted }
    this.resetMotion();
  }
  resetMotion() {
    this.hang = this.start = this.lastSeen = this.moved = this.over = null;
    this.top = false;
    this.lowest = 180;
    this.rise = 0;
  }
  update(f, now) {
    if (this.lastSeen !== null && now - this.lastSeen > GONE_MS) this.resetMotion();
    if (!f?.valid) return null;
    this.lastSeen = now;
    // The hands hold still and the body rises, until the shoulders may be level with the bar.
    // Moving the hands is letting go, or a press.
    if (this.hang && apart(f.hands, this.hang.hands) > 0.35 * this.hang.arm) {
      this.moved ??= now; // the detector often misplaces a hand for a frame or two
      if (now - this.moved >= OFF_MS) this.resetMotion();
      return null;
    }
    this.moved = null;
    if (f.angle >= 145) {
      if (!f.up) { this.resetMotion(); return null; } // standing with the arms down
      const attempted = this.start !== null && now - this.start >= 500 && this.rise > 0.2;
      const counted = this.top;
      if (attempted) this.squats.push({ angle: this.lowest, seconds: (now - this.start) / 1000, counted });
      this.resetMotion();
      this.hang = f;
      this.lastSeen = now;
      if (!attempted) return null;
      if (!counted) return 'shallow';
      this.count++;
      return 'rep';
    }
    if (!this.hang) return null;
    this.start ??= now;
    this.rise = Math.max(this.rise, (this.hang.shoulders.y - f.shoulders.y) / this.hang.arm);
    this.lowest = Math.min(this.lowest, f.angle);
    if (f.chin && f.angle <= CHIN_UP && this.rise >= 0.45) {
      this.over ??= now;
      if (now - this.over >= 65) this.top = true; // one misread frame is not enough
    } else this.over = null;
    return null;
  }
}

// ---------- Skipping and running ----------

// Height is measured against the torso, which stays the same length whatever the legs do.
function feetFrame(points, aspect) {
  const at = flat(points, aspect, [11, 12, 23, 24, 27, 28]);
  if (!at) return null;
  const hips = middle(at[23], at[24]), torso = apart(middle(at[11], at[12]), hips);
  if (torso < 0.02 || hips.y > Math.min(at[27].y, at[28].y)) return null; // lying down, or not a body
  return { at, hips, torso };
}
const FEET = 'Step back and face the camera, with your feet in view.';

export function skipFrame(points, aspect = 1) {
  const f = feetFrame(points, aspect);
  if (!f) return { valid: false, hint: FEET };
  const hands = [15, 16].map(i => points[i]).filter(seen);
  if (hands.some(hand => hand.y < Math.min(f.at[11].y, f.at[12].y)))
    return { valid: false, hint: 'Keep your hands low, as if you were turning a rope.' };
  return {
    valid: true, hint: '', torso: f.torso, hips: -f.hips.y,
    feet: -Math.max(f.at[27].y, f.at[28].y), // the lower foot, so a step never looks like a jump
  };
}

const JUMP = 0.07; // how high both feet must rise, in torso lengths
const JUMP_MS = 180; // nobody lands two jumps closer together
export class SkipCounter {
  constructor() {
    this.count = 0;
    this.squats = [];
    this.resetMotion();
  }
  resetMotion() {
    this.low = this.high = this.lastSeen = null;
    this.landed = -Infinity;
    this.air = false;
  }
  // Counts on landing: up from the lowest point, then down from the highest.
  update(f, now) {
    if (this.lastSeen !== null && now - this.lastSeen > GONE_MS) this.resetMotion();
    if (!f?.valid) return null;
    this.lastSeen = now;
    if (this.air) this.fall(f); else this.rise(f);
    if (this.air || this.low !== f || !this.high) return null;
    this.high = null;
    if (now - this.landed < JUMP_MS) return null;
    this.landed = now;
    this.count++;
    return 'rep';
  }
  rise(f) {
    if (!this.low || f.feet < this.low.feet) { this.low = f; return; }
    // The hips go up with the feet. If they do not, the knees only bent.
    if (f.feet - this.low.feet < JUMP * f.torso || f.hips - this.low.hips < JUMP * 0.4 * f.torso) return;
    this.air = true;
    this.high = f;
  }
  fall(f) {
    if (f.feet > this.high.feet) { this.high = f; return; }
    if (this.high.feet - f.feet < JUMP * 0.6 * f.torso) return;
    this.air = false;
    this.low = f;
  }
}

export function runFrame(points, aspect = 1) {
  const f = feetFrame(points, aspect);
  if (!f) return { valid: false, hint: FEET };
  return { valid: true, hint: '', lift: (f.at[28].y - f.at[27].y) / f.torso }; // above 0 when the left foot is higher
}

const STEP_UP = 0.22; // how far one foot must be above the other, in torso lengths
const STEP_MS = 130;
export class RunCounter {
  constructor() {
    this.count = 0;
    this.squats = [];
    this.resetMotion();
  }
  resetMotion() {
    this.lastSeen = null;
    this.foot = 0; // which one went up last: 1 left, -1 right
    this.stepped = -Infinity;
  }
  // Each lift counts once, and the next one must be the other foot.
  update(f, now) {
    if (this.lastSeen !== null && now - this.lastSeen > GONE_MS) this.resetMotion();
    if (!f?.valid) return null;
    this.lastSeen = now;
    const foot = Math.abs(f.lift) < STEP_UP ? 0 : Math.sign(f.lift);
    if (!foot || foot === this.foot || now - this.stepped < STEP_MS) return null;
    this.foot = foot;
    this.stepped = now;
    this.count++;
    return 'rep';
  }
}
