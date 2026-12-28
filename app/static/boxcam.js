// The camera in the commentary box: both commentators at their desk, facing us. Whoever has
// the line talks with their hands while the other listens.
import * as T from 'three';
import { BOX, makeGround, makeRenderer, takeSeat } from './ground.js';
import { makePerson } from './person.js';
import { presenters } from './presenters.js';

const SHARP = Math.min(2, Math.max(1.5, devicePixelRatio)); // the picture is small, and faces need the pixels
const mix = (a, b, t) => a + (b - a) * t;

export async function openBox(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 16 / 9, 0.1, 200);
  await document.fonts.load('400 40px "Tiro Devanagari Hindi"').catch(() => {});
  const ground = makeGround(renderer, scene, { crowd: 1, blades: 1 });
  scene.children.filter(c => c.isPoints).forEach(c => { c.visible = false; }); // behind this camera
  const [man, woman] = await Promise.all(['man', 'woman'].map((who, i) => makePerson(who, { outfit: 'suit', hair: 0.6, detail: 0.7 }).then(person => {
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
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.normalBias = 0.022; key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { near: 1, far: 6 });
  lamp(0xdfe3ff, 7, -2, 1.7, -2.2);
  for (const x of [-2.4, 2.4]) {
    const wash = new T.PointLight(0xff9a5c, 9, 7, 1.5);
    wash.position.set(x, BOX.floor + 0.7, BOX.back - 0.7);
    scene.add(wash);
  }
  lamp(0xaebcff, 5, -1.4, 2.6, 1.9);
  lamp(0xffc48f, 16, 1.6, 2.6, 1.9);
  let clock = 0, last = 0, seen = true;
  const desk = presenters({ man, woman });
  new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; }).observe(canvas);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The director: both of them between lines, then a push in on whoever is speaking.
  const shot = { near: 0, side: 0, hold: 0 };
  function direct(dt) {
    const side = { man: -1, woman: 1 }[desk.talking] ?? 0;
    shot.hold = side ? 0.9 : shot.hold - dt;
    const ease = calm ? 1 : 1 - Math.exp(-dt * 3.4);
    if (side) shot.side += (side - shot.side) * (shot.near < 0.1 ? 1 : ease);
    shot.near += (Number(shot.hold > 0) - shot.near) * ease;
    const k = T.MathUtils.smoothstep(shot.near, 0, 1), wide = Math.min(camera.aspect, 1.9);
    const tall = shot.side < 0 ? 1.32 : 1.26;
    // In a wide, low picture the listener stays in the shot.
    const x = shot.side * k * (camera.aspect > 2.6 ? 0.25 : 0.4), high = mix(1.06, tall, k), far = mix(3.5, 2.5, k);
    camera.position.set(x * 0.7, BOX.floor + mix(1.72, tall + 0.04, k), BOX.seat - 0.1 - far);
    camera.lookAt(x, BOX.floor + high, BOX.seat - 0.1);
    camera.fov = 2 * Math.atan(mix(0.24 / wide, camera.aspect > 2.6 ? 0.08 : 0.095, k)) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    // In a close-up the other one is out of the picture, so there is no need to draw them.
    const alone = shot.near > 0.97 && camera.aspect < 1.7 ? Math.sign(shot.side) : 0;
    man.group.visible = alone !== 1; woman.group.visible = alone !== -1;
  }
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.1);
    if (!seen || document.hidden || dt < 1 / 32) return; // the counting needs the graphics more
    last = now;
    clock += calm ? 0 : dt;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * SHARP) || canvas.height !== Math.round(h * SHARP)) {
      renderer.setPixelRatio(SHARP); renderer.setSize(w, h, false);
      camera.aspect = w / h;
    }
    desk.update(dt, calm);
    direct(dt);
    ground.tick(clock, camera, canvas.height);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
  return { talk: desk.talk };
}
