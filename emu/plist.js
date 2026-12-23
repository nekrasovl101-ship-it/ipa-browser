// Property lists (XML, binary, old-style .strings) and NIBArchive -> plain JS values.
const td = new TextDecoder();
export class UID { constructor(n) { this.n = n; } }
export class Real { constructor(n) { this.n = n; } }
export function parsePlist(b) {
  if (!b) return null; if (b[0] === 0x62 && b[1] === 0x70) return bin(b);
  let s = b[0] === 0xff && b[1] === 0xfe ? new TextDecoder('utf-16le').decode(b) : b[0] === 0xfe && b[1] === 0xff ? new TextDecoder('utf-16be').decode(b) : td.decode(b); s = s.replace(/^\uFEFF/, '');
  return /^\s*<(\?xml|!DOCTYPE|plist)/.test(s) ? xml(s) : old(s);
}
const ent = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e] ?? m);
export const unb64 = s => Uint8Array.from(atob(s.replace(/[^A-Za-z0-9+/=]/g, '')), c => c.charCodeAt(0));
export const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
function xml(s) {
  const re = /<!--[\s\S]*?-->|<(\/?)(\w+)[^>]*?(\/?)>/g; const st = [[]]; const keys = []; let m;
  while ((m = re.exec(s))) { const [, cl, t, sc] = m; if (!t || t === 'plist') continue; const top = st[st.length - 1];
    if (t === 'dict' || t === 'array') { if (cl) { const v = st.pop(); put(st[st.length - 1], v); } else if (sc) put(top, t === 'dict' ? {} : []); else st.push(t === 'dict' ? {} : []); continue; }
    if (t === 'true' || t === 'false') { put(top, t === 'true'); continue; } if (cl) continue; let v = ''; if (!sc) { const e = s.indexOf('</' + t, re.lastIndex); v = s.slice(re.lastIndex, e); re.lastIndex = s.indexOf('>', e) + 1; }
    const cd = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>/.exec(v); v = cd ? cd[1] : ent(v);
    if (t === 'key') keys[st.length] = v; else put(top, t === 'integer' ? Number(v) : t === 'real' ? new Real(+v) : t === 'data' ? unb64(v) : t === 'date' ? new Date(v) : v); }
  function put(c, v) { if (Array.isArray(c)) c.push(v); else c[keys[st.length]] = v; } return st[0][0];
}
function bin(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), t = b.length - 32, os = b[t + 6], rs = b[t + 7], n = v.getUint32(t + 12), top = v.getUint32(t + 20), tab = v.getUint32(t + 28), memo = [];
  const int = (o, k) => { let r = 0; for (let i = 0; i < k; i++) r = r * 256 + b[o + i]; return r; };
  const ob = i => { if (i in memo) return memo[i]; let o = int(tab + i * os, os); const c = b[o++], h = c >> 4, l = c & 15; let r;
    const len = () => { if (l < 15) return l; const k = 1 << (b[o++] & 15), x = int(o, k); o += k; return x; };
    switch (h) { case 0: r = l === 8 ? false : l === 9 ? true : null; break; case 1: r = l === 3 ? Number(v.getBigInt64(o)) : l > 3 ? Number(v.getBigInt64(o + 8)) : int(o, 1 << l); break; case 2: r = new Real(l === 2 ? v.getFloat32(o) : v.getFloat64(o)); break; case 3: r = new Date((v.getFloat64(o) + 978307200) * 1000); break;
      case 4: { const k = len(); r = b.slice(o, o + k); break; } case 5: { const k = len(); r = ''; for (let i = 0; i < k; i++) r += String.fromCharCode(b[o + i]); break; } case 6: { const k = len(); r = ''; for (let i = 0; i < k; i++) r += String.fromCharCode(v.getUint16(o + i * 2)); break; } case 8: r = new UID(int(o, l + 1)); break;
      case 10: case 12: { const k = len(); memo[i] = r = []; for (let j = 0; j < k; j++) r.push(ob(int(o + j * rs, rs))); break; } case 13: { const k = len(); memo[i] = r = {}; for (let j = 0; j < k; j++) r[ob(int(o + j * rs, rs))] = ob(int(o + (k + j) * rs, rs)); break; } }
    return memo[i] = r; };
  return ob(top);
}
function old(s) { // { a = "b"; } and "a" = "b"; files
  let p = 0; const ws = () => { for (;;) { while (/\s/.test(s[p] || '')) p++; if (s.startsWith('//', p)) p = (s.indexOf('\n', p) + 1) || s.length; else if (s.startsWith('/*', p)) p = s.indexOf('*/', p) + 2; else return; } };
  const tok = () => { ws(); if (s[p] === '"') { let o = ''; p++; while (p < s.length && s[p] !== '"') { if (s[p] === '\\') { const c = s[++p]; if (/[uU]/.test(c)) { o += String.fromCharCode(parseInt(s.slice(p + 1, p + 5), 16)); p += 5; continue; } o += { n: '\n', t: '\t', r: '\r' }[c] ?? c; p++; } else o += s[p++]; } p++; return o; } const m = /^[^\s=;,(){}"]+/.exec(s.slice(p, p + 500)); if (!m) return null; p += m[0].length; return m[0]; };
  const val = () => { ws(); if (s[p] === '{') { p++; const r = dict(); p++; return r; } if (s[p] === '(') { p++; const a = []; for (;;) { ws(); if (s[p] === ')') { p++; return a; } a.push(val()); ws(); if (s[p] === ',') p++; } } if (s[p] === '<') { const e = s.indexOf('>', p), h = s.slice(p + 1, e).replace(/\s/g, ''); p = e + 1; return Uint8Array.from(h.match(/../g) || [], x => parseInt(x, 16)); } return tok(); };
  const dict = () => { const d = {}; for (;;) { ws(); if (p >= s.length || s[p] === '}') return d; const k = tok(); if (k === null) return d; ws(); if (s[p] === '=') { p++; d[k] = val(); } else d[k] = k; ws(); if (s[p] === ';') p++; } };
  ws(); return s[p] === '{' || s[p] === '(' ? val() : dict();
}
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function toXML(v) {
  const w = v => v === null ? '<string></string>' : v === true ? '<true/>' : v === false ? '<false/>' : v instanceof Real ? `<real>${v.n}</real>` : typeof v === 'number' ? Number.isInteger(v) ? `<integer>${v}</integer>` : `<real>${v}</real>` : typeof v === 'string' ? `<string>${esc(v)}</string>` : v instanceof Date ? `<date>${v.toISOString().slice(0, 19)}Z</date>` : v instanceof Uint8Array ? `<data>${b64(v)}</data>` : v instanceof UID ? `<dict><key>CF$UID</key><integer>${v.n}</integer></dict>` : Array.isArray(v) ? `<array>${v.map(w).join('')}</array>` : `<dict>${Object.entries(v).map(([k, x]) => `<key>${esc(k)}</key>${w(x)}`).join('')}</dict>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">${w(v)}</plist>\n`;
}
// Both nib flavours become { objs: [{cls, supers, v: {key: value|UID}}], root }
export function parseNib(b) {
  if (td.decode(b.subarray(0, 10)) !== 'NIBArchive') {
    const p = parsePlist(b), O = p.$objects.map(o => { if (!o || typeof o !== 'object' || Array.isArray(o) || !o.$class) return { raw: o === '$null' ? null : o }; const c = p.$objects[o.$class.n]; const v = { ...o }; delete v.$class; return { cls: c.$classname, supers: c.$classes, v }; }); return { objs: O, top: p.$top };
  }
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), h = i => v.getUint32(10 + i * 4, true); const [, , no, oo, nk, ok, nv, ov, nc, oc] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(h);
  let p; const vi = () => { let r = 0, s = 0, x; do { x = b[p++]; r |= (x & 127) << s; s += 7; } while (!(x & 128)); return r; };
  const keys = [], vals = [], cl = []; p = ok; for (let i = 0; i < nk; i++) { const n = vi(); keys.push(td.decode(b.subarray(p, p + n))); p += n; }
  p = oc; for (let i = 0; i < nc; i++) { const n = vi(), e = vi(); p += e * 4; cl.push(td.decode(b.subarray(p, p + n - 1))); p += n; }
  p = ov; for (let i = 0; i < nv; i++) { const k = keys[vi()], t = b[p++]; let x; switch (t) { case 0: x = v.getInt8(p); p++; break; case 1: x = v.getInt16(p, true); p += 2; break; case 2: x = v.getInt32(p, true); p += 4; break; case 3: x = Number(v.getBigInt64(p, true)); p += 8; break; case 4: x = false; break; case 5: x = true; break; case 6: x = new Real(v.getFloat32(p, true)); p += 4; break; case 7: x = new Real(v.getFloat64(p, true)); p += 8; break; case 8: { const n = vi(); x = b.slice(p, p + n); p += n; break; } case 9: x = null; break; case 10: x = new UID(v.getUint32(p, true)); p += 4; break; } vals.push([k, x]); }
  const O = []; p = oo; for (let i = 0; i < no; i++) { const c = cl[vi()], s = vi(), n = vi(), o = { cls: c, v: {}, list: [] }; for (let j = s; j < s + n; j++) { if (vals[j][0] === 'UINibEncoderEmptyKey') o.list.push(vals[j][1]); else o.v[vals[j][0]] = vals[j][1]; } O.push(o); }
  return { objs: O, root: 0, nib: true };
}
