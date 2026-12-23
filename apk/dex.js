// DEX file reader. Everything is decoded on demand: apps have tens of thousands of methods and use few of them.
export class Dex {
  constructor(b, tag) {
    this.b = b; this.tag = tag; const v = this.v = new DataView(b.buffer, b.byteOffset, b.byteLength), u = o => v.getUint32(o, true); if (u(0) !== 0x0a786564) throw new Error('Это не файл DEX');
    this.so = u(60); this.to = u(68); this.po = u(76); this.fo = u(84); this.mo = u(92); this.nc = u(96); this.co = u(100); this.nt = u(64); this.nm = u(88);
    this.S = new Array(u(56)); this.T = new Array(u(64)); this.P = new Array(u(72)); this.F = new Array(u(80)); this.M = new Array(u(88)); this.defs = new Map(); for (let i = 0; i < this.nc; i++) this.defs.set(this.type(u(this.co + i * 32)), this.co + i * 32);
  }
  uleb(p) { const b = this.b; let r = 0, s = 0, x; do { x = b[p.o++]; r |= (x & 127) << s; s += 7; } while (x & 128); return r >>> 0; }
  sleb(p) { const b = this.b; let r = 0, s = 0, x; do { x = b[p.o++]; r |= (x & 127) << s; s += 7; } while (x & 128); return s < 32 && x & 64 ? r | -1 << s : r; }
  str(i) { const c = this.S[i]; if (c !== undefined) return c; const b = this.b, p = { o: this.v.getUint32(this.so + i * 4, true) }, n = this.uleb(p); let o = p.o, r = ''; const a = []; for (let k = 0; k < n; k++) { const x = b[o++]; a.push(x < 128 ? x : x < 224 ? (x & 31) << 6 | b[o++] & 63 : (x & 15) << 12 | (b[o++] & 63) << 6 | b[o++] & 63); if (a.length > 4000) { r += String.fromCharCode(...a); a.length = 0; } } return this.S[i] = r + String.fromCharCode(...a); }
  type(i) { return this.T[i] ??= this.str(this.v.getUint32(this.to + i * 4, true)); }
  tlist(o) { if (!o) return []; const r = []; for (let n = this.v.getUint32(o, true), k = 0; k < n; k++) r.push(this.type(this.v.getUint16(o + 4 + k * 2, true))); return r; }
  proto(i) { return this.P[i] ??= (() => { const o = this.po + i * 12, ret = this.type(this.v.getUint32(o + 4, true)), ps = this.tlist(this.v.getUint32(o + 8, true)); return { ret, ps, d: '(' + ps.join('') + ')' + ret }; })(); }
  field(i) { return this.F[i] ??= { c: this.type(this.v.getUint16(this.fo + i * 8, true)), t: this.type(this.v.getUint16(this.fo + i * 8 + 2, true)), n: this.str(this.v.getUint32(this.fo + i * 8 + 4, true)) }; }
  method(i) { return this.M[i] ??= (() => { const o = this.mo + i * 8, p = this.proto(this.v.getUint16(o + 2, true)), n = this.str(this.v.getUint32(o + 4, true)); return { c: this.type(this.v.getUint16(o, true)), p, n, s: n + p.d }; })(); }
  classDef(d) {
    const o = this.defs.get(d); if (o === undefined) return null; const v = this.v, u = x => v.getUint32(o + x, true), sup = u(8), r = { d, dex: this, flags: u(4), sup: sup === 0xffffffff ? null : this.type(sup), ifs: this.tlist(u(12)), src: u(16) === 0xffffffff ? '' : this.str(u(16)), ann: u(20), sf: [], inf: [], dm: [], vm: [], vals: [] };
    if (u(24)) { const p = { o: u(24) }, a = this.uleb(p), b = this.uleb(p), c = this.uleb(p), e = this.uleb(p), fs = (n, L) => { for (let i = 0; n--;) { i += this.uleb(p); L.push({ i, fl: this.uleb(p), ...this.field(i) }); } }, ms = (n, L) => { for (let i = 0; n--;) { i += this.uleb(p); const fl = this.uleb(p), code = this.uleb(p); L.push({ i, fl, code, m: this.method(i) }); } }; fs(a, r.sf); fs(b, r.inf); ms(c, r.dm); ms(e, r.vm); }
    if (u(28)) { const p = { o: u(28) }; for (let n = this.uleb(p); n--;) r.vals.push(this.value(p)); } return r;
  }
  value(p) { // encoded_value → { t, v }
    const b = this.b, h = b[p.o++], t = h & 31, n = (h >> 5) + 1, raw = sx => { let r = 0n; for (let i = 0; i < n; i++) r |= BigInt(b[p.o++]) << BigInt(i * 8); return sx ? BigInt.asIntN(n * 8, r) : r; }, fb = (w) => { let r = 0n; for (let i = 0; i < n; i++) r |= BigInt(b[p.o++]) << BigInt((w - n + i) * 8); const d = new DataView(new ArrayBuffer(8)); if (w === 4) { d.setUint32(0, Number(r)); return d.getFloat32(0); } d.setBigUint64(0, r); return d.getFloat64(0); };
    switch (t) { case 0: return { t, v: b[p.o++] << 24 >> 24 }; case 2: case 4: return { t, v: Number(raw(true)) }; case 3: return { t, v: Number(raw()) }; case 6: return { t, v: raw(true) }; case 0x10: return { t, v: fb(4) }; case 0x11: return { t, v: fb(8) }; case 0x17: return { t, v: this.str(Number(raw())) }; case 0x18: return { t, v: this.type(Number(raw())) }; case 0x19: case 0x1b: return { t, v: this.field(Number(raw())) }; case 0x1a: return { t, v: this.method(Number(raw())) }; case 0x15: return { t, v: this.proto(Number(raw())) }; case 0x16: return { t, v: Number(raw()) }; case 0x1c: { const v = []; for (let k = this.uleb(p); k--;) v.push(this.value(p)); return { t, v }; } case 0x1d: return { t, v: this.annotation(p) }; case 0x1e: return { t, v: null }; case 0x1f: return { t, v: n - 1 }; } throw new Error('encoded_value ' + t);
  }
  annotation(p) { const type = this.type(this.uleb(p)), v = {}; for (let n = this.uleb(p); n--;) { const k = this.str(this.uleb(p)); v[k] = this.value(p); } return { type, v }; }
  annSet(o) { if (!o) return []; const r = []; for (let n = this.v.getUint32(o, true), i = 0; i < n; i++) { const p = { o: this.v.getUint32(o + 4 + i * 4, true) }, vis = this.b[p.o++]; r.push({ vis, ...this.annotation(p) }); } return r; }
  anns(def) { if (!def.ann) return { c: [], f: {}, m: {}, p: {} }; const v = this.v, u = x => v.getUint32(def.ann + x, true), r = { c: this.annSet(u(0)), f: {}, m: {}, p: {} }; let o = def.ann + 16; for (const [k, n] of [['f', u(4)], ['m', u(8)], ['p', u(12)]]) for (let i = 0; i < n; i++, o += 8) r[k][v.getUint32(o, true)] = v.getUint32(o + 4, true); return r; }
  code(o) {
    const v = this.v, r = { regs: v.getUint16(o, true), ins: v.getUint16(o + 2, true), n: v.getUint32(o + 12, true), o: o + 16, tries: [] }, nt = v.getUint16(o + 6, true); if (!nt) return r;
    let t = o + 16 + r.n * 2; if (r.n & 1) t += 2; const base = t + nt * 8; for (let i = 0; i < nt; i++) { const s = v.getUint32(t + i * 8, true), n = v.getUint16(t + i * 8 + 4, true), p = { o: base + v.getUint16(t + i * 8 + 6, true) }, hs = []; const k = this.sleb(p); for (let j = Math.abs(k); j--;) { const ty = this.type(this.uleb(p)); hs.push([ty, this.uleb(p)]); } if (k <= 0) hs.push([null, this.uleb(p)]); r.tries.push({ s, e: s + n, hs }); } return r;
  }
}
