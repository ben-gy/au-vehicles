// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
import { describe, expect, it } from 'vitest';
import {
  parseCSV,
  parseObjects,
  num,
  canonFuel,
  canonState,
  isRealState,
  parseYom,
  fuelMixByState,
  nationalMix,
  fuelByYom,
  fuelMixByPostcode,
  makeTotals,
  modelTotals,
  medianYear,
  share,
} from '../pipeline/parse.mjs';

describe('CSV parsing', () => {
  it('parses quoted fields containing commas', () => {
    const rows = parseCSV('"a","b,c","d"\n"1","2","3"');
    expect(rows[0]).toEqual(['a', 'b,c', 'd']);
    expect(rows[1]).toEqual(['1', '2', '3']);
  });
  it('parseObjects keys by header and drops ragged rows', () => {
    const objs = parseObjects('"x","y"\n"1","2"\n"bad"');
    expect(objs).toEqual([{ x: '1', y: '2' }]);
  });
  it('num strips separators and treats blanks/dashes as zero', () => {
    expect(num('1,234')).toBe(1234);
    expect(num('"3,756,248"')).toBe(3756248);
    expect(num('-')).toBe(0);
    expect(num('')).toBe(0);
    expect(num(null)).toBe(0);
  });
});

describe('canonicalisation traps', () => {
  it('maps every motive-power label to a fuel class', () => {
    expect(canonFuel('Petrol')).toBe('petrol');
    expect(canonFuel('Diesel')).toBe('diesel');
    expect(canonFuel('Hybrid electric')).toBe('hybrid');
    expect(canonFuel('Battery/Fuel-cell electric')).toBe('bev');
    expect(canonFuel('Dual fuel')).toBe('other');
    expect(canonFuel('Other')).toBe('other');
    expect(canonFuel('-')).toBe('other');
  });
  it('excludes the Total pseudo-state and canonicalises real ones', () => {
    expect(isRealState('Total')).toBe(false);
    expect(isRealState('-')).toBe(false);
    expect(isRealState('NSW')).toBe(true);
    expect(canonState('Vic')).toBe('VIC');
    expect(canonState('Qld')).toBe('QLD');
    expect(canonState('Total')).toBe(null);
  });
  it('parseYom rejects the -/Not stated/out-of-range sentinels', () => {
    expect(parseYom('2020')).toBe(2020);
    expect(parseYom('-')).toBe(null);
    expect(parseYom('Not stated')).toBe(null);
    expect(parseYom('45838')).toBe(null); // Excel serial, not a year
    expect(parseYom('1899')).toBe(null);
  });
});

