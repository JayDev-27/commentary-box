// A training diary kept on this device. Dictate turns a spoken note into a tidy entry.

import { EXERCISES } from './reps.js';

const KEY = 'commentary-box-diary';
const MOST = 60; // sets to remember

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const speak = el('button', { type: 'button', id: 'add-note', textContent: 'Add a spoken note' });
const status = el('p', { role: 'status' });
const list = el('ul');
const section = el('section', { id: 'diary' }, el('h2', { textContent: 'Training diary' }), speak, status, list);

// Older entries were all squats.
const count = ({ squats, exercise = 'squats' }) => `${squats} ${EXERCISES[exercise].many}`;

let entries = [];
let waiting = null; // the set the next note belongs to

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved : [];
  } catch { return []; }
}

function show() {
  speak.hidden = !waiting;
  if (!entries.length) return list.replaceChildren(el('li', { textContent: 'Finish a set on camera and it is written here, with a spoken note if you like.' }));
  list.replaceChildren(...entries.slice(0, 7).map(({ at, squats, note, exercise }) => {
    const day = new Date(at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    return el('li', {}, el('b', { textContent: `${day}: ${count({ squats, exercise })}` }), ...(note ? [el('br'), note] : []));
  }));
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(entries)); } catch { /* private window */ }
  show();
}

// takeNote records the player and returns the finished text.
export function setup(takeNote) {
  document.querySelector('main').append(section);
  entries = read();
  show();
  speak.addEventListener('click', async () => {
    const entry = waiting;
    status.textContent = '';
    try {
      const note = await takeNote(speak);
      if (!note) return; // that click ended a recording
      entry.note = note;
      if (waiting === entry) waiting = null;
      save();
    } catch (error) {
      status.textContent = error.message;
    }
  });
}

export function add(squats, language, exercise) {
  waiting = { at: Date.now(), squats, language, exercise };
  entries = [waiting, ...entries].slice(0, MOST);
  status.textContent = 'How did it go? Say it and I will write it down.';
  // Beside the report of this set, wherever the player last opened it.
  section.hidden = false;
  document.querySelector('main').append(section);
  save();
}

export const lastSet = () => entries[0] && count(entries[0]);
export const languageOfNote = () => waiting?.language;

// A new set is starting, so the last one can no longer get a note.
export function close() {
  waiting = null;
  status.textContent = '';
  show();
}
