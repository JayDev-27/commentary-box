// Be your own commentator: one line read aloud, and the next sets are called in that voice.
// Saaras follows the reading live, so each word lights up and the recording ends itself.
// The clip stays in this browser tab, so it follows the player from the workout picker into the arena.
// It goes with each set we ask for, and is gone when the tab is closed.

import { wordsRead } from './follow.js';

const RATE = 24000;
const LONGEST = 7; // seconds of speech to send: longer clips made the copied voice babble after its lines
const SHORTEST = 4;
const HEARING = 16000; // samples a second, for live transcription
const LAST_WORD_MS = 700; // to finish saying the last word once it is recognised
const TAIL = 0.7; // seconds of silence after it, which also helps against babble

// Something lively to read: the copy borrows the mood of the clip, not only the voice.
export const READ = {
  'en-IN': 'Good evening, and welcome to the ground! The lights are on, the crowd is ready, and today I am calling every single squat myself!',
  'hi-IN': 'नमस्कार दोस्तों, मैदान में आपका स्वागत है! भीड़ तैयार है, और आज हर एक स्क्वाट की कमेंट्री मेरी है!',
  'bn-IN': 'নমস্কার বন্ধুরা, মাঠে আপনাদের স্বাগত! দর্শকরা তৈরি, আর আজ প্রতিটা স্কোয়াটের ধারাভাষ্য আমি নিজেই দেব!',
  'gu-IN': 'નમસ્તે દોસ્તો, મેદાનમાં તમારું સ્વાગત છે! દર્શકો તૈયાર છે, અને આજે દરેક સ્ક્વોટની કોમેન્ટ્રી હું પોતે કરીશ!',
  'kn-IN': 'ನಮಸ್ಕಾರ ಸ್ನೇಹಿತರೇ, ಮೈದಾನಕ್ಕೆ ನಿಮಗೆ ಸ್ವಾಗತ! ಪ್ರೇಕ್ಷಕರು ಸಿದ್ಧರಾಗಿದ್ದಾರೆ, ಇವತ್ತು ಪ್ರತಿ ಸ್ಕ್ವಾಟ್‌ಗೂ ನಾನೇ ಕಾಮೆಂಟರಿ ಹೇಳ್ತೀನಿ!',
  'mr-IN': 'नमस्कार मित्रांनो, मैदानात तुमचं स्वागत आहे! प्रेक्षक तयार आहेत, आणि आज प्रत्येक स्क्वॉटची कॉमेंट्री मी स्वतः करणार आहे!',
  'pa-IN': 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ ਦੋਸਤੋ, ਮੈਦਾਨ ਵਿੱਚ ਤੁਹਾਡਾ ਸਵਾਗਤ ਹੈ! ਦਰਸ਼ਕ ਤਿਆਰ ਹਨ, ਅਤੇ ਅੱਜ ਹਰ ਸਕੁਐਟ ਦੀ ਕਮੈਂਟਰੀ ਮੇਰੀ ਹੈ!',
  'ta-IN': 'வணக்கம் நண்பர்களே, மைதானத்துக்கு வரவேற்கிறோம்! ரசிகர்கள் தயார், இன்னைக்கு ஒவ்வொரு ஸ்குவாட்டுக்கும் நானே கமெண்டரி சொல்லப் போறேன்!',
  'te-IN': 'నమస్కారం మిత్రులారా, మైదానానికి స్వాగతం! ప్రేక్షకులు సిద్ధంగా ఉన్నారు, ఈరోజు ప్రతి స్క్వాట్‌కి కామెంటరీ నేనే చెప్తాను!',
  'ml-IN': 'നമസ്കാരം കൂട്ടുകാരേ, ഗ്രൗണ്ടിലേക്ക് സ്വാഗതം! കാണികൾ റെഡിയാണ്, ഇന്ന് ഓരോ സ്ക്വാറ്റിനും കമന്ററി പറയുന്നത് ഞാൻ തന്നെ!',
  'od-IN': 'ନମସ୍କାର ବନ୍ଧୁମାନେ, ପଡ଼ିଆକୁ ସ୍ୱାଗତ! ଦର୍ଶକ ପ୍ରସ୍ତୁତ, ଆଜି ପ୍ରତ୍ୟେକ ସ୍କ୍ୱାଟ୍ ର କମେଣ୍ଟ୍ରି ମୁଁ ନିଜେ କରିବି!',
};

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const reading = el('select', { id: 'my-voice-language' }); // need not be the language of the commentary
const line = el('p');
line.style.cssText = 'font:400 24px/1.35 var(--type);color:var(--ink)';
const mine = el('input', { type: 'checkbox', id: 'my-voice-consent' });
mine.style.cssText = 'width:22px;height:22px;flex:none;margin:0;accent-color:var(--indigo)';
const consent = el('label', {}, mine, 'This is my own voice, and Sarvam may copy it to call my sets.');
consent.style.cssText = 'display:flex;gap:12px;align-items:center';
const button = el('button', { type: 'button', id: 'my-voice', disabled: true });
button.style.cssText = 'background:var(--ink);color:#fff;border-radius:99px';
const usual = el('button', { type: 'button', textContent: 'Remove my voice', hidden: true });
const status = el('p', { role: 'status' });
const section = el('section', { id: 'my-voice-box' },
  el('h2', { textContent: 'Be your own commentator' }),
  el('p', { textContent: 'Read this aloud, as excited as you can. Each word lights up as Sarvam hears it, and the recording stops by itself. Your sets are then called in your voice, in English or any of ten Indian languages.' }),
  el('label', {}, 'Read it in', reading), line, consent, button, usual, status);

