// ARMv6 / ARMv7 (ARM, Thumb, Thumb-2, VFP, NEON) -> JavaScript translator.
// Each guest basic block (really a small trace) becomes one JS function.
import { makeNeon } from './neon.js';

export const MEM_SIZE = 0x20000000;          // 512 MB guest space, committed lazily by the browser
export const HOST = 0x1f000000;              // jumping here calls a JS function
export const HOST_END = 0x1f400000;
export const RET = HOST;                     // host slot 0: "return to JS"

export const mem = new WebAssembly.Memory({ initial: MEM_SIZE >>> 16, maximum: MEM_SIZE >>> 16 }); // ARM64 code runs as WebAssembly on the same memory
export const buf = mem.buffer;
export const dv = new DataView(buf);
export const U8 = new Uint8Array(buf);
export const R = new Int32Array(16);
export const F = new Int32Array(4);          // n (sign), z (zero when Z set), c, v
export const FP = new Int32Array(2);         // fpscr nzcv, fpscr rest
const vfp = new ArrayBuffer(256);
export const S = new Float32Array(vfp), D = new Float64Array(vfp), SI = new Int32Array(vfp);

export const cpu = { T: 0, t: 0, host: [], hostNames: [], blocks: 0, wait: null };

const X = {
  lsl: (v, s) => (s &= 255) > 31 ? 0 : v << s,
  lsr: (v, s) => (s &= 255) > 31 ? 0 : (v >>> s) | 0,
  asr: (v, s) => (s &= 255) > 31 ? v >> 31 : v >> s,
  ror: (v, s) => (s &= 31) ? (v >>> s) | (v << (32 - s)) : v,
  lslc: (v, s, c) => (s &= 255) === 0 ? c : s > 32 ? 0 : (v >>> (32 - s)) & 1,
  lsrc: (v, s, c) => (s &= 255) === 0 ? c : s > 32 ? 0 : (v >>> (s - 1)) & 1,
  asrc: (v, s, c) => (s &= 255) === 0 ? c : s > 31 ? v >>> 31 : (v >>> (s - 1)) & 1,
  rorc: (v, s, c) => (s &= 255) === 0 ? c : (v >>> ((s - 1) & 31)) & 1,
  f2i: x => x >= 2147483647 ? 2147483647 : x <= -2147483648 ? -2147483648 : x | 0,
  f2u: x => x >= 4294967295 ? -1 : x > 0 ? (x >>> 0) | 0 : 0,
  rn: x => { const f = Math.floor(x), d = x - f; return d < .5 ? f : d > .5 ? f + 1 : f & 1 ? f + 1 : f; },
  cmp: (a, b) => a === b ? 6 : a < b ? 8 : a > b ? 2 : 3,
  rev: v => (v << 24) | ((v & 0xff00) << 8) | ((v >>> 8) & 0xff00) | (v >>> 24),
  rbit(v) { let r = 0; for (let i = 0; i < 32; i++) { r = (r << 1) | (v & 1); v >>>= 1; } return r; },
  // 64-bit results: low word returned, high word in X.hi
  hi: 0,
  umull(a, b) {
    const al = a & 0xffff, ah = a >>> 16, bl = b & 0xffff, bh = b >>> 16;
    const ll = al * bl, lh = al * bh, hl = ah * bl, m = (ll >>> 16) + (lh & 0xffff) + (hl & 0xffff);
    X.hi = (ah * bh + (lh >>> 16) + (hl >>> 16) + (m >>> 16)) | 0;
    return (m << 16) | (ll & 0xffff);
  },
  smull(a, b) { const l = X.umull(a, b); if (a < 0) X.hi = (X.hi - b) | 0; if (b < 0) X.hi = (X.hi - a) | 0; return l; },
  acc(l, lo, hi) { const s = (l >>> 0) + (lo >>> 0); X.hi = (X.hi + hi + (s > 4294967295 ? 1 : 0)) | 0; return s | 0; },
  ssat: (v, n) => { const m = 2 ** (n - 1); return v > m - 1 ? m - 1 : v < -m ? -m : v; },
  usat: (v, n) => { const m = 2 ** n - 1; return v > m ? m : v < 0 ? 0 : v; },
  par(op, u, a, b) { // SADD16-style parallel ops; op 0 add16, 3 sub16, 4 add8, 7 sub8, 1 asx, 2 sax ; u: 1 s,2 q,3 sh,5 u,6 uq,7 uh
    let r = 0, ge = 0; const un = u & 4, md = u & 3, w = op & 4 ? 8 : 16, n = 32 / w, mask = 2 ** w - 1;
    for (let i = 0; i < n; i++) {
      const g = (x, k) => un ? (x >>> (k * w)) & mask : (x << (32 - w - k * w)) >> (32 - w);
      let k = i, sub = op === 3 || op === 7;
      if (op === 1) { k = 1 - i; sub = i === 0; } else if (op === 2) { k = 1 - i; sub = i === 1; }
      let x = sub ? g(a, i) - g(b, k) : g(a, i) + g(b, k);
      if (md === 1) { if (un && !sub ? x > mask : x >= 0) ge |= (w === 8 ? 1 : 3) << (i * (w / 8)); }
      else if (md === 2) x = un ? X.usat(x, w) : X.ssat(x, w); else x >>= 1;
      r |= (x & mask) << (i * w);
    }
    if (md === 1) X.ge = ge; return r;
  }, ge: 0,
  sel(a, b) { let r = 0; for (let i = 0; i < 4; i++) r |= ((X.ge >> i & 1 ? a : b) >>> (i * 8) & 255) << (i * 8); return r; },
  usad8(a, b) { let r = 0; for (let i = 0; i < 32; i += 8) r += Math.abs((a >>> i & 255) - (b >>> i & 255)); return r; },
  und(pc, ins, T) { throw new Error(`Неподдерживаемая инструкция ${T ? 'Thumb' : 'ARM'} 0x${(ins >>> 0).toString(16)} по адресу 0x${pc.toString(16)}`); },
};
const N = makeNeon(dv, vfp, X);

const NZ = 1, C = 2, V = 4, ALL = 7;
const CC = ['z===0', 'z!==0', 'c===1', 'c===0', 'n<0', 'n>=0', 'v===1', 'v===0', '(c===1&&z!==0)', '(c===0||z===0)',
  '(n<0)===(v===1)', '(n<0)!==(v===1)', '(z!==0&&(n<0)===(v===1))', '(z===0||(n<0)!==(v===1))'];
const CR = [NZ, NZ, C, C, NZ, NZ, V, V, NZ | C, NZ | C, NZ | V, NZ | V, NZ | V, NZ | V];

let items, pc, T, start, ended, used, mod, cond, hasLoop;
const hex = x => '0x' + (x >>> 0).toString(16);
const r = i => i === 15 ? String(((T ? (pc + 4) : pc + 8)) | 0) : (used[i] = 1, 'r' + i);
const w = i => (used[i] = mod[i] = 1, 'r' + i);
// queue an instruction. gen(live) must return JS source.
function add(rd, wr, gen) { const p = pc; items.push({ cond, rd: rd | (cond < 14 ? CR[cond] : 0), wr: cond < 14 ? 0 : wr, gen, pc: p }); }
const EXIT = '\u0001'; // register write-back placeholder
const leave = (p, t) => `{R[15]=${p};cpu.T=${t};${EXIT}return;}`;
function jump(target) { return target === start ? (hasLoop = 1, `{if((cpu.t-=LEN)>0)continue L;${leave(target, T)}}`) : leave(target, T); }
function branch(gen, uncond = cond >= 14) { add(ALL, 0, gen); if (uncond) ended = 1; }
const bxTo = e => `{const _t=${e};R[15]=_t&-2;cpu.T=_t&1;${EXIT}return;}`;
const setPC = e => T ? `{R[15]=(${e})&-2;cpu.T=1;${EXIT}return;}` : bxTo(e);
const und = ins => { const p = pc, t = T; branch(() => `X.und(${p},${ins | 0},${t});`); };

