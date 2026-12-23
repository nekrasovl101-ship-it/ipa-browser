// The hooking API jailbreak tweaks link against (MSHookMessageEx, MSHookFunction) and the loader for their libraries.
import { w32, defs, hostFn, resolve, local, calloc, callRaw, cstr, cpu, R, out } from './sys.js'; import { hookCode, HOST, HOST_END } from './cpu.js'; import { byAddr, impOf, addMethod, canon, loadImage, inPool } from './objc.js'; import { load } from './macho.js'; import { pickSlice, extent } from './slice.js';
const jump = a => { R[15] = a & -2; cpu.T = a & 1; };
export function initSubstrate() {
  const msg = (c, s, imp, old) => { const k = byAddr.get(c); if (!k) return; s = canon(s); const m = k.find(s); if (!m) { out.warn(`Твик: у ${k.name} нет метода ${cstr(s)}`); return; } if (old) w32(old, impOf(m)); addMethod(k, s, { imp, types: m.types || '', t: m.t, js: null, args: m.args, ret: m.ret }, m); };
  defs({ 'MSHookMessageEx|viiii': msg, MSHookMessage: (c, s, imp) => { const k = byAddr.get(c), o = k && k.find(canon(s)), a = o ? impOf(o) : 0; msg(c, s, imp, 0); return a; },
    'MSHookFunction|viii': (f, repl, old) => { if (f >= HOST && f < HOST_END) { const i = f - HOST >> 2, g = cpu.host[i]; if (old) w32(old, hostFn('orig ' + cpu.hostNames[i], g)); cpu.host[i] = () => jump(repl); } else { const g = hookCode(f, () => jump(repl)); if (old) w32(old, hostFn('orig', () => { R[15] = f & -2; cpu.T = f & 1; g(); })); } },
    MSGetImageByName: () => 1, MSFindSymbol: (h, n) => { n = cstr(n); return local.get(n) || resolve(n) || 0; }, 'MSHookIvar|iii': () => 0, 'MSHookProcess|bii': () => 0 });
}
export function loadTweak(name, file) {
  const { bytes } = pickSlice(file), n = extent(bytes), a = calloc(n + 8192) + 4095 & -4096, img = load(bytes, a); loadImage(img);
  for (const f of img.inits) inPool(() => callRaw(f, [0, 0, 0, 0])); return img;
}
