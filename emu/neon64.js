// Rarely used ARM64 vector instructions, one element at a time. cpu64.js handles the common ones inline
// and calls slowV for the rest after storing the registers involved.
import { buf } from './cpu.js';
const dv = new DataView(buf, 0x1f800000 + 512, 512), u8 = new Uint8Array(buf, 0x1f800000 + 512, 512), B = BigInt;
const mask = w => (1n << B(w)) - 1n;
const rd = (r, l, s) => { const o = [], n = 16 >> l; for (let i = 0, a = r * 16; i < n; i++, a += 1 << l) o.push(l === 3 ? s ? dv.getBigInt64(a, true) : dv.getBigUint64(a, true) : B(l === 0 ? s ? dv.getInt8(a) : u8[a] : l === 1 ? s ? dv.getInt16(a, true) : dv.getUint16(a, true) : s ? dv.getInt32(a, true) : dv.getUint32(a, true))); return o; };
const rf = (r, d) => { const o = []; for (let i = 0; i < (d ? 2 : 4); i++) o.push(d ? dv.getFloat64(r * 16 + i * 8, true) : dv.getFloat32(r * 16 + i * 4, true)); return o; };
const zero = r => u8.fill(0, r * 16, r * 16 + 16);
const put = (a, l, v) => { v = B.asUintN(8 << l, v); if (l === 3) dv.setBigUint64(a, v, true); else if (l === 2) dv.setUint32(a, Number(v), true); else if (l === 1) dv.setUint16(a, Number(v), true); else u8[a] = Number(v); };
const wr = (r, l, v, keep) => { if (!keep) zero(r); v.forEach((x, i) => put(r * 16 + (i << l), l, x)); };
const wf = (r, d, v) => { zero(r); v.forEach((x, i) => d ? dv.setFloat64(r * 16 + i * 8, x, true) : dv.setFloat32(r * 16 + i * 4, x, true)); };
const sat = (v, w, s) => { const hi = s ? mask(w - 1) : mask(w), lo = s ? -(1n << B(w - 1)) : 0n; return v > hi ? hi : v < lo ? lo : v; };
const shift = (v, n, round) => n >= 0 ? v << B(n) : (round ? v + (1n << B(-n - 1)) : v) >> B(-n);
const fr = Math.fround, even = x => { const f = Math.floor(x), q = x - f; const r = q < .5 ? f : q > .5 ? f + 1 : f % 2 ? f + 1 : f; return r === 0 ? (x < 0 || Object.is(x, -0) ? -0 : 0) : r; }, away = x => { const t = Math.trunc(x); return Math.abs(x - t) >= .5 ? t + Math.sign(x) : t; };
const toI = (x, w, u) => Number.isNaN(x) ? 0n : sat(x === Infinity ? 1n << 70n : x === -Infinity ? -(1n << 70n) : B(Math.trunc(x)), w, !u);
const fmaxmin = (a, b, mn, nm) => { if (nm) { if (a !== a) return b; if (b !== b) return a; } return mn ? Math.min(a, b) : Math.max(a, b); };
export const h2f = h => { const s = h >> 15 ? -1 : 1, e = h >> 10 & 31, f = h & 1023; return e === 0 ? s * f * 2 ** -24 : e === 31 ? f ? NaN : s * Infinity : s * (1 + f / 1024) * 2 ** (e - 15); };
export const f2h = x => { const s = x < 0 || Object.is(x, -0) ? 0x8000 : 0; x = Math.abs(x); if (x !== x) return 0x7e00; if (x >= 65520) return s | 0x7c00; if (x < 2 ** -14) return s | even(x * 2 ** 24); let e = Math.floor(Math.log2(x)); if (2 ** e > x) e--; else if (2 ** (e + 1) <= x) e++; const m = even((x / 2 ** e - 1) * 1024); return s | (e + 15 << 10) + m; };
const bitrev = v => { let r = 0n; for (let i = 0; i < 8; i++) if (v >> B(i) & 1n) r |= 1n << B(7 - i); return r; };
const lead = (v, w) => { let n = 0; for (let i = w - 1; i >= 0 && !(v >> B(i) & 1n); i--) n++; return n; };
const est = (x, d) => { // FRECPE / FRSQRTE tables are defined by this arithmetic
  if (x !== x) return NaN; if (d === 0) { if (x === 0) return Object.is(x, -0) ? -Infinity : Infinity; if (!Number.isFinite(x)) return x < 0 ? -0 : 0; const s = Math.sign(x); x = Math.abs(x); const e = Math.floor(Math.log2(x)), m = x / 2 ** e, a = Math.floor(m * 256) * 2 + 1, b = Math.floor((1 << 19) / a), r = b + 1 >> 1; return s * r / 256 * 2 ** (-e - 1); }
  if (x === 0) return Object.is(x, -0) ? -Infinity : Infinity; if (x < 0) return NaN; if (x === Infinity) return 0; let e = Math.floor(Math.log2(x)), m = x / 2 ** e; if (e & 1) { m *= 1; } else m /= 2; const E = e & 1 ? e - 1 : e; // value = m' * 2^(E+..)
  const y = e & 1 ? m / 2 : m, base = e & 1 ? e + 1 : e + 1; let v = x / 2 ** (2 * Math.floor((e + 2) / 2)); if (v < .25) v *= 4; let k = 2 * Math.floor((e + 2) / 2); if (v >= 1) { v /= 4; k += 2; } let a = Math.floor(v * 512); a = a < 256 ? a * 2 + 1 : (a >> 1 << 1) * 2 + 2; let b = 512; while (a * (b + 1) * (b + 1) < 1 << 28) b++; return (b + 1 >> 1) / 256 * 2 ** (-k / 2); };

