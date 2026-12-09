# Opposite Entity

Live app: **[karx.github.io/opposite-entity](https://karx.github.io/opposite-entity/)**

Pick any point on Earth. **Opposite Entity** computes the exact antipode and queries the [Wikidata Query Service](https://query.wikidata.org/) (`CC0`) for catalogued places within a 10 km radius.

Try a land-to-land pair directly:
- [Madrid → Weber, New Zealand](https://karx.github.io/opposite-entity/?lat=40.4168&lng=-3.7038)
- [Shanghai → Entre Ríos, Argentina](https://karx.github.io/opposite-entity/?lat=31.2304&lng=121.4737)
- [Bogotá → Sumatra, Indonesia](https://karx.github.io/opposite-entity/?lat=4.711&lng=-74.0721)
- [Auckland → Andalusia, Spain](https://karx.github.io/opposite-entity/?lat=-36.8485&lng=174.7633)

![Wikidata](https://upload.wikimedia.org/wikipedia/commons/6/66/Wikidata-logo-en.svg)

## Features

- **Interactive equirectangular world map** — click anywhere on the Natural Earth 110m map (with antimeridian seam splitting), pick a land-pair preset, use browser geolocation, or enter decimal coordinates.
- **10 km local radar inset** — north-up radar view centered on the antipode, linked on hover/focus with the world map and results list.
- **Dual transport modes (serverless or Express proxy)**:
  - **Client-only (`direct`)** — queries `https://query.wikidata.org/sparql` directly from the browser with zero backend required (powers the static GitHub Pages deployment).
  - **Server proxy (`server`)** — optional Node.js / [Express 4](https://expressjs.com/) server (`GET /get_opposite`, `GET /health`) with strict Content-Security-Policy headers.
  - Automatically probes `./health` on startup, falls back to client-only mode when hosted statically, and can be toggled in the header or pinned via `?mode=direct` / `?mode=server`.
- **Deep-linkable URLs** — share or bookmark any lookup with `?lat=<number>&lng=<number>` (also accepts `latitude` and `longitude`).
- **Privacy-first share cards** — renders a 1200×630 PNG card in the browser with live preview, embedded IBM Plex Mono fonts, world map backdrop, and 10 km radar inset. Coordinates are omitted by default; opting in coarsens both points to `0.1°` (~11 km).

## How Antipodes Are Computed

For signed decimal degrees (`latitude ∈ [-90, 90]`, `longitude ∈ [-180, 180]`, north and east positive):

- **Latitude**: negate the sign (`antipodeLat = -lat`).
- **Longitude**: flip across the antimeridian (`antipodeLng = lng > 0 ? lng - 180 : lng + 180`).

For example, the point opposite `40° 21' N, 86° 33' W` (`40.35, -86.55`) is `40° 21' S, 93° 27' E` (`-40.35, 93.45`).

Once the antipode is computed, Opposite Entity runs a GeoSPARQL `wikibase:around` query against Wikidata (`wdt:P625` coordinate locations within 10 km, deduplicated per entity, ordered nearest-first, capped at 50 results).

## Running Locally

Requires [Node.js](https://nodejs.org/) 18 or newer.

```sh
git clone https://github.com/karx/opposite-entity.git
cd opposite-entity
npm install
npm start
```

Open [http://localhost:3147/](http://localhost:3147/) (honours `process.env.PORT`). When started via `npm start`, the UI automatically detects `/health` and uses server mode, while clicking the mode badge in the top bar lets you test client-only mode locally.

Because `public/` has zero build step and uses subpath-safe relative asset paths, you can also serve `public/` directly from any static file server.

### Tests & Tooling

```sh
npm test                         # Run backend, frontend module, world-map, and UI contract tests
node tools/build-map.mjs [file]  # Rebuild public/assets/world.svg from Natural Earth 110m TopoJSON
```

## HTTP API (Server Mode)

### `GET /get_opposite?latitude=<number>&longitude=<number>`

Signed decimal degrees (north and east positive). Returns the antipode coordinates and Wikidata entities within a 10 km radius, nearest first, capped at 50 results:

```json
{
  "antipode": { "latitude": 28.652, "longitude": 27.231 },
  "response": {
    "head": { "vars": ["place", "placeLabel", "objecttypeLabel", "image", "location", "distance"] },
    "results": {
      "bindings": [
        {
          "place": { "value": "http://www.wikidata.org/entity/Q123" },
          "placeLabel": { "value": "Some place" },
          "objecttypeLabel": { "value": "desert" },
          "image": { "value": "https://commons.wikimedia.org/...jpg" },
          "location": { "value": "Point(27.25 28.66)" },
          "distance": { "value": "2.1" }
        }
      ]
    }
  }
}
```

Errors are returned as JSON:

| Status | When |
|--------|------|
| `400` | Missing, non-numeric, or out-of-range (`±90` / `±180`) coordinates — message names the received value |
| `502` | Wikidata Query Service failed or timed out — message carries the upstream reason |

Ocean antipodes return `200` with an empty `bindings` array (~71% of Earth's surface is water).

### `GET /health`

Returns `{ "status": "ok" }` for load balancers and the frontend's server-availability probe.

## Deployment

- **GitHub Pages (hosted at [karx.github.io/opposite-entity](https://karx.github.io/opposite-entity/))** — `.github/workflows/pages.yml` runs `npm ci && npm test` on every push to `master` and deploys `public/` as a static site running in client-only WDQS mode.
- **Node.js host (optional)** — deploy the repository to any Node.js 18+ runtime and run `npm start` (`PORT` is respected automatically) to serve both the static UI and `/get_opposite` API proxy.

## Interesting Links

- [Wikidata Query Service](https://query.wikidata.org/)
- [OGC GeoSPARQL](https://en.wikipedia.org/wiki/OGC_GeoSPARQL)
- [Antipodes of India — Geodatos](https://www.geodatos.net/en/antipodes/india)

## Discussion, Support and Issues

For general support and discussion, join the Discord server: [Discord Invite Link](https://discord.gg/B2cERQ5)

[![Discord Server](https://discord.com/api/guilds/552881714196774953/widget.png?style=banner2)](https://discord.gg/B2cERQ5)

To check known bugs or planned features, see [GitHub Issues](https://github.com/karx/opposite-entity/issues). Found a bug? Please open a new issue with reproduction details.
