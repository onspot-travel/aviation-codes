import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "csv-parse/sync";
import { find } from "geo-tz/all";
import countries from "i18n-iso-countries";
import type { Airline } from "../src/types.js";
import { parseDesignators, sameOperator } from "./airline-faa.js";
import { processAirports } from "./airport-source.js";
import { airlineAssignments } from "./current-airlines.js";
import { pack, packFaa } from "./pack.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC_DATA_DIR = join(__dirname, "..", "src", "data");

// OpenFlights uses some non-standard country names
const COUNTRY_NAME_OVERRIDES: Record<string, string> = {
  Burma: "MM",
  "Congo (Brazzaville)": "CG",
  "Congo (Kinshasa)": "CD",
  "Cote d'Ivoire": "CI",
  "East Timor": "TL",
  "Falkland Islands": "FK",
  "Faroe Islands": "FO",
  "French Guiana": "GF",
  "French Polynesia": "PF",
  Guadeloupe: "GP",
  "Hong Kong": "HK",
  Iran: "IR",
  "Johnston Atoll": "UM",
  Korea: "KR",
  Laos: "LA",
  Macau: "MO",
  Martinique: "MQ",
  Mayotte: "YT",
  "Midway Islands": "UM",
  Moldova: "MD",
  "Netherlands Antilles": "AN",
  "North Korea": "KP",
  Palestine: "PS",
  Reunion: "RE",
  Russia: "RU",
  "Saint Helena": "SH",
  "Saint Kitts and Nevis": "KN",
  "Saint Lucia": "LC",
  "Saint Pierre and Miquelon": "PM",
  "Saint Vincent and the Grenadines": "VC",
  "Sao Tome and Principe": "ST",
  "South Korea": "KR",
  Syria: "SY",
  Taiwan: "TW",
  Tanzania: "TZ",
  "Trinidad and Tobago": "TT",
  "Turks and Caicos Islands": "TC",
  Venezuela: "VE",
  Vietnam: "VN",
  "Virgin Islands": "VI",
  "Wake Island": "UM",
  "Wallis and Futuna": "WF",
  "Western Sahara": "EH",
};

function getCountryCode(countryName: string): string {
  if (!countryName) return "";
  if (COUNTRY_NAME_OVERRIDES[countryName]) return COUNTRY_NAME_OVERRIDES[countryName];
  return countries.getAlpha2Code(countryName, "en") || "";
}

const sourcePath = join(__dirname, "sources.json");
const sources = JSON.parse(readFileSync(sourcePath, "utf8"));
const refresh = process.argv.includes("--refresh");

async function download(url: string, expected?: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(`Failed to fetch ${url}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (expected && expected !== sha256) throw new Error(`Snapshot mismatch for ${url}`);
  return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), sha256 };
}

async function snapshot(key: "airports" | "carriers", repo: string, path: string) {
  const revision = refresh
    ? JSON.parse(
        (await download(`https://api.github.com/repos/${repo}/commits?path=${path}&per_page=1`))
          .text
      )[0].sha
    : sources[key].revision;
  if (!/^[0-9a-f]{40}$/.test(revision)) throw new Error(`Invalid revision for ${key}`);
  const data = await download(
    `https://raw.githubusercontent.com/${repo}/${revision}/${path}`,
    refresh ? undefined : sources[key].sha256
  );
  sources[key] = { revision, sha256: data.sha256 };
  return data.text;
}

async function international() {
  const csv = await snapshot("airports", "davidmegginson/ourairports-data", "airports.csv");
  const historical = sources.historicalAirports;
  const old = await download(
    `https://raw.githubusercontent.com/jpatokal/openflights/${historical.revision}/data/airports.dat`,
    historical.sha256
  );
  // Correct only the historical country field. Current GPS, coordinates, country
  // and facility status still have to match in priorCode.
  const verifiedCountries = new Map([
    ["ESSE", "SE"], // https://www.skaedebyflygfalt.se/
    ["ENAS", "NO"], // https://www.luftfartstilsynet.no/en/aviation-market/flyplass/landing-sites/list-of-aerodromes
  ]);
  const prior = new Map<string, { country: string; latitude: number; longitude: number }>();
  for (const [, , , country, , code, lat, lon] of parse(old.text, {
    skip_empty_lines: true,
  }) as string[][]) {
    if (code && country && /^[A-Z]{4}$/.test(code))
      prior.set(code, {
        country: verifiedCountries.get(code) ?? getCountryCode(country),
        latitude: Number(lat),
        longitude: Number(lon),
      });
  }
  const airports = processAirports(
    csv,
    (lat, lon) => {
      const zones = find(lat, lon);
      if (zones.length === 1) return zones[0] as string;
      // Xinjiang airports use Beijing time. Sukhumi operates on Moscow time.
      const pair = zones.sort().join(",");
      if (pair === "Asia/Shanghai,Asia/Urumqi") return "Asia/Shanghai";
      if (
        pair === "Asia/Tbilisi,Europe/Moscow" &&
        Math.abs(lat - 42.86) < 0.1 &&
        Math.abs(lon - 41.13) < 0.1
      )
        return "Europe/Moscow";
      throw new Error(`Review time zones at ${lat},${lon}: ${pair}`);
    },
    prior
  );
  if (airports.iataSet.size < 9000 || airports.icaoSet.size < 10500)
    throw new Error("Unexpected airport coverage loss");

  return airports;
}

type Details = Record<string, Pick<Airline, "country" | "callsign">>;

