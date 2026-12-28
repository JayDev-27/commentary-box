// The team coach: say what you want from the new year and get a week of squats and push-ups towards it.
// A Cowork agent writes the plan. It is kept on this device, and sets done here tick it off.

import { EXERCISES } from './reps.js';

const KEY = 'commentary-box-week';
const GOALS = ['30 squats a day in the new year', 'Stronger legs and arms', 'My first ten push-ups'];
const CHANGES = ['Make it easier', 'Make it harder', 'Add more push-ups', 'Make today a rest day'];

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const style = el('style', { textContent: `
#coach{flex-basis:100%;container-type:inline-size}
#coach form{display:flex;flex-wrap:wrap;gap:10px;width:100%}
#coach form label{flex:1 1 300px}
#coach input{width:100%;min-height:50px;padding:4px 16px 0;font:inherit;color:var(--ink);background:#fff;border:0;border-radius:14px}
#coach form button{align-self:end}
#coach .dark{background:var(--ink);color:#fff;border-radius:99px}
#coach .dark:hover:enabled{background:var(--indigo)}
#coach .ideas{display:flex;flex-wrap:wrap;gap:8px;width:100%}
#coach .ideas button{min-height:44px;padding:3px 16px 0;border-radius:99px;font-size:16px}
#coach .pep{scroll-margin-top:60px;font:400 26px/1.3 var(--serif);color:var(--ink)}
#coach ol{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;width:100%;margin:4px 0}
#coach li{display:grid;align-content:start;gap:4px;padding:14px 12px;border-radius:14px;background:#fff;overflow-wrap:anywhere}
#coach li[data-rest]{background:#ffffff70}
#coach li[data-today]{outline:3px solid var(--indigo)}
#coach li[data-done]{background:var(--ink);color:#fff}
#coach li b{font-weight:600}
#coach li strong{font:400 32px/1.05 var(--serif);font-variant-numeric:lining-nums}
#coach li small{font-size:15px;line-height:1.3;color:var(--slate)}
#coach li[data-done] small{color:#c9cdea}
#coach li em{font-style:normal;font-weight:600;font-size:15px;color:var(--rust)}
#coach li[data-done] em{color:#ffc08f}
#coach [hidden]{display:none}
@container (max-width:760px){
  #coach ol{grid-template-columns:1fr}
  #coach li{grid-template-columns:4.6em minmax(0,1fr);align-items:baseline;column-gap:12px}
  #coach li strong{font-size:26px}
  #coach li :is(span,small,em){grid-column:2}
}` });

const goal = el('input', { type: 'text', id: 'coach-goal', maxLength: 200, minLength: 3, required: true, placeholder: GOALS[0], autocomplete: 'off' });
const make = el('button', { type: 'submit', className: 'dark', textContent: 'Plan my week' });
const first = el('form', {}, el('label', {}, 'My goal for the new year', goal), make);
const ideas = el('div', { className: 'ideas' }, ...GOALS.slice(1).map(text => idea(text, goal)));

const pep = el('p', { className: 'pep' });
const progress = el('p');
const days = el('ol');
const today = el('button', { type: 'button', className: 'dark' });
const wish = el('input', { type: 'text', id: 'coach-change', maxLength: 200, minLength: 3, required: true, placeholder: 'I can’t train on Friday', autocomplete: 'off' });
const change = el('button', { type: 'submit', textContent: 'Change the plan' });
const second = el('form', {}, el('label', {}, 'Ask the coach for a change', wish), change);
const tweaks = el('div', { className: 'ideas' }, ...CHANGES.map(text => idea(text, wish)));
const again = el('button', { type: 'button', textContent: 'Start a new plan' });
const plan = el('div', { hidden: true }, pep, progress, days, today, second, tweaks, again);
plan.style.cssText = 'gap:14px;width:100%;justify-items:start';

const status = el('p', { role: 'status' });
const section = el('section', { id: 'coach' }, style,
  el('h2', { textContent: 'Team coach' }),
  el('p', { textContent: 'Tell the coach what you want from the new year. You get seven days of squats and push-ups that build up gently, with rest days, in the language of your commentary. Every set you finish on camera ticks itself off.' }),
  first, ideas, plan, status);

let week = null; // { start, goal, language, session, message, days: [{ exercise, reps, sets, note, done }] }

function idea(text, input) {
  const button = el('button', { type: 'button', textContent: text });
  button.addEventListener('click', () => { input.value = text; input.focus(); });
  return button;
}

const midnight = time => new Date(time).setHours(0, 0, 0, 0);
// Which day of the plan it is, 0 to 6, or 7 and more once the week is over.
const dayNumber = () => Math.round((midnight(Date.now()) - week.start) / 864e5);

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.days?.length !== 7 || !saved.start) return null;
    // Weeks made when the coach only knew squats
    saved.days = saved.days.map(({ squats, ...day }) => (squats === undefined ? day : { exercise: day.sets ? 'squats' : 'rest', reps: squats, ...day }));
    return saved;
  } catch { return null; }
}

