// A 3D stadium with a person who squats, for trying the app without a camera.
// The pose detector watches this picture exactly as it would watch a webcam.
import { BONES, JOINTS, SPLAY } from './body.js';
import { buildHead, headMaterial, headShape, loadHead } from './head.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.min.js';
const STANDING = 174; // knee angle, degrees
const DEEPEST = 66;
const REST_MS = 420;

let T; // three.js, loaded only when the simulator is first used

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.max(0, Math.min(1, x));
const ease = t => { const x = clamp01(t); return x * x * x * (x * (x * 6 - 15) + 10); };
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rad = d => d * Math.PI / 180;

// A repeatable random generator, so a person's hair never changes.
const random = seed => () => {
  seed = seed + 0x6d2b79f5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

// ---------- Movement ----------

const v3 = a => new T.Vector3(...a);

// A turned frame: y runs back along the limb, x is its hinge.
function frame(direction, hinge) {
  const y = direction.clone().normalize().negate();
  const x = hinge.clone().addScaledVector(y, -hinge.dot(y)).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, x.clone().cross(y)));
}

export function squatPose(who, bend, breath = 0, sway = 0) {
  // bend: 0 standing to 1 at the bottom. Returns a world matrix per bone.
  const J = JOINTS[who], out = {};
  const knee = mix(STANDING, DEEPEST, bend);
  const X = new T.Vector3(1, 0, 0), up = new T.Vector3(0, 1, 0);
  const place = (name, rest, at, turn) => {
    out[name] = new T.Matrix4().compose(at, turn, new T.Vector3(1, 1, 1))
      .multiply(new T.Matrix4().makeTranslation(-rest[0], -rest[1], -rest[2]));
  };
  const half = (a, b) => a.clone().slerp(b, 0.5);

  const hipL = v3(J.hip), kneeL = v3(J.knee), ankleL = v3(J.ankle);
  const thigh = hipL.distanceTo(kneeL), shin = kneeL.distanceTo(ankleL);
  const reach = Math.sqrt(thigh ** 2 + shin ** 2 - 2 * thigh * shin * Math.cos(rad(knee)));
  const back = J.hip[1] * 0.215 * bend ** 0.85;
  const dz = J.hip[2] - back - J.ankle[2], dx = J.hip[0] - J.ankle[0];
  const drop = J.ankle[1] + Math.sqrt(reach ** 2 - dz ** 2 - dx ** 2) - J.hip[1];
  const moved = new T.Vector3(sway * 0.004, drop, -back);

  // Trunk: tip forward to stay balanced, but keep looking ahead.
  const lean = rad(42) * bend ** 0.9;
  const turn = angle => new T.Quaternion().setFromAxisAngle(X, angle);
  const tilt = turn(lean * 0.86);
  const middle = [0, J.hip[1], J.hip[2]];
  const middleNow = v3(middle).add(moved);
  place('pelvis', middle, middleNow, tilt);
  const chain = [['spine', lean * 0.98 - 0.01 * breath], ['chest', lean + 0.012 * breath], ['neck', lean * 0.55], ['head', lean * 0.12 + 0.01 * sway]];
  let parent = 'pelvis';
  for (const [name, angle] of chain) {
    place(name, J[name], v3(J[name]).applyMatrix4(out[parent]), turn(angle));
    parent = name;
  }
  const chestTurn = turn(lean + 0.012 * breath);

  for (const [s, e] of [['L', 1], ['R', -1]]) {
    const side = a => new T.Vector3(a[0] * e, a[1], a[2]);
    // Legs: the feet stay put and the knees travel out over the toes.
    const H = side(J.hip).add(moved), A = side(J.ankle);
    const open = e * (SPLAY * 0.4 + 0.42 * bend);
    const ahead = new T.Vector3(Math.sin(open), 0, Math.cos(open));
    const u = A.clone().sub(H), d = u.length();
    u.divideScalar(d);
    const a = (thigh ** 2 - shin ** 2 + d ** 2) / (2 * d);
    const v = ahead.clone().addScaledVector(u, -ahead.dot(u)).normalize();
    const K = H.clone().addScaledVector(u, a).addScaledVector(v, Math.sqrt(Math.max(0, thigh ** 2 - a ** 2)));
    const hinge = up.clone().cross(ahead);
    const limb = (from, to, restFrom, restTo, axis) =>
      frame(to.clone().sub(from), axis).multiply(frame(restTo.clone().sub(restFrom), X).invert());
    const thighTurn = limb(H, K, side(J.hip), side(J.knee), hinge);
    const shinTurn = limb(K, A, side(J.knee), side(J.ankle), hinge);
    const still = new T.Quaternion();
    const rest = name => [J[name][0] * e, J[name][1], J[name][2]];
    place('hipBend' + s, rest('hip'), H, half(tilt, thighTurn));
    place('thigh' + s, rest('hip'), H, thighTurn);
    place('kneeBend' + s, rest('knee'), K, half(thighTurn, shinTurn));
    place('shin' + s, rest('knee'), K, shinTurn);
    place('ankleBend' + s, rest('ankle'), A, half(shinTurn, still));
    place('foot' + s, rest('ankle'), A, still);

    // Arms: hang when standing, reach forward for balance on the way down.
    const lift = rad(mix(4, 78, bend ** 0.8));
    const P = side(J.shoulder).applyMatrix4(out.chest);
    const armTo = (angle, wide) => new T.Vector3(e * wide, -Math.cos(angle), Math.sin(angle)).normalize();
    const D1 = armTo(lift, mix(0.17, 0.06, bend)), D2 = armTo(lift + rad(mix(13, 22, bend)), mix(0.06, -0.14, bend));
    const upperRest = side(J.elbow).sub(side(J.shoulder)), lowerRest = side(J.wrist).sub(side(J.elbow));
    const upperTurn = frame(D1, X).multiply(frame(upperRest, X).invert());
    const lowerTurn = frame(D2, X).multiply(frame(lowerRest, X).invert());
    const E = P.clone().addScaledVector(D1, upperRest.length());
    const W = E.clone().addScaledVector(D2, lowerRest.length());
    place('shoulderBend' + s, rest('shoulder'), P, half(chestTurn, upperTurn));
    place('upperArm' + s, rest('shoulder'), P, upperTurn);
    place('elbowBend' + s, rest('elbow'), E, half(upperTurn, lowerTurn));
    place('forearm' + s, rest('elbow'), E, lowerTurn);
    place('hand' + s, rest('wrist'), W, lowerTurn);
  }
  return { bones: out, knee };
}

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
function growHair(who) {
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
    for (let lock = 0; lock < 620; lock++) {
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
        strands.push({ points, normals, width: 0.00095, tint: color.clone().multiplyScalar(near(0.75, 1.3)) });
      }
    }
  } else {
    const tie = new T.Vector3(0, height(210), depth(1392));
    for (let n = 0; n < 5200; n++) {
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
      strands.push({ points, normals, width: 0.0009, tint: tint() });
    }
    tail = new T.Group();
    tail.position.copy(tie);
    const locks = [];
    // Up and over the tie, then straight down behind the neck.
    const path = new T.CatmullRomCurve3([[0, 0, 0.006], [0, 0.012, -0.014], [0, 0.006, -0.036], [0, -0.035, -0.052], [0, -0.1, -0.055], [0, -0.17, -0.052], [0, -0.235, -0.046], [0, -0.285, -0.036]].map(v3));
    for (let n = 0; n < 3600; n++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()), ends = near(0.8, 1), bend = near(-1, 1) * 0.004, turn = near(0, 6);
      const o = new T.Vector3(Math.cos(a), 0, Math.sin(a)), points = [], normals = [];
      for (let k = 0; k < 13; k++) {
        const t = k / 12 * ends, thick = mix(0.008, 0.0235, smoothstep(0, 0.3, t)) * (1 - 0.62 * smoothstep(0.55, 1, t));
        points.push(path.getPoint(t).addScaledVector(o, thick * r).add(new T.Vector3(bend * Math.sin(turn + t * 7), 0, 0)));
        normals.push(o.clone().add(new T.Vector3(0, 0.3, -0.25)).normalize());
      }
      locks.push({ points, normals, width: 0.00125, tint: tint() });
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

// ---------- People ----------

const LOOKS = {
  skin: { roughness: 0.6, specularIntensity: 0.8, sheen: 0.15, sheenRoughness: 0.5, sheenColor: 0xa05a40 },
  shoe: { roughness: 0.6 },
  vest: { roughness: 0.82, sheen: 0.5, sheenRoughness: 0.6, sheenColor: 0x5577cc },
  shorts: { roughness: 0.88, sheen: 0.4, sheenRoughness: 0.6, sheenColor: 0x666c7a },
  top: { roughness: 0.74, sheen: 0.5, sheenRoughness: 0.5, sheenColor: 0xff8aa5 },
  leggings: { roughness: 0.66, sheen: 0.4, sheenRoughness: 0.5, sheenColor: 0x707890 },
};

const sculpted = {};
function sculpt(who) {
  sculpted[who] ??= new Promise((done, fail) => {
    const worker = new Worker(new URL('./body.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { worker.terminate(); done(data.parts); };
    worker.onerror = event => { worker.terminate(); delete sculpted[who]; fail(new Error(event.message || 'Could not build the player.')); };
    worker.postMessage(who);
  });
  return sculpted[who];
}

async function makePerson(who) {
  const [parts, [face, photo]] = await Promise.all([sculpt(who), loadHead(who, T)]);
  const bones = BONES.map(() => {
    const bone = new T.Bone();
    bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false;
    return bone;
  });
  const skeleton = new T.Skeleton(bones, bones.map(() => new T.Matrix4()));
  const group = new T.Group();
  for (const part of parts) {
    const g = new T.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['skinIndex', 4], ['skinWeight', 4]]) {
      g.setAttribute(name, new T.BufferAttribute(part[name], size));
    }
    g.setIndex(new T.BufferAttribute(part.index, 1));
    const look = LOOKS[part.name];
    const mesh = new T.SkinnedMesh(g, new T.MeshPhysicalMaterial({
      ...look, sheenColor: new T.Color(look.sheenColor ?? 0), vertexColors: true, side: part.name === 'skin' ? T.FrontSide : T.DoubleSide,
    }));
    mesh.bind(skeleton, new T.Matrix4());
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  const skin = headMaterial(photo, who, T);
  for (const g of buildHead(who, face, T)) {
    const mesh = new T.SkinnedMesh(g, skin);
    mesh.bind(skeleton, new T.Matrix4());
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  const { group: hair, tail } = growHair(who);
  hair.matrixAutoUpdate = false;
  group.add(hair);
  let swing = 0, speed = 0, lastY = null;
  return {
    group,
    pose(bend, seconds, dt) {
      const { bones: at, knee } = squatPose(who, bend, Math.sin(seconds * 1.7), Math.sin(seconds * 0.6));
      BONES.forEach((name, i) => bones[i].matrixWorld.copy(at[name]));
      hair.matrix.copy(at.head);
      if (tail && dt > 0) { // the ponytail lags behind the head
        const y = at.head.elements[13];
        const pull = lastY === null ? 0 : (y - lastY) / dt;
        lastY = y;
        speed += (-60 * swing - 6 * speed + 16 * pull) * Math.min(dt, 0.04);
        swing += speed * Math.min(dt, 0.04);
        tail.rotation.x = -clampTo(swing, 0.55);
      }
      return knee;
    },
  };
}
const clampTo = (x, limit) => Math.max(-limit, Math.min(limit, x));

// ---------- Stadium ----------

function painted(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  // On the processor: thousands of small shapes can crash the graphics card.
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function stadium(scene, renderer) {
  const rnd = random(3);
  // The far stand, a little out of focus as a camera would see it.
  const W = 4096, H = 512, metre = H / 13;
  const crowd = painted(W, H, (g, w, h) => {
    g.fillStyle = '#10172a'; g.fillRect(0, 0, w, h);
    const shirts = ['#2456b8', '#2456b8', '#1d4794', '#e07a28', '#d9d9d2', '#b03030', '#e3c23c', '#3b7d4a', '#444b5c', '#7b4a86'];
    const skins = ['#8d5a3b', '#a56d48', '#6f4429', '#b98058'];
    const back = 11;
    for (let row = back; row >= 0; row--) { // back rows first
      const y = h - (1.9 + row * 0.95) * metre, light = 0.62 + 0.3 * (1 - row / back);
      g.fillStyle = '#1b2439'; g.fillRect(0, y, w, metre);
      for (let x = rnd() * 10; x < w; x += metre * (0.55 + rnd() * 0.12)) {
        if (rnd() < 0.06) continue;
        const up = rnd() * 0.16 * metre, u = metre * 0.2;
        g.globalAlpha = light;
        g.fillStyle = shirts[Math.floor(rnd() * shirts.length)];
        g.beginPath(); g.ellipse(x, y + u * 1.9 - up, u * 1.15, u * 2, 0, 0, 7); g.fill();
        if (rnd() < 0.16) { // arms in the air
          g.fillRect(x - u * 1.2, y - u * 2.2 - up, u * 0.4, u * 3.4); g.fillRect(x + u * 0.8, y - u * 2.2 - up, u * 0.4, u * 3.4);
        }
        g.fillStyle = skins[Math.floor(rnd() * skins.length)];
        g.beginPath(); g.ellipse(x, y - u * 0.75 - up, u * 0.6, u * 0.78, 0, 0, 7); g.fill();
        g.fillStyle = '#17100c';
        g.beginPath(); g.ellipse(x, y - u * 1.1 - up, u * 0.64, u * 0.55, 0, 3.1, 6.3); g.fill();
        g.globalAlpha = 1;
      }
    }
    const boards = ['#17479e', '#f4f2ea', '#c8102e', '#f4f2ea', '#0f7a4a', '#ffd23f'];
    const wide = w / 24;
    for (let i = 0; i < 24; i++) {
      g.fillStyle = boards[i % 6]; g.fillRect(i * wide, h - metre * 1.05, wide - 4, metre * 1.05);
      g.fillStyle = i % 6 === 1 || i % 6 === 3 || i % 6 === 5 ? '#17479e' : '#ffffff';
      g.font = `800 ${metre * 0.62}px system-ui`; g.textAlign = 'center';
      g.fillText('COMMENTARY BOX', (i + 0.5) * wide, h - metre * 0.32, wide * 0.86);
    }
    const sharp = document.createElement('canvas');
    sharp.width = w; sharp.height = h;
    sharp.getContext('2d').drawImage(g.canvas, 0, 0);
    g.filter = 'blur(3.2px)';
    for (const x of [-w, w, 0]) g.drawImage(sharp, x, 0); // so the ends meet
    g.filter = 'none';
  });
  crowd.wrapS = T.RepeatWrapping;
  crowd.repeat.x = -2; // seen from inside
  const stand = new T.Mesh(new T.CylinderGeometry(39, 39, 13, 96, 1, true), new T.MeshBasicMaterial({ map: crowd, side: T.BackSide, color: 0x9aa3b4 }));
  stand.position.y = 6.5;
  scene.add(stand);
  scene.background = new T.Color(0x0a1122);

  // Light for reflections: soft boxes around a dim room.
  const room = new T.Scene();
  room.add(new T.Mesh(new T.SphereGeometry(10, 32, 16), new T.MeshBasicMaterial({ side: T.BackSide, color: 0x39445c })));
  const panel = (x, y, z, w, h, power, tint) => {
    const p = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(tint).multiplyScalar(power), side: T.DoubleSide }));
    p.position.set(x, y, z); p.lookAt(0, 1, 0); room.add(p);
  };
  panel(5, 6, 4, 4, 3, 9, 0xfff1dc); panel(-6, 5, 2, 3, 4, 5, 0xdfe9ff); panel(-2, 6, -6, 5, 2, 7, 0xe6eeff); panel(0, -6, 0, 14, 14, 0.35, 0x4d7a3f);
  const maker = new T.PMREMGenerator(renderer);
  scene.environment = maker.fromScene(room, 0.03).texture;
  scene.environmentIntensity = 0.62;
  maker.dispose();

  const sun = new T.DirectionalLight(0xfff0d8, 2.7);
  sun.position.set(3.2, 5, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 2.2, bottom: -0.6, near: 1, far: 12 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.012; sun.shadow.radius = 5;
  const rim = new T.DirectionalLight(0xcfe0ff, 1.5);
  rim.position.set(-3.5, 3.5, -3.5);
  scene.add(sun, rim);

  const speckle = (g, w, h, n, tints, size) => {
    for (let i = 0; i < n; i++) { g.fillStyle = tints[Math.floor(rnd() * tints.length)]; g.fillRect(rnd() * w, rnd() * h, size * (0.4 + rnd()), size * (0.6 + rnd() * 2)); }
  };
  const turf = painted(1024, 1024, (g, w, h) => {
    g.fillStyle = '#3d7a35'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#35702f'; g.fillRect(0, 0, w / 2, h);
    speckle(g, w, h, 70000, ['#2c5f27', '#4d8d3f', '#5b9a49', '#356f2f', '#27531f'], 3);
  });
  turf.wrapS = turf.wrapT = T.RepeatWrapping;
  turf.repeat.set(14, 14);
  const grass = new T.Mesh(new T.CircleGeometry(40, 64), new T.MeshStandardMaterial({ map: turf, roughness: 1 }));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.004;
  const clay = painted(1024, 2048, (g, w, h) => {
    g.fillStyle = '#b79a6c'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 60000, ['#a98b5e', '#c4a97c', '#9c8055', '#cdb489', '#8f9a5a'], 3);
    g.strokeStyle = 'rgba(90,68,40,.35)';
    for (let i = 0; i < 60; i++) { g.lineWidth = 1 + rnd(); g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += (rnd() - 0.5) * 50, y += (rnd() - 0.5) * 50); g.stroke(); }
    g.fillStyle = '#f4f1e8'; g.fillRect(0, h * 0.62, w, 26);
  });
  const pitch = new T.Mesh(new T.PlaneGeometry(3.05, 12), new T.MeshStandardMaterial({ map: clay, roughness: 0.96 }));
  pitch.rotation.x = -Math.PI / 2;
  for (const m of [grass, pitch]) { m.receiveShadow = true; scene.add(m); }
}

