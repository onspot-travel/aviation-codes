import countries from "i18n-iso-countries";

const aliases = new Map([
  ["REPUBLIC OF MOLDOVA", "MD"],
  ["IRAN (ISLAMIC REPUBLIC OF)", "IR"],
  ["VIET NAM", "VN"],
  ["CABO VERDE", "CV"],
  ["DEMOCRATIC PEOPLE'S REPUBLIC OF KOREA", "KP"],
]);

function cell(value: string) {
  return value
    .replace(/<[^>]+>/g, "")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ")
    .trim();
}

// FAA JO 7340.2, chapter 3 section 3. Assignments also include non-airline operators.
export function parseDesignators(html: string) {
  const result = new Map<string, { name: string; callsign: string; country: string }>();
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    if (!row || !/<td\b/i.test(row)) continue;
    const cells = Array.from(row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi), (match) =>
      cell(match[1] ?? "")
    );
    const [icao, name, location, callsign] = cells;
    if (
      !icao ||
      !/^[A-Z]{3}$/.test(icao) ||
      !name ||
      location === undefined ||
      callsign === undefined ||
      cells.length !== 4
    )
      throw new Error(`Malformed FAA designator row near ${icao ?? "unknown"}`);
    if (result.has(icao)) throw new Error(`Duplicate FAA designator ${icao}`);
    const country = aliases.get(location) ?? countries.getAlpha2Code(location, "en") ?? "";
    result.set(icao, { name, callsign, country });
  }
  if (!result.size) throw new Error("No FAA designators found");
  return result;
}

// Codes can be reassigned before both feeds catch up. Require operator evidence too.
export function sameOperator(brand: string, operator: { name: string; callsign: string }) {
  function compact(text: string) {
    return text
      .normalize("NFD")
      .toUpperCase()
      .replace(/\p{M}/gu, "")
      .replace(/[^A-Z0-9]/g, "");
  }
  const name = compact(brand);
  if (
    name.length >= 4 &&
    (compact(operator.name).includes(name) || compact(operator.callsign) === name)
  )
    return true;
  const key = (text: string) =>
    compact(
      text
        .toUpperCase()
        .replace(
          /\b(AIR|AIRWAYS?|AIRLINES?|CARGO|LTD|INTERNATIONAL|LINES|AVIATION|TRANSPORT|INC|GROUP|EXPRESS|CO|THE|COMPANY|SA|SERVICES)\b/g,
          ""
        )
    );
  const left = key(brand),
    right = key(operator.name);
  return (
    left.length >= 4 &&
    right.length >= 4 &&
    (right.includes(left) || left === compact(operator.callsign))
  );
}