const ld32 = a => `dv.getInt32(${a},true)`, ldu16 = a => `dv.getUint16(${a},true)`, lds16 = a => `dv.getInt16(${a},true)`,
  ldu8 = a => `dv.getUint8(${a})`, lds8 = a => `dv.getInt8(${a})`;
const st32 = (a, v) => `dv.setInt32(${a},${v},true);`, st16 = (a, v) => `dv.setInt16(${a},${v},true);`, st8 = (a, v) => `dv.setInt8(${a},${v});`;

// operand 2
const imm = (v, c = null) => ({ v: () => String(v | 0), c: c === null ? null : () => String(c) });
function shImm(type, rm, n) {
  const v = () => r(rm);
  if (type === 0) return n === 0 ? { v } : { v: () => `(${v()}<<${n})`, c: () => `(${v()}>>>${32 - n})&1` };
  if (type === 1) return n === 0 ? { v: () => '0', c: () => `${v()}>>>31` } : { v: () => `(${v()}>>>${n}|0)`, c: () => `(${v()}>>>${n - 1})&1` };
  if (type === 2) return n === 0 ? { v: () => `(${v()}>>31)`, c: () => `${v()}>>>31` } : { v: () => `(${v()}>>${n})`, c: () => `(${v()}>>>${n - 1})&1` };
  return n === 0 ? { v: () => `(c<<31|${v()}>>>1)`, c: () => `${v()}&1`, rc: 1 }
    : { v: () => `(${v()}>>>${n}|${v()}<<${32 - n})`, c: () => `(${v()}>>>${n - 1})&1` };
}
const SN = ['lsl', 'lsr', 'asr', 'ror'];
const shReg = (type, rm, rs) => ({ v: () => `X.${SN[type]}(${r(rm)},${r(rs)})`, c: () => `X.${SN[type]}c(${r(rm)},${r(rs)},c)`, rcS: 1 });

// data processing
function dp(op, s, rd, rn, o) {
  const cmp = op === 'tst' || op === 'teq' || op === 'cmp' || op === 'cmn';
  if (cmp) s = 1;
  const base = { cmp: 'sub', cmn: 'add', tst: 'and', teq: 'eor' }[op] || op;
  const arith = 'add sub rsb adc sbc rsc'.includes(base);
  const carryIn = base === 'adc' || base === 'sbc' || base === 'rsc';
  const rd_ = (carryIn || o.rc ? C : 0) | (s && o.rcS ? C : 0);
  const wr = s ? NZ | (arith ? C | V : o.c ? (o.rcS ? 0 : C) : 0) : 0;
  const gen = live => {
    const a = rn === null ? '0' : typeof rn === 'string' ? rn : r(rn), b = o.v();
    let e;
    switch (base) {
      case 'and': e = `a&b`; break; case 'eor': e = `a^b`; break; case 'orr': e = `a|b`; break; case 'bic': e = `a&~b`; break;
      case 'orn': e = `a|~b`; break; case 'mov': e = `b|0`; break; case 'mvn': e = `~b`; break;
      case 'add': e = `a+b|0`; break; case 'sub': e = `a-b|0`; break; case 'rsb': e = `b-a|0`; break;
      case 'adc': e = `a+b+c|0`; break; case 'sbc': e = `a-b-1+c|0`; break; case 'rsc': e = `b-a-1+c|0`; break;
    }
    if (!s && rd !== 15) return `${w(rd)}=${e.replace(/\ba\b/, `(${a})`).replace(/\bb\b/, `(${b})`)};`;
    let q = `{const a=${a},b=${b};`;
    const cl = s && live & C, vl = s && live & V;
    if (cl && !arith && o.c) q += `const k=${o.c()};`;
    q += `const x=${e};`;
    if (vl && arith) q += base === 'add' || base === 'adc' ? `v=((a^x)&(b^x))>>>31;` : base[0] === 'r' ? `v=((b^a)&(b^x))>>>31;` : `v=((a^b)&(a^x))>>>31;`;
    if (cl && arith) q += { add: `c=(x>>>0)<(a>>>0)?1:0;`, adc: `c=(a>>>0)+(b>>>0)+c>4294967295?1:0;`, sub: `c=(a>>>0)>=(b>>>0)?1:0;`,
      sbc: `c=(a>>>0)-(b>>>0)-1+c>=0?1:0;`, rsb: `c=(b>>>0)>=(a>>>0)?1:0;`, rsc: `c=(b>>>0)-(a>>>0)-1+c>=0?1:0;` }[base];
    if (cl && !arith && o.c) q += `c=k;`;
    if (s && live & NZ) q += `n=z=x;`;
    if (!cmp) q += rd === 15 ? setPC('x') : `${w(rd)}=x;`;
    return q + '}';
  };
  if (rd === 15 && !cmp) branch(gen); else add(rd_, wr, gen);
}
// load/store: kind w,b,h,sb,sh,d ; off is a () => source or number
function ls(load, kind, rt, rn, off, pre, wb, rt2) {
  const sgn = typeof off === 'number';
  const gen = () => {
    const base = rn === 15 ? String(((T ? pc_ + 4 : pc_ + 8) & -4) | 0) : r(rn);
    const o = sgn ? off : off();
    const ea = pre ? (o === 0 ? base : `(${base}+(${o})|0)`) : base;
    let q = `{const a=${ea};`;
    let post = '';
    if (!pre || wb) post = `${w(rn)}=${pre ? 'a' : `(${base}+(${o})|0)`};`;
    if (load) {
      if (kind === 'd') q += `const x=${ld32('a')},y=${ld32('a+4')};${post}${w(rt)}=x;${w(rt2)}=y;`;
      else {
        q += `const x=${{ w: ld32, b: ldu8, h: ldu16, sb: lds8, sh: lds16 }[kind]('a')};${post}`;
        q += rt === 15 ? bxTo('x') : `${w(rt)}=x;`;
      }
    } else {
      if (kind === 'd') q += st32('a', r(rt)) + st32('a+4', r(rt2)); else q += { w: st32, b: st8, h: st16 }[kind]('a', r(rt));
      q += post;
    }
    return q + '}';
  };
  const pc_ = pc;
  if (load && rt === 15) branch(gen); else add(sgn ? 0 : C, 0, gen);
}
function ldm(load, rn, list, up, before, wb) {
  let n = 0; for (let i = 0; i < 16; i++) n += list >> i & 1;
  const first = up ? (before ? 4 : 0) : (before ? -4 * n : -4 * n + 4);
  const gen = () => {
    let q = `{const a=${r(rn)}+${first}|0;`, o = 0, tail = '';
    const wbs = wb ? `${w(rn)}=${r(rn)}+${up ? 4 * n : -4 * n}|0;` : '';
    if (load) q += wbs;
    for (let i = 0; i < 16; i++) if (list >> i & 1) {
      if (load) { if (i === 15) tail = bxTo(ld32(`a+${o}`)); else q += `${w(i)}=${ld32(`a+${o}`)};`; } else q += st32(`a+${o}`, r(i));
      o += 4;
    }
    if (!load) q += wbs;
    return q + tail + '}';
  };
  if (load && list >> 15) branch(gen); else add(0, 0, gen);
}
const simple = (gen, rd = 0, wr = 0) => add(rd, wr, gen);
const mulFlags = (s, e, rd) => simple(live => `{const x=${e()};${s && live & NZ ? 'n=z=x;' : ''}${w(rd)}=x;}`, 0, s ? NZ : 0);
const mull = (fn, lo, hi, rn, rm, acc, s) => simple(live => {
  let q = `{let l=X.${fn}(${r(rn)},${r(rm)});`;
  if (acc) q += `l=X.acc(l,${r(lo)},${r(hi)});`;
  q += `${w(lo)}=l;${w(hi)}=X.hi;`; if (s && live & NZ) q += `n=X.hi;z=l|X.hi;`; return q + '}';
}, 0, s ? NZ : 0);
const half = (e, top) => top ? `(${e}>>16)` : `(${e}<<16>>16)`;
const ext = (op, rm, rot) => { const v = rot ? `(${r(rm)}>>>${rot}|${r(rm)}<<${32 - rot})` : r(rm);
  return { sxtb: `(${v}<<24>>24)`, uxtb: `(${v}&255)`, sxth: `(${v}<<16>>16)`, uxth: `(${v}&65535)`, sxtb16: `((${v}<<24>>24)&65535|(${v}<<8>>24)<<16)`, uxtb16: `(${v}&16711935)` }[op]; };

