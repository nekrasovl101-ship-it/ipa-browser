// Memory, calling convention, host functions, threads and the virtual file system.
import { cpu, R, F, S, D, SI, U8, dv, run, HOST, RET, MEM_SIZE } from './cpu.js'; import { run64, XI, XB, VF, VD, PC, CTX, CTX_SIZE, hi64 } from './cpu64.js';
export { cpu, R, F, S, D, SI, U8, dv, HOST };
export const r32 = a => dv.getInt32(a, true), w32 = (a, v) => dv.setInt32(a, v, true), r8 = a => dv.getUint8(a), w8 = (a, v) => dv.setUint8(a, v),
  r16 = a => dv.getUint16(a, true), w16 = (a, v) => dv.setUint16(a, v, true), rf = a => dv.getFloat32(a, true), wf = (a, v) => dv.setFloat32(a, v, true),
  rd = a => dv.getFloat64(a, true), wd = (a, v) => dv.setFloat64(a, v, true), r64 = a => dv.getBigInt64(a, true), w64 = (a, v) => dv.setBigInt64(a, BigInt(v), true);
// ---------- 32 or 64 bit. Guest addresses always stay below 512 MB, so JS keeps pointers and NSInteger as plain int32 in both modes.
export const r64regs = { XI, XB, VF, VD }, CTX64 = CTX;
export let A64 = 0, PS = 4;                  // pointer size; CGFloat has the same size
export function set64() { A64 = 1; PS = 8; }
// Swift takes any word below 4 GB for "no object", so its programs get the high word 1 on every pointer. The code and heap then start
// at PLO, and a 32-bit value from there up to 512 MB is taken for a pointer when JS hands it over.
export const PLO = 0x6000000; let P1 = 0; export const setHigh = () => { P1 = 1; hi64(PLO); }, isHigh = () => P1;
export const hiw = v => P1 && v >= PLO && v < 0x20000000 ? 1 : v >> 31;
export const NF = 0x7fffffff;                // NSNotFound / NSIntegerMax; widened to 2^63-1 at the 64-bit border
export const wp = (a, v) => { if (A64) { v |= 0; w32(a, v === NF ? -1 : v); w32(a + 4, v === NF ? NF : hiw(v)); } else w32(a, v); };
export const rp = a => { const v = r32(a); return A64 && v === -1 && r32(a + 4) === NF ? NF : v; };
export const rc = a => A64 ? rd(a) : rf(a), wc = (a, v) => A64 ? wd(a, v) : wf(a, v);
export const reg = i => A64 ? XI[2 * i] : R[i], setReg = (i, v) => { if (A64) { XI[2 * i] = v; XI[2 * i + 1] = hiw(v | 0); } else R[i] = v; };
export const regs = (...a) => a.forEach((v, i) => setReg(i, v)), spReg = () => A64 ? XI[62] : R[13];
export const jmp = fn => { if (A64) XI[PC] = fn; else { R[15] = fn & -2; cpu.T = fn & 1; } };
export const ret0 = () => { if (A64) { XI[0] = XI[1] = XI[2] = XI[3] = 0; VD.fill(0, 0, 8); } else R[0] = R[1] = 0; };
const td = new TextDecoder(), te = new TextEncoder();
export const strlen = a => { let e = a; while (U8[e]) e++; return e - a; };
export const cstr = a => a ? td.decode(U8.subarray(a, a + strlen(a))) : '';
export const enc = s => te.encode(s), dec = b => td.decode(b);
export const logs = [];
export const out = { log(...a) { console.log(...a); }, warn(...a) { console.warn(...a); } };

