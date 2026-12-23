// Minimal ZIP reader for IPA files.
export function entries(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('Файл не похож на IPA или APK: это не ZIP-архив.');
  const L = [], td = new TextDecoder(); let p = v.getUint32(e + 16, true); for (let n = v.getUint16(e + 10, true); n-- && v.getUint32(p, true) === 0x02014b50;) { const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true); L.push({ name: td.decode(b.subarray(p + 46, p + 46 + nl)).normalize('NFC'), m: v.getUint16(p + 10, true), cs: v.getUint32(p + 20, true), us: v.getUint32(p + 24, true), off: v.getUint32(p + 42, true) }); p += 46 + nl + xl + cl; } return L;
}
export async function extract(b, e) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), s = e.off + 30 + v.getUint16(e.off + 26, true) + v.getUint16(e.off + 28, true), d = b.subarray(s, s + e.cs); if (e.m === 0) return d.slice(); if (e.m !== 8) throw new Error('Неизвестный метод сжатия в архиве: ' + e.m);
  return new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
