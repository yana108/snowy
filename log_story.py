#!/usr/bin/env python3
"""
CLI helper to log Snowy's fresh stories ("新鲜事") sent directly in chat.
Automatically matches an existing iCloud outing by date/place or creates a new dated entry,
optionally records a broken GiGwi ball, and refreshes Snowy's Markdown & CSV exports.
"""

import argparse
import datetime
import json
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"


def load_json(name, default):
    p = DATA_DIR / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def save_json(name, obj):
    p = DATA_DIR / name
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(p)


def log_story(note, date=None, place="", mood="超开心", gigwi_broken=False, colorway="purple-lime"):
    date = date or datetime.date.today().isoformat()
    now_str = datetime.datetime.now().astimezone().strftime("%Y-%m-%d %H:%M")

    outings = load_json("outings.json", [])
    stories = load_json("stories.json", {"outing_notes": {}, "custom_entries": []})

    # Try matching an existing iCloud outing on the same date (prefer matching place keyword)
    same_day = [o for o in outings if o.get("date") == date]
    matched = None
    if same_day:
        if place:
            for o in same_day:
                if place in o.get("zh_place", "") or place.lower() in o.get("en_place", "").lower():
                    matched = o
                    break
        if not matched:
            matched = same_day[0]

    if matched:
        prev = stories.setdefault("outing_notes", {}).get(matched["id"], {})
        combined_note = f"{prev['note']}\n{note}" if prev.get("note") and note not in prev["note"] else note
        stories["outing_notes"][matched["id"]] = {
            "note": combined_note,
            "mood": mood or prev.get("mood", ""),
            "gigwi_broken": bool(gigwi_broken or prev.get("gigwi_broken", False)),
            "updated_at": now_str,
        }
        result = {"mode": "attached_to_outing", "outing_id": matched["id"], "date": date, "place": matched["zh_place"]}
    else:
        entry = {
            "id": f"chat-{date}-{int(datetime.datetime.now().timestamp())}",
            "date": date,
            "time_range": datetime.datetime.now().astimezone().strftime("%H:%M"),
            "zh_place": place or "外出散步",
            "en_place": "Chat Field Note",
            "city": "Shanghai",
            "category": "park",
            "lat": None,
            "lon": None,
            "photo_count": 0,
            "has_favorite": False,
            "has_selfie": False,
            "photos": [],
            "story": note,
            "mood": mood,
            "gigwi_broken": bool(gigwi_broken),
            "story_updated_at": now_str,
            "is_manual": True,
        }
        stories.setdefault("custom_entries", []).insert(0, entry)
        result = {"mode": "created_entry", "outing_id": entry["id"], "date": date, "place": entry["zh_place"]}

    save_json("stories.json", stories)

    if gigwi_broken:
        gigwi = load_json("gigwi.json", {"total_destroyed": 12, "graveyard": []})
        gigwi["total_destroyed"] = int(gigwi.get("total_destroyed", 0)) + 1
        num = gigwi["total_destroyed"]
        gigwi.setdefault("graveyard", []).insert(0, {
            "id": f"gigwi-{num}-{int(datetime.datetime.now().timestamp())}",
            "name": f"GiGwi 玩球 #{num}",
            "colorway": colorway,
            "date": date,
            "lifespan_days": 7,
            "cause": f"{place or '外出玩球'}：{note[:60]}",
            "source": "chat",
            "photo": "",
        })
        save_json("gigwi.json", gigwi)
        result["gigwi_total"] = gigwi["total_destroyed"]

    print(json.dumps(result, ensure_ascii=False))
    return result


def main():
    p = argparse.ArgumentParser(description="Log Snowy's fresh outing story from chat")
    p.add_argument("--date", default=None, help="YYYY-MM-DD (defaults to today)")
    p.add_argument("--place", default="", help="Place name")
    p.add_argument("--mood", default="超开心", help="Mood tag")
    p.add_argument("--note", required=True, help="Story text")
    p.add_argument("--gigwi-broken", action="store_true", help="Also increment GiGwi destroyed count")
    args = p.parse_args()
    log_story(args.note, date=args.date, place=args.place, mood=args.mood, gigwi_broken=args.gigwi_broken)


if __name__ == "__main__":
    main()
