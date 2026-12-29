// Everything the player sees. app.js decides what happens and calls these.
// Restyle freely: keep these function names and app.js keeps working.

import { cardTools } from './extras.js';
import { EXERCISES, exerciseOf, PARTIAL, JACK_ARMS, ARMS } from './reps.js';

const $ = id => document.getElementById(id);

export const move = document.body.dataset.move ?? 'squat'; // the exercise on this page
const now = EXERCISES[exerciseOf(move)];
export const controls = {
  pause: $('pauseSet'), stop: $('stopSet'), mute: $('mute'),
  form: $('controls'), language: $('language'), count: $('count'), go: $('go'), talk: $('talk'),
  player: $('player'), plan: $('plan'), planFile: $('plan-file'), speed: $('sim-speed'), depth: $('sim-depth'),
};
export const camera = $('camera');
export const simulator = $('simulator');

// The three player cards stand in for the player menu, which app.js reads.
const cards = [...document.querySelectorAll('#players input')];
const showPlayer = () => {
  cards.forEach(card => { card.checked = card.value === controls.player.value; });
  arenaView?.then(view => view?.show(controls.player.value));
};
for (const card of cards) {
  card.addEventListener('change', () => {
    controls.player.value = card.value;
    controls.player.dispatchEvent(new Event('change'));
  });
}

// A language in its own script, then in English.
const NATIVE = { hi: 'हिन्दी', en: 'English', bn: 'বাংলা', gu: 'ગુજરાતી', kn: 'ಕನ್ನಡ',
  mr: 'मराठी', pa: 'ਪੰਜਾਬੀ', ta: 'தமிழ்', te: 'తెలుగు', ml: 'മലയാളം', od: 'ଓଡ଼ିଆ' };
const languageOptions = languages => Object.entries(languages).map(([code, name]) => {
  const local = NATIVE[code.split('-')[0]];
  return new Option(local && local !== 'English' ? local + ' · ' + name : name, code);
});

function choice(name, value, checked) {
  const label = document.createElement('label'), input = document.createElement('input');
  Object.assign(input, { type: 'radio', name, value, checked });
  label.append(input, String(value));
  return label;
}

// Play a sample of both commentators. Returns how to stop it.
function voiceSample(button, problem, language) {
  const voice = new Audio();
  const clip = who => '/static/voices/' + language.value.split('-')[0] + who + '.mp3';
  let replied = false;
  function stop() {
    voice.pause();
    button.textContent = '▶';
    button.setAttribute('aria-label', 'Play voice sample');
    problem.textContent = '';
  }
  voice.onended = () => { // she answers him
    if (replied) return stop();
    replied = true;
    voice.src = clip('-her');
    voice.play().catch(stop);
  };
  button.onclick = async () => {
    if (!voice.paused) return stop();
    replied = false;
    voice.src = clip('');
    problem.textContent = '';
    button.textContent = 'Ⅱ';
    button.setAttribute('aria-label', 'Pause voice sample');
    try { await voice.play(); }
    catch (error) {
      if (error.name === 'AbortError') return;
      stop();
      problem.textContent = 'Sample unavailable';
    }
  };
  window.addEventListener('pagehide', stop);
  language.addEventListener('change', stop);
  return stop;
}

// The buttons that stand in for the menu of target reps, which app.js reads.
export function showTargets() {
  $('countChoices').replaceChildren(...[...controls.count.options].map(option => choice('countChoice', option.value, option.selected)));
}
$('countChoices').addEventListener('change', event => {
  controls.count.value = event.target.value;
  controls.count.dispatchEvent(new Event('change'));
});

let stopArenaSample = () => {};
// The coach, your voice and the rest, inside the match card. The picker's card is not on this page.
export function arenaTools(options) {
  $('rail').insertBefore($('setupTools'), $('startRow'));
  $('rail').append($('toolView'));
  const ids = ['coach', 'my-voice-box', 'call-box', 'diary'].filter($);
  for (const id of ids) $('toolView').append($(id)), $(id).hidden = true;
  stopArenaSample = voiceSample($('arenaSample'), $('arenaSampleError'), controls.language);
  return cardTools($('rail'), { ids: [...ids, 'plan'], opening: stopArenaSample, ...options });
}

