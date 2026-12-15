import { describe, expect, it, vi } from "vitest";
import { catalog } from "../src/catalog.js";
import { airline, airport } from "../src/index.js";
import * as validate from "../src/validate.js";

describe("packed lookup tables", () => {
  it("decodes only matching lookups and stops scanning at the result limit", () => {
    const first = JSON.stringify(["São ✈️\n🛬"]);
    const second = JSON.stringify(["Next"]);
    const decode = vi.fn(([name]: [string]) => ({ name }));
    const index = catalog(
      JSON.stringify({ ZZZ: 0, AAA: first.length + 1 }),
      `${first}\n${second}\n`,
      decode
    );
    expect(index.is("zzz")).toBe(true);
    expect(index.get("???")).toBeUndefined();
    expect(index.count()).toBe(2);
    const codes = index.codes();
    codes.pop();
    expect(index.codes()).toEqual(["AAA", "ZZZ"]);
    expect(index.search(0, () => true)).toEqual([]);
    expect(decode).not.toHaveBeenCalled();
    expect(index.search(1, () => true)).toEqual([{ name: "São ✈️\n🛬" }]);
    expect(index.get("zzz")).toBe(index.get("ZZZ"));
    expect(decode).toHaveBeenCalledTimes(1);
    expect(index.get("aaa")).toEqual({ name: "Next" });
    expect(index.search(10, () => true)).toHaveLength(2);
    expect(decode).toHaveBeenCalledTimes(2);
  });

  it("resolves every published IATA and ICAO identifier in both entrypoints", () => {
    for (const kind of ["airport", "airline"] as const) {
      const entity = kind === "airport" ? airport : airline;
      const validation = kind === "airport" ? validate.airport : validate.airline;
      for (const field of ["iata", "icao"] as const) {
        const namespace = entity[field];
        const codes = namespace.codes();
        expect(new Set(codes).size).toBe(namespace.count());
        const invalid = codes.filter(
          (code) =>
            !namespace.is(code) ||
            !validation[field].is(code) ||
            namespace.get(code)?.[field].toUpperCase() !== code
        );
        expect(invalid).toEqual([]);
      }
    }
  });

  it("resolves every FAA identifier independently of global code collisions", () => {
    const codes = airport.faa.codes();
    expect(new Set(codes).size).toBe(airport.faa.count());
    expect(
      codes.filter(
        (code) => !airport.faa.is(code) || !validate.airport.faa.is(code) || !airport.faa.get(code)
      )
    ).toEqual([]);
  });
});
