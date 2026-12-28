import { rigJackFrame, rigLungeFrame, rigElbowAngle, rigChestHeight } from './reps.js';
// Sample lines for /?demo=1, so the page can be designed without a key or a camera.
export function demoCues(target, exercise) {
  const lines = {
    start: 'और खिलाड़ी मैदान पर! पूरा स्टेडियम खड़ा है!',
    rep_1: 'खाता खुल गया! क्या शुरुआत है!',
    [`rep_${Math.floor(target / 2)}`]: 'आधा सफर पूरा! भीड़ झूम रही है!',
    [`rep_${Math.floor(target * 3 / 4)}`]: (exercise === 'pushups' ? 'बाज़ू' : 'पैर') + ' जल रहे हैं, लेकिन हौसला बुलंद है!',
    [`rep_${target - 1}`]: 'बस एक और! सांसें थम गई हैं!',
    [`rep_${target}`]: 'और ये लगा छक्का! सेट पूरा!',
  };
  return Object.entries(lines).map(([id, text]) => ({ id, text }));
}

// Bring the hands together during the final part of the overhead reach.
export function jackPose(who, t, { JOINTS, MOVES, solve }) {
  const spec = MOVES.jack.pose(JOINTS[who], { t });
  const blend = Math.max(0, (-.15 - .5*Math.cos(2*Math.PI*t))/.35);
  for (const {dirs} of spec.hands) {
    const side = Math.sign(dirs[0].x);
    dirs[0].x += (-side*.08 - dirs[0].x)*blend;
    dirs[1].x += (-side*.20 - dirs[1].x)*blend;
  }
  return solve(who, spec);
}

export async function createPushupSimulator(canvas, move = 'pushup') {
  const jack = move === 'jack';
  const lunge = move === 'lunge';
  let phase = 0, steps = 0;
  const [T, { makeGround, makeRenderer }, { makeAthlete, makePerson }, { MOVES, solve }, { JOINTS }] = await Promise.all([
    import('three'), import('./ground.js'), import('./person.js'), import('./moves.js'), import('./body.js'),
  ]);
  async function makeJack(who) {
    const person = await makePerson(who);
    return {
      group: person.group,
      still(_, t, steps, dt) {
        this.pose = jackPose(who, t, { JOINTS, MOVES, solve });
        person.set(this.pose, dt);
      },
    };
  }
  const renderer = makeRenderer(canvas, { preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(1120, 840, false);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 4/3, 0.1, 400);
  const ground = makeGround(renderer, scene, { crowd: 1, blades: 50000 });
  const [start, radius, height] = jack ? [0, 5.6, 1.12] : MOVES[move].look;
  const focus = new T.Vector3(5, height, 3);
  const people = new Map();
  let athlete, frame, last, clock = 0, turn = jack ? 0 : start + .3, drag;
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX, turn];
  };
  // Stay side-on: from further round, the detector loses an arm.
  canvas.onpointermove = e => {
    if (drag && jack) turn = Math.max(-.32, Math.min(.32, drag[1] - (e.clientX - drag[0]) * .008));
    else if (drag) turn = Math.max(1.27, Math.min(1.6, drag[1] - (e.clientX - drag[0]) * .008));
  };
  canvas.onlostpointercapture = () => { drag = null; };
  const options = { seconds: 2.2, depth: 1 };
  function draw(now) {
    const dt = Math.max(0, Math.min(.1, (now - last) / 1000));
    last = now;
    clock += dt;
    if (lunge || jack) {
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
      athlete.speed = MOVES.pushup.seconds / options.seconds;
      // The squat simulator's 52% dip already bends a push-up elbow to 94°.
      const partial = options.depth === 'mixed' ? athlete.done % 2 : options.depth < 1;
      athlete.depth = partial ? .32 : 1;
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
    get jackFrame() { return rigJackFrame(athlete.pose); },
    get lungeFrame() { return rigLungeFrame(athlete.pose); },
    get clearance() { return rigChestHeight(athlete.pose); },
    get elbow() { return rigElbowAngle(athlete.pose); },
    async show(who) {
      if (!people.has(who)) people.set(who, (jack ? makeJack : makeAthlete)(who).catch(error => { people.delete(who); throw error; }));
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
