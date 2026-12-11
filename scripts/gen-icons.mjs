// Génère les icônes PNG de l'application à partir d'un dessin SVG (à lancer une seule fois : node scripts/gen-icons.mjs)
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = new URL('../public/icons/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

// Fond bleu dégradé, motif « soleil levant / horizon » sobre
const svg = (size, padding) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4a82f5"/>
      <stop offset="1" stop-color="#2a55c9"/>
    </linearGradient>
  </defs>
  <rect width="100" height="100" fill="url(#g)"/>
  <g transform="translate(50 50) scale(${(100 - padding * 2) / 100}) translate(-50 -50)">
    <circle cx="50" cy="56" r="17" fill="#fff"/>
    <rect x="18" y="56" width="64" height="30" fill="url(#g)"/>
    <rect x="20" y="60" width="60" height="5.5" rx="2.75" fill="#fff"/>
    <rect x="30" y="70" width="40" height="5.5" rx="2.75" fill="#fff" opacity="0.75"/>
    <g stroke="#fff" stroke-width="5" stroke-linecap="round">
      <line x1="50" y1="22" x2="50" y2="30"/>
      <line x1="26" y1="32" x2="31.5" y2="37.5"/>
      <line x1="74" y1="32" x2="68.5" y2="37.5"/>
    </g>
  </g>
</svg>`;

const targets = [
  ['apple-touch-icon.png', 180, 8],
  ['icon-192.png', 192, 8],
  ['icon-512.png', 512, 8],
  ['icon-maskable-512.png', 512, 18],
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, pad] of targets) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${svg(size, pad)}</body></html>`);
  await page.locator('svg').screenshot({ path: out + name, omitBackground: false });
  console.log('✓', name);
}
await browser.close();
