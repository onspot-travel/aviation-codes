import type { Airline, Airport } from "../src/types.js";

// Offsets count JS string code units. JSON escapes line breaks within fields.
function table<T>(
  primary: Record<string, T>,
  secondary: Record<string, T>,
  tuple: (row: T) => unknown[]
) {
  const offsets = new Map<string, number>();
  const lines: string[] = [];
  let end = 0;
  function index(input: Record<string, T>) {
    const codes: Record<string, number> = {};
    for (const [code, row] of Object.entries(input)) {
      const line = JSON.stringify(tuple(row));
      let offset = offsets.get(line);
      if (offset === undefined) {
        offset = end;
        offsets.set(line, offset);
        lines.push(line);
        end += line.length + 1;
      }
      codes[code] = offset;
    }
    return JSON.stringify(codes);
  }
  const first = index(primary),
    second = index(secondary);
  return `// Auto-generated - DO NOT EDIT
export const primary: string = ${JSON.stringify(first)};
export const secondary: string = ${JSON.stringify(second)};
export const rows: string = ${JSON.stringify(`${lines.join("\n")}\n`)};
`;
}

export function pack(
  byIata: Record<string, Airport | Airline>,
  byIcao: Record<string, Airport | Airline>,
  kind: "airports" | "airlines"
): string {
  return table(byIata, byIcao, (row) => {
    if ("city" in row && kind === "airports")
      return [
        row.iata,
        row.icao,
        row.name,
        row.city,
        row.country,
        row.latitude,
        row.longitude,
        row.elevation,
        row.timezone,
      ];
    if ("callsign" in row && kind === "airlines")
      return [row.iata, row.icao, row.name, row.callsign, row.country, row.active];
    throw new Error(`Unexpected record in ${kind}`);
  });
}

type FaaRow = [string, string, string, string, number, number, number, string, string?];

export function packFaa(rows: FaaRow[]): string {
  const byLid: Record<string, FaaRow> = {},
    byIcao: Record<string, FaaRow> = {};
  for (const row of rows) {
    const [lid, icao] = row;
    byLid[lid] = row;
    if (icao) byIcao[icao] = row;
  }
  return table(byLid, byIcao, (row) => row.slice(1));
}
