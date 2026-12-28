// Sculpts a person from code: no model files. Runs in a worker (see simulator.js).
//
// A body is a list of simple solids (tapered capsules and ellipsoids for bones and
// muscles) melted together into one distance field. "Surface nets" turns that field
// into a mesh, and every point gets weights that say which bones carry it.
//
// Units are metres. The person stands at the origin, facing +z, with +x on their left.

import { headShape } from './head.js';

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------- Solids ----------

// A capsule that tapers from radius r1 at a to r2 at b.
function cone(a, b, r1, r2, k = 0.02) {
  const [ax, ay, az] = a;
  const bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az;
  const l2 = bx * bx + by * by + bz * bz, rr = r1 - r2;
  const a2 = l2 - rr * rr, il2 = 1 / l2;
  const d = (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az;
    const t = px * bx + py * by + pz * bz, s = t - l2;
    const qx = px * l2 - bx * t, qy = py * l2 - by * t, qz = pz * l2 - bz * t;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = t * t * l2, z2 = s * s * l2;
    const h = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(s) * a2 * z2 > h) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(t) * a2 * y2 < h) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - r1;
  };
  const r = Math.max(r1, r2);
  return { d, k, c: a.map((v, i) => (v + b[i]) / 2), R: Math.sqrt(l2) / 2 + r };
}

// An ellipsoid, optionally tilted around x, then z (radians).
function ball(c, r, k = 0.02, tiltX = 0, tiltZ = 0) {
  const [cx, cy, cz] = c, [rx, ry, rz] = r;
  const cX = Math.cos(tiltX), sX = Math.sin(tiltX), cZ = Math.cos(tiltZ), sZ = Math.sin(tiltZ);
  const d = (x, y, z) => {
    let px = x - cx, py = y - cy, pz = z - cz, t;
    t = cZ * px + sZ * py; py = -sZ * px + cZ * py; px = t;
    t = cX * py + sX * pz; pz = -sX * py + cX * pz; py = t;
    const ux = px / rx, uy = py / ry, uz = pz / rz;
    const k0 = Math.sqrt(ux * ux + uy * uy + uz * uz);
    if (k0 < 1e-4) return -Math.min(rx, ry, rz);
    const vx = ux / rx, vy = uy / ry, vz = uz / rz;
    return (k0 * (k0 - 1)) / Math.sqrt(vx * vx + vy * vy + vz * vz);
  };
  return { d, k, c, R: Math.max(rx, ry, rz) };
}

const carve = solid => ({ ...solid, cut: true });
const flip = ([x, y, z]) => [-x, y, z];

const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

// The melted-together surface. Each 5 cm cube of space remembers which solids are close
// enough to matter there, which makes this about ten times faster.
function field(solids) {
  const cubes = new Map();
  const lookup = (x, y, z) => {
    const i = Math.floor(x * 20), j = Math.floor(y * 20), k = Math.floor(z * 20);
    const key = (i + 99) * 40000 + (j + 99) * 200 + k + 99;
    let near = cubes.get(key);
    if (!near) {
      const [cx, cy, cz] = [(i + 0.5) / 20, (j + 0.5) / 20, (k + 0.5) / 20];
      near = solids.filter(s => Math.hypot(cx - s.c[0], cy - s.c[1], cz - s.c[2]) - s.R < 0.1
        && (s.R > 0.9 || s.d(cx, cy, cz) < 0.1));
      cubes.set(key, near);
    }
    return near;
  };
  return (x, y, z) => {
    const near = lookup(x, y, z);
    let d = 0.08;
    for (let i = 0; i < near.length; i++) {
      const s = near[i];
      d = s.cut ? -smin(-d, s.d(x, y, z), s.k) : smin(d, s.d(x, y, z), s.k);
    }
    return d;
  };
}

// Cheap smooth noise, for fabric folds and skin tone.
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
export function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const s = t => t * t * (3 - 2 * t);
  const u = s(x - X), v = s(y - Y), w = s(z - Z);
  const at = (i, j, k) => hash(X + i, Y + j, Z + k);
  return mix(
    mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v),
    mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w) * 2 - 1;
}

// ---------- The two people ----------

// Joints of the left side; the right side mirrors them.
export const JOINTS = {
  man: {
    pelvis: [0, 0.96, -0.005], spine: [0, 1.1, -0.01], chest: [0, 1.25, -0.015],
    neck: [0, 1.49, -0.025], head: [0, 1.585, -0.008],
    hip: [0.092, 0.925, 0], knee: [0.106, 0.5, 0.008], ankle: [0.114, 0.09, -0.018],
    shoulder: [0.194, 1.434, -0.02], elbow: [0.272, 1.158, -0.024], wrist: [0.312, 0.915, 0.02],
  },
  woman: {
    pelvis: [0, 0.905, -0.005], spine: [0, 1.035, -0.01], chest: [0, 1.165, -0.015],
    neck: [0, 1.385, -0.022], head: [0, 1.472, -0.006],
    hip: [0.09, 0.87, 0], knee: [0.094, 0.472, 0.008], ankle: [0.1, 0.082, -0.016],
    shoulder: [0.152, 1.335, -0.018], elbow: [0.23, 1.082, -0.022], wrist: [0.274, 0.86, 0.02],
  },
};
// Sculpt them with the arms held out: against the ribs, arm and body would fuse and tear when the arm lifts.
const OUT = 0.32; // radians
for (const J of Object.values(JOINTS)) {
  const [sx, sy] = J.shoulder;
  for (const name of ['elbow', 'wrist']) {
    const [x, y, z] = J[name];
    J[name] = [sx + (x - sx) * Math.cos(OUT) - (y - sy) * Math.sin(OUT), sy + (x - sx) * Math.sin(OUT) + (y - sy) * Math.cos(OUT), z];
  }
}
export const SPLAY = 0.21; // toes turned out, radians

