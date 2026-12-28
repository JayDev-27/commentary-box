// The match report: a picture of your set to send to a friend, in their language.

import { EXERCISES } from './reps.js';

const SITE = 'commentary-box-uvpy.onrender.com';
const WIDTH = 1080;
const PAD = 80;
const TYPE = getComputedStyle(document.documentElement).getPropertyValue('--sans');
const SERIF = getComputedStyle(document.documentElement).getPropertyValue('--serif');

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const friend = el('select', { id: 'friend' });
const make = el('button', { type: 'button', id: 'make-report', textContent: 'Write the match report' });
const share = el('button', { type: 'button', id: 'share-report', textContent: 'Share it', hidden: true });
const status = el('p', { role: 'status' });
const card = el('canvas', { id: 'report-card', hidden: true });
const section = el('section', { id: 'report', hidden: true },
  el('h2', { textContent: 'Match report' }),
  el('label', {}, 'Your friend reads ', friend), make, share, status, card);
section.style.cssText = 'display:grid;gap:12px;justify-items:start';
card.style.cssText = 'width:100%;max-width:480px;border-radius:18px';

let set; // the finished set being offered: { language, target, best, exercise }

export function setup(languages) {
  friend.replaceChildren(...Object.entries(languages).map(([code, name]) => new Option(name, code)));
  friend.value = 'en-IN';
  document.querySelector('main').append(section);
  hide();
}

export function hide() {
  set = null;
  section.style.display = 'none';
}

export function offer(finished) {
  set = finished;
  section.hidden = false;
  section.style.display = 'grid';
  clear();
}

function clear() {
  card.hidden = share.hidden = true;
  status.textContent = '';
}

// Split text into lines that fit. Words are never broken.
export function wrap(text, fits) {
  const lines = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && fits(longer)) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

function drawBall(g, x, y, r) {
  g.save();
  g.translate(x, y);
  g.rotate(0.5);
  g.fillStyle = '#e2712a';
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = r * 0.12;
  g.setLineDash([r * 0.16, r * 0.16]);
  for (const side of [-0.22, 0.22]) {
    g.beginPath();
    g.moveTo(side * r, -r * 0.9);
    g.lineTo(side * r, r * 0.9);
    g.stroke();
  }
  g.restore();
}

function draw({ headline, report, friend: other }, target, exercise) {
  const g = card.getContext('2d');
  const font = (size, weight = 400, type = TYPE) => `${weight} ${size}px ${type}`;
  const blocks = [];
  let y = 540;
  const add = (text, style, size, color, gap) => {
    g.font = style;
    for (const line of wrap(text, s => g.measureText(s).width <= WIDTH - 2 * PAD)) {
      y += size * 1.36;
      blocks.push([line, y, style, color]);
    }
    y += gap;
  };
  add(headline, font(70, 400, SERIF), 70, '#16172b', 14);
  add(report, font(39), 39, '#3c3f5c', 48);
  if (other.report !== report) {
    add(other.headline, font(54, 400, SERIF), 54, '#16172b', 10);
    add(other.report, font(36), 36, '#3c3f5c', 48);
  }
  card.width = WIDTH;
  card.height = Math.max(WIDTH, Math.ceil(y + 110)); // resizing clears the canvas
  // The same sky as the site, with the sun behind the score
  const sky = g.createLinearGradient(0, 0, 0, card.height);
  for (const [at, color] of [[0, '#c3cdf8'], [0.3, '#e9e6f8'], [0.62, '#fbead9'], [1, '#f6c79f']]) sky.addColorStop(at, color);
  g.fillStyle = sky;
  g.fillRect(0, 0, WIDTH, card.height);
  const sun = g.createRadialGradient(870, 290, 0, 870, 290, 340);
  sun.addColorStop(0, '#ffb27acc'); sun.addColorStop(1, '#ffb27a00');
  g.fillStyle = sun; g.fillRect(0, 0, WIDTH, 700);
  g.fillStyle = '#fff6ea'; g.beginPath(); g.arc(870, 290, 92, 0, 7); g.fill();
  const put = (text, x, top, style, color) => {
    g.font = style;
    g.fillStyle = color;
    g.fillText(text, x, top);
  };
  put('Commentary Box', PAD, 122, font(46, 400, SERIF), '#16172b');
  g.font = font(270, 400, SERIF);
  const width = g.measureText(target).width;
  put(target, PAD - 8, 400, font(270, 400, SERIF), '#16172b');
  put(EXERCISES[exercise].many, PAD + width + 18, 400, font(70, 400, SERIF), '#16172b');
  const gap = Math.min(62, (WIDTH - 2 * PAD) / target);
  for (let n = 0; n < target; n++) drawBall(g, PAD + gap * (n + 0.42), 486, gap * 0.4);
  for (const block of blocks) put(block[0], PAD, ...block.slice(1));
  put(SITE, PAD, card.height - 58, font(33, 500), '#3b35b8');
}

make.addEventListener('click', async () => {
  const mine = set;
  clear();
  make.disabled = true;
  status.textContent = 'Writing the match report…';
  try {
    const res = await fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...mine, friend: friend.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Something went wrong. Try again.');
    if (set !== mine) return;
    // The picture needs its letters downloaded first. If that fails, the device's own will do.
    const words = [data.headline, data.report, data.friend.headline, data.friend.report].join(' ');
    await Promise.all([document.fonts.load(`400 40px ${TYPE}`, words), document.fonts.load(`400 40px ${SERIF}`, words)]).catch(() => {});
    if (set !== mine) return;
    draw(data, mine.target, mine.exercise);
    card.setAttribute('role', 'img');
    card.setAttribute('aria-label', `${data.headline}. ${data.report} ${data.friend.headline}. ${data.friend.report}`);
    card.hidden = share.hidden = false;
    status.textContent = '';
  } catch (error) {
    if (set === mine) status.textContent = error.message;
  } finally {
    make.disabled = false;
  }
});

share.addEventListener('click', async () => {
  const blob = await new Promise(done => card.toBlob(done, 'image/png'));
  const file = new File([blob], 'match-report.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file], text: `${set?.watched ? 'Hear a workout called live' : 'Beat my score'}: https://${SITE}` });
    } catch (error) {
      if (error.name === 'AbortError') return; // they closed the share menu
    }
  }
  const link = el('a', { href: URL.createObjectURL(blob), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  status.textContent = 'Saved as a picture. Send it to your friend!';
});
