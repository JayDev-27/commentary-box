// Everything the player sees. app.js decides what happens and calls these.
// Restyle freely: keep these function names and app.js keeps working.

const $ = id => document.getElementById(id);

export const controls = {
  form: $('controls'), language: $('language'), count: $('count'), go: $('go'), talk: $('talk'),
};
export const camera = $('camera');

export function setup({ languages, targets }) {
  controls.language.replaceChildren(
    ...Object.entries(languages).map(([code, name]) => new Option(name, code)));
  controls.count.replaceChildren(...targets.map(n => new Option(n, n)));
}

// state: 'idle' | 'loading' | 'playing' | 'done'
export function setState(state) {
  $('stage').dataset.state = state;
  const busy = state === 'loading' || state === 'playing';
  for (const el of [controls.language, controls.count, controls.talk]) el.disabled = busy;
  controls.go.disabled = state === 'loading';
  controls.go.textContent = { idle: 'Start set', loading: 'Getting ready…', playing: 'Stop', done: 'Go again' }[state];
}

export function setTalking(on) {
  controls.talk.textContent = on ? 'Done talking' : 'Say it instead';
}

export function setReps(count, target) {
  $('reps').textContent = count;
  $('target').textContent = `of ${target}`;
}

// The commentator's current line. id is the moment: start, rep_5, shallow, idle...
export function showLine(text, id) {
  $('line').textContent = text;
  $('line').dataset.cue = id ?? '';
}

export function showHint(text) {
  $('hint').textContent = text;
}

export function showBest(best) {
  $('best').textContent = best ? `Your best set: ${best} squats` : '';
}

// Called every frame with 33 body points (x and y from 0 to 1), or undefined.
export function drawPose(points) {
  const canvas = $('pose');
  if (canvas.width !== camera.videoWidth) {
    canvas.width = camera.videoWidth;
    canvas.height = camera.videoHeight;
  }
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!points) return;
  g.strokeStyle = '#ffd23f';
  g.lineWidth = 6;
  g.lineCap = 'round';
  for (const chain of [[11, 23, 25, 27], [12, 24, 26, 28], [11, 12], [23, 24]]) {
    g.beginPath();
    chain.forEach((i, n) => g[n ? 'lineTo' : 'moveTo'](points[i].x * canvas.width, points[i].y * canvas.height));
    g.stroke();
  }
}