function anatomy(who, grip = false) {
  const J = JOINTS[who], man = who === 'man';
  const m = man ? 1 : 0.82; // muscle
  const both = make => [1, -1].flatMap(s => make(s, v => (s > 0 ? v : flip(v))));
  const along = (a, b, t, off = [0, 0, 0]) => a.map((v, i) => mix(v, b[i], t) + off[i]);

  const legs = both((s, f) => {
    const { hip, knee, ankle } = J;
    const g = man ? 1 : 0.95;
    const thigh = (t, off) => f(along(hip, knee, t, off));
    const shin = (t, off) => f(along(knee, ankle, t, off));
    return [
      cone(thigh(-0.02), thigh(0.94), (man ? 0.081 : 0.083) * g, 0.05 * g, 0.03),
      ball(thigh(0.42, [0.002, 0, 0.038]), [0.044 * g, 0.165, 0.046 * m], 0.014, 0.05), // the long muscle down the front
      ball(thigh(0.52, [0.04, 0, 0.016]), [0.034 * m, 0.15, 0.046 * g], 0.012),
      ball(thigh(0.8, [-0.03, 0, 0.028]), [0.026 * m, 0.058, 0.029 * m], 0.01, 0, 0.25 * s), // the teardrop above the knee
      ball(thigh(0.48, [0, 0, -0.034]), [0.052 * g, 0.16, 0.042 * m], 0.03),
      ball(thigh(0.22, [-0.03, 0, 0]), [0.045, 0.1, 0.055], 0.03),
      ball(f([knee[0], knee[1] + 0.006, knee[2] + 0.034]), [0.025 * g, 0.032, 0.018], 0.018),
      cone(f([knee[0], knee[1] - 0.045, knee[2] + 0.026]), f([knee[0] + 0.002, knee[1] - 0.2, knee[2] + 0.012]), 0.016, 0.014, 0.03),
      cone(shin(-0.02), shin(1), 0.046 * g, 0.031 * g, 0.03),
      ball(shin(0.28, [-0.02, 0, -0.03]), [0.036 * g, 0.1, 0.043 * m], 0.02, -0.05), // the two halves of the calf
      ball(shin(0.25, [0.018, 0, -0.024]), [0.032 * g, 0.092, 0.04 * m], 0.02, -0.05),
      ball(shin(0.34, [0.018, 0, 0.012]), [0.018 * g, 0.11, 0.02 * m], 0.012), // beside the shin bone
      cone(shin(0.62, [0, 0, -0.022]), shin(1, [0, -0.01, -0.02]), 0.014, 0.011, 0.02),
      ball(f([ankle[0] + 0.03, ankle[1] + 0.004, ankle[2]]), [0.01, 0.014, 0.013], 0.015),
      ball(f([ankle[0] - 0.03, ankle[1] + 0.012, ankle[2]]), [0.01, 0.014, 0.013], 0.015),
    ];
  });

  const hips = man ? [
    ball([0, 0.985, -0.004], [0.144, 0.1, 0.096], 0.04),
    ...both((s, f) => [ball(f([0.074, 0.925, -0.062]), [0.082, 0.088, 0.07], 0.035)]),
    ball([0, 0.885, 0.045], [0.045, 0.045, 0.045], 0.05),
  ] : [
    ball([0, 0.92, -0.004], [0.15, 0.1, 0.096], 0.05),
    ...both((s, f) => [
      ball(f([0.073, 0.862, -0.064]), [0.079, 0.088, 0.069], 0.04),
      ball(f([0.112, 0.85, 0]), [0.052, 0.09, 0.07], 0.05),
    ]),
  ];

  const trunk = man ? [
    ball([0, 1.09, 0], [0.126, 0.15, 0.086], 0.055),
    ball([0, 1.29, -0.012], [0.156, 0.18, 0.106], 0.05),
    ...both((s, f) => [
      cone(f([0, 1.425, -0.02]), f([0.152, 1.434, -0.022]), 0.066, 0.054, 0.04),
      ball(f([0.066, 1.345, 0.052]), [0.076, 0.06, 0.038], 0.04, -0.12, 0.18 * s),
      cone(f([0.09, 1.362, 0.042]), f([0.176, 1.392, 0.004]), 0.04, 0.034, 0.045), // where the chest muscle runs into the arm
      ball(f([0.128, 1.265, -0.045]), [0.046, 0.14, 0.052], 0.045, 0, -0.2 * s),
      cone(f([0.03, 1.51, -0.045]), f([0.155, 1.462, -0.03]), 0.038, 0.034, 0.05),
      ball(f([0.036, 1.1, 0.082]), [0.026, 0.1, 0.014], 0.02),
      cone(f([0.022, 1.458, 0.05]), f([0.15, 1.484, 0.01]), 0.0085, 0.0085, 0.014),
    ]),
    carve(cone([0, 1.36, 0.124], [0, 1.02, 0.112], 0.012, 0.012, 0.04)),
    carve(cone([0, 1.42, -0.142], [0, 1.02, -0.128], 0.018, 0.018, 0.04)),
  ] : [
    ball([0, 1.045, 0], [0.091, 0.14, 0.071], 0.055),
    ball([0, 1.19, -0.014], [0.12, 0.16, 0.087], 0.05),
    ...both((s, f) => [
      cone(f([0, 1.328, -0.02]), f([0.115, 1.336, -0.02]), 0.054, 0.042, 0.04),
      ball(f([0.057, 1.214, 0.058]), [0.055, 0.056, 0.05], 0.026, -0.12, 0.1 * s), // fuller below, as gravity has it
      cone(f([0.066, 1.292, 0.03]), f([0.058, 1.228, 0.058]), 0.03, 0.044, 0.045), // and a long slope above
      ball(f([0.096, 1.18, -0.038]), [0.036, 0.12, 0.042], 0.045, 0, -0.18 * s),
      cone(f([0.024, 1.405, -0.036]), f([0.125, 1.362, -0.026]), 0.029, 0.026, 0.045),
      cone(f([0.02, 1.362, 0.036]), f([0.125, 1.383, 0.008]), 0.007, 0.007, 0.013),
    ]),
    carve(cone([0, 1.33, -0.12], [0, 0.98, -0.11], 0.016, 0.016, 0.04)),
  ];

  const w = man ? 1.06 : 0.71;
  const arms = both((s, f) => {
    const { shoulder, elbow, wrist } = J;
    const upper = (t, off) => f(along(shoulder, elbow, t, off));
    const lower = (t, off) => f(along(elbow, wrist, t, off));
    const hand = palm(J, f, w, grip);
    return [
      // The shoulder in three parts: front, side and back
      ball(upper(0.15, [0.004, 0, 0.022 * w]), [0.04 * w, 0.078 * w, 0.038 * w], 0.011, 0.1, (0.24 + OUT) * s),
      ball(upper(0.17, [0.02 * w, 0.002, 0]), [0.038 * w, 0.088 * w, 0.042 * w], 0.011, 0, (0.3 + OUT) * s),
      ball(upper(0.14, [0.004, 0, -0.024 * w]), [0.039 * w, 0.074 * w, 0.036 * w], 0.011, -0.1, (0.24 + OUT) * s),
      cone(upper(0), upper(1), 0.043 * w, 0.033 * w, 0.024),
      ball(upper(0.6, [-0.003, 0, 0.022 * w]), [0.033 * w, 0.076, 0.035 * w], 0.007, 0, (0.3 + OUT) * s), // biceps
      // Triceps: two heads with a flat tendon between them
      ball(upper(0.47, [0.018 * w, 0.004, -0.017 * w]), [0.026 * w, 0.082, 0.032 * w], 0.007, 0, (0.3 + OUT) * s),
      ball(upper(0.5, [-0.014 * w, 0, -0.024 * w]), [0.028 * w, 0.092, 0.029 * w], 0.007, 0, (0.3 + OUT) * s),
      ball(upper(0.78, [0.018 * w, 0, 0.008]), [0.015 * w, 0.05, 0.02 * w], 0.009, 0, (0.3 + OUT) * s),
      ball(upper(1, [0.004, 0.004, -0.02 * w]), [0.018 * w, 0.022 * w, 0.02 * w], 0.02),
      cone(lower(0), lower(1), 0.035 * w, 0.0225 * w, 0.02),
      ball(lower(0.17, [0.013 * w, 0, 0.02 * w]), [0.023 * w, 0.082, 0.023 * w], 0.009, -0.12, (0.2 + OUT) * s), // from above the elbow to the thumb
      ball(lower(0.25, [0.018 * w, 0, -0.008 * w]), [0.023 * w, 0.09, 0.027 * w], 0.009, -0.05, (0.2 + OUT) * s),
      ball(lower(0.24, [-0.01 * w, 0, 0.004 * w]), [0.028 * w, 0.086, 0.032 * w], 0.012, -0.12, (0.2 + OUT) * s),
      ball(lower(0.95, [0.012 * w, 0, -0.012 * w]), [0.007, 0.01, 0.007], 0.009), // the bone at the wrist
      ...hand,
    ];
  });
  return { J, man, legs, hips, trunk, arms, head: neck(J, man) };
}

