import { simulatorCounter, PushupCounter, pushupFrame, SquatCounter, kneeAngle, kneeAngles } from './reps.js';
import { loadPose } from './pose.js';
import * as ui from './ui.js';
import * as report from './report.js';
import * as diary from './diary.js';
import * as umpire from './umpire.js';
import * as callIn from './call.js';
import * as myVoice from './myvoice.js';
import * as coach from './coach.js';

const IDLE_MS = 7000;
const NUDGE_GAP_MS = 10000; // never nag more often than this
const SPEECH_MS = 8000; // longest recording
const VOICE_MS = 20000; // longest recording of the player's voice; it normally stops itself
const { pushup } = ui;
const Counter = pushup ? PushupCounter : SquatCounter;
const BEST_KEY = pushup ? 'commentary-box-pushup-best' : 'commentary-box-best';
// ?demo=1 plays a pretend set: no camera, no API key, no sound.
const DEMO = !pushup && new URLSearchParams(location.search).has('demo');

const speaker = new AudioContext();
const output = speaker.createGain();
output.connect(speaker.destination);
ui.controls.mute.addEventListener('click', () => {
  const muted = output.gain.value !== 0;
  if (muted && pushup) silence();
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
  if (pushup) window.speechSynthesis?.cancel();
  playing?.stop();
  playing = undefined;
  ui.setTalkingHeads(false);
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
  if (pushup && output.gain.value && window.speechSynthesis) {
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = 'en-IN';
    speech.onstart = () => ui.setTalkingHeads(true);
    speech.onend = speech.onerror = () => ui.setTalkingHeads(false);
    window.speechSynthesis.speak(speech);
  }
  if (!clip) return;
  playing = speaker.createBufferSource();
  playing.buffer = clip;
  playing.connect(output);
  const clipPlaying = playing;
  clipPlaying.finished = new Promise(done => clipPlaying.addEventListener('ended', () => { clipPlaying.over = true; done(); }));
  playing.start();
  ui.setTalkingHeads(true);
  clipPlaying.finished.then(() => { if (playing === clipPlaying) ui.setTalkingHeads(false); });
}

// In the player's own voice if they recorded it, or the usual one if that does not work out.
async function askForSet(set) {
  const voice = myVoice.voice();
  if (voice) {
    const session = game;
    ui.showHint('Learning your voice. This takes about ten seconds…');
    const body = new FormData();
    body.append('audio', voice, 'voice.wav');
    body.append('consent', 'yes');
    for (const key in set) body.append(key, set[key]);
    try {
      return await api('/api/my-set', { method: 'POST', body });
    } catch (error) {
      if (game === session) myVoice.problem(`The usual commentator called this set, because your voice did not work: ${error.message}`);
    } finally {
      if (game === session) ui.showHint('');
    }
  }
  return api('/api/set', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(set),
  });
}

async function loadCues(target) {
  if (pushup) {
    const cues = [
      { id: 'start', text: 'Straight arms first. Lower, then press up.' },
      { id: 'idle', text: 'Ready for the next push-up?' },
      { id: 'shallow', text: 'Lower your chest closer to the floor. That one didn’t count.' },
    ];
    for (let n = 1; n <= target; n++) {
      cues.push({ id: 'rep_' + n, text: n === target ? 'Set complete!' : n === 1 ? 'First push-up!' : n + ' push-ups!' });
    }
    return cues;
  }
  if (DEMO) return (await import('./demo.js')).demoCues(target);
  const { cues } = await askForSet({ language: language.value, target, best: getBest() });
  return Promise.all(cues.map(async cue => ({ ...cue, clip: await decode(cue.audio) })));
}

async function openCamera(session) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } })
    .catch(() => { throw new Error('Allow the camera so we can count your reps.'); });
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

async function openSimulator() {
  const who = player.value;
  simulator ??= (pushup
    ? import('./demo.js').then(m => m.createPushupSimulator(ui.simulator))
    : import('./simulator.js').then(m => m.createSimulator(ui.simulator)))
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
    if (player.value === who) ui.showHint('Could not start the simulator. It needs the internet and a browser with 3D graphics.');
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
    const [cues, pose, sim] = await Promise.all([
      loadCues(target),
      DEMO || session.simulated ? null : loadPose().catch(() => { throw new Error('Could not load the rep counter. Check your internet.'); }),
      session.simulated ? openSimulator() : DEMO ? null : openCamera(session),
    ]);
    if (game !== session) return;
    session.cues = new Map(cues.map(cue => [cue.id, cue]));
    ui.setState('playing');
    if (sim || !DEMO) {
      session.sim = sim;
      // Keep the visual pose overlay optional for simulated sets.
      if (sim) loadPose().then(detector => {
        if (game === session) session.overlay = detector;
      }).catch(() => {});
      sim?.open();
      setSimulation();
      watch(session, pose);
    }
    if (!await countdown(session)) return;
    session.lastMove = performance.now();
    session.counter = sim ? simulatorCounter(pushup) : new Counter();
    session.live = true;
    ui.controls.pause.disabled = false;
    ui.showPause(false);
    sim?.begin();
    call('start');
    if (DEMO && !sim) session.timer = setInterval(() => { if (!session.paused) onRep(performance.now()); }, 1800);
  } catch (error) {
    if (game !== session) return;
    stop('idle');
    ui.showHint(error.message);
  }
}

