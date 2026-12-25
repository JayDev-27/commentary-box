import { SquatCounter, kneeAngle } from './reps.js';
import { loadPose } from './pose.js';
import * as ui from './ui.js';

const IDLE_MS = 7000;
const NUDGE_GAP_MS = 10000; // never nag more often than this
const COMMAND_MS = 8000;
const BEST_KEY = 'commentary-box-best';
// ?demo=1 plays a pretend set: no camera, no API key, no sound.
const DEMO = new URLSearchParams(location.search).has('demo');

const speaker = new AudioContext();
let playing; // the clip being heard now
let game; // the set in progress, or null
let recorder;

const { form, language, count, talk } = ui.controls;

function getBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
}
function saveBest(value) {
  try { localStorage.setItem(BEST_KEY, value); } catch { /* private window */ }
}

async function api(path, options) {
  const res = await fetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Something went wrong. Try again.');
  return data;
}

function silence() {
  playing?.stop();
  playing = undefined;
}

function call(id) {
  const cue = game.cues.get(id);
  if (!cue) return;
  ui.showLine(cue.text, id);
  silence();
  if (!cue.clip) return;
  playing = speaker.createBufferSource();
  playing.buffer = cue.clip;
  playing.connect(speaker.destination);
  playing.start();
}

async function loadCues(target) {
  if (DEMO) return (await import('./demo.js')).demoCues(target);
  const { cues } = await api('/api/set', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: language.value, target, best: getBest() }),
  });
  return Promise.all(cues.map(async cue => {
    const bytes = Uint8Array.from(atob(cue.audio), c => c.charCodeAt(0));
    return { ...cue, clip: await speaker.decodeAudioData(bytes.buffer) };
  }));
}

async function openCamera(session) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } })
    .catch(() => { throw new Error('Allow the camera so we can count your squats.'); });
  if (game !== session) return stream.getTracks().forEach(t => t.stop());
  session.stream = stream;
  ui.camera.srcObject = stream;
  await ui.camera.play();
}

async function start() {
  const target = Number(count.value);
  const session = game = { target, cues: new Map(), counter: new SquatCounter(), reps: 0, lastNudge: 0 };
  ui.setState('loading');
  ui.setReps(0, target);
  ui.showLine('');
  ui.showHint('');
  try {
    speaker.resume();
    const [cues, pose] = await Promise.all([
      loadCues(target),
      DEMO ? null : loadPose().catch(() => { throw new Error('Could not load the squat counter. Check your internet.'); }),
      DEMO ? null : openCamera(session),
    ]);
    if (game !== session) return;
    session.cues = new Map(cues.map(cue => [cue.id, cue]));
    session.lastMove = performance.now();
    ui.setState('playing');
    call('start');
    if (DEMO) session.timer = setInterval(() => onRep(performance.now()), 1800);
    else watch(session, pose);
  } catch (error) {
    if (game !== session) return;
    stop('idle');
    ui.showHint(error.message);
  }
}

function watch(session, pose) {
  let lastFrame = -1;
  const step = () => {
    if (game !== session) return;
    const now = performance.now();
    if (ui.camera.currentTime !== lastFrame) {
      lastFrame = ui.camera.currentTime;
      const seen = pose.detectForVideo(ui.camera, now);
      const angle = kneeAngle(seen.worldLandmarks[0]);
      ui.drawPose(seen.landmarks[0]);
      ui.showHint(angle === null ? 'Step back so I can see your legs.' : '');
      const event = session.counter.update(angle, now);
      if (event === 'rep') onRep(now);
      if (event === 'shallow') {
        session.lastMove = now;
        nudge('shallow', now);
      }
    }
    if (game === session && now - session.lastMove > IDLE_MS) nudge('idle', now);
    requestAnimationFrame(step);
  };
  step();
}

function nudge(id, now) {
  if (now - game.lastNudge < NUDGE_GAP_MS) return;
  game.lastNudge = now;
  call(id);
}

function onRep(now) {
  game.reps += 1;
  game.lastMove = now;
  ui.setReps(game.reps, game.target);
  call(`rep_${game.reps}`);
  if (game.reps < game.target) return;
  if (!DEMO && game.target > getBest()) saveBest(game.target);
  ui.showBest(getBest());
  stop('done', false);
}

function stop(state, quiet = true) {
  clearInterval(game?.timer);
  game?.stream?.getTracks().forEach(t => t.stop());
  ui.camera.srcObject = null;
  ui.drawPose();
  game = null;
  if (quiet) silence();
  ui.setState(state);
}

async function listen() {
  if (recorder?.state === 'recording') return recorder.stop();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    .catch(() => { throw new Error('Allow the microphone to say it out loud.'); });
  const chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = e => chunks.push(e.data);
  const stopped = new Promise(done => { recorder.onstop = done; });
  recorder.start();
  const timer = setTimeout(() => recorder.stop(), COMMAND_MS);
  ui.setTalking(true);
  ui.showHint('Say something like "fifteen squats", in your language.');
  await stopped;
  clearTimeout(timer);
  stream.getTracks().forEach(t => t.stop());
  ui.setTalking(false);
  ui.showHint('Listening back…');
  const blob = new Blob(chunks, { type: recorder.mimeType });
  const body = new FormData();
  body.append('audio', blob, blob.type.includes('mp4') ? 'command.mp4' : 'command.webm');
  const said = await api('/api/command', { method: 'POST', body });
  if (game) return; // they pressed Start while we were listening
  if (said.language) language.value = said.language;
  if (said.target) count.value = said.target;
  ui.showHint(`Heard: ${said.heard}`);
  if (said.start) start();
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (game) stop('idle'); else start();
});
talk.addEventListener('click', () => {
  speaker.resume();
  listen().catch(error => { ui.setTalking(false); ui.showHint(error.message); });
});

const config = await api('/api/config');
ui.setup(config);
ui.setReps(0, count.value);
ui.showBest(getBest());
ui.setState('idle');
count.addEventListener('change', () => ui.setReps(0, count.value));
if (DEMO) ui.showHint('Demo: pretend squats and sample lines.');
else if (!config.key_set) ui.showHint('No API key yet. Add SARVAM_API_KEY to .env and restart, or open /?demo=1.');
