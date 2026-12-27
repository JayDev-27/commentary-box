// The camera in the commentary box: both commentators at their desk, facing us, talking
// whenever a line is playing.
import * as T from 'three';
import { BOX, makeGround, makeRenderer, takeSeat } from './ground.js';
import { commentator } from './moves.js';
import { makePerson } from './person.js';

export async function openBox(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 16 / 9, 0.1, 200);
  await document.fonts.load('400 40px "Tiro Devanagari Hindi"').catch(() => {});
  const ground = makeGround(renderer, scene, { crowd: 1, blades: 1 });
  scene.children.filter(c => c.isPoints).forEach(c => { c.visible = false; }); // behind this camera
  const [man, woman] = await Promise.all(['man', 'woman'].map((who, i) => makePerson(who, { outfit: 'suit', hair: 0.6, detail: 0.6 }).then(person => {
    takeSeat(scene, person, i ? 0.41 : -0.41);
    return person;
  })));
  camera.position.set(0, BOX.floor + 1.72, BOX.seat - 3.6);
  camera.lookAt(0, BOX.floor + 1.06, BOX.seat - 0.1);
  ground.look(new T.Vector3(0, BOX.floor + 1, BOX.front + 2.5), camera.position);
  // Lit like a television studio instead of by the evening sun: a soft key that throws the
  // shadows, a weaker fill from the other side, a cool edge from behind and a warm wall.
  ground.sun.visible = ground.bounce.visible = false;
  scene.environmentIntensity = 0.3;
  const lamp = (color, power, x, y, z, toX = 0, toY = 1) => {
    const light = new T.SpotLight(color, power, 0, 0.75, 0.9, 1.6);
    light.position.set(x, BOX.floor + y, BOX.seat + z);
    light.target.position.set(toX, BOX.floor + toY, BOX.seat);
    scene.add(light, light.target);
    return light;
  };
  const key = lamp(0xfff0df, 22, 1.5, 2.5, -2.3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.normalBias = 0.012; key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { near: 1, far: 6 });
  lamp(0xdfe3ff, 7, -2, 1.7, -2.2);
  for (const x of [-2.4, 2.4]) {
    const wash = new T.PointLight(0xff9a5c, 9, 7, 1.5);
    wash.position.set(x, BOX.floor + 0.7, BOX.back - 0.7);
    scene.add(wash);
  }
  lamp(0xaebcff, 5, -1.4, 2.6, 1.9);
  lamp(0xffc48f, 16, 1.6, 2.6, 1.9);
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
      camera.aspect = w / h; camera.fov = 2 * Math.atan(0.24 / Math.min(camera.aspect, 1.9)) * 180 / Math.PI; camera.updateProjectionMatrix();
    }
    man.set(commentator('man', { clock, seed: 0, partner: -1 }), dt);
    woman.set(commentator('woman', { clock: clock * 0.6, seed: 2.3, partner: 1 }), dt);
    ground.tick(clock, camera, canvas.height);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
  return { talk(on) { talking = on; } };
}
