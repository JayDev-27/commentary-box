// The two commentators at their desk: whoever has the line talks, with their mouth, face and
// hands, while the other one listens and looks across.
import { commentator } from './moves.js';

const CAST = [{ who: 'man', seed: 0, partner: -1 }, { who: 'woman', seed: 2.3, partner: 1 }];
const LOOK = 0.62; // how far the eyes turn towards the other one

// people: { man, woman }, which may still be loading.
// chat: they talk to each other instead of to us, for when the camera is behind them.
export function presenters(people, { chat = false } = {}) {
  const desk = CAST.map(c => ({ ...c, clock: 0, voice: 0, listen: 0, beat: 0 }));
  let talking = null, shapes = null;
  return {
    get talking() { return talking; },
    // who: 'man', 'woman', 'me' for the player's own voice, or null for silence.
    // at() gives the shape of the mouth right now, from lips.js.
    talk(who, at = null) { talking = who || null; shapes = at; },
    update(dt, still = false) {
      const ease = 1 - Math.exp(-dt * 5);
      for (const one of desk) {
        const speaks = talking === one.who, hears = Boolean(talking) && !speaks && talking !== 'me';
        one.voice += (Number(speaks) - one.voice) * ease;
        one.listen += (Number(hears) - one.listen) * ease;
        one.clock += still ? 0 : dt * (0.5 + one.voice);
        const person = people[one.who];
        if (!person) continue;
        const mouth = speaks && shapes && !still ? shapes() : { jaw: 0, part: 0, wide: 0 };
        // How hard the words are being hit, for the brows and the nod of the head
        one.beat += (mouth.jaw - one.beat) * (1 - Math.exp(-dt * 9));
        const { clock, seed, partner, voice, listen, beat } = one, wave = (f, p = 0) => Math.sin(clock * f + seed * 3 + p);
        const pose = commentator(one.who, { clock, seed, partner, voice, listen, beat, aside: chat ? 1.55 * voice + 0.75 * listen : 0 });
        pose.feel = {
          ...mouth,
          smile: 0.16 + 0.26 * listen + 0.3 * voice * (0.5 + 0.5 * wave(0.9)) * (1 - 0.5 * mouth.jaw),
          raise: voice * (0.12 + 0.75 * beat + 0.25 * Math.max(0, wave(0.7, 1))) + 0.22 * listen * Math.max(0, wave(0.8)),
          squint: 0.18 * voice + 0.14 * listen,
          look: [-LOOK * partner * listen + 0.25 * voice * wave(0.55), 0.1 * (1 - voice)],
        };
        person.set(pose, dt);
      }
    },
  };
}
