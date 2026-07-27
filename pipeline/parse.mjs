// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
/**
 * parse.mjs — dependency-free parsing + canonicalisation for the BITRE Road
 * Vehicles Australia CSVs. Imported by BOTH aggregate.mjs and the test suite, so
 * it must never require anything outside the Node standard library (in fact it
 * requires nothing at all).
 *
 * Data traps this module encodes:
 *   1. A `'Total'` pseudo-value sits in the state column alongside the eight real
 *      states/territories. In the detailed extracts it is zeroed, but treating it
 *      as a state would still be wrong — excluded by isRealState().
 *   2. year_of_manufacture carries the string sentinels `'-'` and `'Not stated'`
 *      in a column that is otherwise a 4-digit year — parseYom() returns null.
 *   3. Six motive-power labels are canonicalised to five fuel classes; Dual fuel,
 *      Other and `'-'` collapse to "other".
 *   4. Counts are plain integers here, but small non-zero cells are randomly
 *      PERTURBED and cells < 3 are suppressed, so independently-aggregated totals
 *      never reconcile exactly — callers must compare with tolerance.
 */

/** RFC-4180 CSV parser (values are quoted, some contain commas). */
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"') inQuotes = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c !== '\r') field += c;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Parse into an array of objects keyed by the header row. */
export function parseObjects(text) {
  const all = parseCSV(text.trim());
  if (all.length === 0) return [];
  const header = all[0].map((h) => h.trim());
  const out = [];
  for (let i = 1; i < all.length; i++) {
    const r = all[i];
    if (r.length !== header.length) continue;
    const o = {};
    for (let j = 0; j < header.length; j++) o[header[j]] = r[j];
    out.push(o);
  }
  return out;
}

