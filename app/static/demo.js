import { rigElbowAngle, rigChestHeight } from './reps.js';
// Sample lines for /?demo=1, so the page can be designed without a key or a camera.
export function demoCues(target, exercise) {
  const lines = {
    start: 'और खिलाड़ी मैदान पर! पूरा स्टेडियम खड़ा है!',
    rep_1: 'खाता खुल गया! क्या शुरुआत है!',
    [`rep_${Math.floor(target / 2)}`]: 'आधा सफर पूरा! भीड़ झूम रही है!',
    [`rep_${Math.floor(target * 3 / 4)}`]: (['pushups', 'pullups'].includes(exercise) ? 'बाज़ू' : 'पैर') + ' जल रहे हैं, लेकिन हौसला बुलंद है!',
    [`rep_${target - 1}`]: 'बस एक और! सांसें थम गई हैं!',
    [`rep_${target}`]: 'और ये लगा छक्का! सेट पूरा!',
  };
  return Object.entries(lines).map(([id, text]) => ({ id, text }));
}

// The angle to film each exercise from, and how far round it the player may drag the picture.
// The detector counts best inside these limits.
const VIEWS = {
  pushup: { turn: 1.42, from: 1.27, to: 1.6 },
  lunge: { turn: 1.45, from: 1.27, to: 1.6 },
  jack: { turn: 0, from: -0.32, to: 0.32, height: 1.12 },
  pullup: { turn: 0.1, from: -0.4, to: 0.4 },
  skip: { turn: 0.2, from: -0.5, to: 0.5 },
  run: { turn: 0.35, from: -0.5, to: 0.5 },
};
const USUAL = 2.2; // the seconds setting that plays a movement at its own pace

// A 3D athlete doing any exercise but squats, which have simulator.js.
export async function createDrillSimulator(canvas, move) {
  const lunge = move === 'lunge', view = VIEWS[move];
  let phase = 0, steps = 0;
  const [T, { makeGround, makeRenderer }, { makeAthlete }, { MOVES }] = await Promise.all([
    import('three'), import('./ground.js'), import('./person.js'), import('./moves.js'),
  ]);
  const renderer = makeRenderer(canvas, { preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(1120, 840, false);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 4/3, 0.1, 400);
  const ground = makeGround(renderer, scene, { crowd: 1, blades: 50000 });
  const [, radius, usual] = MOVES[move].look, height = view.height ?? usual;
  const focus = new T.Vector3(5, height, 3);
  const people = new Map();
  let athlete, frame, last, clock = 0, turn = view.turn, drag;
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX, turn];
  };
  canvas.onpointermove = e => {
    if (drag) turn = Math.max(view.from, Math.min(view.to, drag[1] - (e.clientX - drag[0]) * .008));
  };
  canvas.onlostpointercapture = () => { drag = null; };
  const options = { seconds: USUAL, depth: 1 };
  function draw(now) {
    const dt = Math.max(0, Math.min(.1, (now - last) / 1000));
    last = now;
    clock += dt;
    if (lunge) {
      if (athlete.running) {
        phase += dt / options.seconds;
        if (phase >= 1) { phase -= 1; steps++; }
      }
      // A partial step reverses on the way down, before the full dip.
      const short = options.depth === 'mixed' ? steps % 2 : options.depth < 1;
      // Stand for a moment before each step: a rep starts and ends standing.
      const moved = Math.max(0, (phase - .15) / .85);
      const t = short ? .29 * Math.sin(Math.PI * moved) : moved;
      athlete.still(move, t, steps, dt);
    } else {
      athlete.speed = USUAL / options.seconds;
      // The squat simulator's 52% dip already bends a push-up elbow to 94°.
      const partial = options.depth === 'mixed' ? athlete.done % 2 : options.depth < 1;
      athlete.depth = !partial ? 1 : move === 'pushup' ? .32 : .52;
      athlete.update(dt);
    }
    camera.position.set(5 + Math.sin(turn)*radius, height + .36, 3 + Math.cos(turn)*radius);
    camera.lookAt(focus);
    ground.look(focus, camera.position);
    ground.tick(clock, camera, 840);
    renderer.render(scene, camera);
    frame = requestAnimationFrame(draw);
  }
  return {
    canvas, options,
    get pose() { return athlete.pose; },
    get done() { return lunge ? steps : athlete.done; },
    get clearance() { return rigChestHeight(athlete.pose); },
    get elbow() { return rigElbowAngle(athlete.pose); },
    async show(who) {
      if (!people.has(who)) people.set(who, makeAthlete(who).catch(error => { people.delete(who); throw error; }));
      const next = await people.get(who);
      if (athlete) scene.remove(athlete.group);
      athlete = next;
      athlete.group.position.set(5,0,3);
      athlete.running = false;
      athlete.depth = 1;
      phase = steps = 0;
      athlete.still(move,0);
      scene.add(athlete.group);
    },
    open() { cancelAnimationFrame(frame); last = performance.now(); draw(last); },
    close() { cancelAnimationFrame(frame); },
    begin() { phase = steps = 0; athlete.depth = 1; athlete.still(move, 0); athlete.done = 0; athlete.running = true; },
    halt() { athlete.running = false; },
  };
}

// Use the Hindi recordings made with Bulbul, as the demo has no key to make its own.
export async function loadRecordedClips(context, exercise) {
  const folder = '/static/' + exercise + '/';
  const response = await fetch(folder + 'hi.json');
  if (!response.ok) throw new Error('Recorded commentary unavailable');
  const tracks = await response.json();
  return Promise.all(tracks.map(async track => {
    const audio = await fetch(folder + track.name + '.mp3');
    if (!audio.ok) throw new Error('Missing audio clip');
    return { ...track, clip: await context.decodeAudioData(await audio.arrayBuffer()) };
  }));
}

let nextJackVariant = 2;
export function recordedCues(tracks, target) {
  if (tracks.some(t => t.variant === 2)) {
    tracks = tracks.filter(t => (t.variant ?? 1) === nextJackVariant);
    nextJackVariant = nextJackVariant === 2 ? 1 : 2;
  }
  const ids = { start: 'start', first: 'rep_1', halfway: 'rep_' + Math.ceil(target / 2),
    last: 'rep_' + (target - 1), finish: 'rep_' + target };
  return tracks.map(track => ({ ...track, id: ids[track.stage ?? track.name] }));
}
