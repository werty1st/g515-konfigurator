// HID++ 2.0 protocol for the Logitech G515 (0x8101 onboard files, 0x1B05 key bindings).
// Formats from csmarvz/g-lite and mevdschee/logirgb (MIT); see README.md. No DOM in here.
// Classic script, not a module, so index.html also works when opened directly from disk.
(function (root) {
'use strict';

const USER_DIR = 0x0000, USER_PROFILE = 0x0008, FACTORY_DIR = 0x0100, FACTORY_PROFILE = 0x0101;
const PROFILE_LENGTH = 99, RECORDS = 30, RECORD = 11, CHOICE = 74, LINK = 93;
const FIRST_FILE = 0x09, LAST_FILE = 0x7F, SECTOR = 128;

const EFFECTS = {
  0x00: { name: 'Aus' },
  0x01: { name: 'Statisch', color: true },
  0x0A: { name: 'Atmen', color: true, period: [1000, 20000, 5000] },
  0x15: { name: 'Farbzyklus', period: [1000, 20000, 5000] },
  0x16: { name: 'Welle', period: [1000, 20000, 5000], direction: true },
  0x17: { name: 'Ripple (bei Tastendruck)', color: true, period: [2, 200, 20] },
  0x0C: { name: 'Eigener Effekt', own: true },
  0x18: { name: 'Pulsar Point (Werkseffekt)', color: true, color2: true },
};

// ---- bytes ----
const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
const unhex = s => {
  if (typeof s !== 'string' || s.length % 2 || /[^0-9a-f]/i.test(s)) throw new Error('Ungültige Hex-Daten');
  return Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16));
};
// An error whose text can be translated: {0} and so on stand for the arguments.
const fail = (text, ...args) => Object.assign(new Error(text.replace(/\{(\d)\}/g, (_, i) => args[i])), { text, args });
const code16 = n => '0x' + n.toString(16);
const be16 = n => [n >> 8 & 255, n & 255];
const be32 = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255];
const u16 = (b, at) => b[at] << 8 | b[at + 1];
const u32 = (b, at) => (u16(b, at) * 65536) + u16(b, at + 2);
const same = (a, b) => !!a && !!b && hex(a) === hex(b);
function crc32(bytes) {
  let crc = -1;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = crc >>> 1 ^ (crc & 1 ? 0xEDB88320 : 0);
  }
  return ~crc >>> 0;
}

// ---- transport ----
class HidppError extends Error {
  constructor(code) { super('Tastatur meldet HID++-Fehler ' + code16(code)); Object.assign(this, { code, text: 'Tastatur meldet HID++-Fehler {0}', args: [code16(code)] }); }
}