// ---------- The simulator ----------

export async function createSimulator(canvas) {
  T ??= await import(THREE_URL);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(1120, 840, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  const scene = new T.Scene();
  stadium(scene, renderer);
  const camera = new T.PerspectiveCamera(27, 4 / 3, 0.1, 100);

  const people = {};
  let person, turned = 0.98, running = false, visible = false, clock = 0, last = 0;
  let rep = null, pauseUntil = 0, tried = 0;
  const sim = {
    canvas,
    options: { seconds: 2.2, depth: 1 }, // time for one squat; 1 is all the way down, 'mixed' alternates
    knee: STANDING, // the player's real knee angle, to compare with what the AI sees
    done: 0, // squats the player has really finished
    async show(who) {
      people[who] ??= makePerson(who).catch(error => { delete people[who]; throw error; });
      const next = await people[who];
      if (person) scene.remove(person.group);
      person = next;
      scene.add(person.group);
      person.pose(0, clock, 0);
    },
    begin() { sim.done = tried = 0; rep = null; pauseUntil = clock + 0.5; running = true; },
    halt() { running = false; }, // the squat under way is finished first
    turn(angle) { turned = angle; },
    get turned() { return turned; },
    open() { if (!visible) { visible = true; last = performance.now(); requestAnimationFrame(loop); } },
    close() { visible = false; running = false; rep = null; },
    still(bend, closeUp) { // one frame, optionally of the face
      person.pose(bend, 0, 0);
      look();
      if (closeUp) {
        camera.position.set(Math.sin(turned) * 1.5, closeUp, Math.cos(turned) * 1.5);
        camera.lookAt(0, closeUp, 0);
      }
      renderer.render(scene, camera);
    },
  };

  function look() {
    camera.position.set(Math.sin(turned) * 4.7, 1.2, Math.cos(turned) * 4.7);
    camera.lookAt(0, 0.76, 0); // leaves room for the caption under the feet
  }

  function loop(now) {
    if (!visible) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    clock += dt;
    if (!rep && running && clock >= pauseUntil) rep = { t: 0, seconds: sim.options.seconds, depth: sim.options.depth === 'mixed' ? (tried++ % 2 ? 0.52 : 1) : sim.options.depth };
    let bend = 0;
    if (rep) {
      rep.t += dt / rep.seconds;
      const t = rep.t;
      bend = rep.depth * (t < 0.46 ? ease(t / 0.46) : t < 0.54 ? 1 : 1 - ease((t - 0.54) / 0.46));
      if (t >= 1) { rep = null; sim.done += 1; bend = 0; pauseUntil = clock + REST_MS / 1000; }
    }
    if (person) sim.knee = person.pose(bend, clock, dt);
    look();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  // Drag to walk around the player, but not behind: the detector misjudges knees from there.
  let from = null;
  canvas.addEventListener('pointerdown', e => { from = [e.clientX, turned]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (from) turned = clampTo(from[1] - (e.clientX - from[0]) * 0.008, 2.2); });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { from = null; });
  return sim;
}
