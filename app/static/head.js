// Heads built from measurements of two reference pictures (see people/README.md).
//
// The skull is lofted from the outline of the front and side views, the face comes from
// a depth map, and the pictures themselves are projected on as the skin and hair colour.
// Positions in the tables are pixels in the reference pictures.
import { JOINTS, SKIN, bodyField, rig } from './body.js';

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const SHAPES = {
  man: {
    scale: 0.000463, middle: 250, eyes: 437, ear: 1310, top: 164, bottom: 748, seam: 738,
    width: [[164, 8], [180, 92], [200, 121], [220, 155], [240, 174], [260, 185], [280, 190], [340, 191], [380, 181], [420, 168], [440, 160], [460, 153], [500, 147], [560, 142], [590, 137], [620, 129], [700, 129], [745, 131], [800, 124]],
    front: [[164, 1290], [180, 1172], [200, 1136], [220, 1107], [240, 1091], [260, 1085], [280, 1085], [300, 1092], [320, 1102], [360, 1104], [400, 1090], [560, 1092], [590, 1115], [640, 1172], [680, 1200], [700, 1207], [720, 1219], [740, 1231], [800, 1250]],
    back: [[164, 1330], [180, 1418], [200, 1452], [220, 1488], [260, 1509], [300, 1518], [380, 1519], [420, 1510], [460, 1501], [500, 1482], [540, 1462], [600, 1452], [680, 1460], [700, 1468], [740, 1488], [800, 1500]],
    earAt: [1349, 486, 41, 68, 0.14],
  },
  woman: {
    scale: 0.00045, middle: 253, eyes: 450, ear: 1290, top: 187, bottom: 762, seam: 752,
    width: [[187, 8], [200, 70], [220, 97], [240, 119], [260, 136], [280, 150], [300, 159], [320, 165], [340, 169], [360, 171], [380, 172], [400, 170], [420, 167], [440, 161], [460, 155], [480, 150], [540, 146], [560, 139], [600, 131], [620, 124], [640, 118], [720, 116], [740, 119], [760, 120], [810, 114]],
    front: [[187, 1300], [200, 1228], [220, 1163], [240, 1124], [260, 1106], [280, 1095], [300, 1090], [320, 1084], [340, 1076], [400, 1072], [440, 1085], [560, 1085], [590, 1092], [620, 1132], [660, 1176], [690, 1193], [720, 1202], [760, 1214], [810, 1228]],
    back: [[187, 1330], [200, 1385], [220, 1402], [250, 1420], [300, 1441], [350, 1451], [400, 1454], [450, 1450], [500, 1440], [550, 1428], [600, 1415], [640, 1408], [680, 1410], [720, 1422], [760, 1440], [810, 1448]],
    earAt: [1307, 489, 38, 67, 0.12],
    nose: [528, 8], // row of the tip, and how many pixels to draw it in: the depth map rounds it off too full
  },
};

// Smooth curve through a table of [pixel row, value].
function curve(table) {
  return y => {
    if (y <= table[0][0]) return table[0][1];
    for (let i = 1; i < table.length; i++) {
      if (y > table[i][0]) continue;
      const [y0, v0] = table[i - 1], [y1, v1] = table[i], h = y1 - y0;
      const slope = k => {
        if (k <= 0 || k >= table.length - 1) return 0;
        const l = (table[k][1] - table[k - 1][1]) / (table[k][0] - table[k - 1][0]);
        const r = (table[k + 1][1] - table[k][1]) / (table[k + 1][0] - table[k][0]);
        return l * r <= 0 ? 0 : 2 * l * r / (l + r); // never overshoots
      };
      const m0 = i === 1 ? (v1 - v0) / h * 1.5 : slope(i - 1), m1 = slope(i), t = (y - y0) / h;
      return v0 * (1 + 2 * t) * (1 - t) ** 2 + m0 * h * t * (1 - t) ** 2 + v1 * t * t * (3 - 2 * t) - m1 * h * t * t * (1 - t);
    }
    return table.at(-1)[1];
  };
}

const POWER = 2.25; // cross-sections are slightly squarer than an ellipse
const MIDDLE_Z = 1335; // side-view column of the widest part of the head

export function headShape(who) {
  const P = SHAPES[who], J = JOINTS[who], s = P.scale;
  const width = curve(P.width), front = curve(P.front), back = curve(P.back);
  const height = py => J.head[1] + (P.eyes - py) * s + 0.088;
  const row = y => P.eyes - (y - J.head[1] - 0.088) / s;
  const depth = px => J.head[2] + (P.ear - px) * s - 0.002;
  // The point on the skull in a direction round the head: 0 is ahead, positive to the left.
  const skull = (angle, py) => {
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const w = width(py) * s, d = Math.max(2, cos > 0 ? MIDDLE_Z - front(py) : back(py) - MIDDLE_Z) * s;
    return [Math.sign(sin) * w * Math.abs(sin) ** (2 / POWER), height(py), depth(MIDDLE_Z) + Math.sign(cos) * d * Math.abs(cos) ** (2 / POWER)];
  };
  // Rest a point on the skull, or `lift` metres above it.
  const settle = (p, lift = 0) => {
    const py = Math.max(P.top + 1, Math.min(P.bottom, row(p.y)));
    const w = width(py) * s, dz = p.z - depth(MIDDLE_Z), d = Math.max(2, dz > 0 ? MIDDLE_Z - front(py) : back(py) - MIDDLE_Z) * s;
    const k = 1 / Math.max(1e-6, (Math.abs(p.x / w) ** POWER + Math.abs(dz / d) ** POWER) ** (1 / POWER));
    const r = Math.hypot(p.x, dz) * k || 1e-6, out = 1 + lift / r;
    p.x *= k * out; p.z = depth(MIDDLE_Z) + dz * k * out;
    return p;
  };
  return { P, s, width, front, back, height, row, depth, skull, settle };
}