// ---------- heap
let brk = 0; const HEAP_END = 0x1a000000, freeLists = new Map(), sizes = new Map();
export const heapStart = a => { brk = (a + 0xffff) & ~0xffff; };
const cls = n => { n = (n + 15) & ~15 || 16; if (n <= 1024) return n; const p = 2 ** (32 - Math.clz32(n - 1)), q = p / 8; return Math.ceil(n / q) * q; };
// Small blocks come from size classes cut out of 256 KB slabs. Large ones are whole pages, and freed neighbours merge.
const BIG = 32768, SLAB = 0x40000, spans = new Map(), ends = new Map(); let slab = 0, slabEnd = 0; // free page runs: start -> size, end -> start
const setSpan = (a, n) => { spans.set(a, n); ends.set(a + n, a); }, dropSpan = (a, n) => { spans.delete(a); ends.delete(a + n); };
function pages(n) {
  let best = 0, bn = Infinity; for (const [a, k] of spans) if (k >= n && k < bn) { best = a; bn = k; if (k === n) break; }
  if (best) { dropSpan(best, bn); if (bn > n) setSpan(best + n, bn - n); return best; }
  const a = brk; if (brk + n > HEAP_END) throw new Error('Закончилась память приложения (запрошено ' + n + ' байт)'); brk += n; return a;
}
export function malloc(n) {
  n = n >>> 0; let a;
  if (n > BIG) { n = Math.ceil(n / 4096) * 4096; a = pages(n); }
  else { n = cls(n); const l = freeLists.get(n); if (l && l.length) a = l.pop(); else { if (slab + n > slabEnd) { slab = pages(SLAB); slabEnd = slab + SLAB; } a = slab; slab += n; } }
  sizes.set(a, n); return a;
}
export const msize = a => sizes.get(a) || 0;
export const watched = new Set();   // addresses somebody must hear about when they are freed
export function free(a) {
  if (watched.size && watched.delete(a)) hooks.freed?.(a);
  let n = sizes.get(a); if (!n) return; sizes.delete(a);
  if (n <= BIG) { let l = freeLists.get(n); if (!l) freeLists.set(n, l = []); l.push(a); return; }
  const r = spans.get(a + n); if (r) { dropSpan(a + n, r); n += r; } const p = ends.get(a); if (p !== undefined) { const k = spans.get(p); dropSpan(p, k); a = p; n += k; }
  if (a + n === brk) brk = a; else setSpan(a, n);
}
export const calloc = n => { const a = malloc(n); U8.fill(0, a, a + msize(a)); return a; };
export function realloc(a, n) { if (!a) return malloc(n); const o = msize(a); if (n <= o) return a; const b = malloc(n); U8.copyWithin(b, a, a + o); free(a); return b; }
export const putstr = s => { const b = enc(s), a = malloc(b.length + 1); U8.set(b, a); U8[a + b.length] = 0; return a; };
const interned = new Map();
export const istr = s => { let a = interned.get(s); if (!a) interned.set(s, a = putstr(s)); return a; };

