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
  vest: { roughness: 0.82, sheen: 0.5, sheenRoughness: 0.6, sheenColor: 0x5577cc, trim: 0xffa52e },
  shorts: { roughness: 0.88, sheen: 0.4, sheenRoughness: 0.6, sheenColor: 0x666c7a, trim: 0x8b93a3 },
  top: { roughness: 0.74, sheen: 0.5, sheenRoughness: 0.5, sheenColor: 0xff8aa5, trim: 0x7c1746 },
  leggings: { roughness: 0.66, sheen: 0.4, sheenRoughness: 0.5, sheenColor: 0x707890, trim: 0xd6407e },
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
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['trim', 1], ['skinIndex', 4], ['skinWeight', 4]]) {
      g.setAttribute(name, new T.BufferAttribute(part[name], size));
    }
    g.setIndex(new T.BufferAttribute(part.index, 1));
    const look = LOOKS[part.name];
    const { trim, ...finish } = look;
    const material = new T.MeshPhysicalMaterial({
      ...finish, sheenColor: new T.Color(look.sheenColor ?? 0), vertexColors: true, side: part.name === 'skin' ? T.FrontSide : T.DoubleSide,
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
    }
    const mesh = new T.SkinnedMesh(g, material);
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

const TYPE = '"Anek Latin", system-ui, sans-serif'; // the page's own lettering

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
  // Everything past the boundary is painted, then blurred a little, as a camera focused on the player would see it.
  const most = Math.min(8192, renderer.capabilities.maxTextureSize);
  const FAR = 70, TALL = 14, LAPS = 2; // the painting goes round twice
  const m = most / (2 * Math.PI * FAR / LAPS); // pixels in a metre
  const ground = painted(most, Math.round(TALL * m), (g, w, h) => {
    const up = y => h - y * m;
    const band = (from, to, ...colours) => {
      const fill = g.createLinearGradient(0, up(to), 0, up(from));
      colours.forEach((c, i) => fill.addColorStop(i / (colours.length - 1), c));
      g.fillStyle = fill; g.fillRect(0, up(to), w, (to - from) * m);
    };
    band(0, TALL, '#060b1a', '#14264a', '#0b1428');
    const shirts = ['#1f56c4', '#1f56c4', '#1f56c4', '#2a6ad8', '#173f8f', '#e8792b', '#e9e7df', '#c9ccd4', '#a52a33', '#d9b23a', '#2f7a4c', '#30384d', '#5a3f74', '#20263a'];
    const skins = ['#8d5a3b', '#a56d48', '#6f4429', '#b98058', '#7d4d31'];
    const pick = list => list[Math.floor(rnd() * list.length)];
    const fan = (x, y, light) => {
      const u = 0.115 * m * (0.92 + rnd() * 0.16), lean = (rnd() - 0.5) * u;
      g.globalAlpha = light;
      g.fillStyle = pick(shirts);
      g.beginPath(); // shoulders and chest
      g.moveTo(x - u * 1.75, y + u * 5); g.quadraticCurveTo(x - u * 2.1, y + u * 1.5, x - u * 0.6 + lean * 0.4, y + u * 1.05);
      g.lineTo(x + u * 0.6 + lean * 0.4, y + u * 1.05); g.quadraticCurveTo(x + u * 2.1, y + u * 1.5, x + u * 1.75, y + u * 5); g.fill();
      const skin = pick(skins);
      const mood = rnd();
      if (mood < 0.2) { // cheering, or clapping overhead
        g.strokeStyle = skin; g.lineWidth = u * 0.62; g.lineCap = 'round';
        const wide = 1.2 + rnd() * 1.5;
        g.beginPath(); g.moveTo(x - u * 1.6, y + u * 1.9); g.lineTo(x - u * wide, y - u * 2.4); g.moveTo(x + u * 1.6, y + u * 1.9); g.lineTo(x + u * wide, y - u * 2.4); g.stroke();
      }
      g.fillStyle = skin;
      g.beginPath(); g.ellipse(x + lean, y, u * 0.82, u * 1.05, 0, 0, 7); g.fill();
      g.fillStyle = rnd() < 0.14 ? '#1f56c4' : '#120d0b'; // a cap, or hair
      g.beginPath(); g.ellipse(x + lean, y - u * 0.36, u * 0.9, u * 0.82, 0, Math.PI, 2 * Math.PI); g.fill();
      if (mood > 0.985) { g.globalAlpha = 1; g.fillStyle = '#eaf2ff'; g.fillRect(x + u, y + u, u * 0.7, u * 0.7); } // a phone light
    };
    const tier = (from, to, rows, bright) => {
      band(from, to, '#0d1529', '#18233f');
      for (let row = rows - 1; row >= 0; row--) { // back rows first
        const y = from + 0.42 + row * (to - from - 0.75) / (rows - 1), light = bright * (1 - 0.42 * (row / rows) ** 1.5);
        g.fillStyle = '#0c1326'; g.globalAlpha = 0.5; g.fillRect(0, up(y - 0.3), w, 0.32 * m); g.globalAlpha = 1;
        for (let x = 0.3 * m; x < w - 0.3 * m; x += m * (0.47 + rnd() * 0.12)) {
          const seat = x / m % 15.7;
          if (seat < 0.95 || rnd() < 0.05) continue; // the stairs, and empty seats
          fan(x, up(y + rnd() * 0.09), light);
        }
      }
      g.globalAlpha = 1;
      for (let x = 0; x < w; x += 15.7 * m) { // stairs
        g.fillStyle = '#26314c'; g.fillRect(x, up(to), 0.95 * m, (to - from) * m);
        g.fillStyle = 'rgba(200,215,245,.16)';
        for (let y = from; y < to; y += 0.26) g.fillRect(x, up(y), 0.95 * m, 0.06 * m);
      }
    };
    tier(6.3, 9.7, 7, 0.7);
    band(9.5, 10.5, '#2a3856', '#0c1324'); // the roof and its lamps
    tier(1.4, 5.3, 8, 0.95);
    for (let i = 0; i < 9; i++) { // flags
      const x = (i + 0.2 + rnd() * 0.6) * w / 9, y = up(2.6 + rnd() * 1.8), a = 1.5 * m, b = m;
      ['#ff8f2e', '#f6f4ec', '#1b8a3f'].forEach((c, k) => {
        g.fillStyle = c; g.beginPath(); g.moveTo(x, y + k * b / 3);
        g.bezierCurveTo(x + a / 3, y + k * b / 3 - 5, x + a * 0.66, y + k * b / 3 + 6, x + a, y + k * b / 3);
        g.lineTo(x + a, y + (k + 1) * b / 3); g.bezierCurveTo(x + a * 0.66, y + (k + 1) * b / 3 + 6, x + a / 3, y + (k + 1) * b / 3 - 5, x, y + (k + 1) * b / 3); g.fill();
      });
      g.strokeStyle = '#13316e'; g.lineWidth = 1.5; g.beginPath(); g.arc(x + a / 2, y + b / 2, b * 0.13, 0, 7); g.stroke();
    }
    // The ribbon screen between the tiers
    band(5.2, 6.35, '#1b2745', '#060a16');
    g.font = `700 ${0.72 * m}px ${TYPE}`; g.textBaseline = 'middle'; g.textAlign = 'center';
    const ribbon = ['Sarvam AI', 'Saaras hears you', 'Bulbul calls it', 'Sarvam 105B writes it', 'Prism plans it', 'Voice Agents pick up'];
    const step = w / 12;
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i % 2 ? '#ffb457' : '#f2f5ff'; g.fillText(ribbon[i % 6], (i + 0.5) * step, up(5.76), step * 0.86);
      g.fillStyle = '#ff7a2f'; g.beginPath(); g.arc(i * step, up(5.78), 0.12 * m, 0, 7); g.fill();
    }
    // Soften it, carrying the ends round so they meet
    const sharp = document.createElement('canvas');
    sharp.width = w; sharp.height = h;
    sharp.getContext('2d').drawImage(g.canvas, 0, 0);
    g.filter = `blur(${0.045 * m}px)`;
    for (const x of [-w, w, 0]) g.drawImage(sharp, x, 0);
    g.filter = 'none';
    // Lamps along the roof, with their glow
    g.globalCompositeOperation = 'lighter';
    for (let x = 1.6 * m; x < w; x += (w / Math.round(w / (3.3 * m)))) {
      const glow = g.createRadialGradient(x, up(10.1), 0, x, up(10.1), 2.3 * m);
      glow.addColorStop(0, 'rgba(255,250,236,.85)'); glow.addColorStop(0.12, 'rgba(214,228,255,.3)'); glow.addColorStop(1, 'rgba(120,160,255,0)');
      g.fillStyle = glow; g.fillRect(x - 2.3 * m, up(12.4), 4.6 * m, 4.6 * m);
      g.fillStyle = '#fff'; g.fillRect(x - 0.75 * m, up(10.24), 1.5 * m, 0.26 * m);
    }
    g.globalCompositeOperation = 'source-over';
  });
  const wrap = (map, radius, height, laps, glow) => {
    map.wrapS = T.RepeatWrapping;
    map.repeat.x = -laps; // seen from inside
    const ring = new T.Mesh(new T.CylinderGeometry(radius, radius, height, 128, 1, true), new T.MeshBasicMaterial({ map, side: T.BackSide, color: new T.Color().setScalar(glow), fog: false }));
    ring.position.y = height / 2;
    scene.add(ring);
  };
  wrap(ground, FAR, TALL, LAPS, 0.95);

  // Screens round the boundary, naming the Sarvam models the app runs on.
  const boards = [
    ['Sarvam AI', '', '#ff6a1f', '#ffa52e', '#1a0f08'],
    ['Saaras', 'hears every word', '#0a1c4d', '#1d47b8', '#ffffff'],
    ['Bulbul', 'the voice of the match', '#f6efe0', '#ffffff', '#c2410c'],
    ['Sarvam 105B', 'writes the commentary', '#43105e', '#a22a72', '#ffffff'],
    ['Sarvam AI', '', '#f6efe0', '#ffffff', '#12286b'],
    ['Voice Agents', 'call the commentator', '#04403a', '#0e8066', '#ffffff'],
  ];
  const NEAR = 45, HIGH = 1.75, lap = 2 * Math.PI * NEAR / 4;
  const screens = painted(4096, Math.round(4096 * HIGH / lap), (g, w, h) => {
    const wide = w / boards.length;
    g.textBaseline = 'middle'; g.textAlign = 'center';
    boards.forEach(([name, line, a, b, ink], i) => {
      const x = i * wide, fill = g.createLinearGradient(x, 0, x + wide, h);
      fill.addColorStop(0, a); fill.addColorStop(1, b);
      g.fillStyle = fill; g.fillRect(x, 0, wide, h);
      g.fillStyle = ink;
      g.font = `800 ${h * (line ? 0.52 : 0.72)}px ${TYPE}`;
      g.fillText(name, x + wide / 2, h * (line ? 0.39 : 0.54));
      if (line) { g.font = `600 ${h * 0.25}px ${TYPE}`; g.fillText(line, x + wide / 2, h * 0.8); }
      g.fillStyle = '#05080f'; g.fillRect(x - 2, 0, 4, h);
    });
    g.fillStyle = '#05080f'; g.fillRect(0, h - 5, w, 5); g.fillRect(0, 0, w, 3);
  });
  wrap(screens, NEAR, HIGH, 4, 1.15);
  scene.fog = new T.Fog(0x1a3050, 22, 120);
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
  const turf = painted(1024, 1024, (g, w, h) => { // one light and one dark strip of mowing
    g.fillStyle = '#437f38'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#336b2d'; g.fillRect(0, 0, w / 2, h);
    speckle(g, w, h, 90000, ['rgba(38,84,33,.5)', 'rgba(96,152,74,.42)', 'rgba(120,168,84,.3)', 'rgba(30,70,28,.5)'], 2.4);
  });
  turf.wrapS = turf.wrapT = T.RepeatWrapping;
  turf.repeat.set(16, 16);
  turf.anisotropy = 16;
  const grass = new T.Mesh(new T.CircleGeometry(FAR, 96), new T.MeshStandardMaterial({ map: turf, roughness: 1 }));
  grass.rotation.x = -Math.PI / 2;
  grass.rotation.z = 0.5; // so the mowing runs away from the usual camera
  grass.position.y = -0.004;
  const rope = new T.Mesh(new T.TorusGeometry(NEAR - 3, 0.09, 8, 160), new T.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.8 }));
  rope.rotation.x = Math.PI / 2;
  rope.position.y = 0.07;
  scene.add(rope);
  const clay = painted(1024, 2048, (g, w, h) => {
    g.fillStyle = '#b49a6e'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 60000, ['rgba(160,130,88,.4)', 'rgba(205,180,137,.4)', 'rgba(140,114,76,.3)', 'rgba(128,140,84,.32)'], 2.2);
    for (let i = 0; i < 90; i++) { // scuffs and drier patches
      const x = rnd() * w, y = rnd() * h, a = 40 + rnd() * 130, patch = g.createRadialGradient(x, y, 0, x, y, a);
      patch.addColorStop(0, rnd() < 0.5 ? 'rgba(120,96,60,.16)' : 'rgba(222,203,164,.2)'); patch.addColorStop(1, 'rgba(180,150,105,0)');
      g.fillStyle = patch; g.fillRect(x - a, y - a, a * 2, a * 2);
    }
    g.strokeStyle = 'rgba(90,68,40,.13)';
    for (let i = 0; i < 60; i++) { g.lineWidth = 1 + rnd(); g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += (rnd() - 0.5) * 50, y += (rnd() - 0.5) * 50); g.stroke(); }
    g.fillStyle = '#f4f1e8'; g.fillRect(0, h * 0.62, w, 26);
  });
  const pitch = new T.Mesh(new T.PlaneGeometry(3.05, 12), new T.MeshStandardMaterial({ map: clay, roughness: 0.96 }));
  pitch.rotation.x = -Math.PI / 2;
  for (const flat of [grass, pitch]) { flat.receiveShadow = true; scene.add(flat); }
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
  await document.fonts?.load(`800 40px ${TYPE}`).catch(() => {});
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
