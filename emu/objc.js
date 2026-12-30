import { CxxError, catchPtr } from './cxx.js';
// Objective-C 2 runtime (32-bit ABI) with host (JS) and guest (ARM) classes side by side.
import * as Sy from './sys.js';
const { rp, wp, reg, regs, setReg, jmp, ret0, spReg, r32, w32, r16, U8, R, cpu, cstr, calloc, malloc, free, msize, istr, defs, defData, makeHost, hostFn, parseSig, callGuest, callRaw, Args, words, isStret, readT, writeT, resolvers, local, hooks, out } = Sy;

export const objs = new Map();               // address -> JS record
export const classes = new Map(), byAddr = new Map();
const sels = new Map(), selNames = new Map();
export const sel = n => { let a = sels.get(n); if (!a) { a = istr(n); sels.set(n, a); selNames.set(a, n); } return a; };
export const selName = a => selNames.get(a) || (a ? cstr(a) : '');
const canon = a => selNames.has(a) ? a : sel(cstr(a));

export class Obj { constructor(p, c) { this.p = p; this.c = c; this.rc = 1; } }
export class Cls {
  constructor(name, sup, addr, meta) { this.name = name; this.sup = sup; this.p = addr; this.meta = meta; this.m = new Map(); this.cache = new Map(); this.size = Sy.PS; this.init = 0; this.protos = []; this.props = new Map(); this.subs = []; if (sup) sup.subs.push(this); byAddr.set(addr, this); }
  is(c) { for (let k = this; k; k = k.sup) if (k === c || k.name === c) return true; return false; }
  find(s) { let m = this.cache.get(s); if (m !== undefined) return m; for (let k = this; k; k = k.sup) if ((m = k.m.get(s))) break; this.cache.set(s, m || null); return m || null; }
}
const flushC = c => { c.cache.clear(); c.subs.forEach(flushC); };
const newHost = (name, sup) => {
  const a = calloc(64), ma = calloc(64), rootMeta = classes.get('NSObject');
  const meta = new Cls(name, sup ? sup.metaCls : null, ma, true), c = new Cls(name, sup, a, false); c.metaCls = meta; meta.inst = c; c.host = 1; if (sup) c.size = sup.size;
  wp(a, ma); wp(a + Sy.PS, sup ? sup.p : 0); wp(ma, rootMeta ? rootMeta.metaCls.p : ma); wp(ma + Sy.PS, sup ? sup.metaCls.p : a); if (!sup) meta.sup = c;
  const ro = calloc(40), nm = istr(name); for (const [k, f] of [[a, 0], [ma, 1]]) { wp(k + 4 * Sy.PS, ro); } w32(ro + 4, Sy.PS); w32(ro + 8, Sy.PS); wp(ro + (Sy.A64 ? 24 : 16), nm);
  classes.set(name, c); return c;
};
const pend = new Map();
export function clsOf(n) { return classes.get(n) || null; }
function method(c, s, m) { c.m.set(s, m); flushC(c); }
export function addMethod(c, s, m, like) { m.sel = s; m.name = selName(s); if (!m.types && like && like.js) { m.types = enct(like); m.t = parseTypes(m.types); } method(c, s, m); }
// cls('Name', 'Super', {instance methods}, {class methods}); keys are 'selector:|ret+args'
export function cls(name, sup, im = {}, cm = {}) {
  let c = classes.get(name); if (!c) c = newHost(name, sup ? classes.get(sup) || (() => { throw new Error('no super ' + sup); })() : null);
  for (const [k, o] of [[c, im], [c.metaCls, cm]]) for (const key in o) { const [n, ret, args] = parseHostSig(key, o[key]); method(k, sel(n), { js: o[key], ret: Sy.cgSig(n, ret), args: Sy.cgSig(n, args), name: n }); }
  return c;
}
function parseHostSig(key, fn) { const i = key.lastIndexOf('|'); if (i > 0) return [key.slice(0, i), key[i + 1], key.slice(i + 2)]; const n = (key.match(/:/g) || []).length; return [key, 'o', 'o'.repeat(n)]; }
export function props(name, spec) { // 'a b:f c=isC:b' ; default type o (retained)
  const im = {}; for (const it of spec.trim().split(/\s+/)) { let [n, t = 'o'] = it.split(':'), g = n; if (n.includes('=')) [n, g] = n.split('='); const St = 'set' + n[0].toUpperCase() + n.slice(1) + ':';
    const weak = t === 'w'; if (weak) t = 'o'; const strong = t === 'o' && !weak;
    im[g + '|' + t] = s => s[n] ?? (WD[t] || 0); im[St + '|v' + t] = strong ? (s, v) => { keep(s, n, v); s.touch && s.touch(n); } : (s, v) => { s[n] = v; s.touch && s.touch(n); }; }
  cls(name, null, im);
}
const WD = { P: [0, 0], R: [0, 0, 0, 0], N: [0, 0], A: [1, 0, 0, 1, 0, 0], l: 0n };

// ---------- object lookup
let cfs, blkS, blkG, blkM;
export function get(a) {
  if (typeof a !== 'number') return a; if (!a) return null; let o = objs.get(a); if (o) return o;
  if (a < 0x1000 || a >= 0x1f000000 || a & 3) return a;
  const P = Sy.PS, isa = rp(a);
  if (isa === cfs) { const u = r32(a + P) & 0x10, p = rp(a + 2 * P), n = r32(a + 3 * P); o = new Obj(a, classes.get('__NSCFString')); o.s = u ? String.fromCharCode(...new Uint16Array(U8.buffer, p, n)) : Sy.dec(U8.slice(p, p + n)); o.rc = 1e9; objs.set(a, o); return o; }
  if (isa === blkS || isa === blkG || isa === blkM) { o = new Obj(a, classes.get('NSBlock')); o.blk = isa; o.rc = isa === blkM ? 1 : 1e9; if (isa === blkM) objs.set(a, o); return o; }
  const c = byAddr.get(a); if (c) return c; if (Sy.A64 && literals.has(isa)) return literals.get(isa)(a);
  if (Sy.isHigh()) { const k = byAddr.get(isa) || quiet(isa); if (k && !k.meta) return nats.get(a) || natural(Object.assign(new Obj(a, k), { nat: 1, rc: 0 })); } return a;
}
// Objects whose storage belongs to Swift. nat: reference counted by the Swift runtime. For Foundation's value classes the fields that
// JS code reads (s string, a array or set, m dictionary, buf/len data) are filled by asking the object itself.
// Class objects the Swift compiler laid out in advance (such as the array storage of AnyObject) are in no class list: they are met here first.
const quiet = c => { if (c & 7 || c < 0x1000 || !hooks.inImage?.(c)) return null; const l = lateOne(c); if (l) return l; const d = rp(c + 32), ro = d & ~7, up = rp(c + 8); if (!(d & 2) || !hooks.inImage(ro) || !up || !byAddr.has(up) && !quiet(up)) return null; if (!rp(ro + 24)) wp(ro + 24, istr(byAddr.get(up).name + '<' + c.toString(16) + '>')); return realize64(c, []) || byAddr.get(c); };
const nats = new Map(), PRIM = [['NSString', 'length', 's'], ['NSArray', 'count', 'a'], ['NSSet', 'count', 'a'], ['NSDictionary', 'count', 'm'], ['NSData', 'length', 'buf'], ['NSNumber', 'objCType', 'n']]; export const nat = {}; // nat.retain/release set by swift.js
const prim = c => { if (c.prim !== undefined) return c.prim; c.prim = null; if (!c.host) for (const [k, s, f] of PRIM) if (c.is(k)) { const m = c.find(sel(s)); if (m && !m.js) c.prim = f; } return c.prim; };
function natural(o) { const f = prim(o.c); if (!f) return o; const def = (k, g) => Object.defineProperty(o, k, { get: g, set() { }, configurable: true, enumerable: true });
  if (f === 's') def('s', () => { const n = send(o, 'length'); if (!n) return ''; const b = malloc(n * 2); send(o, 'getCharacters:range:', b, [0, n]); let r = ''; const u = new Uint16Array(U8.buffer, b, n); for (let i = 0; i < n; i += 8192) r += String.fromCharCode(...u.subarray(i, i + 8192)); free(b); return r; });
  else if (f === 'a') def('a', () => { if (o.c.is('NSArray')) return Array.from({ length: send(o, 'count') }, (_, i) => send(o, 'objectAtIndex:', i)); const e = send(o, 'objectEnumerator'), l = []; for (let x; (x = send(e, 'nextObject'));) l.push(x); return l; });
  else if (f === 'm') def('m', () => { const e = send(o, 'keyEnumerator'), l = []; for (let x; (x = send(e, 'nextObject'));) l.push([x, send(o, 'objectForKey:', x)]); return hooks.dictMap(l); });
  else if (f === 'buf') { def('buf', () => send(o, 'bytes')); def('len', () => send(o, 'length')); } return o; }
