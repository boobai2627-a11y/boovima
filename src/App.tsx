import {
  AlertTriangle,
  Compass,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  MapPinOff,
  Navigation,
  Radio,
  RefreshCw,
  Square,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BusinessCard } from './components/BusinessCard';
import { BusinessDetailsModal } from './components/BusinessDetailsModal';
import { ChatAssistant } from './components/ChatAssistant';
import {
  CategoryStrip,
  FilterBar,
  type ResultsViewMode,
} from './components/FilterBar';
import { Header } from './components/Header';
import { SavedDrawer } from './components/SavedDrawer';
import { SettingsModal } from './components/SettingsModal';
import { ShareLocationModal } from './components/ShareLocationModal';
import { Sidebar, type SidebarNavSection } from './components/Sidebar';
import { getCategoryDef } from './config/categories';
import { ENV_CONFIG } from './config/env';
import {
  isGeminiEnabled,
  parseQueryWithGemini,
  summarizeResultsWithGemini,
} from './services/gemini';
import {
  geocodeLocation,
  reverseGeocode,
  ServiceRequestError,
} from './services/googleGeocoding';
import { fetchNearbyPlaces } from './services/googlePlaces';
import { reverseNominatimLocation } from './services/nominatim';
import { isFirebaseConfigured } from './config/firebase';
import {
  acceptFirestoreInvite,
  clearChatMessagesInFirestore,
  clearRecentSearchesInFirestore,
  createFirestoreShareInvite,
  declineFirestoreInvite,
  fetchFirestoreInviteDetails,
  fetchUserPreferences,
  loginWithFirebaseEmail,
  loginWithFirebaseGoogle,
  logoutFromFirebase,
  publishFirestoreLocation,
  registerWithFirebaseEmail,
  removeFavoriteFromFirestore,
  removeMapLocationFromFirestore,
  saveChatMessageToFirestore,
  saveFavoriteToFirestore,
  saveMapLocationToFirestore,
  saveRecentSearchToFirestore,
  saveUserPreferences,
  stopFirestoreShare,
  subscribeFirestoreShare,
  subscribeToAuth,
  subscribeUserChatMessages,
  subscribeUserFavorites,
  subscribeUserMapLocations,
  subscribeUserRecentSearches,
  updateMapLocationInFirestore,
} from './services/firebaseData';
import {
  DURATION_OPTIONS,
  extractInviteTokenFromLocation,
  type AuthUser,
  type InviteValidationResult,
  type LiveShareState,
  type RemoteShareSession,
  type SharingDurationOption,
} from './services/locationSharing';
import type {
  BusinessCategoryId,
  ChatMessage,
  LocationPoint,
  LocationSuggestion,
  PlaceResult,
  RecentSearch,
  SavedMapLocation,
  SavedMapLocationInput,
  SortOption,
  ThemeMode,
} from './types/business';
import { parseChatMessage } from './utils/chatParser';
import { calculateDistanceMeters, formatDistance } from './utils/distance';
import {
  addRecentSearchEntry,
  clearLastLocation,
  loadFavorites,
  loadLastLocation,
  loadRecentSearches,
  loadThemePreference,
  saveFavorites,
  saveLastLocation,
  saveRecentSearches,
  saveThemePreference,
} from './utils/storage';

const MapView = lazy(() =>
  import('./components/MapView').then((module) => ({
    default: module.MapView,
  })),
);

type MobileViewTab = 'chat' | 'results' | 'map';
type TabletLeftTab = 'chat' | 'results';
type LiveLocationStatus =
  | 'prompt'
  | 'locating'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'dismissed';

interface PendingClarification {
  awaitingField: 'location' | 'category';
  categoryId: BusinessCategoryId | null;
  locationQuery: string | null;
  radiusMeters: number | null;
  searchKeyword?: string | null;
}

