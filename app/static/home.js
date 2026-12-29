// The home page film. Every element with data-key is a place the camera goes when that
// element is in the middle of the window; scrolling moves it from one to the next.
import * as T from 'three';
import { SUN, makeGround, makeRenderer, mandalaPoints, takeSeat, wordPoints } from './ground.js';
import { mouthShapes } from './lips.js';
import { presenters } from './presenters.js';
import { makeAthlete, makePerson } from './person.js';
import { makeFinish } from './finish.js';
import { goLive } from './monitors.js';

const $ = s => document.querySelector(s);
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(pointer: coarse)').matches || innerWidth < 700;

// ---------- Words ----------

const LINEUP = [ // who does what, and what to say about it
  ['pushup', 'man', 'Push-ups', 'Chest, shoulders, arms', 'One straight line from head to heel, all the way down.'],
  ['skip', 'woman', 'Skipping', 'Calves, lungs, timing', 'Small jumps. The wrists turn the rope, not the arms.'],
  ['pullup', 'man', 'Pull-ups', 'Back, arms, grip', 'Hang long, then bring the chin over the bar.'],
  ['jack', 'woman', 'Jumping jacks', 'Shoulders, legs, lungs', 'Out and in on the beat, landing softly.'],
  ['lunge', 'man', 'Lunges', 'Legs, hips, balance', 'Front shin upright, back knee almost to the grass.'],
  ['run', 'woman', 'Running', 'Legs, lungs, heart', 'Tall through the hips, quick light steps.'],
];
const STACK = [
  ['Cowork', 'Plans your week', 'Say what you want from the new year. An agent plans seven days of squats and push-ups, and changes them when you ask.'],
  ['Document AI', 'Reads your plan', 'Show it a photo of your workout plan and it finds how many squats you owe.'],
  ['Saaras', 'Hears you', 'Say “fifteen squats, let’s go” in your language. No form to fill in.'],
  ['Prism', 'Decides', 'Turns what you said into a target. Afterwards it hears whether you are proud, tired or hurt.'],
  ['Sarvam 105B', 'Writes the call', 'The whole set is written before you start, so no line ever arrives late.'],
  ['Bulbul', 'Says it out loud', 'Voices every line, with real sports voices in Hindi and English.'],
  ['Content Studio', 'Borrows your voice', 'Read one line aloud and your own voice calls the set, in English or any of ten Indian languages.'],
  ['Token Factory', 'Umpires', 'An open model rules on your set from the depth and time of each squat.'],
  ['Sarvam Translate', 'Tells a friend', 'Puts your match report in a friend’s language. There are eleven to pick from.'],
  ['Dictate', 'Keeps the diary', 'Say how it went and it becomes a tidy note, kept on your device.'],
  ['Voice Agents', 'Takes your call', 'Ring the commentator for three minutes. Interrupt, or switch language midway.'],
];
const VOICES = [ // button, the word the crowd spells, its typeface, the line that is spoken
  ['hi', 'हिन्दी', 'शाबाश', 'Tiro Devanagari Hindi', '10 squats पूरे, क्या शानदार सेट था!'],
  ['en', 'English', 'Well played', 'Tiro Devanagari Hindi', 'Ten squats complete, huge celebration!'],
  ['bn', 'বাংলা', 'শাবাশ', 'Tiro Bangla', 'দশটা squat শেষ, কী বিশাল সেলিব্রেশন!'],
  ['gu', 'ગુજરાતી', 'શાબાશ', 'Noto Serif Gujarati', 'દસ squats પૂરા, જબરદસ્ત ઉજવણી!'],
  ['kn', 'ಕನ್ನಡ', 'ಶಭಾಷ್', 'Tiro Kannada', 'ಹತ್ತು ಸ್ಕ್ವಾಟ್ಸ್ ಕಂಪ್ಲೀಟ್, ಭಾರಿ ಸಂಭ್ರಮ!'],
  ['mr', 'मराठी', 'शाब्बास', 'Tiro Devanagari Hindi', 'दहा squats पूर्ण, काय जल्लोष आहे!'],
  ['pa', 'ਪੰਜਾਬੀ', 'ਸ਼ਾਬਾਸ਼', 'Tiro Gurmukhi', 'ਦਸ squats ਪੂਰੇ, ਬਹੁਤ ਵੱਡਾ ਜਸ਼ਨ!'],
  ['ta', 'தமிழ்', 'சபாஷ்', 'Tiro Tamil', 'பத்து முடிஞ்சது, மாபெரும் வெற்றி கொண்டாட்டம்!'],
  ['te', 'తెలుగు', 'శభాష్', 'Tiro Telugu', 'పది squats సెట్ పూర్తయింది, భారీ celebration!'],
  ['ml', 'മലയാളം', 'ശാബാഷ്', 'Noto Serif Malayalam', 'പത്ത് squats പൂർത്തിയായി, എന്തൊരു ആഘോഷം!'],
  ['od', 'ଓଡ଼ିଆ', 'ସାବାସ', 'Noto Serif Oriya', 'ଦଶଟି squats ସରିଲା, କି ଚମତ୍କାର ସେଟ୍!'],
];
const BANTER = [ // a real exchange, written by Sarvam 105B and voiced by Bulbul
  ['box-r1', 'man', 'नौ स्क्वाट पूरे, बस एक बाकी!'], ['box-s1', 'woman', 'सिर्फ एक बचा, पूरा मैदान खड़ा है!'],
  ['box-r2', 'man', 'दसवाँ नीचे जा रहा है, बहुत गहरा!'], ['box-s2', 'woman', 'दस में से दस पूरे हुए!'],
];

