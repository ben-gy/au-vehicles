// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
import { describe, expect, it } from 'vitest';
import { median, quantile, rankedBy, histogram, pcShare, pcEvShare, rankable, MIN_VEHICLES, buildInsights } from '../src/analysis';
import { evShare, fuelShare } from '../src/fuels';
import type { Postcode, National, Meta } from '../src/types';

function pc(over: Partial<Postcode>): Postcode {
  return { pc: '0000', loc: '', locs: [], st: 'NSW', lat: null, lng: null, petrol: 0, diesel: 0, hybrid: 0, bev: 0, other: 0, total: 0, ...over };
}

describe('stats helpers', () => {
  it('median and quantile', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBe(0);
    expect(quantile([0, 10], 0.5)).toBe(5);
  });
  it('fuel shares', () => {
    const p = pc({ petrol: 60, diesel: 20, hybrid: 10, bev: 10, total: 100 });
    expect(fuelShare(p, 'bev')).toBe(10);
    expect(evShare(p)).toBe(20);
    expect(pcShare(p, 'diesel')).toBe(20);
    expect(pcEvShare(p)).toBe(20);
    expect(fuelShare({ petrol: 0, diesel: 0, hybrid: 0, bev: 0, other: 0, total: 0 }, 'bev')).toBe(null);
  });
});

describe('ranking + binning', () => {
  const rows = [
    pc({ pc: 'A', bev: 200, petrol: 800, total: 1000 }), // 20% bev
    pc({ pc: 'B', bev: 50, petrol: 950, total: 1000 }), // 5% bev
    pc({ pc: 'C', bev: 5, petrol: 5, total: 10 }), // 50% but too few → excluded
  ];
  it('rankable drops tiny postcodes', () => {
    expect(rankable(rows).map((p) => p.pc).sort()).toEqual(['A', 'B']);
    expect(MIN_VEHICLES).toBeGreaterThan(10);
  });
  it('rankedBy sorts best-to-worst on the metric', () => {
    const r = rankedBy(rows, 'bev');
    expect(r.map((p) => p.pc)).toEqual(['A', 'B']); // C excluded, A > B
  });
  it('histogram bins by value and lands overflow in the last bin', () => {
    // 4 bins over 0–6 → width 1.5. 3% → bin 2; 50% clamps into the final bin.
    const bins = histogram([pc({ bev: 3, total: 100 }), pc({ bev: 50, total: 100 })], (p) => pcShare(p, 'bev'), 4, 6);
    expect(bins).toHaveLength(4);
    expect(bins[2].count).toBe(1); // 3% → floor(3/1.5) = 2
    expect(bins[3].count).toBe(1); // 50% clamps into final bin
  });
});

describe('insights', () => {
  const national: National = {
    passengerMix: { petrol: 80, diesel: 15, hybrid: 4, bev: 1, other: 0, total: 100 },
    allTypesMix: { petrol: 80, diesel: 40, hybrid: 4, bev: 1, other: 0, total: 125 },
    byType: [{ type: 'Light commercial vehicles', petrol: 20, diesel: 78, hybrid: 1, bev: 1, other: 0, total: 100 }],
    byYom: [],
    ageByState: [{ st: 'ACT', medianYear: 2016, avgAgeYears: 9, bevShare: 3.5, evShare: 9, dieselShare: 10, total: 100 }],
    makes: [{ make: 'TESLA', petrol: 0, diesel: 0, hybrid: 0, bev: 100, other: 0, total: 100 }],
    bevModels: [],
    topModels: [],
    trend: { years: [2021, 2025], national: [], states: {} },
  };
  const meta = {
    snapshotDate: '31 January 2025',
    newestCompleteYom: 2024,
    national: { dieselToBevRatio: 9.4, bevShare: 1.55, dieselShare: 14.6, evShare: 5.9, newEvShare: 35.5, newBevShare: 8.6, medianYear: 2015, avgAgeYears: 10 },
  } as unknown as Meta;

  const rows = Array.from({ length: 20 }, (_, i) => pc({ pc: String(1000 + i), bev: i, petrol: 100 - i, total: 100 }));

  it('produces ordered, non-empty findings with the diesel headline first', () => {
    const ins = buildInsights(rows, national, meta);
    expect(ins.length).toBeGreaterThanOrEqual(4);
    expect(ins[0].severity).toBe('alert');
    expect(ins[0].title).toMatch(/more diesel than electric/i);
    // every insight has a title and body
    for (const i of ins) {
      expect(i.title.length).toBeGreaterThan(0);
      expect(i.body.length).toBeGreaterThan(0);
    }
  });
});
