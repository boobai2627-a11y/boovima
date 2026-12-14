export type BusinessCategoryId =
  | 'all'
  | 'restaurant'
  | 'cafe'
  | 'grocery'
  | 'mobile'
  | 'pharmacy'
  | 'mall'
  | 'hospital'
  | 'school'
  | 'college'
  | 'railway'
  | 'airport'
  | 'temple'
  | 'other';

export type SortOption = 'distance' | 'name' | 'category';

export type ThemeMode = 'light' | 'dark';

export interface LocationPoint {
  lat: number;
  lon: number;
  label: string;
  displayName: string;
  source: 'search' | 'geolocation' | 'recent';
  resolvedPinInfo?: string;
  accuracyMeters?: number;
}

export interface SavedMapLocation {
  id: string;
  title: string;
  description: string;
  lat: number;
  lon: number;
  categoryId: BusinessCategoryId;
  createdAt: number;
  updatedAt: number;
}

export type SavedMapLocationInput = Omit<
  SavedMapLocation,
  'id' | 'createdAt' | 'updatedAt'
>;

export interface LocationSuggestion {
  placeId: string;
  lat: number;
  lon: number;
  label: string;
  displayName: string;
  type: string;
}

export interface OpeningStatus {
  state: 'open' | 'closed' | 'unknown';
  label: string;
  rawHours: string | null;
  weekdayHours?: string[];
}

export interface PlacePhoto {
  name: string;
  widthPx?: number;
  heightPx?: number;
  attribution?: string | null;
}

export interface PlaceResult {
  id: string;
  name: string;
  isUnnamed?: boolean;
  categoryId: Exclude<BusinessCategoryId, 'all'>;
  categoryLabel: string;
  rawCategoryTag: string;
  lat: number;
  lon: number;
  distanceMeters: number;
  address: string | null;
  openingStatus: OpeningStatus;
  rating: string | null;
  ratingCount: number | null;
  phone: string | null;
  website: string | null;
  photos: PlacePhoto[];
  established: string | null;
  cuisine: string | null;
  brand: string | null;
  wheelchair: string | null;
  takeaway: string | null;
  delivery: string | null;
  sourceUrl: string;
  openStreetMapUrl?: string;
}

export interface RecentSearch {
  id: string;
  query: string;
  location: LocationPoint;
  categoryId: BusinessCategoryId;
  radiusMeters: number;
  timestamp: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  placesPreview?: PlaceResult[];
  suggestions?: string[];
  isError?: boolean;
}

export interface ParsedChatQuery {
  intent: 'search' | 'clarify' | 'help' | 'greeting';
  categoryId: BusinessCategoryId | null;
  searchKeyword?: string | null;
  locationQuery: string | null;
  useCurrentLocation: boolean;
  radiusMeters: number | null;
  missingLocation: boolean;
  missingCategory: boolean;
  explanation: string;
}
