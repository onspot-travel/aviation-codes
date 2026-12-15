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
