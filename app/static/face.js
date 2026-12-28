// A face that moves: jaw, lips, teeth, tongue, eyelids, eyes and brows.
//
// head.js builds a still face from a picture. Here the graphics card pushes its points about.
// Everything is measured in pixels of the reference picture (x to the right, y down), so
// "the left corner of the mouth" is a place you can look up in people/man.jpg.

// Lips and eyes were measured with MediaPipe Face Landmarker. An eyelid runs between the two
// corners of the eye: [x, y, x, y], then three numbers for how it arches.
export const FACES = {
  man: {
    lips: [199.3, 582.7, 306.8, 580.3], middle: 251, chin: 679, brow: 402, ear: 1310,
    eyes: [
      { line: [153.1, 441.7, 215.3, 443.9], up: [-69.5, 64.8, -56], low: [56.9, -79.3, 43], iris: [180.8, 437.7, 14.2] },
      { line: [283.3, 443.3, 345.5, 439.9], up: [-66.1, 57.6, -54.2], low: [18.7, -7.8, 46.1], iris: [317.4, 436.2, 14.2] },
    ],
  },
  woman: {
    lips: [198.2, 600.6, 308.8, 600], middle: 253, chin: 695, brow: 404, ear: 1290,
    eyes: [
      { line: [153.8, 453.2, 217.9, 459.6], up: [-82.3, 79.3, -63.7], low: [67.3, -107.1, 62.5], iris: [182.5, 450.3, 14.3] },
      { line: [285.7, 458.6, 350.3, 451], up: [-74.4, 57.1, -55], low: [22.7, -27, 75.2], iris: [320, 448.8, 14.3] },
    ],
  },
};
export const JAW = 40; // how far the chin drops with the mouth wide open, in pixels

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, low = 0, high = 1) => Math.max(low, Math.min(high, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------- How the skin moves ----------

const UNIFORMS = `
  uniform vec4 mouth;   // jaw open, lips parted (or pressed, below 0), wide (or round, below 0), smile
  uniform vec4 brows;   // raised, frown, squint, strain
  uniform vec4 lipLine; uniform vec4 marks; // middle, chin, brow, metres per pixel`;

// How far a point moves, in pixels: right, down and forward. side: 0 above the lips, 1 below.
const MOVE = `
  vec3 moved(vec2 q, float side, float ahead) {
    vec3 d = vec3(0.);
    float centre = (lipLine.x + lipLine.z) * .5, wide = (lipLine.z - lipLine.x) * .5;
    float u = (q.x - centre) / wide, v = q.y - mix(lipLine.y, lipLine.w, clamp((u + 1.) * .5, 0., 1.));
    float open = pow(max(0., 1. - u * u), .62), e = u < 0. ? -1. : 1.;
    float up = max(-v, 0.), down = max(v, 0.);

    // The jaw swings down and back. Above the lips the skin only follows a little.
    float all = smoothstep(-80., 84., v);
    float w = side > .5 ? mix(all, 1., open * exp(-down / 50.)) : all * (1. - open * exp(-up / 34.));
    w *= mix(1., smoothstep(96., 150., ahead), smoothstep(marks.y - 34., marks.y + 4., q.y));
    w *= 1. - smoothstep(marks.y + 12., marks.y + 48., q.y);
    float drop = ${JAW.toFixed(1)} * mouth.x;
    d += vec3(-e * abs(u) * 3.5 * mouth.x * exp(-v * v / 1600.) * min(1., abs(u)), drop, -drop * .34) * vec3(1., w, w);

    // Lips part, or press together.
    float close = exp(-abs(v) / 17.);
    d.y += mouth.y * (side > .5 ? 7. : -6.) * open * close * step(0., mouth.y);
    d.y += mouth.x * (side > .5 ? 3. : -4.) * open * close;
    d.y += min(mouth.y, 0.) * v * .3 * exp(-abs(v) / 26.) * step(abs(u), 1.3);
    d.z += min(mouth.y, 0.) * 4. * open * close;

    // Wide for "ee", round and forward for "oo".
    float ring = exp(-pow(abs(u) / 1.55, 4.)) * exp(-v * v / 2100.);
    d.x += (mouth.z > 0. ? 7.5 : 17.) * mouth.z * u * ring;
    d.z += (mouth.z > 0. ? -3. * abs(u) : -10. * (1. - .5 * u * u)) * mouth.z * ring;
    d.y += max(-mouth.z, 0.) * (side > .5 ? 3. : -3.) * open * exp(-abs(v) / 24.);

    // A smile lifts the corners of the mouth and pushes the cheeks up.
    float corner = exp(-pow((abs(u) - 1.08) / .46, 2.) - v * v / 900.);
    d += mouth.w * corner * vec3(e * 9., -10., -4.);
    float far = abs(q.x - marks.x), cheek = exp(-pow((far - 86.) / 34., 2.) - pow((v + 62.) / 27., 2.));
    d += (mouth.w * vec3(e * 2., -8., 6.) + brows.z * vec3(0., -5., 2.)) * cheek;

    // Brows up, or drawn together and down.
    float b = q.y - marks.z;
    float arch = exp(-pow((far - 78.) / 48., 2.) - pow(b / (b < 0. ? 46. : 19.), 2.));
    d.y -= 14. * brows.x * arch;
    float knot = exp(-pow((far - 40.) / 24., 2.) - pow(b / (b < 0. ? 26. : 19.), 2.));
    d += brows.y * knot * vec3(-e * 7. * smoothstep(0., 14., far), 9., 2.5);

    // Strain: the nose wrinkles and the upper lip pulls off the teeth.
    float wing = exp(-pow((far - 40.) / 20., 2.) - pow((v + 58.) / 20., 2.));
    d += brows.w * wing * vec3(e * 4., -6., 0.);
    d.y += brows.w * open * close * (side > .5 ? 3. : -5.);
    return d * smoothstep(-20., 45., ahead);
  }`;

export const vertexFace = shader => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec4 face; uniform float earAt; varying vec4 vFace; varying float vAhead;
      ${UNIFORMS} ${MOVE}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float ahead = (position.z - earAt) / marks.w;
      vec3 go = moved(face.xy, face.z, ahead);
      { // turn the surface with it
        vec3 dx = (moved(face.xy + vec2(3., 0.), face.z, ahead) - go) / 3., dy = (moved(face.xy + vec2(0., 3.), face.z, ahead) - go) / 3.;
        vec3 n = vec3(-objectNormal.x, -objectNormal.y, objectNormal.z);
        n = normalize(n - .7 * vec3(dot(dx, n), dot(dy, n), 0.));
        objectNormal = vec3(-n.x, -n.y, n.z);
      }`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += vec3(-go.x, -go.y, go.z) * marks.w;
      vFace = face; vAhead = ahead;`);
};