// Hand in a frame whose y axis runs from the wrist to the fingertips.
function palm(J, f, w, grip) {
  const { elbow, wrist } = J;
  const n = v => { const l = Math.hypot(...v); return v.map(c => c / l); };
  const y = n(wrist.map((v, i) => v - elbow[i]));
  const x = n([y[2], 0, -y[0]].map((v, i) => v * 0.2 + [0, 0, 1][i])); // toward the thumb: forward
  const z = [y[1] * x[2] - y[2] * x[1], y[2] * x[0] - y[0] * x[2], y[0] * x[1] - y[1] * x[0]];
  const S = w * 0.55 + 0.45;
  const at = (a, b, c) => f(wrist.map((v, i) => v + S * (x[i] * a + y[i] * b + z[i] * c)));
  const side = z[0] > 0 ? -1 : 1; // the palm faces the body
  const out = [
    cone(at(0.006, 0.0, 0), at(0.004, 0.05, 0), 0.021 * S, 0.02 * S, 0.02),
    cone(at(0.026, 0.045, 0), at(0.03, 0.085, 0), 0.014 * S, 0.0115 * S, 0.016),
    cone(at(0.008, 0.045, 0), at(0.01, 0.09, 0), 0.0145 * S, 0.0115 * S, 0.016),
    cone(at(-0.01, 0.045, 0), at(-0.009, 0.087, 0), 0.014 * S, 0.011 * S, 0.016),
    cone(at(-0.025, 0.045, 0), at(-0.027, 0.08, 0), 0.013 * S, 0.0105 * S, 0.016),
  ];
  const fingers = [[0.031, 0.088, 0.072, 0.0092], [0.0105, 0.093, 0.081, 0.0095], [-0.0095, 0.09, 0.075, 0.0091], [-0.028, 0.083, 0.06, 0.0081]];
  for (const [a, b, len, r] of fingers) {
    let p = [a, b, 0], bend = grip ? 0.5 : 0.12;
    for (const [part, taper] of [[0.44, 0.94], [0.32, 0.86], [0.24, 0.76]]) {
      const q = [p[0], p[1] + Math.cos(bend) * len * part, p[2] + side * Math.sin(bend) * len * part];
      out.push(cone(at(...p), at(...q), r * S, r * taper * S, 0.004));
      p = q;
      bend += grip ? 1.12 : 0.3;
    }
  }
  if (grip) { // the thumb closes over the fingers
    out.push(
      cone(at(0.02, 0.02, 0.004 * side), at(0.042, 0.05, 0.022 * side), 0.0155 * S, 0.0115 * S, 0.014),
      cone(at(0.042, 0.05, 0.022 * side), at(0.036, 0.07, 0.046 * side), 0.0108 * S, 0.0098 * S, 0.006),
      cone(at(0.036, 0.07, 0.046 * side), at(0.014, 0.076, 0.055 * side), 0.0098 * S, 0.0078 * S, 0.005),
    );
    return out;
  }
  out.push(
    cone(at(0.02, 0.02, 0.004 * side), at(0.046, 0.055, 0.016 * side), 0.0155 * S, 0.0115 * S, 0.014),
    cone(at(0.046, 0.055, 0.016 * side), at(0.054, 0.085, 0.022 * side), 0.0108 * S, 0.0098 * S, 0.006),
    cone(at(0.054, 0.085, 0.022 * side), at(0.054, 0.108, 0.025 * side), 0.0098 * S, 0.0078 * S, 0.005),
  );
  return out;
}

// Only the neck, with the outline head.js measured, so the two meet without a join.
function neck(J, man) {
  const { P, s, width, front, back, row, depth } = headShape(man ? 'man' : 'woman');
  const mid = depth(1335), top = P.seam - 45, base = P.seam + 130;
  const sections = Array.from({ length: base - top + 2 }, (_, i) => [width(top + i) * s, (1335 - front(top + i)) * s, (back(top + i) - 1335) * s]);
  const d = (x, y, z) => {
    const r = row(y), at = Math.max(0, Math.min(base - top, r - top)), i = Math.floor(at), t = at - i;
    const [a, b] = [sections[i], sections[i + 1]], dz = z - mid, q = dz > 0 ? 1 : 2;
    const w = mix(a[0], b[0], t), l = mix(a[q], b[q], t);
    const k = (Math.abs(x / w) ** 2.25 + Math.abs(dz / l) ** 2.25) ** (1 / 2.25);
    const side = k < 0.2 ? -Math.min(w, l) * (1 - k) : Math.hypot(x, dz) * (1 - 1 / k);
    return Math.max(side, (top - r) * s, (r - base) * s);
  };
  return [{ d, k: 0.045, c: [0, J.neck[1], mid], R: 0.16 }];
}

// ---------- Clothes ----------

