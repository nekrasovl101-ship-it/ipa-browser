// Plays what the emulator worker asks for. The AudioContext starts on the first user gesture.
let ac, gain, muted = false; const bufs = new Map(), voices = new Map(); let onDur = () => {};
const ctx = () => { if (!ac) { ac = new AudioContext(); gain = ac.createGain(); gain.gain.value = muted ? 0 : 1; gain.connect(ac.destination); } return ac; };
export const unlock = () => { ctx().resume(); }, setMuted = m => { muted = m; if (gain) gain.gain.value = m ? 0 : 1; }, setOnDur = f => { onDur = f; };
const mk = (d, ch, rate) => { const n = Math.max(1, Math.floor(d.length / ch)), b = ctx().createBuffer(ch, n, Math.max(3000, Math.min(384000, rate))); for (let c = 0; c < ch; c++) { const o = b.getChannelData(c); for (let i = 0; i < n; i++) o[i] = d[i * ch + c] / 32768; } return b; };
const stop = v => { const x = voices.get(v); if (!x) return; voices.delete(v); x.dead = true; for (const s of x.src) { try { s.onended = null; s.stop(); } catch { } } x.g.disconnect(); };
const voice = (v, vol, pan) => { let x = voices.get(v); if (!x) { const g = ctx().createGain(); g.gain.value = vol ?? 1; let o = g; if (pan) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); o = p; } o.connect(group(cur)); voices.set(v, x = { g, src: new Set(), end: 0 }); } return x; };
let cur = ''; const groups = new Map(), group = k => { let g = groups.get(k); if (!g) { g = ctx().createGain(); g.connect(gain); groups.set(k, g); } return g; };
export const hush = (k, on) => { const g = groups.get(k); if (g) g.gain.value = on ? 0 : 1; };
export const stopApp = k => { for (const v of [...voices.keys()]) if (v.startsWith(k + '\n')) stop(v); for (const b of [...bufs.keys()]) if (b.startsWith(k + '\n')) bufs.delete(b); groups.get(k)?.disconnect(); groups.delete(k); };
export function handle(k, m) {
  cur = k; const raw = m.id; m = { ...m, id: k + '\n' + m.id, v: k + '\n' + m.v };
  switch (m.op) {
    case 'pcm': bufs.set(m.id, Promise.resolve(mk(m.d, m.ch, m.rate))); break;
    case 'enc': bufs.set(m.id, ctx().decodeAudioData(m.d.buffer).then(b => { onDur(k, raw, b.duration); return b; }, () => null)); break;
    case 'free': bufs.delete(m.id); break;
    case 'play': { const p = bufs.get(m.id); if (!p) break; stop(m.v); const x = voice(m.v, m.vol, m.pan); p.then(b => { if (!b || x.dead) return; const s = ac.createBufferSource(); s.buffer = b; s.loop = m.loop || m.n > 0; if (m.rate) s.playbackRate.value = m.rate; s.connect(x.g); s.onended = () => stop(m.v); s.start(0, Math.min(m.at || 0, b.duration)); if (!m.loop && m.n > 0) s.stop(ac.currentTime + b.duration * (m.n + 1) - (m.at || 0)); x.src.add(s); }); break; }
    case 'chunk': { const x = voice(m.v, m.vol), s = ctx().createBufferSource(); s.buffer = mk(m.d, m.ch, m.rate); s.connect(x.g); const t = Math.max(ac.currentTime + (x.end < ac.currentTime ? .05 : 0), x.end); s.start(t); x.end = t + s.buffer.duration; x.src.add(s); s.onended = () => x.src.delete(s); break; }
    case 'vol': { const x = voices.get(m.v); if (x) x.g.gain.value = m.vol; break; } case 'rate': { const x = voices.get(m.v); if (x) for (const s of x.src) s.playbackRate.value = m.rate; break; }
    case 'stop': stop(m.v); break; case 'vibrate': navigator.vibrate?.(300); break;
  }
}
// Decodes a list of compressed files to 16-bit PCM and hands each one back.
export async function decode(list, one) {
  const oc = new OfflineAudioContext(1, 1, 44100);
  await Promise.all(list.map(async (b, i) => { try { const a = await oc.decodeAudioData(b.buffer), ch = Math.min(2, a.numberOfChannels), d = new Int16Array(a.length * ch); for (let c = 0; c < ch; c++) { const x = a.getChannelData(c); for (let k = 0; k < a.length; k++) d[k * ch + c] = Math.max(-1, Math.min(1, x[k])) * 32767; } one({ i, rate: a.sampleRate, ch, d }); } catch { } }));
}