export const ptr = v => v === null || v === undefined || v === false ? 0 : v === true ? 1 : typeof v === 'number' ? v | 0 : typeof v === 'string' ? str(v).p : typeof v === 'bigint' ? Number(BigInt.asIntN(32, v)) : Array.isArray(v) ? arr(v).p : v.p | 0;
hooks.obj = get; hooks.ptr = ptr;

export function alloc(c, extra = 0) { if (typeof c === 'string') c = classes.get(c); const p = calloc(Math.max(16, c.size + extra)); wp(p, c.p); const o = new Obj(p, c); objs.set(p, o); if (!c.host && prim(c)) natural(o); return o; }
// ---------- reference counting
let pool = [], pools = [];
hooks.swap = (a, b) => { a.pool = pool; a.pools = pools; pool = b.pool || []; pools = b.pools || []; };
hooks.drain = () => { while (pools.length) popPool(pools.length); const p = pool; while (p.length) release(p.pop()); };
// Make the current host call continue in guest code: fn(args...)
export const jump = (fn, ...a) => { a.forEach((x, i) => setReg(i, ptr(x))); jmp(fn); };
export const jumpMsg = (o, n, ...a) => { const s = typeof n === 'string' ? sel(n) : n, m = clsRec(o).find(s); if (!m) return unknown(o, o.c, selName(s)); if (m.js) m.js(o, ...a); else jump(m.imp, o, s, ...a); };
export const retain = o => { if (o && o instanceof Obj) { if (o.nat) { nat.retain(o.p); if (!o.rc++) nats.set(o.p, o); return o; } if (o.blk === blkS) return copyBlock(o); o.rc++; } return o; };
export const custom = (o, n) => { const m = o.c.find(sel(n)); return m && !m.js; };
export function release(o) {
  if (!(o instanceof Obj) || o.dead) return; if (o.nat) { if (o.rc && !--o.rc) nats.delete(o.p); nat.release(o.p); return; }
  if (--o.rc > 0) return; o.dead = 1; if (o.obsd) hooks.unobserve(o); if (o.weak) for (const a of o.weak) if (rp(a) === o.p) wp(a, 0);
  if (o.blk) { if (o.blk === blkM) { const P = Sy.PS, d = rp(o.p + 8 + 2 * P); if (r32(o.p + P) & (1 << 25)) callRaw(rp(d + 3 * P), [o.p]); objs.delete(o.p); free(o.p); } return; }
  send(o, 'dealloc');
}
export const autorelease = o => { if (o instanceof Obj) pool.push(o); return o; };
export const mk = (c, extra) => autorelease(alloc(c, extra));
export const pushPool = () => { pools.push(pool); pool = []; return pools.length; };
export const popPool = t => { while (pools.length >= t) { const p = pool; while (p.length) release(p.pop()); pool = pools.pop(); } };
export const inPool = f => { const t = pushPool(); try { return f(); } finally { popPool(t); } };
export function keep(s, k, v) { const o = s[k]; if (o === v) return v; if (v instanceof Obj) { v = retain(v); (s.kept ||= new Set()).add(k); } s[k] = v; if (o instanceof Obj && s.kept && s.kept.has(k)) release(o); return v; }
function destroy(s) { // host -dealloc
  s.dead = 1; s.ondealloc && s.ondealloc();
  if (s.c.dtors === undefined) { s.c.dtors = []; for (let k = s.c; k; k = k.sup) if (k.cxx) s.c.dtors.push(k.cxx); } for (const d of s.c.dtors) callRaw(d, [s.p, 0]);
  if (s.kept) for (const k of s.kept) { const v = s[k]; s[k] = null; release(v); }
  if (Array.isArray(s.a)) for (const x of s.a) release(x); if (s.m instanceof Map) for (const [k, v] of s.m.values()) { release(k); release(v); }
  if (s.assoc) for (const v of s.assoc.values()) release(v); if (s.buf) free(s.buf);
  if (s.weak) for (const a of s.weak) if (rp(a) === s.p) wp(a, 0);
  objs.delete(s.p); free(s.p);
}
// ---------- strings, arrays
export const str = s => { const o = mk('__NSCFString'); o.s = s; return o; };
const consts = new Map(); export const kstr = s => { let o = consts.get(s); if (!o) { o = alloc('__NSCFString'); o.s = s; o.rc = 1e9; consts.set(s, o); } return o; };
export const arr = (a, c = '__NSArrayI') => { const o = mk(c); o.a = a.map(x => retain(typeof x === 'string' ? str(x) : x)); return o; };
export const S = o => o == null ? '' : typeof o === 'string' ? o : o.s !== undefined ? o.s : typeof o === 'object' ? String(o.s ?? '') : '';

// ---------- type encodings
export function parseTypes(t) {
  const o = [], W = Sy.A64 ? 'n' : 'i'; let i = 0; // n: 64-bit integer or pointer
  const one = () => {
    while ('rnNoORVA'.includes(t[i])) i++;
    const c = t[i++];
    if (c === '^') { const q = i; one(); return W; } if (c === '@') { if (t[i] === '?') i++; else if (t[i] === '"') { i = t.indexOf('"', i + 1) + 1; } return 'o'; }
    if (c === '{' || c === '(' || c === '[') { const s = i; let d = 1; while (d) { const x = t[i++]; if ('{(['.includes(x)) d++; if ('})]'.includes(x)) d--; } const b = t.slice(s, i - 1);
      const n = b.split('=')[0]; const k = { CGRect: 'R', CGPoint: 'P', CGSize: 'P', UIEdgeInsets: 'R', UIOffset: 'P', _NSRange: 'N', CGAffineTransform: 'A', CATransform3D: 'T' }[n]; return k || (Sy.A64 ? /=dd$/.test(b) ? 'P' : /=dddd$/.test(b) ? 'R' : /=(QQ|qq)$/.test(b) ? 'N' : 'n' : 'i'); }
    if (c === '#') return 'o'; if (c === 'b') { while (/\d/.test(t[i])) i++; return 'i'; } return { c: 'b', C: 'b', B: 'b', f: 'f', d: 'd', q: Sy.A64 ? 'n' : 'l', Q: Sy.A64 ? 'n' : 'L', v: 'v' }[c] || (Sy.A64 && !/[iIsS]/.test(c) ? 'n' : 'i');
  };
  while (i < t.length) { o.push(one()); while (/[-\d]/.test(t[i] || '')) i++; } return o;
}
const typed = m => m.t || (m.t = parseTypes(m.types || 'v@:'));
// ---------- sending messages from JS
export function impOf(m, st) { if (!m) return 0; if (!m.js) return m.imp; if (!m.addr) m.addr = makeHost('-' + m.name, m.ret, 'on' + m.args, (s, _c, ...a) => m.js(s, ...a)); return m.addr; }
function initialize(c) { if (c.init) return; c.init = 1; if (c.sup && !c.sup.meta) initialize(c.sup); const m = c.metaCls.find(sel('initialize')); if (m && !m.js) callRaw(m.imp, [c.p, sel('initialize')]); }
export const clsRec = o => o instanceof Obj ? o.c : o instanceof Cls ? o.metaCls || o.sup : byAddr.get(rp(o));
export const responds = (o, n) => { if (!o) return false; const c = clsRec(o); return !!(c && c.find(sel(n))); };
export function send(o, n, ...a) { return sendTo(o, clsRec(o), n, a); }
export function sendSuper(o, c, n, ...a) { return sendTo(o, c, n, a); }
export function sendTo(o, c, n, a) {
  if (!o) return null; if (o instanceof Cls) initialize(o); const s = sel(n), m = c && c.find(s);
  if (!m) return unknown(o, c, n);
  if (m.js) return m.js(o, ...a);
  const t = typed(m); return callGuest(m.imp, ['n', 'n', ...t.slice(3)], [ptr(o), s, ...a], t[0]);
}
export class ObjCException extends Error { constructor(o, m) { super(m); this.obj = o; } }
export function raise(name, reason) { const e = mk('NSException'); keep(e, 'name', str(name)); keep(e, 'reason', str(reason)); throwObj(e); }
function unknown(o, c, n) { raise('NSInvalidArgumentException', `${o instanceof Cls ? '+' : '-'}[${c ? c.name : '?'} ${n}]: unrecognized selector`); }

