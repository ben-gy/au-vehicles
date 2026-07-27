# Site Plan: Vehicle Fleet

## Overview
- **Name:** Vehicle Fleet
- **Repo name:** au-vehicles
- **Tagline:** Every car, ute, truck and motorbike registered in Australia — by fuel type, age, make and postcode.

### Naming Convention
Plain topic name, no country code. Country (`AU`) lives in the index entry so lab.benrichardson.dev renders the flag.

## Target Audience
Australians curious about the electric-vehicle transition and what's actually on the road: prospective EV buyers, journalists, policy people, transport nerds, and anyone who has read a headline about "surging EV sales" and wondered how many electric cars there really are. Desktop and mobile, general public, low prior knowledge of registration statistics.

## Value Proposition
Everyone has read that EV sales are booming. Almost nobody knows that battery-electric cars are still only **1.55% of the cars on Australian roads** — because "sales" (a flow) and "the fleet" (a stock that turns over once a decade) are different things. This site is the only place that shows the whole registered fleet in one interface — 21M+ vehicles — and lets you separate the two: drag a year-of-manufacture slider and watch the electric slice grow from a rounding error (whole fleet) to a real wedge (this year's new cars). Plus the map nobody else builds: EV share by postcode.

## The one idea (hero)
A single fuel-mix number hides two things. **First**, the biggest fuel shift on Australian roads isn't petrol→electric, it's petrol→**diesel**: there is ~9× as much diesel as battery-electric in the passenger fleet, and diesel dominates the ute/4WD light-commercial fleet outright. **Second — the signature control — stock vs flow:** the census counts every vehicle on the road, and Australians keep a car ~11 years, so the fleet changes glacially. Filter to just the newest model years and the EV/hybrid share multiplies. The New-Car Effect view teaches this by letting the user operate a year-of-manufacture slider (the au-unis "4/6/9-year" / au-approvals "approvals-vs-completions" pattern).

## Data Sources
| Source | URL | What it provides | Update frequency | Auth |
|--------|-----|-------------------|-----------------|------|
| BITRE Road Vehicles Australia, Jan 2025 | data.gov.au dataset `road-vehicles-australia-january-2025` | Registered vehicles by vehicle type × state × postcode × motive power × year of manufacture × make/model | Annual (Jan snapshot) | No |
| BITRE Road Vehicles Australia, Jan 2021–2024 | data.gov.au (sibling annual datasets) | State × type × fuel per year → 5-year trend | Annual | No |
| ABS ASGS 2021 Postal Area boundaries | abs.gov.au digital boundary files | POA polygons for the choropleth (mapshaper-simplified) | Static | No |
| matthewproctor/australianpostcodes | raw.githubusercontent.com | postcode → locality/state/lat-lng | Static | No |

Successor to the discontinued ABS Motor Vehicle Census; derived from state/territory registries via NEVDIS.

## Key Features
1. **New-Car Effect** — year-of-manufacture slider morphs fuel mix from whole-fleet to newest cohort; 100%-stacked area of fuel mix by model year; fleet-age distribution; median age by state.
2. **Postcode EV map** — Leaflet POA choropleth: battery-electric share, electrified (BEV+hybrid) share, diesel share, total vehicles; per-postcode drawer.
3. **Trends 2021→2025** — the dieselisation and the EV/hybrid climb, national + per-state.
4. **Rankings** — leaderboards of postcodes/states by EV share, diesel share.
5. **Makes & Models** — squarified make treemap, top models, EV-model leaderboard (Tesla/BYD/MG…).
6. **Vehicle Types** — type × fuel matrix (utes = diesel, motorcycles = petrol, buses = diesel).
7. **Explorer** — searchable/sortable table of every postcode with a fuel-mix mini-bar.
8. **Insights** — auto-detected findings (9× diesel, EV postcode divide, ageing fleet).

## Style Direction
**Tone:** clean, practical, general-consumer with a civic-data backbone (like fuelaustralia.org meets an ABS explorer).
**Palette:** cool light — white/slate surfaces; green accent for the clean-transition hero; fuel colours are meaningful and consistent everywhere (Petrol slate-grey, Diesel sooty amber-brown, Hybrid sky-blue, Electric green, Other pale grey).
**UI density:** balanced.
**Theme:** light.
**Reference sites:** fuelaustralia.org, the fleet's own au-solar / au-income.

## Technical Architecture
- **Stack:** Vanilla TypeScript + Vite (fleet default).
- **Data strategy:** pipeline, **annual** cron (BITRE publishes once a year) — the slowest proportional cadence, staggered day/minute. Embeds the BITRE snapshot date, not a run timestamp.
- **Key libraries:** Leaflet (map). Everything else hand-rolled SVG from `patterns/`.

## Layout
Fixed header (brand + postcode search + About), sticky nav tabs, max-width 1600px content, sticky footer with attribution + data licence. Panels stack below 768px; tables/charts scroll locally; no page-level horizontal overflow at 375px.

## Pages/Views (9 nav tabs, words only)
Overview · New-Car Effect · Map · Rankings · Trends · Makes & Models · Vehicle Types · Explorer · Insights. Hash-linkable per-postcode drill-down (`#postcode=3000`).

## Visualization Strategy
- **Stacked/100% area (fuel mix by model year)** — answers "when did the fleet electrify?" A slope of change no table shows.
- **Slider-driven donut/stacked bar** — the stock-vs-flow teaching control.
- **Leaflet postcode choropleth** — geographic EV divide (inner-city/ACT vs regional).
- **Squarified treemap (makes)** — composition of the fleet by manufacturer at a glance (`patterns/treemap.ts`).
- **Cross-reference matrix (type × fuel)** — instantly shows utes are diesel, bikes are petrol, cars are petrol/hybrid.
- **Horizontal ranked bars** — leaderboards, top models, EV models.
- **Histogram (year of manufacture)** — fleet-age distribution and the ageing tail.
- **Multi-line trend** — 5 annual snapshots, fuel share climbing/falling.
- **Sortable table + sparkline mini-bars** — the explorer.
Every mark has a `[data-tip]` hover tooltip; the treemap zooms; selection highlights.

## Data traps handled
- `'Total'` pseudo-state row must be excluded (it's zeroed in the detailed extract but would be a state otherwise).
- Year-of-manufacture sentinels `'-'` and `'Not stated'` excluded from age maths.
- **Perturbation + <3 suppression:** interior sums don't equal published totals, so reconciliation is tolerant — the hard gate asserts the state-file and postcode-file national passenger totals agree within 1.5% (independent aggregations of the same data) and that the national total is in range.
- Motive-power canonicalisation: Petrol, Diesel, Hybrid electric, Battery/Fuel-cell electric kept; Dual fuel + Other + `'-'` merged to "Other".
- `'UNKN'` / PO-box / non-residential postcodes excluded from the map, disclosed.
- Framing: this is the STOCK of registered vehicles (a snapshot), not sales; EV = battery/fuel-cell electric; keeping a car ~11 years is why the fleet lags sales.
