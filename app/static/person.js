// The people: two athletes and two commentators, made of the body from body.js, the head
// from head.js, real strands of hair, and whatever they hold.
import * as T from 'three';
import { BONES } from './body.js';
import { body } from './baked.js';
import { buildHead, headMaterial, headShape, loadHead } from './head.js';
import { BAR, MOVES, between, kneeOf, matrices, poseOf } from './moves.js';

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.max(0, Math.min(1, x));
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const limit = (x, most) => Math.max(-most, Math.min(most, x));
const v3 = a => new T.Vector3(...a);

// A repeatable random generator, so a person's hair never changes.
export const random = seed => () => {
  seed = seed + 0x6d2b79f5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

// ---------- Hair and eyes ----------

// Thin ribbons. Each strand is a list of points with a surface normal to light it by.
function ribbons(strands, material) {
  const position = [], normal = [], color = [], index = [];
  const side = new T.Vector3(), tangent = new T.Vector3();
  for (const { points, normals, width, tint } of strands) {
    const start = position.length / 3;
    points.forEach((p, i) => {
      tangent.subVectors(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]);
      side.crossVectors(tangent, normals[i]).normalize().multiplyScalar(width * (1 - 0.75 * (i / (points.length - 1)) ** 2) / 2);
      for (const e of [-1, 1]) {
        position.push(p.x + e * side.x, p.y + e * side.y, p.z + e * side.z);
        normal.push(normals[i].x + e * 0.35 * side.x / width, normals[i].y + e * 0.35 * side.y / width, normals[i].z + e * 0.35 * side.z / width);
        color.push(tint.r, tint.g, tint.b);
      }
      if (i) { const o = start + i * 2; index.push(o - 2, o - 1, o, o - 1, o + 1, o); }
    });
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  const mesh = new T.Mesh(g, material);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

// Real strands over the hair in the picture, so the outline is not a smooth shell.
function growHair(who, thick = 1) {
  // thick < 1 grows fewer, wider strands, for people seen from further away
  const wide = 1 / thick ** 0.8;
  const man = who === 'man', rnd = random(7), shape = headShape(who), { P, height, depth } = shape;
  const near = (a, b) => mix(a, b, rnd());
  const tint = () => new T.Color(man ? 0x17100d : 0x1a110d).lerp(new T.Color(man ? 0x4a3328 : 0x4d3428), rnd() ** 2.2 * 0.75);
  const material = new T.MeshPhysicalMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.55, specularIntensity: 0.45 });
  const centre = new T.Vector3(0, height(400), depth(1335));
  const outward = p => p.clone().sub(centre).normalize();
  const strands = [];
  const group = new T.Group();
  let tail;
  if (man) {
    // Locks of thick wavy hair: each lock is a bundle of strands on one curving path.
    for (let lock = 0; lock < 620 * thick; lock++) {
      const angle = near(-Math.PI, Math.PI), ahead = Math.abs(angle) / Math.PI;
      const lowest = mix(296, 460, smoothstep(0.2, 0.75, ahead));
      const py = mix(P.top + 2, lowest, rnd() ** 0.8);
      const root = new T.Vector3(...shape.skull(angle, py));
      const o = outward(root);
      const flow = new T.Vector3(near(0.1, 0.9), near(-0.35, 0.25), near(-0.5, 0.75)); // swept across and forward
      flow.addScaledVector(o, -flow.dot(o)).normalize();
      const across = o.clone().cross(flow);
      const edge = smoothstep(0.7, 1, (py - P.top) / (lowest - P.top));
      const length = near(0.024, 0.042) * (1 - 0.55 * edge), lift = near(0.003, 0.0085) * (1 - 0.6 * edge), wave = near(-1, 1) * 0.006, phase = near(0, 3);
      const color = tint();
      for (let n = 0; n < 20; n++) {
        const start = root.clone().addScaledVector(across, near(-0.005, 0.005)).addScaledVector(flow, near(-0.004, 0.004));
        const spread = near(0.3, 1), long = length * near(0.75, 1.1), high = lift * near(0.5, 1.15);
        const points = [], normals = [];
        for (let k = 0; k < 7; k++) {
          const t = k / 6;
          const p = start.clone().addScaledVector(flow, long * t).addScaledVector(across, wave * Math.sin(phase + t * 3.4) * spread);
          if (p.y < height(P.top + 6)) shape.settle(p); else p.y = Math.min(p.y, height(P.top));
          p.addScaledVector(o, high * Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.86)));
          points.push(p);
          normals.push(o.clone().addScaledVector(flow, 0.35 * Math.cos(Math.PI * t)).normalize());
        }
        strands.push({ points, normals, width: 0.00095 * wide, tint: color.clone().multiplyScalar(near(0.75, 1.3)) });
      }
    }
  } else {
    const tie = new T.Vector3(0, height(210), depth(1392));
    for (let n = 0; n < 5200 * thick; n++) {
      const angle = near(-Math.PI, Math.PI), ahead = Math.abs(angle) / Math.PI;
      const lowest = ahead < 0.36 ? mix(262, 322, ahead / 0.36) : mix(400, 590, smoothstep(0.42, 0.85, ahead));
      const root = new T.Vector3(...shape.skull(angle, mix(P.top + 4, lowest, rnd())));
      const points = [], normals = [], lifted = near(0.0002, 0.0019) * (rnd() < 0.03 ? 2.4 : 1);
      for (let k = 0; k < 9; k++) {
        const t = k / 8, p = root.clone().lerp(tie, t);
        if (k < 8) shape.settle(p, lifted * Math.min(1, t * 4)); 
        points.push(p);
        normals.push(outward(p));
      }
      strands.push({ points, normals, width: 0.0009 * wide, tint: tint() });
    }
    tail = new T.Group();
    tail.position.copy(tie);
    const locks = [];
    // Up and over the tie, then straight down behind the neck.
    const path = new T.CatmullRomCurve3([[0, 0, 0.006], [0, 0.012, -0.014], [0, 0.006, -0.036], [0, -0.035, -0.052], [0, -0.1, -0.055], [0, -0.17, -0.052], [0, -0.235, -0.046], [0, -0.285, -0.036]].map(v3));
    for (let n = 0; n < 3600 * thick; n++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()), ends = near(0.8, 1), bend = near(-1, 1) * 0.004, turn = near(0, 6);
      const o = new T.Vector3(Math.cos(a), 0, Math.sin(a)), points = [], normals = [];
      for (let k = 0; k < 13; k++) {
        const t = k / 12 * ends, thick = mix(0.008, 0.0235, smoothstep(0, 0.3, t)) * (1 - 0.62 * smoothstep(0.55, 1, t));
        points.push(path.getPoint(t).addScaledVector(o, thick * r).add(new T.Vector3(bend * Math.sin(turn + t * 7), 0, 0)));
        normals.push(o.clone().add(new T.Vector3(0, 0.3, -0.25)).normalize());
      }
      locks.push({ points, normals, width: 0.00125 * wide, tint: tint() });
    }
    tail.add(ribbons(locks, material));
    const band = new T.Mesh(new T.TorusGeometry(0.0095, 0.0042, 10, 28), new T.MeshStandardMaterial({ color: 0x15151a, roughness: 0.8 }));
    band.position.set(0, 0.008, -0.006);
    band.rotation.x = -0.5;
    tail.add(band);
    group.add(tail);
  }
  group.add(ribbons(strands, material));
  return { group, tail };
}

