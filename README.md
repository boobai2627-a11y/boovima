# NearMe AI

**NearMe AI** is a responsive local business discovery web application. Its interactive map uses **Leaflet**, **React Leaflet**, **OpenStreetMap**, and **Leaflet MarkerCluster**. Existing place discovery continues to use **Google Geocoding API** and **Google Places API (New)**. **Firebase Authentication** and **Cloud Firestore** provide account and saved-data features.

---

## Core Features

1. **Location Search, Indian PIN Codes & Geolocation**
   - Search by town, area, district, city, landmark, state, or **6-digit Indian PIN code** (e.g., `606202`, `641012`).
   - Rejects non-PIN administrative/RTO codes cleanly with an explanation instead of guessing coordinates.
   - Surfaces selectable location suggestions for ambiguous place names.
   - One-click **Use My Location** using browser geolocation and reverse geocoding.
   - Configurable search radius (`500 m`, `1 km`, `2 km`, `3 km`, `5 km`, `10 km`).

- **Polished Opening Screen**
   - A full-screen NearMe AI intro appears once per browser tab/session and fades to the app after five seconds.
   - The intro uses a transparent pin-and-rings SVG with purple, blue, and teal glows. The real-text title “NEAR ME AI ASSISTANT” uses Space Grotesk with Plus Jakarta Sans/system fallbacks and reveals from right to left, followed by a compact Start button.
   - The Start and small Skip buttons enter the app immediately. Reduced-motion preferences remove animation and transition delays.

2. **Interactive GIS Map**
   - Lazy-loaded React Leaflet map with clustered business markers, category colors, saved pins, popups, a search-radius overlay, zoom, full-screen, and browser geolocation controls.
   - Map search is explicitly submitted to Nominatim; it is not autocomplete. Browser geolocation is requested only when the user chooses **Use My Location**; ongoing tracking does not periodically query public Nominatim. Results are cached in memory and requests are spaced by at least 1.1 seconds per browser.
   - Layers are labeled as standard OpenStreetMap, Esri World Imagery satellite imagery, and OpenTopoMap terrain. Provider attribution remains visible.
   - Route tool searches start/destination addresses, fetches a road route from the configured OSRM-compatible endpoint, draws the route geometry, and lists route steps with road distance and estimated travel time. If the routing provider is unavailable, it shows the direct distance and a dashed fallback line.

3. **Real Nearby Business Search & Details (Google Places API New)**
   - Supports **All Places**, **Restaurants**, **Cafes & Bakeries**, **Grocery Stores**, **Mobile & Electronics**, **Pharmacies**, **Shopping Malls**, **Hospitals**, **Schools**, **Colleges**, **Railway Stations**, **Airports**, **Temples**, and **Other Services**.
   - Displays business name, category, distance (`m` below 1 km, `km` for 1 km+), driving travel time (in hours and minutes when available), address, opening status/hours, rating, and verified Google Places photo gallery when provided.
   - Unavailable fields are honestly shown as `"Not available"`.

4. **Firebase Cloud Storage (Auth, Favorites, Recent Searches, Map Pins & Live Sharing)**
   - **Firebase Authentication:** Email/Password and Google Sign-In.
   - **Cloud Firestore Persistence:** Signed-in users sync **User Profiles**, **Saved Places (Favorites)**, **Recent Searches**, private **Saved Map Locations**, and **Consent-Based Live Location Sharing** sessions in Cloud Firestore.
   - **Consent-Based Live Location Sharing:** Share links (`/invite/<shareId>`) require sign-in, explicit accept/decline, and browser location permission before coordinates are published. Clicking **Stop sharing** immediately clears stored coordinates in Firestore.

---

## Setup & Run Instructions

### Prerequisites
- **Node.js** 18+
- **Google Maps Platform API Key** for existing discovery/details features (enable **Geocoding API**, **Places API (New)**, and **Maps JavaScript API** for legacy driving-time estimates; none of these provide or render the interactive map)
- **Firebase Project** (`chatbot-bac3c`) with:
  - **Authentication** enabled (**Email/Password** and **Google** providers)
  - **Cloud Firestore** database created
  - Security rules from `firestore.rules` deployed or pasted into **Firestore → Rules**

