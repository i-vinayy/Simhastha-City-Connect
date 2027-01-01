import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(path.join(__dirname, '.env'));
} catch (err) {
  if (err?.code !== 'ENOENT') throw err;
}

let adminDb = null;
try {
  const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
  const firebaseConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const adminApp = getApps()[0] ?? initializeApp({ projectId: firebaseConfig.projectId });
  adminDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
} catch (err) {
  console.warn('Firestore Admin SDK initialization skipped:', err?.message || err);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '16kb' }));

// Simple sliding-window rate limiter for public location submissions
const submitBuckets = new Map();
const SUBMIT_WINDOW_MS = 10 * 60 * 1000;
const SUBMIT_MAX_PER_WINDOW = 25;

function isRateLimited(ip) {
  const now = Date.now();
  const key = String(ip || 'unknown');
  const entries = (submitBuckets.get(key) || []).filter((ts) => now - ts < SUBMIT_WINDOW_MS);
  if (entries.length >= SUBMIT_MAX_PER_WINDOW) {
    submitBuckets.set(key, entries);
    return true;
  }
  entries.push(now);
  submitBuckets.set(key, entries);
  return false;
}

const SOLUTION_ID = 'gmp_git_agentskills_v1';
const TRAVEL_MODES = new Set(['DRIVE', 'WALK', 'BICYCLE', 'TRANSIT', 'TWO_WHEELER']);
const MODE_ALIAS = { DRIVING: 'DRIVE', WALKING: 'WALK', BICYCLING: 'BICYCLE' };
const PLACE_ID_RE = /^[A-Za-z0-9_-]{1,256}$/;
const CITY_KEY_RE = /^[a-z0-9-]{1,80}$/;
const PUBLIC_ROLES = new Set(['sahaj_yogi', 'volunteer']);
const LOCATION_TYPES = new Set(['home', 'center', 'hub']);
const AVAILABILITIES = new Set(['weekdays', 'weekends', 'both']);
const PHONE_RE = /^[+0-9() .-]{1,40}$/;
const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@([a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

const ALLOWED_PLACE_TYPES = new Set([
  'park',
  'garden',
  'community_center',
  'event_venue',
  'school',
  'university',
  'performing_arts_theater',
  'place_of_worship',
  'hindu_temple',
  'tourist_attraction',
  'cultural_center',
  'civic_building',
  'locality',
]);

const toLatLng = (c) => {
  const latitude = Number(c?.latitude ?? c?.lat);
  const longitude = Number(c?.longitude ?? c?.lng);
  return Number.isFinite(latitude) &&
    Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) &&
    Math.abs(longitude) <= 180
    ? { latitude, longitude }
    : null;
};

const toWaypoint = (w) => {
  if (typeof w === 'string' && w.trim() && w.length <= 300) {
    return { address: w.trim() };
  }
  const placeId = typeof w?.placeId === 'string' ? w.placeId.replace(/^places\//, '') : '';
  if (PLACE_ID_RE.test(placeId)) {
    return { placeId };
  }
  const latLng = toLatLng(w);
  return latLng ? { location: { latLng } } : null;
};

function sanitizePublicLocation(docId, data) {
  return {
    id: docId,
    ownerId: 'public',
    displayName: data.displayName,
    role: data.role,
    locationType: data.locationType,
    cityKey: data.cityKey,
    cityName: data.cityName,
    ...(data.stateName ? { stateName: data.stateName } : {}),
    areaLabel: data.areaLabel,
    lat: data.lat,
    lng: data.lng,
    reachKm: data.reachKm,
    availability: data.availability,
    ...(data.notes ? { notes: data.notes } : {}),
    isShared: true,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

function sanitizePublicHotspot(docId, data) {
  return {
    id: docId,
    ownerId: 'coordinator',
    organizerName: data.organizerName,
    cityKey: data.cityKey,
    cityName: data.cityName,
    title: data.title,
    spotType: data.spotType,
    addressLabel: data.addressLabel,
    ...(data.placeId ? { placeId: data.placeId } : {}),
    lat: data.lat,
    lng: data.lng,
    targetRadiusKm: data.targetRadiusKm,
    ...(data.capacityEstimate ? { capacityEstimate: data.capacityEstimate } : {}),
    status: data.status,
    ...(data.scheduledDate ? { scheduledDate: data.scheduledDate } : {}),
    ...(data.notes ? { notes: data.notes } : {}),
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

async function forwardMaps(res, { url, fieldMask, body }) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'Google Maps server key is not configured. Set GOOGLE_MAPS_API_KEY on the server.',
    });
  }
  try {
    const resp = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(fieldMask ? { 'X-Goog-FieldMask': fieldMask } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return res.status(resp.status).json({
        error: data?.error?.message ?? data?.error_message ?? `Google Maps API error (${resp.status}).`,
      });
    }
    return res.status(200).json(data);
  } catch {
    return res.status(502).json({ error: 'Failed to reach Google Maps API.' });
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mapsConfigured: Boolean(process.env.GOOGLE_MAPS_API_KEY),
    firestoreReady: Boolean(adminDb),
  });
});