$('#moves').innerHTML = LINEUP.map(([move, , name, works, tip]) => `
  <article class="step" data-key="${move}"><div><h2>${name}</h2><p class="works">${works}</p><p>${tip}</p></div></article>`).join('');
$('#stack').insertAdjacentHTML('beforeend', STACK.map(([name, does, how], i) => `
  <article class="step" data-key="ring" data-ring="${i}"><div><p class="works">${name}</p><h2>${does}</h2><p>${how}</p></div></article>`).join(''));
$('#languages').innerHTML = VOICES.map(([code, name]) => `<button type="button" lang="${code}" data-code="${code}" aria-pressed="false">${name}</button>`).join('');

// ---------- Where the camera goes ----------

const WOMAN = [-17, 0, 2], lineX = i => -9 + i * 6.6, LINE_Z = 2; // metres apart, so nobody stands behind the words
// at, to: camera and what it looks at. fov: degrees. wide: tan of half the narrowest view across.
// side: which way the subject sits from the middle. lift: how far up a tall screen it moves. mist: strength behind the words, and from where.
const KEYS = {
  box: { at: [0, 13.98, 65.1], to: [0, 14.42, 50], fov: 46, wide: 0.4, lift: 0.075 },
  arch: { at: [0, 14.1, 60.4], to: [0, 13.2, 40], fov: 50, wide: 0.45, pass: true },
  over: { at: [-3, 14.5, 46], to: [2, 3.6, 0], fov: 54, wide: 0.55, mist: 0.96, side: -0.5 },
  down: { at: [-11, 4.2, 19], to: [-17, 1, 2], fov: 42, wide: 0.4, pass: true },
  knee: { at: [-17.7, 1.12, 7.4], to: [-17, 0.9, 2], fov: 27, wide: 0.23, mist: 1, side: 1 },
  deep: { at: [-13.8, 1.0, 5.6], to: [-17, 0.9, 2], fov: 28, wide: 0.23, mist: 1, side: 1 },
  ...Object.fromEntries(LINEUP.map(([move], i) => [move, {
    at: [lineX(i) + { pushup: 1.2, skip: 1.6, pullup: -1.9, jack: 0.4, lunge: 2.2, run: 1.5 }[move], move === 'pushup' ? 0.75 : 1.25, LINE_Z + { pushup: 5.2, pullup: 7.2 }[move] || 0],
    to: [lineX(i), { pushup: 0.42, pullup: 1.35 }[move] ?? 0.98, LINE_Z], fov: move === 'jack' || move === 'skip' ? 29 : 26, wide: move === 'jack' ? 0.3 : 0.25, mist: 1, side: 1,
  }])),
  voices: { at: [0, 8, 24], to: [0, 20, -34], fov: 56, wide: 0.27, mist: 0.96 },
  above: { at: [0, 46, 34], to: [0, 14, 2], fov: 56, wide: 0.6, mist: 0.96 },
  ring: { at: [0, 58, 10], to: [0, 15, 0], fov: 56, wide: 0.62, mist: 1, side: 0.9 },
  ready: { at: [0, 14.0, 57.5], to: [0, 13.42, 62], fov: 37, wide: 0.34 },
};
for (const [move] of LINEUP) if (!KEYS[move].at[2] || KEYS[move].at[2] < 4) KEYS[move].at[2] = LINE_Z + 6;