// ---------- VFP / coprocessor (same encoding in ARM and Thumb-2)
function vfpIns(ins) {
  const op = ins >>> 24 & 15, dbl = ins >>> 8 & 1, rn = ins >>> 16 & 15, rt = ins >>> 12 & 15;
  const Dd = (ins >>> 22 & 1), Vd = rt, Nn = ins >>> 7 & 1, Mm = ins >>> 5 & 1, Vm = ins & 15;
  const d = dbl ? Dd << 4 | Vd : Vd << 1 | Dd, m = dbl ? Mm << 4 | Vm : Vm << 1 | Mm, nn = dbl ? Nn << 4 | rn : rn << 1 | Nn;
  const f = dbl ? i => `D[${i}]` : i => `S[${i}]`, sf = i => `S[${i}]`;
  if (op === 12 || op === 13) {
    if ((ins >>> 21 & 0x7f & 0x7e) === 0x62) { // MRRC / MCRR
      const l = ins >>> 20 & 1, i = dbl ? m * 2 : m;
      if (l) simple(() => `${w(rt)}=SI[${i}];${w(rn)}=SI[${i + 1}];`); else simple(() => `SI[${i}]=${r(rt)};SI[${i + 1}]=${r(rn)};`);
      return;
    }
    const P = ins >>> 24 & 1, U = ins >>> 23 & 1, W = ins >>> 21 & 1, L = ins >>> 20 & 1, i8 = ins & 255, p = pc;
    if (P && !W) {
      simple(() => {
        const base = rn === 15 ? String((T ? p + 4 : p + 8) & -4) : r(rn), i = dbl ? d * 2 : d; let q = `{const a=${base}+${U ? i8 * 4 : -i8 * 4}|0;`;
        for (let k = 0; k <= dbl; k++) q += L ? `SI[${i + k}]=${ld32(`a+${k * 4}`)};` : st32(`a+${k * 4}`, `SI[${i + k}]`);
        return q + '}';
      }); return;
    }
    const cnt = dbl ? i8 & ~1 : i8;
    simple(() => {
      let q = `{const a=${r(rn)}${U ? '' : `-${i8 * 4}`}|0;`; const i = dbl ? d * 2 : d;
      for (let k = 0; k < cnt; k++) q += L ? `SI[${i + k}]=${ld32(`a+${k * 4}`)};` : st32(`a+${k * 4}`, `SI[${i + k}]`);
      if (W) q += `${w(rn)}=${r(rn)}${U ? '+' : '-'}${i8 * 4}|0;`; return q + '}';
    }); return;
  }
  if (ins >>> 4 & 1) { // register transfer
    const L = ins >>> 20 & 1, A = ins >>> 21 & 7, B = ins >>> 5 & 3;
    if (!dbl) {
      if (A === 0) return void simple(() => L ? `${w(rt)}=SI[${nn}];` : `SI[${nn}]=${r(rt)};`);
      if (A === 7) {
        if (L) { if (rn !== 1) return void simple(() => rt === 15 ? '' : `${w(rt)}=${rn === 0 ? 0x410330c0 : 0x11111111};`);
          if (rt === 15) return void simple(() => `{const f=FP[0];n=f&8?-1:0;z=f&4?0:1;c=f>>1&1;v=f&1;}`, 0, ALL);
          return void simple(() => `${w(rt)}=FP[0]<<28|FP[1];`); }
        return void simple(() => rn === 1 ? `FP[0]=${r(rt)}>>>28;FP[1]=${r(rt)}&0xfffffff;` : '');
      }
    } else {
      const dn = Nn << 4 | rn;
      if (!L && A & 4) { // VDUP core
        const q = A >> 1 & 0, Q = ins >>> 21 & 1, be = (ins >>> 22 & 1) << 1 | (ins >>> 5 & 1);
        return void simple(() => `N.dup(${dn},${Q},${be === 2 ? 8 : be === 1 ? 16 : 32},${r(rt)});`);
      }
      const opc = (A & 3) << 2 | B, hi = A & 1;
      if (opc >> 3 & 1) { const i = dn * 8 + (hi << 2 | B); return void simple(() => L ? `${w(rt)}=N.${ins >>> 23 & 1 ? 'U8' : 'I8'}[${i}];` : `N.U8[${i}]=${r(rt)};`); }
      if (B & 1) { const i = dn * 4 + (hi << 1 | B >> 1); return void simple(() => L ? `${w(rt)}=N.${ins >>> 23 & 1 ? 'U16' : 'I16'}[${i}];` : `N.U16[${i}]=${r(rt)};`); }
      const i = dn * 2 + hi; return void simple(() => L ? `${w(rt)}=SI[${i}];` : `SI[${i}]=${r(rt)};`);
    }
    return und(ins);
  }
  const p = (ins >>> 23 & 1) << 2 | (ins >>> 20 & 3), s = ins >>> 6 & 1;
  const fr = dbl ? e => e : e => `Math.fround(${e})`;
  const a = f(nn), b = f(m), o = f(d);
  switch (p) {
    case 0: return void simple(() => `${o}=${o}${s ? '-' : '+'}${fr(`${a}*${b}`)};`);
    case 1: return void simple(() => `${o}=${s ? '-' : ''}${fr(`${a}*${b}`)}-${o};`);
    case 2: return void simple(() => `${o}=${s ? '-' : ''}(${a}*${b});`);
    case 3: return void simple(() => `${o}=${a}${s ? '-' : '+'}${b};`);
    case 4: return void simple(() => `${o}=${a}/${b};`);
    case 5: return void simple(() => `${o}=${s ? '-' : ''}(${a}*${b})-${o};`);
    case 6: return void simple(() => `${o}=${s ? '-' : ''}(${a}*${b})+${o};`);
  }
  if (!s) { const i = rn << 4 | Vm, e = (i >> 4 & 7), v = (i & 128 ? -1 : 1) * (16 + (i & 15)) / 16 * 2 ** ((e ^ 4) - 3); return void simple(() => `${o}=${v};`); }
  const t = ins >>> 7 & 1, sm = Vm << 1 | Mm, sd = Vd << 1 | Dd, i2 = dbl ? 2 : 1;
  switch (rn) {
    case 0: return void simple(() => t ? `${o}=Math.abs(${b});` : dbl ? `SI[${d * 2}]=SI[${m * 2}];SI[${d * 2 + 1}]=SI[${m * 2 + 1}];` : `SI[${d}]=SI[${m}];`);
    case 1: return void simple(() => t ? `${o}=Math.sqrt(${b});` : `${o}=-${b};`);
    case 4: return void simple(() => `FP[0]=X.cmp(${o},${b});`);
    case 5: return void simple(() => `FP[0]=X.cmp(${o},0);`);
    case 7: return void simple(() => dbl ? `S[${sd}]=D[${m}];` : `D[${Dd << 4 | Vd}]=S[${m}];`);
    case 8: return void simple(() => `${o}=SI[${sm}]${t ? '' : '>>>0'};`);
    case 12: return void simple(() => `SI[${sd}]=X.f2u(${t ? b : `X.rn(${b})`});`);
    case 13: return void simple(() => `SI[${sd}]=X.f2i(${t ? b : `X.rn(${b})`});`);
    case 10: case 11: case 14: case 15: {
      const w32 = t, fb = (w32 ? 32 : 16) - (Vm << 1 | Mm), un = rn & 1, k = 2 ** fb, i = dbl ? d * 2 : d;
      if (rn < 12) return void simple(() => `${o}=(${w32 ? `SI[${i}]${un ? '>>>0' : ''}` : un ? `(SI[${i}]&65535)` : `(SI[${i}]<<16>>16)`})/${k};`);
      return void simple(() => w32 ? `SI[${i}]=X.f2${un ? 'u' : 'i'}(${o}*${k});` : `SI[${i}]=X.${un ? 'usat' : 'ssat'}(Math.trunc(${o}*${k}),16);`);
    }
  }
  und(ins);
}
function neonLS(ins) {
  const rn = ins >>> 16 & 15, rm = ins & 15;
  simple(() => `{const s=N.ls(${ins | 0},${r(rn)});${rm === 15 ? '' : rm === 13 ? `${w(rn)}=${r(rn)}+s|0;` : `${w(rn)}=${r(rn)}+${r(rm)}|0;`}}`);
}
// The commonest vector operations are written out in the translated code; the rest go through neon.js.
function neonFast(ins) {
  if ((ins & 0xffbf0f10) >>> 0 === 0xf3b90700) { const d = ((ins >>> 22 & 1) << 4 | ins >>> 12 & 15) * 2, m = ((ins >>> 5 & 1) << 4 | ins & 15) * 2, g = ins >>> 7 & 1 ? '^-2147483648' : '&2147483647', n = ins >>> 6 & 1 ? 4 : 2; let x = '{const ', y = ''; for (let i = 0; i < n; i++) { x += `${i ? ',' : ''}v${i}=SI[${m + i}]${g}`; y += `SI[${d + i}]=v${i};`; } return `${x};${y}}`; } // vneg/vabs.f32
  if (ins >>> 23 & 1) return null; const U = ins >>> 24 & 1, sz = ins >>> 20 & 3, A = ins >>> 8 & 15, B = ins >>> 4 & 1, Q = ins >>> 6 & 1, n = Q ? 4 : 2, sub = sz >> 1;
  const d = ((ins >>> 22 & 1) << 4 | ins >>> 12 & 15) * 2, a = ((ins >>> 7 & 1) << 4 | ins >>> 16 & 15) * 2, b = ((ins >>> 5 & 1) << 4 | ins & 15) * 2; let f, V = 'S';
  if (A === 13 && !(sz & 1)) { if (!B && !U) f = i => `S[${a + i}]${sub ? '-' : '+'}S[${b + i}]`; else if (B && U && !sub) f = i => `S[${a + i}]*S[${b + i}]`; else if (B && !U) f = i => `S[${d + i}]${sub ? '-' : '+'}Math.fround(S[${a + i}]*S[${b + i}])`; }
  else { V = 'SI'; if (A === 1 && B && !U) f = i => `SI[${a + i}]${['&', '&~', '|', '|~'][sz]}SI[${b + i}]`; else if (A === 1 && B && U && !sz) f = i => `SI[${a + i}]^SI[${b + i}]`; else if (A === 8 && !B && sz === 2) f = i => `SI[${a + i}]${U ? '-' : '+'}SI[${b + i}]|0`; else if (A === 9 && sz === 2 && !(B && U)) f = i => { const m = `Math.imul(SI[${a + i}],SI[${b + i}])`; return B ? m : `SI[${d + i}]${U ? '-' : '+'}${m}|0`; }; }
  if (!f) return null; let x = '{const ', y = ''; for (let i = 0; i < n; i++) { x += `${i ? ',' : ''}v${i}=${f(i)}`; y += `${V}[${d + i}]=v${i};`; } return `${x};${y}}`;
}
const neonDP = ins => { const f = neonFast(ins); return simple(() => f || `N.dp(${ins | 0});`); };
const ldrex = (rt, rn, k, rt2) => simple(() => k === 'd' ? `{const a=${r(rn)};${w(rt)}=${ld32('a')};${w(rt2)}=${ld32('a+4')};}` : `${w(rt)}=${{ w: ld32, b: ldu8, h: ldu16 }[k](r(rn))};`);
const strex = (rd, rt, rn, k, rt2) => simple(() => (k === 'd' ? st32(r(rn), r(rt)) + st32(`${r(rn)}+4`, r(rt2)) : { w: st32, b: st8, h: st16 }[k](r(rn), r(rt))) + `${w(rd)}=0;`);

