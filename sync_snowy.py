#!/usr/bin/env python3
"""
Snowy iCloud Photos Sync Pipeline (strictly read-only on Photos.sqlite).
Extracts Snowy's outings, territory GPS spots, Yana x Snowy selfies,
highlights, and monthly stats into ./data/ and ./static/media/.
"""

import collections
import concurrent.futures
import csv
import datetime
import json
import math
import os
import plistlib
import re
import sqlite3
import subprocess
import time
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MEDIA_DIR = BASE_DIR / "static" / "media"

PHOTOS_LIB = Path.home() / "Pictures" / "Photos Library.photoslibrary"
PHOTOS_DB = PHOTOS_LIB / "database" / "Photos.sqlite"
ORIGINALS_DIR = PHOTOS_LIB / "originals"
DERIVATIVES_DIR = PHOTOS_LIB / "resources" / "derivatives"

COREDATA_EPOCH = datetime.datetime(2001, 1, 1, tzinfo=datetime.timezone.utc)
SNOWY_PERSON_PK = 13
YANA_PERSON_PK = 65
# Filter out 2 pre-2024 false face-cluster matches
MIN_DATE_TS = (datetime.datetime(2024, 1, 1, tzinfo=datetime.timezone.utc) - COREDATA_EPOCH).total_seconds()

# Home centroid (for separating "At Home" vs "Outings"; GPS coordinates omitted on public output)
HOME_LAT = 31.2442
HOME_LON = 121.5365
HOME_RADIUS_KM = 0.60

PLACE_DISPLAY_MAP = {
    "Emerald Riverside": ("家", "Home", "home"),
    "Emerald Riverside Phase 1": ("家", "Home", "home"),
    "Emerald Riverside Phase 2": ("家", "Home", "home"),
    "Senlan Greenland": ("森兰绿地", "Senlan Greenland", "park"),
    "Shanghai Binjiang Sliding Plate Park": ("滨江滑板公园", "Binjiang Skate Park", "park"),
    "Huamu Shiguangli": ("花木时光里", "Huamu Shiguangli", "city"),
    "Jinxiu Culture Park": ("锦绣文化公园", "Jinxiu Culture Park", "park"),
    "Gate M West Bund Dream Center": ("西岸梦中心", "Gate M West Bund", "city"),
    "Shanghai Century Park": ("世纪公园", "Century Park", "park"),
    "Shanghai Science and Technology Museum": ("科技馆周边草坪", "Science & Tech Museum", "park"),
    "Suzhou Jinpudun Zhuhui Hotel": ("苏州金普顿竹辉酒店", "Kimpton Bamboo Grove · Suzhou", "travel"),
    "Binjiang Avenue": ("滨江大道", "Binjiang Avenue", "park"),
    "Yangjing": ("洋泾滨江", "Yangjing Riverside", "park"),
    "Jinqiao Modern Service Industrial Park": ("金桥碧云片区", "Jinqiao / Biyun", "city"),
    "Jinqiao": ("金桥", "Jinqiao", "city"),
    "Jinyang Area": ("金杨片区", "Jinyang", "city"),
    "Longhua": ("徐汇龙华", "Longhua · Xuhui", "city"),
    "Xuhui": ("徐汇", "Xuhui", "city"),
    "Jing'an": ("静安", "Jing'an", "city"),
    "Changyi Road": ("昌邑路滨江", "Changyi Rd Riverside", "park"),
    "Minsheng Road": ("民生路滨江", "Minsheng Rd Riverside", "park"),
    "Huangpu River": ("黄浦江滨江", "Huangpu Riverside", "park"),
    "Dong'an Greenway": ("东岸绿道", "Dong'an Greenway", "park"),
    "Dingxiang Road": ("丁香路 · 花木", "Dingxiang Rd · Huamu", "city"),
    "South Yanggao Road": ("杨高南路周边", "South Yanggao Rd", "city"),
    "Yuanshen Road": ("源深路滨江", "Yuanshen Rd", "city"),
    "Jinhuai Road": ("金桥金槐路草坪", "Jinhuai Rd · Jinqiao", "park"),
    "Jinyu Road": ("金桥金豫路", "Jinyu Rd · Jinqiao", "park"),
    "Dalian Road Tunnel": ("浦东滨江江畔", "Pudong Waterfront", "park"),
    "Suvarnabhumi Airport": ("曼谷素万那普机场", "Suvarnabhumi Airport · BKK", "travel"),
    "Pathum Wan District": ("曼谷巴吞旺", "Bangkok · Pathum Wan", "travel"),
    "Phra Nakhon District": ("曼谷老城区", "Bangkok · Phra Nakhon", "travel"),
}


