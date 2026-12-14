import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'react-leaflet-cluster/dist/assets/MarkerCluster.css';
import 'react-leaflet-cluster/dist/assets/MarkerCluster.Default.css';
import {
  Crosshair,
  Layers,
  LocateFixed,
  MapPin,
  Maximize,
  Pencil,
  Plus,
  Route,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import MarkerClusterGroup from 'react-leaflet-cluster';
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { CATEGORIES, getCategoryDef } from '../config/categories';
import { searchNominatimLocation } from '../services/nominatim';
import {
  fetchRoadRoute,
  type RoadRoute,
} from '../services/routing';
import type {
  LocationPoint,
  PlaceResult,
  SavedMapLocation,
  SavedMapLocationInput,
  ThemeMode,
} from '../types/business';
import {
  calculateDistanceMeters,
  formatDistance,
  formatTravelDuration,
} from '../utils/distance';

interface MapViewProps {
  centerLocation: LocationPoint | null;
  radiusMeters: number;
  places: PlaceResult[];
  selectedPlace: PlaceResult | null;
  liveFriendLocation?: {
    label: string;
    lat: number;
    lon: number;
    lastUpdatedAt: number | null;
  } | null;
  savedLocations: SavedMapLocation[];
  currentUserId: string | null;
  isLocating: boolean;
  mapLocationsError: string | null;
  theme: ThemeMode;
  onSelectPlace: (place: PlaceResult) => void;
  onOpenDetails: (place: PlaceResult) => void;
  onSearchLocation: (location: LocationPoint) => Promise<void>;
  onRequestLocation: () => Promise<void>;
  onSaveLocation: (
    location: SavedMapLocationInput,
    existingId?: string,
  ) => Promise<void>;
  onDeleteLocation: (id: string) => Promise<void>;
  onOpenAccount: () => void;
}

type MapLayer = 'standard' | 'satellite' | 'terrain';

interface RoutePoint {
  id: string;
  label: string;
  lat: number;
  lon: number;
}

type RouteEndpoint = 'start' | 'end';

const DEFAULT_CENTER: [number, number] = [11.1271, 78.6569];
const TAMIL_NADU_BOUNDS: L.LatLngBoundsExpression = [
  [8.08, 76.23],
  [13.56, 80.35],
];

const TILE_LAYERS: Record<
  MapLayer,
  { label: string; url: string; attribution: string; maxZoom: number }
> = {
  standard: {
    label: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
    maxZoom: 19,
  },
  satellite: {
    label: 'Satellite imagery',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Source: <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>, Vantor, Earthstar Geographics, and the GIS User Community',
    maxZoom: 19,
  },
  terrain: {
    label: 'Terrain',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      'Map data: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>, SRTM | Map style: &copy; <a href="https://opentopomap.org/" target="_blank" rel="noopener noreferrer">OpenTopoMap</a> (CC-BY-SA)',
    maxZoom: 17,
  },
};

function createPinIcon(
  color: string,
  categorySymbol: string,
  selected = false,
): L.DivIcon {
  const size = selected ? 36 : 30;
  return L.divIcon({
    className: 'nearme-leaflet-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size - 2],
    popupAnchor: [0, -(size - 4)],
    html: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 34" width="${size}" height="${size}" style="display:block;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.42))">
      ${selected ? '<circle cx="16" cy="14" r="13" fill="rgba(13,148,136,0.22)" />' : ''}
      <path d="M16 2C9.9 2 5 6.9 5 13c0 8.1 11 19 11 19s11-10.9 11-19c0-6.1-4.9-11-11-11z" fill="${color}" stroke="${selected ? '#0f766e' : '#ffffff'}" stroke-width="${selected ? 2.6 : 1.8}"/>
      <circle cx="16" cy="13" r="5.2" fill="#ffffff"/>
      <text x="16" y="16" text-anchor="middle" font-family="sans-serif" font-size="8" font-weight="700" fill="${color}">${categorySymbol}</text>
    </svg>`,
  });
}

function createLocationIcon(): L.DivIcon {
  return L.divIcon({
    className: 'nearme-leaflet-center',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34" width="34" height="34">
      <circle cx="17" cy="17" r="15" fill="rgba(6,182,212,0.22)" stroke="#0891b2" stroke-width="1.5"/>
      <circle cx="17" cy="17" r="7" fill="#06b6d4" stroke="#ffffff" stroke-width="2.5"/>
    </svg>`,
  });
}

