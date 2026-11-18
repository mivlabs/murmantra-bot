"""Эталон для packages/core/src/natal: высшие планеты, средний лунный узел, дома Плацида
(и Порфирия за полярным кругом). Только для генерации тестов, Swiss Ephemeris в продукт
не попадает. Запуск как у generate.py (см. README.md).
"""

from __future__ import annotations

import json
from pathlib import Path

import swisseph as swe

from generate import CITIES, FLAGS, jd_ut, parse_moment, r

BODIES = {
    "sun": swe.SUN,
    "moon": swe.MOON,
    "mercury": swe.MERCURY,
    "venus": swe.VENUS,
    "mars": swe.MARS,
    "jupiter": swe.JUPITER,
    "saturn": swe.SATURN,
    "uranus": swe.URANUS,
    "neptune": swe.NEPTUNE,
    "pluto": swe.PLUTO,
    "node": swe.MEAN_NODE,
}

MOMENTS = [
    ("msk-1985-06", "moscow", "1985-06-12T06:40:00Z"),
    ("spb-1991-07", "spb", "1991-07-02T21:10:00Z"),
    ("nsk-1993-11", "novosibirsk", "1993-11-20T03:45:00Z"),
    ("ala-1995-01", "almaty", "1995-01-08T14:00:00Z"),
    ("min-1997-06", "minsk", "1997-06-21T00:00:00Z"),
    ("sgp-1999-08", "singapore", "1999-08-11T11:03:00Z"),
    ("msk-2001-09", "moscow", "2001-09-30T17:20:00Z"),
    ("spb-2004-05", "spb", "2004-05-05T05:05:00Z"),
    ("nsk-2006-12", "novosibirsk", "2006-12-31T23:59:00Z"),
    ("msk-2015-07", "moscow", "2015-07-25T13:00:00Z"),
    ("bue-2016-01", "buenos_aires", "2016-01-15T23:00:00Z"),
    ("syd-2022-10", "sydney", "2022-10-02T07:30:00Z"),
    ("msk-1962-02", "moscow", "1962-02-05T01:15:00Z"),
    ("mur-2000-01", "murmansk", "2000-01-01T12:00:00Z"),
    ("mur-1978-08", "murmansk", "1978-08-14T19:30:00Z"),
]


def build(fid: str, city: str, spec: str) -> dict:
    dt = parse_moment(spec)
    lat, lon = CITIES[city]
    jd = jd_ut(dt)
    planets = {}
    for name, body in BODIES.items():
        (plon, _plat, _dist, slon, _slat, _sdist), _f = swe.calc_ut(jd, body, FLAGS)[:2]
        planets[name] = {"lon": r(plon), "speed": r(slon), "retrograde": slon < 0}
    system = b"O" if abs(lat) > 66 else b"P"
    cusps, ascmc = swe.houses_ex(jd, lat, lon, system, swe.FLG_MOSEPH)
    cusps = list(cusps)
    if len(cusps) == 13:
        cusps = cusps[1:]
    return {
        "id": fid,
        "city": city,
        "dateUtc": dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "lat": lat,
        "lon": lon,
        "houseSystem": "porphyry" if system == b"O" else "placidus",
        "asc": r(ascmc[0]),
        "mc": r(ascmc[1]),
        "cusps": [r(c) for c in cusps],
        "planets": planets,
    }


def main() -> None:
    out = Path(__file__).resolve().parents[2] / "packages/core/src/natal/__fixtures__/natal.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "source": f"Swiss Ephemeris {swe.version} (pysweph, Moshier), houses 'P' (Placidus), 'O' (Porphyry) above 66°, mean node",
        "charts": [build(*m) for m in MOMENTS],
    }
    out.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(data['charts'])} charts -> {out}")


if __name__ == "__main__":
    main()
