import { describe, expect, it } from "vitest";
import { processAirports } from "../scripts/airport-source.js";

const header =
  "type,icao_code,iata_code,name,municipality,iso_country,latitude_deg,longitude_deg,elevation_ft,ident,gps_code,local_code";
const airport =
  'large_airport,VANM,NMI,"Navi Mumbai, ""International""",Navi Mumbai,IN,18.98,73.07,30,IN-0276,VANM,';
const zone = () => "Asia/Kolkata";
const csv = (...rows: string[]) => [header, ...rows].join("\r\n");

describe("OurAirports import", () => {
  it("retains quotes, Unicode, coordinates and shared IATA/ICAO identity", () => {
    const data = processAirports(csv(airport.replace("Navi Mumbai,", "Mumbaī,")), (lat, lon) => {
      expect([lat, lon]).toEqual([18.98, 73.07]);
      return zone();
    });
    const [nmi] = Object.values(data.byIata);
    expect(nmi).toEqual({
      name: 'Mumbaī, "International"',
      city: "Navi Mumbai",
      country: "IN",
      iata: "NMI",
      icao: "VANM",
      latitude: 18.98,
      longitude: 73.07,
      elevation: 30,
      timezone: zone(),
    });
    expect(Object.values(data.byIcao)[0]).toBe(nmi);
  });

  it("excludes closed records, local IDs and GPS aliases even if they resemble ICAOs", () => {
    const data = processAirports(
      csv(
        airport.replace("large_airport", "closed"),
        "small_airport,,,John Lane Field,Lebanon,US,39.462,-84.25,898,I68,KI68,I68",
        "small_airport,,NMI,Test,,IN,0,0,,ABCD,ABCD,VANM",
        "medium_airport,VANM,,Test,,IN,-1.5,23,-20,IN-2,,"
      ),
      zone
    );
    expect([...data.icaoSet]).toEqual(["VANM"]);
    expect([...data.iataSet]).toEqual(["NMI"]);
    // The legacy numeric elevation field uses zero when the source has no measurement.
    expect(Object.values(data.byIata)[0]).toMatchObject({ icao: "", city: "", elevation: 0 });
    expect(Object.values(data.byIcao)[0]).toMatchObject({ iata: "", elevation: -20 });
  });

  it.each(["VANM", "NMI"])("rejects duplicate active %s codes", (code) => {
    const second =
      code === "VANM" ? airport.replace("NMI", "AAA") : airport.replace("VANM", "AAAA");
    expect(() => processAirports(csv(airport, second), zone)).toThrow(code);
  });

  it.each([
    ["icao_code", "gps_code"],
    ["NMI", "NM1"],
    ["VANM", "IN-2"],
    ["18.98", ""],
    ["18.98", "-91"],
    ["73.07", "181"],
    ["18.98", "18x"],
    [",30,", ",bad,"],
    [",IN,", ",India,"],
    ["large_airport", ""],
  ])("fails the build on invalid %s (%s)", (from, to) => {
    expect(() => processAirports(csv(airport).replace(from, to), zone)).toThrow();
  });

  it("rejects a file with no active airport codes", () => {
    expect(() => processAirports(csv(airport.replace("large_airport", "closed")), zone)).toThrow();
  });
  it("rejects unusable time zones", () => {
    expect(() => processAirports(csv(airport), () => "Planet/Nowhere")).toThrow();
  });
});

it("requires corroborated GPS aliases and excludes closures, moves, reassignments and US guesses", () => {
  const prior = new Map([
    ["TEST", { country: "IN", latitude: 18.98, longitude: 73.07 }],
    ["KZZZ", { country: "US", latitude: 18.98, longitude: 73.07 }],
  ]);
  const field = "small_airport,,,Test,,IN,18.98,73.07,100,TEST,TEST,";
  expect(processAirports(csv(airport, field), zone, prior).byIcao.TEST?.name).toBe("Test");
  for (const other of [
    field.replace("small_airport", "closed"),
    field.replace("18.98", "19.98"),
    field.replace(",IN,", ",AU,"),
    field.replace(",,,Test", ",ABCD,,Test"),
    field.replaceAll("TEST", "KZZZ").replace(",IN,", ",US,"),
  ]) {
    const { icaoSet } = processAirports(csv(airport, other), zone, prior);
    expect(icaoSet.has("TEST")).toBe(false);
    expect(icaoSet.has("KZZZ")).toBe(false);
  }
});