// ---------- objc_msgSend
const warned = new Set();
const { XI } = Sy.r64regs;
function dispatch64(supr) {
  return () => {
    let self = XI[0], sp = XI[2], c;
    if (supr) { const k = byAddr.get(r32(self + 8)); self = r32(self); c = supr === 2 ? k.sup : k; if (k.meta && !c) c = classes.get('NSObject'); setReg(0, self); }
    else { if (!self) return ret0(); c = byAddr.get(r32(self)); if (!c || c.lit) { const g = get(self); if (g instanceof Obj) c = g.c; else throw new Error(`Сообщение -${selName(sp) || '?'} отправлено неверному объекту 0x${(self >>> 0).toString(16)}`); } if (c.meta && !c.inst.init) initialize(c.inst); else if (!c.meta && !c.init) initialize(c); }
    let m = c.cache.get(sp); if (m === undefined) m = c.find(sp) || c.find(canon(sp));
    if (!m) return miss(self, c, sp, 0, 0);
    if (Sy.cur && XI[62] < (Sy.cur.low || 0x1e001000)) throw new Error('Переполнение стека (бесконечная рекурсия в приложении?)');
    if (!m.js) return jmp(m.imp);
    const args = m.args, n = args.length, dst = XI[16], A = Sy.argsAt(2), v = [get(self)]; for (let k = 0; k < n; k++) v.push(A.get(args[k]));
    if (cpu.trace) out.log(`[${c.name} ${m.name}]`);
    const x = m.js.apply(null, v), t = m.ret;
    if (isStret(t)) return writeT(t, dst, x || [1, 0, 0, 1, 0, 0]); if (cpu.raw) { cpu.raw = 0; return; } Sy.setRet(t, x, 1);
  };
}
function dispatch(first, stret, supr) {
  if (Sy.A64) return dispatch64(supr);
  return () => {
    let self = R[first], sp = R[first + 1], c;
    if (supr) { const k = byAddr.get(r32(self + 4)); self = r32(self); c = supr === 2 ? k.sup : k; if (k.meta && !c) c = classes.get('NSObject'); R[first] = self; }
    else { if (!self) { if (!stret) R[0] = R[1] = 0; return; } const isa = r32(self); c = byAddr.get(isa); if (!c) { const g = get(self); if (g instanceof Obj) c = g.c; else throw new Error(`Сообщение -${selName(sp) || '?'} отправлено неверному объекту 0x${self.toString(16)}`); } if (c.meta && !c.inst.init) initialize(c.inst); else if (!c.meta && !c.init) initialize(c); }
    let m = c.cache.get(sp); if (m === undefined) m = c.find(sp) || c.find(canon(sp));
    if (!m) return miss(self, c, sp, first, stret);
    if (Sy.cur && (R[13] >>> 0) < (Sy.cur.low || 0x1e001000)) throw new Error('Переполнение стека (бесконечная рекурсия в приложении?)');
    if (!m.js) { R[15] = m.imp & -2; cpu.T = m.imp & 1; return; }
    const args = m.args, n = args.length, A = new Args(first + 2), v = [get(self)]; const dst = R[0];
    for (let k = 0; k < n; k++) v.push(A.get(args[k]));
    if (cpu.trace) out.log(`[${c.name} ${m.name}]`);
    const x = m.js.apply(null, v), t = m.ret;
    if (stret) { if (isStret(t)) writeT(t, dst, x || [0, 0, 0, 0, 0, 0]); return; }
    if (cpu.raw) { cpu.raw = 0; return; }
    if (t === 'o') { R[0] = ptr(x); return; } if (t === 'v') return;
    const w = words(t, x ?? (t === 'l' || t === 'L' ? 0n : 0)); R[0] = w[0]; if (w.length > 1) R[1] = w[1];
  };
}
export const missingSel = new Set();
function miss(self, c, sp, first, stret) {
  const n = selName(canon(sp)), o = get(self);
  if (!c.meta) { const f = c.find(sel('resolveInstanceMethod:')); }
  const rm = (c.meta ? c : c.metaCls).find(sel(c.meta ? 'resolveClassMethod:' : 'resolveInstanceMethod:')); if (rm && !rm.js && callRaw(rm.imp, [(c.meta ? c.inst : c).p, rm.sel || 0, canon(sp)])[0] & 255) { const m = c.find(canon(sp)); if (m) return jmp(m.imp); }
  const tm = c.find(sel('forwardingTargetForSelector:')); if (tm && !tm.js) { const t = callRaw(tm.imp, [self, 0, canon(sp)])[0]; if (t && t !== self) { setReg(first, t); return dispatch(first, stret, 0)(); } }
  const ms = c.find(sel('methodSignatureForSelector:')); if (ms && !ms.js) { const sg = get(callRaw(ms.imp, [self, 0, canon(sp)])[0]); if (sg) { const inv = mk('NSInvocation'); inv.t = sg.t; if (Sy.A64) { const dst = XI[16], A = Sy.argsAt(0); inv.v = sg.t.slice(1).map(t => A.get(t === 'o' ? 'n' : t)); send(o, 'forwardInvocation:', inv); if (isStret(sg.t[0])) { if (inv.rv) writeT(sg.t[0], dst, inv.rv); } else Sy.setRet(sg.t[0], inv.rv); return; } inv.w = []; const A = new Args(first); for (let i = 0; i < sg.t.slice(1).reduce((q, t) => q + Sy.WORDS[t], 0); i++) inv.w.push(A.w()); send(o, 'forwardInvocation:', inv); if (inv.r) [R[0], R[1]] = inv.r; return; } }
  // An API we do not implement on a system class: warn once and return nil so the app can carry on.
  let k = c; while (k && !(k.host || (k.inst && k.inst.host))) k = k.sup;
  const key = `${c.meta ? '+' : '-'}[${k ? k.name : c.name} ${n}]`; missingSel.add(key); if (!warned.has(key)) { warned.add(key); out.warn('Не реализован метод: ' + key); }
  if (!stret) ret0();
}
// ---------- exceptions (setjmp/longjmp unwinding as used on iPhone OS ARM)
export function throwObj(e) { throw new ObjCException(e, S(e.name || '') + ': ' + S(e.reason || '')); }
let caught = [];
function uleb(p) { let r = 0, s = 0, b; do { b = U8[p.a++]; r |= (b & 127) << s; s += 7; } while (b & 128); return r >>> 0; }
function sleb(p) { let r = 0, s = 0, b; do { b = U8[p.a++]; r |= (b & 127) << s; s += 7; } while (b & 128); if (s < 32 && b & 64) r |= -1 << s; return r; }
const encd = (p, e) => { if (e === 255) return 0; const at = p.a; let v; switch (e & 15) { case 3: case 11: v = r32(p.a); p.a += 4; break; case 1: v = uleb(p); break; case 9: v = sleb(p); break; case 2: v = r16(p.a); p.a += 2; break; case 10: v = r16(p.a) << 16 >> 16; p.a += 2; break; case 4: case 12: v = r32(p.a); p.a += 8; break; default: v = rp(p.a); p.a += Sy.PS; } if (v) { if ((e & 0x70) === 0x10) v += at; if (e & 0x80) v = rp(v); } return v | 0; };
// SjLj context: prev, call_site, data[4], personality, lsda, jbuf[5]
export function unwind(e, floor) { // find a landing pad above stack address `floor`; returns true when registers are set up
  if (Sy.A64) return unwind64(e, floor);
  const t = Sy.cur; let c = t.sjlj;
  for (; c; c = r32(c)) {
    if (floor && (c >>> 0) >= floor) return false;
    const cs = r32(c + 4), lsda = r32(c + 28); if (!lsda || cs <= 0) continue;
    const p = { a: lsda }, le = U8[p.a++]; encd(p, le); const te = U8[p.a++]; let tt = 0; if (te !== 255) { const o = uleb(p); tt = p.a + o; } U8[p.a++]; const cl = uleb(p); const act = p.a + cl;
    let lp = 0, ac = 0; for (let i = 0; i < cs; i++) { lp = uleb(p); ac = uleb(p); }
    let selv = 0, ok = 0; if (!ac) ok = 1; else { const q = { a: act + ac - 1 }; for (;;) { const at = q.a, f = sleb(q); const nx = q.a, n = sleb(q); if (f === 0) ok = ok || 1; else if (f > 0) { const sz = (te & 15) === 2 || (te & 15) === 10 ? 2 : 4, ty = encd({ a: tt - f * sz }, te); if (match(ty, e)) { selv = f; ok = 2; break; } } if (!n) break; q.a = nx + n; } if (ok !== 2 && ac && !ok) continue; }
    t.sjlj = c; w32(c + 4, lp); w32(c + 8, e.exc ||= mkExc(e)); w32(c + 12, selv);
    const fp = r32(c + 32), pc = r32(c + 36), sp = r32(c + 40); R[7] = fp; R[13] = sp; R[15] = pc & -2; cpu.T = pc & 1; return true;
  }
  return false;
}
// 64-bit code is unwound with the compact tables the linker leaves in __unwind_info.
export const images = [];
function unwindEntry(pc) {
  const im = images.find(i => pc >= i.base && pc < i.end), s = im && im.sects['__TEXT,__unwind_info']; if (!s) return null; const u = s.addr, off = pc - im.base;
  const ix = u + r32(u + 20), n = r32(u + 24); let i = 0; while (i + 1 < n && r32(ix + (i + 1) * 12) <= off) i++; const page = r32(ix + i * 12 + 4); if (!page) return null; const pg = u + page; let fn = 0, enc = 0, cnt, l = 0, h;
  if (r32(pg) === 2) { cnt = r16(pg + 6); const e = pg + r16(pg + 4); h = cnt; while (h - l > 1) { const m = l + h >> 1; if (r32(e + m * 8) <= off) l = m; else h = m; } fn = r32(e + l * 8); enc = r32(e + l * 8 + 4); }
  else { cnt = r16(pg + 6); const e = pg + r16(pg + 4), b = r32(ix + i * 12); h = cnt; while (h - l > 1) { const m = l + h >> 1; if ((r32(e + m * 4) & 0xffffff) + b <= off) l = m; else h = m; } const w = r32(e + l * 4), k = w >>> 24, nc = r32(u + 8); fn = b + (w & 0xffffff); enc = k < nc ? r32(u + r32(u + 4) + k * 4) : r32(pg + r16(pg + 8) + (k - nc) * 4); }
  let lsda = 0; if (enc & 0x40000000) { let a = u + r32(ix + i * 12 + 8); const z = u + r32(ix + (i + 1) * 12 + 8); for (; a < z; a += 8) if (r32(a) === fn) { lsda = im.base + r32(a + 4); break; } }
  return { fn: im.base + fn, enc, lsda };
}
function unwind64(e, floor) {
  const X = XI.slice(0, 64), V = Sy.r64regs.VD.slice(16, 32); let pc = X[60];
  for (let guard = 0; guard < 5000; guard++) {
    const sp = X[62]; if (floor && sp >= floor || pc >= 0x1f000000) return false; const u = unwindEntry(pc - 4); if (!u) return false;
    if (u.lsda) { const p = { a: u.lsda }, le = U8[p.a++]; let lpb = u.fn; if (le !== 255) lpb = encd(p, le); const te = U8[p.a++]; let tt = 0; if (te !== 255) { const o = uleb(p); tt = p.a + o; } const ce = U8[p.a++], cl = uleb(p), act = p.a + cl; let lp = 0, ac = 0;
      while (p.a < act) { const s = encd(p, ce), n = encd(p, ce), l = encd(p, ce), a = uleb(p); if (pc - 4 >= u.fn + s && pc - 4 < u.fn + s + n) { lp = l; ac = a; break; } }
      let selv = 0, ok = 0; if (lp) { if (!ac) ok = 1; else { const q = { a: act + ac - 1 }; for (;;) { const f = sleb(q), nx = q.a, n = sleb(q); if (f === 0) ok = 1; else if (f > 0) { const sz = [8, 0, 2, 4, 8][te & 7]; if (match(encd({ a: tt - f * sz }, te), e)) { selv = f; ok = 1; break; } } if (!n) break; q.a = nx + n; } } }
      if (ok) { XI.set(X); Sy.r64regs.VD.set(V, 16); regs(e.exc ||= mkExc(e), selv); XI[62] = sp; jmp(lpb + lp); return true; } }
    const m = u.enc >>> 24 & 15; let loc; if (m === 4) loc = X[58] - 8; else if (m === 2) { const n = (u.enc >>> 12 & 0xfff) * 16; loc = sp + n - 8; X[62] = sp + n; } else return false;
    const pair = r => { for (const k of [r, r + 1]) { X[2 * k] = r32(loc); X[2 * k + 1] = r32(loc + 4); loc -= 8; } }; [19, 21, 23, 25, 27].forEach((r, i) => { if (u.enc >> i & 1) pair(r); }); for (let i = 0; i < 4; i++) if (u.enc >> 8 + i & 1) for (const k of [2 * i, 2 * i + 1]) { V[k * 2] = Sy.rd(loc); loc -= 8; }
    if (m === 4) { const fp = X[58]; X[62] = fp + 16; X[60] = r32(fp + 8); X[58] = r32(fp); X[59] = 0; } pc = X[60]; if (guard && m === 2) return false;
  }
  return false;
}
const excs = new Map(); const mkExc = e => { const a = calloc(64); wp(a, e.obj ? ptr(e.obj) : e.cxx); excs.set(a, e); return a; };
const match = (ty, e) => { if (!ty) return true; if (e.obj) { if (ty === ehAny) return true; const n = ehNames.get(ty) || (byAddr.get(rp(ty + 2 * Sy.PS))?.name ?? null); return n ? e.obj.c.is(n) : false; } const c = catchPtr(e, ty); if (c === null) return false; e.at = c; return true; };
hooks.unwind = unwind;
let ehAny; const ehNames = new Map();
export function guard(f, floor) { return f(); }
defs({ objc_exception_throw: a => { throwObj(get(a)); }, objc_exception_rethrow: () => { const e = caught[caught.length - 1]; throw e; }, objc_begin_catch: a => { const e = excs.get(a); if (!e) return a; caught.push(e); return e.obj ? ptr(e.obj) : e.cxx; }, 'objc_end_catch|v': () => { caught.pop(); }, '_Unwind_Resume|vi': a => { throw excs.get(a) || new Error('resume'); }, __gxx_personality_v0: () => 0, '_Unwind_SjLj_Resume|vi': a => { throw excs.get(a) || new Error('resume'); }, __objc_personality_v0: () => 0, __gxx_personality_sj0: () => 0, __cxa_begin_catch: a => { const e = excs.get(a); if (e) { caught.push(e); return e.obj ? ptr(e.obj) : e.at ?? e.cxx; } return a; }, '__cxa_end_catch|v': () => { caught.pop(); }, '__cxa_rethrow|v': () => { throw caught[caught.length - 1]; }, __cxa_allocate_exception: n => calloc(n), '__cxa_free_exception|vi': () => {}, '__cxa_throw|viii': (o, ti) => { throw new CxxError(o, ti, 'Исключение C++ ' + cstr(rp(ti + Sy.PS))); }, objc_setUncaughtExceptionHandler: () => 0, NSSetUncaughtExceptionHandler: () => 0 });

