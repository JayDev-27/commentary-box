import { simulatorCounter, EXERCISES, exerciseOf } from './reps.js';
import { COUNTING, rigPoints } from './counting.js';
import { loadPose } from './pose.js';
import * as ui from './ui.js';
import * as report from './report.js';
import * as diary from './diary.js';
import * as umpire from './umpire.js';
import * as callIn from './call.js';
import * as myVoice from './myvoice.js';
import * as coach from './coach.js';
import * as background from './background.js';
import { mouthShapes } from './lips.js';
import * as sound from './sound.js';

const IDLE_MS = 7000;
const NUDGE_GAP_MS = 10000; // never nag more often than this
const SPEECH_MS = 8000; // longest recording
const CUES_MS = 25000; // longest wait for commentary before the recorded calls take over
const VOICE_CUES_MS = 60000; // copying a voice takes longer
const VOICE_MS = 20000; // longest recording of the player's voice; it normally stops itself
const exercise = exerciseOf(ui.move);
const { many } = EXERCISES[exercise];
const { Counter, read, feed } = COUNTING[exercise];
const squat = exercise === 'squats', pushup = exercise === 'pushups';
const bestKey = name => (name === 'squats' ? 'commentary-box-best' : `commentary-box-${EXERCISES[name].move}-best`);
const BEST_KEY = bestKey(exercise);
// ?demo=1 plays a pretend set: no camera, no API key, no sound.
// The workout picker opens some of our sections inside its card, and no set is played there.
const PICKING = document.body.classList.contains('choosing');
const DEMO = new URLSearchParams(location.search).has('demo');
const NO_3D = "This browser can't show 3D. Use your camera instead.";

const speaker = new AudioContext();
const output = speaker.createGain();
output.connect(speaker.destination);
const { mute } = ui.controls;
const checkSound = sound.keepAwake(speaker, blocked => {
  if (blocked) mute.dataset.blocked = '';
  else setTimeout(() => delete mute.dataset.blocked, 300); // the tap that woke it must not mute it too
});
mute.addEventListener('click', () => {
  if ('blocked' in mute.dataset) return;
  const muted = output.gain.value !== 0;
  output.gain.value = muted ? 0 : 1;
  ui.controls.mute.setAttribute('aria-pressed', String(muted));
  ui.controls.mute.title = muted ? 'Unmute commentary' : 'Mute commentary';
});
let playing; // the clip being heard now
let game; // the set in progress, or null
let recorder;
let simulator; // the 3D player, made when first chosen
let interview; // the question waiting for an answer, or null

const { form, language, count, talk, player, plan, planFile, speed, depth } = ui.controls;
const simulated = () => player.value !== 'me';

function getBest(key = BEST_KEY) {
  try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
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
  ui.setTalkingHeads(false);
}

function decode(audio) {
  return speaker.decodeAudioData(Uint8Array.from(atob(audio), c => c.charCodeAt(0)).buffer);
}

function call(id) {
  const cue = game.cues.get(id);
  if (cue) say(id, cue.text, cue.clip, cue.by);
  return Boolean(cue);
}

// by: 'man' or 'woman' at the desk, or 'me' in the player's own voice.
function say(id, text, clip, by = 'man') {
  ui.showLine(text, id);
  silence();
  if (clip) play(clip, by);
}

function play(clip, by) {
  playing = speaker.createBufferSource();
  playing.buffer = clip;
  playing.connect(output);
  const clipPlaying = playing;
  clipPlaying.finished = new Promise(done => clipPlaying.addEventListener('ended', () => { clipPlaying.over = true; done(); }));
  playing.start();
  const began = speaker.currentTime + (speaker.outputLatency || 0), shape = mouthShapes(clip);
  ui.setTalkingHeads(true, by, () => shape(speaker.currentTime - began));
  clipPlaying.finished.then(() => { if (playing === clipPlaying) ui.setTalkingHeads(false); });
}

// Reps without a line of their own are counted aloud. If somebody is just finishing a line, the number waits for them.
async function countAloud(rep) {
  const session = game, number = session.numbers?.[rep - 1], now = performance.now();
  if (!number) return;
  if (playing && !playing.over) await playing.finished;
  if (game === session && session.reps === rep && !session.paused && performance.now() - now < 900) play(number.clip, number.by);
}