// ---------- What the skin looks like as it moves ----------

export const PIXELS = `
  uniform vec4 mouth; uniform vec4 brows; uniform vec4 lipLine; uniform vec4 marks;
  uniform vec4 eyeLine[2]; uniform vec3 lidUp[2]; uniform vec3 lidLow[2]; uniform vec3 iris[2];
  uniform vec3 gaze; // across, down, shut
  varying vec4 vFace; varying float vAhead;
  vec3 picture(vec2 q, vec2 gx, vec2 gy) { return textureGrad(map, vec2(q.x / 1040., 1. - (q.y - 140.) / 720.), gx, gy).rgb; }
  float lid(vec4 a, vec3 c, float t) { return mix(a.y, a.w, t) + t * (1. - t) * (c.x + t * (c.y + t * c.z)); }

  // Eyelids slide over an eyeball that can turn. Returns how wet this point is.
  float eye(int i, vec2 q, vec2 gx, vec2 gy, inout vec3 c) {
    vec4 a = eyeLine[i]; vec3 I = iris[i];
    float t = (q.x - a.x) / (a.z - a.x);
    if (t < 0. || t > 1. || abs(q.y - I.y) > 48.) return 0.;
    float U = lid(a, lidUp[i], t), D = lid(a, lidLow[i], t), H = max(D - U, .01);
    float shut = clamp(gaze.z + .26 * brows.z + .3 * max(gaze.y, 0.) * (1. - gaze.z) - .12 * brows.x, -.1, 1.);
    float Uc = mix(U, D - .6, shut), Dc = D - H * (.1 * max(shut, 0.) + .16 * brows.z);
    float top = U - 19., base = D + 15.;
    if (q.y > top && q.y < Uc) { // the lashes stay at the edge; the skin above them stretches
      float y = q.y > Uc - 4. ? U - (Uc - q.y) : mix(top, U - 4., (q.y - top) / max(Uc - 4. - top, .1));
      c = picture(vec2(q.x, y), gx, gy);
      c *= 1. - .16 * smoothstep(.3, 1., shut) * smoothstep(5., 0., abs(q.y - mix(top, Uc, .45)));
      return 0.;
    }
    if (q.y > Dc && q.y < base) { c = picture(vec2(q.x, mix(D, base, (q.y - Dc) / (base - Dc))), gx, gy); return 0.; }
    if (q.y < Uc || q.y > Dc) return 0.;
    vec2 at = I.xy + gaze.xy * vec2(9.5, 5.), off = q - at;
    float was = length(q - I.xy) / I.z, r = length(off) / I.z;
    // The white of the eye, taken from beside the iris in the picture
    vec3 white = picture(I.xy + vec2((q.x < I.x ? -1. : 1.) * I.z * 1.42, 1.5), gx, gy);
    white *= mix(.62, 1., smoothstep(0., .2, t) * smoothstep(1., .8, t));
    c = mix(white, c, smoothstep(1.12, 1.36, was) * smoothstep(-1., 1.5, q.y - U));
    vec2 p = I.xy + off;
    float tp = (p.x - a.x) / (a.z - a.x), Up = lid(a, lidUp[i], tp) + 3.5;
    if (p.y < Up) p.y = max(Up, 2. * I.y - p.y); // the lid hides the top of the iris, so mirror the bottom
    c = mix(picture(p, gx, gy), c, smoothstep(.9, 1.06, r));
    c *= mix(.5, 1., smoothstep(-.5, 5.5, q.y - Uc));
    return 1.;
  }

  // Lines that appear when the face folds.
  float folds(vec2 q) {
    float far = abs(q.x - marks.x), y = q.y - (lipLine.y + lipLine.w) * .5, b = q.y - marks.z;
    vec2 a = vec2(47., -56.), z = vec2(75., 4.), p = vec2(far, y);
    float t = clamp(dot(p - a, z - a) / dot(z - a, z - a), 0., 1.);
    float line = exp(-pow(length(p - mix(a, z, t) - vec2(5. * sin(t * 3.14), 0.)) / 3.6, 2.)) * sin(t * 2.6 + .3);
    float dark = line * (.42 * mouth.w + .4 * brows.w + .12 * mouth.x + .16 * max(mouth.z, 0.));
    float forehead = smoothstep(-84., -62., b) * smoothstep(-14., -28., b) * smoothstep(104., 60., far);
    dark += .2 * brows.x * forehead * pow(.5 + .5 * sin(b * .42 + .5 * sin(q.x * .05)), 6.);
    dark += .34 * brows.y * exp(-pow((far - 13. - .1 * b) / 2.6, 2.) - pow((b - 2.) / 15., 2.));
    dark += .22 * brows.w * exp(-pow((b - 38.) / 3., 2.) - pow(far / 17., 2.)); // across the bridge of the nose
    return dark;
  }`;

