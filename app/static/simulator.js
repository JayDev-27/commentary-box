// A 3D athlete on the ground at first light, for sets without a camera. The AI is given the
// picture, exactly as it would be given yours.
import * as T from 'three';
import { fitFrame, makeGround, makeRenderer } from './ground.js';
import { MOVES } from './moves.js';
import { makeAthlete } from './person.js';

const USUAL = 2.2; // the seconds setting that plays a squat at its own pace

export async function createSimulator(canvas) {
  const renderer = makeRenderer(canvas, { preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(1120, 840, false);
  await document.fonts?.load('600 40px "Anek Latin"').catch(() => {});
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 4 / 3, 0.1, 400);
  const ground = makeGround(renderer, scene, { crowd: 1, blades: 50000 });
  const HOME = new T.Vector3(5, 0, 3), target = new T.Vector3();

  const people = {};
  let person, turned = MOVES.squat.look[0], visible = false, last = 0, clock = 0;
  const sim = {
    canvas,
    options: { seconds: USUAL, depth: 1 }, // depth 1 is all the way, 'mixed' alternates with cutting short
    get knee() { return person?.knee ?? 174; }, // the real angle, to compare with what the AI sees
    get pose() { return person.pose; },
    get done() { return person?.done ?? 0; },
    async show(who) {
      people[who] ??= makeAthlete(who).catch(error => { delete people[who]; throw error; });
      const chosen = await people[who];
      if (person !== chosen) { if (person) scene.remove(person.group); person = chosen; scene.add(person.group); }
      person.group.position.copy(HOME);
      person.running = false;
      person.still('squat', 0);
    },
    begin() { person.still('squat', 0); person.done = 0; person.heat = 0.12; person.running = true; },
    halt() { if (person) person.running = false; }, // the one under way is finished first
    open() { if (!visible) { visible = true; last = performance.now(); requestAnimationFrame(loop); } },
    close() { visible = false; sim.halt(); },
    frame(dt) { draw(dt); },
  };

  function draw(dt) {
    fitFrame(renderer, camera);
    clock += dt;
    if (person) {
      person.speed = USUAL / sim.options.seconds;
      person.depth = sim.options.depth;
      person.update(dt);
    }
    const [, distance, height] = MOVES.squat.look;
    target.copy(HOME).setY(height);
    camera.position.set(HOME.x + Math.sin(turned) * distance, height + 0.36, HOME.z + Math.cos(turned) * distance);
    camera.lookAt(target);
    ground.look(target, camera.position);
    ground.tick(clock, camera, canvas.height);
    renderer.render(scene, camera);
  }
  function loop(now) {
    if (!visible) return;
    // Out of sight while a set is being chosen, so only the first frame is drawn, to be ready.
    if (canvas.offsetParent || !clock) draw(Math.max(0, Math.min((now - last) / 1000, 0.1))); // a frame's stamp can be older than open()
    last = now;
    requestAnimationFrame(loop);
  }

  // Drag to walk round the athlete, but not behind: the detector misjudges knees from there.
  let from = null;
  canvas.addEventListener('pointerdown', e => { from = [e.clientX, turned]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (from) turned = Math.max(-2.1, Math.min(2.1, from[1] - (e.clientX - from[0]) * 0.008)); });
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { from = null; });
  return sim;
}
