// NEON helpers called from translated code.
export function makeNeon(dv, buf, X) {
  const U8 = new Uint8Array(buf), I8 = new Int8Array(buf), U16 = new Uint16Array(buf), I16 = new Int16Array(buf),
    U32 = new Uint32Array(buf), I32 = new Int32Array(buf), F32 = new Float32Array(buf), U64 = new BigUint64Array(buf), I64 = new BigInt64Array(buf);
  const UA = [U8, U16, U32, U64], SA = [I8, I16, I32, I64];
  const arr = (sz, u) => (u ? UA : SA)[sz];
  const und = i => { throw new Error('Неподдерживаемая инструкция NEON 0x' + (i >>> 0).toString(16)); };
  const satS = (v, b) => { const m = 2 ** (b - 1); return v >= m ? m - 1 : v < -m ? -m : v; }, satU = (v, b) => { const m = 2 ** b; return v >= m ? m - 1 : v < 0 ? 0 : v; };
  // vector map: snapshot results first so that overlapping registers behave
  const tmp = [];
  function put(A, off, n) { for (let i = 0; i < n; i++) A[off + i] = tmp[i]; }
  function dup(d, q, bits, v) { const A = bits === 8 ? U8 : bits === 16 ? U16 : I32, n = 64 / bits; for (let i = 0, k = d * n; i < n * (q ? 2 : 1); i++) A[k + i] = v; }
  const TYPE = { 7: [1, 1, 1], 10: [1, 2, 1], 6: [1, 3, 1], 2: [1, 4, 1], 8: [2, 1, 1], 9: [2, 1, 2], 3: [2, 2, 2], 4: [3, 1, 1], 5: [3, 1, 2], 0: [4, 1, 1], 1: [4, 1, 2] };
  function ls(ins, a) {
    const load = ins >>> 21 & 1, d = (ins >>> 22 & 1) << 4 | ins >>> 12 & 15;
    if (!(ins >>> 23 & 1)) {
      const t = TYPE[ins >>> 8 & 15]; if (!t) und(ins);
      const [el, regs, inc] = t, eb = 1 << (ins >>> 6 & 3), start = a;
      for (let g = 0; g < regs; g++) for (let e = 0; e < 8 / eb; e++) for (let k = 0; k < el; k++) {
        const o = (d + g + k * inc) * 8 + e * eb; for (let b = 0; b < eb; b++) if (load) U8[o + b] = dv.getUint8(a++); else dv.setUint8(a++, U8[o + b]);
      }
      return a - start;
    }
    let sz = ins >>> 10 & 3; const el = (ins >>> 8 & 3) + 1, ia = ins >>> 4 & 15;
    if (sz === 3) { // all lanes
      sz = ins >>> 6 & 3; const eb = 1 << sz, T = ins >>> 5 & 1, regs = el === 1 ? 1 + T : 1;
      for (let k = 0; k < el; k++) for (let g = 0; g < regs; g++) for (let e = 0; e < 8; e++) U8[(d + g + k * (el === 1 ? 1 : 1 + T)) * 8 + e] = dv.getUint8(a + k * eb + e % eb);
      return el * eb;
    }
    const idx = ia >> (sz + 1), inc = sz && (ia >> sz & 1) ? 2 : 1, eb = 1 << sz;
    for (let k = 0; k < el; k++) for (let b = 0; b < eb; b++) { const o = (d + k * inc) * 8 + idx * eb + b; if (load) U8[o] = dv.getUint8(a + k * eb + b); else dv.setUint8(a + k * eb + b, U8[o]); }
    return el * eb;
  }
  const shl = (v, s, b) => s >= b ? 0 : s <= -b ? (v < 0 ? -1 : 0) : s >= 0 ? v * 2 ** s : Math.floor(v / 2 ** -s);
  function same(ins, U, A, B, sz, Q, d, n, m) {
    const c = 8 << sz, f = sz & 1, sub = sz >> 1, cnt3 = (Q ? 4 : 2);
    if (A >= 13 || (A === 12 && B)) { // float
      const a = n * 2, b = m * 2, o = d * 2, fr = Math.fround; let fn, I = 0;
      if (A === 13 && !B) { if (U && sub) fn = (x, y) => Math.abs(x - y); else if (U) { pair((x, y) => x + y); return; } else fn = sub ? (x, y) => x - y : (x, y) => x + y; }
      else if (A === 13) { if (U) fn = (x, y) => x * y; else fn = sub ? (x, y, z) => z - fr(x * y) : (x, y, z) => z + fr(x * y); }
      else if (A === 14 && !B) { I = 1; fn = !U ? (x, y) => x === y ? -1 : 0 : sub ? (x, y) => x > y ? -1 : 0 : (x, y) => x >= y ? -1 : 0; }
      else if (A === 14) { I = 1; fn = sub ? (x, y) => Math.abs(x) > Math.abs(y) ? -1 : 0 : (x, y) => Math.abs(x) >= Math.abs(y) ? -1 : 0; }
      else if (A === 15 && !B) { fn = sub ? (x, y) => Math.min(x, y) : (x, y) => Math.max(x, y); if (U) { pair(fn); return; } }
      else if (A === 15) fn = sub ? (x, y) => (3 - x * y) / 2 : (x, y) => 2 - x * y;
      else fn = sub ? (x, y, z) => z - x * y : (x, y, z) => z + x * y;
      for (let i = 0; i < cnt3; i++) tmp[i] = fn(F32[a + i], F32[b + i], F32[o + i]); put(I ? I32 : F32, o, cnt3); return;
      function pair(g) { tmp[0] = g(F32[a], F32[a + 1]); tmp[1] = g(F32[b], F32[b + 1]); put(F32, o, 2); }
    }
    if (A === 1 && B) { const cn = Q ? 4 : 2, o = d * 2, a = n * 2, b = m * 2;
      for (let i = 0; i < cn; i++) { const x = I32[a + i], y = I32[b + i], z = I32[o + i];
        tmp[i] = U ? [x ^ y, y & z | x & ~z, x & y | z & ~y, x & ~y | z & y][sz] : [x & y, x & ~y, x | y, x | ~y][sz];
        if (U && sz === 1) tmp[i] = z & x | ~z & y; else if (U && sz === 2) tmp[i] = z & ~y | x & y; else if (U && sz === 3) tmp[i] = z & y | x & ~y; }
      put(I32, o, cn); return; }
    const arrT = arr(sz, U), N = (Q ? 16 : 8) >> sz, a = n * 8 >> sz, b = m * 8 >> sz, o = d * 8 >> sz;
    if (sz === 3) { for (let i = 0; i < N; i++) { const x = arrT[a + i], y = arrT[b + i];
      if (A === 8 && !B) tmp[i] = U ? x - y : x + y; else if (A === 4 && !B) { const s = Number(BigInt.asIntN(8, I64[(n, n) * 0 + (n + i)])); const v = arrT[m + i], sh = Number(BigInt.asIntN(8, I64[n + i])); tmp[i] = sh >= 64 ? 0n : sh >= 0 ? v << BigInt(sh) : v >> BigInt(Math.min(63, -sh)); } else und(ins); }
      put(arrT, o, N); return; }
    let fn; const sat = U ? satU : satS;
    if (A === 10 || A === 11 || (A === 11 && B)) { if (A === 10 || B) { // pairwise max/min/add
      const g = A === 11 ? (x, y) => x + y : B ? Math.min : Math.max, h = N; for (let i = 0; i < h / 2; i++) { tmp[i] = g(arrT[a + 2 * i], arrT[a + 2 * i + 1]); tmp[i + h / 2] = g(arrT[b + 2 * i], arrT[b + 2 * i + 1]); } put(arrT, o, N); return; }
      fn = (x, y) => satS(Math.floor((2 * x * y + (U ? 2 ** (c - 1) : 0)) / 2 ** c), c); const Z = SA[sz]; for (let i = 0; i < N; i++) tmp[i] = fn(Z[a + i], Z[b + i]); put(Z, o, N); return; }
    switch (A << 1 | B) {
      case 0: fn = (x, y) => Math.floor((x + y) / 2); break; case 2: fn = (x, y) => Math.floor((x + y + 1) / 2); break; case 4: fn = (x, y) => Math.floor((x - y) / 2); break;
      case 1: fn = (x, y) => sat(x + y, c); break; case 5: fn = (x, y) => sat(x - y, c); break;
      case 6: fn = (x, y) => x > y ? -1 : 0; break; case 7: fn = (x, y) => x >= y ? -1 : 0; break;
      case 8: fn = (x, y) => shl(y, x << 24 >> 24, c); break;
      case 9: fn = (x, y) => sat(shl(y, x << 24 >> 24, 99), c); break;
      case 10: fn = (x, y) => { const s = x << 24 >> 24; return s >= 0 ? shl(y, s, c) : Math.floor((y + 2 ** (-s - 1)) / 2 ** -s); }; break;
      case 12: fn = (x, y) => Math.max(x, y); break; case 13: fn = (x, y) => Math.min(x, y); break; case 14: fn = (x, y) => Math.abs(x - y); break; case 15: fn = (x, y, z) => z + Math.abs(x - y); break;
      case 16: fn = U ? (x, y) => x - y : (x, y) => x + y; break; case 17: fn = U ? (x, y) => x === y ? -1 : 0 : (x, y) => x & y ? -1 : 0; break;
      case 18: fn = U ? (x, y, z) => z - Math.imul(x, y) : (x, y, z) => z + Math.imul(x, y); break;
      case 19: fn = (x, y) => Math.imul(x, y); break;
      default: und(ins);
    }
    for (let i = 0; i < N; i++) tmp[i] = fn(arrT[a + i], arrT[b + i], arrT[o + i]); put(arrT, o, N);
  }
  function modImm(ins, d, Q) {
    const b = (ins >>> 24 & 1) << 7 | (ins >>> 16 & 7) << 4 | ins & 15, cm = ins >>> 8 & 15, op = ins >>> 5 & 1; let lo, hi;
    if (cm < 8) lo = hi = b << 8 * (cm >> 1); else if (cm < 12) { const v = b << 8 * (cm >> 1 & 1); lo = hi = v | v << 16; }
    else if (cm === 12) lo = hi = b << 8 | 255; else if (cm === 13) lo = hi = b << 16 | 65535;
    else if (cm === 14 && !op) lo = hi = Math.imul(b, 0x1010101);
    else if (cm === 14) { lo = hi = 0; for (let i = 0; i < 4; i++) { if (b >> i & 1) lo |= 255 << 8 * i; if (b >> i + 4 & 1) hi |= 255 << 8 * i; } }
    else lo = hi = (b & 128) << 24 | (b & 64 ? 0x3e000000 : 0x40000000) | (b & 63) << 19;
    for (let i = 0; i < (Q ? 2 : 1); i++) for (let k = 0; k < 2; k++) { const v = k ? hi : lo, o = (d + i) * 2 + k;
      if (cm < 12 && cm & 1) I32[o] = op ? I32[o] & ~v : I32[o] | v; else I32[o] = op && cm < 14 ? ~v : v; }
  }
  function shift(ins, U, d, m, Q) {
    const A = ins >>> 8 & 15, L = ins >>> 7 & 1, i6 = ins >>> 16 & 63;
    if (A === 14 || A === 15) { const k = 2 ** (64 - i6), n = Q ? 4 : 2, o = d * 2, a = m * 2; for (let i = 0; i < n; i++) tmp[i] = A === 15 ? (U ? X.f2u : X.f2i)(F32[a + i] * k) : (U ? U32 : I32)[a + i] / k; put(A === 15 ? I32 : F32, o, n); return; }
    if (L) { for (let i = 0; i < (Q ? 2 : 1); i++) { const v = (U ? U64 : I64)[m + i], z = U64[d + i], r = BigInt(64 - i6), l = BigInt(i6);
      tmp[i] = A === 0 ? v >> r : A === 1 ? z + BigInt.asUintN(64, v >> r) : A === 5 ? U ? v << l | z & ((1n << l) - 1n) : v << l : A === 2 ? (v + (1n << (r - 1n))) >> r : und(ins); } for (let i = 0; i < (Q ? 2 : 1); i++) (tmp[i] < 0n ? I64 : U64)[d + i] = tmp[i]; return; }
    const sz = i6 >= 32 ? 2 : i6 >= 16 ? 1 : 0, b = 8 << sz, right = 2 * b - i6, left = i6 - b;
    if (A >= 8 && A < 10) { // narrow
      const uo = A === 9 && U, ins64 = sz === 2, rnd = Q ? 2 ** (right - 1) : 0, src = A === 9 ? (U ? UA : SA)[sz + 1] : A === 8 && U ? SA[sz + 1] : UA[sz + 1], n = 8 >> sz, o = d * 8 >> sz, a = m * 8 >> (sz + 1);
      for (let i = 0; i < n; i++) { let v = src[a + i]; v = ins64 ? Number((v + BigInt(rnd)) >> BigInt(right)) : Math.floor((v + rnd) / 2 ** right); tmp[i] = A === 9 ? (uo ? satU : satS)(v, b) : U ? satU(v, b) : ins64 ? Number(BigInt.asIntN(32, BigInt(v))) : v; } put(UA[sz], o, n); return; }
    if (A === 10) { const S = arr(sz, U), n = 8 >> sz, a = m * 8 >> sz, o = d * 8 >> (sz + 1); for (let i = 0; i < n; i++) tmp[i] = sz === 2 ? BigInt(S[a + i]) << BigInt(left) : S[a + i] * 2 ** left; put(SA[sz + 1], o, n); return; }
    const T = arr(sz, U), n = (Q ? 16 : 8) >> sz, a = m * 8 >> sz, o = d * 8 >> sz;
    for (let i = 0; i < n; i++) { const x = T[a + i], z = T[o + i];
      switch (A) { case 0: tmp[i] = Math.floor(x / 2 ** right); break; case 1: tmp[i] = z + Math.floor(x / 2 ** right); break;
        case 2: tmp[i] = Math.floor((x + 2 ** (right - 1)) / 2 ** right); break; case 3: tmp[i] = z + Math.floor((x + 2 ** (right - 1)) / 2 ** right); break;
        case 4: { const k = right === 32 ? 0 : (2 ** b - 1) >>> right; tmp[i] = z & ~k | (right === 32 ? 0 : UA[sz][a + i] >>> right); break; }
        case 5: tmp[i] = U ? x << left | z & (1 << left) - 1 : x << left; break; case 6: tmp[i] = satU(x * 2 ** left, b); break; case 7: tmp[i] = (U ? satU : satS)(x * 2 ** left, b); break; default: und(ins); } }
    put(T, o, n);
  }
  function diff(ins, U, A, sz, d, n, m, scalar) {
    if (scalar === undefined && (A === 4 || A === 6)) { const W = SA[sz + 1], c = 8 << sz, a = n * 8 >> (sz + 1), b = m * 8 >> (sz + 1), N = 8 >> sz, big = sz === 2;
      for (let i = 0; i < N; i++) { let v = A === 4 ? W[a + i] + W[b + i] : W[a + i] - W[b + i]; tmp[i] = big ? Number(BigInt.asIntN(32, (v + (U ? 1n << 31n : 0n)) >> 32n)) : Math.floor((v + (U ? 2 ** (c - 1) : 0)) / 2 ** c); } put(SA[sz], d * 8 >> sz, N); return; }
    const S = arr(sz, U), W = arr(sz + 1, U), N = 8 >> sz, a = n * 8 >> sz, aw = n * 8 >> (sz + 1), b = m * 8 >> sz, o = d * 8 >> (sz + 1), big = sz === 2;
    const cv = big ? BigInt : x => x;
    for (let i = 0; i < N; i++) { const x = A === 1 || A === 3 ? W[aw + i] : cv(S[a + i]), y = scalar !== undefined ? cv(S[scalar]) : cv(S[b + i]), z = W[o + i], ab = x > y ? x - y : y - x;
      switch (A) { case 0: case 1: tmp[i] = x + y; break; case 2: case 3: tmp[i] = x - y; break; case 5: tmp[i] = z + ab; break; case 7: tmp[i] = ab; break;
        case 8: tmp[i] = z + x * y; break; case 10: tmp[i] = z - x * y; break; case 12: tmp[i] = x * y; break;
        case 9: tmp[i] = big ? z + 2n * x * y : satS(z + 2 * x * y, 32); break; case 11: tmp[i] = big ? z - 2n * x * y : satS(z - 2 * x * y, 32); break; case 13: tmp[i] = big ? 2n * x * y : satS(2 * x * y, 32); break;
        case 14: { let p = 0; for (let k = 0; k < 8; k++) if (Number(y) >> k & 1) p ^= Number(x) << k; tmp[i] = p; break; } default: und(ins); } }
    put(W, o, N);
  }
  function misc(ins, d, m, Q) {
    const A = ins >>> 16 & 3, B = ins >>> 7 & 15, sz = ins >>> 18 & 3, n = (Q ? 16 : 8) >> sz, a = m * 8 >> sz, o = d * 8 >> sz, op = Q;
    if (A === 0) {
      if (B < 3) { const g = 8 >> B, e = 1 << sz; for (let i = 0; i < (Q ? 16 : 8); i += g) for (let k = 0; k < g; k += e) for (let q = 0; q < e; q++) tmp[i + k + q] = U8[m * 8 + i + g - e - k + q]; put(U8, d * 8, Q ? 16 : 8); return; }
      if (B === 4 || B === 5 || B === 12 || B === 13) { const u = B & 1, S = arr(sz, u), W = arr(sz + 1, u), oo = o >> 1; for (let i = 0; i < n / 2; i++) { const v = sz === 2 ? BigInt(S[a + 2 * i]) + BigInt(S[a + 2 * i + 1]) : S[a + 2 * i] + S[a + 2 * i + 1]; tmp[i] = B > 8 ? W[oo + i] + v : v; } put(W, oo, n / 2); return; }
      if (B === 8 || B === 9) { for (let i = 0; i < n; i++) { const x = UA[sz][a + i], y = SA[sz][a + i] < 0 ? ~SA[sz][a + i] : SA[sz][a + i]; tmp[i] = B === 9 ? Math.clz32(x) - 32 + (8 << sz) : Math.clz32(y) - 33 + (8 << sz); } put(UA[sz], o, n); return; }
      if (B === 10) { for (let i = 0; i < n; i++) { let c = 0; for (let v = U8[a + i]; v; v >>= 1) c += v & 1; tmp[i] = c; } put(U8, o, n); return; }
      if (B === 11) { for (let i = 0; i < (Q ? 4 : 2); i++) tmp[i] = ~I32[m * 2 + i]; put(I32, d * 2, Q ? 4 : 2); return; }
    }
    if (A === 1) { const fl = B & 8, S = fl ? F32 : SA[sz]; const f = [x => x > 0 ? -1 : 0, x => x >= 0 ? -1 : 0, x => x === 0 ? -1 : 0, x => x <= 0 ? -1 : 0, x => x < 0 ? -1 : 0, 0, Math.abs, x => -x][B & 7]; if (!f) und(ins);
      for (let i = 0; i < n; i++) tmp[i] = f(S[a + i]); put((B & 7) > 5 ? S : SA[sz], o, n); return; }
    if (A === 2) {
      if (B === 0) { for (let i = 0; i < (Q ? 2 : 1); i++) { const t = U64[d + i]; U64[d + i] = U64[m + i]; U64[m + i] = t; } return; }
      const T = UA[sz];
      if (B === 1) { for (let i = 0; i < n; i += 2) { const t = T[o + i + 1]; T[o + i + 1] = T[a + i]; T[a + i] = t; } return; }
      if (B === 2 || B === 3) { const l = []; if (B === 2) { for (let i = 0; i < n; i++) l.push(T[o + i]); for (let i = 0; i < n; i++) l.push(T[a + i]); for (let i = 0; i < n; i++) { T[o + i] = l[2 * i]; T[a + i] = l[2 * i + 1]; } }
        else { for (let i = 0; i < n; i++) l.push(T[o + i], T[a + i]); for (let i = 0; i < n; i++) { T[o + i] = l[i]; T[a + i] = l[n + i]; } } return; }
      if (B === 4 || B === 5) { const N = 8 >> sz, kind = B === 4 ? op ? 1 : 0 : op ? 3 : 2, W = kind === 3 ? UA[sz + 1] : kind === 0 ? UA[sz + 1] : SA[sz + 1], b = 8 << sz, aa = m * 8 >> (sz + 1);
        for (let i = 0; i < N; i++) { const v = W[aa + i]; tmp[i] = kind === 0 ? sz === 2 ? Number(v & 0xffffffffn) : v : (kind === 2 ? satS : satU)(Number(v), b); } put(UA[sz], d * 8 >> sz, N); return; }
      if (B === 6) { const N = 8 >> sz, k = 8 << sz; for (let i = 0; i < N; i++) tmp[i] = sz === 2 ? BigInt(U32[a + i]) << 32n : U32 && UA[sz][a + i] * 2 ** k; put(UA[sz + 1], d * 8 >> (sz + 1), N); return; }
    }
    if (A === 3) { const N = Q ? 4 : 2, s = m * 2, t = d * 2, k = B; let f, S = F32, W = F32;
      if (k === 8 || k === 9) { f = k & 1 ? x => 1 / Math.sqrt(x) : x => 1 / x; if (k & 0 && 0) und(ins); } else if (k === 10) f = x => 1 / x; else if (k === 11) f = x => 1 / Math.sqrt(x);
      else if (k === 12) { S = I32; f = x => x; } else if (k === 13) { S = U32; f = x => x; } else if (k === 14) { W = I32; f = X.f2i; } else if (k === 15) { W = I32; f = X.f2u; } else und(ins);
      for (let i = 0; i < N; i++) tmp[i] = f(S[s + i]); put(W, t, N); return; }
    und(ins);
  }
  function dp(ins) {
    const U = ins >>> 24 & 1, d = (ins >>> 22 & 1) << 4 | ins >>> 12 & 15, n = (ins >>> 7 & 1) << 4 | ins >>> 16 & 15, m = (ins >>> 5 & 1) << 4 | ins & 15, Q = ins >>> 6 & 1, sz = ins >>> 20 & 3, A = ins >>> 8 & 15;
    if (!(ins >>> 23 & 1)) return same(ins, U, A, ins >>> 4 & 1, sz, Q, d, n, m);
    if (ins >>> 4 & 1) return !(ins >>> 7 & 1) && !(ins >>> 19 & 7) ? modImm(ins, d, Q) : shift(ins, U, d, m, Q);
    if (sz === 3) {
      if (!U) { const k = A, t = []; for (let i = 0; i < (Q ? 16 : 8); i++) { const j = i + k, L = Q ? 16 : 8; t[i] = j < L ? U8[n * 8 + j] : U8[m * 8 + j - L]; } for (let i = 0; i < t.length; i++) U8[d * 8 + i] = t[i]; return; }
      if (!(A >> 3)) return misc(ins, d, m, Q);
      if (A < 12) { const len = ((A & 3) + 1) * 8; for (let i = 0; i < 8; i++) { const x = U8[m * 8 + i]; tmp[i] = x < len ? U8[n * 8 + x] : Q ? U8[d * 8 + i] : 0; } put(U8, d * 8, 8); return; }
      const i4 = ins >>> 16 & 15; if (i4 & 1) dup(d, Q, 8, U8[m * 8 + (i4 >> 1)]); else if (i4 & 2) dup(d, Q, 16, U16[m * 4 + (i4 >> 2)]); else dup(d, Q, 32, I32[m * 2 + (i4 >> 3)]); return;
    }
    if (!Q) return diff(ins, U, A, sz, d, n, m);
    // by scalar
    const M = ins >>> 5 & 1, vm = ins & 15, idx = sz === 1 ? (vm & 7) * 4 + (M << 1 | vm >> 3) : vm * 2 + M;
    if (A === 2 || A === 6 || A === 10 || A === 3 || A === 7 || A === 11) return diff(ins, U, { 2: 8, 6: 10, 10: 12, 3: 9, 7: 11, 11: 13 }[A], sz, d, n, 0, idx);
    const fl = A & 1 && A < 12, S = fl ? F32 : SA[sz], cn = (U ? 16 : 8) >> sz, a = n * 8 >> sz, o = d * 8 >> sz, y = S[idx], bits = 8 << sz;
    for (let i = 0; i < cn; i++) { const x = S[a + i], z = S[o + i], p = fl ? Math.fround(x * y) : A >= 12 ? satS(Math.floor((2 * x * y + (A === 13 ? 2 ** (bits - 1) : 0)) / 2 ** bits), bits) : Math.imul(x, y); tmp[i] = A < 2 ? z + p : A < 6 ? z - p : p; }
    put(S, o, cn);
  }
  return { ls, dp, dup, U8, I8, U16, I16 };
}