// ---------- Inside the mouth ----------

// Two rows of teeth, a tongue and the dark behind them. depthAt(px) is how far the lips stand out.
export function buildMouth(who, shape, depthAt, T) {
  const F = FACES[who], { s, height, depth, P } = shape, [x0, y0, x1, y1] = F.lips;
  const middle = (x0 + x1) / 2, lip = (y0 + y1) / 2, half = (x1 - x0) / 2, out = depthAt(middle, lip) - 13;
  const position = [], color = [], index = [], jaw = [];
  const put = (x, y, z, c, low) => { // x and y in pixels from the middle of the lips, z in pixels from the ear
    position.push(P.middle * s - (middle + x) * s, height(lip + y), depth(P.ear - z));
    color.push(...c); jaw.push(low);
  };
  const sheet = (columns, rows, point) => {
    const start = position.length / 3, w = columns + 1;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
      point(i / columns, j / rows);
      if (i && j) { const o = start + j * w + i; index.push(o - w - 1, o - 1, o - w, o - w, o - 1, o); }
    }
  };
  // Teeth, from the middle outwards: [width, how much longer than its neighbours]
  const row = (sizes, top, long, back, low) => {
    const edges = [0];
    for (const [w] of sizes) edges.push(edges.at(-1) + w);
    const reach = edges.at(-1), N = 6;
    sheet(sizes.length * 2 * N, 9, (u, v) => {
      const a = (u * 2 - 1) * reach, d = Math.min(Math.abs(a), reach - 1e-4), k = edges.findIndex(e => e > d) - 1;
      const f = (d - edges[k]) / sizes[k][0], gap = Math.min(f, 1 - f); // 0 between two teeth
      const round = smooth(0, 0.3, gap), y = top + (long + sizes[k][1]) * v * (low ? 1 : 1 - 0.07 * (1 - round) * v);
      const x = Math.sign(a) * half * 0.98 * Math.sin(d / reach * 1.5), z = out - back - 0.0165 * x * x;
      const gum = low ? smooth(0.72, 0.86, v) : smooth(0.3, 0.16, v + 0.1 * round);
      const tone = 0.8 + 0.2 * round, shade = 1 - 0.55 * smooth(0.25, 1, Math.abs(x) / half);
      const tooth = [0.56, 0.5, 0.41].map(c => c * tone * shade), flesh = [0.42, 0.13, 0.12].map(c => c * shade);
      put(x, y, z + 1.6 * round * Math.sin(Math.PI * Math.min(1, v + 0.2)), tooth.map((c, n) => mix(c, flesh[n], gum)), low);
    });
  };
  row([[9, 0], [7.4, -1.4], [8.4, -0.2], [7.5, -1.6], [7.4, -2.2], [10, -3]], -17, 23, 0, 0);
  row([[6, 0], [6.4, 0], [7.2, 0.4], [7.4, -0.6], [7.4, -1], [10, -1.6]], -2, 22, 5, 1);
  // The tongue lies behind the lower teeth, with a groove down the middle.
  sheet(16, 14, (u, v) => {
    const x = (u * 2 - 1), z = v * 46, narrow = Math.sqrt(1 - (1 - v * 0.62) ** 6);
    const y = 9 - 6 * Math.sin(Math.min(1, v * 1.5) * Math.PI / 2) + 7 * x * x + 1.4 * Math.exp(-((x / 0.12) ** 2));
    const c = mix(1, 0.42, v);
    put(x * 27 * narrow, y, out - 11 - z, [0.5 * c, 0.17 * c, 0.17 * c], 0.92);
  });
  // The back of the mouth: a dark bag, wide enough that nothing shows past it.
  const top = position.length / 3;
  sheet(20, 12, (u, v) => {
    const a = (u - 0.5) * Math.PI, b = (v - 0.5) * Math.PI;
    put(Math.sin(a) * half * 1.02, Math.sin(b) * 22 + (v > 0.5 ? 6 : 0), out - 8 - 0.012 * (Math.sin(a) * half) ** 2 - Math.cos(a) * Math.cos(b) * 52, [0.03, 0.006, 0.005], smooth(0.3, 0.8, v));
  });
  const g = new T.BufferGeometry(), count = position.length / 3;
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  g.setAttribute('jaw', new T.Float32BufferAttribute(jaw, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return { geometry: g, count, bag: top };
}

export function mouthMaterial(feelings, T) {
  const material = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, side: T.DoubleSide, specularIntensity: 0.4, envMapIntensity: 0.4 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, feelings);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        attribute float jaw; uniform vec4 mouth; uniform vec4 marks; varying float vLit;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float drop = ${JAW.toFixed(1)} * mouth.x * marks.w;
        transformed += vec3(0., -drop, -drop * .34) * jaw;
        transformed.x *= 1. + .1 * min(mouth.z, 0.); // round lips would let the corners through
        vLit = .3 + .7 * smoothstep(0., .45, mouth.x + .35 * mouth.y);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vLit;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(1., roughnessFactor, smoothstep(.02, .2, diffuseColor.r));')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= smoothstep(.02, .3, diffuseColor.r) * .5;');
  };
  material.customProgramCacheKey = () => 'mouth';
  return material;
}

