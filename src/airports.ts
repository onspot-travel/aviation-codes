import { airportsByIata, airportsByIcao, byFaaIcao, faa } from "./faa.js";
import type { Airport, ParseResult } from "./types.js";

function withTimezone(row: Airport | undefined): Airport | undefined {
  if (!row || row.timezone || !row.icao) return row;
  const match = byFaaIcao.get(row.icao);
  return match ? { ...row, timezone: match.timezone } : row;
}

// ─── IATA Namespace ─────────────────────────────────────────────────────────

const iata = {
  /** Check if code matches IATA format (3 letters, no database lookup) */
  isFormat: (code: string): boolean => /^[A-Z]{3}$/i.test(code),

  /** Check if code exists in database */
  is: (code: string): boolean => airportsByIata.is(code),

  /** Get airport data or undefined */
  get: (code: string): Airport | undefined => withTimezone(airportsByIata.get(code)),

  /** Parse and validate, returning result object */
  parse: (code: string): ParseResult<Airport> => {
    const data = iata.get(code);
    return data ? { ok: true, data } : { ok: false };
  },

  /** All IATA codes */
  codes: (): string[] => airportsByIata.codes(),

  /** Count of IATA codes */
  count: (): number => airportsByIata.count(),
};

// ─── ICAO Namespace ─────────────────────────────────────────────────────────

let allIcao: string[] | undefined;
function icaoCodes(): string[] {
  allIcao ??= [...new Set([...airportsByIcao.codes(), ...byFaaIcao.sourceKeys()])];
  return allIcao;
}
const icao = {
  /** Check if code matches ICAO format (4 letters, no database lookup) */
  isFormat: (code: string): boolean => /^[A-Z]{4}$/i.test(code),

  /** Check if code exists in database */
  is: (code: string): boolean => airportsByIcao.is(code) || byFaaIcao.is(code),

  /** Get airport data or undefined */
  get: (code: string): Airport | undefined =>
    withTimezone(airportsByIcao.get(code)) ?? byFaaIcao.get(code),

  /** Parse and validate, returning result object */
  parse: (code: string): ParseResult<Airport> => {
    const data = icao.get(code);
    return data ? { ok: true, data } : { ok: false };
  },

  /** All ICAO codes */
  codes: (): string[] => [...icaoCodes()],

  /** Count of ICAO codes */
  count: (): number => icaoCodes().length,
};

// ─── Auto-detect Functions ──────────────────────────────────────────────────

/**
 * Check if code is a valid airport (IATA/ICAO first, then FAA)
 * @example
 * airport.is("LAX")   // true (IATA - 3 chars)
 * airport.is("KLAX")  // true (ICAO - 4 chars)
 */
function is(code: string): boolean {
  const len = code.length;
  if (len === 3) return iata.is(code) || faa.is(code);
  if (len === 4) return icao.is(code) || faa.is(code);
  return false;
}

/**
 * Get airport data (IATA/ICAO first, then FAA)
 * @example
 * airport.get("LAX")   // Airport data
 * airport.get("KLAX")  // Airport data
 */
function get(code: string): Airport | undefined {
  const len = code.length;
  if (len === 3) return iata.get(code) ?? faa.get(code);
  if (len === 4) {
    if (/\d/.test(code)) return faa.get(code) ?? icao.get(code);
    return icao.get(code) ?? faa.get(code);
  }
  return undefined;
}

/**
 * Parse and validate (IATA/ICAO first, then FAA)
 * @example
 * const result = airport.parse("LAX");
 * if (result.ok) console.log(result.data.name);
 */
function parse(code: string): ParseResult<Airport> {
  const data = get(code);
  return data ? { ok: true, data } : { ok: false };
}

/**
 * Search airports by name, city, country code, or airport code
 * @example
 * airport.search("Los Angeles")
 * airport.search("US", { limit: 5 })
 */
function search(query: string, options: { limit?: number } = {}): Airport[] {
  const { limit = 10 } = options;
  const q = query.toLowerCase();
  return airportsByIata
    .search(limit, (a) => {
      return (
        a.name.toLowerCase().includes(q) ||
        a.city.toLowerCase().includes(q) ||
        a.country.toLowerCase().includes(q) ||
        a.iata.toLowerCase() === q ||
        a.icao.toLowerCase() === q
      );
    })
    .map((a) => withTimezone(a) ?? a);
}

// ─── Export ─────────────────────────────────────────────────────────────────

export const airport = {
  is,
  get,
  parse,
  search,
  iata,
  icao,
  faa,
};

export type { Airport } from "./types.js";