EXCLUDED_PKS_PATH = BASE_DIR / "data" / "excluded_pks.json"


def load_excluded_pks():
    if not EXCLUDED_PKS_PATH.exists():
        return set()
    try:
        return {int(x) for x in json.loads(EXCLUDED_PKS_PATH.read_text(encoding="utf-8"))}
    except Exception:
        return set()


def haversine_km(lat1, lon1, lat2, lon2):
    if None in (lat1, lon1, lat2, lon2) or lat1 == -180.0 or lat2 == -180.0:
        return 9999.0
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def ts_to_local(ts):
    return (COREDATA_EPOCH + datetime.timedelta(seconds=ts)).astimezone()


def parse_revgeo(blob):
    if not blob:
        return []
    try:
        pl = plistlib.loads(blob)
        objs = pl.get("$objects", [])
        skip = {
            "CN", "US", "TH", "HK", "SG", "JP",
            "NSMutableArray", "NSArray", "NSDictionary", "NSObject",
        }
        strs = []
        for o in objs:
            if isinstance(o, str) and len(o) > 1 and not o.startswith("$") and not o.isdigit():
                if o not in skip and not o.startswith("PLRevGeo") and not o.startswith("NS"):
                    if o not in strs:
                        strs.append(o)
        return strs[:6]
    except Exception:
        return []


def clean_place_info(rev_strs, lat, lon, moment_title):
    # Check Bangkok / Thailand coordinates first
    if lat and lon and 13.0 <= lat <= 14.5 and 100.0 <= lon <= 101.2:
        if rev_strs and "Suvarnabhumi" in rev_strs[0]:
            return ("曼谷素万那普机场", "Suvarnabhumi Airport · Bangkok", "Bangkok", "travel")
        return ("曼谷 · Phloen Chit / Nai Lert", "Bangkok · Phloen Chit", "Bangkok", "travel")

    # Check Suzhou
    if lat and lon and 31.05 <= lat <= 31.55 and 120.3 <= lon <= 120.95:
        if any("Jinpudun" in s or "Zhuhui" in s for s in rev_strs):
            return ("苏州金普顿竹辉酒店", "Kimpton Bamboo Grove · Suzhou", "Suzhou", "travel")
        return ("苏州出游", "Suzhou Roadtrip", "Suzhou", "travel")

    # Check Hong Kong
    if lat and lon and 22.1 <= lat <= 22.6 and 113.8 <= lon <= 114.5:
        return ("香港", "Hong Kong", "Hong Kong", "travel")

    # Check Home radius
    if haversine_km(lat, lon, HOME_LAT, HOME_LON) <= HOME_RADIUS_KM:
        return ("Home", "Home", "Shanghai", "home")

    # Known mapped places
    for s in rev_strs:
        if s in PLACE_DISPLAY_MAP:
            zh, en, cat = PLACE_DISPLAY_MAP[s]
            return (zh, en, "Shanghai", cat)

    # Strip exact street numbers & generic country/city wrappers for privacy and polish
    generic_skip = {"China", "Thailand", "Shanghai", "Pudong", "Shanghai, China", "Pudong, Shanghai, China"}
    for s in rev_strs:
        if re.match(r"^\d+[\-/]?\d*\s", s):
            continue
        if s in generic_skip or s.endswith(", China"):
            continue
        if "Park" in s or "Greenland" in s or "Greenway" in s or "Garden" in s or "River" in s:
            return (s, s, "Shanghai", "park")
        return (s, s, "Shanghai", "city")

    if moment_title and moment_title not in ("Shanghai",):
        cleaned = moment_title.replace("\xa0", " ")
        if "Qingningsi" in cleaned:
            return ("浦东森兰", "North Pudong · Senlan", "Shanghai", "park")
        return (cleaned, cleaned, "Shanghai", "city")

    # Coastal / suburban / riverside Shanghai fallbacks by GPS
    if lat and lon and 30.7 <= lat <= 31.5 and 121.0 <= lon <= 122.0:
        if lat < 31.0:
            return ("奉贤/金山海边", "South Shanghai Coast", "Shanghai", "park")
        if lon > 121.58:
            return ("金桥/浦东东郊公园", "East Pudong · Jinqiao", "Shanghai", "park")
        if 31.235 <= lat <= 31.265 and 121.51 <= lon <= 121.56:
            return ("浦东滨江绿道", "Pudong Riverside Trail", "Shanghai", "park")
        return ("上海外出散步", "Shanghai Outing", "Shanghai", "city")

    return ("上海日常探索", "Shanghai Outing", "Shanghai", "city")