// AES tables and SHA-1/SHA-256 steps
const rol = (v, n) => v << n | v >>> 32 - n, w4 = r => [0, 4, 8, 12].map(i => dv.getInt32(r * 16 + i, true)), s4 = (r, v) => v.forEach((x, i) => dv.setInt32(r * 16 + i * 4, x | 0, true)), gm = (a, b) => { let r = 0; for (; b; b >>= 1) { if (b & 1) r ^= a; a = a << 1 ^ (a & 128 ? 0x11b : 0); } return r; }, SB = new Uint8Array(256), IS = new Uint8Array(256);
for (let p = 1, v = 1, i = 0; i < 255; i++) { p = gm(p, 3); v = gm(v, 0xf6); const x = v ^ (v << 1 | v >> 7) ^ (v << 2 | v >> 6) ^ (v << 3 | v >> 5) ^ (v << 4 | v >> 4); SB[p] = x ^ 0x63; } SB[0] = 0x63; SB.forEach((v, i) => { IS[v] = i; });
function sha3(o, D, N, M) {
  let X = w4(D), Y = w4(N); const W = w4(M), s1 = v => rol(v, 15) ^ rol(v, 13) ^ v >>> 10; if (o === 7) return 1;
  if (o < 3) { let y = Y[0]; for (let e = 0; e < 4; e++) { const [a, b, c, d] = X, t = o === 0 ? b & c | ~b & d : o === 1 ? b ^ c ^ d : b & c | b & d | c & d; y = y + rol(a, 5) + t + W[e] | 0; X = [y, a, rol(b, 30), c]; y = d; } s4(D, X); return 0; }
  if (o === 3) { s4(D, [X[2] ^ X[0] ^ W[0], X[3] ^ X[1] ^ W[1], Y[0] ^ X[2] ^ W[2], Y[1] ^ X[3] ^ W[3]]); return 0; }
  if (o === 6) { const T = [Y[1], Y[2], Y[3], W[0]], r = []; for (let i = 0; i < 4; i++) r.push(s1(i < 2 ? W[2 + i] : r[i - 2]) + X[i] + T[i] | 0); s4(D, r); return 0; }
  if (o === 5) [X, Y] = [Y, X]; for (let e = 0; e < 4; e++) { const t = Y[3] + (rol(Y[0], 26) ^ rol(Y[0], 21) ^ rol(Y[0], 7)) + (Y[0] & Y[1] | ~Y[0] & Y[2]) + W[e] | 0, m = X[0] & X[1] | X[0] & X[2] | X[1] & X[2], x = t + X[3] | 0, y = t + (rol(X[0], 30) ^ rol(X[0], 19) ^ rol(X[0], 10)) + m | 0; X = [y, X[0], X[1], X[2]]; Y = [x, Y[0], Y[1], Y[2]]; } s4(D, o === 5 ? Y : X); return 0;
}
export function slowV(I) {
  const q = I >>> 30 & 1, U = I >>> 29 & 1, sc = I >>> 28 & 1, x = I >>> 24 & 1, sz = I >>> 22 & 3, D = I & 31, N = I >>> 5 & 31; let M = I >>> 16 & 31; const d = sz & 1, a = sz >> 1, W = 8 << sz, s = !U;
  const bad = () => { throw Object.assign(new Error('Неизвестная векторная инструкция ARM64 0x' + (I >>> 0).toString(16)), { ill: 1 }); };
  if (I >>> 24 === 0x1e) { // half precision conversions
    const o = I >>> 15 & 63; if ((I >>> 10 & 31) !== 16) bad(); if (sz === 3) { const v = h2f(dv.getUint16(N * 16, true)); return wf(D, o === 5, [v]); } const v = f2h(rf(N, d)[0]); zero(D); dv.setUint16(D * 16, v, true); return; }
  const cnt = l => sc ? 1 : (q ? 16 : 8) >> l, up = (l, v) => sc ? wr(D, l, v) : q ? v.forEach((e, i) => put(D * 16 + 8 + (i << l), l, e)) : wr(D, l, v), hi = (r, l, sg) => { const v = rd(r, l, sg), h = v.length / 2; return sc ? [v[0]] : q ? v.slice(h) : v.slice(0, h); };
  const int3 = (o, A, Bv, C) => A.map((v, i) => { const b = Bv[i], c = C ? C[i] : 0n; switch (o) {
    case 0: return v + b >> 1n; case 1: return sat(v + b, W, s); case 2: return v + b + 1n >> 1n; case 4: return v - b >> 1n; case 5: return sat(v - b, W, s); case 6: return v > b ? -1n : 0n; case 7: return v >= b ? -1n : 0n;
    case 8: case 9: case 10: case 11: { const n = Number(B.asIntN(8, b)); let r = n > 128 ? 0n : n < -130 ? (v < 0n && !(o & 2) ? -1n : 0n) : shift(v, n, o & 2); return o & 1 ? sat(r, W, s) : r; }
    case 12: return v > b ? v : b; case 13: return v < b ? v : b; case 14: return v > b ? v - b : b - v; case 15: return c + (v > b ? v - b : b - v); case 16: return U ? v - b : v + b; case 17: return U ? v === b ? -1n : 0n : v & b ? -1n : 0n; case 18: return U ? c - v * b : c + v * b;
    case 19: { if (!U) return v * b; let r = 0n; for (let k = 0n; k < 8n; k++) if (b >> k & 1n) r ^= v << k; return r; } case 22: { const S = t => B.asIntN(W, t); return sat(2n * S(v) * S(b) + (U ? 1n << B(W - 1) : 0n) >> B(W), W, 1); } } return bad(); });
  if (I >>> 24 === 0x5e && !sz && !(I >>> 21 & 1) && !(I >>> 10 & 3) && !(I >>> 15 & 1)) return sha3(I >>> 12 & 7, D, N, M) && bad();
  if (!sc && !x && !(I >>> 21 & 1) || sc && !x && !(I >>> 21 & 1)) {
    if (!U && !sz && !(I >>> 10 & 3) && !(I >>> 15 & 1) && !sc) { const len = (I >>> 13 & 3) + 1, t = []; for (let i = 0; i < len; i++) t.push(...u8.slice((N + i & 31) * 16, (N + i & 31) * 16 + 16)); const ix = u8.slice(M * 16, M * 16 + 16), old = u8.slice(D * 16, D * 16 + 16), n = q ? 16 : 8; zero(D); for (let i = 0; i < n; i++) u8[D * 16 + i] = ix[i] < t.length ? t[ix[i]] : I >>> 12 & 1 ? old[i] : 0; return; }
    if (I >>> 15 & 1 && I >>> 10 & 1 && (I >>> 11 & 15) === 2 && sz === 2) return dot(rd(M, 0, s)); if (I >>> 15 & 1 && I >>> 10 & 1 && U && (I >>> 11 & 15) < 2) { const r = I >>> 11 & 1, C = rd(D, sz, 1), A = rd(N, sz, 1), E = rd(M, sz, 1); return wr(D, sz, C.slice(0, cnt(sz)).map((c, i) => sat((c << B(W)) + (r ? -2n : 2n) * A[i] * E[i] + (1n << B(W - 1)) >> B(W), W, 1))); } return bad(); }
  function dot(E, rep) { const A = rd(N, 0, s), C = rd(D, 2); return wr(D, 2, C.slice(0, q ? 4 : 2).map((c, i) => { for (let k = 0; k < 4; k++) c += A[i * 4 + k] * E[(rep === undefined ? i : rep) * 4 + k]; return c; })); }
  const longs = (o, A, E, C, l) => { const w = 16 << l, S2 = v => sat(2n * v, w, 1); return A.map((v, i) => { const b = E[i], c = C[i]; switch (o) { case 5: return c + (v > b ? v - b : b - v); case 7: return v > b ? v - b : b - v; case 8: return c + v * b; case 10: return c - v * b; case 12: return v * b; case 9: return sat(B.asIntN(w, c) + S2(v * b), w, 1); case 11: return sat(B.asIntN(w, c) - S2(v * b), w, 1); case 13: return S2(v * b); } return bad(); }); };
  if (!x) {
    if (I >>> 10 & 1) { const o = I >>> 11 & 31, n = cnt(sz);
      if (o < 24) { if (o === 20 || o === 21 || o === 23) { const A = [...rd(N, sz, s).slice(0, n), ...rd(M, sz, s).slice(0, n)], r = []; for (let i = 0; i < n; i++) { const p = A[2 * i], z = A[2 * i + 1]; r.push(o === 23 ? p + z : o === 20 ? p > z ? p : z : p < z ? p : z); } return wr(D, sz, r); }
        return wr(D, sz, int3(o, rd(N, sz, s), rd(M, sz, s), rd(D, sz, s)).slice(0, n)); }
      let A = rf(N, d), E = rf(M, d), n2 = sc ? 1 : d ? 2 : q ? 4 : 2; const C = rf(D, d), P = U && (o === 24 || o === 30 || o === 26 && !a); if (P && !sc) { const l = [...A.slice(0, n2), ...E.slice(0, n2)]; A = l.filter((_, i) => !(i & 1)); E = l.filter((_, i) => i & 1); }
      const cmp = { 28: [(p, z) => p === z, (p, z) => p >= z, 0, (p, z) => p > z], 29: [0, (p, z) => Math.abs(p) >= Math.abs(z), 0, (p, z) => Math.abs(p) > Math.abs(z)] }[o]; if (cmp) { const f = cmp[a << 1 | U]; return wr(D, d ? 3 : 2, A.slice(0, n2).map((v, i) => f(v, E[i]) ? -1n : 0n)); }
      const g = d ? v => v : fr, spec = (v, b) => v === 0 && !Number.isFinite(b) && b === b || b === 0 && !Number.isFinite(v) && v === v;
      return wf(D, d, A.slice(0, n2).map((v, i) => { const b = E[i], c = C[i]; switch (o) { case 24: return fmaxmin(v, b, a, 1); case 30: return fmaxmin(v, b, a, 0); case 25: return a ? c - v * b : c + v * b; case 26: return U ? a ? Math.abs(g(v - b)) : v + b : a ? v - b : v + b; case 27: return spec(v, b) && !U ? (Math.sign(v) || (Object.is(v, -0) ? -1 : 1)) * (Math.sign(b) || (Object.is(b, -0) ? -1 : 1)) * 2 : v * b; case 31: return U ? v / b : spec(v, b) ? a ? 1.5 : 2 : a ? (3 - v * b) / 2 : 2 - v * b; } return bad(); })); }
    if (!(I >>> 11 & 1)) { const o = I >>> 12 & 15; // three different
      if (o < 4) { const A = o & 1 ? rd(N, sz + 1, s) : hi(N, sz, s), E = hi(M, sz, s); return wr(D, sz + 1, A.map((v, i) => o < 2 ? v + E[i] : v - E[i])); }
      if (o === 4 || o === 6) { const A = rd(N, sz + 1), E = rd(M, sz + 1); return up(sz, A.map((v, i) => B.asUintN(2 * W, (o === 4 ? v + E[i] : v - E[i]) + (U ? 1n << B(W - 1) : 0n)) >> B(W))); }
      if (o === 14) { const A = hi(N, sz), E = hi(M, sz); return wr(D, sz === 3 ? 3 : 1, sz === 3 ? (() => { let r = 0n; for (let k = 0n; k < 64n; k++) if (E[0] >> k & 1n) r ^= A[0] << k; return [r & mask(64), r >> 64n]; })() : A.map((v, i) => { let r = 0n; for (let k = 0n; k < 8n; k++) if (E[i] >> k & 1n) r ^= v << k; return r; })); }
      return wr(D, sz + 1, longs(o, hi(N, sz, s), hi(M, sz, s), rd(D, sz + 1), sz)); }
    const g = I >>> 17 & 31, o = I >>> 12 & 31, n = cnt(sz), dn = sc ? 1 : d ? 2 : q ? 4 : 2, l2 = d ? 3 : 2;
    if (g === 24) { // across lanes, scalar pairwise
      if (o === 3) return wr(D, sz + 1, [rd(N, sz, s).slice(0, n).reduce((p, v) => p + v)]); if (o === 27) return wr(D, sz, [sc ? rd(N, 3)[0] + rd(N, 3)[1] : rd(N, sz).slice(0, n).reduce((p, v) => p + v)]); if (o === 10 || o === 26) return wr(D, sz, [rd(N, sz, s).slice(0, n).reduce((p, v) => (o === 10 ? v > p : v < p) ? v : p)]);
      if (o === 12 || o === 15) return wf(D, d, [rf(N, d).slice(0, sc ? 2 : 4).reduce((p, v) => fmaxmin(p, v, a, o === 12))]); return bad(); }
    if (g !== 16) return crypto(o); const A = rd(N, sz, s).slice(0, n), map = f => wr(D, sz, A.map(f));
    if (!a || o < 12 || o > 15) switch (o) { case 0: case 1: { const w = U ? 4 : o ? 2 : 8, m = (w >> sz) - 1; return wr(D, sz, A.map((_, i) => rd(N, sz)[i ^ m])); }
      case 2: case 6: { const r = []; for (let i = 0; i < n; i += 2) r.push(A[i] + A[i + 1] + (o === 6 ? rd(D, sz + 1)[i / 2] : 0n)); return wr(D, sz + 1, r); }
      case 3: { const C = rd(D, sz, s), E = rd(N, sz, U); return wr(D, sz, C.slice(0, n).map((c, i) => sat(c + E[i], W, s))); }
      case 4: return wr(D, sz, rd(N, sz).slice(0, n).map(v => U ? B(lead(v, W)) : B(lead((v ^ v >> 1n) & mask(W - 1), W) - 1))); case 5: return U ? wr(D, 0, rd(N, 0).slice(0, q ? 16 : 8).map(v => sz ? bitrev(v) : ~v)) : map(v => { let c = 0n; for (v = v & 255n; v; v >>= 1n) c += v & 1n; return c; });
      case 7: return wr(D, sz, rd(N, sz, 1).slice(0, n).map(v => sat(U || v < 0n ? -v : v, W, 1))); case 8: case 9: case 10: return wr(D, sz, rd(N, sz, 1).slice(0, n).map(v => (o === 8 ? U ? v >= 0n : v > 0n : o === 9 ? U ? v <= 0n : v === 0n : v < 0n) ? -1n : 0n)); case 11: return wr(D, sz, rd(N, sz, 1).slice(0, n).map(v => U || v < 0n ? -v : v));
      case 18: return up(sz, rd(N, sz + 1, 1).slice(0, sc ? 1 : 16).map(v => U ? sat(v, W, 0) : v)); case 19: return wr(D, sz + 1, hi(N, sz).map(v => v << B(W))); case 20: return up(sz, rd(N, sz + 1, s).slice(0, sc ? 1 : 16).map(v => sat(v, W, s)));
      case 22: { if (d) return up(2, rf(N, 1).slice(0, sc ? 1 : 2).map(v => { dv32.setFloat32(0, v); return B(dv32.getUint32(0)); })); const v = rf(N, 0).map(v => B(f2h(v))); return up(1, v); } case 23: if (!d) { const h = hi(N, 1); return wf(D, 0, h.map(v => h2f(Number(v)))); } return wf(D, 1, q ? rf(N, 0).slice(2) : rf(N, 0).slice(0, 2)); }
    const F = rf(N, d).slice(0, dn), fm = f => wf(D, d, F.map(f)), fb = f => wr(D, l2, F.map(v => f(v) ? -1n : 0n));
    switch (o) { case 12: return fb(v => U ? v >= 0 : v > 0); case 13: return fb(v => U ? v <= 0 : v === 0); case 14: return fb(v => v < 0); case 15: return fm(v => U ? -v : Math.abs(v)); case 24: return fm(U ? away : a ? Math.ceil : even); case 25: return fm(U ? even : a ? Math.trunc : Math.floor);
      case 26: case 27: case 28: if (o === 28 && a) return bad(); return wr(D, l2, F.map(v => toI(o === 28 ? away(v) : o === 26 ? a ? Math.ceil(v) : even(v) : a ? Math.trunc(v) : Math.floor(v), 8 << l2, U))); case 29: return a ? fm(v => est(v, U)) : wf(D, d, rd(N, l2, s).slice(0, dn).map(Number)); case 31: if (a && U) return fm(Math.sqrt); } return bad(); }
  if (!(I >>> 10 & 1)) { // by element
    const o = I >>> 12 & 15, H = I >>> 11 & 1, L = I >>> 21 & 1, Mb = I >>> 20 & 1; if ((o & 3) === 1 && o !== 13) { const E = rf(M, d)[d ? H : H << 1 | L], C = rf(D, d); return wf(D, d, rf(N, d).slice(0, sc ? 1 : d ? 2 : q ? 4 : 2).map((v, i) => o === 9 ? v * E : o === 1 ? C[i] + v * E : C[i] - v * E)); }
    if (o === 14 && sz === 2) return dot(rd(M, 0, s), H << 1 | L); if (sz === 1) M &= 15; const E = rd(M, sz, s)[sz === 1 ? H << 2 | L << 1 | Mb : H << 1 | L], fill = A => A.map(() => E);
    const lo = { 2: 8, 6: 10, 10: 12, 3: 9, 7: 11, 11: 13 }[o]; if (lo) { const A = hi(N, sz, s); return wr(D, sz + 1, longs(lo, A, fill(A), rd(D, sz + 1), sz)); }
    const n = cnt(sz), A = rd(N, sz, s).slice(0, n), C = rd(D, sz); if (o === 8) return wr(D, sz, A.map(v => v * E)); if (U && (o === 0 || o === 4)) return wr(D, sz, A.map((v, i) => o ? C[i] - v * E : C[i] + v * E)); if (o === 12 || o === 13) return wr(D, sz, A.map(v => sat(2n * B.asIntN(W, v) * B.asIntN(W, E) + (o & 1 ? 1n << B(W - 1) : 0n) >> B(W), W, 1))); return bad(); }
  const ih = I >>> 19 & 15, l = 31 - Math.clz32(ih), w = 8 << l, im = I >>> 16 & 127, o = I >>> 11 & 31, r = 2 * w - im, sh = im - w, n = cnt(l);
  if (o >= 16 && o < 20) { const src = rd(N, l + 1, o < 18 ? U : s).slice(0, sc ? 1 : 16).map(v => shift(v, -r, o & 1)); return up(l, o < 18 ? src.map(v => U ? sat(v, w, 0) : v) : src.map(v => sat(v, w, s))); }
  if (o === 20) return wr(D, l + 1, hi(N, l, s).map(v => v << B(sh))); if (o === 28) return wf(D, l === 3, rd(N, l, s).slice(0, n).map(v => Number(v) / 2 ** r)); if (o === 31) return wr(D, l, rf(N, l === 3).slice(0, n).map(v => toI(v * 2 ** r, w, U)));
  const A = rd(N, l, o === 12 ? 1 : s).slice(0, n), C = rd(D, l); return wr(D, l, A.map((v, i) => { switch (o) { case 0: return shift(v, -r); case 2: return C[i] + shift(v, -r); case 4: return shift(v, -r, 1); case 6: return C[i] + shift(v, -r, 1); case 8: { const m = mask(w) >> B(r); return C[i] & ~m | B.asUintN(w, v) >> B(r); } case 10: return U ? C[i] & mask(sh) | v << B(sh) : v << B(sh); case 12: return sat(v << B(sh), w, 0); case 14: return sat(v << B(sh), w, s); } return bad(); }));
  function crypto(o) { // AES rounds and SHA helpers with two registers
    if (g2() !== 20 || sz) return bad(); if (sc) { const A = w4(N), C = w4(D); if (o === 0) { zero(D); return dv.setUint32(D * 16, rol(A[0], 30), true); } if (o === 1) { const t = [C[0] ^ A[1], C[1] ^ A[2], C[2] ^ A[3], C[3]]; return s4(D, [rol(t[0], 1), rol(t[1], 1), rol(t[2], 1), rol(t[3], 1) ^ rol(t[0], 2)]); } if (o === 2) return s4(D, [C[1], C[2], C[3], A[0]].map((v, i) => (rol(v, 25) ^ rol(v, 14) ^ v >>> 3) + C[i])); return bad(); }
    if (!q || o < 4 || o > 7) return bad(); const r = new Uint8Array(16), n = N * 16, e = D * 16; if (o === 4) for (let i = 0; i < 16; i++) { const k = i * 5 & 15; r[i] = SB[u8[n + k] ^ u8[e + k]]; } else if (o === 5) for (let i = 0; i < 16; i++) { r[i * 5 & 15] = IS[u8[n + i] ^ u8[e + i]]; } else { const m = o === 6 ? [2, 3, 1, 1] : [14, 11, 13, 9]; for (let i = 0; i < 16; i++) { const c = i & 12; for (let k = 0; k < 4; k++) r[i] ^= gm(u8[n + c + (i + k & 3)], m[k]); } } u8.set(r, e);
  }
  function g2() { return I >>> 17 & 31; }
}
const dv32 = new DataView(new ArrayBuffer(4));
