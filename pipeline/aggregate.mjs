// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
/**
 * aggregate.mjs — turn the cached BITRE CSVs into public/data/*.json.
 *
 * Outputs:
 *   public/data/meta.json       — headline stats, fuel mix, reconciliation, provenance
 *   public/data/postcodes.json  — one passenger fuel-mix record per postcode
 *   public/data/national.json   — byType, byYom, 5-year trend, makes, models, age-by-state
 *   public/data/poa.geojson     — simplified ABS postal-area boundaries
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseObjects,
  parseYom,
  canonFuel,
  canonState,
  isRealState,
  num,
  FUELS,
  STATES,
  fuelMixByPostcode,
  fuelMixByState,
  nationalMix,
  fuelByYom,
  fuelByType,
  makeTotals,
  modelTotals,
  medianYear,
} from './parse.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'pipeline', '.cache');
const OUT = path.join(ROOT, 'public', 'data');

const LATEST = 2025;
const YEARS = [2021, 2022, 2023, 2024, 2025];
const SNAPSHOT_DATE = '31 January 2025';
const NEWEST_COMPLETE_YOM = 2024; // 2025-snapshot only has ~1 month of MY2025 cars

const log = (m) => process.stdout.write(`[aggregate] ${m}\n`);
const read = (f) => fs.readFileSync(path.join(CACHE, f), 'utf8');

const STATE_UPPER = ['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'NT', 'ACT'];

function stateFromPostcode(pc) {
  const n = Number(pc);
  if (n >= 200 && n <= 299) return 'ACT';
  if (n >= 2600 && n <= 2618) return 'ACT';
  if (n >= 2900 && n <= 2920) return 'ACT';
  if (n >= 1000 && n <= 2599) return 'NSW';
  if (n >= 2619 && n <= 2899) return 'NSW';
  if (n >= 2921 && n <= 2999) return 'NSW';
  if (n >= 800 && n <= 999) return 'NT';
  if (n >= 3000 && n <= 3999) return 'VIC';
  if (n >= 8000 && n <= 8999) return 'VIC';
  if (n >= 4000 && n <= 4999) return 'QLD';
  if (n >= 9000 && n <= 9999) return 'QLD';
  if (n >= 5000 && n <= 5999) return 'SA';
  if (n >= 6000 && n <= 6999) return 'WA';
  if (n >= 7000 && n <= 7999) return 'TAS';
  return null;
}

function loadPostcodeRef() {
  const rows = parseObjects(read('postcodes_ref.csv'));
  const ref = new Map();
  for (const r of rows) {
    const pc = String(r.postcode || '').trim();
    if (!/^\d{3,4}$/.test(pc)) continue;
    const loc = String(r.locality || '').trim();
    const lat = Number(r.lat);
    const lng = Number(r.long);
    const state = String(r.state || '').trim().toUpperCase();
    let rec = ref.get(pc);
    if (!rec) {
      rec = { locs: new Set(), st: state || null, lat: null, lng: null };
      ref.set(pc, rec);
    }
    if (loc && !/(\bLVR\b|delivery|PO Boxes)/i.test(loc)) rec.locs.add(loc);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && rec.lat == null) {
      rec.lat = lat;
      rec.lng = lng;
    }
    if (!rec.st && state) rec.st = state;
  }
  return ref;
}

function mixToRecord(mix, extra = {}) {
  return { petrol: mix.petrol, diesel: mix.diesel, hybrid: mix.hybrid, bev: mix.bev, other: mix.other, total: mix.total, ...extra };
}

function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const ref = loadPostcodeRef();
  const stateFuel = parseObjects(read(`stateFuel-${LATEST}.csv`));
  const postcodeFuel = parseObjects(read(`postcodeFuel-${LATEST}.csv`));
  const stateFuelYom = parseObjects(read(`stateFuelYom-${LATEST}.csv`));
  const makeModel = parseObjects(read(`makeModel-${LATEST}.csv`));

  // ── National mixes ──
  const passengerMix = nationalMix(stateFuel, 'Passenger vehicles');
  const allTypesMix = nationalMix(stateFuel, null);
  log(`passenger ${passengerMix.total.toLocaleString()} · all types ${allTypesMix.total.toLocaleString()}`);

  // ── Per-postcode passenger fuel mix ──
  const pcMix = fuelMixByPostcode(postcodeFuel, 'Passenger vehicles');
  const postcodeTotal = [...pcMix.values()].reduce((s, m) => s + m.total, 0);

  // ── HARD reconciliation gate (tolerant of perturbation) ──
  // stateFuel and postcodeFuel are independent aggregations of the same registry
  // snapshot. Both are perturbed, so they cannot match exactly — but a correct
  // parse keeps them within ~1.5%. A larger drift means the parser is wrong.
  const driftPct = Math.abs(passengerMix.total - postcodeTotal) / passengerMix.total * 100;
  log(`reconcile state=${passengerMix.total.toLocaleString()} postcode=${postcodeTotal.toLocaleString()} drift=${driftPct.toFixed(3)}%`);
  if (!(passengerMix.total > 10_000_000 && passengerMix.total < 25_000_000)) {
    throw new Error(`Passenger total ${passengerMix.total} out of expected range — parse likely wrong.`);
  }
  if (driftPct > 1.5) {
    throw new Error(`State/postcode passenger totals drift ${driftPct.toFixed(2)}% (> 1.5%) — parse likely wrong.`);
  }

  // ── Postcode records ──
  const postcodes = [];
  let mappable = 0;
  for (const [pc, mix] of pcMix) {
    if (mix.total < 1) continue;
    const r = ref.get(pc);
    const locs = r ? [...r.locs].slice(0, 8) : [];
    const st = (r && r.st && STATE_UPPER.includes(r.st) ? r.st : null) || stateFromPostcode(pc);
    if (r && r.lat != null) mappable++;
    postcodes.push({
      pc,
      loc: locs[0] || '',
      locs,
      st: st || '',
      lat: r?.lat ?? null,
      lng: r?.lng ?? null,
      petrol: mix.petrol,
      diesel: mix.diesel,
      hybrid: mix.hybrid,
      bev: mix.bev,
      other: mix.other,
      total: mix.total,
    });
  }
  postcodes.sort((a, b) => b.total - a.total);
  log(`postcodes ${postcodes.length} (${mappable} with coordinates)`);

  // ── By vehicle type (national) ──
  const byTypeMap = fuelByType(stateFuel);
  const byType = [...byTypeMap.entries()]
    .filter(([t]) => t !== 'Total')
    .map(([type, mix]) => mixToRecord(mix, { type }))
    .sort((a, b) => b.total - a.total);

  // ── By year of manufacture (national passenger) ──
  const byYomMap = fuelByYom(stateFuelYom, 'Passenger vehicles');
  const byYom = [...byYomMap.entries()]
    .filter(([y]) => y >= 1970)
    .sort((a, b) => a[0] - b[0])
    .map(([year, mix]) => mixToRecord(mix, { year }));

  const nationalMedianYear = medianYear(new Map([...byYomMap.entries()].map(([y, m]) => [y, m.total])));
  const newestMix = byYomMap.get(NEWEST_COMPLETE_YOM) || null;

  // ── Median model year + fuel mix per state (passenger, from YOM file) ──
  const perStateYom = new Map(); // st -> Map<year,count>
  const perStateMix = new Map(); // st -> mix
  for (const r of stateFuelYom) {
    if (r.vehicle_type !== 'Passenger vehicles') continue;
    if (!isRealState(r.state_abb)) continue;
    const st = canonState(r.state_abb);
    const y = parseYom(r.year_of_manufacture);
    const n = num(r.no_vehicles);
    if (n === 0) continue;
    if (!perStateMix.has(st)) perStateMix.set(st, { petrol: 0, diesel: 0, hybrid: 0, bev: 0, other: 0, total: 0 });
    const mix = perStateMix.get(st);
    const f = canonFuel(r.motive_power);
    mix[f] += n;
    mix.total += n;
    if (y != null) {
      if (!perStateYom.has(st)) perStateYom.set(st, new Map());
      const m = perStateYom.get(st);
      m.set(y, (m.get(y) || 0) + n);
    }
  }
  const ageByState = STATE_UPPER.map((st) => {
    const m = perStateYom.get(st);
    const mix = perStateMix.get(st) || { total: 0, bev: 0, hybrid: 0, diesel: 0 };
    const my = m ? medianYear(m) : null;
    return {
      st,
      medianYear: my,
      avgAgeYears: my != null ? LATEST - my : null,
      bevShare: mix.total > 0 ? (mix.bev / mix.total) * 100 : null,
      evShare: mix.total > 0 ? ((mix.bev + mix.hybrid) / mix.total) * 100 : null,
      dieselShare: mix.total > 0 ? (mix.diesel / mix.total) * 100 : null,
      total: mix.total,
    };
  }).sort((a, b) => (b.medianYear ?? 0) - (a.medianYear ?? 0));

  // ── Makes + models ──
  const makesMap = makeTotals(makeModel, 'Passenger vehicles');
  const makes = [...makesMap.entries()]
    .map(([make, mix]) => mixToRecord(mix, { make }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 40);
  const bevModels = [...modelTotals(makeModel, { fuel: 'bev' }).entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 25);
  const topModels = [...modelTotals(makeModel, {}).entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 25);

  // ── 5-year trend: passenger fuel mix national + per state ──
  const trend = { years: YEARS, national: [], states: {} };
  for (const st of STATE_UPPER) trend.states[st] = [];
  for (const year of YEARS) {
    const rows = parseObjects(read(`stateFuel-${year}.csv`));
    trend.national.push(mixToRecord(nationalMix(rows, 'Passenger vehicles')));
    const byState = fuelMixByState(rows, 'Passenger vehicles');
    for (const st of STATE_UPPER) {
      const mix = byState.get(st) || { petrol: 0, diesel: 0, hybrid: 0, bev: 0, other: 0, total: 0 };
      trend.states[st].push(mixToRecord(mix));
    }
  }

  // ── Meta ──
  const share = (part, whole) => (whole > 0 ? (part / whole) * 100 : 0);
  const meta = {
    generated: '2025-01-31',
    snapshotDate: SNAPSHOT_DATE,
    latestYear: LATEST,
    trendYears: YEARS,
    newestCompleteYom: NEWEST_COMPLETE_YOM,
    national: {
      totalAll: allTypesMix.total,
      passengerTotal: passengerMix.total,
      petrol: passengerMix.petrol,
      diesel: passengerMix.diesel,
      hybrid: passengerMix.hybrid,
      bev: passengerMix.bev,
      other: passengerMix.other,
      petrolShare: share(passengerMix.petrol, passengerMix.total),
      dieselShare: share(passengerMix.diesel, passengerMix.total),
      hybridShare: share(passengerMix.hybrid, passengerMix.total),
      bevShare: share(passengerMix.bev, passengerMix.total),
      evShare: share(passengerMix.bev + passengerMix.hybrid, passengerMix.total),
      dieselToBevRatio: passengerMix.bev > 0 ? passengerMix.diesel / passengerMix.bev : null,
      medianYear: nationalMedianYear,
      avgAgeYears: nationalMedianYear != null ? LATEST - nationalMedianYear : null,
      newBevShare: newestMix ? share(newestMix.bev, newestMix.total) : null,
      newEvShare: newestMix ? share(newestMix.bev + newestMix.hybrid, newestMix.total) : null,
      postcodes: postcodes.length,
      mappable,
    },
    reconciliation: {
      stateTotal: passengerMix.total,
      postcodeTotal,
      driftPct: Number(driftPct.toFixed(3)),
    },
    sources: {
      bitre: 'https://www.bitre.gov.au/statistics/road',
      dataset: 'https://data.gov.au/data/dataset/road-vehicles-australia-january-2025',
      abs: 'https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3',
    },
  };

  // ── Write ──
  fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta));
  fs.writeFileSync(path.join(OUT, 'postcodes.json'), JSON.stringify(postcodes));
  fs.writeFileSync(
    path.join(OUT, 'national.json'),
    JSON.stringify({ passengerMix, allTypesMix, byType, byYom, ageByState, makes, bevModels, topModels, trend }),
  );
  // Boundaries: rename the ABS POA_CODE21 field to `pc` (a 4-digit string) so it
  // joins to the vehicle data. Without this, every polygon reads as "no data".
  const geo = JSON.parse(read('poa.geojson'));
  geo.features = geo.features.filter((f) => f.geometry && /^\d{3,4}$/.test(String(f.properties?.POA_CODE21 ?? '')));
  for (const f of geo.features) f.properties = { pc: String(f.properties.POA_CODE21) };
  fs.writeFileSync(path.join(OUT, 'poa.geojson'), JSON.stringify(geo));

  log(`wrote meta.json, postcodes.json, national.json, poa.geojson (${geo.features.length} polygons)`);
  log(
    `HEADLINE: passenger ${passengerMix.total.toLocaleString()} · BEV ${meta.national.bevShare.toFixed(2)}% · diesel ${meta.national.dieselShare.toFixed(2)}% · diesel:BEV ${meta.national.dieselToBevRatio?.toFixed(1)}× · new-car BEV ${meta.national.newBevShare?.toFixed(1)}%`,
  );
}

main();