async function operatorDetails(carriers: Map<string, { name: string }>): Promise<Details> {
  // The FAA HTML changes in place. Save just the fields used in this build.
  const path = join(SRC_DATA_DIR, "airline-details.json");
  if (!refresh) return JSON.parse(readFileSync(path, "utf8"));
  const url = "https://www.faa.gov/air_traffic/publications/atpubs/cnt_html/chap3_section_3.html";
  const { text, sha256 } = await download(url);
  const operators = parseDesignators(text);
  if (operators.size < 6000) throw new Error("Unexpected FAA designator count");
  const details: Details = {};
  for (const [code, carrier] of carriers) {
    const row = operators.get(code);
    if (row && sameOperator(carrier.name, row))
      details[code] = { callsign: row.callsign, country: row.country };
  }
  sources.designators = { url, sha256 };
  return details;
}

async function processAirlines() {
  const [legacy, csv] = await Promise.all([
    download(
      `https://raw.githubusercontent.com/jpatokal/openflights/${sources.airlines.revision}/data/airlines.dat`,
      sources.airlines.sha256
    ),
    snapshot("carriers", "opentraveldata/opentraveldata", "opentraveldata/optd_airlines.csv"),
  ]);
  if (refresh) sources.asOf = new Date().toISOString().slice(0, 10);
  const { current, blocked } = airlineAssignments(csv, sources.asOf);
  if (current.size < 750) throw new Error("Unexpected carrier coverage loss");
  const details = await operatorDetails(current);
  if (Object.keys(details).length < 600) throw new Error("Too few FAA carrier matches");

  const byIata: Record<string, Airline> = {},
    byIcao: Record<string, Airline> = {};
  // An old assignment may only supply a historical fallback. Prefer rows that
  // were active in that snapshot when several records share a code.
  for (const [, name, , i, c, callsign, country, status] of parse(legacy.text, {
    skip_empty_lines: true,
    trim: true,
    cast: (s: string) => (s === "\\N" ? "" : s),
  }) as string[][]) {
    const iata = i && /^[A-Z0-9]{2}$/.test(i) && !blocked.has(i) ? i : "";
    const icao = c && /^[A-Z]{3}$/.test(c) ? c : "";
    if (!name || (!iata && !icao)) continue;
    const record = {
      name,
      iata,
      icao,
      callsign: callsign || "",
      country: getCountryCode(country || ""),
      active: false,
    };
    if (iata && (!byIata[iata] || status === "Y")) byIata[iata] = record;
    if (icao && (!byIcao[icao] || status === "Y")) byIcao[icao] = record;
  }
  for (const [icao, carrier] of current) {
    const record = {
      ...carrier,
      country: details[icao]?.country ?? "",
      callsign: details[icao]?.callsign ?? "",
      active: true,
    };
    byIcao[icao] = record;
    if (record.iata) byIata[record.iata] = record;
  }
  // Do not link a historical identifier to a new owner of its former partner.
  for (const row of Object.values(byIata)) if (row.icao && byIcao[row.icao] !== row) row.icao = "";
  for (const row of Object.values(byIcao)) if (row.iata && byIata[row.iata] !== row) row.iata = "";
  const iataSet = new Set(Object.keys(byIata)),
    icaoSet = new Set(Object.keys(byIcao));
  console.log(
    `Airlines: ${current.size} current ICAO, ${Object.keys(details).length} FAA matches, ${iataSet.size} IATA and ${icaoSet.size} ICAO including history`
  );
  return { byIata, byIcao, iataSet, icaoSet, details };
}

async function main() {
  console.log("Building aviation data...\n");
  mkdirSync(SRC_DATA_DIR, { recursive: true });

  const [airports, airlines] = await Promise.all([international(), processAirlines()]);

  writeFileSync(
    join(SRC_DATA_DIR, "airport-codes.ts"),
    `// Auto-generated - DO NOT EDIT
export const validIataAirportCodes = new Set<string>(${JSON.stringify([...airports.iataSet].sort())});
export const validIcaoAirportCodes = new Set<string>(${JSON.stringify([...airports.icaoSet].sort())});
`
  );

  writeFileSync(
    join(SRC_DATA_DIR, "airline-codes.ts"),
    `// Auto-generated - DO NOT EDIT
export const validIataAirlineCodes = new Set<string>(${JSON.stringify([...airlines.iataSet].sort())});
export const validIcaoAirlineCodes = new Set<string>(${JSON.stringify([...airlines.icaoSet].sort())});
`
  );

  writeFileSync(
    join(SRC_DATA_DIR, "airports.ts"),
    pack(airports.byIata, airports.byIcao, "airports")
  );
  writeFileSync(
    join(SRC_DATA_DIR, "airlines.ts"),
    pack(airlines.byIata, airlines.byIcao, "airlines")
  );
  writeFileSync(
    join(SRC_DATA_DIR, "faa.ts"),
    packFaa(JSON.parse(readFileSync(join(SRC_DATA_DIR, "faa.json"), "utf8")))
  );
  writeFileSync(
    join(SRC_DATA_DIR, "airline-details.json"),
    `${JSON.stringify(airlines.details, null, 2)}\n`
  );
  if (refresh) writeFileSync(sourcePath, `${JSON.stringify(sources, null, 2)}\n`);
  console.log(
    `Generated ${airports.iataSet.size} IATA and ${airports.icaoSet.size} ICAO codes before FAA aliases`
  );
}

main().catch((err) => {
  console.error("Build failed:", err);
  process.exit(1);
});
