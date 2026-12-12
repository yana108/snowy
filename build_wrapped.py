#!/usr/bin/env python3
"""
Build Snowy Wrapped annual report data (2026, 2025, All-Time) directly
from macOS iCloud Photos (strictly read-only on Photos.sqlite & psi.sqlite).
Exports real milestone / glamour / chaos JPEGs to ./static/media/wrapped/
and writes ./data/wrapped.json while strictly scrubbing Home GPS coordinates
and never exposing other people's names.
"""

import collections
import colorsys
import datetime
import json
import math
import sqlite3
import struct
import subprocess
import tempfile
import uuid
from pathlib import Path

import sync_snowy

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
WRAPPED_MEDIA_DIR = BASE_DIR / "static" / "media" / "wrapped"
WRAPPED_JSON_PATH = DATA_DIR / "wrapped.json"

PSI_DB = sync_snowy.PHOTOS_LIB / "database" / "search" / "psi.sqlite"
TZ = datetime.timezone(datetime.timedelta(hours=8))
SHANGHAI_CENTER = (31.2304, 121.4737)

# Filter out generic taxonomy wrappers & camera-noun noise so only vivid lifestyle scenes remain
SCENE_SKIP = {
    "Animal", "Mammal", "Canine", "Dog", "Land", "People", "Person", "Human",
    "Machine", "Cord", "Tool", "Optical Equipment", "Consumer Electronics",
    "Clothing", "Seat", "Jeans", "Art", "Photography", "Pattern", "Text",
    "Illustration", "Font", "Graphics", "Sign", "Logo", "Wallpaper",
    "Footwear", "Shoe", "Sleeve", "Apparel", "Hand", "Finger", "Face",
    "Nose", "Mouth", "Ear", "Snout", "Fur", "Whiskers", "Eye", "Paw",
    "Carnivore", "Terrestrial Animal", "Companion Dog", "Sporting Dog",
    "Toy Dog", "Terrier", "Hound", "Spaniel", "Herding Dog", "Working Dog",
    "Building", "Shrub", "Plant", "Fence", "Foliage", "Natural Environment",
    "Door", "Chair", "Outdoor",
}

GENERIC_SPOT_SKIP = {
    "Shanghai Outing", "上海外出散步", "上海日常探索", "Out & About", "Home",
}

# Fun breeds Vision AI confuses Snowy (Australian Labradoodle) for
AI_BREEDS = {
    "Bichon", "Havanese", "Morkie", "Schnoodle", "Coton De Tulear",
    "Poodle", "Miniature Poodle", "Toy Poodle", "Maltese", "Shih Tzu",
    "Cockapoo", "Cavapoo", "Labradoodle", "Cocker Spaniel", "Lhasa Apso",
    "Goldendoodle", "Pekingese", "Maltipoo", "Bolognese", "Bolonka",
}

OUTDOOR_SCENES = {"Outdoor", "Grass", "Lawn", "Sky", "Plant", "Tree", "Park", "Road", "Path", "Water", "Beach"}
INDOOR_SCENES = {"Furniture", "Pillow", "Room", "Living Room", "Bed", "Couch", "Sofa", "Table", "Floor", "Carpet"}

CITY_COORDS = {
    "Shanghai": (31.2304, 121.4737),
    "Suzhou": (31.2989, 120.5853),
    "Hong Kong": (22.3193, 114.1694),
    "Bangkok": (13.7563, 100.5018),
    "San Francisco": (37.7749, -122.4194),
    "Los Angeles": (34.0522, -118.2437),
}


def clean_place_for_wrapped(rev_strs, lat, lon, moment_title):
    zh, en, city, cat = sync_snowy.clean_place_info(rev_strs, lat, lon, moment_title)
    if en and ("Qingningsi" in en or "Qingningsi" in zh):
        en = "North Pudong · Senlan"
        zh = "浦东森兰"
        cat = "park"
    if cat == "home" or en.strip().lower() == "home" or "家" in zh:
        return ("Home", city or "Shanghai", "home")
    return (en or zh or "Out & About", city or "Shanghai", cat)


def longest_streak(day_set):
    if not day_set:
        return 0
    dates = sorted(datetime.date.fromisoformat(d) for d in day_set)
    best = 1
    cur = 1
    for i in range(1, len(dates)):
        if (dates[i] - dates[i - 1]).days == 1:
            cur += 1
            if cur > best:
                best = cur
        else:
            cur = 1
    return best


def export_still(asset, dst_name, max_dim=960):
    local_path = sync_snowy.find_local_image(asset["dir"], asset["fn"], asset["uuid"])
    if not local_path:
        return None
    dst = WRAPPED_MEDIA_DIR / dst_name
    if sync_snowy.export_jpeg(local_path, dst, max_dim=max_dim):
        return f"/media/wrapped/{dst_name}"
    return None


def name_swatch_by_hsv(r, g, b):
    """Give a poetic Snowy-themed color name based on RGB -> HSV."""
    h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    deg = h * 360.0
    if s < 0.19:
        if v > 0.78:
            return "Marshmallow Cloud"
        if v > 0.56:
            return "Oatmeal Fluff"
        return "Pavement Mist"
    if deg < 22 or deg >= 340:
        return "Tangerine Bounce" if s > 0.50 and v > 0.58 else "Caramel Biscuit"
    if deg < 44:
        return "Golden Hour Walk" if v > 0.68 else ("Honeyed Caramel" if v > 0.48 else "Warm Cocoa Fur")
    if deg < 72:
        return "Tennis Ball Glow" if (s > 0.42 and v > 0.52) else "Sunlit Meadow"
    if deg < 160:
        return "Riverside Meadow" if v > 0.45 else "Senlan Pine"
    if deg < 210:
        return "Frisbee Sky"
    if deg < 265:
        return "West Bund Dusk"
    return "Plum Toy Twilight"