// ---------- types. i word, b BOOL/char, l int64, L uint64, f float, d double, P 2 floats, R 4 floats, A 6 floats, T 16 floats, N 2 words, o object, v void
export const WORDS = { n: 1, i: 1, u: 1, b: 1, o: 1, s: 1, l: 2, L: 2, f: 1, d: 2, P: 2, R: 4, A: 6, T: 16, N: 2, v: 0, '.': 0 };
export const hooks = { obj: x => x, ptr: x => x | 0, swap() {}, drain() {} };        // set by objc.js
const cv = new DataView(new ArrayBuffer(8));
const fbits = v => (cv.setFloat32(0, v), cv.getInt32(0)), bitsf = v => (cv.setInt32(0, v), cv.getFloat32(0));
// 64-bit: integers in x0-x7, floating point in v0-v7, large structs by reference, variadic arguments always on the stack
const HFA = { P: 2, R: 4 }, REF = { A: 6, T: 16 }, lim = (h, l) => h === NF && l === -1 ? NF : l;
class Args64 {
  constructor(g = 0, sp = XI[62], va = 0) { this.g = va ? 8 : g; this.v = va ? 8 : 0; this.sp = sp; }
  slot() { const a = this.sp; this.sp += 8; return a; }
  w() { if (this.g < 8) { const i = this.g++ * 2; return lim(XI[i + 1], XI[i]); } const a = this.slot(); return lim(r32(a + 4), r32(a)); }
  get(t) {
    switch (t) {
      case 'i': case 'n': return this.w(); case 'u': return this.w() >>> 0; case 'o': return hooks.obj(this.w()); case 'b': return this.w() << 24 >> 24; case 's': return cstr(this.w());
      case 'f': return this.v < 8 ? VF[this.v++ * 4] : rf(this.slot()); case 'd': return this.v < 8 ? VD[this.v++ * 2] : rd(this.slot());
      case 'l': return this.g < 8 ? XB[this.g++] : r64(this.slot()); case 'L': return BigInt.asUintN(64, this.get('l'));
      case 'N': if (this.g > 6) this.g = 8; return [this.w() >>> 0, this.w() >>> 0];
      case 'P': case 'R': { const n = HFA[t], o = []; if (this.v + n > 8) this.v = 8; for (let i = 0; i < n; i++) o.push(this.get('d')); return o; }
      case 'A': case 'T': return readT(t, this.w());
      case '.': return new VaList(this.sp);
    }
  }
}
export const argsAt = (i, sp) => A64 ? new Args64(i, sp) : new Args(i, sp);
export class Args { // reads arguments from r0-r3 then the stack
  constructor(i, sp = R[13]) { this.i = i; this.sp = sp; }
  w() { const i = this.i++; return i < 4 ? R[i] : r32(this.sp + (i - 4) * 4); }
  get(t) {
    switch (t) {
      case 'i': case 'n': return this.w(); case 'u': return this.w() >>> 0; case 'o': return hooks.obj(this.w()); case 'b': return this.w() << 24 >> 24; case 's': return cstr(this.w());
      case 'f': return bitsf(this.w());
      case 'd': { const l = this.w(), h = this.w(); cv.setInt32(4, l); cv.setInt32(0, h); return cv.getFloat64(0); }
      case 'l': case 'L': { const l = this.w(), h = this.w(); cv.setInt32(4, l); cv.setInt32(0, h); return t === 'l' ? cv.getBigInt64(0) : cv.getBigUint64(0); }
      case 'N': return [this.w() >>> 0, this.w() >>> 0];
      case '.': return new Args(this.i, this.sp);
    }
    const n = WORDS[t], a = []; for (let k = 0; k < n; k++) a.push(bitsf(this.w())); return a;
  }
}
class VaList32 extends Args { constructor(p) { super(4, p); } }
export function VaList(p) { return A64 ? new Args64(0, p, 1) : new VaList32(p); }
export function words(t, v, o = []) {
  switch (t) {
    case 'i': case 'u': case 'n': o.push(typeof v === 'object' && v ? hooks.ptr(v) : v | 0); break; case 'o': o.push(hooks.ptr(v)); break; case 'b': o.push(+v | 0); break; case 'f': o.push(fbits(v)); break;
    case 's': o.push(istr(v)); break;
    case 'd': cv.setFloat64(0, v); o.push(cv.getInt32(4), cv.getInt32(0)); break;
    case 'l': case 'L': cv.setBigInt64(0, BigInt(v)); o.push(cv.getInt32(4), cv.getInt32(0)); break;
    case 'N': o.push(v[0] | 0, v[1] | 0); break; case 'v': break;
    default: for (const x of v) o.push(fbits(x));
  }
  return o;
}
export const isStret = t => (A64 ? 'AT' : 'PRATN').includes(t);
const SZ = t => t === 'b' ? 1 : t === 'i' || t === 'u' || t === 'f' ? 4 : 8;
function read64(t, a) {
  const n = HFA[t] || REF[t]; if (n) { const o = []; for (let i = 0; i < n; i++) o.push(rd(a + i * 8)); return o; }
  switch (t) { case 'N': return [rp(a) >>> 0, rp(a + 8) >>> 0]; case 'b': return U8[a] << 24 >> 24; case 'i': return r32(a); case 'u': return r32(a) >>> 0; case 'f': return rf(a); case 'd': return rd(a); case 'l': return r64(a); case 'L': return BigInt.asUintN(64, r64(a)); case 'o': return hooks.obj(rp(a)); } return rp(a);
}
function write64(t, a, v) {
  if (HFA[t] || REF[t]) { v.forEach((x, i) => wd(a + i * 8, x)); return; }
  switch (t) { case 'N': wp(a, v[0]); wp(a + 8, v[1]); break; case 'b': w8(a, +v); break; case 'i': case 'u': w32(a, v); break; case 'f': wf(a, v); break; case 'd': wd(a, v); break; case 'l': case 'L': w64(a, v); break; case 'v': break; default: wp(a, typeof v === 'object' && v || t === 'o' ? hooks.ptr(v) : v); }
}
export const sizeT = t => A64 ? HFA[t] * 8 || REF[t] * 8 || (t === 'N' ? 16 : SZ(t)) : t === 'b' ? 1 : WORDS[t] * 4;
export function readT(t, a) { if (A64) return read64(t, a); if (t === 'N') return [r32(a), r32(a + 4)]; const r = []; for (let i = 0; i < WORDS[t]; i++) r.push(rf(a + i * 4)); return r; }
export function writeT(t, a, v) { if (A64) return write64(t, a, v); const w = words(t, v); for (let i = 0; i < w.length; i++) w32(a + i * 4, w[i]); }
export function setRet(t, v, wide = 0) { // wide: an NSInteger result, where int32 max stands for NSNotFound
  if (t === 'v') return;
  if (A64) {
    if (v === undefined || v === null) v = t === 'l' || t === 'L' ? 0n : HFA[t] || t === 'N' ? [0, 0, 0, 0] : 0;
    if (t === 'f') VF[0] = v; else if (t === 'd') VD[0] = v; else if (HFA[t]) for (let i = 0; i < HFA[t]; i++) VD[i * 2] = v[i]; else if (t === 'N') { ret(0, v[0], 1); ret(1, v[1], 1); }
    else if (t === 'l' || t === 'L') XB[0] = BigInt(v); else if (t === 's') ret(0, istr(v)); else if (t === 'b') ret(0, +v | 0); else if (t === 'u') { XI[0] = v; XI[1] = hiw(v | 0) > 0 ? 1 : 0; } else ret(0, t === 'o' || typeof v === 'object' ? hooks.ptr(v) : v | 0, wide || t === 'n'); return;
  }
  if (v === undefined || v === null) v = t === 'l' || t === 'L' ? 0n : 0;
  const w = words(t, v); R[0] = w[0]; if (w.length > 1) R[1] = w[1]; else if (t === 'o') R[1] = 0;
}

