// Programs written in Swift. The Swift runtime itself (web/swift/*.dylib, ARM64 code) runs in the emulator like the app does;
// this file finds which libraries an app needs, places them in memory, and gives them the parts of dyld and libobjc they ask for.
import * as Sy from './sys.js'; import * as O from './objc.js'; import * as Fd from './foundation.js'; import { map64, alt } from './macho64.js'; import { extent } from './slice.js';
const { fs, rp, wp, r32, w32, U8, cstr, istr, calloc, malloc, defs, defData, local, callRaw } = Sy, dec = new TextDecoder();
const base = p => p.split('/').pop();
// names of the libraries a 64-bit image links to
export function needs(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), o = []; if (v.getUint32(0, true) !== 0xfeedfacf) return o; let q = 32;
  for (let n = v.getUint32(16, true); n--; q += v.getUint32(q + 4, true)) if ([12, 0x18, 0x1f].includes(v.getUint32(q, true) & 0x7fffffff)) { let e = q + v.getUint32(q + 8, true), z = e; while (b[z]) z++; o.push(dec.decode(b.subarray(e, z))); }
  return o;
}
const isSwift = l => /\/(libswift\w*\.dylib|SwiftUI|SwiftUICore|Combine)$/.test(l);
let have = null; const cache = new Map();
// Swift parts of Apple's libraries that the open runtime lacks (swiftui/shims): loaded after the library they add to
const adds = { Foundation: 'Foundatiox', 'libswiftDispatch.dylib': 'Dispatcx', UniformTypeIdentifiers: 'UniformTypeIdentifierz', 'libswiftUniformTypeIdentifiers.dylib': 'UniformTypeIdentifierz', 'libswiftos.dylib': 'ox', UIKit: 'UIKix', DeveloperToolsSupport: 'DeveloperToolsSupporz', _MapKit_SwiftUI: '_MapKiz_SwiftUI' };
async function read(f) { if (self.headless) { const n = await import('node:' + 'fs'); return new Uint8Array(n.readFileSync(new URL('../swift/' + f, import.meta.url))); } const r = await fetch(new URL('../swift/' + f, import.meta.url)); if (!r.ok) throw new Error(`Нет библиотеки ${f} (${r.status})`); return new Uint8Array(await r.arrayBuffer()); }
const ours = async n => { have ||= JSON.parse(dec.decode(await read('list.json'))); if (!have[n]) return null; if (!cache.has(n)) cache.set(n, await read(have[n])); return cache.get(n); };
// Every library in the order it has to be set up; the app comes last. null: the app does without any of this.
export async function plan(main, bundle, pick) {
  const L = [], seen = new Set(), want = new Set(); let swift = 0;
  const dirs = [bundle], own = n => { const m = /([^/]+\.framework\/[^/]+|[^/]+\.dylib)$/.exec(n); const p = m && dirs.flatMap(d => [`${d}/Frameworks/${m[1]}`, `${d}/${base(n)}`]).find(p => fs.read(p)); if (p) { const d = p.slice(0, p.lastIndexOf('/')); if (!dirs.includes(d)) dirs.push(d); } return p ? fs.read(p) : null; };
  const visit = async (n, b) => { if (seen.has(base(n))) return; seen.add(base(n)); let r = b; if (!r) { r = await ours(base(n)); if (!r && !isSwift(n) && /^@/.test(n)) { r = own(n); if (r) r = pick(r).bytes; } } if (!r) return; for (const d of needs(r)) { if (isSwift(d)) swift = 1; await visit(d); const x = adds[base(d)]; if (x && (n === ':main' || n[0] === '@')) want.add(x); } if (swift && (n === ':main' || n[0] === '@')) for (const x of want) await visit('/shim:' + x); L.push({ n, b: r }); };
  await visit(':main', main); return swift || L.length > 1 ? L : null;
}
// A type built from types that are not here (say, a map view): the app gets the empty type and goes on
function wrapTypes() {
  const o = {}, N = ['swift_getTypeByMangledNameInContext', 'swift_getTypeByMangledNameInContext2', 'swift_getTypeByMangledNameInContextInMetadataState', 'swift_getTypeByMangledNameInContextInMetadataState2']; let told = 0;
  for (const n of N) { const f = local.get('_' + n); if (f) o['alt_' + n + '|iiiiii'] = (a, b, c, d, e) => { const r = callRaw(f, [a, b, c, d, e])[0]; if (r) return r; if (told++ < 20) Sy.out.warn('Нет типа, из которого собран ' + where(/State/.test(n) ? b : a)); return local.get('_$sytN'); }; }
  defs(o); for (const n of N) if (local.has('_' + n)) alt.set('_' + n, Sy.resolve('_alt_' + n));
}
let imgs = []; const adders = [];
export function place(L) { let a = Sy.PLO; for (const l of L) { l.at = a; a = a + extent(l.b) + 0x3fff & -0x4000; } return a; }
export function loadAll(L) {
  imgs = L.map(l => { const i = map64(l.b, l.at); i.name = l.n; i.weak0 = l.n !== ':main'; return i; }); if (local.has('_swift_getTypeByMangledNameInContext2')) wrapTypes(); for (const i of imgs) i.link();
  O.nat.retain = p => { callRaw(local.get('_swift_retain'), [p]); }; O.nat.release = p => { callRaw(local.get('_swift_release'), [p]); };
  return imgs;
}
const at = a => imgs.find(i => a >= i.base && a < i.end); export const where = a => { const i = at(a); return i ? `${i.name === ':main' ? 'app' : base(i.name).replace('shim:', '')}+${(a - i.base).toString(16)}` : a.toString(16); };
export function initSwift(info) {
  Sy.hooks.inImage = a => !!at(a);
  Sy.hooks.dictMap = l => { const d = Fd.dict(l), m = d.m; d.m = new Map(); return m; };
  const rec = a => O.byAddr.get(a);
  defs({
    _dyld_register_func_for_add_image: f => { adders.push(f); for (const i of imgs) callRaw(f, [i.base, 0]); return 0; }, 'objc_addLoadImageFunc|vi': f => { adders.push(f); for (const i of imgs) callRaw(f, [i.base]); },
    getsectiondata: (h, g, s, n) => { const i = imgs.find(i => i.base === h), x = i && i.sects[`${cstr(g)},${cstr(s)}`]; wp(n, x ? x.size : 0); return x ? x.addr : 0; },
    _dyld_image_count: () => imgs.length, _dyld_get_image_header: i => imgs[i]?.base || 0, _dyld_get_image_vmaddr_slide: () => 0, _dyld_get_image_name: i => istr(imgs[i]?.name === ':main' ? info.exe : imgs[i]?.name || ''), _NSGetMachExecuteHeader: () => imgs[imgs.length - 1].base,
    dladdr: (a, p) => { const i = at(a); if (!i) return 0; wp(p, istr(i.name === ':main' ? info.exe : i.name)); wp(p + 8, i.base); wp(p + 16, 0); wp(p + 24, 0); return 1; }, class_getImageName: c => istr(at(c)?.name === ':main' ? info.exe : at(c)?.name || '/System/Library/Frameworks/Foundation.framework/Foundation'),
    dyld_program_sdk_at_least: () => 1, dyld_get_program_sdk_version: () => 0x120000, dyld_get_active_platform: () => 2,
    _objc_realizeClassFromSwift: c => { O.realize64(c, []); return c; }, objc_readClassPair: c => { O.realize64(c, []); return c; }, '_objc_setClassCopyFixupHandler|vi': () => { }, 'objc_setHook_getClass|vii': (f, o) => { hook.cls = f; if (o) wp(o, noHook); }, 'objc_setHook_getImageName|vii': (f, o) => { if (o) wp(o, noHook); }, 'objc_setHook_lazyClassNamer|vii': (f, o) => { if (o) wp(o, noHook); },
    _objc_isTaggedPointer: () => 0, objc_loadClassref: p => { const v = rp(p); return v & 1 ? callRaw(rp((v & ~3) + 8), [v & ~3, 0])[0] : v; },
    object_dispose: a => { const o = O.get(a); if (o instanceof O.Obj && !o.nat) O.send(o, 'dealloc'); return 0; }, objc_destructInstance: a => a, objc_constructInstance: (c, p) => { wp(p, c); return p; }, _objc_rootAutorelease: a => { O.autorelease(O.get(a)); return a; }, _objc_rootRetain: a => { O.retain(O.get(a)); return a; }, '_objc_rootRelease|vi': a => O.release(O.get(a)),
    'protocol_conformsToProtocol|iii': (p, q) => { const n = x => cstr(rp(x + 8)), t = n(q), go = x => n(x) === t || (rp(x + 16) ? Array.from({ length: r32(rp(x + 16)) }, (_, i) => rp(rp(x + 16) + 8 + i * 8)).some(go) : false); return +go(p); }, protocol_isEqual: (a, b) => +(a === b || cstr(rp(a + 8)) === cstr(rp(b + 8))),
    'objc_getClass|is': n => { const c = O.classes.get(n); if (c) return c.p; if (!hook.cls || hook.busy) return 0; hook.busy = 1; const o = calloc(8); try { return callRaw(hook.cls, [istr(n), o])[0] & 1 ? rp(o) : 0; } finally { hook.busy = 0; Sy.free(o); } },
    // system calls and C library functions only Swift code asks for
    voucher_adopt: () => 0, voucher_copy: () => 0, 'os_release|vi': a => { a && O.release(O.get(a)); }, os_retain: a => { a && O.retain(O.get(a)); return a; }, malloc_type_malloc: n => malloc(n), malloc_type_calloc: (n, k) => calloc(n * k), malloc_type_realloc: (p, n) => Sy.realloc(p, n), malloc_type_posix_memalign: (p, a, n) => { const k = malloc(n + a); wp(p, k + a - 1 & -a); return 0; }, malloc_good_size: n => n + 15 & -16,
    '_os_crash|vi': m => { throw new Error('Swift: ' + cstr(m)); }, abort_report_np: f => { throw new Error('Swift: ' + cstr(f)); }, pthread_key_init_np: () => 0, 'pthread_rwlock_tryrdlock': () => 0, pthread_rwlock_trywrlock: () => 0, backtrace: () => 0, backtrace_async: () => 0, 'asl_log|i': () => 0, issetugid: () => 0, thread_info: () => 0,
  });
  for (const [n, v] of [['objc_debug_isa_class_mask', 0x0ffffff8], ['objc_debug_taggedpointer_mask', 0], ['objc_debug_swift_stable_abi_bit', 2]]) { const a = calloc(8); w32(a, v); if (n === 'objc_debug_isa_class_mask') { w32(a, -8); w32(a + 4, 0x7fff); } defData(n, a); }
  defData('_objc_empty_cache', calloc(32)); const nohk = Sy.hostFn('nohook', () => { Sy.setReg(0, 0); }); noHook = nohk;
  // a type from a library that is not here: the app gets the empty type and goes on, only what needs that type fails
  Sy.resolvers.push(n => { if (!/^\$s.*Ma$/.test(n)) return 0; let told = 0; return Sy.hostFn('?' + n, () => { if (!told) { told = 1; Sy.missing.add(n); Sy.out.warn('Нет типа: ' + n); } Sy.setReg(0, local.get('_$sytN')); Sy.setReg(1, 0); }); });
  Sy.resolvers.push(n => /^_swift_FORCE_LOAD_\$_/.test(n) ? calloc(8) : 0);
}
let noHook = 0; const hook = { cls: 0, busy: 0 };
// after every image is known to the Objective-C runtime
export function start(argv) { for (const i of imgs) { if (i.name === ':main') O.finishLate(); for (const f of i.inits) callRaw(f, [1, argv, argv + 16, argv + 16]); } }
