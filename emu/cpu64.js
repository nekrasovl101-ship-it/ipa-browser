// ARM64 -> WebAssembly translator.
// One guest function becomes one wasm function; every place it can be (re)entered is a case of the br_table at the top.
// Guest registers live in guest memory at CTX between calls and in wasm locals inside a function.
import { mem, buf, dv, HOST, HOST_END, RET, cpu } from './cpu.js';
import { slowV } from './neon64.js';

export const CTX = 0x1f800000, CTX_SIZE = 1024;
export const XI = new Int32Array(buf, CTX, 128);       // x<i> = XI[2i] (low), XI[2i+1] (high); sp = 31
export const XB = new BigInt64Array(buf, CTX, 64);
export const VF = new Float32Array(buf, CTX + 512, 128), VD = new Float64Array(buf, CTX + 512, 64);
export const PC = 64, TT = 68;
// Swift programs need pointers above 4 GB: hi64(1) gives every code address the high word 1. Memory access uses the low word only.
export let HI = 0, CB = 0; export const hi64 = base => { HI = 1; CB = base; };
const up = a => HI ? 0x100000000 + a : a;
const O_PC = 256, O_NZ = 264, O_T = 272;

// ---------- locals
const LV = 33, A = 65, B = 66, C = 67, FA = 68, FB = 69, NZ = 70, PL = 71, T0 = 72, T1 = 73, WA = 74, WB = 75, TF = 76, TD = 77, DA = 78, DB = 79, TV = 80, TW = 81;
const LOCALS = [[32, 0x7e], [32, 0x7b], [5, 0x7e], [6, 0x7f], [1, 0x7d], [3, 0x7c], [2, 0x7b]];

