// Draws the home-screen icons with the same canvas drawing as the old app
// (maroon square, gold arch, white and gold rings, gold flame) and saves PNGs.
// Run: node tools/make-icons.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const draw = (size) => `(() => {
  const c = document.createElement('canvas'); c.width = c.height = ${size};
  const x = c.getContext('2d'); x.scale(${size} / 180, ${size} / 180);
  x.fillStyle = '#9b1b30'; x.fillRect(0, 0, 180, 180);
  x.lineWidth = 9; x.strokeStyle = '#e8a317'; x.beginPath(); x.arc(90, 100, 62, Math.PI, 0); x.lineTo(152, 160); x.moveTo(28, 100); x.lineTo(28, 160); x.stroke();
  x.lineWidth = 8; x.strokeStyle = '#fff'; x.beginPath(); x.arc(72, 106, 25, 0, 7); x.stroke();
  x.strokeStyle = '#e8a317'; x.beginPath(); x.arc(108, 106, 25, 0, 7); x.stroke();
  x.fillStyle = '#e8a317'; x.beginPath(); x.moveTo(90, 34); x.quadraticCurveTo(112, 56, 90, 72); x.quadraticCurveTo(68, 56, 90, 34); x.fill();
  return c.toDataURL('image/png');
})()`;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  const url = await page.evaluate(draw(size));
  fs.writeFileSync(new URL('../icons/' + name, import.meta.url), Buffer.from(url.split(',')[1], 'base64'));
  console.log('wrote icons/' + name);
}
await browser.close();
