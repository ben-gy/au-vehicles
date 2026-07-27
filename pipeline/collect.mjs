// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
/**
 * collect.mjs — download every upstream source into pipeline/.cache/.
 *
 * Sources (all public, no auth):
 *   - BITRE Road Vehicles Australia, January 2021-2025 (data.gov.au / CKAN).
 *     Successor to the discontinued ABS Motor Vehicle Census. Resource download
 *     URLs are resolved through the CKAN package API by filename pattern, so a
 *     re-hosted file is still found next year.
 *   - ABS ASGS 2021 Postal Area digital boundaries (shapefile → simplified
 *     GeoJSON via mapshaper). Never hand-author geometry.
 *   - matthewproctor/australianpostcodes (postcode → locality / lat / lng).
 *
 * Downloads are cached; re-runs only re-fetch what's missing.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'pipeline', '.cache');

const YEARS = [2021, 2022, 2023, 2024, 2025];
const LATEST = 2025;
const CKAN = 'https://data.gov.au/data/api/3/action/package_show?id=road-vehicles-australia-january-';

const ABS_POA_SHP =
  'https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3/jul2021-jun2026/access-and-downloads/digital-boundary-files/POA_2021_AUST_GDA2020_SHP.zip';
const POSTCODES_REF =
  'https://raw.githubusercontent.com/matthewproctor/australianpostcodes/master/australian_postcodes.csv';

// A browser-ish UA — data.gov.au and abs.gov.au tarpit bare fetch clients.
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

// Which detailed extracts we need from the LATEST year, matched by filename token.
// Each maps to a stable local cache name used by aggregate.mjs.
const LATEST_FILES = {
  stateFuel: /vehtype-streg-mtvpwr-rpc\.csv$/, // state × type × fuel
  stateFuelYom: /vehtype-streg-mtvpwr-yom-rpc\.csv$/, // state × type × fuel × YOM
  postcodeFuel: /vehtype-streg-poareg-mtvpwr-rpc\.csv$/, // type × state × postcode × fuel
  makeModel: /vehtype-mtvpwr-mk-mdl-rpc\.csv$/, // type × fuel × make × model
};

function log(msg) {
  process.stdout.write(`[collect] ${msg}\n`);
}

function curl(url, dest, { minBytes = 1024, json = false } = {}) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  log(`fetch   ${url}`);
  execFileSync(
    'curl',
    ['-sSL', '--fail', '--retry', '3', '--retry-delay', '2', '-A', UA, '-o', dest, url],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const size = fs.statSync(dest).size;
  if (size < minBytes) throw new Error(`Downloaded ${url} but got only ${size} bytes — source may have moved.`);
  if (json) JSON.parse(fs.readFileSync(dest, 'utf8')); // fail loud on an error page
  log(`ok      ${path.basename(dest)} (${size.toLocaleString()} bytes)`);
  return dest;
}

function download(url, dest, opts = {}) {
  if (fs.existsSync(dest) && fs.statSync(dest).size >= (opts.minBytes ?? 1024)) {
    log(`cached  ${path.basename(dest)}`);
    return dest;
  }
  return curl(url, dest, opts);
}

/** Resolve a CKAN package's resources → array of {url, name}. */
function packageResources(year) {
  const pkg = path.join(CACHE, `pkg-${year}.json`);
  download(`${CKAN}${year}`, pkg, { minBytes: 500, json: true });
  const data = JSON.parse(fs.readFileSync(pkg, 'utf8'));
  return data.result.resources.map((r) => ({ url: r.url, name: (r.url || '').split('/').pop() }));
}

function findResource(resources, pattern, ctx) {
  const hit = resources.find((r) => pattern.test(r.name));
  if (!hit) throw new Error(`No resource matching ${pattern} in ${ctx}`);
  return hit.url;
}

function main() {
  fs.mkdirSync(CACHE, { recursive: true });

  // 1. Latest-year detailed extracts.
  const latestRes = packageResources(LATEST);
  for (const [key, pattern] of Object.entries(LATEST_FILES)) {
    const url = findResource(latestRes, pattern, `Jan ${LATEST}`);
    download(url, path.join(CACHE, `${key}-${LATEST}.csv`), { minBytes: 500 });
  }

  // 2. Every year's state × fuel file for the 5-year trend.
  for (const year of YEARS) {
    const dest = path.join(CACHE, `stateFuel-${year}.csv`);
    if (fs.existsSync(dest) && fs.statSync(dest).size >= 500) {
      log(`cached  ${path.basename(dest)}`);
      continue;
    }
    const res = year === LATEST ? latestRes : packageResources(year);
    const url = findResource(res, /vehtype-streg-mtvpwr-rpc\.csv$/, `Jan ${year}`);
    download(url, dest, { minBytes: 500 });
  }

  // 3. ABS POA boundaries → simplified GeoJSON via mapshaper.
  const geo = path.join(CACHE, 'poa.geojson');
  if (!fs.existsSync(geo)) {
    const shpZip = download(ABS_POA_SHP, path.join(CACHE, 'poa_shp.zip'), { minBytes: 1_000_000 });
    const shpDir = path.join(CACHE, 'poa_shp');
    log('unzip   POA shapefile');
    execFileSync('unzip', ['-o', '-q', shpZip, '-d', shpDir]);
    const shp = path.join(shpDir, 'POA_2021_AUST_GDA2020.shp');
    log('mapshaper simplify 1.2% (~1.9 MB / ~360 KB gzipped)');
    execFileSync(
      'npx',
      ['-y', 'mapshaper', shp, '-filter-fields', 'POA_CODE21', '-simplify', '1.2%', 'keep-shapes', '-o', 'precision=0.001', 'format=geojson', geo],
      { stdio: ['ignore', 'ignore', 'inherit'] },
    );
    log(`ok      poa.geojson (${fs.statSync(geo).size.toLocaleString()} bytes)`);
  } else {
    log('cached  poa.geojson');
  }

  // 4. Postcode → locality / lat / lng reference.
  download(POSTCODES_REF, path.join(CACHE, 'postcodes_ref.csv'), { minBytes: 100_000 });

  log('all sources ready');
}

main();
