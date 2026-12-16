import { expect, it } from "vitest";
import { airport } from "../src/index.js";
import { airport as validate } from "../src/validate.js";

it.each([
  ["NMI", "VANM", "Asia/Kolkata"],
  ["GOX", "VOGA", "Asia/Kolkata"],
  ["TQO", "MMTL", "America/Cancun"],
  ["TFU", "ZUTF", "Asia/Shanghai"],
  ["SAI", "VDSA", "Asia/Phnom_Penh"],
  ["RMO", "LUKK", "Europe/Chisinau"],
])("resolves %s and %s consistently in both entries", (iata, icao, timezone) => {
  expect(airport.iata.get(iata)).toMatchObject({ iata, icao, timezone });
  expect(airport.get(icao.toLowerCase())).toEqual(airport.get(iata));
  expect(validate.iata.is(iata)).toBe(true);
  expect(validate.icao.is(icao)).toBe(true);
});

it("distinguishes GCT in Arizona from the Iowa FAA identifier", () => {
  expect(airport.get("GCT")?.name).toContain("Grand Canyon");
  expect(airport.faa.get("GCT")?.name).toContain("Guthrie");
  expect(airport.faa.get("GCT")?.timezone).toBe("America/Chicago");
});

it("keeps the explicit namespace for an airport code that now resolves to FAA only", () => {
  expect(airport.iata.get("ETH")).toBeUndefined();
  expect(airport.faa.get("ETH")?.city).toBe("Wheaton");
  expect(airport.get("ETH")).toEqual(airport.faa.get("ETH"));
});

it.each(["AWK", "MDY", "STT", "GSN"])("keeps matching US territory time zones for %s", (lid) => {
  const point = airport.faa.get(lid);
  expect(point?.icao).toBeTruthy();
  expect(airport.icao.get(point?.icao ?? "")?.timezone).toBe(point?.timezone);
});

it.each([
  ["ESSE", "Skå-Edeby", 59.3451, 17.740499, "Europe/Stockholm"],
  ["ENAS", "Ny-Ålesund", 78.927498, 11.8743, "Arctic/Longyearbyen"],
  ["YPPF", "Parafield", -34.7933, 138.633, "Australia/Adelaide"],
  ["SBJD", "Jundiaí", -23.18086, -46.94392, "America/Sao_Paulo"],
] as const)("keeps %s available for daylight and timezone lookup", (code, name, lat, lon, timezone) => {
  expect(airport.icao.get(code)).toMatchObject({
    icao: code,
    name: expect.stringContaining(name),
    latitude: expect.closeTo(lat, 3),
    longitude: expect.closeTo(lon, 3),
    timezone,
  });
  expect(validate.icao.is(code)).toBe(true);
  expect(airport.get(code)).toEqual(airport.icao.get(code));
});
