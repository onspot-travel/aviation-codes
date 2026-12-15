import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { find } from "geo-tz/all";
import countries from "i18n-iso-countries";
import { processAirports } from "./airport-source.js";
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

async function international() {
  const repo = "davidmegginson/ourairports-data";
  const revision = refresh
    ? JSON.parse(
        (
          await download(
            `https://api.github.com/repos/${repo}/commits?path=airports.csv&per_page=1`
          )
        ).text
      )[0].sha
    : sources.airports.revision;
  if (!/^[0-9a-f]{40}$/.test(revision)) throw new Error("Invalid airport revision");
  const data = await download(
    `https://raw.githubusercontent.com/${repo}/${revision}/airports.csv`,
    refresh ? undefined : sources.airports.sha256
  );
  const airports = processAirports(data.text, (lat, lon) => {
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
  });
  if (airports.iataSet.size < 9000 || airports.icaoSet.size < 10500)
    throw new Error("Unexpected airport coverage loss");
  sources.airports = { revision, sha256: data.sha256 };
  return airports;
}

interface ProcessedAirline {
  iata: string;
  icao: string;
  name: string;
  callsign: string;
  country: string; // ISO 3166-1 alpha-2
  active: boolean;
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());

  return result.map((field) =>
    field === "\\N" || field === "" ? "" : field.replace(/^"|"$/g, "")
  );
}

async function processAirlines() {
  const { text: data } = await download(
    `https://raw.githubusercontent.com/jpatokal/openflights/${sources.airlines.revision}/data/airlines.dat`,
    sources.airlines.sha256
  );
  const lines = data.trim().split("\n");

  const byIata: Record<string, ProcessedAirline> = {};
  const byIcao: Record<string, ProcessedAirline> = {};
  const iataSet = new Set<string>();
  const icaoSet = new Set<string>();

  for (const line of lines) {
    const fields = parseCSVLine(line);
    if (fields.length < 8) continue;

    const [, name, , iata, icao, callsign, country, active] = fields;
    if (!icao && !iata) continue;

    const airline: ProcessedAirline = {
      iata: iata || "",
      icao: icao || "",
      name,
      callsign: callsign || "",
      country: getCountryCode(country),
      active: active === "Y",
    };

    if (iata && iata.length === 2) {
      byIata[iata.toUpperCase()] = airline;
      iataSet.add(iata.toUpperCase());
    }
    if (icao && icao.length === 3) {
      byIcao[icao.toUpperCase()] = airline;
      icaoSet.add(icao.toUpperCase());
    }
  }

  console.log(`Processed ${iataSet.size} IATA airline codes, ${icaoSet.size} ICAO airline codes`);
  return { byIata, byIcao, iataSet, icaoSet };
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
  if (refresh) writeFileSync(sourcePath, `${JSON.stringify(sources, null, 2)}\n`);
  console.log(
    `Generated ${airports.iataSet.size} IATA and ${airports.icaoSet.size} ICAO codes before FAA aliases`
  );
}

main().catch((err) => {
  console.error("Build failed:", err);
  process.exit(1);
});
