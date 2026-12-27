import { rigElbowAngle, rigChestHeight } from './reps.js';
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

// Measure the rendered elbows, independently of the camera overlay.
export async function createPushupSimulator(canvas) {
  const [T, { makeGround, makeRenderer }, { makeAthlete }, { MOVES }] = await Promise.all([
    import('three'), import('./ground.js'), import('./person.js'), import('./moves.js'),
  ]);
  const renderer = makeRenderer(canvas, { preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(1120, 840, false);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 4/3, 0.1, 400);
  const ground = makeGround(renderer, scene, { crowd: 1, blades: 50000 });
  const [start, radius, height] = MOVES.pushup.look;
  const focus = new T.Vector3(5, height, 3);
  const people = new Map();
  let athlete, frame, last, clock = 0, turn = start + .3, drag;
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX, turn];
  };
  // Stay side-on: from further round, the detector loses an arm.
  canvas.onpointermove = e => {
    if (drag) turn = Math.max(1.27, Math.min(1.6, drag[1] - (e.clientX - drag[0]) * .008));
  };
  canvas.onlostpointercapture = () => { drag = null; };
  const options = { seconds: 2.2, depth: 1 };
  function draw(now) {
    const dt = Math.max(0, Math.min(.1, (now - last) / 1000));
    last = now;
    clock += dt;
    athlete.speed = MOVES.pushup.seconds / options.seconds;
    // The squat simulator's 52% dip already bends a push-up elbow to 94°.
    const partial = options.depth === 'mixed' ? athlete.done % 2 : options.depth < 1;
    athlete.depth = partial ? .32 : 1;
    athlete.update(dt);
    camera.position.set(5 + Math.sin(turn)*radius, height + .36, 3 + Math.cos(turn)*radius);
    camera.lookAt(focus);
    ground.look(focus, camera.position);
    ground.tick(clock, camera, 840);
    renderer.render(scene, camera);
    frame = requestAnimationFrame(draw);
  }
  return {
    canvas, options,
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
      athlete.still('pushup',0);
      scene.add(athlete.group);
    },
    open() { cancelAnimationFrame(frame); last = performance.now(); draw(last); },
    close() { cancelAnimationFrame(frame); },
    begin() { athlete.depth = 1; athlete.still('pushup', 0); athlete.done = 0; athlete.running = true; },
    halt() { athlete.running = false; },
  };
}
