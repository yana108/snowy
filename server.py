#!/usr/bin/env python3
"""
Local full-stack web server for Snowy's World & iCloud Photos Journal.
Pure Python standard library (zero external dependencies).
"""

import argparse
import datetime
import json
import mimetypes
import threading
import urllib.parse
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import daily_curate
import sync_snowy

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DATA_DIR = BASE_DIR / "data"

DATA_LOCK = threading.Lock()
SYNC_LOCK = threading.Lock()


def read_json(name, default):
    p = DATA_DIR / name
    if not p.exists():
        return default
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return default


def write_json(name, obj):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    p = DATA_DIR / name
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(p)


def build_payload():
    with DATA_LOCK:
        stats = read_json("stats.json", {})
        outings = read_json("outings.json", [])
        selfies = read_json("selfies.json", [])
        highlights = read_json("highlights.json", [])
        stories = read_json("stories.json", {"outing_notes": {}, "custom_entries": []})
        gigwi = read_json("gigwi.json", {"total_destroyed": 12, "graveyard": []})
        wrapped = read_json("wrapped.json", {})
        photolab = read_json("photolab.json", {})
        daily_feed = read_json("daily_feed.json", {
            "total_snowy_days": 0,
            "published_days_count": 0,
            "remaining_backfill_days": 0,
            "backfill_complete": False,
            "entries": [],
        })

    outing_notes = stories.get("outing_notes", {})
    merged_outings = []
    for o in outings:
        item = dict(o)
        note_obj = outing_notes.get(o["id"])
        if isinstance(note_obj, dict):
            item["story"] = note_obj.get("note", "")
            item["mood"] = note_obj.get("mood", "")
            item["gigwi_broken"] = bool(note_obj.get("gigwi_broken", False))
            item["story_updated_at"] = note_obj.get("updated_at", "")
        else:
            item["story"] = ""
            item["mood"] = ""
            item["gigwi_broken"] = False
            item["story_updated_at"] = ""
        merged_outings.append(item)

    # Prepend/merge custom manual entries sorted by date desc
    for ce in stories.get("custom_entries", []):
        merged_outings.append(ce)
    merged_outings.sort(key=lambda x: x.get("date", ""), reverse=True)

    return {
        "stats": stats,
        "outings": merged_outings,
        "outing_notes": outing_notes,
        "selfies": selfies,
        "highlights": highlights,
        "gigwi": gigwi,
        "wrapped": wrapped,
        "photolab": photolab,
        "daily_feed": daily_feed,
    }


class SnowyHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        # Compact access logging
        pass

    def send_json(self, obj, status=HTTPStatus.OK):
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def read_body_json(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0 or length > 2_000_000:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/data":
            self.send_json(build_payload())
            return

        if path == "/api/health":
            self.send_json({"ok": True})
            return

        # Serve static files
        rel = "index.html" if path in ("", "/") else path.lstrip("/")
        safe_path = (STATIC_DIR / rel).resolve()
        if not str(safe_path).startswith(str(STATIC_DIR.resolve())) or not safe_path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "Not found")
            return

        ctype, _ = mimetypes.guess_type(str(safe_path))
        if not ctype:
            ctype = "application/octet-stream"
        data = safe_path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if "/media/" in path:
            self.send_header("Cache-Control", "public, max-age=86400")
        else:
            self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/sync":
            with SYNC_LOCK:
                try:
                    summary = sync_snowy.sync()
                    self.send_json({"ok": True, "summary": summary, "data": build_payload()})
                except Exception as e:
                    self.send_json({"ok": False, "error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)
            return

        if path == "/api/curate":
            with SYNC_LOCK:
                try:
                    body = self.read_body_json()
                    days = int(body.get("backfill_days", 1) or 1)
                    summary = daily_curate.run_daily_cycle(backfill_days=max(1, min(days, 5)))
                    self.send_json({"ok": True, "summary": summary, "data": build_payload()})
                except Exception as e:
                    self.send_json({"ok": False, "error": str(e)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)
            return

        if path.startswith("/api/outings/") and path.endswith("/story"):
            outing_id = urllib.parse.unquote(path[len("/api/outings/"):-len("/story")])
            body = self.read_body_json()
            note = str(body.get("note", "")).strip()
            mood = str(body.get("mood", "")).strip()
            gigwi_broken = bool(body.get("gigwi_broken", False))
            now_str = datetime.datetime.now().astimezone().strftime("%Y-%m-%d %H:%M")

            with DATA_LOCK:
                stories = read_json("stories.json", {"outing_notes": {}, "custom_entries": []})
                # Check if custom entry
                updated_custom = False
                for ce in stories.get("custom_entries", []):
                    if ce.get("id") == outing_id:
                        ce["story"] = note
                        ce["mood"] = mood
                        ce["gigwi_broken"] = gigwi_broken
                        ce["story_updated_at"] = now_str
                        updated_custom = True
                        break
                if not updated_custom:
                    stories.setdefault("outing_notes", {})[outing_id] = {
                        "note": note,
                        "mood": mood,
                        "gigwi_broken": gigwi_broken,
                        "updated_at": now_str,
                    }
                write_json("stories.json", stories)
            self.send_json({"ok": True, "outing_id": outing_id, "updated_at": now_str})
            return

        if path == "/api/stories":
            body = self.read_body_json()
            date = str(body.get("date", "")).strip() or datetime.date.today().isoformat()
            zh_place = str(body.get("place", "")).strip() or "外出散步"
            note = str(body.get("note", "")).strip()
            mood = str(body.get("mood", "超开心")).strip()
            category = str(body.get("category", "park")).strip()
            gigwi_broken = bool(body.get("gigwi_broken", False))
            if not note:
                self.send_json({"ok": False, "error": "新鲜事内容不能为空"}, status=HTTPStatus.BAD_REQUEST)
                return

            now = datetime.datetime.now().astimezone()
            entry = {
                "id": f"manual-{int(now.timestamp())}",
                "date": date,
                "time_range": now.strftime("%H:%M"),
                "zh_place": zh_place,
                "en_place": "Field Note · Manual Log",
                "city": "Shanghai",
                "category": category,
                "lat": None,
                "lon": None,
                "photo_count": 0,
                "has_favorite": False,
                "has_selfie": False,
                "photos": [],
                "story": note,
                "mood": mood,
                "gigwi_broken": gigwi_broken,
                "story_updated_at": now.strftime("%Y-%m-%d %H:%M"),
                "is_manual": True,
            }
            with DATA_LOCK:
                stories = read_json("stories.json", {"outing_notes": {}, "custom_entries": []})
                stories.setdefault("custom_entries", []).insert(0, entry)
                write_json("stories.json", stories)
            self.send_json({"ok": True, "entry": entry})
            return

        if path in ("/api/gigwi/destroy", "/api/toys/destroy"):
            body = self.read_body_json()
            source = str(body.get("source", "manual")).strip()
            toy_type = str(body.get("toy_type", "ball")).strip()
            colorway = str(body.get("colorway", "purple-lime")).strip()
            cause = str(body.get("cause", "")).strip()
            lifespan_days = body.get("lifespan_days")
            name_override = str(body.get("name", "")).strip()
            today = datetime.date.today().isoformat()

            color_labels = {
                "purple-lime": "Purple & Lime Ball",
                "orange-blue": "Orange & Blue Ball",
                "pink-yellow": "Pink & Yellow Ball",
                "mint-coral": "Mint & Coral Ball",
                "sky-blue": "Sky-Blue Frisbee",
                "ring-red": "Red Carnival Ring",
                "ring-yellow": "Yellow Carnival Ring",
                "ring-blue": "Blue Carnival Ring",
                "ring-green": "Green Carnival Ring",
                "ring-pink": "Pink Carnival Ring",
                "ring-mix": "Mixed Carnival Ring",
            }
            type_default_cause = {
                "ball": "Chewed through mid-tug-of-war right on the homepage.",
                "frisbee": "Mid-air catch got a little too enthusiastic.",
                "ring": "Stacked on his neck one too many times — snapped in half!",
            }
            with DATA_LOCK:
                gigwi = read_json("gigwi.json", {"total_destroyed": 12, "graveyard": []})
                gigwi["total_destroyed"] = int(gigwi.get("total_destroyed", 0)) + 1
                num = gigwi["total_destroyed"]
                ball_name = name_override or f"{color_labels.get(colorway, 'Favorite Toy')} #{num}"
                if not cause:
                    cause = (
                        type_default_cause.get(toy_type, "Loved a little too hard on the homepage.")
                        if source == "arena"
                        else "Retired with honor — time for a fresh one!"
                    )
                record = {
                    "id": f"toy-{num}-{int(datetime.datetime.now().timestamp())}",
                    "name": ball_name,
                    "toy_type": toy_type,
                    "colorway": colorway,
                    "date": today,
                    "lifespan_days": int(lifespan_days) if lifespan_days else (0 if source == "arena" else 7),
                    "cause": cause,
                    "source": source,
                    "photo": "",
                }
                gigwi.setdefault("graveyard", []).insert(0, record)
                gigwi["graveyard"] = gigwi["graveyard"][:50]
                write_json("gigwi.json", gigwi)
            self.send_json({"ok": True, "gigwi": gigwi, "record": record})
            return

        self.send_error(HTTPStatus.NOT_FOUND, "Unknown API endpoint")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8788)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()

    # Ensure initial data exists
    if not (DATA_DIR / "stats.json").exists():
        sync_snowy.sync()

    server = ThreadingHTTPServer((args.host, args.port), SnowyHandler)
    print(f"Snowy's World running at http://{args.host}:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
