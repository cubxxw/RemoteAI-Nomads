"""Derive a three-band calendar from the original public ERA5 collection.

Offline by default. --fetch fills missing local files using published source
URLs only. Never mix a changed reanalysis with the reviewed monthly figures.
"""
import argparse
import datetime as dt
import gzip
import json
import math
import statistics
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SLUGS = """chiang-mai da-nang phuket ubud bangkok penang kuala-lumpur hanoi
xiamen shenzhen kunming dali wanning quanzhou chiang-rai da-lat""".split()
START = dt.date(2023, 1, 1)
DATES = [(START + dt.timedelta(days=i)).isoformat() for i in range(1096)]


def aggregate(city, raw, url):
    daily = raw["daily"]
    assert raw["utc_offset_seconds"] == 0 and daily["time"] == DATES
    assert raw["daily_units"]["precipitation_sum"] == "mm"
    assert city["climateModels"] == ["ERA5"] and len(city["months"]) == 12
    rain = daily["precipitation_sum"]
    temps = daily["temperature_2m_mean"]
    highs = daily["temperature_2m_max"]
    for series in [rain, temps, highs]:
        assert len(series) == len(DATES) and all(math.isfinite(x) for x in series)
    assert min(rain) >= 0
    months = []
    for m, ref in enumerate(city["months"], 1):
        ids = [i for i, day in enumerate(DATES) if int(day[5:7]) == m]
        means = [statistics.mean(series[i] for i in ids) for series in [temps, highs]]
        values = [*means, sum(rain[i] for i in ids) / 3]
        for key, value in zip(["meanC", "highC", "rainMm"], values):
            assert ref["month"] == m and abs(ref[key] - value) < .005001, (city["slug"], m, key, value)
        bands = ["".join("2" if rain[i] >= 10 else "1" if rain[i] >= 1 else "0"
                         for i in ids if DATES[i].startswith(str(y))) for y in range(2023, 2026)]
        months.append(dict(mean=ref["meanC"], high=ref["highC"], mm=ref["rainMm"], days=bands))
    return dict(name=city["name"].split("（")[0], source=url, months=months)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    catalog = {c["slug"]: c for c in json.loads((ROOT / "public/published-pages/rankings.json").read_text())}
    seed = json.loads(gzip.decompress((ROOT / "data/public-catalog.json.gz").read_bytes()))
    sources = next(t["rows"] for t in seed["tables"] if t["name"] == "sources")
    cache = ROOT / ".data/ranking/climate"
    out = {}
    for slug in SLUGS:
        city = catalog[slug]
        url = "https://archive-api.open-meteo.com/v1/archive?" + urllib.parse.urlencode(dict(
            latitude=city["lat"], longitude=city["lon"], start_date=DATES[0], end_date=DATES[-1],
            daily="temperature_2m_mean,temperature_2m_max,precipitation_sum", models="era5", timezone="UTC"))
        assert any(row[1] == url for row in sources), slug
        path = cache / (slug + ".json")
        if not path.exists() and args.fetch:
            cache.mkdir(parents=True, exist_ok=True)
            with urllib.request.urlopen(url, timeout=30) as response:
                payload = response.read()
            aggregate(city, json.loads(payload), url)
            path.write_bytes(payload)
        out[slug] = aggregate(city, json.loads(path.read_bytes()), url)
    target = ROOT / "data/rain-calendar.json"
    # One independent record per line keeps changes to each city reviewable.
    result = "{\n" + ",\n".join('  "' + k + '": ' + json.dumps(v, ensure_ascii=False, separators=(",", ":"))
                               for k, v in out.items()) + "\n}\n"
    if args.check:
        assert target.read_text() == result
    else:
        target.write_text(result)
    print(f"{len(out) * len(DATES):,} UTC days, {len(out) * 12} months verified")


if __name__ == "__main__":
    main()
