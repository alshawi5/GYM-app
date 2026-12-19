# Gym Log (PWA)

A small, installable, offline gym tracker. No build step, no dependencies, no account needed: your data stays on your device (localStorage).

## Features
- **Calendar**: tap any day and mark it **Went 💪 / Missed ✖ / Rest 😴**. Tap the same status again to unmark it.
- **Workout log**: add an exercise with weight × reps × sets. Exercise names autocomplete from your history.
- **Stats**: current streak and best streak (rest days keep a streak going, missed or unmarked days break it), progress toward your weekly goal, and monthly gym/missed/rest counts with attendance %.
- **Progress**: a 12-month heatmap, gym days per month, and a per-exercise top-set chart with PRs 🏆.
- **Templates**: save a day's workout (e.g. "Push Day") and load it on another day.
- **Rest timer**: starts automatically after each set (configurable), with ±15s, a beep and vibration.
- **Body weight**: optional daily weigh-in with a trend chart and 30-day change.
- **Settings**: weekly goal, kg/lb, rest timer, templates, JSON export/import backup, and reset.

## Run locally
```sh
cd "GYM APP"
python3 -m http.server 8000
# open http://localhost:8000
```

## Live app
https://gym-log-lime.vercel.app (Vercel Hobby, free)

To publish changes: bump `CACHE` in `sw.js`, then run `vercel deploy --prod`.

## Install on your phone
A service worker needs HTTPS, so host the folder on any static host (Vercel, Netlify, GitHub Pages), for example `npx vercel` from this folder.
- **iPhone (Safari):** Share → *Add to Home Screen*
- **Android (Chrome):** menu → *Install app*

After changing files, bump `CACHE` in `sw.js` so installed copies update.
