import { getCategoryDef } from '../config/categories';
import { ENV_CONFIG } from '../config/env';
import type {
  BusinessCategoryId,
  OpeningStatus,
  PlacePhoto,
  PlaceResult,
} from '../types/business';
import {
  buildOpenStreetMapUrl,
  calculateDistanceMeters,
  formatTravelDuration,
} from '../utils/distance';
import { ServiceRequestError } from './googleGeocoding';

interface GooglePlacePhotoRaw {
  name: string;
  widthPx?: number;
  heightPx?: number;
  authorAttributions?: Array<{
    displayName?: string;
    uri?: string;
  }>;
}

interface GooglePlaceNew {
  id: string;
  displayName?: {
    text?: string;
    languageCode?: string;
  };
  formattedAddress?: string;
  location?: {
    latitude: number;
    longitude: number;
  };
  types?: string[];
  primaryType?: string;
  primaryTypeDisplayName?: {
    text?: string;
  };
  rating?: number;
  userRatingCount?: number;
  currentOpeningHours?: {
    openNow?: boolean;
    weekdayDescriptions?: string[];
  };
  regularOpeningHours?: {
    openNow?: boolean;
    weekdayDescriptions?: string[];
  };
  nationalPhoneNumber?: string;
  websiteUri?: string;
  googleMapsUri?: string;
  photos?: GooglePlacePhotoRaw[];
}

interface GooglePlacesNearbyResponse {
  places?: GooglePlaceNew[];
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export interface DrivingTravelInfo {
  durationText: string;
  roadDistanceText: string | null;
}

const PLACES_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.types',
  'places.primaryType',
  'places.primaryTypeDisplayName',
  'places.rating',
  'places.userRatingCount',
  'places.currentOpeningHours',
  'places.nationalPhoneNumber',
  'places.websiteUri',
  'places.googleMapsUri',
  'places.photos',
].join(',');

const resultsCache = new Map<string, { timestamp: number; places: PlaceResult[] }>();
const travelCache = new Map<string, DrivingTravelInfo | null>();
let distanceMatrixUnavailable = false;
const CACHE_TTL_MS = 120_000;

export function buildPlacePhotoUrl(
  photoName: string,
  maxWidthPx = 800,
): string | null {
  if (!photoName || !ENV_CONFIG.googleMapsApiKey) return null;
  return `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=${maxWidthPx}&key=${encodeURIComponent(
    ENV_CONFIG.googleMapsApiKey,
  )}`;
}

function mapGoogleTypesToCategory(
  types: string[],
  primaryType: string | undefined,
  requestedCategory: BusinessCategoryId,
): Exclude<BusinessCategoryId, 'all'> {
  const allTypes = new Set([
    ...(primaryType ? [primaryType] : []),
    ...types,
  ]);

  if (allTypes.has('airport') || allTypes.has('international_airport')) {
    return 'airport';
  }
  if (allTypes.has('train_station') || allTypes.has('transit_station')) {
    return 'railway';
  }
  if (allTypes.has('hindu_temple')) {
    return 'temple';
  }
  if (allTypes.has('hospital') || allTypes.has('doctor')) {
    return 'hospital';
  }
  if (allTypes.has('university')) {
    return 'college';
  }
  if (
    allTypes.has('school') ||
    allTypes.has('primary_school') ||
    allTypes.has('secondary_school')
  ) {
    return 'school';
  }
  if (
    allTypes.has('restaurant') ||
    allTypes.has('fast_food_restaurant') ||
    allTypes.has('indian_restaurant') ||
    allTypes.has('meal_takeaway')
  ) {
    return 'restaurant';
  }
  if (allTypes.has('cafe') || allTypes.has('coffee_shop') || allTypes.has('bakery')) {
    return 'cafe';
  }
  if (
    allTypes.has('supermarket') ||
    allTypes.has('grocery_store') ||
    allTypes.has('convenience_store')
  ) {
    return 'grocery';
  }
  if (allTypes.has('cell_phone_store') || allTypes.has('electronics_store')) {
    return 'mobile';
  }
  if (allTypes.has('pharmacy') || allTypes.has('drugstore')) {
    return 'pharmacy';
  }
  if (allTypes.has('shopping_mall') || allTypes.has('department_store')) {
    return 'mall';
  }

  return requestedCategory === 'all' ? 'other' : requestedCategory;
}