// Calls recorded with Bulbul for every language: the numbers, and lines for when Sarvam cannot be reached.
const recorded = {};
function recordedCalls(spoken) {
  return recorded[spoken] ??= fetch(`/static/calls/${spoken.split('-')[0]}.json`)
    .then(res => { if (!res.ok) throw new Error('No recorded calls'); return res.json(); })
    .catch(error => { delete recorded[spoken]; throw error; });
}

async function recordedCues(target) {
  const { lines } = await recordedCalls(language.value);
  const { spareCues } = await import('./demo.js');
  return Promise.all(spareCues(lines, target).map(async cue => ({ ...cue, clip: await decode(cue.audio) })));
}

async function recordedNumbers(target) {
  if (many === 'rope jumps' || many === 'running steps') return []; // too quick to count aloud
  const { numbers } = await recordedCalls(language.value);
  return Promise.all(numbers.slice(0, target - 1).map(async ({ by, audio }) => ({ by, clip: await decode(audio) })));
}

// In the player's own voice if they recorded it, or the usual one if that does not work out.
async function askForSet(set) {
  const voice = myVoice.voice();
  if (voice) {
    const session = game;
    let trouble = '';
    ui.showHint('Learning your voice. This takes about ten seconds…');
    const body = new FormData();
    body.append('audio', voice, 'voice.wav');
    body.append('consent', 'yes');
    for (const key in set) body.append(key, set[key]);
    try {
      return await api('/api/my-set', { method: 'POST', body });
    } catch (error) {
      trouble = `The usual commentator is calling this set, because your voice did not work: ${error.message}`;
      myVoice.problem(trouble);
    } finally {
      if (game === session) ui.showHint(trouble);
    }
  }
  return api('/api/set', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(set),
  });
}

// Written and voiced for this set, or the recorded calls if that fails. A set always starts.
async function loadCues(session) {
  let timer;
  const tooLong = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('No commentary yet')), myVoice.voice() ? VOICE_CUES_MS : CUES_MS); });
  try {
    return await Promise.race([writtenCues(session.target), tooLong]);
  } catch (error) {
    console.warn('Using the recorded calls:', error.message);
    session.note = 'Recorded commentary this time.';
    return recordedCues(session.target).catch(() => {
      session.note = 'No commentary this time. Your reps still count.';
      return [];
    });
  } finally {
    clearTimeout(timer);
  }
}

async function writtenCues(target) {
  if (DEMO) {
    const demo = await import('./demo.js');
    if (language.value === 'hi-IN') {
      const tracks = await hindiDemo;
      if (tracks) return demo.recordedCues(tracks, target);
    }
    return recordedCues(target);
  }
  const { cues } = await askForSet({ language: language.value, target, best: getBest(), exercise });
  return Promise.all(cues.map(async cue => ({ ...cue, clip: await decode(cue.audio) })));
}

async function openCamera(session) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } })
    .catch(() => {
      throw Object.assign(new Error('We cannot use your camera. Allow it and press Start set, or watch one of our athletes.'), { noCamera: true });
    });
  if (game !== session) return stream.getTracks().forEach(t => t.stop());
  session.stream = stream;
  ui.camera.srcObject = stream;
  await ui.camera.play();
}

// Three short notes and a long high one, made here rather than recorded.
function beep(go) {
  const now = speaker.currentTime, length = go ? 0.8 : 0.28;
  for (const [type, times, loud] of [['square', 1, 0.09], ['triangle', 2, 0.12]]) {
    const tone = speaker.createOscillator(), volume = speaker.createGain();
    tone.type = type;
    tone.frequency.value = (go ? 880 : 440) * times;
    volume.gain.setValueAtTime(0, now);
    volume.gain.linearRampToValueAtTime(loud, now + 0.008);
    volume.gain.setValueAtTime(loud, now + length * 0.6);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + length);
    tone.connect(volume).connect(output);
    tone.start(now);
    tone.stop(now + length);
  }
}