// The stadium behind the match card, with the athlete who was picked.
let arenaView;
function openArenaView() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const [turn, me] = { squat: [1.25, 'woman'], pushup: [-1.45, 'man'], lunge: [1.25, 'man'], jack: [0, 'woman'],
    pullup: [0.15, 'man'], skip: [-0.25, 'woman'], run: [0.5, 'man'] }[move];
  const who = ['woman', 'man'];
  const lost = () => { $('workoutGround')?.remove(); arenaView = Promise.resolve(null); }; // the photo stays
  arenaView = workoutGround([who.map(name => [move, name, '', turn])], calm, lost).then(view => ({
    show(player) {
      const busy = !['idle', undefined].includes($('stage').dataset.state);
      view.pause(busy);
      if (!busy) view.select(who.indexOf(player === 'me' ? me : player), 1);
    },
  })).catch(lost);
  arenaView.then(view => { view?.show(controls.player.value); $('workoutGround')?.classList.add('shown'); });
}
// The picker's Start set goes straight to the countdown, so the stadium behind the card can wait.
export let straightIn = !document.body.classList.contains('choosing') && new URLSearchParams(location.search).has('go');
if (!document.body.classList.contains('choosing') && !straightIn) openArenaView();
export function showCard() {
  straightIn = false;
  setState('idle');
}