// ---------- ARM
const OPS = ['and', 'eor', 'sub', 'rsb', 'add', 'adc', 'sbc', 'rsc', 'tst', 'teq', 'cmp', 'cmn', 'orr', 'mov', 'bic', 'mvn'];
const media = { sel: (rd, rn, rm) => simple(() => `${w(rd)}=X.sel(${r(rn)},${r(rm)});`) };
function decodeARM(ins) {
  cond = ins >>> 28;
  const rn = ins >>> 16 & 15, rd = ins >>> 12 & 15, rs = ins >>> 8 & 15, rm = ins & 15, s = ins >>> 20 & 1;
  if (cond === 15) {
    cond = 14;
    if ((ins >>> 25 & 7) === 5) { const t = pc + 8 + ((ins << 8 >> 6) | (ins >>> 23 & 2)), l = pc + 4; return void branch(() => `${w(14)}=${l};` + leave(t, 1)); }
    if ((ins >>> 25 & 7) === 1) return neonDP(ins);
    if ((ins >>> 24 & 15) === 4 && !(ins >>> 20 & 1 && (ins >>> 20 & 3) === 1)) return neonLS(ins);
    if ((ins >>> 26 & 3) === 1 || (ins >>> 24 & 15) === 1) return; // PLD, barriers, setend, clrex
    return und(ins);
  }
  switch (ins >>> 25 & 7) {
    case 0:
      if ((ins & 0x90) === 0x90) {
        const o = ins >>> 5 & 3;
        if (o === 0) {
          const k = ins >>> 21 & 15;
          if (ins >>> 24 & 1) { // swp / ldrex
            const kk = ins >>> 21 & 3, K = ['w', 'd', 'b', 'h'][kk];
            if (ins >>> 23 & 1) return s ? ldrex(rd, rn, K, rd + 1) : strex(rd, rm, rn, K, rm + 1);
            const b = ins >>> 22 & 1; return void simple(() => `{const a=${r(rn)},x=${b ? ldu8('a') : ld32('a')};${(b ? st8 : st32)('a', r(rm))}${w(rd)}=x;}`);
          }
          if (k === 0) return mulFlags(s, () => `Math.imul(${r(rm)},${r(rs)})`, rn);
          if (k === 1) return mulFlags(s, () => `Math.imul(${r(rm)},${r(rs)})+${r(rd)}|0`, rn);
          if (k === 3) return mulFlags(0, () => `${r(rd)}-Math.imul(${r(rm)},${r(rs)})|0`, rn);
          if (k === 2) return void simple(() => `{let l=X.umull(${r(rm)},${r(rs)});l=X.acc(l,${r(rd)},0);l=X.acc(l,${r(rn)},0);${w(rd)}=l;${w(rn)}=X.hi;}`);
          if (k >= 4 && k < 8) return mull(k & 2 ? 'smull' : 'umull', rd, rn, rm, rs, k & 1, s);
          return und(ins);
        }
        const up = ins >>> 23 & 1, im = ins >>> 22 & 1, pre = ins >>> 24 & 1, wb = ins >>> 21 & 1;
        const off = im ? (up ? 1 : -1) * (rs << 4 | rm) : () => `${up ? '' : '-'}${r(rm)}`;
        if (s) return ls(1, ['', 'h', 'sb', 'sh'][o], rd, rn, off, pre, wb);
        return o === 1 ? ls(0, 'h', rd, rn, off, pre, wb) : ls(o === 2 ? 1 : 0, 'd', rd, rn, off, pre, wb, rd + 1);
      }
      if ((ins >>> 23 & 3) === 2 && !s) { // misc
        const op = ins >>> 21 & 3, o2 = ins >>> 4 & 15;
        if (o2 === 1 && op === 1) return void branch(() => bxTo(r(rm)));
        if (o2 === 3 && op === 1) { const l = pc + 4; return void branch(() => `{const t=${r(rm)};${w(14)}=${l};` + bxTo('t') + '}'); }
        if (o2 === 1 && op === 3) return void simple(() => `${w(rd)}=Math.clz32(${r(rm)});`);
        if (o2 === 0) { if (op & 1) return void simple(() => `{const x=${r(rm)};n=x;z=x&0x40000000?0:1;c=x>>>29&1;v=x>>>28&1;}`, 0, ALL);
          return void simple(() => `${w(rd)}=(n<0?0x80000000:0)|(z===0?0x40000000:0)|c<<29|v<<28|16;`, ALL); }
        if (o2 === 5) return void simple(() => { const e = op & 2 ? `X.ssat(${r(rn)}*2,32)` : r(rn); return `${w(rd)}=X.ssat(${r(rm)}${op & 1 ? '-' : '+'}${e},32);`; });
        if (o2 === 7) return void branch(() => `throw new Error('BKPT');`);
        if (o2 & 8) return smulxy(op, ins >>> 5 & 1, ins >>> 6 & 1, rn, rd, rm, rs);
        return und(ins);
      }
      return dp(OPS[ins >>> 21 & 15], s, rd, rn, ins >>> 4 & 1 ? shReg(ins >>> 5 & 3, rm, rs) : shImm(ins >>> 5 & 3, rm, ins >>> 7 & 31));
    case 1: {
      if ((ins >>> 23 & 3) === 2 && !s) {
        const i16 = rn << 12 | ins & 0xfff, op = ins >>> 21 & 3;
        if (op === 0) return void simple(() => `${w(rd)}=${i16};`);
        if (op === 2) return void simple(() => `${w(rd)}=${r(rd)}&65535|${i16 << 16};`);
        if (op === 1 && rn === 0) return; // hints
        return und(ins);
      }
      const rot = rs * 2, v = rot ? (ins & 255) >>> rot | (ins & 255) << (32 - rot) : ins & 255;
      return dp(OPS[ins >>> 21 & 15], s, rd, rn, imm(v, rot ? v >>> 31 : null));
    }
    case 2: case 3: {
      if (ins >>> 25 & 1 && ins >>> 4 & 1) return mediaARM(ins, rn, rd, rs, rm);
      const up = ins >>> 23 & 1, pre = ins >>> 24 & 1; const sh = shImm(ins >>> 5 & 3, rm, ins >>> 7 & 31);
      const off = ins >>> 25 & 1 ? () => `${up ? '' : '-'}${sh.v()}` : (up ? 1 : -1) * (ins & 0xfff);
      return ls(s, ins >>> 22 & 1 ? 'b' : 'w', rd, rn, off, pre, ins >>> 21 & 1);
    }
    case 4: return ldm(s, rn, ins & 0xffff, ins >>> 23 & 1, ins >>> 24 & 1, ins >>> 21 & 1);
    case 5: { const t = pc + 8 + (ins << 8 >> 6), l = pc + 4;
      return void branch(ins >>> 24 & 1 ? () => `${w(14)}=${l};` + leave(t, 0) : () => jump(t)); }
    case 6: case 7:
      if ((ins >>> 24 & 15) === 15) { const p = pc + 4; return void branch(() => `cpu.svc=${ins & 0xffffff};` + leave(HOST + 4, 0)); }
      if ((rs & 14) === 10) return vfpIns(ins);
      if (rs === 15) return s ? void simple(() => rd === 15 ? '' : `${w(rd)}=cpu.tls|0;`) : undefined; // CP15
      return und(ins);
  }
}
function smulxy(op, x, y, rd, ra, rn, rm) {
  if (op === 0) simple(() => `${w(rd)}=Math.imul(${half(r(rn), x)},${half(r(rm), y)})+${r(ra)}|0;`);
  else if (op === 1) simple(() => `${w(rd)}=Math.floor(${r(rn)}*${half(r(rm), y)}/65536)${x ? '' : `+${r(ra)}`}|0;`);
  else if (op === 2) simple(() => `{const q=Math.imul(${half(r(rn), x)},${half(r(rm), y)});X.hi=q>>31;const l=X.acc(q,${r(ra)},${r(rd)});${w(ra)}=l;${w(rd)}=X.hi;}`);
  else simple(() => `${w(rd)}=Math.imul(${half(r(rn), x)},${half(r(rm), y)});`);
}
function dual(o, rd, ra, rn, rm) { // smlad family: o bit0 swap, bit1 sub
  simple(() => { const m = o & 1 ? `(${r(rm)}>>>16|${r(rm)}<<16)` : r(rm);
    return `{const p=${r(rn)},q=${m};${w(rd)}=Math.imul(p<<16>>16,q<<16>>16)${o & 2 ? '-' : '+'}Math.imul(p>>16,q>>16)${ra === 15 ? '' : `+${r(ra)}`}|0;}`; });
}
const bf = (op, rd, rn, lsb, wid) => {
  if (op === 'ubfx') simple(() => `${w(rd)}=${r(rn)}<<${32 - lsb - wid}>>>${32 - wid}|0;`);
  else if (op === 'sbfx') simple(() => `${w(rd)}=${r(rn)}<<${32 - lsb - wid}>>${32 - wid};`);
  else { const m = (wid === 32 ? -1 : (1 << wid) - 1) << lsb; simple(() => `${w(rd)}=${r(rd)}&${~m}${rn === 15 ? '' : `|${r(rn)}<<${lsb}&${m}`};`); }
};
function mediaARM(ins, rn, rd, rs, rm) {
  const o1 = ins >>> 20 & 31, o2 = ins >>> 5 & 7;
  if (o1 < 8) return o1 & 3 ? void simple(() => `${w(rd)}=X.par(${o2},${o1},${r(rn)},${r(rm)});`) : und(ins);
  if (o1 < 16) {
    if (o2 === 3) { const e = ['sxtb16', '', 'sxtb', 'sxth', 'uxtb16', '', 'uxtb', 'uxth'][o1 & 7], rot = (rs >> 2) * 8;
      return void simple(() => rn === 15 ? `${w(rd)}=${ext(e, rm, rot)};` : e.endsWith('16') ? `{const q=${ext(e, rm, rot)},p=${r(rn)};${w(rd)}=(p+q&65535)|((p>>>16)+(q>>>16)<<16);}` : `${w(rd)}=${r(rn)}+${ext(e, rm, rot)}|0;`); }
    const sh = ins >>> 7 & 31;
    if (o1 === 8 && !(o2 & 1)) return void simple(() => o2 & 2 ? `${w(rd)}=${r(rn)}&-65536|${sh ? `${r(rm)}>>${sh}` : `${r(rm)}>>31`}&65535;` : `${w(rd)}=${r(rn)}&65535|${r(rm)}<<${sh}&-65536;`);
    if (o1 === 8 && o2 === 5) return media.sel(rd, rn, rm);
    if (o1 === 11 && o2 === 1) return void simple(() => `${w(rd)}=X.rev(${r(rm)});`);
    if (o1 === 11 && o2 === 5) return void simple(() => `{const q=${r(rm)};${w(rd)}=(q&0xff00ff)<<8|q>>>8&0xff00ff;}`);
    if (o1 === 15 && o2 === 1) return void simple(() => `${w(rd)}=X.rbit(${r(rm)});`);
    if (o1 === 15 && o2 === 5) return void simple(() => `{const q=${r(rm)};${w(rd)}=(q<<8|q>>>8&255)<<16>>16;}`);
    if (!(o2 & 1)) { const u = o1 & 4, v = shImm(o2 & 2 ? 2 : 0, rm, sh), n = ins >>> 16 & 31; return void simple(() => `${w(rd)}=X.${u ? 'usat' : 'ssat'}(${v.v()},${u ? n : n + 1});`); }
    return und(ins);
  }
  if (o1 === 16) return dual(o2, rn, rd, rm, rs);
  if (o1 === 17 || o1 === 19) return void simple(() => `${w(rn)}=${o1 === 17 ? `${r(rm)}/${r(rs)}` : `(${r(rm)}>>>0)/(${r(rs)}>>>0)`}|0;`);
  if (o1 === 21) return void simple(() => `{X.smull(${r(rm)},${r(rs)});${w(rn)}=${o2 & 6 ? `${r(rd)}-X.hi-1` : `X.hi${rd === 15 ? '' : `+${r(rd)}`}`}|0;}`);
  if (o1 === 24 && o2 === 0) return void simple(() => `${w(rn)}=X.usad8(${r(rm)},${r(rs)})${rd === 15 ? '' : `+${r(rd)}`}|0;`);
  const lsb = ins >>> 7 & 31;
  if (o1 >= 28 && o1 < 30) return bf('bfi', rd, rm, lsb, (ins >>> 16 & 31) - lsb + 1);
  if (o1 >= 26 && o1 < 28) return bf('sbfx', rd, rm, lsb, (ins >>> 16 & 31) + 1);
  if (o1 >= 30) { if (o2 === 7) { const p = pc; return void branch(() => `X.und(${p},${ins | 0},0);`); } return bf('ubfx', rd, rm, lsb, (ins >>> 16 & 31) + 1); }
  und(ins);
}

