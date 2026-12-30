// Mach-O loader for ARM64 images. They are position independent, so they are placed low in guest memory.
import { hasSym as has, U8, dv, resolve, local, wp, rp, w32, r32, cur, malloc, calloc } from './sys.js'; import { setStarts } from './cpu64.js';
export const alt = new Map(); // functions the app itself (not the libraries) gets instead of the usual ones
export const loaded = new Map(); // embedded dylibs by install name
export const load64 = (b, at) => map64(b, at).link();
// map64 copies the segments and publishes the exports; link() fills in the pointers once every library is mapped
export function map64(b, at) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u = o => v.getUint32(o, true), U = o => v.getBigUint64(o, true), str = o => { let e = o; while (b[e]) e++; return new TextDecoder().decode(b.subarray(o, e)); }, name16 = o => { let s = ''; for (let i = 0; i < 16 && b[o + i]; i++) s += String.fromCharCode(b[o + i]); return s; };
  const img = { segs: [], sects: {}, end: 0, entry: 0, inits: [], imports: 0, dylibs: [], wide: 1, isMain: true, base: at }; let lo = null, sym, di, reb, fix, starts, main, q = 32; const A = x => Number(x - lo) + at;
  for (let n = u(16); n--; q += u(q + 4)) switch (u(q) & 0x7fffffff) {
    case 0x19: { const s = { name: name16(q + 8), size: Number(U(q + 32)), off: Number(U(q + 40)), fs: Number(U(q + 48)) }; if (s.name === '__TEXT' || lo === null && s.name !== '__PAGEZERO') lo = U(q + 24); if (s.name === '__PAGEZERO') { s.size = 0; s.addr = 0; img.segs.push(s); break; }
      s.addr = A(U(q + 24)); img.segs.push(s); U8.set(b.subarray(s.off, s.off + s.fs), s.addr); img.end = Math.max(img.end, s.addr + s.size);
      for (let i = 0, p = q + 72; i < u(q + 64); i++, p += 80) img.sects[name16(p + 16) + ',' + name16(p)] = { addr: A(U(p + 32)), size: Number(U(p + 40)), type: u(p + 64) & 255 }; break; }
    case 2: sym = { off: u(q + 8), n: u(q + 12), str: u(q + 16) }; break; case 0x22: di = [2, 3, 4].map(i => [u(q + i * 8), u(q + i * 8 + 4)]); reb = [u(q + 8), u(q + 12)]; break;
    case 0x34: fix = u(q + 8); break; case 0x26: starts = [u(q + 8), u(q + 12)]; break; case 0x28: main = u(q + 8); break; case 12: case 0x18: case 0x1f: img.dylibs.push(str(q + u(q + 8))); break; case 13: img.id = str(q + u(q + 8)); break;
  }
  const own = new Map(); if (sym) for (let i = 0; i < sym.n; i++) { const o = sym.off + i * 16, t = b[o + 4]; if (!(t & 0xe0) && (t & 14) === 14 && t & 1) own.set(str(sym.str + u(o)), A(U(o + 8))); } for (const [k, x] of own) if (!local.has(k)) local.set(k, x);
  img.link = () => {
  const look = (n, weak) => { const x = !img.weak0 && alt.get(n); if (x) return x; const l = own.get(n) ?? local.get(n); if (l !== undefined) return l; img.imports++; if (weak === 2 && img.weak0 && !has(n.replace(/^_/, ''))) return 0; return resolve(n, weak); };
  let p; const ul = () => { let r = 0, s = 0, x, g = 0n; do { x = b[p++]; if (s < 49) r += (x & 127) * 2 ** s; g |= BigInt(x & 127) << BigInt(s); s += 7; } while (x & 128); return s <= 49 ? r : Number(BigInt.asIntN(64, g)); }, sl = () => { let r = 0n, s = 0n, x; do { x = b[p++]; r |= BigInt(x & 127) << s; s += 7n; } while (x & 128); return Number(BigInt.asIntN(64, x & 64 ? r | -1n << s : r)); };
  if (starts) { p = starts[0]; const e = p + starts[1], l = []; let a = at; while (p < e) { const d = ul(); if (!d) break; a += d; l.push(a); } setStarts(l); }
  if (fix !== undefined) { // chained fixups: every pointer slot says where the next one is
    const so = fix + u(fix + 4), io = fix + u(fix + 8), sy = fix + u(fix + 12), n = u(fix + 16), f = u(fix + 20), imp = [];
    for (let i = 0; i < n; i++) { const w = f === 3 ? Number(U(io + i * 16) >> 32n) : u(io + i * (f === 2 ? 8 : 4)) >>> 9, add = f === 1 ? 0 : f === 2 ? v.getInt32(io + i * 8 + 4, true) : Number(v.getBigInt64(io + i * 16 + 8, true)), weak = f === 3 ? u(io + i * 16) >>> 16 & 1 : u(io + i * (f === 2 ? 8 : 4)) >>> 8 & 1; const nm = str(sy + w); imp.push(look(nm, weak ? 2 : 1) + add); }
    for (let i = 0; i < u(so); i++) { const o = u(so + 4 + i * 4); if (!o) continue; const s = so + o, ps = v.getUint16(s + 4, true), fmt = v.getUint16(s + 6, true), base = img.segs[i].addr, pc = v.getUint16(s + 20, true); if (fmt !== 2 && fmt !== 6) throw new Error('Неизвестный формат таблицы адресов: ' + fmt);
      for (let k = 0; k < pc; k++) { let st = v.getUint16(s + 22 + k * 2, true); if (st === 0xffff) continue; let a = base + k * ps + st; for (;;) { const x = dv.getBigUint64(a, true), nx = Number(x >> 51n & 0xfffn); if (x >> 63n) wp(a, imp[Number(x & 0xffffffn)] + Number(x >> 24n & 0xffn)); else { const t = x & 0xfffffffffn; wp(a, fmt === 2 ? A(t) : at + Number(t)); const hi = Number(x >> 36n & 0xffn); if (hi) w32(a + 4, hi << 24 | r32(a + 4)); } if (!nx) break; a += nx * 4; } } } }
  if (reb) { p = reb[0]; const e = p + reb[1]; let seg = 0, so = 0; const one = () => { const a = img.segs[seg].addr + so, hi = dv.getUint8(a + 7); wp(a, A(dv.getBigUint64(a, true) & 0xffffffffffffffn)); if (hi) w32(a + 4, hi << 24 | r32(a + 4)); so += 8; }; // the top byte is Swift's: it marks strings that are never counted
    while (p < e) { const c = b[p++], im = c & 15; switch (c >> 4) { case 2: seg = im; so = ul(); break; case 3: so += ul(); break; case 4: so += im * 8; break; case 5: for (let i = 0; i < im; i++) one(); break; case 6: for (let i = ul(); i--;) one(); break; case 7: one(); so += ul(); break; case 8: { const n = ul(), k = ul(); for (let i = 0; i < n; i++) { one(); so += k; } } } } }
  if (di) for (const [ti, [off, size]] of di.entries()) { p = off; const e = off + size; let seg = 0, so = 0, name = '', add = 0; const bind = () => { wp(img.segs[seg].addr + so, look(name, 1) + add); so += 8; };
    while (p < e) { const c = b[p++], im = c & 15; switch (c >> 4) { case 2: ul(); break; case 4: name = str(p); p += name.length + 1; break; case 6: add = sl(); break; case 7: seg = im; so = ul(); break; case 8: so += ul(); break; case 9: bind(); break; case 10: bind(); so += ul(); break; case 11: bind(); so += im * 8; break; case 12: { const n = ul(), k = ul(); for (let i = 0; i < n; i++) { bind(); so += k; } } } } }
  for (const s of Object.values(img.sects)) { if (s.type === 9) for (let i = 0; i < s.size; i += 8) img.inits.push(rp(s.addr + i)); if (s.type === 0x16) for (let i = 0; i < s.size; i += 4) img.inits.push(at + r32(s.addr + i)); }
  const td = Object.entries(img.sects).filter(([k, s]) => s.type === 0x11 || s.type === 0x12).map(x => x[1]), tv = Object.values(img.sects).filter(s => s.type === 0x13);
  if (tv.length) { const a = Math.min(...td.map(s => s.addr)), z = Math.max(...td.map(s => s.addr + s.size)); tls.push({ a, n: z - a, data: td.filter(s => 1), img }); for (const s of tv) for (let i = 0; i < s.size; i += 24) wp(s.addr + i + 8, tls.length); }
  img.entry = main !== undefined ? at + main : 0; return img; }; return img;
}
const tls = [];
// thread_local variables: each thread gets its copy of the template on first use
export function tlvAddr(d) { const k = rp(d + 8), t = tls[k - 1]; if (!t) throw new Error('thread_local без шаблона'); const m = cur.tlv ||= new Map(); let p = m.get(k); if (!p) { p = calloc(t.n + 16); U8.copyWithin(p, t.a, t.a + t.n); m.set(k, p); } return p + rp(d + 16); }
