import { expect, it } from "vitest";
import { airline } from "../src/airlines.js";
import { airline as validate } from "../src/validate.js";

it.each([
  ["MX", "MXY", "Breeze"],
  ["XP", "VXP", "Avelo"],
  ["OZ", "AAR", "Asiana"],
  ["LX", "SWR", "Swiss"],
  ["QP", "AKJ", "Akasa"],
  ["AZ", "ITY", "ITA Airways"],
  ["JX", "SJX", "STARLUX"],
  ["RX", "RXI", "Riyadh"],
])("resolves %s and %s to the same current carrier", (iata, icao, name) => {
  const record = airline.iata.get(iata);
  expect(record).toMatchObject({ iata, icao, active: true, name: expect.stringContaining(name) });
  expect(airline.icao.get(icao)).toEqual(record);
  expect(airline.search(name, { activeOnly: true })).toContainEqual(record);
});
it("never leaks legacy callsigns onto reassigned codes", () => {
  expect(airline.get("VXP")).toMatchObject({ callsign: "AVELO", country: "US" });
  expect(airline.get("MX")).toMatchObject({ callsign: "MOXY", country: "US" });
});
it("keeps invalid codes out of both validation and lookup", () => {
  for (const code of ["??", "--", "***", "000", "1A"]) {
    expect(validate.is(code)).toBe(false);
    expect(airline.get(code)).toBeUndefined();
  }
  for (const kind of ["iata", "icao"] as const)
    expect(airline[kind].codes().filter((c) => !airline[kind].isFormat(c))).toEqual([]);
});
it("does not point historical codes at an unrelated carrier", () => {
  for (const [kind, other] of [
    ["iata", "icao"],
    ["icao", "iata"],
  ] as const) {
    const mismatches = airline[kind].codes().filter((c) => {
      const a = airline[kind].get(c);
      return a?.[other] && airline[other].get(a[other])?.[kind] !== c;
    });
    expect(mismatches).toEqual([]);
  }
});

it("does not give Aklak Air the Norwegian operator's callsign and country", () => {
  expect(airline.get("AKK")).toMatchObject({ name: "Aklak Air", callsign: "", country: "" });
});
it("finds carriers without a unique IATA assignment by name or ICAO", () => {
  expect(airline.search("ACP", { activeOnly: true })).toContainEqual(airline.icao.get("ACP"));
  expect(airline.search("Astral Aviation", { activeOnly: true })).toContainEqual(
    airline.icao.get("ACP")
  );
  expect(airline.search("Breeze Airways", { activeOnly: true })).toHaveLength(1);
});
