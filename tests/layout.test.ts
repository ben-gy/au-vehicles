// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
// Position-asserting layout tests for the squarified treemap (Makes view).
// Area-only tests pass on visually broken layouts; positions, bounds and
// pairwise overlap are what actually catch a stacked-at-origin treemap.
import { describe, expect, it } from 'vitest';
import { squarify, type Rect } from '../src/utils/squarify';

const EPS = 1e-6;

function overlapArea(a: Rect, b: Rect): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('treemap — positional correctness', () => {
  const boxes: Array<[number, number]> = [[960, 460], [200, 900], [500, 500]];
  const rand = mulberry32(11);
  const valueSets: number[][] = [
    [3250355, 1548700, 1313690, 1095329, 913857], // real top-5 makes
    [100],
    Array.from({ length: 40 }, () => 1 + Math.floor(rand() * 500)),
  ];

  for (const [W, H] of boxes) {
    for (const values of valueSets) {
      it(`lays out ${values.length} values in ${W}×${H}`, () => {
        const rects = squarify(values, W, H);
        const total = values.reduce((a, b) => a + b, 0);
        expect(rects).toHaveLength(values.length);
        for (const r of rects) {
          expect(Number.isFinite(r.x) && Number.isFinite(r.y) && Number.isFinite(r.w) && Number.isFinite(r.h)).toBe(true);
          expect(r.w).toBeGreaterThanOrEqual(0);
          expect(r.h).toBeGreaterThanOrEqual(0);
          expect(r.x).toBeGreaterThanOrEqual(-EPS);
          expect(r.y).toBeGreaterThanOrEqual(-EPS);
          expect(r.x + r.w).toBeLessThanOrEqual(W + EPS * W);
          expect(r.y + r.h).toBeLessThanOrEqual(H + EPS * H);
        }
        for (let i = 0; i < rects.length; i++)
          for (let j = i + 1; j < rects.length; j++) expect(overlapArea(rects[i], rects[j])).toBeLessThan(0.5);
        const sumArea = rects.reduce((s, r) => s + r.w * r.h, 0);
        expect(Math.abs(sumArea - W * H)).toBeLessThan(W * H * 1e-6);
        rects.forEach((r, i) => {
          const expected = (values[i] / total) * W * H;
          expect(Math.abs(r.w * r.h - expected)).toBeLessThan(Math.max(1e-6, expected * 1e-6));
        });
      });
    }
  }

  it('handles degenerates', () => {
    expect(squarify([], 100, 100)).toEqual([]);
    const [single] = squarify([42], 100, 80);
    expect(single.w * single.h).toBeCloseTo(8000, 6);
    for (const r of squarify([0, 0, 0], 100, 100)) {
      expect(Number.isFinite(r.x) && Number.isFinite(r.y)).toBe(true);
      expect(r.w * r.h).toBe(0);
    }
  });
});
