import { bench, describe } from "vitest";
import { airport } from "../src/airports.js";

describe("Airport validation and lookup", () => {
  bench("IATA hit", () => {
    airport.iata.is("LAX");
  });

  bench("IATA miss", () => {
    airport.iata.is("---");
  });

  bench("ICAO hit", () => {
    airport.icao.is("KLAX");
  });

  bench("Parse IATA", () => {
    airport.iata.parse("JFK");
  });

  bench("Get by IATA", () => {
    airport.iata.get("SFO");
  });

  bench("Get by ICAO", () => {
    airport.icao.get("EGLL");
  });

  bench("Get by FAA location identifier", () => {
    airport.faa.get("I68");
  });

  bench("Search by city", () => {
    airport.search("New York", { limit: 5 });
  });

  bench("Search by partial name", () => {
    airport.search("International", { limit: 10 });
  });
});
