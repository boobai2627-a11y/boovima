import {
  ArrowRight,
  Bookmark,
  Loader2,
  MapPin,
  Menu,
  Moon,
  Navigation,
  Radio,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { RADIUS_OPTIONS } from '../config/env';
import { searchLocations } from '../services/googleGeocoding';
import type {
  LocationPoint,
  LocationSuggestion,
  ThemeMode,
} from '../types/business';

interface HeaderProps {
  activeLocation: LocationPoint | null;
  radiusMeters: number;
  isLocating: boolean;
  isSearchingPlaces: boolean;
  favoritesCount: number;
  recentCount: number;
  isSharingActive: boolean;
  theme: ThemeMode;
  onSelectSuggestion: (suggestion: LocationSuggestion) => void;
  onSubmitLocationText: (query: string) => void;
  onEmptyLocationSubmit: () => void;
  onRequestGeolocation: () => void;
  onRadiusChange: (radiusMeters: number) => void;
  onOpenSaved: () => void;
  onOpenShare: () => void;
  onToggleTheme: () => void;
  onOpenMobileMenu?: () => void;
}

export function Header({
  activeLocation,
  radiusMeters,
  isLocating,
  isSearchingPlaces,
  favoritesCount,
  recentCount,
  isSharingActive,
  theme,
  onSelectSuggestion,
  onSubmitLocationText,
  onEmptyLocationSubmit,
  onRequestGeolocation,
  onRadiusChange,
  onOpenSaved,
  onOpenShare,
  onToggleTheme,
  onOpenMobileMenu,
}: HeaderProps) {
  const [editedQuery, setEditedQuery] = useState<string | null>(null);
  const [prevLocation, setPrevLocation] = useState<LocationPoint | null>(
    activeLocation,
  );
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);

  if (prevLocation !== activeLocation) {
    setPrevLocation(activeLocation);
    setEditedQuery(null);
    setDropdownOpen(false);
  }

  const query = editedQuery ?? activeLocation?.label ?? '';

  // Close autocomplete on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      suggestAbortRef.current?.abort();
    };
  }, []);

  const cancelPendingAutocomplete = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    suggestAbortRef.current?.abort();
    suggestAbortRef.current = null;
  };

  const handleQueryChange = (nextValue: string) => {
    setEditedQuery(nextValue);
    cancelPendingAutocomplete();

    const trimmed = nextValue.trim();
    const isPartialDigits = /^\d{1,5}$/.test(trimmed);
    if (trimmed.length < 3 || isPartialDigits) {
      setSuggestions([]);
      setDropdownOpen(false);
      setIsSuggesting(false);
      return;
    }

    debounceTimerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      suggestAbortRef.current = controller;
      setIsSuggesting(true);
      try {
        const items = await searchLocations(trimmed, 5, controller.signal);
        setSuggestions(items);
        setDropdownOpen(items.length > 0);
        setHighlightedIdx(-1);
      } catch {
        setSuggestions([]);
      } finally {
        setIsSuggesting(false);
      }
    }, 700);
  };

  const handleSelectItem = (picked: LocationSuggestion) => {
    cancelPendingAutocomplete();
    setEditedQuery(picked.label);
    setDropdownOpen(false);
    onSelectSuggestion(picked);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (highlightedIdx >= 0 && suggestions[highlightedIdx]) {
      handleSelectItem(suggestions[highlightedIdx]);
      return;
    }

    const trimmed = query.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      onEmptyLocationSubmit();
      return;
    }
    cancelPendingAutocomplete();
    setDropdownOpen(false);
    onSubmitLocationText(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        prev <= 0 ? suggestions.length - 1 : prev - 1,
      );
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-xl dark:border-[#32CD32]/20 dark:bg-[#0B0B0C]/90">
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-5">
        {/* Compact Brand / Mobile Menu (Desktop brand lives in Sidebar rail) */}
        <div className="flex shrink-0 items-center gap-2 lg:hidden">
          {onOpenMobileMenu && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 dark:border-[#32CD32]/25 dark:bg-[#141518] dark:text-[#32CD32]"
            >
              <Menu className="h-4 w-4" />
            </button>
          )}
          <div className="flex h-9 items-center overflow-hidden rounded-xl border border-slate-200/80 bg-black px-2 py-1 dark:border-zinc-800/80">
            <img
              src="/nearme-logo.png"
              alt="NearMe AI Assistant"
              className="h-7 w-auto object-contain"
            />
          </div>
        </div>

        {/* Pill Search Bar */}
        <div
          ref={containerRef}
          className="relative order-3 w-full min-w-0 sm:order-2 sm:w-auto sm:flex-1 sm:max-w-xl"
        >
          <form
            onSubmit={handleFormSubmit}
            className="flex items-center rounded-full border border-slate-200/90 bg-slate-100/80 p-1 pl-4 shadow-sm transition focus-within:border-[#32CD32] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#32CD32]/25 dark:border-[#32CD32]/25 dark:bg-[#141518] dark:shadow-[0_0_24px_rgba(50,205,50,0.08)] dark:focus-within:border-[#32CD32] dark:focus-within:bg-[#16181c]"
          >
            <Search
              className="mr-2.5 h-4 w-4 shrink-0 text-slate-400 dark:text-[#32CD32]"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onFocus={() => {
                if (suggestions.length > 0) setDropdownOpen(true);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search for shops, restaurants, services, or 6-digit PIN..."
              aria-label="Search location by city, town, area, landmark, or 6-digit PIN code"
              aria-autocomplete="list"
              aria-expanded={dropdownOpen}
              className="min-w-0 flex-1 bg-transparent py-1 pr-2 text-[13px] font-medium text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-400"
            />
            <div className="flex shrink-0 items-center gap-1">
              {(isSuggesting || isSearchingPlaces) && (
                <Loader2
                  className="mr-1 h-4 w-4 animate-spin text-emerald-600 dark:text-[#32CD32]"
                  aria-label="Loading"
                />
              )}
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    cancelPendingAutocomplete();
                    setEditedQuery('');
                    setSuggestions([]);
                    setDropdownOpen(false);
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear location search"
                  className="rounded-full p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="submit"
                disabled={isSearchingPlaces}
                aria-label="Search location"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#32CD32] text-[#0B0B0C] shadow-[0_0_16px_rgba(50,205,50,0.45)] transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-[#32CD32] disabled:opacity-60"
              >
                <ArrowRight className="h-4 w-4 stroke-[2.5]" />
              </button>
            </div>
          </form>

          {/* Autocomplete Dropdown */}
          {dropdownOpen && suggestions.length > 0 && (
            <ul
              role="listbox"
              aria-label="Location suggestions"
              className="absolute left-0 right-0 z-50 mt-2 max-h-64 overflow-y-auto rounded-2xl border border-slate-200 bg-white/95 p-1.5 shadow-2xl backdrop-blur-xl dark:border-[#32CD32]/25 dark:bg-[#0B0B0C]/95"
            >
              {suggestions.map((item, idx) => (
                <li
                  key={item.placeId}
                  role="option"
                  aria-selected={idx === highlightedIdx}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition ${
                      idx === highlightedIdx
                        ? 'bg-[#32CD32] text-[#0B0B0C]'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <MapPin
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        idx === highlightedIdx
                          ? 'text-[#0B0B0C]'
                          : 'text-emerald-600 dark:text-[#32CD32]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{item.label}</div>
                      <div
                        className={`truncate text-xs ${
                          idx === highlightedIdx
                            ? 'text-[#0B0B0C]/80'
                            : 'text-slate-500 dark:text-zinc-400'
                        }`}
                      >
                        {item.displayName}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Right Controls */}
        <div className="order-2 flex shrink-0 items-center gap-1.5 sm:order-3">
          <button
            type="button"
            onClick={onRequestGeolocation}
            disabled={isLocating}
            aria-label="Use my current GPS location"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-[#32CD32]/60 hover:bg-emerald-50/40 focus:outline-none focus:ring-2 focus:ring-[#32CD32]/35 disabled:opacity-60 dark:border-[#32CD32]/25 dark:bg-[#141518] dark:text-slate-100 dark:hover:border-[#32CD32]/60 dark:hover:bg-[#1a1c20]"
          >
            {isLocating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600 dark:text-[#32CD32]" />
            ) : (
              <Navigation className="h-3.5 w-3.5 text-emerald-600 dark:text-[#32CD32]" />
            )}
            <span className="hidden lg:inline">Use My Location</span>
            <span className="lg:hidden">Near Me</span>
          </button>

          <label className="flex h-9 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-500 shadow-2xs transition hover:border-[#32CD32]/50 dark:border-[#32CD32]/25 dark:bg-[#141518] dark:text-zinc-300 dark:hover:border-[#32CD32]/55">
            <span className="hidden md:inline">Radius</span>
            <select
              value={radiusMeters}
              onChange={(e) => onRadiusChange(Number(e.target.value))}
              aria-label="Search radius"
              className="cursor-pointer bg-transparent text-xs font-semibold text-slate-900 focus:outline-none dark:text-white"
            >
              {RADIUS_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-white text-slate-900 dark:bg-[#0B0B0C] dark:text-slate-100"
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={onOpenShare}
            aria-label={
              isSharingActive
                ? 'Live location sharing is active — open Share Location'
                : 'Open Share Location'
            }
            className={`relative inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold shadow-2xs transition focus:outline-none focus:ring-2 focus:ring-[#32CD32]/35 ${
              isSharingActive
                ? 'border-[#32CD32] bg-[#32CD32] text-[#0B0B0C] shadow-[0_0_16px_rgba(50,205,50,0.35)]'
                : 'border-slate-200/90 bg-white font-medium text-slate-700 hover:border-[#32CD32]/55 dark:border-[#32CD32]/25 dark:bg-[#141518] dark:text-slate-100 dark:hover:border-[#32CD32]/55 dark:hover:bg-[#1a1c20]'
            }`}
          >
            <Radio
              className={`h-3.5 w-3.5 ${
                isSharingActive
                  ? 'text-[#0B0B0C]'
                  : 'text-slate-500 dark:text-[#32CD32]'
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">
              {isSharingActive ? 'Sharing' : 'Share'}
            </span>
            {isSharingActive && (
              <span
                className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#0B0B0C]"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSaved}
            aria-label={`Open saved places (${favoritesCount} favorites, ${recentCount} recent searches)`}
            className="relative inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-[#32CD32]/55 dark:border-[#32CD32]/25 dark:bg-[#141518] dark:text-slate-100 dark:hover:border-[#32CD32]/55 dark:hover:bg-[#1a1c20]"
          >
            <Bookmark className="h-3.5 w-3.5 text-[#32CD32]" />
            <span className="hidden sm:inline">Saved</span>
            {favoritesCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#32CD32] px-1 text-[10px] font-bold tabular-nums text-[#0B0B0C]">
                {favoritesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-700 shadow-2xs transition hover:border-[#32CD32]/55 dark:border-[#32CD32]/25 dark:bg-[#141518] dark:text-slate-100 dark:hover:border-[#32CD32]/55 dark:hover:bg-[#1a1c20]"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-[#32CD32]" />
            ) : (
              <Moon className="h-4 w-4 text-slate-600" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
