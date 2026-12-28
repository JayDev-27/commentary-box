// Every exercise the 3D athletes know. Each one says where the hips, feet and hands are
// at a moment in the movement; solve() bends the knees and elbows to reach them.
//
// To add an exercise, add an entry to MOVES. Metres; the athlete faces +z, +x is their left.
import * as T from 'three';
import { BONES, JOINTS, SPLAY } from './body.js';

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.max(0, Math.min(1, x));
const ease = t => { const x = clamp01(t); return x * x * x * (x * (x * 6 - 15) + 10); };
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rad = d => d * Math.PI / 180;
const V = (x, y, z) => new T.Vector3(x, y, z);
const X = V(1, 0, 0), UP = V(0, 1, 0), BACK = V(0, 0, -1), AHEAD = V(0, 0, 1);
const turn = (pitch = 0, yaw = 0, roll = 0) => new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ'));
const half = (a, b) => a.clone().slerp(b, 0.5);
const STILL = turn();

// ---------- The body, given hips, feet and hands ----------

// A turned frame: y runs back along the limb, x is its hinge.
function frame(direction, hinge) {
  const y = direction.clone().normalize().negate();
  const x = hinge.clone().addScaledVector(y, -hinge.dot(y)).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, x.clone().cross(y)));
}
const pointed = (fingers, palm) => { // a hand: which way the fingers run and the palm faces
  const y = fingers.clone().normalize();
  const z = palm.clone().addScaledVector(y, -palm.dot(y)).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(y.clone().cross(z), y, z));
};

