import { SquatCounter, kneeAngle } from './reps.js';
import { loadPose } from './pose.js';
import * as ui from './ui.js';
import * as report from './report.js';

const IDLE_MS = 7000;
const NUDGE_GAP_MS = 10000; // never nag more often than this
const SPEECH_MS = 8000; // longest recording
const BEST_KEY = 'commentary-box-best';
// ?demo=1 plays a pretend set: no camera, no API key, no sound.
const DEMO = new URLSearchParams(location.search).has('demo');

const speaker = new AudioContext();
let playing; // the clip being heard now
let game; // the set in progress, or null
let recorder;
let interview; // the question waiting for an answer, or null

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

function decode(audio) {
  return speaker.decodeAudioData(Uint8Array.from(atob(audio), c => c.charCodeAt(0)).buffer);
}

function call(id) {
  const cue = game.cues.get(id);
  if (cue) say(id, cue.text, cue.clip);
}

function say(id, text, clip) {
  ui.showLine(text, id);
  silence();
  if (!clip) return;
  playing = speaker.createBufferSource();
  playing.buffer = clip;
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
  return Promise.all(cues.map(async cue => ({ ...cue, clip: await decode(cue.audio) })));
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
  interview = null;
  report.hide();
  if (recorder?.state === 'recording') recorder.stop();
  ui.setTalking(false);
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
  const oldBest = getBest();
  if (!DEMO && game.target > oldBest) saveBest(game.target);
  ui.showBest(getBest());
  const { cues, target } = game;
  const spoken = language.value;
  stop('done', false);
  if (!DEMO) report.offer({ language: spoken, target, best: oldBest });
  const question = cues.get('interview');
  const lastLine = playing;
  if (!question || !lastLine) return;
  lastLine.onended = () => {
    // Skip it if they have already moved on to a new set or a voice command.
    if (playing !== lastLine || game || recorder?.state === 'recording') return;
    say('interview', question.text, question.clip);
    interview = { question: question.text, reps: target, language: spoken };
    inviteAnswer();
  };
}

function inviteAnswer(problem = '') {
  talk.textContent = 'Answer the commentator';
  ui.showHint(problem || 'Post-match interview! Tap "Answer the commentator" and talk.');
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

async function record(hint) {
  silence(); // so the microphone doesn't hear the commentator
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    .catch(() => { throw new Error('Allow the microphone to say it out loud.'); });
  const chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = e => chunks.push(e.data);
  const stopped = new Promise(done => { recorder.onstop = done; });
  recorder.start();
  const timer = setTimeout(() => recorder.stop(), SPEECH_MS);
  ui.setTalking(true);
  ui.showHint(hint);
  await stopped;
  clearTimeout(timer);
  stream.getTracks().forEach(t => t.stop());
  ui.setTalking(false);
  ui.showHint('Listening back…');
  const blob = new Blob(chunks, { type: recorder.mimeType });
  const body = new FormData();
  body.append('audio', blob, blob.type.includes('mp4') ? 'speech.mp4' : 'speech.webm');
  return body;
}

async function answer() {
  const mine = interview;
  try {
    const body = await record('Go on, the microphone is yours.');
    if (interview !== mine) return; // they started a new set
    talk.disabled = true;
    for (const key of ['question', 'reps', 'language']) body.append(key, mine[key]);
    const reply = await api('/api/interview', { method: 'POST', body });
    const clip = await decode(reply.audio);
    if (interview !== mine) return;
    interview = null;
    ui.showHint(`You said: ${reply.heard}`);
    say('reply', reply.text, clip);
  } catch (error) {
    if (interview !== mine) return;
    ui.setTalking(false);
    inviteAnswer(error.message);
  } finally {
    if (!game) talk.disabled = false;
  }
}

async function command() {
  const body = await record('Say something like "fifteen squats", in your language.');
  if (game) return;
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
  if (recorder?.state === 'recording') return recorder.stop();
  if (interview) return answer();
  command().catch(error => { ui.setTalking(false); ui.showHint(error.message); });
});

const config = await api('/api/config');
ui.setup(config);
report.setup(config.friend_languages);
ui.setReps(0, count.value);
ui.showBest(getBest());
ui.setState('idle');
count.addEventListener('change', () => ui.setReps(0, count.value));
if (DEMO) ui.showHint('Demo: pretend squats and sample lines.');
else if (!config.key_set) ui.showHint('No API key yet. Add SARVAM_API_KEY to .env and restart, or open /?demo=1.');