function buildOpeningStatus(place: GooglePlaceNew): OpeningStatus {
  const hours = place.currentOpeningHours ?? place.regularOpeningHours;
  if (!hours) {
    return {
      state: 'unknown',
      label: 'Not available',
      rawHours: null,
      weekdayHours: [],
    };
  }

  const today = new Date().getDay(); // 0=Sun..6=Sat; Google weekdayDescriptions starts Monday (0)
  const googleDayIdx = today === 0 ? 6 : today - 1;
  const weekdayHours = hours.weekdayDescriptions ?? [];
  const todayDesc = weekdayHours[googleDayIdx] ?? null;

  if (hours.openNow === true) {
    return {
      state: 'open',
      label: 'Open now',
      rawHours: todayDesc,
      weekdayHours,
    };
  }
  if (hours.openNow === false) {
    return {
      state: 'closed',
      label: 'Closed now',
      rawHours: todayDesc,
      weekdayHours,
    };
  }

  return {
    state: 'unknown',
    label: todayDesc ? 'Hours listed' : 'Not available',
    rawHours: todayDesc,
    weekdayHours,
  };
}

export async function fetchNearbyPlaces(params: {
  lat: number;
  lon: number;
  radiusMeters: number;
  categoryId: BusinessCategoryId;
  keyword?: string | null;
  signal?: AbortSignal;
}): Promise<PlaceResult[]> {
  const { lat, lon, radiusMeters, categoryId, keyword, signal } = params;

  if (!ENV_CONFIG.googleMapsApiKey) {
    throw new ServiceRequestError(
      'Google Maps API key is missing. Add VITE_GOOGLE_MAPS_API_KEY to .env.local and restart the dev server.',
      'MISSING_KEY',
    );
  }

  const trimmedKeyword = keyword?.trim() || '';
  const clampedRadius = Math.min(50000, Math.max(100, Math.round(radiusMeters)));
  const cacheKey = `${lat.toFixed(4)}:${lon.toFixed(4)}:${clampedRadius}:${categoryId}:${trimmedKeyword.toLowerCase()}`;

  const cached = resultsCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.places;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      throw new DOMException('Aborted', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const endpoint = trimmedKeyword
      ? 'https://places.googleapis.com/v1/places:searchText'
      : 'https://places.googleapis.com/v1/places:searchNearby';

    const categoryDef = getCategoryDef(categoryId);
    const bodyPayload = trimmedKeyword
      ? {
          textQuery: trimmedKeyword,
          maxResultCount: 20,
          rankPreference: 'DISTANCE',
          locationBias: {
            circle: {
              center: {
                latitude: lat,
                longitude: lon,
              },
              radius: clampedRadius,
            },
          },
        }
      : {
          includedTypes: categoryDef.googlePlaceTypes,
          maxResultCount: 20,
          rankPreference: 'DISTANCE',
          locationRestriction: {
            circle: {
              center: {
                latitude: lat,
                longitude: lon,
              },
              radius: clampedRadius,
            },
          },
        };

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': ENV_CONFIG.googleMapsApiKey,
        'X-Goog-FieldMask': PLACES_FIELD_MASK,
      },
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });

    const data = (await response.json()) as GooglePlacesNearbyResponse;

    if (!response.ok || data.error) {
      const apiMsg = data.error?.message || `Places API returned HTTP ${response.status}.`;
      if (response.status === 401 || response.status === 403) {
        throw new ServiceRequestError(
          `${apiMsg} Ensure Places API (New) is enabled and HTTP referrer restrictions allow this origin.`,
          'AUTH',
        );
      }
      if (response.status === 429) {
        throw new ServiceRequestError(
          'Google Places API rate limit reached. Please wait a moment and try again.',
          'RATE_LIMIT',
        );
      }
      throw new ServiceRequestError(apiMsg, 'SERVER');
    }

    const rawPlaces = data.places ?? [];
    const places: PlaceResult[] = rawPlaces
      .filter((item) => item.location && item.displayName?.text)
      .map((item) => {
        const pLat = item.location!.latitude;
        const pLon = item.location!.longitude;
        const mappedCat = mapGoogleTypesToCategory(
          item.types ?? [],
          item.primaryType,
          categoryId,
        );
        const catDef = getCategoryDef(mappedCat);
        const rawTag =
          item.primaryTypeDisplayName?.text ||
          item.primaryType?.replace(/_/g, ' ') ||
          catDef.shortLabel;

        const photos: PlacePhoto[] = (item.photos ?? [])
          .filter((ph) => Boolean(ph.name))
          .slice(0, 6)
          .map((ph) => ({
            name: ph.name,
            widthPx: ph.widthPx,
            heightPx: ph.heightPx,
            attribution: ph.authorAttributions?.[0]?.displayName ?? null,
          }));

        return {
          id: item.id,
          name: item.displayName!.text!,
          isUnnamed: false,
          categoryId: mappedCat,
          categoryLabel: catDef.label,
          rawCategoryTag: rawTag,
          lat: pLat,
          lon: pLon,
          distanceMeters: calculateDistanceMeters(lat, lon, pLat, pLon),
          address: item.formattedAddress ?? null,
          openingStatus: buildOpeningStatus(item),
          rating: typeof item.rating === 'number' ? item.rating.toFixed(1) : null,
          ratingCount:
            typeof item.userRatingCount === 'number'
              ? item.userRatingCount
              : null,
          phone: item.nationalPhoneNumber ?? null,
          website: item.websiteUri ?? null,
          photos,
          established: null,
          cuisine: null,
          brand: null,
          wheelchair: null,
          takeaway: null,
          delivery: null,
          sourceUrl:
            buildOpenStreetMapUrl(pLat, pLon),
          openStreetMapUrl: buildOpenStreetMapUrl(pLat, pLon),
        };
      });

    places.sort((a, b) => a.distanceMeters - b.distanceMeters);
    resultsCache.set(cacheKey, { timestamp: Date.now(), places });
    return places;
  } catch (err) {
    if (err instanceof ServiceRequestError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (signal?.aborted) throw err;
      throw new ServiceRequestError(
        'Nearby business search timed out. Please retry or adjust the radius.',
        'TIMEOUT',
      );
    }
    throw new ServiceRequestError(
      'Unable to connect to Google Places API (New). Check your internet connection.',
      'NETWORK',
    );
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Fetches real driving travel time for a single opened business detail view
 * via Google Maps DistanceMatrixService. Returns null gracefully if unavailable.
 */
export async function fetchDrivingTravelTime(
  originLat: number,
  originLon: number,
  destLat: number,
  destLon: number,
): Promise<DrivingTravelInfo | null> {
  const key = `${originLat.toFixed(4)},${originLon.toFixed(4)}->${destLat.toFixed(4)},${destLon.toFixed(4)}`;
  if (travelCache.has(key)) {
    return travelCache.get(key) ?? null;
  }

  if (
    distanceMatrixUnavailable ||
    typeof window === 'undefined' ||
    !window.google?.maps?.DistanceMatrixService
  ) {
    return null;
  }

  try {
    const service = new window.google.maps.DistanceMatrixService();
    const response = await service.getDistanceMatrix({
      origins: [{ lat: originLat, lng: originLon }],
      destinations: [{ lat: destLat, lng: destLon }],
      travelMode: window.google.maps.TravelMode.DRIVING,
    });

    const element = response.rows?.[0]?.elements?.[0];
    if (!element || element.status !== 'OK' || !element.duration?.value) {
      travelCache.set(key, null);
      return null;
    }

    const info: DrivingTravelInfo = {
      durationText: formatTravelDuration(element.duration.value),
      roadDistanceText: element.distance?.value
        ? element.distance.value < 1000
          ? `${Math.round(element.distance.value)} m`
          : `${Number((element.distance.value / 1000).toFixed(1))} km`
        : null,
    };
    travelCache.set(key, info);
    return info;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/REQUEST_DENIED|LegacyApiNotActivated|not enabled/i.test(msg)) {
      distanceMatrixUnavailable = true;
    }
    travelCache.set(key, null);
    return null;
  }
}
