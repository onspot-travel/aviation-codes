// After building both revisions, run node scripts/benchmark.mjs ../baseline .
// Fresh Node processes, warm filesystem cache. Paths can also be unpacked npm packages.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const samples = 11;
const codes = ["LAX", "klax", "JFK", "EGLL", "sfo", "RJTT", "---", "----"];

async function probe(path) {
  const url = pathToFileURL(join(path, "dist/index.js")).href;
  const now = performance.now.bind(performance);
  global.gc();
  const heap = process.memoryUsage().heapUsed;
  const start = now();
  const { airport } = await import(url);
  const imported = now();
  if (!airport.get("LAX")?.name) throw Error("Missing LAX");
  const first = now();
  global.gc();
  const heapBytes = process.memoryUsage().heapUsed - heap;

  // Consume results and check the hit ratio so a missing dataset cannot appear faster.
  function lookups(n) {
    let hits = 0;
    for (let i = 0; i < n; i++) if (airport.get(codes[i % codes.length])?.name) hits++;
    if (hits !== n * 0.75) throw Error("Expected six hits and two misses per cycle");
  }
  lookups(100_000);
  const t = now();
  lookups(500_000);
  const lookupNs = ((now() - t) * 1e6) / 500_000;

  function search(query) {
    airport.search(query);
    const s = now();
    for (let i = 0; i < 20; i++) airport.search(query);
    return (now() - s) / 20;
  }
  // First search can materialize a lazy index. Show this cost separately from hot search.
  const firstSearch = now();
  if (!airport.search("international").length) throw Error("Missing search results");
  const firstSearchMs = now() - firstSearch;
  const searchCommonMs = search("international");
  const searchMissMs = search("no such airport 123");
  global.gc();
  const afterSearchHeapBytes = process.memoryUsage().heapUsed - heap;
  const namespaces = [airport.iata, airport.icao];
  if (airport.faa) namespaces.push(airport.faa);
  for (const namespace of namespaces) {
    for (const code of namespace.codes()) {
      if (!namespace.get(code)) throw Error(`Missing airport for ${code}`);
    }
  }
  global.gc();
  const allAirportsHeapBytes = process.memoryUsage().heapUsed - heap;
  return {
    importMs: imported - start,
    importThroughFirstGetMs: first - start,
    retainedHeapBytes: heapBytes,
    lookupNs,
    firstSearchMs,
    searchCommonMs,
    searchMissMs,
    afterSearchHeapBytes,
    allAirportsHeapBytes,
    faaCodes: airport.faa?.count() ?? 0,
    iataCodes: airport.iata.count(),
    icaoCodes: airport.icao.count(),
  };
}

function bytes(buffer) {
  return { raw: buffer.length, gzip: gzipSync(buffer, { level: 9 }).length };
}

function sizes(path, esbuild) {
  const dist = join(path, "dist");
  const files = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => readFileSync(join(file.parentPath, file.name)));
  function bundle(entry, symbol) {
    const result = esbuild.buildSync({
      stdin: { contents: `export { ${symbol} } from "./dist/${entry}.js"`, resolveDir: path },
      format: "esm",
      platform: "browser",
      bundle: true,
      minify: true,
      write: false,
      logOverride: { "ignored-bare-import": "silent" },
    });
    return bytes(result.outputFiles[0].contents);
  }
  return {
    distBytes: files.reduce((n, f) => n + f.length, 0),
    distGzipBytesPerFileSummed: files.reduce((n, f) => n + bytes(f).gzip, 0),
    browserBytes: {
      root: bundle("index", "airport, airline"),
      airportFromRoot: bundle("index", "airport"),
      airports: bundle("airports", "airport"),
      airlines: bundle("airlines", "airline"),
      validate: bundle("validate", "airport, airline"),
    },
  };
}

if (process.argv[2] === "--probe") {
  console.log(JSON.stringify(await probe(process.argv[3])));
} else {
  const paths =
    process.argv.length > 2 ? process.argv.slice(2).map((p) => resolve(p)) : [process.cwd()];
  const script = fileURLToPath(import.meta.url);
  // Use the same bundler and settings for every comparison.
  const esbuild = createRequire(import.meta.resolve("tsup"))("esbuild");
  const runs = new Map(paths.map((path) => [path, []]));
  for (let i = 0; i < samples; i++) {
    for (const path of i % 2 ? [...paths].reverse() : paths) {
      const output = execFileSync(process.execPath, ["--expose-gc", script, "--probe", path], {
        env: { ...process.env, NODE_DISABLE_COMPILE_CACHE: "1" },
      });
      runs.get(path).push(JSON.parse(output));
    }
  }
  const results = Array.from(runs, ([path, rows]) => {
    const median = {};
    for (const key of Object.keys(rows[0])) {
      const values = rows.map((row) => row[key]).sort((a, b) => a - b);
      median[key] = Number(values[Math.floor(values.length / 2)].toFixed(4));
    }
    return { path, median, ...sizes(path, esbuild) };
  });
  console.log(
    JSON.stringify(
      {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        esbuild: esbuild.version,
        samples,
        results,
      },
      null,
      2
    )
  );
}
