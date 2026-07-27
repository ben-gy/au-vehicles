// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
import type { Mix } from './fuels';

/** One postcode's passenger-vehicle fuel mix. */
export interface Postcode {
  pc: string;
  loc: string;
  locs: string[];
  st: string;
  lat: number | null;
  lng: number | null;
  petrol: number;
  diesel: number;
  hybrid: number;
  bev: number;
  other: number;
  total: number;
}

export interface Meta {
  generated: string;
  snapshotDate: string;
  latestYear: number;
  trendYears: number[];
  newestCompleteYom: number;
  national: {
    totalAll: number;
    passengerTotal: number;
    petrol: number;
    diesel: number;
    hybrid: number;
    bev: number;
    other: number;
    petrolShare: number;
    dieselShare: number;
    hybridShare: number;
    bevShare: number;
    evShare: number;
    dieselToBevRatio: number | null;
    medianYear: number | null;
    avgAgeYears: number | null;
    newBevShare: number | null;
    newEvShare: number | null;
    postcodes: number;
    mappable: number;
  };
  reconciliation: { stateTotal: number; postcodeTotal: number; driftPct: number };
  sources: Record<string, string>;
}

export interface TypeMix extends Mix {
  type: string;
}
export interface YomMix extends Mix {
  year: number;
}
export interface MakeMix extends Mix {
  make: string;
}
export interface Model {
  name: string;
  count: number;
}
export interface StateAge {
  st: string;
  medianYear: number | null;
  avgAgeYears: number | null;
  bevShare: number | null;
  evShare: number | null;
  dieselShare: number | null;
  total: number;
}

export interface National {
  passengerMix: Mix;
  allTypesMix: Mix;
  byType: TypeMix[];
  byYom: YomMix[];
  ageByState: StateAge[];
  makes: MakeMix[];
  bevModels: Model[];
  topModels: Model[];
  trend: {
    years: number[];
    national: Mix[];
    states: Record<string, Mix[]>;
  };
}

export type ViewId =
  | 'overview'
  | 'newcar'
  | 'map'
  | 'rankings'
  | 'trends'
  | 'makes'
  | 'types'
  | 'explorer'
  | 'insights';
