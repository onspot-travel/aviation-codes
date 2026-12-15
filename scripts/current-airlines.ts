import { parse } from "csv-parse/sync";

const columns = [
  "validity_from",
  "validity_to",
  "type",
  "3char_code",
  "2char_code",
  "name",
] as const;
type Row = Record<(typeof columns)[number], string>;
function checkDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || new Date(value).toISOString().slice(0, 10) !== value)
    throw new Error(`Invalid date ${value}`);
}

export function airlineAssignments(csv: string, day: string) {
  checkDate(day);
  const rows: Row[] = parse(csv, {
    delimiter: "^",
    quote: false,
    bom: true,
    skip_empty_lines: true,
    columns(header: string[]) {
      for (const key of columns)
        if (header.filter((k) => k === key).length !== 1)
          throw new Error(`Missing or duplicate column ${key}`);
      return header;
    },
  });
  const current = new Map<string, { iata: string; icao: string; name: string }>();
  const blocked = new Set<string>();
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const {
      validity_from: start,
      validity_to: end,
      "3char_code": icao,
      "2char_code": iata,
      type,
      name,
    } = row;
    if (start) checkDate(start);
    if (end) checkDate(end);
    if (start > day || (end && day >= end)) continue;
    // OPTD leaves type blank for many airlines, including American and Delta.
    if (!["", "P", "C", "PC", "PT", "CT"].includes(type)) {
      if (/^[A-Z0-9]{2}$/.test(iata)) blocked.add(iata);
      continue;
    }
    if (!icao) continue;
    if (!name.trim() || !/^[A-Z]{3}$/.test(icao) || (iata && !/^[A-Z0-9]{2}$/.test(iata)))
      throw new Error(`Invalid airline ${icao}`);
    if (current.has(icao)) throw new Error(`Duplicate active ICAO ${icao}`);
    current.set(icao, { icao, name, iata: "" });
    if (iata) {
      const candidates = groups.get(iata) ?? [];
      candidates.push(row);
      groups.set(iata, candidates);
    }
  }
  for (const [iata, group] of groups) {
    const dated = group.filter((row) => row.validity_from);
    let candidates = dated.length ? dated : group;
    // E.g. LH is shared by Lufthansa and Lufthansa Cargo.
    if (candidates.length > 1 && candidates.every((row) => row.type === "P" || row.type === "C"))
      candidates = candidates.filter((row) => row.type === "P");
    const [match] = candidates;
    if (candidates.length !== 1 || !match) {
      blocked.add(iata);
      continue;
    }
    const carrier = current.get(match["3char_code"]);
    if (carrier) carrier.iata = iata;
    blocked.delete(iata);
  }
  return { current, blocked };
}
