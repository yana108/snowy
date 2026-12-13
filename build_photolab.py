#!/usr/bin/env python3
"""
Build Snowy Photo Lab data (Grow-Up Time-Lapse, Fortune Gacha, Photo Detective)
strictly read-only from Apple Photos.sqlite & psi.sqlite.
Exports face-aligned square portraits + curated candids to ./static/media/photolab/
and writes ./data/photolab.json while keeping Home coordinates private.
"""

import collections
import datetime
import hashlib
import json
import sqlite3
import struct
import subprocess
import tempfile
import uuid
from pathlib import Path

import build_wrapped
import sync_snowy

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
PHOTOLAB_MEDIA_DIR = BASE_DIR / "static" / "media" / "photolab"
PHOTOLAB_JSON_PATH = DATA_DIR / "photolab.json"

BIRTHDAY = datetime.date(2024, 4, 25)
TZ = datetime.timezone(datetime.timedelta(hours=8))


def format_age(dt_date):
    days = max(30, (dt_date - BIRTHDAY).days)
    months = round(days / 30.4375, 1)
    if months < 12.0:
        label = f"{months:.1f} mo"
    else:
        yr = int(months // 12)
        rem_mo = round(months - yr * 12)
        if rem_mo == 12:
            yr += 1
            rem_mo = 0
        label = f"{yr}y {rem_mo}m"
    return months, label


def _sips_dims(path):
    res = subprocess.run(
        ["sips", "-g", "pixelWidth", "-g", "pixelHeight", str(path)],
        capture_output=True,
        text=True,
        timeout=10,
    )
    w, h = 0, 0
    for line in res.stdout.splitlines():
        if "pixelWidth:" in line:
            w = int(line.split(":")[-1].strip())
        elif "pixelHeight:" in line:
            h = int(line.split(":")[-1].strip())
    return w, h


def export_face_aligned_square(local_path, dst_path, face_cx, face_cy, face_sz, out_size=520):
    """Export an EXIF-upright, face-centered square JPEG using sips."""
    dst_path = Path(dst_path)
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmpd:
        tmp_jpg = Path(tmpd) / "upright.jpg"
        if not sync_snowy.export_jpeg(local_path, tmp_jpg, max_dim=1200):
            return False
        w, h = _sips_dims(tmp_jpg)
        if w <= 0 or h <= 0:
            return False

        # Apple Vision face center has bottom-up Y -> convert to top-down CSS/pixel Y
        px = (face_cx if 0.0 < face_cx < 1.0 else 0.5) * w
        py = (1.0 - (face_cy if 0.0 < face_cy < 1.0 else 0.5)) * h
        sz = max(0.12, min(0.65, face_sz or 0.25))

        # sips silently skips --cropOffset when oy + side == h or ox + side == w -> keep a 1px inset margin
        side = int(min(w - 2, h - 2, max(min(w, h) * 0.56, sz * max(w, h) * 2.55)))
        ox = max(1, min(w - side - 1, int(px - side * 0.5)))
        oy = max(1, min(h - side - 1, int(py - side * 0.48)))

        cropped = Path(tmpd) / "crop.jpg"
        r1 = subprocess.run(
            ["sips", "-c", str(side), str(side), "--cropOffset", str(oy), str(ox), str(tmp_jpg), "--out", str(cropped)],
            capture_output=True,
            timeout=12,
        )
        if r1.returncode != 0 or not cropped.exists():
            return sync_snowy.export_jpeg(local_path, dst_path, max_dim=out_size, quality=82)

        r2 = subprocess.run(
            ["sips", "-Z", str(out_size), "-s", "format", "jpeg", "-s", "formatOptions", "82", str(cropped), "--out", str(dst_path)],
            capture_output=True,
            timeout=12,
        )
        return r2.returncode == 0 and dst_path.exists()


def export_card_still(local_path, dst_path, max_dim=640):
    dst_path = Path(dst_path)
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    return sync_snowy.export_jpeg(local_path, dst_path, max_dim=max_dim)


def main():
    PHOTOLAB_MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    for old in PHOTOLAB_MEDIA_DIR.glob("*.jpg"):
        old.unlink()

    excluded = sync_snowy.load_excluded_pks()
    conn = sqlite3.connect(f"file:{sync_snowy.PHOTOS_DB}?mode=ro", uri=True)
    cur = conn.cursor()

    yana_pks = {
        r[0]
        for r in cur.execute(
            "SELECT DISTINCT ZASSETFORFACE FROM ZDETECTEDFACE WHERE ZPERSONFORFACE = ?",
            (sync_snowy.YANA_PERSON_PK,),
        ).fetchall()
    }

    rows = cur.execute("""
        SELECT
            a.Z_PK, a.ZUUID, a.ZDATECREATED, a.ZKIND, a.ZFAVORITE,
            a.ZLATITUDE, a.ZLONGITUDE, a.ZDIRECTORY, a.ZFILENAME,
            COALESCE(a.ZOVERALLAESTHETICSCORE, 0.5),
            a.ZMOMENT,
            aa.ZREVERSELOCATIONDATA,
            e.ZLENSMODEL,
            COALESCE(ca.ZSHARPLYFOCUSEDSUBJECTSCORE, 0.5),
            COALESCE(f.ZCENTERX, 0.0), COALESCE(f.ZCENTERY, 0.0), COALESCE(f.ZSIZE, 0.0),
            COALESCE(f.ZBODYCENTERX, 0.0), COALESCE(f.ZBODYCENTERY, 0.0),
            COALESCE(f.ZBODYWIDTH, 0.0), COALESCE(f.ZBODYHEIGHT, 0.0)
        FROM ZASSET a
        JOIN ZDETECTEDFACE f ON f.ZASSETFORFACE = a.Z_PK
        LEFT JOIN ZADDITIONALASSETATTRIBUTES aa ON aa.ZASSET = a.Z_PK
        LEFT JOIN ZEXTENDEDATTRIBUTES e ON e.ZASSET = a.Z_PK
        LEFT JOIN ZCOMPUTEDASSETATTRIBUTES ca ON ca.ZASSET = a.Z_PK
        WHERE f.ZPERSONFORFACE = ?
          AND a.ZKIND = 0
          AND a.ZTRASHEDSTATE = 0
          AND a.ZHIDDEN = 0
          AND a.ZDATECREATED >= ?
        ORDER BY a.ZDATECREATED ASC
    """, (sync_snowy.SNOWY_PERSON_PK, sync_snowy.MIN_DATE_TS)).fetchall()

    best_by_pk = {}
    for row in rows:
        pk = row[0]
        rank = (float(row[16] or 0.0), float(row[19] or 0.0) * float(row[20] or 0.0))
        if pk not in best_by_pk or rank > best_by_pk[pk][0]:
            best_by_pk[pk] = (rank, row)

    moments = {
        r[0]: r[1]
        for r in cur.execute("SELECT Z_PK, ZTITLE FROM ZMOMENT").fetchall()
        if r[1]
    }
    conn.close()

    assets = []
    uuid_set = set()
    for _, row in best_by_pk.values():
        (
            pk, zuuid, ts, kind, fav, lat, lon, zdir, zfn, aes,
            zmoment, rev_blob, lens, sharp, fcx, fcy, fsz, bcx, bcy, bw, bh
        ) = row
        if pk in excluded or ts is None or not lens:
            continue
        dt = (sync_snowy.COREDATA_EPOCH + datetime.timedelta(seconds=ts)).astimezone(TZ)
        lat_ok = None if (lat is None or lat == -180.0 or lon == -180.0) else lat
        lon_ok = None if (lon is None or lat == -180.0 or lon == -180.0) else lon
        rev_strs = sync_snowy.parse_revgeo(rev_blob)
        place, city, cat = build_wrapped.clean_place_for_wrapped(rev_strs, lat_ok, lon_ok, moments.get(zmoment))
        if zuuid:
            uuid_set.add(zuuid)
        assets.append({
            "pk": pk,
            "uuid": zuuid,
            "dt": dt,
            "date": dt.strftime("%Y-%m-%d"),
            "month": dt.strftime("%Y-%m"),
            "year": dt.year,
            "fav": bool(fav),
            "dir": zdir,
            "fn": zfn,
            "aes": float(aes or 0.5),
            "lens": lens,
            "sharp": float(sharp or 0.5),
            "face_cx": float(fcx or 0.0),
            "face_cy": float(fcy or 0.0),
            "face_sz": float(fsz or 0.0),
            "body_cx": float(bcx or 0.0),
            "body_cy": float(bcy or 0.0),
            "body_w": float(bw or 0.0),
            "body_h": float(bh or 0.0),
            "place": "Home" if cat == "home" else place,
            "city": city,
            "cat": cat,
            "with_yana": pk in yana_pks,
        })

    # Load scene + breed tags per asset UUID from psi.sqlite
    scene_map = collections.defaultdict(set)
    if build_wrapped.PSI_DB.exists() and uuid_set:
        pair_to_uuid = {}
        for u in uuid_set:
            try:
                pair_to_uuid[struct.unpack("<qq", uuid.UUID(u).bytes)] = u
            except Exception:
                pass
        pconn = sqlite3.connect(f"file:{build_wrapped.PSI_DB}?mode=ro", uri=True)
        aid_to_u = {}
        for rowid, u0, u1 in pconn.execute("SELECT rowid, uuid_0, uuid_1 FROM assets").fetchall():
            u = pair_to_uuid.get((u0, u1))
            if u:
                aid_to_u[rowid] = u
        aids = list(aid_to_u.keys())
        for i in range(0, len(aids), 500):
            chunk = aids[i : i + 500]
            ph = ",".join("?" * len(chunk))
            for aid, cstr in pconn.execute(
                f"SELECT ga.assetid, g.content_string FROM ga JOIN groups g ON g.rowid = ga.groupid WHERE ga.assetid IN ({ph}) AND g.category = 1500",
                chunk,
            ).fetchall():
                lbl = cstr.rstrip("\x00").strip()
                if lbl:
                    scene_map[aid_to_u[aid]].add(lbl)
        pconn.close()

    # ------------------------------------------------------------------
    # 1. GROW-UP TIME-LAPSE: monthly face-aligned portraits (2024-08..present)
    # ------------------------------------------------------------------
    by_month = collections.defaultdict(list)
    for a in assets:
        if a["face_sz"] >= 0.14:
            by_month[a["month"]].append(a)

    growth = []
    growth_pks = set()
    for m_key in sorted(by_month.keys()):
        cands = sorted(by_month[m_key], key=build_wrapped.photo_portrait_score, reverse=True)
        for cand in cands:
            loc = sync_snowy.find_local_image(cand["dir"], cand["fn"], cand["uuid"])
            if not loc:
                continue
            dst_name = f"grow_{m_key}_{cand['pk']}.jpg"
            if export_face_aligned_square(loc, PHOTOLAB_MEDIA_DIR / dst_name, cand["face_cx"], cand["face_cy"], cand["face_sz"], out_size=520):
                age_mo, age_lbl = format_age(cand["dt"].date())
                growth.append({
                    "month": m_key,
                    "date": cand["date"],
                    "age_months": age_mo,
                    "age_label": age_lbl,
                    "place": cand["place"],
                    "city": cand["city"],
                    "src": f"/media/photolab/{dst_name}",
                })
                growth_pks.add(cand["pk"])
                break

    # ------------------------------------------------------------------
    # 2. SNOWY FORTUNE GACHA: 24 themed real candid cards (4 SSR, 8 SR, 12 R)
    # ------------------------------------------------------------------
    themes = [
        # 4 SSR cards
        ("SSR", "Tiny Baby Bean", "SF → LA Puppy Archives · Before the legs grew in!", "A sudden nostalgic treat unlocks maximum tail wags today.", "Warm Goat Milk", 99, lambda a, t: a["year"] == 2024 and a["face_sz"] >= 0.14),
        ("SSR", "Sunset Trail Star", "Chasing golden hour across open park grass", "Your boldest adventure today ends with zoomies and applause.", "Squeaky New Ball", 98, lambda a, t: "Sunset" in t and a["face_sz"] >= 0.15),
        ("SSR", "Bangkok Jet-Setter", "Business class cabin energy & mango stickiness", "Say yes to spontaneous travel — window seat energy is peaking.", "Passport Cover", 97, lambda a, t: a["city"] == "Bangkok" and a["face_sz"] >= 0.16),
        ("SSR", "Ball #1 Eternal", "Zero thoughts, 100% locked onto a sphere", "Hyper-focus mode ON: whatever you chase today, you catch.", "Purple & Lime Ball", 96, lambda a, t: ("Toy" in t or "Ball" in t) and a["face_sz"] >= 0.16),
        # 8 SR cards
        ("SR", "Yana Co-Star Twin", "Sitting shoulder-to-shoulder for a dual portrait", "Best vibes come with your favorite person within arm's reach.", "Matched Scarf", 93, lambda a, t: a["with_yana"] and a["face_sz"] >= 0.16),
        ("SR", "Shotgun Co-Pilot", "Checking rearview mirrors from the passenger seat", "Smooth green lights and scenic detours await you.", "Car Window Breeze", 92, lambda a, t: ("Car" in t or "Automobile" in t) and a["face_sz"] >= 0.15),
        ("SR", "Lakeside Runway Model", "Wind in the caramel ears beside the water", "Confidence looks effortless today — step out and shine.", "Long Leash", 91, lambda a, t: "Water" in t and a["face_sz"] >= 0.16),
        ("SR", "Cool Boy Sunglasses", "Peak nonchalant cafe-patio attitude", "Skip small stress. Put on dark shades and stay breezy.", "Iced Oat Latte", 90, lambda a, t: "Sunglasses" in t and a["face_sz"] >= 0.15),
        ("SR", "Spring Meadow Boop", "Flower-lined trail & crisp green turf", "Good news is blooming closer than you think.", "Yellow Tennis Ball", 89, lambda a, t: "Flower" in t and a["face_sz"] >= 0.14),
        ("SR", "Co-Star Walk Patrol", "Checking in halfway down the pavement", "Pause for five extra minutes outdoors — clarity awaits.", "Frisbee Backup", 88, lambda a, t: "Leash" in t and a["with_yana"] and a["face_sz"] >= 0.16),
        ("SR", "Riverside Sprinter", "Checking the grass pitch for dropped rings", "Playful momentum turns chores into games today.", "Carnival Ring", 87, lambda a, t: "Grass" in t and a["fav"] and a["face_sz"] >= 0.16),
        ("SR", "Morning Bedhead Look", "Fluffy asymmetric fringe before brushing", "Cozy chaos is valid — skip perfection and enjoy the morning.", "Chew Toy", 86, lambda a, t: a["place"] == "Home" and a["fav"] and a["face_sz"] >= 0.22),
        # 12 R cards
        ("R", "Pillow Cloud Napper", "Deep couch cushion recharge mode", "Protect your nap window today. Cozy beats busy.", "Linen Throw", 84, lambda a, t: ("Pillow" in t or "Bed" in t) and a["face_sz"] >= 0.16),
        ("R", "Lawn Inspector", "Sniffing every blade on morning patrol", "Notice small joyful details nobody else caught.", "Green Grass", 83, lambda a, t: "Grass" in t and a["face_sz"] >= 0.18),
        ("R", "Pavement Explorer", "Trotting ahead on city brickwork", "Steady paws cover surprising distance today.", "Canvas Tote", 82, lambda a, t: "Leash" in t and a["face_sz"] >= 0.18),
        ("R", "Doorway Greeter", "Waiting right by the foyer mat", "Someone genuinely misses you today — send that text.", "House Keys", 85, lambda a, t: a["place"] == "Home" and 0.18 <= a["face_sz"] <= 0.42),
        ("R", "Autumn Leaf Crinkle", "Standing proud over golden fallen foliage", "Golden moments stick around when you slow your pace.", "Crisp Leaf", 84, lambda a, t: a["month"].endswith(("-10", "-11", "-12")) and a["face_sz"] >= 0.18),
        ("R", "Chin-Rest Plea", "Resting chin softly for extra snacks", "Ask gently — the universe is in a generous mood.", "Freeze-Dried Duck", 88, lambda a, t: a["face_sz"] >= 0.30),
        ("R", "Park Bench Regular", "Taking a breather between fetch rallies", "Half-time rests make the second rally stronger.", "Water Bowl", 81, lambda a, t: a["place"] != "Home" and a["face_sz"] >= 0.16),
        ("R", "Sofa Supervisor", "Monitoring living-room snack logistics", "Stay curious, stay comfortable, miss zero deliveries.", "Cozy Pillow", 80, lambda a, t: "Pillow" in t and a["face_sz"] >= 0.15),
        ("R", "Breezy Side Profile", "Caramel eyelashes catching daylight", "Quiet charm speaks louder than big gestures today.", "Comb & Brush", 82, lambda a, t: a["face_sz"] >= 0.20),
        ("R", "City Horizon Stroll", "Skyline backdrop on an evening loop", "Look up from screens tonight — the sky looks good.", "Evening Walk", 83, lambda a, t: a["cat"] != "home" and a["face_sz"] >= 0.15),
        ("R", "Treat-Radar Locked", "Both ears perked forward at crinkle sound", "Good opportunities travel faster than wrapper sounds.", "Peanut Biscuit", 86, lambda a, t: a["aes"] >= 0.65 and a["face_sz"] >= 0.18),
        ("R", "Fluffy Curtain Check", "Peeking through asymmetric caramel bangs", "Unfiltered authenticity wins every room you enter.", "Red Ring", 81, lambda a, t: a["face_sz"] >= 0.16),
    ]

    used_gacha_dates = set()
    used_gacha_pks = set()
    all_clear = sorted(
        [a for a in assets if a["face_sz"] >= 0.14],
        key=build_wrapped.photo_portrait_score,
        reverse=True,
    )

    gacha = []
    for idx, (rarity, title, mood, fortune, lucky, vibe, pred) in enumerate(themes, 1):
        pool = [a for a in all_clear if a["pk"] not in used_gacha_pks and a["date"] not in used_gacha_dates and pred(a, scene_map.get(a["uuid"], set()))]
        if not pool:
            pool = [a for a in all_clear if a["pk"] not in used_gacha_pks and pred(a, scene_map.get(a["uuid"], set()))]
        if not pool:
            pool = [a for a in all_clear if a["pk"] not in used_gacha_pks and a["date"] not in used_gacha_dates]
        if not pool:
            pool = [a for a in all_clear if a["pk"] not in used_gacha_pks]
        for cand in pool:
            loc = sync_snowy.find_local_image(cand["dir"], cand["fn"], cand["uuid"])
            if not loc:
                continue
            dst_name = f"gacha_{idx:02d}_{cand['pk']}.jpg"
            if export_card_still(loc, PHOTOLAB_MEDIA_DIR / dst_name, max_dim=640):
                _, age_lbl = format_age(cand["dt"].date())
                used_gacha_pks.add(cand["pk"])
                used_gacha_dates.add(cand["date"])
                gacha.append({
                    "id": f"card-{idx:02d}",
                    "rarity": rarity,
                    "title": title,
                    "mood": mood,
                    "fortune": fortune,
                    "lucky_item": lucky,
                    "vibe_pct": vibe,
                    "date": cand["date"],
                    "age_label": age_lbl,
                    "place": cand["place"],
                    "src": f"/media/photolab/{dst_name}",
                    "pos": build_wrapped.compute_object_position(cand),
                })
                break

    # ------------------------------------------------------------------
    # 3. PHOTO DETECTIVE: Age Guessing (16 spreads across 2.5 yrs) & AI Breed Mix-Up (12 breeds)
    # ------------------------------------------------------------------
    # Pick 16 clean portrait rounds spaced cleanly from 2024-08 to 2026-12
    age_rounds = []
    if growth:
        step_indices = sorted({round(i * (len(growth) - 1) / 15) for i in range(min(16, len(growth)))})
        for idx_g in step_indices:
            g = growth[idx_g]
            age_rounds.append({
                "id": f"age-{g['month']}",
                "src": g["src"],
                "pos": "50% 50%",
                "date": g["date"],
                "age_months": max(3, min(32, round(g["age_months"]))),
                "age_label": g["age_label"],
                "place": g["place"],
            })

    breed_order = ["Bichon", "Havanese", "Morkie", "Schnoodle", "Coton De Tulear", "Lhasa Apso", "Maltese", "Poodle", "Bolognese", "Shih Tzu"]
    breed_quips = {
        "Bichon": "Apple Vision saw white curls and went full powder-puff Bichon.",
        "Havanese": "Floppy caramel ears fooled Apple AI into Cuban lapdog mode.",
        "Morkie": "Big glossy nose triggered Apple's tiny-terrier classifier.",
        "Schnoodle": "Mustache whiskers around the snout screamed miniature Schnoodle.",
        "Coton De Tulear": "Maximum cloud-fluff volume tripped the Cotton Dog detector.",
        "Lhasa Apso": "Long tousled forehead fringe looked straight Tibetan temple dog.",
        "Maltese": "Clean marshmallow coat tricked Vision AI completely.",
        "Poodle": "Half credit — at least it spotted the Poodle half of Labradoodle!",
        "Bolognese": "Curly white chest puffs scored an Italian toy-breed guess.",
        "Shih Tzu": "Cozy flat-nose angle made Apple AI guess imperial floof.",
    }
    distractor_pool = ["Bichon", "Havanese", "Morkie", "Schnoodle", "Coton De Tulear", "Lhasa Apso", "Maltese", "Goldendoodle"]

    breed_candidates = collections.defaultdict(list)
    for a in all_clear:
        if a["face_sz"] < 0.18:
            continue
        tags = scene_map.get(a["uuid"], set())
        matched = [b for b in breed_order if b in tags]
        if matched:
            # Prefer cleaner 1-breed photos or primary breed
            breed_candidates[matched[0]].append(a)

    breed_rounds = []
    used_breed_pks = set()
    # First 1 round per distinct breed, then top up to 12 from major breeds
    targets = []
    for b in breed_order:
        if breed_candidates[b]:
            targets.append(b)
    while len(targets) < 12:
        for b in ["Bichon", "Havanese", "Morkie", "Schnoodle", "Coton De Tulear"]:
            if len(targets) < 12 and len(breed_candidates[b]) > 1:
                targets.append(b)

    for idx_b, target_breed in enumerate(targets[:12], 1):
        pool = [a for a in breed_candidates[target_breed] if a["pk"] not in used_breed_pks]
        for cand in pool:
            loc = sync_snowy.find_local_image(cand["dir"], cand["fn"], cand["uuid"])
            if not loc:
                continue
            dst_name = f"breed_{idx_b:02d}_{cand['pk']}.jpg"
            if export_card_still(loc, PHOTOLAB_MEDIA_DIR / dst_name, max_dim=640):
                used_breed_pks.add(cand["pk"])
                _, age_lbl = format_age(cand["dt"].date())
                # Deterministic 4-choice options
                wrongs = [x for x in distractor_pool if x != target_breed]
                h = int(hashlib.md5(f"{cand['pk']}:{target_breed}".encode()).hexdigest(), 16)
                pick3 = [wrongs[(h + k * 2) % len(wrongs)] for k in range(len(wrongs))]
                uniq_wrongs = []
                for w_b in pick3:
                    if w_b not in uniq_wrongs:
                        uniq_wrongs.append(w_b)
                    if len(uniq_wrongs) >= 3:
                        break
                opts = [target_breed] + uniq_wrongs[:3]
                # Rotate answer slot deterministically
                rot = h % 4
                opts = opts[rot:] + opts[:rot]
                breed_rounds.append({
                    "id": f"breed-{idx_b:02d}",
                    "src": f"/media/photolab/{dst_name}",
                    "pos": build_wrapped.compute_object_position(cand),
                    "date": cand["date"],
                    "age_label": age_lbl,
                    "place": cand["place"],
                    "ai_breed": target_breed,
                    "options": opts,
                    "quip": breed_quips.get(target_breed, f"Apple Vision tagged this snap as {target_breed}."),
                })
                break

    payload = {
        "generated_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "growth": growth,
        "gacha": gacha,
        "detective": {
            "age_rounds": age_rounds,
            "breed_rounds": breed_rounds,
        },
    }
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = PHOTOLAB_JSON_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(PHOTOLAB_JSON_PATH)

    tot_mb = sum(f.stat().st_size for f in PHOTOLAB_MEDIA_DIR.glob("*.jpg")) / (1024 * 1024)
    print(f"Generated {PHOTOLAB_JSON_PATH}")
    print(f"  growth={len(growth)} frames ({growth[0]['month']}..{growth[-1]['month']})")
    print(f"  gacha={len(gacha)} cards (SSR={sum(1 for c in gacha if c['rarity']=='SSR')}, SR={sum(1 for c in gacha if c['rarity']=='SR')}, R={sum(1 for c in gacha if c['rarity']=='R')})")
    print(f"  detective: age_rounds={len(age_rounds)}, breed_rounds={len(breed_rounds)}")
    print(f"  media footprint: {tot_mb:.2f} MB across {len(list(PHOTOLAB_MEDIA_DIR.glob('*.jpg')))} files")


if __name__ == "__main__":
    main()
