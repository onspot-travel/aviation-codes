"""Build the FAA snapshot from APT_BASE.csv in the Nov 26, 2026 NASR cycle.

https://nfdc.faa.gov/webContent/28DaySub/extra/26_Nov_2026_APT_CSV.zip
Run with the extracted CSV path and geo-tz@8.1.11 available via NODE_PATH.
Time zones derived from timezone-boundary-builder and OpenStreetMap contributors
(ODbL 1.0, https://www.openstreetmap.org/copyright).
"""
import csv
import json
from pathlib import Path
import re
import subprocess
import sys

rows = {}
with open(sys.argv[1], encoding="latin1", newline="") as source:
    for row in csv.DictReader(source):
        if row["COUNTRY_CODE"] not in ("US", "PR") or row["ARPT_STATUS"] == "CP":
            continue
        lid = row["ARPT_ID"]
        assert re.fullmatch("[A-Z0-9]{3,4}", lid) and lid not in rows
        name = row["ARPT_NAME"].title().replace(" Fld", " Field")
        name = re.sub(r"'S\b", "'s", name)
        state = row["STATE_CODE"]
        country = state if state in ("PR", "VI", "GU", "MP", "AS") else row["COUNTRY_CODE"]
        if state in ("XL", "QM", "QW"):
            country = "UM"
        rows[lid] = [row["ICAO_ID"], name, re.sub(r"'S\b", "'s", row["CITY"].title()), float(row["LAT_DECIMAL"]),
                     float(row["LONG_DECIMAL"]), float(row["ELEV"]), country]
zones = subprocess.check_output(["node", "-e", """
const {find} = require("geo-tz/all");
const rows = JSON.parse(require("fs").readFileSync(0, "utf8"));
console.log(JSON.stringify(rows.map(([, , , lat, lng]) => {
  const zones = find(lat, lng);
  if (zones.length !== 1) throw new Error("Ambiguous time zone at " + lat + "," + lng);
  return zones[0];
})));
"""], input=json.dumps(list(rows.values())), text=True)
for row, zone in zip(rows.values(), json.loads(zones), strict=True):
    country = row.pop()
    row.append(zone)
    if country != "US":
        row.append(country)
assert len(rows) > 19000
with Path("src/data/faa.json").open("w") as output:
    output.write("[\n")
    output.write(",\n".join(json.dumps([lid, *rows[lid]], separators=(",", ":")) for lid in sorted(rows)))
    output.write("\n]\n")

for key, codes in [("faa", sorted(rows)), ("icao", sorted(row[0] for row in rows.values() if row[0]))]:
    Path(f"src/data/{key}-ids.json").write_text(json.dumps(codes,separators=(",",":"))+"\n")
