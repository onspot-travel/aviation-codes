import { parse } from "csv-parse/sync";
import type { Airport } from "../src/types.js";

const columns = [
  "type",
  "icao_code",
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

// OurAirports publishes a nightly public-domain CSV. FAA identifiers have a separate source.
export function processAirports(
  csv: string,
  timezoneAt: (latitude: number, longitude: number) => string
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
      // ident, local_code and gps_code are not evidence of an ICAO or IATA assignment.
      const { iata_code: iata, icao_code: icao, name, iso_country: country } = row;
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
