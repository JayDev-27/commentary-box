// Run with: node tests/follow.test.mjs
// On a Mac without Node, see the README. The "heard" lines are what Saaras really sent.
import { wordsRead } from '../app/static/follow.js';

let failed = 0;
const say = globalThis.console?.log ?? globalThis.print;
function check(name, actual, expected) {
  if (actual !== expected) failed += 1;
  say(`${actual === expected ? 'ok  ' : 'FAIL'} ${name}${actual === expected ? '' : `: got ${actual}, wanted ${expected}`}`);
}

const en = 'Good evening, and welcome to the ground! The lights are on, the crowd is ready, and today I am calling every single squat myself!';
check('nothing heard yet', wordsRead(en, ''), 0);
check('first words', wordsRead(en, 'Good evening'), 2);
check('punctuation does not matter', wordsRead(en, 'Good evening and welcome to the ground. The lights are'), 10);
check('a misheard word is passed', wordsRead(en, 'Good evening and welcome to the ground. The lights are on, the crowd is ready, and today I am calling every single squad myself.'), 24);
check('a skipped word is passed', wordsRead(en, 'Good evening welcome to the ground'), 7);
check('other talk does not count', wordsRead(en, 'wait hang about please'), 0);
check('three misheard in a row', wordsRead(en, 'Good evening xxxx yyyy zzzz the ground'), 7);

const hi = 'नमस्कार दोस्तों, मैदान में आपका स्वागत है! भीड़ तैयार है, और आज हर एक स्क्वाट की कमेंट्री मेरी है!';
check('a repeated word is not jumped to', wordsRead(hi, 'नमस्कार दोस्तों मैदान में आपका स्वागत है'), 7);
check('Hindi to the end', wordsRead(hi, 'नमस्कार दोस्तों, मैदान में आपका स्वागत है। भीड़ तैयार है और आज हर एक स्क्वाड की कमेंट्री मेरी है।'), 19);

const te = 'నమస్కారం మిత్రులారా, మైదానానికి స్వాగతం! ప్రేక్షకులు సిద్ధంగా ఉన్నారు, ఈరోజు ప్రతి స్క్వాట్‌కి కామెంటరీ నేనే చెప్తాను!';
check('one word heard as two', wordsRead(te, 'నమస్కారం మిత్రులారా, మైదానానికి స్వాగతం. ప్రేక్షకులు సిద్ధంగా ఉన్నారు. ఈరోజు ప్రతి స్క్వాడ్ కి కామెంటరీ నేనే చెప్తాను.'), 13);

if (failed) throw new Error(`${failed} failed`);
say('all passed');