// ---------- blocks
function copyBlock(o) { const p = o.p, P = Sy.PS; if (rp(p) !== blkS) { if (rp(p) === blkM) get(p).rc++; return get(p); } const d = rp(p + 8 + 2 * P), n = r32(d + P), q = malloc(n); U8.copyWithin(q, p, p + n); wp(q, blkM); const b = new Obj(q, classes.get('NSBlock')); b.blk = blkM; objs.set(q, b); if (r32(p + P) & (1 << 25)) callRaw(rp(d + 2 * P), [q, p]); return b; }
export const blockFn = b => rp(ptr(b) + 8 + Sy.PS);
export const callBlock = (b, types = '', args = [], ret = 'v') => b && callGuest(blockFn(b), ['n', ...types], [ptr(b), ...args], ret);
defs({ _Block_copy: a => a ? ptr(copyBlock(get(a))) : 0, '_Block_release|vi': a => { a && release(get(a)); },
  '_Block_object_assign|viii': (d, s, f) => { if (f & 8 && !(f & 128)) { const P = Sy.PS, fw = rp(s + P); let h = byref.get(fw); if (!h) { const n = r32(fw + 2 * P + 4), q = malloc(n); U8.copyWithin(q, fw, fw + n); wp(q + P, q); wp(fw + P, q); if (r32(fw + 2 * P) & (1 << 25)) callRaw(rp(fw + 2 * P + 8), [q, fw]); byref.set(q, h = { q, n: 0 }); } h.n++; wp(d, h.q); } else if (f & 128) wp(d, s); else if ((f & 15) === 7) wp(d, s ? ptr(copyBlock(get(s))) : 0); else { retain(get(s)); wp(d, s); } },
  '_Block_object_dispose|vii': (o, f) => { if (f & 128) return; if (f & 8) { const P = Sy.PS, fw = rp(o + P), h = byref.get(fw); if (h && --h.n <= 0) { byref.delete(fw); if (r32(fw + 2 * P) & (1 << 25)) callRaw(rp(fw + 3 * P + 8), [fw]); free(fw); } } else release(get(o)); } });
