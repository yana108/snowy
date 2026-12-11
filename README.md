# Woof! I'm Snowy 🐾

Interactive playground & photo journal for **Snowy** — a fluffy Australian Labradoodle born in San Francisco (`Apr 25, 2024`), picked up in Los Angeles, and splitting life between Shanghai & LA.

**Live site:** https://yana108.github.io/snowy/

## Highlights
- **Interactive Play Yard**: Move your mouse to watch Snowy's eyes follow the ball, flick to toss a **ball** (#1 always), **frisbee** (backup only), or **1–5 colorful indoor rings** that stack right around his neck!
- **Real Album Moods**: Tap `SNOWY MOODS` below his portrait to switch between real iCloud snapshots (`Wink`, `Laugh`, `Tilt`, `Side-Eye`, `Bedhead`, `Sleepy`, `Puppy`, `Ski`).
- **iCloud Photo Journal & Turf Map**: Daily curated picks, 4,800+ photo stats, outings log, Shanghai GPS radar, Yana × Snowy selfie vault, and the Toy Graveyard.

## Local Development & Re-Publishing
```bash
# Run locally with live Mac iCloud Photos sync
python3 server.py --port 8788

# Export fresh static snapshot & push update to GitHub Pages
python3 publish_github.py --push -m "Sync latest Snowy outings"
```
