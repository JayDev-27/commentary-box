// The cricket ground at first light: sky, stands, an arcade of scalloped gateways, a crowd
// made of points of light, and the grass. Every page's 3D happens here.
//
// Metres. The pitch is at the origin and the sun rises beyond -z. The commentary box is at +z.
import * as T from 'three';
import { random } from './person.js';

export const SUN = new T.Vector3(-0.34, 0.15, -1).normalize();
export const BOX = { floor: 12.4, front: 59, back: 66.2, seat: 61.28, desk: 0.772 }; // the commentary box
const ROPE = 33, STAND = 40, ROWS = 26, DEEP = 0.72, HIGH = 0.41, ARCADE = 60.4;
const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;

// ---------- Sky ----------

const glsl = c => { const v = new T.Color(c); return `vec3(${v.r.toFixed(4)},${v.g.toFixed(4)},${v.b.toFixed(4)})`; };
// One function colours the sky and the mist, so distance melts into dawn.
const SKY = `
  const vec3 SUN = vec3(${SUN.x.toFixed(4)},${SUN.y.toFixed(4)},${SUN.z.toFixed(4)});
  vec3 dawn(vec3 d) {
    float h = max(d.y, 0.), side = clamp(dot(normalize(d.xz + 1e-5), normalize(SUN.xz)) * .5 + .5, 0., 1.);
    side = mix(.45, side, smoothstep(.1, .85, length(d.xz))); // no seam when looking straight down
    vec3 low = mix(${glsl('#c3cbf4')}, ${glsl('#f6b27c')}, pow(side, 2.2));
    vec3 c = mix(low, ${glsl('#d9dffa')}, smoothstep(0., .2 + .1 * side, h));
    c = mix(c, ${glsl('#a9b8f3')}, smoothstep(.16, .62, h));
    c = mix(c, ${glsl('#7d8fe6')}, smoothstep(.5, 1., h));
    float s = max(dot(d, SUN), 0.);
    c = mix(c, ${glsl('#ee8a42')}, .62 * pow(s, 9.) * (1. - smoothstep(.02, .42, h)));
    return c + ${glsl('#ffc98f')} * (.55 * pow(s, 70.));
  }`;

T.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vMist;\n#endif';
T.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vMist = (vec4(mvPosition.xyz, 0.) * viewMatrix).xyz;\n#endif';
T.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogDensity; varying vec3 vMist; ${SKY}\n#endif`;
T.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float far = length(vMist);
  vec3 way = vMist / far;
  float mist = 1. - exp(-pow(far * fogDensity, 1.35));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, dawn(vec3(way.x, max(way.y, .015), way.z)), mist);
#endif`;

function makeSky() {
  const uniforms = { time: { value: 0 } };
  const sky = new T.Mesh(new T.SphereGeometry(400, 48, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms,
    vertexShader: 'varying vec3 way; void main() { way = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 way; uniform float time; ${SKY}
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
      float cloud(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.; a *= .5; } return s; }
      void main() {
        vec3 d = normalize(way), c = dawn(d);
        // High thin cloud, lit from below by the sun
        vec2 p = d.xz / (max(d.y, 0.) + .16);
        float n = smoothstep(.46, .82, cloud(p * vec2(.75, 2.1) + vec2(time * .006, 0.)));
        float s = max(dot(d, SUN), 0.);
        vec3 lit = mix(${glsl('#f3f1ff')}, ${glsl('#ffc79a')}, pow(s, 3.));
        c = mix(c, lit, n * .6 * smoothstep(.015, .13, d.y));
        c += ${glsl('#fff0d8')} * 3.2 * smoothstep(.99945, .99972, s);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -1;
  return { sky, uniforms };
}

// ---------- Gateways ----------

// The outline of a scalloped arch: up one side, over the lobes to a point, down the other.
export function archPoints(wide, spring, rise, lobes = 7, depth = 0.13, steps = 12) {
  const points = [[-wide / 2, 0], [-wide / 2, spring]], N = lobes * steps;
  for (let i = 0; i <= N; i++) {
    const a = Math.PI * (1 - i / N);
    const r = 1 - depth * (1 - Math.abs(Math.sin(lobes * a)) ** 0.75) + 0.13 * Math.exp(-(((a - Math.PI / 2) / 0.13) ** 2));
    const edge = Math.sin(a) ** 0.35; // meets the posts cleanly
    points.push([Math.cos(a) * wide / 2 * mix(1, r, edge), spring + Math.sin(a) * rise * r]);
  }
  points.push([wide / 2, spring], [wide / 2, 0]);
  return points.map(p => new T.Vector2(...p));
}

function wallWithArches(wide, high, thick, arches, sill = 0) {
  const shape = new T.Shape([[-wide / 2, 0], [wide / 2, 0], [wide / 2, high], [-wide / 2, high]].map(p => new T.Vector2(...p)));
  for (const { x, points } of arches) shape.holes.push(new T.Path(points.map(p => new T.Vector2(p.x + x, p.y + sill)).reverse()));
  return new T.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, curveSegments: 1 });
}

const stone = (color = 0xe9ddd6, more) => new T.MeshStandardMaterial({ color, roughness: 0.86, ...more });

