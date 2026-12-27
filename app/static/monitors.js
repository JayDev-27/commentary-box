// The two screens in the commentary box: live pictures from the ground. He is on the left
// one and she is on the right, each doing a set of ten squats with the count underneath.
import * as T from 'three';
import { SANS } from './ground.js';

const WIDE = 512, HIGH = 318, SET = 10;
const SPOT = new T.Vector3(0, 0, 2); // where the camera points: open grass, stands behind

// Draw the count over the foot of the picture, as broadcasters do.
function scoreboard() {
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 84;
  const g = canvas.getContext('2d'), texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = 8;
  let shown = -1;
  return { texture, set(count) {
    if (count === shown) return;
    shown = count;
    g.fillStyle = '#16172b'; g.fillRect(0, 0, 640, 84);
    g.textBaseline = 'middle'; g.fillStyle = '#fff';
    g.font = `600 62px ${SANS}`; g.fillText(count, 26, 47);
    const x = 38 + g.measureText(count).width;
    g.font = `400 32px ${SANS}`; g.fillText(`of ${SET}`, x, 50);
    for (let i = 0; i < SET; i++) { g.fillStyle = i < count ? '#e2712a' : '#4a4d6b'; g.beginPath(); g.arc(252 + i * 38, 42, 12, 0, 7); g.fill(); }
    texture.needsUpdate = true;
  } };
}

// players: [{ athlete, face, turn, count }], where face is the screen's mesh in the box.
export function goLive(renderer, scene, ground, players) {
  const camera = new T.PerspectiveCamera(25, WIDE / HIGH, 0.1, 400);
  camera.position.copy(SPOT).add(new T.Vector3(0, 1.25, 5));
  camera.lookAt(SPOT.x, 0.78, SPOT.z);
  const target = samples => {
    const t = new T.WebGLRenderTarget(WIDE, HIGH, { samples, type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
    t.texture.anisotropy = 8;
    return t;
  };
  const into = (picture, what) => {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(picture); renderer.render(what, camera); renderer.setRenderTarget(before);
  };
  // The ground never changes behind them, so one picture of it is enough.
  const backdrop = target(4), leave = ground.crowd.uniforms.leave, gone = leave.value;
  leave.value = 0;
  ground.look(new T.Vector3(SPOT.x, 0.8, SPOT.z), camera.position); ground.tick(3, camera, HIGH);
  into(backdrop, scene);
  leave.value = gone;

  // Each screen has a small stage of its own: one player, the sun and a shadow on the grass.
  const stages = players.map(({ athlete, face, turn, count }) => {
    const stage = new T.Scene();
    stage.background = backdrop.texture; stage.environment = scene.environment; stage.environmentIntensity = 0.95;
    const sun = new T.DirectionalLight(ground.sun.color, ground.sun.intensity), fill = new T.DirectionalLight(ground.bounce.color, 1.75);
    sun.position.copy(ground.sun.position); sun.target.position.copy(ground.sun.target.position);
    sun.castShadow = true; sun.shadow.mapSize.set(512, 512); sun.shadow.normalBias = 0.02; sun.shadow.bias = -0.0005; sun.shadow.radius = 3;
    Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 1, far: 60 });
    fill.position.copy(camera.position).add(new T.Vector3(2, 3, 0)); fill.target.position.copy(SPOT);
    const grass = new T.Mesh(new T.PlaneGeometry(12, 12), new T.ShadowMaterial({ color: 0x12200c, opacity: 0.5 }));
    grass.rotation.x = -Math.PI / 2; grass.position.copy(SPOT); grass.receiveShadow = true;
    athlete.group.position.copy(SPOT); athlete.group.rotation.y = turn; athlete.group.visible = true;
    athlete.speed = 0.8; athlete.play('squat'); athlete.done = count;
    stage.add(sun, sun.target, fill, fill.target, grass, athlete.group);
    const picture = target(4), board = scoreboard();
    const bar = new T.Mesh(new T.PlaneGeometry(0.62, 0.0814), new T.MeshBasicMaterial({ map: board.texture, color: 0xe4e4e4, fog: false }));
    bar.position.set(0, -0.1518, 0.002);
    face.material = new T.MeshBasicMaterial({ map: picture.texture, fog: false });
    face.add(bar);
    return { stage, athlete, picture, board, wait: 0, owed: 0 };
  });

  let turn = 0;
  const film = (s, still) => {
    if (still) s.athlete.still('squat', 0.45);
    else {
      if (s.athlete.done >= SET && (s.wait += s.owed) > 3) { s.athlete.done = 0; s.wait = 0; } // take a breath, then go again
      s.athlete.running = s.athlete.done < SET;
      s.athlete.update(Math.min(s.owed, 0.1));
    }
    s.owed = 0;
    s.board.set(Math.min(SET, s.athlete.done));
    into(s.picture, s.stage);
  };
  stages.forEach(s => film(s, true));
  // Call once a frame while the box is in view. The screens take turns, so it costs half as much.
  return (dt, still) => {
    for (const s of stages) s.owed += dt;
    if (!still) film(stages[turn = 1 - turn], false);
  };
}