const stops = [...document.querySelectorAll('[data-key]')].map(el => ({ el, name: el.dataset.key, ring: Number(el.dataset.ring ?? -1), key: KEYS[el.dataset.key] }));
function measure() {
  for (const s of stops) {
    const box = s.el.getBoundingClientRect();
    s.y = Math.max(0, box.top + scrollY + box.height / 2 - innerHeight / 2);
    if (s.el.matches('.wide') || (innerWidth < innerHeight && s.el.matches('.step'))) s.y = box.bottom + scrollY - innerHeight;
  }
}

// What the 3D scene adds to the sound, once it is there
const show = { desk: null, picked: 0, chosen: false, spell() {}, cheer() {} };
const press = index => [...$('#languages').children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));

// ---------- Sound ----------

const caption = $('#caption'), voice = new Audio();
let playing = 0;
const lipsOf = async file => mouthShapes(await new OfflineAudioContext(1, 1, 24000).decodeAudioData(await (await fetch(file)).arrayBuffer()));
const speak = (name, text, lang, who = '') => new Promise(done => {
  voice.onended = voice.onpause = voice.onerror = () => { show.desk?.talk(null); caption.classList.remove('on'); done(); };
  voice.src = `/static/voices/${name}.mp3`;
  show.desk?.talk(who);
  if (who) lipsOf(voice.src).then(shape => { if (show.desk?.talking === who) show.desk.talk(who, () => shape(voice.currentTime)); }).catch(() => {}); // without it, the hands still talk
  caption.textContent = text; caption.lang = lang; caption.classList.toggle('on', Boolean(who)); // the languages show their own
  voice.play().catch(voice.onerror);
});
$('#listen').addEventListener('click', async event => {
  const button = event.currentTarget;
  if (playing) { playing = 0; voice.pause(); return; }
  const mine = playing = performance.now();
  button.textContent = 'Stop';
  for (const [name, who, text] of BANTER) { if (playing === mine) await speak(name, text, 'hi', who); }
  playing = 0; show.cheer();
  button.textContent = 'Hear the box';
});
$('#languages').addEventListener('click', async event => {
  const index = VOICES.findIndex(v => v[0] === event.target.dataset.code);
  if (index < 0) return;
  show.chosen = true; playing = 0;
  const [code, , , , line] = VOICES[index];
  $('#said').textContent = line; $('#said').lang = code;
  press(index);
  if (index !== show.picked) show.spell(index);
  await speak(code, line, code);
});

const flat = () => document.documentElement.classList.add('flat');
const canvas = $('#scene');
let renderer;
try { renderer = makeRenderer(canvas); } catch { flat(); }
if (renderer) film().catch(error => { console.error(error); flat(); });

