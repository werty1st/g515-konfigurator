// A G515 LIGHTSPEED TKL in memory, holding what a real one reported (csmarvz/g-lite, docs/reports). For test.js and index.html?demo.
(function (root) {
'use strict';
const { unhex } = root.G515;
const FACTORY = {
  0x0100: '5E380925010181014063996DEC0101FF',
  0x0101: '0101003C012CFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF18FF008180AAFF00006400000000000000000000000019FF008180AAFF0000640000000000000000000000000300000000000000000010000104000200FFFFFFFFFFFFFFFF',
};
const CONTROLS = '014C00EF00F100F300F5014E0150004E010B0144014601480 14A0142015301560 0F600F000F200F4014D014F004C004D014301450147 0149014B0158017E0116010C01380133013A012A0131015B0118010D01340127 0129012C015C016901170132012601350136 0130015A011E011A0122012501280 12B012D015D015501190000010E013B0124 0123012E015F017C010F018B0161018D004F00EC0152011B0000016A01390137 012F0160015E0115018C0180017F0034 0114015100EB00000000000001590000'.replace(/ /g, '');
const INDEX = { 0x0003: 2, 0x00D0: 18, 0x8081: 10, 0x8071: 9, 0x1B10: 11, 0x8040: 14, 0x8101: 15, 0x1B05: 16 };

class FakeG515 {
  constructor(files = {}) {
    this.files = new Map(Object.entries({ ...FACTORY, ...files }).map(([f, d]) => [Number(f), unhex(d)]));
    this.controls = new Uint8Array(256); this.controls.set(unhex(CONTROLS));
    this.parts = [1, 5, 0, 8]; this.brightness = 20; this.zones = {}; this.pictures = [null, null]; this.packets = null; this.failPacket = 0; this.keysOn = 0; this.mode = 3; this.live = null; this.power = { 0x01: 1, 0x40: 1 }; this.commits = 0; this.failAfter = Infinity;
    this.buffer = new Uint8Array(); this.fill = 0; this.active = 1; this.listeners = new Set(); this.productName = 'G515 (Demo)'; this.opened = true;
  }
  restart() { for (const p of this.pictures) if (p) p.fresh = false; } // only then are the names of new pictures reported
  async open() {} async close() {}
  addEventListener(_, f) { this.listeners.add(f); }
  removeEventListener(_, f) { this.listeners.delete(f); }
  async sendReport(id, frame) {
    const [dev, feature, fn] = frame, p = frame.slice(3), reply = new Uint8Array(19);
    const r = this.answer(feature, fn >> 4, p);
    if (typeof r === 'number') reply.set([dev, 0xFF, feature, fn, r]); else { reply.set([dev, feature, fn]); reply.set(r.slice(0, 16), 3); }
    setTimeout(() => this.listeners.forEach(f => f({ reportId: id, data: new DataView(reply.buffer) })));
  }
  // Answers "wait" and reports success in a message of its own.
  later(feature, count, status) {
    const e = new Uint8Array(19); e.set([255, feature, 0, 0, 0, count >> 8, count & 255, 1]);
    setTimeout(() => this.listeners.forEach(f => f({ reportId: 0x11, data: new DataView(e.buffer) })), 5);
    return [0, 0, count >> 8, count & 255, status];
  }
  // The reply's bytes, or a HID++ error code.
  answer(feature, fn, p) {
    const n = p[0] << 8 | p[1], size = p[2] << 8 | p[3];
    if (feature === 0) return [INDEX[n] || 0];
    if (feature === INDEX[0x0003]) return fn === 0 ? [this.parts.length] : p[0] < this.parts.length ? [this.parts[p[0]]] : 2;
    if (feature === INDEX[0x1B10]) return fn === 0 ? [0x80] : this.controls.slice(2 * p[0], 2 * p[0] + 16);
    if (feature === INDEX[0x8040]) { if (fn === 2) this.brightness = n; return [0, this.brightness]; }
    if (feature === INDEX[0x1B05]) { if (fn === 1 && p[0]) this.keysOn = p[1]; return [this.keysOn]; }
    if (feature === INDEX[0x8071] && fn === 0 && p[0] === 0xFF) {
      if (!p[2]) return [0xFF, p[1], 0, [0x0C, 0x13, 0x16, 0x17, 0x18, 0x19][p[1]]];
      const picture = this.pictures[p[3]], name = !picture ? new Uint8Array(33).fill(255) : picture.fresh ? new Uint8Array(33) : [...picture.slice(0, 32), 0];
      if (p[4] < 2) return [0xFF, 0, 1, 0, 0, picture ? 1 : 0];
      if (p[4] < 4) return [0xFF, 0, 1, 0, 0, ...(!picture ? new Uint8Array(16).fill(255) : picture.fresh ? new Uint8Array(16) : picture.slice(0x20, 0x30)).slice(11 * (p[4] - 2), 11 * (p[4] - 1))];
      return [0xFF, 0, 1, 0, 0, ...name.slice(11 * (p[4] - 4), 11 * (p[4] - 3))];
    }
    if (feature === INDEX[0x8081]) {
      if (!this.live) return 5;
      if (fn === 5) for (const at of [0, 5, 10]) if (p[at]) for (let z = p[at]; z <= p[at + 1]; z++) this.zones[z] = [...p.slice(at + 2, at + 5)];
      if (fn === 6) for (const z of p.slice(3)) { if (!z) break; this.zones[z] = [...p.slice(0, 3)]; }
      if (fn === 1) for (const at of [0, 4, 8, 12]) if (p[at]) this.zones[p[at]] = [...p.slice(at + 1, at + 4)];
      return [];
    }
    if (feature === INDEX[0x00D0]) {
      if (fn === 4 && !this.packets) {
        if (p[0] < this.parts.length && this.parts[p[0]] !== 8) throw new Error('not the lighting store');
        if (p[0] >= this.parts.length || p[1] !== 1 || String.fromCharCode(...p.slice(2, 11)) !== 'RGB_V0000') return [0, 0, 0, 0, 0x93]; // as a real G515 answered
        this.packets = []; this.place = this.parts.slice(0, p[0]).filter(t => t === 8).length;
        return this.later(feature, 0, 3);
      }
      const count = this.packets.push(p.slice(0, 16)), first = this.packets[0], last = count === (first[7] << 8 | first[8]) / 16 + 2;
      if (count % 4 !== fn || count === this.failPacket) { this.packets = null; return [0, 0, count >> 8, count & 255, 0x98]; }
      if (last) { this.pictures[this.place] = Uint8Array.from(this.packets.slice(1, -1).flatMap(x => [...x])); this.pictures[this.place].fresh = true; this.packets = null; }
      if (count === 100) return this.later(feature, count, 0x83);
      return [0, 0, count >> 8, count & 255, last ? 2 : 1];
    }
    if (feature === INDEX[0x8071] && fn === 0) { const id = [0, 1, 0x0A, 0x15, 0x16, 0x17][p[1]]; return id === undefined ? 2 : [0, p[1], 0, id]; }
    if (feature === INDEX[0x8071] && fn === 5 && p[0]) { if (!p[1]) this.live = null; else if (this.mode & 1) return 5; this.claimed = p[1]; return []; }
    if (feature === INDEX[0x8071] && fn === 1) { if (!this.claimed) return 5; this.live = p.slice(1, 13); return []; }
    if (feature === INDEX[0x8071]) { if (fn === 3 && p[0] === 1) this.power[p[2]] = p[3]; return fn === 3 ? [p[0], 0, p[2], this.power[p[2]], 255, 0, 129, 128, 170, 255] : []; }
    if (feature !== INDEX[0x8101]) return 2;
    switch (fn) {
      case 2: this.buffer = new Uint8Array(n); this.fill = 0; return [];
      case 3: this.buffer.set(p.slice(0, this.buffer.length - this.fill), this.fill); this.fill += 16; return [];
      case 6: for (const bit of [0, 1]) if (p[0] >> 2 * bit & 1) this.mode = this.mode & ~(1 << bit) | (p[0] >> 2 * bit + 1 & 1) << bit; return [this.mode, 0, this.active];
      case 7: {
        if (n >= 0x100) throw new Error('factory write');
        if (this.commits >= this.failAfter) return 4;
        this.commits++; this.files.set(n, this.buffer.slice()); return [];
      }
      case 8: { const f = this.files.get(n); if (!f) return 4; this.buffer = new Uint8Array(size).fill(255); this.buffer.set(f.slice(0, size)); return []; }
      case 9: this.active = p[4]; return [];
      case 12: return this.buffer.slice(n, n + 16);
    }
    return 2;
  }
}
root.FakeG515 = FakeG515;
})(globalThis);