function makeArcade(scene, base) {
  const BAYS = 64, wide = TAU * ARCADE / BAYS, high = 8.6;
  const bay = wallWithArches(wide + 0.02, high, 0.9, [{ x: 0, points: archPoints(wide * 0.7, 3.9, 2.7) }], 0.02);
  bay.translate(0, 0, -0.45);
  const inBox = i => Math.abs(((i / BAYS * TAU) + Math.PI) % TAU - Math.PI) < 0.13; // the box stands here instead
  const places = Array.from({ length: BAYS }, (_, i) => i).filter(i => !inBox(i));
  const walls = new T.InstancedMesh(bay, stone(0xeaded8), places.length), at = new T.Object3D();
  places.forEach((i, n) => {
    const a = i / BAYS * TAU;
    at.position.set(Math.sin(a) * ARCADE, base, Math.cos(a) * ARCADE);
    at.rotation.y = a; at.updateMatrix();
    walls.setMatrixAt(n, at.matrix);
  });
  scene.add(walls);
  // The ledge above, and little domes on it
  const ledge = new T.Mesh(new T.LatheGeometry([[-0.7, 0], [-1.1, 0.12], [-1.1, 0.4], [-0.6, 0.55], [-0.6, 1.1], [0.6, 1.1], [0.6, 0]].map(([x, y]) => new T.Vector2(ARCADE + x, y)), 192), stone(0xf0e6e0));
  ledge.position.y = base + high - 0.05;
  scene.add(ledge);
  const dome = new T.LatheGeometry([[1.36, 0], [1.42, 0.12], [1.22, 0.2], [1.2, 0.5], [1.1, 0.95], [0.82, 1.35], [0.42, 1.68], [0.14, 1.86], [0.07, 2.1], [0.1, 2.2], [0.02, 2.62], [0, 2.64]].map(p => new T.Vector2(...p)), 28);
  const post = new T.CylinderGeometry(0.1, 0.12, 1.5, 10), domes = [];
  for (let i = 0; i < BAYS; i += 4) if (!inBox(i + 0.5)) domes.push((i + 0.5) / BAYS * TAU);
  const caps = new T.InstancedMesh(dome, stone(0xf3e9e2), domes.length), posts = new T.InstancedMesh(post, stone(0xe6d9d2), domes.length * 6);
  domes.forEach((a, n) => {
    const x = Math.sin(a) * ARCADE, z = Math.cos(a) * ARCADE, y = base + high + 1.05;
    at.rotation.y = 0; at.position.set(x, y + 1.5, z); at.updateMatrix(); caps.setMatrixAt(n, at.matrix);
    for (let k = 0; k < 6; k++) { at.position.set(x + Math.cos(k * TAU / 6) * 1.05, y + 0.75, z + Math.sin(k * TAU / 6) * 1.05); at.updateMatrix(); posts.setMatrixAt(n * 6 + k, at.matrix); }
  });
  scene.add(caps, posts);
}

// ---------- Stands, boards and lights ----------

const rowAt = r => [STAND + 0.35 + r * DEEP, 1.75 + r * HIGH]; // radius and height of a seat
const TOP = 1.45 + ROWS * HIGH;

function painted(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export const SANS = '"Anek Latin", system-ui, sans-serif';
const BOARDS = [ // the models the app runs on, in our own lettering
  ['Saaras', 'hears you', '#ffffff', '#16172b'], ['Sarvam 105B', 'writes the call', '#3b35b8', '#ffffff'], ['Bulbul', 'says it out loud', '#ffffff', '#16172b'],
  ['Prism', 'decides', '#e2712a', '#ffffff'], ['Voice Agents', 'take your call', '#ffffff', '#16172b'], ['Document AI', 'reads your plan', '#16172b', '#ffffff'],
];

function makeStands(scene) {
  const profile = [new T.Vector2(STAND - 0.6, 0), new T.Vector2(STAND - 0.6, 1.45)];
  for (let r = 0; r < ROWS; r++) {
    profile.push(new T.Vector2(STAND + r * DEEP, 1.45 + r * HIGH), new T.Vector2(STAND + (r + 1) * DEEP, 1.45 + r * HIGH));
  }
  const back = STAND + ROWS * DEEP;
  profile.push(new T.Vector2(back, TOP), new T.Vector2(ARCADE + 2.5, TOP), new T.Vector2(ARCADE + 2.5, 0));
  const tiers = new T.LatheGeometry(profile, 160).toNonIndexed();
  tiers.computeVertexNormals();
  const mesh = new T.Mesh(tiers, stone(0xcfc6d6, { side: T.DoubleSide, flatShading: true }));
  scene.add(mesh);
  // Boards round the boundary
  const HIGHB = 1.05, laps = 5, w = 6144, lap = TAU * (ROPE + 2.2) / laps;
  const map = painted(w, Math.round(w * HIGHB / lap), (g, W, H) => {
    const wide = W / BOARDS.length;
    g.textBaseline = 'middle'; g.textAlign = 'center';
    BOARDS.forEach(([name, line, back, ink], i) => {
      g.fillStyle = back; g.fillRect(i * wide, 0, wide, H);
      g.fillStyle = ink;
      g.font = `600 ${H * 0.56}px ${SANS}`; const a = g.measureText(name).width;
      g.font = `400 ${H * 0.36}px ${SANS}`; const b = g.measureText(line).width;
      const gap = H * 0.35, x = (i + 0.5) * wide - (a + b + gap) / 2;
      g.textAlign = 'left';
      g.font = `600 ${H * 0.56}px ${SANS}`; g.fillText(name, x, H * 0.55);
      g.globalAlpha = 0.75; g.font = `400 ${H * 0.36}px ${SANS}`; g.fillText(line, x + a + gap, H * 0.57); g.globalAlpha = 1;
    });
  });
  map.wrapS = T.RepeatWrapping; map.repeat.x = -laps; map.offset.x = 0.05;
  const boards = new T.Mesh(new T.CylinderGeometry(ROPE + 2.2, ROPE + 2.2, HIGHB, 160, 1, true), new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, color: 0xc4c4d0, emissiveIntensity: 0.1, side: T.BackSide, roughness: 0.6 }));
  boards.position.y = HIGHB / 2 + 0.05;
  scene.add(boards);
  // Floodlights
  const metal = new T.MeshStandardMaterial({ color: 0x8b90b5, roughness: 0.5, metalness: 0.5 });
  const lamp = new T.MeshBasicMaterial({ color: new T.Color(0xfff2dd).multiplyScalar(1.9), fog: false });
  for (const a of [0.62, 2.35, -0.62, -2.35]) {
    const mast = new T.Group();
    for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) {
      const leg = new T.Mesh(new T.CylinderGeometry(0.1, 0.2, 40, 8), metal);
      leg.position.set(x * 0.8, 20, z * 0.8); leg.rotation.set(-z * 0.012, 0, x * 0.012); mast.add(leg);
    }
    for (let y = 3; y < 40; y += 2.6) { const tie = new T.Mesh(new T.TorusGeometry(0.85, 0.045, 5, 4), metal); tie.rotation.set(Math.PI / 2, 0, Math.PI / 4); tie.position.y = y; mast.add(tie); }
    const head = new T.Group();
    const frame = new T.Mesh(new T.BoxGeometry(7.4, 5, 0.3), metal);
    const lamps = new T.InstancedMesh(new T.CircleGeometry(0.42, 20), lamp, 28), at = new T.Object3D();
    for (let i = 0; i < 28; i++) { at.position.set((i % 7 - 3) * 1.02, (Math.floor(i / 7) - 1.5) * 1.15, 0.17); at.updateMatrix(); lamps.setMatrixAt(i, at.matrix); }
    head.add(frame, lamps); head.position.y = 42;
    mast.add(head);
    mast.position.set(Math.sin(a) * 67, 0, Math.cos(a) * 67);
    mast.rotation.y = a + Math.PI;
    head.rotation.x = 0.28;
    scene.add(mast);
  }
}