const loaded = {};
export function loadHead(who, T) {
  loaded[who] ??= Promise.all([
    fetch(new URL(`./people/${who}.json`, import.meta.url)).then(r => { if (!r.ok) throw new Error('No face data.'); return r.json(); }),
    new T.TextureLoader().loadAsync(new URL(`./people/${who}.jpg`, import.meta.url).href),
  ]).catch(error => { delete loaded[who]; throw error; });
  return loaded[who];
}

const ATLAS = [1040, 720];
const frontUV = (px, py) => [px / ATLAS[0], 1 - (py - 140) / ATLAS[1]];
const sideUV = (px, py) => [(px - 490) / ATLAS[0], 1 - (py - 140) / ATLAS[1]];

export function buildHead(who, face, T, detail = 1) { // detail: 1 for close-ups, less from further away
  const shape = headShape(who), { P, s } = shape;
  const sample = (grid, px, py) => {
    const i = Math.max(0, Math.min(face.nx - 1.001, (px - face.x) / face.step)), j = Math.max(0, Math.min(face.ny - 1.001, (py - face.y) / face.step));
    const a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, o = a + b * face.nx;
    return mix(mix(grid[o], grid[o + 1], u), mix(grid[o + face.nx], grid[o + face.nx + 1], u), v);
  };
  const body = bodyField(who);
  const COLS = Math.round(144 * detail) * 2, ROWS = Math.round(330 * detail);
  const position = [], plain = [], front = [], side = [], index = [], fade = [];
  for (let j = 0; j <= ROWS; j++) {
    const t = j / ROWS, py = P.top + (P.bottom - P.top) * (t < 0.12 ? t * t / 0.24 + t * 0.5 : t); // closer rows at the crown
    for (let i = 0; i <= COLS; i++) {
      const turn = i / COLS * 2 - 1; // -1 back, 0 front, 1 back again
      const angle = Math.PI * Math.sign(turn) * Math.abs(turn) ** 1.12; // more detail in the face
      const p = shape.skull(angle, py);
      plain.push(...p); // the skull without a face
      const px = P.middle - p[0] / s; // the picture's left is the person's right
      if (Math.cos(angle) > 0) {
        const inside = sample(face.edge, px, py) / 3; // pixels from the edge of the face
        const [tip, less] = P.nose ?? [0, 0];
        const ahead = sample(face.depth, px, py) - less * Math.exp(-(((px - P.middle) / 34) ** 2) - ((py - tip) / 26) ** 2);
        const hairline = who === 'man' ? smooth(316, 338, py) : 1;
        p[2] = mix(p[2], shape.depth(P.ear - ahead), smooth(0, mix(40, 12, smooth(470, 600, py)), inside) * hairline);
      }
      const join = smooth(P.seam - 38, P.seam - 14, py);
      if (join > 0) { // settle onto the shoulders and chest
        const from = shape.depth(MIDDLE_Z), l = Math.hypot(p[0], p[2] - from) || 1, u = p[0] / l, w = (p[2] - from) / l;
        let r = l;
        for (let k = 0; k < 14; k++) r -= 0.8 * body(u * r, p[1], from + w * r);
        p[0] = mix(p[0], u * r, join); p[2] = mix(p[2], from + w * r, join);
      }
      position.push(...p);
      front.push(...frontUV(px, py));
      // Behind the widest point, unroll the side view round the back of the head.
      const past = Math.max(0, Math.abs(angle) - Math.PI / 2) / (Math.PI / 2);
      const column = past > 0 ? mix(MIDDLE_Z, shape.back(py) - 4, past) : P.ear - (p[2] - shape.depth(P.ear)) / s;
      side.push(...sideUV(column, py));
      fade.push(smooth(P.seam - 62, P.seam - 6, py));
      if (i && j) { const o = position.length / 3 - 1, w = COLS + 1; index.push(o - w - 1, o - 1, o - w, o - w, o - 1, o); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  // The pictures already hold the soft shading of the features, so light them gently.
  const bare = new T.BufferGeometry();
  bare.setAttribute('position', new T.Float32BufferAttribute(plain, 3));
  bare.setIndex(index);
  bare.computeVertexNormals();
  const m = bare.attributes.normal, normal = new T.Vector3(), calm = new T.Vector3();
  for (let i = 0; i < n.count; i++) {
    calm.fromBufferAttribute(m, i);
    calm.y = Math.max(calm.y, -0.04); // the skull slopes in below the mouth, the face does not
    calm.normalize();
    const x = position[i * 3], y = position[i * 3 + 1], z = position[i * 3 + 2], join = smooth(P.seam - 42, P.seam - 14, shape.row(y));
    normal.fromBufferAttribute(n, i).lerp(calm, 0.7).normalize();
    if (join > 0) { // the body's own shading at the seam
      const e = 0.0028, q = [[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]].map(v => [v, body(x + v[0] * e, y + v[1] * e, z + v[2] * e)]);
      calm.set(...[0, 1, 2].map(a => q.reduce((sum, [v, d]) => sum + v[a] * d, 0))).normalize();
      normal.lerp(calm, join).normalize();
    }
    n.setXYZ(i, ...normal);
  }
  // Join the seam at the back
  for (let j = 0; j <= ROWS; j++) {
    const a = j * (COLS + 1), b = a + COLS, sum = new T.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, ...sum); n.setXYZ(b, ...sum);
  }
  const blend = [];
  for (let i = 0; i < n.count; i++) blend.push(smooth(0.3, 0.62, n.getZ(i) / Math.hypot(n.getX(i), n.getZ(i), 0.35)));
  finish(g, { front, side, blend, fade }, who, T);
  return [g, ...[1, -1].map(e => ear(shape, e, who, T))];
}

function finish(g, { front, side, blend, fade }, who, T) {
  g.setAttribute('uv', new T.Float32BufferAttribute(front, 2));
  g.setAttribute('uvSide', new T.Float32BufferAttribute(side, 2));
  g.setAttribute('photo', new T.Float32BufferAttribute(blend.flatMap((v, i) => [v, fade[i]]), 2));
  const { skinIndex, skinWeight } = rig(JOINTS[who], g.attributes.position.array, 'head');
  g.setAttribute('skinIndex', new T.BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new T.BufferAttribute(skinWeight, 4));
}

function ear(shape, e, who, T) {
  const { P, s, width, depth, height } = shape, [cx, cy, rx, ry, tilt] = P.earAt;
  const position = [], uv = [], index = [], RINGS = 22, TURNS = 56;
  for (const back of [0, 1]) {
    const start = position.length / 3;
    for (let k = 0; k <= RINGS; k++) for (let i = 0; i <= TURNS; i++) {
      const r = k / RINGS, a = i / TURNS * Math.PI * 2;
      const narrow = 1 - 0.2 * smooth(0, 1, Math.sin(a)); // the lobe is narrower than the top
      const u = Math.cos(a) * r * rx * narrow, v = Math.sin(a) * r * ry;
      const px = cx + u * Math.cos(tilt) - v * Math.sin(tilt), py = cy + u * Math.sin(tilt) + v * Math.cos(tilt);
      const dz = Math.abs(depth(px) - depth(MIDDLE_Z)) / ((px < MIDDLE_Z ? MIDDLE_Z - shape.front(py) : shape.back(py) - MIDDLE_Z) * s);
      const wall = width(py) * s * Math.max(0, 1 - dz ** POWER) ** (1 / POWER);
      const away = smooth(-0.95, 0.9, (px - cx) / rx); // hinged at the front, open at the back
      let x = Math.max(wall, width(cy) * s * 0.97) + mix(-0.002, 0.0145, away);
      if (back) x -= 0.0035 * (1 - r ** 8) + 0.012 * (1 - r) ** 0.5;
      else x += 0.0032 * Math.exp(-(((r - 0.86) / 0.1) ** 2)) - 0.0055 * (1 - smooth(0.2, 0.62, r));
      position.push(e * x, height(py), depth(px));
      uv.push(...sideUV(px, py));
      if (k && i) {
        const o = start + k * (TURNS + 1) + i, w = TURNS + 1;
        const turn = (e > 0) !== Boolean(back);
        if (turn) index.push(o - w - 1, o - w, o - 1, o - w, o, o - 1); else index.push(o - w - 1, o - 1, o - w, o - w, o - 1, o);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const none = new Array(position.length / 3).fill(0);
  finish(g, { front: uv, side: uv, blend: none, fade: none }, who, T);
  return g;
}

export function headMaterial(map, who, T) {
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new T.MeshPhysicalMaterial({ map, roughness: 0.6, side: T.DoubleSide, specularIntensity: 0.8, sheen: 0.15, sheenRoughness: 0.5, sheenColor: new T.Color(0xa05a40) });
  material.onBeforeCompile = shader => {
    shader.uniforms.tone = { value: new T.Color(SKIN[who]) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uvSide; attribute vec2 photo; varying vec2 vSide; varying vec2 vPhoto;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSide = uvSide; vPhoto = photo;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 tone; varying vec2 vSide; varying vec2 vPhoto;')
      .replace('#include <map_fragment>', `
        vec3 seen = mix(texture2D(map, vSide).rgb, texture2D(map, vMapUv).rgb, vPhoto.x);
        diffuseColor.rgb *= mix(seen, tone, vPhoto.y);`);
  };
  return material;
}
