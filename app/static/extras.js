// Everything else in the arena, opened inside the card where a set is chosen or set up.
import { EXERCISES } from './reps.js';

const EXTRAS = [
  ['coach', 'Team coach'],
  ['my-voice-box', 'Your own voice'],
  ['call-box', 'Live call'],
  ['diary', 'Training diary'],
  ['plan', 'Read a workout plan'],
];

const ICONS = {
  coach: 'M4 20c0-4 3-6 8-6s8 2 8 6M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M9 17l2 2 4-4',
  'my-voice-box': 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3M5 11a7 7 0 0 0 14 0M12 18v3',
  'call-box': 'M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2',
  diary: 'M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M8 3v18M12 8h4M12 12h4',
  plan: 'M6 3h8l5 5v13H6zM13 3v6h6M9 13h6M9 17h6',
};
const SHORT = { coach: 'Coach', 'my-voice-box': 'My voice', 'call-box': 'Live call', diary: 'Diary', plan: 'Read plan' };

// ids lists the parts to offer. setTarget(reps) changes the target in the card, now() says what is picked there,
// opening() runs before a part opens, and load() brings the functions of app.js.
export function cardTools(panel, { ids, now, setTarget, opening = () => {}, load = () => import('./app.js') }) {
  const bar = panel.querySelector('#setupTools'), view = panel.querySelector('#toolView');
  const back = panel.querySelector('#closeTool');
  let app, opened;
  const ready = () => app ??= load(); // app.js builds the sections
  for (const [id, name] of EXTRAS) {
    if (!ids.includes(id)) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.tool = id;
    button.title = name;
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[id]}"/></svg>${SHORT[id]}`;
    button.onclick = () => open(id);
    bar.append(button);
  }
  bar.hidden = false;

  const planner = document.createElement('section');
  planner.id = 'plan-box';
  planner.innerHTML = `<h2>Read a workout plan</h2>
    <p>Take a photo of your plan, printed or handwritten, or choose a PDF. Sarvam reads it and sets your target reps.</p>
    <button type="button">Choose a photo or PDF</button>
    <input type="file" accept="image/jpeg,image/png,application/pdf" hidden aria-label="Workout plan">
    <p role="status"></p>`;
  const choose = planner.querySelector('button'), file = planner.querySelector('input'), status = planner.querySelector('[role=status]');
  choose.onclick = () => file.click();
  file.onchange = async () => {
    const [chosen] = file.files;
    file.value = ''; // so the same photo can be picked again
    if (!chosen) return;
    choose.disabled = true;
    status.textContent = 'Reading your plan…';
    const { exercise } = now();
    try {
      const { target, summary } = await (await ready()).askPlan(chosen, exercise);
      status.textContent = summary;
      if (now()?.exercise === exercise) setTarget(target);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      choose.disabled = false;
    }
  };
  view.append(planner);

  async function open(id) {
    const button = bar.querySelector(`[data-tool="${id}"]`);
    if (!button || opened === button) return;
    opening();
    opened = button;
    if (id === 'plan') status.textContent = '';
    view.dataset.state = 'opening';
    view.hidden = false;
    panel.classList.add('tooling');
    panel.scrollTop = 0;
    back.focus({ preventScroll: true });
    try {
      (await ready()).speakIn(now()?.language ?? 'hi-IN');
      for (const [part] of EXTRAS) {
        const section = document.getElementById(part === 'plan' ? 'plan-box' : part);
        if (!section) continue;
        view.append(section);
        if (opened === button) section.hidden = part !== id;
      }
      if (opened === button) view.dataset.state = '';
    } catch {
      if (opened === button) view.dataset.state = 'failed';
    }
  }

  // Returns whether there was anything to close.
  function close() {
    if (!opened) return false;
    app?.then(({ hush }) => hush(), () => {});
    view.hidden = true;
    panel.classList.remove('tooling');
    panel.scrollTop = 0;
    opened.focus({ preventScroll: true });
    opened = null;
    return true;
  }
  back.onclick = close;
  addEventListener('open-tool', ({ detail }) => open(detail));
  return { open, close };
}

export const exerciseOf = move => Object.keys(EXERCISES)[['squat', 'pushup'].indexOf(move)];