export function setup({ languages, targets }) {
  controls.language.replaceChildren(...languageOptions(languages));
  controls.count.replaceChildren(...targets[exerciseOf(move)].map(n => new Option(n, n)));
  document.querySelectorAll('[data-exercise]').forEach(el => { el.textContent = now.title; });
  $('muscles').textContent = now.works;
  $('note').textContent = `${now.tip} Your video stays on this device.`;
  $('depth-choice').hidden = !now.down;
  $('score').dataset.unit = now.many.split(' ').at(-1);
  // Only accept presets available in this build of the arena.
  const preset = new URLSearchParams(location.search);
  for (const [key, select] of [['player', controls.player], ['reps', controls.count], ['lang', controls.language]]) {
    const value = preset.get(key);
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  showTargets();
  $('rail').classList.add('filled');
}

// One thing to do next, right under what the commentators say. Any new state takes it away.
export function offer(text, action) {
  endTyping();
  const button = $('next');
  button.textContent = text;
  button.hidden = false;
  button.onclick = action;
  button.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// A second way to answer, beside the button: a line to type in.
export function offerTyping(send) {
  const holder = document.createElement('form');
  holder.id = 'typing';
  holder.innerHTML = '<button type="button">Type it</button><input name="words" maxlength="300" autocomplete="off" aria-label="Your answer" placeholder="Your answer, in any language" hidden><button hidden>Send</button>';
  const [open, words, submit] = holder.children;
  open.onclick = () => {
    open.hidden = $('next').hidden = true;
    words.hidden = submit.hidden = false;
    $('words').classList.add('typing');
    words.focus();
  };
  holder.onsubmit = event => {
    event.preventDefault();
    if (words.value.trim()) send(words.value.trim()); else words.focus();
  };
  $('next').after(holder);
}
function endTyping() {
  $('typing')?.remove();
  $('words').classList.remove('typing');
}

// state: 'idle' | 'loading' | 'playing' | 'done'
export function setState(state) {
  $('stage').dataset.state = state;
  endTyping();
  $('next').hidden = true;
  if (state === 'loading' && demoMode && simulator.hidden) showEmptyPitch();
  const busy = state === 'loading' || state === 'playing';
  if (busy) { loadDesk(); stopArenaSample(); straightIn = false; }
  if (state === 'idle' && !straightIn && !arenaView) openArenaView();
  $('phase').textContent = {idle:'Ready', loading:'Preparing', playing:demoMode?'Demo':'Live', done:'Finished'}[state];
  $('framing').textContent = state === 'playing' && (demoMode || !simulator.hidden) ? 'Simulated reps' : '';
  if (state === 'loading') window.scrollTo(0,0);
  showPlayer();
  for (const el of [...cards, controls.player, controls.plan, controls.language, controls.count, controls.talk]) el.disabled = busy;
  controls.go.disabled = state === 'loading';
  controls.go.textContent = { idle: 'Start set', loading: 'Getting ready…', playing: 'Stop', done: 'Go again' }[state];
}

export function setTalking(on) {
  endTyping();
  controls.talk.textContent = on ? 'Done talking' : 'Say it instead';
  if (on) $('next').textContent = 'Done talking'; else $('next').hidden = true;
}

export function setReps(count, target) {
  const reps = $('reps'), balls = $('balls');
  const more = count > Number(reps.textContent);
  reps.textContent = String(count).padStart(2, '0');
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
  $('target').textContent = `/ ${target}`;
  const left = Math.max(0, target - count);
  $('remaining').textContent = left === 1 ? '1 rep remaining' : `${left} reps remaining`;
  balls.classList.toggle('many', target > 20);
  balls.style.setProperty('--columns', Math.max(1, Math.min(10, target)));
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
  $('best').textContent = best ? `Your best: ${best}` : '';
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
  $('tips').hidden = on;
  $('backgrounds').hidden = on || demoMode;
  showPlayer();
}

// The commentators in the box. Whoever has the line talks with their hands, and the other one listens.
let box;
// shapes() says how the speaker's mouth is shaped right now.
export function setTalkingHeads(on, by, shapes) {
  $('wave').classList.toggle('speaking', on);
  box?.talk(on ? by : null, shapes);
}
let deskLoading = false;
async function loadDesk() {
  if (box || deskLoading) return;
  deskLoading = true;
  try {
    const { openBox } = await import('./boxcam.js');
    box = await openBox($('box'));
    $('box').classList.add('on');
  } catch {
    // Keep captions and progress available without WebGL.
  } finally {
    deskLoading = false;
  }
}

// What the AI measures next to the simulated player's true knee angle.
export function showReading(text) {
  $('sim-reading').textContent = text;
}

// Ember as soon as it is deep enough to count, white until then.
const depthColor = angle => (angle <= (now.down ?? 0) ? '#ff8a3c' : angle <= PARTIAL ? '#ffd0a3' : '#ffffff');
const LIMBS = [[11, 13, 15], [12, 14, 16], [11, 23], [12, 24], [11, 12], [23, 24], [27, 31], [28, 32]];
const JOINTS = move === 'jack' ? JACK_ARMS : ['pushup', 'pullup'].includes(move) ? ARMS : [[23, 25, 27], [24, 26, 28]]; // hip, knee, ankle
const TRAIL = 14; // frames of knee movement to show
let trails = [[], []];

// Called every frame with 33 body points (x and y from 0 to 1) and the [left, right]
// knee angles, or with nothing to clear. The camera picture is mirrored; the simulator is not.
export function drawPose(points, angles = [null, null], picture = camera) {
  if (!demoMode && picture === camera && $('stage').dataset.state === 'playing') {
    const framed = points && angles.some(angle => angle !== null);
    const label = framed ? 'In frame' : 'Find your frame';
    if ($('framing').textContent !== label) {
      $('framing').textContent = label;
      $('framing').classList.toggle('ok', Boolean(framed));
    }
  }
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
  const [left, right] = JOINTS.map(chain => chain[1]);
  if (JOINTS[0][0] !== 23 || move === 'jack') for (const leg of [[23,25,27],[24,26,28]]) line(leg.map(at), 'rgba(255,255,255,.7)', 2.5);
  const order = points[left].z > points[right].z ? [0, 1] : [1, 0];
  const apart = Math.hypot(at(left)[0] - at(right)[0], at(left)[1] - at(right)[1]) > 110 * u;
  for (const side of order) {
    const angle = angles[side];
    const trail = trails[side];
    if (angle === null) { trail.length = 0; continue; }
    const [hip, knee, ankle] = JOINTS[side].map(at);
    const color = depthColor(move === 'jack' ? 180 - angle : angle); // arms go up, knees go down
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

const demoMode = new URLSearchParams(location.search).has('demo');
$('stage').classList.toggle('practice', demoMode);
const expand = $('expand');
expand.hidden = !document.fullscreenEnabled;
expand.onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
document.addEventListener('fullscreenchange', () => {
  expand.title = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  expand.setAttribute('aria-label',expand.title);
});

export function showPause(paused) {
  const label = paused ? 'Resume set' : 'Pause set';
  controls.pause.title = label;
  controls.pause.setAttribute('aria-label', label);
  controls.pause.textContent = paused ? '▶' : 'Ⅱ';
  $('phase').textContent = paused ? 'Paused' : demoMode ? 'Demo' : 'Live';
}

// Draw a single frame before any athlete is added. Reuse it across demo sets.
let emptyPitch;
function showEmptyPitch() {
  emptyPitch ??= import('./simulator.js')
    .then(({ createSimulator }) => createSimulator($('poster')))
    .then(pitch => pitch.frame(0))
    .catch(() => { emptyPitch = null; });
}

export function chooseWorkout() {
  const menu = $('workouts'), lineup = $('lineup');
  const pairs = [
    [['squat', 'woman', 'Squats', 1.25], ['pushup', 'man', 'Push-ups', -1.45]],
    [['lunge', 'man', 'Lunges', 1.25], ['jack', 'woman', 'Jumping jacks', -0.1]],
    [['pullup', 'man', 'Pull-ups', 0.15], ['skip', 'woman', 'Skipping', -0.25]],
    [['run', 'man', 'Running', 0.5]],
  ];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let page = 0, stadium, picked;
  const index = n => (n + pairs.length) % pairs.length;
  function destination(move) {
    const set = new URL(location.href);
    set.searchParams.set('workout', move);
    if (move !== 'squat') set.pathname = '/arena';
    return set.pathname + set.search;
  }
  function show() {
    lineup.innerHTML = pairs[page].map(([move, , title]) => `
      <a class="workout" href="${destination(move)}">
        <img src="/static/people/${move}.webp" alt="">
        <strong>${title}</strong><span>Start set →</span>
      </a>`).join('');
    $('pairIndex').innerHTML = pairs.map((_, i) => `<i class="${i === page ? 'active' : ''}"></i>`).join('');
    menu.classList.remove('moving');
    lineup.inert = false;
  }
  function shift(direction) {
    if (menu.classList.contains('moving') || picked) return;
    page = index(page + direction);
    if (!stadium || calm.matches) {
      stadium?.snap(page);
      show();
      return;
    }
    lineup.inert = true;
    menu.classList.add('moving');
    stadium.glide(page, show);
  }
  $('previousPair').onclick = () => shift(-1);
  $('nextPair').onclick = () => shift(1);
  document.addEventListener('keydown', e => {
    if (picked) { if (e.key === 'Escape' && !tools?.close()) closeSetup(); return; }
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      shift(e.key === 'ArrowRight' ? 1 : -1);
    }
  });
  show();
  function fallback() {
    stadium = null;
    if (!picked) show(); // the open card belongs to one of these links
    $('workoutGround')?.remove();
    menu.classList.remove('ready'); menu.classList.add('staticPreview');
  }
  workoutGround(pairs, calm, fallback).then(view => {
    view.snap(page);
    stadium = view;
    menu.classList.add('ready');
    if (picked) { // the card was opened while the stadium was loading
      view.select(page * 2 + [...lineup.children].indexOf(picked));
      view.setPlayer(player.value);
    }
  }).catch(fallback);
  const panel = $('workoutSetup'), player = $('pickedPlayer'), language = $('pickedLanguage');
  const reps = $('pickedCount'), proceed = $('openWorkout');
  const config = fetch('/api/config').then(r => r.ok ? r.json() : null).catch(() => null);
  let tools; // the coach, your voice and the rest, opened inside the card
  const pickedMove = () => new URL(picked.href).searchParams.get('workout');
  const pickedExercise = () => exerciseOf(pickedMove());
  const repChoice = (n, checked) => choice('repChoice', n, checked);
  // A plan may ask for a number that is not one of the usual choices.
  function setTarget(n) {
    if (![...reps.options].some(option => Number(option.value) === n)) {
      const after = [...reps.options].findIndex(option => Number(option.value) > n);
      reps.add(new Option(n, n), after < 0 ? null : after);
    }
    reps.value = n;
    $('repChoices').replaceChildren(...[...reps.options].map(option => repChoice(option.value, option.selected)));
    updateLink();
  }
  config.then(options => {
    if (demoMode || !options) return;
    tools = cardTools(panel, {
      ids: ['coach', 'my-voice-box', ...options.calls ? ['call-box'] : [], 'diary', 'plan'], setTarget, opening: () => { stopSample(); stopPreview(); },
      now: () => picked && { exercise: pickedExercise(), language: language.value },
    });
  });
  // The coach's set for today, which may be the other exercise.
  addEventListener('todays-set', async ({ detail: day }) => {
    tools.close();
    if (page) return location.assign(`/arena?workout=${EXERCISES[day.exercise].move}&reps=${day.reps}`); // not one of the two shown
    const other = pickedExercise() !== day.exercise;
    if (other) {
      const spoken = language.value;
      closeSetup();
      lineup.children[day.exercise === 'pushups' ? 1 : 0].click();
      await config;
      await null; // the card fills itself in once it has the config
      language.value = spoken;
    }
    setTarget(day.reps);
  });
  function updateLink() {
    if (!picked) return;
    const url = new URL(picked.href);
    url.searchParams.set('player', player.value);
    if (!reps.parentElement.hidden) url.searchParams.set('reps', reps.value);
    if (!language.parentElement.hidden) url.searchParams.set('lang', language.value);
    url.searchParams.set('go', '1');
    proceed.href = url.href;
  }
  const stopSample = voiceSample($('sampleVoice'), $('sampleError'), language);
  const preview = $('setupCamera'), previewBox = $('previewBox');
  let previewRequest = 0;
  $('watchInstead').onclick = () => $('pitchChoices').querySelector('[value=woman]').click();
  function stopPreview() {
    previewRequest++;
    $('watchInstead').hidden = true;
    preview.srcObject?.getTracks().forEach(track => track.stop());
    preview.srcObject = null;
    preview.hidden = previewBox.hidden = true;
  }
  $('closePreview').onclick = stopPreview;
  window.addEventListener('pagehide', stopPreview);
  $('pitchChoices').addEventListener('click', async event => {
    // Me can already be selected when the setup opens.
    if (event.target.value !== 'me' || demoMode || preview.srcObject) return;
    const request = ++previewRequest;
    previewBox.hidden = false;
    $('previewStatus').textContent = 'Waiting for camera permission…';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      if (request !== previewRequest) return stream.getTracks().forEach(track => track.stop());
      preview.srcObject = stream;
      stream.getVideoTracks()[0].onended = () => {
        if (request === previewRequest) stopPreview();
      };
      await preview.play();
      if (request !== previewRequest) return;
      $('previewStatus').textContent = '';
      preview.hidden = false;
    } catch {
      if (request !== previewRequest) return;
      stopPreview();
      previewBox.hidden = false;
      $('previewStatus').textContent = 'We cannot use your camera. Allow it and tap My camera again, or watch one of our athletes.';
      $('watchInstead').hidden = !stadium;
    }
  });
  panel.addEventListener('change', e => {
    if (e.target.name === 'pitchChoice') {
      if (e.target.value !== 'me') stopPreview();
      player.value = e.target.value;
      stadium?.setPlayer(player.value);
    }
    if (e.target.name === 'repChoice') reps.value = e.target.value;
    $('cameraTips').hidden = player.value !== 'me' || $('meLabel').textContent === 'Demo';
    updateLink();
  });
  function closeSetup() {
    if (!picked) return;
    tools?.close();
    stopSample();
    stopPreview();
    panel.hidden = true;
    menu.classList.remove('focused');
    stadium?.select(null);
    picked.focus({ preventScroll: true });
    picked = null;
  }
  $('backToPairs').onclick = closeSetup;
  lineup.addEventListener('click', async event => {
    const link = event.target.closest('a.workout');
    if (picked) return event.preventDefault(); // a double click
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey) return;
    event.preventDefault();
    const side = [...lineup.children].indexOf(link);
    const { title, works, tip } = EXERCISES[exerciseOf(pairs[page][side][0])];
    picked = link;
    stadium?.select(page * 2 + side);
    menu.classList.add('focused');
    $('pickedTitle').textContent = title;
    player.replaceChildren(new Option(demoMode ? 'Demo' : 'Me, on camera', 'me'), new Option('3D man', 'man'), new Option('3D woman', 'woman'));
    player.value = 'me';
    $('pickedIndex').textContent = `0${page * 2 + side + 1} / 0${pairs.flat().length}`;
    $('pickedMuscles').textContent = works;
    $('meLabel').textContent = demoMode ? 'Demo' : 'My camera';
    for (const radio of $('pitchChoices').querySelectorAll('input')) {
      radio.checked = radio.value === player.value;
    }
    $('cameraTips').open = false;
    $('cameraTips').hidden = demoMode;
    $('framingTip').textContent = tip;
    language.parentElement.hidden = reps.parentElement.hidden = true;
    $('setupTools').hidden = true;
    proceed.textContent = 'Start set →';
    updateLink();
    panel.hidden = false;
    panel.scrollTop = 0;
    $('backToPairs').focus({ preventScroll: true });
    const options = await config;
    if (!options || picked !== link) return;
    const targets = options.targets[pickedExercise()];
    reps.replaceChildren(...targets.map(n => new Option(n, n)));
    $('repChoices').replaceChildren(...targets.map(n => repChoice(n, String(n) === reps.value)));
    $('setupTools').hidden = demoMode;
    reps.parentElement.hidden = false;
    language.replaceChildren(...languageOptions(options.languages));
    language.parentElement.hidden = false;
    updateLink();
  });
}

async function workoutGround(pairs, calm, fallback) {
  const [T, { makeGround, makeRenderer }, { makeAthlete }] = await Promise.all([
    import('three'), import('./ground.js'), import('./person.js'),
  ]);
  const canvas = document.createElement('canvas');
  canvas.id = 'workoutGround';
  canvas.setAttribute('aria-hidden', 'true');
  const mobile = matchMedia('(pointer: coarse), (max-width: 700px)').matches;
  const renderer = makeRenderer(canvas, { antialias: !mobile });
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(34, 1, 0.08, 400);
  const ground = makeGround(renderer, scene, { crowd: mobile ? 2 : 4, blades: mobile ? 12000 : 42000, box: false });
  if (mobile) ground.sun.shadow.mapSize.set(1024, 1024);
  const athletes = await Promise.all(pairs.flat().map(async ([move, who, , turn]) => {
    const athlete = await makeAthlete(who, { hair: mobile ? 0.22 : 0.45, detail: mobile ? 0.45 : 0.65 });
    athlete.group.rotation.y = turn;
    athlete.still(move, 0.32);
    scene.add(athlete.group);
    return athlete;
  }));
  const focus = new T.Vector3(), menu = $('workouts');
  const moves = pairs.flat().map(([move]) => move); // the camera frames each one differently
  let page = 0, paused = false, glide = null, cheer = null, previous = 0, frame;
  let selected = null, zoom = 0, zoomFrom = 0, zoomStart = 0, closing = false;
  let yaw = 0, pitch = 0, targetYaw = 0, targetPitch = 0, drag;
  // Borrow a rig from a different pair while the setup panel is open.
  // The original keeps time, including pauses and alternating lunge legs.
  let alternate = null;
  function setPlayer(who) {
    if (alternate) {
      const { rig, move, t } = alternate;
      rig.still(move, t, rig.done);
      rig.group.visible = false;
      alternate = null;
    }
    if (selected !== null && who !== 'me' && who !== athletes[selected].who) {
      const rig = athletes.find((a, i) => a.who === who && Math.floor(i / 2) !== page);
      alternate = { rig, move: rig.move, t: rig.t };
    }
    if (calm.matches) draw(performance.now());
  }
  const reset = $('resetOrbit');
  const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
  function front() {
    targetYaw = yaw - wrap(yaw);
    targetPitch = 0;
    if (calm.matches) draw(performance.now());
  }
  reset.onclick = front;
  menu.onpointerdown = e => {
    if (e.button || !e.isPrimary || glide || selected !== null || e.target.closest('a,button,select,label')) return;
    menu.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    menu.classList.add('orbiting');
  };
  menu.onpointermove = e => {
    if (drag?.id !== e.pointerId) return;
    targetYaw -= (e.clientX - drag.x) * Math.PI / Math.min(innerWidth * 0.7, 550);
    targetPitch = T.MathUtils.clamp(targetPitch + (e.clientY - drag.y) * 0.005, -0.065, 0.85);
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (calm.matches) draw(performance.now());
  };
  menu.onlostpointercapture = () => {
    drag = null;
    menu.classList.remove('orbiting');
  };
  function draw(now) {
    const dt = Math.min(0.07, Math.max(0, now - previous) / 1000);
    previous = now;
    const t = glide ? T.MathUtils.clamp((now - glide.start) / glide.duration, 0, 1) : 0;
    const pan = glide ? (glide.to - page) * T.MathUtils.smootherstep(t, 0, 1) : 0;
    const damping = calm.matches ? 1 : 1 - Math.exp(-dt * 14);
    yaw += (targetYaw - yaw) * damping;
    pitch += (targetPitch - pitch) * damping;
    menu.classList.toggle('reverseView', Math.cos(yaw) < 0);
    reset.textContent = Math.abs(wrap(yaw)) + Math.abs(pitch) > 0.025 ? '↺ Reset view' : '↔ Drag to rotate';
    const narrow = innerWidth <= 700 || innerWidth <= innerHeight;
    const height = Math.max(4.48, (narrow ? 4.02 : 5.1) / camera.aspect);
    const width = height * camera.aspect, step = Math.min(14, width * 1.04);
    const x = (page - 1 + pan) * step;
    const z = -13;
    const progress = calm.matches ? 1 : T.MathUtils.clamp((now - zoomStart) / 1050, 0, 1);
    if (selected !== null) {
      zoom = T.MathUtils.lerp(zoomFrom, closing ? 0 : 1, T.MathUtils.smootherstep(progress, 0, 1));
      if (closing && progress === 1) selected = null;
    }
    for (const [i, athlete] of athletes.entries()) {
      const slot = Math.floor(i / 2);
      athlete.group.visible = slot === page || (glide !== null && Math.abs(slot - page - pan) < 1.05);
      if (!athlete.group.visible) continue;
      const side = pairs[slot].length < 2 ? 0 : i % 2 ? 1 : -1;
      athlete.group.position.set((slot - 1) * step + side * width * (narrow ? 0.25 : 0.2), 0, z);
      if (selected !== null && selected !== i && zoom > 0.45) {
        athlete.group.visible = false;
        continue;
      }
      // Face forward during the close-up without restarting the rep.
      const turn = pairs[slot][i % 2][3];
      athlete.group.rotation.y = i === selected ? turn * (1 - zoom) : turn;
      if (!calm.matches) athlete.update(dt);
    }
    if (alternate) {
      const original = athletes[selected], { rig } = alternate;
      original.group.visible = false;
      rig.group.visible = true;
      rig.group.position.copy(original.group.position);
      rig.group.rotation.copy(original.group.rotation);
      rig.still(original.move, original.t, original.done, dt);
    }
    const p = cheer === null ? 0 : T.MathUtils.clamp((now - cheer) / 1050, 0, 1);
    if (p === 1) cheer = null;
    const y = height * (narrow ? 0.13 : 0.20);
    const distance = height / (2 * Math.tan(camera.fov * Math.PI / 360));
    const radius = distance * (1 + 0.12 * Math.sin(Math.PI * t)) + Math.abs(Math.sin(yaw)) * width * 0.19;
    const flat = radius * Math.cos(pitch);
    const subject = selected === null ? null : athletes[selected];
    const cx = T.MathUtils.lerp(x, subject?.group.position.x ?? x, zoom);
    const cy = T.MathUtils.lerp(y, ({ pushup: 0.4, pullup: 1.3, jack: 1.18, skip: 1.18 })[moves[selected]] ?? 1, zoom);
    const portrait = innerWidth <= 700 || innerWidth <= innerHeight;
    const closeHeight = Math.max(moves[selected] === 'pullup' ? 3.55 : 2.95, (portrait ? 2.28 : 4.25) / camera.aspect);
    const range = T.MathUtils.lerp(flat, distance * closeHeight / height, zoom);
    camera.position.set(cx + Math.sin(yaw) * flat, cy + Math.sin(pitch) * radius + zoom * 0.4,
      z + Math.cos(yaw) * range);
    camera.lookAt(cx, cy, z);
    if (zoom) camera.setViewOffset(innerWidth, innerHeight, portrait ? 0 : innerWidth * 0.23 * zoom,
      portrait ? innerHeight * 0.26 * zoom : 0, innerWidth, innerHeight);
    else if (camera.view?.enabled) camera.clearViewOffset();
    focus.set(cx, 0.85, z);
    ground.look(focus, camera.position);
    ground.crowd.uniforms.wave.value = cheer === null ? 0 : Math.PI - 0.85 + p * 1.7;
    ground.tick(calm.matches ? 3 : now / 1000, camera, canvas.height);
    renderer.render(scene, camera);
    if (glide && t >= 1) {
      const { to, done } = glide;
      page = to;
      glide = null;
      done();
    }
  }
  function tick(now) {
    if (calm.matches || renderer.getContext().isContextLost()) return;
    if (glide || drag || (selected !== null && zoom !== 1) || cheer !== null || Math.abs(targetYaw - yaw) + Math.abs(targetPitch - pitch) > 0.001 || now - previous >= 32) draw(now);
    frame = requestAnimationFrame(tick);
  }
  function resize() {
    if (paused) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1 : 1.35));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    draw(performance.now());
  }
  function restart() {
    if (calm.matches && glide) glide.start = -glide.duration;
    cancelAnimationFrame(frame);
    if (paused) return;
    resize();
    frame = requestAnimationFrame(tick);
  }
  canvas.addEventListener('webglcontextlost', () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    calm.removeEventListener('change', restart);
    fallback();
  });
  window.addEventListener('resize', resize);
  calm.addEventListener('change', restart);
  document.body.prepend(canvas);
  restart();
  return {
    snap(next) { page = next; glide = null; cheer = null; draw(performance.now()); },
    glide(to, done) {
      front();
      glide = { start: performance.now(), duration: Math.abs(to - page) > 1 ? 1650 : 1250, to, done };
    },
    setPlayer,
    pause(on) {
      if (on === paused) return;
      paused = on;
      restart();
    },
    // near is how close the camera starts, from 0 to 1
    select(id, near = zoom) {
      if (id !== null && id === selected && !closing) return;
      if (alternate) setPlayer('me');
      closing = id === null;
      zoomFrom = near;
      zoomStart = performance.now();
      if (!closing) {
        selected = id;
        cheer = zoomStart;
      }
      front();
    },
  };
}
