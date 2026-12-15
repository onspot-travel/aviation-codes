import lids from "./data/faa-ids.json";
import icaos from "./data/icao-ids.json";

const identifiers = new Set(lids);
export const faaIcao = new Set(icaos);
export const faaCodes = {
  isFormat: (code: string) => /^[a-z0-9]{3,4}$/i.test(code),
  is: (code: string) => identifiers.has(code.toUpperCase()),
};
