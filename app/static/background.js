// What is behind you on camera: your room, your room blurred, one of our grounds or your own picture.
//
// The pose model already finds the player, and can also say which pixels are theirs. Everything is
// drawn on a canvas over the camera picture, so counting still reads the camera itself. Nothing,
// including your own picture, leaves the device.

import { cutOut, loadPose } from './pose.js';

const CHOICES = {
  none: 'None', light: 'Light blur', strong: 'Strong blur',
  stadium: 'Stadium', box: 'Commentary box', village: 'Village ground', own: 'Your picture',
};
const PICTURES = { stadium: '/static/backdrops/stadium.jpg', box: '/static/backdrops/box.jpg', village: '/static/land.webp' };
const BLUR = { light: 64, strong: 26 }; // how many pixels wide the room is made before it is stretched back
const KEY = 'commentary-box-backdrop', OWN_KEY = 'commentary-box-backdrop-picture';
const OWN_SIZE = 1280; // longest side of a picture to keep
const MASK = [320, 240];
const SLOW_MS = 150, PATIENCE = 40; // this many slow frames in a row and we go back to the plain camera

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } }, // private window, or full
};
const surface = (width, height) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  return canvas.getContext('2d');
};

let chosen = 'none';
let picture = null; // the virtual background, once it has loaded
let ownPicture = store.get(OWN_KEY);

export const on = () => chosen !== 'none';

function load(source) {
  return new Promise((done, fail) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = () => fail(new Error('That picture could not be opened.'));
    image.src = source;
  });
}

// Get the model and the picture ready. Without them the set goes on with the plain camera.
export async function ready() {
  const wanted = chosen;
  const source = wanted === 'own' ? ownPicture : PICTURES[wanted];
  const [image] = await Promise.all([source ? load(source) : null, loadPose()]);
  await cutOut(wanted !== 'none');
  if (wanted === chosen) picture = image;
}

// ---------- Drawing ----------

// One painter for each canvas: the set, and the preview.
export function painter(canvas) {
  const out = canvas.getContext('2d'), mask = surface(...MASK), person = surface(1, 1), steps = [surface(1, 1), surface(1, 1), surface(1, 1)];
  const pixels = mask.createImageData(...MASK), sure = new Float32Array(MASK[0] * MASK[1]);
  let before = 0, slow = 0;

  // How sure the model is that each point is the player, steadied over a few frames.
  function readMask(found) {
    const values = found?.getAsFloat32Array();
    const [w, h] = MASK;
    for (let y = 0, i = 0; y < h; y++) {
      const row = values && Math.floor((y + 0.5) * found.height / h) * found.width;
      for (let x = 0; x < w; x++, i++) {
        const now = values ? values[row + Math.floor((x + 0.5) * found.width / w)] : 0;
        sure[i] += (now - sure[i]) * 0.65;
        const t = Math.max(0, Math.min(1, (sure[i] - 0.3) / 0.4));
        pixels.data[i * 4 + 3] = 255 * t * t * (3 - 2 * t);
      }
    }
    mask.putImageData(pixels, 0, 0);
  }
  function size(g, width, height) {
    if (g.canvas.width !== width || g.canvas.height !== height) Object.assign(g.canvas, { width, height });
  }
  // Mirrored, like the camera picture under it.
  function mirrored(g, source, width, height) {
    g.setTransform(-1, 0, 0, 1, width, 0);
    g.drawImage(source, 0, 0, width, height);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  // Shrink and stretch in steps. Canvas filters would be simpler, but Safari has none.
  function blurred(video, width, height, narrow) {
    let source = video;
    steps.forEach((g, n) => {
      const w = [narrow * 4, narrow, narrow * 3][n], h = Math.round(w * height / width);
      size(g, w, h);
      g.imageSmoothingQuality = 'high';
      if (n) g.drawImage(source, 0, 0, w, h); else mirrored(g, source, w, h);
      source = g.canvas;
    });
    out.drawImage(source, 0, 0, width, height);
  }
  function scene(width, height) {
    // The village is painted with an open sky.
    const sky = out.createLinearGradient(0, 0, 0, height * 0.6);
    sky.addColorStop(0, '#a9b8f3'); sky.addColorStop(0.55, '#e9e6f8'); sky.addColorStop(1, '#fbdcb9');
    out.fillStyle = sky;
    out.fillRect(0, 0, width, height);
    if (!picture) return;
    const scale = Math.max(width / picture.naturalWidth, height / picture.naturalHeight);
    const w = picture.naturalWidth * scale, h = picture.naturalHeight * scale;
    out.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h);
  }

  return {
    // seen is what the pose model said about this frame of the video. Returns false if this device is too slow.
    paint(seen, video) {
      const width = video.videoWidth, height = video.videoHeight;
      size(out, width, height);
      size(person, width, height);
      readMask(seen?.segmentationMasks?.[0]);
      if (BLUR[chosen]) blurred(video, width, height, BLUR[chosen]); else scene(width, height);
      person.globalCompositeOperation = 'copy';
      mirrored(person, video, width, height);
      person.globalCompositeOperation = 'destination-in';
      mirrored(person, mask.canvas, width, height);
      out.drawImage(person.canvas, 0, 0);
      const now = performance.now();
      slow = before && now - before > SLOW_MS ? slow + 1 : 0;
      before = now;
      return slow < PATIENCE;
    },
    clear() {
      out.clearRect(0, 0, canvas.width, canvas.height);
      sure.fill(0);
      before = slow = 0;
    },
  };
}