### Installation & Local Development

```powershell
Copy-Item .env.example .env.local
# Add VITE_GOOGLE_MAPS_API_KEY and VITE_FIREBASE_* values in .env.local
npm install
npm run dev
```

Open `http://localhost:5173/`.

### Deploy Firestore Rules (Optional CLI)

```powershell
npx firebase login
npx firebase deploy --only firestore:rules --project chatbot-bac3c
```

### Production Build & Lint

```powershell
npm run lint
npm run build
```

---

## Environment Variables (`.env.example`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_GOOGLE_MAPS_API_KEY` | Yes | Existing Google Geocoding, Places API (New), and optional driving-time details; not used by map rendering, tiles, or map search |
| `VITE_NOMINATIM_ENDPOINT` | No | Nominatim-compatible search/reverse-geocoding endpoint; defaults to `https://nominatim.openstreetmap.org` |
| `VITE_FIREBASE_API_KEY` | Yes | Firebase Web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Yes | Firebase Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Yes | Firebase Project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Yes | Firebase Storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Yes | Firebase Messaging sender ID |
| `VITE_FIREBASE_APP_ID` | Yes | Firebase App ID |
| `VITE_FIREBASE_MEASUREMENT_ID` | No | Firebase Analytics measurement ID |
| `VITE_DEFAULT_RADIUS_METERS` | No | Default search radius in meters (default `2000`) |
| `VITE_GEMINI_API_KEY` | No | Optional Gemini API key for enhanced natural-language parsing |
| `VITE_GEMINI_MODEL` | No | Gemini model name (default `gemini-3.5-flash-lite`) |

Never commit `.env.local` or `.env` to version control.

---

## Billing, Cost Control & API Key Security

- **Billing Required:** Google Maps Platform APIs require an active billing account in Google Cloud; charges may apply above free monthly usage caps.
- **Restrict Your Google API Key:** Restrict by HTTP referrer (`http://localhost:5173/*` and your deployed URL) and enable only the APIs used by existing discovery/details (**Geocoding**, **Places**, and **Maps JavaScript** for driving-time estimates).
- **Quotas & Budgets:** Set daily quotas and billing budget alerts in Google Cloud Console.

## Map Providers & Usage Policies

- **Standard map:** `tile.openstreetmap.org`, attributed to OpenStreetMap contributors. It is a best-effort community tile service: honor caching, do not prefetch or bulk-download tiles, and keep the browser's normal `Referer` behavior. See the [OSMF tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
- **Location search and reverse geocoding:** Map searches require explicit submission. Browser geolocation is requested only after the user chooses **Use My Location**; the coordinates are sent to the configured geocoder. Coarse browser estimates are not treated as precise GPS fixes. Requests are cached and spaced by at least 1.1 seconds per browser. Do not use public Nominatim for autocomplete, bulk geocoding, or confidential queries. Its rate limit is per application, so production deployments with meaningful traffic should configure `VITE_NOMINATIM_ENDPOINT` to a compliant proxy/provider with shared throttling and caching. See the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/).
- **Satellite imagery:** Esri World Imagery tiles are identified as satellite/aerial imagery and display source attribution. Review [Esri's World Imagery service terms](https://goto.arcgisonline.com/maps/World_Imagery) for your deployment and region.
- **Terrain:** OpenTopoMap tiles include OSM/SRTM data and the required CC-BY-SA attribution. See [OpenTopoMap usage and credits](https://opentopomap.org/about).
- **Road routing:** `VITE_ROUTING_ENDPOINT` defaults to the public OSRM demo router. Review the [OSRM demo server usage policy](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server) and configure a compliant shared endpoint for production traffic.
- **Saved map locations:** Records live in `users/{uid}/mapLocations` and are readable/writable only by that signed-in owner. Deploy the updated `firestore.rules` to enable this feature.