// Two bones reaching from a to b, bending toward pole. Returns the middle joint and the end.
function reach(a, b, l1, l2, pole) {
  const u = b.clone().sub(a), d = Math.min(u.length(), (l1 + l2) * 0.9995);
  u.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const v = pole.clone().addScaledVector(u, -pole.dot(u)).normalize();
  const mid = a.clone().addScaledVector(u, along).addScaledVector(v, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
  return { mid, end: a.clone().addScaledVector(u, d), u, v };
}

// Where each bone is and how it is turned: name -> { rest, at, turn }.
export function solve(who, { root, pelvis = STILL, chest = pelvis, head = chest, feet, hands }) {
  const J = JOINTS[who], out = {};
  const place = (name, rest, at, q) => { out[name] = { rest, at, turn: q }; };
  const on = (name, p) => p.clone().sub(V(...out[name].rest)).applyQuaternion(out[name].turn).add(out[name].at);
  place('pelvis', [0, J.hip[1], J.hip[2]], root, pelvis);
  let parent = 'pelvis';
  for (const [name, q] of [['spine', half(pelvis, chest)], ['chest', chest], ['neck', half(chest, head)], ['head', head]]) {
    place(name, J[name], on(parent, V(...J[name])), q);
    parent = name;
  }
  const joints = { knees: [], wrists: [] };
  [['L', 1], ['R', -1]].forEach(([s, e], n) => {
    const rest = name => [J[name][0] * e, J[name][1], J[name][2]], at = name => V(...rest(name));
    // Legs
    const foot = feet[n], H = on('pelvis', at('hip')), footTurn = foot.turn ?? STILL;
    const leg = reach(H, foot.at, at('hip').distanceTo(at('knee')), at('knee').distanceTo(at('ankle')), foot.knee ?? AHEAD);
    const hinge = leg.v.clone().cross(leg.u);
    const limb = (from, to, a, b, axis) => frame(to.clone().sub(from), axis).multiply(frame(at(b).sub(at(a)), X).invert());
    const thigh = limb(H, leg.mid, 'hip', 'knee', hinge), shin = limb(leg.mid, leg.end, 'knee', 'ankle', hinge);
    place('hipBend' + s, rest('hip'), H, half(pelvis, thigh));
    place('thigh' + s, rest('hip'), H, thigh);
    place('kneeBend' + s, rest('knee'), leg.mid, half(thigh, shin));
    place('shin' + s, rest('knee'), leg.mid, shin);
    place('ankleBend' + s, rest('ankle'), leg.end, half(shin, footTurn));
    place('foot' + s, rest('ankle'), leg.end, footTurn);
    joints.knees.push({ hip: H, knee: leg.mid, ankle: leg.end });

    // Arms. The shoulder itself rises as the arm goes overhead.
    const hand = hands[n], up = UP.clone().applyQuaternion(chest), out_ = V(e, 0, 0).applyQuaternion(chest);
    const l1 = at('shoulder').distanceTo(at('elbow')), l2 = at('elbow').distanceTo(at('wrist'));
    const P = on('chest', at('shoulder'));
    const toward = hand.dirs ? hand.dirs[0].clone().normalize() : hand.at.clone().sub(P).normalize();
    const raised = smoothstep(-0.1, 1, toward.dot(up));
    P.addScaledVector(up, 0.05 * raised).addScaledVector(out_, -0.022 * raised);
    let E, W, bend;
    if (hand.dirs) {
      const [d1, d2] = hand.dirs.map(d => d.clone().normalize());
      E = P.clone().addScaledVector(d1, l1);
      W = E.clone().addScaledVector(d2, l2);
      bend = hand.hinge ?? d1.clone().cross(hand.elbow ?? BACK);
    } else {
      const arm = reach(P, hand.at, l1, l2, hand.elbow ?? BACK);
      E = arm.mid; W = arm.end;
      bend = arm.u.clone().cross(arm.v);
    }
    const upper = limb(P, E, 'shoulder', 'elbow', bend), lower = limb(E, W, 'elbow', 'wrist', bend);
    let forearm = lower, palm = lower;
    if (hand.fingers) { // turn the hand, and share the twist with the forearm
      const F0 = at('wrist').sub(at('elbow')).normalize(), N0 = F0.clone().cross(AHEAD).multiplyScalar(e);
      palm = pointed(hand.fingers, hand.palm).multiply(pointed(F0, N0).invert());
      const q = lower.clone().invert().multiply(palm);
      let twist = 2 * Math.atan2(q.x * F0.x + q.y * F0.y + q.z * F0.z, q.w);
      if (twist > Math.PI) twist -= 2 * Math.PI;
      if (twist < -Math.PI) twist += 2 * Math.PI;
      forearm = lower.clone().multiply(new T.Quaternion().setFromAxisAngle(F0, twist * 0.6));
    }
    place('shoulderBend' + s, rest('shoulder'), P, half(chest, upper));
    place('upperArm' + s, rest('shoulder'), P, upper);
    place('elbowBend' + s, rest('elbow'), E, half(upper, lower));
    place('forearm' + s, rest('elbow'), E, forearm);
    place('hand' + s, rest('wrist'), W, palm);
    joints.wrists.push(W);
  });
  return { bones: out, joints };
}

const one = V(1, 1, 1), shift = new T.Matrix4();
export function matrices(pose, into) { // into: one Matrix4 per bone, in BONES order
  BONES.forEach((name, i) => {
    const { rest, at, turn: q } = pose.bones[name];
    into[i].compose(at, q, one).multiply(shift.makeTranslation(-rest[0], -rest[1], -rest[2]));
  });
}

export function between(a, b, t) { // for changing from one exercise to another
  if (t <= 0) return a;
  if (t >= 1) return b;
  const bones = {};
  for (const name of BONES) {
    const p = a.bones[name], q = b.bones[name];
    bones[name] = { rest: p.rest, at: p.at.clone().lerp(q.at, t), turn: p.turn.clone().slerp(q.turn, t) };
  }
  return { ...b, bones, grip: t < 0.5 ? a.grip : b.grip };
}

const angle = (a, b, c) => { const u = a.clone().sub(b), v = c.clone().sub(b); return u.angleTo(v) * 180 / Math.PI; };
export const kneeOf = pose => Math.min(...pose.joints.knees.map(({ hip, knee, ankle }) => angle(hip, knee, ankle)));

// ---------- Helpers for writing exercises ----------

const both = make => [1, -1].map((e, n) => make(e, n));
const ankle = (J, e, dx = 0, y = 0, z = 0) => V(e * (J.ankle[0] + dx), J.ankle[1] + y, J.ankle[2] + z);
const TOE = V(0, -0.075, 0.15); // from the ankle to the ball of the foot
// Heel up, toes still on the grass.
const onToes = (at, pitch) => ({ at: at.clone().add(TOE).sub(TOE.clone().applyQuaternion(turn(pitch))), turn: turn(pitch) });

// A smooth loop through [time 0 to 1, ...values].
function loop(keys, t) {
  const n = keys.length;
  t -= Math.floor(t);
  let i = n - 1;
  while (i >= 0 && keys[i][0] > t) i--;
  const key = k => { const m = ((k % n) + n) % n; return keys[m].map((v, c) => (c ? v : v + Math.floor(k / n))); };
  const [p0, p1, p2, p3] = [key(i - 1), key(i), key(i + 1), key(i + 2)];
  const span = p2[0] - p1[0], s = (t - p1[0]) / span, s2 = s * s, s3 = s2 * s;
  return p1.slice(1).map((v, c) => {
    c += 1;
    const m1 = (p2[c] - p0[c]) / (p2[0] - p0[0]) * span, m2 = (p3[c] - p1[c]) / (p3[0] - p1[0]) * span;
    return (2 * s3 - 3 * s2 + 1) * v + (s3 - 2 * s2 + s) * m1 + (3 * s2 - 2 * s3) * p2[c] + (s3 - s2) * m2;
  });
}
// Down, a moment at the bottom, up.
const dip = t => (t < 0.46 ? ease(t / 0.46) : t < 0.54 ? 1 : Math.max(0, 1 - ease((t - 0.54) / 0.46))); // rounding can dip below 0, which has no power of 0.85
const hanging = (e, sway = 0) => ({ dirs: [V(e * 0.17, -1, 0.07 + sway), V(e * 0.06, -0.96, 0.27 + sway)], hinge: X });

function stand(J, { breath = 0, sway = 0 }) {
  return {
    root: V(sway * 0.004, J.hip[1] - 0.004, J.hip[2]), pelvis: turn(0, 0, sway * 0.006),
    chest: turn(0.012 * breath, 0.02 * sway), head: turn(0.01 * sway, 0.05 * sway),
    feet: both(e => ({ at: ankle(J, e), knee: V(e * 0.12, 0, 1) })), hands: both(e => hanging(e)),
  };
}

function squat(J, { bend, breath = 0, sway = 0 }) {
  const knee = mix(174, 66, bend);
  const hip = V(...J.hip), thigh = hip.distanceTo(V(...J.knee)), shin = V(...J.knee).distanceTo(V(...J.ankle));
  const long = Math.sqrt(thigh ** 2 + shin ** 2 - 2 * thigh * shin * Math.cos(rad(knee)));
  const back = J.hip[1] * 0.215 * bend ** 0.85;
  const dz = J.hip[2] - back - J.ankle[2], dx = J.hip[0] - J.ankle[0];
  const y = J.ankle[1] + Math.sqrt(long ** 2 - dz ** 2 - dx ** 2);
  const lean = rad(42) * bend ** 0.9, lift = rad(mix(4, 78, bend ** 0.8));
  const arm = (e, a, wide) => V(e * wide, -Math.cos(a), Math.sin(a));
  return {
    root: V(sway * 0.004, y, J.hip[2] - back),
    pelvis: turn(lean * 0.86), chest: turn(lean + 0.012 * breath), head: turn(lean * 0.12 + 0.01 * sway),
    feet: both(e => ({ at: ankle(J, e), knee: V(Math.sin(e * (SPLAY * 0.4 + 0.42 * bend)), 0, Math.cos(SPLAY * 0.4 + 0.42 * bend)) })),
    hands: both(e => ({ dirs: [arm(e, lift, mix(0.17, 0.06, bend)), arm(e, lift + rad(mix(13, 22, bend)), mix(0.06, -0.14, bend))], hinge: X })),
  };
}

function pushup(J, { bend, breath = 0 }) {
  const foot = 1.15; // how far the feet are tipped onto their toes
  const heel = 0.075 * Math.cos(foot) + 0.15 * Math.sin(foot) + 0.012;
  const shoulderAt = tilt => { // the body turns about the ankles like a plank
    const y = J.shoulder[1] - J.ankle[1], z = J.shoulder[2] - J.ankle[2];
    return [heel + y * Math.cos(tilt) - z * Math.sin(tilt), y * Math.sin(tilt) + z * Math.cos(tilt)];
  };
  const tiltFor = height => { let lo = 0.8, hi = 1.6; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (shoulderAt(m)[0] > height) lo = m; else hi = m; } return lo; };
  const arm = V(...J.shoulder).distanceTo(V(...J.elbow)) + V(...J.elbow).distanceTo(V(...J.wrist));
  const wristY = 0.045, top = tiltFor(wristY + arm * 0.985), tilt = tiltFor(wristY + mix(arm * 0.985, arm * 0.4, bend) + 0.003 * breath);
  const middle = shoulderAt(top)[1] * 0.56; // keep the athlete centred on the origin
  const hy = J.hip[1] - J.ankle[1], hz = J.hip[2] - J.ankle[2];
  return {
    root: V(0, heel + hy * Math.cos(tilt) - hz * Math.sin(tilt) + 0.012, hy * Math.sin(tilt) + hz * Math.cos(tilt) - middle),
    pelvis: turn(tilt), chest: turn(tilt - 0.03), head: turn(tilt - 0.42 + 0.1 * bend),
    feet: both(e => ({ at: V(e * J.ankle[0] * 0.8, heel, -middle), turn: turn(foot, -e * 0.08), knee: V(0, 0, 1).applyQuaternion(turn(tilt)) })),
    hands: both(e => ({
      at: V(e * (J.shoulder[0] + 0.075), wristY, shoulderAt(top)[1] - middle + 0.0),
      elbow: V(e * 0.75, 0.25, -0.75), fingers: V(e * -0.08, -0.04, 1), palm: V(0, -1, 0),
    })),
  };
}

