import { catalog } from "./catalog.js";
import * as airports from "./data/airports.js";
import * as records from "./data/faa.js";
import type { Airport, ParseResult } from "./types.js";

function decode([iata, icao, name, city, country, latitude, longitude, elevation, timezone]: [
  string,
  string,
  string,
  string,
  string,
  number,
  number,
  number,
  string,
]): Airport {
  return { iata, icao, name, city, country, latitude, longitude, elevation, timezone };
}
export const airportsByIata = catalog(airports.primary, airports.rows, decode);
export const airportsByIcao = catalog(airports.secondary, airports.rows, decode);

function decodeFaa([icao, name, city, latitude, longitude, elevation, timezone, country = "US"]: [
  string,
  string,
  string,
  number,
  number,
  number,
  string,
  string?,
]): Airport {
  const iata = icao ? (airportsByIcao.get(icao)?.iata ?? "") : "";
  return { icao, iata, name, city, country, latitude, longitude, elevation, timezone };
}
const byLid = catalog(records.primary, records.rows, decodeFaa);
export const byFaaIcao = catalog(records.secondary, records.rows, decodeFaa);

export const faa = {
  isFormat: (code: string) => /^[a-z0-9]{3,4}$/i.test(code),
  is: byLid.is,
  get: byLid.get,
  /** Resolve a published ICAO alias to the same FAA facility, without guessing a prefix. */
  getByIcao: byFaaIcao.get,
  parse: (code: string): ParseResult<Airport> => {
    const data = byLid.get(code);
    return data ? { ok: true, data } : { ok: false };
  },
  codes: byLid.codes,
  count: byLid.count,
};
