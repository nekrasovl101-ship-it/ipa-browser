// Picks a slice of an executable; shared by the page (install) and the worker (launch).
// iOS 11 and later run only 64-bit code, older versions here prefer the 32-bit slice.
export function pickSlice(b, ios = 6) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), m = v.getUint32(0), L = [];
  const add = (o, n) => { const g = v.getUint32(o, true); if (g === 0xfeedface || g === 0xfeedfacf) L.push({ sub: v.getUint32(o + 8, true) & 0xff, cpu: v.getUint32(o + 4, true), o, n }); };
  if (m === 0xcafebabe) for (let i = 0; i < v.getUint32(4); i++) add(v.getUint32(16 + i * 20), v.getUint32(20 + i * 20)); else add(0, b.length);
  const a32 = L.filter(x => x.cpu === 12).sort((a, c) => (c.sub === 9) - (a.sub === 9) || a.sub - c.sub)[0], a64 = L.find(x => x.cpu === 0x100000c && x.sub !== 2);
  const s = ios >= 11 ? a64 : a32 || a64;
  if (!s && a32) throw new Error('В этом IPA только 32-битный код. Начиная с iOS 11 такие приложения не запускаются, выберите версию до iOS 10.');
  if (!s) throw new Error(L.some(x => x.cpu === 0x100000c) ? 'Приложение собрано только для ARM64e, эта разновидность не поддерживается.' : 'В этом IPA нет кода для iPhone (ARMv6, ARMv7 или ARM64).');
  const w = s === a64; let swift = 0, q = s.o + (w ? 32 : 28); for (let n = v.getUint32(s.o + 16, true); n--; q += v.getUint32(q + 4, true)) { const c = v.getUint32(q, true); if (c === 0xc) { let e = q + v.getUint32(q + 8, true), t = ''; while (b[e]) t += String.fromCharCode(b[e++]); if (/\/(libswiftCore\.dylib|SwiftUI)$/.test(t)) swift = 1; } if ((c === 0x21 || c === 0x2c) && v.getUint32(q + 16, true)) throw new Error('Приложение зашифровано App Store (FairPlay). Такой IPA запустить нельзя, нужна незашифрованная сборка.'); }
  return { bytes: b.subarray(s.o, s.o + s.n), wide: w, arch: w ? 'arm64' : s.sub === 6 ? 'armv6' : s.sub === 11 ? 'armv7s' : 'armv7' };
}
// highest address the image occupies, needed before the heap is placed (64-bit images: their size)
export function extent(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), w = v.getUint32(0, true) === 0xfeedfacf; let e = 0, lo = null, q = w ? 32 : 28;
  for (let n = v.getUint32(16, true); n--; q += v.getUint32(q + 4, true)) { const c = v.getUint32(q, true) & 0x7fffffff; if (!w && c === 1) e = Math.max(e, v.getUint32(q + 24, true) + v.getUint32(q + 28, true));
    if (w && c === 0x19) { const a = v.getBigUint64(q + 24, true), z = v.getBigUint64(q + 32, true); if (b[q + 10] === 0x50) continue; if (lo === null) lo = a; e = Math.max(e, Number(a + z - lo)); } } // __PAGEZERO: '__P'
  return e;
}