// Public non-PII list of shared city pins (no login required)
app.get('/api/locations', async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database service unavailable.' });
  }
  const cityKey = typeof req.query?.cityKey === 'string' ? req.query.cityKey.trim() : '';
  if (!CITY_KEY_RE.test(cityKey)) {
    return res.status(400).json({ error: 'Valid cityKey is required.' });
  }
  try {
    const snap = await adminDb
      .collection('memberLocations')
      .where('cityKey', '==', cityKey)
      .where('isShared', '==', true)
      .limit(300)
      .get();
    const items = snap.docs.map((d) => sanitizePublicLocation(d.id, d.data()));
    return res.status(200).json({ locations: items });
  } catch (err) {
    console.error('GET /api/locations failed:', err?.message || err);
    return res.status(500).json({ error: 'Unable to load shared city locations.' });
  }
});

// Public location submission endpoint (no Google login required for regular users)
app.post('/api/locations', async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database service unavailable.' });
  }
  if (isRateLimited(req.ip)) {
    return res.status(429).json({ error: 'Too many submissions. Please try again in a few minutes.' });
  }

  const body = req.body || {};
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  const role = PUBLIC_ROLES.has(body.role) ? body.role : 'sahaj_yogi';
  const locationType = LOCATION_TYPES.has(body.locationType) ? body.locationType : '';
  const cityKey = typeof body.cityKey === 'string' ? body.cityKey.trim() : '';
  const cityName = typeof body.cityName === 'string' ? body.cityName.trim() : '';
  const stateName = typeof body.stateName === 'string' ? body.stateName.trim().slice(0, 80) : '';
  const areaLabel = typeof body.areaLabel === 'string' ? body.areaLabel.trim() : '';
  const coords = toLatLng({ lat: body.lat, lng: body.lng });
  const reachKmNum = Number(body.reachKm);
  const availability = AVAILABILITIES.has(body.availability) ? body.availability : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 240) : '';
  const isShared = body.isShared === true;
  const contactPhone = typeof body.contactPhone === 'string' ? body.contactPhone.trim() : '';
  const contactEmail = typeof body.contactEmail === 'string' ? body.contactEmail.trim() : '';

  if (!displayName || displayName.length > 80) {
    return res.status(400).json({ error: 'Name (1-80 characters) is required.' });
  }
  if (!locationType || !availability) {
    return res.status(400).json({ error: 'Valid locationType and availability are required.' });
  }
  if (!CITY_KEY_RE.test(cityKey) || !cityName || cityName.length > 80) {
    return res.status(400).json({ error: 'Valid city information is required.' });
  }
  if (!areaLabel || areaLabel.length > 160) {
    return res.status(400).json({ error: 'Colony / Area / Landmark (1-160 characters) is required.' });
  }
  if (!coords) {
    return res.status(400).json({ error: 'Valid latitude and longitude are required.' });
  }
  if (!Number.isFinite(reachKmNum) || reachKmNum < 1 || reachKmNum > 100) {
    return res.status(400).json({ error: 'Travel reach must be between 1 and 100 km.' });
  }
  if (!isShared) {
    return res.status(400).json({ error: 'Consent is required to share this pin on the city map.' });
  }
  if (contactPhone && (!PHONE_RE.test(contactPhone) || !/[0-9]/.test(contactPhone))) {
    return res.status(400).json({ error: 'Enter a valid phone number or leave it blank.' });
  }
  if (contactEmail && (contactEmail.length > 120 || !EMAIL_RE.test(contactEmail))) {
    return res.status(400).json({ error: 'Enter a valid email address or leave it blank.' });
  }

  // Round home coordinates server-side to ~110m (3 decimals) for neighborhood privacy
  const lat = locationType === 'home' ? Number(coords.latitude.toFixed(3)) : coords.latitude;
  const lng = locationType === 'home' ? Number(coords.longitude.toFixed(3)) : coords.longitude;
  const reachKm = Math.round(reachKmNum);
  const now = new Date().toISOString();

  const docRef = adminDb.collection('memberLocations').doc();
  const record = {
    ownerId: 'public',
    displayName,
    role,
    locationType,
    cityKey,
    cityName,
    ...(stateName ? { stateName } : {}),
    areaLabel,
    lat,
    lng,
    reachKm,
    availability,
    ...(notes ? { notes } : {}),
    isShared: true,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const batch = adminDb.batch();
    batch.set(docRef, record);
    if (contactPhone || contactEmail) {
      batch.set(adminDb.collection('memberContacts').doc(docRef.id), {
        ownerId: 'public',
        cityKey,
        ...(contactPhone ? { contactPhone } : {}),
        ...(contactEmail ? { contactEmail } : {}),
        updatedAt: now,
      });
    }
    await batch.commit();
    return res.status(201).json({ location: sanitizePublicLocation(docRef.id, record) });
  } catch (err) {
    console.error('POST /api/locations failed:', err?.message || err);
    return res.status(500).json({ error: 'Failed to save your location.' });
  }
});

