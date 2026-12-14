import {
  Bookmark,
  Clock,
  ExternalLink,
  Heart,
  History,
  Map as MapIcon,
  MapPin,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getCategoryDef } from '../config/categories';
import type { PlaceResult, RecentSearch } from '../types/business';
import {
  buildOpenStreetMapUrl,
  formatDistance,
} from '../utils/distance';

interface SavedDrawerProps {
  isOpen: boolean;
  initialTab?: 'favorites' | 'recent';
  favorites: PlaceResult[];
  recentSearches: RecentSearch[];
  onClose: () => void;
  onRemoveFavorite: (place: PlaceResult) => void;
  onOpenPlaceDetails: (place: PlaceResult) => void;
  onShowPlaceOnMap: (place: PlaceResult) => void;
  onRunRecentSearch: (search: RecentSearch) => void;
  onClearRecentSearches: () => void;
}

export function SavedDrawer({
  isOpen,
  initialTab = 'favorites',
  favorites,
  recentSearches,
  onClose,
  onRemoveFavorite,
  onOpenPlaceDetails,
  onShowPlaceOnMap,
  onRunRecentSearch,
  onClearRecentSearches,
}: SavedDrawerProps) {
  const [tab, setTab] = useState<'favorites' | 'recent'>(initialTab);
  const [prevOpen, setPrevOpen] = useState(isOpen);

  if (isOpen && !prevOpen) {
    setPrevOpen(true);
    setTab(initialTab);
  } else if (!isOpen && prevOpen) {
    setPrevOpen(false);
  }

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Saved places and recent searches"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111115]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3.5 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Bookmark className="h-5 w-5 text-amber-500" />
            <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-white">
              Saved &amp; History
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved drawer"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-zinc-200/80 p-2.5 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setTab('favorites')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              tab === 'favorites'
                ? 'bg-zinc-900 text-white dark:bg-teal-600'
                : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
            }`}
          >
            <Heart className="h-3.5 w-3.5" />
            <span>Favorites ({favorites.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('recent')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              tab === 'recent'
                ? 'bg-zinc-900 text-white dark:bg-teal-600'
                : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>Recent ({recentSearches.length})</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'favorites' ? (
            favorites.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <Heart className="h-10 w-10 text-zinc-300 dark:text-zinc-700" />
                <p className="mt-3 text-sm font-semibold text-zinc-700 dark:text-zinc-200">
                  No saved places yet
                </p>
                <p className="mt-1 max-w-xs text-xs text-zinc-500 dark:text-zinc-400">
                  Tap the heart icon on any business card to save it here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {favorites.map((place) => {
                  const category = getCategoryDef(place.categoryId);
                  return (
                    <div
                      key={place.id}
                      className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-[#17171c]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${category.badgeClass}`}
                          >
                            {category.shortLabel}
                          </span>
                          <h3 className="mt-1 truncate text-sm font-semibold text-zinc-900 dark:text-white">
                            {place.name}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveFavorite(place)}
                          aria-label={`Remove ${place.name} from favorites`}
                          className="shrink-0 rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        {place.address ?? 'Address not available'}
                      </p>

                      <div className="mt-2.5 flex items-center gap-1.5">
                        <a
                          href={
                            place.openStreetMapUrl ||
                            buildOpenStreetMapUrl(place.lat, place.lon)
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-700 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>OpenStreetMap</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            onShowPlaceOnMap(place);
                            onClose();
                          }}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-[#111115] dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          <MapIcon className="h-3.5 w-3.5" />
                          <span>Map</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenPlaceDetails(place);
                            onClose();
                          }}
                          className="inline-flex items-center justify-center rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-[#111115] dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : recentSearches.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Clock className="h-10 w-10 text-zinc-300 dark:text-zinc-700" />
              <p className="mt-3 text-sm font-semibold text-zinc-700 dark:text-zinc-200">
                No recent searches yet
              </p>
              <p className="mt-1 max-w-xs text-xs text-zinc-500 dark:text-zinc-400">
                Your recent location and chat searches will appear here for quick re-use.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between pb-1">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Saved searches
                </span>
                <button
                  type="button"
                  onClick={onClearRecentSearches}
                  className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
                >
                  Clear history
                </button>
              </div>

              {recentSearches.map((item) => {
                const cat = getCategoryDef(item.categoryId);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onRunRecentSearch(item);
                      onClose();
                    }}
                    className="flex w-full items-start justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 text-left transition hover:border-teal-500/60 hover:bg-teal-50/30 dark:border-zinc-800 dark:bg-[#17171c] dark:hover:border-teal-500/60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-white">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                        <span className="truncate">{item.location.label}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        {cat.label} • within {formatDistance(item.radiusMeters)}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] tabular-nums text-zinc-400">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
