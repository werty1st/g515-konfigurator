// node test.js : checks against files G HUB wrote to a real G515 LIGHTSPEED TKL, and saves/interruptions on the fake.
require('./effects.js'); require('./g515.js'); require('./fake.js');
const assert = require('node:assert'), G = globalThis.G515, FX = globalThis.FX, Fake = globalThis.FakeG515;
const P = link => '0001003C012C00470035003100350000000000000000000000000000000018FF00AB00B8FC00326400000000000000000000000018FF00AB00B8FC0032320000000000000000000000000300000000000000000010000104000200FFFF' + link + 'FFFFFFFF';
const PLAIN = { 0: '9BC985CA01018101406388D0450708FF', 8: P('FFFF') };             // report 11:19, nothing bound
const FIVE = { 0: '261305DB020181014063DCB07A2708021B0540399EAE218C09FF', 8: P('0002'), // report 09:37, five keys bound
  9: '00050101008000000080020004020100800000018002000603010080000008800200151101008000000080020005120100800000038002002B' };
const MACRO = { 0: 'AA82B82F030181014063E1D0539708021B050022CEB18D7009031B05402393AEA4FC0AFF', 8: P('0003'), // report 11:29
  9: '430004400032440004400032430005400032440005400032430006400032440006FF',
  10: '00030101008000000080010001020100000000000009000011010080000000800300E2' };
const key = (slot, usage, mod) => G.makeRecord(slot, [0x80, 2, 0, usage], mod);
const media = (slot, usage) => G.makeRecord(slot, [0x80, 3, 0, usage]);
const open = async files => { const d = new Fake(files), h = new G.Hidpp(d); return { d, h, s: await G.readState(h) }; };