// Public non-PII list of coordinator-created program hotspots (no login required to view)
app.get('/api/hotspots', async (req, res) => {
  if (!adminDb) {
    return res.status(503).json({ error: 'Database service unavailable.' });
  }
  const cityKey = typeof req.query?.cityKey === 'string' ? req.query.cityKey.trim() : '';
  if (!CITY_KEY_RE.test(cityKey)) {
    return res.status(400).json({ error: 'Valid cityKey is required.' });
  }
  try {
    const snap = await adminDb
      .collection('programHotspots')
      .where('cityKey', '==', cityKey)
      .limit(200)
      .get();
    const items = snap.docs.map((d) => sanitizePublicHotspot(d.id, d.data()));
    return res.status(200).json({ hotspots: items });
  } catch (err) {
    console.error('GET /api/hotspots failed:', err?.message || err);
    return res.status(500).json({ error: 'Unable to load saved hotspots.' });
  }
});

app.get('/api/geocode', (req, res) => {
  const address = typeof req.query?.address === 'string' ? req.query.address.trim() : '';
  if (!address || address.length > 300) {
    return res.status(400).json({ error: 'address (1-300 chars) is required.' });
  }
  const u = new URL('https://geocode.googleapis.com/v4/geocode/address');
  u.searchParams.set('address.addressLines', address);
  u.searchParams.set('address.regionCode', 'IN');
  u.searchParams.set('languageCode', 'en');
  return forwardMaps(res, {
    url: u.toString(),
    fieldMask:
      'results.placeId,results.formattedAddress,results.location,results.viewport,results.addressComponents',
  });
});

app.get('/api/geocode/reverse', (req, res) => {
  const coords = toLatLng({ lat: req.query?.lat, lng: req.query?.lng });
  if (!coords) {
    return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
  }
  const u = new URL('https://geocode.googleapis.com/v4/geocode/location');
  u.searchParams.set('location.latitude', String(coords.latitude));
  u.searchParams.set('location.longitude', String(coords.longitude));
  u.searchParams.set('languageCode', 'en');
  return forwardMaps(res, {
    url: u.toString(),
    fieldMask:
      'results.placeId,results.formattedAddress,results.location,results.addressComponents',
  });
});

app.post('/api/places/search', (req, res) => {
  const textQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  if (!textQuery || textQuery.length > 200) {
    return res.status(400).json({ error: 'query (1-200 chars) is required.' });
  }
  const radius = Math.min(Math.max(Number(req.body?.radiusMeters) || 12000, 500), 50000);
  const center = toLatLng(req.body?.center);
  const pageSize = Math.min(Math.max(Math.round(Number(req.body?.pageSize) || 15), 1), 20);
  return forwardMaps(res, {
    url: 'https://places.googleapis.com/v1/places:searchText',
    fieldMask:
      'places.id,places.displayName,places.formattedAddress,places.location,places.primaryTypeDisplayName,places.rating,places.userRatingCount,places.googleMapsUri',
    body: {
      textQuery,
      pageSize,
      languageCode: 'en',
      regionCode: 'IN',
      ...(center ? { locationBias: { circle: { center, radius } } } : {}),
    },
  });
});