export const BAR = { man: 2.24, woman: 2.08 }; // height of the pull-up bar
function pullup(J, { bend, breath = 0, sway = 0, who }) {
  const arm = V(...J.shoulder).distanceTo(V(...J.elbow)) + V(...J.elbow).distanceTo(V(...J.wrist));
  const wide = J.shoulder[0] + 0.13, wristY = BAR[who] - 0.062;
  const hang = Math.sqrt((arm * 0.985) ** 2 - (wide - J.shoulder[0] + 0.022) ** 2) + 0.049;
  const lean = -mix(0.03, 0.24, bend);
  const shoulder = wristY - mix(hang, -0.055, bend); // height of the shoulders
  const up = J.shoulder[1] - J.hip[1];
  const z = mix(0, -0.13, bend) + 0.012 * sway;
  const root = V(0, shoulder - up * Math.cos(lean), z - up * Math.sin(lean) * 0.75);
  return {
    root, pelvis: turn(lean * 0.4 + 0.02 * sway), chest: turn(lean + 0.008 * breath), head: turn(lean * 0.5 - 0.16 * bend),
    feet: both(e => ({
      at: root.clone().add(V(e * 0.035 + (e > 0 ? 0 : -0.02), -J.hip[1] * mix(0.66, 0.6, bend), mix(-0.28, -0.24, bend) - (e > 0 ? 0 : 0.055))),
      turn: turn(1.25), knee: V(e * 0.12, -0.2, 1),
    })),
    hands: both(e => ({
      at: V(e * wide, wristY, 0.0), elbow: V(e * mix(0.5, 0.45, bend), -0.7, mix(0.5, 0.3, bend)), fingers: V(0, 1, 0), palm: V(0, 0, 1),
    })),
    grip: true,
  };
}

