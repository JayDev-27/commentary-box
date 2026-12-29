// The footer: a painted village ground under a live sky, drawn in small dithered squares.
// Our name sets behind the hills. The pointer plays with it: moving it brings the night on little by
// little, and once it is night, brings the morning back. It carries
// a lantern, rustles the leaves and sheds petals, or sparks at night. A click throws
// marigolds by day and fireworks by night, which gather into our logo before they fall.
// A finger that moves scrolls the page, so on a touch screen each tap also turns the day a quarter.
import { MARK } from './site.js';

const SQUARE = 2; // CSS pixels
const SHED = 16, BURSTS = 4, PETALS = 74; // clicks at once, and petals in each
const JOURNEY = 2600; // CSS pixels the pointer travels from full day to full night

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
const FRAGMENT = `precision highp float;
uniform vec2 size, pointer; uniform float time, night, px; uniform sampler2D land, name; uniform vec2 landSize;
uniform float hour; uniform vec3 shed[${SHED}], bursts[${BURSTS}], petals[${PETALS}]; // x, y and age in seconds; place in the logo, and 0 arch, 1 sun or 2 line
vec3 rainbow(float t) { return .56 + .44 * cos(6.2832 * (t + vec3(0., .36, .62))); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float cloud(vec2 p) { return .5 * noise(p) + .25 * noise(p * 2.1 + 9.) + .125 * noise(p * 4.3 + 3.) + .06 * noise(p * 9. + 1.); }
float bayer(vec2 a) { a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
float bayer8(vec2 a) { return bayer(.25 * a) * .0625 + bayer(.5 * a) * .25 + bayer(a); }
void main() {
  vec2 cell = floor(gl_FragCoord.xy), uv = cell / size;
  float aspect = size.x / size.y;
  vec2 near_ = (uv - pointer) * vec2(aspect, 1.);
  float lantern = exp(-dot(near_, near_) * 22.) * (.94 + .06 * sin(time * 7.) * sin(time * 4.3));
  // Sky, by the hour
  float early = smoothstep(.5, 0., hour), late = smoothstep(.5, 1., hour);
  vec3 low = mix(mix(vec3(.97, .74, .52), vec3(1., .66, .68), early), vec3(1., .5, .22), late);
  vec3 middle = mix(mix(vec3(.86, .88, .98), vec3(.98, .84, .92), early), vec3(.98, .68, .56), late);
  vec3 high = mix(mix(vec3(.6, .68, .95), vec3(.6, .84, .95), early), vec3(.46, .34, .76), late);
  vec3 day = mix(low, middle, smoothstep(.42, .7, uv.y));
  day = mix(day, high, smoothstep(.55, .95, uv.y));
  vec3 dark = mix(vec3(.24, .21, .47), vec3(.055, .06, .17), smoothstep(.42, .95, uv.y));
  float c = smoothstep(.42, .72, cloud(vec2(uv.x * aspect * 1.5 + time * .012, uv.y * 4.6)));
  day = mix(day, vec3(1., .95, .92), c * .62 * smoothstep(.45, .62, uv.y));
  dark = mix(dark, vec3(.2, .19, .4), c * .4);
  vec2 starAt = floor(cell / 3.); float star = step(.9965, hash(starAt)) * step(.55, uv.y);
  dark += star * (.45 + .5 * sin(time * 2. + hash(starAt + 4.) * 40.));
  // Northern lights at night, in colours the pointer picks
  float veil = noise(vec2(uv.x * 5. + time * .12, time * .1)) + .5 * noise(vec2(uv.x * 13. - time * .2, 4.));
  float drape = smoothstep(.55, .7, uv.y) * smoothstep(1.02, .72, uv.y - .1 * veil) * (.35 + .65 * noise(vec2(uv.x * 60., time * .4)));
  dark += rainbow(uv.y * .7 + .7) * drape * veil * .42;
  // The sun crosses the sky with the pointer; lowest at the ends of the day
  vec2 orb = vec2(mix(mix(.26, .74, hour), .72, night), mix(.72 - .62 * (hour - .5) * (hour - .5) * 1.4, .84, night));
  float d = length((uv - orb) * vec2(aspect, 1.));
  day += vec3(.1, .04, -.03) * smoothstep(.6, 0., d);
  day = mix(day, vec3(1., .93, .78), smoothstep(.058, .052, d));
  dark = mix(dark, vec3(.95, .93, .86), smoothstep(.047, .043, d)) + vec3(.1, .1, .2) * smoothstep(.4, 0., d);
  vec3 col = mix(day, dark, night);
  // Our name, fading as it sinks, and stepping back while petals hold the logo
  float held = 0.;
  for (int b = 0; b < ${BURSTS}; b++) held = max(held, smoothstep(0., .5, bursts[b].z) * smoothstep(3.8, 2.8, bursts[b].z));
  col = mix(col, mix(vec3(1.), vec3(.93, .92, 1.), night), texture2D(name, uv).a * smoothstep(.44, .58, uv.y) * (1. - .88 * held));
  // The painting covers the width, anchored to the ground
  float la = landSize.x / landSize.y;
  vec2 q = aspect > la ? vec2(uv.x, uv.y * la / aspect + (1. - la / aspect) * .62) : vec2((uv.x - .5) * aspect / la * 1.0 + .5, uv.y);
  if (aspect < la) { float k = max(aspect / la, .5); q = vec2((uv.x - .5) * k + .5, uv.y * k * la / aspect); }
  float sway = smoothstep(.45, .9, q.y) * (.0016 * sin(time * 1.3 + q.y * 22. + q.x * 9.) + .0032 * lantern * sin(time * 6. + q.y * 40.));
  vec4 g = q.y < 1. ? texture2D(land, vec2(q.x + sway, q.y)) : vec4(0.);
  vec3 lit = g.rgb / max(g.a, .001);
  vec3 noon = lit * mix(mix(vec3(1.), vec3(1.06, .97, 1.05), early), vec3(1.12, .84, .74), late);
  vec3 dusk = lit * vec3(.23, .25, .52) + vec3(.012, .012, .05);
  float lamp = smoothstep(.16, 0., length((q - vec2(.832, .41)) * vec2(la, 1.)));
  dusk += lit * vec3(1.2, .62, .22) * lamp * .9 + lit * vec3(1.05, .72, .36) * lantern * .8;
  noon *= 1. + vec3(.22, .15, .04) * lantern;
  col = mix(col, mix(noon, dusk, night), g.a);
  col += mix(vec3(.07, .045, .0), vec3(.13, .08, .03), night) * lantern;
  // Dither to a few steps of each colour
  float steps = 9.;
  col = floor(col * steps + bayer8(cell)) / steps;
  // What the pointer sheds on its way
  for (int i = 0; i < ${SHED}; i++) {
    float age = shed[i].z; if (age > 1.8) continue;
    float f = float(i), s = hash(vec2(f, 12.)), turn = age * (2. + 3. * s) + f;
    vec2 at = shed[i].xy + vec2((s - .5) * .12 * age + .012 * sin(age * 5. + f), .03 * age - (.1 + .06 * s) * age * age) / vec2(aspect, 1.);
    vec2 e = (uv - at) * vec2(aspect, 1.) * size.y;
    float r = (4.5 + 3. * s) / px * smoothstep(1.8, .9, age) * smoothstep(0., .1, age);
    vec2 k = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * e; k.y *= mix(1.8, 1., night);
    vec3 hue = mix(mix(vec3(.95, .42, .08), vec3(1., .74, .2), step(.5, s)), vec3(1., .86, .5), night);
    col = mix(col, hue, step(length(k), r * mix(1., .5, night)));
    col += night * hue * .35 * smoothstep(r * 3., 0., length(e));
  }
  // What a click throws: every petal flies to its place in our logo, waits there, then falls
  for (int b = 0; b < ${BURSTS}; b++) {
    float age = bursts[b].z; if (age > 4.) continue;
    vec2 to = (uv - bursts[b].xy) * vec2(aspect, 1.);
    if (abs(to.x) > .36 || to.y > .36) continue;
    for (int i = 0; i < ${PETALS}; i++) {
      float f = float(i) + float(b) * 31., s = hash(vec2(f, 5.)), kind = petals[i].z, fall = max(0., age - 2.5 - .3 * s);
      float out_ = 1. - exp(-age * (3. + 2.5 * s)) * cos(age * 5.), curl = 1.6 * exp(-age * 4.) * (s - .5);
      vec2 at = mat2(cos(curl), -sin(curl), sin(curl), cos(curl)) * petals[i].xy * out_;
      at += vec2(.05 * sin(fall * 3. + f) * fall, -(.25 + .3 * s) * fall * fall);
      vec2 e = (to - at) * size.y;
      float turn = age * 1.2 + f, r = (5.2 + 1.6 * s) / px * smoothstep(4., 3.3, age) * smoothstep(0., .12, age);
      vec2 k = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * e; k.y *= mix(1.35, 1., night);
      vec3 hue = kind > 1.5 ? vec3(1.) : kind > .5 ? vec3(.93, .36, .06) : mix(vec3(1., .77, .2), vec3(.72, .78, 1.), night);
      col = mix(col, hue, step(length(k), r * mix(1., .62, night)));
      col += night * hue * .3 * smoothstep(r * 2.4, 0., length(e));
    }
  }
  // Marigold petals by day, fireflies by night
  for (int i = 0; i < 34; i++) {
    float f = float(i), s = hash(vec2(f, 1.)), speed = .018 + .03 * hash(vec2(f, 2.));
    vec2 at = vec2(fract(hash(vec2(f, 3.)) + time * speed * .6), fract(hash(vec2(f, 4.)) - time * speed * (1. - .75 * night)));
    at += vec2(.02 * sin(time * (.5 + s) + f), .018 * cos(time * (.7 + s) + f * 2.));
    vec2 away = (at - pointer) * vec2(aspect, 1.); float near = exp(-dot(away, away) * 26.);
    at += normalize(away + 1e-4) * near * .13 / vec2(aspect, 1.);
    vec2 e = (uv - at) * vec2(aspect, 1.) * size.y;
    float turn = time * (.6 + s) + f, r = (3.2 + 3. * s) * 2. / px;
    e = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * e; e.y *= mix(1.7 + .6 * sin(time * 2. + f), 1., night);
    float in_ = step(length(e), mix(r, r * .42, night));
    float glow = night * (.5 + .5 * sin(time * 3. * (.5 + s) + f * 5.));
    col = mix(col, mix(mix(vec3(.93, .43, .1), vec3(.98, .7, .2), step(.5, s)), vec3(1., .93, .55), night), in_ * mix(1., glow, night));
    col += night * vec3(.5, .42, .12) * glow * .28 * smoothstep(r * 3.4, 0., length(e));
  }
  gl_FragColor = vec4(col, 1.);
}`;