/** Integer coercion that strips separators; blanks/dashes → 0. */
export function num(v) {
  if (v == null) return 0;
  const s = String(v).replace(/[,\s"]/g, '');
  if (s === '' || s === '-') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

// ── Fuel canonicalisation ───────────────────────────────────────────────────
export const FUELS = ['petrol', 'diesel', 'hybrid', 'bev', 'other'];

export const FUEL_LABELS = {
  petrol: 'Petrol',
  diesel: 'Diesel',
  hybrid: 'Hybrid',
  bev: 'Electric',
  other: 'Other',
};

/** BITRE motive-power label → one of FUELS. */
export function canonFuel(motivePower) {
  const s = String(motivePower || '').trim().toLowerCase();
  if (s === 'petrol') return 'petrol';
  if (s === 'diesel') return 'diesel';
  if (s === 'hybrid electric') return 'hybrid';
  if (s === 'battery/fuel-cell electric') return 'bev';
  return 'other'; // Dual fuel, Other, '-'
}

export const STATES = ['NSW', 'Vic', 'Qld', 'SA', 'WA', 'Tas', 'NT', 'ACT'];
/** Normalise the BITRE state abbreviation to the UPPER form used site-wide. */
export const STATE_CANON = { NSW: 'NSW', Vic: 'VIC', Qld: 'QLD', SA: 'SA', WA: 'WA', Tas: 'TAS', NT: 'NT', ACT: 'ACT' };

/** True for the eight real states/territories; false for 'Total' and '-'. */
export function isRealState(stateAbb) {
  return Object.prototype.hasOwnProperty.call(STATE_CANON, String(stateAbb).trim());
}

export function canonState(stateAbb) {
  return STATE_CANON[String(stateAbb).trim()] ?? null;
}

/** year_of_manufacture → integer year, or null for the '-' / 'Not stated' sentinels. */
export function parseYom(v) {
  const s = String(v || '').trim();
  if (!/^\d{4}$/.test(s)) return null;
  const y = Number(s);
  if (y < 1900 || y > 2100) return null;
  return y;
}

const PASSENGER = 'Passenger vehicles';

/** Empty fuel tally. */
export function emptyMix() {
  return { petrol: 0, diesel: 0, hybrid: 0, bev: 0, other: 0, total: 0 };
}

function addTo(mix, fuel, n) {
  mix[fuel] += n;
  mix.total += n;
}

// ── Aggregations (pure — operate on parseObjects() output) ───────────────────

/**
 * Fuel mix per registered postcode for a given vehicle type.
 * Source: rva-YYYY-mvs-vehtype-streg-poareg-mtvpwr-rpc.csv
 * Rows with a non-real postcode ('UNKN', '-') are skipped.
 */
export function fuelMixByPostcode(rows, vehType = PASSENGER) {
  const out = new Map();
  for (const r of rows) {
    if (r.vehicle_type !== vehType) continue;
    const pc = String(r.registered_postcode || '').trim();
    if (!/^\d{3,4}$/.test(pc)) continue;
    const n = num(r.no_vehicles);
    if (n === 0) continue;
    let mix = out.get(pc);
    if (!mix) {
      mix = emptyMix();
      out.set(pc, mix);
    }
    addTo(mix, canonFuel(r.motive_power), n);
  }
  return out;
}

/**
 * Fuel mix per state for a given vehicle type (or all types when vehType null).
 * Source: rva-YYYY-mvs-vehtype-streg-mtvpwr-rpc.csv
 */
export function fuelMixByState(rows, vehType = PASSENGER) {
  const out = new Map();
  for (const r of rows) {
    if (!isRealState(r.state_abb)) continue;
    if (vehType != null && r.vehicle_type !== vehType) continue;
    const st = canonState(r.state_abb);
    let mix = out.get(st);
    if (!mix) {
      mix = emptyMix();
      out.set(st, mix);
    }
    addTo(mix, canonFuel(r.motive_power), num(r.no_vehicles));
  }
  return out;
}

/** National fuel mix for a vehicle type, summed over the state rows. */
export function nationalMix(rows, vehType = PASSENGER) {
  const total = emptyMix();
  for (const mix of fuelMixByState(rows, vehType).values()) {
    for (const f of FUELS) total[f] += mix[f];
    total.total += mix.total;
  }
  return total;
}

/**
 * Fuel counts by year of manufacture (passenger, national).
 * Source: rva-YYYY-mvs-vehtype-streg-mtvpwr-yom-rpc.csv
 * Returns Map<year, mix>. Sentinel model years are dropped.
 */
export function fuelByYom(rows, vehType = PASSENGER) {
  const out = new Map();
  for (const r of rows) {
    if (r.vehicle_type !== vehType) continue;
    if (!isRealState(r.state_abb)) continue;
    const y = parseYom(r.year_of_manufacture);
    if (y == null) continue;
    const n = num(r.no_vehicles);
    if (n === 0) continue;
    let mix = out.get(y);
    if (!mix) {
      mix = emptyMix();
      out.set(y, mix);
    }
    addTo(mix, canonFuel(r.motive_power), n);
  }
  return out;
}

/**
 * Fuel mix per vehicle type (national), summed over states.
 * Source: rva-YYYY-mvs-vehtype-streg-mtvpwr-rpc.csv
 */
export function fuelByType(rows) {
  const out = new Map();
  for (const r of rows) {
    if (!isRealState(r.state_abb)) continue;
    const t = String(r.vehicle_type || '').trim();
    if (!t || t === '-') continue;
    let mix = out.get(t);
    if (!mix) {
      mix = emptyMix();
      out.set(t, mix);
    }
    addTo(mix, canonFuel(r.motive_power), num(r.no_vehicles));
  }
  return out;
}

/**
 * Top makes (and per-make fuel split) for a vehicle type.
 * Source: rva-YYYY-mvs-vehtype-mtvpwr-mk-mdl-rpc.csv
 */
export function makeTotals(rows, vehType = PASSENGER) {
  const out = new Map();
  for (const r of rows) {
    if (r.vehicle_type !== vehType) continue;
    const mk = String(r.make || '').trim();
    if (!mk || mk === '-' || mk === 'UNKNOWN') continue;
    const n = num(r.no_vehicles);
    if (n === 0) continue;
    let mix = out.get(mk);
    if (!mix) {
      mix = emptyMix();
      out.set(mk, mix);
    }
    addTo(mix, canonFuel(r.motive_power), n);
  }
  return out;
}

/** Top make+model rows for a specific fuel (e.g. BEV models). */
export function modelTotals(rows, { vehType = PASSENGER, fuel = null } = {}) {
  const out = new Map();
  for (const r of rows) {
    if (r.vehicle_type !== vehType) continue;
    if (fuel != null && canonFuel(r.motive_power) !== fuel) continue;
    const mk = String(r.make || '').trim();
    const md = String(r.model || '').trim();
    if (!mk || mk === '-' || mk === 'UNKNOWN') continue;
    if (!md || md === '-' || md === 'UNKNOWN') continue;
    const key = `${mk} ${md}`;
    const n = num(r.no_vehicles);
    if (n === 0) continue;
    out.set(key, (out.get(key) || 0) + n);
  }
  return out;
}

/** Weighted median model year from a Map<year, count>. */
export function medianYear(byYear) {
  const entries = [...byYear.entries()].filter(([y]) => Number.isFinite(y)).sort((a, b) => a[0] - b[0]);
  const total = entries.reduce((s, [, c]) => s + c, 0);
  if (total === 0) return null;
  let cum = 0;
  for (const [y, c] of entries) {
    cum += c;
    if (cum >= total / 2) return y;
  }
  return entries[entries.length - 1][0];
}

/** Share helpers. */
export function share(part, whole) {
  return whole > 0 ? (part / whole) * 100 : null;
}