// ---------- Feelings ----------

export const CALM = { jaw: 0, part: 0, wide: 0, smile: 0, raise: 0, frown: 0, squint: 0, strain: 0, look: [0, 0], sweat: 0, flush: 0 };
const QUICK = { jaw: 34, part: 34, wide: 22 }; // the rest change slowly, like a mood

export function makeFace(who, scale, T, chance = Math.random) {
  const F = FACES[who], v4 = a => new T.Vector4(...a), v3 = a => new T.Vector3(...a);
  const uniforms = {
    mouth: { value: new T.Vector4() }, brows: { value: new T.Vector4() }, gaze: { value: new T.Vector3() },
    sweat: { value: new T.Vector3() }, // how wet, how flushed, and a clock for the drops that run
    lipLine: { value: v4(F.lips) }, marks: { value: v4([F.middle, F.chin, F.brow, scale]) },
    eyeLine: { value: F.eyes.map(e => v4(e.line)) }, lidUp: { value: F.eyes.map(e => v3(e.up)) },
    lidLow: { value: F.eyes.map(e => v3(e.low)) }, iris: { value: F.eyes.map(e => v3(e.iris)) },
  };
  const now = { ...CALM, look: [0, 0] };
  let blink = 1 + chance() * 3, lids = 0, dart = 0, eyes = [0, 0], from = [0, 0], clock = chance() * 50;
  function show() {
    uniforms.mouth.value.set(now.jaw, now.part, now.wide, now.smile);
    uniforms.brows.value.set(now.raise, now.frown, now.squint, now.strain);
    uniforms.gaze.value.set(clamp(now.look[0] + eyes[0], -1, 1), clamp(now.look[1] + eyes[1], -1, 1), lids);
    uniforms.sweat.value.set(now.sweat, now.flush, clock);
  }
  return {
    uniforms, now,
    // want: any of the numbers in CALM. look is where the eyes turn, across and down, from -1 to 1.
    update(dt, want = {}) {
      clock += dt;
      for (const key in CALM) {
        const goal = want[key] ?? CALM[key];
        if (key === 'look') { const k = 1 - Math.exp(-dt * 16); goal.forEach((g, i) => { now.look[i] += (g - now.look[i]) * k; }); }
        else now[key] += (goal - now[key]) * (1 - Math.exp(-dt * (QUICK[key] ?? 7)));
      }
      blink -= dt;
      if (blink < -0.2) blink = chance() < 0.16 ? 0.12 : 1.6 + chance() * 3.6; // now and then twice in a row
      lids = blink < 0 ? Math.sin(Math.PI * clamp(-blink / 0.2) ** 0.7) : 0;
      dart -= dt;
      if (dart < 0) { dart = 0.5 + chance() * 1.9; from = [(chance() - 0.5) * 0.24, (chance() - 0.5) * 0.14]; } // eyes are never quite still
      eyes = eyes.map((e, i) => mix(e, from[i], 1 - Math.exp(-dt * 40)));
      show();
    },
    // Hold one expression, for pictures and tests.
    hold(want = {}, shut = 0) { Object.assign(now, CALM, want); eyes = [0, 0]; lids = shut; show(); },
  };
}
