# Vehicle Fleet — Build Review

This file exists only to create a reviewable PR. All code is already deployed on `main`.

**Merge this PR to acknowledge the build.** Closing without merging is also fine.

## Links

- **GitHub Pages:** https://ben-gy.github.io/au-vehicles/ *(redirects to the custom domain once DNS is set)*
- **Custom domain:** https://au-vehicles.benrichardson.dev

## What it is

Every road vehicle registered in Australia (BITRE *Road Vehicles Australia*, 31 Jan 2025
snapshot; 2021–2025 for trends) — 22.3M vehicles — by fuel type, year of manufacture,
make/model, vehicle type and postcode. Built around the stock-vs-flow idea: battery-electric
cars are only **1.55%** of the fleet, but **35.5%** of cars built in 2024 are electrified —
and there is **9.4× more diesel than electric** on the road.

## DNS setup (already applied)

| Type | Name | Target | Proxy |
|------|------|--------|-------|
| CNAME | `au-vehicles` | `ben-gy.github.io` | DNS only (grey cloud) |

If the TLS cert needs re-triggering:
```bash
gh api repos/ben-gy/au-vehicles/pages -X PUT -f cname=""
sleep 3
gh api repos/ben-gy/au-vehicles/pages -X PUT -f cname="au-vehicles.benrichardson.dev"
```