describe('aggregations', () => {
  // Mimic the state × type × fuel file, including a bogus 'Total' row that must be ignored.
  const stateRows = [
    { state_abb: 'NSW', vehicle_type: 'Passenger vehicles', motive_power: 'Petrol', no_vehicles: '100' },
    { state_abb: 'NSW', vehicle_type: 'Passenger vehicles', motive_power: 'Battery/Fuel-cell electric', no_vehicles: '10' },
    { state_abb: 'Vic', vehicle_type: 'Passenger vehicles', motive_power: 'Diesel', no_vehicles: '40' },
    { state_abb: 'Vic', vehicle_type: 'Light commercial vehicles', motive_power: 'Diesel', no_vehicles: '90' },
    { state_abb: 'Total', vehicle_type: 'Passenger vehicles', motive_power: 'Petrol', no_vehicles: '999999' },
  ];

  it('nationalMix sums real states only, never the Total row', () => {
    const mix = nationalMix(stateRows, 'Passenger vehicles');
    expect(mix.petrol).toBe(100);
    expect(mix.bev).toBe(10);
    expect(mix.diesel).toBe(40);
    expect(mix.total).toBe(150); // 999999 Total row excluded
  });
  it('fuelMixByState keys by canonical state', () => {
    const byState = fuelMixByState(stateRows, 'Passenger vehicles');
    expect(byState.get('NSW')?.total).toBe(110);
    expect(byState.get('VIC')?.diesel).toBe(40);
    expect(byState.has('Total')).toBe(false);
  });

  it('fuelByYom drops sentinel model years', () => {
    const rows = [
      { state_abb: 'NSW', vehicle_type: 'Passenger vehicles', year_of_manufacture: '2020', motive_power: 'Petrol', no_vehicles: '5' },
      { state_abb: 'NSW', vehicle_type: 'Passenger vehicles', year_of_manufacture: '2020', motive_power: 'Battery/Fuel-cell electric', no_vehicles: '3' },
      { state_abb: 'NSW', vehicle_type: 'Passenger vehicles', year_of_manufacture: 'Not stated', motive_power: 'Petrol', no_vehicles: '77' },
      { state_abb: 'Total', vehicle_type: 'Passenger vehicles', year_of_manufacture: '2020', motive_power: 'Petrol', no_vehicles: '1000' },
    ];
    const byYom = fuelByYom(rows, 'Passenger vehicles');
    expect(byYom.has(2020)).toBe(true);
    expect(byYom.get(2020)?.total).toBe(8);
    expect(byYom.get(2020)?.bev).toBe(3);
    expect([...byYom.keys()]).toEqual([2020]); // 'Not stated' excluded
  });

  it('fuelMixByPostcode skips invalid postcodes and zero rows', () => {
    const rows = [
      { vehicle_type: 'Passenger vehicles', state_abb: 'NSW', registered_postcode: '2000', motive_power: 'Petrol', no_vehicles: '50' },
      { vehicle_type: 'Passenger vehicles', state_abb: 'NSW', registered_postcode: '2000', motive_power: 'Hybrid electric', no_vehicles: '5' },
      { vehicle_type: 'Passenger vehicles', state_abb: 'NSW', registered_postcode: 'UNKN', motive_power: 'Petrol', no_vehicles: '9' },
      { vehicle_type: 'Passenger vehicles', state_abb: 'NSW', registered_postcode: '2001', motive_power: 'Diesel', no_vehicles: '0' },
    ];
    const byPc = fuelMixByPostcode(rows, 'Passenger vehicles');
    expect(byPc.get('2000')?.total).toBe(55);
    expect(byPc.get('2000')?.hybrid).toBe(5);
    expect(byPc.has('UNKN')).toBe(false);
    expect(byPc.has('2001')).toBe(false); // only a zero row
  });

  it('makeTotals / modelTotals skip UNKNOWN and filter by fuel', () => {
    const rows = [
      { vehicle_type: 'Passenger vehicles', motive_power: 'Battery/Fuel-cell electric', make: 'TESLA', model: 'MODEL 3', no_vehicles: '100' },
      { vehicle_type: 'Passenger vehicles', motive_power: 'Petrol', make: 'TOYOTA', model: 'COROLLA', no_vehicles: '200' },
      { vehicle_type: 'Passenger vehicles', motive_power: 'Petrol', make: 'UNKNOWN', model: 'UNKNOWN', no_vehicles: '5' },
    ];
    const makes = makeTotals(rows, 'Passenger vehicles');
    expect(makes.get('TESLA')?.bev).toBe(100);
    expect(makes.has('UNKNOWN')).toBe(false);
    const bev = modelTotals(rows, { fuel: 'bev' });
    expect(bev.get('TESLA MODEL 3')).toBe(100);
    expect(bev.has('TOYOTA COROLLA')).toBe(false);
  });

  it('medianYear is the weighted middle', () => {
    const m = new Map([
      [2010, 10],
      [2015, 10],
      [2020, 80],
    ]);
    expect(medianYear(m)).toBe(2020);
    expect(medianYear(new Map())).toBe(null);
  });

  it('share guards divide-by-zero', () => {
    expect(share(5, 20)).toBe(25);
    expect(share(5, 0)).toBe(null);
  });
});