function save() {
  try {
    if (week) localStorage.setItem(KEY, JSON.stringify(week)); else localStorage.removeItem(KEY);
  } catch { /* private window */ }
  show();
}

function show() {
  first.hidden = ideas.hidden = !!week;
  plan.hidden = !week;
  plan.style.display = week ? 'grid' : 'none';
  if (!week) return;
  const now = dayNumber(), over = now > 6;
  pep.textContent = week.message;
  pep.lang = days.lang = week.language;
  const training = week.days.filter(day => day.sets);
  const complete = training.filter(day => day.done >= day.sets).length;
  progress.textContent = training.length
    ? `Your goal: ${week.goal}. ${complete} of ${training.length} training days done.`
    : `Your goal: ${week.goal}. A week of rest.`;
  days.replaceChildren(...week.days.map((day, n) => {
    const date = new Date(week.start);
    date.setDate(date.getDate() + n);
    const row = el('li', {},
      el('b', { textContent: n === now ? 'Today' : date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' }) }),
      el('strong', { textContent: day.sets ? (day.sets > 1 ? `${day.sets} × ${day.reps}` : day.reps) : 'Rest' }),
      ...day.sets ? [el('span', { lang: 'en', textContent: EXERCISES[day.exercise].many })] : [],
      el('small', { textContent: day.note }));
    const done = day.sets > 0 && day.done >= day.sets;
    if (done) row.append(el('em', { textContent: 'Done' }));
    else if (day.done) row.append(el('em', { textContent: `${day.done} of ${day.sets} sets done` }));
    row.toggleAttribute('data-today', n === now);
    row.toggleAttribute('data-rest', !day.sets);
    row.toggleAttribute('data-done', done);
    return row;
  }));
  const day = week.days[now];
  today.hidden = !over && !(day?.sets > day?.done);
  today.textContent = over ? 'Plan my next week' : `Set up today’s ${day?.reps} ${EXERCISES[day?.exercise]?.many}`;
  second.hidden = tweaks.hidden = over;
}

const asHistory = () => week.days.map(({ exercise, reps, sets, done }) => ({ exercise, reps, sets, done: Math.min(done, 20) }));

// One request at a time. ask(path, body) fetches a plan; speak(plan, current) reads the message out.
async function fetchPlan(ask, speak, waiting, path, body, keep) {
  const buttons = [...section.querySelectorAll('button')];
  buttons.forEach(button => { button.disabled = true; });
  status.textContent = waiting;
  let plan;
  try {
    plan = await ask(path, body);
    const old = keep ? week.days : [], now = keep ? dayNumber() : 0;
    week = {
      ...keep ? week : { start: midnight(Date.now()), goal: body.goal },
      language: plan.language, session: plan.session, message: plan.message,
      days: plan.days.map((day, n) => (n < now ? old[n] : { ...day, done: old[n]?.done ?? 0 })), // the past stays
    };
    save();
    status.textContent = '';
    pep.scrollIntoView({ block: 'start', behavior: 'smooth' }); // the answer is above the box they typed in
  } catch (error) {
    status.textContent = error.message;
    return false;
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
  const mine = week;
  speak(plan, () => week === mine).catch(() => {}); // the plan is on the page either way
  return true;
}

export function setup(ask, speak, play) {
  document.querySelector('#ground').after(section);
  week = read();
  show();
  first.addEventListener('submit', event => {
    event.preventDefault();
    fetchPlan(ask, speak, 'The coach is planning your week. This takes about eight seconds…', '/api/week', { goal: goal.value.trim() });
  });
  second.addEventListener('submit', async event => {
    event.preventDefault();
    const changed = await fetchPlan(ask, speak, 'The coach is changing your plan…', '/api/week/change',
      { language: week.language, session: week.session, change: wish.value.trim(), day: Math.max(0, dayNumber()) + 1 }, true);
    if (changed) wish.value = '';
  });
  today.addEventListener('click', () => {
    if (dayNumber() <= 6) return play(week.days[dayNumber()]);
    fetchPlan(ask, speak, 'The coach is planning your next week…', '/api/week', { goal: week.goal, last_week: asHistory() });
  });
  again.addEventListener('click', () => {
    goal.value = week.goal;
    week = null;
    status.textContent = '';
    save();
    goal.focus();
  });
}

// The player finished a real set. It counts if it is today's exercise and at least as long.
export function finished(reps, exercise) {
  const day = week?.days[dayNumber()];
  if (!day?.sets || exercise !== day.exercise || reps < day.reps) return;
  day.done += 1;
  save();
}
