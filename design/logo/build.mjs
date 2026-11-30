// Savoop logosu: metni Montserrat Bold'dan vektöre çevirir, sıkı viewBox hesaplar,
// Çalıştırma: cd design/logo && npm i --no-save opentype.js@1.3.4 sharp@0.34.3 @expo-google-fonts/montserrat@0.4.1 && node build.mjs ../../..  (Savoop klasörü: içinde web/ ve mobile/ olmalı), sonra web/scripts/sync-core.sh
// SVG varyantlarını, ortak TS modülünü ve uygulama simgelerini üretir.
import fs from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';
import sharp from 'sharp';

const ROOT = process.argv[2]; // Savoop repo kökü
const here = path.dirname(new URL(import.meta.url).pathname);
const font = opentype.loadSync(path.join(here, 'node_modules/@expo-google-fonts/montserrat/700Bold/Montserrat_700Bold.ttf'));

// ---- kaynak SVG'deki geometri (1120x280 tuval koordinatları)
const iconGrad = [['0%', '#0575C6'], ['50%', '#149EA8'], ['100%', '#228B6D']];
const loopGrad = [['0%', '#0477CA'], ['50%', '#1491A6'], ['100%', '#25A183']];
const mark = {
  // translate(55,35) içinde
  s: 'M48 160C24 166 16 196 36 212C56 228 86 214 86 190C86 170 66 154 46 134C24 112 18 92 24 72C30 54 48 46 72 46L196 46C218 46 232 60 232 82L232 108',
  tail: 'M232 162L232 192C232 212 218 224 196 224L104 224',
  chip: { x: 174, y: 110, w: 72, h: 50, r: 25 },
  dot: { cx: 201, cy: 135, r: 8, fill: '#189B99' },
};
const loop = 'M392 152C372 122 348 108 322 108C292 108 272 128 272 152C272 176 292 196 322 196C348 196 372 182 392 152C412 122 436 108 462 108C492 108 512 128 512 152C512 176 492 196 462 196C436 196 412 182 392 152Z';

// metin: translate(365,0) içinde "Sav" x=0 ve "p" x=532, taban çizgisi y=198, 148px
const sav = font.getPath('Sav', 365, 198, 148, { letterSpacing: -2 / 148 }).toPathData(2);
const p = font.getPath('p', 365 + 532, 198, 148).toPathData(2);

const markSvg = (stroke, dot) => `
  <g transform="translate(55 35)" fill="none" stroke="${stroke}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round">
    <path d="${mark.s}"/>
    <path d="${mark.tail}"/>
    <rect x="${mark.chip.x}" y="${mark.chip.y}" width="${mark.chip.w}" height="${mark.chip.h}" rx="${mark.chip.r}" stroke-width="16"/>
    <circle cx="${mark.dot.cx}" cy="${mark.dot.cy}" r="${mark.dot.r}" fill="${dot}" stroke="none"/>
  </g>`;
const grad = (id, stops) =>
  `<linearGradient id="${id}" x1="0%" y1="50%" x2="100%" y2="50%">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;

const fullBody = (text) => `
  <defs>${grad('svIcon', iconGrad)}${grad('svLoop', loopGrad)}</defs>
  ${markSvg('url(#svIcon)', mark.dot.fill)}
  <path d="${sav}" fill="${text}"/>
  <path d="${loop}" transform="translate(365 0)" fill="none" stroke="url(#svLoop)" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${p}" fill="${text}"/>`;

// ---- sıkı sınırlar: tuvali saydam çizip kırp
async function bbox(body, w = 1120, h = 280) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 4}" height="${h * 4}">${body}</svg>`;
  const { info } = await sharp(Buffer.from(svg)).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
  const x = -info.trimOffsetLeft / 4, y = -info.trimOffsetTop / 4;
  return [Math.floor(x) - 2, Math.floor(y) - 2, Math.ceil(info.width / 4) + 4, Math.ceil(info.height / 4) + 4];
}
const fullBox = await bbox(fullBody('#000'));
const markBox = await bbox(markSvg('#000', '#000'));
const svgDoc = (box, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}">${body}\n</svg>\n`;

const out = (rel, data) => {
  const f = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, data);
  console.log('yazıldı', rel);
};