// Soft ridges that wander diagonally, like cloth hanging and pulling.
const crease = (x, y, z, seed) => {
  const slant = y * 5 + Math.abs(x) * 9;
  return (1 - Math.abs(noise(x * 9 + slant * 0.5 + seed * 7, y * 3.5, z * 9 + slant * 0.3)) * 2.6) * 0.6
    + 0.4 * noise(x * 22 + seed, y * 10 + slant, z * 22);
};

function clothes({ J, man, legs, hips, trunk, head }) {
  // With the neck, or its base shows through the back. A sports top holds her chest and spans the middle.
  const torso = field([...legs, ...hips, ...trunk, ...head, ...(man ? [] : [ball([0, 1.222, 0.048], [0.064, 0.056, 0.047], 0.05), ball([0, 1.165, 0.034], [0.08, 0.05, 0.044], 0.05)])]);
  const lower = field([...legs, ...hips, trunk[0]]);
  const pieces = [];
  const S = J.shoulder;
  if (man) {
    const cuts = field([
      ...[1, -1].map(e => ball([e * (S[0] + 0.02), S[1] - 0.022, 0], [0.08, 0.108, 0.16], 0.01)),
      ball([0, 1.545, 0.05], [0.082, 0.105, 0.11], 0.01),
      ball([0, 1.565, -0.06], [0.088, 0.082, 0.1], 0.02),
    ]);
    pieces.push({
      name: 'vest', cuts, box: [[-0.24, 0.84, -0.22], [0.24, 1.57, 0.2]], cell: 0.0055,
      d(x, y, z) {
        const loose = 0.007 + 0.014 * smooth(1.32, 1.08, y) - 0.006 * smooth(1.0, 0.9, y);
        const fold = 0.0022 * Math.sin(Math.atan2(x, z) * 9 + 5 * noise(x * 5, y * 4, z * 5)) * smooth(1.25, 0.95, y)
          + 0.0035 * noise(x * 16, y * 9, z * 16) + crease(x, y, z, 1) * 0.0075 * smooth(1.36, 1.1, y);
        const cut = cuts(x, y, z), hem = 0.7 + 0.3 * smooth(0, 0.03, cut); // thinner at the edges
        return Math.max(torso(x, y, z) - (loose + fold) * hem, 0.892 + 0.003 * noise(x * 9, 0, z * 9) - y, y - 1.56, -cut);
      },
    }, {
      name: 'shorts', box: [[-0.28, 0.53, -0.22], [0.28, 1.04, 0.22]], cell: 0.0062,
      d(x, y, z) {
        const loose = 0.008 + 0.02 * smooth(0.88, 0.62, y);
        const a = Math.atan2(Math.abs(x) - 0.1, z);
        const fold = 0.0045 * Math.sin(a * 5 + 4 * noise(x * 6, y * 3, z * 6)) * smooth(0.95, 0.62, y)
          + crease(x, y, z, 2) * 0.008 * smooth(0.95, 0.75, y);
        // Keep daylight between the two legs of the shorts.
        const gap = 0.003 - Math.abs(x) - smooth(0.74, 0.8, y);
        return Math.max(lower(x, y, z) - loose - fold, 0.565 - y, y - 1.02, gap);
      },
    });
  } else {
    const cuts = field([
      ...[1, -1].map(e => ball([e * (S[0] + 0.007), S[1] - 0.01, 0], [0.071, 0.112, 0.15], 0.01)),
      ball([0, 1.42, 0.05], [0.066, 0.112, 0.12], 0.01),
      ball([0, 1.43, -0.09], [0.066, 0.1, 0.08], 0.01),
    ]);
    pieces.push({
      name: 'top', cuts, box: [[-0.23, 0.93, -0.22], [0.22, 1.45, 0.2]], cell: 0.005,
      d(x, y, z) {
        const fold = 0.0012 * Math.sin(y * 95 + 4 * noise(x * 8, y * 8, z * 8)) * smooth(1.12, 1.03, y) * smooth(0.97, 1.0, y)
          + crease(x, y, z, 3) * 0.0035 * smooth(1.16, 1.02, y);
        const cut = cuts(x, y, z), hem = 0.85 + 0.15 * smooth(0, 0.016, cut);
        return Math.max(torso(x, y, z) - (mix(0.0075, 0.0055, smooth(0.9, 1.04, y)) + 0.003 * smooth(1.28, 1.34, y)) * hem - fold, 0.958 - y, y - 1.44, -cut);
      },
    }, {
      name: 'leggings', box: [[-0.24, 0.1, -0.2], [0.24, 1.02, 0.2]], cell: 0.0062,
      d(x, y, z) {
        const K = J.knee[1];
        const fold = 0.0012 * Math.sin(y * 130 + 5 * noise(x * 10, y * 10, z * 10)) * (0.6 * smooth(0.09, 0.02, Math.abs(y - K)) + smooth(0.2, 0.13, y));
        return Math.max(lower(x, y, z) - 0.0045 - fold, 0.125 - y, y - 0.995);
      },
    });
  }
  return pieces;
}

