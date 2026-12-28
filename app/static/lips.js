// Mouth shapes from the sound of a voice, in any language: nothing is known about the words.
//
// A vowel is a throat and mouth of a certain shape, and that shape rings at certain pitches,
// called formants. The first rises as the jaw opens; the second is high for a wide "ee" and
// low for a round "oo". Hissing ("s", "f") is high noise through nearly closed teeth, and the
// quiet moments between are lips meeting for "m", "b" and "p".
const RATE = 60; // shapes a second
const SIZE = 1024, ORDER = 12, VOICE = 11000; // the rate, in Hz, at which formants are looked for

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// Fast Fourier transform, in place.
function transform(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, half = len >> 1;
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + half;
      const x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
      re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
    }
  }
}

// The resonances of the mouth: fit a simple tube to the spectrum and read off its peaks, in Hz.
function formants(power, hertz) {
  const top = Math.min(power.length - 1, Math.round(VOICE / 2 / hertz)), r = new Float64Array(ORDER + 1);
  for (let k = 0; k <= ORDER; k++) for (let b = 1; b <= top; b++) {
    const lift = (b * hertz / 1000) ** 2 + 0.05; // voices lose power as they go up; put it back
    r[k] += power[b] * lift * Math.cos(Math.PI * k * b / top);
  }
  const a = new Float64Array(ORDER + 1); a[0] = 1;
  let error = r[0] * 1.0001 + 1e-12;
  for (let i = 1; i <= ORDER; i++) {
    let sum = r[i];
    for (let j = 1; j < i; j++) sum += a[j] * r[i - j];
    const k = -sum / error, old = a.slice();
    for (let j = 1; j < i; j++) a[j] = old[j] + k * old[i - j];
    a[i] = k; error *= 1 - k * k;
  }
  const at = [], N = 160;
  for (let n = 0; n <= N; n++) {
    let x = 0, y = 0;
    for (let j = 0; j <= ORDER; j++) { const w = Math.PI * n / N * j; x += a[j] * Math.cos(w); y -= a[j] * Math.sin(w); }
    at.push(1 / (x * x + y * y));
  }
  const peaks = [];
  for (let n = 1; n < N; n++) if (at[n] > at[n - 1] && at[n] >= at[n + 1]) peaks.push(n / N * VOICE / 2);
  const first = peaks.find(p => p > 230 && p < 1150) ?? 450;
  return [first, peaks.find(p => p > Math.max(780, first + 180) && p < 3100) ?? 1500];
}

const heard = new WeakMap(); // each clip is only worked out once

// Listen to a whole clip. Returns at(seconds) -> { jaw, part, wide }, the numbers face.js uses.
export function mouthShapes(clip) {
  if (!heard.has(clip)) heard.set(clip, listen(clip));
  return heard.get(clip);
}

function listen(clip) {
  const sound = clip.getChannelData(0), rate = clip.sampleRate, skip = Math.max(1, Math.floor(rate / 22000));
  const hertz = rate / skip / SIZE, frames = Math.ceil(clip.duration * RATE) + 1;
  const loud = new Float32Array(frames), hiss = new Float32Array(frames), one = new Float32Array(frames), two = new Float32Array(frames);
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE), power = new Float64Array(SIZE / 2);
  for (let f = 0; f < frames; f++) {
    const start = Math.round(f / RATE * rate) - SIZE * skip / 2;
    im.fill(0);
    for (let i = 0; i < SIZE; i++) re[i] = (sound[start + i * skip] ?? 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE));
    transform(re, im);
    let low = 0, high = 0;
    for (let b = 1; b < SIZE / 2; b++) {
      power[b] = re[b] * re[b] + im[b] * im[b];
      if (b * hertz < 3400) low += power[b]; else high += power[b];
    }
    loud[f] = Math.sqrt(low); hiss[f] = Math.sqrt(high);
    [one[f], two[f]] = low > 1e-6 ? formants(power, hertz) : [450, 1500];
  }
  // Compare with this voice's own loudest and usual sounds: everybody's throat is different.
  const ranked = (list, part) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * part)] || 1e-6;
  const peak = ranked(loud, 0.93), hissing = ranked(hiss, 0.97), voiced = [...loud.keys()].filter(f => loud[f] > peak * 0.25);
  const usual = (list, part) => ranked(voiced.map(f => list[f]), part);
  const [l1, h1, l2, h2] = [usual(one, 0.12), usual(one, 0.9), usual(two, 0.12), usual(two, 0.9)];
  const shapes = Array.from({ length: frames }, (_, f) => {
    const level = clamp(loud[f] / peak), sound_ = step(0.05, 0.32, level);
    const around = Math.max(...[-7, -4, 4, 7].map(d => loud[f + d] ?? 0)) / peak;
    const shut = step(0.42, 0.18, level / Math.max(around, 0.25)) * step(0.2, 0.5, around); // a dip between louder sounds: the lips meet
    const s = step(0.35, 0.8, hiss[f] / hissing) * step(0.75, 0.3, level);
    const open = 0.24 + 0.76 * step(l1 * 0.92, Math.max(h1, l1 + 150), one[f]);
    const spread = clamp((two[f] - l2) / Math.max(h2 - l2, 400)) * 2 - 1;
    return [
      Math.min(1, 1.35 * sound_ * open * (0.6 + 0.4 * level)) * (1 - shut) * (1 - 0.7 * s),
      Math.max(0.55 * sound_ * (1 - shut), 0.85 * s) - 0.5 * shut,
      sound_ * spread * (spread < 0 ? 0.95 * (1 - 0.8 * step(0.35, 0.8, open)) : 0.85) * (1 - 0.4 * shut) + 0.3 * s, // only a small mouth is a round one
    ];
  });
  // Muscles cannot jump: blend each shape with its neighbours.
  const soft = shapes.map((_, f) => [0, 1, 2].map(n => [[-2, 0.1], [-1, 0.24], [0, 0.32], [1, 0.24], [2, 0.1]].reduce((sum, [d, w]) => sum + w * (shapes[clamp(f + d, 0, frames - 1)][n]), 0)));
  const LEAD = 0.045; // lips get ready just before the sound
  return seconds => {
    const x = (seconds + LEAD) * RATE;
    if (!(x >= 0) || x >= frames - 1) return { jaw: 0, part: 0, wide: 0 };
    const f = Math.floor(x), t = x - f, [jaw, part, wide] = [0, 1, 2].map(n => soft[f][n] * (1 - t) + soft[f + 1][n] * t);
    return { jaw, part, wide };
  };
}
