// A live call with the commentator, run by a Sarvam Voice Agent.
// Our server asks Sarvam for a link that works once, so the API key never reaches the browser.

import { listening } from './sound.js';

const SDK = 'https://cdn.jsdelivr.net/npm/@sarvam/voice-agents-sdk@0.0.42/dist/browser.js/+esm';
const LINES = 6; // of the conversation to show
const LONGEST_MS = 185000; // the agent hangs up after 3 minutes; this is in case it does not

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const button = el('button', { type: 'button', id: 'call', textContent: 'Call the commentator' });
const choice = (by, name, checked) => {
  const radio = el('input', { type: 'radio', name: 'call-voice', value: by, checked });
  return el('label', {}, radio, el('img', { src: `/static/people/${by}-face.jpg`, alt: '' }), name);
};
const voices = el('div', { className: 'setupChoices', id: 'call-voices' }, choice('man', 'Male', true), choice('woman', 'Female', false));
const pick = el('fieldset', {}, el('legend', { textContent: 'Who picks up?' }), voices);
const status = el('p', { role: 'status' });
const talk = el('ul', { id: 'call-lines' });
const section = el('section', { id: 'call-box' },
  el('h2', { textContent: 'Live call' }),
  el('p', { textContent: 'Talk with the commentator for up to 3 minutes. Interrupt any time, in English or any of ten Indian languages. Your voice goes to Sarvam only during the call.' }),
  pick, button, status, talk);

let current = null; // the call in progress

export const active = () => Boolean(current);

function add(who, text) {
  if (!text?.trim()) return;
  talk.append(el('li', { className: who === 'You' ? 'me' : '' }, el('b', { textContent: who }), text));
  while (talk.children.length > LINES) talk.firstChild.remove();
}

export async function hangUp(message = '') {
  const call = current;
  if (!call) return;
  current = null;
  clearTimeout(call.timer);
  button.textContent = 'Call the commentator';
  button.disabled = pick.disabled = false;
  status.textContent = message;
  try { await call.agent?.stop(); } catch { /* it had already ended */ }
  if (!current) listening(false);
}

// about() returns { language, last_set } for the agent; before() quietens the rest of the page.
export function setup(about, before) {
  document.querySelector('main').append(section);
  button.addEventListener('click', async () => {
    if (current) return hangUp('Call ended.');
    before();
    const call = current = {};
    const { value: by } = voices.querySelector(':checked');
    pick.disabled = true;
    button.textContent = 'Hang up';
    status.textContent = 'Calling…';
    talk.replaceChildren();
    try {
      const { ConversationAgent, BrowserAudioInterface, InteractionType, AgentState } = await import(SDK)
        .catch(() => { throw new Error('Could not load the call. Check your internet.'); });
      listening(true);
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true })
        .catch(() => { throw new Error('Allow the microphone to call the commentator.'); });
      microphone.getTracks().forEach(track => track.stop()); // the SDK opens its own
      if (current !== call) return;
      const { language, last_set } = about();
      call.agent = new ConversationAgent({
        // The SDK asks this address for its link. Our server knows the key and which agent to call.
        baseUrl: `/api/call/${by}/`,
        apiKey: '',
        config: {
          org_id: '-', workspace_id: '-', app_id: '-',
          user_identifier: crypto.randomUUID(), user_identifier_type: 'custom',
          interaction_type: InteractionType.CALL,
          input_sample_rate: 16000, output_sample_rate: 16000,
          initial_language_name: language,
          agent_variables: { last_set },
        },
        audioInterface: new BrowserAudioInterface(16000, { prebufferMs: 400 }),
        transcriptCallback: async ({ role, content }) => {
          if (current === call) add(role === 'user' ? 'You' : 'Commentator', content);
        },
        stateCallback: state => {
          if (current !== call) return;
          if (state === AgentState.LISTENING) status.textContent = 'Listening…';
          if (state === AgentState.SPEAKING) status.textContent = 'On air…';
        },
        endCallback: async () => { if (current === call) hangUp('Call ended.'); },
      });
      call.timer = setTimeout(() => { if (current === call) hangUp('Time is up. Good call!'); }, LONGEST_MS);
      await call.agent.start();
      if (current !== call) return call.agent.stop();
      if (!await call.agent.waitForConnect(12)) throw new Error('The call did not connect. Try again.');
      await call.agent.waitForDisconnect(); // also when the line drops without a goodbye
      if (current === call) hangUp('Call ended.');
    } catch (error) {
      const detail = /"detail":"([^"]+)"/.exec(error.message); // from our server, inside the SDK's message
      if (current === call) hangUp(detail ? detail[1] : error.message);
    }
  });
}