// 3, 2, 1, Go! False if the player pressed Stop meanwhile.
async function countdown(session) {
  for (const text of ['3', '2', '1', 'Go!']) {
    if (game !== session) return false;
    ui.showCountdown(text);
    beep(text === 'Go!');
    if (text === 'Go!') setTimeout(() => { if (game === session) ui.showCountdown(); }, 900);
    else await new Promise(done => setTimeout(done, 900));
  }
  return game === session;
}

const shows3D = () => Boolean(document.createElement('canvas').getContext('webgl2'));

async function openSimulator() {
  if (!simulator && !shows3D()) throw new Error(NO_3D);
  const who = player.value;
  simulator ??= (squat
    ? import('./simulator.js').then(m => m.createSimulator(ui.simulator))
    : import('./demo.js').then(m => m.createDrillSimulator(ui.simulator, ui.move)))
    .catch(error => { simulator = undefined; throw error; });
  const sim = await simulator;
  await sim.show(who);
  return sim;
}

async function choosePlayer() {
  ui.showSimulator(simulated());
  ui.showReading('');
  ui.showHint('');
  ui.controls.go.disabled = false;
  if (!simulated()) {
    if (simulator) (await simulator.catch(() => null))?.close();
    if (simulated()) choosePlayer(); // they changed their mind
    return;
  }
  const who = player.value;
  ui.showHint('Building the player…');
  ui.controls.go.disabled = true;
  try {
    const sim = await openSimulator();
    if (player.value !== who) return;
    sim.open();
    ui.showHint('');
  } catch {
    if (player.value === who) ui.showHint(shows3D() ? 'Could not load the athlete. Check your internet, or use your camera.' : NO_3D);
  } finally {
    if (player.value === who && !game) ui.controls.go.disabled = false;
  }
}

function setSimulation() {
  simulator?.then(sim => {
    sim.options.seconds = game?.paused ? Infinity : Number(speed.max) + Number(speed.min) - Number(speed.value); // right is faster
    sim.options.depth = depth.value === 'mixed' ? 'mixed' : Number(depth.value);
  }).catch(() => {});
}

async function start() {
  callIn.hangUp();
  backdrops?.stop();
  const target = Number(count.value);
  const session = game = { target, cues: new Map(), counter: new Counter(), reps: 0, lastNudge: 0, simulated: simulated() };
  interview = null;
  report.hide();
  umpire.hide();
  diary.close();
  if (recorder?.state === 'recording') recorder.stop();
  ui.setTalking(false);
  ui.setState('loading');
  ui.setReps(0, target);
  // On a phone the menus are below the match, so bring it back into view.
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  ui.showLine('');
  ui.showHint('');
  try {
    speaker.resume();
    keepAwake(session);
    // The player first: a set that cannot start must not use up one of the day's commentaries.
    const sim = session.simulated ? await openSimulator() : DEMO ? null : await openCamera(session);
    if (game !== session) return;
    const [cues, pose, numbers] = await Promise.all([
      loadCues(session),
      DEMO ? null : loadPose().catch(() => { if (session.simulated) return null; throw new Error('Could not load the rep counter. Check your internet.'); }),
      recordedNumbers(target).catch(() => []), // the set is fine without them
    ]);
    if (pose && !sim) await background.ready().catch(() => backdrops.fail());
    if (game !== session) return;
    session.cues = new Map(cues.map(cue => [cue.id, cue]));
    session.numbers = numbers;
    ui.showHint(session.note ?? '');
    ui.setState('playing');
    checkSound();
    if (sim || !DEMO) {
      session.sim = sim;
      session.pose = pose;
      sim?.open();
      setSimulation();
      watch(session);
    }
    if (!await countdown(session)) return;
    session.lastMove = performance.now();
    session.counter = sim && !session.pose && (squat || pushup) ? simulatorCounter(pushup) : new Counter();
    session.live = true;
    ui.controls.pause.disabled = false;
    ui.showPause(false);
    sim?.begin();
    call('start');
    if (DEMO && !sim) session.timer = setInterval(() => { if (!session.paused) onRep(performance.now()); }, 1000 * (EXERCISES[exercise].pace ?? 1.8));
  } catch (error) {
    if (game !== session) return;
    stop('idle');
    ui.showHint(error.message);
    if (error.noCamera && shows3D()) ui.offer('Watch our athlete instead', () => {
      player.value = 'woman';
      choosePlayer();
      start();
    });
  }
}