function jack(J, { t, depth = 1 }) {
  const open = (0.5 - 0.5 * Math.cos(2 * Math.PI * t)) * depth, hop = 0.075 * Math.sin(2 * Math.PI * t) ** 2;
  const soft = 0.02 + 0.03 * Math.cos(2 * Math.PI * t) ** 2; // knees give on landing
  const a = rad(mix(9, 166, open)), b = a + rad(mix(6, 10, open));
  const out = 0.27 * open, leg = J.hip[1] - J.ankle[1];
  const y = J.ankle[1] + Math.sqrt(leg * leg - out * out) - soft + hop;
  const tip = 0.55 * smoothstep(0.01, 0.06, hop);
  const meet = smoothstep(0.62, 1, open); // the hands come together overhead
  return {
    root: V(0, y, J.hip[2] - 0.01), pelvis: turn(0.05), chest: turn(0.06), head: turn(-0.02),
    feet: both(e => ({ ...onToes(ankle(J, e, out, hop), tip), knee: V(e * 0.35, 0, 1) })),
    hands: both(e => ({ dirs: [V(e * mix(Math.sin(a), 0.02, meet), -Math.cos(a), 0.06), V(e * mix(Math.sin(b), -0.3, meet), -Math.cos(b), 0.1)], elbow: V(0, 0, -1) })),
  };
}