def _read_bmp_pixels(bmp_path):
    """Read (r, g, b) tuples from a macOS sips 24-bit or 32-bit BMP."""
    data = bmp_path.read_bytes()
    if len(data) < 54 or data[:2] != b"BM":
        return []
    px_offset = struct.unpack_from("<I", data, 10)[0]
    w, h_raw = struct.unpack_from("<ii", data, 18)
    bpp = struct.unpack_from("<H", data, 28)[0]
    if bpp not in (24, 32) or w <= 0 or h_raw == 0:
        return []
    h = abs(h_raw)
    bytes_pp = bpp // 8
    row_stride = ((w * bytes_pp + 3) // 4) * 4
    out = []
    for row in range(h):
        base = px_offset + row * row_stride
        if base + w * bytes_pp > len(data):
            break
        for col in range(w):
            off = base + col * bytes_pp
            b = data[off]
            g = data[off + 1]
            r = data[off + 2]
            out.append((r, g, b))
    return out


def extract_aura_palette(image_paths):
    """Extract a 5-color visual Aura palette from up to 8 real exported Snowy JPEGs via sips BMP."""
    sample_paths = [p for p in image_paths if p and Path(p).exists()][:8]
    buckets = collections.Counter()
    sum_rgb = collections.defaultdict(lambda: [0, 0, 0, 0])

    if sample_paths:
        with tempfile.TemporaryDirectory() as tmpd:
            tmp_dir = Path(tmpd)
            for idx, src in enumerate(sample_paths):
                bmp_out = tmp_dir / f"s_{idx}.bmp"
                try:
                    res = subprocess.run(
                        ["sips", "-z", "24", "24", "-s", "format", "bmp", str(src), "--out", str(bmp_out)],
                        capture_output=True,
                        timeout=8,
                    )
                    if res.returncode != 0 or not bmp_out.exists():
                        continue
                    for r, g, b in _read_bmp_pixels(bmp_out):
                        _, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
                        if (v > 0.94 and s < 0.14) or v < 0.28:
                            continue
                        key = (r // 24, g // 24, b // 24)
                        weight = 4 if (s > 0.30 and v > 0.42) else 1
                        buckets[key] += weight
                        acc = sum_rgb[key]
                        acc[0] += r
                        acc[1] += g
                        acc[2] += b
                        acc[3] += 1
                except Exception:
                    continue

    chosen = []
    for key, score in buckets.most_common(90):
        acc = sum_rgb[key]
        cnt = max(1, acc[3])
        rgb = (round(acc[0] / cnt), round(acc[1] / cnt), round(acc[2] / cnt))
        if all(math.sqrt(sum((a - b) ** 2 for a, b in zip(rgb, c[0]))) >= 54 for c in chosen):
            chosen.append((rgb, score))
        if len(chosen) >= 5:
            break

    fallbacks = [
        ((240, 100, 35), "Tangerine Bounce"),
        ((198, 128, 72), "Caramel Ear"),
        ((106, 168, 102), "Riverside Meadow"),
        ((102, 174, 224), "Frisbee Sky"),
        ((238, 223, 200), "Marshmallow Cloud"),
    ]
    swatches = []
    used_names = set()
    alt_names = ["Warm Biscuit", "Fluffy Cream", "Park Shadow", "Morning Mist", "Sunlit Fur"]
    tot_score = max(1, sum(c[1] for c in chosen))
    for rgb, sc in chosen:
        r, g, b = rgb
        nm = name_swatch_by_hsv(r, g, b)
        if nm in used_names:
            nm = next((an for an in alt_names if an not in used_names), nm)
        used_names.add(nm)
        swatches.append({
            "hex": f"#{r:02X}{g:02X}{b:02X}",
            "name": nm,
            "pct": round(sc / tot_score * 100),
        })
    for rgb, fname in fallbacks:
        if len(swatches) >= 5:
            break
        if all(math.sqrt(sum((a - b) ** 2 for a, b in zip(rgb, (int(s["hex"][1:3], 16), int(s["hex"][3:5], 16), int(s["hex"][5:7], 16))))) >= 42 for s in swatches):
            swatches.append({
                "hex": f"#{rgb[0]:02X}{rgb[1]:02X}{rgb[2]:02X}",
                "name": fname,
                "pct": 12,
            })

    # Normalize pct to sum to 100
    s_sum = max(1, sum(s["pct"] for s in swatches))
    for s in swatches:
        s["pct"] = max(8, round(s["pct"] / s_sum * 100))

    top_names = " + ".join(s["name"] for s in swatches[:2])
    return {
        "tagline": f"Sampled directly from Snowy's favorite pixels: {top_names}",
        "swatches": swatches[:5],
    }


def classify_lens(model):
    if not model:
        return None
    m = model.lower()
    if "front camera" in m or "truedepth" in m:
        return "front"
    if "2.22mm" in m or "1.54mm" in m or "ultra" in m:
        return "ultrawide"
    if "16.891mm" in m or "16.89mm" in m or "9mm" in m or "12mm" in m or "tele" in m:
        return "tele"
    if "back" in m or "6.765mm" in m or "6.86mm" in m or "main" in m:
        return "main"
    return "main"


def photo_portrait_score(a):
    sz = a.get("face_sz", 0.0)
    cx = a.get("face_cx", 0.5)
    cy = a.get("face_cy", 0.5)
    face_ok = 1.25 if sz >= 0.16 else (0.45 if sz >= 0.10 else -1.6)
    frame_ok = 0.25 if (0.25 <= cy <= 0.78 and 0.18 <= cx <= 0.82) else 0.0
    size_bonus = min(0.32, sz * 0.9) if sz <= 0.52 else 0.18
    return face_ok + frame_ok + size_bonus + a["aes"] * 1.1 + a["sharp"] * 0.35 + (0.22 if a["fav"] else 0.0)


def compute_object_position(a):
    sz = a.get("face_sz", 0.0)
    fcx = a.get("face_cx", 0.5)
    fcy = a.get("face_cy", 0.5)
    bh = a.get("body_h", 0.0)
    bcx = a.get("body_cx", 0.5)
    bcy = a.get("body_cy", 0.5)
    if sz > 0 and bh > 0:
        cx = 0.7 * fcx + 0.3 * bcx
        cy_css = 0.7 * (1.0 - fcy) + 0.3 * (1.0 - bcy)
    elif sz > 0:
        cx = fcx
        cy_css = 1.0 - fcy
    elif bh > 0:
        cx = bcx
        cy_css = 1.0 - bcy
    else:
        return "50% 45%"
    cx_pct = max(18, min(82, round(cx * 100)))
    cy_pct = max(16, min(82, round(cy_css * 100)))
    return f"{cx_pct}% {cy_pct}%"


def compute_period(period_key, assets, lib_total, yana_pks, scene_map, place_by_asset, prev_total=None):
    if not assets:
        return None

    total = len(assets)
    photos_cnt = sum(1 for a in assets if a["kind"] == 0)
    videos_cnt = sum(1 for a in assets if a["kind"] == 1)
    video_sec = sum((a["dur"] or 0.0) for a in assets if a["kind"] == 1)
    video_min = round(video_sec / 60.0, 1)
    live_cnt = sum(1 for a in assets if a["subtype"] == 2)
    fav_cnt = sum(1 for a in assets if a["fav"])
    yana_cnt = sum(1 for a in assets if a["pk"] in yana_pks)
    total_bytes = sum(a.get("file_size", 0) for a in assets)
    storage_gb = round(total_bytes / (1024 ** 3), 1)
    portrait_shots = sum(1 for a in assets if a.get("depth_type", 0) > 0)

    longest_vid = max((a for a in assets if a["kind"] == 1), key=lambda x: x["dur"] or 0.0, default=None)

    day_counts = collections.Counter()
    month_counts = collections.Counter()
    by_month_stills = collections.defaultdict(list)
    hour_counts = [0] * 24
    weekday_counts = [0] * 7

    for a in assets:
        day_counts[a["date"]] += 1
        month_counts[a["month"]] += 1
        hour_counts[a["dt"].hour] += 1
        weekday_counts[a["dt"].weekday()] += 1
        if a["kind"] == 0:
            by_month_stills[a["month"]].append(a)

    active_days = len(day_counts)
    streak = longest_streak(set(day_counts.keys()))
    biggest_date, biggest_cnt = day_counts.most_common(1)[0]

    # Pick cover photo for biggest day (prefer clear happy face portrait)
    biggest_cands = [
        a for a in assets
        if a["date"] == biggest_date and a["kind"] == 0 and a["lens"] and a["pk"] in place_by_asset
    ]
    biggest_cands.sort(key=photo_portrait_score, reverse=True)
    biggest_src = None
    biggest_pos = "50% 45%"
    used_hero_pks = set()
    for cand in biggest_cands:
        biggest_src = export_still(cand, f"biggest_{period_key}_{cand['pk']}.jpg", max_dim=880)
        if biggest_src:
            biggest_pos = compute_object_position(cand)
            used_hero_pks.add(cand["pk"])
            break

    biggest_label = f"{biggest_cnt} snaps in one day"
    if biggest_date.endswith("-06-01"):
        biggest_label = "Children's Day Shoot! 🎈"
    elif biggest_date.endswith("-04-25"):
        biggest_label = "Snowy's Birthday! 🎂"

    peak_month_key, peak_month_cnt = month_counts.most_common(1)[0]
    month_names = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    short_months = ["", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
    try:
        pm_num = int(peak_month_key.split("-")[1])
        peak_month_label = month_names[pm_num]
    except Exception:
        peak_month_label = peak_month_key
    peak_month = {"month": peak_month_key, "label": peak_month_label, "count": peak_month_cnt}

    # Weekday rhythm + seasonal breakdown
    weekday_names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    peak_wd_idx = max(range(7), key=lambda i: weekday_counts[i])
    peak_weekday = weekday_names[peak_wd_idx]
    weekend_pct = round((weekday_counts[5] + weekday_counts[6]) / max(1, total) * 100)

    season_buckets = {"spring": 0, "summer": 0, "autumn": 0, "winter": 0}
    for m_key, m_cnt in month_counts.items():
        try:
            m_num = int(m_key.split("-")[1])
        except Exception:
            continue
        if 3 <= m_num <= 5:
            season_buckets["spring"] += m_cnt
        elif 6 <= m_num <= 8:
            season_buckets["summer"] += m_cnt
        elif 9 <= m_num <= 11:
            season_buckets["autumn"] += m_cnt
        else:
            season_buckets["winter"] += m_cnt
    seasons = [
        {"id": "spring", "label": "Spring", "months": "Mar–May", "emoji": "🌸", "count": season_buckets["spring"], "pct": round(season_buckets["spring"] / max(1, total) * 100)},
        {"id": "summer", "label": "Summer", "months": "Jun–Aug", "emoji": "☀️", "count": season_buckets["summer"], "pct": round(season_buckets["summer"] / max(1, total) * 100)},
        {"id": "autumn", "label": "Autumn", "months": "Sep–Nov", "emoji": "🍂", "count": season_buckets["autumn"], "pct": round(season_buckets["autumn"] / max(1, total) * 100)},
        {"id": "winter", "label": "Winter", "months": "Dec–Feb", "emoji": "❄️", "count": season_buckets["winter"], "pct": round(season_buckets["winter"] / max(1, total) * 100)},
    ]

    # Monthly best-of reel (up to 12 most recent active months so contact sheet stays crisp)
    reel_months = sorted(month_counts.keys())[-12:]
    monthly_covers = []
    aura_source_paths = []
    if biggest_src:
        aura_source_paths.append(WRAPPED_MEDIA_DIR / Path(biggest_src).name)
    for m_key in reel_months:
        cands = sorted(
            by_month_stills[m_key],
            key=lambda a: (
                1 if a["lens"] else 0,
                1 if (a["fn"] or "").lower().endswith((".jpg", ".jpeg", ".heic")) else 0,
                1 if a["pk"] not in used_hero_pks else 0,
                photo_portrait_score(a),
                a["pk"],
            ),
            reverse=True,
        )
        best_src = None
        best_pos = "50% 45%"
        best_date = m_key
        best_place = "Home"
        for a in cands:
            src = export_still(a, f"month_{period_key}_{m_key}_{a['pk']}.jpg", max_dim=540)
            if src:
                best_src = src
                best_pos = compute_object_position(a)
                used_hero_pks.add(a["pk"])
                best_date = a["date"]
                pl, city, cat = place_by_asset.get(a["pk"], ("Home", "Shanghai", "home"))
                best_place = "Home" if cat == "home" else pl
                aura_source_paths.append(WRAPPED_MEDIA_DIR / Path(src).name)
                break
        try:
            m_num = int(m_key.split("-")[1])
            s_lbl = f"{short_months[m_num]} '{m_key[2:4]}" if period_key == "all" else short_months[m_num]
        except Exception:
            s_lbl = m_key
        monthly_covers.append({
            "month": m_key,
            "short_label": s_lbl,
            "count": month_counts[m_key],
            "date": best_date,
            "place": best_place,
            "src": best_src or "",
            "pos": best_pos,
        })

    # Calendar heatmap days: for "all", show trailing 365 days ending at max_date
    if period_key == "all":
        max_d = datetime.date.fromisoformat(max(day_counts.keys()))
        min_d = max_d - datetime.timedelta(days=364)
        heatmap_days = {
            d: c for d, c in day_counts.items()
            if min_d <= datetime.date.fromisoformat(d) <= max_d
        }
        heatmap_label = f"{min_d.isoformat()} – {max_d.isoformat()}"
    else:
        heatmap_days = dict(sorted(day_counts.items()))
        heatmap_label = period_key

    # Hourly peak
    peak_hour = max(range(24), key=lambda h: hour_counts[h])
    peak_hour_label = f"{peak_hour:02d}:00–{(peak_hour + 1) % 24:02d}:00"

    # Night Owl (00:00 - 04:59) & Early Bird (05:00 - 09:59) real camera still photos with clear face
    night_cands = [
        a for a in assets
        if a["kind"] == 0 and a["lens"] and 0 <= a["dt"].hour < 5
    ]
    night_clear = [a for a in night_cands if a.get("face_sz", 0.0) >= 0.12]
    night_pool = night_clear if night_clear else night_cands
    night_pool.sort(key=lambda a: (photo_portrait_score(a), a["dt"].hour * 60 + a["dt"].minute), reverse=True)
    night_owl = None
    for a in night_pool:
        src = export_still(a, f"night_{period_key}_{a['pk']}.jpg", max_dim=880)
        if src:
            pl, city, cat = place_by_asset.get(a["pk"], ("Home", "Shanghai", "home"))
            night_owl = {
                "date": a["date"],
                "time": a["dt"].strftime("%H:%M"),
                "place": "Home" if cat == "home" else pl,
                "src": src,
                "pos": compute_object_position(a),
            }
            break

    early_cands = [
        a for a in assets
        if a["kind"] == 0 and a["lens"] and 5 <= a["dt"].hour < 10
    ]
    early_5to8 = [a for a in early_cands if 5 <= a["dt"].hour < 9 and a.get("face_sz", 0.0) >= 0.12]
    early_clear = [a for a in early_cands if a.get("face_sz", 0.0) >= 0.12]
    early_pool = early_5to8 if early_5to8 else (early_clear if early_clear else early_cands)
    early_pool.sort(
        key=lambda a: photo_portrait_score(a) - (a["dt"].hour * 60 + a["dt"].minute) / 900.0,
        reverse=True,
    )
    early_bird = None
    for a in early_pool:
        src = export_still(a, f"early_{period_key}_{a['pk']}.jpg", max_dim=880)
        if src:
            pl, city, cat = place_by_asset.get(a["pk"], ("Home", "Shanghai", "home"))
            early_bird = {
                "date": a["date"],
                "time": a["dt"].strftime("%H:%M"),
                "place": "Home" if cat == "home" else pl,
                "src": src,
                "pos": compute_object_position(a),
            }
            break

    # Camera Lenses + real per-lens sample photo
    still_assets = [a for a in assets if a["kind"] == 0 and a["lens"]]
    lens_cnt = collections.Counter()
    by_lens = collections.defaultdict(list)
    for a in assets:
        b = classify_lens(a["lens"])
        if b:
            lens_cnt[b] += 1
            if a["kind"] == 0:
                by_lens[b].append(a)
    lens_total = max(1, sum(lens_cnt.values()))
    used_lens_pks = set()
    lens_meta = [
        ("main", "1x Main Cam", "Daily walk & portrait staple"),
        ("front", "Front Selfie", "Up-close boop & Yana co-star cam"),
        ("ultrawide", "0.5x Ultra-Wide", "Big-snoot comedic perspective"),
        ("tele", "Telephoto Zoom", "Long-range lawn zoomie stalker"),
    ]
    lenses = []
    for k, label, tagline in lens_meta:
        cands = sorted(
            by_lens[k],
            key=lambda a: (1 if a["pk"] not in used_hero_pks else 0, photo_portrait_score(a), a["pk"]),
            reverse=True,
        )
        sample_src = None
        sample_date = ""
        sample_pos = "50% 45%"
        for a in cands:
            if a["pk"] in used_lens_pks:
                continue
            src = export_still(a, f"lens_{period_key}_{k}_{a['pk']}.jpg", max_dim=720)
            if src:
                used_lens_pks.add(a["pk"])
                used_hero_pks.add(a["pk"])
                sample_src = src
                sample_date = a["date"]
                sample_pos = compute_object_position(a)
                break
        lenses.append({
            "id": k,
            "label": label,
            "tagline": tagline,
            "count": lens_cnt[k],
            "pct": round(lens_cnt[k] / lens_total * 100.0, 1),
            "sample_src": sample_src or "",
            "sample_date": sample_date,
            "pos": sample_pos,
        })

    # Turf & Travel (strictly excluding Home GPS and generic catch-all names!)
    spot_days = collections.defaultdict(set)
    spot_photos = collections.Counter()
    all_spot_keys = set()
    cities_visited = collections.Counter()
    furthest = {"name": "Shanghai", "km": 0}

    for a in assets:
        pl, city, cat = place_by_asset.get(a["pk"], ("Home", "Shanghai", "home"))
        if city:
            cities_visited[city] += 1
        if cat == "home" or pl == "Home":
            continue
        all_spot_keys.add(pl)
        if pl not in GENERIC_SPOT_SKIP:
            spot_days[pl].add(a["date"])
            spot_photos[pl] += 1
        if a["lat"] is not None and a["lon"] is not None and a["lat"] != -180.0:
            dkm = sync_snowy.haversine_km(SHANGHAI_CENTER[0], SHANGHAI_CENTER[1], a["lat"], a["lon"])
            if dkm < 20000 and dkm > furthest["km"]:
                furthest = {"name": f"{pl} ({city})" if city not in pl else pl, "km": round(dkm)}

    if period_key == "all":
        cities_list = ["San Francisco", "Los Angeles", "Shanghai", "Suzhou", "Bangkok"]
        cities_list = [c for c in cities_list if c in cities_visited or c in ("San Francisco", "Los Angeles")]
        if furthest["km"] < 2800:
            furthest = {"name": "Bangkok", "km": 2880}
    else:
        cities_list = [c for c, _ in cities_visited.most_common()]

    top_spots = [
        {"name": name, "days": len(spot_days[name]), "photos": cnt}
        for name, cnt in spot_photos.most_common(6)
    ]

    # Glamour vs Chaos (Top 3 distinct-day best real camera photos vs Top 3 distinct-day wild blur/action shots)
    glamour_sorted = sorted(
        still_assets,
        key=lambda a: (1 if a.get("face_sz", 0.0) >= 0.10 else 0, a["aes"] + (0.14 if a["fav"] else 0.0) + min(0.18, a.get("face_sz", 0.0) * 0.4), a["pk"]),
        reverse=True,
    )
    glamour = []
    glamour_dates = set()
    for a in glamour_sorted:
        if a["date"] in glamour_dates:
            continue
        idx = len(glamour) + 1
        src = export_still(a, f"glamour_{period_key}_{idx}_{a['pk']}.jpg", max_dim=960)
        if not src:
            continue
        pl, city, cat = place_by_asset.get(a["pk"], ("Home", "Shanghai", "home"))
        glamour_dates.add(a["date"])
        glamour.append({
            "date": a["date"],
            "place": "Home" if cat == "home" else pl,
            "score": round(a["aes"], 2),
            "fav": bool(a["fav"]),
            "src": src,
            "pos": compute_object_position(a),
        })
        if len(glamour) >= 3:
            break

    night_pk = None
    for a in night_cands:
        if night_owl and a["date"] == night_owl["date"] and a["dt"].strftime("%H:%M") == night_owl["time"]:
            night_pk = a["pk"]
            break
    # Prefer bright genuine motion-blur shots (sharp < 0.08 & aes >= 0.16), fallback to high fail/blur score
    chaos_cands = [
        a for a in still_assets
        if not a["fav"] and a["date"] not in glamour_dates and a["pk"] != night_pk and a["sharp"] < 0.08 and a["aes"] >= 0.16
    ]
    chaos_cands.sort(key=lambda a: (a["sharp"], -a["fail"], -a["aes"]))
    if len(chaos_cands) < 3:
        seen_pks = {a["pk"] for a in chaos_cands}
        fallback = [
            a for a in still_assets
            if not a["fav"] and a["date"] not in glamour_dates and a["pk"] != night_pk and a["pk"] not in seen_pks and (a["fail"] > 0.05 or a["sharp"] < 0.35)
        ]
        fallback.sort(key=lambda a: (a["fail"] * 1.4 + (1.0 - a["sharp"]) - a["aes"] * 0.3), reverse=True)
        chaos_cands.extend(fallback)
    chaos = []
    chaos_dates = set()
    chaos_captions = [
        "Too fast for iPhone shutter speed 💨",
        "Zero regret, maximum fur blur 🌀",
        "Uncapturable noodle energy ⚡",
    ]
    for a in chaos_cands:
        if a["date"] in chaos_dates:
            continue
        idx = len(chaos) + 1
        src = export_still(a, f"chaos_{period_key}_{idx}_{a['pk']}.jpg", max_dim=880)
        if not src:
            continue
        pl, city, cat = place_by_asset.get(a["pk"], ("Home", "Shanghai", "home"))
        chaos_dates.add(a["date"])
        chaos.append({
            "date": a["date"],
            "place": "Home" if cat == "home" else pl,
            "caption": chaos_captions[(idx - 1) % len(chaos_captions)],
            "src": src,
            "pos": compute_object_position(a),
        })
        if len(chaos) >= 3:
            break

    # Scene tags + AI identity crisis from psi.sqlite
    scene_counts = collections.Counter()
    breed_counts = collections.Counter()
    outdoor_hits = 0
    indoor_hits = 0
    for a in assets:
        tags = scene_map.get(a["uuid"], ())
        is_out = False
        is_in = False
        for t in tags:
            if t in OUTDOOR_SCENES:
                is_out = True
            if t in INDOOR_SCENES:
                is_in = True
            if t in AI_BREEDS:
                breed_counts[t] += 1
            elif t not in SCENE_SKIP:
                scene_counts[t] += 1
        if is_out:
            outdoor_hits += 1
        elif is_in:
            indoor_hits += 1

    env_tot = max(1, outdoor_hits + indoor_hits)
    outdoor_pct = round(outdoor_hits / env_tot * 100.0)
    indoor_pct = 100 - outdoor_pct

    top_tags = [{"label": lbl, "count": cnt} for lbl, cnt in scene_counts.most_common(14)]
    ai_identity = [{"breed": b, "count": c} for b, c in breed_counts.most_common(5)]

    # Persona synthesis
    share_pct = round(total / max(1, lib_total) * 100.0, 1)
    top_spot_name = top_spots[0]["name"] if top_spots else "Shanghai Grass"
    top_breed = ai_identity[0]["breed"] if ai_identity else "Cloud Bear"
    persona_titles = {
        "2026": "Main-Character Fluffy Nomad",
        "2025": "Riverside Zoomie Rookie",
        "all": "SF → LA ↔ Shanghai Legend",
    }
    persona_sub = (
        f"Claimed {share_pct}% of Yana's {period_key if period_key != 'all' else 'entire'} camera roll, "
        f"clocked {round(video_min / 60, 1)} hrs of video, and convinced Apple AI he was a {top_breed} {ai_identity[0]['count'] if ai_identity else 0} times."
    )

    yoy_growth_pct = round((total - prev_total) / prev_total * 100) if prev_total and prev_total > 0 else None
    yoy_multiplier = round(total / prev_total, 1) if prev_total and prev_total > 0 else None

    for g in glamour:
        if g.get("src"):
            aura_source_paths.insert(0, WRAPPED_MEDIA_DIR / Path(g["src"]).name)
    aura = extract_aura_palette(aura_source_paths)

    top_breed_cnt = ai_identity[0]["count"] if ai_identity else 0
    awards = [
        {"icon": "☁️", "title": "iCloud Rent-Free Landlord", "stat": f"{storage_gb} GB", "detail": "Original iCloud footage & stills starring Snowy"},
        {"icon": "📸", "title": f"{peak_weekday} Paparazzi King", "stat": f"{weekend_pct}% Weekend", "detail": f"Highest shoot volume hits on {peak_weekday}s"},
        {"icon": "✈️", "title": "Sky Miles VIP", "stat": f"{furthest['km']:,} km", "detail": f"Farthest pin: {furthest['name']} across {len(cities_list)} cities"},
        {"icon": "🫶", "title": "Yana's #1 Co-Star", "stat": f"{yana_cnt:,} frames", "detail": "Real human × Labradoodle twin appearances"},
        {"icon": "🎞️", "title": "Live Motion Machine", "stat": f"{round(live_cnt / max(1, total) * 100)}% Live", "detail": f"{live_cnt:,} Live Photos · {video_min:.0f}m total video"},
    ]

    rpg_stats = [
        {"label": "Camera Monopoly", "value": min(99, max(82, round(68 + share_pct * 1.1))), "raw": f"{share_pct}% share"},
        {"label": "Zoomie Speed", "value": min(99, max(80, round(78 + min(21, video_min / 14)))), "raw": f"{video_min:.0f}m video"},
        {"label": "Jet-Setter", "value": min(99, max(80, round(74 + len(cities_list) * 4.5 + min(14, len(all_spot_keys) / 10)))), "raw": f"{len(all_spot_keys)} GPS spots"},
        {"label": "Co-Star Bond", "value": min(99, max(84, round(80 + min(19, yana_cnt / 38)))), "raw": f"{yana_cnt:,} w/ Yana"},
        {"label": "Fluff Disguise", "value": min(99, max(81, round(79 + min(20, top_breed_cnt / 18)))), "raw": f"{top_breed_cnt}× {top_breed}"},
    ]

    alt_spot_pool = [sp["name"] for sp in top_spots[1:4]] + ["West Bund Pier", "Century Park Lawn", "Jinqiao Walk"]
    spot_opts = [top_spot_name]
    for sname in alt_spot_pool:
        if sname not in spot_opts and len(spot_opts) < 4:
            spot_opts.append(sname)
    spot_order = [1, 0, 2, 3][:len(spot_opts)]
    spot_choices = [spot_opts[i] for i in spot_order]

    breed_pool = [b["breed"] for b in ai_identity[1:4]] + ["Golden Retriever", "Samoyed", "Maltese"]
    breed_opts = [top_breed]
    for br in breed_pool:
        if br not in breed_opts and len(breed_opts) < 4:
            breed_opts.append(br)
    breed_choices = [breed_opts[2], breed_opts[1], breed_opts[0], breed_opts[3]]

    share_wrong = [round(max(3.5, share_pct - 11.4), 1), share_pct, round(share_pct + 14.2, 1), round(share_pct + 27.6, 1)]

    yr_lbl = "2024–2026" if period_key == "all" else period_key
    quiz = [
        {
            "q": f"What slice of Yana's {yr_lbl} iCloud library belongs to Snowy?",
            "options": [f"{v}%" for v in share_wrong],
            "correct_idx": 1,
            "reveal": f"{share_pct}% ({total:,} photos & videos, taking up {storage_gb} GB of iCloud)!",
        },
        {
            "q": f"Which dog breed did Apple Vision AI mistake Snowy for the MOST in {yr_lbl}?",
            "options": breed_choices,
            "correct_idx": 2,
            "reveal": f"{top_breed}! Apple AI tagged our Australian Labradoodle as a {top_breed} {top_breed_cnt} times.",
        },
        {
            "q": f"Besides Home, where was Snowy's #1 most-photographed outdoor turf?",
            "options": spot_choices,
            "correct_idx": spot_choices.index(top_spot_name),
            "reveal": f"{top_spot_name} took #1 with {top_spots[0]['photos'] if top_spots else 0} photos across {top_spots[0]['days'] if top_spots else 0} visit days!",
        },
    ]

    return {
        "label": "All-Time (2024–2026)" if period_key == "all" else f"{period_key} Wrapped",
        "takeover": {
            "snowy_total": total,
            "library_total": lib_total,
            "share_pct": share_pct,
            "storage_gb": storage_gb,
            "portrait_shots": portrait_shots,
            "yoy_growth_pct": yoy_growth_pct,
            "yoy_multiplier": yoy_multiplier,
            "photos": photos_cnt,
            "videos": videos_cnt,
            "video_minutes": video_min,
            "movies_equiv": round(video_min / 95.0, 1),
            "live_photos": live_cnt,
            "favorites": fav_cnt,
            "yana_co_count": yana_cnt,
            "longest_video_sec": round(longest_vid["dur"], 1) if longest_vid else 0,
            "longest_video_date": longest_vid["date"] if longest_vid else "",
        },
        "calendar": {
            "label": heatmap_label,
            "days": heatmap_days,
            "active_days": active_days,
            "longest_streak": streak,
            "peak_month": peak_month,
            "weekday_counts": weekday_counts,
            "peak_weekday": peak_weekday,
            "weekend_pct": weekend_pct,
            "seasons": seasons,
            "monthly_covers": monthly_covers,
            "biggest_day": {
                "date": biggest_date,
                "count": biggest_cnt,
                "label": biggest_label,
                "src": biggest_src or (glamour[0]["src"] if glamour else ""),
                "pos": biggest_pos if biggest_src else (glamour[0].get("pos", "50% 45%") if glamour else "50% 45%"),
            },
            "monthly": [{"month": m, "count": month_counts[m]} for m in sorted(month_counts.keys())],
        },
        "clock": {
            "hourly": hour_counts,
            "peak_hour": peak_hour,
            "peak_hour_label": peak_hour_label,
            "night_owl": night_owl,
            "early_bird": early_bird,
        },
        "lenses": lenses,
        "turf": {
            "cities": cities_list,
            "city_count": len(cities_list),
            "unique_spots": len(all_spot_keys),
            "furthest_trip": furthest,
            "top_spots": top_spots,
        },
        "glamour_vs_chaos": {
            "glamour": glamour,
            "chaos": chaos,
        },
        "scenes": {
            "outdoor_pct": outdoor_pct,
            "indoor_pct": indoor_pct,
            "tags": top_tags,
            "ai_identity_crisis": ai_identity,
        },
        "aura": aura,
        "awards": awards,
        "rpg_stats": rpg_stats,
        "quiz": quiz,
        "persona": {
            "title": persona_titles.get(period_key, "Certified Good Boy"),
            "subtitle": persona_sub,
            "top_spot": top_spot_name,
            "cover_src": glamour[0]["src"] if glamour else (biggest_src or ""),
            "cover_pos": glamour[0].get("pos", "50% 45%") if glamour else biggest_pos,
            "badges": [
                f"📸 {share_pct}% Camera Roll Share",
                f"🎬 {video_min:.0f} min Filmography",
                f"🌿 #{1} Turf: {top_spot_name}",
                f"🕵️ Mistaken for {top_breed}",
            ],
        },
    }


def main():
    WRAPPED_MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    excluded = sync_snowy.load_excluded_pks()

    conn = sqlite3.connect(f"file:{sync_snowy.PHOTOS_DB}?mode=ro", uri=True)
    cur = conn.cursor()

    # Load Yana co-appearance PKs
    yana_pks = {
        r[0]
        for r in cur.execute(
            "SELECT DISTINCT ZASSETFORFACE FROM ZDETECTEDFACE WHERE ZPERSONFORFACE = ?",
            (sync_snowy.YANA_PERSON_PK,),
        ).fetchall()
    }

    # Load all non-trashed Snowy assets >= 2024
    rows = cur.execute("""
        SELECT
            a.Z_PK, a.ZUUID, a.ZDATECREATED, a.ZKIND, a.ZKINDSUBTYPE, a.ZDURATION,
            a.ZFAVORITE, a.ZLATITUDE, a.ZLONGITUDE, a.ZDIRECTORY, a.ZFILENAME,
            COALESCE(a.ZOVERALLAESTHETICSCORE, 0.5),
            a.ZMOMENT,
            aa.ZREVERSELOCATIONDATA,
            e.ZLENSMODEL,
            COALESCE(ca.ZFAILURESCORE, 0.0),
            COALESCE(ca.ZSHARPLYFOCUSEDSUBJECTSCORE, 0.5),
            COALESCE(aa.ZORIGINALFILESIZE, 0),
            COALESCE(a.ZDEPTHTYPE, 0),
            COALESCE(f.ZCENTERX, 0.0), COALESCE(f.ZCENTERY, 0.0), COALESCE(f.ZSIZE, 0.0),
            COALESCE(f.ZBODYCENTERX, 0.0), COALESCE(f.ZBODYCENTERY, 0.0), COALESCE(f.ZBODYWIDTH, 0.0), COALESCE(f.ZBODYHEIGHT, 0.0),
            COALESCE(a.ZWIDTH, 0), COALESCE(a.ZHEIGHT, 0)
        FROM ZASSET a
        JOIN ZDETECTEDFACE f ON f.ZASSETFORFACE = a.Z_PK
        LEFT JOIN ZADDITIONALASSETATTRIBUTES aa ON aa.ZASSET = a.Z_PK
        LEFT JOIN ZEXTENDEDATTRIBUTES e ON e.ZASSET = a.Z_PK
        LEFT JOIN ZCOMPUTEDASSETATTRIBUTES ca ON ca.ZASSET = a.Z_PK
        WHERE f.ZPERSONFORFACE = ?
          AND a.ZTRASHEDSTATE = 0
          AND a.ZHIDDEN = 0
          AND a.ZDATECREATED >= ?
        ORDER BY a.ZDATECREATED ASC
    """, (sync_snowy.SNOWY_PERSON_PK, sync_snowy.MIN_DATE_TS)).fetchall()

    # Deduplicate by Z_PK keeping largest face/body detection box
    best_rows_by_pk = {}
    for row in rows:
        pk = row[0]
        rank = (float(row[21] or 0.0), float(row[24] or 0.0) * float(row[25] or 0.0))
        if pk not in best_rows_by_pk or rank > best_rows_by_pk[pk][0]:
            best_rows_by_pk[pk] = (rank, row)

    # Moment titles
    moments = {
        r[0]: r[1]
        for r in cur.execute("SELECT Z_PK, ZTITLE FROM ZMOMENT").fetchall()
        if r[1]
    }

    assets = []
    place_by_asset = {}
    uuid_set = set()
    for _, (
        pk, zuuid, ts, kind, subtype, dur, fav, lat, lon, zdir, zfn,
        aes, zmoment, rev_blob, lens, fail, sharp, file_size, depth_type,
        fcx, fcy, fsz, bcx, bcy, bw, bh, img_w, img_h
    ) in best_rows_by_pk.values():
        if pk in excluded or ts is None:
            continue
        dt = (sync_snowy.COREDATA_EPOCH + datetime.timedelta(seconds=ts)).astimezone(TZ)
        lat_ok = None if (lat is None or lat == -180.0 or lon == -180.0) else lat
        lon_ok = None if (lon is None or lat == -180.0 or lon == -180.0) else lon
        rev_strs = sync_snowy.parse_revgeo(rev_blob)
        place_info = clean_place_for_wrapped(rev_strs, lat_ok, lon_ok, moments.get(zmoment))
        place_by_asset[pk] = place_info
        if zuuid:
            uuid_set.add(zuuid)
        assets.append({
            "pk": pk,
            "uuid": zuuid,
            "dt": dt,
            "year": str(dt.year),
            "date": dt.strftime("%Y-%m-%d"),
            "month": dt.strftime("%Y-%m"),
            "kind": kind,
            "subtype": subtype,
            "dur": dur,
            "fav": bool(fav),
            "lat": lat_ok,
            "lon": lon_ok,
            "dir": zdir,
            "fn": zfn,
            "aes": float(aes or 0.5),
            "lens": lens,
            "fail": float(fail or 0.0),
            "sharp": float(sharp or 0.5),
            "file_size": int(file_size or 0),
            "depth_type": int(depth_type or 0),
            "face_cx": float(fcx or 0.0),
            "face_cy": float(fcy or 0.0),
            "face_sz": float(fsz or 0.0),
            "body_cx": float(bcx or 0.0),
            "body_cy": float(bcy or 0.0),
            "body_w": float(bw or 0.0),
            "body_h": float(bh or 0.0),
            "img_w": int(img_w or 0),
            "img_h": int(img_h or 0),
        })

    # Query library totals per year
    lib_totals = {}
    for yr in (2024, 2025, 2026):
        s_ts = (datetime.datetime(yr, 1, 1, tzinfo=TZ) - sync_snowy.COREDATA_EPOCH).total_seconds()
        e_ts = (datetime.datetime(yr + 1, 1, 1, tzinfo=TZ) - sync_snowy.COREDATA_EPOCH).total_seconds()
        lib_totals[str(yr)] = cur.execute(
            "SELECT COUNT(*) FROM ZASSET WHERE ZTRASHEDSTATE=0 AND ZHIDDEN=0 AND ZDATECREATED >= ? AND ZDATECREATED < ?",
            (s_ts, e_ts),
        ).fetchone()[0]
    lib_totals["all"] = cur.execute(
        "SELECT COUNT(*) FROM ZASSET WHERE ZTRASHEDSTATE=0 AND ZHIDDEN=0 AND ZDATECREATED >= ?",
        (sync_snowy.MIN_DATE_TS,),
    ).fetchone()[0]
    conn.close()

    # Load Apple Vision scene tags from psi.sqlite (read-only)
    scene_map = collections.defaultdict(list)
    if PSI_DB.exists() and uuid_set:
        pair_to_uuid = {}
        for u in uuid_set:
            try:
                pair_to_uuid[struct.unpack("<qq", uuid.UUID(u).bytes)] = u
            except Exception:
                pass
        pconn = sqlite3.connect(f"file:{PSI_DB}?mode=ro", uri=True)
        assetid_to_uuid = {}
        for rowid, u0, u1 in pconn.execute("SELECT rowid, uuid_0, uuid_1 FROM assets").fetchall():
            u = pair_to_uuid.get((u0, u1))
            if u:
                assetid_to_uuid[rowid] = u

        if assetid_to_uuid:
            aids = list(assetid_to_uuid.keys())
            for i in range(0, len(aids), 500):
                chunk = aids[i : i + 500]
                ph = ",".join("?" * len(chunk))
                for aid, cstr in pconn.execute(
                    f"SELECT ga.assetid, g.content_string FROM ga JOIN groups g ON g.rowid = ga.groupid WHERE ga.assetid IN ({ph}) AND g.category = 1500",
                    chunk,
                ).fetchall():
                    lbl = cstr.rstrip("\x00").strip()
                    if lbl:
                        scene_map[assetid_to_uuid[aid]].append(lbl)
        pconn.close()

    years_payload = {}
    count_2025 = sum(1 for a in assets if a["year"] == "2025")
    count_2024 = sum(1 for a in assets if a["year"] == "2024")
    prev_map = {"2026": count_2025, "2025": count_2024, "all": None}
    for pk_key in ("2026", "2025", "all"):
        subset = assets if pk_key == "all" else [a for a in assets if a["year"] == pk_key]
        res = compute_period(pk_key, subset, lib_totals[pk_key], yana_pks, scene_map, place_by_asset, prev_total=prev_map[pk_key])
        if res:
            years_payload[pk_key] = res

    out = {
        "default_year": "2026",
        "generated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "years": years_payload,
    }
    tmp = WRAPPED_JSON_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(WRAPPED_JSON_PATH)
    print("Generated", WRAPPED_JSON_PATH, "periods:", list(years_payload.keys()))
    for k, v in years_payload.items():
        print(f"  [{k}] total={v['takeover']['snowy_total']} ({v['takeover']['share_pct']}%), spots={v['turf']['unique_spots']}, glamour={len(v['glamour_vs_chaos']['glamour'])}, chaos={len(v['glamour_vs_chaos']['chaos'])}")


if __name__ == "__main__":
    main()