// device: a WebHID HIDDevice (or fake.js). Calls must be sequential.
class Hidpp {
  constructor(device) {
    this.device = device; this.tag = 0; this.index = {}; this.pending = null;
    this.listener = e => this.received(e.reportId, new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
    device.addEventListener('inputreport', this.listener);
  }
  close() { this.device.removeEventListener('inputreport', this.listener); this.pending?.reject(new Error('Tastatur getrennt')); }
  received(id, r) {
    const p = this.pending;
    if ((id !== 0x10 && id !== 0x11) || r[0] !== 0xFF) return;
    if (this.onEvent && !(r[2] & 15)) this.onEvent(r[1], r.slice(3)); // software id 0: sent by the keyboard on its own
    if (!p) return;
    if ((r[1] === 0xFF || r[1] === 0x8F) && r[2] === p.feature && r[3] === p.fn) p.reject(new HidppError(r[4]));
    else if (r[1] === p.feature && r[2] === p.fn) p.resolve(r.slice(3));
  }
  async call(feature, fn, params = []) {
    this.tag = this.tag % 15 + 1;
    const frame = new Uint8Array(19);
    frame.set([0xFF, feature, fn << 4 | this.tag]);
    frame.set(params, 3);
    let timer;
    try {
      const reply = new Promise((resolve, reject) => {
        this.pending = { feature, fn: frame[2], resolve, reject };
        timer = setTimeout(() => reject(new Error('Keine Antwort von der Tastatur (schläft sie? Taste drücken und erneut versuchen)')), 3000);
      });
      this.device.sendReport(0x11, frame).catch(this.pending.reject); // not awaited: it may never finish once the keyboard is switched off
      return await reply;
    } finally { clearTimeout(timer); this.pending = null; }
  }
  // Calls a feature by its id; its index differs between firmwares.
  async feature(id, fn, params) {
    if (!await this.has(id)) throw fail('Tastatur bietet Funktion {0} über diese Verbindung nicht an', code16(id));
    return this.call(this.index[id], fn, params);
  }
  async has(id) {
    if (this.index[id] === undefined) this.index[id] = (await this.call(0, 0, be16(id)))[0];
    return this.index[id] !== 0;
  }
}

// ---- onboard files ----
async function readBuffer(h, size) {
  const out = new Uint8Array(size);
  for (let at = 0; at < size; at += 16) out.set((await h.feature(0x8101, 0xC, be16(at))).slice(0, Math.min(16, size - at)), at);
  return out;
}
async function readFile(h, file, size) {
  try { await h.feature(0x8101, 8, [...be16(file), ...be16(size)]); }
  catch (e) { if (e.code === 4 && file < FACTORY_DIR) return null; throw e; } // never written
  return readBuffer(h, size);
}
async function writeFile(h, file, data) {
  if (file >= FACTORY_DIR || file > LAST_FILE) throw new Error('Werksspeicher wird nicht beschrieben');
  await h.feature(0x8101, 2, be16(data.length));
  for (let at = 0; at < data.length; at += 16) await h.feature(0x8101, 3, data.slice(at, at + 16));
  if (!same(await readBuffer(h, data.length), data)) throw new Error('Puffer-Prüfung fehlgeschlagen, nichts geschrieben');
  const crc = crc32(file === USER_DIR ? data.slice(4) : data);
  await h.feature(0x8101, 7, [...be16(file), ...be16(data.length), ...be32(crc)]);
  if (!same(await readFile(h, file, data.length), data)) throw new Error('Rücklesen aus dem Flash stimmt nicht überein. Backup wiederherstellen.');
}

// Directory: CRC32, count, 10 bytes per entry (number, feature, flags|length, CRC32, file), FF.
function entriesOf(dir) {
  return Array.from({ length: dir[4] }, (_, i) => {
    const at = 5 + 10 * i;
    return { number: dir[at], feature: u16(dir, at + 1), flags: dir[at + 3] & 0xC0, length: u16(dir, at + 3) & 0x3FFF, crc: u32(dir, at + 5), file: dir[at + 9] };
  });
}
function buildDirectory(entries) {
  const body = [entries.length, ...entries.flatMap(e => [e.number, ...be16(e.feature), e.flags | e.length >> 8, e.length & 255, ...be32(e.crc), e.file]), 0xFF];
  return Uint8Array.from([...be32(crc32(body)), ...body]);
}
const validDirectory = d => !!d && d.length >= 16 && d.length === 6 + 10 * d[4] && crc32(d.slice(4)) === u32(d, 0);
const validProfile = p => !!p && p.length === PROFILE_LENGTH && p[0] <= 1 && p[1] === 1;
const isProfile = e => e.feature === 0x8101;
const isBindings = e => e.feature === 0x1B05 && e.flags === 0x40;

async function readDirectory(h) {
  const head = await readFile(h, USER_DIR, 16);
  return !head || head[4] < 2 || head[4] > 24 ? head : readFile(h, USER_DIR, 6 + 10 * head[4]);
}

// Reads everything the keyboard's user directory lists. `problem` set: do not edit, only restore or reset.
async function readFiles(h) {
  const s = { factoryProfile: await readFile(h, FACTORY_PROFILE, PROFILE_LENGTH), factoryDir: await readFile(h, FACTORY_DIR, 16), files: {}, problem: null };
  const fe = validDirectory(s.factoryDir) ? entriesOf(s.factoryDir) : [];
  if (!validProfile(s.factoryProfile) || fe.length !== 1 || !isProfile(fe[0]) || fe[0].length !== PROFILE_LENGTH)
    throw new Error('Unbekanntes Speicherformat (anderes Modell oder Firmware?). Es wird nichts angefasst.');
  s.dir = await readDirectory(h);
  if (s.dir) {
    if (validDirectory(s.dir))
      for (const e of entriesOf(s.dir)) if (e.file >= USER_PROFILE) s.files[e.file] = await readFile(h, e.file, e.length);
  }
  s.problem = check(s.dir, s.files);
  if (!s.dir && await readFile(h, USER_PROFILE, PROFILE_LENGTH)) s.problem = 'Profil ohne Verzeichnis (abgebrochener Schreibvorgang?)';
  return s;
}
function check(dir, files) {
  if (!dir) return null;
  if (!validDirectory(dir)) return 'Verzeichnis im Tastaturspeicher ist unbekannt oder beschädigt';
  const entries = entriesOf(dir), profiles = entries.filter(isProfile), bindings = entries.filter(isBindings);
  if (new Set(entries.map(e => e.file)).size !== entries.length || new Set(entries.map(e => e.number)).size !== entries.length) return 'Doppelte Verzeichniseinträge';
  for (const e of entries) {
    if (e.file < USER_PROFILE || e.file > LAST_FILE || !files[e.file] || files[e.file].length !== e.length || crc32(files[e.file]) !== e.crc)
      return 'Eine Datei passt nicht zum Verzeichnis (abgebrochener Schreibvorgang?)';
  }
  if (profiles.length !== 1 || profiles[0].file !== USER_PROFILE || !validProfile(files[USER_PROFILE])) return 'Unbekanntes Profilformat';
  if (bindings.length > 1) return 'Mehrere Belegungslisten gefunden';
  if (bindings.length) {
    const d = files[bindings[0].file];
    if (d.length !== 2 + 11 * u16(d, 0)) return 'Unbekanntes Format der Tastenbelegung';
  }
  const link = u16(files[USER_PROFILE], LINK);
  if (link !== (bindings.length ? bindings[0].number : 0xFFFF)) return 'Profil verweist auf eine andere Belegungsliste';
  return null;
}

// ---- key bindings: 11 bytes: slot 01 00 kind 00 00 modifiers action[4] ----
// Modifiers alone are their own action: 80 00 00 00 with 40 before the modifiers (Lghub, from G HUB's code; untried).
const makeRecord = (slot, action, modifiers = 0) => action[1] === 2 && !action[3] && modifiers
  ? Uint8Array.from([slot, 1, 0, 0x80, 0, 0x40, modifiers, 0x80, 0, 0, 0])
  : Uint8Array.from([slot, 1, 0, 0x80, 0, 0, modifiers, ...action]);
function recordsOf(s) {
  const e = s.dir && entriesOf(s.dir).find(isBindings);
  if (!e) return [];
  const d = s.files[e.file];
  return Array.from({ length: u16(d, 0) }, (_, i) => d.slice(2 + 11 * i, 13 + 11 * i));
}
const bindingsFile = records => Uint8Array.from([...be16(records.length), ...[...records].sort((a, b) => a[0] - b[0]).flatMap(r => [...r])]);

// ---- lighting ----
const rgb = (b, at) => '#' + hex(b.slice(at, at + 3)).toLowerCase();
const fromRgb = c => [...unhex(c.slice(1))];
function decodeLighting(p) {
  const at = RECORDS + (p[CHOICE] & 1 ? 0 : RECORD), dimAt = RECORDS + (p[CHOICE] & 2 ? 2 : 3) * RECORD;
  const r = p.slice(at, at + RECORD), d = p.slice(dimAt, dimAt + RECORD), id = r[0], e = EFFECTS[id] || {};
  const time = o => u16(p, o) === 0xFFFF ? 0 : u16(p, o);
  const l = { effect: id, color: '#ffffff', color2: '#80aaff', period: 5000, direction: 1, dim: 50, idle: time(2), sleep: time(4) };
  if (e.color) l.color = rgb(r, 1);
  if (e.color2) l.color2 = rgb(r, 4);
  if (e.period) l.period = Math.min(e.period[1], Math.max(e.period[0], u16(r, id === 0x0A ? 4 : 7)));
  if (e.direction) l.direction = r[10];
  if (id === 0x0C) l.dim = d[8];
  else if (id === 0x15 || id === 0x16 || id === 0x18) l.dim = d[9];
  else if (d[0] === id && e.color) { const m = Math.max(...r.slice(1, 4)); if (m) l.dim = Math.round(Math.max(...d.slice(1, 4)) * 100 / m); }
  else if (e.color) l.dim = 0;
  l.dim = d[0] === 0x19 ? 50 : Math.min(100, l.dim); // 0x19: the factory's calmer variant, at full intensity
  return l;
}
function encodeEffect(l, percent) {
  const c = fromRgb(l.color || '#000000').map(x => Math.floor(x * percent / 100)), t = be16(l.period), i = Math.max(1, percent);
  switch (l.effect) {
    case 0x00: return Array(11).fill(0);
    case 0x01: return [1, ...c, 2, 0, 0, 0, 0, 0, 0];
    case 0x0A: return [0x0A, ...c, ...t, 0, i, 0, 0, 0];
    // stored picture l.card: start frame 0, how many, their time, intensity
    case 0x0C: return [0x0C, l.card, 0, 0, ...be16(l.frames.length), ...be16(l.ms), i, 0, 0];
    case 0x15: return [0x15, 0, 255, 0, 0, 0, 0, ...t, i, 0];
    case 0x16: return [0x16, 0, 255, 0, 0, 0, 0, ...t, i, l.direction];
    case 0x17: return [0x17, ...c, 255, 0, 0, ...t, 0, 0];
    case 0x18: return [0x18, ...fromRgb(l.color), ...fromRgb(l.color2), 0, 0x32, i, 0];
  }
  throw new Error('Unbekannter Effekt');
}
function withLighting(profile, l) {
  const p = profile.slice(), first = l.effect === 0x18 || l.effect === 0x0C; // these only work in the first record of each pair
  p.set(be16(l.idle || 0xFFFF), 2);
  p.set(be16(l.sleep || 0xFFFF), 4);
  p.fill(0, RECORDS, CHOICE);
  p.set(encodeEffect(l, 100), RECORDS + (first ? 0 : RECORD));
  p.set(encodeEffect(l, l.dim), RECORDS + (first ? 2 : 3) * RECORD);
  p[CHOICE] = first ? 3 : 0;
  return p;
}

// ---- saving ----
const sectors = n => Math.max(1, Math.ceil(n / SECTOR));
function freeFile(entries, length) {
  for (let f = FIRST_FILE; f + sectors(length) - 1 <= LAST_FILE; f++)
    if (entries.every(e => f + sectors(length) <= e.file || e.file + sectors(e.length) <= f)) return f;
  throw new Error('Tastaturspeicher voll');
}
// The files to write, in order, for new records and (if not null) new lighting. Pure.
// Bindings go to a free file, so an interruption before the profile write leaves the old state intact.
function plan(s, records, lighting) {
  if (s.problem) throw new Error(s.problem);
  let entries = s.dir ? entriesOf(s.dir)
    : [{ number: 1, feature: 0x8101, flags: 0x40, length: PROFILE_LENGTH, crc: 0, file: USER_PROFILE }];
  const old = entries.slice(), writes = [];
  let profile = (s.files[USER_PROFILE] || s.factoryProfile).slice();
  if (lighting) profile = withLighting(profile, lighting);
  let entry = entries.find(isBindings);
  const data = bindingsFile(records);
  if (!records.length) entries = entries.filter(e => e !== entry);
  else if (!entry || !same(s.files[entry.file], data)) {
    const next = { number: entry ? entry.number : Math.max(...entries.map(e => e.number)) + 1,
      feature: 0x1B05, flags: 0x40, length: data.length, crc: crc32(data), file: freeFile(old, data.length) };
    entries = entry ? entries.map(e => e === entry ? next : e) : [...entries, next];
    entry = next;
    writes.push([next.file, data]);
  }
  profile.set(be16(records.length ? entry.number : 0xFFFF), LINK);
  if (!same(profile, s.files[USER_PROFILE])) writes.push([USER_PROFILE, profile]);
  entries = entries.map(e => isProfile(e) ? { ...e, crc: crc32(profile) } : e);
  const dir = buildDirectory(entries);
  if (!same(dir, s.dir)) writes.push([USER_DIR, dir]);
  return { writes, dir };
}
async function activate(h, dir) {
  const e = entriesOf(dir).find(isProfile);
  if (await h.has(0x8071)) await h.feature(0x8071, 5, [1, 0, 0]); // release software lighting control
  await h.feature(0x8101, 6, [0x0F]); // onboard mode and firmware power management; 0B leaves dimming off after a live preview
  await h.feature(0x8101, 9, [0x81, 1, 1, 0, e.number, ...be16(e.length), ...be32(e.crc)]);
  const r = await h.feature(0x8101, 6, [0]);
  if (!(r[0] & 1) || r[1] !== 0 || r[2] !== e.number) throw new Error('Gespeichert, aber Profil wurde nicht aktiv. Tastatur aus- und einschalten.');
}
async function save(h, s, records, lighting) {
  const { writes, dir } = plan(s, records, lighting);
  for (const [file, data] of writes) await writeFile(h, file, data);
  await activate(h, dir);
  if (records.length) await setKeysOn(h, true); // stored bindings do nothing while this switch is off, and it is off from the factory
}
const setKeysOn = (h, on) => h.feature(0x1B05, 1, [1, on ? 1 : 0]);

// ---- live preview: the effect plays from RAM under software control, nothing is stored ----
async function showLive(h, lighting) {
  h.shown = null;
  if (!h.effects) {
    h.effects = {};
    for (let i = 0; i < 16; i++) {
      try { const r = await h.feature(0x8071, 0, [0, i, 0]); h.effects[u16(r, 2)] = i; }
      catch (e) { if (e.code) break; throw e; }
    }
  }
  const [id, ...params] = encodeEffect(lighting, 100);
  if (h.effects[id] === undefined) throw new Error('Diesen Effekt kann die Tastatur nur gespeichert zeigen');
  await h.feature(0x8101, 6, [5]);
  await h.feature(0x8071, 5, [1, 3, 4]);
  await h.feature(0x8071, 8, [1, 1, 0]); // full power, or it shows nothing after dimming
  await h.feature(0x8071, 1, [0, h.effects[id], ...params, 1]); // 1: RAM only
}
async function endLive(h) {
  h.shown = null;
  await h.feature(0x8071, 5, [1, 0, 0]);
  await h.feature(0x8101, 6, [0x0F]); // onboard mode and firmware power management; 0B leaves dimming off after a live preview
}

// ---- own effects: frames of { light: colour } from effects.js ----
// Colours show on top of Static only, which wipes them, so it is set once. The first frame can get lost, so it goes twice.
async function showFrame(h, frame) {
  if (!h.shown) {
    await showLive(h, { effect: 0x01, color: '#000000' });
    await drawFrame(h, {}, frame);
    h.shown = {};
  }
  await drawFrame(h, h.shown, frame);
  h.shown = frame;
}
async function drawFrame(h, before, frame) {
  for (const [fn, params] of FX.commands(before, frame)) await h.feature(0x8081, fn, params);
  for (let tries = 0; ; tries++) {
    try { await h.feature(0x8081, 7, [0, 0, 0, 0, 0]); return; }
    catch (e) { if (e.code !== 8 || tries > 5) throw e; await new Promise(r => setTimeout(r, 20)); } // busy
  }
}

// Stored pictures can be named and replaced, but never read back.
// Format as G HUB writes it on a G915 X: theo-antonescu/logi-ghub-linux and OpenMouse-Project/keyboard-protocol
// (AGPL-3.0; the encoding and the transfer follow its onboard-animation.ts). Opening the store as in itsNintu/g502x-onboard-rgb.
const PICTURE = 0x3000;
const pictureName = l => 'web-' + hex(be32(crc32(new TextEncoder().encode(JSON.stringify(FX.canonical(l.design))))));
const NOTE = 0x0D, NOTE_END = 0x30; // behind the name's end up to the end of the UUID: readable, so the design goes here
function encodePicture(l) {
  const name = pictureName(l), body = new Uint8Array(PICTURE).fill(0xFF);
  body.fill(0, 0, 0x3B);
  body.set(new TextEncoder().encode(name), 0);
  body.set(crypto.getRandomValues(new Uint8Array(16)), 0x20);
  body.set(FX.pack(l.design, NOTE_END - NOTE) || [], NOTE);
  const count = be16(l.frames.length);
  body.set([...count, 0, 0, 0, 0, ...count, ...be16(l.ms), 100], 0x30); // frames, start 0, length, time of each, intensity
  const commands = l.frames.flatMap((f, i) => [...FX.commands(i ? l.frames[i - 1] : {}, f), [7, [0, ...be16(i), 0, 1]]]);
  if (commands.length > FX.RECORDS) throw new Error('Effekt passt nicht in den Speicher');
  let at = 0x3B;
  for (const [fn, params] of commands) { body.fill(0, at, at + 17); body.set([fn << 4 | 0xB, ...params], at); at += 17; }
  const size = Math.ceil((at + 1) / 256) * 256; // only what is used, with at least one FF as the end
  const start = new Uint8Array(16), end = new Uint8Array(16);
  start.set([1, 0, 0, 0, 0, ...be32(size)]); end[0] = 3;
  return [start, ...Array.from({ length: size / 16 }, (_, i) => body.slice(16 * i, 16 * i + 16)), end];
}
// The numbers of the parts of the keyboard that hold pictures (type 8). The others are firmware: only these may ever be opened.
// A G515 LIGHTSPEED has one, number 3; a G915 X has two, 3 and 4.
async function lightStores(h) {
  const found = [], count = (await h.feature(0x0003, 0))[0];
  for (let n = 0; n < count; n++) if ((await h.feature(0x0003, 1, [n]))[0] === 8) found.push(n);
  return found;
}
// The names in the two places, null for an empty one; null if the keyboard has none.
// '' is a complete picture without a name: a G515 reports a new one's name only after it was restarted.
async function readPictures(h) {
  if (!await h.has(0x00D0) || !await h.has(0x8071) || !await h.has(0x0003)) return null;
  try {
    if (!(await lightStores(h)).length) return null;
    if (u16(await h.feature(0x8071, 0, [0xFF, 0, 0]), 2) !== 0x0C) return null;
    const names = [];
    for (const place of [0, 1]) {
      const b = [], valid = (await h.feature(0x8071, 0, [0xFF, 0, 1, place, 0]))[5] === 1;
      for (const page of [4, 5, 6]) b.push(...(await h.feature(0x8071, 0, [0xFF, 0, 1, place, page])).slice(5));
      const end = b.findIndex(x => !x || x === 0xFF);
      const name = String.fromCharCode(...b.slice(0, end < 0 ? 32 : end));
      names.push(name && (valid || !name.startsWith('web-')) ? name : valid ? '' : null); // our own unfinished one counts as empty
    }
    return names;
  } catch (e) { if (e.code) return null; throw e; }
}
// The design noted in a stored picture; null if there is none. The name holds its checksum.
async function readDesign(h, place, name) {
  const b = [];
  for (const page of [4, 5, 6, 2, 3]) b.push(...(await h.feature(0x8071, 0, [0xFF, 0, 1, place, page])).slice(5, page === 6 ? 15 : 16));
  const design = FX.unpack(b.slice(NOTE, NOTE_END));
  return design && pictureName({ design }) === name ? design : null;
}
// Puts the picture where the current profile doesn't point, if the keyboard has a second place. Returns the place.
async function storePicture(h, s, l, progress = () => {}) {
  const name = pictureName(l), found = s.pictures ? s.pictures.indexOf(name) : -1;
  if (found >= 0) return found;
  if (!s.pictures) throw new Error('Diese Tastatur kann keine Tastenfarben speichern');
  const p = s.files[USER_PROFILE] || s.factoryProfile;
  const used = [0, 1, 2, 3].map(i => RECORDS + i * RECORD).filter(at => p[at] === 0x0C).map(at => p[at + 1]);
  const stores = await lightStores(h), ours = [0, 1].filter(i => i < stores.length && (!s.pictures[i] || s.pictures[i].startsWith('web-')));
  const place = ours.find(i => s.pictures[i] === null) ?? ours.find(i => !used.includes(i)) ?? ours[0];
  if (place === undefined) throw new Error('Im Effektspeicher liegen fremde Effekte, es wird nichts überschrieben');
  // Every reply holds the packet's number and a status: 1 go on, 2 complete, 3 wait for the keyboard's own message with the result.
  let events = [], wake = null;
  h.onEvent = (feature, r) => { if (feature === h.index[0x00D0]) { events.push(r); if (wake) wake(); } };
  const send = async (fn, params) => {
    events = [];
    const r = await h.feature(0x00D0, fn, params);
    if ((r[4] & 0x7F) !== 3) return r;
    let timer;
    if (!events.length) await new Promise(resolve => { wake = resolve; timer = setTimeout(resolve, 10000); });
    clearTimeout(timer); wake = null;
    return events[0] || r;
  };
  try {
    const opened = await send(4, [stores[place], 1, ...new TextEncoder().encode('RGB_V0000')]);
    if ((opened[4] & 0x7F) === 3) throw new Error('Tastatur wurde nicht bereit, nichts übertragen');
    if (opened[4] !== 1) throw fail('Tastatur lehnt das Speichern ab ({0})', code16(opened[4]));
    const packets = encodePicture(l);
    for (let n = 1; n <= packets.length; n++) {
      const r = await send(n % 4, packets[n - 1]);
      if (u32(r, 0) !== n || r[4] !== (n === packets.length ? 2 : 1)) throw fail('Übertragung bei Paket {0} abgebrochen ({1})', n, code16(r[4]));
      progress(n / packets.length);
    }
  } finally { h.onEvent = null; }
  const after = await readPictures(h);
  if (!after || after[place] !== name && after[place] !== '') throw new Error('Tastatur meldet die gespeicherten Farben nicht zurück');
  after[place] = name; s.pictures = after;
  return place;
}

// ---- backup ----
// Older backups have no settings and no design.
const makeBackup = s => ({ format: 'g515-web-1', when: new Date().toISOString(), dir: s.dir ? hex(s.dir) : null,
  files: Object.fromEntries(Object.entries(s.files).filter(([, d]) => d).map(([f, d]) => [f, hex(d)])),
  settings: { brightness: s.brightness, keysOn: s.canBind ? s.keysOn : null, startup: s.startup, shutdown: s.shutdown },
  ...s.own }); // own: { design, picture }, what the app knows about the own effect in use; the keyboard doesn't return it
function parseBackup(b) {
  if (!b || b.format !== 'g515-web-1') throw new Error('Keine gültige Backup-Datei');
  const files = Object.fromEntries(Object.entries(b.files || {}).map(([f, d]) => [Number(f), unhex(d)]));
  const dir = b.dir ? unhex(b.dir) : null, problem = check(dir, files);
  if (problem) throw fail('Backup unbrauchbar: {0}', problem);
  const design = b.design === undefined ? null : FX.valid(b.design), given = b.settings || {}, settings = {};
  if (b.design !== undefined && !design) throw fail('Backup unbrauchbar: {0}', 'Unbekannter Effekt');
  if (Number.isInteger(given.brightness) && given.brightness >= 0 && given.brightness <= 100) settings.brightness = given.brightness;
  for (const k of ['keysOn', 'startup', 'shutdown']) if (typeof given[k] === 'boolean') settings[k] = given[k];
  return { dir, files, settings, design, picture: b.picture };
}
// Does not depend on the user files currently on the keyboard, so it also repairs an interrupted save.
// If the backup's own effect isn't in the keyboard any more, the present light stays and the effect is returned: { design, dim, idle, sleep }.
async function restore(h, s, backup) {
  let { dir, files, settings, design, picture } = parseBackup(backup), missing = null;
  if (!dir) {
    files = { [USER_PROFILE]: s.factoryProfile };
    dir = buildDirectory([{ number: 1, feature: 0x8101, flags: 0x40, length: PROFILE_LENGTH, crc: crc32(s.factoryProfile), file: USER_PROFILE }]);
  }
  const p = files[USER_PROFILE], card = p[RECORDS + (p[CHOICE] & 1 ? 0 : RECORD) + 1], light = decodeLighting(p);
  if (design && light.effect === 0x0C && !(picture && (s.pictures || [])[card] === picture)) {
    missing = { design, dim: light.dim, idle: light.idle, sleep: light.sleep };
    const now = !s.problem && s.files[USER_PROFILE] || s.factoryProfile, mixed = p.slice();
    mixed.set(now.slice(RECORDS, CHOICE + 1), RECORDS);
    files = { ...files, [USER_PROFILE]: mixed };
    dir = buildDirectory(entriesOf(dir).map(e => e.file === USER_PROFILE ? { ...e, crc: crc32(mixed) } : e));
  }
  for (const e of entriesOf(dir))
    if (!same(await readFile(h, e.file, e.length), files[e.file])) await writeFile(h, e.file, files[e.file]);
  if (!same(await readFile(h, USER_DIR, dir.length), dir)) await writeFile(h, USER_DIR, dir);
  await activate(h, dir);
  if (s.canBind && (settings.keysOn !== undefined || entriesOf(dir).some(isBindings))) await setKeysOn(h, settings.keysOn ?? true);
  if (settings.brightness !== undefined && s.brightness !== null) await setBrightness(h, settings.brightness);
  if (settings.startup !== undefined && s.startup !== null) await setPowerEffect(h, 0x01, settings.startup);
  if (settings.shutdown !== undefined && s.shutdown !== null) await setPowerEffect(h, 0x40, settings.shutdown);
  return missing;
}
const FACTORY_BACKUP = { format: 'g515-web-1', dir: null, files: {} };

// ---- the rest: key positions, brightness, power-on effects ----
// Control id (0x1B10) of each HID usage; a binding's slot is the id's place in the keyboard's list.
const CID = {};
for (let i = 0; i < 26; i++) CID[0x04 + i] = 0x0122 + i;
for (let i = 1; i <= 9; i++) CID[0x1D + i] = 0x0142 + i;
CID[0x27] = 0x0142; CID[0x3A] = 0x00F6;
for (let i = 0; i < 7; i++) CID[0x3B + i] = 0x00EF + i;
for (let i = 0; i < 4; i++) CID[0x42 + i] = 0x014D + i;
Object.assign(CID, {
  0x28: 0x155, 0x29: 0x14C, 0x2A: 0x156, 0x2B: 0x10C, 0x2C: 0x161, 0x2D: 0x158, 0x2E: 0x153, 0x2F: 0x15A, 0x30: 0x15B, 0x31: 0x11E,
  0x32: 0x169, 0x33: 0x15C, 0x34: 0x15D, 0x35: 0x10B, 0x36: 0x160, 0x37: 0x15F, 0x38: 0x15E, 0x39: 0x10D, 0x46: 0x04C, 0x47: 0x04E,
  0x48: 0x04D, 0x49: 0x116, 0x4A: 0x118, 0x4B: 0x11A, 0x4C: 0x117, 0x4D: 0x119, 0x4E: 0x11B, 0x4F: 0x0EB, 0x50: 0x0EC, 0x51: 0x151,
  0x52: 0x152, 0x64: 0x16A, 0x65: 0x04F, 0xE0: 0x10F, 0xE1: 0x10E, 0xE2: 0x18B, 0xE3: 0x18C, 0xE4: 0x114, 0xE5: 0x115, 0xE6: 0x18D });

async function readSlots(h) {
  const count = (await h.feature(0x1B10, 0))[0], byCid = {}, slots = {};
  for (let at = 0; at < count; at += 8) {
    const r = await h.feature(0x1B10, 1, [at]);
    for (let i = 0; i < 8 && at + i < count; i++) if (u16(r, 2 * i)) byCid[u16(r, 2 * i)] = at + i;
  }
  for (const usage in CID) if (byCid[CID[usage]] !== undefined) slots[usage] = byCid[CID[usage]];
  return slots;
}

async function readState(h) {
  if (!await h.has(0x8101)) throw new Error('Kein Zugriff auf den Onboard-Speicher über diese Verbindung. Bitte USB-Kabel verwenden.');
  const s = await readFiles(h);
  s.canBind = await h.has(0x1B05) && await h.has(0x1B10);
  s.keysOn = s.canBind && !!((await h.feature(0x1B05, 1, [0, 0]))[0] & 1);
  s.slots = s.canBind ? await readSlots(h) : {};
  s.records = s.problem ? [] : recordsOf(s);
  s.lighting = decodeLighting(!s.problem && s.files[USER_PROFILE] || s.factoryProfile);
  s.brightness = await h.has(0x8040) ? u16(await h.feature(0x8040, 1), 0) : null;
  s.pictures = await readPictures(h);
  if (s.lighting.effect === 0x0C) {
    const p = s.files[USER_PROFILE] || s.factoryProfile;
    s.lighting.card = p[RECORDS + (p[CHOICE] & 1 ? 0 : RECORD) + 1];
  }
  const names = s.pictures || [], place = s.lighting.effect === 0x0C ? s.lighting.card : names.findIndex(Boolean);
  s.design = names[place] ? await readDesign(h, place, names[place]) : null;
  s.startup = await readPowerEffect(h, 0x01);
  s.shutdown = await readPowerEffect(h, 0x40);
  return s;
}
async function readPowerEffect(h, id) {
  try { return (await h.feature(0x8071, 3, [0, 0, id]))[3] !== 2; } catch { return null; }
}
async function setPowerEffect(h, id, on) {
  const r = await h.feature(0x8071, 3, [0, 0, id]); // keep its colours
  await h.feature(0x8071, 3, [1, 0, id, on ? 1 : 2, ...r.slice(4, 10)]);
}
const setBrightness = (h, value) => h.feature(0x8040, 2, be16(value));

root.G515 = { Hidpp, EFFECTS, CID, hex, unhex, crc32, entriesOf, buildDirectory, readFiles, readState, makeRecord, recordsOf,
  decodeLighting, withLighting, plan, save, makeBackup, parseBackup, restore, FACTORY_BACKUP, setKeysOn, pictureName, encodePicture, storePicture, showFrame, showLive, endLive, setBrightness, setPowerEffect };
})(globalThis);