const KEY = 'commentary-box-voice';
let clip = null; // a WAV of the player, or null for the usual commentator
const commentary = document.querySelector('#language'); // the "Commentary in" list
let chosen; // the language it was last on
let names = {};
const own = el('optgroup', { label: 'In your own voice' });

// Only when the player picked their own voice in that list.
export const voice = () => (commentary.selectedOptions[0]?.dataset.mine ? clip : null);

// Change the language of the commentary, but not whose voice it is in.
export function speakIn(code) {
  if (voice()) return list(code, true);
  commentary.value = chosen = code; // the usual commentator comes first in the list
}

function keep() {
  const reader = new FileReader();
  const mine = clip;
  reader.onload = () => {
    if (clip !== mine) return; // removed or recorded again meanwhile
    try { sessionStorage.setItem(KEY, reader.result); } catch { /* private window: this page only */ }
  };
  reader.readAsDataURL(clip);
}

function kept() {
  try {
    const sound = atob(sessionStorage.getItem(KEY).split(',')[1]);
    return new Blob([Uint8Array.from(sound, c => c.charCodeAt(0))], { type: 'audio/wav' });
  } catch { return null; }
}

function show() {
  button.textContent = clip ? 'Record it again' : 'Record my voice';
  usual.hidden = !clip;
}

// The list offers to clone a voice, and once there is one, every language in it.
function list(code, inMyVoice) {
  chosen = code;
  const options = Object.entries(names).map(([value, name]) => {
    const option = new Option(`${name.replace('Indian ', '')} (me)`, value);
    option.dataset.mine = 'yes';
    return option;
  });
  own.replaceChildren(...(clip ? options : [new Option('Clone my voice…', '')]));
  if (clip && inMyVoice) options.find(option => option.value === code).selected = true;
  else commentary.value = code;
}

// Light up the line: read, being read, still to come. No number shows it plain.
function light(read = null) {
  [...line.children].forEach((word, n) => {
    word.style.opacity = read === null || n <= read ? 1 : 0.45;
    word.style.color = read !== null && n < read ? 'var(--indigo)' : '';
    word.style.background = n === read ? '#ffc08f99' : '';
  });
}

// Follow the reading of a microphone stream, and call finish() at the end of the line.
// Returns how to stop. If it cannot connect, the player taps the button instead.
export function follow(stream, audio, finish) {
  const text = READ[reading.value];
  const total = text.split(/\s+/).length;
  const parts = [];
  let waiting = [], read = 0, ending = null, over = false;
  light(0);
  status.textContent = 'Listening. It stops by itself when you finish.';

  const socket = new WebSocket(`${location.origin.replace('http', 'ws')}/api/listen?language=${reading.value}`);
  const manual = () => { if (!over && !ending) status.textContent = 'Tap Done reading when you finish.'; };
  socket.onopen = () => { waiting.forEach(chunk => socket.send(chunk)); waiting = []; };
  socket.onclose = manual;
  socket.onmessage = ({ data }) => {
    if (over) return;
    const { part, text: heard, final } = JSON.parse(data);
    parts[part] = heard;
    read = Math.max(read, wordsRead(text, parts.join(' ')));
    light(read);
    // The end is the last word, or falling silent close to it if that was misheard.
    if (read >= total || (final && read >= total * 0.8)) ending ??= setTimeout(finish, final ? 0 : LAST_WORD_MS);
  };

  const source = audio.createMediaStreamSource(stream);
  let tap;
  hear(audio, chunk => {
    if (over) return;
    if (socket.readyState === WebSocket.OPEN) socket.send(chunk);
    else if (socket.readyState === WebSocket.CONNECTING) waiting.push(chunk);
  }).then(node => { tap = node; if (!over) source.connect(tap); }, manual);

  return () => {
    over = true;
    clearTimeout(ending);
    source.disconnect();
    tap?.port.close();
    socket.close();
    light();
  };
}

