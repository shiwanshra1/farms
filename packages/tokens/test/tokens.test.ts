import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  color,
  brand,
  gradients,
  textPairs,
  consoleChart,
  consoleFontFamily,
  consoleFontSize,
  cssShadow,
  fontSize,
  motion,
  palette,
  radius,
  tapTarget,
} from '../src';
import preset from '../src/tailwind-preset';

const cssPath = existsSync('src/console.css')
  ? 'src/console.css'
  : 'packages/tokens/src/console.css';
const consoleCss = readFileSync(cssPath, 'utf8');

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const rgb = [0, 2, 4].map((offset) => {
    const channel = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  const [r = 0, g = 0, b = 0] = rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('brand tokens (PRD §12)', () => {
  it('maps the brand palette to semantic roles (15 Dec 2026)', () => {
    expect(color.background).toBe(brand.cloud);
    expect(color.surface).toBe(brand.white);
    expect(color.primary).toBe(brand.royal);
    expect(color.primaryPressed).toBe(brand.navy);
    expect(color.header).toBe(brand.navy);
    expect(color.accent).toBe(brand.action);
    expect(color.growth).toBe(brand.green);
    expect(color.success).toBe(brand.greenText);
    expect(color.danger).toBe(brand.redText);
    expect(color.warning).toBe(brand.amberText);
    expect(color.warningFill).toBe(brand.amber);
    expect(color.border).toBe(brand.borderBlue);
    expect(gradients.hero.colors).toEqual([brand.navy, brand.royal, brand.action]);
  });

  it.each(textPairs)('%s on %s meets WCAG AA (>= 4.5:1)', (fg, bg) => {
    expect(contrastRatio(color[fg], color[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps mobile body typography at 17-18 px and tap target >= 56 px', () => {
    expect(fontSize.body.size).toBe(17);
    expect(fontSize.bodyLarge.size).toBe(18);
    expect(tapTarget).toBeGreaterThanOrEqual(56);
    expect(consoleFontFamily.sans).toContain('Noto Sans');
  });

  it('exposes semantic colours and tap sizing on the Tailwind 3 mobile preset', () => {
    const colors = preset.theme.extend.colors;
    expect(colors.primary.DEFAULT).toBe(color.primary);
    expect(colors.todo.DEFAULT).toBe(color.todo);
    expect(colors.weather.fg).toBe(color.onWeather);
    expect(colors.danger.fg).toBe(color.onDanger);
    expect(colors.success.DEFAULT).toBe(color.success);
    expect(preset.theme.extend.spacing.tap).toBe('56px');
    expect(preset.theme.extend.borderRadius.card).toBe('20px');
  });
});

describe('console Tailwind 4 theme (src/console.css)', () => {
  const cssLower = consoleCss.toLowerCase();

  it('includes every palette shade in @theme', () => {
    const scales = ['leaf', 'cream', 'soil', 'turmeric', 'sky', 'danger'] as const;
    for (const family of scales) {
      const shades = palette[family];
      for (const [step, hex] of Object.entries(shades)) {
        expect(cssLower).toContain(`--color-${family}-${step}: ${hex.toLowerCase()};`);
      }
    }
  });

  it('maps :root shadcn variables and chart series to brand colours', () => {
    expect(cssLower).toContain(`--background: ${color.background.toLowerCase()};`);
    expect(cssLower).toContain(`--foreground: ${color.ink.toLowerCase()};`);
    expect(cssLower).toContain(`--primary: ${color.primary.toLowerCase()};`);
    expect(cssLower).toContain(`--primary-foreground: ${color.onPrimary.toLowerCase()};`);
    expect(cssLower).toContain(`--muted-foreground: ${color.inkMuted.toLowerCase()};`);
    expect(cssLower).toContain(`--destructive: ${color.danger.toLowerCase()};`);
    expect(cssLower).toContain(`--border: ${color.border.toLowerCase()};`);
    expect(cssLower).toContain(`--input: ${color.borderStrong.toLowerCase()};`);
    consoleChart.forEach((hex, idx) => {
      expect(cssLower).toContain(`--chart-${idx + 1}: ${hex.toLowerCase()};`);
    });
  });

  it('matches console typography, radius, shadows and motion tokens', () => {
    for (const [key, spec] of Object.entries(consoleFontSize)) {
      expect(cssLower).toContain(`--text-${key}: ${spec.size}px;`);
      expect(cssLower).toContain(`--text-${key}--line-height: ${spec.lineHeight}px;`);
    }
    for (const [key, val] of Object.entries(radius)) {
      if (key === 'none') continue;
      expect(cssLower).toContain(`--radius-${key}: ${val}px;`);
    }
    expect(cssLower).toContain(`--spacing-tap: ${tapTarget}px;`);
    expect(cssLower).toContain(`--shadow-card: ${cssShadow.card.toLowerCase()};`);
    expect(cssLower).toContain(`--ease-anvaddya: ${motion.easing};`);
  });

  it('bridges shadcn utility tokens via @theme inline', () => {
    expect(consoleCss).toContain('@theme inline');
    expect(consoleCss).toContain('--color-background: var(--background);');
    expect(consoleCss).toContain('--color-primary: var(--primary);');
    expect(consoleCss).toContain('--color-sidebar: var(--sidebar);');
  });
});
