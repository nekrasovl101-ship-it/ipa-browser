// Wallpapers for tall phones (folded light) and for old systems (water, linen, aurora), drawn here as SVG.
const svg = (defs, body, w = 414, h = 896) => 'url("data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 2}" height="${h * 2}" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs>${body}</svg>`) + '")';
const lg = (id, cs, a = 'x2="0" y2="1"') => `<linearGradient id="${id}" ${a}>${cs.map((c, i) => `<stop offset="${(i / (cs.length - 1)).toFixed(3)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const blur = (id, n) => `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${n}"/></filter>`;
// sheets of light folded over each other: every sheet has its own gradient, a soft shadow and a bright edge
function folds(bg, sheets, edge = '#fff') {
  let d = lg('b', bg) + blur('s', 26) + blur('e', 5), o = '<rect width="414" height="896" fill="url(#b)"/>';
  sheets.forEach((c, i) => { const n = sheets.length, y = 120 + i * 760 / n, r = i % 2 ? 1 : -1, x = r > 0 ? -60 : 474, X = 414 - x, p = `M${x} ${y + 210}C${x + r * 150} ${y - 90} ${X - r * 190} ${y + 40} ${X} ${y - 130}`, z = `${p}V1100H${x}z`;
    d += lg('g' + i, c, r > 0 ? 'x1="0" y1=".1" x2="1" y2=".7"' : 'x1="1" y1=".1" x2="0" y2=".7"'); o += `<path d="${z}" fill="#000" opacity=".3" filter="url(#s)" transform="translate(0 -14)"/><path d="${z}" fill="url(#g${i})"/><path d="${p}" fill="none" stroke="${edge}" stroke-width="7" opacity=".55" filter="url(#e)" transform="translate(0 5)"/>`; });
  return svg(d, o);
}
const glow = (bg, spots, n = 70) => svg(lg('b', bg) + blur('s', n), `<rect width="414" height="896" fill="url(#b)"/><g filter="url(#s)">${spots.map(([x, y, rx, ry, c, a = 0]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}" transform="rotate(${a} ${x} ${y})"/>`).join('')}</g>`);
const rnd = s => () => (s = s * 16807 % 2147483647) / 2147483647;
const drops = () => { const r = rnd(77), l = []; for (let i = 0; i < 900 && l.length < 120; i++) { const q = 2 + r() ** 4 * 24, x = r() * 320, y = r() * 568; if (l.every(d => Math.hypot(d[0] - x, d[1] - y) > d[2] + q + 2)) l.push([x, y, q]); }
  const f = n => n.toFixed(1); return svg(lg('b', ['#7fa9bf', '#4d7d98', '#2b5570']) + lg('d', ['#274f69', '#6f9db5', '#cfe5ee']) + blur('s', 1.6) + blur('e', .6), '<rect width="320" height="568" fill="url(#b)"/>' + l.map(([x, y, q]) => `<ellipse cx="${f(x)}" cy="${f(y + q * .22)}" rx="${f(q * 1.03)}" ry="${f(q)}" fill="#10303f" opacity=".5" filter="url(#s)"/><ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(q)}" ry="${f(q * .95)}" fill="url(#d)" opacity=".8"/><ellipse cx="${f(x - q * .3)}" cy="${f(y - q * .45)}" rx="${f(q * .34)}" ry="${f(q * .2)}" fill="#fff" opacity=".9" filter="url(#e)"/>`).join(''), 320, 568); };
const rings = () => { let o = '<rect width="320" height="568" fill="url(#b)"/>'; for (let i = 15; i--;) { const q = 14 + i * 27, a = (1 - i / 16) * .6; o += `<ellipse cx="160" cy="330" rx="${q}" ry="${q * .56}" fill="none" stroke="#e6f5fb" stroke-width="${7 - i * .25}" opacity="${a.toFixed(2)}" filter="url(#s)"/><ellipse cx="160" cy="${338 + i}" rx="${q}" ry="${q * .56}" fill="none" stroke="#0d3a55" stroke-width="${8 - i * .25}" opacity="${(a * .8).toFixed(2)}" filter="url(#s)"/>`; } return svg(lg('b', ['#b8d7e3', '#5f9ab7', '#1d5273']) + blur('s', 3), o, 320, 568); };
export const NEW = {
  'Рассвет': folds(['#fff3c9', '#ffd36b'], [['#ffe27a', '#ff9d3c', '#f2553d'], ['#ffb35c', '#f4567a', '#a43bb5'], ['#ff7d8e', '#b14ad8', '#4b3fd0'], ['#a86bff', '#4b4be0', '#16206e']]),
  'Лазурь': folds(['#e2f8ff', '#8fdcff'], [['#b5f0ff', '#46b8f5', '#1d6fe0'], ['#6fe0f0', '#1f8fe8', '#1a45b8'], ['#4cc3ff', '#2559d6', '#1a2480'], ['#3f8bff', '#1c2f9c', '#0a1145']]),
  'Пион': folds(['#ffeaf3', '#ffb7d2'], [['#ffd0e2', '#ff83b0', '#e8468c'], ['#ffa0b8', '#ef4f93', '#a22a92'], ['#ff7fae', '#b737a8', '#5c2496'], ['#d560d0', '#6a2aa8', '#261052']]),
  'Мята': folds(['#f1ffe2', '#b8f0b4'], [['#dcfa9e', '#6fdc8c', '#1fa886'], ['#9cf0a8', '#28b795', '#0f7488'], ['#5fe0b8', '#168f9c', '#114a78'], ['#36c0b8', '#125f85', '#0a2348']]),
  'Полночь': folds(['#0b0d1c', '#141a38'], [['#2b3570', '#1a2150', '#0b0e28'], ['#5a3fa8', '#2a2468', '#0d0f2a'], ['#2f63c8', '#1d2f7c', '#0a0d26'], ['#8a4bd0', '#2e2470', '#070816']], '#a9b8ff'),
  'Сияние': glow(['#0a0f2c', '#152a5c', '#0a0f2c'], [[90, 200, 90, 330, '#27d3a2', 24], [250, 320, 80, 380, '#3f8cff', 30], [370, 560, 90, 330, '#a04dff', 22], [90, 800, 200, 110, '#ff5fa0']], 55),
  'Закатное стекло': glow(['#ffcf9e', '#ff8f8a', '#6a4bd0'], [[60, 130, 190, 150, '#ffe9a8'], [360, 330, 190, 170, '#ff6f91'], [80, 560, 210, 170, '#c04fd6'], [340, 800, 230, 170, '#3a4be8']]),
  'Графит': folds(['#5a5d66', '#33353c'], [['#8b8f9a', '#4c4f59', '#26282e'], ['#6b6e79', '#393b43', '#1b1c21'], ['#555862', '#2b2d34', '#131418'], ['#41444d', '#1f2126', '#0a0b0d']])
};
export const OLD = { 'Капли': drops(), 'Круги на воде': rings(),
  'Полярная ночь': glow(['#060a20', '#23164e', '#070717'], [[210, 330, 260, 70, '#7a4fd8', -24], [150, 430, 230, 46, '#d868c0', -24], [300, 250, 160, 40, '#58a6ff', -24]], 34),
  'Лён': svg('<pattern id="p" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#454a55"/><path d="M0 1h6M0 4h6" stroke="#525864" stroke-width="1.1"/><path d="M1 0v6M4 0v6" stroke="#373b45" stroke-width="1"/></pattern><radialGradient id="v" cy=".35" r=".9"><stop stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-opacity=".5"/></radialGradient>', '<rect width="320" height="568" fill="url(#p)"/><rect width="320" height="568" fill="url(#v)"/>', 320, 568) };
