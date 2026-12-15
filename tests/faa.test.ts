import { describe, expect, it } from "vitest";
import { airport } from "../src/index.js";
import { airport as validate } from "../src/validate.js";

describe("FAA location identifiers", () => {
  it.each([
    ["i68", "America/New_York"],
    ["10C", "America/Chicago"],
    ["C77", "America/Chicago"],
    ["LL10", "America/Chicago"],
    ["3OH0", "America/New_York"],
    ["S10", "America/Los_Angeles"],
  ])("resolves %s without inventing an ICAO alias", (code, timezone) => {
    expect(airport.get(code)).toMatchObject({ timezone, icao: "" });
    expect(airport.parse(code)).toEqual({ ok: true, data: airport.get(code) });
    expect(airport.is(code)).toBe(true);
    expect(validate.is(code)).toBe(true);
    expect(airport.icao.is(code)).toBe(false);
    expect(airport.iata.is(code)).toBe(false);
  });
  it("distinguishes a local identifier from an ICAO code", () => {
    expect(airport.faa.get("I68")).toMatchObject({
      name: "Warren County/John Lane Field",
      latitude: 39.46216666,
      longitude: -84.25184694,
      elevation: 897.9,
    });
    expect(airport.get("KI68")).toBeUndefined();
    expect(airport.faa.get("ENW")?.icao).toBe("KENW");
    expect(airport.faa.is("KENW")).toBe(false);
    expect(airport.faa.is("LL10")).toBe(true);
    expect(validate.faa.is("LL10")).toBe(true);
    expect(airport.faa.isFormat("I68")).toBe(true);
    expect(airport.faa.isFormat("1-2")).toBe(false);
    expect(airport.faa.parse("XMWD")).toEqual({ ok: false });
    expect(airport.faa.parse("i68").ok).toBe(true);
    expect(airport.faa.codes().length).toBe(airport.faa.count());
    expect(airport.faa.count()).toBeGreaterThan(19000);
  });
  it("keeps existing IATA and ICAO lookups first", () => {
    expect(airport.get("LAX")).toEqual(airport.iata.get("LAX"));
    expect(airport.get("KLAX")).toEqual(airport.icao.get("KLAX"));
    expect(airport.get("KARR")?.timezone).toBe("America/Chicago");
    expect(validate.icao.is("KARR")).toBe(true);
    expect(airport.get("XXXXX")).toBeUndefined();
    expect(airport.parse("??")).toEqual({ ok: false });
  });
});

it.each([
  ["SJU", "PR"],
  ["GUM", "GU"],
  ["PPG", "AS"],
  ["STT", "VI"],
  ["MDY", "UM"],
])("keeps the ISO territory for %s", (code, country) => {
  expect(airport.faa.get(code)?.country).toBe(country);
});
it("keeps possessives lowercase and O'Hare intact", () => {
  expect(airport.faa.get("02ME")?.name).toBe("Nadeau's Airfield");
  expect(airport.faa.get("ORD")?.name).toContain("O'Hare");
});

it("fills missing timezones only for matching ICAO identities", () => {
  const zone = airport.faa.get("AID")?.timezone;
  expect(zone).toBeTruthy();
  expect(airport.get("AID")?.timezone).toBe(zone);
  expect(airport.icao.get("KAID")?.timezone).toBe(zone);
  expect(airport.iata.parse("AID")).toEqual({ ok: true, data: airport.get("AID") });
  expect(airport.icao.parse("KAID")).toEqual({ ok: true, data: airport.get("KAID") });
  expect(airport.faa.get("ENW")?.iata).toBe("ENW");
  expect(airport.faa.get("MO59")?.city).toBe("Lee's Summit");
});

it("prefers the FAA for digit-bearing LIDs in legacy ICAO data", () => {
  expect(airport.get("5NC2")).toEqual(airport.faa.get("5NC2"));
  expect(airport.get("5NC2")?.name).toBe("Sugar Valley");
  expect(airport.get("AMT")).toEqual(airport.iata.get("AMT"));
  expect(airport.faa.get("AMT")?.country).toBe("US");
});

it("returns the FAA facility by published ICAO alias only", () => {
  expect(airport.faa.getByIcao("kenw")).toEqual(airport.faa.get("ENW"));
  expect(airport.faa.getByIcao("KI68")).toBeUndefined();
  expect(airport.faa.getByIcao("EGLL")).toBeUndefined();
});
