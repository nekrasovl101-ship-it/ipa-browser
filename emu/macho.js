// Mach-O loader for 32-bit ARM executables.
import { U8, dv, resolve, local, r32, w32, cstr } from './sys.js';
import { load64 } from './macho64.js';
export { pickSlice, extent } from './slice.js';
export function load(b, slide = 0) { // slide != 0: a dylib placed wherever there was room
  if (b[0] === 0xcf) return load64(b, slide || 0x4000);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u = o => v.getUint32(o, true);
  const str = (o, n = 1e4) => { let e = o; while (b[e] && e < o + n) e++; return String.fromCharCode(...b.subarray(o, e)); };
  const img = { segs: [], sects: {}, end: 0, entry: 0, inits: [], imports: 0, dylibs: [] };
  let sym, dys, di, reb, q = 28, thread, main, base = 0;
  for (let n = u(16); n--; q += u(q + 4)) switch (u(q) & 0x7fffffff) {
    case 1: { const s = { name: str(q + 8, 16), addr: u(q + 24) + slide, size: u(q + 28), off: u(q + 32), fs: u(q + 36) }; img.segs.push(s);
      if (s.name === '__PAGEZERO' || !s.size) break; if (s.name === '__TEXT') base = s.addr;
      U8.set(b.subarray(s.off, s.off + s.fs), s.addr); img.end = Math.max(img.end, s.addr + s.size);
      for (let i = 0, p = q + 56; i < u(q + 48); i++, p += 68) img.sects[str(p + 16, 16) + ',' + str(p, 16)] = { addr: u(p + 32) + slide, size: u(p + 36), type: u(p + 56) & 255, r1: u(p + 60) }; break; }
    case 2: sym = { off: u(q + 8), n: u(q + 12), str: u(q + 16) }; break;
    case 11: dys = { ioff: u(q + 56), n: u(q + 60), eoff: u(q + 64), en: u(q + 68), loff: u(q + 72), ln: u(q + 76) }; break;
    case 0x22: di = [2, 3, 4].map(i => [u(q + i * 8), u(q + i * 8 + 4)]); reb = [u(q + 8), u(q + 12)]; break;
    case 5: thread = u(q + 16 + 15 * 4); break; case 0x28: main = u(q + 8); break; case 12: case 0x18: img.dylibs.push(str(q + u(q + 8))); break;
  }
  const symAt = i => { const o = sym.off + i * 12; return { name: str(sym.str + u(o), 4096), type: b[o + 4], desc: v.getUint16(o + 6, true), val: u(o + 8) }; };
  const own = slide ? new Map() : local; if (sym) for (let i = 0; i < sym.n; i++) { const s = symAt(i); if (!(s.type & 0xe0) && (s.type & 14) === 14 && s.type & 1) own.set(s.name, s.val + slide | (s.desc & 8 ? 1 : 0)); }
  if (slide) for (const [k, x] of own) if (!local.has(k)) local.set(k, x);
  const look = (n, weak) => { const l = own.get(n) ?? local.get(n); return l !== undefined ? l : (img.imports++, resolve(n, weak)); };
  if (slide && reb) {
    let p = reb[0], seg = 0, so = 0; const e = p + reb[1], ul = () => { let r = 0, s = 0, x; do { x = b[p++]; if (s < 32) r |= (x & 127) << s; s += 7; } while (x & 128); return r | 0; }, fix = (n, skip) => { while (n--) { const a = img.segs[seg].addr + so | 0; w32(a, r32(a) + slide); so = so + 4 + skip | 0; } };
    while (p < e) { const c = b[p++], im = c & 15; switch (c >> 4) { case 2: seg = im; so = ul(); break; case 3: so = so + ul() | 0; break; case 4: so += im * 4; break; case 5: fix(im, 0); break; case 6: fix(ul(), 0); break; case 7: fix(1, ul()); break; case 8: { const n = ul(), k = ul(); fix(n, k); } } }
  } else if (slide && dys) {
    const s0 = img.segs[0].addr; for (let i = 0; i < dys.ln; i++) { const a = u(dys.loff + i * 8); if (a & 0x80000000) { if (!(a >>> 24 & 15)) { const q = s0 + (a & 0xffffff); w32(q, r32(q) + slide); } } else if (!(u(dys.loff + i * 8 + 4) >>> 28)) w32(s0 + a, r32(s0 + a) + slide); }
  }
  if (di) for (const [ti, [off, size]] of di.entries()) {
    let p = off, seg = 0, so = 0, name = '', add = 0; const e = off + size;
    const ul = () => { let r = 0, s = 0, x; do { x = b[p++]; if (s < 32) r |= (x & 127) << s; s += 7; } while (x & 128); return r | 0; };
    const sl = () => { let r = 0, s = 0, x; do { x = b[p++]; r |= (x & 127) << s; s += 7; } while (x & 128); if (s < 32 && x & 64) r |= -1 << s; return r; };
    const bind = () => { w32(img.segs[seg].addr + so | 0, look(name, ti < 2) + add); so = so + 4 | 0; };
    while (p < e) { const c = b[p++], im = c & 15; switch (c >> 4) {
      case 2: ul(); break; case 4: name = str(p); p += name.length + 1; break; case 6: add = sl(); break; case 7: seg = im; so = ul(); break; case 8: so = so + ul() | 0; break;
      case 9: bind(); break; case 10: bind(); so = so + ul() | 0; break; case 11: bind(); so = so + im * 4 | 0; break; case 12: { const n = ul(), k = ul(); for (let i = 0; i < n; i++) { bind(); so = so + k | 0; } } } }
  } else if (dys) {
    for (const s of Object.values(img.sects)) if (s.type === 6 || s.type === 7) for (let i = 0; i < s.size / 4; i++) { const x = u(dys.ioff + (s.r1 + i) * 4); if (!(x & 0xc0000000)) w32(s.addr + i * 4, look(symAt(x).name)); else if (slide && !dys.ln && !(x & 0x40000000)) w32(s.addr + i * 4, r32(s.addr + i * 4) + slide); }
    const rb = (img.segs.find(s => s.name === '__DATA') || img.segs[0]).addr;
    for (let i = 0; i < dys.en; i++) { const a = u(dys.eoff + i * 8), x = u(dys.eoff + i * 8 + 4); if (a & 0x80000000) continue;
      let t = a; if (!Object.values(img.segs).some(s => s.name !== '__PAGEZERO' && a >= s.addr && a < s.addr + s.size)) t = rb + a; w32(t, r32(t) + look(symAt(x & 0xffffff).name)); }
  }
  for (const s of Object.values(img.sects)) if (s.type === 9) for (let i = 0; i < s.size; i += 4) img.inits.push(r32(s.addr + i));
  img.entry = main !== undefined ? base + main : thread || 0; img.isMain = main !== undefined; img.base = base; return img;
}