const ret = (i, v, wide) => { if (wide && (v | 0) === NF) { XI[2 * i] = -1; XI[2 * i + 1] = NF; } else { XI[2 * i] = v; XI[2 * i + 1] = hiw(v | 0); } };

// ---------- host functions
// CGFloat is double in 64-bit code. Host signatures say f for it, except where the API really takes a float.
const FLOATS = /^(floatValue|floatForKey:|setFloat:forKey:|numberWithFloat:|initWithFloat:|value|setValue:|setValue:animated:|minimumValue|maximumValue|setMinimumValue:|setMaximumValue:|progress|setProgress:|setProgress:animated:|setPriority:|priority|volume|setVolume:|pan|setPan:|rate|setRate:|averagePowerForChannel:|peakPowerForChannel:|opacity|setOpacity:|shadowOpacity|setShadowOpacity:|speed|setSpeed:|repeatCount|setRepeatCount:|setAnimationRepeatCount:|functionWithControlPoints::::|initWithControlPoints::::|encodeFloat:forKey:|decodeFloatForKey:|batteryLevel|contentHuggingPriorityForAxis:|setContentHuggingPriority:forAxis:|contentCompressionResistancePriorityForAxis:|setContentCompressionResistancePriority:forAxis:|systemLayoutSizeFittingSize:withHorizontalFittingPriority:verticalFittingPriority:|setHyphenationFactor:)$/;
export const cgSig = (n, s) => !A64 || !s.includes('f') || FLOATS.test(n) ? s : s.replaceAll('f', 'd');
export function parseSig(key, fn, def = 'i') { const i = key.lastIndexOf('|'); if (i > 0) return [key.slice(0, i), key[i + 1], key.slice(i + 2)]; return [key, def, def.repeat(fn.length)]; }
export function hostFn(name, f) { cpu.host.push(f); cpu.hostNames.push(name); return HOST + (cpu.host.length - 1) * 4; }
hostFn('ret', () => {}); hostFn('svc', () => { throw new Error('Системный вызов напрямую (svc)'); });
export function makeHost(name, ret, args, fn, first = 0) {
  if (A64) { const m = args.length, wide = name[0] === '-'; if (/^(CG|UI|CA|CT|NS)/.test(name)) { ret = cgSig('', ret); args = cgSig('', args); }
    return hostFn(name, () => { const dst = XI[16], a = new Args64(first), v = []; for (let k = 0; k < m; k++) v.push(a.get(args[k])); const x = fn(...v); if (REF[ret]) write64(ret, dst, x || [1, 0, 0, 1, 0, 0]); else if (!cpu.raw) setRet(ret, x, wide); cpu.raw = 0; }); }
  const n = args.length, st = isStret(ret);
  return hostFn(name, () => {
    let i = first, sp = R[13], dst = 0; if (st) { dst = R[0]; i++; }
    const a = new Args(i, sp), v = []; for (let k = 0; k < n; k++) v.push(a.get(args[k]));
    const x = fn(...v);
    if (st) writeT(ret, dst, x || [0, 0, 0, 0, 0, 0]); else if (!cpu.raw) setRet(ret, x); cpu.raw = 0;
  });
}
const funcs = new Map(), addrs = new Map(), data = new Map();
export function defs(o, def = 'i') { for (const k in o) { const [n, r, a] = parseSig(k, o[k], def); funcs.set(n, [r, a, o[k]]); } }
export function defData(name, addr) { data.set(name, addr); }
export const missing = new Set();
export const local = new Map();     // symbols defined by the app itself
export const hasSym = n => local.has('_' + n) || funcs.has(n) || data.has(n) || n.startsWith('OBJC_CLASS_$_');
export const resolvers = [];
export function resolve(sym, data_) {      // sym with its leading underscore
  let a = addrs.get(sym); if (a !== undefined) return a;
  const n = sym.replace(/^_/, '').replace(/\$(UNIX2003|NOCANCEL|DARWIN_EXTSN|2X)+/g, '');
  const f = funcs.get(n);
  if (f) a = makeHost(n, f[0], f[1], f[2]);
  else if (data.has(n)) { a = data.get(n); if (typeof a === 'function') a = a(); }
  else { for (const r of resolvers) if ((a = r(n))) break; }
  if (!a && data_ && hooks.constant) a = hooks.constant(n);
  if (!a) { let told = 0; a = hostFn('?' + n, () => { if (!told) { told = 1; missing.add(n); out.warn('Не реализовано: ' + n); } ret0(); }); }
  addrs.set(sym, a); return a;
}