// Phones dim their screen when nobody touches it, which is all through a set.
async function keepAwake(session) {
  const lock = await navigator.wakeLock?.request('screen').catch(() => null);
  if (game === session) session.lock = lock; else lock?.release();
}

// What the AI sees in this frame. A simulated set can go on without it.
function look(session, picture, now) {
  try {
    return session.pose?.detectForVideo(picture, now);
  } catch (error) {
    if (!session.sim) throw error;
    session.pose = null;
    if (squat || pushup) session.counter = simulatorCounter(pushup);
  }
}

// Draw the player's background over the camera, or go back to the plain picture if that is too much here.
function dressUp(seen) {
  try {
    if (backdrop.paint(seen, ui.camera)) return;
    backdrops.fail('The background was too slow on this device, so you have the plain camera.');
  } catch {
    backdrops.fail();
  }
  backdrop.clear();
}

// What the AI reads from the picture of a 3D athlete, next to the truth.
function compare(seen, real) {
  const bend = ({ angles }) => Math[exercise === 'jacks' ? 'max' : 'min'](...angles.filter(Number.isFinite));
  if (EXERCISES[exercise].pace) return ''; // only the count matters
  const joint = { pushups: 'Elbow', pullups: 'Elbow', jacks: 'Arm' }[exercise] ?? 'Knee', truth = `${Math.round(bend(real))}°`;
  if (!seen) return `${joint}: ${truth}`;
  return Number.isFinite(bend(seen)) ? `${joint}: AI sees ${Math.round(bend(seen))}°, really ${truth}` : '';
}

