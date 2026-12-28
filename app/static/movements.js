// Walk round an athlete and see the joint to watch in each exercise. The squat's count comes
// from the same code that counts you in the arena.
import * as T from 'three';
import { makeFinish } from './finish.js';
import { makeGround, makeRenderer } from './ground.js';
import { MOVES } from './moves.js';
import { makeAthlete } from './person.js';
import { DOWN, EXERCISES, SquatCounter, angleAt, exerciseOf } from './reps.js';

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
const LIST = [ // which side faces the camera decides which arm or leg is drawn
  ['squat', 'Squats', 'Thighs and glutes', 'Sit back and down, chest up, heels on the grass.'],
  ['pushup', 'Push-ups', 'Chest, shoulders, arms', 'One straight line from head to heel, all the way down.'],
  ['pullup', 'Pull-ups', 'Back, arms, grip', 'Hang long, then bring the chin over the bar.'],
  ['lunge', 'Lunges', 'Legs, hips, balance', 'Front shin upright, back knee almost to the grass.'],
  ['jack', 'Jumping jacks', 'Shoulders, legs, lungs', 'Out and in on the beat, landing softly.'],
  ['skip', 'Skipping', 'Calves, lungs, timing', 'Small jumps. The wrists turn the rope, not the arms.'],
  ['run', 'Running', 'Legs, lungs, heart', 'Tall through the hips, quick light steps.'],
];
// The joint to watch, left then right, numbered as MediaPipe numbers a body: it is the middle one.
const KNEE = [[23, 25, 27], [24, 26, 28]], ELBOW = [[11, 13, 15], [12, 14, 16]], ARM = [[23, 11, 13], [24, 12, 14]];
const WATCH = { pushup: ['elbow', ELBOW], pullup: ['elbow', ELBOW], jack: ['arm', ARM] };
const asked = new URLSearchParams(location.search);
const state = { move: MOVES[asked.get('move')] ? asked.get('move') : 'squat', who: asked.get('who') === 'man' ? 'man' : 'woman' };
let counter; // squats only

$('picks').innerHTML = LIST.map(([move, name]) => `<button type="button" data-move="${move}"><img src="/static/people/${move}.webp" width="240" height="240" alt="">${name}</button>`).join('');

function describe() {
  const [, name, works, tip] = LIST.find(([move]) => move === state.move);
  counter = state.move === 'squat' ? new SquatCounter() : null;
  $('name').textContent = name; $('works').textContent = works; $('tip').textContent = tip;
  $('watched').textContent = counter ? `Knee angle. Bend past ${DOWN}° and the squat counts.` : `${{ elbow: 'Elbow', arm: 'Arm' }[WATCH[state.move]?.[0]] ?? 'Knee'} angle, as it moves.`;
  const counted = exerciseOf(state.move) ?? 'squats'; // the rest are only shown
  $('try').href = `/arena?workout=${EXERCISES[counted].move}`;
  $('try').textContent = `Do a set of ${EXERCISES[counted].many}`;
  for (const b of $('picks').children) b.setAttribute('aria-pressed', String(b.dataset.move === state.move));
  for (const b of $('who').children) b.setAttribute('aria-pressed', String(b.dataset.who === state.who));
}
describe();
$('picks').addEventListener('click', e => pick({ move: e.target.closest('button')?.dataset.move }));
$('who').addEventListener('click', e => pick({ who: e.target.dataset.who }));
let changed = () => {};
function pick(next) {
  if (!(next.move || next.who)) return;
  Object.assign(state, next);
  describe();
  history.replaceState(null, '', `?move=${state.move}&who=${state.who}`);
  changed(next);
}

const canvas = $('scene');
let renderer;
try { renderer = makeRenderer(canvas); } catch { document.documentElement.classList.add('flat'); }
if (renderer) walk().catch(error => { console.error(error); document.documentElement.classList.add('flat'); });