// Our logo as places for petals: along the arch, over the sun, along the line. The centre is 0, 0.
function logoPetals() {
  const holder = document.createElement('div');
  holder.innerHTML = MARK;
  const arch = holder.querySelector('path'), sun = [13.5, 17.5], places = [];
  for (let i = 0; i < 44; i++) { const { x, y } = arch.getPointAtLength(arch.getTotalLength() * i / 44); places.push([x, y, 0]); }
  for (const [count, radius] of [[13, 5.6], [7, 2.8], [1, 0]]) {
    for (let i = 0; i < count; i++) places.push([sun[0] + radius * Math.cos(i / count * 2 * Math.PI), sun[1] + radius * Math.sin(i / count * 2 * Math.PI), 1]);
  }
  for (let i = 0; i < 9; i++) places.push([2.7 + 2.7 * i, 27, 2]);
  return new Float32Array(places.flatMap(([x, y, kind]) => [(x - 13.5) / 33 * 0.5, (16.5 - y) / 33 * 0.5, kind]));
}

export async function paint(foot) {
  const canvas = foot.querySelector('canvas'), button = foot.querySelector('.time');
  const gl = canvas.getContext('webgl', { antialias: false });
  if (!gl) return; // the sky colour behind it is enough
  const image = new Image();
  image.src = '/static/land.webp';
  await Promise.all([image.decode(), document.fonts.load('400 200px "Tiro Devanagari Hindi"', 'Commentary Box')]);
  const program = gl.createProgram();
  for (const [kind, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, code); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, 'p'));
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
  const u = name => gl.getUniformLocation(program, name);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const texture = (unit, source) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  };
  texture(0, image); texture(1, null);
  gl.uniform1i(u('land'), 0); gl.uniform1i(u('name'), 1); gl.uniform2f(u('landSize'), image.width, image.height); gl.uniform1f(u('px'), SQUARE);

  const at = { hour: u('hour'), bursts: u('bursts'), shed: u('shed') };
  gl.uniform3fv(u('petals'), logoPetals());
  const word = document.createElement('canvas');
  function resize() {
    const w = Math.round(foot.clientWidth / SQUARE), h = Math.round(foot.clientHeight / SQUARE);
    if (w === canvas.width && h === canvas.height) return;
    canvas.width = word.width = w; canvas.height = word.height = h;
    gl.viewport(0, 0, w, h); gl.uniform2f(u('size'), w, h);
    const c = word.getContext('2d'), lines = w < h * 1.1 ? ['Commentary', 'Box'] : ['Commentary Box'];
    let size = 100;
    const font = () => { c.font = `400 ${size}px "Tiro Devanagari Hindi", Georgia, serif`; };
    font();
    size *= w * (lines.length > 1 ? 0.86 : 0.5) / Math.max(...lines.map(l => c.measureText(l).width));
    font();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    lines.forEach((l, i) => c.fillText(l, w * (lines.length > 1 ? 0.5 : 0.47), h * (lines.length > 1 ? 0.2 : 0.38) + i * size * 0.86));
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, word);
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let night = 0, wanted = 0, way = 1, rest = 0, seen = false, last = 0; // way: 1 towards night, -1 towards morning
  const pointer = [-1, -1], goal = [-1, -1];
  const bursts = new Float32Array(BURSTS * 3).fill(9), shed = new Float32Array(SHED * 3).fill(9);
  let tide = 1, burst = 0, next = 0, walked = 0;
  const place = e => {
    const box = foot.getBoundingClientRect();
    return [(e.clientX - box.left) / box.width, 1 - (e.clientY - box.top) / box.height];
  };
  function follow(at) {
    goal.splice(0, 2, ...at);
    if (pointer[0] < 0) pointer.splice(0, 2, ...at);
  }
  // Moving the pointer turns the day. At either end it stays a moment, then runs the other way.
  function turn(distance) {
    const now = performance.now();
    if (still.matches || now < rest) return;
    wanted = Math.min(1, Math.max(0, wanted + way * distance / JOURNEY));
    if (wanted === (way > 0 ? 1 : 0)) { way = -way; rest = now + 1200; }
    label();
  }
  function label() {
    button.setAttribute('aria-pressed', String(wanted > 0.5));
    button.textContent = wanted > 0.5 ? 'Day match' : 'Night match';
  }
  let from = null, touch = false;
  foot.addEventListener('pointerdown', e => { touch = e.pointerType === 'touch'; });
  foot.addEventListener('pointermove', e => {
    if (from && !e.target.closest('.bar')) {
      const distance = Math.min(120, Math.hypot(e.clientX - from[0], e.clientY - from[1]));
      turn(distance);
      walked += distance;
      if (walked > 38 && !still.matches) { shed.set([...place(e), 0], next * 3); next = (next + 1) % SHED; walked = 0; }
    }
    from = [e.clientX, e.clientY];
    follow(place(e));
  });
  foot.addEventListener('pointerleave', () => { goal[1] = -1; from = null; });
  foot.addEventListener('click', e => {
    if (e.target.closest('.bar') || still.matches) return;
    const at = place(e);
    follow(at);
    if (touch) turn(JOURNEY / 4);
    bursts.set([...at, 0], burst * 3); burst = (burst + 1) % BURSTS;
  });
  function draw(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    night = still.matches ? wanted : night + (wanted - night) * (1 - Math.exp(-dt * 3));
    pointer.forEach((v, i) => { pointer[i] += (goal[i] - v) * (1 - Math.exp(-dt * 6)); });
    for (let i = 2; i < bursts.length; i += 3) bursts[i] += dt;
    for (let i = 2; i < shed.length; i += 3) shed[i] += dt;
    gl.uniform3fv(at.shed, shed);
    // Night comes by way of sunset, and morning by way of dawn
    const between = still.matches ? 0 : 4 * night * (1 - night);
    tide += ((wanted >= night ? 1 : 0) - tide) * (1 - Math.exp(-dt * 2));
    gl.uniform1f(at.hour, 0.5 + (tide - 0.5) * between); gl.uniform3fv(at.bursts, bursts);
    resize();
    gl.uniform1f(u('time'), still.matches ? 8 : now / 1000 % 1000); gl.uniform1f(u('night'), night); gl.uniform2f(u('pointer'), ...pointer);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (seen && !still.matches) requestAnimationFrame(draw);
  }
  button.hidden = false;
  button.addEventListener('click', () => {
    wanted = wanted > 0.5 ? 0 : 1; way = wanted ? -1 : 1; rest = performance.now() + 1200;
    label();
    if (still.matches) requestAnimationFrame(draw);
  });
  new IntersectionObserver(([entry]) => {
    const start = entry.isIntersecting && !seen;
    seen = entry.isIntersecting;
    if (start) requestAnimationFrame(now => { last = now; draw(now); });
  }).observe(foot);
  new ResizeObserver(() => requestAnimationFrame(draw)).observe(foot);
}
