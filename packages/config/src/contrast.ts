/** WCAG 2.1 contrast helpers used by the CI contrast check and the design tokens test. */
function channel(c: number) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
export function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Every text/background pair the UI uses. Normal text needs 4.5:1, large text and UI parts 3:1. */
export const UI_PAIRS: { name: string; fg: string; bg: string; min: number }[] = [
  { name: 'body text on white', fg: '#111827', bg: '#FFFFFF', min: 4.5 },
  { name: 'muted text on white', fg: '#4B5563', bg: '#FFFFFF', min: 4.5 },
  { name: 'white on navy (header, primary button)', fg: '#FFFFFF', bg: '#01326A', min: 4.5 },
  { name: 'navy text on white (links, headings)', fg: '#01326A', bg: '#FFFFFF', min: 4.5 },
  { name: 'white on orange-700 (accent button)', fg: '#FFFFFF', bg: '#C2410C', min: 4.5 },
  { name: 'navy on navy-50 (table header)', fg: '#01326A', bg: '#E8EEF6', min: 4.5 },
  { name: 'orange-700 on orange-50 (warning chip)', fg: '#C2410C', bg: '#FFF1E6', min: 4.5 },
  { name: 'success on white', fg: '#15803D', bg: '#FFFFFF', min: 4.5 },
  { name: 'error on white', fg: '#B91C1C', bg: '#FFFFFF', min: 4.5 },
  { name: 'warning on white', fg: '#B45309', bg: '#FFFFFF', min: 4.5 },
  { name: 'orange accent bar on white (decorative, non-text)', fg: '#FD6A03', bg: '#FFFFFF', min: 2.5 },
  // Dark mode (apps/web/src/app/globals.css)
  { name: 'dark: body text on card', fg: '#E2E8F0', bg: '#111A2E', min: 4.5 },
  { name: 'dark: body text on page', fg: '#E2E8F0', bg: '#0B1220', min: 4.5 },
  { name: 'dark: muted text on card', fg: '#A3B1C6', bg: '#111A2E', min: 4.5 },
  { name: 'dark: link/heading blue on card', fg: '#9CC3FF', bg: '#111A2E', min: 4.5 },
  { name: 'dark: link/heading blue on table header', fg: '#9CC3FF', bg: '#18233A', min: 4.5 },
  { name: 'dark: error text on error notice', fg: '#FCA5A5', bg: '#3B1219', min: 4.5 },
  { name: 'dark: success text on success notice', fg: '#86EFAC', bg: '#0F2E1C', min: 4.5 },
  { name: 'dark: warning text on warning notice', fg: '#FDE68A', bg: '#3A2A0C', min: 4.5 },
  { name: 'dark: error text on card', fg: '#FCA5A5', bg: '#111A2E', min: 4.5 },
  { name: 'dark: success text on card', fg: '#86EFAC', bg: '#111A2E', min: 4.5 },
];
