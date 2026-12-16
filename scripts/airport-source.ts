import { parse } from "csv-parse/sync";
import type { Airport } from "../src/types.js";

const columns = [
  "type",
  "icao_code",
  "gps_code",
  "iata_code",
  "name",
  "municipality",
  "iso_country",
  "latitude_deg",
  "longitude_deg",
  "elevation_ft",
] as const;
type SourceRow = Record<(typeof columns)[number], string>;

function decimal(value: string, field: string, limit = Infinity): number {
  const n = Number(value);
  if (!/^-?\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(n) || Math.abs(n) > limit) {
    throw new Error(`Invalid ${field}: ${value}`);
  }
  return n;
}

type PriorLocation = Pick<Airport, "country" | "latitude" | "longitude">;

// The GPS field alone does not establish an ICAO assignment. Only keep a previous
// assignment at the same active facility. US aliases come from FAA NASR.
function priorCode(row: SourceRow, prior: ReadonlyMap<string, PriorLocation>) {
  const code = row.gps_code;
  const old = prior.get(code);
  if (
    !old ||
    !/^[A-Z]{4}$/.test(code) ||
    old.country !== row.iso_country ||
    ["US", "PR", "VI", "GU", "AS", "MP", "UM"].includes(old.country)
  )
    return "";
  return Math.abs(old.latitude - Number(row.latitude_deg)) <= 0.02 &&
    Math.abs(old.longitude - Number(row.longitude_deg)) <= 0.02
    ? code
    : "";
}

// OurAirports publishes a nightly public-domain CSV. FAA identifiers have a separate source.
export function processAirports(
  csv: string,
  timezoneAt: (latitude: number, longitude: number) => string,
  prior: ReadonlyMap<string, PriorLocation> = new Map()
) {
  const byIata: Record<string, Airport> = {};
  const byIcao: Record<string, Airport> = {};
  const zones = new Set<string>();
  parse(csv, {
    bom: true,
    skip_empty_lines: true,
    columns(header: string[]) {
      for (const key of columns) {
        if (header.filter((name) => name === key).length !== 1)
          throw new Error(`Expected one ${key} column`);
      }
      return header;
    },
    on_record(row: SourceRow) {
      const { iata_code: iata, name, iso_country: country } = row;
      const icao = row.icao_code || priorCode(row, prior);
      if (row.type === "closed" || (!iata && !icao)) return null;
      if (!row.type || !name.trim() || !/^[A-Z]{2}$/.test(country))
        throw new Error(`Invalid airport: ${icao || iata}`);
      if (iata && !/^[A-Z]{3}$/.test(iata)) throw new Error(`Invalid IATA: ${iata}`);
      if (icao && !/^[A-Z]{4}$/.test(icao)) throw new Error(`Invalid ICAO: ${icao}`);
      if (byIata[iata]) throw new Error(`Duplicate IATA: ${iata}`);
      if (byIcao[icao]) throw new Error(`Duplicate ICAO: ${icao}`);
      const latitude = decimal(row.latitude_deg, "latitude", 90);
      const longitude = decimal(row.longitude_deg, "longitude", 180);
      const timezone = timezoneAt(latitude, longitude);
      if (!zones.has(timezone)) {
        if (!timezone) throw new Error(`Missing timezone: ${icao || iata}`);
        new Intl.DateTimeFormat("en", { timeZone: timezone });
        zones.add(timezone);
      }
      const airport: Airport = {
        iata,
        icao,
        name,
        city: row.municipality,
        country,
        latitude,
        longitude,
        elevation: row.elevation_ft === "" ? 0 : decimal(row.elevation_ft, "elevation"),
        timezone,
      };
      if (iata) byIata[iata] = airport;
      if (icao) byIcao[icao] = airport;
      return null;
    },
  });
  const iataSet = new Set(Object.keys(byIata));
  const icaoSet = new Set(Object.keys(byIcao));
  if (!iataSet.size && !icaoSet.size) throw new Error("No active airport codes");
  return { byIata, byIcao, iataSet, icaoSet };
}