const byref = new Map();

// ---------- runtime C API
const C = a => byAddr.get(a), pc = c => c ? c.p : 0;
const mth = new Map(); const methodH = (m, s) => { if (!m) return 0; if (!m.h) { m.h = calloc(24); m.sel ||= s; mth.set(m.h, m); wp(m.h, m.sel); wp(m.h + 2 * Sy.PS, impOf(m)); } return m.h; };
function setImp(m, imp) { const o = impOf(m); m.js = null; m.imp = imp; m.types ||= m.ret ? enct(m) : 'v@:'; return o; }
const enct = m => [m.ret, 'o', ':', ...m.args].map(t => (Sy.A64 && { o: '@', i: 'q', n: 'q', u: 'Q', b: 'B', l: 'q', L: 'Q', s: '*', P: '{CGPoint=dd}', R: '{CGRect={CGPoint=dd}{CGSize=dd}}', N: '{_NSRange=QQ}', A: '{CGAffineTransform=dddddd}' }[t] || { o: '@', i: 'i', b: 'c', l: 'q', P: '{CGPoint=ff}', R: '{CGRect={CGPoint=ff}{CGSize=ff}}', N: '{_NSRange=II}', A: '{CGAffineTransform=ffffff}' }[t] || t)).join('');
const weakSet = (a, v) => { const o = get(v); wp(a, v); if (o instanceof Obj) (o.weak ||= new Set()).add(a); return v; }, weakDel = a => { const o = objs.get(rp(a)); if (o && o.weak) o.weak.delete(a); };
const weakGet = a => { const v = rp(a); return v && objs.has(v) ? v : v && get(v) instanceof Obj ? v : 0; };
const rel = a => { a && release(get(a)); }, ret = a => { const o = get(a); return o instanceof Obj ? retain(o).p : a; }, aut = a => { autorelease(get(a)); return a; };
defs({ objc_retain: ret, 'objc_release|vi': rel, objc_autorelease: aut, objc_autoreleaseReturnValue: aut, objc_retainAutorelease: a => aut(ret(a)), objc_retainAutoreleaseReturnValue: a => aut(ret(a)), objc_retainAutoreleasedReturnValue: ret, objc_claimAutoreleasedReturnValue: ret, objc_unsafeClaimAutoreleasedReturnValue: a => a, objc_retainBlock: a => a ? ptr(copyBlock(get(a))) : 0,
  objc_autoreleasePoolPush: () => pushPool(), 'objc_autoreleasePoolPop|vi': t => popPool(t), 'objc_storeStrong|vii': (p, v) => { const o = rp(p); if (o === v) return; if (v) v = ret(v); wp(p, v); rel(o); },
  objc_storeWeak: (a, v) => { weakDel(a); return weakSet(a, v); }, objc_initWeak: (a, v) => weakSet(a, v), objc_loadWeak: weakGet, objc_loadWeakRetained: a => { const v = weakGet(a); return v ? ret(v) : 0; }, 'objc_destroyWeak|vi': a => { weakDel(a); wp(a, 0); }, 'objc_copyWeak|vii': (d, s) => { weakSet(d, weakGet(s)); }, 'objc_moveWeak|vii': (d, s) => { const v = weakGet(s); weakDel(s); weakSet(d, v); wp(s, 0); },
  'objc_getProperty|iiiib': (s, c, o) => rp(s + o), 'objc_setProperty|viiiibb': (s, c, o, v, at, cp) => setProp(s, o, v, cp), 'objc_setProperty_nonatomic|viiii': (s, c, v, o) => setProp(s, o, v, 0), 'objc_setProperty_nonatomic_copy|viiii': (s, c, v, o) => setProp(s, o, v, 1), 'objc_setProperty_atomic|viiii': (s, c, v, o) => setProp(s, o, v, 0), 'objc_setProperty_atomic_copy|viiii': (s, c, v, o) => setProp(s, o, v, 1),
  'objc_copyStruct|viiibb': (d, s, n) => { U8.copyWithin(d, s, s + n); }, 'objc_enumerationMutation|vi': () => raise('NSGenericException', 'Collection was mutated while being enumerated'), objc_sync_enter: () => 0, objc_sync_exit: () => 0,
  'objc_getClass|is': n => pc(classes.get(n)), 'objc_lookUpClass|is': n => pc(classes.get(n)), 'objc_getRequiredClass|is': n => pc(classes.get(n)), 'objc_getMetaClass|is': n => pc(classes.get(n)?.metaCls), object_getClass: a => a ? pc(clsRec(get(a))) : 0, object_getClassName: a => istr(a ? clsRec(get(a)).name : 'nil'), object_setClass: (a, c) => { const o = get(a), p = o.c.p; o.c = C(c); wp(a, c); return p; }, class_getName: c => istr(c ? C(c).name : 'nil'), class_getSuperclass: c => pc(C(c)?.sup), class_isMetaClass: c => +!!C(c).meta, class_getInstanceSize: c => C(c).size,
  class_getInstanceMethod: (c, s) => c ? methodH(C(c).find(canon(s)), canon(s)) : 0, class_getClassMethod: (c, s) => c ? methodH((C(c).metaCls || C(c)).find(canon(s)), canon(s)) : 0, class_getMethodImplementation: (c, s) => impOf(C(c).find(canon(s))), class_respondsToSelector: (c, s) => +!!(c && C(c).find(canon(s))), method_getImplementation: h => impOf(mth.get(h)), method_getTypeEncoding: h => { const m = mth.get(h); if (!m) return 0; return istr(m.types || enct(m)); }, method_getName: h => mth.get(h).sel, method_setImplementation: (h, i) => { const r = setImp(mth.get(h), i); for (const c of byAddr.values()) c.cache.clear(); return r; }, 'method_exchangeImplementations|vii': (a, b) => { const x = mth.get(a), y = mth.get(b); for (const k of ['js', 'imp', 'ret', 'args', 'types', 't', 'addr', 'name']) { const t = x[k]; x[k] = y[k]; y[k] = t; } },
  class_addMethod: (c, s, i, t) => { const k = C(c); if (k.m.has(canon(s))) return 0; method(k, canon(s), { imp: i, types: cstr(t), sel: canon(s) }); return 1; }, class_replaceMethod: (c, s, i, t) => { const k = C(c), o = k.m.get(canon(s)); const r = o ? impOf(o) : 0; method(k, canon(s), { imp: i, types: t ? cstr(t) : o?.types || 'v@:', sel: canon(s) }); return r; }, class_conformsToProtocol: (c, p) => c && p ? confs(C(c), p) : 0, 'objc_getProtocol|is': n => protos.get(n) || 0, protocol_getName: p => rp(p + Sy.PS),
  objc_allocateClassPair: (s, n) => { const c = newHost(cstr(n), C(s)); c.host = 0; c.init = 1; return c.p; }, 'objc_registerClassPair|vi': () => {}, class_addProtocol: (c, p) => { C(c).protos.push(p); return 1; }, class_createInstance: (c, x) => alloc(C(c), x).p, object_getIvar: (o, i) => rp(o + r32(rp(i))), 'object_setIvar|viii': (o, i, v) => wp(o + r32(rp(i)), v), class_getInstanceVariable: (c, n) => { for (let k = C(c), s = cstr(n); k; k = k.sup) { const v = k.ivars?.get(s); if (v) return v; } return 0; }, ivar_getOffset: i => r32(rp(i)), ivar_getName: i => rp(i + Sy.PS), ivar_getTypeEncoding: i => rp(i + 2 * Sy.PS), object_getInstanceVariable: (o, n, p) => { for (let k = clsRec(get(o)), s = cstr(n); k; k = k.sup) { const v = k.ivars?.get(s); if (v) { wp(p, rp(o + r32(rp(v)))); return v; } } wp(p, 0); return 0; },
  class_copyMethodList: (c, n) => { const l = [...C(c).m]; const a = calloc(l.length * Sy.PS + Sy.PS); l.forEach(([s, m], i) => wp(a + i * Sy.PS, methodH(m, s))); if (n) w32(n, l.length); return a; }, class_copyIvarList: (c, n) => { const l = [...(C(c).ivars?.values() || [])]; const a = calloc(l.length * Sy.PS + Sy.PS); l.forEach((v, i) => wp(a + i * Sy.PS, v)); if (n) w32(n, l.length); return a; }, class_copyPropertyList: (c, n) => { const l = [...C(c).props.values()], a = calloc(l.length * Sy.PS + Sy.PS); l.forEach((v, i) => wp(a + i * Sy.PS, v)); if (n) w32(n, l.length); return a; }, class_getProperty: (c, n) => { for (let k = C(c), s = cstr(n); k; k = k.sup) if (k.props.has(s)) return k.props.get(s); return 0; }, property_getName: p => rp(p), property_getAttributes: p => rp(p + Sy.PS),
  'sel_registerName|is': sel, 'sel_getUid|is': sel, sel_getName: a => istr(selName(canon(a))), sel_isEqual: (a, b) => +(canon(a) === canon(b)), objc_getAssociatedObject: (o, k) => ptr(get(o).assoc?.get(k)), 'objc_setAssociatedObject|viiii': (o, k, v, p) => { const m = get(o).assoc ||= new Map(), old = m.get(k); let x = get(v); if (p && x) x = (p & 15) === 3 ? retain(send(x, 'copy')) : retain(x); if (x) m.set(k, x); else m.delete(k); if (old && p) release(old); }, _objc_rootAlloc: c => alloc(C(c)).p, objc_alloc: c => ptr(send(C(c), 'alloc')), objc_allocWithZone: c => ptr(send(C(c), 'alloc')), objc_alloc_init: c => ptr(send(send(C(c), 'alloc'), 'init')), objc_opt_new: c => ptr(send(C(c), 'new')), objc_opt_self: a => a, objc_opt_class: a => a ? ptr(send(get(a), 'class')) : 0, objc_opt_isKindOfClass: (a, c) => a ? +!!send(get(a), 'isKindOfClass:', C(c)) : 0, objc_opt_respondsToSelector: (a, q) => a ? +!!send(get(a), 'respondsToSelector:', q) : 0, objc_msgForward: () => 0, imp_implementationWithBlock: b => { b = copyBlock(get(b)); return hostFn('block', () => { setReg(1, reg(0)); setReg(0, b.p); jmp(blockFn(b)); }); } });
