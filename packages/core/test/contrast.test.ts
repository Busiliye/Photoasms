import { describe, expect, it } from 'vitest';
import { contrastRatio, UI_PAIRS } from '@photoasms/config';

describe('brand colour contrast (WCAG AA)', () => {
  it.each(UI_PAIRS)('$name', (p) => {
    expect(contrastRatio(p.fg, p.bg)).toBeGreaterThanOrEqual(p.min);
  });
  it('navy text on brand orange fails AA, so it is not used for text', () => {
    expect(contrastRatio('#01326A', '#FD6A03')).toBeLessThan(4.5);
  });
});
