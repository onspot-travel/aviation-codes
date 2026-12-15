import { describe, expect, it } from "vitest";
import { parseDesignators } from "../scripts/airline-faa.js";

function row(...values: string[]) {
  return `<tr class="row">${values.map((value) => `<td class="entry"><p class="p">${value}</p></td>`).join("\n")}</tr>`;
}

describe("FAA chapter 3 section 3 designators", () => {
  it("retains the FAA assignment independently of commercial status or IATA codes", () => {
    const records = parseDesignators(
      `<table><tr><th>Code</th></tr>${row("MXY", "BREEZE AIRWAYS", "UNITED STATES", "MOXY")}${row("VXP", "TEM ENTERPRISES D\\B\\A AVELO AIRLINES", "UNITED STATES", "AVELO")}</table>`
    );
    expect(records.get("MXY")).toEqual({ name: "BREEZE AIRWAYS", country: "US", callsign: "MOXY" });
    expect(records.get("VXP")).toEqual({
      name: "TEM ENTERPRISES D\\B\\A AVELO AIRLINES",
      country: "US",
      callsign: "AVELO",
    });
  });
  it("preserves unknown fields, operators and escaped names without guessing", () => {
    const records = parseDesignators(
      row("AAA", " AVICON AVIATION  CONSULTANTS &amp; AGENTS ", "PAKISTAN", "") +
        row("IAT", "INTERNATIONAL AIR TRANSPORT ASSOCIATION (IATA)", "", "")
    );
    expect(records.get("AAA")).toEqual({
      name: "AVICON AVIATION CONSULTANTS & AGENTS",
      country: "PK",
      callsign: "",
    });
    expect(records.get("IAT")).toEqual({
      name: "INTERNATIONAL AIR TRANSPORT ASSOCIATION (IATA)",
      country: "",
      callsign: "",
    });
  });
  it.each([
    ["VIET NAM", "VN"],
    ["CABO VERDE", "CV"],
    ["REPUBLIC OF MOLDOVA", "MD"],
    ["IRAN (ISLAMIC REPUBLIC OF)", "IR"],
    ["DEMOCRATIC PEOPLE'S REPUBLIC OF KOREA", "KP"],
    ["UNIDENTIFIED", ""],
  ])("normalizes %s to %s", (country, iso) => {
    expect(parseDesignators(row("ABC", "OPERATOR", country, "")).get("ABC")?.country).toBe(iso);
  });
  it.each([
    ["error page", "<html>Unavailable</html>"],
    ["missing field", row("MXY", "BREEZE AIRWAYS", "UNITED STATES")],
    ["missing name", row("MXY", "", "UNITED STATES", "MOXY")],
    ["malformed code", row("3AB", "OPERATOR", "INDIA", "")],
    ["duplicate", row("SWR", "ONE", "SWITZERLAND", "") + row("SWR", "TWO", "SWITZERLAND", "")],
  ])("rejects %s instead of silently losing records", (_, html) => {
    expect(() => parseDesignators(html)).toThrow(/FAA/);
  });
});