function watch(session) {
  const picture = session.sim?.canvas ?? ui.camera;
  let lastFrame = -1, time = 0, before = performance.now();
  const step = () => {
    if (game !== session) return;
    const now = performance.now();
    if (session.paused) { before = now; return requestAnimationFrame(step); } // a pause is not part of the rep
    const frame = session.sim ? now : ui.camera.currentTime;
    if (frame !== lastFrame) {
      lastFrame = frame;
      let seen;
      try {
        seen = look(session, picture, now);
      } catch (error) {
        console.error(error);
        stop('idle');
        return ui.showHint('The counter stopped. Press Start set to go again.');
      }
      if (!session.sim && background.on()) dressUp(seen);
      background.release(seen);
      const world = seen?.worldLandmarks[0];
      const { sim } = session, aspect = (picture.videoWidth || picture.width) / (picture.videoHeight || picture.height);
      let reading = read(seen?.landmarks[0], world, aspect);
      ui.drawPose(seen?.landmarks[0], reading.angles, picture);
      if (sim) {
        // The athlete's own joints: to compare with, and to count from if there is no detector.
        const joints = rigPoints(sim.pose), real = read(joints, joints, 1);
        ui.showReading(compare(seen && reading, real));
        if (!seen) reading = pushup || squat ? { ...real, angle: pushup ? sim.elbow : sim.knee, clearance: sim.clearance } : real;
      } else ui.showHint(reading.hint ?? (reading.angle === null ? 'Step back so I can see your legs.' : session.live ? '' : session.note ?? ''));
      // The athlete slows down with the picture on a slow computer, so its clock does too.
      time += session.sim ? Math.min(100, now - before) : now - before;
      before = now;
      const event = session.live ? feed(session.counter, reading, time) : null;
      if (event === 'rep') onRep(now);
      if (event === 'shallow') {
        session.lastMove = now;
        nudge('shallow', now);
      }
    }
    if (game === session && session.live && !session.sim && now - session.lastMove > IDLE_MS) nudge('idle', now);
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
  if (!call(`rep_${game.reps}`)) countAloud(game.reps);
  if (game.reps < game.target) return;
  const oldBest = getBest();
  const { cues, target, sim, pose, note = '' } = game;
  const mine = !DEMO && !sim; // a simulated set is not the player's own
  if (mine && target > oldBest) saveBest(target);
  ui.showBest(getBest());
  const spoken = language.value;
  const { squats } = game.counter;
  stop('done', false);
  ui.showHint(note);
  if (!DEMO) report.offer({ language: spoken, target, best: mine ? oldBest : 0, exercise, watched: !mine });
  if (mine) {
    diary.add(target, spoken, exercise);
    coach.finished(target, exercise);
  }
  umpire.offer(spoken, squats, exercise);
  if (sim) ui.showReading(pose ? `The AI counted ${target} full ${many}.` : `Simulation complete: ${target} full ${many}.`);
  const question = cues.get('interview');
  const lastLine = playing;
  if (!question || !lastLine) return;
  lastLine.onended = () => {
    // Skip it if they have already moved on to a new set or a voice command.
    if (playing !== lastLine || game || recorder?.state === 'recording') return;
    say('interview', question.text, question.clip, question.by);
    interview = { question: question.text, reps: target, language: spoken, watched: !mine };
    inviteAnswer();
  };
}

function inviteAnswer(problem = '') {
  talk.textContent = 'Answer out loud';
  ui.showHint(problem || (interview.watched ? 'Post-match interview! Our athlete is out of breath, so speak for them.' : 'Post-match interview! Tap the button and talk.'));
  ui.offer('Answer out loud', () => talk.click());
  ui.offerTyping(words => { speaker.resume(); answer(words); });
}

function stop(state, quiet = true) {
  ui.controls.pause.disabled = true;
  clearInterval(game?.timer);
  game?.sim?.halt();
  ui.showCountdown();
  game?.stream?.getTracks().forEach(t => t.stop());
  game?.lock?.release();
  ui.camera.srcObject = null;
  backdrop.clear();
  ui.drawPose();
  game = null;
  if (quiet) silence();
  ui.setState(state);
}

async function record(hint, longest = SPEECH_MS, listen = () => {}) {
  callIn.hangUp();
  silence(); // so the microphone doesn't hear the commentator
  sound.listening(true);
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    .catch(() => { sound.listening(false); throw new Error('Allow the microphone to say it out loud.'); });
  const chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = e => chunks.push(e.data);
  const stopped = new Promise(done => { recorder.onstop = done; });
  recorder.start();
  const timer = setTimeout(() => recorder.stop(), longest);
  ui.setTalking(true);
  ui.showHint(hint);
  const deafen = listen(stream);
  await stopped;
  deafen?.();
  clearTimeout(timer);
  stream.getTracks().forEach(t => t.stop());
  sound.listening(false);
  ui.setTalking(false);
  ui.showHint('Listening back…');
  const blob = new Blob(chunks, { type: recorder.mimeType });
  const body = new FormData();
  body.append('audio', blob, blob.type.includes('mp4') ? 'speech.mp4' : 'speech.webm');
  return body;
}

// Out loud, or typed by somebody without a microphone.
async function answer(words) {
  const mine = interview;
  try {
    let body;
    if (words) {
      silence();
      ui.setTalking(false);
      ui.showHint('The commentator is thinking…');
      body = new FormData();
      body.append('typed', words);
    } else body = await record('Go on, the microphone is yours.');
    if (interview !== mine) return; // they started a new set
    talk.disabled = true;
    for (const key of ['question', 'reps', 'language']) body.append(key, mine[key]);
    body.append('exercise', exercise);
    const reply = await api('/api/interview', { method: 'POST', body });
    const clip = await decode(reply.audio);
    if (interview !== mine) return;
    interview = null;
    ui.showHint(`You said: ${reply.heard}`);
    say('reply', reply.text, clip, 'woman');
  } catch (error) {
    if (interview !== mine) return;
    ui.setTalking(false);
    inviteAnswer(error.message);
  } finally {
    if (!game) talk.disabled = false;
  }
}

function fetchReview({ language: spoken, squats, exercise }) {
  return api('/api/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: spoken, squats: squats.slice(-60), exercise }),
  });
}

// The umpire and the coach wait for the commentator, and stay quiet if the player is talking or has moved on.
const speakReview = ({ verdict, tip, audio }, current) => speakNext('umpire', `${verdict} ${tip}`, audio, current);

async function speakNext(id, text, audio, current) {
  const clip = await decode(audio);
  while (playing && !playing.over) {
    await playing.finished;
    await new Promise(done => setTimeout(done, 100)); // the interview question may follow at once
  }
  if (!current() || game || callIn.active() || recorder?.state === 'recording') return;
  say(id, text, clip);
}