// ---------- calling guest code
export let cur = null; export const threads = [];
const ctx = U8.subarray(CTX, CTX + CTX_SIZE);
function raw64(fn, put, take, stack = 0) {
  const save = ctx.slice(), sWait = cpu.wait, floor = XI[62], t = XI[68]; XI[62] = (floor - 256 - stack) & -16; XI[60] = RET; XI[61] = 0; XI[58] = XI[59] = 0; put(XI[62]); XI[PC] = fn; 
  try {
    for (;;) { try { while (!run64(5e7)) if (cpu.wait) { const c = cpu.wait; cpu.wait = null; block(c); } break; } catch (e) { if (e && e.ill && cpu.sigill) { XI[0] = 4; XI[1] = XI[2] = XI[3] = XI[4] = XI[5] = 0; XI[62] = XI[62] - 4096 & -16; XI[60] = RET; XI[PC] = cpu.sigill; continue; } if (typeof e !== 'object' || !('obj' in e) || !hooks.unwind(e, floor)) { if (cpu.snapE !== e) { cpu.snap = Array.from({ length: 32 }, (_, i) => XI[2 * i]); cpu.snapE = e; } throw e; } } }
    return take();
  } finally { ctx.set(save); cpu.wait = sWait; cpu.raw = 0; XI[68] = t; }
}
function call64(fn, types, args, rt) {
  const tmp = []; let dst = 0; if (REF[rt]) tmp.push(dst = malloc(128));
  try {
    return raw64(fn, sp => {
      let g = 0, v = 0; const int = (l, h) => { if (g < 8) { XI[2 * g] = l; XI[2 * g++ + 1] = h; } else { w32(sp, l); w32(sp + 4, h); sp += 8; } }, num = x => { if (typeof x === 'bigint') { x = BigInt.asIntN(64, x); return int(Number(BigInt.asIntN(32, x)), Number(x >> 32n)); } x = x | 0; x === NF ? int(-1, NF) : int(x, hiw(x)); }, fl = (x, d) => { if (v < 8) { if (d) VD[2 * v++] = x; else VF[4 * v++] = x; } else { d ? wd(sp, x) : wf(sp, x); sp += 8; } };
      args.forEach((x, i) => { const t = types[i] || 'n'; switch (t) {
        case 'f': fl(x, 0); break; case 'd': fl(+x, 1); break; case 'P': case 'R': if (v + HFA[t] > 8) v = 8; for (let k = 0; k < HFA[t]; k++) fl(x[k], 1); break; case 'N': if (g > 6) g = 8; num(x[0]); num(x[1]); break;
        case 'A': case 'T': { const p = malloc(128); tmp.push(p); write64(t, p, x); num(p); break; } case 'l': case 'L': { const b = BigInt.asIntN(64, BigInt(x)); int(Number(BigInt.asIntN(32, b)), Number(b >> 32n)); break; } case 'b': int(+x | 0, 0); break; case 'i': int(x = typeof x === 'object' && x ? hooks.ptr(x) : x | 0, x >> 31); break; case 's': num(istr(x)); break;
        default: num(typeof x === 'object' || t === 'o' ? hooks.ptr(x) : x); } }); if (dst) setReg(8, dst);
    }, () => { if (dst) return read64(rt, dst); if (HFA[rt]) { const o = []; for (let i = 0; i < HFA[rt]; i++) o.push(VD[2 * i]); return o; }
      switch (rt) { case 'f': return VF[0]; case 'd': return VD[0]; case 'l': return XB[0]; case 'L': return BigInt.asUintN(64, XB[0]); case 'N': return [lim(XI[1], XI[0]) >>> 0, lim(XI[3], XI[2]) >>> 0]; case 'o': return hooks.obj(XI[0]); case 'b': return XI[0] << 24 >> 24; case 'u': return XI[0] >>> 0; case 'v': return undefined; } return lim(XI[1], XI[0]); }, 256);
  } finally { tmp.forEach(free); }
}
export function callRaw(fn, w) {
  if (!fn) throw new Error('Вызов нулевого указателя');
  if (A64) return raw64(fn, () => { for (let i = 0; i < w.length; i++) setReg(i, w[i]); }, () => [XI[0], XI[1]]);
  const save = R.slice(), sT = cpu.T, sv = SI.slice(16, 32), sF = F.slice(), sWait = cpu.wait;
  let sp = (R[13] - 64 - Math.max(0, w.length - 4) * 4) & ~7;
  for (let i = 0; i < w.length; i++) if (i < 4) R[i] = w[i]; else w32(sp + (i - 4) * 4, w[i]);
  R[13] = sp; R[14] = RET; R[15] = fn & -2; cpu.T = fn & 1;
  let lo, hi; const floor = save[13];
  try {
    for (;;) { try { while (!run(5e7)) if (cpu.wait) { const c = cpu.wait; cpu.wait = null; block(c); } break; } catch (e) { if (!('obj' in e) || !hooks.unwind(e, floor)) { if (cpu.snapE !== e) { cpu.snap = R.slice(); cpu.snapE = e; } throw e; } } }
    lo = R[0]; hi = R[1];
  } finally { R.set(save); SI.set(sv, 16); F.set(sF); cpu.T = sT; cpu.wait = sWait; cpu.raw = 0; }
  return [lo, hi];
}
export function callGuest(fn, types, args, ret = 'i') {
  if (A64) { if (!fn) throw new Error('Вызов нулевого указателя'); return call64(fn, types, args, ret); }
  const w = []; let tmp = 0;
  if (isStret(ret)) { tmp = malloc(64); w.push(tmp); }
  for (let i = 0; i < args.length; i++) words(types[i] || 'i', args[i], w);
  const [lo, hi] = callRaw(fn, w);
  if (tmp) { const v = readT(ret, tmp); free(tmp); return v; }
  return decodeRet(ret, lo, hi);
}
export function decodeRet(ret, lo, hi) {
  switch (ret) { case 'f': return bitsf(lo); case 'd': cv.setInt32(4, lo); cv.setInt32(0, hi); return cv.getFloat64(0); case 'l': cv.setInt32(4, lo); cv.setInt32(0, hi); return cv.getBigInt64(0);
    case 'o': return hooks.obj(lo); case 'b': return lo << 24 >> 24; case 'v': return undefined; } return lo;
}