// ---------- Crowd ----------

// Each spectator is one point, drawn as a person, with a few more points folded up inside.
// They can all leave their seats and draw something else: call crowd.form(places) and raise
// crowd.uniforms.leave from 0 to 1.
function makeCrowd(scene, each) {
  const rnd = random(11), seats = [];
  for (let r = 0; r < ROWS; r++) {
    const [radius, y] = rowAt(r), n = Math.floor(TAU * radius / 0.6);
    for (let i = 0; i < n; i++) {
      const a = (i + (r % 2) / 2) / n * TAU, aisle = (a / TAU * 32) % 1;
      if (aisle < 0.075 || rnd() < 0.06) continue;
      if (Math.abs((a + Math.PI) % TAU - Math.PI) < 0.14 && r > ROWS - 5) continue; // in front of the box
      seats.push([a, radius, y]);
    }
  }
  const N = seats.length * each, home = new Float32Array(N * 3), goal = new Float32Array(N * 3), tint = new Float32Array(N * 3), look = new Float32Array(N * 4);
  const palette = ['#3b35b8', '#3b35b8', '#5a63e0', '#8f9cf2', '#ffffff', '#fff3e6', '#e2712a', '#e2712a', '#f3a566', '#262845', '#c94f1c', '#dfe4fb'].map(c => new T.Color(c));
  seats.forEach(([a, radius, y], s) => {
    const shirt = palette[Math.floor(rnd() * palette.length)], b = a + (rnd() - 0.5) * 0.15 / radius, tall = rnd() * 0.12;
    for (let k = 0; k < each; k++) {
      const i = s * each + k;
      home.set([Math.sin(b) * radius, y + 0.46 + tall, Math.cos(b) * radius], i * 3);
      tint.set([shirt.r, shirt.g, shirt.b], i * 3);
      look.set([k ? 0 : 1.16, rnd(), rnd(), a], i * 4);
    }
  });
  goal.set(home);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(home, 3));
  g.setAttribute('goal', new T.BufferAttribute(goal, 3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('was', new T.BufferAttribute(new Float32Array(home), 3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('tint', new T.BufferAttribute(tint, 3));
  g.setAttribute('look', new T.BufferAttribute(look, 4));
  g.setAttribute('ring', new T.BufferAttribute(new Float32Array(N).fill(-1), 1).setUsage(T.DynamicDrawUsage));
  const uniforms = { time: { value: 0 }, leave: { value: 0 }, swap: { value: 1 }, span: { value: 26 }, scale: { value: 1 }, wave: { value: -9 }, dot: { value: 0.2 }, quiet: { value: 0 }, lit: { value: -1 }, one: { value: new T.Color('#3b35b8') }, two: { value: new T.Color('#e2712a') }, fogDensity: { value: 0.0062 } };
  const points = new T.Points(g, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: true,
    vertexShader: `attribute vec3 goal, was, tint; attribute vec4 look; attribute float ring;
      uniform float time, leave, swap, span, scale, wave, dot, lit; uniform vec3 one, two;
      varying vec3 vTint; varying vec3 vMist; varying float vSoft; varying float vSeed;
      void main() {
        vSeed = look.y;
        float own = clamp(leave * 1.7 - look.z * .7, 0., 1.), t = own * own * (3. - 2. * own);
        vec3 p = position;
        float jump = exp(-pow((mod(look.w - wave + 3.14159, 6.28318) - 3.14159) * 3.2, 2.));
        p.y += jump * (.55 + .25 * look.y) + .035 * sin(time * (2. + 3. * look.y) + look.z * 40.);
        // The way there curls upward, like sparks
        float turn = clamp(swap * 1.6 - look.z * .6, 0., 1.); turn = turn * turn * (3. - 2. * turn);
        float mid = max(sin(t * 3.14159), .45 * sin(turn * 3.14159) * t);
        vec3 drift = vec3(sin(look.z * 50. + time * .6), .9 + .6 * look.y, cos(look.y * 60. + time * .5)) * vec3(7., 9., 7.) * mid;
        vec3 there = mix(was, goal, turn) + vec3(sin(time * .9 + look.y * 30.), cos(time * .8 + look.z * 30.), 0.) * .06;
        p = mix(p, there, t) + drift;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        vMist = (vec4(mv.xyz, 0.) * viewMatrix).xyz;
        float on = ring < -.5 ? 1. : 1. - min(abs(ring - lit), 1.);
        vec3 drawn = ring < -.5 ? mix(one, two, smoothstep(-span, span, goal.x + 9. * (look.y - .5))) : mix(mix(one, vec3(.62, .66, .95), .3), two, on);
        vTint = mix(tint, drawn, t);
        vSoft = t;
        float size = mix(look.x, dot * (.55 + .75 * look.y) * (ring < -.5 ? 1. : .8 + .7 * on), t);
        gl_PointSize = max(1.6, size * scale / -mv.z);
        gl_Position = size < .002 ? vec4(2., 2., 2., 1.) : projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vTint; varying vec3 vMist; varying float vSoft; varying float vSeed; uniform float fogDensity, quiet; ${SKY}
      float limb(vec2 p, vec2 a, vec2 b, float r) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)) - r; }
      void main() {
        vec2 q = vec2(gl_PointCoord.x - .5, .5 - gl_PointCoord.y);
        float dot_ = length(q) - .44, soft = max(fwidth(q.y), .01);
        // A seated person: head, shoulders, and for some an arm in the air
        vec2 p = vec2(vSeed > .5 ? q.x : -q.x, q.y);
        float head = length((p - vec2(0., .2)) * vec2(1.12, 1.)) - .088;
        float body = min(limb(p, vec2(-.085, .0), vec2(.085, .0), .085), limb(p, vec2(0., -.05), vec2(0., -.4), .155));
        if (vSeed > .8 || vSeed < .16) body = min(body, limb(p, vec2(.13, .0), vec2(.24, .3), .038));
        float person = min(head, body), shape = mix(person, dot_, smoothstep(0., .25, vSoft));
        float cover = 1. - smoothstep(-soft, soft, shape);
        if (cover < .3) discard;
        vec3 skin = mix(vec3(.16, .066, .032), vec3(.42, .2, .11), fract(vSeed * 7.3));
        if (p.y > .235 + .03 * fract(vSeed * 13.)) skin *= .16; // hair
        vec3 c = mix(head < body ? skin : vTint * (.6 + .9 * (q.y + .42)), vTint, vSoft);
        c += (1. - vSoft) * vec3(1., .72, .45) * .3 * smoothstep(-.03, 0., person); // lit from behind by the sun
        float far = length(vMist), mist = (1. - exp(-pow(far * fogDensity, 1.35))) * (1. - .85 * vSoft);
        vec3 way = vMist / far;
        c = mix(c, dawn(vec3(way.x, max(way.y, .015), way.z)), mist);
        // Seen from the grass, the stands fall back so the athlete stands out
        c = mix(c, mix(vec3(dot(c, vec3(.3, .5, .2))), dawn(vec3(way.x, .1, way.z)), .5), quiet * (1. - vSoft));
        gl_FragColor = vec4(c, cover);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  points.frustumCulled = false;
  scene.add(points);
  const order = Array.from({ length: N }, (_, i) => i);
  for (let i = N - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return {
    points, uniforms, count: N,
    // places: [x, y, z] or [x, y, z, ring] for the points to move to, shared out at random
    form(places) {
      const to = g.attributes.goal, was = g.attributes.was, ring = g.attributes.ring;
      was.array.set(to.array); was.needsUpdate = true;
      uniforms.swap.value = 0; // raise it to 1 to move from the last shape to this one
      order.forEach((i, n) => {
        const p = places[n % places.length];
        to.setXYZ(i, p[0], p[1], p[2]); ring.setX(i, p[3] ?? -1);
      });
      to.needsUpdate = ring.needsUpdate = true;
    },
  };
}

// Points covering a word, `wide` metres across, standing at `at` and facing +z.
export function wordPoints(text, { wide = 40, at = [0, 24, -34], family, weight = 600, most = 24000 }) {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  c.width = 1400; c.height = 520;
  let size = 330;
  g.font = `${weight} ${size}px ${family}`;
  size *= Math.min(1, 1280 / g.measureText(text).width);
  g.font = `${weight} ${size}px ${family}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 700, 270);
  const data = g.getImageData(0, 0, 1400, 520).data, found = [];
  for (let y = 0; y < 520; y += 3) for (let x = 0; x < 1400; x += 3) if (data[(y * 1400 + x) * 4 + 3] > 120) found.push([x, y]);
  const rnd = random(5), out = [], k = wide / 1400;
  for (let i = 0; i < most && found.length; i++) {
    const [x, y] = found[Math.floor(rnd() * found.length)];
    out.push([at[0] + (x - 700 + rnd() * 3) * k, at[1] + (260 - y - rnd() * 3) * k, at[2] + (rnd() - 0.5) * 0.7]);
  }
  return out;
}

// Rings of petals over the ground, one ring for each of n things. Seen from above.
export function mandalaPoints(n, { inner = 5, outer = 37, y = 15, most = 30000 } = {}) {
  const rnd = random(21), out = [];
  const total = Array.from({ length: n }, (_, k) => k + 1.6).reduce((a, b) => a + b);
  for (let k = 0; k < n; k++) {
    const r = mix(inner, outer, k / (n - 1)), step = (outer - inner) / (n - 1), petals = 8 + k * 4;
    const here = Math.round(most * (k + 1.6) / total);
    for (let i = 0; i < here; i++) {
      const a = rnd() * TAU, kind = rnd(), lobe = Math.abs(Math.sin(a * petals / 2 + (k % 2 ? Math.PI / 2 : 0)));
      let radius;
      if (kind < 0.46) radius = r + step * 0.72 * lobe ** 0.7 - step * 0.2; // petals
      else if (kind < 0.7) radius = r + step * 0.42 * lobe ** 0.9 - step * 0.2; // petals inside petals
      else if (kind < 0.88) radius = r - step * 0.26;
      else { const p = (Math.floor(a / TAU * petals) + (k % 2 ? 0 : 0.5)) / petals * TAU + 0.0001; const q = rnd() * TAU, s = 0.24 * Math.sqrt(rnd()); out.push([Math.sin(p) * (r + step * 0.18) + Math.cos(q) * s, y, Math.cos(p) * (r + step * 0.18) + Math.sin(q) * s, k]); continue; }
      radius += (rnd() - 0.5) * 0.12;
      out.push([Math.sin(a) * radius, y + (rnd() - 0.5) * 0.2, Math.cos(a) * radius, k]);
    }
  }
  return out;
}

// ---------- Field ----------

function makeField(scene, blades) {
  const rnd = random(3);
  const speckle = painted(512, 512, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) { const v = 90 + rnd() * 90; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 1.6, 2 + rnd() * 4); }
  });
  speckle.wrapS = speckle.wrapT = T.RepeatWrapping; speckle.repeat.set(26, 26); speckle.colorSpace = T.NoColorSpace;
  const turf = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: speckle });
  const GRASS = `vec3 mown(vec2 p) {
    float r = length(p), stripe = smoothstep(-.12, .12, sin(p.x * 1.05)), ring = smoothstep(-.12, .12, sin(r * 1.35));
    float s = mix(stripe, ring, smoothstep(22., 23.5, r));
    return mix(${glsl('#64802f')}, ${glsl('#849d42')}, s); }`;
  turf.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.)).xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vGround; ${GRASS}`)
      .replace('#include <map_fragment>', 'float grain = texture2D(map, vMapUv).r; diffuseColor.rgb = mown(vGround) * (.62 + .76 * grain);');
  };
  const grass = new T.Mesh(new T.CircleGeometry(STAND, 128), turf);
  grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true;
  scene.add(grass);
  const clay = painted(512, 2048, (g, w, h) => {
    g.fillStyle = '#d8c69c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40000; i++) { g.fillStyle = ['rgba(190,166,118,.35)', 'rgba(240,228,194,.4)', 'rgba(150,126,84,.25)'][i % 3]; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 5); }
    g.strokeStyle = 'rgba(120,84,52,.18)';
    for (let i = 0; i < 40; i++) { g.lineWidth = 0.6 + rnd(); g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += (rnd() - 0.5) * 60, y += (rnd() - 0.5) * 60); g.stroke(); }
    g.fillStyle = '#fbf7ef';
    for (const y of [0.09, 0.91]) { g.fillRect(0, h * y - 5, w, 9); g.fillRect(w * 0.08, h * (y + (y < 0.5 ? 0.06 : -0.06)) - 5, w * 0.84, 8); }
  });
  const pitch = new T.Mesh(new T.PlaneGeometry(3.05, 22), new T.MeshStandardMaterial({ map: clay, roughness: 0.95 }));
  pitch.rotation.x = -Math.PI / 2; pitch.position.y = 0.006; pitch.receiveShadow = true;
  const rope = new T.Mesh(new T.TorusGeometry(ROPE, 0.09, 8, 200), stone(0xffffff));
  rope.rotation.x = Math.PI / 2; rope.position.y = 0.08;
  scene.add(pitch, rope);
  const wood = new T.MeshStandardMaterial({ color: 0xd99a5b, roughness: 0.6 });
  for (const z of [-10, 10]) for (const x of [-0.11, 0, 0.11]) {
    const stump = new T.Mesh(new T.CylinderGeometry(0.019, 0.019, 0.71, 12), wood);
    stump.position.set(x, 0.355, z); stump.castShadow = true; scene.add(stump);
  }
  // Real blades near whoever we are looking at. They wrap round as the camera moves on.
  const R = 6.5, blade = new T.BufferGeometry();
  blade.setAttribute('position', new T.Float32BufferAttribute([-0.0042, 0, 0, 0.0042, 0, 0, -0.003, 0.5, 0, 0.003, 0.5, 0, 0, 1, 0], 3));
  blade.setAttribute('normal', new T.Float32BufferAttribute(Array(5).fill([0, 1, 0]).flat(), 3));
  blade.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  const uniforms = { focus: { value: new T.Vector2() }, time: { value: 0 } };
  const material = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: T.DoubleSide });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 seed; uniform vec2 focus; uniform float time; varying vec3 vBlade; ${GRASS}`)
      .replace('#include <begin_vertex>', `
        vec2 at = mod(seed.xy - focus + ${R.toFixed(1)}, ${(R * 2).toFixed(1)}) - ${R.toFixed(1)};
        float near = 1. - smoothstep(${(R * 0.55).toFixed(2)}, ${R.toFixed(1)}, length(at));
        at += focus;
        float tall = (.026 + .03 * seed.z) * near;
        if (abs(at.x) < 1.58 && abs(at.y) < 11.1) tall = 0.;
        float turn = seed.w * 6.2832, c = cos(turn), s = sin(turn);
        vec3 transformed = vec3(position.x * c * near, position.y * tall, position.x * s * near);
        float sway = position.y * position.y * tall * (.55 * seed.w + .35 * sin(time * 1.7 + at.x * 1.3 + at.y * .9));
        transformed.x += sway * c + at.x; transformed.z += sway * s + at.y;
        vBlade = mown(at) * mix(.8, 1.4, position.y) * (.82 + .36 * seed.z);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBlade;').replace('#include <color_fragment>', 'diffuseColor.rgb = vBlade;');
  };
  const g = new T.InstancedBufferGeometry();
  g.index = blade.index; g.attributes = { ...blade.attributes };
  g.setAttribute('seed', new T.InstancedBufferAttribute(Float32Array.from({ length: blades * 4 }, (_, i) => (i % 4 < 2 ? rnd() * R * 2 : rnd())), 4));
  g.instanceCount = blades;
  const lawn = new T.Mesh(g, material);
  lawn.frustumCulled = false; lawn.receiveShadow = true;
  scene.add(lawn);
  return { ...uniforms, mesh: lawn };
}

// ---------- The commentary box ----------

function makeBox(scene) {
  const { floor, front, back } = BOX, wide = 14, high = 5.2;
  const box = new T.Group();
  const wood = new T.MeshStandardMaterial({ color: 0x2a2546, roughness: 0.62 }), dark = new T.MeshStandardMaterial({ color: 0x1b1930, roughness: 0.75 });
  const wall = new T.Mesh(wallWithArches(wide, high, 0.7, [
    { x: 0, points: archPoints(5.1, 1.55, 1.95, 9, 0.1, 40) },
    { x: -4.55, points: archPoints(3.1, 1.5, 1.35, 7, 0.12) }, { x: 4.55, points: archPoints(3.1, 1.5, 1.35, 7, 0.12) },
  ], 0.62), stone(0xe9d9d0));
  wall.position.set(0, floor, front);
  const slab = (w, h, d, x, y, z, m) => { const s = new T.Mesh(new T.BoxGeometry(w, h, d), m); s.position.set(x, y, z); s.castShadow = s.receiveShadow = true; box.add(s); return s; };
  const depth = back - front, mid = (front + back) / 2;
  slab(wide, 0.2, depth + 1.1, 0, floor - 0.1, mid, dark);
  slab(wide, 0.25, depth + 0.7, 0, floor + high + 0.1, mid, dark);
  for (const e of [1, -1]) slab(0.3, high, depth + 0.7, e * wide / 2, floor + high / 2, mid, wood);
  // The back wall: ribbed wood, and our name in lights
  const ribs = new T.InstancedMesh(new T.BoxGeometry(0.09, high, 0.07), wood, 78), at = new T.Object3D();
  for (let i = 0; i < 78; i++) { at.position.set((i - 38.5) * 0.18, floor + high / 2, back + 0.33); at.updateMatrix(); ribs.setMatrixAt(i, at.matrix); }
  box.add(ribs); slab(wide, high, 0.1, 0, floor + high / 2, back + 0.42, dark);
  const sign = painted(2048, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `400 190px "Tiro Devanagari Hindi", Georgia, serif`; g.fillText('Commentary Box', w / 2, h * 0.54); });
  const letters = new T.Mesh(new T.PlaneGeometry(4.6, 0.575), new T.MeshBasicMaterial({ map: sign, color: new T.Color(0xffd2a1).multiplyScalar(1.5), transparent: true, fog: false }));
  letters.position.set(0, floor + 2.42, back + 0.22); letters.rotation.y = Math.PI; box.add(letters);
  // Above the box, a dome like the others but larger
  const dome = new T.Mesh(new T.LatheGeometry([[5.4, 0], [5.5, 0.4], [4.6, 0.6], [4.5, 1.2], [4.1, 2.5], [3, 3.7], [1.6, 4.6], [0.5, 5.1], [0.22, 5.8], [0.3, 6.1], [0.05, 7.4], [0, 7.4]].map(p => new T.Vector2(...p)), 48), stone(0xf3e9e2));
  dome.position.set(0, floor + high + 0.2, mid);
  // The desk, curved round the two of them
  const desk = new T.Shape();
  desk.absarc(0, 3.2, 4.2, Math.PI * 1.5 - 0.62, Math.PI * 1.5 + 0.62, false);
  desk.absarc(0, 3.2, 3.42, Math.PI * 1.5 + 0.62, Math.PI * 1.5 - 0.62, true);
  const top = new T.Mesh(new T.ExtrudeGeometry(desk, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 40 }), new T.MeshPhysicalMaterial({ map: walnut(), roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.5 }));
  top.rotation.x = Math.PI / 2;
  // The front of the desk is a panel under its far edge, which leaves room for their legs.
  const panel = new T.Shape();
  panel.absarc(0, 3.2, 4.2, Math.PI * 1.5 - 0.62, Math.PI * 1.5 + 0.62, false);
  panel.absarc(0, 3.2, 3.84, Math.PI * 1.5 + 0.62, Math.PI * 1.5 - 0.62, true);
  const skirt = new T.Mesh(new T.ExtrudeGeometry(panel, { depth: 0.7, bevelEnabled: false, curveSegments: 40 }), wood);
  skirt.rotation.x = Math.PI / 2; skirt.scale.set(0.99, 0.99, 1);
  const deskAt = new T.Group();
  deskAt.add(top, skirt); skirt.position.y = -0.06;
  deskAt.position.set(0, floor + 0.76, front + 1.05 + 1.0);
  deskAt.scale.z = 1;
  top.castShadow = top.receiveShadow = true;
  const brass = new T.Mesh(new T.ExtrudeGeometry(panel, { depth: 0.018, bevelEnabled: false, curveSegments: 40 }), new T.MeshStandardMaterial({ color: 0xd8a05c, metalness: 0.9, roughness: 0.3 }));
  brass.rotation.x = Math.PI / 2; brass.position.y = -0.16; brass.scale.set(0.9925, 0.9925, 1);
  deskAt.add(brass);
  // Screens showing the score, and desk microphones
  const metal = new T.MeshStandardMaterial({ color: 0x6d7090, roughness: 0.35, metalness: 0.8 });
  const score = painted(640, 400, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#aebaf4'); sky.addColorStop(1, '#f3b07a');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = '#16172b'; g.fillRect(0, h * 0.72, w, h * 0.28);
    g.fillStyle = '#fff'; g.font = `600 64px ${SANS}`; g.textBaseline = 'middle'; g.fillText('9', 40, h * 0.865); g.font = `400 36px ${SANS}`; g.fillText('of 10', 92, h * 0.87);
    for (let i = 0; i < 10; i++) { g.fillStyle = i < 9 ? '#e2712a' : '#4a4d6b'; g.beginPath(); g.arc(250 + i * 36, h * 0.86, 12, 0, 7); g.fill(); }
  });
  for (const e of [1, -1]) {
    const screen = new T.Group();
    const face = new T.Mesh(new T.PlaneGeometry(0.62, 0.385), new T.MeshBasicMaterial({ map: score, color: 0xd8d8d8, fog: false })), shell = new T.Mesh(new T.BoxGeometry(0.65, 0.415, 0.03), dark);
    face.position.z = 0.017; screen.add(shell, face);
    (box.userData.screens ??= {})[e < 0 ? 'left' : 'right'] = face; // as the commentators see them
    const foot = new T.Mesh(new T.CylinderGeometry(0.02, 0.03, 0.2, 12), metal); foot.position.y = -0.25; screen.add(foot);
    screen.position.set(e * 1.86, floor + 1.09, front + 1.72); screen.rotation.set(-0.12, -e * 0.5, 0);
    box.add(screen);
    const path = new T.CatmullRomCurve3([[0, 0, 0], [0, 0.16, 0], [0, 0.27, 0.05], [0, 0.31, 0.16]].map(p => new T.Vector3(...p)));
    const mic = new T.Group();
    mic.add(new T.Mesh(new T.TubeGeometry(path, 24, 0.0055, 8), metal), new T.Mesh(new T.CylinderGeometry(0.05, 0.058, 0.025, 28), dark));
    const foam = new T.Mesh(new T.CapsuleGeometry(0.021, 0.045, 6, 16), new T.MeshStandardMaterial({ color: 0xe2712a, roughness: 0.95 }));
    foam.position.set(0, 0.315, 0.19); foam.rotation.x = 1.3; mic.add(foam);
    mic.position.set(e * 1.28, floor + 0.775, front + 1.42);
    box.add(mic);
    // A chair
    const chair = new T.Group();
    const seat = new T.Mesh(new T.CapsuleGeometry(0.2, 0.1, 6, 20), dark); seat.scale.set(1.15, 0.32, 1); seat.rotation.y = Math.PI / 2; seat.position.y = 0.39;
    const rest = new T.Shape(); rest.absarc(0, 0, 0.27, 0, Math.PI, false); rest.lineTo(-0.24, -0.16); rest.lineTo(0.24, -0.16);
    const cushion = new T.Mesh(new T.ExtrudeGeometry(rest, { depth: 0.035, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 4, curveSegments: 24 }), dark);
    cushion.position.set(0, 0.72, 0.235); cushion.rotation.x = 0.1; cushion.scale.set(0.86, 0.72, 1);
    const stem = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.42, 16), metal); stem.position.y = 0.14;
    const base = new T.Mesh(new T.LatheGeometry([[0.215, 0], [0.21, 0.01], [0.06, 0.022], [0.035, 0.04], [0, 0.045]].map(p => new T.Vector2(...p)), 40), metal); base.position.y = -0.08;
    const spine = new T.Mesh(new T.CapsuleGeometry(0.02, 0.26, 4, 12), dark); spine.position.set(0, 0.52, 0.262); spine.rotation.x = 0.1; spine.scale.x = 1.7;
    chair.add(seat, cushion, stem, base, spine);
    chair.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    chair.position.set(e * 0.86, floor + 0.08, BOX.seat);
    box.add(chair);
  }
  // Warm strips under the ceiling
  const strip = new T.MeshBasicMaterial({ color: new T.Color(0xffb877).multiplyScalar(1.7), fog: false });
  for (const z of [front + 1.2, front + 3.4]) { const s = new T.Mesh(new T.BoxGeometry(wide - 2, 0.03, 0.05), strip); s.position.set(0, floor + high - 0.03, z); box.add(s); }
  box.add(wall, dome, deskAt);
  scene.add(box);
  const lamp = new T.PointLight(0xffa766, 5, 9, 1.8);
  lamp.position.set(0, floor + 4.2, front + 4.2);
  scene.add(lamp);
  return box;
}

// Dark walnut for the desk: long wandering grain. One picture covers a square metre.
function walnut() {
  const wood = painted(1024, 1024, (g, w, h) => {
    g.fillStyle = '#4a2f22'; g.fillRect(0, 0, w, h);
    const roll = random(11);
    for (let i = 0; i < 420; i++) {
      const y = roll() * h, sway = 4 + roll() * 14, dark = roll() < 0.6;
      g.strokeStyle = dark ? `rgba(24,12,8,${0.08 + roll() * 0.25})` : `rgba(150,98,62,${0.05 + roll() * 0.14})`;
      g.lineWidth = 0.6 + roll() * 3.5;
      g.beginPath();
      for (let x = 0; x <= w; x += 32) g.lineTo(x, y + sway * Math.sin(x / w * 2 * Math.PI + i));
      g.stroke();
    }
  });
  wood.wrapS = wood.wrapT = T.RepeatWrapping;
  return wood;
}

// Sit someone at the desk, with their notes, a pen and a mug of tea.
export function takeSeat(scene, person, x) {
  person.group.position.set(x, BOX.floor, BOX.seat);
  person.group.rotation.y = Math.PI;
  const things = new T.Group(), inner = -Math.sign(x);
  const sheet = painted(420, 594, (g, w, h) => {
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#16172b'; g.font = `600 34px ${SANS}`; g.fillText('Squats today', 36, 66);
    g.fillStyle = '#8a8ca3';
    for (let i = 0; i < 15; i++) g.fillRect(36, 104 + i * 30, (w - 72) * [1, 0.86, 0.94, 0.6][i % 4], 6);
  });
  const paper = new T.MeshStandardMaterial({ map: sheet, roughness: 0.9 });
  for (const [dx, dz, turn] of [[0.012, 0.012, 0.16], [0, 0, 0.04]]) {
    const page = new T.Mesh(new T.BoxGeometry(0.21, 0.0012, 0.297), paper);
    page.position.set(dx, turn < 0.1 ? 0.0022 : 0.0008, -0.63 + dz); page.rotation.y = Math.PI + turn;
    things.add(page);
  }
  const ink = new T.MeshStandardMaterial({ color: 0x16172b, roughness: 0.35, metalness: 0.4 });
  const pen = new T.Mesh(new T.CapsuleGeometry(0.004, 0.13, 4, 12), ink);
  pen.rotation.set(Math.PI / 2, 0, 0.5); pen.position.set(0.02, 0.007, -0.7);
  const glaze = new T.MeshPhysicalMaterial({ color: 0xe9e2d6, roughness: 0.3, clearcoat: 0.6, side: T.DoubleSide });
  const mug = new T.Group();
  mug.add(new T.Mesh(new T.LatheGeometry([[0, 0], [0.034, 0], [0.038, 0.004], [0.04, 0.09], [0.037, 0.09], [0.035, 0.01]].map(p => new T.Vector2(...p)), 36), glaze));
  const tea = new T.Mesh(new T.CircleGeometry(0.037, 30), new T.MeshStandardMaterial({ color: 0x7a4422, roughness: 0.2 }));
  tea.rotation.x = -Math.PI / 2; tea.position.y = 0.076;
  const ear = new T.Mesh(new T.TorusGeometry(0.024, 0.005, 10, 24, Math.PI), glaze);
  ear.rotation.z = -Math.PI / 2; ear.position.set(0.039, 0.046, 0);
  mug.add(tea, ear);
  mug.position.set(inner * 0.3, 0, -0.68); mug.rotation.y = 0.6;
  things.add(pen, mug);
  things.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  things.position.set(x, BOX.floor + BOX.desk, BOX.seat);
  scene.add(person.group, things);
}

// ---------- Everything together ----------

export function makeGround(renderer, scene, { crowd = 4, blades = 110000, box = true } = {}) {
  const { sky, uniforms: air } = makeSky();
  scene.add(sky);
  scene.fog = new T.FogExp2(0xdfe4fb, 0.0062);
  // Reflections and soft light come from the same sky, over a grassy floor.
  const room = new T.Scene(), dome = sky.clone();
  dome.scale.setScalar(0.05);
  dome.material = sky.material.clone();
  dome.material.vertexShader = 'varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
  const floor = new T.Mesh(new T.CircleGeometry(20, 32), new T.MeshBasicMaterial({ color: 0xb5a48e }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.5;
  room.add(dome, floor);
  const maker = new T.PMREMGenerator(renderer);
  scene.environment = maker.fromScene(room, 0.02).texture;
  scene.environmentIntensity = 0.95;
  maker.dispose();

  const sun = new T.DirectionalLight(0xffb273, 4.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 60 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
  const bounce = new T.DirectionalLight(0xf3f0ff, 1.35); // light coming back off the stand behind the camera
  scene.add(sun, sun.target, bounce, bounce.target);

  makeStands(scene);
  makeArcade(scene, TOP);
  const people = makeCrowd(scene, crowd);
  const lawn = makeField(scene, blades);
  const screens = box ? makeBox(scene).userData.screens : null;

  const focus = new T.Vector3();
  const ground = {
    crowd: people, sun, bounce, focus, screens,
    // Where to keep the shadows sharp and the grass tall.
    look(at, from) {
      focus.copy(at);
      sun.target.position.set(at.x, Math.max(0, at.y - 0.8), at.z);
      sun.position.copy(sun.target.position).addScaledVector(new T.Vector3(SUN.x, 0.42, SUN.z).normalize(), 30);
      if (from) { bounce.target.position.copy(at); bounce.position.copy(from).add(new T.Vector3(2, 4, 0)); }
      lawn.focus.value.set(at.x, at.z);
      lawn.mesh.visible = !from || from.y < 6;
      const low = from ? T.MathUtils.smoothstep(from.y, 1.5, 7) : 1; // 0 when the camera is down on the grass
      people.uniforms.quiet.value = 0.55 * (1 - low);
      bounce.intensity = at.y > 10 ? 0.35 : mix(1.75, 1.3, low);
      // High above, the ground sinks into mist and leaves the crowd's drawing clear
      scene.fog.density = mix(0.0062, 0.021, from ? T.MathUtils.smoothstep(from.y, 22, 52) : 0);
    },
    tick(time, camera, height) {
      air.time.value = people.uniforms.time.value = lawn.time.value = time;
      people.uniforms.scale.value = height / (2 * Math.tan(camera.fov * Math.PI / 360));
      people.uniforms.fogDensity.value = scene.fog.density;
    },
  };
  ground.look(new T.Vector3(0, 0.8, 0), new T.Vector3(0, 1, 6));
  return ground;
}

// Shape the picture like the frame it sits in. The middle 1120 by 840 never changes, so the athlete
// keeps their size for the AI: a taller frame gets more sky and grass, a wider one more of the ground.
export function fitFrame(renderer, camera) {
  const { clientWidth, clientHeight } = renderer.domElement.parentElement ?? {};
  const shape = clientWidth && clientHeight ? clientWidth / clientHeight : 4 / 3;
  const width = Math.round(840 * Math.min(2.2, Math.max(4 / 3, shape)));
  const height = Math.round(1120 / Math.max(0.7, Math.min(4 / 3, shape)));
  const canvas = renderer.domElement;
  if (canvas.width === width && canvas.height === height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.fov = 2 * Math.atan(Math.tan(Math.PI / 12) * height / 840) * 180 / Math.PI; // 30 degrees at 840
  camera.updateProjectionMatrix();
}

export function makeRenderer(canvas, options) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', ...options });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  return renderer;
}
