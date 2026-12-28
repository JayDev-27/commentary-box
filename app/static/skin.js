// Close-up detail for skin and cloth, worked out by the graphics card for each pixel: pores,
// drops of sweat, damp shine, woven thread, creases and sweat patches. From far away, where a
// detail would be smaller than a pixel, it fades into an even shine instead of flickering.
//
// Places are where the point is on the body standing still, in metres, so details stay put.

const NOISE = `
  float toss(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  vec3 toss3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  float cloud(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(toss(i), toss(i + vec3(1,0,0)), f.x), mix(toss(i + vec3(0,1,0)), toss(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(toss(i + vec3(0,0,1)), toss(i + vec3(1,0,1)), f.x), mix(toss(i + vec3(0,1,1)), toss(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  // Tilt the surface as if it had these heights here, one pixel right and one pixel up, in metres.
  vec3 bumped(vec3 n, float h, float hx, float hy) {
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1) * (gl_FrontFacing ? 1. : -1.);
    vec3 grad = sign(det) * ((hx - h) * r1 + (hy - h) * r2);
    return normalize(abs(det) * n - grad);
  }`;

const VERTEX = shader => {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
};

const SKIN = `
  uniform vec3 sweat; // how wet, how flushed, a clock
  varying vec3 vRest;
  ${NOISE}
  // Drops standing on the skin. Each small cube of space may hold one.
  float drops(vec3 p, float size, float many) {
    p /= size;
    vec3 c = floor(p - .5); float h = 0.;
    for (int i = 0; i < 8; i++) {
      vec3 k = c + vec3(i & 1, i >> 1 & 1, i >> 2);
      vec3 r = toss3(k);
      if (r.z > many) continue;
      float big = mix(.09, .3, r.x * r.x * r.x);
      vec3 q = p - k - .5 - (toss3(k + 7.) - .5) * .6;
      q.y *= .82;
      h = max(h, big * sqrt(max(0., 1. - dot(q, q) / (big * big))));
    }
    return h * size * .36;
  }
  // Drops that have grown heavy and run down, leaving a wet line. x is how high, y how wet.
  vec2 trickle(vec3 p) {
    if (abs(p.x) > .13) return vec2(0.);
    float a = atan(p.x, p.z + .05) * 13., c = floor(a);
    vec3 r = toss3(vec3(c, 3., 9.));
    if (r.z > .75 * sweat.x) return vec2(0.);
    float fall = fract(sweat.z * mix(.045, .1, r.x) + r.y), head = mix(1.78, 1.2, fall * fall);
    float off = (fract(a) - .5 - .22 * sin(p.y * 38. + r.x * 20.)) / 13. * .1;
    float line = smoothstep(.0013, .0005, abs(off)) * smoothstep(head - .001, head + .003, p.y) * smoothstep(head + .11, head + .02, p.y);
    float d = 1. - dot(vec2(off, p.y - head) / vec2(.0019, .0028), vec2(off, p.y - head) / vec2(.0019, .0028));
    return vec2(max(line * .00022, .0011 * sqrt(max(d, 0.))), max(line, step(0., d)));
  }
  // Veins on the arms, which stand out more as the set goes on. PUMP is 0 where there are none.
  float veins(vec3 p) {
    float arm = PUMP * smoothstep(ARM, ARM + .06, abs(p.x));
    if (arm <= 0.) return 0.;
    vec3 q = vec3(p.x + p.y * .55, p.y * .3, p.z) * 21.;
    float n = abs(cloud(q + .8 * cloud(q * 1.7)) - .5), m = abs(cloud(q * 1.9 + 5.) - .5);
    return arm * (.35 + .65 * sweat.x) * (.0007 * smoothstep(.07, .0, n) + .0004 * smoothstep(.07, .0, m)) * smoothstep(.35, .6, cloud(p * 14.));
  }
  float rough(vec3 p, float px, float wet) { // height of the surface, in metres
    float h = px < .004 ? veins(p) * smoothstep(.004, .002, px) : 0.;
    if (px < .0011) h += (.00011 * cloud(p * 900.) + .00012 * cloud(p * vec3(330., 420., 330.))) * smoothstep(.0011, .0003, px);
    if (wet > .02 && px < .0016) h += (drops(p, .0074, .5 * wet) + drops(p + 3., .0036, .7 * wet)) * smoothstep(.0013, .0006, px) + trickle(p).x;
    return h;
  }`;

