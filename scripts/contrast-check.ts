import { contrastRatio, UI_PAIRS } from '@photoasms/config';
let bad = 0;
for (const p of UI_PAIRS) {
  const r = contrastRatio(p.fg, p.bg);
  const ok = r >= p.min;
  if (!ok) bad++;
  console.info(`${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2)}:1 (min ${p.min})  ${p.name}`);
}
// Known failing pair kept out of the UI on purpose: navy on brand orange (4.35:1).
console.info(`info  ${contrastRatio('#01326A', '#FD6A03').toFixed(2)}:1  navy on brand orange: NOT used for text`);
process.exit(bad ? 1 : 0);
