"""python3 scripts/refresh-faa.py [YYYY-MM-DD] then pnpm build:data.

The optional date selects the 28-day NASR cycle effective on that date.
"""
import argparse
import csv
import hashlib
import io
import json
import os
import subprocess
import sys
import tempfile
import zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.request import urlopen

ANCHOR = date(2026, 11, 26)
CYCLE = timedelta(days=28)
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
MAX_BYTES = 64 * 1024 * 1024
OUTPUTS = ("src/data/faa.json", "src/data/faa-ids.json", "src/data/icao-ids.json",
           "scripts/faa-source.json")


def cycle_for(day):
    return day - (day - ANCHOR) % CYCLE


def url_for(cycle):
    stamp = f"{cycle.day:02d}_{MONTHS[cycle.month - 1]}_{cycle.year}"
    return f"https://nfdc.faa.gov/webContent/28DaySub/extra/{stamp}_APT_CSV.zip"


def refresh(root, cycle, payload):
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        matches = [info for info in archive.infolist() if info.filename == "APT_BASE.csv"]
        if len(matches) != 1 or matches[0].file_size > MAX_BYTES:
            raise ValueError("Expected exactly one bounded APT_BASE.csv")
        body = archive.read(matches[0])
    rows = csv.DictReader(io.StringIO(body.decode("latin1"), newline=""))
    if {row["EFF_DATE"] for row in rows} != {cycle.strftime("%Y/%m/%d")}:
        raise ValueError(f"FAA effective date mismatch, expected {cycle}")

    metadata = {"effectiveDate": cycle.isoformat(), "url": url_for(cycle),
                "sha256": hashlib.sha256(payload).hexdigest()}
    manifest = root / "scripts/faa-source.json"
    if manifest.is_file():
        prior = json.loads(manifest.read_text())
        if prior["effectiveDate"] == cycle.isoformat() and prior["sha256"] != metadata["sha256"]:
            raise ValueError(f"FAA archive digest changed for {cycle}. Review before updating.")

    # Build on the same filesystem. Don't expose a partial or failed generation.
    with tempfile.TemporaryDirectory(dir=root) as temp:
        stage = Path(temp)
        (stage / "src/data").mkdir(parents=True)
        (stage / "scripts").mkdir()
        (stage / "APT_BASE.csv").write_bytes(body)
        subprocess.run(
            [sys.executable, "-E", str(root / "scripts/build-faa-airports.py"), "APT_BASE.csv"],
            cwd=stage, check=True, env={**os.environ, "NODE_PATH": str(root / "node_modules")},
        )
        (stage / "scripts/faa-source.json").write_text(json.dumps(metadata, indent=2) + "\n")
        for path in OUTPUTS:
            json.loads((stage / path).read_text())
        installed = []
        try:
            for path in OUTPUTS:
                target = root / path
                backup = stage / target.name
                if target.exists():
                    backup.hardlink_to(target)
                (stage / path).replace(target)
                installed.append((target, backup))
        except OSError:
            for target, backup in reversed(installed):
                if backup.exists():
                    backup.replace(target)
                else:
                    target.unlink()
            raise
    print(json.dumps(metadata))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("day", nargs="?", type=date.fromisoformat,
                        default=datetime.now(timezone.utc).date())
    effective = cycle_for(parser.parse_args().day)
    with urlopen(url_for(effective), timeout=60) as response:
        content = response.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise ValueError("FAA archive exceeds expected size")
    refresh(Path(__file__).resolve().parents[1], effective, content)