// What the commentators wear: a blazer with lapels over a shirt, and trousers. He wears a tie.
function suit({ J, man, legs, hips, trunk, head }) {
  const s = man ? 1 : 0.86, S = J.shoulder, top = J.neck[1], hem = J.hip[1] - 0.07;
  const both = make => [1, -1].flatMap(e => make(e));
  // A jacket hangs straight from the chest instead of following the waist.
  const hang = [
    ball([0, J.chest[1] - 0.06, -0.008], [0.172 * s, 0.3, 0.12 * s], 0.05),
    ball([0, J.hip[1] + 0.05, -0.012], [0.17 * s, 0.24, 0.126 * s], 0.05),
    ...both(e => [
      cone([e * 0.05, top - 0.018, -0.03], [e * (S[0] - 0.012), S[1] + 0.012, S[2]], 0.038 * s, 0.03 * s, 0.04), // from the neck to a squared shoulder
      cone([e * S[0], S[1] - 0.01, S[2]], [e * J.elbow[0], J.elbow[1], J.elbow[2]], 0.049 * s, 0.041 * s, 0.03), // straight sleeves
      cone([e * J.elbow[0], J.elbow[1], J.elbow[2]], [e * J.wrist[0], J.wrist[1], J.wrist[2]], 0.041 * s, 0.031 * s, 0.03),
    ]),
  ];
  const body = field([...hips, ...trunk, ...hang]), lower = field([...legs, ...hips, trunk[0]]);
  const neck = field(head), shirt = field([...trunk, ...head]), arm = field(both(e => [cone([e * J.elbow[0], J.elbow[1], J.elbow[2]], [e * J.wrist[0], J.wrist[1], J.wrist[2]], 0.041 * s, 0.031 * s)]));
  const f = J.wrist.map((v, i) => v - J.elbow[i]), fl = Math.hypot(...f);
  const past = (x, y, z) => ((Math.abs(x) - J.wrist[0]) * f[0] + (y - J.wrist[1]) * f[1] + (z - J.wrist[2]) * f[2]) / fl; // beyond the wrist
  // The opening narrows to the button. Lapels fold back along its edge, widest at the chest.
  const low = J.chest[1] - 0.1, high = v => clamp01((v - low) / (top - low));
  const open = y => 0.07 * s * high(y) ** 0.9;
  const lapel = y => 0.062 * s * smooth(0, 0.55, high(y)); // person.js draws the seams and the notch
  const inside = (x, y, z) => Math.min(open(y) - Math.abs(x), y - low, z - 0.01);
  const pocket = [S[0] * 0.56, J.chest[1] + 0.035];
  const square = (x, y, z) => Math.min(0.019 - Math.abs(x - pocket[0]), 0.011 - Math.abs(y - pocket[1] - 0.25 * (x - pocket[0])), z - 0.01);
  const front = (x, y, z) => body(x, y, z) - 0.009;
  // Round the neck, 0 at the throat: where a shirt collar stands and folds over.
  const round = (x, z) => Math.atan2(Math.abs(x), z - J.neck[2]);
  // How far from the neck, counting the muscle beside it, which would poke through a collar.
  const nape = (x, y, z, a) => {
    const n = neck(x, Math.max(y, top + 0.014), z);
    return mix(n, Math.min(n, shirt(x, Math.max(y, top + 0.014), z)), smooth(1.2, 1.6, a));
  };
  // The body under the jacket. Behind, that includes the back of the neck.
  const cover = (x, y, z) => { const b = body(x, y, z); return mix(b, Math.min(b, shirt(x, y, z)), smooth(1.5, 1.9, round(x, z))); };
  // Where the shirt collar ends round the neck, lowest at the throat. Hers is open, in a V.
  const rimAt = a => top + 0.05 - (man ? 0.032 : 0.03) * smooth(1.5, 0.15, a);
  const throat = (x, y, z) => (man || z < 0 ? -1 : (y - top + 0.052) * 0.36 - Math.abs(x));
  const jacket = (x, y, z) => {
    const onArm = smooth(S[0] - 0.02, S[0] + 0.05, Math.abs(x));
    const loose = 0.009 + crease(x, y, z, 4) * mix(0.0016, 0.0042, onArm);
    const v = inside(x, y, z), edge = -v; // how far outside the opening
    const fold = z > 0.01 && y > low ? 0.0065 * smooth(-0.002, 0.003, edge) * smooth(0.003, -0.002, edge - lapel(y)) : 0;
    const sunk = 0.007 * smooth(-0.001, 0.005, v);
    // Beside the collar the jacket climbs over the muscle that runs up to the neck.
    const side = smooth(0.062, 0.076, Math.abs(x)), n = neck(x, y, z);
    const under = Math.min(cover(x, y, z), n + 0.05 * (1 - side));
    // The hole for the neck: open down to the button in front, but only down to the collar behind.
    const hole = Math.min(0.0125 - neck(x, Math.max(y, top + 0.014), z) - 0.08 * side, y - top - 0.004 + smooth(1.75, 1.2, round(x, z)));
    return Math.max(under - loose - fold + sunk, hem - y, past(x, y, z) + 0.032, hole, y - top - 0.034 - 0.024 * side + 0.5 * Math.max(0, z + 0.02), throat(x, y, z));
  };
  const pieces = [{
    name: 'blazer', region: 'body', box: [[-J.wrist[0] - 0.08, hem - 0.01, -0.24], [J.wrist[0] + 0.08, top + 0.07, 0.24]], cell: 0.0058,
    d: jacket,
    // The shirt front shows in the opening, painted so their edges stay sharp; so does a pocket square.
    paint: (x, y, z) => (man ? Math.max(inside(x, y, z), square(x, y, z)) : inside(x, y, z)),
    // The lapels are a touch lighter, or they vanish from further away
    shade(x, y, z) {
      if (z < 0.01 || y < low - 0.2) return 0;
      const edge = -inside(x, y, z);
      return y > low && edge > 0 && edge < lapel(y) ? 0 : 0.1;
    },
  }, {
    // The jacket's own collar: it stands round the back of the neck, folds over and runs down into the lapels.
    name: 'blazer', region: 'cloth', box: [[-0.14, top - 0.07, -0.17], [0.14, top + 0.07, 0.12]], cell: 0.0031,
    d(x, y, z) {
      const a = round(x, z), n = neck(x, Math.max(y, top + 0.014), z), back = smooth(1.7, 2.3, a);
      const fall = top + 0.037 - y;
      const stand = Math.abs(nape(x, y, z, a) - 0.0155 - 0.25 * fall) - 0.0042 + 0.1 * (1 - back);
      const fold = jacket(x, y, z) - 0.0055 * smooth(0.95, 1.5, a); // lies on the jacket, and thins out into the lapel
      // As wide as it is along the cloth from the crease: down the back, and out over the shoulders.
      const drop = top + mix(0.058, 0.037, back) - y;
      const band = Math.hypot(Math.max(0, n - 0.0155), Math.max(0, drop)) - mix(0.02, 0.048, smooth(1, 2.4, a));
      return Math.max(Math.min(stand, fold), band, -drop, 0.95 - a);
    },
  }, {
    name: 'shirt', region: 'cloth', box: [[-0.13, top - 0.09, -0.16], [0.13, top + 0.08, 0.16]], cell: 0.0024,
    d(x, y, z) {
      const a = round(x, z), n = nape(x, y, z, a);
      const rim = rimAt(a), v = throat(x, y, z);
      const tip = smooth(0.95, 0.42, a); // the two points
      const away = smooth(1.2, 1.6, a) * 0.1 - 0.1 + neck(x, Math.max(y, top + 0.014), z) - mix(0.017, 0.026, smooth(1.8, 2.3, a)); // behind, only what shows above the jacket
      // The part that folds over lies on the band, then on the shoulders and chest.
      const under = Math.min(n - 0.0085, shirt(x, y, z) - 0.0055), lift = 0.0052 + 0.05 * Math.max(0, 0.02 - (rim - y));
      const inner = (man ? 0.003 : 0.016) + (rim - y) * (man ? 0.6 : 0.42);
      const leaf = Math.max(Math.abs(under - lift) - 0.0027, y - rim, rim - 0.036 - 0.028 * tip - y, inner - Math.abs(x) - (z > 0 ? 0 : 1), away, Math.abs(x) - open(y) - 0.001); // under the jacket
      const band = Math.max(Math.abs(n - 0.005) - 0.0035, y - rim + 0.002, top - 0.05 * smooth(1.7, 1.2, a) - y, away, v);
      const chest = Math.max(shirt(x, y, z) - 0.0045, 0.004 - n, y - rim + 0.02, top - 0.07 - y, Math.abs(x) - open(y) - 0.006, 0.01 - z, v);
      return Math.min(leaf, band, chest);
    },
  }, {
    name: 'shirt', region: 'body', box: [[-J.wrist[0] - 0.08, J.wrist[1] - 0.03, -0.09], [J.wrist[0] + 0.08, J.wrist[1] + 0.09, 0.12]], cell: 0.0042, // cuffs
    d: (x, y, z) => Math.max(arm(x, y, z) - 0.003, past(x, y, z) + 0.011, -0.055 - past(x, y, z), J.wrist[0] - 0.09 - Math.abs(x)),
  }, {
    name: 'trousers', region: 'cloth', box: [[-0.28, 0.07, -0.24], [0.28, J.hip[1] + 0.12, 0.24]], cell: 0.0085,
    d(x, y, z) {
      const gap = 0.003 - Math.abs(x) - smooth(0.74, 0.8, y);
      return Math.max(lower(x, y, z) - 0.012 - 0.012 * smooth(0.7, 0.2, y) - crease(x, y, z, 5) * 0.004, 0.08 - y, y - J.hip[1] - 0.1, gap);
    },
  }];
  if (man) {
    const knot = top + 0.001;
    pieces.push({
      name: 'tie', region: 'cloth', box: [[-0.06, low - 0.04, 0], [0.06, knot + 0.04, 0.2]], cell: 0.0036,
      d(x, y, z) {
        const wide = y > knot - 0.022 ? 0.0135 + 0.18 * (y - knot + 0.022) : mix(0.0105, 0.034, clamp01((knot - 0.022 - y) / 0.3));
        const thick = y > knot - 0.022 ? 0.0085 : 0.0035;
        const cloth = Math.min(front(x, y, z) + 0.004, shirt(x, y, z) - 0.006, neck(x, Math.max(y, top + 0.014), z) - 0.0095);
        return Math.max(cloth - thick * (1 - 0.5 * (x / wide) ** 2), Math.abs(x) - wide, low + 0.012 - y, y - knot - 0.014, 0.01 - z);
      },
    });
  }
  return pieces;
}

