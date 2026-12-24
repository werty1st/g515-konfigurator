// Own effects: a design becomes looping frames, one colour per key, shown live or stored as a picture in the keyboard. No DOM, no device.
// design: { pattern, palette: ['#rrggbb', ...], background, direction, period (ms), keys: { usage: '#rrggbb' },
//   sparkle: 0 to 100, how many random keys flash on top of the pattern, flash: '#rrggbb' }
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
const RECORDS = 719, MAX_FRAMES = 64, MIN_MS = 33, AFTERGLOW = 400; // what one stored picture holds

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
// glow: { usage: 0 to 1 }, how much of the flash colour is on top right now.
function frame(d, layout, t, glow = {}) {
  const colors = d.palette.map(parse), back = parse(d.background), zones = {};
  for (const usage in layout) {
    // Steps of 5 are not visible and keep the picture small.
    const base = () => { const c = colorAt(d, colors, back, +usage, layout[usage], t); return glow[usage] ? mix(c, parse(d.flash), glow[usage]) : c; };
    const c = d.keys[usage] ? parse(d.keys[usage]) : base().map(v => Math.min(255, Math.round(v / 5) * 5));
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
// Random keys light up at once and fade; the same ones on every loop. Returns the glow of each of the n frames.
function flashes(d, layout, n) {
  const usages = Object.keys(layout).filter(u => !d.keys[u]), glows = Array.from({ length: n }, () => ({}));
  const count = usages.length && Math.max(1, Math.round(d.sparkle / 100 * Math.min(100, d.period / 50))), length = Math.max(1, Math.round(AFTERGLOW * n / d.period));
  for (let i = 0; i < count; i++) {
    const usage = usages[Math.floor(chance(i, 4) * usages.length)], start = Math.floor((i + chance(i, 5)) / count * n);
    for (let age = 0; age < length; age++) { const g = glows[(start + age) % n]; g[usage] = Math.max(g[usage] || 0, 1 - age / length); }
  }
  return glows;
}
const isStill = d => !!PATTERNS[d.pattern].still && !d.sparkle;
const sizeOf = frames => frames.reduce((sum, f, i) => sum + commands(i ? frames[i - 1] : {}, f).length + 1, 0);
// As many frames as the time and one stored picture allow.
function animate(d, layout) {
  if (isStill(d)) return { ms: 100, frames: [frame(d, layout, 0)] };
  const most = Math.min(MAX_FRAMES, Math.floor(d.period / MIN_MS));
  // Flashes need short frames but little space: keep those and let the pattern below move only on every k-th.
  if (d.sparkle) for (let k = 1; k <= most; k++) {
    const n = Math.floor(most / k) * k, glows = flashes(d, layout, n);
    const frames = glows.map((glow, i) => frame(d, layout, Math.floor(i / k) * k / n, glow));
    if (sizeOf(frames) <= RECORDS) return { ms: Math.round(d.period / n), frames };
  }
  for (let n = most; n > 1; n--) {
    const frames = Array.from({ length: n }, (_, i) => frame(d, layout, i / n));
    if (sizeOf(frames) <= RECORDS) return { ms: Math.round(d.period / n), frames };
  }
  throw new Error('Effekt passt nicht in den Speicher');
}
root.FX = { PATTERNS, DIRECTIONS, PALETTES, isStill, RAINBOW, FIRE, RECORDS, commands, animate };
})(globalThis);