// ---------- Thumb
let itq = [];
function decodeT16(h) {
  const inIT = itq.length > 0; cond = inIT ? itq.shift() : 14; const S_ = inIT ? 0 : 1;
  const d = h & 7, n = h >> 3 & 7, m = h >> 6 & 7, d8 = h >> 8 & 7, i8 = h & 255, i5 = h >> 6 & 31;
  switch (h >> 12) {
    case 0: case 1:
      if (h >> 11 === 3) return dp(h >> 9 & 1 ? 'sub' : 'add', S_, d, n, h >> 10 & 1 ? imm(m) : { v: () => r(m) });
      return dp('mov', S_, d, null, shImm(h >> 11 & 3, n, i5));
    case 2: case 3: { const o = h >> 11 & 3; return dp(['mov', 'cmp', 'add', 'sub'][o], S_, d8, o ? d8 : null, imm(i8)); }
    case 4:
      if (h >> 11 === 9) return ls(1, 'w', d8, 15, i8 * 4, 1, 0);
      if (h >> 10 === 16) {
        const o = h >> 6 & 15;
        const nm = ['and', 'eor', 0, 0, 0, 'adc', 'sbc', 0, 'tst', 0, 'cmp', 'cmn', 'orr', 0, 'bic', 'mvn'][o];
        if (nm) return dp(nm, S_, d, nm === 'mvn' ? null : d, { v: () => r(n) });
        if (o === 9) return dp('rsb', S_, d, n, imm(0));
        if (o === 13) return mulFlags(S_, () => `Math.imul(${r(n)},${r(d)})`, d);
        return dp('mov', S_, d, null, shReg(o === 7 ? 3 : o - 2, d, n));
      } else {
        const o = h >> 8 & 3, rd = (h >> 4 & 8) | d, rm = h >> 3 & 15;
        if (o === 3) { if (h & 128) { const l = pc + 2 | 1; return void branch(() => `{const t=${r(rm)};${w(14)}=${l};` + bxTo('t') + '}'); } return void branch(() => bxTo(r(rm))); }
        return dp(['add', 'cmp', 'mov'][o], 0, rd, o === 2 ? null : rd, { v: () => r(rm) });
      }
    case 5: { const o = h >> 9 & 7; return ls(o > 2 ? 1 : 0, ['w', 'h', 'b', 'sb', 'w', 'h', 'b', 'sh'][o], d, n, () => r(m), 1, 0); }
    case 6: return ls(h >> 11 & 1, 'w', d, n, i5 * 4, 1, 0);
    case 7: return ls(h >> 11 & 1, 'b', d, n, i5, 1, 0);
    case 8: return ls(h >> 11 & 1, 'h', d, n, i5 * 2, 1, 0);
    case 9: return ls(h >> 11 & 1, 'w', d8, 13, i8 * 4, 1, 0);
    case 10: { const p = (pc + 4 & -4) + i8 * 4; return void simple(() => h >> 11 & 1 ? `${w(d8)}=${r(13)}+${i8 * 4}|0;` : `${w(d8)}=${p};`); }
    case 11: {
      const o = h >> 8 & 15;
      if (o === 0) { const k = (h & 127) * 4; return void simple(() => `${w(13)}=${r(13)}${h & 128 ? '-' : '+'}${k}|0;`); }
      if (o === 4 || o === 5) return ldm(0, 13, h & 255 | (h >> 8 & 1) << 14, 0, 1, 1);
      if (o === 12 || o === 13) return ldm(1, 13, h & 255 | (h >> 8 & 1) << 15, 1, 0, 1);
      if (o === 1 || o === 3 || o === 9 || o === 11) { const t = pc + 4 + ((h >> 9 & 1) << 6 | (h >> 3 & 31) << 1), nz = h >> 11 & 1;
        return void branch(() => `if(${r(d)}${nz ? '!==' : '==='}0)${leave(t, 1)}`, 0); }
      if (o === 2) return void simple(() => `${w(d)}=${ext(['sxth', 'sxtb', 'uxth', 'uxtb'][h >> 6 & 3], n, 0)};`);
      if (o === 10) return void simple(() => h >> 6 & 3 ? (h >> 6 & 3) === 1 ? `{const q=${r(n)};${w(d)}=(q&0xff00ff)<<8|q>>>8&0xff00ff;}` : `{const q=${r(n)};${w(d)}=(q<<8|q>>>8&255)<<16>>16;}` : `${w(d)}=X.rev(${r(n)});`);
      if (o === 15) { const fc = h >> 4 & 15, mk = h & 15; if (mk) { const cnt = mk & 1 ? 4 : mk & 2 ? 3 : mk & 4 ? 2 : 1; itq = [fc];
        for (let i = 1; i < cnt; i++) itq.push(fc & 14 | mk >> (4 - i) & 1); if (fc === 14) itq = itq.map(() => 14); } return; }
      if (o === 6) return; // cps/setend
      return void branch(() => `throw new Error('BKPT ${h & 255}');`);
    }
    case 12: { const l = h >> 11 & 1; return ldm(l, d8, i8, 1, 0, l ? !(i8 >> d8 & 1) : 1); }
    case 13: {
      const c = h >> 8 & 15;
      if (c === 15) return void branch(() => `cpu.svc=${i8};` + leave(HOST + 4, 1));
      if (c === 14) return und(h);
      cond = c; const t = pc + 4 + (h << 24 >> 23); return void branch(() => jump(t));
    }
    case 14: { const t = pc + 4 + (h << 21 >> 20); return void branch(() => jump(t)); }
  }
}
function tImm(i12) {
  const b = i12 & 255;
  if (!(i12 >> 10)) return imm([b, b << 16 | b, b << 24 | b << 8, b * 0x1010101][i12 >> 8 & 3]);
  const rot = i12 >> 7, v = 128 | i12 & 127, x = v >>> rot | v << (32 - rot); return imm(x, x >>> 31);
}
function decodeT32(ins) {
  cond = itq.length ? itq.shift() : 14;
  const h1 = ins >>> 16, rn = h1 & 15, rd = ins >>> 8 & 15, rt = ins >>> 12 & 15, rm = ins & 15, s = h1 >> 4 & 1;
  const op1 = h1 >> 11 & 3, op2 = h1 >> 4 & 127;
  if (op1 === 1) {
    if ((op2 & 0x64) === 0) return ldm(s, rn, ins & 0xffff, h1 >> 7 & 1, h1 >> 8 & 1, h1 >> 5 & 1);
    if ((op2 & 0x64) === 4) {
      const i8 = (ins & 255) * 4, P = h1 >> 8 & 1, U = h1 >> 7 & 1, W = h1 >> 5 & 1;
      if (!P && !W) {
        if (!U) return s ? ldrexI(rt, rn, i8) : strexI(rd, rt, rn, i8);
        const o = ins >>> 4 & 15;
        if (s && o < 2) { const p = pc + 4; return void branch(() => { const b = rn === 15 ? String(p) : r(rn); return `{const o=${o ? ldu16(`${b}+${r(rm)}*2`) : ldu8(`${b}+${r(rm)}`)};` + leave(`${p}+o*2`, 1) + '}'; }); }
        const k = { 4: 'b', 5: 'h', 7: 'd' }[o]; if (!k) return und(ins); return s ? ldrex(rt, rn, k, rd) : strex(rm, rt, rn, k, rd);
      }
      return ls(s, 'd', rt, rn, U ? i8 : -i8, P, W, rd);
    }
    if ((op2 & 0x60) === 0x20) {
      const o = h1 >> 5 & 15, sh = shImm(ins >>> 4 & 3, rm, (ins >>> 12 & 7) << 2 | ins >>> 6 & 3);
      if (o === 6) { const n = (ins >>> 12 & 7) << 2 | ins >>> 6 & 3; return void simple(() => ins >>> 5 & 1 ? `${w(rd)}=${r(rn)}&-65536|${r(rm)}>>${n || 31}&65535;` : `${w(rd)}=${r(rn)}&65535|${r(rm)}<<${n}&-65536;`); }
      return tdp(o, s, rd, rn, sh);
    }
    if ((ins >>> 8 & 14) === 10) { if ((ins >>> 24 & 15) === 15 || false) return neonDP(0xf2000000 | (ins >>> 28 & 1) << 24 | ins & 0xffffff); return vfpIns(ins); }
    if ((h1 >> 8 & 0xef) === 0xef) return neonDP(0xf2000000 | (ins >>> 28 & 1) << 24 | ins & 0xffffff);
    if ((ins >>> 8 & 15) === 15) return s ? void simple(() => rt === 15 ? '' : `${w(rt)}=cpu.tls|0;`) : undefined;
    return und(ins);
  }
  if (op1 === 2) {
    if (ins & 0x8000) {
      const s1 = h1 >> 10 & 1, j1 = ins >>> 13 & 1, j2 = ins >>> 11 & 1, k = ins >>> 12 & 7;
      if (k & 5) { // B.W / BL / BLX
        const i1 = 1 ^ j1 ^ s1, i2 = 1 ^ j2 ^ s1, off = (s1 ? -1 << 24 : 0) | i1 << 23 | i2 << 22 | (h1 & 0x3ff) << 12 | (ins & 0x7ff) << 1;
        const p = pc + 4, l = pc + 4 | 1;
        if ((k & 5) === 1) return void branch(() => jump(p + off));
        if ((k & 5) === 5) return void branch(() => `${w(14)}=${l};` + leave(p + off, 1));
        return void branch(() => `${w(14)}=${l};` + leave((p & -4) + (off & -4), 0));
      }
      const c = h1 >> 6 & 15;
      if (c < 14) { const off = (s1 ? -1 << 20 : 0) | j2 << 19 | j1 << 18 | (h1 & 63) << 12 | (ins & 0x7ff) << 1, t = pc + 4 + off; cond = c; return void branch(() => jump(t)); }
      const m = h1 >> 4 & 127;
      if (m === 0x3a || m === 0x3b) return;
      if (m === 0x38) return void simple(() => `{const x=${r(rn)};n=x;z=x&0x40000000?0:1;c=x>>>29&1;v=x>>>28&1;}`, 0, ALL);
      if (m === 0x3e) return void simple(() => `${w(rd)}=(n<0?0x80000000:0)|(z===0?0x40000000:0)|c<<29|v<<28|16;`, ALL);
      return und(ins);
    }
    const i12 = (h1 >> 10 & 1) << 11 | (ins >>> 12 & 7) << 8 | ins & 255;
    if (!(h1 >> 9 & 1)) return tdp(h1 >> 5 & 15, s, rd, rn, tImm(i12));
    const o = h1 >> 4 & 31, lsb = (ins >>> 12 & 7) << 2 | ins >>> 6 & 3, wm1 = ins & 31, i16 = rn << 12 | i12;
    switch (o) {
      case 0: case 10: { const v = o ? -i12 : i12, p = (pc + 4 & -4) + v; return void simple(() => rn === 15 ? `${w(rd)}=${p};` : `${w(rd)}=${r(rn)}+(${v})|0;`); }
      case 4: return void simple(() => `${w(rd)}=${i16};`);
      case 12: return void simple(() => `${w(rd)}=${r(rd)}&65535|${i16 << 16};`);
      case 20: return bf('sbfx', rd, rn, lsb, wm1 + 1); case 28: return bf('ubfx', rd, rn, lsb, wm1 + 1); case 22: return bf('bfi', rd, rn, lsb, wm1 - lsb + 1);
      case 16: case 18: case 24: case 26: { const v = shImm(o & 2 ? 2 : 0, rn, lsb), u = o & 8; return void simple(() => `${w(rd)}=X.${u ? 'usat' : 'ssat'}(${v.v()},${u ? wm1 : wm1 + 1});`); }
    }
    return und(ins);
  }
  // op1 === 3
  if ((op2 & 0x71) === 0x10) return neonLS(0xf4000000 | ins & 0xffffff);
  if (op2 < 32) {
    const size = h1 >> 5 & 3, sg = h1 >> 8 & 1, u12 = h1 >> 7 & 1;
    if (size === 3) return und(ins);
    if (s && rt === 15 && size < 2) return; // PLD / PLI
    const k = (sg ? 's' : '') + 'bhw'[size];
    if (rn === 15) return ls(1, k, rt, 15, u12 ? ins & 0xfff : -(ins & 0xfff), 1, 0);
    if (u12) return ls(s, k, rt, rn, ins & 0xfff, 1, 0);
    if (ins >>> 11 & 1) { const i = ins & 255, U = ins >>> 9 & 1; return ls(s, k, rt, rn, U ? i : -i, ins >>> 10 & 1, ins >>> 8 & 1); }
    const sh = ins >>> 4 & 3; return ls(s, k, rt, rn, () => `(${r(rm)}<<${sh})`, 1, 0);
  }
  if (op2 >= 64) return vfpOrNeon(ins);
  if (op2 < 48) {
    const o = h1 >> 4 & 15, q = ins >>> 4 & 15;
    if (q === 0) return dp('mov', o & 1, rd, null, shReg(o >> 1, rn, rm));
    if (o < 8 && q & 8) { const e = ['sxth', 'uxth', 'sxtb16', 'uxtb16', 'sxtb', 'uxtb'][o], rot = (q & 3) * 8;
      return void simple(() => rn === 15 ? `${w(rd)}=${ext(e, rm, rot)};` : e.endsWith('16') ? `{const q=${ext(e, rm, rot)},p=${r(rn)};${w(rd)}=(p+q&65535)|((p>>>16)+(q>>>16)<<16);}` : `${w(rd)}=${r(rn)}+${ext(e, rm, rot)}|0;`); }
    if (o >= 8 && q < 8) { const pop = { 0: 4, 1: 0, 2: 1, 4: 7, 5: 3, 6: 2 }[o & 7]; return void simple(() => `${w(rd)}=X.par(${pop},${(q & 4 ? 4 : 0) | [1, 2, 3][q & 3]},${r(rn)},${r(rm)});`); }
    if (o === 9 && q >= 8) return void simple(() => [`${w(rd)}=X.rev(${r(rm)});`, `{const q=${r(rm)};${w(rd)}=(q&0xff00ff)<<8|q>>>8&0xff00ff;}`, `${w(rd)}=X.rbit(${r(rm)});`, `{const q=${r(rm)};${w(rd)}=(q<<8|q>>>8&255)<<16>>16;}`][q & 3]);
    if (o === 11 && q === 8) return void simple(() => `${w(rd)}=Math.clz32(${r(rm)});`);
    if (o === 10 && q === 8) return media.sel(rd, rn, rm);
    return und(ins);
  }
  if (op2 < 56) {
    const o = h1 >> 4 & 7, q = ins >>> 4 & 3;
    if (o === 0) return q ? mulFlags(0, () => `${r(rt)}-Math.imul(${r(rn)},${r(rm)})|0`, rd) : mulFlags(0, () => `Math.imul(${r(rn)},${r(rm)})${rt === 15 ? '' : `+${r(rt)}`}|0`, rd);
    if (o === 1) return rt === 15 ? smulxy(3, q >> 1, q & 1, rd, 0, rn, rm) : smulxy(0, q >> 1, q & 1, rd, rt, rn, rm);
    if (o === 2 || o === 4) return dual(q & 1 | (o === 4 ? 2 : 0), rd, rt, rn, rm);
    if (o === 3) return void simple(() => `${w(rd)}=Math.floor(${r(rn)}*${half(r(rm), q & 1)}/65536)${rt === 15 ? '' : `+${r(rt)}`}|0;`);
    if (o === 5 || o === 6) return void simple(() => `{X.smull(${r(rn)},${r(rm)});${w(rd)}=${o === 6 ? `${r(rt)}-X.hi-1` : `X.hi${rt === 15 ? '' : `+${r(rt)}`}`}|0;}`);
    return void simple(() => `${w(rd)}=X.usad8(${r(rn)},${r(rm)})${rt === 15 ? '' : `+${r(rt)}`}|0;`);
  }
  const o = h1 >> 4 & 7, q = ins >>> 4 & 15;
  if (q === 15) return void simple(() => `${w(rd)}=${o === 1 ? `${r(rn)}/${r(rm)}` : `(${r(rn)}>>>0)/(${r(rm)}>>>0)`}|0;`);
  if (q === 0) return mull(o & 2 ? 'umull' : 'smull', rt, rd, rn, rm, o & 4, 0);
  if (o === 6 && q === 6) return void simple(() => `{let l=X.umull(${r(rn)},${r(rm)});l=X.acc(l,${r(rt)},0);l=X.acc(l,${r(rd)},0);${w(rt)}=l;${w(rd)}=X.hi;}`);
  if (o === 4 && q >= 8 && q < 12) return smulxy(2, q >> 1 & 1, q & 1, rd, rt, rn, rm);
  und(ins);
}
function vfpOrNeon(ins) {
  if ((ins >>> 24 & 0xef) === 0xef) return neonDP(0xf2000000 | (ins >>> 28 & 1) << 24 | ins & 0xffffff);
  if ((ins >>> 9 & 7) === 5) return vfpIns(ins); und(ins);
}
const ldrexI = (rt, rn, i) => simple(() => `${w(rt)}=${ld32(`${r(rn)}+${i}`)};`);
const strexI = (rd, rt, rn, i) => simple(() => st32(`${r(rn)}+${i}`, r(rt)) + `${w(rd)}=0;`);
function tdp(o, s, rd, rn, o2) {
  const nm = ['and', 'bic', 'orr', 'orn', 'eor', '', '', '', 'add', '', 'adc', 'sbc', '', 'sub', 'rsb', ''][o];
  if (!nm) return und(0);
  if (rd === 15 && s) return dp({ and: 'tst', eor: 'teq', add: 'cmn', sub: 'cmp' }[nm], 1, 0, rn, o2);
  if (rn === 15 && nm === 'orr') return dp('mov', s, rd, null, o2);
  if (rn === 15 && nm === 'orn') return dp('mvn', s, rd, null, o2);
  dp(nm, s, rd, rn, o2);
}

