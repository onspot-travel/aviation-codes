# aviation-codes

[![CI](https://github.com/onspot-travel/aviation-codes/actions/workflows/ci.yml/badge.svg)](https://github.com/onspot-travel/aviation-codes/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/aviation-codes)](https://www.npmjs.com/package/aviation-codes)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Type-safe, tree-shakeable validation and lookup for IATA/ICAO airport and airline codes.

## Features

- Elegant namespace API (`airport.is()`, `airline.get()`)
- Airport lookup tries IATA or ICAO first, then US FAA location identifiers
- Tree-shakeable — import only what you need
- ESM and CommonJS dual exports
- Validation-only module without airport or airline records
- 9,000+ IATA, 12,000+ ICAO and 19,000+ FAA airport identifiers
- 1,000+ IATA and 5,900+ ICAO airline identifiers, including historical records

## Installation

```bash
npm install aviation-codes
# or
pnpm add aviation-codes
```

## Usage

### Airports

```typescript
import { airport } from "aviation-codes";

// Prefer IATA and ICAO, then try FAA
airport.is("LAX");      // true
airport.is("KLAX");     // true
airport.get("JFK");     // Airport data
airport.get("KJFK");    // Airport data

// FAA identifiers. Use the explicit namespace for ambiguous three-letter codes.
airport.get("I68");             // Warren County/John Lane Field, America/New_York
airport.faa.get("LL10");        // Naper Aero Club
airport.faa.getByIcao("KENW"); // FAA facility ENW
airport.faa.get("I68")?.icao;   // "" (no assigned ICAO code)

// Explicit IATA
airport.iata.is("LAX");           // true
airport.iata.get("LAX");          // Airport data
airport.iata.isFormat("ABC");     // true (valid format)

// Explicit ICAO
airport.icao.is("EGLL");          // true
airport.icao.get("EGLL");         // Airport data

// Parse with result object
const result = airport.parse("LAX");
if (result.ok) {
  console.log(result.data.name);    // "Los Angeles International Airport"
  console.log(result.data.city);    // "Los Angeles"
  console.log(result.data.country); // "US"
  console.log(result.data.icao);    // "KLAX"
}

// Search
airport.search("Los Angeles");              // Array of airports
airport.search("US", { limit: 5 });         // Limit results

// Utilities
airport.iata.codes();   // All IATA codes
airport.iata.count();   // 9051
airport.icao.codes();   // All ICAO codes
airport.icao.count();   // 12258
```

### Airlines

```typescript
import { airline } from "aviation-codes";

// Auto-detect by length (2=IATA, 3=ICAO)
airline.is("AA");       // true
airline.is("AAL");      // true
airline.get("UA");      // Airline data
airline.get("UAL");     // Airline data

// Explicit IATA
airline.iata.is("AA");           // true
airline.iata.get("AA");          // Airline data

// Explicit ICAO
airline.icao.is("BAW");          // true
airline.icao.get("BAW");         // Airline data

// Parse with result object
const result = airline.parse("AA");
if (result.ok) {
  console.log(result.data.name);    // "American Airlines"
  console.log(result.data.icao);    // "AAL"
  console.log(result.data.country); // "US"
  console.log(result.data.active);  // true
}

// Search with options
airline.search("United", { limit: 5, activeOnly: true });

// Utilities
airline.iata.codes();   // All IATA codes
airline.iata.count();   // 1097
airline.icao.codes();   // All ICAO codes
airline.icao.count();   // 5925
```

### Lightweight Validation

Import only the validation module for smaller bundles:

```typescript
import { airport, airline } from "aviation-codes/validate";

airport.is("LAX");              // true (auto-detect)
airport.iata.is("LAX");         // true
airport.icao.is("KLAX");        // true
airport.iata.isFormat("ABC");   // true (format only)

airline.is("AA");               // true (auto-detect)
airline.iata.is("AA");          // true
airline.icao.is("AAL");         // true
```

## API Reference

### `airport`

| Method | Description |
|--------|-------------|
| `airport.is(code)` | Check if valid (auto-detects IATA/ICAO) |
| `airport.get(code)` | Get data (auto-detects IATA/ICAO) |
| `airport.parse(code)` | Parse and validate, returns `{ ok, data }` |
| `airport.search(query, options?)` | Search by name/city/country |
| `airport.iata.is(code)` | Check if valid IATA code |
| `airport.iata.get(code)` | Get by IATA code |
| `airport.iata.parse(code)` | Parse IATA code |
| `airport.iata.isFormat(code)` | Check format only (3 letters) |
| `airport.iata.codes()` | All IATA codes |
| `airport.iata.count()` | Count of IATA codes |
| `airport.icao.*` | Same methods for ICAO |
| `airport.faa.*` | Same methods for US local identifiers |
| `airport.faa.getByIcao(code)` | FAA record for an assigned ICAO alias |

### `airline`

| Method | Description |
|--------|-------------|
| `airline.is(code)` | Check if valid (auto-detects IATA/ICAO) |
| `airline.get(code)` | Get data (auto-detects IATA/ICAO) |
| `airline.parse(code)` | Parse and validate, returns `{ ok, data }` |
| `airline.search(query, options?)` | Search by name/callsign/country |
| `airline.iata.is(code)` | Check if valid IATA code |
| `airline.iata.get(code)` | Get by IATA code |
| `airline.iata.parse(code)` | Parse IATA code |
| `airline.iata.isFormat(code)` | Check format only (2 alphanumeric) |
| `airline.iata.codes()` | All IATA codes |
| `airline.iata.count()` | Count of IATA codes |
| `airline.icao.*` | Same methods for ICAO |

### Types

```typescript
type Airport = {
  iata: string;
  icao: string;
  name: string;
  city: string;
  country: string;    // ISO 3166-1 alpha-2 (e.g., "US", "GB")
  latitude: number;   // -90 to 90
  longitude: number;  // -180 to 180
  elevation: number;  // feet above sea level
  timezone: string;   // IANA timezone (e.g., "America/Los_Angeles")
};

type Airline = {
  iata: string;
  icao: string;
  name: string;
  callsign: string;
  country: string;    // ISO 3166-1 alpha-2 (e.g., "US", "GB")
  active: boolean;
};

type ParseResult<T> = { ok: true; data: T } | { ok: false };
```

## Data sources and compatibility

- [OurAirports](https://ourairports.com/data/) publishes a nightly public-domain CSV. We use explicit IATA and ICAO fields at non-closed facilities. Outside the US, when ICAO is blank we retain a prior [OpenFlights ICAO assignment](https://github.com/jpatokal/openflights/blob/e3bc6dedbcceb8b7b74248a00dcd6207254da6bd/data/airports.dat) only if the current GPS identifier and country agree and both coordinates are within 0.02° of the prior location. We use current facility metadata. Codes may be reassigned or retired. For example, Chişinău uses RMO and LUKK.
- The [FAA NASR](https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/) registry supplies US location identifiers and published ICAO aliases on a 28-day cycle. Call `airport.faa.get("GCT")` for Guthrie County, Iowa. Automatic lookup resolves GCT to Grand Canyon Bar Ten, Arizona, by IATA precedence. A retired IATA code can also fall through to an unrelated FAA facility. Use `airport.iata.get(code)` for airline itineraries.
- Time zones are derived from coordinates using geo-tz 8.1.11, timezone-boundary-builder and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Xinjiang airports use Beijing time and Sukhumi uses Moscow time. Unknown overlaps stop generation for review.
- Airline names and assignments are adapted from [OpenTravelData contributors](https://github.com/opentraveldata/opentraveldata/blob/acf7edd527766d53ff5eb6a44f02a7be92608541/opentraveldata/optd_airlines.csv) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We filter by validity dates and operator type, normalize codes, and withhold unresolved shared IATA designators. We add callsigns and countries from [FAA JO 7340.2](https://www.faa.gov/air_traffic/publications/atpubs/cnt_html/chap3_section_3.html) when the ICAO identifier and operator name agree. Missing details are empty strings.
- `active` means the carrier is listed for the snapshot date in OpenTravelData. It does not guarantee that flights are operating. We retain historical identifiers from [OpenFlights](https://github.com/jpatokal/openflights/blob/5d623a6969a1adee7961cf1c9a8a212c4a784713/data/airlines.dat) with `active: false`. Airline search includes ICAO-only records. Use `activeOnly: true` to limit results to current assignments.
- An unavailable city or code is an empty string. Unknown elevation is represented by zero for compatibility. Airport search covers the IATA index. Look up other identifiers directly.

## Refreshing data

The Thursday workflow compares the effective FAA cycle and the latest international airport and airline snapshots against the current build. It tests the new data and opens a review PR with identifier changes. An open refresh PR takes precedence. Publishing a new npm version remains a separate step.

With Node 24, pnpm and Python 3.10 or later, run `pnpm install --frozen-lockfile` and then:

```sh
python3 scripts/refresh-faa.py
pnpm build:data --refresh
pnpm test:run
pnpm build
```

For a reproducible rebuild, pass the effective date from [the FAA manifest](scripts/faa-source.json) to the Python command and omit `--refresh`. The [other source revisions and checksums](scripts/sources.json) are pinned. The generator runs at build time. Lookups are offline.

Compare two built checkout directories with `node scripts/benchmark.mjs ../baseline .`. The report includes median startup, first lookup, retained heap, search, hot lookups and compressed browser sizes. Published builds omit source maps.

## License

MIT for the code. See the data sources above for data terms.