// The masks live on the graphics card until they are closed.
export const release = seen => seen?.segmentationMasks?.forEach(mask => mask.close());

// ---------- The panel ----------

// The section on the match card. busy() says whether a set has the camera.
export function setup(section, busy) {
  const now = el('small'), status = el('p', { role: 'status' });
  const canvas = el('canvas', { hidden: true }), video = el('video', { muted: true, playsInline: true });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Preview of your camera with this background');
  const show = el('button', { type: 'button', textContent: 'Preview on my camera' });
  const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
  const list = el('div', { className: 'backdrops' });
  file.setAttribute('aria-label', 'Your background picture');
  for (const [id, name] of Object.entries(CHOICES)) {
    const radio = el('input', { type: 'radio', name: 'backdrop', value: id });
    const swatch = el('i');
    swatch.dataset.kind = id;
    if (PICTURES[id]) swatch.style.backgroundImage = `url(${PICTURES[id]})`;
    list.append(el('label', {}, radio, swatch, name));
    radio.addEventListener('click', () => { if (id === 'own') file.click(); }); // again, to change the picture
    radio.addEventListener('change', () => { if (id !== 'own' || ownPicture) choose(id); else mark(); });
  }
  section.append(el('summary', {}, el('span', { textContent: 'Camera background' }), now),
    el('div', {}, list, file, canvas, show, status, el('p', { textContent: 'Your video and pictures stay on this device. Counting always reads the plain camera.' })));

  const paint = painter(canvas);
  let stream, asked = 0;

  function mark() {
    now.textContent = CHOICES[chosen];
    list.querySelector(`[value=${chosen}]`).checked = true;
    if (ownPicture) list.querySelector('[data-kind=own]').style.backgroundImage = `url(${ownPicture})`;
  }
  async function choose(id) {
    chosen = id;
    store.set(KEY, id);
    status.textContent = '';
    mark();
    if (!stream) return;
    try { await ready(); } catch { fail(); }
  }
  function fail(why = 'This background did not work here, so you have the plain camera.') {
    chosen = 'none'; // not saved: it may work next time
    picture = null;
    cutOut(false).catch(() => {});
    mark();
    status.textContent = why;
  }

  file.addEventListener('change', async () => {
    const [picked] = file.files;
    file.value = ''; // so the same picture can be picked again
    if (!picked) return;
    if (!/^image\/(jpeg|png|webp)$/.test(picked.type)) { status.textContent = 'Use a JPG, PNG or WebP picture.'; return; }
    const url = URL.createObjectURL(picked);
    try {
      const image = await load(url), scale = Math.min(1, OWN_SIZE / Math.max(image.naturalWidth, image.naturalHeight));
      const g = surface(Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale)));
      g.drawImage(image, 0, 0, g.canvas.width, g.canvas.height);
      ownPicture = g.canvas.toDataURL('image/jpeg', 0.82);
      const kept = store.set(OWN_KEY, ownPicture);
      await choose('own');
      if (!kept) status.textContent = 'This picture is too big to remember, so pick it again next time.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      URL.revokeObjectURL(url);
    }
  });

  function stop() {
    asked++;
    stream?.getTracks().forEach(track => track.stop());
    stream = video.srcObject = null;
    canvas.hidden = true;
    paint.clear();
    show.textContent = 'Preview on my camera';
  }
  show.addEventListener('click', async () => {
    if (stream || busy()) return stop();
    const mine = ++asked;
    status.textContent = 'Opening your camera…';
    try {
      const opened = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } })
        .catch(() => { throw new Error('Allow the camera to see a preview.'); });
      if (mine !== asked) return opened.getTracks().forEach(track => track.stop());
      stream = opened;
      show.textContent = 'Close the preview';
      video.srcObject = stream;
      await video.play();
      await ready();
      const pose = await loadPose();
      if (mine !== asked) return;
      status.textContent = '';
      canvas.hidden = false;
      const frame = () => {
        if (mine !== asked) return;
        let seen;
        try {
          seen = pose.detectForVideo(video, performance.now());
          paint.paint(seen, video);
        } catch {
          stop();
          return fail();
        } finally {
          release(seen);
        }
        requestAnimationFrame(frame);
      };
      frame();
    } catch (error) {
      if (mine !== asked) return;
      stop();
      status.textContent = error.message;
    }
  });
  section.addEventListener('toggle', () => { if (!section.open) stop(); });
  addEventListener('pagehide', stop);

  const saved = store.get(KEY);
  if (CHOICES[saved] && (saved !== 'own' || ownPicture)) chosen = saved;
  mark();
  return { stop, fail };
}
