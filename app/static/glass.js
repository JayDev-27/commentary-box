// The nav's liquid glass: a bar that bends what scrolls beneath it, and a lens that glides
// to the link you tap, on springs.
const NS = 'http://www.w3.org/2000/svg';
// Only Chromium can bend a backdrop with an SVG filter. Others get the frosted glass in site.css.
const bends = 'userAgentData' in navigator && matchMedia('(prefers-reduced-transparency: no-preference)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// How rounded glass bends light: red says how far left or right to look, green up or down.
// Flat in the middle; towards the rim it looks further and further in.
function bevel(width, height, radius, rim) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const g = canvas.getContext('2d'), image = g.createImageData(width, height), data = image.data;
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const x = i + 0.5 - width / 2, y = j + 0.5 - height / 2;
    const qx = Math.abs(x) - width / 2 + radius, qy = Math.abs(y) - height / 2 + radius;
    const corner = qx > 0 && qy > 0, l = Math.hypot(qx, qy) || 1;
    const deep = radius - (corner ? l : Math.max(qx, qy)); // how far in from the edge
    const t = Math.max(0, Math.min(1, 1 - deep / rim)), bend = t ** 2.4;
    const nx = corner ? qx / l : qx > qy ? 1 : 0, ny = corner ? qy / l : qx > qy ? 0 : 1;
    const o = (i + j * width) * 4;
    data[o] = 128 - Math.sign(x) * nx * bend * 127; data[o + 1] = 128 - Math.sign(y) * ny * bend * 127;
    data[o + 2] = 128; data[o + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

// Bend whatever is behind an element. Call the result with its size when that changes.
// Only for blurred backgrounds: until the map has loaded, everything behind sits a little off.
function bend(element, name, { rim, strength, blur, rest }) {
  if (!bends) return () => {};
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'optics'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<filter id="${name}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="soft"/>
    <feImage x="0" y="0" preserveAspectRatio="none" result="map"/>
    <feDisplacementMap in="soft" in2="map" scale="${strength}" xChannelSelector="R" yChannelSelector="G"/></filter>`;
  document.body.append(svg);
  const map = svg.querySelector('feImage');
  let made = '';
  return (width, height, radius) => {
    width = Math.round(width); height = Math.round(height);
    if (width < 8 || height < 8) return;
    const key = `${width} ${height}`;
    if (key !== made) { made = key; map.setAttribute('href', bevel(width, height, Math.min(radius, height / 2), rim)); }
    map.setAttribute('width', width); map.setAttribute('height', height);
    element.style.backdropFilter = `url(#${name}) ${rest}`;
  };
}

export function glass(nav) {
  const sheet = nav.querySelector('.sheet'), lens = nav.querySelector('.lens'), list = nav.querySelector('ul');
  const links = [...list.querySelectorAll('a')];
  const shapeSheet = bend(sheet, 'bar-glass', { rim: 20, strength: 46, blur: 5, rest: 'saturate(1.7) brightness(1.06)' });
  new ResizeObserver(() => { shapeSheet(sheet.offsetWidth, sheet.offsetHeight, 20); settle(true); }).observe(sheet);

  // ---------- The lens ----------

  // Each edge is its own spring. The edge in front is quicker, so the drop stretches as it
  // sets off and gathers itself when it lands.
  const edges = { left: 0, right: 0, top: 0, bottom: 0 }, speed = { left: 0, right: 0, top: 0, bottom: 0 };
  let goal = null, picked = null, fade = 0, held = null, lift = 0, lifting = 0, last = 0, running = false, placed = false;
  const box = link => ({ left: link.offsetLeft, right: link.offsetLeft + link.offsetWidth, top: link.offsetTop, bottom: link.offsetTop + link.offsetHeight });
  const paint = () => {
    const w = edges.right - edges.left, h = edges.bottom - edges.top;
    const rush = Math.min(0.16, Math.abs(speed.left + speed.right + speed.top + speed.bottom) / 9000);
    lens.style.width = `${w}px`; lens.style.height = `${h}px`;
    lens.style.transform = `translate(${edges.left}px,${edges.top}px) scale(${1 + 0.1 * lift},${(1 + 0.2 * lift) * (1 - rush)})`;
  };
  function step(now) {
    const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
    let moving = false;
    for (let n = 0; n < 4; n++) {
      const h = dt / 4;
      for (const [near, far] of [['left', 'right'], ['top', 'bottom']]) {
        const ahead = goal[near] + goal[far] > edges[near] + edges[far] ? far : near;
        for (const edge of [near, far]) {
          const stiff = held ? 900 : edge === ahead ? 520 : 250;
          speed[edge] += ((goal[edge] - edges[edge]) * stiff - speed[edge] * 2 * 0.72 * Math.sqrt(stiff)) * h;
          edges[edge] += speed[edge] * h;
        }
      }
      lifting += (((held ? 1 : 0) - lift) * 420 - lifting * 24) * h; lift += lifting * h;
    }
    for (const edge in edges) moving ||= Math.abs(goal[edge] - edges[edge]) > 0.05 || Math.abs(speed[edge]) > 2;
    moving ||= Math.abs((held ? 1 : 0) - lift) > 0.002 || Math.abs(lifting) > 0.01;
    if (!moving) { Object.assign(edges, goal); for (const e in speed) speed[e] = 0; lift = held ? 1 : 0; lifting = 0; running = false; }
    paint();
    if (moving) requestAnimationFrame(step);
  }
  const go = (to, jump) => {
    goal = to;
    if (jump || !placed || calm.matches) {
      Object.assign(edges, goal); for (const e in speed) speed[e] = 0;
      placed = true; paint();
    } else if (!running) { running = true; last = performance.now(); requestAnimationFrame(step); }
  };
  // Rest on the link just tapped, or else on the page you are on.
  function settle(jump = false) {
    const link = picked ?? list.querySelector('[aria-current]');
    lens.classList.toggle('on', Boolean(link));
    if (!link) { placed = false; return; }
    go(box(link), jump);
  }

  for (const link of links) link.draggable = false;
  const pick = link => { picked = link; clearTimeout(fade); };

  // Press and the drop lifts off the bar; drag it along and let go over a link to open it.
  const nearest = (x, y) => links.reduce((best, link) => {
    const r = link.getBoundingClientRect(), d = Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2);
    return d < best.d ? { link, d } : best;
  }, { d: Infinity }).link;
  let swallow = false;
  list.addEventListener('pointerdown', event => {
    if (event.button) return;
    held = { x: event.clientX, y: event.clientY, dragged: false };
    pick(nearest(event.clientX, event.clientY)); swallow = false; settle();
  });
  addEventListener('pointermove', event => {
    nav.style.setProperty('--at', `${event.clientX - nav.getBoundingClientRect().left}px`); // where the light catches the glass
    if (!held) return;
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) > 6) held.dragged = true;
    if (!held.dragged) return;
    pick(nearest(event.clientX, event.clientY));
    const at = box(picked), frame = list.getBoundingClientRect(), upright = list.offsetHeight > list.offsetWidth * 0.4;
    const [a, b, first, end, point] = upright
      ? ['top', 'bottom', links[0].offsetTop, links.at(-1).offsetTop + links.at(-1).offsetHeight, event.clientY - frame.top]
      : ['left', 'right', links[0].offsetLeft, links.at(-1).offsetLeft + links.at(-1).offsetWidth, event.clientX - frame.left];
    const half = (at[b] - at[a]) / 2, middle = Math.max(first + half, Math.min(end - half, point));
    go({ ...at, [a]: middle - half, [b]: middle + half });
  }, { passive: true });
  const drop = event => {
    if (!held) return;
    const { dragged } = held; held = null;
    if (dragged && event.type === 'pointerup') { picked.click(); swallow = true; setTimeout(() => { swallow = false; }); }
    // Stay on it while the page opens. If none does, go back to where you are.
    fade = setTimeout(() => { picked = null; settle(); }, event.type === 'pointerup' ? 1500 : 0);
    settle();
  };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  // The browser's own click after a drag would open the link the drag began on.
  list.addEventListener('click', event => { if (swallow && event.isTrusted) { event.preventDefault(); event.stopPropagation(); } }, true);

  // From one page to the next, set off from where the last page left it.
  const KEY = 'commentary-box-lens';
  addEventListener('pagehide', () => { try { sessionStorage.setItem(KEY, JSON.stringify([innerWidth, edges, placed])); } catch { /* private window */ } });
  addEventListener('pageshow', event => { if (event.persisted) { picked = null; settle(true); } }); // came back with the back button
  let from = null;
  try { from = JSON.parse(sessionStorage.getItem(KEY)); } catch { /* start in place */ }
  document.fonts.ready.then(() => {
    if (from?.[2] && from[0] === innerWidth) { Object.assign(edges, from[1]); placed = true; paint(); settle(); } else settle(true);
    lens.classList.add('ready');
  });
  return settle;
}
