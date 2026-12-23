// Wallpapers, drawn here as SVG.
const W = (a, b, c, s) => 'url("data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 568" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs><rect width="320" height="568" fill="url(#g)"/>${s}</svg>`) + '")';
const hill = (y, h, c, k) => { let d = `M0 568V${y}`; for (let x = 0; x <= 320; x += 20) d += `L${x} ${(y + Math.sin(x * k + y) * h + Math.sin(x * k * 2.7) * h * .35).toFixed(1)}`; return `<path d="${d}V568z" fill="${c}"/>`; };
export const WALLS = {
  'Вечерние холмы': W('#27476b', '#d98a5f', '#f3c88c', '<circle cx="214" cy="262" r="30" fill="#ffe9bd"/>' + hill(330, 20, '#a65f58', .016) + hill(385, 24, '#74485a', .021) + hill(450, 22, '#43344f', .014) + hill(515, 16, '#241f38', .024)),
  'Бумажные волны': W('#1d5c63', '#2d7f80', '#e8dcc0', [0, 1, 2, 3, 4, 5].map(i => hill(170 + i * 70, 20, ['#256e72', '#3a9190', '#74b5a4', '#b5d1b4', '#ecd9ad', '#e3b377'][i], .012 + i * .002)).join('')),
  'Сосны': W('#cfdcd8', '#9cb8b2', '#3d5f5c', Array.from({ length: 22 }, (_, i) => { const x = i * 47 % 340 - 14, r = i / 22, h = 110 + i * 31 % 70 + r * 60, y = 390 + r * 180; return `<path d="M${x} ${y}l17-${h | 0} 17 ${h | 0}z" fill="hsl(168 ${18 + r * 12 | 0}% ${48 - r * 34 | 0}%)"/>`; }).join('')),
  'Ленты': W('#f7ead9', '#f3b9a0', '#7d6bb0', [['#ef8f7c', 120], ['#d9698a', 210], ['#9a5aa3', 300], ['#5d56a6', 390]].map(([c, y]) => `<path d="M-20 ${y}C90 ${y - 130} 210 ${y + 170} 340 ${y - 20}V${y + 90}C210 ${y + 260} 90 ${y - 30} -20 ${y + 110}z" fill="${c}" opacity=".82"/>`).join('')),
  'Прилив': W('#0f2747', '#1f6f8f', '#9fe0d0', [0, 1, 2, 3].map(i => `<ellipse cx="${40 + i * 80}" cy="${600 - i * 50}" rx="${330 - i * 40}" ry="${250 - i * 40}" fill="#fff" opacity=".09"/>`).join('')),
  'Ночное поле': W('#0d1230', '#2b2a5a', '#6c4a76', Array.from({ length: 70 }, (_, i) => `<circle cx="${i * 89 % 320}" cy="${i * 53 % 380}" r="${.7 + i % 3 * .5}" fill="#fff" opacity="${.3 + i % 5 * .14}"/>`).join('') + hill(450, 14, '#15132c', .02))
};