let c, pc, ins, ux, mx, uv, mv, cur, nest, idx, nblk, fk, rlen;
const op = (...b) => { for (const x of b) c.push(x); };
const uleb = n => { n = n >>> 0; while (n > 127) { c.push(n & 127 | 128); n >>>= 7; } c.push(n); };
const i32c = n => { c.push(0x41); n |= 0; for (;;) { const b = n & 127; n >>= 7; if (n === 0 && !(b & 64) || n === -1 && b & 64) { c.push(b); return; } c.push(b | 128); } };
const i64c = v => { c.push(0x42); v = BigInt.asIntN(64, BigInt(v)); if (v >= -0x40000000n && v < 0x40000000n) { let n = Number(v); for (;;) { const b = n & 127; n >>= 7; if (n === 0 && !(b & 64) || n === -1 && b & 64) { c.push(b); return; } c.push(b | 128); } } for (;;) { const b = Number(v & 127n); v >>= 7n; if (v === 0n && !(b & 64) || v === -1n && b & 64) { c.push(b); return; } c.push(b | 128); } };
const get = l => c.push(0x20, l), set = l => c.push(0x21, l), tee = l => c.push(0x22, l);
const V = (o, ...im) => { c.push(0xfd); uleb(o); for (const x of im) c.push(x); };
const v0 = () => V(12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
const IF = t => { c.push(0x04, t ?? 0x40); nest++; }, ELSE = () => c.push(0x05), END = () => { c.push(0x0b); nest--; };
// integer opcodes, 32-bit form; the 64-bit form is a fixed distance away
const I = { eqz: 0x45, eq: 0x46, ne: 0x47, lts: 0x48, ltu: 0x49, gts: 0x4a, gtu: 0x4b, les: 0x4c, leu: 0x4d, ges: 0x4e, geu: 0x4f, clz: 0x67, ctz: 0x68, add: 0x6a, sub: 0x6b, mul: 0x6c, divs: 0x6d, divu: 0x6e, and: 0x71, or: 0x72, xor: 0x73, shl: 0x74, shrs: 0x75, shru: 0x76, rotl: 0x77, rotr: 0x78 };
const io = (n, sf) => { const o = I[n]; c.push(sf ? o + (o >= 0x67 ? 0x12 : 0xb) : o); };
const wrap = () => c.push(0xa7), extu = () => c.push(0xad), exts = () => c.push(0xac);

// ---------- registers
const gx = r => { if (r === 31) return i64c(0); ux[r] = 1; get(r + 1); };
const gsp = r => { ux[r] = 1; get(r + 1); };
const sx = r => { if (r === 31) return c.push(0x1a); mx[r] = 1; set(r + 1); };
const ssp = r => { mx[r] = 1; set(r + 1); };
const gr = (r, sf) => { if (sf) gx(r); else if (r === 31) i32c(0); else { gx(r); wrap(); } };
const sr = (r, sf) => { if (!sf) extu(); sx(r); };
const k = (v, sf) => sf ? i64c(v) : i32c(Number(BigInt.asIntN(32, BigInt(v))));
const gv = r => { uv[r] = 1; get(LV + r); }, sv = r => { mv[r] = 1; set(LV + r); };
const gf = (r, d) => { gv(r); V(d ? 0x21 : 0x1f, 0); };
const sf_ = (r, d) => { set(d ? TD : TF); v0(); get(d ? TD : TF); V(d ? 0x22 : 0x20, 0); sv(r); };
const lowv = q => { if (!q) { i64c(0); V(0x1e, 1); } };       // clear the upper half of the vector on the stack
const svq = (r, q) => { lowv(q); sv(r); };

// ---------- flags. fk describes where the current flags are: packed in NZ, or still as saved operands
const B0 = BigInt;
function cond(cc) { // pushes i32 0/1
  const inv = cc & 1, t = cc & 14;
  if (cc >= 14) return i32c(1);
  if (fk.k === 'sub' && t !== 6) {
    const s = fk.sf, a = () => get(s ? FA : WA), b = () => fk.imm !== null ? k(fk.imm, s) : get(s ? FB : WB);
    if (t === 4) { a(); b(); io('sub', s); k(0, s); io(inv ? 'ges' : 'lts', s); return; }
    if (t === 0 && fk.imm === 0n) { a(); io('eqz', s); if (inv) io('eqz'); return; }
    a(); b(); io({ 0: ['eq', 'ne'], 2: ['geu', 'ltu'], 8: ['gtu', 'leu'], 10: ['ges', 'lts'], 12: ['gts', 'les'] }[t][inv], s); return;
  }
  if (fk.k === 'res') { // logical result: C = V = 0
    const s = fk.sf, a = () => get(s ? FA : WA);
    if (t === 2 || t === 6 || t === 8) return i32c(inv);
    a(); if (t === 0) { io('eqz', s); if (inv) io('eqz'); return; } k(0, s); io({ 4: ['lts', 'ges'], 10: ['ges', 'lts'], 12: ['gts', 'les'] }[t][inv], s); return;
  }
  if (fk.k === 'f') {
    const a = () => get(DA), b = () => get(DB); // f64 compare: eq 61 ne 62 lt 63 gt 64 le 65 ge 66
    if (t === 6) { a(); a(); op(0x62); b(); b(); op(0x62); io('or'); if (inv) io('eqz'); return; }
    a(); b(); const [o, n] = { 0: [0x61, 0], 2: [0x63, 1], 4: [0x63, 0], 8: [0x65, 1], 10: [0x66, 0], 12: [0x64, 0] }[t]; op(o); if (n ^ inv) io('eqz'); return;
  }
  mat(); const bit = b => { get(NZ); if (b) { i32c(b); io('shru'); } i32c(1); io('and'); };
  switch (t) {
    case 0: bit(2); break; case 2: bit(1); break; case 4: bit(3); break; case 6: bit(0); break;
    case 8: get(NZ); i32c(6); io('and'); i32c(2); io('eq'); break;
    case 10: bit(3); bit(0); io('eq'); break;
    case 12: bit(3); bit(0); io('eq'); bit(2); io('eqz'); io('and'); break;
  }
  if (inv) io('eqz');
}
function mat() { // pack flags into NZ
  if (fk.k === 'p') return; const f = fk;
  if (f.k === 'f') { // unordered 3, less 8, equal 6, greater 2
    i32c(8); i32c(6); i32c(2); i32c(3); get(DA); get(DB); op(0x64); op(0x1b); get(DA); get(DB); op(0x61); op(0x1b); get(DA); get(DB); op(0x63); op(0x1b); set(NZ);
  } else {
    const s = f.sf, a = () => get(s ? FA : WA), b = () => f.k === 'res' ? k(0, s) : f.imm !== null ? k(f.imm, s) : get(s ? FB : WB), r = s ? B : T0;
    if (f.k === 'add') { a(); b(); io('add', s); set(r); } else { a(); b(); io('sub', s); set(r); }
    get(r); k(0, s); io('lts', s); i32c(3); io('shl'); get(r); io('eqz', s); i32c(2); io('shl'); io('or');
    if (f.k === 'sub') { a(); b(); io('geu', s); i32c(1); io('shl'); io('or'); a(); b(); io('xor', s); a(); get(r); io('xor', s); io('and', s); k(0, s); io('lts', s); io('or'); }
    if (f.k === 'add') { get(r); a(); io('ltu', s); i32c(1); io('shl'); io('or'); a(); get(r); io('xor', s); b(); get(r); io('xor', s); io('and', s); k(0, s); io('lts', s); io('or'); }
    set(NZ);
  }
  fk = { k: 'p' };
}
// result of a logical op is on the stack: keep it for the flags, leave it on the stack
const flRes = s => { tee(s ? FA : WA); fk = { k: 'res', sf: s }; };

// ---------- control flow
const exit = () => { c.push(0x0c); uleb(nblk - cur + nest); };
const leave = t => { i32c(t); set(PL); exit(); };
function goto(t) {
  const j = idx.get(t); if (j === undefined) return leave(t);
  if (j > cur) { c.push(0x0c); uleb(j - cur - 1 + nest); return; }
  i32c(CTX); i32c(CTX); op(0x28, 2); uleb(O_T); i32c(8 + (pc - t >> 2)); io('sub'); tee(T0); op(0x36, 2); uleb(O_T);
  get(T0); i32c(0); io('lts'); IF(); leave(t); END(); i32c(j); set(0); c.push(0x0c); uleb(nblk - 1 - cur + nest);
}
function brIf(t) { const j = idx.get(t); if (j > cur) { c.push(0x0d); uleb(j - cur - 1 + nest); } else { IF(); goto(t); END(); } }
const und = () => { i32c(ins); i32c(pc); op(0x10, 1); };
const slow = (...regs) => { const d = ins & 31; for (const r of new Set([d, ins >>> 5 & 31, ins >>> 16 & 31, ...regs])) { i32c(CTX); gv(r); V(11, 0); uleb(512 + r * 16); } i32c(ins); op(0x10, 0); i32c(CTX); V(0, 0); uleb(512 + d * 16); sv(d); };

// ---------- integer data processing
function shiftReg(r, ty, n, sf) { gr(r, sf); if (n) { k(n, sf); io(['shl', 'shru', 'shrs', 'rotr'][ty], sf); } }
function extReg(r, o, n, sf) { // extended register operand
  gx(r); switch (o) { case 0: i64c(255); io('and', 1); break; case 1: i64c(65535); io('and', 1); break; case 2: i64c(0xffffffffn); io('and', 1); break; case 4: op(0xc2); break; case 5: op(0xc3); break; case 6: op(0xc4); break; }
  if (n) { i64c(n); io('shl', 1); } if (!sf) wrap();
}
export function bitMask(N, immr, imms, sf) {
  const l = 31 - Math.clz32(N << 6 | ~imms & 63), e = 1 << l, S = imms & e - 1, R = immr & e - 1; if (l < 1 || S === e - 1) return null;
  let m = (1n << B0(S + 1)) - 1n; const E = B0(e); m = (m >> B0(R) | m << (E - B0(R))) & (1n << E) - 1n; let r = 0n; for (let i = 0; i < 64; i += e) r |= m << B0(i); return sf ? r : r & 0xffffffffn;
}
function addsub(sub, S, sf, pushA, pushB, imm, setD) {
  if (!S) { pushA(); pushB(); io(sub ? 'sub' : 'add', sf); return setD(); }
  const a = sf ? FA : WA, b = sf ? FB : WB; pushA(); set(a);
  if (imm !== null && !sub && imm) { imm = -imm; sub = 1; } // cmn #n is cmp #-n
  if (imm === null) { pushB(); set(b); }
  fk = { k: sub ? 'sub' : 'add', sf, imm };
  if (setD) { get(a); if (imm === null) get(b); else k(imm, sf); io(sub ? 'sub' : 'add', sf); setD(); }
}
function dpImm() {
  const sf = ins >>> 31, rd = ins & 31, rn = ins >>> 5 & 31, o = ins >>> 23 & 7;
  if (o < 2) { const im = (ins >> 5 << 13 >> 11) | ins >>> 29 & 3; i64c(up(sf ? (pc & -4096) + im * 4096 : pc + im)); return sx(rd); }
  if (o === 2) { const S = ins >>> 29 & 1, im = B0(ins >>> 10 & 4095) << (ins >>> 22 & 1 ? 12n : 0n); const ga = () => { gsp(rn); if (!sf) wrap(); };
    if (!S && !im) { ga(); if (!sf) extu(); return ssp(rd); }
    return addsub(ins >>> 30 & 1, S, sf, ga, () => k(im, sf), im, S && rd === 31 ? null : () => { if (!sf) extu(); S ? sx(rd) : ssp(rd); }); }
  if (o === 4) { const m = bitMask(ins >>> 22 & 1, ins >>> 16 & 63, ins >>> 10 & 63, sf), q = ins >>> 29 & 3; if (m === null) return und();
    if (q === 1 && rn === 31) { k(m, sf); if (!sf) extu(); return ssp(rd); }
    gr(rn, sf); k(m, sf); io(['and', 'or', 'xor', 'and'][q], sf); if (q === 3) flRes(sf); if (!sf) extu(); return q === 3 ? sx(rd) : ssp(rd); }
  if (o === 5) { const q = ins >>> 29 & 3, h = B0(ins >>> 21 & 3) * 16n, v = B0(ins >>> 5 & 65535) << h;
    if (q === 3) { gx(rd); i64c((sf ? 0xffffffffffffffffn : 0xffffffffn) & ~(0xffffn << h)); io('and', 1); i64c(v); io('or', 1); } else i64c(q === 2 ? v : sf ? ~v : ~v & 0xffffffffn); return sx(rd); }
  const r = ins >>> 16 & 63, s = ins >>> 10 & 63, n = sf ? 64 : 32;
  if (o === 6) { const q = ins >>> 29 & 3, W = s >= r ? s - r + 1 : s + 1, M = (1n << B0(W)) - 1n;
    if (q === 0) { gr(rn, sf); k(n - 1 - s, sf); io('shl', sf); k(s >= r ? n - 1 - s + r : r - s - 1, sf); io('shrs', sf); return sr(rd, sf); }
    const src = () => { gx(rn); if (s >= r) { if (!sf && (r || 1)) { i64c(0xffffffffn); io('and', 1); } if (r) { i64c(r); io('shru', 1); } if (W < n - r) { i64c(M); io('and', 1); } } else { i64c(M); io('and', 1); i64c(n - r); io('shl', 1); } };
    if (q === 2) { src(); return sx(rd); }
    const D = s >= r ? M : M << B0(n - r); gx(rd); i64c((sf ? 0xffffffffffffffffn : 0xffffffffn) & ~D); io('and', 1); src(); if (s >= r) { i64c(M); io('and', 1); } io('or', 1); return sx(rd); }
  if (o === 7) { const rm = r & 31; if (rn === rm) { gr(rn, sf); k(s, sf); io('rotr', sf); } else if (!s) gr(rm, sf); else { gr(rm, sf); k(s, sf); io('shru', sf); gr(rn, sf); k(n - s, sf); io('shl', sf); io('or', sf); } return sr(rd, sf); }
  und();
}
function umulh() { // stack: a b -> high 64 bits
  set(B); set(A); const h = l => { get(l); i64c(32); io('shru', 1); }, lo = l => { get(l); i64c(0xffffffffn); io('and', 1); };
  lo(A); lo(B); io('mul', 1); i64c(32); io('shru', 1); h(A); lo(B); io('mul', 1); io('add', 1); set(C);
  h(A); h(B); io('mul', 1); h(C); io('add', 1); lo(A); h(B); io('mul', 1); lo(C); io('add', 1); i64c(32); io('shru', 1); io('add', 1);
}
function dpReg() {
  const sf = ins >>> 31, rd = ins & 31, rn = ins >>> 5 & 31, rm = ins >>> 16 & 31, o = ins >>> 24 & 31, q = ins >>> 29 & 3;
  if (o === 10) { const ty = ins >>> 22 & 3, n = ins >>> 10 & 63, N = ins >>> 21 & 1;
    if (q === 1 && rn === 31) { shiftReg(rm, ty, n, sf); if (N) { k(-1, sf); io('xor', sf); } return sr(rd, sf); }
    gr(rn, sf); shiftReg(rm, ty, n, sf); if (N) { k(-1, sf); io('xor', sf); } io(['and', 'or', 'xor', 'and'][q], sf); if (q === 3) flRes(sf); return sr(rd, sf); }
  if (o === 11) { const S = q & 1, sub = q >> 1, ext = ins >>> 21 & 1;
    if (ext) return addsub(sub, S, sf, () => { gsp(rn); if (!sf) wrap(); }, () => extReg(rm, ins >>> 13 & 7, ins >>> 10 & 7, sf), null, S && rd === 31 ? null : () => { if (!sf) extu(); S ? sx(rd) : ssp(rd); });
    return addsub(sub, S, sf, () => gr(rn, sf), () => shiftReg(rm, ins >>> 22 & 3, ins >>> 10 & 63, sf), rm === 31 && S && sub ? 0n : null, S && rd === 31 ? null : () => sr(rd, sf)); }
  if (o === 27) { const ra = ins >>> 10 & 31, t = ins >>> 21 & 7, neg = ins >>> 15 & 1;
    if (t === 0) { if (ra === 31 && !neg) { gr(rn, sf); gr(rm, sf); io('mul', sf); } else { gr(ra, sf); gr(rn, sf); gr(rm, sf); io('mul', sf); io(neg ? 'sub' : 'add', sf); } return sr(rd, sf); }
    if (t === 1 || t === 5) { const e = () => t === 1 ? op(0xc4) : (i64c(0xffffffffn), io('and', 1)); if (ra !== 31 || neg) gx(ra); gx(rn); e(); gx(rm); e(); io('mul', 1); if (ra !== 31 || neg) io(neg ? 'sub' : 'add', 1); return sx(rd); }
    if (t === 6) { gx(rn); gx(rm); umulh(); return sx(rd); }
    if (t === 2) { gx(rn); gx(rm); umulh(); get(A); i64c(63); io('shrs', 1); get(B); io('and', 1); io('sub', 1); get(B); i64c(63); io('shrs', 1); get(A); io('and', 1); io('sub', 1); return sx(rd); }
    return und(); }
  const p = ins >>> 21 & 7, cc = ins >>> 12 & 15;
  if (o === 26) {
    if (p === 0 && !(ins >>> 10 & 63)) { // adc / sbc: a + (sub ? ~b : b) + carry
      const S = q & 1, sub = q >> 1, a = sf ? A : T0, b = sf ? C : T1; cond(2); set(PL); gr(rn, sf); set(a); gr(rm, sf); if (sub) { k(-1, sf); io('xor', sf); } set(b);
      get(a); get(b); io('add', sf); get(PL); if (sf) extu(); io('add', sf);
      if (S) { const r = sf ? B : WA; tee(r); get(r); k(0, sf); io('lts', sf); i32c(3); io('shl'); get(r); io('eqz', sf); i32c(2); io('shl'); io('or');
        get(r); get(a); io('ltu', sf); get(r); get(a); io('eq', sf); get(PL); io('and'); io('or'); i32c(1); io('shl'); io('or'); // carry out
        get(a); get(r); io('xor', sf); get(b); get(r); io('xor', sf); io('and', sf); k(0, sf); io('lts', sf); io('or'); set(NZ); fk = { k: 'p' }; }
      return sr(rd, sf); }
    if (p === 2 && q & 1) { const nz = ins & 15, im = ins >>> 11 & 1; cond(cc); set(PL); const sub = q >> 1; addsub(sub, 1, sf, () => gr(rn, sf), () => gr(rm, sf), im ? B0(rm) : null, null); mat(); get(NZ); i32c(nz); get(PL); op(0x1b); set(NZ); return; }
    if (p === 4) { const o2 = ins >>> 10 & 3, inv = q >> 1; if (rn === 31 && rm === 31 && (o2 || inv)) { cond(cc ^ 1); if (inv && !o2) { set(T0); i32c(0); get(T0); io('sub'); if (sf) { exts(); return sx(rd); } return sr(rd, 0); } if (!inv) { extu(); return sx(rd); } }
      gr(rn, sf); gr(rm, sf); if (inv) { k(-1, sf); io('xor', sf); } if (o2) { k(1, sf); io('add', sf); } cond(cc); op(0x1b); return sr(rd, sf); }
    if (p === 6 && !(q >> 1)) { const f = ins >>> 10 & 63;
      if (f === 2 || f === 3) { const a = sf ? A : T0, b = sf ? B : T1, t = sf ? 0x7e : 0x7f; gr(rn, sf); set(a); gr(rm, sf); tee(b); io('eqz', sf); IF(t); k(0, sf); ELSE();
        if (f === 3) { get(b); k(-1, sf); io('eq', sf); IF(t); k(0, sf); get(a); io('sub', sf); ELSE(); get(a); get(b); io('divs', sf); END(); } else { get(a); get(b); io('divu', sf); } END(); return sr(rd, sf); }
      if (f >= 8 && f < 12) { gr(rn, sf); gr(rm, sf); io(['shl', 'shru', 'shrs', 'rotr'][f - 8], sf); return sr(rd, sf); }
      if (f >= 16 && f < 24) { gr(rn, 0); gx(rm); i32c(f); op(0x10, 2); extu(); return sx(rd); } return und(); }
    if (p === 6) { const f = ins >>> 10 & 63; if (rm === 1) { if (f >= 24 || rn === 31) return; return; } // pointer authentication: keys are never set
      if (f === 4) { gr(rn, sf); io('clz', sf); return sr(rd, sf); } if (f === 5) { const a = sf ? A : T0; gr(rn, sf); tee(a); get(a); k(1, sf); io('shrs', sf); io('xor', sf); io('clz', sf); return subone(rd, sf); }
      if (f > 3) return und(); const a = sf ? A : T0, m = sf ? [0x5555555555555555n, 0x3333333333333333n, 0x0f0f0f0f0f0f0f0fn, 0x00ff00ff00ff00ffn] : [0x55555555n, 0x33333333n, 0x0f0f0f0fn, 0x00ff00ffn];
      const sw = (n, M) => { set(a); get(a); k(n, sf); io('shru', sf); k(M, sf); io('and', sf); get(a); k(M, sf); io('and', sf); k(n, sf); io('shl', sf); io('or', sf); };
      gr(rn, sf); if (f === 0) { sw(1, m[0]); sw(2, m[1]); sw(4, m[2]); } sw(8, m[3]); if (f !== 1) { if (sf) sw(16, 0x0000ffff0000ffffn); else { i32c(16); io('rotl'); } if (sf && f !== 2) { i64c(32); io('rotl', 1); } } return sr(rd, sf); }
  }
  und();
}
const subone = (rd, sf) => { // cls: clz(x ^ x>>1) counts the sign bit too
  k(1, sf); io('sub', sf); sr(rd, sf); };

// ---------- memory. A signed offset below zero is added to the base before wrapping.
function ea(rn, off = 0) { gsp(rn); if (off < 0) { i64c(off); io('add', 1); off = 0; } wrap(); return off; }
const LD = [[0x2d, 0x31, 0x30, 0x2c], [0x2f, 0x33, 0x32, 0x2e], [0x28, 0x35, 0x34, 0], [0x29, 0x29, 0, 0]]; // by size: u32 load, (unsigned 64), s64, s32
function loadX(sz, opc, rt, off) { // address on stack
  if (opc === 1) { op([0x31, 0x33, 0x35, 0x29][sz], 0); uleb(off); } else if (opc === 2) { op([0x30, 0x32, 0x34][sz], 0); uleb(off); } else { op([0x2c, 0x2e][sz], 0); uleb(off); extu(); }
  sx(rt);
}
const storeX = (sz, off) => { op([0x3c, 0x3d, 0x3e, 0x37][sz], 0); uleb(off); };
function loadV(l, rt, off) { // l: log2 bytes
  if (l === 4) { V(0, 0); uleb(off); } else if (l === 3) { V(0x5d, 0); uleb(off); } else if (l === 2) { V(0x5c, 0); uleb(off); } else { op(l ? 0x2f : 0x2d, 0); uleb(off); set(T0); v0(); get(T0); V(0x1c, 0); } sv(rt);
}
const storeV = (l, rt, off, lane = 0) => { gv(rt); if (l === 4) { V(11, 0); uleb(off); } else { V(0x58 + l, 0); uleb(off); c.push(lane); } };
function access(V_, sz, opc, rt, off, addr) { // addr pushes the address and returns the immediate offset
  if (V_) { const l = opc & 2 ? 4 : sz; if (opc & 1) { const o = addr(); loadV(l, rt, o); } else { const o = addr(); storeV(l, rt, o); } return; }
  if (sz === 3 && opc === 2) return; if (opc) { const o = addr(); return loadX(sz, opc, rt, o); } const o = addr(); gx(rt); storeX(sz, o);
}
const bump = (rn, n) => { gsp(rn); i64c(n); io('add', 1); ssp(rn); };
function ldst() {
  const V_ = ins >>> 26 & 1, sz = ins >>> 30, rt = ins & 31, rn = ins >>> 5 & 31, g = ins >>> 27 & 7, h = ins >>> 24 & 3;
  if (g === 3 && h === 0) { const a = pc + (ins << 8 >> 13 << 2), l = () => { i32c(a); return 0; }; if (V_) { if (sz === 3) return und(); l(); return loadV(sz + 2, rt, 0); } if (sz === 3) return; l(); return loadX(sz === 1 ? 3 : 2, sz === 2 ? 2 : 1, rt, 0); }
  if (g === 5) { if (sz === 3) return und(); const m = ins >>> 23 & 3, L = ins >>> 22 & 1, l = V_ ? sz + 2 : sz === 2 ? 3 : 2, im = (ins << 10 >> 25) * (1 << l), rt2 = ins >>> 10 & 31, post = m === 1; if (m === 3) bump(rn, im); const o = post || m === 3 ? 0 : im, n = 1 << l;
    if (L) { let b = 0; if (!V_ && (rt === rn || rt2 === rn) && m !== 1 && m !== 3) { gsp(rn); set(C); b = 1; } const ad = q => { if (b) { get(C); if (q < 0) { i64c(q); io('add', 1); q = 0; } wrap(); return q; } return ea(rn, q); };
      for (const [r, q] of [[rt, o], [rt2, o + n]]) { const f = ad(q); if (V_) loadV(l, r, f); else loadX(l, sz === 1 ? 2 : 1, r, f); } }
    else for (const [r, q] of [[rt, o], [rt2, o + n]]) { const f = ea(rn, q); if (V_) storeV(l, r, f); else { gx(r); storeX(l, f); } }
    if (post) bump(rn, im); return; }
  if (g === 7) {
    const opc = ins >>> 22 & 3, l = V_ && opc & 2 ? 4 : sz;
    if (h & 1) { const im = (ins >>> 10 & 4095) << l; return access(V_, sz, opc, rt, im, () => ea(rn, im)); }
    if (!(ins >>> 21 & 1)) { const im = ins << 11 >> 23, m = ins >>> 10 & 3; if (m === 0 || m === 2) return access(V_, sz, opc, rt, im, () => ea(rn, im));
      if (m === 3) { gsp(rn); i64c(im); io('add', 1); set(C); access(V_, sz, opc, rt, 0, () => { get(C); wrap(); return 0; }); get(C); ssp(rn); return; }
      gsp(rn); set(C); access(V_, sz, opc, rt, 0, () => { get(C); wrap(); return 0; }); get(C); i64c(im); io('add', 1); return ssp(rn); }
    if ((ins >>> 10 & 3) === 2) { const rm = ins >>> 16 & 31, e = ins >>> 13 & 7, s = ins >>> 12 & 1; return access(V_, sz, opc, rt, 0, () => { gsp(rn); extReg(rm, e, s ? l : 0, 1); io('add', 1); wrap(); return 0; }); }
    if ((ins >>> 10 & 3) === 0 && !V_) { // LSE atomics
      const rs = ins >>> 16 & 31, o3 = ins >>> 15 & 1, o = ins >>> 12 & 7; if (o3 && o === 4) { const q = ea(rn); return loadX(sz, 1, rt, q); } if (o3 && o) return und();
      gsp(rn); wrap(); set(T0); gx(rs); set(B); get(T0); op([0x31, 0x33, 0x35, 0x29][sz], 0, 0); set(A); get(T0);
      if (o3) get(B); else if (o === 0) { get(A); get(B); io('add', 1); } else if (o === 1) { get(A); get(B); i64c(-1); io('xor', 1); io('and', 1); } else if (o === 2) { get(A); get(B); io('xor', 1); } else if (o === 3) { get(A); get(B); io('or', 1); }
      else { const sg = o < 6, x = r => { get(r); if (sz < 3) sg ? op(0xc2 + sz) : (i64c([255, 65535, 0xffffffffn][sz]), io('and', 1)); }; get(A); get(B); x(A); x(B); io((o & 1 ? 'lt' : 'gt') + (sg ? 's' : 'u'), 1); op(0x1b); }
      storeX(sz, 0); if (rt !== 31) { get(A); sx(rt); } return; }
    return und(); }
  if (g === 1 && !V_ && h === 0) { // exclusive, ordered, compare and swap; threads switch only between functions, so nothing can interfere
    const o2 = ins >>> 23 & 1, L = ins >>> 22 & 1, o1 = ins >>> 21 & 1, rs = ins >>> 16 & 31, rt2 = ins >>> 10 & 31;
    if (o2 && !o1) { if (L) { const q = ea(rn); return loadX(sz, 1, rt, q); } const q = ea(rn); gx(rt); return storeX(sz, q); }
    const ld8 = [0x31, 0x33, 0x35, 0x29];
    if (o2 && o1) { gsp(rn); wrap(); set(T0); get(T0); op(ld8[sz], 0, 0); tee(A); gx(rs); if (sz < 3) { i64c([255, 65535, 0xffffffffn][sz]); io('and', 1); } io('eq', 1); IF(); get(T0); gx(rt); storeX(sz, 0); END(); get(A); return sx(rs); }
    if (!o1) { if (L) { const q = ea(rn); return loadX(sz, 1, rt, q); } gx(rt); set(A); gsp(rn); wrap(); get(A); storeX(sz, 0); i64c(0); return sx(rs); }
    if (sz < 2) { const n = sz ? 3 : 2, w = 1 << n; gsp(rn); wrap(); set(T0); get(T0); op(ld8[n], 0, 0); set(A); get(T0); op(ld8[n], 0); uleb(w); set(B); const eq = (l, r) => { get(l); gx(r); if (!sz) { i64c(0xffffffffn); io('and', 1); } io('eq', 1); }; eq(A, rs); eq(B, rs + 1); io('and'); IF(); get(T0); gx(rt); storeX(n, 0); get(T0); gx(rt + 1); storeX(n, w); END(); get(A); sx(rs); get(B); return sx(rs + 1); } // casp
    const w = 1 << sz; gsp(rn); wrap(); set(T0); if (L) { get(T0); loadX(sz, 1, rt, 0); get(T0); return loadX(sz, 1, rt2, w); } get(T0); gx(rt); storeX(sz, 0); get(T0); gx(rt2); storeX(sz, w); i64c(0); return sx(rs); }
  if (g === 3 && h === 1 && !V_) { const opc = ins >>> 22 & 3, im = ins << 11 >> 23; return access(0, sz, opc, rt, im, () => ea(rn, im)); }
  if (g === 1 && V_) return ldstV(); und();
}
function ldstV() { // LD1-4 / ST1-4
  const q = ins >>> 30 & 1, single = ins >>> 24 & 1, post = ins >>> 23 & 1, L = ins >>> 22 & 1, rm = ins >>> 16 & 31, sz = ins >>> 10 & 3, rn = ins >>> 5 & 31, rt = ins & 31; let bytes; const a = () => get(T0); gsp(rn); wrap(); set(T0);
  const el = (l, r, lane, off) => { a(); gv(r); if (L) { V(0x54 + l, 0); uleb(off); c.push(lane); sv(r); } else { V(0x58 + l, 0); uleb(off); c.push(lane); } };
  if (!single) { const o = ins >>> 12 & 15, n = { 0: 4, 2: 4, 4: 3, 6: 3, 7: 1, 8: 2, 10: 2 }[o]; if (!n) return und(); const w = q ? 16 : 8; bytes = n * w;
    if (o & 2) for (let i = 0; i < n; i++) { a(); const r = rt + i & 31; if (L) loadV(q ? 4 : 3, r, i * w); else storeV(q ? 4 : 3, r, i * w); }
    else { if (L) for (let i = 0; i < n; i++) { v0(); sv(rt + i & 31); } for (let e = 0; e < w >> sz; e++) for (let i = 0; i < n; i++) el(sz, rt + i & 31, e, (e * n + i) << sz); } }
  else { const R = ins >>> 21 & 1, o = ins >>> 13 & 7, S = ins >>> 12 & 1, n = (o & 1) * 2 + R + 1; let l = o >> 1; if (l === 3) { l = sz; for (let i = 0; i < n; i++) { a(); V(7 + l, 0); uleb(i << l); svq(rt + i & 31, q); } } else { let lane = q << 3 | S << 2 | sz; if (l === 1) lane >>= 1; else if (l === 2) { if (sz & 1) { l = 3; lane = q; } else lane >>= 2; } for (let i = 0; i < n; i++) el(l, rt + i & 31, lane, i << l); } bytes = n << l; }
  if (post) { gsp(rn); if (rm === 31) i64c(bytes); else gx(rm); io('add', 1); ssp(rn); }
}

// ---------- scalar floating point (f64 opcodes are f32 + 0xe; comparisons + 6)
const fo = (o, d) => op(o + (d ? 0xe : 0));
const FC = { add: 0x92, sub: 0x93, mul: 0x94, div: 0x95, min: 0x96, max: 0x97, abs: 0x8b, neg: 0x8c, ceil: 0x8d, floor: 0x8e, trunc: 0x8f, near: 0x90, sqrt: 0x91, copysign: 0x98 };
const fc = (n, d) => fo(FC[n], d), fk_ = (x, d) => { const b = new DataView(new ArrayBuffer(8)); if (d) { b.setFloat64(0, x, true); op(0x44); for (let i = 0; i < 8; i++) c.push(b.getUint8(i)); } else { b.setFloat32(0, x, true); op(0x43); for (let i = 0; i < 4; i++) c.push(b.getUint8(i)); } };
function rnd(m, d) { // n p m z a x i -> value on stack rounded
  if (m === 4) { const t = d ? TD : TF, ty = d ? 0x7c : 0x7d; tee(t); fc('trunc', d); fk_(0, d); fk_(1, d); get(t); fc('copysign', d); get(t); get(t); fc('trunc', d); fc('sub', d); fc('abs', d); fk_(.5, d); op(d ? 0x63 : 0x5d); op(0x1b); fc('add', d); get(t); fc('copysign', d); // t copied sign keeps -0
    return; }
  fc({ 0: 'near', 1: 'ceil', 2: 'floor', 3: 'trunc', 6: 'near', 7: 'near' }[m], d);
}
const minmaxnm = (n, m, d, w) => { gf(n, d); gf(m, d); fc(w, d); gf(m, d); gf(n, d); gf(n, d); gf(n, d); op(d ? 0x62 : 0x5c); op(0x1b); gf(n, d); gf(m, d); fc('add', d); gf(n, d); gf(m, d); fc('add', d); op(d ? 0x61 : 0x5b); op(0x1b); };
function nanSel(n, m, d, w) { // number wins over NaN
  const eq = d ? 0x61 : 0x5b, ty = d ? 0x7c : 0x7d; gf(n, d); gf(n, d); op(eq); IF(ty); gf(m, d); gf(m, d); op(eq); IF(ty); gf(n, d); gf(m, d); fc(w, d); ELSE(); gf(n, d); END(); ELSE(); gf(m, d); END(); }
const expImm = (b, d) => { const s = b >> 7, e = (b >> 4 & 7 ^ 4) - 3, f = 1 + (b & 15) / 16; return (s ? -1 : 1) * f * 2 ** e; };
const trunc = (sf, d, u) => op(0xfc, (sf ? 4 : 0) + (d ? 2 : 0) + (u ? 1 : 0));
const conv = (sf, d, u) => op((d ? 0xb7 : 0xb2) + (sf ? 2 : 0) + (u ? 1 : 0));
function fp() {
  const ft = ins >>> 22 & 3, d = ft & 1, rd = ins & 31, rn = ins >>> 5 & 31, rm = ins >>> 16 & 31, sf = ins >>> 31;
  if (ins >>> 24 & 1) { // fmadd family; single precision goes through f64, which makes the product exact
    const o1 = ins >>> 21 & 1, o0 = ins >>> 15 & 1, ra = ins >>> 10 & 31; if (ft > 1) return und(); const g = r => { gf(r, d); if (!d) op(0xbb); }; g(ra); if (o1) fc('neg', 1); g(rn); g(rm); fc('mul', 1); fc(o0 ^ o1 ? 'sub' : 'add', 1); if (!d) op(0xb6); return sf_(rd, d); }
  if (!(ins >>> 21 & 1)) { const s = 64 - (ins >>> 10 & 63), o = ins >>> 16 & 7; if (ft > 1) return und(); if (o < 2) { gf(rn, d); fk_(2 ** s, d); fc('mul', d); trunc(sf, d, o); return sr(rd, sf); } gr(rn, sf); conv(sf, d, o & 1); fk_(2 ** -s, d); fc('mul', d); return sf_(rd, d); }
  const lo = ins >>> 10 & 63;
  if (lo === 0) { const rm_ = ins >>> 19 & 3, o = ins >>> 16 & 7;
    if (o === 6) { if (rm_ === 1) { gv(rn); V(0x1d, 1); return sx(rd); } if (ft === 3) { gv(rn); V(0x19, 0); extu(); return sx(rd); } gv(rn); if (sf) V(0x1d, 0); else { V(0x1b, 0); extu(); } return sx(rd); }
    if (o === 7) { if (rm_ === 1) { gv(rd); gx(rn); V(0x1e, 1); return sv(rd); } v0(); if (sf) { gx(rn); V(0x1e, 0); } else { gr(rn, 0); if (ft === 3) { i32c(65535); io('and'); } V(0x1c, 0); } return sv(rd); }
    if (ft > 1) return und(); if (o === 2 || o === 3) { gr(rn, sf); conv(sf, d, o & 1); return sf_(rd, d); } gf(rn, d); if (o < 2) { if (rm_ < 3) rnd(rm_, d); } else rnd(4, d); trunc(sf, d, o & 1); return sr(rd, sf); }
  if ((lo & 7) === 4) { if (ft > 1) return und(); fk_(expImm(ins >>> 13 & 255), d); return sf_(rd, d); }
  if ((lo & 15) === 8) { const z = ins >>> 3 & 1; if (ft > 1) return und(); gf(rn, d); if (!d) op(0xbb); set(DA); if (z) fk_(0, 1); else { gf(rm, d); if (!d) op(0xbb); } set(DB); fk = { k: 'f' }; return; }
  if ((lo & 31) === 16) { const o = ins >>> 15 & 63;
    if (o === 4 || o === 5 || o === 7 || ft === 3) { if (o === 7 || ft === 3) return slow(); gf(rn, d); if (o === 5) op(0xbb); else op(0xb6); return sf_(rd, o === 5); }
    if (o === 0) { v0(); gv(rn); if (d) { V(0x1d, 0); V(0x1e, 0); } else { V(0x1b, 0); V(0x1c, 0); } return sv(rd); } gf(rn, d); if (o < 4) fc(['', 'abs', 'neg', 'sqrt'][o], d); else if (o >= 8 && o < 16) rnd(o - 8, d); else return und(); return sf_(rd, d); }
  if (ft > 1) return und(); const cc = ins >>> 12 & 15;
  if ((lo & 3) === 1) { cond(cc); set(PL); gf(rn, d); if (!d) op(0xbb); set(DA); gf(rm, d); if (!d) op(0xbb); set(DB); fk = { k: 'f' }; mat(); get(NZ); i32c(ins & 15); get(PL); op(0x1b); set(NZ); return; }
  if ((lo & 3) === 3) { gf(rn, d); gf(rm, d); cond(cc); op(0x1b); return sf_(rd, d); }
  if ((lo & 3) === 2) { if (cc === 6 || cc === 7) nanSel(rn, rm, d, cc === 6 ? 'max' : 'min'); else { gf(rn, d); gf(rm, d); if (cc === 8) { fc('mul', d); fc('neg', d); } else if (cc < 6) fc(['mul', 'div', 'add', 'sub', 'max', 'min'][cc], d); else return und(); } return sf_(rd, d); }
  und();
}

// ---------- vectors
const ADD = [0x6e, 0x8e, 0xae, 0xce], SUB = [0x71, 0x91, 0xb1, 0xd1], MUL = [0, 0x95, 0xb5, 0xd5], NEG = [0x61, 0x81, 0xa1, 0xc1], SHL = [0x6b, 0x8b, 0xab, 0xcb], SPLAT = [15, 16, 17, 18];
const shuf = m => V(13, ...m);
const lanes = (l, f) => { const n = 16 >> l, m = []; for (let i = 0; i < n; i++) for (let b = 0, s = f(i, n); b < 1 << l; b++) m.push((s << l) + b); return m; };
const cmpI = (sz, w, u) => { const t = { eq: 0, lt: 2, gt: 4, le: 6, ge: 8 }[w]; if (sz < 3) V(0x23 + sz * 10 + t + (t && u ? 1 : 0)); else if (u) { throw 'slow'; } else V({ eq: 0xd6, lt: 0xd8, gt: 0xd9, le: 0xda, ge: 0xdb }[w]); };
const FV = { add: 0xe4, sub: 0xe5, mul: 0xe6, div: 0xe7, min: 0xe8, max: 0xe9 }, fv = (n, d) => V(FV[n] + (d ? 12 : 0)), fcm = (n, d) => V({ eq: 0x41, ne: 0x42, lt: 0x43, gt: 0x44, le: 0x45, ge: 0x46 }[n] + (d ? 6 : 0));
const FU = { abs: [0xe0, 0xec], neg: [0xe1, 0xed], sqrt: [0xe3, 0xef], ceil: [0x67, 0x74], floor: [0x68, 0x75], trunc: [0x69, 0x7a], near: [0x6a, 0x94] }, fu = (n, d) => V(FU[n][d]);
function vmovImm(rd, q) {
  const cm = ins >>> 12 & 15, o = ins >>> 29 & 1, b = B0((ins >>> 16 & 7) << 5 | ins >>> 5 & 31); let v, bic = 0, orr = 0; const rep = (x, n) => { let r = 0n; for (let i = 0; i < 64; i += n) r |= x << B0(i); return r; };
  if (cm < 8) { v = rep(b << B0((cm >> 1) * 8), 32); orr = cm & 1; } else if (cm < 12) { v = rep(b << B0((cm >> 1 & 1) * 8), 16); orr = cm & 1; } else if (cm < 14) v = rep(cm & 1 ? b << 16n | 0xffffn : b << 8n | 0xffn, 32);
  else if (cm === 14) { if (o) { v = 0n; for (let i = 0; i < 8; i++) if (b >> B0(i) & 1n) v |= 0xffn << B0(i * 8); return cv(v, q, rd); } v = rep(b, 8); return cv(v, q, rd); }
  else { const x = expImm(Number(b)), t = new DataView(new ArrayBuffer(8)); if (o) { t.setFloat64(0, x); return cv(t.getBigUint64(0), 1, rd); } if (ins >>> 11 & 1) return slow(); t.setFloat32(0, x); return cv(rep(B0(t.getUint32(0)), 32), q, rd); }
  if (orr) { gv(rd); vc(v); V(o ? 0x4f : 0x50); return svq(rd, q); } cv(o ? ~v & 0xffffffffffffffffn : v, q, rd);
}
const vc = v => { const a = []; for (let i = 0; i < 8; i++) a.push(Number(v >> B0(i * 8) & 255n)); V(12, ...a, ...a); };
const cv = (v, q, rd) => { vc(v); svq(rd, q); };
const narrow = l => lanes(l, (i, n) => i < n / 2 ? i * 2 : n + i * 2 - n);  // even lanes of a then b
function simd() {
  const q = ins >>> 30 & 1, U = ins >>> 29 & 1, sc = ins >>> 28 & 1, x = ins >>> 24 & 1, sz = ins >>> 22 & 3, rd = ins & 31, rn = ins >>> 5 & 31, rm = ins >>> 16 & 31, d = sz & 1, a = sz >> 1;
  const nm = f => { gv(rn); gv(rm); f(); svq(rd, q); }, mark = c.length, st = nest; const n1 = f => { gv(rn); f(); svq(rd, q); };
  if (sc) { // scalar forms
    if (!x) {
      if ((ins >>> 21 & 7) === 0 && !U && (ins >>> 10 & 1)) { const im = rm, l = 31 - Math.clz32(im & -im), i = im >> l + 1; v0(); gv(rn); V([0x16, 0x19, 0x1b, 0x1d][l], i); V([0x17, 0x1a, 0x1c, 0x1e][l], 0); return sv(rd); }
      const b = ins >>> 10 & 2047, o = ins >>> 12 & 31;
      if ((ins >>> 17 & 31) === 24 && (ins >>> 10 & 3) === 2) { if (U && o === 13) { gv(rn); V(d ? 0x21 : 0x1f, 0); gv(rn); V(d ? 0x21 : 0x1f, 1); fc('add', d); return sf_(rd, d); } if (!U && o === 27) { v0(); gv(rn); V(0x1d, 0); gv(rn); V(0x1d, 1); io('add', 1); V(0x1e, 0); return sv(rd); } return slow(); }
      if ((ins >>> 17 & 31) === 16 && (ins >>> 10 & 3) === 2) { if (o === 29 && !a) { gv(rn); if (d) V(0x1d, 0); else V(0x1b, 0); conv(d, d, U); return sf_(rd, d); } if (o === 27 && a) { v0(); gf(rn, d); trunc(d, d, U); V(d ? 0x1e : 0x1c, 0); return sv(rd); } return slow(); }
      if (ins >>> 21 & 1 && ins >>> 10 & 1) { const t = ins >>> 11 & 31; if (t === 16 && sz === 3) { gv(rn); gv(rm); V(U ? 0xd1 : 0xce); lowv(0); return sv(rd); } if (U && a && t === 26) { gf(rn, d); gf(rm, d); fc('sub', d); fc('abs', d); return sf_(rd, d); } }
      return slow();
    }
    if (!(ins >>> 10 & 1)) { const o = ins >>> 12 & 15; if ((o === 9 || o === 1 || o === 5) && a && !U) { const l = d ? ins >>> 11 & 1 : ins >>> 10 & 2 | ins >>> 21 & 1, m = ins >>> 16 & 31; if (o !== 9) gf(rd, d); gf(rn, d); gv(m); V(d ? 0x21 : 0x1f, l); fc('mul', d); if (o !== 9) fc(o === 1 ? 'add' : 'sub', d); return sf_(rd, d); } return slow(ins >>> 16 & 15); }
    const ih = ins >>> 19 & 15, sh = ins >>> 16 & 127, o = ins >>> 11 & 31; if (ih & 8) { const n = 128 - sh; if (o === 0) { v0(); gv(rn); V(0x1d, 0); i64c(Math.min(n, U ? 64 : 63)); if (U && n === 64) { op(0x1a, 0x1a); i64c(0); } else io(U ? 'shru' : 'shrs', 1); V(0x1e, 0); return sv(rd); } if (o === 10 && !U) { v0(); gv(rn); V(0x1d, 0); i64c(sh - 64); io('shl', 1); V(0x1e, 0); return sv(rd); } } return slow();
  }
  if (x) { // by element, shift by immediate, modified immediate
    if (!(ins >>> 10 & 1)) { const o = ins >>> 12 & 15, H = ins >>> 11 & 1, L = ins >>> 21 & 1, M = ins >>> 20 & 1;
      if (a && !U && (o === 9 || o === 1 || o === 5)) { if (o !== 9) gv(rd); gv(rn); gv(rm); const l = d ? H : H << 1 | L; V(d ? 0x21 : 0x1f, l); V(d ? 0x14 : 0x13); fv('mul', d); if (o !== 9) fv(o === 1 ? 'add' : 'sub', d); return svq(rd, q); }
      if ((sz === 1 || sz === 2) && (o === 8 && !U || U && (o === 0 || o === 4))) { const l = sz === 1 ? H << 2 | L << 1 | M : H << 1 | L, r = sz === 1 ? rm & 15 : rm; if (o !== 8) gv(rd); gv(rn); gv(r); V(sz === 1 ? 0x19 : 0x1b, l); V(SPLAT[sz]); V(MUL[sz]); if (o !== 8) V(o === 0 ? ADD[sz] : SUB[sz]); return svq(rd, q); }
      return slow(rm & 15); }
    const ih = ins >>> 19 & 15; if (!ih) return vmovImm(rd, q); const l = 31 - Math.clz32(ih), n = 8 << l, im = ins >>> 16 & 127, o = ins >>> 11 & 31, r = 2 * n - im, l_ = im - n;
    if (o === 0 || o === 2) { if (o === 2) gv(rd); if (r === n && U) v0(); else { gv(rn); i32c(Math.min(r, n - 1)); V(SHL[l] + (U ? 2 : 1)); } if (o === 2) V(ADD[l]); return svq(rd, q); }
    if (o === 10 && !U) { gv(rn); i32c(l_); V(SHL[l]); return svq(rd, q); }
    if (o === 20) { gv(rn); V([0x87, 0xa7, 0xc7][l] + q + U * 2); if (l_) { i32c(l_); V(SHL[l + 1]); } return sv(rd); }
    if (o === 16 && !U) { if (q) gv(rd); else v0(); gv(rn); i32c(r); V(SHL[l + 1] + 2); shuf(lanes(l, (i, N) => q ? i < N / 2 ? i : N + (i - N / 2) * 2 : i < N / 2 ? N + i * 2 : 0)); return sv(rd); }
    return slow(); }
  if (!(ins >>> 21 & 1)) {
    if (U && !(ins >>> 10 & 1) && !(ins >>> 15 & 1) && !sz) { const p = ins >>> 11 & 15; gv(rn); gv(rm); const m = []; for (let i = 0; i < 16; i++) m.push(q ? i + p : i < 8 ? (i + p < 8 ? i + p : i + p - 8 + 16) : 0); shuf(m); return svq(rd, q); }
    if (!sz && ins >>> 10 & 1 && !(ins >>> 15 & 1)) { const im = rm, l = 31 - Math.clz32(im & -im), i = im >> l + 1, o = ins >>> 11 & 15, ex = (r, i) => { gv(r); V([0x16, 0x19, 0x1b, 0x1d][l], i); }, rp = [0x17, 0x1a, 0x1c, 0x1e][l];
      if (U) { gv(rd); ex(rn, o >> l); V(rp, i); return sv(rd); } if (o === 0) { ex(rn, i); V(SPLAT[l]); return svq(rd, q); } if (o === 1) { gr(rn, l === 3); V(SPLAT[l]); return svq(rd, q); }
      if (o === 3) { gv(rd); gr(rn, l === 3); V(rp, i); return sv(rd); } if (o === 7) { ex(rn, i); if (l < 3) extu(); return sx(rd); } if (o === 5) { gv(rn); V([0x15, 0x18, 0x1b][l], i); if (q) { exts(); } else extu(); return sx(rd); } return und(); }
    if (!U && (ins >>> 10 & 3) === 2 && !(ins >>> 15 & 1)) { const o = ins >>> 12 & 7, h = o >> 2, W = q ? 16 : 8, n = W >> sz; const pick = i => { switch (o & 3) { case 1: return i < n / 2 ? i * 2 + h : 16 / (1 << sz) + (i - n / 2) * 2 + h; case 2: return (i & 1 ? 16 >> sz : 0) + (i & -2) + h; case 3: return (i & 1 ? 16 >> sz : 0) + (i >> 1) + h * n / 2; } }; if (!(o & 3)) return und(); gv(rn); gv(rm); shuf(lanes(sz, i => i < n ? pick(i) : 0)); return svq(rd, q); }
    if (!U && !sz && !(ins >>> 10 & 3) && !(ins >>> 15 & 1)) { const len = ins >>> 13 & 3, tbx = ins >>> 12 & 1; if (!len && !tbx) return nm(() => V(14)); return slow(rn, rn + 1 & 31, rn + 2 & 31, rn + 3 & 31); }
    if (ins >>> 10 & 1 || ins >>> 15 & 1) return slow(); return und(); }
  if (!(ins >>> 10 & 1)) {
    if (ins >>> 11 & 1) { const g = ins >>> 17 & 15, o = ins >>> 12 & 31; if (g === 8) return slow(); if (g) return ins >>> 24 === 0x4e ? slow() : und(); // two-register misc
      if (a || o < 24 || U || o === 29) switch (U << 5 | o) {
        case 0: case 1: case 32: { const g = [3, 1, 2][(U << 5 | o) === 32 ? 2 : o], w = (1 << g - sz) - 1; gv(rn); gv(rn); shuf(lanes(sz, i => i ^ w)); return svq(rd, q); }
        case 5: return n1(() => V(0x62)); case 37: if (sz === 0) return n1(() => V(0x4d)); break;
        case 8: case 9: case 10: case 40: case 41: return n1(() => { v0(); cmpI(sz, { 8: 'gt', 9: 'eq', 10: 'lt', 40: 'ge', 41: 'le' }[U << 5 | o]); });
        case 11: return n1(() => V(NEG[sz] - 1)); case 43: return n1(() => V(NEG[sz]));
        case 18: gv(q ? rd : rn); if (!q) { op(0x1a); v0(); gv(rn); shuf(lanes(sz, (i, N) => i < N / 2 ? N + i * 2 : 0)); return sv(rd); } gv(rn); shuf(lanes(sz, (i, N) => i < N / 2 ? i : N + (i - N / 2) * 2)); return sv(rd);
        case 22: if (!d) break; if (q) gv(rd); gv(rn); V(0x5e); if (q) shuf([0, 1, 2, 3, 4, 5, 6, 7, 16, 17, 18, 19, 20, 21, 22, 23]); return sv(rd);
        case 23: if (!d) break; gv(rn); if (q) { gv(rn); shuf([8, 9, 10, 11, 12, 13, 14, 15, 0, 0, 0, 0, 0, 0, 0, 0]); } V(0x5f); return sv(rd);
        case 12: case 13: case 14: case 44: case 45: if (a) return n1(() => { v0(); fcm({ 12: 'gt', 13: 'eq', 14: 'lt', 44: 'ge', 45: 'le' }[U << 5 | o], d); }); break;
        case 15: if (a) return n1(() => fu('abs', d)); break; case 47: if (a) return n1(() => fu('neg', d)); break; case 63: if (a) return n1(() => fu('sqrt', d)); break;
        case 24: case 25: case 56: case 57: break;
        case 29: case 61: if (!a && !d) return n1(() => V(U ? 0xfb : 0xfa)); if (!a) { gv(rn); V(0x1d, 0); conv(1, 1, U); V(0x14); gv(rn); V(0x1d, 1); conv(1, 1, U); V(0x22, 1); return sv(rd); } break;
        case 27: case 59: if (a && !d) return n1(() => V(U ? 0xf9 : 0xf8)); if (a) { gv(rn); V(0x21, 0); trunc(1, 1, U); V(18); gv(rn); V(0x21, 1); trunc(1, 1, U); V(0x1e, 1); return sv(rd); } break;
      }
      if (!U && o === 24 && !a) return n1(() => fu('near', d)); if (!U && o === 25) return n1(() => fu(a ? 'trunc' : 'floor', d)); if (!U && o === 24 && a) return n1(() => fu('ceil', d));
      return slow(); }
    const o = ins >>> 12 & 15; if ((o === 12 || o === 8 || o === 10) && sz < 3) { if (o !== 12) gv(rd); gv(rn); gv(rm); V([0x9c, 0xbc, 0xdc][sz] + q + U * 2); if (o !== 12) V(o === 8 ? ADD[sz + 1] : SUB[sz + 1]); return sv(rd); } // three different
    if ((o < 4) && sz < 3) { const e = [0x87, 0xa7, 0xc7][sz] + q + U * 2; gv(rn); if (!(o & 1)) V(e); gv(rm); V(e); V(o < 2 ? ADD[sz + 1] : SUB[sz + 1]); return sv(rd); } return slow();
  }
  const o = ins >>> 11 & 31; // three same
  const pair = f => { gv(rn); gv(rm); const l = f.l, w = q ? 16 >> l : 8 >> l, N = 16 >> l, ix = o => lanes(l, i => i < w / 2 ? i * 2 + o : i < w ? N + (i - w / 2) * 2 + o : 0); shuf(ix(0)); gv(rn); gv(rm); shuf(ix(1)); f.f(); return svq(rd, q); };
  try {
    if (o === 3) { const t = U << 2 | sz; if (t < 4) { if (t === 2 && rn === rm) { gv(rn); return svq(rd, q); } gv(rn); gv(rm); if (t === 3) V(0x4d); V([0x4e, 0x4f, 0x50, 0x50][t]); return svq(rd, q); } if (t === 4) return nm(() => V(0x51)); if (t === 5) { gv(rn); gv(rm); gv(rd); V(0x52); } else { if (t === 6) { gv(rn); gv(rd); } else { gv(rd); gv(rn); } gv(rm); V(0x52); } return svq(rd, q); }
    if (o < 24) switch (o) {
      case 16: return nm(() => V(U ? SUB[sz] : ADD[sz])); case 19: if (!U && sz) return nm(() => V(MUL[sz])); break; case 18: if (sz) { gv(rd); gv(rn); gv(rm); V(MUL[sz]); V(U ? SUB[sz] : ADD[sz]); return svq(rd, q); } break;
      case 17: if (U) return nm(() => cmpI(sz, 'eq')); return nm(() => { V(0x4e); v0(); cmpI(sz, 'eq'); V(0x4d); }); case 6: return nm(() => cmpI(sz, 'gt', U)); case 7: return nm(() => cmpI(sz, 'ge', U));
      case 12: case 13: if (sz < 3) return nm(() => V([0x76, 0x96, 0xb6][sz] + (o === 12 ? 2 : 0) + U)); break;
      case 1: if (sz < 2) return nm(() => V([0x6f, 0x8f][sz] + U)); break; case 5: if (sz < 2) return nm(() => V([0x72, 0x92][sz] + U)); break;
      case 23: if (!U) return pair({ l: sz, f: () => V(ADD[sz]) }); break; case 20: case 21: if (sz < 3) return pair({ l: sz, f: () => V([0x76, 0x96, 0xb6][sz] + (o === 20 ? 2 : 0) + U) }); break;
    } else switch (U << 6 | a << 5 | o) {
      case 26: return nm(() => fv('add', d)); case 58: return nm(() => fv('sub', d)); case 64 + 27: return nm(() => fv('mul', d)); case 64 + 31: return nm(() => fv('div', d)); case 30: return nm(() => fv('max', d)); case 62: return nm(() => fv('min', d));
      case 25: case 57: gv(rd); gv(rn); gv(rm); fv('mul', d); fv(a ? 'sub' : 'add', d); return svq(rd, q);
      case 28: return nm(() => fcm('eq', d)); case 64 + 28: return nm(() => fcm('ge', d)); case 96 + 28: return nm(() => fcm('gt', d));
      case 96 + 26: return nm(() => { fv('sub', d); fu('abs', d); }); case 64 + 26: return pair({ l: d ? 3 : 2, f: () => fv('add', d) }); case 64 + 30: return pair({ l: d ? 3 : 2, f: () => fv('max', d) }); case 96 + 30: return pair({ l: d ? 3 : 2, f: () => fv('min', d) });
    }
  } catch (e) { if (e !== 'slow') throw e; c.length = mark; nest = st; }
  slow();
}

// ---------- branches and system
function sys() {
  const o = ins >>> 24, rn = ins >>> 5 & 31;
  if ((o & 0x7c) === 0x14) { const t = pc + (ins << 6 >> 4) | 0; if (o & 0x80) { i64c(up(pc + 4)); sx(30); return leave(t); } return goto(t); }
  if (o === 0x54) { const t = pc + (ins << 8 >> 13 << 2); const cc = ins & 15; if (cc >= 14) return goto(t); cond(cc); return brIf(t); }
  if ((o & 0x7e) === 0x34) { gr(ins & 31, ins >>> 31); io('eqz', ins >>> 31); if (o & 1) io('eqz'); return brIf(pc + (ins << 8 >> 13 << 2)); }
  if ((o & 0x7e) === 0x36) { const b = ins >>> 31 << 5 | ins >>> 19 & 31; gx(ins & 31); i64c(1n << B0(b)); io('and', 1); io('eqz', 1); if (o & 1) io('eqz'); return brIf(pc + (ins << 13 >> 18 << 2)); }
  if ((o & 0xfe) === 0xd6) { const k_ = ins >>> 21 & 15; if ((k_ & 7) === 1) { gx(rn); wrap(); set(PL); i64c(up(pc + 4)); sx(30); return exit(); } if ((k_ & 7) === 0) { gx(rn); wrap(); set(PL); return exit(); } if (k_ === 2) { gx(ins >>> 10 & 3 && rn === 31 ? 30 : rn); wrap(); set(PL); return exit(); } return und(); }
  if (o === 0xd5) {
    const s = ins >>> 5 & 0x7fff, L = ins >>> 21 & 1, r = ins & 31; if ((ins >>> 19 & 3) === 0) return; // hints and barriers
    if (s === 0x5a10) { if (L) { mat(); get(NZ); i32c(28); io('shl'); extu(); return sx(r); } gx(r); wrap(); i32c(28); io('shru'); set(NZ); fk = { k: 'p' }; return; }
    if (s === 0x5a20 || s === 0x5a21) { if (L) { i64c(0); sx(r); } return; } if (s === 0x5e83 || s === 0x5e82) { i32c(cpu.tlsAt || 0); op(0x29, 0, 0); return sx(r); }
    if (s === 0x5f02 || s === 0x5f01 || s === 0x5f06) { op(0x10, 3); op(0xb0 + 1 - 1); return sx(r); } if (s === 0x5f00) { i64c(24000000); return sx(r); } if (s === 0x5807) { i64c(4); return sx(r); } if (s === 0x5801) { i64c(0x84448004n); return sx(r); }
    if ((ins >>> 19 & 3) === 1) { if ((ins >>> 5 & 0x3fff) === 0x1ba1 || (ins & 0xffffe0) === 0xb7420) { gsp(r); if (r === 31) { op(0x1a); i64c(0); } i64c(-64); io('and', 1); wrap(); i32c(0); i32c(64); op(0xfc, 11, 0); } return; } return und(); }
  und();
}
function gen() {
  const g = ins >>> 25 & 15;
  if ((g & 14) === 8) return dpImm(); if ((g & 14) === 10) return sys(); if ((g & 5) === 4) return ldst(); if ((g & 7) === 5) return dpReg();
  if ((g & 7) === 7) { if ((ins >>> 28 & 7) === 1 && !(ins >>> 24 & 1 && 0)) return fp(); if (!(ins >>> 31)) return simd(); } und();
}

// ---------- flag liveness: 1 sets, 2 uses, 4 kills
// Compilers move repeated code, compares included, into tiny functions, so a call may hand flags over in either direction:
// look at what the start of the called function does with them.
function flIn(p) {
  if (p < 0x1000 || p >= CTX) return 4;
  for (let i = 0; i < 32; i++, p += 4) { const w = dv.getUint32(p, true), o = w >>> 24, f = (o & 0xfc) === 0x94 ? 4 : fl(w); if (f & 2) return 2; if (f) return (w >>> 26) === 0x35 && (w >>> 21 & 7) === 2 ? 0 : 4; if ((o & 0xfc) === 0x14) p += (w << 6 >> 4) - 4; else if (isEnd(w) || target(w, p)) return 4; }
  return 4;
}
const small = 32 * 4; // functions up to this size keep the flags for their caller
function fl(w, p) {
  if (p && !cpu.keepNZ && w >>> 26 === 0x25) return flIn(p + (w << 6 >> 4));
  const o = w >>> 24, m = o & 31, S = o >> 5 & 1;
  if (o === 0x54) return 2; if ((o & 0xfc) === 0x94 || (o & 0xfe) === 0xd6) return cpu.keepNZ ? 0 : 4; if ((o & 0x7e) === 0x34 || (o & 0x7e) === 0x36) return 0;
  if (m === 17 || m === 11) return S ? 1 : 0; if (m === 18 && !(w >>> 23 & 1) || m === 10) return (o >> 5 & 3) === 3 ? 1 : 0;
  if (m === 26) { const p = w >>> 21 & 7; return p === 0 ? 2 | S : p === 2 ? 3 : p === 4 ? 2 : 0; }
  if ((w & 0xff20fc07) === 0x1e202000 || (w & 0xff20fc00) === 0x1e202000) return 1; if ((w & 0xff200c00) === 0x1e200400) return 3; if ((w & 0xff200c00) === 0x1e200c00) return 2;
  if (o === 0xd5 && (w >>> 5 & 0x7fff) === 0x5a10) return w >>> 21 & 1 ? 2 : 1; return 0;
}
const target = (w, p) => { const o = w >>> 24; if ((o & 0xfc) === 0x14) return p + (w << 6 >> 4) | 0; if (o === 0x54 || (o & 0x7e) === 0x34) return p + (w << 8 >> 13 << 2); if ((o & 0x7e) === 0x36) return p + (w << 13 >> 18 << 2); return 0; };
cpu.keepNZ = 0; // tests set this to see flags after a return
const isEnd = w => { const o = w >>> 24; return (o & 0xfc) === 0x14 || (o & 0xfe) === 0xd6 && (w >>> 21 & 7) !== 1 || o === 0xd4 && (w & 0x1f) === 0 && (w >>> 21 & 7) === 1; };
const isCall = w => (w >>> 26) === 0x25 || (w & 0xfe600000) >>> 0 === 0xd6200000 && (w >>> 21 & 7) === 1;

const mark = [], bad = new Set(); let starts = null; // sorted function start addresses
export function setStarts(a) { starts = starts ? Int32Array.from([...starts, ...a]).sort() : Int32Array.from(a).sort(); }
function bounds(p) { if (!starts || !starts.length) return [p, 0]; let l = 0, h = starts.length; while (l < h) { const m = l + h >> 1; if (starts[m] <= p) l = m + 1; else h = m; } return [l ? starts[l - 1] : p, starts[l] || 0]; }
const fT = [], iT = []; const LIMIT = 6000;
export function flush64() { fT.length = 0; for (const [p, f] of hooked) { fT[p - CB >>> 2] = f; iT[p - CB >>> 2] = 0; } }
const hooked = new Map();
export function hook64(p, f) { hooked.set(p, f); fT[p - CB >>> 2] = f; iT[p - CB >>> 2] = 0; }
export const entry64 = p => { const i = p - CB >>> 2; if (!fT[i] || hooked.has(p)) { const o = fT[i], n = iT[i]; fT[i] = undefined; xlate(p); const f = fT[i], q = iT[i]; if (o) { fT[i] = o; iT[i] = n; } return () => f(q); } const f = fT[i], q = iT[i]; return () => f(q); };

const HEAD = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0];
const TYPES = [[0x60, 1, 0x7f, 0], [0x60, 2, 0x7f, 0x7f, 0], [0x60, 3, 0x7f, 0x7e, 0x7f, 1, 0x7f], [0x60, 0, 1, 0x7c]];
const str = s => [s.length, ...[...s].map(x => x.charCodeAt(0))];
const lebn = n => { const o = []; while (n > 127) { o.push(n & 127 | 128); n >>>= 7; } o.push(n); return o; };
const sect = (id, b) => [id, ...lebn(b.length), ...b];
const PAGES = lebn(buf.byteLength >>> 16);
const IMPORTS = sect(2, [5, ...str('e'), ...str('m'), 2, 1, ...PAGES, ...PAGES, ...['n', 'u', 'c', 't'].flatMap((x, i) => [...str('e'), ...str(x), 0, i])]);
const PRE = [...HEAD, ...sect(1, [TYPES.length, ...TYPES.flat()]), ...IMPORTS, ...sect(3, [1, 0]), ...sect(7, [1, ...str('f'), 0, 4])];
const TAB = [0x82f63b78, 0xedb88320].map(P => { const t = new Int32Array(256); for (let i = 0; i < 256; i++) { let v = i; for (let k = 0; k < 8; k++) v = v & 1 ? v >>> 1 ^ P : v >>> 1; t[i] = v; } return t; });
const env = { e: { m: mem, n: slowV, u: (w, p) => { throw Object.assign(new Error(`Неизвестная инструкция ARM64 0x${(w >>> 0).toString(16)} по адресу 0x${(p >>> 0).toString(16)}`), { ill: 1 }); }, c: (a, v, f) => { const t = TAB[f & 4 ? 0 : 1], n = 1 << (f & 3); v = BigInt.asUintN(64, v); for (let i = 0; i < n; i++) { a = t[(a ^ Number(v & 255n)) & 255] ^ a >>> 8; v >>= 8n; } return a; }, t: () => performance.now() * 24000 } };

