// The match report: a picture of your set to send to a friend, in their language.

const SITE = 'commentary-box-uvpy.onrender.com';
const WIDTH = 1080;
const PAD = 80;
const TYPE = getComputedStyle(document.documentElement).getPropertyValue('--type');

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const friend = el('select', { id: 'friend' });
const make = el('button', { type: 'button', id: 'make-report', textContent: 'Write my match report' });
const share = el('button', { type: 'button', id: 'share-report', textContent: 'Share it', hidden: true });
const status = el('p', { role: 'status' });
const card = el('canvas', { id: 'report-card', hidden: true });
const section = el('section', { id: 'report', hidden: true },
  el('h2', { textContent: 'Match report' }),
  el('label', {}, 'Your friend reads ', friend), make, share, status, card);
section.style.cssText = 'display:grid;gap:12px;justify-items:start';
card.style.cssText = 'width:100%;max-width:480px;border-radius:16px';

let set; // the finished set being offered: { language, target, best }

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
  g.fillStyle = '#d3203a';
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

function draw({ headline, report, friend: other }, target) {
  const g = card.getContext('2d');
  const font = (size, weight) => `${weight} ${size}px ${TYPE}`;
  const blocks = [];
  let y = 510;
  const add = (text, size, weight, color, gap) => {
    g.font = font(size, weight);
    for (const line of wrap(text, s => g.measureText(s).width <= WIDTH - 2 * PAD)) {
      y += size * 1.4;
      blocks.push([line, y, font(size, weight), color]);
    }
    y += gap;
  };
  add(headline, 64, 800, '#ffb81c', 16);
  add(report, 40, 500, '#f5f1e6', 50);
  if (other.report !== report) {
    add(other.headline, 48, 800, '#ffb81c', 12);
    add(other.report, 36, 500, '#f5f1e6', 50);
  }
  card.width = WIDTH;
  card.height = Math.max(WIDTH, Math.ceil(y + 110)); // resizing clears the canvas
  g.fillStyle = '#0b1626';
  g.fillRect(0, 0, WIDTH, card.height);
  const put = (text, x, top, style, color) => {
    g.font = style;
    g.fillStyle = color;
    g.fillText(text, x, top);
  };
  put('COMMENTARY BOX', PAD, 120, font(40, 800), '#f5f1e6');
  // The same scoreboard as the page: an amber plate, and a ball for every squat.
  g.font = font(240, 800);
  const width = g.measureText(target).width;
  g.fillStyle = '#ffb81c';
  g.fillRect(0, 170, PAD + width + 320, 230);
  put(target, PAD, 372, font(240, 800), '#0b1626');
  put('squats', PAD + width + 30, 372, font(76, 800), '#0b1626');
  const gap = Math.min(64, (WIDTH - 2 * PAD) / target);
  for (let n = 0; n < target; n++) drawBall(g, PAD + gap * (n + 0.5), 460, gap * 0.42);
  for (const block of blocks) put(block[0], PAD, ...block.slice(1));
  put(SITE, PAD, card.height - 60, font(34, 600), '#ffb81c');
}

make.addEventListener('click', async () => {
  const mine = set;
  clear();
  make.disabled = true;
  status.textContent = 'Writing your match report…';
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
    await Promise.all([500, 800].map(weight => document.fonts.load(`${weight} 40px ${TYPE}`, words))).catch(() => {});
    if (set !== mine) return;
    draw(data, mine.target);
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
      return await navigator.share({ files: [file], text: `Beat my score: https://${SITE}` });
    } catch (error) {
      if (error.name === 'AbortError') return; // they closed the share menu
    }
  }
  const link = el('a', { href: URL.createObjectURL(blob), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  status.textContent = 'Saved as a picture. Send it to your friend!';
});