function MapBehavior({
  centerLocation,
  places,
  selectedPlace,
  routeCoordinates,
}: {
  centerLocation: LocationPoint | null;
  places: PlaceResult[];
  selectedPlace: PlaceResult | null;
  routeCoordinates: [number, number][] | null;
}) {
  const map = useMap();
  const routeStartLat = routeCoordinates?.[0][0];
  const routeStartLon = routeCoordinates?.[0][1];
  const routeEndLat = routeCoordinates?.[1][0];
  const routeEndLon = routeCoordinates?.[1][1];

  useEffect(() => {
    if (selectedPlace) {
      map.flyTo(
        [selectedPlace.lat, selectedPlace.lon],
        Math.max(map.getZoom(), 15),
        { duration: 0.35 },
      );
    } else if (
      routeStartLat !== undefined &&
      routeStartLon !== undefined &&
      routeEndLat !== undefined &&
      routeEndLon !== undefined
    ) {
      map.fitBounds(
        [
          [routeStartLat, routeStartLon],
          [routeEndLat, routeEndLon],
        ],
        { padding: [56, 56], maxZoom: 15 },
      );
    } else if (places.length > 0) {
      const positions = places.map(
        (place) => [place.lat, place.lon] as [number, number],
      );
      if (centerLocation) {
        positions.push([centerLocation.lat, centerLocation.lon]);
      }
      const bounds = L.latLngBounds(
        positions,
      );
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
    } else if (centerLocation) {
      map.setView(
        [centerLocation.lat, centerLocation.lon],
        Math.max(map.getZoom(), 13),
        { animate: true },
      );
    } else {
      map.fitBounds(TAMIL_NADU_BOUNDS, { padding: [32, 32] });
    }

  }, [
    centerLocation,
    map,
    places,
    routeEndLat,
    routeEndLon,
    routeStartLat,
    routeStartLon,
    selectedPlace,
  ]);

  return null;
}

function MapClickHandler({
  isAddingMarker,
  onPick,
}: {
  isAddingMarker: boolean;
  onPick: (point: [number, number]) => void;
}) {
  useMapEvents({
    click(event) {
      if (isAddingMarker) {
        onPick([event.latlng.lat, event.latlng.lng]);
      }
    },
  });
  return null;
}

function PopupCard({
  title,
  category,
  description,
  onDetails,
}: {
  title: string;
  category: string;
  description: string;
  onDetails?: () => void;
}) {
  return (
    <div className="min-w-[190px] max-w-[250px] font-sans">
      <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-teal-700">
        {category}
      </div>
      <div className="mb-1 text-sm font-bold text-slate-900">{title}</div>
      <div className="mb-2 text-xs leading-relaxed text-slate-600">
        {description}
      </div>
      {onDetails && (
        <button
          type="button"
          onClick={onDetails}
          className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
        >
          View place details
        </button>
      )}
    </div>
  );
}

