// Compare two built packages, including removals that would silently change an automatic lookup.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const previous = await import(pathToFileURL(resolve(process.argv[2], "index.js")).href);
const current = await import("../dist/index.js");
for (const key of ["iata", "icao", "faa"]) {
  const before = previous.airport[key];
  const after = current.airport[key];
  const added = after.codes().filter((code) => !before?.is(code));
  const removed = (before?.codes() ?? []).filter((code) => !after.is(code));
  const changed = after.codes().filter((code) => {
    const a = before?.get(code);
    const b = after.get(code);
    return (
      a &&
      (a.timezone !== b.timezone ||
        a.country !== b.country ||
        a.icao !== b.icao ||
        a.iata !== b.iata ||
        Math.abs(a.latitude - b.latitude) > 0.1 ||
        Math.abs(a.longitude - b.longitude) > 0.1)
    );
  });
  console.log(`## ${key.toUpperCase()} · ${after.count()} identifiers`);
  for (const [label, codes] of [
    ["Added", added],
    ["Removed", removed],
    ["Zone, code, country or location changed", changed],
  ]) {
    console.log(`\n${label} (${codes.length})\n`);
    if (codes.length) console.log(`    ${codes.join(" ")}`);
  }
}

// A retired IATA can expose an unrelated local identifier, or a new assignment can mask it.
const switches = [];
function kind(api, code) {
  if (api.iata.is(code)) return "IATA";
  if (/\d/.test(code) && api.faa?.is(code)) return "FAA";
  if (api.icao.is(code)) return "ICAO";
  return api.faa?.is(code) ? "FAA" : null;
}
for (const code of new Set([
  ...(previous.airport.faa?.codes() ?? []),
  ...current.airport.faa.codes(),
])) {
  const from = kind(previous.airport, code);
  const to = kind(current.airport, code);
  if (from && to && from !== to) switches.push(`${code} (${from} → ${to})`);
}
console.log(`## Automatic lookup namespace changes (${switches.length})\n`);
if (switches.length) console.log(`    ${switches.sort().join(", ")}`);

for (const key of ["iata", "icao"]) {
  const before = previous.airline[key];
  const after = current.airline[key];
  const added = after.codes().filter((c) => !before.is(c));
  const removed = before.codes().filter((c) => !after.is(c));
  const changed = after
    .codes()
    .filter((c) => before.is(c) && JSON.stringify(before.get(c)) !== JSON.stringify(after.get(c)));
  console.log(`## Airline ${key.toUpperCase()} · ${after.count()} identifiers`);
  for (const [label, codes] of [
    ["Added", added],
    ["Removed", removed],
    ["Assignment or metadata changed", changed],
  ]) {
    console.log(`\n${label} (${codes.length})\n`);
    if (codes.length) console.log(`    ${codes.join(" ")}`);
  }
}