// What a live call starts with: the language, and how the last set went.
function aboutPlayer() {
  const just = umpire.lastSet(), before = diary.lastSet();
  let last_set = 'The player has not done a set yet.';
  if (just) last_set = simulated() ? `The 3D player in the simulator just did ${just} The caller only watched.` : `The player just did ${just}`;
  else if (before) last_set = `The player's last set was ${before}.`;
  return { language: config.languages[language.value].replace('Indian ', ''), last_set };
}

// The picker's card: the language chosen there, and quiet when a section is closed.
export const speakIn = myVoice.speakIn;
export function hush() {
  callIn.hangUp();
  clearTheLine();
}

function clearTheLine() {
  if (game) stop('idle');
  if (recorder?.state === 'recording') recorder.stop();
  silence();
}

async function command() {
  const body = await record(`Say something like "fifteen ${many}", in your language.`);
  if (game) return;
  body.append('exercise', exercise);
  const said = await api('/api/command', { method: 'POST', body });
  if (game) return; // they pressed Start while we were listening
  if (said.language) myVoice.speakIn(said.language);
  if (said.target) pickCount(said.target);
  ui.showHint(`Heard: ${said.heard}`);
  if (said.start) start();
}

// Record a note for the diary. A second tap on the same button ends the recording.
async function takeNote(button) {
  if (recorder?.state === 'recording') { recorder.stop(); return ''; }
  speaker.resume();
  interview = null; // the note replaces any interview still waiting
  const spoken = diary.languageOfNote();
  const label = button.textContent;
  button.textContent = 'Done talking';
  try {
    const body = await record('Tell your diary how it went.');
    button.disabled = true;
    body.append('language', spoken);
    const { text } = await api('/api/note', { method: 'POST', body });
    if (!game) ui.showHint('');
    return text;
  } finally {
    button.textContent = label;
    button.disabled = false;
    if (!game) ui.setTalking(false);
  }
}

// Record the player's voice, to call sets with. A second tap ends the recording.
async function takeVoice(button) {
  if (recorder?.state === 'recording') { recorder.stop(); return null; }
  if (game) stop('idle');
  speaker.resume();
  interview = null;
  button.textContent = 'Done reading';
  try {
    const body = await record('Read the line aloud.', VOICE_MS, stream => {
      const mine = recorder;
      return myVoice.follow(stream, speaker, () => { if (mine.state === 'recording') mine.stop(); });
    });
    return await speaker.decodeAudioData(await body.get('audio').arrayBuffer());
  } finally {
    if (!game) { ui.showHint(''); ui.setTalking(false); }
  }
}

// A week from the coach, or a change to the one they made.
function askCoach(path, body) {
  speaker.resume();
  return api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      language: language.value,
      best: { squats: getBest(bestKey('squats')), pushups: getBest(bestKey('pushups')) },
      weekday: new Date().toLocaleDateString('en-US', { weekday: 'long' }),
      ...body,
    }),
  });
}

// Set the arena up for today's set. The player still presses Start, so they can get in place.
function playToday(day) {
  if (game) return;
  if (PICKING) return void dispatchEvent(new CustomEvent('todays-set', { detail: day }));
  if (day.exercise !== exercise) return location.assign(`/arena?workout=${EXERCISES[day.exercise].move}&reps=${day.reps}`);
  tools.close();
  pickCount(day.reps);
  ui.showHint(`Today's set is ${day.reps} ${many}. Press Start set when you are in place.`);
}

// Phone photos are huge; Document AI only needs to read the writing.
async function shrink(file) {
  if (!file.type.startsWith('image/')) return file;
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return file;
  const scale = Math.min(1, 1800 / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  return new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.9));
}

function pickCount(target) {
  if (![...count.options].some(option => Number(option.value) === target)) {
    const next = [...count.options].find(option => Number(option.value) > target);
    count.add(new Option(target, target), next ?? null);
  }
  count.value = target;
  ui.showTargets();
  ui.setReps(0, target);
  ui.showHint(''); // whatever it said about the old target
}

