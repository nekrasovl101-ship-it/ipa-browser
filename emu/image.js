// Synchronous image decoding: inflate, PNG (including Apple's CgBI variant), PVRTC.
export function inflate(src, hint = 0) { // raw deflate
  let out = new Uint8Array(hint || src.length * 4 || 1024), o = 0, p = 0, bb = 0, bc = 0;
  const need = n => { if (o + n > out.length) { const t = new Uint8Array(Math.max(out.length * 2, o + n)); t.set(out); out = t; } };
  const bits = n => { while (bc < n) { bb |= (src[p++] || 0) << bc; bc += 8; } const v = bb & (1 << n) - 1; bb >>>= n; bc -= n; return v; };
  const tree = l => { const c = new Uint16Array(16), of = new Uint16Array(16), s = new Uint16Array(l.length); for (const x of l) c[x]++; c[0] = 0; for (let i = 1; i < 16; i++) of[i] = of[i - 1] + c[i - 1]; l.forEach((x, i) => { if (x) s[of[x]++] = i; }); return { c, s }; };
  const sym = t => { let code = 0, first = 0, idx = 0; for (let i = 1; i < 16; i++) { if (!bc) { bb = src[p++] || 0; bc = 8; } code |= bb & 1; bb >>>= 1; bc--; const n = t.c[i]; if (code - n < first) return t.s[idx + code - first]; idx += n; first = first + n << 1; code <<= 1; } throw new Error('deflate'); };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0], DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  let fin; do {
    fin = bits(1); const t = bits(2); let L, D;
    if (t === 0) { bb = bc = 0; const n = src[p] | src[p + 1] << 8; p += 4; need(n); out.set(src.subarray(p, p + n), o); o += n; p += n; continue; }
    if (t === 1) { L = tree([...Array(288)].map((_, i) => i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)); D = tree(Array(30).fill(5)); }
    else { const hl = bits(5) + 257, hd = bits(5) + 1, hc = bits(4) + 4, cl = Array(19).fill(0); for (let i = 0; i < hc; i++) cl[[16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15][i]] = bits(3); const ct = tree(cl), l = []; while (l.length < hl + hd) { const s = sym(ct); if (s < 16) l.push(s); else { const v = s === 16 ? l[l.length - 1] : 0; for (let n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); n--;) l.push(v); } } L = tree(l.slice(0, hl)); D = tree(l.slice(hl)); }
    for (;;) { const s = sym(L); if (s < 256) { need(1); out[o++] = s; } else if (s === 256) break; else { const n = LB[s - 257] + bits(LE[s - 257]), d0 = sym(D), d = DB[d0] + bits(DE[d0]); need(n); for (let i = 0; i < n; i++, o++) out[o] = out[o - d]; } }
  } while (!fin); inflate.used = p - (bc >> 3); inflate.used = p; return out.subarray(0, o);
}
export function png(b) { // -> {w,h,d: RGBA straight alpha}
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); if (v.getUint32(0) !== 0x89504e47) return null;
  let p = 8, w, h, bd, ct, il, cg = false, pal, trns; const id = [];
  while (p < b.length) { const n = v.getUint32(p), t = String.fromCharCode(...b.subarray(p + 4, p + 8)), d = b.subarray(p + 8, p + 8 + n); if (t === 'CgBI') cg = true; else if (t === 'IHDR') { w = v.getUint32(p + 8); h = v.getUint32(p + 12); [bd, ct, , , il] = d.subarray(8); } else if (t === 'PLTE') pal = d; else if (t === 'tRNS') trns = d; else if (t === 'IDAT') id.push(d); else if (t === 'IEND') break; p += n + 12; }
  let z = new Uint8Array(id.reduce((s, x) => s + x.length, 0)), q = 0; for (const x of id) { z.set(x, q); q += x.length; } if (!cg) z = z.subarray(2);
  const ch = [1, 0, 3, 1, 2, 0, 4][ct], bpp = Math.max(1, ch * bd >> 3), out = new Uint8Array(w * h * 4), raw = inflate(z, (w * ch * bd / 8 + 2) * h + 4096 | 0); let r = 0;
  const pass = (x0, y0, dx, dy) => {
    const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy); if (pw <= 0 || ph <= 0) return; const rb = Math.ceil(pw * ch * bd / 8); let prev = new Uint8Array(rb);
    for (let y = 0; y < ph; y++) { const f = raw[r++], l = raw.subarray(r, r + rb); r += rb;
      switch (f) { case 1: for (let i = bpp; i < rb; i++) l[i] += l[i - bpp]; break; case 2: for (let i = 0; i < rb; i++) l[i] += prev[i]; break; case 3: for (let i = 0; i < rb; i++) l[i] += (i < bpp ? 0 : l[i - bpp]) + prev[i] >> 1; break; case 4: for (let i = 0; i < rb; i++) { const a = i < bpp ? 0 : l[i - bpp], u = prev[i], c = i < bpp ? 0 : prev[i - bpp], e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); l[i] += pa <= pb && pa <= pc ? a : pb <= pc ? u : c; } }
      prev = l; let o = ((y0 + y * dy) * w + x0) * 4;
      for (let x = 0; x < pw; x++, o += dx * 4) {
        if (bd === 8 && ct === 6) { const i = x * 4; if (cg) { const a = l[i + 3]; out[o + 3] = a; if (a) { out[o] = Math.min(255, l[i + 2] * 255 / a + .5); out[o + 1] = Math.min(255, l[i + 1] * 255 / a + .5); out[o + 2] = Math.min(255, l[i] * 255 / a + .5); } } else { out[o] = l[i]; out[o + 1] = l[i + 1]; out[o + 2] = l[i + 2]; out[o + 3] = l[i + 3]; } }
        else if (bd === 8 && ct === 2) { const i = x * 3; out[o] = l[i + (cg ? 2 : 0)]; out[o + 1] = l[i + 1]; out[o + 2] = l[i + (cg ? 0 : 2)]; out[o + 3] = trns && l[i] === trns[1] && l[i + 1] === trns[3] && l[i + 2] === trns[5] ? 0 : 255; }
        else if (bd === 16) { const i = x * ch * 2, g = ch < 3; out[o] = l[i]; out[o + 1] = l[g ? i : i + 2]; out[o + 2] = l[g ? i : i + 4]; out[o + 3] = ch === 2 ? l[i + 2] : ch === 4 ? l[i + 6] : 255; }
        else { const s = bd === 8 ? l[x * ch] : l[x * bd >> 3] >> 8 - bd - (x * bd & 7) & (1 << bd) - 1; if (ct === 3) { out[o] = pal[s * 3]; out[o + 1] = pal[s * 3 + 1]; out[o + 2] = pal[s * 3 + 2]; out[o + 3] = trns && s < trns.length ? trns[s] : 255; } else { const g = bd === 8 ? s : s * 255 / ((1 << bd) - 1); out[o] = out[o + 1] = out[o + 2] = g; out[o + 3] = ct === 4 ? l[x * 2 + 1] : trns && s === trns[1] ? 0 : 255; } }
      } } };
  if (il) for (const a of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) pass(...a); else pass(0, 0, 1, 1);
  return { w, h, d: out };
}
export function imageSize(b) { // PNG / JPEG / GIF header
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); if (b[0] === 0x89) { let p = 8; if (b[12] === 0x43) p = 24 - 4; const i = b[12] === 0x43 ? 8 + 12 + v.getUint32(8) : 8; return [v.getUint32(i + 8), v.getUint32(i + 12)]; } if (b[0] === 0x47) return [v.getUint16(6, true), v.getUint16(8, true)];
  if (b[0] === 0xff && b[1] === 0xd8) { let p = 2; while (p < b.length - 9) { if (b[p] !== 0xff) { p++; continue; } const m = b[p + 1]; if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [v.getUint16(p + 7), v.getUint16(p + 5)]; p += m === 0xff || m >= 0xd0 && m <= 0xd9 ? 1 + (m !== 0xff) : 2 + v.getUint16(p + 2); } } return null;
}
export function pvrtc(src, w, h, bpp2, hasA) { // -> RGBA
  const bw = bpp2 ? 8 : 4, W = Math.max(w, bw * 2), H = Math.max(h, 8), nx = W / bw, ny = H / 4, v = new DataView(src.buffer, src.byteOffset, src.byteLength), out = new Uint8Array(w * h * 4);
  const tw = (x, y) => { const m = Math.min(nx, ny); let r = 0, s = 0; for (let b = 1; b < m; b <<= 1, s++) { if (y & b) r |= b << s; if (x & b) r |= b << s + 1; } const t = nx > ny ? x : y; return r | (t & ~(m - 1)) * m; };
  const e5 = (x, n) => n === 5 ? x : n === 4 ? x << 1 | x >> 3 : x << 2 | x >> 1; const cols = [];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const o = tw(x, y) * 8, m = v.getUint32(o, true), c = v.getUint32(o + 4, true); const A = c & 0x8000 ? [c >> 10 & 31, c >> 5 & 31, e5(c >> 1 & 15, 4), 15] : [e5(c >> 8 & 15, 4), e5(c >> 4 & 15, 4), e5(c >> 1 & 7, 3), (c >> 12 & 7) << 1], d = c >>> 16, B = d & 0x8000 ? [d >> 10 & 31, d >> 5 & 31, d & 31, 15] : [e5(d >> 8 & 15, 4), e5(d >> 4 & 15, 4), e5(d & 15, 4), (d >> 12 & 7) << 1]; cols.push({ m, mode: c & 1, A, B }); }
  const at = (x, y) => cols[(y + ny) % ny * nx + (x + nx) % nx];
  const md2 = (x, y) => { x = (x + W) % W; y = (y + H) % H; const b = at(x >> 3, y >> 2), i = (y & 3) * 8 + (x & 7); if (!b.mode) return b.m >>> i & 1 ? 8 : 0; const k = (y & 3) * 4 + ((x & 7) >> 1); if ((x + y) & 1) return null; let q = b.m >>> k * 2 & 3; if (k === 0) q = q & 2 ? 3 : 0; else if (k === 10) q = q & 2 ? 3 : 0; return [0, 3, 5, 8][q]; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = x - bw / 2, fy = y - 2, bx = Math.floor(fx / bw), by = Math.floor(fy / 4), u = fx - bx * bw, t = fy - by * 4, P = at(bx, by), Q = at(bx + 1, by), R = at(bx, by + 1), S = at(bx + 1, by + 1), b = at(x / bw | 0, y >> 2); let mod, pt = 0;
    if (!bpp2) { const q = b.m >>> ((y & 3) * 4 + (x & 3)) * 2 & 3; if (b.mode) { mod = [0, 4, 4, 8][q]; pt = q === 2; } else mod = [0, 3, 5, 8][q]; }
    else { mod = md2(x, y); if (mod === null) { const g = (a, c) => md2(a, c) ?? 4, hv = b.m & 1, vo = b.m >>> 20 & 1; mod = !hv ? g(x - 1, y) + g(x + 1, y) + g(x, y - 1) + g(x, y + 1) >> 2 : vo ? g(x, y - 1) + g(x, y + 1) >> 1 : g(x - 1, y) + g(x + 1, y) >> 1; } }
    const o = (y * w + x) * 4; for (let k = 0; k < 4; k++) { const il = z => (P[z][k] * (bw - u) * (4 - t) + Q[z][k] * u * (4 - t) + R[z][k] * (bw - u) * t + S[z][k] * u * t) / (bw * 4), a = il('A'), c = il('B'), m = (a * (8 - mod) + c * mod) / 8; out[o + k] = k === 3 ? hasA ? pt ? 0 : m * 17 : 255 : m * 255 / 31; }
  } return out;
}