// ---- SVG varyantları (tasarım klasörü)
out('web/design/logo/savoop-logo-on-dark.svg', svgDoc(fullBox, fullBody('#FFFFFF')));
out('web/design/logo/savoop-logo-on-light.svg', svgDoc(fullBox, fullBody('#0A0F14')));
out('web/design/logo/savoop-mark.svg', svgDoc(markBox, `<defs>${grad('svIcon', iconGrad)}</defs>${markSvg('url(#svIcon)', mark.dot.fill)}`));

// ---- ortak TS modülü (web ve mobil bileşenleri buradan çizer)
out('web/packages/core/src/logo.ts', `/**
 * Savoop logosu: geometri ve renkler. design/logo/ altındaki SVG'lerle aynıdır.
 * Metin Montserrat Bold'dan vektöre çevrildi; yazı tipine bağımlı değildir.
 * Bu dosya üretilir — elle değiştirmeyin.
 */
export const logo = {
  /** Tam logo (işaret + yazı) için viewBox */
  viewBox: ${JSON.stringify(fullBox.join(' '))},
  /** Yalnızca işaret için viewBox */
  markViewBox: ${JSON.stringify(markBox.join(' '))},
  markTransform: 'translate(55 35)',
  wordTransform: 'translate(365 0)',
  iconGradient: ${JSON.stringify(iconGrad)} as [string, string][],
  loopGradient: ${JSON.stringify(loopGrad)} as [string, string][],
  mark: ${JSON.stringify(mark)},
  loop: ${JSON.stringify(loop)},
  sav: ${JSON.stringify(sav)},
  p: ${JSON.stringify(p)},
  /** Koyu zeminde yazı rengi / açık zeminde yazı rengi */
  textOnDark: '#FFFFFF',
  textOnLight: '#0A0F14',
  /** Uygulama simgesi zemini (logonun özgün zemini) */
  iconBackground: '#191C2D',
} as const;
`);

// ---- PNG'ler
const BG = '#191C2D';
async function markPng(size, { bg = null, scale = 0.62, color = null, radius = 0 } = {}) {
  const [x, y, w, h] = markBox;
  const side = Math.max(w, h) / scale;
  const vx = x + w / 2 - side / 2, vy = y + h / 2 - side / 2;
  const stroke = color ?? 'url(#svIcon)';
  const dot = color ?? mark.dot.fill;
  const bgRect = bg ? `<rect x="${vx}" y="${vy}" width="${side}" height="${side}" rx="${radius * side}" fill="${bg}"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${side} ${side}" width="${size}" height="${size}"><defs>${grad('svIcon', iconGrad)}</defs>${bgRect}${markSvg(stroke, dot)}</svg>`;
  let img = sharp(Buffer.from(svg)).png();
  if (bg && !radius) img = img.flatten({ background: bg });
  return img.toBuffer();
}

const m = (rel) => path.join(ROOT, rel);
fs.writeFileSync(m('mobile/assets/images/icon.png'), await markPng(1024, { bg: BG, scale: 0.6 }));
fs.writeFileSync(m('mobile/assets/images/android-icon-foreground.png'), await markPng(1024, { scale: 0.5 }));
fs.writeFileSync(m('mobile/assets/images/android-icon-background.png'), await sharp({ create: { width: 1024, height: 1024, channels: 3, background: BG } }).png().toBuffer());
fs.writeFileSync(m('mobile/assets/images/android-icon-monochrome.png'), await markPng(1024, { scale: 0.5, color: '#FFFFFF' }));
fs.writeFileSync(m('mobile/assets/images/splash-icon.png'), await markPng(1024, { scale: 0.92 }));
fs.writeFileSync(m('mobile/assets/images/favicon.png'), await markPng(96, { bg: BG, scale: 0.7, radius: 0.22 }));
fs.writeFileSync(m('web/src/app/apple-icon.png'), await markPng(180, { bg: BG, scale: 0.62 }));
fs.writeFileSync(m('web/src/app/icon.png'), await markPng(512, { bg: BG, scale: 0.7, radius: 0.22 }));
console.log('PNG\'ler yazıldı; viewBox', fullBox, 'işaret', markBox);
