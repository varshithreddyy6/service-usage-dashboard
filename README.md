# Service Usage Dashboard

An operational dashboard for reviewing a 30-day service usage dataset. It provides a small local API, request-volume and reliability KPIs, service filtering, data-quality diagnostics, and potential deterioration alerts.

**Prepared by Vangeti Vinayak Varshith Reddy**, B.Tech Computer Science and Engineering student at GITAM University, Hyderabad. Developed with AI coding-agent assistance using [Arena.ai Agent Mode](https://arena.ai/). [GitHub profile](https://github.com/varshithreddyy6).

## Features

- Next.js App Router API at `GET /api/usage`.
- Total requests, weighted error rate, and valid total cost KPIs.
- Service filter that updates KPIs, table, and alerts together.
- Service-level metrics and data-quality diagnostics.
- Potential deterioration alerts comparing the latest seven calendar days with the preceding seven days.
- Responsive layout; no database or external service required.

## Requirements and setup

Node.js 20 or newer and npm.

```bash
npm ci
npm run dev
```

Open http://localhost:3000. The API is available at http://localhost:3000/api/usage.

Checks:

```bash
npm run test
npm run build
npm audit
```

For production, run `npm start` after `npm run build`.

## Architecture

- `app/page.tsx` — interactive dashboard and loading/error states.
- `app/api/usage/route.ts` — local JSON API with a clear 500 response for read/parse failures.
- `lib/data.ts` — schema validation, service normalization, exact duplicate removal, and diagnostics.
- `lib/metrics.ts` — KPI, filtering, and per-service aggregation functions.
- `lib/alerts.ts` — dataset-anchored deterioration-window comparison.
- `data/service-usage.json` — the single canonical copy of the supplied assignment dataset; the source file is not modified.
- `tests/data.test.ts` — focused processing, calculation, filtering, and alert tests.

## API

`GET /api/usage` returns:

- `records`: retained normalized records sorted chronologically.
- `services`: sorted normalized service names.
- `dates`: sorted distinct dates from retained records.
- `diagnostics`: original, retained, duplicate, excluded, conflict, missing-field, and invalid-field counts, with conflict details.

Records contain date, normalized service, region, requests, errors, nullable `p95_ms`, and nullable `cost_usd`. A read or JSON parsing failure returns HTTP 500 with an error object.

## Metric calculations

- **Total requests:** sum of requests on retained records after exact duplicate removal.
- **Weighted error rate:** total errors divided by total requests, multiplied by 100. This is not an unweighted average of row-level error rates.
- **Valid total cost:** sum of finite, non-negative costs, rounded to cents. Missing or invalid cost does not remove a record's requests/errors.
- **Mean recorded p95:** arithmetic mean of available `p95_ms` observations across retained records. Each retained record with a valid p95 contributes one observation. Missing and invalid latency are excluded. If multiple records exist for the same service and date, each contributes its own observation. This is not a mathematically recomputed aggregate p95 percentile.
- Service metrics apply the same formulas to the selected service's records.

## Data-quality handling

The supplied JSON is the source of truth and is not modified. Service names are trimmed and lowercased. Dates are checked as real calendar dates and records are sorted chronologically. Required fields and non-negative integer request/error counts are validated; errors cannot exceed requests. Malformed rows, including non-object array entries, are counted as excluded.

Exact duplicates are detected using all original source fields before normalization and removed once. Records with the same date, normalized service, and region but different values are retained and flagged. In this dataset, both October 19 `payments-api` records for `ap-south-1` are retained and included in headline and service metrics.

Missing and invalid latency are counted separately and excluded only from latency calculations. Missing and invalid costs are also counted separately and excluded only from cost totals. These diagnostics are calculated after exact duplicate removal.

For the supplied dataset, processing yields 240 retained records from 241 originals, one exact duplicate removed, one conflict group (two retained records), two missing latency values, zero invalid latency values, zero missing costs, one invalid cost, and zero excluded malformed records.

## Deterioration alerts

The latest date present in the dataset anchors the comparison windows: the latest seven calendar dates versus the immediately preceding seven. A service needs at least four distinct dates with observations in each window. The alert uses the mean recorded p95 observation (as defined above) and the request-weighted error rate. Thresholds are a latency increase of at least 25% and 50 ms, or an error-rate increase of at least 2 percentage points. These are potential signals for review, not confirmation of an outage.

## Tests and security audit

`npm run test` runs Vitest tests for normalization, duplicates, conflicts, malformed inputs, field-quality diagnostics, weighted calculations, service filtering, mean recorded p95 semantics, and alerts. Run `npm audit` to check installed dependency advisories.

## Known limitations

- The dashboard reads a static local JSON file rather than live telemetry.
- The source does not establish which differing same-region conflict observation is authoritative; both are retained and counted.
- Date-range controls, search, and historical charts are intentionally omitted.
- Alert thresholds are fixed heuristics and may need tuning to operational SLOs.
- Browser-based visual checks depend on having a browser/rendering environment available.

With more time, I would add historical trend visualizations and configurable SLO-based alert thresholds.
