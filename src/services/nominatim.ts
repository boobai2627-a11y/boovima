import { ENV_CONFIG } from '../config/env';
import type { LocationPoint } from '../types/business';

interface NominatimSearchResult {
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
}

interface NominatimReverseResult {
  display_name?: string;
  name?: string;
}

const REQUEST_INTERVAL_MS = 1100;
const searchCache = new Map<string, LocationPoint>();
const reverseCache = new Map<string, LocationPoint>();
let lastRequestStartedAt = 0;
let requestQueue: Promise<void> = Promise.resolve();

function validCoordinates(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    Number.isFinite(lon) &&
    lon >= -180 &&
    lon <= 180
  );
}

function cacheLocation(
  cache: Map<string, LocationPoint>,
  key: string,
  location: LocationPoint,
): void {
  if (cache.size >= 100) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, location);
}

function waitForRateLimit(): Promise<void> {
  const next = requestQueue.then(async () => {
    const waitMs =
      lastRequestStartedAt + REQUEST_INTERVAL_MS - Date.now();
    if (waitMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
    }
    lastRequestStartedAt = Date.now();
  });
  requestQueue = next.catch(() => undefined);
  return next;
}

export async function searchNominatimLocation(
  rawQuery: string,
): Promise<LocationPoint> {
  const query = rawQuery.trim();
  if (query.length < 2 || query.length > 200) {
    throw new Error('Enter a location between 2 and 200 characters.');
  }

  const cacheKey = query.toLocaleLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  await waitForRateLimit();
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    limit: '1',
    addressdetails: '1',
  });
  const response = await fetch(
    `${ENV_CONFIG.nominatimEndpoint}/search?${params.toString()}`,
    {
      headers: { Accept: 'application/json' },
    },
  );

  if (response.status === 429) {
    throw new Error(
      'Location search is temporarily rate-limited. Please wait before searching again.',
    );
  }
  if (!response.ok) {
    throw new Error(
      `OpenStreetMap location search failed (HTTP ${response.status}).`,
    );
  }

  const results = (await response.json()) as NominatimSearchResult[];
  const result = results[0];
  if (!result) {
    throw new Error(
      `No location found for "${query}". Try adding a city or region.`,
    );
  }

  const lat = Number(result.lat);
  const lon = Number(result.lon);
  if (!validCoordinates(lat, lon)) {
    throw new Error('The location service returned invalid coordinates.');
  }

  const point: LocationPoint = {
    lat,
    lon,
    label:
      result.name ||
      result.display_name.split(',').slice(0, 2).join(',').trim(),
    displayName: result.display_name,
    source: 'search',
  };
  cacheLocation(searchCache, cacheKey, point);
  return point;
}

export async function reverseNominatimLocation(
  lat: number,
  lon: number,
): Promise<LocationPoint> {
  if (!validCoordinates(lat, lon)) {
    throw new Error('Location coordinates are invalid.');
  }

  const cacheKey = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached) return { ...cached, lat, lon };

  await waitForRateLimit();
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    format: 'jsonv2',
    addressdetails: '1',
    zoom: '18',
  });
  const response = await fetch(
    `${ENV_CONFIG.nominatimEndpoint}/reverse?${params.toString()}`,
    {
      headers: { Accept: 'application/json' },
    },
  );

  if (response.status === 429) {
    throw new Error(
      'Location lookup is temporarily rate-limited. Please wait before trying again.',
    );
  }
  if (!response.ok) {
    throw new Error(
      `OpenStreetMap reverse geocoding failed (HTTP ${response.status}).`,
    );
  }

  const result = (await response.json()) as NominatimReverseResult;
  if (!result.display_name) {
    throw new Error('No address was found for the current coordinates.');
  }

  const point: LocationPoint = {
    lat,
    lon,
    label:
      result.name ||
      result.display_name.split(',').slice(0, 2).join(',').trim(),
    displayName: result.display_name,
    source: 'geolocation',
  };
  cacheLocation(reverseCache, cacheKey, point);
  return point;
}