function setProp(s, o, v, cp) { const old = rp(s + o); if (v) { const x = get(v); v = cp && x instanceof Obj ? ptr(send(x, cp === 2 ? 'mutableCopy' : 'copy')) : ret(v); } wp(s + o, v); rel(old); }
const protos = new Map();

// ---------- class symbols
export const unknownClasses = new Set();
resolvers.push(n => {
  if (Sy.A64) { let q = /^objc_(retain|release)_x(\d+)$/.exec(n); if (q) { const i = +q[2], f = q[1] === 'retain' ? ret : rel; return hostFn(n, () => { const a = XI[2 * i]; if (q[1] === 'retain') setReg(0, f(a)); else f(a); }); } if ((q = /^objc_msgSend\$(.+)$/.exec(n))) { const s = sel(q[1]), d = dispatch64(0); return hostFn(n, () => { setReg(1, s); d(); }); } }
  if (n === 'objc_msgSend') return hostFn(n, dispatch(0, 0, 0)); if (n === 'objc_msgSend_stret') return hostFn(n, dispatch(1, 1, 0));
  if (n === 'objc_msgSendSuper2') return hostFn(n, dispatch(0, 0, 2)); if (n === 'objc_msgSendSuper2_stret') return hostFn(n, dispatch(1, 1, 2)); if (n === 'objc_msgSendSuper') return hostFn(n, dispatch(0, 0, 1)); if (n === 'objc_msgSendSuper_stret') return hostFn(n, dispatch(1, 1, 1));
  let m = /^OBJC_(META)?CLASS_\$_(.+)$/.exec(n); if (m) { let c = classes.get(m[2]); if (!c) { unknownClasses.add(m[2]); c = newHost(m[2], classes.get(/Controller$/.test(m[2]) ? 'UIViewController' : 'NSObject')); } return m[1] ? c.metaCls.p : c.p; }
  if (n.startsWith('OBJC_IVAR_$_')) return calloc(4); if (n.startsWith('OBJC_EHTYPE_')) { const a = calloc(24); if (n.endsWith('_id')) ehAny = a; else ehNames.set(a, n.slice(14)); return a; }
  if (/^(k[A-Z]|NS|UI|MP|AV|CA|GK|SK|EAGL|MK|CL|MF|AL|kCF|TW|SL)/.test(n) && /^[A-Za-z0-9_]+$/.test(n)) { if (isConst(n)) { const a = calloc(8); wp(a, kstr(n.replace(/^kCFBundle/, 'CFBundle')).p); return a; } }
});
hooks.constant = n => { if (!/^(k[A-Z]|NS|UI|MP|AV|CA|CT|CM|CV|GK|SK|MK|CL|MF|AL|SL|EK|AB|MA)[A-Za-z0-9_]+$/.test(n)) return 0; const a = calloc(16); if (!/^kCMTime/.test(n)) wp(a, kstr(n).p); return a; };
const isConst = n => /(Key|Notification|Mode|Name|Domain|Exception|Identifier|Attribute|Type\w*|Encoding|Error|Info|Orientation|Class\w*|^kSec\w+|^kCA\w+|^kUTType\w+|^AV\w+|^NSFile\w+|^NSURL\w+|^NSLocale\w+|^kCFStream\w+|^kCG\w+|^NS\w+Calendar|^UI\w+(Trait|Attributes|Launch)\w*|^kEAGL\w+|^kReachab\w+)$/.test(n) && !/^(kCFType|UIImage\w*Rep|NSStringFrom|kCFAllocator)/.test(n);