async function walk() {
  await Promise.race([Promise.all(['600 40px "Anek Latin"', '400 40px "Tiro Devanagari Hindi"'].map(f => document.fonts.load(f))), new Promise(done => setTimeout(done, 1500))]);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 1, 0.1, 400);
  const ground = makeGround(renderer, scene, { crowd: phone ? 1 : 2, blades: phone ? 40000 : 110000 });
  const finish = phone ? null : makeFinish(renderer, scene, camera);
  const HOME = new T.Vector3(5, 0, 3), target = new T.Vector3();
  let ratio = Math.min(devicePixelRatio, phone ? 1.6 : 2), w = 1, h = 1;
  function resize() {
    w = canvas.clientWidth; h = canvas.clientHeight;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    finish?.resize(w, h, ratio);
  }
  resize();
  new ResizeObserver(resize).observe(canvas);

  // ---------- The athlete ----------

  const people = {};
  let athlete;
  async function bring() {
    const { who } = state;
    people[who] ??= makeAthlete(who, { hair: phone ? 0.5 : 1, detail: phone ? 0.7 : 1 }).catch(error => { delete people[who]; throw error; });
    const next = await people[who];
    if (state.who !== who) return;
    if (athlete && athlete !== next) scene.remove(athlete.group);
    athlete = next;
    athlete.group.position.copy(HOME);
    scene.add(athlete.group);
    athlete.play(state.move);
    if (counter) counter = new SquatCounter();
    trail.length = 0;
  }

  // ---------- Walking round ----------

  const view = { turn: MOVES[state.move].look[0], tilt: 0.07, far: MOVES[state.move].look[1], height: MOVES[state.move].look[2] };
  const goal = { ...view };
  let touched = 0, from = null;
  const nudge = (turn, tilt) => { goal.turn += turn; goal.tilt = Math.max(-0.02, Math.min(0.95, goal.tilt + tilt)); touched = performance.now(); };
  canvas.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!from) return;
    nudge(-(e.clientX - from[0]) * 0.007, e.pointerType === 'touch' ? 0 : (e.clientY - from[1]) * 0.004);
    from = [e.clientX, e.clientY];
  });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { from = null; });
  canvas.addEventListener('keydown', e => {
    const step = { ArrowLeft: [-0.18, 0], ArrowRight: [0.18, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09] }[e.key];
    if (step) { nudge(...step); e.preventDefault(); }
  });
  changed = next => {
    if (next.move) {
      const [turn, far, height] = MOVES[next.move].look;
      goal.turn += Math.atan2(Math.sin(turn - goal.turn), Math.cos(turn - goal.turn)); // the short way round
      Object.assign(goal, { far, height, tilt: 0.07 });
      touched = 0;
    }
    bring().catch(console.error);
  };
  function aim(dt) {
    if (!from && !calm && performance.now() - touched > 5000) goal.turn += dt * 0.07;
    const k = calm ? 1 : 1 - Math.exp(-dt * 5), tall = w < h;
    for (const key of Object.keys(view)) view[key] += (goal[key] - view[key]) * k;
    target.copy(HOME).setY(view.height);
    const far = view.far * 1.12, flat = Math.cos(view.tilt) * far;
    camera.position.set(HOME.x + Math.sin(view.turn) * flat, Math.max(0.25, view.height + Math.sin(view.tilt) * far), HOME.z + Math.cos(view.turn) * flat);
    camera.lookAt(target);
    camera.aspect = w / h;
    camera.fov = Math.max(30, 2 * Math.atan(0.235 / camera.aspect) * 180 / Math.PI);
    camera.setViewOffset(w, h, tall ? 0 : -w * 0.13, tall ? -h * 0.1 : h * 0.075, w, h); // beside the words, above the buttons
    camera.updateProjectionMatrix();
  }

  // ---------- What the AI measures ----------

  const trace = $('trace'), bones = trace.querySelector('.bones'), bend = trace.querySelector('.bend'), label = trace.querySelector('text'), joints = trace.querySelector('.joints');
  joints.innerHTML = '<circle r="5.5"/>'.repeat(12);
  const POINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
  function landmarks() { // the athlete's joints, numbered as MediaPipe numbers yours
    const { bones: b, joints: { knees } } = athlete.pose, out = [];
    [['L', 0], ['R', 1]].forEach(([s, n]) => {
      out[11 + n] = b['upperArm' + s].at; out[13 + n] = b['forearm' + s].at; out[15 + n] = b['hand' + s].at;
      out[23 + n] = knees[n].hip; out[25 + n] = knees[n].knee; out[27 + n] = knees[n].ankle;
    });
    return out;
  }
  const p = new T.Vector3();
  const trail = [], KEEP = 5; // seconds of angle to draw
  let side; // the arm or leg being read
  function measure(time) {
    const body = landmarks(), chains = WATCH[state.move]?.[1] ?? KNEE;
    const own = chain => angleAt(...chain.map(n => body[n]));
    counter?.update((own(chains[0]) + own(chains[1])) / 2, time * 1000);

    const at = {}, near = {};
    for (const n of POINTS) {
      p.copy(body[n]); athlete.group.localToWorld(p); near[n] = p.distanceTo(camera.position); p.project(camera);
      at[n] = [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h];
    }
    const line = chain => 'M' + chain.map(n => at[n].map(v => v.toFixed(1)).join(' ')).join('L');
    bones.setAttribute('d', [[11, 13, 15], [12, 14, 16], [23, 25, 27], [24, 26, 28], [11, 12, 24, 23, 11]].map(line).join(''));
    // In a lunge, the leg that is working. Otherwise the side nearer to you.
    const [a, b] = chains;
    const chain = (state.move === 'lunge' ? own(a) < own(b) : near[a[1]] < near[b[1]] + (side === a ? 0.1 : -0.1)) ? a : b;
    side = chain;
    trail.push([time, own(chain)]);
    while (trail[0][0] < time - KEEP) trail.shift();
    bend.setAttribute('d', line(chain));
    [...joints.children].forEach((c, k) => { c.setAttribute('cx', at[POINTS[k]][0]); c.setAttribute('cy', at[POINTS[k]][1]); });
    label.textContent = `${Math.round(trail.at(-1)[1])}°`;
    label.setAttribute('x', at[chain[1]][0] + 18); label.setAttribute('y', at[chain[1]][1] - 12);
    chart(time);
  }

  const board = $('chart'), g = board.getContext('2d');
  function chart(time) {
    const W = board.clientWidth, H = board.clientHeight, d = Math.min(2, devicePixelRatio);
    if (!W) return;
    if (board.width !== W * d || board.height !== H * d) { board.width = W * d; board.height = H * d; }
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, W, H);
    const right = W - 64, x = t => right - (time - t) / KEEP * right, y = a => 6 + (1 - a / 180) * (H - 12);
    g.font = '500 15px "Anek Latin", sans-serif'; g.textBaseline = 'middle';
    if (counter) { // the depth that counts
      const limit = DOWN;
      g.fillStyle = '#e2712a24'; g.fillRect(0, y(limit), right, y(0) - y(limit));
      g.strokeStyle = '#a8430c'; g.lineWidth = 1.5; g.setLineDash([5, 5]);
      g.beginPath(); g.moveTo(0, y(limit)); g.lineTo(right, y(limit)); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#a8430c'; g.fillText('Counts', right + 12, y(limit) + 1);
    }
    g.strokeStyle = '#3b35b8'; g.lineWidth = 2.5; g.lineJoin = 'round';
    g.beginPath(); trail.forEach(([t, a], i) => (i ? g.lineTo(x(t), y(a)) : g.moveTo(x(t), y(a)))); g.stroke();
    g.fillStyle = '#3b35b8'; g.beginPath(); g.arc(right, y(trail.at(-1)[1]), 5, 0, 7); g.fill();
    if (counter) { g.fillStyle = '#16172b'; g.textAlign = 'right'; g.fillText(`${counter.count} counted`, right, H - 12); g.textAlign = 'left'; }
  }

  // ---------- Every frame ----------

  const clock = new T.Timer();
  let time = 0, count = 0, slow = 1 / 60, seen = true;
  new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; }).observe(canvas);
  function frame(dt) {
    time += dt;
    if (athlete) { athlete.speed = Number($('speed').value); athlete.update(dt); }
    aim(dt);
    ground.look(target, camera.position);
    ground.tick(time, camera, h * ratio);
    camera.updateMatrixWorld();
    if (athlete) measure(time);
    if (finish) finish.render(time); else renderer.render(scene, camera);
  }
  function loop(stamp) {
    requestAnimationFrame(loop);
    clock.update(stamp);
    const dt = Math.min(clock.getDelta(), 0.1);
    if (!seen || document.hidden) return;
    frame(dt);
    if (++count > 60) slow = slow * 0.95 + dt * 0.05;
    if (count > 60 && count % 45 === 0 && slow > 1 / 38 && ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.8); slow = 1 / 60; resize(); }
  }
  if (calm) $('speed').value = $('speed').min; // slow to begin with; the slider is theirs
  await bring();
  await Promise.race([renderer.compileAsync(scene, camera), new Promise(done => setTimeout(done, 6000))]);
  frame(0.016);
  document.documentElement.classList.add('ready');
  requestAnimationFrame(loop);
}