// What the plan asks for: how many reps to set up, and a sentence about it.
export async function askPlan(file, exercise) {
  const body = new FormData();
  body.append('plan', await shrink(file), file.name);
  body.append('language', language.value);
  body.append('exercise', exercise);
  const { sets, reps, target } = await api('/api/plan', { method: 'POST', body });
  const asked = `Your plan says ${sets} ${sets === 1 ? 'set' : 'sets'} of ${reps} ${EXERCISES[exercise].many}.`;
  return { target, summary: target === reps ? `${asked} Ready for one set.` : `${asked} One set here is ${target}.` };
}

async function readPlan(file) {
  plan.disabled = true;
  ui.showHint('Reading your plan…');
  try {
    const { target, summary } = await askPlan(file, exercise);
    if (game) return;
    pickCount(target);
    ui.showHint(summary);
  } catch (error) {
    if (!game) ui.showHint(error.message);
  } finally {
    if (!game) plan.disabled = false;
  }
}

plan.addEventListener('click', () => planFile.click());
planFile.addEventListener('change', () => {
  const [file] = planFile.files;
  planFile.value = ''; // so the same photo can be picked again
  if (file) readPlan(file);
});
player.addEventListener('change', choosePlayer);
speed.addEventListener('input', setSimulation);
depth.addEventListener('change', setSimulation);

ui.controls.stop.addEventListener('click', () => {
  if (game) stop('idle');
});
ui.controls.pause.addEventListener('click', () => {
  if (!game?.live) return;
  game.paused = !game.paused;
  if (game.paused) {
    if (!squat && !game.sim) game.counter.resetMotion();
    silence();
    ui.showCountdown();
  } else {
    game.lastMove = performance.now();
  }
  if (game.sim) setSimulation();
  ui.showPause(game.paused);
});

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

const backdrop = background.painter(document.getElementById('backdrop'));
const config = await api('/api/config');
ui.setup(config);
const hindiDemo = DEMO && ['lunges', 'jacks'].includes(exercise)
  ? import('./demo.js').then(m => m.loadRecordedClips(speaker, exercise)).catch(() => null)
  : null;
if (EXERCISES[exercise].pace) speed.value = '3.2'; // at the athlete's own pace
if (hindiDemo) speed.value = '1.9'; // 3.5 seconds per rep leaves room for the final call
if (!squat && DEMO && !simulated()) player.value = 'man';
umpire.setup(fetchReview, speakReview);
if (config.calls) callIn.setup(aboutPlayer, clearTheLine);
diary.setup(takeNote);
if (!DEMO) {
  myVoice.setup(takeVoice, config.languages);
  coach.setup(askCoach, ({ message, audio }, current) => speakNext('coach', message, audio, current), playToday);
}
const backdrops = PICKING ? null : background.setup(document.getElementById('backgrounds'), () => Boolean(game));
report.setup(config.languages);
const tools = PICKING ? null : ui.arenaTools({
  now: () => ({ exercise, language: language.value }),
  setTarget: pickCount,
  load: async () => ({ askPlan, speakIn, hush }),
});
const asked = Number(new URLSearchParams(location.search).get('reps')); // the coach may ask for any number
const [fewest, most] = config.limits[exercise];
if (asked >= fewest && asked <= most) pickCount(Math.round(asked)); else ui.setReps(0, count.value);
ui.showBest(getBest());
ui.setState('idle');
if (simulated() && !PICKING) choosePlayer(); // the browser remembered it after a reload
count.addEventListener('change', () => { ui.setReps(0, count.value); ui.showHint(''); });
if (DEMO) ui.showHint(`Demo: pretend ${many} and recorded commentary.`);
else if (!config.key_set) ui.showHint('No API key yet. Add SARVAM_API_KEY to .env and restart, or open /?demo=1.');

// Everything was chosen in the picker, so go straight to the countdown. A browser that wants a tap
// before it plays any sound shows the card instead.
if (ui.straightIn) {
  const address = new URL(location.href);
  address.searchParams.delete('go');
  history.replaceState(null, '', address); // a reload does not start another set
  const audible = await Promise.race([speaker.resume().then(() => true), new Promise(done => setTimeout(done, 600))]);
  if (audible) start(); else ui.showCard();
}

// Arrived by a link to one of the parts in the card.
if (location.hash.length > 1) tools?.open(location.hash.slice(1));
