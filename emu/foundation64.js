// Foundation where 64-bit programs differ: 64-bit integers, invocations, and literals stored in the executable.
import * as Sy from './sys.js'; import * as O from './objc.js'; import * as Fd from './foundation.js';
const { cls, get, ptr, canon, retain, mk, raise, selName, S, classes, objs, hooks: _h } = { ...O, hooks: 0 }, { hooks } = Sy;
const small = v => v >= -9007199254740991n && v <= 9007199254740991n ? Number(v) : v, big = n => typeof n === 'bigint' ? n : BigInt(Math.trunc(Number.isFinite(+n) ? Math.max(-9.223372036854775e18, Math.min(1.8446744073709552e19, +n)) : 0));
const sint = s => { const m = /^\s*[-+]?\d+/.exec(s || ''); let v = m ? BigInt(m[0].trim().replace('+', '')) : 0n; const M = (1n << 63n) - 1n; return v > M ? M : v < -M ? -M - 1n : v; };
export function initFoundation64() {
  const num = v => Fd.num(small(v), 'l'), im = {}, cm = {};
  for (const [k, u] of [['Integer', 0], ['UnsignedInteger', 1], ['Long', 0], ['UnsignedLong', 1], ['LongLong', 0], ['UnsignedLongLong', 1]]) { const t = u ? 'L' : 'l', g = k[0].toLowerCase() + k.slice(1) + 'Value|' + t; im[g] = s => big(s.n ?? 0); im[`initWith${k}:|o${t}`] = (s, v) => { s.n = small(v); s.t = 'l'; return s; }; cm[`numberWith${k}:|o${t}`] = (c, v) => num(v); }
  cls('NSNumber', null, im, cm); if (classes.get('__NSCFNumber')) cls('__NSCFNumber', null, Object.fromEntries(Object.entries(im).filter(([k]) => !k.startsWith('init'))));
  cls('NSString', null, { 'integerValue|l': s => sint(S(s)), 'longLongValue|l': s => sint(S(s)) }); if (classes.get('__NSCFString').m.has(O.sel('integerValue'))) cls('__NSCFString', null, { 'integerValue|l': s => sint(S(s)), 'longLongValue|l': s => sint(S(s)) });
  cls('NSUserDefaults', null, { 'setInteger:forKey:|vlo': (s, v, k) => O.send(s, 'setObject:forKey:', num(v), k), 'integerForKey:|lo': (s, k) => { const v = O.send(s, 'objectForKey:', k); return v ? v.n !== undefined ? big(v.n) : sint(S(v)) : 0n; } });
  cls('NSCoder', 'NSObject'); 
  for (const [n, v] of [['__kCFBooleanTrue', 1], ['__kCFBooleanFalse', 0]]) Sy.defData(n, () => ptr(Fd.bool(v))); for (const [n, f] of [['__NSArray0__struct', () => O.arr([])], ['__NSDictionary0__struct', () => Fd.dict([])]]) Sy.defData(n, () => { const o = retain(f()); o.rc = 1e9; return o.p; });
  Sy.defs({ '_NSDictionaryOfVariableBindings|ooo.': (k, a, va) => { const n = S(k).split(',').map(x => x.trim()), l = [[n[0], a]]; for (let i = 1; i < n.length; i++) l.push([n[i], get(va.w())]); return Fd.dict(l.filter(e => e[1])); }, objc_terminate: () => { throw new Error('objc_terminate'); } });
  hooks.number = (a, v, t) => Object.assign(new O.Obj(a, classes.get('__NSCFNumber')), { n: v, t: t === 'd' || t === 'f' ? t : 'l' });
  hooks.dictAt = (a, l) => { const d = Fd.dict(l), o = new O.Obj(a, d.c); for (const k of Object.keys(d)) if (!['p', 'c', 'rc'].includes(k)) o[k] = d[k]; d.m = new Map(); return o; };
  // invocations keep decoded values
  const inv = (s, t) => { if (!t) return; s.v[0] = ptr(t); const m = O.clsRec(t).find(canon(s.v[1])); if (!m) raise('NSInvalidArgumentException', 'NSInvocation: unrecognized selector ' + selName(s.v[1])); s.rv = Sy.callGuest(O.impOf(m), s.t.slice(1), s.v, s.t[0] === 'o' ? 'n' : s.t[0]); }, at = (s, i) => s.t[i + 1] === 'o' ? 'n' : s.t[i + 1];
  const zero = t => t === 'P' || t === 'N' ? [0, 0] : t === 'R' ? [0, 0, 0, 0] : t === 'A' ? [1, 0, 0, 1, 0, 0] : t === 'T' ? new Array(16).fill(0) : 0;
  cls('NSInvocation', null, { 'setTarget:|vo': (s, t) => { s.v[0] = ptr(t); }, target: s => get(s.v[0]), 'setSelector:|vn': (s, k) => { s.v[1] = canon(k); }, 'selector|n': s => s.v[1], 'setArgument:atIndex:|vni': (s, p, i) => { s.v[i] = Sy.readT(at(s, i), p); }, 'getArgument:atIndex:|vni': (s, p, i) => Sy.writeT(at(s, i), p, s.v[i]), 'invoke|v': s => inv(s, get(s.v[0])), 'invokeWithTarget:|vo': inv,
    'getReturnValue:|vn': (s, p) => { if (s.t[0] !== 'v') Sy.writeT(at(s, -1), p, s.rv ?? 0); }, 'setReturnValue:|vn': (s, p) => { s.rv = Sy.readT(at(s, -1), p); }, 'retainArguments|v': s => { if (s.ra) return; s.ra = 1; s.t.slice(1).forEach((t, i) => { if (t === 'o' && i !== 1) { const o = get(s.v[i]); if (o instanceof O.Obj) (s.held ||= []).push(retain(o)); } }); } }, { 'invocationWithMethodSignature:': (c, g) => { const s = mk('NSInvocation'); s.t = g.t; s.v = g.t.slice(1).map(zero); return s; } });
}