// ---------- threads (cooperative)
let stackTop = 0x1e000000, tid = 1; const freeStacks = [];
export function initMain() { R[13] = 0x1eff0000; XI[62] = 0x1eff0000; XI[63] = P1; cpu.tls = cpu.tlsAt = calloc(1024); cur = { id: 1, main: 1, active: 1, tls: new Map(), self: calloc(64) }; threads.push(cur); }
export function spawn(fn, arg, done) {
  let st = freeStacks.pop(); if (!st) { st = stackTop; stackTop -= 0x80000; if (stackTop < HEAP_END) throw new Error('Слишком много потоков'); }
  const t = { id: ++tid, R: new Int32Array(16), F: new Int32Array(4), V: new Int32Array(64), T: fn & 1, st, low: st - 0x7f000, tls: new Map(), self: calloc(64), done };
  if (A64) { t.ctx = new Uint8Array(CTX_SIZE); const x = new Int32Array(t.ctx.buffer); x[0] = arg; x[1] = hiw(arg); x[63] = P1; x[62] = st - 64; x[60] = RET; x[PC] = fn; }
  t.R[0] = arg; t.R[13] = st - 64; t.R[14] = RET; t.R[15] = fn & -2; threads.push(t); return t;
}
export function killThread(t) { t.dead = 1; }
function slice64(t, n) {
  const save = ctx.slice(), sw = cpu.wait, prev = cur; ctx.set(t.ctx); cur = t; t.active = 1; t.wait = null; hooks.swap(prev, t); let fin = false;
  try { for (;;) { try { fin = run64(n); break; } catch (e) { if (typeof e !== 'object' || !('obj' in e) || !hooks.unwind(e, 0)) { if (cpu.snapE !== e) { cpu.snap = Array.from({ length: 32 }, (_, i) => XI[2 * i]); cpu.snapE = e; } throw e; } } } } finally {
    t.ctx.set(ctx); t.wait = cpu.wait; t.active = 0; const r = XI[0]; ctx.set(save); if (fin || t.dead) { hooks.drain(); t.ret = r; } cur = prev; hooks.swap(t, prev); cpu.wait = sw; }
  if (fin || t.dead) { t.dead = 1; threads.splice(threads.indexOf(t), 1); freeStacks.push(t.st); t.done && t.done(t.ret); }
}
function slice(t, n) {
  if (A64) return slice64(t, n);
  const sR = R.slice(), sF = F.slice(), sV = SI.slice(), sT = cpu.T, sw = cpu.wait, prev = cur, stt = cpu.t;
  R.set(t.R); F.set(t.F); SI.set(t.V); cpu.T = t.T; cur = t; t.active = 1; t.wait = null; hooks.swap(prev, t);
  let fin = false;
  try { for (;;) { try { fin = run(n); break; } catch (e) { if (!('obj' in e) || !hooks.unwind(e, 0)) throw e; } } } finally {
    t.R.set(R); t.F.set(F); t.V.set(SI); t.T = cpu.T; t.wait = cpu.wait; t.active = 0;
    R.set(sR); F.set(sF); SI.set(sV); cpu.T = sT; if (fin || t.dead) hooks.drain(); cur = prev; hooks.swap(t, prev); cpu.wait = sw; cpu.t = stt;
  }
  if (fin || t.dead) { t.dead = 1; t.ret = t.R[0]; threads.splice(threads.indexOf(t), 1); freeStacks.push(t.st); t.done && t.done(t.ret); }
}
export function schedule(ms = 6) { // run other threads for a little; true if any progressed
  let any = false; const end = performance.now() + ms;
  do { let ran = false; for (const t of threads.slice()) { if (t.active || t.dead) continue; if (t.wait && !t.wait()) continue; ran = any = true; slice(t, 2e5); if (performance.now() > end) break; } if (!ran) break; } while (performance.now() < end);
  return any;
}
export function block(cond, limit = 15000) {
  let t = performance.now();
  while (!cond()) { if (schedule()) t = performance.now(); else if (performance.now() - t > limit) throw new Error('Взаимная блокировка потоков'); }
}
export const wait = c => { if (!c()) cpu.wait = c; };       // current host call returns once c() holds
export const sleep = ms => { const e = performance.now() + ms; if (cur.main) block(() => performance.now() >= e, ms + 15000); else wait(() => performance.now() >= e); };