// feelings: the person's own numbers from face.js. where: GLSL for how much of the sweat shows here.
// arm: how far out the arms begin, and how much their veins show.
export function skinned(shader, feelings, where = '1.', arm = [9, 0]) {
  shader.uniforms.sweat = feelings.sweat;
  VERTEX(shader);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n#define ARM ${arm[0].toFixed(3)}\n#define PUMP ${arm[1].toFixed(2)}\n${SKIN}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float px = length(fwidth(vRest)) * .7, bare = ${where};
      float patch_ = cloud(vRest * 34.) * .6 + cloud(vRest * 90.) * .4;
      float wet = sweat.x * bare * smoothstep(.12, .62, patch_ + .35 * sweat.x);
      vec3 rx = dFdx(vRest), ry = dFdy(vRest);
      float h0 = rough(vRest, px, wet);
      // Blood under the skin, freckles and uneven tone
      float tone_ = cloud(vRest * 55.) * .5 + cloud(vRest * 160.) * .3 + cloud(vRest * 520.) * .2 - .5;
      diffuseColor.rgb *= mix(vec3(1.), vec3(1. + .10 * tone_, 1. + .19 * tone_, 1. + .2 * tone_), bare);
      diffuseColor.rgb *= mix(vec3(1.), vec3(1.05, .8, .78), sweat.y * bare * (.45 + .55 * patch_));
      diffuseColor.rgb *= 1. - .13 * wet;`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      float bead = smoothstep(.0002, .0005, h0 * step(.02, wet));
      roughnessFactor = mix(roughnessFactor + .1 * (cloud(vRest * 230.) - .5), .27, .85 * wet);
      roughnessFactor = mix(roughnessFactor, .07, bead);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (px < .004) normal = bumped(normal, h0, rough(vRest + rx, px, wet), rough(vRest + ry, px, wet));`);
}

// ---------- Cloth ----------

// Each kind of cloth: how it is woven, how deeply it creases, and where sweat comes through.
export const CLOTH = {
  knit: { size: 0.0021, thread: 0.00016, crease: 0.0016 }, // a sports vest, with rows of tiny holes
  fine: { size: 0.0011, thread: 0.00005, crease: 0.0011 }, // leggings and shorts
  twill: { size: 0.0017, thread: 0.0001, crease: 0.0007 }, // a wool jacket: diagonal ribs
  plain: { size: 0.0011, thread: 0.00005, crease: 0.0005 },
};

export function woven(shader, kind, feelings, shows) {
  const { size, thread, crease } = CLOTH[kind], f = x => x.toFixed(6);
  shader.uniforms.sweat = feelings.sweat;
  VERTEX(shader);
  const weave = {
    knit: 'float w = sin(q.x * 6.283) * sin(q.y * 6.283 + 3.14 * floor(q.x)); return .5 + .5 * w;',
    twill: 'return .5 + .5 * sin((q.x + q.y) * 6.283);',
  }[kind] ?? 'return .5 + .25 * (sin(q.x * 6.283) + sin(q.y * 6.283));';
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      uniform vec3 sweat; varying vec3 vRest;
      ${NOISE}
      float threads(vec3 p) { vec2 q = vec2(atan(p.x, p.z + .001) * .13 + p.x * .35, p.y) / ${f(size)}; ${weave} }
      float ridge(vec3 p) { float n = cloud(p); return 1. - abs(n * 2. - 1.); }
      float drape(vec3 p) { // soft folds that run down and across the body
        vec3 q = vec3(p.x * 16. + p.y * 7., p.y * 7. - abs(p.x) * 9., p.z * 16.);
        float big = ridge(q + 1.4 * cloud(p * 9.)), small = ridge(q * 2.3 + 9.);
        return ${f(crease)} * (big * big * 1.6 + small * small * .5);
      }
      float cloth(vec3 p, float px) { return drape(p) + ${f(thread)} * threads(p) * smoothstep(${f(size * 0.42)}, ${f(size * 0.16)}, px); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float px = length(fwidth(vRest)) * .7;
      vec3 rx = dFdx(vRest), ry = dFdy(vRest);
      float h0 = cloth(vRest, px), fibre = threads(vRest);
      diffuseColor.rgb *= mix(1., mix(${kind === 'knit' ? '.62' : '.84'}, 1.08, fibre), smoothstep(${f(size * 0.42)}, ${f(size * 0.16)}, px));
      diffuseColor.rgb *= .93 + .14 * smoothstep(.0, 1., h0 / ${f(crease * 2.1 + thread)});
      float damp = ${shows ? `smoothstep(.42, .6, sweat.x * (${shows}) + .34 * cloud(vRest * 13.) + .1 * cloud(vRest * 60.) - .06)` : '0.'};
      diffuseColor.rgb *= 1. - .48 * damp;`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .7, damp);')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = bumped(normal, h0, cloth(vRest + rx, px), cloth(vRest + ry, px));`);
}
