// The third umpire: how deep and how quick each rep was, and a spoken ruling on the set.
// The numbers come from this device. A Token Factory model only turns them into words.

import { EXERCISES } from './reps.js';

const DEEPEST = 50; // knee angle that fills the chart
const height = angle => `${Math.round(100 * Math.min(1, (180 - angle) / (180 - DEEPEST)))}%`;

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const ask = el('button', { type: 'button', id: 'ask-umpire', textContent: 'Ask the third umpire' });
const facts = el('p');
const bars = el('ol');
const mark = el('span');
const line = el('div', { id: 'deep-enough' }, mark);
const chart = el('div', { id: 'depth-chart' }, line, bars);
const detail = el('p', { id: 'depth-detail' });
const status = el('p', { role: 'status' });
const verdict = el('p', { id: 'verdict' });
const tip = el('p');
const section = el('section', { id: 'umpire', hidden: true },
  el('h2', { textContent: 'Third umpire' }), facts, chart, detail, ask, status, verdict, tip);
let set; // the finished set: { language, squats, exercise }, as SquatCounter measured them

const words = () => EXERCISES[set.exercise];
const average = (squats, key) => squats.reduce((sum, squat) => sum + squat[key], 0) / squats.length;
const describe = ({ angle, seconds, counted }, n) =>
  `${words().one[0].toUpperCase()}${words().one.slice(1)} ${n + 1}: ${words().joint} ${Math.round(words().up ? 180 - angle : angle)}°, ${seconds.toFixed(1)} seconds${counted ? '' : `, ${words().missed}`}`;

// fetchReview asks the server; speak plays the ruling when the commentator has finished.
export function setup(fetchReview, speak) {
  document.querySelector('main').append(section);
  ask.addEventListener('click', async () => {
    const mine = set;
    ask.disabled = true;
    status.textContent = 'Checking the replay…';
    try {
      const review = await fetchReview(mine);
      if (set !== mine) return;
      status.textContent = '';
      verdict.textContent = review.verdict;
      tip.textContent = review.tip;
      ask.hidden = true;
      await speak(review, () => set === mine);
    } catch (error) {
      if (set === mine) status.textContent = error.message;
    } finally {
      ask.disabled = false;
    }
  });
}

// What the commentator should know when the player calls.
export function lastSet() {
  if (!set) return '';
  const full = set.squats.filter(squat => squat.counted).length;
  const shallow = set.squats.length - full;
  return `${full} full ${words().many}`
    + (shallow ? `, plus ${shallow} that did not count (${words().missed}).` : ', and every one counted.');
}

export function hide() {
  set = null;
  section.hidden = true;
}

export function offer(language, squats, exercise) {
  if (!squats.length) return;
  set = { language, squats, exercise };
  mark.textContent = words().enough ?? 'Deep enough';
  line.style.bottom = height(words().down);
  const full = squats.filter(squat => squat.counted);
  const shallow = squats.length - full.length;
  facts.textContent = `${full.length} full ${words().many}, ${average(full, 'seconds').toFixed(1)} seconds each on average.`
    + (shallow ? ` ${shallow} ${words().missed} (striped).` : '');
  bars.replaceChildren(...squats.map((squat, n) => {
    const bar = el('li', {}, el('i'));
    bar.setAttribute('aria-label', describe(squat, n));
    bar.toggleAttribute('data-shallow', !squat.counted);
    bar.firstChild.style.height = height(squat.angle);
    for (const event of ['pointerenter', 'click']) bar.addEventListener(event, () => { detail.textContent = describe(squat, n); });
    return bar;
  }));
  detail.textContent = `Taller bars are fuller ${words().many}. Point at one, or tap it, for its numbers.`;
  status.textContent = verdict.textContent = tip.textContent = '';
  ask.hidden = false;
  section.hidden = false;
}