// ---------- files
export const HOME = '/var/mobile/Applications/APP';
export const fs = {
  files: new Map(), dirs: new Set(['/', '/tmp', '/var']), onwrite: null,
  norm(p) { if (p[0] !== '/') p = this.cwd + '/' + p; const o = []; for (const s of p.split('/')) if (s === '..') o.pop(); else if (s && s !== '.') o.push(s); return '/' + o.join('/'); }, cwd: '/',
  mkdir(p) { p = this.norm(p); while (p !== '/') { this.dirs.add(p); p = p.slice(0, p.lastIndexOf('/')) || '/'; } },
  add(p, b) { p = this.norm(p); this.files.set(p, b); this.mkdir(p.slice(0, p.lastIndexOf('/')) || '/'); },
  write(p, b) { this.add(p, b); this.onwrite && this.onwrite(this.norm(p), b); },
  real(p) { p = this.norm(p); if (this.files.has(p) || this.dirs.has(p)) return p; const l = p.toLowerCase(); if (!this.ci || this.cin !== this.files.size) { this.ci = new Map(); for (const k of this.files.keys()) this.ci.set(k.toLowerCase(), k); this.cin = this.files.size; } return this.ci.get(l) || p; },
  read(p) { return this.files.get(this.real(p)) || null; },
  isDir(p) { return this.dirs.has(this.norm(p)); }, exists(p) { return this.files.has(this.real(p)) || this.isDir(p); },
  rm(p) { p = this.norm(p); for (const k of [...this.files.keys()]) if (k === p || k.startsWith(p + '/')) { this.files.delete(k); this.onwrite && this.onwrite(k, null); } for (const k of [...this.dirs]) if (k === p || k.startsWith(p + '/')) this.dirs.delete(k); },
  list(p) { p = this.norm(p); if (p !== '/') p += '/'; const s = new Set(); for (const c of [this.files.keys(), this.dirs]) for (const k of c) if (k.startsWith(p) && k.length > p.length) s.add(k.slice(p.length).split('/')[0]); return [...s].sort(); },
};
