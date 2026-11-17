"""Генератор эталонных фикстур для packages/core/src/astro.

Только для генерации тестов: Swiss Ephemeris (AGPL) в продукт не попадает.
Запуск и установка: см. README.md рядом.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import swisseph as swe

FLAGS = swe.FLG_MOSEPH | swe.FLG_SPEED  # видимые геоцентрические, эклиптика и равноденствие даты

PLANETS = {
    "sun": swe.SUN,
    "moon": swe.MOON,
    "mercury": swe.MERCURY,
    "venus": swe.VENUS,
    "mars": swe.MARS,
    "jupiter": swe.JUPITER,
    "saturn": swe.SATURN,
}

CITIES = {
    "moscow": (55.7558, 37.6173),
    "spb": (59.9343, 30.3351),
    "novosibirsk": (55.0084, 82.9357),
    "almaty": (43.2389, 76.8897),
    "minsk": (53.9006, 27.5590),
    "singapore": (1.3521, 103.8198),
    "murmansk": (68.9585, 33.0827),
    # Южное полушарие сверх списка из задачи: проверяем знаки в формулах домов.
    "buenos_aires": (-34.6037, -58.3816),
    "sydney": (-33.8688, 151.2093),
}

# (id, город, момент UTC). "moon_ingress:YYYY-MM-DD" = за 15 минут до первого
# входа Луны в новый знак после полуночи этой даты.
MOMENTS = [
    ("msk-1990-03", "moscow", "1990-03-15T09:30:00Z"),
    ("spb-1991-07", "spb", "1991-07-02T21:10:00Z"),
    ("nsk-1993-11", "novosibirsk", "1993-11-20T03:45:00Z"),
    ("ala-1995-01", "almaty", "1995-01-08T14:00:00Z"),
    ("min-1997-06", "minsk", "1997-06-21T00:00:00Z"),
    ("sgp-1999-08", "singapore", "1999-08-11T11:03:00Z"),
    ("mur-2000-01", "murmansk", "2000-01-01T12:00:00Z"),
    ("msk-2001-09", "moscow", "2001-09-30T17:20:00Z"),
    ("spb-2004-05", "spb", "2004-05-05T05:05:00Z"),
    ("nsk-2006-12", "novosibirsk", "2006-12-31T23:59:00Z"),
    ("ala-2008-04", "almaty", "2008-04-17T08:15:00Z"),
    ("min-2010-10", "minsk", "2010-10-10T10:10:00Z"),
    ("sgp-2012-02", "singapore", "2012-02-29T16:40:00Z"),
    ("mur-2013-06", "murmansk", "2013-06-21T22:00:00Z"),
    ("msk-2015-07", "moscow", "2015-07-25T13:00:00Z"),
    ("spb-2017-03", "spb", "2017-03-20T10:29:00Z"),
    ("nsk-2018-08", "novosibirsk", "2018-08-01T06:30:00Z"),
    ("ala-2019-11", "almaty", "2019-11-11T19:00:00Z"),
    ("min-2020-12", "minsk", "2020-12-21T18:20:00Z"),
    # Ретроградный Меркурий (проверяется ниже).
    ("msk-2023-05-mercury-rx", "moscow", "2023-05-01T12:00:00Z"),
    ("sgp-2024-08-mercury-rx", "singapore", "2024-08-15T04:00:00Z"),
    ("spb-2025-11-mercury-rx", "spb", "2025-11-18T20:00:00Z"),
    # Луна перед сменой знака.
    ("msk-2024-moon-ingress", "moscow", "moon_ingress:2024-03-10"),
    ("ala-2026-moon-ingress", "almaty", "moon_ingress:2026-11-10"),
    ("msk-2026-11", "moscow", "2026-11-10T12:00:00Z"),
    ("nsk-2027-04", "novosibirsk", "2027-04-04T02:22:00Z"),
    ("min-2028-09", "minsk", "2028-09-14T09:00:00Z"),
    ("mur-2029-03", "murmansk", "2029-03-03T03:03:00Z"),
    ("sgp-2030-06", "singapore", "2030-06-01T00:30:00Z"),
    ("ala-2030-12", "almaty", "2030-12-25T15:45:00Z"),
    ("bue-2016-01", "buenos_aires", "2016-01-15T23:00:00Z"),
    ("syd-2022-10", "sydney", "2022-10-02T07:30:00Z"),
]

MERCURY_RX = {m[0] for m in MOMENTS if "mercury-rx" in m[0]}
MOON_INGRESS = {m[0] for m in MOMENTS if m[2].startswith("moon_ingress:")}


def jd_ut(dt: datetime) -> float:
    hours = dt.hour + dt.minute / 60 + dt.second / 3600 + dt.microsecond / 3.6e9
    return swe.julday(dt.year, dt.month, dt.day, hours, swe.GREG_CAL)


def moon_lon(dt: datetime) -> float:
    return swe.calc_ut(jd_ut(dt), swe.MOON, FLAGS)[0][0]


def moon_ingress_minus_15(day: str) -> datetime:
    start = datetime.fromisoformat(day).replace(tzinfo=timezone.utc)
    sign0 = int(moon_lon(start) // 30)
    lo = start
    hi = start
    while int(moon_lon(hi) // 30) == sign0:
        lo = hi
        hi = hi + timedelta(hours=1)
    for _ in range(40):
        mid = lo + (hi - lo) / 2
        if int(moon_lon(mid) // 30) == sign0:
            lo = mid
        else:
            hi = mid
    return (hi - timedelta(minutes=15)).replace(microsecond=0)


def parse_moment(spec: str) -> datetime:
    if spec.startswith("moon_ingress:"):
        return moon_ingress_minus_15(spec.split(":", 1)[1])
    return datetime.fromisoformat(spec.replace("Z", "+00:00"))


def r(x: float, nd: int = 6) -> float:
    return round(x, nd)


def build(fid: str, city: str, spec: str) -> dict:
    dt = parse_moment(spec)
    lat, lon = CITIES[city]
    jd = jd_ut(dt)
    planets = {}
    for name, body in PLANETS.items():
        (plon, plat, _dist, slon, _slat, _sdist), _flag, _err = swe.calc_ut(jd, body, FLAGS)
        planets[name] = {
            "lon": r(plon),
            "lat": r(plat),
            "speed": r(slon),
            "retrograde": slon < 0,
        }
    cusps, ascmc = swe.houses_ex(jd, lat, lon, b"R", swe.FLG_MOSEPH)
    cusps = list(cusps)
    if len(cusps) == 13:  # новые сборки отдают cusps[0] = 0
        cusps = cusps[1:]
    nut = swe.calc_ut(jd, swe.ECL_NUT, swe.FLG_MOSEPH)[0]
    if fid in MERCURY_RX and not planets["mercury"]["retrograde"]:
        sys.exit(f"{fid}: Меркурий не ретроградный, поправь момент")
    if fid in MOON_INGRESS:
        to_next = 30 - planets["moon"]["lon"] % 30
        if to_next > 0.5:
            sys.exit(f"{fid}: Луна далеко от смены знака ({to_next:.3f}°)")
    return {
        "id": fid,
        "city": city,
        "dateUtc": dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "lat": lat,
        "lon": lon,
        "trueObliquity": r(nut[0]),
        "armc": r(ascmc[2]),
        "asc": r(ascmc[0]),
        "mc": r(ascmc[1]),
        "cusps": [r(c) for c in cusps],
        "planets": planets,
    }


def main() -> None:
    out = Path(__file__).resolve().parents[2] / "packages/core/src/astro/__fixtures__/charts.json"
    data = {
        "source": f"Swiss Ephemeris {swe.version} (pysweph, Moshier), houses 'R' (Regiomontanus)",
        "charts": [build(*m) for m in MOMENTS],
    }
    out.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(data['charts'])} charts -> {out}")


if __name__ == "__main__":
    main()