export function xlate(p, alone) {
  let [fs, fe] = bounds(p); if (alone || fT[fs - CB >>> 2] !== undefined || p - fs > LIMIT * 4 || hooked.has(fs)) fs = p;
  // find the extent and every block leader
  const lead = new Set([fs, p]); let far = 0, e = fs; const cap = fs + LIMIT * 4, known = fe > 0;
  for (; e < cap && (!known || e < fe); e += 4) { const w = dv.getUint32(e, true), t = target(w, e);
    if (t >= fs && t < cap && (!known || t < fe)) { lead.add(t); if (t > far) far = t; }
    if (t && (w >>> 26 & 31) !== 5 || isCall(w)) lead.add(e + 4); else if (isEnd(w)) { lead.add(e + 4); if (!known && e + 4 > far) { e += 4; break; } } }
  if (p >= e) return xlate(p, 1); // code past the end of the last known function, such as import stubs
  const L = [...lead].filter(a => a < e).sort((a, b) => a - b); nblk = L.length; idx = new Map(L.map((a, i) => [a, i]));
  // flags alive at the end of each block
  const use = new Uint8Array(nblk), thru = new Uint8Array(nblk), out = new Uint8Array(nblk), suc = [];
  for (let i = 0; i < nblk; i++) { const end = L[i + 1] || e; let u = 0, t = 1, w = 0; { const w = dv.getUint32(end - 4, true), o = w >>> 26; out[i] = isEnd(w) && (cpu.keepNZ || e - fs <= small && w >>> 25 === 0x6b) || o === 0x25 && fl(w, end - 4) === 2 || o === 5 && flIn(target(w, end - 4)) !== 4 && (e - fs <= small || flIn(target(w, end - 4)) === 2) ? 1 : 0; } for (let a = L[i]; a < end; a += 4) { w = dv.getUint32(a, true); const f = fl(w, a); if (t && f & 2) u = 1; if (f & 5) t = 0; } use[i] = u; thru[i] = t; const s = [], tg = target(w, end - 4); if (tg) s.push(tg); if (!isEnd(w)) s.push(end); suc.push(s.map(a => idx.has(a) ? idx.get(a) : a > fs && a <= cap && !known ? -1 : a === end ? -1 : -2)); }
  for (let ch = 1; ch;) { ch = 0; for (let i = nblk - 1; i >= 0; i--) { let o = out[i]; for (const s of suc[i]) o |= s === -1 ? 1 : s === -2 ? cpu.keepNZ : use[s] | thru[s] & out[s]; if (o !== out[i]) { out[i] = o; ch = 1; } } }
  c = []; ux = []; mx = []; uv = []; mv = []; nest = 0; mark.length = 0;
  for (cur = 0; cur < nblk; cur++) {
    c.push(0x0b); fk = { k: 'p' }; const end = L[cur + 1] || e; let w = 0;
    for (pc = L[cur]; pc < end; pc += 4) { mark.push(c.length, pc); ins = dv.getInt32(pc, true); w = ins >>> 0; if (pc + 4 === end && out[cur] && !(fl(w) & 1)) mat(); bad.has(pc) ? und() : gen(); if (nest) throw new Error('nest ' + (ins >>> 0).toString(16)); }
    if (!isEnd(w) || (w >>> 24) === 0xd4) { if (out[cur]) mat(); if (cur === nblk - 1) leave(e); }
  }
  const body = c; c = []; const N = LOCALS.length; op(N); for (const [n, t] of LOCALS) op(n, t);
  for (let i = 0; i < 32; i++) if (ux[i] || mx[i]) { i32c(CTX); op(0x29, 3); uleb(i * 8); set(i + 1); }
  for (let i = 0; i < 32; i++) if (uv[i] || mv[i]) { i32c(CTX); V(0, 4); uleb(512 + i * 16); set(LV + i); }
  i32c(CTX); op(0x28, 2); uleb(O_NZ); set(NZ);
  op(0x02, 0x40, 0x03, 0x40); for (let i = 0; i < nblk; i++) op(0x02, 0x40); get(0); c.push(0x0e); uleb(nblk - 1); for (let i = 0; i < nblk; i++) uleb(i);
  const pre = c; c = []; op(0x0b, 0x0b); // loop, exit block
  for (let i = 0; i < 32; i++) if (mx[i]) { i32c(CTX); get(i + 1); op(0x37, 3); uleb(i * 8); }
  for (let i = 0; i < 32; i++) if (mv[i]) { i32c(CTX); get(LV + i); V(11, 4); uleb(512 + i * 16); }
  i32c(CTX); get(PL); op(0x36, 2); uleb(O_PC); i32c(CTX); get(NZ); op(0x36, 2); uleb(O_NZ); op(0x0b);
  const sz = pre.length + body.length + c.length, szb = lebn(sz), sec = lebn(sz + szb.length + 1), out_ = new Uint8Array(PRE.length + 1 + sec.length + 1 + szb.length + sz); let q = 0; for (const part of [PRE, [10], sec, [1], szb, pre, body, c]) { out_.set(part, q); q += part.length; }
  let f; try { f = new WebAssembly.Instance(new WebAssembly.Module(out_), env).exports.f; } catch (x) { // tables between functions can look like instructions with impossible operands: those become traps
    const at = +(/@\+(\d+)/.exec(x.message)?.[1] ?? -1) - (PRE.length + 1 + sec.length + 1 + szb.length + pre.length); let w = 0; if (at > 0) for (let i = 0; i < mark.length && mark[i] <= at; i += 2) w = mark[i + 1]; if (w && !bad.has(w)) { bad.add(w); if (globalThis.headless) console.log('не код: ' + dv.getUint32(w, true).toString(16) + ' @' + w.toString(16)); return xlate(p, alone); }
    if (cpu.dump) cpu.dump(out_); throw new Error(`Трансляция 0x${p.toString(16)}: ${x.message}`); }
  for (let i = 0; i < nblk; i++) { const a = L[i] - CB >>> 2; if (fT[a] === undefined) { fT[a] = f; iT[a] = i; } }
  cpu.blocks++; return f;
}

// Same contract as run() in cpu.js.
export function run64(n) {
  XI[TT] = n; cpu.wait = null;
  while (XI[TT] > 0) {
    const p = XI[PC];
    if (p >= HOST && p < HOST_END) {
      if (p === RET) return true; XI[PC] = XI[60]; const f = cpu.host[p - HOST >> 2]; if (!f) throw new Error('Переход по неизвестному host-адресу 0x' + p.toString(16));
      cpu.last = p - HOST >> 2; XI[TT] -= 8; f(); if (cpu.wait) return false; continue;
    }
    if (p < 0x1000 || p >= CTX || p & 3) throw new Error(`Переход по неверному адресу 0x${(p >>> 0).toString(16)} (lr=0x${(XI[60] >>> 0).toString(16)})`);
    const i = p - CB >>> 2; if (fT[i] === undefined) xlate(p); XI[TT] -= 12; cpu.pc = p; fT[i](iT[i]);
  }
  return false;
}
