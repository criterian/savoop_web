// Savoop logosu (yazı + iç içe iki halka): metni Manrope Bold'dan vektöre çevirir, sıkı viewBox hesaplar,
// SVG varyantlarını, ortak TS modülünü ve uygulama simgelerini üretir.
// Çalıştırma (web/ klasöründen):
//   npm i --no-save --no-package-lock opentype.js@1.3.4 sharp@0.34.3 @expo-google-fonts/manrope@0.4.1
//   node design/logo/build.mjs .. && bash scripts/sync-core.sh   (argüman: içinde web/ ve mobile/ olan Savoop klasörü)
// Tasarım kaynağı: "Savoop Logo — Minimal Redesign" tasarım tuvali (birincil logo, uygulama ikonu, renk paleti).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const opentype = require('opentype.js');
const sharp = require('sharp');

const ROOT = process.argv[2]; // Savoop klasörü
if (!ROOT) throw new Error('Kullanım: node design/logo/build.mjs <Savoop klasörü>');
const font = opentype.loadSync(require.resolve('@expo-google-fonts/manrope/700Bold/Manrope_700Bold.ttf'));

// ---- palet (tasarımdaki "Renk paleti")
const C = { ink: '#0A0F14', deepTeal: '#0F3D3E', teal: '#2E6F73', mist: '#7FB3B8', sand: '#EADCC8', ember: '#C6601F' };

// ---- halkalar (kendi koordinatları, viewBox "12 2 150 96"): sol halka döngü, sağ halka birikim.
// Sağ halka sol halkanın üstünden, sol halka alt kesişimde sağın üstünden geçer; geçişlerdeki boşluk maskeyle açılır
// (zemin rengine bağlı değil).
const R = {
  viewBox: [12, 2, 150, 96],
  left: { cx: 60, cy: 50, r: 38 },
  right: { cx: 114, cy: 50, r: 38 },
  /** sol halkanın sağ halkanın üstünden geçen yayı (alt kesişim) */
  over: 'M 95.71 63 A 38 38 0 0 1 73 85.71',
  stroke: 18,
  gap: 28,
};

/** Halka SVG'si. `id` maskeler için benzersiz önek; `sw`/`gap` küçük boyutlarda kalınlaştırmak için. */
function ringsSvg({ id, loop, value, sw = R.stroke, gap = R.gap, transform = '' }) {
  const { left: L, right: Rt } = R;
  const box = `x="0" y="-10" width="200" height="120"`;
  return `<defs>
    <mask id="${id}a" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="#fff"/><circle cx="${Rt.cx}" cy="${Rt.cy}" r="${Rt.r}" fill="none" stroke="#000" stroke-width="${gap}"/></mask>
    <mask id="${id}b" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="#fff"/><path d="${R.over}" fill="none" stroke="#000" stroke-width="${gap}"/></mask>
  </defs>
  <g${transform ? ` transform="${transform}"` : ''} fill="none" stroke-width="${sw}">
    <circle cx="${L.cx}" cy="${L.cy}" r="${L.r}" stroke="${loop}" mask="url(#${id}a)"/>
    <circle cx="${Rt.cx}" cy="${Rt.cy}" r="${Rt.r}" stroke="${value}" mask="url(#${id}b)"/>
    <path d="${R.over}" stroke="${loop}"/>
  </g>`;
}

// ---- yazı: "sav" + halkalar + "p" — tasarımdaki gibi 200 px, harf aralığı -0.045em, halkalar 0.852em × 0.545em,
// solda 0.02em, sağda 0.035em boşluk, alt kenarı taban çizgisinde.
const S = 200;
const BASE = 200;
const ls = -0.045 * S;
let x = 20;
const glyphs = font.stringToGlyphs('sav');
let savPath = '';
glyphs.forEach((g, i) => {
  savPath += g.getPath(x, BASE, S).toPathData(2);
  x += (g.advanceWidth * S) / font.unitsPerEm + ls;
  if (glyphs[i + 1]) x += (font.getKerningValue(g, glyphs[i + 1]) * S) / font.unitsPerEm;
});
const ringW = 0.852 * S, ringH = 0.545 * S;
const k = Math.min(ringW / R.viewBox[2], ringH / R.viewBox[3]);
const ringX = x + 0.02 * S + (ringW - R.viewBox[2] * k) / 2;
const ringY = BASE - ringH + (ringH - R.viewBox[3] * k) / 2;
const ringsTransform = `translate(${ringX.toFixed(2)} ${ringY.toFixed(2)}) scale(${k.toFixed(4)}) translate(${-R.viewBox[0]} ${-R.viewBox[1]})`;
const pPath = font.getPath('p', x + 0.02 * S + ringW + 0.035 * S, BASE, S).toPathData(2);

const wordBody = (id, { text, loop, value }) =>
  `<path d="${savPath}" fill="${text}"/>${ringsSvg({ id, loop, value, transform: ringsTransform })}<path d="${pPath}" fill="${text}"/>`;

// ---- sıkı sınırlar: tuvali saydam çizip kırp
async function bbox(body, w = 900, h = 320) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 4}" height="${h * 4}">${body}</svg>`;
  const { info } = await sharp(Buffer.from(svg)).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
  const bx = -info.trimOffsetLeft / 4, by = -info.trimOffsetTop / 4;
  return [Math.floor(bx) - 2, Math.floor(by) - 2, Math.ceil(info.width / 4) + 4, Math.ceil(info.height / 4) + 4];
}
const fullBox = await bbox(wordBody('b', { text: '#000', loop: '#000', value: '#000' }));
const svgDoc = (box, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}">${body}\n</svg>\n`;