const INITIAL_ASSISTANT_MESSAGE: ChatMessage = {
  id: 'welcome-msg',
  role: 'assistant',
  timestamp: Date.now(),
  text:
    'Welcome to NearMe. Allow location at the top to see real nearby shops around you automatically, or ask me something like "Find restaurants near Gandhipuram" or "Show grocery shops within 2 km".',
};

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadThemePreference());
  const [activeLocation, setActiveLocation] = useState<LocationPoint | null>(
    () => loadLastLocation(),
  );
  const [coarseIpFallback, setCoarseIpFallback] =
    useState<LocationPoint | null>(null);
  const [locationAlternatives, setLocationAlternatives] = useState<
    LocationSuggestion[]
  >([]);
  const [radiusMeters, setRadiusMeters] = useState<number>(
    ENV_CONFIG.defaultRadiusMeters,
  );
  const [selectedCategory, setSelectedCategory] =
    useState<BusinessCategoryId>('all');
  const [fetchedCategoryScope, setFetchedCategoryScope] =
    useState<BusinessCategoryId>('all');
  const [sortBy, setSortBy] = useState<SortOption>('distance');
  const [textFilter, setTextFilter] = useState('');

  const [places, setPlaces] = useState<PlaceResult[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<PlaceResult | null>(null);
  const [detailsPlace, setDetailsPlace] = useState<PlaceResult | null>(null);

  const [isLocating, setIsLocating] = useState(false);
  const [liveLocationStatus, setLiveLocationStatus] =
    useState<LiveLocationStatus>(() => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        return 'unavailable';
      }
      return loadLastLocation() ? 'dismissed' : 'prompt';
    });
  const [liveLocationNotice, setLiveLocationNotice] = useState<string | null>(
    null,
  );
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [isChatProcessing, setIsChatProcessing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const liveWatchIdRef = useRef<number | null>(null);
  const lastLiveCoordsRef = useRef<{ lat: number; lon: number } | null>(null);
  const autoPromptedLocationRef = useRef(false);
  const activeLocationSourceRef = useRef<LocationPoint['source'] | null>(null);
  const selectedCategoryRef = useRef<BusinessCategoryId>(selectedCategory);
  const radiusMetersRef = useRef<number>(radiusMeters);

  const [favorites, setFavorites] = useState<PlaceResult[]>(() => loadFavorites());
  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>(() =>
    loadRecentSearches(),
  );
  const [isSavedOpen, setIsSavedOpen] = useState(false);
  const [savedInitialTab, setSavedInitialTab] = useState<'favorites' | 'recent'>(
    'favorites',
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [resultsViewMode, setResultsViewMode] =
    useState<ResultsViewMode>('list');
  const [pendingInviteToken, setPendingInviteToken] = useState<string>(() =>
    extractInviteTokenFromLocation(),
  );
  const [isShareOpen, setIsShareOpen] = useState<boolean>(() =>
    Boolean(extractInviteTokenFromLocation()),
  );
  const [shareState, setShareState] = useState<LiveShareState>(() => ({
    isActive: false,
    isLocalPreviewOnly: true,
    inviteStatus: 'idle',
    friendPhone: '',
    duration: '15m',
    startedAt: null,
    expiresAt: null,
    lastUpdatedAt: null,
    currentCoords: null,
    errorMessage: null,
  }));

  const shareWatchIdRef = useRef<number | null>(null);
  const shareExpiryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Firebase Auth & Firestore sharing state
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [savedMapLocations, setSavedMapLocations] = useState<
    SavedMapLocation[]
  >([]);
  const [mapLocationsOwnerId, setMapLocationsOwnerId] = useState<string | null>(
    null,
  );
  const [mapLocationsError, setMapLocationsError] = useState<string | null>(
    null,
  );
  const [mapLocationsErrorOwnerId, setMapLocationsErrorOwnerId] = useState<
    string | null
  >(null);

  const [remoteShare, setRemoteShare] = useState<RemoteShareSession | null>(null);
  const [remoteShareRole, setRemoteShareRole] = useState<'owner' | 'invitee' | null>(null);
  const [remoteShareBusy, setRemoteShareBusy] = useState(false);
  const [remoteShareError, setRemoteShareError] = useState<string | null>(null);
  const [inviteDetails, setInviteDetails] =
    useState<InviteValidationResult | null>(null);
  const [inviteValidationError, setInviteValidationError] = useState<
    string | null
  >(null);
  const remoteWatchIdRef = useRef<number | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    INITIAL_ASSISTANT_MESSAGE,
  ]);
  const [pendingClarification, setPendingClarification] =
    useState<PendingClarification | null>(null);

  const [mobileTab, setMobileTab] = useState<MobileViewTab>('results');
  const [tabletLeftTab, setTabletLeftTab] = useState<TabletLeftTab>('results');
  const [isWideMapViewport, setIsWideMapViewport] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(min-width: 768px)').matches,
  );

  const searchAbortRef = useRef<AbortController | null>(null);

  // Apply dark mode class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const updateViewport = (event: MediaQueryListEvent) => {
      setIsWideMapViewport(event.matches);
    };
    media.addEventListener('change', updateViewport);
    return () => media.removeEventListener('change', updateViewport);
  }, []);

  const stopLiveSharing = useCallback(
    (reason: 'stopped' | 'expired' = 'stopped') => {
      if (shareWatchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(shareWatchIdRef.current);
        shareWatchIdRef.current = null;
      }
      if (shareExpiryTimerRef.current) {
        clearTimeout(shareExpiryTimerRef.current);
        shareExpiryTimerRef.current = null;
      }

      setShareState((prev) => ({
        ...prev,
        isActive: false,
        inviteStatus: reason,
        expiresAt: null,
        currentCoords: null,
        errorMessage:
          reason === 'expired'
            ? 'Your live location sharing timer expired and sharing was automatically stopped.'
            : null,
      }));
    },
    [],
  );

  // Clean up geolocation watch on unmount
  useEffect(() => {
    return () => {
      if (shareWatchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(shareWatchIdRef.current);
      }
      if (remoteWatchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(remoteWatchIdRef.current);
      }
      if (liveWatchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(liveWatchIdRef.current);
      }
      if (shareExpiryTimerRef.current) {
        clearTimeout(shareExpiryTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    selectedCategoryRef.current = selectedCategory;
  }, [selectedCategory]);

  useEffect(() => {
    radiusMetersRef.current = radiusMeters;
  }, [radiusMeters]);

  useEffect(() => {
    activeLocationSourceRef.current = activeLocation?.source ?? null;
  }, [activeLocation]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    return subscribeToAuth((user) => {
      setAuthUser(user);
      setSavedMapLocations([]);
      setMapLocationsOwnerId(null);
      setMapLocationsError(null);
      setMapLocationsErrorOwnerId(null);
    });
  }, []);

  useEffect(() => {
    if (!authUser || !isFirebaseConfigured()) {
      return;
    }

    return subscribeUserMapLocations(
      authUser.id,
      (locations) => {
        setSavedMapLocations(locations);
        setMapLocationsOwnerId(authUser.id);
        setMapLocationsError(null);
        setMapLocationsErrorOwnerId(null);
      },
      (error) => {
        setSavedMapLocations([]);
        setMapLocationsOwnerId(authUser.id);
        setMapLocationsError(
          `Could not load your saved map locations: ${error.message}`,
        );
        setMapLocationsErrorOwnerId(authUser.id);
      },
    );
  }, [authUser]);

  // Sync Favorites, Recent Searches, Chat History, and Preferences with Cloud Firestore when signed in
  useEffect(() => {
    if (!authUser || !isFirebaseConfigured()) {
      return;
    }

    // Migrate any local guest favorites/recent searches to Firestore on sign-in
    const guestFavs = loadFavorites();
    for (const fav of guestFavs) {
      saveFavoriteToFirestore(authUser.id, fav).catch(() => undefined);
    }
    const guestRecent = loadRecentSearches();
    for (const rec of guestRecent) {
      saveRecentSearchToFirestore(authUser.id, rec).catch(() => undefined);
    }

    fetchUserPreferences(authUser.id)
      .then((prefs) => {
        if (!prefs) return;
        if (prefs.theme) setTheme(prefs.theme);
        if (prefs.defaultRadiusMeters) setRadiusMeters(prefs.defaultRadiusMeters);
      })
      .catch(() => undefined);

    const unsubFavs = subscribeUserFavorites(authUser.id, (cloudFavs) => {
      setFavorites(cloudFavs);
      saveFavorites(cloudFavs);
    });

    const unsubRecent = subscribeUserRecentSearches(
      authUser.id,
      (cloudRecent) => {
        setRecentSearches(cloudRecent);
        saveRecentSearches(cloudRecent);
      },
    );

    const unsubChat = subscribeUserChatMessages(authUser.id, (cloudMsgs) => {
      if (cloudMsgs.length > 0) {
        setMessages([INITIAL_ASSISTANT_MESSAGE, ...cloudMsgs]);
      }
    });

    return () => {
      unsubFavs();
      unsubRecent();
      unsubChat();
    };
  }, [authUser]);

  // Automatically validate invite token when user is signed in and opened an /invite/:token link
  useEffect(() => {
    if (!authUser || !pendingInviteToken || !isFirebaseConfigured()) {
      return;
    }
    let cancelled = false;
    fetchFirestoreInviteDetails(pendingInviteToken, authUser.id)
      .then((details) => {
        if (!cancelled) {
          setInviteDetails(details);
          setInviteValidationError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setInviteDetails(null);
          setInviteValidationError(
            err instanceof Error ? err.message : 'Invalid invitation.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authUser, pendingInviteToken]);

  // Real-time Firestore listener for active/pending share session
  const activeShareId =
    remoteShare &&
    (remoteShare.status === 'pending_acceptance' ||
      remoteShare.status === 'accepted_active')
      ? remoteShare.id
      : null;

  useEffect(() => {
    if (!activeShareId || !isFirebaseConfigured()) {
      return;
    }

    return subscribeFirestoreShare(activeShareId, (updated) => {
      setRemoteShare((prev) =>
        prev
          ? {
              ...prev,
              ...updated,
              inviteUrl: prev.inviteUrl,
              isLocalOnlyLink: prev.isLocalOnlyLink,
            }
          : updated,
      );
      if (updated.status === 'stopped' || updated.status === 'expired') {
        if (remoteWatchIdRef.current !== null && 'geolocation' in navigator) {
          navigator.geolocation.clearWatch(remoteWatchIdRef.current);
          remoteWatchIdRef.current = null;
        }
      }
    });
  }, [activeShareId]);

  const handleAuthLoginEmail = async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const user = await loginWithFirebaseEmail({ email, password });
      setAuthUser(user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAuthRegisterEmail = async (
    name: string,
    phone: string,
    email: string,
    password: string,
  ) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const user = await registerWithFirebaseEmail({
        name,
        phone,
        email,
        password,
      });
      setAuthUser(user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAuthLoginGoogle = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const user = await loginWithFirebaseGoogle();
      setAuthUser(user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAuthLogout = async () => {
    if (remoteWatchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(remoteWatchIdRef.current);
      remoteWatchIdRef.current = null;
    }
    await logoutFromFirebase();
    setAuthUser(null);
    setRemoteShare(null);
    setRemoteShareRole(null);
    setRemoteShareError(null);
  };

  const handleCreateRemoteInvite = async (
    friendPhone: string,
    duration: SharingDurationOption,
  ) => {
    if (!authUser) return;
    setRemoteShareBusy(true);
    setRemoteShareError(null);
    try {
      const res = await createFirestoreShareInvite({
        owner: authUser,
        friendPhone,
        duration,
      });
      setRemoteShare(res.share);
      setRemoteShareRole('owner');
    } catch (err) {
      setRemoteShareError(
        err instanceof Error ? err.message : 'Could not create invitation.',
      );
    } finally {
      setRemoteShareBusy(false);
    }
  };

  const handleValidateInvite = async (inviteToken: string) => {
    if (!authUser || !inviteToken) return;
    setRemoteShareBusy(true);
    setInviteValidationError(null);
    try {
      const details = await fetchFirestoreInviteDetails(inviteToken, authUser.id);
      setInviteDetails(details);
      setPendingInviteToken(inviteToken);
    } catch (err) {
      setInviteDetails(null);
      setInviteValidationError(
        err instanceof Error ? err.message : 'Could not validate invitation.',
      );
    } finally {
      setRemoteShareBusy(false);
    }
  };

  const handleDeclineRemoteInvite = async (inviteToken: string) => {
    if (!authUser || !inviteToken) return;
    setRemoteShareBusy(true);
    setInviteValidationError(null);
    try {
      await declineFirestoreInvite(inviteToken);
      setInviteDetails((prev) =>
        prev ? { ...prev, status: 'declined' } : null,
      );
      setPendingInviteToken('');
    } catch (err) {
      setInviteValidationError(
        err instanceof Error ? err.message : 'Could not decline invitation.',
      );
    } finally {
      setRemoteShareBusy(false);
    }
  };

  const handleAcceptRemoteInvite = async (inviteToken: string) => {
    if (!authUser) return;
    setRemoteShareBusy(true);
    setRemoteShareError(null);
    try {
      const share = await acceptFirestoreInvite(inviteToken, authUser);
      setRemoteShare(share);
      setRemoteShareRole('invitee');
      setPendingInviteToken('');

      if (!('geolocation' in navigator)) {
        setRemoteShareError('Geolocation is not supported by your browser.');
        return;
      }

      if (remoteWatchIdRef.current !== null) {
        navigator.geolocation.clearWatch(remoteWatchIdRef.current);
      }

      // Request location permission only after explicit invite acceptance
      remoteWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const coords = {
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracyMeters: Number.isFinite(pos.coords.accuracy)
              ? pos.coords.accuracy
              : null,
          };
          publishFirestoreLocation(share.id, coords)
            .then((lastUpdatedAt) => {
              setRemoteShare((prev) =>
                prev ? { ...prev, coords, lastUpdatedAt } : prev,
              );
            })
            .catch(() => undefined);
        },
        (geoErr) => {
          const msg =
            geoErr.code === geoErr.PERMISSION_DENIED
              ? 'Location permission was denied. Your location is not being shared.'
              : 'Unable to read your device location.';
          setRemoteShareError(msg);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
    } catch (err) {
      setRemoteShareError(
        err instanceof Error ? err.message : 'Could not accept invitation.',
      );
    } finally {
      setRemoteShareBusy(false);
    }
  };

  const handleStopRemoteShare = async () => {
    if (remoteWatchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(remoteWatchIdRef.current);
      remoteWatchIdRef.current = null;
    }
    if (!remoteShare) {
      setRemoteShare(null);
      return;
    }
    setRemoteShareBusy(true);
    try {
      await stopFirestoreShare(remoteShare.id);
      setRemoteShare((prev) =>
        prev ? { ...prev, status: 'stopped', coords: null, expiresAt: null } : null,
      );
    } catch (err) {
      setRemoteShareError(
        err instanceof Error ? err.message : 'Could not stop sharing.',
      );
    } finally {
      setRemoteShareBusy(false);
    }
  };

  const startLocalPreviewShare = useCallback(
    (duration: SharingDurationOption) => {
      if (!('geolocation' in navigator)) {
        setShareState((prev) => ({
          ...prev,
          isActive: false,
          errorMessage:
            'Geolocation is not supported by your browser. Live sharing cannot access device coordinates.',
        }));
        return;
      }

      if (shareWatchIdRef.current !== null) {
        navigator.geolocation.clearWatch(shareWatchIdRef.current);
        shareWatchIdRef.current = null;
      }
      if (shareExpiryTimerRef.current) {
        clearTimeout(shareExpiryTimerRef.current);
        shareExpiryTimerRef.current = null;
      }

      const durationDef = DURATION_OPTIONS.find((d) => d.id === duration);
      const now = Date.now();
      const expiresAt = durationDef?.ms ? now + durationDef.ms : null;

      setShareState((prev) => ({
        ...prev,
        isActive: true,
        isLocalPreviewOnly: true,
        duration,
        startedAt: now,
        expiresAt,
        errorMessage: null,
      }));

      if (durationDef?.ms) {
        shareExpiryTimerRef.current = setTimeout(() => {
          stopLiveSharing('expired');
        }, durationDef.ms);
      }

      shareWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          setShareState((prev) => ({
            ...prev,
            lastUpdatedAt: Date.now(),
            currentCoords: {
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              accuracyMeters: Number.isFinite(pos.coords.accuracy)
                ? pos.coords.accuracy
                : null,
            },
            errorMessage: null,
          }));
        },
        (geoErr) => {
          const msg =
            geoErr.code === geoErr.PERMISSION_DENIED
              ? 'Location permission was denied. Enable browser location access to share your position.'
              : geoErr.code === geoErr.TIMEOUT
                ? 'Location update timed out. Check your GPS or network connection.'
                : 'Unable to read device location right now.';
          if (shareWatchIdRef.current !== null) {
            navigator.geolocation.clearWatch(shareWatchIdRef.current);
            shareWatchIdRef.current = null;
          }
          if (shareExpiryTimerRef.current) {
            clearTimeout(shareExpiryTimerRef.current);
            shareExpiryTimerRef.current = null;
          }
          setShareState((prev) => ({
            ...prev,
            isActive: false,
            expiresAt: null,
            currentCoords: null,
            errorMessage: msg,
          }));
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
        },
      );
    },
    [stopLiveSharing],
  );

  const favoriteIds = useMemo(
    () => new Set(favorites.map((item) => item.id)),
    [favorites],
  );

  const appendMessage = useCallback(
    (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => {
      const fullMsg: ChatMessage = {
        ...msg,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, fullMsg]);
      if (authUser && isFirebaseConfigured()) {
        saveChatMessageToFirestore(authUser.id, fullMsg).catch(() => undefined);
      }
    },
    [authUser],
  );

  const executePlacesSearch = useCallback(
    async (
      location: LocationPoint,
      categoryId: BusinessCategoryId,
      radius: number,
      queryLabel?: string,
      keyword?: string | null,
    ): Promise<PlaceResult[]> => {
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setIsSearchingPlaces(true);
      setErrorBanner(null);
      setSelectedPlace(null);

      try {
        const fetched = await fetchNearbyPlaces({
          lat: location.lat,
          lon: location.lon,
          radiusMeters: radius,
          categoryId,
          keyword,
          signal: controller.signal,
        });

        if (searchAbortRef.current !== controller) {
          return [];
        }

        setPlaces(fetched);
        setFetchedCategoryScope(categoryId);
        const recentEntry: RecentSearch = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          query:
            queryLabel ||
            `${getCategoryDef(categoryId).label} near ${location.label}`,
          location,
          categoryId,
          radiusMeters: radius,
          timestamp: Date.now(),
        };
        setRecentSearches((prev) => addRecentSearchEntry(prev, recentEntry));
        if (authUser && isFirebaseConfigured()) {
          saveRecentSearchToFirestore(authUser.id, recentEntry).catch(
            () => undefined,
          );
        }

        return fetched;
      } catch (err) {
        if (
          searchAbortRef.current !== controller ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return [];
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to fetch nearby places from OpenStreetMap.';
        setErrorBanner(message);
        setPlaces([]);
        throw err;
      } finally {
        if (searchAbortRef.current === controller) {
          setIsSearchingPlaces(false);
        }
      }
    },
    [authUser],
  );

  const getBrowserLocation = useCallback((): Promise<LocationPoint> => {
    return (async () => {
      if (!('geolocation' in navigator)) {
        throw new Error(
          'Geolocation is not supported by your browser. Please search a city, area, or postal code instead.',
        );
      }

      setIsLocating(true);
      try {
        const position = await new Promise<GeolocationPosition>(
          (resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 20000,
              maximumAge: 0,
            });
          },
        );

        const accuracyMeters = Number.isFinite(position.coords.accuracy)
          ? Math.round(position.coords.accuracy)
          : undefined;

        try {
          const point = await reverseNominatimLocation(
            position.coords.latitude,
            position.coords.longitude,
          );
          return { ...point, accuracyMeters };
        } catch {
          return {
            lat: position.coords.latitude,
            lon: position.coords.longitude,
            label: 'Current Location',
            displayName: `${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)}`,
            source: 'geolocation',
            accuracyMeters,
          };
        }
      } catch (err) {
        const geoErr = err as GeolocationPositionError | undefined;
        if (geoErr?.code === 1) {
          throw new Error(
            'Location permission was denied. Allow location access in your browser or search an area name / postal code above.',
          );
        }
        if (geoErr?.code === 3) {
          throw new Error(
            'Location request timed out. Please try again or type your town (e.g. Gobichettipalayam) above.',
          );
        }
        throw new Error(
          'Unable to determine your current position. Try searching your town or city above.',
        );
      } finally {
        setIsLocating(false);
      }
    })();
  }, []);

  const stopLiveLocationWatch = useCallback(() => {
    if (liveWatchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(liveWatchIdRef.current);
      liveWatchIdRef.current = null;
    }
    setLiveLocationStatus((prev) => (prev === 'active' ? 'dismissed' : prev));
  }, []);

  const startLiveLocationWatch = useCallback(() => {
    if (!('geolocation' in navigator) || liveWatchIdRef.current !== null) return;

    liveWatchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        if (activeLocationSourceRef.current !== 'geolocation') return;
        // Never overwrite an accurate location with a coarse ISP IP jump (e.g. ±50 km)
        if (
          Number.isFinite(pos.coords.accuracy) &&
          pos.coords.accuracy > 3000
        ) {
          return;
        }
        const nextLat = pos.coords.latitude;
        const nextLon = pos.coords.longitude;
        const prevCoords = lastLiveCoordsRef.current;

        if (
          prevCoords &&
          calculateDistanceMeters(prevCoords.lat, prevCoords.lon, nextLat, nextLon) <
            200
        ) {
          return;
        }

        lastLiveCoordsRef.current = { lat: nextLat, lon: nextLon };
        let point: LocationPoint;
        try {
          point = await reverseGeocode(nextLat, nextLon);
        } catch {
          point = {
            lat: nextLat,
            lon: nextLon,
            label: 'Current Location',
            displayName: `${nextLat.toFixed(4)}, ${nextLon.toFixed(4)}`,
            source: 'geolocation',
          };
        }

        point.accuracyMeters = Math.round(pos.coords.accuracy);
        saveLastLocation(point);
        setActiveLocation(point);
        executePlacesSearch(
          point,
          selectedCategoryRef.current,
          radiusMetersRef.current,
        ).catch(() => undefined);
      },
      () => {
        // Ignore transient background watchPosition warnings once initial fix succeeded
      },
      {
        enableHighAccuracy: true,
        maximumAge: 30000,
        timeout: 15000,
      },
    );
  }, [executePlacesSearch]);

  const activateLiveLocation = useCallback(
    async (opts?: { switchToResults?: boolean }): Promise<string | null> => {
      setErrorBanner(null);
      setLiveLocationNotice(null);
      setCoarseIpFallback(null);
      setLiveLocationStatus('locating');

      try {
        const point = await getBrowserLocation();
        const isCoarseIp = Boolean(
          point.accuracyMeters && point.accuracyMeters > 5000,
        );

        if (isCoarseIp) {
          const accKm = ((point.accuracyMeters ?? 50000) / 1000).toFixed(1);
          const notice = `Your browser returned an approximate location (±${accKm} km), not a precise GPS fix. Search your town for accurate nearby results.`;
          setCoarseIpFallback(point);
          setLiveLocationStatus('unavailable');
          setLiveLocationNotice(notice);
          return notice;
        }

        lastLiveCoordsRef.current = { lat: point.lat, lon: point.lon };
        saveLastLocation(point);
        setLocationAlternatives([]);
        setActiveLocation(point);
        setLiveLocationStatus('active');
        if (opts?.switchToResults) {
          setTabletLeftTab('results');
          setMobileTab('results');
        }
        startLiveLocationWatch();
        await executePlacesSearch(
          point,
          selectedCategoryRef.current,
          radiusMetersRef.current,
        );
        return null;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to determine your current location.';
        const isDenied = /denied|blocked/i.test(msg);
        setLiveLocationStatus(isDenied ? 'denied' : 'unavailable');
        setLiveLocationNotice(msg);
        return msg;
      }
    },
    [executePlacesSearch, getBrowserLocation, startLiveLocationWatch],
  );

  // Restore a saved area; request device location only after the user asks.
  useEffect(() => {
    if (autoPromptedLocationRef.current) return;
    autoPromptedLocationRef.current = true;
    const savedLocation = loadLastLocation();
    if (!savedLocation) return;

    const timer = setTimeout(() => {
      void executePlacesSearch(
        savedLocation,
        selectedCategoryRef.current,
        radiusMetersRef.current,
      ).catch(() => undefined);
    }, 0);

    return () => clearTimeout(timer);
  }, [executePlacesSearch]);

  // Header: Select autocomplete suggestion
  const handleSelectSuggestion = async (suggestion: LocationSuggestion) => {
    stopLiveLocationWatch();
    setCoarseIpFallback(null);
    const point: LocationPoint = {
      lat: suggestion.lat,
      lon: suggestion.lon,
      label: suggestion.label,
      displayName: suggestion.displayName,
      source: 'search',
    };
    saveLastLocation(point);
    setLocationAlternatives([]);
    setActiveLocation(point);
    setTabletLeftTab('results');
    setMobileTab('results');
    try {
      await executePlacesSearch(point, selectedCategory, radiusMeters);
    } catch {
      // Error banner already updated
    }
  };

  // Header: Submit free-text location search
  const handleSubmitLocationText = async (query: string) => {
    stopLiveLocationWatch();
    setCoarseIpFallback(null);
    setIsSearchingPlaces(true);
    setErrorBanner(null);
    let point: LocationPoint;
    let alternatives: LocationSuggestion[] = [];
    let isAmbiguous = false;
    try {
      const resolved = await geocodeLocation(query);
      point = resolved.point;
      alternatives = resolved.alternatives;
      isAmbiguous = resolved.isAmbiguous;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to geocode that location.';
      setErrorBanner(msg);
      setIsSearchingPlaces(false);
      return;
    }

    if (isAmbiguous && alternatives.length > 0) {
      // Do not guess when multiple distinct locations match; let the user choose
      const allChoices: LocationSuggestion[] = [
        {
          placeId: `primary-${point.lat}-${point.lon}`,
          lat: point.lat,
          lon: point.lon,
          label: point.label,
          displayName: point.displayName,
          type: 'place',
        },
        ...alternatives,
      ];
      setLocationAlternatives(allChoices);
      setPlaces([]);
      setSelectedPlace(null);
      setIsSearchingPlaces(false);
      setTabletLeftTab('results');
      setMobileTab('results');
      return;
    }

    saveLastLocation(point);
    setLocationAlternatives([]);
    setActiveLocation(point);
    setTabletLeftTab('results');
    setMobileTab('results');
    try {
      await executePlacesSearch(point, selectedCategory, radiusMeters);
    } catch {
      // Error banner and loading state already handled by executePlacesSearch
    }
  };

  // Header: Use My Location button
  const handleRequestGeolocation = async () => {
    await activateLiveLocation({ switchToResults: true });
  };

  const handleMapSearchLocation = async (location: LocationPoint) => {
    stopLiveLocationWatch();
    setLocationAlternatives([]);
    saveLastLocation(location);
    setActiveLocation(location);
    await executePlacesSearch(location, selectedCategory, radiusMeters);
  };

  const handleSaveMapLocation = async (
    location: SavedMapLocationInput,
    existingId?: string,
  ) => {
    if (!authUser || !isFirebaseConfigured()) {
      throw new Error('Sign in to save map locations to your account.');
    }

    if (existingId) {
      await updateMapLocationInFirestore(authUser.id, existingId, location);
      return;
    }

    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    await saveMapLocationToFirestore(authUser.id, id, location);
  };

  const handleDeleteMapLocation = async (id: string) => {
    if (!authUser || !isFirebaseConfigured()) {
      throw new Error('Sign in to manage your saved map locations.');
    }
    await removeMapLocationFromFirestore(authUser.id, id);
  };

  // Header: Radius change
  const handleRadiusChange = async (newRadius: number) => {
    setRadiusMeters(newRadius);
    if (authUser && isFirebaseConfigured()) {
      saveUserPreferences(authUser.id, {
        defaultRadiusMeters: newRadius,
      }).catch(() => undefined);
    }
    if (activeLocation) {
      try {
        await executePlacesSearch(activeLocation, selectedCategory, newRadius);
      } catch {
        // Error banner already updated
      }
    }
  };

  // FilterBar: Category change
  const handleCategoryChange = async (newCategory: BusinessCategoryId) => {
    setSelectedCategory(newCategory);
    setSelectedPlace(null);
    if (activeLocation) {
      try {
        await executePlacesSearch(activeLocation, newCategory, radiusMeters);
      } catch {
        // Error banner already updated
      }
    }
  };

  // Chatbot message handling
  const handleChatSend = async (rawText: string) => {
    appendMessage({ role: 'user', text: rawText });
    setIsChatProcessing(true);
    setErrorBanner(null);

    try {
      let parsed;
      if (isGeminiEnabled()) {
        try {
          parsed = await parseQueryWithGemini(rawText, {
            hasActiveLocation: Boolean(activeLocation),
            activeLocationLabel: activeLocation?.label ?? null,
            activeCategory: selectedCategory,
            awaitingField: pendingClarification?.awaitingField ?? null,
          });
        } catch {
          parsed = parseChatMessage(rawText, {
            hasActiveLocation: Boolean(activeLocation),
            activeCategory: selectedCategory,
            awaitingField: pendingClarification?.awaitingField ?? null,
          });
        }
      } else {
        parsed = parseChatMessage(rawText, {
          hasActiveLocation: Boolean(activeLocation),
          activeCategory: selectedCategory,
          awaitingField: pendingClarification?.awaitingField ?? null,
        });
      }

      if (parsed.intent === 'greeting') {
        setPendingClarification(null);
        appendMessage({
          role: 'assistant',
          text: 'Hello! Tell me what you are looking for and where — for example: "Find mobile shops near Gandhipuram" or "Show pharmacies near me".',
          suggestions: [
            'Find restaurants near me',
            'Show grocery shops within 2 km',
          ],
        });
        return;
      }

      if (parsed.intent === 'help') {
        setPendingClarification(null);
        appendMessage({
          role: 'assistant',
          text:
            'You can ask natural questions combining a business type, location, and radius:\n' +
            '• "Find mobile shops near Gandhipuram"\n' +
            '• "Show grocery shops within 2 km"\n' +
            '• "Is there a pharmacy nearby?"\n' +
            '• "Cafes in RS Puram within 1.5 km"',
        });
        return;
      }

      // Merge any pending clarification context
      let targetCategory =
        parsed.categoryId ?? pendingClarification?.categoryId ?? null;
      const targetLocationQuery =
        parsed.locationQuery ?? pendingClarification?.locationQuery ?? null;
      const targetRadius =
        parsed.radiusMeters ?? pendingClarification?.radiusMeters ?? radiusMeters;
      const targetKeyword =
        parsed.searchKeyword ?? pendingClarification?.searchKeyword ?? null;

      // Handle missing location or missing category gracefully
      if (parsed.intent === 'clarify') {
        if (parsed.missingLocation && targetCategory) {
          setPendingClarification({
            awaitingField: 'location',
            categoryId: targetCategory,
            locationQuery: null,
            radiusMeters: targetRadius,
            searchKeyword: targetKeyword,
          });
          appendMessage({
            role: 'assistant',
            text: `Got it — you want ${getCategoryDef(targetCategory).label.toLowerCase()}. Which area, city, or postal code should I search? You can also say "near me".`,
            suggestions: [
              'Near me',
              'Near Gandhipuram, Coimbatore',
              'Near Indiranagar, Bengaluru',
            ],
          });
          return;
        }

        if (parsed.missingCategory && targetLocationQuery) {
          setPendingClarification({
            awaitingField: 'category',
            categoryId: null,
            locationQuery: targetLocationQuery,
            radiusMeters: targetRadius,
          });
          appendMessage({
            role: 'assistant',
            text: `What kind of places should I search near "${targetLocationQuery}"?`,
            suggestions: [
              `Restaurants near ${targetLocationQuery}`,
              `Pharmacies near ${targetLocationQuery}`,
              `Grocery shops near ${targetLocationQuery}`,
              `All places near ${targetLocationQuery}`,
            ],
          });
          return;
        }

        setPendingClarification({
          awaitingField: activeLocation ? 'category' : 'location',
          categoryId: null,
          locationQuery: null,
          radiusMeters: targetRadius,
        });
        appendMessage({
          role: 'assistant',
          text: 'I could not tell which category or location you want. Please include a place type (like pharmacy, restaurant, grocery, cafe, mobile shop) and an area or "near me".',
          suggestions: [
            'Find pharmacies near me',
            'Find cafes near MG Road',
          ],
        });
        return;
      }

      // Complete search intent
      setPendingClarification(null);
      if (!targetCategory) targetCategory = selectedCategory || 'all';

      let targetPoint: LocationPoint | null = activeLocation;

      if (parsed.useCurrentLocation) {
        const forceGpsDetection =
          /\b(my\s+gps|detect\s+my\s+location|use\s+my\s+location|current\s+location)\b/i.test(
            rawText,
          );
        // Preserve the user's active town (e.g. Othakuthirai, Gobichettipalayam) for "nearby" queries
        if (activeLocation && !forceGpsDetection) {
          targetPoint = activeLocation;
        } else {
          try {
            const detected = await getBrowserLocation();
            if (detected.accuracyMeters && detected.accuracyMeters > 5000) {
              setCoarseIpFallback(detected);
              if (activeLocation) {
                targetPoint = activeLocation;
              } else {
                const accKm = (detected.accuracyMeters / 1000).toFixed(1);
                setPendingClarification({
                  awaitingField: 'location',
                  categoryId: targetCategory,
                  locationQuery: null,
                  radiusMeters: targetRadius,
                  searchKeyword: targetKeyword,
                });
                appendMessage({
                  role: 'assistant',
                  text: `Your browser only returned a coarse network/IP estimate (${detected.label}, ±${accKm} km) rather than true GPS. Pick your exact town below (or type any town/PIN) so I show accurate nearby shops:`,
                  suggestions: [
                    'Othakuthirai, Gobichettipalayam',
                    'Gobichettipalayam, Erode',
                    'Gandhipuram, Coimbatore',
                    detected.label,
                  ],
                });
                return;
              }
            } else {
              targetPoint = detected;
              lastLiveCoordsRef.current = {
                lat: targetPoint.lat,
                lon: targetPoint.lon,
              };
              saveLastLocation(targetPoint);
              setLiveLocationStatus('active');
              setLiveLocationNotice(null);
              startLiveLocationWatch();
              setLocationAlternatives([]);
            }
          } catch (geoErr) {
            if (activeLocation) {
              targetPoint = activeLocation;
            } else {
              const reason =
                geoErr instanceof Error
                  ? geoErr.message
                  : 'Could not detect your browser location automatically.';
              setPendingClarification({
                awaitingField: 'location',
                categoryId: targetCategory,
                locationQuery: null,
                radiusMeters: targetRadius,
                searchKeyword: targetKeyword,
              });
              appendMessage({
                role: 'assistant',
                text: `${reason} Please tell me your town, area, or 6-digit PIN code:`,
                suggestions: [
                  'Othakuthirai, Gobichettipalayam',
                  'Gobichettipalayam, Erode',
                  'Gandhipuram, Coimbatore',
                  'T. Nagar, Chennai',
                ],
              });
              return;
            }
          }
        }
      } else if (targetLocationQuery) {
        stopLiveLocationWatch();
        setCoarseIpFallback(null);
        const resolved = await geocodeLocation(targetLocationQuery);
        if (resolved.isAmbiguous && resolved.alternatives.length > 0) {
          const allChoices: LocationSuggestion[] = [
            {
              placeId: `primary-${resolved.point.lat}-${resolved.point.lon}`,
              lat: resolved.point.lat,
              lon: resolved.point.lon,
              label: resolved.point.label,
              displayName: resolved.point.displayName,
              type: 'place',
            },
            ...resolved.alternatives,
          ];
          setLocationAlternatives(allChoices);
          setSelectedCategory(targetCategory);
          setRadiusMeters(targetRadius);
          setTabletLeftTab('results');
          appendMessage({
            role: 'assistant',
            text: `Multiple places matched "${targetLocationQuery}". Please pick the exact location you meant:`,
            suggestions: allChoices
              .slice(0, 4)
              .map((c) => `${getCategoryDef(targetCategory).shortLabel} near ${c.displayName}`),
          });
          return;
        }
        targetPoint = resolved.point;
        setLocationAlternatives([]);
      }

      if (!targetPoint) {
        setPendingClarification({
          awaitingField: 'location',
          categoryId: targetCategory,
          locationQuery: null,
          radiusMeters: targetRadius,
          searchKeyword: targetKeyword,
        });
        appendMessage({
          role: 'assistant',
          text: 'Please share a city, area, or 6-digit PIN code (or click a suggestion below) so I know where to search.',
          suggestions: [
            'Gandhipuram, Coimbatore',
            'Kallakurichi',
            'Indiranagar, Bengaluru',
          ],
        });
        return;
      }

      saveLastLocation(targetPoint);
      setActiveLocation(targetPoint);
      setSelectedCategory(targetCategory);
      setRadiusMeters(targetRadius);
      setTabletLeftTab('results');

      const found = await executePlacesSearch(
        targetPoint,
        targetCategory,
        targetRadius,
        rawText,
        targetKeyword,
      );

      if (found.length > 0) {
        setSelectedPlace(found[0]);
      }

      const catLabel = getCategoryDef(targetCategory).label;
      const distLabel = formatDistance(targetRadius);

      if (found.length === 0) {
        appendMessage({
          role: 'assistant',
          text: `I searched OpenStreetMap for ${catLabel.toLowerCase()} within ${distLabel} of ${targetPoint.label}, but no matching listings were found.\n\nTry increasing the radius or switching to "All Places".`,
          suggestions: [
            'Within 5 km',
            `All places near ${targetPoint.label}`,
          ],
        });
      } else {
        let replyText = `${targetPoint.resolvedPinInfo ? `${targetPoint.resolvedPinInfo}\n\n` : ''}Found ${found.length} real ${catLabel.toLowerCase()} listing${found.length === 1 ? '' : 's'} within ${distLabel} of ${targetPoint.label}. Closest results:`;
        if (isGeminiEnabled()) {
          const aiSummary = await summarizeResultsWithGemini({
            userQuery: rawText,
            locationLabel: targetPoint.label,
            radiusLabel: distLabel,
            categoryLabel: catLabel,
            places: found,
          });
          if (aiSummary) {
            replyText = aiSummary;
          }
        }
        if (
          targetPoint.source === 'geolocation' &&
          targetPoint.accuracyMeters &&
          targetPoint.accuracyMeters > 2500
        ) {
          const accKm = (targetPoint.accuracyMeters / 1000).toFixed(1);
          replyText += `\n\nNote: Browser network/IP location estimated "${targetPoint.label}" (±${accKm} km). If you are in a different town (e.g. Gobichettipalayam), type your town name to search there instead.`;
        }
        appendMessage({
          role: 'assistant',
          text: replyText,
          placesPreview: found.slice(0, 3),
        });
      }
    } catch (err) {
      const msg =
        err instanceof ServiceRequestError || err instanceof Error
          ? err.message
          : 'Something went wrong while searching.';
      appendMessage({
        role: 'assistant',
        text: msg,
        isError: true,
      });
    } finally {
      setIsChatProcessing(false);
    }
  };

  // Toggle favorite in Cloud Firestore (when signed in) and localStorage
  const handleToggleFavorite = (place: PlaceResult) => {
    const exists = favorites.some((item) => item.id === place.id);
    if (authUser && isFirebaseConfigured()) {
      if (exists) {
        removeFavoriteFromFirestore(authUser.id, place.id).catch(
          () => undefined,
        );
      } else {
        saveFavoriteToFirestore(authUser.id, place).catch(() => undefined);
      }
    }
    setFavorites((prev) => {
      const updated = exists
        ? prev.filter((item) => item.id !== place.id)
        : [place, ...prev];
      saveFavorites(updated);
      return updated;
    });
  };

  // Run recent search from SavedDrawer
  const handleRunRecentSearch = async (recent: RecentSearch) => {
    stopLiveLocationWatch();
    setCoarseIpFallback(null);
    saveLastLocation(recent.location);
    setActiveLocation(recent.location);
    setSelectedCategory(recent.categoryId);
    setRadiusMeters(recent.radiusMeters);
    setTabletLeftTab('results');
    setMobileTab('results');
    try {
      await executePlacesSearch(
        recent.location,
        recent.categoryId,
        recent.radiusMeters,
        recent.query,
      );
    } catch {
      // Handled by errorBanner
    }
  };

  // Select a place (syncs map marker & list scroll)
  const handleSelectPlace = (place: PlaceResult) => {
    setSelectedPlace(place);
    setTabletLeftTab('results');

    const cardEl = document.getElementById(`place-card-${place.id}`);
    cardEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  // Category counts for FilterBar
  const categoryCounts = useMemo(() => {
    const counts: Partial<Record<BusinessCategoryId, number>> = {};
    for (const p of places) {
      counts[p.categoryId] = (counts[p.categoryId] ?? 0) + 1;
    }
    return counts;
  }, [places]);

  // Filtered + sorted places
  const visiblePlaces = useMemo(() => {
    const keyword = textFilter.trim().toLowerCase();
    const filtered = places.filter((p) => {
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) {
        return false;
      }
      if (!keyword) return true;
      return (
        p.name.toLowerCase().includes(keyword) ||
        (p.address?.toLowerCase().includes(keyword) ?? false) ||
        (p.cuisine?.toLowerCase().includes(keyword) ?? false) ||
        p.rawCategoryTag.toLowerCase().includes(keyword)
      );
    });

    const sorted = [...filtered];
    if (sortBy === 'distance') {
      sorted.sort((a, b) => a.distanceMeters - b.distanceMeters);
    } else if (sortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'category') {
      sorted.sort(
        (a, b) =>
          a.categoryLabel.localeCompare(b.categoryLabel) ||
          a.distanceMeters - b.distanceMeters,
      );
    }
    return sorted;
  }, [places, selectedCategory, textFilter, sortBy]);

  const activeSidebarSection: SidebarNavSection = isSettingsOpen
    ? 'settings'
    : isSavedOpen
      ? savedInitialTab === 'recent'
        ? 'history'
        : 'saved'
      : tabletLeftTab === 'chat'
        ? 'chat'
        : 'find';

  const handleSelectSidebarSection = (section: SidebarNavSection) => {
    setIsMobileMenuOpen(false);
    if (section === 'find') {
      setTabletLeftTab('results');
      setMobileTab('results');
    } else if (section === 'chat') {
      setTabletLeftTab('chat');
      setMobileTab('chat');
    } else if (section === 'saved') {
      setSavedInitialTab('favorites');
      setIsSavedOpen(true);
    } else if (section === 'history') {
      setSavedInitialTab('recent');
      setIsSavedOpen(true);
    } else if (section === 'settings') {
      setIsSettingsOpen(true);
    }
  };

  return (
    <div className="nearme-ambient-bg flex h-[100dvh] overflow-hidden text-slate-900 dark:text-slate-100">
      {/* Desktop Left Navigation Rail */}
      <div className="hidden lg:flex">
        <Sidebar
          activeSection={activeSidebarSection}
          favoritesCount={favorites.length}
          authUser={authUser}
          onSelectSection={handleSelectSidebarSection}
          onDiscoverNow={() => {
            setTabletLeftTab('results');
            setMobileTab('results');
            if (!activeLocation) {
              void handleRequestGeolocation();
            } else {
              void executePlacesSearch(
                activeLocation,
                selectedCategory,
                radiusMeters,
              ).catch(() => undefined);
            }
          }}
          onOpenAccount={() => setIsShareOpen(true)}
        />
      </div>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/65 backdrop-blur-xs lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div className="h-full" onClick={(e) => e.stopPropagation()}>
            <Sidebar
              activeSection={activeSidebarSection}
              favoritesCount={favorites.length}
              authUser={authUser}
              onSelectSection={handleSelectSidebarSection}
              onDiscoverNow={() => {
                setIsMobileMenuOpen(false);
                setTabletLeftTab('results');
                setMobileTab('results');
                if (!activeLocation) {
                  void handleRequestGeolocation();
                }
              }}
              onOpenAccount={() => {
                setIsMobileMenuOpen(false);
                setIsShareOpen(true);
              }}
            />
          </div>
        </div>
      )}

      {/* Right Main SaaS Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header
          activeLocation={activeLocation}
          radiusMeters={radiusMeters}
          isLocating={isLocating}
          isSearchingPlaces={isSearchingPlaces}
          favoritesCount={favorites.length}
          recentCount={recentSearches.length}
          isSharingActive={
            shareState.isActive || remoteShare?.status === 'accepted_active'
          }
          theme={theme}
          onSelectSuggestion={handleSelectSuggestion}
          onSubmitLocationText={handleSubmitLocationText}
          onEmptyLocationSubmit={() =>
            setErrorBanner(
              'Please enter a city, area, landmark, or postal code, or click "Use My Location".',
            )
          }
          onRequestGeolocation={handleRequestGeolocation}
          onRadiusChange={handleRadiusChange}
          onOpenSaved={() => {
            setSavedInitialTab('favorites');
            setIsSavedOpen(true);
          }}
          onOpenShare={() => setIsShareOpen(true)}
          onToggleTheme={() =>
            setTheme((prev) => {
              const next = prev === 'dark' ? 'light' : 'dark';
              if (authUser && isFirebaseConfigured()) {
                saveUserPreferences(authUser.id, { theme: next }).catch(
                  () => undefined,
                );
              }
              return next;
            })
          }
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        />

      {/* Top Real-Time Location Prompt / Live Status Bar */}
      {(liveLocationStatus === 'prompt' ||
        liveLocationStatus === 'locating' ||
        (liveLocationStatus === 'active' &&
          activeLocation?.source === 'geolocation') ||
        liveLocationStatus === 'denied' ||
        liveLocationStatus === 'unavailable') && (() => {
        const isLowAccuracyIp = Boolean(
          liveLocationStatus === 'active' &&
            activeLocation?.source === 'geolocation' &&
            activeLocation.accuracyMeters &&
            activeLocation.accuracyMeters > 2500,
        );
        const accuracyKm = activeLocation?.accuracyMeters
          ? (activeLocation.accuracyMeters / 1000).toFixed(1)
          : null;

        return (
          <div
            role="status"
            className={`border-b px-4 py-1.5 text-xs backdrop-blur-md ${
              isLowAccuracyIp ||
              liveLocationStatus === 'denied' ||
              liveLocationStatus === 'unavailable'
                ? 'border-amber-200/80 bg-amber-50/85 text-amber-950 dark:border-amber-500/20 dark:bg-amber-500/[0.08] dark:text-amber-200'
                : liveLocationStatus === 'active'
                  ? 'border-emerald-200/80 bg-emerald-50/85 text-emerald-950 dark:border-emerald-500/20 dark:bg-emerald-500/[0.08] dark:text-emerald-200'
                  : 'border-zinc-200/80 bg-white/80 text-zinc-800 dark:border-white/[0.07] dark:bg-[#101218]/90 dark:text-zinc-200'
            }`}
          >
            <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                {liveLocationStatus === 'locating' ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-teal-600 dark:text-teal-400" />
                ) : liveLocationStatus === 'active' && !isLowAccuracyIp ? (
                  <span
                    className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-500"
                    aria-hidden="true"
                  />
                ) : (
                  <Navigation className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                )}

                <span className="min-w-0 font-medium leading-4">
                  {isLowAccuracyIp && activeLocation
                    ? `Approximate browser location (±${accuracyKm} km). Search your town for accurate nearby results.`
                    : liveLocationStatus === 'active' && activeLocation
                      ? `Live Location ON — Showing real nearby places around ${activeLocation.label}`
                      : liveLocationStatus === 'locating'
                        ? 'Detecting your live location — allow browser permission to show nearby shops on the map...'
                        : liveLocationStatus === 'denied' ||
                            liveLocationStatus === 'unavailable'
                          ? liveLocationNotice ||
                            'Turn on location access to automatically show nearby shops around you.'
                          : 'Turn on live location to automatically discover nearby shops around you on the map.'}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {liveLocationStatus === 'active' ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void activateLiveLocation({
                          switchToResults: false,
                        })
                      }
                      disabled={isLocating}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-300/80 bg-white px-2.5 text-[11px] font-semibold text-zinc-800 transition hover:bg-zinc-100 disabled:opacity-60 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:bg-white/[0.12]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Refresh
                    </button>
                    <button
                      type="button"
                      onClick={stopLiveLocationWatch}
                      className="h-7 rounded-md px-2 text-[11px] font-medium opacity-75 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/[0.06]"
                    >
                      Pause
                    </button>
                  </>
                ) : (
                  <>
                    {coarseIpFallback && (
                      <button
                        type="button"
                        onClick={() => {
                          const pt: LocationPoint = { ...coarseIpFallback };
                          setCoarseIpFallback(null);
                          setLiveLocationStatus('dismissed');
                          saveLastLocation(pt);
                          setActiveLocation(pt);
                          void executePlacesSearch(
                            pt,
                            selectedCategory,
                            radiusMeters,
                          ).catch(() => undefined);
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300/80 bg-white px-2.5 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-amber-200 dark:hover:bg-white/[0.12]"
                      >
                        Use approximate area
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void activateLiveLocation({
                          switchToResults: true,
                        })
                      }
                      disabled={isLocating}
                      className="inline-flex h-7 items-center gap-1 rounded-md bg-zinc-900 px-2.5 text-[11px] font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-60 dark:bg-teal-500 dark:text-zinc-950 dark:hover:bg-teal-400"
                    >
                      <Navigation className="h-3 w-3" />
                      {isLocating
                        ? 'Locating...'
                        : liveLocationStatus === 'denied' ||
                            liveLocationStatus === 'unavailable'
                          ? 'Retry Location'
                          : 'Turn On Location'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLiveLocationStatus('dismissed')}
                      className="h-7 rounded-md px-2 text-[11px] font-medium opacity-75 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/[0.06]"
                    >
                      Dismiss
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Active Live Location Sharing Banner */}
      {shareState.isActive && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-200"
        >
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 animate-pulse text-emerald-600 dark:text-emerald-400" />
            <span>
              <strong>
                {shareState.isLocalPreviewOnly
                  ? 'Local location preview active'
                  : 'Live location sharing active'}
              </strong>{' '}
              — nothing is shared publicly.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsShareOpen(true)}
              className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-[#0b1222] dark:text-emerald-200"
            >
              Details
            </button>
            <button
              type="button"
              onClick={() => stopLiveSharing('stopped')}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop sharing
            </button>
          </div>
        </div>
      )}

      {/* Global Error Banner */}
      {errorBanner && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/70 dark:text-rose-200 sm:text-sm"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span className="break-words">{errorBanner}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {activeLocation && (
              <button
                type="button"
                onClick={() =>
                  executePlacesSearch(
                    activeLocation,
                    selectedCategory,
                    radiusMeters,
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-500"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            )}
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="rounded-md px-2 py-1 text-xs font-medium hover:bg-rose-100 dark:hover:bg-rose-900/70"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace: Full-bleed Map on Desktop + Floating Category Strip & Glass Panel */}
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Interactive map (full-bleed behind floating panels on desktop) */}
        <section
          aria-label="Interactive map"
          className={`${
            mobileTab === 'map' ? 'order-3 flex min-h-0 flex-1' : 'hidden'
          } overflow-hidden md:order-none md:absolute md:inset-0 md:z-0 md:flex`}
        >
          {(isWideMapViewport || mobileTab === 'map') && (
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-slate-100 text-sm font-medium text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                  Loading interactive map…
                </div>
              }
            >
              <MapView
              centerLocation={activeLocation}
              radiusMeters={radiusMeters}
              places={visiblePlaces}
              selectedPlace={selectedPlace}
              liveFriendLocation={
                remoteShare?.status === 'accepted_active' && remoteShare.coords
                  ? {
                      label:
                        remoteShareRole === 'owner'
                          ? remoteShare.acceptedInviteeName || 'Friend'
                          : `${authUser?.name || 'You'} (shared)`,
                      lat: remoteShare.coords.lat,
                      lon: remoteShare.coords.lon,
                      lastUpdatedAt: remoteShare.lastUpdatedAt,
                    }
                  : null
              }
              savedLocations={
                mapLocationsOwnerId === authUser?.id ? savedMapLocations : []
              }
              currentUserId={authUser?.id ?? null}
              isLocating={isLocating}
              mapLocationsError={
                mapLocationsErrorOwnerId === authUser?.id
                  ? mapLocationsError
                  : null
              }
              theme={theme}
              onSelectPlace={handleSelectPlace}
              onOpenDetails={setDetailsPlace}
              onSearchLocation={handleMapSearchLocation}
              onRequestLocation={async () => {
                const error = await activateLiveLocation({
                  switchToResults: false,
                });
                if (error) throw new Error(error);
              }}
              onSaveLocation={handleSaveMapLocation}
              onDeleteLocation={handleDeleteMapLocation}
              onOpenAccount={() => setIsShareOpen(true)}
              />
            </Suspense>
          )}
        </section>

        {/* Top Floating Category Pills Row + Mobile View Switcher */}
        <div className="relative z-20 shrink-0 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-[#32CD32]/20 dark:bg-[#0B0B0C]/92 md:pointer-events-none md:border-b-0 md:bg-transparent md:px-4 md:pt-3 md:backdrop-blur-none dark:md:bg-transparent">
          <div className="pointer-events-auto md:inline-block [&>div]:px-3 [&>div]:py-2 md:[&>div]:p-0">
            <CategoryStrip
              selectedCategory={selectedCategory}
              fetchedCategoryScope={fetchedCategoryScope}
              totalCount={places.length}
              categoryCounts={categoryCounts}
              onCategoryChange={handleCategoryChange}
            />
          </div>

          <nav
            aria-label="Mobile view switcher"
            className="grid grid-cols-3 gap-1 border-t border-slate-200/80 p-1.5 dark:border-[#32CD32]/15 md:hidden"
          >
            <button
              type="button"
              onClick={() => {
                setTabletLeftTab('results');
                setMobileTab('results');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mobileTab === 'results'
                  ? 'bg-[#32CD32] text-[#0B0B0C] shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Places ({visiblePlaces.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTabletLeftTab('chat');
                setMobileTab('chat');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mobileTab === 'chat'
                  ? 'bg-[#32CD32] text-[#0B0B0C] shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Ask AI</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileTab('map')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mobileTab === 'map'
                  ? 'bg-[#32CD32] text-[#0B0B0C] shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>Map</span>
            </button>
          </nav>
        </div>

        {/* Floating Left Glass Panel (switches cleanly between Find Near Me Results and Ask NearMe AI) */}
        <section
          aria-label={
            tabletLeftTab === 'chat'
              ? 'NearMe AI Assistant'
              : 'Nearby business results'
          }
          className={`${
            mobileTab === 'map' ? 'hidden md:flex' : 'flex'
          } relative z-10 min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden bg-white/95 dark:bg-[#0B0B0C]/95 md:pointer-events-auto md:mb-4 md:ml-4 md:mt-2.5 md:w-[410px] md:rounded-2xl md:border md:border-slate-200/90 md:shadow-[0_18px_50px_rgba(0,0,0,0.65)] dark:md:border-[#32CD32]/25 xl:w-[445px]`}
        >
          {/* Tablet Switch Header (md..lg where desktop Sidebar rail is hidden) */}
          <div className="hidden grid-cols-2 gap-1 border-b border-slate-200/80 bg-slate-50/80 p-1.5 dark:border-[#32CD32]/15 dark:bg-[#0B0B0C]/90 md:grid lg:hidden">
            <button
              type="button"
              onClick={() => setTabletLeftTab('results')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                tabletLeftTab === 'results'
                  ? 'bg-[#32CD32] text-[#0B0B0C]'
                  : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/[0.06]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Places ({visiblePlaces.length})
            </button>
            <button
              type="button"
              onClick={() => setTabletLeftTab('chat')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                tabletLeftTab === 'chat'
                  ? 'bg-[#32CD32] text-[#0B0B0C]'
                  : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              Ask NearMe AI
            </button>
          </div>

          {(tabletLeftTab === 'chat' || mobileTab === 'chat') &&
          !(tabletLeftTab === 'results' && mobileTab !== 'chat') ? (
            <div className="min-h-0 flex-1">
              <ChatAssistant
                messages={messages}
                isProcessing={isChatProcessing || isLocating}
                isCloudSynced={Boolean(authUser && isFirebaseConfigured())}
                onSendMessage={handleChatSend}
                onClearChat={() => {
                  const cloudIds = messages
                    .filter((m) => m.id !== 'welcome-msg')
                    .map((m) => m.id);
                  if (authUser && isFirebaseConfigured() && cloudIds.length > 0) {
                    clearChatMessagesInFirestore(authUser.id, cloudIds).catch(
                      () => undefined,
                    );
                  }
                  setMessages([INITIAL_ASSISTANT_MESSAGE]);
                }}
                onSelectPlacePreview={(place) => {
                  handleSelectPlace(place);
                  setTabletLeftTab('results');
                  setMobileTab('map');
                }}
              />
            </div>
          ) : (
            <>
              <FilterBar
                sortBy={sortBy}
                textFilter={textFilter}
                filteredCount={visiblePlaces.length}
                viewMode={resultsViewMode}
                onSortChange={setSortBy}
                onTextFilterChange={setTextFilter}
                onViewModeChange={setResultsViewMode}
              />

              <div className="flex-1 overflow-y-auto p-3">
                {locationAlternatives.length > 0 && (
                  <div className="mb-3 rounded-2xl border border-teal-200/80 bg-teal-50/70 p-3 text-xs dark:border-teal-400/25 dark:bg-teal-400/10">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-teal-900 dark:text-teal-200">
                        Multiple locations matched — select one:
                      </span>
                      <button
                        type="button"
                        onClick={() => setLocationAlternatives([])}
                        className="text-[11px] text-teal-700 hover:underline dark:text-teal-300"
                      >
                        Dismiss
                      </button>
                    </div>
                    <div className="mt-2 flex flex-col gap-1.5">
                      {locationAlternatives.map((alt) => (
                        <button
                          key={alt.placeId}
                          type="button"
                          onClick={() => handleSelectSuggestion(alt)}
                          className="rounded-xl border border-teal-200 bg-white px-2.5 py-1.5 text-left text-xs font-medium text-slate-900 transition hover:bg-teal-50 dark:border-teal-400/20 dark:bg-[#091920] dark:text-slate-100 dark:hover:bg-[#0e2630]"
                        >
                          <div className="font-semibold">{alt.label}</div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {alt.displayName}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {isSearchingPlaces ? (
                  <div className="space-y-3" aria-label="Loading nearby places">
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-[#32CD32]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Finding nearby listings...</span>
                    </div>
                    {[1, 2, 3, 4].map((skeleton) => (
                      <div
                        key={skeleton}
                        className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-[#32CD32]/20 dark:bg-[#141518]"
                      >
                        <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-white/10" />
                        <div className="mt-2 h-4 w-2/3 rounded bg-slate-200 dark:bg-white/10" />
                        <div className="mt-3 h-3 w-full rounded bg-slate-100 dark:bg-white/[0.06]" />
                      </div>
                    ))}
                  </div>
                ) : !activeLocation ? (
                  <div className="space-y-4 py-1">
                    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-[#32CD32]/25 dark:bg-[#141518]">
                      <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                        Start exploring an area
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-zinc-300">
                        Search any town, neighborhood, landmark, or 6-digit PIN
                        above, or jump straight into an area below.
                      </p>
                      <button
                        type="button"
                        onClick={handleRequestGeolocation}
                        disabled={isLocating}
                        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#32CD32] px-3.5 py-2 text-xs font-bold text-[#0B0B0C] shadow-[0_0_18px_rgba(50,205,50,0.35)] transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-[#32CD32] disabled:opacity-60"
                      >
                        {isLocating ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Navigation className="h-3.5 w-3.5" />
                        )}
                        <span>Use my current location</span>
                      </button>
                    </div>

                    <div>
                      <p className="mb-2 px-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-teal-200/65">
                        Popular areas
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { name: 'Othakuthirai', region: 'Gobichettipalayam' },
                          { name: 'Gobichettipalayam', region: 'Erode' },
                          { name: 'Gandhipuram', region: 'Coimbatore' },
                          { name: 'T. Nagar', region: 'Chennai' },
                        ].map((area) => (
                          <button
                            key={area.name}
                            type="button"
                            onClick={() =>
                              handleSubmitLocationText(
                                `${area.name}, ${area.region}`,
                              )
                            }
                            className="group flex items-start gap-2 rounded-xl border border-slate-200/90 bg-white p-2.5 text-left shadow-2xs transition hover:-translate-y-px hover:border-teal-400/50 hover:bg-teal-50/20 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-400/30 dark:border-teal-400/15 dark:bg-[#091a21]/85 dark:hover:border-teal-400/45 dark:hover:bg-[#0d222b]"
                          >
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-[#2dd4bf]" />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                                {area.name}
                              </div>
                              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {area.region}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {recentSearches.length > 0 && (
                      <div>
                        <p className="mb-2 px-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-teal-200/65">
                          Recent searches
                        </p>
                        <div className="space-y-1.5">
                          {recentSearches.slice(0, 3).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => handleRunRecentSearch(item)}
                              className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-left text-xs shadow-2xs transition hover:border-teal-400/40 dark:border-teal-400/15 dark:bg-[#091a21]/85 dark:hover:border-teal-400/40"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-medium text-slate-900 dark:text-white">
                                  {item.location.label}
                                </div>
                                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  {getCategoryDef(item.categoryId).label}
                                </div>
                              </div>
                              <span className="shrink-0 text-[11px] font-semibold text-teal-700 dark:text-[#5eead4]">
                                Open
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : visiblePlaces.length === 0 && errorBanner ? (
                  <div className="flex h-full flex-col items-center justify-center px-4 py-12 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                      <AlertTriangle className="h-6 w-6" />
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                      Could not load nearby places
                    </h3>
                    <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {errorBanner}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        executePlacesSearch(
                          activeLocation,
                          selectedCategory,
                          radiusMeters,
                        ).catch(() => undefined)
                      }
                      className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2dd4bf] to-[#06b6d4] px-4 py-2 text-xs font-bold text-slate-950"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry Search
                    </button>
                  </div>
                ) : visiblePlaces.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center px-4 py-12 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-[#0a1d24] dark:text-slate-400">
                      <MapPinOff className="h-6 w-6" />
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                      No matching places found
                    </h3>
                    <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      Try widening your search radius, clearing the keyword filter,
                      or selecting &ldquo;All&rdquo;.
                    </p>
                    {selectedCategory !== 'all' && (
                      <button
                        type="button"
                        onClick={() => handleCategoryChange('all')}
                        className="mt-4 rounded-full bg-gradient-to-r from-[#2dd4bf] to-[#06b6d4] px-4 py-2 text-xs font-bold text-slate-950"
                      >
                        Show All Categories
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    className={
                      resultsViewMode === 'grid'
                        ? 'grid grid-cols-1 gap-2.5 sm:grid-cols-2'
                        : 'space-y-2.5'
                    }
                  >
                    {visiblePlaces.map((place) => (
                      <BusinessCard
                        key={place.id}
                        place={place}
                        viewMode={resultsViewMode}
                        isSelected={selectedPlace?.id === place.id}
                        isFavorite={favoriteIds.has(place.id)}
                        onSelect={(p) => {
                          handleSelectPlace(p);
                        }}
                        onOpenDetails={setDetailsPlace}
                        onToggleFavorite={handleToggleFavorite}
                      />
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </main>
      </div>

      {/* Modals & Drawers */}
      <SettingsModal
        isOpen={isSettingsOpen}
        theme={theme}
        radiusMeters={radiusMeters}
        activeLocationLabel={activeLocation?.label ?? null}
        authUser={authUser}
        onClose={() => setIsSettingsOpen(false)}
        onToggleTheme={() =>
          setTheme((prev) => {
            const next = prev === 'dark' ? 'light' : 'dark';
            if (authUser && isFirebaseConfigured()) {
              saveUserPreferences(authUser.id, { theme: next }).catch(
                () => undefined,
              );
            }
            return next;
          })
        }
        onRadiusChange={handleRadiusChange}
        onOpenAccountModal={() => setIsShareOpen(true)}
        onResetSavedArea={() => {
          stopLiveLocationWatch();
          clearLastLocation();
          setActiveLocation(null);
          setPlaces([]);
          setSelectedPlace(null);
        }}
      />

      <BusinessDetailsModal
        place={detailsPlace}
        nearbyPlaces={visiblePlaces}
        centerLocation={activeLocation}
        isFavorite={detailsPlace ? favoriteIds.has(detailsPlace.id) : false}
        onClose={() => setDetailsPlace(null)}
        onToggleFavorite={handleToggleFavorite}
        onSelectNearbyPlace={(nextPlace) => {
          setDetailsPlace(nextPlace);
          setSelectedPlace(nextPlace);
        }}
      />

      <SavedDrawer
        isOpen={isSavedOpen}
        initialTab={savedInitialTab}
        favorites={favorites}
        recentSearches={recentSearches}
        onClose={() => setIsSavedOpen(false)}
        onRemoveFavorite={handleToggleFavorite}
        onOpenPlaceDetails={setDetailsPlace}
        onShowPlaceOnMap={(place) => {
          setSelectedPlace(place);
          setMobileTab('map');
        }}
        onRunRecentSearch={handleRunRecentSearch}
        onClearRecentSearches={() => {
          if (authUser && isFirebaseConfigured()) {
            clearRecentSearchesInFirestore(
              authUser.id,
              recentSearches.map((r) => r.id),
            ).catch(() => undefined);
          }
          setRecentSearches([]);
          saveRecentSearches([]);
        }}
      />

      <ShareLocationModal
        isOpen={isShareOpen}
        shareState={shareState}
        authUser={authUser}
        authBusy={authBusy}
        authError={authError}
        remoteShare={remoteShare}
        remoteShareBusy={remoteShareBusy}
        remoteShareError={remoteShareError}
        pendingInviteToken={pendingInviteToken}
        inviteDetails={inviteDetails}
        inviteValidationError={inviteValidationError}
        onClose={() => setIsShareOpen(false)}
        onLoginEmail={handleAuthLoginEmail}
        onRegisterEmail={handleAuthRegisterEmail}
        onLoginGoogle={handleAuthLoginGoogle}
        onLogout={handleAuthLogout}
        onCreateInvite={handleCreateRemoteInvite}
        onValidateInvite={handleValidateInvite}
        onAcceptInvite={handleAcceptRemoteInvite}
        onDeclineInvite={handleDeclineRemoteInvite}
        onStopRemoteShare={handleStopRemoteShare}
        onClearRemoteShare={() => {
          setRemoteShare(null);
          setRemoteShareRole(null);
          setRemoteShareError(null);
        }}
        onStartLocalPreviewShare={startLocalPreviewShare}
        onStopLocalPreview={() => stopLiveSharing('stopped')}
      />
    </div>
  );
}

export default App;
