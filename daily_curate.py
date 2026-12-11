#!/usr/bin/env python3
"""
Snowy Daily Sync, Smart Deduplication Curator & Backward-Fill Engine.
Strictly READ-ONLY on Apple Photos (never deletes or modifies any original photo).

Logic on each daily run:
1. Scan Apple Photos for all Snowy photo days (2024-01-01+, both home & outings).
2. Priority 1 (New Photos): If today or any day newer than our last synced newest day
   has Snowy photos, curate and publish ALL those new days immediately (with GPS if present).
3. Priority 2 (Backward Fill): If there are no new Snowy photos today, walk backward in
   time to the next unpublished historical Snowy day (home or outing), deduplicate similar
   burst shots, select only the worth-posting highlights, and publish that day to the site
   until all historical Snowy days are published.
4. Refresh Snowy's overall stats, outings, selfies, CSV, and Markdown journal.
"""

import argparse
import collections
import datetime
import json
import os
import sqlite3
import struct
import subprocess
import tempfile
import time
from pathlib import Path

import sync_snowy

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DAILY_MEDIA_DIR = BASE_DIR / "static" / "media" / "daily"
DAILY_FEED_PATH = DATA_DIR / "daily_feed.json"


def compute_dhash(img_path: str):
    """Compute a 64-bit perceptual difference hash (dHash) via macOS native sips -> 9x8 BMP."""
    with tempfile.NamedTemporaryFile(suffix=".bmp", delete=False) as tmp:
        tmp_path = tmp.name
    try:
        res = subprocess.run(
            ["sips", "-s", "format", "bmp", "-z", "8", "9", img_path, "--out", tmp_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if res.returncode != 0 or not os.path.exists(tmp_path):
            return None
        raw = Path(tmp_path).read_bytes()
        if len(raw) < 54 or raw[:2] != b"BM":
            return None
        pixel_offset = struct.unpack_from("<I", raw, 10)[0]
        width = struct.unpack_from("<i", raw, 18)[0]
        height = struct.unpack_from("<i", raw, 22)[0]
        bpp = struct.unpack_from("<H", raw, 28)[0]
        if width < 9 or abs(height) < 8 or bpp not in (24, 32):
            return None

        bytes_per_px = bpp // 8
        row_stride = ((width * bytes_per_px + 3) // 4) * 4
        top_down = height < 0
        abs_h = abs(height)

        gray = []
        for y in range(8):
            src_y = y if top_down else (abs_h - 1 - y)
            row_start = pixel_offset + src_y * row_stride
            row_vals = []
            for x in range(9):
                off = row_start + x * bytes_per_px
                if off + 2 >= len(raw):
                    row_vals.append(0)
                else:
                    b, g, r = raw[off], raw[off + 1], raw[off + 2]
                    row_vals.append(0.299 * r + 0.587 * g + 0.114 * b)
            gray.append(row_vals)

        bits = 0
        for y in range(8):
            for x in range(8):
                bits = (bits << 1) | (1 if gray[y][x] > gray[y][x + 1] else 0)
        return bits
    except Exception:
        return None
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass


def hamming_dist(h1, h2):
    if h1 is None or h2 is None:
        return 64
    return (h1 ^ h2).bit_count()


def load_daily_feed():
    if DAILY_FEED_PATH.exists():
        try:
            return json.loads(DAILY_FEED_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {
        "updated_at": "",
        "newest_synced_date": "",
        "total_snowy_days": 0,
        "published_days_count": 0,
        "remaining_backfill_days": 0,
        "backfill_complete": False,
        "last_run": None,
        "entries": [],
    }


def save_daily_feed(obj):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = DAILY_FEED_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(DAILY_FEED_PATH)


def query_all_snowy_photos_with_quality():
    """Read-only query of Snowy photos (2024+) including Apple Vision ML quality metrics."""
    conn = sqlite3.connect(f"file:{sync_snowy.PHOTOS_DB}?mode=ro", uri=True)
    cur = conn.cursor()
    cur.execute("""
        SELECT DISTINCT
            a.Z_PK, a.ZUUID, a.ZDATECREATED, a.ZLATITUDE, a.ZLONGITUDE,
            a.ZDIRECTORY, a.ZFILENAME, a.ZWIDTH, a.ZHEIGHT, a.ZFAVORITE,
            a.ZOVERALLAESTHETICSCORE, a.ZCURATIONSCORE, a.ZICONICSCORE,
            c.ZSHARPLYFOCUSEDSUBJECTSCORE, c.ZPLEASANTCOMPOSITIONSCORE,
            c.ZWELLFRAMEDSUBJECTSCORE, c.ZWELLTIMEDSHOTSCORE, c.ZFAILURESCORE,
            m.ZTITLE, aa.ZREVERSELOCATIONDATA, ea.ZLENSMODEL,
            (SELECT COUNT(*) FROM ZDETECTEDFACE f2 WHERE f2.ZASSETFORFACE = a.Z_PK AND f2.ZPERSONFORFACE = ?) as has_yana
        FROM ZASSET a
        JOIN ZDETECTEDFACE f ON f.ZASSETFORFACE = a.Z_PK
        LEFT JOIN ZCOMPUTEDASSETATTRIBUTES c ON c.ZASSET = a.Z_PK
        LEFT JOIN ZMOMENT m ON m.Z_PK = a.ZMOMENT
        LEFT JOIN ZADDITIONALASSETATTRIBUTES aa ON aa.ZASSET = a.Z_PK
        LEFT JOIN ZEXTENDEDATTRIBUTES ea ON ea.ZASSET = a.Z_PK
        WHERE f.ZPERSONFORFACE = ?
          AND a.ZTRASHEDSTATE = 0
          AND a.ZKIND = 0
          AND a.ZDATECREATED >= ?
        ORDER BY a.ZDATECREATED DESC
    """, (sync_snowy.YANA_PERSON_PK, sync_snowy.SNOWY_PERSON_PK, sync_snowy.MIN_DATE_TS))
    rows = cur.fetchall()
    conn.close()

    excluded = sync_snowy.load_excluded_pks()
    by_day = collections.defaultdict(list)
    for row in rows:
        (
            pk, uuid, ts, lat, lon, zdir, zfn, w, h, fav,
            aesth, cur_score, iconic, sharp, comp, framed, timed, fail_score,
            mtitle, rev_blob, lens, has_yana
        ) = row

        if pk in excluded:
            continue
        src = sync_snowy.find_local_image(zdir, zfn, uuid)
        if not src:
            continue

        dt = sync_snowy.ts_to_local(ts)
        day = dt.strftime("%Y-%m-%d")
        has_gps = lat is not None and lon is not None and lat != -180.0 and lon != -180.0
        rev_strs = sync_snowy.parse_revgeo(rev_blob)
        if has_gps:
            zh_place, en_place, city, category = sync_snowy.clean_place_info(rev_strs, lat, lon, mtitle)
        else:
            zh_place, en_place, city, category = ("室内日常 · 未记录定位", "Indoor Moment", "Shanghai", "home")

        # Multi-signal quality score (Apple ML + favorite + framing + selfie diversity)
        aesth_v = float(aesth or 0.45)
        cur_v = float(cur_score or 0.45)
        sharp_v = float(sharp or 0.0)
        comp_v = float(comp or 0.0)
        framed_v = float(framed or 0.0)
        timed_v = float(timed or 0.0)
        fail_v = float(fail_score or 0.0)

        quality = (
            (3.0 if fav == 1 else 0.0)
            + aesth_v * 2.4
            + cur_v * 1.6
            + sharp_v * 1.8
            + comp_v * 0.9
            + framed_v * 0.8
            + timed_v * 0.8
            + min(0.0, fail_v) * 3.0
            + (0.35 if has_yana > 0 else 0.0)
        )
        # Penalize extreme narrow screenshots or tiny dims
        if w and h:
            aspect = max(w, h) / max(1, min(w, h))
            if aspect > 2.3:
                quality -= 1.2
            if min(w, h) < 400:
                quality -= 0.8

        by_day[day].append({
            "pk": pk,
            "uuid": uuid,
            "ts": ts,
            "date": day,
            "time": dt.strftime("%H:%M"),
            "lat": round(lat, 5) if has_gps else None,
            "lon": round(lon, 5) if has_gps else None,
            "has_gps": has_gps,
            "zh_place": zh_place,
            "en_place": en_place,
            "city": city,
            "category": category,
            "fav": fav == 1,
            "has_yana": has_yana > 0,
            "is_front_cam": bool(lens and "front" in lens.lower()),
            "quality": round(quality, 3),
            "aesthetic": round(aesth_v, 3),
            "src": src,
        })

    return by_day


def curate_day_photos(day: str, items: list, max_picks: int = 6):
    """
    Intelligently deduplicate burst/similar photos and select the crispest,
    most distinct, worth-posting shots of Snowy for a given day.
    """
    if not items:
        return None

    # Sort descending by quality first, keeping top candidate pool for perceptual dHash
    ranked = sorted(items, key=lambda x: (x["quality"], x["ts"]), reverse=True)

    # First pass: light temporal burst pre-filter if a day has >40 shots so dHash stays super fast
    pool = []
    if len(ranked) > 36:
        # Keep top quality per 20-second bucket plus all favorites
        buckets = {}
        for rec in ranked:
            bkey = (rec["zh_place"], int(rec["ts"] // 20))
            if rec["fav"] or bkey not in buckets:
                buckets[bkey] = rec
                pool.append(rec)
        # Ensure we didn't over-prune
        if len(pool) < 18:
            for rec in ranked:
                if rec not in pool:
                    pool.append(rec)
                if len(pool) >= 24:
                    break
        pool.sort(key=lambda x: x["quality"], reverse=True)
    else:
        pool = ranked

    # Compute perceptual dHash for candidate pool (cap at 36 images per day for speed)
    candidates = pool[:36]
    for rec in candidates:
        rec["dhash"] = compute_dhash(rec["src"])

    # Greedy visual + temporal deduplication!
    selected = []
    # Prefer crisp, sharp frames: skip soft/blurry frames (<0.455 aesthetic or very low sharpness)
    # whenever crisp candidates already exist, unless Yana explicitly favorited them.
    crisp_exists = any((r["fav"] or r["aesthetic"] >= 0.465) for r in candidates)
    for rec in candidates:
        if crisp_exists and not rec["fav"] and rec["aesthetic"] < 0.455 and len(selected) >= 1:
            continue
        is_dup = False
        for chosen in selected:
            hd = hamming_dist(rec["dhash"], chosen["dhash"])
            dt_sec = abs(rec["ts"] - chosen["ts"])
            # Near-identical visually OR very close burst with similar framing
            if hd <= 10:
                is_dup = True
                break
            if dt_sec <= 25 and hd <= 15 and not (rec["fav"] and not chosen["fav"]):
                is_dup = True
                break
        if not is_dup:
            selected.append(rec)
        if len(selected) >= max_picks:
            break

    # Dynamic cap based on raw volume: quiet day -> 1..3 picks, rich outing -> up to 6 picks
    target_cap = min(max_picks, max(1, min(len(selected), 2 if len(items) <= 4 else (4 if len(items) <= 15 else 6))))
    selected = selected[:target_cap]

    # Ensure at least one Yana x Snowy selfie if the day has a good one not yet picked
    if any(x["has_yana"] for x in candidates) and not any(x["has_yana"] for x in selected):
        best_selfie = next((x for x in candidates if x["has_yana"]), None)
        if best_selfie:
            if len(selected) >= target_cap and len(selected) > 1:
                selected[-1] = best_selfie
            else:
                selected.append(best_selfie)

    # Sort final selected chronologically for storytelling flow
    selected.sort(key=lambda x: x["ts"])

    # Summarize primary place & GPS for this day (prefer away-from-home outing spot if Snowy went out!)
    away_items = [x for x in items if x["has_gps"] and x["category"] != "home"]
    primary_pool = away_items if away_items else items
    place_counter = collections.Counter((x["zh_place"], x["en_place"], x["city"], x["category"]) for x in primary_pool)
    zh_place, en_place, city, category = place_counter.most_common(1)[0][0]
    is_outing = bool(away_items)

    # Collect unique GPS locations visited that day (never expose Home GPS!)
    gps_places = []
    seen_pl = set()
    for x in sorted(items, key=lambda r: r["ts"]):
        is_home_item = (
            x["category"] == "home"
            or "家" in (x.get("zh_place") or "")
            or sync_snowy.haversine_km(x.get("lat"), x.get("lon"), sync_snowy.HOME_LAT, sync_snowy.HOME_LON) <= sync_snowy.HOME_RADIUS_KM
        )
        if x["has_gps"] and not is_home_item and x["zh_place"] not in seen_pl:
            seen_pl.add(x["zh_place"])
            gps_places.append({
                "zh": x["zh_place"],
                "en": x["en_place"],
                "lat": x["lat"],
                "lon": x["lon"],
                "category": x["category"],
            })

    gps_coords = [(x["lat"], x["lon"]) for x in primary_pool if x["has_gps"] and x["category"] != "home"]
    avg_lat = round(sum(p[0] for p in gps_coords) / len(gps_coords), 5) if (is_outing and gps_coords) else None
    avg_lon = round(sum(p[1] for p in gps_coords) / len(gps_coords), 5) if (is_outing and gps_coords) else None

    # Export curated photos to static/media/daily/
    photos_out = []
    for rec in selected:
        fname = f"daily_{day}_{rec['pk']}.jpg"
        dst = DAILY_MEDIA_DIR / fname
        if sync_snowy.export_jpeg(rec["src"], dst, max_dim=1040):
            is_home_photo = (
                rec["category"] == "home"
                or "家" in (rec.get("zh_place") or "")
                or sync_snowy.haversine_km(rec.get("lat"), rec.get("lon"), sync_snowy.HOME_LAT, sync_snowy.HOME_LON) <= sync_snowy.HOME_RADIUS_KM
            )
            photos_out.append({
                "pk": rec["pk"],
                "src": f"/media/daily/{fname}",
                "time": rec["time"],
                "zh_place": "Home" if is_home_photo else rec["zh_place"],
                "lat": None if is_home_photo else rec["lat"],
                "lon": None if is_home_photo else rec["lon"],
                "has_gps": False if is_home_photo else rec["has_gps"],
                "fav": rec["fav"],
                "has_yana": rec["has_yana"],
                "aesthetic": rec["aesthetic"],
            })

    if not photos_out:
        return None

    deduped = max(0, len(items) - len(photos_out))
    start_t = min(x["time"] for x in items)
    end_t = max(x["time"] for x in items)
    summary_reason = (
        f"Picked {len(photos_out)} crisp moments from {len(items)} shots"
        + (f" (skipped {deduped} similar bursts — all originals safe in iCloud)." if deduped > 0 else ".")
    )

    return {
        "id": f"day-{day}",
        "date": day,
        "time_range": start_t if start_t == end_t else f"{start_t}–{end_t}",
        "zh_place": zh_place,
        "en_place": en_place,
        "city": city,
        "category": category,
        "is_outing": is_outing,
        "lat": avg_lat,
        "lon": avg_lon,
        "has_gps": avg_lat is not None,
        "locations_visited": gps_places,
        "raw_photo_count": len(items),
        "selected_count": len(photos_out),
        "deduped_count": deduped,
        "has_selfie": any(p["has_yana"] for p in photos_out),
        "has_favorite": any(p["fav"] for p in photos_out),
        "curation_note": summary_reason,
        "photos": photos_out,
        "published_at": datetime.datetime.now().astimezone().strftime("%Y-%m-%d %H:%M"),
    }


def run_daily_cycle(backfill_days: int = 1, target_date: str = None, dry_run: bool = False, skip_full_sync: bool = False):
    t0 = time.time()
    feed = load_daily_feed()
    by_day = query_all_snowy_photos_with_quality()
    all_days_desc = sorted(by_day.keys(), reverse=True)
    today_str = datetime.date.today().isoformat()

    published_map = {e["date"]: e for e in feed.get("entries", [])}
    newest_prev = feed.get("newest_synced_date", "")

    added_entries = []
    mode = "idle"

    if target_date:
        if target_date in by_day:
            entry = curate_day_photos(target_date, by_day[target_date])
            if entry:
                entry["source_mode"] = "manual_date"
                published_map[target_date] = entry
                added_entries.append(entry)
                mode = "manual_date"
    else:
        # 1. Check for brand-new Snowy photos (today, or any day newer than newest_synced_date if already initialized)
        new_days = []
        if today_str in by_day and today_str not in published_map:
            new_days.append(today_str)
        elif today_str in by_day and today_str in published_map:
            # Re-curate today if more Snowy photos arrived since earlier today!
            if len(by_day[today_str]) > published_map[today_str].get("raw_photo_count", 0):
                new_days.append(today_str)

        if newest_prev:
            for d in all_days_desc:
                if d > newest_prev and d not in published_map and d not in new_days:
                    new_days.append(d)

        if new_days:
            mode = "new_photos"
            for d in sorted(new_days, reverse=True):
                entry = curate_day_photos(d, by_day[d])
                if entry:
                    entry["source_mode"] = "today_new" if d == today_str else "recent_new"
                    published_map[d] = entry
                    added_entries.append(entry)
        else:
            # 2. No new Snowy photos today -> walk backward to the next unpublished historical Snowy day!
            unpublished = [d for d in all_days_desc if d not in published_map]
            if unpublished:
                mode = "backfill"
                for d in unpublished[:max(1, backfill_days)]:
                    entry = curate_day_photos(d, by_day[d])
                    if entry:
                        entry["source_mode"] = "backfill"
                        published_map[d] = entry
                        added_entries.append(entry)
            else:
                mode = "all_caught_up"

    entries_sorted = sorted(published_map.values(), key=lambda x: x["date"], reverse=True)
    remaining = len([d for d in all_days_desc if d not in published_map])

    new_feed = {
        "updated_at": datetime.datetime.now().astimezone().strftime("%Y-%m-%d %H:%M"),
        "newest_synced_date": all_days_desc[0] if all_days_desc else newest_prev,
        "total_snowy_days": len(all_days_desc),
        "published_days_count": len(entries_sorted),
        "remaining_backfill_days": remaining,
        "backfill_complete": remaining == 0 and len(all_days_desc) > 0,
        "last_run": {
            "at": datetime.datetime.now().astimezone().strftime("%Y-%m-%d %H:%M"),
            "mode": mode,
            "today": today_str,
            "today_has_snowy": today_str in by_day,
            "added_dates": [e["date"] for e in added_entries],
            "added_summary": [
                {
                    "date": e["date"],
                    "place": e["zh_place"],
                    "is_outing": e["is_outing"],
                    "has_gps": e["has_gps"],
                    "raw": e["raw_photo_count"],
                    "selected": e["selected_count"],
                }
                for e in added_entries
            ],
        },
        "entries": entries_sorted,
    }

    if not dry_run:
        save_daily_feed(new_feed)
        if not skip_full_sync:
            sync_snowy.sync()

    result = {
        "ok": True,
        "elapsed_sec": round(time.time() - t0, 2),
        "mode": mode,
        "today_has_snowy": today_str in by_day,
        "published_days": new_feed["published_days_count"],
        "total_snowy_days": new_feed["total_snowy_days"],
        "remaining_backfill_days": remaining,
        "backfill_complete": new_feed["backfill_complete"],
        "added": new_feed["last_run"]["added_summary"],
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return result


def main():
    parser = argparse.ArgumentParser(description="Snowy daily photo sync, smart curator & historical backfill")
    parser.add_argument("--backfill-days", type=int, default=1, help="How many historical days to backfill if today has no Snowy photos")
    parser.add_argument("--date", default=None, help="Manually curate a specific YYYY-MM-DD")
    parser.add_argument("--dry-run", action="store_true", help="Inspect without saving")
    parser.add_argument("--skip-full-sync", action="store_true", help="Skip re-running sync_snowy.sync()")
    parser.add_argument("--annotate-date", default=None, help="Update visual caption and/or drop blurry photo PKs for a published date")
    parser.add_argument("--caption", default=None, help="Cute visual summary caption for --annotate-date")
    parser.add_argument("--drop-pks", default="", help="Comma-separated photo PKs to prune from --annotate-date")
    args = parser.parse_args()

    if args.annotate_date:
        feed = load_daily_feed()
        drop_set = {int(x.strip()) for x in args.drop_pks.split(",") if x.strip().isdigit()}
        updated = False
        for e in feed.get("entries", []):
            if e.get("date") == args.annotate_date:
                if drop_set:
                    e["photos"] = [p for p in e.get("photos", []) if p.get("pk") not in drop_set]
                    e["selected_count"] = len(e["photos"])
                    raw_cnt = e.get("raw_photo_count", e["selected_count"])
                    e["deduped_count"] = max(0, raw_cnt - e["selected_count"])
                    e["curation_note"] = (
                        f"Picked {e['selected_count']} crisp moments from {raw_cnt} shots"
                        + (f" (skipped {e['deduped_count']} similar/blurry frames — all originals safe in iCloud)." if e["deduped_count"] > 0 else ".")
                    )
                if args.caption is not None:
                    e["ai_caption"] = args.caption.strip()
                updated = True
                break
        if updated:
            save_daily_feed(feed)
        print(json.dumps({"ok": updated, "date": args.annotate_date, "dropped": sorted(drop_set)}, ensure_ascii=False))
        return

    run_daily_cycle(
        backfill_days=args.backfill_days,
        target_date=args.date,
        dry_run=args.dry_run,
        skip_full_sync=args.skip_full_sync,
    )


if __name__ == "__main__":
    main()