function shoe(J, man) {
  const s = man ? 1 : 0.88;
  const [ax, , az] = J.ankle, c = Math.cos(SPLAY), n = Math.sin(SPLAY);
  const solid = field([
    cone([0, 0.036, -0.045], [0, 0.034, 0.03], 0.036, 0.036, 0.03),
    cone([0.002, 0.034, 0.03], [0.004, 0.03, 0.13], 0.038, 0.034, 0.03),
    ball([-0.006, 0.03, 0.135], [0.036, 0.03, 0.055], 0.03),
    cone([0, 0.055, -0.03], [0, 0.112, -0.012], 0.036, 0.037, 0.03),
    cone([0, 0.082, 0.02], [0, 0.05, 0.1], 0.026, 0.022, 0.03),
    ball([0, 0.012, 0.04], [0.047, 0.02, 0.15], 0.012),
  ]);
  // Into the shoe's own frame: mirrored for the right foot, toes turned out.
  const local = (x, y, z) => {
    const px = Math.abs(x) - ax, pz = z - az;
    return [(c * px - n * pz) / s, y / s, (n * px + c * pz) / s];
  };
  return {
    local,
    d(x, y, z) {
      const [u, v, w] = local(x, y, z);
      const tread = 0.0025 * smooth(0.004, 0, Math.abs(v - 0.026));
      return Math.max(solid(u, v, w) + tread, -v, v - 0.108 - 0.01 * Math.cos(w * 40)) * s;
    },
  };
}

// ---------- Mesh ----------

// Naive surface nets over a box: one vertex in every cell the surface passes through.
function mesh(d, box, cell) {
  const [lo, hi] = box;
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 1);
  const [nx, ny, nz] = n;
  const grid = new Float32Array(nx * ny * nz).fill(1);
  const B = 6; // work in blocks, and skip those the surface cannot reach
  for (let bz = 0; bz < nz; bz += B) for (let by = 0; by < ny; by += B) for (let bx = 0; bx < nx; bx += B) {
    const ex = Math.min(bx + B, nx), ey = Math.min(by + B, ny), ez = Math.min(bz + B, nz);
    const c = [lo[0] + (bx + ex - 1) / 2 * cell, lo[1] + (by + ey - 1) / 2 * cell, lo[2] + (bz + ez - 1) / 2 * cell];
    const half = B * cell * 0.87;
    const mid = d(...c);
    if (Math.abs(mid) > half * 1.6 + 0.012) {
      if (mid < 0) for (let k = bz; k < ez; k++) for (let j = by; j < ey; j++) for (let i = bx; i < ex; i++) grid[i + nx * (j + ny * k)] = -1;
      continue;
    }
    for (let k = bz; k < ez; k++) for (let j = by; j < ey; j++) for (let i = bx; i < ex; i++) {
      grid[i + nx * (j + ny * k)] = d(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
    }
  }
  const at = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [], index = [];
  const corner = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + nx * (j + ny * k);
    let inside = 0;
    for (let q = 0; q < 8; q++) if (grid[o + corner[q]] < 0) inside++;
    if (inside === 0 || inside === 8) continue;
    let x = 0, y = 0, z = 0, count = 0;
    for (const [a, b] of edges) {
      const u = grid[o + corner[a]], v = grid[o + corner[b]];
      if (u < 0 === v < 0) continue;
      const t = u / (u - v);
      x += mix(a & 1, b & 1, t); y += mix(a >> 1 & 1, b >> 1 & 1, t); z += mix(a >> 2, b >> 2, t);
      count++;
    }
    at[o] = pos.length / 3;
    pos.push(lo[0] + (i + x / count) * cell, lo[1] + (j + y / count) * cell, lo[2] + (k + z / count) * cell);
  }
  const quad = (a, b, c, e, turn) => {
    if (a < 0 || b < 0 || c < 0 || e < 0) return;
    if (turn) index.push(a, c, b, b, c, e); else index.push(a, b, c, b, e, c);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = i + nx * (j + ny * k), v = grid[o] < 0;
    if (v !== grid[o + 1] < 0) quad(at[o - nx - nx * ny], at[o - nx * ny], at[o - nx], at[o], !v);
    if (v !== grid[o + nx] < 0) quad(at[o - 1 - nx * ny], at[o - nx * ny], at[o - 1], at[o], v);
    if (v !== grid[o + nx * ny] < 0) quad(at[o - 1 - nx], at[o - nx], at[o - 1], at[o], !v);
  }
  return { pos, index };
}