function skip(J, { t }) {
  // One hop for each turn of the rope. It passes under the feet at t = 0.
  const air = Math.cos(2 * Math.PI * t), hop = 0.1 * Math.max(0, air + 0.12);
  const soft = 0.018 + 0.05 * Math.max(0, -air) ** 1.4;
  const tip = 0.5 * smoothstep(0.004, 0.06, hop);
  const spin = 2 * Math.PI * t;
  return {
    root: V(0, J.hip[1] - soft + hop, J.hip[2] - soft * 0.4), pelvis: turn(0.06 + soft), chest: turn(0.07 + soft), head: turn(0.02),
    feet: both(e => ({ ...onToes(ankle(J, e, -0.03, hop, e * 0.02), 0.14 + tip), knee: V(e * 0.1, 0, 1) })),
    hands: both(e => ({
      at: V(e * (J.shoulder[0] + 0.19), J.wrist[1] * 0.97 + 0.055 + hop * 0.7 + 0.018 * Math.cos(spin), 0.17 + 0.018 * Math.sin(spin)),
      elbow: V(e * 0.12, -0.35, -1), fingers: V(e * 0.8, -0.12, 0.6), palm: V(e * -0.45, 0.1, 0.9),
    })),
    grip: true, rope: t,
  };
}

// The foot's path under the hips through one stride: time, forward, up, tip onto the toes.
const STRIDE = [[0, 0.25, 0, -0.12], [0.1, 0.06, 0, 0], [0.24, -0.2, 0, 0.12], [0.36, -0.42, 0.075, 0.85], [0.5, -0.5, 0.36, 1.45], [0.63, -0.2, 0.45, 1.15], [0.77, 0.2, 0.36, 0.45], [0.9, 0.38, 0.13, -0.05]];
export const RUN_SPEED = 2.65; // metres a second at the usual pace, so the feet do not slide
function run(J, { t }) {
  const k = J.hip[1] / 0.925, up = Math.cos(4 * Math.PI * (t - 0.43));
  const yaw = 0.13 * Math.cos(2 * Math.PI * t);
  return {
    root: V(0.012 * Math.sin(2 * Math.PI * (t - 0.02)), J.hip[1] - 0.042 + 0.032 * up, J.hip[2]),
    pelvis: turn(0.13, -yaw, 0.04 * Math.sin(2 * Math.PI * t)), chest: turn(0.17, yaw * 1.3), head: turn(0.03, 0),
    feet: both((e, n) => {
      const [z, y, tip] = loop(STRIDE, t + n * 0.5);
      return { at: V(e * 0.055, J.ankle[1] + y * k, z * k), turn: turn(tip), knee: V(e * 0.05, 0.2, 1) };
    }),
    hands: both((e, n) => { // each arm swings with the opposite leg
      const s = 0.5 + 0.5 * Math.cos(2 * Math.PI * (t + n * 0.5 + 0.5) - 0.35);
      const hand = V(e * mix(J.shoulder[0] + 0.05, J.shoulder[0] - 0.09, s), J.shoulder[1] - mix(0.36, 0.17, s) * k, mix(-0.1, 0.34, s) * k + 0.05);
      return { at: hand, elbow: V(e * 0.35, -0.25, -1) };
    }),
    grip: true,
  };
}

function lunge(J, { t, rep = 0 }) {
  const front = rep % 2 ? 1 : 0; // alternate legs
  const step = t < 0.5 ? ease(t / 0.3) : 1 - ease((t - 0.7) / 0.3);
  const down = t < 0.5 ? ease((t - 0.14) / 0.3) : 1 - ease((t - 0.54) / 0.3);
  const lift = 0.09 * Math.sin(Math.PI * clamp01(t < 0.5 ? t / 0.3 : (t - 0.7) / 0.3));
  const k = J.hip[1] / 0.925, far = 0.68 * k * step;
  return {
    root: V(0, J.hip[1] - 0.004 - 0.36 * k * down - 0.03 * step * (1 - down), J.hip[2] + far * mix(0.42, 0.56, down)),
    pelvis: turn(0.04 + 0.05 * down), chest: turn(0.07 + 0.06 * down), head: turn(0.02),
    feet: both((e, n) => (n === front
      ? { at: ankle(J, e, 0, lift, far), turn: turn(-0.18 * Math.sin(Math.PI * step) * (1 - down)), knee: V(e * 0.08, 0, 1) }
      : { ...onToes(ankle(J, e), 0.95 * Math.max(down, 0.45 * step)), knee: V(e * 0.05, -0.3, 1) })),
    hands: both(e => ({
      at: V(e * (J.shoulder[0] - 0.05), J.hip[1] - 0.004 - 0.36 * k * down + 0.27 * k, J.hip[2] + far * 0.56 + mix(0.2, 0.26, down)).add(V(0, 0, 0.05)),
      elbow: V(e * 0.5, -0.5, -1),
    })),
    grip: true,
  };
}

