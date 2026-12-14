const parsedDefaultRadius = Number(import.meta.env.VITE_DEFAULT_RADIUS_METERS);

export const ENV_CONFIG = {
  googleMapsApiKey: (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim(),
  nominatimEndpoint:
    (import.meta.env.VITE_NOMINATIM_ENDPOINT || '')
    .trim()
    .replace(/\/+$/, '') || 'https://nominatim.openstreetmap.org',
  routingEndpoint:
    (import.meta.env.VITE_ROUTING_ENDPOINT || '')
      .trim()
      .replace(/\/+$/, '') || 'https://router.project-osrm.org',
  defaultRadiusMeters:
    Number.isFinite(parsedDefaultRadius) && parsedDefaultRadius >= 200
      ? parsedDefaultRadius
      : 2000,
  geminiApiKey: (import.meta.env.VITE_GEMINI_API_KEY || '').trim(),
  geminiModel: (
    import.meta.env.VITE_GEMINI_MODEL || 'gemini-3.5-flash-lite'
  ).trim(),
  firebase: {
    apiKey: (import.meta.env.VITE_FIREBASE_API_KEY || '').trim(),
    authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
    projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim(),
    storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '').trim(),
    messagingSenderId: (
      import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || ''
    ).trim(),
    appId: (import.meta.env.VITE_FIREBASE_APP_ID || '').trim(),
    measurementId: (
      import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || ''
    ).trim(),
  },
} as const;

export const RADIUS_OPTIONS = [
  { label: '500 m', value: 500 },
  { label: '1 km', value: 1000 },
  { label: '2 km', value: 2000 },
  { label: '3 km', value: 3000 },
  { label: '5 km', value: 5000 },
  { label: '10 km', value: 10000 },
] as const;
