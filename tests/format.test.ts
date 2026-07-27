// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
import { describe, expect, it } from 'vitest';
import { formatNumber, formatPercent, formatCompact, escapeHtml, titleCase } from '../src/utils/format';
import { zoomViewBox, clampViewBox } from '../src/utils/svgZoom';

describe('formatters', () => {
  it('formatNumber groups thousands and handles null', () => {
    expect(formatNumber(1234567)).toBe('1,234,567');
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(12.34, 1)).toBe('12.3');
  });
  it('formatPercent', () => {
    expect(formatPercent(1.5511, 2)).toBe('1.55%');
    expect(formatPercent(null)).toBe('—');
  });
  it('formatCompact', () => {
    expect(formatCompact(22305347)).toBe('22.3M');
    expect(formatCompact(3250)).toBe('3.3k');
    expect(formatCompact(250)).toBe('250');
  });
  it('escapeHtml neutralises markup', () => {
    expect(escapeHtml('<b>"x"</b>')).toBe('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
  });
  it('titleCase keeps short brand tokens upper', () => {
    expect(titleCase('TESLA MODEL 3')).toBe('Tesla Model 3');
    expect(titleCase('BYD ATTO 3')).toBe('BYD Atto 3');
    expect(titleCase('MG MG4')).toBe('MG MG4');
  });
});

describe('svgZoom pure math', () => {
  const base = { x: 0, y: 0, w: 100, h: 100 };
  it('clamps a panned viewBox inside base', () => {
    expect(clampViewBox({ x: -50, y: 200, w: 50, h: 50 }, base)).toEqual({ x: 0, y: 50, w: 50, h: 50 });
  });
  it('zoom in reduces the viewBox and stays within bounds', () => {
    const vb = zoomViewBox(base, base, 2, 50, 50, 1, 8);
    expect(vb.w).toBeCloseTo(50, 6);
    expect(vb.x).toBeGreaterThanOrEqual(0);
    expect(vb.x + vb.w).toBeLessThanOrEqual(100 + 1e-6);
  });
  it('never zooms out past base (minScale 1)', () => {
    const vb = zoomViewBox(base, base, 0.5, 50, 50, 1, 8);
    expect(vb.w).toBeLessThanOrEqual(100 + 1e-6);
  });
});
