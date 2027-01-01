# Simhastha City Connect

A minimalist, installable **Progressive Web App (PWA)** for city-by-city Sahaj Yoga volunteer coordination and public program planning across India (starting with **Ujjain**).

## Features
- **Full-Screen City Map (Google Maps Platform):** Opens directly on an interactive map starting with Ujjain, with live search to switch to any city in India.
- **Login-Free Location Sharing (`+` Button):** Volunteers and Sahaj Yogis can pin their home, center, or hub using GPS or by tapping the map — no Google login required. Home coordinates are rounded to ~110 m for neighborhood privacy.
- **Public Volunteer Directory (`Pins`):** Everyone can view and filter shared volunteer locations across the city (private phone/email details are stored separately and never exposed publicly).
- **Program Hotspots (`Hotspots`):** Zero default hotspots are added automatically. Coordinators/admins can create hotspots by tapping the map or searching Google Maps venues on demand, and track status (`Idea`, `Checking`, `Confirmed`, `Completed`).
- **Reach Coverage & Road Routes:** View combined volunteer travel rings (`1–50 km`), check how many volunteers fall inside an event radius (`1–30 km`), and preview road distance and travel time.
- **Admin Dashboard (`Admin`):** Cobalt-blue overview with quick actions, summary cards, reach slider, and Google Sign-In protected admin controls for viewing private contacts, deleting pins, updating hotspot status, and exporting CSV.
- **PWA Support:** Installable on Android, iOS, and desktop via manifest and service worker (`sw.js` caches only the app shell, never map or database API responses).

## Tech Stack
- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, `@vis.gl/react-google-maps`, `lucide-react`
- **Backend:** Express 5 (`server.js`) proxying Google Maps APIs (Geocoding v4, Places API New, Routes API v2) and serving validated public location/hotspot endpoints via Firebase Admin SDK
- **Data & Auth:** Cloud Firestore Enterprise (`sahaja-city-map-db`), Firebase Authentication (Google Sign-In for admin/coordinator controls), audited `firestore.rules`

## Local Development

1. **Install dependencies**
   ```bash
   bun install   # or npm install
   ```

2. **Configure environment**
   Create a `.env` file in the project root (never commit this file):
   ```bash
   VITE_GOOGLE_MAPS_API_KEY=your_restricted_browser_client_key
   VITE_GOOGLE_MAPS_MAP_ID=DEMO_MAP_ID
   GOOGLE_MAPS_API_KEY=your_restricted_server_key
   ```
   Ensure `firebase-applet-config.json` contains your Firebase Web App configuration and `firestoreDatabaseId`.

3. **Build & run**
   ```bash
   bun run build
   bun run start
   ```
   Or run backend and Vite dev server separately:
   ```bash
   bun run server   # http://127.0.0.1:3001
   bun run dev      # http://localhost:5173
   ```

## Security Notes
- Never commit `.env` or server API keys.
- Browser Maps key (`VITE_GOOGLE_MAPS_API_KEY`) should be restricted by HTTP referrers and client SDK targets.
- Server Maps key (`GOOGLE_MAPS_API_KEY`) is used exclusively in `server.js` for Places, Geocoding, and Routes requests.
- Private volunteer contact info is stored separately in `memberContacts` and protected by `firestore.rules`.