// ---------- Bodies ----------

const skin = { roughness: 0.56, specularIntensity: 0.8, sheen: 0.2, sheenRoughness: 0.5, sheenColor: 0xa05a40 };
const LOOKS = {
  skin, hand: skin, fist: skin,
  shoe: { roughness: 0.6 },
  vest: { roughness: 0.82, sheen: 0.5, sheenRoughness: 0.6, sheenColor: 0x7a86f0, trim: 0xf08a3c },
  shorts: { roughness: 0.88, sheen: 0.4, sheenRoughness: 0.6, sheenColor: 0x666c9a, trim: 0xf08a3c },
  top: { roughness: 0.74, sheen: 0.5, sheenRoughness: 0.5, sheenColor: 0xffb27a, trim: 0x2b2fa8 },
  leggings: { roughness: 0.66, sheen: 0.4, sheenRoughness: 0.5, sheenColor: 0x7078b0, trim: 0xe06a2c },
  blazer: { roughness: 0.86, sheen: 0.18, sheenRoughness: 0.6, sheenColor: 0xb8b4c8, trim: 0xefede8 },
  shirt: { roughness: 0.8 }, tie: { roughness: 0.45, sheen: 0.3, sheenColor: 0xffc79a }, trousers: { roughness: 0.9 },
};

const cache = {};
const once = (key, make) => (cache[key] ??= make().catch(error => { delete cache[key]; throw error; }));