// ---------- loading guest classes from the binary
// Foundation's class clusters answer with private concrete subclasses, so an app category cannot override their built-in methods.
const CLUSTER = /^NS(Mutable)?(Dictionary|Array|String|Data|Set|AttributedString)$|^NS(Number|Date|Value)$/;
export function loadImage(img) {
  if (Sy.A64) return loadImage64(img);
  cfs = get2('__CFConstantStringClassReference'); blkS = get2('_NSConcreteStackBlock'); blkG = get2('_NSConcreteGlobalBlock'); blkM = get2('_NSConcreteMallocBlock');
  const list = n => { const s = Object.entries(img.sects).find(([k]) => k.endsWith(',' + n))?.[1], o = []; if (s) for (let i = 0; i < s.size; i += 4) o.push(r32(s.addr + i)); return o; };
  const refs = Object.entries(img.sects).filter(([k]) => /,(__objc_selrefs|__message_refs)$/.test(k)); for (const [, s] of refs) for (let i = 0; i < s.size; i += 4) w32(s.addr + i, sel(cstr(r32(s.addr + i))));
  for (const p of list('__objc_protolist')) protos.set(cstr(r32(p + 4)), p);
  const L = list('__objc_classlist'), load = [];
  const methods = (c, l) => { if (!l) return; const es = r32(l) & ~3, n = r32(l + 4); for (let i = 0, p = l + 8; i < n; i++, p += es) { const s = sel(cstr(r32(p))); c.m.set(s, { imp: r32(p + 8), types: cstr(r32(p + 4)), sel: s, name: selName(s) }); } };
  const plist = (c, l) => { if (l) for (let i = 0; i < r32(l); i++) c.protos.push(r32(l + 4 + i * 4)); }, prop = (c, l) => { if (l) for (let i = 0; i < r32(l + 4); i++) { const p = l + 8 + i * r32(l); c.props.set(cstr(r32(p)), p); } };
  const done = new Set(), todo = new Set(L);
  const realize = a => {
    if (byAddr.has(a)) return byAddr.get(a); const ma = r32(a), sa = r32(a + 4), ro = r32(a + 16) & ~3, mro = r32(ma + 16) & ~3; let sup = null; if (sa) { sup = byAddr.get(sa) || (todo.has(sa) ? realize(sa) : null); if (!sup) throw new Error('Не найден суперкласс для ' + cstr(r32(ro + 16))); }
    const name = cstr(r32(ro + 16)), meta = new Cls(name, sup ? sup.metaCls : null, ma, true), c = new Cls(name, sup, a, false); c.metaCls = meta; meta.inst = c; if (!sup) meta.sup = c;
    let st = r32(ro + 4), sz = r32(ro + 8); const iv = r32(ro + 28), dl = Math.max(0, (sup ? sup.size : 0) - st); c.ivars = new Map();
    if (iv) for (let i = 0; i < r32(iv + 4); i++) { const p = iv + 8 + i * r32(iv); if (r32(p)) { if (dl) w32(r32(p), r32(r32(p)) + (dl + 3 & -4)); c.ivars.set(cstr(r32(p + 4)), p); } }
    c.size = sz + (dl + 3 & -4); methods(c, r32(ro + 20)); methods(meta, r32(mro + 20)); plist(c, r32(ro + 24)); prop(c, r32(ro + 36)); classes.set(name, c);
    const cx = c.m.get(sel('.cxx_destruct')); if (cx) c.cxx = cx.imp; load.push(c); return c;
  };
  for (const a of L) realize(a);
  const cats = []; for (const p of list('__objc_catlist')) { const c = byAddr.get(r32(p + 4)); if (!c) continue; const lm = r32(p + 12), before = c.metaCls.m.get(sel('load')); const keepM = CLUSTER.test(c.name) && c.host ? new Map(c.m) : null; methods(c, r32(p + 8)); if (keepM) { flushC(c); for (const s of [...c.m.keys()]) { if (c.m.get(s) === keepM.get(s)) continue; let o = keepM.get(s), k = c.sup; while (!o && k && k.name !== 'NSObject') { o = k.m.get(s); k = k.sup; } if (o && o.js) keepM.has(s) ? c.m.set(s, o) : c.m.delete(s); } } if (lm) { const t = new Cls('x', null, -p, true); methods(t, lm); byAddr.delete(-p); const ld = t.m.get(sel('load')); if (ld) { t.m.delete(sel('load')); cats.push([c, ld]); } for (const [s, m] of t.m) c.metaCls.m.set(s, m); } plist(c, r32(p + 16)); prop(c, r32(p + 20)); flushC(c); flushC(c.metaCls); }
  for (const c of byAddr.values()) c.cache.clear();
  for (const c of load) { const m = c.metaCls.m.get(sel('load')); if (m) inPool(() => callRaw(m.imp, [c.p, m.sel])); } for (const [c, m] of cats) inPool(() => callRaw(m.imp, [c.p, m.sel]));
}
// Relative method lists, 64-bit class layouts, and object literals the compiler emits as constants.
const literals = new Map();
const late = new Set(); // classes whose layout the Swift runtime completes when they are first needed
export function finishLate() { for (const a of [...late]) if (late.delete(a) && !byAddr.has(a)) { const ro = rp(a + 32) & ~7; callRaw(rp(ro + 72), [a, 0]); if (!byAddr.has(a)) realize64(a, []); } }
const lateOne = a => { if (late.delete(a)) { callRaw(rp((rp(a + 32) & ~7) + 72), [a, 0]); return byAddr.get(a) || realize64(a, []); } return null; };
const methods = (c, l) => { if (!l) return; const f = r32(l), n = r32(l + 4), rel = f & 0x80000000, es = f & 0xfffc; for (let i = 0, p = l + 8; i < n; i++, p += es) { const nm = rel ? rp(p + r32(p)) : rp(p), ty = rel ? p + 4 + r32(p + 4) : rp(p + 8), im = rel ? p + 8 + r32(p + 8) : rp(p + 16), s = canon(nm); c.m.set(s, { imp: im, types: cstr(ty), sel: s, name: selName(s) }); } };
const plist = (c, l) => { if (l) for (let i = 0; i < r32(l); i++) c.protos.push(rp(l + 8 + i * 8)); }, prop = (c, l) => { if (l) for (let i = 0; i < r32(l + 4); i++) { const p = l + 8 + i * r32(l); c.props.set(cstr(rp(p)), p); } };
// Apps that also support iOS 11 mark Swift classes in the old way (bit 0); the system changes the mark to bit 1 when it loads them
const oldSwift = a => { const d = rp(a + 32); if ((d & 3) === 1 && !(r32(a + 40) & 1)) wp(a + 32, d ^ 3); };
export function realize64(a, load) {
  const P = 8; if (byAddr.has(a)) return byAddr.get(a); if (a >= 0x1000 && a <= 0x1f000000) oldSwift(a); if (a < 0x1000 || a > 0x1f000000) throw new Error('Неверный адрес класса 0x' + (a >>> 0).toString(16) + ' после ' + [...byAddr.values()].pop().name + ' ' + (Sy.cpu.hostNames?.[a - 0x1f000000 >> 2] || '')); const ma = rp(a), sa = rp(a + P), ro = rp(a + 4 * P) & ~7, mro = rp(ma + 4 * P) & ~7, name = cstr(rp(ro + 24)); let sup = null; if (sa) { sup = byAddr.get(sa) || lateOne(sa) || realize64(sa, load); if (!sup) throw new Error('Не найден суперкласс для ' + name); }
  const meta = new Cls(name, sup ? sup.metaCls : null, ma, true), c = new Cls(name, sup, a, false); c.metaCls = meta; meta.inst = c; if (!sup) meta.sup = c;
  const st = r32(ro + 4), iv = rp(ro + 48), dl = Math.max(0, (sup ? sup.size : 0) - st) + 7 & -8; c.ivars = new Map(); if (iv) for (let i = 0; i < r32(iv + 4); i++) { const p = iv + 8 + i * r32(iv), o = rp(p); if (o) { if (dl) w32(o, r32(o) + dl); c.ivars.set(cstr(rp(p + P)), p); } }
  c.size = r32(ro + 8) + dl; methods(c, rp(ro + 32)); methods(meta, rp(mro + 32)); plist(c, rp(ro + 40)); prop(c, rp(ro + 64)); classes.set(name, c); const cx = c.m.get(sel('.cxx_destruct')); if (cx) c.cxx = cx.imp; load.push(c); return c;
}
function loadImage64(img) {
  images.push(img); const P = 8;
  cfs = get2('__CFConstantStringClassReference'); blkS = get2('_NSConcreteStackBlock'); blkG = get2('_NSConcreteGlobalBlock'); blkM = get2('_NSConcreteMallocBlock');
  const list = n => { const o = []; for (const [k, s] of Object.entries(img.sects)) if (k.endsWith(',' + n)) for (let i = 0; i < s.size; i += P) o.push(rp(s.addr + i)); return o; };
  for (const [k, s] of Object.entries(img.sects)) if (k.endsWith(',__objc_selrefs')) for (let i = 0; i < s.size; i += P) wp(s.addr + i, sel(cstr(rp(s.addr + i))));
  for (const p of list('__objc_protolist')) protos.set(cstr(rp(p + P)), p);
  const L = [...list('__objc_classlist')], load = [], todo = new Set(L);
  const realize = a => { oldSwift(a); if (rp(a + 4 * P) & ~7 && r32(rp(a + 4 * P) & ~7) & 64 && !byAddr.has(a)) { late.add(a); return null; } return realize64(a, load); };
  for (const a of L) realize(a); const cats = [];
  for (const p of [...list('__objc_catlist'), ...list('__objc_catlist2')]) { const c = byAddr.get(rp(p + P)); if (!c) continue; const keepM = CLUSTER.test(c.name) && c.host ? new Map(c.m) : null; methods(c, rp(p + 2 * P)); if (keepM) { flushC(c); for (const s of [...c.m.keys()]) { if (c.m.get(s) === keepM.get(s)) continue; let o = keepM.get(s), k = c.sup; while (!o && k && k.name !== 'NSObject') { o = k.m.get(s); k = k.sup; } if (o && o.js) keepM.has(s) ? c.m.set(s, o) : c.m.delete(s); } }
    const t = new Map(); methods({ m: t }, rp(p + 3 * P)); const ld = t.get(sel('load')); if (ld) { t.delete(sel('load')); cats.push([c, ld]); } for (const [s, m] of t) c.metaCls.m.set(s, m); plist(c, rp(p + 4 * P)); prop(c, rp(p + 5 * P)); }
  const lit = (n, f) => { const c = Sy.local.get('_OBJC_CLASS_$_' + n) || get2('OBJC_CLASS_$_' + n); const k = byAddr.get(c); if (k) k.lit = 1; literals.set(c, a => { const o = f(a); o.rc = 1e9; objs.set(a, o); return o; }); };
  const mkl = (a, c, x) => Object.assign(new Obj(a, classes.get(c)), x); if (hooks.number) {
    lit('NSConstantIntegerNumber', a => hooks.number(a, r64_(a + 16), cstr(rp(a + 8)))); lit('NSConstantDoubleNumber', a => hooks.number(a, Sy.rd(a + 8), 'd')); lit('NSConstantFloatNumber', a => hooks.number(a, Sy.rf(a + 8), 'f'));
    lit('NSConstantArray', a => mkl(a, '__NSArrayI', { a: Array.from({ length: r32(a + 8) }, (_, i) => get(rp(rp(a + 16) + i * 8))) })); lit('NSConstantDictionary', a => hooks.dictAt(a, Array.from({ length: r32(a + 16) }, (_, i) => [get(rp(rp(a + 24) + i * 8)), get(rp(rp(a + 32) + i * 8))]))); }
  for (const c of byAddr.values()) c.cache.clear();
  for (const c of load) { const m = c.metaCls.m.get(sel('load')); if (m) inPool(() => callRaw(m.imp, [c.p, m.sel])); } for (const [c, m] of cats) inPool(() => callRaw(m.imp, [c.p, m.sel]));
}
const r64_ = a => { const v = Sy.r64(a); return v >= -9007199254740991n && v <= 9007199254740991n ? Number(v) : v; };
const get2 = n => Sy.resolve('_' + n);

