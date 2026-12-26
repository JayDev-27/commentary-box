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
  constructor() {
    this.count = 0;
    this.smooth = null;
    this.standing = false; // true once we have seen the person upright
    this.tracking = false; // true from leaving upright until upright again
    this.lowest = 180;
    this.leftStandingAt = 0;
    this.squats = []; // every try: { angle, seconds, counted }
  }

  // Feed one frame. Returns 'rep', 'shallow' or null.
  update(angle, now) {
    if (angle === null) return null;
    this.smooth = this.smooth === null
      ? angle
      : this.smooth + SMOOTHING * (angle - this.smooth);

    if (this.smooth < UP) {
      if (this.standing) {
        this.standing = false;
        this.tracking = true;
        this.leftStandingAt = now;
        this.lowest = this.smooth;
      }
      this.lowest = Math.min(this.lowest, this.smooth);
      return null;
    }

    const moved = this.tracking;
    this.standing = true;
    this.tracking = false;
    if (!moved || now - this.leftStandingAt < MIN_REP_MS) return null;
    if (this.lowest > PARTIAL) return null;
    const counted = this.lowest <= DOWN;
    this.squats.push({ angle: this.lowest, seconds: (now - this.leftStandingAt) / 1000, counted });
    if (!counted) return 'shallow';
    this.count += 1;
    return 'rep';
  }
}
