import type { Settings } from '../data/types';

/** Couleur hexadécimale -> [r, g, b] (0..255). */
export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [47, 111, 237];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a: string, b: string): number {
  const la = luminance(hexToRgb(a));
  const lb = luminance(hexToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Texte lisible (blanc ou presque noir) à poser sur une couleur donnée. */
export function inkOn(color: string): string {
  return contrast(color, '#ffffff') >= 3 ? '#ffffff' : '#111418';
}

export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Applique le thème (clair/sombre/système) et les couleurs personnalisées à toute l'interface. */
export function applyTheme(s: Pick<Settings, 'theme' | 'accent' | 'secondary'>): void {
  const root = document.documentElement;
  const dark =
    s.theme === 'dark' || (s.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.style.setProperty('--accent', s.accent);
  root.style.setProperty('--accent-ink', inkOn(s.accent));
  root.style.setProperty('--accent-soft', withAlpha(s.accent, dark ? 0.22 : 0.12));
  root.style.setProperty('--secondary', s.secondary);
  root.style.setProperty('--secondary-soft', withAlpha(s.secondary, dark ? 0.22 : 0.12));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0f1114' : '#f4f5f7');
}