def find_local_image(zdir, zfn, uuid):
    if zdir and zfn:
        p = ORIGINALS_DIR / zdir / zfn
        if p.exists():
            return str(p)
    if zdir and uuid:
        d = DERIVATIVES_DIR / zdir
        if d.is_dir():
            # Prefer larger derivative jpeg (usually _1_105_c or _1_102_o)
            candidates = [
                d / name
                for name in os.listdir(d)
                if name.startswith(uuid) and name.lower().endswith((".jpg", ".jpeg"))
            ]
            if candidates:
                candidates.sort(key=lambda x: x.stat().st_size, reverse=True)
                return str(candidates[0])
    return None


def export_jpeg(src_path, dst_path: Path, max_dim=960):
    if dst_path.exists() and dst_path.stat().st_size > 1000:
        return True
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    res = subprocess.run(
        ["sips", "-s", "format", "jpeg", "-s", "formatOptions", "82", "-Z", str(max_dim), src_path, "--out", str(dst_path)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return res.returncode == 0 and dst_path.exists()


def ensure_user_files():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    stories_path = DATA_DIR / "stories.json"
    if not stories_path.exists():
        seed_stories = {
            "outing_notes": {},
            "custom_entries": [],
        }
        stories_path.write_text(json.dumps(seed_stories, ensure_ascii=False, indent=2), encoding="utf-8")

    gigwi_path = DATA_DIR / "gigwi.json"
    if not gigwi_path.exists():
        seed_gigwi = {
            "total_destroyed": 12,
            "current_ball": {
                "name": "GiGwi 紫绿双色发声网球 #13",
                "colorway": "purple-lime",
                "status": "服役中 · 已有轻微牙印",
                "started_at": "2026-12-01",
            },
            "graveyard": [
                {
                    "id": "gigwi-12",
                    "name": "GiGwi 紫绿发声网球 #12",
                    "colorway": "purple-lime",
                    "date": "2026-11-28",
                    "lifespan_days": 11,
                    "cause": "滨江滑板公园高频飞扑 + 拔河 30 回合，发声器光荣静音",
                    "photo": "/media/highlights/snowy_gigwi_ball.jpg",
                },
                {
                    "id": "gigwi-11",
                    "name": "GiGwi 橙蓝弹力球 #11",
                    "colorway": "orange-blue",
                    "date": "2026-11-12",
                    "lifespan_days": 8,
                    "cause": "森兰绿地草坪咬破表皮，叼着残骸依然不肯松口",
                    "photo": "",
                },
                {
                    "id": "gigwi-10",
                    "name": "GiGwi 紫绿发声网球 #10",
                    "colorway": "purple-lime",
                    "date": "2025-12-14",
                    "lifespan_days": 14,
                    "cause": "苏州金普顿秋日大草坪狂奔一整天，球毛彻底炸开",
                    "photo": "/media/highlights/snowy_suzhou_sprint.jpg",
                },
            ],
        }
        gigwi_path.write_text(json.dumps(seed_gigwi, ensure_ascii=False, indent=2), encoding="utf-8")


def sync():
    t0 = time.time()
    ensure_user_files()
    if not PHOTOS_DB.exists():
        raise FileNotFoundError(f"Photos database not found at {PHOTOS_DB}")

    conn = sqlite3.connect(f"file:{PHOTOS_DB}?mode=ro", uri=True)
    cur = conn.cursor()

    # Load all Snowy assets (2024+)
    cur.execute("""
        SELECT DISTINCT
            a.Z_PK, a.ZUUID, a.ZKIND, a.ZDATECREATED, a.ZLATITUDE, a.ZLONGITUDE,
            a.ZDIRECTORY, a.ZFILENAME, a.ZWIDTH, a.ZHEIGHT, a.ZFAVORITE,
            m.ZTITLE, aa.ZREVERSELOCATIONDATA, ea.ZLENSMODEL,
            (SELECT COUNT(*) FROM ZDETECTEDFACE f2 WHERE f2.ZASSETFORFACE = a.Z_PK AND f2.ZPERSONFORFACE = ?) as has_yana
        FROM ZASSET a
        JOIN ZDETECTEDFACE f ON f.ZASSETFORFACE = a.Z_PK
        LEFT JOIN ZMOMENT m ON m.Z_PK = a.ZMOMENT
        LEFT JOIN ZADDITIONALASSETATTRIBUTES aa ON aa.ZASSET = a.Z_PK
        LEFT JOIN ZEXTENDEDATTRIBUTES ea ON ea.ZASSET = a.Z_PK
        WHERE f.ZPERSONFORFACE = ?
          AND a.ZTRASHEDSTATE = 0
          AND a.ZDATECREATED >= ?
        ORDER BY a.ZDATECREATED DESC
    """, (YANA_PERSON_PK, SNOWY_PERSON_PK, MIN_DATE_TS))

    raw_rows = cur.fetchall()
    conn.close()

    excluded = load_excluded_pks()
    raw_rows = [r for r in raw_rows if r[0] not in excluded]
    total_photos = 0
    total_videos = 0
    total_favorites = 0
    total_yana_selfies = 0
    monthly_counts = collections.Counter()
    hourly_counts = collections.Counter()
    weekday_counts = collections.Counter()
    daily_counts = collections.Counter()
    daily_places = collections.defaultdict(collections.Counter)
    place_stats = {}  # key -> dict

    photo_records = []
    for row in raw_rows:
        (pk, uuid, kind, ts, lat, lon, zdir, zfn, w, h, fav, mtitle, rev_blob, lens, has_yana) = row
        dt = ts_to_local(ts)
        ym = dt.strftime("%Y-%m")
        day_str = dt.strftime("%Y-%m-%d")
        monthly_counts[ym] += 1
        hourly_counts[dt.hour] += 1
        weekday_counts[dt.weekday()] += 1
        daily_counts[day_str] += 1

        if kind == 1:
            total_videos += 1
            continue
        total_photos += 1
        if fav == 1:
            total_favorites += 1
        if has_yana > 0:
            total_yana_selfies += 1

        has_gps = lat is not None and lon is not None and lat != -180.0 and lon != -180.0
        rev_strs = parse_revgeo(rev_blob)
        if has_gps:
            zh_place, en_place, city, category = clean_place_info(rev_strs, lat, lon, mtitle)
        else:
            zh_place, en_place, city, category = ("未记录定位", "Unlocated Moment", "Shanghai", "unknown")

        is_front_cam = bool(lens and "front" in lens.lower())
        rec = {
            "pk": pk,
            "uuid": uuid,
            "ts": ts,
            "dt": dt,
            "date": dt.strftime("%Y-%m-%d"),
            "time": dt.strftime("%H:%M"),
            "lat": lat if has_gps else None,
            "lon": lon if has_gps else None,
            "zdir": zdir,
            "zfn": zfn,
            "w": w or 0,
            "h": h or 0,
            "fav": fav == 1,
            "has_yana": has_yana > 0,
            "is_front_cam": is_front_cam,
            "zh_place": zh_place,
            "en_place": en_place,
            "city": city,
            "category": category,
        }
        photo_records.append(rec)
        if has_gps and category != "unknown":
            daily_places[rec["date"]][zh_place] += 1

        if has_gps and category != "unknown":
            pkey = zh_place
            if pkey not in place_stats:
                place_stats[pkey] = {
                    "zh": zh_place,
                    "en": en_place,
                    "city": city,
                    "category": category,
                    "lat_sum": 0.0,
                    "lon_sum": 0.0,
                    "count": 0,
                    "dates": set(),
                    "sample_pks": [],
                }
            ps = place_stats[pkey]
            ps["lat_sum"] += lat
            ps["lon_sum"] += lon
            ps["count"] += 1
            ps["dates"].add(rec["date"])
            if len(ps["sample_pks"]) < 6:
                ps["sample_pks"].append(rec)

    # 1. Cluster Away-from-Home Outings by (date, spatial proximity <= 1.8 km)
    away_photos = [r for r in photo_records if r["lat"] is not None and r["category"] not in ("home", "unknown")]
    by_day = collections.defaultdict(list)
    for r in away_photos:
        by_day[r["date"]].append(r)

    raw_outings = []
    for day, items in sorted(by_day.items(), reverse=True):
        # Greedy spatial cluster within the day
        clusters = []
        for item in sorted(items, key=lambda x: x["ts"]):
            placed = False
            for cl in clusters:
                if haversine_km(item["lat"], item["lon"], cl["lat"], cl["lon"]) <= 1.8:
                    cl["items"].append(item)
                    n = len(cl["items"])
                    cl["lat"] = (cl["lat"] * (n - 1) + item["lat"]) / n
                    cl["lon"] = (cl["lon"] * (n - 1) + item["lon"]) / n
                    placed = True
                    break
            if not placed:
                clusters.append({"lat": item["lat"], "lon": item["lon"], "items": [item]})

        for idx, cl in enumerate(clusters):
            citems = cl["items"]
            has_fav = any(x["fav"] for x in citems)
            # Keep meaningful outings (>= 3 photos or favorited)
            if len(citems) < 3 and not has_fav:
                continue
            # Pick most common specific place label in cluster
            label_counter = collections.Counter((x["zh_place"], x["en_place"], x["city"], x["category"]) for x in citems)
            # Prefer non-generic labels if available
            generic_zh = {"上海外出散步", "上海日常探索", "浦东滨江绿道"}
            ranked_labels = sorted(
                label_counter.items(),
                key=lambda kv: (0 if kv[0][0] in generic_zh else 1, kv[1]),
                reverse=True,
            )
            zh_place, en_place, city, category = ranked_labels[0][0]
            has_selfie = any(x["has_yana"] for x in citems)
            oid = f"outing-{day}-{idx + 1}"

            # Pick up to 4 best photos for this outing (favor favorites, then evenly spaced)
            usable = []
            for x in citems:
                src = find_local_image(x["zdir"], x["zfn"], x["uuid"])
                if src:
                    usable.append((x, src))
            if not usable:
                continue

            usable.sort(key=lambda pair: (1 if pair[0]["fav"] else 0, 1 if pair[0]["has_yana"] else 0, pair[0]["ts"]), reverse=True)
            chosen = []
            seen_ts = []
            for pair in usable:
                # Try to pick temporally distinct shots (>20s apart)
                if len(chosen) < 4:
                    if all(abs(pair[0]["ts"] - t) > 20 for t in seen_ts) or len(usable) <= 4:
                        chosen.append(pair)
                        seen_ts.append(pair[0]["ts"])
            if len(chosen) < min(4, len(usable)):
                for pair in usable:
                    if pair not in chosen and len(chosen) < 4:
                        chosen.append(pair)

            start_t = min(x["dt"] for x in citems).strftime("%H:%M")
            end_t = max(x["dt"] for x in citems).strftime("%H:%M")
            raw_outings.append({
                "id": oid,
                "date": day,
                "time_range": start_t if start_t == end_t else f"{start_t}–{end_t}",
                "zh_place": zh_place,
                "en_place": en_place,
                "city": city,
                "category": category,
                "lat": round(cl["lat"], 5),
                "lon": round(cl["lon"], 5),
                "photo_count": len(citems),
                "has_favorite": has_fav,
                "has_selfie": has_selfie,
                "_chosen": chosen,
            })

    # Limit web-exported outings to the top 65 most recent/notable to stay snappy
    outings = raw_outings[:65]

    # 2. Curate Yana x Snowy Selfie Vault (diverse across days, up to 36)
    selfie_candidates = [r for r in photo_records if r["has_yana"]]
    selfie_by_day = collections.defaultdict(list)
    for r in selfie_candidates:
        selfie_by_day[r["date"]].append(r)

    curated_selfies = []
    # Prioritize days with favorites or front-camera outdoor selfies
    day_scores = []
    for day, items in selfie_by_day.items():
        best = sorted(
            items,
            key=lambda x: (
                2 if x["fav"] else 0,
                1 if x["is_front_cam"] else 0,
                1 if x["category"] not in ("home", "unknown") else 0,
                x["ts"],
            ),
            reverse=True,
        )
        for cand in best:
            src = find_local_image(cand["zdir"], cand["zfn"], cand["uuid"])
            if src:
                score = (3 if cand["fav"] else 0) + (1.5 if cand["category"] != "home" else 0) + (1 if cand["is_front_cam"] else 0)
                day_scores.append((score, day, cand, src))
                break

    # Take top 36 (ensuring favorites + latest are always included, then sorted newest first)
    day_scores.sort(key=lambda x: (x[0], x[1]), reverse=True)
    selected_selfies = sorted(day_scores[:36], key=lambda x: x[2]["ts"], reverse=True)

    # 3. Export special Highlight photos (self-evident visuals, minimal captions)
    pk_lookup = {r["pk"]: r for r in photo_records}
    special_highlights = [
        ("snowy_sunset_run.jpg", 67327, "Sunset Run", "Sunset Run"),
        ("snowy_lotus_grin.jpg", 54680, "Summer Walk", "Summer Walk"),
        ("snowy_laptop_ceo.jpg", 54733, "Work From Home", "Work From Home"),
        ("snowy_bkk_flight.jpg", 44780, "Bangkok Trip", "Bangkok Trip"),
        ("snowy_gigwi_ball.jpg", 2740, "Suzhou Lawn", "Suzhou Lawn"),
        ("snowy_suzhou_sprint.jpg", 2714, "Suzhou Autumn", "Suzhou Autumn"),
        ("snowy_lawn_selfie.jpg", 51075, "Senlan Greenland", "Senlan Greenland"),
        ("snowy_blue_frisbee.jpg", 64441, "Senlan Afternoon", "Senlan Afternoon"),
    ]

    export_jobs = []
    highlights_meta = []
    for fname, pk, zh_cap, en_cap in special_highlights:
        rec = pk_lookup.get(pk)
        if rec:
            src = find_local_image(rec["zdir"], rec["zfn"], rec["uuid"])
            if src:
                dst = MEDIA_DIR / "highlights" / fname
                export_jobs.append((src, dst, 1080))
                highlights_meta.append({
                    "id": f"hl-{pk}",
                    "src": f"/media/highlights/{fname}",
                    "date": rec["date"],
                    "zh_place": rec["zh_place"],
                    "zh_caption": zh_cap,
                    "en_caption": en_cap,
                })

    # Queue outing photo exports
    for o in outings:
        photos_out = []
        for idx, (rec, src) in enumerate(o["_chosen"]):
            fname = f"{o['id']}_{rec['pk']}.jpg"
            dst = MEDIA_DIR / "outings" / fname
            export_jobs.append((src, dst, 920))
            photos_out.append({
                "pk": rec["pk"],
                "src": f"/media/outings/{fname}",
                "time": rec["time"],
                "fav": rec["fav"],
                "has_yana": rec["has_yana"],
            })
        o["photos"] = photos_out
        del o["_chosen"]

    # Queue selfie exports
    selfies_out = []
    for _, day, rec, src in selected_selfies:
        fname = f"selfie_{day}_{rec['pk']}.jpg"
        dst = MEDIA_DIR / "selfies" / fname
        export_jobs.append((src, dst, 880))
        selfies_out.append({
            "id": f"selfie-{rec['pk']}",
            "date": rec["date"],
            "time": rec["time"],
            "zh_place": rec["zh_place"],
            "en_place": rec["en_place"],
            "city": rec["city"],
            "fav": rec["fav"],
            "is_front_cam": rec["is_front_cam"],
            "src": f"/media/selfies/{fname}",
        })

    # Run image exports in parallel using sips
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(export_jpeg, s, d, sz) for s, d, sz in export_jobs]
        for f in futs:
            f.result()

    # Build territory map spots (top real places)
    territory_spots = []
    for pkey, ps in sorted(place_stats.items(), key=lambda kv: kv[1]["count"], reverse=True):
        if ps["count"] < 5:
            continue
        # Find a preview image from already exported outings or export 1
        preview_src = ""
        for o in outings:
            if o["zh_place"] == ps["zh"] and o["photos"]:
                preview_src = o["photos"][0]["src"]
                break
        is_home = ps["category"] == "home"
        territory_spots.append({
            "zh": "Home" if is_home else ps["zh"],
            "en": "Home" if is_home else ps["en"],
            "city": ps["city"],
            "category": ps["category"],
            "lat": None if is_home else round(ps["lat_sum"] / ps["count"], 5),
            "lon": None if is_home else round(ps["lon_sum"] / ps["count"], 5),
            "photo_count": ps["count"],
            "visit_days": len(ps["dates"]),
            "latest_date": max(ps["dates"]),
            "preview": preview_src,
        })

    # Monthly timeline sorted ascending
    monthly_series = [{"month": m, "count": c} for m, c in sorted(monthly_counts.items())]

    # Fun behavioral analytics: streaks, peak day, 24h clock, weekday pattern
    sorted_days = sorted(datetime.date.fromisoformat(d) for d in daily_counts.keys())
    max_streak = cur_streak = 1 if sorted_days else 0
    best_range = (sorted_days[0], sorted_days[0]) if sorted_days else (None, None)
    cur_start = sorted_days[0] if sorted_days else None
    for i in range(1, len(sorted_days)):
        if (sorted_days[i] - sorted_days[i - 1]).days == 1:
            cur_streak += 1
            if cur_streak > max_streak:
                max_streak = cur_streak
                best_range = (cur_start, sorted_days[i])
        else:
            cur_streak = 1
            cur_start = sorted_days[i]

    top_day, top_day_cnt = daily_counts.most_common(1)[0] if daily_counts else ("", 0)
    top_day_place = daily_places[top_day].most_common(1)[0][0] if top_day and daily_places[top_day] else "上海"
    peak_hour, peak_hour_cnt = hourly_counts.most_common(1)[0] if hourly_counts else (16, 0)
    wd_labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    weekday_series = [{"label": wd_labels[i], "count": weekday_counts[i]} for i in range(7)]
    peak_wd_idx = max(range(7), key=lambda i: weekday_counts[i]) if weekday_counts else 6
    hourly_series = [{"hour": h, "count": hourly_counts[h]} for h in range(24)]

    analytics = {
        "unique_days": len(daily_counts),
        "longest_streak_days": max_streak,
        "longest_streak_range": f"{best_range[0]} ~ {best_range[1]}" if best_range[0] else "",
        "biggest_day": top_day,
        "biggest_day_count": top_day_cnt,
        "biggest_day_place": top_day_place,
        "peak_hour": peak_hour,
        "peak_hour_label": f"{peak_hour:02d}:00–{(peak_hour + 1) % 24:02d}:00",
        "peak_hour_count": peak_hour_cnt,
        "peak_weekday": wd_labels[peak_wd_idx],
        "hourly_series": hourly_series,
        "weekday_series": weekday_series,
    }

    stats = {
        "synced_at": datetime.datetime.now().astimezone().strftime("%Y-%m-%d %H:%M"),
        "profile": {
            "name": "Snowy",
            "gender": "male",
            "birthday": "2024-04-25",
            "birthday_display": "Apr 25, 2024",
            "breed_zh": "澳大利亚拉布拉多贵宾犬（澳拉贵）",
            "breed_en": "Australian Labradoodle",
            "coat": "Cloud-white curls & caramel floppy ears",
            "origin": "Born in San Francisco → Picked up in LA → Based in Shanghai & LA",
            "bases": ["Shanghai", "Los Angeles"],
            "obsession": "Ball (#1) > Frisbee (#2) & Indoor Carnival Rings",
        },
        "counts": {
            "total_assets": total_photos + total_videos,
            "photos": total_photos,
            "videos": total_videos,
            "favorites": total_favorites,
            "yana_selfies": total_yana_selfies,
            "outings_logged": len(raw_outings),
            "unique_places": len(territory_spots),
            "cities_stamped": 5,  # SF, LA, Shanghai, Suzhou, Bangkok
        },
        "transpacific_route": [
            {
                "id": "sf",
                "city_zh": "San Francisco",
                "city_en": "San Francisco",
                "role": "ORIGIN · APR 25, 2024",
                "note": "Born at a San Francisco kennel — day one of Snowy's story.",
                "lat": 37.7749,
                "lon": -122.4194,
                "badge": "BORN 2024.4.25",
            },
            {
                "id": "la",
                "city_zh": "Los Angeles",
                "city_en": "Los Angeles",
                "role": "HOME BASE · PICKED UP & US HOME",
                "note": "Adopted into the family in LA, and forever half of his bicoastal life.",
                "lat": 34.0522,
                "lon": -118.2437,
                "badge": "LA BASE",
            },
            {
                "id": "shanghai",
                "city_zh": "Shanghai",
                "city_en": "Shanghai",
                "role": "HOME BASE · MAIN TURF",
                "note": f"Cruising {len([s for s in territory_spots if s['city'] == 'Shanghai'])} favorite parks & riverside lawns across the city.",
                "lat": 31.2304,
                "lon": 121.4737,
                "badge": f"{total_photos:,} PHOTOS",
            },
            {
                "id": "suzhou",
                "city_zh": "Suzhou",
                "city_en": "Suzhou",
                "role": "ROADTRIP · AUTUMN LAWN RUN",
                "note": "Dec 2025 at Kimpton Bamboo Grove — full-speed ball sprinting across golden grass.",
                "lat": 31.3000,
                "lon": 120.6200,
                "badge": "DEC 2025",
            },
            {
                "id": "bangkok",
                "city_zh": "Bangkok",
                "city_en": "Bangkok",
                "role": "WINTER & FALL TRIPS",
                "note": "Feb & Nov 2026 getaways around Phloen Chit.",
                "lat": 13.7563,
                "lon": 100.5018,
                "badge": "BANGKOK",
            },
        ],
        "territory_spots": territory_spots[:22],
        "monthly_series": monthly_series,
        "analytics": analytics,
    }

    (DATA_DIR / "outings.json").write_text(json.dumps(outings, ensure_ascii=False, indent=2), encoding="utf-8")
    (DATA_DIR / "selfies.json").write_text(json.dumps(selfies_out, ensure_ascii=False, indent=2), encoding="utf-8")
    (DATA_DIR / "highlights.json").write_text(json.dumps(highlights_meta, ensure_ascii=False, indent=2), encoding="utf-8")
    (DATA_DIR / "stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")

    # Export portable CSV & Markdown datasets for Snowy
    export_portable_datasets(raw_outings, selfie_candidates, stats)

    elapsed = round(time.time() - t0, 2)
    summary = {
        "ok": True,
        "elapsed_sec": elapsed,
        "outings": len(outings),
        "total_outings_detected": len(raw_outings),
        "selfies": len(selfies_out),
        "highlights": len(highlights_meta),
        "territory_spots": len(territory_spots),
        "synced_at": stats["synced_at"],
    }
    print(json.dumps(summary, ensure_ascii=False))
    return summary


def export_portable_datasets(raw_outings, selfie_candidates, stats):
    stories_path = DATA_DIR / "stories.json"
    stories = json.loads(stories_path.read_text(encoding="utf-8")) if stories_path.exists() else {"outing_notes": {}, "custom_entries": []}
    notes = stories.get("outing_notes", {})
    customs = stories.get("custom_entries", [])

    # 1. snowy_outings.csv (all detected outings + manual stories)
    outings_csv = DATA_DIR / "snowy_outings.csv"
    with outings_csv.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["id", "date", "time_range", "place_zh", "place_en", "city", "category", "lat", "lon", "photo_count", "has_selfie", "mood", "gigwi_broken", "story"])
        for o in raw_outings:
            n = notes.get(o["id"], {})
            writer.writerow([
                o["id"], o["date"], o.get("time_range", ""), o["zh_place"], o["en_place"],
                o["city"], o["category"], o.get("lat", ""), o.get("lon", ""),
                o.get("photo_count", 0), o.get("has_selfie", False),
                n.get("mood", ""), n.get("gigwi_broken", False), n.get("note", ""),
            ])
        for ce in customs:
            writer.writerow([
                ce["id"], ce["date"], ce.get("time_range", ""), ce["zh_place"], ce.get("en_place", ""),
                ce.get("city", "Shanghai"), ce.get("category", "park"), ce.get("lat", ""), ce.get("lon", ""),
                ce.get("photo_count", 0), ce.get("has_selfie", False),
                ce.get("mood", ""), ce.get("gigwi_broken", False), ce.get("story", ""),
            ])

    # 2. snowy_selfies.csv (all Yana x Snowy co-occurrence records)
    selfies_csv = DATA_DIR / "snowy_selfies.csv"
    with selfies_csv.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["pk", "date", "time", "place_zh", "city", "lat", "lon", "front_camera", "favorite"])
        for r in selfie_candidates:
            writer.writerow([
                r["pk"], r["date"], r["time"], r["zh_place"], r["city"],
                round(r["lat"], 5) if r["lat"] is not None else "",
                round(r["lon"], 5) if r["lon"] is not None else "",
                r["is_front_cam"], r["fav"],
            ])

    # 3. SNOWY_JOURNAL.md (readable Markdown dossier & fresh stories)
    an = stats.get("analytics", {})
    cnts = stats.get("counts", {})
    lines = [
        "# Snowy 成长与出行档案（自动同步自 iCloud Photos）",
        "",
        f"- **主角**：Snowy（男生 ♂ · 生日 2024-04-25）· Australian Labradoodle",
        f"- **履历**：旧金山犬舍出生 → 洛杉矶接回家 → Base Shanghai & LA",
        f"- **最新同步**：{stats.get('synced_at', '')}",
        f"- **累计素材**：{cnts.get('photos', 0)} 张照片 + {cnts.get('videos', 0)} 段视频（共 {an.get('unique_days', 0)} 个出片日）",
        f"- **人狗 Selfie**：{cnts.get('yana_selfies', 0)} 张同框",
        f"- **自动识别外出**：{cnts.get('outings_logged', 0)} 次 · {cnts.get('unique_places', 0)} 个真实地点",
        f"- **最长连续拍照打卡**：{an.get('longest_streak_days', 0)} 天（{an.get('longest_streak_range', '')}）",
        f"- **单日最高出片日**：{an.get('biggest_day', '')}（{an.get('biggest_day_count', 0)} 条 · {an.get('biggest_day_place', '')}）",
        f"- **黄金出没时段**：{an.get('peak_hour_label', '')} · 最爱外出日：**{an.get('peak_weekday', '')}**",
        "",
        "## 新鲜事与最近外出记录",
        "",
    ]

    merged = []
    for o in raw_outings[:40]:
        n = notes.get(o["id"], {})
        merged.append({
            "date": o["date"],
            "time_range": o.get("time_range", ""),
            "place": o["zh_place"],
            "photos": o.get("photo_count", 0),
            "mood": n.get("mood", ""),
            "story": n.get("note", ""),
            "gigwi_broken": n.get("gigwi_broken", False),
        })
    for ce in customs:
        merged.append({
            "date": ce["date"],
            "time_range": ce.get("time_range", ""),
            "place": ce["zh_place"],
            "photos": ce.get("photo_count", 0),
            "mood": ce.get("mood", ""),
            "story": ce.get("story", ""),
            "gigwi_broken": ce.get("gigwi_broken", False),
        })
    merged.sort(key=lambda x: x["date"], reverse=True)

    for item in merged[:45]:
        badges = []
        if item["photos"]:
            badges.append(f"{item['photos']} 张照片")
        if item["mood"]:
            badges.append(item["mood"])
        if item["gigwi_broken"]:
            badges.append("咬坏一件玩具")
        meta = f"（{' · '.join(badges)}）" if badges else ""
        lines.append(f"### {item['date']} · {item['place']} {meta}")
        if item["story"]:
            lines.append(f"> {item['story']}")
        lines.append("")

    (DATA_DIR / "SNOWY_JOURNAL.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    sync()
