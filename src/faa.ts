import { airportsByIcao } from "./data/airports.js";
import rows from "./data/faa.json";
import { faaCodes } from "./faa-codes.js";
import type { Airport, ParseResult } from "./types.js";

const byLid = new Map<string, Airport>();
export const byFaaIcao = new Map<string, Airport>();
for (const [
  lid,
  icao,
  name,
  city,
  latitude,
  longitude,
  elevation,
  timezone,
  country = "US",
] of rows as [string, string, string, string, number, number, number, string, string?][]) {
  const data = {
    icao,
    iata: icao ? (airportsByIcao[icao]?.iata ?? "") : "",
    name,
    city,
    country,
    latitude,
    longitude,
    elevation,
    timezone,
  };
  byLid.set(lid, data);
  if (icao) byFaaIcao.set(icao, data);
}

export const faa = {
  ...faaCodes,
  get: (code: string) => byLid.get(code.toUpperCase()),
  parse: (code: string): ParseResult<Airport> => {
    const data = byLid.get(code.toUpperCase());
    return data ? { ok: true, data } : { ok: false };
  },
  codes: () => [...byLid.keys()],
  count: () => byLid.size,
};
