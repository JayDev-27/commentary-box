// Sculpting a body takes a few seconds, so the four we use are stored in people/*.bin:
// each part's points in whole numbers, stored as differences, then gzipped.
//
// After changing body.js, store them again. In the browser console on any page of the site:
//   (await import('/static/baked.js')).download('man', 'kit')     and 'woman', and 'suit'
// then put the files in app/static/people/.
const POINT = 14000, EDGE = 60000; // steps to a metre
const FIELDS = [ // name, numbers per point, stored as, scale
  ['position', 3, Int16Array, POINT, true], ['normal', 3, Int8Array, 127], ['color', 3, Uint8Array, 255],
  ['trim', 1, Int16Array, EDGE], ['skinIndex', 4, Uint8Array, 1], ['skinWeight', 4, Uint8Array, 255],
];

export function sculpt(who, outfit) {
  return new Promise((done, fail) => {
    const worker = new Worker(new URL('./body.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { worker.terminate(); done(data.parts); };
    worker.onerror = event => { worker.terminate(); fail(new Error(event.message || 'Could not build the player.')); };
    worker.postMessage({ who, outfit });
  });
}

function pack(parts) {
  const chunks = [], head = parts.map(p => ({ name: p.name, points: p.position.length / 3, corners: p.index.length }));
  const text = new TextEncoder().encode(JSON.stringify(head));
  chunks.push(new Uint32Array([text.length]), text);
  let size = 4 + text.length;
  const push = a => { if (size % 4) { const pad = new Uint8Array(4 - size % 4); chunks.push(pad); size += pad.length; } chunks.push(a); size += a.byteLength; };
  for (const p of parts) {
    push(Int32Array.from(p.index, (v, i) => v - (i ? p.index[i - 1] : 0)));
    for (const [name, n, Kind, scale, step] of FIELDS) {
      const from = p[name], out = new Kind(from.length), top = Kind === Int16Array ? 32767 : Infinity;
      const whole = v => Math.max(-top, Math.min(top, Math.round(v * scale)));
      for (let i = 0; i < from.length; i++) out[i] = whole(from[i]) - (step && i >= n ? whole(from[i - n]) : 0);
      if (name === 'skinWeight') for (let i = 0; i < out.length; i += 4) { // they must still add up to one
        const sum = out[i] + out[i + 1] + out[i + 2] + out[i + 3], most = [0, 1, 2, 3].reduce((a, k) => (out[i + k] > out[i + a] ? k : a), 0);
        out[i + most] += 255 - sum;
      }
      push(out);
    }
  }
  return new Blob(chunks).stream().pipeThrough(new CompressionStream('gzip'));
}
export const bake = async (who, outfit) => new Response(pack(await sculpt(who, outfit))).blob();
export async function download(who, outfit) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await bake(who, outfit)); a.download = `${who}-${outfit}.bin`; a.click();
}

function unpack(buffer) {
  const long = new Uint32Array(buffer, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, long)));
  let at = 4 + long;
  const take = (Kind, count) => { at += (4 - at % 4) % 4; const a = new Kind(buffer, at, count); at += a.byteLength; return a; };
  return head.map(({ name, points, corners }) => {
    const part = { name, index: new Uint32Array(corners) }, turns = take(Int32Array, corners);
    for (let i = 0, v = 0; i < corners; i++) part.index[i] = v += turns[i];
    for (const [field, n, Kind, scale, step] of FIELDS) {
      const from = take(Kind, points * n);
      if (Kind !== Int16Array) { part[field] = from; continue; } // the graphics card reads these as they are
      const out = part[field] = new Float32Array(from.length), whole = [0, 0, 0];
      for (let i = 0; i < from.length; i++) out[i] = (step ? (whole[i % n] += from[i]) : from[i]) / scale;
    }
    return part;
  });
}

export async function body(who, outfit) {
  try {
    const reply = await fetch(new URL(`./people/${who}-${outfit}.bin`, import.meta.url));
    if (!reply.ok) throw new Error(`No stored ${who} in ${outfit}`);
    return unpack(await new Response(reply.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  } catch (error) {
    console.warn(error, 'Sculpting instead.');
    return sculpt(who, outfit);
  }
}
