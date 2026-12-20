# Weepers

![Status: prototype](https://img.shields.io/badge/status-prototype-orange.svg)

*Lost something? Someone found it.*

A prototype community app for returning lost items and pets. A finder posts what they found and adds a question only the real owner could answer. The owner finds it on a radius map, answers the question, and only then sees how to get it back: a monitored public Safe Exchange Zone, or a "stash" spot with a photo and a short description. Weepers never holds anything itself.

It's a plain HTML/CSS/JavaScript app with no build step. Leaflet draws the map.

## Features

- **Radius map and feed** (0.5–25 miles) with category, type and text search
- **Found and lost posts** with photos, a location picked by GPS, ZIP code or address search, and a lost/found matchmaker that flags likely pairs nearby
- **Blind claim verification:** the answer has to match, and the return details stay hidden until it does
- **Safe Exchange Zones** looked up from OpenStreetMap near the item
- **Claim chat** once ownership is verified
- **Optional thank-you tips** through the finder's own Venmo or Cash App link. Weepers never touches money.
- **Installable PWA** with offline caching

## Run it

Serve the folder with any static web server. The service worker and location features need `http://localhost` or `https://`, so opening `index.html` directly won't work.

```bash
# any one of these, from this folder
python -m http.server 8080
npx serve .
powershell -ExecutionPolicy Bypass -File .\serve.ps1     # Windows, no install
```

Then open http://localhost:8080.

### Demo mode vs. cloud mode

With no configuration, Weepers runs in **demo mode**. Posts, profiles and claims are stored only in your browser.

To share posts between people, connect your own [Supabase](https://supabase.com) project:

1. Copy `config.example.js` to `config.js` and fill in your project URL and **anon** key. `config.js` is gitignored. Never use the service_role key in the browser.
2. Run `supabase/security.sql` in the Supabase SQL editor. It turns on Row Level Security, hides the ownership answer and return details from public reads, and adds the `claim_item()` function that checks answers inside the database.

`api/items.js` is an optional Vercel serverless feed that keeps public fields in memory, for quick demos without a database.

## Security and limits

This is a prototype, so be clear about what it does and doesn't protect:

- **There's no real sign-in yet.** Accounts are local profiles stored in your browser, and the password box isn't checked. Because nobody's identity can be proven, the database refuses all edits and deletes through the public key. Removing a post only removes it from your own browser.
- **Claim answers are checked server-side** in cloud mode, and the browser never receives them. Each item also allows only five attempts per session.
- All user text is escaped before it's displayed.
- Addresses and places come from OpenStreetMap (Nominatim and Photon) and Zippopotam.us. Those services have fair-use limits, so a busy public deployment should use its own geocoder.

**Roadmap:** this repo is the prototype. A full-featured hosted site with real accounts and support is planned for Q3–Q4 2027.

Next steps toward a real launch: Supabase Auth for accounts, owner-only edit and delete policies, and moving the data to the full model in `schema.sql`.

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | The app: views, map, forms, claim flow |
| `backend-sdk.js` | Data layer: local storage plus optional Supabase sync |
| `supabase/security.sql` | Row Level Security, column access and `claim_item()` for the live tables |
| `schema.sql` | The fuller target data model with PostGIS radius search |
| `api/items.js` | Optional Vercel in-memory feed |
| `sw.js`, `manifest.json` | PWA offline caching and install info |
| `mobile-native.js`, `desktop-native.js`, `capacitor.config.json`, `tauri.conf.json` | Starting points for Capacitor (mobile) and Tauri (desktop) wrappers. Not packaged yet. |
| `weepers_master_specification_bible.md` | Product spec, also as a Word file |
| `terms.md` | Draft terms of service |

## License

Copyright © 2026 Weepers LLC. All rights reserved. The code is public so people can read it, but it isn't open source.