function watch(session, pose) {
  const picture = session.sim?.canvas ?? ui.camera;
  let lastFrame = -1;
  const step = () => {
    if (game !== session) return;
    const now = performance.now();
    if (session.paused) return requestAnimationFrame(step);
    const frame = session.sim ? now : ui.camera.currentTime;
    if (frame !== lastFrame) {
      lastFrame = frame;
      let angle, clearance;
      if (session.sim) {
        if (pushup) clearance = session.sim.clearance;
        angle = pushup ? session.sim.elbow : session.sim.knee;
        if (session.overlay) {
          try {
            const seen = session.overlay.detectForVideo(picture, now);
            const world = seen.worldLandmarks[0];
            ui.drawPose(seen.landmarks[0], pushup ? pushupFrame(world).angles : kneeAngles(world), picture);
          } catch {
            session.overlay = null;
            ui.drawPose();
          }
        }
        ui.showReading(`${pushup ? 'Elbow' : 'Knee'}: ${Math.round(angle)}°`);
      } else {
        const seen = pose.detectForVideo(picture, now);
        const world = seen.worldLandmarks[0];
        const reading = pushup ? pushupFrame(world) : null;
        clearance = reading?.clearance;
        angle = pushup ? reading.angle : kneeAngle(world);
        ui.drawPose(seen.landmarks[0], pushup ? reading.angles : kneeAngles(world), picture);
        ui.showHint(pushup ? reading.hint : angle === null ? 'Step back so I can see your legs.' : '');
      }
      const event = session.live ? session.counter.update(angle, now, clearance) : null;
      if (event === 'rep') onRep(now);
      if (event === 'shallow') {
        session.lastMove = now;
        nudge('shallow', now);
      }
    }
    if (game === session && session.live && now - session.lastMove > IDLE_MS) nudge('idle', now);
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
  const { cues, target, sim } = game;
  const mine = !DEMO && !sim; // a simulated set is not the player's own
  if (mine && target > oldBest) saveBest(target);
  ui.showBest(getBest());
  const spoken = language.value;
  const { squats } = game.counter;
  stop('done', false);
  if (pushup) {
    ui.showHint(`${target} push-ups completed${sim ? ' in simulation' : ''}.`);
    return;
  }
  if (mine) {
    report.offer({ language: spoken, target, best: oldBest });
    diary.add(target, spoken);
    coach.finished(target);
  }
  umpire.offer(spoken, squats);
  if (sim) return ui.showReading(`Simulation complete: ${target} full squats.`);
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
  ui.controls.pause.disabled = true;
  clearInterval(game?.timer);
  game?.sim?.halt();
  ui.showCountdown();
  game?.stream?.getTracks().forEach(t => t.stop());
  ui.camera.srcObject = null;
  ui.drawPose();
  game = null;
  if (quiet) silence();
  ui.setState(state);
}

async function record(hint, longest = SPEECH_MS, listen = () => {}) {
  callIn.hangUp();
  silence(); // so the microphone doesn't hear the commentator
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    .catch(() => { throw new Error('Allow the microphone to say it out loud.'); });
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

function fetchReview({ language: spoken, squats }) {
  return api('/api/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: spoken, squats: squats.slice(-60) }),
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
  const just = umpire.lastSet(), before = diary.lastSquats();
  let last_set = 'The player has not done a set yet.';
  if (just) last_set = simulated() ? `The 3D player in the simulator just did ${just} The caller only watched.` : `The player just did ${just}`;
  else if (before) last_set = `The player's last set was ${before} squats.`;
  return { language: config.languages[language.value].replace('Indian ', ''), last_set };
}

function clearTheLine() {
  if (game) stop('idle');
  if (recorder?.state === 'recording') recorder.stop();
  silence();
}

async function command() {
  const body = await record('Say something like "fifteen squats", in your language.');
  if (game) return;
  const said = await api('/api/command', { method: 'POST', body });
  if (game) return; // they pressed Start while we were listening
  if (said.language) myVoice.speakIn(said.language);
  if (said.target) count.value = said.target;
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
      best: getBest(),
      weekday: new Date().toLocaleDateString('en-US', { weekday: 'long' }),
      ...body,
    }),
  });
}

// Set the arena up for today's squats. The player still presses Start, so they can get in place.
function playToday(squats) {
  if (game) return;
  pickCount(squats);
  ui.showHint(`Today's set is ${squats} squats. Press Start set when you are in place.`);
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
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
  ui.setReps(0, target);
}

async function readPlan(file) {
  plan.disabled = true;
  ui.showHint('Reading your plan…');
  try {
    const body = new FormData();
    body.append('plan', await shrink(file), file.name);
    body.append('language', language.value);
    const found = await api('/api/plan', { method: 'POST', body });
    if (game) return;
    pickCount(found.target);
    const asked = `Your plan says ${found.sets} ${found.sets === 1 ? 'set' : 'sets'} of ${found.reps} squats.`;
    ui.showHint(found.target === found.reps ? `${asked} Ready for one set.` : `${asked} One set here is ${found.target}.`);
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
    if (pushup && !game.sim) game.counter.resetMotion();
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

const config = await api('/api/config');
ui.setup(config);
if (pushup) {
  if (new URLSearchParams(location.search).has('demo') && !simulated()) player.value = 'man';
} else {
  umpire.setup(fetchReview, speakReview);
  if (config.calls) callIn.setup(aboutPlayer, clearTheLine);
  diary.setup(takeNote);
  if (!DEMO) {
    myVoice.setup(takeVoice, config.languages);
    coach.setup(askCoach, ({ message, audio }, current) => speakNext('coach', message, audio, current), playToday);
  }
  report.setup(config.friend_languages);
}
ui.setReps(0, count.value);
ui.showBest(getBest());
ui.setState('idle');
if (simulated()) choosePlayer(); // the browser remembered it after a reload
count.addEventListener('change', () => ui.setReps(0, count.value));
if (DEMO) ui.showHint('Demo: pretend squats and sample lines.');
else if (!pushup && !config.key_set) ui.showHint('No API key yet. Add SARVAM_API_KEY to .env and restart, or open /?demo=1.');