function normals(d, pos, e) {
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const a = d(x + e, y - e, z - e), b = d(x - e, y - e, z + e), c = d(x - e, y + e, z - e), f = d(x + e, y + e, z + e);
    const gx = a - b - c + f, gy = -a - b + c + f, gz = -a + b - c + f;
    const l = Math.hypot(gx, gy, gz) || 1;
    out[i] = gx / l; out[i + 1] = gy / l; out[i + 2] = gz / l;
  }
  return out;
}

// ---------- Rig ----------

// The "bend" bones turn halfway, so knees, hips and elbows keep their volume.
export const BONES = [
  'pelvis', 'spine', 'chest', 'neck', 'head',
  ...['L', 'R'].flatMap(s => ['hipBend', 'thigh', 'kneeBend', 'shin', 'ankleBend', 'foot',
    'shoulderBend', 'upperArm', 'elbowBend', 'forearm', 'hand'].map(b => b + s)),
];
const BONE = Object.fromEntries(BONES.map((b, i) => [b, i]));

function weigh(J, x, y, z, region) {
  const w = new Map();
  const add = (bone, v) => { if (v > 0.001) w.set(BONE[bone], (w.get(BONE[bone]) ?? 0) + v); };
  // Pass a share s along a joint: 0 is all "from", 1 is all "to", with the bend bone between.
  const joint = (s, share, from, bend, to) => {
    from(Math.max(0, 1 - 2 * s) * share);
    add(bend, (1 - Math.abs(2 * s - 1)) * share);
    to(Math.max(0, 2 * s - 1) * share);
  };
  const S = x >= 0 ? 'L' : 'R', ax = Math.abs(x);

  const torso = share => {
    const t1 = smooth(J.pelvis[1] + 0.03, J.spine[1] + 0.05, y), t2 = smooth(J.spine[1] + 0.05, J.chest[1] + 0.06, y);
    const t3 = smooth(J.neck[1] - 0.03, J.neck[1] + 0.045, y), t4 = smooth(J.head[1] - 0.045, J.head[1] + 0.02,
      y + (z > 0 ? 0.9 : -0.35) * z); // slopes under the jaw, so the chin turns with the head and not the neck
    add('pelvis', share * (1 - t1)); add('spine', share * t1 * (1 - t2));
    add('chest', share * t2 * (1 - t3)); add('neck', share * t3 * (1 - t4)); add('head', share * t3 * t4);
  };

  if (region === 'head') { torso(1); return w; }
  // How far along the arm, and whether this point belongs to the arm at all.
  const dir = (a, b) => { const v = b.map((c, i) => c - a[i]), l = Math.hypot(...v); return [v.map(c => c / l), l]; };
  const [u, ul] = dir(J.shoulder, J.elbow), [f, fl] = dir(J.elbow, J.wrist);
  const p = [ax, y, z];
  const tu = p.reduce((s, c, i) => s + (c - J.shoulder[i]) * u[i], 0);
  const tf = p.reduce((s, c, i) => s + (c - J.elbow[i]) * f[i], 0);
  const lineX = y > J.elbow[1] ? mix(J.shoulder[0], J.elbow[0], (J.shoulder[1] - y) / (J.shoulder[1] - J.elbow[1])) : mix(J.elbow[0], J.wrist[0], (J.elbow[1] - y) / (J.elbow[1] - J.wrist[1]));
  const inner = lineX - J.shoulder[0] * 0.31; // the inside of the arm
  const isArm = region === 'arm' || (y > J.wrist[1] - 0.22 && ax > inner - 0.03 && ax > J.shoulder[0] - 0.09 && region !== 'cloth');
  if (isArm) {
    const s1 = region === 'arm' ? 1 : smooth(-0.045, 0.06, tu + (ax - J.shoulder[0]) * 0.75) * smooth(inner - 0.03, inner - 0.004, ax);
    joint(s1, 1, torso, 'shoulderBend' + S, share => {
      joint(smooth(ul - 0.05, ul + 0.05, tu), share, v => add('upperArm' + S, v), 'elbowBend' + S, v => {
        const s3 = smooth(fl - 0.03, fl + 0.02, tf);
        add('forearm' + S, v * (1 - s3)); add('hand' + S, v * s3);
      });
    });
    return w;
  }
  // Legs hang straight down, so height says where along the leg we are. The hip crease
  // slopes up and out at the front, and sits lower at the back, under the buttocks.
  const crease = J.hip[1] + 0.03 + ax * 0.25 - smooth(0.02, -0.08, z) * 0.05;
  const s0 = smooth(crease + 0.055, crease - 0.085, y);
  if (s0 <= 0) { torso(1); return w; }
  const leg = (side, share) => joint(s0, share, torso, 'hipBend' + side, v1 => {
    joint(smooth(J.knee[1] + 0.06, J.knee[1] - 0.06, y + (z - J.knee[2]) * 0.15), v1, v => add('thigh' + side, v), 'kneeBend' + side, v2 => {
      joint(smooth(J.ankle[1] + 0.045, J.ankle[1] - 0.005, y - z * 0.2), v2, v => add('shin' + side, v), 'ankleBend' + side, v => add('foot' + side, v));
    });
  });
  const left = smooth(-0.012, 0.012, x); // blend across the crotch
  if (left > 0) leg('L', left);
  if (left < 1) leg('R', 1 - left);
  return w;
}

export function rig(J, pos, region) {
  const count = pos.length / 3;
  const skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const best = [...weigh(J, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], region)].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = best.reduce((s, [, v]) => s + v, 0) || 1;
    best.forEach(([bone, v], j) => { skinIndex[i * 4 + j] = bone; skinWeight[i * 4 + j] = v / total; });
  }
  return { skinIndex, skinWeight };
}

// ---------- Colour (linear light) ----------

const hex = h => [h >> 16 & 255, h >> 8 & 255, h & 255].map(v => ((v / 255 + 0.055) / 1.055) ** 2.4);
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const near = (p, c, r) => smooth(1, 0.35, Math.hypot(...p.map((v, i) => (v - c[i]) / r[i])));

export const SKIN = { man: 0xab7c5e, woman: 0xbd8e6e };