app.post('/api/places/nearby', (req, res) => {
  const center = toLatLng(req.body?.center);
  if (!center) {
    return res.status(400).json({ error: 'Valid center { lat, lng } is required.' });
  }
  const radius = Math.min(Math.max(Number(req.body?.radiusMeters) || 8000, 500), 50000);
  const rawTypes = Array.isArray(req.body?.includedTypes) ? req.body.includedTypes : ['park'];
  const includedTypes = rawTypes.filter((t) => typeof t === 'string' && ALLOWED_PLACE_TYPES.has(t));
  if (includedTypes.length === 0) {
    return res.status(400).json({ error: 'At least one supported place type is required.' });
  }
  const maxResultCount = Math.min(Math.max(Math.round(Number(req.body?.maxResultCount) || 15), 1), 20);
  return forwardMaps(res, {
    url: 'https://places.googleapis.com/v1/places:searchNearby',
    fieldMask:
      'places.id,places.displayName,places.formattedAddress,places.location,places.primaryTypeDisplayName,places.rating,places.userRatingCount,places.googleMapsUri',
    body: {
      includedTypes,
      maxResultCount,
      languageCode: 'en',
      regionCode: 'IN',
      locationRestriction: {
        circle: { center, radius },
      },
    },
  });
});

app.post('/api/places/autocomplete', (req, res) => {
  const input = typeof req.body?.input === 'string' ? req.body.input.trim() : '';
  if (input.length < 2 || input.length > 200) {
    return res.status(400).json({ error: 'input (2-200 chars) is required.' });
  }
  const sessionToken =
    typeof req.body?.sessionToken === 'string' && req.body.sessionToken.length <= 128
      ? req.body.sessionToken
      : undefined;
  const rawTypes = Array.isArray(req.body?.includedPrimaryTypes)
    ? req.body.includedPrimaryTypes.filter((t) => typeof t === 'string' && ALLOWED_PLACE_TYPES.has(t))
    : undefined;
  const center = toLatLng(req.body?.center);
  const radius = Math.min(Math.max(Number(req.body?.radiusMeters) || 25000, 1000), 50000);

  return forwardMaps(res, {
    url: 'https://places.googleapis.com/v1/places:autocomplete',
    fieldMask:
      'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat',
    body: {
      input,
      includedRegionCodes: ['in'],
      languageCode: 'en',
      ...(sessionToken ? { sessionToken } : {}),
      ...(rawTypes && rawTypes.length > 0 ? { includedPrimaryTypes: rawTypes } : {}),
      ...(center ? { locationBias: { circle: { center, radius } } } : {}),
    },
  });
});

app.get('/api/places/:placeId', (req, res) => {
  const placeId = String(req.params.placeId).replace(/^places\//, '');
  if (!PLACE_ID_RE.test(placeId)) {
    return res.status(400).json({ error: 'Invalid placeId.' });
  }
  const u = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
  u.searchParams.set('languageCode', 'en');
  if (typeof req.query.sessionToken === 'string' && req.query.sessionToken.length <= 128) {
    u.searchParams.set('sessionToken', req.query.sessionToken);
  }
  return forwardMaps(res, {
    url: u.toString(),
    fieldMask: 'id,displayName,formattedAddress,location,viewport,addressComponents,googleMapsUri',
  });
});

app.post('/api/routes', (req, res) => {
  const origin = toWaypoint(req.body?.origin);
  const destination = toWaypoint(req.body?.destination);
  const raw =
    req.body?.travelMode === undefined
      ? 'DRIVE'
      : typeof req.body.travelMode === 'string'
        ? req.body.travelMode.toUpperCase()
        : '';
  const travelMode = MODE_ALIAS[raw] ?? raw;
  if (!origin || !destination || !TRAVEL_MODES.has(travelMode)) {
    return res.status(400).json({ error: 'Valid origin, destination, and travelMode are required.' });
  }
  return forwardMaps(res, {
    url: 'https://routes.googleapis.com/directions/v2:computeRoutes',
    fieldMask:
      'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.viewport',
    body: {
      origin,
      destination,
      travelMode,
      languageCode: 'en',
      units: 'METRIC',
    },
  });
});

const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));
app.use((req, res, next) =>
  req.method !== 'GET' || req.path.startsWith('/api/')
    ? next()
    : res.sendFile(path.join(distDir, 'index.html'), (err) => err && next())
);

const portArg = process.argv.find((a) => a.startsWith('--port='))?.split('=')[1];
const port = Number(process.env.PORT || portArg) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () => console.log(`Sahaj City Connect listening on http://localhost:${port}`));
