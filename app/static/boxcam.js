// The camera in the commentary box: both commentators at their desk, facing us, talking
// whenever a line is playing.
import * as T from 'three';
import { BOX, makeGround, makeRenderer } from './ground.js';
import { commentator } from './moves.js';
import { makePerson } from './person.js';

export async function openBox(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 16 / 9, 0.1, 200);
  await document.fonts.load('400 40px "Tiro Devanagari Hindi"').catch(() => {});
  const ground = makeGround(renderer, scene, { crowd: 1, blades: 1 });
  scene.children.filter(c => c.isPoints).forEach(c => { c.visible = false; }); // behind this camera
  const [man, woman] = await Promise.all(['man', 'woman'].map((who, i) => makePerson(who, { outfit: 'suit', hair: 0.6, detail: 0.6 }).then(person => {
    person.group.position.set(i ? 0.46 : -0.46, BOX.floor, BOX.front + 2.62);
    person.group.rotation.y = Math.PI;
    scene.add(person.group);
    return person;
  })));
  camera.position.set(0, BOX.floor + 1.5, BOX.front - 0.95);
  camera.lookAt(0, BOX.floor + 1.1, BOX.front + 2.6);
  const key = new T.PointLight(0xffe2c4, 7, 7, 1.6); // a television light over the camera
  key.position.set(0.3, BOX.floor + 2.3, BOX.front - 0.3);
  scene.add(key);
  ground.look(new T.Vector3(0, BOX.floor + 1, BOX.front + 2.5), camera.position);
  let talking = false, clock = 0, last = 0, seen = true, energy = 0;
  new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; }).observe(canvas);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.1);
    if (!seen || document.hidden || dt < 1 / 32) return; // the counting needs the graphics more
    last = now;
    energy += ((talking ? 1 : 0.22) - energy) * (1 - Math.exp(-dt * 5));
    clock += calm ? 0 : dt * (0.35 + 1.1 * energy);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * 1.5) || canvas.height !== Math.round(h * 1.5)) {
      renderer.setPixelRatio(1.5); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = 2 * Math.atan(0.22 / camera.aspect) * 180 / Math.PI; camera.updateProjectionMatrix();
    }
    man.set(commentator('man', { clock, seed: 0, partner: -1 }), dt);
    woman.set(commentator('woman', { clock: clock * 0.6, seed: 2.3, partner: 1 }), dt);
    ground.tick(clock, camera, canvas.height);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
  return { talk(on) { talking = on; } };
}
