# Vehicle Fleet

**Every car, ute, truck and motorbike registered in Australia — by fuel type, age, make and postcode.**

🔗 **Live:** [https://au-vehicles.benrichardson.dev](https://au-vehicles.benrichardson.dev)

## What is this?

Everyone has read that electric-car *sales* are surging. Almost nobody knows
that battery-electric cars are still only **1.55%** of the cars actually on
Australian roads — because "sales" (a flow) and "the fleet" (a stock that turns
over about once a decade) are two different things.

Vehicle Fleet puts the whole registered fleet in one interface — 22.3 million
vehicles at the 31 January 2025 snapshot — and lets you separate the two. Its
signature control is a **year-of-manufacture slider**: drag it from "the whole
fleet" toward the newest cars and watch the electrified share leap from 5.9%
(whole fleet) to 35.5% (cars built in 2024). It also maps battery-electric share
by postcode (a stark divide between wealthy inner suburbs and the regions),
tracks the quiet rise of diesel — there is **9.4× more diesel than electric** on
the road — and breaks the fleet down by make, model, vehicle type and age.

The data is the BITRE *Road Vehicles Australia* release, the successor to the
discontinued ABS Motor Vehicle Census, derived from the state and territory
motor-vehicle registries via NEVDIS.

## Who is this for?

EV-curious buyers, journalists and policy people, and anyone who has wondered how
many electric cars there really are on Australian roads versus in the headlines.
Works on desktop and mobile.

## Data Sources

| Source | What it provides | Update frequency |
|--------|-------------------|-----------------|
| BITRE Road Vehicles Australia (2021–2025) | Vehicles by type × state × postcode × fuel × year of manufacture × make/model | Annual |
| ABS ASGS 2021 Postal Areas | Postcode boundaries for the map | Static |
| matthewproctor/australianpostcodes | Postcode → locality & coordinates | Static |

## Features

- **New-Car Effect** — a year-of-manufacture slider that morphs the fuel mix from the whole fleet to this year's cars, plus a 100%-stacked area of fuel mix by model year, the fleet-age distribution, and median age by state.
- **Electric-car map** — a Leaflet postcode choropleth (electric %, electrified %, diesel %, total cars) with a per-postcode drawer.
- **Trends** — five annual snapshots showing the fleet electrifying *and* dieselising at once.
- **Rankings** — postcodes and states led by each fuel.
- **Makes & Models** — a zoomable make treemap, top models, and every electric model on the road.
- **Vehicle Types** — a type × fuel matrix (cars are petrol; utes and trucks are diesel).
- **Explorer** — a searchable, sortable table of every postcode with a distribution histogram.
- **Insights** — auto-detected findings.

## Tech Stack

- **Runtime:** Vanilla TypeScript
- **Build:** Vite 6
- **Testing:** Vitest
- **Hosting:** GitHub Pages (static, no backend)
- **Data:** GitHub Actions pipeline (annual) → JSON in `public/data/`
- **Map:** Leaflet

## Local Development

```bash
npm install
npm run dev
npm test
npm run build
npm run preview
```

## How it works

An annual GitHub Actions pipeline (`pipeline/collect.mjs` + `pipeline/aggregate.mjs`)
downloads the BITRE CSVs and ABS boundaries, canonicalises fuel types and states,
runs a reconciliation gate (the independently-aggregated state and postcode
passenger totals must agree within 1.5% — they are perturbed for privacy, so an
exact match is impossible), and writes compact JSON. The static frontend fetches
that JSON and renders every view client-side. All parsing lives in a
dependency-free `pipeline/parse.mjs` shared with the test suite.

## License

[GNU Affero General Public License v3.0 or later](./LICENSE), with an attribution
requirement added under section 7(b) — see [ADDITIONAL-TERMS.md](./ADDITIONAL-TERMS.md).

A separate commercial licence without the AGPL's source-disclosure obligations is
available on request: <hi@ben.gy>.

Third-party components keep their own licences — see [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).
Data sources keep theirs (BITRE and ABS are CC BY 4.0), and their attribution
requirements are listed in the site's own About panel and footer.