async function film() {
  await Promise.race([Promise.all([document.fonts.load('600 40px "Anek Latin"'), document.fonts.load('400 40px "Tiro Devanagari Hindi"')]), new Promise(done => setTimeout(done, 1500))]); // for the signs
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(46, 1, 0.08, 500);
  const ground = makeGround(renderer, scene, { crowd: phone ? 2 : 4, blades: phone ? 36000 : 110000 });
  const crowd = ground.crowd.uniforms;
  const finish = phone ? null : makeFinish(renderer, scene, camera);
  let ratio = Math.min(devicePixelRatio, phone ? 1.6 : 2);

  function resize() {
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, canvas.clientHeight, false);
    finish?.resize(innerWidth, canvas.clientHeight, ratio);
    measure();
  }
  resize();
  addEventListener('resize', resize);
  new ResizeObserver(measure).observe($('#journey'));
  document.fonts.ready.then(measure);

  // ---------- People ----------

  const people = {}, seats = {}, desk = presenters(seats, { chat: true }); // who is on stage, as they arrive
  const seat = (who, side) => makePerson(who, { outfit: 'suit', hair: phone ? 0.35 : 0.6, detail: phone ? 0.5 : 0.7 }).then(person => {
    takeSeat(scene, person, side * 0.86);
    people[`${who} speaking`] = seats[who] = person;
  });
  const place = async (name, who, move, at, turn) => {
    const athlete = await makeAthlete(who, { hair: phone ? 0.35 : 0.6, detail: 0.6 });
    athlete.group.position.set(...at);
    athlete.group.rotation.y = turn;
    athlete.play(move);
    athlete.group.visible = false;
    scene.add(athlete.group);
    people[name] = athlete;
    return athlete;
  };
  const seated = Promise.all([seat('man', -1), seat('woman', 1)]);
  let monitors = null;
  seated.then(async () => {
    // The set they are calling, live on their two screens
    const [man, woman] = await Promise.all(['man', 'woman'].map(who => makeAthlete(who, { hair: phone ? 0.35 : 0.6, detail: 0.6 })));
    monitors = goLive(renderer, scene, ground, [
      { athlete: man, face: ground.screens.left, turn: 0.85, count: 6 },
      { athlete: woman, face: ground.screens.right, turn: -0.85, count: 8 },
    ]);
    const squatter = await place('squatter', 'woman', 'squat', WOMAN, Math.PI / 2);
    squatter.speed = 0.72;
    const turns = { pushup: Math.PI / 2, skip: 0.5, pullup: -0.25, jack: 0.12, lunge: Math.PI / 2 - 0.25, run: Math.PI / 2 - 0.3 };
    for (const [i, [move, who]] of LINEUP.entries()) await place(move, who, move, [lineX(i), 0, LINE_Z], turns[move]);
  }).catch(console.error);

  // ---------- Camera ----------

  const now = { at: new T.Vector3(), to: new T.Vector3(), fov: 46, wide: 0.4, side: 0, mist: 0, lift: 0 };
  const list = k => [...k.at, ...k.to, k.fov, k.wide, k.side ?? 0, k.mist ?? 0, k.lift ?? 0];
  // Opened at a section, say "How it works" from another page: start there.
  const section = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
  if (section) section.scrollIntoView();
  let scroll = scrollY, spot = 0, near = stops[0], ring = 0;
  function fly(y) {
    let i = stops.findLastIndex(s => s.y <= y + 0.5);
    i = Math.max(0, Math.min(stops.length - 2, i));
    const a = stops[i], b = stops[i + 1], span = Math.max(1, b.y - a.y), t = clamp01((y - a.y) / span);
    // Words rest on the screen, so the camera rests with them; it only passes the others.
    const p = list(a.key), q = list(b.key);
    const slope = (s, k) => {
      const [before, after] = [stops[k - 1], stops[k + 1]];
      if (!s.key.pass || !before || !after) return p.map(() => 0);
      const u = list(before.key), v = list(after.key);
      return u.map((x, n) => (v[n] - x) / Math.max(1, after.y - before.y) * span);
    };
    const m = slope(a, i), n = slope(b, i + 1), t2 = t * t, t3 = t2 * t;
    const v = p.map((x, k) => (2 * t3 - 3 * t2 + 1) * x + (t3 - 2 * t2 + t) * m[k] + (3 * t2 - 2 * t3) * q[k] + (t3 - t2) * n[k]);
    now.at.set(v[0], v[1], v[2]); now.to.set(v[3], v[4], v[5]);
    [now.fov, now.wide, now.side] = v.slice(6, 9); now.lift = v[10];
    // The mist gathers only when the words are there.
    now.mist = Math.max((a.key.mist ?? 0) * (1 - smooth(0.24, 0.46, t)), (b.key.mist ?? 0) * smooth(0.54, 0.76, t));
    near = t < 0.5 ? a : b;
    spot = i + t;
    return { a, b, t };
  }
  const amount = (name, reach = 1) => { // 1 while a stop is centred, 0 once `reach` stops away
    let best = 0;
    stops.forEach((s, i) => { if (s.name === name) best = Math.max(best, 1 - Math.abs(spot - i) / reach); });
    return clamp01(best);
  };

  // A jump down the page is one flight to the new place, not a rush past everything between.
  const FLIGHT = 1.5, C = new T.Vector3(), A = new T.Vector3();
  let flight = null;
  const boxed = p => p.y > 10 && p.z > 48;
  function leap() {
    if (Math.abs(scrollY - scroll) < innerHeight * 3) return;
    flight = { t: 0, at: now.at.clone(), to: now.to.clone(), fov: now.fov, wide: now.wide, side: now.side, mist: now.mist, lift: now.lift };
    scroll = scrollY;
  }
  function soar(dt) {
    if (!flight) return;
    flight.t += Math.min(dt, 0.05) / FLIGHT;
    if (flight.t >= 1) { flight = null; return; }
    const k = smooth(0, 1, flight.t), end = A.copy(now.at);
    // In and out of the commentary box through its open front, not its roof
    C.addVectors(flight.at, end).multiplyScalar(0.5);
    if (boxed(flight.at) !== boxed(end)) C.set(0, 14, 34);
    now.at.copy(flight.at).multiplyScalar((1 - k) ** 2).addScaledVector(C, 2 * k * (1 - k)).addScaledVector(end, k * k);
    now.to.lerpVectors(flight.to, now.to, k);
    for (const n of ['fov', 'wide', 'side', 'lift']) now[n] = mix(flight[n], now[n], k);
    now.mist = Math.max(flight.mist * (1 - smooth(0, 0.3, flight.t)), now.mist * smooth(0.6, 1, flight.t));
  }
  // Home and "How it works" are both on this page. The words step aside while the camera flies.
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href="/"], a[href="/#stack"]');
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const hash = link.hash, words = $('#journey');
    const arrive = () => {
      if (location.hash !== hash) history.pushState(null, '', hash || '/');
      if (hash) $(hash).scrollIntoView(); else scrollTo(0, 0);
    };
    const away = Math.abs((hash ? $(hash).getBoundingClientRect().top : -scrollY));
    if (calm || away < innerHeight * 3) { arrive(); return; }
    words.classList.add('aside');
    setTimeout(arrive, 200);
    setTimeout(() => words.classList.remove('aside'), 1150);
  });

  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { pointer.x = e.clientX / innerWidth - 0.5; pointer.y = e.clientY / innerHeight - 0.5; } }, { passive: true });
  function aim(dt) {
    const w = innerWidth, h = canvas.clientHeight, aspect = w / h, tall = aspect < 1;
    pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt * 3)); pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt * 3));
    const reach = now.at.distanceTo(now.to);
    camera.position.copy(now.at);
    camera.position.x += pointer.sx * Math.min(1.4, reach * 0.045); camera.position.y -= pointer.sy * Math.min(0.7, reach * 0.022);
    camera.up.set(0, 1, 0);
    camera.lookAt(now.to);
    camera.aspect = aspect;
    camera.fov = Math.max(now.fov, 2 * Math.atan(now.wide / aspect) * 180 / Math.PI);
    // Make room for the words: beside the athlete on a wide screen, below on a tall one.
    const x = tall ? 0 : -now.side * w * 0.19, y = tall ? (Math.abs(now.side) * 0.17 + now.lift) * h : 0;
    camera.setViewOffset(w, h, x, y, w, h);
    camera.updateProjectionMatrix();
    const mist = $('#mist');
    mist.style.setProperty('--mist', now.mist.toFixed(3));
    mist.style.setProperty('--from', now.side < 0 ? '100%' : '0%');
    mist.dataset.from = tall ? 'low' : near.el.matches('.wide') ? 'middle' : 'side';
  }

  // ---------- The skeleton the AI sees ----------

  const trace = $('#trace'), bones = trace.querySelector('.bones'), bend = trace.querySelector('.bend'), label = trace.querySelector('text'), joints = trace.querySelector('.joints');
  joints.innerHTML = '<circle r="6"/>'.repeat(7);
  const screen = (v, group) => {
    const p = v.clone(); group.localToWorld(p).project(camera);
    return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * canvas.clientHeight];
  };
  let shown = '';
  function draw(athlete) {
    const on = Boolean(athlete) && Math.max(amount('knee', 0.55), amount('deep', 0.55)) > 0;
    trace.classList.toggle('on', on);
    if (!on) return;
    const { bones: b, joints: j } = athlete.pose, side = 1; // the leg nearer the camera
    const { hip, knee, ankle } = j.knees[side], g = athlete.group;
    const P = [b.head.at, b.upperArmR.at, b.forearmR.at, b.handR.at, hip, knee, ankle].map(v => screen(v, g));
    const line = (...n) => 'M' + n.map(k => P[k].map(v => v.toFixed(1)).join(' ')).join('L');
    bones.setAttribute('d', line(0, 1, 2, 3) + line(1, 4));
    bend.setAttribute('d', line(4, 5, 6));
    [...joints.children].forEach((c, k) => { c.setAttribute('cx', P[k][0]); c.setAttribute('cy', P[k][1]); });
    const degrees = Math.round(athlete.knee);
    label.textContent = `${degrees}°`;
    label.setAttribute('x', P[5][0] + 20); label.setAttribute('y', P[5][1] - 12);
    if (shown !== `${degrees}`) {
      shown = `${degrees}`;
      $('#angle').textContent = `${degrees}°`;
      const ruling = $('#ruling');
      ruling.textContent = degrees <= 110 ? 'Deep enough. That one counts.' : degrees < 150 ? 'On the way' : 'Standing';
      ruling.toggleAttribute('data-deep', degrees <= 110);
    }
  }

  // ---------- The crowd as letters and petals ----------

  const flower = mandalaPoints(STACK.length, { most: 44000 }); // worked out now, so the first flight there does not stutter
  let shape = '', wave = -9, turnAt = 0;
  async function spell(index) {
    const [, , word, family] = VOICES[index];
    await document.fonts.load(`400 200px "${family}"`, word);
    if (shape === 'petals') return;
    ground.crowd.form(wordPoints(word, { family: `"${family}"`, weight: 400, wide: innerWidth < innerHeight ? 30 : 74, at: [0, innerWidth < innerHeight ? 30 : 31, -34] }));
    crowd.span.value = innerWidth < innerHeight ? 12 : 26;
    if (!shape) crowd.swap.value = 1; // still in their seats, so go straight to this word
    shape = 'word';
    show.picked = index;
    press(index);
  }
  Object.assign(show, { desk, spell, cheer() { wave = 0; } });
  let spelling = false;
  function shapes(dt, time) {
    const voices = amount('voices', 0.8), petals = Math.max(amount('above', 0.75), amount('ring', 1));
    if (petals > voices && shape !== 'petals') { ground.crowd.form(flower); if (!shape) crowd.swap.value = 1; shape = 'petals'; }
    if (voices > petals && shape !== 'word' && !spelling) { spelling = true; shape = shape === 'petals' ? 'free' : shape; spell(show.picked).finally(() => { spelling = false; }); }
    const wanted = Math.max(smooth(0.05, 0.75, voices), smooth(0.05, 0.6, petals));
    crowd.leave.value += (wanted - crowd.leave.value) * (1 - Math.exp(-dt * 4));
    crowd.swap.value = Math.min(1, crowd.swap.value + dt / 1.5);
    crowd.dot.value = petals > voices ? 0.34 : 0.3;
    ring += ((near.ring >= 0 ? near.ring : ring) - ring) * (1 - Math.exp(-dt * 6));
    crowd.lit.value = near.name === 'ring' ? ring : 99;
    // A new language every few seconds until somebody picks one
    if (voices > 0.6 && !show.chosen && !calm) {
      turnAt ||= time + 4.5;
      if (time > turnAt) { turnAt = time + 4.5; spell((show.picked + 1) % VOICES.length); }
    } else turnAt = 0;
    wave += dt * 1.15;
    crowd.wave.value = calm ? -9 : wave;
  }

  // ---------- Every frame ----------

  const focus = new T.Vector3(), clock = new T.Timer();
  let time = 0, slow = 0, stopped = false, turn = false;
  const footer = $('.foot');
  function frame(dt) {
    time += dt;
    if (!calm) leap();
    scroll = calm ? near.y ?? 0 : scroll + (scrollY - scroll) * (1 - Math.exp(-dt * 8));
    fly(calm ? scrollY : scroll);
    soar(dt);
    if (calm) { now.at.set(...near.key.at); now.to.set(...near.key.to); Object.assign(now, { fov: near.key.fov, wide: near.key.wide, side: near.key.side ?? 0, lift: near.key.lift ?? 0 }); }
    aim(dt);
    const inBox = camera.position.y > 10 && camera.position.z > 48;
    for (const who of ['man', 'woman']) if (people[`${who} speaking`]) people[`${who} speaking`].group.visible = inBox;
    if (inBox) desk.update(dt, calm);
    if (inBox) monitors?.(dt, calm);
    for (const name of ['squatter', ...LINEUP.map(l => l[0])]) {
      const athlete = people[name];
      if (!athlete) continue;
      const g = athlete.group;
      g.visible = camera.position.y < 9 && Math.abs(g.position.x - now.to.x) < 7 && camera.position.z < 26;
      if (!g.visible) continue;
      if (calm) athlete.still(name === 'squatter' ? 'squat' : name, 0.45);
      else athlete.update(dt);
    }
    draw(people.squatter?.group.visible ? people.squatter : null);
    shapes(dt, time);
    focus.copy(now.to);
    if (inBox) focus.set(0, 13.4, 61.6); else focus.y = 0.8;
    ground.look(focus, camera.position);
    ground.tick(calm ? 3 : time, camera, canvas.clientHeight * ratio);
    if (finish) finish.render(time); else renderer.render(scene, camera);
  }
  let count = 0;
  function loop(stamp) {
    requestAnimationFrame(loop);
    clock.update(stamp);
    const edge = footer.getBoundingClientRect().top;
    stopped = edge <= 0 || document.hidden;
    const behind = edge < innerHeight / 2; // mostly covered by the footer: every other frame will do
    if (stopped || (behind && (turn = !turn))) return;
    const dt = Math.min(clock.getDelta(), 0.1);
    frame(dt);
    if (behind) return;
    // Trade sharpness for smoothness on slower graphics
    if (++count > 60) slow = slow * 0.95 + dt * 0.05;
    if (count > 60 && count % 45 === 0 && slow > 1 / 38 && ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.8); slow = 1 / 60; resize(); }
  }
  await Promise.race([seated.then(() => renderer.compileAsync(scene, camera)), new Promise(done => setTimeout(done, 9000))]);
  frame(0.016);
  document.documentElement.classList.add('ready');
  requestAnimationFrame(loop);
  window.film = { scene, camera, ground, people, frame, stops, renderer, get ratio() { return ratio; }, get slow() { return slow; }, jump: y => { scroll = y; } };
}

// ---------- The demo video ----------

const demo = $('#demo'), movie = $('#demo video');
$('#watch').addEventListener('click', () => {
  movie.src ||= '/static/demo.mp4'; // about 10 MB, so only for people who ask for it
  demo.showModal();
  movie.play().catch(() => {}); // the play button is there
});
demo.addEventListener('close', () => movie.pause());
demo.addEventListener('click', event => { if (event.target === demo) demo.close(); });