// Sitting at the desk in the commentary box, talking with the hands.
// voice and listen, from 0 to 1, say who has the line. Without them both chat away on their own.
export function commentator(who, { clock, seed = 0, partner = 1, desk = 0.76, voice = null, listen = 0, beat = 0, aside = 0 }) { // aside: how far to turn to the other one
  const J = JOINTS[who], wave = (f, p = 0) => Math.sin(clock * f + seed * 3.1 + p);
  const excited = voice === null ? smoothstep(0.35, 0.9, wave(0.42)) : voice * (0.75 + 0.25 * wave(1.1));
  const glance = smoothstep(0.2, 0.8, wave(0.27, 1.3));
  const look = (voice === null ? glance : mix(glance * 0.5 * (1 - voice), 0.8, listen) + aside) * partner;
  const seat = 0.58;
  const lean = 0.17 + 0.02 * wave(0.5) + 0.06 * excited;
  const chest = turn(lean, 0.1 * look + 0.05 * wave(0.7));
  return solve(who, {
    root: V(0, seat, 0), pelvis: turn(lean * 0.5), chest, head: turn(0.02 + 0.04 * wave(1.9) * excited + 0.15 * beat, 0.62 * look + 0.07 * wave(0.9, 2)),
    feet: both(e => ({ at: V(e * 0.16, J.ankle[1], 0.42), knee: V(e * 0.2, 0.6, 1) })),
    hands: both((e, n) => {
      const talk = excited * (n === (partner > 0 ? 0 : 1) ? 1 : 0); // the other hand stays on the desk
      return {
        // At rest the wrists lie on the desk, whatever the shoulders do.
        at: V(e * mix(n ? 0.15 : 0.18, 0.25 + 0.03 * wave(3.1), talk), desk + 0.041 + talk * (0.15 + 0.04 * wave(4.3)), mix(n ? 0.53 : 0.56, 0.47 + 0.03 * wave(3.7, 1), talk)),
        elbow: V(e * 0.5, -1, -0.25), fingers: V(e * mix(-0.55, -0.15, talk), mix(-0.05, 0.75, talk), mix(1, 0.7, talk)), palm: V(e * -0.8 * talk, -1 + 0.8 * talk, 0.2 * talk),
      };
    }),
  });
}

// ---------- The list ----------

const slow = shape => (J, at) => shape(J, { ...at, bend: dip(at.t) * (at.depth ?? 1) });

export const MOVES = {
  squat: { name: 'Squat', works: 'Thighs and glutes', seconds: 2.4, rest: 0.42, pose: slow(squat), look: [1.02, 4.9, 0.78], counted: true },
  pushup: { name: 'Push-up', works: 'Chest, shoulders and core', seconds: 2.2, rest: 0.25, pose: slow(pushup), look: [1.12, 4.4, 0.42], counted: true },
  pullup: { name: 'Pull-up', works: 'Back and arms', seconds: 2.8, rest: 0.35, pose: slow(pullup), look: [0.62, 5.8, 1.32], prop: 'bar', counted: true },
  lunge: { name: 'Lunge', works: 'Thighs, glutes and balance', seconds: 2.6, rest: 0.25, pose: lunge, look: [1.15, 5.0, 0.8], counted: true },
  jack: { name: 'Jumping jack', works: 'Whole body, heart rate', seconds: 1.05, rest: 0, pose: jack, look: [0.35, 5.6, 0.98], counted: true },
  skip: { name: 'Skipping', works: 'Calves and heart rate', seconds: 0.56, rest: 0, pose: skip, look: [0.55, 5.2, 0.92], prop: 'rope' },
  run: { name: 'Running', works: 'Legs, heart and lungs', seconds: 0.72, rest: 0, pose: run, look: [1.2, 5.2, 0.86] },
};

// at: { t: 0 to 1 through the movement, clock: seconds, depth, rep }
export function poseOf(who, move, at) {
  const J = JOINTS[who], clock = at.clock ?? 0;
  const life = { who, breath: Math.sin(clock * 1.7), sway: Math.sin(clock * 0.6), ...at };
  const spec = move === 'stand' ? stand(J, life) : MOVES[move].pose(J, life);
  return { ...solve(who, spec), grip: Boolean(spec.grip), rope: spec.rope };
}
