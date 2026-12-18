# The Pass

Sales analytics for a six-outlet burger chain: 300,000 line items, 110,478 bills, one year.

**Live:** https://main.d1ff291667dfjf.amplifyapp.com

![Overview](docs/overview.png)

The design follows the objects of a restaurant rather than a generic admin template. Filters hang from a
ticket rail, the KPIs print as a till receipt, outlets sit on a metro-style map of Bengaluru, and the menu
is ranked as a printed menu.

## What it does

| Screen | Question it answers |
|---|---|
| **The pass** | How much did we sell, when, of what, and how was it ordered and paid? |
| **Counters** | Which outlets lead, and is the gap footfall or basket size? |
| **Menu** | Which dishes earn, and which are popular but cheap, or dear but slow? |
| **Rush hours** | When is the kitchen busy, and how many people does each hour need? |
| **Bills** | What was on a specific bill? Server-side search, sort and pagination. |
| **Signal or noise** | Which differences are real enough to act on? |

Things worth trying:

- Drag across the year strip to pick a date range.
- Press **Audit these numbers with SQL**. The server re-computes the headline from SQLite and stamps the receipt if revenue, bills, units and line items all match.
- Filter anything, then **Copy link**: the whole view is encoded in the URL.
- **Export CSV** gives exactly the line items behind the current view.

Bonus items covered: advanced cross-filtering, CSV export, responsive layout, caching and performance work,
rule-based insights, and one-command infrastructure. Authentication is deliberately left out (see trade-offs).

## Run it locally

Needs Python 3.11+ and Node 20+. Put the assessment workbook at `data/data.xlsx` (it is not committed).

```bash
pip install -r etl/requirements.txt
python etl/build.py                  # writes web/public/data/* and api/orders.db (~30 s)

python api/local.py                  # terminal 1: API on :8787
cd web && npm ci && npm run dev      # terminal 2: app on :5173, proxies /api
```

Tests:

```bash
python -m unittest discover api      # API: reconciliation, partitioning, hostile input
cd web && npm test                   # engine: reconciliation, cross-filtering, export, URL state
```

## Deploy

Needs the AWS CLI with credentials and a default region.

```bash
python infra/deploy.py
```

It runs the ETL and web tests, builds the app, packages the Lambda with its database, applies
`infra/template.yaml` with CloudFormation and publishes the site to Amplify Hosting.

```
                        ┌──────── AWS Amplify Hosting ────────┐
 browser ──────────────▶│ /*      app + gzipped snapshot (CDN) │
   └ web worker         │ /api/*  proxy → API Gateway → Lambda │
     (all aggregation)  └───────────────────────── (+SQLite) ──┘
```

The first design used S3 behind CloudFront. The deploy account was not verified for new CloudFront
distributions, so hosting moved to Amplify, which gives HTTPS, a CDN and the same-origin `/api` proxy.

## How the data is handled

The first thing to notice about the data is that it is **small once modelled, and never changes**.

1. `etl/build.py` reads the workbook and refuses to continue unless its assumptions hold: no nulls, one price
   per item, one outlet/time/payment per bill, contiguous bill numbers.
2. It splits the flat rows into bill-level and line-level columns. Names become one-byte codes and price is
   looked up from the item. The 13.2 MB workbook becomes **1.7 MB of typed arrays** (about 0.85 MB gzipped, shipped pre-compressed and unpacked in the worker).
3. It also writes a normalised, indexed SQLite database.

**Dashboard aggregates run in the browser.** A web worker makes one pass over 110k bills and 300k lines per
filter change, so filtering and date dragging need no network and no spinner. Measured on the live site in
desktop Edge on a laptop: median 64 ms per recompute over 30 date changes (range 14–160 ms), and the dashboard
was interactive 0.9–1.6 s after navigation. The footer shows the time of your last recompute.

**Bill-level queries run on the server.** Paginating and searching bills is what a database is good at, and it
keeps the pattern that would be needed if the data outgrew the browser.

**The two are checked against each other.** They are independent implementations of the same filter language.
The audit button compares them live, and tests reconcile both with totals taken directly from the workbook.

## Decisions and trade-offs

| Decision | Why | What it costs |
|---|---|---|
| Aggregate in the client | Instant filtering; static hosting; no database load per interaction | First visit downloads the snapshot; the approach stops being sensible at a few million rows, when the API's SQL path (or DuckDB) should take over |
| SQLite inside the Lambda package | Read-only data needs no database server, no connection pool, no idle bill | New data means a redeploy; no writes |
| No Postgres | Nothing here needs concurrent writes or a shared mutable state | Would be the first change for live point-of-sale feeds |
| Hand-drawn SVG with D3 scales, no chart kit | The map, service clock, tray and menu board are not stock charts; bundle stays near 98 KB gzipped | More code to own than Recharts |
| Rules, not an LLM, for insights | Deterministic, testable, free, and each claim states its test. Amazon Bedrock was not enabled on the deploy account | Cannot answer free-form questions |
| Pre-gzipped snapshot | Small transfer on any static host, without relying on the CDN to compress a binary file | A few milliseconds to unpack in the worker; needs `DecompressionStream` (current browsers have it) |
| No authentication | Reviewers should be able to open the link; the data is read-only | Anyone with the URL can see it; add Cognito before using real sales data |
| Public API, throttled | 20 requests/s limit caps cost; browsers cache responses for five minutes | Heavy legitimate use would be rate-limited |

## Assumptions

- A **bill** is one `BillNo`; revenue is `Price × Quantity`. There is no tax, discount or refund data.
- When a category or dish filter is on, revenue counts only matching lines, and a bill counts if it has at
  least one. "Average bill" is relabelled "spend per bill (selection)" so it is not misread.
- "Previous period" is the same number of days immediately before the range, and is hidden when the data does not reach back that far.
- June 2025 and June 2026 are partial months, so trends are drawn by day, not by month.
- Timestamps are shown exactly as recorded (no time-zone conversion).
- The outlet map is schematic. Positions are approximate and the coloured lines are not real metro routes.
- Menu engineering normally uses margin. With no cost data, price stands in, and the screen says so.

## What the data says (and does not)

- 58% of bills arrive in five of thirteen opening hours (12–2pm, 7–10pm).
- Koramangala sells 2.4× what MG Road does, but average bills differ by about 1%: the gap is footfall.
- Weekday, delivery mix by outlet, category pairing and year-on-year drift are all within noise. The
  dashboard says so instead of drawing conclusions from them.
- 591 bills total ₹0 (only free dips on them). Worth checking at the till.

The unusually even distributions suggest the data set is generated, which is one more reason the app tests
differences before describing them.

## Layout

```
etl/     workbook → snapshot + SQLite
api/     Lambda handler, local runner, tests
web/     React + TypeScript app (engine/ holds the worker and query code)
infra/   CloudFormation template and deploy script
```

