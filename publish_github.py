#!/usr/bin/env python3
"""
Export Snowy's merged static JSON snapshot for GitHub Pages (static/data/site_data.json)
and optionally commit & push updates to GitHub.
"""

import argparse
import json
import math
import subprocess
from pathlib import Path

import server

BASE_DIR = Path(__file__).resolve().parent
STATIC_DATA_DIR = BASE_DIR / "static" / "data"
SITE_DATA_PATH = STATIC_DATA_DIR / "site_data.json"
NOJEKYLL_PATH = BASE_DIR / "static" / ".nojekyll"

HOME_LAT = 31.2442
HOME_LON = 121.5365
HOME_RADIUS_KM = 0.60
EXCLUDED_PKS_PATH = BASE_DIR / "data" / "excluded_pks.json"


def load_excluded_pks():
    if not EXCLUDED_PKS_PATH.exists():
        return set()
    try:
        return {int(x) for x in json.loads(EXCLUDED_PKS_PATH.read_text(encoding="utf-8"))}
    except Exception:
        return set()


def _haversine_km(lat1, lon1, lat2, lon2):
    if None in (lat1, lon1, lat2, lon2):
        return 9999.0
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _is_home_obj(obj):
    if not isinstance(obj, dict):
        return False
    cat = (obj.get("category") or "").lower()
    zh = obj.get("zh_place") or obj.get("zh") or ""
    en = obj.get("en_place") or obj.get("en") or ""
    if cat == "home" or "家" in zh or en.strip().lower() == "home" or "home" in en.strip().lower():
        return True
    lat, lon = obj.get("lat"), obj.get("lon")
    if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
        return _haversine_km(lat, lon, HOME_LAT, HOME_LON) <= HOME_RADIUS_KM
    return False


def sanitize_home_privacy(payload):
    """Strip exact home GPS coordinates and excluded photo PKs across stats, daily_feed, and outings."""
    excluded = load_excluded_pks()
    stats = payload.get("stats") or {}
    for sp in stats.get("territory_spots", []):
        if _is_home_obj(sp):
            sp["zh"] = "Home"
            sp["en"] = "Home"
            sp["lat"] = None
            sp["lon"] = None

    feed = payload.get("daily_feed") or {}
    for entry in feed.get("entries", []):
        entry["locations_visited"] = [
            loc for loc in entry.get("locations_visited", []) if not _is_home_obj(loc)
        ]
        if _is_home_obj(entry) or not entry.get("is_outing"):
            entry["lat"] = None
            entry["lon"] = None
            entry["has_gps"] = False
        if excluded:
            entry["photos"] = [p for p in entry.get("photos", []) if p.get("pk") not in excluded]
        for p in entry.get("photos", []):
            if _is_home_obj(p):
                p["zh_place"] = "Home"
                p["lat"] = None
                p["lon"] = None
                p["has_gps"] = False

    for o in payload.get("outings", []):
        if excluded and o.get("photos"):
            o["photos"] = [p for p in o["photos"] if p.get("pk") not in excluded]
        if _is_home_obj(o):
            o["zh_place"] = "Home"
            o["en_place"] = "Home"
            o["lat"] = None
            o["lon"] = None

    # Double-check Wrapped section strips any accidental home label/coordinates
    wrapped = payload.get("wrapped") or {}
    for period in (wrapped.get("years") or {}).values():
        turf = period.get("turf") or {}
        if turf.get("top_spots"):
            turf["top_spots"] = [sp for sp in turf["top_spots"] if not _is_home_obj({"zh_place": sp.get("name", ""), "en_place": sp.get("name", "")})]

    return payload


def export_static_snapshot():
    payload = sanitize_home_privacy(server.build_payload())
    STATIC_DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = SITE_DATA_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(SITE_DATA_PATH)
    NOJEKYLL_PATH.touch(exist_ok=True)
    size_kb = SITE_DATA_PATH.stat().st_size / 1024.0
    print(f"Exported {SITE_DATA_PATH} ({size_kb:.1f} KB)")
    return payload


def main():
    parser = argparse.ArgumentParser(description="Export static Snowy site data and optionally push to GitHub Pages")
    parser.add_argument("--push", action="store_true", help="Git add, commit, and push to origin main")
    parser.add_argument("-m", "--message", default="Update Snowy photos and journal data", help="Commit message")
    args = parser.parse_args()

    export_static_snapshot()

    if args.push:
        subprocess.run(["git", "-C", str(BASE_DIR), "add", "-A"], check=True)
        diff = subprocess.run(["git", "-C", str(BASE_DIR), "diff", "--cached", "--quiet"])
        if diff.returncode == 0:
            print("No changes to commit.")
            return
        subprocess.run(["git", "-C", str(BASE_DIR), "commit", "-m", args.message], check=True)
        subprocess.run(["git", "-C", str(BASE_DIR), "push", "origin", "main"], check=True)
        print("Pushed to GitHub! GitHub Actions will update https://yana108.github.io/snowy/ shortly.")


if __name__ == "__main__":
    main()
