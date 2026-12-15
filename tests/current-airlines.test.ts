import { describe, expect, it } from "vitest";
import { airlineAssignments } from "../scripts/current-airlines.js";

const currentAirlines = (csv: string, day: string) => airlineAssignments(csv, day).current;
const header = "validity_from^validity_to^3char_code^2char_code^name^type";
const read = (...rows: string[]) => currentAirlines([header, ...rows].join("\n"), "2026-12-15");

describe("OpenTravelData carrier selection", () => {
  it("applies a same-day handover without retaining the old assignment", () => {
    const rows = [
      header,
      "1999-03-01^2021-10-15^AZA^AZ^Alitalia^",
      "2021-10-15^^ITY^AZ^ITA Airways^",
    ].join("\n");
    expect([...currentAirlines(rows, "2021-10-14").keys()]).toEqual(["AZA"]);
    expect([...currentAirlines(rows, "2021-10-15").values()]).toEqual([
      { icao: "ITY", iata: "AZ", name: "ITA Airways" },
    ]);
  });
  it("accepts unbounded validity, numeric IATA codes, cargo and ICAO-only records", () => {
    const result = read(
      "^^AAL^AA^American Airlines^",
      "^^UBT^Z0^Norse Atlantic UK^P",
      "^^ATC^^Air Tanzania^C"
    );
    expect(result.get("UBT")?.iata).toBe("Z0");
    expect(result.get("AAL")?.iata).toBe("AA");
    expect(result.get("ATC")?.iata).toBe("");
  });
  it("excludes non-carriers and missing ICAOs", () => {
    expect(
      read("^^AGT^1A^Amadeus^G", "^^EUK^9F^Eurostar^R", "^^AAA^AA^Travel^T", "^^^H3^Harbour Air^")
        .size
    ).toBe(0);
  });
  it("preserves ambiguous airlines by ICAO and selects dated codes independent of row order", () => {
    const rows = [
      "^^AXK^XU^African Express Airways^P",
      "2026-03-12^^XUM^XU^SUM Air^",
      "^^EJA^1I^Netjets Aviation^",
      "^^NJE^1I^Netjets Europe^",
    ];
    for (const records of [rows, [...rows].reverse()]) {
      const result = read(...records);
      expect(result.get("XUM")?.iata).toBe("XU");
      for (const code of ["AXK", "NJE", "EJA"]) expect(result.get(code)?.iata).toBe("");
    }
  });
  it("routes a shared airline code to the explicit passenger operation", () => {
    const result = read("1977-01-01^^GEC^LH^Lufthansa Cargo^C", "1955-01-01^^DLH^LH^Lufthansa^P");
    expect(result.get("DLH")?.iata).toBe("LH");
    expect(result.get("GEC")?.iata).toBe("");
  });
  it("rejects a duplicated current ICAO", () => {
    expect(() => read("^^XYZ^AA^One^", "^^XYZ^BB^Two^")).toThrow("XYZ");
  });
  it.each([
    "^^X9Z^AA^Bad^",
    "^^ABC^AB1^Bad^",
    "2025-02-29^^ABC^AB^Bad^",
    "^^ABC^AB^^",
  ])("rejects invalid assignment %s", (row) => {
    expect(() => read(row)).toThrow();
  });
  it("rejects malformed dates and missing source fields", () => {
    expect(() => currentAirlines(header, "2026-2-9")).toThrow();
    expect(() => currentAirlines("wrong^fields\na^b", "2026-12-15")).toThrow();
  });
});

it("blocks ambiguous and non-airline aliases but leaves retired codes available", () => {
  const { blocked } = airlineAssignments(
    [
      header,
      "^^AAA^XZ^Unknown^",
      "^^BBB^XZ^Other^",
      "^^AGT^1A^Amadeus^G",
      "^2010-01-01^CCC^XX^Closed^",
    ].join("\n"),
    "2026-12-15"
  );
  expect(blocked).toEqual(new Set(["XZ", "1A"]));
});