// A node that turns sound into 16 kHz, 16-bit chunks, ten a second.
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.out = []; this.sum = 0; this.n = 0; this.due = 0; }
  process([[sound]]) {
    for (const x of sound ?? []) {
      this.sum += x; this.n += 1; this.due += ${HEARING} / sampleRate;
      if (this.due < 1) continue;
      this.out.push(Math.max(-1, Math.min(1, this.sum / this.n)) * 32767);
      this.sum = this.n = 0; this.due -= 1;
      if (this.out.length === ${HEARING / 10}) {
        const chunk = Int16Array.from(this.out).buffer;
        this.port.postMessage(chunk, [chunk]);
        this.out = [];
      }
    }
    return true;
  }
});`;
let ready;
async function hear(audio, send) {
  ready ??= audio.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })));
  await ready;
  const node = new AudioWorkletNode(audio, 'tap', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
  node.port.onmessage = ({ data }) => send(data);
  return node;
}

// Cut to the speech, keep the best few seconds, and write a plain WAV: 24 kHz, one channel.
export async function toClip(recorded) {
  const length = Math.max(1, Math.round(recorded.duration * RATE));
  const offline = new OfflineAudioContext(1, length, RATE);
  const source = offline.createBufferSource();
  source.buffer = recorded;
  source.connect(offline.destination);
  source.start();
  const sound = (await offline.startRendering()).getChannelData(0);

  const step = RATE / 50;
  const loud = [];
  for (let i = 0; i + step <= sound.length; i += step) {
    let sum = 0;
    for (let n = i; n < i + step; n++) sum += sound[n] * sound[n];
    loud.push(Math.sqrt(sum / step));
  }
  const top = Math.max(0, ...loud);
  const speaking = level => level > Math.max(0.004, top * 0.08);
  const first = Math.max(0, loud.findIndex(speaking) - 5);
  let last = loud.length - 1;
  while (last > first && !speaking(loud[last])) last--;
  last = Math.min(last + 5, first + LONGEST * 50);
  if (loud.slice(first, last).filter(speaking).length < SHORTEST * 50 * 0.6 || last - first < SHORTEST * 50) {
    throw new Error('That was too short or too quiet. Come closer and read the whole line.');
  }

  const speech = sound.slice(first * step, last * step);
  const gain = 0.7 / speech.reduce((most, x) => Math.max(most, Math.abs(x)), 0.01);
  const samples = speech.length + RATE * TAIL;
  const wav = new DataView(new ArrayBuffer(44 + samples * 2));
  const text = (at, s) => [...s].forEach((c, n) => wav.setUint8(at + n, c.charCodeAt(0)));
  text(0, 'RIFF'); wav.setUint32(4, 36 + samples * 2, true); text(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
  wav.setUint32(24, RATE, true); wav.setUint32(28, RATE * 2, true);
  wav.setUint16(32, 2, true); wav.setUint16(34, 16, true);
  text(36, 'data'); wav.setUint32(40, samples * 2, true);
  const fade = RATE / 25;
  speech.forEach((x, n) => wav.setInt16(44 + n * 2, x * gain * Math.min(1, (speech.length - n) / fade) * 32767, true));
  return new Blob([wav], { type: 'audio/wav' });
}

// takeVoice records the player and returns the decoded sound, or nothing if that click ended a recording.
export function setup(takeVoice, languages) {
  names = languages;
  commentary.append(own);
  clip = kept();
  mine.checked = !!clip; // they agreed when they recorded it
  button.disabled = !clip;
  list(commentary.value, true);
  document.querySelector('#ground').after(section);
  reading.append(...Object.keys(READ).map(code => new Option(languages[code].replace('Indian ', ''), code)));
  const known = navigator.languages.map(name => name.slice(0, 2));
  reading.value = Object.keys(READ).find(code => known[0] === code.slice(0, 2)) ?? 'en-IN';
  const words = () => {
    line.replaceChildren(...READ[reading.value].split(/\s+/).flatMap(word => {
      const span = el('span', { textContent: word });
      span.style.cssText = 'border-radius:6px;box-decoration-break:clone;transition:opacity .2s,color .2s,background .2s';
      return [span, ' '];
    }));
    line.lang = reading.value;
  };
  words();
  show();
  reading.addEventListener('change', words);
  mine.addEventListener('change', () => {
    button.disabled = !mine.checked;
    if (!mine.checked && clip) forget();
  });
  usual.addEventListener('click', forget);
  commentary.addEventListener('change', () => {
    if (commentary.value) { chosen = commentary.value; return; }
    commentary.value = chosen; // "Clone my voice" is not a language: go and record one
    dispatchEvent(new CustomEvent('open-tool', { detail: 'my-voice-box' }));
  });
  button.addEventListener('click', async () => {
    status.textContent = '';
    try {
      const sound = await takeVoice(button);
      if (!sound) return;
      clip = await toClip(sound);
      keep();
      list(commentary.value, true);
      status.textContent = 'Got it. Start a set and hear yourself call it.';
    } catch (error) {
      status.textContent = error.message;
    }
    show();
  });
}

// The set was called in the usual voice after all: say why.
export function problem(message) { status.textContent = message; }

function forget() {
  const code = commentary.value;
  clip = null;
  try { sessionStorage.removeItem(KEY); } catch { /* private window */ }
  list(code);
  status.textContent = 'Your recording is gone. The usual commentator is back.';
  show();
}