const out = (rel, data) => {
  const f = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, data);
  console.log('yazıldı', rel);
};

const tones = {
  onLight: { text: C.ink, loop: C.teal, value: C.ember },
  onDark: { text: C.sand, loop: C.mist, value: C.ember },
};

// ---- SVG varyantları (tasarım klasörü)
out('web/design/logo/savoop-logo-on-dark.svg', svgDoc(fullBox, wordBody('sv', tones.onDark)));
out('web/design/logo/savoop-logo-on-light.svg', svgDoc(fullBox, wordBody('sv', tones.onLight)));
out('web/design/logo/savoop-mark.svg', svgDoc(R.viewBox, ringsSvg({ id: 'sv', loop: C.teal, value: C.ember })));
fs.rmSync(path.join(ROOT, 'web/design/logo/savoop-logo-source.svg'), { force: true });

// ---- ortak TS modülü (web ve mobil bileşenleri buradan çizer)
out('web/packages/core/src/logo.ts', `/**
 * Savoop logosu: "sav" + iç içe iki halka + "p". design/logo/ altındaki SVG'lerle aynıdır.
 * Metin Manrope Bold'dan vektöre çevrildi; yazı tipine bağımlı değildir.
 * Bu dosya design/logo/build.mjs ile üretilir — elle değiştirmeyin.
 */
export const logo = {
  /** Tam logo (yazı + halkalar) için viewBox */
  viewBox: ${JSON.stringify(fullBox.join(' '))},
  /** Yalnızca halkalar (işaret) için viewBox */
  markViewBox: ${JSON.stringify(R.viewBox.join(' '))},
  sav: ${JSON.stringify(savPath)},
  p: ${JSON.stringify(pPath)},
  /** Halkaları tam logoda yerine oturtan dönüşüm */
  ringsTransform: ${JSON.stringify(ringsTransform)},
  /** Halkalar: sol döngü, sağ birikim. \`over\`: sol halkanın alt kesişimde öne geçen yayı; \`gap\`: geçişlerdeki boşluk kalınlığı */
  rings: ${JSON.stringify({ left: R.left, right: R.right, over: R.over, stroke: R.stroke, gap: R.gap })},
  /** Renkler: açık zeminde / koyu zeminde (Deep Teal, Ink) */
  onLight: ${JSON.stringify(tones.onLight)},
  onDark: ${JSON.stringify(tones.onDark)},
  /** Uygulama simgesi zemini */
  iconBackground: '${C.ink}',
} as const;
`);

// ---- PNG'ler: koyu zeminde Mist + Ember halkalar (tasarımdaki "Uygulama ikonu")
const BG = C.ink;
/**
 * `scale`: halkaların genişliği / kenar. Küçük boyutta çizgi kalınlaşır (tasarım: 96 px'de 20, 56 px'de 22).
 * `mono`: tek renk (Android tematik simge).
 */
async function markPng(size, { bg = null, scale = 0.62, radius = 0, mono = null, sw = R.stroke, gap = R.gap } = {}) {
  const [vx0, vy0, vw, vh] = R.viewBox;
  const side = vw / scale;
  const vx = vx0 + vw / 2 - side / 2, vy = vy0 + vh / 2 - side / 2;
  const bgRect = bg ? `<rect x="${vx}" y="${vy}" width="${side}" height="${side}" rx="${radius * side}" fill="${bg}"/>` : '';
  const rings = ringsSvg({ id: 'm', loop: mono ?? C.mist, value: mono ?? C.ember, sw, gap });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${side} ${side}" width="${size}" height="${size}">${bgRect}${rings}</svg>`;
  let img = sharp(Buffer.from(svg)).png();
  if (bg && !radius) img = img.flatten({ background: bg });
  return img.toBuffer();
}

const m = (rel) => path.join(ROOT, rel);
fs.writeFileSync(m('mobile/assets/images/icon.png'), await markPng(1024, { bg: BG, scale: 0.62 }));
// Android uyarlanabilir simge: ön plan güvenli alanın (orta %61) içinde kalır
fs.writeFileSync(m('mobile/assets/images/android-icon-foreground.png'), await markPng(1024, { scale: 0.46 }));
fs.writeFileSync(m('mobile/assets/images/android-icon-background.png'), await sharp({ create: { width: 1024, height: 1024, channels: 3, background: BG } }).png().toBuffer());
fs.writeFileSync(m('mobile/assets/images/android-icon-monochrome.png'), await markPng(1024, { scale: 0.46, mono: '#FFFFFF' }));
fs.writeFileSync(m('mobile/assets/images/splash-icon.png'), await markPng(1024, { scale: 0.92 }));
fs.writeFileSync(m('mobile/assets/images/favicon.png'), await markPng(96, { bg: BG, scale: 0.66, radius: 0.23, sw: 20, gap: 30 }));
fs.writeFileSync(m('web/src/app/apple-icon.png'), await markPng(180, { bg: BG, scale: 0.62 }));
fs.writeFileSync(m('web/src/app/icon.png'), await markPng(512, { bg: BG, scale: 0.66, radius: 0.23 }));
console.log("PNG'ler yazıldı; viewBox", fullBox);