// ---------- translate one block
const mk = new Function('R', 'F', 'FP', 'S', 'D', 'SI', 'dv', 'X', 'N', 'cpu', 'src', 'return eval(src)');
function translate(addr, t) {
  items = []; pc = start = addr; T = t; ended = 0; hasLoop = 0; itq = [];
  let count = 0;
  while (!ended && (count < 48 || itq.length)) {
    const k = items.length; let len = 4;
    if (t) {
      const h = dv.getUint16(pc, true);
      if (h >= 0xe800) decodeT32((h << 16 | dv.getUint16(pc + 2, true)) >>> 0); else { decodeT16(h); len = 2; }
    } else decodeARM(dv.getUint32(pc, true));
    pc += len; count++;
  }
  const end = pc;
  if (!ended) { cond = 14; add(ALL, 0, () => leave(end, t)); }
  used = []; mod = [];
  let live = ALL;
  for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; it.live = live; live = (live & ~it.wr) | it.rd; }
  let body = '';
  for (const it of items) { pc = it.pc; const g = it.gen(it.live); body += it.cond < 14 ? `if(${CC[it.cond]}){${g}}` : g; body += '\n'; }
  let wb = ''; for (let i = 0; i < 15; i++) if (mod[i]) wb += `R[${i}]=r${i};`;
  if (items.some(i => i.wr) || /\b[nzcv]=/.test(body)) wb += 'F[0]=n;F[1]=z;F[2]=c;F[3]=v;';
  body = body.replaceAll(EXIT, wb).replaceAll('LEN', count);
  const regs = []; for (let i = 0; i < 15; i++) if (used[i]) regs.push(`r${i}=R[${i}]`);
  const src = `(function(){${regs.length ? `let ${regs.join(',')};` : ''}let n=F[0],z=F[1],c=F[2],v=F[3];cpu.t-=${count};${hasLoop ? 'L:for(;;){' : ''}\n${body}${hasLoop ? '}' : ''}})`;
  const fn = mk(R, F, FP, S, D, SI, dv, X, N, cpu, src);
  cpu.blocks++; return fn;
}
const cacheA = [], cacheT = [];
export function lookup(p, t) {
  const c = t ? cacheT : cacheA, i = t ? p >>> 1 : p >>> 2;
  return c[i] || (c[i] = translate(p, t));
}
const hooked = new Map(); // code address (with Thumb bit) -> replacement
export function hookCode(p, f) { const c = p & 1 ? cacheT : cacheA, i = p & 1 ? p >>> 1 : p >>> 2, o = hooked.get(p) || translate(p & -2, p & 1); hooked.set(p, f); c[i] = f; return o; }
export function flush() { cacheA.length = cacheT.length = 0; for (const [p, f] of hooked) (p & 1 ? cacheT : cacheA)[p & 1 ? p >>> 1 : p >>> 2] = f; }
export const disSrc = (p, t) => translate(p, t).toString();

// Run until pc hits RET, the time slice runs out, or a host call asks to wait.
// Returns true when RET was reached.
export function run(slice) {
  cpu.t = slice; cpu.wait = null;
  while (cpu.t > 0) {
    const p = R[15];
    if (p >= HOST && p < HOST_END) {
      if (p === RET) return true;
      const lr = R[14]; R[15] = lr & -2; cpu.T = lr & 1;       // default: return to caller
      const f = cpu.host[(p - HOST) >> 2];
      if (!f) throw new Error('Переход по неизвестному host-адресу 0x' + p.toString(16));
      cpu.last = (p - HOST) >> 2; cpu.t -= 8; f();
      if (cpu.wait) return false;
      continue;
    }
    if (p < 0x1000 || p >= MEM_SIZE) throw new Error(`Переход по неверному адресу 0x${(p >>> 0).toString(16)} (lr=0x${(R[14] >>> 0).toString(16)})`);
    const t = cpu.T, c = t ? cacheT : cacheA, i = t ? p >>> 1 : p >>> 2;
    cpu.pc = p; (c[i] || (c[i] = translate(p, t)))();
  }
  return false;
}