function skinTone(J, man) {
  const base = hex(SKIN[man ? 'man' : 'woman']), red = hex(man ? 0x96563f : 0xb06a50), dark = hex(man ? 0x7f553d : 0x99694b);
  return (x, y, z) => {
    const p = [Math.abs(x), y, z];
    let c = blend(base, dark, smooth(J.neck[1] + 0.02, J.neck[1] - 0.07, y) * clamp01(0.14 + 0.2 * noise(x * 9, y * 9, z * 9) + 0.1 * noise(x * 70, y * 70, z * 70)));
    for (const [j, r] of [[J.knee, 0.055], [J.elbow, 0.045]]) c = blend(c, red, 0.3 * near(p, j, [r, r, r * 1.6]));
    return blend(c, red, 0.28 * smooth(J.wrist[1] - 0.07, J.wrist[1] - 0.17, y) * (p[0] > 0.2 ? 1 : 0));
  };
}

function paint(pos, tone) {
  const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) out.set(tone(pos[i], pos[i + 1], pos[i + 2]), i);
  return out;
}

// ---------- Put it together ----------

// How far inside the trim a point of cloth is, in metres; negative outside it. The shader
// (simulator.js) draws the edge, which is far cleaner than colouring whole vertices.
function trimmed(w) {
  const line = (x, z, half, y, low, high) => Math.min(half - Math.abs(z + 0.006), y - low, high - y, Math.abs(x) - 0.07);
  return (x, y, z) => {
    const edge = w.cuts ? 0.008 - w.cuts(x, y, z) : -1;
    if (w.name === 'vest') return Math.max(edge, line(x, z, 0.008, y, 0, 1.34));
    if (w.name === 'shorts') return line(x, z, 0.007, y, 0, 2);
    if (w.name === 'leggings') return line(x, z, 0.004, y, 0.16, 0.86);
    return edge;
  };
}

const LOOK = {
  vest: 0x2b2fa8, shorts: 0x1a1b2c, top: 0xe06a2c, leggings: 0x1d1f33,
  blazer: { man: 0x20244f, woman: 0xa94a20 }, shirt: 0xf3f2ee, trousers: 0x1b1d2b, tie: 0xb5521d,
};

// The bare body as a distance field, for fitting the head onto it.
export function bodyField(who) {
  const { legs, hips, trunk, arms, head } = anatomy(who);
  return field([...legs, ...hips, ...trunk, ...arms, ...head]);
}

export function sculpt(who, outfit = 'kit') {
  const body = anatomy(who);
  const { J, man, legs, hips, trunk, arms, head } = body;
  const all = [...legs, ...hips, ...trunk, ...arms, ...head];
  const skin = field(all);
  const wear = outfit === 'suit' ? suit(body) : clothes(body);
  const fist = field(anatomy(who, true).arms);
  const parts = [];
  const add = (name, d, box, cell, region, tone, hide, trim) => {
    const { pos, index } = mesh(d, box, cell);
    let keep = index;
    if (hide) { // drop skin that clothes cover, so it cannot poke through
      const gone = new Uint8Array(pos.length / 3);
      for (let i = 0; i < gone.length; i++) gone[i] = hide(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) ? 1 : 0;
      keep = [];
      for (let i = 0; i < index.length; i += 3) {
        if (!(gone[index[i]] && gone[index[i + 1]] && gone[index[i + 2]])) keep.push(index[i], index[i + 1], index[i + 2]);
      }
    }
    parts.push({
      name, position: new Float32Array(pos), normal: normals(d, pos, cell * 0.45),
      trim: Float32Array.from({ length: pos.length / 3 }, (_, i) => (trim ? trim(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) : -1)),
      color: paint(pos, tone), index: new Uint32Array(keep), ...rig(J, pos, region),
    });
  };

  const tone = skinTone(J, man);
  const covered = (x, y, z) => y < J.ankle[1] - 0.02 || (outfit === 'suit' && (y < J.neck[1] - 0.05 || Math.abs(x) > 0.1)) || wear.some(w => w.d(x, y, z) < -0.0035);
  const { height, P } = headShape(who), cutY = height(P.seam), handY = J.wrist[1] + 0.02;
  const reach = J.wrist[0] + 0.07;
  add('skin', skin, [[-reach, 0.05, -0.2], [reach, cutY + 0.004, 0.2]], 0.0053, 'body', tone, (x, y, z) =>
    covered(x, y, z) || (Math.abs(x) > J.hip[0] + 0.2 && y < handY));
  for (const e of [1, -1]) {
    const c = e * J.wrist[0];
    const box = [[c - (e > 0 ? 0.09 : 0.2), J.wrist[1] - 0.235, -0.09], [c + (e > 0 ? 0.2 : 0.09), handY + 0.004, 0.13]];
    // Both an open hand and a closed one; the page shows whichever the exercise needs.
    add('hand', skin, box, 0.0029, 'arm', tone, x => Math.abs(x) < J.wrist[0] - 0.085);
    add('fist', fist, box, 0.0029, 'arm', tone, x => Math.abs(x) < J.wrist[0] - 0.085);
  }
  for (const w of wear) {
    const c = hex(LOOK[w.name][who] ?? LOOK[w.name]);
    add(w.name, w.d, w.box, w.cell, w.region ?? 'cloth', (x, y, z) => blend(c, [0, 0, 0], 0.1 + 0.1 * noise(x * 30, y * 30, z * 30) + (w.shade?.(x, y, z) ?? 0)), null, w.paint ?? trimmed(w));
  }
  const { d: shoeField, local } = shoe(J, man);
  const upper = hex(outfit === 'suit' ? 0x23202a : 0xeceef0), accent = hex(outfit === 'suit' ? 0x2d2933 : 0xc3c8cf), sole = hex(outfit === 'suit' ? 0x3a2f2a : 0xfafafa);
  const edge = J.ankle[0];
  for (const e of [1, -1]) {
    add('shoe', shoeField, [[e * edge - 0.12, -0.012, -0.13], [e * edge + 0.12, 0.13, 0.22]], 0.0042, 'body', (x, y, z) => {
      const [u, v, w] = local(x, y, z);
      if (v < 0.026) return sole;
      if (v > 0.1) return accent;
      const stripe = Math.abs(Math.abs(u) - 0.034) < 0.016 && Math.abs(w - 0.03 + (v - 0.05) * 0.8) < 0.012;
      const laces = Math.abs(u) < 0.017 && w > 0.005 && w < 0.085 && Math.sin(w * 520) > 0.1;
      return stripe ? accent : laces ? hex(0x30343c) : upper;
    });
  }
  return { who, parts };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data }) => {
    const result = sculpt(data.who, data.outfit);
    self.postMessage(result, result.parts.flatMap(p => Object.values(p).filter(v => v.buffer).map(v => v.buffer)));
  };
}
