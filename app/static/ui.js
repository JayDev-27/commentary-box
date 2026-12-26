// Everything the player sees. app.js decides what happens and calls these.
// Restyle freely: keep these function names and app.js keeps working.

import { DOWN, PARTIAL } from './reps.js';

const $ = id => document.getElementById(id);

export const controls = {
  form: $('controls'), language: $('language'), count: $('count'), go: $('go'), talk: $('talk'),
  player: $('player'), plan: $('plan'), planFile: $('plan-file'), speed: $('sim-speed'), depth: $('sim-depth'),
};
export const camera = $('camera');
export const simulator = $('simulator');

// The three player cards stand in for the player menu, which app.js reads.
const cards = [...document.querySelectorAll('#players input')];
const showPlayer = () => cards.forEach(card => { card.checked = card.value === controls.player.value; });
for (const card of cards) {
  card.addEventListener('change', () => {
    controls.player.value = card.value;
    controls.player.dispatchEvent(new Event('change'));
  });
}

export function setup({ languages, targets }) {
  controls.language.replaceChildren(
    ...Object.entries(languages).map(([code, name]) => new Option(name, code)));
  controls.count.replaceChildren(...targets.map(n => new Option(n, n)));
  // Only accept presets available in this build of the arena.
  const preset = new URLSearchParams(location.search);
  for (const [key, select] of [['player', controls.player], ['reps', controls.count], ['lang', controls.language]]) {
    const value = preset.get(key);
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
}

// state: 'idle' | 'loading' | 'playing' | 'done'
export function setState(state) {
  $('stage').dataset.state = state;
  const busy = state === 'loading' || state === 'playing';
  showPlayer();
  for (const el of [...cards, controls.player, controls.plan, controls.language, controls.count, controls.talk]) el.disabled = busy;
  controls.go.disabled = state === 'loading';
  controls.go.textContent = { idle: 'Start set', loading: 'Getting ready…', playing: 'Stop', done: 'Go again' }[state];
}

export function setTalking(on) {
  controls.talk.textContent = on ? 'Done talking' : 'Say it instead';
}

export function setReps(count, target) {
  const reps = $('reps'), balls = $('balls');
  const more = count > Number(reps.textContent);
  reps.textContent = count;
  reps.classList.remove('up');
  void reps.offsetWidth; // restart the animation
  reps.classList.toggle('up', more);
  if (balls.children.length !== Number(target)) {
    balls.replaceChildren(...Array.from({ length: target }, () => document.createElement('li')));
  }
  [...balls.children].forEach((ball, n) => {
    ball.className = n < count ? 'in' : '';
    if (more && n === count - 1) ball.classList.add('new');
  });
  $('target').textContent = `of ${target}`;
}

// The commentator's current line. id is the moment: start, rep_5, shallow, idle...
export function showLine(text, id) {
  $('line').textContent = text;
  $('line').dataset.cue = id ?? '';
  // A shallow squat shakes the ball that is still waiting.
  const waiting = document.querySelector('#balls li:not(.in)');
  waiting?.classList.remove('short');
  void waiting?.offsetWidth;
  waiting?.classList.toggle('short', id === 'shallow');
}

export function showHint(text) {
  $('hint').textContent = text;
}

export function showBest(best) {
  $('best').textContent = best ? `Your best set: ${best} squats` : '';
}

// '3', '2', '1', 'Go!', or nothing to clear it.
export function showCountdown(text = '') {
  const el = $('countdown');
  el.textContent = text;
  el.toggleAttribute('data-go', text === 'Go!');
  el.classList.remove('tick');
  void el.offsetWidth; // restart the animation
  if (text) el.classList.add('tick');
}

export function showSimulator(on) {
  simulator.hidden = $('simulation').hidden = !on;
  camera.hidden = on;
  $('note').hidden = on;
  showPlayer();
}

// The commentators in the box, who move their hands when a line is playing.
let box;
export function setTalkingHeads(on) { box?.talk(on); }
if (matchMedia('(min-width: 960px)').matches) {
  import('./boxcam.js').then(({ openBox }) => openBox($('box'))).then(opened => { box = opened; $('box').classList.add('on'); }).catch(() => {});
}

// What the AI measures next to the simulated player's true knee angle.
export function showReading(text) {
  $('sim-reading').textContent = text;
}

// Ember as soon as it is deep enough to count, white until then.
const depthColor = angle => (angle <= DOWN ? '#ff8a3c' : angle <= PARTIAL ? '#ffd0a3' : '#ffffff');
const LIMBS = [[11, 13, 15], [12, 14, 16], [11, 23], [12, 24], [11, 12], [23, 24], [27, 31], [28, 32]];
const LEGS = [[23, 25, 27], [24, 26, 28]]; // hip, knee, ankle
const TRAIL = 14; // frames of knee movement to show
let trails = [[], []];

// Called every frame with 33 body points (x and y from 0 to 1) and the [left, right]
// knee angles, or with nothing to clear. The camera picture is mirrored; the simulator is not.
export function drawPose(points, angles = [null, null], picture = camera) {
  const canvas = $('pose');
  const width = picture.videoWidth ?? picture.width, height = picture.videoHeight ?? picture.height;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, width, height);
  if (!points) { trails = [[], []]; return; }
  const u = height / 480; // so lines look the same at any picture size
  const at = i => [(picture === camera ? 1 - points[i].x : points[i].x) * width, points[i].y * height];
  const line = (chain, color, size) => {
    g.strokeStyle = color;
    g.lineWidth = size * u;
    g.beginPath();
    chain.forEach((p, n) => g[n ? 'lineTo' : 'moveTo'](...p));
    g.stroke();
  };
  const dot = ([x, y], r, color) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r * u, 0, 7);
    g.fill();
  };
  g.lineCap = g.lineJoin = 'round';
  for (const chain of LIMBS) line(chain.map(at), 'rgba(255,255,255,.7)', 2.5);

  // The leg nearer the camera is drawn last, and only it is labelled when they overlap.
  const order = points[25].z > points[26].z ? [0, 1] : [1, 0];
  const apart = Math.hypot(at(25)[0] - at(26)[0], at(25)[1] - at(26)[1]) > 110 * u;
  for (const side of order) {
    const angle = angles[side];
    const trail = trails[side];
    if (angle === null) { trail.length = 0; continue; }
    const [hip, knee, ankle] = LEGS[side].map(at);
    const color = depthColor(angle);
    trail.push(knee);
    if (trail.length > TRAIL) trail.shift();
    trail.forEach((p, n) => { g.globalAlpha = 0.5 * n / TRAIL; dot(p, 2 + 5 * n / TRAIL, color); });
    g.globalAlpha = 1;
    line([hip, knee, ankle], '#16172b', 9);
    line([hip, knee, ankle], color, 5);
    // The bend itself: a wedge between thigh and shin.
    const a = Math.atan2(hip[1] - knee[1], hip[0] - knee[0]);
    const b = Math.atan2(ankle[1] - knee[1], ankle[0] - knee[0]);
    const anticlockwise = Math.sin(b - a) < 0;
    g.beginPath();
    g.moveTo(...knee);
    g.arc(...knee, 30 * u, a, b, anticlockwise);
    g.closePath();
    g.globalAlpha = 0.45; g.fillStyle = color; g.fill(); g.globalAlpha = 1;
    for (const p of [hip, ankle]) { dot(p, 6, '#16172b'); dot(p, 4, '#fff'); }
    dot(knee, 10, '#16172b'); dot(knee, 7.5, color); dot(knee, 3, '#fff');
    if (side !== order[1] && !apart) continue;
    // The label sits on the open side of the knee, away from the leg.
    const middle = Math.atan2(Math.sin(a) + Math.sin(b), Math.cos(a) + Math.cos(b));
    const flat = Math.abs(Math.sin(b - a)) < 0.12;
    const x = knee[0] + (flat ? 58 : -58 * Math.cos(middle)) * u, y = knee[1] - (flat ? 0 : 58 * Math.sin(middle)) * u;
    g.font = `600 ${20 * u}px "Anek Latin", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 5 * u;
    g.strokeStyle = '#16172b';
    g.strokeText(`${Math.round(angle)}°`, x, y);
    g.fillStyle = color;
    g.fillText(`${Math.round(angle)}°`, x, y);
  }
}