function clothMaterial(name) {
  const { trim, sheenColor, ...finish } = LOOKS[name];
  const material = new T.MeshPhysicalMaterial({
    ...finish, sheenColor: new T.Color(sheenColor ?? 0), vertexColors: true, side: LOOKS[name] === skin ? T.FrontSide : T.DoubleSide,
  });
  if (trim) { // piping and edging, drawn per pixel so the edge stays clean
    material.onBeforeCompile = shader => {
      shader.uniforms.piping = { value: new T.Color(trim) };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float trim; varying float vTrim;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvTrim = trim;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 piping; varying float vTrim;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float soft = max(fwidth(vTrim), 0.0004);
          diffuseColor.rgb = mix(diffuseColor.rgb, piping, smoothstep(-soft, soft, vTrim));`);
    };
    material.customProgramCacheKey = () => 'piped';
  }
  return material;
}

// Shapes and materials are made once for each look, then shared by every copy of the person.
const bodyParts = (who, outfit) => once(`body ${who} ${outfit}`, async () => (await body(who, outfit)).map(part => {
  const g = new T.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['trim', 1], ['skinIndex', 4], ['skinWeight', 4]]) {
    g.setAttribute(name, new T.BufferAttribute(part[name], size, name !== 'skinIndex' && !(part[name] instanceof Float32Array)));
  }
  g.setIndex(new T.BufferAttribute(part.index, 1));
  return { name: part.name, geometry: g, material: clothMaterial(part.name) };
}));
const headParts = (who, detail) => once(`head ${who} ${detail}`, async () => {
  const [face, photo] = await loadHead(who, T);
  const material = headMaterial(photo, who, T);
  return buildHead(who, face, T, detail).map(geometry => ({ name: 'head', geometry, material }));
});
const hairOf = (who, thick) => once(`hair ${who} ${thick}`, async () => growHair(who, thick));

function headset(who) {
  const shape = headShape(who), { P, width, height, depth, s } = shape;
  const dark = new T.MeshStandardMaterial({ color: 0x17181f, roughness: 0.45, metalness: 0.2 });
  const metal = new T.MeshStandardMaterial({ color: 0x9a9dad, roughness: 0.3, metalness: 0.9 });
  const group = new T.Group(), [cx, cy] = P.earAt;
  const wide = width(cy) * s + 0.017, y = height(cy), z = depth(cx) + 0.002, top = height(P.top) + 0.013;
  const path = new T.CatmullRomCurve3(Array.from({ length: 17 }, (_, i) => {
    const a = Math.PI * i / 16;
    return new T.Vector3(Math.cos(a) * (wide + 0.004), y + Math.sin(a) ** 0.8 * (top - y), z + 0.006 * Math.sin(a));
  }));
  const band = new T.Mesh(new T.TubeGeometry(path, 60, 0.0058, 10), dark);
  band.scale.z = 1; group.add(band);
  for (const e of [1, -1]) {
    const cup = new T.Mesh(new T.CylinderGeometry(0.036, 0.04, 0.024, 36), dark);
    cup.rotation.z = Math.PI / 2; cup.position.set(e * (wide + 0.004), y, z);
    const pad = new T.Mesh(new T.TorusGeometry(0.031, 0.0105, 14, 36), new T.MeshStandardMaterial({ color: 0x0f1015, roughness: 0.95 }));
    pad.rotation.y = Math.PI / 2; pad.position.set(e * (wide - 0.007), y, z);
    const ring = new T.Mesh(new T.TorusGeometry(0.027, 0.0017, 8, 36), metal);
    ring.rotation.y = Math.PI / 2; ring.position.set(e * (wide + 0.0165), y, z);
    group.add(cup, pad, ring);
  }
  const mouth = new T.Vector3(0.026, height(P.eyes + 128), depth(1062) + 0.024);
  const boom = new T.CatmullRomCurve3([new T.Vector3(wide + 0.008, y - 0.02, z + 0.02), new T.Vector3(wide + 0.004, mix(y, mouth.y, 0.65), mix(z, mouth.z, 0.45)), new T.Vector3(0.056, mouth.y + 0.002, mouth.z - 0.012), mouth]);
  group.add(new T.Mesh(new T.TubeGeometry(boom, 30, 0.0022, 8), metal));
  const mic = new T.Mesh(new T.SphereGeometry(0.0105, 18, 14), dark);
  mic.scale.x = 1.35; mic.position.copy(mouth); group.add(mic);
  group.traverse(o => { o.castShadow = o.isMesh; });
  return group;
}

export async function makePerson(who, { outfit = 'kit', hair: thick = 1, detail = 1 } = {}) {
  const [parts, heads, grown] = await Promise.all([bodyParts(who, outfit), headParts(who, detail), hairOf(who, thick)]);
  const bones = BONES.map(() => {
    const bone = new T.Bone();
    bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false;
    return bone;
  });
  const skeleton = new T.Skeleton(bones, bones.map(() => new T.Matrix4()));
  const group = new T.Group(), open = [], closed = [];
  for (const { name, geometry, material } of [...parts, ...heads]) {
    const mesh = new T.SkinnedMesh(geometry, material);
    mesh.bindMode = T.DetachedBindMode; // so the whole person can be moved about by the group
    mesh.bind(skeleton, new T.Matrix4());
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    if (name === 'hand') open.push(mesh);
    if (name === 'fist') closed.push(mesh);
    group.add(mesh);
  }
  const hair = grown.group.clone(), tail = grown.tail && hair.children[grown.group.children.indexOf(grown.tail)];
  hair.matrixAutoUpdate = false;
  if (outfit === 'suit') hair.add(headset(who));
  group.add(hair);
  const at = BONES.map(() => new T.Matrix4()), headBone = BONES.indexOf('head');
  let swing = 0, speed = 0, lastY = null;
  return {
    who, group,
    set(pose, dt = 0) {
      matrices(pose, at);
      at.forEach((m, i) => bones[i].matrixWorld.copy(m));
      for (const mesh of open) mesh.visible = !pose.grip;
      for (const mesh of closed) mesh.visible = Boolean(pose.grip);
      hair.matrix.copy(at[headBone]);
      hair.matrixWorldNeedsUpdate = true;
      if (tail && dt > 0) { // the ponytail lags behind the head, and hangs down whichever way she leans
        const e = at[headBone].elements, y = e[13], pull = lastY === null ? 0 : limit((y - lastY) / dt, 3);
        lastY = y;
        const step = Math.min(dt, 0.04);
        speed += (-60 * swing - 6 * speed + 16 * pull) * step;
        swing += speed * step;
        const pitch = Math.atan2(e[6], e[5]);
        tail.rotation.x = -limit(swing, 0.55) - limit(pitch, 1.9) * 0.85;
      }
    },
  };
}

// ---------- What they hold ----------

const steel = () => new T.MeshStandardMaterial({ color: 0x3a3d52, roughness: 0.32, metalness: 0.85 });

function makeBar(who) {
  const group = new T.Group(), high = BAR[who], wide = 1.5, metal = steel();
  const bar = new T.Mesh(new T.CylinderGeometry(0.0155, 0.0155, wide, 24), new T.MeshStandardMaterial({ color: 0xb9bccb, roughness: 0.25, metalness: 0.95 }));
  bar.rotation.z = Math.PI / 2; bar.position.set(0, high, 0.0);
  group.add(bar);
  for (const e of [1, -1]) {
    const post = new T.Mesh(new T.BoxGeometry(0.06, high + 0.12, 0.06), metal);
    post.position.set(e * wide / 2, (high + 0.12) / 2, 0);
    const base = new T.Mesh(new T.BoxGeometry(0.1, 0.05, 1.1), metal);
    base.position.set(e * wide / 2, 0.025, 0);
    const cap = new T.Mesh(new T.BoxGeometry(0.064, 0.03, 0.064), new T.MeshStandardMaterial({ color: 0xe2712a, roughness: 0.5 }));
    cap.position.set(e * wide / 2, high + 0.13, 0);
    group.add(post, base, cap);
  }
  group.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return group;
}

function makeRope() {
  const LONG = 72, ROUND = 7, thick = 0.0052;
  const g = new T.BufferGeometry(), index = [];
  g.setAttribute('position', new T.BufferAttribute(new Float32Array((LONG + 1) * ROUND * 3), 3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('normal', new T.BufferAttribute(new Float32Array((LONG + 1) * ROUND * 3), 3).setUsage(T.DynamicDrawUsage));
  for (let i = 0; i < LONG; i++) for (let j = 0; j < ROUND; j++) {
    const a = i * ROUND + j, b = i * ROUND + (j + 1) % ROUND;
    index.push(a, a + ROUND, b, b, a + ROUND, b + ROUND);
  }
  g.setIndex(index);
  const rope = new T.Mesh(g, new T.MeshStandardMaterial({ color: 0xe2712a, roughness: 0.5 }));
  rope.castShadow = true; rope.frustumCulled = false;
  const group = new T.Group();
  group.add(rope);
  const handles = [0, 1].map(() => {
    const h = new T.Mesh(new T.CylinderGeometry(0.0135, 0.0115, 0.15, 18), new T.MeshStandardMaterial({ color: 0x17181f, roughness: 0.55 }));
    h.castShadow = true; group.add(h);
    return h;
  });
  const p = new T.Vector3(), q = new T.Vector3(), dir = new T.Vector3(), n = new T.Vector3(), b = new T.Vector3(), grip = new T.Vector3();
  const UP = new T.Vector3(0, 1, 0);
  return {
    group,
    set(pose, t) {
      const ends = ['L', 'R'].map((s, k) => {
        const { at, turn } = pose.bones['hand' + s], e = k ? -1 : 1;
        // Through the fist, coming out on the little finger's side and pointing outward
        grip.set(e * 0.02, -0.058, 0.004).applyQuaternion(turn).add(at);
        dir.set(e, -0.05, 0.08).normalize();
        handles[k].position.copy(grip).addScaledVector(dir, 0.035);
        handles[k].quaternion.setFromUnitVectors(UP, dir);
        return grip.clone().addScaledVector(dir, 0.11);
      });
      const radius = (ends[0].y + ends[1].y) / 2 - 0.018;
      const at = (i, out) => {
        const u = i / LONG, a = 2 * Math.PI * t - 0.22 * Math.sin(Math.PI * u), r = radius * (1 - Math.abs(2 * u - 1) ** 2.5);
        out.lerpVectors(ends[0], ends[1], u);
        out.x *= 1 + 0.16 * Math.sin(Math.PI * u);
        out.y -= Math.cos(a) * r; out.z -= Math.sin(a) * r;
        return out;
      };
      const P = g.attributes.position.array, N = g.attributes.normal.array;
      for (let i = 0; i <= LONG; i++) {
        at(i, p); at(Math.min(i + 1, LONG), q); at(Math.max(i - 1, 0), dir);
        dir.subVectors(q, dir).normalize();
        n.set(0.3, 0.2, 1).cross(dir).normalize(); b.crossVectors(dir, n);
        for (let j = 0; j < ROUND; j++) {
          const a = j / ROUND * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), o = (i * ROUND + j) * 3;
          for (const [k, x] of ['x', 'y', 'z'].entries()) { const v = c * n[x] + s * b[x]; N[o + k] = v; P[o + k] = p[x] + v * thick; }
        }
      }
      g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
    },
  };
}

// ---------- An athlete who exercises ----------

const CHANGE = 0.55; // seconds to move from one exercise to the next

export async function makeAthlete(who, options) {
  const person = await makePerson(who, options);
  const bar = makeBar(who), rope = makeRope(), group = new T.Group();
  group.add(person.group, bar, rope.group);
  bar.visible = rope.group.visible = false;
  let move = 'stand', t = 0, rest = 0, rep = 0, clock = Math.random() * 10, from = null, change = 1, now = poseOf(who, 'stand', { t: 0, clock });
  const athlete = {
    who, group, speed: 1, depth: 1, running: true, done: 0, knee: 174,
    get move() { return move; },
    get t() { return t; },
    get pose() { return now; },
    play(next, at = 0) {
      if (next === move) return;
      from = now; change = 0;
      move = next; t = at; rest = 0; rep = 0; athlete.done = 0;
    },
    // Hold one moment of a movement.
    still(which, moment, count = 0) {
      move = which; t = moment; rep = count; change = 1;
      show(poseOf(who, move, { t, clock: 0, depth: athlete.depth, rep }), 0);
    },
    // One frame. depth may be 'mixed', to alternate shallow and full.
    update(dt) {
      clock += dt;
      const plan = MOVES[move];
      if (plan) {
        if (rest > 0) rest -= dt;
        else if (athlete.running || t > 0) {
          t += dt * athlete.speed / plan.seconds;
          if (t >= 1) {
            athlete.done += 1; rep += 1;
            t = plan.rest || !athlete.running ? 0 : t % 1;
            rest = plan.rest;
          }
        }
      }
      const depth = athlete.depth === 'mixed' ? (rep % 2 ? 0.52 : 1) : athlete.depth;
      const goal = poseOf(who, move, { t, clock, depth, rep });
      change = Math.min(1, change + dt / CHANGE);
      show(change < 1 ? between(from, goal, smoothstep(0, 1, change)) : goal, dt);
    },
  };
  function show(pose, dt) {
    now = pose;
    person.set(now, dt);
    bar.visible = MOVES[move]?.prop === 'bar';
    rope.group.visible = MOVES[move]?.prop === 'rope' && change > 0.5;
    if (rope.group.visible) rope.set(now, t);
    athlete.knee = kneeOf(now);
  }
  athlete.update(0);
  return athlete;
}
