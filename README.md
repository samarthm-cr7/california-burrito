# 🌯 Rolled Up

**300,000 line items, wrapped tight.** A sales analytics dashboard for a six-outlet quick-service chain in
Bengaluru, built for the California Burrito technical assessment.

### ▶ Live: https://main.d1ff291667dfjf.amplifyapp.com

The first visit opens a one-minute guided tour (skippable, and replayable from the top bar).

![Overview](docs/overview.png)

> The data set names the brand *Burger Town*, so the dashboard reports it under that name. This is a candidate
> project, not an official California Burrito product. All artwork is original.

---

## Contents

[The brief](#the-brief-point-by-point) · [Highlights](#highlights) · [Screens](#screens) · [Architecture](#architecture) ·
[Data pipeline](#data-pipeline) · [Decisions and trade-offs](#decisions-and-trade-offs) ·
[Performance](#performance) · [Run locally](#run-locally) · [Deploy](#deploy) · [API](#api) ·
[Assumptions](#assumptions) · [What the data says](#what-the-data-says)

## The brief, point by point

| Asked for | In this project |
|---|---|
| Handle ~300K rows, with reasoning | [Data pipeline](#data-pipeline) and [Decisions and trade-offs](#decisions-and-trade-offs) |
| Summary metrics and KPIs | Total records in the header; sales, bills, units, average bill and more on the live receipt |
| At least two visualisation types | Trend line, bar charts, weekday and hour heatmap, 24-hour clock, outlet map, dials |
| Filter by date range and category | Year scrubber, category and dish filters |
| Filter by region and status | Region is the outlet (each is a Bengaluru locality). The data has no status column, so order type and payment method cover that role |
| Performance | [Measured results](#performance) |
| Live deployment | https://main.d1ff291667dfjf.amplifyapp.com |
| Public repository, meaningful history | Conventional commits |
| *Bonus:* advanced filtering | Dish, hour, weekday and payment filters, click-to-filter charts, Ctrl+K |
| *Bonus:* data export | CSV of the filtered rows, printable receipt, shareable link |
| *Bonus:* responsive design | Phone to desktop |
| *Bonus:* insights from the data | Signal or noise: statistical rules, not a generative model |
| *Bonus:* caching | Built assets cached for a year, API responses at the edge for a day, data snapshot for 5 minutes then revalidated |
| *Bonus:* infrastructure automation | CloudFormation template and a one-command deploy |
| *Bonus:* authentication | Not built, so reviewers can open the link directly |

## Highlights

The design borrows from a burrito shop instead of an admin template: papel picado over a sunset sign, filters
that hang from a ticket rail, KPIs that print as a till receipt, outlets on a metro-style map and a ranked
printed menu.

| Feature | What it does |
|---|---|
| **Guided tour** | Spotlights each part of the app, with Skip, Back and keyboard control |
| **Live receipt** | Headline numbers for the current filters, with change against the previous period |
| **Audit with SQL** | The server recounts the same selection from the database and stamps the receipt if revenue, bills, units and lines all match |
| **Year scrubber** | Drag across 365 days to choose a range |
| **Live replay** | Plays back any real day order by order, per outlet, against a typical day |
| **Upsell lab** | "Want a drink with that?" turns attach rates into rupees under an assumption you choose |
| **Face-off** | Compares any two outlets head to head |
| **Signal or noise** | Plain-language findings, each marked signal or noise by a rule printed on its card (weekday and order-type gaps use a chi-square test) |
| **Shift planner** | Suggests staff per hour from the demand curve |
| **Ctrl + K** | Type `delivery koramangala last 30 days` to filter |
| **Night shift** | Dark theme for late hours |
| **Share and export** | The whole view lives in the URL; CSV export matches the filtered rows exactly; printable receipt |

## Screens

| Guided tour | Live replay |
|---|---|
| ![Tour](docs/tour.png) | ![Replay](docs/replay.png) |
| **Outlets** | **Menu** |
| ![Counters](docs/counters.png) | ![Menu](docs/menu.png) |
| **Upsell lab** | **Signal or noise** |
| ![Upsell lab](docs/lab.png) | ![Findings](docs/findings.png) |
| **Rush hours** | **Night shift** |
| ![Rush hours](docs/rush.png) | ![Night](docs/night.png) |

## Architecture

```mermaid
flowchart TB
    subgraph build["Build time"]
        X[("data.xlsx<br/>13.2 MB")] --> E["etl/build.py<br/>validate and model"]
        E --> S["sales.bin.gz<br/>typed columns"]
        E --> D[("orders.db<br/>SQLite")]
    end

    subgraph aws["AWS"]
        A["Amplify Hosting<br/>app and snapshot"]
        G["API Gateway<br/>throttled HTTP API"]
        L["Lambda<br/>Python + SQLite"]
        A -- "/api/* proxy" --> G --> L
    end

    subgraph browser["Browser"]
        UI["React UI"] <--> W["Web worker<br/>query engine"]
    end

    S --> A
    D --> L
    A -- "app" --> UI
    A -- "snapshot" --> W
    UI -- "bills, audit" --> A
```

**Two query paths, one filter language.**

- *Dashboard aggregates run in the browser.* A web worker passes once over 110k bills and 300k lines on each
  change, so filtering needs no network and no spinner.
- *Bill-level queries run on the server.* Search, sorting and pagination are what a database is good at, and it
  is the path that would take over if the data outgrew the browser.

They are independent implementations, so they can check each other:

```mermaid
sequenceDiagram
    actor U as User
    participant R as Receipt
    participant W as Web worker
    participant API as Lambda + SQLite
    U->>R: change a filter
    R->>W: query(filters)
    W-->>R: totals and breakdowns
    U->>R: Audit these numbers with SQL
    R->>API: GET /api/summary?filters
    API-->>R: revenue, orders, units, lines
    R->>R: compare all four
    R-->>U: "SQL verified" or "Mismatch"
```

## Data pipeline

The data is small once modelled, and it never changes. That drove the design.

```mermaid
flowchart TD
    A["300,000 flat rows"] --> B{"Invariants hold?<br/>no nulls, one price per item,<br/>one outlet and payment per bill,<br/>contiguous bill numbers"}
    B -- no --> F["Stop with a clear error"]
    B -- yes --> C["Split into bill columns and line columns<br/>names become 1-byte codes, price looked up per item"]
    C --> D["1.7 MB typed arrays<br/>0.85 MB gzipped"]
    C --> E["Normalised, indexed SQLite"]
    D --> T["Tests reconcile both with<br/>totals taken from the workbook"]
    E --> T
```

```mermaid
erDiagram
    ORDERS ||--|{ LINES : contains
    ITEMS ||--o{ LINES : sold_as
    CATEGORIES ||--o{ ITEMS : groups
    OUTLETS ||--o{ ORDERS : takes
    ORDER_TYPES ||--o{ ORDERS : classifies
    PAYMENTS ||--o{ ORDERS : settles
    ORDERS {
        int bill PK
        int day
        int sec
        int units
        int total
    }
    LINES {
        int bill FK
        int item FK
        int qty
    }
    ITEMS {
        int id PK
        string name
        int price
    }
```

## Decisions and trade-offs

| Decision | Why | What it costs |
|---|---|---|
| Aggregate in the client | Instant filtering, static hosting, no database load per interaction | First visit downloads the snapshot; past a few million rows the server path (or DuckDB) should take over |
| SQLite inside the Lambda package | Read-only data needs no database server, connection pool or idle bill | New data means a redeploy; no writes |
| No Postgres | Nothing needs concurrent writes | The first thing to change for live point-of-sale feeds |
| Hand-drawn SVG with D3 scales | The map, clock, tray, menu and dials are not stock charts | More code to own than a chart library |
| Rules, not a language model, for insights and Ctrl+K | Deterministic, testable and free; each finding states its rule. Bedrock was not available on the deploy account | Only understands a fixed vocabulary |
| Pre-gzipped snapshot | Small transfer on any static host | A few milliseconds to unpack; needs `DecompressionStream` |
| Amplify instead of S3 + CloudFront | The account was not verified to create CloudFront distributions | Less control over cache behaviour |
| No authentication | Reviewers can open the link; data is read-only | Add Cognito before using real sales data |
| Public API, throttled to 20 req/s | Caps what an open endpoint can cost | Heavy legitimate use would be limited |

## Performance

Measured in desktop Edge on a laptop. Your numbers will vary; the footer shows your last recompute.

| Measure | Result |
|---|---|
| Source workbook → shipped snapshot | 13.2 MB → 0.85 MB over the wire |
| JavaScript bundle | about 106 KB gzipped |
| Recompute after a filter change | median 35–65 ms across two runs of 30 changes (14–160 ms overall), off the main thread |
| Dashboard interactive on the live site | 0.7–1.6 s after navigation |
| SQL audit | about 0.1 s for a filtered selection; about 1 s for the full year |

## Run locally

Needs Python 3.11+ and Node 22.12+. Put the assessment workbook at `data/data.xlsx` (it is not committed).

```bash
pip install -r etl/requirements.txt
python etl/build.py                  # writes web/public/data/* and api/orders.db (~30 s)

python api/local.py                  # terminal 1: API on :8787
cd web && npm ci && npm run dev      # terminal 2: app on :5173, proxies /api
```

Tests:

```bash
python -m unittest discover api      # reconciliation, partitioning, hostile input
cd web && npm test                   # engine, cross-filtering, export, replay, URL state, command parser
```

## Deploy

Needs the AWS CLI with credentials and a default region.

```bash
python infra/deploy.py
```

This runs the ETL and web tests, builds the app, packages the Lambda with its database, applies
`infra/template.yaml` with CloudFormation and publishes the site to Amplify Hosting.

## API

| Endpoint | Returns |
|---|---|
| `GET /api/health` | Row count |
| `GET /api/summary` | Revenue, bills, units and lines for a selection |
| `GET /api/tickets?sort=recent\|oldest\|largest&page=1&q=` | 25 bills per page, searchable by bill number |
| `GET /api/tickets/{bill}` | One bill with its items |

Filters are shared with the page URL: `from`, `to` (day index), `o` outlet, `g` category, `i` dish,
`y` order type, `p` payment, `d` weekday, `h` hour. Lists are dot-separated, for example `o=1.3&h=19.20`.
All values are validated and every query is parameterised.

## Assumptions

- A **bill** is one `BillNo`; revenue is `Price × Quantity`. There is no tax, discount or refund data.
- With a category or dish filter, revenue counts only matching lines and a bill counts if it has at least one.
  "Average bill" is relabelled "spend per bill (selection)".
- "Previous period" is the same number of days just before the range, hidden when the data does not reach back.
- June 2025 and June 2026 are partial months, so trends are drawn by day.
- Timestamps are shown as recorded, with no time-zone conversion.
- The outlet map is schematic; its coloured lines are not real metro routes.
- There is no food-cost data, so menu engineering uses price in place of margin, and the screen says so.
- The upsell figure is a what-if, not a forecast: the acceptance rate is chosen by the user.

## What the data says

- 58% of bills arrive in five of thirteen opening hours (12–2pm, 7–10pm).
- Koramangala sells 2.4× what MG Road does, but average bills differ by about 1%, so the gap is footfall.
- 63% of bills have no drink. If one in ten of those added one, that is about ₹6 lakh more a year.
- Weekday, delivery mix by outlet, category pairing and the change from the start of the year to the end are within noise.
- 591 bills total ₹0 (only free dips on them), worth checking at the till.

The unusually even distributions suggest the data set is generated, which is one more reason the app separates
signal from noise before suggesting action.

## Project layout

```
etl/     workbook → snapshot + SQLite
api/     Lambda handler, local runner, tests
web/     React + TypeScript app
  src/engine/       worker and query engine
  src/views/        one file per screen
  src/components/   tour, receipt, filters, command bar, artwork
  src/lib/          filters, formatting, insights, command parser
infra/   CloudFormation template and deploy script
```
