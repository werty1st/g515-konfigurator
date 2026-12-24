// Own effects: a design becomes looping frames, one colour per key, shown live or stored as a picture in the keyboard. No DOM, no device.
// design: { pattern, palette: ['#rrggbb', ...], background, direction, period (ms), keys: { usage: '#rrggbb' } }
// layout: { usage: [x, y] }, both 0 to 1.
(function (root) {
'use strict';
const PATTERNS = {
  solid: { name: 'Fest', still: true, colors: 1 },
  gradient: { name: 'Farbverlauf', still: true, direction: true },
  wave: { name: 'Welle', direction: true },
  cycle: { name: 'Farbwechsel' },
  breathe: { name: 'Atmen', background: true },
  comet: { name: 'Komet', direction: true, background: true },
  rain: { name: 'Regen', background: true },
  stars: { name: 'Funkeln', background: true },
  fire: { name: 'Feuer' },
};
const DIRECTIONS = { right: 'Nach rechts', left: 'Nach links', down: 'Nach unten', up: 'Nach oben', diagonal: 'Diagonal', out: 'Nach außen', in: 'Nach innen', spin: 'Drehend' };
const PALETTES = {
  Regenbogen: ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'],
  Feuer: ['#200000', '#ff1000', '#ff7000', '#ffd040'],
  Lava: ['#300000', '#a00000', '#ff2000', '#ff6000', '#600000'],
  Sonnenuntergang: ['#ff8000', '#ff3020', '#e00060', '#6000a0', '#200060'],
  Herbst: ['#a02000', '#ff5000', '#ffa000', '#704000'],
  Gold: ['#ff9000', '#ffc030', '#fff0a0', '#c06000'],
  Wald: ['#003000', '#008010', '#60c000', '#006040'],
  Minze: ['#00ff90', '#a0ffd0', '#00c0a0', '#005050'],
  Ozean: ['#000040', '#0030c0', '#0090ff', '#00e0d0', '#0060a0'],
  Eis: ['#ffffff', '#a0e0ff', '#30a0ff', '#0040c0'],
  Polarlicht: ['#00ff70', '#00d0b0', '#0060ff', '#8000ff', '#00a060'],
  Galaxie: ['#100030', '#5000c0', '#c000ff', '#2040ff', '#000050'],
  Synthwave: ['#ff0090', '#ff5000', '#a000ff', '#2000c0', '#00c0ff'],
  Neon: ['#ff0080', '#00ffe0', '#c0ff00', '#8000ff'],
  Kirschblüte: ['#ff4080', '#ffb0c8', '#ffffff', '#ff70a0'],
  Bonbon: ['#ff50a0', '#ffa040', '#ffff60', '#50ffb0', '#60a0ff', '#c070ff'],
};
const RAINBOW = PALETTES.Regenbogen, FIRE = PALETTES.Feuer;
const RECORDS = 719, MAX_FRAMES = 64, MIN_MS = 33; // what one stored picture holds

const parse = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const wrap = x => x - Math.floor(x);
// around: the last colour leads back to the first.
function pick(colors, t, around) {
  const n = around ? colors.length : colors.length - 1;
  if (n < 1) return colors[0];
  const at = (around ? wrap(t) : Math.min(1, Math.max(0, t))) * n, i = Math.min(Math.floor(at), n - 1);
  return mix(colors[i], colors[(i + 1) % colors.length], at - i);
}
// Where a key is along the direction, 0 to 1.
function along(direction, [x, y]) {
  const dx = x - .5, dy = (y - .5) * .36; // the keyboard is about 2.8 times as wide as it is high
  switch (direction) {
    case 'left': return 1 - x;
    case 'down': return y;
    case 'up': return 1 - y;
    case 'diagonal': return (x + y * .36) / 1.36;
    case 'out': return Math.hypot(dx, dy) / .54;
    case 'in': return 1 - Math.hypot(dx, dy) / .54;
    case 'spin': return wrap(Math.atan2(dy, dx) / (2 * Math.PI));
    default: return x;
  }
}
const chance = (key, n) => wrap(Math.sin(key * 127.1 + n * 311.7) * 43758.5453); // the same on every run
// The colour of a key at moment t (0 to 1, looping).
function colorAt(d, colors, back, key, pos, t) {
  switch (d.pattern) {
    case 'gradient': return pick(colors, along(d.direction, pos), d.direction === 'spin');
    case 'wave': return pick(colors, along(d.direction, pos) - t, true);
    case 'cycle': return pick(colors, t, true);
    case 'breathe': { const at = t * colors.length; return mix(back, colors[Math.floor(at) % colors.length], (1 - Math.cos(2 * Math.PI * at)) / 2); }
    case 'comet': { const behind = d.direction === 'spin' ? wrap(t - along(d.direction, pos)) : t * 1.35 - along(d.direction, pos);
      return behind < 0 || behind > .35 ? back : mix(pick(colors, behind / .35, false), back, behind / .35); }
    case 'rain': { const column = Math.floor(pos[0] * 20), behind = wrap(t * (1 + Math.floor(chance(column, 1) * 2)) + chance(column, 2)) * 1.6 - pos[1];
      return behind < 0 || behind > .5 ? back : mix(colors[Math.floor(chance(column, 3) * colors.length)], back, behind / .5); }
    case 'stars': { const away = wrap(t + chance(key, 1)); return away > .3 ? back : mix(back, colors[Math.floor(chance(key, 2) * colors.length)], Math.sin(Math.PI * away / .3)); }
    case 'fire': { const f = 2 * Math.PI, [x, y] = pos;
      const n = Math.sin(f * (2 * t + 3 * x)) + Math.sin(f * (3 * t - 5 * x + y)) + Math.sin(f * (5 * t + chance(key, 1)));
      return pick(colors, y * .7 + .1 + n * .13, false); }
    default: return colors[0];
  }
}
const zoneOf = usage => usage >= 0xE0 ? usage - 0x78 : usage - 3;
function frame(d, layout, t) {
  const colors = d.palette.map(parse), back = parse(d.background), zones = {};
  for (const usage in layout) {
    // Steps of 5 are not visible and keep the picture small.
    const c = d.keys[usage] ? parse(d.keys[usage]) : colorAt(d, colors, back, +usage, layout[usage], t).map(v => Math.min(255, Math.round(v / 5) * 5));
    zones[zoneOf(usage)] = c[0] << 16 | c[1] << 8 | c[2];
  }
  return zones;
}
// The 0x8081 calls, as [function, parameters], that turn one frame into the next.
function commands(before, after) {
  const groups = new Map(), out = [], single = [];
  for (const z in after) if (before[z] !== after[z]) groups.set(after[z], [...groups.get(after[z]) || [], +z]);
  for (const [color, zones] of groups) {
    const c = [color >> 16, color >> 8 & 255, color & 255];
    let i = 0;
    for (; zones.length - i > 4; i += 13) out.push([6, [...c, ...zones.slice(i, i + 13)]]);
    for (; i < zones.length; i++) single.push([zones[i], ...c]);
  }
  for (let i = 0; i < single.length; i += 4) out.push([1, single.slice(i, i + 4).flat()]);
  return out;
}
const sizeOf = frames => frames.reduce((sum, f, i) => sum + commands(i ? frames[i - 1] : {}, f).length + 1, 0);
// As many frames as the time and one stored picture allow.
function animate(d, layout) {
  if (PATTERNS[d.pattern].still) return { ms: 100, frames: [frame(d, layout, 0)] };
  for (let n = Math.min(MAX_FRAMES, Math.floor(d.period / MIN_MS)); n > 1; n--) {
    const frames = Array.from({ length: n }, (_, i) => frame(d, layout, i / n));
    if (sizeOf(frames) <= RECORDS) return { ms: Math.round(d.period / n), frames };
  }
  throw new Error('Effekt passt nicht in den Speicher');
}
// A design without what its pattern doesn't use, always in the same order: equal light, equal text.
function canonical(d) {
  const p = PATTERNS[d.pattern];
  return { pattern: d.pattern, palette: d.palette.slice(0, p.colors), background: p.background ? d.background : '#000000',
    direction: p.direction ? d.direction : 'right', period: p.still ? 5000 : d.period, keys: d.keys };
}
// The design in a form that is safe to use, null if it isn't one. For backup files.
function valid(d) {
  const color = c => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c);
  return d && Object.hasOwn(PATTERNS, d.pattern) && Array.isArray(d.palette) && d.palette.length >= 1 && d.palette.length <= 8 && d.palette.every(color) && color(d.background)
    && Object.hasOwn(DIRECTIONS, d.direction) && d.period >= 1000 && d.period <= 20000 && d.keys && typeof d.keys === 'object'
    && Object.entries(d.keys).every(([usage, c]) => /^\d{1,3}$/.test(usage) && +usage < 256 && color(c)) ? canonical(d) : null;
}
// A design in at most `room` bytes, so another browser can read it from the keyboard; null if it doesn't fit. The order of
// PATTERNS, DIRECTIONS and PALETTES is part of the format: only append.
// pattern | direction << 4, period / 250 ms, number of colours (or 128 + palette), colours, background if used, number of keys, usage + colour of each
function pack(design, room) {
  const d = canonical(design), named = Object.values(PALETTES).findIndex(p => String(p) === String(d.palette)), keys = Object.entries(d.keys);
  const out = [Object.keys(PATTERNS).indexOf(d.pattern) | Object.keys(DIRECTIONS).indexOf(d.direction) << 4, d.period / 250,
    ...(named >= 0 ? [128 + named] : [d.palette.length, ...d.palette.flatMap(parse)]), ...(PATTERNS[d.pattern].background ? parse(d.background) : []),
    keys.length, ...keys.flatMap(([usage, c]) => [+usage, ...parse(c)])];
  return out.length <= room && out.every(Number.isInteger) && JSON.stringify(unpack(out)) === JSON.stringify(d) ? out : null;
}
// Returns null for anything that isn't a design.
function unpack(bytes) {
  let at = 3;
  const color = () => { const c = [bytes[at++], bytes[at++], bytes[at++]]; return '#' + c.map(v => (v ?? 0).toString(16).padStart(2, '0')).join(''); };
  const pattern = Object.keys(PATTERNS)[bytes[0] & 15], direction = Object.keys(DIRECTIONS)[bytes[0] >> 4], n = bytes[2];
  const palette = n >= 128 ? Object.values(PALETTES)[n - 128] : n >= 1 && n <= 8 ? Array.from({ length: n }, color) : null;
  if (!pattern || !direction || !palette || bytes[1] < 4 || bytes[1] > 80) return null;
  const background = PATTERNS[pattern].background ? color() : '#000000', keys = {};
  for (let left = bytes[at++]; left > 0 && at < bytes.length; left--) { const usage = bytes[at++]; keys[usage] = color(); }
  return { pattern, palette: [...palette], background, direction, period: bytes[1] * 250, keys };
}
root.FX = { canonical, valid, pack, unpack, PATTERNS, DIRECTIONS, PALETTES, RAINBOW, FIRE, RECORDS, commands, animate };
})(globalThis);