// Everything the page loads is kept for the offline start and gets published.
{
  const fs = require('node:fs'), read = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
  const kept = [...read('sw.js').match(/FILES = \[(.*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const published = read('.github/workflows/pages.yml').match(/cp (.*) _site/)[1].split(' ');
  for (const [, f] of read('index.html').matchAll(/<(?:script src|link rel="\w+" href)="([^"]+)"/g)) assert(kept.includes(f), f);
  for (const f of ['sw.js', 'index.html', ...kept.slice(1)]) assert(published.includes(f) && fs.existsSync(__dirname + '/' + f), f);
}

// Every German text in the code and the page has its translations.
{
  require('./lang.js');
  const fs = require('node:fs'), { TEXTS, LANGUAGES, T } = globalThis.LANG, read = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
  const html = read('index.html'), code = html.slice(html.indexOf("'use strict'")) + read('g515.js') + read('effects.js'), body = html.slice(html.indexOf('<aside>'), html.indexOf('<script'));
  const used = [...code.matchAll(/(?:\bT|\brun|\bask|\bfail|Error|\bgroup)\('([^']+)'|(?:read|\)|\}), '([^']+)'\);|return '([A-ZÄÖÜ][^']+)'|problem = '([^']+)'|name: '([^']+)'/g)].map(m => m.slice(1).find(Boolean))
    .concat([...body.matchAll(/>([^<>]+)/g)].map(m => m[1].trim().replace(/\s+/g, ' ').replace('&amp;', '&')).filter(t => /[a-z]{2}/i.test(t)), Object.keys(FX.PALETTES), Object.values(FX.DIRECTIONS));
  assert(used.length > 150);
  assert.deepEqual([...new Set(used)].filter(t => !TEXTS[t] && !['Mute', 'GitHub · AGPL-3.0', 'Enter', 'Shift', 'change'].includes(t)), []);
  const holes = t => (t.match(/\{\d\}/g) || []).sort().join();
  for (const [t, row] of Object.entries(TEXTS)) {
    assert(row.length === 1 || row.length === Object.keys(LANGUAGES).length - 1, t);
    for (const r of row) { assert(r, t); assert.equal(holes(r), holes(t), t); }
  }
  assert.equal(globalThis.LANG.preferred(['ja-JP', 'fr-CA', 'de']), 'fr'); assert.equal(globalThis.LANG.preferred(['ja']), 'en');
  globalThis.LANG.current = 'en'; assert.equal(T('Backup unbrauchbar: {0}', 'Unbekanntes Profilformat'), 'Backup unusable: Unknown profile format');
  assert.equal(T(new Error('Unbekannter Effekt')), 'Unknown effect'); globalThis.LANG.current = 'de';
}

(async () => {
  assert.equal(G.crc32(Buffer.from('123456789')), 0xCBF43926);

  // Same bindings as G HUB made give G HUB's files byte for byte.
  let { d, h, s } = await open(PLAIN);
  assert.equal(s.problem, null);
  await G.save(h, s, [key(0x12, 0x2B, 3), key(1, 4), key(0x11, 5), key(2, 6, 1), key(3, 0x15, 8)], null);
  for (const f in FIVE) assert.equal(G.hex(d.files.get(+f)), FIVE[f], 'file ' + f);
  // Removing all of them gives the unbound state back.
  await G.save(h, await G.readState(h), [], null);
  for (const f in PLAIN) assert.equal(G.hex(d.files.get(+f)), PLAIN[f]);

  // PrtSc, ScrLk, Pause to Mute, Vol-, Vol+ on a keyboard fresh from the factory. Effects and factory files untouched.
  ({ d, h, s } = await open({}));
  assert.deepEqual([s.slots[0x46], s.slots[0x47], s.slots[0x48]], [0x16, 0x07, 0x17]);
  for (const usage in G.CID) if (+usage !== 0x31) assert(s.slots[usage] !== undefined, 'no slot for ' + usage); // 0x31 is ANSI only
  await G.save(h, s, [media(0x16, 0xE2), media(7, 0xEA), media(0x17, 0xE9)], null);
  assert.equal(G.hex(d.files.get(9)), '0003' + '07010080000000800300EA' + '16010080000000800300E2' + '17010080000000800300E9');
  assert.equal(G.hex(d.files.get(8)).slice(0, 186), G.hex(s.factoryProfile).slice(0, 186));
  s = await G.readState(h);
  assert.equal(s.problem, null); assert.equal(s.records.length, 3);
  assert.equal(s.keysOn, true); // off from the factory: without it the stored bindings do nothing

  // The live preview writes no flash, and ending it gives the keyboard its own lighting back.
  const commits = d.commits;
  await G.showLive(h, { ...s.lighting, effect: 0x0A, color: '#0000ff', period: 2000 });
  assert.equal(G.hex(d.live), '020000FF07D00064000000' + '01'); assert.equal(d.mode, 0);
  await G.endLive(h);
  assert.equal(d.live, null); assert.equal(d.mode, 3); assert.equal(d.commits, commits);
  assert.equal(G.hex(G.makeRecord(1, [0x80, 2, 0, 0], 8)), '010100800040088000' + '0000');

  // Editing keeps G HUB's macro file, its record and the old bindings file until the directory moves.
  ({ d, h, s } = await open(MACRO));
  assert.equal(s.problem, null);
  await G.save(h, s, [...s.records, media(0x16, 0xE2)], null);
  assert.equal(G.hex(d.files.get(9)), MACRO[9]); assert.equal(G.hex(d.files.get(10)), MACRO[10]);
  s = await G.readState(h);
  assert.equal(s.problem, null); assert.equal(s.records.length, 4); assert.equal(s.records.find(r => r[0] === 2)[3], 0);

  // Files longer than one 128 byte sector don't overlap others.
  await G.save(h, s, Array.from({ length: 80 }, (_, i) => key(i, 4)), null);
  s = await G.readState(h); assert.equal(s.problem, null); assert.equal(s.records.length, 80);
  const used = G.entriesOf(s.dir).flatMap(e => Array.from({ length: Math.ceil(e.length / 128) }, (_, i) => e.file + i));
  assert.equal(new Set(used).size, used.length);

  // Every effect survives a round trip.
  for (const id in G.EFFECTS) {
    if (+id === 0x0C) continue; // below: its colours aren't in the profile
    const e = G.EFFECTS[id], l = { ...G.decodeLighting(s.factoryProfile), effect: +id, dim: 40, idle: 0, sleep: 900 };
    if (e.color) l.color = '#ff8000';
    if (e.period) l.period = e.period[0];
    const back = G.decodeLighting(G.withLighting(s.factoryProfile, l));
    for (const k of ['effect', 'idle', 'sleep', ...(e.color ? ['color'] : []), ...(e.color2 ? ['color2'] : []), ...(e.period ? ['period'] : []), ...(+id ? ['dim'] : [])])
      assert.equal(back[k], l[k], e.name + ' ' + k);
  }
  // G HUB's own effect re-encodes to the same bytes.
  assert.equal(G.hex(G.withLighting(G.unhex(PLAIN[8]), G.decodeLighting(G.unhex(PLAIN[8])))), PLAIN[8]);

  // Own effects: every pattern fits, loops, and keeps single keys; replaying the stored commands gives the frames back.
  const layout = {}; Object.keys(G.CID).filter(u => +u !== 0x31).forEach((u, i) => { layout[u] = [i % 17 / 16, Math.floor(i / 17) / 5]; }); layout[0xE7] = [.7, 1];
  const design = { pattern: 'solid', palette: ['#101010'], background: '#000000', direction: 'right', period: 5000, keys: { 0x46: '#ffff00', 0x47: '#ff0000', 0x48: '#00ff00' } };
  const own = d => ({ ...G.decodeLighting(G.unhex(PLAIN[8])), effect: 0x0C, dim: 50, design: d, ...FX.animate(d, layout) });
  for (const pattern in FX.PATTERNS) for (const direction in FX.DIRECTIONS) for (const period of [1000, 20000]) {
    const l = own({ ...design, pattern, direction, period, palette: FX.RAINBOW }), body = Buffer.concat(G.encodePicture(l).slice(1, -1)), zones = {};
    let at = 0x3B, n = 0;
    for (; body[at] !== 255; at += 17) {
      const p = [...body.subarray(at + 1, at + 17)];
      if (body[at] === 0x1B) for (let i = 0; i < 16 && p[i]; i += 4) zones[p[i]] = p[i + 1] << 16 | p[i + 2] << 8 | p[i + 3];
      else if (body[at] === 0x6B) for (const z of p.slice(3)) { if (!z) break; zones[z] = p[0] << 16 | p[1] << 8 | p[2]; }
      else { assert.equal(body[at], 0x7B); assert.equal(p[1] << 8 | p[2], n); assert.deepEqual(zones, l.frames[n++]); }
    }
    assert.equal(n, l.frames.length); assert(at <= 0x3000);
    assert(l.frames.every(f => f[67] === 0xFFFF00 && f[68] === 0xFF0000 && f[69] === 0x00FF00), pattern);
    if (!FX.PATTERNS[pattern].still) { assert(n >= 16, `${pattern} ${direction}: ${n} frames`); assert(Math.abs(l.ms * n - period) < period * .05); }
  }
  ({ d, h, s } = await open(PLAIN));
  const l = own({ ...design, pattern: 'wave', palette: FX.RAINBOW });
  for (const f of l.frames.slice(0, 3)) await G.showFrame(h, f);
  for (const z in l.frames[2]) assert.equal(parseInt(G.hex(d.zones[z]), 16), l.frames[2][z]);
  await G.endLive(h);
  d.failPacket = 300;
  await assert.rejects(G.storePicture(h, s, l), /Paket 300/);
  assert.deepEqual(d.pictures, [null, null]); d.failPacket = 0;
  l.card = await G.storePicture(h, s, l);
  await G.save(h, s, [], l);
  assert.equal((await G.readState(h)).pictures[0], ''); d.restart();
  s = await G.readState(h);
  assert.deepEqual([s.problem, s.lighting.effect, s.lighting.card, s.lighting.dim, s.pictures[0]], [null, 0x0C, 0, 50, G.pictureName(l)]);
  const count = l.frames.length.toString(16).padStart(4, '0').toUpperCase(), ms = l.ms.toString(16).padStart(4, '0').toUpperCase();
  assert.equal(G.hex(d.pictures[0].slice(0x30, 0x3B)), count + '00000000' + count + ms + '64');
  assert.equal(G.hex(s.files[8].slice(30, 41)), '0C000000' + count + ms + '640000'); assert.equal(G.hex(s.files[8].slice(52, 63)), '0C000000' + count + ms + '320000'); assert.equal(s.files[8][74], 3);
  assert.equal(await G.storePicture(h, s, l), 0);                                  // same effect: nothing sent
  const l2 = own({ ...design, palette: ['#000000'] });
  assert.equal(await G.storePicture(h, s, l2), 0);                                 // the only place there is: replaced
  assert.equal(d.pictures[0].length, 256);                                         // small effects are sent short
  s.pictures[0] = 'G HUB'; await assert.rejects(G.storePicture(h, s, own({ ...design, palette: ['#222222'] })), /fremde/);

  // The design comes back from the keyboard alone, exactly, or not at all.
  for (const pattern in FX.PATTERNS) for (const palette of [...Object.values(FX.PALETTES), ['#123456'], Array(5).fill('#0a0b0c')]) for (const direction in FX.DIRECTIONS) {
    const full = { ...design, pattern, palette, direction, background: '#010203', period: 7250 };
    assert.deepEqual(FX.unpack(FX.pack(full, 35)), FX.canonical(full));
  }
  assert.equal(FX.pack({ ...design, period: 5100, pattern: 'wave' }, 35), null);
  assert.equal(FX.pack({ ...design, keys: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 4, '#ffffff'])) }, 35), null);
  for (const junk of [[], Array(35).fill(0), Array(35).fill(255), [255, 20, 130]]) assert.equal(FX.unpack(junk), null);
  ({ d, h, s } = await open(PLAIN)); l.card = await G.storePicture(h, s, l); await G.save(h, s, [], l);
  d.restart(); assert.deepEqual((await G.readState(h)).design, FX.canonical(l.design));
  d.pictures[0][0x10] ^= 1; assert.equal((await G.readState(h)).design, null);

  // Two places, as on a G915 X: a new picture doesn't replace the one in use. No place: nothing is opened.
  ({ d, h } = await open(PLAIN)); d.parts = [0, 5, 8, 8]; s = await G.readState(h);
  l.card = await G.storePicture(h, s, l); await G.save(h, s, [], l); s = await G.readState(h);
  assert.deepEqual([l.card, await G.storePicture(h, s, l2)], [0, 1]);
  ({ d, h } = await open(PLAIN)); d.parts = [1, 5, 0]; s = await G.readState(h);
  assert.equal(s.pictures, null); await assert.rejects(G.storePicture(h, s, l), /keine Tastenfarben/);

  // Interrupted at each flash write: either still the old state, or refused for editing; the backup always repairs it.
  for (let n = 0; n < 3; n++) {
    ({ d, h, s } = await open(PLAIN));
    const backup = JSON.parse(JSON.stringify(G.makeBackup(s)));
    d.failAfter = n;
    await assert.rejects(G.save(h, s, [media(7, 0xE2)], { ...s.lighting, effect: 1 }));
    d.failAfter = Infinity;
    s = await G.readState(h);
    assert.equal(s.problem === null, n < 2);
    if (n === 2) assert.throws(() => G.plan(s, [], null));
    await G.restore(h, s, backup);
    s = await G.readState(h);
    assert.equal(s.problem, null); assert.equal(G.hex(s.files[8]), PLAIN[8]); assert.equal(G.hex(s.dir), PLAIN[0]);
  }
  // A backup brings back the settings, and the own effect as far as the connection allows.
  ({ d, h, s } = await open(FIVE)); const first = own({ ...design, pattern: 'wave', palette: FX.PALETTES.Ozean });
  first.card = await G.storePicture(h, s, first); await G.save(h, s, s.records, first); d.restart(); s = await G.readState(h);
  s.own = { design: FX.canonical(first.design), picture: s.pictures[0] };
  const all = JSON.parse(JSON.stringify(G.makeBackup(s))), mine = G.hex(s.files[8]);
  await G.setBrightness(h, 77); await G.setKeysOn(h, false); await G.save(h, s, [], null); s = await G.readState(h);
  assert.equal(await G.restore(h, s, all), null);                                   // still in the keyboard: complete at once
  s = await G.readState(h); assert.deepEqual([G.hex(s.files[8]), s.brightness, s.keysOn, s.records.length], [mine, 20, true, 5]);
  await G.save(h, s, [], { ...s.lighting, effect: 1, color: '#ff0000' }); d.pictures[0] = null; s = await G.readState(h);
  const missing = await G.restore(h, s, all); s = await G.readState(h);              // gone: keys back, light as it was, effect returned
  assert.deepEqual([s.problem, s.records.length, s.lighting.effect, s.lighting.color], [null, 5, 1, '#ff0000']);
  assert.deepEqual(missing, { design: all.design, dim: 50, idle: s.lighting.idle, sleep: s.lighting.sleep });
  d.files.set(0, new Uint8Array(16)); s = await G.readState(h); assert(s.problem);  // also repairs a damaged keyboard
  await G.restore(h, s, all); s = await G.readState(h); assert.deepEqual([s.problem, s.records.length], [null, 5]);
  for (const x of [{ pattern: 'nope' }, { palette: ['red'] }, { keys: { 4: 'x' } }, { period: 1 }]) assert.throws(() => G.parseBackup({ ...all, design: { ...all.design, ...x } }), /Backup/);
  ({ d, h, s } = await open(PLAIN));

  // Factory reset; a damaged backup is refused.
  await G.restore(h, s, G.FACTORY_BACKUP);
  s = await G.readState(h); assert.equal(s.problem, null); assert.equal(G.hex(s.files[8]), G.hex(s.factoryProfile));
  const bad = G.makeBackup(s); bad.files[8] = '00' + bad.files[8].slice(2);
  await assert.rejects(G.restore(h, s, bad), /Backup/);
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