export function MapView({
  centerLocation,
  radiusMeters,
  places,
  selectedPlace,
  liveFriendLocation,
  savedLocations,
  currentUserId,
  isLocating,
  mapLocationsError,
  theme,
  onSelectPlace,
  onOpenDetails,
  onSearchLocation,
  onRequestLocation,
  onSaveLocation,
  onDeleteLocation,
  onOpenAccount,
}: MapViewProps) {
  const mapRootRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [layer, setLayer] = useState<MapLayer>('standard');
  const [searchText, setSearchText] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isAddingMarker, setIsAddingMarker] = useState(false);
  const [draftCoordinates, setDraftCoordinates] = useState<[number, number] | null>(
    null,
  );
  const [editingLocation, setEditingLocation] =
    useState<SavedMapLocation | null>(null);
  const [isLocationPanelOpen, setIsLocationPanelOpen] = useState(false);
  const [isRoutePanelOpen, setIsRoutePanelOpen] = useState(false);
  const [routeStartId, setRouteStartId] = useState('');
  const [routeEndId, setRouteEndId] = useState('');
  const [routeSearchQueries, setRouteSearchQueries] = useState<
    Record<RouteEndpoint, string>
  >({ start: '', end: '' });
  const [searchedRoutePoints, setSearchedRoutePoints] = useState<
    Partial<Record<RouteEndpoint, RoutePoint>>
  >({});
  const [isSearchingRouteEndpoint, setIsSearchingRouteEndpoint] =
    useState<RouteEndpoint | null>(null);
  const [routeSearchError, setRouteSearchError] = useState<string | null>(null);
  const [roadRoute, setRoadRoute] = useState<RoadRoute | null>(null);
  const [isRouting, setIsRouting] = useState(false);
  const [roadRouteError, setRoadRouteError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [dismissedMapError, setDismissedMapError] = useState<string | null>(
    null,
  );

  const routePoints = useMemo<RoutePoint[]>(() => {
    const points: RoutePoint[] = [];
    if (centerLocation) {
      points.push({
        id: 'active-location',
        label: centerLocation.label,
        lat: centerLocation.lat,
        lon: centerLocation.lon,
      });
    }
    if (searchedRoutePoints.start) points.push(searchedRoutePoints.start);
    if (searchedRoutePoints.end) points.push(searchedRoutePoints.end);
    for (const place of places) {
      points.push({
        id: `place:${place.id}`,
        label: place.name,
        lat: place.lat,
        lon: place.lon,
      });
    }
    for (const location of savedLocations) {
      points.push({
        id: `saved:${location.id}`,
        label: location.title,
        lat: location.lat,
        lon: location.lon,
      });
    }
    return points;
  }, [centerLocation, places, savedLocations, searchedRoutePoints]);

  const routeStart = routePoints.find((point) => point.id === routeStartId);
  const routeEnd = routePoints.find((point) => point.id === routeEndId);
  const routeDistance =
    routeStart && routeEnd
      ? calculateDistanceMeters(
          routeStart.lat,
          routeStart.lon,
          routeEnd.lat,
          routeEnd.lon,
        )
      : null;
  const routeCoordinates: [number, number][] | null = roadRoute?.coordinates ??
    (routeStart && routeEnd
      ? [
          [routeStart.lat, routeStart.lon],
          [routeEnd.lat, routeEnd.lon],
        ]
      : null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (!routeStart || !routeEnd || routeStart.id === routeEnd.id) {
        setRoadRoute(null);
        setRoadRouteError(null);
        setIsRouting(false);
        return;
      }

      setIsRouting(true);
      setRoadRouteError(null);
      try {
        const nextRoute = await fetchRoadRoute(routeStart, routeEnd);
        if (!cancelled) setRoadRoute(nextRoute);
      } catch (error) {
        if (!cancelled) {
          setRoadRoute(null);
          setRoadRouteError(
            error instanceof Error
              ? error.message
              : 'Unable to fetch a road route.',
          );
        }
      } finally {
        if (!cancelled) setIsRouting(false);
      }
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [routeStart, routeEnd]);

  const handleRouteEndpointSearch = async (endpoint: RouteEndpoint) => {
    const query = routeSearchQueries[endpoint].trim();
    if (!query) {
      setRouteSearchError(`Enter a ${endpoint} location to search.`);
      return;
    }

    setRouteSearchError(null);
    setIsSearchingRouteEndpoint(endpoint);
    try {
      const location = await searchNominatimLocation(query);
      const point: RoutePoint = {
        id: `route-search:${endpoint}`,
        label: location.label,
        lat: location.lat,
        lon: location.lon,
      };
      setSearchedRoutePoints((previous) => ({
        ...previous,
        [endpoint]: point,
      }));
      if (endpoint === 'start') setRouteStartId(point.id);
      else setRouteEndId(point.id);
    } catch (error) {
      setRouteSearchError(
        error instanceof Error
          ? error.message
          : `Unable to find the ${endpoint} location.`,
      );
    } finally {
      setIsSearchingRouteEndpoint(null);
    }
  };

  const handleSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearchError(null);
    setIsSearching(true);
    try {
      const location = await searchNominatimLocation(searchText);
      await onSearchLocation(location);
    } catch (error) {
      setSearchError(
        error instanceof Error ? error.message : 'Location search failed.',
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleRequestLocation = async () => {
    setLocationError(null);
    try {
      await onRequestLocation();
    } catch (error) {
      setLocationError(
        error instanceof Error ? error.message : 'Could not get your location.',
      );
    }
  };

  const handleSaveLocation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draftCoordinates) return;
    const formData = new FormData(event.currentTarget);
    const input: SavedMapLocationInput = {
      title: String(formData.get('title') ?? '').trim(),
      description: String(formData.get('description') ?? '').trim(),
      categoryId: String(formData.get('categoryId') ?? 'other') as SavedMapLocationInput['categoryId'],
      lat: Number(formData.get('lat')),
      lon: Number(formData.get('lon')),
    };

    setIsSaving(true);
    setLocationError(null);
    try {
      await onSaveLocation(input, editingLocation?.id);
      setDraftCoordinates(null);
      setEditingLocation(null);
      setIsAddingMarker(false);
    } catch (error) {
      setLocationError(
        error instanceof Error ? error.message : 'Could not save this location.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteLocation = async (id: string) => {
    setDeletingId(id);
    setLocationError(null);
    try {
      await onDeleteLocation(id);
    } catch (error) {
      setLocationError(
        error instanceof Error ? error.message : 'Could not delete this location.',
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleFullscreen = () => {
    const root = mapRootRef.current;
    if (!root) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {
        setLocationError('Could not exit full screen mode.');
      });
    } else {
      void root.requestFullscreen().catch(() => {
        setLocationError('Full screen mode is unavailable in this browser.');
      });
    }
  };

  const currentLayer = TILE_LAYERS[layer];
  const markerDraft = draftCoordinates !== null;

  useEffect(() => {
    const root = mapRootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      mapRef.current?.invalidateSize({ animate: false });
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={mapRootRef}
      className="relative h-full min-h-[360px] w-full overflow-hidden bg-slate-100 dark:bg-slate-950"
    >
      <MapContainer
        ref={mapRef}
        center={DEFAULT_CENTER}
        zoom={7}
        zoomControl={false}
        preferCanvas
        className="h-full w-full"
        aria-label="Interactive map"
      >
        <TileLayer
          key={layer}
          url={currentLayer.url}
          attribution={currentLayer.attribution}
          maxZoom={currentLayer.maxZoom}
          className={theme === 'dark' && layer === 'standard' ? 'map-tiles-dark' : ''}
        />
        <MapBehavior
          centerLocation={centerLocation}
          places={places}
          selectedPlace={selectedPlace}
          routeCoordinates={routeCoordinates}
        />
        <MapClickHandler
          isAddingMarker={isAddingMarker}
          onPick={(point) => {
            setDraftCoordinates(point);
            setEditingLocation(null);
          }}
        />

        {centerLocation && (
          <>
            <Circle
              center={[centerLocation.lat, centerLocation.lon]}
              radius={radiusMeters}
              pathOptions={{
                color: '#0d9488',
                weight: 1.5,
                opacity: 0.7,
                fillColor: '#0d9488',
                fillOpacity: 0.08,
              }}
              interactive={false}
            />
            <Marker
              position={[centerLocation.lat, centerLocation.lon]}
              icon={createLocationIcon()}
              zIndexOffset={800}
              bubblingMouseEvents={false}
            >
              <Popup>
                <PopupCard
                  title={
                    centerLocation.source === 'geolocation'
                      ? 'Your current location'
                      : 'Search location'
                  }
                  category="Location"
                  description={centerLocation.label}
                />
              </Popup>
            </Marker>
          </>
        )}

        {liveFriendLocation && (
          <Marker
            position={[liveFriendLocation.lat, liveFriendLocation.lon]}
            icon={createLocationIcon()}
            zIndexOffset={850}
            bubblingMouseEvents={false}
          >
            <Popup>
              <PopupCard
                title={liveFriendLocation.label}
                category="Shared location"
                description={
                  liveFriendLocation.lastUpdatedAt
                    ? `Updated ${new Date(liveFriendLocation.lastUpdatedAt).toLocaleTimeString()}`
                    : 'Live location'
                }
              />
            </Popup>
          </Marker>
        )}

        <MarkerClusterGroup chunkedLoading maxClusterRadius={45}>
          {places.map((place) => {
            const category = getCategoryDef(place.categoryId);
            return (
              <Marker
                key={`place:${place.id}`}
                position={[place.lat, place.lon]}
                icon={createPinIcon(
                  category.markerColor,
                  category.shortLabel.charAt(0),
                  selectedPlace?.id === place.id,
                )}
                eventHandlers={{ click: () => onSelectPlace(place) }}
                bubblingMouseEvents={false}
              >
                <Popup>
                  <PopupCard
                    title={place.name}
                    category={`${category.label} · ${formatDistance(place.distanceMeters)}`}
                    description={`${place.address || 'Address not available'} · ${place.openingStatus.label}`}
                    onDetails={() => onOpenDetails(place)}
                  />
                </Popup>
              </Marker>
            );
          })}
          {savedLocations.map((location) => {
            const category = getCategoryDef(location.categoryId);
            return (
              <Marker
                key={`saved:${location.id}`}
                position={[location.lat, location.lon]}
                icon={createPinIcon(
                  category.markerColor,
                  category.shortLabel.charAt(0),
                )}
                bubblingMouseEvents={false}
              >
                <Popup>
                  <div className="min-w-[190px] font-sans">
                    <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-teal-700">
                      {category.label} · Saved location
                    </div>
                    <div className="text-sm font-bold text-slate-900">
                      {location.title}
                    </div>
                    {location.description && (
                      <div className="mt-1 text-xs text-slate-600">
                        {location.description}
                      </div>
                    )}
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftCoordinates([location.lat, location.lon]);
                          setEditingLocation(location);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteLocation(location.id)}
                        disabled={deletingId === location.id}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MarkerClusterGroup>

        {routeStart && routeEnd && routeCoordinates && (
          <Polyline
            positions={routeCoordinates}
            pathOptions={{
              color: '#0d9488',
              weight: 5,
              dashArray: roadRoute ? undefined : '9 8',
            }}
          />
        )}
      </MapContainer>

      <div className="pointer-events-none absolute left-3 right-[58px] top-14 z-[1000] flex flex-wrap items-start gap-2 md:left-[470px] md:right-[68px]">
        <form
          onSubmit={handleSearch}
          className="pointer-events-auto flex min-w-[190px] flex-1 items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95"
        >
          <Search className="ml-2 h-4 w-4 shrink-0 text-teal-700" />
          <input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search a place or address"
            aria-label="Search a place or address"
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
          />
          <button
            type="submit"
            disabled={isSearching || searchText.trim().length < 2}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>{isSearching ? 'Searching' : 'Search'}</span>
          </button>
        </form>

        <label className="pointer-events-auto flex h-12 shrink-0 items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 text-xs font-semibold text-slate-700 shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100">
          <Layers className="h-4 w-4 text-teal-700" />
          <span className="sr-only">Map layer</span>
          <select
            value={layer}
            onChange={(event) => setLayer(event.target.value as MapLayer)}
            aria-label="Map layer"
            className="max-w-[120px] bg-transparent outline-none"
          >
            {Object.entries(TILE_LAYERS).map(([id, definition]) => (
              <option key={id} value={id}>
                {definition.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={handleFullscreen}
          aria-label="Toggle full screen map"
          title="Toggle full screen"
          className="pointer-events-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-slate-200/90 bg-white/95 text-slate-700 shadow-lg transition hover:text-teal-700 dark:border-slate-700 dark:bg-slate-900/95 dark:text-white"
        >
          <Maximize className="h-4 w-4" />
        </button>
      </div>

      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener noreferrer"
        className="absolute bottom-1 left-3 z-[1000] rounded bg-white/90 px-2 py-1 text-[10px] text-slate-600 shadow dark:bg-slate-900/90 dark:text-slate-300"
      >
        Search/geocoding © OpenStreetMap contributors
      </a>

      {centerLocation && !searchError && !locationError && !mapLocationsError && (
        <div className="pointer-events-none absolute left-3 top-44 z-[900] flex max-w-[min(320px,calc(100%-5rem))] items-center gap-2 rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2 shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 md:left-[470px] xl:top-28">
          <MapPin className="h-4 w-4 shrink-0 text-teal-700" />
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
              {centerLocation.label}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {centerLocation.source === 'geolocation'
                ? 'Current location'
                : 'Search location'}
              {centerLocation.accuracyMeters
                ? ` · ±${formatDistance(centerLocation.accuracyMeters)}`
                : ''}
            </div>
          </div>
        </div>
      )}

      {(searchError ||
        locationError ||
        (mapLocationsError && mapLocationsError !== dismissedMapError)) && (
        <div
          role="alert"
          className="absolute left-3 right-3 top-[8.5rem] z-[1000] max-w-lg rounded-xl border border-rose-200 bg-white/95 px-3 py-2 text-xs text-rose-700 shadow-lg dark:border-rose-900 dark:bg-slate-950/95 dark:text-rose-300 md:left-[470px]"
        >
          {searchError || locationError || mapLocationsError}
          <button
            type="button"
            onClick={() => {
              setSearchError(null);
              setLocationError(null);
              setDismissedMapError(mapLocationsError);
            }}
            aria-label="Dismiss map error"
            className="ml-2 font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="absolute bottom-5 right-3 z-[1000] flex flex-col gap-2">
        <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-lg dark:border-slate-700 dark:bg-slate-900/95">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Zoom in"
            title="Zoom in"
            className="flex h-10 w-10 items-center justify-center border-b border-slate-200 text-lg font-semibold text-slate-700 hover:text-teal-700 dark:border-slate-700 dark:text-white"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Zoom out"
            title="Zoom out"
            className="flex h-10 w-10 items-center justify-center border-b border-slate-200 text-lg font-semibold text-slate-700 hover:text-teal-700 dark:border-slate-700 dark:text-white"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setIsRoutePanelOpen((open) => !open)}
            aria-label="Toggle direct distance tool"
            title="Measure direct distance"
            className={`flex h-10 w-10 items-center justify-center border-b border-slate-200 text-slate-700 hover:text-teal-700 dark:border-slate-700 dark:text-white ${isRoutePanelOpen ? 'text-teal-700' : ''}`}
          >
            <Route className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleRequestLocation()}
            disabled={isLocating}
            aria-label="Find my location"
            title="Find my location"
            className="flex h-10 w-10 items-center justify-center border-b border-slate-200 text-slate-700 hover:text-teal-700 disabled:opacity-50 dark:border-slate-700 dark:text-white"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsLocationPanelOpen((open) => !open)}
            aria-label="Toggle saved locations"
            title="Saved locations"
            className="flex h-10 w-10 items-center justify-center border-b border-slate-200 text-slate-700 hover:text-teal-700 dark:border-slate-700 dark:text-white"
          >
            <MapPin className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!centerLocation) return;
              mapRef.current?.setView(
                [centerLocation.lat, centerLocation.lon],
                Math.max(mapRef.current.getZoom(), 13),
                { animate: true },
              );
            }}
            aria-label="Center on active location"
            title="Center on active location"
            className="flex h-10 w-10 items-center justify-center text-slate-700 hover:text-teal-700 dark:text-white"
          >
            <Crosshair className="h-4 w-4" />
          </button>
        </div>
      </div>

      {(isLocationPanelOpen || isRoutePanelOpen) && (
        <aside className="absolute bottom-5 left-3 z-[1000] max-h-[45%] w-[min(320px,calc(100%-5rem))] overflow-auto rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 md:left-[470px]">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {isRoutePanelOpen ? 'Direct distance' : 'Saved locations'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setIsLocationPanelOpen(false);
                setIsRoutePanelOpen(false);
              }}
              aria-label="Close map panel"
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {isRoutePanelOpen ? (
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                <label htmlFor="route-start-select">Start</label>
                <select
                  id="route-start-select"
                  value={routeStartId}
                  onChange={(event) => setRouteStartId(event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Choose a location</option>
                  {routePoints.map((point) => (
                    <option key={point.id} value={point.id}>
                      {point.label}
                    </option>
                  ))}
                </select>
                <details className="mt-1">
                  <summary className="cursor-pointer text-[11px] font-medium text-teal-700 dark:text-teal-300">
                    Search a different start address
                  </summary>
                  <form
                    className="mt-1 flex gap-1"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void handleRouteEndpointSearch('start');
                    }}
                  >
                    <input
                      aria-label="Search start address"
                      value={routeSearchQueries.start}
                      onChange={(event) => {
                        setRouteSearchQueries((previous) => ({
                          ...previous,
                          start: event.target.value,
                        }));
                        setRouteSearchError(null);
                      }}
                      placeholder="Or search a start address"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={isSearchingRouteEndpoint !== null}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 text-xs font-semibold text-white disabled:opacity-60 dark:bg-teal-600"
                    >
                      <Search className="h-3.5 w-3.5" />
                      {isSearchingRouteEndpoint === 'start'
                        ? 'Searching'
                        : 'Find'}
                    </button>
                  </form>
                </details>
              </div>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                <label htmlFor="route-end-select">Destination</label>
                <select
                  id="route-end-select"
                  value={routeEndId}
                  onChange={(event) => setRouteEndId(event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Choose a location</option>
                  {routePoints.map((point) => (
                    <option key={point.id} value={point.id}>
                      {point.label}
                    </option>
                  ))}
                </select>
                <details className="mt-1">
                  <summary className="cursor-pointer text-[11px] font-medium text-teal-700 dark:text-teal-300">
                    Search a different destination
                  </summary>
                  <form
                    className="mt-1 flex gap-1"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void handleRouteEndpointSearch('end');
                    }}
                  >
                    <input
                      aria-label="Search destination address"
                      value={routeSearchQueries.end}
                      onChange={(event) => {
                        setRouteSearchQueries((previous) => ({
                          ...previous,
                          end: event.target.value,
                        }));
                        setRouteSearchError(null);
                      }}
                      placeholder="Or search a destination"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={isSearchingRouteEndpoint !== null}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 text-xs font-semibold text-white disabled:opacity-60 dark:bg-teal-600"
                    >
                      <Search className="h-3.5 w-3.5" />
                      {isSearchingRouteEndpoint === 'end'
                        ? 'Searching'
                        : 'Find'}
                    </button>
                  </form>
                </details>
              </div>
              {routeSearchError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-300">
                  {routeSearchError}
                </p>
              )}
              {routeDistance === null ? (
                <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-900 dark:bg-teal-950/60 dark:text-teal-100">
                  Choose two locations to show directions.
                </p>
              ) : routeStart?.id === routeEnd?.id ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/60 dark:text-amber-100">
                  You selected the same location twice. Choose a different
                  destination.
                </p>
              ) : (
                <div className="space-y-2 rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-900 dark:bg-teal-950/60 dark:text-teal-100">
                  <p className="font-semibold">
                    {routeStart?.label} → {routeEnd?.label}
                  </p>
                  {isRouting ? (
                    <p>Finding the road route...</p>
                  ) : roadRoute ? (
                    <>
                      <p>
                        Road route: {formatDistance(roadRoute.distanceMeters)} ·{' '}
                        {formatTravelDuration(roadRoute.durationSeconds)}
                      </p>
                      {roadRoute.instructions.length > 0 && (
                        <ol className="max-h-32 space-y-1 overflow-auto">
                          {roadRoute.instructions.slice(0, 8).map(
                            (instruction, index) => (
                              <li key={`${instruction.text}-${index}`}>
                                {index + 1}. {instruction.text}
                                {instruction.distanceMeters > 0
                                  ? ` (${formatDistance(instruction.distanceMeters)})`
                                  : ''}
                              </li>
                            ),
                          )}
                        </ol>
                      )}
                      <a
                        href="https://www.openstreetmap.org/copyright"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-[10px] underline opacity-80"
                      >
                        Road routing data © OpenStreetMap contributors
                      </a>
                    </>
                  ) : (
                    <>
                      <p>
                        Direct distance: {formatDistance(routeDistance)}.
                      </p>
                      {roadRouteError && (
                        <p role="alert" className="text-red-700 dark:text-red-300">
                          {roadRouteError}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              {currentUserId ? (
                <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                  Your pins sync privately with your account.
                </p>
              ) : (
                <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/[0.08] dark:text-amber-200">
                  <p>Sign in to save and manage private map locations.</p>
                  <button
                    type="button"
                    onClick={onOpenAccount}
                    className="mt-2 rounded-lg bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    Sign in
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!currentUserId) {
                    onOpenAccount();
                    return;
                  }
                  setLocationError(null);
                  setEditingLocation(null);
                  setDraftCoordinates(null);
                  setIsAddingMarker(true);
                  setIsLocationPanelOpen(false);
                }}
                className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                Add a map pin
              </button>
              <div className="space-y-1">
                {savedLocations.map((location) => (
                  <div
                    key={location.id}
                    className="flex items-center justify-between rounded-lg px-2 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <span className="min-w-0 truncate font-medium text-slate-800 dark:text-slate-100">
                      {location.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftCoordinates([location.lat, location.lon]);
                        setEditingLocation(location);
                      }}
                      aria-label={`Edit ${location.title}`}
                      className="ml-2 rounded-md p-1.5 text-slate-500 hover:text-teal-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {savedLocations.length === 0 && (
                  <p className="py-2 text-xs text-slate-500">
                    No saved pins yet. Choose “Add a map pin” and click on the map.
                  </p>
                )}
              </div>
            </>
          )}
        </aside>
      )}

      {isAddingMarker && !markerDraft && (
        <div className="absolute bottom-5 left-1/2 z-[1000] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-xl">
          Click the map to place your pin.
          <button
            type="button"
            onClick={() => setIsAddingMarker(false)}
            className="ml-3 text-teal-300 underline"
          >
            Cancel
          </button>
        </div>
      )}

      {markerDraft && (
        <div className="absolute inset-0 z-[1100] flex items-center justify-center bg-slate-950/35 p-4">
          <form
            onSubmit={handleSaveLocation}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {editingLocation ? 'Edit saved location' : 'Save map location'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setDraftCoordinates(null);
                  setEditingLocation(null);
                  setIsAddingMarker(false);
                }}
                aria-label="Close location form"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="mb-3 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Name
              <input
                name="title"
                required
                maxLength={100}
                defaultValue={editingLocation?.title ?? ''}
                placeholder="e.g. Office, meeting point"
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="mb-3 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Category
              <select
                name="categoryId"
                defaultValue={editingLocation?.categoryId ?? 'other'}
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {CATEGORIES.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="mb-3 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Notes
              <textarea
                name="description"
                maxLength={500}
                defaultValue={editingLocation?.description ?? ''}
                rows={2}
                placeholder="Optional details"
                className="mt-1 block w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <div className="mb-4 grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Latitude
                <input
                  name="lat"
                  type="number"
                  required
                  min={-90}
                  max={90}
                  step="any"
                  defaultValue={draftCoordinates?.[0].toFixed(6)}
                  className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Longitude
                <input
                  name="lon"
                  type="number"
                  required
                  min={-180}
                  max={180}
                  step="any"
                  defaultValue={draftCoordinates?.[1].toFixed(6)}
                  className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraftCoordinates(null);
                  setEditingLocation(null);
                  setIsAddingMarker(false);
                }}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {isSaving ? 'Saving…' : 'Save location'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
