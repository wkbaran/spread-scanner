<div align="center">

# Spread Scanner

**Bull put and bear call spreads where implied volatility is rich, outside earnings, in options that trade tightly.**

![Node 26+](https://img.shields.io/badge/node-26%2B-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-native-3178C6?logo=typescript&logoColor=white)
![No runtime dependencies](https://img.shields.io/badge/dependencies-0-informational)
![Data: tastytrade + FMP](https://img.shields.io/badge/data-tastytrade%20%2B%20FMP-00A0DF)
![Status: early](https://img.shields.io/badge/status-early-lightgrey)

[Data](#data) · [Pipeline](#pipeline) · [Configuration](#configuration) · [Usage](#usage) · [Report](#report) · [Ranking](#ranking) · [Deployment](#deployment) · [Data sources](docs/DATA_SOURCES.md)

<img src="docs/screenshots/overview.png" alt="The Spread scanner report: the ranked spreads with a strike ruler on each row, one row opened to show its legs, its underlying and why it scores what it does" width="900">

</div>

## Data

| Source | For | |
|---|---|---|
| [tastytrade API](https://developer.tastytrade.com/) | IV rank/percentile, chains, quotes, greeks, OI, earnings | OAuth, `read` scope; real-time needs a funded account |
| [Financial Modeling Prep](https://site.financialmodelingprep.com/) | Earnings calendar, daily bars | Free tier: 250 calls/day |

Node 26 runs the TypeScript directly. No Schwab. Quirks of each source: [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Pipeline

Each step narrows the names before the expensive calls. The counts at each step, and the names dropped with their reasons, are saved in the run (`funnel`, `dropped`) and drawn on the report.

| Step | Drops | Notes |
|---|---|---|
| Universe | | Every optionable stock and fund (~6,000), or exactly the `--symbols` list |
| Liquidity rating | rating < `universe.minLiquidityRating` | Market scan only; counted, not listed. Cheap proxy for the bid-ask rule |
| Data checks | no metrics, not an equity/ETF, inactive, closing-only, no IV index, **IV index > 300%** | An IV index that high is a stale or illiquid print, and would size the strike band to hundreds of strikes |
| Earnings | last report < `minDaysSinceLast` ago, next < `minDaysUntilNext` away, or unknown | Funds skip it. Sources disagree: earliest next date wins |
| Cap | beyond `universe.maxNames` | Market scan only; keeps the richest by IV percentile and IV/HV |
| Quotes | no stock quote, no expiration in the DTE window | Strike band sized from a probe option's own IV, not the IV index (the wing can trade far from ATM) |
| Pairing | no spread passes | Short leg OTM, `delta.min..max`. Both legs within `maxLegSpreadPct` bid-ask and `minLegActivity` OI-or-volume. Every width in `width.min..max` is a candidate |

Each candidate then gets credit (mid and natural), max risk, return on risk, chance of profit from the delta at the break-even, and a Monte Carlo of the managed trade (`outcome`: profit target, stop at the close, time exit; win rate, break-even win rate, EV). The simulation is not in the score.

## Configuration

`config/default.json` is generic. Put your values in git-ignored `config/local.json`, merged key by key (arrays replace).

| Key | |
|---|---|
| `dte`, `delta`, `width` | `min`/`max`: DTE window, short-leg \|delta\|, spread width in $ |
| `maxLegSpreadPct` | Max (ask − bid) / mid per option, % |
| `minLegActivity` | Min of max(OI, volume) per option |
| `earnings` | `minDaysSinceLast`, `minDaysUntilNext` |
| `universe` | `minLiquidityRating` (1–5), `maxNames` |
| `outcome` | `takeProfit` (× credit), `stopLoss` (× max loss), `exitDte`, `fillShare`, `ivDecay`, `volEdge` (0 = trust IV), `paths` (≥ 100), `intraday` |
| `ranking.weights` | Component weights; the report's sliders start here |
| `display.filters` | Starting "Keep only" values: `minReturn`, `minPop`, `maxSlippage`, `maxLegSpread`, `minIvPercentile`, `maxIvPercentile`, `minIvOverHv`, `minLegActivity`. Page-only |
| `display.spreadBookUrl` | Enables "Try in spread-book" |
| `display.tickets` | Enables "Paper trade" (needs `EnableTickets`, [docker/README.md](docker/README.md#paper-trades-optional)) |
| `display.timeZone` | Scan timestamp zone, default `America/Denver` |
| `strikeSelection` | Band margins. `rateFromSofr` (default on) uses NY Fed SOFR; `rate` is the fallback |

`display.*` is embedded with the scan, so changes show from the next scan.

## Usage

```bash
node src/cli.ts scan                              # whole market, through the funnel (~25 s)
node src/cli.ts scan --symbols SPY,QQQ,IWM        # or --symbols-file FILE; never thinned
node src/cli.ts report [--run FILE] [--held FILE] # runs/ latest -> report/index.html
node src/cli.ts validate                          # once runs are weeks old
node src/cli.ts publish                           # report/ -> S3
```

Credentials: `~/.config/spread-scanner/credentials.env`, `--credentials FILE`, or the environment.

```
TT_CLIENT_SECRET=...
TT_REFRESH_TOKEN=...
FMP_API_KEY=...
```

## Report

One static page with the scan embedded; opens from `file://`. Works down to 320px.

- **Strike ruler** per row: stock, ±1 expected move (short leg's own IV), short-to-long bar, break-even tick; shared ±1.5 EM scale.
- **Filters**, **weight sliders** (re-rank live), sortable columns; best 3 per symbol and side by default. View is kept in localStorage.
- **Funnel**: names left at each step, and what dropped there (open a reason for the names).
- **Links**: ticker → TradingView panel; strikes → OptionStrat (one tab per ticker and side); "Try in spread-book" (trade in the URL fragment).
- **Held**: with spread-book's `latest.json` (`--held` or `SPREAD_BOOK_BRIEF`), open positions are tagged and shown past filters when the ticker is on screen.
- **Paper trade**: with a saved ticket token, sends the spread to spread-book, which fills at live quotes in session.

## Ranking

Weighted average of component ranks (0–1). Underlying-level components are ranked across underlyings, spread-level across spreads.

| Component | Level | Higher when |
|---|---|---|
| `ivPercentile` | underlying | IV high vs. its year |
| `ivOverHv` | underlying | IV high vs. mean of 30/60/90-day HV |
| `returnOnRisk` | spread | natural credit / risk |
| `pop` | spread | chance of profit |
| `legSpread` | spread | worse leg's bid-ask tight |
| `distance` | spread | short strike far, in EMs (weight 0 by default) |

**The weights are unvalidated.** `validate` checks them against saved runs (IV vs. realised; score quintile vs. outcome at the exit date) once there are weeks of runs.

## Deployment

- `docker/`: scans four times each weekday, saves to `runs/`, rebuilds and publishes. Setup: [docker/README.md](docker/README.md).
- `infra/cloudformation.yaml`: private S3 + CloudFront + Route 53, optional basic auth, a put-only publisher key (in Secrets Manager). `EnableTickets` adds `/api/tickets` (Lambda) → SQS FIFO → spread-book.

## Development

```bash
npm ci
npm test
npm run typecheck
```

No build step, no runtime dependencies. The S3 publisher signs requests with `node:crypto`. Agent notes and non-obvious rules: [CLAUDE.md](CLAUDE.md).

## Status

Early. Everything above is written and tested. The weights wait on `validate`.

## Disclaimer

Not investment advice. Option data can be stale or wrong; check with your broker.
