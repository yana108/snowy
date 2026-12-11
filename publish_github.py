#!/usr/bin/env python3
"""
Export Snowy's merged static JSON snapshot for GitHub Pages (static/data/site_data.json)
and optionally commit & push updates to GitHub.
"""

import argparse
import json
import subprocess
from pathlib import Path

import server

BASE_DIR = Path(__file__).resolve().parent
STATIC_DATA_DIR = BASE_DIR / "static" / "data"
SITE_DATA_PATH = STATIC_DATA_DIR / "site_data.json"
NOJEKYLL_PATH = BASE_DIR / "static" / ".nojekyll"


def export_static_snapshot():
    payload = server.build_payload()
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