export function initObjC() {
  for (const n of ['__CFConstantStringClassReference', '_NSConcreteStackBlock', '_NSConcreteGlobalBlock', '_NSConcreteMallocBlock']) defData(n, calloc(128));
  const no = { };
  cls('NSObject', null, {
    init: s => s, 'dealloc|v': destroy, finalize: () => null, retain: s => retain(s), 'release|v': s => release(s), autorelease: s => autorelease(s), 'retainCount|i': s => s.rc, self: s => s, class: s => s instanceof Cls ? s : s.c, superclass: s => (s instanceof Cls ? s : s.c).sup, zone: () => 0, 'isProxy|b': () => 0,
    'isKindOfClass:|bo': (s, c) => +(s instanceof Cls ? (s.metaCls || s).is(c) : !!c && s.c.is(c)), 'isMemberOfClass:|bo': (s, c) => +(s.c === c), 'isEqual:|bo': (s, o) => +(s === o), 'hash|i': s => s.p >>> 4, 'respondsToSelector:|bi': (s, n) => +!!(n && clsRec(s).find(canon(n))), 'conformsToProtocol:|bi': (s, p) => Sy.local && confs(s instanceof Cls ? s : s.c, p),
    description: s => s instanceof Cls ? s.name : `<${s.c.name}: 0x${s.p.toString(16)}>`, debugDescription: s => send(s, 'description'), copy: s => send(s, 'copyWithZone:', 0), mutableCopy: s => send(s, 'mutableCopyWithZone:', 0), 'copyWithZone:': s => { if (s instanceof Cls) return s; return raise('NSInvalidArgumentException', `-[${s.c.name} copyWithZone:]: unrecognized selector`); },
    'performSelector:|ii': (s, a) => tail(s, a, []), 'performSelector:withObject:|iii': (s, a, x) => tail(s, a, [x]), 'performSelector:withObject:withObject:|iiii': (s, a, x, y) => tail(s, a, [x, y]), 'methodForSelector:|ii': (s, a) => impOf(clsRec(s).find(canon(a))), 'doesNotRecognizeSelector:|vi': (s, a) => unknown(s, clsRec(s), selName(canon(a))),
    'methodSignatureForSelector:|oi': (s, a) => sigOf(clsRec(s).find(canon(a))), 'forwardInvocation:': (s, i) => unknown(s, clsRec(s), '?'), 'forwardingTargetForSelector:': () => null, 'awakeFromNib|v': () => {}, 'encodeWithCoder:|vo': () => {},
  }, { alloc: c => alloc(c), 'allocWithZone:': c => alloc(c), new: c => send(send(c, 'alloc'), 'init'), 'initialize|v': () => {}, 'load|v': () => {}, class: c => c, superclass: c => c.sup, 'isSubclassOfClass:|bo': (c, k) => +c.is(k), 'instancesRespondToSelector:|bi': (c, s) => +!!c.find(canon(s)), 'instanceMethodForSelector:|ii': (c, s) => impOf(c.find(canon(s))), 'instanceMethodSignatureForSelector:|oi': (c, s) => sigOf(c.find(canon(s))), 'conformsToProtocol:|bi': (c, p) => confs(c, p), 'resolveInstanceMethod:|bi': () => 0, 'resolveClassMethod:|bi': () => 0, retain: s => s, 'release|v': () => {}, autorelease: s => s, 'retainCount|i': () => 1e9, 'hash|i': s => s.p, 'isEqual:|bo': (a, b) => +(a === b), 'copyWithZone:': s => s, copy: s => s, description: s => s.name, 'setVersion:|vi': () => {}, 'cancelPreviousPerformRequestsWithTarget:|vo': () => {} });
  cls('NSProxy', 'NSObject'); cls('NSBlock', 'NSObject', { copy: s => copyBlock(s), 'copyWithZone:': s => copyBlock(s), retain: s => copyBlock(s) });
  cls('NSString', 'NSObject'); cls('__NSCFString', 'NSString'); cls('NSMutableString', '__NSCFString'); cls('NSArray', 'NSObject'); cls('__NSArrayI', 'NSArray'); cls('NSMutableArray', '__NSArrayI'); cls('NSException', 'NSObject');
}
const CP = 'NSCopying NSMutableCopying NSSecureCoding NSCoding', HOSTP = { NSObject: 'NSObject', NSString: CP, NSArray: CP + ' NSFastEnumeration', NSDictionary: CP + ' NSFastEnumeration', NSSet: CP + ' NSFastEnumeration', NSData: CP, NSNumber: CP, NSValue: CP, NSDate: CP, NSURL: CP, NSUUID: CP, NSError: CP, NSIndexPath: CP, NSNull: CP, NSAttributedString: CP, NSIndexSet: CP, NSURLRequest: CP, NSLocale: CP, NSCharacterSet: CP, UIView: 'NSCoding UIAppearance UIAppearanceContainer UICoordinateSpace', UIColor: CP, UIFont: 'NSCopying', UIImage: 'NSSecureCoding NSCoding' };
export const reparent = (c, s) => { const go = (k, n) => { if (k.sup) k.sup.subs = k.sup.subs.filter(x => x !== k); k.sup = n; n.subs.push(k); wp(k.p + Sy.PS, n.p); }; go(c, s); go(c.metaCls, s.metaCls); const wipe = k => { k.prim = undefined; k.dtors = undefined; k.subs.forEach(wipe); }; wipe(c); flushC(c); flushC(c.metaCls); };
export const confs = (c, p) => { const pn = cstr(rp(p + Sy.PS)); for (let k = c; k; k = k.sup) if (k.host && HOSTP[k.name]?.split(' ').includes(pn) || k.protos.some(q => q === p || cstr(rp(q + Sy.PS)) === cstr(rp(p + Sy.PS)))) return 1; return 0; };
const sigOf = m => { if (!m) return null; const s = mk('NSMethodSignature'); s.t = m.js ? [m.ret, 'o', 'i', ...m.args] : typed(m); return s; };
// performSelector: tail-calls so return values of any word type survive
function tail(s, a, x) { const m = clsRec(s).find(canon(a)); if (!m) return unknown(s, clsRec(s), selName(canon(a))); if (m.js) { const w = [...x]; return ptr(m.js(s, ...m.args.split('').map(t => t === 'o' ? get(w.shift() || 0) : w.shift() || 0))); } regs(ptr(s), canon(a), x[0] || 0, x[1] || 0); jmp(m.imp); cpu.raw = 1; return 0; }
export const perform = (t, s, ...x) => { if (typeof s === 'string') s = sel(s); const m = clsRec(t)?.find(canon(s)); if (!m) return unknown(t, clsRec(t), selName(canon(s))); if (m.js) return m.js(t, ...x); const k = typed(m).slice(3); return callGuest(m.imp, ['n', 'n', ...x.map((_, i) => k[i] && k[i] !== 'v' ? k[i] : 'n')], [ptr(t), canon(s), ...x], typed(m)[0]); };
export { canon, copyBlock };
// Class by the name an app may use: Swift classes are registered mangled (_TtC5Sileo4Name) but asked for as Sileo.Name
export const byName = n => { const c = classes.get(n); if (c || !n || !n.includes('.')) return c || null; const w = n.split('.'); return classes.get('_Tt' + 'C'.repeat(w.length - 1) + w.map(x => new TextEncoder().encode(x).length + x).join('')) || null; };
